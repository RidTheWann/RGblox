import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { suggestIcon } from "../core/gui.ts";
import {
  ATLAS_FORMAT,
  ATLAS_MAX_SIZE,
  atlasPixels,
  atlasSvgs,
  encodeIconAtlas,
  ICON_CELLS,
  ICON_FINISHES,
  LEGACY_ICON_FINISHES,
  planIconAtlas,
  planPalette,
  sha256,
  type IconAtlasManifest,
  type IconAtlasPlan,
  type IconFinish,
} from "../core/icon-atlas.ts";
import { atlasRenderKey, IconCellCache } from "../core/icon-cache.ts";
import { DEFAULT_ICON_INK, paletteNotes, parseIconColors, parseIconInk, parseIconPalette, type IconColorMap, type IconPalette } from "../core/icon-palette.ts";
import { CONTENT_ICON_NAMES, CORE_ICON_NAMES, ICON_NAMES, isIconName, SYSTEM_ICON_NAMES } from "../core/icons.ts";
import { isPlainObject, prettyJson } from "../util/json.ts";
import { fail, ok, type ToolResult } from "./context.ts";

// gui_build mode=icons (ADR-013): the icon atlas lives in the project as a PNG, a manifest and one SVG per icon. The
// owner uploads the PNG once (Roblox Studio's image upload) and records the asset id; builds then use atlas cells.
// Its colours (ADR-022) come from icon_ink / icon_colors, else the style spec's `icon_palette`, else the manifest's
// recorded palette, else the defaults; the manifest records the palette each render used.

export const ICON_DIR = "assets/ui/icons";
/** The project's style spec (game-ui-pipeline skill); mode=icons reads its `icon_palette`. */
export const STYLE_FILE = "assets/ui/style.json";
const SET_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface IconSetPaths {
  png: string;
  manifest: string;
  svg_dir: string;
}

export type AtlasStatus =
  | { status: "not-rendered" }
  | { status: "invalid"; reason: string }
  | { status: "rendered" | "uploaded" | "changed"; finish: string; cell: number; icons: number; image?: string };

export interface StoredAtlas {
  manifest?: IconAtlasManifest;
  /** Why the manifest on disk cannot be used (not JSON, or a field gui_build reads is malformed). */
  invalid?: string;
  /** The PNG on disk no longer matches the manifest's sha256 (edited or replaced after the manifest was written). */
  stale: boolean;
  status: AtlasStatus;
}

/** A kebab-case set name, or an error message. Set names become file names, so nothing else is accepted. */
export function checkIconSet(raw: unknown): string | { error: string } {
  const set = raw === undefined ? "icons" : raw;
  if (typeof set !== "string" || set.length > 40 || !SET_NAME.test(set)) return { error: "icon_set must be a kebab-case name such as icons or hud-icons" };
  return set;
}

export function iconSetPaths(set: string): IconSetPaths {
  return { png: `${ICON_DIR}/${set}.png`, manifest: `${ICON_DIR}/${set}.json`, svg_dir: `${ICON_DIR}/${set}` };
}

function abs(rootAbs: string, relPath: string): string {
  const out = resolve(rootAbs, relPath);
  if (!out.startsWith(rootAbs + sep)) throw new Error(`${relPath} leaves the project`);
  return out;
}

const HEX64 = /^[0-9a-f]{64}$/;
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const isPair = (v: unknown, lo: number, hi: number): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => isInt(n, lo, hi));

/**
 * The manifest, or what is wrong with it. Everything gui_build reads is checked, because a hand-edited or truncated
 * manifest would otherwise reach the model as garbage. Entries for icon names this version does not know are kept and
 * never read; a bare asset id in `image` is read as rbxassetid://.
 */
export function parseManifest(text: string): { manifest: IconAtlasManifest } | { error: string } {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return { error: "it is not JSON" };
  }
  if (!isPlainObject(m)) return { error: "it is not a JSON object" };
  if (m.format !== ATLAS_FORMAT) return { error: `format is not ${ATLAS_FORMAT}` };
  if (typeof m.set !== "string") return { error: "set is missing" };
  // Finishes from before 0.7.0 are still read, so an uploaded atlas keeps working until it is rendered again (ADR-047).
  if (![...ICON_FINISHES, ...LEGACY_ICON_FINISHES].includes(m.finish as never)) return { error: `finish ${JSON.stringify(m.finish)} is not one of ${ICON_FINISHES.join(", ")}` };
  if (!(ICON_CELLS as readonly unknown[]).includes(m.cell)) return { error: `cell ${JSON.stringify(m.cell)} is not one of ${ICON_CELLS.join(", ")}` };
  if (!isPair(m.size, 1, ATLAS_MAX_SIZE)) return { error: `size is not [width, height] of 1-${ATLAS_MAX_SIZE} px` };
  if (typeof m.sha256 !== "string" || !HEX64.test(m.sha256)) return { error: "sha256 is not a hex digest" };
  if (typeof m.pixels !== "string" || !HEX64.test(m.pixels)) return { error: "pixels is not a hex digest" };
  let image: string | undefined;
  if (m.image !== undefined) {
    image = typeof m.image === "string" ? normalizeAtlasImage(m.image) : undefined;
    if (!image) return { error: `image ${JSON.stringify(m.image)} is not an asset id (123456 or rbxassetid://123456)` };
  }
  let palette: IconPalette | undefined;
  if (m.palette !== undefined) {
    const parsed = parseIconPalette(m.palette, "palette");
    if ("error" in parsed) return { error: parsed.error };
    palette = parsed.palette;
  }
  if (!isPlainObject(m.icons)) return { error: "icons is not an object" };
  const [w, h] = m.size;
  for (const [name, entry] of Object.entries(m.icons)) {
    const fits =
      isPlainObject(entry) &&
      isPair(entry.offset, 0, ATLAS_MAX_SIZE) &&
      isPair(entry.size, 1, ATLAS_MAX_SIZE) &&
      entry.offset[0] + entry.size[0] <= w &&
      entry.offset[1] + entry.size[1] <= h;
    if (!fits) return { error: `icon ${JSON.stringify(name)} needs an offset and size inside the ${w}x${h} sheet` };
  }
  return { manifest: { ...(m as unknown as IconAtlasManifest), ...(palette ? { palette } : {}), ...(image ? { image } : {}) } };
}

/** Reads a set's manifest and checks its PNG; a missing manifest counts as not rendered, a malformed one as invalid. */
export function readIconAtlas(rootAbs: string, set: string): StoredAtlas {
  const paths = iconSetPaths(set);
  const manifestAbs = abs(rootAbs, paths.manifest);
  if (!existsSync(manifestAbs)) return { stale: false, status: { status: "not-rendered" } };
  const parsed = parseManifest(readFileSync(manifestAbs, "utf8"));
  if ("error" in parsed) return { invalid: parsed.error, stale: false, status: { status: "invalid", reason: parsed.error } };
  const manifest = parsed.manifest;
  const pngAbs = abs(rootAbs, paths.png);
  const stale = existsSync(pngAbs) && sha256(readFileSync(pngAbs)) !== manifest.sha256;
  const status = stale ? "changed" : manifest.image ? "uploaded" : "rendered";
  return {
    manifest,
    stale,
    status: { status, finish: manifest.finish, cell: manifest.cell, icons: Object.keys(manifest.icons).length, ...(manifest.image ? { image: manifest.image } : {}) },
  };
}

/** `123` or `rbxassetid://123` as `rbxassetid://123`; anything else is not an uploaded image id. */
export function normalizeAtlasImage(raw: string): string | undefined {
  const v = raw.trim();
  if (/^\d{1,20}$/.test(v)) return `rbxassetid://${v}`;
  if (/^rbxassetid:\/\/\d{1,20}$/.test(v)) return v;
  return undefined;
}

/** Manifest with `image` placed before the icon table, so the file reads top-down. */
function withImage(m: IconAtlasManifest, image: string | undefined): IconAtlasManifest {
  const { icons, image: _old, ...head } = m;
  return { ...head, ...(image ? { image } : {}), icons };
}

export interface IconsModeArgs {
  icon_set?: unknown;
  icons?: unknown;
  icon_finish?: unknown;
  icon_cell?: unknown;
  icon_ink?: unknown;
  icon_colors?: unknown;
  atlas_image?: unknown;
  write?: unknown;
}

/** The `icon_palette` of the project's style spec: empty when the file or the key is absent, an error when malformed. */
export function readStylePalette(rootAbs: string): { palette: IconPalette } | { error: string } {
  const file = abs(rootAbs, STYLE_FILE);
  if (!existsSync(file)) return { palette: {} };
  let style: unknown;
  try {
    style = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { error: `${STYLE_FILE} is not JSON; fix it before rendering icons (it sets their icon_palette)` };
  }
  if (!isPlainObject(style)) return { error: `${STYLE_FILE} is not a JSON object` };
  if (style.icon_palette === undefined) return { palette: {} };
  return parseIconPalette(style.icon_palette, `${STYLE_FILE} icon_palette`, suggestIcon);
}

export type PaletteSource = "args" | "style" | "manifest" | "default";

export interface ResolvedPalette {
  ink: string;
  colors: IconColorMap;
  source: { ink: PaletteSource; colors: PaletteSource };
}

/**
 * The palette of this render, field by field: the argument, else the style spec, else the palette the manifest
 * recorded, else the default. `icon_colors` replaces the per-icon colours as a whole; `{}` clears them. Every source
 * is checked before anything renders; a malformed style spec is an error even when arguments are given.
 */
export function resolvePalette(rootAbs: string, a: IconsModeArgs, recorded: IconPalette | undefined): ResolvedPalette | { error: string } {
  let argInk: string | undefined;
  let argColors: IconColorMap | undefined;
  if (a.icon_ink !== undefined) {
    const r = parseIconInk(a.icon_ink, "icon_ink");
    if ("error" in r) return r;
    argInk = r.ink;
  }
  if (a.icon_colors !== undefined) {
    const r = parseIconColors(a.icon_colors, "icon_colors", suggestIcon);
    if ("error" in r) return r;
    argColors = r.colors;
  }
  const style = readStylePalette(rootAbs);
  if ("error" in style) return style;
  const pick = <T>(arg: T | undefined, fromStyle: T | undefined, fromManifest: T | undefined, fallback: T): [T, PaletteSource] =>
    arg !== undefined ? [arg, "args"] : fromStyle !== undefined ? [fromStyle, "style"] : fromManifest !== undefined ? [fromManifest, "manifest"] : [fallback, "default"];
  const [ink, inkSource] = pick(argInk, style.palette.ink, recorded?.ink, DEFAULT_ICON_INK);
  const [colors, colorsSource] = pick(argColors, style.palette.colors, recorded?.colors, {});
  return { ink, colors, source: { ink: inkSource, colors: colorsSource } };
}

/** gui_build mode=icons: list the set and plan (dry run), render the atlas (write), or record its upload. */
export function iconsMode(rootAbs: string, a: IconsModeArgs): ToolResult {
  const set = checkIconSet(a.icon_set);
  if (typeof set !== "string") return fail(set.error);
  const paths = iconSetPaths(set);
  const current = readIconAtlas(rootAbs, set);

  if (a.atlas_image !== undefined) {
    if (a.icon_ink !== undefined || a.icon_colors !== undefined) {
      return fail("icon_ink and icon_colors change the render, and atlas_image only records an upload: render with them first (write=true), upload the PNG, then record atlas_image.");
    }
    const image = typeof a.atlas_image === "string" ? normalizeAtlasImage(a.atlas_image) : undefined;
    if (!image) return fail("atlas_image must be the uploaded image's asset id: 123456 or rbxassetid://123456.");
    if (current.invalid) return fail(`${paths.manifest} is not usable (${current.invalid}); render the atlas again with mode=icons write=true, then upload ${paths.png}.`);
    if (!current.manifest) return fail(`No atlas at ${paths.manifest} yet; render it first with mode=icons write=true, then upload ${paths.png}.`);
    if (current.stale) return fail(`${paths.png} changed after ${paths.manifest} was written; render the atlas again before recording an upload.`);
    if (a.write !== true) {
      return ok(`Dry run: would record ${image} as the uploaded image of ${paths.manifest}. Pass write=true to record it.`, { dry_run: true, manifest: paths.manifest, image });
    }
    writeFileSync(abs(rootAbs, paths.manifest), prettyJson(withImage(current.manifest, image)));
    return ok(`Recorded ${image} for ${paths.manifest}; gui_build now draws its ${Object.keys(current.manifest.icons).length} icons from the atlas.`, {
      manifest: paths.manifest,
      image,
    });
  }

  const icons = a.icons === undefined ? [...CORE_ICON_NAMES] : Array.isArray(a.icons) ? a.icons.map(String) : undefined;
  if (!icons || icons.length === 0) return fail(`icons must be a non-empty list of icon names (omit it for the ${CORE_ICON_NAMES.length} core icons).`);
  const unknown = icons.filter((n) => !isIconName(n));
  if (unknown.length > 0) {
    const hints = unknown.map((n) => `${n}${suggestIcon(n) ? ` (did you mean ${suggestIcon(n)}?)` : ""}`);
    return fail(`Unknown icon(s): ${hints.join(", ")}. mode=icons without write lists all ${ICON_NAMES.length}.`);
  }
  // Every atlas is drawn in the pack finish; one recorded in an older finish is drawn again in it (ADR-047).
  const finish = (a.icon_finish ?? "pack") as IconFinish;
  if (!(ICON_FINISHES as readonly string[]).includes(finish)) return fail(`icon_finish must be one of ${ICON_FINISHES.join(", ")}`);
  const cell = Number(a.icon_cell ?? current.manifest?.cell ?? 128);
  if (!(ICON_CELLS as readonly number[]).includes(cell)) return fail(`icon_cell must be one of ${ICON_CELLS.join(", ")}`);

  const palette = resolvePalette(rootAbs, a, current.manifest?.palette);
  if ("error" in palette) return fail(palette.error);
  // Notes cover the values this call or the style spec set; recorded and default ones were reported when first set.
  const explicit: IconPalette = {
    ...(palette.source.ink === "args" || palette.source.ink === "style" ? { ink: palette.ink } : {}),
    ...(palette.source.colors === "args" || palette.source.colors === "style" ? { colors: palette.colors } : {}),
  };
  const notes = paletteNotes(explicit, icons, finish);
  const paletteData = { palette: { ink: palette.ink, colors: palette.colors, source: palette.source }, ...(notes.length > 0 ? { palette_notes: notes } : {}) };
  const notesNote = notes.length > 0 ? ` ${notes.length} palette value(s) change nothing here (palette_notes).` : "";

  let plan: IconAtlasPlan;
  try {
    plan = planIconAtlas({ set, icons, finish, cell, ink: palette.ink, colors: palette.colors });
  } catch (e) {
    return fail((e as Error).message);
  }
  // Cells come from the cell cache (ADR-023): memory for this session, .rgblox/cache on disk; only write runs store.
  const cache = new IconCellCache({ root: rootAbs, persist: a.write === true });
  const renderKey = atlasRenderKey(plan);
  // The manifest's render_key is compared, never parsed: a malformed one simply never matches.
  const sameRender = current.manifest !== undefined && current.manifest.render_key === renderKey;
  // The upload holds when the new sheet has the same pixels and layout as the one it was recorded for. PNG bytes are
  // not compared: another zlib build can deflate the same pixels differently. Only that question needs pixels: with no
  // upload recorded, a changed PNG, or the very render recorded, nothing is drawn.
  const previous = current.manifest?.image;
  const pngAbs = abs(rootAbs, paths.png);
  const unchanged = a.write === true && sameRender && !current.stale && existsSync(pngAbs);
  let sheet: { rgba: Uint8Array; pixels: string } | undefined;
  if (previous && !current.stale && !sameRender) sheet = atlasPixels(plan, cache.source);
  else if (a.write === true && !unchanged) sheet = atlasPixels(plan, cache.source);
  const kept = Boolean(previous && !current.stale && (sameRender || current.manifest?.pixels === sheet?.pixels));
  const dropped = previous && !kept ? previous : undefined;
  const upload = kept ? "kept" : "needed";
  // SVGs of icons that leave the set were written by an earlier render; nothing else in the folder is touched.
  const svgDirAbs = abs(rootAbs, paths.svg_dir);
  const inSet = new Set(plan.names);
  const svgsRemoved = existsSync(svgDirAbs)
    ? readdirSync(svgDirAbs)
        .filter((file) => file.endsWith(".svg") && isIconName(file.slice(0, -4)) && !inSet.has(file.slice(0, -4)))
        .sort()
    : [];
  const [w, h] = plan.size;
  const drawn = { cells_drawn: cache.stats.rendered, cells_reused: cache.stats.memory + cache.stats.disk };

  if (a.write !== true) {
    const uploadNote = kept
      ? "the recorded upload stays (same pixels)"
      : dropped
        ? `the image changes, so the recorded upload ${dropped} would be dropped and the PNG uploaded again`
        : "upload the PNG once afterwards";
    const svgNote = svgsRemoved.length > 0 ? ` It would delete the SVGs of icons that leave the set: ${svgsRemoved.join(", ")}.` : "";
    return ok(
      `Icon set: ${ICON_NAMES.length} icons (${SYSTEM_ICON_NAMES.length} system, ${CONTENT_ICON_NAMES.length} content); without icons an atlas holds the ${CORE_ICON_NAMES.length} core ones, the extended ones go in by name. Dry run: write=true renders ${icons.length} as a ${finish} atlas (${cell}px cells, ${w}x${h}) into ${paths.png}; ${uploadNote}.${svgNote}${notesNote}`,
      {
        dry_run: true,
        system: SYSTEM_ICON_NAMES,
        content: CONTENT_ICON_NAMES,
        extended: ICON_NAMES.filter((n) => !CORE_ICON_NAMES.includes(n)),
        finishes: ICON_FINISHES,
        cells: ICON_CELLS,
        files: paths,
        atlas: current.status,
        plan: { icons: icons.length, finish, cell, size: [w, h], upload, ...(dropped ? { dropped_image: dropped } : {}), svgs_removed: svgsRemoved },
        ...paletteData,
        ...drawn,
      },
    );
  }

  // An unchanged atlas keeps its PNG (same pixels by its render key); the manifest and SVGs are written again as they
  // were, so deleted SVGs come back.
  mkdirSync(svgDirAbs, { recursive: true });
  let manifest: IconAtlasManifest;
  let bytes: number;
  let svgs: Record<string, string>;
  if (unchanged) {
    const old = current.manifest!;
    manifest = { format: ATLAS_FORMAT, set: plan.set, finish, cell, size: plan.size, sha256: old.sha256, pixels: old.pixels, palette: planPalette(plan), render_key: renderKey, icons: plan.icons };
    bytes = statSync(pngAbs).size;
    svgs = atlasSvgs(plan);
  } else {
    const atlas = encodeIconAtlas(plan, sheet!);
    writeFileSync(pngAbs, atlas.png);
    manifest = { ...atlas.manifest, render_key: renderKey };
    bytes = atlas.png.length;
    svgs = atlas.svgs;
  }
  writeFileSync(abs(rootAbs, paths.manifest), prettyJson(withImage(manifest, kept ? previous : undefined)));
  for (const [name, svg] of Object.entries(svgs)) writeFileSync(join(svgDirAbs, `${name}.svg`), svg);
  for (const file of svgsRemoved) rmSync(join(svgDirAbs, file));
  cache.flush();
  const next = kept
    ? "Same image as before: upload kept."
    : dropped
      ? `The image changed: the recorded upload ${dropped} was dropped; upload the PNG again and record the new atlas_image.`
      : "Next: upload the PNG once with Roblox Studio's image upload, then record its id with atlas_image.";
  const done = unchanged
    ? `Unchanged: ${paths.png} already holds these ${icons.length} icons (${finish}, ${cell}px cells, ${w}x${h}); nothing was rendered, and ${paths.manifest} and the SVGs were written again.`
    : `Rendered ${icons.length} icons (${finish}, ${cell}px cells${drawn.cells_reused > 0 ? `; ${drawn.cells_drawn} drawn, ${drawn.cells_reused} reused` : ""}) into ${paths.png} (${w}x${h}, ${Math.ceil(bytes / 1024)} KB), ${paths.manifest} and ${icons.length} SVGs.`;
  return ok(`${done} ${next}${notesNote}`, {
    files: paths,
    size: [w, h],
    bytes,
    sha256: manifest.sha256,
    finish,
    cell,
    icons: icons.length,
    upload,
    ...(dropped ? { dropped_image: dropped } : {}),
    svgs_removed: svgsRemoved,
    ...paletteData,
    ...(unchanged ? { unchanged: true } : {}),
    ...drawn,
  });
}
