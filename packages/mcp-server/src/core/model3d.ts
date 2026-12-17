import { isPlainObject } from "../util/json.ts";
import { HIFI_FORMAT, KIT_GRID, MESH_CLASSES, MESH_TRI_LIMIT, TEXEL_TOLERANCE, type HifiManifest } from "./hifi-assets.ts";
import { gradeOf } from "./hifi-mesh.ts";
import { emitProceduralGenerator } from "./luau-emit.ts";
import { scopeRojoRefs } from "./refs.ts";
import { colorSeq, numSeq, implicitEnums } from "./seq.ts";

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

export const R15_SCALE_REFERENCE = {
  characterHeight: 5.5,
  characterWidth: 2,
  doorMinWidth: 4,
  doorMinHeight: 7,
  stairMaxRise: 1.2,
  ceilingTypical: 10,
  maxPartSize: 2048,
} as const;

export const COLOR_PRESETS: Record<string, Vec3> = {
  wood: [0.545, 0.369, 0.235],
  oak: [0.698, 0.502, 0.314],
  dark_wood: [0.31, 0.196, 0.125],
  stone: [0.471, 0.478, 0.49],
  slate: [0.318, 0.341, 0.376],
  concrete: [0.62, 0.627, 0.635],
  brick: [0.639, 0.294, 0.251],
  terracotta: [0.761, 0.412, 0.286],
  glass: [0.678, 0.847, 0.902],
  gold: [0.941, 0.753, 0.251],
  steel: [0.588, 0.616, 0.647],
  iron: [0.314, 0.329, 0.345],
  copper: [0.761, 0.447, 0.282],
  foliage: [0.227, 0.49, 0.247],
  pine: [0.161, 0.369, 0.22],
  grass: [0.29, 0.588, 0.267],
  bark: [0.353, 0.247, 0.165],
  sand: [0.863, 0.788, 0.596],
  snow: [0.953, 0.969, 0.988],
  obsidian: [0.118, 0.118, 0.145],
  marble: [0.918, 0.914, 0.894],
  white: [0.949, 0.949, 0.949],
  black: [0.098, 0.098, 0.106],
  neon_cyan: [0.118, 0.863, 0.98],
  neon_red: [0.98, 0.196, 0.235],
  neon_gold: [1, 0.8, 0.2],
  neon_green: [0.235, 0.961, 0.431],
  neon_purple: [0.686, 0.294, 0.98],
};

export const MATERIAL_PRESETS = [
  "Plastic",
  "SmoothPlastic",
  "Wood",
  "WoodPlanks",
  "Slate",
  "Concrete",
  "Brick",
  "Cobblestone",
  "Granite",
  "Marble",
  "Metal",
  "CorrodedMetal",
  "DiamondPlate",
  "Foil",
  "Grass",
  "Sand",
  "Snow",
  "Ice",
  "Glass",
  "Neon",
  "ForceField",
  "Fabric",
  "Asphalt",
  "Basalt",
  "CrackedLava",
  "Glacier",
  "Ground",
  "LeafyGrass",
  "Limestone",
  "Mud",
  "Pavement",
  "Rock",
  "Salt",
  "Sandstone",
] as const;

export type Model3dStyleName = "anime" | "horror" | "cozy" | "tactical" | "cyberpunk" | "simulator" | "glam" | "fantasy";
export type Model3dTemplateName =
  | "horror-corridor"
  | "anime-shrine"
  | "fps-cover-kit"
  | "cozy-island-cabin"
  | "runway-stage"
  | "obby-stage"
  | "stylized-weapon"
  | "vehicle-chassis";

export interface StylePalette {
  primary: string;
  secondary: string;
  accent: string;
  trim: string;
  wood: string;
  stone: string;
  light: string;
  primaryMat: string;
  trimMat: string;
}

export const STYLE_PALETTES: Record<Model3dStyleName, StylePalette> = {
  anime: {
    primary: "#DC2626",
    secondary: "#1E293B",
    accent: "#38BDF8",
    trim: "#FBBF24",
    wood: "#7C2D12",
    stone: "#64748B",
    light: "#BAE6FD",
    primaryMat: "SmoothPlastic",
    trimMat: "Slate",
  },
  horror: {
    primary: "#292524",
    secondary: "#1C1917",
    accent: "#DC2626",
    trim: "#44403C",
    wood: "#3F261A",
    stone: "#57534E",
    light: "#FDBA74",
    primaryMat: "WoodPlanks",
    trimMat: "Cobblestone",
  },
  cozy: {
    primary: "#E7CFA8",
    secondary: "#2C524E",
    accent: "#34D399",
    trim: "#92400E",
    wood: "#8B5E3C",
    stone: "#94A3B8",
    light: "#FEF08A",
    primaryMat: "WoodPlanks",
    trimMat: "Limestone",
  },
  tactical: {
    primary: "#475569",
    secondary: "#1E293B",
    accent: "#84CC16",
    trim: "#334155",
    wood: "#6B4F3A",
    stone: "#64748B",
    light: "#A3E635",
    primaryMat: "Concrete",
    trimMat: "DiamondPlate",
  },
  cyberpunk: {
    primary: "#170F2E",
    secondary: "#0D071A",
    accent: "#22D3EE",
    trim: "#F43F5E",
    wood: "#312E81",
    stone: "#1E1B4B",
    light: "#22D3EE",
    primaryMat: "Metal",
    trimMat: "SmoothPlastic",
  },
  simulator: {
    primary: "#2563EB",
    secondary: "#1E3A8A",
    accent: "#FACC15",
    trim: "#FFFFFF",
    wood: "#B45309",
    stone: "#CBD5E1",
    light: "#FDE047",
    primaryMat: "SmoothPlastic",
    trimMat: "Plastic",
  },
  glam: {
    primary: "#FCE7F3",
    secondary: "#52224E",
    accent: "#F472B6",
    trim: "#FCD34D",
    wood: "#831843",
    stone: "#F1F5F9",
    light: "#FDF2F8",
    primaryMat: "Marble",
    trimMat: "Foil",
  },
  fantasy: {
    primary: "#5B3A29",
    secondary: "#312E81",
    accent: "#C084FC",
    trim: "#F59E0B",
    wood: "#6B4423",
    stone: "#6B7280",
    light: "#DDD6FE",
    primaryMat: "Cobblestone",
    trimMat: "Slate",
  },
};

export const MODEL3D_NODE_KINDS = [
  "part",
  "group",
  "stairs",
  "arch",
  "room",
  "stack",
  "wheel",
  "tube",
  "wedge",
  "pillar",
  "tree",
  "fence",
  "light_fixture",
  "catenary",
  "boulder",
  "dome",
  "frame_trim",
  "prop_cluster",
  "hinge_door",
  "voxel",
  "mesh",
] as const;

export const MODEL3D_TEMPLATES: readonly Model3dTemplateName[] = [
  "horror-corridor",
  "anime-shrine",
  "fps-cover-kit",
  "cozy-island-cabin",
  "runway-stage",
  "obby-stage",
  "stylized-weapon",
  "vehicle-chassis",
] as const;

const MAX_EXPANDED_PARTS = 2000;
const MAX_COPIES = 200;

function round4(n: number): number {
  const r = Math.round(n * 10_000) / 10_000;
  return Object.is(r, -0) ? 0 : r;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function parseColor(input: string | number[] | undefined, fallback: Vec3 = [0.639, 0.635, 0.647]): Vec3 {
  if (!input) return fallback;
  if (Array.isArray(input) && input.length >= 3) {
    const r = Number(input[0]);
    const g = Number(input[1]);
    const b = Number(input[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return fallback;
    const scale = r > 1 || g > 1 || b > 1 ? 1 / 255 : 1;
    return [round4(clamp01(r * scale)), round4(clamp01(g * scale)), round4(clamp01(b * scale))];
  }
  if (typeof input === "string") {
    const key = input.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (COLOR_PRESETS[key]) return [...COLOR_PRESETS[key]!];
    const hex = input.trim().replace(/^#/, "");
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      return [
        round4(parseInt(hex.slice(0, 2), 16) / 255),
        round4(parseInt(hex.slice(2, 4), 16) / 255),
        round4(parseInt(hex.slice(4, 6), 16) / 255),
      ];
    }
    if (/^[0-9a-f]{3}$/i.test(hex)) {
      return [
        round4(parseInt(hex[0]! + hex[0]!, 16) / 255),
        round4(parseInt(hex[1]! + hex[1]!, 16) / 255),
        round4(parseInt(hex[2]! + hex[2]!, 16) / 255),
      ];
    }
  }
  return fallback;
}

export const IDENTITY_MAT: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export function matMul(a: Mat3, b: Mat3): Mat3 {
  const out: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i]![j] = round4(a[i]![0] * b[0]![j]! + a[i]![1] * b[1]![j]! + a[i]![2] * b[2]![j]!);
    }
  }
  return out;
}

export function matVec(m: Mat3, v: Vec3): Vec3 {
  return [
    round4(m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2]),
    round4(m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2]),
    round4(m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]),
  ];
}

/** Standard YXZ Euler (degrees) -> orthonormal 3x3 rotation matrix. */
export function eulerToMat(rxDeg = 0, ryDeg = 0, rzDeg = 0): Mat3 {
  const toRad = Math.PI / 180;
  const rx = rxDeg * toRad;
  const ry = ryDeg * toRad;
  const rz = rzDeg * toRad;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const mRx: Mat3 = [
    [1, 0, 0],
    [0, cx, -sx],
    [0, sx, cx],
  ];
  const mRy: Mat3 = [
    [cy, 0, sy],
    [0, 1, 0],
    [-sy, 0, cy],
  ];
  const mRz: Mat3 = [
    [cz, -sz, 0],
    [sz, cz, 0],
    [0, 0, 1],
  ];
  return matMul(mRy, matMul(mRx, mRz));
}

export function isOrthonormal(m: Mat3, tol = 1e-3): boolean {
  for (let i = 0; i < 3; i++) {
    const rLen = Math.hypot(m[i]![0], m[i]![1], m[i]![2]);
    const cLen = Math.hypot(m[0][i]!, m[1][i]!, m[2][i]!);
    if (Math.abs(rLen - 1) > tol || Math.abs(cLen - 1) > tol) return false;
  }
  const d01 = m[0][0] * m[0][1] + m[1][0] * m[1][1] + m[2][0] * m[2][1];
  const d02 = m[0][0] * m[0][2] + m[1][0] * m[1][2] + m[2][0] * m[2][2];
  const d12 = m[0][1] * m[0][2] + m[1][1] * m[1][2] + m[2][1] * m[2][2];
  return Math.abs(d01) <= tol && Math.abs(d02) <= tol && Math.abs(d12) <= tol;
}

export interface Transform {
  pos: Vec3;
  mat: Mat3;
  scale: Vec3;
}

function normalizeScale(s: number | Vec3 | undefined): Vec3 {
  if (typeof s === "number") return [s, s, s];
  if (Array.isArray(s) && s.length === 3) return [s[0], s[1], s[2]];
  return [1, 1, 1];
}

export function composeTransform(parent: Transform, pos: Vec3, mat: Mat3, scale: Vec3 = [1, 1, 1]): Transform {
  const scaledLocal: Vec3 = [pos[0] * parent.scale[0], pos[1] * parent.scale[1], pos[2] * parent.scale[2]];
  const rotated = matVec(parent.mat, scaledLocal);
  return {
    pos: [round4(parent.pos[0] + rotated[0]), round4(parent.pos[1] + rotated[1]), round4(parent.pos[2] + rotated[2])],
    mat: matMul(parent.mat, mat),
    scale: [parent.scale[0] * scale[0], parent.scale[1] * scale[1], parent.scale[2] * scale[2]],
  };
}

export function obbToAabb(pos: Vec3, mat: Mat3, size: Vec3): { min: Vec3; max: Vec3 } {
  const hx = size[0] / 2;
  const hy = size[1] / 2;
  const hz = size[2] / 2;
  const ex = Math.abs(mat[0][0]) * hx + Math.abs(mat[0][1]) * hy + Math.abs(mat[0][2]) * hz;
  const ey = Math.abs(mat[1][0]) * hx + Math.abs(mat[1][1]) * hy + Math.abs(mat[1][2]) * hz;
  const ez = Math.abs(mat[2][0]) * hx + Math.abs(mat[2][1]) * hy + Math.abs(mat[2][2]) * hz;
  return {
    min: [round4(pos[0] - ex), round4(pos[1] - ey), round4(pos[2] - ez)],
    max: [round4(pos[0] + ex), round4(pos[1] + ey), round4(pos[2] + ez)],
  };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-9) return [1, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function tubeTransform(from: Vec3, to: Vec3, radius: number, shape: "Cylinder" | "Block"): { pos: Vec3; mat: Mat3; size: Vec3; length: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const length = Math.max(0.05, Math.hypot(dx, dy, dz));
  const dir = norm([dx, dy, dz]);
  const pos: Vec3 = [round4((from[0] + to[0]) / 2), round4((from[1] + to[1]) / 2), round4((from[2] + to[2]) / 2)];
  const ref: Vec3 = Math.abs(dir[1]) < 0.99 ? [0, 1, 0] : [0, 0, 1];
  if (shape === "Cylinder") {
    const back = norm(cross(dir, ref));
    const up = cross(back, dir);
    const mat: Mat3 = [
      [round4(dir[0]), round4(up[0]), round4(back[0])],
      [round4(dir[1]), round4(up[1]), round4(back[1])],
      [round4(dir[2]), round4(up[2]), round4(back[2])],
    ];
    return { pos, mat, size: [round4(length), round4(radius * 2), round4(radius * 2)], length };
  }
  const right = norm(cross(ref, dir));
  const up = cross(dir, right);
  const mat: Mat3 = [
    [round4(right[0]), round4(up[0]), round4(dir[0])],
    [round4(right[1]), round4(up[1]), round4(dir[1])],
    [round4(right[2]), round4(up[2]), round4(dir[2])],
  ];
  return { pos, mat, size: [round4(radius * 2), round4(radius * 2), round4(length)], length };
}

function mirrorMatX(m: Mat3): Mat3 {
  return [
    [m[0][0], -m[0][1], -m[0][2]],
    [-m[1][0], m[1][1], m[1][2]],
    [-m[2][0], m[2][1], m[2][2]],
  ];
}

function mirrorMatZ(m: Mat3): Mat3 {
  return [
    [m[0][0], m[0][1], -m[0][2]],
    [m[1][0], m[1][1], -m[1][2]],
    [-m[2][0], -m[2][1], m[2][2]],
  ];
}

export interface PbrSpec {
  colorMap?: string;
  normalMap?: string;
  roughnessMap?: string;
  metalnessMap?: string;
  alphaMode?: "Overlay" | "Transparency";
  color?: string | number[];
}

export interface LightSpec {
  type?: "Point" | "Spot" | "Surface";
  color?: string | number[];
  brightness?: number;
  range?: number;
  angle?: number;
  face?: string;
  shadows?: boolean;
}

export interface HighlightSpec {
  fillColor?: string | number[];
  fillTransparency?: number;
  outlineColor?: string | number[];
  outlineTransparency?: number;
  depthMode?: "AlwaysOnTop" | "Occluded";
}

export interface PromptSpec {
  actionText: string;
  objectText?: string;
  distance?: number;
  holdDuration?: number;
}

export interface Modifiers {
  mirror?: "x" | "z" | "xz";
  repeat?: { count: number; step: Vec3; rotStep?: Vec3 };
  radial?: { count: number; radius: number; axis?: "y" | "x" | "z"; startDeg?: number; endDeg?: number; faceCenter?: boolean };
}

export interface SmokeSpec {
  enabled?: boolean;
  color?: string | number[];
  size?: number;
  opacity?: number;
  riseVelocity?: number;
}

export interface DecalSpec {
  face?: string;
  texture: string;
  color?: string | number[];
  transparency?: number;
}

export interface TextureSpec {
  face?: string;
  texture: string;
  studsPerTileU?: number;
  studsPerTileV?: number;
  color?: string | number[];
  transparency?: number;
}

export interface ParticlesSpec {
  texture?: string;
  color?: string | number[];
  rate?: number;
  lifetime?: [number, number];
  speed?: [number, number];
  size?: number;
  lightEmission?: number;
  enabled?: boolean;
}

export interface FireSpec {
  color?: string | number[];
  secondaryColor?: string | number[];
  heat?: number;
  size?: number;
  enabled?: boolean;
}

export interface PartNodeSpec extends Modifiers {
  kind?: "part";
  name?: string;
  shape?: "Block" | "Ball" | "Cylinder" | "Wedge" | "CornerWedge" | "Truss" | "Seat" | "VehicleSeat" | "Mesh" | "SpawnLocation";
  size: Vec3;
  pos?: Vec3;
  rot?: Vec3;
  color?: string | number[];
  material?: string;
  materialVariant?: string;
  transparency?: number;
  reflectance?: number;
  anchored?: boolean;
  canCollide?: boolean;
  canQuery?: boolean;
  castShadow?: boolean;
  meshId?: string;
  textureId?: string;
  collisionFidelity?: "Default" | "Hull" | "Box" | "PreciseConvexDecomposition";
  renderFidelity?: "Automatic" | "Precise" | "Performance";
  doubleSided?: boolean;
  pbr?: PbrSpec;
  light?: LightSpec;
  highlight?: HighlightSpec;
  prompt?: PromptSpec;
  smoke?: SmokeSpec;
  decals?: DecalSpec[];
  textures?: TextureSpec[];
  particles?: ParticlesSpec;
  fire?: FireSpec;
  attributes?: Record<string, unknown>;
  children?: BlueprintNode[];
}

export interface GroupNodeSpec extends Modifiers {
  kind: "group";
  name?: string;
  className?: "Model" | "Folder";
  pos?: Vec3;
  rot?: Vec3;
  scale?: number | Vec3;
  children: BlueprintNode[];
}

export interface StairsNodeSpec extends Modifiers {
  kind: "stairs";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  steps: number;
  width: number;
  rise: number;
  run: number;
  solid?: boolean;
  handrails?: boolean;
  railHeight?: number;
  material?: string;
  color?: string | number[];
  railColor?: string | number[];
}

export interface ArchNodeSpec extends Modifiers {
  kind: "arch";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  span: number;
  height: number;
  thickness: number;
  depth: number;
  segments?: number;
  material?: string;
  color?: string | number[];
}

export interface RoomOpeningSpec {
  wall: "N" | "S" | "E" | "W";
  offset?: number;
  width: number;
  height: number;
  bottom?: number;
  frame?: boolean;
  glass?: boolean;
}

export interface RoomNodeSpec extends Modifiers {
  kind: "room";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  size: Vec3;
  wallThickness?: number;
  floor?: boolean;
  roof?: "flat" | "gable" | "none";
  roofOverhang?: number;
  roofPitch?: number;
  openings?: RoomOpeningSpec[];
  wallMaterial?: string;
  wallColor?: string | number[];
  floorMaterial?: string;
  floorColor?: string | number[];
  roofMaterial?: string;
  roofColor?: string | number[];
  trimColor?: string | number[];
  detailPass?: boolean;
}

export interface StackNodeSpec extends Modifiers {
  kind: "stack";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  segments: number;
  height: number;
  bottomSize: [number, number];
  topSize: [number, number];
  shape?: "Block" | "Cylinder" | "Ball";
  twistDeg?: number;
  material?: string;
  color?: string | number[];
  topColor?: string | number[];
}

export interface WheelNodeSpec extends Modifiers {
  kind: "wheel";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  radius: number;
  width: number;
  tireColor?: string | number[];
  rimColor?: string | number[];
  spokes?: number;
  axis?: "x" | "z";
}

export interface TubeNodeSpec extends Modifiers {
  kind: "tube";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  from: Vec3;
  to: Vec3;
  radius: number;
  shape?: "Cylinder" | "Block";
  material?: string;
  color?: string | number[];
}

export interface WedgeNodeSpec extends Modifiers {
  kind: "wedge";
  name?: string;
  size: Vec3;
  pos?: Vec3;
  rot?: Vec3;
  color?: string | number[];
  material?: string;
  transparency?: number;
  reflectance?: number;
  anchored?: boolean;
  canCollide?: boolean;
  pbr?: PbrSpec;
  light?: LightSpec;
  highlight?: HighlightSpec;
  attributes?: Record<string, unknown>;
}

export interface PillarNodeSpec extends Modifiers {
  kind: "pillar";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  height?: number;
  radius?: number;
  round?: boolean;
  color?: string | number[];
  trimColor?: string | number[];
  material?: string;
}

export interface TreeNodeSpec extends Modifiers {
  kind: "tree";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  height?: number;
  style?: "round" | "pine" | "sakura";
  trunkColor?: string | number[];
  canopyColor?: string | number[];
}

export interface FenceNodeSpec extends Modifiers {
  kind: "fence";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  length?: number;
  height?: number;
  postSpacing?: number;
  rails?: number;
  color?: string | number[];
  material?: string;
}

export interface LightFixtureNodeSpec extends Modifiers {
  kind: "light_fixture";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  fixtureType?: "sconce" | "lantern" | "ceiling" | "spotlight";
  housingColor?: string | number[];
  lightColor?: string | number[];
  range?: number;
  brightness?: number;
  volumetric?: boolean;
  shadows?: boolean;
}

export interface CatenaryNodeSpec extends Modifiers {
  kind: "catenary";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  from: Vec3;
  to: Vec3;
  sag?: number;
  segments?: number;
  radius?: number;
  color?: string | number[];
  material?: string;
  bulbs?: boolean;
  bulbColor?: string | number[];
}

export interface BoulderNodeSpec extends Modifiers {
  kind: "boulder";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  size?: Vec3;
  seed?: number;
  lobes?: number;
  color?: string | number[];
  material?: string;
}

export interface DomeNodeSpec extends Modifiers {
  kind: "dome";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  radius?: number;
  height?: number;
  rings?: number;
  color?: string | number[];
  trimColor?: string | number[];
  material?: string;
  finial?: boolean;
}

export interface FrameTrimNodeSpec extends Modifiers {
  kind: "frame_trim";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  width: number;
  depth: number;
  height: number;
  trimHeight?: number;
  trimDepth?: number;
  color?: string | number[];
  material?: string;
}

export interface PropClusterNodeSpec extends Modifiers {
  kind: "prop_cluster";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  preset?: "forest-floor" | "urban-debris" | "dungeon-clutter" | "coastal-rocks" | "crystal-outcrop";
  radius?: number;
  count?: number;
  seed?: number;
  color?: string | number[];
  accentColor?: string | number[];
}

export interface HingeDoorNodeSpec extends Modifiers {
  kind: "hinge_door";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  width?: number;
  height?: number;
  thickness?: number;
  frameColor?: string | number[];
  doorColor?: string | number[];
  handleColor?: string | number[];
  material?: string;
  maxAngle?: number;
  dynamic?: boolean;
}

export type BlueprintNode =
  | PartNodeSpec
  | GroupNodeSpec
  | StairsNodeSpec
  | ArchNodeSpec
  | RoomNodeSpec
  | StackNodeSpec
  | WheelNodeSpec
  | TubeNodeSpec
  | WedgeNodeSpec
  | PillarNodeSpec
  | TreeNodeSpec
  | FenceNodeSpec
  | LightFixtureNodeSpec
  | CatenaryNodeSpec
  | BoulderNodeSpec
  | DomeNodeSpec
  | FrameTrimNodeSpec
  | PropClusterNodeSpec
  | HingeDoorNodeSpec
  | VoxelNodeSpec
  | MeshNodeSpec;

/**
 * A generated or imported mesh (ADR-035): `mesh` names "<asset>/<part>" in assets/meshes/manifest.json. The node's
 * position is the mesh's own origin (base centre, hinge or kit snap corner), which becomes the MeshPart's pivot. A
 * mesh whose id is not recorded yet is left out of the build and listed as pending.
 */
export interface MeshNodeSpec extends Modifiers {
  kind: "mesh";
  name?: string;
  mesh: string;
  pos?: Vec3;
  rot?: Vec3;
  anchored?: boolean;
  /** Default: false for decorative meshes, true otherwise. */
  canCollide?: boolean;
  castShadow?: boolean;
  light?: LightSpec;
  prompt?: PromptSpec;
  attributes?: Record<string, unknown>;
}

/** Spatial QA rules of mesh nodes (ADR-035). */
export const MESH_QA_RULES = [
  "mesh-unknown",
  "mesh-file-qa",
  "mesh-triangle-budget",
  "mesh-texel-density",
  "mesh-maps-missing",
  "mesh-stale-id",
  "mesh-kit-off-grid",
  "mesh-decorative-collision",
  "mesh-emissive-manual",
] as const;

/** Voxel art (ADR-015): layers bottom to top; each layer is rows from back (-Z) to front, characters from left (-X). */
export interface VoxelNodeSpec extends Modifiers {
  kind: "voxel";
  name?: string;
  pos?: Vec3;
  rot?: Vec3;
  /** Studs per voxel (default 1). */
  voxel?: number;
  /** Character -> colour, or { color, material, transparency }. "." and " " are empty. */
  palette: Record<string, string | number[] | { color: string | number[]; material?: string; transparency?: number }>;
  layers: string[][];
  material?: string;
  anchored?: boolean;
}

export interface Model3dBlueprint {
  name: string;
  className?: "Model" | "Folder";
  /** "welded" (ADR-015): one root part, every other part welded to it and unanchored, PrimaryPart set. */
  assembly?: "anchored" | "welded";
  /** Name of the root part of a welded assembly (default: the largest part). */
  rootPart?: string;
  /** Keep the root anchored (default true); false for props that physics or a tool moves. */
  anchorRoot?: boolean;
  template?: Model3dTemplateName;
  style?: Model3dStyleName;
  streamingMode?: "Default" | "Atomic" | "Persistent" | "PersistentPerPlayer";
  levelOfDetail?: "Automatic" | "StreamingMesh" | "Disabled";
  autoGround?: boolean;
  origin?: "bottom-center" | "center" | "preserve";
  attributes?: Record<string, unknown>;
  parts?: BlueprintNode[];
  children?: BlueprintNode[];
}

export interface RojoModelNode {
  name?: string;
  className: string;
  properties?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
  children?: RojoModelNode[];
}

export interface Model3dIssue {
  severity: "error" | "warning";
  code: string;
  part: string;
  message: string;
}

export interface Model3dQA {
  partCount: number;
  bounds: { min: Vec3; max: Vec3; size: Vec3; center: Vec3 };
  r15HeightRatio: number;
  complexityTier: "prop" | "hero" | "structure" | "heavy";
  issues: Model3dIssue[];
  /** Shared A-F grade (100 - 20 per error - 11 per warning, ADR-039); set by compileModel3d. */
  score?: number;
  grade?: "A" | "B" | "C" | "D" | "F";
}

export interface CompileModel3dResult {
  model: RojoModelNode;
  qa: Model3dQA;
  /** Mesh nodes left out because their mesh id is not recorded yet ("<node> (<asset>/<part>)"). */
  pendingMeshes?: string[];
}

interface InternalPart extends RojoModelNode {
  _pos: Vec3;
  _mat: Mat3;
  _size: Vec3;
}

function makePartNode(opts: {
  name: string;
  className?: string;
  shape?: string;
  size: Vec3;
  pos: Vec3;
  mat: Mat3;
  color?: string | number[];
  material?: string;
  materialVariant?: string;
  transparency?: number;
  reflectance?: number;
  anchored?: boolean;
  canCollide?: boolean;
  canQuery?: boolean;
  castShadow?: boolean;
  meshId?: string;
  textureId?: string;
  collisionFidelity?: string;
  renderFidelity?: string;
  doubleSided?: boolean;
  pbr?: PbrSpec;
  light?: LightSpec;
  highlight?: HighlightSpec;
  prompt?: PromptSpec;
  smoke?: SmokeSpec;
  decals?: DecalSpec[];
  textures?: TextureSpec[];
  particles?: ParticlesSpec;
  fire?: FireSpec;
  attributes?: Record<string, unknown>;
  children?: RojoModelNode[];
}): InternalPart {
  let cls = opts.className ?? "Part";
  const props: Record<string, unknown> = {
    Anchored: opts.anchored ?? true,
    CanCollide: opts.canCollide ?? true,
    Size: { Vector3: [round4(opts.size[0]), round4(opts.size[1]), round4(opts.size[2])] },
    CFrame: {
      CFrame: {
        position: [round4(opts.pos[0]), round4(opts.pos[1]), round4(opts.pos[2])],
        orientation: opts.mat.map((r) => [round4(r[0]), round4(r[1]), round4(r[2])]),
      },
    },
    Color: { Color3: parseColor(opts.color) },
    Material: opts.material ?? "SmoothPlastic",
  };
  if (opts.canQuery !== undefined) props.CanQuery = opts.canQuery;
  if (opts.materialVariant) props.MaterialVariant = opts.materialVariant;
  if (opts.transparency !== undefined) props.Transparency = round4(opts.transparency);
  if (opts.reflectance !== undefined) props.Reflectance = round4(opts.reflectance);
  // Roblox's performance guide: small parts rarely show a shadow worth its cost, and parts with no collision or
  // queries need no touch events either (ADR-015).
  if (opts.castShadow !== undefined) props.CastShadow = opts.castShadow;
  else if (Math.max(opts.size[0], opts.size[1], opts.size[2]) < 0.5) props.CastShadow = false;
  if (opts.canCollide === false && opts.canQuery === false) props.CanTouch = false;

  if (opts.shape === "Wedge") cls = "WedgePart";
  else if (opts.shape === "CornerWedge") cls = "CornerWedgePart";
  else if (opts.shape === "Truss") cls = "TrussPart";
  else if (opts.shape === "Seat") cls = "Seat";
  else if (opts.shape === "VehicleSeat") cls = "VehicleSeat";
  else if (opts.shape === "SpawnLocation") cls = "SpawnLocation";
  else if (opts.shape === "Mesh") cls = "MeshPart";
  else if (opts.shape === "Ball" || opts.shape === "Cylinder") props.Shape = opts.shape;

  if (cls === "MeshPart") {
    if (opts.meshId) props.MeshId = opts.meshId;
    if (opts.textureId) props.TextureID = opts.textureId;
    if (opts.collisionFidelity) props.CollisionFidelity = opts.collisionFidelity;
    if (opts.renderFidelity) props.RenderFidelity = opts.renderFidelity;
    if (opts.doubleSided !== undefined) props.DoubleSided = opts.doubleSided;
  }

  const children: RojoModelNode[] = [...(opts.children ?? [])];
  if (opts.pbr) {
    const pbrProps: Record<string, unknown> = {};
    if (opts.pbr.colorMap) pbrProps.ColorMap = opts.pbr.colorMap;
    if (opts.pbr.normalMap) pbrProps.NormalMap = opts.pbr.normalMap;
    if (opts.pbr.roughnessMap) pbrProps.RoughnessMap = opts.pbr.roughnessMap;
    if (opts.pbr.metalnessMap) pbrProps.MetalnessMap = opts.pbr.metalnessMap;
    if (opts.pbr.alphaMode) pbrProps.AlphaMode = opts.pbr.alphaMode;
    if (opts.pbr.color) pbrProps.Color = { Color3: parseColor(opts.pbr.color) };
    children.push({ name: "SurfaceAppearance", className: "SurfaceAppearance", properties: pbrProps });
  }
  if (opts.light) {
    const lt = opts.light.type ?? "Point";
    const lCls = lt === "Spot" ? "SpotLight" : lt === "Surface" ? "SurfaceLight" : "PointLight";
    const lProps: Record<string, unknown> = {
      Brightness: opts.light.brightness ?? 1.5,
      Range: opts.light.range ?? 16,
      Color: { Color3: parseColor(opts.light.color, [1, 0.94, 0.82]) },
      Shadows: opts.light.shadows ?? true,
    };
    if (opts.light.angle !== undefined && lCls !== "PointLight") lProps.Angle = opts.light.angle;
    if (opts.light.face && lCls !== "PointLight") lProps.Face = opts.light.face;
    children.push({ name: lCls, className: lCls, properties: lProps });
  }
  if (opts.highlight) {
    const hProps: Record<string, unknown> = {
      FillColor: { Color3: parseColor(opts.highlight.fillColor, [1, 0.9, 0.3]) },
      FillTransparency: opts.highlight.fillTransparency ?? 0.6,
      OutlineColor: { Color3: parseColor(opts.highlight.outlineColor, [1, 1, 1]) },
      OutlineTransparency: opts.highlight.outlineTransparency ?? 0,
      DepthMode: opts.highlight.depthMode ?? "AlwaysOnTop",
    };
    children.push({ name: "Highlight", className: "Highlight", properties: hProps });
  }
  if (opts.prompt) {
    children.push({
      name: "ProximityPrompt",
      className: "ProximityPrompt",
      properties: {
        ActionText: opts.prompt.actionText,
        ObjectText: opts.prompt.objectText ?? opts.name,
        MaxActivationDistance: opts.prompt.distance ?? 8,
        HoldDuration: opts.prompt.holdDuration ?? 0,
      },
    });
  }
  if (opts.smoke) {
    children.push({
      name: "Smoke",
      className: "Smoke",
      properties: {
        Enabled: opts.smoke.enabled ?? true,
        Color: { Color3: parseColor(opts.smoke.color, [0.85, 0.85, 0.88]) },
        Size: opts.smoke.size ?? 2.5,
        Opacity: opts.smoke.opacity ?? 0.35,
        RiseVelocity: opts.smoke.riseVelocity ?? 4,
      },
    });
  }
  if (opts.decals?.length) {
    for (const [idx, d] of opts.decals.entries()) {
      children.push({
        name: `Decal_${idx + 1}`,
        className: "Decal",
        properties: {
          Face: d.face ?? "Front",
          Texture: d.texture,
          ...(d.color ? { Color3: { Color3: parseColor(d.color) } } : {}),
          ...(d.transparency !== undefined ? { Transparency: round4(d.transparency) } : {}),
        },
      });
    }
  }
  if (opts.textures?.length) {
    for (const [idx, t] of opts.textures.entries()) {
      children.push({
        name: `Texture_${idx + 1}`,
        className: "Texture",
        properties: {
          Face: t.face ?? "Front",
          Texture: t.texture,
          StudsPerTileU: t.studsPerTileU ?? 4,
          StudsPerTileV: t.studsPerTileV ?? 4,
          ...(t.color ? { Color3: { Color3: parseColor(t.color) } } : {}),
          ...(t.transparency !== undefined ? { Transparency: round4(t.transparency) } : {}),
        },
      });
    }
  }
  if (opts.particles) {
    const pt = opts.particles;
    children.push({
      name: "ParticleEmitter",
      className: "ParticleEmitter",
      properties: {
        Enabled: pt.enabled ?? true,
        ...(pt.texture ? { Texture: pt.texture } : {}),
        Color: colorSeq([
          [0, parseColor(pt.color, [1, 0.9, 0.6])],
          [1, parseColor(pt.color, [1, 0.9, 0.6])],
        ]),
        Rate: pt.rate ?? 12,
        Lifetime: { NumberRange: pt.lifetime ?? [1.2, 2.4] },
        Speed: { NumberRange: pt.speed ?? [1, 3] },
        Size: numSeq([
          [0, pt.size ?? 0.6],
          [1, 0],
        ]),
        LightEmission: pt.lightEmission ?? 0.5,
      },
    });
  }
  if (opts.fire) {
    children.push({
      name: "Fire",
      className: "Fire",
      properties: {
        Enabled: opts.fire.enabled ?? true,
        Color: { Color3: parseColor(opts.fire.color, [1, 0.55, 0.15]) },
        SecondaryColor: { Color3: parseColor(opts.fire.secondaryColor, [1, 0.9, 0.4]) },
        Heat: opts.fire.heat ?? 8,
        Size: opts.fire.size ?? 4,
      },
    });
  }

  return {
    name: opts.name,
    className: cls,
    properties: props,
    ...(opts.attributes && Object.keys(opts.attributes).length ? { attributes: opts.attributes } : {}),
    ...(children.length ? { children } : {}),
    _pos: opts.pos,
    _mat: opts.mat,
    _size: opts.size,
  };
}

export function buildModel3dTemplate(
  template: Model3dTemplateName,
  styleName?: Model3dStyleName,
  customName?: string,
): Model3dBlueprint {
  const defaultStyle: Record<Model3dTemplateName, Model3dStyleName> = {
    "horror-corridor": "horror",
    "anime-shrine": "anime",
    "fps-cover-kit": "tactical",
    "cozy-island-cabin": "cozy",
    "runway-stage": "glam",
    "obby-stage": "simulator",
    "stylized-weapon": "cyberpunk",
    "vehicle-chassis": "simulator",
  };
  const resolvedStyle = styleName && STYLE_PALETTES[styleName] ? styleName : defaultStyle[template];
  const p = STYLE_PALETTES[resolvedStyle];

  switch (template) {
    case "horror-corridor":
      return {
        name: customName ?? "HorrorCorridor",
        parts: [
          {
            kind: "room",
            name: "HallwayShell",
            size: [14, 11, 24],
            roof: "flat",
            wallColor: p.wood,
            wallMaterial: p.primaryMat,
            floorColor: p.secondary,
            floorMaterial: "Slate",
            // The roof is the biggest surface: a quiet stone value, with the trim colour kept for the door frames.
            roofColor: p.stone,
            roofMaterial: "Slate",
            trimColor: p.trim,
            openings: [
              { wall: "N", width: 5, height: 8, bottom: 0, frame: true },
              { wall: "S", width: 5, height: 8, bottom: 0, frame: true },
            ],
          },
          { kind: "part", name: "CeilingBeam_N", pos: [0, 10.75, -6], size: [12.5, 0.5, 0.8], color: p.wood, material: "WoodPlanks" },
          { kind: "part", name: "CeilingBeam_S", pos: [0, 10.75, 6], size: [12.5, 0.5, 0.8], color: p.wood, material: "WoodPlanks" },
          { kind: "light_fixture", name: "CenterFixture", pos: [0, 10.5, 0], fixtureType: "ceiling", housingColor: p.trim, lightColor: p.light, range: 22, brightness: 1.8, volumetric: true, shadows: true },
          { kind: "light_fixture", name: "WallSconce_L", pos: [-6.0, 6.5, -3], fixtureType: "sconce", housingColor: p.trim, lightColor: p.accent, range: 14, brightness: 1.2, shadows: false },
          { kind: "light_fixture", name: "WallSconce_R", pos: [6.0, 6.5, 3], fixtureType: "sconce", housingColor: p.trim, lightColor: p.accent, range: 14, brightness: 1.2, shadows: false },
        ],
      };

    case "anime-shrine":
      return {
        name: customName ?? "AnimeShrine",
        parts: [
          { kind: "stack", name: "Dais", pos: [0, 0, 0], segments: 2, height: 2, bottomSize: [22, 16], topSize: [18, 12], color: p.stone, material: "Cobblestone" },
          { kind: "pillar", name: "ToriiPillar_L", pos: [-4.5, 2, 0], height: 10, radius: 0.7, round: true, color: p.primary, trimColor: p.secondary, material: p.primaryMat },
          { kind: "pillar", name: "ToriiPillar_R", pos: [4.5, 2, 0], height: 10, radius: 0.7, round: true, color: p.primary, trimColor: p.secondary, material: p.primaryMat },
          { kind: "part", name: "ToriiNuki", pos: [0, 9.6, 0], size: [12.2, 0.7, 0.9], color: p.primary, material: p.primaryMat },
          { kind: "part", name: "ToriiKasagi", pos: [0, 12.4, 0], size: [14.8, 0.8, 1.3], color: p.secondary, material: p.trimMat },
          { kind: "wedge", name: "KasagiTip_R", pos: [8.3, 12.6, 0], rot: [0, -90, 0], size: [1.3, 1.1, 1.8], color: p.secondary, material: p.trimMat, mirror: "x" },
          { kind: "part", name: "RelicPedestal", pos: [0, 2.75, -2], size: [2, 1.5, 2], color: p.stone, material: "Slate" },
          { kind: "part", name: "SacredCrystal", pos: [0, 4.6, -2], size: [1.1, 2.2, 1.1], color: p.accent, material: "Neon", highlight: { fillColor: p.accent, fillTransparency: 0.55, outlineColor: "#FFFFFF" }, prompt: { actionText: "Inspect Shrine", objectText: "Sacred Crystal" } },
          { kind: "light_fixture", name: "Lantern_L", pos: [-7, 2, 4.5], fixtureType: "lantern", housingColor: p.stone, lightColor: p.light, range: 18, brightness: 1.6, shadows: true },
          { kind: "light_fixture", name: "Lantern_R", pos: [7, 2, 4.5], fixtureType: "lantern", housingColor: p.stone, lightColor: p.light, range: 18, brightness: 1.6, shadows: false },
          { kind: "tree", name: "SakuraTree", pos: [-9.5, 0, -6.5], height: 13, style: "sakura", trunkColor: p.wood, canopyColor: "#F9A8D4" },
        ],
      };

    case "fps-cover-kit":
      return {
        name: customName ?? "FpsCoverKit",
        parts: [
          { kind: "part", name: "MainBarrier", pos: [0, 2.25, 0], size: [8, 4.5, 1.2], color: p.primary, material: "Concrete" },
          { kind: "wedge", name: "BarrierChamfer", pos: [0, 5.0, 0], rot: [0, 90, 0], size: [1.2, 1.0, 8], color: p.trim, material: p.trimMat },
          { kind: "part", name: "SideWing", pos: [4.6, 1.75, 2.0], size: [1.2, 3.5, 4.0], color: p.primary, material: "Concrete" },
          { kind: "part", name: "CrateBottom", pos: [-7, 1.5, 0], size: [3.2, 3, 3.2], color: p.wood, material: "WoodPlanks" },
          { kind: "part", name: "CrateTop", pos: [-7, 4.2, 0], size: [2.4, 2.4, 2.4], color: p.accent, material: "Metal" },
          { kind: "wedge", name: "TacticalRamp", pos: [9.5, 1.5, 0], size: [4.2, 3, 6], color: p.secondary, material: "DiamondPlate" },
          { kind: "part", name: "VantageDeck", pos: [9.5, 1.5, -5.5], size: [4.2, 3, 5], color: p.primary, material: "Concrete" },
          { kind: "fence", name: "DeckRail", pos: [11.4, 3, -5.5], rot: [0, 90, 0], length: 4.5, height: 3.5, color: p.trim, material: "Metal" },
        ],
      };

    case "cozy-island-cabin":
      return {
        name: customName ?? "CozyIslandCabin",
        parts: [
          {
            kind: "room",
            name: "CabinBody",
            size: [16, 10, 14],
            roof: "gable",
            roofPitch: 25,
            roofOverhang: 1.2,
            wallColor: p.wood,
            wallMaterial: p.primaryMat,
            floorColor: p.secondary,
            floorMaterial: "Wood",
            roofColor: p.trim,
            roofMaterial: "Slate",
            trimColor: p.primary,
            openings: [
              { wall: "S", width: 4.5, height: 7.5, bottom: 0, frame: true },
              { wall: "E", offset: 0, width: 4, height: 3.5, bottom: 3, frame: true, glass: true },
              { wall: "W", offset: 0, width: 4, height: 3.5, bottom: 3, frame: true, glass: true },
            ],
          },
          { kind: "stairs", name: "EntrySteps", pos: [0, 0, 8.2], steps: 2, width: 4.5, rise: 0.5, run: 0.8, color: p.stone, material: "Cobblestone" },
          { kind: "part", name: "Chimney", pos: [-6.5, 6.5, -3], size: [2.2, 13, 2.2], color: p.stone, material: "Cobblestone", smoke: { enabled: true, size: 2.5, opacity: 0.35 } },
          { kind: "light_fixture", name: "PorchLantern", pos: [3.2, 7.2, 7.6], fixtureType: "sconce", housingColor: p.trim, lightColor: p.light, range: 18, brightness: 1.5, shadows: true },
          { kind: "fence", name: "GardenFence", pos: [11.5, 0, 3], length: 7, height: 3.2, color: p.primary, material: "Wood" },
          { kind: "tree", name: "PineTree", pos: [11.5, 0, -4.5], height: 14, style: "pine", trunkColor: p.wood, canopyColor: "#15803D" },
        ],
      };

    case "runway-stage":
      return {
        name: customName ?? "RunwayStage",
        parts: [
          { kind: "part", name: "MainStage", pos: [0, 0.75, -8], size: [16, 1.5, 10], color: p.primary, material: "Marble", reflectance: 0.25 },
          { kind: "part", name: "Catwalk", pos: [0, 0.75, 6], size: [6, 1.5, 18], color: p.primary, material: "Marble", reflectance: 0.25 },
          { kind: "part", name: "NeonEdgeStrip", pos: [2.85, 1.56, 6], size: [0.25, 0.12, 18], color: p.accent, material: "Neon", mirror: "x" },
          { kind: "stairs", name: "StageSteps", pos: [0, 0, 16.6], rot: [0, 180, 0], steps: 3, width: 5, rise: 0.5, run: 0.8, color: p.secondary, material: "SmoothPlastic" },
          { kind: "arch", name: "BackdropArch", pos: [0, 1.5, -12], span: 12, height: 10.5, thickness: 1.2, depth: 1.4, color: p.accent, material: "SmoothPlastic" },
          { kind: "pillar", name: "StageColumn_L", pos: [-6.8, 1.5, -12], height: 11, radius: 0.75, round: true, color: p.primary, trimColor: p.trim, material: "Marble" },
          { kind: "pillar", name: "StageColumn_R", pos: [6.8, 1.5, -12], height: 11, radius: 0.75, round: true, color: p.primary, trimColor: p.trim, material: "Marble" },
          { kind: "part", name: "LightTruss", pos: [0, 12.9, -12], size: [15.5, 0.6, 1.0], color: p.secondary, material: "Metal" },
          { kind: "light_fixture", name: "RunwaySpot", pos: [0, 12.3, -12], fixtureType: "spotlight", housingColor: p.secondary, lightColor: p.light, range: 32, brightness: 2.4, volumetric: true, shadows: true },
        ],
      };

    case "obby-stage":
      return {
        name: customName ?? "ObbyStage",
        parts: [
          { kind: "part", name: "StartPad", pos: [0, 0.6, 0], size: [8, 1.2, 8], color: p.primary, material: p.primaryMat },
          { kind: "part", name: "JumpPad", pos: [0, 0.6, -7.5], size: [4.5, 1.0, 4.5], color: p.accent, material: "SmoothPlastic", repeat: { count: 3, step: [0, 0.8, -5.5] } },
          // Posts under the raised pads, so they read as built rather than floating.
          { kind: "part", name: "PadPost_2", pos: [0, 0.45, -13], size: [1.4, 0.9, 1.4], color: p.primary, material: p.primaryMat },
          { kind: "part", name: "PadPost_3", pos: [0, 0.85, -18.5], size: [1.4, 1.7, 1.4], color: p.primary, material: p.primaryMat },
          { kind: "part", name: "KillBar", pos: [0, 1.45, -7.5], size: [4.5, 0.5, 0.5], color: "#EF4444", material: "Neon", canCollide: false },
          { kind: "part", name: "CheckpointPad", pos: [0, 0.6, -24.5], size: [6, 1.2, 6], color: p.accent, material: "SmoothPlastic", highlight: { fillColor: p.accent, fillTransparency: 0.7, outlineColor: "#FFFFFF" } },
          { kind: "arch", name: "FinishGate", pos: [0, 1.2, -24.5], span: 5.5, height: 8, thickness: 0.7, depth: 0.8, color: p.trim, material: "Neon" },
        ],
      };

    case "stylized-weapon":
      return {
        name: customName ?? "StylizedBlade",
        parts: [
          { kind: "part", name: "Pommel", shape: "Ball", pos: [0, 0.5, 0], size: [0.9, 0.9, 0.9], color: p.trim, material: "Metal" },
          { kind: "part", name: "Grip", shape: "Cylinder", pos: [0, 1.75, 0], rot: [0, 0, 90], size: [1.6, 0.45, 0.45], color: p.secondary, material: "Fabric" },
          { kind: "part", name: "Crossguard", pos: [0, 2.75, 0], size: [3.2, 0.45, 0.7], color: p.trim, material: "Metal" },
          { kind: "part", name: "BladeSpine", pos: [0, 5.75, 0], size: [0.55, 5.55, 0.3], color: p.secondary, material: "Metal" },
          { kind: "part", name: "EnergyEdge", pos: [0.35, 5.75, 0], size: [0.16, 5.4, 0.24], color: p.accent, material: "Neon", mirror: "x", highlight: { fillColor: p.accent, fillTransparency: 0.65, outlineColor: p.trim } },
          { kind: "wedge", name: "BladeTip", pos: [0, 9.2, 0], size: [0.3, 1.35, 0.85], rot: [0, 90, 0], color: p.accent, material: "Neon" },
        ],
      };

    case "vehicle-chassis":
      return {
        name: customName ?? "VehicleChassis",
        parts: [
          { kind: "part", name: "LowerFrame", pos: [0, 1.5, 0], size: [5.8, 1.1, 12], color: p.secondary, material: "Metal" },
          { kind: "part", name: "DriverSeat", shape: "VehicleSeat", pos: [0, 2.35, -0.4], size: [2, 0.6, 2], color: "#1E293B", material: "Fabric" },
          { kind: "wedge", name: "FrontHood", pos: [0, 2.35, -4.1], size: [5.4, 0.6, 3.6], color: p.primary, material: p.primaryMat },
          { kind: "part", name: "CabinPillar", pos: [2.2, 3.2, 1.8], size: [0.4, 2.3, 0.4], color: p.secondary, material: "Metal", mirror: "x" },
          { kind: "part", name: "CabinRoof", pos: [0, 4.55, 0.5], size: [5.2, 0.4, 4.6], color: p.primary, material: p.primaryMat },
          { kind: "part", name: "Headlight", pos: [2.0, 1.5, -6.1], size: [0.8, 0.5, 0.2], color: p.light, material: "Neon", castShadow: false, mirror: "x", light: { type: "Spot", color: p.light, range: 36, brightness: 2.2, angle: 60, face: "Front", shadows: false } },
          { kind: "part", name: "Taillight", pos: [2.0, 1.6, 6.1], size: [0.9, 0.4, 0.2], color: "#EF4444", material: "Neon", castShadow: false, mirror: "x" },
          { kind: "wheel", name: "Wheel_Front", pos: [3.2, 1.15, -3.6], radius: 1.15, width: 0.9, tireColor: "#111827", rimColor: p.accent, spokes: 5, mirror: "x" },
          { kind: "wheel", name: "Wheel_Rear", pos: [3.2, 1.15, 3.6], radius: 1.15, width: 0.9, tireColor: "#111827", rimColor: p.accent, spokes: 5, mirror: "x" },
        ],
      };
  }
}

export function compileModel3d(rawBlueprint: Model3dBlueprint, opts: { meshes?: HifiManifest } = {}): CompileModel3dResult {
  if (!rawBlueprint || typeof rawBlueprint.name !== "string" || !rawBlueprint.name.trim()) {
    throw new Error("Blueprint requires a non-empty string 'name'");
  }
  const tplBp = rawBlueprint.template ? buildModel3dTemplate(rawBlueprint.template, rawBlueprint.style, rawBlueprint.name) : undefined;
  const blueprint: Model3dBlueprint = tplBp
    ? {
        ...tplBp,
        ...rawBlueprint,
        parts: [...(tplBp.parts ?? []), ...(rawBlueprint.parts ?? rawBlueprint.children ?? [])],
      }
    : rawBlueprint;
  const nodes = blueprint.parts ?? blueprint.children ?? [];
  const designIssues: Model3dIssue[] = [];
  const pendingMeshes: string[] = [];
  const meshNoted = new Set<string>();
  let partBudget = 0;

  const trackPart = (): void => {
    partBudget++;
    if (partBudget > MAX_EXPANDED_PARTS) {
      throw new Error(`3D blueprint exceeds max expanded part limit (${MAX_EXPANDED_PARTS})`);
    }
  };

  const expandModifiers = (node: BlueprintNode, xf: Transform, suffix = ""): RojoModelNode[] => {
    // Expand repeat/radial/mirror uniformly by wrapping into sub-transforms without mutating node.
    const instances: Array<{ xf: Transform; tag: string; mirrorX?: boolean; mirrorZ?: boolean }> = [];
    if (node.repeat) {
      const count = Math.max(1, Math.min(MAX_COPIES, Math.floor(node.repeat.count)));
      if (node.repeat.count > MAX_COPIES) {
        designIssues.push({ severity: "warning", code: "repeat-capped", part: node.name ?? node.kind ?? "node", message: `repeat count capped to ${MAX_COPIES}` });
      }
      const rotStep = node.repeat.rotStep ?? [0, 0, 0];
      for (let i = 0; i < count; i++) {
        const stepPos: Vec3 = [node.repeat.step[0] * i, node.repeat.step[1] * i, node.repeat.step[2] * i];
        const stepMat = eulerToMat(rotStep[0] * i, rotStep[1] * i, rotStep[2] * i);
        instances.push({ xf: composeTransform(xf, stepPos, stepMat), tag: `${suffix}_${i + 1}` });
      }
    } else if (node.radial) {
      const count = Math.max(1, Math.min(MAX_COPIES, Math.floor(node.radial.count)));
      const axis = node.radial.axis ?? "y";
      const start = node.radial.startDeg ?? 0;
      const end = node.radial.endDeg ?? 360;
      const fullCircle = Math.abs(end - start - 360) < 1e-3;
      const denom = fullCircle ? count : Math.max(1, count - 1);
      for (let i = 0; i < count; i++) {
        const deg = start + ((end - start) * i) / denom;
        const rad = (deg * Math.PI) / 180;
        const r = node.radial.radius;
        let offset: Vec3;
        let rot: Mat3 = IDENTITY_MAT;
        if (axis === "y") {
          offset = [Math.cos(rad) * r, 0, Math.sin(rad) * r];
          if (node.radial.faceCenter !== false) rot = eulerToMat(0, -deg, 0);
        } else if (axis === "x") {
          offset = [0, Math.cos(rad) * r, Math.sin(rad) * r];
          if (node.radial.faceCenter !== false) rot = eulerToMat(deg, 0, 0);
        } else {
          offset = [Math.cos(rad) * r, Math.sin(rad) * r, 0];
          if (node.radial.faceCenter !== false) rot = eulerToMat(0, 0, deg);
        }
        instances.push({ xf: composeTransform(xf, offset, rot), tag: `${suffix}_${i + 1}` });
      }
    } else {
      instances.push({ xf, tag: suffix });
    }

    const withMirror: typeof instances = [];
    for (const inst of instances) {
      if (!node.mirror) {
        withMirror.push(inst);
        continue;
      }
      if (node.mirror === "x") {
        withMirror.push({ ...inst, tag: `${inst.tag}_R` });
        withMirror.push({ ...inst, tag: `${inst.tag}_L`, mirrorX: true });
      } else if (node.mirror === "z") {
        withMirror.push({ ...inst, tag: `${inst.tag}_F` });
        withMirror.push({ ...inst, tag: `${inst.tag}_B`, mirrorZ: true });
      } else {
        withMirror.push({ ...inst, tag: `${inst.tag}_FR` });
        withMirror.push({ ...inst, tag: `${inst.tag}_FL`, mirrorX: true });
        withMirror.push({ ...inst, tag: `${inst.tag}_BR`, mirrorZ: true });
        withMirror.push({ ...inst, tag: `${inst.tag}_BL`, mirrorX: true, mirrorZ: true });
      }
    }

    const out: RojoModelNode[] = [];
    for (const inst of withMirror) {
      out.push(...compileNodeSingle(node, inst.xf, inst.tag, inst.mirrorX ?? false, inst.mirrorZ ?? false));
    }
    return out;
  };

  const applyMirrorPosMat = (localPos: Vec3, localMat: Mat3, mx: boolean, mz: boolean): { pos: Vec3; mat: Mat3 } => {
    let p: Vec3 = [mx ? -localPos[0] : localPos[0], localPos[1], mz ? -localPos[2] : localPos[2]];
    let m = localMat;
    if (mx) m = mirrorMatX(m);
    if (mz) m = mirrorMatZ(m);
    return { pos: p, mat: m };
  };

  const compileNodeSingle = (node: BlueprintNode, xf: Transform, tag: string, mx: boolean, mz: boolean): RojoModelNode[] => {
    const kind = node.kind ?? "part";
    const baseName = (node.name ?? kind) + tag;

    if (kind === "part") {
      const n = node as PartNodeSpec;
      const lp = n.pos ?? [0, 0, 0];
      const lm = n.rot ? eulerToMat(n.rot[0], n.rot[1], n.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const sz: Vec3 = [n.size[0] * world.scale[0], n.size[1] * world.scale[1], n.size[2] * world.scale[2]];
      trackPart();
      const childNodes: RojoModelNode[] = [];
      if (n.children?.length) {
        for (const c of n.children) childNodes.push(...expandModifiers(c, world));
      }
      return [
        makePartNode({
          name: baseName,
          ...(n.shape ? { shape: n.shape } : {}),
          size: sz,
          pos: world.pos,
          mat: world.mat,
          ...(n.color !== undefined ? { color: n.color } : {}),
          ...(n.material ? { material: n.material } : {}),
          ...(n.materialVariant ? { materialVariant: n.materialVariant } : {}),
          ...(n.transparency !== undefined ? { transparency: n.transparency } : {}),
          ...(n.reflectance !== undefined ? { reflectance: n.reflectance } : {}),
          ...(n.anchored !== undefined ? { anchored: n.anchored } : {}),
          ...(n.canCollide !== undefined ? { canCollide: n.canCollide } : {}),
          ...(n.canQuery !== undefined ? { canQuery: n.canQuery } : {}),
          ...(n.castShadow !== undefined ? { castShadow: n.castShadow } : {}),
          ...(n.meshId ? { meshId: n.meshId } : {}),
          ...(n.textureId ? { textureId: n.textureId } : {}),
          ...(n.collisionFidelity ? { collisionFidelity: n.collisionFidelity } : {}),
          ...(n.renderFidelity ? { renderFidelity: n.renderFidelity } : {}),
          ...(n.doubleSided !== undefined ? { doubleSided: n.doubleSided } : {}),
          ...(n.pbr ? { pbr: n.pbr } : {}),
          ...(n.light ? { light: n.light } : {}),
          ...(n.highlight ? { highlight: n.highlight } : {}),
          ...(n.prompt ? { prompt: n.prompt } : {}),
          ...(n.smoke ? { smoke: n.smoke } : {}),
          ...(n.decals ? { decals: n.decals } : {}),
          ...(n.textures ? { textures: n.textures } : {}),
          ...(n.particles ? { particles: n.particles } : {}),
          ...(n.fire ? { fire: n.fire } : {}),
          ...(n.attributes ? { attributes: n.attributes } : {}),
          ...(childNodes.length ? { children: childNodes } : {}),
        }),
      ];
    }

    if (kind === "group") {
      const g = node as GroupNodeSpec;
      const lp = g.pos ?? [0, 0, 0];
      const lm = g.rot ? eulerToMat(g.rot[0], g.rot[1], g.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat, normalizeScale(g.scale));
      const kids: RojoModelNode[] = [];
      for (const c of g.children) kids.push(...expandModifiers(c, world));
      return [{ name: baseName, className: g.className ?? "Model", children: kids }];
    }

    if (kind === "tube") {
      const t = node as TubeNodeSpec;
      const lp = t.pos ?? [0, 0, 0];
      const lm = t.rot ? eulerToMat(t.rot[0], t.rot[1], t.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const shape = t.shape ?? "Cylinder";
      const res = tubeTransform(t.from, t.to, t.radius, shape);
      const partWorld = composeTransform(world, res.pos, res.mat);
      trackPart();
      return [
        makePartNode({
          name: baseName,
          shape,
          size: [res.size[0] * partWorld.scale[0], res.size[1] * partWorld.scale[1], res.size[2] * partWorld.scale[2]],
          pos: partWorld.pos,
          mat: partWorld.mat,
          color: t.color ?? "steel",
          material: t.material ?? "Metal",
        }),
      ];
    }

    if (kind === "stairs") {
      const s = node as StairsNodeSpec;
      const lp = s.pos ?? [0, 0, 0];
      const lm = s.rot ? eulerToMat(s.rot[0], s.rot[1], s.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const steps = Math.max(1, Math.min(200, Math.floor(s.steps)));
      if (s.rise > R15_SCALE_REFERENCE.stairMaxRise) {
        designIssues.push({
          severity: "warning",
          code: "stairs-steep-rise",
          part: baseName,
          message: `Stair rise ${s.rise} exceeds R15 comfortable climb height (${R15_SCALE_REFERENCE.stairMaxRise} studs)`,
        });
      }
      const kids: RojoModelNode[] = [];
      const solid = s.solid !== false;
      for (let i = 0; i < steps; i++) {
        const h = solid ? (i + 1) * s.rise : Math.min(s.rise, 0.35);
        const y = solid ? h / 2 : (i + 1) * s.rise - h / 2;
        const z = (i - (steps - 1) / 2) * s.run;
        const pXf = composeTransform(world, [0, y, z], IDENTITY_MAT);
        trackPart();
        kids.push(
          makePartNode({
            name: `Step_${i + 1}`,
            size: [s.width * pXf.scale[0], h * pXf.scale[1], s.run * pXf.scale[2]],
            pos: pXf.pos,
            mat: pXf.mat,
            color: s.color ?? "stone",
            material: s.material ?? "Concrete",
          }),
        );
      }
      if (s.handrails) {
        const rh = s.railHeight ?? 3;
        const zStart = -((steps - 1) / 2) * s.run;
        const zEnd = ((steps - 1) / 2) * s.run;
        const yStart = s.rise + rh;
        const yEnd = steps * s.rise + rh;
        for (const side of [-1, 1] as const) {
          const x = side * (s.width / 2 - 0.15);
          const rail = tubeTransform([x, yStart, zStart], [x, yEnd, zEnd], 0.12, "Cylinder");
          const rXf = composeTransform(world, rail.pos, rail.mat);
          trackPart();
          kids.push(
            makePartNode({
              name: side < 0 ? "Rail_L" : "Rail_R",
              shape: "Cylinder",
              size: rail.size,
              pos: rXf.pos,
              mat: rXf.mat,
              color: s.railColor ?? "iron",
              material: "Metal",
            }),
          );
          for (const [label, py, pz] of [["PostStart", s.rise + rh / 2, zStart], ["PostEnd", steps * s.rise + rh / 2, zEnd]] as const) {
            const postXf = composeTransform(world, [x, py, pz], IDENTITY_MAT);
            trackPart();
            kids.push(
              makePartNode({
                name: `${side < 0 ? "L" : "R"}_${label}`,
                shape: "Cylinder",
                size: [rh, 0.2, 0.2],
                pos: postXf.pos,
                mat: matMul(postXf.mat, eulerToMat(0, 0, 90)),
                color: s.railColor ?? "iron",
                material: "Metal",
              }),
            );
          }
        }
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "arch") {
      const a = node as ArchNodeSpec;
      const lp = a.pos ?? [0, 0, 0];
      const lm = a.rot ? eulerToMat(a.rot[0], a.rot[1], a.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const segs = Math.max(4, Math.min(48, Math.floor(a.segments ?? 12)));
      const rx = Math.max(0.5, (a.span - a.thickness) / 2);
      const ry = Math.max(0.5, a.height - a.thickness / 2);
      const kids: RojoModelNode[] = [];
      for (let i = 0; i < segs; i++) {
        const t0 = (Math.PI * i) / segs;
        const t1 = (Math.PI * (i + 1)) / segs;
        const tm = (t0 + t1) / 2;
        const p0: Vec3 = [Math.cos(t0) * rx, Math.sin(t0) * ry, 0];
        const p1: Vec3 = [Math.cos(t1) * rx, Math.sin(t1) * ry, 0];
        const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.04;
        const cx = Math.cos(tm) * rx;
        const cy = Math.sin(tm) * ry;
        const angleDeg = (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI;
        const sXf = composeTransform(world, [cx, cy, 0], eulerToMat(0, 0, angleDeg));
        trackPart();
        kids.push(
          makePartNode({
            name: `Voussoir_${i + 1}`,
            size: [segLen, a.thickness, a.depth],
            pos: sXf.pos,
            mat: sXf.mat,
            color: a.color ?? "stone",
            material: a.material ?? "Cobblestone",
          }),
        );
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "stack") {
      const st = node as StackNodeSpec;
      const lp = st.pos ?? [0, 0, 0];
      const lm = st.rot ? eulerToMat(st.rot[0], st.rot[1], st.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const segs = Math.max(1, Math.min(100, Math.floor(st.segments)));
      const segH = st.height / segs;
      const c0 = parseColor(st.color, COLOR_PRESETS.stone);
      const c1 = st.topColor !== undefined ? parseColor(st.topColor, c0) : c0;
      const kids: RojoModelNode[] = [];
      for (let i = 0; i < segs; i++) {
        const t = segs === 1 ? 0 : i / (segs - 1);
        const w = st.bottomSize[0] + (st.topSize[0] - st.bottomSize[0]) * t;
        const d = st.bottomSize[1] + (st.topSize[1] - st.bottomSize[1]) * t;
        const col: Vec3 = [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
        const y = (i + 0.5) * segH;
        const twist = (st.twistDeg ?? 0) * t;
        const pXf = composeTransform(world, [0, y, 0], eulerToMat(0, twist, 0));
        trackPart();
        kids.push(
          makePartNode({
            name: `Seg_${i + 1}`,
            ...(st.shape ? { shape: st.shape } : {}),
            size: st.shape === "Cylinder" ? [segH, Math.max(w, d), Math.min(w, d)] : [w, segH, d],
            pos: pXf.pos,
            mat: st.shape === "Cylinder" ? matMul(pXf.mat, eulerToMat(0, 0, 90)) : pXf.mat,
            color: col,
            material: st.material ?? "SmoothPlastic",
          }),
        );
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "wheel") {
      const w = node as WheelNodeSpec;
      const lp = w.pos ?? [0, 0, 0];
      const lm = w.rot ? eulerToMat(w.rot[0], w.rot[1], w.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const axis = w.axis ?? "x";
      const cylRot = axis === "x" ? IDENTITY_MAT : eulerToMat(0, 90, 0);
      const kids: RojoModelNode[] = [];
      const tireXf = composeTransform(world, [0, 0, 0], cylRot);
      trackPart();
      kids.push(
        makePartNode({
          name: "Tire",
          shape: "Cylinder",
          size: [w.width, w.radius * 2, w.radius * 2],
          pos: tireXf.pos,
          mat: tireXf.mat,
          color: w.tireColor ?? "black",
          material: "Plastic",
        }),
      );
      trackPart();
      kids.push(
        makePartNode({
          name: "Hub",
          shape: "Cylinder",
          size: [w.width + 0.04, w.radius * 0.7, w.radius * 0.7],
          pos: tireXf.pos,
          mat: tireXf.mat,
          color: w.rimColor ?? "steel",
          material: "Metal",
          castShadow: false, // inside the tyre: its shadow is never seen
        }),
      );
      const spokes = Math.max(0, Math.min(24, Math.floor(w.spokes ?? 6)));
      for (let i = 0; i < spokes; i++) {
        const deg = (180 * i) / Math.max(1, spokes);
        const spXf = composeTransform(world, [0, 0, 0], matMul(cylRot, eulerToMat(deg, 0, 0)));
        trackPart();
        kids.push(
          makePartNode({
            name: `Spoke_${i + 1}`,
            size: [w.width + 0.02, w.radius * 1.4, Math.max(0.12, w.radius * 0.14)],
            pos: spXf.pos,
            mat: spXf.mat,
            color: w.rimColor ?? "steel",
            material: "Metal",
          }),
        );
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "room") {
      const r = node as RoomNodeSpec;
      const lp = r.pos ?? [0, 0, 0];
      const lm = r.rot ? eulerToMat(r.rot[0], r.rot[1], r.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const [rw, rh, rd] = r.size;
      const wt = Math.max(0.2, r.wallThickness ?? 1);
      const hasFloor = r.floor !== false;
      const yBase = hasFloor ? wt : 0;
      const kids: RojoModelNode[] = [];

      if (hasFloor) {
        const fXf = composeTransform(world, [0, wt / 2, 0], IDENTITY_MAT);
        trackPart();
        kids.push(
          makePartNode({
            name: "Floor",
            size: [rw, wt, rd],
            pos: fXf.pos,
            mat: fXf.mat,
            color: r.floorColor ?? "dark_wood",
            material: r.floorMaterial ?? "WoodPlanks",
          }),
        );
      }

      const emitWall = (wall: "N" | "S" | "E" | "W", span: number, centerPos: Vec3, wallMat: Mat3): void => {
        const ops = (r.openings ?? []).filter((o) => o.wall === wall).sort((a, b) => (a.offset ?? 0) - (b.offset ?? 0));
        if (!ops.length) {
          const wXf = composeTransform(world, centerPos, wallMat);
          trackPart();
          kids.push(
            makePartNode({
              name: `Wall_${wall}`,
              size: [span, rh, wt],
              pos: wXf.pos,
              mat: wXf.mat,
              color: r.wallColor ?? "white",
              material: r.wallMaterial ?? "SmoothPlastic",
            }),
          );
          return;
        }
        let cursor = -span / 2;
        for (let i = 0; i < ops.length; i++) {
          const op = ops[i]!;
          const bottom = Math.max(0, op.bottom ?? 0);
          if (bottom <= 0.1 && (op.width < 3.5 || op.height < 6.0)) {
            designIssues.push({
              severity: "warning",
              code: "door-too-small-for-r15",
              part: `${baseName}.Wall_${wall}`,
              message: `Door opening (${op.width}x${op.height}) is tighter than comfortable R15 doorway (${R15_SCALE_REFERENCE.doorMinWidth}x${R15_SCALE_REFERENCE.doorMinHeight})`,
            });
          }
          const uCenter = op.offset ?? 0;
          const u0 = Math.max(-span / 2, uCenter - op.width / 2);
          const u1 = Math.min(span / 2, uCenter + op.width / 2);
          if (u0 > cursor + 0.01) {
            const pw = u0 - cursor;
            const pu = (cursor + u0) / 2;
            const off = matVec(wallMat, [pu, 0, 0]);
            const pXf = composeTransform(world, [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]], wallMat);
            trackPart();
            kids.push(
              makePartNode({
                name: `Wall_${wall}_Pillar_${i + 1}`,
                size: [pw, rh, wt],
                pos: pXf.pos,
                mat: pXf.mat,
                color: r.wallColor ?? "white",
                material: r.wallMaterial ?? "SmoothPlastic",
              }),
            );
          }
          const ow = Math.max(0.1, u1 - u0);
          const ou = (u0 + u1) / 2;
          if (bottom > 0.01) {
            const off = matVec(wallMat, [ou, -rh / 2 + bottom / 2, 0]);
            const sXf = composeTransform(world, [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]], wallMat);
            trackPart();
            kids.push(
              makePartNode({
                name: `Wall_${wall}_Sill_${i + 1}`,
                size: [ow, bottom, wt],
                pos: sXf.pos,
                mat: sXf.mat,
                color: r.wallColor ?? "white",
                material: r.wallMaterial ?? "SmoothPlastic",
              }),
            );
          }
          const topGap = rh - (bottom + op.height);
          if (topGap > 0.01) {
            const off = matVec(wallMat, [ou, rh / 2 - topGap / 2, 0]);
            const lXf = composeTransform(world, [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]], wallMat);
            trackPart();
            kids.push(
              makePartNode({
                name: `Wall_${wall}_Lintel_${i + 1}`,
                size: [ow, topGap, wt],
                pos: lXf.pos,
                mat: lXf.mat,
                color: r.wallColor ?? "white",
                material: r.wallMaterial ?? "SmoothPlastic",
              }),
            );
          }
          if (op.glass) {
            // Inside a frame the pane fills only the space between the frame pieces: a pane as wide as the opening
            // shared the frame's outer faces, and glass coplanar with wood z-fights.
            const inset = op.frame ? 0.2 : 0;
            const gw = ow - 2 * inset, gh = op.height - inset;
            const off = matVec(wallMat, [ou, -rh / 2 + bottom + gh / 2, 0]);
            const gXf = composeTransform(world, [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]], wallMat);
            trackPart();
            kids.push(
              makePartNode({
                name: `Wall_${wall}_Glass_${i + 1}`,
                size: [gw, gh, wt * 0.2],
                pos: gXf.pos,
                mat: gXf.mat,
                color: "glass",
                material: "Glass",
                transparency: 0.65,
              }),
            );
          }
          if (op.frame) {
            const frameT = 0.2; // the glass inset above matches it
            const frameD = wt + 0.16;
            const cy = -rh / 2 + bottom + op.height / 2;
            for (const [fName, fu, fy, fw, fh] of [
              ["FrameL", u0 + frameT / 2, cy, frameT, op.height],
              ["FrameR", u1 - frameT / 2, cy, frameT, op.height],
              ["FrameTop", ou, -rh / 2 + bottom + op.height - frameT / 2, ow, frameT],
            ] as const) {
              const off = matVec(wallMat, [fu, fy, 0]);
              const frXf = composeTransform(world, [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]], wallMat);
              trackPart();
              kids.push(
                makePartNode({
                  name: `Wall_${wall}_${fName}_${i + 1}`,
                  size: [fw, fh, frameD],
                  pos: frXf.pos,
                  mat: frXf.mat,
                  color: r.trimColor ?? "dark_wood",
                  material: "Wood",
                }),
              );
            }
          }
          cursor = Math.max(cursor, u1);
        }
        if (span / 2 > cursor + 0.01) {
          const pw = span / 2 - cursor;
          const pu = (cursor + span / 2) / 2;
          const off = matVec(wallMat, [pu, 0, 0]);
          const pXf = composeTransform(world, [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]], wallMat);
          trackPart();
          kids.push(
            makePartNode({
              name: `Wall_${wall}_End`,
              size: [pw, rh, wt],
              pos: pXf.pos,
              mat: pXf.mat,
              color: r.wallColor ?? "white",
              material: r.wallMaterial ?? "SmoothPlastic",
            }),
          );
        }
      };

      const wy = yBase + rh / 2;
      emitWall("N", rw, [0, wy, -rd / 2 + wt / 2], IDENTITY_MAT);
      emitWall("S", rw, [0, wy, rd / 2 - wt / 2], IDENTITY_MAT);
      emitWall("W", Math.max(0.2, rd - 2 * wt), [-rw / 2 + wt / 2, wy, 0], eulerToMat(0, 90, 0));
      emitWall("E", Math.max(0.2, rd - 2 * wt), [rw / 2 - wt / 2, wy, 0], eulerToMat(0, 90, 0));

      const roof = r.roof ?? "flat";
      const oh = r.roofOverhang ?? 1;
      if (roof === "flat") {
        const rXf = composeTransform(world, [0, yBase + rh + wt / 2, 0], IDENTITY_MAT);
        trackPart();
        kids.push(
          makePartNode({
            name: "Roof",
            size: [rw + 2 * oh, wt, rd + 2 * oh],
            pos: rXf.pos,
            mat: rXf.mat,
            color: r.roofColor ?? "slate",
            material: r.roofMaterial ?? "Slate",
          }),
        );
      } else if (roof === "gable") {
        const pitch = Math.max(10, Math.min(60, r.roofPitch ?? 28));
        const rad = (pitch * Math.PI) / 180;
        const halfSpan = rw / 2 + oh;
        const slopeLen = halfSpan / Math.cos(rad);
        const ridgeRise = (rw / 2) * Math.tan(rad);
        const roofMidY = yBase + rh + ridgeRise / 2;
        for (const side of [-1, 1] as const) {
          const cx = (side * (halfSpan / 2)) * 0.96;
          const cz = 0;
          const slopeXf = composeTransform(world, [cx, roofMidY + wt / 2, cz], eulerToMat(0, 0, -side * pitch));
          trackPart();
          kids.push(
            makePartNode({
              name: side < 0 ? "Roof_L" : "Roof_R",
              size: [slopeLen, wt, rd + 2 * oh],
              pos: slopeXf.pos,
              mat: slopeXf.mat,
              color: r.roofColor ?? "brick",
              material: r.roofMaterial ?? "Slate",
            }),
          );
        }
        for (const zSide of [-1, 1] as const) {
          const zPos = zSide * (rd / 2 - wt / 2);
          for (const xSide of [-1, 1] as const) {
            const gXf = composeTransform(world, [(xSide * rw) / 4, yBase + rh + ridgeRise / 2, zPos], xSide < 0 ? IDENTITY_MAT : eulerToMat(0, 180, 0));
            trackPart();
            kids.push(
              makePartNode({
                name: `Gable_${zSide < 0 ? "N" : "S"}_${xSide < 0 ? "L" : "R"}`,
                shape: "Wedge",
                size: [wt, ridgeRise, rw / 2],
                pos: gXf.pos,
                mat: matMul(gXf.mat, eulerToMat(0, 90, 0)),
                color: r.wallColor ?? "white",
                material: r.wallMaterial ?? "SmoothPlastic",
              }),
            );
          }
        }
      }
      if (r.detailPass) {
        const pilD = 0.45;
        const innerX = rw / 2 - wt - pilD / 2;
        const innerZ = rd / 2 - wt - pilD / 2;
        const cornH = 0.35;
        for (const [label, px, pz] of [
          ["Pilaster_NW", -innerX, -innerZ],
          ["Pilaster_NE", innerX, -innerZ],
          ["Pilaster_SW", -innerX, innerZ],
          ["Pilaster_SE", innerX, innerZ],
        ] as const) {
          const pXf = composeTransform(world, [px, yBase + rh / 2, pz], IDENTITY_MAT);
          trackPart();
          kids.push(makePartNode({ name: label, size: [pilD, rh - cornH, pilD], pos: pXf.pos, mat: pXf.mat, color: r.trimColor ?? "dark_wood", material: "Wood", canCollide: false, canQuery: false }));
        }
        const cornSpanX = Math.max(0.5, rw - 2 * wt);
        const cornSpanZ = Math.max(0.5, rd - 2 * wt - 2 * pilD);
        for (const [label, cx, cz, sx, sz] of [
          ["Cornice_N", 0, -rd / 2 + wt + pilD / 2, cornSpanX, pilD],
          ["Cornice_S", 0, rd / 2 - wt - pilD / 2, cornSpanX, pilD],
          ["Cornice_W", -rw / 2 + wt + pilD / 2, 0, pilD, cornSpanZ],
          ["Cornice_E", rw / 2 - wt - pilD / 2, 0, pilD, cornSpanZ],
        ] as const) {
          const cXf = composeTransform(world, [cx, yBase + rh - cornH / 2, cz], IDENTITY_MAT);
          trackPart();
          kids.push(makePartNode({ name: label, size: [sx, cornH, sz], pos: cXf.pos, mat: cXf.mat, color: r.trimColor ?? "dark_wood", material: "Wood", canCollide: false, canQuery: false }));
        }
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "wedge") {
      const w = node as WedgeNodeSpec;
      const lp = w.pos ?? [0, 0, 0];
      const lm = w.rot ? eulerToMat(w.rot[0], w.rot[1], w.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const sz: Vec3 = [w.size[0] * world.scale[0], w.size[1] * world.scale[1], w.size[2] * world.scale[2]];
      trackPart();
      return [
        makePartNode({
          name: baseName,
          shape: "Wedge",
          size: sz,
          pos: world.pos,
          mat: world.mat,
          ...(w.color !== undefined ? { color: w.color } : {}),
          ...(w.material ? { material: w.material } : {}),
          ...(w.transparency !== undefined ? { transparency: w.transparency } : {}),
          ...(w.reflectance !== undefined ? { reflectance: w.reflectance } : {}),
          ...(w.anchored !== undefined ? { anchored: w.anchored } : {}),
          ...(w.canCollide !== undefined ? { canCollide: w.canCollide } : {}),
          ...(w.pbr ? { pbr: w.pbr } : {}),
          ...(w.light ? { light: w.light } : {}),
          ...(w.highlight ? { highlight: w.highlight } : {}),
          ...(w.attributes ? { attributes: w.attributes } : {}),
        }),
      ];
    }

    if (kind === "pillar") {
      const pl = node as PillarNodeSpec;
      const lp = pl.pos ?? [0, 0, 0];
      const lm = pl.rot ? eulerToMat(pl.rot[0], pl.rot[1], pl.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const h = pl.height ?? 10;
      const r = pl.radius ?? 0.8;
      const plinthH = Math.min(1.0, h * 0.12);
      const shaftH = Math.max(0.5, h - plinthH * 2);
      const kids: RojoModelNode[] = [];
      const baseXf = composeTransform(world, [0, plinthH / 2, 0], IDENTITY_MAT);
      const shaftXf = composeTransform(world, [0, plinthH + shaftH / 2, 0], pl.round ? eulerToMat(0, 0, 90) : IDENTITY_MAT);
      const capXf = composeTransform(world, [0, plinthH + shaftH + plinthH / 2, 0], IDENTITY_MAT);
      trackPart();
      kids.push(makePartNode({ name: "Plinth", size: [r * 2.5, plinthH, r * 2.5], pos: baseXf.pos, mat: baseXf.mat, color: pl.trimColor ?? pl.color ?? "stone", material: pl.material ?? "Marble" }));
      trackPart();
      kids.push(
        makePartNode({
          name: "Shaft",
          ...(pl.round ? { shape: "Cylinder" } : {}),
          size: pl.round ? [shaftH, r * 2, r * 2] : [r * 2, shaftH, r * 2],
          pos: shaftXf.pos,
          mat: shaftXf.mat,
          color: pl.color ?? "white",
          material: pl.material ?? "Marble",
        }),
      );
      trackPart();
      kids.push(makePartNode({ name: "Capital", size: [r * 2.5, plinthH, r * 2.5], pos: capXf.pos, mat: capXf.mat, color: pl.trimColor ?? pl.color ?? "stone", material: pl.material ?? "Marble" }));
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "tree") {
      const tr = node as TreeNodeSpec;
      const lp = tr.pos ?? [0, 0, 0];
      const lm = tr.rot ? eulerToMat(tr.rot[0], tr.rot[1], tr.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const h = tr.height ?? 12;
      const style = tr.style ?? "round";
      const trunkH = h * (style === "pine" ? 0.38 : 0.52);
      const trunkR = Math.max(0.5, h * 0.06);
      const kids: RojoModelNode[] = [];
      const trunkXf = composeTransform(world, [0, trunkH / 2, 0], eulerToMat(0, 0, 90));
      trackPart();
      kids.push(
        makePartNode({
          name: "Trunk",
          shape: "Cylinder",
          size: [trunkH, trunkR * 2, trunkR * 2],
          pos: trunkXf.pos,
          mat: trunkXf.mat,
          color: tr.trunkColor ?? "bark",
          material: "Wood",
        }),
      );
      const canopyCol = tr.canopyColor ?? (style === "sakura" ? "#F9A8D4" : style === "pine" ? "pine" : "foliage");
      if (style === "pine") {
        const tiers = 3;
        for (let i = 0; i < tiers; i++) {
          const tSize = Math.max(2.2, h * (0.48 - i * 0.11));
          const tH = h * 0.24;
          const cy = trunkH + i * (tH * 0.72) + tH / 2 - 0.3;
          const tierXf = composeTransform(world, [0, cy, 0], IDENTITY_MAT);
          trackPart();
          kids.push(makePartNode({ name: `Canopy_${i + 1}`, size: [tSize, tH, tSize], pos: tierXf.pos, mat: tierXf.mat, color: canopyCol, material: "Grass" }));
        }
      } else {
        const crownR = h * 0.36;
        const clusters: Vec3[] = [
          [0, trunkH + crownR * 0.7, 0],
          [crownR * 0.45, trunkH + crownR * 0.4, 0],
          [-crownR * 0.45, trunkH + crownR * 0.45, crownR * 0.25],
          [0, trunkH + crownR * 0.42, -crownR * 0.4],
        ];
        for (const [idx, cPos] of clusters.entries()) {
          const cXf = composeTransform(world, cPos, IDENTITY_MAT);
          const d = idx === 0 ? crownR * 1.45 : crownR * 1.05;
          trackPart();
          kids.push(makePartNode({ name: `Canopy_${idx + 1}`, shape: "Ball", size: [d, d, d], pos: cXf.pos, mat: cXf.mat, color: canopyCol, material: style === "sakura" ? "LeafyGrass" : "Grass" }));
        }
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "fence") {
      const fn = node as FenceNodeSpec;
      const lp = fn.pos ?? [0, 0, 0];
      const lm = fn.rot ? eulerToMat(fn.rot[0], fn.rot[1], fn.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const len = Math.max(2, fn.length ?? 8);
      const fh = Math.max(1.5, fn.height ?? 3.5);
      const spacing = Math.max(1.5, fn.postSpacing ?? 3);
      const postCount = Math.max(2, Math.round(len / spacing) + 1);
      const railCount = Math.max(1, Math.min(4, fn.rails ?? 2));
      const kids: RojoModelNode[] = [];
      for (let i = 0; i < postCount; i++) {
        const px = -len / 2 + (len * i) / (postCount - 1);
        const pXf = composeTransform(world, [px, fh / 2, 0], IDENTITY_MAT);
        trackPart();
        kids.push(makePartNode({ name: `Post_${i + 1}`, size: [0.35, fh, 0.35], pos: pXf.pos, mat: pXf.mat, color: fn.color ?? "wood", material: fn.material ?? "Wood" }));
      }
      for (let r = 0; r < railCount; r++) {
        const ry = ((r + 1) / (railCount + 0.5)) * fh * 0.85;
        const rXf = composeTransform(world, [0, ry, 0], IDENTITY_MAT);
        trackPart();
        kids.push(makePartNode({ name: `Rail_${r + 1}`, size: [len - 0.35, 0.22, 0.16], pos: rXf.pos, mat: rXf.mat, color: fn.color ?? "wood", material: fn.material ?? "Wood" }));
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "light_fixture") {
      const lf = node as LightFixtureNodeSpec;
      const lp = lf.pos ?? [0, 0, 0];
      const lm = lf.rot ? eulerToMat(lf.rot[0], lf.rot[1], lf.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const fType = lf.fixtureType ?? "lantern";
      const hColor = lf.housingColor ?? "iron";
      const lColor = lf.lightColor ?? "neon_gold";
      const kids: RojoModelNode[] = [];
      const isSpot = fType === "spotlight";
      const houseSize: Vec3 = fType === "sconce" ? [0.4, 0.8, 0.5] : fType === "ceiling" ? [1.6, 0.4, 1.6] : isSpot ? [0.9, 0.9, 1.2] : [1.0, 1.4, 1.0];
      const hXf = composeTransform(world, [0, houseSize[1] / 2, 0], IDENTITY_MAT);
      trackPart();
      kids.push(makePartNode({ name: "Housing", size: houseSize, pos: hXf.pos, mat: hXf.mat, color: hColor, material: "Metal" }));
      const lensSize: Vec3 = [houseSize[0] * 0.72, 0.22, houseSize[2] * 0.72];
      const lXf = composeTransform(world, [0, houseSize[1] + 0.11, 0], IDENTITY_MAT);
      const lensChildren: RojoModelNode[] = [];
      if (lf.volumetric) {
        const refBase = `${baseName}-beam`.replace(/[^A-Za-z0-9_-]/g, "_");
        lensChildren.push({ name: "Att0", className: "Attachment", attributes: { Rojo_Id: `${refBase}-a0` }, properties: { CFrame: { CFrame: { position: [0, 0, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } });
        lensChildren.push({ name: "Att1", className: "Attachment", attributes: { Rojo_Id: `${refBase}-a1` }, properties: { CFrame: { CFrame: { position: [0, -8, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } });
        lensChildren.push({
          name: "VolumetricBeam",
          className: "Beam",
          attributes: { Rojo_Target_Attachment0: `${refBase}-a0`, Rojo_Target_Attachment1: `${refBase}-a1` },
          properties: {
            Width0: 0.7,
            Width1: 3.6,
            LightEmission: 1,
            FaceCamera: true,
            Color: colorSeq([
              [0, parseColor(lColor)],
              [1, parseColor(lColor)],
            ]),
            Transparency: numSeq([
              [0, 0.72],
              [1, 1],
            ]),
          },
        });
      }
      trackPart();
      kids.push(
        makePartNode({
          name: "Emitter",
          size: lensSize,
          pos: lXf.pos,
          mat: lXf.mat,
          color: lColor,
          material: "Neon",
          canCollide: false,
          light: {
            type: isSpot ? "Spot" : "Point",
            color: lColor,
            range: lf.range ?? 18,
            brightness: lf.brightness ?? 1.8,
            ...(isSpot ? { angle: 65, face: "Bottom" } : {}),
            shadows: lf.shadows ?? true,
          },
          children: lensChildren,
        }),
      );
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "catenary") {
      const ct = node as CatenaryNodeSpec;
      const lp = ct.pos ?? [0, 0, 0];
      const lm = ct.rot ? eulerToMat(ct.rot[0], ct.rot[1], ct.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const segs = Math.max(3, Math.min(20, ct.segments ?? 8));
      const sag = ct.sag ?? 1.8;
      const r = ct.radius ?? 0.08;
      const kids: RojoModelNode[] = [];
      const pts: Vec3[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = ct.from[0] + (ct.to[0] - ct.from[0]) * t;
        const y = ct.from[1] + (ct.to[1] - ct.from[1]) * t - 4 * sag * t * (1 - t);
        const z = ct.from[2] + (ct.to[2] - ct.from[2]) * t;
        pts.push([x, y, z]);
      }
      for (let i = 0; i < segs; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const seg = tubeTransform(a, b, r, "Cylinder");
        const sXf = composeTransform(world, seg.pos, seg.mat);
        trackPart();
        kids.push(
          makePartNode({
            name: `Cable_${i + 1}`,
            shape: "Cylinder",
            size: seg.size,
            pos: sXf.pos,
            mat: sXf.mat,
            color: ct.color ?? "iron",
            material: ct.material ?? "Metal",
            canCollide: false,
            canQuery: false,
          }),
        );
        if (ct.bulbs && i > 0 && i < segs) {
          const bXf = composeTransform(world, [a[0], a[1] - 0.35, a[2]], IDENTITY_MAT);
          trackPart();
          kids.push(
            makePartNode({
              name: `Bulb_${i}`,
              shape: "Ball",
              size: [0.45, 0.45, 0.45],
              pos: bXf.pos,
              mat: bXf.mat,
              color: ct.bulbColor ?? "neon_gold",
              material: "Neon",
              canCollide: false,
              canQuery: false,
              ...(i % 2 === 1 ? { light: { type: "Point", color: ct.bulbColor ?? "neon_gold", range: 12, brightness: 1.1, shadows: false } } : {}),
            }),
          );
        }
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "boulder") {
      const bd = node as BoulderNodeSpec;
      const lp = bd.pos ?? [0, 0, 0];
      const lm = bd.rot ? eulerToMat(bd.rot[0], bd.rot[1], bd.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const sz = bd.size ?? [5, 3.5, 4.5];
      const lobes = Math.max(2, Math.min(8, bd.lobes ?? 4));
      let seed = (bd.seed ?? 1337) >>> 0;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const kids: RojoModelNode[] = [];
      for (let i = 0; i < lobes; i++) {
        const sScale = i === 0 ? 1 : 0.45 + rand() * 0.4;
        const lSize: Vec3 = [Math.max(0.8, sz[0] * sScale), Math.max(0.8, sz[1] * sScale), Math.max(0.8, sz[2] * sScale)];
        const ox = i === 0 ? 0 : (rand() - 0.5) * sz[0] * 0.6;
        const oz = i === 0 ? 0 : (rand() - 0.5) * sz[2] * 0.6;
        const oy = lSize[1] / 2;
        const lRot = eulerToMat((rand() - 0.5) * 18, rand() * 360, (rand() - 0.5) * 18);
        const lXf = composeTransform(world, [ox, oy, oz], lRot);
        trackPart();
        kids.push(
          makePartNode({
            name: `RockLobe_${i + 1}`,
            ...(i % 3 === 2 ? { shape: "Wedge" } : {}),
            size: lSize,
            pos: lXf.pos,
            mat: lXf.mat,
            color: bd.color ?? "stone",
            material: bd.material ?? "Rock",
          }),
        );
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "dome") {
      const dm = node as DomeNodeSpec;
      const lp = dm.pos ?? [0, 0, 0];
      const lm = dm.rot ? eulerToMat(dm.rot[0], dm.rot[1], dm.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const radius = Math.max(1.5, dm.radius ?? 6);
      const dh = Math.max(1.5, dm.height ?? radius * 0.75);
      const rings = Math.max(3, Math.min(10, dm.rings ?? 5));
      const sliceH = dh / rings;
      const kids: RojoModelNode[] = [];
      for (let i = 0; i < rings; i++) {
        const t = (i + 0.5) / rings;
        const rFactor = Math.max(0.18, Math.cos((t * Math.PI) / 2));
        const d = radius * 2 * rFactor;
        const rXf = composeTransform(world, [0, i * sliceH + sliceH / 2, 0], eulerToMat(0, 0, 90));
        trackPart();
        kids.push(
          makePartNode({
            name: `DomeRing_${i + 1}`,
            shape: "Cylinder",
            size: [sliceH, d, d],
            pos: rXf.pos,
            mat: rXf.mat,
            color: i === 0 ? (dm.trimColor ?? dm.color ?? "stone") : (dm.color ?? "marble"),
            material: dm.material ?? "Marble",
          }),
        );
      }
      if (dm.finial !== false) {
        const fXf = composeTransform(world, [0, dh + 0.8, 0], IDENTITY_MAT);
        trackPart();
        kids.push(makePartNode({ name: "Finial", shape: "Ball", size: [0.9, 1.6, 0.9], pos: fXf.pos, mat: fXf.mat, color: dm.trimColor ?? "gold", material: "Metal" }));
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "frame_trim") {
      const ft = node as FrameTrimNodeSpec;
      const lp = ft.pos ?? [0, 0, 0];
      const lm = ft.rot ? eulerToMat(ft.rot[0], ft.rot[1], ft.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const w = ft.width;
      const d = ft.depth;
      const h = ft.height;
      const th = ft.trimHeight ?? 0.45;
      const td = ft.trimDepth ?? 0.35;
      const kids: RojoModelNode[] = [];
      for (const [label, cy] of [["Baseboard", th / 2], ["Cornice", h - th / 2]] as const) {
        for (const [side, sx, cz, sw, sd] of [
          ["N", 0, -d / 2 + td / 2, w, td],
          ["S", 0, d / 2 - td / 2, w, td],
          ["W", -w / 2 + td / 2, 0, td, Math.max(0.2, d - 2 * td)],
          ["E", w / 2 - td / 2, 0, td, Math.max(0.2, d - 2 * td)],
        ] as const) {
          const xfSub = composeTransform(world, [sx, cy, cz], IDENTITY_MAT);
          trackPart();
          kids.push(makePartNode({ name: `${label}_${side}`, size: [sw, th, sd], pos: xfSub.pos, mat: xfSub.mat, color: ft.color ?? "dark_wood", material: ft.material ?? "Wood", canCollide: false, canQuery: false }));
        }
      }
      const pilH = Math.max(0.5, h - 2 * th);
      for (const [cName, cx, cz] of [
        ["Pilaster_NW", -w / 2 + td / 2, -d / 2 + td / 2],
        ["Pilaster_NE", w / 2 - td / 2, -d / 2 + td / 2],
        ["Pilaster_SW", -w / 2 + td / 2, d / 2 - td / 2],
        ["Pilaster_SE", w / 2 - td / 2, d / 2 - td / 2],
      ] as const) {
        const pXf = composeTransform(world, [cx, h / 2, cz], IDENTITY_MAT);
        trackPart();
        kids.push(makePartNode({ name: cName, size: [td, pilH, td], pos: pXf.pos, mat: pXf.mat, color: ft.color ?? "dark_wood", material: ft.material ?? "Wood", canCollide: false, canQuery: false }));
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "prop_cluster") {
      const pc = node as PropClusterNodeSpec;
      const lp = pc.pos ?? [0, 0, 0];
      const lm = pc.rot ? eulerToMat(pc.rot[0], pc.rot[1], pc.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const preset = pc.preset ?? "forest-floor";
      const radius = Math.max(2, pc.radius ?? 8);
      const count = Math.max(2, Math.min(20, pc.count ?? 6));
      let seed = (pc.seed ?? 4242) >>> 0;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const kids: RojoModelNode[] = [];
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + rand() * 0.4;
        const dist = (0.3 + rand() * 0.65) * radius;
        const px = Math.cos(ang) * dist;
        const pz = Math.sin(ang) * dist;
        const yaw = rand() * 360;
        const isCrystal = preset === "crystal-outcrop";
        const isUrban = preset === "urban-debris" || preset === "dungeon-clutter";
        const sz: Vec3 = isCrystal
          ? [0.7 + rand() * 0.5, 1.4 + rand() * 1.4, 0.7 + rand() * 0.5]
          : isUrban
            ? [1.1 + rand() * 0.8, 0.9 + rand() * 0.7, 1.1 + rand() * 0.8]
            : [1.0 + rand() * 1.1, 0.7 + rand() * 0.6, 1.0 + rand() * 1.0];
        const pXf = composeTransform(world, [px, sz[1] / 2, pz], eulerToMat(isCrystal ? (rand() - 0.5) * 20 : 0, yaw, isCrystal ? (rand() - 0.5) * 20 : 0));
        trackPart();
        kids.push(
          makePartNode({
            name: `ClusterProp_${i + 1}`,
            ...(isCrystal ? { shape: "Wedge" } : preset === "coastal-rocks" || preset === "forest-floor" ? { shape: i % 2 === 0 ? "Ball" : "Block" } : {}),
            size: sz,
            pos: pXf.pos,
            mat: pXf.mat,
            color: pc.color ?? (isCrystal ? (pc.accentColor ?? "neon_cyan") : isUrban ? "wood" : "stone"),
            material: isCrystal ? "Neon" : isUrban ? "WoodPlanks" : "Rock",
            canCollide: false,
            canQuery: false,
          }),
        );
      }
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "hinge_door") {
      const hd = node as HingeDoorNodeSpec;
      const lp = hd.pos ?? [0, 0, 0];
      const lm = hd.rot ? eulerToMat(hd.rot[0], hd.rot[1], hd.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const w = Math.max(R15_SCALE_REFERENCE.doorMinWidth, hd.width ?? 4.5);
      const h = Math.max(R15_SCALE_REFERENCE.doorMinHeight, hd.height ?? 8);
      const t = hd.thickness ?? 0.45;
      const jamb = 0.5;
      const leafW = w - 0.1;
      const leafH = h - 0.1;
      const kids: RojoModelNode[] = [];
      for (const [label, cx, cy, sx, sy] of [
        ["Jamb_L", -w / 2 - jamb / 2, h / 2, jamb, h],
        ["Jamb_R", w / 2 + jamb / 2, h / 2, jamb, h],
        ["Header", 0, h + jamb / 2, w + 2 * jamb, jamb],
      ] as const) {
        const jXf = composeTransform(world, [cx, cy, 0], IDENTITY_MAT);
        trackPart();
        kids.push(makePartNode({ name: label, size: [sx, sy, t + 0.3], pos: jXf.pos, mat: jXf.mat, color: hd.frameColor ?? "dark_wood", material: hd.material ?? "Wood" }));
      }
      const leafXf = composeTransform(world, [0, leafH / 2 + 0.05, 0], IDENTITY_MAT);
      const doorChildren: RojoModelNode[] = [
        { name: "HingeAttLeaf", className: "Attachment", properties: { CFrame: { CFrame: { position: [-leafW / 2, 0, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } },
        {
          name: "DoorHinge",
          className: "HingeConstraint",
          properties: {
            Enabled: true,
            ActuatorType: { Enum: "Servo" },
            LimitsEnabled: true,
            LowerAngle: -(hd.maxAngle ?? 100),
            UpperAngle: hd.maxAngle ?? 100,
            ServoMaxTorque: 5000,
          },
        },
        { name: "HandleWeld", className: "WeldConstraint", properties: { Enabled: true } },
      ];
      trackPart();
      kids.push(
        makePartNode({
          name: "DoorLeaf",
          size: [leafW, leafH, t],
          pos: leafXf.pos,
          mat: leafXf.mat,
          anchored: !(hd.dynamic ?? false),
          color: hd.doorColor ?? "oak",
          material: hd.material ?? "WoodPlanks",
          prompt: { actionText: "Open / Close", objectText: hd.name ?? "Door" },
          children: doorChildren,
        }),
      );
      const knobXf = composeTransform(world, [leafW / 2 - 0.55, leafH * 0.45, t / 2 + 0.18], IDENTITY_MAT);
      trackPart();
      kids.push(makePartNode({ name: "DoorHandle", shape: "Ball", size: [0.35, 0.35, 0.35], pos: knobXf.pos, mat: knobXf.mat, color: hd.handleColor ?? "gold", material: "Metal", canCollide: false, canQuery: false }));
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "voxel") {
      const v = node as VoxelNodeSpec;
      const lp = v.pos ?? [0, 0, 0];
      const lm = v.rot ? eulerToMat(v.rot[0], v.rot[1], v.rot[2]) : IDENTITY_MAT;
      const mir = applyMirrorPosMat(lp, lm, mx, mz);
      const world = composeTransform(xf, mir.pos, mir.mat);
      const unit = v.voxel && v.voxel > 0 ? v.voxel : 1;
      const boxes = greedyVoxelBoxes(v.layers ?? []);
      const kids: RojoModelNode[] = [];
      const unknown = new Set<string>();
      const ny = v.layers.length;
      const nz = Math.max(0, ...v.layers.map((l) => l.length));
      const nx = Math.max(0, ...v.layers.flatMap((l) => l.map((r) => r.length)));
      let i = 0;
      for (const b of boxes) {
        const entry = v.palette[b.key];
        if (entry === undefined) {
          unknown.add(b.key);
          continue;
        }
        const spec = typeof entry === "object" && !Array.isArray(entry) ? entry : { color: entry };
        const local: Vec3 = [(b.x + b.w / 2 - nx / 2) * unit, (b.y + b.h / 2) * unit, (b.z + b.d / 2 - nz / 2) * unit];
        const at = composeTransform(world, local, IDENTITY_MAT);
        trackPart();
        i += 1;
        kids.push(
          makePartNode({
            name: `${baseName}_${i}`,
            size: [b.w * unit * world.scale[0], b.h * unit * world.scale[1], b.d * unit * world.scale[2]],
            pos: at.pos,
            mat: at.mat,
            color: spec.color,
            material: spec.material ?? v.material ?? "SmoothPlastic",
            ...(spec.transparency !== undefined ? { transparency: spec.transparency } : {}),
            ...(v.anchored !== undefined ? { anchored: v.anchored } : {}),
          }),
        );
      }
      for (const k of unknown) designIssues.push({ severity: "error", code: "voxel-unknown-key", part: baseName, message: `Voxel key ${JSON.stringify(k)} is not in the palette; add it or use "." for empty` });
      if (ny === 0) designIssues.push({ severity: "error", code: "voxel-unknown-key", part: baseName, message: "Voxel node has no layers" });
      return [{ name: baseName, className: "Model", children: kids }];
    }

    if (kind === "mesh") {
      const n = node as MeshNodeSpec;
      if (mx || mz) throw new Error(`mesh node ${baseName} cannot be mirrored (a MeshPart has no negative scale); place a rotated copy instead`);
      const ref = String(n.mesh ?? "");
      const slash = ref.indexOf("/");
      const assetName = slash > 0 ? ref.slice(0, slash) : "";
      const asset = opts.meshes?.format === HIFI_FORMAT ? opts.meshes.assets[assetName] : undefined;
      const part = asset?.parts[ref.slice(slash + 1)];
      if (!asset || !part) {
        designIssues.push({ severity: "error", code: "mesh-unknown", part: baseName, message: opts.meshes ? `${JSON.stringify(ref)} is not in assets/meshes/manifest.json (write it with model_build mode=meshes)` : "no mesh manifest: write the meshes first (model_build mode=meshes write=true)" });
        return [];
      }
      const once = (key: string, issue: Model3dIssue): void => {
        if (meshNoted.has(key)) return;
        meshNoted.add(key);
        designIssues.push(issue);
      };
      const cls = MESH_CLASSES[asset.class] ?? MESH_CLASSES.prop;
      if (asset.qa.issues.some((i) => i.severity === "error")) once(`qa:${assetName}`, { severity: "error", code: "mesh-file-qa", part: baseName, message: `${assetName}'s files fail their QA (grade ${asset.qa.grade}): ${asset.qa.issues.filter((i) => i.severity === "error").map((i) => i.code).join(", ")}` });
      if (part.triangles > MESH_TRI_LIMIT) once(`tris:${ref}`, { severity: "error", code: "mesh-triangle-budget", part: baseName, message: `${ref} has ${part.triangles} triangles, over Roblox's ${MESH_TRI_LIMIT} per mesh` });
      else if (part.triangles > cls.maxTris) once(`tris:${ref}`, { severity: "warning", code: "mesh-triangle-budget", part: baseName, message: `${ref} has ${part.triangles} triangles, over the ${asset.class} budget of ${cls.maxTris}` });
      const lp = n.pos ?? [0, 0, 0];
      const lr = n.rot ?? [0, 0, 0];
      const world = composeTransform(xf, lp, eulerToMat(lr[0], lr[1], lr[2]));
      const k = Math.max(world.scale[0], world.scale[1], world.scale[2]);
      const density = part.texelDensity / (k || 1);
      const target = asset.texelTarget || cls.texel;
      if (Math.abs(density / target - 1) > TEXEL_TOLERANCE) designIssues.push({ severity: "warning", code: "mesh-texel-density", part: baseName, message: `${round4(density)} px/stud at this scale is off the ${asset.class} target of ${target} by more than ${TEXEL_TOLERANCE * 100} %` });
      if (asset.grid) {
        const g = asset.grid;
        const offGrid = lp.some((c) => Math.abs(c / g - Math.round(c / g)) > 1e-6) || Math.abs(lr[0]) > 1e-6 || Math.abs(lr[2]) > 1e-6 || Math.abs(lr[1] / 90 - Math.round(lr[1] / 90)) > 1e-6;
        if (offGrid) designIssues.push({ severity: "warning", code: "mesh-kit-off-grid", part: baseName, message: `kit pieces snap on a ${g}-stud grid with quarter turns about Y; pos ${JSON.stringify(lp)} rot ${JSON.stringify(lr)} leaves seams` });
      }
      if (part.decorative && n.canCollide === true) designIssues.push({ severity: "warning", code: "mesh-decorative-collision", part: baseName, message: `${ref} is decorative: collision on a ${part.triangles}-triangle mesh costs physics time; leave canCollide unset (false) or add a simple invisible collider` });
      const stale = !!part.id && part.recordedSha !== part.sha256;
      if (stale) once(`stale:${ref}`, { severity: "warning", code: "mesh-stale-id", part: baseName, message: `${ref}'s recorded id belongs to an older file; upload the current one and record it (left out until then)` });
      if (!part.id || stale) {
        pendingMeshes.push(`${baseName} (${ref})`);
        return [];
      }
      const mapIds = { colorMap: asset.maps.color?.id, normalMap: asset.maps.normal?.id, roughnessMap: asset.maps.roughness?.id, metalnessMap: asset.maps.metalness?.id };
      const missing = Object.entries(mapIds).filter(([, v]) => !v).map(([key]) => key.replace("Map", ""));
      if (missing.length) once(`maps:${assetName}`, { severity: "warning", code: "mesh-maps-missing", part: baseName, message: `${assetName} has no recorded id for its ${missing.join(", ")} map(s): its SurfaceAppearance is incomplete` });
      // The emissive mask (ADR-051) is not written by model_build yet: how Rojo and CreateSurfaceAppearanceAsync take
      // EmissiveMaskContent is unverified, so the owner sets it in Studio rather than the build guessing.
      if (asset.maps.emissive) once(`emissive:${assetName}`, { severity: "warning", code: "mesh-emissive-manual", part: baseName, message: `${assetName} has an emissive mask (${asset.maps.emissive.file}${asset.maps.emissive.id ? `, ${asset.maps.emissive.id}` : ""}); model_build does not set it: in Studio set SurfaceAppearance.EmissiveMaskContent to it, with EmissiveStrength and EmissiveTint, on each of its MeshParts` });
      const pbr: PbrSpec = {};
      if (mapIds.colorMap) pbr.colorMap = mapIds.colorMap;
      if (mapIds.normalMap) pbr.normalMap = mapIds.normalMap;
      if (mapIds.roughnessMap) pbr.roughnessMap = mapIds.roughnessMap;
      if (mapIds.metalnessMap) pbr.metalnessMap = mapIds.metalnessMap;
      // The MeshPart sits at its bounding-box centre; PivotOffset brings its pivot back to the mesh origin.
      const mid: Vec3 = [0, 1, 2].map((i) => (part.bounds.min[i]! + part.bounds.max[i]!) / 2) as Vec3;
      const centre = composeTransform(world, mid, IDENTITY_MAT).pos;
      const c: Vec3 = [mid[0] * world.scale[0], mid[1] * world.scale[1], mid[2] * world.scale[2]];
      trackPart();
      const built = makePartNode({
        name: baseName,
        shape: "Mesh",
        size: [part.size[0] * world.scale[0], part.size[1] * world.scale[1], part.size[2] * world.scale[2]],
        pos: centre,
        mat: world.mat,
        color: "#FFFFFF",
        meshId: part.id,
        collisionFidelity: part.collision,
        renderFidelity: "Automatic",
        doubleSided: false,
        anchored: n.anchored ?? true,
        canCollide: n.canCollide ?? !part.decorative,
        ...(part.decorative && n.canCollide !== true ? { canQuery: false } : {}),
        ...(n.castShadow !== undefined ? { castShadow: n.castShadow } : {}),
        ...(Object.keys(pbr).length ? { pbr } : {}),
        ...(n.light ? { light: n.light } : {}),
        ...(n.prompt ? { prompt: n.prompt } : {}),
        attributes: { RGbloxMesh: ref, ...(n.attributes ?? {}) },
      });
      built.properties!.PivotOffset = { CFrame: { position: [round4(-c[0]), round4(-c[1]), round4(-c[2])], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } };
      return [built];
    }

    throw new Error(`Unknown blueprint node kind "${String(kind)}"`);
  };

  const rootChildren: RojoModelNode[] = [];
  const baseXf: Transform = { pos: [0, 0, 0], mat: IDENTITY_MAT, scale: [1, 1, 1] };
  for (const n of nodes) rootChildren.push(...expandModifiers(n, baseXf));

  const autoGround = blueprint.autoGround !== false;
  const origin = blueprint.origin ?? "bottom-center";

  const preProps: Record<string, unknown> = {};
  if (blueprint.className !== "Folder") {
    if (blueprint.levelOfDetail) preProps.LevelOfDetail = { Enum: blueprint.levelOfDetail };
  }

  // First compute current bounds to apply autoGround / origin centering before QA.
  const preModel: RojoModelNode = {
    className: blueprint.className ?? "Model",
    ...(Object.keys(preProps).length ? { properties: preProps } : {}),
    ...(blueprint.attributes && Object.keys(blueprint.attributes).length ? { attributes: blueprint.attributes } : {}),
    children: rootChildren,
  };
  const preQa = analyzeModel3d(preModel);
  if ((blueprint.className ?? "Model") === "Model") {
    const modeVal = blueprint.streamingMode ?? (preQa.partCount >= 12 && preQa.partCount <= 120 ? "Atomic" : undefined);
    if (modeVal) {
      preModel.properties ??= {};
      preModel.properties.ModelStreamingMode = { Enum: modeVal };
    }
  }
  if (preQa.partCount > 0 && (autoGround || origin !== "preserve")) {
    const dx = origin === "preserve" ? 0 : -preQa.bounds.center[0];
    const dz = origin === "preserve" ? 0 : -preQa.bounds.center[2];
    const dy =
      origin === "center"
        ? -preQa.bounds.center[1]
        : autoGround
          ? -preQa.bounds.min[1]
          : 0;
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      shiftModelParts(preModel, [dx, dy, dz]);
    }
  }

  stripInternalFields(preModel);
  if (blueprint.assembly === "welded") weldAssembly(preModel, blueprint, designIssues);
  scopeRojoRefs(preModel, blueprint.name ?? blueprint.template ?? "Model");
  implicitEnums(preModel);
  const finalQa = analyzeModel3d(preModel);
  finalQa.issues = [...designIssues, ...finalQa.issues];
  Object.assign(finalQa, gradeOf(finalQa.issues));
  return { model: preModel, qa: finalQa, ...(pendingMeshes.length ? { pendingMeshes } : {}) };
}

function shiftModelParts(node: RojoModelNode, delta: Vec3): void {
  const cf = (node.properties?.CFrame as { CFrame?: { position?: Vec3 } } | undefined)?.CFrame;
  if (cf?.position) {
    cf.position = [round4(cf.position[0] + delta[0]), round4(cf.position[1] + delta[1]), round4(cf.position[2] + delta[2])];
  }
  for (const c of node.children ?? []) shiftModelParts(c, delta);
}

interface VoxelBox {
  key: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

/** Greedy box merge of a voxel grid: grow each box along X, then Z, then Y while every cell matches (ADR-015). */
export function greedyVoxelBoxes(layers: string[][]): VoxelBox[] {
  const ny = layers.length;
  const nz = Math.max(0, ...layers.map((l) => l.length));
  const nx = Math.max(0, ...layers.flatMap((l) => l.map((r) => r.length)));
  const at = (x: number, y: number, z: number): string => {
    const ch = layers[y]?.[z]?.[x] ?? ".";
    return ch === " " ? "." : ch;
  };
  const used = new Uint8Array(nx * ny * nz);
  const idx = (x: number, y: number, z: number): number => (y * nz + z) * nx + x;
  const free = (x: number, y: number, z: number, key: string): boolean => at(x, y, z) === key && !used[idx(x, y, z)];
  const boxes: VoxelBox[] = [];
  for (let y = 0; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const key = at(x, y, z);
        if (key === "." || used[idx(x, y, z)]) continue;
        let w = 1;
        while (x + w < nx && free(x + w, y, z, key)) w++;
        let d = 1;
        while (z + d < nz && Array.from({ length: w }, (_v, i) => free(x + i, y, z + d, key)).every(Boolean)) d++;
        let h = 1;
        const slabFree = (yy: number): boolean => {
          for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) if (!free(x + dx, yy, z + dz, key)) return false;
          return true;
        };
        while (y + h < ny && slabFree(y + h)) h++;
        for (let dy = 0; dy < h; dy++) for (let dz = 0; dz < d; dz++) for (let dx = 0; dx < w; dx++) used[idx(x + dx, y + dy, z + dz)] = 1;
        boxes.push({ key, x, y, z, w, h, d });
      }
    }
  }
  return boxes;
}

function partVolume(n: RojoModelNode): number {
  const v = (n.properties?.Size as { Vector3?: number[] } | undefined)?.Vector3;
  return v ? v[0]! * v[1]! * v[2]! : 0;
}

/** Welds every part of the model to one root part with WeldConstraints, unanchors the rest and sets PrimaryPart. */
function weldAssembly(model: RojoModelNode, bp: Model3dBlueprint, issues: Model3dIssue[]): void {
  const parts: RojoModelNode[] = [];
  const walkParts = (n: RojoModelNode): void => {
    if (BASEPART_CLASSES.has(n.className)) parts.push(n);
    for (const c of n.children ?? []) walkParts(c);
  };
  walkParts(model);
  if (parts.length === 0) return;
  let root = bp.rootPart ? parts.find((p) => p.name === bp.rootPart) : undefined;
  if (bp.rootPart && !root) issues.push({ severity: "warning", code: "unwelded-loose-part", part: bp.rootPart, message: `rootPart ${bp.rootPart} not found; the largest part is the root` });
  root ??= parts.reduce((a, b) => (partVolume(b) > partVolume(a) ? b : a));
  const idOf = (n: RojoModelNode, fallback: string): string => {
    n.attributes ??= {};
    if (typeof n.attributes.Rojo_Id !== "string") n.attributes.Rojo_Id = fallback;
    return n.attributes.Rojo_Id as string;
  };
  const rootId = idOf(root, "weld-root");
  root.properties ??= {};
  if (bp.anchorRoot === false) root.properties.Anchored = false;
  else root.properties.Anchored = true;
  const welds: RojoModelNode[] = [];
  parts.forEach((p, i) => {
    if (p === root) return;
    p.properties ??= {};
    p.properties.Anchored = false;
    welds.push({ name: `Weld_${p.name ?? i}_${i}`, className: "WeldConstraint", attributes: { Rojo_Target_Part0: rootId, Rojo_Target_Part1: idOf(p, `weld-${i}`) } });
  });
  root.children = [...(root.children ?? []), ...welds];
  model.attributes = { ...(model.attributes ?? {}), RGbloxAssembly: "welded", Rojo_Target_PrimaryPart: rootId };
}

/**
 * Wraps a compiled model (built around the origin) in a ProceduralModel whose Generator ModuleScript rebuilds it
 * (ADR-015). The four colours covering the most part volume become Color1..Color4 attributes; parts with no
 * collision and no queries, or under 0.6 studs, are details that Detail = false drops; Size is the model's bounds.
 */
export function proceduralModel(model: RojoModelNode, name: string): RojoModelNode {
  const tree = JSON.parse(JSON.stringify(model)) as RojoModelNode;
  tree.name = name;
  delete tree.attributes?.Rojo_Target_PrimaryPart;
  const volumes = new Map<string, { rgb: Vec3; volume: number }>();
  const visit = (n: RojoModelNode): void => {
    if (BASEPART_CLASSES.has(n.className)) {
      const props = n.properties ?? {};
      const size = parseVec3Prop(props.Size) ?? [1, 1, 1];
      const rgb = (props.Color as { Color3?: Vec3 } | undefined)?.Color3;
      if (rgb) {
        const key = rgb.map((v) => Math.round(v * 255)).join(",");
        const e = volumes.get(key) ?? { rgb, volume: 0 };
        e.volume += size[0] * size[1] * size[2];
        volumes.set(key, e);
      }
      if ((props.CanCollide === false && props.CanQuery === false) || Math.max(size[0], size[1], size[2]) < 0.6) {
        n.attributes = { ...(n.attributes ?? {}), RGbloxDetail: true };
      }
    }
    for (const c of n.children ?? []) visit(c);
  };
  visit(tree);
  const palette = [...volumes.values()].sort((a, b) => b.volume - a.volume).slice(0, 4).map((e) => e.rgb);
  const baseSize = analyzeModel3d(model).bounds.size;
  const source = emitProceduralGenerator(tree, { name, palette, baseSize });
  const node: RojoModelNode = {
    name,
    className: "ProceduralModel",
    properties: { Size: { Vector3: baseSize } },
    attributes: { Rojo_Target_Generator: "generator" },
    children: [{ name: "Generator", className: "ModuleScript", properties: { Source: source }, attributes: { Rojo_Id: "generator" } }],
  };
  scopeRojoRefs(node, name);
  return node;
}

function stripInternalFields(node: RojoModelNode): void {
  const rec = node as unknown as Record<string, unknown>;
  delete rec._pos;
  delete rec._mat;
  delete rec._size;
  for (const c of node.children ?? []) stripInternalFields(c);
}

export const BASEPART_CLASSES = new Set(["Part", "WedgePart", "CornerWedgePart", "MeshPart", "TrussPart", "Seat", "VehicleSeat", "SpawnLocation"]);

export function parseVec3Prop(v: unknown): Vec3 | undefined {
  if (Array.isArray(v) && v.length >= 3) return [Number(v[0]), Number(v[1]), Number(v[2])];
  if (isPlainObject(v) && Array.isArray(v.Vector3) && v.Vector3.length >= 3) {
    return [Number(v.Vector3[0]), Number(v.Vector3[1]), Number(v.Vector3[2])];
  }
  return undefined;
}

export function parseCFrameProp(cfRaw: unknown, posRaw: unknown): { pos: Vec3; mat: Mat3 } {
  const cf = isPlainObject(cfRaw) && isPlainObject(cfRaw.CFrame) ? cfRaw.CFrame : cfRaw;
  if (isPlainObject(cf) && Array.isArray(cf.position) && Array.isArray(cf.orientation)) {
    const p = cf.position as number[];
    const o = cf.orientation as number[][];
    return {
      pos: [Number(p[0] ?? 0), Number(p[1] ?? 0), Number(p[2] ?? 0)],
      mat: [
        [Number(o[0]?.[0] ?? 1), Number(o[0]?.[1] ?? 0), Number(o[0]?.[2] ?? 0)],
        [Number(o[1]?.[0] ?? 0), Number(o[1]?.[1] ?? 1), Number(o[1]?.[2] ?? 0)],
        [Number(o[2]?.[0] ?? 0), Number(o[2]?.[1] ?? 0), Number(o[2]?.[2] ?? 1)],
      ],
    };
  }
  if (Array.isArray(cf) && cf.length === 12) {
    return {
      pos: [Number(cf[0]), Number(cf[1]), Number(cf[2])],
      mat: [
        [Number(cf[3]), Number(cf[4]), Number(cf[5])],
        [Number(cf[6]), Number(cf[7]), Number(cf[8])],
        [Number(cf[9]), Number(cf[10]), Number(cf[11])],
      ],
    };
  }
  return { pos: parseVec3Prop(posRaw) ?? [0, 0, 0], mat: IDENTITY_MAT };
}

interface ExtractedPart {
  path: string;
  size: Vec3;
  pos: Vec3;
  mat: Mat3;
  aabb: { min: Vec3; max: Vec3 };
  anchored: boolean;
  transparency: number;
  material: string;
  /** A recorded mesh (ADR-035): its bounding box is not its surface, so box-face rules skip it. */
  mesh?: boolean;
  /** Its bounding box is its surface: a block-shaped Part turned only by multiples of 90 degrees (z-fighting rule). */
  boxFaces: boolean;
  color?: [number, number, number];
  shape: string;
}

/** A part's Color when none is written: Roblox's default Medium stone grey (163, 162, 165). */
const DEFAULT_GREY: [number, number, number] = [163 / 255, 162 / 255, 165 / 255];

/**
 * Look rules (ADR-039): what an art lead rejects even when every part is valid. Eight or more visible parts that are
 * all one brightness (no value contrast to read the shapes), all one material (no surface contrast), or mostly
 * Roblox's default grey (an unpainted placeholder). Warnings, so such a model is not grade A.
 */
function lookRules(parts: ExtractedPart[], name: string, issues: Model3dIssue[]): void {
  const visible = parts.filter((p) => p.transparency < 1 && !p.mesh);
  if (visible.length < 8) return;
  const lum = (c: [number, number, number]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const lums = visible.map((p) => lum(p.color ?? DEFAULT_GREY));
  if (Math.max(...lums) - Math.min(...lums) < 0.15) {
    issues.push({ severity: "warning", code: "model-flat-values", part: name, message: `All ${visible.length} visible parts sit within ${Math.round((Math.max(...lums) - Math.min(...lums)) * 100)}% brightness of each other, so the shapes do not read; give the model a value plan (a dark base or trim, a mid body, light accents).` });
  }
  if (new Set(visible.map((p) => p.material)).size === 1) {
    issues.push({ severity: "warning", code: "model-single-material", part: name, message: `All ${visible.length} visible parts are ${visible[0]!.material}; mix surfaces (for example wood with metal fittings, stone with a plaster trim) so it does not read as a plastic block-out.` });
  }
  const grey = visible.filter((p) => !p.color || p.color.every((v, k) => Math.abs(v - DEFAULT_GREY[k]!) < 0.02)).length;
  if (grey * 2 >= visible.length) {
    issues.push({ severity: "warning", code: "model-placeholder-grey", part: name, message: `${grey} of ${visible.length} visible parts keep Roblox's default grey; paint them from a palette (a style or explicit colours).` });
  }
}

export function analyzeModel3d(model: RojoModelNode): Model3dQA {
  const parts: ExtractedPart[] = [];
  const issues: Model3dIssue[] = [];
  let shadowLightCount = 0;
  let neonPartCount = 0;
  let smallCasters = 0;
  // Welded assemblies (ADR-015): parts joined by WeldConstraints (Rojo ref attributes) move with their root.
  const assembly = model.attributes?.RGbloxAssembly === "welded";
  const weldedIds = new Set<string>();
  const collectWelds = (n: RojoModelNode): void => {
    if (n.className === "WeldConstraint" || n.className === "Weld") {
      for (const k of ["Rojo_Target_Part0", "Rojo_Target_Part1"]) {
        const v = n.attributes?.[k];
        if (typeof v === "string") weldedIds.add(v);
      }
    }
    for (const c of n.children ?? []) collectWelds(c);
  };
  collectWelds(model);

  const visit = (n: RojoModelNode, prefix: string): void => {
    const label = prefix ? `${prefix}.${n.name ?? n.className}` : n.name ?? n.className;
    if (n.className === "PointLight" || n.className === "SpotLight" || n.className === "SurfaceLight") {
      if (n.properties?.Shadows !== false) shadowLightCount += 1;
    }
    if (BASEPART_CLASSES.has(n.className)) {
      const props = n.properties ?? {};
      const rojoId = n.attributes?.Rojo_Id;
      const welded = typeof rojoId === "string" && weldedIds.has(rojoId);
      const size = parseVec3Prop(props.Size) ?? [4, 1, 2];
      const { pos, mat } = parseCFrameProp(props.CFrame, props.Position);
      const anchored = props.Anchored !== false;
      const transparency = typeof props.Transparency === "number" ? props.Transparency : 0;
      const matVal = props.Material;
      const material = typeof matVal === "string" ? matVal : isPlainObject(matVal) && typeof matVal.Enum === "string" ? matVal.Enum : "SmoothPlastic";
      if (material === "Neon") neonPartCount += 1;
      if (size.some((s) => !Number.isFinite(s) || s <= 0.001 || s > R15_SCALE_REFERENCE.maxPartSize)) {
        issues.push({
          severity: "error",
          code: "size-out-of-bounds",
          part: label,
          message: `Part size [${size.join(", ")}] outside valid Roblox range (0.001..2048)`,
        });
      }
      if (!isOrthonormal(mat)) {
        issues.push({
          severity: "error",
          code: "non-orthonormal-cframe",
          part: label,
          message: "Part CFrame orientation matrix is not orthonormal",
        });
      }
      if (!anchored && !welded) {
        issues.push({
          severity: assembly ? "error" : "warning",
          code: assembly ? "unwelded-loose-part" : "unanchored-part",
          part: label,
          message: assembly
            ? "Unanchored and welded to nothing in a welded assembly: it falls off when the model moves; weld it to the root"
            : "Anchored is false; part will fall or move under physics unless intentional",
        });
      }
      if (props.CastShadow !== false && Math.max(size[0], size[1], size[2]) < 1 && transparency < 1) smallCasters += 1;
      const hasInteract = (n.children ?? []).some((c) => c.className === "ProximityPrompt" || c.className === "ClickDetector");
      if (n.className !== "Seat" && n.className !== "VehicleSeat" && !hasInteract && Math.max(size[0], size[1], size[2]) <= 0.6 && props.CanCollide !== false) {
        issues.push({
          severity: "warning",
          code: "decorative-collision-waste",
          part: label,
          message: `Tiny decorative part [${size.join(", ")}] has CanCollide=true; set CanCollide=false & CanQuery=false`,
        });
      }
      const shapeVal = props.Shape;
      const shape = n.className !== "Part" ? n.className : typeof shapeVal === "string" ? shapeVal : isPlainObject(shapeVal) && typeof shapeVal.Enum === "string" ? shapeVal.Enum : "Block";
      const axisAligned = mat.every((row) => row.filter((v) => Math.abs(v) > 1e-6).length === 1);
      const col = isPlainObject(props.Color) && Array.isArray(props.Color.Color3) ? (props.Color.Color3 as number[]).map(Number) as [number, number, number] : undefined;
      const mesh = n.attributes?.RGbloxMesh !== undefined;
      parts.push({ path: label, size, pos, mat, aabb: obbToAabb(pos, mat, size), anchored, transparency, material, ...(mesh ? { mesh: true } : {}), boxFaces: !mesh && shape === "Block" && axisAligned, ...(col ? { color: col } : {}), shape });
    }
    for (const c of n.children ?? []) visit(c, label);
  };
  visit(model, "");

  if (model.className === "Model" && parts.length >= 20 && parts.length <= 120 && !model.properties?.ModelStreamingMode) {
    issues.push({
      severity: "warning",
      code: "missing-streaming-atomic",
      part: model.name ?? model.className,
      message: `Model with ${parts.length} parts lacks ModelStreamingMode="Atomic" to prevent partial streaming pop-in`,
    });
  }

  if (smallCasters >= 8) {
    issues.push({
      severity: "warning",
      code: "tiny-shadow-caster",
      part: model.name ?? model.className,
      message: `${smallCasters} parts under 1 stud cast shadows; set CastShadow=false on small details (Roblox performance guide)`,
    });
  }

  if (shadowLightCount > 6) {
    issues.push({
      severity: "warning",
      code: "shadow-light-overload",
      part: model.name ?? model.className,
      message: `${shadowLightCount} shadow-casting lights exceed 6; disable Shadows on fill lights for mobile FPS in Future lighting`,
    });
  }
  if (neonPartCount > 20) {
    issues.push({
      severity: "warning",
      code: "excessive-neon-bloom",
      part: model.name ?? model.className,
      message: `${neonPartCount} Neon parts may cause bloom washout; use Neon sparingly for focal accents`,
    });
  }

  if (parts.length === 0) {
    return {
      partCount: 0,
      bounds: { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] },
      r15HeightRatio: 0,
      complexityTier: "prop",
      issues,
    };
  }

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const p of parts) {
    minX = Math.min(minX, p.aabb.min[0]);
    minY = Math.min(minY, p.aabb.min[1]);
    minZ = Math.min(minZ, p.aabb.min[2]);
    maxX = Math.max(maxX, p.aabb.max[0]);
    maxY = Math.max(maxY, p.aabb.max[1]);
    maxZ = Math.max(maxZ, p.aabb.max[2]);
  }
  const bSize: Vec3 = [round4(maxX - minX), round4(maxY - minY), round4(maxZ - minZ)];
  const bCenter: Vec3 = [round4((minX + maxX) / 2), round4((minY + maxY) / 2), round4((minZ + maxZ) / 2)];

  if (parts.length > 250) {
    issues.push({
      severity: "warning",
      code: "high-part-count",
      part: model.name ?? model.className,
      message: `${parts.length} parts exceeds 250; consider MeshPart, CSG union, or LOD grouping`,
    });
  }

  // The ground for the floating rule: where the untilted parts stand. A tilted rock sunk into the ground reaches below
  // it with a corner, and measured from that corner every prop resting on the ground would float (ADR-041). A sunk
  // corner reaches at most a stud down, so the ground never rises more than that above the lowest point.
  const untilted = parts.filter((p) => p.mat[1].every((v) => Math.abs(v) < 1e-3 || Math.abs(v) > 1 - 1e-3));
  const ground = untilted.length ? Math.min(minY + 1, ...untilted.map((p) => p.aabb.min[1])) : minY;
  // Check z-fighting (coplanar AABB faces within 0.005 studs & 2D overlap > 0.01) & floating parts.
  const zCheckLimit = Math.min(parts.length, 400);
  for (let i = 0; i < zCheckLimit; i++) {
    const a = parts[i]!;
    let touchesAny = a.aabb.min[1] <= ground + 0.1;
    for (let j = 0; j < parts.length; j++) {
      if (i === j) continue;
      const b = parts[j]!;
      const overlapX = Math.min(a.aabb.max[0], b.aabb.max[0]) - Math.max(a.aabb.min[0], b.aabb.min[0]);
      const overlapY = Math.min(a.aabb.max[1], b.aabb.max[1]) - Math.max(a.aabb.min[1], b.aabb.min[1]);
      const overlapZ = Math.min(a.aabb.max[2], b.aabb.max[2]) - Math.max(a.aabb.min[2], b.aabb.min[2]);
      if (overlapX >= -0.1 && overlapY >= -0.1 && overlapZ >= -0.1) touchesAny = true;
      // Only true box faces can z-fight here: a turned part, a cylinder, ball, wedge or mesh has a bounding box
      // that is not its surface, and testing those boxes reported faces that do not exist.
      if (j <= i || j >= zCheckLimit || !a.boxFaces || !b.boxFaces) continue;
      // Coplanar faces of the same colour and material draw the same pixels, so they cannot flicker.
      const sameLook = a.material === b.material && a.transparency === b.transparency && (a.color ?? DEFAULT_GREY).every((v, k) => Math.abs(v - (b.color ?? DEFAULT_GREY)[k]!) < 1 / 255);
      if (sameLook) continue;
      // Coplanar check on each axis (only meaningful when faces actually lie in the same plane and overlap on the other 2 axes).
      if (overlapY > 0.05 && overlapZ > 0.05) {
        if (Math.abs(a.aabb.min[0] - b.aabb.min[0]) < 0.005 || Math.abs(a.aabb.max[0] - b.aabb.max[0]) < 0.005) {
          if (overlapX > 0.01) {
            issues.push({ severity: "warning", code: "z-fighting", part: `${a.path} <> ${b.path}`, message: "Coplanar X faces overlap (< 0.005 studs); offset one part slightly to prevent z-fighting" });
          }
        }
      }
      if (overlapX > 0.05 && overlapZ > 0.05) {
        // Bottom faces resting on the model's ground plane are hidden against the ground.
        if ((Math.abs(a.aabb.min[1] - b.aabb.min[1]) < 0.005 && a.aabb.min[1] > minY + 0.005) || Math.abs(a.aabb.max[1] - b.aabb.max[1]) < 0.005) {
          if (overlapY > 0.01) {
            issues.push({ severity: "warning", code: "z-fighting", part: `${a.path} <> ${b.path}`, message: "Coplanar Y faces overlap (< 0.005 studs); offset one part slightly to prevent z-fighting" });
          }
        }
      }
      if (overlapX > 0.05 && overlapY > 0.05) {
        if (Math.abs(a.aabb.min[2] - b.aabb.min[2]) < 0.005 || Math.abs(a.aabb.max[2] - b.aabb.max[2]) < 0.005) {
          if (overlapZ > 0.01) {
            issues.push({ severity: "warning", code: "z-fighting", part: `${a.path} <> ${b.path}`, message: "Coplanar Z faces overlap (< 0.005 studs); offset one part slightly to prevent z-fighting" });
          }
        }
      }
    }
    if (parts.length > 1 && !touchesAny && a.aabb.min[1] > ground + 0.1) {
      issues.push({
        severity: "warning",
        code: "floating-part",
        part: a.path,
        message: `Part sits at minY=${a.aabb.min[1]} without touching another part (disconnected)`,
      });
    }
  }

  lookRules(parts, model.name ?? model.className, issues);

  const tier = parts.length <= 25 ? "prop" : parts.length <= 100 ? "hero" : parts.length <= 250 ? "structure" : "heavy";
  return {
    partCount: parts.length,
    bounds: {
      min: [round4(minX), round4(minY), round4(minZ)],
      max: [round4(maxX), round4(maxY), round4(maxZ)],
      size: bSize,
      center: bCenter,
    },
    r15HeightRatio: round4(bSize[1] / R15_SCALE_REFERENCE.characterHeight),
    complexityTier: tier,
    issues: issues.slice(0, 60),
  };
}
