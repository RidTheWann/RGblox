# ADR-031: slash pack: generated ribbon textures and anime impact presets

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-08 for effects like a set of reference
  images (a red cross slash with crescents, a ground eruption of spikes and dark ink strokes, a star-flare hit, swirl
  rings and a lightning tornado), built in stages on one pull request.
- Amends: ADR-016 (generated textures: ribbon sheets), ADR-029 (preview draws them)
- Related: `packages/mcp-server/src/core/vfx.ts`, `src/core/vfx-textures.ts`, `src/core/vfx-preview.ts`,
  `tests/motion.test.ts`, `tests/upgrades.test.ts`, `plugins/rgblox/skills/vfx/SKILL.md`

## Context

The slashes in the references are textured: a hard bright edge, a streaked body thinning to a long tail, speed lines.
RGblox's beams and trails had colour, width and transparency only, and its generated sheets (ADR-016) were for
particles. The swirl rings and the tornado are made in Roblox games with rotating meshes and scrolling textures, which
RGblox does not build; they are out of this ADR's scope (a mesh VFX subsystem needs its own decision).

## Options

1. Hand-tune plain beams further: a slash stays a flat band.
2. Extend the ADR-016 pipeline: a generated sheet may be a Beam or Trail texture, named with the same `generated`
   field, stretched once along the ribbon once recorded and plain until then; new presets use them.
3. Ship image files with the plugin: binary assets RGblox cannot regenerate or check, and still an upload per game.

## Decision

Option 2, in stages.

- Stage 1: `swoosh`, a slash blade for a Beam or Trail (tail at Attachment0, head at Attachment1, hard edge on top,
  streaked body, speed lines). Beam and Trail emitters take `generated`; a recorded sheet sets `Texture` and
  `TextureMode` `Stretch`. The preview draws a recorded ribbon sheet along the ribbon (texture top on the ribbon's
  left seen from its tail). Existing presets are unchanged: `slash-arc`'s widths taper with the blade's own taper
  into a sliver, and the owner already uses it in a game.
- Stage 2: `cross-slash` (combat, 0.6 s, facing the root's -Z): two diagonal blade beams with `swoosh` and white-hot
  core beams, the second enabled 0.07 s after the first, each thinning tail-first as `slash-arc` does; only the tail's
  curve control point bows the cut, so the head stays a clean point. On the second cut: a flash, a camera-facing ring,
  spark streaks and star glints, a light pop and a small shake; a dark non-additive smear swells behind.
- Stage 3: `ink`, four dark brush strokes flicked upward (ragged edges, dry gaps, a side flick, splatter), kept
  upright, for a dark colour with no light emission; and `ground-eruption` (combat, 1 s, played on the ground): a
  flash, a flat ring, a fan of `spike` flames with an echo burst 0.08 s later, `ink` strokes a beat after, two
  `swoosh` arcs bent up over it that thin tail-first, spark streaks, tumbling rocks, rolling dust, a light pop and a
  shake. Blue by default; the reference's orange version is a palette.
- Stage 4: `star-burst` (combat, 0.7 s, at a hit point): four camera-facing ray beams from the hit point, thick at
  the centre and pointed at the tip, retracting with the horizontal pair last; big spinning `star` glints and small
  twinkles, a `swoosh` dome arc bent up over the hit, spark streaks, a camera-facing ring, a light pop and a small
  shake. Ten emitters, the QA limit; a glow splash layer was dropped to stay within it.

## Evidence

- Before: 462 tests, 0 skipped. After stage 4: 466, 0 skipped (pinned toolchain with Lune and Rojo).
- Stage 1: the ADR-016 sheet test covers `swoosh`; a new test checks that a recorded sheet gives a Beam and a Trail
  its id with `Stretch` and that they stay plain until recorded; the preview test checks that a recorded ribbon sheet
  is drawn (no "not drawn" note, less coverage than a flat band).
- Stage 2: a new test checks the four camera-facing beams, the second cut's timing, the flash on it, tail-first
  thinning and the recorded blade texture; grade A with no issues, peak 40 particles.
- Stage 3: the ADR-016 sheet test covers `ink`; a new test checks that ink is unlit and velocity-aligned, the beat
  (spikes first, ink and arcs after, a spike echo) and the recorded `spike`, `ink` and `swoosh` textures; grade A with
  no issues, peak 96 particles.
- Stage 4: a new test checks the four tapering camera-facing rays, the horizontal pair retracting last, the dome arc
  and the glints; grade A with no issues, peak 41 particles.

## Consequences

- Each new sheet is one more upload for the owner before its look shows.
- Unverified in Studio: which way Roblox lays a Beam's texture across its width (the preview assumes the top on the
  left), and how the sheets look.
