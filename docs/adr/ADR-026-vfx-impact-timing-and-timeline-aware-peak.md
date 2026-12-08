# ADR-026: VFX impact timing, combat layering and a timeline-aware particle peak

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) "Focused VFX Quality Upgrade" directive of 2026-12-08
  (improve the existing presets, timing and QA with the smallest set of changes; no new framework, tools or
  presets; never present a QA grade as proof of visual quality).
- Amends: ADR-011 (VFX engine: VFX QA's `particle-budget` estimate, the shared `FLASH` and `RING` layers)
- Related: `packages/mcp-server/src/core/vfx.ts`, `packages/mcp-server/tests/motion.test.ts`,
  `plugins/rgblox/skills/vfx/SKILL.md`, `docs/VERIFY-ON-DESKTOP.md` step 14

## Context

An audit of the VFX engine against the combat presets (`hit-spark`, `slash-arc`, `impact-shockwave`, `explosion`,
`energy-beam`, `dash-trail`) found three groups of defects. None needs a new system; each sits in code that exists.

1. **The peak-particle estimate ignored time.** `analyzeVfx` grouped burst counts by identical timestamp and took
   the largest group, then added every rate emitter at its full `rate x lifetime`. Bursts at different times whose
   particles are still alive were never summed, `every` repeats in loops were ignored, and a rate emitter enabled
   for 0.5 s counted as if it ran forever. `fireworks` reported 71 particles; its rocket tail (34) is still alive
   when the shell (70), glitter (40) and flash (1) burst 0.62 s later, so its true peak is 145. `level-up` reported
   85 for a peak of 61. Better timing (staggered layers, echo rings) would have widened that gap unseen.
2. **The shared impact layers were soft.** `FLASH` (7 presets) started at 20% of its size and peaked at 40% of its
   life, about three frames late at 60 fps, and faded linearly from the first frame. `RING` (11 presets) grew at a
   constant rate, which reads as mechanical: a shock front is fast at first and slows as it spreads.
3. **Combat composition gaps.** `slash-arc` tweened only `Width1` to 0, so a 0.25-stud sliver stayed until the
   disable event removed it in one frame; it had one flat layer; its sparks used the default `Top` direction and
   flew up, not along the attack. `impact-shockwave` had no contact flash or light. `explosion` burst opaque,
   non-additive smoke on frame one, able to sort in front of its own core. `energy-beam`'s description promised end
   sparks, but nothing marked where the beam lands. `dash-trail`'s description promised speed sparks it lacked.

## Options

1. A new scoring or simulation framework for QA, more presets, or runtime changes for per-play curves.
2. Rework the existing estimator, the two shared helpers and the named presets in `vfx.ts`, keeping every public
   name, field and runtime behaviour.

## Decision

Option 2, all in `packages/mcp-server/src/core/vfx.ts`:

- **Timeline-aware peak.** The live particle count is a step-and-ramp function of time: a burst adds its count for
  its emitter's longest lifetime (half-open); a looping burst with `every` repeats (only in loops, as `VfxPlayer`
  does); a rate emitter ramps up over one lifetime while enabled and drains over one lifetime after it is disabled
  or after a one-shot's duration (VfxPlayer disables every emitter then). The maximum of such a function lies at a
  burst start, a burst end or a ramp corner, so one sorted sweep over those instants is exact and deterministic.
  Repeats are expanded up to the last event plus the longest lifetime and period (capped at 10,000 per event).
  `estimatedPeakParticles` keeps its meaning (full quality, every event) and thresholds. A new
  `peakByQuality: { low, medium, high }` applies VfxPlayer's tier rules (`scaledCount` rounding with at least one
  particle, rates times the multiplier, `minQuality` events skipped), so the phone tier can be read directly.
- **`FLASH`**: 60% of its size on the first frame, full size by 15% of its life, held nearly opaque through the
  first quarter, then fading. **`RING`**: ease-out cubic growth (about 72% of its growth by 35% of its life), fading
  from the middle of its life.
- **Presets** (names of existing layers unchanged, so `system` overrides still merge):
  - `hit-spark`: a small camera-facing `Ring` (0.16 s) as an impact silhouette that reads where 0.35-stud sparks
    do not.
  - `slash-arc`: the `Arc` body (primary/secondary, `lightEmission` 0.7 so it keeps some coverage on bright
    backgrounds) around a white-hot `Core` beam; both widths of both beams tween to 0 before each beam is disabled;
    the tail (`Width0`) thins before the leading edge, so the arc retracts along the swing; `Spray` throws
    velocity-aligned streaks forward (`Front`, the bulge side).
  - `impact-shockwave`: a contact `Flash`, an echo of the same `Wave` 0.09 s later (a second burst, no new
    emitter), dust 0.04 s after the hit with an ease-out billow and slight rise, tumbling debris, a 0.2 s light pop.
  - `explosion`: smoke bursts 0.1 s after the core, fades in, swells with ease-out and sorts behind the fire
    (`ZOffset` -0.5); the fireball rises slightly and sorts in front.
  - `energy-beam`: `Impact` spark streaks on the beam's end. `followTarget: true` now also works on a point
    particle emitter: its attachment carries `RGbloxEnd`, which `VfxPlayer` already moves to `options.to`, so the
    runtime is unchanged.
  - `dash-trail`: the spark streaks its description promised, thrown behind (`Back`).

## Evidence

- Before: 448 tests, 0 skipped. After: 458 tests, 0 skipped (pinned toolchain with Lune and Rojo 7.7.1): seven
  for the estimator (overlapping bursts, per-emitter lifetimes, enabled windows, `every`, quality tiers, large and
  dense counts, every preset's low tier under 400), three for the presets (first-frame flashes and ease-out rings,
  staged and dissolving combat timelines, the impact sparks on the moving end), and the Lune builder test now checks
  that the impact emitter's attachment carries `RGbloxEnd` through the Luau builder path.
- Every preset and aura variant still compiles to grade A with no issues and builds with `rojo build`.
- Estimates that changed: `fireworks` 71 to 145, `level-up` 85 to 61, `teleport` 38 to 36; all others unchanged.
- **Not seen in Studio.** No Studio session was reachable. Whether the new timing and layering look better in play
  is unverified until `docs/VERIFY-ON-DESKTOP.md` step 14 is run.

## Consequences

- A system with staggered bursts can now cross the budget thresholds where it did not before; that is the point.
- Every preset built with `FLASH` or `RING` looks different: snappier flashes, decelerating rings. Rebuild written
  templates (`vfx_build ... write=true`) to pick it up.
- Tween targets in the timeline are absolute and are not scaled by `scale`; the new tweens only go to 0, which is
  correct at any scale.
