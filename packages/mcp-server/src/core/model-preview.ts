import { renderScene, type Material, type View } from "./icon-render.ts";
import { BASEPART_CLASSES, parseCFrameProp, parseVec3Prop, type RojoModelNode } from "./model3d.ts";
import { encodePng, newImage, toRgba8, type Image } from "./raster.ts";
import { custom, zones, type Solid } from "./sdf3.ts";

// Offline preview of a part-built model (ADR-039): every visible BasePart becomes a signed-distance shape placed by its
// CFrame, and the icon renderer (ADR-019) draws the whole model from four views on a grey backdrop, so a reviewer (the
// model-critic agent or a person) can look at the result without Studio. A spatial grid keeps models of hundreds of
// parts quick. It is a look check, not Studio: no decals, textures, particles, lights, terrain or real mesh surfaces.

/** The four views in sheet order (left to right, top to bottom). Roblox's front is -Z, the renderer's yaw 0 is +Z. */
export const MODEL_PREVIEW_VIEWS: readonly { name: string; view: View }[] = [
  { name: "front three-quarter", view: { yaw: 215, pitch: 22 } },
  { name: "back three-quarter", view: { yaw: 35, pitch: 22 } },
  { name: "front", view: { yaw: 180, pitch: 6 } },
  { name: "top", view: { yaw: 200, pitch: 68 } },
];

export interface ModelPreview {
  png: Buffer;
  width: number;
  height: number;
  views: string[];
  parts: number;
  notes: string[];
}

type M3 = number[][];
type V3 = [number, number, number];

interface Placed {
  d: (x: number, y: number, z: number) => number;
  lo: V3;
  hi: V3;
  mat: number;
}

const STONE = new Set(["Brick", "Cobblestone", "Concrete", "Granite", "Slate", "Basalt", "Rock", "Limestone", "Pavement", "Sandstone", "CrackedLava", "Asphalt", "Salt"]);
const SOFT = new Set(["Grass", "LeafyGrass", "Ground", "Mud", "Sand", "Snow", "Fabric", "Carpet", "Cardboard", "Leather", "Plaster", "Rubber"]);

/** A renderer material for a Roblox Material enum name and colour. */
function materialFor(name: string, color: string): Material {
  switch (name) {
    case "Neon":
      return { color, rough: 0.5, emit: 1.1 };
    case "ForceField":
      return { color, rough: 0.3, emit: 0.6 };
    case "Glass":
      return { color, rough: 0.05, coat: 1 };
    case "Ice":
    case "Glacier":
      return { color, rough: 0.15, coat: 0.6 };
    case "Foil":
      return { color, rough: 0.2, metal: 1 };
    case "Metal":
      return { color, rough: 0.38, metal: 0.9, tex: { kind: "brushed", scale: 6, amount: 0.12 } };
    case "DiamondPlate":
      return { color, rough: 0.45, metal: 0.85, tex: { kind: "spots", scale: 5, amount: 0.25 } };
    case "CorrodedMetal":
      return { color, rough: 0.75, metal: 0.5, tex: { kind: "spots", scale: 3, amount: 0.4 } };
    case "Wood":
      return { color, rough: 0.7, tex: { kind: "wood", scale: 1.2, amount: 0.3 } };
    case "WoodPlanks":
      return { color, rough: 0.72, tex: { kind: "stripes", scale: 1, amount: 0.25 } };
    case "Marble":
      return { color, rough: 0.3, coat: 0.3, tex: { kind: "grain", scale: 3, amount: 0.15 } };
    case "SmoothPlastic":
      return { color, rough: 0.35, coat: 0.15 };
    case "Plastic":
      return { color, rough: 0.55 };
    default:
      if (STONE.has(name)) return { color, rough: 0.85, tex: { kind: "grain", scale: 4, amount: 0.25 } };
      if (SOFT.has(name)) return { color, rough: 0.95, tex: { kind: "grain", scale: 6, amount: 0.18 } };
      return { color, rough: 0.5 };
  }
}

const enumOf = (v: unknown, dflt: string): string =>
  typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { Enum?: unknown }).Enum === "string" ? (v as { Enum: string }).Enum : dflt;

const hex = (c: readonly number[]): string =>
  "#" + c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 255).toString(16).padStart(2, "0")).join("");

/** The local signed distance of a part's shape (half sizes hx, hy, hz); any other shape is drawn as its box. */
function localShape(shape: string, hx: number, hy: number, hz: number): (x: number, y: number, z: number) => number {
  const boxD = (x: number, y: number, z: number, r: number): number => {
    const qx = Math.abs(x) - hx + r;
    const qy = Math.abs(y) - hy + r;
    const qz = Math.abs(z) - hz + r;
    const ox = Math.max(qx, 0);
    const oy = Math.max(qy, 0);
    const oz = Math.max(qz, 0);
    return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
  };
  // A hair of rounding catches a highlight on every edge, as Studio's lighting does on its bevel-free parts.
  const bevel = Math.min(0.03, 0.2 * Math.min(hx, hy, hz));
  if (shape === "Ball") {
    const r = Math.min(hx, hy, hz);
    return (x, y, z) => Math.sqrt(x * x + y * y + z * z) - r;
  }
  if (shape === "Cylinder") {
    const r = Math.min(hy, hz);
    return (x, y, z) => {
      const dr = Math.sqrt(y * y + z * z) - r;
      const dx = Math.abs(x) - hx;
      return Math.min(Math.max(dr, dx), 0) + Math.hypot(Math.max(dr, 0), Math.max(dx, 0));
    };
  }
  if (shape === "WedgePart") {
    // Full height at the back (+Z), down to the bottom edge at the front (-Z): the slope faces up and forward.
    const l = Math.hypot(hz, hy);
    const ny = hz / l;
    const nz = -hy / l;
    return (x, y, z) => Math.max(boxD(x, y, z, 0), y * ny + z * nz);
  }
  if (shape === "CornerWedgePart") {
    // Peak over the back-right corner (+X, +Z): two slopes falling to the front and to the left.
    const l = Math.hypot(hz, hy);
    const lx = Math.hypot(hx, hy);
    return (x, y, z) => Math.max(boxD(x, y, z, 0), (y * hz - z * hy) / l, (y * hx - x * hy) / lx);
  }
  return (x, y, z) => boxD(x, y, z, bevel);
}

/** World bounds of a box of half sizes h turned by rotation rows m around pos. */
function obb(pos: V3, m: M3, h: V3): [V3, V3] {
  const e: V3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) e[i] = Math.abs(m[i]![0]!) * h[0] + Math.abs(m[i]![1]!) * h[1] + Math.abs(m[i]![2]!) * h[2];
  return [
    [pos[0] - e[0], pos[1] - e[1], pos[2] - e[2]],
    [pos[0] + e[0], pos[1] + e[1], pos[2] + e[2]],
  ];
}

/** Collects every drawable part, its material index and what the preview leaves out. */
function collect(model: RojoModelNode, materials: Material[], notes: string[]): Placed[] {
  const placed: Placed[] = [];
  const matIndex = new Map<string, number>();
  let hidden = 0;
  let meshBoxes = 0;
  let seeThrough = 0;
  const unseen = new Map<string, number>();
  const visit = (n: RojoModelNode): void => {
    const cls = n.className;
    if (BASEPART_CLASSES.has(cls)) {
      const props = (n.properties ?? {}) as Record<string, unknown>;
      const transparency = typeof props.Transparency === "number" ? props.Transparency : 0;
      const size = parseVec3Prop(props.Size) ?? [4, 1, 2];
      if (transparency >= 0.95 || size.some((s) => !(s > 0))) {
        hidden += 1;
      } else {
        if (transparency > 0.05) seeThrough += 1;
        const { pos, mat } = parseCFrameProp(props.CFrame, props.Position);
        const material = enumOf(props.Material, "Plastic");
        const c = props.Color && typeof props.Color === "object" && Array.isArray((props.Color as { Color3?: unknown }).Color3) ? ((props.Color as { Color3: number[] }).Color3) : [163 / 255, 162 / 255, 165 / 255];
        const key = `${material}|${hex(c)}`;
        let mi = matIndex.get(key);
        if (mi === undefined) {
          mi = materials.length;
          matIndex.set(key, mi);
          materials.push(materialFor(material, hex(c)));
        }
        const isMesh = cls === "MeshPart" || n.attributes?.RGbloxMesh !== undefined || (n.children ?? []).some((k) => k.className === "SpecialMesh");
        if (isMesh) meshBoxes += 1;
        const shape = isMesh ? "Block" : cls === "Part" ? enumOf(props.Shape, "Block") : cls;
        const h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2];
        const local = localShape(shape, h[0], h[1], h[2]);
        const [r00, r01, r02] = mat[0]!;
        const [r10, r11, r12] = mat[1]!;
        const [r20, r21, r22] = mat[2]!;
        const [px, py, pz] = pos;
        // World to local is the transpose of the rotation; turning keeps distances, so the local distance is exact.
        const d = (x: number, y: number, z: number): number => {
          const dx = x - px;
          const dy = y - py;
          const dz = z - pz;
          return local(r00! * dx + r10! * dy + r20! * dz, r01! * dx + r11! * dy + r21! * dz, r02! * dx + r12! * dy + r22! * dz);
        };
        const [lo, hi] = obb(pos as V3, mat, h);
        placed.push({ d, lo, hi, mat: mi });
      }
    } else if (/Emitter$|Light$|^Decal$|^Texture$|^SurfaceGui$|^Beam$|^Trail$|^Fire$|^Smoke$|^Sparkles$|^Highlight$/.test(cls)) {
      unseen.set(cls, (unseen.get(cls) ?? 0) + 1);
    }
    for (const k of n.children ?? []) visit(k);
  };
  visit(model);
  if (hidden) notes.push(`${hidden} invisible part(s) (Transparency >= 0.95) left out.`);
  if (seeThrough) notes.push(`${seeThrough} see-through part(s) drawn solid.`);
  if (meshBoxes) notes.push(`${meshBoxes} mesh part(s) drawn as their bounding box: look at the mesh's own preview.png.`);
  if (unseen.size) notes.push(`Not drawn: ${[...unseen].map(([k, v]) => `${v} ${k}`).join(", ")}.`);
  return placed;
}

/** One solid for all parts: a uniform grid lists, per cell, the parts that can be nearest there. */
function gridSolid(parts: Placed[]): Solid {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i]!, p.lo[i]!);
      hi[i] = Math.max(hi[i]!, p.hi[i]!);
    }
  }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-3);
  const cell = ext / 24;
  const dims = [0, 1, 2].map((i) => Math.max(1, Math.ceil((hi[i]! - lo[i]!) / cell))) as V3;
  // Parts whose bounds come within `reach` of a cell are its candidates; any other part is at least `reach` away.
  const reach = cell;
  const cells: number[][] = Array.from({ length: dims[0] * dims[1] * dims[2] }, () => []);
  parts.forEach((p, k) => {
    const a = [0, 1, 2].map((i) => Math.max(0, Math.floor((p.lo[i]! - reach - lo[i]!) / cell)));
    const b = [0, 1, 2].map((i) => Math.min(dims[i]! - 1, Math.floor((p.hi[i]! + reach - lo[i]!) / cell)));
    for (let x = a[0]!; x <= b[0]!; x++) for (let y = a[1]!; y <= b[1]!; y++) for (let z = a[2]!; z <= b[2]!; z++) cells[(x * dims[1] + y) * dims[2] + z]!.push(k);
  });
  const gap2 = (p: Placed, x: number, y: number, z: number): number => {
    const gx = Math.max(p.lo[0] - x, 0, x - p.hi[0]);
    const gy = Math.max(p.lo[1] - y, 0, y - p.hi[1]);
    const gz = Math.max(p.lo[2] - z, 0, z - p.hi[2]);
    return gx * gx + gy * gy + gz * gz;
  };
  // Returns the nearest candidate's index (or -1) and its distance through `out`.
  const out = { d: 0 };
  const nearest = (x: number, y: number, z: number): number => {
    const qx = Math.min(Math.max(x, lo[0]), hi[0]);
    const qy = Math.min(Math.max(y, lo[1]), hi[1]);
    const qz = Math.min(Math.max(z, lo[2]), hi[2]);
    const g2 = (x - qx) ** 2 + (y - qy) ** 2 + (z - qz) ** 2;
    const ix = Math.min(dims[0] - 1, Math.floor((qx - lo[0]) / cell));
    const iy = Math.min(dims[1] - 1, Math.floor((qy - lo[1]) / cell));
    const iz = Math.min(dims[2] - 1, Math.floor((qz - lo[2]) / cell));
    // Outside the bounds by g, every non-candidate is at least sqrt(reach^2 + g^2) away (projection onto a box).
    let best = Math.sqrt(reach * reach + g2);
    let k = -1;
    for (const i of cells[(ix * dims[1] + iy) * dims[2] + iz]!) {
      const p = parts[i]!;
      const g = gap2(p, x, y, z);
      if (g > 0 && g >= best * best) continue;
      const v = p.d(x, y, z);
      if (v < best) {
        best = v;
        k = i;
      }
    }
    out.d = best;
    return k;
  };
  return zones(
    custom(
      (x, y, z) => {
        nearest(x, y, z);
        return out.d;
      },
      lo,
      hi,
    ),
    (x, y, z) => {
      const k = nearest(x, y, z);
      return k < 0 ? 0 : parts[k]!.mat;
    },
  );
}

/** The model's visible parts as one solid with its materials, and notes on what is left out. Throws without a visible part. */
export function modelSolid(model: RojoModelNode): { solid: Solid; materials: Material[]; notes: string[]; parts: number } {
  const materials: Material[] = [];
  const notes: string[] = [];
  const parts = collect(model, materials, notes);
  if (parts.length === 0) throw new Error("the model has no visible part to preview");
  return { solid: gridSolid(parts), materials, notes, parts: parts.length };
}

/** Lays a premultiplied cut-out over a soft vertical gradient (lighter at the top) at (x0, y0). */
function over(sheet: Image, img: Image, x0: number, y0: number): void {
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const s = (y * img.w + x) * 4;
      const d = ((y + y0) * sheet.w + x + x0) * 4;
      const a = img.px[s + 3]!;
      for (let c = 0; c < 3; c++) sheet.px[d + c] = img.px[s + c]! + sheet.px[d + c]! * (1 - a);
    }
  }
}

/**
 * Renders the model's visible parts from the four MODEL_PREVIEW_VIEWS into a 2x2 PNG contact sheet, `cell` pixels a
 * view. Deterministic: the same model gives the same bytes. Throws when the model has no visible part.
 */
export function renderModelPreview(model: RojoModelNode, opts: { cell?: number } = {}): ModelPreview {
  const cell = Math.max(96, Math.min(768, Math.round(opts.cell ?? 384)));
  const { solid, materials, notes, parts } = modelSolid(model);
  const sheet = newImage(cell * 2, cell * 2);
  for (let y = 0; y < sheet.h; y++) {
    const t = y / (sheet.h - 1);
    const v = 0.36 - 0.16 * t;
    for (let x = 0; x < sheet.w; x++) {
      const i = (y * sheet.w + x) * 4;
      sheet.px[i] = v;
      sheet.px[i + 1] = v + 0.01;
      sheet.px[i + 2] = v + 0.03;
      sheet.px[i + 3] = 1;
    }
  }
  MODEL_PREVIEW_VIEWS.forEach(({ view }, i) => {
    const img = renderScene({ solid, materials, view, neutral: true }, cell, { fill: 0.84 });
    over(sheet, img, (i % 2) * cell, Math.floor(i / 2) * cell);
  });
  notes.push("Offline look check, not Studio: lighting, post effects and real materials differ; verify in Studio.");
  return { png: encodePng(sheet.w, sheet.h, toRgba8(sheet)), width: sheet.w, height: sheet.h, views: MODEL_PREVIEW_VIEWS.map((v) => v.name), parts, notes };
}
