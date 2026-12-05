# ADR-014: Sound effects engine (`sfx_build`, tool #21) on Roblox's Audio API, with sound RGblox makes itself

- Status: accepted
- Date: 2026-12-04
- Decided by: owner (RidTheWann), 2026-12-04: "upgrade every capability except GUI and icons; I raise the cap by one,
  namely SFX; research deeply for certain answers and apply them". Asked whether RGblox should keep relying on third
  parties or make things itself, the owner accepted the recommendation (make sound in RGblox; keep third parties only
  where they cannot be replaced: Roblox's Studio MCP server and the optional Luau toolchain).
- Amends: ADR-002 and ADR-011 (tool ceiling 20 -> 21), ADR-004 (safety), ADR-013 (the atlas pattern)
- Research: `docs/research/2026-12-04-sfx-and-builders.md`

## Context

RGblox builds UI, 3D, worlds, animation and VFX, but a game built with it is silent: `vfx_build` timelines could only
play a raw `soundId` through a legacy `Sound`, and nothing chose, made, mixed or placed sound. Research found:

- Roblox now discourages `Sound`, `SoundGroup` and `SoundEffect` "in favor of" the Audio API: `AudioPlayer` produces a
  stream, `Wire`s carry it, `AudioEmitter`/`AudioListener` place it in 3D, `AudioFader` and effects shape it,
  `AudioDeviceOutput` plays it. 3D audio needs a listener, which the engine creates only when
  `SoundService.DefaultListenerLocation` is `Character` or `Camera` (or, for `Default`, in voice-chat games).
- An `AudioPlayer` plays one voice at a time from `TimePosition`; it has `PlaybackRegion` and `LoopRegion`.
- Only eleven sounds ship with the client (`rbxasset://sounds/...`); everything else is an uploaded asset. Imports
  must be mp3/ogg/wav/flac, one track, < 20 MB, < 7 minutes, ≤ 48 kHz, and are limited to 100 per 30 days for
  unverified creators (2,000 verified). Studio's MCP server has no audio upload; RGblox never uploads anyway.
- Rojo 7.7.1 and Lune 0.11.1 know every Audio API class RGblox needs, so the output is testable headless.

## Options

For where sound comes from:

1. **Creator Store ids** chosen by RGblox: rejected. They cannot be checked headless, their terms vary, they would
   tie RGblox to a third-party catalogue, and the owner wants RGblox to make sound itself.
2. **A hosted AI sound generator**: rejected (network, cost, licence; `CLAUDE.md` allows no network calls).
3. **Chosen: RGblox synthesizes its own sounds**, deterministic and offline, and renders them into one sound atlas
   (one WAV, every cue at its own `PlaybackRegion`) that the owner uploads once, as with the icon atlas (ADR-013). One
   upload instead of one per sound keeps far inside the 100-per-30-days import limit. Until the atlas id is recorded,
   cues that have a fitting client sound use it (native, no upload), so a kit makes sound on day one. The owner may
   still give any cue their own asset ids (for example from the Creator Store through Studio's `search_asset`).

For the API: legacy `Sound` (rejected: discouraged, no wiring, no sidechain) or the Audio API (chosen).

For where the mixer lives: instances written into `SoundService` files (rejected: RGblox's scaffold maps no
`SoundService` folder and the mixer is per player) or a client runtime that builds it (chosen: `SfxPlayer` creates
the bus faders, the device output and, when the place has none, a listener).

## Decision

- **Tool #21 `sfx_build`** (`CLAUDE.md` cap raised to 21 by the owner). Modes: `build` (default: kit config +
  `SfxPlayer`), `render` (sound atlas WAV + manifest, optional per-cue WAVs), `record` (store the uploaded atlas id),
  `runtime`, `inspect` (QA of any 16-bit/24-bit/float WAV against the import rules), `presets`. Dry run unless
  `write: true`; paths stay inside the project; files RGblox did not write are never overwritten.
- **Synthesizer** (`src/core/sfx-synth.ts`): layers of sine, triangle, square (duty), saw, white/pink/brown noise,
  two-operator FM, Karplus-Strong pluck and modal (decaying partials) sources, with pitch slides, vibrato, arpeggio
  steps, ADSR envelopes, biquad filters from the W3C Web Audio formulas (with sweeps), tremolo, drive, bit crush and
  echo, rendered at 48 kHz mono, seeded so the same recipe gives the same bytes. Every sound is normalized to one
  integrated loudness (ITU-R BS.1770 K-weighting with gating; -18 LUFS by default) under a -1 dBFS peak, with short
  fades so nothing clicks; loops are made seamless by crossfading their tail into their head.
- **Presets and packs** (`src/core/sfx.ts`): cues for UI, pickups, combat, movement, footsteps by material and
  ambience loops, each with a recipe, a category (bus), 2D or 3D, rolloff, volume, pitch and volume jitter, cooldown,
  voice limit, priority and, where one fits, a native client sound. Custom cues take a recipe, asset ids or both.
- **Kit config**: a `--!strict` ModuleScript the runtime reads (cues, buses, footstep materials, atlas id and regions).
- **`SfxPlayer` runtime** (static `--!strict` Luau, like `VfxPlayer`): `play` (2D, or 3D at a part, attachment, model
  or position), voice pools per cue, cooldowns, per-cue and global voice limits with priority stealing, pitch and
  volume jitter, buses (`master`, `ui`, `sfx`, `ambience`, `music`) with fades and ducking, music crossfades, loops,
  `footstep(material)`, `bindFootsteps`, `bindButton`, `bindRemote` for server-triggered sounds, `preload`.
- **Integrations**: `vfx_build` timeline `sound` events take a `cue` played through `SfxPlayer` (presets name their
  matching cues); `anim_build` AnimGraph markers take `sfx:<cue>[@Part]` and locomotion clips carry `Footstep` markers.
- **SFX QA** (A-F): missing or placeholder assets, unknown client sounds, clipping, loudness off target, loop seams,
  DC offset, frequent cues with no variation, spatial UI sounds, 3D ranges, voice budget, hot volumes, long one-shots,
  import limits, duplicate cues.
- **Guard and safety**: unchanged rules apply; the atlas upload is the owner's (Asset Manager, Creator Dashboard or
  Open Cloud, which the guard asks about). Handoff (ADR-012) changes nothing here: RGblox itself still never uploads.

## Evidence

- `tests/sfx.test.ts`, "audio DSP core": biquads follow the Web Audio formulas; K-weighting at 48 kHz equals the
  BS.1770 coefficient tables; a 997 Hz sine at -20 dBFS peak reads -23.0 LUFS; WAV round trips (16-bit, 24-bit,
  float); renders are deterministic; loudness lands on target under the peak ceiling with no DC; loops are seamless.
- "sound kits": all 50 presets render on target (peak under -1 dBFS, near -18 LUFS, no DC, seamless loops, short
  one-shots) and sound like their family (UI ticks short and bright, explosions low and long, by spectral centroid);
  every pack compiles at grade A; the atlas stays inside Roblox's import limits; client sounds play before the atlas
  id is recorded and every cue plays from the atlas after; each of the 15 SFX QA rules fires on a kit built to break
  it; `inspect` flags WAVs Roblox would refuse.
- The config type-checks under `--!strict`, passes selene and is StyLua-formatted; SfxPlayer's helpers and its voice
  graphs (2D through a bus fader, 3D through an emitter with its rolloff) run under Lune.
- `sfx_build` dry-runs, writes, refuses foreign files, renders one deterministic atlas, records the id and builds with
  it; `sfx:` shorthand; curated properties; VFX cues and animation sound markers reach their runtimes.
- `tests/bundle.test.ts`: the committed bundle lists 21 tools. `scripts/check-plugin.mjs`: 23 skills, 21 tools.
- Not verified on the desktop yet: Studio playback of atlas regions, 3D rolloff and listener placement
  (`docs/VERIFY-ON-DESKTOP.md` steps 18-19).

## Consequences

- RGblox exposes 21 tools; `CLAUDE.md`, ADR-002 and the READMEs say so.
- Synthesized sound suits stylized games (UI, pickups, cartoon impacts, magic, sci-fi, ambience beds); it does not
  replace recorded foley or music. Cues accept recorded ids for that.
- Playback, 3D placement, ducking and the atlas regions after Roblox's import transcode are unverified in Studio
  until `docs/VERIFY-ON-DESKTOP.md` step 18 runs. The atlas leaves silent gaps and a small pre-roll around each region
  in case the transcode shifts timing.
