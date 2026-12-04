# Research snapshot, 2026-12-04 (second): sound, the Audio API and the builder upgrades

Recon for Phase 15 (ADR-014, ADR-015): the owner asked to "upgrade every existing capability except GUI and icons,
raise the tool cap by one for SFX, research deeply for certain answers and apply them" and, asked whether RGblox should
keep relying on third parties, accepted the recommendation to make sound itself and keep third parties only where they
cannot be replaced. "Primary" means an official Roblox (or W3C) source or a first-party artifact; "secondary" means
anything else, used for direction only. No code was copied from any source.

## How it was read

| Source | How | Version or date |
| --- | --- | --- |
| Roblox creator docs (`Roblox/creator-docs`, `content/en-us`): guides and the engine class/enum reference (generated from the engine) | sparse git clone from GitHub | commit `8708297`, 2026-12-04 |
| Engine API dump and client file manifest (`Full-API-Dump.json`, `rbxManifest.txt`) mirrored from Roblox's own deploy by `MaximumADHD/Roblox-Client-Tracker` | sparse git clone | client `0.749.0.7491426`, 2026-12-01 |
| Rojo 7.7.1 and Lune 0.11.1 (the pinned toolchain) | experiments run in the sandbox (below) | as pinned |
| Web Audio API spec (W3C), BiquadFilterNode section (`WebAudio/web-audio-api`, `index.bs`) | raw GitHub | `main`, 2026-12-04 |
| libebur128 (MIT, Jan Kokemüller), an implementation of ITU-R BS.1770 / EBU R 128 | raw GitHub (`ebur128/ebur128.c`) | `master`, 2026-12-04 |
| Changelogs of selene and Lune; release tags of StyLua, selene, luau-lsp, Lune, Rojo | raw GitHub, `git ls-remote` | 2026-12-04 |
| sfxr licence, game loudness targets | web search summaries (secondary) | 2026-12-04 |

Not reachable from the sandbox: `create.roblox.com`, `www.w3.org`, `www.itu.int` (DNS or proxy refusal). The ITU-R
BS.1770 text itself was therefore not read; its constants below come from libebur128 and are labelled as such.

## Audio on Roblox (primary)

| Topic | Source (`content/en-us/...` unless noted) | Finding | Consequence for RGblox |
| --- | --- | --- | --- |
| Which API | `audio/objects.md`, `sound/index.md` | "`Sound`, `SoundGroup`, and `SoundEffect` objects are now discouraged in favor of the more robust functionality of audio objects"; the `sound/` pages are headed "legacy" | `sfx_build` emits the Audio API: `AudioPlayer`, `AudioEmitter`, `AudioFader`, `AudioDeviceOutput`, `Wire` |
| 2D audio | `audio/objects.md` | `AudioPlayer` → `Wire` → `AudioDeviceOutput` | UI and music voices go through RGblox's bus faders to one device output |
| 3D audio | `audio/objects.md`, `tutorials/use-case-tutorials/audio/add-3D-audio.md` | `AudioPlayer` → `Wire` → `AudioEmitter` (its parent's position); with `SoundService.DefaultListenerLocation = Character` the engine creates the `AudioListener` and an `AudioDeviceOutput` at runtime | `sfx_build` sets `DefaultListenerLocation = Character`; 3D voices need only a player, a wire and an emitter |
| Wire | `reference/engine/classes/Wire.yaml` | `SourceInstance`, `TargetInstance` (Instance refs), `SourceName`, `TargetName` (pin names) | Wires are refs: Rojo refs in files, plain assignments in Luau |
| AudioPlayer | `AudioPlayer.yaml` | `Asset` (ContentId; `AssetId` deprecated), `Volume`, `PlaybackSpeed` (also pitch), `Looping`, `LoopRegion`, `PlaybackRegion`, `TimePosition`, `AutoPlay`; `Play(atTime?)` plays from `TimePosition`, `Ended` fires at the end | One player plays one voice: overlapping one-shots need a pool of players |
| Volume above 1 | `add-2D-audio.md` | the tutorial sets `Volume = 3` for an important pickup | `Volume` is a multiplier, not capped at 1; QA warns only above 3 |
| Rolloff | `AudioEmitter.yaml`, `enums/DistanceAttenuationMode.yaml` | `DistanceAttenuationMode` (`InverseTapered`, `Inverse`, `Linear`, `LinearSquared`, `Custom`) with `DistanceAttenuationBounds` (NumberRange); the custom curve is a `BinaryString` writable only by the engine, set from scripts with `SetDistanceAttenuation` | Rolloff is two saved properties, no binary curve |
| Effects | `audio/effects.md`, class reference | `AudioFader` (Volume), `AudioEqualizer`, `AudioFilter` (`Lowpass12dB`...`Notch`), `AudioCompressor` (Input and **Sidechain** pins: "duck the volume of one stream in response to another"), `AudioReverb`, `AudioEcho`, `AudioLimiter`, `AudioPitchShifter`, `AudioDistortion`, `AudioChorus`, `AudioFlanger`, `AudioTremolo`, `AudioGate`; each has `Bypass` | Buses are faders; music ducking can use a sidechain compressor; RGblox keeps effects optional |
| SoundService | `SoundService.yaml` | `DefaultListenerLocation` (`Default`, `None`, `Character`, `Camera`), `AcousticSimulationEnabled`, `CharacterSoundsUseNewApi` (plugin-only write) | |
| Import rules | `audio/assets.md` | `.mp3`, `.ogg`, `.wav`, `.flac`; one track; < 20 MB; < 7 minutes; sample rate ≤ 48 kHz; mono, stereo, 3.0 or 5.1; 100 imports per 30 days unverified, 2,000 ID-verified; import through Asset Manager, Creator Dashboard or Open Cloud (`POST /assets/v1/assets`, `assetType: Audio`); assets are private to the uploader until shared | Rendered SFX are 48 kHz mono 16-bit WAV, far under the limits; QA checks the limits; the upload is the owner's step |
| Upload tool | `studio/mcp.md` (2026-12-04) | Studio's MCP server has `upload_image` but no audio upload | RGblox renders WAVs and records ids the owner supplies; it never uploads (ADR-004) |
| Free library | `audio/assets.md`, `studio/mcp.md` | the Creator Store holds "more than 100,000" free sound effects and tracks; Studio's MCP has `search_asset` and `insert_asset` | Creator Store ids stay an optional input; RGblox does not ship or verify them |
| Playback timing | `AudioPlayer.yaml` | `Play(atTime)` schedules against `SoundService:GetMixerTime()` | not used yet |

## Sounds that ship with the client (first-party artifact)

`rbxManifest.txt` of client 0.749.0.7491426 lists exactly eleven audio files, all under `content/sounds/`, reachable as
`rbxasset://sounds/<file>` with no upload: `action_falling.ogg`, `action_footsteps_plastic.mp3`, `action_get_up.mp3`,
`action_jump.mp3`, `action_jump_land.mp3`, `action_swim.mp3`, `impact_explosion_03.mp3`, `impact_water.mp3`, `oof.ogg`,
`ouch.ogg`, `volume_slider.ogg`. Older names seen in community code (`swordslash.wav`, `electronicpingshort.wav`) are
not in the manifest. The same manifest confirms every particle texture `vfx_build` uses exists
(`content/textures/particles/*`), plus `SquareParticle.png`, which RGblox did not use.

Consequence: these eleven are the only sounds that work everywhere without an upload, so they are `sfx_build`'s
"native" sounds (like native icons), and a QA error flags any other `rbxasset://sounds/` path.

## What the pinned toolchain supports (experiments, 2026-12-04)

- **Rojo 7.7.1** builds `.model.json` files with `AudioPlayer` (`Asset` is saved as `AudioContent`), `AudioEmitter`
  (`DistanceAttenuationMode`, `DistanceAttenuationBounds`), `AudioFader`, `AudioCompressor`, `AudioFilter`,
  `AudioDeviceOutput`, `Wire`, legacy `Sound`/`SoundGroup`, `SoundService.DefaultListenerLocation`, and
  `ProceduralModel`.
- **Lune 0.11.1** creates all of the above, assigns `Wire.SourceInstance`/`TargetInstance`, sets attributes, and keeps
  the refs through `serializePlace`/`deserializePlace`. It also knows `ProceduralModel`, `AnimationGraphDefinition`,
  `Enum.LightingStyle` and `Enum.Technology`, and confirms that **`Enum.LightingTechnology` does not exist**.

So sound, procedural models and the lighting fix can be tested end to end headless (MockStudio runs on Lune).

## Studio's MCP server today (primary: `studio/mcp.md`, 2026-12-04)

Tools: scripts (`script_read`, `multi_edit`, `script_search`, `script_grep`); generation (`generate_animation`,
`generate_mesh`, `generate_material`, `generate_procedural_model`, `wait_job_finished`, `generate_avatar`,
`search_asset`, `insert_asset`, `upload_image`, `store_image`); exploration (`subagent`, `search_game_tree`,
`inspect_instance`); `execute_luau`; playtesting (`get_studio_state`, `start_stop_play`, `get_console_output`,
`screen_capture` with optional video during a playtest); player input (`character_navigation`, `user_keyboard_input`,
`user_mouse_input`); docs (`http_get`, `skill`); `save_place`; `list_roblox_studios`; `submit_feedback` ("the agent can
send a report without asking first"). Playtests work across teleports.

Consequences:

- `subagent` "launches a specialized subagent to handle complex, multi-step tasks autonomously": it acts in the place
  outside RGblox's plan, snapshot and read-back. RGblox's guard did not know it; it now asks (threat model T23).
- `verify_playtest` scenarios call Studio tools through RGblox's own connection, which the client's guard never sees.
  The scenario runner refused only a blocklist (`execute_luau`, `save_place`, uploads, `generate_*`...), so `subagent`
  and `submit_feedback` were allowed to a scenario file. It now allows a fixed list of read-only and playtest tools only, and gains first-class steps for the input
  tools (`move_to`, `keys`, `mouse`) and a polling `wait_until`.

## Lighting and environment (primary)

| Finding | Source | Consequence |
| --- | --- | --- |
| `Lighting.Technology` is **deprecated** and "non-scriptable and only modifiable in Studio", superseded by `LightingStyle` (`Realistic`, `Soft`) and `PrioritizeLightingQuality` | `Lighting.yaml`, `environment/lighting.md` | `world_build` emitted `Technology = Future` in files and `Enum.LightingTechnology.Future` in its Luau applier. The enum does not exist, so **the applier errored on its first line in Studio**. Now: `LightingStyle` + `PrioritizeLightingQuality` |
| `ShadowSoftness` applies only with `LightingStyle = Realistic` | `environment/lighting.md` | moods that want soft shadows use `Realistic` |
| `ColorGradingEffect` (`TonemapperPreset`: `Default`, `Retro`) is a documented post effect | `ColorGradingEffect.yaml` | retro moods may use it |
| `Workspace.GlobalWind` (Vector3) drives clouds, grass and particles whose `WindAffectsDrag` is on | `environment/global-wind.md`, `ParticleEmitter.yaml` | biomes set a wind; weather VFX follow it |
| Terrain is voxels of 4×4×4 studs; `WriteVoxels(region, 4, materials, occupancy)` writes fractional occupancy; `SetMaterialColor`, `Decoration`, `GrassLength`, water properties; a heightmap pixel is 4 studs | `parts/terrain.md`, `Terrain.yaml` | the terrain generator writes smooth voxels in chunks instead of 8-stud `FillBlock` columns, and clears only its own region instead of calling `Terrain:Clear()` (which "clears all terrain", including the user's) |
| Streaming: `StreamingEnabled`, `StreamingTargetRadius`, `StreamingMinRadius`, `StreamingIntegrityMode`, `ModelStreamingMode` (`Default`, `Atomic`, `Persistent`, `PersistentPerPlayer`, `Nonatomic`) | API dump, `ModelStreamingMode` enum | unchanged |

## 3D (primary)

| Finding | Source | Consequence |
| --- | --- | --- |
| `ProceduralModel`: a `Model` whose generator `ModuleScript` (`Generator` property) returns `{ Attributes = {...}, OnGenerate = function(params, targetContainer) }`; the engine regenerates when an attribute, `Size`, the module source or its sandboxing changes; results go into a `GeneratedFolder`; works at edit time and runtime, joins undo, Team Create and draggers; `params:Pause()` yields; long loops without it time out; not inside `Actor`s; cannot become a package | `parts/procedural-models.md`, `ProceduralModel.yaml` | `model_build` gains `format: "procedural"`: the compiled model as a generator whose colours, detail and seed are attributes the owner tweaks in Studio |
| Documented part shapes: `Ball`, `Block`, `Cylinder`, `Wedge`, `CornerWedge` | `enums/PartType.yaml` | unchanged. `Capsule` is in the 0.749 API dump but not documented: not used |
| Small parts: disable `CastShadow` where shadows are unlikely to be seen; parts that need no collisions: `CanCollide`, `CanTouch` and `CanQuery` off; small anchored parts can use `CollisionFidelity = Box` | `performance-optimization/improve.md` | new QA rule `tiny-shadow-caster`; decorative parts get `CanTouch = false` too |
| Draw calls: reuse the same mesh and material; 1,000 draw calls is an example budget | `performance-optimization/design.md` | `high-part-count` stays the budget rule |

## Animation (primary)

| Finding | Source | Consequence |
| --- | --- | --- |
| Roblox's **Animation Graph Editor** (Avatar tab) builds blend trees and state machines into an `AnimationGraphDefinition` asset that is **published** and loaded like an animation; scripts drive it with `AnimationTrack:SetParameter`; limits: 256 nodes, 64 states per machine, 8 outgoing transitions, 16 parameters (soft) | `animation/graph-editor.md`, `graph-editor-state-machine.md` | RGblox's `AnimGraph` stays (no published asset needed); the animation skill documents how its states map to the official nodes |
| Graph wiring lives in `AnimationNodeDefinition.InputPinData`, which is hidden and not scriptable | API dump | RGblox cannot write official graphs from files: not adopted |
| Rig joints are `AnimationConstraint`s whose `Transform` the Animator writes each frame; procedural offsets belong in `RunService:BindToSimulation()` (needs `Workspace.UseFixedSimulation`); skip frames where `Animator.EvaluationThrottled` is true; replicate intent, not poses | `animation/procedural-animation.md` | RGblox runtimes do not write `Transform`; noted in the skill |
| Markers: `AnimationTrack:GetMarkerReachedSignal(name)` | `animation/events.md` | marker cues can now play sounds (`sfx:` in AnimGraph markers) |
| `PoseEasingStyle`: `Linear`, `Constant`, `Elastic`, `Cubic`, `Bounce`, `CubicV2`; priorities `Core`, `Idle`, `Movement`, `Action`, `Action2`-`Action4`; `IKControlType`: `Transform`, `Position`, `Rotation`, `LookAt` | API dump | unchanged |
| Studio MCP `generate_animation` makes R15 clips from text or converts R6 clips | `studio/mcp.md` | an alternative the skill mentions; RGblox's generators stay deterministic and offline |

## VFX (primary)

Documented `ParticleEmitter` properties RGblox can now use: `FlipbookBlendFrames`, `FlipbookLayout = Custom` with
`FlipbookSizeX`/`FlipbookSizeY`, `WindAffectsDrag` (follows `Workspace.GlobalWind`), `Squash`, `Shape`, `ShapeStyle`,
`ShapeInOut`, `ShapePartial`. The 0.749 API dump also has `Warp*`, `Detail*`, `AlphaErosion` and `BaseWarpStrength`,
which the class reference does not document yet: not used.

## Sound synthesis and loudness

- Biquad filters (primary, W3C Web Audio API, BiquadFilterNode): `ω0 = 2π f0/Fs`, `αQ = sin ω0 / (2Q)`,
  `A = 10^(G/40)`, and the coefficient sets for lowpass, highpass, bandpass, notch, allpass, peaking, lowshelf and
  highshelf, applied as `a0 y(n) + a1 y(n-1) + a2 y(n-2) = b0 x(n) + b1 x(n-1) + b2 x(n-2)`. (The spec takes Q in dB
  for its lowpass and highpass; RGblox uses the linear `αQ` form for every type.)
- Loudness (secondary for the standard, read from libebur128, MIT): ITU-R BS.1770 K-weighting as two biquads designed
  from analog prototypes, a high shelf (f0 1681.974450955533 Hz, gain 3.999843853973347 dB, Q 0.7071752369554196) and
  a high-pass (f0 38.13547087602444 Hz, Q 0.5003270373238773); loudness `-0.691 + 10·log10(mean square)`; 400 ms
  blocks; an absolute gate at -70 LKFS and a relative gate at -10 LU. RGblox designs both biquads by the bilinear
  transform and its tests check them against the 48 kHz coefficients BS.1770 tabulates.
- Loudness targets (secondary): ITU-R BS.2434 (2018, through search) gives -24 ±2 LKFS for consoles and -18 ±2 LKFS
  for portable devices; the GANG IESD mix reference gives -16 LUFS for mobile. RGblox normalizes every rendered sound
  to one integrated loudness (-18 LUFS by default, Roblox being mostly played on phones) under a -1 dBFS sample peak,
  and leaves the mix to cue volumes.
- Technique (secondary): sfxr (Tomas Pettersson, 2007, MIT; idea only) showed that an oscillator, a pitch slide, an
  amplitude envelope and filters cover most retro game effects. RGblox goes further with layers, filtered noise,
  frequency modulation, decaying modal partials for impacts and a plucked-string loop, all reimplemented from the
  textbook ideas (Chowning 1973 for FM; Karplus and Strong 1983 for plucked strings), credited in
  `THIRD_PARTY_NOTICES.md`.

## Toolchain (primary: tags and changelogs)

| Tool | Pinned | Latest | Notes |
| --- | --- | --- | --- |
| StyLua | 2.6.0 | 2.6.0 | |
| selene | 0.32.0 | **0.33.0** (2026-11-30) | parser: Luau `while local` / `while const`, table type indexer fix |
| luau-lsp | 1.70.1 | 1.70.1 | |
| Lune | 0.11.1 | **0.11.2** (2026-11-30) | Luau 0.748; property migrations (`Content`); setting refs to `nil`; `NumberSequence`/`ColorSequence` keypoints validated like Roblox; `CFrame.lookAt` no longer NaN looking straight up or down; `PhysicalProperties` clamped like Roblox |
| Rojo | 7.7.1 | 7.7.1 | |

Lune 0.11.2 makes MockStudio stricter in the same ways Roblox is, so RGblox adopts it and fixes whatever it exposes.

## Not adopted, and why

- Writing official Animation Graph assets: wiring is a hidden, non-scriptable property and the asset must be published.
- `EditableMesh` meshes: an edited mesh persists only once published as an asset (an upload).
- CSG (`UnionAsync`, `GeometryService`): unions cannot be written from files and Lune cannot run them, so nothing
  would be testable headless.
- Hard-coded Creator Store sound ids: they cannot be checked headless, their terms vary, and the owner's direction is
  to make sound in RGblox.
- Paid AI generation services: out of scope for RGblox (cost, network, licence).
- `Capsule`, `Warp*`, `Detail*`, `AlphaErosion`: present in the API dump, undocumented.

## Sources

- https://github.com/Roblox/creator-docs (commit `8708297`): `audio/*.md`, `sound/*.md`,
  `tutorials/use-case-tutorials/audio/*.md`, `studio/mcp.md`, `environment/*.md`, `parts/terrain.md`,
  `parts/procedural-models.md`, `animation/*.md`, `effects/*.md`, `performance-optimization/*.md`,
  `reference/engine/classes/*.yaml`, `reference/engine/enums/*.yaml`
- https://github.com/MaximumADHD/Roblox-Client-Tracker (commit `72ebd4e`, client 0.749.0.7491426): `Full-API-Dump.json`,
  `rbxManifest.txt`
- https://github.com/WebAudio/web-audio-api/blob/main/index.bs (BiquadFilterNode)
- https://github.com/jiixyj/libebur128/blob/master/ebur128/ebur128.c (MIT)
- https://github.com/Kampfkarren/selene/blob/main/CHANGELOG.md, https://github.com/lune-org/lune/blob/main/CHANGELOG.md
- Search summaries: https://drpetter.se/project_sfxr.html (sfxr, MIT),
  https://www.itu.int/dms_pub/itu-r/opb/rep/R-REP-BS.2434-2018-PDF-E.pdf (ITU-R BS.2434),
  https://www.audiogang.org/wp-content/uploads/2015/04/IESD-Mix-Ref-Levels-v03.02.pdf (GANG IESD)
