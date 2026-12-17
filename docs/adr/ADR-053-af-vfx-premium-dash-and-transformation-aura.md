# ADR-053: AF-VFX-03 premium dash and AF-VFX-04 transformation aura

- Status: accepted
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) AETHERFORGE Phase 2 mission, Batch C ("AF-VFX-03 premium dash"
  and "AF-VFX-04 transformation aura"), and their go-ahead of 2026-12-17 to continue with Batch C.
- Related: ADR-050 (`dash-trail` review), ADR-052 (Batch B), `packages/mcp-server/src/core/vfx.ts`,
  `src/core/vfx-meshes.ts`, `tests/af-vfx.test.ts`, `plugins/rgblox/skills/vfx/references/vfxplayer-runtime.md`

## Context

The handoff asks for two effects.

**AF-VFX-03, a premium dash.** It has six layers, each with lifetimes, colours and attachments:

- L1 ignition flare;
- L2 twin shoulder rails;
- L3 body wake;
- L4 afterimages;
- L5 shards and gold sparks;
- L6 foot dust and brake skid.

Its stages are DashAnticipate 0, DashLaunch 0.06, DashPeak 0.12 to 0.28, DashBrake 0.30 and DashRecover 0.42 s. Its
constraints:

- At most two afterimages, as game code rather than an invented `vfx_build` property.
- On the low tier, no ghosts, while the rails and wake stay whole.
- `dash-trail`, already reviewed (ADR-050), is to be kept rather than replaced.

**AF-VFX-04, a transformation aura.** It has six components:

- C1 ground runic ring;
- C2 sheath (a native Highlight plus a tight torso emitter);
- C3 rising flame plumes;
- C4 two counter-tilted astrolabe rings;
- C5 contour lightning;
- C6 runic shards and gold motes.

Its stages are TransformStart 0, Gather 0.45, Orbit 0.95, Burst 1.45 and Sustain 2.1 s. The Burst carries a light pulse
(3.5, range 24) and a field-of-view kick of +6 degrees. After the Sustain it settles into a combat-idle loop. Its
constraints:

- The aura must frame the character, not hide it.
- On the low tier, fewer flames and one lightning particle in place of the beams, while the ring, sheath and orbit
  rings are kept.

What RGblox has:

- Presets with particles, beams, trails and meshes.
- Timeline events: `enable`, `disable`, `tween`, `spin` (about a mesh's own up axis), `jitter`, `flash`, a one-shot
  `highlight` flash, and `every` repeats in loops. Each event can carry a `minQuality`.
- The QA rule `excessive-emitters`: grade B above ten particle, beam and trail emitters. Meshes do not count.
- No preset field for character clones, a held Highlight or camera control.

## Options

1. Change `dash-trail` and `power-aura` in place, or add variants of them. A variant merges emitters by name and
   cannot remove layers or retime them, so it would keep layers the handoff does not want.
2. Add two presets on the existing emitters and timeline, a generated mesh for the rings, and type-checked game-code
   snippets for what no preset field covers. This is the decision.
3. Extend `VfxPlayer` or the preset schema with clones, held highlights and camera kicks. That would be a new
   runtime feature that only these two effects use, which the mission rules out ("do not invent parameters").

## Decision

Option 2.

### `aether-dash`

A movement preset that follows the HumanoidRootPart. It grades A, with ten emitters and a peak of 50 particles (26 on
the low tier). `dash-trail` is unchanged.

| Layer | What it does |
| --- | --- |
| L1 | White-to-cyan flares between the shoulder blades and at the boots, peaking early and gone by 0.1 s. |
| L2 | Two camera-facing needle trails at the shoulders: white, cyan (0.25), sapphire (0.85). They last 0.25 s and are enabled from 0.06 to 0.30 s. |
| L3 | A flat wake trail 0.6 studs behind the torso, hip to mid-back: cyan, sapphire, violet. It lasts 0.22 s over the same window and tapers to a point. It is the first trail, and its attachments straddle the root, so the preview draws the dash travelling. |
| L4 | A sapphire `highlight` pulse at 0.12 s on every tier. The snippet "Premium dash with afterimages" adds up to two ForceField snapshots of the character's visible parts, armour and weapon included, at 0.12 and 0.19 s, each fading over 0.22 s. It skips them on the low tier. |
| L5 | Cyan shards and gold needles streamed back at 12 to 22 studs/s from 0.06 to 0.30 s. |
| L6 | Unlit slate dust at launch and again at the brake, plus forward gold skid sparks at the brake. |
| Recover | Five slate-cyan mist puffs at hip height that spread out from 0.42 s. |

### `aether-transform`

A looping magic preset that grades A, with ten emitters plus three meshes and a peak of 53 particles (28 on the low
tier).

| Component | What it does |
| --- | --- |
| C1 | A gold `orbit-ring` mesh on the ground. It spins at 22 degrees/s, tweens from 1 to 9.5 studs by the burst and settles to 7.5 at the sustain, with a slow transparency breath. It dims from the Orbit stage, so the body, not the feet, holds the brightest values. Under it, a particle seal crossfades every second, so the ring holds even before the mesh is recorded. |
| C2 | A small, faint glow emitter drawn behind the body (ZOffset -2). The held Highlight sheath (fill 0.88, outline breathing 0.15 to 0.35) is the snippet "Transformation with a held sheath". |
| C3 | Two camera-up spike plumes on the shoulder tops, flanking the head (ZOffset -1.2): cyan base, sapphire middle, violet tips, each narrowing upward. They rise at 6 to 11 studs/s and live 0.45 to 0.65 s. A surge of four cards per side comes at the burst; the base rate is the calmer sustain density. The handoff puts them behind the torso, but the game camera sits behind the character, so plumes there covered the head (critic round 1). |
| C4 | Two `orbit-ring` meshes, gold and cyan, 7.2 and 6.6 studs across, tilted +38 and -38 degrees. They pop in with BackOut at 0.95 s, spin at 70 and -95 degrees/s, and dim and shrink to 0.9 at the sustain. |
| C5 | Two shoulder-to-floor beams that flicker every 0.2 s and jitter every 0.1 s, from medium quality up. A bolt particle crawls the body on every tier. |
| C6 | Deep-sapphire rune shards, born light so they read on dark skies, and champagne-gold motes rising at 1.8 to 3.5 studs/s on a 4.5-stud cylinder around the character. |
| Burst | The seal and the gold ring flash, with a light flash of 3.5 (range 24), a rim `highlight` flash and a shake from the medium tier up. A separate ground-flash emitter was dropped to make room for the second plume within ten emitters. The field-of-view kick is in the snippet, on the transforming player's own camera only. |

On the low tier, particle rates halve, so there are fewer flames, shards and motes, and the beams do not enable. The
seal, the sheath glow, the bolt particle and the three meshes are kept.

### `orbit-ring` mesh

An astrolabe ring 1 stud across with 624 triangles: three 100-degree arcs with 20-degree gaps, each a thin ridged band.
The gaps make a spin about the ring's own axis visible, which a closed ring would hide.

### Deviations from the handoff, and why

- **The stage names are not animation markers.** Each preset plays from its first stage and times the rest itself. A
  game plays `aether-dash` at DashAnticipate and `aether-transform` at TransformStart. Adding generators only to carry
  marker names was not needed.
- **No dual-axis gimbal precession on C4.** The rings spin about their own tilted axes. Precession would need a
  RunService loop on the mesh welds; it is left to game code.
- **C1 is a mesh ring and a particle seal**, not an engraved SurfaceGui decal. No rune texture exists, and a decal would
  need an uploaded image.
- **No airborne check for L6.** The dust also plays in the air; checking `Humanoid.FloorMaterial` is game code.
- **The handoff's ZOffset on trails is not used.** Trails have no ZOffset. The wake is offset 0.6 studs behind the
  torso instead.

## Evidence

- **Tests.** `tests/af-vfx.test.ts` covers:
  - `dash-trail` is untouched;
  - both presets grade A within ten emitters;
  - each stage's events at 0, 0.06, 0.12, 0.30 and 0.42 s, and at 0, 0.45, 0.95, 1.45 and 2.1 s;
  - the wake sits behind the torso and the rails are needles at the shoulders;
  - the sheath and plumes draw behind the body;
  - the ring sizes and tilts;
  - the low-tier rules: beams only from medium up, and seal, sheath, bolt and rings with no quality gate;
  - the meshes build once recorded;
  - `orbit-ring` has 624 triangles and is flat.
- **Snippets.** Both new snippets type-check under `--!strict` and are StyLua-formatted (`tests/templates.test.ts`).
- **Critic review.** Two rounds by an external critic applying the `vfx-critic` rubric to offline frames: a
  general-purpose agent, not the installed plugin's `vfx-critic`. `qa-judge` was not run.

  | Preset | Round 1 | Round 2 |
  | --- | --- | --- |
  | `aether-dash` | PASS 1.83 | PASS 1.83 |
  | `aether-transform` | PASS 1.67, borderline: plumes covered the head from the game camera | PASS 1.67: head clear in every frame |

  After round 2 these were applied but not re-reviewed:
  - the wake's tail dissolves;
  - the mist spreads;
  - the plumes taper and live shorter;
  - the seal dims from the Orbit stage;
  - the gold ring flashes at the burst;
  - the shards are born light;
  - the motes are champagne gold.
- **Open critic notes:**
  - the wake still reads as a flat panel;
  - the burst has no outward-moving shape;
  - the plume shape reads as brushes from the game camera.

## Consequences

- 67 VFX presets and 9 generated meshes. Every existing preset compiles as before.
- `orbit-ring` needs an uploaded mesh id, as the other generated meshes do. Until then the particle seal, plumes,
  lightning, shards and motes still play, and the preview draws the rings.
- **Unverified in Studio** (VERIFY steps 14.25 and 14.26):
  - the trails on a real dash;
  - the ghost snapshots on R15 characters with accessories, and their cost;
  - the Highlight sheath next to other Highlights (Roblox caps how many render at once);
  - the ring meshes' pivot after upload;
  - the field-of-view kick;
  - the frame rate on a phone.
