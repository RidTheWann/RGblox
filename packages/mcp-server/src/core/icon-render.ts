import { newImage, type Image } from "./raster.ts";
import type { Solid } from "./sdf3.ts";

// Offline 3D renderer for the `render` icon finish (ADR-019). A scene is a signed-distance solid with materials; it is
// sphere-traced through an orthographic three-quarter camera, lit by a studio rig that moves with the camera (key from
// the upper left, cool fill, rim from behind, sky and ground ambient), with soft shadows, ambient occlusion and
// procedural textures, then tone-mapped. Nothing is outlined and nothing is baked around the subject: the cell is a
// transparent cut-out with the subject's long side at RENDER_FILL of the cell, centred. Deterministic: plain floating
// point maths with no randomness, so the same scene gives the same pixels.

export interface Texture {
  /** grain: fine mottling; brushed: streaks along x; wood: rings around y; spots: soft irregular flecks; stripes: lines across y. */
  kind: "grain" | "brushed" | "wood" | "spots" | "stripes";
  /** Features per model unit. */
  scale: number;
  /** Strength, 0..1. */
  amount: number;
  /** A second colour (sRGB hex) the pattern paints in; without it the pattern only darkens and lightens the base. */
  color?: string;
  /** Axis the stripes cross (default y). */
  axis?: "x" | "y" | "z";
}

export interface Material {
  /** Base colour, sRGB hex. */
  color: string;
  /** Micro-roughness 0 (mirror) .. 1 (chalk); default 0.5. */
  rough?: number;
  /** 0 dielectric .. 1 metal: metals take their colour from what they reflect. */
  metal?: number;
  /** A clear lacquer over the base, 0..1: a sharp second reflection, as on plastic toys and gems. */
  coat?: number;
  /** Light of its own, 0..1 and up (flames, sparks, screens). */
  emit?: number;
  tex?: Texture;
}

export interface View {
  /** Degrees the camera swings round to the subject's right (+) or left (-). */
  yaw: number;
  /** Degrees above (+) or below (-) the subject. */
  pitch: number;
  /** Degrees the picture turns counterclockwise. */
  roll?: number;
}

export interface Scene {
  solid: Solid;
  materials: readonly Material[];
  view?: View;
  /** Grey lights and surroundings instead of the warm key and cool fill: a white subject stays pure grey. */
  neutral?: boolean;
}

/** Long side of the subject as a share of the cell (the measured references sit at about 76 %). */
export const RENDER_FILL = 0.76;
/** Three-quarter view: a little from the right and from above. */
export const RENDER_VIEW: View = { yaw: 25, pitch: 20 };

const MAX_STEPS = 256;
/** Step a little short of the distance: lower-bound solids then never tunnel through thin parts. */
const RELAX = 0.9;
const EXPOSURE = 0.62;

type V3 = [number, number, number];

const norm = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

// Studio rig in camera space: (right, up, toward the camera).
const KEY = norm(-0.6, 0.72, 0.55);
const FILL = norm(0.8, -0.05, 0.6);
const RIM = norm(0.45, 0.55, -0.7);

interface Rig {
  key: V3;
  fill: V3;
  rim: V3;
  sky: V3;
  ground: V3;
}

/** Warm key, cool fill and sky, warm floor bounce. */
const WARM: Rig = {
  key: [2.7, 2.57, 2.38],
  fill: [0.27, 0.31, 0.39],
  rim: [0.72, 0.72, 0.76],
  sky: [0.31, 0.34, 0.4],
  ground: [0.12, 0.105, 0.09],
};

/** The same rig in greys of equal luminance. */
const NEUTRAL: Rig = (() => {
  const grey = (c: V3): V3 => {
    const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return [l, l, l];
  };
  return { key: grey(WARM.key), fill: grey(WARM.fill), rim: grey(WARM.rim), sky: grey(WARM.sky), ground: grey(WARM.ground) };
})();

function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}

function hexLinear(hex: string): V3 {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6), 16);
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
}

/** Filmic curve (a widely published fit of the ACES reference tone curve): soft shoulder, no hard clipping. */
function filmic(x: number): number {
  const v = Math.max(0, x);
  return Math.min(1, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14));
}

// ---- procedural noise (value noise on an integer hash) ----

function hash3(i: number, j: number, k: number): number {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(k, 0x1b873593);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = fade(x - xi);
  const v = fade(y - yi);
  const w = fade(z - zi);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const x00 = lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u);
  const x10 = lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u);
  const x01 = lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u);
  const x11 = lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

function fbm(x: number, y: number, z: number): number {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < 4; o++) {
    sum += amp * noise3(x * f, y * f, z * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return sum / 0.9375;
}

/**
 * How much of a texture's pattern shows at a point (model space): 0..1, and for grain and brushed metal a signed
 * mottle around 0.5.
 */
function pattern(t: Texture, x: number, y: number, z: number): number {
  const s = t.scale;
  switch (t.kind) {
    case "grain":
      return fbm(x * s, y * s, z * s);
    case "brushed":
      return fbm(x * s * 0.08, y * s * 3, z * s * 3);
    case "wood": {
      const r = Math.hypot(x, z) * s + 1.6 * fbm(x * s * 0.4, y * s * 0.15, z * s * 0.4);
      const ring = 0.5 + 0.5 * Math.cos(r * 2 * Math.PI);
      return ring * ring;
    }
    case "spots":
      return Math.min(1, Math.max(0, (fbm(x * s, y * s, z * s) - 0.58) / 0.08));
    case "stripes": {
      const v = (t.axis === "x" ? x : t.axis === "z" ? z : y) * s;
      const f = v - Math.floor(v);
      return Math.max(0, 1 - Math.abs(f - 0.5) * 4);
    }
  }
}

/** The base colour at a point after its texture: a second colour mixed in, or the base darkened and lightened. */
function textured(m: PreparedMaterial, x: number, y: number, z: number, out: V3): void {
  const t = m.tex!;
  const p = pattern(t, x, y, z);
  if (m.texColor) {
    const k = t.amount * p;
    for (let i = 0; i < 3; i++) out[i] = m.albedo[i]! + (m.texColor[i]! - m.albedo[i]!) * k;
    return;
  }
  const signed = t.kind === "grain" || t.kind === "brushed";
  const f = signed ? 1 + t.amount * (p * 2 - 1) : 1 - t.amount * p;
  for (let i = 0; i < 3; i++) out[i] = m.albedo[i]! * f;
}

interface Camera {
  r: V3;
  u: V3;
  f: V3;
}

function cameraFor(view: View): Camera {
  const yaw = (view.yaw * Math.PI) / 180;
  const pitch = (view.pitch * Math.PI) / 180;
  const back = norm(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const f: V3 = [-back[0], -back[1], -back[2]];
  let r = norm(-f[2], 0, f[0]);
  if (!Number.isFinite(r[0])) r = [1, 0, 0];
  let u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const roll = ((view.roll ?? 0) * Math.PI) / 180;
  if (roll !== 0) {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const r2: V3 = [c * r[0] + s * u[0], c * r[1] + s * u[1], c * r[2] + s * u[2]];
    u = [-s * r[0] + c * u[0], -s * r[1] + c * u[1], -s * r[2] + c * u[2]];
    r = r2;
  }
  return { r, u, f };
}

/** Camera-space direction (right, up, toward camera) in world space. */
function toWorld(cam: Camera, d: V3): V3 {
  return norm(
    d[0] * cam.r[0] + d[1] * cam.u[0] - d[2] * cam.f[0],
    d[0] * cam.r[1] + d[1] * cam.u[1] - d[2] * cam.f[1],
    d[0] * cam.r[2] + d[1] * cam.u[2] - d[2] * cam.f[2],
  );
}

interface PreparedMaterial {
  albedo: V3;
  rough: number;
  metal: number;
  coat: number;
  emit: number;
  tex: Texture | undefined;
  texColor: V3 | undefined;
}

/**
 * Renders the scene into a `size`-square image (premultiplied RGBA, sRGB), the subject's long side at `fill` of the
 * cell. Throws when the solid shows nothing from the camera.
 */
export function renderScene(scene: Scene, size: number, opts: { fill?: number } = {}): Image {
  const { solid } = scene;
  const fill = opts.fill ?? RENDER_FILL;
  const cam = cameraFor(scene.view ?? RENDER_VIEW);
  const [fx, fy, fz] = cam.f;
  const lo = solid.lo;
  const hi = solid.hi;
  const cx = (lo[0] + hi[0]) / 2;
  const cy = (lo[1] + hi[1]) / 2;
  const cz = (lo[2] + hi[2]) / 2;
  const radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  const sd = solid.d;

  // Rays start on a plane behind the bounds and travel along f; `minD` keeps the closest approach of the last trace.
  let minD = Infinity;
  const pad = 1e-6 * radius;
  const trace = (ox: number, oy: number, oz: number, eps: number): number => {
    let t0 = 0;
    let t1 = Infinity;
    for (let a = 0; a < 3; a++) {
      const o = a === 0 ? ox : a === 1 ? oy : oz;
      const f = a === 0 ? fx : a === 1 ? fy : fz;
      const l = lo[a]! - pad;
      const h = hi[a]! + pad;
      if (Math.abs(f) < 1e-12) {
        if (o < l || o > h) {
          minD = Infinity;
          return -1;
        }
        continue;
      }
      let ta = (l - o) / f;
      let tb = (h - o) / f;
      if (ta > tb) [ta, tb] = [tb, ta];
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
    }
    minD = Infinity;
    if (t0 > t1) return -1;
    let t = t0;
    for (let i = 0; i < MAX_STEPS; i++) {
      const d = sd(ox + fx * t, oy + fy * t, oz + fz * t);
      if (d < minD) minD = d;
      if (d < eps) return t;
      t += d * RELAX;
      if (t > t1) return -1;
    }
    return -1;
  };
  const origin = (u: number, v: number): V3 => [
    cx + u * cam.r[0] + v * cam.u[0] - fx * radius * 2,
    cy + u * cam.r[1] + v * cam.u[1] - fy * radius * 2,
    cz + u * cam.r[2] + v * cam.u[2] - fz * radius * 2,
  ];

  // Framing: find the silhouette's extent on the picture plane with a grid of hit tests over the projected bounds.
  let pu0 = Infinity;
  let pu1 = -Infinity;
  let pv0 = Infinity;
  let pv1 = -Infinity;
  for (const x of [lo[0], hi[0]]) {
    for (const y of [lo[1], hi[1]]) {
      for (const z of [lo[2], hi[2]]) {
        const u = (x - cx) * cam.r[0] + (y - cy) * cam.r[1] + (z - cz) * cam.r[2];
        const v = (x - cx) * cam.u[0] + (y - cy) * cam.u[1] + (z - cz) * cam.u[2];
        pu0 = Math.min(pu0, u);
        pu1 = Math.max(pu1, u);
        pv0 = Math.min(pv0, v);
        pv1 = Math.max(pv1, v);
      }
    }
  }
  const grid = Math.max(64, size);
  const su = (pu1 - pu0) / grid;
  const sv = (pv1 - pv0) / grid;
  const coarseEps = 0.25 * Math.min(su, sv);
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (let j = 0; j < grid; j++) {
    const v = pv0 + (j + 0.5) * sv;
    for (let i = 0; i < grid; i++) {
      const u = pu0 + (i + 0.5) * su;
      const [ox, oy, oz] = origin(u, v);
      if (trace(ox, oy, oz, coarseEps) < 0) continue;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
  }
  if (u1 < u0) throw new Error("the scene shows nothing from this camera");
  // The edge lies between the last hit and the first miss: half a step further, on average.
  u0 -= su / 2;
  u1 += su / 2;
  v0 -= sv / 2;
  v1 += sv / 2;
  const span = Math.max(u1 - u0, v1 - v0);
  const ps = span / (fill * size);
  const uc = (u0 + u1) / 2;
  const vc = (v0 + v1) / 2;
  const unit = span / 2;

  const key = toWorld(cam, KEY);
  const fillDir = toWorld(cam, FILL);
  const rim = toWorld(cam, RIM);
  const vx = -fx;
  const vy = -fy;
  const vz = -fz;
  const mats: PreparedMaterial[] = scene.materials.map((m) => ({
    albedo: hexLinear(m.color),
    rough: Math.max(0.04, Math.min(1, m.rough ?? 0.5)),
    metal: m.metal ?? 0,
    coat: m.coat ?? 0,
    emit: m.emit ?? 0,
    tex: m.tex,
    texColor: m.tex?.color ? hexLinear(m.tex.color) : undefined,
  }));
  if (mats.length === 0) mats.push({ albedo: [0.5, 0.5, 0.5], rough: 0.5, metal: 0, coat: 0, emit: 0, tex: undefined, texColor: undefined });
  const base: V3 = [0, 0, 0];

  const rig = scene.neutral ? NEUTRAL : WARM;
  const hitEps = 0.2 * ps;
  const nh = 0.5 * ps;
  const env = (rx: number, ry: number, rz: number, rough: number): number => {
    // Studio surroundings in camera space: bright top, dark floor, a softbox where the key light hangs.
    const up = rx * cam.u[0] + ry * cam.u[1] + rz * cam.u[2];
    const base = up >= 0 ? 0.6 + 0.35 * Math.sqrt(up) : 0.6 - 0.25 * Math.min(1, -up * 2);
    const toKey = rx * key[0] + ry * key[1] + rz * key[2];
    const width = 0.06 + 0.5 * rough;
    const box = Math.min(1, Math.max(0, (toKey - (0.9 - width)) / width));
    const flat = 0.5;
    // A white card behind the camera, lit brighter at the top: faces turned to the viewer mirror it.
    const toCam = rx * vx + ry * vy + rz * vz;
    const cw = Math.min(1, Math.max(0, (toCam + 0.1) / 0.8));
    const card = cw * cw * (3 - 2 * cw) * (0.7 + 0.25 * Math.max(-1, Math.min(1, up * 2)));
    return base + (flat - base) * rough * 0.6 + card * (1 - 0.4 * rough) + box * box * (3 - 2 * box) * 2.2 * (1 - 0.5 * rough);
  };
  const occlusion = (x: number, y: number, z: number, nx: number, ny: number, nz: number): number => {
    let occ = 0;
    let w = 1;
    for (let i = 1; i <= 5; i++) {
      const h = unit * 0.03 * i;
      const d = sd(x + nx * h, y + ny * h, z + nz * h);
      occ += w * Math.max(0, h - d) / unit;
      w *= 0.75;
    }
    return Math.max(0, Math.min(1, 1 - 9 * occ));
  };
  const shadow = (x: number, y: number, z: number): number => {
    let res = 1;
    let t = unit * 0.02;
    const tmax = unit * 3;
    for (let i = 0; i < 48 && t < tmax; i++) {
      const h = sd(x + key[0] * t, y + key[1] * t, z + key[2] * t);
      if (h < unit * 1e-4) return 0;
      res = Math.min(res, (10 * h) / t);
      t += Math.max(unit * 0.01, Math.min(h, unit * 0.25));
    }
    return Math.max(0, Math.min(1, res));
  };

  // Shades the hit at distance t along the ray from o; writes linear RGB into out.
  const shade = (ox: number, oy: number, oz: number, t: number, out: Float64Array, k: number): void => {
    const x = ox + fx * t;
    const y = oy + fy * t;
    const z = oz + fz * t;
    const a = sd(x + nh, y - nh, z - nh);
    const b = sd(x - nh, y - nh, z + nh);
    const c = sd(x - nh, y + nh, z - nh);
    const e = sd(x + nh, y + nh, z + nh);
    let nx = a - b - c + e;
    let ny = -a - b + c + e;
    let nz = -a + b - c + e;
    const nl0 = Math.hypot(nx, ny, nz) || 1;
    nx /= nl0;
    ny /= nl0;
    nz /= nl0;
    const mat = mats[solid.m(x, y, z)] ?? mats[0]!;
    if (mat.tex) textured(mat, x, y, z, base);
    const ar = mat.tex ? base[0] : mat.albedo[0];
    const ag = mat.tex ? base[1] : mat.albedo[1];
    const ab = mat.tex ? base[2] : mat.albedo[2];
    const nv = Math.max(1e-4, nx * vx + ny * vy + nz * vz);
    const ao = occlusion(x, y, z, nx, ny, nz);
    const lift = 2 * ps;
    const sh = shadow(x + nx * lift, y + ny * lift, z + nz * lift);
    const rough = mat.rough;
    const alpha = rough * rough;
    const a2 = alpha * alpha;
    const kk = ((rough + 1) * (rough + 1)) / 8;
    const f0r = 0.04 + (ar - 0.04) * mat.metal;
    const f0g = 0.04 + (ag - 0.04) * mat.metal;
    const f0b = 0.04 + (ab - 0.04) * mat.metal;
    let r = 0;
    let g = 0;
    let bl = 0;
    const light = (L: V3, rgb: V3, wrap: number, vis: number, specK: number) => {
      const nl = nx * L[0] + ny * L[1] + nz * L[2];
      const diff = Math.max(0, (nl + wrap) / (1 + wrap)) * vis * (1 - mat.metal);
      r += ar * diff * rgb[0];
      g += ag * diff * rgb[1];
      bl += ab * diff * rgb[2];
      if (nl <= 0 || specK <= 0) return;
      let hx = L[0] + vx;
      let hy = L[1] + vy;
      let hz = L[2] + vz;
      const hl = Math.hypot(hx, hy, hz) || 1;
      hx /= hl;
      hy /= hl;
      hz /= hl;
      const ndh = Math.max(0, nx * hx + ny * hy + nz * hz);
      const vdh = Math.max(0, vx * hx + vy * hy + vz * hz);
      const dd = ndh * ndh * (a2 - 1) + 1;
      const D = a2 / (Math.PI * dd * dd);
      const G = (nl / (nl * (1 - kk) + kk)) * (nv / (nv * (1 - kk) + kk));
      const fw = (1 - vdh) ** 5;
      const spec = ((D * G) / (4 * nv)) * vis * specK;
      r += spec * (f0r + (1 - f0r) * fw) * rgb[0];
      g += spec * (f0g + (1 - f0g) * fw) * rgb[1];
      bl += spec * (f0b + (1 - f0b) * fw) * rgb[2];
    };
    light(key, rig.key, 0.1, sh, 1);
    light(fillDir, rig.fill, 0, 1, 0.5);
    light(rim, rig.rim, 0, 1, 1);
    // Ambient: sky from above, warm floor bounce from below, darkened in creases.
    const upn = nx * cam.u[0] + ny * cam.u[1] + nz * cam.u[2];
    const skyW = 0.5 + 0.5 * upn;
    const amb = ao * (1 - mat.metal);
    r += ar * amb * (rig.sky[0] * skyW + rig.ground[0] * (1 - skyW));
    g += ag * amb * (rig.sky[1] * skyW + rig.ground[1] * (1 - skyW));
    bl += ab * amb * (rig.sky[2] * skyW + rig.ground[2] * (1 - skyW));
    // Reflections of the studio: the metal's colour, a dielectric's Fresnel sheen, a clear coat's sharp layer.
    const rx = 2 * nv * nx - vx;
    const ry = 2 * nv * ny - vy;
    const rz = 2 * nv * nz - vz;
    // Fresnel, damped for dielectrics: a full-strength grazing sheen rings dark subjects with a bright edge.
    const fres = (1 - nv) ** 5 * (mat.metal > 0 ? 1 : 0.55);
    const gloss = (1 - rough) * (1 - rough);
    const envBase = env(rx, ry, rz, rough) * (0.35 + 0.65 * ao);
    const er = envBase * (f0r + (Math.max(1 - rough, f0r) - f0r) * fres) * (mat.metal > 0 ? 1 : gloss);
    const eg = envBase * (f0g + (Math.max(1 - rough, f0g) - f0g) * fres) * (mat.metal > 0 ? 1 : gloss);
    const eb = envBase * (f0b + (Math.max(1 - rough, f0b) - f0b) * fres) * (mat.metal > 0 ? 1 : gloss);
    r += er;
    g += eg;
    bl += eb;
    if (mat.coat > 0) {
      const coat = mat.coat * env(rx, ry, rz, 0.08) * (0.04 + 0.96 * fres) * (0.35 + 0.65 * ao);
      r += coat;
      g += coat;
      bl += coat;
    }
    r += ar * mat.emit;
    g += ag * mat.emit;
    bl += ab * mat.emit;
    out[k] = filmic(r * EXPOSURE);
    out[k + 1] = filmic(g * EXPOSURE);
    out[k + 2] = filmic(bl * EXPOSURE);
  };
  const n = size * size;
  const hitT = new Float64Array(n).fill(-1);
  const near = new Float64Array(n);
  const mat = new Int32Array(n).fill(-1);
  const color = new Float64Array(n * 3);
  const pixelOrigin = (pxu: number, pxv: number): V3 => origin(uc + (pxu - size / 2) * ps, vc - (pxv - size / 2) * ps);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      const [ox, oy, oz] = pixelOrigin(i + 0.5, j + 0.5);
      const t = trace(ox, oy, oz, hitEps);
      near[k] = minD;
      if (t < 0) continue;
      hitT[k] = t;
      mat[k] = solid.m(ox + fx * t, oy + fy * t, oz + fz * t);
      shade(ox, oy, oz, t, color, k * 3);
    }
  }

  // Anti-aliasing: pixels at a silhouette, a material seam or a depth step are resampled 4x4 under a tent filter one
  // pixel wide each way, which softens edges a little more than a box filter would.
  const img = newImage(size, size);
  const OFFS = [-0.75, -0.25, 0.25, 0.75];
  const W = [0.25, 0.75, 0.75, 0.25];
  const sample = new Float64Array(3);
  const depthStep = 3 * ps;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      const hit = hitT[k]! >= 0;
      let edge = !hit && near[k]! < 1.5 * ps;
      for (let dj = -1; dj <= 1 && !edge; dj++) {
        for (let di = -1; di <= 1 && !edge; di++) {
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= size || jj >= size) continue;
          const q = jj * size + ii;
          const qHit = hitT[q]! >= 0;
          if (qHit !== hit) edge = true;
          else if (hit && (mat[q] !== mat[k] || Math.abs(hitT[q]! - hitT[k]!) > depthStep)) edge = true;
        }
      }
      let cr: number;
      let cg: number;
      let cb: number;
      let cov: number;
      if (!edge) {
        if (!hit) continue;
        cr = color[k * 3]!;
        cg = color[k * 3 + 1]!;
        cb = color[k * 3 + 2]!;
        cov = 1;
      } else {
        cr = 0;
        cg = 0;
        cb = 0;
        cov = 0;
        let wsum = 0;
        for (let sj = 0; sj < 4; sj++) {
          for (let si = 0; si < 4; si++) {
            const w = W[si]! * W[sj]!;
            wsum += w;
            const [ox, oy, oz] = pixelOrigin(i + 0.5 + OFFS[si]!, j + 0.5 + OFFS[sj]!);
            const t = trace(ox, oy, oz, hitEps);
            if (t < 0) continue;
            shade(ox, oy, oz, t, sample, 0);
            cr += w * sample[0]!;
            cg += w * sample[1]!;
            cb += w * sample[2]!;
            cov += w;
          }
        }
        if (cov <= 0) continue;
        cr /= cov;
        cg /= cov;
        cb /= cov;
        cov /= wsum;
      }
      const o = k * 4;
      img.px[o] = linearToSrgb(cr) * cov;
      img.px[o + 1] = linearToSrgb(cg) * cov;
      img.px[o + 2] = linearToSrgb(cb) * cov;
      img.px[o + 3] = cov;
    }
  }
  return img;
}
