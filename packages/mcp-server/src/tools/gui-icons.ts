import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { suggestIcon } from "../core/gui.ts";
import { ATLAS_FORMAT, ICON_CELLS, ICON_FINISHES, renderIconAtlas, sha256, type IconAtlasManifest, type IconFinish } from "../core/icon-atlas.ts";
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
  | { status: "rendered" | "uploaded" | "changed"; finish: string; cell: number; icons: number; image?: string };

export interface StoredAtlas {
  manifest?: IconAtlasManifest;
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

function parseManifest(text: string): IconAtlasManifest | undefined {
  try {
    const m = JSON.parse(text) as unknown;
    if (!isPlainObject(m) || m.format !== ATLAS_FORMAT || typeof m.sha256 !== "string" || !isPlainObject(m.icons)) return undefined;
    return m as unknown as IconAtlasManifest;
  } catch {
    return undefined;
  }
}

/** Reads a set's manifest and checks its PNG; a missing or unreadable manifest counts as not rendered. */
export function readIconAtlas(rootAbs: string, set: string): StoredAtlas {
  const paths = iconSetPaths(set);
  const manifestAbs = abs(rootAbs, paths.manifest);
  const manifest = existsSync(manifestAbs) ? parseManifest(readFileSync(manifestAbs, "utf8")) : undefined;
  if (!manifest) return { stale: false, status: { status: "not-rendered" } };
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
  const finish = (a.icon_finish ?? "chunky") as IconFinish;
  if (!(ICON_FINISHES as readonly string[]).includes(finish)) return fail(`icon_finish must be one of ${ICON_FINISHES.join(", ")}`);
  const cell = Number(a.icon_cell ?? 128);
  if (!(ICON_CELLS as readonly number[]).includes(cell)) return fail(`icon_cell must be one of ${ICON_CELLS.join(", ")}`);

  if (a.write !== true) {
    return ok(
      `Icon set: ${ICON_NAMES.length} icons (${SYSTEM_ICON_NAMES.length} system, ${CONTENT_ICON_NAMES.length} content). Dry run: write=true renders ${icons.length} as a ${finish} atlas (${cell}px cells) into ${paths.png}.`,
      {
        dry_run: true,
        system: SYSTEM_ICON_NAMES,
        content: CONTENT_ICON_NAMES,
        finishes: ICON_FINISHES,
        cells: ICON_CELLS,
        files: paths,
        atlas: current.status,
      },
    );
  }

  let atlas;
  try {
    atlas = renderIconAtlas({ set, icons, finish, cell });
  } catch (e) {
    return fail((e as Error).message);
  }
  // Rendering is deterministic: the same icons, finish and cell give the same bytes, so an earlier upload still holds.
  const previous = current.manifest?.image;
  const kept = Boolean(previous && !current.stale && current.manifest?.sha256 === atlas.manifest.sha256);
  const svgDirAbs = abs(rootAbs, paths.svg_dir);
  mkdirSync(svgDirAbs, { recursive: true });
  writeFileSync(abs(rootAbs, paths.png), atlas.png);
  writeFileSync(abs(rootAbs, paths.manifest), prettyJson(withImage(atlas.manifest, kept ? previous : undefined)));
  for (const [name, svg] of Object.entries(atlas.svgs)) writeFileSync(join(svgDirAbs, `${name}.svg`), svg);
  // SVGs of icons that left the set were written by an earlier render; nothing else in the folder is touched.
  for (const file of readdirSync(svgDirAbs)) {
    const name = file.endsWith(".svg") ? file.slice(0, -4) : "";
    if (isIconName(name) && !atlas.svgs[name]) rmSync(join(svgDirAbs, file));
  }
  const [w, h] = atlas.manifest.size;
  const next = kept
    ? "Same image as before: upload kept."
    : previous
      ? "The image changed: upload again and record the new atlas_image."
      : "Next: upload the PNG once with Roblox Studio's image upload, then record its id with atlas_image.";
  return ok(`Rendered ${icons.length} icons (${finish}, ${cell}px cells) into ${paths.png} (${w}x${h}, ${Math.ceil(atlas.png.length / 1024)} KB), ${paths.manifest} and ${icons.length} SVGs. ${next}`, {
    files: paths,
    size: [w, h],
    bytes: atlas.png.length,
    sha256: atlas.manifest.sha256,
    finish,
    cell,
    icons: icons.length,
    upload: kept ? "kept" : "needed",
  });
}
