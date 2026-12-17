---
name: animation
description: Author character animations with `anim_build`, an engine-style animation toolset for Roblox: 38 procedural R15/R6 clips in smooth, snappy or weighty timing (locomotion, crouch, swim, sit, strafes and backpedal, roll, dash, punches, combos, kicks, sword, slaps, spin attack, ground slam, spellcasting, reactions, death, emotes, pets) in 9 packs, custom keyframe clips with markers, upper-body layering, an AnimGraph state machine (speed blend space, directional strafes for shift-lock cameras, crouch, swim, sit, marker VFX and sounds), IK (foot planting, head look-at, hand reach) and a 15-rule Anim QA. Use when the user wants character animations, attack or combo clips, walk, run or strafe cycles, emotes, an animation state machine, animation markers, or IK. Not for particle effects (`rgblox:vfx`), sounds (`rgblox:sfx`), static 3D models (`rgblox:modeling-3d`), Roblox's paid AI `generate_animation` (`rgblox:assets`), or uploading or publishing animations, which the owner does by hand in Studio.
allowed-tools: mcp__plugin_rgblox_rgblox__anim_build mcp__plugin_rgblox_rgblox__project_inspect Read Glob
---

# Character animation (`anim_build`)

`anim_build` writes KeyframeSequences (`.model.json`, or a `--!strict` Luau builder in script-sync projects) plus the
static runtimes that play them. It works like an engine animation toolset:

| Engine idea | RGblox |
| --- | --- |
| Animation sequence | `KeyframeSequence` with Keyframes, Poses and `KeyframeMarker`s |
| Montage sections / notifies | Markers (`Hit`, `Hit1..3`, `TrailOn`, `TrailOff`, `Release`, `Grab`, `Land`...) |
| Anim Blueprint state machine + blend space | `AnimGraph` runtime + generated config (`mode: "graph"`) |
| Layered blend per bone | `layer: "upper"` clips (carry, wave) layer over walk/run |
| Control Rig / IK | `IKRig` runtime on `IKControl` (`mode: "ik"`) |

## Workflow

1. `project_inspect` for the project mode and the folder mapped to `ReplicatedStorage` (default `src/shared`).
2. `anim_build` `mode: "presets"`: generators, packs, styles, joint names, joint limits and QA rules.
3. Dry run first. Pass `generator` or `pack` with `rig` (default `R15`), `style` (`smooth`, `snappy`, `weighty`),
   `speed`, `intensity` and `mirror`, or pass a custom `clip` (`references/clip-authoring.md`). The dry run returns
   each clip's QA (grade, length, keyframes, markers, issues) without the large model.
4. Fix QA until every clip is grade `A`, then `write: true`. Before calling the set done, ask the `rgblox:anim-critic`
   agent, then `rgblox:qa-judge` with its report. Default output: `src/shared/Animations/<Name>.model.json`.
5. Drive the clips with `mode: "graph"` (`graph: { packs, actions, markers, animations, walkSpeed, runSpeed }`). It
   writes `<Name>AnimConfig.luau`, a client driver `src/client/<Name>Animate.client.luau` (replaces the default
   `Animate` script) and the `AnimGraph` runtime (`references/animgraph-runtime.md`).
6. Optional `mode: "ik"` (`ik: { footPlant, lookAt: "camera" | "none", lookWeight }`) for foot planting and head
   look-at on R15.
7. Marker VFX: the graph maps markers to `vfx_build` presets (`Hit` -> `hit-spark@RightHand`, or `blade-hit@RightGripAttachment`
   on the blade for sword clips, `TrailOn` -> `weapon-trail@RightGripAttachment`, so the blade follows the grip, `TrailOff` ->
   `stop:weapon-trail`; `sword-sweep` uses the `weapon-trail-aether` variant). Build them with `vfx_build bundle=[...] write=true`
   (the graph reply lists `vfx_needed`). `graph: { sfx: true }` also adds sound markers (`Footstep` -> `sfx:footstep`
   by floor material, `Hit` -> `sfx:punch-hit@RightHand`...) played through SfxPlayer (`rgblox:sfx`).
8. Publishing is manual: in Studio, right-click each KeyframeSequence > Save to Roblox, then paste the ids into
   `config.animations`. Until then Studio previews unpublished clips through temporary ids; live servers cannot.
9. `/rgblox:push` (dry run first) to sync, then playtest. RGblox animations play in a live game in Studio (owner report
   R2); AnimGraph blending, IK and marker timing are not yet checked there (`docs/VERIFY-ON-DESKTOP.md` step 13).

## Packs and graph states

| Pack | Clips |
| --- | --- |
| `locomotion` | idle, walk, run, jump, fall, land, climb |
| `movement-plus` | crouch, crouch-walk, strafe-left, strafe-right, walk-back, swim, sit, roll, dash |
| `brawler`, `martial` | punch, combo-3, block, hit-react, knockdown; kick, spin-attack, ground-slam, death |
| `sword-fighter`, `steal-and-slap`, `mage` | sword-slash; slap, grab, carry, throw; cast (Charge, Release), victory |
| `emotes`, `pet` | wave, cheer, dance; pet-hop, pet-float |

With `locomotion` in the graph, movement clips become states, the rest actions (`playAction("Roll")`):

- `Ground` blends Idle/Walk/Run by speed. With `walk-back` and the strafes it also holds `directional` clips: while
  the character faces the camera (shift-lock, shooter cameras) and moves back or sideways,
  `AnimGraph.directionState(Humanoid.MoveDirection, LookVector)` picks `WalkBack`, `StrafeLeft` or `StrafeRight`.
- `Crouch` follows `graph:setParam("crouching", true)` from gameplay and blends Crouch into CrouchWalk at half the
  walk speed. `Swim` and `Sit` follow the Humanoid's Swimming and Seated states.
- `Death` plays on `Humanoid.Died` and freezes at its `Hold` marker; it needs `Humanoid.BreakJointsOnDeath = false`.
- `roll` and `spin-attack` turn a full circle in quarter keys, because poses interpolate along the shortest rotation;
  more than 180 degrees between two keys would turn the wrong way.

## Conventions (degrees, R15 faces -Z)

- `+X` raises an arm or thigh forward, bends an elbow, tilts the head or chest back. `-X` bends a knee.
- `+Y` turns left. `+Z` moves a right limb outward (left limbs use `-Z`). Mirroring negates Y and Z.
- Joints: `root`, `chest`, `head`, `upperArm.L/R`, `lowerArm.L/R`, `hand.L/R`, `upperLeg.L/R`, `lowerLeg.L/R`,
  `foot.L/R` (R6 merges them onto its six parts). `root.pos` moves the whole body; `ground: true` on a keyframe
  keeps the support foot planted.
- Easing applies from a key to the next one. Use `CubicV2` `In` into a strike and `Out` after it; `Linear` only for
  cycles.

## Priorities and layering

Locomotion uses `Idle`/`Movement`; attacks use `Action`; reactions use `Action2` so they interrupt attacks. Upper-body
clips (`layer: "upper"`) only pose the chest, head and arms, so legs keep walking underneath.

## Anim QA (13 rules)

| Code | Severity | Fix |
| --- | --- | --- |
| `too-few-keyframes`, `zero-length` | error | At least two keys and a positive length |
| `marker-out-of-range` | error | Marker time inside the clip |
| `unknown-joint` | error | Use semantic joints or real part names |
| `root-drift` | error | Looping clip must end where it starts |
| `loop-pop` | warning | First and last pose within 2 degrees |
| `joint-limit` | warning | Stay inside the R15 anatomical range |
| `pose-snap` | warning | Over 2400 deg/s: add time or an in-between key |
| `linear-only` | warning | Ease actions (CubicV2 In/Out) |
| `missing-hit-marker`, `missing-anticipation` | warning | Attacks need a `Hit` marker and a wind-up |
| `priority-mismatch` | warning | Locomotion below Action; attacks at Action or higher |
| `keyframe-bloat` | warning | 8-30 keys per second is enough |
| `barely-moves` | warning | No joint turns 2 degrees: even an idle breathes 3-6 degrees in the chest and head |
| `single-limb-motion` | warning | A full-body R15 action that moves or holds only one or two joints: add torso counter-rotation and follow-through |

Score: 100 minus 20 per error and 11 per warning, so grade `A` means no issue (ADR-041). Ship grade `A`. `mode: "inspect"` re-checks a file.

## Safety

Dry run by default; `write: true` only after the user agrees. Scripts are replaced only when RGblox wrote them, and an
edited runtime is kept, never overwritten. Never upload, publish or save the place.
