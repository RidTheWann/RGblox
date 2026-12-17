/**
 * AF-MAT-01, the AETHERFORGE twelve-material PBR library (ADR-051): the canonical spec table of the Phase 2 handoff
 * (base colours, metallic and roughness ranges, surface detail) and one procedural `MaterialFn` that bakes each
 * material, keyed by the material name `M01`..`M12` on a primitive. Detail is authored here, never sliced from the
 * reference boards. Colour is sRGB with a subtle ambient occlusion folded into crevices (Roblox has no AO slot);
 * roughness, metalness and the emissive mask are linear; relief goes to the OpenGL normal map through `height`.
 * Only M07, M09 and M11 emit, and only in veins, grooves and conduit floors.
 */
import { clamp01, cross, dot, fbm, hashInt, lerp, norm, smoothstep, type SampleCtx, type SurfaceSample, type V3 } from "./hifi-mesh.ts";

export const AF_MATERIAL_IDS = ["M01", "M02", "M03", "M04", "M05", "M06", "M07", "M08", "M09", "M10", "M11", "M12"] as const;
export type AfMaterialId = (typeof AF_MATERIAL_IDS)[number];

export interface AfMaterialSpec {
  name: string;
  /** Base colour (sRGB hex) and the named accents of the spec. */
  base: string;
  accents: Record<string, string>;
  /** Metallic and roughness ranges of the spec; every baked texel stays inside them. */
  metal: [number, number];
  rough: [number, number];
  emissive: boolean;
  detail: string;
}

/** The AF-MAT-01 table of the AETHERFORGE Phase 2 handoff, values as specified. */
export const AF_MATERIALS: Record<AfMaterialId, AfMaterialSpec> = {
  M01: { name: "Forged Obsidian Metal", base: "#12151B", accents: { edge: "#262C36" }, metal: [0.55, 0.75], rough: [0.34, 0.62], emissive: false, detail: "hammered bevel planes, volcanic micro-pitting, chamfers" },
  M02: { name: "Brushed Titanium", base: "#9EA4AC", accents: {}, metal: [0.92, 0.98], rough: [0.24, 0.36], emissive: false, detail: "directional brushed grain, fine streak normals" },
  M03: { name: "Polished Champagne Gold", base: "#D4B26F", accents: { recess: "#6E5830" }, metal: [0.95, 1], rough: [0.18, 0.3], emissive: false, detail: "engraved scrollwork filigree, wear smudges" },
  M04: { name: "Ancient Bronze", base: "#7E6346", accents: { patina: "#3C534E" }, metal: [0.15, 0.85], rough: [0.32, 0.78], emissive: false, detail: "worn raised ridges, verdigris and oxidised pits in recesses" },
  M05: { name: "Black Ceramic", base: "#14181F", accents: {}, metal: [0, 0], rough: [0.1, 0.22], emissive: false, detail: "smooth tiles, razor panel seams" },
  M06: { name: "Dragon Scales", base: "#1F242C", accents: { crevice: "#0E1116" }, metal: [0, 0.08], rough: [0.42, 0.82], emissive: false, detail: "overlapping diamond scales along the limb flow, keratin striations" },
  M07: { name: "Magical Sapphire Crystal", base: "#10254C", accents: { vein: "#00F0FF" }, metal: [0, 0], rough: [0.06, 0.16], emissive: true, detail: "cleaved facets, luminous fracture veins in the emissive mask" },
  M08: { name: "Weathered Basalt Stone", base: "#2B2F36", accents: { dust: "#484B50" }, metal: [0, 0], rough: [0.74, 0.92], emissive: false, detail: "stepped masonry, edge chips, porous surface" },
  M09: { name: "Enchanted Wood", base: "#2B211B", accents: { veinViolet: "#8B2EF5", veinCyan: "#00F0FF" }, metal: [0, 0], rough: [0.56, 0.74], emissive: true, detail: "ironwood knots, grain ridges, emission only in hairline grooves" },
  M10: { name: "Frosted Glass", base: "#AEB8C2", accents: { tint: "#D8E4EE" }, metal: [0, 0], rough: [0.08, 0.52], emissive: false, detail: "frosted faces (0.38-0.52), polished bevels (0.08); MeshPart Transparency 0.45-0.65" },
  M11: { name: "Energy-Infused Metal", base: "#181D24", accents: { trim: "#D4B26F", core: "#00F0FF", coreAlt: "#8B2EF5" }, metal: [0, 0.85], rough: [0.28, 0.44], emissive: true, detail: "recessed conduits, gold clamps, strictly binary emission on the channel floor" },
  M12: { name: "Premium Leather", base: "#231D19", accents: { stitch: "#B8965A" }, metal: [0, 0.2], rough: [0.64, 0.84], emissive: false, detail: "pebbled grain, creases, stitched seams" },
};

export const isAfMaterial = (mat: string): mat is AfMaterialId => (AF_MATERIAL_IDS as readonly string[]).includes(mat);

const hex = (h: string): V3 => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const shade = (c: V3, k: number): V3 => [clamp01(c[0] * k), clamp01(c[1] * k), clamp01(c[2] * k)];
const luma = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const frac = (x: number): number => x - Math.floor(x);
const f3 = (p: V3, f: number, oct: number, seed: number): number => fbm(p[0] * f, p[1] * f, p[2] * f, oct, seed);

/**
 * PBR albedo floor of the map QA (ADR-039): non-metal texels stay at or above 10 % luma, so the spec's near-black
 * bases (M01, M05, M06 crevices) are lifted by at most a few sRGB steps, hue kept. Depth reads from the normal map.
 */
const LUMA_FLOOR = 0.102;
const floorLuma = (c: V3): V3 => {
  const l = luma(c);
  return l >= LUMA_FLOOR ? c : l <= 0 ? [LUMA_FLOOR, LUMA_FLOOR, LUMA_FLOOR] : shade(c, LUMA_FLOOR / l);
};

/** Planar coordinates on the face a normal points along (box projection), in studs. */
function planar(p: V3, n: V3): [number, number] {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  if (ay >= ax && ay >= az) return [p[0], p[2]];
  if (ax >= az) return [p[2], p[1]];
  return [p[0], p[1]];
}

/** Flow coordinates: along the grain and across it in the surface plane. */
function flow(c: SampleCtx): [number, number] {
  const g = c.grain;
  let t = cross(c.n, g);
  if (dot(t, t) < 1e-6) t = cross(c.n, [0.31, 0.83, 0.47]);
  return [dot(c.p, g), dot(c.p, norm(t))];
}

/** 2D cellular noise: nearest and second-nearest feature distances, nearest cell id and the offset to its point. */
function cells(u: number, v: number, seed: number): { f1: number; f2: number; id: number; dx: number; dy: number } {
  const iu = Math.floor(u), iv = Math.floor(v);
  let f1 = 9, f2 = 9, id = 0, dx = 0, dy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = iu + i, cy = iv + j;
    const px = cx + 0.15 + 0.7 * hashInt(cx, cy, 1, seed), py = cy + 0.15 + 0.7 * hashInt(cx, cy, 2, seed);
    const d = Math.hypot(px - u, py - v);
    if (d < f1) { f2 = f1; f1 = d; id = hashInt(cx, cy, 3, seed); dx = px - u; dy = py - v; } else if (d < f2) f2 = d;
  }
  return { f1, f2, id, dx, dy };
}

/** Convex edge wear: 1 on an edge, 0 from about 0.05 stud in. */
const edgeWear = (c: SampleCtx): number => 1 - smoothstep(0.004, 0.05, c.edge);
/** Subtle ambient occlusion for the colour map: up to 22 % darker in crevices (cavity 0..1). */
const ao = (col: V3, cavity: number): V3 => shade(col, 1 - 0.22 * clamp01(cavity));

function out(id: AfMaterialId, col: V3, rough: number, metal: number, height: number, emissive = 0): SurfaceSample {
  const s = AF_MATERIALS[id];
  const m = Math.min(s.metal[1], Math.max(s.metal[0], metal));
  const color = m <= 0.78 ? floorLuma(col) : col;
  const r = Math.min(s.rough[1], Math.max(s.rough[0], rough));
  return emissive > 0 ? { color, roughness: r, metalness: m, height, emissive: clamp01(emissive) } : { color, roughness: r, metalness: m, height };
}

function m01(c: SampleCtx): SurfaceSample {
  const [u, v] = planar(c.p, c.n);
  const wear = edgeWear(c);
  // Hammered planes: shallow cupped facets that catch light in steps.
  const h = cells(u * 3.6, v * 3.6, 101);
  const facet = h.f1 * h.f1;
  const facetEdge = 1 - smoothstep(0.0, 0.06, h.f2 - h.f1);
  const pits = smoothstep(0.68, 0.84, f3(c.p, 38, 3, 103));
  const grain = f3(c.p, 9, 4, 105);
  let col = mix(hex("#12151B"), hex("#1C2029"), grain * 0.5 + h.id * 0.5);
  // Hammer-struck ridges between facets and the chamfers burnish toward the spec's edge tone.
  col = mix(col, hex("#262C36"), clamp01(smoothstep(0.1, 0.9, wear) + facetEdge * 0.6));
  col = ao(col, pits * 0.9);
  const rough = lerp(lerp(0.44, 0.58, h.id), 0.62, pits) - wear * 0.2 - facetEdge * 0.1;
  const metal = lerp(0.62, 0.55, pits) + wear * 0.13 + facetEdge * 0.08 + h.id * 0.04;
  return out("M01", col, rough, metal, -facet * 0.03 - pits * 0.004 - wear * 0.004 + (grain - 0.5) * 0.002);
}

function m02(c: SampleCtx): SurfaceSample {
  const [a, x] = flow(c);
  // Brushed: fine streaks across the grain, stretched far along it.
  const streak = fbm(x * 140, a * 2.2, 0.5, 3, 111);
  const band = fbm(x * 9, a * 0.6, 1.5, 3, 113);
  const wear = edgeWear(c);
  const col = mix(shade(hex("#9EA4AC"), 0.94 + band * 0.08), hex("#B9BEC5"), wear * 0.6);
  return out("M02", mix(col, shade(col, 0.9), smoothstep(0.55, 0.8, streak) * 0.5), 0.26 + streak * 0.1 - wear * 0.02, 0.95 + band * 0.03, (streak - 0.5) * 0.0016);
}

function m03(c: SampleCtx): SurfaceSample {
  const [u, v] = planar(c.p, c.n);
  // Engraved scrollwork: a field of curls (spirals alternating in hand, cell by cell) cut as hairline grooves into a
  // polished field, with an engraved frame line a little in from every edge; the bevels stay plain.
  const T = 0.34;
  const iu = Math.floor(u / T), iv = Math.floor(v / T);
  const du = u / T - iu - 0.5, dv = v / T - iv - 0.5;
  const hand = (iu + iv) % 2 === 0 ? 1 : -1;
  const r = Math.hypot(du, dv), th = Math.atan2(dv, du) * hand;
  const spiral = Math.abs(frac(r * 5.2 - th / (2 * Math.PI)) - 0.5) / 5.2;
  const curl = (1 - smoothstep(0.012, 0.026, spiral)) * (1 - smoothstep(0.4, 0.46, r));
  const frame = 1 - smoothstep(0.006, 0.014, Math.abs(c.edge - 0.1));
  const field = smoothstep(0.13, 0.17, c.edge);
  const groove = clamp01(curl * field + frame);
  const smudge = f3(c.p, 3.2, 3, 121);
  const wear = edgeWear(c);
  let col = mix(hex("#D4B26F"), hex("#E2C485"), wear * 0.7 + smudge * 0.15);
  col = mix(col, hex("#6E5830"), groove * 0.85);
  return out("M03", col, lerp(0.18, 0.3, smoothstep(0.4, 0.75, smudge)) + groove * 0.06, 1 - groove * 0.05, -groove * 0.006 + (smudge - 0.5) * 0.001 - wear * 0.003);
}

function m04(c: SampleCtx): SurfaceSample {
  const relief = f3(c.p, 9, 4, 131);
  const pits = smoothstep(0.66, 0.82, f3(c.p, 30, 3, 133));
  const wear = edgeWear(c);
  const raised = smoothstep(0.5, 0.7, relief);
  // Verdigris settles in the low ground and the pits; ridges and edges are rubbed back to bright bronze.
  const patina = clamp01(smoothstep(0.42, 0.28, relief) + pits * 0.7) * (1 - wear);
  const bronze = mix(hex("#7E6346"), hex("#93785A"), clamp01(raised * 0.6 + wear * 0.8));
  const col = mix(bronze, ao(mix(hex("#3C534E"), hex("#4E6A60"), f3(c.p, 14, 2, 135)), pits), patina);
  return out("M04", col, lerp(lerp(0.4, 0.32, raised + wear), 0.78, patina), lerp(0.85, 0.15, patina), (relief - 0.5) * 0.014 - pits * 0.004);
}

function m05(c: SampleCtx): SurfaceSample {
  const [u, v] = planar(c.p, c.n);
  const T = 0.5;
  const du = Math.abs(frac(u / T + 0.5) - 0.5) * T, dv = Math.abs(frac(v / T + 0.5) - 0.5) * T;
  const seam = 1 - smoothstep(0.004, 0.011, Math.min(du, dv));
  const tile = hashInt(Math.floor(u / T + 0.5), Math.floor(v / T + 0.5), 0, 141);
  const smudge = smoothstep(0.55, 0.85, f3(c.p, 4, 3, 143));
  const col = ao(shade(hex("#14181F"), 0.97 + tile * 0.06), seam);
  return out("M05", col, 0.1 + tile * 0.03 + smudge * 0.05 + seam * 0.12, 0, -seam * 0.008);
}

function m06(c: SampleCtx): SurfaceSample {
  const [a, x] = flow(c);
  const R = 0.13;
  // Overlapping scales in offset rows along the flow, free edges pointing down it; the row above covers the root of
  // the row below, as on a limb. The visible scale is the uppermost one whose disc holds the point.
  let d = 1, rise = 0, id = 0;
  const j0 = Math.floor(a / R);
  for (let j = j0 + 2; j >= j0 - 1; j--) {
    const off = j % 2 ? R : 0;
    const cx = Math.round((x - off) / (2 * R)) * 2 * R + off, ca = j * R;
    const dd = Math.hypot(x - cx, (a - ca) * 1.25) / (R * 1.2);
    if (dd < 1 && a <= ca) { d = dd; rise = clamp01((ca - a) / (R * 0.96)); id = hashInt(Math.round(cx / R), j, 0, 151); break; }
  }
  const crown = 1 - smoothstep(0.35, 1, d);
  const fold = smoothstep(0.82, 1, d);
  const stri = 0.5 + 0.5 * Math.sin(x * 260 + f3(c.p, 20, 2, 153) * 6);
  let col = mix(hex("#0E1116"), mix(hex("#1F242C"), hex("#2A313B"), crown * 0.6 + id * 0.4), 1 - fold);
  col = shade(col, 1 - stri * 0.05);
  return out("M06", ao(col, fold), lerp(0.82, 0.42, crown) + stri * 0.04, crown * 0.08, rise * 0.018 + crown * 0.006 + stri * 0.0008 - fold * 0.006);
}

function m07(c: SampleCtx): SurfaceSample {
  const [u, v] = planar(c.p, c.n);
  // Cleaved facets: each cell a flat plane at its own tilt; fracture veins run along a coarser crack network.
  const f = cells(u * 3.4, v * 3.4, 161);
  const tilt = (f.dx * (hashInt(Math.floor(f.id * 1e6), 1, 0, 163) - 0.5) + f.dy * (hashInt(Math.floor(f.id * 1e6), 2, 0, 163) - 0.5)) * 0.05;
  const cr = cells(u * 1.6 + f3(c.p, 3, 2, 165) * 0.6, v * 1.6, 167);
  const vein = (1 - smoothstep(0.012, 0.03, cr.f2 - cr.f1)) * smoothstep(0.35, 0.55, f3(c.p, 2.2, 2, 169));
  const facetEdge = 1 - smoothstep(0.0, 0.04, f.f2 - f.f1);
  let col = mix(hex("#10254C"), hex("#1C3B72"), f.id * 0.7 + facetEdge * 0.3);
  col = mix(col, hex("#00F0FF"), vein);
  return out("M07", col, 0.06 + f.id * 0.05 + facetEdge * 0.04, 0, tilt - facetEdge * 0.004 - vein * 0.003, vein);
}

function m08(c: SampleCtx): SurfaceSample {
  const [u, v] = planar(c.p, c.n);
  const BW = 0.8, BH = 0.4;
  const row = Math.floor(v / BH);
  const bu = u + (row % 2 ? BW / 2 : 0);
  const col0 = Math.floor(bu / BW);
  const du = Math.min(frac(bu / BW), 1 - frac(bu / BW)) * BW, dv = Math.min(frac(v / BH), 1 - frac(v / BH)) * BH;
  const id = hashInt(col0, row, 0, 171);
  const joint = 1 - smoothstep(0.012, 0.03, Math.min(du, dv) + (f3(c.p, 18, 2, 173) - 0.5) * 0.02);
  const chip = smoothstep(0.55, 0.75, f3(c.p, 12, 3, 175)) * (1 - smoothstep(0.02, 0.07, Math.min(du, dv)));
  const pores = smoothstep(0.7, 0.86, f3(c.p, 45, 2, 177));
  const dust = clamp01(smoothstep(0.3, 0.9, c.n[1]) * 0.5 + joint * 0.6) * smoothstep(0.35, 0.65, f3(c.p, 5, 3, 179));
  let col = shade(hex("#2B2F36"), 0.92 + id * 0.16);
  col = mix(col, hex("#484B50"), dust);
  col = ao(col, joint * 0.8 + pores * 0.6 + chip * 0.4);
  // Stepped: every block sits at its own depth, so the courses read as laid stone.
  const step = (id - 0.5) * 0.012;
  return out("M08", col, 0.8 + pores * 0.08 + dust * 0.06 - id * 0.06, 0, step - joint * 0.012 - chip * 0.008 - pores * 0.003 + (f3(c.p, 8, 3, 181) - 0.5) * 0.004);
}

function m09(c: SampleCtx): SurfaceSample {
  const [a, x] = flow(c);
  const knot = cells(a * 0.9, x * 2.4, 191);
  const swirl = knot.f1 < 0.22 ? (0.22 - knot.f1) * 9 : 0;
  const ring = 0.5 + 0.5 * Math.sin(x * 70 + f3(c.p, 3.5, 3, 193) * 9 + swirl * 6);
  const fibre = fbm(x * 90, a * 3, 0.5, 3, 195);
  // Hairline grooves along the grain: emission lives only on their floor.
  const lane = x * 1.7 + (f3(c.p, 1.6, 2, 197) - 0.5) * 0.9;
  const groove = (1 - smoothstep(0.005, 0.014, Math.abs(frac(lane) - 0.5))) * smoothstep(0.52, 0.6, f3(c.p, 1.1, 2, 199));
  const cyan = smoothstep(0.45, 0.6, f3(c.p, 0.7, 2, 201));
  let col = mix(hex("#2B211B"), hex("#3D2E24"), ring * 0.6 + fibre * 0.4);
  col = ao(col, smoothstep(0.1, 0.8, swirl) * 0.8);
  col = mix(col, mix(hex("#8B2EF5"), hex("#00F0FF"), cyan), groove);
  return out("M09", col, 0.58 + fibre * 0.1 + (1 - ring) * 0.05, 0, (ring - 0.5) * 0.004 + (fibre - 0.5) * 0.002 - groove * 0.006 - swirl * 0.004, groove);
}

function m10(c: SampleCtx): SurfaceSample {
  const frost = f3(c.p, 60, 3, 211);
  const cloud = f3(c.p, 3, 3, 213);
  const bevel = smoothstep(0.1, 0.9, edgeWear(c));
  const col = mix(mix(hex("#AEB8C2"), hex("#BAC4CE"), cloud), hex("#D8E4EE"), bevel);
  return out("M10", col, lerp(0.38 + frost * 0.14, 0.08, bevel), 0, (frost - 0.5) * 0.0015 * (1 - bevel));
}

function m11(c: SampleCtx): SurfaceSample {
  const [u, v] = planar(c.p, c.n);
  const P = 0.6, W = 0.07;
  const lane = Math.abs(frac(v / P) - 0.5) * P; // distance from the channel centre line
  // Conduits run horizontally on upright faces; tops and bottoms stay plain frame.
  const inChannel = lane < W && Math.abs(c.n[1]) < 0.7;
  const floorCore = lane < W * 0.55; // the lit floor, inside the channel walls
  const clampBand = inChannel && Math.abs(frac(u / 0.9) - 0.5) * 0.9 < 0.06;
  const machine = fbm(u * 70, v * 4, 2.5, 2, 221);
  const wear = edgeWear(c);
  const alt = hashInt(Math.floor(v / P), 0, 0, 223) > 0.7;
  if (clampBand) {
    const col = mix(hex("#D4B26F"), hex("#E2C485"), wear);
    return out("M11", ao(col, smoothstep(W * 0.8, W, lane)), 0.3 + machine * 0.06, 0.85, 0.012);
  }
  if (inChannel) {
    // Strictly binary: the floor emits fully, the channel walls not at all.
    const e = floorCore ? 1 : 0;
    const col = floorCore ? hex(alt ? "#8B2EF5" : "#00F0FF") : ao(hex("#181D24"), 1);
    return out("M11", col, 0.4, 0, -0.016, e);
  }
  const col = mix(shade(hex("#181D24"), 0.96 + machine * 0.08), hex("#2E3541"), wear * 0.8);
  return out("M11", col, 0.32 + machine * 0.1 - wear * 0.04, 0.85, (machine - 0.5) * 0.0012 - wear * 0.003);
}

function m12(c: SampleCtx): SurfaceSample {
  const [u, v] = planar(c.p, c.n);
  const peb = cells(u * 28, v * 28, 231);
  const pebble = smoothstep(0.0, 0.45, 0.45 - peb.f1);
  const crease = 1 - smoothstep(0.0, 0.05, Math.abs(f3(c.p, 2.4, 3, 233) - 0.5));
  // A stitched seam a little in from every edge: dashes along the seam line.
  const seamLine = 1 - smoothstep(0.008, 0.016, Math.abs(c.edge - 0.06));
  const stitch = seamLine * (frac((u + v) * 9) < 0.62 ? 1 : 0);
  const worn = smoothstep(0.2, 0.9, edgeWear(c));
  let col = mix(hex("#231D19"), hex("#33291F"), pebble * 0.5 + worn * 0.5);
  col = ao(col, crease * 0.9 + (1 - pebble) * 0.3);
  if (stitch > 0) return out("M12", hex("#B8965A"), 0.64, 0.2, 0.004);
  return out("M12", col, lerp(0.76, 0.64, pebble * 0.4 + worn) + crease * 0.08, 0, pebble * 0.0025 - crease * 0.006 - seamLine * 0.004);
}

const FNS: Record<AfMaterialId, (c: SampleCtx) => SurfaceSample> = { M01: m01, M02: m02, M03: m03, M04: m04, M05: m05, M06: m06, M07: m07, M08: m08, M09: m09, M10: m10, M11: m11, M12: m12 };

/** The AF-MAT-01 baker material: `c.mat` names the material (M01..M12). */
export function afMaterial(c: SampleCtx): SurfaceSample {
  if (!isAfMaterial(c.mat)) throw new Error(`unknown AF-MAT-01 material ${c.mat} (${AF_MATERIAL_IDS.join(", ")})`);
  return FNS[c.mat](c);
}
