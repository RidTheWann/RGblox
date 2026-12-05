# ADR-015: Upgrades to the 3D, world, animation, VFX, sync and verification capabilities

- Status: accepted
- Date: 2026-12-04
- Decided by: owner (RidTheWann), 2026-12-04: "upgrade every existing capability except GUI and icons; research deeply
  for certain answers and apply them to my project". The owner handed the how to research: every item below cites the
  finding it rests on in `docs/research/2026-12-04-sfx-and-builders.md`.
- Amends: ADR-002 (Studio tools), ADR-004 (guard), ADR-007/009/010 (3D, world), ADR-011 (animation, VFX)
- Related: ADR-014 (`sfx_build`)

## Context

Research against Roblox's own documentation and engine artifacts (creator docs at `8708297`, client 0.749) found three
defects in what RGblox ships, platform features RGblox does not use yet, and newer releases of its pinned toolchain:

- **Defects.** (1) `world_build`'s Luau lighting applier sets `Enum.LightingTechnology.Future`: that enum does not
  exist, so the applier errors on its first line in Studio; its files set `Lighting.Technology`, which is deprecated,
  not scriptable and superseded by `LightingStyle` and `PrioritizeLightingQuality`. (2) The terrain generator starts
  with `Terrain:Clear()`, which erases all terrain in the place, not only what it generates. (3) `verify_playtest`
  scenarios call Studio tools over RGblox's own connection, which the client's guard never sees, and the runner only
  refused a blocklist: Studio's newer `subagent` and `submit_feedback` tools were open to a scenario file. Separately,
  Claude calling Studio's `subagent` was not something the guard knew to ask about.
- **Platform features.** `ProceduralModel` (parametric models regenerated from attributes in Studio),
  `Workspace.GlobalWind` and `WindAffectsDrag`, `Terrain:WriteVoxels` with fractional occupancy (smooth slopes at the
  4-stud voxel size), per-material terrain colours, documented particle flipbook blending, Studio's input simulation
  tools (`character_navigation`, `user_keyboard_input`, `user_mouse_input`), animation markers, and performance guidance
  on small shadow casters and touch/query flags.
- **Toolchain.** selene 0.33.0 and Lune 0.11.2 (Roblox-faithful fixes for sequences, refs, `CFrame.lookAt` and
  `PhysicalProperties`) are out; StyLua, luau-lsp and Rojo are current.

## Options

- Fix the defects only (rejected: the owner asked for upgrades, and the platform offers more).
- Rebuild the builders around new Roblox systems: official Animation Graph assets, `EditableMesh`, CSG (rejected:
  graph wiring is a hidden non-scriptable property and graphs must be published; edited meshes and unions need uploads
  or engine services that cannot be written from files or tested headless).
- **Chosen: fix the defects, then extend each builder along what Roblox documents and the pinned toolchain can build
  and test headless**, keeping every existing output format, tool name and safety rule.

## Decision

**World (`world_build`).**
- Lighting: files and the Luau applier set `LightingStyle` (`Realistic` for moods that need soft shadows and depth,
  `Soft` for flat stylized moods) and `PrioritizeLightingQuality` (on for moods whose look depends on shadows), never
  `Technology`. The applier also sets `Workspace.GlobalWind` for the mood.
- Terrain: the generator writes smooth voxels with `WriteVoxels` in 64-voxel chunks (fractional occupancy from a
  fractal noise height field), layers materials by height and slope, sets the biome's terrain material colours, grass
  length and wind, and clears only the box it generates. Never `Terrain:Clear()`.
- New biomes: `desert-canyon`, `snowy-peaks`, `volcanic-crater`, `enchanted-forest`.
- World QA gains `shadow-softness-ignored` (soft shadows asked for with `LightingStyle = Soft`) and
  `deprecated-lighting-technology` (custom overrides that still set `Technology`).

**3D (`model_build`).**
- `format: "procedural"`: a `ProceduralModel` whose generator ModuleScript rebuilds the model and exposes its palette
  colours, a `Detail` switch and uniform resizing through `Size` as attributes the owner changes in Studio.
- Node kind `voxel`: layered character grids with a palette, merged greedily into as few boxes as possible (the
  owner's games use voxel creatures, owner report R1).
- `assembly: "welded"`: one root part, every other part welded to it with `WeldConstraint`s and unanchored, so a prop
  can be moved, tweened or carried as one; QA `unwelded-loose-part` flags loose unanchored parts.
- Performance per Roblox's guidance: parts smaller than half a stud stop casting shadows, decorative non-colliding
  parts also turn off `CanTouch`; QA `tiny-shadow-caster` flags the rest.

**Animation (`anim_build`).**
- New generators: `crouch`, `crouch-walk`, `roll`, `dash`, `swim`, `sit`, `strafe-left`, `strafe-right`, `walk-back`,
  `kick`, `spin-attack`, `ground-slam`, `cast`, `death`, `victory`; new packs `movement-plus`, `martial`, `mage`.
- `walk`, `run`, `crouch-walk`, the strafes and `walk-back` carry `Footstep` markers at each foot contact.
- AnimGraph: directional locomotion (strafe and backpedal states chosen from the move direction relative to facing,
  for shift-lock and shooter cameras), and marker specs `sfx:<cue>[@Part]`, with `Footstep` played per floor material
  through `SfxPlayer` (ADR-014).

**VFX (`vfx_build`).**
- New presets: `charge-up`, `water-splash`, `stun-stars`, `burn`, `electric-shock`, `poof`, `loot-beam` and
  `fireworks`. (The first draft listed `fireball`, `portal`, `teleport` and `confetti`, which already existed, and
  `ground-slam` and `snowfall`, which `impact-shockwave` and `snow` already are.)
- Weather, smoke and dust follow `Workspace.GlobalWind`: `WindAffectsDrag` with a `Drag` above 0, which the docs
  require; rain gains downward acceleration because drag also slows its fall.
- Streaks: with `Orientation = VelocityParallel` the docs prescribe a negative `Squash`. Six presets (`hit-spark`,
  `explosion`, `ice-shatter`, `teleport`, `rain`, `storm`) had it positive, which squeezes each particle along its
  travel; they now stretch.
- An emitter under an `Attachment` spawns from the attachment's point, so `rain` and `storm` emitted from one point
  30 studs up. A shaped emitter away from the root now sits on its own invisible volume part welded to the root.
- QA rules `squash-orientation` and `wind-without-drag` (15 rules). Flipbook emitters may blend frames
  (`FlipbookBlendFrames`).
- Timeline `sound` events take a `cue` played through `SfxPlayer`; presets name their matching cues.
- `VfxPlayer.projectile(name, from, to, opts)`: flies a looping system to a point or homes on a part, optionally in
  an arc, then plays its impact on arrival.

**Sync and verification.**
- `verify_playtest`: scenarios may call only a fixed list of read-only, playtest and input tools; new steps `move_to`
  (`character_navigation`), `keys` (`user_keyboard_input`), `mouse` (`user_mouse_input`) and `wait_until` (polls a
  Luau condition up to a timeout).
- Guard: Studio's `subagent` is an `ask` outside handoff (threat model T23); handoff behaves as for other Studio writes.
- Curated properties for pull and diff cover the Audio API classes, `SoundService.DefaultListenerLocation`, the new
  `Lighting` properties, `Workspace.GlobalWind` and `ProceduralModel`.
- Toolchain: selene 0.33.0 and Lune 0.11.2, sha256-pinned in `tools.lock.json`.

## Evidence

Tests in `tests/upgrades.test.ts` unless noted; Studio behaviour stays unverified until `docs/VERIFY-ON-DESKTOP.md`
steps 20-24 report back.

- World: no mood emits `Technology`; every mood's Luau applier runs under Lune and sets style, quality and wind;
  terrain writes smooth voxels inside its box, clears only that box and names documented materials; scripts pass
  luau-lsp `--!strict` and selene; four new biomes compile at grade A; the two lighting QA rules fire.
- Guard: Studio's `subagent` is asked about outside handoff and passes in handoff. Playtest: tools outside the
  allowlist are refused without being called; `move_to`, `keys`, `mouse` and `wait_until` drive the mocked tools.
- 3D: voxel grids merge greedily without z-fighting; welded assemblies unanchor all but the root and weld to it; QA
  flags loose parts and tiny shadow casters; `format: "procedural"` regenerates under Lune and Rojo resolves its ref.
- Animation: all 37 generators compile with no QA issues in every style on R15 and R6 (`tests/motion.test.ts`); gaits
  mark foot contacts and mirroring swaps them; full turns ignore intensity; QA measures the arc between keys
  (a quarter turn read as 2,571 deg/s before) and accepts an angle's 360-degree twin; `directionState` under Lune;
  graphs gain Crouch, Swim, Sit, directional clips and a held Death.
- VFX: eight presets compile with no issues and name existing cues; weather and smoke follow the wind with drag;
  every `VelocityParallel` streak has a negative squash; no shaped emitter sits under an Attachment; the two new QA
  rules fire; `_projectileStep` under Lune; all 36 presets build with Rojo (`tests/motion.test.ts`).

## Consequences

- Saved places that relied on `Technology = Future` from older RGblox files keep it until the owner rebuilds lighting;
  new output never sets it.
- Terrain generation is slower per stud than 8-stud blocks but smooth; it yields between chunks.
- Everything Studio-dependent here (procedural regeneration, terrain look, wind, strafing, projectiles, input steps)
  stays unverified until `docs/VERIFY-ON-DESKTOP.md` steps 19-21 run.
