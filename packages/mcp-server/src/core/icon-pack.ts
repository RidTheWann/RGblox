import { PACK_DESIGNS } from "./icon-pack-designs.ts";
import { capsuleContour, circleContour, fillContours, newImage, polygonContour, roundRectContour, type Contour, type Image, type Pt } from "./raster.ts";

// The pack finish (ADR-042): the owner's icon pack renderer, tools/icon-pack/build_pd_icons.py, step for step in
// TypeScript, so the plugin draws it without Python. One thick navy outline round the whole icon, faceted cel bevels
// lit from the top left with warm hue-shifted shades, a lighter diagonal sheen stripe, a slab of thickness under each
// part (the camera a little above), white glints, a slight lean per icon and 3/4 boxes, each icon fitted to its cell.
// Drawings come from tools/icon-pack/pd_designs.py (exported to icon-pack-designs.ts) or, for icons it does not draw,
// from RGblox's own shapes. The one deliberate change: the finished icon is resampled into the cell with a transparent
// gutter, so neighbouring atlas cells never bleed (the Python output reaches the cell edge).
// Sizes are those of the Python script at its 480 px working size and scale with it.

/** Options of a layer, as in pd_designs.py: shade (bevel, sheen, glints, slab; default on), slab depth, bevel width, drop shadow colour. */
export interface PackOptions {
  shade?: boolean;
  glint?: boolean;
  sheen?: boolean;
  depth?: number;
  bevel?: number;
  drop?: string;
  /** A gloss pass over the parts below: the sheen stripe in white and the glints, painting nothing else (ADR-048). */
  gloss?: boolean;
}

/** One icon of pd_designs.py: its lean in degrees, whether it is drawn as a 3/4 box, and its layers back to front. */
export interface PackDesign {
  tilt: number;
  boxed: boolean;
  layers: ReadonlyArray<readonly [string, string, PackOptions]>;
}

/**
 * A layer ready to draw on the 100-unit grid: its colour, its pieces (each filled on its own and laid over the ones
 * before, as an SVG renderer composites elements) and the pieces cut out of it afterwards.
 */
export interface PackLayer {
  color: string;
  pieces: Contour[][];
  cuts?: Contour[][];
  opts: PackOptions;
}

/** Whether tools/icon-pack/pd_designs.py draws this icon (its colours are its own: no palette role or ink reaches it). */
export function hasPackDesign(name: string): boolean {
  return Object.hasOwn(PACK_DESIGNS, name);
}

/** The pd_designs.py drawing of an icon, or undefined. */
export function packDesign(name: string): PackDesign | undefined {
  return hasPackDesign(name) ? PACK_DESIGNS[name] : undefined;
}

/** Affine matrix [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (the SVG order). */
type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function mul(p: Matrix, q: Matrix): Matrix {
  return [
    p[0] * q[0] + p[2] * q[1],
    p[1] * q[0] + p[3] * q[1],
    p[0] * q[2] + p[2] * q[3],
    p[1] * q[2] + p[3] * q[3],
    p[0] * q[4] + p[2] * q[5] + p[4],
    p[1] * q[4] + p[3] * q[5] + p[5],
  ];
}

function apply(m: Matrix, p: Pt): Pt {
  return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
}

const rotation = (deg: number, cx = 0, cy = 0): Matrix => {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
};

/** An SVG transform list (matrix, translate, rotate, scale), applied right to left as SVG does. */
export function parseTransform(text: string): Matrix {
  let m = IDENTITY;
  for (const [, fn, args] of text.matchAll(/(matrix|translate|rotate|scale)\s*\(([^)]*)\)/g)) {
    const v = args!.trim().split(/[\s,]+/).map(Number);
    if (fn === "matrix") m = mul(m, [v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, v[5]!]);
    else if (fn === "translate") m = mul(m, [1, 0, 0, 1, v[0]!, v[1] ?? 0]);
    else if (fn === "scale") m = mul(m, [v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0]);
    else m = mul(m, rotation(v[0]!, v[1] ?? 0, v[2] ?? 0));
  }
  return m;
}

// ---- SVG shapes (the subset pd_designs.py writes) ----

const CURVE_STEPS = 24;

/** Points of an SVG elliptical arc from (x1, y1) to (x2, y2), the start left out (SVG 1.1 implementation notes, F.6.5). */
function arcPoints(x1: number, y1: number, rxIn: number, ryIn: number, phiDeg: number, large: boolean, sweep: boolean, x2: number, y2: number): Pt[] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  const phi = (phiDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const co = Math.sqrt(Math.max(0, num / den)) * (large === sweep ? -1 : 1);
  const cxp = (co * rx * yp) / ry;
  const cyp = (-co * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const ux = (xp - cxp) / rx;
  const uy = (yp - cyp) / ry;
  const t1 = angle(1, 0, ux, uy);
  let dt = angle(ux, uy, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 48)));
  const out: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n;
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    out.push([cx + cos * ex - sin * ey, cy + sin * ex + cos * ey]);
  }
  out[out.length - 1] = [x2, y2];
  return out;
}

/** Subpaths of SVG path data, curves flattened: each with whether it was closed. */
export function pathPolylines(d: string): Array<{ pts: Pt[]; closed: boolean }> {
  const tokens = d.match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const out: Array<{ pts: Pt[]; closed: boolean }> = [];
  let cur: { pts: Pt[]; closed: boolean } | undefined;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = "";
  let i = 0;
  const num = () => Number(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!);
  const lineTo = (nx: number, ny: number) => {
    cur!.pts.push([nx, ny]);
    x = nx;
    y = ny;
  };
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i]!)) cmd = tokens[i++]!;
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case "M": {
        const nx = num() + ox;
        const ny = num() + oy;
        cur = { pts: [[nx, ny]], closed: false };
        out.push(cur);
        x = sx = nx;
        y = sy = ny;
        cmd = rel ? "l" : "L"; // coordinates after a move are lines
        break;
      }
      case "L":
        lineTo(num() + ox, num() + oy);
        break;
      case "H":
        lineTo(num() + ox, y);
        break;
      case "V":
        lineTo(x, num() + oy);
        break;
      case "Q": {
        const [qx, qy, ex, ey] = [num() + ox, num() + oy, num() + ox, num() + oy];
        for (let k = 1; k <= CURVE_STEPS; k++) {
          const t = k / CURVE_STEPS;
          const u = 1 - t;
          cur!.pts.push([u * u * x + 2 * u * t * qx + t * t * ex, u * u * y + 2 * u * t * qy + t * t * ey]);
        }
        x = ex;
        y = ey;
        break;
      }
      case "C": {
        const [ax, ay, bx, by, ex, ey] = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy];
        for (let k = 1; k <= CURVE_STEPS; k++) {
          const t = k / CURVE_STEPS;
          const u = 1 - t;
          cur!.pts.push([
            u * u * u * x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex,
            u * u * u * y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey,
          ]);
        }
        x = ex;
        y = ey;
        break;
      }
      case "A": {
        const [rx, ry, rot, large, sweep] = [num(), num(), num(), num(), num()];
        const [ex, ey] = [num() + ox, num() + oy];
        cur!.pts.push(...arcPoints(x, y, rx, ry, rot, large !== 0, sweep !== 0, ex, ey));
        x = ex;
        y = ey;
        break;
      }
      case "Z":
        if (isNum()) throw new Error("numbers after a path's Z");
        if (cur) cur.closed = true;
        x = sx;
        y = sy;
        // A new subpath after Z without a move starts where the last one began.
        cur = { pts: [[sx, sy]], closed: false };
        out.push(cur);
        break;
      default:
        throw new Error(`unsupported path command ${cmd}`);
    }
  }
  return out.filter((p) => p.pts.length > 1 || p.closed);
}

/** The stroke of a polyline with round joins and caps: one capsule per segment (all of positive area). */
function strokeContours(pts: readonly Pt[], closed: boolean, width: number): Contour[] {
  const out: Contour[] = [];
  const n = pts.length;
  if (n === 1) out.push(capsuleContour(pts[0]!, pts[0]!, width));
  for (let k = 0; k + 1 < n; k++) out.push(capsuleContour(pts[k]!, pts[k + 1]!, width));
  if (closed && n > 2) out.push(capsuleContour(pts[n - 1]!, pts[0]!, width));
  return out.filter((c) => c.length > 2);
}

function ellipseContour(cx: number, cy: number, rx: number, ry: number): Contour {
  const n = Math.max(24, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / 1.5));
  return Array.from({ length: n }, (_, k) => [cx + rx * Math.cos((2 * Math.PI * k) / n), cy + ry * Math.sin((2 * Math.PI * k) / n)] as Pt);
}

const attrs = (text: string): Record<string, string> => Object.fromEntries([...text.matchAll(/([a-zA-Z0-9-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));

/** Pieces of an SVG fragment (circle, ellipse, rect, polygon, path, line, nested g), on the grid, under `base`. */
export function svgPieces(svg: string, base: Matrix = IDENTITY): Contour[][] {
  const pieces: Contour[][] = [];
  const stack: Matrix[] = [base];
  for (const [, close, tag, body, self] of svg.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>/g)) {
    if (close) {
      if (tag === "g") stack.pop();
      continue;
    }
    const a = attrs(body!);
    const m = a.transform ? mul(stack[stack.length - 1]!, parseTransform(a.transform)) : stack[stack.length - 1]!;
    if (tag === "g") {
      if (!self) stack.push(m);
      continue;
    }
    const n = (k: string) => Number(a[k] ?? 0);
    let fill: Contour[] = [];
    let lines: Array<{ pts: Pt[]; closed: boolean }> = [];
    if (tag === "circle") fill = [circleContour(n("cx"), n("cy"), n("r"))];
    else if (tag === "ellipse") fill = [ellipseContour(n("cx"), n("cy"), n("rx"), n("ry"))];
    else if (tag === "rect") fill = [roundRectContour(n("x"), n("y"), n("width"), n("height"), n("rx"))];
    else if (tag === "polygon") {
      const v = (a.points ?? "").trim().split(/[\s,]+/).map(Number);
      const pts: Pt[] = [];
      for (let k = 0; k + 1 < v.length; k += 2) pts.push([v[k]!, v[k + 1]!]);
      fill = [polygonContour(pts)];
      lines = [{ pts, closed: true }];
    } else if (tag === "path") {
      lines = pathPolylines(a.d ?? "");
      fill = lines.map((l) => l.pts);
    } else if (tag === "line") {
      lines = [{ pts: [[n("x1"), n("y1")], [n("x2"), n("y2")]], closed: false }];
    } else throw new Error(`unsupported SVG element <${tag}>`);
    if (a.fill === "none" || tag === "line") fill = [];
    const t = (cs: Contour[]) => cs.filter((c) => c.length > 2).map((c) => c.map((p) => apply(m, p)));
    if (fill.length > 0) pieces.push(t(fill));
    const width = n("stroke-width");
    if (a.stroke && a.stroke !== "none" && width > 0) {
      const stroke = lines.flatMap((l) => strokeContours(l.pts, l.closed, width));
      if (stroke.length > 0) pieces.push(t(stroke));
    }
  }
  return pieces.filter((p) => p.length > 0);
}

/** The layers of a pd_designs.py icon, under `camera`. */
export function designLayers(design: PackDesign, camera: Matrix): PackLayer[] {
  return design.layers.map(([color, svg, opts]) => ({ color, pieces: svgPieces(svg, camera), opts }));
}

/** Layers drawn on another grid (RGblox's 24 units, `gridScale` 100 / 24), moved onto the 100-unit grid under the camera. */
export function placeLayers(layers: readonly PackLayer[], gridScale: number, tilt: number, boxed: boolean): PackLayer[] {
  const m = mul(packCamera(tilt, boxed), [gridScale, 0, 0, gridScale, 0, 0]);
  const t = (cs: Contour[][]) => cs.map((p) => p.map((c) => c.map((q) => apply(m, q))));
  return layers.map((l) => ({ ...l, pieces: t(l.pieces), ...(l.cuts ? { cuts: t(l.cuts) } : {}) }));
}

// Camera of build_pd_icons.py: objects turn a little to their right and the camera sits a little above, so faces are
// foreshortened and each part shows its thickness to the lower left.
const YAW_X = 0.93;
const PITCH_Y = 0.95;
const SHEAR = 0.07;

/** The lean and camera projection of an icon on the 100-unit grid; 3/4 boxes are drawn in perspective already. */
export function packCamera(tilt: number, boxed: boolean): Matrix {
  if (boxed) return IDENTITY;
  return mul(mul(mul([1, 0, 0, 1, 50, 50], [YAW_X, SHEAR, 0, PITCH_Y, 0, 0]), rotation(tilt)), [1, 0, 0, 1, -50, -50]);
}

// ---- pixel arrays ----

type Field = Float32Array;

/** Distance from every pixel where `feature` is set to the nearest pixel where it is not (0 elsewhere): exact, in px. */
function distanceTransform(feature: Uint8Array, w: number, h: number): Field {
  const INF = 1e20;
  const f = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) f[i] = feature[i] ? INF : 0;
  const n = Math.max(w, h);
  const line = new Float64Array(n);
  const out1 = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  // Felzenszwalb and Huttenlocher's lower envelope of parabolas, by columns then rows: `line` holds one column or
  // row (read from `f` at `first`, `first + step`, ...) and the result goes back to the same places.
  const pass = (len: number, first: number, step: number) => {
    for (let k = 0; k < len; k++) line[k] = f[first + k * step]!;
    let k0 = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s = (line[q]! + q * q - (line[v[k0]!]! + v[k0]! * v[k0]!)) / (2 * q - 2 * v[k0]!);
      while (s <= z[k0]!) {
        k0--;
        s = (line[q]! + q * q - (line[v[k0]!]! + v[k0]! * v[k0]!)) / (2 * q - 2 * v[k0]!);
      }
      k0++;
      v[k0] = q;
      z[k0] = s;
      z[k0 + 1] = Infinity;
    }
    k0 = 0;
    for (let q = 0; q < len; q++) {
      while (z[k0 + 1]! < q) k0++;
      out1[q] = (q - v[k0]!) * (q - v[k0]!) + line[v[k0]!]!;
    }
    for (let k = 0; k < len; k++) f[first + k * step] = out1[k]!;
  };
  for (let x = 0; x < w; x++) pass(h, x, w);
  for (let y = 0; y < h; y++) pass(w, y * w, 1);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(f[i]!);
  return out;
}

/** Gaussian filter as scipy's gaussian_filter: kernel truncated at 4 sigma, edges reflected (d c b a | a b c d). */
function gaussian(src: Field, w: number, h: number, sigma: number): Field {
  const r = Math.floor(4 * sigma + 0.5);
  const k = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-0.5 * i * i) / (sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] = k[i]! / sum;
  const reflect = (i: number, n: number) => {
    for (;;) {
      if (i < 0) i = -i - 1;
      else if (i >= n) i = 2 * n - i - 1;
      else return i;
    }
  };
  // One line at a time (read from `src` at `first`, `first + step`, ...), copied with its reflected ends into a
  // padded buffer, then convolved without index checks; a line that is all zero stays zero.
  const pad = new Float64Array(Math.max(w, h) + 2 * r);
  const line = (src: Field, dst: Field, n: number, first: number, step: number) => {
    let any = false;
    for (let i = -r; i < n + r; i++) if ((pad[i + r] = src[first + reflect(i, n) * step]!) !== 0) any = true;
    if (!any) return;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j <= 2 * r; j++) s += k[j]! * pad[i + j]!;
      dst[first + i * step] = s;
    }
  };
  const tmp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) line(src, tmp, w, y * w, 1);
  const out = new Float32Array(w * h);
  for (let x = 0; x < w; x++) line(tmp, out, h, x, w);
  return out;
}

/** Window [x0, y0, w, h] of a `size` square round a box, grown by `margin` and clamped to the image. */
function windowOf(box: Box, margin: number, size: number): [number, number, number, number] {
  const x0 = Math.max(0, box.x0 - margin);
  const y0 = Math.max(0, box.y0 - margin);
  return [x0, y0, Math.min(size, box.x1 + margin) - x0, Math.min(size, box.y1 + margin) - y0];
}

function crop(a: Field, size: number, win: readonly number[]): Field {
  const [x0, y0, w, h] = win as [number, number, number, number];
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) out.set(a.subarray((y0 + y) * size + x0, (y0 + y) * size + x0 + w), y * w);
  return out;
}

function paste(dst: Field, size: number, src: Field, win: readonly number[]): void {
  const [x0, y0, w, h] = win as [number, number, number, number];
  for (let y = 0; y < h; y++) dst.set(src.subarray(y * w, y * w + w), (y0 + y) * size + x0);
}

/** The field moved by whole pixels; what comes in at the edges is 0. */
function shift(a: Field, size: number, dx: number, dy: number): Field {
  const out = new Float32Array(size * size);
  for (let y = Math.max(0, dy); y < Math.min(size, size + dy); y++) {
    const sy = y - dy;
    const x0 = Math.max(0, dx);
    const x1 = Math.min(size, size + dx);
    if (x1 > x0) out.set(a.subarray(sy * size + x0 - dx, sy * size + x1 - dx), y * size + x0);
  }
  return out;
}

/** Python's round(): halves to even. */
function pyRound(v: number): number {
  const f = Math.floor(v);
  const d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Longer side, px. */
  size: number;
}

/** Bounds (end exclusive) of the pixels above one half. */
function bbox(m: Field, size: number): Box | undefined {
  let [x0, y0, x1, y1] = [size, size, -1, -1];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y * size + x]! <= 0.5) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return undefined;
  return { x0, y0, x1: x1 + 1, y1: y1 + 1, size: Math.max(y1 + 1 - y0, x1 + 1 - x0) };
}

// ---- colour (colorsys) ----

type Rgb = [number, number, number];

function rgbToHsv([r, g, b]: Rgb): Rgb {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx === mn) return [0, 0, mx];
  const s = (mx - mn) / mx;
  const rc = (mx - r) / (mx - mn);
  const gc = (mx - g) / (mx - mn);
  const bc = (mx - b) / (mx - mn);
  const h = r === mx ? bc - gc : g === mx ? 2 + rc - bc : 4 + gc - rc;
  return [(((h / 6) % 1) + 1) % 1, s, mx];
}

function hsvToRgb(h: number, s: number, v: number): Rgb {
  if (s === 0) return [v, v, v];
  let i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const t = v * (1 - s * (1 - f));
  i %= 6;
  return ([[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]] as Rgb[])[i]!;
}

const clip01 = (c: Rgb): Rgb => c.map((v) => Math.max(0, Math.min(1, v))) as Rgb;

/** Shift a colour in HSV: hue by dh (turns), saturation and value multiplied; greys tone toward cool blue-grey. */
function hsvTone(c: Rgb, dh: number, ds: number, dv: number): Rgb {
  const [h, sat, v] = rgbToHsv(c);
  if (sat < 0.08) return clip01(hsvToRgb(0.64, Math.min(1, sat + 0.12 * (ds - 1) * 4), v * dv));
  return clip01(hsvToRgb((((h + dh) % 1) + 1) % 1, Math.min(1, sat * ds), Math.min(1, v * dv)));
}

/** Hue step toward red for warm colours (yellow, orange, red, pink), toward blue for cool ones. */
function warmShift(base: Rgb, amount: number): number {
  const h = rgbToHsv(base)[0];
  if (h < 0.2) return -Math.min(amount, h * 0.6);
  if (h > 0.8) return Math.min(amount, (1 - h) * 0.6);
  return h < 0.66 ? amount * 0.5 : -amount * 0.3;
}

/** Pack-style ramp: the shade warms (hue toward red) and deepens, the light cools and lifts. */
function tones(base: Rgb): { shade: Rgb; light: Rgb } {
  const shade = hsvTone(base, warmShift(base, 0.04), 1.08, 0.95);
  const l = hsvTone(base, -warmShift(base, 0.025), 0.78, 1.14);
  return { shade, light: l.map((v) => v + (1 - v) * 0.12) as Rgb };
}

function hexRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// ---- the render ----

/** Working size of a cell's render: 480 px for 128 px cells, as the Python script, and in proportion for others. */
const workSize = (cell: number) => Math.round((480 * cell) / 128);
const VIEW: readonly [number, number, number] = [-4, -4, 108];
const INK: Rgb = [27 / 255, 16 / 255, 52 / 255];
const SLAB = 0.08;
const SLAB_DIR: readonly [number, number] = [-0.6, 0.8];

/** Straight RGBA canvas with float channels, composited as build_pd_icons.py's `over` does. */
interface Canvas {
  rgb: Float32Array;
  a: Float32Array;
}

/** Per-pixel colours of a window [x0, y0, w, h] of the canvas. */
interface Patch {
  rgb: Float32Array;
  win: [number, number, number, number];
}

function over(c: Canvas, color: Rgb | Patch, alpha: Field): void {
  if (!Array.isArray(color)) {
    // Coverage outside the patch's window is zero.
    const [x0, y0, w, h] = color.win;
    const size = Math.round(Math.sqrt(alpha.length));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y0 + y) * size + x0 + x;
        const t = alpha[i]!;
        if (t === 0) continue;
        const j = (y * w + x) * 3;
        for (let k = 0; k < 3; k++) c.rgb[i * 3 + k] = c.rgb[i * 3 + k]! * (1 - t) + color.rgb[j + k]! * t;
        c.a[i] = c.a[i]! * (1 - t) + t;
      }
    }
    return;
  }
  for (let i = 0; i < alpha.length; i++) {
    const t = alpha[i]!;
    if (t === 0) continue;
    for (let k = 0; k < 3; k++) c.rgb[i * 3 + k] = c.rgb[i * 3 + k]! * (1 - t) + color[k]! * t;
    c.a[i] = c.a[i]! * (1 - t) + t;
  }
}

/** Layer coverage: its pieces laid over one another, then its cuts taken out. */
function layerMask(layer: PackLayer, view: Matrix, size: number): Field {
  const m = new Float32Array(size * size);
  const raster = (piece: Contour[]) => fillContours(size, size, piece.map((c) => c.map((p) => apply(view, p)))).a;
  for (const piece of layer.pieces) {
    const p = raster(piece);
    for (let i = 0; i < m.length; i++) m[i] = m[i]! + p[i]! * (1 - m[i]!);
  }
  for (const cut of layer.cuts ?? []) {
    const p = raster(cut);
    for (let i = 0; i < m.length; i++) m[i] = m[i]! * (1 - p[i]!);
  }
  return m;
}

/** PIL's 8-bit Gaussian blur as the script uses it: quantised in and out, about `r` px wide. */
function soften(a: Field, w: number, h: number, r: number): Field {
  const q = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) q[i] = Math.floor(Math.max(0, Math.min(1, a[i]!)) * 255);
  const b = gaussian(q, w, h, r);
  for (let i = 0; i < b.length; i++) b[i] = Math.round(b[i]!) / 255;
  return b;
}

/**
 * Faceted cel bevel: a height field rising from the edge (capped at `width` of the part's size) lit from the top left,
 * quantised to three tones; a wide bevel meets at the ridge, so stars and gems split into flat facets.
 */
function bevelLayer(m: Field, size: number, base: Rgb, box: Box, width: number, k: number): Patch {
  const { shade, light } = tones(base);
  const win = windowOf(box, Math.ceil(4 * 6 * k) + Math.ceil(4 * 2 * k) + 6, size);
  const [, , w, h] = win;
  const mw = crop(m, size, win);
  const inside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inside[i] = mw[i]! > 0.5 ? 1 : 0;
  const d = distanceTransform(inside, w, h);
  const cap = Math.max(2, width * box.size);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(d[i]!, cap);
  const sm = gaussian(d, w, h, 6 * k);
  const lit = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const gx = x === 0 ? sm[i + 1]! - sm[i]! : x === w - 1 ? sm[i]! - sm[i - 1]! : (sm[i + 1]! - sm[i - 1]!) / 2;
      const gy = y === 0 ? sm[i + w]! - sm[i]! : y === h - 1 ? sm[i]! - sm[i - w]! : (sm[i + w]! - sm[i - w]!) / 2;
      const mag = Math.hypot(gx, gy);
      lit[i] = mag > 0.2 ? (gx + gy) / Math.max(mag, 1e-6) / Math.SQRT2 : 0;
    }
  }
  const lit2 = gaussian(lit, w, h, 2 * k);
  const la = new Float32Array(w * h);
  const sa = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    la[i] = lit2[i]! > 0.25 && inside[i] ? 1 : 0;
    sa[i] = lit2[i]! < -0.55 && inside[i] ? 1 : 0;
  }
  const lightA = soften(la, w, h, 0.9 * k);
  const shadeA = soften(sa, w, h, 0.9 * k);
  // Colours of the window round the part (the part's coverage is zero outside it).
  const rgb = new Float32Array(w * h * 3);
  for (let j = 0; j < w * h; j++) {
    for (let c = 0; c < 3; c++) {
      let v = base[c]!;
      v = v * (1 - lightA[j]!) + light[c]! * lightA[j]!;
      v = v * (1 - shadeA[j]!) + shade[c]! * shadeA[j]!;
      rgb[j * 3 + c] = v;
    }
  }
  return { rgb, win };
}

/** The sheen stripe (bottom left to top right) across the part's box, softened, over the part's window. */
function sheenBand(m: Field, size: number, box: Box, k: number): { band: Field; win: [number, number, number, number] } {
  const win = windowOf(box, Math.ceil(4 * k) + 2, size);
  const [x0, y0, w, h] = win;
  const band = new Float32Array(w * h);
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x0 + x - cx + (y0 + y - cy)) / box.size;
      band[y * w + x] = u > -0.32 && u < -0.08 ? 1 : 0;
    }
  }
  const soft = soften(band, w, h, 1.0 * k);
  return { band: soft, win };
}

/** A soft lighter stripe running bottom left to top right across the part. */
function sheen(col: Patch, m: Field, size: number, base: Rgb, box: Box, k: number): void {
  const { band, win } = sheenBand(m, size, box, k);
  const [x0, y0, w, h] = win;
  const { light } = tones(base);
  const lift = base.map((v, c) => v + (light[c]! - v) * 0.55);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y0 + y) * size + x0 + x;
      const b = band[y * w + x]! * m[i]! * 0.55;
      if (b === 0) continue;
      // The same pixel in the bevel's window, which holds this one.
      const j = ((y0 + y - col.win[1]) * col.win[2] + x0 + x - col.win[0]) * 3;
      for (let c = 0; c < 3; c++) col.rgb[j + c] = col.rgb[j + c]! * (1 - b) + lift[c]! * b;
    }
  }
}

/** The part eroded by `px`, anti-aliased. */
function erode(m: Field, size: number, box: Box, px: number): Field {
  const win = windowOf(box, 2, size);
  const [, , w, h] = win;
  const mw = crop(m, size, win);
  const feat = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) feat[i] = mw[i]! > 0.5 ? 1 : 0;
  const d = distanceTransform(feat, w, h);
  for (let i = 0; i < w * h; i++) d[i] = Math.max(0, Math.min(1, d[i]! - px + 0.5)) * mw[i]!;
  const out = new Float32Array(size * size);
  paste(out, size, d, win);
  return out;
}

/** Bold white crescent just inside the top-left edge and a small sliver bottom right. */
function glints(m: Field, size: number, box: Box): Field {
  const inner = erode(m, size, box, box.size * 0.035);
  const g = Math.max(3, Math.trunc(box.size * 0.09));
  const g2 = Math.max(2, Math.trunc(box.size * 0.04));
  const a = shift(inner, size, g, g);
  const b = shift(inner, size, -g2, -g2);
  const out = new Float32Array(size * size);
  const bw = Math.max(1, box.x1 - box.x0);
  const bh = Math.max(1, box.y1 - box.y0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (inner[i]! <= 0) continue;
      const diag = (x - box.x0) / bw + (y - box.y0) / bh;
      const crest = inner[i]! * (1 - a[i]!) * Math.max(0, Math.min(1, (0.55 - diag) / 0.14));
      const tail = inner[i]! * (1 - b[i]!) * Math.max(0, Math.min(1, (diag - 1.52) / 0.1));
      out[i] = Math.max(0, Math.min(1, crest + tail * 0.9));
    }
  }
  return out;
}

/** Rounded dilation by `px`, anti-aliased. */
function grow(m: Field, size: number, px: number): Field {
  const box = bbox(m, size);
  if (!box) return new Float32Array(m);
  const win = windowOf(box, Math.ceil(px) + 3, size);
  const [, , w, h] = win;
  const mw = crop(m, size, win);
  const feat = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) feat[i] = mw[i]! < 0.5 ? 1 : 0;
  const d = distanceTransform(feat, w, h);
  for (let i = 0; i < w * h; i++) d[i] = Math.max(0, Math.min(1, Math.max(mw[i]!, px + 0.5 - d[i]!)));
  const out = new Float32Array(m);
  paste(out, size, d, win);
  return out;
}

/** Zooms each icon so its silhouette (plus slab and outline) fills the view, as build_pd_icons.py's fit_view. */
function fitView(layers: readonly PackLayer[], size: number): [number, number, number] {
  const u = size / VIEW[2];
  const at: Matrix = [u, 0, 0, u, -VIEW[0] * u, -VIEW[1] * u];
  const all = layerMask({ color: "#FFFFFF", pieces: layers.flatMap((l) => l.pieces), opts: {} }, at, size);
  const box = bbox(all, size);
  if (!box) return [...VIEW];
  const outline = 6 * u;
  const gx0 = VIEW[0] + (box.x0 - 0.05 * box.size) / u;
  const gx1 = VIEW[0] + box.x1 / u;
  const gy0 = VIEW[1] + box.y0 / u;
  const gy1 = VIEW[1] + (box.y1 + 0.065 * box.size) / u;
  const side = Math.max(gx1 - gx0, gy1 - gy0) / (1 - 2 * (outline / size + 0.012));
  return [(gx0 + gx1) / 2 - side / 2, (gy0 + gy1) / 2 - side / 2, side];
}

/** The icon at the script's working size, as 8-bit straight RGBA (what build_pd_icons.py hands to PIL's resize). */
export function renderPackWork(layers: readonly PackLayer[], cell: number): { size: number; rgba: Uint8Array } {
  const size = workSize(cell);
  const k = size / 480;
  const u = size / VIEW[2];
  const outlinePx = 6 * u;
  const [vx, vy, vs] = fitView(layers, size);
  const s = size / vs;
  const view: Matrix = [s, 0, 0, s, -vx * s, -vy * s];
  const canvas: Canvas = { rgb: new Float32Array(size * size * 3), a: new Float32Array(size * size) };
  let total: Field = new Float32Array(size * size);
  const maxInto = (dst: Field, src: Field) => {
    for (let i = 0; i < dst.length; i++) if (src[i]! > dst[i]!) dst[i] = src[i]!;
  };
  for (const layer of layers) {
    const m = layerMask(layer, view, size);
    maxInto(total, m);
    const base = hsvTone(hexRgb(layer.color), 0, 1.05, 1.05);
    const box = bbox(m, size);
    if (!box) continue;
    const o = layer.opts;
    if (o.gloss) {
      // The pack's sheen and glints over a flat-layer drawing, whose own light and shade are in its colours.
      const { band, win } = sheenBand(m, size, box, k);
      const stripe = new Float32Array(size * size);
      paste(stripe, size, band, win);
      for (let i = 0; i < stripe.length; i++) stripe[i] = stripe[i]! * m[i]! * 0.3;
      over(canvas, [1, 1, 1], stripe);
      over(canvas, [1, 1, 1], glints(m, size, box));
      continue;
    }
    if (o.shade ?? true) {
      const depth = (o.depth ?? 1) * SLAB * size * Math.min(1, 0.45 + box.size / size);
      if (depth >= 1) {
        // The part's thickness, seen because the camera looks from above and the left.
        const ext = new Float32Array(m);
        const steps = Math.max(4, Math.trunc(depth / 3));
        for (let j = 1; j <= steps; j++) {
          const t = (depth * j) / steps;
          const dx = pyRound(SLAB_DIR[0] * t);
          const dy = pyRound(SLAB_DIR[1] * t);
          // ext = max(ext, m shifted by (dx, dy)), over the part's box moved by the shift only.
          for (let y = Math.max(0, box.y0 - 2 + dy, dy); y < Math.min(size, box.y1 + 2 + dy, size + dy); y++) {
            for (let x = Math.max(0, box.x0 - 2 + dx, dx); x < Math.min(size, box.x1 + 2 + dx, size + dx); x++) {
              const v = m[(y - dy) * size + x - dx]!;
              if (v > ext[y * size + x]!) ext[y * size + x] = v;
            }
          }
        }
        const { shade } = tones(base);
        over(canvas, hsvTone(shade, warmShift(shade, 0.015), 1.04, 0.93), ext);
        maxInto(total, ext);
      }
      const col = bevelLayer(m, size, base, box, o.bevel ?? 0.16, k);
      if (o.sheen ?? true) sheen(col, m, size, base, box, k);
      over(canvas, col, m);
      if (o.glint ?? true) over(canvas, [1, 1, 1], glints(m, size, box));
    } else {
      if (o.drop !== undefined) {
        const d = Math.max(2, Math.trunc(box.size * 0.07));
        over(canvas, hexRgb(o.drop), shift(m, size, Math.trunc(d * 0.5), d));
      }
      over(canvas, base, m);
    }
  }
  total = grow(total, size, outlinePx);
  // The script's final composite: the navy outline, then the canvas laid over it.
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const o = total[i]!;
    const a = canvas.a[i]!;
    for (let c = 0; c < 3; c++) {
      const v = INK[c]! * o * (1 - a) + canvas.rgb[i * 3 + c]! * a;
      rgba[i * 4 + c] = Math.floor(Math.max(0, Math.min(1, v)) * 255);
    }
    rgba[i * 4 + 3] = Math.floor(Math.max(0, Math.min(1, Math.max(o, a))) * 255);
  }
  return { size, rgba };
}

function lanczos(x: number): number {
  if (x === 0) return 1;
  if (x <= -3 || x >= 3) return 0;
  const px = Math.PI * x;
  return (3 * Math.sin(px) * Math.sin(px / 3)) / (px * px);
}

/** Lanczos-3 weights of one output axis: for each output pixel, its first source pixel and the weights from there. */
function weights(out: number, from: number, span: number, inSize: number): Array<{ start: number; w: Float64Array }> {
  const scale = span / out;
  const support = 3 * Math.max(1, scale);
  const ss = 1 / Math.max(1, scale);
  return Array.from({ length: out }, (_, i) => {
    const center = from + (i + 0.5) * scale;
    const start = Math.max(0, Math.floor(center - support + 0.5));
    const end = Math.min(inSize, Math.floor(center + support + 0.5));
    const w = new Float64Array(Math.max(0, end - start));
    let sum = 0;
    for (let j = 0; j < w.length; j++) sum += w[j] = lanczos((start + j - center + 0.5) * ss);
    if (sum !== 0) for (let j = 0; j < w.length; j++) w[j] = w[j]! / sum;
    return { start, w };
  });
}

/**
 * Resamples the working render into a `cell` square (Lanczos-3 on premultiplied colour, as PIL resizes RGBA). The
 * source square is centred on the icon and sized so it keeps a transparent gutter of `gutter` px plus three px for the
 * filter's reach; where the script's own framing already leaves that room, its framing is kept.
 */
export function resampleToCell(work: { size: number; rgba: Uint8Array }, cell: number, gutter: number): Image {
  const { size, rgba } = work;
  let [x0, y0, x1, y1] = [size, size, -1, -1];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (rgba[(y * size + x) * 4 + 3] === 0) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const img = newImage(cell, cell);
  if (x1 < 0) return img;
  const room = cell - 2 * (gutter + 3);
  const long = Math.max(x1 + 1 - x0, y1 + 1 - y0);
  const ratio = size / cell;
  const fits = x0 / ratio >= gutter + 3 && y0 / ratio >= gutter + 3 && (size - 1 - x1) / ratio >= gutter + 3 && (size - 1 - y1) / ratio >= gutter + 3;
  const span = fits ? size : (long * cell) / room;
  const sx = fits ? 0 : (x0 + x1 + 1) / 2 - span / 2;
  const sy = fits ? 0 : (y0 + y1 + 1) / 2 - span / 2;
  // Premultiplied 0..1 source.
  const src = new Float32Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const a = rgba[i * 4 + 3]! / 255;
    for (let c = 0; c < 3; c++) src[i * 4 + c] = (rgba[i * 4 + c]! / 255) * a;
    src[i * 4 + 3] = a;
  }
  const wx = weights(cell, sx, span, size);
  const wy = weights(cell, sy, span, size);
  const tmp = new Float32Array(size * cell * 4);
  const rowFrom = Math.min(...wy.map((r) => r.start));
  const rowTo = Math.max(...wy.map((r) => r.start + r.w.length));
  for (let y = rowFrom; y < rowTo; y++) {
    let any = false;
    for (let x = 0; x < size && !any; x++) any = src[(y * size + x) * 4 + 3]! > 0;
    if (!any) continue;
    for (let x = 0; x < cell; x++) {
      const { start, w } = wx[x]!;
      // Taps wholly outside the icon's columns add up to zero.
      if (start > x1 || start + w.length <= x0) continue;
      for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let j = 0; j < w.length; j++) s += w[j]! * src[(y * size + start + j) * 4 + c]!;
        tmp[(y * cell + x) * 4 + c] = s;
      }
    }
  }
  for (let y = 0; y < cell; y++) {
    const { start, w } = wy[y]!;
    for (let x = 0; x < cell; x++) {
      let [r, g, b, al] = [0, 0, 0, 0];
      for (let j = 0; j < w.length; j++) {
        const t = ((start + j) * cell + x) * 4;
        const wj = w[j]!;
        r += wj * tmp[t]!;
        g += wj * tmp[t + 1]!;
        b += wj * tmp[t + 2]!;
        al += wj * tmp[t + 3]!;
      }
      const a = Math.max(0, Math.min(1, al));
      const q = (y * cell + x) * 4;
      // 8-bit alpha below half a step is nothing: Lanczos's outer lobes leave no faint halo in the gutter.
      if (a * 255 < 0.5) continue;
      img.px[q] = Math.max(0, Math.min(a, r));
      img.px[q + 1] = Math.max(0, Math.min(a, g));
      img.px[q + 2] = Math.max(0, Math.min(a, b));
      img.px[q + 3] = a;
    }
  }
  return img;
}
