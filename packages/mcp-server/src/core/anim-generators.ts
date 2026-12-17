import type { Vec3 } from "./model3d.ts";
import {
  R15_JOINT_LIMITS,
  RIG_PROFILES,
  type AnimCategory,
  type AnimLayer,
  type AnimPriority,
  type AnimStyle,
  type ClipSpec,
  type KeyframeSpec,
  type MarkerSpec,
  type PoseEasingDirection,
  type PoseEasingStyle,
  type PoseKey,
  type SemanticJoint,
} from "./anim.ts";

/**
 * Procedural clip generators (ADR-011). Cycles (walk, run, idle, ...) are sampled sine channels with Linear easing,
 * so velocity never stalls at a key; actions are authored as beats (anticipation -> strike -> follow-through ->
 * recovery) whose timing and easing come from the style. All poses use R15 semantics; R6 and custom rigs are mapped
 * by the compiler.
 */

export type GeneratorName =
  | "idle"
  | "walk"
  | "run"
  | "jump"
  | "fall"
  | "land"
  | "climb"
  | "punch"
  | "combo-3"
  | "sword-slash"
  | "sword-sweep"
  | "slap"
  | "throw"
  | "grab"
  | "carry"
  | "block"
  | "hit-react"
  | "knockdown"
  | "wave"
  | "cheer"
  | "dance"
  | "pet-hop"
  | "pet-float"
  | "crouch"
  | "crouch-walk"
  | "roll"
  | "dash"
  | "swim"
  | "sit"
  | "strafe-left"
  | "strafe-right"
  | "walk-back"
  | "kick"
  | "spin-attack"
  | "ground-slam"
  | "cast"
  | "death"
  | "victory";

export type PackName = "locomotion" | "brawler" | "sword-fighter" | "steal-and-slap" | "emotes" | "pet" | "movement-plus" | "martial" | "mage";

export interface GeneratorMeta {
  category: AnimCategory;
  loop: boolean;
  priority: AnimPriority;
  layer: AnimLayer;
  markers: string[];
  description: string;
}

export const ANIM_GENERATORS: Record<GeneratorName, GeneratorMeta> = {
  idle: { category: "locomotion", loop: true, priority: "Idle", layer: "full", markers: [], description: "Breathing idle with arm sway and weight shift (2.6s)." },
  walk: { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: ["Footstep"], description: "Walk cycle with planted feet, hip bob, pelvis/shoulder counter-rotation (1.0s at WalkSpeed ~8-10)." },
  run: { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: ["Footstep"], description: "Run cycle with forward lean, bent elbows and high knee swing (0.66s at WalkSpeed ~16-20)." },
  jump: { category: "locomotion", loop: false, priority: "Movement", layer: "full", markers: ["Launch"], description: "Crouch anticipation, launch extension, airborne tuck." },
  fall: { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: [], description: "Airborne flail loop." },
  land: { category: "locomotion", loop: false, priority: "Movement", layer: "full", markers: ["Land"], description: "Impact crouch and recovery." },
  climb: { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: [], description: "Ladder/truss climb with alternating reach." },
  punch: { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Hit"], description: "Right cross from guard: coil, hip-driven strike, overshoot, recovery." },
  "combo-3": { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Hit1", "Hit2", "Hit3"], description: "Jab, cross, uppercut with one marker per hit (montage sections)." },
  "sword-slash": { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["TrailOn", "Hit", "TrailOff"], description: "One-handed overhead diagonal slash with trail markers for weapon VFX." },
  "sword-sweep": { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["TrailOn", "Hit", "TrailOff"], description: "Continuous horizontal sword sweep from a coil (AF-VFX-01 timing): release, chest-height sweep, follow-through contact, recovery to a low guard." },
  slap: { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Hit"], description: "Big open-hand wind-up and horizontal slap across the body." },
  throw: { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Release"], description: "Overhand throw with step, torso drive and release marker." },
  grab: { category: "interaction", loop: false, priority: "Action", layer: "full", markers: ["Grab"], description: "Lunge, two-hand reach (Grab marker), pull to chest; ends in hold." },
  carry: { category: "interaction", loop: true, priority: "Action", layer: "upper", markers: [], description: "Upper-body loop holding an object overhead; layers over walk/run." },
  block: { category: "combat", loop: true, priority: "Action", layer: "full", markers: [], description: "Braced guard with crossed forearms and tension tremble." },
  "hit-react": { category: "combat", loop: false, priority: "Action2", layer: "full", markers: [], description: "Flinch back from a hit and recover." },
  knockdown: { category: "combat", loop: false, priority: "Action2", layer: "full", markers: ["Ground"], description: "Knocked onto the back, beat on the ground, sit-up and stand." },
  wave: { category: "emote", loop: false, priority: "Action", layer: "upper", markers: [], description: "Friendly overhead wave; layers over locomotion." },
  cheer: { category: "emote", loop: false, priority: "Action", layer: "full", markers: ["Peak"], description: "Crouch, jump with arms up in a V, land." },
  dance: { category: "emote", loop: true, priority: "Action", layer: "full", markers: [], description: "Two-beat groove: bounce on the beat, hip sway, arm pumps." },
  "pet-hop": { category: "creature", loop: true, priority: "Movement", layer: "full", markers: [], description: "Cartoon hop for pets and creatures (root + head; limbs if mapped)." },
  "pet-float": { category: "creature", loop: true, priority: "Idle", layer: "full", markers: [], description: "Hover bob with lagging head and flapping limbs/wings." },
  crouch: { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: [], description: "Crouched idle: deep knees with feet planted, low torso, slow breathing (2.0s)." },
  "crouch-walk": { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: ["Footstep"], description: "Sneak in a deep crouch with short, soft steps (1.2s at about half WalkSpeed)." },
  roll: { category: "interaction", loop: false, priority: "Action", layer: "full", markers: ["Land"], description: "Forward dodge roll: dip, dive, tucked full turn in quarter keys, land in a crouch (Land). Stays in place: move the character in gameplay." },
  dash: { category: "interaction", loop: false, priority: "Action", layer: "full", markers: ["Burst"], description: "Burst dash: low lunge with arms swept back (Burst marker for the trail and sound), then recover." },
  swim: { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: ["Stroke"], description: "Front crawl: body level, alternating strokes with body roll and a flutter kick (Stroke marker per hand, 1.6s)." },
  sit: { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: [], description: "Seated with hands on the thighs and slow breathing, for Seat and VehicleSeat (Humanoid Seated state)." },
  "strafe-left": { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: ["Footstep"], description: "Side-step to the left while facing forward, for shift-lock and shooter cameras (0.9s at WalkSpeed)." },
  "strafe-right": { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: ["Footstep"], description: "Side-step to the right while facing forward, for shift-lock and shooter cameras (0.9s at WalkSpeed)." },
  "walk-back": { category: "locomotion", loop: true, priority: "Movement", layer: "full", markers: ["Footstep"], description: "Backpedal: the walk cycle run backwards with shorter strides, toes landing first (1.0s at WalkSpeed)." },
  kick: { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Hit"], description: "Rear-leg front kick: chamber the knee over a dipping support leg, snap out (Hit), re-chamber, set down." },
  "spin-attack": { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Hit"], description: "Spinning sweep: coil the other way, one full turn in quarter keys with the arm out (Hit mid-turn), recover." },
  "ground-slam": { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Slam"], description: "Leap with both fists overhead and slam into a deep crouch (Slam marker for area damage and the shockwave)." },
  cast: { category: "combat", loop: false, priority: "Action", layer: "full", markers: ["Charge", "Release"], description: "Spellcast: gather energy at the hip (Charge marker), thrust both palms forward (Release marker for the projectile)." },
  death: { category: "combat", loop: false, priority: "Action2", layer: "full", markers: ["Ground", "Hold"], description: "Stagger, knees buckle, fall forward (Ground) and stay down: AnimGraph freezes the clip at Hold. Needs Humanoid.BreakJointsOnDeath = false." },
  victory: { category: "emote", loop: false, priority: "Action", layer: "full", markers: ["Peak"], description: "Victory: double fist pump (Peak marker) into a hand-on-hip pose." },
};

export const ANIM_PACKS: Record<PackName, { description: string; clips: GeneratorName[] }> = {
  locomotion: { description: "Full movement set for an AnimGraph locomotion state machine.", clips: ["idle", "walk", "run", "jump", "fall", "land", "climb"] },
  brawler: { description: "Fist fighting: punch, 3-hit combo, block, reactions.", clips: ["punch", "combo-3", "block", "hit-react", "knockdown"] },
  "sword-fighter": { description: "One-handed sword: slash with trail markers, block, reactions.", clips: ["sword-slash", "block", "hit-react", "knockdown"] },
  "steal-and-slap": { description: "Steal/slap party games: slap, grab, carry overhead, throw, reactions.", clips: ["slap", "grab", "carry", "throw", "hit-react", "knockdown"] },
  emotes: { description: "Social emotes.", clips: ["wave", "cheer", "dance"] },
  pet: { description: "Pets and creatures on custom rigs.", clips: ["pet-hop", "pet-float"] },
  "movement-plus": {
    description: "More AnimGraph movement: crouch and sneak, strafes and backpedal (shift-lock, shooter cameras), swim, sit, and roll and dash actions.",
    clips: ["crouch", "crouch-walk", "strafe-left", "strafe-right", "walk-back", "swim", "sit", "roll", "dash"],
  },
  martial: { description: "Martial arts: front kick, spin attack, ground slam, block, reactions and death.", clips: ["kick", "spin-attack", "ground-slam", "block", "hit-react", "death"] },
  mage: { description: "Spellcaster: cast with Charge and Release markers, reactions, death and a victory pose.", clips: ["cast", "hit-react", "death", "victory"] },
};

export interface GeneratorParams {
  style?: AnimStyle;
  speed?: number;
  intensity?: number;
  mirror?: boolean;
  layer?: AnimLayer;
  loop?: boolean;
  priority?: AnimPriority;
  name?: string;
}

type P = Partial<Record<SemanticJoint, PoseKey>>;
type Ease = [PoseEasingStyle, PoseEasingDirection];

interface StyleTiming {
  a: number; // anticipation
  s: number; // strike
  hold: number; // impact hold (0 = none)
  f: number; // follow-through
  r: number; // recovery
  into: Ease; // ease into a strike (accelerate)
  out: Ease; // ease out of an impact (decelerate)
  settle: Ease; // general in/out
  recover: Ease;
}

const STYLES: Record<AnimStyle, StyleTiming> = {
  smooth: { a: 0.26, s: 0.12, hold: 0, f: 0.12, r: 0.34, into: ["CubicV2", "In"], out: ["CubicV2", "Out"], settle: ["CubicV2", "InOut"], recover: ["CubicV2", "InOut"] },
  snappy: { a: 0.2, s: 0.06, hold: 0.07, f: 0.08, r: 0.26, into: ["CubicV2", "In"], out: ["CubicV2", "Out"], settle: ["CubicV2", "InOut"], recover: ["CubicV2", "Out"] },
  weighty: { a: 0.42, s: 0.15, hold: 0.04, f: 0.2, r: 0.5, into: ["CubicV2", "In"], out: ["CubicV2", "Out"], settle: ["CubicV2", "InOut"], recover: ["CubicV2", "InOut"] },
};

function rot(x: number, y = 0, z = 0): PoseKey {
  return { rot: [x, y, z] };
}

/** Same rotation for the right side and its mirror on the left (Y and Z negate). */
function pair(joint: "upperArm" | "lowerArm" | "hand" | "upperLeg" | "lowerLeg" | "foot", x: number, y = 0, z = 0): P {
  return { [`${joint}.R`]: rot(x, y, z), [`${joint}.L`]: rot(x, -y, -z) } as P;
}

function merge(...ps: P[]): P {
  return Object.assign({}, ...ps) as P;
}

// ---------------------------------------------------------------------------------------------------------------
// Builders

interface Beat {
  dur: number;
  poses: P;
  ease?: Ease;
  markers?: string[];
  ground?: boolean;
  name?: string;
}

/** Beats -> keyframes. Joints keyed anywhere get a rest key at t=0 (and at the end when endRest) if missing. */
function fromBeats(beats: Beat[], opts: { endRest?: boolean } = {}): { keyframes: KeyframeSpec[]; markers: MarkerSpec[] } {
  const used = new Set<string>();
  for (const b of beats) for (const j of Object.keys(b.poses)) used.add(j);
  let t = 0;
  const keyframes: KeyframeSpec[] = [];
  const markers: MarkerSpec[] = [];
  beats.forEach((b, i) => {
    t += i === 0 ? 0 : b.dur;
    const poses: Record<string, PoseKey> = { ...(b.poses as Record<string, PoseKey>) };
    if (i === 0 || (opts.endRest && i === beats.length - 1)) {
      for (const j of used) if (!poses[j]) poses[j] = { rot: [0, 0, 0], ...(j === "root" ? { pos: [0, 0, 0] as Vec3 } : {}) };
    }
    const ez = b.ease ?? ["CubicV2", "InOut"];
    keyframes.push({ t, poses, easing: ez[0], direction: ez[1], ...(b.ground ? { ground: true } : {}), ...(b.name ? { name: b.name } : {}) });
    for (const m of b.markers ?? []) markers.push({ t, name: m });
  });
  return { keyframes, markers };
}

/** Sample periodic channels at `samples` keys over `period` with Linear easing; the last key equals the first. */
function cycle(period: number, samples: number, fn: (phi: number) => P, ground = false): KeyframeSpec[] {
  const keys: KeyframeSpec[] = [];
  const first = fn(0);
  for (let i = 0; i <= samples; i++) {
    const phi = (2 * Math.PI * i) / samples;
    keys.push({ t: (period * i) / samples, poses: (i === samples ? first : fn(phi)) as Record<string, PoseKey>, easing: "Linear", direction: "In", ...(ground ? { ground: true } : {}) });
  }
  return keys;
}

const S = Math.sin;
const C = Math.cos;
const pos = (n: number): number => Math.max(0, n);

const RELAX: P = merge(pair("upperArm", 0, 0, 4), pair("lowerArm", 8));

// ---------------------------------------------------------------------------------------------------------------
// Generators (R15 semantics, right-handed)

function idle(): Pick<ClipSpec, "keyframes" | "markers"> {
  return {
    keyframes: cycle(2.6, 8, (p) => ({
      root: { rot: [0, 0, 1.2 * S(p)], pos: [0, 0.015 * S(p), 0] },
      chest: rot(-1 + 1.6 * S(p)),
      head: rot(1 - 1.2 * S(p), 0, -0.8 * S(p)),
      "upperArm.R": rot(2 + 1.2 * S(p + 0.6), 0, 5 + 1.5 * S(p)),
      "upperArm.L": rot(2 + 1.2 * S(p + 0.9), 0, -5 - 1.5 * S(p)),
      "lowerArm.R": rot(9 + 2.5 * S(p + 0.4)),
      "lowerArm.L": rot(9 + 2.5 * S(p + 0.7)),
    })),
  };
}

interface GaitParams {
  thigh: number;
  bias: number;
  knee: number;
  kneeStance: number;
  foot: number;
  arm: number;
  elbow: number;
  elbowSwing: number;
  lean: number;
  yaw: number;
  bob: number;
}

/** Pose of a gait at phase p: each thigh swings forward through the swing phase while its knee flexes. */
function gaitPose(k: GaitParams): (p: number) => P {
  return (p) => {
    const side = (ph: number): { thigh: number; knee: number; foot: number } => ({
      thigh: k.thigh * S(ph) + k.bias,
      knee: -(k.kneeStance + k.knee * pos(C(ph)) ** 2),
      foot: k.foot * S(ph) - k.foot * 0.2,
    });
    const r = side(p);
    const l = side(p + Math.PI);
    return {
      root: { rot: [0, k.yaw * S(p), 0], pos: [0, k.bob * C(2 * p), 0] },
      chest: rot(k.lean + 1.5 * C(2 * p), -1.8 * k.yaw * S(p)),
      head: rot(-k.lean * 0.7, 0.8 * k.yaw * S(p)),
      "upperLeg.R": rot(r.thigh),
      "lowerLeg.R": rot(r.knee),
      "foot.R": rot(r.foot),
      "upperLeg.L": rot(l.thigh),
      "lowerLeg.L": rot(l.knee),
      "foot.L": rot(l.foot),
      "upperArm.R": rot(-k.arm * S(p) + k.elbow * 0.08, 0, 5),
      "upperArm.L": rot(k.arm * S(p) + k.elbow * 0.08, 0, -5),
      "lowerArm.R": rot(k.elbow + k.elbowSwing * pos(-S(p))),
      "lowerArm.L": rot(k.elbow + k.elbowSwing * pos(S(p))),
    };
  };
}

function gait(period: number, k: GaitParams): KeyframeSpec[] {
  return cycle(period, 8, gaitPose(k), true);
}

/** Foot contacts of a gait cycle: each thigh swings furthest forward (heel strike) a quarter period apart from rest. */
function footsteps(period: number): MarkerSpec[] {
  return [
    { t: period / 4, name: "Footstep", value: "R" },
    { t: (3 * period) / 4, name: "Footstep", value: "L" },
  ];
}

function walk(): Pick<ClipSpec, "keyframes" | "markers"> {
  return { keyframes: gait(1.0, { thigh: 24, bias: 3, knee: 40, kneeStance: 6, foot: 14, arm: 20, elbow: 12, elbowSwing: 14, lean: -3, yaw: 5, bob: 0.03 }), markers: footsteps(1.0) };
}

function run(): Pick<ClipSpec, "keyframes" | "markers"> {
  return { keyframes: gait(0.66, { thigh: 40, bias: 12, knee: 80, kneeStance: 18, foot: 20, arm: 42, elbow: 78, elbowSwing: 18, lean: -12, yaw: 8, bob: 0.08 }), markers: footsteps(0.66) };
}

function climb(): Pick<ClipSpec, "keyframes" | "markers"> {
  return {
    keyframes: cycle(1.0, 8, (p) => ({
      root: { rot: [0, 0, 0], pos: [0, 0.08 * S(2 * p), 0] },
      chest: rot(-6, 4 * S(p)),
      head: rot(10),
      "upperArm.R": rot(150 + 22 * S(p), 0, 12),
      "lowerArm.R": rot(34 - 24 * S(p)),
      "upperArm.L": rot(150 - 22 * S(p), 0, -12),
      "lowerArm.L": rot(34 + 24 * S(p)),
      "upperLeg.R": rot(32 + 30 * S(p + Math.PI), 0, 6),
      "lowerLeg.R": rot(-(28 + 42 * pos(S(p + Math.PI)))),
      "upperLeg.L": rot(32 + 30 * S(p), 0, -6),
      "lowerLeg.L": rot(-(28 + 42 * pos(S(p)))),
      "foot.R": rot(10),
      "foot.L": rot(10),
    })),
  };
}

function fall(): Pick<ClipSpec, "keyframes" | "markers"> {
  return {
    keyframes: cycle(0.9, 8, (p) => ({
      chest: rot(6 + 2 * S(2 * p)),
      head: rot(10, 0, 3 * S(p)),
      "upperArm.R": rot(110 + 14 * S(p), 0, 48 + 10 * S(p + 1.2)),
      "upperArm.L": rot(110 + 14 * S(p + Math.PI), 0, -48 - 10 * S(p + 1.2 + Math.PI)),
      "lowerArm.R": rot(30 + 12 * S(p)),
      "lowerArm.L": rot(30 + 12 * S(p + Math.PI)),
      "upperLeg.R": rot(18 + 12 * S(p + Math.PI / 2)),
      "lowerLeg.R": rot(-(32 + 14 * S(p))),
      "upperLeg.L": rot(18 + 12 * S(p + Math.PI / 2 + Math.PI)),
      "lowerLeg.L": rot(-(32 + 14 * S(p + Math.PI))),
    })),
  };
}

function jump(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  return fromBeats([
    { dur: 0, poses: RELAX, ease: t.settle },
    { dur: 0.12 * (t.a / 0.26), poses: merge(pair("upperLeg", 35), pair("lowerLeg", -62), pair("foot", 27), { chest: rot(-14), head: rot(6) }, pair("upperArm", -35, 0, 12), pair("lowerArm", 20)), ease: t.into, ground: true },
    { dur: 0.1, poses: merge(pair("upperLeg", -4), pair("lowerLeg", -2), pair("foot", -25), { chest: rot(4), head: rot(4), root: { pos: [0, 0.25, 0] } }, pair("upperArm", 130, 0, 18), pair("lowerArm", 15)), ease: t.out, markers: ["Launch"] },
    { dur: 0.33, poses: merge(pair("upperLeg", 28), pair("lowerLeg", -48), pair("foot", -10), { chest: rot(-4), head: rot(2), root: { pos: [0, 0, 0] } }, pair("upperArm", 95, 0, 30), pair("lowerArm", 30)), ease: t.settle },
  ]);
}

function land(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  return fromBeats(
    [
      { dur: 0, poses: merge(pair("upperLeg", 20), pair("lowerLeg", -30), pair("upperArm", 60, 0, 30), pair("lowerArm", 25), { chest: rot(0), head: rot(4) }), ease: t.out },
      { dur: 0.07, poses: merge(pair("upperLeg", 42), pair("lowerLeg", -78), pair("foot", 32), { chest: rot(-18), head: rot(-6) }, pair("upperArm", 25, 0, 40), pair("lowerArm", 30)), ease: t.recover, ground: true, markers: ["Land"] },
      { dur: 0.38 * (t.r / 0.34), poses: merge(RELAX, pair("upperLeg", 0), pair("lowerLeg", 0), pair("foot", 0), { chest: rot(0), head: rot(0), root: { pos: [0, 0, 0] } }), ease: t.settle },
    ],
    { endRest: true },
  );
}

const GUARD: P = merge(
  { chest: rot(0), head: rot(-3), root: { rot: [0, 0, 0], pos: [0, 0, 0] } },
  { "upperArm.R": rot(40, 0, 14), "lowerArm.R": rot(110), "upperArm.L": rot(45, 0, -14), "lowerArm.L": rot(110) },
  { "upperLeg.R": rot(-8, 0, 4), "lowerLeg.R": rot(-12), "upperLeg.L": rot(14, 0, -4), "lowerLeg.L": rot(-14) },
);

function strikeBeats(t: StyleTiming, windup: P, strike: P, follow: P, markers: string[], scaleA = 1, scaleS = 1): Beat[] {
  const out: Beat[] = [
    { dur: t.a * scaleA, poses: windup, ease: t.into, ground: true },
    { dur: t.s * scaleS, poses: strike, ease: t.out, markers, ground: true },
    { dur: t.f, poses: follow, ease: t.hold > 0 ? ["Constant", "In"] : t.settle, ground: true },
  ];
  if (t.hold > 0) out.push({ dur: t.hold, poses: follow, ease: t.settle, ground: true });
  return out;
}

function punch(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  return fromBeats([
    { dur: 0, poses: GUARD, ease: t.settle, ground: true },
    ...strikeBeats(
      t,
      merge(GUARD, { chest: rot(0, -16), root: { rot: [0, -8, 0] }, "upperArm.R": rot(30, 0, 22), "lowerArm.R": rot(128), "lowerLeg.R": rot(-22), "lowerLeg.L": rot(-22), "upperLeg.L": rot(18, 0, -4) }),
      merge(GUARD, { chest: rot(-6, 26), root: { rot: [0, 12, 0] }, head: rot(-6, -24), "upperArm.R": rot(88, 0, 2), "lowerArm.R": rot(6), "upperArm.L": rot(38, 0, -18), "lowerArm.L": rot(118), "upperLeg.R": rot(-14, 0, 4), "lowerLeg.R": rot(-8), "upperLeg.L": rot(20, 0, -4), "lowerLeg.L": rot(-24) }),
      merge(GUARD, { chest: rot(-8, 30), root: { rot: [0, 13, 0] }, head: rot(-6, -26), "upperArm.R": rot(90, 0, 0), "lowerArm.R": rot(10), "upperArm.L": rot(38, 0, -18), "lowerArm.L": rot(118), "upperLeg.R": rot(-14, 0, 4), "lowerLeg.R": rot(-8), "upperLeg.L": rot(20, 0, -4), "lowerLeg.L": rot(-24) }),
      ["Hit"],
    ),
    { dur: t.r, poses: GUARD, ease: t.settle, ground: true },
  ]);
}

function combo3(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const jabWind = merge(GUARD, { chest: rot(0, 8), "upperArm.L": rot(34, 0, -20), "lowerArm.L": rot(125) });
  const jabHit = merge(GUARD, { chest: rot(-4, -14), head: rot(-4, 10), "upperArm.L": rot(88, 0, -2), "lowerArm.L": rot(6) });
  const crossWind = merge(GUARD, { chest: rot(0, -14), root: { rot: [0, -6, 0] }, "upperArm.R": rot(32, 0, 20), "lowerArm.R": rot(128), "upperArm.L": rot(42, 0, -14), "lowerArm.L": rot(112) });
  const crossHit = merge(GUARD, { chest: rot(-6, 26), root: { rot: [0, 10, 0] }, head: rot(-6, -22), "upperArm.R": rot(88, 0, 2), "lowerArm.R": rot(6), "upperArm.L": rot(40, 0, -18), "lowerArm.L": rot(118) });
  const upperWind = merge(GUARD, { chest: rot(4, -6), "upperArm.R": rot(10, 0, 16), "lowerArm.R": rot(120), "upperLeg.R": rot(20, 0, 4), "lowerLeg.R": rot(-40), "upperLeg.L": rot(26, 0, -4), "lowerLeg.L": rot(-44) });
  const upperHit = merge(GUARD, { chest: rot(6, 18), head: rot(8, -12), "upperArm.R": rot(150, 0, 8), "lowerArm.R": rot(60), "upperLeg.R": rot(-6, 0, 4), "lowerLeg.R": rot(-4), "upperLeg.L": rot(10, 0, -4), "lowerLeg.L": rot(-8) });
  return fromBeats([
    { dur: 0, poses: GUARD, ease: t.settle, ground: true },
    { dur: t.a * 0.5, poses: jabWind, ease: t.into, ground: true },
    { dur: t.s, poses: jabHit, ease: t.out, markers: ["Hit1"], ground: true },
    { dur: t.a * 0.6, poses: crossWind, ease: t.into, ground: true },
    { dur: t.s, poses: crossHit, ease: t.out, markers: ["Hit2"], ground: true },
    { dur: t.a * 0.8, poses: upperWind, ease: t.into, ground: true },
    { dur: t.s * 1.2, poses: upperHit, ease: t.out, markers: ["Hit3"], ground: true },
    { dur: t.f + t.hold, poses: merge(upperHit, { "upperArm.R": rot(155, 0, 6), chest: rot(8, 20) }), ease: t.settle, ground: true },
    { dur: t.r * 1.2, poses: GUARD, ease: t.settle, ground: true },
  ]);
}

function swordSlash(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const ready = merge(RELAX, { "upperArm.R": rot(40, 0, 10), "lowerArm.R": rot(60), "hand.R": rot(-20), "upperArm.L": rot(30, 0, -12), "lowerArm.L": rot(40), chest: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperLeg", 6), pair("lowerLeg", -10));
  return fromBeats([
    { dur: 0, poses: ready, ease: t.settle, ground: true },
    ...strikeBeats(
      t,
      merge(ready, { chest: rot(6, -22), root: { rot: [0, -8, 0] }, "upperArm.R": rot(155, 0, 35), "lowerArm.R": rot(70), "hand.R": rot(10), "upperArm.L": rot(40, 0, -25), "lowerArm.L": rot(50) }),
      merge(ready, { chest: rot(-14, 28), root: { rot: [0, 10, 0] }, head: rot(-6, -18), "upperArm.R": rot(55, 0, -28), "lowerArm.R": rot(12), "hand.R": rot(-10), "upperArm.L": rot(20, 0, -30), "lowerArm.L": rot(30), "upperLeg.L": rot(22), "lowerLeg.L": rot(-22), "upperLeg.R": rot(-10), "lowerLeg.R": rot(-14) }),
      merge(ready, { chest: rot(-18, 36), root: { rot: [0, 12, 0] }, head: rot(-6, -22), "upperArm.R": rot(25, 0, -48), "lowerArm.R": rot(20), "hand.R": rot(-15), "upperArm.L": rot(15, 0, -32), "lowerArm.L": rot(30), "upperLeg.L": rot(22), "lowerLeg.L": rot(-22), "upperLeg.R": rot(-10), "lowerLeg.R": rot(-14) }),
      ["Hit"],
      1,
      1.2,
    ).map((b, i) => (i === 0 ? { ...b, markers: ["TrailOn"] } : i === 2 ? { ...b, markers: ["TrailOff"] } : b)),
    { dur: t.r * 1.2, poses: ready, ease: t.settle, ground: true },
  ]);
}

/**
 * A continuous horizontal sweep, timed to the Kinetic Arc spec at the smooth style (other styles scale it): coil with
 * the blade back across the body (0), release across the front arc (0.14, TrailOn), the main sweep at chest height
 * (0.2), the follow-through contact with the arms extended to the far side (0.24, Hit; never a thrust), deceleration
 * (0.3, TrailOff), and a low guard by 0.95. Torso and root keep turning the same way throughout.
 */
function swordSweep(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const k = (t.a + t.s + t.f + t.r) / 0.84;
  const ready = merge(RELAX, { "upperArm.R": rot(40, 0, 10), "lowerArm.R": rot(60), "hand.R": rot(-20), "upperArm.L": rot(30, 0, -12), "lowerArm.L": rot(40), chest: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperLeg", 6), pair("lowerLeg", -10));
  const stance = { "upperLeg.L": rot(20), "lowerLeg.L": rot(-22), "upperLeg.R": rot(-8), "lowerLeg.R": rot(-16) };
  return fromBeats([
    { dur: 0, poses: merge(ready, stance, { chest: rot(4, 38), root: { rot: [0, 14, 0] }, head: rot(0, -24), "upperArm.R": rot(48, 0, -38), "lowerArm.R": rot(40), "hand.R": rot(-84), "upperArm.L": rot(42, 0, -38), "lowerArm.L": rot(80) }), ease: t.into, ground: true },
    { dur: 0.14 * k, poses: merge(ready, stance, { chest: rot(0, 14), root: { rot: [0, 6, 0] }, head: rot(0, -10), "upperArm.R": rot(60, 0, -30), "lowerArm.R": rot(20), "hand.R": rot(-78), "upperArm.L": rot(40, 0, -30), "lowerArm.L": rot(60) }), ease: t.into, markers: ["TrailOn"], ground: true },
    { dur: 0.06 * k, poses: merge(ready, stance, { chest: rot(-4, -24), root: { rot: [0, -10, 0] }, head: rot(-4, 10), "upperArm.R": rot(64, 0, 30), "lowerArm.R": rot(8), "hand.R": rot(-72), "upperArm.L": rot(34, 0, -36), "lowerArm.L": rot(40) }), ease: ["Linear", "In"], ground: true },
    { dur: 0.04 * k, poses: merge(ready, stance, { chest: rot(-6, -48), root: { rot: [0, -18, 0] }, head: rot(-4, 20), "upperArm.R": rot(36, 0, 70), "lowerArm.R": rot(6), "hand.R": rot(-72), "upperArm.L": rot(30, 0, -48), "lowerArm.L": rot(24) }), ease: ["Linear", "In"], markers: ["Hit"], ground: true },
    { dur: 0.06 * k, poses: merge(ready, stance, { chest: rot(-6, -56), root: { rot: [0, -21, 0] }, head: rot(-4, 22), "upperArm.R": rot(0, 0, 86), "lowerArm.R": rot(10), "hand.R": rot(-78), "upperArm.L": rot(28, 0, -50), "lowerArm.L": rot(26) }), ease: t.out, markers: ["TrailOff"], ground: true },
    { dur: 0.25 * k, poses: merge(ready, stance, { chest: rot(-2, -30), root: { rot: [0, -12, 0] }, head: rot(-2, 14), "upperArm.R": rot(-20, 0, 78), "lowerArm.R": rot(30), "hand.R": rot(-84), "upperArm.L": rot(32, 0, -36), "lowerArm.L": rot(40) }), ease: t.settle, ground: true },
    { dur: 0.4 * k, poses: merge(ready, pair("upperLeg", 14), pair("lowerLeg", -26), { chest: rot(8, -10), root: { rot: [0, -4, 0] }, "upperArm.R": rot(-4, 0, 2), "lowerArm.R": rot(45), "hand.R": rot(-84), "upperArm.L": rot(34, 0, -16), "lowerArm.L": rot(52) }), ease: t.recover, ground: true },
  ]);
}

function slap(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const ready = merge(RELAX, { chest: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] }, head: rot(0) }, pair("upperLeg", 4), pair("lowerLeg", -8));
  return fromBeats(
    [
      { dur: 0, poses: ready, ease: t.settle, ground: true },
      ...strikeBeats(
        t,
        merge(ready, { chest: rot(2, -28), root: { rot: [0, -10, 0] }, head: rot(0, 14), "upperArm.R": rot(20, -35, 80), "lowerArm.R": rot(25), "hand.R": rot(0, 0, 12), "upperArm.L": rot(25, 0, -20), "lowerArm.L": rot(30) }),
        merge(ready, { chest: rot(-6, 30), root: { rot: [0, 12, 0] }, head: rot(-4, -20), "upperArm.R": rot(85, 0, -15), "lowerArm.R": rot(8), "hand.R": rot(0, 0, -10), "upperArm.L": rot(10, 0, -25), "lowerArm.L": rot(20), "upperLeg.L": rot(16), "lowerLeg.L": rot(-18), "upperLeg.R": rot(-10), "lowerLeg.R": rot(-10) }),
        merge(ready, { chest: rot(-8, 40), root: { rot: [0, 14, 0] }, head: rot(-4, -26), "upperArm.R": rot(75, 0, -40), "lowerArm.R": rot(20), "hand.R": rot(0, 0, -16), "upperArm.L": rot(5, 0, -28), "lowerArm.L": rot(20), "upperLeg.L": rot(16), "lowerLeg.L": rot(-18), "upperLeg.R": rot(-10), "lowerLeg.R": rot(-10) }),
        ["Hit"],
        1.2,
        1,
      ),
      { dur: t.r * 1.2, poses: ready, ease: t.settle, ground: true },
    ],
    { endRest: true },
  );
}

function throwClip(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const ready = merge(RELAX, { chest: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperLeg", 0), pair("lowerLeg", -6));
  return fromBeats(
    [
      { dur: 0, poses: ready, ease: t.settle, ground: true },
      { dur: t.a * 1.3, poses: merge(ready, { chest: rot(8, -30), root: { rot: [0, -12, 0] }, "upperArm.R": rot(20, -40, 95), "lowerArm.R": rot(95), "upperArm.L": rot(70, 0, -20), "lowerArm.L": rot(20), "upperLeg.L": rot(28), "lowerLeg.L": rot(-14), "upperLeg.R": rot(-10), "lowerLeg.R": rot(-20) }), ease: t.into, ground: true },
      { dur: t.s * 1.2, poses: merge(ready, { chest: rot(-16, 22), root: { rot: [0, 10, 0] }, head: rot(-4, -14), "upperArm.R": rot(150, 0, 25), "lowerArm.R": rot(15), "upperArm.L": rot(20, 0, -30), "lowerArm.L": rot(60), "upperLeg.L": rot(30), "lowerLeg.L": rot(-26), "upperLeg.R": rot(-14), "lowerLeg.R": rot(-12) }), ease: t.out, markers: ["Release"], ground: true },
      { dur: t.f * 1.5, poses: merge(ready, { chest: rot(-26, 30), root: { rot: [0, 12, 0] }, head: rot(-2, -18), "upperArm.R": rot(70, 0, -10), "lowerArm.R": rot(25), "upperArm.L": rot(-10, 0, -20), "lowerArm.L": rot(30), "upperLeg.L": rot(30), "lowerLeg.L": rot(-30), "upperLeg.R": rot(10), "lowerLeg.R": rot(-30) }), ease: t.settle, ground: true },
      { dur: t.r * 1.3, poses: ready, ease: t.settle, ground: true },
    ],
    { endRest: true },
  );
}

function grab(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const ready = merge(RELAX, { chest: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperLeg", 2), pair("lowerLeg", -6), pair("hand", 0));
  const hold = merge(ready, pair("upperArm", 45, 0, 16), pair("lowerArm", 100), pair("hand", 0));
  return fromBeats([
    { dur: 0, poses: ready, ease: t.settle, ground: true },
    { dur: t.a * 0.8, poses: merge(ready, { chest: rot(4) }, pair("upperArm", 20, 0, 10), pair("lowerArm", 40), pair("upperLeg", 12), pair("lowerLeg", -24)), ease: t.into, ground: true },
    { dur: t.s * 1.6, poses: merge(ready, { chest: rot(-22), head: rot(10) }, pair("upperArm", 85, 0, 6), pair("lowerArm", 8), pair("hand", -10), { "upperLeg.L": rot(25), "lowerLeg.L": rot(-20), "upperLeg.R": rot(-8), "lowerLeg.R": rot(-10) }), ease: t.out, markers: ["Grab"], ground: true },
    { dur: t.f * 2, poses: merge(ready, { chest: rot(-4) }, pair("upperArm", 55, 0, 18), pair("lowerArm", 105), pair("hand", 0)), ease: t.settle, ground: true },
    { dur: t.r, poses: hold, ease: t.settle, ground: true },
  ]);
}

function carry(): Pick<ClipSpec, "keyframes" | "markers"> {
  return {
    keyframes: cycle(1.4, 8, (p) => ({
      chest: rot(3 + 1.5 * S(p), 0, 1.5 * S(p)),
      head: rot(6 - 1 * S(p)),
      "upperArm.R": rot(168 + 3 * S(p), 0, 14),
      "upperArm.L": rot(168 + 3 * S(p), 0, -14),
      "lowerArm.R": rot(22 + 4 * S(p + 0.5)),
      "lowerArm.L": rot(22 + 4 * S(p + 0.5)),
    })),
  };
}

function block(): Pick<ClipSpec, "keyframes" | "markers"> {
  return {
    keyframes: cycle(
      0.9,
      6,
      (p) => ({
        root: { rot: [0, 0, 0], pos: [0, 0, 0] },
        chest: rot(-10 + 1.5 * S(p)),
        head: rot(-12 + S(p)),
        "upperArm.R": rot(78 + 2 * S(p), 0, -18),
        "lowerArm.R": rot(118),
        "upperArm.L": rot(82 + 2 * S(p + 1), 0, 18),
        "lowerArm.L": rot(112),
        "upperLeg.R": rot(-10, 0, 6),
        "lowerLeg.R": rot(-22),
        "upperLeg.L": rot(16, 0, -6),
        "lowerLeg.L": rot(-22),
      }),
      true,
    ),
  };
}

function hitReact(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  return fromBeats(
    [
      { dur: 0, poses: { chest: rot(0), head: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, ease: ["CubicV2", "Out"] },
      { dur: 0.08, poses: merge({ chest: rot(14, 0, 6), head: rot(18, 8), root: { rot: [6, 0, 0], pos: [0, 0, 0.25] } }, pair("upperArm", -20, 0, 40), pair("lowerArm", 30)), ease: t.settle },
      { dur: 0.12, poses: merge({ chest: rot(10, 0, 4), head: rot(6, 4), root: { rot: [4, 0, 0], pos: [0, 0, 0.2] } }, pair("upperArm", -10, 0, 25), pair("lowerArm", 20)), ease: t.recover },
      { dur: 0.35 * (t.r / 0.34), poses: merge({ chest: rot(0), head: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperArm", 0), pair("lowerArm", 0)), ease: t.settle },
    ],
    { endRest: true },
  );
}

function knockdown(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  return fromBeats(
    [
      { dur: 0, poses: { chest: rot(0), head: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, ease: ["CubicV2", "Out"] },
      { dur: 0.1, poses: merge({ chest: rot(16), head: rot(20), root: { rot: [10, 0, 0], pos: [0, 0, 0.3] } }, pair("upperArm", -30, 0, 50), pair("lowerArm", 20)), ease: ["CubicV2", "In"] },
      { dur: 0.45, poses: merge({ chest: rot(4), head: rot(-15), root: { rot: [82, 0, 0], pos: [0, -2.2, 1.6] } }, pair("upperArm", -10, 0, 70), pair("lowerArm", 10), pair("upperLeg", 18), pair("lowerLeg", -8)), ease: ["Bounce", "Out"], markers: ["Ground"] },
      { dur: 0.5, poses: merge({ chest: rot(2), head: rot(-10), root: { rot: [86, 0, 0], pos: [0, -2.3, 1.7] } }, pair("upperArm", -5, 0, 75), pair("lowerArm", 12), pair("upperLeg", 14), pair("lowerLeg", -6)), ease: t.settle },
      { dur: 0.4, poses: merge({ chest: rot(-20), head: rot(-6), root: { rot: [40, 0, 0], pos: [0, -1.5, 1.0] } }, pair("upperArm", -30, 0, 20), pair("lowerArm", 20), pair("upperLeg", 70), pair("lowerLeg", -110)), ease: t.settle },
      { dur: 0.45 * (t.r / 0.34), poses: merge({ chest: rot(0), head: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperArm", 0), pair("lowerArm", 0), pair("upperLeg", 0), pair("lowerLeg", 0)), ease: t.settle },
    ],
    { endRest: true },
  );
}

function wave(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const up = (z: number, h: number): P => ({ "upperArm.R": rot(10, 0, z), "lowerArm.R": rot(25), "hand.R": rot(0, 0, h), chest: rot(0, 0, -4), head: rot(4, 0, -6) });
  return fromBeats(
    [
      { dur: 0, poses: {}, ease: t.settle },
      { dur: 0.3, poses: up(150, 0), ease: t.settle },
      { dur: 0.25, poses: up(165, 18), ease: t.settle },
      { dur: 0.25, poses: up(140, -14), ease: t.settle },
      { dur: 0.25, poses: up(165, 18), ease: t.settle },
      { dur: 0.25, poses: up(140, -14), ease: t.settle },
      { dur: 0.45, poses: { "upperArm.R": rot(0), "lowerArm.R": rot(0), "hand.R": rot(0), chest: rot(0), head: rot(0) }, ease: t.settle },
    ],
    { endRest: true },
  );
}

function cheer(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  return fromBeats(
    [
      { dur: 0, poses: merge(RELAX, { chest: rot(0), head: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperLeg", 0), pair("lowerLeg", 0), pair("foot", 0)), ease: t.settle },
      { dur: 0.22, poses: merge(pair("upperLeg", 30), pair("lowerLeg", -55), pair("foot", 22), { chest: rot(-12), head: rot(-4) }, pair("upperArm", -30, 0, 10), pair("lowerArm", 20)), ease: t.into, ground: true },
      { dur: 0.25, poses: merge(pair("upperLeg", 10), pair("lowerLeg", -30), pair("foot", -20), { chest: rot(8), head: rot(12), root: { pos: [0, 0.9, 0] } }, pair("upperArm", 20, 0, 160), pair("lowerArm", 10)), ease: t.settle, markers: ["Peak"] },
      { dur: 0.28, poses: merge(pair("upperLeg", 28), pair("lowerLeg", -50), pair("foot", 20), { chest: rot(-6), head: rot(6) }, pair("upperArm", 10, 0, 150), pair("lowerArm", 15)), ease: t.settle, ground: true },
      { dur: 0.45, poses: merge(RELAX, { chest: rot(0), head: rot(0), root: { rot: [0, 0, 0], pos: [0, 0, 0] } }, pair("upperLeg", 0), pair("lowerLeg", 0), pair("foot", 0)), ease: t.settle },
    ],
    { endRest: true },
  );
}

function dance(): Pick<ClipSpec, "keyframes" | "markers"> {
  return {
    keyframes: cycle(
      1.0,
      8,
      (p) => {
        const beat = (1 - C(2 * p)) / 2;
        return {
          root: { rot: [0, 0, 6 * S(p)], pos: [0, 0, 0] },
          chest: rot(-3 * beat, 8 * S(p), -9 * S(p)),
          head: rot(-5 * beat, -4 * S(p)),
          "upperArm.R": rot(55 + 30 * S(p), 0, 20),
          "lowerArm.R": rot(95 - 20 * S(p)),
          "upperArm.L": rot(55 - 30 * S(p), 0, -20),
          "lowerArm.L": rot(95 + 20 * S(p)),
          "upperLeg.R": rot(6 + 11 * beat, 0, 4 + 3 * S(p)),
          "lowerLeg.R": rot(-(10 + 22 * beat)),
          "upperLeg.L": rot(6 + 11 * beat, 0, -4 + 3 * S(p)),
          "lowerLeg.L": rot(-(10 + 22 * beat)),
        };
      },
      true,
    ),
  };
}

function petHop(t: StyleTiming): Pick<ClipSpec, "keyframes" | "markers"> {
  const k = t.a / 0.26;
  return fromBeats([
    { dur: 0, poses: merge({ root: { rot: [4, 0, 0], pos: [0, 0, 0] }, head: rot(-6) }, pair("upperLeg", 0), pair("upperArm", 0, 0, 0)), ease: ["CubicV2", "Out"] },
    { dur: 0.08 * k, poses: merge({ root: { rot: [-6, 0, 0], pos: [0, 0.25, 0] }, head: rot(4) }, pair("upperLeg", -20), pair("upperArm", 0, 0, 8)), ease: ["CubicV2", "Out"] },
    { dur: 0.17 * k, poses: merge({ root: { rot: [-2, 0, 0], pos: [0, 1.1, 0] }, head: rot(6) }, pair("upperLeg", 15), pair("upperArm", 0, 0, 20)), ease: ["CubicV2", "In"] },
    { dur: 0.22 * k, poses: merge({ root: { rot: [6, 0, 0], pos: [0, 0.2, 0] }, head: rot(-2) }, pair("upperLeg", 5), pair("upperArm", 0, 0, 10)), ease: ["CubicV2", "Out"] },
    { dur: 0.08 * k, poses: merge({ root: { rot: [4, 0, 0], pos: [0, 0, 0] }, head: rot(-6) }, pair("upperLeg", 0), pair("upperArm", 0, 0, 0)), ease: ["CubicV2", "Out"] },
  ]);
}

function petFloat(): Pick<ClipSpec, "keyframes" | "markers"> {
  return {
    keyframes: cycle(2.4, 8, (p) => ({
      root: { rot: [2.5 * C(p), 0, 3 * S(p + 0.7)], pos: [0, 0.35 * S(p), 0] },
      head: rot(5 * S(p - 0.9)),
      "upperArm.R": rot(0, 0, 25 + 18 * S(2 * p)),
      "upperArm.L": rot(0, 0, -25 - 18 * S(2 * p)),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Movement, martial and mage generators (ADR-015)

/** A generator's clip before post-processing. fixedRoot: the root rotation is a target (a full turn, lying flat). */
type RawClip = Pick<ClipSpec, "keyframes" | "markers"> & { fixedRoot?: boolean };

const STAND: P = merge(RELAX, { root: { rot: [0, 0, 0], pos: [0, 0, 0] }, chest: rot(0), head: rot(0) }, pair("upperLeg", 0), pair("lowerLeg", 0), pair("foot", 0), pair("hand", 0));

/** Seconds per quarter turn: spins and rolls keep every key-to-key rotation under 180 degrees and under 1200 deg/s. */
function quarter(t: StyleTiming): number {
  return Math.max(0.08, t.s * 0.8);
}

const CROUCH: P = merge(pair("upperLeg", 56, 0, 6), pair("lowerLeg", -96), pair("foot", 40), pair("lowerArm", 34), { root: { rot: [0, 0, 0], pos: [0, 0, 0] } });

function crouch(): RawClip {
  return {
    keyframes: cycle(
      2.0,
      8,
      (p) =>
        merge(CROUCH, {
          root: { rot: [0, 0, 1 * S(p)], pos: [0, 0.02 * S(p), 0] },
          chest: rot(-18 + 2 * S(p)),
          head: rot(14 - 1.5 * S(p), 0, -0.8 * S(p)),
          "upperArm.R": rot(22 + 1.5 * S(p + 0.6), 0, 10),
          "upperArm.L": rot(22 + 1.5 * S(p + 0.9), 0, -10),
        }),
      true,
    ),
  };
}

function crouchWalk(): RawClip {
  const period = 1.2;
  return {
    keyframes: cycle(
      period,
      8,
      (p) => {
        const side = (ph: number): { thigh: number; knee: number; foot: number } => {
          const thigh = 50 + 20 * S(ph);
          const knee = -(84 + 26 * pos(C(ph)) ** 2);
          return { thigh, knee, foot: Math.min(48, -(thigh + knee) * 0.9) };
        };
        const r = side(p);
        const l = side(p + Math.PI);
        return {
          root: { rot: [0, 4 * S(p), 0], pos: [0, 0.03 * C(2 * p), 0] },
          chest: rot(-20 + 1.5 * C(2 * p), -6 * S(p)),
          head: rot(16, 3 * S(p)),
          "upperLeg.R": rot(r.thigh, 0, 5),
          "lowerLeg.R": rot(r.knee),
          "foot.R": rot(r.foot),
          "upperLeg.L": rot(l.thigh, 0, -5),
          "lowerLeg.L": rot(l.knee),
          "foot.L": rot(l.foot),
          "upperArm.R": rot(24 - 14 * S(p), 0, 10),
          "upperArm.L": rot(24 + 14 * S(p), 0, -10),
          "lowerArm.R": rot(40 + 10 * pos(-S(p))),
          "lowerArm.L": rot(40 + 10 * pos(S(p))),
        };
      },
      true,
    ),
    markers: footsteps(period),
  };
}

/**
 * Side-step to the right. Z rotation moves either foot toward +X: the right leg reaches out while its knee lifts and
 * lands at P/4; the left leg follows in and lands at 3P/4 (feet spread, then together). Abducted legs are shorter
 * than the knee-only grounding assumes, so the root drops by the less-spread leg's lost height.
 */
function strafeRight(): RawClip {
  const period = 0.9;
  return {
    keyframes: cycle(
      period,
      8,
      (p) => {
        const leg = (ph: number, out: 1 | -1): { thigh: number; z: number; knee: number; foot: number } => {
          const swing = pos(C(ph)) ** 2;
          const thigh = 12 + 8 * swing;
          const knee = -(10 + 34 * swing);
          return { thigh, z: out * 10 + 13 * S(ph), knee, foot: -(thigh + knee) * 0.8 };
        };
        const r = leg(p, 1);
        const l = leg(p + Math.PI, -1);
        const spread = Math.min(Math.abs(r.z), Math.abs(l.z));
        const drop = -2.4 * (1 - Math.cos((spread * Math.PI) / 180));
        return {
          root: { rot: [0, 0, 3 * S(p)], pos: [0, drop - 0.03 * S(p), 0] },
          chest: rot(-4, 0, -3 * S(p)),
          head: rot(-2, 0, 1.5 * S(p)),
          "upperLeg.R": rot(r.thigh, 0, r.z),
          "lowerLeg.R": rot(r.knee),
          "foot.R": rot(r.foot),
          "upperLeg.L": rot(l.thigh, 0, l.z),
          "lowerLeg.L": rot(l.knee),
          "foot.L": rot(l.foot),
          "upperArm.R": rot(18, 0, 10 + 4 * S(p)),
          "upperArm.L": rot(18, 0, -10 + 4 * S(p)),
          "lowerArm.R": rot(30),
          "lowerArm.L": rot(30),
        };
      },
      true,
    ),
    markers: footsteps(period),
  };
}

/** The walk run backwards in time: the swing carries each foot back and the toes land first (contact at P/4, 3P/4). */
function walkBack(): RawClip {
  const pose = gaitPose({ thigh: 18, bias: 4, knee: 34, kneeStance: 8, foot: 10, arm: 12, elbow: 14, elbowSwing: 8, lean: -2, yaw: 3, bob: 0.025 });
  return { keyframes: cycle(1.0, 8, (p) => pose(-p), true), markers: footsteps(1.0) };
}

/**
 * Front crawl. With the body level (root pitched -78), arm X 180 points ahead and 0 at the hip: each arm enters at
 * X 180 (right at P/4, left at 3P/4), pulls under the body to the hip, and recovers out to the side (Z) with a high
 * elbow while the body rolls about its long axis. Two flutter kicks per stroke.
 */
function swim(): RawClip {
  const period = 1.6;
  return {
    keyframes: cycle(period, 12, (p) => {
      const arm = (ph: number): { x: number; z: number; elbow: number } => ({
        x: 90 + 90 * S(ph),
        z: 75 * pos(C(ph)),
        elbow: 25 + 12.5 * (1 - S(ph)) + 20 * pos(C(ph)),
      });
      const r = arm(p);
      const l = arm(p + Math.PI);
      const kick = (ph: number): { thigh: number; knee: number } => ({ thigh: -4 + 12 * S(ph), knee: -(8 + 14 * pos(S(ph + 0.8))) });
      const kr = kick(2 * p);
      const kl = kick(2 * p + Math.PI);
      return {
        root: { rot: [-78, 22 * C(p), 0], pos: [0, 0.4 + 0.04 * S(2 * p), 0] },
        chest: rot(-4, 8 * C(p)),
        head: rot(38, -12 * C(p)),
        "upperArm.R": rot(r.x, 0, r.z),
        "lowerArm.R": rot(r.elbow),
        "upperArm.L": rot(l.x, 0, -l.z),
        "lowerArm.L": rot(l.elbow),
        "upperLeg.R": rot(kr.thigh),
        "lowerLeg.R": rot(kr.knee),
        "foot.R": rot(-40),
        "upperLeg.L": rot(kl.thigh),
        "lowerLeg.L": rot(kl.knee),
        "foot.L": rot(-40),
      };
    }),
    markers: [
      { t: period / 4, name: "Stroke", value: "R" },
      { t: (3 * period) / 4, name: "Stroke", value: "L" },
    ],
  };
}

function sit(): RawClip {
  return {
    keyframes: cycle(3.0, 6, (p) => ({
      root: { rot: [0, 0, 0], pos: [0, 0, 0] },
      // Breathing big enough to read (2.5 deg chest, the head settling against it), not a frozen seat.
      chest: rot(-4 + 2.5 * S(p)),
      head: rot(2 - 1.5 * S(p)),
      "upperLeg.R": rot(90, 0, 6),
      "upperLeg.L": rot(90, 0, -6),
      "lowerLeg.R": rot(-90),
      "lowerLeg.L": rot(-90),
      "foot.R": rot(0),
      "foot.L": rot(0),
      "upperArm.R": rot(32 + S(p + 0.5), 0, 8),
      "upperArm.L": rot(32 + S(p + 0.8), 0, -8),
      "lowerArm.R": rot(48),
      "lowerArm.L": rot(48),
      "hand.R": rot(-10),
      "hand.L": rot(-10),
    })),
  };
}

function roll(t: StyleTiming): RawClip {
  const q = quarter(t);
  const tuck = (rx: number): P =>
    merge({ root: { rot: [rx, 0, 0], pos: [0, -1.6, 0] }, chest: rot(-38), head: rot(-35) }, pair("upperLeg", 118, 0, 4), pair("lowerLeg", -140), pair("foot", 25), pair("upperArm", 70, 0, 12), pair("lowerArm", 95));
  const linear: Ease = ["Linear", "In"];
  return {
    ...fromBeats([
      { dur: 0, poses: STAND, ease: t.settle },
      { dur: t.a * 0.7, poses: merge(STAND, { root: { rot: [-12, 0, 0], pos: [0, 0, 0] }, chest: rot(-20), head: rot(-8) }, pair("upperLeg", 50), pair("lowerLeg", -85), pair("foot", 35), pair("upperArm", 35, 0, 10), pair("lowerArm", 40)), ease: t.into, ground: true },
      { dur: q, poses: merge({ root: { rot: [-90, 0, 0], pos: [0, -1.0, 0] }, chest: rot(-30), head: rot(-30), "hand.R": rot(0), "hand.L": rot(0) }, pair("upperLeg", 95), pair("lowerLeg", -110), pair("foot", 20), pair("upperArm", 110, 0, 10), pair("lowerArm", 30)), ease: linear },
      { dur: q, poses: tuck(-180), ease: linear },
      { dur: q, poses: tuck(-270), ease: linear },
      { dur: q * 1.2, poses: merge(STAND, { root: { rot: [-360, 0, 0], pos: [0, 0, 0] }, chest: rot(-18), head: rot(-4) }, pair("upperLeg", 62), pair("lowerLeg", -100), pair("foot", 38), pair("upperArm", 45, 0, 14), pair("lowerArm", 35)), ease: t.recover, markers: ["Land"], ground: true },
      { dur: t.r, poses: merge(STAND, { root: { rot: [-360, 0, 0], pos: [0, 0, 0] } }), ease: t.settle },
    ]),
    fixedRoot: true,
  };
}

function dash(t: StyleTiming): RawClip {
  const lunge: P = merge(
    STAND,
    { chest: rot(-32), head: rot(28) },
    { "upperLeg.L": rot(48), "lowerLeg.L": rot(-64), "foot.L": rot(16), "upperLeg.R": rot(-34), "lowerLeg.R": rot(-36), "foot.R": rot(20) },
    pair("upperArm", -62, 0, 16),
    pair("lowerArm", 14),
  );
  return fromBeats(
    [
      { dur: 0, poses: STAND, ease: t.settle },
      { dur: t.a * 0.6, poses: merge(STAND, { chest: rot(-10) }, pair("upperLeg", 30), pair("lowerLeg", -52), pair("foot", 22), pair("upperArm", 24, 0, 10), pair("lowerArm", 50)), ease: t.into, ground: true },
      { dur: Math.max(0.08, t.s), poses: lunge, ease: t.out, markers: ["Burst"], ground: true },
      { dur: 0.22 * (t.a / 0.26), poses: merge(lunge, { chest: rot(-26) }, pair("upperArm", -55, 0, 18)), ease: t.settle, ground: true },
      { dur: t.r, poses: STAND, ease: t.settle, ground: true },
    ],
    { endRest: true },
  );
}

function kick(t: StyleTiming): RawClip {
  const chamber = merge(GUARD, {
    chest: rot(6),
    head: rot(-6),
    "upperLeg.R": rot(96, 0, 4),
    "lowerLeg.R": rot(-118),
    "foot.R": rot(20),
    "upperLeg.L": rot(18, 0, -4),
    "lowerLeg.L": rot(-34),
    "foot.L": rot(16),
    "upperArm.L": rot(55, 0, -20),
    "lowerArm.L": rot(100),
  });
  const extend = merge(GUARD, {
    chest: rot(14, -6),
    head: rot(-12, 4),
    "upperLeg.R": rot(92, 0, 2),
    "lowerLeg.R": rot(-6),
    "foot.R": rot(-18),
    "upperLeg.L": rot(14, 0, -4),
    "lowerLeg.L": rot(-26),
    "foot.L": rot(12),
    "upperArm.R": rot(20, 0, 30),
    "lowerArm.R": rot(90),
    "upperArm.L": rot(60, 0, -24),
    "lowerArm.L": rot(96),
  });
  const follow = merge(extend, { chest: rot(16, -8), "upperLeg.R": rot(96, 0, 2), "lowerLeg.R": rot(-4) });
  return fromBeats([
    { dur: 0, poses: merge(GUARD, pair("foot", 0)), ease: t.settle, ground: true },
    ...strikeBeats(t, chamber, extend, follow, ["Hit"]),
    { dur: Math.max(0.1, t.r * 0.5), poses: chamber, ease: t.settle, ground: true },
    { dur: t.r, poses: merge(GUARD, pair("foot", 0)), ease: t.settle, ground: true },
  ]);
}

function spinAttack(t: StyleTiming): RawClip {
  const q = quarter(t);
  const out = (y: number): P =>
    merge(GUARD, {
      root: { rot: [0, y, 0], pos: [0, 0, 0] },
      chest: rot(-6, 14),
      head: rot(-4, -10),
      "upperArm.R": rot(10, 0, 88),
      "lowerArm.R": rot(8),
      "upperArm.L": rot(30, 0, -70),
      "lowerArm.L": rot(40),
      "upperLeg.R": rot(10, 0, 8),
      "lowerLeg.R": rot(-26),
      "upperLeg.L": rot(10, 0, -8),
      "lowerLeg.L": rot(-26),
    });
  const linear: Ease = ["Linear", "In"];
  const coil = merge(GUARD, {
    root: { rot: [0, -32, 0], pos: [0, 0, 0] },
    chest: rot(4, -24),
    head: rot(-4, 30),
    "upperArm.R": rot(30, 0, 10),
    "lowerArm.R": rot(115),
    "upperArm.L": rot(50, 0, -24),
    "lowerArm.L": rot(110),
    "upperLeg.R": rot(24, 0, 8),
    "lowerLeg.R": rot(-50),
    "upperLeg.L": rot(26, 0, -8),
    "lowerLeg.L": rot(-52),
  });
  return {
    ...fromBeats([
      { dur: 0, poses: GUARD, ease: t.settle, ground: true },
      { dur: t.a * 1.1, poses: coil, ease: t.into, ground: true },
      { dur: q, poses: out(58), ease: linear, ground: true },
      { dur: q, poses: out(148), ease: linear, markers: ["Hit"], ground: true },
      { dur: q, poses: out(238), ease: linear, ground: true },
      { dur: q, poses: out(328), ease: t.out, ground: true },
      { dur: t.f + t.hold + 0.06, poses: merge(out(360), { chest: rot(-4, 6), "upperArm.R": rot(30, 0, 60), "lowerArm.R": rot(30) }), ease: t.settle, ground: true },
      { dur: t.r, poses: merge(GUARD, { root: { rot: [0, 360, 0], pos: [0, 0, 0] } }), ease: t.settle, ground: true },
    ]),
    fixedRoot: true,
  };
}

function groundSlam(t: StyleTiming): RawClip {
  const slam = merge({ root: { rot: [0, 0, 0], pos: [0, 0, 0] }, chest: rot(-40), head: rot(28) }, pair("upperLeg", 74, 0, 10), pair("lowerLeg", -118), pair("foot", 44), pair("upperArm", 40, 0, 12), pair("lowerArm", 12), pair("hand", -20));
  const settled = merge(slam, { chest: rot(-36), head: rot(24) }, pair("upperArm", 36, 0, 14));
  const ready = merge(GUARD, pair("foot", 0), pair("hand", 0));
  return fromBeats([
    { dur: 0, poses: ready, ease: t.settle, ground: true },
    { dur: t.a, poses: merge(ready, { chest: rot(-18), head: rot(10) }, pair("upperLeg", 44, 0, 6), pair("lowerLeg", -80), pair("foot", 36), pair("upperArm", 10, 0, 14), pair("lowerArm", 30)), ease: t.into, ground: true },
    { dur: 0.16 * (t.a / 0.26), poses: merge({ root: { rot: [0, 0, 0], pos: [0, 0.9, 0] }, chest: rot(12), head: rot(14) }, pair("upperLeg", 30, 0, 6), pair("lowerLeg", -56), pair("foot", -10), pair("upperArm", 165, 0, 16), pair("lowerArm", 28), pair("hand", 0)), ease: t.into },
    { dur: Math.max(0.1, t.s * 1.2), poses: slam, ease: t.out, markers: ["Slam"], ground: true },
    { dur: t.f, poses: settled, ease: t.hold > 0 ? ["Constant", "In"] : t.settle, ground: true },
    ...(t.hold > 0 ? [{ dur: t.hold, poses: settled, ease: t.settle, ground: true }] : []),
    { dur: t.r * 1.4, poses: ready, ease: t.settle, ground: true },
  ]);
}

function cast(t: StyleTiming): RawClip {
  const ready = merge(STAND, pair("upperLeg", 4), pair("lowerLeg", -8), pair("foot", 4));
  const gather = merge(ready, {
    root: { rot: [0, -12, 0], pos: [0, 0, 0] },
    chest: rot(6, -22),
    head: rot(-4, 26),
    "upperArm.R": rot(-18, 0, 18),
    "lowerArm.R": rot(108),
    "hand.R": rot(20),
    "upperArm.L": rot(25, 0, 35),
    "lowerArm.L": rot(84),
    "hand.L": rot(20),
    "upperLeg.R": rot(18, 0, 8),
    "lowerLeg.R": rot(-36),
    "foot.R": rot(18),
    "upperLeg.L": rot(18, 0, -8),
    "lowerLeg.L": rot(-36),
    "foot.L": rot(18),
  });
  const thrust = merge(ready, {
    root: { rot: [0, 8, 0], pos: [0, 0, 0] },
    chest: rot(-8, 14),
    head: rot(-6, -10),
    "upperArm.R": rot(88, 0, 8),
    "lowerArm.R": rot(8),
    "hand.R": rot(55),
    "upperArm.L": rot(88, 0, -8),
    "lowerArm.L": rot(8),
    "hand.L": rot(55),
    "upperLeg.L": rot(22, 0, -6),
    "lowerLeg.L": rot(-20),
    "foot.L": rot(0),
    "upperLeg.R": rot(-12, 0, 6),
    "lowerLeg.R": rot(-12),
    "foot.R": rot(14),
  });
  return fromBeats(
    [
      { dur: 0, poses: ready, ease: t.settle, ground: true },
      { dur: t.a * 1.4, poses: gather, ease: t.into, markers: ["Charge"], ground: true },
      { dur: Math.max(0.08, t.s * 1.2), poses: thrust, ease: t.out, markers: ["Release"], ground: true },
      { dur: t.f * 1.5 + t.hold, poses: merge(thrust, { chest: rot(-10, 16) }), ease: t.settle, ground: true },
      { dur: t.r * 1.3, poses: ready, ease: t.settle, ground: true },
    ],
    { endRest: true },
  );
}

/** Falls forward and stays down: Hold sits 0.1 s before the end so AnimGraph can freeze the lying pose. */
function death(t: StyleTiming): RawClip {
  const k = t.a / 0.26;
  const lying = (rx: number, y: number, z: number): P =>
    merge(
      { root: { rot: [rx, 0, 6], pos: [0, y, z] }, chest: rot(-4, 0, 4), head: rot(10, 70) },
      { "upperArm.R": rot(150, 0, 30), "lowerArm.R": rot(20), "upperArm.L": rot(20, 0, -40), "lowerArm.L": rot(30) },
      pair("upperLeg", 4, 0, 8),
      pair("lowerLeg", -10),
      pair("foot", -30),
    );
  return {
    ...fromBeats([
      { dur: 0, poses: STAND, ease: ["CubicV2", "Out"] },
      { dur: 0.1, poses: merge(STAND, { root: { rot: [8, 0, 0], pos: [0, 0, 0.2] }, chest: rot(14), head: rot(20) }, pair("upperArm", -18, 0, 36), pair("lowerArm", 26)), ease: t.settle },
      { dur: 0.32 * k, poses: merge({ root: { rot: [-6, 0, 3], pos: [0, 0, 0] }, chest: rot(-28), head: rot(-32) }, pair("upperLeg", 22, 0, 6), pair("lowerLeg", -108), pair("foot", 40), pair("upperArm", 12, 0, 10), pair("lowerArm", 18)), ease: ["CubicV2", "In"], ground: true },
      { dur: 0.4, poses: lying(-90, -2.35, -1.65), ease: ["Bounce", "Out"], markers: ["Ground"] },
      { dur: 0.45, poses: lying(-86, -2.3, -1.6), ease: t.settle },
      { dur: 0.1, poses: lying(-86, -2.3, -1.6), ease: t.settle, markers: ["Hold"] },
      { dur: 0.1, poses: lying(-86, -2.3, -1.6), ease: t.settle },
    ]),
    fixedRoot: true,
  };
}

function victory(t: StyleTiming): RawClip {
  const up = merge(STAND, { chest: rot(10, 8), head: rot(16, -6), "upperArm.R": rot(18, 0, 160), "lowerArm.R": rot(14) });
  const pump = merge(STAND, { chest: rot(-4, 10), head: rot(6, -4), "upperArm.R": rot(46, 0, 112), "lowerArm.R": rot(96) });
  const strike = Math.max(0.1, t.s * 1.5);
  return fromBeats(
    [
      { dur: 0, poses: STAND, ease: t.settle },
      { dur: t.a * 0.8, poses: merge(STAND, { chest: rot(-8), head: rot(-4), "upperArm.R": rot(30, 0, 22), "lowerArm.R": rot(120) }, pair("upperLeg", 16), pair("lowerLeg", -30), pair("foot", 14)), ease: t.into, ground: true },
      { dur: strike, poses: up, ease: t.out, markers: ["Peak"], ground: true },
      { dur: 0.2, poses: pump, ease: t.into, ground: true },
      { dur: strike, poses: up, ease: t.out, ground: true },
      { dur: 0.5, poses: merge(up, { chest: rot(8, 12), "upperArm.L": rot(12, 0, -38), "lowerArm.L": rot(104), "hand.L": rot(0, 0, 10) }), ease: t.settle, ground: true },
      { dur: 0.45 * (t.r / 0.34), poses: STAND, ease: t.settle },
    ],
    { endRest: true },
  );
}

const IMPL: Record<GeneratorName, (t: StyleTiming) => RawClip> = {
  idle,
  walk,
  run,
  jump,
  fall,
  land,
  climb,
  punch,
  "combo-3": combo3,
  "sword-slash": swordSlash,
  "sword-sweep": swordSweep,
  slap,
  throw: throwClip,
  grab,
  carry,
  block,
  "hit-react": hitReact,
  knockdown,
  wave,
  cheer,
  dance,
  "pet-hop": petHop,
  "pet-float": petFloat,
  crouch,
  "crouch-walk": crouchWalk,
  roll,
  dash,
  swim,
  sit,
  "strafe-left": () => mirrorRaw(strafeRight()),
  "strafe-right": strafeRight,
  "walk-back": walkBack,
  kick,
  "spin-attack": spinAttack,
  "ground-slam": groundSlam,
  cast,
  death,
  victory,
};

// ---------------------------------------------------------------------------------------------------------------
// Post-processing: intensity, speed, mirror

const R15_PART_OF = RIG_PROFILES.R15.map as Record<string, string>;

function clampToLimit(joint: string, r: Vec3): Vec3 {
  const lim = R15_JOINT_LIMITS[R15_PART_OF[joint] ?? ""];
  if (!lim) return r;
  const c = (v: number, [lo, hi]: [number, number]): number => Math.min(hi, Math.max(lo, v));
  return [c(r[0], lim.x), c(r[1], lim.y), c(r[2], lim.z)];
}

function mirrorKey(k: string): string {
  return k.endsWith(".R") ? `${k.slice(0, -2)}.L` : k.endsWith(".L") ? `${k.slice(0, -2)}.R` : k;
}

/** Marker values naming a side ("R"/"L", e.g. Footstep) swap when a clip is mirrored. */
function mirrorSide(value: string): string {
  return value === "R" ? "L" : value === "L" ? "R" : value;
}

/** Left-right mirror of a raw clip: joints swap sides, Y/Z rotations and X offsets negate, side markers swap. */
function mirrorRaw(raw: RawClip): RawClip {
  const keyframes = raw.keyframes.map((k) => {
    const poses: Record<string, PoseKey> = {};
    for (const [joint, pk] of Object.entries(k.poses)) {
      poses[mirrorKey(joint)] = { ...pk, ...(pk.rot ? { rot: [pk.rot[0], -pk.rot[1], -pk.rot[2]] as Vec3 } : {}), ...(pk.pos ? { pos: [-pk.pos[0], pk.pos[1], pk.pos[2]] as Vec3 } : {}) };
    }
    return { ...k, poses };
  });
  return { ...raw, keyframes, markers: (raw.markers ?? []).map((m) => (m.value ? { ...m, value: mirrorSide(m.value) } : m)) };
}

function camel(name: string): string {
  return name.replace(/(?:^|-)([a-z0-9])/g, (_m, ch: string) => ch.toUpperCase());
}

export function generateClip(gen: GeneratorName, params: GeneratorParams = {}): ClipSpec {
  const meta = ANIM_GENERATORS[gen];
  if (!meta) throw new Error(`unknown generator ${String(gen)} (see anim_build mode=presets)`);
  const style = params.style ?? "smooth";
  const timing = STYLES[style];
  if (!timing) throw new Error(`unknown style ${String(style)} (smooth, snappy, weighty)`);
  const speed = Math.min(4, Math.max(0.25, params.speed ?? 1));
  const intensity = Math.min(2, Math.max(0.25, params.intensity ?? 1));
  const raw = IMPL[gen](timing);
  const keyframes: KeyframeSpec[] = raw.keyframes.map((k) => {
    const poses: Record<string, PoseKey> = {};
    for (const [joint, pk] of Object.entries(k.poses)) {
      const target = params.mirror ? mirrorKey(joint) : joint;
      let r = pk.rot;
      let p = pk.pos;
      if (r) {
        // A full turn (roll, spin) or a lying pose is a target, not an amplitude: intensity leaves that root alone.
        if (!(raw.fixedRoot && joint === "root")) r = r.map((v) => v * intensity) as Vec3;
        if (params.mirror) r = [r[0], -r[1], -r[2]];
        r = clampToLimit(target, r).map((v) => Math.round(v * 100) / 100) as Vec3;
      }
      if (p && params.mirror) p = [-p[0], p[1], p[2]];
      poses[target] = { ...pk, ...(r ? { rot: r } : {}), ...(p ? { pos: p } : {}) };
    }
    return { ...k, t: Math.round((k.t / speed) * 10_000) / 10_000, poses };
  });
  const markers = (raw.markers ?? []).map((m) => ({ ...m, t: Math.round((m.t / speed) * 10_000) / 10_000, ...(params.mirror && m.value ? { value: mirrorSide(m.value) } : {}) }));
  return {
    name: params.name ?? camel(gen),
    loop: params.loop ?? meta.loop,
    priority: params.priority ?? meta.priority,
    category: meta.category,
    layer: params.layer ?? meta.layer,
    generator: gen,
    keyframes,
    markers,
  };
}

export const ANIM_GENERATOR_NAMES = Object.keys(ANIM_GENERATORS) as GeneratorName[];
export const ANIM_PACK_NAMES = Object.keys(ANIM_PACKS) as PackName[];
export const ANIM_STYLE_NAMES: AnimStyle[] = ["smooth", "snappy", "weighty"];
