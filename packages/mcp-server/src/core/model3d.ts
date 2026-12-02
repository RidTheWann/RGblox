import { isPlainObject } from "../util/json.ts";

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

export interface PartNodeSpec extends Modifiers {
  kind?: "part";
  name?: string;
  shape?: "Block" | "Ball" | "Cylinder" | "Wedge" | "CornerWedge" | "Truss" | "Seat" | "VehicleSeat" | "Mesh";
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

export type BlueprintNode =
  | PartNodeSpec
  | GroupNodeSpec
  | StairsNodeSpec
  | ArchNodeSpec
  | RoomNodeSpec
  | StackNodeSpec
  | WheelNodeSpec
  | TubeNodeSpec;

export interface Model3dBlueprint {
  name: string;
  className?: "Model" | "Folder";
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
}

export interface CompileModel3dResult {
  model: RojoModelNode;
  qa: Model3dQA;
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
  if (opts.materialVariant) props.MaterialVariant = opts.materialVariant;
  if (opts.transparency !== undefined) props.Transparency = round4(opts.transparency);
  if (opts.reflectance !== undefined) props.Reflectance = round4(opts.reflectance);
  if (opts.castShadow !== undefined) props.CastShadow = opts.castShadow;

  if (opts.shape === "Wedge") cls = "WedgePart";
  else if (opts.shape === "CornerWedge") cls = "CornerWedgePart";
  else if (opts.shape === "Truss") cls = "TrussPart";
  else if (opts.shape === "Seat") cls = "Seat";
  else if (opts.shape === "VehicleSeat") cls = "VehicleSeat";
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

export function compileModel3d(blueprint: Model3dBlueprint): CompileModel3dResult {
  if (!blueprint || typeof blueprint.name !== "string" || !blueprint.name.trim()) {
    throw new Error("Blueprint requires a non-empty string 'name'");
  }
  const nodes = blueprint.parts ?? blueprint.children ?? [];
  const designIssues: Model3dIssue[] = [];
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
            const off = matVec(wallMat, [ou, -rh / 2 + bottom + op.height / 2, 0]);
            const gXf = composeTransform(world, [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]], wallMat);
            trackPart();
            kids.push(
              makePartNode({
                name: `Wall_${wall}_Glass_${i + 1}`,
                size: [ow, op.height, wt * 0.2],
                pos: gXf.pos,
                mat: gXf.mat,
                color: "glass",
                material: "Glass",
                transparency: 0.65,
              }),
            );
          }
          if (op.frame) {
            const frameT = 0.2;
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
      return [{ name: baseName, className: "Model", children: kids }];
    }

    throw new Error(`Unknown blueprint node kind "${String(kind)}"`);
  };

  const rootChildren: RojoModelNode[] = [];
  const baseXf: Transform = { pos: [0, 0, 0], mat: IDENTITY_MAT, scale: [1, 1, 1] };
  for (const n of nodes) rootChildren.push(...expandModifiers(n, baseXf));

  const autoGround = blueprint.autoGround !== false;
  const origin = blueprint.origin ?? "bottom-center";

  // First compute current bounds to apply autoGround / origin centering before QA.
  const preModel: RojoModelNode = {
    className: blueprint.className ?? "Model",
    ...(blueprint.attributes && Object.keys(blueprint.attributes).length ? { attributes: blueprint.attributes } : {}),
    children: rootChildren,
  };
  const preQa = analyzeModel3d(preModel);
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
  const finalQa = analyzeModel3d(preModel);
  finalQa.issues = [...designIssues, ...finalQa.issues];
  return { model: preModel, qa: finalQa };
}

function shiftModelParts(node: RojoModelNode, delta: Vec3): void {
  const cf = (node.properties?.CFrame as { CFrame?: { position?: Vec3 } } | undefined)?.CFrame;
  if (cf?.position) {
    cf.position = [round4(cf.position[0] + delta[0]), round4(cf.position[1] + delta[1]), round4(cf.position[2] + delta[2])];
  }
  for (const c of node.children ?? []) shiftModelParts(c, delta);
}

function stripInternalFields(node: RojoModelNode): void {
  const rec = node as unknown as Record<string, unknown>;
  delete rec._pos;
  delete rec._mat;
  delete rec._size;
  for (const c of node.children ?? []) stripInternalFields(c);
}

const BASEPART_CLASSES = new Set(["Part", "WedgePart", "CornerWedgePart", "MeshPart", "TrussPart", "Seat", "VehicleSeat", "SpawnLocation"]);

function parseVec3Prop(v: unknown): Vec3 | undefined {
  if (Array.isArray(v) && v.length >= 3) return [Number(v[0]), Number(v[1]), Number(v[2])];
  if (isPlainObject(v) && Array.isArray(v.Vector3) && v.Vector3.length >= 3) {
    return [Number(v.Vector3[0]), Number(v.Vector3[1]), Number(v.Vector3[2])];
  }
  return undefined;
}

function parseCFrameProp(cfRaw: unknown, posRaw: unknown): { pos: Vec3; mat: Mat3 } {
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
}

export function analyzeModel3d(model: RojoModelNode): Model3dQA {
  const parts: ExtractedPart[] = [];
  const issues: Model3dIssue[] = [];

  const visit = (n: RojoModelNode, prefix: string): void => {
    const label = prefix ? `${prefix}.${n.name ?? n.className}` : n.name ?? n.className;
    if (BASEPART_CLASSES.has(n.className)) {
      const props = n.properties ?? {};
      const size = parseVec3Prop(props.Size) ?? [4, 1, 2];
      const { pos, mat } = parseCFrameProp(props.CFrame, props.Position);
      const anchored = props.Anchored !== false;
      const transparency = typeof props.Transparency === "number" ? props.Transparency : 0;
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
      if (!anchored) {
        issues.push({
          severity: "warning",
          code: "unanchored-part",
          part: label,
          message: "Anchored is false; part will fall or move under physics unless intentional",
        });
      }
      parts.push({ path: label, size, pos, mat, aabb: obbToAabb(pos, mat, size), anchored, transparency });
    }
    for (const c of n.children ?? []) visit(c, label);
  };
  visit(model, "");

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

  // Check z-fighting (coplanar AABB faces within 0.005 studs & 2D overlap > 0.01) & floating parts.
  const zCheckLimit = Math.min(parts.length, 400);
  for (let i = 0; i < zCheckLimit; i++) {
    const a = parts[i]!;
    let touchesAny = a.aabb.min[1] <= minY + 0.1;
    for (let j = 0; j < parts.length; j++) {
      if (i === j) continue;
      const b = parts[j]!;
      const overlapX = Math.min(a.aabb.max[0], b.aabb.max[0]) - Math.max(a.aabb.min[0], b.aabb.min[0]);
      const overlapY = Math.min(a.aabb.max[1], b.aabb.max[1]) - Math.max(a.aabb.min[1], b.aabb.min[1]);
      const overlapZ = Math.min(a.aabb.max[2], b.aabb.max[2]) - Math.max(a.aabb.min[2], b.aabb.min[2]);
      if (overlapX >= -0.1 && overlapY >= -0.1 && overlapZ >= -0.1) touchesAny = true;
      if (j <= i || j >= zCheckLimit) continue;
      // Coplanar check on each axis (only meaningful when faces actually lie in the same plane and overlap on the other 2 axes).
      if (overlapY > 0.05 && overlapZ > 0.05) {
        if (Math.abs(a.aabb.min[0] - b.aabb.min[0]) < 0.005 || Math.abs(a.aabb.max[0] - b.aabb.max[0]) < 0.005) {
          if (overlapX > 0.01) {
            issues.push({ severity: "warning", code: "z-fighting", part: `${a.path} <> ${b.path}`, message: "Coplanar X faces overlap (< 0.005 studs); offset one part slightly to prevent z-fighting" });
          }
        }
      }
      if (overlapX > 0.05 && overlapZ > 0.05) {
        if (Math.abs(a.aabb.min[1] - b.aabb.min[1]) < 0.005 || Math.abs(a.aabb.max[1] - b.aabb.max[1]) < 0.005) {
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
    if (parts.length > 1 && !touchesAny && a.aabb.min[1] > minY + 0.1) {
      issues.push({
        severity: "warning",
        code: "floating-part",
        part: a.path,
        message: `Part sits at minY=${a.aabb.min[1]} without touching another part (disconnected)`,
      });
    }
  }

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
