/**
 * Generated VFX meshes (ADR-032): swirl bands and a tornado funnel as deterministic OBJ files, uploaded once by the
 * owner and recorded like the generated texture sheets of ADR-016. A `mesh` emitter shows a recorded mesh through a
 * SpecialMesh, textured with the `swoosh` sheet when that is recorded, and the `spin` timeline event turns it.
 *
 * Every mesh is double-sided (each triangle twice, once per winding), because a SpecialMesh has no DoubleSided
 * property and a swirl is seen from inside and outside. UV u runs along a band (0 at the tail, 1 at the head) and v
 * across it (0 bottom, 1 top), the layout of the `swoosh` sheet. Native size: 1 stud across, so SpecialMesh.Scale is
 * the size in studs (a drill is 1 stud long and 1 across).
 */
import { createHash } from "node:crypto";

export type GenMeshName = "swirl" | "tornado" | "crescent" | "vortex" | "shock-ring" | "drill" | "strokes" | "dome" | "orbit-ring";
type V3 = [number, number, number];

export interface MeshData {
  positions: V3[];
  normals: V3[];
  uvs: Array<[number, number]>;
  /** Triangles as vertex indices (position, normal and uv share the index). */
  triangles: Array<[number, number, number]>;
}

export interface GenMeshDef {
  description: string;
  /** Where the mesh's origin sits: the band's centre, or the funnel's tip on the ground. */
  origin: "center" | "bottom";
  build: () => MeshData;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * A band swept along a path: `at(s)` gives the centre, the across direction (unit) and the half width at s in [0,1].
 * Three rows across, the middle one pushed out along the surface normal by `bulge` of the half width, so the band is
 * slightly curved instead of flat. Appends both windings to `m`.
 */
function sweep(m: MeshData, steps: number, at: (s: number) => { c: V3; across: V3; hw: number }, bulge: number): void {
  const rows = [0, 0.5, 1];
  const grid: V3[][] = [];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const { c, across, hw } = at(s);
    const ahead = at(Math.min(1, s + 1e-3)).c;
    const behind = at(Math.max(0, s - 1e-3)).c;
    const n = norm(cross(sub(ahead, behind), across));
    grid.push(rows.map((k) => add(add(c, mul(across, (k - 0.5) * 2 * hw)), mul(n, (k === 0.5 ? bulge : 0) * hw))));
  }
  for (const side of [1, -1]) {
    const base = m.positions.length;
    for (let i = 0; i <= steps; i++) {
      for (let r = 0; r < rows.length; r++) {
        const p = grid[i]![r]!;
        const du = sub(grid[Math.min(steps, i + 1)]![r]!, grid[Math.max(0, i - 1)]![r]!);
        const dv = sub(grid[i]![Math.min(2, r + 1)]!, grid[i]![Math.max(0, r - 1)]!);
        m.positions.push(p);
        m.normals.push(mul(norm(cross(du, dv)), side));
        m.uvs.push([i / steps, rows[r]!]);
      }
    }
    for (let i = 0; i < steps; i++) {
      for (let r = 0; r + 1 < rows.length; r++) {
        const a = base + i * 3 + r;
        const b = base + (i + 1) * 3 + r;
        const quad: Array<[number, number, number]> = [
          [a, b, b + 1],
          [a, b + 1, a + 1],
        ];
        for (const [x, y, z] of quad) m.triangles.push(side === 1 ? [x, y, z] : [x, z, y]);
      }
    }
  }
}

const empty = (): MeshData => ({ positions: [], normals: [], uvs: [], triangles: [] });

/** Seeded random numbers in [0, 1), so strand layouts are the same on every run. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Half width that grows from a point at the tail and narrows to a point at the head. */
const taper = (s: number, peak = 0.7): number => Math.sin(Math.PI * (s < peak ? (s / peak) * 0.5 : 0.5 + ((s - peak) / (1 - peak)) * 0.5)) ** 0.8 + 0.02;

export const GEN_MESHES: Record<GenMeshName, GenMeshDef> = {
  swirl: {
    description:
      "A swirl band: 1.3 turns spiralling outward to a 1-stud diameter and rising slightly, its top edge flared out like a funnel strip, thin at the tail and full at the head. Several at different heights, spun in opposite directions, make a vortex around a character.",
    origin: "center",
    build: () => {
      const m = empty();
      const turns = 1.3;
      sweep(
        m,
        120,
        (s) => {
          const th = s * turns * Math.PI * 2;
          const out: V3 = [Math.cos(th), 0, Math.sin(th)];
          const r = 0.5 * (0.7 + 0.3 * s) - 0.04;
          const hw = 0.11 * Math.sin((Math.min(1, s / 0.85) * Math.PI) / 2) ** 1.4 * (1 - 0.55 * smooth(0.9, 1, s)) + 0.004;
          // The across direction leans outward, so the band opens upward like a shallow funnel.
          return { c: add(mul(out, r), [0, -0.07 + 0.14 * s, 0]), across: norm(add([0, 1, 0], mul(out, 0.45))), hw };
        },
        0.18,
      );
      return m;
    },
  },
  tornado: {
    description:
      "A tornado funnel: three bands winding 1.6 turns up a cone from a narrow tip at the ground to a 1-stud top 1.6 studs up, widening as they rise, with gaps between them for lightning and debris to show through.",
    origin: "bottom",
    build: () => {
      const m = empty();
      const height = 1.6;
      const turns = 1.6;
      const radius = (s: number): number => 0.06 + 0.44 * s ** 1.35;
      for (let j = 0; j < 3; j++) {
        const phase = (j * Math.PI * 2) / 3;
        sweep(
          m,
          140,
          (s) => {
            const th = phase + s * turns * Math.PI * 2;
            const out: V3 = [Math.cos(th), 0, Math.sin(th)];
            const slope = (radius(Math.min(1, s + 1e-3)) - radius(Math.max(0, s - 1e-3))) / (2e-3 * height);
            const hw = (0.045 + 0.13 * s) * smooth(0, 0.1, s) * (1 - 0.45 * smooth(0.9, 1, s)) + 0.004;
            // Across runs up the cone's surface (its generatrix), so a band hugs the funnel.
            return { c: add(mul(out, radius(s)), [0, height * s, 0]), across: norm(add([0, 1, 0], mul(out, slope))), hw };
          },
          0.2,
        );
      }
      return m;
    },
  },
  crescent: {
    description:
      "A crescent blade: a 160-degree arc standing upright, 1 stud tall, its outer edge (the bright edge of the swoosh sheet) bulging toward -Z, the sheet trailing back to points at both tips and slightly cupped. The flying slash wave: launch it with VfxPlayer.projectile, or roll it flat with angles [0, 0, 90].",
    origin: "center",
    build: () => {
      const m = empty();
      const span = (80 * Math.PI) / 180;
      sweep(
        m,
        96,
        (s) => {
          const phi = (s * 2 - 1) * span;
          const out: V3 = [0, Math.sin(phi), -Math.cos(phi)];
          const depth = 0.4 * Math.cos((phi / span) * (Math.PI / 2)) ** 0.75 + 0.01;
          // Outer edge on a 0.5 radius; the band's centre sits half its depth inside it.
          const edge = mul(out, 0.5);
          return { c: add(add(edge, mul(out, -depth / 2)), [0, 0, 0.29]), across: out, hw: depth / 2 };
        },
        0.35,
      );
      return m;
    },
  },
  vortex: {
    description:
      "A flat vortex of seven tapered strokes spiralling inward on a 1-stud disc, each with its own radius, length and turn: a ground whirlpool, a portal, or (stood up with angles [-90, 0, 0]) a swirl at a thrust's tip.",
    origin: "center",
    build: () => {
      const m = empty();
      const rnd = seeded(61);
      for (let j = 0; j < 7; j++) {
        const phase = (j / 7) * Math.PI * 2 + rnd() * 0.5;
        const outer = 0.36 + 0.14 * rnd();
        const turns = 0.45 + 0.35 * rnd();
        const width = 0.035 + 0.035 * rnd();
        const lift = 0.04 * (rnd() - 0.5);
        sweep(
          m,
          56,
          (s) => {
            const th = phase + s * turns * Math.PI * 2;
            const out: V3 = [Math.cos(th), 0, Math.sin(th)];
            return { c: add(mul(out, outer * (1 - 0.68 * s)), [0, lift + 0.03 * s, 0]), across: norm(add(out, [0, 0.25, 0])), hw: width * taper(s) * (1 - 0.4 * s) };
          },
          0.15,
        );
      }
      return m;
    },
  },
  "shock-ring": {
    description: "A thin ring band 1 stud across, standing like a short cylinder wall with a slight outward flare: shock rings popping along a dash (stand it up with angles [-90, 0, 0]) or pulses on the ground.",
    origin: "center",
    build: () => {
      const m = empty();
      sweep(
        m,
        96,
        (s) => {
          const th = s * Math.PI * 2;
          const out: V3 = [Math.cos(th), 0, Math.sin(th)];
          return { c: mul(out, 0.48), across: norm(add([0, 1, 0], mul(out, 0.3))), hw: 0.06 };
        },
        0.25,
      );
      return m;
    },
  },
  drill: {
    description:
      "A drill: four strands twisting 1.25 turns around a spindle 1 stud long (+Y, tail at the origin) and up to 1 stud across, fat behind the middle and sharp at the tip, nearly closing into a solid lens. Point it forward with angles [-90, 0, 0]; spin turns it about its length.",
    origin: "bottom",
    build: () => {
      const m = empty();
      const radius = (y: number): number => 0.5 * Math.sin(Math.PI * Math.min(1, y * 0.95 + 0.03)) ** 0.85 * (1 - 0.3 * y) + 0.005;
      for (let j = 0; j < 4; j++) {
        const phase = (j * Math.PI) / 2;
        const point = (y: number): V3 => {
          const th = phase + y * 1.25 * Math.PI * 2;
          return [Math.cos(th) * radius(y), y, Math.sin(th) * radius(y)];
        };
        sweep(
          m,
          90,
          (y) => {
            const p = point(y);
            const t = norm(sub(point(Math.min(1, y + 1e-3)), point(Math.max(0, y - 1e-3))));
            const n = norm([p[0], 0, p[2]]);
            // Across the strand within the spindle's surface.
            return { c: p, across: norm(cross(n, t)), hw: 0.62 * radius(y) * (0.4 + 0.6 * Math.sin(Math.PI * y) ** 0.5) };
          },
          0.15,
        );
      }
      return m;
    },
  },
  strokes: {
    description:
      "A claw slash of seven thin strokes on concentric 110-150 degree arcs, flat in the XZ plane, 1 stud across, ahead of the origin (-Z), stacked a little in height: spin it about Y for a sweeping horizontal slash, or stand it up with angles [0, 0, 90].",
    origin: "center",
    build: () => {
      const m = empty();
      const rnd = seeded(67);
      for (let j = 0; j < 7; j++) {
        const r = 0.3 + 0.2 * (j / 6) + 0.02 * (rnd() - 0.5);
        const span = ((110 + 40 * rnd()) * Math.PI) / 180;
        const start = -Math.PI / 2 - span / 2 + 0.3 * (rnd() - 0.5);
        const width = 0.02 + 0.03 * rnd();
        const y = 0.12 * (rnd() - 0.5);
        sweep(
          m,
          48,
          (s) => {
            const th = start + s * span;
            const out: V3 = [Math.cos(th), 0, Math.sin(th)];
            return { c: add(mul(out, r), [0, y, 0]), across: norm(add(out, [0, 0.35, 0])), hw: width * taper(s, 0.75) };
          },
          0.12,
        );
      }
      return m;
    },
  },
  dome: {
    description: "A hemisphere 1 stud across standing on the origin (480 triangles, both windings): an expanding shock dome over a ground impact when its Scale is tweened. U runs around, V from the rim (0) to the crown (1).",
    origin: "bottom",
    build: () => {
      const m = empty();
      const seg = 20;
      const rings = 6;
      for (const side of [1, -1]) {
        const base = m.positions.length;
        for (let r = 0; r <= rings; r++) {
          const phi = (r / rings) * (Math.PI / 2);
          for (let i = 0; i <= seg; i++) {
            const th = (i / seg) * Math.PI * 2;
            const n: V3 = [Math.cos(phi) * Math.cos(th), Math.sin(phi), Math.cos(phi) * Math.sin(th)];
            m.positions.push(mul(n, 0.5));
            m.normals.push(mul(n, side));
            m.uvs.push([i / seg, r / rings]);
          }
        }
        for (let r = 0; r < rings; r++) {
          for (let i = 0; i < seg; i++) {
            const a = base + r * (seg + 1) + i;
            const b = a + seg + 1;
            const quad: Array<[number, number, number]> = [
              [a, b, a + 1],
              [a + 1, b, b + 1],
            ];
            for (const [x, y, z] of quad) m.triangles.push(side === 1 ? [x, y, z] : [x, z, y]);
          }
        }
      }
      return m;
    },
  },
  "orbit-ring": {
    description:
      "An astrolabe ring 1 stud across, flat in the XZ plane: three 100-degree arcs with 20-degree gaps, each a thin band ridged along its middle so it reads edge-on (624 triangles). The gaps make a spin about Y visible: tilt it with angles for orbital arcs, or lay it on the ground as a rotating seal.",
    origin: "center",
    build: () => {
      const m = empty();
      for (let k = 0; k < 3; k++) {
        const start = (k * 120 * Math.PI) / 180;
        const span = (100 * Math.PI) / 180;
        sweep(
          m,
          26,
          (s) => {
            const th = start + s * span;
            const out: V3 = [Math.cos(th), 0, Math.sin(th)];
            return { c: mul(out, 0.465), across: norm(add(out, [0, 0.35, 0])), hw: 0.035 };
          },
          0.6,
        );
      }
      return m;
    },
  },
};


export const GEN_MESH_NAMES = Object.keys(GEN_MESHES) as GenMeshName[];

const memo = new Map<GenMeshName, MeshData>();

export function genMesh(name: GenMeshName): MeshData {
  const def = GEN_MESHES[name];
  if (!def) throw new Error(`unknown generated mesh ${String(name)} (${GEN_MESH_NAMES.join(", ")})`);
  let m = memo.get(name);
  if (!m) {
    m = def.build();
    memo.set(name, m);
  }
  return m;
}

/** Axis-aligned bounds of a mesh. */
export function meshBounds(m: MeshData): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of m.positions) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, p[k]!);
      max[k] = Math.max(max[k]!, p[k]!);
    }
  }
  return { min, max };
}

const f5 = (n: number): string => {
  const s = n.toFixed(5);
  return s === "-0.00000" ? "0.00000" : s;
};

/** Wavefront OBJ text, byte-for-byte the same on every run. */
export function meshObj(name: GenMeshName): string {
  const m = genMesh(name);
  const lines = [`# RGblox generated VFX mesh "${name}" (ADR-032). 1 unit = 1 stud; SpecialMesh.Scale sets the size.`, `o ${name}`];
  for (const p of m.positions) lines.push(`v ${p.map(f5).join(" ")}`);
  for (const t of m.uvs) lines.push(`vt ${f5(t[0])} ${f5(t[1])}`);
  for (const n of m.normals) lines.push(`vn ${n.map(f5).join(" ")}`);
  for (const tri of m.triangles) lines.push(`f ${tri.map((i) => `${i + 1}/${i + 1}/${i + 1}`).join(" ")}`);
  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------------------------------------------
// Manifest and recording (the texture-sheet pattern of ADR-016)

export const MESH_FORMAT = "rgblox-vfx-meshes/1";

export interface MeshEntry {
  file: string;
  vertices: number;
  triangles: number;
  /** Bounding size in studs at scale 1. */
  size: V3;
  /** sha256 of the OBJ file. */
  obj: string;
  /** The uploaded mesh id, kept only while `recordedObj` equals `obj`. */
  asset?: string;
  recordedObj?: string;
}

export interface MeshManifest {
  format: typeof MESH_FORMAT;
  meshes: Partial<Record<GenMeshName, MeshEntry>>;
}

const sha256 = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");
const r4 = (n: number): number => Math.round(n * 10_000) / 10_000;

/** Every mesh's OBJ with its manifest; ids from `previous` survive only for unchanged files. */
export function renderMeshSet(previous?: MeshManifest): { manifest: MeshManifest; files: Record<GenMeshName, string>; dropped: GenMeshName[] } {
  const manifest: MeshManifest = { format: MESH_FORMAT, meshes: {} };
  const files = {} as Record<GenMeshName, string>;
  const dropped: GenMeshName[] = [];
  for (const name of GEN_MESH_NAMES) {
    const obj = meshObj(name);
    const m = genMesh(name);
    const b = meshBounds(m);
    const entry: MeshEntry = { file: `${name}.obj`, vertices: m.positions.length, triangles: m.triangles.length, size: [r4(b.max[0] - b.min[0]), r4(b.max[1] - b.min[1]), r4(b.max[2] - b.min[2])], obj: sha256(obj) };
    const old = previous?.meshes[name];
    if (old?.asset) {
      if (old.recordedObj === entry.obj) {
        entry.asset = old.asset;
        entry.recordedObj = entry.obj;
      } else dropped.push(name);
    }
    manifest.meshes[name] = entry;
    files[name] = obj;
  }
  return { manifest, files, dropped };
}

/** Records the uploaded mesh id of one OBJ; the file must be the one the manifest describes. */
export function recordMesh(manifest: MeshManifest, name: GenMeshName, obj: Uint8Array | string, id: string): MeshManifest {
  const entry = manifest.meshes[name];
  if (!entry) throw new Error(`the manifest has no mesh ${name}; write the meshes first`);
  const m = /^(?:rbxassetid:\/\/)?(\d{1,20})$/.exec(String(id).trim());
  if (!m || /^0+$/.test(m[1]!)) throw new Error(`not an asset id: ${JSON.stringify(id)} (expected rbxassetid://<number> of the uploaded mesh)`);
  if (sha256(obj) !== entry.obj) throw new Error(`${name}.obj does not match its manifest (write it again, upload the new file, then record its id)`);
  return { ...manifest, meshes: { ...manifest.meshes, [name]: { ...entry, asset: `rbxassetid://${m[1]}`, recordedObj: entry.obj } } };
}

/** The meshes whose recorded id still matches their file: name to mesh id. */
export function generatedMeshes(manifest: MeshManifest | undefined): Partial<Record<GenMeshName, string>> {
  const out: Partial<Record<GenMeshName, string>> = {};
  for (const name of GEN_MESH_NAMES) {
    const e = manifest?.meshes[name];
    if (e?.asset && e.recordedObj === e.obj) out[name] = e.asset;
  }
  return out;
}
