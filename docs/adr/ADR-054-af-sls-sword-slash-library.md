# ADR-054: AF-SLS sword slash library (twenty slash presets)

- Status: accepted
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-17 to add the AETHERFORGE × RGblox
  "Ultimate Sword Slash VFX Library" (three PDFs) alongside Batch D.
- Related: ADR-029 (VFX preview), ADR-032 (generated meshes), ADR-052 and ADR-053 (Batches B and C),
  `packages/mcp-server/src/core/vfx.ts`, `src/core/vfx-preview.ts`, `tests/af-slash.test.ts`, `tests/motion.test.ts`

## Context

The library specifies twenty sword slashes in three families:

- **Family A, kinetic (AF-SLS-001 to 006):** razor crescent, heavy cleave, twin cross, vertical splitter, rising
  uppercut, spiral slash.
- **Family B, advanced energy (AF-SLS-007 to 012):** multi-layer crescent, prism, helix thrust, piercing wave,
  three-tier ribbon, distorted spatial rift.
- **Family C, elemental (AF-SLS-013 to 020):** fire, ice, lightning, wind, darkness, holy, poison and cosmic.

Each entry gives layers, colours, stage markers with times, sound cues, a low-tier rule and, for some, game-code
behaviour (decals and raycasts, hit-stop, gimbal precession, projectile speed).

RGblox already has the parts: presets with particles, beams, trails and meshes; the timeline (`enable`, `disable`,
`tween`, `burst`, `flash`, `jitter`, `spin`, `shake`, per-event `minQuality`); the generated sheets and meshes; QA
(grade A needs no look-rule warning and at most ten particle, beam and trail emitters); and `VfxPlayer`, including
`VfxPlayer.projectile` for flown effects.

## Options

1. Variants of the existing `sword-slash`, `cross-slash` and `wind-slash`. A variant merges emitters by name and cannot
   retime or remove layers, so it cannot give twenty distinct silhouettes.
2. Twenty presets on the existing emitters and timeline, sharing one small builder for the swing ribbon. This is the
   decision.
3. New runtime features (a beam that reveals itself end to end, hit-stop, decals, precession) in `VfxPlayer`. Each would
   be a runtime change for a few presets; the mission rules out inventing `vfx_build` parameters.

## Decision

Option 2.

- **Names.** Twenty new `VfxPresetName` entries in library order: `razor-crescent`, `heavy-cleave`, `twin-cross`,
  `vertical-splitter`, `rising-uppercut`, `spiral-slash`, `multi-crescent`, `prism-slash`, `helix-thrust`,
  `piercing-wave`, `tri-ribbon`, `rift-slash`, `flame-slash`, `frost-slash`, `thunder-slash`, `gale-shear`,
  `void-slash`, `holy-slash`, `venom-lash`, `cosmic-slash`. The wind slash is `gale-shear` because `wind-slash`
  already exists and is kept unchanged. Every description starts with its AF-SLS id.
- **One builder, `SLASH_ARC`.** It returns a swoosh body beam and an optional white core beam with their timeline:
  enable at the stroke's start, hold, then thin tail first (Width0 before Width1), the core before the body. Two
  helpers sit beside it: `DUST_PUFF` (unlit ground dust) and the `AF_GOLD` and `AF_SILVER` accents. Everything else
  uses the existing `RING`, `FLASH`, `STREAKS` and `GLINTS` helpers and plain emitter specs.
- **Stage markers become times.** Each preset plays from its first marker (t = 0) and times the rest itself. A
  comment above each preset maps the library's marker names to those times (for example `twin-cross`: the second
  stroke at 0.11 s, the detonation at 0.16 s; `rift-slash`: it tears open at 0.06 s and zips shut by 0.82 s).
- **Motion through tweens.** Where a shape must move, the beam's `CurveSize0` and `CurveSize1` are tweened, as
  `helix-thrust` does for its corkscrew: `void-slash`'s bow swings out from shallow to full as it reaps, and
  `venom-lash`'s two tendrils flip their bows half a beat apart so they cross and swap sides.
- **Low tier.** Scalability (mostly 0.5 / 0.75 / 1) and `minQuality: "medium"` on the extra layers: lights, the third
  spiral ring, the third astrolabe ring, the rift's lightning beam, the thunder branches, later crackle and vapour
  bursts. Some presets set a lower low multiplier so a named count lands where the library asks (the splitter's
  shards 18 to 8, the rift's 14 to 6, the prism's facets 8 to 3).
- **`piercing-wave` is a loop** (duration 0) shaped to fly with `VfxPlayer.projectile`; game code sets speed and range.
- **`void-slash` pulls shards inward** from a sphere surface, so it is the second preset with a volume part (after
  `ultimate-impact`).
- **The halo and astrolabe rings** of `holy-slash` and `cosmic-slash` are `orbit-ring` meshes (ADR-053); until its
  mesh id is recorded, the build keeps their ring sprites and leaves the meshes out.

### A preview fix found on the way

The preview's frame snapshot copied a beam's widths but read its `CurveSize0` and `CurveSize1` live, so every frame of a
contact sheet drew the curve sizes of the last frame. A tweened bow (`helix-thrust`, `void-slash`, `venom-lash`) looked
frozen. The snapshot now records the curve sizes per frame, like the widths. Regression test in `tests/motion.test.ts`:
an upright beam whose only change is a curve tween draws differently in its two frames; it fails on the old code.

### Deviations from the library, and why

- **Arcs do not reveal themselves end to end.** A Roblox beam has no draw-on property; an arc appears whole and then
  thins tail first. Paired with the sword animation this reads as the blade's wake, as `cross-slash` already does. The
  sweep is carried by timing, tail-first thinning and, where noted, curve-size tweens.
- **One cubic beam bends at most about 180 degrees.** `cosmic-slash`'s "210-degree" sweep and `spiral-slash`'s turns are
  built from half-circle beams (the spiral from five staggered half turns that climb).
- **Game code, not presets:** ground decals and raycast placement, hit-stop, the astrolabe's gimbal precession (the
  rings spin about their own axes), and the projectile's speed and range.
- **Sound cues** use the existing cue names (`sword-slash`, `whoosh`, `magic-impact`, `thunder`, `ice-shatter`, ...),
  not the library's file names.

## Evidence

- **QA.** All twenty grade A, score 100, no issues; 6 to 10 emitters each; peak particles 19 to 55 on high and 10 to
  28 on low; low ≤ medium ≤ high everywhere.
- **Tests.** `tests/af-slash.test.ts`: the twenty presets in library order, grade A with no issues within ten emitters
  and the phone budget; every swing ribbon thins tail first; the stage beats of `twin-cross`, `vertical-splitter`,
  `rift-slash`, `frost-slash`, `void-slash`, `venom-lash` and `cosmic-slash`; `piercing-wave` as a loop and an unlit
  `gale-shear`; the low-tier gates and counts. `tests/motion.test.ts` and `tests/upgrades.test.ts` cover the preset
  count (87), the volume-part count and the preview fix.
- **Critic review.** External reviewers applying the `vfx-critic` rubric to offline game-view frames: general-purpose
  agents, not the installed plugin's `vfx-critic`. `qa-judge` was not run.
  - Round 1, AF-SLS-001 to 010: eight PASS (1.50 to 1.83); `spiral-slash` and `piercing-wave` REVISE (1.33 each).
  - Round 1, AF-SLS-011 to 020: seven PASS (1.50 to 1.67); `frost-slash` (1.17), `gale-shear` (1.50, every layer the
    same white) and `void-slash` (1.17) REVISE.
  - Every round-1 note the engine supports was applied to all twenty (heights and colours, positions, sizes,
    orientations, timing, low-tier gates). Round 2 re-reviewed the five REVISE
    presets: `spiral-slash` PASS 1.83, `piercing-wave` PASS 1.67 (borderline), `frost-slash` PASS 1.83, `gale-shear`
    PASS 1.67, `void-slash` REVISE 1.33 (its black body still covered the head from the game camera).
  - After round 2, applied but not re-reviewed: `void-slash` moved further out and lower with a shallower bow, its
    black body slimmer and fading out at its head end (the end the game camera sees over the character), its pulled
    shards larger and darker; a quieter, smaller dust ring on `spiral-slash`; dimmer silver-mint Mach rings on
    `gale-shear`. Whether `void-slash` now passes is not known.
  - Open round-2 notes: `piercing-wave`'s tip still reads round from the game camera and its wings thin; `frost-slash`'s
    floor ring has no frost detail; `gale-shear`'s dust is one clump.
- **Not taken from the critics:** an arc revealed end to end and a beam bent past 180 degrees (see above); the
  rift's round "eye" at its middle, which is the preview's round beam caps meeting there (Roblox beam ends are flat).

## Consequences

- 87 VFX presets; every existing preset compiles as before (`wind-slash`, `sword-slash` and `cross-slash` unchanged).
- The preview now shows tweened curve sizes frame by frame, so contact sheets of `helix-thrust` and other bow tweens
  look different from before; they are now correct.
- `vfx_build`'s preset enum grows by twenty names, so the tool listing's token count rises (budget raised on purpose).
- **Unverified in Studio** (VERIFY step 14.27): the look of all twenty with recorded sheets and real lighting, the
  arcs' placement relative to real sword animations, `piercing-wave` flown by `VfxPlayer.projectile`, the
  `orbit-ring` halo and astrolabe after upload, curve-size tweens on live beams, and the frame rate on a phone.
