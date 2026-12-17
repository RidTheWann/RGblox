# ADR-049: VFX preview moves trails, optional scale figure, and a readable dash-trail

- Status: accepted
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) requests of 2026-12-17: upgrade RGblox's 3D and VFX pipeline
  with visual evidence behind each change, and let the preview's Roblox character be switched off.
- Amends: ADR-029 (VFX preview frames), ADR-033 (`dash-trail`)
- Related: `packages/mcp-server/src/core/vfx-preview.ts`, `src/core/vfx.ts`, `src/tools/motion.ts`,
  `tests/motion.test.ts`, `plugins/rgblox/skills/vfx/SKILL.md`, `plugins/rgblox/agents/vfx-critic.md`

## Context

An audit rendered every preset's preview with all generated sheets recorded and read the frames as the `vfx-critic`
would. Three problems came up:

1. The preview never moved the root. A Roblox Trail draws only where its attachments travelled, so `weapon-trail`
   rendered as empty frames, and `dash-trail`, `smoke-trail` and `fireball` lost their trails. The critic, which
   judges from these frames, could not review any trail effect.
2. Every trail was drawn as a camera-facing ribbon, also with `FaceCamera` off (`weapon-trail`). Once the root moved,
   a blade swing showed as a solid white disc, and seen from the side as a half disc, where Roblox shows a fan face-on
   and a line edge-on.
3. With trails drawn faithfully, `dash-trail`'s `Streak` (3 studs wide, Transparency 0.2, additive white,
   camera-facing) covered the dashing character in the player camera: a glowing blob that hides gameplay.

The owner also asked for the 5-stud reference character to be optional. The core already had `reference`, but the
tool could only hide it together with the floor (`ground: null`).

## Options

1. A `motion` tool parameter that the model must remember to pass for trail effects. It costs tool-list bytes and
   relies on the model, and a forgotten parameter gives empty frames again.
2. Derive the motion from the system itself: no trail, no motion; a trail whose attachments sit on one side of the
   root is held at one end (a blade) and swings; a trail that straddles the root (dash, projectile, exhaust) travels
   forward with the camera following. No parameter, and it covers all four shipped trail presets.
3. Leave the preview still and tell the critic not to judge trails.

## Decision

Option 2, inside the existing simulator. No new tool, mode, emitter type or event.

- `renderVfxPreview` takes `motion` (`auto` by default, or `none`, `swing`, `travel`) for scripts and tests, and
  reports the motion it used. Swing turns the root 70 degrees each way about its forward axis every 0.8 s; spawn
  positions, emission directions and trail points follow it. Travel moves forward at 24 studs/s with the camera
  following, so world-space particles and trail points stream back; particles locked to the part ride along. A note
  says which motion was used and that in a game the part's own motion lays the trail.
- Trails with `FaceCamera` off are rasterised as the strip between their two attachment paths, with colour,
  transparency and width scale by age and the generated sheet sampled across the strip. Camera-facing trails keep the
  old ribbon.
- `vfx_build mode=preview` takes `figure` (default true): `false` hides the scale character and frames the effect
  without it; the floor stays. The result carries `figure: false` and `motion` only when they apply.
- `dash-trail`: `Streak` is now 2.2 studs (body height), Transparency 0.3 to 1, white to primary to secondary, width
  tapering, `swoosh` sheet once recorded; two thin shoulder trails, `RailL` and `RailR` (`FaceCamera` off), lay the
  direction and turn off with the streak. Names, family and API are kept.
- `weapon-trail`, once the swept-strip preview showed it: `Blade` white to primary to secondary with Transparency 0.05,
  0.45, 1 over 0.15 s; `Glow` from -0.6 to 3.6 studs (1.4 times the blade), Transparency 0.7, LightEmission 0.6;
  `Sparks` from the tip at 4 to 10 studs/s with Drag 4. Names and API are kept.

## Evidence

- Before: 587 tests, 0 skipped. Tests added for the motion choice of every trail preset and of a trail-less one, a
  visible swing against a still root, a fan seen edge-on covering under 35 % of what it covers face-on, the figure
  switch, and `dash-trail`'s widths, transparency, colour steps, rails and grade.
- `dash-trail` is grade A with the same particle peak (22, 12 on the low tier). Its craft level rises from advanced
  to expert. Its frames were looked at in the game, side and low-tier views: the character stays visible, and the
  rails and streak read on the low tier.
- An independent agent applied the `vfx-critic` rubric to the game, side and low-tier frames (not the plugin's own
  critic agent, and not in Studio). It rated `dash-trail` PASS (1.5) and `weapon-trail` REVISE (1.33): a flat white
  fan, a glow the same width as the blade and sparks too weak. The `weapon-trail` change follows its colour, halo,
  spark and lifetime fixes; the mid-swing hit flash it also suggested needs an animation marker and is not done. Its
  `dash-trail` suggestions (rings, sparks, smoke) are not done either. Grade A, peak 9; 591 tests, 0 skipped.
- The tool list grows by 91 bytes (`figure`). The fx fast-lane task reads 394 bytes more: the motion note and
  field in the fireball preview, and the `vfx` skill's new lines. `tests/fixtures/token-budget.json` was regenerated
  on purpose, and the fast-fx eval mock was regenerated from the real tool.

## Consequences

- Trail presets preview differently from before: they now show a trail. Previews without trails are byte-identical
  (`motion` is `none`).
- The swing and travel are stand-ins. A real weapon swing comes from the animation (`TrailOn`/`TrailOff` markers),
  so the trail's shape in a game is still a Studio check (VERIFY step 14).
- How the reworked `dash-trail` looks in Studio, with Bloom and the swoosh sheet, is unverified.
