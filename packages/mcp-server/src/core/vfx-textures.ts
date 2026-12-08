import { createHash } from "node:crypto";
import { encodePng } from "./raster.ts";

/**
 * Generated particle textures (ADR-016). Each texture is one flipbook sheet: a grid of frames drawn as signed-distance
 * shapes with soft alpha falloff and seeded noise, white so that ParticleEmitter.Color tints it. A ParticleEmitter
 * cannot pick part of an image (it has no rect properties, and a flipbook plays every cell), so every texture is its
 * own image; its size is an exact multiple of its grid, as Roblox requires, and every cell keeps a transparent border
 * because mip filtering bleeds between frames otherwise (creator docs, particle emitters). The owner uploads each sheet
 * once and records its id; the id is kept only while the pixels match.
 */

export type GenTextureName = "star" | "dot" | "droplet" | "ring" | "shard" | "leaf" | "smoke-puff" | "flame" | "spike" | "bolt" | "swoosh" | "ink";
export type SheetLayout = "None" | "Grid2x2" | "Grid4x4";
/** How an emitter plays the frames: one static image, frames over the particle's life, a loop, or one random variant. */
export type SheetPlay = "single" | "oneshot" | "loop" | "variants";

export const FLIPBOOK_GRID: Record<SheetLayout, [number, number]> = { None: [1, 1], Grid2x2: [2, 2], Grid4x4: [4, 4] };

interface CellCtx {
  frame: number;
  frames: number;
  /** Deterministic random value k for this cell (0-1). */
  rnd: (k: number) => number;
  noise: (x: number, y: number, octaves?: number, periodY?: number) => number;
}

interface GenTextureDef {
  description: string;
  layout: SheetLayout;
  cell: number;
  play: SheetPlay;
  fps: [number, number];
  /** Built-in texture (VFX_TEXTURES key) used until the sheet is recorded; "none" for a Beam or Trail texture. */
  fallback: string;
  /** Drawn pointing up: particles keep it upright instead of spinning (flames). */
  upright?: boolean;
  /** Alpha (0-1) at (u, v) in [-1, 1], v up. */
  alpha: (u: number, v: number, c: CellCtx) => number;
  /** Brightness (0-1) at (u, v); white by default. */
  light?: (u: number, v: number, c: CellCtx) => number;
}

const PAD = 6;
const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b9);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Value noise in [0, 1], optionally periodic in y (so a scrolling flame loops), summed over octaves. */
function valueNoise(seed: number): CellCtx["noise"] {
  const one = (x: number, y: number, periodY: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const wrap = (k: number): number => (periodY > 0 ? ((k % periodY) + periodY) % periodY : k);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, wrap(iy), seed);
    const b = hash2(ix + 1, wrap(iy), seed);
    const c = hash2(ix, wrap(iy + 1), seed);
    const d = hash2(ix + 1, wrap(iy + 1), seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  return (x, y, octaves = 3, periodY = 0) => {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
      sum += amp * one(x * f, y * f, periodY > 0 ? periodY * f : 0);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  };
}

/** Signed distance to a convex polygon (negative inside). */
function sdPolygon(u: number, v: number, pts: Array<[number, number]>): number {
  let d = Infinity;
  let inside = true;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[(i + 1) % pts.length]!;
    const ex = bx - ax;
    const ey = by - ay;
    const wx = u - ax;
    const wy = v - ay;
    const t = clamp01((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
    if (ex * wy - ey * wx < 0) inside = false;
  }
  return inside ? -d : d;
}

const rot = (u: number, v: number, a: number): [number, number] => [u * Math.cos(a) + v * Math.sin(a), -u * Math.sin(a) + v * Math.cos(a)];

/** A triangle in either winding, as sdPolygon needs counter-clockwise points. */
const tri = (a: [number, number], b: [number, number], c: [number, number]): Array<[number, number]> =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0 ? [a, b, c] : [a, c, b];

/** Per-cell shapes are built once per frame, not per pixel. */
function perCell<T>(make: (c: CellCtx) => T): (c: CellCtx) => T {
  const memo = new WeakMap<CellCtx, T>();
  return (c) => {
    let v = memo.get(c);
    if (v === undefined) memo.set(c, (v = make(c)));
    return v;
  };
}

/** Spike cluster of one cell: a tall main blade with sawtooth barbs along its edges, pointing up and out. */
const spikeShape = perCell((c): { tris: Array<Array<[number, number]>>; axis: (v: number) => number } => {
  const w = 0.3 + 0.1 * c.rnd(1);
  const tx = (c.rnd(2) - 0.5) * 0.24;
  const tris = [tri([-w, -0.94], [w, -0.94], [tx, 0.95])];
  const axis = (v: number): number => tx * ((v + 0.94) / 1.89);
  const half = (v: number): number => w * ((0.95 - v) / 1.89);
  for (const s of [-1, 1]) {
    const barbs = 2 + Math.floor(c.rnd(s > 0 ? 3 : 4) * 2);
    for (let i = 0; i < barbs; i++) {
      const k = s > 0 ? 10 + i : 30 + i;
      const h = -0.7 + (1.15 * (i + 0.2 + 0.6 * c.rnd(k))) / barbs;
      const lo = h - 0.32;
      const edge = (v: number): number => axis(v) + s * half(v) * 0.85;
      const reach = (0.18 + 0.38 * c.rnd(k + 50)) * (1 - 0.45 * ((h + 0.7) / 1.15));
      tris.push(tri([edge(lo), lo], [edge(h), h], [edge(h) + s * reach, h + 0.22 + 0.28 * c.rnd(k + 90)]));
    }
  }
  return { tris, axis };
});

/** Lightning arc of one cell: a jagged polyline along part of a ring, with a short fork. */
const boltPath = perCell((c): Array<Array<[number, number]>> => {
  const r = 0.5 + 0.2 * c.rnd(1);
  const a0 = c.rnd(2) * Math.PI * 2;
  const span = 2.2 + 1.8 * c.rnd(3);
  const steps = 22;
  const main: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (span * i) / steps;
    const jag = i === 0 || i === steps ? 0 : (c.rnd(10 + i) - 0.5) * 0.18 + (i % 3 === 0 ? (c.rnd(90 + i) - 0.5) * 0.2 : 0);
    const rr = (r + jag) * (1 - 0.12 * Math.sin((Math.PI * i) / steps));
    main.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.85]);
  }
  const k = 6 + Math.floor(c.rnd(4) * 6);
  const [fx, fy] = main[k]!;
  const out = Math.atan2(fy, fx) + (c.rnd(5) - 0.5) * 0.8;
  const fork: Array<[number, number]> = [[fx, fy]];
  for (let i = 1; i <= 4; i++) {
    const d = 0.07 * i;
    fork.push([fx + Math.cos(out) * d + (c.rnd(60 + i) - 0.5) * 0.08, fy + Math.sin(out) * d + (c.rnd(70 + i) - 0.5) * 0.08]);
  }
  return [main, fork];
});

/** Ink stroke of one cell: a bent brush path from the base to a flicked tip, with a side flick. */
const inkPath = perCell((c): { main: Array<[number, number]>; flick: Array<[number, number]> } => {
  const bx = (c.rnd(1) - 0.5) * 0.3;
  const cx = (c.rnd(2) - 0.5) * 1.1;
  const tx = (c.rnd(3) - 0.5) * 0.9;
  const main: Array<[number, number]> = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24;
    const k = 1 - s;
    main.push([k * k * bx + 2 * k * s * cx + s * s * tx, -0.9 + 1.8 * s]);
  }
  const j = 9 + Math.floor(c.rnd(4) * 6);
  const [fx, fy] = main[j]!;
  const dir = c.rnd(5) < 0.5 ? -1 : 1;
  const flick: Array<[number, number]> = [];
  for (let i = 0; i <= 8; i++) {
    const s = i / 8;
    flick.push([fx + dir * (0.45 + 0.2 * c.rnd(6)) * s, fy + (0.35 + 0.25 * c.rnd(7)) * s * s]);
  }
  return { main, flick };
});

/** Distance to a polyline and the arc-length fraction (0-1) of the nearest point. */
function nearestOnPath(u: number, v: number, path: Array<[number, number]>): { d: number; s: number } {
  let d = Infinity;
  let s = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i]!;
    const [bx, by] = path[i + 1]!;
    const ex = bx - ax;
    const ey = by - ay;
    const t = clamp01(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey));
    const di = Math.hypot(u - ax - ex * t, v - ay - ey * t);
    if (di < d) {
      d = di;
      s = (i + t) / (path.length - 1);
    }
  }
  return { d, s };
}

function distToPath(u: number, v: number, path: Array<[number, number]>): number {
  let d = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i]!;
    const [bx, by] = path[i + 1]!;
    const ex = bx - ax;
    const ey = by - ay;
    const t = clamp01(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey));
    d = Math.min(d, Math.hypot(u - ax - ex * t, v - ay - ey * t));
  }
  return d;
}

/** Slash blade across the strip: thickness at t (0 tail, 1 head), widest late, pointed at the head. */
const bladeThickness = (t: number): number => (t <= 0 || t >= 1 ? 0 : 4.6 * Math.pow(t, 1.5) * Math.pow(1 - t, 0.45));

export const GEN_TEXTURES: Record<GenTextureName, GenTextureDef> = {
  star: {
    description: "Four soft-glow stars (4, 5, 6 and 8 points) as random variants: stun stars, sparkles, rewards.",
    layout: "Grid2x2",
    cell: 128,
    play: "variants",
    fps: [0.5, 1],
    fallback: "spark",
    alpha: (u, v, c) => {
      const points = [4, 5, 6, 8][c.frame]!;
      const [ru, rv] = rot(u, v, (c.rnd(1) - 0.5) * 0.6);
      const r = Math.hypot(ru, rv);
      const th = Math.atan2(rv, ru) + Math.PI / 2;
      const edge = 0.3 + 0.55 * Math.pow(0.5 + 0.5 * Math.cos(points * th), 2.5);
      const core = smooth(edge + 0.05, edge - 0.03, r);
      const glow = 0.4 * Math.exp(-(r * r) / 0.12);
      return Math.max(core, glow) * smooth(1, 0.9, r);
    },
  },
  dot: {
    description: "A crisp round dot with a soft rim: cartoon sparks, bubbles, confetti circles, bokeh.",
    layout: "None",
    cell: 128,
    play: "single",
    fps: [0, 0],
    fallback: "glow",
    alpha: (u, v) => {
      const r = Math.hypot(u, v);
      return Math.max(smooth(0.74, 0.66, r), 0.25 * smooth(0.98, 0.7, r));
    },
  },
  droplet: {
    description: "Four water droplets (teardrops of different sizes and tilts) as random variants: splashes, rain hits.",
    layout: "Grid2x2",
    cell: 128,
    play: "variants",
    fps: [0.5, 1],
    fallback: "glow",
    alpha: (u, v, c) => {
      const s = 0.75 + 0.2 * c.rnd(1);
      const [ru, rv] = rot(u / s, v / s, (c.rnd(2) - 0.5) * 0.8);
      const r0 = 0.42;
      const cy = -0.28;
      const w = rv < cy ? Math.sqrt(Math.max(0, r0 * r0 - (rv - cy) * (rv - cy))) : r0 * Math.pow(clamp01(1 - (rv - cy) / 0.9), 0.8);
      // The soft edge would leave a hairline where the width reaches zero: fade out just past the tip.
      return smooth(w + 0.05, w - 0.04, Math.abs(ru)) * smooth(-0.78, -0.66, rv) * smooth(cy + 0.9, cy + 0.74, rv);
    },
    light: (u, v) => 0.8 + 0.2 * smooth(0.3, -0.2, Math.hypot(u + 0.15, v + 0.4)),
  },
  ring: {
    description: "A clean ring with soft edges: shockwaves, ripples, pulses (lay it flat with VelocityPerpendicular).",
    layout: "None",
    cell: 128,
    play: "single",
    fps: [0, 0],
    fallback: "shockwave",
    alpha: (u, v) => {
      const r = Math.hypot(u, v);
      return smooth(0.88, 0.8, r) * smooth(0.58, 0.68, r) + 0.12 * smooth(0.8, 0.3, r) * smooth(0.3, 0.6, r);
    },
  },
  shard: {
    description: "Four angular shards with lit facets as random variants: ice, glass, crystal and rock debris.",
    layout: "Grid2x2",
    cell: 128,
    play: "variants",
    fps: [0.5, 1],
    fallback: "spark",
    alpha: (u, v, c) => {
      const n = 5 + Math.floor(c.rnd(1) * 3);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (c.rnd(10 + i) - 0.5) * 0.5;
        const r = 0.45 + 0.35 * c.rnd(20 + i);
        pts.push([Math.cos(a) * r * 0.55, Math.sin(a) * r]);
      }
      const [ru, rv] = rot(u, v, c.rnd(2) * Math.PI);
      return smooth(0.04, -0.02, sdPolygon(ru, rv, pts));
    },
    light: (u, v, c) => {
      const [ru, rv] = rot(u, v, c.rnd(2) * Math.PI);
      return 0.65 + 0.35 * clamp01(0.5 + 0.9 * (ru > 0 ? rv * 0.6 + ru : rv * 0.6 - ru * 0.3));
    },
  },
  leaf: {
    description: "Four leaves with a central vein as random variants: falling leaves, petals, forest ambience.",
    layout: "Grid2x2",
    cell: 128,
    play: "variants",
    fps: [0.5, 1],
    fallback: "spark",
    alpha: (u, v, c) => {
      const s = 0.8 + 0.15 * c.rnd(1);
      const [ru, rv] = rot(u / s, v / s, (c.rnd(2) - 0.5) * 1.6);
      const w = 0.4 * Math.pow(clamp01(1 - rv * rv), 0.75) * (1 + 0.18 * rv);
      const body = smooth(w + 0.04, w - 0.03, Math.abs(ru)) * smooth(-0.95, -0.85, rv) * smooth(0.95, 0.85, rv);
      const stem = smooth(0.035, 0.015, Math.abs(ru)) * smooth(-1.0, -0.92, rv) * smooth(-0.8, -0.86, rv);
      return Math.max(body, stem);
    },
    light: (u, v, c) => {
      const [ru] = rot(u, v, (c.rnd(2) - 0.5) * 1.6);
      return 0.75 + 0.25 * smooth(0.012, 0.04, Math.abs(ru));
    },
  },
  "smoke-puff": {
    description: "A billowing puff over 16 frames that swells and breaks into patches (play once over each particle's life): poofs, dust, explosions.",
    layout: "Grid4x4",
    cell: 128,
    play: "oneshot",
    fps: [24, 24],
    fallback: "smoke",
    alpha: (u, v, c) => {
      const t = c.frame / (c.frames - 1);
      const th = Math.atan2(v, u);
      const lobes = 0.82 + 0.36 * c.noise(Math.cos(th) * 1.6 + 4 + t, Math.sin(th) * 1.6 + 4, 2);
      const radius = (0.46 + 0.36 * Math.sqrt(t)) * lobes;
      const r = Math.hypot(u, v) / radius;
      const n = c.noise(u * 2.8 + 7, v * 2.8 - t * 1.5, 4);
      // The shape swells and breaks into patches; fading is left to the emitter's Transparency curve.
      const density = 1 - 0.18 * t;
      const body = clamp01((smooth(1.05, 0.25, r) * (0.55 + 0.75 * n) - 0.45 * t) * 1.7);
      return body * density * smooth(1, 0.86, Math.hypot(u, v));
    },
    light: (u, v, c) => 0.75 + 0.25 * c.noise(u * 3 + 3, v * 3 + 9, 2),
  },
  flame: {
    description: "A flickering flame tongue over 16 looping frames: fires, burning status, torches, fireballs.",
    layout: "Grid4x4",
    cell: 128,
    play: "loop",
    fps: [18, 24],
    fallback: "fire",
    upright: true,
    alpha: (u, v, c) => {
      const phase = (2 * Math.PI * c.frame) / c.frames;
      const tip = 0.86 + 0.1 * Math.sin(2 * phase);
      const h = (v + 0.92) / (tip + 0.92);
      const scroll = (c.frame / c.frames) * 4;
      const n = c.noise(u * 2.2 + 11, v * 2 - scroll, 3, 4);
      const sway = 0.08 * Math.sin(phase) * h * h;
      const du = 0.34 * (n - 0.5) * h * h + sway;
      const base = Math.pow(smooth(-0.02, 0.28, h), 0.5);
      const width = 0.5 * Math.pow(clamp01(1 - h), 0.85) * base * (0.85 + 0.3 * c.noise(u + 5, v * 1.5 - scroll, 2, 4));
      return smooth(width + 0.07, width - 0.05, Math.abs(u - du)) * smooth(0.98, 0.86, v) * smooth(1.02, 0.9, h);
    },
    light: (u, v) => 0.7 + 0.3 * smooth(0.6, -0.6, v) * smooth(0.5, 0, Math.abs(u)),
  },
  spike: {
    description: "Four sharp flame spikes with barbs as random variants, pointing up: anime power-up auras, energy flares, spiky fire.",
    layout: "Grid2x2",
    cell: 128,
    play: "variants",
    fps: [0.5, 1],
    fallback: "fire",
    upright: true,
    alpha: (u, v, c) => {
      let d = Infinity;
      for (const t of spikeShape(c).tris) d = Math.min(d, sdPolygon(u, v, t));
      // Crisp blade, a thin halo, and a soft root so overlapping spikes merge into one sheath.
      return Math.max(smooth(0.025, -0.02, d), 0.3 * smooth(0.16, 0, d)) * smooth(-0.97, -0.55, v);
    },
    light: (u, v, c) => 0.6 + 0.4 * smooth(0.1, 0, Math.abs(u - spikeShape(c).axis(v))) * smooth(0.9, 0.2, v),
  },
  swoosh: {
    description: "A slash blade for a Beam or Trail (stretched along it, tail at Attachment0, head at Attachment1): a hard bright edge, a streaked body thinning to a long tail and a pointed head, and loose speed lines. Bent beams make crescents.",
    layout: "None",
    cell: 256,
    play: "single",
    fps: [0, 0],
    fallback: "none",
    alpha: (u, v, c) => {
      const t = (u + 1) / 2;
      const th = bladeThickness(t);
      const edge = 0.82;
      const d = (edge - v) / Math.max(th, 1e-3);
      const streak = 0.5 + 0.5 * c.noise(t * 3 + 2, v * 16, 2);
      const body = Math.pow(clamp01(1 - d), 0.55) * (0.55 + 0.45 * streak);
      const rim = smooth(0.12, 0.02, d);
      const blade = Math.max(rim, body) * smooth(edge + 0.03, edge - 0.01, v) * smooth(-0.02, 0.02, d);
      // Speed lines trail off the inner side of the blade.
      const lines = 0.55 * smooth(0.62, 0.8, c.noise(t * 2 + 9, v * 40, 1)) * smooth(1.4, 1, d) * smooth(0.95, 1.05, d) * Math.min(1, th * 4);
      return Math.max(blade, lines) * smooth(1, 0.94, Math.abs(u));
    },
    light: (u, v) => {
      const th = bladeThickness((u + 1) / 2);
      return 0.65 + 0.35 * smooth(0.2, 0.02, (0.82 - v) / Math.max(th, 1e-3));
    },
  },
  ink: {
    description: "Four dark brush strokes flicked upward with ragged, dry edges as random variants, pointing up: anime ink splashes for eruptions, slashes and dark auras (use a dark colour with no LightEmission).",
    layout: "Grid2x2",
    cell: 128,
    play: "variants",
    fps: [0.5, 1],
    fallback: "spark",
    upright: true,
    alpha: (u, v, c) => {
      const { main, flick } = inkPath(c);
      const m = nearestOnPath(u, v, main);
      const f = nearestOnPath(u, v, flick);
      // Thick at the base, tapering to a sharp flick; ragged edges and dry gaps along the stroke.
      const rag = 0.7 + 0.6 * c.noise(m.s * 9 + 3, (u + v) * 4, 2);
      const wm = (0.15 * Math.pow(1 - m.s, 0.8) + 0.008) * rag;
      const wf = (0.09 * (1 - f.s) + 0.006) * rag;
      const dry = smooth(0.18, 0.32, c.noise(m.s * 14 + 7, (u - v) * 9, 2) + 0.25 * m.s);
      const stroke = Math.max(smooth(wm + 0.02, wm - 0.015, m.d) * dry, smooth(wf + 0.02, wf - 0.015, f.d));
      const dots = smooth(0.06, 0.035, Math.hypot(u - main[24]![0] * 0.8 - 0.12, v - 0.75)) + smooth(0.045, 0.025, Math.hypot(u - main[20]![0] + 0.2, v - 0.55));
      return clamp01(Math.max(stroke, dots)) * smooth(1, 0.92, Math.max(Math.abs(u), Math.abs(v)));
    },
  },
  bolt: {
    description: "Four jagged lightning arcs with a fork as random variants: electricity crawling over a body, charged auras, shocks.",
    layout: "Grid2x2",
    cell: 128,
    play: "variants",
    fps: [0.5, 1],
    fallback: "spark",
    alpha: (u, v, c) => {
      const d = Math.min(...boltPath(c).map((p) => distToPath(u, v, p)));
      return Math.max(smooth(0.035, 0.012, d), 0.45 * Math.exp(-((d / 0.08) ** 2))) * smooth(1, 0.9, Math.hypot(u, v));
    },
    light: (u, v, c) => 0.55 + 0.45 * smooth(0.03, 0.01, Math.min(...boltPath(c).map((p) => distToPath(u, v, p)))),
  },
};

export const GEN_TEXTURE_NAMES = Object.keys(GEN_TEXTURES) as GenTextureName[];

export interface TextureSheet {
  name: GenTextureName;
  layout: SheetLayout;
  frames: number;
  cell: number;
  pad: number;
  width: number;
  height: number;
  play: SheetPlay;
  fps: [number, number];
  rgba: Uint8Array;
  png: Buffer;
}

const SEED_OF: Record<GenTextureName, number> = { star: 11, dot: 13, droplet: 17, ring: 19, shard: 23, leaf: 29, "smoke-puff": 31, flame: 37, spike: 41, bolt: 43, swoosh: 47, ink: 53 };

/** Renders one sheet: 2x2 supersampled, white RGB (times the texture's light), alpha from its shape. */
export function renderTextureSheet(name: GenTextureName): TextureSheet {
  const def = GEN_TEXTURES[name];
  if (!def) throw new Error(`unknown generated texture ${String(name)} (${GEN_TEXTURE_NAMES.join(", ")})`);
  const [cols, rows] = FLIPBOOK_GRID[def.layout];
  const frames = cols * rows;
  const width = cols * def.cell;
  const height = rows * def.cell;
  const rgba = new Uint8Array(width * height * 4);
  const seed = SEED_OF[name];
  const noise = valueNoise(seed);
  const inner = def.cell - 2 * PAD;
  const half = inner / 2;
  const sub = [0.25, 0.75];
  for (let frame = 0; frame < frames; frame++) {
    const ctx: CellCtx = { frame, frames, rnd: (k) => hash2(frame, k, seed), noise };
    const ox = (frame % cols) * def.cell;
    const oy = Math.floor(frame / cols) * def.cell;
    for (let y = PAD; y < def.cell - PAD; y++) {
      for (let x = PAD; x < def.cell - PAD; x++) {
        let a = 0;
        let l = 0;
        for (const sy of sub) {
          for (const sx of sub) {
            const u = (x + sx - PAD - half) / half;
            const v = -(y + sy - PAD - half) / half;
            const al = clamp01(def.alpha(u, v, ctx));
            a += al;
            l += al * clamp01(def.light ? def.light(u, v, ctx) : 1);
          }
        }
        a /= 4;
        const a8 = Math.round(a * 255);
        if (a8 === 0) continue;
        const lum = Math.round(clamp01(l / 4 / a) * 255);
        const i = ((oy + y) * width + ox + x) * 4;
        rgba[i] = lum;
        rgba[i + 1] = lum;
        rgba[i + 2] = lum;
        rgba[i + 3] = a8;
      }
    }
  }
  return { name, layout: def.layout, frames, cell: def.cell, pad: PAD, width, height, play: def.play, fps: def.fps, rgba, png: encodePng(width, height, rgba) };
}

// ---------------------------------------------------------------------------------------------------------------
// Manifest and recording

export const TEXTURE_FORMAT = "rgblox-vfx-textures/1";

export interface TextureEntry {
  file: string;
  width: number;
  height: number;
  layout: SheetLayout;
  frames: number;
  cell: number;
  pad: number;
  play: SheetPlay;
  fps: [number, number];
  /** sha256 of the RGBA pixels and of the PNG file. */
  pixels: string;
  png: string;
  /** The uploaded image id, kept only while `recordedPixels` equals `pixels`. */
  asset?: string;
  recordedPixels?: string;
}

export interface TextureManifest {
  format: typeof TEXTURE_FORMAT;
  textures: Partial<Record<GenTextureName, TextureEntry>>;
}

const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** Renders every sheet (or the named ones) with its manifest; ids from `previous` survive only for unchanged pixels. */
export function renderTextureSet(previous?: TextureManifest, names: GenTextureName[] = GEN_TEXTURE_NAMES): { manifest: TextureManifest; files: Partial<Record<GenTextureName, Buffer>>; dropped: GenTextureName[] } {
  const manifest: TextureManifest = { format: TEXTURE_FORMAT, textures: {} };
  const files: Partial<Record<GenTextureName, Buffer>> = {};
  const dropped: GenTextureName[] = [];
  for (const name of names) {
    const sheet = renderTextureSheet(name);
    const entry: TextureEntry = { file: `${name}.png`, width: sheet.width, height: sheet.height, layout: sheet.layout, frames: sheet.frames, cell: sheet.cell, pad: sheet.pad, play: sheet.play, fps: sheet.fps, pixels: sha256(sheet.rgba), png: sha256(sheet.png) };
    const old = previous?.textures[name];
    if (old?.asset) {
      if (old.recordedPixels === entry.pixels) {
        entry.asset = old.asset;
        entry.recordedPixels = entry.pixels;
      } else dropped.push(name);
    }
    manifest.textures[name] = entry;
    files[name] = sheet.png;
  }
  return { manifest, files, dropped };
}

function assetId(id: string): string {
  const m = /^(?:rbxassetid:\/\/)?(\d{1,20})$/.exec(String(id).trim());
  if (!m || /^0+$/.test(m[1]!)) throw new Error(`not an asset id: ${JSON.stringify(id)} (expected rbxassetid://<number> of the uploaded image)`);
  return `rbxassetid://${m[1]}`;
}

/** Records the uploaded image id of one sheet. The PNG must be the one the manifest describes, so ids never go stale. */
export function recordTexture(manifest: TextureManifest, name: GenTextureName, png: Uint8Array, id: string): TextureManifest {
  const entry = manifest.textures[name];
  if (!entry) throw new Error(`the manifest has no texture ${name}; render it first`);
  const asset = assetId(id);
  if (sha256(png) !== entry.png) throw new Error(`${name}.png does not match its manifest (render again, upload the new file, then record its id)`);
  return { ...manifest, textures: { ...manifest.textures, [name]: { ...entry, asset, recordedPixels: entry.pixels } } };
}

/** A recorded sheet as compileVfx uses it. */
export interface GeneratedTexture {
  id: string;
  layout: SheetLayout;
  mode: "Loop" | "OneShot";
  fps: [number, number];
  startRandom: boolean;
  upright: boolean;
}

/** The sheets whose recorded id still matches their pixels, keyed by texture name. */
export function generatedTextures(manifest: TextureManifest | undefined): Partial<Record<GenTextureName, GeneratedTexture>> {
  const out: Partial<Record<GenTextureName, GeneratedTexture>> = {};
  for (const name of GEN_TEXTURE_NAMES) {
    const e = manifest?.textures[name];
    if (!e?.asset || e.recordedPixels !== e.pixels) continue;
    out[name] = { id: e.asset, layout: e.layout, mode: e.play === "oneshot" ? "OneShot" : "Loop", fps: e.fps, startRandom: e.play === "variants", upright: GEN_TEXTURES[name].upright === true };
  }
  return out;
}
