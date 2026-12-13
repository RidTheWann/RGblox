import { createHash } from "node:crypto";
import { addGlints, extrude, heightField, POV, shadeFace } from "./icon-3d.ts";
import { iconScene } from "./icon-models.ts";
import { designLayers, packCamera, packDesign, placeLayers, renderPackWork, resampleToCell, type PackLayer } from "./icon-pack.ts";
import { DEFAULT_ICON_INK, parseIconColors, parseIconInk, type IconColorMap, type IconPalette } from "./icon-palette.ts";
import { renderScene } from "./icon-render.ts";
import { CORE_ICON_NAMES, ICON_GRID, ICONS, iconRoleColor, isIconName, shapeBounds, shapeCenter, type IconColors, type IconDef, type IconLayer, type IconShape } from "./icons.ts";
import {
  blurMask,
  blurReach,
  capsuleContour,
  circleContour,
  clipContour,
  cutMask,
  dilateMask,
  encodePng,
  eraseMask,
  erodeMask,
  fillContours,
  newImage,
  newMask,
  paintMask,
  polygonContour,
  roundRectContour,
  shiftMask,
  toRgba8,
  transformContour,
  type Contour,
  type Image,
  type Mask,
  type Rgba,
} from "./raster.ts";

// Icon atlas (ADR-013): one PNG sprite sheet plus SVGs and a manifest, uploaded once with Roblox's `upload_image`.
// Rendering is deterministic: the same icons, finish and cell size give the same pixels, and the same bytes while zlib
// compresses the same way. The manifest's `pixels` hash is the image's identity; its `sha256` is the file's.

/**
 * 3d (default): a small thick object seen from the top left, lit in two soft steps, with white glints on content icons
 * and a navy outline (`icon-3d.ts`). flat: colours only. shaded: colours plus a darker band along the bottom of every
 * part (cel shading). outlined: shaded plus a dark outline. chunky: outlined plus a hard drop shadow below, the
 * chunky look of hand-made game icon packs. sticker: shaded with a white die-cut rim and a soft shadow. silhouette:
 * one ink, parts separated by thin gaps (white by default, so `ImageColor3` tints it; black with ink "#000000").
 * duotone: two tones of one ink. render: an offline 3D render (`icon-render.ts`) of the icon's hand-built model, or of
 * its drawing extruded for icons without one: three-quarter camera, studio light, materials, no outline (ADR-019).
 * pack: the owner's icon pack (`icon-pack.ts`, ADR-042): a thick navy outline, faceted bevels with warm shades, a
 * diagonal sheen, a slab of thickness, glints and a slight lean, each icon filling its cell; the pack's own drawings
 * where tools/icon-pack/pd_designs.py has one, RGblox's drawing otherwise.
 */
export const ICON_FINISHES = ["3d", "chunky", "outlined", "shaded", "flat", "sticker", "silhouette", "duotone", "render", "pack"] as const;
export type IconFinish = (typeof ICON_FINISHES)[number];
export const ICON_CELLS = [64, 96, 128] as const;
export type IconCell = (typeof ICON_CELLS)[number];
export const ATLAS_COLUMNS = 8;
export const ATLAS_MAX_SIZE = 1024;
export const ATLAS_FORMAT = "rgblox-icon-atlas/1";

export interface IconAtlasManifest {
  format: typeof ATLAS_FORMAT;
  set: string;
  finish: IconFinish;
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
   * Colour of system icons, and of every icon in the silhouette and duotone finishes: #RRGGBB or #RGB, white by default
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

function hexRgba(hex: string, a = 1): Rgba {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a };
}

function luminance(c: Rgba): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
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

/**
 * The icon painted into a `px`-square image, transparent where knocks cut (or painted `knock` when given). `form`
 * leaves out shading layers (`tone`), for finishes that light the form themselves.
 */
export function renderIcon(
  def: IconDef,
  px: number,
  opts: { ink?: string; colors?: Partial<IconColors>; knock?: string; inset?: number; shade?: boolean; form?: boolean } = {},
): Image {
  const inset = opts.inset ?? 0;
  const scale = (px - 2 * inset) / ICON_GRID;
  // Cel shading: each run of same-role parts is filled as one shape (nonzero union, so overlaps leave no seams),
  // then gets a darker band along its bottom edge, as if lit from above.
  const band = Math.max(1, Math.round(px / 40));
  const img = newImage(px, px);
  let group: { role: string; contours: Contour[]; round: number; color: Rgba; shade: boolean } | undefined;
  const flush = () => {
    if (!group) return;
    let m = fillContours(px, px, group.contours);
    if (group.round > 0) m = dilateMask(m, group.round * scale);
    paintMask(img, m, group.color);
    if (opts.shade && group.shade) paintMask(img, cutMask(m, shiftMask(m, -Math.round(band * 0.4), -band)), darken(group.color, 0.78));
    group = undefined;
  };
  for (const l of def.raster ?? def.layers) {
    if (opts.form && l.tone) continue;
    if (l.role === "knock" || l.half !== undefined) {
      flush();
      const m = layerMask(l, px, scale, inset);
      if (!m) continue;
      if (l.role !== "knock") paintMask(img, m, hexRgba(iconRoleColor(def, l.role, opts.colors, opts.ink)));
      else if (opts.knock) paintMask(img, m, hexRgba(opts.knock));
      else eraseMask(img, m);
      continue;
    }
    const contour = layerContour(l);
    if (contour.length === 0) continue;
    const round = l.round ?? 0;
    if (group && (group.role !== l.role || group.round !== round)) flush();
    const shade = l.role !== "light" && minSide(l.shape) >= 2.2;
    const scaled = transformContour(contour, scale, inset, inset);
    if (group) {
      group.contours.push(scaled);
      group.shade = group.shade || shade;
    } else {
      group = { role: l.role, contours: [scaled], round, color: hexRgba(iconRoleColor(def, l.role, opts.colors, opts.ink)), shade };
    }
  }
  flush();
  return img;
}

/** A layer's coverage mask at `px`, or undefined when it is empty. `round` grows a polygon to soften its corners. */
function layerMask(l: IconLayer, px: number, scale: number, inset: number): Mask | undefined {
  const contour = layerContour(l);
  if (contour.length === 0) return undefined;
  const m = fillContours(px, px, [transformContour(contour, scale, inset, inset)]);
  return l.round ? dilateMask(m, l.round * scale) : m;
}

function darken(c: Rgba, f: number): Rgba {
  return { r: c.r * f, g: c.g * f, b: c.b * (f + (1 - f) * 0.25), a: c.a };
}

/** Shorter side of a shape's box, in grid units. */
function minSide(s: IconShape): number {
  if (s.k === "bar") return s.w;
  const [x0, y0, x1, y1] = shapeBounds(s);
  return Math.min(x1 - x0, y1 - y0);
}

/**
 * One ink. A part whose role differs from the part below it reads as a separate piece: a detail that lies inside the
 * shape (eyes, clock hands, a lock) is cut out as a hole; a piece on the outline (a lid, a wheel) is set off by a thin
 * transparent gap. Highlights and shading halves describe light, not form, and merge into the silhouette.
 */
function renderSilhouette(def: IconDef, px: number, ink: string, inset: number): Image {
  const scale = (px - 2 * inset) / ICON_GRID;
  const gap = Math.max(1, (px / 128) * 3.2);
  const img = newImage(px, px);
  const color = hexRgba(ink);
  let prev: string | undefined;
  // Silhouette before the current run of cut-out details, so the second eye is tested against the face, not the hole.
  let cutBase: Mask | undefined;
  for (const l of def.raster ?? def.layers) {
    const m = layerMask(l, px, scale, inset);
    if (!m) continue;
    if (l.role === "knock") {
      eraseMask(img, m);
      continue;
    }
    const formPart = l.role !== "light" && !l.tone && (l.half === undefined || l.role === "accent");
    if (formPart && prev !== undefined) {
      if (l.role !== prev) cutBase = erodeMask(alphaMask(img), gap);
      if (cutBase && insideOf(m, cutBase)) {
        eraseMask(img, m);
        prev = l.role;
        continue;
      }
      if (l.role !== prev) eraseMask(img, dilateMask(m, gap));
    }
    if (formPart && l.role !== prev) cutBase = undefined;
    paintMask(img, m, color);
    if (formPart) prev = l.role;
  }
  return img;
}

/** True when at least 97 % of `part`'s coverage lies inside `whole`. */
function insideOf(part: Mask, whole: Mask): boolean {
  let total = 0;
  let inside = 0;
  for (let i = 0; i < part.a.length; i++) {
    const v = part.a[i]!;
    if (v <= 0) continue;
    total += v;
    inside += Math.min(v, whole.a[i]!);
  }
  return total > 0 && inside / total >= 0.97;
}

function alphaMask(img: Image): Mask {
  const m = newMask(img.w, img.h);
  for (let i = 0; i < img.w * img.h; i++) m.a[i] = img.px[i * 4 + 3]!;
  return m;
}

/** Composites `top` over `bottom` (both premultiplied, same size). */
function over(bottom: Image, top: Image): void {
  const b = bottom.px;
  const t = top.px;
  for (let i = 0; i < b.length; i += 4) {
    const keep = 1 - t[i + 3]!;
    b[i] = t[i]! + b[i]! * keep;
    b[i + 1] = t[i + 1]! + b[i + 1]! * keep;
    b[i + 2] = t[i + 2]! + b[i + 2]! * keep;
    b[i + 3] = t[i + 3]! + b[i + 3]! * keep;
  }
}

/** How far below its rim a finish's shadow hangs, in px: chunky drops a hard copy, sticker a blurred one. */
function shadowDrop(finish: IconFinish, cell: number): number {
  const unit = cell / 128;
  if (finish === "chunky") return Math.round(5 * unit);
  if (finish === "sticker") return Math.round(4 * unit) + blurReach(2.5 * unit);
  return 0;
}

/** The image moved up by `dy` whole pixels; rows that come in at the bottom are transparent. */
function raise(img: Image, dy: number): Image {
  if (dy <= 0) return img;
  const out = newImage(img.w, img.h);
  out.px.set(img.px.subarray(dy * img.w * 4));
  return out;
}

/** The image moved by whole pixels; what comes in at the edges is transparent. */
function shiftImage(img: Image, dx: number, dy: number): Image {
  const out = newImage(img.w, img.h);
  const sx = Math.round(dx);
  const sy = Math.round(dy);
  const x0 = Math.max(0, sx);
  const x1 = Math.min(img.w, img.w + sx);
  if (x1 <= x0) return out;
  for (let y = Math.max(0, sy); y < Math.min(img.h, img.h + sy); y++) {
    const src = ((y - sy) * img.w + x0 - sx) * 4;
    out.px.set(img.px.subarray(src, src + (x1 - x0) * 4), (y * img.w + x0) * 4);
  }
  return out;
}

/**
 * The 3d finish: walls swept toward the top left under the lit face, knock holes kept open, glints on content icons,
 * then the whole body centred (shifted back by half the walls' reach) and outlined. Isometric drawings get no walls.
 */
function render3d(def: IconDef, cell: number, ink: string, colors?: Partial<IconColors>): Image {
  const unit = cell / 128;
  const depth = def.iso ? 0 : POV.depth * unit;
  const dl = Math.hypot(POV.dir[0], POV.dir[1]);
  const ex = (depth * POV.dir[0]) / dl;
  const ey = (depth * POV.dir[1]) / dl;
  const margin = Math.round(cell / 16) + Math.ceil(Math.max(Math.abs(ex), Math.abs(ey)) / 2);
  const albedo = renderIcon(def, cell, { ink, colors, inset: margin, form: true });
  const face = alphaMask(albedo);
  const body = extrude(face, albedo, depth, POV.dir);
  // Knock holes stay see-through: no wall shows inside them, however thick the icon. Only the walls are cut, and only
  // where a knock opened the icon (solid minus face), so the face's own anti-aliased edges keep the wall behind them.
  const solid = alphaMask(renderIcon(def, cell, { ink, colors, inset: margin, form: true, knock: "#000000" }));
  const holes = newMask(cell, cell);
  for (let i = 0; i < holes.a.length; i++) holes.a[i] = Math.max(0, solid.a[i]! - face.a[i]!);
  eraseMask(body, holes);
  over(body, shadeFace(albedo, heightField(def, cell, margin), unit));
  if (def.kind === "content") addGlints(body, face, unit);
  const centred = shiftImage(body, -Math.round(ex / 2), -Math.round(ey / 2));
  const out = newImage(cell, cell);
  const lightInk = luminance(hexRgba(ink)) > 0.5;
  paintMask(out, dilateMask(alphaMask(centred), POV.outline * unit), hexRgba(def.kind === "system" && !lightInk ? "#FFFFFF" : POV.outlineColor));
  over(out, centred);
  return out;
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

/**
 * One finished cell: the icon plus the finish's outline, tone or shadow. A finish whose shadow hangs below the icon
 * shrinks it by the drop and lifts it by half, so icon and shadow sit centred with a clear gutter round the cell.
 */
export function renderCell(def: IconDef, cell: number, finish: IconFinish, ink: string, colors?: Partial<IconColors>): Image {
  if (finish === "3d") return render3d(def, cell, ink, colors);
  // The render finish (ADR-019): the icon's 3D model, or its drawing extruded, ray-marched under the studio rig.
  if (finish === "render") return renderScene(iconScene(def, ink, colors), cell);
  if (finish === "pack") return renderPack(def, cell, ink, colors);
  const lift = Math.ceil(shadowDrop(finish, cell) / 2);
  const margin = Math.round(cell / 16) + lift;
  const unit = cell / 128;
  if (finish === "silhouette") return renderSilhouette(def, cell, ink, margin);
  if (finish === "duotone") {
    // Two opaque tones of one ink (light roles at 60 %), so `ImageColor3` tints the whole icon and edges stay clean.
    const c = hexRgba(ink);
    const hex = (v: number) => Math.round(v * 0.6 * 255).toString(16).padStart(2, "0");
    const soft = `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
    const tones = def.kind === "system" ? undefined : { base: soft, light: soft, shade: ink, accent: ink };
    return renderIcon(def, cell, { ink, colors: tones, inset: margin });
  }
  const icon = raise(renderIcon(def, cell, { ink, colors, inset: margin, shade: finish !== "flat" }), lift);
  if (finish === "flat" || finish === "shaded") return icon;
  const silhouette = alphaMask(icon);
  const out = newImage(cell, cell);
  // The rim must contrast with the ink: dark for light or coloured icons, white for a dark system ink.
  const lightInk = luminance(hexRgba(ink)) > 0.5;
  const dark = hexRgba(def.kind === "system" && !lightInk ? "#FFFFFF" : OUTLINE);
  if (finish === "outlined") {
    paintMask(out, dilateMask(silhouette, 5 * unit), dark);
  } else if (finish === "chunky") {
    // Outline plus the same outline dropped a few pixels: reads as a thick sticker edge with a hard shadow.
    const outline = dilateMask(silhouette, 5 * unit);
    paintMask(out, shiftMask(outline, 0, Math.round(5 * unit)), dark);
    paintMask(out, outline, dark);
  } else {
    const outline = dilateMask(silhouette, 6 * unit);
    const shadow = blurMask(shiftMask(outline, 0, Math.round(4 * unit)), 2.5 * unit);
    paintMask(out, shadow, hexRgba("#000000", 0.35));
    paintMask(out, outline, hexRgba(def.kind === "system" && lightInk ? OUTLINE : "#FFFFFF"));
  }
  over(out, icon);
  return out;
}

/** Outline and hard-shadow colour: a near-black with a little blue, softer than pure black. */
export const OUTLINE = "#1B1D29";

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
  const finish = opts.finish ?? "3d";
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

