# SFX engine and capability upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `sfx_build` (tool #21: own synthesizer, sound atlas, `SfxPlayer` runtime) and upgrade world, 3D,
animation, VFX, playtest, guard and toolchain per the research.

**Architecture:** Pure TypeScript compilers in `src/core/` (DSP and synthesis in `src/core/audio/`), thin MCP handlers
in `src/tools/`, static `--!strict` Luau runtimes in `src/luau/runtime/` embedded by `scripts/gen-runtime.mjs`. Every
output is checked headless: Lune (MockStudio), luau-lsp, selene, StyLua, `rojo build`.

**Tech Stack:** Node 22 TypeScript (erasable syntax, `.ts` imports), zod, `node --test`; Luau; Lune 0.11.2, Rojo 7.7.1.

**Spec:** `docs/adr/ADR-014-sound-effects-engine.md`, `docs/adr/ADR-015-builder-and-pipeline-upgrades.md`; facts in
`docs/research/2026-12-04-sfx-and-builders.md`.

## Global Constraints

- At most 21 MCP tools; one summary line plus compact JSON; dry run unless `write: true`; writes stay inside the
  project and never overwrite files RGblox did not write.
- No network calls; no new runtime dependency (only `@modelcontextprotocol/sdk`, `zod`); no code copied from prior art.
- Audio: 48 kHz mono 16-bit WAV; loudness target -18 LUFS; peak ceiling -1 dBFS; import limits < 20 MB, < 7 min,
  ≤ 48 kHz; native sounds are exactly the eleven `rbxasset://sounds/...` files of client 0.749.
- Lighting output never sets `Technology`; terrain output never calls `Terrain:Clear()`.
- Repo text in English; reports to the owner in Indonesian; capability labels only with evidence.

## Review Focus

1. A kit with no recorded atlas still makes sound where a native client sound fits, and says which cues are silent.
2. A stale atlas (re-rendered after upload) is never paired with the old asset id (PCM hash check on record and build).
3. Rapid repeats of one cue (coins, footsteps) overlap instead of restarting one player (voice pool), within limits.
4. Generated terrain leaves terrain outside its box untouched.
5. A playtest scenario cannot reach any Studio tool outside the allowlist, including tools Roblox adds later.

---

### Task A1: Lighting fix (world_build)

**Files:** Modify `src/core/world.ts` (`LightingMoodSpec`, `LIGHTING_PRESETS`, `compileLightingRig`, `compileWorld`
attributes). Test `tests/upgrades.test.ts`.

- [ ] Test `lighting applier runs in Lune and sets LightingStyle`: for every mood, run `luauApplier` in Lune against a
  DataModel; expect no error, `Lighting.LightingStyle` set, `Workspace.GlobalWind` equal to the mood's wind; the
  applier text and `lightingProps` contain no `Technology`.
- [ ] Implement: `LightingMoodSpec` gains `style: "Realistic" | "Soft"`, `prioritizeQuality: boolean`,
  `wind: Vec3`; `ShadowSoftness` only with `Realistic`.
- [ ] Run tests; commit `fix(world): set LightingStyle instead of the deprecated Technology`.

### Task A2: Smooth, scoped terrain (world_build)

**Files:** Modify `src/core/world.ts` (`generateTerrainLuau`, new `TERRAIN_PROFILES`). Test `tests/upgrades.test.ts`.

- [ ] Test `terrain generator writes voxels inside its box only`: run the script in Lune with a recording fake
  `Terrain`; expect no `Clear` call, one `FillBlock(..., Air)` equal to the generated box, `WriteVoxels` calls at
  resolution 4 whose regions tile the box, occupancies in [0, 1] with some fractional values, materials from the
  biome profile, `SetMaterialColor` per profile colour.
- [ ] Implement fractal noise heights per profile (`island`, `hills`, `plaza`, `canyon`, `peaks`, `crater`), slope
  and height material layers, 32×32-column chunks with `task.wait()` between chunks.
- [ ] Run tests (plus luau-lsp/selene on the script); commit `feat(world): smooth voxel terrain scoped to its box`.

### Task A3: Playtest allowlist, input steps, guard `subagent`

**Files:** Modify `src/verify/playtest.ts`, `src/hooks/guard.ts`, `mock-studio/server.ts` (record input calls). Test
`tests/studio-tools.test.ts`, `tests/unit.test.ts`.

- [ ] Tests: `call: "subagent"` and `call: "submit_feedback"` fail the step; `move_to`, `keys`, `mouse` call
  `character_navigation`, `user_keyboard_input`, `user_mouse_input` with explicit `args` or args inferred from the
  live schema; `wait_until` passes when the polled code returns `true` within `timeout` (≤ 60 s) and fails after it;
  guard returns `ask` for `mcp__plugin_roblox-studio_windows__subagent` outside handoff and nothing in handoff.
- [ ] Implement `PLAYTEST_ALLOWED_TOOLS` (exported) and the four steps; guard case `subagent`.
- [ ] Run tests; commit `feat(playtest): allowlist scenario tools; input and wait_until steps; guard subagent`.

### Task A4: Toolchain bump

**Files:** Modify `tools.lock.json` (selene 0.33.0, Lune 0.11.2: url and sha256 of the release zips).

- [ ] Install with `node scripts/install-tools.mjs`, run the full suite, fix what Lune 0.11.2 exposes.
- [ ] Commit `chore(tools): selene 0.33.0 and Lune 0.11.2`.

### Task B1: Audio DSP core

**Files:** Create `src/core/audio/dsp.ts`, `src/core/audio/wav.ts`, `src/core/audio/synth.ts`. Test `tests/sfx.test.ts`.

**Produces:** `biquadCoeffs(type, f0, fs, q, gainDb?) -> {b0,b1,b2,a1,a2}` (normalized by a0);
`kWeighting(fs) -> [Coeffs, Coeffs]`; `integratedLoudness(x: Float32Array, fs) -> number` (LUFS, gated; ungated
for clips under 400 ms); `peakDb(x)`, `dcOffset(x)`, `loopSeam(x) -> number`; `mulberry32(seed) -> () => number`;
`encodeWav(x, fs) -> Uint8Array` (PCM16 mono); `decodeWav(bytes) -> {sampleRate, channels, bits, float, frames,
channelData: Float32Array[]}`; `renderRecipe(recipe: SynthRecipe, opts?) -> {samples, sampleRate, lufs, peakDb}`.

- [ ] Tests: lowpass H(0)≈1 and H(Nyquist)≈0; K-weighting at 48 kHz equals the BS.1770 table to 1e-6 (stage 1
  b = [1.53512485958697, -2.69169618940638, 1.19839281085285], a = [-1.69065929318241, 0.73248077421585]; stage 2
  a = [-1.99004745483398, 0.99007225036621]); 997 Hz sine at amplitude 0.1 reads -23.0 ± 0.1 LUFS; WAV round trip
  error < 1/32767; same recipe and seed give identical bytes; normalized output within 0.5 LU of -18 and ≤ -1 dBFS;
  loop recipes have `loopSeam` < 0.02; |DC| < 0.001.
- [ ] Implement; run; commit `feat(sfx): audio DSP core, WAV codec and synthesizer`.

### Task B2: Presets, atlas, kit compile and SFX QA

**Files:** Create `src/core/sfx.ts`. Test `tests/sfx.test.ts`.

**Produces:** `SFX_PRESETS`, `SFX_PRESET_NAMES`, `SFX_PACKS`, `CLIENT_SOUNDS`, `SFX_QA_RULES`;
`renderAtlas(spec) -> {wav, manifest, files}`; `compileSfxKit(spec, manifest?) -> {name, configLuau, cues, qa}`;
`recordAtlas(manifest, wavBytes, assetId) -> manifest`; `analyzeWav(bytes) -> {..., issues}`.

- [ ] Tests: every pack compiles with no QA error and grade A; atlas regions are ordered, gaps ≥ 0.2 s, total
  < 7 min and < 20 MB; native fallback and `sfx-asset-missing` before recording; after `recordAtlas` with the same
  PCM every cue uses `rbxassetid://<id>` and its region; a changed atlas refuses the old id; each QA rule fires on a
  crafted spec; config Luau passes luau-lsp `--!strict`, selene and StyLua.
- [ ] Implement; run; commit `feat(sfx): presets, packs, sound atlas, kit config and QA`.

### Task B3: SfxPlayer runtime

**Files:** Create `src/luau/runtime/SfxPlayer.luau`; regenerate `src/luau/runtime.ts`. Test `tests/sfx.test.ts`.

- [ ] Tests: luau-lsp `--!strict`, selene, StyLua; in Lune: `semitonesToSpeed(12) == 2`, `dbToGain(-6)` ≈ 0.501,
  voice stealing picks the lowest priority then the oldest, cooldown gates repeats, `materialCue` maps
  `Enum.Material.Grass` to `footstep-grass` and unknown materials to `footstep-stone`, a 2D voice wires player → bus
  fader and a 3D voice wires player → emitter.
- [ ] Implement; `node scripts/gen-runtime.mjs`; run; commit `feat(sfx): SfxPlayer runtime`.

### Task B4: `sfx_build` tool

**Files:** Create `src/tools/sound.ts`; modify `src/tools/registry.ts`, `src/core/compact.ts` (`sfx:`),
`SERVER_INSTRUCTIONS`, `src/core/curated.ts` (Audio API classes, `SoundService.DefaultListenerLocation`,
`Lighting.LightingStyle`/`PrioritizeLightingQuality`, `Workspace.GlobalWind`, `ProceduralModel.Size`). Test
`tests/sfx.test.ts`, `tests/bundle.test.ts`, `tests/native-push.test.ts`, `tests/unit.test.ts` (curated round trip).

- [ ] Tests: `presets`; dry-run `build` writes nothing; `build` writes config and runtime, refuses foreign files;
  `render` writes atlas, manifest and (with `split`) per-cue WAVs, deterministically; `record` stores the id;
  `inspect` reports import-limit errors on a 96 kHz WAV; 21 tools over stdio; native push applies kit output.
- [ ] Implement; run; commit `feat(sfx): sfx_build tool (#21)`.

### Task B5: Sound in VFX and animation

**Files:** Modify `src/core/vfx.ts`, `src/luau/runtime/VfxPlayer.luau`, `src/core/anim-generators.ts`,
`src/core/anim-build.ts`, `src/luau/runtime/AnimGraph.luau`. Tests `tests/motion.test.ts`.

- [ ] Tests: VFX `sound` events keep `cue`; listed presets name cues; `VfxPlayer` routes a cue to a provided player;
  `AnimGraph.parseMarkerSpec("hit-spark@RightHand;sfx:punch-hit@RightHand")` returns a VFX and an SFX item; `walk`
  and `run` have two `Footstep` markers per cycle; a graph with `sfx: true` maps `Footstep`, `Launch`, `Land`.
- [ ] Implement; regenerate runtimes; run; commit `feat(motion): sound cues in VFX timelines and animation markers`.

### Task C1: 3D voxel kind, welded assembly, shadow and touch performance

**Files:** Modify `src/core/model3d.ts`. Test `tests/upgrades.test.ts`.

- [ ] Tests: a solid 3×3×3 voxel grid becomes one part sized 3×voxel; '.' and ' ' are empty; an unknown key is a
  design error; merged boxes cause no z-fighting; `assembly: "welded"` unanchors all but the root, welds each part to
  it and sets `PrimaryPart`; a loose unanchored part raises `unwelded-loose-part`; parts under 0.5 studs get
  `CastShadow = false`; decorative non-colliding parts get `CanTouch = false`; `tiny-shadow-caster` fires; Rojo
  builds the outputs.
- [ ] Implement; run; commit `feat(3d): voxel kind, welded assemblies, shadow and touch budgets`.

### Task C2: 3D procedural format

**Files:** Modify `src/core/luau-emit.ts` (`emitProceduralGenerator`), `src/core/model3d.ts`, `src/tools/registry.ts`
(`format: "procedural"`). Test `tests/upgrades.test.ts`.

- [ ] Tests: output is a `ProceduralModel` with `Size`, palette `Color3` attributes, `Detail`, and a `Generator`
  ModuleScript child linked by Rojo ref; in Lune, `OnGenerate` with the default attributes rebuilds the model,
  recolours on a changed attribute, drops detail parts with `Detail = false` and scales with `Size`; Rojo builds it.
- [ ] Implement; run; commit `feat(3d): procedural format (ProceduralModel generators)`.

### Task C3: World biomes, wind and QA

**Files:** Modify `src/core/world.ts`, `src/tools/registry.ts` (enum list). Test `tests/upgrades.test.ts`.

- [ ] Tests: `desert-canyon`, `snowy-peaks`, `volcanic-crater`, `enchanted-forest` compile at grade A and build
  with Rojo; `shadow-softness-ignored` and `deprecated-lighting-technology` fire on crafted overrides.
- [ ] Implement; run; commit `feat(world): four biomes, wind and two lighting QA rules`.

### Task C4: Animation generators, packs and directional locomotion

**Files:** Modify `src/core/anim-generators.ts`, `src/core/anim-build.ts`, `src/luau/runtime/AnimGraph.luau`. Test
`tests/motion.test.ts`.

- [ ] Tests: the fifteen new generators reach grade A in every style on R15 and R6; packs `movement-plus`, `martial`,
  `mage` compile and build with Rojo; `AnimGraph.directionState` picks `back` for movement against facing and
  `left`/`right` for sideways movement; a graph with the strafe clips lists those states.
- [ ] Implement; run; commit `feat(anim): fifteen generators, three packs, directional locomotion`.

### Task C5: VFX presets, wind and projectiles

**Files:** Modify `src/core/vfx.ts`, `src/luau/runtime/VfxPlayer.luau`. Test `tests/motion.test.ts`.

- [ ] Tests: eight new presets reach grade A and build with Rojo; `rain` and `snowfall` emitters set
  `WindAffectsDrag`; `VfxPlayer._projectileStep` moves toward the target and reports arrival.
- [ ] Implement; run; commit `feat(vfx): eight presets, wind-following weather, projectiles`.

### Task D1: Plugin surface

**Files:** Create `plugins/rgblox/skills/sfx/` (SKILL.md, references), `plugins/rgblox/evals/outcome-sfx/`, mock
`plugins/rgblox/evals/mocks/rgblox/sfx_build.md`; modify `evals/triggers.json`, `rules/AGENTS.md`, agents, related
skills, `scripts/check-plugin.mjs`; regenerate `_tools.json` and eval cases.

- [ ] Run `node scripts/gen-evals.mjs`, `node packages/mcp-server/scripts/dump-tools.mjs`,
  `node scripts/check-plugin.mjs`, `claude plugin validate --strict` (marketplace and plugin).
- [ ] Commit `feat(plugin): sfx skill, evals, shorthand and rules`.

### Task D2: Documentation and release checks

**Files:** `CLAUDE.md` (21 tools), READMEs, `docs/CAPABILITIES.md`, `docs/PROGRESS.md` (Phase 15),
`docs/VERIFY-ON-DESKTOP.md` (steps 18-21), `docs/threat-model.md` (T23, T24), `THIRD_PARTY_NOTICES.md`, ADR amendment
lines, ADR evidence sections.

- [ ] `npm run build`, `npm run check-bundle`, `node scripts/gen-runtime.mjs --check`, full `npm test`.
- [ ] Commit `docs: Phase 15 records, capabilities and verification steps`; push the branch.

### Task C6: Procedural music (owner, 2026-12-05: replicate how paid generators make assets)

**Files:** Create `src/core/audio/music.ts`; modify `src/core/sfx.ts` (music cues), `src/tools/sound.ts`
(`mode: "music"` preview). Test `tests/sfx.test.ts`. Spec: ADR-016.

- [ ] Tests: each genre renders a seamless loop (`loopSeam` < 4) of whole bars at its tempo, on target loudness;
  the same seed gives the same bytes and another seed another melody; notes stay in the chosen key; a kit cue
  `{ name, music: { genre, seed } }` renders into the atlas as a looping music cue.
- [ ] Implement; run; commit `feat(sfx): procedural music loops`.

### Task C7: VFX texture atlas (owner, 2026-12-05)

**Files:** Create `src/core/vfx-textures.ts`; modify `src/core/vfx.ts`, `src/tools/motion.ts` (`mode: "textures"`).
Test `tests/motion.test.ts` or `tests/upgrades.test.ts`. Spec: ADR-016.

- [ ] Tests: the atlas is a deterministic PNG with transparent cell borders; every texture fills its cell with
  alpha falloff; the manifest records cells and a pixel hash; `record` keeps the id only for the same pixels; with a
  recorded atlas, presets that name a generated texture use `rbxassetid://<id>` with a flipbook grid, else the
  built-in texture.
- [ ] Implement; run; commit `feat(vfx): generated particle texture atlas`.
