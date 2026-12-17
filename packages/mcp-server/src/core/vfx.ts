import { parseColor, type Mat3, type RojoModelNode, type Vec3 } from "./model3d.ts";
import { scopeRojoRefs } from "./refs.ts";
import { colorSeq, numSeq, type Rgb } from "./seq.ts";
import type { GenMeshName } from "./vfx-meshes.ts";
import type { GeneratedTexture, GenTextureName } from "./vfx-textures.ts";

/**
 * Niagara-style VFX engine (ADR-011). A system is emitters (particles, beam, trail, shell, mesh) with spawn/shape/init/
 * update/render settings, lights, a timeline and scalability tiers. It compiles to an invisible, non-colliding root
 * Part whose `RGbloxVfx` attribute carries the timeline as JSON for the static `VfxPlayer` runtime.
 */

export type ColorInput = string | number[];
export type Curve = number | Array<[number, number, number?]>;
export type Gradient = ColorInput | Array<[number, ColorInput]>;
export type Quality = "low" | "medium" | "high";

export const VFX_TEXTURES: Record<string, string> = {
  spark: "rbxasset://textures/particles/sparkles_main.dds",
  fire: "rbxasset://textures/particles/fire_main.dds",
  ember: "rbxasset://textures/particles/fire_sparks_main.dds",
  smoke: "rbxasset://textures/particles/smoke_main.dds",
  flash: "rbxasset://textures/particles/explosion01_core_main.dds",
  "smoke-dense": "rbxasset://textures/particles/explosion01_smoke_main.dds",
  shockwave: "rbxasset://textures/particles/explosion01_shockwave_main.dds",
  implosion: "rbxasset://textures/particles/explosion01_implosion_main.dds",
  glow: "rbxasset://textures/particles/forcefield_glow_main.dds",
  vortex: "rbxasset://textures/particles/forcefield_vortex_main.dds",
};

export interface FlipbookSpec {
  layout: "Grid2x2" | "Grid4x4" | "Grid8x8";
  mode?: "Loop" | "OneShot" | "PingPong" | "Random";
  /** Frames per second, at most 30 (creator docs). */
  fps?: [number, number];
  startRandom?: boolean;
  /** FlipbookBlendFrames: crossfade between frames instead of swapping them. */
  blend?: boolean;
}

export interface EmitterSpec {
  name: string;
  type?: "particles" | "beam" | "trail" | "shell" | "mesh";
  // spawn
  rate?: number;
  burst?: number;
  enabled?: boolean;
  // shape
  shape?: "point" | "box" | "sphere" | "cylinder" | "disc";
  shapeStyle?: "Volume" | "Surface";
  shapeInOut?: "Outward" | "Inward" | "InAndOut";
  shapePartial?: number;
  direction?: "Top" | "Bottom" | "Front" | "Back" | "Left" | "Right";
  offset?: Vec3;
  // init
  lifetime?: [number, number];
  speed?: [number, number];
  spread?: [number, number];
  size?: Curve;
  transparency?: Curve;
  color?: Gradient;
  rotation?: [number, number];
  rotSpeed?: [number, number];
  // update
  acceleration?: Vec3;
  drag?: number;
  squash?: Curve;
  lockedToPart?: boolean;
  velocityInheritance?: number;
  timeScale?: number;
  windAffectsDrag?: boolean;
  // render
  texture?: string;
  /** RGblox-generated flipbook sheet to use once uploaded and recorded (vfx_build mode=textures); until then `texture`. */
  generated?: GenTextureName;
  lightEmission?: number;
  lightInfluence?: number;
  brightness?: number;
  zOffset?: number;
  orientation?: "FacingCamera" | "FacingCameraWorldUp" | "VelocityParallel" | "VelocityPerpendicular";
  flipbook?: FlipbookSpec;
  // beam / trail
  from?: Vec3;
  to?: Vec3;
  bend?: "forward" | "up";
  width?: [number, number];
  curve?: [number, number];
  segments?: number;
  textureSpeed?: number;
  textureLength?: number;
  textureMode?: "Stretch" | "Wrap" | "Static";
  faceCamera?: boolean;
  trailLifetime?: number;
  minLength?: number;
  widthScale?: Curve;
  /** Beam end, or a point particle emitter, that the player moves to `options.to` (lightning, lasers, their impact). */
  followTarget?: boolean;
  // shell
  shellShape?: "Ball" | "Cylinder" | "Block";
  material?: "ForceField" | "Neon" | "Glass" | "SmoothPlastic";
  shellSize?: Vec3;
  // mesh (ADR-032)
  /** RGblox-generated mesh (vfx_build mode=textures writes its OBJ); built only once its uploaded id is recorded. */
  mesh?: GenMeshName;
  /** Mesh size in studs (SpecialMesh.Scale; the generated meshes are 1 stud across). */
  meshSize?: Vec3;
  /** Mesh tilt in degrees about X, Y and Z (CFrame.Angles order). */
  angles?: Vec3;
}

export interface VfxLightSpec {
  name: string;
  type?: "point" | "spot";
  color?: ColorInput;
  brightness?: number;
  range?: number;
  enabled?: boolean;
  offset?: Vec3;
  shadows?: boolean;
  angle?: number;
}

export type TimelineType = "burst" | "enable" | "disable" | "tween" | "flash" | "shake" | "highlight" | "sound" | "jitter" | "flicker" | "spin";

export interface TimelineEvent {
  t: number;
  type: TimelineType;
  target?: string;
  count?: number;
  prop?: string;
  to?: number;
  duration?: number;
  easing?: "Linear" | "Quad" | "Cubic" | "Quart" | "Quint" | "Sine" | "Exponential" | "Back" | "Elastic" | "Bounce" | "Circular";
  direction?: "In" | "Out" | "InOut";
  magnitude?: number;
  frequency?: number;
  brightness?: number;
  color?: ColorInput;
  soundId?: string;
  /** SfxPlayer cue to play (ADR-014); preferred over soundId. */
  cue?: string;
  volume?: number;
  /** jitter: curve offset in studs; flicker: brightness fraction; spin: degrees per second about the mesh's up axis. */
  amount?: number;
  every?: number;
  minQuality?: Quality;
}

export interface VfxPalette {
  primary?: ColorInput;
  secondary?: ColorInput;
  accent?: ColorInput;
}

export interface VfxSystemSpec {
  name?: string;
  preset?: VfxPresetName;
  variant?: string;
  palette?: VfxPalette;
  scale?: number;
  intensity?: number;
  duration?: number;
  loop?: boolean;
  follow?: boolean;
  size?: Vec3;
  orient?: Vec3;
  cullDistance?: number;
  emitters?: EmitterSpec[];
  lights?: VfxLightSpec[];
  timeline?: TimelineEvent[];
  scalability?: Partial<Record<Quality, number>>;
  textures?: Record<string, string>;
  /** Recorded generated sheets (vfx-textures.json); emitters that name one use its id and flipbook settings. */
  generated?: Partial<Record<GenTextureName, GeneratedTexture>>;
  /** Recorded generated meshes (vfx-meshes.json): mesh name to uploaded mesh id. */
  meshes?: Partial<Record<GenMeshName, string>>;
  /** Preview only: keep mesh emitters whose mesh is not recorded yet (without a MeshId) so the preview can draw them. */
  previewMeshes?: boolean;
}

export type VfxPresetName =
  | "hit-spark"
  | "blade-hit"
  | "slap-impact"
  | "slash-arc"
  | "cross-slash"
  | "impact-shockwave"
  | "ground-eruption"
  | "star-burst"
  | "explosion"
  | "ultimate-impact"
  | "muzzle-flash"
  | "magic-aura"
  | "heal-pulse"
  | "portal"
  | "fireball"
  | "lightning-strike"
  | "ice-shatter"
  | "poison-cloud"
  | "energy-beam"
  | "teleport"
  | "shield-bubble"
  | "campfire"
  | "rain"
  | "snow"
  | "fireflies"
  | "storm"
  | "cash-burst"
  | "level-up"
  | "confetti"
  | "mutation-aura"
  | "power-aura"
  | "aether-transform"
  | "swirl"
  | "lightning-tornado"
  | "crescent-wave"
  | "drill-thrust"
  | "lightning-dash"
  | "streak-slash"
  | "ground-vortex"
  | "dash-trail"
  | "aether-dash"
  | "footstep-dust"
  | "weapon-trail"
  | "charge-up"
  | "water-splash"
  | "stun-stars"
  | "burn"
  | "electric-shock"
  | "poof"
  | "loot-beam"
  | "fireworks"
  | "meteor-strike"
  | "black-hole"
  | "sword-storm"
  | "fire-breath"
  | "earth-spikes"
  | "shield-break"
  | "revive"
  | "wind-slash"
  | "razor-crescent"
  | "heavy-cleave"
  | "twin-cross"
  | "vertical-splitter"
  | "rising-uppercut"
  | "spiral-slash"
  | "multi-crescent"
  | "prism-slash"
  | "helix-thrust"
  | "piercing-wave"
  | "tri-ribbon"
  | "rift-slash"
  | "flame-slash"
  | "frost-slash"
  | "thunder-slash"
  | "gale-shear"
  | "void-slash"
  | "holy-slash"
  | "venom-lash"
  | "cosmic-slash"
  | "slime-splat"
  | "pickup-sparkle"
  | "smoke-trail"
  | "bubbles"
  | "sparkle"
  | "dust-motes"
  | "ember-float"
  | "falling-leaves";

export interface VfxIssue {
  severity: "error" | "warning";
  code: string;
  target: string;
  message: string;
}

export interface VfxQA {
  system: string;
  loop: boolean;
  duration: number;
  emitterCount: number;
  lightCount: number;
  /** Most particles alive at once at full quality, from the timeline (bursts overlap within their lifetimes). */
  estimatedPeakParticles: number;
  /** The same peak per VfxPlayer quality tier (scaled bursts and rates, minQuality events skipped). */
  peakByQuality: Record<Quality, number>;
  timelineEvents: number;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  issues: VfxIssue[];
}

export interface CompiledVfx {
  name: string;
  preset?: VfxPresetName;
  variant?: string;
  model: RojoModelNode;
  qa: VfxQA;
}

// ---------------------------------------------------------------------------------------------------------------
// Presets

interface PresetDef {
  family: "combat" | "magic" | "scifi" | "environment" | "reward" | "movement";
  description: string;
  palette: Required<VfxPalette>;
  loop: boolean;
  duration: number;
  /** One-shot that stays attached to its target (trails, columns on a character). */
  follow?: boolean;
  size?: Vec3;
  orient?: Vec3;
  cullDistance?: number;
  scalability?: Partial<Record<Quality, number>>;
  emitters: EmitterSpec[];
  lights?: VfxLightSpec[];
  timeline?: TimelineEvent[];
  /** Named looks of this preset (`variant`), such as `ink`. mutation-aura has its own, AURA_VARIANTS. */
  variants?: Record<string, PresetVariant>;
}

/** A preset variant: a palette, emitter overrides merged by name (new names are added) and extra timeline events. */
export interface PresetVariant {
  description: string;
  palette: Required<VfxPalette>;
  emitters?: EmitterSpec[];
  lights?: VfxLightSpec[];
  timeline?: TimelineEvent[];
}

const WHITE = "#ffffff";

/**
 * Ink look (ADR-032): black brush strokes with a red edge instead of glowing light. Mesh layers turn dark through
 * the palette; the named glowing layers lose LightEmission so the dark colour shows instead of adding nothing, and
 * the ink sheet splashes out (`extra`, with its bursts in `timeline`).
 */
const INK_PALETTE: Required<VfxPalette> = { primary: "#16121c", secondary: "#3b3046", accent: "#ff3348" };
const INK = (description: string, dark: string[], extra: EmitterSpec[] = [], timeline: TimelineEvent[] = [], lights: string[] = []): PresetVariant => ({
  description,
  palette: { ...INK_PALETTE },
  emitters: [...dark.map((name): EmitterSpec => ({ name, lightEmission: 0, lightInfluence: 0 })), ...extra],
  // A light in the ink colour would add nothing: light the red edge instead.
  lights: lights.map((name) => ({ name, color: "accent" })),
  timeline,
});
const INK_SPLASH = (name: string, over: Partial<EmitterSpec> = {}): EmitterSpec => ({
  name,
  generated: "ink",
  burst: 10,
  rate: 0,
  lifetime: [0.4, 0.7],
  speed: [10, 18],
  spread: [180, 180],
  drag: 3,
  size: [
    [0, 0.8],
    [0.3, 1.7],
    [1, 0.7],
  ],
  transparency: [
    [0, 0],
    [0.7, 0.1],
    [1, 1],
  ],
  rotation: [0, 360],
  color: "primary",
  texture: "spark",
  lightEmission: 0,
  lightInfluence: 0,
  ...over,
});

const burstAll = (names: string[]): TimelineEvent[] => names.map((n) => ({ t: 0, type: "burst", target: n }));

/** Ease-out cubic: a shock front travels fast and slows as it spreads, rather than growing at a constant rate. */
const easeOut = (x: number): number => 1 - (1 - x) ** 3;

const RING = (name: string, color: ColorInput, from: number, to: number, life: number, flat = true): EmitterSpec => ({
  name,
  burst: 1,
  rate: 0,
  lifetime: [life, life],
  speed: [0.01, 0.01],
  direction: "Top",
  size: [0, 0.15, 0.35, 0.6, 1].map((x) => [x, Math.round((from + (to - from) * easeOut(x)) * 1000) / 1000] as [number, number]),
  transparency: [
    [0, 0.1],
    [0.55, 0.55],
    [1, 1],
  ],
  color,
  texture: "shockwave",
  generated: "ring",
  lightEmission: 1,
  ...(flat ? { orientation: "VelocityPerpendicular" as const } : {}),
  zOffset: 0.2,
});

/** A mutation-aura variant: palette and flame rate, plus the layers that give it its own signature. */
interface AuraVariant {
  palette: Required<VfxPalette>;
  rate?: number;
  light?: number;
  extra?: EmitterSpec[];
  /** Colour of the flame tongues over their life. */
  gradient?: Array<[number, ColorInput]>;
  /** Overrides merged into the flame tongues (`Aura`). */
  flame?: Partial<EmitterSpec>;
  /** Rate of short electric streaks around the body; none when absent. */
  crackle?: number;
  /** Period in seconds of the ground ring and flame surge; none when absent. */
  pulse?: number;
  /** Light flicker amount (default 0.2). */
  flicker?: number;
}

/**
 * Mutation aura: a power-up flame sheath around the body. Fire tongues rise from the cylinder surface, stretched along
 * their travel; a soft inner glow sits behind them, wider wisps give the silhouette volume, sparkles drift. Optional
 * layers: crackling streaks, and a ground ring that pulses with a surge of flame.
 */
const MUTATION_AURA = (v: Omit<AuraVariant, "palette" | "light" | "extra">): { emitters: EmitterSpec[]; timeline: TimelineEvent[] } => {
  const rate = v.rate ?? 20;
  const emitters: EmitterSpec[] = [
    {
      name: "Aura",
      rate,
      shape: "cylinder",
      shapeStyle: "Surface",
      direction: "Top",
      lifetime: [0.45, 0.75],
      speed: [4, 7],
      spread: [8, 8],
      acceleration: [0, 6, 0],
      drag: 1,
      size: [
        [0, 0.9],
        [0.25, 1.8],
        [1, 0.35],
      ],
      transparency: [
        [0, 1],
        [0.12, 0.2],
        [0.6, 0.45],
        [1, 1],
      ],
      squash: [
        [0, -0.4],
        [0.5, -1],
        [1, -1.6],
      ],
      orientation: "VelocityParallel",
      color: v.gradient ?? [
        [0, "accent"],
        [0.3, "primary"],
        [1, "secondary"],
      ],
      texture: "fire",
      lightEmission: 1,
      lightInfluence: 0,
      lockedToPart: true,
      ...v.flame,
    },
    {
      name: "Core",
      rate: 6,
      shape: "cylinder",
      shapeStyle: "Volume",
      direction: "Top",
      lifetime: [0.5, 0.8],
      speed: [0.5, 1.5],
      size: [
        [0, 2.2],
        [0.5, 3],
        [1, 2.4],
      ],
      transparency: [
        [0, 1],
        [0.3, 0.65],
        [1, 1],
      ],
      color: [
        [0, "accent"],
        [1, "primary"],
      ],
      texture: "glow",
      lightEmission: 1,
      lightInfluence: 0,
      zOffset: -1,
      lockedToPart: true,
    },
    {
      name: "Wisps",
      rate: Math.round(rate / 2),
      shape: "cylinder",
      shapeStyle: "Surface",
      direction: "Top",
      lifetime: [0.6, 0.9],
      speed: [3, 5],
      spread: [12, 12],
      acceleration: [0, 4, 0],
      size: [
        [0, 1.8],
        [0.4, 2.8],
        [1, 0.8],
      ],
      transparency: [
        [0, 1],
        [0.2, 0.55],
        [0.7, 0.75],
        [1, 1],
      ],
      squash: [
        [0, -0.3],
        [1, -1],
      ],
      orientation: "VelocityParallel",
      color: [
        [0, "primary"],
        [1, "secondary"],
      ],
      texture: "fire",
      lightEmission: 1,
      lightInfluence: 0,
      zOffset: -0.5,
      lockedToPart: true,
    },
    {
      name: "Sparkles",
      rate: Math.round(rate / 3),
      shape: "cylinder",
      shapeStyle: "Volume",
      lifetime: [0.6, 1.1],
      speed: [0.5, 1.2],
      spread: [180, 180],
      size: [
        [0, 0.25],
        [0.5, 0.35],
        [1, 0],
      ],
      rotSpeed: [-180, 180],
      color: "accent",
      texture: "spark",
      lightEmission: 1,
      lockedToPart: true,
    },
  ];
  const timeline: TimelineEvent[] = [{ t: 0, type: "flicker", target: "Glow", amount: v.flicker ?? 0.2, every: 0.08 }];
  if (v.crackle) {
    emitters.push({
      name: "Crackle",
      rate: v.crackle,
      shape: "cylinder",
      shapeStyle: "Volume",
      lifetime: [0.06, 0.14],
      speed: [12, 20],
      spread: [180, 180],
      drag: 8,
      size: [
        [0, 0.3],
        [1, 0],
      ],
      squash: [
        [0, -2],
        [1, -1],
      ],
      orientation: "VelocityParallel",
      color: "accent",
      texture: "spark",
      lightEmission: 1,
      lockedToPart: true,
    });
  }
  if (v.pulse) {
    emitters.push({ ...RING("Pulse", "primary", 1.5, 8, 0.6), offset: [0, -2, 0] });
    timeline.push({ t: 0, type: "burst", target: "Pulse", count: 1, every: v.pulse }, { t: 0, type: "burst", target: "Aura", count: Math.round(rate / 4), every: v.pulse });
  }
  return { emitters, timeline };
};

/** Impact flash: at 60% of its size on the first frame, full size within ~one frame, held bright briefly, then fading. */
const FLASH = (name: string, color: Gradient, peak: number, life = 0.12): EmitterSpec => ({
  name,
  burst: 1,
  rate: 0,
  lifetime: [life, life * 1.3],
  speed: [0, 0],
  size: [
    [0, peak * 0.6],
    [0.15, peak],
    [1, peak * 1.2],
  ],
  transparency: [
    [0, 0],
    [0.25, 0.1],
    [1, 1],
  ],
  color,
  texture: "flash",
  lightEmission: 1,
  zOffset: 0.5,
});

/** Spark streaks: hot dots stretched along their travel, slowed by drag so they spit out and hang. */
const STREAKS = (name: string, burst: number, speed: [number, number], over: Partial<EmitterSpec> = {}): EmitterSpec => ({
  name,
  generated: "dot",
  burst,
  rate: 0,
  lifetime: [0.15, 0.35],
  speed,
  spread: [180, 180],
  size: [
    [0, 0.3],
    [1, 0],
  ],
  squash: [
    [0, -1.4],
    [1, -0.4],
  ],
  orientation: "VelocityParallel",
  color: [
    [0, "accent"],
    [0.35, "primary"],
    [1, "secondary"],
  ],
  texture: "spark",
  lightEmission: 1,
  drag: 5,
  ...over,
});

/** Star glints: a few spinning stars that pop up, hold and shrink away; the sparkle on top of a hit or pickup. */
const GLINTS = (name: string, burst: number, size: number, over: Partial<EmitterSpec> = {}): EmitterSpec => ({
  name,
  generated: "star",
  burst,
  rate: 0,
  lifetime: [0.3, 0.55],
  speed: [2, 6],
  spread: [180, 180],
  size: [
    [0, 0],
    [0.2, size],
    [0.6, size * 0.8],
    [1, 0],
  ],
  rotation: [0, 360],
  rotSpeed: [-240, 240],
  color: "accent",
  texture: "spark",
  lightEmission: 1,
  drag: 4,
  ...over,
});

// AETHERFORGE accents shared by the sword slash library: aged gold, gunmetal silver, unlit ground dust.
const AF_GOLD = "#d4b26f";
const AF_SILVER = "#9ea4ac";

/** Unlit ground dust for the slash library: puffs that billow out, take the scene's light and fade. */
const DUST_PUFF = (name: string, burst: number, offset: Vec3, over: Partial<EmitterSpec> = {}): EmitterSpec => ({
  name,
  generated: "smoke-puff",
  burst,
  rate: 0,
  offset,
  direction: "Top",
  lifetime: [0.5, 0.8],
  speed: [6, 11],
  spread: [80, 80],
  drag: 3,
  size: [
    [0, 1.2],
    [0.35, 2.8],
    [1, 3.8],
  ],
  transparency: [
    [0, 1],
    [0.12, 0.4],
    [1, 1],
  ],
  rotation: [0, 360],
  rotSpeed: [-40, 40],
  acceleration: [0, 1.5, 0],
  color: [
    [0, "#8a8478"],
    [1, "#4a463f"],
  ],
  texture: "smoke",
  lightEmission: 0,
  lightInfluence: 1,
  zOffset: -0.6,
  ...over,
});

/** Slash arc options (the AF-SLS sword slash library, ADR-054). */
interface SlashArcOpts {
  from: Vec3;
  to: Vec3;
  curve: [number, number];
  bend?: "forward" | "up";
  /** When the arc appears; 0 means it is on from the start. */
  t0?: number;
  /** Seconds the full arc holds before it thins. */
  hold?: number;
  /** Stretches the thinning (1 = cross-slash's 0.16/0.26 s body, 0.1/0.14 s core). */
  fade?: number;
  width?: [number, number];
  /** Core width, or null for an arc with no hot core. */
  core?: [number, number] | null;
  color?: Gradient;
  coreColor?: Gradient;
  transparency?: Curve;
  lightEmission?: number;
  lightInfluence?: number;
  /** Body sheet; null keeps the body a plain ribbon. */
  generated?: GenTextureName | null;
}

/**
 * One slash arc: a textured body beam (the swoosh sheet once recorded) around a thin hot core, both bowed by `curve`
 * about `bend`, switched on at `t0` and thinned tail-first, core before body, so the cut reads as a swing and leaves
 * no sliver behind. `from` is where the swing starts (the tail), `to` where it ends (the head). cross-slash's blades
 * are the same pattern with the defaults.
 */
const SLASH_ARC = (name: string, o: SlashArcOpts): { emitters: EmitterSpec[]; timeline: TimelineEvent[] } => {
  const r3 = (n: number): number => Math.round(n * 1000) / 1000;
  const t0 = o.t0 ?? 0;
  const hold = o.hold ?? 0;
  const f = o.fade ?? 1;
  const shape = { type: "beam" as const, from: o.from, to: o.to, curve: o.curve, ...(o.bend ? { bend: o.bend } : {}), segments: 24, faceCamera: true, enabled: t0 === 0 };
  const thin = (target: string, at: number, d0: number, d1: number, off: number): TimelineEvent[] => [
    ...(t0 > 0 ? [{ t: r3(t0), type: "enable" as const, target }] : []),
    { t: r3(at), type: "tween", target, prop: "Width0", to: 0, duration: r3(d0 * f), easing: "Quad", direction: "In" },
    { t: r3(at), type: "tween", target, prop: "Width1", to: 0, duration: r3(d1 * f), easing: "Quad", direction: "In" },
    { t: r3(at + d1 * f + off), type: "disable", target },
  ];
  const generated = o.generated === null ? {} : { generated: o.generated ?? ("swoosh" as const) };
  const emitters: EmitterSpec[] = [
    {
      name,
      ...shape,
      ...generated,
      width: o.width ?? [0.6, 2.4],
      transparency: o.transparency ?? [[0, 1], [0.35, 0.1], [0.9, 0.05], [1, 0.6]],
      color: o.color ?? [[0, "secondary"], [0.55, "primary"], [1, "accent"]],
      lightEmission: o.lightEmission ?? 1,
      ...(o.lightInfluence !== undefined ? { lightInfluence: o.lightInfluence } : {}),
    },
  ];
  const timeline = thin(name, t0 + 0.07 + hold, 0.16, 0.26, 0.03);
  if (o.core !== null) {
    emitters.push({ name: `${name}Core`, ...shape, width: o.core ?? [0.04, 0.45], transparency: [[0, 1], [0.5, 0], [0.92, 0.1], [1, 1]], color: o.coreColor ?? "accent", lightEmission: 1 });
    timeline.push(...thin(`${name}Core`, t0 + 0.04 + hold, 0.1, 0.14, 0.02));
  }
  return { emitters, timeline };
};

const AURA_BASE =(rate: number): EmitterSpec[] => [
  {
    name: "Aura",
    rate,
    shape: "cylinder",
    shapeStyle: "Surface",
    direction: "Top",
    lifetime: [0.8, 1.4],
    speed: [1.5, 3],
    size: [
      [0, 0.5],
      [0.5, 0.9],
      [1, 0],
    ],
    transparency: [
      [0, 1],
      [0.2, 0.25],
      [1, 1],
    ],
    color: [
      [0, "primary"],
      [1, "secondary"],
    ],
    texture: "glow",
    lightEmission: 1,
    lightInfluence: 0,
    lockedToPart: true,
    acceleration: [0, 2, 0],
  },
  {
    name: "Sparkles",
    rate: Math.round(rate / 2),
    shape: "cylinder",
    shapeStyle: "Volume",
    lifetime: [0.6, 1.1],
    speed: [0.5, 1.2],
    spread: [180, 180],
    size: [
      [0, 0.25],
      [0.5, 0.35],
      [1, 0],
    ],
    rotSpeed: [-180, 180],
    color: "accent",
    texture: "spark",
    lightEmission: 1,
    lockedToPart: true,
  },
];

export const VFX_PRESETS: Record<VfxPresetName, PresetDef> = {
  "hit-spark": {
    family: "combat",
    description: "Impact hit: a four-point star flare on contact, a flash, spark streaks that spit out with a second spray a beat later, a camera-facing ring that still reads at range, slower embers falling away, a small smoke puff behind and a light pop. For melee and bullet hits.",
    palette: { primary: "#ffd24d", secondary: "#ff7a1a", accent: WHITE },
    loop: false,
    duration: 0.7,
    emitters: [
      { name: "Sparks", generated: "dot", burst: 18, rate: 0, lifetime: [0.15, 0.35], speed: [18, 30], spread: [180, 180], size: [[0, 0.35], [1, 0]], squash: [[0, -1.2], [1, -0.4]], color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1, orientation: "VelocityParallel", drag: 6, acceleration: [0, -30, 0] },
      FLASH("Flash", "primary", 3),
      RING("Ring", "accent", 0.4, 4.5, 0.16, false),
      GLINTS("Glint", 1, 2.6, { speed: [0, 0], lifetime: [0.12, 0.16], rotSpeed: [-90, 90], zOffset: 0.6 }),
      STREAKS("Embers", 8, [6, 12], { lifetime: [0.35, 0.6], size: [[0, 0.18], [1, 0]], color: [[0, "primary"], [1, "secondary"]], acceleration: [0, -25, 0], drag: 2 }),
      { name: "Puff", generated: "smoke-puff", burst: 3, rate: 0, lifetime: [0.3, 0.45], speed: [2, 4], spread: [180, 180], size: [[0, 0.6], [1, 1.6]], transparency: [[0, 1], [0.2, 0.6], [1, 1]], color: "#6b5a4a", texture: "smoke", lightEmission: 0, lightInfluence: 1, rotation: [0, 360], drag: 3, zOffset: -0.5 },
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 10 }],
    timeline: [
      { t: 0, type: "sound", cue: "punch-hit" },
      ...burstAll(["Sparks", "Flash", "Ring", "Glint"]),
      { t: 0.04, type: "burst", target: "Sparks", count: 6 },
      { t: 0.03, type: "burst", target: "Embers" },
      { t: 0.05, type: "burst", target: "Puff" },
      { t: 0, type: "flash", target: "Pop", brightness: 3, duration: 0.15 },
    ],
  },
  "blade-hit": (() => {
    // AF-VFX-01 contact (ADR-052): played at the Hit marker on RightGripAttachment, whose +Y runs along a held blade
    // (as weapon-trail's), so every layer sits on the blade at the contact tangent, not at the fist about 3 studs
    // back. Stage 4 (0): a white-cyan star, crystal shards and gold sparks; stage 5 (+0.06): the arc fractures into
    // drifting shards with dark-violet smoke; stage 6 (+0.31 to +0.71): dying gold motes rise around the tip.
    const tip: Vec3 = [0, 2.8, 0];
    return {
      family: "combat",
      description: "Blade contact (AF-VFX-01): a white-cyan four-point star and flash, angular crystal shards and gold needle sparks at the blade's contact point, a camera-facing ring, then the arc fracturing into drifting shards with dark-violet smoke wisps and gold motes rising as it decays. Play it on RightGripAttachment at the Hit marker: it sits 2.8 studs along the grip's +Y, on the blade, not at the fist.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 1.2,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        { ...FLASH("Flash", [[0, "accent"], [0.35, "primary"], [1, "secondary"]], 3.2, 0.1), offset: tip },
        GLINTS("Star", 1, 3.6, { offset: tip, speed: [0, 0], lifetime: [0.12, 0.16], rotSpeed: [0, 0], zOffset: 0.6 }),
        { ...RING("Ring", "primary", 0.4, 3.8, 0.18, false), offset: tip },
        { name: "Shards", generated: "shard", burst: 10, rate: 0, offset: tip, lifetime: [0.3, 0.5], speed: [8, 14], spread: [180, 180], drag: 4, size: [[0, 0.7], [0.5, 0.5], [1, 0.2]], rotation: [0, 360], rotSpeed: [-300, 300], color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1 },
        STREAKS("Sparks", 12, [22, 34], { offset: tip, lifetime: [0.15, 0.3], size: [[0, 0.42], [1, 0]], squash: [[0, -2.4], [1, -0.6]], color: [[0, "#fff6d6"], [1, "#d4b26f"]], drag: 5 }),
        { name: "Fracture", generated: "shard", burst: 10, rate: 0, offset: [0, 2.1, 0], lifetime: [0.5, 0.8], speed: [1.5, 4], spread: [180, 180], drag: 2, size: [[0, 0.55], [0.6, 0.4], [1, 0]], rotation: [0, 360], rotSpeed: [-120, 120], color: [[0, "accent"], [0.15, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1 },
        { name: "Wisps", generated: "smoke-puff", burst: 5, rate: 0, offset: [0, 2.4, 0], lifetime: [0.5, 0.8], speed: [1, 2.5], spread: [180, 180], drag: 2, size: [[0, 0.8], [1, 2.2]], transparency: [[0, 1], [0.2, 0.45], [1, 1]], rotation: [0, 360], color: "#4a2f7a", texture: "smoke", lightEmission: 0.15, lightInfluence: 0.3, zOffset: -0.5 },
        { name: "Motes", generated: "dot", burst: 10, rate: 0, offset: tip, lifetime: [0.6, 0.9], speed: [0.5, 1.5], spread: [180, 180], drag: 2, acceleration: [0, 2.5, 0], size: [[0, 0], [0.25, 0.24], [1, 0]], color: "#d4b26f", texture: "spark", lightEmission: 1 },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 10, offset: tip }],
      timeline: [
        { t: 0, type: "sound", cue: "hit-heavy", volume: 0.8 },
        ...burstAll(["Flash", "Star", "Ring", "Shards", "Sparks"]),
        { t: 0, type: "flash", target: "Pop", brightness: 3, duration: 0.15 },
        { t: 0, type: "shake", magnitude: 0.3, duration: 0.15, frequency: 22, minQuality: "medium" },
        { t: 0.06, type: "burst", target: "Fracture" },
        { t: 0.06, type: "burst", target: "Wisps" },
        { t: 0.31, type: "burst", target: "Motes" },
        { t: 0.45, type: "burst", target: "Motes", count: 4 },
      ],
    } satisfies PresetDef;
  })(),
  "slap-impact": {
    family: "combat",
    description: "Cartoon slap: a flash, anime impact lines shooting out, a star burst with a smaller echo, a white ring, pink puffs a beat later, a light pop and a small camera shake.",
    palette: { primary: "#ffd93b", secondary: "#ff8cc6", accent: WHITE },
    loop: false,
    duration: 0.7,
    emitters: [
      { name: "Stars", generated: "star", burst: 10, rate: 0, lifetime: [0.35, 0.5], speed: [10, 16], spread: [180, 180], size: [[0, 1.2], [0.2, 1.6], [1, 0]], rotSpeed: [-360, 360], rotation: [0, 360], color: [[0, "primary"], [1, "accent"]], texture: "spark", lightEmission: 1, drag: 5 },
      RING("Ring", "accent", 0.5, 6, 0.3, false),
      { name: "Puffs", burst: 6, rate: 0, lifetime: [0.4, 0.6], speed: [4, 8], spread: [180, 180], size: [[0, 0.8], [1, 1.8]], transparency: [[0, 0.35], [1, 1]], color: "secondary", texture: "smoke", lightEmission: 0.3, drag: 4 },
      FLASH("Flash", [[0, "accent"], [1, "primary"]], 2.6, 0.1),
      STREAKS("Lines", 10, [26, 34], { lifetime: [0.1, 0.16], size: [[0, 0.5], [1, 0.2]], squash: [[0, -3], [1, -2]], color: "accent", drag: 8 }),
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 12 }],
    timeline: [
      { t: 0, type: "sound", cue: "slap" },
      ...burstAll(["Flash", "Lines", "Stars", "Ring"]),
      { t: 0.03, type: "burst", target: "Puffs" },
      { t: 0.07, type: "burst", target: "Stars", count: 4 },
      { t: 0, type: "flash", target: "Pop", brightness: 2.5, duration: 0.18 },
      { t: 0, type: "shake", magnitude: 0.25, duration: 0.18, frequency: 22, minQuality: "medium" },
    ],
  },
  "slash-arc": {
    family: "combat",
    description: "Curved crescent slash (bent Beams: a coloured body around a white-hot core) with forward spark streaks, a glint at the blade's head and fine motes left hanging along the cut; plays facing the root's -Z and thins tail-first, so it reads as a swing and leaves no sliver behind.",
    palette: { primary: "#9fe8ff", secondary: "#3b7bff", accent: WHITE },
    loop: false,
    duration: 0.6,
    emitters: [
      { name: "Arc", type: "beam", from: [-3, 0, 0], to: [3, 0, 0], bend: "forward", curve: [3, -3], width: [0.3, 1.6], segments: 24, transparency: [[0, 1], [0.5, 0.1], [0.85, 0.15], [1, 1]], color: [[0, "secondary"], [0.6, "primary"], [1, "primary"]], lightEmission: 0.7, faceCamera: true, enabled: true },
      { name: "Core", type: "beam", from: [-3, 0, 0], to: [3, 0, 0], bend: "forward", curve: [3, -3], width: [0.05, 0.5], segments: 24, transparency: [[0, 1], [0.55, 0], [0.9, 0.1], [1, 1]], color: "accent", lightEmission: 1, faceCamera: true, enabled: true },
      { name: "Spray", generated: "dot", burst: 10, rate: 0, offset: [0, 0, -2], direction: "Front", lifetime: [0.15, 0.3], speed: [14, 24], spread: [30, 30], size: [[0, 0.3], [1, 0]], squash: [[0, -1.2], [1, -0.4]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 6 },
      GLINTS("Glint", 1, 1.4, { offset: [2.6, 0, -1.2], speed: [0, 0], lifetime: [0.16, 0.22] }),
      { name: "Motes", generated: "dot", burst: 10, rate: 0, offset: [0, 0, -2.2], lifetime: [0.3, 0.5], speed: [1, 3], spread: [180, 180], size: [[0, 0.16], [0.5, 0.12], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 3, acceleration: [0, 1, 0] },
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 10, offset: [0, 0, -2] }],
    timeline: [
      { t: 0, type: "sound", cue: "sword-slash" },
      { t: 0, type: "burst", target: "Spray" },
      { t: 0.02, type: "burst", target: "Glint" },
      { t: 0.06, type: "burst", target: "Motes" },
      { t: 0, type: "flash", target: "Pop", brightness: 1.6, duration: 0.15 },
      { t: 0.03, type: "tween", target: "Core", prop: "Width0", to: 0, duration: 0.1, easing: "Quad", direction: "In" },
      { t: 0.03, type: "tween", target: "Core", prop: "Width1", to: 0, duration: 0.12, easing: "Quad", direction: "In" },
      { t: 0.05, type: "tween", target: "Arc", prop: "Width0", to: 0, duration: 0.14, easing: "Quad", direction: "In" },
      { t: 0.05, type: "tween", target: "Arc", prop: "Width1", to: 0, duration: 0.22, easing: "Quad", direction: "In" },
      { t: 0.17, type: "disable", target: "Core" },
      { t: 0.3, type: "disable", target: "Arc" },
    ],
  },
  "cross-slash": (() => {
    // Two diagonal blades cut an X in front of the root (-Z), the second 0.07 s after the first; each is a textured
    // body (swoosh once recorded) around a white-hot core and thins tail-first. Where they cross: a flash, a ring, spark
    // streaks along the cuts and a dark smear behind.
    const blade = (name: string, from: Vec3, to: Vec3, bow: number, t0: number): { emitters: EmitterSpec[]; timeline: TimelineEvent[] } => ({
      emitters: [
        { name, type: "beam", generated: "swoosh", from, to, curve: [bow, 0], width: [0.6, 2.4], segments: 24, transparency: [[0, 1], [0.35, 0.1], [0.9, 0.05], [1, 0.6]], color: [[0, "secondary"], [0.55, "primary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: t0 === 0 },
        { name: `${name}Core`, type: "beam", from, to, curve: [bow, 0], width: [0.04, 0.45], segments: 24, transparency: [[0, 1], [0.5, 0], [0.92, 0.1], [1, 1]], color: "accent", lightEmission: 1, faceCamera: true, enabled: t0 === 0 },
      ],
      timeline: [
        ...(t0 > 0 ? [{ t: t0, type: "enable" as const, target: name }, { t: t0, type: "enable" as const, target: `${name}Core` }] : []),
        { t: t0 + 0.04, type: "tween", target: `${name}Core`, prop: "Width0", to: 0, duration: 0.1, easing: "Quad", direction: "In" },
        { t: t0 + 0.04, type: "tween", target: `${name}Core`, prop: "Width1", to: 0, duration: 0.14, easing: "Quad", direction: "In" },
        { t: t0 + 0.07, type: "tween", target: name, prop: "Width0", to: 0, duration: 0.16, easing: "Quad", direction: "In" },
        { t: t0 + 0.07, type: "tween", target: name, prop: "Width1", to: 0, duration: 0.26, easing: "Quad", direction: "In" },
        { t: t0 + 0.2, type: "disable", target: `${name}Core` },
        { t: t0 + 0.36, type: "disable", target: name },
      ],
    });
    // The bow pulls only the tail's control point inward along the cut, so the head stays a clean point.
    const a = blade("Slash1", [-4.5, 3.5, -3], [4.5, -3, -3], 2, 0);
    const b = blade("Slash2", [4.5, 3.5, -3], [-4.5, -3, -3], -2, 0.07);
    return {
      family: "combat",
      description: "Cross slash: two diagonal blades cut an X in front of the root (-Z), the second a beat after the first, each a textured body around a white-hot core that thins tail-first; a flash, ring and spark streaks where they cross and a dark smear behind. Blades use the swoosh sheet once recorded.",
      palette: { primary: "#ff3b5c", secondary: "#9c0020", accent: WHITE },
      loop: false,
      duration: 0.6,
      emitters: [
        ...a.emitters,
        ...b.emitters,
        { ...FLASH("Flash", [[0, "accent"], [1, "primary"]], 4.5, 0.14), offset: [0, 0.3, -3] },
        { ...RING("Ring", "primary", 1, 7, 0.3, false), offset: [0, 0.3, -3] },
        { name: "Sparks", generated: "dot", burst: 18, rate: 0, offset: [0, 0.3, -3], lifetime: [0.18, 0.4], speed: [18, 34], spread: [180, 180], size: [[0, 0.32], [1, 0]], squash: [[0, -1.6], [1, -0.5]], orientation: "VelocityParallel", color: [[0, "accent"], [0.4, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1, drag: 5 },
        { name: "Glints", generated: "star", burst: 6, rate: 0, offset: [0, 0.3, -3], lifetime: [0.3, 0.5], speed: [3, 8], spread: [180, 180], size: [[0, 0.5], [0.3, 0.7], [1, 0]], rotation: [0, 360], color: "accent", texture: "spark", lightEmission: 1, drag: 4 },
        { name: "Smear", generated: "smoke-puff", burst: 6, rate: 0, offset: [0, 0.3, -2.6], lifetime: [0.35, 0.55], speed: [2, 5], spread: [180, 180], size: [[0, 1.5], [0.4, 3.6], [1, 4.4]], transparency: [[0, 1], [0.15, 0.35], [1, 1]], color: "#2a0008", texture: "smoke", lightEmission: 0, lightInfluence: 0.3, rotation: [0, 360], zOffset: -1, drag: 3 },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 14, offset: [0, 0.3, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        ...a.timeline,
        ...b.timeline,
        { t: 0.07, type: "burst", target: "Flash" },
        { t: 0.07, type: "burst", target: "Ring" },
        { t: 0, type: "burst", target: "Sparks", count: 8 },
        { t: 0.07, type: "burst", target: "Sparks" },
        { t: 0.07, type: "burst", target: "Glints" },
        { t: 0.1, type: "burst", target: "Smear" },
        { t: 0.07, type: "flash", target: "Pop", brightness: 4, duration: 0.2 },
        { t: 0.07, type: "shake", magnitude: 0.35, duration: 0.2, frequency: 24, minQuality: "medium" },
      ],
      variants: {
        ink: INK(
          "Ink cross slash: two black brush blades around red-hot cores, a red flash and dark ring where they cross, red sparks and ink splashing out.",
          ["Slash1", "Slash2", "Ring"],
          [
            { name: "Slash1Core", color: "accent" },
            { name: "Slash2Core", color: "accent" },
            { name: "Flash", color: [[0, WHITE], [1, "accent"]] },
            { name: "Sparks", color: [[0, "accent"], [1, "secondary"]] },
            INK_SPLASH("InkSplash", { offset: [0, 0.3, -3] }),
          ],
          [{ t: 0.08, type: "burst", target: "InkSplash" }],
          ["Pop"],
        ),
      },
    } satisfies PresetDef;
  })(),
  "ground-eruption": {
    family: "combat",
    description: "Ground eruption: energy bursts up from the ground in a fan of sharp spikes and dark ink strokes, two crescent arcs sweep over it, sparks and rocks fly, dust rolls out and a flat ring races across the floor (about 1 s). Play it on the ground; blue by default, recolour with palette. Spikes, ink and arcs use the spike, ink and swoosh sheets once recorded.",
    palette: { primary: "#5aa8ff", secondary: "#2a3cff", accent: WHITE },
    loop: false,
    duration: 1,
    emitters: [
      { ...FLASH("Flash", [[0, "accent"], [1, "primary"]], 6, 0.16), offset: [0, 1, 0] },
      RING("Wave", "primary", 1.5, 16, 0.45),
      { name: "Spikes", generated: "spike", burst: 22, rate: 0, direction: "Top", lifetime: [0.25, 0.45], speed: [16, 28], spread: [42, 42], drag: 6, size: [[0, 1.4], [0.2, 3.4], [1, 2.2]], squash: [[0, -0.6], [0.5, -1.1], [1, -1.5]], transparency: [[0, 0], [0.6, 0.2], [1, 1]], orientation: "VelocityParallel", color: [[0, "accent"], [0.2, "primary"], [1, "secondary"]], texture: "fire", lightEmission: 1, zOffset: 0.3 },
      { name: "Ink", generated: "ink", burst: 12, rate: 0, offset: [0, 0.3, 0], direction: "Top", lifetime: [0.35, 0.6], speed: [18, 30], spread: [45, 45], drag: 4, acceleration: [0, -4, 0], size: [[0, 1.1], [0.25, 2.6], [1, 2]], squash: [[0, -0.4], [1, -0.8]], transparency: [[0, 0], [0.7, 0.1], [1, 1]], orientation: "VelocityParallel", color: "#120c1e", texture: "spark", lightEmission: 0, lightInfluence: 0, zOffset: -0.3 },
      { name: "Arc1", type: "beam", generated: "swoosh", from: [-4.5, 0.2, 1.5], to: [3.5, 0.2, -2], bend: "up", curve: [6, -6], width: [0.4, 1.6], segments: 24, transparency: [[0, 1], [0.4, 0.1], [0.9, 0.1], [1, 0.8]], color: [[0, "primary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "Arc2", type: "beam", generated: "swoosh", from: [4, 0.2, 1], to: [-3, 0.2, -2.5], bend: "up", curve: [4.5, -4.5], width: [0.3, 1.2], segments: 24, transparency: [[0, 1], [0.4, 0.15], [0.9, 0.1], [1, 0.8]], color: [[0, "secondary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "Sparks", generated: "dot", burst: 24, rate: 0, offset: [0, 0.5, 0], direction: "Top", lifetime: [0.3, 0.6], speed: [24, 44], spread: [70, 70], drag: 3, acceleration: [0, -40, 0], size: [[0, 0.3], [1, 0]], squash: [[0, -1.8], [1, -0.6]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
      { name: "Rocks", generated: "shard", burst: 10, rate: 0, offset: [0, 0.3, 0], direction: "Top", lifetime: [0.6, 1], speed: [14, 24], spread: [50, 50], acceleration: [0, -60, 0], size: [[0, 0.45], [1, 0.3]], rotation: [0, 360], rotSpeed: [-360, 360], color: "#3a3d4a", texture: "spark", lightInfluence: 1 },
      { name: "Dust", generated: "smoke-puff", burst: 14, rate: 0, direction: "Top", lifetime: [0.6, 0.9], speed: [8, 12], spread: [85, 85], drag: 3, size: [[0, 1.4], [0.3, 3], [1, 4]], transparency: [[0, 1], [0.15, 0.45], [1, 1]], color: "#5a6070", texture: "smoke", lightInfluence: 1, rotation: [0, 360], rotSpeed: [-40, 40], acceleration: [0, 1.5, 0], zOffset: -0.6 },
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 18, offset: [0, 2, 0] }],
    timeline: [
      { t: 0, type: "sound", cue: "hit-heavy" },
      ...burstAll(["Flash", "Wave", "Spikes", "Sparks"]),
      { t: 0.03, type: "burst", target: "Ink" },
      { t: 0.03, type: "burst", target: "Rocks" },
      { t: 0.08, type: "burst", target: "Spikes", count: 10 },
      { t: 0.06, type: "burst", target: "Dust" },
      { t: 0.03, type: "enable", target: "Arc1" },
      { t: 0.1, type: "tween", target: "Arc1", prop: "Width0", to: 0, duration: 0.16, easing: "Quad", direction: "In" },
      { t: 0.1, type: "tween", target: "Arc1", prop: "Width1", to: 0, duration: 0.28, easing: "Quad", direction: "In" },
      { t: 0.4, type: "disable", target: "Arc1" },
      { t: 0.09, type: "enable", target: "Arc2" },
      { t: 0.16, type: "tween", target: "Arc2", prop: "Width0", to: 0, duration: 0.16, easing: "Quad", direction: "In" },
      { t: 0.16, type: "tween", target: "Arc2", prop: "Width1", to: 0, duration: 0.26, easing: "Quad", direction: "In" },
      { t: 0.44, type: "disable", target: "Arc2" },
      { t: 0, type: "flash", target: "Pop", brightness: 5, duration: 0.3 },
      { t: 0, type: "shake", magnitude: 0.6, duration: 0.3, frequency: 22, minQuality: "medium" },
    ],
    variants: {
      ink: INK(
        "Ink eruption: black brush spikes and arcs burst from the ground with the ink strokes, a dark ring, a red flash, red sparks and ink splashing out.",
        ["Spikes", "Wave", "Arc1", "Arc2"],
        [
          { name: "Flash", color: [[0, WHITE], [1, "accent"]] },
          { name: "Sparks", color: [[0, "accent"], [1, "secondary"]] },
          INK_SPLASH("InkSplash", { direction: "Top", spread: [60, 60], speed: [12, 20], acceleration: [0, -30, 0] }),
        ],
        [{ t: 0.06, type: "burst", target: "InkSplash" }],
        ["Pop"],
      ),
    },
  },
  "star-burst": (() => {
    // A cross flare: four camera-facing rays from the hit point, thick at the centre and sharp at the tip, that
    // retract quickly; big star glints spin out, a dome arc sweeps over the hit, sparks scatter.
    const ray = (name: string, to: Vec3): EmitterSpec => ({ name, type: "beam", from: [0, 0, 0], to, width: [0.5, 0], segments: 2, transparency: [[0, 0], [1, 0.2]], color: [[0, "accent"], [0.5, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: true });
    const rays: Array<[string, Vec3]> = [
      ["RayRight", [7, 0, 0]],
      ["RayLeft", [-7, 0, 0]],
      ["RayUp", [0, 4.5, 0]],
      ["RayDown", [0, -4.5, 0]],
    ];
    return {
      family: "combat",
      description: "Star-flare hit: a cross flare of four sharp rays, big spinning star glints, a dome arc sweeping over the hit, spark streaks and a ring (about 0.7 s). Play it at the hit point; blue by default, recolour with palette. The arc uses the swoosh sheet once recorded.",
      palette: { primary: "#7cc4ff", secondary: "#3a6bff", accent: WHITE },
      loop: false,
      duration: 0.7,
      emitters: [
        FLASH("Flash", [[0, "accent"], [1, "primary"]], 4, 0.14),
        ...rays.map(([n, to]) => ray(n, to)),
        { name: "Glints", generated: "star", burst: 5, rate: 0, lifetime: [0.35, 0.55], speed: [6, 14], spread: [180, 180], drag: 5, size: [[0, 1.2], [0.15, 2.6], [1, 0]], rotation: [0, 360], rotSpeed: [-200, 200], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, zOffset: 0.4 },
        { name: "Twinkles", generated: "star", burst: 14, rate: 0, lifetime: [0.4, 0.7], speed: [8, 18], spread: [180, 180], drag: 4, size: [[0, 0], [0.2, 0.7], [1, 0]], rotation: [0, 360], color: "accent", texture: "spark", lightEmission: 1 },
        { name: "Sparks", generated: "dot", burst: 20, rate: 0, lifetime: [0.2, 0.4], speed: [22, 38], spread: [180, 180], drag: 5, size: [[0, 0.28], [1, 0]], squash: [[0, -1.6], [1, -0.5]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
        { name: "Dome", type: "beam", generated: "swoosh", from: [-4.5, -1.5, 0.5], to: [4.5, -1.5, -0.5], bend: "up", curve: [5.5, -5.5], width: [0.2, 1.1], segments: 24, transparency: [[0, 1], [0.35, 0.15], [0.9, 0.1], [1, 0.8]], color: [[0, "secondary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: false },
        { ...RING("Ring", "primary", 0.8, 8, 0.32, false), zOffset: -0.2 },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 16 }],
      timeline: [
        { t: 0, type: "sound", cue: "punch-hit" },
        ...burstAll(["Flash", "Glints", "Sparks", "Ring"]),
        { t: 0.04, type: "burst", target: "Twinkles" },
        // The rays retract toward the centre, horizontal last.
        ...rays.flatMap(([n]) => [
          { t: 0.02, type: "tween" as const, target: n, prop: "Width0", to: 0, duration: n === "RayRight" || n === "RayLeft" ? 0.26 : 0.18, easing: "Quad" as const, direction: "In" as const },
          { t: n === "RayRight" || n === "RayLeft" ? 0.3 : 0.22, type: "disable" as const, target: n },
        ]),
        { t: 0.03, type: "enable", target: "Dome" },
        { t: 0.1, type: "tween", target: "Dome", prop: "Width0", to: 0, duration: 0.14, easing: "Quad", direction: "In" },
        { t: 0.1, type: "tween", target: "Dome", prop: "Width1", to: 0, duration: 0.26, easing: "Quad", direction: "In" },
        { t: 0.38, type: "disable", target: "Dome" },
        { t: 0, type: "flash", target: "Pop", brightness: 4, duration: 0.25 },
        { t: 0, type: "shake", magnitude: 0.3, duration: 0.18, frequency: 24, minQuality: "medium" },
      ],
      variants: {
        ink: INK(
          "Ink star burst: four black brush rays and a dark dome arc and ring around a red flash, with red star glints and sparks.",
          ["RayRight", "RayLeft", "RayUp", "RayDown", "Dome", "Ring"],
          [
            { name: "Flash", color: [[0, WHITE], [1, "accent"]] },
            { name: "Glints", color: "accent" },
            { name: "Twinkles", color: "accent" },
            { name: "Sparks", color: [[0, "accent"], [1, "secondary"]] },
          ],
          [],
          ["Pop"],
        ),
      },
    } satisfies PresetDef;
  })(),
  "impact-shockwave": {
    family: "combat",
    description: "Ground slam: a contact flash with a camera-facing shock ring, a flat expanding ring with a trailing echo, spark streaks and rock chunks thrown up, a dust column, radial dust that billows just after the hit, tumbling debris, a light pop and camera shake.",
    palette: { primary: "#ffe9b0", secondary: "#a08060", accent: WHITE },
    loop: false,
    duration: 1.0,
    emitters: [
      { ...FLASH("Flash", [[0, "accent"], [1, "primary"]], 5, 0.14), offset: [0, 0.8, 0] },
      RING("Wave", "primary", 1, 14, 0.45),
      { name: "Dust", generated: "smoke-puff", burst: 16, rate: 0, lifetime: [0.6, 0.9], speed: [6, 10], spread: [85, 85], direction: "Top", size: [[0, 1.2], [0.3, 2.4], [1, 3.2]], transparency: [[0, 0.35], [0.4, 0.5], [1, 1]], color: "secondary", texture: "smoke", lightInfluence: 1, drag: 3, rotation: [0, 360], rotSpeed: [-40, 40], acceleration: [0, 1.5, 0] },
      { name: "Debris", burst: 12, rate: 0, lifetime: [0.5, 0.8], speed: [12, 20], spread: [50, 50], direction: "Top", size: [[0, 0.3], [1, 0.1]], color: "secondary", texture: "spark", acceleration: [0, -50, 0], lightInfluence: 1, rotation: [0, 360], rotSpeed: [-360, 360] },
      { ...RING("Shock", "accent", 0.5, 7, 0.18, false), offset: [0, 0.8, 0] },
      STREAKS("Sparks", 10, [16, 26], { direction: "Top", spread: [70, 70], acceleration: [0, -30, 0] }),
      { name: "Rocks", generated: "shard", burst: 6, rate: 0, direction: "Top", lifetime: [0.6, 0.9], speed: [14, 22], spread: [35, 35], size: [[0, 0.7], [1, 0.5]], color: "secondary", texture: "spark", lightEmission: 0, lightInfluence: 1, rotation: [0, 360], rotSpeed: [-300, 300], acceleration: [0, -60, 0] },
      { name: "Column", generated: "smoke-puff", burst: 5, rate: 0, direction: "Top", lifetime: [0.5, 0.8], speed: [8, 12], spread: [15, 15], size: [[0, 1.5], [1, 3.5]], transparency: [[0, 1], [0.15, 0.45], [1, 1]], color: "secondary", texture: "smoke", lightInfluence: 1, rotation: [0, 360], drag: 4, zOffset: -0.5 },
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 14, offset: [0, 1, 0] }],
    timeline: [
      { t: 0, type: "sound", cue: "hit-heavy" },
      ...burstAll(["Flash", "Shock", "Wave", "Sparks", "Debris", "Rocks"]),
      { t: 0.02, type: "burst", target: "Column" },
      { t: 0.04, type: "burst", target: "Dust" },
      { t: 0.09, type: "burst", target: "Wave" },
      { t: 0, type: "flash", target: "Pop", brightness: 2.5, duration: 0.2 },
      { t: 0, type: "shake", magnitude: 0.45, duration: 0.3, frequency: 18 },
    ],
  },
  explosion: {
    family: "combat",
    description: "Layered explosion: core flash and a camera-facing shock ring, a rising fireball, fast spark streaks and debris, a ground ring, light and shake, then rolling smoke that swells up behind the fire in two puffs while embers drift up and fade.",
    palette: { primary: "#ffb03a", secondary: "#ff4a12", accent: "#fff6d8" },
    loop: false,
    duration: 1.4,
    cullDistance: 600,
    scalability: { low: 0.4, medium: 0.7, high: 1 },
    emitters: [
      FLASH("Core", [[0, "accent"], [0.3, "primary"], [1, "secondary"]], 9, 0.25),
      { name: "Fireball", burst: 14, rate: 0, lifetime: [0.5, 0.9], speed: [8, 16], spread: [180, 180], size: [[0, 3], [0.4, 6], [1, 2]], transparency: [[0, 0], [0.7, 0.4], [1, 1]], color: [[0, "primary"], [0.5, "secondary"], [1, "#3a2a22"]], texture: "fire", lightEmission: 0.8, rotSpeed: [-120, 120], rotation: [0, 360], drag: 4, acceleration: [0, 4, 0], zOffset: 0.3 },
      { name: "Smoke", generated: "smoke-puff", burst: 12, rate: 0, lifetime: [1.4, 2], speed: [4, 8], spread: [180, 180], size: [[0, 3], [0.3, 7], [1, 9.5]], transparency: [[0, 1], [0.12, 0.3], [1, 1]], color: "#4a4440", texture: "smoke-dense", lightInfluence: 1, rotSpeed: [-40, 40], rotation: [0, 360], acceleration: [0, 3, 0], drag: 2, zOffset: -0.5 },
      { name: "Debris", burst: 30, rate: 0, lifetime: [0.6, 1.2], speed: [25, 45], spread: [180, 180], size: [[0, 0.4], [1, 0]], squash: [[0, -1], [1, -0.2]], color: [[0, "accent"], [1, "primary"]], texture: "ember", lightEmission: 1, orientation: "VelocityParallel", acceleration: [0, -40, 0], drag: 1 },
      RING("Ring", "primary", 2, 22, 0.5),
      RING("Shock", "accent", 2, 16, 0.25, false),
      STREAKS("Sparks", 16, [35, 55], { lifetime: [0.2, 0.45], size: [[0, 0.45], [1, 0]], acceleration: [0, -20, 0], drag: 3 }),
      { name: "Embers", burst: 14, rate: 0, lifetime: [1, 1.6], speed: [4, 10], spread: [180, 180], size: [[0, 0.22], [1, 0]], color: [[0, "accent"], [1, "secondary"]], texture: "ember", lightEmission: 1, rotation: [0, 360], rotSpeed: [-90, 90], acceleration: [0, 6, 0], drag: 1.5 },
    ],
    lights: [{ name: "Blast", color: "primary", brightness: 0, range: 24 }],
    timeline: [
      { t: 0, type: "sound", cue: "explosion" },
      ...burstAll(["Core", "Shock", "Fireball", "Sparks", "Debris", "Ring"]),
      { t: 0.1, type: "burst", target: "Smoke" },
      { t: 0.15, type: "burst", target: "Embers" },
      { t: 0.3, type: "burst", target: "Smoke", count: 5 },
      { t: 0, type: "flash", target: "Blast", brightness: 6, duration: 0.45 },
      { t: 0, type: "shake", magnitude: 1.2, duration: 0.5, frequency: 16 },
    ],
  },
  "ultimate-impact": (() => {
    // AF-VFX-02 Ultimate Impact (ADR-052), timed to its markers: UltChargeStart 0 (L1), UltImpact 0.35 (L2, L7, the
    // light and shake), UltShockwavePeak 0.42 (L3 to L6), UltDissipate 0.8 (L8). Play it once at the impact point on
    // the ground, at a CFrame whose up is the floor normal (a client raycast): the crater and rings lie in its XZ plane.
    const hit = 0.35;
    const peak = 0.42;
    const core: Vec3 = [0, 1.5, 0];
    return {
      family: "combat",
      description: "Ultimate impact (about 3.9 s), eight layers: a violet-to-cyan implosion column narrowing onto the ground for 0.35 s, then the column flaring into a vertical light lance over a white-cyan detonation core, light and shake; at 0.42 s the core grows into a sapphire-violet shock dome while a flat cyan ground ring (with an echo) and an 18-degree violet ring race out, basalt chunks and cyan crystal shards launched in a cone, restrained gold needle sparks; a star of glowing ground cracks that holds for 2 s and cools to obsidian; from 0.8 s dark ground-rolling smoke and rising gold embers. Play it on the ground (at a raycast CFrame on slopes). The dome and tilted ring are generated meshes: until their OBJ files are recorded the build keeps the particles only.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 3.9,
      size: [12, 12, 12],
      cullDistance: 800,
      // Low tier halves the debris, sparks and smoke; single bursts (core, primary ring, crater) never drop below one.
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        // L1 implosion column: a vertical beam narrowing from 6 to 0.4 studs, and energy streaks drawn in from 6 studs out.
        { name: "Column", type: "beam", from: [0, 16, 0], to: [0, 0.2, 0], width: [6, 6], segments: 2, transparency: [[0, 1], [0.3, 0.25], [0.7, 0.1], [1, 1]], color: [[0, "#8b2ef5"], [0.45, "#8b2ef5"], [0.75, "primary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: true },
        { name: "Inflow", generated: "dot", rate: 110, shape: "sphere", shapeStyle: "Surface", shapeInOut: "Inward", offset: [0, 5, 0], lifetime: [0.24, 0.25], speed: [24, 24], size: [[0, 0.9], [1, 0.15]], squash: [[0, -3], [1, -1.5]], orientation: "VelocityParallel", transparency: [[0, 1], [0.3, 0.1], [1, 0]], color: [[0, "#8b2ef5"], [0.6, "primary"], [1, "accent"]], texture: "spark", lightEmission: 1, enabled: true },
        // L2 detonation core: a white flash from 0.5 to 9 studs in 0.18 s that keeps growing into the dome's glow
        // (cyan, sapphire, then violet to 26 studs), so the dome reads even before its mesh is recorded. The column's
        // beam flares into the vertical lance (timeline).
        { ...FLASH("Core", [[0, "accent"], [0.3, "accent"], [0.45, "primary"], [0.7, "#2456e0"], [1, "#8b2ef5"]], 9, 0.5), lifetime: [0.5, 0.5], offset: core, size: [[0, 0.5], [0.12, 6], [0.36, 9], [0.6, 18], [1, 26]], transparency: [[0, 0], [0.36, 0.1], [0.6, 0.45], [1, 1]] },
        // L3 shock dome: a generated hemisphere mesh, over the core's growing glow.
        { name: "Dome", type: "mesh", mesh: "dome", meshSize: [2, 2, 2], color: "#3d4be8", brightness: 1.4, transparency: 1 },
        // L4 shock rings: the primary flat ring skimming the ground, and an 18-degree tilted counter-ring.
        { ...RING("Ring", "accent", 3, 34, 0.48), offset: [0, 0.15, 0], color: [[0, "accent"], [0.15, "primary"], [0.5, "#2456e0"], [1, "secondary"]], transparency: [[0, 0], [0.4, 0.2], [1, 1]] },
        { name: "Tilt", type: "mesh", mesh: "shock-ring", angles: [18, 0, 0], offset: [0, 1, 0], meshSize: [3, 0.6, 3], color: "#8b2ef5", brightness: 2, transparency: 1 },
        // L5 debris: dark basalt chunks and cyan crystal shards launched in a cone, falling hard.
        { name: "Basalt", generated: "shard", burst: 14, rate: 0, offset: [0, 0.5, 0], direction: "Top", lifetime: [0.65, 1.1], speed: [22, 36], spread: [40, 40], acceleration: [0, -55, 0], drag: 1.5, size: [[0, 1.8], [0.6, 1.2], [1, 0.3]], rotation: [0, 360], rotSpeed: [-360, 360], color: [[0, "#3a4a66"], [0.25, "#232a36"], [1, "#161a22"]], texture: "ember", lightEmission: 0, lightInfluence: 1 },
        { name: "Crystals", generated: "shard", burst: 12, rate: 0, offset: [0, 0.6, 0], direction: "Top", lifetime: [0.65, 1], speed: [25, 40], spread: [45, 45], acceleration: [0, -55, 0], drag: 1.5, size: [[0, 1.6], [0.6, 1.1], [1, 0.4]], rotation: [0, 360], rotSpeed: [-300, 300], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1 },
        // L6 restrained gold needle sparks cutting through the dome.
        STREAKS("Sparks", 18, [55, 85], { offset: core, lifetime: [0.35, 0.65], size: [[0, 0.9], [0.5, 0.5], [1, 0.05]], squash: [[0, -2], [1, -1]], color: [[0, "#fff6d6"], [1, "#d4b26f"]], drag: 5 }),
        // L7 runic crater: seven jagged cyan cracks flat on the ground at random angles, popping in over 0.06 s, holding 2 s and cooling
        // through sapphire to obsidian as they fade over 1.4 s.
        { name: "Cracks", generated: "bolt", burst: 7, rate: 0, offset: [0, 0.08, 0], direction: "Top", lifetime: [3.5, 3.5], speed: [0.01, 0.01], size: 20, rotation: [0, 360], orientation: "VelocityPerpendicular", transparency: [[0, 1], [0.017, 0.05], [0.6, 0.15], [1, 1]], color: [[0, "accent"], [0.05, "primary"], [0.3, "#2456e0"], [0.6, "#2a1a5c"], [1, "#0b0e11"]], texture: "spark", lightEmission: 1, zOffset: 0.1 },
        // L8 dark smoke rolling low along the ground, and gold embers drifting up.
        { name: "Smoke", generated: "smoke-puff", burst: 14, rate: 0, offset: [0, 0.8, 0], direction: "Top", lifetime: [1.2, 2.4], speed: [7, 13], spread: [82, 82], drag: 3.5, acceleration: [0, 1, 0], size: [[0, 4], [0.4, 9], [1, 11.5]], transparency: [[0, 1], [0.1, 0.45], [1, 1]], rotation: [0, 360], rotSpeed: [-30, 30], color: [[0, "#0e1117"], [1, "#2a213f"]], texture: "smoke-dense", lightEmission: 0, lightInfluence: 0.6, zOffset: -1 },
        { name: "Embers", generated: "dot", burst: 24, rate: 0, offset: [0, 1, 0], lifetime: [1.2, 2], speed: [2, 7], spread: [70, 70], direction: "Top", drag: 1.2, acceleration: [0, 3, 0], size: [[0, 0.45], [0.6, 0.3], [1, 0]], color: "#d4b26f", texture: "spark", lightEmission: 1 },
      ],
      lights: [{ name: "Blast", color: "primary", brightness: 0, range: 36, offset: [0, 3, 0], shadows: false }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh", volume: 0.6 },
        { t: 0, type: "tween", target: "Column", prop: "Width0", to: 0.4, duration: hit, easing: "Quad", direction: "In" },
        { t: 0, type: "tween", target: "Column", prop: "Width1", to: 0.4, duration: hit, easing: "Quad", direction: "In" },
        // The narrowed column flares into the vertical light lance, then goes out.
        { t: hit, type: "tween", target: "Column", prop: "Width0", to: 3.4, duration: 0.04, easing: "Quad", direction: "Out" },
        { t: hit, type: "tween", target: "Column", prop: "Width1", to: 1.2, duration: 0.04, easing: "Quad", direction: "Out" },
        { t: hit + 0.05, type: "tween", target: "Column", prop: "Width0", to: 0, duration: 0.13, easing: "Quad", direction: "In" },
        { t: hit + 0.05, type: "tween", target: "Column", prop: "Width1", to: 0, duration: 0.13, easing: "Quad", direction: "In" },
        { t: hit + 0.18, type: "disable", target: "Column" },
        { t: hit, type: "disable", target: "Inflow" },
        { t: hit, type: "sound", cue: "explosion" },
        { t: hit, type: "burst", target: "Core" },
        { t: hit, type: "burst", target: "Cracks" },
        { t: hit, type: "flash", target: "Blast", brightness: 4, duration: 0.45 },
        { t: hit, type: "shake", magnitude: 1.4, duration: 0.5, frequency: 16 },
        { t: peak, type: "burst", target: "Ring" },
        { t: peak, type: "burst", target: "Basalt" },
        { t: peak, type: "burst", target: "Crystals" },
        { t: peak, type: "burst", target: "Sparks" },
        { t: peak + 0.1, type: "burst", target: "Ring" },
        { t: peak, type: "tween", target: "Dome", prop: "Scale", to: 1, duration: 0 },
        { t: peak, type: "tween", target: "Dome", prop: "Transparency", to: 0.15, duration: 0.02 },
        { t: peak + 0.01, type: "tween", target: "Dome", prop: "Scale", to: 13, duration: 0.42, easing: "Exponential", direction: "Out" },
        { t: peak + 0.12, type: "tween", target: "Dome", prop: "Transparency", to: 1, duration: 0.3, easing: "Quad", direction: "In" },
        { t: peak, type: "tween", target: "Tilt", prop: "Scale", to: 1, duration: 0 },
        { t: peak, type: "tween", target: "Tilt", prop: "Transparency", to: 0.1, duration: 0.02 },
        { t: peak + 0.01, type: "tween", target: "Tilt", prop: "Scale", to: 11, duration: 0.48, easing: "Exponential", direction: "Out" },
        { t: peak + 0.15, type: "tween", target: "Tilt", prop: "Transparency", to: 1, duration: 0.33, easing: "Quad", direction: "In" },
        { t: 0.8, type: "burst", target: "Smoke" },
        { t: 0.8, type: "burst", target: "Embers" },
        { t: 1.1, type: "burst", target: "Embers", count: 10 },
      ],
    } satisfies PresetDef;
  })(),
  "muzzle-flash": {
    family: "combat",
    description: "Gun muzzle flash: a forward flash with a four-point star and a stretched flame cone, a spark cone, a smoke ring pushed out a beat later, a smoke wisp and a 60 ms light.",
    palette: { primary: "#ffd27a", secondary: "#ff8a2a", accent: WHITE },
    loop: false,
    duration: 0.5,
    emitters: [
      { ...FLASH("Flash", [[0, "accent"], [1, "primary"]], 1.6, 0.05), direction: "Front", orientation: "FacingCamera" },
      { name: "Sparks", burst: 6, rate: 0, direction: "Front", lifetime: [0.08, 0.15], speed: [20, 30], spread: [15, 15], size: [[0, 0.2], [1, 0]], color: "primary", texture: "spark", lightEmission: 1, orientation: "VelocityParallel" },
      { name: "Wisp", burst: 2, rate: 0, direction: "Front", lifetime: [0.4, 0.6], speed: [1, 2], size: [[0, 0.3], [1, 1]], transparency: [[0, 0.6], [1, 1]], color: "#9a9a9a", texture: "smoke", lightInfluence: 1 },
      GLINTS("Petals", 1, 2, { speed: [0, 0], lifetime: [0.04, 0.06], color: [[0, "accent"], [1, "primary"]], rotSpeed: [0, 0] }),
      { name: "Cone", burst: 2, rate: 0, direction: "Front", lifetime: [0.05, 0.08], speed: [8, 12], spread: [4, 4], size: [[0, 0.8], [1, 1.4]], squash: [[0, -2.5], [1, -1.5]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "secondary"]], texture: "fire", lightEmission: 1 },
      { name: "SmokeRing", burst: 1, rate: 0, direction: "Front", lifetime: [0.35, 0.5], speed: [3, 4], size: [[0, 0.4], [1, 1.6]], transparency: [[0, 0.5], [1, 1]], color: "#b0b0b0", texture: "shockwave", lightEmission: 0, lightInfluence: 1, orientation: "VelocityPerpendicular", drag: 3 },
    ],
    lights: [{ name: "Muzzle", color: "primary", brightness: 0, range: 12 }],
    timeline: [...burstAll(["Flash", "Petals", "Cone", "Sparks", "Wisp"]), { t: 0.02, type: "burst", target: "SmokeRing" }, { t: 0, type: "flash", target: "Muzzle", brightness: 4, duration: 0.06 }],
  },
  "magic-aura": {
    family: "magic",
    description: "Looping character aura: rising glow with long ribbon streaks, a soft inner glow, drifting sparkles, a rune swirl turning flat at the feet and a ground ring that pulses with the light. Use the palette to theme it.",
    palette: { primary: "#8f6bff", secondary: "#3bc6ff", accent: "#fbe3ff" },
    loop: true,
    duration: 0,
    size: [3, 5.5, 3],
    scalability: { low: 0.4, medium: 0.7, high: 1 },
    emitters: [
      ...AURA_BASE(24),
      { name: "Core", rate: 4, shape: "cylinder", shapeStyle: "Volume", direction: "Top", lifetime: [0.8, 1.2], speed: [0.3, 0.8], size: [[0, 2.4], [0.5, 3.2], [1, 2.4]], transparency: [[0, 1], [0.4, 0.7], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1, lockedToPart: true },
      { name: "Ribbons", rate: 8, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [0.6, 0.9], speed: [3, 5], spread: [6, 6], size: [[0, 0.35], [1, 0]], squash: [[0, -2.5], [1, -1]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "secondary"]], texture: "glow", lightEmission: 1, lightInfluence: 0, lockedToPart: true },
      { name: "Runes", rate: 0.8, offset: [0, -2.7, 0], direction: "Top", lifetime: [1.5, 1.5], speed: [0.01, 0.01], size: [[0, 4], [0.5, 4.6], [1, 4.2]], transparency: [[0, 1], [0.3, 0.5], [0.7, 0.5], [1, 1]], color: "secondary", texture: "vortex", lightEmission: 1, rotSpeed: [60, 80], orientation: "VelocityPerpendicular", lockedToPart: true },
      { ...RING("Base", "primary", 2, 5, 1.2), offset: [0, -2.6, 0] },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 1.2, range: 8, enabled: true }],
    timeline: [
      { t: 0, type: "burst", target: "Base", count: 1, every: 1.5 },
      { t: 0, type: "burst", target: "Sparkles", count: 4, every: 1.5 },
      { t: 0, type: "tween", target: "Glow", prop: "Brightness", to: 2, duration: 0.75, easing: "Sine", direction: "InOut", every: 1.5 },
    ],
  },
  "heal-pulse": {
    family: "magic",
    description: "Heal: a ground ring with an echo, a short column of light streaks, a soft body glow, green sparkles and leaves spiralling up, star glints, a highlight and a light pulse. For heals and buffs; follows the target.",
    palette: { primary: "#5dff8a", secondary: "#c8ffd6", accent: WHITE },
    loop: false,
    follow: true,
    duration: 1.4,
    size: [3, 5, 3],
    emitters: [
      { name: "Rise", burst: 24, rate: 0, shape: "cylinder", shapeStyle: "Volume", direction: "Top", lifetime: [0.8, 1.2], speed: [2, 4], size: [[0, 0.3], [0.5, 0.5], [1, 0]], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1, rotSpeed: [-90, 90] },
      RING("Ring", "primary", 1, 7, 0.6),
      { name: "Beams", rate: 30, enabled: true, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [0.3, 0.5], speed: [6, 9], size: [[0, 0.3], [1, 0]], squash: [[0, -2], [1, -2]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lightInfluence: 0, lockedToPart: true },
      { name: "Glow", burst: 3, rate: 0, shape: "cylinder", shapeStyle: "Volume", lifetime: [0.5, 0.8], speed: [0, 0.5], size: [[0, 2], [0.4, 3], [1, 2.5]], transparency: [[0, 1], [0.25, 0.5], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1 },
      { name: "Leaves", generated: "leaf", burst: 8, rate: 0, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [0.8, 1.2], speed: [2, 4], size: [[0, 0], [0.2, 0.5], [0.8, 0.45], [1, 0]], rotation: [0, 360], rotSpeed: [-180, 180], color: [[0, "secondary"], [1, "primary"]], texture: "spark", lightEmission: 0.6, lightInfluence: 0.4, drag: 1, acceleration: [0, 2, 0] },
      GLINTS("Glints", 8, 0.7, { shape: "cylinder", shapeStyle: "Volume", direction: "Top", speed: [1.5, 3], lifetime: [0.6, 1], color: [[0, "accent"], [1, "primary"]], acceleration: [0, 1.5, 0] }),
    ],
    lights: [{ name: "Pulse", color: "primary", brightness: 0, range: 10 }],
    timeline: [
      { t: 0, type: "sound", cue: "heal" },
      ...burstAll(["Ring", "Glow"]),
      { t: 0.05, type: "burst", target: "Rise" },
      { t: 0.1, type: "burst", target: "Leaves" },
      { t: 0.15, type: "burst", target: "Glints" },
      { t: 0.18, type: "burst", target: "Ring" },
      { t: 0.4, type: "disable", target: "Beams" },
      { t: 0, type: "flash", target: "Pulse", brightness: 2, duration: 0.6 },
      { t: 0, type: "highlight", color: "primary", duration: 0.5 },
    ],
  },
  portal: {
    family: "magic",
    description: "Looping vertical portal: an inward swirl on a disc, motes pulled in from outside, swirling inner mist, sparks spitting off the rim, a turning core, and a ring that ripples out with the light's pulse.",
    palette: { primary: "#b05cff", secondary: "#45d0ff", accent: WHITE },
    loop: true,
    duration: 0,
    size: [8, 0.2, 8],
    orient: [90, 0, 0],
    scalability: { low: 0.4, medium: 0.7, high: 1 },
    emitters: [
      { name: "Swirl", rate: 40, shape: "disc", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.6, 0.9], speed: [3, 5], size: [[0, 0.6], [1, 0.1]], transparency: [[0, 0.8], [0.3, 0.1], [1, 0.6]], color: [[0, "secondary"], [1, "primary"]], texture: "glow", lightEmission: 1, lockedToPart: true, rotSpeed: [90, 180] },
      { name: "Core", rate: 4, lifetime: [1, 1.2], speed: [0, 0], size: [[0, 3], [0.5, 4.2], [1, 3]], transparency: [[0, 1], [0.3, 0.35], [1, 1]], color: "primary", texture: "vortex", lightEmission: 1, rotSpeed: [60, 120], lockedToPart: true },
      { name: "Mist", rate: 4, shape: "disc", shapeStyle: "Volume", lifetime: [1.2, 1.8], speed: [0.3, 0.6], size: [[0, 3], [1, 4.5]], transparency: [[0, 1], [0.3, 0.7], [1, 1]], color: "secondary", texture: "smoke", lightEmission: 0.5, lightInfluence: 0.3, rotation: [0, 360], rotSpeed: [40, 80], zOffset: -0.5, lockedToPart: true },
      { name: "Rim", generated: "dot", rate: 24, shape: "disc", shapeStyle: "Surface", shapeInOut: "Outward", lifetime: [0.3, 0.5], speed: [1, 2], size: [[0, 0.3], [1, 0]], color: [[0, "accent"], [1, "secondary"]], texture: "spark", lightEmission: 1, drag: 2 },
      { name: "Motes", generated: "dot", rate: 10, shape: "disc", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.6, 0.8], speed: [5, 8], size: [[0, 0.25], [1, 0]], squash: [[0, -1.5], [1, -2]], orientation: "VelocityParallel", color: [[0, "secondary"], [1, "accent"]], texture: "spark", lightEmission: 1 },
      RING("Pulse", "primary", 4, 9, 0.7, false),
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 1.5, range: 14, enabled: true }],
    timeline: [
      { t: 0, type: "tween", target: "Glow", prop: "Brightness", to: 2.4, duration: 0.6, easing: "Sine", direction: "InOut", every: 1.2 },
      { t: 0.6, type: "burst", target: "Pulse", count: 1, every: 1.2 },
    ],
  },
  fireball: {
    family: "magic",
    description: "Projectile fireball loop: a flame core inside a hot halo, a fiery ribbon trail, ember and spark streaks left behind, smoke and a flickering moving light. Fly it with VfxPlayer.projectile (impact on arrival) or attach it to a projectile part.",
    palette: { primary: "#ffb23a", secondary: "#ff3d12", accent: "#fff1c4" },
    loop: true,
    duration: 0,
    size: [1, 1, 1],
    emitters: [
      { name: "Core", generated: "flame", rate: 40, lifetime: [0.2, 0.35], speed: [0.5, 1], spread: [180, 180], size: [[0, 1.6], [1, 0.2]], color: [[0, "accent"], [0.4, "primary"], [1, "secondary"]], texture: "fire", lightEmission: 1, rotSpeed: [-200, 200], rotation: [0, 360] },
      { name: "Embers", rate: 15, lifetime: [0.4, 0.7], speed: [1, 3], spread: [180, 180], size: [[0, 0.25], [1, 0]], color: "primary", texture: "ember", lightEmission: 1, acceleration: [0, 2, 0] },
      { name: "Smoke", rate: 8, lifetime: [0.6, 1], speed: [0.5, 1], size: [[0, 0.8], [1, 2.2]], transparency: [[0, 0.5], [1, 1]], color: "#3d3530", texture: "smoke", lightInfluence: 1, zOffset: -0.5 },
      { name: "Halo", rate: 6, lifetime: [0.2, 0.3], speed: [0, 0], size: [[0, 3], [1, 3.6]], transparency: [[0, 0.5], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1, lockedToPart: true },
      { name: "Trail", type: "trail", from: [0, 0.6, 0], to: [0, -0.6, 0], trailLifetime: 0.3, minLength: 0.05, widthScale: [[0, 1], [1, 0]], transparency: [[0, 0.2], [1, 1]], color: [[0, "accent"], [0.4, "primary"], [1, "secondary"]], lightEmission: 1, enabled: true },
      STREAKS("Sparks", 0, [3, 7], { rate: 12, lifetime: [0.2, 0.4], size: [[0, 0.2], [1, 0]] }),
    ],
    lights: [{ name: "Light", color: "primary", brightness: 2, range: 10, enabled: true }],
    timeline: [{ t: 0, type: "flicker", target: "Light", amount: 0.3, every: 0.08 }],
  },
  "lightning-strike": {
    family: "magic",
    description: "Sky-to-ground lightning: a flickering jittered bolt with a side branch, a white impact flash, sparks in two strikes, ground crackle, a ring, a dust burst, a huge light flash and shake.",
    palette: { primary: "#bfe3ff", secondary: "#6aa8ff", accent: WHITE },
    loop: false,
    duration: 1,
    cullDistance: 800,
    emitters: [
      { name: "Bolt", type: "beam", from: [0, 40, 0], to: [0, 0, 0], width: [0.7, 0.35], segments: 14, curve: [6, -6], color: [[0, "accent"], [1, "primary"]], transparency: [[0, 0], [1, 0.1]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "Sparks", burst: 25, rate: 0, lifetime: [0.3, 0.6], speed: [14, 24], spread: [70, 70], direction: "Top", size: [[0, 0.4], [1, 0]], color: [[0, "accent"], [1, "secondary"]], texture: "spark", lightEmission: 1, acceleration: [0, -30, 0] },
      RING("Ring", "primary", 1, 12, 0.35),
      { name: "Branch", type: "beam", from: [0, 30, 0], to: [4, 12, 1.5], width: [0.35, 0.05], segments: 10, curve: [3, -3], color: [[0, "accent"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: false },
      { ...FLASH("Impact", [[0, "accent"], [1, "primary"]], 6, 0.15), offset: [0, 1, 0] },
      { name: "Dust", generated: "smoke-puff", burst: 8, rate: 0, direction: "Top", lifetime: [0.6, 0.9], speed: [5, 9], spread: [80, 80], size: [[0, 1.2], [1, 3]], transparency: [[0, 1], [0.2, 0.5], [1, 1]], color: "#5a5f6a", texture: "smoke", lightInfluence: 1, rotation: [0, 360], drag: 3, zOffset: -0.5 },
      STREAKS("Crackle", 10, [8, 14], { direction: "Top", spread: [85, 85], lifetime: [0.1, 0.25], color: "accent" }),
    ],
    lights: [{ name: "Flash", color: "accent", brightness: 0, range: 40, offset: [0, 6, 0] }],
    timeline: [
      { t: 0, type: "sound", cue: "thunder" },
      { t: 0, type: "enable", target: "Bolt" },
      { t: 0, type: "jitter", target: "Bolt", amount: 8, duration: 0.3, frequency: 20 },
      { t: 0.02, type: "enable", target: "Branch" },
      { t: 0.02, type: "jitter", target: "Branch", amount: 4, duration: 0.12, frequency: 24 },
      { t: 0.06, type: "disable", target: "Bolt" },
      { t: 0.1, type: "enable", target: "Bolt" },
      { t: 0.12, type: "disable", target: "Branch" },
      { t: 0.28, type: "disable", target: "Bolt" },
      ...burstAll(["Impact", "Sparks", "Ring"]),
      { t: 0.03, type: "burst", target: "Dust" },
      { t: 0.1, type: "burst", target: "Sparks", count: 10 },
      { t: 0.1, type: "burst", target: "Crackle" },
      { t: 0, type: "flash", target: "Flash", brightness: 8, duration: 0.3 },
      { t: 0, type: "shake", magnitude: 0.8, duration: 0.35, frequency: 24 },
    ],
  },
  "ice-shatter": {
    family: "magic",
    description: "Freeze break: a cold flash, stretched ice shards and a few big tumbling chunks, star glints, cold mist a beat later, a frost ring with an echo and a chill light.",
    palette: { primary: "#bff1ff", secondary: "#6cc8ff", accent: WHITE },
    loop: false,
    duration: 1.3,
    emitters: [
      { name: "Shards", generated: "shard", burst: 16, rate: 0, lifetime: [0.6, 1], speed: [12, 22], spread: [180, 180], size: [[0, 0.5], [1, 0.3]], squash: [[0, -1.5], [1, -1.5]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 0.4, lightInfluence: 0.6, acceleration: [0, -45, 0] },
      { name: "Mist", burst: 8, rate: 0, lifetime: [0.8, 1.2], speed: [2, 4], spread: [180, 180], size: [[0, 1.5], [1, 4]], transparency: [[0, 0.4], [1, 1]], color: "secondary", texture: "smoke", lightInfluence: 0.6, zOffset: -0.5 },
      RING("Frost", "primary", 1, 9, 0.5),
      FLASH("Flash", [[0, "accent"], [1, "primary"]], 3.5, 0.1),
      { name: "Chunks", generated: "shard", burst: 5, rate: 0, lifetime: [0.8, 1.1], speed: [6, 12], spread: [180, 180], size: [[0, 1.1], [1, 0.8]], rotation: [0, 360], rotSpeed: [-240, 240], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 0.3, lightInfluence: 0.7, acceleration: [0, -50, 0] },
      GLINTS("Glints", 8, 0.6, { speed: [4, 10], lifetime: [0.4, 0.8] }),
    ],
    lights: [{ name: "Chill", color: "primary", brightness: 0, range: 12 }],
    timeline: [
      { t: 0, type: "sound", cue: "ice-shatter" },
      ...burstAll(["Flash", "Shards", "Chunks", "Frost"]),
      { t: 0.04, type: "burst", target: "Mist" },
      { t: 0.05, type: "burst", target: "Glints" },
      { t: 0.12, type: "burst", target: "Frost" },
      { t: 0, type: "flash", target: "Chill", brightness: 2, duration: 0.3 },
    ],
  },
  "poison-cloud": {
    family: "magic",
    description: "Looping toxic cloud: swelling puffs over a low ground haze, rising bubbles that pop in small rings, drifting spores and a sickly flickering light; size it with scale.",
    palette: { primary: "#7dff4d", secondary: "#9b4dff", accent: "#e6ffd0" },
    loop: true,
    duration: 0,
    size: [8, 3, 8],
    scalability: { low: 0.4, medium: 0.7, high: 1 },
    emitters: [
      { name: "Cloud", generated: "smoke-puff", rate: 10, shape: "sphere", shapeStyle: "Volume", lifetime: [2.5, 3.5], speed: [0.3, 0.8], spread: [180, 180], size: [[0, 2], [1, 4]], transparency: [[0, 1], [0.3, 0.55], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "smoke", lightEmission: 0.2, lightInfluence: 0.7, rotSpeed: [-30, 30], rotation: [0, 360] },
      { name: "Bubbles", rate: 6, shape: "box", lifetime: [1, 1.6], speed: [1, 2], direction: "Top", size: [[0, 0.2], [0.8, 0.35], [1, 0]], color: "accent", texture: "glow", lightEmission: 0.6 },
      { name: "Haze", generated: "smoke-puff", rate: 3, shape: "box", direction: "Top", lifetime: [3, 4], speed: [0.1, 0.3], size: [[0, 4], [1, 6]], transparency: [[0, 1], [0.3, 0.75], [1, 1]], color: "secondary", texture: "smoke", lightEmission: 0.1, lightInfluence: 0.8, rotation: [0, 360], rotSpeed: [-15, 15], zOffset: -1 },
      { ...RING("Pops", "accent", 0.2, 1.2, 0.25, false), shape: "box" },
      { name: "Spores", rate: 8, shape: "sphere", shapeStyle: "Volume", lifetime: [1.5, 2.5], speed: [0.2, 0.6], spread: [180, 180], size: [[0, 0], [0.3, 0.15], [1, 0]], color: "accent", texture: "glow", lightEmission: 1, lightInfluence: 0 },
    ],
    lights: [{ name: "Sick", color: "primary", brightness: 0.8, range: 12, enabled: true }],
    timeline: [
      { t: 0, type: "flicker", target: "Sick", amount: 0.15, every: 0.3 },
      { t: 0.2, type: "burst", target: "Pops", count: 2, every: 0.7 },
    ],
  },
  "energy-beam": {
    family: "scifi",
    description: "Looping laser between the root and options.to: core beam, glow beam, a source glow with a flare, spark streaks splashing where it lands with a hot glow and drifting smoke there (they follow options.to) and a flickering light.",
    palette: { primary: "#4dfcff", secondary: "#2a6bff", accent: WHITE },
    loop: true,
    duration: 0,
    emitters: [
      { name: "CoreBeam", type: "beam", from: [0, 0, 0], to: [0, 0, -20], width: [0.35, 0.35], segments: 2, color: "accent", lightEmission: 1, faceCamera: true, followTarget: true, enabled: true },
      { name: "GlowBeam", type: "beam", from: [0, 0, 0], to: [0, 0, -20], width: [1.4, 1.4], segments: 2, color: "primary", transparency: 0.55, lightEmission: 1, faceCamera: true, followTarget: true, enabled: true },
      { name: "Source", rate: 20, lifetime: [0.2, 0.3], speed: [2, 4], spread: [180, 180], size: [[0, 0.5], [1, 0]], color: "primary", texture: "glow", lightEmission: 1 },
      { name: "Impact", generated: "dot", rate: 24, offset: [0, 0, -20], followTarget: true, lifetime: [0.15, 0.3], speed: [5, 10], spread: [180, 180], size: [[0, 0.35], [1, 0]], squash: [[0, -1.2], [1, -0.3]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 5 },
      { name: "Flare", rate: 8, lifetime: [0.1, 0.18], speed: [0, 0], size: [[0, 1.8], [1, 2.4]], transparency: [[0, 0.3], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: 0.5 },
      { name: "Scorch", rate: 8, offset: [0, 0, -20], followTarget: true, lifetime: [0.15, 0.25], speed: [0, 0], size: [[0, 2.2], [1, 3]], transparency: [[0, 0.35], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0 },
      { name: "Haze", rate: 3, offset: [0, 0, -20], followTarget: true, lifetime: [0.6, 0.9], speed: [1, 2], spread: [180, 180], size: [[0, 1], [1, 2.5]], transparency: [[0, 0.6], [1, 1]], color: "#4a4e58", texture: "smoke", lightInfluence: 1, rotation: [0, 360], zOffset: -0.5 },
    ],
    lights: [{ name: "Light", color: "primary", brightness: 2, range: 10, enabled: true }],
    timeline: [{ t: 0, type: "flicker", target: "Light", amount: 0.15, every: 0.05 }],
  },
  teleport: {
    family: "scifi",
    description: "Teleport out/in: energy pulled in, then a light column with a glyph turning flat at the feet, a ground ring, a flash and a highlight on the target, sparks rising, and a second flash and ring as the column cuts out.",
    palette: { primary: "#5ef0ff", secondary: "#2f7dff", accent: WHITE },
    loop: false,
    follow: true,
    duration: 1.1,
    size: [3, 6, 3],
    emitters: [
      { name: "Column", rate: 60, enabled: true, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [0.4, 0.6], speed: [6, 10], size: [[0, 0.5], [1, 0]], squash: [[0, -2], [1, -2]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lockedToPart: true },
      RING("Ring", "primary", 1, 8, 0.5),
      FLASH("Flash", "accent", 6, 0.2),
      { name: "Gather", generated: "dot", burst: 20, rate: 0, shape: "sphere", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.2, 0.3], speed: [8, 12], size: [[0, 0.3], [1, 0.05]], squash: [[0, -2], [1, -1]], orientation: "VelocityParallel", color: [[0, "secondary"], [1, "accent"]], texture: "spark", lightEmission: 1 },
      STREAKS("Rise", 16, [6, 12], { shape: "cylinder", shapeStyle: "Volume", direction: "Top", spread: [10, 10], lifetime: [0.4, 0.7], drag: 2 }),
      { name: "Glyph", burst: 1, rate: 0, offset: [0, -2.9, 0], direction: "Top", lifetime: [0.9, 0.9], speed: [0.01, 0.01], size: [[0, 1], [0.3, 5], [1, 5.5]], transparency: [[0, 0.2], [0.7, 0.5], [1, 1]], color: "primary", texture: "vortex", lightEmission: 1, rotSpeed: [180, 240], orientation: "VelocityPerpendicular" },
    ],
    lights: [{ name: "Light", color: "primary", brightness: 0, range: 14 }],
    timeline: [
      ...burstAll(["Gather", "Ring", "Flash", "Glyph"]),
      { t: 0.2, type: "burst", target: "Rise" },
      { t: 0.6, type: "disable", target: "Column" },
      { t: 0.6, type: "burst", target: "Flash", count: 1 },
      { t: 0.6, type: "burst", target: "Ring", count: 1 },
      { t: 0, type: "flash", target: "Light", brightness: 4, duration: 0.6 },
      { t: 0, type: "highlight", color: "primary", duration: 0.6 },
    ],
  },
  "shield-bubble": {
    family: "scifi",
    description: "Looping ForceField sphere: a flash as it forms, surface sparkles, motes drifting inside, a ring rippling over its edge and a breathing pulse with a soft light.",
    palette: { primary: "#59c8ff", secondary: "#bdf0ff", accent: WHITE },
    loop: true,
    duration: 0,
    size: [7, 7, 7],
    emitters: [
      { name: "Shell", type: "shell", shellShape: "Ball", material: "ForceField", shellSize: [7, 7, 7], color: "primary", transparency: 0.1 },
      { name: "Glints", rate: 18, shape: "sphere", shapeStyle: "Surface", lifetime: [0.6, 1], speed: [0, 0], size: [[0, 0], [0.4, 0.4], [1, 0]], color: "accent", texture: "spark", lightEmission: 1, lockedToPart: true },
      { name: "Motes", rate: 6, shape: "sphere", shapeStyle: "Volume", lifetime: [1.5, 2.5], speed: [0.3, 0.8], spread: [180, 180], size: [[0, 0], [0.3, 0.2], [1, 0]], color: "secondary", texture: "glow", lightEmission: 1, lightInfluence: 0, lockedToPart: true },
      RING("Ripple", "primary", 6.6, 7.8, 0.5, false),
      FLASH("Form", "accent", 7, 0.2),
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 0.8, range: 10, enabled: true }],
    timeline: [
      { t: 0, type: "sound", cue: "shield-up" },
      { t: 0, type: "burst", target: "Form" },
      { t: 0, type: "tween", target: "Shell", prop: "Transparency", to: 0.4, duration: 0.8, easing: "Sine", direction: "InOut", every: 1.6 },
      { t: 0.8, type: "burst", target: "Ripple", count: 1, every: 1.6 },
      { t: 0, type: "tween", target: "Glow", prop: "Brightness", to: 1.4, duration: 0.8, easing: "Sine", direction: "InOut", every: 1.6 },
    ],
  },
  campfire: {
    family: "environment",
    description: "Looping campfire: a hot glow at the base, layered flames with fast thin tongues, rising embers, sparks that pop out now and then, a smoke column and a flickering warm light.",
    palette: { primary: "#ffa23a", secondary: "#ff5a1a", accent: "#ffe6a8" },
    loop: true,
    duration: 0,
    size: [1.6, 0.4, 1.6],
    scalability: { low: 0.5, medium: 0.8, high: 1 },
    emitters: [
      { name: "Flames", generated: "flame", rate: 18, shape: "box", direction: "Top", lifetime: [0.7, 1.1], speed: [2, 3.5], spread: [8, 8], size: [[0, 1.4], [0.6, 1], [1, 0]], transparency: [[0, 0.2], [1, 1]], color: [[0, "accent"], [0.4, "primary"], [1, "secondary"]], texture: "fire", lightEmission: 0.9, rotation: [0, 360], rotSpeed: [-40, 40] },
      { name: "Embers", rate: 6, shape: "box", direction: "Top", lifetime: [1.2, 2], speed: [3, 6], spread: [25, 25], size: [[0, 0.15], [1, 0]], color: "primary", texture: "ember", lightEmission: 1, acceleration: [0, 2, 0], drag: 1, windAffectsDrag: true },
      { name: "Smoke", rate: 4, offset: [0, 2.5, 0], direction: "Top", lifetime: [3, 4], speed: [2, 3], spread: [10, 10], size: [[0, 1], [1, 4]], transparency: [[0, 0.6], [1, 1]], color: "#5a5550", texture: "smoke", lightInfluence: 1, rotSpeed: [-20, 20], rotation: [0, 360], drag: 0.4, acceleration: [0, 0.6, 0], windAffectsDrag: true },
      { name: "Core", rate: 4, shape: "box", lifetime: [0.5, 0.8], speed: [0, 0.3], size: [[0, 2], [0.5, 2.6], [1, 2]], transparency: [[0, 1], [0.3, 0.55], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1 },
      { name: "Licks", rate: 10, shape: "box", direction: "Top", lifetime: [0.25, 0.4], speed: [4, 6], spread: [12, 12], size: [[0, 0.45], [1, 0]], squash: [[0, -1], [1, -2]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "fire", lightEmission: 1 },
      STREAKS("Pops", 0, [6, 10], { direction: "Top", spread: [35, 35], lifetime: [0.4, 0.8], size: [[0, 0.15], [1, 0]], color: [[0, "accent"], [1, "primary"]], acceleration: [0, -10, 0], drag: 1 }),
    ],
    lights: [{ name: "Fire", color: "primary", brightness: 1.6, range: 16, enabled: true, offset: [0, 1.5, 0] }],
    timeline: [
      { t: 0, type: "flicker", target: "Fire", amount: 0.35, every: 0.12 },
      { t: 0.7, type: "burst", target: "Pops", count: 4, every: 1.3 },
    ],
  },
  rain: {
    family: "environment",
    description: "Looping rain volume (60x60 studs, 30 studs up): streaked drops, splashes and ripple rings where they land, and a low mist; move it with the camera or scale it to the map.",
    palette: { primary: "#c8d8ec", secondary: "#9fb3cc", accent: WHITE },
    loop: true,
    duration: 0,
    size: [60, 1, 60],
    cullDistance: 0,
    scalability: { low: 0.3, medium: 0.6, high: 1 },
    emitters: [
      { name: "Drops", rate: 250, shape: "box", offset: [0, 30, 0], direction: "Bottom", lifetime: [0.9, 1.1], speed: [60, 70], size: 0.08, squash: -3, orientation: "VelocityParallel", transparency: [[0, 1], [0.08, 0.45], [0.85, 0.45], [1, 1]], color: "primary", texture: "spark", lightEmission: 0.1, lightInfluence: 1, drag: 2, acceleration: [0, -90, 0], windAffectsDrag: true },
      { name: "Splash", rate: 60, shape: "box", direction: "Top", lifetime: [0.12, 0.2], speed: [3, 6], spread: [35, 35], size: [[0, 0.15], [1, 0.3]], transparency: [[0, 0.3], [1, 1]], color: "primary", texture: "spark", lightEmission: 0.1, lightInfluence: 1, acceleration: [0, -30, 0] },
      { name: "Ripples", rate: 30, shape: "box", direction: "Top", lifetime: [0.3, 0.4], speed: [0.01, 0.01], size: [[0, 0.1], [1, 1.2]], transparency: [[0, 0.4], [1, 1]], color: "primary", texture: "shockwave", lightEmission: 0.1, lightInfluence: 1, orientation: "VelocityPerpendicular" },
      { name: "Mist", rate: 1.5, shape: "box", direction: "Top", lifetime: [4, 5], speed: [0.2, 0.5], size: [[0, 6], [1, 8]], transparency: [[0, 1], [0.4, 0.85], [1, 1]], color: "secondary", texture: "smoke", lightInfluence: 1, rotation: [0, 360], drag: 1, windAffectsDrag: true },
    ],
  },
  snow: {
    family: "environment",
    description: "Looping snowfall volume: drifting flakes, a few big soft flakes close to the eye in a cooler shadowed tone (depth), and tiny glints catching the light, all carried by the wind.",
    palette: { primary: WHITE, secondary: "#b4c4e0", accent: WHITE },
    loop: true,
    duration: 0,
    size: [60, 1, 60],
    cullDistance: 0,
    scalability: { low: 0.3, medium: 0.6, high: 1 },
    emitters: [
      { name: "Flakes", rate: 50, shape: "box", direction: "Bottom", lifetime: [5, 7], speed: [4, 6], spread: [15, 15], size: [[0, 0.3], [1, 0.25]], transparency: [[0, 1], [0.08, 0.1], [0.9, 0.1], [1, 1]], color: "primary", texture: "glow", lightInfluence: 1, rotSpeed: [-60, 60], acceleration: [1, 0, 0.5], drag: 0.5, windAffectsDrag: true },
      { name: "Drift", rate: 4, shape: "box", direction: "Bottom", lifetime: [5, 7], speed: [3, 5], spread: [20, 20], size: [[0, 0.6], [1, 0.5]], transparency: [[0, 1], [0.1, 0.4], [0.9, 0.4], [1, 1]], color: "secondary", texture: "glow", lightInfluence: 1, rotSpeed: [-40, 40], acceleration: [1.5, 0, 0.5], drag: 0.5, windAffectsDrag: true },
      { name: "Glints", rate: 5, shape: "box", direction: "Bottom", lifetime: [1.5, 2.5], speed: [3, 4], spread: [15, 15], size: [[0, 0], [0.5, 0.15], [1, 0]], color: "accent", texture: "spark", lightEmission: 0.6, lightInfluence: 0.6, drag: 0.5, windAffectsDrag: true },
    ],
  },
  fireflies: {
    family: "environment",
    description: "Looping fireflies that fade in and out inside a 20-stud sphere, a few quick bright blinks, soft out-of-focus glows and drifting pollen.",
    palette: { primary: "#e6ff6a", secondary: "#9bff4d", accent: WHITE },
    loop: true,
    duration: 0,
    size: [20, 8, 20],
    emitters: [
      { name: "Flies", rate: 4, shape: "sphere", shapeStyle: "Volume", lifetime: [4, 6], speed: [0.3, 0.8], spread: [180, 180], size: [[0, 0], [0.2, 0.25], [0.8, 0.25], [1, 0]], transparency: [[0, 1], [0.3, 0], [0.7, 0], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "glow", lightEmission: 1, lightInfluence: 0, drag: 0.5 },
      { name: "Blink", rate: 3, shape: "sphere", shapeStyle: "Volume", lifetime: [0.4, 0.7], speed: [0.2, 0.5], spread: [180, 180], size: [[0, 0], [0.3, 0.35], [1, 0]], transparency: [[0, 1], [0.3, 0], [1, 1]], color: "accent", texture: "glow", lightEmission: 1, lightInfluence: 0 },
      { name: "Haze", rate: 1, shape: "sphere", shapeStyle: "Volume", lifetime: [3, 4], speed: [0.1, 0.3], spread: [180, 180], size: 1.6, transparency: [[0, 1], [0.4, 0.85], [0.6, 0.85], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0 },
      { name: "Pollen", rate: 6, shape: "sphere", shapeStyle: "Volume", lifetime: [3, 5], speed: [0.1, 0.4], spread: [180, 180], size: [[0, 0], [0.3, 0.08], [1, 0]], color: "secondary", texture: "spark", lightEmission: 0.5, lightInfluence: 0.5, drag: 0.5 },
    ],
  },
  storm: {
    family: "environment",
    description: "Looping storm: heavy rain splashing on the ground, wind-blown dust and leaves, and periodic lightning: a distant jittered bolt, a double flash and a distant shake.",
    palette: { primary: "#b8c6dc", secondary: "#6b7486", accent: WHITE },
    loop: true,
    duration: 0,
    size: [70, 1, 70],
    cullDistance: 0,
    scalability: { low: 0.3, medium: 0.6, high: 1 },
    emitters: [
      { name: "Rain", rate: 220, shape: "box", offset: [0, 30, 0], direction: "Bottom", lifetime: [0.8, 1], speed: [70, 85], spread: [8, 8], size: 0.09, squash: -3.5, orientation: "VelocityParallel", transparency: [[0, 1], [0.08, 0.4], [0.85, 0.4], [1, 1]], color: "primary", texture: "spark", lightEmission: 0.1, lightInfluence: 1, acceleration: [8, -105, 0], drag: 2, windAffectsDrag: true },
      { name: "Wind", rate: 6, shape: "box", offset: [0, 3, 0], direction: "Right", lifetime: [2, 3], speed: [18, 26], spread: [10, 10], size: [[0, 3], [1, 6]], transparency: [[0, 1], [0.3, 0.75], [1, 1]], color: "secondary", texture: "smoke", lightInfluence: 1, drag: 0.3, windAffectsDrag: true },
      { name: "Splash", rate: 50, shape: "box", direction: "Top", lifetime: [0.12, 0.2], speed: [3, 6], spread: [35, 35], size: [[0, 0.15], [1, 0.3]], transparency: [[0, 0.3], [1, 1]], color: "primary", texture: "spark", lightEmission: 0.1, lightInfluence: 1, acceleration: [0, -30, 0] },
      { name: "Leaves", generated: "leaf", rate: 4, shape: "box", offset: [0, 3, 0], direction: "Right", lifetime: [2, 3], speed: [14, 22], spread: [15, 15], size: 0.5, rotation: [0, 360], rotSpeed: [-400, 400], color: "#6b5a3a", texture: "spark", lightInfluence: 1, acceleration: [0, -2, 0], drag: 0.5, windAffectsDrag: true },
      { name: "Bolt", type: "beam", from: [-20, 45, -25], to: [-14, 0, -28], width: [0.8, 0.4], segments: 12, curve: [5, -5], color: [[0, "accent"], [1, "primary"]], lightEmission: 1, faceCamera: true, enabled: false },
    ],
    lights: [{ name: "Lightning", color: "accent", brightness: 0, range: 60, offset: [0, 40, 0] }],
    timeline: [
      { t: 1.5, type: "enable", target: "Bolt", every: 5 },
      { t: 1.5, type: "jitter", target: "Bolt", amount: 6, duration: 0.2, frequency: 20, every: 5 },
      { t: 1.62, type: "disable", target: "Bolt", every: 5 },
      { t: 1.5, type: "flash", target: "Lightning", brightness: 10, duration: 0.25, every: 5 },
      { t: 1.75, type: "flash", target: "Lightning", brightness: 6, duration: 0.15, every: 5 },
      { t: 1.5, type: "shake", magnitude: 0.15, duration: 0.4, frequency: 10, every: 5, minQuality: "medium" },
    ],
  },
  "cash-burst": {
    family: "reward",
    description: "Money pickup: a flash, a fountain of spinning gold coins with a second toss a beat later, glints and star sparkles, a ring flash and warm light.",
    palette: { primary: "#ffd84a", secondary: "#ff9f1a", accent: WHITE },
    loop: false,
    duration: 1.4,
    emitters: [
      { name: "Coins", generated: "dot", burst: 16, rate: 0, direction: "Top", lifetime: [0.9, 1.2], speed: [14, 22], spread: [35, 35], size: [[0, 0.6], [0.8, 0.5], [1, 0]], squash: [[0, 0], [0.25, 2.5], [0.5, 0], [0.75, 2.5], [1, 0]], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 0.6, rotSpeed: [-300, 300], acceleration: [0, -45, 0] },
      { name: "Glints", burst: 12, rate: 0, direction: "Top", lifetime: [0.6, 1], speed: [3, 6], spread: [180, 180], size: [[0, 0.3], [0.5, 0.5], [1, 0]], color: "accent", texture: "spark", lightEmission: 1, rotSpeed: [-180, 180] },
      RING("Ring", "primary", 0.5, 6, 0.35, false),
      FLASH("Flash", [[0, "accent"], [1, "primary"]], 2.5, 0.1),
      GLINTS("Stars", 4, 1, { speed: [4, 8] }),
    ],
    lights: [{ name: "Light", color: "primary", brightness: 0, range: 10 }],
    timeline: [
      { t: 0, type: "sound", cue: "coin" },
      ...burstAll(["Flash", "Coins", "Glints", "Ring"]),
      { t: 0.05, type: "burst", target: "Stars" },
      { t: 0.08, type: "burst", target: "Coins", count: 6 },
      { t: 0, type: "flash", target: "Light", brightness: 2.5, duration: 0.4 },
    ],
  },
  "level-up": {
    family: "reward",
    description: "Level-up: a flash, a rising light column with streaks shooting up, a star burst, a ground ring with an echo, a crown ring above the head, glints, a highlight and a tiny shake.",
    palette: { primary: "#ffe14a", secondary: "#ffa51a", accent: WHITE },
    loop: false,
    follow: true,
    duration: 1.6,
    size: [3, 6, 3],
    emitters: [
      { name: "Column", rate: 80, enabled: true, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [0.5, 0.8], speed: [8, 12], size: [[0, 0.5], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lockedToPart: true },
      { name: "Stars", generated: "star", burst: 20, rate: 0, offset: [0, 2.5, 0], lifetime: [0.8, 1.2], speed: [6, 12], spread: [180, 180], size: [[0, 0.6], [0.5, 0.8], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, rotSpeed: [-200, 200], drag: 3 },
      RING("Ring", "primary", 1, 9, 0.5),
      { ...FLASH("Burst", [[0, "accent"], [1, "primary"]], 5, 0.15), offset: [0, 1, 0] },
      STREAKS("Rise", 18, [8, 14], { shape: "cylinder", shapeStyle: "Volume", direction: "Top", spread: [8, 8], lifetime: [0.5, 0.8], drag: 1 }),
      { ...RING("Halo", "accent", 1, 4, 0.6), offset: [0, 3.6, 0] },
      GLINTS("Glints", 8, 0.8, { offset: [0, 2.5, 0], speed: [4, 9] }),
    ],
    lights: [{ name: "Light", color: "primary", brightness: 0, range: 14, offset: [0, 3, 0] }],
    timeline: [
      { t: 0, type: "sound", cue: "level-up" },
      ...burstAll(["Burst", "Stars", "Ring"]),
      { t: 0.1, type: "burst", target: "Rise" },
      { t: 0.2, type: "burst", target: "Ring" },
      { t: 0.3, type: "burst", target: "Glints" },
      { t: 0.4, type: "burst", target: "Halo" },
      { t: 0.5, type: "disable", target: "Column" },
      { t: 0, type: "flash", target: "Light", brightness: 3, duration: 0.8 },
      { t: 0, type: "highlight", color: "primary", duration: 0.7 },
      { t: 0, type: "shake", magnitude: 0.12, duration: 0.2, frequency: 20, minQuality: "medium" },
    ],
  },
  confetti: {
    family: "reward",
    description: "Celebration: a pop flash, confetti in four colors with flutter (Squash) and drag in two waves, long streamers and glitter.",
    palette: { primary: "#ff4d8d", secondary: "#4dd2ff", accent: "#ffe14a" },
    loop: false,
    duration: 2.6,
    emitters: [
      ...["primary", "secondary", "accent", "#7dff6a"].map((c, i) => ({
        name: `Confetti${i + 1}`,
        burst: 15,
        rate: 0,
        direction: "Top" as const,
        lifetime: [2, 2.5] as [number, number],
        speed: [18, 28] as [number, number],
        spread: [30, 30] as [number, number],
        size: 0.35,
        squash: [
          [0, -0.6],
          [0.5, 0.6],
          [1, -0.6],
        ] as Array<[number, number]>,
        rotSpeed: [-400, 400] as [number, number],
        rotation: [0, 360] as [number, number],
        color: c,
        texture: "spark",
        lightInfluence: 1,
        acceleration: [0, -20, 0] as Vec3,
        drag: 2.5,
      })),
      FLASH("Pop", [[0, WHITE], [1, "accent"]], 2.5, 0.1),
      { name: "Streamers", generated: "dot", burst: 8, rate: 0, direction: "Top", lifetime: [1.8, 2.4], speed: [16, 24], spread: [30, 30], size: 0.4, squash: [[0, -3], [0.5, -1.5], [1, -3]], orientation: "VelocityParallel", color: [[0, "primary"], [0.5, "secondary"], [1, "accent"]], texture: "spark", lightInfluence: 1, acceleration: [0, -20, 0], drag: 2.5 },
      GLINTS("Glitter", 12, 0.4, { direction: "Top", spread: [40, 40], speed: [10, 18], lifetime: [1, 1.6], acceleration: [0, -10, 0], drag: 2 }),
    ],
    timeline: [
      { t: 0, type: "burst", target: "Pop" },
      ...burstAll(["Confetti1", "Confetti2", "Confetti3", "Confetti4", "Streamers", "Glitter"]),
      ...["Confetti1", "Confetti2", "Confetti3", "Confetti4"].map((target): TimelineEvent => ({ t: 0.15, type: "burst", target, count: 6 })),
    ],
  },
  "mutation-aura": {
    family: "reward",
    description: "Looping power-up aura for pets, items and units: rising flame sheath, inner glow, crackle and a pulsing ground ring; pick a variant (rarity tiers, gold, diamond, rainbow, glitch, neon, shadow, lava, galaxy).",
    palette: { primary: "#ffd84a", secondary: "#ff9f1a", accent: WHITE },
    loop: true,
    duration: 0,
    size: [4, 4, 4],
    scalability: { low: 0.4, medium: 0.7, high: 1 },
    ...MUTATION_AURA({ rate: 24, pulse: 1.2, crackle: 6 }),
    lights: [{ name: "Glow", color: "primary", brightness: 1, range: 8, enabled: true }],
  },
  // AETHERFORGE AF-VFX-04 (ADR-053): a looping transformation that frames the character. One play runs the stages,
  // TransformStart 0, Gather 0.45, Orbit 0.95, Burst 1.45, then settles at Sustain 2.1 into a combat-idle loop. The
  // Highlight sheath held for the whole aura and the camera FOV kick are game code (references/vfxplayer-runtime.md).
  "aether-transform": {
    family: "magic",
    description:
      "Legendary transformation aura (AF-VFX-04) that frames the character instead of hiding it: a gold-and-cyan rune seal on the ground that pulls in, expands to 9.5 studs and settles to 7.5 while turning slowly; a tight cyan sheath glowing behind the body; sculpted cyan-sapphire-violet flame plumes rising from the shoulder tops on both sides of the head, surging at the burst and thinner in the sustain; two counter-tilted champagne-gold and cyan astrolabe rings 7.2 studs across that pop in and orbit; snapping white-cyan lightning from shoulders to floor; deep-sapphire rune shards and gold motes levitating in an outer ring; the seal flashing gold with a light pulse and rim flash at the burst. Loops as a calm combat-idle aura after 2.1 s. Attach to the HumanoidRootPart. The seal and rings are generated meshes (orbit-ring): until recorded the particle seal remains.",
    palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
    loop: true,
    duration: 0,
    size: [9, 5, 9],
    cullDistance: 300,
    // Low tier: flames, shards and motes at half rate, lightning as one bolt particle (the beams need medium);
    // the seal, sheath and astrolabe rings stay.
    scalability: { low: 0.5, medium: 0.75, high: 1 },
    emitters: [
      // C1 ground seal: a mesh ring that expands, settles and turns at 22 degrees/s, over a particle seal that
      // crossfades every second so it holds without the mesh.
      { name: "Ring", type: "mesh", mesh: "orbit-ring", offset: [0, -2.95, 0], meshSize: [1, 1, 1], color: "#d4b26f", brightness: 1.6, transparency: 1 },
      { name: "Seal", generated: "ring", burst: 1, rate: 0, offset: [0, -2.95, 0], direction: "Top", lifetime: [2, 2], speed: [0.01, 0.01], size: [[0, 6.6], [0.3, 7.5], [1, 7.6]], transparency: [[0, 1], [0.25, 0.6], [0.75, 0.6], [1, 1]], rotation: [0, 360], rotSpeed: [22, 22], orientation: "VelocityPerpendicular", color: [[0, "primary"], [0.5, "#f0d9a0"], [1, "primary"]], texture: "shockwave", lightEmission: 0.6, zOffset: 0.1 },
      // C2 sheath: a soft glow drawn behind the body (negative ZOffset), so it rims the silhouette.
      { name: "Sheath", rate: 6, enabled: false, offset: [0, 0.2, 0], lifetime: [0.6, 0.9], speed: [0.2, 0.6], spread: [180, 180], size: [[0, 3], [1, 3.4]], transparency: [[0, 1], [0.3, 0.9], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "glow", lightEmission: 1, lockedToPart: true, zOffset: -2 },
      // C3 flames: camera-up plumes flanking the head from the shoulder tops, cyan base, sapphire middle, violet tips;
      // beside the head rather than behind it, so the behind-the-back game camera keeps the head clear.
      { name: "FlamesL", offset: [-1.1, 1.1, 0.2], generated: "spike", rate: 6, enabled: false, direction: "Top", lifetime: [0.45, 0.65], speed: [6, 11], spread: [18, 18], drag: 1.5, size: [[0, 1], [0.25, 1], [1, 0.25]], squash: [[0, -0.35], [1, -0.6]], transparency: [[0, 0.8], [0.25, 0.3], [0.7, 0.6], [1, 1]], color: [[0, "primary"], [0.45, "#1a5ce6"], [1, "#5a2bc7"]], texture: "fire", lightEmission: 1, lockedToPart: true, orientation: "FacingCameraWorldUp", zOffset: -1.2 },
      { name: "FlamesR", offset: [1.1, 1.1, 0.2], generated: "spike", rate: 6, enabled: false, direction: "Top", lifetime: [0.45, 0.65], speed: [6, 11], spread: [18, 18], drag: 1.5, size: [[0, 1], [0.25, 1], [1, 0.25]], squash: [[0, -0.35], [1, -0.6]], transparency: [[0, 0.8], [0.25, 0.3], [0.7, 0.6], [1, 1]], color: [[0, "primary"], [0.45, "#1a5ce6"], [1, "#5a2bc7"]], texture: "fire", lightEmission: 1, lockedToPart: true, orientation: "FacingCameraWorldUp", zOffset: -1.2 },
      // TransformStart to Burst: energy drawn in from the outer ring.
      { name: "Gather", generated: "dot", rate: 40, enabled: true, shape: "cylinder", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.3, 0.45], speed: [9, 12], size: [[0, 0.35], [1, 0.05]], squash: [[0, -3], [1, -1.5]], orientation: "VelocityParallel", color: [[0, "#d4b26f"], [0.5, "primary"], [1, "accent"]], texture: "spark", lightEmission: 1 },
      // C4 astrolabe rings, counter-tilted about 38 degrees, popping in at TransformOrbit and orbiting both ways.
      { name: "ArcGold", type: "mesh", mesh: "orbit-ring", offset: [0, 0.3, 0], angles: [38, 0, 12], meshSize: [7.2, 7.2, 7.2], color: "#d4b26f", brightness: 1.4, transparency: 1 },
      { name: "ArcCyan", type: "mesh", mesh: "orbit-ring", offset: [0, 0.3, 0], angles: [-38, 0, -12], meshSize: [6.6, 6.6, 6.6], color: "#00f0ff", brightness: 2, transparency: 1 },
      // C5 lightning: two snapping beams from the shoulders to the floor (medium and high), one bolt particle on all.
      { name: "BoltL", type: "beam", from: [-1.1, 0.9, 0], to: [-1.9, -2.9, 0.6], width: [0.22, 0.08], segments: 8, color: [[0, "accent"], [1, "primary"]], lightEmission: 1, faceCamera: true, enabled: false, generated: "bolt" },
      { name: "BoltR", type: "beam", from: [1.1, 0.9, 0], to: [1.9, -2.9, 0.6], width: [0.22, 0.08], segments: 8, color: [[0, "accent"], [1, "primary"]], lightEmission: 1, faceCamera: true, enabled: false, generated: "bolt" },
      { name: "Crackle", generated: "bolt", rate: 5, enabled: false, offset: [0, 0.2, 0], lifetime: [0.08, 0.14], speed: [0, 0], size: [[0, 2.2], [1, 2.6]], rotation: [0, 360], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, lockedToPart: true },
      // C6 deep-sapphire rune shards and gold motes levitating in the outer ring.
      { name: "Shards", generated: "shard", rate: 3, enabled: false, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [1.4, 2.2], speed: [1.8, 3.5], size: [[0, 0], [0.15, 0.5], [0.85, 0.5], [1, 0]], rotation: [0, 360], rotSpeed: [-40, 40], transparency: [[0, 0.2], [0.85, 0.2], [1, 1]], color: [[0, "#bdf8ff"], [0.15, "primary"], [0.4, "#1a3a8a"], [1, "#141c40"]], texture: "spark", lightEmission: 0.35, lightInfluence: 0.6 },
      { name: "Motes", generated: "dot", rate: 8, enabled: false, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [1.4, 2.2], speed: [1.8, 3.5], size: [[0, 0.3], [1, 0]], color: [[0, "#ffd78c"], [1, "#d4b26f"]], texture: "spark", lightEmission: 1 },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 0.6, range: 24, offset: [0, 1, 0] }],
    timeline: [
      // TransformStart 0.00: the seal appears and the ring pulls in, then expands to 9.5 studs by the burst.
      { t: 0, type: "sound", cue: "power-up" },
      { t: 0, type: "burst", target: "Seal" },
      { t: 0, type: "burst", target: "Seal", every: 1 },
      { t: 0, type: "spin", target: "Ring", amount: 22 },
      { t: 0, type: "tween", target: "Ring", prop: "Transparency", to: 0.1, duration: 0.45 },
      { t: 0, type: "tween", target: "Ring", prop: "Scale", to: 9.5, duration: 1.45, easing: "Quad", direction: "InOut" },
      { t: 0, type: "tween", target: "ArcGold", prop: "Scale", to: 0.2, duration: 0.01 },
      { t: 0, type: "tween", target: "ArcCyan", prop: "Scale", to: 0.2, duration: 0.01 },
      // TransformGather 0.45: sheath, plumes, shards and motes rise.
      ...["Sheath", "FlamesL", "FlamesR", "Shards", "Motes"].map((target): TimelineEvent => ({ t: 0.45, type: "enable", target })),
      // TransformOrbit 0.95: the rings pop in (BackOut) and orbit; the lightning starts snapping.
      { t: 0.95, type: "tween", target: "ArcGold", prop: "Scale", to: 1, duration: 0.25, easing: "Back", direction: "Out" },
      { t: 0.95, type: "tween", target: "ArcCyan", prop: "Scale", to: 1, duration: 0.25, easing: "Back", direction: "Out" },
      { t: 0.95, type: "tween", target: "ArcGold", prop: "Transparency", to: 0.1, duration: 0.2 },
      { t: 0.95, type: "tween", target: "ArcCyan", prop: "Transparency", to: 0.15, duration: 0.2 },
      { t: 0.95, type: "spin", target: "ArcGold", amount: 70 },
      { t: 0.95, type: "spin", target: "ArcCyan", amount: -95 },
      { t: 0.95, type: "enable", target: "Crackle" },
      { t: 0.95, type: "enable", target: "BoltL", every: 0.2, minQuality: "medium" },
      { t: 1.03, type: "disable", target: "BoltL", every: 0.2 },
      { t: 1.05, type: "enable", target: "BoltR", every: 0.2, minQuality: "medium" },
      { t: 1.13, type: "disable", target: "BoltR", every: 0.2 },
      { t: 0.95, type: "jitter", target: "BoltL", amount: 1.2, duration: 0.1, frequency: 30, every: 0.1, minQuality: "medium" },
      { t: 0.95, type: "jitter", target: "BoltR", amount: 1.2, duration: 0.1, frequency: 30, every: 0.1, minQuality: "medium" },
      { t: 1.4, type: "disable", target: "Gather" },
      { t: 0.95, type: "tween", target: "Ring", prop: "Transparency", to: 0.25, duration: 0.3 },
      // TransformBurst 1.45: flame surge, the seal flashing gold, light pulse, rim flash and a short shake.
      { t: 1.45, type: "burst", target: "FlamesL", count: 4 },
      { t: 1.45, type: "burst", target: "FlamesR", count: 4 },
      { t: 1.45, type: "burst", target: "Seal" },
      { t: 1.45, type: "tween", target: "Ring", prop: "Transparency", to: 0, duration: 0.05 },
      { t: 1.45, type: "tween", target: "ArcGold", prop: "Transparency", to: 0, duration: 0.05 },
      { t: 1.45, type: "flash", target: "Glow", brightness: 3.5, duration: 0.6 },
      { t: 1.45, type: "highlight", color: "#9ff6ff", duration: 0.6 },
      { t: 1.45, type: "shake", magnitude: 0.35, duration: 0.3, frequency: 16, minQuality: "medium" },
      // TransformSustain 2.10: the seal settles to 7.5 studs and dims, the rings toggle down, a slow breathing pulse.
      { t: 2.1, type: "tween", target: "Ring", prop: "Scale", to: 7.5, duration: 0.6, easing: "Sine", direction: "Out" },
      { t: 2.1, type: "tween", target: "Ring", prop: "Transparency", to: 0.35, duration: 0.6 },
      { t: 2.1, type: "tween", target: "ArcGold", prop: "Transparency", to: 0.4, duration: 0.6 },
      { t: 2.1, type: "tween", target: "ArcCyan", prop: "Transparency", to: 0.45, duration: 0.6 },
      { t: 2.1, type: "tween", target: "ArcGold", prop: "Scale", to: 0.9, duration: 0.6 },
      { t: 2.1, type: "tween", target: "ArcCyan", prop: "Scale", to: 0.9, duration: 0.6 },
      { t: 2.7, type: "tween", target: "Ring", prop: "Transparency", to: 0.2, duration: 1.2, easing: "Sine", direction: "InOut", every: 1.2 },
    ],
  },
  "power-aura": (() => {
    // The mutation-aura sheath, scaled to a character and drawn with sharp spikes; around it, low spikes fanning out at
    // the feet, lightning crawling over the body, rock debris lifting off the ground and fast rising motes.
    const sheath = MUTATION_AURA({
      rate: 30,
      pulse: 0.7,
      crackle: 10,
      flicker: 0.3,
      gradient: [
        [0, WHITE],
        [0.12, "primary"],
        [1, "secondary"],
      ],
      flame: {
        generated: "spike",
        lifetime: [0.28, 0.45],
        speed: [5, 8],
        spread: [32, 32],
        acceleration: [0, 8, 0],
        drag: 1.5,
        size: [
          [0, 1.6],
          [0.2, 3.4],
          [1, 2.2],
        ],
        squash: [
          [0, -0.3],
          [0.5, -0.7],
          [1, -1.1],
        ],
        transparency: [
          [0, 1],
          [0.1, 0.35],
          [0.6, 0.55],
          [1, 1],
        ],
      },
    });
    return {
      family: "magic",
      description:
        "Looping anime power-up aura for a character: a towering sheath of sharp flame spikes, spikes fanning out at the feet, lightning crawling over the body, rising debris and motes, a pulsing ground ring. Gold with blue lightning by default; recolour with palette (accent colours the lightning). Attach to the HumanoidRootPart.",
      palette: { primary: "#ffe14a", secondary: "#ffa51a", accent: "#7fd8ff" },
      loop: true,
      duration: 0,
      size: [3, 5, 3],
      cullDistance: 300,
      scalability: { low: 0.4, medium: 0.7, high: 1 },
      emitters: [
        ...sheath.emitters.map((e): EmitterSpec => {
          if (e.name === "Pulse") return { ...RING("Pulse", "primary", 2, 9, 0.6), offset: [0, -2.8, 0] };
          if (e.name === "Core") return { ...e, size: [[0, 3.4], [0.5, 4.6], [1, 3.8]], transparency: [[0, 1], [0.3, 0.8], [1, 1]] };
          if (e.name === "Wisps") return { ...e, transparency: [[0, 1], [0.2, 0.8], [1, 1]] };
          return e;
        }),
        {
          name: "Fan",
          generated: "spike",
          rate: 14,
          offset: [0, -2.6, 0],
          direction: "Top",
          lifetime: [0.18, 0.32],
          speed: [12, 18],
          spread: [75, 75],
          drag: 5,
          size: [
            [0, 1],
            [0.3, 2.4],
            [1, 1.4],
          ],
          squash: [
            [0, -1],
            [1, -1.8],
          ],
          transparency: [
            [0, 0.6],
            [0.15, 0.35],
            [1, 1],
          ],
          orientation: "VelocityParallel",
          color: [
            [0, WHITE],
            [0.3, "primary"],
            [1, "secondary"],
          ],
          texture: "fire",
          lightEmission: 1,
          lockedToPart: true,
        },
        {
          name: "Arcs",
          generated: "bolt",
          rate: 28,
          shape: "cylinder",
          shapeStyle: "Volume",
          lifetime: [0.08, 0.16],
          speed: [0, 0],
          size: [
            [0, 1.8],
            [1, 2.2],
          ],
          transparency: [
            [0, 0],
            [0.7, 0.2],
            [1, 1],
          ],
          rotation: [0, 360],
          color: "accent",
          texture: "spark",
          lightEmission: 1,
          lightInfluence: 0,
          zOffset: 1,
          lockedToPart: true,
        },
        {
          name: "Debris",
          generated: "shard",
          rate: 3,
          offset: [0, -2.6, 0],
          direction: "Top",
          lifetime: [1.2, 1.8],
          speed: [3, 5],
          spread: [35, 35],
          drag: 1,
          size: 0.3,
          transparency: [
            [0, 0],
            [0.8, 0],
            [1, 1],
          ],
          rotation: [0, 360],
          rotSpeed: [-90, 90],
          color: "#a89a8a",
          texture: "spark",
          lightInfluence: 1,
        },
        {
          name: "Motes",
          generated: "dot",
          rate: 6,
          shape: "cylinder",
          shapeStyle: "Volume",
          direction: "Top",
          lifetime: [0.8, 1.3],
          speed: [4, 7],
          spread: [10, 10],
          size: [
            [0, 0.18],
            [1, 0],
          ],
          color: "primary",
          texture: "spark",
          lightEmission: 1,
          lockedToPart: true,
        },
      ],
      lights: [{ name: "Glow", color: "primary", brightness: 2, range: 12, enabled: true }],
      timeline: sheath.timeline,
      variants: {
        ink: INK(
          "Ink power-up: a black brush flame sheath and foot fan with a dark core and ground ring, red lightning, red sparkles and motes.",
          ["Aura", "Fan", "Wisps", "Core", "Pulse"],
          [
            { name: "Arcs", color: "accent" },
            { name: "Crackle", color: "accent" },
            { name: "Sparkles", color: "accent" },
            { name: "Motes", color: [[0, "accent"], [1, "secondary"]] },
          ],
          [],
          ["Glow"],
        ),
      },
    } satisfies PresetDef;
  })(),
  swirl: (() => {
    // Three swirl bands at the feet, waist and head, each with its own tilt, size, colour and direction of turn. They
    // open from small and fade as they widen, staggered bottom to top so the vortex climbs the body; wind streaks
    // rise through it, dust kicks out at the feet and a ring marks the ground (ADR-032).
    const bands: Array<{ name: string; y: number; size: number; angles: Vec3; color: ColorInput; spin: number; at: number }> = [
      { name: "BandLow", y: -2.3, size: 3.6, angles: [0, 0, 0], color: "primary", spin: 760, at: 0 },
      { name: "BandMid", y: -0.5, size: 3, angles: [9, 70, 0], color: "secondary", spin: -940, at: 0.07 },
      { name: "BandHigh", y: 1.3, size: 2.4, angles: [-7, 150, 5], color: "accent", spin: 1120, at: 0.14 },
    ];
    return {
      family: "magic",
      description: "Wind vortex: three swirl-band meshes at the feet, waist and head that open, spin in alternating directions and fade bottom to top, with rising wind streaks, dust kicked out at the feet and a ground ring (about 1.3 s). Play it at a HumanoidRootPart. The bands are generated meshes: until their OBJ is uploaded and recorded (vfx_build mode=textures) the build leaves them out; they use the swoosh sheet once recorded.",
      palette: { primary: "#8fe8ff", secondary: "#45a6ff", accent: WHITE },
      loop: false,
      duration: 1.3,
      size: [5, 5, 5],
      emitters: [
        ...bands.map((b): EmitterSpec => ({ name: b.name, type: "mesh", mesh: "swirl", offset: [0, b.y, 0], meshSize: [b.size, b.size * 1.6, b.size], angles: b.angles, color: b.color, brightness: 1.6, transparency: 1 })),
        { name: "Streaks", generated: "dot", burst: 26, rate: 0, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [0.3, 0.55], speed: [12, 22], spread: [12, 12], drag: 2, size: [[0, 0.24], [1, 0]], squash: [[0, -1.8], [1, -0.8]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
        { name: "Dust", generated: "smoke-puff", burst: 12, rate: 0, offset: [0, -2.8, 0], direction: "Top", lifetime: [0.6, 0.9], speed: [8, 13], spread: [82, 82], drag: 3, size: [[0, 1], [0.4, 2.2], [1, 3]], transparency: [[0, 0.45], [0.4, 0.6], [1, 1]], rotation: [0, 360], rotSpeed: [-60, 60], color: "#d8ecf5", texture: "smoke", lightInfluence: 1 },
        { name: "Motes", generated: "star", burst: 10, rate: 0, shape: "sphere", shapeStyle: "Volume", lifetime: [0.5, 0.9], speed: [3, 7], spread: [180, 180], drag: 2, acceleration: [0, 6, 0], size: [[0, 0], [0.2, 0.5], [1, 0]], rotation: [0, 360], rotSpeed: [-180, 180], color: "accent", texture: "spark", lightEmission: 1 },
        { ...RING("Ring", "primary", 1, 11, 0.5), offset: [0, -2.9, 0] },
      ],
      lights: [{ name: "Gust", color: "primary", brightness: 0, range: 14 }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh" },
        ...burstAll(["Dust", "Ring"]),
        { t: 0.05, type: "burst", target: "Streaks" },
        { t: 0.12, type: "burst", target: "Motes" },
        ...bands.flatMap((b): TimelineEvent[] => [
          { t: b.at, type: "spin", target: b.name, amount: b.spin },
          { t: b.at, type: "tween", target: b.name, prop: "Transparency", to: 0.1, duration: 0.1, easing: "Quad", direction: "Out" },
          { t: b.at, type: "tween", target: b.name, prop: "Scale", to: 2.2, duration: 0.95, easing: "Quart", direction: "Out" },
          { t: b.at + 0.45, type: "tween", target: b.name, prop: "Transparency", to: 1, duration: 0.6, easing: "Quad", direction: "In" },
        ]),
        { t: 0, type: "flash", target: "Gust", brightness: 2.5, duration: 0.5 },
      ],
      variants: {
        ink: INK(
          "Ink vortex: black brush bands with a red top band, ink splashing out at the feet, dark streaks and dust.",
          ["Streaks"],
          [{ name: "Dust", color: "secondary" }, INK_SPLASH("InkSplash", { offset: [0, -2.4, 0], direction: "Top", spread: [70, 70], speed: [8, 14], acceleration: [0, -25, 0] })],
          [{ t: 0.04, type: "burst", target: "InkSplash" }],
          ["Gust"],
        ),
      },
    } satisfies PresetDef;
  })(),
  "lightning-tornado": {
    family: "magic",
    description: "Looping lightning tornado: a spinning funnel mesh with a brighter counter-spinning core, bolts striking down through it in turn with thunder, electric arcs crawling over it, debris whirled upward, dust at its foot and a flickering light. Play it on the ground (its tip is at the root). The funnels are generated meshes: until the tornado OBJ is uploaded and recorded (vfx_build mode=textures) the build leaves them out; they use the swoosh sheet once recorded.",
    palette: { primary: "#9fb4ff", secondary: "#4d55d8", accent: "#e8f4ff" },
    loop: true,
    duration: 0,
    size: [7, 12, 7],
    cullDistance: 600,
    scalability: { low: 0.5, medium: 0.8, high: 1 },
    emitters: [
      { name: "Funnel", type: "mesh", mesh: "tornado", meshSize: [9, 9, 9], color: "secondary", brightness: 1.3, transparency: 0.35 },
      { name: "Core", type: "mesh", mesh: "tornado", meshSize: [5.2, 7.6, 5.2], angles: [0, 60, 0], color: "primary", brightness: 1.6, transparency: 0.5 },
      { name: "Strike1", type: "beam", from: [2.8, 13.5, 0.5], to: [0.6, 0.6, 0.4], width: [0.55, 0.25], segments: 14, curve: [4, -3], color: [[0, "accent"], [1, "primary"]], transparency: [[0, 0], [1, 0.1]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "Strike2", type: "beam", from: [-3.2, 12, -1.5], to: [-0.4, 2.2, -0.6], width: [0.45, 0.2], segments: 14, curve: [-3.5, 3], color: [[0, "accent"], [1, "primary"]], transparency: [[0, 0], [1, 0.1]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "Arcs", generated: "bolt", rate: 26, shape: "cylinder", shapeStyle: "Surface", offset: [0, 6.5, 0], lifetime: [0.08, 0.15], speed: [0, 0], size: [[0, 2], [1, 2.6]], transparency: [[0, 0], [0.7, 0.2], [1, 1]], rotation: [0, 360], color: "accent", texture: "spark", lightEmission: 1, zOffset: 0.5 },
      { name: "Debris", generated: "shard", rate: 9, shape: "cylinder", shapeStyle: "Volume", offset: [0, 4, 0], direction: "Top", lifetime: [1, 1.6], speed: [5, 10], spread: [25, 25], acceleration: [0, 5, 0], drag: 0.5, size: 0.45, transparency: [[0, 0], [0.8, 0], [1, 1]], rotation: [0, 360], rotSpeed: [-240, 240], color: "#a6a4b8", texture: "spark", lightInfluence: 1 },
      { name: "Dust", generated: "smoke-puff", rate: 7, offset: [0, 0.4, 0], direction: "Top", lifetime: [1, 1.5], speed: [5, 8], spread: [80, 80], drag: 2, size: [[0, 1.5], [0.4, 3], [1, 4]], transparency: [[0, 0.55], [0.5, 0.7], [1, 1]], rotation: [0, 360], rotSpeed: [-50, 50], color: "#6c6f86", texture: "smoke", lightInfluence: 1 },
      { name: "Sparks", generated: "dot", rate: 22, shape: "cylinder", shapeStyle: "Volume", offset: [0, 6.5, 0], direction: "Top", lifetime: [0.25, 0.45], speed: [8, 16], spread: [60, 60], drag: 2, size: [[0, 0.22], [1, 0]], squash: [[0, -1.5], [1, -0.6]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 2, range: 20, offset: [0, 7, 0] }],
    timeline: [
      { t: 0, type: "spin", target: "Funnel", amount: 420 },
      { t: 0, type: "spin", target: "Core", amount: -640 },
      // In a loop, an `every` tween plays forth and back: the funnel breathes.
      { t: 0, type: "tween", target: "Funnel", prop: "Transparency", to: 0.55, duration: 0.6, easing: "Sine", direction: "InOut", every: 1.2 },
      { t: 0, type: "tween", target: "Core", prop: "Scale", to: 1.12, duration: 0.35, easing: "Sine", direction: "InOut", every: 0.7 },
      { t: 0.4, type: "enable", target: "Strike1", every: 1.4 },
      { t: 0.4, type: "jitter", target: "Strike1", amount: 3, duration: 0.22, frequency: 22, every: 1.4 },
      { t: 0.62, type: "disable", target: "Strike1", every: 1.4 },
      { t: 1.1, type: "enable", target: "Strike2", every: 1.4 },
      { t: 1.1, type: "jitter", target: "Strike2", amount: 3, duration: 0.2, frequency: 22, every: 1.4 },
      { t: 1.3, type: "disable", target: "Strike2", every: 1.4 },
      { t: 0.4, type: "flash", target: "Glow", brightness: 6, duration: 0.25, every: 0.7 },
      { t: 0.4, type: "sound", cue: "thunder", volume: 0.5, every: 2.8 },
      { t: 0, type: "flicker", target: "Glow", amount: 0.35, every: 0.1 },
    ],
    variants: {
      ink: INK(
        "Ink tornado: black and dark violet funnels, red lightning, dark dust and ink flecks whirled upward.",
        ["Debris"],
        [
          { name: "Strike1", color: "accent" },
          { name: "Strike2", color: "accent" },
          { name: "Sparks", color: "accent" },
          { name: "Dust", color: "secondary" },
          INK_SPLASH("InkFlecks", { burst: undefined, rate: 8, shape: "cylinder", shapeStyle: "Volume", offset: [0, 5, 0], direction: "Top", lifetime: [0.6, 1], speed: [4, 8], spread: [30, 30], acceleration: [0, 4, 0], size: [[0, 0.5], [0.3, 1.1], [1, 0.4]] }),
        ],
        [],
        ["Glow"],
      ),
    },
  },
  "crescent-wave": {
    family: "combat",
    description: "Flying crescent slash wave: a tall glowing crescent blade with a white-hot leading edge, speed lines, sparkles and blue wisps streaming off its back, rock chips and a spark scrape under its lower tip. A loop to fly with VfxPlayer.projectile (it faces its travel; impact-shockwave or hit-spark make a good impact). The blades are generated crescent meshes: until that OBJ is recorded (vfx_build mode=textures) the build keeps the particles only; they use the swoosh sheet once recorded. Variant ink: a black ink crescent with a red edge.",
    palette: { primary: "#4aa8ff", secondary: "#1f4fd8", accent: "#e6f6ff" },
    loop: true,
    duration: 0,
    size: [2, 8, 4],
    cullDistance: 600,
    scalability: { low: 0.5, medium: 0.8, high: 1 },
    emitters: [
      { name: "Blade", type: "mesh", mesh: "crescent", meshSize: [9, 9, 14], color: "primary", brightness: 1.7, transparency: 0.15 },
      { name: "Edge", type: "mesh", mesh: "crescent", meshSize: [5, 9.3, 4.5], offset: [0, 0, -1.1], color: "accent", brightness: 2.2, transparency: 0.3 },
      { name: "Streaks", generated: "dot", rate: 30, shape: "box", shapeStyle: "Volume", direction: "Back", lifetime: [0.2, 0.35], speed: [16, 26], spread: [6, 6], size: [[0, 0.18], [1, 0]], squash: [[0, -2.2], [1, -1.2]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
      { name: "Sparkles", generated: "star", rate: 14, shape: "box", shapeStyle: "Volume", direction: "Back", lifetime: [0.3, 0.6], speed: [2, 6], spread: [40, 40], size: [[0, 0], [0.3, 0.45], [1, 0]], rotation: [0, 360], color: "accent", texture: "spark", lightEmission: 1 },
      { name: "Wisps", generated: "smoke-puff", rate: 10, shape: "box", shapeStyle: "Volume", direction: "Back", lifetime: [0.4, 0.7], speed: [6, 10], spread: [20, 20], size: [[0, 1.5], [1, 3.2]], transparency: [[0, 0.55], [1, 1]], rotation: [0, 360], color: "primary", texture: "smoke", lightEmission: 0.6 },
      { name: "Rocks", generated: "shard", rate: 8, offset: [0, -4.2, -1], direction: "Back", lifetime: [0.5, 0.9], speed: [4, 9], spread: [40, 40], acceleration: [0, -30, 0], size: 0.35, rotation: [0, 360], rotSpeed: [-200, 200], color: "#5a5560", texture: "spark", lightInfluence: 1 },
      { name: "Scrape", generated: "dot", rate: 24, offset: [0, -4.3, -1.5], direction: "Back", lifetime: [0.2, 0.4], speed: [10, 20], spread: [35, 35], acceleration: [0, -20, 0], size: [[0, 0.16], [1, 0]], squash: [[0, -1.6], [1, -0.6]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 3, range: 16 }],
    timeline: [
      { t: 0, type: "tween", target: "Blade", prop: "Transparency", to: 0.3, duration: 0.25, easing: "Sine", direction: "InOut", every: 0.5 },
      { t: 0, type: "tween", target: "Edge", prop: "Scale", to: 1.05, duration: 0.12, easing: "Sine", direction: "InOut", every: 0.24 },
      { t: 0, type: "flicker", target: "Glow", amount: 0.2, every: 0.08 },
    ],
    variants: {
      ink: INK(
        "Ink crescent: a black brush blade with a red edge, dark speed strokes and ink wash trailing it, ink drops flung off.",
        ["Streaks", "Wisps"],
        [{ name: "Streaks", color: "primary" }, INK_SPLASH("InkDrops", { burst: undefined, rate: 10, shape: "box", shapeStyle: "Volume", direction: "Back", speed: [6, 12], spread: [50, 50], acceleration: [0, -20, 0] })],
        [],
        ["Glow"],
      ),
    },
  },
  "drill-thrust": (() => {
    // A spinning drill shoots out of the root toward -Z; where it ends, two counter-turning vortex discs open in the
    // secondary and accent colours with a flash and a spray of sparks, then everything fades from the tip back.
    const grow = (name: string, at: number, from: number, to: number, d: number, fade: number): TimelineEvent[] => [
      { t: at, type: "tween", target: name, prop: "Scale", to: from, duration: 0 },
      { t: at, type: "tween", target: name, prop: "Transparency", to: 0.08, duration: 0.05, easing: "Quad", direction: "Out" },
      { t: at + 0.01, type: "tween", target: name, prop: "Scale", to, duration: d, easing: "Quart", direction: "Out" },
      { t: fade, type: "tween", target: name, prop: "Transparency", to: 1, duration: 0.35, easing: "Quad", direction: "In" },
    ];
    return {
      family: "combat",
      description: "Drill thrust: a spinning drill of twisting strands shoots 12 studs ahead (-Z) with a white core, and two counter-turning vortex discs open at its tip with a flash, a spray of sparks and speed lines (about 0.9 s). Play it at a hand or the HumanoidRootPart; cyan with an orange and blue vortex by default, recolour with palette. The drill and vortices are generated meshes: until their OBJ files are recorded (vfx_build mode=textures) the build keeps the particles only. Variant ink: black brush strands with a red core and vortex.",
      palette: { primary: "#5ff0ff", secondary: "#ff7a2a", accent: "#7fb2ff" },
      loop: false,
      duration: 0.9,
      size: [2, 2, 2],
      emitters: [
        { name: "Drill", type: "mesh", mesh: "drill", angles: [-90, 0, 0], meshSize: [2.6, 12, 2.6], color: "primary", brightness: 1.8, transparency: 1 },
        { name: "Core", type: "mesh", mesh: "drill", angles: [-90, 45, 0], offset: [0, 0, -0.5], meshSize: [1.1, 11, 1.1], color: "#e8ffff", brightness: 2, transparency: 1 },
        { name: "VortexA", type: "mesh", mesh: "vortex", angles: [-90, 0, 0], offset: [0, 0, -12], meshSize: [7, 7, 7], color: "secondary", brightness: 1.8, transparency: 1 },
        { name: "VortexB", type: "mesh", mesh: "vortex", angles: [-90, 50, 0], offset: [0, 0, -11.6], meshSize: [5, 5, 5], color: "accent", brightness: 2, transparency: 1 },
        { ...FLASH("Flash", [[0, WHITE], [1, "secondary"]], 6, 0.15), offset: [0, 0, -12] },
        { name: "Sparks", generated: "dot", burst: 22, rate: 0, offset: [0, 0, -12], lifetime: [0.25, 0.45], speed: [18, 30], spread: [180, 180], drag: 4, size: [[0, 0.24], [1, 0]], squash: [[0, -1.8], [1, -0.6]], orientation: "VelocityParallel", color: [[0, WHITE], [0.4, "secondary"], [1, "accent"]], texture: "spark", lightEmission: 1 },
        { name: "Lines", generated: "dot", burst: 14, rate: 0, offset: [0, 0, -1], direction: "Front", lifetime: [0.15, 0.25], speed: [40, 60], spread: [6, 6], size: [[0, 0.14], [1, 0]], squash: [[0, -2.6], [1, -2]], orientation: "VelocityParallel", color: "primary", texture: "spark", lightEmission: 1 },
      ],
      lights: [{ name: "Pop", color: "secondary", brightness: 0, range: 16, offset: [0, 0, -12] }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh" },
        { t: 0.1, type: "sound", cue: "hit-heavy", volume: 0.5 },
        ...grow("Drill", 0, 0.15, 1, 0.14, 0.42),
        ...grow("Core", 0, 0.15, 1, 0.12, 0.4),
        { t: 0, type: "spin", target: "Drill", amount: 1500 },
        { t: 0, type: "spin", target: "Core", amount: 2100 },
        ...grow("VortexA", 0.1, 0.3, 1.3, 0.6, 0.48),
        ...grow("VortexB", 0.12, 0.3, 1.5, 0.6, 0.45),
        { t: 0.1, type: "spin", target: "VortexA", amount: 720 },
        { t: 0.12, type: "spin", target: "VortexB", amount: -1000 },
        { t: 0.02, type: "burst", target: "Lines" },
        { t: 0.1, type: "burst", target: "Flash" },
        { t: 0.1, type: "burst", target: "Sparks" },
        { t: 0.1, type: "flash", target: "Pop", brightness: 4, duration: 0.3 },
        { t: 0.1, type: "shake", magnitude: 0.3, duration: 0.2, frequency: 22, minQuality: "medium" },
      ],
      variants: {
        ink: INK(
          "Ink drill: black brush strands around a red core, a black and red vortex, ink spattered from the tip.",
          ["Lines"],
          [{ name: "Core", color: "accent" }, { name: "Sparks", color: [[0, WHITE], [1, "accent"]] }, INK_SPLASH("InkSplash", { offset: [0, 0, -12] })],
          [{ t: 0.1, type: "burst", target: "InkSplash" }],
          ["Pop"],
        ),
      },
    } satisfies PresetDef;
  })(),
  "lightning-dash": (() => {
    // Shock rings pop one after another down the dash path (-Z) while jittered bolts and a hot core beam run its length,
    // lightning spikes and sparks fly off the sides.
    const rings = [-1.5, -4, -6.5, -9, -11.5].map((z, i) => ({ name: `Ring${i + 1}`, z, size: 3 + i * 0.5, at: 0.03 * i }));
    return {
      family: "combat",
      description: "Lightning dash: five shock rings pop in turn along a 13-stud dash ahead of the root (-Z) around a hot core beam and two jittering bolts, lightning spikes, crackling arcs and sparks flying off (about 0.9 s). Play it at the HumanoidRootPart when the dash starts; yellow with a cyan core by default, recolour with palette. The rings are generated meshes: until the shock-ring OBJ is recorded (vfx_build mode=textures) the build keeps the bolts and particles. Variant ink: black rings and spikes with red bolts.",
      palette: { primary: "#ffe94a", secondary: "#ffb020", accent: "#8ff0ff" },
      loop: false,
      duration: 0.9,
      size: [2.5, 2.5, 13],
      emitters: [
        ...rings.map((r): EmitterSpec => ({ name: r.name, type: "mesh", mesh: "shock-ring", angles: [-90, 0, 0], offset: [0, 0, r.z], meshSize: [r.size, r.size * 1.4, r.size], color: "primary", brightness: 2, transparency: 1 })),
        { name: "Core", type: "beam", from: [0, 0, 1], to: [0, 0, -13], width: [0.3, 0.9], segments: 2, color: [[0, "accent"], [1, WHITE]], transparency: [[0, 0.8], [1, 0.3]], lightEmission: 1, faceCamera: true, enabled: false },
        { name: "Bolt1", type: "beam", from: [0, 0.4, 0], to: [0, 0.6, -13], width: [0.35, 0.15], segments: 14, curve: [2, -2], color: [[0, "primary"], [1, WHITE]], lightEmission: 1, faceCamera: true, enabled: false },
        { name: "Bolt2", type: "beam", from: [0, -0.4, 0.5], to: [0, -0.5, -12.5], width: [0.3, 0.12], segments: 14, curve: [-2, 2], color: [[0, "primary"], [1, WHITE]], lightEmission: 1, faceCamera: true, enabled: false },
        { name: "Spikes", generated: "spike", burst: 14, rate: 0, shape: "box", shapeStyle: "Volume", offset: [0, 0, -6.5], direction: "Back", lifetime: [0.25, 0.4], speed: [8, 16], spread: [70, 70], size: [[0, 1.4], [1, 0.4]], squash: [[0, -1], [1, -1.4]], orientation: "VelocityParallel", color: [[0, WHITE], [0.3, "primary"], [1, "secondary"]], texture: "fire", lightEmission: 1 },
        { name: "Arcs", generated: "bolt", burst: 10, rate: 0, shape: "box", shapeStyle: "Volume", offset: [0, 0, -6.5], lifetime: [0.08, 0.15], speed: [0, 0], size: [[0, 1.6], [1, 2]], rotation: [0, 360], color: "primary", texture: "spark", lightEmission: 1 },
        { name: "Sparks", generated: "dot", burst: 20, rate: 0, shape: "box", shapeStyle: "Volume", offset: [0, 0, -6.5], lifetime: [0.2, 0.4], speed: [10, 22], spread: [180, 180], drag: 4, size: [[0, 0.2], [1, 0]], squash: [[0, -1.6], [1, -0.6]], orientation: "VelocityParallel", color: [[0, WHITE], [1, "primary"]], texture: "spark", lightEmission: 1 },
      ],
      lights: [{ name: "Flash", color: "primary", brightness: 0, range: 18, offset: [0, 0, -6] }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh" },
        { t: 0, type: "sound", cue: "thunder", volume: 0.35 },
        { t: 0, type: "enable", target: "Core" },
        { t: 0.12, type: "tween", target: "Core", prop: "Width1", to: 0, duration: 0.25, easing: "Quad", direction: "In" },
        { t: 0.12, type: "tween", target: "Core", prop: "Width0", to: 0, duration: 0.2, easing: "Quad", direction: "In" },
        { t: 0.4, type: "disable", target: "Core" },
        { t: 0, type: "enable", target: "Bolt1" },
        { t: 0, type: "jitter", target: "Bolt1", amount: 2.5, duration: 0.3, frequency: 22 },
        { t: 0.3, type: "disable", target: "Bolt1" },
        { t: 0.05, type: "enable", target: "Bolt2" },
        { t: 0.05, type: "jitter", target: "Bolt2", amount: 2.5, duration: 0.3, frequency: 22 },
        { t: 0.35, type: "disable", target: "Bolt2" },
        ...rings.flatMap((r): TimelineEvent[] => [
          { t: r.at, type: "tween", target: r.name, prop: "Scale", to: 0.3, duration: 0 },
          { t: r.at, type: "tween", target: r.name, prop: "Transparency", to: 0, duration: 0.04 },
          { t: r.at + 0.01, type: "tween", target: r.name, prop: "Scale", to: 1.25, duration: 0.35, easing: "Quart", direction: "Out" },
          { t: r.at + 0.15, type: "tween", target: r.name, prop: "Transparency", to: 1, duration: 0.3, easing: "Quad", direction: "In" },
        ]),
        { t: 0.02, type: "burst", target: "Spikes" },
        { t: 0, type: "burst", target: "Arcs" },
        { t: 0.12, type: "burst", target: "Arcs" },
        { t: 0.03, type: "burst", target: "Sparks" },
        { t: 0, type: "flash", target: "Flash", brightness: 5, duration: 0.35 },
      ],
      variants: {
        ink: INK(
          "Ink dash: black rings and brush spikes along the path with red bolts and a dark core, ink spattered along it.",
          ["Core", "Spikes"],
          [
            { name: "Core", color: "primary" },
            { name: "Spikes", color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]] },
            { name: "Bolt1", color: "accent" },
            { name: "Bolt2", color: "accent" },
            { name: "Arcs", color: "accent" },
            { name: "Sparks", color: [[0, WHITE], [1, "accent"]] },
            INK_SPLASH("InkSplash", { shape: "box", shapeStyle: "Volume", offset: [0, 0, -6.5], burst: 14 }),
          ],
          [{ t: 0.04, type: "burst", target: "InkSplash" }],
          ["Flash"],
        ),
      },
    } satisfies PresetDef;
  })(),
  "streak-slash": (() => {
    // Two claw-slash meshes of thin strokes sweep around the root from right to left, the bright inner one a beat
    // behind; star glints and sparks fly out where they pass, a faint wake lingers.
    const sweep = (name: string, at: number, spin: number): TimelineEvent[] => [
      { t: at, type: "tween", target: name, prop: "Scale", to: 0.85, duration: 0 },
      { t: at, type: "tween", target: name, prop: "Transparency", to: 0.05, duration: 0.04 },
      { t: at, type: "spin", target: name, amount: spin, duration: 0.3 },
      { t: at + 0.01, type: "tween", target: name, prop: "Scale", to: 1.15, duration: 0.4, easing: "Quart", direction: "Out" },
      { t: at + 0.22, type: "tween", target: name, prop: "Transparency", to: 1, duration: 0.28, easing: "Quad", direction: "In" },
    ];
    return {
      family: "combat",
      description: "Streak slash: a claw of thin glowing strokes sweeps around in front of the root from right to left with a brighter inner claw a beat behind, star glints and sparks thrown out and a faint wake (about 0.7 s). Horizontal by default; stand it up with emitters [{name: \"Strokes\", angles: [0, 0, 90]}, {name: \"Inner\", angles: [0, 0, 90]}]. Blue and white by default; recolour with palette. The claws are generated stroke meshes: until that OBJ is recorded (vfx_build mode=textures) the build keeps the particles only. Variant ink: black brush strokes with a red inner claw.",
      palette: { primary: "#5aa0ff", secondary: "#2a4fe0", accent: WHITE },
      loop: false,
      duration: 0.7,
      size: [6, 1.5, 6],
      emitters: [
        { name: "Strokes", type: "mesh", mesh: "strokes", angles: [0, 70, 0], meshSize: [10, 6, 10], color: "primary", brightness: 1.8, transparency: 1 },
        { name: "Inner", type: "mesh", mesh: "strokes", angles: [0, 85, 0], offset: [0, 0.3, 0], meshSize: [7.5, 4, 7.5], color: "accent", brightness: 2.2, transparency: 1 },
        { name: "Glints", generated: "star", burst: 8, rate: 0, shape: "cylinder", shapeStyle: "Surface", lifetime: [0.3, 0.55], speed: [4, 9], spread: [180, 180], drag: 3, size: [[0, 0], [0.2, 0.9], [1, 0]], rotation: [0, 360], rotSpeed: [-200, 200], color: "accent", texture: "spark", lightEmission: 1 },
        { name: "Sparks", generated: "dot", burst: 20, rate: 0, shape: "cylinder", shapeStyle: "Surface", lifetime: [0.2, 0.4], speed: [12, 24], spread: [180, 180], drag: 4, size: [[0, 0.2], [1, 0]], squash: [[0, -1.8], [1, -0.6]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
        { name: "Wake", generated: "smoke-puff", burst: 6, rate: 0, shape: "cylinder", shapeStyle: "Surface", lifetime: [0.4, 0.6], speed: [1, 3], spread: [180, 180], size: [[0, 1.4], [1, 2.6]], transparency: [[0, 0.7], [1, 1]], rotation: [0, 360], color: "primary", texture: "smoke", lightEmission: 0.6 },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 14 }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        ...sweep("Strokes", 0, -650),
        ...sweep("Inner", 0.04, -800),
        { t: 0.05, type: "burst", target: "Glints" },
        { t: 0.05, type: "burst", target: "Sparks" },
        { t: 0.1, type: "burst", target: "Wake" },
        { t: 0.02, type: "flash", target: "Pop", brightness: 3, duration: 0.3 },
      ],
      variants: {
        ink: INK(
          "Ink claw: black brush strokes sweeping round with a red inner claw, ink flung off and a dark wash left behind.",
          ["Wake"],
          [{ name: "Wake", color: "secondary" }, { name: "Glints", color: "accent" }, { name: "Sparks", color: [[0, WHITE], [1, "accent"]] }, INK_SPLASH("InkSplash", { shape: "cylinder", shapeStyle: "Surface", speed: [8, 14] })],
          [{ t: 0.06, type: "burst", target: "InkSplash" }],
          ["Pop"],
        ),
      },
    } satisfies PresetDef;
  })(),
  "ground-vortex": {
    family: "magic",
    description: "Looping ground vortex: two whirlpools of tapered strokes turning in opposite directions flat on the floor, motes drawn into the centre, sparkles rising, a ripple pulsing out and a glow. Play it on the ground for portals, traps, summoning circles and area spells; pink by default, recolour with palette. The whirlpools are generated vortex meshes: until that OBJ is recorded (vfx_build mode=textures) the build keeps the particles only. Variant ink: a black ink whirlpool with a red centre.",
    palette: { primary: "#ff5ad8", secondary: "#9b3dff", accent: "#ffd6f6" },
    loop: true,
    duration: 0,
    size: [8, 0.5, 8],
    emitters: [
      { name: "Vortex", type: "mesh", mesh: "vortex", offset: [0, 0.15, 0], meshSize: [9, 6, 9], color: "primary", brightness: 1.8, transparency: 0.15 },
      { name: "Inner", type: "mesh", mesh: "vortex", angles: [0, 90, 0], offset: [0, 0.3, 0], meshSize: [5.5, 4, 5.5], color: "accent", brightness: 2.2, transparency: 0.3 },
      { name: "Motes", generated: "dot", rate: 14, shape: "disc", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.6, 0.9], speed: [4, 6], size: [[0, 0], [0.3, 0.22], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
      { name: "Rise", generated: "star", rate: 6, shape: "disc", shapeStyle: "Volume", direction: "Top", lifetime: [0.8, 1.3], speed: [2, 4], size: [[0, 0], [0.3, 0.5], [1, 0]], rotation: [0, 360], rotSpeed: [-120, 120], color: "accent", texture: "spark", lightEmission: 1 },
      { ...RING("Ripple", "primary", 2, 11, 0.8), offset: [0, 0.1, 0] },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 2.5, range: 14, offset: [0, 1, 0] }],
    timeline: [
      { t: 0, type: "spin", target: "Vortex", amount: 260 },
      { t: 0, type: "spin", target: "Inner", amount: -420 },
      { t: 0, type: "tween", target: "Vortex", prop: "Transparency", to: 0.4, duration: 0.8, easing: "Sine", direction: "InOut", every: 1.6 },
      { t: 0, type: "tween", target: "Inner", prop: "Scale", to: 1.1, duration: 0.6, easing: "Sine", direction: "InOut", every: 1.2 },
      { t: 0, type: "burst", target: "Ripple", every: 1.2 },
    ],
    variants: {
      ink: INK(
        "Ink whirlpool: black brush strokes turning on the floor around a red centre, ink flecks rising, a dark ripple.",
        [],
        [{ name: "Ripple", color: "accent" }, INK_SPLASH("InkFlecks", { burst: undefined, rate: 6, shape: "disc", shapeStyle: "Volume", direction: "Top", speed: [3, 6], spread: [20, 20], acceleration: [0, -6, 0], size: [[0, 0.5], [0.3, 1], [1, 0.4]] })],
        [],
        ["Glow"],
      ),
    },
  },
  "dash-trail": {
    family: "movement",
    description: "Dash: a translucent body-high streak (the swoosh sheet once recorded) that cools from white to deep blue and thins as it trails, two thin speed rails at the shoulders, a tinted air ring standing across the dash with an echo, speed lines and long spark streaks streaming back, warm dust kicked back from the feet with a soft dust ring, and a light pop; the character stays visible inside it. Attach to the HumanoidRootPart (forward is its -Z).",
    palette: { primary: "#7ad7ff", secondary: "#2f6bff", accent: WHITE },
    loop: false,
    follow: true,
    duration: 0.6,
    emitters: [
      // The body streak is the dash's silhouette, so it stays see-through: a solid 3-stud white sheet hid the character.
      // A flat ribbon swept along the path, not camera-facing: a camera-facing trail without the sheet drew a pill over
      // the torso. Its head fades in, so the newest segment does not sit on the back as a bright blob.
      { name: "Streak", type: "trail", generated: "swoosh", from: [0, 1.1, 0.8], to: [0, -1.1, 0.8], trailLifetime: 0.4, minLength: 0.05, widthScale: [[0, 0.6], [0.15, 1], [0.6, 0.6], [1, 0.1]], transparency: [[0, 0.8], [0.12, 0.45], [0.6, 0.7], [1, 1]], color: [[0, "accent"], [0.1, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: false, enabled: true },
      // Thin rails at the shoulders lay the motion's direction without covering the body.
      { name: "RailL", type: "trail", from: [-1.05, 0.95, 0], to: [-1.05, 0.7, 0], trailLifetime: 0.4, minLength: 0.05, widthScale: [[0, 1], [1, 0]], transparency: [[0, 0.1], [0.5, 0.55], [1, 1]], color: [[0, "accent"], [0.25, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: false, enabled: true },
      { name: "RailR", type: "trail", from: [1.05, 0.95, 0], to: [1.05, 0.7, 0], trailLifetime: 0.4, minLength: 0.05, widthScale: [[0, 1], [1, 0]], transparency: [[0, 0.1], [0.5, 0.55], [1, 1]], color: [[0, "accent"], [0.25, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: false, enabled: true },
      // Ground dust is warm, soft and lit by the scene, so it sits under the cool emissive layers instead of competing.
      { name: "Puff", generated: "smoke-puff", burst: 14, rate: 0, offset: [0, -2.5, 0.4], lifetime: [0.4, 0.65], speed: [5, 9], spread: [55, 55], direction: "Back", size: [[0, 0.8], [1, 2.4]], transparency: [[0, 0.45], [0.5, 0.7], [1, 1]], color: [[0, "#e2d6c4"], [1, "#a89884"]], texture: "smoke", lightInfluence: 1, acceleration: [0, 3, 0], drag: 4, rotation: [0, 360], rotSpeed: [-60, 60] },
      { name: "Sparks", generated: "dot", burst: 10, rate: 0, offset: [0, 0.3, 0], direction: "Back", lifetime: [0.15, 0.3], speed: [30, 45], spread: [40, 40], size: [[0, 0.3], [1, 0]], squash: [[0, -2.5], [1, -1]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 3 },
      { name: "Lines", generated: "dot", rate: 70, enabled: true, offset: [0, 0.5, 0], direction: "Back", lifetime: [0.12, 0.2], speed: [40, 55], spread: [25, 25], size: [[0, 0.26], [1, 0.08]], squash: [[0, -10], [1, -8]], orientation: "VelocityParallel", transparency: [[0, 0.3], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1 },
      // The air ring stands across the dash, so the player camera behind sees it wrap the body; tinted, not white,
      // so the streak stays the brightest element.
      { ...RING("Burst", "primary", 1.6, 4.5, 0.2), color: [[0, "primary"], [1, "secondary"]], direction: "Back", offset: [0, 0.4, 0.6], transparency: [[0, 0.4], [0.3, 0.65], [1, 1]] },
      { ...RING("Kick", "#d9ccb8", 0.8, 4.5, 0.45), color: [[0, "#d9ccb8"], [1, "#a89884"]], offset: [0, -2.8, 0], transparency: [[0, 0.7], [0.6, 0.85], [1, 1]], lightEmission: 0, lightInfluence: 1 },
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 10 }],
    timeline: [
      ...burstAll(["Burst", "Kick", "Puff", "Sparks"]),
      { t: 0.08, type: "burst", target: "Burst" },
      { t: 0, type: "flash", target: "Pop", brightness: 2, duration: 0.15 },
      { t: 0.3, type: "disable", target: "Lines" },
      { t: 0.45, type: "disable", target: "Streak" },
      { t: 0.45, type: "disable", target: "RailL" },
      { t: 0.45, type: "disable", target: "RailR" },
    ],
  },
  // AETHERFORGE AF-VFX-03 (ADR-053): a premium dash beside dash-trail, which stays as it was. Played on the
  // HumanoidRootPart at DashAnticipate; its timeline runs the stages: launch 0.06 s, peak 0.12-0.28 s, brake 0.30 s,
  // recover 0.42 s. The two afterimages (L4) are game code (references/vfxplayer-runtime.md); here only a rim pulse.
  "aether-dash": {
    family: "movement",
    description:
      "Premium dash (AF-VFX-03), six layers that keep the character readable: an ignition flare at the shoulders and boots at push-off; twin razor-thin white-cyan shoulder rails and a sapphire-to-violet body wake behind the torso from launch to brake; a sapphire rim pulse at peak speed (pair with the afterimage snippet for two ghosts); cyan shards and gold needle sparks streaming back; slate dust kicked at launch and a heel skid with gold friction sparks at the brake; a faint mist on recovery. Attach to the HumanoidRootPart (forward is its -Z). Low tier halves the particles and keeps the rails and wake whole.",
    palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
    loop: false,
    follow: true,
    duration: 0.9,
    scalability: { low: 0.5, medium: 0.75, high: 1 },
    emitters: [
      // L1 ignition: a white-to-cyan pop between the shoulder blades and one at the boots, peaking early and gone by 0.1 s.
      { name: "FlareS", burst: 1, rate: 0, offset: [0, 0.9, 0.45], lifetime: [0.08, 0.1], speed: [0, 0], size: [[0, 0.3], [0.15, 2.2], [1, 0]], transparency: [[0, 0], [0.4, 0.2], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "flash", lightEmission: 1, zOffset: -0.5 },
      { name: "FlareB", burst: 3, rate: 0, offset: [0, -2.8, 0.3], direction: "Top", lifetime: [0.08, 0.1], speed: [2, 4], spread: [60, 60], size: [[0, 0.3], [0.15, 1.8], [1, 0]], transparency: [[0, 0], [0.4, 0.25], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "flash", lightEmission: 1 },
      // L3 body wake: a tapered flat ribbon, hip to mid-back, 0.6 studs behind the torso, so it never draws over the front of the armour.
      { name: "Wake", type: "trail", from: [0, 0.75, 0.6], to: [0, -0.75, 0.6], trailLifetime: 0.22, minLength: 0.08, widthScale: [[0, 1], [0.6, 0.55], [1, 0.1]], transparency: [[0, 0.6], [0.1, 0.4], [0.5, 0.6], [0.65, 0.7], [1, 1]], color: [[0, "primary"], [0.45, "secondary"], [0.8, "#6a3cff"], [1, "#241447"]], lightEmission: 1, faceCamera: false, enabled: false },
      // L2 twin shoulder rails: needle-thin, white at the head, cyan, then deep sapphire, gone in 0.25 s.
      { name: "RailL", type: "trail", from: [-1.05, 0.95, 0], to: [-1.05, 0.78, 0], trailLifetime: 0.25, minLength: 0.08, widthScale: [[0, 1], [1, 0]], transparency: [[0, 0.05], [0.6, 0.5], [1, 1]], color: [[0, "accent"], [0.25, "primary"], [0.85, "secondary"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "RailR", type: "trail", from: [1.05, 0.95, 0], to: [1.05, 0.78, 0], trailLifetime: 0.25, minLength: 0.08, widthScale: [[0, 1], [1, 0]], transparency: [[0, 0.05], [0.6, 0.5], [1, 1]], color: [[0, "accent"], [0.25, "primary"], [0.85, "secondary"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: false },
      // L5 directional fragments: cyan shards and gold needles thrown back against the dash at 12-22 studs/s.
      { name: "Shards", generated: "shard", rate: 40, enabled: false, offset: [0, 0.2, 0.5], direction: "Back", lifetime: [0.2, 0.34], speed: [12, 22], spread: [22, 22], size: [[0, 0.45], [1, 0.05]], rotation: [0, 360], rotSpeed: [-540, 540], color: [[0, "accent"], [0.2, "primary"], [1, "#1a5ce6"]], texture: "spark", lightEmission: 1 },
      { name: "Sparks", generated: "dot", rate: 36, enabled: false, offset: [0, -0.4, 0.5], direction: "Back", lifetime: [0.2, 0.3], speed: [14, 22], spread: [18, 18], size: [[0, 0.25], [1, 0.02]], squash: [[0, -3], [1, -2]], orientation: "VelocityParallel", color: [[0, "#fff1c9"], [0.3, "#e6c27a"], [1, "#d4b26f"]], texture: "spark", lightEmission: 1, drag: 2 },
      // L6 ground: unlit slate dust kicked back at launch and again as a heel skid; gold friction sparks at the brake.
      { name: "Dust", generated: "smoke-puff", burst: 10, rate: 0, offset: [0, -2.7, 0.5], direction: "Back", lifetime: [0.35, 0.55], speed: [5, 9], spread: [50, 50], size: [[0, 1], [1, 3.2]], transparency: [[0, 0.45], [0.5, 0.7], [1, 1]], color: [[0, "#5c5852"], [1, "#26282e"]], texture: "smoke", lightEmission: 0, lightInfluence: 1, acceleration: [0, 2, 0], drag: 4, rotation: [0, 360], rotSpeed: [-60, 60] },
      { name: "Skid", generated: "dot", burst: 12, rate: 0, offset: [0, -2.85, -0.2], direction: "Front", lifetime: [0.2, 0.4], speed: [10, 18], spread: [35, 35], size: [[0, 0.22], [1, 0.02]], squash: [[0, -2.5], [1, -1.5]], orientation: "VelocityParallel", acceleration: [0, -30, 0], color: [[0, "#fff1c9"], [1, "#d4b26f"]], texture: "spark", lightEmission: 1, drag: 1.5 },
      // DashRecover: a faint cyan mist settling off the body.
      { name: "Mist", generated: "smoke-puff", burst: 5, rate: 0, offset: [0, -1.2, 0.4], lifetime: [0.4, 0.6], speed: [1.5, 4], spread: [180, 180], drag: 3, size: [[0, 1.5], [1, 4]], transparency: [[0, 1], [0.2, 0.75], [1, 1]], color: [[0, "#5d8a99"], [1, "secondary"]], texture: "smoke", lightEmission: 0.4, zOffset: -1 },
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 10, offset: [0, 0.5, 0] }],
    timeline: [
      // DashAnticipate 0.00
      { t: 0, type: "sound", cue: "dash" },
      ...burstAll(["FlareS", "FlareB"]),
      { t: 0, type: "flash", target: "Pop", brightness: 2, duration: 0.15 },
      // DashLaunch 0.06
      ...["RailL", "RailR", "Wake", "Shards", "Sparks"].map((target): TimelineEvent => ({ t: 0.06, type: "enable", target })),
      { t: 0.06, type: "burst", target: "Dust" },
      // DashPeak 0.12-0.28: a sapphire rim pulse where the afterimages spawn (0.12 and 0.19 s in game code).
      { t: 0.12, type: "highlight", color: "#1e6bff", duration: 0.22 },
      // DashBrake 0.30
      ...["RailL", "RailR", "Wake", "Shards", "Sparks"].map((target): TimelineEvent => ({ t: 0.3, type: "disable", target })),
      { t: 0.3, type: "burst", target: "Dust", count: 8 },
      { t: 0.3, type: "burst", target: "Skid" },
      { t: 0.3, type: "flash", target: "Pop", brightness: 1, duration: 0.12 },
      // DashRecover 0.42
      { t: 0.42, type: "burst", target: "Mist" },
    ],
  },
  "footstep-dust": {
    family: "movement",
    description: "Small ground dust puff with a low dust ring and a few pebbles kicked up, for footsteps and landings (pairs with the Land marker).",
    palette: { primary: "#cbb89a", secondary: "#a8957a", accent: WHITE },
    loop: false,
    duration: 0.8,
    emitters: [
      { name: "Dust", generated: "smoke-puff", burst: 5, rate: 0, direction: "Top", lifetime: [0.4, 0.7], speed: [2, 4], spread: [80, 80], size: [[0, 0.6], [1, 1.4]], transparency: [[0, 0.5], [1, 1]], color: "primary", texture: "smoke", lightInfluence: 1, acceleration: [0, 1, 0], drag: 3, windAffectsDrag: true },
      { name: "Pebbles", burst: 4, rate: 0, direction: "Top", lifetime: [0.3, 0.5], speed: [4, 7], spread: [60, 60], size: 0.12, color: "secondary", texture: "spark", lightInfluence: 1, acceleration: [0, -40, 0] },
      { ...RING("Ring", "primary", 0.4, 2.4, 0.35), lightEmission: 0.1, lightInfluence: 1 },
    ],
    timeline: [...burstAll(["Pebbles", "Ring"]), { t: 0.03, type: "burst", target: "Dust" }],
  },
  "weapon-trail": {
    family: "movement",
    description: "Looping blade Trail: a band along the outer blade, white at the edge fading through cyan to a see-through deep-blue tail, a crisp longer-lived edge line along the tip, inside a wider, softer glow trail that lingers, sparks thrown off the tip with the swing, dim motes hanging where it passed, and a spark spray and glint as it starts (attach to the weapon part; blade along +Y). Toggle with TrailOn/TrailOff markers.",
    palette: { primary: "#9fe8ff", secondary: "#3b7bff", accent: WHITE },
    loop: true,
    duration: 0,
    emitters: [
      { name: "Blade", type: "trail", from: [0, 1.4, 0], to: [0, 3, 0], trailLifetime: 0.15, minLength: 0.05, widthScale: [[0, 1], [1, 0.55]], transparency: [[0, 0.05], [0.5, 0.45], [1, 1]], color: [[0, "accent"], [0.12, "primary"], [0.6, "secondary"], [1, "secondary"]], lightEmission: 1, faceCamera: false, enabled: true },
      { name: "Glow", type: "trail", from: [0, 1.3, 0], to: [0, 3.6, 0], trailLifetime: 0.2, minLength: 0.05, widthScale: [[0, 1], [1, 0.4]], transparency: [[0, 0.7], [1, 1]], color: [[0, "primary"], [1, "secondary"]], lightEmission: 0.6, faceCamera: false, enabled: true },
      // A crisp, longer-lived edge at the tip outlines the arc after the body has faded: the crescent's rim.
      { name: "Edge", type: "trail", from: [0, 2.75, 0], to: [0, 3, 0], trailLifetime: 0.28, minLength: 0.05, widthScale: [[0, 1], [0.7, 0.5], [1, 0]], transparency: [[0, 0], [0.6, 0.5], [1, 1]], color: [[0, "accent"], [0.5, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: false, enabled: true },
      // Dim saturated motes hang where the blade passed: the darker value under the white edge and cyan body.
      { name: "Motes", generated: "dot", rate: 14, offset: [0, 2, 0], lifetime: [0.4, 0.8], speed: [0.5, 1.5], spread: [180, 180], size: [[0, 0], [0.2, 0.42], [1, 0]], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1, drag: 2 },
      { name: "Sparks", generated: "dot", rate: 20, offset: [0, 2.6, 0], lifetime: [0.15, 0.3], speed: [10, 18], spread: [40, 40], velocityInheritance: 0.35, size: [[0, 0.4], [0.3, 0.3], [1, 0]], squash: [[0, -2.5], [1, -0.8]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 4 },
    ],
    lights: [{ name: "Glint", color: "primary", brightness: 0, range: 8 }],
    // TrailOn starts the swing: a spray of sparks off the tip and a short glint light; the loop then carries the arc.
    timeline: [
      { t: 0, type: "burst", target: "Sparks", count: 10 },
      { t: 0, type: "flash", target: "Glint", brightness: 1.5, duration: 0.18 },
    ],
    variants: {
      aether: {
        description: "AETHERFORGE blade (AF-VFX-01): an electric-cyan crescent over deep sapphire, its glow fading to arcane violet, a violet wake lingering behind it, and champagne-gold sparks off the tip. Pairs with blade-hit at Hit.",
        palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
        emitters: [
          { name: "Glow", color: [[0, "primary"], [1, "#8b2ef5"]] },
          { name: "Sparks", color: [[0, "#fff6d6"], [1, "#d4b26f"]] },
          { name: "Wake", type: "trail", from: [0, 1.1, 0], to: [0, 2.9, 0], trailLifetime: 0.42, minLength: 0.05, widthScale: [[0, 1], [1, 0.5]], transparency: [[0, 0.5], [0.6, 0.75], [1, 1]], color: [[0, "#5a2bc7"], [1, "#2a213f"]], lightEmission: 0.3, lightInfluence: 0, faceCamera: false, enabled: true },
        ],
      },
    },
  },
  "charge-up": {
    family: "magic",
    description: "Looping charge: energy and long streaks converging on a point from 3 studs out, a hot white core inside a wide soft halo, crackle that spits on the off-beat, an implosion flare and a ring that shrinks in on every pulse of the light. Play it on a hand at the Charge marker and stop it at Release.",
    palette: { primary: "#7ad7ff", secondary: "#3d7bff", accent: WHITE },
    loop: true,
    duration: 0,
    size: [6, 6, 6],
    emitters: [
      // Energy is drawn in from 3 studs out and arrives at the core: lifetime x speed is the radius.
      { name: "Gather", rate: 30, shape: "sphere", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.36, 0.42], speed: [7, 8], size: [[0, 0.5], [1, 0.08]], transparency: [[0, 1], [0.25, 0.15], [1, 0]], color: [[0, "secondary"], [1, "accent"]], texture: "glow", lightEmission: 1, lockedToPart: true },
      // A hot white core inside a wide soft halo: the value hierarchy that says "power is stored here".
      { name: "Core", rate: 6, lifetime: [0.55, 0.7], speed: [0, 0], size: [[0, 0.9], [0.5, 1.5], [1, 1.1]], transparency: [[0, 0.4], [0.2, 0.05], [0.7, 0.2], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lockedToPart: true, zOffset: 0.3 },
      { name: "Halo", rate: 3, lifetime: [0.9, 1.1], speed: [0, 0], size: [[0, 2.6], [0.5, 3.4], [1, 2.8]], transparency: [[0, 1], [0.4, 0.55], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "glow", lightEmission: 1, lockedToPart: true, zOffset: -0.2 },
      { name: "Implode", rate: 2.5, lifetime: [0.5, 0.5], speed: [0, 0], size: [[0, 5], [1, 0.4]], transparency: [[0, 1], [0.4, 0.35], [1, 1]], color: "primary", texture: "implosion", lightEmission: 1, lockedToPart: true, rotSpeed: [90, 180] },
      { name: "Streaks", generated: "dot", rate: 40, shape: "sphere", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.2, 0.26], speed: [11, 14], size: [[0, 0.32], [1, 0.08]], squash: [[0, -5], [1, -2]], orientation: "VelocityParallel", color: [[0, "secondary"], [1, "accent"]], texture: "spark", lightEmission: 1, lockedToPart: true },
      // The hit frame of each beat: a short white flare as the gathered energy lands in the core.
      { name: "Flare", rate: 0, lifetime: [0.12, 0.16], speed: [0, 0], size: [[0, 1.2], [0.3, 2.4], [1, 0.6]], color: "accent", texture: "glow", lightEmission: 1, lockedToPart: true, zOffset: 0.4 },
      STREAKS("Crackle", 0, [4, 8], { rate: 8, lifetime: [0.06, 0.12], size: [[0, 0.25], [1, 0]], color: "accent" }),
      { ...RING("Ring", "primary", 6, 0.5, 0.5, false), transparency: [[0, 0.35], [0.55, 0.55], [1, 1]] },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 1, range: 10, enabled: true }],
    timeline: [
      { t: 0, type: "tween", target: "Glow", prop: "Brightness", to: 3, duration: 0.5, easing: "Sine", direction: "InOut", every: 1 },
      { t: 0, type: "burst", target: "Ring", count: 1, every: 1 },
      { t: 0, type: "burst", target: "Streaks", count: 8, every: 1 },
      { t: 0.5, type: "burst", target: "Crackle", count: 6, every: 1 },
      { t: 0.48, type: "burst", target: "Flare", count: 1, every: 1 },
      // Held past 1.5 s, the heartbeat quickens: the ring and crackle fall on the half beats too.
      { t: 1.5, type: "burst", target: "Ring", count: 1, every: 1 },
      { t: 1.5, type: "burst", target: "Crackle", count: 6, every: 1 },
    ],
  },
  "water-splash": {
    family: "environment",
    description: "Water splash: a droplet crown with a few big blobs thrown high, spray, a surface ring with an echo, a white foam ring and mist a beat later. Play where a character or object hits water (pairs with the swim Stroke marker).",
    palette: { primary: "#d9f3ff", secondary: "#7cc8ff", accent: WHITE },
    loop: false,
    duration: 1.3,
    size: [2, 0.2, 2],
    emitters: [
      { name: "Crown", generated: "droplet", burst: 28, rate: 0, shape: "disc", shapeStyle: "Surface", direction: "Top", lifetime: [0.55, 0.85], speed: [10, 17], spread: [28, 28], size: [[0, 0.3], [1, 0.12]], transparency: [[0, 0.15], [0.7, 0.3], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightInfluence: 1, acceleration: [0, -50, 0] },
      { name: "Spray", burst: 10, rate: 0, direction: "Top", lifetime: [0.3, 0.5], speed: [5, 9], spread: [60, 60], size: [[0, 0.15], [1, 0]], color: "accent", texture: "spark", lightInfluence: 1, acceleration: [0, -30, 0] },
      RING("Ring", "secondary", 1.5, 7, 0.6),
      { name: "Mist", burst: 6, rate: 0, offset: [0, 0.6, 0], direction: "Top", lifetime: [0.8, 1.1], speed: [1, 2.5], spread: [70, 70], size: [[0, 1.4], [1, 3.4]], transparency: [[0, 0.55], [1, 1]], color: "primary", texture: "smoke", lightInfluence: 1, drag: 1.5, windAffectsDrag: true, zOffset: -0.5 },
      { name: "Blobs", generated: "droplet", burst: 6, rate: 0, direction: "Top", lifetime: [0.7, 1], speed: [12, 18], spread: [20, 20], size: [[0, 0.6], [1, 0.3]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightInfluence: 1, acceleration: [0, -50, 0] },
      { ...RING("Foam", "accent", 1, 4, 0.9), lightEmission: 0.2, lightInfluence: 1 },
    ],
    timeline: [
      { t: 0, type: "sound", cue: "splash" },
      ...burstAll(["Crown", "Spray", "Ring", "Foam"]),
      { t: 0.04, type: "burst", target: "Blobs" },
      { t: 0.05, type: "burst", target: "Mist" },
      { t: 0.15, type: "burst", target: "Ring" },
    ],
  },
  "stun-stars": {
    family: "combat",
    description: "Looping stun: cartoon stars and sparkles twinkling in a ring around the head and drifting up, a dizzy swirl turning flat around the head and a soft halo ring that pulses; stars pop in pairs. Attach to the Head; stop it when the stun ends.",
    palette: { primary: "#ffe14a", secondary: "#ffb31a", accent: WHITE },
    loop: true,
    duration: 0,
    size: [2.6, 0.2, 2.6],
    emitters: [
      { name: "Stars", generated: "star", rate: 7, shape: "disc", shapeStyle: "Surface", direction: "Top", lifetime: [0.6, 0.9], speed: [0.8, 1.2], size: [[0, 0], [0.25, 0.55], [0.75, 0.5], [1, 0]], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 1, rotation: [0, 360], rotSpeed: [-220, 220], lockedToPart: true },
      { name: "Twinkle", rate: 10, shape: "disc", shapeStyle: "Surface", direction: "Top", lifetime: [0.3, 0.5], speed: [0.4, 0.8], size: [[0, 0.22], [1, 0]], color: "accent", texture: "spark", lightEmission: 1, lockedToPart: true },
      { name: "Swirl", rate: 1.4, direction: "Top", lifetime: [0.9, 0.9], speed: [0.01, 0.01], size: [[0, 2.4], [0.5, 2.9], [1, 2.6]], transparency: [[0, 1], [0.3, 0.55], [0.7, 0.55], [1, 1]], color: "primary", texture: "vortex", lightEmission: 1, rotSpeed: [220, 260], orientation: "VelocityPerpendicular", lockedToPart: true },
      RING("Halo", "primary", 2.2, 3, 0.8),
    ],
    timeline: [
      { t: 0, type: "burst", target: "Halo", count: 1, every: 0.9 },
      { t: 0.45, type: "burst", target: "Stars", count: 2, every: 0.9 },
    ],
  },
  burn: {
    family: "combat",
    description: "Looping burn status: overlapping flame tongues that swell and lick up the body into one burning mass, fast thin licks, a hot inner glow, streaking embers that pop in bursts, and dark char smoke rising above with a flickering light. Attach to the HumanoidRootPart; stop it when the burn ends.",
    palette: { primary: "#ffa23a", secondary: "#ff4a12", accent: "#ffe6a8" },
    loop: true,
    duration: 0,
    size: [3.2, 3.4, 1.6],
    // At half rate the low tier broke the mass into separate candle flames.
    scalability: { low: 0.65, medium: 0.8, high: 1 },
    emitters: [
      // Overlapping tongues that fade in, swell and lick upward merge into one burning mass; small separate
      // teardrops read as candles. Wide at birth and pointed only late, so each tongue has a broad base; a newborn
      // tongue fades in from orange, so the pale accent sits only inside the mass, never as a detached shard.
      { name: "Flames", generated: "flame", rate: 42, shape: "box", shapeStyle: "Volume", direction: "Top", offset: [0, -0.2, 0], lifetime: [0.4, 0.6], speed: [1.5, 3], spread: [12, 12], size: [[0, 2.2], [0.25, 3.2], [0.7, 2.4], [1, 0.8]], squash: [[0, 0.35], [0.3, 0], [0.7, -0.5], [1, -0.85]], transparency: [[0, 0.8], [0.15, 0.3], [0.6, 0.5], [1, 1]], color: [[0, "primary"], [0.15, "accent"], [0.35, "primary"], [0.65, "secondary"], [1, "#8a2208"]], texture: "fire", lightEmission: 0.75, rotation: [-15, 15], rotSpeed: [-30, 30], acceleration: [0, 9, 0] },
      { name: "Embers", rate: 8, shape: "box", direction: "Top", lifetime: [0.8, 1.4], speed: [3, 6], spread: [30, 30], size: [[0, 0.22], [0.6, 0.15], [1, 0]], squash: [[0, -1], [1, -0.5]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "ember", lightEmission: 1, acceleration: [0, 3, 0], drag: 1, windAffectsDrag: true },
      // Char smoke is the dark value that frames the fire: it has to be seen, above and behind the flames.
      { name: "Smoke", rate: 8, shape: "box", direction: "Top", offset: [0, 2.4, 0], lifetime: [1.4, 2], speed: [2.5, 3.5], spread: [12, 12], size: [[0, 1.8], [1, 4.5]], transparency: [[0, 1], [0.15, 0.05], [0.6, 0.3], [1, 1]], color: [[0, "#5a463a"], [1, "#2a2420"]], texture: "smoke", lightInfluence: 1, lightEmission: 0.05, rotation: [0, 360], rotSpeed: [-20, 20], drag: 0.5, acceleration: [0, 1.5, 0], windAffectsDrag: true, zOffset: -0.5 },
      { name: "Core", rate: 6, offset: [0, -0.6, 0], lifetime: [0.5, 0.7], speed: [0.5, 1], size: [[0, 3.4], [0.5, 4.4], [1, 3.6]], transparency: [[0, 1], [0.3, 0.2], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1, lockedToPart: true },
      { name: "Licks", rate: 18, shape: "box", shapeStyle: "Surface", direction: "Top", offset: [0, 0.8, 0], lifetime: [0.22, 0.38], speed: [8, 13], spread: [10, 10], size: [[0, 0.6], [1, 0.05]], squash: [[0, -3], [1, -4]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "secondary"]], texture: "fire", lightEmission: 1 },
    ],
    lights: [{ name: "Fire", color: "primary", brightness: 1.3, range: 10, enabled: true }],
    timeline: [
      // Ignition as the status lands, then an ember pop with a light flare every 0.7 s.
      { t: 0, type: "burst", target: "Flames", count: 14 },
      { t: 0, type: "flash", target: "Fire", brightness: 2.5, duration: 0.2 },
      { t: 0, type: "flicker", target: "Fire", amount: 0.35, every: 0.1 },
      { t: 0.3, type: "burst", target: "Embers", count: 14, every: 0.7 },
      { t: 0.3, type: "flash", target: "Fire", brightness: 2, duration: 0.12, every: 0.7 },
    ],
  },
  "electric-shock": {
    family: "combat",
    description: "Electric shock: a flash, three crackling jittered arcs over the body in turns, a flickering body glow, spark streaks in bursts, a highlight on the target and a strobing light (about 1 s). Attach to the HumanoidRootPart.",
    palette: { primary: "#9fd8ff", secondary: "#4d8bff", accent: WHITE },
    loop: false,
    follow: true,
    duration: 1,
    size: [2, 4, 1],
    emitters: [
      { name: "Arc1", type: "beam", from: [-0.9, 1.6, 0.3], to: [0.8, -1.2, -0.3], width: [0.18, 0.12], segments: 8, curve: [1.2, -1], color: [[0, "accent"], [1, "primary"]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "Arc2", type: "beam", from: [0.9, 1.2, -0.2], to: [-0.7, -1.6, 0.2], width: [0.15, 0.1], segments: 8, curve: [-1, 1.2], color: [[0, "accent"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: false },
      { name: "Sparks", generated: "dot", burst: 14, rate: 18, enabled: false, shape: "box", shapeStyle: "Surface", lifetime: [0.12, 0.25], speed: [6, 12], spread: [180, 180], size: [[0, 0.22], [1, 0]], squash: [[0, -1.5], [1, -0.5]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 4 },
      { name: "Arc3", type: "beam", from: [-1, 0.2, 0], to: [1, 0.6, 0], width: [0.12, 0.08], segments: 8, curve: [0.8, -0.8], color: [[0, "accent"], [1, "primary"]], lightEmission: 1, faceCamera: true, enabled: false },
      FLASH("Flash", "accent", 2.5, 0.08),
      { name: "Glow", rate: 10, enabled: false, shape: "box", shapeStyle: "Volume", lifetime: [0.1, 0.2], speed: [0, 0], size: [[0, 1.5], [1, 2.2]], transparency: [[0, 0.5], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1, lockedToPart: true },
    ],
    lights: [{ name: "Zap", color: "primary", brightness: 0, range: 10 }],
    timeline: [
      { t: 0, type: "burst", target: "Flash" },
      { t: 0, type: "enable", target: "Arc1" },
      { t: 0, type: "enable", target: "Sparks" },
      { t: 0, type: "enable", target: "Glow" },
      { t: 0, type: "burst", target: "Sparks" },
      { t: 0, type: "jitter", target: "Arc1", amount: 1.6, duration: 0.85, frequency: 24 },
      { t: 0.08, type: "enable", target: "Arc2" },
      { t: 0.08, type: "jitter", target: "Arc2", amount: 1.6, duration: 0.8, frequency: 24 },
      { t: 0.3, type: "disable", target: "Arc1" },
      { t: 0.3, type: "burst", target: "Sparks", count: 6 },
      { t: 0.36, type: "enable", target: "Arc3" },
      { t: 0.36, type: "jitter", target: "Arc3", amount: 1.2, duration: 0.3, frequency: 28 },
      { t: 0.42, type: "enable", target: "Arc1" },
      { t: 0.6, type: "burst", target: "Sparks", count: 6 },
      { t: 0.62, type: "disable", target: "Arc2" },
      { t: 0.66, type: "disable", target: "Arc3" },
      { t: 0.85, type: "disable", target: "Arc1" },
      { t: 0.85, type: "disable", target: "Sparks" },
      { t: 0.85, type: "disable", target: "Glow" },
      { t: 0, type: "flash", target: "Zap", brightness: 3, duration: 0.12, every: 0.2 },
      { t: 0, type: "highlight", color: "primary", duration: 0.85 },
    ],
  },
  poof: {
    family: "magic",
    description: "Cartoon poof: a quick flash and ring, soft smoke puffs with a second puff a beat later, low dust rolling out, sparkles and spinning stars. For spawning, despawning or transforming pets, NPCs and items.",
    palette: { primary: "#f4f1ea", secondary: "#c9c3b8", accent: "#ffe14a" },
    loop: false,
    duration: 1,
    size: [2, 2, 2],
    emitters: [
      { name: "Puffs", generated: "smoke-puff", burst: 14, rate: 0, shape: "sphere", shapeStyle: "Volume", lifetime: [0.55, 0.85], speed: [5, 8], spread: [180, 180], size: [[0, 1], [0.35, 2.2], [1, 2.6]], transparency: [[0, 0.05], [0.55, 0.25], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "smoke-dense", lightInfluence: 0.6, drag: 5, rotation: [0, 360], rotSpeed: [-60, 60] },
      { name: "Sparkles", burst: 10, rate: 0, lifetime: [0.4, 0.65], speed: [7, 11], spread: [180, 180], size: [[0, 0.4], [1, 0]], color: "accent", texture: "spark", lightEmission: 1, drag: 4, rotSpeed: [-200, 200] },
      FLASH("Flash", WHITE, 3, 0.1),
      RING("Ring", "primary", 0.5, 5, 0.2, false),
      GLINTS("Stars", 5, 0.8, { speed: [6, 10], lifetime: [0.4, 0.6] }),
      { name: "Dust", generated: "smoke-puff", burst: 6, rate: 0, offset: [0, -1, 0], direction: "Top", lifetime: [0.4, 0.6], speed: [3, 6], spread: [85, 85], size: [[0, 0.8], [1, 1.8]], transparency: [[0, 0.4], [1, 1]], color: "secondary", texture: "smoke", lightInfluence: 1, rotation: [0, 360], drag: 4, zOffset: -0.5 },
    ],
    timeline: [
      { t: 0, type: "sound", cue: "whoosh", volume: 0.5 },
      ...burstAll(["Flash", "Ring", "Puffs", "Sparkles", "Dust"]),
      { t: 0.04, type: "burst", target: "Stars" },
      { t: 0.06, type: "burst", target: "Puffs", count: 5 },
    ],
  },
  "loot-beam": {
    family: "reward",
    description: "Looping loot beam: a tall light pillar around a thin white-hot core, rising sparkles and star twinkles, a glow at the base and a pulsing ground ripple over a dropped item. Recolour it per rarity with palette.",
    palette: { primary: "#ffd84a", secondary: "#ffb31a", accent: WHITE },
    loop: true,
    duration: 0,
    size: [1.2, 0.2, 1.2],
    cullDistance: 600,
    emitters: [
      { name: "Pillar", type: "beam", from: [0, 0, 0], to: [0, 18, 0], width: [1.6, 0.5], segments: 2, color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]], transparency: [[0, 0.1], [0.6, 0.45], [1, 1]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "Rise", rate: 10, shape: "cylinder", shapeStyle: "Volume", direction: "Top", lifetime: [1.4, 2.2], speed: [4, 7], size: [[0, 0.35], [0.7, 0.3], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, rotSpeed: [-90, 90] },
      { name: "Ripple", rate: 1.2, direction: "Top", lifetime: [1.2, 1.2], speed: [0.01, 0.01], size: [[0, 0.8], [1, 4]], transparency: [[0, 0.3], [0.7, 0.7], [1, 1]], color: "primary", texture: "shockwave", lightEmission: 1, orientation: "VelocityPerpendicular", zOffset: 0.2 },
      { name: "Core", type: "beam", from: [0, 0, 0], to: [0, 14, 0], width: [0.4, 0.1], segments: 2, color: "accent", transparency: [[0, 0], [0.7, 0.3], [1, 1]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "Halo", rate: 2, offset: [0, 0.5, 0], lifetime: [0.8, 1], speed: [0, 0], size: [[0, 2.5], [0.5, 3.2], [1, 2.5]], transparency: [[0, 1], [0.3, 0.5], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1 },
      GLINTS("Glints", 0, 0.6, { rate: 3, shape: "cylinder", shapeStyle: "Volume", direction: "Top", spread: [10, 10], speed: [2, 4], lifetime: [1, 1.6], drag: 0 }),
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 1.2, range: 10, enabled: true, offset: [0, 2, 0] }],
    timeline: [{ t: 0, type: "tween", target: "Glow", prop: "Brightness", to: 2.2, duration: 0.6, easing: "Sine", direction: "InOut", every: 1.2 }],
  },
  fireworks: {
    family: "reward",
    description: "Firework: a rising rocket with a spark tail, a two-colour shell burst 25 studs up with a ring and a sky flash, glitter that falls and crackles late, and smoke drifting where it burst (about 3 s). Play it on the ground; recolour with palette.",
    palette: { primary: "#ff4d8d", secondary: "#ffd84a", accent: WHITE },
    loop: false,
    duration: 3,
    cullDistance: 1000,
    scalability: { low: 0.5, medium: 0.8, high: 1 },
    emitters: [
      { name: "Rocket", burst: 1, rate: 0, direction: "Top", lifetime: [0.62, 0.62], speed: [40, 40], spread: [2, 2], size: 0.7, color: "accent", texture: "glow", lightEmission: 1 },
      { name: "Tail", burst: 34, rate: 0, direction: "Top", lifetime: [0.3, 0.7], speed: [16, 38], spread: [3, 3], size: [[0, 0.3], [1, 0]], color: [[0, "accent"], [1, "secondary"]], texture: "spark", lightEmission: 1, acceleration: [0, -12, 0] },
      { name: "Shell", burst: 70, rate: 0, offset: [0, 25, 0], lifetime: [1.2, 1.8], speed: [14, 20], spread: [180, 180], size: [[0, 0.45], [0.7, 0.35], [1, 0]], transparency: [[0, 0], [0.75, 0.1], [1, 1]], color: [[0, "accent"], [0.2, "primary"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 1.4, acceleration: [0, -8, 0] },
      { name: "Glitter", burst: 40, rate: 0, offset: [0, 25, 0], lifetime: [1.4, 2], speed: [8, 13], spread: [180, 180], size: [[0, 0.3], [1, 0]], color: [[0, "accent"], [1, "secondary"]], texture: "spark", lightEmission: 1, drag: 1.2, acceleration: [0, -6, 0], rotSpeed: [-300, 300] },
      { ...FLASH("Flash", "accent", 8, 0.15), offset: [0, 25, 0] },
      { ...RING("Ring", "accent", 2, 30, 0.4, false), offset: [0, 25, 0] },
      { name: "Crackle", burst: 24, rate: 0, offset: [0, 25, 0], lifetime: [0.12, 0.25], speed: [12, 18], spread: [180, 180], size: [[0, 0.4], [0.5, 0.2], [1, 0]], color: "accent", texture: "spark", lightEmission: 1, drag: 6 },
      { name: "Smoke", burst: 5, rate: 0, offset: [0, 25, 0], lifetime: [1.8, 2.2], speed: [2, 4], spread: [180, 180], size: [[0, 3], [1, 6]], transparency: [[0, 1], [0.2, 0.85], [1, 1]], color: "#7a7480", texture: "smoke", lightEmission: 0.1, lightInfluence: 1, rotation: [0, 360], zOffset: -1 },
    ],
    lights: [{ name: "Sky", color: "primary", brightness: 0, range: 50, offset: [0, 25, 0] }],
    timeline: [
      { t: 0, type: "sound", cue: "whoosh", volume: 0.5 },
      { t: 0, type: "burst", target: "Rocket" },
      { t: 0, type: "burst", target: "Tail" },
      { t: 0.62, type: "burst", target: "Shell" },
      { t: 0.64, type: "burst", target: "Glitter" },
      { t: 0.62, type: "burst", target: "Flash" },
      { t: 0.62, type: "burst", target: "Ring" },
      { t: 0.7, type: "burst", target: "Smoke" },
      { t: 1.25, type: "burst", target: "Crackle" },
      { t: 0.62, type: "sound", cue: "explosion", volume: 0.45 },
      { t: 1.25, type: "sound", cue: "explosion", volume: 0.15 },
      { t: 0.62, type: "flash", target: "Sky", brightness: 5, duration: 0.9 },
    ],
  },
  "meteor-strike": (() => {
    // A meteor falls from 40 studs straight down with a fire streak behind it and lands at 0.5 s: a flash, a shock
    // ring mesh racing out across the floor, a fan of flame spikes, rocks, a flat ring, smoke rolling up and embers.
    const hit = 0.5;
    return {
      family: "combat",
      description: "Meteor strike (about 1.8 s): a meteor falls from 40 studs up with a fire streak and a ground light that brightens as it comes, then lands at 0.5 s with a flash, a shock-ring mesh racing out, a fan of flame spikes, flying rocks, a flat ring, smoke rolling up, lingering embers, a big light flash and shake. Play it on the ground. The shock ring is a generated mesh: until its OBJ is recorded the build keeps the particles only.",
      palette: { primary: "#ff8a2a", secondary: "#c2300f", accent: "#fff0c0" },
      loop: false,
      duration: 1.8,
      cullDistance: 800,
      scalability: { low: 0.4, medium: 0.7, high: 1 },
      emitters: [
        { name: "Meteor", burst: 1, rate: 0, offset: [0, 40, 0], direction: "Bottom", lifetime: [hit, hit], speed: [80, 80], spread: [0, 0], size: 2.5, color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: 1 },
        { name: "Streak", burst: 40, rate: 0, offset: [0, 40, 0], direction: "Bottom", lifetime: [0.4, hit], speed: [40, 80], spread: [2, 2], size: [[0, 2], [1, 0.6]], transparency: [[0, 0.1], [1, 1]], color: [[0, "accent"], [0.4, "primary"], [1, "secondary"]], texture: "fire", lightEmission: 1, rotation: [0, 360] },
        { ...FLASH("Flash", [[0, "accent"], [0.4, "primary"], [1, "secondary"]], 10, 0.25), offset: [0, 1, 0] },
        { name: "Crater", type: "mesh", mesh: "shock-ring", meshSize: [3, 0.8, 3], color: "primary", brightness: 1.6, transparency: 1 },
        RING("Wave", "primary", 2, 26, 0.6),
        { name: "Spikes", generated: "spike", burst: 14, rate: 0, direction: "Top", lifetime: [0.35, 0.55], speed: [16, 26], spread: [40, 40], size: [[0, 2], [0.3, 3], [1, 1]], squash: [[0, -1], [1, -1]], orientation: "VelocityParallel", color: [[0, "accent"], [0.4, "primary"], [1, "secondary"]], texture: "fire", lightEmission: 1, drag: 3 },
        { name: "Rocks", generated: "shard", burst: 12, rate: 0, direction: "Top", lifetime: [0.7, 1.1], speed: [18, 30], spread: [45, 45], size: [[0, 0.8], [1, 0.6]], rotation: [0, 360], rotSpeed: [-360, 360], color: "#5a4a40", texture: "spark", lightInfluence: 1, acceleration: [0, -60, 0] },
        { name: "Smoke", generated: "smoke-puff", burst: 12, rate: 0, direction: "Top", lifetime: [1, 1.3], speed: [6, 12], spread: [70, 70], size: [[0, 3], [0.4, 6], [1, 8]], transparency: [[0, 1], [0.12, 0.35], [1, 1]], color: "#3e3632", texture: "smoke-dense", lightInfluence: 1, rotation: [0, 360], rotSpeed: [-40, 40], drag: 2.5, acceleration: [0, 3, 0], zOffset: -1 },
        { name: "Embers", burst: 20, rate: 0, offset: [0, 1, 0], lifetime: [0.8, 1.2], speed: [6, 14], spread: [180, 180], size: [[0, 0.25], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "ember", lightEmission: 1, rotation: [0, 360], acceleration: [0, 4, 0], drag: 1.5 },
      ],
      lights: [{ name: "Glow", color: "primary", brightness: 0, range: 30, offset: [0, 2, 0] }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh" },
        ...burstAll(["Meteor", "Streak"]),
        { t: 0, type: "tween", target: "Glow", prop: "Brightness", to: 2, duration: hit, easing: "Quad", direction: "In" },
        { t: hit, type: "sound", cue: "explosion" },
        { t: hit, type: "burst", target: "Flash" },
        { t: hit, type: "burst", target: "Wave" },
        { t: hit, type: "burst", target: "Spikes" },
        { t: hit, type: "burst", target: "Rocks" },
        { t: hit + 0.05, type: "burst", target: "Embers" },
        { t: hit + 0.06, type: "burst", target: "Smoke" },
        { t: hit + 0.12, type: "burst", target: "Wave" },
        { t: hit, type: "tween", target: "Crater", prop: "Scale", to: 1, duration: 0 },
        { t: hit, type: "tween", target: "Crater", prop: "Transparency", to: 0.1, duration: 0.03 },
        { t: hit + 0.01, type: "tween", target: "Crater", prop: "Scale", to: 7, duration: 0.45, easing: "Quart", direction: "Out" },
        { t: hit + 0.15, type: "tween", target: "Crater", prop: "Transparency", to: 1, duration: 0.35, easing: "Quad", direction: "In" },
        { t: hit, type: "flash", target: "Glow", brightness: 8, duration: 0.5 },
        { t: hit, type: "shake", magnitude: 1.4, duration: 0.5, frequency: 16 },
      ],
    } satisfies PresetDef;
  })(),
  "black-hole": {
    family: "magic",
    description: "Looping black hole: a dark core inside a glowing rim, a vortex disc and a bright accretion ring turning against each other (the ring breathes), streaks and debris falling in, an implosion pulse and a flickering violet light. The disc and ring are generated meshes: until their OBJ files are recorded the build keeps the particles only.",
    palette: { primary: "#9b4dff", secondary: "#3a1c7a", accent: "#ffd6ff" },
    loop: true,
    duration: 0,
    size: [6, 6, 6],
    cullDistance: 600,
    scalability: { low: 0.4, medium: 0.7, high: 1 },
    emitters: [
      { name: "Disc", type: "mesh", mesh: "vortex", meshSize: [12, 1, 12], color: "secondary", brightness: 1.4, transparency: 0.3 },
      { name: "Accretion", type: "mesh", mesh: "shock-ring", meshSize: [7, 0.6, 7], color: "accent", brightness: 2, transparency: 0.2 },
      { name: "Core", rate: 6, lifetime: [0.4, 0.5], speed: [0, 0], size: 3.2, color: "#05030a", texture: "glow", lightEmission: 0, lightInfluence: 0, zOffset: 1, lockedToPart: true },
      { name: "Rim", rate: 6, lifetime: [0.4, 0.5], speed: [0, 0], size: [[0, 4.4], [0.5, 4.8], [1, 4.4]], transparency: [[0, 0.3], [1, 0.6]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -0.5, lockedToPart: true },
      { name: "Infall", generated: "dot", rate: 30, shape: "sphere", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.5, 0.8], speed: [6, 10], size: [[0, 0.3], [1, 0.05]], squash: [[0, -2], [1, -1]], orientation: "VelocityParallel", color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, lockedToPart: true },
      { name: "Debris", generated: "shard", rate: 5, shape: "sphere", shapeStyle: "Surface", shapeInOut: "Inward", lifetime: [0.6, 0.9], speed: [3, 5], size: [[0, 0.45], [1, 0.1]], rotation: [0, 360], rotSpeed: [-300, 300], color: "#8a7fa0", texture: "spark", lightInfluence: 1, lockedToPart: true },
      { name: "Implode", rate: 1.2, lifetime: [0.8, 0.8], speed: [0, 0], size: [[0, 9], [1, 1]], transparency: [[0, 1], [0.4, 0.5], [1, 1]], color: "primary", texture: "implosion", lightEmission: 1, rotSpeed: [90, 150], lockedToPart: true },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 1.5, range: 16, enabled: true }],
    timeline: [
      { t: 0, type: "spin", target: "Disc", amount: 160 },
      { t: 0, type: "spin", target: "Accretion", amount: -260 },
      { t: 0, type: "tween", target: "Accretion", prop: "Scale", to: 1.08, duration: 0.4, easing: "Sine", direction: "InOut", every: 0.8 },
      { t: 0, type: "flicker", target: "Glow", amount: 0.25, every: 0.1 },
      { t: 0, type: "sound", cue: "whoosh", volume: 0.4, every: 2.4 },
    ],
  },
  "sword-storm": (() => {
    // Four blades cut around the front of the root a beat apart (diagonal, diagonal, flat, vertical), each a swoosh
    // band thinning tail-first; then a claw of stroke arcs spins out with a flash, ring, glints and sparks.
    const cuts: Array<[string, Vec3, Vec3, number, number]> = [
      ["Cut1", [-4, 2, -2], [4, -1, -3], 2, 0],
      ["Cut2", [4, 2.5, -2.5], [-4, -0.5, -3], -2, 0.08],
      ["Cut3", [-4.5, 0, -3.5], [4.5, 0.5, -2.5], 2, 0.16],
      ["Cut4", [0, 4, -3], [0.5, -3, -3], 1.5, 0.24],
    ];
    const finale = 0.36;
    return {
      family: "combat",
      description: "Sword storm (about 1.1 s): four blades cut around the front of the root (-Z) a beat apart, diagonal, diagonal, flat and vertical, each a swoosh band that thins tail-first with sparks on the cut; then a claw of stroke arcs spins out with a flash, ring, star glints, a light pop and a shake. The strokes are a generated mesh: until its OBJ is recorded the build keeps the blades and particles.",
      palette: { primary: "#9fe8ff", secondary: "#3b6bff", accent: WHITE },
      loop: false,
      duration: 1.1,
      emitters: [
        ...cuts.map(([name, from, to, bow, t0]): EmitterSpec => ({ name, type: "beam", generated: "swoosh", from, to, curve: [bow, 0], width: [0.4, 1.9], segments: 24, transparency: [[0, 1], [0.35, 0.1], [0.9, 0.05], [1, 0.6]], color: [[0, "secondary"], [0.55, "primary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: t0 === 0 })),
        { name: "Strokes", type: "mesh", mesh: "strokes", meshSize: [10, 1, 10], offset: [0, 0.5, -1], color: "primary", brightness: 1.8, transparency: 1 },
        { ...FLASH("Flash", [[0, "accent"], [1, "primary"]], 5, 0.14), offset: [0, 0.5, -3] },
        { ...RING("Ring", "accent", 1, 9, 0.3, false), offset: [0, 0.5, -3] },
        { ...STREAKS("Sparks", 16, [16, 30]), offset: [0, 0.5, -3] },
        { ...GLINTS("Glints", 6, 0.9), offset: [0, 0.5, -3] },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 14, offset: [0, 0.5, -3] }],
      timeline: [
        ...cuts.flatMap(([name, , , , t0]): TimelineEvent[] => [
          ...(t0 > 0 ? [{ t: t0, type: "enable" as const, target: name }] : []),
          { t: t0, type: "sound", cue: "sword-slash", volume: 0.6 },
          { t: t0, type: "burst", target: "Sparks", count: 5 },
          { t: t0 + 0.06, type: "tween", target: name, prop: "Width0", to: 0, duration: 0.14, easing: "Quad", direction: "In" },
          { t: t0 + 0.06, type: "tween", target: name, prop: "Width1", to: 0, duration: 0.22, easing: "Quad", direction: "In" },
          { t: t0 + 0.3, type: "disable", target: name },
        ]),
        { t: finale, type: "tween", target: "Strokes", prop: "Transparency", to: 0.1, duration: 0.04 },
        { t: finale, type: "spin", target: "Strokes", amount: -720, duration: 0.35 },
        { t: finale + 0.12, type: "tween", target: "Strokes", prop: "Transparency", to: 1, duration: 0.25, easing: "Quad", direction: "In" },
        ...["Flash", "Ring", "Sparks", "Glints"].map((target): TimelineEvent => ({ t: finale, type: "burst", target })),
        { t: finale, type: "flash", target: "Pop", brightness: 4, duration: 0.25 },
        { t: finale, type: "shake", magnitude: 0.4, duration: 0.25, frequency: 22, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "fire-breath": {
    family: "magic",
    description: "Looping fire breath: a cone of rolling flames toward -Z around a bright inner jet, embers flying, dark smoke rising off the end, a glow at the mouth and a flickering light. Attach to the Head or a hand and stop the handle when the breath ends.",
    palette: { primary: "#ffa03a", secondary: "#ff3d12", accent: "#fff1c4" },
    loop: true,
    duration: 0,
    cullDistance: 400,
    scalability: { low: 0.5, medium: 0.8, high: 1 },
    emitters: [
      { name: "Flames", generated: "flame", rate: 50, direction: "Front", lifetime: [0.45, 0.6], speed: [26, 34], spread: [12, 12], size: [[0, 0.8], [0.5, 2.6], [1, 4]], transparency: [[0, 0.1], [0.6, 0.3], [1, 1]], color: [[0, "accent"], [0.3, "primary"], [0.7, "secondary"], [1, "#3a2a22"]], texture: "fire", lightEmission: 0.9, rotation: [0, 360], rotSpeed: [-90, 90], drag: 1.5 },
      { name: "Jet", rate: 30, direction: "Front", lifetime: [0.15, 0.25], speed: [30, 36], spread: [4, 4], size: [[0, 0.5], [1, 1.4]], squash: [[0, -1.5], [1, -1.5]], orientation: "VelocityParallel", color: "accent", texture: "glow", lightEmission: 1, lightInfluence: 0 },
      { name: "Smoke", rate: 8, direction: "Front", lifetime: [0.9, 1.2], speed: [14, 20], spread: [18, 18], size: [[0, 2], [1, 5]], transparency: [[0, 1], [0.3, 0.6], [1, 1]], color: "#3a3430", texture: "smoke", lightInfluence: 1, rotation: [0, 360], acceleration: [0, 4, 0], drag: 1, zOffset: -1 },
      { name: "Embers", rate: 14, direction: "Front", lifetime: [0.6, 1], speed: [20, 30], spread: [20, 20], size: [[0, 0.2], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "ember", lightEmission: 1, acceleration: [0, 3, 0], drag: 1 },
      { name: "Mouth", rate: 6, lifetime: [0.2, 0.3], speed: [0, 0], size: [[0, 1.6], [1, 2.2]], transparency: [[0, 0.4], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, lockedToPart: true },
    ],
    lights: [{ name: "Fire", color: "primary", brightness: 2.5, range: 18, enabled: true, offset: [0, 0, -6] }],
    timeline: [
      { t: 0, type: "flicker", target: "Fire", amount: 0.35, every: 0.08 },
      { t: 0, type: "sound", cue: "whoosh", volume: 0.5, every: 1.5 },
    ],
  },
  "earth-spikes": (() => {
    // Rock spikes burst up in a line toward -Z, one row every 0.06 s, with rocks, dust and a ring at the far end.
    const rows = [1, 2, 3, 4].map((i): EmitterSpec => ({
      name: `Spikes${i}`,
      generated: "spike",
      burst: 6,
      rate: 0,
      offset: [0, 0, -2.6 * i],
      direction: "Top",
      lifetime: [0.5, 0.7],
      speed: [0.5, 1],
      spread: [15, 15],
      size: [[0, 0], [0.12, 2.6 + i * 0.4], [0.7, 2.4 + i * 0.4], [1, 0]],
      color: [[0, "accent"], [0.5, "primary"], [1, "secondary"]],
      texture: "fire",
      lightEmission: 0,
      lightInfluence: 1,
    }));
    return {
      family: "combat",
      description: "Earth spikes (about 1.2 s): rows of rock spikes burst out of the ground in a line toward -Z, one row a beat after the other, throwing rocks and dust, with a ring cracking out at the far end and a shake. Play it on the ground at the caster's feet, facing the target.",
      palette: { primary: "#b8865a", secondary: "#6b4a30", accent: "#ffd7a0" },
      loop: false,
      duration: 1.2,
      emitters: [
        ...rows,
        { name: "Rocks", generated: "shard", burst: 14, rate: 0, offset: [0, 0, -6], direction: "Top", lifetime: [0.6, 0.9], speed: [12, 20], spread: [50, 50], size: [[0, 0.6], [1, 0.4]], rotation: [0, 360], rotSpeed: [-300, 300], color: "secondary", texture: "spark", lightInfluence: 1, acceleration: [0, -55, 0] },
        { name: "Dust", generated: "smoke-puff", burst: 12, rate: 0, offset: [0, 0, -6], direction: "Top", lifetime: [0.7, 1], speed: [5, 9], spread: [80, 80], size: [[0, 1.5], [1, 3.5]], transparency: [[0, 1], [0.15, 0.45], [1, 1]], color: "primary", texture: "smoke", lightInfluence: 1, rotation: [0, 360], drag: 3, zOffset: -0.5 },
        { ...RING("Crack", "primary", 1, 9, 0.5), offset: [0, 0.1, -10.4], lightEmission: 0.3, lightInfluence: 1 },
      ],
      timeline: [
        { t: 0, type: "sound", cue: "hit-heavy" },
        ...rows.map((r, i): TimelineEvent => ({ t: i * 0.06, type: "burst", target: r.name })),
        { t: 0.04, type: "burst", target: "Rocks" },
        { t: 0.08, type: "burst", target: "Dust" },
        { t: 0.18, type: "burst", target: "Crack" },
        { t: 0, type: "shake", magnitude: 0.5, duration: 0.4, frequency: 18 },
      ],
    } satisfies PresetDef;
  })(),
  "shield-break": {
    family: "scifi",
    description: "Shield break (about 1 s): a ForceField bubble flickers and shatters into glowing shards that fly out and fall, with a flash, a camera-facing ring, spark streaks, star glints, a light pop and a small shake. Play it where a shield-bubble was.",
    palette: { primary: "#59c8ff", secondary: "#bdf0ff", accent: WHITE },
    loop: false,
    duration: 1,
    size: [7, 7, 7],
    emitters: [
      { name: "Shell", type: "shell", shellShape: "Ball", material: "ForceField", shellSize: [7, 7, 7], color: "primary", transparency: 0.1 },
      { name: "Shards", generated: "shard", burst: 30, rate: 0, shape: "sphere", shapeStyle: "Surface", lifetime: [0.5, 0.8], speed: [14, 24], size: [[0, 0.7], [1, 0.4]], rotation: [0, 360], rotSpeed: [-360, 360], color: [[0, "secondary"], [1, "primary"]], texture: "spark", lightEmission: 0.8, acceleration: [0, -30, 0] },
      FLASH("Flash", [[0, "accent"], [1, "primary"]], 6, 0.12),
      RING("Ring", "secondary", 3, 12, 0.3, false),
      STREAKS("Sparks", 16, [20, 32]),
      GLINTS("Glints", 10, 0.7, { shape: "sphere", shapeStyle: "Surface", speed: [3, 8] }),
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 14 }],
    timeline: [
      { t: 0, type: "tween", target: "Shell", prop: "Transparency", to: 0.6, duration: 0.03 },
      { t: 0.04, type: "tween", target: "Shell", prop: "Transparency", to: 0, duration: 0.03 },
      { t: 0.08, type: "sound", cue: "ice-shatter" },
      { t: 0.08, type: "tween", target: "Shell", prop: "Transparency", to: 1, duration: 0.08 },
      ...["Flash", "Ring", "Shards", "Sparks"].map((target): TimelineEvent => ({ t: 0.08, type: "burst", target })),
      { t: 0.12, type: "burst", target: "Glints" },
      { t: 0.08, type: "flash", target: "Pop", brightness: 3, duration: 0.25 },
      { t: 0.08, type: "shake", magnitude: 0.3, duration: 0.2, frequency: 22, minQuality: "medium" },
    ],
  },
  revive: {
    family: "magic",
    description: "Revive (about 2 s): a pillar of light comes down onto the target, feathers drift down through it, a ground ring with an echo, a soft body glow, sparkles rising, a halo ring above the head, a highlight and a light ramp; the pillar narrows away at the end. Follows the target.",
    palette: { primary: "#ffe9a8", secondary: "#ffc54d", accent: WHITE },
    loop: false,
    follow: true,
    duration: 2,
    size: [3, 6, 3],
    emitters: [
      { name: "Pillar", type: "beam", from: [0, 30, 0], to: [0, -3, 0], width: [3, 2.4], segments: 2, color: [[0, "accent"], [1, "primary"]], transparency: [[0, 0.6], [0.5, 0.2], [1, 0.1]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "Feathers", generated: "leaf", rate: 10, enabled: true, shape: "cylinder", shapeStyle: "Volume", offset: [0, 4, 0], direction: "Bottom", lifetime: [1.5, 2], speed: [1, 2], size: [[0, 0], [0.15, 0.6], [0.85, 0.55], [1, 0]], rotation: [0, 360], rotSpeed: [-90, 90], color: "accent", texture: "spark", lightEmission: 0.5, lightInfluence: 0.5, drag: 1 },
      STREAKS("Rise", 20, [4, 8], { shape: "cylinder", shapeStyle: "Volume", direction: "Top", spread: [10, 10], lifetime: [0.6, 1], drag: 1 }),
      RING("Ring", "primary", 1, 8, 0.6),
      { ...RING("Halo", "accent", 1, 3.5, 0.8), offset: [0, 3.6, 0] },
      { name: "Glow", burst: 3, rate: 0, shape: "cylinder", shapeStyle: "Volume", lifetime: [0.8, 1.1], speed: [0, 0.5], size: [[0, 2], [0.4, 3.2], [1, 2.6]], transparency: [[0, 1], [0.25, 0.45], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1 },
    ],
    lights: [{ name: "Light", color: "primary", brightness: 0, range: 16, offset: [0, 3, 0] }],
    timeline: [
      { t: 0, type: "sound", cue: "heal" },
      { t: 0, type: "tween", target: "Light", prop: "Brightness", to: 3, duration: 0.5, easing: "Quad", direction: "Out" },
      { t: 0, type: "burst", target: "Ring" },
      { t: 0.2, type: "burst", target: "Glow" },
      { t: 0.3, type: "burst", target: "Ring" },
      { t: 0.4, type: "burst", target: "Rise" },
      { t: 0.6, type: "burst", target: "Halo" },
      { t: 0, type: "highlight", color: "primary", duration: 1.2 },
      { t: 1.1, type: "disable", target: "Feathers" },
      { t: 1.2, type: "tween", target: "Pillar", prop: "Width0", to: 0, duration: 0.4, easing: "Quad", direction: "In" },
      { t: 1.2, type: "tween", target: "Pillar", prop: "Width1", to: 0, duration: 0.5, easing: "Quad", direction: "In" },
      { t: 1.2, type: "tween", target: "Light", prop: "Brightness", to: 0, duration: 0.6, easing: "Quad", direction: "In" },
      { t: 1.75, type: "disable", target: "Pillar" },
    ],
  },
  "wind-slash": {
    family: "combat",
    description: "Wind slash (about 0.6 s): a pale green crescent blade cuts in front of the root (-Z) and thins tail-first, speed lines and a flurry of leaves fly forward, a faint gust puffs out and a glint flashes at the blade's head.",
    palette: { primary: "#b8ffcf", secondary: "#3fbf7a", accent: WHITE },
    loop: false,
    duration: 0.8,
    emitters: [
      { name: "Blade", type: "beam", generated: "swoosh", from: [-4, 0.5, -2.5], to: [4, -0.5, -2.5], bend: "forward", curve: [3, -3], width: [0.3, 1.8], segments: 24, transparency: [[0, 1], [0.4, 0.15], [0.9, 0.1], [1, 1]], color: [[0, "secondary"], [0.6, "primary"], [1, "accent"]], lightEmission: 0.8, faceCamera: true, enabled: true },
      { name: "Lines", generated: "dot", burst: 14, rate: 0, offset: [0, 0, -2], direction: "Front", lifetime: [0.12, 0.2], speed: [30, 40], spread: [25, 25], size: [[0, 0.2], [1, 0.05]], squash: [[0, -4], [1, -3]], orientation: "VelocityParallel", color: "accent", texture: "spark", lightEmission: 1 },
      { name: "Leaves", generated: "leaf", burst: 10, rate: 0, offset: [0, 0, -2], direction: "Front", lifetime: [0.5, 0.8], speed: [12, 20], spread: [40, 40], size: 0.45, rotation: [0, 360], rotSpeed: [-500, 500], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 0.3, lightInfluence: 0.7, drag: 3 },
      { name: "Gust", generated: "smoke-puff", burst: 4, rate: 0, offset: [0, 0, -2], direction: "Front", lifetime: [0.3, 0.5], speed: [8, 12], spread: [30, 30], size: [[0, 1], [1, 3]], transparency: [[0, 1], [0.2, 0.7], [1, 1]], color: "primary", texture: "smoke", lightEmission: 0.3, lightInfluence: 0.7, rotation: [0, 360], drag: 3, zOffset: -0.5 },
      GLINTS("Glint", 1, 1.4, { offset: [3.4, -0.4, -3.6], speed: [0, 0], lifetime: [0.16, 0.22] }),
    ],
    timeline: [
      { t: 0, type: "sound", cue: "sword-slash" },
      ...burstAll(["Lines", "Gust"]),
      { t: 0.02, type: "burst", target: "Glint" },
      { t: 0.04, type: "burst", target: "Leaves" },
      { t: 0.05, type: "tween", target: "Blade", prop: "Width0", to: 0, duration: 0.14, easing: "Quad", direction: "In" },
      { t: 0.05, type: "tween", target: "Blade", prop: "Width1", to: 0, duration: 0.24, easing: "Quad", direction: "In" },
      { t: 0.32, type: "disable", target: "Blade" },
    ],
  },
  // AETHERFORGE sword slash library, family A (kinetic), AF-SLS-001 to 006 (ADR-054). t = 0 is each slash's
  // release marker; the stage markers that follow map to the times named in each comment.
  "razor-crescent": (() => {
    // AF-SLS-001: Slash001_Release = 0, Slash001_End = 0.22 s. A 150-degree cut, right to left at low-chest height,
    // so thin it is mostly edge; a gold filament trails it and needle sparks spit off the head. No smoke.
    const blade = SLASH_ARC("Blade", { from: [4.2, -0.7, -1.4], to: [-4.2, -0.3, -1.4], bend: "forward", curve: [4.6, -4.6], width: [0.14, 1], core: [0.03, 0.3], fade: 0.75, color: [[0, "secondary"], [0.3, AF_SILVER], [0.65, "primary"], [1, "accent"]] });
    const filament = SLASH_ARC("Filament", { from: [4.2, -0.95, -1.2], to: [-4.2, -0.55, -1.2], bend: "forward", curve: [4.3, -4.3], t0: 0.02, width: [0.02, 0.16], core: null, generated: null, fade: 1.2, transparency: [[0, 1], [0.4, 0.2], [1, 0.3]], color: [[0, "#6b4f1d"], [0.6, AF_GOLD], [1, "#fff2c4"]] });
    return {
      family: "combat",
      description: "Razor crescent (AF-SLS-001, about 0.2 s): a 150-degree hair-thin crescent cut right to left at low-chest height in front of the root (-Z), a white edge over cyan and gunmetal fading to navy, a gold filament trailing it, needle sparks spitting off its head, a glint and a few motes left on the cut; no smoke. The blade uses the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 0.5,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...blade.emitters,
        ...filament.emitters,
        STREAKS("Needles", 14, [30, 48], { offset: [-3.6, -0.3, -3.2], direction: "Left", spread: [30, 30], lifetime: [0.14, 0.3], size: [[0, 0.32], [1, 0]], squash: [[0, -2.2], [1, -1]], color: [[0, "accent"], [0.4, "primary"], [1, AF_GOLD]] }),
        GLINTS("Glint", 1, 1.5, { offset: [-3.9, -0.3, -2.8], speed: [0, 0], lifetime: [0.14, 0.2] }),
        { name: "Motes", generated: "dot", burst: 10, rate: 0, offset: [0, -0.5, -4.2], lifetime: [0.25, 0.45], speed: [2, 6], spread: [180, 180], size: [[0, 0.14], [0.5, 0.1], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 4 },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 10, offset: [0, -0.4, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        ...blade.timeline,
        ...filament.timeline,
        { t: 0.03, type: "burst", target: "Needles" },
        { t: 0.05, type: "burst", target: "Glint" },
        { t: 0.06, type: "burst", target: "Motes" },
        { t: 0, type: "flash", target: "Pop", brightness: 1.4, duration: 0.12, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "heavy-cleave": (() => {
    // AF-SLS-002: Slash002_Windup comes before t = 0 (the release); Slash002_Impact = 0.1 s, when the sheet reaches the
    // ground front-left; Slash002_End = 0.36 s. The dust keeps rolling to 0.9 s.
    const hit = 0.1;
    const at: Vec3 = [-2.4, -2.9, -3.8];
    const up = (y: number): Vec3 => [at[0], at[1] + y, at[2]];
    const sheet = SLASH_ARC("Sheet", { from: [3.4, 3.9, -1.8], to: [-2.4, -2.7, -3.8], curve: [-2.6, 2.6], width: [1, 3.8], core: [0.07, 0.65], hold: 0.04, fade: 1.2 });
    return {
      family: "combat",
      description: "Heavy cleave (AF-SLS-002, about 0.35 s cut, 0.9 s in all): a broad pressure sheet descends diagonally from high right and slams into the ground front-left at 0.1 s: a flash, camera shake, a flat dust ring racing over the floor, basalt chunks thrown up and falling hard, gold sparks and unlit ground dust rolling out. Low tier drops the light and shake and halves the dust and debris. The sheet uses the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 0.95,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...sheet.emitters,
        { ...FLASH("Flash", [[0, "accent"], [0.5, "primary"], [1, "secondary"]], 5, 0.14), offset: up(0.6) },
        { ...RING("DustRing", "#8a8478", 1, 13, 0.6), offset: at, color: [[0, "#b7afa0"], [1, "#6e685e"]], transparency: [[0, 0.15], [0.5, 0.55], [1, 1]], lightEmission: 0, lightInfluence: 1 },
        { name: "Basalt", generated: "shard", burst: 12, rate: 0, offset: up(0.3), direction: "Top", lifetime: [0.55, 0.85], speed: [18, 30], spread: [40, 40], acceleration: [0, -50, 0], size: [[0, 1.3], [1, 0.8]], rotation: [0, 360], rotSpeed: [-360, 360], color: [[0, "#4a5262"], [1, "#22262e"]], texture: "spark", lightEmission: 0, lightInfluence: 1 },
        STREAKS("Sparks", 16, [22, 38], { offset: up(0.4), direction: "Top", spread: [70, 70], acceleration: [0, -40, 0], lifetime: [0.2, 0.45], color: [[0, "#fff2c4"], [0.35, "#ffd98a"], [1, AF_GOLD]] }),
        DUST_PUFF("Dust", 12, up(0.4), { lifetime: [0.5, 0.75], speed: [7, 12], spread: [82, 82], size: [[0, 1.4], [0.35, 3.2], [1, 4.2]] }),
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 16, offset: up(1.5) }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        ...sheet.timeline,
        { t: hit, type: "sound", cue: "hit-heavy" },
        { t: hit, type: "burst", target: "Flash" },
        { t: hit, type: "burst", target: "DustRing" },
        { t: hit, type: "burst", target: "Sparks" },
        { t: hit + 0.02, type: "burst", target: "Basalt" },
        { t: hit + 0.04, type: "burst", target: "Dust" },
        { t: hit, type: "flash", target: "Pop", brightness: 3.5, duration: 0.25, minQuality: "medium" },
        { t: hit, type: "shake", magnitude: 0.6, duration: 0.3, frequency: 20, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "twin-cross": (() => {
    // AF-SLS-003: Slash003_Cut1 = 0, Cut2 = 0.11 s, CrossFlash = 0.16 s. The first stroke is aged (dark violet and
    // sapphire, about 0.38 s), the second fresh cyan (about 0.24 s); the X detonates 0.05 s after the second cut.
    const x = 0.16;
    const c: Vec3 = [0, 0.6, -4.2];
    const cut1 = SLASH_ARC("Cut1", { from: [-4.2, 3.9, -4.2], to: [4.2, -2.7, -4.2], curve: [1.6, -1.6], width: [0.5, 2], core: [0.04, 0.4], coreColor: "#cdb8ff", hold: 0.02, color: [[0, "#1a1240"], [0.5, "#3b2a9e"], [1, "#8b2ef5"]] });
    const cut2 = SLASH_ARC("Cut2", { from: [4.2, 3.9, -4.3], to: [-4.2, -2.7, -4.3], curve: [-1.6, 1.6], t0: 0.11, width: [0.6, 2.4], fade: 0.55 });
    return {
      family: "combat",
      description: "Twin cross (AF-SLS-003, about 0.6 s): two diagonal strokes cut an X in front of the root (-Z), upper left to lower right, then upper right to lower left 0.11 s later; the first is an aged dark violet and sapphire stroke that lingers, the second a fresh cyan cut. 0.05 s after the second cut the crossing detonates: a gold flash and four-point star, 14 gold diamond shards and violet wisps. Strokes use the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 0.75,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...cut1.emitters,
        ...cut2.emitters,
        { ...FLASH("Flash", [[0, "accent"], [0.4, "#ffe8a8"], [1, AF_GOLD]], 4.5, 0.16), offset: c },
        GLINTS("Star", 1, 3.4, { offset: c, speed: [0, 0], lifetime: [0.12, 0.16], rotation: [-6, 6], rotSpeed: [-40, 40], color: [[0, "accent"], [1, "#ffe8a8"]] }),
        { name: "Shards", generated: "shard", burst: 14, rate: 0, offset: c, lifetime: [0.3, 0.55], speed: [14, 28], spread: [180, 180], drag: 4, size: [[0, 0.55], [0.4, 0.45], [1, 0]], rotation: [0, 360], rotSpeed: [-300, 300], color: [[0, "accent"], [0.3, "#ffe8a8"], [1, AF_GOLD]], texture: "spark", lightEmission: 1 },
        { name: "Wisps", generated: "smoke-puff", burst: 5, rate: 0, offset: [0, 0.6, -3.9], lifetime: [0.4, 0.7], speed: [2, 5], spread: [180, 180], drag: 3, size: [[0, 1.2], [0.4, 3], [1, 3.8]], transparency: [[0, 0.7], [0.15, 0.4], [1, 1]], rotation: [0, 360], rotSpeed: [-30, 30], color: [[0, "#5a2bc7"], [1, "#1a1030"]], texture: "smoke", lightEmission: 0.3, lightInfluence: 0.3, zOffset: -1 },
      ],
      lights: [{ name: "Pop", color: "#ffd98a", brightness: 0, range: 14, offset: c }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: 0.11, type: "sound", cue: "sword-slash" },
        { t: x, type: "sound", cue: "magic-impact", volume: 0.5 },
        ...cut1.timeline,
        ...cut2.timeline,
        { t: x, type: "burst", target: "Flash" },
        { t: x, type: "burst", target: "Star" },
        { t: x, type: "burst", target: "Shards" },
        { t: x + 0.01, type: "burst", target: "Wisps" },
        { t: x, type: "flash", target: "Pop", brightness: 3.5, duration: 0.25, minQuality: "medium" },
        { t: x, type: "shake", magnitude: 0.35, duration: 0.2, frequency: 24, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "vertical-splitter": (() => {
    // AF-SLS-004: Slash004_Charge comes before t = 0; Slash004_Drop = 0 (the blade falls), SplitImpact = 0.12 s,
    // Recover = 0.4 s. The fissure snaps open at the impact, crackles, holds 1.2 s and closes by 2.4 s.
    const hit = 0.12;
    const at: Vec3 = [0.3, -2.9, -4.4];
    const up = (y: number): Vec3 => [at[0], at[1] + y, at[2]];
    const blade = SLASH_ARC("Blade", { from: [0.3, 5.6, -0.4], to: [0.3, -2.7, -4.4], bend: "forward", curve: [3.6, 0], width: [0.5, 2.8], core: [0.05, 0.55], hold: 0.02 });
    const jet = (name: string, direction: "Left" | "Right"): EmitterSpec => STREAKS(name, 10, [26, 40], { offset: up(0.4), direction, spread: [15, 25], acceleration: [0, -30, 0], lifetime: [0.18, 0.4], color: [[0, "accent"], [0.3, "#ffe7a8"], [1, AF_GOLD]] });
    return {
      family: "combat",
      description: "Vertical splitter (AF-SLS-004, 0.26 s cut, 2.4 s in all): a tall vertical blade guillotines from overhead onto the ground in front of the root (-Z); at 0.12 s a cyan fissure snaps open along the floor ahead and crackles, holding 1.2 s before it closes; unlit dust bursts out to both sides, gold spark jets spray left and right, crystal shards jump, with a light (range 18, no shadows) and shake. Low tier keeps the fissure, halves the dust, cuts the shards from 18 to 8 and drops the light. Blade and fissure use the swoosh and bolt sheets once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 2.45,
      scalability: { low: 0.45, medium: 0.75, high: 1 },
      emitters: [
        ...blade.emitters,
        { name: "Fissure", type: "beam", generated: "bolt", from: [0.3, -2.92, -4.2], to: [0.3, -2.92, -12], curve: [0.3, -0.3], width: [0.1, 0.05], segments: 16, transparency: [[0, 0.1], [0.75, 0.25], [1, 1]], color: [[0, "accent"], [0.25, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: false },
        { name: "FissureGlow", type: "beam", from: [0.3, -2.94, -4.2], to: [0.3, -2.94, -12], curve: [0.3, -0.3], width: [0.1, 0.05], segments: 16, transparency: [[0, 0.3], [0.7, 0.55], [1, 1]], color: [[0, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: false },
        { ...FLASH("Flash", [[0, "accent"], [1, "primary"]], 4.5, 0.12), offset: up(0.5) },
        DUST_PUFF("DustL", 8, up(0.4), { direction: "Left", spread: [20, 35], speed: [10, 16], drag: 3.5 }),
        DUST_PUFF("DustR", 8, up(0.4), { direction: "Right", spread: [20, 35], speed: [10, 16], drag: 3.5 }),
        jet("JetL", "Left"),
        jet("JetR", "Right"),
        { name: "Shards", generated: "shard", burst: 18, rate: 0, offset: up(0.3), direction: "Top", lifetime: [0.5, 0.8], speed: [12, 24], spread: [40, 40], acceleration: [0, -45, 0], size: [[0, 0.6], [1, 0.3]], rotation: [0, 360], rotSpeed: [-300, 300], color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]], texture: "spark", lightEmission: 0.8 },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 18, offset: up(2), shadows: false }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: hit, type: "sound", cue: "hit-heavy" },
        ...blade.timeline,
        // The crack snaps open over a softer glow channel, crackles, holds 1.2 s and closes from the far end.
        ...([["Fissure", 1.4, 0.7], ["FissureGlow", 0.6, 0.25]] as const).flatMap(([target, w0, w1]) => [
          { t: hit, type: "enable" as const, target },
          { t: hit, type: "tween" as const, target, prop: "Width0", to: w0, duration: 0.06, easing: "Back" as const, direction: "Out" as const },
          { t: hit, type: "tween" as const, target, prop: "Width1", to: w1, duration: 0.1, easing: "Quad" as const, direction: "Out" as const },
          { t: hit + 1.2, type: "tween" as const, target, prop: "Width0", to: 0, duration: 1, easing: "Quad" as const, direction: "In" as const },
          { t: hit + 1.2, type: "tween" as const, target, prop: "Width1", to: 0, duration: 0.8, easing: "Quad" as const, direction: "In" as const },
          { t: 2.4, type: "disable" as const, target },
        ]),
        { t: hit, type: "jitter", target: "Fissure", amount: 0.5, duration: 1.3, frequency: 14 },
        { t: hit, type: "burst", target: "Flash" },
        { t: hit, type: "burst", target: "JetL" },
        { t: hit, type: "burst", target: "JetR" },
        { t: hit + 0.02, type: "burst", target: "Shards" },
        { t: hit + 0.03, type: "burst", target: "DustL" },
        { t: hit + 0.03, type: "burst", target: "DustR" },
        { t: hit, type: "flash", target: "Pop", brightness: 4, duration: 0.3, minQuality: "medium" },
        { t: hit, type: "shake", magnitude: 0.7, duration: 0.3, frequency: 20, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "rising-uppercut": (() => {
    // AF-SLS-005: Slash005_Scrape = 0 (the tip drags the floor), Launch = 0.06 s, Apex = 0.26 s. The trench glows to
    // 1.4 s; the debris lands by 0.8 s.
    const launch = 0.06;
    const low: Vec3 = [0.9, -2.8, -3.4];
    const arc = SLASH_ARC("Arc", { from: [0.9, -2.6, -3.4], to: [0.2, 4.6, -0.8], bend: "forward", curve: [0.8, -3.8], t0: launch, width: [0.5, 2.6], hold: 0.04, color: [[0, "secondary"], [0.45, "primary"], [0.85, "#fff2c4"], [1, "accent"]] });
    return {
      family: "combat",
      description: "Rising uppercut (AF-SLS-005, 0.28 s arc, 1.4 s in all): the blade drags a glowing gold trench along the floor in front of the root (-Z), then launches into a hooked arc from the ground to high over the head: scrape sparks and dust at the launch, basalt debris thrown straight up and falling back, rising gold needles and a glint at the apex. The arc uses the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 1.45,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...arc.emitters,
        { name: "Trench", type: "beam", from: [0.9, -2.92, -1], to: [0.9, -2.92, -3.4], curve: [0, 0], width: [0.15, 0.7], segments: 2, transparency: [[0, 0.6], [0.3, 0.15], [1, 0]], color: [[0, "#6b4f1d"], [0.5, AF_GOLD], [1, "#fff2c4"]], lightEmission: 1, faceCamera: true, enabled: true },
        STREAKS("Scrape", 12, [12, 22], { offset: low, direction: "Top", spread: [35, 35], acceleration: [0, -30, 0], lifetime: [0.2, 0.4], color: [[0, "accent"], [0.3, "#ffe7a8"], [1, AF_GOLD]] }),
        { ...FLASH("Flash", [[0, "accent"], [0.5, "#ffe7a8"], [1, "primary"]], 3.2, 0.1), offset: [0.9, -2.4, -3.4] },
        { name: "Debris", generated: "shard", burst: 12, rate: 0, offset: low, direction: "Top", lifetime: [0.55, 0.75], speed: [26, 42], spread: [20, 20], acceleration: [0, -42, 0], size: [[0, 0.6], [1, 0.35]], rotation: [0, 360], rotSpeed: [-360, 360], color: [[0, "#4a5262"], [1, "#22262e"]], texture: "spark", lightEmission: 0, lightInfluence: 1 },
        STREAKS("Needles", 16, [30, 50], { offset: [0.5, 0.5, -3], direction: "Top", spread: [12, 12], lifetime: [0.25, 0.5], drag: 3, size: [[0, 0.4], [1, 0]], squash: [[0, -2.4], [1, -1]], color: [[0, "accent"], [0.3, "#fff2c4"], [1, AF_GOLD]] }),
        GLINTS("Apex", 1, 2, { offset: [0.2, 4.4, -1.5], speed: [0, 0], lifetime: [0.18, 0.24] }),
        DUST_PUFF("Dust", 8, [0.9, -2.6, -3.2], { spread: [70, 70] }),
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 14, offset: [0.6, 0, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh", volume: 0.5 },
        { t: launch, type: "sound", cue: "sword-slash" },
        { t: 0, type: "burst", target: "Scrape", count: 5 },
        { t: 0, type: "burst", target: "Dust" },
        { t: launch, type: "burst", target: "Scrape" },
        { t: launch, type: "burst", target: "Flash" },
        { t: launch + 0.02, type: "burst", target: "Debris" },
        { t: launch + 0.04, type: "burst", target: "Needles" },
        { t: 0.26, type: "burst", target: "Apex" },
        ...arc.timeline,
        { t: 0.4, type: "tween", target: "Trench", prop: "Width0", to: 0, duration: 0.8, easing: "Quad", direction: "In" },
        { t: 0.4, type: "tween", target: "Trench", prop: "Width1", to: 0, duration: 1, easing: "Quad", direction: "In" },
        { t: 1.4, type: "disable", target: "Trench" },
        { t: launch, type: "flash", target: "Pop", brightness: 2.5, duration: 0.3, minQuality: "medium" },
        { t: launch, type: "shake", magnitude: 0.4, duration: 0.2, frequency: 22, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "spiral-slash": (() => {
    // AF-SLS-006: Slash006_SpinStart = 0, Peak = 0.3 s, SpinEnd = 0.62 s: 1.25 turns clockwise seen from above at 720
    // degrees/s. Each half turn is an arc around the root (front, then back), climbing 0.4 studs, so the three rings
    // form a helix; the third (a front half only) is skipped on the low tier.
    const half = 0.125;
    const halfTurn = (name: string, y: number, t0: number, back: boolean, body: ColorInput): ReturnType<typeof SLASH_ARC> =>
      SLASH_ARC(name, { from: [back ? 4 : -4, y, 0.2], to: [back ? -4 : 4, y + 0.75, 0.2], bend: "forward", curve: back ? [-5.2, 5.2] : [5.2, -5.2], t0, width: [0.25, 1.4], core: null, fade: 0.7, color: [[0, "secondary"], [0.45, body], [0.8, "#d8fbff"], [1, "accent"]] });
    // The first ring is the deepest blue, the last the brightest cyan; every head is white-hot.
    const rings = [halfTurn("Ring1F", -1.9, 0, false, "#1f6fd0"), halfTurn("Ring1B", -1.15, half, true, "#1f6fd0"), halfTurn("Ring2F", -0.4, 2 * half, false, "#00b8e8"), halfTurn("Ring2B", 0.35, 3 * half, true, "#00b8e8"), halfTurn("Ring3F", 1.1, 4 * half, false, "primary")];
    const lowSkip = (events: TimelineEvent[]): TimelineEvent[] => events.map((e) => ({ ...e, minQuality: "medium" }));
    return {
      family: "combat",
      description: "Spiral slash (AF-SLS-006, about 0.65 s spin, 1.1 s in all): 1.25 turns clockwise around the root at 720 degrees/s, drawn as half-circle arcs in front and behind that climb as three staggered helical rings; centrifugal gold sparks fling off through the spin and a ring of unlit ground dust swirls out (0.95 s). Low tier draws two rings. Arcs use the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 1.1,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...rings.flatMap((r) => r.emitters),
        STREAKS("Sparks", 8, [28, 40], { offset: [0, -0.2, 0], drag: 4, lifetime: [0.2, 0.4], spread: [180, 20], direction: "Front", color: [[0, "accent"], [0.35, "#ffe7a8"], [1, AF_GOLD]] }),
        { ...RING("DustRing", "#8f887c", 2, 10, 0.95), offset: [0, -2.9, 0], color: [[0, "#b7afa0"], [1, "#6e685e"]], transparency: [[0, 0.7], [0.5, 0.85], [1, 1]], rotation: [0, 360], rotSpeed: [-90, 90], lightEmission: 0, lightInfluence: 1 },
        DUST_PUFF("Dust", 12, [0, -2.6, 0], { lifetime: [0.6, 0.95], speed: [8, 13], spread: [85, 85], drag: 2.5, rotSpeed: [-140, 140] }),
      ],
      lights: [{ name: "Spin", color: "primary", brightness: 0, range: 14, offset: [0, 0, -1] }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh" },
        { t: 0.25, type: "sound", cue: "sword-slash", volume: 0.6 },
        ...rings.slice(0, 4).flatMap((r) => r.timeline),
        ...lowSkip(rings[4]!.timeline),
        { t: 0.06, type: "burst", target: "Sparks" },
        { t: 0.3, type: "burst", target: "Sparks" },
        { t: 0.52, type: "burst", target: "Sparks", minQuality: "medium" },
        { t: 0.05, type: "burst", target: "DustRing" },
        { t: 0.08, type: "burst", target: "Dust" },
        { t: 0, type: "flash", target: "Spin", brightness: 1.6, duration: 0.65, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  // Family B (advanced energy), AF-SLS-007 to 012.
  "multi-crescent": (() => {
    // AF-SLS-007: Slash007_Scrape = 0, Sweep = 0.02 s, End = 0.4 s. Three nested crescents rise from low left to high
    // right, each inner tier 0.02 s behind the one outside it: white-cyan outside, midnight blue with gold ribs, violet
    // inside.
    const outer = SLASH_ARC("Outer", { from: [-3.9, -2.4, -2.9], to: [3.7, 3.7, -2.9], curve: [3, -3], t0: 0.02, width: [0.4, 2.3], fade: 0.9, color: [[0, "primary"], [0.6, "#b8fbff"], [1, "accent"]] });
    const mid = SLASH_ARC("Mid", { from: [-3.2, -1.8, -2.8], to: [3.1, 3.1, -2.8], curve: [2.4, -2.4], t0: 0.04, width: [0.35, 1.7], core: [0.03, 0.28], coreColor: AF_GOLD, fade: 0.9, lightEmission: 0.3, lightInfluence: 0, color: [[0, "#050a18"], [0.5, "secondary"], [1, "#3c5fa8"]] });
    const inner = SLASH_ARC("Inner", { from: [-2.5, -1.2, -2.7], to: [2.5, 2.5, -2.7], curve: [1.8, -1.8], t0: 0.06, width: [0.3, 1.3], core: null, fade: 0.9, color: [[0, "#3a1470"], [0.6, "#8b2ef5"], [1, "#e2c8ff"]] });
    return {
      family: "combat",
      description: "Multi-layer crescent (AF-SLS-007, about 0.4 s): three nested crescents sweep up from low left to high right in front of the root (-Z), each inner tier 0.02 s behind the one outside it: a white-cyan outer blade, a midnight-blue middle tier with a gold rib, a violet inner tier; the tip scrapes the floor at the start, gold needles spray off the head and a glint and motes stay on the cut. Tiers use the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 0.7,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...outer.emitters,
        ...mid.emitters,
        ...inner.emitters,
        STREAKS("Scrape", 12, [14, 24], { offset: [-3.9, -2.8, -2.9], direction: "Top", spread: [40, 40], acceleration: [0, -30, 0], lifetime: [0.2, 0.4], color: [[0, "accent"], [0.3, "#ffe7a8"], [1, AF_GOLD]] }),
        STREAKS("Needles", 14, [16, 28], { offset: [3.5, 3.5, -3], direction: "Top", spread: [40, 40], drag: 7, lifetime: [0.18, 0.36], size: [[0, 0.3], [1, 0]], squash: [[0, -2.2], [1, -1]], color: [[0, "accent"], [0.35, "#fff2c4"], [1, AF_GOLD]] }),
        GLINTS("Glint", 1, 1.6, { offset: [3.6, 3.6, -3.2], speed: [0, 0], lifetime: [0.16, 0.22] }),
        { name: "Motes", generated: "dot", burst: 12, rate: 0, offset: [0.6, 0.4, -3.4], lifetime: [0.3, 0.55], speed: [2, 6], spread: [180, 180], size: [[0, 0.16], [0.5, 0.12], [1, 0]], color: [[0, "accent"], [0.5, "#b48cff"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 4, acceleration: [0, 1, 0] },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 12, offset: [0, 0.5, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: 0, type: "burst", target: "Scrape" },
        ...outer.timeline,
        ...mid.timeline,
        ...inner.timeline,
        { t: 0.06, type: "burst", target: "Needles" },
        { t: 0.08, type: "burst", target: "Glint" },
        { t: 0.1, type: "burst", target: "Motes" },
        { t: 0.02, type: "flash", target: "Pop", brightness: 2, duration: 0.2, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "prism-slash": (() => {
    // AF-SLS-008: a descending diagonal cut that breaks into a mosaic: a prism-gradient arc around a gold core, a gold
    // lattice line beside it, and spinning crystal facets shed from its upper half, then its lower half.
    const arc = SLASH_ARC("Arc", { from: [3.8, 3.3, -2.8], to: [-3.6, -2.3, -2.8], curve: [-2.2, 2.2], width: [0.5, 2.4], core: [0.05, 0.4], coreColor: AF_GOLD, hold: 0.04, color: [[0, "#2a3cff"], [0.3, "primary"], [0.55, "#b48cff"], [0.8, "#e8fbff"], [1, "accent"]] });
    const lattice = SLASH_ARC("Lattice", { from: [3.5, 3.6, -2.7], to: [-3.9, -2, -2.7], curve: [-2.2, 2.2], t0: 0.02, width: [0.03, 0.2], core: null, generated: null, hold: 0.06, transparency: [[0, 1], [0.3, 0.15], [1, 0.25]], color: [[0, "#6b4f1d"], [0.5, AF_GOLD], [1, "#fff2c4"]] });
    const facets = (name: string, offset: Vec3): EmitterSpec => ({ name, generated: "shard", burst: 8, rate: 0, offset, lifetime: [0.45, 0.6], speed: [3, 8], spread: [180, 180], drag: 2, acceleration: [0, -6, 0], size: [[0, 0], [0.1, 0.9], [0.7, 0.7], [1, 0.2]], rotation: [0, 360], rotSpeed: [-180, 180], transparency: [[0, 0.1], [0.5, 0.25], [1, 1]], color: [[0, "accent"], [0.3, "#b48cff"], [0.65, "primary"], [1, "#2a3cff"]], texture: "spark", lightEmission: 0.85 });
    return {
      family: "combat",
      description: "Fragmented geometric slash (AF-SLS-008, about 0.4 s cut, facets to 0.6 s): a descending diagonal prism arc (blue, cyan, violet and white) around a gold core, a fine gold lattice line beside it, then the cut breaks into 16 spinning crystal facets shed from its upper and lower halves, vertex glints and prism sparks off its head. Low tier keeps 6 facets. The arc uses the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 0.8,
      scalability: { low: 0.375, medium: 0.75, high: 1 },
      emitters: [
        ...arc.emitters,
        ...lattice.emitters,
        facets("FacetsA", [0.7, 1.9, -3]),
        facets("FacetsB", [-3, -0.9, -3]),
        GLINTS("Vertex", 3, 0.9, { offset: [-1.7, 0.5, -3], speed: [3, 9], lifetime: [0.3, 0.5] }),
        STREAKS("Sparks", 10, [18, 30], { offset: [-3.3, -2, -2.9], lifetime: [0.15, 0.32], color: [[0, "accent"], [0.4, "#b48cff"], [1, "primary"]] }),
      ],
      lights: [{ name: "Pop", color: "#b48cff", brightness: 0, range: 12, offset: [0, 0.5, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: 0.06, type: "sound", cue: "ice-shatter", volume: 0.35 },
        ...arc.timeline,
        ...lattice.timeline,
        { t: 0.05, type: "burst", target: "FacetsA" },
        { t: 0.09, type: "burst", target: "FacetsB" },
        { t: 0.07, type: "burst", target: "Vertex" },
        { t: 0.03, type: "burst", target: "Sparks" },
        { t: 0, type: "flash", target: "Pop", brightness: 2, duration: 0.25, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "helix-thrust": (() => {
    // AF-SLS-009: a straight thrust along -Z. Two helix ribbons wind round the lance: each is one S-shaped beam (one
    // bowed up and down, one side to side) whose curve sizes swing through zero and back, three half turns in 0.26 s
    // (about 1080 degrees/s with the pair a quarter turn apart), so together they read as a corkscrew.
    const hand: Vec3 = [0, 0.2, -1];
    const tip: Vec3 = [0, 0.2, -8.5];
    const swing = (target: string, start: number): TimelineEvent[] =>
      [0, 1, 2].flatMap((k) => (["CurveSize0", "CurveSize1"] as const).map((prop) => ({ t: Math.round((start + k * 0.085) * 1000) / 1000, type: "tween" as const, target, prop, to: k % 2 === 0 ? -1.4 : 1.4, duration: 0.085, easing: "Sine" as const, direction: "InOut" as const })));
    const lance = SLASH_ARC("Lance", { from: hand, to: tip, curve: [0, 0], width: [0.9, 0.15], core: [0.12, 0.04], fade: 0.8, generated: null, color: [[0, "secondary"], [0.4, "primary"], [1, "accent"]] });
    const helix = (name: string, bend: "up" | undefined, color: Gradient): EmitterSpec => ({ name, type: "beam", from: hand, to: tip, ...(bend ? { bend } : {}), curve: [1.4, 1.4], width: [0.35, 0.12], segments: 24, transparency: [[0, 0.6], [0.3, 0.1], [1, 0.2]], color, lightEmission: 1, faceCamera: true, enabled: true });
    const ring = (name: string, at: Vec3, color: Gradient): EmitterSpec => ({ ...RING(name, "primary", 0.8, 4.5, 0.22), offset: at, direction: "Front", color });
    return {
      family: "combat",
      description: "Double helix thrust (AF-SLS-009, about 0.3 s): a straight lance of light thrusts forward from the root (-Z) and two ribbons, cyan and gold, corkscrew round it at about 1080 degrees/s; two sonic rings pop around the blade and its tip, needle sparks burst forward from the tip and unlit dust kicks back from the feet. The lance and ribbons are plain beams.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 0.7,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...lance.emitters,
        helix("HelixA", "up", [[0, "secondary"], [0.4, "primary"], [1, "accent"]]),
        helix("HelixB", undefined, [[0, "#6b4f1d"], [0.5, AF_GOLD], [1, "#fff2c4"]]),
        ring("RingA", [0, 0.2, -5], [[0, "accent"], [0.3, "primary"], [1, "secondary"]]),
        ring("RingB", tip, [[0, "#fff2c4"], [0.4, AF_GOLD], [1, "#6b4f1d"]]),
        { ...FLASH("Flash", [[0, "accent"], [1, "primary"]], 2.6, 0.1), offset: tip },
        STREAKS("Needles", 16, [40, 60], { offset: tip, direction: "Front", spread: [18, 18], lifetime: [0.12, 0.3], size: [[0, 0.3], [1, 0]], squash: [[0, -2.4], [1, -1.2]], color: [[0, "accent"], [0.4, "primary"], [1, AF_GOLD]] }),
        DUST_PUFF("Dust", 6, [0, -2.8, 0.3], { direction: "Back", spread: [40, 20], speed: [6, 10], lifetime: [0.4, 0.65] }),
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 12, offset: [0, 0.2, -6] }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: 0.03, type: "sound", cue: "whoosh", volume: 0.5 },
        ...lance.timeline,
        ...swing("HelixA", 0),
        ...swing("HelixB", 0.04),
        ...(["HelixA", "HelixB"] as const).flatMap((target) => [
          { t: 0.2, type: "tween" as const, target, prop: "Width0", to: 0, duration: 0.08, easing: "Quad" as const, direction: "In" as const },
          { t: 0.2, type: "tween" as const, target, prop: "Width1", to: 0, duration: 0.12, easing: "Quad" as const, direction: "In" as const },
          { t: 0.34, type: "disable" as const, target },
        ]),
        { t: 0, type: "burst", target: "Dust" },
        { t: 0.04, type: "burst", target: "RingA" },
        { t: 0.08, type: "burst", target: "RingB" },
        { t: 0.06, type: "burst", target: "Flash" },
        { t: 0.06, type: "burst", target: "Needles" },
        { t: 0.06, type: "flash", target: "Pop", brightness: 2.5, duration: 0.2, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "piercing-wave": {
    family: "combat",
    description: "Piercing wave (AF-SLS-010): a detached chevron of light to fly forward with VfxPlayer.projectile (the spec's 85-110 studs/s and 65-stud reach, about 0.65 s, are the game's speed and maxTime): a white-hot tip, two swept chevron wings, a cyan wake and gold and cyan fin trails streaming off the wing tips, gold sparks shed behind, unlit dust skimming the ground under its path, and a sonic ring left hanging at the launch point. A loop, like crescent-wave; blade-hit or impact-shockwave make a good impact. Wings use the swoosh sheet once recorded.",
    palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
    loop: true,
    duration: 0,
    size: [4, 2, 4],
    cullDistance: 600,
    scalability: { low: 0.5, medium: 0.75, high: 1 },
    emitters: [
      { name: "Wake", type: "trail", from: [-0.9, 0, 0.3], to: [0.9, 0, 0.3], trailLifetime: 0.16, minLength: 0.1, widthScale: [[0, 1], [1, 0.2]], transparency: [[0, 0.35], [0.5, 0.6], [1, 1]], color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "FinL", type: "trail", from: [-2.35, 0.62, 1.55], to: [-2.15, 0.38, 1.4], trailLifetime: 0.24, minLength: 0.1, widthScale: [[0, 1], [1, 0]], transparency: [[0, 0.1], [0.6, 0.5], [1, 1]], color: [[0, "#fff2c4"], [0.4, AF_GOLD], [1, "#6b4f1d"]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "FinR", type: "trail", from: [2.35, 0.62, 1.55], to: [2.15, 0.38, 1.4], trailLifetime: 0.24, minLength: 0.1, widthScale: [[0, 1], [1, 0]], transparency: [[0, 0.1], [0.6, 0.5], [1, 1]], color: [[0, "accent"], [0.4, "primary"], [1, "secondary"]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "WingL", type: "beam", generated: "swoosh", from: [-2.3, 0.5, 1.5], to: [0, 0, -1.4], curve: [0.5, -0.5], width: [0.3, 0.9], segments: 16, transparency: [[0, 0.5], [0.3, 0.1], [1, 0]], color: [[0, "secondary"], [0.45, "primary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "WingR", type: "beam", generated: "swoosh", from: [2.3, 0.5, 1.5], to: [0, 0, -1.4], curve: [-0.5, 0.5], width: [0.3, 0.9], segments: 16, transparency: [[0, 0.5], [0.3, 0.1], [1, 0]], color: [[0, "secondary"], [0.45, "primary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "Nose", type: "beam", from: [0, 0, -0.2], to: [0, 0, -2.6], curve: [0, 0], width: [0.7, 0], segments: 2, transparency: [[0, 0.4], [0.5, 0], [1, 0]], color: [[0, "primary"], [0.5, "accent"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: true },
      { name: "Tip", rate: 40, offset: [0, 0, -1.3], lifetime: [0.08, 0.12], speed: [0, 0], size: [[0, 0.6], [1, 0.3]], transparency: [[0, 0.1], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, lockedToPart: true, zOffset: 0.4 },
      { ...RING("LaunchRing", "primary", 1, 6, 0.55), direction: "Front", color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]] },
      DUST_PUFF("Skim", 0, [0, -2.9, 0.8], { rate: 24, lifetime: [0.35, 0.6], speed: [3, 6], spread: [60, 60], size: [[0, 0.8], [0.4, 2], [1, 2.8]] }),
      { name: "Sparks", generated: "dot", rate: 30, offset: [0, 0, 1], lifetime: [0.2, 0.4], speed: [2, 6], spread: [180, 180], drag: 3, acceleration: [0, -10, 0], size: [[0, 0.2], [1, 0]], color: [[0, "#fff2c4"], [1, AF_GOLD]], texture: "spark", lightEmission: 1 },
    ],
    lights: [{ name: "Glow", color: "primary", brightness: 1.5, range: 12 }],
    timeline: [
      { t: 0, type: "sound", cue: "sword-slash" },
      { t: 0, type: "burst", target: "LaunchRing" },
      { t: 0, type: "flash", target: "Glow", brightness: 3, duration: 0.2 },
      { t: 0, type: "flicker", target: "Glow", amount: 0.2, every: 0.08 },
    ],
  },
  "tri-ribbon": (() => {
    // AF-SLS-011: a reverse backhand, left to right. Three stacked ribbons 0.03 s apart and tilted alternately, so
    // the stack ripples like one sinuous band: gold on top, cyan to navy in the middle, violet below.
    const tier1 = SLASH_ARC("Tier1", { from: [-4.2, 1.1, -1.2], to: [4.2, -0.4, -1.2], bend: "forward", curve: [4.4, -4.4], width: [0.25, 1.1], core: [0.03, 0.25], coreColor: "#fff2c4", fade: 0.9, color: [[0, "#6b4f1d"], [0.45, "#f0b93a"], [0.8, "#ffe7a8"], [1, "#fff2c4"]] });
    const tier2 = SLASH_ARC("Tier2", { from: [-4.2, 0, -1.1], to: [4.2, 0.2, -1.1], bend: "forward", curve: [4.6, -4.6], t0: 0.03, width: [0.3, 1.4], fade: 0.9 });
    const tier3 = SLASH_ARC("Tier3", { from: [-4.2, -0.9, -1], to: [4.2, 0.6, -1], bend: "forward", curve: [4.8, -4.8], t0: 0.06, width: [0.2, 1], core: null, fade: 0.9, color: [[0, "#2a0f45"], [0.55, "#8b2ef5"], [1, "#e2c8ff"]] });
    return {
      family: "combat",
      description: "Three-tier ribbon (AF-SLS-011, about 0.4 s): a reverse backhand cuts left to right in front of the root (-Z) as three stacked ribbons a phase (0.03 s) apart and tilted alternately, so the band ripples: aged gold on top, cyan to navy around a white core in the middle, violet below; sparse sparks and a glint off the head, a few motes left behind. Ribbons use the swoosh sheet once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 0.65,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...tier1.emitters,
        ...tier2.emitters,
        ...tier3.emitters,
        STREAKS("Sparks", 8, [16, 28], { offset: [3.5, 0.2, -1.8], direction: "Right", spread: [35, 35], drag: 7, lifetime: [0.15, 0.3], color: [[0, "accent"], [0.4, "#fff2c4"], [1, AF_GOLD]] }),
        GLINTS("Glint", 1, 1.4, { offset: [3.6, 0.2, -1.6], speed: [0, 0], lifetime: [0.16, 0.22] }),
        { name: "Motes", generated: "dot", burst: 10, rate: 0, offset: [2.4, 0.1, -3.4], lifetime: [0.3, 0.55], speed: [2, 5], spread: [180, 180], size: [[0, 0.15], [0.5, 0.11], [1, 0]], color: [[0, "#fff2c4"], [0.5, "#b48cff"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 4 },
      ],
      lights: [{ name: "Pop", color: "primary", brightness: 0, range: 10, offset: [0, 0, -3.5] }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        ...tier1.timeline,
        ...tier2.timeline,
        ...tier3.timeline,
        { t: 0.08, type: "burst", target: "Sparks" },
        { t: 0.09, type: "burst", target: "Glint" },
        { t: 0.1, type: "burst", target: "Motes" },
        { t: 0.03, type: "flash", target: "Pop", brightness: 1.6, duration: 0.2, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "rift-slash": (() => {
    // AF-SLS-012: Slash012_Charge comes before t = 0; Slice = 0, RiftSnap = 0.06 s (the cut tears open), ZipShut =
    // 0.6 s (it zips closed from the top end over 0.22 s, gone at 0.82 s). The rift is two lens halves, each a beam from
    // a pointed end to the wide middle: an unlit black core nearer the camera over an additive cyan-violet rim.
    const snap = 0.06;
    const shut = 0.6;
    const a: Vec3 = [3.6, 3.8, -2.9];
    const b: Vec3 = [-3.4, -3, -2.9];
    const m: Vec3 = [0.1, 0.4, -2.9];
    const at = (p: Vec3, dz: number): Vec3 => [p[0], p[1], p[2] + dz];
    const cut = SLASH_ARC("Cut", { from: a, to: b, curve: [-0.8, 0.8], width: [0.3, 1.6], core: [0.04, 0.35], fade: 0.8 });
    const half = (name: string, from: Vec3, to: Vec3, dz: number, dark: boolean): EmitterSpec => ({ name, type: "beam", from: at(from, dz), to: at(to, dz), curve: [0, 0], width: [0, 0], segments: 2, transparency: dark ? [[0, 0.1], [1, 0]] : [[0, 0.5], [1, 0.05]], color: dark ? "#050508" : [[0, "#8b2ef5"], [1, "primary"]], lightEmission: dark ? 0 : 1, ...(dark ? { lightInfluence: 0 } : {}), faceCamera: true, enabled: false });
    // Each half opens at its middle end (Width1), holds, then shuts: the top half first, so the rift zips closed.
    const lens = (name: string, wide: number, closeAt: number, closeFor: number): TimelineEvent[] => [
      { t: snap, type: "enable", target: name },
      { t: snap, type: "tween", target: name, prop: "Width1", to: wide, duration: 0.06, easing: "Back", direction: "Out" },
      { t: closeAt, type: "tween", target: name, prop: "Width1", to: 0, duration: closeFor, easing: "Quad", direction: "In" },
      { t: Math.round((closeAt + closeFor + 0.01) * 1000) / 1000, type: "disable", target: name },
    ];
    return {
      family: "combat",
      description: "Distorted spatial arc (AF-SLS-012, 0.82 s): a diagonal cut from high right to low left in front of the root (-Z) tears open 0.06 s later into a rift, a black void with a cyan-violet rim that holds for 0.42 s while violet lightning crackles along it and glass shards spill out, then zips shut from the top over 0.22 s. Low tier keeps the rift and the spark crackle, skips the lightning beam and cuts the shards from 14 to 6. Uses the swoosh and bolt sheets once recorded.",
      palette: { primary: "#00f0ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 1,
      scalability: { low: 0.43, medium: 0.75, high: 1 },
      emitters: [
        ...cut.emitters,
        half("RimA", a, m, -0.05, false),
        half("RimB", b, m, -0.05, false),
        half("RiftA", a, m, 0.2, true),
        half("RiftB", b, m, 0.2, true),
        { name: "Bolt", type: "beam", generated: "bolt", from: at(a, 0.3), to: at(b, 0.3), curve: [0.4, -0.4], width: [0.4, 0.4], segments: 16, transparency: [[0, 0.5], [0.5, 0], [1, 0.5]], color: [[0, "#8b2ef5"], [0.5, "#d9b8ff"], [1, "#8b2ef5"]], lightEmission: 1, faceCamera: true, enabled: false },
        { name: "Crackle", generated: "dot", burst: 10, rate: 0, offset: m, lifetime: [0.12, 0.3], speed: [10, 22], spread: [180, 180], drag: 5, size: [[0, 0.25], [1, 0]], squash: [[0, -1.6], [1, -0.5]], orientation: "VelocityParallel", color: [[0, "accent"], [0.4, "#d9b8ff"], [1, "#8b2ef5"]], texture: "spark", lightEmission: 1 },
        { name: "Shards", generated: "shard", burst: 14, rate: 0, offset: m, lifetime: [0.5, 0.8], speed: [6, 14], spread: [180, 180], drag: 2, acceleration: [0, -8, 0], size: [[0, 1.2], [0.6, 0.9], [1, 0]], rotation: [0, 360], rotSpeed: [-360, 360], color: [[0, WHITE], [0.4, "#d8f3ff"], [1, "#6a8fb0"]], texture: "spark", lightEmission: 0.35, lightInfluence: 0.6 },
        { ...FLASH("Flash", [[0, "accent"], [0.5, "#d9b8ff"], [1, "#8b2ef5"]], 3.2, 0.12), offset: m },
      ],
      lights: [{ name: "Void", color: "#8b2ef5", brightness: 0, range: 16, offset: m }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: snap, type: "sound", cue: "magic-impact", volume: 0.6 },
        { t: shut, type: "sound", cue: "whoosh", volume: 0.5 },
        ...cut.timeline,
        ...lens("RimA", 1.7, shut, 0.12),
        ...lens("RiftA", 1.1, shut, 0.12),
        ...lens("RimB", 1.7, shut + 0.06, 0.16),
        ...lens("RiftB", 1.1, shut + 0.06, 0.16),
        { t: snap, type: "enable", target: "Bolt", minQuality: "medium" },
        { t: snap, type: "jitter", target: "Bolt", amount: 0.6, duration: 0.6, frequency: 25, minQuality: "medium" },
        { t: shut, type: "tween", target: "Bolt", prop: "Width0", to: 0, duration: 0.12, easing: "Quad", direction: "In" },
        { t: shut, type: "tween", target: "Bolt", prop: "Width1", to: 0, duration: 0.2, easing: "Quad", direction: "In" },
        { t: 0.82, type: "disable", target: "Bolt" },
        { t: snap, type: "burst", target: "Flash" },
        { t: snap, type: "burst", target: "Shards" },
        { t: snap, type: "burst", target: "Crackle" },
        { t: 0.3, type: "burst", target: "Crackle", count: 6 },
        { t: 0.45, type: "burst", target: "Crackle", count: 5, minQuality: "medium" },
        ...(["RimA", "RimB"] as const).flatMap((target) => [
          { t: 0.3, type: "tween" as const, target, prop: "Width1", to: 1.95, duration: 0.08, easing: "Sine" as const, direction: "Out" as const },
          { t: 0.4, type: "tween" as const, target, prop: "Width1", to: 1.7, duration: 0.1, easing: "Sine" as const, direction: "In" as const },
        ]),
        { t: shut, type: "burst", target: "Crackle", count: 6 },
        { t: snap, type: "flash", target: "Void", brightness: 2.5, duration: 0.75, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  // Family C (elemental), AF-SLS-013 to 020.
  "flame-slash": (() => {
    // AF-SLS-013: Sls013_Ignite = 0, Cleave = 0.04 s, Scorch = 0.12 s where the cut meets the ground. The scorch
    // cools from 0.12 s to 2.1 s; the embers drift to about 1 s.
    const hit = 0.12;
    const at: Vec3 = [-3.3, -2.92, -3.3];
    const arc = SLASH_ARC("Arc", { from: [3.6, 3.9, -2.6], to: [-3.3, -2.6, -3.3], curve: [-2.6, 2.6], t0: 0.04, width: [0.6, 2.8], core: [0.05, 0.5], coreColor: "#fff4d2", hold: 0.02, fade: 0.8, color: [[0, "#1a0e10"], [0.22, "#d01c3e"], [0.6, "#ff8a1f"], [1, "#fff4d2"]] });
    const tongues = (name: string, offset: Vec3, k: number): EmitterSpec => ({ name, generated: "flame", burst: 5, rate: 0, offset, direction: "Top", lifetime: [0.3, 0.55], speed: [2, 6], spread: [70, 70], drag: 2, acceleration: [0, 10, 0], size: [[0, 0.4 * k], [0.3, 1.6 * k], [0.7, 0.9 * k], [1, 0]], rotation: [0, 360], rotSpeed: [-90, 90], color: [[0, "#fff4d2"], [0.3, "#ff8a1f"], [0.7, "#d01c3e"], [1, "#1a0e10"]], texture: "fire", lightEmission: 1 });
    return {
      family: "combat",
      description: "Fire slash (AF-SLS-013, 0.34 s arc, 2.1 s in all): a descending diagonal arc of flame from high right to the ground front-left, white-hot to orange to crimson with a charred tail; flame tongues curl up off the cut, gold embers drift and slow, soot rolls up, and where the cut meets the floor glowing scorch cracks cool through crimson to black over 2 s, with a warm light (range 20). Uses the swoosh, flame and bolt sheets once recorded.",
      palette: { primary: "#ff8a1f", secondary: "#d01c3e", accent: "#fff4d2" },
      loop: false,
      duration: 2.15,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...arc.emitters,
        tongues("TonguesA", [0.4, 2.2, -2.8], 0.7),
        tongues("TonguesM", [-1.6, 0.6, -3], 1.3),
        tongues("TonguesB", [-3, -1, -3.1], 1),
        { name: "Embers", generated: "dot", burst: 22, rate: 0, offset: [-1.8, 0.65, -3], lifetime: [0.5, 0.9], speed: [6, 16], spread: [180, 180], drag: 3, acceleration: [0, 4, 0], size: [[0, 0.22], [0.6, 0.16], [1, 0]], color: [[0, "#fff4d2"], [0.3, "#ffc35a"], [1, AF_GOLD]], texture: "spark", lightEmission: 1 },
        { name: "Soot", generated: "smoke-puff", burst: 6, rate: 0, offset: [-1.6, 0.6, -2.6], lifetime: [0.6, 1], speed: [1, 3], spread: [180, 180], drag: 2, acceleration: [0, 3, 0], size: [[0, 1], [0.4, 2.6], [1, 3.4]], transparency: [[0, 1], [0.15, 0.45], [1, 1]], rotation: [0, 360], rotSpeed: [-30, 30], color: [[0, "#3a1a14"], [1, "#1a0e10"]], texture: "smoke", lightEmission: 0, lightInfluence: 0.5, zOffset: -1 },
        { name: "Scorch", generated: "bolt", burst: 3, rate: 0, offset: at, direction: "Top", lifetime: [2, 2], speed: [0.01, 0.01], size: 5, rotation: [0, 180], orientation: "VelocityPerpendicular", transparency: [[0, 1], [0.02, 0.05], [0.6, 0.25], [1, 1]], color: [[0, "#fff4d2"], [0.06, "#ff8a1f"], [0.3, "#961408"], [0.6, "#2a0e08"], [1, "#120808"]], texture: "spark", lightEmission: 1, zOffset: 0.1 },
        { ...FLASH("Flash", [[0, "#fff4d2"], [0.5, "#ff8a1f"], [1, "#d01c3e"]], 4, 0.14), offset: [at[0], at[1] + 0.6, at[2]] },
      ],
      lights: [{ name: "Heat", color: "#ff9e3d", brightness: 0, range: 20, offset: [-1.6, 0.5, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "magic-cast", volume: 0.4 },
        { t: 0.04, type: "sound", cue: "sword-slash" },
        { t: hit, type: "sound", cue: "magic-impact", volume: 0.5 },
        ...arc.timeline,
        { t: 0.06, type: "burst", target: "TonguesA" },
        { t: 0.08, type: "burst", target: "TonguesM" },
        { t: 0.1, type: "burst", target: "TonguesB" },
        { t: 0.08, type: "burst", target: "Embers" },
        { t: 0.16, type: "burst", target: "Soot" },
        { t: hit, type: "burst", target: "Scorch" },
        { t: hit, type: "burst", target: "Flash" },
        { t: 0.04, type: "flash", target: "Heat", brightness: 3, duration: 0.6, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "frost-slash": (() => {
    // AF-SLS-014: Sls014_Draw = 0, FreezeCut = 0.06 s (the cut crystallises in 0.06 s and holds), Shatter = 0.26 s.
    // The frost sigil stays on the floor to about 2.3 s.
    const freeze = 0.06;
    const shatter = 0.26;
    const mid: Vec3 = [0, -0.9, -4.6];
    const arc = SLASH_ARC("Arc", { from: [4.2, -0.9, -1.2], to: [-4.2, -0.9, -1.2], bend: "forward", curve: [5, -5], width: [0.4, 2], core: [0.04, 0.4], fade: 0.7, color: [[0, "secondary"], [0.5, "#6ae8ff"], [1, "accent"]] });
    return {
      family: "combat",
      description: "Ice slash (AF-SLS-014, 0.26 s cut, 2.3 s in all): a 160-degree horizontal cut right to left at waist height in front of the root (-Z), white to ice cyan to navy; 0.06 s in, the cut crystallises into a band of ice that holds, then shatters at 0.26 s into sapphire splinters that fall hard, hex frost flakes drift down and a frost sigil glazes the floor to about 2.3 s, with an icy light (range 16). No smoke. Uses the swoosh and star sheets once recorded.",
      palette: { primary: "#6ae8ff", secondary: "#10254c", accent: WHITE },
      loop: false,
      duration: 2.35,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...arc.emitters,
        { name: "Ice", type: "beam", generated: "shard", from: [4.2, -0.85, -1.1], to: [-4.2, -0.85, -1.1], bend: "forward", curve: [5, -5], width: [0, 0], segments: 24, transparency: [[0, 1], [0.12, 0.3], [0.88, 0.1], [1, 0.4]], color: [[0, "secondary"], [0.3, "#2f7fc0"], [0.6, "#6ae8ff"], [0.9, "#d8f8ff"], [1, WHITE]], lightEmission: 0.6, lightInfluence: 0.4, faceCamera: true, enabled: false },
        ...([["SplintersR", [3.2, -0.9, -3.8]], ["SplintersM", mid], ["SplintersL", [-3.2, -0.9, -3.8]]] as [string, Vec3][]).map(([name, offset]): EmitterSpec => ({ name, generated: "shard", burst: 5, rate: 0, offset, direction: "Top", lifetime: [0.5, 0.75], speed: [8, 16], spread: [70, 70], acceleration: [0, -50, 0], size: [[0, 0.8], [0.6, 0.6], [1, 0.15]], rotation: [0, 360], rotSpeed: [-360, 360], color: [[0, "accent"], [0.3, "#6ae8ff"], [1, "secondary"]], texture: "spark", lightEmission: 0.6, lightInfluence: 0.4 })),
        { name: "Flakes", generated: "star", burst: 14, rate: 0, offset: mid, lifetime: [0.9, 1.5], speed: [2, 6], spread: [180, 180], drag: 2, acceleration: [0, -2, 0], size: [[0, 0], [0.15, 0.4], [1, 0]], rotation: [0, 360], rotSpeed: [-90, 90], color: [[0, "accent"], [1, "#6ae8ff"]], texture: "spark", lightEmission: 0.8 },
        { name: "Frost", generated: "ring", burst: 1, rate: 0, offset: [0, -2.92, -4.6], direction: "Top", lifetime: [2.2, 2.2], speed: [0.01, 0.01], rotation: [0, 360], orientation: "VelocityPerpendicular", size: [[0, 2], [0.05, 7], [1, 7.5]], transparency: [[0, 1], [0.03, 0.5], [0.7, 0.7], [1, 1]], color: [[0, "accent"], [0.2, "#6ae8ff"], [1, "secondary"]], texture: "spark", lightEmission: 0.7, zOffset: 0.1 },
        { ...FLASH("Flash", [[0, "accent"], [1, "#6ae8ff"]], 4, 0.12), offset: mid },
      ],
      lights: [{ name: "Chill", color: "#6ae8ff", brightness: 0, range: 16, offset: [0, -0.5, -3.5] }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: shatter, type: "sound", cue: "ice-shatter" },
        ...arc.timeline,
        { t: freeze, type: "enable", target: "Ice" },
        { t: freeze, type: "tween", target: "Ice", prop: "Width0", to: 0.4, duration: 0.06, easing: "Back", direction: "Out" },
        { t: freeze, type: "tween", target: "Ice", prop: "Width1", to: 1.5, duration: 0.06, easing: "Back", direction: "Out" },
        { t: freeze, type: "burst", target: "Frost" },
        { t: shatter, type: "tween", target: "Ice", prop: "Width0", to: 0, duration: 0.03, easing: "Quad", direction: "In" },
        { t: shatter, type: "tween", target: "Ice", prop: "Width1", to: 0, duration: 0.03, easing: "Quad", direction: "In" },
        { t: shatter + 0.04, type: "disable", target: "Ice" },
        { t: shatter, type: "burst", target: "SplintersR" },
        { t: shatter, type: "burst", target: "SplintersM" },
        { t: shatter, type: "burst", target: "SplintersL" },
        { t: shatter, type: "burst", target: "Flash" },
        { t: shatter + 0.03, type: "burst", target: "Flakes" },
        { t: freeze, type: "flash", target: "Chill", brightness: 1.5, duration: 0.2, minQuality: "medium" },
        { t: shatter, type: "flash", target: "Chill", brightness: 3, duration: 0.4, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "thunder-slash": (() => {
    // AF-SLS-015: Sls015_Static = 0, FlashCut = 0.02 s, Discharge = 0.06 s. A jagged bolt runs along an ascending
    // cut, two branches fork off it, the light strobes and two flat rings race over the floor.
    const from: Vec3 = [-3.6, -2.6, -2.8];
    const to: Vec3 = [3.3, 3.4, -2.8];
    const mid: Vec3 = [1.5, 0.4, -2.9];
    const arc = SLASH_ARC("Arc", { from, to, curve: [2.2, -2.2], t0: 0.02, width: [0.2, 1], fade: 0.6, color: [[0, "#8b2ef5"], [0.5, "primary"], [1, "accent"]] });
    const bolt = (name: string, a: Vec3, b: Vec3, width: [number, number]): EmitterSpec => ({ name, type: "beam", generated: "bolt", from: a, to: b, curve: [0.3, -0.3], width, segments: 16, transparency: [[0, 0], [1, 0.1]], color: [[0, "#8b2ef5"], [0.4, "primary"], [1, "accent"]], lightEmission: 1, faceCamera: true, enabled: false });
    const ring = (name: string, color: Gradient, to: number): EmitterSpec => ({ ...RING(name, "primary", 1, to, 0.22), offset: [0.4, -2.92, -2.8], color });
    return {
      family: "combat",
      description: "Lightning slash (AF-SLS-015, 0.18 s bolt, 0.6 s in all): an ascending diagonal cut from low left to high right in front of the root (-Z) carries a jagged white-cyan-violet bolt that crackles every 0.04 s with two branches forking off it; the light strobes (4.5 to 0 in 0.14 s, then again), two flat rings race over the floor, gold needle sparks spit out and a flash pops on the cut. Low tier skips the branches. Uses the swoosh and bolt sheets once recorded.",
      palette: { primary: "#00f0ff", secondary: "#8b2ef5", accent: WHITE },
      loop: false,
      duration: 0.6,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...arc.emitters,
        bolt("Bolt", from, to, [1.3, 1.7]),
        bolt("BranchA", [-1.2, -0.5, -2.8], [-0.7, 1.45, -2.9], [0.7, 0.1]),
        bolt("BranchB", [1.2, 1.6, -2.8], [3.2, 1.8, -2.9], [0.7, 0.1]),
        ring("RingA", [[0, "accent"], [0.3, "primary"], [1, "#2456e0"]], 7),
        ring("RingB", [[0, "#d9b8ff"], [0.4, "#8b2ef5"], [1, "#2a0f45"]], 5.5),
        STREAKS("Needles", 20, [30, 52], { offset: mid, lifetime: [0.15, 0.4], size: [[0, 0.3], [1, 0]], squash: [[0, -2.2], [1, -0.8]], color: [[0, "accent"], [0.35, "#fff2c4"], [1, AF_GOLD]] }),
        { ...FLASH("Flash", [[0, "accent"], [0.5, "primary"], [1, "#8b2ef5"]], 5, 0.1), offset: mid },
      ],
      lights: [{ name: "Strobe", color: "#a6f7ff", brightness: 0, range: 18, offset: mid }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: 0.02, type: "sound", cue: "thunder", volume: 0.6 },
        ...arc.timeline,
        { t: 0.02, type: "enable", target: "Bolt" },
        { t: 0.02, type: "jitter", target: "Bolt", amount: 0.7, duration: 0.16, frequency: 25 },
        { t: 0.12, type: "tween", target: "Bolt", prop: "Width0", to: 0, duration: 0.05, easing: "Quad", direction: "In" },
        { t: 0.12, type: "tween", target: "Bolt", prop: "Width1", to: 0, duration: 0.07, easing: "Quad", direction: "In" },
        { t: 0.2, type: "disable", target: "Bolt" },
        ...(["BranchA", "BranchB"] as const).flatMap((target, i) => [
          { t: 0.04 + i * 0.02, type: "enable" as const, target, minQuality: "medium" as const },
          { t: 0.04 + i * 0.02, type: "jitter" as const, target, amount: 0.5, duration: 0.12, frequency: 25, minQuality: "medium" as const },
          { t: 0.18, type: "disable" as const, target },
        ]),
        { t: 0.03, type: "burst", target: "Flash" },
        { t: 0.06, type: "burst", target: "RingA" },
        { t: 0.12, type: "burst", target: "RingB" },
        { t: 0.06, type: "burst", target: "Needles" },
        { t: 0.02, type: "flash", target: "Strobe", brightness: 4.5, duration: 0.14 },
        { t: 0.18, type: "flash", target: "Strobe", brightness: 2.5, duration: 0.1, minQuality: "medium" },
        { t: 0.04, type: "shake", magnitude: 0.3, duration: 0.15, frequency: 30, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "gale-shear": (() => {
    // AF-SLS-016 (the library's wind slash; wind-slash is the older preset): Sls016_Gather = 0, GaleSweep = 0.04 s,
    // Disperse = 0.3 s. A translucent backhand rising from low left to high right; three Mach rings pop along the
    // swing a beat apart. Unlit: no light.
    const ribbon = SLASH_ARC("Ribbon", { from: [-4.2, -1.9, -2.4], to: [4, 3.1, -2.4], curve: [2.6, -2.6], t0: 0.04, width: [0.5, 2.4], core: [0.03, 0.3], fade: 0.9, lightEmission: 0.5, lightInfluence: 0.5, transparency: [[0, 1], [0.35, 0.45], [0.9, 0.35], [1, 0.85]], color: [[0, AF_SILVER], [0.55, "#beffe1"], [1, "#effff7"]] });
    const gust = SLASH_ARC("Gust", { from: [-4.4, -2.4, -2.6], to: [4.4, 2.7, -2.6], curve: [3.1, -3.1], t0: 0.08, width: [0.8, 3.4], core: null, fade: 1.2, lightEmission: 0.3, lightInfluence: 0.7, transparency: [[0, 1], [0.4, 0.75], [0.9, 0.7], [1, 1]], color: [[0, "#4f5459"], [1, "#6f757c"]] });
    // Flat rings that stand across the swing (their plane faces along X), so the game camera sees them as ellipses.
    const mach = (name: string, offset: Vec3): EmitterSpec => ({ ...RING(name, "#d9f2ec", 1.2, 2.9, 0.26), offset, direction: "Right", color: [[0, "#cfe9df"], [1, "#8fb3a5"]], lightEmission: 0.4, lightInfluence: 0.6 });
    return {
      family: "combat",
      description: "Wind slash (AF-SLS-016, 0.28 s ribbon, 0.95 s in all): a translucent pale-mint and silver backhand ribbon sweeps from low left to high right in front of the root (-Z) with a fainter gust behind it; three Mach rings pop one after another along the swing (each growing 1 to 2.4 times), air needles stream off it, unlit dust swirls up from the floor and pebbles skip. No light. Distinct from the older wind-slash preset. Uses the swoosh sheet once recorded.",
      palette: { primary: "#d9f2ec", secondary: AF_SILVER, accent: WHITE },
      loop: false,
      duration: 0.95,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...ribbon.emitters,
        ...gust.emitters,
        mach("Mach1", [-0.7, -0.65, -2.6]),
        mach("Mach2", [1.85, 0.6, -2.6]),
        mach("Mach3", [3.4, 1.85, -2.6]),
        STREAKS("Needles", 14, [30, 46], { offset: [1.9, 0.6, -2.6], direction: "Right", spread: [25, 25], lifetime: [0.12, 0.26], lightEmission: 0.5, color: [[0, "accent"], [1, "#e6fff4"]] }),
        DUST_PUFF("Dust", 10, [0.6, -2.85, -2.6], { speed: [3, 6], spread: [85, 85], acceleration: [0, 0.5, 0], rotSpeed: [-140, 140], lifetime: [0.6, 0.85], color: [[0, "#8a8478"], [1, "#6e685e"]] }),
        { name: "Pebbles", generated: "shard", burst: 8, rate: 0, offset: [0, -2.7, -2.5], direction: "Top", lifetime: [0.5, 0.8], speed: [10, 18], spread: [50, 50], acceleration: [0, -40, 0], size: [[0, 0.3], [1, 0.2]], rotation: [0, 360], rotSpeed: [-360, 360], color: "#5a554c", texture: "spark", lightEmission: 0, lightInfluence: 1 },
      ],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh" },
        { t: 0.04, type: "sound", cue: "sword-slash", volume: 0.6 },
        ...ribbon.timeline,
        ...gust.timeline,
        { t: 0.06, type: "burst", target: "Mach1" },
        { t: 0.11, type: "burst", target: "Mach2" },
        { t: 0.16, type: "burst", target: "Mach3" },
        { t: 0.08, type: "burst", target: "Needles" },
        { t: 0.02, type: "burst", target: "Dust" },
        { t: 0.1, type: "burst", target: "Pebbles" },
      ],
    } satisfies PresetDef;
  })(),
  "void-slash": (() => {
    // AF-SLS-017: Sls017_ReapStart = 0, VoidCut = 0.04 s, Implode = 0.3 s. A wide 175-degree reap right to left: an
    // unlit black body (alpha-blended, so it darkens what is behind it; it fades out towards the head end, which the
    // game camera sees over the character) set nearer the camera than its violet rim, red rune rings, dark shards
    // pulled in from all round and the cut collapsing into a point.
    const implode = 0.3;
    const c: Vec3 = [0, -1.2, -8.4];
    const rim = SLASH_ARC("Rim", { from: [4.4, -1.2, -5], to: [-4.4, -1.2, -5], bend: "forward", curve: [4.6, -4.6], t0: 0.04, width: [0.8, 3], core: null, hold: 0.06, color: [[0, "#2a0f45"], [0.45, "#8b2ef5"], [0.85, "#f0d9ff"], [1, "accent"]] });
    const body = SLASH_ARC("Void", { from: [4.4, -1.1, -4.8], to: [-4.4, -1.1, -4.8], bend: "forward", curve: [4.6, -4.6], t0: 0.04, width: [0.3, 0.9], core: null, generated: null, hold: 0.06, lightEmission: 0, lightInfluence: 0, transparency: [[0, 1], [0.2, 0.15], [0.6, 0.1], [0.85, 0.55], [1, 1]], color: [[0, "#11131a"], [1, "#050508"]] });
    return {
      family: "combat",
      description: "Darkness slash (AF-SLS-017, 0.38 s cut, 0.65 s shards): a wide 175-degree reap right to left in front of the root (-Z), a black void body inside a violet-to-pale-pink rim; red rune rings flicker along it, dark obsidian shards are pulled in from all round, dark wisps drift and at 0.3 s the cut collapses into a point with a faint violet light (brightness 1.5, range 14). Uses the swoosh and ring sheets once recorded.",
      palette: { primary: "#8b2ef5", secondary: "#2a0f45", accent: "#f0d9ff" },
      loop: false,
      duration: 0.95,
      size: [9, 9, 9],
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...rim.emitters,
        ...body.emitters,
        { name: "Runes", generated: "bolt", burst: 5, rate: 0, offset: c, lifetime: [0.35, 0.55], speed: [3, 6], spread: [180, 180], drag: 3, size: [[0, 0], [0.2, 2.8], [0.7, 2.2], [1, 0]], rotation: [0, 360], rotSpeed: [-60, 60], color: [[0, WHITE], [0.25, "#ff6a7e"], [1, "#d01c3e"]], texture: "spark", lightEmission: 1 },
        { name: "Pull", generated: "shard", burst: 16, rate: 0, shape: "sphere", shapeStyle: "Surface", shapeInOut: "Inward", offset: c, lifetime: [0.5, 0.65], speed: [8, 10], size: [[0, 1.2], [1, 0.3]], rotation: [0, 360], rotSpeed: [-240, 240], transparency: [[0, 1], [0.15, 0.05], [1, 0.4]], color: [[0, "#b48cff"], [0.3, "#3a2458"], [1, "#11131a"]], texture: "spark", lightEmission: 0.35, lightInfluence: 0.4 },
        { name: "Wisps", generated: "smoke-puff", burst: 6, rate: 0, offset: [0, -1.2, -7.8], lifetime: [0.5, 0.8], speed: [1, 3], spread: [180, 180], drag: 2, acceleration: [0, 1.5, 0], size: [[0, 1], [0.4, 2.8], [1, 3.4]], transparency: [[0, 1], [0.2, 0.4], [1, 1]], rotation: [0, 360], rotSpeed: [-40, 40], color: [[0, "#2a1a3a"], [1, "#050508"]], texture: "smoke", lightEmission: 0, lightInfluence: 0.3, zOffset: -1 },
        { name: "Collapse", burst: 1, rate: 0, offset: c, lifetime: [0.2, 0.24], speed: [0, 0], size: [[0, 7], [0.7, 1.2], [1, 0]], transparency: [[0, 0.3], [0.6, 0.1], [1, 1]], rotation: [0, 360], color: [[0, "#8b2ef5"], [0.7, "#f0d9ff"], [1, WHITE]], texture: "implosion", lightEmission: 1, zOffset: 0.5 },
        { ...FLASH("Pop", [[0, WHITE], [1, "#8b2ef5"]], 2.2, 0.1), offset: c },
      ],
      lights: [{ name: "Gloom", color: "#8b2ef5", brightness: 0, range: 14, offset: c }],
      timeline: [
        { t: 0.04, type: "sound", cue: "sword-slash" },
        { t: implode, type: "sound", cue: "magic-impact", volume: 0.6 },
        // The bow swings out from shallow to full as the blade reaps (one cubic beam cannot reveal itself end to end).
        ...(["Rim", "Void"] as const).flatMap((target) => [
          { t: 0, type: "tween" as const, target, prop: "CurveSize0", to: 2.2, duration: 0 },
          { t: 0, type: "tween" as const, target, prop: "CurveSize1", to: -2.2, duration: 0 },
          { t: 0.04, type: "tween" as const, target, prop: "CurveSize0", to: 4.6, duration: 0.14, easing: "Quad" as const, direction: "Out" as const },
          { t: 0.04, type: "tween" as const, target, prop: "CurveSize1", to: -4.6, duration: 0.14, easing: "Quad" as const, direction: "Out" as const },
        ]),
        ...rim.timeline,
        ...body.timeline,
        { t: 0.2, type: "tween", target: "Void", prop: "Width1", to: 1.2, duration: 0.05, easing: "Sine", direction: "Out" },
        { t: 0.08, type: "burst", target: "Runes" },
        { t: 0.06, type: "burst", target: "Pull" },
        { t: 0.12, type: "burst", target: "Wisps" },
        { t: implode, type: "burst", target: "Collapse" },
        { t: implode + 0.2, type: "burst", target: "Pop" },
        { t: 0.04, type: "flash", target: "Gloom", brightness: 1.5, duration: 0.5, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "holy-slash": (() => {
    // AF-SLS-018: Sls018_Raise = 0, JudgmentCut = 0.04 s, Sanctify = 0.14 s where the cut meets the ground. The halo
    // (a generated orbit-ring mesh over a camera-facing ring) turns 35 degrees as it grows; motes rise to about 1.3 s.
    const hit = 0.14;
    const at: Vec3 = [-2.8, -2.92, -3.2];
    const halo: Vec3 = [0.2, 1, -3];
    const arc = SLASH_ARC("Arc", { from: [3, 4.6, -2.7], to: [-2.8, -2.6, -3.2], curve: [-2, 2], t0: 0.04, width: [0.6, 2.6], core: [0.06, 0.55], coreColor: "#fffdf5", hold: 0.04, color: [[0, "#c9b8ff"], [0.22, "#a8e8ff"], [0.5, "#fff8e0"], [0.85, "#fffdf5"], [1, WHITE]] });
    const filigree = SLASH_ARC("Filigree", { from: [3.3, 4.3, -2.6], to: [-2.5, -2.9, -3.1], curve: [-2.2, 2.2], t0: 0.06, width: [0.06, 0.3], core: null, generated: null, hold: 0.08, transparency: [[0, 1], [0.3, 0.05], [1, 0.15]], color: [[0, "#8a5a12"], [0.5, "#f0b93a"], [1, "#fff2c4"]] });
    return {
      family: "combat",
      description: "Holy slash (AF-SLS-018, 0.34 s arc, 1.3 s in all): a descending diagonal arc of pale light from high right to the ground front-left, a near-white core with prismatic cool edges and a gold filigree line beside it; a gold halo opens at the arc's middle and turns 35 degrees as it grows, a sunburst flares on the floor where the cut lands, golden diamond shards turn slowly as they float, four-point sparkles and rising motes, with a warm light (range 20). The halo is a generated orbit-ring mesh over a ring sprite; the build keeps the sprite until its OBJ is recorded.",
      palette: { primary: "#fff8e0", secondary: "#a8e8ff", accent: WHITE },
      loop: false,
      duration: 1.3,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...arc.emitters,
        ...filigree.emitters,
        { ...RING("HaloGlow", "#f0b93a", 1, 4.2, 0.5, false), offset: halo, color: [[0, WHITE], [0.3, "#ffe7a8"], [1, "#f0b93a"]] },
        { name: "Halo", type: "mesh", mesh: "orbit-ring", meshSize: [3.2, 3.2, 3.2], angles: [90, 0, 0], offset: halo, color: "#f0b93a", transparency: 1 },
        { name: "Sunburst", generated: "star", burst: 1, rate: 0, offset: at, direction: "Top", lifetime: [0.45, 0.45], speed: [0.01, 0.01], rotation: [0, 90], orientation: "VelocityPerpendicular", size: [[0, 1], [0.2, 5], [1, 6]], transparency: [[0, 0], [0.25, 0.35], [0.6, 0.8], [1, 1]], color: [[0, WHITE], [0.3, "#ffe7a8"], [0.7, "#f0b93a"], [1, "#b8862e"]], texture: "spark", lightEmission: 1, lightInfluence: 0, zOffset: 0.1 },
        STREAKS("Rays", 10, [16, 26], { offset: [at[0], at[1] + 0.1, at[2]], direction: "Top", spread: [85, 85], drag: 6, lifetime: [0.2, 0.35], size: [[0, 0.35], [1, 0]], squash: [[0, -2.4], [1, -1]], color: [[0, WHITE], [0.4, "#ffe7a8"], [1, "#f0b93a"]] }),
        { name: "Shards", generated: "shard", burst: 10, rate: 0, offset: [-2.4, -1.6, -3.1], direction: "Top", lifetime: [0.6, 1], speed: [4, 9], spread: [70, 70], drag: 2, acceleration: [0, 2, 0], size: [[0, 0], [0.15, 0.6], [1, 0]], rotation: [0, 360], rotSpeed: [-60, 60], color: [[0, WHITE], [0.4, "#fff2c4"], [1, AF_GOLD]], texture: "spark", lightEmission: 1 },
        GLINTS("Sparkles", 8, 0.9, { offset: [0.4, 2.8, -2.8], speed: [3, 8], lifetime: [0.4, 0.7] }),
        { name: "Motes", generated: "dot", burst: 16, rate: 0, offset: at, direction: "Top", lifetime: [0.8, 1.1], speed: [2, 5], spread: [40, 40], drag: 1, acceleration: [0, 3, 0], size: [[0, 0.18], [0.5, 0.14], [1, 0]], color: [[0, "#fff8e0"], [1, AF_GOLD]], texture: "spark", lightEmission: 1 },
      ],
      lights: [{ name: "Grace", color: "#ffe7b3", brightness: 0, range: 20, offset: [0, 0.5, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "magic-cast", volume: 0.5 },
        { t: 0.04, type: "sound", cue: "sword-slash" },
        { t: hit, type: "sound", cue: "heal", volume: 0.6 },
        ...arc.timeline,
        ...filigree.timeline,
        { t: 0.08, type: "burst", target: "HaloGlow" },
        { t: 0.08, type: "tween", target: "Halo", prop: "Transparency", to: 0.1, duration: 0.04 },
        { t: 0.08, type: "tween", target: "Halo", prop: "Scale", to: 1.3, duration: 0.5, easing: "Quad", direction: "Out" },
        { t: 0.08, type: "spin", target: "Halo", amount: 70, duration: 0.5 },
        { t: 0.4, type: "tween", target: "Halo", prop: "Transparency", to: 1, duration: 0.2, easing: "Quad", direction: "In" },
        { t: hit, type: "burst", target: "Sunburst" },
        { t: hit, type: "burst", target: "Rays" },
        { t: hit, type: "burst", target: "Motes" },
        { t: 0.1, type: "burst", target: "Shards" },
        { t: 0.12, type: "burst", target: "Sparkles" },
        { t: 0.04, type: "flash", target: "Grace", brightness: 3, duration: 0.6, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "venom-lash": (() => {
    // AF-SLS-019: Sls019_Whip = 0, Splash = 0.1 s, Corrode = 0.16 s. Two liquid tendrils whip from low right to high
    // left, bowed opposite ways so they cross at their ends, then swap sides and back as they whip (intertwining); venom droplets fly in arcs and fall, a puddle
    // spreads on the floor and bubbles and vapour rise from it to about 2.4 s.
    const splash = 0.1;
    const corrode = 0.16;
    const pool: Vec3 = [-0.4, -2.92, -3.4];
    const a = SLASH_ARC("TendrilA", { from: [3.7, -2.3, -2.7], to: [-3.6, 3.7, -2.7], curve: [2.6, -2.6], width: [0.4, 1.8], core: [0.03, 0.3], coreColor: "#c8ffb8", hold: 0.06, color: [[0, "#2b5c3f"], [0.5, "#32ff6a"], [1, "#c8ffb8"]] });
    const b = SLASH_ARC("TendrilB", { from: [3.5, -2.5, -2.6], to: [-3.8, 3.5, -2.6], curve: [-2.6, 2.6], t0: 0.03, width: [0.3, 1.4], core: null, hold: 0.06, color: [[0, "#2a0f45"], [0.55, "#7b2cbf"], [1, "#d6a8ff"]] });
    return {
      family: "combat",
      description: "Poison lash (AF-SLS-019, 0.36 s arc, 2.4 s in all): two liquid tendrils, venom green and violet, whip from low right to high left in front of the root (-Z) and intertwine; venom droplets fly in arcs and fall, a glowing puddle spreads on the floor, bubbles rise and pop from it and green vapour drifts up, with a green light (range 14). Low tier halves the droplets and caps the bubbles at 5. Uses the swoosh, droplet, ink and ring sheets once recorded.",
      palette: { primary: "#32ff6a", secondary: "#2b5c3f", accent: "#c8ffb8" },
      loop: false,
      duration: 2.45,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...a.emitters,
        ...b.emitters,
        { name: "Droplets", generated: "droplet", burst: 18, rate: 0, offset: [0, 0.7, -2.9], direction: "Top", lifetime: [0.45, 0.7], speed: [14, 22], spread: [40, 40], acceleration: [0, -48, 0], size: [[0, 0.5], [1, 0.3]], orientation: "VelocityParallel", color: [[0, "#c8ffb8"], [0.3, "#32ff6a"], [1, "#2b5c3f"]], texture: "spark", lightEmission: 0.7, lightInfluence: 0.3 },
        { name: "Puddle", generated: "ink", burst: 2, rate: 0, offset: pool, direction: "Top", lifetime: [2.2, 2.2], speed: [0.01, 0.01], rotation: [0, 360], orientation: "VelocityPerpendicular", size: [[0, 0.5], [0.08, 4.5], [1, 5.2]], transparency: [[0, 0.2], [0.6, 0.35], [1, 1]], color: [[0, "#32ff6a"], [0.2, "#2b5c3f"], [1, "#12261a"]], texture: "spark", lightEmission: 0.4, lightInfluence: 0.6, zOffset: 0.1 },
        { name: "Bubbles", generated: "ring", burst: 10, rate: 0, offset: [pool[0], pool[1] + 0.2, pool[2]], direction: "Top", lifetime: [0.6, 1.2], speed: [1, 3], spread: [30, 30], acceleration: [0, 2, 0], size: [[0, 0.1], [0.6, 0.45], [0.9, 0.55], [1, 0]], color: [[0, "#7dff9a"], [1, "#c8ffb8"]], texture: "spark", lightEmission: 0.6 },
        { name: "Vapor", generated: "smoke-puff", burst: 6, rate: 0, offset: [pool[0], pool[1] + 0.5, pool[2]], direction: "Top", lifetime: [0.7, 1.1], speed: [1, 3], spread: [40, 40], drag: 1, acceleration: [0, 3, 0], size: [[0, 1], [0.4, 2.4], [1, 3.2]], transparency: [[0, 1], [0.2, 0.45], [1, 1]], rotation: [0, 360], rotSpeed: [-30, 30], color: [[0, "#5dff8a"], [1, "#2b5c3f"]], texture: "smoke", lightEmission: 0.5, lightInfluence: 0.5, zOffset: -0.5 },
        { ...FLASH("Flash", [[0, "#c8ffb8"], [0.5, "#32ff6a"], [1, "#2b5c3f"]], 3, 0.12), offset: [0, 0.7, -2.9] },
      ],
      lights: [{ name: "Venom", color: "#34eb7a", brightness: 0, range: 14, offset: [0, 0, -3] }],
      timeline: [
        { t: 0, type: "sound", cue: "whoosh" },
        { t: splash, type: "sound", cue: "splash", volume: 0.6 },
        ...a.timeline,
        ...b.timeline,
        { t: splash, type: "burst", target: "Droplets" },
        { t: splash, type: "burst", target: "Flash" },
        { t: corrode, type: "burst", target: "Puddle" },
        { t: corrode + 0.1, type: "burst", target: "Bubbles", count: 4 },
        { t: 0.7, type: "burst", target: "Bubbles", count: 4 },
        { t: 1.1, type: "burst", target: "Bubbles", count: 2 },
        { t: corrode + 0.06, type: "burst", target: "Vapor" },
        { t: 0.45, type: "burst", target: "Vapor", count: 4, minQuality: "medium" },
        // The two tendrils writhe a half beat apart: each bow flips to the other side and back over 0.2 s.
        ...([["TendrilA", 2.6, 0], ["TendrilACore", 2.6, 0], ["TendrilB", -2.6, 0.05]] as const).flatMap(([target, c0, d]) =>
          [0, 1].flatMap((k) => (["CurveSize0", "CurveSize1"] as const).map((prop) => ({ t: Math.round((d + k * 0.1) * 1000) / 1000, type: "tween" as const, target, prop, to: (prop === "CurveSize0" ? 1 : -1) * (k === 0 ? -c0 * 0.6 : c0), duration: 0.1, easing: "Sine" as const, direction: "InOut" as const }))),
        ),
        { t: splash, type: "flash", target: "Venom", brightness: 2.2, duration: 0.6, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "cosmic-slash": (() => {
    // AF-SLS-020: Sls020_Sweep = 0, AstrolabePop = 0.2 s at the arc's apex, Drift = 0.45 s. A grand 210-degree sweep
    // left to right; at its apex a three-ring astrolabe (generated orbit-ring meshes, gimballed at different tilts)
    // pops open from 0.2 to full size with Back easing, spins and shrinks away; the low tier draws two rings.
    const pop = 0.2;
    const apex: Vec3 = [0, 0.75, -4.7];
    const arc = SLASH_ARC("Nebula", { from: [-4.4, 0.6, 1], to: [4.4, 0.9, 1], bend: "forward", curve: [7.6, -7.6], width: [0.8, 4.2], core: [0.06, 0.6], hold: 0.06, color: [[0, "#4a2edb"], [0.35, "#c44dff"], [0.7, "primary"], [1, WHITE]] });
    const astro = (name: string, size: number, angles: Vec3, color: string, spin: number, low: boolean): { emitter: EmitterSpec; timeline: TimelineEvent[] } => {
      const q = low ? {} : { minQuality: "medium" as const };
      return {
        emitter: { name, type: "mesh", mesh: "orbit-ring", meshSize: [size, size, size], angles, offset: apex, color, transparency: 1 },
        timeline: [
          { t: 0, type: "tween", target: name, prop: "Scale", to: 0.2, duration: 0 },
          { t: pop, type: "tween", target: name, prop: "Transparency", to: 0.05, duration: 0.03, ...q },
          { t: pop, type: "tween", target: name, prop: "Scale", to: 1, duration: 0.2, easing: "Back", direction: "Out" },
          { t: pop, type: "spin", target: name, amount: spin, duration: 0.65 },
          { t: 0.45, type: "tween", target: name, prop: "Scale", to: 0.5, duration: 0.35, easing: "Quad", direction: "In" },
          { t: 0.6, type: "tween", target: name, prop: "Transparency", to: 1, duration: 0.25, easing: "Quad", direction: "In" },
        ],
      };
    };
    const rings = [astro("Astro1", 5.4, [90, 0, 0], AF_GOLD, 120, true), astro("Astro2", 4.5, [90, 60, 0], AF_SILVER, -160, true), astro("Astro3", 3.6, [30, 0, 0], AF_GOLD, 200, false)];
    return {
      family: "combat",
      description: "Cosmic slash (AF-SLS-020, 0.42 s arc, 1.5 s in all): a grand 210-degree sweep left to right around the front of the root (-Z), a nebula ribbon of indigo, magenta and cyan to a white head; at the arc's apex a three-ring gold and silver astrolabe pops open at 0.2 s, spins and shrinks away while a ring of light opens behind it, four-point stars twinkle, crystal shards fly and stardust drifts to 1.5 s, with a cool light (range 18). Low tier draws two rings and half the stars. The astrolabe rings are generated orbit-ring meshes, kept out of the build until their OBJ is recorded.",
      palette: { primary: "#00f0ff", secondary: "#4a2edb", accent: WHITE },
      loop: false,
      duration: 1.5,
      scalability: { low: 0.5, medium: 0.75, high: 1 },
      emitters: [
        ...arc.emitters,
        ...rings.map((r) => r.emitter),
        { ...RING("AstroGlow", AF_GOLD, 1.5, 7, 0.5, false), offset: apex, color: [[0, WHITE], [0.3, "#fff2c4"], [1, AF_GOLD]] },
        { name: "Stars", generated: "star", burst: 12, rate: 0, offset: apex, lifetime: [0.6, 1.1], speed: [3, 10], spread: [180, 180], drag: 3, size: [[0, 0], [0.2, 0.7], [0.35, 0.25], [0.5, 0.7], [0.7, 0.25], [1, 0]], rotation: [0, 360], rotSpeed: [-90, 90], color: [[0, WHITE], [1, "#cfe6ff"]], texture: "spark", lightEmission: 1 },
        { name: "Stardust", generated: "dot", burst: 24, rate: 0, offset: [0, 0.4, -4.2], lifetime: [0.8, 1.2], speed: [1, 4], spread: [180, 180], drag: 1.5, acceleration: [0, 0.5, 0], size: [[0, 0.14], [0.5, 0.1], [1, 0]], color: [[0, WHITE], [0.4, "primary"], [1, "#c44dff"]], texture: "spark", lightEmission: 1 },
        { name: "Shards", generated: "shard", burst: 8, rate: 0, offset: apex, lifetime: [0.4, 0.7], speed: [8, 16], spread: [180, 180], drag: 2, size: [[0, 1], [0.6, 0.7], [1, 0]], rotation: [0, 360], rotSpeed: [-300, 300], color: [[0, WHITE], [0.4, "primary"], [1, "#4a2edb"]], texture: "spark", lightEmission: 1 },
        { name: "Haze", generated: "smoke-puff", burst: 4, rate: 0, offset: apex, lifetime: [0.6, 1], speed: [1, 3], spread: [180, 180], drag: 2, size: [[0, 1.5], [0.4, 3.5], [1, 4.5]], transparency: [[0, 1], [0.2, 0.6], [1, 1]], rotation: [0, 360], rotSpeed: [-30, 30], color: [[0, "#c44dff"], [1, "#1a1048"]], texture: "smoke", lightEmission: 0.6, zOffset: -1 },
      ],
      lights: [{ name: "Starlight", color: "#94b8ff", brightness: 0, range: 18, offset: apex }],
      timeline: [
        { t: 0, type: "sound", cue: "sword-slash" },
        { t: pop, type: "sound", cue: "magic-cast", volume: 0.6 },
        ...arc.timeline,
        ...rings.flatMap((r) => r.timeline),
        { t: pop, type: "burst", target: "AstroGlow" },
        { t: pop, type: "burst", target: "Stars" },
        { t: pop, type: "burst", target: "Shards" },
        { t: 0.12, type: "burst", target: "Haze" },
        { t: 0.45, type: "burst", target: "Stardust" },
        { t: pop, type: "flash", target: "Starlight", brightness: 2.5, duration: 0.6, minQuality: "medium" },
      ],
    } satisfies PresetDef;
  })(),
  "slime-splat": {
    family: "environment",
    description: "Slime splat (about 1 s): green goo blobs fly up and fall back, a flat splatter spreads on the floor, small droplets spray and a low ring ripples out. Play it where something lands in or hits slime; recolour with palette for paint or mud.",
    palette: { primary: "#7dff4d", secondary: "#2f9e2a", accent: "#e6ffd0" },
    loop: false,
    duration: 1.1,
    emitters: [
      { name: "Blobs", generated: "droplet", burst: 12, rate: 0, direction: "Top", lifetime: [0.6, 0.9], speed: [8, 14], spread: [60, 60], size: [[0, 0.7], [1, 0.4]], color: [[0, "accent"], [0.3, "primary"], [1, "secondary"]], texture: "glow", lightEmission: 0.3, lightInfluence: 0.8, acceleration: [0, -45, 0] },
      { name: "Splat", generated: "ink", burst: 3, rate: 0, direction: "Top", lifetime: [0.8, 1], speed: [0.01, 0.01], size: [[0, 0.5], [0.15, 3], [1, 3.2]], transparency: [[0, 0], [0.7, 0.2], [1, 1]], rotation: [0, 360], orientation: "VelocityPerpendicular", color: "primary", texture: "glow", lightEmission: 0.2, lightInfluence: 0.8, zOffset: -0.2 },
      { name: "Droplets", generated: "droplet", burst: 16, rate: 0, direction: "Top", lifetime: [0.3, 0.5], speed: [6, 12], spread: [80, 80], size: [[0, 0.2], [1, 0.1]], color: "primary", texture: "glow", lightEmission: 0.3, lightInfluence: 0.8, acceleration: [0, -40, 0] },
      { ...RING("Ripple", "secondary", 1, 6, 0.5), lightEmission: 0.3, lightInfluence: 0.8 },
    ],
    timeline: [{ t: 0, type: "sound", cue: "splash" }, ...burstAll(["Splat", "Ripple", "Droplets"]), { t: 0.03, type: "burst", target: "Blobs" }],
  },
  "pickup-sparkle": {
    family: "reward",
    description: "Item pickup (about 0.8 s): a big star glint, a small flash and camera-facing ring, sparkles rising and a light pop. A light, frequent effect for collecting items, orbs or gems.",
    palette: { primary: "#7ae0ff", secondary: "#3b8bff", accent: WHITE },
    loop: false,
    duration: 0.8,
    emitters: [
      GLINTS("Glint", 1, 2.2, { speed: [0, 0], lifetime: [0.25, 0.3], rotSpeed: [-120, 120] }),
      FLASH("Flash", [[0, "accent"], [1, "primary"]], 1.8, 0.08),
      RING("Ring", "primary", 0.3, 3, 0.25, false),
      { name: "Rise", generated: "dot", burst: 10, rate: 0, direction: "Top", lifetime: [0.4, 0.7], speed: [3, 7], spread: [50, 50], size: [[0, 0.2], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1, drag: 2 },
    ],
    lights: [{ name: "Pop", color: "primary", brightness: 0, range: 8 }],
    timeline: [{ t: 0, type: "sound", cue: "coin", volume: 0.6 }, ...burstAll(["Flash", "Ring", "Glint"]), { t: 0.04, type: "burst", target: "Rise" }, { t: 0, type: "flash", target: "Pop", brightness: 1.5, duration: 0.2 }],
  },
  "smoke-trail": {
    family: "movement",
    description: "Looping smoke trail: puffs that swell and drift behind a moving part, small embers, a hot glow at the source and a faint ribbon. Attach it to a rocket, vehicle exhaust or burning projectile.",
    palette: { primary: "#6a625c", secondary: "#3a3430", accent: "#ffb23a" },
    loop: true,
    duration: 0,
    emitters: [
      { name: "Puffs", generated: "smoke-puff", rate: 20, lifetime: [1, 1.5], speed: [0.5, 1.5], spread: [180, 180], size: [[0, 0.6], [1, 2.8]], transparency: [[0, 0.4], [1, 1]], color: [[0, "primary"], [1, "secondary"]], texture: "smoke", lightInfluence: 1, rotation: [0, 360], rotSpeed: [-40, 40], acceleration: [0, 1, 0], drag: 1, windAffectsDrag: true },
      { name: "Embers", rate: 8, lifetime: [0.3, 0.5], speed: [1, 3], spread: [180, 180], size: [[0, 0.15], [1, 0]], color: "accent", texture: "ember", lightEmission: 1 },
      { name: "Glow", rate: 6, lifetime: [0.15, 0.25], speed: [0, 0], size: [[0, 1.2], [1, 1.6]], transparency: [[0, 0.4], [1, 1]], color: "accent", texture: "glow", lightEmission: 1, lightInfluence: 0, lockedToPart: true },
      { name: "Ribbon", type: "trail", from: [0, 0.4, 0], to: [0, -0.4, 0], trailLifetime: 0.4, minLength: 0.05, widthScale: [[0, 1], [1, 0.3]], transparency: [[0, 0.6], [1, 1]], color: "primary", lightEmission: 0, enabled: true },
    ],
  },
  bubbles: {
    family: "environment",
    description: "Looping bubbles rising through a 10-stud area: hollow bubbles that wobble and grow as they rise, tiny fizz and an occasional glint. For water, potions and underwater scenes.",
    palette: { primary: "#c8f0ff", secondary: "#7cc8ff", accent: WHITE },
    loop: true,
    duration: 0,
    size: [10, 1, 10],
    emitters: [
      { name: "Bubbles", generated: "ring", rate: 8, shape: "box", direction: "Top", lifetime: [2, 3], speed: [2, 4], spread: [8, 8], size: [[0, 0], [0.15, 0.4], [0.9, 0.55], [1, 0.7]], transparency: [[0, 0.3], [0.9, 0.3], [1, 1]], squash: [[0, 0], [0.3, 0.2], [0.6, -0.2], [1, 0]], color: [[0, "primary"], [1, "secondary"]], texture: "glow", lightEmission: 0.4, lightInfluence: 0.6 },
      { name: "Fizz", rate: 14, shape: "box", direction: "Top", lifetime: [1, 1.6], speed: [3, 5], spread: [10, 10], size: [[0, 0.08], [1, 0.12]], transparency: [[0, 0.4], [1, 1]], color: "accent", texture: "glow", lightEmission: 0.4, lightInfluence: 0.6 },
      { name: "Glints", generated: "star", rate: 1.5, shape: "box", direction: "Top", lifetime: [0.4, 0.6], speed: [2, 3], size: [[0, 0], [0.5, 0.35], [1, 0]], rotation: [0, 360], color: "accent", texture: "spark", lightEmission: 1 },
    ],
  },
  sparkle: {
    family: "reward",
    description: "Looping sparkle around an item: star twinkles popping in and out, a soft glow and drifting motes. The simplest way to say 'this is special' on a pickup, shop item or quest object.",
    palette: { primary: "#ffe14a", secondary: "#ffb31a", accent: WHITE },
    loop: true,
    duration: 0,
    size: [3, 3, 3],
    emitters: [
      GLINTS("Twinkle", 0, 0.6, { rate: 4, shape: "sphere", shapeStyle: "Volume", speed: [0, 0.5], lifetime: [0.4, 0.7], drag: 0 }),
      { name: "Glow", rate: 2, lifetime: [0.8, 1.2], speed: [0, 0], size: [[0, 2.4], [0.5, 3], [1, 2.4]], transparency: [[0, 1], [0.4, 0.7], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, zOffset: -1, lockedToPart: true },
      { name: "Motes", rate: 6, shape: "sphere", shapeStyle: "Volume", direction: "Top", lifetime: [1, 1.6], speed: [0.3, 0.8], size: [[0, 0], [0.3, 0.12], [1, 0]], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightEmission: 1 },
    ],
  },
  "dust-motes": {
    family: "environment",
    description: "Looping dust motes floating in a 16-stud area: tiny specks drifting slowly, a few soft out-of-focus flecks and the odd glint catching the light. For sunbeams, attics, ruins and calm interiors.",
    palette: { primary: "#fff1d0", secondary: "#e8d2a8", accent: WHITE },
    loop: true,
    duration: 0,
    size: [16, 8, 16],
    emitters: [
      { name: "Specks", rate: 10, shape: "box", lifetime: [4, 6], speed: [0.1, 0.4], spread: [180, 180], size: [[0, 0], [0.2, 0.08], [0.8, 0.08], [1, 0]], color: "primary", texture: "glow", lightEmission: 0.6, lightInfluence: 0.6, drag: 0.5, windAffectsDrag: true },
      { name: "Flecks", rate: 1.5, shape: "box", lifetime: [4, 6], speed: [0.1, 0.3], spread: [180, 180], size: [[0, 0], [0.3, 0.5], [0.7, 0.5], [1, 0]], transparency: 0.75, color: "secondary", texture: "glow", lightEmission: 0.5, lightInfluence: 0.5, drag: 0.5, windAffectsDrag: true },
      { name: "Glints", generated: "star", rate: 1, shape: "box", lifetime: [0.4, 0.6], speed: [0, 0.2], size: [[0, 0], [0.5, 0.25], [1, 0]], rotation: [0, 360], color: "accent", texture: "spark", lightEmission: 1 },
    ],
  },
  "ember-float": {
    family: "environment",
    description: "Looping embers floating up through a 12-stud area: glowing sparks rising and swaying, a few larger soft glows and dark ash flakes. For burnt ruins, forges, lava areas and campfire surroundings.",
    palette: { primary: "#ff9a3a", secondary: "#ff4a12", accent: "#ffe6a8" },
    loop: true,
    duration: 0,
    size: [12, 1, 12],
    emitters: [
      { name: "Embers", rate: 10, shape: "box", direction: "Top", lifetime: [2.5, 4], speed: [2, 4], spread: [20, 20], size: [[0, 0.15], [1, 0]], color: [[0, "accent"], [0.5, "primary"], [1, "secondary"]], texture: "ember", lightEmission: 1, acceleration: [0.5, 0.5, 0], drag: 0.5, windAffectsDrag: true },
      { name: "Glows", rate: 1.5, shape: "box", direction: "Top", lifetime: [2, 3], speed: [1.5, 3], spread: [15, 15], size: [[0, 0], [0.3, 0.6], [1, 0]], transparency: 0.5, color: "primary", texture: "glow", lightEmission: 1, lightInfluence: 0, drag: 0.5, windAffectsDrag: true },
      { name: "Ash", rate: 4, shape: "box", direction: "Top", lifetime: [3, 4], speed: [1, 2], spread: [30, 30], size: 0.12, rotation: [0, 360], rotSpeed: [-120, 120], color: "#3a3430", texture: "spark", lightInfluence: 1, drag: 0.5, windAffectsDrag: true },
    ],
  },
  "falling-leaves": {
    family: "environment",
    description: "Looping falling leaves in a 30-stud area, 15 studs up: leaves tumbling and drifting down with the wind, a few big leaves close by and small specks. For forests, parks and autumn maps; recolour with palette.",
    palette: { primary: "#e8a03a", secondary: "#c0502a", accent: "#ffd27a" },
    loop: true,
    duration: 0,
    size: [30, 1, 30],
    cullDistance: 0,
    emitters: [
      { name: "Leaves", generated: "leaf", rate: 6, shape: "box", offset: [0, 15, 0], direction: "Bottom", lifetime: [5, 7], speed: [2, 3], spread: [25, 25], size: 0.5, rotation: [0, 360], rotSpeed: [-120, 120], color: [[0, "primary"], [1, "secondary"]], texture: "spark", lightInfluence: 1, acceleration: [0.6, 0, 0.3], drag: 0.6, windAffectsDrag: true },
      { name: "Big", generated: "leaf", rate: 1, shape: "box", offset: [0, 15, 0], direction: "Bottom", lifetime: [5, 7], speed: [1.5, 2.5], spread: [30, 30], size: 0.9, rotation: [0, 360], rotSpeed: [-80, 80], color: [[0, "accent"], [1, "primary"]], texture: "spark", lightInfluence: 1, acceleration: [0.8, 0, 0.3], drag: 0.6, windAffectsDrag: true },
      { name: "Specks", rate: 4, shape: "box", offset: [0, 15, 0], direction: "Bottom", lifetime: [4, 6], speed: [2, 3], spread: [30, 30], size: 0.1, color: "secondary", texture: "spark", lightInfluence: 1, drag: 0.6, windAffectsDrag: true },
    ],
  },
};

/**
 * Variants for `mutation-aura`. Every one shares the flame sheath (`MUTATION_AURA`); rarity raises its rate, light,
 * crackle and pulse, and each variant adds its own signature layer.
 */
export const AURA_VARIANTS: Record<string, AuraVariant> = {
  // Calm silver flame: short, soft, no crackle or pulse.
  common: {
    palette: { primary: "#d7dde4", secondary: "#9aa4b1", accent: WHITE },
    rate: 12,
    light: 0.5,
    flicker: 0.1,
    flame: { speed: [3, 5], size: [[0, 0.5], [0.25, 1], [1, 0.2]] },
  },
  // Green flame breathing slowly, spores drifting off it.
  uncommon: {
    palette: { primary: "#5dff7a", secondary: "#1fae4b", accent: "#e9ffe9" },
    rate: 16,
    light: 0.8,
    pulse: 1.8,
    extra: [{ name: "Spores", rate: 4, shape: "cylinder", direction: "Top", lifetime: [1.2, 1.8], speed: [1, 2], spread: [25, 25], drag: 0.5, size: [[0, 0], [0.3, 0.3], [1, 0]], color: "accent", texture: "ember", lightEmission: 1, lockedToPart: true }],
  },
  // Blue flame with the first electric crackle.
  rare: {
    palette: { primary: "#4da6ff", secondary: "#1f5bff", accent: "#e3f1ff" },
    rate: 20,
    light: 1,
    pulse: 1.5,
    crackle: 4,
  },
  // Purple storm: heavy crackle, a nervous light and a bigger flame.
  epic: {
    palette: { primary: "#b45cff", secondary: "#6a1fff", accent: "#f3e3ff" },
    rate: 24,
    light: 1.2,
    pulse: 1.3,
    crackle: 12,
    flicker: 0.35,
    flame: { size: [[0, 0.7], [0.25, 1.5], [1, 0.3]] },
  },
  // Golden pillar: tall flame, a bloom flare and rays shooting above the head.
  legendary: {
    palette: { primary: "#ffd84a", secondary: "#ff8a1a", accent: WHITE },
    rate: 30,
    light: 1.6,
    pulse: 1.1,
    crackle: 6,
    flame: { speed: [5, 9] },
    extra: [
      { name: "Flare", rate: 3, lifetime: [0.8, 1], speed: [0, 0], size: [[0, 2], [0.5, 3.2], [1, 2]], transparency: [[0, 1], [0.4, 0.5], [1, 1]], color: "primary", texture: "glow", lightEmission: 1, lockedToPart: true },
      { name: "Rays", rate: 6, shape: "cylinder", direction: "Top", lifetime: [0.4, 0.6], speed: [10, 16], spread: [6, 6], size: [[0, 0.3], [1, 0]], squash: [[0, -2.5], [1, -1.5]], orientation: "VelocityParallel", color: "accent", texture: "spark", lightEmission: 1, lockedToPart: true },
    ],
  },
  // Crimson flame burning to near-black tips, embers and crackle: the most intense tier.
  mythic: {
    palette: { primary: "#ff3d5a", secondary: "#8a0f2e", accent: "#ffd0d8" },
    rate: 32,
    light: 1.7,
    pulse: 1,
    crackle: 10,
    flicker: 0.3,
    gradient: [
      [0, "accent"],
      [0.25, "primary"],
      [0.7, "secondary"],
      [1, "#1a0008"],
    ],
    extra: [{ name: "Embers", rate: 8, shape: "cylinder", direction: "Top", lifetime: [0.8, 1.4], speed: [2, 4], size: [[0, 0.2], [1, 0]], color: "primary", texture: "ember", lightEmission: 1, lockedToPart: true }],
  },
  // Warm gold flame with large, slow twinkles like catching coins.
  gold: {
    palette: { primary: "#ffd23a", secondary: "#c98a12", accent: "#fff4c2" },
    rate: 24,
    light: 1.3,
    pulse: 1.4,
    extra: [{ name: "Gleam", rate: 5, shape: "sphere", shapeStyle: "Surface", lifetime: [0.5, 0.8], speed: [0, 0], size: [[0, 0], [0.4, 1], [1, 0]], rotSpeed: [-60, 60], color: "accent", texture: "spark", lightEmission: 1, lockedToPart: true }],
  },
  // Ice-white flame, fast glints and crystal shards rising.
  diamond: {
    palette: { primary: "#bff6ff", secondary: "#62d7ff", accent: WHITE },
    rate: 22,
    light: 1.4,
    pulse: 1.6,
    crackle: 3,
    gradient: [
      [0, WHITE],
      [0.4, "primary"],
      [1, "secondary"],
    ],
    extra: [
      { name: "Glints", rate: 10, shape: "sphere", shapeStyle: "Surface", lifetime: [0.3, 0.5], speed: [0, 0], size: [[0, 0], [0.5, 0.7], [1, 0]], color: WHITE, texture: "spark", lightEmission: 1, rotSpeed: [-90, 90], lockedToPart: true },
      { name: "Shards", generated: "shard", rate: 5, shape: "cylinder", direction: "Top", lifetime: [0.8, 1.2], speed: [2, 3], size: [[0, 0], [0.2, 0.5], [1, 0]], rotSpeed: [-120, 120], color: "accent", texture: "spark", lightEmission: 1, lockedToPart: true },
    ],
  },
  // Spectrum flame: each tongue runs through the rainbow as it rises.
  rainbow: {
    palette: { primary: "#ff4d4d", secondary: "#4d7dff", accent: WHITE },
    rate: 28,
    light: 1.3,
    pulse: 1.2,
    gradient: [
      [0, "#ff4d4d"],
      [0.17, "#ffa64d"],
      [0.33, "#fff04d"],
      [0.5, "#5dff6a"],
      [0.67, "#4dd8ff"],
      [0.83, "#6a5dff"],
      [1, "#ff5de0"],
    ],
  },
  // Broken signal: stepped colours, short jerky tongues, blocks and a stuttering light.
  glitch: {
    palette: { primary: "#22f2ff", secondary: "#ff2bd6", accent: WHITE },
    rate: 24,
    light: 1.1,
    crackle: 8,
    flicker: 0.6,
    flame: { lifetime: [0.25, 0.45] },
    gradient: [
      [0, "#22f2ff"],
      [0.24, "#22f2ff"],
      [0.25, "#ff2bd6"],
      [0.49, "#ff2bd6"],
      [0.5, "#ffffff"],
      [0.54, "#ffffff"],
      [0.55, "#22f2ff"],
      [0.79, "#22f2ff"],
      [0.8, "#ff2bd6"],
      [1, "#ff2bd6"],
    ],
    extra: [
      {
        name: "Blocks",
        rate: 14,
        shape: "box",
        lifetime: [0.15, 0.3],
        speed: [0, 0.5],
        spread: [180, 180],
        size: [[0, 0.6], [0.2, 0.05], [0.4, 0.8], [0.6, 0.1], [0.8, 0.7], [1, 0]],
        squash: [[0, 2], [0.5, -1], [1, 2]],
        rotation: [0, 0],
        color: [[0, "primary"], [0.5, "secondary"], [1, "primary"]],
        texture: "glow",
        lightEmission: 1,
        lockedToPart: true,
      },
    ],
  },
  // Hot pink to cyan, white-hot at the base, dense crackle and a fast pulse.
  neon: {
    palette: { primary: "#ff3df2", secondary: "#3dfcff", accent: WHITE },
    rate: 26,
    light: 1.6,
    pulse: 1,
    crackle: 12,
    gradient: [
      [0, WHITE],
      [0.3, "primary"],
      [1, "secondary"],
    ],
  },
  // Dark power: a smoke flame that absorbs light, a violet rim of fire and sparks crackling through it.
  shadow: {
    palette: { primary: "#3a1f5c", secondary: "#0b0612", accent: "#9a6bff" },
    rate: 18,
    light: 0.3,
    crackle: 5,
    flame: {
      texture: "smoke",
      lightEmission: 0,
      lightInfluence: 0,
      transparency: [[0, 1], [0.15, 0.25], [0.7, 0.5], [1, 1]],
      color: [[0, "primary"], [1, "secondary"]],
    },
    extra: [
      { name: "Rim", rate: 8, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [0.4, 0.6], speed: [4, 6], size: [[0, 0.4], [0.3, 0.9], [1, 0]], transparency: [[0, 1], [0.15, 0.3], [1, 1]], squash: [[0, -0.8], [1, -1.6]], orientation: "VelocityParallel", color: "accent", texture: "fire", lightEmission: 1, lockedToPart: true },
      { name: "Tendrils", rate: 6, shape: "cylinder", direction: "Top", lifetime: [1, 1.6], speed: [1, 2], size: [[0, 1.2], [1, 2.4]], transparency: [[0, 1], [0.3, 0.35], [1, 1]], color: "secondary", texture: "smoke", lightEmission: 0, lightInfluence: 0.4, lockedToPart: true },
    ],
  },
  // Molten: yellow-white base to orange, tips cooling to dark crust; rising embers and a smoke plume.
  lava: {
    palette: { primary: "#ff7a1a", secondary: "#ff2a0a", accent: "#ffd27a" },
    rate: 26,
    light: 1.5,
    pulse: 1.4,
    gradient: [
      [0, "accent"],
      [0.3, "primary"],
      [0.8, "secondary"],
      [1, "#2a0a00"],
    ],
    extra: [
      { name: "Embers", rate: 10, shape: "cylinder", direction: "Top", lifetime: [0.8, 1.4], speed: [2, 5], size: [[0, 0.25], [1, 0]], color: "accent", texture: "ember", lightEmission: 1, acceleration: [0, 3, 0], lockedToPart: true },
      { name: "Smoke", rate: 4, shape: "cylinder", shapeStyle: "Surface", direction: "Top", lifetime: [1, 1.5], speed: [3, 4], size: [[0, 1], [1, 2.5]], transparency: [[0, 1], [0.3, 0.6], [1, 1]], color: "#2b211c", texture: "smoke", lightEmission: 0, lightInfluence: 0.6, zOffset: -1, lockedToPart: true },
    ],
  },
  // Cosmic: white-hot base into violet and deep blue, a slow nebula swirl behind and stars inside.
  galaxy: {
    palette: { primary: "#5b3dff", secondary: "#1a0f5c", accent: "#ffffff" },
    rate: 22,
    light: 1.1,
    pulse: 1.8,
    gradient: [
      [0, "accent"],
      [0.3, "primary"],
      [1, "secondary"],
    ],
    extra: [
      { name: "Stars", rate: 12, shape: "sphere", shapeStyle: "Volume", lifetime: [0.6, 1.2], speed: [0, 0.2], size: [[0, 0], [0.5, 0.25], [1, 0]], color: WHITE, texture: "spark", lightEmission: 1, lockedToPart: true },
      { name: "Nebula", rate: 3, lifetime: [1.2, 1.8], speed: [0, 0], size: [[0, 3], [1, 4]], transparency: [[0, 1], [0.5, 0.7], [1, 1]], rotSpeed: [-30, 30], color: [[0, "primary"], [1, "#ff5de0"]], texture: "vortex", lightEmission: 1, zOffset: -1.5, lockedToPart: true },
    ],
  },
  // Red-orange sparkle sheath: short spike flames, four-point stars glinting all over the body and a long cross flare
  // at the head.
  sparkle: {
    palette: { primary: "#ff5a2a", secondary: "#c4180c", accent: "#ffd2a8" },
    rate: 22,
    light: 1.4,
    pulse: 1.3,
    flicker: 0.25,
    flame: { generated: "spike", speed: [3, 5], size: [[0, 0.5], [0.3, 1.1], [1, 0.2]] },
    extra: [
      { name: "Stars", generated: "star", rate: 16, shape: "cylinder", shapeStyle: "Volume", lifetime: [0.35, 0.6], speed: [0, 0.5], size: [[0, 0], [0.4, 0.9], [1, 0]], rotation: [0, 360], rotSpeed: [-90, 90], color: "accent", texture: "spark", lightEmission: 1, zOffset: 0.5, lockedToPart: true },
      { name: "FlareH", rate: 2, offset: [0, 2.3, 0], lifetime: [0.6, 0.8], speed: [0, 0], size: [[0, 4], [0.5, 6], [1, 4]], squash: 2.8, transparency: [[0, 1], [0.3, 0.35], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, zOffset: 1, lockedToPart: true },
      { name: "FlareV", rate: 2, offset: [0, 2.3, 0], lifetime: [0.6, 0.8], speed: [0, 0], size: [[0, 3], [0.5, 4.5], [1, 3]], squash: -2.8, transparency: [[0, 1], [0.3, 0.35], [1, 1]], color: [[0, "accent"], [1, "primary"]], texture: "glow", lightEmission: 1, zOffset: 1, lockedToPart: true },
    ],
  },
  // Comic cloud aura: white-blue puffs billowing up the body instead of flames, big white star sparkles and a star
  // crown at the head.
  cloud: {
    palette: { primary: "#dff2ff", secondary: "#5a9cff", accent: WHITE },
    rate: 24,
    light: 1.2,
    pulse: 1.6,
    gradient: [
      [0, WHITE],
      [0.5, "primary"],
      [1, "secondary"],
    ],
    flame: {
      generated: "smoke-puff",
      texture: "smoke",
      orientation: "FacingCamera",
      squash: 0,
      lifetime: [0.7, 1],
      speed: [2, 3.5],
      size: [[0, 1], [0.4, 1.9], [1, 1.4]],
      transparency: [[0, 1], [0.15, 0.05], [0.7, 0.2], [1, 1]],
      rotation: [0, 360],
      rotSpeed: [-40, 40],
      lightEmission: 0.5,
      lightInfluence: 0.3,
    },
    extra: [
      { name: "Stars", generated: "star", rate: 10, shape: "cylinder", shapeStyle: "Volume", lifetime: [0.4, 0.7], speed: [0, 0.5], size: [[0, 0], [0.3, 1.3], [1, 0]], rotation: [0, 360], rotSpeed: [-60, 60], color: "accent", texture: "spark", lightEmission: 1, zOffset: 0.6, lockedToPart: true },
      { name: "Crown", generated: "star", rate: 2, offset: [0, 2.4, 0], lifetime: [0.6, 0.9], speed: [0, 0], size: [[0, 1.6], [0.5, 2.6], [1, 1.6]], rotation: [0, 0], color: "accent", texture: "spark", lightEmission: 1, zOffset: 1, lockedToPart: true },
    ],
  },
  // Dense yellow blaze: broad flame tongues from the flipbook, white-hot at the base, a light pillar over the head and
  // embers.
  blaze: {
    palette: { primary: "#ffd21f", secondary: "#ff8a00", accent: "#fff6c8" },
    rate: 34,
    light: 1.7,
    pulse: 1.1,
    flicker: 0.35,
    gradient: [
      [0, "accent"],
      [0.35, "primary"],
      [1, "secondary"],
    ],
    flame: { generated: "flame", orientation: "FacingCamera", squash: 0, speed: [3, 6], size: [[0, 1.4], [0.3, 2.2], [1, 0.6]], rotation: [-15, 15] },
    extra: [
      { name: "Pillar", rate: 4, offset: [0, 2.6, 0], lifetime: [0.4, 0.6], speed: [0, 0], size: [[0, 3], [0.5, 5], [1, 3]], squash: -2.8, transparency: [[0, 1], [0.3, 0.4], [1, 1]], color: "accent", texture: "glow", lightEmission: 1, zOffset: 1, lockedToPart: true },
      { name: "Embers", rate: 8, shape: "cylinder", direction: "Top", lifetime: [0.8, 1.3], speed: [3, 5], size: [[0, 0.22], [1, 0]], color: "primary", texture: "ember", lightEmission: 1, lockedToPart: true },
    ],
  },
};

export const VFX_PRESET_NAMES = Object.keys(VFX_PRESETS) as VfxPresetName[];
export const VFX_TIMELINE_TYPES: TimelineType[] = ["burst", "enable", "disable", "tween", "flash", "shake", "highlight", "sound", "jitter", "flicker", "spin"];

export const VFX_CRAFT_LEVELS = ["basic", "intermediate", "advanced", "expert", "master"] as const;

/**
 * How hard a preset would be to make by hand in Studio, from its own structure: layers, timeline beats and the kinds
 * of beat, meshes, ribbons (attachments and curves), custom sheets and lights. Level 5 (`master`) is the hardest.
 */
export function presetCraft(name: VfxPresetName): { level: number; label: (typeof VFX_CRAFT_LEVELS)[number]; score: number } {
  const p = VFX_PRESETS[name];
  const em = p.emitters;
  const tl = p.timeline ?? [];
  const meshes = new Set(em.filter((e) => e.type === "mesh").map((e) => e.mesh)).size;
  const ribbons = em.filter((e) => e.type === "beam" || e.type === "trail").length;
  const sheets = new Set(em.filter((e) => e.generated).map((e) => e.generated)).size;
  const kinds = new Set(tl.map((t) => t.type)).size;
  const score = Math.round((em.length + tl.length * 0.4 + kinds * 0.8 + meshes * 3 + ribbons * 1.5 + sheets * 1.5 + (p.lights?.length ?? 0) * 0.5) * 10) / 10;
  const level = score >= 30 ? 5 : score >= 18 ? 4 : score >= 10 ? 3 : score >= 5 ? 2 : 1;
  return { level, label: VFX_CRAFT_LEVELS[level - 1]!, score };
}

// ---------------------------------------------------------------------------------------------------------------
// Compiler

function r4(n: number): number {
  const r = Math.round(n * 10_000) / 10_000;
  return Object.is(r, -0) ? 0 : r;
}

const ID: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const AXIS_FORWARD: Mat3 = [
  [0, 0, 1],
  [0, 1, 0],
  [-1, 0, 0],
];
const AXIS_UP: Mat3 = [
  [0, -1, 0],
  [1, 0, 0],
  [0, 0, 1],
];

function cf(pos: Vec3, m: Mat3 = ID): { CFrame: { position: Vec3; orientation: Mat3 } } {
  return { CFrame: { position: pos.map(r4) as Vec3, orientation: m } };
}

function safeName(n: string): string {
  return n.replace(/[^A-Za-z0-9_]/g, "_") || "Vfx";
}

function pascal(name: string): string {
  return name.replace(/(?:^|-)([a-z0-9])/g, (_m, ch: string) => ch.toUpperCase());
}

interface Ctx {
  palette: Required<VfxPalette>;
  scale: number;
  intensity: number;
  textures: Record<string, string>;
  /** Root part size (scaled): the spawn volume of shaped emitters. */
  size: Vec3;
  generated: Partial<Record<GenTextureName, GeneratedTexture>>;
  meshes: Partial<Record<GenMeshName, string>>;
  previewMeshes: boolean;
}

function color(c: ColorInput | undefined, ctx: Ctx): Rgb {
  if (c === "primary" || c === "secondary" || c === "accent") return parseColor(ctx.palette[c]);
  return parseColor(c as ColorInput | undefined, [1, 1, 1]);
}

function gradient(g: Gradient | undefined, ctx: Ctx): ReturnType<typeof colorSeq> {
  if (Array.isArray(g) && g.length > 0 && Array.isArray(g[0]) && typeof (g[0] as unknown[])[0] === "number" && (g[0] as unknown[]).length === 2 && !(typeof (g[0] as unknown[])[1] === "number")) {
    return colorSeq((g as Array<[number, ColorInput]>).map(([t, c]) => [t, color(c, ctx)]));
  }
  const c = color(g as ColorInput | undefined, ctx);
  return colorSeq([
    [0, c],
    [1, c],
  ]);
}

function curve(c: Curve | undefined, fallback: number, mul = 1): ReturnType<typeof numSeq> {
  if (typeof c === "number") {
    return numSeq([
      [0, c * mul],
      [1, c * mul],
    ]);
  }
  if (Array.isArray(c) && c.length > 0) return numSeq(c.map(([t, v, e]) => [t, v * mul, (e ?? 0) * mul] as [number, number, number]));
  return numSeq([
    [0, fallback * mul],
    [1, fallback * mul],
  ]);
}

function texture(name: string | undefined, emitter: string, ctx: Ctx): string | undefined {
  const t = ctx.textures[emitter] ?? name;
  if (!t) return undefined;
  return VFX_TEXTURES[t] ?? t;
}

function scaleVec(v: Vec3 | undefined, s: number): Vec3 {
  return (v ?? [0, 0, 0]).map((x) => r4(x * s)) as Vec3;
}

function particleNode(e: EmitterSpec, ctx: Ctx): RojoModelNode {
  const s = ctx.scale;
  const life = e.lifetime ?? [1, 1];
  const speed = e.speed ?? [5, 5];
  const props: Record<string, unknown> = {
    Enabled: e.enabled ?? (e.rate ?? 0) > 0,
    Rate: r4((e.rate ?? 0) * ctx.intensity),
    Lifetime: { NumberRange: [r4(life[0]), r4(life[1])] },
    Speed: { NumberRange: [r4(speed[0] * s), r4(speed[1] * s)] },
    SpreadAngle: { Vector2: e.spread ?? [0, 0] },
    Size: curve(e.size, 1, s),
    // Unset: opaque, then a fade over the last fifth of the life, so particles never blink out (vfx-pop-out).
    Transparency: e.transparency === undefined ? numSeq([[0, 0], [0.8, 0], [1, 1]]) : curve(e.transparency, 0),
    Color: gradient(e.color ?? "primary", ctx),
    LightEmission: e.lightEmission ?? 0,
    LightInfluence: e.lightInfluence ?? 0,
    Acceleration: { Vector3: scaleVec(e.acceleration, s) },
    Drag: e.drag ?? 0,
    EmissionDirection: e.direction ?? "Top",
    Rotation: { NumberRange: e.rotation ?? [0, 0] },
    RotSpeed: { NumberRange: e.rotSpeed ?? [0, 0] },
    ZOffset: e.zOffset ?? 0,
    LockedToPart: e.lockedToPart ?? false,
  };
  const gen = e.generated && !ctx.textures[e.name] ? ctx.generated[e.generated] : undefined;
  const tex = gen ? gen.id : texture(e.texture, e.name, ctx);
  if (tex) props.Texture = tex;
  if (gen?.upright) {
    props.Rotation = { NumberRange: [-6, 6] };
    props.RotSpeed = { NumberRange: [-12, 12] };
  }
  if (e.squash !== undefined) props.Squash = curve(e.squash, 0);
  if (e.orientation) props.Orientation = e.orientation;
  if (e.brightness !== undefined) props.Brightness = e.brightness;
  if (e.velocityInheritance !== undefined) props.VelocityInheritance = e.velocityInheritance;
  if (e.timeScale !== undefined) props.TimeScale = e.timeScale;
  if (e.windAffectsDrag !== undefined) props.WindAffectsDrag = e.windAffectsDrag;
  if (e.shape && e.shape !== "point") {
    props.Shape = { box: "Box", sphere: "Sphere", cylinder: "Cylinder", disc: "Disc" }[e.shape];
    props.ShapeStyle = e.shapeStyle ?? "Volume";
    props.ShapeInOut = e.shapeInOut ?? "Outward";
    if (e.shapePartial !== undefined) props.ShapePartial = e.shapePartial;
  }
  if (gen && !e.flipbook && gen.layout !== "None") {
    props.FlipbookLayout = gen.layout;
    props.FlipbookMode = gen.mode;
    props.FlipbookFramerate = { NumberRange: gen.fps };
    props.FlipbookStartRandom = gen.startRandom;
  }
  if (e.flipbook) {
    props.FlipbookLayout = e.flipbook.layout;
    props.FlipbookMode = e.flipbook.mode ?? "Loop";
    props.FlipbookFramerate = { NumberRange: e.flipbook.fps ?? [24, 24] };
    props.FlipbookStartRandom = e.flipbook.startRandom ?? false;
    if (e.flipbook.blend !== undefined) props.FlipbookBlendFrames = e.flipbook.blend;
  }
  return {
    name: e.name,
    className: "ParticleEmitter",
    attributes: { RGbloxBurst: Math.max(0, Math.round((e.burst ?? 0) * ctx.intensity)) },
    properties: props,
  };
}

/** Rotation matrix (Rojo rows) of CFrame.Angles(x, y, z) in degrees. */
function anglesMat(a: Vec3): Mat3 {
  const [x, y, z] = a.map((d) => (d * Math.PI) / 180) as Vec3;
  const rx: Mat3 = [
    [1, 0, 0],
    [0, Math.cos(x), -Math.sin(x)],
    [0, Math.sin(x), Math.cos(x)],
  ];
  const ry: Mat3 = [
    [Math.cos(y), 0, Math.sin(y)],
    [0, 1, 0],
    [-Math.sin(y), 0, Math.cos(y)],
  ];
  const rz: Mat3 = [
    [Math.cos(z), -Math.sin(z), 0],
    [Math.sin(z), Math.cos(z), 0],
    [0, 0, 1],
  ];
  const mm = (p: Mat3, q: Mat3): Mat3 => p.map((row) => [0, 1, 2].map((j) => r4(row[0]! * q[0]![j]! + row[1]! * q[1]![j]! + row[2]! * q[2]![j]!))) as Mat3;
  return mm(mm(rx, ry), rz);
}

/** A mesh emitter is built only when its mesh id is recorded (or for a preview). */
function meshBuilt(e: EmitterSpec, ctx: Ctx): boolean {
  return (e.type ?? "particles") !== "mesh" || (e.mesh !== undefined && (ctx.meshes[e.mesh] !== undefined || ctx.previewMeshes));
}

/**
 * A generated mesh (ADR-032): a non-colliding Part with a SpecialMesh, held by a Weld whose C0 the `spin` event turns.
 * Material does not show on a SpecialMesh, so the look comes from the `swoosh` sheet (when recorded), VertexColor
 * (colour times brightness) and the Part's Transparency.
 */
function meshNodes(e: EmitterSpec, ctx: Ctx): RojoModelNode[] {
  if (!e.mesh || !meshBuilt(e, ctx)) return [];
  const s = ctx.scale;
  const size = scaleVec(e.meshSize ?? [6, 6, 6], s);
  const place = cf(scaleVec(e.offset, s), anglesMat(e.angles ?? [0, 0, 0]));
  // One colour: a gradient's first stop.
  const g = e.color ?? "primary";
  const c = color((Array.isArray(g) && Array.isArray(g[0]) ? (g[0] as [number, ColorInput])[1] : g) as ColorInput, ctx);
  const b = e.brightness ?? 1;
  const sheet = ctx.generated.swoosh;
  const mesh: Record<string, unknown> = { MeshType: "FileMesh", Scale: { Vector3: size }, VertexColor: { Vector3: c.map((v) => r4(v * b)) } };
  const id = ctx.meshes[e.mesh];
  if (id) mesh.MeshId = id;
  if (sheet) mesh.TextureId = sheet.id;
  return [
    {
      name: e.name,
      className: "Part",
      attributes: { Rojo_Id: `${e.name}-mesh`, RGbloxMesh: e.mesh },
      properties: {
        Size: { Vector3: size.map((v) => Math.max(0.05, v)) },
        CFrame: place,
        Color: { Color3: c },
        Transparency: typeof e.transparency === "number" ? e.transparency : 0,
        Anchored: false,
        CanCollide: false,
        CanQuery: false,
        CanTouch: false,
        CastShadow: false,
        Massless: true,
      },
      children: [
        { name: "Mesh", className: "SpecialMesh", properties: mesh },
        { name: "Weld", className: "Weld", attributes: { Rojo_Target_Part0: "vfx-root", Rojo_Target_Part1: `${e.name}-mesh` }, properties: { C0: place } },
      ],
    },
  ];
}

function emitterNodes(e: EmitterSpec, ctx: Ctx): RojoModelNode[] {
  const s = ctx.scale;
  const type = e.type ?? "particles";
  if (type === "particles") {
    const node = particleNode(e, ctx);
    const shaped = e.shape && e.shape !== "point";
    if (shaped && !e.offset) return [node];
    if (shaped) {
      // An emitter under an Attachment spawns from the attachment's point (creator docs, particle emitters), so a
      // shaped emitter away from the root gets its own invisible volume part the size of the root, welded to it.
      return [
        {
          name: `${e.name}Volume`,
          className: "Part",
          attributes: { Rojo_Id: `${e.name}-volume` },
          properties: { Size: { Vector3: ctx.size }, CFrame: cf(scaleVec(e.offset, s)), Transparency: 1, Anchored: false, CanCollide: false, CanQuery: false, CanTouch: false, CastShadow: false, Massless: true },
          children: [node],
        },
        { name: `${e.name}VolumeWeld`, className: "WeldConstraint", attributes: { Rojo_Target_Part0: "vfx-root", Rojo_Target_Part1: `${e.name}-volume` } },
      ];
    }
    return [{ name: `${e.name}Att`, className: "Attachment", ...(e.followTarget ? { attributes: { RGbloxEnd: true } } : {}), properties: { CFrame: cf(scaleVec(e.offset, s)) }, children: [node] }];
  }
  if (type === "mesh") return meshNodes(e, ctx);
  if (type === "shell") {
    const size = scaleVec(e.shellSize ?? [6, 6, 6], s);
    return [
      {
        name: e.name,
        className: "Part",
        attributes: { Rojo_Id: `${e.name}-shell` },
        properties: {
          Shape: e.shellShape ?? "Ball",
          Size: { Vector3: size },
          CFrame: cf(scaleVec(e.offset, s)),
          Material: e.material ?? "ForceField",
          Color: { Color3: color(e.color as ColorInput | undefined, ctx) },
          Transparency: typeof e.transparency === "number" ? e.transparency : 0,
          Anchored: false,
          CanCollide: false,
          CanQuery: false,
          CanTouch: false,
          CastShadow: false,
          Massless: true,
        },
      },
      { name: `${e.name}Weld`, className: "WeldConstraint", attributes: { Rojo_Target_Part0: "vfx-root", Rojo_Target_Part1: `${e.name}-shell` } },
    ];
  }
  const a0 = `${e.name}-a0`;
  const a1 = `${e.name}-a1`;
  const axis = e.bend === "forward" ? AXIS_FORWARD : e.bend === "up" ? AXIS_UP : ID;
  const atts: RojoModelNode[] = [
    { name: `${e.name}A0`, className: "Attachment", attributes: { Rojo_Id: a0 }, properties: { CFrame: cf(scaleVec(e.from, s), axis) } },
    { name: `${e.name}A1`, className: "Attachment", attributes: { Rojo_Id: a1, ...(e.followTarget ? { RGbloxEnd: true } : {}) }, properties: { CFrame: cf(scaleVec(e.to ?? [0, 1, 0], s), axis) } },
  ];
  const common: Record<string, unknown> = {
    Enabled: e.enabled ?? true,
    Color: gradient(e.color ?? "primary", ctx),
    Transparency: curve(e.transparency, 0),
    LightEmission: e.lightEmission ?? 1,
    LightInfluence: e.lightInfluence ?? 0,
    FaceCamera: e.faceCamera ?? true,
  };
  const gen = e.generated && !ctx.textures[e.name] ? ctx.generated[e.generated] : undefined;
  const tex = gen ? gen.id : texture(e.texture, e.name, ctx);
  if (tex) common.Texture = tex;
  if (e.textureMode) common.TextureMode = e.textureMode;
  // A recorded blade texture spans the ribbon once.
  else if (gen) common.TextureMode = "Stretch";
  if (type === "beam") {
    const w = e.width ?? [0.5, 0.5];
    return [
      ...atts,
      {
        name: e.name,
        className: "Beam",
        attributes: { Rojo_Target_Attachment0: a0, Rojo_Target_Attachment1: a1 },
        properties: {
          ...common,
          Width0: r4(w[0] * s),
          Width1: r4(w[1] * s),
          CurveSize0: r4((e.curve?.[0] ?? 0) * s),
          CurveSize1: r4((e.curve?.[1] ?? 0) * s),
          Segments: e.segments ?? 10,
          ...(e.textureSpeed !== undefined ? { TextureSpeed: e.textureSpeed } : {}),
          ...(e.textureLength !== undefined ? { TextureLength: e.textureLength } : {}),
        },
      },
    ];
  }
  return [
    ...atts,
    {
      name: e.name,
      className: "Trail",
      attributes: { Rojo_Target_Attachment0: a0, Rojo_Target_Attachment1: a1 },
      properties: {
        ...common,
        Lifetime: e.trailLifetime ?? 0.3,
        MinLength: e.minLength ?? 0.1,
        WidthScale: curve(e.widthScale, 1),
      },
    },
  ];
}

function lightNode(l: VfxLightSpec, ctx: Ctx): RojoModelNode {
  const cls = l.type === "spot" ? "SpotLight" : "PointLight";
  return {
    name: `${l.name}Att`,
    className: "Attachment",
    properties: { CFrame: cf(scaleVec(l.offset, ctx.scale)) },
    children: [
      {
        name: l.name,
        className: cls,
        attributes: { RGbloxBaseBrightness: r4((l.brightness ?? 1) * ctx.intensity) },
        properties: {
          Color: { Color3: color(l.color ?? "primary", ctx) },
          Brightness: r4((l.brightness ?? 1) * ctx.intensity),
          Range: r4(Math.min(60, (l.range ?? 8) * ctx.scale)),
          Enabled: l.enabled ?? true,
          Shadows: l.shadows ?? false,
          ...(cls === "SpotLight" ? { Angle: l.angle ?? 60 } : {}),
        },
      },
    ],
  };
}

function resolveSpec(spec: VfxSystemSpec): { def: PresetDef; ctx: Ctx; name: string } {
  const base = spec.preset ? VFX_PRESETS[spec.preset] : undefined;
  if (spec.preset && !base) throw new Error(`unknown VFX preset ${spec.preset} (see vfx_build mode=presets)`);
  if (!base && !spec.emitters?.length) throw new Error("vfx build needs a preset or emitters");
  let def: PresetDef = base
    ? structuredClone(base)
    : { family: "combat", description: "custom", palette: { primary: "#ffffff", secondary: "#aaaaaa", accent: "#ffffff" }, loop: false, duration: 1, emitters: [] };
  if (spec.variant && spec.preset !== "mutation-aura") {
    const v = base?.variants?.[spec.variant];
    if (!v) {
      const withVariants = VFX_PRESET_NAMES.filter((n) => n === "mutation-aura" || VFX_PRESETS[n].variants);
      throw new Error(base?.variants ? `unknown ${spec.preset} variant ${spec.variant} (${Object.keys(base.variants).join(", ")})` : `variant applies to these presets only: ${withVariants.join(", ")}`);
    }
    def.palette = { ...v.palette };
    const byName = new Map(def.emitters.map((e, i) => [e.name, i] as const));
    for (const e of structuredClone(v.emitters ?? [])) {
      const i = byName.get(e.name);
      if (i !== undefined) def.emitters[i] = { ...def.emitters[i]!, ...e };
      else def.emitters.push(e);
    }
    def.timeline = [...(def.timeline ?? []), ...structuredClone(v.timeline ?? [])];
    for (const l of v.lights ?? []) {
      const lights = def.lights ?? [];
      const i = lights.findIndex((x) => x.name === l.name);
      if (i >= 0) lights[i] = { ...lights[i]!, ...l };
      def.lights = lights;
    }
  } else if (spec.variant) {
    const v = AURA_VARIANTS[spec.variant];
    if (!v) throw new Error(`unknown mutation-aura variant ${spec.variant} (${Object.keys(AURA_VARIANTS).join(", ")})`);
    def.palette = { ...v.palette };
    const aura = MUTATION_AURA(v);
    def.emitters = aura.emitters;
    def.timeline = aura.timeline;
    if (v.extra) def.emitters.push(...structuredClone(v.extra));
    if (def.lights?.[0] && v.light !== undefined) def.lights[0] = { ...def.lights[0], brightness: v.light };
  }
  if (spec.emitters?.length) {
    const byName = new Map(def.emitters.map((e, i) => [e.name, i] as const));
    for (const e of spec.emitters) {
      const i = byName.get(e.name);
      if (i !== undefined) def.emitters[i] = { ...def.emitters[i]!, ...e };
      else def.emitters.push(e);
    }
  }
  if (spec.lights?.length) {
    const lights = def.lights ?? [];
    for (const l of spec.lights) {
      const i = lights.findIndex((x) => x.name === l.name);
      if (i >= 0) lights[i] = { ...lights[i]!, ...l };
      else lights.push(l);
    }
    def.lights = lights;
  }
  if (spec.timeline) def.timeline = [...(def.timeline ?? []), ...spec.timeline];
  if (spec.loop !== undefined) def.loop = spec.loop;
  if (spec.follow !== undefined) def.follow = spec.follow;
  if (spec.duration !== undefined) def.duration = spec.duration;
  if (spec.size) def.size = spec.size;
  if (spec.orient) def.orient = spec.orient;
  if (spec.cullDistance !== undefined) def.cullDistance = spec.cullDistance;
  if (spec.scalability) def.scalability = { ...(def.scalability ?? {}), ...spec.scalability };
  const scale = Math.min(20, Math.max(0.05, spec.scale ?? 1));
  const ctx: Ctx = {
    palette: { ...def.palette, ...(spec.palette ?? {}) } as Required<VfxPalette>,
    scale,
    intensity: Math.min(4, Math.max(0.1, spec.intensity ?? 1)),
    textures: spec.textures ?? {},
    size: scaleVec(def.size ?? [1, 1, 1], scale).map((v) => Math.max(0.05, v)) as Vec3,
    generated: spec.generated ?? {},
    meshes: spec.meshes ?? {},
    previewMeshes: spec.previewMeshes === true,
  };
  const name = safeName(spec.name ?? (spec.preset ? `${pascal(spec.preset)}${spec.variant ? pascal(spec.variant) : ""}` : "CustomVfx"));
  return { def, ctx, name };
}

export function compileVfx(spec: VfxSystemSpec): CompiledVfx {
  const { def, ctx, name } = resolveSpec(spec);
  const s = ctx.scale;
  const children: RojoModelNode[] = [];
  for (const e of def.emitters) children.push(...emitterNodes(e, ctx));
  for (const l of def.lights ?? []) children.push(lightNode(l, ctx));
  // Events of a mesh emitter that is not built yet (its mesh not recorded) would target nothing.
  const unbuilt = new Set(def.emitters.filter((e) => !meshBuilt(e, ctx)).map((e) => e.name));
  const timeline = (def.timeline ?? []).filter((ev) => !ev.target || !unbuilt.has(ev.target)).map((ev) => {
    const out: Record<string, unknown> = { ...ev };
    if (ev.color !== undefined) out.color = color(ev.color, ctx);
    if (ev.type === "burst" && ev.count === undefined) {
      const em = def.emitters.find((x) => x.name === ev.target);
      out.count = Math.max(1, Math.round((em?.burst ?? 10) * ctx.intensity));
    } else if (ev.type === "burst" && ev.count !== undefined) {
      out.count = Math.max(1, Math.round(ev.count * ctx.intensity));
    }
    if (ev.type === "flash" && ev.brightness !== undefined) out.brightness = r4(ev.brightness * ctx.intensity);
    return out;
  });
  const maxLife = Math.max(0, ...def.emitters.map((e) => (e.type === "trail" ? (e.trailLifetime ?? 0.3) : (e.lifetime?.[1] ?? 0))));
  const meta = {
    v: 1,
    loop: def.loop,
    duration: def.loop ? 0 : r4(def.duration),
    maxLifetime: r4(maxLife),
    cullDistance: def.cullDistance ?? 400,
    scalability: { low: 0.5, medium: 0.8, high: 1, ...(def.scalability ?? {}) },
    ...(def.orient ? { orient: def.orient } : {}),
    ...(def.follow ? { follow: true } : {}),
    timeline,
  };
  const size = ctx.size;
  const model: RojoModelNode = {
    name,
    className: "Part",
    attributes: {
      Rojo_Id: "vfx-root",
      RGbloxVfx: JSON.stringify(meta),
      ...(spec.preset ? { RGbloxVfxPreset: spec.preset } : {}),
      ...(spec.variant ? { RGbloxVfxVariant: spec.variant } : {}),
    },
    properties: {
      Size: { Vector3: size },
      Transparency: 1,
      Anchored: true,
      CanCollide: false,
      CanQuery: false,
      CanTouch: false,
      CastShadow: false,
      Massless: true,
      Locked: true,
    },
    children,
  };
  scopeRojoRefs(model, name);
  return { name, ...(spec.preset ? { preset: spec.preset } : {}), ...(spec.variant ? { variant: spec.variant } : {}), model, qa: analyzeVfx(model) };
}

/** Several systems in one Folder (a VFX library file). */
export function compileVfxBundle(specs: VfxSystemSpec[], folderName = "VFX"): { model: RojoModelNode; systems: CompiledVfx[] } {
  const systems = specs.map((sp) => compileVfx(sp));
  const names = new Set<string>();
  for (const s of systems) {
    if (names.has(s.name)) throw new Error(`duplicate VFX system name ${s.name}; give each a distinct name`);
    names.add(s.name);
  }
  return { model: { name: safeName(folderName), className: "Folder", children: systems.map((s) => s.model) }, systems };
}

// ---------------------------------------------------------------------------------------------------------------
// VFX QA

function rangeMax(v: unknown): number {
  const r = (v as { NumberRange?: number[] } | undefined)?.NumberRange;
  return Array.isArray(r) ? Number(r[1] ?? r[0] ?? 0) : 0;
}

function seqValues(v: unknown): number[] {
  const kps = (v as { NumberSequence?: { keypoints?: Array<{ value: number }> } | Array<{ Value: number }> } | undefined)?.NumberSequence;
  if (Array.isArray(kps)) return kps.map((k) => Number(k.Value ?? 0));
  if (kps && Array.isArray(kps.keypoints)) return kps.keypoints.map((k) => Number(k.value ?? 0));
  return typeof v === "number" ? [v] : [];
}

function seqMax(v: unknown): number {
  const kps = (v as { NumberSequence?: { keypoints?: Array<{ value: number }> } | Array<{ Value: number }> } | undefined)?.NumberSequence;
  if (Array.isArray(kps)) return Math.max(0, ...kps.map((k) => Number(k.Value ?? 0)));
  if (kps && Array.isArray(kps.keypoints)) return Math.max(0, ...kps.keypoints.map((k) => Number(k.value ?? 0)));
  return typeof v === "number" ? v : 0;
}

interface PeakEvent {
  t: number;
  type: string;
  target?: string;
  count?: number;
  every?: number;
  minQuality?: string;
}

export const QUALITY_RANK: Record<Quality, number> = { low: 1, medium: 2, high: 3 };

/** VfxPlayer.scaledCount: a burst scaled by a quality multiplier, never below one particle. */
export function scaledCount(count: number, mult: number): number {
  return count <= 0 ? 0 : Math.max(1, Math.floor(count * mult + 0.5));
}

/**
 * Most particles alive at once, from the timeline VfxPlayer plays at a quality tier (`mult`, `rank`). A burst lives
 * for its emitter's longest lifetime, so bursts at different times overlap; a looping burst with `every` repeats; a
 * rate emitter holds up to rate x lifetime particles while enabled, ramping up and draining over one lifetime. The
 * count is a step-and-ramp function of time, so its maximum lies at a burst start or end or a ramp corner: one sorted
 * sweep over those instants finds it exactly.
 */
function estimatePeak(particles: RojoModelNode[], timeline: PeakEvent[], loop: boolean, duration: number, mult: number, rank: number): number {
  const byName = new Map<string, RojoModelNode>();
  for (const p of particles) if (p.name && !byName.has(p.name)) byName.set(p.name, p);
  const events = timeline.filter((ev) => (QUALITY_RANK[ev.minQuality as Quality] ?? 1) <= rank);
  const life = (p: RojoModelNode): number => Math.max(0, rangeMax(p.properties?.Lifetime));
  const repeats = (ev: PeakEvent): number => (loop && typeof ev.every === "number" && ev.every > 0 ? ev.every : 0);
  const maxLife = Math.max(0, ...particles.map(life));
  const horizon = Math.max(0, ...events.map((ev) => ev.t ?? 0)) + maxLife + Math.max(0, ...events.map(repeats));

  // Step changes: +count when a burst fires, -count when its particles expire (lifetimes are half-open).
  const steps: Array<{ t: number; d: number }> = [];
  for (const ev of events) {
    const p = ev.type === "burst" && ev.target ? byName.get(ev.target) : undefined;
    if (!p) continue;
    const n = scaledCount(Number(ev.count ?? 10), mult);
    const l = life(p);
    if (n <= 0 || l <= 0) continue;
    const every = repeats(ev);
    const t0 = Math.max(0, ev.t ?? 0);
    const times = every > 0 ? Math.min(10_000, Math.floor((horizon - t0) / every) + 1) : 1;
    for (let k = 0; k < times; k++) steps.push({ t: t0 + k * every, d: n }, { t: t0 + k * every + l, d: -n });
  }

  // Rate emitters: windows in which they are enabled. VfxPlayer disables every emitter at a one-shot's duration; with
  // no positive duration (a hand-made part, or a one-shot QA flags as never ending) nothing stops them.
  const streams: Array<{ rate: number; life: number; on: number; off: number }> = [];
  for (const p of particles) {
    const rate = Number(p.properties?.Rate ?? 0) * mult;
    const l = life(p);
    if (!(rate > 0) || l <= 0) continue;
    const toggles = events.filter((ev) => (ev.type === "enable" || ev.type === "disable") && ev.target === p.name).sort((a, b) => a.t - b.t);
    const end = loop || !(duration > 0) ? Infinity : duration;
    let since: number | undefined = p.properties?.Enabled !== false ? 0 : undefined;
    for (const ev of toggles) {
      if (ev.type === "enable" && since === undefined) since = ev.t;
      else if (ev.type === "disable" && since !== undefined && repeats(ev) === 0) {
        streams.push({ rate, life: l, on: since, off: Math.min(end, ev.t) });
        since = undefined;
      }
    }
    if (since !== undefined) streams.push({ rate, life: l, on: since, off: end });
  }
  const live = (t: number): number => {
    let sum = 0;
    for (const s of streams) sum += s.rate * Math.max(0, Math.min(t, s.off) - Math.max(s.on, t - s.life));
    return sum;
  };
  for (const s of streams) for (const t of [s.on, s.on + s.life, s.off, s.off + s.life]) if (Number.isFinite(t)) steps.push({ t, d: 0 });

  steps.sort((a, b) => a.t - b.t);
  let bursts = 0;
  let peak = 0;
  for (let i = 0; i < steps.length; ) {
    const t = steps[i]!.t;
    const ramps = live(t);
    peak = Math.max(peak, bursts + ramps); // just before t: particles expiring at t still count
    for (; i < steps.length && steps[i]!.t === t; i++) bursts += steps[i]!.d;
    peak = Math.max(peak, bursts + ramps); // at t: bursts firing at t count
  }
  return Math.round(peak);
}

/** The look rules' codes (ADR-039), part of VFX QA. */
export const VFX_LOOK_RULES: readonly string[] = ["vfx-thin-layering", "vfx-single-beat", "vfx-pop-out", "vfx-static-particle", "vfx-no-variation", "vfx-flat-colour"];

function rangeMin(v: unknown): number {
  const r = (v as { NumberRange?: number[] } | undefined)?.NumberRange;
  return Array.isArray(r) ? Number(r[0] ?? 0) : 0;
}

function colourKeys(v: unknown): Array<[number, number, number]> {
  const c = v as { ColorSequence?: { keypoints?: Array<{ color: number[] }> }; Color3?: number[] } | undefined;
  if (c?.ColorSequence?.keypoints) return c.ColorSequence.keypoints.map((k) => [Number(k.color[0] ?? 0), Number(k.color[1] ?? 0), Number(k.color[2] ?? 0)]);
  if (Array.isArray(c?.Color3)) return [[Number(c.Color3[0] ?? 0), Number(c.Color3[1] ?? 0), Number(c.Color3[2] ?? 0)]];
  return [];
}

const luma = (c: [number, number, number]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * Look rules (ADR-039): what a VFX lead rejects in review even when the effect is technically valid. Thin layering
 * (no core, body and detail), one-frame timing in a one-shot (no anticipation, impact and follow-through), particles
 * that blink out at full size and opacity, particles with no change over their life, no value hierarchy across the
 * colours, and motion with no variation at all. Each is a warning, so an effect with any of them is not grade A.
 */
function lookRules(all: RojoModelNode[], particles: RojoModelNode[], timeline: PeakEvent[], loop: boolean, add: (severity: VfxIssue["severity"], code: string, target: string, message: string) => void): void {
  const meshes = all.filter((n) => n.className === "Part" && n.attributes?.RGbloxMesh !== undefined);
  const ribbons = all.filter((n) => n.className === "Beam" || n.className === "Trail");
  const layers = particles.length + ribbons.length + meshes.length;
  const root = all[0]?.name ?? "Vfx";
  if (layers > 0 && layers < 3) add("warning", "vfx-thin-layering", root, `${layers} visual layer(s); a readable effect stacks at least three (a bright core, a body, and detail such as sparks, streaks or dust).`);
  if (!loop && layers > 0) {
    const beats = new Set(timeline.filter((ev) => ev.type === "burst" || ev.type === "enable" || ev.type === "tween" || ev.type === "flash" || (ev.type === "disable" && (ev.t ?? 0) > 0)).map((ev) => Math.round((ev.t ?? 0) / 0.03)));
    if (beats.size < 2) add("warning", "vfx-single-beat", root, "Every layer starts on the same frame; stage it in beats (anticipation or flash, impact, follow-through such as lingering smoke or embers).");
  }
  let still = 0;
  for (const p of particles) {
    const size = seqValues(p.properties?.Size);
    const tr = seqValues(p.properties?.Transparency);
    const cols = colourKeys(p.properties?.Color);
    const sMax = Math.max(0, ...size);
    const endSize = size.length ? size[size.length - 1]! : sMax;
    const endTr = tr.length ? tr[tr.length - 1]! : 0;
    if (sMax > 0 && endSize > 0.35 * sMax && endTr < 0.6) add("warning", "vfx-pop-out", p.name ?? "", `Particles end at ${Math.round((endSize / sMax) * 100)}% size and ${Math.round((1 - endTr) * 100)}% opacity, so they vanish in one frame; fade Transparency to 1 or shrink Size to 0 at the end.`);
    const sizeFlat = size.length < 2 || Math.max(...size) - Math.min(...size) <= 0.05 * Math.max(sMax, 1e-6);
    const trFlat = tr.length < 2 || Math.max(...tr) - Math.min(...tr) < 0.05;
    const colFlat = cols.length < 2 || cols.every((c) => Math.abs(luma(c) - luma(cols[0]!)) < 0.03 && Math.abs(c[0] - cols[0]![0]) + Math.abs(c[1] - cols[0]![1]) + Math.abs(c[2] - cols[0]![2]) < 0.06);
    if (sizeFlat && trFlat && colFlat) add("warning", "vfx-static-particle", p.name ?? "", "Size, Transparency and Color never change over the particle's life, so it reads as a sticker; give it a size curve and a fade.");
    const lifeFixed = rangeMax(p.properties?.Lifetime) - rangeMin(p.properties?.Lifetime) < 1e-6;
    const speedFixed = rangeMax(p.properties?.Speed) - rangeMin(p.properties?.Speed) < 1e-6;
    const spin = rangeMax(p.properties?.RotSpeed) - rangeMin(p.properties?.RotSpeed) > 1e-6 || rangeMax(p.properties?.Rotation) - rangeMin(p.properties?.Rotation) > 1e-6;
    if (lifeFixed && speedFixed && !spin) still++;
  }
  if (particles.length >= 2 && still * 2 > particles.length) add("warning", "vfx-no-variation", root, `${still} of ${particles.length} emitters use one fixed lifetime and speed with no rotation range; particles move in lockstep. Give Lifetime and Speed ranges.`);
  const lumas: number[] = [];
  for (const n of [...particles, ...ribbons, ...meshes]) for (const c of colourKeys(n.properties?.Color)) lumas.push(luma(c));
  if (layers >= 2 && lumas.length >= 2 && Math.max(...lumas) - Math.min(...lumas) < 0.12) add("warning", "vfx-flat-colour", root, "Every layer has nearly the same brightness; give the effect a value hierarchy (a near-white hot core, a saturated body, darker or cooler edges and smoke).");
}

export function analyzeVfx(root: RojoModelNode): VfxQA {
  const issues: VfxIssue[] = [];
  const name = root.name ?? "Vfx";
  const add = (severity: VfxIssue["severity"], code: string, target: string, message: string): void => {
    issues.push({ severity, code, target, message });
  };
  let meta: { loop?: boolean; duration?: number; timeline?: PeakEvent[]; scalability?: Record<string, number> } = {};
  const raw = root.attributes?.RGbloxVfx;
  if (typeof raw === "string") {
    try {
      meta = JSON.parse(raw) as typeof meta;
    } catch {
      add("error", "bad-vfx-metadata", name, "RGbloxVfx attribute is not valid JSON; the player cannot read its timeline.");
    }
  }
  const all: RojoModelNode[] = [];
  const ids = new Set<string>();
  const walk = (n: RojoModelNode): void => {
    all.push(n);
    const id = n.attributes?.Rojo_Id;
    if (typeof id === "string") ids.add(id);
    for (const c of n.children ?? []) walk(c);
  };
  walk(root);
  const emitters = all.filter((n) => n.className === "ParticleEmitter" || n.className === "Beam" || n.className === "Trail");
  const particles = all.filter((n) => n.className === "ParticleEmitter");
  const lights = all.filter((n) => /Light$/.test(n.className));
  const names = new Set(all.map((n) => n.name ?? ""));
  const timeline = meta.timeline ?? [];
  const loop = meta.loop === true;
  const duration = Number(meta.duration ?? 0);

  const peak = estimatePeak(particles, timeline, loop, duration, 1, QUALITY_RANK.high);
  const tierMult = (q: Quality): number => {
    const m = meta.scalability?.[q];
    return typeof m === "number" ? Math.min(1, Math.max(0, m)) : 1;
  };
  const peakByQuality = {
    low: estimatePeak(particles, timeline, loop, duration, tierMult("low"), QUALITY_RANK.low),
    medium: estimatePeak(particles, timeline, loop, duration, tierMult("medium"), QUALITY_RANK.medium),
    high: estimatePeak(particles, timeline, loop, duration, tierMult("high"), QUALITY_RANK.high),
  };
  if (peak > 1200) add("error", "particle-budget", name, `About ${peak} live particles at peak; keep one system under ~400 (mobile) and use scalability tiers.`);
  else if (peak > 400) add("warning", "particle-budget", name, `About ${peak} live particles at peak; fine on desktop, heavy on phones. Lower rate or lifetime, or rely on scalability.`);

  for (const p of particles) {
    const size = seqMax(p.properties?.Size);
    const rate = Number(p.properties?.Rate ?? 0);
    const life = rangeMax(p.properties?.Lifetime);
    const tex = String(p.properties?.Texture ?? "");
    if (size > 8 && rate * life > 20 && Number(p.properties?.LightEmission ?? 0) > 0.3) add("warning", "overdraw-risk", p.name ?? "", `Large (${size} studs), many (${Math.round(rate * life)}) additive particles overlap on screen; this costs fill rate on phones.`);
    if (/rbxassetid:\/\/0$/.test(tex)) add("error", "placeholder-texture", p.name ?? "", "Texture is rbxassetid://0; set a real asset id or a built-in texture name.");
    if (life > 10 && !loop) add("warning", "long-lifetime", p.name ?? "", `Lifetime ${life}s outlives the one-shot system; cleanup waits for the longest particle.`);
    const hasBurst = timeline.some((ev) => ev.type === "burst" && ev.target === p.name);
    const enabledLater = timeline.some((ev) => ev.type === "enable" && ev.target === p.name);
    const squash = seqValues(p.properties?.Squash);
    if (p.properties?.Orientation === "VelocityParallel" && squash.length > 0 && Math.max(...squash) > 0 && Math.min(...squash) >= 0) {
      add("warning", "squash-orientation", p.name ?? "", "Positive Squash squeezes a VelocityParallel particle along its travel; use a negative Squash to stretch it into a streak.");
    }
    if (p.properties?.WindAffectsDrag === true && !(Number(p.properties?.Drag ?? 0) > 0)) {
      add("warning", "wind-without-drag", p.name ?? "", "WindAffectsDrag only applies when Drag is greater than 0; set a Drag (about 0.5-2) so particles follow Workspace.GlobalWind.");
    }
    if (rate <= 0 && !hasBurst) add("warning", "dead-emitter", p.name ?? "", "Rate is 0 and no timeline burst targets this emitter; it never emits.");
    else if (p.properties?.Enabled === false && rate > 0 && !enabledLater && !hasBurst) add("warning", "dead-emitter", p.name ?? "", "Emitter is disabled and nothing enables it.");
  }
  for (const n of all) {
    const tex = String(n.properties?.Texture ?? "");
    if ((n.className === "Beam" || n.className === "Trail") && /rbxassetid:\/\/0$/.test(tex)) add("error", "placeholder-texture", n.name ?? "", "Texture is rbxassetid://0.");
    if (n.className === "Beam" || n.className === "Trail") {
      const t0 = n.attributes?.Rojo_Target_Attachment0;
      const t1 = n.attributes?.Rojo_Target_Attachment1;
      const ok = typeof t0 === "string" && typeof t1 === "string" && ids.has(t0) && ids.has(t1);
      if (!ok) add("error", n.className === "Beam" ? "beam-missing-attachments" : "trail-missing-attachments", n.name ?? "", `${n.className} has no Attachment0/Attachment1 reference; it renders nothing.`);
    }
  }

  const shadowLights = lights.filter((l) => l.properties?.Shadows === true).length;
  if (lights.length > 2 || shadowLights > 0) add("warning", "vfx-light-overload", name, `${lights.length} light(s), ${shadowLights} casting shadows; VFX lights should be <= 2 and never cast shadows.`);
  if (emitters.length > 10) add("warning", "excessive-emitters", name, `${emitters.length} emitters in one system; merge layers or split into two systems.`);
  if (!loop && !(duration > 0)) add("error", "oneshot-never-ends", name, "One-shot system without a positive duration never cleans up; set duration or loop.");
  for (const ev of timeline) {
    if (ev.target && !names.has(ev.target)) add("error", "timeline-unknown-target", ev.target, `Timeline ${ev.type} at ${ev.t}s targets "${ev.target}", which is not in the system.`);
  }
  const scal = meta.scalability;
  if (peak > 250 && !(scal && Number(scal.low ?? 1) < 1)) add("warning", "missing-scalability", name, "Heavy system without a reduced low-quality tier; phones will render every particle.");
  const solid = all.filter((n) => (n === root || n.className === "Part") && (n.properties?.CanCollide !== false || n.properties?.CanQuery !== false || n.properties?.CanTouch !== false));
  for (const n of solid) add("warning", "vfx-collision-waste", n.name ?? "", "VFX parts should set CanCollide, CanQuery and CanTouch to false.");

  lookRules(all, particles, timeline, loop, add);

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;
  // A means no issue at all: one warning (a look problem included) is a B, so a weak effect cannot pass as A.
  const score = Math.max(0, 100 - errors * 20 - warnings * 11);
  return {
    system: name,
    loop,
    duration,
    emitterCount: emitters.length,
    lightCount: lights.length,
    estimatedPeakParticles: peak,
    peakByQuality,
    timelineEvents: timeline.length,
    score,
    grade: score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F",
    issues,
  };
}

/** QA every VFX root (Part with RGbloxVfx) under a node. */
export function analyzeVfxTree(node: RojoModelNode): VfxQA[] {
  if (node.attributes?.RGbloxVfx !== undefined || (node.className === "Part" && (node.children ?? []).some((c) => /ParticleEmitter|Beam|Trail|Attachment/.test(c.className)))) return [analyzeVfx(node)];
  return (node.children ?? []).flatMap((c) => analyzeVfxTree(c));
}
