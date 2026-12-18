/**
 * High-fidelity mesh assets (ADR-035): indexed triangle meshes built from closed primitives or a signed-distance
 * solid, UV charts (planar charts packed with padding, or a trim sheet), tangents, OBJ and GLB writers, PBR maps
 * baked in UV space, a file validator and an offline preview. Everything is deterministic: the same input gives the
 * same bytes, so manifests can keep sha256 hashes and tests can compare files.
 *
 * Conventions: 1 unit = 1 stud, y up, an asset's front faces -Z (a CFrame's LookVector). UVs are kept in image
 * space (u right, v down from the top-left, as glTF stores them); the OBJ writer flips v. Normal maps are OpenGL
 * tangent space: red = +U, green = image up (the direction of decreasing v), blue = out of the surface; tangents carry
 * that handedness in w.
 */
import { encodePng, encodePngGray } from "./raster.ts";
import { readPng, type PngInfo } from "../../../png/png.ts";
import type { Solid } from "./sdf3.ts";

export type V3 = [number, number, number];
export type V2 = [number, number];
export type Mat3 = [V3, V3, V3];

// ---------------------------------------------------------------------------------------------------------------
// Vector helpers

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.sqrt(dot(a, a));
export const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const clamp01 = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Rotation from Euler degrees, applied X then Y then Z (rows of the matrix are the rotated basis' components). */
export function rotMat(rxDeg = 0, ryDeg = 0, rzDeg = 0): Mat3 {
  const [x, y, z] = [rxDeg, ryDeg, rzDeg].map((d) => (d * Math.PI) / 180) as V3;
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  const Rx: Mat3 = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
  const Ry: Mat3 = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
  const Rz: Mat3 = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  return matMul(Rz, matMul(Ry, Rx));
}

export function matMul(a: Mat3, b: Mat3): Mat3 {
  const r: Mat3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i]![j] = a[i]![0]! * b[0]![j]! + a[i]![1]! * b[1]![j]! + a[i]![2]! * b[2]![j]!;
  return r;
}
export const matVec = (m: Mat3, v: V3): V3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
const matT = (m: Mat3): Mat3 => [[m[0][0], m[1][0], m[2][0]], [m[0][1], m[1][1], m[2][1]], [m[0][2], m[1][2], m[2][2]]];

/** A rigid placement: rotation then translation. */
export interface Xf {
  r: Mat3;
  t: V3;
}
export const IDENT: Mat3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const xf = (t: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): Xf => ({ r: rotMat(rot[0], rot[1], rot[2]), t });
export const xfApply = (x: Xf, p: V3): V3 => add(matVec(x.r, p), x.t);
export const xfInv = (x: Xf, p: V3): V3 => matVec(matT(x.r), sub(p, x.t));
export const xfCompose = (outer: Xf, inner: Xf): Xf => ({ r: matMul(outer.r, inner.r), t: xfApply(outer, inner.t) });

// ---------------------------------------------------------------------------------------------------------------
// Deterministic noise

function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x1b873593) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const hashInt = (a: number, b = 0, c = 0, seed = 0): number => hash3(a, b, c, seed);

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise in [0, 1). With `period` > 0, lattice x and y wrap every `period` cells (tiles seamlessly). */
export function vnoise(x: number, y: number, z: number, seed = 0, period = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = fade(x - xi), fy = fade(y - yi), fz = fade(z - zi);
  const w = (v: number): number => (period > 0 ? ((v % period) + period) % period : v);
  const h = (a: number, b: number, c: number): number => hash3(w(xi + a), w(yi + b), zi + c, seed);
  const x00 = lerp(h(0, 0, 0), h(1, 0, 0), fx), x10 = lerp(h(0, 1, 0), h(1, 1, 0), fx);
  const x01 = lerp(h(0, 0, 1), h(1, 0, 1), fx), x11 = lerp(h(0, 1, 1), h(1, 1, 1), fx);
  return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz);
}

/** Fractal value noise in [0, 1). A tiling period doubles with each octave, so the sum tiles too. */
export function fbm(x: number, y: number, z: number, octaves = 4, seed = 0, period = 0): number {
  let sum = 0, amp = 0.5, norm2 = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(x * f, y * f, z * f, seed + o * 101, period > 0 ? period * f : 0);
    norm2 += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm2;
}

// ---------------------------------------------------------------------------------------------------------------
// Meshes

/** What a surface is made of, for the baker: the material name, a distance to the nearest edge, a grain direction. */
export interface Prim {
  mat: string;
  /** Distance (studs) from a point on the surface to the primitive's nearest edge; large for smooth surfaces. */
  edge: (p: V3) => number;
  /** Grain or flow direction in mesh space (wood fibres, fur). */
  grain: V3;
  /** Per-primitive random value in [0, 1) (plank colour, brick tone). */
  seed: number;
  /** Trim-sheet rows for this primitive's side faces and top/bottom faces; `upright` maps side faces with u along y. */
  rows?: { side: string; top: string; upright?: boolean };
}

export interface Mesh {
  name: string;
  pos: V3[];
  nrm: V3[];
  /** Image-space UV (v down), filled by an unwrap or trim mapping. */
  uv: V2[];
  /** Tangent xyz and handedness w (+1 or -1), filled by `computeTangents`. */
  tan: Array<[number, number, number, number]>;
  tris: Array<[number, number, number]>;
  triPrim: number[];
  prims: Prim[];
}

export function newMesh(name: string): Mesh {
  return { name, pos: [], nrm: [], uv: [], tan: [], tris: [], triPrim: [], prims: [] };
}

function addPrim(m: Mesh, p: Omit<Prim, "seed"> & { seed?: number }): number {
  m.prims.push({ seed: p.seed ?? hash3(m.prims.length, 7, 3, m.name.length), ...p } as Prim);
  return m.prims.length - 1;
}
const vert = (m: Mesh, p: V3, n: V3): number => {
  m.pos.push(p);
  m.nrm.push(n);
  return m.pos.length - 1;
};
const tri = (m: Mesh, a: number, b: number, c: number, prim: number): void => {
  m.tris.push([a, b, c]);
  m.triPrim.push(prim);
};

/** A flat polygon (convex, counter-clockwise seen from its outside) as a triangle fan with its own vertices. */
function flatPoly(m: Mesh, pts: V3[], prim: number): void {
  const n = norm(cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!)));
  const ids = pts.map((p) => vert(m, p, n));
  for (let i = 1; i + 1 < ids.length; i++) tri(m, ids[0]!, ids[i]!, ids[i + 1]!, prim);
}

/** Second smallest of three values (the distance to the nearest box edge for a point on a face). */
const mid3 = (a: number, b: number, c: number): number => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

/**
 * A closed box with chamfered edges: 6 faces, 12 chamfers and 8 corner triangles (44 triangles), flat shaded so the
 * chamfers catch light the way a bevelled game asset does. `half` is the half size, `bevel` the chamfer width.
 */
export function chamferBox(m: Mesh, at: Xf, half: V3, bevel: number, mat: string, opts: { grain?: V3; seed?: number; rows?: Prim["rows"] } = {}): void {
  const b = Math.max(0, Math.min(bevel, half[0] * 0.45, half[1] * 0.45, half[2] * 0.45));
  const [hx, hy, hz] = half;
  const prim = addPrim(m, {
    mat,
    edge: (p) => {
      const l = xfInv(at, p);
      return mid3(hx - Math.abs(l[0]), hy - Math.abs(l[1]), hz - Math.abs(l[2]));
    },
    grain: norm(matVec(at.r, opts.grain ?? [1, 0, 0])),
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    ...(opts.rows ? { rows: opts.rows } : {}),
  });
  // Corner vertex of corner (sx, sy, sz) lying on the face of axis a.
  const cv = (sx: number, sy: number, sz: number, a: number): V3 => {
    const p: V3 = [sx * (hx - b), sy * (hy - b), sz * (hz - b)];
    p[a] = [sx, sy, sz][a]! * half[a]!;
    return xfApply(at, p);
  };
  const S = [-1, 1];
  // Main faces.
  for (let a = 0; a < 3; a++) {
    for (const s of S) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const corner = (su: number, sv: number): V3 => {
        const sg = [0, 0, 0];
        sg[a] = s; sg[u] = su; sg[v] = sv;
        return cv(sg[0]!, sg[1]!, sg[2]!, a);
      };
      const quad = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      flatPoly(m, s > 0 ? quad : quad.reverse(), prim);
    }
  }
  if (b <= 0) return;
  // Edge chamfers: the edge along axis e between faces of axes u and v.
  for (let e = 0; e < 3; e++) {
    const u = (e + 1) % 3, v = (e + 2) % 3;
    for (const su of S) {
      for (const sv of S) {
        const at4 = (se: number, onAxis: number): V3 => {
          const sg = [0, 0, 0];
          sg[e] = se; sg[u] = su; sg[v] = sv;
          return cv(sg[0]!, sg[1]!, sg[2]!, onAxis);
        };
        const quad = [at4(-1, u), at4(1, u), at4(1, v), at4(-1, v)];
        // Orientation: outward normal points along (su * U + sv * V).
        const n = cross(sub(quad[1]!, quad[0]!), sub(quad[2]!, quad[0]!));
        const out = matVec(at.r, (() => { const o: V3 = [0, 0, 0]; o[u] = su; o[v] = sv; return o; })());
        flatPoly(m, dot(n, out) > 0 ? quad : quad.reverse(), prim);
      }
    }
  }
  // Corner triangles.
  for (const sx of S) for (const sy of S) for (const sz of S) {
    const t3 = [cv(sx, sy, sz, 0), cv(sx, sy, sz, 1), cv(sx, sy, sz, 2)];
    const n = cross(sub(t3[1]!, t3[0]!), sub(t3[2]!, t3[0]!));
    const out = matVec(at.r, [sx, sy, sz]);
    flatPoly(m, dot(n, out) > 0 ? t3 : t3.reverse(), prim);
  }
}

/** A closed cylinder along local y (half height h), smooth sides, flat caps. */
export function cylinderMesh(m: Mesh, at: Xf, r: number, h: number, segs: number, mat: string, opts: { grain?: V3; seed?: number; rows?: Prim["rows"]; smooth?: boolean } = {}): void {
  const prim = addPrim(m, {
    mat,
    edge: (p) => {
      const l = xfInv(at, p);
      return Math.max(h - Math.abs(l[1]), r - Math.hypot(l[0], l[2]));
    },
    grain: norm(matVec(at.r, opts.grain ?? [0, 1, 0])),
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    ...(opts.rows ? { rows: opts.rows } : {}),
  });
  const ring = (y: number): V3[] => Array.from({ length: segs }, (_, i) => {
    const a = (i / segs) * Math.PI * 2;
    return [Math.cos(a) * r, y, -Math.sin(a) * r] as V3;
  });
  const bot = ring(-h), top = ring(h);
  if (opts.smooth !== false) {
    const ib = bot.map((p) => vert(m, xfApply(at, p), norm(matVec(at.r, [p[0], 0, p[2]]))));
    const it = top.map((p) => vert(m, xfApply(at, p), norm(matVec(at.r, [p[0], 0, p[2]]))));
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      tri(m, ib[i]!, ib[j]!, it[j]!, prim);
      tri(m, ib[i]!, it[j]!, it[i]!, prim);
    }
  } else {
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      flatPoly(m, [bot[i]!, bot[j]!, top[j]!, top[i]!].map((p) => xfApply(at, p)), prim);
    }
  }
  flatPoly(m, top.map((p) => xfApply(at, p)), prim);
  flatPoly(m, [...bot].reverse().map((p) => xfApply(at, p)), prim);
}

/** A closed dome (rivet head, knob): a squashed hemisphere of radius r and height h on a flat base, base at y = 0. */
export function domeMesh(m: Mesh, at: Xf, r: number, h: number, segs: number, rings: number, mat: string, opts: { seed?: number } = {}): void {
  const prim = addPrim(m, { mat, edge: (p) => Math.max(0, h - xfInv(at, p)[1]) * 0.4 + 0.004, grain: [0, 1, 0], ...(opts.seed !== undefined ? { seed: opts.seed } : {}) });
  const rowsIdx: number[][] = [];
  for (let k = 0; k <= rings; k++) {
    const phi = (k / rings) * (Math.PI / 2);
    const rr = Math.cos(phi) * r, y = Math.sin(phi) * h;
    const row: number[] = [];
    if (k === rings) {
      row.push(vert(m, xfApply(at, [0, h, 0]), norm(matVec(at.r, [0, 1, 0]))));
    } else {
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const p: V3 = [Math.cos(a) * rr, y, -Math.sin(a) * rr];
        const n = norm([p[0] / (r * r), p[1] / (h * h), p[2] / (r * r)]);
        row.push(vert(m, xfApply(at, p), norm(matVec(at.r, n))));
      }
    }
    rowsIdx.push(row);
  }
  for (let k = 0; k < rings; k++) {
    const a = rowsIdx[k]!, b = rowsIdx[k + 1]!;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      if (b.length === 1) tri(m, a[i]!, a[j]!, b[0]!, prim);
      else {
        tri(m, a[i]!, a[j]!, b[j]!, prim);
        tri(m, a[i]!, b[j]!, b[i]!, prim);
      }
    }
  }
  const base = Array.from({ length: segs }, (_, i) => {
    const a = (i / segs) * Math.PI * 2;
    return xfApply(at, [Math.cos(a) * r, 0, -Math.sin(a) * r]);
  });
  flatPoly(m, base.reverse(), prim);
}

/**
 * A closed torus around local y (ring radius R, tube radius r): handles, rings. With `profile` (points as [radial,
 * axial] offsets, counter-clockwise with radial to the right and axial up) the cross-section is that polygon instead,
 * flat across each of its sides: a machined band. `r` and `sides` are then unused.
 */
export function torusMesh(m: Mesh, at: Xf, R: number, r: number, segs: number, sides: number, mat: string, opts: { seed?: number; profile?: V2[] } = {}): void {
  const P = opts.profile;
  // A band's edge distance is the real one, along its side to the nearer corner (so trims and wear land on its edges).
  const bandEdge = (p: V3): number => {
    const q = xfInv(at, p);
    const pr: V2 = [Math.hypot(q[0], q[2]) - R, q[1]];
    let best = Infinity, edge = 0;
    P!.forEach((a, j) => {
      const b = P![(j + 1) % P!.length]!;
      const d: V2 = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((pr[0] - a[0]) * d[0] + (pr[1] - a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1])));
      const off = Math.hypot(a[0] + d[0] * t - pr[0], a[1] + d[1] * t - pr[1]);
      if (off < best) [best, edge] = [off, Math.min(t, 1 - t) * Math.hypot(d[0], d[1])];
    });
    return edge;
  };
  const prim = addPrim(m, { mat, edge: P ? bandEdge : () => 0.05, grain: norm(matVec(at.r, [1, 0, 0])), ...(opts.seed !== undefined ? { seed: opts.seed } : {}) });
  if (P) {
    // Per segment and profile side, two vertices with that side's normal (flat across the band, smooth round it).
    const rows = Array.from({ length: segs }, (_, i) => {
      const a = (i / segs) * Math.PI * 2;
      const c: V3 = [Math.cos(a), 0, -Math.sin(a)];
      return P.map((p0, j) => {
        const p1 = P[(j + 1) % P.length]!;
        const [er, ey] = [p1[1] - p0[1], p0[0] - p1[0]];
        const l = Math.hypot(er, ey);
        const n: V3 = [(c[0] * er) / l, ey / l, (c[2] * er) / l];
        const at2 = (p: V2): number => vert(m, xfApply(at, [c[0] * (R + p[0]), p[1], c[2] * (R + p[0])]), norm(matVec(at.r, n)));
        return [at2(p0), at2(p1)] as const;
      });
    });
    for (let i = 0; i < segs; i++) {
      const i2 = (i + 1) % segs;
      P.forEach((_, j) => {
        const [a0, b0] = rows[i]![j]!, [a1, b1] = rows[i2]![j]!;
        tri(m, a0, a1, b1, prim);
        tri(m, a0, b1, b0, prim);
      });
    }
    return;
  }
  const ids: number[][] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const c: V3 = [Math.cos(a), 0, -Math.sin(a)];
    const row: number[] = [];
    for (let j = 0; j < sides; j++) {
      const b = (j / sides) * Math.PI * 2;
      const n: V3 = [c[0] * Math.cos(b), Math.sin(b), c[2] * Math.cos(b)];
      row.push(vert(m, xfApply(at, add(mul(c, R), mul(n, r))), norm(matVec(at.r, n))));
    }
    ids.push(row);
  }
  for (let i = 0; i < segs; i++) {
    const i2 = (i + 1) % segs;
    for (let j = 0; j < sides; j++) {
      const j2 = (j + 1) % sides;
      tri(m, ids[i]![j]!, ids[i2]![j]!, ids[i2]![j2]!, prim);
      tri(m, ids[i]![j]!, ids[i2]![j2]!, ids[i]![j2]!, prim);
    }
  }
}

/** Ear-clipping triangulation of a simple polygon (counter-clockwise); returns index triples. */
export function earClip(poly: V2[]): Array<[number, number, number]> {
  const idx = poly.map((_, i) => i);
  const out: Array<[number, number, number]> = [];
  const area2 = (a: V2, b: V2, c: V2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p: V2, a: V2, b: V2, c: V2): boolean => area2(a, b, p) > 1e-12 && area2(b, c, p) > 1e-12 && area2(c, a, p) > 1e-12;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10_000) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k + idx.length - 1) % idx.length]!, i1 = idx[k]!, i2 = idx[(k + 1) % idx.length]!;
      const a = poly[i0]!, b = poly[i1]!, c = poly[i2]!;
      if (area2(a, b, c) <= 1e-12) continue;
      if (idx.some((j) => j !== i0 && j !== i1 && j !== i2 && inside(poly[j]!, a, b, c))) continue;
      out.push([i0, i1, i2]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push([idx[0]!, idx[1]!, idx[2]!]);
  return out;
}

/**
 * A closed prism: a simple polygon (counter-clockwise in local xy) pushed out along local z from -hz to +hz. Caps
 * are ear-clipped, sides flat. Arch spandrels, stair profiles, lid end caps.
 */
export function prismMesh(m: Mesh, at: Xf, poly: V2[], hz: number, mat: string, opts: { grain?: V3; seed?: number; rows?: Prim["rows"] } = {}): void {
  const segDist = (x: number, y: number): number => {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = clamp01(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
      best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    }
    return best;
  };
  const prim = addPrim(m, {
    mat,
    edge: (p) => {
      const l = xfInv(at, p);
      return Math.max(segDist(l[0], l[1]), hz - Math.abs(l[2]));
    },
    grain: norm(matVec(at.r, opts.grain ?? [1, 0, 0])),
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    ...(opts.rows ? { rows: opts.rows } : {}),
  });
  const tris = earClip(poly);
  const front = poly.map((p) => xfApply(at, [p[0], p[1], hz]));
  const back = poly.map((p) => xfApply(at, [p[0], p[1], -hz]));
  const nf = norm(matVec(at.r, [0, 0, 1])), nb = mul(nf, -1);
  const fi = front.map((p) => vert(m, p, nf));
  const bi = back.map((p) => vert(m, p, nb));
  for (const [a, b, c] of tris) {
    tri(m, fi[a]!, fi[b]!, fi[c]!, prim);
    tri(m, bi[a]!, bi[c]!, bi[b]!, prim);
  }
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    flatPoly(m, [back[i]!, back[j]!, front[j]!, front[i]!], prim);
  }
}

/**
 * A bevelled slab in local xy (a blade): flat faces on the `inner` outline at z = ±hz, a sloped bevel from there out
 * to the `outer` outline at z = ±edgeHz, and a thin rim round `outer`. Both outlines are counter-clockwise with
 * matching vertices. The faces take `mat`, the bevel and rim `bevelMat` (a honed edge), so the section tapers to a
 * thin edge instead of stepping in slabs.
 */
export function bevelSlab(m: Mesh, at: Xf, outer: V2[], inner: V2[], hz: number, edgeHz: number, mat: string, bevelMat: string, opts: { seed?: number } = {}): void {
  const n = outer.length;
  if (inner.length !== n) throw new Error("bevelSlab: outlines differ in length");
  const segDist = (poly: V2[], x: number, y: number): number => {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = clamp01(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
      best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    }
    return best;
  };
  // Distance to the nearer ridge: the face's border for the faces, either ridge of the bevel for the bevel.
  const edge = (p: V3): number => {
    const l = xfInv(at, p);
    return Math.min(segDist(inner, l[0], l[1]), segDist(outer, l[0], l[1]));
  };
  const grain = norm(matVec(at.r, [0, 1, 0]));
  const seed = opts.seed !== undefined ? { seed: opts.seed } : {};
  const face = addPrim(m, { mat, edge, grain, ...seed });
  const bevel = addPrim(m, { mat: bevelMat, edge, grain, ...seed });
  const P = (p: V2, z: number): V3 => xfApply(at, [p[0], p[1], z]);
  const nf = norm(matVec(at.r, [0, 0, 1])), nb = mul(nf, -1);
  const fi = inner.map((p) => vert(m, P(p, hz), nf));
  const bi = inner.map((p) => vert(m, P(p, -hz), nb));
  for (const [a, b, c] of earClip(inner)) {
    tri(m, fi[a]!, fi[b]!, fi[c]!, face);
    tri(m, bi[a]!, bi[c]!, bi[b]!, face);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Each bevel quad as two flat triangles: the outlines need not be parallel, so a quad need not be planar.
    for (const s of [1, -1]) {
      const oi = P(outer[i]!, s * edgeHz), oj = P(outer[j]!, s * edgeHz), ii = P(inner[i]!, s * hz), ij = P(inner[j]!, s * hz);
      if (s > 0) {
        flatPoly(m, [oi, oj, ij], bevel);
        flatPoly(m, [oi, ij, ii], bevel);
      } else {
        flatPoly(m, [oj, oi, ii], bevel);
        flatPoly(m, [oj, ii, ij], bevel);
      }
    }
    flatPoly(m, [P(outer[i]!, -edgeHz), P(outer[j]!, -edgeHz), P(outer[j]!, edgeHz), P(outer[i]!, edgeHz)], bevel);
  }
}

/**
 * A tapered round tube along a spine (a talon, a horn): a ring of `sides` vertices at each spine point with radius
 * `radii[i]`, stretched `[across, along]` in the frame whose `across` axis lies along `side` (a hint, kept
 * perpendicular to the spine), smooth round it. A radius of 0 at the end closes it to a point; the start is capped.
 * A radius may be an `[across, along]` pair, so a loft (a torso, a muzzle) changes its cross-section along the spine.
 */
export function tubeMesh(m: Mesh, spine: V3[], radii: Array<number | [number, number]>, sides: number, side: V3, mat: string, opts: { seed?: number; stretch?: [number, number] } = {}): void {
  const [sa, sb] = opts.stretch ?? [1, 1];
  const prim = addPrim(m, { mat, edge: () => 0.05, grain: norm(sub(spine[spine.length - 1]!, spine[0]!)), ...(opts.seed !== undefined ? { seed: opts.seed } : {}) });
  const rings: number[][] = [];
  spine.forEach((p, i) => {
    const T = norm(sub(spine[Math.min(i + 1, spine.length - 1)]!, spine[Math.max(i - 1, 0)]!));
    const A = norm(sub(side, mul(T, dot(side, T))));
    const B = cross(T, A);
    const r = radii[i]!;
    if (r === 0) {
      rings.push([vert(m, p, T)]);
      return;
    }
    rings.push(Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // An ellipse's normal: the radial direction scaled by the inverse stretch.
      const ra = (typeof r === "number" ? r : r[0]) * sa, rb = (typeof r === "number" ? r : r[1]) * sb;
      return vert(m, add(p, add(mul(A, c * ra), mul(B, s * rb))), norm(add(mul(A, c / ra), mul(B, s / rb))));
    }));
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = rings[i]!, b = rings[i + 1]!;
    for (let k = 0; k < sides; k++) {
      const k2 = (k + 1) % sides;
      if (b.length === 1) tri(m, a[k]!, a[k2]!, b[0]!, prim);
      else {
        tri(m, a[k]!, a[k2]!, b[k2]!, prim);
        tri(m, a[k]!, b[k2]!, b[k]!, prim);
      }
    }
  }
  const cap = rings[0]!.map((id) => m.pos[id]!);
  flatPoly(m, [...cap].reverse(), prim);
}

/**
 * Surface nets over a signed-distance solid: one vertex per grid cell the surface crosses (the mean of its edge
 * crossings, then pulled onto the surface), one quad per crossed grid edge. Watertight for a closed solid; normals
 * from the distance gradient; each triangle takes the material of the solid at its centre.
 */
export function sdfMesh(m: Mesh, s: Solid, cell: number, matOf: (id: number) => string, opts: { grainOf?: (p: V3) => V3 } = {}): void {
  const pad = 2 * cell;
  const lo: V3 = [s.lo[0] - pad, s.lo[1] - pad, s.lo[2] - pad];
  const nx = Math.ceil((s.hi[0] + pad - lo[0]) / cell), ny = Math.ceil((s.hi[1] + pad - lo[1]) / cell), nz = Math.ceil((s.hi[2] + pad - lo[2]) / cell);
  const gi = (i: number, j: number, k: number): number => (k * (ny + 1) + j) * (nx + 1) + i;
  const d = new Float64Array((nx + 1) * (ny + 1) * (nz + 1));
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) d[gi(i, j, k)] = s.d(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const grad = (p: V3): V3 => {
    const e = cell * 0.25;
    return norm([s.d(p[0] + e, p[1], p[2]) - s.d(p[0] - e, p[1], p[2]), s.d(p[0], p[1] + e, p[2]) - s.d(p[0], p[1] - e, p[2]), s.d(p[0], p[1], p[2] + e) - s.d(p[0], p[1], p[2] - e)]);
  };
  const ci = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const corners: V3[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges: Array<[number, number]> = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const base = m.pos.length;
  const cellPos: V3[] = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = corners.map((c) => d[gi(i + c[0], j + c[1], k + c[2])]!);
    let neg = 0;
    for (const x of v) if (x < 0) neg++;
    if (neg === 0 || neg === 8) continue;
    let sum: V3 = [0, 0, 0], cnt = 0;
    for (const [a, b] of edges) {
      const va = v[a]!, vb = v[b]!;
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      const ca = corners[a]!, cb = corners[b]!;
      sum = add(sum, [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]);
      cnt++;
    }
    let p: V3 = [lo[0] + (i + sum[0] / cnt) * cell, lo[1] + (j + sum[1] / cnt) * cell, lo[2] + (k + sum[2] / cnt) * cell];
    for (let it = 0; it < 2; it++) {
      const g = grad(p);
      const dist = s.d(p[0], p[1], p[2]);
      const step = Math.max(-cell * 0.5, Math.min(cell * 0.5, dist));
      p = sub(p, mul(g, step));
    }
    cellVert[ci(i, j, k)] = base + cellPos.length;
    cellPos.push(p);
  }
  for (const p of cellPos) vert(m, p, grad(p));
  const primOf = new Map<string, number>();
  const primFor = (p: V3): number => {
    const name = matOf(s.m(p[0], p[1], p[2]));
    let id = primOf.get(name);
    if (id === undefined) {
      id = addPrim(m, { mat: name, edge: () => 1, grain: [0, 0, 1], seed: primOf.size / 7 });
      primOf.set(name, id);
    }
    return id;
  };
  const quad = (a: number, b: number, c: number, dd: number): void => {
    if (a < 0 || b < 0 || c < 0 || dd < 0) return;
    const pa = m.pos[a]!, pb = m.pos[b]!, pc = m.pos[c]!, pd = m.pos[dd]!;
    const split = len(sub(pa, pc)) <= len(sub(pb, pd));
    const t1: [number, number, number] = split ? [a, b, c] : [a, b, dd];
    const t2: [number, number, number] = split ? [a, c, dd] : [b, c, dd];
    for (const t of [t1, t2]) {
      const p0 = m.pos[t[0]]!, p1 = m.pos[t[1]]!, p2 = m.pos[t[2]]!;
      if (len(cross(sub(p1, p0), sub(p2, p0))) < 1e-10) continue;
      tri(m, t[0], t[1], t[2], primFor(mul(add(add(p0, p1), p2), 1 / 3)));
    }
  };
  const t0 = m.tris.length;
  const cv = (i: number, j: number, k: number): number => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : cellVert[ci(i, j, k)]!);
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const d0 = d[gi(i, j, k)]!;
    if (i < nx) {
      const d1 = d[gi(i + 1, j, k)]!;
      if (d0 < 0 !== d1 < 0) {
        const q = [cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k)] as const;
        if (d0 < 0) quad(q[0], q[1], q[2], q[3]); else quad(q[3], q[2], q[1], q[0]);
      }
    }
    if (j < ny) {
      const d1 = d[gi(i, j + 1, k)]!;
      if (d0 < 0 !== d1 < 0) {
        const q = [cv(i - 1, j, k - 1), cv(i - 1, j, k), cv(i, j, k), cv(i, j, k - 1)] as const;
        if (d0 < 0) quad(q[0], q[1], q[2], q[3]); else quad(q[3], q[2], q[1], q[0]);
      }
    }
    if (k < nz) {
      const d1 = d[gi(i, j, k + 1)]!;
      if (d0 < 0 !== d1 < 0) {
        const q = [cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k)] as const;
        if (d0 < 0) quad(q[0], q[1], q[2], q[3]); else quad(q[3], q[2], q[1], q[0]);
      }
    }
  }
  // Pinches: where two sheets of the surface pass through one cell (a thin crease, a lock of fur against the body),
  // surface nets can give an edge four triangles. Collapse each such edge to its midpoint and drop the triangles that
  // become degenerate; a few passes leave every edge with exactly two.
  for (let pass = 0; pass < 6; pass++) {
    const uses = new Map<string, number>();
    for (let ti = t0; ti < m.tris.length; ti++) {
      const t = m.tris[ti]!;
      for (let e = 0; e < 3; e++) {
        const a = t[e]!, b = t[(e + 1) % 3]!;
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        uses.set(key, (uses.get(key) ?? 0) + 1);
      }
    }
    const into = new Map<number, number>();
    for (const [key, c] of uses) {
      if (c <= 2) continue;
      const [a, b] = key.split("_").map(Number) as [number, number];
      if (into.has(a) || into.has(b) || [...into.values()].includes(b)) continue;
      const mid = mul(add(m.pos[a]!, m.pos[b]!), 0.5);
      m.pos[a] = mid;
      m.nrm[a] = grad(mid);
      into.set(b, a);
    }
    if (into.size === 0) break;
    const tris: Array<[number, number, number]> = [], prims: number[] = [];
    for (let ti = t0; ti < m.tris.length; ti++) {
      const t = m.tris[ti]!.map((v) => into.get(v) ?? v) as [number, number, number];
      if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue;
      tris.push(t);
      prims.push(m.triPrim[ti]!);
    }
    m.tris.length = t0;
    m.triPrim.length = t0;
    m.tris.push(...tris);
    m.triPrim.push(...prims);
  }
  // Folds: a triangle facing against the distance gradient is a small fold in the surface (a lock of fur
  // overhanging a crease). Relax its corners toward their neighbours' mean until it faces out again.
  for (let pass = 0; pass < 8; pass++) {
    const bad = new Set<number>();
    for (let ti = t0; ti < m.tris.length; ti++) {
      const [a, b, c] = m.tris[ti]!;
      const fn = cross(sub(m.pos[b]!, m.pos[a]!), sub(m.pos[c]!, m.pos[a]!));
      if (dot(fn, add(add(m.nrm[a]!, m.nrm[b]!), m.nrm[c]!)) <= 0) for (const v of [a, b, c]) bad.add(v);
    }
    if (bad.size === 0) break;
    const sum = new Map<number, V3>(), cnt = new Map<number, number>();
    for (let ti = t0; ti < m.tris.length; ti++) {
      const t = m.tris[ti]!;
      for (let e = 0; e < 3; e++) {
        const v = t[e]!;
        if (!bad.has(v)) continue;
        for (const w of [t[(e + 1) % 3]!, t[(e + 2) % 3]!]) {
          sum.set(v, add(sum.get(v) ?? [0, 0, 0], m.pos[w]!));
          cnt.set(v, (cnt.get(v) ?? 0) + 1);
        }
      }
    }
    for (const v of bad) {
      const p = mul(sum.get(v)!, 1 / cnt.get(v)!);
      m.pos[v] = p;
      m.nrm[v] = grad(p);
    }
  }
  if (opts.grainOf) {
    for (const p of m.prims) p.grain = [0, 0, 1];
  }
}

/** Moves a mesh (positions and normals) by a placement. */
/**
 * Flat shading: every triangle gets its own three vertices with the face normal, so a low-poly model shows crisp
 * facets instead of smoothed blobs. Run it before the unwrap (which keeps per-vertex normals).
 */
export function flatShade(m: Mesh): void {
  const pos: V3[] = [], nrm: V3[] = [];
  m.tris = m.tris.map((t) => {
    const n = faceNormal(m, t);
    const base = pos.length;
    for (const vi of t) {
      pos.push(m.pos[vi]!);
      nrm.push(n);
    }
    return [base, base + 1, base + 2];
  });
  m.pos = pos;
  m.nrm = nrm;
  m.uv = [];
  m.tan = [];
}

export function transformMesh(m: Mesh, at: Xf): void {
  m.pos = m.pos.map((p) => xfApply(at, p));
  m.nrm = m.nrm.map((n) => norm(matVec(at.r, n)));
}

export function meshBounds(m: Mesh): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of m.pos) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k]!, p[k]!);
    max[k] = Math.max(max[k]!, p[k]!);
  }
  return { min, max };
}

// ---------------------------------------------------------------------------------------------------------------
// UV charts

const AXES: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** For a face normal N, a right-handed image basis: U across, Vup "up" in the image, U x Vup = N. */
export function faceBasis(n: V3, upright = false): { U: V3; Vup: V3 } {
  if (!upright && Math.abs(n[1]) >= 0.7) {
    const Vup: V3 = n[1] > 0 ? [0, 0, -1] : [0, 0, 1];
    return { U: norm(cross(Vup, n)), Vup };
  }
  if (upright) {
    const U: V3 = [0, 1, 0];
    return { U, Vup: norm(cross(n, U)) };
  }
  const Vup = norm(sub([0, 1, 0], mul(n, n[1])));
  return { U: norm(cross(Vup, n)), Vup };
}

const posKey = (p: V3): string => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;

/** Triangle adjacency through shared edges of welded positions. */
function triAdjacency(m: Mesh): { weld: Int32Array; adj: number[][] } {
  const ids = new Map<string, number>();
  const weld = new Int32Array(m.pos.length);
  m.pos.forEach((p, i) => {
    const k = posKey(p);
    let w = ids.get(k);
    if (w === undefined) {
      w = ids.size;
      ids.set(k, w);
    }
    weld[i] = w;
  });
  const edgeTris = new Map<string, number[]>();
  m.tris.forEach((t, ti) => {
    for (let e = 0; e < 3; e++) {
      const a = weld[t[e]!]!, b = weld[t[(e + 1) % 3]!]!;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      const l = edgeTris.get(k);
      if (l) l.push(ti); else edgeTris.set(k, [ti]);
    }
  });
  const adj: number[][] = m.tris.map(() => []);
  for (const l of edgeTris.values()) if (l.length === 2) {
    adj[l[0]!]!.push(l[1]!);
    adj[l[1]!]!.push(l[0]!);
  }
  return { weld, adj };
}

const faceNormal = (m: Mesh, t: [number, number, number]): V3 => norm(cross(sub(m.pos[t[1]]!, m.pos[t[0]]!), sub(m.pos[t[2]]!, m.pos[t[0]]!)));

interface Chart {
  mesh: Mesh;
  tris: number[];
  axis: number;
  /** Projected 2D coordinates (studs) of each (triangle, corner). */
  coords: Map<number, [V2, V2, V2]>;
  min: V2;
  max: V2;
  x?: number;
  y?: number;
}

/** Splits every vertex so each (vertex, chart) pair has its own copy, then writes `uvOf(tri, corner)` into it. */
function rebuildWithUv(m: Mesh, chartOf: Int32Array, uvOf: (ti: number, c: number) => V2): void {
  const pos: V3[] = [], nrm: V3[] = [], uv: V2[] = [];
  const key = new Map<string, number>();
  const tris: Array<[number, number, number]> = [];
  m.tris.forEach((t, ti) => {
    const nt = t.map((vi, c) => {
      const k = `${vi}:${chartOf[ti]}`;
      let id = key.get(k);
      if (id === undefined) {
        id = pos.length;
        key.set(k, id);
        pos.push(m.pos[vi]!);
        nrm.push(m.nrm[vi]!);
        uv.push(uvOf(ti, c));
      }
      return id;
    }) as [number, number, number];
    tris.push(nt);
  });
  m.pos = pos;
  m.nrm = nrm;
  m.uv = uv;
  m.tris = tris;
  m.tan = [];
}

/**
 * Planar charts for one or more meshes sharing one texture: triangles grouped by the axis their normal faces most
 * (speckles smoothed with their neighbours), split into connected pieces, projected onto that axis' plane at
 * `density` px/stud, and shelf-packed into a `size` square with `padding` px around each chart. When the charts do
 * not fit, the density shrinks in 3 % steps. Returns the density used.
 */
export function unwrapAtlas(meshes: Mesh[], opts: { size: number; density: number; padding: number }): number {
  const charts: Chart[] = [];
  const chartIds: Int32Array[] = [];
  for (const m of meshes) {
    const { adj } = triAdjacency(m);
    const normals = m.tris.map((t) => faceNormal(m, t));
    const bucket = new Int32Array(m.tris.length);
    normals.forEach((n, i) => {
      let best = -Infinity, b = 0;
      AXES.forEach((a, k) => {
        const d2 = dot(n, a) - k * 1e-6;
        if (d2 > best) { best = d2; b = k; }
      });
      bucket[i] = b;
    });
    for (let pass = 0; pass < 3; pass++) {
      const next = Int32Array.from(bucket);
      for (let i = 0; i < m.tris.length; i++) {
        const counts = new Map<number, number>();
        for (const j of adj[i]!) counts.set(bucket[j]!, (counts.get(bucket[j]!) ?? 0) + 1);
        for (const [b, c] of counts) {
          if (b !== bucket[i] && c >= 2 && dot(normals[i]!, AXES[b]!) > 0.35) next[i] = b;
        }
      }
      bucket.set(next);
    }
    const chartOf = new Int32Array(m.tris.length).fill(-1);
    for (let i = 0; i < m.tris.length; i++) {
      if (chartOf[i]! >= 0) continue;
      const c: Chart = { mesh: m, tris: [], axis: bucket[i]!, coords: new Map(), min: [Infinity, Infinity], max: [-Infinity, -Infinity] };
      const id = charts.length;
      charts.push(c);
      const stack = [i];
      chartOf[i] = id;
      while (stack.length) {
        const t = stack.pop()!;
        c.tris.push(t);
        for (const j of adj[t]!) if (chartOf[j]! < 0 && bucket[j] === c.axis) {
          chartOf[j] = id;
          stack.push(j);
        }
      }
      c.tris.sort((a, b) => a - b);
      const { U, Vup } = faceBasis(AXES[c.axis]!);
      for (const t of c.tris) {
        const co = m.tris[t]!.map((vi) => [dot(m.pos[vi]!, U), dot(m.pos[vi]!, Vup)] as V2) as [V2, V2, V2];
        c.coords.set(t, co);
        for (const p of co) {
          c.min = [Math.min(c.min[0], p[0]), Math.min(c.min[1], p[1])];
          c.max = [Math.max(c.max[0], p[0]), Math.max(c.max[1], p[1])];
        }
      }
    }
    chartIds.push(chartOf);
  }
  // Measured density is the area-weighted mean over triangles, which projection lowers slightly; aim for it.
  let worldArea = 0, projArea = 0;
  for (const c of charts) for (const t of c.tris) {
    const tr = c.mesh.tris[t]!;
    worldArea += len(cross(sub(c.mesh.pos[tr[1]]!, c.mesh.pos[tr[0]]!), sub(c.mesh.pos[tr[2]]!, c.mesh.pos[tr[0]]!))) / 2;
    const [a, b, cc] = c.coords.get(t)!;
    projArea += Math.abs((b[0] - a[0]) * (cc[1] - a[1]) - (b[1] - a[1]) * (cc[0] - a[0])) / 2;
  }
  const projK = worldArea > 0 ? Math.sqrt(projArea / worldArea) : 1;
  let scale = opts.density / projK;
  const order = charts.map((_, i) => i).sort((a, b) => {
    const ha = charts[a]!.max[1] - charts[a]!.min[1], hb = charts[b]!.max[1] - charts[b]!.min[1];
    return hb - ha || (charts[b]!.max[0] - charts[b]!.min[0]) - (charts[a]!.max[0] - charts[a]!.min[0]) || a - b;
  });
  for (let attempt = 0; attempt < 80; attempt++) {
    let x = 0, y = 0, rowH = 0, ok = true;
    for (const i of order) {
      const c = charts[i]!;
      const w = Math.ceil((c.max[0] - c.min[0]) * scale) + 2 * opts.padding;
      const h = Math.ceil((c.max[1] - c.min[1]) * scale) + 2 * opts.padding;
      if (x + w > opts.size) { x = 0; y += rowH; rowH = 0; }
      if (w > opts.size || y + h > opts.size) { ok = false; break; }
      c.x = x + opts.padding;
      c.y = y + opts.padding;
      x += w;
      rowH = Math.max(rowH, h);
    }
    if (ok) break;
    scale *= 0.97;
  }
  meshes.forEach((m, mi) => {
    const chartOf = chartIds[mi]!;
    rebuildWithUv(m, chartOf, (ti, corner) => {
      const c = charts[chartOf[ti]!]!;
      const p = c.coords.get(ti)![corner]!;
      return [(c.x! + (p[0] - c.min[0]) * scale) / opts.size, (c.y! + (c.max[1] - p[1]) * scale) / opts.size];
    });
  });
  return scale * projK;
}

/** One row of a trim sheet: a strip `studs` tall, tiling every 4 studs across the sheet's 20-stud width. */
export interface TrimRow {
  id: string;
  studs: number;
}
export interface TrimSheet {
  /** Sheet width in studs (u 0..1 spans it). */
  widthStuds: number;
  /** Gutter between rows, as a fraction of the sheet. */
  gutter: number;
  rows: TrimRow[];
}
/** Row rectangles in UV (top, bottom) for a sheet. */
export function trimRowsUv(sheet: TrimSheet): Map<string, { v0: number; v1: number; studs: number }> {
  const out = new Map<string, { v0: number; v1: number; studs: number }>();
  let v = sheet.gutter;
  for (const r of sheet.rows) {
    const h = r.studs / sheet.widthStuds;
    out.set(r.id, { v0: v, v1: v + h, studs: r.studs });
    v += h + sheet.gutter;
  }
  if (v > 1 + 1e-9) throw new Error(`trim sheet rows overflow (${v.toFixed(3)} of the sheet)`);
  return out;
}

/**
 * Trim-sheet mapping: each triangle projected onto its own face plane in studs, its primitive's row chosen by face
 * direction, u measured from a multiple of 4 studs (so pieces on a 4-stud grid continue each other's pattern) and v
 * from the row's base. Returns the number of faces taller than their row (squeezed to fit).
 */
export function mapTrim(m: Mesh, sheet: TrimSheet): number {
  const rows = trimRowsUv(sheet);
  const normals = m.tris.map((t) => faceNormal(m, t));
  const bases = new Map<string, { u0: number; v0: number }>();
  const coord = (ti: number): Array<[number, number]> => {
    const prim = m.prims[m.triPrim[ti]!]!;
    const { U, Vup } = faceBasis(normals[ti]!, prim.rows?.upright && Math.abs(normals[ti]![1]) < 0.7);
    return m.tris[ti]!.map((vi) => [dot(m.pos[vi]!, U), dot(m.pos[vi]!, Vup)]);
  };
  const rowOf = (ti: number): string => {
    const prim = m.prims[m.triPrim[ti]!]!;
    const r = Math.abs(normals[ti]![1]) >= 0.7 ? prim.rows?.top : prim.rows?.side;
    if (!r || !rows.has(r)) throw new Error(`trim mapping: primitive ${prim.mat} has no row for this face`);
    return r;
  };
  const groupKey = (ti: number): string => {
    const n = normals[ti]!;
    return `${m.triPrim[ti]}|${Math.round(n[0] * 100)},${Math.round(n[1] * 100)},${Math.round(n[2] * 100)}`;
  };
  // Per primitive and face direction: the u and v bases.
  const ext = new Map<string, { umin: number; vmin: number; vmax: number; row: string }>();
  m.tris.forEach((_, ti) => {
    const k = groupKey(ti);
    const c = coord(ti);
    const e = ext.get(k) ?? { umin: Infinity, vmin: Infinity, vmax: -Infinity, row: rowOf(ti) };
    for (const p of c) {
      e.umin = Math.min(e.umin, p[0]);
      e.vmin = Math.min(e.vmin, p[1]);
      e.vmax = Math.max(e.vmax, p[1]);
    }
    ext.set(k, e);
  });
  let squeezed = 0;
  const squeeze = new Map<string, number>();
  for (const [k, e] of ext) {
    const r = rows.get(e.row)!;
    const u0 = Math.floor(e.umin / 4 + 1e-6) * 4;
    let v0 = Math.floor(e.vmin / r.studs + 1e-6) * r.studs;
    if (e.vmax - v0 > r.studs + 1e-6) v0 = e.vmin;
    let k2 = 1;
    if (e.vmax - v0 > r.studs + 1e-6) {
      k2 = r.studs / (e.vmax - v0);
      squeezed++;
    }
    bases.set(k, { u0, v0 });
    squeeze.set(k, k2);
  }
  const chartOf = new Int32Array(m.tris.length);
  const keys = [...ext.keys()];
  m.tris.forEach((_, ti) => { chartOf[ti] = keys.indexOf(groupKey(ti)); });
  rebuildWithUv(m, chartOf, (ti, corner) => {
    const k = groupKey(ti);
    const b = bases.get(k)!;
    const r = rows.get(ext.get(k)!.row)!;
    const p = coord(ti)[corner]!;
    const u = Math.min(sheet.widthStuds, Math.max(0, p[0] - b.u0)) / sheet.widthStuds;
    const v = Math.min(r.studs, Math.max(0, (p[1] - b.v0) * squeeze.get(k)!));
    return [u, r.v1 - (v / r.studs) * (r.v1 - r.v0)];
  });
  return squeezed;
}

/** Per-vertex tangents from UVs (Lengyel), orthogonalised against the normal; w = handedness (OpenGL, image up). */
export function computeTangents(m: Mesh): void {
  const T = m.pos.map(() => [0, 0, 0] as V3), B = m.pos.map(() => [0, 0, 0] as V3);
  for (const t of m.tris) {
    const [i0, i1, i2] = t;
    const p0 = m.pos[i0]!, p1 = m.pos[i1]!, p2 = m.pos[i2]!;
    // Image up: Vup = -v.
    const w0 = m.uv[i0]!, w1 = m.uv[i1]!, w2 = m.uv[i2]!;
    const du1 = w1[0] - w0[0], dv1 = -(w1[1] - w0[1]), du2 = w2[0] - w0[0], dv2 = -(w2[1] - w0[1]);
    const e1 = sub(p1, p0), e2 = sub(p2, p0);
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-14) continue;
    const r = 1 / det;
    const sdir: V3 = mul(sub(mul(e1, dv2), mul(e2, dv1)), r);
    const tdir: V3 = mul(sub(mul(e2, du1), mul(e1, du2)), r);
    for (const i of t) {
      T[i] = add(T[i]!, sdir);
      B[i] = add(B[i]!, tdir);
    }
  }
  m.tan = m.pos.map((_, i) => {
    const n = m.nrm[i]!;
    let t = sub(T[i]!, mul(n, dot(n, T[i]!)));
    if (len(t) < 1e-9) t = faceBasis(n).U;
    t = norm(t);
    const w = dot(cross(n, t), B[i]!) < 0 ? -1 : 1;
    return [t[0], t[1], t[2], w];
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Writers

const f5 = (n: number): string => {
  const s = n.toFixed(5);
  return s === "-0.00000" ? "0.00000" : s;
};

/** Wavefront OBJ (triangles only), byte-for-byte the same on every run. OBJ's v points up, so v is flipped. */
export function meshToObj(m: Mesh, header: string): string {
  const lines = [`# ${header}`, `# ${m.tris.length} triangles, ${m.pos.length} vertices. 1 unit = 1 stud, +Y up, front -Z.`, `o ${m.name}`];
  for (const p of m.pos) lines.push(`v ${p.map(f5).join(" ")}`);
  for (const t of m.uv) lines.push(`vt ${f5(t[0])} ${f5(1 - t[1])}`);
  for (const n of m.nrm) lines.push(`vn ${n.map(f5).join(" ")}`);
  for (const t of m.tris) lines.push(`f ${t.map((i) => `${i + 1}/${i + 1}/${i + 1}`).join(" ")}`);
  return `${lines.join("\n")}\n`;
}

/** Binary glTF 2.0: one mesh, one primitive with POSITION, NORMAL, TANGENT, TEXCOORD_0 and uint32 indices. */
export function meshToGlb(m: Mesh, materialName: string): Buffer {
  const nv = m.pos.length;
  const f32 = (arr: number[][], comps: number): Buffer => {
    const b = Buffer.alloc(arr.length * comps * 4);
    arr.forEach((v, i) => { for (let c = 0; c < comps; c++) b.writeFloatLE(Math.fround(v[c]!), (i * comps + c) * 4); });
    return b;
  };
  const tans = m.tan.length === nv ? m.tan : m.pos.map(() => [1, 0, 0, 1]);
  const views = [f32(m.pos, 3), f32(m.nrm, 3), f32(tans, 4), f32(m.uv, 2)];
  const idx = Buffer.alloc(m.tris.length * 12);
  m.tris.forEach((t, i) => t.forEach((v, c) => idx.writeUInt32LE(v, (i * 3 + c) * 4)));
  views.push(idx);
  let offset = 0;
  const bufferViews = views.map((v, i) => {
    const bv = { buffer: 0, byteOffset: offset, byteLength: v.length, target: i === 4 ? 34963 : 34962 };
    offset += v.length;
    return bv;
  });
  const b = meshBounds(m);
  const rf = (n: number): number => Math.fround(n);
  const json = {
    asset: { version: "2.0", generator: "RGblox hifi-mesh (ADR-035)" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: m.name }],
    meshes: [{ name: m.name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TANGENT: 2, TEXCOORD_0: 3 }, indices: 4, material: 0, mode: 4 }] }],
    materials: [{ name: materialName, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: nv, type: "VEC3", min: b.min.map(rf), max: b.max.map(rf) },
      { bufferView: 1, componentType: 5126, count: nv, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: nv, type: "VEC4" },
      { bufferView: 3, componentType: 5126, count: nv, type: "VEC2" },
      { bufferView: 4, componentType: 5125, count: m.tris.length * 3, type: "SCALAR" },
    ],
    bufferViews,
    buffers: [{ byteLength: offset }],
  };
  let js = Buffer.from(JSON.stringify(json), "utf8");
  if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
  const bin = Buffer.concat(views);
  const binP = bin.length % 4 ? Buffer.concat([bin, Buffer.alloc(4 - (bin.length % 4))]) : bin;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + binP.length, 8);
  const ch = (type: number, data: Buffer): Buffer => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, data]);
  };
  return Buffer.concat([head, ch(0x4e4f534a, js), ch(0x004e4942, binP)]);
}

// ---------------------------------------------------------------------------------------------------------------
// Baking

export interface SurfaceSample {
  /** Linear-ish display colour 0..1 (written as 8-bit sRGB values). */
  color: V3;
  roughness: number;
  metalness: number;
  /** Height in studs above the surface (detail that the normal map carries). */
  height: number;
  /**
   * Emission mask 0..1, the linear greyscale of SurfaceAppearance.EmissiveMaskContent. Only materials with lit
   * veins or conduits set it; maps are written with an emissive file only when some texel emits.
   */
  emissive?: number;
}
export interface SampleCtx {
  mat: string;
  p: V3;
  n: V3;
  /** Distance to the primitive's nearest edge (studs). */
  edge: number;
  grain: V3;
  seed: number;
}
export type MaterialFn = (c: SampleCtx) => SurfaceSample;
export type PatternFn = (row: string, u: number, v: number) => SurfaceSample;

export interface PbrMaps {
  size: number;
  /** RGBA8, alpha 255. */
  color: Uint8Array;
  /** RGBA8 OpenGL tangent-space normal, alpha 255. */
  normal: Uint8Array;
  roughness: Uint8Array;
  metalness: Uint8Array;
  /** Linear greyscale emission mask, present only when a material emits. */
  emissive?: Uint8Array;
}

interface BakeBuffers {
  size: number;
  color: Float32Array;
  rough: Float32Array;
  metal: Float32Array;
  height: Float32Array;
  emit: Float32Array;
  /** Whether any texel emits (an emissive map is written only then). */
  emits: boolean;
  /** Chart id + 1 for covered texels, 0 for empty. */
  chart: Int32Array;
  /** px per stud at each covered texel (for the height gradient). */
  scale: Float32Array;
}

function newBuffers(size: number): BakeBuffers {
  const n = size * size;
  return { size, color: new Float32Array(n * 3), rough: new Float32Array(n), metal: new Float32Array(n), height: new Float32Array(n), emit: new Float32Array(n), emits: false, chart: new Int32Array(n), scale: new Float32Array(n) };
}

/** Writes a sample into texel i. */
function store(bf: BakeBuffers, i: number, s: SurfaceSample, chart: number, scale: number): void {
  bf.color[i * 3] = s.color[0];
  bf.color[i * 3 + 1] = s.color[1];
  bf.color[i * 3 + 2] = s.color[2];
  bf.rough[i] = s.roughness;
  bf.metal[i] = s.metalness;
  bf.height[i] = s.height;
  const e = s.emissive ?? 0;
  bf.emit[i] = e;
  if (e > 0) bf.emits = true;
  bf.chart[i] = chart;
  bf.scale[i] = scale;
}

/** Height to an OpenGL normal (gradient within the texel's own chart), then fills empty texels from their neighbours. */
function finishMaps(bf: BakeBuffers, fill: number, wrap = false): PbrMaps {
  const { size } = bf;
  const n = size * size;
  const nrm = new Float32Array(n * 3);
  const at = (x: number, y: number): number => {
    if (wrap) return (((y % size) + size) % size) * size + (((x % size) + size) % size);
    return Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x));
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    if (!bf.chart[i]) continue;
    const c = bf.chart[i];
    const h = bf.height[i]!;
    const hs = (j: number): number => (bf.chart[j] === c ? bf.height[j]! : h);
    const hl = hs(at(x - 1, y)), hr = hs(at(x + 1, y)), hu = hs(at(x, y - 1)), hd = hs(at(x, y + 1));
    const s = bf.scale[i]! || 1;
    const dhdU = ((hr - hl) / 2) * s;
    const dhdVup = (-(hd - hu) / 2) * s;
    const v = norm([-dhdU, -dhdVup, 1]);
    nrm[i * 3] = v[0];
    nrm[i * 3 + 1] = v[1];
    nrm[i * 3 + 2] = v[2];
  }
  // Dilate covered texels outward `fill` times (gutters), so mip filtering never pulls empty pixels into a chart.
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = bf.chart[i] ? 1 : 0;
  for (let pass = 0; pass < fill; pass++) {
    const add2: number[] = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (filled[i]) continue;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]] as const) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const j = yy * size + xx;
        if (filled[j] === 1) { add2.push(i, j); break; }
      }
    }
    if (!add2.length) break;
    for (let k = 0; k < add2.length; k += 2) {
      const i = add2[k]!, j = add2[k + 1]!;
      for (let c = 0; c < 3; c++) { bf.color[i * 3 + c] = bf.color[j * 3 + c]!; nrm[i * 3 + c] = nrm[j * 3 + c]!; }
      bf.rough[i] = bf.rough[j]!;
      bf.metal[i] = bf.metal[j]!;
      bf.emit[i] = bf.emit[j]!;
      filled[i] = 2;
    }
    for (let k = 0; k < add2.length; k += 2) filled[add2[k]!] = 1;
  }
  const out: PbrMaps = { size, color: new Uint8Array(n * 4), normal: new Uint8Array(n * 4), roughness: new Uint8Array(n), metalness: new Uint8Array(n), ...(bf.emits ? { emissive: new Uint8Array(n) } : {}) };
  const b8 = (v: number): number => Math.round(clamp01(v) * 255);
  for (let i = 0; i < n; i++) {
    if (!filled[i]) {
      out.color.set([128, 128, 128, 255], i * 4);
      out.normal.set([128, 128, 255, 255], i * 4);
      out.roughness[i] = 204;
      continue;
    }
    out.color[i * 4] = b8(bf.color[i * 3]!);
    out.color[i * 4 + 1] = b8(bf.color[i * 3 + 1]!);
    out.color[i * 4 + 2] = b8(bf.color[i * 3 + 2]!);
    out.color[i * 4 + 3] = 255;
    out.normal[i * 4] = b8(nrm[i * 3]! * 0.5 + 0.5);
    out.normal[i * 4 + 1] = b8(nrm[i * 3 + 1]! * 0.5 + 0.5);
    out.normal[i * 4 + 2] = b8(nrm[i * 3 + 2]! * 0.5 + 0.5);
    out.normal[i * 4 + 3] = 255;
    out.roughness[i] = b8(bf.rough[i]!);
    out.metalness[i] = b8(bf.metal[i]!);
    if (out.emissive) out.emissive[i] = b8(bf.emit[i]!);
  }
  return out;
}

/** Bakes the maps of meshes that share an atlas: each texel a triangle covers is sampled at its 3D point. */
export function bakeAtlas(meshes: Mesh[], size: number, material: MaterialFn, opts: { padding: number }): PbrMaps {
  const bf = newBuffers(size);
  let chartBase = 0;
  for (const m of meshes) {
    // Chart id per triangle: triangles sharing UV vertices belong together; good enough to keep gradients local.
    const { chartOf, count } = uvIslands(m);
    for (let ti = 0; ti < m.tris.length; ti++) {
      const [i0, i1, i2] = m.tris[ti]!;
      const prim = m.prims[m.triPrim[ti]!]!;
      const a = m.uv[i0]!, b = m.uv[i1]!, c = m.uv[i2]!;
      const ax = a[0] * size, ay = a[1] * size, bx = b[0] * size, by = b[1] * size, cx = c[0] * size, cy = c[1] * size;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      const p0 = m.pos[i0]!, p1 = m.pos[i1]!, p2 = m.pos[i2]!;
      const worldA = len(cross(sub(p1, p0), sub(p2, p0)));
      const scale = Math.sqrt(Math.abs(area) / (worldA || 1));
      const n0 = m.nrm[i0]!, n1 = m.nrm[i1]!, n2 = m.nrm[i2]!;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx) + 1));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy) + 1));
      const eps = 0.5 / Math.max(1, Math.sqrt(Math.abs(area)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -eps || w1 < -eps || w2 < -eps) continue;
        const i = y * size + x;
        const inside = w0 >= 0 && w1 >= 0 && w2 >= 0;
        if (bf.chart[i] && !inside) continue;
        const p: V3 = [p0[0] * w0 + p1[0] * w1 + p2[0] * w2, p0[1] * w0 + p1[1] * w1 + p2[1] * w2, p0[2] * w0 + p1[2] * w1 + p2[2] * w2];
        const nn = norm([n0[0] * w0 + n1[0] * w1 + n2[0] * w2, n0[1] * w0 + n1[1] * w1 + n2[1] * w2, n0[2] * w0 + n1[2] * w1 + n2[2] * w2]);
        store(bf, i, material({ mat: prim.mat, p, n: nn, edge: prim.edge(p), grain: prim.grain, seed: prim.seed }), chartBase + chartOf[ti]! + 1, scale);
      }
    }
    chartBase += count;
  }
  return finishMaps(bf, Math.max(2, opts.padding * 2));
}

/** Bakes a trim sheet: every row filled from its 2D pattern (u, v in studs), gutters repeat the row's edge. */
export function bakeTrim(sheet: TrimSheet, size: number, pattern: PatternFn): PbrMaps {
  const bf = newBuffers(size);
  const rows = [...trimRowsUv(sheet).entries()];
  const pxPerStud = size / sheet.widthStuds;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    // Nearest row (gutters take the closer row's edge).
    let best = rows[0]!, bd = Infinity;
    for (const r of rows) {
      const d2 = v < r[1].v0 ? r[1].v0 - v : v > r[1].v1 ? v - r[1].v1 : 0;
      if (d2 < bd) { bd = d2; best = r; }
    }
    const [id, r] = best;
    const vc = Math.min(r.v1, Math.max(r.v0, v));
    const vStuds = ((r.v1 - vc) / (r.v1 - r.v0)) * r.studs;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * sheet.widthStuds;
      store(bf, y * size + x, pattern(id, u, vStuds), rows.indexOf(best) + 1, pxPerStud);
    }
  }
  return finishMaps(bf, 0);
}

/** Bakes one row of a pattern as a square tile `studs` across (a MaterialVariant texture), tiling on both axes. */
export function bakeTile(row: string, studs: number, size: number, pattern: PatternFn): PbrMaps {
  const bf = newBuffers(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    store(bf, y * size + x, pattern(row, ((x + 0.5) / size) * studs, ((size - y - 0.5) / size) * studs), 1, size / studs);
  }
  return finishMaps(bf, 0, true);
}

export function mapsToPng(maps: PbrMaps): { color: Buffer; normal: Buffer; roughness: Buffer; metalness: Buffer; emissive?: Buffer } {
  return {
    color: encodePng(maps.size, maps.size, maps.color),
    normal: encodePng(maps.size, maps.size, maps.normal),
    roughness: encodePngGray(maps.size, maps.size, maps.roughness),
    metalness: encodePngGray(maps.size, maps.size, maps.metalness),
    ...(maps.emissive ? { emissive: encodePngGray(maps.size, maps.size, maps.emissive) } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Measurements and validation

/** UV islands: triangles joined through shared vertex indices. */
export function uvIslands(m: Mesh): { chartOf: Int32Array; count: number } {
  const parent = m.pos.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  // Vertices split only for shading (same position, same UV) still belong to one island.
  const same = new Map<string, number>();
  m.pos.forEach((p, i) => {
    const uv = m.uv[i] ?? [0, 0];
    const k = `${posKey(p)}|${Math.round(uv[0] * 1e6)},${Math.round(uv[1] * 1e6)}`;
    const j = same.get(k);
    if (j === undefined) same.set(k, i);
    else parent[find(i)] = find(j);
  });
  for (const t of m.tris) {
    const a = find(t[0]);
    parent[find(t[1])] = a;
    parent[find(t[2])] = a;
  }
  const ids = new Map<number, number>();
  const chartOf = new Int32Array(m.tris.length);
  m.tris.forEach((t, i) => {
    const r = find(t[0]);
    let id = ids.get(r);
    if (id === undefined) { id = ids.size; ids.set(r, id); }
    chartOf[i] = id;
  });
  return { chartOf, count: ids.size };
}

export interface MeshStats {
  triangles: number;
  vertices: number;
  bounds: { min: V3; max: V3 };
  size: V3;
  /** Surface area in square studs. */
  area: number;
  /** Area-weighted texel density at `mapSize` (px per stud). */
  texelDensity: number;
}

const r4 = (n: number): number => {
  const v = Math.round(n * 10_000) / 10_000;
  return Object.is(v, -0) ? 0 : v;
};

export function meshStats(m: Mesh, mapSize: number): MeshStats {
  let area = 0, uvArea = 0;
  for (const t of m.tris) {
    const p0 = m.pos[t[0]]!, p1 = m.pos[t[1]]!, p2 = m.pos[t[2]]!;
    area += len(cross(sub(p1, p0), sub(p2, p0))) / 2;
    if (m.uv.length) {
      const a = m.uv[t[0]]!, b = m.uv[t[1]]!, c = m.uv[t[2]]!;
      uvArea += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    }
  }
  const b = meshBounds(m);
  return {
    triangles: m.tris.length,
    vertices: m.pos.length,
    bounds: { min: b.min.map(r4) as V3, max: b.max.map(r4) as V3 },
    size: [r4(b.max[0] - b.min[0]), r4(b.max[1] - b.min[1]), r4(b.max[2] - b.min[2])],
    area: r4(area),
    texelDensity: r4(area > 0 ? mapSize * Math.sqrt(uvArea / area) : 0),
  };
}

export interface FileIssue {
  severity: "error" | "warning";
  code: string;
  file: string;
  message: string;
}

/** The parts of an OBJ that the checks need. Faces keep their vertex count (n-gons are an issue, not an error). */
export function parseObj(text: string): { pos: V3[]; uv: V2[]; nrm: V3[]; faces: Array<Array<{ v: number; t: number; n: number }>> } {
  const pos: V3[] = [], uv: V2[] = [], nrm: V3[] = [];
  const faces: Array<Array<{ v: number; t: number; n: number }>> = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l.startsWith("#")) continue;
    const p = l.split(/\s+/);
    const nums = p.slice(1).map(Number);
    if (p[0] === "v") pos.push([nums[0]!, nums[1]!, nums[2]!]);
    else if (p[0] === "vt") uv.push([nums[0]!, 1 - (nums[1] ?? 0)]);
    else if (p[0] === "vn") nrm.push([nums[0]!, nums[1]!, nums[2]!]);
    else if (p[0] === "f") {
      const ref = (n: number, count: number): number => (n < 0 ? count + n : n - 1);
      faces.push(p.slice(1).map((tok) => {
        const [v, t, n] = tok.split("/");
        return { v: ref(Number(v), pos.length), t: t ? ref(Number(t), uv.length) : -1, n: n ? ref(Number(n), nrm.length) : -1 };
      }));
    }
  }
  return { pos, uv, nrm, faces };
}

/** A mesh from OBJ text (fan-triangulating n-gons) for the checks and the preview. */
export function objToMesh(name: string, text: string): { mesh: Mesh; ngons: number } {
  const o = parseObj(text);
  const m = newMesh(name);
  const prim = addPrim(m, { mat: "obj", edge: () => 1, grain: [1, 0, 0], seed: 0 });
  const key = new Map<string, number>();
  let ngons = 0;
  for (const f of o.faces) {
    if (f.length > 3) ngons++;
    const ids = f.map((c) => {
      const k = `${c.v}/${c.t}/${c.n}`;
      let id = key.get(k);
      if (id === undefined) {
        id = m.pos.length;
        key.set(k, id);
        m.pos.push(o.pos[c.v] ?? [0, 0, 0]);
        m.nrm.push(c.n >= 0 ? (o.nrm[c.n] ?? [0, 1, 0]) : [0, 1, 0]);
        m.uv.push(c.t >= 0 ? (o.uv[c.t] ?? [0, 0]) : [0, 0]);
      }
      return id;
    });
    for (let i = 1; i + 1 < ids.length; i++) tri(m, ids[0]!, ids[i]!, ids[i + 1]!, prim);
  }
  return { mesh: m, ngons };
}

/**
 * Topology and UV checks for a mesh: non-manifold edges (welded positions; every edge must join exactly two
 * triangles of opposite direction), zero-area triangles, triangles whose winding disagrees with their vertex
 * normals, UVs outside 0..1, and islands closer than `padding` px at `mapSize` (atlas mapping only).
 */
export function checkMesh(m: Mesh, file: string, opts: { mapSize: number; padding?: number; trim?: TrimSheet }): FileIssue[] {
  const issues: FileIssue[] = [];
  const { weld } = triAdjacency(m);
  const dir = new Map<string, number>();
  let zero = 0, flipped = 0;
  for (const t of m.tris) {
    const p0 = m.pos[t[0]]!, p1 = m.pos[t[1]]!, p2 = m.pos[t[2]]!;
    const c = cross(sub(p1, p0), sub(p2, p0));
    if (len(c) < 1e-9) zero++;
    else {
      const avgN = add(add(m.nrm[t[0]]!, m.nrm[t[1]]!), m.nrm[t[2]]!);
      if (dot(c, avgN) <= 0) flipped++;
    }
    for (let e = 0; e < 3; e++) {
      const a = weld[t[e]!]!, b = weld[t[(e + 1) % 3]!]!;
      if (a === b) continue;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      dir.set(k, (dir.get(k) ?? 0) + (a < b ? 1 : 1000));
    }
  }
  let nonManifold = 0;
  for (const v of dir.values()) if (v !== 1001) nonManifold++;
  if (nonManifold) issues.push({ severity: "error", code: "mesh-non-manifold", file, message: `${nonManifold} edge(s) not shared by exactly two opposite triangles (holes, fins or flipped neighbours)` });
  if (zero) issues.push({ severity: "error", code: "mesh-zero-area", file, message: `${zero} zero-area triangle(s)` });
  if (flipped) issues.push({ severity: "error", code: "mesh-flipped-normals", file, message: `${flipped} triangle(s) wound against their vertex normals (they render inside out)` });
  const coplanar = coplanarOverlaps(m);
  if (coplanar.pairs) issues.push({ severity: "error", code: "mesh-coplanar-faces", file, message: `${coplanar.pairs} pair(s) of overlapping triangles from different shells lie in one plane facing the same way (near ${coplanar.at.map((p) => `(${p.join(", ")})`).join(", ")}): they z-fight (flicker in Studio, render black in Blender's Cycles). Sink one surface below the other or trim it.` });
  let outside = 0;
  for (const t of m.uv) if (t[0] < -1e-6 || t[0] > 1 + 1e-6 || t[1] < -1e-6 || t[1] > 1 + 1e-6) outside++;
  if (outside) issues.push({ severity: "error", code: "mesh-uv-range", file, message: `${outside} UV(s) outside 0..1` });
  if (opts.trim) {
    const rows = [...trimRowsUv(opts.trim).values()];
    let straddle = 0;
    for (const t of m.tris) {
      const vs = t.map((i) => m.uv[i]![1]);
      const ok = rows.some((r) => vs.every((v) => v >= r.v0 - 1e-6 && v <= r.v1 + 1e-6));
      if (!ok) straddle++;
    }
    if (straddle) issues.push({ severity: "error", code: "mesh-uv-region", file, message: `${straddle} triangle(s) leave their trim-sheet row (they would show a neighbouring row or the gutter)` });
  } else if (opts.padding && m.uv.length) {
    const gap = islandGap(m, opts.mapSize, opts.padding);
    if (gap) issues.push({ severity: "warning", code: "mesh-uv-padding", file, message: `${gap} texel(s) where UV islands come closer than ${opts.padding} px at ${opts.mapSize} px (mip bleeding)` });
  }
  return issues;
}

/**
 * Pairs of triangles from different shells (welded connected pieces) that lie in one plane, face the same way and
 * overlap by more than a sliver (ADR-040). Kit pieces are built from overlapping solids; where two of their faces
 * coincide, the renderer cannot tell which is in front. Found by importing the dungeon doorway into Blender.
 */
export function coplanarOverlaps(m: Mesh): { pairs: number; at: V3[] } {
  const { weld } = triAdjacency(m);
  // Shells: union-find over welded vertex ids (each below pos.length).
  const parent = new Int32Array(m.pos.length).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  m.tris.forEach((t) => {
    const w = t.map((i) => weld[i]!);
    const a = find(w[0]!);
    for (const v of [w[1]!, w[2]!]) { const b = find(v); if (a !== b) parent[b] = a; }
  });
  // Surfaces closer than this along their normal still fight for depth at play distances.
  const PLANE = 5e-3;
  const buckets = new Map<string, number[]>();
  const info: Array<{ n: V3; d: number; shell: number } | undefined> = [];
  m.tris.forEach((t, ti) => {
    const p0 = m.pos[t[0]]!, p1 = m.pos[t[1]]!, p2 = m.pos[t[2]]!;
    const c = cross(sub(p1, p0), sub(p2, p0));
    const l = len(c);
    if (l < 1e-9) return;
    const n: V3 = [c[0] / l, c[1] / l, c[2] / l];
    const d = dot(n, p0);
    info[ti] = { n, d, shell: find(weld[t[0]!]!) };
    const k = `${Math.round(n[0] * 100)},${Math.round(n[1] * 100)},${Math.round(n[2] * 100)},${Math.floor(d / PLANE)}`;
    const b = buckets.get(k);
    if (b) b.push(ti); else buckets.set(k, [ti]);
  });
  const project = (ti: number, u: V3, v: V3): V2[] => m.tris[ti]!.map((i) => [dot(m.pos[i]!, u), dot(m.pos[i]!, v)] as V2);
  // Separating axis test in the plane; touching along an edge or a sliver narrower than `gap` does not count.
  const gap = 1e-3;
  const overlap = (a: V2[], b: V2[]): boolean => {
    for (const poly of [a, b]) {
      for (let e = 0; e < 3; e++) {
        const p = poly[e]!, q = poly[(e + 1) % 3]!;
        const ax: V2 = [q[1] - p[1], p[0] - q[0]];
        const al = Math.hypot(ax[0], ax[1]) || 1;
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (const s of a) { const x = (s[0] * ax[0] + s[1] * ax[1]) / al; a0 = Math.min(a0, x); a1 = Math.max(a1, x); }
        for (const s of b) { const x = (s[0] * ax[0] + s[1] * ax[1]) / al; b0 = Math.min(b0, x); b1 = Math.max(b1, x); }
        if (Math.min(a1, b1) - Math.max(a0, b0) < gap) return false;
      }
    }
    return true;
  };
  let pairs = 0;
  const at: V3[] = [];
  const centre = (ti: number): V3 => {
    const [a, b, c] = m.tris[ti]!.map((i) => m.pos[i]!) as [V3, V3, V3];
    return [+((a[0] + b[0] + c[0]) / 3).toFixed(2), +((a[1] + b[1] + c[1]) / 3).toFixed(2), +((a[2] + b[2] + c[2]) / 3).toFixed(2)];
  };
  const seen = new Set<string>();
  for (const [k, list] of buckets) {
    const parts = k.split(",");
    const near = [-1, 0, 1].flatMap((o) => buckets.get(`${parts[0]},${parts[1]},${parts[2]},${Number(parts[3]) + o}`) ?? []);
    for (const i of list) {
      const A = info[i]!;
      const u = norm(cross(A.n, Math.abs(A.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const v = cross(A.n, u);
      const pa = project(i, u, v);
      for (const j of near) {
        if (j <= i) continue;
        const B = info[j]!;
        if (B.shell === A.shell || dot(A.n, B.n) < 0.9999 || Math.abs(A.d - B.d) > PLANE) continue;
        const key = `${i}_${j}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (overlap(pa, project(j, u, v))) {
          pairs++;
          if (at.length < 3) at.push(centre(i));
        }
      }
    }
  }
  return { pairs, at };
}

/** Texels where two islands come within `padding` px of each other (or overlap). */
function islandGap(m: Mesh, size: number, padding: number): number {
  const { chartOf } = uvIslands(m);
  const lab = new Int32Array(size * size);
  let clash = 0;
  m.tris.forEach((t, ti) => {
    const id = chartOf[ti]! + 1;
    const [a, b, c] = t.map((i) => [m.uv[i]![0] * size, m.uv[i]![1] * size] as V2) as [V2, V2, V2];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(size - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(size - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      if (w0 < 0 || w1 < 0 || 1 - w0 - w1 < 0) continue;
      const i = y * size + x;
      if (lab[i] && lab[i] !== id) clash++;
      lab[i] = id;
    }
  });
  // Grow each island by half the padding; texels claimed by two islands are too close.
  const reach = Math.max(1, Math.floor(padding / 2));
  let cur = lab;
  for (let pass = 0; pass < reach; pass++) {
    const next = Int32Array.from(cur);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const own = cur[i]!;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        const o = cur[yy * size + xx]!;
        if (!o || o === own) continue;
        if (own) clash++;
        else if (!next[i]) next[i] = o;
        else if (next[i] !== o) clash++;
      }
    }
    cur = next;
  }
  return clash;
}

// The PNG reader lives in packages/png (shared with packages/asset-pipeline).
export { readPng, type PngInfo } from "../../../png/png.ts";

const isPow2 = (n: number): boolean => n > 0 && (n & (n - 1)) === 0;

/**
 * Checks a PBR map set: each map a power-of-two square no larger than 4096 px, every map the size of the colour map,
 * roughness and metalness single-channel, and the normal map a tangent-space map (blue mostly high, red and green
 * centred).
 */
/** Cells of a g x g grid over UV space (v down) whose centres fall inside a triangle of the meshes. */
function uvCover(meshes: Mesh[], g: number): Uint8Array {
  const out = new Uint8Array(g * g);
  for (const m of meshes) for (const t of m.tris) {
    const [a, b, c] = t.map((i) => [m.uv[i]![0] * g, m.uv[i]![1] * g] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-12) continue;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(g - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(g - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
      const w1 = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
      if (w0 >= 0 && w1 >= 0 && 1 - w0 - w1 >= 0) out[y * g + x] = 1;
    }
  }
  return out;
}

/**
 * Look rules for PBR maps (ADR-039), the checks a technical artist runs before a material ships: non-metal albedo
 * outside the physically plausible range (crushed black or blown white), metals with dark albedo (real metals
 * reflect 50 % or more, so they read black and dull), and maps with no variation (flat colour, one roughness, a
 * blank normal map: the CG-plastic look). Sampled on a grid, so 2K and 4K maps stay fast.
 */
function mapLook(infos: Partial<Record<string, PngInfo>>, prefix: string, meshes: Mesh[]): FileIssue[] {
  const issues: FileIssue[] = [];
  const at = (info: PngInfo | undefined, i: number): number[] | undefined => (info?.rgba ? [info.rgba[i * 4]!, info.rgba[i * 4 + 1]!, info.rgba[i * 4 + 2]!] : undefined);
  const col = infos.color, rough = infos.roughness, metal = infos.metalness, nrm = infos.normal;
  const stats = (vals: number[]): { mean: number; sd: number } => {
    const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
    return { mean, sd: Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, vals.length)) };
  };
  // Only texels inside the meshes' UV islands count: empty atlas space is whatever the baker left (often black).
  const G = 256;
  const cover = meshes.length ? uvCover(meshes, G) : undefined;
  const sample = (info: PngInfo): number[] => {
    const idx: number[] = [];
    for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
      if (cover && !cover[gy * G + gx]) continue;
      idx.push(Math.min(info.height - 1, Math.floor(((gy + 0.5) * info.height) / G)) * info.width + Math.min(info.width - 1, Math.floor(((gx + 0.5) * info.width) / G)));
    }
    return idx;
  };
  const luma = (c: number[]): number => (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) / 255;
  const same = (o?: PngInfo): boolean => !o || !col || (o.width === col.width && o.height === col.height);
  if (col?.rgba) {
    const idx = sample(col);
    const isMetal = (i: number): boolean => !!metal?.rgba && same(metal) && metal.rgba[i * 4]! > 200;
    let dielectric = 0, crushed = 0, blown = 0, metals = 0, darkMetal = 0;
    const lums: number[] = [];
    for (const i of idx) {
      const l = luma(at(col, i)!);
      lums.push(l);
      if (isMetal(i)) {
        metals++;
        if (l < 0.4) darkMetal++;
      } else {
        dielectric++;
        if (l < 0.1) crushed++;
        if (l > 0.96) blown++;
      }
    }
    const file = `${prefix}color.png`;
    if (dielectric && (crushed + blown) / dielectric > 0.04) issues.push({ severity: "warning", code: "map-albedo-range", file, message: `${Math.round(((crushed + blown) / dielectric) * 100)}% of non-metal texels are crushed black or blown white (PBR albedo stays about 30-240 sRGB); darkness comes from lighting and roughness, not from the base colour.` });
    if (metals && darkMetal / metals > 0.3) issues.push({ severity: "warning", code: "map-metal-albedo", file, message: `${Math.round((darkMetal / metals) * 100)}% of metal texels have dark albedo (below 40% brightness); metals reflect their albedo, so these render black and dull. Brighten the metal colour and roughen it, or mark rust and grime non-metal.` });
    if (stats(lums).sd < 0.025) issues.push({ severity: "warning", code: "map-flat-color", file, message: "The colour map has almost no variation; add value breakup (wear, grime, edge highlights, tone shifts)." });
  }
  if (rough?.rgba) {
    const r = sample(rough).map((i) => rough.rgba![i * 4]! / 255);
    if (stats(r).sd < 0.015) issues.push({ severity: "warning", code: "map-flat-roughness", file: `${prefix}roughness.png`, message: "Roughness is one value everywhere, the CG-plastic look; vary it (worn edges, smudges, grain)." });
  }
  if (nrm?.rgba) {
    const d = sample(nrm).map((i) => Math.hypot((nrm.rgba![i * 4]! - 128) / 127, (nrm.rgba![i * 4 + 1]! - 128) / 127));
    if (stats(d).mean < 0.01) issues.push({ severity: "warning", code: "map-flat-normal", file: `${prefix}normal.png`, message: "The normal map is blank, so the surface has no fine detail; bake or paint surface relief." });
  }
  const emit = infos.emissive;
  if (emit?.rgba && same(emit)) {
    // An emissive mask is for veins, runes and conduits (AF-MAT-01): lit everywhere, the part reads as a lamp.
    const idx = sample(emit);
    const lit = idx.filter((i) => emit.rgba![i * 4]! > 127).length;
    if (idx.length && lit / idx.length > 0.25) issues.push({ severity: "warning", code: "map-emissive-spill", file: `${prefix}emissive.png`, message: `${Math.round((lit / idx.length) * 100)}% of the surface is lit in the emissive mask; keep emission to veins, runes and conduits (a quarter of the surface at most) so the glow reads as detail.` });
  }
  return issues;
}

export function checkMaps(maps: Partial<Record<"color" | "normal" | "roughness" | "metalness" | "emissive", Uint8Array>>, prefix: string, meshes: Mesh[] = []): FileIssue[] {
  const issues: FileIssue[] = [];
  const infos: Partial<Record<string, PngInfo>> = {};
  for (const [k, buf] of Object.entries(maps)) {
    if (!buf) continue;
    const file = `${prefix}${k}.png`;
    let info: PngInfo;
    try {
      info = readPng(buf);
    } catch (e) {
      issues.push({ severity: "error", code: "map-unreadable", file, message: (e as Error).message });
      continue;
    }
    infos[k] = info;
    if (info.width !== info.height) issues.push({ severity: "error", code: "map-not-square", file, message: `${info.width}x${info.height} is not square` });
    if (!isPow2(info.width) || !isPow2(info.height)) issues.push({ severity: "error", code: "map-not-pow2", file, message: `${info.width}x${info.height} is not a power of two` });
    if (Math.max(info.width, info.height) > 4096) issues.push({ severity: "error", code: "map-too-large", file, message: "over 4096 px, Roblox's ceiling" });
    if ((k === "roughness" || k === "metalness" || k === "emissive") && info.colorType !== 0) issues.push({ severity: "warning", code: "map-not-greyscale", file, message: "roughness, metalness and emissive mask maps are 8-bit greyscale" });
    if (k === "normal" && info.rgba) {
      let r = 0, g = 0, bl = 0;
      const n = info.width * info.height;
      for (let i = 0; i < n; i++) { r += info.rgba[i * 4]!; g += info.rgba[i * 4 + 1]!; bl += info.rgba[i * 4 + 2]!; }
      r /= n; g /= n; bl /= n;
      if (bl < 180 || Math.abs(r - 128) > 24 || Math.abs(g - 128) > 24) {
        issues.push({ severity: "error", code: "normal-map-convention", file, message: `mean RGB (${r.toFixed(0)}, ${g.toFixed(0)}, ${bl.toFixed(0)}) is not a tangent-space normal map (expected about 128, 128, 255)` });
      }
    }
  }
  issues.push(...mapLook(infos, prefix, meshes));
  const base = infos.color;
  if (base) for (const [k, info] of Object.entries(infos)) {
    if (k !== "color" && info && (info.width !== base.width || info.height !== base.height)) {
      issues.push({ severity: "error", code: "map-size-mismatch", file: `${prefix}${k}.png`, message: `${info.width}x${info.height} differs from the colour map's ${base.width}x${base.height}` });
    }
  }
  return issues;
}

/** Reads the counts and attributes of a GLB written by any tool (for the checks): throws when it is not a GLB. */
export function readGlb(buf: Uint8Array): { json: Record<string, unknown>; triangles: number; vertices: number; attributes: string[] } {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB");
  const jlen = b.readUInt32LE(12);
  const json = JSON.parse(b.toString("utf8", 20, 20 + jlen)) as { meshes?: Array<{ primitives: Array<{ attributes: Record<string, number>; indices?: number }> }>; accessors?: Array<{ count: number }> };
  let triangles = 0, vertices = 0;
  const attributes = new Set<string>();
  for (const mm of json.meshes ?? []) for (const p of mm.primitives) {
    Object.keys(p.attributes).forEach((a) => attributes.add(a));
    const vcount = json.accessors?.[p.attributes.POSITION ?? -1]?.count ?? 0;
    vertices += vcount;
    triangles += Math.floor((p.indices !== undefined ? json.accessors?.[p.indices]?.count ?? 0 : vcount) / 3);
  }
  return { json: json as Record<string, unknown>, triangles, vertices, attributes: [...attributes].sort() };
}

/** QA grade shared with world, GUI, VFX, animation and SFX QA: 100 - 20 per error - 11 per warning (ADR-039, ADR-041). */
export function gradeOf(issues: Array<{ severity: "error" | "warning" }>): { score: number; grade: "A" | "B" | "C" | "D" | "F" } {
  const errs = issues.filter((i) => i.severity === "error").length;
  // A means no issue at all (ADR-039): one warning scores 89, a B.
  const score = Math.max(0, Math.min(100, 100 - errs * 20 - (issues.length - errs) * 11));
  return { score, grade: score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F" };
}

// ---------------------------------------------------------------------------------------------------------------
// Offline preview

export interface PreviewInstance {
  mesh: Mesh;
  at?: Xf;
}
export interface PreviewTextures {
  size: number;
  color: Uint8Array;
  normal: Uint8Array;
  roughness: Uint8Array;
  metalness: Uint8Array;
  /** Emissive mask: lit texels add their albedo on top of the lighting. */
  emissive?: Uint8Array;
}
export const PREVIEW_VIEWS = [
  { name: "front", yaw: 0, pitch: 0 },
  { name: "three-quarter", yaw: 35, pitch: 24 },
  { name: "side", yaw: 90, pitch: 0 },
  { name: "top", yaw: 0, pitch: 89 },
] as const;

/**
 * A contact sheet of the four fixed views (front, 3/4, side, top), 2 x 2 cells of `cell` px: orthographic, z-buffered,
 * back faces culled, the colour map sampled by UV, normals perturbed by the normal map through each vertex's tangent
 * frame, a key light from the upper left front, a fill and a rim, roughness-scaled highlights tinted by metalness.
 * A studio look for checking shape, UVs and maps, not a prediction of Roblox's renderer. Returns PNG bytes.
 */
export function renderContactSheet(instances: PreviewInstance[], tex: PreviewTextures, cell = 512): Buffer {
  const W = cell * 2;
  const img = new Uint8Array(W * W * 4);
  const world = instances.map((inst) => {
    const at = inst.at ?? { r: IDENT, t: [0, 0, 0] as V3 };
    return {
      mesh: inst.mesh,
      pos: inst.mesh.pos.map((p) => xfApply(at, p)),
      nrm: inst.mesh.nrm.map((n) => norm(matVec(at.r, n))),
      tan: inst.mesh.tan.map((t) => [...norm(matVec(at.r, [t[0], t[1], t[2]])), t[3]] as [number, number, number, number]),
    };
  });
  const light = norm([-0.55, 0.7, -0.45]);
  const fill = norm([0.6, 0.25, -0.5]);
  const sampleRgb = (buf: Uint8Array, u: number, v: number): V3 => {
    const x = Math.min(tex.size - 1, Math.max(0, Math.floor(u * tex.size)));
    const y = Math.min(tex.size - 1, Math.max(0, Math.floor(v * tex.size)));
    const i = (y * tex.size + x) * 4;
    return [buf[i]! / 255, buf[i + 1]! / 255, buf[i + 2]! / 255];
  };
  const sampleGrey = (buf: Uint8Array, u: number, v: number): number => {
    const x = Math.min(tex.size - 1, Math.max(0, Math.floor(u * tex.size)));
    const y = Math.min(tex.size - 1, Math.max(0, Math.floor(v * tex.size)));
    return buf[y * tex.size + x]! / 255;
  };
  PREVIEW_VIEWS.forEach((view, vi) => {
    const ox = (vi % 2) * cell, oy = Math.floor(vi / 2) * cell;
    // Camera: looks along -forward; view rotation from yaw (about y) then pitch (about x). Front view looks at -Z faces.
    const yaw = (view.yaw * Math.PI) / 180, pitch = (view.pitch * Math.PI) / 180;
    const fwd: V3 = norm([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]); // camera position direction
    const right: V3 = norm(cross([0, 1, 0], fwd));
    const up = norm(cross(fwd, right));
    const proj = (p: V3): V3 => [dot(p, right), dot(p, up), dot(p, fwd)];
    let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
    for (const w of world) for (const p of w.pos) {
      const q = proj(p);
      mnx = Math.min(mnx, q[0]); mxx = Math.max(mxx, q[0]); mny = Math.min(mny, q[1]); mxy = Math.max(mxy, q[1]);
    }
    const k = (cell * 0.84) / Math.max(mxx - mnx, mxy - mny, 1e-6);
    const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2;
    const depth = new Float32Array(cell * cell).fill(-Infinity);
    // Background: a soft vertical gradient.
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const g = Math.round(lerp(58, 30, y / cell));
      img.set([g, g + 2, g + 6, 255], ((oy + y) * W + ox + x) * 4);
    }
    for (const w of world) {
      const m = w.mesh;
      const sp = w.pos.map((p) => {
        const q = proj(p);
        return [cell / 2 + (q[0] - cx) * k, cell / 2 - (q[1] - cy) * k, q[2]] as V3;
      });
      for (const t of m.tris) {
        const [i0, i1, i2] = t;
        const a = sp[i0]!, b = sp[i1]!, c = sp[i2]!;
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (area >= -1e-9) continue; // back face (screen y points down, so front faces have negative area)
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(cell - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
        const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(cell - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, py = y + 0.5;
          const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
          const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = a[2] * w0 + b[2] * w1 + c[2] * w2;
          const di = y * cell + x;
          if (z <= depth[di]!) continue;
          depth[di] = z;
          const uv0 = m.uv[i0] ?? [0, 0], uv1 = m.uv[i1] ?? [0, 0], uv2 = m.uv[i2] ?? [0, 0];
          const u = uv0[0] * w0 + uv1[0] * w1 + uv2[0] * w2, v = uv0[1] * w0 + uv1[1] * w1 + uv2[1] * w2;
          const n = norm(add(add(mul(w.nrm[i0]!, w0), mul(w.nrm[i1]!, w1)), mul(w.nrm[i2]!, w2)));
          let sn = n;
          const ta = w.tan[i0];
          if (ta) {
            const tv = norm(add(add(mul([ta[0], ta[1], ta[2]], w0), mul([w.tan[i1]![0], w.tan[i1]![1], w.tan[i1]![2]], w1)), mul([w.tan[i2]![0], w.tan[i2]![1], w.tan[i2]![2]], w2)));
            const bt = mul(cross(n, tv), ta[3]);
            const nm = sampleRgb(tex.normal, u, v).map((q) => q * 2 - 1) as V3;
            sn = norm(add(add(mul(tv, nm[0]), mul(bt, nm[1])), mul(n, nm[2])));
          }
          const alb = sampleRgb(tex.color, u, v);
          const rough = sampleGrey(tex.roughness, u, v);
          const metal = sampleGrey(tex.metalness, u, v);
          const glow = tex.emissive ? sampleGrey(tex.emissive, u, v) : 0;
          const diff = Math.max(0, dot(sn, light)) * 0.95 + Math.max(0, dot(sn, fill)) * 0.25 + 0.22 + Math.max(0, sn[1]) * 0.08;
          const h = norm(add(light, fwd));
          const shin = lerp(90, 4, rough);
          const spec = Math.pow(Math.max(0, dot(sn, h)), shin) * lerp(0.6, 0.04, rough) * (1 + metal * 1.5);
          const rim = Math.pow(1 - Math.max(0, dot(sn, fwd)), 3) * 0.12;
          const col = alb.map((q) => {
            const d = q * diff * (1 - metal * 0.7);
            const s = spec * lerp(1, q * 1.4, metal);
            return Math.round(clamp01(Math.pow(clamp01(d + s + rim + q * glow * 1.2), 1 / 1.1)) * 255);
          });
          img.set([col[0]!, col[1]!, col[2]!, 255], ((oy + y) * W + ox + x) * 4);
        }
      }
    }
  });
  return encodePng(W, W, img);
}
