import type { Mat3, RojoModelNode, Vec3 } from "./model3d.ts";

/**
 * Character animation engine (ADR-011): procedural clip generators -> KeyframeSequence trees for R15, R6 and custom
 * rigs, plus animation QA. Rotations are degrees in the parent part's frame, composed like `CFrame.Angles(x, y, z)`
 * (X then Y then Z). R15 conventions (character faces -Z, right = +X): positive X raises an arm or thigh forward,
 * bends an elbow, tilts the head/torso back; negative X bends a knee; positive Z moves a right limb outward.
 */

export type AnimRig = "R15" | "R6" | "custom";
export type PoseEasingStyle = "Linear" | "Constant" | "Elastic" | "Cubic" | "Bounce" | "CubicV2";
export type PoseEasingDirection = "In" | "Out" | "InOut";
export type AnimPriority = "Core" | "Idle" | "Movement" | "Action" | "Action2" | "Action3" | "Action4";
export type AnimStyle = "smooth" | "snappy" | "weighty";
export type AnimLayer = "full" | "upper";
export type AnimCategory = "locomotion" | "combat" | "interaction" | "emote" | "creature" | "custom";

export const SEMANTIC_JOINTS = [
  "root",
  "chest",
  "head",
  "upperArm.L",
  "lowerArm.L",
  "hand.L",
  "upperArm.R",
  "lowerArm.R",
  "hand.R",
  "upperLeg.L",
  "lowerLeg.L",
  "foot.L",
  "upperLeg.R",
  "lowerLeg.R",
  "foot.R",
] as const;
export type SemanticJoint = (typeof SEMANTIC_JOINTS)[number];

const LOWER_BODY: ReadonlySet<string> = new Set(["root", "upperLeg.L", "lowerLeg.L", "foot.L", "upperLeg.R", "lowerLeg.R", "foot.R"]);

export interface CustomJoint {
  name: string;
  parent: string;
}

interface RigProfile {
  root: string;
  joints: Array<{ part: string; parent: string; c0?: Mat3 }>;
  map: Partial<Record<SemanticJoint, string>>;
  hipHeight: number;
}

const ID: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const R6_ROOT: Mat3 = [
  [-1, 0, 0],
  [0, 0, 1],
  [0, 1, 0],
];
const R6_RIGHT: Mat3 = [
  [0, 0, 1],
  [0, 1, 0],
  [-1, 0, 0],
];
const R6_LEFT: Mat3 = [
  [0, 0, -1],
  [0, 1, 0],
  [1, 0, 0],
];

export const RIG_PROFILES: Record<"R15" | "R6", RigProfile> = {
  R15: {
    root: "HumanoidRootPart",
    hipHeight: 2,
    joints: [
      { part: "LowerTorso", parent: "HumanoidRootPart" },
      { part: "UpperTorso", parent: "LowerTorso" },
      { part: "Head", parent: "UpperTorso" },
      { part: "LeftUpperArm", parent: "UpperTorso" },
      { part: "LeftLowerArm", parent: "LeftUpperArm" },
      { part: "LeftHand", parent: "LeftLowerArm" },
      { part: "RightUpperArm", parent: "UpperTorso" },
      { part: "RightLowerArm", parent: "RightUpperArm" },
      { part: "RightHand", parent: "RightLowerArm" },
      { part: "LeftUpperLeg", parent: "LowerTorso" },
      { part: "LeftLowerLeg", parent: "LeftUpperLeg" },
      { part: "LeftFoot", parent: "LeftLowerLeg" },
      { part: "RightUpperLeg", parent: "LowerTorso" },
      { part: "RightLowerLeg", parent: "RightUpperLeg" },
      { part: "RightFoot", parent: "RightLowerLeg" },
    ],
    map: {
      root: "LowerTorso",
      chest: "UpperTorso",
      head: "Head",
      "upperArm.L": "LeftUpperArm",
      "lowerArm.L": "LeftLowerArm",
      "hand.L": "LeftHand",
      "upperArm.R": "RightUpperArm",
      "lowerArm.R": "RightLowerArm",
      "hand.R": "RightHand",
      "upperLeg.L": "LeftUpperLeg",
      "lowerLeg.L": "LeftLowerLeg",
      "foot.L": "LeftFoot",
      "upperLeg.R": "RightUpperLeg",
      "lowerLeg.R": "RightLowerLeg",
      "foot.R": "RightFoot",
    },
  },
  R6: {
    root: "HumanoidRootPart",
    hipHeight: 0,
    // Motor6D C0/C1 rotations of the default R6 rig; Pose CFrames are conjugated by them (T = A^T * D * A).
    joints: [
      { part: "Torso", parent: "HumanoidRootPart", c0: R6_ROOT },
      { part: "Head", parent: "Torso", c0: R6_ROOT },
      { part: "Left Arm", parent: "Torso", c0: R6_LEFT },
      { part: "Right Arm", parent: "Torso", c0: R6_RIGHT },
      { part: "Left Leg", parent: "Torso", c0: R6_LEFT },
      { part: "Right Leg", parent: "Torso", c0: R6_RIGHT },
    ],
    map: {
      root: "Torso",
      chest: "Torso",
      head: "Head",
      "upperArm.L": "Left Arm",
      "upperArm.R": "Right Arm",
      "upperLeg.L": "Left Leg",
      "upperLeg.R": "Right Leg",
    },
  },
};

/** Anatomical ranges (degrees) for R15 joints, used by the joint-limit QA rule and intensity clamping. */
export const R15_JOINT_LIMITS: Record<string, { x: [number, number]; y: [number, number]; z: [number, number] }> = {
  UpperTorso: { x: [-70, 45], y: [-70, 70], z: [-40, 40] },
  Head: { x: [-60, 60], y: [-85, 85], z: [-45, 45] },
  RightUpperArm: { x: [-110, 190], y: [-110, 110], z: [-50, 185] },
  LeftUpperArm: { x: [-110, 190], y: [-110, 110], z: [-185, 50] },
  RightLowerArm: { x: [-5, 160], y: [-95, 95], z: [-20, 20] },
  LeftLowerArm: { x: [-5, 160], y: [-95, 95], z: [-20, 20] },
  RightHand: { x: [-85, 85], y: [-95, 95], z: [-50, 50] },
  LeftHand: { x: [-85, 85], y: [-95, 95], z: [-50, 50] },
  RightUpperLeg: { x: [-50, 130], y: [-65, 65], z: [-35, 75] },
  LeftUpperLeg: { x: [-50, 130], y: [-65, 65], z: [-75, 35] },
  RightLowerLeg: { x: [-155, 5], y: [-12, 12], z: [-12, 12] },
  LeftLowerLeg: { x: [-155, 5], y: [-12, 12], z: [-12, 12] },
  RightFoot: { x: [-55, 50], y: [-25, 25], z: [-35, 35] },
  LeftFoot: { x: [-55, 50], y: [-25, 25], z: [-35, 35] },
};

/** Approximate R15 leg segment lengths (hip->knee, knee->ankle), used to keep feet planted when the body crouches. */
const R15_THIGH = 1.2;
const R15_SHIN = 1.2;

export interface PoseKey {
  rot?: Vec3;
  pos?: Vec3;
  easing?: PoseEasingStyle;
  direction?: PoseEasingDirection;
}

export interface KeyframeSpec {
  t: number;
  name?: string;
  poses: Record<string, PoseKey>;
  easing?: PoseEasingStyle;
  direction?: PoseEasingDirection;
  /** Lower the root so the longer (support) leg's foot stays on the ground (R15 semantic legs). */
  ground?: boolean;
}

export interface MarkerSpec {
  t: number;
  name: string;
  value?: string;
}

export interface ClipSpec {
  name: string;
  rig?: AnimRig;
  loop?: boolean;
  priority?: AnimPriority;
  category?: AnimCategory;
  layer?: AnimLayer;
  generator?: string;
  keyframes: KeyframeSpec[];
  markers?: MarkerSpec[];
  joints?: CustomJoint[];
  jointMap?: Record<string, string>;
}

export interface AnimIssue {
  severity: "error" | "warning";
  code: string;
  target: string;
  message: string;
}

export interface AnimQA {
  clip: string;
  rig: string;
  length: number;
  keyframeCount: number;
  jointCount: number;
  markerNames: string[];
  loop: boolean;
  priority: string;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  issues: AnimIssue[];
}

// ---------------------------------------------------------------------------------------------------------------
// Math

function r4(n: number): number {
  const r = Math.round(n * 10_000) / 10_000;
  return Object.is(r, -0) ? 0 : r;
}

function mul(a: Mat3, b: Mat3): Mat3 {
  const out: number[][] = [[], [], []];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) out[i]![j] = a[i]![0] * b[0]![j]! + a[i]![1] * b[1]![j]! + a[i]![2] * b[2]![j]!;
  }
  return out as Mat3;
}

function transpose(m: Mat3): Mat3 {
  return [
    [m[0][0], m[1][0], m[2][0]],
    [m[0][1], m[1][1], m[2][1]],
    [m[0][2], m[1][2], m[2][2]],
  ];
}

function mulVec(m: Mat3, v: Vec3): Vec3 {
  return [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
}

/** Same matrix as Roblox `CFrame.Angles(rx, ry, rz)` (Rx * Ry * Rz), degrees in. */
export function anglesXYZ(deg: Vec3): Mat3 {
  const [x, y, z] = deg.map((d) => (d * Math.PI) / 180) as Vec3;
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  return [
    [cy * cz, -cy * sz, sy],
    [sx * sy * cz + cx * sz, -sx * sy * sz + cx * cz, -sx * cy],
    [-cx * sy * cz + sx * sz, cx * sy * sz + sx * cz, cx * cy],
  ];
}

/** Inverse of `anglesXYZ` (like `CFrame:ToEulerAnglesXYZ`), degrees out. */
export function toAnglesXYZ(m: Mat3): Vec3 {
  const y = Math.asin(Math.max(-1, Math.min(1, m[0][2])));
  let x: number;
  let z: number;
  if (Math.abs(m[0][2]) < 0.99999) {
    x = Math.atan2(-m[1][2], m[2][2]);
    z = Math.atan2(-m[0][1], m[0][0]);
  } else {
    x = Math.atan2(m[2][1], m[1][1]);
    z = 0;
  }
  return [(x * 180) / Math.PI, (y * 180) / Math.PI, (z * 180) / Math.PI];
}

function cframe(pos: Vec3, m: Mat3): { CFrame: { position: Vec3; orientation: Mat3 } } {
  return {
    CFrame: {
      position: pos.map(r4) as Vec3,
      orientation: m.map((row) => row.map(r4)) as Mat3,
    },
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

// ---------------------------------------------------------------------------------------------------------------
// Rig resolution

interface ResolvedRig {
  type: AnimRig;
  root: string;
  parentOf: Map<string, string>;
  c0: Map<string, Mat3>;
  map: Record<string, string>;
  hipHeight: number;
}

function resolveRig(spec: { rig?: AnimRig; joints?: CustomJoint[]; jointMap?: Record<string, string> }): ResolvedRig {
  const type: AnimRig = spec.rig ?? (spec.joints?.length ? "custom" : "R15");
  if (type === "custom") {
    const joints = spec.joints ?? [];
    if (joints.length === 0) throw new Error("rig=custom needs joints: [{ name, parent }] (parent of the first joint is usually HumanoidRootPart)");
    const parentOf = new Map<string, string>();
    for (const j of joints) {
      if (!j.name || !j.parent) throw new Error("each custom joint needs name and parent");
      parentOf.set(j.name, j.parent);
    }
    const names = new Set(joints.map((j) => j.name));
    const roots = new Set(joints.filter((j) => !names.has(j.parent)).map((j) => j.parent));
    if (roots.size !== 1) throw new Error(`custom rig must have exactly one root part (found ${[...roots].join(", ") || "none"})`);
    for (const j of joints) {
      const seen = new Set<string>();
      let cur: string | undefined = j.name;
      while (cur && names.has(cur)) {
        if (seen.has(cur)) throw new Error(`custom rig has a cycle at ${cur}`);
        seen.add(cur);
        cur = parentOf.get(cur);
      }
    }
    const map: Record<string, string> = {};
    for (const [k, v] of Object.entries(spec.jointMap ?? {})) if (names.has(v)) map[k] = v;
    return { type, root: [...roots][0]!, parentOf, c0: new Map(), map, hipHeight: 0 };
  }
  const prof = RIG_PROFILES[type];
  const parentOf = new Map(prof.joints.map((j) => [j.part, j.parent] as const));
  const c0 = new Map<string, Mat3>();
  for (const j of prof.joints) if (j.c0) c0.set(j.part, j.c0);
  return { type, root: prof.root, parentOf, c0, map: { ...(prof.map as Record<string, string>) }, hipHeight: prof.hipHeight };
}

// ---------------------------------------------------------------------------------------------------------------
// Clip compiler

const DEFAULT_EASING: PoseEasingStyle = "CubicV2";
const DEFAULT_DIRECTION: PoseEasingDirection = "InOut";

interface PartKey {
  rot: Vec3;
  pos: Vec3;
  easing: PoseEasingStyle;
  direction: PoseEasingDirection;
}

function legExtent(upperX: number, lowerX: number): number {
  const a = (upperX * Math.PI) / 180;
  const b = ((upperX + lowerX) * Math.PI) / 180;
  return R15_THIGH * Math.cos(a) + R15_SHIN * Math.cos(b);
}

/** Root drop (studs, <= 0) that keeps the support foot planted for the given semantic leg rotations. */
export function groundedRootOffset(poses: Record<string, PoseKey>): number {
  const ext = (side: "L" | "R"): number => legExtent(poses[`upperLeg.${side}`]?.rot?.[0] ?? 0, poses[`lowerLeg.${side}`]?.rot?.[0] ?? 0);
  const support = Math.max(ext("L"), ext("R"));
  return r4(Math.min(0, support - (R15_THIGH + R15_SHIN)));
}

export interface CompiledClip {
  model: RojoModelNode;
  qa: AnimQA;
}

export function compileClip(spec: ClipSpec): CompiledClip {
  if (!spec.name?.trim()) throw new Error("clip needs a name");
  if (!Array.isArray(spec.keyframes) || spec.keyframes.length === 0) throw new Error(`clip ${spec.name} needs keyframes`);
  const rig = resolveRig(spec);
  const layer = spec.layer ?? "full";
  const easingDefault = (kf: KeyframeSpec, pk: PoseKey): { easing: PoseEasingStyle; direction: PoseEasingDirection } => ({
    easing: pk.easing ?? kf.easing ?? DEFAULT_EASING,
    direction: pk.direction ?? kf.direction ?? DEFAULT_DIRECTION,
  });

  // Insert keyframes at marker times so KeyframeMarkers fire exactly there.
  const kfs = [...spec.keyframes].map((k) => ({ ...k, poses: { ...k.poses } })).sort((a, b) => a.t - b.t);
  const markers = [...(spec.markers ?? [])].sort((a, b) => a.t - b.t);
  const length = Math.max(...kfs.map((k) => k.t), 0);
  for (const m of markers) {
    if (m.t < 0 || m.t > length + 1e-6) continue;
    if (!kfs.some((k) => Math.abs(k.t - m.t) < 1e-4)) kfs.push({ t: m.t, poses: {} });
  }
  kfs.sort((a, b) => a.t - b.t);

  // Apply automatic grounding before resolving to parts (it reads semantic legs).
  for (const k of kfs) {
    if (!k.ground || rig.type === "custom") continue;
    const drop = groundedRootOffset(k.poses);
    const root = k.poses.root ?? {};
    const pos = root.pos ?? [0, 0, 0];
    k.poses.root = { ...root, pos: [pos[0], r4(pos[1] + drop), pos[2]] };
  }

  // Resolve semantic keys to rig parts; merge keys that map to the same part (R6 root + chest).
  const unknown = new Set<string>();
  const perKf: Array<Map<string, { rot?: Vec3; pos?: Vec3; easing: PoseEasingStyle; direction: PoseEasingDirection }>> = kfs.map((k) => {
    const out = new Map<string, { rot?: Vec3; pos?: Vec3; easing: PoseEasingStyle; direction: PoseEasingDirection }>();
    const keys = Object.keys(k.poses).sort((a, b) => (a === "root" ? -1 : b === "root" ? 1 : 0));
    for (const key of keys) {
      if (layer === "upper" && LOWER_BODY.has(key)) continue;
      const pk = k.poses[key]!;
      const part = rig.map[key] ?? (rig.parentOf.has(key) ? key : undefined);
      if (!part) {
        if (!(SEMANTIC_JOINTS as readonly string[]).includes(key)) unknown.add(key);
        continue;
      }
      if (layer === "upper" && rig.type === "R6" && part === "Torso" && key === "root") continue;
      const prev = out.get(part);
      const ez = easingDefault(k, pk);
      if (prev) {
        const rot = prev.rot && pk.rot ? toAnglesXYZ(mul(anglesXYZ(prev.rot), anglesXYZ(pk.rot))) : (pk.rot ?? prev.rot);
        const pos = prev.pos && pk.pos ? lerpVec(prev.pos, pk.pos, 0.5) : (pk.pos ?? prev.pos);
        out.set(part, { ...(rot ? { rot } : {}), ...(pos ? { pos } : {}), easing: prev.easing, direction: prev.direction });
      } else {
        out.set(part, { ...(pk.rot ? { rot: pk.rot } : {}), ...(pk.pos ? { pos: pk.pos } : {}), ...ez });
      }
    }
    return out;
  });

  // Fill each animated part at every keyframe by time interpolation, so added keys never change the motion.
  const animated = new Set<string>();
  for (const m of perKf) for (const p of m.keys()) animated.add(p);
  const filled: Array<Map<string, PartKey>> = kfs.map(() => new Map());
  for (const part of animated) {
    const keyed = perKf.map((m, i) => ({ i, v: m.get(part) })).filter((x) => x.v !== undefined) as Array<{ i: number; v: { rot?: Vec3; pos?: Vec3; easing: PoseEasingStyle; direction: PoseEasingDirection } }>;
    for (let i = 0; i < kfs.length; i++) {
      const own = perKf[i]!.get(part);
      const before = [...keyed].reverse().find((x) => x.i < i);
      const after = keyed.find((x) => x.i > i);
      const interp = (sel: "rot" | "pos"): Vec3 => {
        if (own?.[sel]) return own[sel]!;
        const b = [...keyed].reverse().find((x) => x.i < i && x.v[sel]);
        const a = keyed.find((x) => x.i > i && x.v[sel]);
        if (b && a) {
          const tb = kfs[b.i]!.t;
          const ta = kfs[a.i]!.t;
          return lerpVec(b.v[sel]!, a.v[sel]!, ta === tb ? 0 : (kfs[i]!.t - tb) / (ta - tb));
        }
        return (b ?? a)?.v[sel] ?? [0, 0, 0];
      };
      const src = own ?? before?.v ?? after?.v;
      filled[i]!.set(part, { rot: interp("rot"), pos: interp("pos"), easing: src?.easing ?? DEFAULT_EASING, direction: src?.direction ?? DEFAULT_DIRECTION });
    }
  }

  // Containers: every ancestor of an animated part needs a Pose node (Weight 0 when not animated).
  const needed = new Set<string>();
  for (const p of animated) {
    let cur: string | undefined = p;
    while (cur && cur !== rig.root) {
      needed.add(cur);
      cur = rig.parentOf.get(cur);
    }
  }
  const childrenOf = (parent: string): string[] => [...needed].filter((p) => rig.parentOf.get(p) === parent).sort(partOrder(rig));

  // Keyframes get unique names: RGblox's native sync identifies instances by path, so siblings that all share the
  // default name "Keyframe" would be ambiguous and never reach Studio. (Roblox fires the legacy KeyframeReached
  // event for non-default names; RGblox and AnimGraph use KeyframeMarkers instead.)
  const keyNames = uniqueKeyframeNames(kfs.map((k) => k.name));
  const keyframeNodes: RojoModelNode[] = kfs.map((k, i) => {
    const buildPose = (part: string): RojoModelNode => {
      const key = filled[i]!.get(part);
      const a = rig.c0.get(part) ?? ID;
      const d = anglesXYZ(key?.rot ?? [0, 0, 0]);
      const m = rig.c0.has(part) ? mul(mul(transpose(a), d), a) : d;
      const pos = rig.c0.has(part) ? mulVec(transpose(a), key?.pos ?? [0, 0, 0]) : (key?.pos ?? [0, 0, 0]);
      const kids = childrenOf(part).map(buildPose);
      return {
        name: part,
        className: "Pose",
        properties: {
          CFrame: cframe(pos, m),
          EasingStyle: key?.easing ?? "Linear",
          EasingDirection: key?.direction ?? "In",
          Weight: key ? 1 : 0,
        },
        ...(kids.length ? { children: kids } : {}),
      };
    };
    const rootPose: RojoModelNode = {
      name: rig.root,
      className: "Pose",
      properties: { CFrame: cframe([0, 0, 0], ID), EasingStyle: "Linear", EasingDirection: "In", Weight: 0 },
      children: childrenOf(rig.root).map(buildPose),
    };
    // One marker per name per keyframe: same-named siblings are ambiguous paths for native sync.
    const kfMarkers = markers.filter((m, j) => Math.abs(m.t - k.t) < 1e-4 && markers.findIndex((o) => o.name === m.name && Math.abs(o.t - k.t) < 1e-4) === j);
    return {
      name: keyNames[i]!,
      className: "Keyframe",
      properties: { Time: r4(k.t) },
      children: [
        rootPose,
        ...kfMarkers.map((m) => ({ name: m.name, className: "KeyframeMarker", properties: { Value: m.value ?? "" } })),
      ],
    };
  });

  const priority = spec.priority ?? "Action";
  const model: RojoModelNode = {
    name: spec.name,
    className: "KeyframeSequence",
    properties: {
      Loop: spec.loop === true,
      Priority: priority,
      ...(rig.type === "R15" ? { AuthoredHipHeight: rig.hipHeight } : {}),
    },
    attributes: {
      RGbloxRig: rig.type,
      RGbloxCategory: spec.category ?? "custom",
      RGbloxLayer: layer,
      ...(spec.generator ? { RGbloxGenerator: spec.generator } : {}),
    },
    children: keyframeNodes,
  };
  const qa = analyzeAnimation(model, { rig, outOfRangeMarkers: markers.filter((m) => m.t < 0 || m.t > length + 1e-6), unknownJoints: [...unknown] });
  return { model, qa };
}

/** `Key01`, `Key02`... (or the given names), made unique among siblings. */
export function uniqueKeyframeNames(given: Array<string | undefined>): string[] {
  const width = Math.max(2, String(given.length).length);
  const used = new Set<string>();
  return given.map((g, i) => {
    const base = g && g !== "Keyframe" ? g : `Key${String(i + 1).padStart(width, "0")}`;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
    used.add(name);
    return name;
  });
}

function partOrder(rig: ResolvedRig): (a: string, b: string) => number {
  const order = rig.type === "custom" ? [...rig.parentOf.keys()] : RIG_PROFILES[rig.type].joints.map((j) => j.part);
  return (a, b) => order.indexOf(a) - order.indexOf(b);
}

// ---------------------------------------------------------------------------------------------------------------
// Animation QA

interface ParsedKey {
  t: number;
  parts: Map<string, { rot: Vec3; m: Mat3; pos: Vec3; easing: string; weight: number }>;
  markers: string[];
}

function parseSequence(ks: RojoModelNode, rig: ResolvedRig | undefined): ParsedKey[] {
  const out: ParsedKey[] = [];
  for (const kf of ks.children ?? []) {
    if (kf.className !== "Keyframe") continue;
    const t = Number(kf.properties?.Time ?? 0);
    const parts = new Map<string, { rot: Vec3; m: Mat3; pos: Vec3; easing: string; weight: number }>();
    const markers: string[] = [];
    const visit = (n: RojoModelNode): void => {
      if (n.className === "KeyframeMarker") {
        markers.push(n.name ?? "");
        return;
      }
      if (n.className !== "Pose") return;
      const cf = (n.properties?.CFrame as { CFrame?: { position?: Vec3; orientation?: Mat3 } } | undefined)?.CFrame;
      let m = cf?.orientation ?? ID;
      let pos = cf?.position ?? [0, 0, 0];
      const a = rig?.c0.get(n.name ?? "");
      if (a) {
        m = mul(mul(a, m), transpose(a));
        pos = mulVec(a, pos);
      }
      const easing = String(n.properties?.EasingStyle ?? "Linear");
      parts.set(n.name ?? "", { rot: toAnglesXYZ(m), m, pos, easing: typeof n.properties?.EasingStyle === "object" ? "Enum" : easing, weight: Number(n.properties?.Weight ?? 1) });
      for (const c of n.children ?? []) visit(c);
    };
    for (const c of kf.children ?? []) visit(c);
    out.push({ t, parts, markers });
  }
  return out.sort((a, b) => a.t - b.t);
}

function inferRig(ks: RojoModelNode): ResolvedRig | undefined {
  const tag = ks.attributes?.RGbloxRig;
  const names = new Set<string>();
  const walk = (n: RojoModelNode): void => {
    if (n.className === "Pose" && n.name) names.add(n.name);
    for (const c of n.children ?? []) walk(c);
  };
  walk(ks);
  if (tag === "R15" || names.has("UpperTorso")) return resolveRig({ rig: "R15" });
  if (tag === "R6" || names.has("Torso")) return resolveRig({ rig: "R6" });
  return undefined;
}

const COMBAT_NAME = /punch|slash|slap|attack|hit|strike|kick|throw|swing|stab|combo|smash/i;
const ACTION_PRIORITIES = new Set(["Action", "Action2", "Action3", "Action4"]);

/**
 * Angle (degrees) of the rotation between two orientations: the arc an animation turns through between two keys,
 * since poses interpolate along the shortest rotation. Euler differences would read a quarter turn past 180 degrees
 * as a half turn. Uses ||A - B|| = 2*sqrt(2)*sin(angle/2), which stays accurate near zero.
 */
function rotationAngle(a: Mat3, b: Mat3): number {
  let sum = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) sum += (a[i]![j]! - b[i]![j]!) ** 2;
  return (2 * Math.asin(Math.min(1, Math.sqrt(sum) / (2 * Math.SQRT2))) * 180) / Math.PI;
}

export function analyzeAnimation(
  ks: RojoModelNode,
  ctx: { rig?: ResolvedRig; outOfRangeMarkers?: MarkerSpec[]; unknownJoints?: string[] } = {},
): AnimQA {
  const issues: AnimIssue[] = [];
  const name = ks.name ?? "KeyframeSequence";
  const rig = ctx.rig ?? inferRig(ks);
  const keys = parseSequence(ks, rig);
  const loop = ks.properties?.Loop === true;
  const priority = String(ks.properties?.Priority ?? "Core");
  const category = String(ks.attributes?.RGbloxCategory ?? (COMBAT_NAME.test(name) ? "combat" : "custom"));
  const length = keys.length ? keys[keys.length - 1]!.t : 0;
  const allMarkers = keys.flatMap((k) => k.markers);
  const animatedParts = new Set<string>();
  for (const k of keys) for (const [p, v] of k.parts) if (v.weight > 0) animatedParts.add(p);

  const add = (severity: AnimIssue["severity"], code: string, target: string, message: string): void => {
    issues.push({ severity, code, target, message });
  };

  if (keys.length < 2) add("error", "too-few-keyframes", name, `Clip has ${keys.length} keyframe(s); at least 2 are needed for motion.`);
  if (keys.length >= 1 && length <= 0) add("error", "zero-length", name, "Last keyframe is at time 0; the clip has no duration.");

  for (const m of ctx.outOfRangeMarkers ?? []) add("error", "marker-out-of-range", m.name, `Marker at ${m.t}s is outside the clip (0..${r4(length)}s) and was dropped.`);
  for (const j of ctx.unknownJoints ?? []) add("error", "unknown-joint", j, `Joint "${j}" is not a semantic joint or a part of the ${rig?.type ?? "custom"} rig.`);
  if (rig && rig.type !== "custom") {
    const valid = new Set([rig.root, ...rig.parentOf.keys()]);
    for (const k of keys) for (const p of k.parts.keys()) if (!valid.has(p)) add("error", "unknown-joint", p, `Pose "${p}" does not match a ${rig.type} part, so it never plays.`);
  }

  if (loop && keys.length >= 2) {
    const first = keys[0]!;
    const last = keys[keys.length - 1]!;
    for (const p of animatedParts) {
      const a = first.parts.get(p);
      const b = last.parts.get(p);
      if (!a || !b) continue;
      const isRoot = rig ? rig.parentOf.get(p) === rig.root : false;
      const posGap = Math.max(...a.pos.map((v, i) => Math.abs(v - b.pos[i]!)));
      if (isRoot && posGap > 0.05) add("error", "root-drift", p, `Looping clip ends ${r4(posGap)} studs away from where it starts; the character will pop each loop.`);
      const gap = rotationAngle(a.m, b.m);
      if (gap > 2) add("warning", "loop-pop", p, `Looping clip: first and last pose differ by ${r4(gap)} deg.`);
    }
  }

  if (rig?.type === "R15") {
    const reported = new Set<string>();
    for (const k of keys) {
      for (const [p, v] of k.parts) {
        const lim = R15_JOINT_LIMITS[p];
        if (!lim || v.weight === 0 || reported.has(p)) continue;
        const axes: Array<["x" | "y" | "z", number]> = [
          ["x", v.rot[0]],
          ["y", v.rot[1]],
          ["z", v.rot[2]],
        ];
        for (const [ax, val] of axes) {
          const [lo, hi] = lim[ax];
          // Angles read back in -180..180; ranges such as an arm's -110..190 also hold their 360-degree twins.
          if (![val, val - 360, val + 360].some((v) => v >= lo - 0.5 && v <= hi + 0.5)) {
            add("warning", "joint-limit", p, `${p} ${ax.toUpperCase()} = ${r4(val)} deg at ${r4(k.t)}s is outside the anatomical range ${lo}..${hi}.`);
            reported.add(p);
            break;
          }
        }
      }
    }
  }

  const snapReported = new Set<string>();
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!;
    const b = keys[i]!;
    const dt = b.t - a.t;
    if (dt <= 0) continue;
    for (const [p, v] of b.parts) {
      const prev = a.parts.get(p);
      if (!prev || prev.easing === "Constant" || snapReported.has(p)) continue;
      const speed = rotationAngle(prev.m, v.m) / dt;
      if (speed > 2400) {
        add("warning", "pose-snap", p, `${p} turns ${r4(speed)} deg/s between ${r4(a.t)}s and ${r4(b.t)}s; add an in-between key or more time.`);
        snapReported.add(p);
      }
    }
  }

  const easings = new Set<string>();
  for (const k of keys) for (const v of k.parts.values()) if (v.weight > 0) easings.add(v.easing);
  if (!loop && keys.length >= 3 && easings.size === 1 && easings.has("Linear")) {
    add("warning", "linear-only", name, "Every pose uses Linear easing; actions read as robotic. Use CubicV2 In into strikes and Out after them.");
  }

  // Look rules (ADR-041). A clip whose joints barely turn reads as a still frame; a full-body action that moves one or
  // two joints reads as a puppet, because a body balances every swing with the torso and the opposite limbs.
  const swing = new Map<string, number>();
  if (keys.length >= 2) {
    const base = keys[0]!;
    for (const k of keys) {
      for (const [p, v] of k.parts) {
        const b = base.parts.get(p);
        if (!b || v.weight === 0) continue;
        const moved = Math.max(rotationAngle(b.m, v.m), Math.max(...v.pos.map((x, i) => Math.abs(x - b.pos[i]!))) * 60);
        swing.set(p, Math.max(swing.get(p) ?? 0, moved));
      }
    }
    const most = Math.max(0, ...swing.values());
    if (length > 0 && most < 2) add("warning", "barely-moves", name, `No joint turns more than ${r4(most)} deg; the clip reads as a still pose. Even an idle needs 3-6 deg of breathing in the chest and head.`);
  }
  const fullBody = rig?.type === "R15" && !/idle|sit|pose|emote|wave|point|look|breath/i.test(name) && (category === "combat" || /walk|run|sprint|jump|attack|slash|punch|kick|swing|strike|throw|dash/i.test(name));
  // A joint takes part when it moves or is held away from rest (a guard holds its pose and only trembles).
  const held = (p: string): number => Math.max(0, ...keys.map((k) => { const v = k.parts.get(p); return v && v.weight > 0 ? Math.max(...v.rot.map(Math.abs)) : 0; }));
  const moving = [...swing.entries()].filter(([p, d]) => d >= 3 || held(p) >= 3).length;
  if (fullBody && swing.size > 0 && moving > 0 && moving < 3) {
    add("warning", "single-limb-motion", name, `Only ${moving} joint(s) move in a full-body ${category} clip; let the torso counter-rotate and the other limbs follow through.`);
  }

  const isCombat = category === "combat" || COMBAT_NAME.test(name);
  const isAttack = isCombat && !loop && !/react|block|knock|stagger|flinch|dodge|guard/i.test(name);
  if (isAttack) {
    if (allMarkers.length === 0) add("warning", "missing-hit-marker", name, "Combat clip has no KeyframeMarker (e.g. Hit); gameplay cannot time damage or VFX to the strike.");
    const hitIdx = keys.findIndex((k) => k.markers.some((m) => /^(hit|release|grab|slam)/i.test(m)));
    if (hitIdx > 0) {
      const start = keys[0]!;
      const hit = keys[hitIdx]!;
      let best: { part: string; axis: number; delta: number } | undefined;
      for (const [p, v] of hit.parts) {
        const s = start.parts.get(p);
        if (!s) continue;
        for (let ax = 0; ax < 3; ax++) {
          const d = v.rot[ax]! - s.rot[ax]!;
          if (!best || Math.abs(d) > Math.abs(best.delta)) best = { part: p, axis: ax, delta: d };
        }
      }
      const rootDip = keys.slice(1, hitIdx).some((k) => [...k.parts.values()].some((v) => v.pos[1] < -0.05));
      const counter =
        best &&
        keys.slice(1, hitIdx).some((k) => {
          const v = k.parts.get(best!.part);
          const s = start.parts.get(best!.part);
          return v && s && (v.rot[best!.axis]! - s.rot[best!.axis]!) * best!.delta < 0;
        });
      const chestCoil = keys.slice(1, hitIdx).some((k) => {
        for (const [p, v] of k.parts) {
          const s = start.parts.get(p);
          const h = hit.parts.get(p);
          if (s && h && Math.abs(v.rot[1] - s.rot[1]) > 5 && (v.rot[1] - s.rot[1]) * (h.rot[1] - s.rot[1]) < 0) return true;
        }
        return false;
      });
      if (best && Math.abs(best.delta) > 30 && !counter && !rootDip && !chestCoil) {
        add("warning", "missing-anticipation", best.part, `No wind-up before the strike on ${best.part}; add a key that moves the opposite way first.`);
      }
    }
  }

  const locomotion = category === "locomotion" || /walk|run|idle|jump|fall|climb|swim/i.test(name);
  if (locomotion && ACTION_PRIORITIES.has(priority)) add("warning", "priority-mismatch", name, `Locomotion clip uses ${priority}; it will override attacks. Use Core, Idle or Movement.`);
  if (isCombat && !locomotion && !ACTION_PRIORITIES.has(priority)) add("warning", "priority-mismatch", name, `Combat clip uses ${priority}; walk/run will override it. Use Action or higher.`);

  if (keys.length > 240 || (length > 0 && keys.length / length > 30)) {
    add("warning", "keyframe-bloat", name, `${keys.length} keyframes over ${r4(length)}s; RGblox interpolates between keys, so 8-30 keys/s is enough.`);
  }

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;
  const score = Math.max(0, 100 - errors * 20 - warnings * 11); // one warning grades B (ADR-041)
  return {
    clip: name,
    rig: rig?.type ?? "custom",
    length: r4(length),
    keyframeCount: keys.length,
    jointCount: animatedParts.size,
    markerNames: [...new Set(allMarkers)],
    loop,
    priority,
    score,
    grade: score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F",
    issues,
  };
}

/** QA every KeyframeSequence under a node (a clip or a pack Folder). */
export function analyzeAnimationTree(node: RojoModelNode): AnimQA[] {
  if (node.className === "KeyframeSequence") return [analyzeAnimation(node)];
  return (node.children ?? []).flatMap((c) => analyzeAnimationTree(c));
}
