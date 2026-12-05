# ADR-011: Character Animation Engine (`anim_build`) & Niagara-Style VFX Engine (`vfx_build`)

- Status: accepted
- Date: 2026-12-03
- Decided by: owner (RidTheWann), 2026-12-03: widen the tools (cap 18 -> 20), character animation first, all-rounder
  VFX that many users can adapt, built directly at full quality
- Amended by: ADR-014 (sound cues in timelines and markers; tool ceiling 21), ADR-015 (new generators, packs, presets,
  QA rules), ADR-016 (generated texture sheets)

## Context

RGblox already compiles 3D models (`model_build`, ADR-007/010), GUIs (`gui_build`, ADR-008/009) and worlds
(`world_build`, ADR-010). The owner has used `gui_build` and `model_build` through Google Antigravity (Gemini 4 Neon,
effort Xhigh) on a live game (`docs/VERIFY-ON-DESKTOP.md`, owner report R1). What was missing is motion. The owner asked
for animation and VFX tooling "like Unreal Engine":

- **Animation Sequence / Skeleton / AnimNotify** -> Roblox `KeyframeSequence` -> `Keyframe` -> nested `Pose` (per
  Motor6D joint) and `KeyframeMarker` (fired by `AnimationTrack:GetMarkerReachedSignal`).
- **Animation Blueprint (state machine, BlendSpace1D, montages, layered blend)** -> `Animator` + `AnimationTrack`
  priorities, weights, speeds and fades; Roblox has no built-in state machine.
- **Control Rig / IK Rig** -> `IKControl` (`LookAt`, `Position`, ...).
- **Niagara (system, emitters, modules, event track, scalability)** -> `ParticleEmitter` (`Emit`, flipbooks, `Shape`,
  `Squash`, `Orientation`), `Beam`, `Trail`, lights, `Highlight`; Roblox has no system, timeline or scalability layer.

Only the ideas are borrowed (see `THIRD_PARTY_NOTICES.md`); no engine code or assets are used.

Constraints found during design:

1. **Tool ceiling.** `CLAUDE.md` capped tools at 18 and RGblox exposed 18. The owner decided to widen the cap to 20 for
   two dedicated tools.
2. **Animations need a publish step to play live.** A `KeyframeSequence` plays in a live server only after it is saved
   to Roblox as an Animation asset (Studio: right-click > Save to Roblox). In Studio,
   `KeyframeSequenceProvider:RegisterKeyframeSequence` gives a temporary id for previews. RGblox never uploads
   (ADR-004, threat model); it prepares the asset, the runtime and the config the owner pastes ids into.
3. **No network calls** (`CLAUDE.md`): hosted AI motion services were rejected.
4. **Pre-existing builder bugs found during recon** (all fixed first, because animation and VFX depend on them):
   - `model_build`/`world_build`/`gui_build` emitted `NumberSequence`/`ColorSequence` as `[{ Time, Value }]` and
     enums as `{ "Enum": "Name" }`. `rojo build` 7.7.1 rejects both. Rojo's canonical forms are
     `{ "NumberSequence": { "keypoints": [{ "time", "value", "envelope" }] } }`, the `ColorSequence` equivalent with
     `color`, and implicit enum strings. GUI `.model.json` files therefore never built with Rojo.
   - Luau builders started statements with `(nX :: any).Prop = ...`; after another statement Luau parses that as an
     ambiguous call, so no generated builder script parsed.
   - The `light_fixture` volumetric `Beam` had no attachments set and rendered nothing.
5. **Refs.** `Beam`/`Trail` attachments and welds are references. Rojo 7.7.1 resolves `Rojo_Id` +
   `Rojo_Target_<Property>` attributes (checked during design by building and reading the rbxm back in Lune). Ids must
   be unique per build: duplicates resolve to nil, so ids are scoped per model.

## Options considered

Animation:

- **A. Keyframe compiler + AnimGraph + IK layer (chosen).** Procedural generators written with animation principles
  (anticipation, overshoot, follow-through, offset, arcs) compile to `KeyframeSequence` for R15, R6 and custom rigs; a
  static `--!strict` AnimGraph runtime provides the state machine, a speed blend space, action slots and marker
  events; an IKRig runtime wraps `IKControl`. Standard Roblox pipeline; plays for every player once published.
- B. Per-frame procedural Motor6D animation only: no publish step, but lower quality, CPU per character and poor
  replication.
- C. External AI motion generation: violates the no-network rule. Roblox's own paid `generate_animation` stays in the
  `assets` skill.

VFX:

- **A. Niagara-style system compiler + runtime player (chosen).** Data-driven systems (emitters with spawn, shape,
  init, update and render settings, lights, a timeline and scalability) compile to native instances; the timeline
  travels with the template as a JSON attribute and a static `VfxPlayer` runs it.
- B. More particle presets inside `model_build`: no timeline, bursts, scalability or reuse.

Tool shape:

- **Two tools, `anim_build` (#19) and `vfx_build` (#20) (chosen by the owner).** One combined tool would save a slot
  but would mix two schemas and two QA vocabularies in one description.

## Decision

### 1. Codec fixes shared by all builders

- `src/core/seq.ts`: canonical sequence builders and `implicitEnums`; `gui.ts`, `model3d.ts` and `world.ts` emit only
  Rojo-valid forms. The push payload decoder, the comparator (`values.ts`) and the Luau emitter accept both the
  canonical and the legacy sequence forms, so older files still push.
- `src/core/refs.ts`: `scopeRojoRefs` makes `Rojo_Id`s unique per model; `light_fixture` beams now link their
  attachments.
- `src/core/luau-emit.ts`: builders declare `local nX: any = Instance.new(...)` and assign `nX.Prop` / `nX["Prop"]`
  (parses everywhere), use class-aware enums (`Pose.EasingStyle` -> `PoseEasingStyle`, `ParticleEmitter.Shape` ->
  `ParticleEmitterShape`, `KeyframeSequence.Priority` -> `AnimationPriority`, ...) and resolve refs into direct
  assignments.

### 2. `anim_build` (tool #19; `src/core/anim.ts`, `anim-generators.ts`, `anim-build.ts`)

- **Rigs:** `R15`, `R6` (C0 frames handled so generators stay rig-agnostic) and `custom` (`joints: [{ name, parent }]`
  with one root, plus `jointMap` from semantic joints to part names).
- **Clip spec:** keyframes with per-joint `rot` (degrees, `CFrame.Angles` order) and `pos`, per-pose
  `PoseEasingStyle`/`Direction` (default `CubicV2`), `ground: true` to keep the support foot planted, markers, `loop`,
  `priority`, `layer` (`full` or `upper`).
- **22 generators:** locomotion `idle`, `walk`, `run`, `jump`, `fall`, `land`, `climb`; combat and interaction
  `punch`, `combo-3`, `sword-slash`, `slap`, `throw`, `grab`, `carry`, `block`, `hit-react`, `knockdown`; emotes `wave`,
  `cheer`, `dance`; creatures `pet-hop`, `pet-float`. Parameters: `style` (`smooth`, `snappy`, `weighty`), `speed`,
  `intensity` (clamped to joint limits), `mirror`. Gameplay markers act like AnimNotifies (`Hit`, `Hit1..3`,
  `Release`, `Grab`, `TrailOn`/`TrailOff`, `Launch`, `Land`, `Ground`, `Peak`).
- **6 packs:** `locomotion`, `brawler`, `sword-fighter`, `steal-and-slap`, `emotes`, `pet`; several clips compile to one
  `Folder` of `KeyframeSequence`s.
- **Anim QA (13 rules, 0-100, A-F):** `too-few-keyframes`, `zero-length`, `marker-out-of-range`, `unknown-joint`,
  `root-drift`, `loop-pop`, `joint-limit` (R15 anatomical ranges), `pose-snap`, `linear-only`, `missing-hit-marker`,
  `missing-anticipation`, `priority-mismatch`, `keyframe-bloat`.
- **Modes:** `build` (generator, pack or custom clip; dry runs return QA without the large model), `graph` (config,
  client driver, AnimGraph runtime, plus VfxPlayer when markers play VFX), `ik` (client driver + IKRig runtime),
  `inspect`, `presets`.
- **Generated graph config** is a typed `--!nonstrict` data module: strict mode cannot infer mixed literal tables
  (number and boolean condition values) without casts on every entry. The driver and runtimes are `--!strict`.
- **Runtimes (static, `--!strict`, `src/luau/runtime/*.luau`, embedded by `scripts/gen-runtime.mjs`):**
  - `AnimGraph`: states with a clip or a 1D blend space, parameter transitions and any-state transitions, action slots
    with fade, weight and priority, marker callbacks and marker -> VFX specs (`preset@Part`, `stop:preset`), Humanoid
    binding, a per-character registry (`AnimGraph.get`), and Studio previews through `KeyframeSequenceProvider` while
    ids are still `rbxassetid://0`.
  - `IKRig`: head look-at (point, part or camera), foot planting by raycast and hand reach, all on `IKControl`.

### 3. `vfx_build` (tool #20; `src/core/vfx.ts`)

- **System model:** `{ emitters, lights, timeline, scalability, duration, loop, follow, size, orient, cullDistance,
  palette, scale, intensity, textures }`. Emitter types: `particles`, `beam`, `trail` and `shell` (a welded
  ForceField/Neon/Glass part for shields and pulses). Particle settings follow Niagara's module split (spawn, shape,
  init, update, render, including flipbooks, `Squash`, `Orientation`, `LockedToPart`, `VelocityInheritance`). Beams
  can follow a target (`followTarget`, the `RGbloxEnd` attachment).
- **Output:** an invisible, anchored, non-colliding root `Part` with attachments, emitters, lights and an `RGbloxVfx`
  JSON attribute (version, loop, duration, max lifetime, cull distance, scalability, timeline). Burst counts are
  resolved at compile time and scaled by intensity.
- **28 presets in 6 families:** combat (`hit-spark`, `slap-impact`, `slash-arc`, `impact-shockwave`, `explosion`,
  `muzzle-flash`), magic (`magic-aura`, `heal-pulse`, `portal`, `fireball`, `lightning-strike`, `ice-shatter`,
  `poison-cloud`), sci-fi (`energy-beam`, `teleport`, `shield-bubble`), environment (`campfire`, `rain`, `snow`,
  `fireflies`, `storm`), reward (`cash-burst`, `level-up`, `confetti`, `mutation-aura` with 14 variants: `common`,
  `uncommon`, `rare`, `epic`, `legendary`, `mythic`, `gold`, `diamond`, `rainbow`, `glitch`, `neon`, `shadow`, `lava`,
  `galaxy`), movement (`dash-trail`, `footstep-dust`, `weapon-trail`). Any preset takes `palette`, `scale`,
  `intensity` and a partial `system` whose emitters and lights merge by name, so users derive their own looks without
  rewriting systems. `bundle` compiles several presets into one `Folder`. Default textures are Roblox's built-in
  `rbxasset://textures/particles/*` files, so presets work without uploads or moderation.
- **10 timeline events:** `burst`, `enable`, `disable`, `tween`, `flash`, `shake`, `highlight`, `sound`, `jitter`,
  `flicker`; each can repeat (`every`, loops only) or require a quality tier (`minQuality`).
- **VFX QA (13 rules, 0-100, A-F):** `particle-budget`, `overdraw-risk`, `beam-missing-attachments`,
  `trail-missing-attachments`, `vfx-light-overload`, `excessive-emitters`, `oneshot-never-ends`, `dead-emitter`,
  `timeline-unknown-target`, `long-lifetime`, `missing-scalability`, `vfx-collision-waste`, `placeholder-texture`.
- **Modes:** `build` (preset, custom system or bundle; `write: true` also writes the runtime), `runtime`, `inspect`,
  `presets`.
- **Runtime `VfxPlayer` (static, `--!strict`):** play at a BasePart, Attachment, Model, Vector3 or CFrame; weld-follow;
  ref binding from `Rojo_Target_*` attributes so natively pushed templates work; Luau-builder templates; quality tiers
  (manual or from the client's graphics level); distance culling; an active-system budget; the timeline scheduler;
  accessible camera shake; automatic cleanup.

### 4. Shared safety and surface

- Both tools follow the builder model: dry run unless `write: true`; paths stay inside the project; scripts are
  replaced only when RGblox wrote them (header check); an edited runtime is kept, never overwritten.
- `CLAUDE.md`: `<= 20 tools`. Shorthands `a:` / `/anim` and `fx:` / `/vfx` in `compact_prompt`.
- Skills `animation` and `vfx` (references with Luau examples that type-check and JSON examples that compile to grade
  A), agent `animator`, trigger corpus (6 + 5 prompts each) and outcome cases, eval mocks for both tools. The `assets`,
  `ui`, `modeling-3d` and `world-lighting` skills now point animation and VFX requests to the new skills.

## Evidence

`docs/CAPABILITIES.md` ("Character animation & VFX") and Phase 12 in `docs/PROGRESS.md`. In short, from
`packages/mcp-server/tests/motion.test.ts`, `unit.test.ts` and `bundle.test.ts`:

- Every generator x style x rig (R15, R6) compiles to grade A with no QA issues; packs, mirroring and custom rigs
  (joint tree, semantic joint map, invalid trees rejected) compile; each Anim QA rule fires on a crafted bad clip; the
  JSON examples in the skill references compile to grade A.
- Every VFX preset and aura variant compiles to grade A with unique ref ids; overrides merge; each VFX QA rule fires.
- Tool handlers run against a fixture project (dry run, write, inspect, graph, ik, runtime ownership rules).
- `scripts/gen-runtime.mjs --check` keeps the embedded runtimes in sync; the pure parts of AnimGraph (conditions,
  transitions, blend weights, marker specs) and VfxPlayer (template names, quality scaling, timeline scheduling,
  cleanup time) run in Lune; Luau builders for VFX and clips execute in Lune and link beams and markers.
- Runtimes and generated scripts pass `luau-lsp analyze` with Roblox definitions, selene and StyLua.
- `rojo build` 7.7.1 succeeds for every anim pack, VFX preset and variant, 3D template, GUI template and world biome.
- The bundled server lists 20 tools over stdio and runs both new tools.

## Consequences

- Tool count 18 -> 20; `_tools.json` grows by two schemas.
- Owner report R2 shows an RGblox sword-slash animation and a reworked RGblox slash VFX in use in the owner's game
  (`verified-in-studio`, partial, in `docs/CAPABILITIES.md`). It also found the `slash-arc` beam rendering as a
  vertical ribbon, since made camera-facing (Studio re-check: VERIFY step 14.4). The rest of the in-game behaviour
  (AnimGraph blending and actions, marker timing, IKControl solving, particle rendering in Play, built-in texture
  paths, follow, camera shake) stays `unverified` until the owner runs steps 13 and 14 of
  `docs/VERIFY-ON-DESKTOP.md`.
- Publishing animations remains a manual Studio step; the generated config holds `rbxassetid://0` until then.
- Files written before this change with legacy sequence arrays still push (the decoder accepts both forms), but they
  still do not build with Rojo until rebuilt.
