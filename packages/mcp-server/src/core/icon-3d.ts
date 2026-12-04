import { hexToOklch, oklchToHex } from "./color.ts";
import { ICON_GRID, shapeBounds, shapeCenter, type IconDef, type IconLayer, type IconShape } from "./icons.ts";
import { blurMask, erodeMask, fillContours, newImage, newMask, paintAtop, shiftMask, type Image, type Mask } from "./raster.ts";

// The 3D finish (ADR-013): icons drawn as small, thick objects seen from the top left, the look of the stylized item
// icons in popular Roblox games. Everything is computed from RGblox's own icon shapes, no model and no texture:
// - the face is a height field built from exact signed distances of the shapes (each part rounds over at its edge,
//   details lying on a part are pressed into it, a soft dome spans the whole icon), lit by a key light from the top
//   left in two soft steps (cel), with OKLCH tones: shadows darker and cooler, lights lighter and warmer;
// - the walls are the face swept back toward the top left, so the top and left sides show, shaded by the way they face;
// - content icons get a white crescent glint inside the lit rim and a four-point sparkle; system icons stay grey so
//   `ImageColor3` tints them evenly.
// Sizes are given for a 128 px cell and scale with it.

/** Camera and outline of the 3D finish. */
export const POV = {
  /** Image direction the depth recedes in: up and a little less to the left, so the top and left walls show. */
  dir: [-0.6, -1],
  /** Thickness of the walls, px at 128. */
  depth: 6,
  /** Outline width, px at 128. */
  outline: 5,
  /** Outline colour: a dark navy, softer than black. */
  outlineColor: "#1A1A40",
} as const;

const norm3 = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
/** Key light: from the top left, in front of the icon. */
const LIGHT = norm3(-0.5, -0.7, 0.85);
/** Half vector between the key light and a viewer looking straight at the icon (Blinn-Phong highlight). */
const HALF = norm3(LIGHT[0], LIGHT[1], LIGHT[2] + 1);
/** Fill light bounced up from below right, lifting the dark side a little. */
const BOUNCE = norm3(0.45, 0.8, 0.4);
/** Light on the walls: from above, a little to the left, so the top wall is lighter than the side wall. */
const WALL_LIGHT = (() => {
  const l = Math.hypot(-0.3, -1);
  return [-0.3 / l, -1 / l] as const;
})();

/** Pillow radius at 128 px: how far in from its edge a part's surface rounds over. */
const CAP = 10;
/** Relief of a part lying on top of what is below it (a detail pressed in rather than stacked). */
const DECAL = 0.35;
/** Height of the dome over the whole icon, as a share of its largest inside distance, and its blur. */
const DOME = 0.15;
const DOME_BLUR = 0.45;
/** Smoothing of the height field before normals, and the radius of the contact shade, px at 128. */
const SMOOTH = 0.9;
const AO_RADIUS = 3;
const AO = 0.06;
const SHININESS = 28;
const SPECULAR = 0.4;
const BOUNCE_K = 0.18;
/** Distance over which the rim of a knock hole bevels down, px at 128. */
const HOLE_R = 4;
/** Overlapping layers of one part blend into one surface over this many grid units (no crease where they meet). */
const SMOOTH_UNION = 3;
/** Wall shading: darkness toward the shadow tone, plus up to `SIDE_SPAN` more for walls facing away from the light. */
const SIDE_DARK = 0.3;
const SIDE_SPAN = 0.4;
/** Glint: inset from the rim, width and arc around the light (degrees); sparkle radius. px at 128. */
const GLINT_INSET = 4;
const GLINT_WIDTH = 4.5;
const GLINT_ARC = 70;
const GLINT_ALPHA = 0.95;
const SPARK_R = 11;

const sstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Squared distance from (x, y) to the segment from (ax, ay) to (bx, by). */
function segmentDist2(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const ex = bx - ax;
  const ey = by - ay;
  const l2 = ex * ex + ey * ey;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2)) : 0;
  return (x - ax - ex * t) ** 2 + (y - ay - ey * t) ** 2;
}

/** Signed distance to a rounded box centred on the origin, negative inside (Inigo Quilez's formula). */
function roundBox(px: number, py: number, hx: number, hy: number, r: number): number {
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Signed distance from (x, y) to the edge of a shape, in grid units: positive inside, negative outside. */
export function shapeSdf(s: IconShape, x: number, y: number): number {
  switch (s.k) {
    case "circle":
      return s.r - Math.hypot(x - s.c[0], y - s.c[1]);
    case "rect":
      return -roundBox(x - (s.x + s.w / 2), y - (s.y + s.h / 2), s.w / 2, s.h / 2, Math.min(s.r, s.w / 2, s.h / 2));
    case "bar":
      return s.w / 2 - Math.sqrt(segmentDist2(x, y, s.a[0], s.a[1], s.b[0], s.b[1]));
    case "diamond": {
      const side = s.d * Math.SQRT2;
      const dx = x - s.c[0];
      const dy = y - s.c[1];
      return -roundBox((dx + dy) * Math.SQRT1_2, (dy - dx) * Math.SQRT1_2, side / 2, side / 2, Math.min(s.r, side / 2));
    }
    case "poly": {
      // Distance to the nearest edge. Inside is decided like the rasterizer fills: by the winding number, counted
      // from the edges that cross the point's row to its right (downward +1, upward -1); not zero means inside.
      const v = s.pts;
      let d2 = Infinity;
      let winding = 0;
      for (let i = 0; i < v.length; i++) {
        const [ax, ay] = v[i]!;
        const [bx, by] = v[(i + 1) % v.length]!;
        d2 = Math.min(d2, segmentDist2(x, y, ax, ay, bx, by));
        if (ay <= y === by <= y) continue;
        if (ax + ((y - ay) / (by - ay)) * (bx - ax) > x) winding += by > ay ? 1 : -1;
      }
      return winding !== 0 ? Math.sqrt(d2) : -Math.sqrt(d2);
    }
  }
}

/** A layer ready for distance queries: its shape, growth and the half-plane it keeps. */
interface Prepared {
  shape: IconShape;
  grow: number;
  /** Kept half-plane through (cx, cy) facing (nx, ny); absent for whole shapes. */
  half?: [number, number, number, number];
  /** Bounds in grid units, grown. */
  box: [number, number, number, number];
}

function prepare(l: IconLayer): Prepared {
  const grow = l.round ?? 0;
  const b = shapeBounds(l.shape);
  const p: Prepared = { shape: l.shape, grow, box: [b[0] - grow, b[1] - grow, b[2] + grow, b[3] + grow] };
  if (l.half !== undefined) {
    const [cx, cy] = shapeCenter(l.shape);
    const q = (((Math.round(l.half / 90) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
    p.half = [[1, 0], [0, 1], [-1, 0], [0, -1]][q]!.concat([cx, cy]) as [number, number, number, number];
  }
  return p;
}

function layerSdf(p: Prepared, x: number, y: number): number {
  const d = shapeSdf(p.shape, x, y) + p.grow;
  if (!p.half) return d;
  const [nx, ny, cx, cy] = p.half;
  return Math.min(d, (x - cx) * nx + (y - cy) * ny);
}

/** Runs of same-role layers form one surface; a knock makes a hole in every part drawn before it. */
interface Part {
  layers: Prepared[];
  holes: Prepared[];
}

function parts(def: IconDef): Part[] {
  const out: Part[] = [];
  let cur: Part | undefined;
  let key = "";
  for (const l of def.raster ?? def.layers) {
    if (l.tone) continue;
    if (l.role === "knock") {
      const hole = prepare(l);
      for (const p of out) p.holes.push(hole);
      cur = undefined;
      continue;
    }
    const k = `${l.role}/${l.round ?? 0}`;
    if (!cur || k !== key) {
      cur = { layers: [], holes: [] };
      out.push(cur);
      key = k;
    }
    cur.layers.push(prepare(l));
  }
  return out;
}

/** Quarter-circle profile: 0 at the edge, 1 at distance 1 and beyond. */
function prof(t: number): number {
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.sqrt(1 - (1 - u) * (1 - u));
}

/**
 * Height of the icon's face at every pixel of a `px` square (in px; 0 outside). Each part rounds over within `CAP`
 * of its edge; a part lying wholly on what is below it adds a low relief; a knock hole bevels its rim down; a soft
 * dome spans the whole icon. Shading layers (`tone`) describe light, not form, and are left out.
 */
export function heightField(def: IconDef, px: number, inset: number): Float32Array {
  const scale = (px - 2 * inset) / ICON_GRID;
  const unit = px / 128;
  const n = px * px;
  const H = new Float32Array(n);
  /** Inside distance (px) of everything built so far; <= 0 outside. */
  const under = new Float32Array(n).fill(-1);
  const sd = new Float32Array(n);
  const hd = new Float32Array(n);
  const e = new Float32Array(n);
  for (const part of parts(def)) {
    // Pixel window of the part, grown by the blend reach.
    let [gx0, gy0, gx1, gy1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const l of part.layers) {
      gx0 = Math.min(gx0, l.box[0]);
      gy0 = Math.min(gy0, l.box[1]);
      gx1 = Math.max(gx1, l.box[2]);
      gy1 = Math.max(gy1, l.box[3]);
    }
    const reach = SMOOTH_UNION / 4 + 1 / scale;
    const x0 = Math.max(0, Math.floor(inset + (gx0 - reach) * scale));
    const y0 = Math.max(0, Math.floor(inset + (gy0 - reach) * scale));
    const x1 = Math.min(px - 1, Math.ceil(inset + (gx1 + reach) * scale));
    const y1 = Math.min(px - 1, Math.ceil(inset + (gy1 + reach) * scale));
    if (x1 < x0 || y1 < y0) continue;
    for (let y = y0; y <= y1; y++) sd.fill(-1e9, y * px + x0, y * px + x1 + 1);
    // Union of the part's layers: smooth where a layer overlaps the ones before it, so they read as one piece;
    // a layer that only sits next to them keeps its own edge. Beyond the blend reach outside its box a layer
    // cannot change the union where it is positive, so each layer is evaluated in its own window only.
    for (const l of part.layers) {
      const lx0 = Math.max(x0, Math.floor(inset + (l.box[0] - SMOOTH_UNION) * scale) - 1);
      const ly0 = Math.max(y0, Math.floor(inset + (l.box[1] - SMOOTH_UNION) * scale) - 1);
      const lx1 = Math.min(x1, Math.ceil(inset + (l.box[2] + SMOOTH_UNION) * scale) + 1);
      const ly1 = Math.min(y1, Math.ceil(inset + (l.box[3] + SMOOTH_UNION) * scale) + 1);
      let overlap = false;
      for (let y = ly0; y <= ly1; y++) {
        const gy = (y + 0.5 - inset) / scale;
        for (let x = lx0; x <= lx1; x++) {
          const i = y * px + x;
          const v = layerSdf(l, (x + 0.5 - inset) / scale, gy);
          e[i] = v;
          if (v > 0 && sd[i]! > 0) overlap = true;
        }
      }
      for (let y = ly0; y <= ly1; y++) {
        for (let x = lx0; x <= lx1; x++) {
          const i = y * px + x;
          const v = e[i]!;
          const d = sd[i]!;
          if (overlap) {
            // Polynomial smooth maximum (Inigo Quilez's smooth minimum, mirrored).
            const h = Math.max(SMOOTH_UNION - Math.abs(d - v), 0) / SMOOTH_UNION;
            sd[i] = Math.max(d, v) + (h * h * SMOOTH_UNION) / 4;
          } else sd[i] = Math.max(d, v);
        }
      }
    }
    let maxD = 0;
    let total = 0;
    let inside = 0;
    for (let y = y0; y <= y1; y++) {
      const gy = (y + 0.5 - inset) / scale;
      for (let x = x0; x <= x1; x++) {
        const i = y * px + x;
        let h = Infinity;
        for (const k of part.holes) h = Math.min(h, -layerSdf(k, (x + 0.5 - inset) / scale, gy));
        sd[i] = sd[i]! * scale;
        hd[i] = h * scale;
        const v = Math.min(sd[i]!, hd[i]!);
        if (v > maxD) maxD = v;
        if (v > 0) {
          total++;
          if (under[i]! > 0) inside++;
        }
      }
    }
    const relief = total > 0 && inside / total > 0.97 ? DECAL : 1;
    const R = Math.max(1, Math.min(maxD, CAP * unit));
    const hr = HOLE_R * unit;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * px + x;
        const d = sd[i]!;
        const hole = hd[i]!;
        if (d <= 0 || hole <= 0) continue;
        let h = R * prof(d / R);
        if (hole < Infinity) h *= prof(hole / hr);
        H[i] = H[i]! + relief * h;
        under[i] = Math.max(under[i]!, Math.min(d, hole));
      }
    }
  }
  let maxU = 0;
  const um = newMask(px, px);
  for (let i = 0; i < n; i++) {
    if (under[i]! > maxU) maxU = under[i]!;
    um.a[i] = under[i]! > 0 ? 1 : 0;
  }
  if (maxU <= 0) return H;
  const dome = blurMask(um, Math.max(1, DOME_BLUR * maxU)).a;
  let top = 0;
  for (let i = 0; i < n; i++) if (um.a[i]! > 0 && dome[i]! > top) top = dome[i]!;
  if (top > 0) for (let i = 0; i < n; i++) if (um.a[i]! > 0) H[i] = H[i]! + (DOME * maxU * dome[i]!) / top;
  return H;
}

const toward = (from: number, to: number, max: number): number => {
  const d = ((to - from + 540) % 360) - 180;
  return from + Math.max(-max, Math.min(max, d));
};

/** Shadow and light tones of 8-bit colours, as [dark r, g, b, light r, g, b] in 0..1. */
const toneCache = new Map<number, Float32Array>();

/** Tones of the 8-bit colour packed as 0xRRGGBB. */
function tones8(key: number): Float32Array {
  const hit = toneCache.get(key);
  if (hit) return hit;
  const { dark, light } = shadeTones(`#${key.toString(16).padStart(6, "0")}`);
  const out = new Float32Array(6);
  [dark, light].forEach((hex, k) => [1, 3, 5].forEach((o, j) => (out[k * 3 + j] = parseInt(hex.slice(o, o + 2), 16) / 255)));
  toneCache.set(key, out);
  return out;
}

/**
 * Shadow and light tones of a colour in OKLCH: the shadow darker, a little more saturated and turned toward violet
 * (hue 290), the light lighter, a little less saturated and turned toward warm yellow (hue 85). Greys stay grey.
 */
export function shadeTones(hex: string): { dark: string; light: string } {
  const [l, c, h] = hexToOklch(hex);
  const grey = c < 0.03;
  return {
    dark: oklchToHex([Math.min(l, Math.max(0.08, l * 0.7)), grey ? 0 : Math.min(0.32, c * 1.12 + 0.01), grey ? h : toward(h, 290, 14)]),
    light: oklchToHex([Math.max(l, Math.min(0.985, l + 0.15)), grey ? 0 : c * 0.8, grey ? h : toward(h, 85, 8)]),
  };
}

const to8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

/**
 * The face lit by the key light: each pixel's colour moves toward its shadow tone where the surface turns away from
 * the light and toward its light tone where it turns to it, in two soft steps, plus a small specular highlight,
 * bounce light from below and contact shade in creases. `height` comes from `heightField`; coverage is unchanged.
 */
export function shadeFace(albedo: Image, height: Float32Array, unit: number): Image {
  const { w, h } = albedo;
  const smooth = blurMask({ w, h, a: height }, SMOOTH * unit).a;
  const wide = blurMask({ w, h, a: height }, AO_RADIUS * unit).a;
  const out = newImage(w, h);
  const flat = LIGHT[2];
  let lastKey = -1;
  let tone: Float32Array = new Float32Array(6);
  for (let y = 0; y < h; y++) {
    const ya = y > 0 ? y - 1 : 0;
    const yb = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const q = i * 4;
      const a = albedo.px[q + 3]!;
      if (a <= 0) continue;
      const xa = x > 0 ? x - 1 : 0;
      const xb = x < w - 1 ? x + 1 : w - 1;
      const gx = (smooth[y * w + xb]! - smooth[y * w + xa]!) / 2;
      const gy = (smooth[yb * w + x]! - smooth[ya * w + x]!) / 2;
      const nl = Math.sqrt(gx * gx + gy * gy + 1);
      const nx = -gx / nl;
      const ny = -gy / nl;
      const nz = 1 / nl;
      // t: -1 (facing away from the light) .. 0 (flat) .. 1 (facing it).
      const ndl = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      let t = ndl >= flat ? (ndl - flat) / (1 - flat) : (ndl - flat) / (flat + 0.25);
      t = t < -1 ? -1 : t > 1 ? 1 : t;
      const ndh = nx * HALF[0] + ny * HALF[1] + nz * HALF[2];
      const spec = ndh > 0 ? Math.pow(ndh, SHININESS) * SPECULAR : 0;
      const ndb = nx * BOUNCE[0] + ny * BOUNCE[1] + nz * BOUNCE[2];
      const bounce = ndb > 0 ? ndb * ndb * BOUNCE_K * (1 - nz) : 0;
      let ao = (wide[i]! - height[i]!) * AO;
      ao = ao < 0 ? 0 : ao > 0.75 ? 0.75 : ao;
      const kd = 0.55 * sstep(-0.12, -0.32, t) + 0.25 * (t < 0 ? Math.min(1, -t) : 0);
      const kl = 0.5 * sstep(0.35, 0.55, t);
      const r0 = albedo.px[q]! / a;
      const g0 = albedo.px[q + 1]! / a;
      const b0 = albedo.px[q + 2]! / a;
      const key = (to8(r0) << 16) | (to8(g0) << 8) | to8(b0);
      if (key !== lastKey) {
        lastKey = key;
        tone = tones8(key);
      }
      for (let c = 0; c < 3; c++) {
        const base = c === 0 ? r0 : c === 1 ? g0 : b0;
        let v = base + (tone[c]! - base) * kd;
        v += (tone[3 + c]! - v) * kl;
        v += (tone[3 + c]! - v) * bounce;
        v += (tone[c]! - v) * ao;
        v += (1 - v) * spec;
        out.px[q + c] = (v < 0 ? 0 : v > 1 ? 1 : v) * a;
      }
      out.px[q + 3] = a;
    }
  }
  return out;
}

/** Bilinear sample of a row-major `w` x `h` field, 0 outside. */
function sample(a: Float32Array, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 0;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  return (a[y0 * w + x0]! * (1 - fx) + a[y0 * w + x1]! * fx) * (1 - fy) + (a[y1 * w + x0]! * (1 - fx) + a[y1 * w + x1]! * fx) * fy;
}

/**
 * The walls: the face's coverage swept back along `dir` for `depth` px. Each wall pixel takes the colour just inside
 * the face where the sweep left it, darkened toward its shadow tone, more for walls facing away from the light and a
 * little more toward the back. Composite the face over the result.
 */
export function extrude(face: Mask, albedo: Image, depth: number, dir: readonly [number, number]): Image {
  const { w, h } = face;
  const out = newImage(w, h);
  if (!(depth > 0)) return out;
  const dl = Math.hypot(dir[0], dir[1]);
  const dx = dir[0] / dl;
  const dy = dir[1] / dl;
  const A = face.a;
  const soft = blurMask(face, 1.2).a;
  // Window: the face's box stretched along the sweep.
  let [bx0, by0, bx1, by1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (A[y * w + x]! <= 0) continue;
      bx0 = Math.min(bx0, x);
      by0 = Math.min(by0, y);
      bx1 = Math.max(bx1, x);
      by1 = Math.max(by1, y);
    }
  }
  if (bx1 < 0) return out;
  const x0 = Math.max(0, Math.floor(bx0 + Math.min(0, depth * dx)) - 1);
  const x1 = Math.min(w - 1, Math.ceil(bx1 + Math.max(0, depth * dx)) + 1);
  const y0 = Math.max(0, Math.floor(by0 + Math.min(0, depth * dy)) - 1);
  const y1 = Math.min(h - 1, Math.ceil(by1 + Math.max(0, depth * dy)) + 1);
  const step = 0.5;
  const col = [0, 0, 0];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (A[y * w + x]! >= 1) continue; // under the face
      let cov = 0;
      let hit = -1;
      for (let k = step; k <= depth + 1e-9; k += step) {
        const v = sample(A, w, h, x - k * dx, y - k * dy);
        if (v > cov) cov = v;
        if (hit < 0 && v >= 0.5) hit = k;
        if (hit >= 0 && cov >= 1) break;
      }
      if (cov <= 0.002) continue;
      const k = hit < 0 ? depth : hit;
      // Where the sweep left the face, its outward normal, and the face colour just inside.
      const fx = x - k * dx;
      const fy = y - k * dy;
      const gx = sample(soft, w, h, fx + 1, fy) - sample(soft, w, h, fx - 1, fy);
      const gy = sample(soft, w, h, fx, fy + 1) - sample(soft, w, h, fx, fy - 1);
      const gl = Math.sqrt(gx * gx + gy * gy) || 1;
      const nx = -gx / gl;
      const ny = -gy / gl;
      let qi = (Math.min(h - 1, Math.max(0, Math.round(fy - ny * 1.5))) * w + Math.min(w - 1, Math.max(0, Math.round(fx - nx * 1.5)))) * 4;
      if (albedo.px[qi + 3]! <= 0.01) qi = (Math.min(h - 1, Math.max(0, Math.round(fy))) * w + Math.min(w - 1, Math.max(0, Math.round(fx)))) * 4;
      const ca = albedo.px[qi + 3]! || 1;
      col[0] = albedo.px[qi]! / ca;
      col[1] = albedo.px[qi + 1]! / ca;
      col[2] = albedo.px[qi + 2]! / ca;
      const tone = tones8((to8(col[0]!) << 16) | (to8(col[1]!) << 8) | to8(col[2]!));
      const facing = Math.max(0, nx * WALL_LIGHT[0] + ny * WALL_LIGHT[1]);
      const kd = Math.min(1, SIDE_DARK + SIDE_SPAN * (1 - facing) + 0.1 * (k / depth));
      const q = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = col[c]! + (tone[c]! - col[c]!) * kd;
        out.px[q + c] = (v < 0 ? 0 : v > 1 ? 1 : v) * cov;
      }
      out.px[q + 3] = cov;
    }
  }
  return out;
}

/** Four-point star centred on (cx, cy) with arms of length `r`. */
function sparkle(img: Image, cx: number, cy: number, r: number): void {
  const k = r * 0.2;
  const pts: Array<[number, number]> = [
    [cx, cy - r], [cx + k, cy - k], [cx + r, cy], [cx + k, cy + k],
    [cx, cy + r], [cx - k, cy + k], [cx - r, cy], [cx - k, cy - k],
  ];
  paintAtop(img, fillContours(img.w, img.h, [pts]), { r: 1, g: 1, b: 1, a: 1 });
}

/**
 * Paints a white crescent glint just inside the rim of `face` that turns toward the light, and a four-point sparkle
 * where the glint reaches farthest toward the light. Both stay on the body (face and walls): nothing lands in the
 * outline. For content icons; `face` is the face's coverage.
 */
export function addGlints(body: Image, face: Mask, unit: number): void {
  const { w, h } = face;
  let sx = 0;
  let sy = 0;
  let sa = 0;
  for (let i = 0; i < w * h; i++) {
    const a = face.a[i]!;
    sx += (i % w) * a;
    sy += Math.floor(i / w) * a;
    sa += a;
  }
  if (sa <= 0) return;
  const cx = sx / sa;
  const cy = sy / sa;
  const inner = erodeMask(face, GLINT_INSET * unit);
  const s = GLINT_WIDTH * unit;
  const moved = shiftMask(inner, s * 0.75, s);
  const band = newMask(w, h);
  const toLight = Math.atan2(LIGHT[1], LIGHT[0]);
  const lo = Math.cos((GLINT_ARC * Math.PI) / 180);
  const hi = Math.cos((GLINT_ARC * 0.45 * Math.PI) / 180);
  let best = 0;
  let bx = 0;
  let by = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = inner.a[i]! * (1 - moved.a[i]!);
      if (v <= 0) continue;
      const g = v * sstep(lo, hi, Math.cos(Math.atan2(y - cy, x - cx) - toLight));
      band.a[i] = g;
      // How far toward the light this point of the glint lies, from the face's centre.
      const reach = g * ((x - cx) * LIGHT[0] + (y - cy) * LIGHT[1]);
      if (reach > best) {
        best = reach;
        bx = x + 0.5;
        by = y + 0.5;
      }
    }
  }
  paintAtop(body, blurMask(band, 0.4 * unit), { r: 1, g: 1, b: 1, a: GLINT_ALPHA });
  if (best > 0) sparkle(body, bx + 2.5 * unit, by + 2.5 * unit, SPARK_R * unit);
}
