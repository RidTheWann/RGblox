import { deflateSync } from "node:zlib";

/**
 * Dependency-free 2D rasterizer for icon sprite sheets: anti-aliased polygon fill, coverage-mask operations,
 * premultiplied compositing and a deterministic PNG encoder.
 *
 * Coordinates are y-down screen pixels; pixel (x, y) covers the square [x, x + 1) x [y, y + 1).
 * Orientation: shape helpers return contours with POSITIVE shoelace area, which in y-down coordinates means
 * clockwise as seen on screen (right, then down, then left, then up). Reverse a contour to cut a hole.
 */

export type Pt = readonly [number, number];
export type Contour = Pt[];
/** Coverage mask, row-major, values 0..1. */
export interface Mask {
  readonly w: number;
  readonly h: number;
  readonly a: Float32Array;
}
/** Straight-alpha color, channels 0..1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}
/** Premultiplied RGBA image, channels 0..1, length w*h*4. */
export interface Image {
  readonly w: number;
  readonly h: number;
  readonly px: Float32Array;
}

/** Vertical samples per pixel row; each sample row gets exact horizontal coverage. A power of two keeps sums exact. */
const SUBROWS = 64;

function checkSize(w: number, h: number): void {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 0 || h < 0) throw new RangeError(`invalid size ${w}x${h}`);
}

function sameSize(a: Mask, b: Mask): void {
  if (a.w !== b.w || a.h !== b.h) throw new RangeError(`mask sizes differ: ${a.w}x${a.h} vs ${b.w}x${b.h}`);
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/** Empty (all zero) coverage mask. */
export function newMask(w: number, h: number): Mask {
  checkSize(w, h);
  return { w, h, a: new Float32Array(w * h) };
}

function copyMask(m: Mask): Mask {
  return { w: m.w, h: m.h, a: new Float32Array(m.a) };
}

/**
 * Nonzero-winding fill with anti-aliased coverage. Each pixel row is sampled by 64 sub-rows; on each sub-row the
 * spans with nonzero winding get exact horizontal area coverage, so overlapping contours never over-count and
 * opposite-winding contours cut holes. Coverage is clamped to [0, 1]. Contours are closed implicitly; any
 * orientation; points may lie outside the mask.
 */
export function fillContours(w: number, h: number, contours: readonly Contour[]): Mask {
  const out = newMask(w, h);
  if (w === 0 || h === 0) return out;

  // Edge table: upper endpoint (x, y), lower y, slope dx/dy and winding direction. Horizontal edges never cross a sample row.
  const ex: number[] = [];
  const ey: number[] = [];
  const eyMax: number[] = [];
  const eSlope: number[] = [];
  const eDir: number[] = [];
  for (const c of contours) {
    const n = c.length;
    if (n < 2) continue;
    for (let i = 0; i < n; i++) {
      const p = c[i]!;
      const q = c[(i + 1) % n]!;
      const x0 = p[0];
      const y0 = p[1];
      const x1 = q[0];
      const y1 = q[1];
      if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) {
        throw new RangeError("contour point is not finite");
      }
      if (y0 === y1) continue;
      const down = y1 > y0;
      ex.push(down ? x0 : x1);
      ey.push(down ? y0 : y1);
      eyMax.push(down ? y1 : y0);
      eSlope.push((x1 - x0) / (y1 - y0));
      eDir.push(down ? 1 : -1);
    }
  }
  const count = ex.length;
  if (count === 0) return out;
  const order = Array.from({ length: count }, (_, i) => i).sort((i, j) => ey[i]! - ey[j]! || i - j);

  const cov = new Float64Array(w);
  const delta = new Float64Array(w + 1);
  const act: number[] = [];
  const xs: number[] = [];
  const weight = 1 / SUBROWS;
  let next = 0;
  let rowStarted = -1;

  const span = (xa: number, xb: number): void => {
    if (xa < 0) xa = 0;
    if (xb > w) xb = w;
    if (xb <= xa) return;
    const ia = Math.floor(xa);
    const ib = Math.floor(xb);
    if (ia === ib) {
      cov[ia] = cov[ia]! + (xb - xa) * weight;
      return;
    }
    cov[ia] = cov[ia]! + (ia + 1 - xa) * weight;
    delta[ia + 1] = delta[ia + 1]! + weight;
    delta[ib] = delta[ib]! - weight;
    if (ib < w) cov[ib] = cov[ib]! + (xb - ib) * weight;
  };

  const flushRow = (row: number): void => {
    let run = 0;
    const base = row * w;
    for (let x = 0; x < w; x++) {
      run += delta[x]!;
      out.a[base + x] = clamp01(cov[x]! + run);
    }
    cov.fill(0);
    delta.fill(0);
  };

  const lastSub = h * SUBROWS;
  let sub = Math.max(0, Math.floor(ey[order[0]!]! * SUBROWS - 0.5));
  while (sub < lastSub) {
    const ys = (sub + 0.5) / SUBROWS;
    // Active edges satisfy ymin <= ys < ymax (half-open, so shared vertices count once).
    let keep = 0;
    for (let k = 0; k < act.length; k++) {
      const e = act[k]!;
      if (eyMax[e]! > ys) act[keep++] = e;
    }
    act.length = keep;
    while (next < count && ey[order[next]!]! <= ys) {
      const e = order[next++]!;
      if (eyMax[e]! > ys) act.push(e);
    }
    if (act.length === 0) {
      if (next >= count) break;
      // Jump to the first sub-row the next edge can cover.
      const jump = Math.ceil(ey[order[next]!]! * SUBROWS - 0.5);
      sub = Math.max(sub + 1, jump);
      continue;
    }
    // Crossings at this sample row; insertion sort keeps the order from the previous sub-row (nearly sorted).
    xs.length = act.length;
    for (let k = 0; k < act.length; k++) {
      const e = act[k]!;
      const x = ex[e]! + (ys - ey[e]!) * eSlope[e]!;
      let j = k - 1;
      while (j >= 0 && xs[j]! > x) {
        xs[j + 1] = xs[j]!;
        act[j + 1] = act[j]!;
        j--;
      }
      xs[j + 1] = x;
      act[j + 1] = e;
    }
    const row = Math.floor(sub / SUBROWS);
    if (row !== rowStarted) {
      if (rowStarted >= 0) flushRow(rowStarted);
      rowStarted = row;
    }
    let wind = 0;
    let start = 0;
    for (let k = 0; k < act.length; k++) {
      const before = wind;
      wind += eDir[act[k]!]!;
      if (before === 0 && wind !== 0) start = xs[k]!;
      else if (before !== 0 && wind === 0) span(start, xs[k]!);
    }
    sub++;
  }
  if (rowStarted >= 0) flushRow(rowStarted);
  return out;
}

/** Union: per-pixel maximum of two same-sized masks. */
export function maxMask(a: Mask, b: Mask): Mask {
  sameSize(a, b);
  const out = newMask(a.w, a.h);
  for (let i = 0; i < out.a.length; i++) out.a[i] = Math.max(a.a[i]!, b.a[i]!);
  return out;
}

/** Subtraction: a * (1 - b) per pixel. */
export function cutMask(a: Mask, b: Mask): Mask {
  sameSize(a, b);
  const out = newMask(a.w, a.h);
  for (let i = 0; i < out.a.length; i++) out.a[i] = a.a[i]! * (1 - b.a[i]!);
  return out;
}

/**
 * Morphological dilation by a disk of `radius` px (fractional allowed). Coverage is read as a distance proxy
 * (0.5 on the edge), so each covered source pixel extends coverage + radius - |offset| to its neighbours; this keeps
 * edges anti-aliased. Result >= input everywhere. radius <= 0 returns a copy.
 */
export function dilateMask(m: Mask, radius: number): Mask {
  const out = copyMask(m);
  if (!(radius > 0)) return out;
  const reach = Math.ceil(radius + 1);
  const offX: number[] = [];
  const offY: number[] = [];
  const offK: number[] = [];
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const k = radius - Math.hypot(dx, dy);
      if (k <= -1) continue;
      offX.push(dx);
      offY.push(dy);
      offK.push(k);
    }
  }
  const { w, h } = m;
  // A full pixel whose 8 neighbours are full adds nothing: for any target, the neighbour one step toward it is
  // closer, so it gives at least as much. Skipping such pixels keeps the result identical and the cost per edge.
  const full = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m.a[y * w + x]! >= 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = m.a[y * w + x]!;
      if (v <= 0) continue;
      if (v >= 1 && full(x - 1, y - 1) && full(x, y - 1) && full(x + 1, y - 1) && full(x - 1, y) && full(x + 1, y) && full(x - 1, y + 1) && full(x, y + 1) && full(x + 1, y + 1)) continue;
      for (let k = 0; k < offK.length; k++) {
        const qx = x + offX[k]!;
        const qy = y + offY[k]!;
        if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
        const nv = Math.min(1, v + offK[k]!);
        const q = qy * w + qx;
        if (nv > out.a[q]!) out.a[q] = nv;
      }
    }
  }
  return out;
}

/** Morphological erosion by a disk of `radius` px: the mask shrunk by dilating its outside. radius <= 0 copies. */
export function erodeMask(m: Mask, radius: number): Mask {
  if (!(radius > 0)) return copyMask(m);
  const outside = newMask(m.w, m.h);
  for (let i = 0; i < outside.a.length; i++) outside.a[i] = 1 - clamp01(m.a[i]!);
  const grown = dilateMask(outside, radius);
  const out = newMask(m.w, m.h);
  for (let i = 0; i < out.a.length; i++) out.a[i] = clamp01(1 - grown.a[i]!);
  return out;
}

/** Integer shift; pixels shifted out are dropped, uncovered pixels are 0. Non-integer dx/dy are rounded. */
export function shiftMask(m: Mask, dx: number, dy: number): Mask {
  const out = newMask(m.w, m.h);
  const sx = Math.round(dx);
  const sy = Math.round(dy);
  const { w, h } = m;
  const x0 = Math.max(0, sx);
  const x1 = Math.min(w, w + sx);
  if (x1 <= x0) return out;
  for (let y = Math.max(0, sy); y < Math.min(h, h + sy); y++) {
    const src = (y - sy) * w;
    out.a.set(m.a.subarray(src + x0 - sx, src + x1 - sx), y * w + x0);
  }
  return out;
}

/** Odd box widths whose three-pass convolution approximates a gaussian of standard deviation `sigma`. */
function gaussBoxes(sigma: number): number[] {
  const n = 3;
  const ideal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let lo = Math.floor(ideal);
  if (lo % 2 === 0) lo--;
  const hi = lo + 2;
  const mIdeal = (12 * sigma * sigma - n * lo * lo - 4 * n * lo - 3 * n) / (-4 * lo - 4);
  const m = Math.round(mIdeal);
  return Array.from({ length: n }, (_, i) => (i < m ? lo : hi));
}

/** How many px `blurMask(m, radius)` spreads coverage beyond the mask's edge. */
export function blurReach(radius: number): number {
  if (!(radius > 0)) return 0;
  return gaussBoxes(radius).reduce((sum, size) => sum + Math.max(0, (size - 1) / 2), 0);
}

/** Box blur of `len` samples at `src[off + i * step]` with half-width r; samples outside the line count as 0. */
function boxLine(src: Float32Array, off: number, step: number, len: number, r: number, line: Float64Array): void {
  for (let i = 0; i < len; i++) line[i] = src[off + i * step]!;
  const inv = 1 / (2 * r + 1);
  let sum = 0;
  for (let i = 0; i < Math.min(r, len); i++) sum += line[i]!;
  for (let i = 0; i < len; i++) {
    const add = i + r;
    if (add < len) sum += line[add]!;
    const drop = i - r - 1;
    if (drop >= 0) sum -= line[drop]!;
    src[off + i * step] = Math.max(0, sum * inv);
  }
}

/**
 * Three box-blur passes approximating a gaussian whose standard deviation is `radius` px (the CSS `blur()`
 * convention). Pixels beyond the edges count as 0, so total coverage is preserved for shapes away from the edges.
 * radius <= 0 returns a copy.
 */
export function blurMask(m: Mask, radius: number): Mask {
  const out = copyMask(m);
  if (!(radius > 0)) return out;
  const { w, h } = m;
  const line = new Float64Array(Math.max(w, h));
  for (const size of gaussBoxes(radius)) {
    const r = (size - 1) / 2;
    if (r <= 0) continue;
    for (let y = 0; y < h; y++) boxLine(out.a, y * w, 1, w, r, line);
    for (let x = 0; x < w; x++) boxLine(out.a, x, w, h, r, line);
  }
  return out;
}

/** Transparent premultiplied image. */
export function newImage(w: number, h: number): Image {
  checkSize(w, h);
  return { w, h, px: new Float32Array(w * h * 4) };
}

/** Calls `fn(maskIndex, pixelIndex)` for every mask pixel that lands inside the image at offset (x0, y0). */
function overlap(img: Image, m: Mask, x0: number, y0: number, fn: (mi: number, pi: number) => void): void {
  const ox = Math.round(x0);
  const oy = Math.round(y0);
  const mxStart = Math.max(0, -ox);
  const mxEnd = Math.min(m.w, img.w - ox);
  const myStart = Math.max(0, -oy);
  const myEnd = Math.min(m.h, img.h - oy);
  for (let my = myStart; my < myEnd; my++) {
    for (let mx = mxStart; mx < mxEnd; mx++) fn(my * m.w + mx, ((my + oy) * img.w + mx + ox) * 4);
  }
}

/** Source-over composite of `color` through mask `m` placed at integer offset (x0, y0). Mask pixels outside the image are ignored. */
export function paintMask(img: Image, m: Mask, color: Rgba, x0 = 0, y0 = 0): void {
  const r = clamp01(color.r);
  const g = clamp01(color.g);
  const b = clamp01(color.b);
  const alpha = clamp01(color.a);
  const px = img.px;
  overlap(img, m, x0, y0, (mi, pi) => {
    const c = clamp01(m.a[mi]!) * alpha;
    if (c <= 0) return;
    const keep = 1 - c;
    px[pi] = r * c + px[pi]! * keep;
    px[pi + 1] = g * c + px[pi + 1]! * keep;
    px[pi + 2] = b * c + px[pi + 2]! * keep;
    px[pi + 3] = c + px[pi + 3]! * keep;
  });
}

/** Source-atop: paints `color` with the mask's coverage only where `img` already has alpha, which it keeps. */
export function paintAtop(img: Image, m: Mask, color: Rgba, x0 = 0, y0 = 0): void {
  const r = clamp01(color.r);
  const g = clamp01(color.g);
  const b = clamp01(color.b);
  const alpha = clamp01(color.a);
  const px = img.px;
  overlap(img, m, x0, y0, (mi, pi) => {
    const c = clamp01(m.a[mi]!) * alpha;
    const below = px[pi + 3]!;
    if (c <= 0 || below <= 0) return;
    const keep = 1 - c;
    px[pi] = r * c * below + px[pi]! * keep;
    px[pi + 1] = g * c * below + px[pi + 1]! * keep;
    px[pi + 2] = b * c * below + px[pi + 2]! * keep;
  });
}

/** Destination-out: img alpha (and premultiplied color) scaled by (1 - coverage). */
export function eraseMask(img: Image, m: Mask, x0 = 0, y0 = 0): void {
  const px = img.px;
  overlap(img, m, x0, y0, (mi, pi) => {
    const keep = 1 - clamp01(m.a[mi]!);
    if (keep >= 1) return;
    px[pi] = px[pi]! * keep;
    px[pi + 1] = px[pi + 1]! * keep;
    px[pi + 2] = px[pi + 2]! * keep;
    px[pi + 3] = px[pi + 3]! * keep;
  });
}

/** Straight-alpha RGBA8 bytes (un-premultiply, round to nearest), length w*h*4. Fully transparent pixels are 0,0,0,0. */
export function toRgba8(img: Image): Uint8Array {
  const n = img.w * img.h;
  const out = new Uint8Array(n * 4);
  const px = img.px;
  for (let i = 0; i < n * 4; i += 4) {
    const a = clamp01(px[i + 3]!);
    const a8 = Math.round(a * 255);
    if (a8 === 0) continue;
    out[i] = Math.round(clamp01(px[i]! / a) * 255);
    out[i + 1] = Math.round(clamp01(px[i + 1]! / a) * 255);
    out[i + 2] = Math.round(clamp01(px[i + 2]! / a) * 255);
    out[i + 3] = a8;
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function pngChunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC_TABLE[(c ^ out[i]!) & 0xff]! ^ (c >>> 8);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}

/**
 * PNG: 8-bit RGBA (color type 6), no interlace, filter type 0 on every scanline (deterministic), zlib deflateSync
 * level 9, chunks IHDR, IDAT (single), IEND with correct CRC32.
 */
export function encodePng(w: number, h: number, rgba8: Uint8Array): Buffer {
  checkSize(w, h);
  if (w === 0 || h === 0) throw new RangeError("PNG needs a non-empty image");
  if (rgba8.length !== w * h * 4) throw new RangeError(`expected ${w * h * 4} bytes, got ${rgba8.length}`);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = w * 4;
  const raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) raw.set(rgba8.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", deflateSync(raw, { level: 9 })), pngChunk("IEND", new Uint8Array(0))]);
}

/** PNG: 8-bit greyscale (color type 0), otherwise as `encodePng` (roughness and metalness maps, ADR-035). */
export function encodePngGray(w: number, h: number, gray8: Uint8Array): Buffer {
  checkSize(w, h);
  if (w === 0 || h === 0) throw new RangeError("PNG needs a non-empty image");
  if (gray8.length !== w * h) throw new RangeError(`expected ${w * h} bytes, got ${gray8.length}`);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const raw = Buffer.alloc(h * (w + 1));
  for (let y = 0; y < h; y++) raw.set(gray8.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", deflateSync(raw, { level: 9 })), pngChunk("IEND", new Uint8Array(0))]);
}

/** Drops consecutive duplicate points (including last == first). */
function dedupe(c: Contour): Contour {
  const out: Contour = [];
  for (const p of c) {
    const q = out[out.length - 1];
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
  }
  while (out.length > 1 && out[0]![0] === out[out.length - 1]![0] && out[0]![1] === out[out.length - 1]![1]) out.pop();
  return out;
}

function defaultSegments(r: number): number {
  return Math.max(24, Math.ceil((2 * Math.PI * r) / 1.5));
}

/** Arc points around (cx, cy) from angle a0 to a1 (radians, increasing angle = positive area), both ends included. */
function arc(out: Contour, cx: number, cy: number, r: number, a0: number, a1: number, steps: number): void {
  for (let i = 0; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
}

/** Circle as a regular polygon (positive area). Default segments = max(24, ceil(2*PI*r / 1.5)). r <= 0 gives []. */
export function circleContour(cx: number, cy: number, r: number, segments?: number): Contour {
  if (!(r > 0)) return [];
  const n = Math.max(3, Math.round(segments ?? defaultSegments(r)));
  const out: Contour = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return out;
}

/**
 * Line segment a-b with round caps (positive area). `segments` is the full-circle segment count shared by both caps;
 * a == b gives a circle of diameter `width`. width <= 0 gives [].
 */
export function capsuleContour(a: Pt, b: Pt, width: number, segments?: number): Contour {
  const r = width / 2;
  if (!(r > 0)) return [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < 1e-9) return circleContour(a[0], a[1], r, segments);
  const n = Math.max(4, Math.round(segments ?? defaultSegments(r)));
  const half = Math.ceil(n / 2);
  const th = Math.atan2(dy, dx);
  const out: Contour = [];
  arc(out, b[0], b[1], r, th - Math.PI / 2, th + Math.PI / 2, half);
  arc(out, a[0], a[1], r, th + Math.PI / 2, th + (3 * Math.PI) / 2, half);
  return out;
}

/**
 * Rounded rectangle (positive area). r is clamped to [0, min(w, h) / 2]; r = 0 gives exactly 4 points.
 * Default segmentsPerCorner = max(6, ceil(PI*r / 3)). w or h <= 0 gives [].
 */
export function roundRectContour(x: number, y: number, w: number, h: number, r: number, segmentsPerCorner?: number): Contour {
  if (!(w > 0) || !(h > 0)) return [];
  const rr = Math.min(Math.max(0, r), Math.min(w, h) / 2);
  if (!(rr > 0)) {
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
  }
  const s = Math.max(1, Math.round(segmentsPerCorner ?? Math.max(6, Math.ceil((Math.PI * rr) / 3))));
  const q = Math.PI / 2;
  const out: Contour = [];
  arc(out, x + w - rr, y + rr, rr, -q, 0, s);
  arc(out, x + w - rr, y + h - rr, rr, 0, q, s);
  arc(out, x + rr, y + h - rr, rr, q, 2 * q, s);
  arc(out, x + rr, y + rr, rr, 2 * q, 3 * q, s);
  return dedupe(out);
}

/** Copy of `points` oriented to positive area. */
export function polygonContour(points: readonly Pt[]): Contour {
  const out: Contour = points.map((p) => [p[0], p[1]]);
  return contourArea(out) < 0 ? out.reverse() : out;
}

/** Sutherland-Hodgman clip against the axis-aligned rect [x, y, w, h]; returns [] when nothing remains. Keeps orientation. */
export function clipContour(c: Contour, rect: readonly [number, number, number, number]): Contour {
  const [rx, ry, rw, rh] = rect;
  // Each boundary: inside test value (>= 0 means inside) for axis 0 (x) or 1 (y).
  const planes: Array<[0 | 1, number, number]> = [
    [0, 1, -rx],
    [0, -1, rx + rw],
    [1, 1, -ry],
    [1, -1, ry + rh],
  ];
  let poly: Contour = c.slice();
  for (const [axis, sign, off] of planes) {
    if (poly.length === 0) break;
    const input = poly;
    poly = [];
    const side = (p: Pt): number => sign * p[axis] + off;
    let prev = input[input.length - 1]!;
    let ps = side(prev);
    for (const cur of input) {
      const cs = side(cur);
      if (cs >= 0) {
        if (ps < 0) poly.push(cross(prev, cur, ps, cs));
        poly.push(cur);
      } else if (ps >= 0) {
        poly.push(cross(prev, cur, ps, cs));
      }
      prev = cur;
      ps = cs;
    }
  }
  const out = dedupe(poly);
  return out.length < 3 ? [] : out;
}

function cross(p: Pt, q: Pt, ps: number, qs: number): Pt {
  const t = ps / (ps - qs);
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
}

/** Same points in reverse order (flips the sign of the area; use it for holes). */
export function reverseContour(c: Contour): Contour {
  return c.slice().reverse();
}

/** Signed shoelace area; positive for the helpers' orientation (clockwise on a y-down screen). */
export function contourArea(c: Contour): number {
  let s = 0;
  const n = c.length;
  for (let i = 0; i < n; i++) {
    const p = c[i]!;
    const q = c[(i + 1) % n]!;
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

/** Maps every point p to p * scale + (dx, dy). */
export function transformContour(c: Contour, scale: number, dx: number, dy: number): Contour {
  return c.map((p) => [p[0] * scale + dx, p[1] * scale + dy]);
}
