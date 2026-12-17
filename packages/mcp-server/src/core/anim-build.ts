import { compileClip, type AnimLayer, type AnimPriority, type AnimQA, type ClipSpec } from "./anim.ts";
import { ANIM_GENERATORS, ANIM_PACKS, generateClip, type GeneratorName, type GeneratorParams, type PackName } from "./anim-generators.ts";
import type { AnimStyle } from "./anim.ts";
import type { RojoModelNode } from "./model3d.ts";

/**
 * anim_build orchestration (ADR-011): generators, packs and custom clips become KeyframeSequences; graph and IK
 * configs become --!strict Luau that drives the static AnimGraph / IKRig runtimes.
 */

export interface AnimBuildSpec {
  generator?: GeneratorName;
  generators?: GeneratorName[];
  pack?: PackName;
  clip?: ClipSpec;
  clips?: ClipSpec[];
  rig?: "R15" | "R6";
  style?: AnimStyle;
  speed?: number;
  intensity?: number;
  mirror?: boolean;
  layer?: AnimLayer;
  loop?: boolean;
  priority?: AnimPriority;
  name?: string;
}

export interface CompiledAnim {
  name: string;
  model: RojoModelNode;
  clips: Array<{ name: string; generator?: string; qa: AnimQA }>;
}

function pascal(name: string): string {
  return name.replace(/(?:^|[-_\s])([a-z0-9])/g, (_m, ch: string) => ch.toUpperCase()).replace(/[^A-Za-z0-9_]/g, "");
}

export function clipNameFor(gen: GeneratorName): string {
  return pascal(gen);
}

export function compileAnim(spec: AnimBuildSpec): CompiledAnim {
  const rig = spec.rig ?? "R15";
  const params: GeneratorParams = {};
  if (spec.style) params.style = spec.style;
  if (spec.speed !== undefined) params.speed = spec.speed;
  if (spec.intensity !== undefined) params.intensity = spec.intensity;
  if (spec.mirror !== undefined) params.mirror = spec.mirror;
  if (spec.layer) params.layer = spec.layer;
  if (spec.loop !== undefined) params.loop = spec.loop;
  if (spec.priority) params.priority = spec.priority;

  const gens: GeneratorName[] = [];
  if (spec.pack) {
    const pack = ANIM_PACKS[spec.pack];
    if (!pack) throw new Error(`unknown pack ${spec.pack} (see anim_build mode=presets)`);
    gens.push(...pack.clips);
  }
  if (spec.generators) gens.push(...spec.generators);
  if (spec.generator) gens.push(spec.generator);
  const specs: ClipSpec[] = [];
  const single = gens.length + (spec.clip ? 1 : 0) + (spec.clips?.length ?? 0) === 1;
  for (const g of [...new Set(gens)]) {
    if (!ANIM_GENERATORS[g]) throw new Error(`unknown generator ${g} (see anim_build mode=presets)`);
    specs.push(generateClip(g, { ...params, ...(single && spec.name ? { name: spec.name } : {}) }));
  }
  if (spec.clip) specs.push(single && spec.name ? { ...spec.clip, name: spec.name } : spec.clip);
  if (spec.clips) specs.push(...spec.clips);
  if (specs.length === 0) throw new Error("anim build needs generator, generators, pack, clip or clips");

  const seen = new Set<string>();
  const compiled = specs.map((s) => {
    const name = pascal(s.name);
    if (seen.has(name)) throw new Error(`duplicate clip name ${name}; give each clip a distinct name`);
    seen.add(name);
    const res = compileClip({ ...s, name, rig: s.rig ?? rig });
    return { name, ...(s.generator ? { generator: s.generator } : {}), model: res.model, qa: res.qa };
  });
  if (compiled.length === 1) {
    const c = compiled[0]!;
    return { name: c.name, model: c.model, clips: [{ name: c.name, ...(c.generator ? { generator: c.generator } : {}), qa: c.qa }] };
  }
  const folder = pascal(spec.name ?? (spec.pack ? `${spec.pack}-anims` : "Animations"));
  return {
    name: folder,
    model: { name: folder, className: "Folder", children: compiled.map((c) => c.model) },
    clips: compiled.map((c) => ({ name: c.name, ...(c.generator ? { generator: c.generator } : {}), qa: c.qa })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Luau emitters

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const LUAU_KEYWORDS = new Set(["and", "break", "do", "else", "elseif", "end", "false", "for", "function", "if", "in", "local", "nil", "not", "or", "repeat", "return", "then", "true", "until", "while", "continue", "export", "type", "typeof"]);

function luauString(s: string): string {
  let out = '"';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (ch === '"' || ch === "\\") out += `\\${ch}`;
    else if (ch === "\n") out += "\\n";
    else if (code < 32 || code === 127) out += `\\${code}`;
    else if (code > 126) out += `\\u{${code.toString(16)}}`;
    else out += ch;
  }
  return `${out}"`;
}

function luauKey(k: string): string {
  return IDENT.test(k) && !LUAU_KEYWORDS.has(k) ? k : `[${luauString(k)}]`;
}

function luauNumber(n: number): string {
  if (!Number.isFinite(n)) throw new Error("non-finite number in Luau table");
  const r = Math.round(n * 10_000) / 10_000;
  return String(Object.is(r, -0) ? 0 : r);
}

/** Serializes JSON-like data as a Luau table literal, one line when it fits in `width`, StyLua style otherwise. */
export function luauValue(v: unknown, indent = 0, width = 120): string {
  if (v === null || v === undefined) return "nil";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return luauNumber(v);
  if (typeof v === "string") return luauString(v);
  const tabs = "\t".repeat(indent);
  const entries: string[] = Array.isArray(v)
    ? v.map((x) => luauValue(x, indent + 1, width))
    : Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== undefined)
        .map(([k, x]) => `${luauKey(k)} = ${luauValue(x, indent + 1, width)}`);
  if (entries.length === 0) return "{}";
  const inline = `{ ${entries.join(", ")} }`;
  if (!inline.includes("\n") && indent * 4 + inline.length <= width - 8) return inline;
  return `{\n${entries.map((e) => `${tabs}\t${e},`).join("\n")}\n${tabs}}`;
}

/** `game:GetService("X"):WaitForChild("Y")...` for an instance path from the DataModel. */
export function luauPathExpr(path: string[]): string {
  if (path.length === 0) return "game";
  const [service, ...rest] = path;
  return `game:GetService(${luauString(service!)})${rest.map((p) => `:WaitForChild(${luauString(p)})`).join("")}`;
}

// ---------------------------------------------------------------------------------------------------------------
// AnimGraph config

export interface AnimGraphSpec {
  name?: string;
  rig?: "R15" | "R6";
  locomotion?: boolean;
  actions?: string[];
  packs?: PackName[];
  markers?: Record<string, string>;
  animations?: Record<string, string>;
  walkSpeed?: number;
  runSpeed?: number;
  /** Add sound markers played through SfxPlayer (ADR-014): footsteps, jump, landing and hits. */
  sfx?: boolean;
}

export interface AnimGraphPaths {
  /** Instance path of the folder holding AnimGraph/IKRig/VfxPlayer. */
  runtime: string[];
  /** Instance path of the folder holding the KeyframeSequences and the config module. */
  animations: string[];
}

export interface CompiledAnimGraph {
  name: string;
  config: Record<string, unknown>;
  configLuau: string;
  driverLuau: string;
  clipsNeeded: string[];
  markers: Record<string, string>;
}

const LOCOMOTION = ["idle", "walk", "run", "jump", "fall", "land", "climb"] as const;
/** Clips the graph drives as states (from Humanoid state, speed, facing or the crouching param), never as actions. */
const STATE_CLIPS: ReadonlySet<string> = new Set([...LOCOMOTION, "crouch", "crouch-walk", "strafe-left", "strafe-right", "walk-back", "swim", "sit"]);
/** Actions that stay on their last pose (frozen at their Hold marker) until stopAction. */
const HOLD_ACTIONS: ReadonlySet<string> = new Set(["death"]);

function partNames(rig: "R15" | "R6"): Record<"rightHand" | "leftHand" | "rightFoot" | "leftFoot" | "torso", string> {
  return rig === "R6"
    ? { rightHand: "Right Arm", leftHand: "Left Arm", rightFoot: "Right Leg", leftFoot: "Left Leg", torso: "Torso" }
    : { rightHand: "RightHand", leftHand: "LeftHand", rightFoot: "RightFoot", leftFoot: "LeftFoot", torso: "UpperTorso" };
}

function defaultMarkers(gens: Set<string>, rig: "R15" | "R6"): Record<string, string> {
  const p = partNames(rig);
  const out: Record<string, string> = {};
  if (gens.has("land") || gens.has("roll")) out.Land = `footstep-dust@${p.leftFoot}`;
  if (gens.has("jump")) out.Launch = `footstep-dust@${p.leftFoot}`;
  // One spec per marker name: when several attacks share Hit, the first match below places its effect.
  if (gens.has("slap")) out.Hit = `slap-impact@${p.rightHand}`;
  else if (gens.has("punch")) out.Hit = `hit-spark@${p.rightHand}`;
  // A sword's contact is on the blade, not the fist: blade-hit sits 2.8 studs along the grip's +Y (ADR-052).
  else if (gens.has("sword-slash") || gens.has("sword-sweep")) out.Hit = "blade-hit@RightGripAttachment";
  else if (gens.has("kick")) out.Hit = `hit-spark@${p.rightFoot}`;
  else if (gens.has("spin-attack")) out.Hit = `slash-arc@${p.torso}`;
  if (gens.has("ground-slam")) out.Slam = `impact-shockwave@${p.leftFoot}`;
  if (gens.has("cast")) {
    out.Charge = `charge-up@${p.rightHand}`;
    out.Release = "stop:charge-up";
  }
  if (gens.has("dash")) out.Burst = "dash-trail@HumanoidRootPart";
  if (gens.has("combo-3")) {
    out.Hit1 = `hit-spark@${p.leftHand}`;
    out.Hit2 = `hit-spark@${p.rightHand}`;
    out.Hit3 = `impact-shockwave@${p.rightHand}`;
  }
  if (gens.has("sword-slash")) {
    // The grip attachment, not the hand: weapon-trail lays its blade along +Y, which on the hand runs up the forearm;
    // the grip's +Y points the way a held blade leaves the fist (R15 and R6 hands carry RightGripAttachment).
    out.TrailOn = "weapon-trail@RightGripAttachment";
    out.TrailOff = "stop:weapon-trail";
  } else if (gens.has("sword-sweep")) {
    // The AF-VFX-01 sweep wears the aether look of the trail (template WeaponTrailAether).
    out.TrailOn = "weapon-trail-aether@RightGripAttachment";
    out.TrailOff = "stop:weapon-trail-aether";
  }
  if (gens.has("knockdown") || gens.has("death")) out.Ground = `footstep-dust@${p.torso}`;
  if (gens.has("cheer") || gens.has("victory")) out.Peak = `confetti@${p.torso}`;
  return out;
}

/** Sound marker specs (sfx_build cues) for the clips in a graph; joined after any VFX spec of the same marker. */
function soundMarkers(gens: Set<string>, rig: "R15" | "R6"): Record<string, string> {
  const p = partNames(rig);
  const out: Record<string, string> = {};
  if (["walk", "run", "crouch-walk", "strafe-left", "strafe-right", "walk-back"].some((g) => gens.has(g))) out.Footstep = "sfx:footstep";
  if (gens.has("jump")) out.Launch = "sfx:jump";
  if (gens.has("land") || gens.has("roll")) out.Land = "sfx:land";
  if (gens.has("slap")) out.Hit = `sfx:slap@${p.rightHand}`;
  else if (gens.has("punch") || gens.has("sword-slash") || gens.has("sword-sweep")) out.Hit = `sfx:punch-hit@${p.rightHand}`;
  else if (gens.has("kick")) out.Hit = `sfx:punch-hit@${p.rightFoot}`;
  else if (gens.has("spin-attack")) out.Hit = `sfx:whoosh@${p.rightHand}`;
  if (gens.has("sword-slash") || gens.has("sword-sweep")) out.TrailOn = `sfx:sword-slash@${p.rightHand}`;
  if (gens.has("combo-3")) {
    out.Hit1 = `sfx:punch-hit@${p.leftHand}`;
    out.Hit2 = `sfx:punch-hit@${p.rightHand}`;
    out.Hit3 = `sfx:hit-heavy@${p.rightHand}`;
  }
  if (gens.has("ground-slam")) out.Slam = `sfx:hit-heavy@${p.leftFoot}`;
  if (gens.has("cast")) out.Release = `sfx:magic-cast@${p.rightHand}`;
  else if (gens.has("throw")) out.Release = `sfx:whoosh@${p.rightHand}`;
  if (gens.has("dash")) out.Burst = "sfx:dash";
  if (gens.has("swim")) out.Stroke = "sfx:splash";
  if (gens.has("knockdown") || gens.has("death")) out.Ground = `sfx:hit-heavy@${p.torso}`;
  return out;
}

function eq(param: string, value: boolean | number, op = "=="): { param: string; op: string; value: boolean | number } {
  return { param, op, value };
}

export function compileAnimGraph(spec: AnimGraphSpec, paths: AnimGraphPaths): CompiledAnimGraph {
  const rig = spec.rig ?? "R15";
  const name = pascal(spec.name ?? "Character");
  const locomotion = spec.locomotion ?? true;
  const actionNames: string[] = [];
  const gens = new Set<string>();
  for (const pack of spec.packs ?? []) {
    const def = ANIM_PACKS[pack];
    if (!def) throw new Error(`unknown pack ${pack}`);
    for (const g of def.clips) {
      gens.add(g);
      if (!STATE_CLIPS.has(g)) actionNames.push(clipNameFor(g));
    }
  }
  for (const a of spec.actions ?? []) {
    if (a in ANIM_GENERATORS) {
      gens.add(a);
      actionNames.push(clipNameFor(a as GeneratorName));
    } else actionNames.push(pascal(a));
  }
  if (locomotion) for (const g of LOCOMOTION) gens.add(g);
  const animations: Record<string, string> = {};
  const add = (clip: string): void => {
    animations[clip] = spec.animations?.[clip] ?? "rbxassetid://0";
  };
  const states: Record<string, unknown> = {};
  const anyState: Array<Record<string, unknown>> = [];
  const params: Record<string, number | boolean> = { speed: 0, airborne: false, jumping: false, climbing: false, verticalSpeed: 0 };
  const walk = spec.walkSpeed ?? 8;
  const run = spec.runSpeed ?? 16;
  if (locomotion) {
    for (const g of LOCOMOTION) add(clipNameFor(g));
    // Shift-lock and shooter cameras keep the character facing the camera: moving back or sideways plays these.
    const directional: Record<string, string> = {};
    if (gens.has("walk-back")) directional.back = clipNameFor("walk-back");
    if (gens.has("strafe-left")) directional.left = clipNameFor("strafe-left");
    if (gens.has("strafe-right")) directional.right = clipNameFor("strafe-right");
    for (const clip of Object.values(directional)) add(clip);
    const toAir = [
      { to: "Jump", when: [eq("jumping", true)], fade: 0.1 },
      { to: "Fall", when: [eq("airborne", true), eq("verticalSpeed", -4, "<")], fade: 0.25 },
    ];
    const crouchClips = (["crouch", "crouch-walk"] as const).filter((g) => gens.has(g));
    states.Ground = {
      blend: {
        param: "speed",
        points: [
          { at: 0, anim: "Idle" },
          { at: walk, anim: "Walk", speed: walk },
          { at: run, anim: "Run", speed: run },
        ],
      },
      ...(Object.keys(directional).length ? { directional, directionalSpeed: walk } : {}),
      fade: 0.2,
      transitions: [...toAir, ...(crouchClips.length ? [{ to: "Crouch", when: [eq("crouching", true)], fade: 0.2 }] : [])],
    };
    if (crouchClips.length) {
      // Gameplay sets it: graph:setParam("crouching", true). The sneak blends in at half the walk speed.
      const sneak = Math.round(walk * 50) / 100;
      for (const g of crouchClips) add(clipNameFor(g));
      states.Crouch = {
        ...(crouchClips.length === 2
          ? { blend: { param: "speed", points: [{ at: 0, anim: "Crouch" }, { at: sneak, anim: "CrouchWalk", speed: sneak }] } }
          : { anim: clipNameFor(crouchClips[0]!) }),
        fade: 0.2,
        transitions: [{ to: "Ground", when: [eq("crouching", false)], fade: 0.2 }, ...toAir],
      };
      params.crouching = false;
    }
    if (gens.has("swim")) {
      add("Swim");
      states.Swim = { anim: "Swim", fade: 0.25, transitions: [{ to: "Ground", when: [eq("swimming", false)], fade: 0.25 }] };
      anyState.push({ to: "Swim", when: [eq("swimming", true)], fade: 0.25 });
      params.swimming = false;
    }
    if (gens.has("sit")) {
      add("Sit");
      states.Sit = { anim: "Sit", fade: 0.3, transitions: [{ to: "Ground", when: [eq("seated", false)], fade: 0.3 }] };
      anyState.push({ to: "Sit", when: [eq("seated", true)], fade: 0.3 });
      params.seated = false;
    }
    states.Jump = { anim: "Jump", fade: 0.1, transitions: [{ to: "Fall", when: [eq("verticalSpeed", 0, "<")], after: 0.2, fade: 0.3 }, { to: "Land", when: [eq("airborne", false)], after: 0.1, fade: 0.08 }] };
    states.Fall = { anim: "Fall", fade: 0.3, transitions: [{ to: "Land", when: [eq("airborne", false)], fade: 0.08 }] };
    states.Land = {
      anim: "Land",
      fade: 0.08,
      transitions: [
        { to: "Ground", when: [eq("speed", 2, ">")], after: 0.12, fade: 0.2 },
        { to: "Ground", after: 0.35, fade: 0.25 },
      ],
    };
    states.Climb = { anim: "Climb", fade: 0.15, transitions: [{ to: "Ground", when: [eq("climbing", false)], fade: 0.2 }] };
  } else {
    states.Idle = { anim: "Idle" };
    add("Idle");
  }
  const actions: Record<string, unknown> = {};
  const holds = new Set([...HOLD_ACTIONS].map((g) => clipNameFor(g as GeneratorName)));
  for (const a of [...new Set(actionNames)]) {
    add(a);
    actions[a] = { anim: a, fade: 0.08, ...(holds.has(a) ? { hold: true } : {}) };
  }
  const markers: Record<string, string> = { ...defaultMarkers(gens, rig) };
  if (spec.sfx) {
    for (const [m, sound] of Object.entries(soundMarkers(gens, rig))) markers[m] = markers[m] ? `${markers[m]};${sound}` : sound;
  }
  Object.assign(markers, spec.markers ?? {});
  const config: Record<string, unknown> = {
    name,
    rig,
    animations,
    initial: locomotion ? "Ground" : "Idle",
    states,
    ...(locomotion ? { anyState: [{ to: "Climb", when: [eq("climbing", true)], fade: 0.15 }, ...anyState] } : {}),
    ...(Object.keys(actions).length ? { actions } : {}),
    ...(Object.keys(markers).length ? { markers } : {}),
    params,
  };
  const configLuau = [
    "--!nonstrict",
    `-- RGblox AnimGraph config: ${name} (generated by anim_build; see ADR-011). A plain data module: nonstrict because`,
    "-- strict mode cannot infer mixed literal tables (number and boolean condition values) without casts.",
    "-- animations: replace rbxassetid://0 with published ids (right-click each KeyframeSequence > Save to Roblox).",
    "-- Unpublished clips preview in Studio only. markers: marker name -> \"vfx-preset@PartName\", \"stop:vfx-preset\" or",
    "-- \"sfx:cue@PartName\" (SfxPlayer; \"sfx:footstep\" follows the floor material), several joined with \";\".",
    ...((states.Ground as { directional?: unknown } | undefined)?.directional ? ["-- Ground.directional: clips for moving back or sideways while facing the camera (shift-lock, shooter cameras)."] : []),
    ...(states.Crouch ? ['-- Crouch follows params.crouching, which gameplay sets: graph:setParam("crouching", true).'] : []),
    "",
    "type Param = number | boolean",
    "type Condition = { param: string, op: string, value: Param }",
    "type Transition = { to: string, when: { Condition }?, after: number?, fade: number? }",
    "type BlendPoint = { at: number, anim: string, speed: number? }",
    "type StateDef = {",
    "\tanim: string?,",
    "\tblend: { param: string, points: { BlendPoint } }?,",
    "\tdirectional: { [string]: string }?,",
    "\tdirectionalSpeed: number?,",
    "\tspeed: number?,",
    "\tfade: number?,",
    "\ttransitions: { Transition }?,",
    "}",
    "type ActionDef = { anim: string, fade: number?, speed: number?, weight: number?, priority: string?, hold: boolean? }",
    "export type Config = {",
    "\tname: string?,",
    "\trig: string?,",
    "\tanimations: { [string]: string },",
    "\tinitial: string,",
    "\tstates: { [string]: StateDef },",
    "\tanyState: { Transition }?,",
    "\tactions: { [string]: ActionDef }?,",
    "\tmarkers: { [string]: string }?,",
    "\tparams: { [string]: Param }?,",
    "}",
    "",
    `local config: Config = ${luauValue(config)}`,
    "",
    "return config",
    "",
  ].join("\n");
  const animFolder = luauPathExpr(paths.animations);
  const runtimeFolder = luauPathExpr(paths.runtime);
  const driverLuau = [
    "--!strict",
    `-- RGblox AnimGraph driver: ${name} (generated by anim_build; see ADR-011).`,
    "-- Replaces the default Animate script on the local character and drives the graph from the Humanoid.",
    "-- Gameplay code: AnimGraph.get(character):playAction(\"Punch\").",
    'local Players = game:GetService("Players")',
    "",
    `local runtime = ${runtimeFolder}`,
    `local animations = ${animFolder}`,
    'local AnimGraph = require(runtime:WaitForChild("AnimGraph") :: ModuleScript) :: any',
    `local config = require(animations:WaitForChild(${luauString(`${name}AnimConfig`)}) :: ModuleScript) :: any`,
    'local vfxModule = runtime:FindFirstChild("VfxPlayer")',
    "local VfxPlayer: any = nil",
    'if vfxModule and vfxModule:IsA("ModuleScript") then',
    "\tVfxPlayer = require(vfxModule) :: any",
    "end",
    'local sfxModule = runtime:FindFirstChild("SfxPlayer")',
    "local SfxPlayer: any = nil",
    'if sfxModule and sfxModule:IsA("ModuleScript") then',
    "\tSfxPlayer = require(sfxModule) :: any",
    "end",
    "",
    "local function onCharacter(character: Model)",
    '\tlocal humanoid = character:WaitForChild("Humanoid") :: Humanoid',
    '\tlocal animator = humanoid:WaitForChild("Animator") :: Animator',
    '\tlocal defaultAnimate = character:FindFirstChild("Animate")',
    '\tif defaultAnimate and defaultAnimate:IsA("BaseScript") then',
    "\t\tdefaultAnimate.Enabled = false",
    "\t\tfor _, track in animator:GetPlayingAnimationTracks() do",
    "\t\t\ttrack:Stop(0)",
    "\t\tend",
    "\tend",
    "\tlocal graph = AnimGraph.new(",
    "\t\tanimator,",
    "\t\tconfig,",
    "\t\t{ library = animations, vfx = VfxPlayer, sfx = SfxPlayer, character = character }",
    "\t)",
    "\tgraph:bindHumanoid(humanoid)",
    "\tgraph:start()",
    "end",
    "",
    "local player = Players.LocalPlayer",
    "if player.Character then",
    "\ttask.spawn(onCharacter, player.Character)",
    "end",
    "player.CharacterAdded:Connect(onCharacter)",
    "",
  ].join("\n");
  return { name, config, configLuau, driverLuau, clipsNeeded: Object.keys(animations), markers };
}

// ---------------------------------------------------------------------------------------------------------------
// IK driver

export interface IkSpec {
  name?: string;
  footPlant?: boolean;
  lookAt?: "camera" | "none";
  lookWeight?: number;
}

export function compileIkDriver(spec: IkSpec, runtimePath: string[]): { name: string; driverLuau: string; features: string[] } {
  const name = pascal(spec.name ?? "Character");
  const footPlant = spec.footPlant ?? true;
  const look = spec.lookAt ?? "camera";
  const weight = Math.min(1, Math.max(0, spec.lookWeight ?? 0.5));
  const features = [...(footPlant ? ["footPlant"] : []), ...(look === "camera" ? ["lookAtCamera"] : [])];
  const body = [
    ...(footPlant ? ["\trig:footPlant(true)"] : []),
    ...(look === "camera" ? [`\trig:lookAtCamera(true, ${luauNumber(weight)})`] : []),
  ];
  const driverLuau = [
    "--!strict",
    `-- RGblox IK driver: ${name} (generated by anim_build; see ADR-011).`,
    "-- Procedural IK on the local character (R15): foot planting and head look-at. Gameplay code can call",
    "-- rig:reach(\"Right\", part, 1) or rig:lookAt(part) on the rig this script creates.",
    'local Players = game:GetService("Players")',
    "",
    `local runtime = ${luauPathExpr(runtimePath)}`,
    'local IKRig = require(runtime:WaitForChild("IKRig") :: ModuleScript) :: any',
    "",
    "local function onCharacter(character: Model)",
    '\tcharacter:WaitForChild("Humanoid")',
    "\tlocal rig = IKRig.new(character)",
    ...body,
    "end",
    "",
    "local player = Players.LocalPlayer",
    "if player.Character then",
    "\ttask.spawn(onCharacter, player.Character)",
    "end",
    "player.CharacterAdded:Connect(onCharacter)",
    "",
  ].join("\n");
  return { name, driverLuau, features };
}
