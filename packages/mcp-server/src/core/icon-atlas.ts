import { createHash } from "node:crypto";
import { designLayers, packCamera, packDesign, placeLayers, renderPackWork, resampleToCell, type PackLayer } from "./icon-pack.ts";
import { DEFAULT_ICON_INK, parseIconColors, parseIconInk, type IconColorMap, type IconPalette } from "./icon-palette.ts";
import { CORE_ICON_NAMES, ICON_GRID, ICONS, iconRoleColor, isIconName, shapeBounds, shapeCenter, type IconColors, type IconDef, type IconLayer, type IconShape } from "./icons.ts";
import {
  capsuleContour,
  circleContour,
  clipContour,
  encodePng,
  fillContours,
  polygonContour,
  roundRectContour,
  toRgba8,
  type Contour,
  type Image,
} from "./raster.ts";

// Icon atlas (ADR-013): one PNG sprite sheet plus SVGs and a manifest, uploaded once with Roblox's `upload_image`.
// Rendering is deterministic: the same icons, finish and cell size give the same pixels, and the same bytes while zlib
// compresses the same way. The manifest's `pixels` hash is the image's identity; its `sha256` is the file's.

/**
 * pack, the only finish (ADR-042, ADR-047): the owner's icon pack (`icon-pack.ts`): a thick navy outline, faceted
 * bevels with warm shades, a diagonal sheen, a slab of thickness, glints and a slight lean, each icon filling its cell;
 * the pack's own drawings where tools/icon-pack/pd_designs.py has one, RGblox's drawing otherwise.
 */
export const ICON_FINISHES = ["pack"] as const;
export type IconFinish = (typeof ICON_FINISHES)[number];
/**
 * Finishes RGblox drew before 0.7.0 (ADR-047). A manifest that records one is still read, so an atlas already uploaded
 * keeps working; rendering it again draws it in the pack finish.
 */
export const LEGACY_ICON_FINISHES = ["3d", "chunky", "outlined", "shaded", "flat", "sticker", "silhouette", "duotone", "render"] as const;
export type LegacyIconFinish = (typeof LEGACY_ICON_FINISHES)[number];
export const ICON_CELLS = [64, 96, 128] as const;
export type IconCell = (typeof ICON_CELLS)[number];
export const ATLAS_COLUMNS = 8;
export const ATLAS_MAX_SIZE = 1024;
export const ATLAS_FORMAT = "rgblox-icon-atlas/1";

export interface IconAtlasManifest {
  format: typeof ATLAS_FORMAT;
  set: string;
  finish: IconFinish | LegacyIconFinish;
  cell: number;
  size: [number, number];
  /** sha256 of the PNG bytes; a manifest whose hash differs from the PNG on disk is stale. */
  sha256: string;
  /**
   * sha256 of the decoded pixels and the cell layout: the image's identity whatever the PNG compression, which can
   * differ between zlib builds. A render with the same `pixels` keeps the recorded upload.
   */
  pixels: string;
  /**
   * The colours the sheet was rendered with (ADR-022): the ink, and per-icon role colours when any were set. Absent in
   * manifests written before palettes, which were all rendered with the default ink and colours.
   */
  palette?: IconPalette;
  /**
   * sha256 of the drawing code, the layout and every cell's inputs (ADR-023), written by `gui_build`: a render with the
   * same key has the same pixels, so it is not drawn again. Absent in manifests written before it.
   */
  render_key?: string;
  /** `rbxassetid://...` once the PNG is uploaded; absent until then. */
  image?: string;
  icons: Record<string, { offset: [number, number]; size: [number, number] }>;
}

export interface IconAtlasOptions {
  set?: string;
  icons?: readonly string[];
  finish?: IconFinish;
  cell?: number;
  /**
   * Colour of system icons the pack does not draw: #RRGGBB or #RGB, white by default
   * so `ImageColor3` can tint them.
   */
  ink?: string;
  /** Per-icon role colours (base, accent, shade, light) over the icon's own; a system icon reads only base. */
  colors?: Record<string, Partial<IconColors>>;
}

export interface IconAtlas {
  png: Buffer;
  manifest: IconAtlasManifest;
  svgs: Record<string, string>;
}

function rotateAbout(c: Contour, cx: number, cy: number, deg: number): Contour {
  const t = (deg * Math.PI) / 180;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  return c.map((p) => [cx + (p[0] - cx) * cos - (p[1] - cy) * sin, cy + (p[0] - cx) * sin + (p[1] - cy) * cos]);
}

/** Shape outline in grid units. */
export function shapeContour(s: IconShape): Contour {
  switch (s.k) {
    case "circle":
      return circleContour(s.c[0], s.c[1], s.r, 64);
    case "rect":
      return s.r > 0 ? roundRectContour(s.x, s.y, s.w, s.h, Math.min(s.r, s.w / 2, s.h / 2), 12) : polygonContour([[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]]);
    case "bar":
      return capsuleContour(s.a, s.b, s.w, 32);
    case "diamond": {
      const side = s.d * Math.SQRT2;
      const sq = s.r > 0 ? roundRectContour(s.c[0] - side / 2, s.c[1] - side / 2, side, side, Math.min(s.r, side / 2), 12) : polygonContour([[s.c[0] - side / 2, s.c[1] - side / 2], [s.c[0] + side / 2, s.c[1] - side / 2], [s.c[0] + side / 2, s.c[1] + side / 2], [s.c[0] - side / 2, s.c[1] + side / 2]]);
      return rotateAbout(sq, s.c[0], s.c[1], 45);
    }
    case "poly":
      return polygonContour(s.pts);
  }
}

const FAR = 1000;
/** Axis-aligned keep-rect for a half cut (multiples of 90 degrees). */
export function halfRect(half: number, cx: number, cy: number): [number, number, number, number] {
  const q = (((Math.round(half / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  return [
    [cx, -FAR, 2 * FAR, 2 * FAR],
    [-FAR, cy, 2 * FAR, 2 * FAR],
    [cx - 2 * FAR, -FAR, 2 * FAR, 2 * FAR],
    [-FAR, cy - 2 * FAR, 2 * FAR, 2 * FAR],
  ][q] as [number, number, number, number];
}

function layerContour(l: IconLayer): Contour {
  const c = shapeContour(l.shape);
  if (l.half === undefined) return c;
  const [cx, cy] = shapeCenter(l.shape);
  return clipContour(c, halfRect(l.half, cx, cy));
}

/** Shorter side of a shape's box, in grid units. */
function minSide(s: IconShape): number {
  if (s.k === "bar") return s.w;
  const [x0, y0, x1, y1] = shapeBounds(s);
  return Math.min(x1 - x0, y1 - y0);
}

/** The transparent gutter every cell keeps round its icon, px, so a neighbouring cell never bleeds in. */
export function iconGutter(cell: number): number {
  return Math.max(2, Math.round(cell / 32));
}

/**
 * An RGblox drawing as pack layers (24-unit grid): each run of same-role parts is one layer, shaded (bevel, slab,
 * sheen, glints) unless it is light or shading or too thin; a knock cuts every layer before it; rounded corners are
 * a round-joined stroke as wide as the growth, as pd_designs.py rounds its polygons.
 */
export function packLayersOf(def: IconDef, ink: string, colors?: Partial<IconColors>): PackLayer[] {
  const out: PackLayer[] = [];
  let key = "";
  // What earlier layers cover, at 4 px a grid unit: a part drawn mostly on top of them is a detail (eyes, spots,
  // stripes) and stays flat, as the pack's own details do; only parts that shape the silhouette get bevel and glints.
  const res = ICON_GRID * 4;
  const under = new Float32Array(res * res);
  const cover = (piece: Contour[][]) => fillContours(res, res, piece.flat().map((c) => c.map(([x, y]) => [x * 4, y * 4] as const))).a;
  for (const l of def.raster ?? def.layers) {
    const contour = layerContour(l);
    if (contour.length === 0) continue;
    const piece: Contour[][] = [[contour]];
    if (l.round) piece.push(contour.map((p, i) => capsuleContour(p, contour[(i + 1) % contour.length]!, 2 * l.round!, 12)));
    const c = cover(piece);
    if (l.role === "knock") {
      for (const layer of out) (layer.cuts ??= []).push(...piece);
      for (let i = 0; i < c.length; i++) under[i] = under[i]! * (1 - c[i]!);
      key = "";
      continue;
    }
    let area = 0;
    let onTop = 0;
    for (let i = 0; i < c.length; i++) {
      area += c[i]!;
      onTop += Math.min(c[i]!, under[i]!);
      under[i] = Math.max(under[i]!, c[i]!);
    }
    const detail = area > 0 && onTop / area > 0.8;
    const solid = !l.tone && l.role !== "light" && !detail && minSide(l.shape) >= 2.2;
    const k = `${l.role}/${l.tone ? 1 : 0}/${l.half !== undefined ? 1 : 0}/${solid ? 1 : 0}`;
    const last = out[out.length - 1];
    if (last && k === key) {
      last.pieces.push(...piece);
      continue;
    }
    out.push({ color: iconRoleColor(def, l.role, colors, ink), pieces: piece, opts: solid ? {} : { shade: false } });
    key = k;
  }
  return out;
}

/** The pack finish: the pack's drawing of the icon, or RGblox's, rendered as tools/icon-pack/build_pd_icons.py does. */
function renderPack(def: IconDef, cell: number, ink: string, colors?: Partial<IconColors>): Image {
  const design = packDesign(def.name);
  const layers = design ? designLayers(design, packCamera(design.tilt, design.boxed)) : placeLayers(packLayersOf(def, ink, colors), 100 / ICON_GRID, 0, def.iso === true);
  return resampleToCell(renderPackWork(layers, cell), cell, iconGutter(cell));
}

/** One finished cell, in the pack finish. */
export function renderCell(def: IconDef, cell: number, _finish: IconFinish, ink: string, colors?: Partial<IconColors>): Image {
  return renderPack(def, cell, ink, colors);
}

/** Columns of an atlas sheet: 8 at 128 px, 10 at 96, 16 at 64 (sheets stay 1024 px wide or less). */
export function atlasColumns(cell: number): number {
  return Math.min(Math.floor((ATLAS_COLUMNS * 128) / cell), Math.floor(ATLAS_MAX_SIZE / cell));
}

/** Most icons one sheet holds at this cell size. */
export function atlasCapacity(cell: number): number {
  return atlasColumns(cell) * Math.floor(ATLAS_MAX_SIZE / cell);
}

/** A checked atlas request and its layout: everything that decides the sheet's pixels, before any is drawn. */
export interface IconAtlasPlan {
  set: string;
  names: readonly string[];
  finish: IconFinish;
  cell: number;
  ink: string;
  colors: IconColorMap;
  size: [number, number];
  icons: IconAtlasManifest["icons"];
}

/**
 * Checks an atlas request and lays out its sheet without drawing anything. Throws when an icon is unknown or listed
 * twice, the finish or cell is not one of the known ones, the icons do not fit a 1024 px sheet at that cell size, or
 * the ink or a per-icon colour is not a hex colour (or names an unknown icon or role).
 */
export function planIconAtlas(opts: IconAtlasOptions = {}): IconAtlasPlan {
  const names = opts.icons && opts.icons.length > 0 ? [...opts.icons] : [...CORE_ICON_NAMES];
  const unknown = names.filter((n) => !isIconName(n));
  if (unknown.length > 0) throw new Error(`unknown icon(s): ${unknown.join(", ")}`);
  const cell = opts.cell ?? 128;
  if (!(ICON_CELLS as readonly number[]).includes(cell)) throw new Error(`cell must be one of ${ICON_CELLS.join(", ")}`);
  const finish = opts.finish ?? "pack";
  if (!(ICON_FINISHES as readonly string[]).includes(finish)) throw new Error(`finish must be one of ${ICON_FINISHES.join(", ")}`);
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) throw new Error(`icon listed twice: ${dup}`);
  const columns = atlasColumns(cell);
  const capacity = atlasCapacity(cell);
  if (names.length > capacity) throw new Error(`${names.length} icons do not fit one ${ATLAS_MAX_SIZE}px atlas at cell ${cell} (max ${capacity}); split them into two sets`);
  const inkOk = parseIconInk(opts.ink ?? DEFAULT_ICON_INK, "ink");
  if ("error" in inkOk) throw new Error(inkOk.error);
  let colors: IconColorMap = {};
  if (opts.colors !== undefined) {
    const parsed = parseIconColors(opts.colors, "colors");
    if ("error" in parsed) throw new Error(parsed.error);
    colors = parsed.colors;
  }
  // Tight sheet: a short set is one row as wide as its icons, so the upload carries no empty cells.
  const icons: IconAtlasManifest["icons"] = {};
  names.forEach((name, i) => {
    icons[name] = { offset: [(i % columns) * cell, Math.floor(i / columns) * cell], size: [cell, cell] };
  });
  const size: [number, number] = [Math.min(names.length, columns) * cell, Math.ceil(names.length / columns) * cell];
  return { set: opts.set ?? "icons", names, finish, cell, ink: inkOk.ink, colors, size, icons };
}

/** One finished cell of a plan as straight RGBA8 bytes (`cell` x `cell` x 4): the expensive step. */
export function renderCellRgba(plan: IconAtlasPlan, name: string): Uint8Array {
  return toRgba8(renderCell(ICONS[name]!, plan.cell, plan.finish, plan.ink, plan.colors[name]));
}

/** Where a sheet's cells come from: rendered here, or a cache's copy of the same bytes (`icon-cache.ts`). */
export type CellSource = (plan: IconAtlasPlan, name: string) => Uint8Array;

/**
 * The sheet's RGBA8 bytes, cell by cell, and its `pixels` identity: sha256 of the finish, cell, size and layout, then
 * the bytes. Cells convert to RGBA8 pixel by pixel, so assembling converted cells gives the bytes of converting the
 * assembled sheet.
 */
export function atlasPixels(plan: IconAtlasPlan, cells: CellSource = renderCellRgba): { rgba: Uint8Array; pixels: string } {
  const [w, h] = plan.size;
  const rgba = new Uint8Array(w * h * 4);
  const stride = plan.cell * 4;
  for (const name of plan.names) {
    const img = cells(plan, name);
    if (img.length !== plan.cell * stride) throw new Error(`cell ${name} has ${img.length} bytes, not ${plan.cell * stride}`);
    const [x, y] = plan.icons[name]!.offset;
    for (let row = 0; row < plan.cell; row++) rgba.set(img.subarray(row * stride, (row + 1) * stride), ((y + row) * w + x) * 4);
  }
  const pixels = createHash("sha256")
    .update(JSON.stringify({ finish: plan.finish, cell: plan.cell, size: plan.size, icons: plan.icons }))
    .update(rgba)
    .digest("hex");
  return { rgba, pixels };
}

/** The SVG of every icon in a plan, in its colours (SVGs have no finish). */
export function atlasSvgs(plan: IconAtlasPlan): Record<string, string> {
  return Object.fromEntries(plan.names.map((name) => [name, iconSvg(name, { ink: plan.ink, colors: plan.colors[name] })]));
}

/** The palette a plan renders with, as manifests record it: the ink, and per-icon colours when any are set. */
export function planPalette(plan: IconAtlasPlan): IconPalette {
  return { ink: plan.ink, ...(Object.keys(plan.colors).length > 0 ? { colors: plan.colors } : {}) };
}

/** PNG, SVGs and manifest of an assembled sheet. */
export function encodeIconAtlas(plan: IconAtlasPlan, sheet: { rgba: Uint8Array; pixels: string }): IconAtlas {
  const [w, h] = plan.size;
  const png = encodePng(w, h, sheet.rgba);
  return {
    png,
    svgs: atlasSvgs(plan),
    manifest: {
      format: ATLAS_FORMAT,
      set: plan.set,
      finish: plan.finish,
      cell: plan.cell,
      size: [w, h],
      sha256: sha256(png),
      pixels: sheet.pixels,
      palette: planPalette(plan),
      icons: plan.icons,
    },
  };
}

/**
 * Renders the atlas: plan, cells, sheet, PNG. Throws as `planIconAtlas` does. `cells` may serve cells from a cache;
 * the result is the same bytes either way. The manifest records the palette used.
 */
export function renderIconAtlas(opts: IconAtlasOptions = {}, cells?: CellSource): IconAtlas {
  const plan = planIconAtlas(opts);
  return encodeIconAtlas(plan, atlasPixels(plan, cells));
}

export function sha256(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

// ---- SVG ----

function n(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

/** Rounded polygon corners in SVG: a stroke of the fill colour with round joins, as wide as the growth. */
function roundAttrs(round: number | undefined, fill: string): string {
  return round ? ` stroke="${fill}" stroke-width="${n(round * 2)}" stroke-linejoin="round"` : "";
}

function shapeSvg(s: IconShape, fill: string, round?: number): string {
  switch (s.k) {
    case "circle":
      return `<circle cx="${n(s.c[0])}" cy="${n(s.c[1])}" r="${n(s.r)}" fill="${fill}"/>`;
    case "rect":
      return `<rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}"${s.r > 0 ? ` rx="${n(Math.min(s.r, s.w / 2, s.h / 2))}"` : ""} fill="${fill}"/>`;
    case "bar":
      return `<line x1="${n(s.a[0])}" y1="${n(s.a[1])}" x2="${n(s.b[0])}" y2="${n(s.b[1])}" stroke="${fill}" stroke-width="${n(s.w)}" stroke-linecap="round"/>`;
    case "diamond": {
      const side = s.d * Math.SQRT2;
      return `<rect x="${n(s.c[0] - side / 2)}" y="${n(s.c[1] - side / 2)}" width="${n(side)}" height="${n(side)}"${s.r > 0 ? ` rx="${n(s.r)}"` : ""} transform="rotate(45 ${n(s.c[0])} ${n(s.c[1])})" fill="${fill}"/>`;
    }
    case "poly":
      return `<polygon points="${s.pts.map((p) => `${n(p[0])},${n(p[1])}`).join(" ")}" fill="${fill}"${roundAttrs(round, fill)}/>`;
  }
}

/** SVG (viewBox 0 0 24 24) of the atlas layers; knocks become masks over what is below them. */
export function iconSvg(name: string, opts: { ink?: string; colors?: Partial<IconColors> } = {}): string {
  const def = ICONS[name];
  if (!def) throw new Error(`unknown icon: ${name}`);
  const defs: string[] = [];
  let body = "";
  (def.raster ?? def.layers).forEach((l, i) => {
    if (l.half !== undefined) {
      const [cx, cy] = shapeCenter(l.shape);
      const [x, y, w, h] = halfRect(l.half, cx, cy);
      defs.push(`<clipPath id="h${i}"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/></clipPath>`);
    }
    const clip = l.half !== undefined ? ` clip-path="url(#h${i})"` : "";
    if (l.role === "knock") {
      defs.push(`<mask id="k${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><g${clip}>${shapeSvg(l.shape, "#000", l.round)}</g></mask>`);
      body = `<g mask="url(#k${i})">${body}</g>`;
      return;
    }
    const el = shapeSvg(l.shape, iconRoleColor(def, l.role, opts.colors, opts.ink ?? "#FFFFFF"), l.round);
    body += clip ? `<g${clip}>${el}</g>` : el;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${body}</svg>\n`;
}

