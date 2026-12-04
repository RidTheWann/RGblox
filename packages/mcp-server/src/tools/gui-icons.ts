import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { suggestIcon } from "../core/gui.ts";
import { ATLAS_FORMAT, ATLAS_MAX_SIZE, ICON_CELLS, ICON_FINISHES, renderIconAtlas, sha256, type IconAtlasManifest, type IconFinish } from "../core/icon-atlas.ts";
import { CONTENT_ICON_NAMES, ICON_NAMES, isIconName, SYSTEM_ICON_NAMES } from "../core/icons.ts";
import { isPlainObject, prettyJson } from "../util/json.ts";
import { fail, ok, type ToolResult } from "./context.ts";

// gui_build mode=icons (ADR-013): the icon atlas lives in the project as a PNG, a manifest and one SVG per icon. The
// owner uploads the PNG once (Roblox Studio's image upload) and records the asset id; builds then use atlas cells.

export const ICON_DIR = "assets/ui/icons";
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
  if (!(ICON_FINISHES as readonly unknown[]).includes(m.finish)) return { error: `finish ${JSON.stringify(m.finish)} is not one of ${ICON_FINISHES.join(", ")}` };
  if (!(ICON_CELLS as readonly unknown[]).includes(m.cell)) return { error: `cell ${JSON.stringify(m.cell)} is not one of ${ICON_CELLS.join(", ")}` };
  if (!isPair(m.size, 1, ATLAS_MAX_SIZE)) return { error: `size is not [width, height] of 1-${ATLAS_MAX_SIZE} px` };
  if (typeof m.sha256 !== "string" || !HEX64.test(m.sha256)) return { error: "sha256 is not a hex digest" };
  if (typeof m.pixels !== "string" || !HEX64.test(m.pixels)) return { error: "pixels is not a hex digest" };
  let image: string | undefined;
  if (m.image !== undefined) {
    image = typeof m.image === "string" ? normalizeAtlasImage(m.image) : undefined;
    if (!image) return { error: `image ${JSON.stringify(m.image)} is not an asset id (123456 or rbxassetid://123456)` };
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
  return { manifest: { ...(m as unknown as IconAtlasManifest), ...(image ? { image } : {}) } };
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
  atlas_image?: unknown;
  write?: unknown;
}

/** gui_build mode=icons: list the set and plan (dry run), render the atlas (write), or record its upload. */
export function iconsMode(rootAbs: string, a: IconsModeArgs): ToolResult {
  const set = checkIconSet(a.icon_set);
  if (typeof set !== "string") return fail(set.error);
  const paths = iconSetPaths(set);
  const current = readIconAtlas(rootAbs, set);

  if (a.atlas_image !== undefined) {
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

  const icons = a.icons === undefined ? [...ICON_NAMES] : Array.isArray(a.icons) ? a.icons.map(String) : undefined;
  if (!icons || icons.length === 0) return fail("icons must be a non-empty list of icon names (omit it for all of them).");
  const unknown = icons.filter((n) => !isIconName(n));
  if (unknown.length > 0) {
    const hints = unknown.map((n) => `${n}${suggestIcon(n) ? ` (did you mean ${suggestIcon(n)}?)` : ""}`);
    return fail(`Unknown icon(s): ${hints.join(", ")}. mode=icons without write lists all ${ICON_NAMES.length}.`);
  }
  // Rendering again keeps the look recorded in a readable manifest, unless asked for another.
  const finish = (a.icon_finish ?? current.manifest?.finish ?? "3d") as IconFinish;
  if (!(ICON_FINISHES as readonly string[]).includes(finish)) return fail(`icon_finish must be one of ${ICON_FINISHES.join(", ")}`);
  const cell = Number(a.icon_cell ?? current.manifest?.cell ?? 128);
  if (!(ICON_CELLS as readonly number[]).includes(cell)) return fail(`icon_cell must be one of ${ICON_CELLS.join(", ")}`);

  let atlas;
  try {
    atlas = renderIconAtlas({ set, icons, finish, cell });
  } catch (e) {
    return fail((e as Error).message);
  }
  // The upload holds when the new sheet has the same pixels and layout as the one it was recorded for. PNG bytes are
  // not compared: another zlib build can deflate the same pixels differently.
  const previous = current.manifest?.image;
  const kept = Boolean(previous && !current.stale && current.manifest?.pixels === atlas.manifest.pixels);
  const dropped = previous && !kept ? previous : undefined;
  const upload = kept ? "kept" : "needed";
  // SVGs of icons that leave the set were written by an earlier render; nothing else in the folder is touched.
  const svgDirAbs = abs(rootAbs, paths.svg_dir);
  const svgsRemoved = existsSync(svgDirAbs)
    ? readdirSync(svgDirAbs)
        .filter((file) => file.endsWith(".svg") && isIconName(file.slice(0, -4)) && !atlas.svgs[file.slice(0, -4)])
        .sort()
    : [];
  const [w, h] = atlas.manifest.size;

  if (a.write !== true) {
    const uploadNote = kept
      ? "the recorded upload stays (same pixels)"
      : dropped
        ? `the image changes, so the recorded upload ${dropped} would be dropped and the PNG uploaded again`
        : "upload the PNG once afterwards";
    const svgNote = svgsRemoved.length > 0 ? ` It would delete the SVGs of icons that leave the set: ${svgsRemoved.join(", ")}.` : "";
    return ok(
      `Icon set: ${ICON_NAMES.length} icons (${SYSTEM_ICON_NAMES.length} system, ${CONTENT_ICON_NAMES.length} content). Dry run: write=true renders ${icons.length} as a ${finish} atlas (${cell}px cells, ${w}x${h}) into ${paths.png}; ${uploadNote}.${svgNote}`,
      {
        dry_run: true,
        system: SYSTEM_ICON_NAMES,
        content: CONTENT_ICON_NAMES,
        finishes: ICON_FINISHES,
        cells: ICON_CELLS,
        files: paths,
        atlas: current.status,
        plan: { icons: icons.length, finish, cell, size: [w, h], upload, ...(dropped ? { dropped_image: dropped } : {}), svgs_removed: svgsRemoved },
      },
    );
  }

  mkdirSync(svgDirAbs, { recursive: true });
  writeFileSync(abs(rootAbs, paths.png), atlas.png);
  writeFileSync(abs(rootAbs, paths.manifest), prettyJson(withImage(atlas.manifest, kept ? previous : undefined)));
  for (const [name, svg] of Object.entries(atlas.svgs)) writeFileSync(join(svgDirAbs, `${name}.svg`), svg);
  for (const file of svgsRemoved) rmSync(join(svgDirAbs, file));
  const next = kept
    ? "Same image as before: upload kept."
    : dropped
      ? `The image changed: the recorded upload ${dropped} was dropped; upload the PNG again and record the new atlas_image.`
      : "Next: upload the PNG once with Roblox Studio's image upload, then record its id with atlas_image.";
  return ok(`Rendered ${icons.length} icons (${finish}, ${cell}px cells) into ${paths.png} (${w}x${h}, ${Math.ceil(atlas.png.length / 1024)} KB), ${paths.manifest} and ${icons.length} SVGs. ${next}`, {
    files: paths,
    size: [w, h],
    bytes: atlas.png.length,
    sha256: atlas.manifest.sha256,
    finish,
    cell,
    icons: icons.length,
    upload,
    ...(dropped ? { dropped_image: dropped } : {}),
    svgs_removed: svgsRemoved,
  });
}
