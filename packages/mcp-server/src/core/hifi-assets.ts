/**
 * The generated high-fidelity assets of ADR-035 and their manifest: a weathered iron-banded treasure chest (hero
 * prop, body and hinged lid), a modular stone dungeon kit on a 4-stud grid sharing one trim sheet (wall, corner,
 * floor, pillar, arch, doorway, stairs) with a tiling MaterialVariant suggestion, and a realistic grey wolf (creature,
 * body and head) sculpted from signed distances. Each asset renders to OBJ + GLB per mesh, four PBR maps, a preview
 * contact sheet and a manifest entry (`rgblox-meshes/1`) whose sha256 hashes guard the recorded upload ids.
 */
import { createHash } from "node:crypto";
import {
  bakeAtlas,
  bakeTile,
  bakeTrim,
  checkMaps,
  checkMesh,
  chamferBox,
  clamp01,
  computeTangents,
  cylinderMesh,
  domeMesh,
  fbm,
  gradeOf,
  hashInt,
  lerp,
  mapTrim,
  mapsToPng,
  meshBounds,
  meshStats,
  meshToGlb,
  meshToObj,
  newMesh,
  norm,
  objToMesh,
  prismMesh,
  bevelSlab,
  tubeMesh,
  sdfMesh,
  readGlb,
  renderContactSheet,
  smoothstep,
  sub,
  torusMesh,
  transformMesh,
  unwrapAtlas,
  xf,
  xfCompose,
  dot,
  mul,
  add,
  type FileIssue,
  type MaterialFn,
  type Mesh,
  type PatternFn,
  type PbrMaps,
  type SurfaceSample,
  type TrimSheet,
  type V2,
  type V3,
  type Xf,
} from "./hifi-mesh.ts";
import { blend, custom, ellipsoid, inter, move, paint, sphere, union, type Solid } from "./sdf3.ts";
import { AF_MATERIAL_IDS, afMaterial } from "./af-materials.ts";

// ---------------------------------------------------------------------------------------------------------------
// Classes, budgets and targets (ADR-035)

export type MeshClass = "prop" | "hero" | "kit" | "creature";
/** Per-MeshPart triangle ceiling and texel-density target (px per stud) of each asset class. */
export const MESH_CLASSES: Record<MeshClass, { maxTris: number; texel: number }> = {
  prop: { maxTris: 3000, texel: 51.2 },
  hero: { maxTris: 15000, texel: 102.4 },
  kit: { maxTris: 6000, texel: 102.4 },
  creature: { maxTris: 20000, texel: 102.4 },
};
/** Roblox's per-mesh ceiling. */
export const MESH_TRI_LIMIT = 20000;
/** Texel density may drift this far from its class target before QA warns. */
export const TEXEL_TOLERANCE = 0.25;
export const KIT_GRID = 4;
/** Where a part's origin (its PivotOffset) sits: grip is a weapon's hand point, center a floating object's middle. */
export type MeshPivot = "base-center" | "hinge" | "snap-corner" | "grip" | "center";
export type MapName = "color" | "normal" | "roughness" | "metalness";
export const MAP_NAMES: readonly MapName[] = ["color", "normal", "roughness", "metalness"];

export const HIFI_ASSET_NAMES = ["treasure-chest", "dungeon-kit", "wolf", "af-material-board", "af-vault-chest", "af-weapon-pedestal", "af-crystal-cradle", "af-astrolabe-relic", "af-aetherfang"] as const;
export type HifiAssetName = (typeof HIFI_ASSET_NAMES)[number];

/** A placed mesh node of an asset's layout (the `mesh` node of model_build, ADR-035). */
export interface LayoutNode {
  kind: "mesh";
  name: string;
  mesh: string;
  pos?: V3;
  rot?: V3;
  light?: { type?: "Point"; color?: string; brightness?: number; range?: number; shadows?: boolean };
}

interface PartDef {
  name: string;
  mesh: Mesh;
  pivot: MeshPivot;
  decorative: boolean;
  metallic: boolean;
  collision: "Box" | "Hull" | "PreciseConvexDecomposition" | "Default";
  /** Kit pieces: footprint in studs along x and z (multiples of the grid). */
  snap?: [number, number];
}

interface AssetDef {
  description: string;
  class: MeshClass;
  mapping: "atlas" | "trim";
  /** Map size the UVs are laid out for (density targets refer to it). */
  mapSize: number;
  /** Texel density target (px/stud) when the brief asks for more than the class's own; default the class's. */
  texel?: number;
  build(): PartDef[];
  material?: MaterialFn;
  trim?: TrimSheet;
  pattern?: PatternFn;
  tile?: { row: string; studs: number; size: number; baseMaterial: string; name: string };
  layout(): { name: string; streamingMode?: "Atomic"; nodes: LayoutNode[] };
}

// ---------------------------------------------------------------------------------------------------------------
// Colour helpers

const hex = (h: string): V3 => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const shade = (c: V3, k: number): V3 => [clamp01(c[0] * k), clamp01(c[1] * k), clamp01(c[2] * k)];
const S = (color: V3, roughness: number, metalness: number, height: number): SurfaceSample => ({ color, roughness: clamp01(roughness), metalness: clamp01(metalness), height });

// ---------------------------------------------------------------------------------------------------------------
// Treasure chest

const PADDING = 4;

function chestMaterial(c: Parameters<MaterialFn>[0]): SurfaceSample {
  const p = c.p;
  const wearEdge = 1 - smoothstep(0.004, 0.05, c.edge);
  if (c.mat === "wood") {
    const g = c.grain;
    const along = dot(p, g);
    const q = sub(mul(p, 9), mul(g, along * 8.2));
    const streak = fbm(q[0], q[1], q[2], 4, 11);
    const ring = 0.5 + 0.5 * Math.sin(dot(p, norm([g[2] + 0.31, 0.57, -g[0] + 0.2])) * 34 + streak * 7);
    const fine = fbm(q[0] * 4, q[1] * 4, q[2] * 4, 2, 17);
    let col = mix(hex("#3f2614"), hex("#7a5130"), clamp01(0.25 + streak * 0.55 + ring * 0.25));
    // Fine, sharp grain lines along the fibres (the streaks alone read as a blur), and a per-plank shift in hue as
    // well as value, so neighbouring planks read as separate boards.
    const across = dot(p, norm([g[2] + 0.13, 0.91, -g[0] + 0.07]));
    const lines = Math.pow(0.5 + 0.5 * Math.sin(across * 95 + streak * 14 + c.seed * 40), 10);
    col = shade(col, 1 - lines * 0.28);
    col = mix(col, c.seed > 0.5 ? hex("#6e3f22") : hex("#5f4a2c"), 0.12 * Math.abs(c.seed - 0.5) * 2);
    col = shade(col, 0.86 + c.seed * 0.26);
    const grime = smoothstep(0.55, 0.8, fbm(p[0] * 2.2, p[1] * 2.2, p[2] * 2.2, 3, 23)) * 0.35 + smoothstep(0.9, 0.15, p[1]) * 0.15;
    col = shade(col, 1 - grime * 0.45);
    const chip = smoothstep(0.42, 0.62, fbm(p[0] * 14, p[1] * 14, p[2] * 14, 3, 29));
    const wear = wearEdge * (0.45 + 0.55 * chip);
    col = mix(col, hex("#a2774a"), wear * 0.75);
    const scratch = smoothstep(0.93, 0.99, vnoise1(along * 3 + c.seed * 9, fine * 3)) * 0.6;
    const h = (streak - 0.5) * 0.01 + (fine - 0.5) * 0.003 - ring * 0.002 - wearEdge * 0.012 - scratch * 0.004;
    return S(mix(col, shade(col, 0.7), scratch), 0.8 - wear * 0.18 + grime * 0.08 + (fine - 0.5) * 0.08, 0, h);
  }
  if (c.mat === "iron" || c.mat === "rivet") {
    const n1 = fbm(p[0] * 7, p[1] * 7, p[2] * 7, 4, 41);
    const dent = fbm(p[0] * 16, p[1] * 16, p[2] * 16, 3, 43);
    // Rust gathers round rivet heads and along the strap edges (where water sits), not in the middle of a strap.
    const nearEdge = 1 - smoothstep(0.025, 0.09, c.edge);
    const rust = smoothstep(0.5, 0.7, fbm(p[0] * 3.1 + c.seed * 5, p[1] * 3.1, p[2] * 3.1, 4, 47)) * (c.mat === "rivet" ? 0.6 : 0.25 + 0.75 * nearEdge) * (1 - wearEdge * 0.8);
    const polish = c.mat === "rivet" ? 0.55 + wearEdge * 0.45 : wearEdge * (0.5 + 0.5 * dent);
    // Blackened iron: a dark oxide skin (not metal in PBR terms) worn through to bright bare metal on edges and
    // rivet heads; a dark metallic albedo would render black and dull (map-metal-albedo, ADR-039).
    const bare = smoothstep(0.12, 0.55, polish) * (1 - rust);
    let col = mix(hex("#2b2d30"), hex("#45474b"), n1);
    col = mix(col, mix(hex("#5a2f17"), hex("#94512a"), fbm(p[0] * 11, p[1] * 11, p[2] * 11, 2, 53)), rust);
    col = mix(col, mix(hex("#9a9ea3"), hex("#c3c6ca"), dent), bare);
    const rough = lerp(lerp(0.62, 0.3, bare), 0.92, rust) + (dent - 0.5) * 0.1;
    const metal = lerp(0.08, 1, bare);
    const h = (dent - 0.5) * 0.008 + rust * (fbm(p[0] * 30, p[1] * 30, p[2] * 30, 2, 59) - 0.4) * 0.01 - wearEdge * 0.006;
    return S(col, rough, metal, h);
  }
  if (c.mat === "brass") {
    const n1 = fbm(p[0] * 9, p[1] * 9, p[2] * 9, 4, 61);
    const tarnish = smoothstep(0.45, 0.75, n1) * (1 - wearEdge);
    let col = mix(hex("#b88d36"), hex("#5d4a22"), tarnish * 0.8);
    col = mix(col, hex("#e6c46a"), wearEdge * 0.6);
    return S(col, 0.3 + tarnish * 0.35, 1 - tarnish * 0.7, (n1 - 0.5) * 0.004 - wearEdge * 0.004);
  }
  return S(hex("#0d0c0b"), 0.9, 0, 0);
}

/** A cheap 2D value noise for scratch lines (not tiled). */
function vnoise1(x: number, y: number): number {
  return fbm(x, y, 0.37, 1, 73);
}

function buildChest(): PartDef[] {
  const W = 4.0, D = 2.6, H = 2.2;
  const hw = W / 2, hd = D / 2;
  const body = newMesh("ChestBody");
  const wood = (at: Xf, half: V3, grain: V3, seed: number): void => chamferBox(body, at, half, 0.035, "wood", { grain, seed });
  const iron = (m: Mesh, at: Xf, half: V3): void => chamferBox(m, at, half, 0.014, "iron");
  const rivet = (m: Mesh, at: V3, rot: V3): void => domeMesh(m, xf(at, rot), 0.052, 0.04, 10, 3, "rivet");
  // Feet and floor.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) chamferBox(body, xf([sx * (hw - 0.22), 0.075, sz * (hd - 0.2)]), [0.21, 0.075, 0.19], 0.025, "wood", { grain: [1, 0, 0], seed: 0.3 });
  for (let i = 0; i < 4; i++) wood(xf([0, 0.24, -hd + 0.33 + i * 0.645]), [hw - 0.08, 0.1, 0.315], [1, 0, 0], hashInt(i, 1));
  // Front and back walls: four horizontal planks each.
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const y = 0.39 + i * 0.47 + 0.235;
      wood(xf([0, y, sz * (hd - 0.1 - (i % 2) * 0.006)]), [hw - 0.16, 0.232, 0.1], [1, 0, 0], hashInt(i, sz + 3));
    }
  }
  // End walls: planks running front to back.
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const y = 0.39 + i * 0.47 + 0.235;
      wood(xf([sx * (hw - 0.1 - (i % 2) * 0.006), y, 0]), [0.1, 0.232, hd - 0.12], [0, 0, 1], hashInt(i, sx + 7));
    }
  }
  // Corner posts.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) wood(xf([sx * (hw - 0.13), 1.25, sz * (hd - 0.13)]), [0.15, 0.95, 0.15], [0, 1, 0], 0.5 + sx * 0.1 + sz * 0.05);
  // Iron straps over front, back and under the floor at x = +-1.2: one band, down the wall, over the floor's edge
  // and under it (the under strap is a hair narrower and ends inside the wall straps, so no face is shared).
  for (const x of [-1.2, 1.2]) {
    for (const sz of [-1, 1]) {
      iron(body, xf([x, 1.16, sz * (hd + 0.035)]), [0.16, 1.06, 0.035]);
      for (let k = 0; k < 5; k++) rivet(body, [x, 0.5 + k * 0.42, sz * (hd + 0.07)], [sz < 0 ? -90 : 90, 0, 0]);
    }
    iron(body, xf([x, 0.125, 0]), [0.15, 0.03, hd + 0.02]);
  }
  // Rim bands at the top and bottom of the body.
  for (const [y, hh] of [[2.1, 0.09], [0.47, 0.08]] as Array<[number, number]>) {
    for (const sz of [-1, 1]) {
      // Bands sink 0.015 into the planks so their back faces stay clear of the straps' (coincident faces z-fight).
      iron(body, xf([0, y, sz * (hd + 0.015)]), [hw + 0.02, hh, 0.03]);
      for (const x of [-1.75, -0.6, 0.6, 1.75]) rivet(body, [x, y, sz * (hd + 0.045)], [sz < 0 ? -90 : 90, 0, 0]);
    }
    for (const sx of [-1, 1]) {
      // A hair narrower than the front and back bands, so their tops and bottoms do not share a plane at the corners.
      iron(body, xf([sx * (hw + 0.015), y, 0]), [0.03, hh - 0.006, hd + 0.02]);
      for (const z of [-0.8, 0, 0.8]) rivet(body, [sx * (hw + 0.045), y, z], [0, 0, sx < 0 ? 90 : -90]);
    }
  }
  // Corner brackets: an L of two plates at each vertical corner, top and bottom.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0.8, 1.75]) {
    iron(body, xf([sx * (hw - 0.22), y, sz * (hd + 0.055)]), [0.24, 0.17, 0.018]);
    iron(body, xf([sx * (hw + 0.055), y, sz * (hd - 0.22)]), [0.018, 0.17, 0.24]);
    rivet(body, [sx * (hw - 0.3), y, sz * (hd + 0.073)], [sz < 0 ? -90 : 90, 0, 0]);
    rivet(body, [sx * (hw + 0.073), y, sz * (hd - 0.3)], [0, 0, sx < 0 ? 90 : -90]);
  }
  // Lock plate with keyhole.
  chamferBox(body, xf([0, 1.72, -hd - 0.06]), [0.3, 0.36, 0.03], 0.02, "brass");
  for (const [x, y] of [[-0.22, 1.98], [0.22, 1.98], [-0.22, 1.46], [0.22, 1.46]] as V2[]) domeMesh(body, xf([x, y, -hd - 0.09], [-90, 0, 0]), 0.035, 0.025, 8, 2, "brass");
  const keyhole: V2[] = [[-0.035, -0.12], [0.035, -0.12], [0.022, 0.0], [0.05, 0.04], [0.05, 0.08], [0.0, 0.11], [-0.05, 0.08], [-0.05, 0.04], [-0.022, 0.0]];
  prismMesh(body, xf([0, 1.66, -hd - 0.092], [0, 180, 0]), keyhole, 0.006, "dark");
  // Side handles: a plate and a hanging ring.
  for (const sx of [-1, 1]) {
    iron(body, xf([sx * (hw + 0.07), 1.55, 0]), [0.03, 0.12, 0.26]);
    for (const z of [-0.18, 0.18]) rivet(body, [sx * (hw + 0.1), 1.55, z], [0, 0, sx < 0 ? 90 : -90]);
    // The ring hangs at rest flat against the end wall (in its plane), from the plate.
    torusMesh(body, xf([sx * (hw + 0.13), 1.32, 0], [0, 0, 90]), 0.24, 0.045, 18, 8, "iron");
  }

  // Lid: origin at the hinge line (back top edge), closed position.
  const lid = newMesh("ChestLid");
  const lidIron = (at: Xf, half: V3): void => chamferBox(lid, at, half, 0.014, "iron");
  const chord = D + 0.04, sag = 0.55, R = (chord * chord / 4 + sag * sag) / (2 * sag);
  const cz = -hd - 0.02, cy = 0.25 + sag - R;
  const arcAt = (a: number, r: number): V3 => [0, cy + Math.cos(a) * r, cz + Math.sin(a) * r];
  const amax = Math.asin(chord / 2 / R);
  const planks = 7;
  for (let i = 0; i < planks; i++) {
    const a = -amax + ((i + 0.5) / planks) * 2 * amax;
    const w = (2 * amax * R) / planks / 2 + 0.006;
    const c = arcAt(a, R - 0.08);
    chamferBox(lid, xf(c, [(a * 180) / Math.PI, 0, 0]), [hw - 0.12, 0.08, w], 0.03, "wood", { grain: [1, 0, 0], seed: hashInt(i, 31) });
    for (const x of [-1.2, 1.2]) {
      const s = arcAt(a, R + 0.015);
      lidIron(xf([x, s[1], s[2]], [(a * 180) / Math.PI, 0, 0]), [0.16, 0.03, w + 0.004]);
      const rv = arcAt(a, R + 0.04);
      domeMesh(lid, xf([x, rv[1], rv[2]], [(a * 180) / Math.PI, 0, 0]), 0.052, 0.04, 10, 3, "rivet");
    }
  }
  // Lid rim boards and end caps (arched prisms).
  for (const z of [-D + 0.1, -0.1]) chamferBox(lid, xf([0, 0.13, z - 0.02]), [hw - 0.04, 0.13, 0.1], 0.03, "wood", { grain: [1, 0, 0], seed: 0.61 });
  const profile: V2[] = [];
  const steps = 12;
  // The caps' underside sits 0.012 above the rim boards' so the two never share the y = 0 plane.
  profile.push([0.0, 0.012]);
  for (let i = 0; i <= steps; i++) {
    const a = amax - (i / steps) * 2 * amax;
    const p = arcAt(a, R - 0.02);
    profile.push([-p[2], p[1]]);
  }
  profile.push([D + 0.04, 0.012]);
  const area = profile.reduce((acc, p, i) => {
    const q = profile[(i + 1) % profile.length]!;
    return acc + p[0] * q[1] - q[0] * p[1];
  }, 0);
  if (area < 0) profile.reverse();
  // Each cap is four upright planks (grain vertical) with a 0.024 groove between them, framed by an iron band along
  // its arched edge and a strip along the lid seam, like every other edge of the chest.
  const rCap = R - 0.02, capY = (u: number): number => cy + Math.sqrt(rCap * rCap - (u + cz) * (u + cz));
  const uEnd = D + 0.04;
  for (const sx of [-1, 1]) {
    const capAt = xf([sx * (hw - 0.1), 0, 0], [0, 90, 0]);
    for (let k = 0; k < 4; k++) {
      const u0 = (k * uEnd) / 4 + (k ? 0.012 : 0), u1 = ((k + 1) * uEnd) / 4 - (k < 3 ? 0.012 : 0);
      const arc: V2[] = Array.from({ length: 5 }, (_, i) => {
        const u = u1 + ((u0 - u1) * i) / 4;
        return [u, capY(u)] as V2;
      });
      prismMesh(lid, capAt, ccw([[u0, 0.012], [u1, 0.012], ...arc]), 0.1, "wood", { grain: [0, 1, 0], seed: hashInt(k, sx + 41) });
    }
    // The iron frame sits 0.006 into the cap's outer face (x = +-hw), so no face lies on it.
    const frameAt = xf([sx * (hw + 0.006), 0, 0], [0, 90, 0]);
    const band: V2[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = amax - (i / steps) * 2 * amax;
      const p = arcAt(a, rCap + 0.005);
      band.push([-p[2], p[1]]);
    }
    for (let i = steps; i >= 0; i--) {
      const a = amax - (i / steps) * 2 * amax;
      const p = arcAt(a, rCap - 0.075);
      band.push([-p[2], p[1]]);
    }
    prismMesh(lid, frameAt, ccw(band), 0.012, "iron");
    chamferBox(lid, xf([sx * (hw + 0.006), 0.07, -uEnd / 2]), [0.012, 0.05, uEnd / 2 - 0.02], 0.008, "iron");
  }
  // Lid front band, hasp and back hinges.
  lidIron(xf([0, 0.12, -D - 0.045]), [hw + 0.02, 0.09, 0.025]);
  for (const x of [-1.75, -0.6, 0.6, 1.75]) domeMesh(lid, xf([x, 0.12, -D - 0.07], [-90, 0, 0]), 0.052, 0.04, 10, 3, "rivet");
  chamferBox(lid, xf([0, -0.12, -D - 0.085]), [0.13, 0.26, 0.022], 0.015, "brass");
  domeMesh(lid, xf([0, 0.06, -D - 0.107], [-90, 0, 0]), 0.04, 0.03, 8, 2, "brass");
  for (const x of [-1.2, 1.2]) {
    cylinderMesh(lid, xf([x, 0.0, 0.07], [0, 0, 90]), 0.07, 0.2, 14, "iron");
    lidIron(xf([x, -0.25, 0.06]), [0.15, 0.25, 0.02]);
  }
  return [
    { name: "body", mesh: body, pivot: "base-center", decorative: false, metallic: true, collision: "Box" },
    { name: "lid", mesh: lid, pivot: "hinge", decorative: false, metallic: true, collision: "Hull" },
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// Dungeon kit (trim sheet)

export const DUNGEON_TRIM: TrimSheet = {
  widthStuds: 20,
  gutter: 0.01,
  rows: [
    { id: "bricks", studs: 8 },
    { id: "flagstones", studs: 4 },
    { id: "cutstone", studs: 2 },
    { id: "steps", studs: 1 },
    { id: "column", studs: 2 },
    { id: "blockface", studs: 1.25 },
  ],
};

const COURSE = 8 / 12;
const BRICK = 2;

/** Tiling noise over (u, v): u wraps every 4 studs; `vWrap` also wraps v every 4 studs (for the floor tile). */
const tfbm = (u: number, v: number, f: number, oct: number, seed: number, vWrap = false): number =>
  vWrap ? fbm(u * f, v * f, 0.5, oct, seed, 4 * f) : fbm(u * f, 0.5 + seed * 0.01, v * f, oct, seed, 4 * f);

function blockSample(u: number, v: number, bw: number, bh: number, offset: number, gap: number, tones: [string, string], seed: number, vWrap = false): { col: V3; h: number; rough: number; mortar: boolean; d: number; id: number } {
  const row = Math.floor(v / bh);
  const bu = u + (row % 2 ? offset : 0);
  const col = Math.floor(bu / bw);
  const x = bu - col * bw, y = v - row * bh;
  const perU = Math.round(4 / bw);
  const id = hashInt(((col % perU) + perU) % perU, vWrap ? ((row % Math.round(4 / bh)) + Math.round(4 / bh)) % Math.round(4 / bh) : row, 0, seed);
  const warp = (tfbm(u, v, 2, 2, seed + 5, vWrap) - 0.5) * gap * 1.6;
  const d = Math.min(x, bw - x, y, bh - y) + warp;
  const mortar = d < gap / 2;
  const n = tfbm(u, v, 3, 4, seed + 1, vWrap);
  const fine = tfbm(u, v, 12, 3, seed + 2, vWrap);
  let c = mix(hex(tones[0]), hex(tones[1]), clamp01(id * 0.7 + n * 0.5 - 0.1));
  c = shade(c, 0.9 + fine * 0.2);
  const bevel = smoothstep(gap / 2, gap / 2 + 0.07, d);
  const h = mortar ? -0.02 : 0.012 * bevel + (n - 0.5) * 0.014 + (fine - 0.5) * 0.004;
  return { col: c, h, rough: 0.8 + fine * 0.15, mortar, d, id };
}

function dungeonPattern(row: string, u: number, v: number): SurfaceSample {
  if (row === "bricks") {
    const b = blockSample(u, v, BRICK, COURSE, 1, 0.07, ["#5f5a53", "#7b7268"], 101);
    const damp = smoothstep(1.6, 0, v) * (0.6 + 0.4 * tfbm(u, v, 1.5, 3, 107));
    const moss = smoothstep(0.62, 0.78, tfbm(u, v, 2.2, 4, 109)) * smoothstep(2.5, 0.2, v);
    let col = b.mortar ? hex("#433e38") : b.col;
    col = shade(col, 1 - damp * 0.35);
    col = mix(col, hex("#3d4a2a"), moss * 0.7);
    return S(col, b.mortar ? 0.96 : lerp(b.rough, 0.7, damp), 0, b.h + moss * 0.004);
  }
  if (row === "flagstones") {
    const b = blockSample(u, v, 2, 2, 0, 0.08, ["#4d4f52", "#6a6b6b"], 201, true);
    const wear = smoothstep(0.2, 0.9, b.d) * 0.3;
    const col = b.mortar ? hex("#24221f") : shade(b.col, 1 + wear * 0.15);
    return S(col, b.mortar ? 0.97 : b.rough - wear * 0.25, 0, b.h - (b.mortar ? 0 : (b.id - 0.5) * 0.006));
  }
  if (row === "cutstone") {
    const b = blockSample(u, v, 2, 1, 1, 0.05, ["#5d5851", "#7a736a"], 301);
    return S(b.mortar ? hex("#34302c") : b.col, b.mortar ? 0.95 : b.rough - 0.05, 0, b.h);
  }
  if (row === "steps") {
    const b = blockSample(u, v, 2, 1, 0, 0.05, ["#615c55", "#7d766c"], 401);
    const worn = smoothstep(0.6, 1.0, v) * 0.6 + smoothstep(1.4, 0.4, Math.abs((u % 4) - 2)) * 0.25;
    return S(b.mortar ? hex("#2f2b27") : shade(b.col, 1 + worn * 0.12), b.mortar ? 0.95 : lerp(b.rough, 0.55, worn), 0, b.h - worn * 0.006);
  }
  if (row === "blockface") {
    // Faces of individually modelled blocks (bricks, voussoirs, quoins): dressed stone without joints of its own.
    const n = tfbm(u, v, 2.5, 4, 601);
    const fine = tfbm(u, v, 14, 3, 607);
    const pit = smoothstep(0.7, 0.85, tfbm(u, v, 9, 2, 611));
    const tone = tfbm(u, v, 0.6, 2, 613);
    // Weathered grey-brown, its tone varying block to block (the low-frequency `tone` spans a block), never beige.
    const col = shade(mix(hex("#4f4b46"), hex("#78716a"), clamp01(tone * 1.1 + n * 0.35 - 0.2)), (0.88 + fine * 0.22) * (1 - pit * 0.35));
    return S(col, 0.78 + fine * 0.15 + pit * 0.05, 0, (n - 0.5) * 0.012 + (fine - 0.5) * 0.004 - pit * 0.006);
  }
  // column: u runs up the shaft; drums every 2 studs, vertical streaks.
  const drum = (u % 2 + 2) % 2;
  const joint = Math.min(drum, 2 - drum) < 0.03;
  const streak = tfbm(u * 0.25, v * 3, 4, 4, 503);
  const n = tfbm(u, v, 3, 3, 507);
  const col = joint ? hex("#2e2a26") : shade(mix(hex("#6b665f"), hex("#857d73"), n), 0.85 + streak * 0.3);
  return S(col, joint ? 0.95 : 0.78 + n * 0.12, 0, joint ? -0.015 : (streak - 0.5) * 0.01 + (n - 0.5) * 0.006);
}

const ROWS_WALL = { side: "bricks", top: "cutstone" };
const ROWS_CUT = { side: "cutstone", top: "cutstone" };
const ROWS_BLOCK = { side: "blockface", top: "blockface" };

/** Protruding bricks on one face of a wall run (local x along the run, the face at z = zFace, outward `dir`). */
function bricksOnFace(m: Mesh, at: Xf, x0: number, x1: number, y0: number, y1: number, zFace: number, dir: number, flush: [boolean, boolean] = [false, false]): void {
  // `flush` ends sit on a module edge: a brick cut there runs to the edge with no joint, so its half and the next
  // module's half read as one brick and the running bond carries on across the seam (no straight joint up the wall).
  const gap = 0.07, depth = 0.1, embed = 0.035;
  for (let c = Math.floor(y0 / COURSE); c * COURSE < y1 - 1e-6; c++) {
    const cy0 = Math.max(y0, c * COURSE), cy1 = Math.min(y1, (c + 1) * COURSE);
    if (cy1 - cy0 < 0.2) continue;
    const off = c % 2 ? 1 : 0;
    for (let b = Math.floor((x0 + off) / BRICK) - 1; b * BRICK - off < x1; b++) {
      const bx0 = Math.max(x0, b * BRICK - off), bx1 = Math.min(x1, (b + 1) * BRICK - off);
      if (bx1 - bx0 < 0.3) continue;
      const l = bx0 + (flush[0] && bx0 === x0 && b * BRICK - off < x0 ? 0.002 : gap / 2);
      const r = bx1 - (flush[1] && bx1 === x1 && (b + 1) * BRICK - off > x1 ? 0.002 : gap / 2);
      const half: V3 = [(r - l) / 2, (cy1 - cy0 - gap) / 2, depth / 2];
      const centre: V3 = [(l + r) / 2, (cy0 + cy1) / 2, zFace + dir * (depth / 2 - embed)];
      chamferBox(m, compose(at, centre), half, 0.022, "stone", { rows: ROWS_BLOCK, seed: hashInt(b, c, dir + 2) });
    }
  }
}

const compose = (at: Xf, local: V3, rot: V3 = [0, 0, 0]): Xf => {
  const inner = xf(local, rot);
  return { r: mulM(at.r, inner.r), t: add(matV(at.r, inner.t), at.t) };
};
const mulM = (a: Xf["r"], b: Xf["r"]): Xf["r"] => {
  const r: Xf["r"] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i]![j] = a[i]![0]! * b[0]![j]! + a[i]![1]! * b[1]![j]! + a[i]![2]! * b[2]![j]!;
  return r;
};
const matV = (m: Xf["r"], v: V3): V3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];

/** A wall run in local coordinates: x 0..len along the grid line, z -0.5..0.5, y 0..8; plinth, cap and bricks. */
function wallRun(m: Mesh, at: Xf, length: number, opts: { bricksFrom?: number; bricksTo?: number } = {}): void {
  const H = 8;
  // The core stops 0.02 short of the run's ends and of the ground, so none of its faces lies in the plinth's, cap's or
  // a quoin's plane (coincident faces z-fight, ADR-040).
  chamferBox(m, compose(at, [length / 2, H / 2 - 0.09, 0]), [length / 2 - 0.02, H / 2 - 0.11, 0.45], 0.0, "stone", { rows: ROWS_WALL, seed: 0.2 });
  chamferBox(m, compose(at, [length / 2, 0.35, 0]), [length / 2 - 0.001, 0.35, 0.62], 0.05, "stone", { rows: ROWS_CUT, seed: 0.35 });
  chamferBox(m, compose(at, [length / 2, H - 0.3, 0]), [length / 2 - 0.002, 0.3, 0.6], 0.06, "stone", { rows: ROWS_CUT, seed: 0.55 });
  const from = opts.bricksFrom ?? 0, to = opts.bricksTo ?? length;
  for (const dir of [-1, 1]) bricksOnFace(m, at, from, to, 0.7, H - 0.6, dir * 0.45, dir, [from === 0, to === length]);
}

function voussoirs(m: Mesh, cx: number, cy: number, r0: number, r1: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = Math.PI - ((i + 0.5) / n) * Math.PI;
    const span = (Math.PI / n) * ((r0 + r1) / 2);
    const rc = (r0 + r1) / 2;
    chamferBox(m, xf([cx + Math.cos(a) * rc, cy + Math.sin(a) * rc, 0], [0, 0, (a * 180) / Math.PI - 90]), [span / 2 - 0.035, (r1 - r0) / 2, 0.56], 0.05, "stone", { rows: ROWS_BLOCK, seed: hashInt(i, 9) });
  }
}

function buildDungeonKit(): PartDef[] {
  const parts: PartDef[] = [];
  const kit = (name: string, mesh: Mesh, snap: [number, number], collision: PartDef["collision"]): void => {
    parts.push({ name, mesh, pivot: "snap-corner", decorative: false, metallic: false, collision, snap });
  };
  // Wall: 4 studs along x on the grid line z = 0.
  const wall = newMesh("DungeonWall");
  wallRun(wall, xf(), 4);
  kit("wall", wall, [4, 0], "Box");
  // Corner: runs along +x and +z from the corner, a corner post on the joint.
  const corner = newMesh("DungeonWallCorner");
  wallRun(corner, xf([0.5, 0, 0]), 3.5);
  // The second run starts past the first's plinth (half depth 0.62) so their plinths never overlap in one plane.
  wallRun(corner, xf([0, 0, 4], [0, 90, 0]), 3.37);
  // The corner: a plinth block and a cap block like the runs', and between them quoins two courses high that
  // alternate along one run and then the other, in the bricks' dressed stone, so the corner ties into both walls.
  chamferBox(corner, xf([0, 0.39, 0]), [0.8, 0.35, 0.8], 0.06, "stone", { rows: ROWS_CUT, seed: 0.71 });
  chamferBox(corner, xf([0, 7.8, 0]), [0.8, 0.39, 0.8], 0.06, "stone", { rows: ROWS_CUT, seed: 0.72 });
  for (let k = 0; k < 5; k++) {
    const y0 = 0.7 + k * 2 * COURSE, y1 = y0 + 2 * COURSE;
    const along = k % 2 ? 1.15 : 0.82, across = k % 2 ? 0.82 : 1.15;
    chamferBox(corner, xf([(along - 0.82) / 2, (y0 + y1) / 2, (across - 0.82) / 2]), [(along + 0.82) / 2, (y1 - y0) / 2 - 0.028, (across + 0.82) / 2], 0.05, "stone", { rows: ROWS_BLOCK, seed: hashInt(k, 71) });
  }
  kit("wall-corner", corner, [4, 4], "PreciseConvexDecomposition");
  // Floor: a slab with four raised flagstones, top at y = 0.
  const floor = newMesh("DungeonFloor");
  chamferBox(floor, xf([2, -0.55, 2]), [2, 0.45, 2], 0.0, "stone", { rows: { side: "cutstone", top: "flagstones" }, seed: 0.1 });
  for (const x of [1, 3]) for (const z of [1, 3]) chamferBox(floor, xf([x, -0.06, z]), [0.955, 0.06, 0.955], 0.03, "stone", { rows: { side: "cutstone", top: "flagstones" }, seed: hashInt(x, z, 3) });
  kit("floor", floor, [4, 4], "Box");
  // Pillar: on a grid point; plinth, torus moulding, octagonal shaft with drum bands, capital.
  const pillar = newMesh("DungeonPillar");
  chamferBox(pillar, xf([0, 0.3, 0]), [0.95, 0.3, 0.95], 0.06, "stone", { rows: ROWS_CUT, seed: 0.3 });
  chamferBox(pillar, xf([0, 0.75, 0]), [0.8, 0.15, 0.8], 0.05, "stone", { rows: ROWS_CUT, seed: 0.4 });
  const oct: V2[] = Array.from({ length: 8 }, (_, i) => [Math.cos(((i + 0.5) / 8) * Math.PI * 2) * 0.72, Math.sin(((i + 0.5) / 8) * Math.PI * 2) * 0.72] as V2);
  prismMesh(pillar, xf([0, 4.1, 0], [-90, 0, 0]), oct, 3.2, "stone", { rows: { side: "column", top: "cutstone", upright: true }, seed: 0.5 });
  for (const y of [2.6, 5.6]) prismMesh(pillar, xf([0, y, 0], [-90, 0, 0]), oct.map((p) => [p[0] * 1.09, p[1] * 1.09] as V2), 0.08, "stone", { rows: { side: "cutstone", top: "cutstone" }, seed: y / 10 });
  chamferBox(pillar, xf([0, 7.45, 0]), [0.8, 0.15, 0.8], 0.05, "stone", { rows: ROWS_CUT, seed: 0.6 });
  chamferBox(pillar, xf([0, 7.8, 0]), [1.0, 0.2, 1.0], 0.07, "stone", { rows: ROWS_CUT, seed: 0.7 });
  kit("pillar", pillar, [0, 0], "Box");
  // Arch: 8 wide; jambs, imposts, nine voussoirs, spandrels above.
  const arch = newMesh("DungeonArch");
  for (const x0 of [0, 7]) {
    chamferBox(arch, xf([x0 + 0.5, 2, 0]), [0.5, 2, 0.5], 0.0, "stone", { rows: ROWS_WALL, seed: 0.25 });
    for (const dir of [-1, 1]) bricksOnFace(arch, xf([x0, 0, 0]), 0, 1, 0.1, 3.8, dir * 0.5, dir);
    chamferBox(arch, xf([x0 + 0.5, 4.1, 0]), [0.62, 0.1, 0.62], 0.04, "stone", { rows: ROWS_CUT, seed: 0.45 });
  }
  voussoirs(arch, 4, 4.2, 3.0, 3.75, 9);
  // Spandrel wall over the arch: one concave polygon whose lower edge follows the extrados.
  // Its top (7.97) clears the extrados crown (7.92) and hides inside the cap stone, sharing no plane with it (top 8.0) or the keystone (top 7.95).
  const spandrel: V2[] = [[0, 7.97], [0, 4.2]];
  for (let i = 0; i <= 20; i++) { const a = Math.PI - (i / 20) * Math.PI; spandrel.push([4 + Math.cos(a) * 3.72, 4.2 + Math.sin(a) * 3.72]); }
  spandrel.push([8, 4.2], [8, 7.97]);
  const sArea = spandrel.reduce((acc, p, i) => acc + p[0] * spandrel[(i + 1) % spandrel.length]![1] - spandrel[(i + 1) % spandrel.length]![0] * p[1], 0);
  prismMesh(arch, xf(), sArea < 0 ? spandrel.reverse() : spandrel, 0.45, "stone", { rows: ROWS_WALL, seed: 0.15 });
  chamferBox(arch, xf([4, 7.7, 0]), [3.98, 0.3, 0.6], 0.06, "stone", { rows: ROWS_CUT, seed: 0.57 });
  kit("arch", arch, [8, 0], "PreciseConvexDecomposition");
  // Doorway: 8 wide, a 4 x 6.4 opening, quoins and a lintel.
  const door = newMesh("DungeonDoorway");
  // Bricks stop short of the quoins: a brick end buried 0.005 under a quoin face z-fights with it.
  wallRun(door, xf(), 2, { bricksTo: 1.25 });
  wallRun(door, xf([6, 0, 0]), 2, { bricksFrom: 0.75 });
  // Lintel core under the cap stones: its top (y 7.74) stays below theirs and the jamb cores', so no two share the top plane.
  chamferBox(door, xf([4, 7.42, 0]), [2.04, 0.32, 0.44], 0.0, "stone", { rows: ROWS_WALL, seed: 0.22 });
  chamferBox(door, xf([4, 7.7, 0]), [2.0, 0.3, 0.6], 0.06, "stone", { rows: ROWS_CUT, seed: 0.58 });
  chamferBox(door, xf([4, 6.85, 0]), [2.3, 0.45, 0.62], 0.07, "stone", { rows: ROWS_CUT, seed: 0.66 });
  // A keystone dropped 0.1 below the lintel and standing proud of it, so the opening has a strong centre.
  chamferBox(door, xf([4, 6.88, 0]), [0.34, 0.58, 0.7], 0.06, "stone", { rows: ROWS_BLOCK, seed: 0.67 });
  for (let i = 0; i < 6; i++) {
    const w = i % 2 ? 0.32 : 0.48;
    for (const [x, s] of [[2, 1], [6, -1]] as V2[]) chamferBox(door, xf([x - s * w, 1.175 + i * 0.95, 0]), [w, 0.45, 0.56], 0.05, "stone", { rows: ROWS_BLOCK, seed: hashInt(i, x) });
  }
  kit("doorway", door, [8, 0], "PreciseConvexDecomposition");
  // Stairs: 4 wide, rising 4 studs over 8 (eight 0.5-stud steps), first riser facing -z.
  const stairs = newMesh("DungeonStairs");
  const prof: V2[] = [[0, 0], [8, 0]];
  for (let i = 7; i >= 0; i--) prof.push([i + 1, (i + 1) * 0.5 - 0.06], [i, (i + 1) * 0.5 - 0.06]);
  const profCcw = (() => {
    const pts = prof.map((p) => [p[0], p[1]] as V2);
    const ar = pts.reduce((acc, p, i) => acc + p[0] * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * p[1], 0);
    return ar < 0 ? pts.reverse() : pts;
  })();
  prismMesh(stairs, xf([2, 0, 0], [0, -90, 0]), profCcw, 1.95, "stone", { rows: { side: "bricks", top: "steps" }, seed: 0.33 });
  for (let i = 0; i < 8; i++) chamferBox(stairs, xf([2, (i + 1) * 0.5 - 0.06, i + 0.52]), [2.0, 0.07, 0.56], 0.035, "stone", { rows: { side: "steps", top: "steps" }, seed: hashInt(i, 77) });
  kit("stairs", stairs, [4, 8], "PreciseConvexDecomposition");
  return parts;
}

function dungeonLayout(): { name: string; streamingMode: "Atomic"; nodes: LayoutNode[] } {
  const nodes: LayoutNode[] = [];
  const n = (name: string, mesh: string, pos: V3, ry = 0, light?: LayoutNode["light"]): void => {
    nodes.push({ kind: "mesh", name, mesh: `dungeon-kit/${mesh}`, pos, ...(ry ? { rot: [0, ry, 0] as V3 } : {}), ...(light ? { light } : {}) });
  };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) n(`Floor_${i}_${j}`, "floor", [i * 4, 0, j * 4]);
  n("Corner_NW", "wall-corner", [0, 0, 0]);
  n("Corner_NE", "wall-corner", [16, 0, 0], -90);
  n("Corner_SE", "wall-corner", [16, 0, 16], 180);
  n("Corner_SW", "wall-corner", [0, 0, 16], 90);
  n("Doorway_N", "doorway", [4, 0, 0]);
  n("Arch_S", "arch", [12, 0, 16], 180);
  n("Wall_E1", "wall", [16, 0, 4], -90);
  n("Wall_E2", "wall", [16, 0, 8], -90);
  n("Wall_W1", "wall", [0, 0, 12], 90);
  n("Wall_W2", "wall", [0, 0, 8], 90);
  const torch = { type: "Point" as const, color: "#FF9A3C", brightness: 1.6, range: 14 };
  n("Pillar_1", "pillar", [4, 0, 4], 0, { ...torch, shadows: true });
  n("Pillar_2", "pillar", [12, 0, 4], 0, { ...torch, shadows: false });
  n("Pillar_3", "pillar", [4, 0, 12], 0, { ...torch, shadows: false });
  n("Pillar_4", "pillar", [12, 0, 12], 0, { ...torch, shadows: true });
  // Through the south arch, climbing away from the room: on the grid and clear of the pillars (every grid cell
  // inside the room touches a pillar's base).
  n("Stairs", "stairs", [8, 0, 16]);
  return { name: "DungeonKitDemo", streamingMode: "Atomic", nodes };
}

// ---------------------------------------------------------------------------------------------------------------
// Wolf (realistic grey wolf, display pose). Built the way the owner's anatomy reference reads: skeleton landmarks
// (withers, point of shoulder, elbow, carpus, hip, stifle, hock) place the muscle masses, the masses are blended into
// one signed-distance body, a fur coat breaks its silhouette into locks, and the maps carry agouti grey-brown fur.

/**
 * The head is sculpted at natural size, grown a little about its centre and set forward on the neck: head length
 * about half the height at the withers (the owner's wolf kit has 0.42; a little larger reads better in game).
 */
const WOLF_HEAD_C: V3 = [0, 4.0, -2.75];
const WOLF_HEAD_K = 1.05;
const WOLF_HEAD_T: V3 = [0, -0.05, -0.15];
const wolfHead = (p: V3): V3 => add(add(WOLF_HEAD_C, mul(sub(p, WOLF_HEAD_C), WOLF_HEAD_K)), WOLF_HEAD_T);
const WOLF_EYES: V3[] = [wolfHead([0.27, 4.12, -3.21]), wolfHead([-0.27, 4.12, -3.21])];
/** The face's colour masks are drawn on the sculpt grown 1.15x in place; the head's fur samples them there. */
const WOLF_FACE_K = 1.15;
const wolfFace = (p: V3): V3 => add(WOLF_HEAD_C, mul(sub(p, WOLF_HEAD_C), WOLF_FACE_K));
const wolfFaceSpace = (p: V3): V3 => add(WOLF_HEAD_C, mul(sub(sub(p, WOLF_HEAD_T), WOLF_HEAD_C), WOLF_FACE_K / WOLF_HEAD_K));
const WOLF_FACE_EYES: V3[] = [wolfFace([0.27, 4.12, -3.21]), wolfFace([-0.27, 4.12, -3.21])];
/** Fur flow: toward the tail and down over the body, straight down the legs and the hanging tail. */
const FUR_FLOW: V3 = norm([0, -0.35, 1]);
const wolfFlow = (p: V3): V3 => {
  const down = Math.max(smoothstep(2.2, 2.55, p[2]) * smoothstep(3.2, 2.9, p[1]), smoothstep(2.0, 1.6, p[1]));
  return norm(add(mul(FUR_FLOW, 1 - down), mul([0, -1, 0.1], down)));
};
/** Offset that put the sculpt's feet on y = 0 (set when the wolf is built; the material works in sculpt space). */
let wolfShift: V3 = [0, 0, 0];

/** A rod from a (radius ra) to b (radius rb): the limbs, muzzle, neck and tail of the sculpt. */
function limb(a: V3, b: V3, ra: number, rb: number): Solid {
  const u = sub(b, a);
  const len2 = dot(u, u);
  const r = Math.max(ra, rb);
  return custom(
    (x, y, z) => {
      const pa: V3 = [x - a[0], y - a[1], z - a[2]];
      const t = clamp01(dot(pa, u) / len2);
      const d = sub(pa, mul(u, t));
      return Math.hypot(d[0], d[1], d[2]) - lerp(ra, rb, t);
    },
    [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r],
    [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r],
  );
}

/**
 * A fur coat over a solid: the surface pushed out by locks of noise stretched along the fur flow, `amp(p)` deep (a
 * thick ruff, a brushed tail, a short coat on the legs and face). The locks stay a few grid cells wide so the mesh
 * keeps them clean.
 */
function furCoat(s: Solid, amp: (p: V3) => number): Solid {
  const pad = 0.12;
  return custom(
    (x, y, z) => {
      const base = s.d(x, y, z);
      if (base > 0.3) return base;
      const p: V3 = [x, y, z];
      const f = wolfFlow(p);
      const along = dot(p, f);
      const q = sub(mul(p, 2.6), mul(f, along * 1.7));
      return base - amp(p) * (fbm(q[0], q[1], q[2], 2, 733) - 0.35);
    },
    [s.lo[0] - pad, s.lo[1] - pad, s.lo[2] - pad],
    [s.hi[0] + pad, s.hi[1] + pad, s.hi[2] + pad],
  );
}

function wolfMaterial(c: Parameters<MaterialFn>[0]): SurfaceSample {
  const face = c.mat === "headfur";
  const p = face ? wolfFaceSpace(sub(c.p, wolfShift)) : sub(c.p, wolfShift), n = c.n;
  if (c.mat === "nose") {
    const b = fbm(p[0] * 60, p[1] * 60, p[2] * 60, 2, 901);
    return S(mix(hex("#100e0d"), hex("#2a2422"), b), 0.3 + b * 0.15, 0, (b - 0.5) * 0.006);
  }
  if (c.mat === "eye") {
    let best = WOLF_EYES[0]!;
    for (const e of WOLF_EYES) if (dot(sub(p, e), sub(p, e)) < dot(sub(p, best), sub(p, best))) best = e;
    const t = dot(norm(sub(p, best)), norm([best[0] > 0 ? 0.55 : -0.55, 0.05, -1]));
    const col = t > 0.93 ? hex("#070605") : t > 0.6 ? mix(hex("#7a420a"), hex("#e8b040"), smoothstep(0.6, 0.93, t)) : hex("#120f0d");
    return S(col, 0.04, 0, 0);
  }
  // Fur. Banded guard hairs along the flow (dark tips, pale bands), clumped into locks; silver-grey agouti flanks, a
  // charcoal saddle from withers to tail, a pale ruff on the neck, tawny legs and ears paling to cream at the feet,
  // dark claws, cream underparts, throat, cheeks and muzzle sides, a dark brow and a muzzle darkening to the nose,
  // black lips and eye liner, a dark line down the front of the forelegs, a tail darkening to a black tip over a
  // pale underside.
  const f0 = wolfFlow(p);
  const flow = norm(sub(f0, mul(n, dot(n, f0))));
  const along = dot(p, flow);
  const q = sub(mul(p, 34), mul(flow, along * 30));
  const strand = fbm(q[0], q[1], q[2], 3, 911);
  const ql = sub(mul(p, 6), mul(flow, along * 4.5));
  const clump = fbm(ql[0], ql[1], ql[2], 3, 917);
  const big = fbm(p[0] * 1.3, p[1] * 1.3, p[2] * 1.3, 3, 919);
  const ax = Math.abs(p[0]);
  const side = Math.sign(p[0] || 1);
  const head = smoothstep(-2.45, -2.7, p[2]) * smoothstep(3.55, 3.7, p[1]);
  const saddle = smoothstep(-0.1, 0.5, n[1] + (big - 0.5) * 0.5) * smoothstep(3.0, 3.45, p[1]) * smoothstep(-2.3, -1.6, p[2]) * (1 - head);
  // The tail: dark over its root (the tail gland), darker down its length over a pale underside, a black tip.
  const tail = face ? 0 : smoothstep(2.25, 2.45, p[2]);
  const tailTop = tail * smoothstep(2.5, 3.1, p[1]);
  const tailDown = tail * smoothstep(2.6, 1.6, p[1]);
  const tailUnder = tail * smoothstep(-0.2, -0.7, n[2]) * smoothstep(1.4, 1.9, p[1]);
  const tailTip = smoothstep(2.65, 2.85, p[2]) * smoothstep(1.45, 1.15, p[1]);
  const belly = smoothstep(-0.2, -0.7, n[1]) * smoothstep(2.7, 2.0, p[1]) * smoothstep(-2.6, -1.9, p[2]);
  const chest = smoothstep(-1.7, -2.15, p[2]) * smoothstep(3.55, 3.0, p[1]) * smoothstep(1.8, 2.3, p[1]) * smoothstep(0.55, 0.2, ax) * smoothstep(0.2, -0.4, n[2]);
  const inner = smoothstep(-0.1, -0.55, n[0] * side) * smoothstep(2.5, 1.8, p[1]);
  const legs = smoothstep(2.0, 1.4, p[1]);
  const feet = smoothstep(1.0, 0.35, p[1]);
  const claws = smoothstep(0.1, 0.04, p[1]) * smoothstep(-0.3, -0.75, n[2]);
  // The ruff: paler, longer guard hairs on the sides of the neck.
  const ruff = face ? 0 : smoothstep(-1.15, -1.6, p[2]) * smoothstep(0.15, 0.35, ax) * smoothstep(2.6, 3.0, p[1]) * smoothstep(3.95, 3.6, p[1]);
  const foreFront = smoothstep(-0.3, -0.85, n[2]) * smoothstep(1.7, 1.2, p[1]) * smoothstep(0.5, 0.75, p[1]) * smoothstep(-0.9, -1.2, p[2]) * smoothstep(-0.3, 0.3, n[0] * side + 0.3);
  // Face: cream cheeks below the eye line and on the muzzle sides, grey-tawny forehead, a dark brow patch, a dark
  // muzzle bridge, pale spots over the eyes, black lips.
  const cheek = head * smoothstep(0.18, 0.32, ax) * smoothstep(4.02, 3.85, p[1]) * smoothstep(-2.6, -2.95, p[2]);
  const muzzleSide = smoothstep(-3.35, -3.55, p[2]) * smoothstep(3.93, 3.78, p[1]) * smoothstep(0.02, 0.12, ax);
  const throat = smoothstep(-2.3, -2.7, p[2]) * smoothstep(3.75, 3.45, p[1]) * smoothstep(0.0, -0.5, n[1]);
  const bridge = smoothstep(-3.3, -3.6, p[2]) * smoothstep(3.95, 4.08, p[1]) * smoothstep(0.2, 0.05, ax) * 0.7;
  const muzzleTop = smoothstep(-3.75, -4.15, p[2]) * smoothstep(0.0, 0.5, n[1]);
  let browPatch = 0, eyeSpot = 0, rim = 0;
  for (const e of face ? WOLF_FACE_EYES : WOLF_EYES) {
    const d = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]);
    rim = Math.max(rim, smoothstep(0.125, 0.095, d));
    browPatch = Math.max(browPatch, smoothstep(0.2, 0.12, Math.hypot(p[0] - e[0] * 0.8, p[1] - e[1] - 0.06, p[2] - e[2] - 0.12)));
    eyeSpot = Math.max(eyeSpot, smoothstep(0.07, 0.03, Math.hypot(p[0] - e[0] * 0.75, p[1] - e[1] - 0.12, p[2] - e[2] + 0.02)));
  }
  const lipY = wolfFace([0, 3.71, -3.4])[1];
  const lip = smoothstep(-3.3, -3.55, p[2]) * smoothstep(-4.25, -4.1, p[2]) * smoothstep(0.035, 0.0, Math.abs(p[1] - lipY)) * smoothstep(0.1, 0.15, ax);
  const ears = smoothstep(4.32, 4.45, p[1]);
  const earInner = ears * smoothstep(0.05, -0.45, n[2]) * smoothstep(0.5, 0.34, ax + p[1] * 0 - (p[1] - 4.4) * 0.12);
  const earRim = ears * (1 - earInner) * smoothstep(4.6, 4.8, p[1]);
  // Agouti base: silver grey with a warmer cast in broad patches.
  let col = mix(hex("#81817e"), hex("#827869"), smoothstep(0.45, 0.8, big));
  col = mix(col, hex("#c4c3bf"), ruff * 0.55);
  col = mix(col, hex("#a08a6e"), clamp01(Math.max(legs * 0.55, ears * 0.45, head * 0.25)));
  col = mix(col, hex("#3a3836"), clamp01(Math.max(saddle * 0.85, tailTop * 0.7, tailDown * 0.45, bridge * 0.75, muzzleTop * 0.55, browPatch * 0.55, earRim * 0.8)));
  col = mix(col, hex("#d9d4c8"), clamp01(Math.max(belly * 0.85, chest * 0.8, inner * 0.6, feet * 0.45, tailUnder * 0.45, cheek * 0.72, muzzleSide * 0.8, throat * 0.85, eyeSpot * 0.8, earInner * 0.8)));
  col = mix(col, hex("#141110"), clamp01(Math.max(tailTip * 0.9, rim * 0.95, lip * 0.95, foreFront * 0.6, claws * 0.85)));
  // Banded hairs: a dark tip and a pale band along each strand; locks darken in their partings.
  const band = smoothstep(0.35, 0.75, strand);
  col = shade(col, 0.8 + band * 0.36);
  col = mix(col, shade(col, 0.6), smoothstep(0.4, 0.25, clump) * 0.5);
  const h = (strand - 0.5) * 0.03 + (clump - 0.5) * 0.03;
  return S(col, 0.78 + strand * 0.16, 0, h);
}

function buildWolf(): PartDef[] {
  const FUR = 0, NOSE = 1, EYE = 2;
  const legs: Solid[] = [];
  // Paws: an oval pad with four toes ahead, the front paws larger.
  const paw = (c: V3, k: number): void => {
    legs.push(move(ellipsoid(0.14 * k, 0.09, 0.17 * k), [c[0], c[1] + 0.005, c[2]]));
    for (const [dx, dz] of [[-0.095, -0.11], [-0.035, -0.16], [0.035, -0.16], [0.095, -0.11]] as const) {
      legs.push(move(ellipsoid(0.06 * k, 0.065, 0.07 * k), [c[0] + dx * k, c[1] - 0.01, c[2] + dz * k]));
    }
  };
  for (const sx of [1, -1]) {
    const X = (p: V3): V3 => [p[0] * sx, p[1], p[2]];
    // Foreleg: the shoulder blade slopes from the withers to the point of shoulder, the upper arm runs back to the
    // elbow (level with the brisket), the forearm drops straight to the wrist, the pastern slopes a little forward.
    legs.push(blend(0.14,
      limb(X([0.34, 3.55, -1.3]), X([0.42, 2.78, -1.92]), 0.24, 0.22), // shoulder blade under its muscle
      move(ellipsoid(0.24, 0.5, 0.36), X([0.4, 3.05, -1.62])), // deltoid and supraspinatus mass
      limb(X([0.42, 2.78, -1.92]), X([0.42, 2.05, -1.35]), 0.22, 0.17), // upper arm
      move(ellipsoid(0.2, 0.36, 0.26), X([0.42, 2.25, -1.4])), // triceps behind the upper arm
      limb(X([0.41, 2.05, -1.36]), X([0.39, 0.62, -1.4]), 0.19, 0.125), // forearm, muscular above, lean below
      limb(X([0.39, 0.62, -1.4]), X([0.38, 0.2, -1.54]), 0.118, 0.1), // pastern
    ));
    paw(X([0.38, 0.11, -1.6]), 1.1);
    // Hind leg: the hip over the hock, the thigh's muscle from hip to stifle and back over the buttock, the gaskin
    // from stifle to hock, the hock's point behind, a near-upright metatarsus.
    legs.push(blend(0.14,
      move(ellipsoid(0.36, 0.72, 0.6), X([0.42, 2.78, 1.72])), // thigh (biceps femoris, quadriceps)
      limb(X([0.44, 3.25, 1.72]), X([0.47, 2.08, 1.22]), 0.3, 0.2), // femur to the stifle
      limb(X([0.46, 2.08, 1.24]), X([0.42, 1.02, 1.98]), 0.22, 0.13), // gaskin to the hock
      move(ellipsoid(0.11, 0.16, 0.12), X([0.42, 1.02, 2.04])), // point of hock
      limb(X([0.42, 1.0, 1.98]), X([0.4, 0.2, 1.86]), 0.12, 0.1), // metatarsus
    ));
    paw(X([0.4, 0.11, 1.8]), 1.0);
  }
  // Torso: a deep, narrow ribcage (brisket at the elbows), a level back, a tucked loin and a sloping croup.
  const torso = blend(
    0.38,
    move(ellipsoid(0.64, 0.88, 1.2), [0, 2.88, -1.0]), // ribcage
    move(ellipsoid(0.46, 0.6, 0.48), [0, 2.75, -1.85]), // forechest and point of the breastbone
    move(ellipsoid(0.43, 0.5, 1.1), [0, 3.12, 0.6]), // loin, tucked under
    move(ellipsoid(0.55, 0.58, 0.62), [0, 3.12, 1.72]), // croup over the hips
    limb([0, 3.3, -1.7], [0, 3.88, -2.55], 0.58, 0.48), // neck, thick under the ruff
    move(ellipsoid(0.62, 0.78, 0.55), [0, 3.4, -2.0]), // the ruff's mass round the neck
    move(ellipsoid(0.36, 0.2, 0.7), [0, 3.62, -1.3]), // withers
  );
  const tail = blend(0.22,
    limb([0, 3.4, 2.22], [0, 3.1, 2.82], 0.18, 0.27),
    limb([0, 3.1, 2.82], [0, 2.3, 3.1], 0.27, 0.35),
    limb([0, 2.3, 3.1], [0, 1.5, 3.12], 0.35, 0.28),
    limb([0, 1.5, 3.12], [0, 1.08, 3.04], 0.28, 0.08),
  );
  // The coat: a thick ruff on the neck and shoulders, a long brushed tail, a belly fringe and breeches on the thighs,
  // short fur on the legs.
  const coatAmp = (p: V3): number => {
    const ruff = smoothstep(-0.9, -1.6, p[2]) * smoothstep(2.4, 3.0, p[1]);
    const tailF = smoothstep(2.2, 2.5, p[2]);
    const fringe = smoothstep(2.5, 2.2, p[1]) * smoothstep(1.0, 1.6, p[1]) * smoothstep(-2.0, -1.4, p[2]);
    const breeches = smoothstep(1.9, 2.3, p[2]) * smoothstep(1.6, 2.2, p[1]);
    const legsF = smoothstep(1.9, 1.3, p[1]);
    return 0.05 + ruff * 0.13 + tailF * 0.07 + fringe * 0.06 + breeches * 0.06 - legsF * 0.035;
  };
  const bodySolid = paint(furCoat(blend(0.2, blend(0.16, torso, ...legs), tail), coatAmp), FUR);
  const body = newMesh("WolfBody");
  sdfMesh(body, bodySolid, 0.1, () => "fur");
  // Head: a broad skull with a clear stop, a long deep muzzle, cheekbones, a lower jaw, the cheek ruff swept back,
  // tall ears set high, flattened front to back.
  const H = wolfHead, K = WOLF_HEAD_K;
  const ear = (sx: number): Solid => {
    const base: V3 = H([0.27 * sx, 4.3, -2.66]);
    const tip: V3 = H([0.36 * sx, 4.8, -2.6]);
    const slab = custom((x, y, z) => Math.abs(z - lerp(base[2], tip[2], clamp01((y - base[1]) / (tip[1] - base[1])))) - 0.075 * K, [base[0] - 0.4, base[1] - 0.3, base[2] - 0.2], [tip[0] + 0.4, tip[1] + 0.1, base[2] + 0.2]);
    return inter(limb(base, tip, 0.24 * K, 0.05 * K), slab);
  };
  const E = (rx: number, ry: number, rz: number, c: V3): Solid => move(ellipsoid(rx * K, ry * K, rz * K), H(c));
  const L = (a: V3, b: V3, ra: number, rb: number): Solid => limb(H(a), H(b), ra * K, rb * K);
  const skull = blend(
    0.16 * K,
    E(0.46, 0.42, 0.55, [0, 4.06, -2.82]), // cranium
    E(0.3, 0.11, 0.16, [0, 4.17, -3.1]), // brow ridge: the stop
    L([0, 3.95, -3.15], [0, 3.84, -3.96], 0.27, 0.18), // muzzle: long, deep and broad
    E(0.2, 0.19, 0.38, [0, 3.84, -3.55]), // the muzzle's flat sides
    L([0, 3.68, -3.0], [0, 3.67, -3.84], 0.21, 0.13), // lower jaw
    E(0.17, 0.15, 0.22, [0.27, 3.92, -3.02]), // cheekbones
    E(0.17, 0.15, 0.22, [-0.27, 3.92, -3.02]),
    L([0, 3.62, -2.25], [0, 3.95, -2.65], 0.46, 0.42), // neck stub hidden in the ruff
    ear(1),
    ear(-1),
  );
  const ruffAmp = (p: V3): number => {
    const q = wolfFaceSpace(p);
    return 0.03 + smoothstep(-2.95, -2.6, q[2]) * smoothstep(4.25, 3.9, q[1]) * 0.1;
  };
  const cheekRuff = blend(0.12, E(0.24, 0.3, 0.36, [0.33, 3.68, -2.48]), E(0.24, 0.3, 0.36, [-0.33, 3.68, -2.48]));
  const headSolid = union(
    paint(furCoat(blend(0.14, skull, cheekRuff), ruffAmp), FUR),
    paint(E(0.11, 0.088, 0.09, [0, 3.92, -4.12]), NOSE),
    paint(move(sphere(0.09), WOLF_EYES[0]!), EYE),
    paint(move(sphere(0.09), WOLF_EYES[1]!), EYE),
  );
  const head = newMesh("WolfHead");
  sdfMesh(head, headSolid, 0.066, (id) => (id === NOSE ? "nose" : id === EYE ? "eye" : "headfur"));
  // Feet on y = 0, centred on x and z.
  const b1 = meshBounds(body), b2 = meshBounds(head);
  wolfShift = [-(Math.min(b1.min[0], b2.min[0]) + Math.max(b1.max[0], b2.max[0])) / 2, -Math.min(b1.min[1], b2.min[1]), -(Math.min(b1.min[2], b2.min[2]) + Math.max(b1.max[2], b2.max[2])) / 2];
  transformMesh(body, xf(wolfShift));
  transformMesh(head, xf(wolfShift));
  return [
    { name: "body", mesh: body, pivot: "base-center", decorative: true, metallic: false, collision: "Hull" },
    { name: "head", mesh: head, pivot: "base-center", decorative: true, metallic: false, collision: "Hull" },
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// AF-MAT-01 material board (ADR-051): the twelve AETHERFORGE materials on one atlas, four tiles by three, each a
// bevelled plate with a raised panel and a boss, so flats, chamfers, curvature and edge wear all show.

function buildMaterialBoard(): PartDef[] {
  const board = newMesh("AfMaterialBoard");
  AF_MATERIAL_IDS.forEach((id, i) => {
    // Seen from the front (-Z), +X is on the left: M01 reads top left, M12 bottom right.
    const x = (1.5 - (i % 4)) * 1.9, y = 3.1 - Math.floor(i / 4) * 1.9;
    // Scales flow down the tile; every other material's grain runs across it.
    const grain: V3 = id === "M06" ? [0, 1, 0] : [1, 0, 0];
    const seed = hashInt(i, 0, 0, 51);
    chamferBox(board, xf([x, y, 0]), [0.8, 0.8, 0.14], 0.05, id, { grain, seed });
    chamferBox(board, xf([x - 0.16, y + 0.16, -0.21]), [0.48, 0.48, 0.08], 0.035, id, { grain, seed });
    cylinderMesh(board, xf([x + 0.42, y - 0.42, -0.225], [90, 0, 0]), 0.2, 0.1, 20, id, { grain, seed });
  });
  return [{ name: "board", mesh: board, pivot: "base-center", decorative: true, metallic: true, collision: "Box" }];
}

// ---------------------------------------------------------------------------------------------------------------
// AF-PRP-01A Mechanical Vault Chest (ADR-051): forged obsidian (M01) body and bevelled lid framed in engraved
// champagne gold (M03), an energy conduit (M11) round the body under the lid seam, a sapphire (M07) lock gem and
// lid medallion; 4.2 x 3.0 x 2.8 studs, pivot bottom centre, the lid on its rear hinge axis. Prop class.

/** A closed outline in counter-clockwise order (prismMesh expects it). */
const ccw = (poly: V2[]): V2[] => (poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]!; return a + p[0] * q[1] - q[0] * p[1]; }, 0) < 0 ? [...poly].reverse() : poly);

function buildVaultChest(): PartDef[] {
  const hw = 2.1, hd = 1.4, Hb = 1.9;
  const body = newMesh("VaultChestBody");
  const gold = (m: Mesh, t: V3, half: V3, bevel = 0.025): void => chamferBox(m, xf(t), half, bevel, "M03");
  // Gold plinth, obsidian core, gold corner posts.
  gold(body, [0, 0.12, 0], [hw, 0.12, hd], 0.04);
  chamferBox(body, xf([0, 1.07, 0]), [hw - 0.12, 0.83, hd - 0.12], 0.05, "M01", { seed: 0.4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) gold(body, [sx * (hw - 0.12), 1.07, sz * (hd - 0.12)], [0.13, 0.84, 0.13], 0.035);
  // Top rim bands (sunk into the core so no faces share a plane with it).
  for (const sz of [-1, 1]) gold(body, [0, 1.82, sz * (hd - 0.1)], [hw - 0.2, 0.07, 0.04]);
  for (const sx of [-1, 1]) gold(body, [sx * (hw - 0.1), 1.82, 0], [0.04, 0.07, hd - 0.2]);
  // The conduit: an M11 band at y 1.5, where its channel centre line runs (one lit floor, gold clamps along it).
  for (const sz of [-1, 1]) chamferBox(body, xf([0, 1.5, sz * (hd - 0.1)]), [hw - 0.24, 0.075, 0.035], 0.012, "M11");
  for (const sx of [-1, 1]) chamferBox(body, xf([sx * (hw - 0.1), 1.5, 0]), [0.035, 0.075, hd - 0.24], 0.012, "M11");
  // Lock: an engraved gold plate with a sapphire gem.
  gold(body, [0, 1.1, -hd + 0.02], [0.34, 0.6, 0.06], 0.03);
  chamferBox(body, xf([0, 1.1, -hd - 0.05]), [0.11, 0.3, 0.04], 0.03, "M07", { seed: 0.7 });
  // Astrolabe medallions either side of the lock: a gold ring round an engraved gold hub.
  for (const sx of [-1, 1]) {
    torusMesh(body, xf([sx * 1.15, 0.95, -hd - 0.01], [90, 0, 0]), 0.42, 0.045, 18, 5, "M03");
    cylinderMesh(body, xf([sx * 1.15, 0.95, -hd + 0.01], [90, 0, 0]), 0.2, 0.04, 16, "M03");
  }
  // Side handles: a mounting plate and a gold ring lying against the end wall.
  for (const sx of [-1, 1]) {
    gold(body, [sx * (hw - 0.04), 1.15, 0], [0.05, 0.14, 0.34], 0.02);
    torusMesh(body, xf([sx * (hw + 0.03), 0.92, 0], [0, 0, 90]), 0.26, 0.05, 14, 5, "M03");
  }

  // Lid: origin on the hinge line (back top edge of the body), front toward -Z; a bevelled obsidian block. Profiles
  // run from the hinge (0) to the front (D); turned about Y they extrude along X and map onto -Z.
  const lid = newMesh("VaultChestLid");
  const D = 2 * hd;
  const profile = ccw([[0, 0], [D, 0], [D, 0.35], [D - 0.45, 0.95], [0.45, 0.95], [0, 0.35]]);
  prismMesh(lid, xf([0, 0, 0], [0, 90, 0]), profile, hw - 0.06, "M01", { seed: 0.55 });
  // Gold straps over the lid, following its profile a hair proud.
  const grow = (k: number): V2[] => profile.map(([a, b]) => [lerp(D / 2, a, 1 + k / hd), b <= 0 ? 0.01 : b + k] as V2);
  for (const x of [-1.25, 1.25]) prismMesh(lid, xf([x, 0, 0], [0, 90, 0]), grow(0.035), 0.13, "M03");
  // Gold rails framing both lid ends along the bevelled profile (local z along the edge, turned about X).
  for (let i = 0; i < profile.length; i++) {
    const [s0, y0] = profile[i]!, [s1, y1] = profile[(i + 1) % profile.length]!;
    if (y0 === 0 && y1 === 0) continue; // the open bottom edge
    const dz = -(s1 - s0), dy = y1 - y0, len = Math.hypot(dz, dy);
    const rot: V3 = [(Math.atan2(-dy, dz) * 180) / Math.PI, 0, 0];
    // Neighbouring rails overlap at the corners: alternate their thickness so no two outer faces share a plane.
    for (const sx of [-1, 1]) chamferBox(lid, xf([sx * (hw - 0.06), (y0 + y1) / 2, -(s0 + s1) / 2], rot), [i % 2 ? 0.045 : 0.052, 0.04, len / 2 + 0.03], 0.015, "M03");
  }
  // Gold rails on the lid's top edges and its lower rim.
  for (const z of [-(D - 0.45), -0.45]) gold(lid, [0, 0.93, z], [hw - 0.08, 0.045, 0.045], 0.015);
  for (const z of [-D + 0.02, -0.02]) gold(lid, [0, 0.09, z], [hw - 0.04, 0.07, 0.045], 0.02);
  // Lid medallion: a gold ring round a sapphire boss, lying on the top.
  torusMesh(lid, xf([0, 0.98, -hd]), 0.4, 0.045, 18, 5, "M03");
  cylinderMesh(lid, xf([0, 0.98, -hd]), 0.18, 0.05, 16, "M07", { seed: 0.3 });
  // Hasp over the lock, and the hinge knuckles at the back.
  gold(lid, [0, -0.1, -D - 0.08], [0.18, 0.26, 0.03], 0.02);
  for (const x of [-1.25, 1.25]) cylinderMesh(lid, xf([x, 0.0, 0.06], [0, 0, 90]), 0.08, 0.2, 12, "M03");
  return [
    { name: "body", mesh: body, pivot: "base-center", decorative: false, metallic: true, collision: "Hull" },
    { name: "lid", mesh: lid, pivot: "hinge", decorative: false, metallic: true, collision: "Hull" },
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// AETHERFORGE Batch D (ADR-055): AF-PRP-01E weapon pedestal, AF-PRP-01C sapphire crystal cradle, AF-PRP-01B floating
// astrolabe relic (props) and AF-WPN-01 Aetherfang greatsword (hero), all in AF-MAT-01 materials. Front is -Z.

/** A symmetric outline from its right half (bottom to top, x >= 0): mirrored into one counter-clockwise polygon. */
const mirrored = (right: V2[]): V2[] => ccw([...right.filter(([x]) => x > 0).map(([x, y]) => [-x, y] as V2).reverse(), ...right]);

/** A hexagonal crystal along local +y: a flat-shaded shaft and a pyramid tip sunk a hair into it (no shared plane). */
function crystal(m: Mesh, at: Xf, r: number, shaft: number, tip: number, seed: number): void {
  const local = (p: V3): Xf => xfCompose(at, xf(p));
  cylinderMesh(m, local([0, shaft / 2, 0]), r, shaft / 2, 6, "M07", { smooth: false, seed });
  domeMesh(m, local([0, shaft - 0.02, 0]), r * 0.999, tip, 6, 1, "M07", { seed: seed + 0.1 });
}

function buildWeaponPedestal(): PartDef[] {
  const p = newMesh("WeaponPedestal");
  const gold = (t: V3, half: V3, bevel = 0.025): void => chamferBox(p, xf(t), half, bevel, "M03");
  // Three stepped obsidian tiers on a gold plinth band, each tier's top rim trimmed in gold.
  chamferBox(p, xf([0, 0.18, 0]), [2.5, 0.18, 1.5], 0.05, "M01", { seed: 0.2 });
  gold([0, 0.4, 0], [2.38, 0.06, 1.4], 0.03);
  chamferBox(p, xf([0, 0.7, 0]), [2.12, 0.26, 1.18], 0.05, "M01", { seed: 0.35 });
  gold([0, 0.98, 0], [2.02, 0.05, 1.08], 0.025);
  chamferBox(p, xf([0, 1.5, 0]), [1.55, 0.5, 0.86], 0.05, "M01", { seed: 0.5 });
  // Energy conduits (M11) round the middle tier and the upper tier's flanks, gold corner caps on the base.
  // M11 lights only channels centred on y = 0.3 + 0.6k (cyan at 0.3 and 1.5), so the conduits sit on those lines.
  for (const sz of [-1, 1]) chamferBox(p, xf([0, 0.3, sz * 1.51]), [2.2, 0.05, 0.03], 0.01, "M11");
  for (const sx of [-1, 1]) chamferBox(p, xf([sx * 2.51, 0.3, 0]), [0.03, 0.05, 1.2], 0.01, "M11");
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    gold([sx * 2.38, 0.21, sz * 1.38], [0.14, 0.19, 0.14], 0.03);
    chamferBox(p, xf([sx * 1.57, 1.5, sz * 0.6]), [0.03, 0.36, 0.05], 0.01, "M11");
  }
  // The front: a tall engraved gold panel with a sapphire gem, and a gold cornice over the upper tier.
  gold([0, 1.45, -0.89], [0.42, 0.42, 0.04], 0.03);
  chamferBox(p, xf([0, 1.45, -0.95], [0, 0, 45]), [0.2, 0.2, 0.05], 0.03, "M07", { seed: 0.6 });
  // A brushed silver cornice separates the upper tier from the top block.
  chamferBox(p, xf([0, 2.06, 0]), [1.66, 0.07, 0.96], 0.03, "M02", { seed: 0.62 });
  // A gold spine down the front, as on the plate: straps over the base and middle tiers and the top block.
  gold([0, 0.2, -1.54], [0.2, 0.16, 0.035], 0.02);
  gold([0, 0.7, -1.23], [0.17, 0.24, 0.04], 0.02);
  gold([0, 2.25, -0.69], [0.2, 0.1, 0.04], 0.02);
  chamferBox(p, xf([0, 2.25, 0]), [1.25, 0.13, 0.66], 0.04, "M01", { seed: 0.65 });
  // The cradle: an obsidian fork whose saddle (floor at y 3.0, 0.5 studs wide, open along Z) takes the greatsword
  // lying blade-forward on its edge; gold caps on the horns.
  const fork = mirrored([[0.9, 2.36], [0.98, 2.7], [1.2, 3.5], [0.9, 3.6], [0.55, 3.12], [0.25, 3.0]]);
  prismMesh(p, xf([0, 0, 0]), fork, 0.32, "M01", { seed: 0.75 });
  for (const sx of [-1, 1]) chamferBox(p, xf([sx * 1.04, 3.5, 0], [0, 0, sx * -18]), [0.2, 0.08, 0.36], 0.025, "M03");
  gold([0, 2.55, -0.32], [0.6, 0.12, 0.03], 0.02);
  // A gold liner in the saddle, where the blade rests (its top 0.02 above the obsidian floor).
  gold([0, 2.99, 0], [0.24, 0.03, 0.3], 0.01);
  return [{ name: "pedestal", mesh: p, pivot: "base-center", decorative: false, metallic: true, collision: "Box" }];
}

function buildCrystalCradle(): PartDef[] {
  // Cradle_Silver: a brushed silver base in two tiers with a gold rim, an energy band and four gold claws.
  const c = newMesh("CrystalCradle");
  cylinderMesh(c, xf([0, 0.12, 0]), 1.7, 0.12, 36, "M02", { seed: 0.2 });
  torusMesh(c, xf([0, 0.24, 0]), 1.65, 0.07, 36, 4, "M03");
  // The energy band between the tiers, on an M11 channel line (y 0.3) so it glows.
  cylinderMesh(c, xf([0, 0.3, 0]), 1.42, 0.06, 32, "M11");
  cylinderMesh(c, xf([0, 0.52, 0]), 1.3, 0.16, 32, "M02", { seed: 0.4 });
  torusMesh(c, xf([0, 0.7, 0]), 0.8, 0.09, 28, 4, "M03");
  // A sapphire bed round the crystal roots: its veins glow and lift the eye from the silver to the cluster.
  cylinderMesh(c, xf([0, 0.69, 0]), 0.72, 0.02, 24, "M07", { seed: 0.45 });
  // A claw: a round gold talon that rises from the upper tier, arches out and curls in over the crystals, sweeping
  // sideways as it climbs, so the four read as a cupped, turning grip from above and not as flat plates.
  // Spine points as [radius, height, sideways turn in degrees]; the tip closes to a point.
  const talon: Array<[number, number, number]> = [[1.12, 0.6, 0], [1.24, 0.98, 2], [1.26, 1.34, 5], [1.13, 1.66, 9], [0.92, 1.9, 14], [0.7, 2.03, 18], [0.52, 2.0, 21]];
  const width = [0.15, 0.14, 0.125, 0.105, 0.08, 0.05, 0];
  for (let k = 0; k < 4; k++) {
    const a = 45 + k * 90, r = (a * Math.PI) / 180;
    const spine = talon.map(([R, y, turn]) => {
      const t = r - (turn * Math.PI) / 180;
      return [Math.cos(t) * R, y, -Math.sin(t) * R] as V3;
    });
    tubeMesh(c, spine, width, 5, [Math.sin(r), 0, Math.cos(r)], "M03", { seed: 0.5 + k / 10, stretch: [1.3, 0.8] });
    const g = r + Math.PI / 4;
    domeMesh(c, xf([Math.cos(g) * 1.48, 0.23, -Math.sin(g) * 1.48]), 0.07, 0.06, 10, 2, "M07", { seed: 0.3 + k / 10 });
  }
  // Crystal_Cluster: a tall central crystal among eight leaning ones, origin on the cradle's top (layout y 0.68).
  const x = newMesh("CrystalCluster");
  crystal(x, xf([0, 0, 0]), 0.5, 2.95, 1.2, 0.1);
  const ring: Array<[number, number, number, number, number]> = [
    // angle, distance, lean (deg), radius, shaft length
    [10, 0.56, 22, 0.3, 1.85], [70, 0.5, 11, 0.25, 1.25], [118, 0.6, 26, 0.34, 2.15], [172, 0.52, 15, 0.22, 1.0],
    [205, 0.58, 19, 0.29, 1.7], [262, 0.48, 9, 0.2, 0.8], [296, 0.6, 27, 0.32, 1.95], [338, 0.44, 14, 0.21, 1.2],
  ];
  ring.forEach(([a, d, lean, r, len], i) => {
    const rad = (a * Math.PI) / 180;
    // Lean outward: tilt toward +x first, then turn that lean to the crystal's own direction from the centre.
    crystal(x, xfCompose(xf([Math.cos(rad) * d, 0.05, -Math.sin(rad) * d], [0, a, 0]), xf([0, 0, 0], [0, 0, -lean])), r, len, r * 2.2, 0.2 + i / 20);
  });
  // Two strays fallen outside the claws on the lower tier, breaking the ring's symmetry.
  for (const [a, lean, r, len] of [[150, 40, 0.19, 0.5], [24, 44, 0.16, 0.42]] as const) {
    const rad = (a * Math.PI) / 180;
    crystal(x, xfCompose(xf([Math.cos(rad) * 1.08, -0.34, -Math.sin(rad) * 1.08], [0, a, 0]), xf([0, 0, 0], [0, 0, -lean])), r, len, r * 2, 0.7 + a / 1000);
  }
  return [
    { name: "cradle", mesh: c, pivot: "base-center", decorative: false, metallic: true, collision: "Hull" },
    { name: "crystals", mesh: x, pivot: "base-center", decorative: true, metallic: false, collision: "Hull" },
  ];
}

function buildAstrolabeRelic(): PartDef[] {
  // Three concentric machined bands, each its own MeshPart about the sphere centre (origin) so game code can gimbal
  // them, linked by gold pivot pins: a chunky equatorial gold scale ring with graduation ticks, an upright patinated
  // bronze ring carrying a pointer needle (the rete), and a slim inner gold ring whose four prongs hold a sapphire core.
  // Gem studs sit at uneven angles, and the inner ring rests turned 22 degrees so no view is a flat crosshair.
  const band = (t: number, w: number, ch = 0.012): V2[] =>
    [[t, -w + ch], [t, w - ch], [t - ch, w], [-t + ch, w], [-t, w - ch], [-t, -w + ch], [-t + ch, -w], [t - ch, -w]];
  // A frame on the ring at angle `deg` (local x pointing out from the centre, y along the ring's axis).
  const on = (frame: Xf, R: number, deg: number): Xf =>
    xfCompose(frame, xf([Math.cos((deg * Math.PI) / 180) * R, 0, -Math.sin((deg * Math.PI) / 180) * R], [0, deg, 0]));
  const stud = (m: Mesh, frame: Xf, R: number, deg: number, seed: number): void =>
    domeMesh(m, xfCompose(on(frame, R - 0.01, deg), xf([0, 0, 0], [0, 0, -90])), 0.075, 0.07, 6, 1, "M07", { seed });
  // Gold pivot pins on both ends of a world axis, from radius r0 to r1.
  const pins = (m: Mesh, axis: "x" | "y", r0: number, r1: number): void => {
    for (const s of [-1, 1]) {
      const c = (s * (r0 + r1)) / 2;
      cylinderMesh(m, axis === "y" ? xf([0, c, 0]) : xf([c, 0, 0], [0, 0, 90]), 0.032, (r1 - r0) / 2, 8, "M03");
    }
  };

  const outer = newMesh("RelicOuter");
  const fo = xf([0, 0, 0]);
  torusMesh(outer, fo, 1.16, 0, 34, 0, "M03", { profile: band(0.06, 0.14, 0.016) });
  for (let k = 0; k < 12; k++) {
    // Graduation ticks proud of the band's outer face: long at the quarters, short between.
    const hy = k % 3 === 0 ? 0.1 : 0.06;
    prismMesh(outer, on(fo, 1.232, k * 30 + 5), ccw([[-0.012, -hy], [0.022, -hy], [0.022, hy], [-0.012, hy]]), 0.016, "M03");
  }
  [20, 140, 255].forEach((deg, i) => stud(outer, fo, 1.23, deg, 0.1 + i / 10));
  pins(outer, "x", 0.93, 1.11); // the middle ring turns on these

  const middle = newMesh("RelicMiddle");
  const fm = xf([0, 0, 0], [90, 0, 0]);
  torusMesh(middle, fm, 0.92, 0, 36, 0, "M04", { profile: band(0.035, 0.08) });
  // The rete: an arrow-tipped pointer needle in the ring's plane and its counterweight opposite.
  const needle = (deg: number, poly: V2[]): void => prismMesh(middle, xfCompose(fm, xf([0, 0, 0], [90, deg, 0])), ccw(poly), 0.018, "M03");
  needle(50, [[0.42, -0.03], [0.76, -0.012], [0.76, -0.055], [0.9, 0], [0.76, 0.055], [0.76, 0.012], [0.42, 0.03]]);
  needle(230, [[0.42, -0.045], [0.56, -0.065], [0.63, 0], [0.56, 0.065], [0.42, 0.045]]);
  [65, 250].forEach((deg, i) => stud(middle, fm, 0.955, deg, 0.4 + i / 10));
  pins(middle, "y", 0.68, 0.89); // the inner ring turns on these

  const inner = newMesh("RelicInner");
  const fi = xfCompose(xf([0, 0, 0], [0, 22, 0]), xf([0, 0, 0], [0, 0, 90]));
  torusMesh(inner, fi, 0.66, 0, 32, 0, "M03", { profile: band(0.028, 0.055, 0.01) });
  stud(inner, fi, 0.69, 160, 0.6);
  // The core: a sapphire octahedron held at its tips and its equator by four tapered silver prongs in the ring's plane.
  domeMesh(inner, xf([0, 0, 0], [0, 45, 0]), 0.34, 0.46, 4, 1, "M07", { seed: 0.7 });
  domeMesh(inner, xf([0, 0.01, 0], [180, 45, 0]), 0.34, 0.46, 4, 1, "M07", { seed: 0.8 });
  for (const [deg, from] of [[0, 0.44], [90, 0.22], [180, 0.44], [270, 0.22]] as const) {
    prismMesh(inner, xfCompose(on(fi, 0, deg), xf([0, 0, 0], [90, 0, 0])), ccw([[from, -0.03], [0.64, -0.045], [0.64, 0.045], [from, 0.03]]), 0.018, "M02");
  }
  return [
    { name: "outer", mesh: outer, pivot: "center", decorative: true, metallic: true, collision: "Box" },
    { name: "middle", mesh: middle, pivot: "center", decorative: true, metallic: true, collision: "Box" },
    { name: "inner", mesh: inner, pivot: "center", decorative: true, metallic: true, collision: "Box" },
  ];
}

function buildAetherfang(): PartDef[] {
  // Sword space: the origin is the grip pivot (the upper third of the grip), +Y runs up the blade and the cutting
  // edge faces -Z, matching RightGripAttachment. Pommel to tip: y -1.55 to 5.65 (7.2 studs).
  // Blade_Main: forged obsidian flats on a brushed silver bevel that tapers to a 0.04 edge all round (a real blade
  // section, so the tip reads as a point from every side), a silver fuller frame and a sapphire vein channel (the
  // emissive mask) inlaid 0.01 proud of both faces: unioned primitives cannot cut a recess.
  const blade = newMesh("AetherfangBlade");
  const edge: V2[] = [[0.3, 1.7], [0.3, 1.95], [0.54, 2.15], [0.56, 2.75], [0.49, 2.9], [0.53, 3.1], [0.5, 3.85], [0.44, 3.97], [0.47, 4.15], [0.4, 4.85], [0, 5.65]];
  const flats = edge.map(([w, y]) => (w === 0 ? [0, 5.4] : [w * 0.66, y]) as V2);
  const onX: V3 = [0, 90, 0];
  bevelSlab(blade, xf([0, 0, 0], onX), mirrored(edge), mirrored(flats), 0.11, 0.02, "M01", "M02", { seed: 0.22 });
  for (const sw of [-1, 1]) prismMesh(blade, xf([0, 0, 0], onX), ccw([[sw * 0.18, 2.05], [sw * 0.11, 2.05], [sw * 0.06, 4.62], [sw * 0.095, 4.62]]), 0.12, "M02");
  prismMesh(blade, xf([0, 0, 0], onX), mirrored([[0.07, 2.1], [0.045, 4.5], [0, 4.6]]), 0.12, "M07", { seed: 0.24 });

  // Hilt_Astrolabe: the ricasso cage holding the core, the crossguard with silver tips and gold brackets, three
  // interlocking gold orbital rings, the leather grip with diagonal wraps and gold ferrules, the octagonal pommel.
  const h = newMesh("AetherfangHilt");
  const gold = (t: V3, half: V3, rot: V3 = [0, 0, 0], bevel = 0.02): void => chamferBox(h, xf(t, rot), half, bevel, "M03");
  for (const sz of [-1, 1]) {
    gold([0, 1.42, sz * 0.4], [0.09, 0.4, 0.05]);
    // Obsidian shoulders flank the cage and step in toward the blade.
    prismMesh(h, xf([0, 0, 0], onX), ccw(sz > 0 ? [[0.45, 1.0], [0.62, 1.0], [0.6, 1.55], [0.45, 1.85]] : [[-0.62, 1.0], [-0.45, 1.0], [-0.45, 1.85], [-0.6, 1.55]]), 0.1, "M01", { seed: 0.31 });
  }
  gold([0, 1.82, 0], [0.13, 0.07, 0.5]);
  gold([0, 1.03, 0], [0.13, 0.05, 0.48]);
  chamferBox(h, xf([0, 0.86, 0]), [0.15, 0.13, 0.78], 0.04, "M02", { seed: 0.33 });
  for (const sz of [-1, 1]) chamferBox(h, xf([0, 0.8, sz * 0.8], [sz * 20, 0, 0]), [0.12, 0.1, 0.13], 0.03, "M02");
  gold([0, 0.86, 0], [0.19, 0.18, 0.28], [0, 0, 0], 0.03);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) domeMesh(h, xf([sx * 0.145, 0.86, sz * 0.52], [0, 0, sx * -90]), 0.045, 0.03, 8, 2, "M03");
  // The astrolabe: an equator round the guard and two meridians tilted 38 degrees either way from the blade plane's
  // normal, crossing at the hilt's flanks: a diagonal X from the face, a ring from the edge.
  // The pair is turned 30 degrees about the blade so the meridians read as rings, not lines, from the face.
  torusMesh(h, xf([0, 0.86, 0]), 0.66, 0.055, 40, 6, "M03");
  for (const tilt of [38, -38]) torusMesh(h, xfCompose(xf([0, 0.86, 0], [0, 30, 0]), xf([0, 0, 0], [90 + tilt, 0, 0])), 0.64, 0.055, 40, 6, "M03");
  cylinderMesh(h, xf([0, -0.25, 0]), 0.13, 0.73, 14, "M12", { seed: 0.41 });
  // Diagonal leather wrap bands (thin cylinders: a torus's fixed edge distance would bake as M12 stitching all over).
  for (let k = 0; k < 7; k++) cylinderMesh(h, xf([0, -0.85 + k * 0.2, 0], [0, 0, 16]), 0.142, 0.03, 14, "M12", { seed: 0.42 + k / 100 });
  for (const y of [0.5, -1.0]) cylinderMesh(h, xf([0, y, 0]), 0.165, 0.045, 16, "M03");
  cylinderMesh(h, xf([0, -1.22, 0], [0, 22.5, 0]), 0.2, 0.17, 8, "M01", { smooth: false, seed: 0.45 });
  domeMesh(h, xf([0, -1.38, 0], [180, 22.5, 0]), 0.2, 0.17, 8, 1, "M01", { seed: 0.46 });
  torusMesh(h, xf([0, -1.06, 0]), 0.2, 0.03, 16, 4, "M03");
  for (const sx of [-1, 1]) domeMesh(h, xf([sx * 0.18, -1.22, 0], [0, 0, sx * -90]), 0.07, 0.05, 6, 1, "M07", { seed: 0.47 });

  // Core_Sapphire: a faceted crystal (a long hexagonal bipyramid with sharp facets) held in the cage.
  const core = newMesh("AetherfangCore");
  domeMesh(core, xf([0, 1.41, 0], [0, 30, 0]), 0.3, 0.4, 6, 1, "M07", { seed: 0.51 });
  domeMesh(core, xf([0, 1.42, 0], [180, 30, 0]), 0.3, 0.32, 6, 1, "M07", { seed: 0.52 });
  return [
    { name: "blade", mesh: blade, pivot: "grip", decorative: true, metallic: true, collision: "Box" },
    { name: "hilt", mesh: h, pivot: "grip", decorative: true, metallic: true, collision: "Box" },
    { name: "core", mesh: core, pivot: "grip", decorative: true, metallic: false, collision: "Box" },
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// Asset table

export const HIFI_ASSETS: Record<HifiAssetName, AssetDef> = {
  "treasure-chest": {
    description: "Weathered iron-banded wooden treasure chest: hero prop, body + lid MeshParts (lid pivots on its hinge), one 2K PBR set with edge wear, 102.4 px/stud.",
    class: "hero",
    mapping: "atlas",
    mapSize: 2048,
    build: buildChest,
    material: chestMaterial,
    layout: () => ({ name: "TreasureChest", nodes: [
      { kind: "mesh", name: "Body", mesh: "treasure-chest/body" },
      { kind: "mesh", name: "Lid", mesh: "treasure-chest/lid", pos: [0, 2.2, 1.3] },
    ] }),
  },
  "dungeon-kit": {
    description: "Modular stone dungeon kit on a 4-stud grid (wall, wall-corner, floor, pillar, arch, doorway, stairs) sharing one 2K trim sheet, plus a tiling flagstone MaterialVariant suggestion; demo room of 31 pieces.",
    class: "kit",
    mapping: "trim",
    mapSize: 2048,
    build: buildDungeonKit,
    trim: DUNGEON_TRIM,
    pattern: dungeonPattern,
    tile: { row: "flagstones", studs: 4, size: 1024, baseMaterial: "Slate", name: "DungeonFlagstone" },
    layout: dungeonLayout,
  },
  wolf: {
    description: "Realistic grey wolf in a static display pose: creature, body + head MeshParts sculpted from anatomical landmarks with a fur coat silhouette, pivot at its feet, about 0.75 R15 heights tall, one 2K PBR set (silver-grey agouti banded fur, charcoal saddle, pale ruff, cream underparts and face mask, dark claws).",
    class: "creature",
    mapping: "atlas",
    mapSize: 2048,
    build: buildWolf,
    material: wolfMaterial,
    layout: () => ({ name: "Wolf", nodes: [
      { kind: "mesh", name: "Body", mesh: "wolf/body" },
      { kind: "mesh", name: "Head", mesh: "wolf/head" },
    ] }),
  },
  "af-material-board": {
    description: "AETHERFORGE AF-MAT-01 board: the twelve canonical PBR materials (M01-M12) as bevelled tiles with a raised panel and a boss on one 2K atlas, with an emissive mask for the M07, M09 and M11 veins; a lookdev reference, not a game prop.",
    class: "hero",
    mapping: "atlas",
    mapSize: 2048,
    build: buildMaterialBoard,
    material: afMaterial,
    layout: () => ({ name: "AfMaterialBoard", nodes: [{ kind: "mesh", name: "Board", mesh: "af-material-board/board" }] }),
  },
  "af-vault-chest": {
    description: "AETHERFORGE AF-PRP-01A Mechanical Vault Chest: forged obsidian body and bevelled lid framed in engraved champagne gold, a glowing energy conduit and sapphire lock gem (AF-MAT-01 M01, M03, M07, M11; emissive mask); prop, body + lid MeshParts (lid on its rear hinge), 4.2 x 3.0 x 2.8 studs, one 1K PBR set.",
    class: "prop",
    mapping: "atlas",
    mapSize: 1024,
    build: buildVaultChest,
    material: afMaterial,
    layout: () => ({ name: "VaultChest", nodes: [
      { kind: "mesh", name: "Body", mesh: "af-vault-chest/body" },
      { kind: "mesh", name: "Lid", mesh: "af-vault-chest/lid", pos: [0, 1.9, 1.4] },
    ] }),
  },
  "af-weapon-pedestal": {
    description: "AETHERFORGE AF-PRP-01E Weapon Pedestal: three stepped forged-obsidian tiers trimmed in engraved champagne gold with energy conduits, a gold front panel with a sapphire gem and a forked cradle whose saddle takes the Aetherfang greatsword (AF-MAT-01 M01, M03, M07, M11; emissive mask); prop, one MeshPart, 5.0 x 3.6 x 3.0 studs, pivot bottom centre, one 1K PBR set.",
    class: "prop",
    mapping: "atlas",
    mapSize: 1024,
    build: buildWeaponPedestal,
    material: afMaterial,
    layout: () => ({ name: "WeaponPedestal", nodes: [{ kind: "mesh", name: "Pedestal", mesh: "af-weapon-pedestal/pedestal" }] }),
  },
  "af-crystal-cradle": {
    description: "AETHERFORGE AF-PRP-01C Sapphire Crystal Cradle: a brushed-silver two-tier base with a gold rim, an energy band and four gold claws holding a cluster of glowing sapphire crystals (AF-MAT-01 M02, M03, M07, M11; emissive mask); prop, cradle + crystals MeshParts with a cyan PointLight (range 8), 3.5 x 4.8 x 3.5 studs, pivot bottom centre, one 1K PBR set.",
    class: "prop",
    mapping: "atlas",
    mapSize: 1024,
    build: buildCrystalCradle,
    material: afMaterial,
    layout: () => ({ name: "CrystalCradle", nodes: [
      { kind: "mesh", name: "Cradle", mesh: "af-crystal-cradle/cradle" },
      { kind: "mesh", name: "Crystals", mesh: "af-crystal-cradle/crystals", pos: [0, 0.68, 0], light: { type: "Point", color: "#00F0FF", brightness: 1.2, range: 8 } },
    ] }),
  },
  "af-astrolabe-relic": {
    description: "AETHERFORGE AF-PRP-01B Floating Astrolabe Relic: three concentric machined bands about one centre linked by gold pivot pins, a graduated equatorial gold ring, an upright patinated bronze ring with a pointer needle and a slim inner gold ring whose silver prongs hold a sapphire core, with cyan gem studs (AF-MAT-01 M02, M03, M04, M07; emissive mask); prop, three decorative ring MeshParts (CanCollide off) pivoted at the sphere centre for client gimbal rotation, 2.6 studs across, one 1K PBR set.",
    class: "prop",
    mapping: "atlas",
    mapSize: 1024,
    build: buildAstrolabeRelic,
    material: afMaterial,
    layout: () => ({ name: "AstrolabeRelic", nodes: [
      { kind: "mesh", name: "Outer", mesh: "af-astrolabe-relic/outer", pos: [0, 1.3, 0] },
      { kind: "mesh", name: "Middle", mesh: "af-astrolabe-relic/middle", pos: [0, 1.3, 0] },
      { kind: "mesh", name: "Inner", mesh: "af-astrolabe-relic/inner", pos: [0, 1.3, 0], light: { type: "Point", color: "#00F0FF", brightness: 0.6, range: 6 } },
    ] }),
  },
  "af-aetherfang": {
    description: "AETHERFORGE AF-WPN-01 Aetherfang Greatsword: a wide stepped forged-obsidian blade with a brushed-silver fuller frame and inlaid glowing sapphire veins, a gold ricasso cage holding a faceted sapphire core, a crossguard with silver tips, gold brackets and three interlocking gold orbital rings, a leather grip with diagonal wraps and an octagonal pommel (AF-MAT-01 M01, M02, M03, M07, M12; emissive mask); hero, blade + hilt + core MeshParts (CanCollide off), 7.2 studs long, guard 1.9 wide, blade 0.22 thick (0.24 over the inlays), pivot on the grip's upper third (+Y up the blade, cutting edge -Z) for RightGripAttachment, one 1K PBR set.",
    class: "hero",
    mapping: "atlas",
    // The brief's 2K atlas, at twice the hero density: a weapon is seen close. Its 256 px/stud needs mirrored blade
    // faces, which the atlas unwrap does not do (ADR-055).
    mapSize: 2048,
    texel: 204.8,
    build: buildAetherfang,
    material: afMaterial,
    layout: () => ({ name: "Aetherfang", nodes: [
      { kind: "mesh", name: "Blade", mesh: "af-aetherfang/blade" },
      { kind: "mesh", name: "Hilt", mesh: "af-aetherfang/hilt" },
      { kind: "mesh", name: "Core", mesh: "af-aetherfang/core", light: { type: "Point", color: "#00F0FF", brightness: 0.8, range: 6 } },
    ] }),
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Building, rendering and the manifest

export const HIFI_FORMAT = "rgblox-meshes/1";

export interface MapEntry {
  file: string;
  sha256: string;
  size: number;
  id?: string;
  recordedSha?: string;
}
export interface MeshPartEntry {
  obj: string;
  glb: string;
  /** sha256 over the OBJ and GLB bytes together: a recorded id is kept only while both are unchanged. */
  sha256: string;
  triangles: number;
  vertices: number;
  size: V3;
  bounds: { min: V3; max: V3 };
  texelDensity: number;
  pivot: MeshPivot;
  decorative: boolean;
  metallic: boolean;
  collision: PartDef["collision"];
  snap?: [number, number];
  id?: string;
  recordedSha?: string;
}
export interface MeshAssetEntry {
  description: string;
  class: MeshClass;
  mapping: "atlas" | "trim";
  /** Map size the UVs and densities refer to. */
  nominalMapSize: number;
  /** Size of the map files written. */
  mapSize: number;
  texelTarget: number;
  grid?: number;
  parts: Record<string, MeshPartEntry>;
  /** The four SurfaceAppearance maps, plus an emissive mask (EmissiveMaskContent) when a material emits. */
  maps: Record<MapName, MapEntry> & { emissive?: MapEntry };
  materialVariant?: { name: string; baseMaterial: string; studsPerTile: number; maps: Record<MapName, MapEntry> };
  qa: { grade: string; score: number; issues: FileIssue[] };
}
export interface HifiManifest {
  format: typeof HIFI_FORMAT;
  assets: Partial<Record<string, MeshAssetEntry>>;
}

export interface BuiltHifiAsset {
  name: HifiAssetName;
  def: AssetDef;
  parts: PartDef[];
  maps: PbrMaps;
  tile?: PbrMaps;
}

const sha256 = (...bufs: Array<Uint8Array | string>): string => {
  const h = createHash("sha256");
  for (const b of bufs) h.update(b);
  return h.digest("hex");
};

const geomMemo = new Map<HifiAssetName, PartDef[]>();

/** The asset's meshes with UVs and tangents (independent of the map size written). */
export function hifiGeometry(name: HifiAssetName): PartDef[] {
  const def = HIFI_ASSETS[name];
  if (!def) throw new Error(`unknown mesh asset ${String(name)} (${HIFI_ASSET_NAMES.join(", ")})`);
  let parts = geomMemo.get(name);
  if (!parts) {
    parts = def.build();
    const meshes = parts.map((p) => p.mesh);
    if (def.mapping === "atlas") unwrapAtlas(meshes, { size: def.mapSize, density: def.texel ?? MESH_CLASSES[def.class].texel, padding: PADDING });
    else for (const m of meshes) mapTrim(m, def.trim!);
    for (const m of meshes) computeTangents(m);
    geomMemo.set(name, parts);
  }
  return parts;
}

/** Builds an asset and bakes its maps at `mapSize` (a power of two; default the asset's own, 2048). */
export function buildHifiAsset(name: HifiAssetName, opts: { mapSize?: number } = {}): BuiltHifiAsset {
  const def = HIFI_ASSETS[name];
  const parts = hifiGeometry(name);
  const size = opts.mapSize ?? def.mapSize;
  if (!(size >= 64 && size <= 4096 && (size & (size - 1)) === 0)) throw new Error(`map size ${size} must be a power of two from 64 to 4096`);
  const maps = def.mapping === "atlas"
    ? bakeAtlas(parts.map((p) => p.mesh), size, def.material!, { padding: Math.max(1, Math.round((PADDING * size) / def.mapSize)) })
    : bakeTrim(def.trim!, size, def.pattern!);
  const tile = def.tile ? bakeTile(def.tile.row, def.tile.studs, Math.max(64, Math.round((def.tile.size * size) / def.mapSize)), def.pattern!) : undefined;
  return { name, def, parts, maps, ...(tile ? { tile } : {}) };
}

/** World placements of an asset's layout for previews (pos then Y rotation), mesh by part name. */
function layoutInstances(name: HifiAssetName, parts: PartDef[]): Array<{ mesh: Mesh; at: Xf }> {
  const byName = new Map(parts.map((p) => [`${name}/${p.name}`, p.mesh]));
  return HIFI_ASSETS[name].layout().nodes.map((n) => ({ mesh: byName.get(n.mesh)!, at: xf(n.pos ?? [0, 0, 0], n.rot ?? [0, 0, 0]) }));
}

/**
 * QA of an asset's files: budgets, texel density, topology, UVs, GLB attributes, maps; graded like the other QA.
 * `writtenSize` is the size the maps were actually written at (default the asset's own): texel density is measured
 * there, so maps written smaller than the design size report the density a player will see.
 */
export function qaHifiFiles(def: Pick<AssetDef, "class" | "mapping" | "mapSize" | "trim" | "texel">, parts: Array<{ name: string; mesh: Mesh; glb: Uint8Array; snap?: [number, number] }>, maps: Partial<Record<MapName | "emissive", Uint8Array>>, prefix: string, writtenSize = def.mapSize): { grade: "A" | "B" | "C" | "D" | "F"; score: number; issues: FileIssue[] } {
  const issues: FileIssue[] = [];
  const cls = MESH_CLASSES[def.class];
  const at = writtenSize !== def.mapSize ? ` with maps at ${writtenSize} px (designed for ${def.mapSize})` : "";
  for (const p of parts) {
    const file = `${prefix}${p.name}`;
    const st = meshStats(p.mesh, writtenSize);
    if (st.triangles > MESH_TRI_LIMIT) issues.push({ severity: "error", code: "mesh-triangle-budget", file, message: `${st.triangles} triangles exceed Roblox's ${MESH_TRI_LIMIT} per mesh` });
    else if (st.triangles > cls.maxTris) issues.push({ severity: "warning", code: "mesh-triangle-budget", file, message: `${st.triangles} triangles exceed the ${def.class} budget of ${cls.maxTris}` });
    const target = def.texel ?? cls.texel;
    const dev = Math.abs(st.texelDensity / target - 1);
    if (dev > TEXEL_TOLERANCE) issues.push({ severity: "warning", code: "mesh-texel-density", file, message: `${st.texelDensity} px/stud${at} is ${(dev * 100).toFixed(0)} % off the ${def.texel ? "asset's" : def.class} target ${target}` });
    issues.push(...checkMesh(p.mesh, `${file}.obj`, { mapSize: def.mapSize, padding: PADDING, ...(def.mapping === "trim" ? { trim: def.trim! } : {}) }));
    try {
      const g = readGlb(p.glb);
      for (const a of ["NORMAL", "POSITION", "TANGENT", "TEXCOORD_0"]) if (!g.attributes.includes(a)) issues.push({ severity: "error", code: "mesh-glb-attributes", file: `${file}.glb`, message: `missing ${a}` });
      if (g.triangles !== st.triangles) issues.push({ severity: "error", code: "mesh-glb-attributes", file: `${file}.glb`, message: `${g.triangles} triangles in the GLB, ${st.triangles} in the mesh` });
    } catch (e) {
      issues.push({ severity: "error", code: "mesh-glb-attributes", file: `${file}.glb`, message: (e as Error).message });
    }
    if (p.snap && p.snap.some((s) => s % KIT_GRID !== 0)) issues.push({ severity: "warning", code: "mesh-kit-off-grid", file, message: `footprint ${p.snap.join(" x ")} studs is not a multiple of the ${KIT_GRID}-stud grid` });
  }
  issues.push(...checkMaps(maps, prefix, parts.map((p) => p.mesh)));
  return { ...gradeOf(issues), issues };
}

const cleanId = (id: string): string => {
  const m = /^(?:rbxassetid:\/\/)?(\d{1,20})$/.exec(String(id).trim());
  if (!m || /^0+$/.test(m[1]!)) throw new Error(`not an asset id: ${JSON.stringify(id)} (expected rbxassetid://<number>)`);
  return `rbxassetid://${m[1]}`;
};

/**
 * Every file of an asset (paths relative to `assets/meshes/`) and its manifest entry. Recorded ids from `previous`
 * survive only for files whose hash is unchanged; the others are listed in `dropped`.
 */
export function renderHifiAsset(name: HifiAssetName, opts: { mapSize?: number; previous?: HifiManifest; preview?: number } = {}): { entry: MeshAssetEntry; files: Record<string, Buffer | string>; dropped: string[] } {
  const built = buildHifiAsset(name, opts.mapSize !== undefined ? { mapSize: opts.mapSize } : {});
  const def = built.def;
  const files: Record<string, Buffer | string> = {};
  const dropped: string[] = [];
  const old = opts.previous?.assets[name];
  const parts: Record<string, MeshPartEntry> = {};
  const qaParts: Array<{ name: string; mesh: Mesh; glb: Uint8Array; snap?: [number, number] }> = [];
  for (const p of built.parts) {
    const obj = meshToObj(p.mesh, `RGblox ${name}/${p.name} (ADR-035): ${def.description}`);
    const glb = meshToGlb(p.mesh, `${name}-${def.mapping === "trim" ? "trim" : "atlas"}`);
    const st = meshStats(p.mesh, built.maps.size); // the density of the maps actually written, not the design size
    const e: MeshPartEntry = {
      obj: `${name}/${p.name}.obj`,
      glb: `${name}/${p.name}.glb`,
      sha256: sha256(obj, glb),
      triangles: st.triangles,
      vertices: st.vertices,
      size: st.size,
      bounds: st.bounds,
      texelDensity: st.texelDensity,
      pivot: p.pivot,
      decorative: p.decorative,
      metallic: p.metallic,
      collision: p.collision,
      ...(p.snap ? { snap: p.snap } : {}),
    };
    const was = old?.parts[p.name];
    if (was?.id) {
      if (was.recordedSha === e.sha256) { e.id = was.id; e.recordedSha = e.sha256; } else dropped.push(p.name);
    }
    parts[p.name] = e;
    files[e.obj] = obj;
    files[e.glb] = glb;
    qaParts.push({ name: p.name, mesh: p.mesh, glb, ...(p.snap ? { snap: p.snap } : {}) });
  }
  const pngs = mapsToPng(built.maps);
  const mapEntries = {} as Record<MapName, MapEntry>;
  for (const k of MAP_NAMES) {
    const file = `${name}/${k}.png`;
    const e: MapEntry = { file, sha256: sha256(pngs[k]), size: built.maps.size };
    const was = old?.maps[k];
    if (was?.id) {
      if (was.recordedSha === e.sha256) { e.id = was.id; e.recordedSha = e.sha256; } else dropped.push(k);
    }
    mapEntries[k] = e;
    files[file] = pngs[k];
  }
  if (pngs.emissive) {
    const file = `${name}/emissive.png`;
    const e: MapEntry = { file, sha256: sha256(pngs.emissive), size: built.maps.size };
    const was = old?.maps.emissive;
    if (was?.id) {
      if (was.recordedSha === e.sha256) { e.id = was.id; e.recordedSha = e.sha256; } else dropped.push("emissive");
    }
    files[file] = pngs.emissive;
    (mapEntries as MeshAssetEntry["maps"]).emissive = e;
  }
  let materialVariant: MeshAssetEntry["materialVariant"];
  if (built.tile && def.tile) {
    const tp = mapsToPng(built.tile);
    const tm = {} as Record<MapName, MapEntry>;
    for (const k of MAP_NAMES) {
      const file = `${name}/tile-${k}.png`;
      const e: MapEntry = { file, sha256: sha256(tp[k]), size: built.tile.size };
      const was = old?.materialVariant?.maps[k];
      if (was?.id) {
        if (was.recordedSha === e.sha256) { e.id = was.id; e.recordedSha = e.sha256; } else dropped.push(`tile-${k}`);
      }
      tm[k] = e;
      files[file] = tp[k];
    }
    materialVariant = { name: def.tile.name, baseMaterial: def.tile.baseMaterial, studsPerTile: def.tile.studs, maps: tm };
  }
  const qa = qaHifiFiles(def, qaParts, pngs, `${name}/`, built.maps.size);
  const instances = layoutInstances(name, built.parts);
  files[`${name}/preview.png`] = renderContactSheet(instances, built.maps, opts.preview ?? 512);
  const entry: MeshAssetEntry = {
    description: def.description,
    class: def.class,
    mapping: def.mapping,
    nominalMapSize: def.mapSize,
    mapSize: built.maps.size,
    texelTarget: def.texel ?? MESH_CLASSES[def.class].texel,
    ...(def.mapping === "trim" ? { grid: KIT_GRID } : {}),
    parts,
    maps: mapEntries,
    ...(materialVariant ? { materialVariant } : {}),
    qa: { grade: qa.grade, score: qa.score, issues: qa.issues },
  };
  return { entry, files, dropped };
}

/**
 * Records uploaded ids for an asset: keys are part names, map names (color, normal, roughness, metalness) or
 * tile-<map>. Each file must still be the one the manifest describes (its bytes are passed in `read`).
 */
export function recordHifi(manifest: HifiManifest, name: string, ids: Record<string, string>, read: (rel: string) => Uint8Array | undefined): HifiManifest {
  const entry = manifest.assets[name];
  if (!entry) throw new Error(`the manifest has no mesh asset ${name}; write it first (model_build mode "meshes" write=true)`);
  const next: MeshAssetEntry = JSON.parse(JSON.stringify(entry)) as MeshAssetEntry;
  for (const [key, raw] of Object.entries(ids)) {
    const id = cleanId(raw);
    const part = next.parts[key];
    if (part) {
      const obj = read(part.obj), glb = read(part.glb);
      if (!obj || !glb || sha256(obj, glb) !== part.sha256) throw new Error(`${part.obj} / ${part.glb} do not match the manifest (write them again, upload the new file, then record its id)`);
      part.id = id;
      part.recordedSha = part.sha256;
      continue;
    }
    const tileKey = key.startsWith("tile-") ? (key.slice(5) as MapName) : undefined;
    const mapKey = (tileKey ?? key) as MapName | "emissive";
    const map = tileKey ? next.materialVariant?.maps[mapKey as MapName] : next.maps[mapKey];
    if (!map) throw new Error(`${name} has no part or map named ${key} (parts: ${Object.keys(next.parts).join(", ")}; maps: ${Object.keys(next.maps).join(", ")}${next.materialVariant ? `, tile-<map>` : ""})`);
    const bytes = read(map.file);
    if (!bytes || sha256(bytes) !== map.sha256) throw new Error(`${map.file} does not match the manifest (write it again, upload the new file, then record its id)`);
    map.id = id;
    map.recordedSha = map.sha256;
  }
  return { ...manifest, assets: { ...manifest.assets, [name]: next } };
}

/** Parses a manifest; returns an error string for a malformed one. */
export function parseHifiManifest(text: string): HifiManifest | { error: string } {
  try {
    const m = JSON.parse(text) as HifiManifest;
    if (m?.format !== HIFI_FORMAT || typeof m.assets !== "object" || !m.assets) return { error: `not a ${HIFI_FORMAT} manifest` };
    return m;
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** The blueprint (name, streaming mode and mesh nodes) of an asset's layout. */
export function hifiLayout(name: HifiAssetName): { name: string; streamingMode?: "Atomic"; nodes: LayoutNode[] } {
  const def = HIFI_ASSETS[name];
  if (!def) throw new Error(`unknown mesh asset ${String(name)} (${HIFI_ASSET_NAMES.join(", ")})`);
  return def.layout();
}

export const REPORT_FORMAT = "rgblox-mesh-report/1";

/** A mesh-pipeline report (the Blender scripts of the mesh-pipeline skill write it next to the files). */
export interface MeshReport {
  format: typeof REPORT_FORMAT;
  asset: string;
  description?: string;
  class: MeshClass;
  /** Size of the baked maps. */
  map_size: number;
  /** Files relative to assets/meshes/. */
  parts: Array<{ name: string; obj: string; glb: string; pivot?: MeshPivot; decorative?: boolean; metallic?: boolean; collision?: MeshPartEntry["collision"] }>;
  /** The four maps, plus an emissive mask when the source emits. */
  maps: Record<MapName, string> & { emissive?: string };
}

const ASSET_NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;
const PART_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

/**
 * The manifest entry of an externally made asset (mesh-pipeline report): statistics and QA from its own files, so it
 * is held to the same budgets, density and topology rules as the generated ones. Ids recorded for unchanged files
 * survive.
 */
export function importHifiReport(report: MeshReport, read: (rel: string) => Uint8Array | undefined, previous?: HifiManifest): { name: string; entry: MeshAssetEntry; dropped: string[] } {
  if (report?.format !== REPORT_FORMAT) throw new Error(`not a ${REPORT_FORMAT} report`);
  const name = String(report.asset);
  if (!ASSET_NAME.test(name)) throw new Error(`asset name ${JSON.stringify(name)} must be lowercase letters, digits and hyphens`);
  if ((HIFI_ASSET_NAMES as readonly string[]).includes(name)) throw new Error(`${name} is a generated asset; pick another name for an imported one`);
  const cls = MESH_CLASSES[report.class] ? report.class : undefined;
  if (!cls) throw new Error(`class must be one of ${Object.keys(MESH_CLASSES).join(", ")}`);
  const size = Number(report.map_size);
  if (!(size >= 64 && size <= 4096 && (size & (size - 1)) === 0)) throw new Error(`map_size ${report.map_size} must be a power of two from 64 to 4096`);
  if (!Array.isArray(report.parts) || !report.parts.length) throw new Error("the report lists no parts");
  const need = (rel: string): Uint8Array => {
    const b = read(String(rel));
    if (!b) throw new Error(`${rel} is missing (paths are relative to assets/meshes)`);
    return b;
  };
  const def = { class: cls, mapping: "atlas" as const, mapSize: size };
  const old = previous?.assets[name];
  const dropped: string[] = [];
  const keep = <T extends { sha256: string; id?: string; recordedSha?: string }>(e: T, was: T | undefined, key: string): T => {
    if (was?.id) {
      if (was.recordedSha === e.sha256) { e.id = was.id; e.recordedSha = e.sha256; } else dropped.push(key);
    }
    return e;
  };
  const parts: Record<string, MeshPartEntry> = {};
  const qaParts: Array<{ name: string; mesh: Mesh; glb: Uint8Array }> = [];
  for (const p of report.parts) {
    if (!PART_NAME.test(String(p.name)) || parts[p.name]) throw new Error(`part name ${JSON.stringify(p.name)} must be unique lowercase letters, digits and hyphens`);
    const obj = need(p.obj), glb = need(p.glb);
    const { mesh } = objToMesh(p.name, Buffer.from(obj).toString("utf8"));
    const st = meshStats(mesh, size);
    parts[p.name] = keep({
      obj: p.obj,
      glb: p.glb,
      sha256: sha256(obj, glb),
      triangles: st.triangles,
      vertices: st.vertices,
      size: st.size,
      bounds: st.bounds,
      texelDensity: st.texelDensity,
      pivot: p.pivot ?? "base-center",
      decorative: p.decorative ?? false,
      metallic: p.metallic ?? false,
      collision: p.collision ?? "Hull",
    }, old?.parts[p.name], p.name);
    qaParts.push({ name: p.name, mesh, glb });
  }
  const maps = {} as Record<MapName, MapEntry>;
  const bytes: Partial<Record<MapName, Uint8Array>> = {};
  for (const k of MAP_NAMES) {
    const file = report.maps?.[k];
    if (!file) throw new Error(`the report has no ${k} map`);
    bytes[k] = need(file);
    maps[k] = keep({ file, sha256: sha256(bytes[k]!), size }, old?.maps[k], k);
  }
  const emissive = report.maps?.emissive;
  const glow = emissive ? need(emissive) : undefined;
  if (emissive && glow) (maps as MeshAssetEntry["maps"]).emissive = keep({ file: emissive, sha256: sha256(glow), size }, old?.maps.emissive, "emissive");
  const qa = qaHifiFiles(def, qaParts, { ...bytes, ...(glow ? { emissive: glow } : {}) }, `${name}/`);
  return {
    name,
    entry: {
      description: report.description ?? `${name} (imported from a mesh-pipeline report)`,
      class: cls,
      mapping: "atlas",
      nominalMapSize: size,
      mapSize: size,
      texelTarget: MESH_CLASSES[cls].texel,
      parts,
      maps,
      qa: { grade: qa.grade, score: qa.score, issues: qa.issues },
    },
    dropped,
  };
}
