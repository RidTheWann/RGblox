import { isPlainObject } from "../util/json.ts";
import type { IconFinish } from "./icon-atlas.ts";
import { hasPackDesign } from "./icon-pack.ts";
import { ICONS, isIconName, type IconColors } from "./icons.ts";

// Icon palette (ADR-022): the colours an icon atlas is rendered with. `ink` paints system icons the pack does not draw;
// `colors` sets the four roles of icons drawn from RGblox's drawings, per icon. Values are #RRGGBB, upper case,
// so the same palette always writes the same manifest. Which finish reads which colour is answered here, from the
// renderers' own rules, so an override that cannot change the image is reported instead of silently dropped.

export const ICON_ROLES = ["base", "accent", "shade", "light"] as const;
export type IconColorRole = (typeof ICON_ROLES)[number];
/** White, so `ImageColor3` can tint system icons in Studio. */
export const DEFAULT_ICON_INK = "#FFFFFF";

export type IconColorMap = Record<string, Partial<IconColors>>;

export interface IconPalette {
  ink?: string;
  colors?: IconColorMap;
}

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** `#RGB` or `#RRGGBB` (any case, surrounding spaces allowed) as upper-case `#RRGGBB`; anything else is undefined. */
export function normalizeHex(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const v = raw.trim();
  if (!HEX.test(v)) return undefined;
  const h = v.slice(1).toUpperCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join("") : h}`;
}

const badHex = (where: string, raw: unknown): string => `${where} must be a colour like #RRGGBB or #RGB, not ${JSON.stringify(raw) ?? String(raw)}`;

export function parseIconInk(raw: unknown, where: string): { ink: string } | { error: string } {
  const ink = normalizeHex(raw);
  return ink ? { ink } : { error: badHex(where, raw) };
}

/**
 * Per-icon role colours, checked whole: every icon must exist, every role must be one of the four, every value a hex
 * colour. The result is sorted by icon name and role, so equal palettes serialize to equal bytes.
 */
export function parseIconColors(raw: unknown, where: string, suggest?: (name: string) => string | undefined): { colors: IconColorMap } | { error: string } {
  if (!isPlainObject(raw)) return { error: `${where} must be an object of icon names to role colours, e.g. {"coin":{"base":"#FFB703"}}` };
  const colors: IconColorMap = {};
  for (const name of Object.keys(raw).sort()) {
    if (!isIconName(name)) {
      const hint = suggest?.(name);
      return { error: `${where} has an unknown icon ${JSON.stringify(name)}${hint ? ` (did you mean ${hint}?)` : ""}` };
    }
    const roles = raw[name];
    if (!isPlainObject(roles)) return { error: `${where}.${name} must be an object of role colours, e.g. {"base":"#FFB703"}` };
    const unknownRole = Object.keys(roles).find((r) => !(ICON_ROLES as readonly string[]).includes(r));
    if (unknownRole !== undefined) return { error: `${where}.${name}.${unknownRole} is not a colour role; use ${ICON_ROLES.join(", ")}` };
    const entry: Partial<IconColors> = {};
    for (const role of ICON_ROLES) {
      if (!Object.prototype.hasOwnProperty.call(roles, role)) continue;
      const hex = normalizeHex(roles[role]);
      if (!hex) return { error: badHex(`${where}.${name}.${role}`, roles[role]) };
      entry[role] = hex;
    }
    if (Object.keys(entry).length > 0) colors[name] = entry;
  }
  return { colors };
}

/** A palette object `{ ink?, colors? }` (style.json `icon_palette`, a manifest's `palette`), or its first fault. */
export function parseIconPalette(raw: unknown, where: string, suggest?: (name: string) => string | undefined): { palette: IconPalette } | { error: string } {
  if (!isPlainObject(raw)) return { error: `${where} must be an object with ink and/or colors` };
  const extra = Object.keys(raw).find((k) => k !== "ink" && k !== "colors");
  if (extra !== undefined) return { error: `${where}.${extra} is not a palette field; use ink and colors` };
  const palette: IconPalette = {};
  if (raw.ink !== undefined) {
    const r = parseIconInk(raw.ink, `${where}.ink`);
    if ("error" in r) return r;
    palette.ink = r.ink;
  }
  if (raw.colors !== undefined) {
    const r = parseIconColors(raw.colors, `${where}.colors`, suggest);
    if ("error" in r) return r;
    palette.colors = r.colors;
  }
  return { palette };
}

/**
 * The colour roles that can change an icon's cell in the pack finish (ADR-042): an icon the pack draws keeps the
 * pack's own colours (no role), a system icon takes one colour (`base`, else the ink), and every other icon reads all
 * its roles.
 */
export function iconRolesUsed(name: string, _finish: IconFinish): ReadonlySet<IconColorRole> {
  const def = ICONS[name];
  if (!def) throw new Error(`unknown icon: ${name}`);
  if (hasPackDesign(name)) return new Set();
  if (def.kind === "system") return new Set(["base"]);
  const used = new Set<IconColorRole>();
  for (const l of def.raster ?? def.layers) if (l.role !== "knock") used.add(l.role);
  return used;
}

/**
 * Whether the ink can change an icon's cell: only for a system icon the pack does not draw and that has no `base`
 * colour. The pack's outline is always navy, and the icons the pack draws keep their own colours.
 */
export function iconUsesInk(name: string, _finish: IconFinish, colors?: Partial<IconColors>): boolean {
  const def = ICONS[name];
  if (!def) throw new Error(`unknown icon: ${name}`);
  return def.kind === "system" && !hasPackDesign(name) && colors?.base === undefined;
}

/** One line per palette value that cannot change this render, saying why; empty when every value counts. */
export function paletteNotes(palette: IconPalette, icons: readonly string[], finish: IconFinish): string[] {
  const notes: string[] = [];
  const inSet = new Set(icons);
  for (const [name, roles] of Object.entries(palette.colors ?? {})) {
    if (!inSet.has(name)) {
      notes.push(`colors.${name}: ${name} is not in this set; its colours apply once it is`);
      continue;
    }
    const used = iconRolesUsed(name, finish);
    const idle = ICON_ROLES.filter((r) => roles[r] !== undefined && !used.has(r));
    if (idle.length === 0) continue;
    const why =
      used.size === 0
        ? `the ${finish} finish draws ${name} in the pack's own colours`
        : ICONS[name]!.kind === "system"
          ? "system icons take one colour (base, else the ink)"
          : `in the ${finish} finish ${name} uses ${ICON_ROLES.filter((r) => used.has(r)).join(", ")}`;
    notes.push(`colors.${name}: ${idle.join(", ")} ${idle.length === 1 ? "has" : "have"} no effect: ${why}`);
  }
  if (palette.ink !== undefined && !icons.some((n) => iconUsesInk(n, finish, palette.colors?.[n]))) {
    notes.push(`ink ${palette.ink} has no effect: no icon in this set uses it in the ${finish} finish`);
  }
  return notes;
}
