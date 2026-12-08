# ADR-033: preset library from master to basic craft

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-08: improve every preset in depth and add
  many more, so that a model building effects is not left guessing, covering effects from the hardest for a person to
  make by hand to the easiest.
- Amends: ADR-011 (VFX engine presets), ADR-026 (staged combat presets), ADR-032 (ink variants)
- Related: `packages/mcp-server/src/core/vfx.ts`, `src/tools/motion.ts`, `tests/motion.test.ts`,
  `tests/upgrades.test.ts`, `plugins/rgblox/skills/vfx/SKILL.md`

## Context

The 34 presets from before the slash pack (ADR-031) were thin next to the newer ones: one to four layers, most with
every layer firing at t = 0 and loops without a pulse. A model asked for an effect had 47 presets to choose from with
nothing saying which were big set pieces and which were small, frequent effects.

## Options

1. A hand-written difficulty field per preset: one more thing to keep in step by hand, and a judgement that drifts.
2. A craft level derived from each preset's own structure: layers, timeline beats and the kinds of beat, meshes,
   ribbons, custom sheets and lights. It cannot drift from the preset, and it rises when a preset gets richer.
3. No level: the listing stays flat, and the coverage from hard to easy can't be checked.

## Decision

Option 2, plus a rework and new presets on the existing builders. No new tool, schema break, emitter type or event.

- `presetCraft(name)` scores a preset and maps the score to five levels: `master`, `expert`, `advanced`,
  `intermediate` and `basic`. `vfx_build mode="presets"` lists presets hardest first with `craft` and a
  `craft_ladder`; the skill tells the model to match the level to the moment.
- Every one of the 34 older presets is reworked through the existing emitters, `FLASH`, `RING`, two small helpers for
  repeated layers (`STREAKS` for spark streaks, `GLINTS` for star glints) and the timeline. They get more layers (star
  flares, streaks, rings, inner glows, dust, embers, speed lines), staged beats and echoes, and loops that pulse.
  Names, emitter names, families and the API are kept, so existing callers and the owner's games keep working, and
  every preset stays grade A within the phone budget.
- Sixteen new presets cover every level. Master: `sword-storm`. Expert: `meteor-strike`, `black-hole`,
  `earth-spikes`, `shield-break`, `revive`, `wind-slash`. Advanced: `slime-splat`, `pickup-sparkle`. Intermediate:
  `fire-breath`, `smoke-trail`, `bubbles`. Basic: `sparkle`, `dust-motes`, `ember-float`, `falling-leaves`. The
  levels are computed, so they can move when a preset changes.
- The newest presets were already layered; `cross-slash`, `ground-eruption`, `star-burst` and `power-aura` get the
  `ink` variant the mesh presets have.

## Evidence

- Before: 472 tests, 0 skipped. After: 475, 0 skipped (pinned toolchain with Lune and Rojo).
- New tests:
  - every preset has three or more layers without recorded meshes, and every one-shot plays in two or more beats;
  - the listing is hardest first and every level holds at least five presets;
  - the meteor's fall time equals its impact beat, the sword-storm cuts stagger and thin tail-first, and the
    earth-spike rows stagger;
  - the eleven `ink` variants are grade A with their dark layers unlit.
- Older tests that counted layers or peaks (`explosion` and `fireworks` peaks, `energy-beam` end attachments,
  volume parts) were updated to the new layers.
- Every preset compiles to grade A with no issues. Preview sheets of the reworked and new presets were looked at
  while tuning; the portal's pulse ring was made camera-facing.

## Consequences

- The craft level is a heuristic of build effort, not of how good an effect looks.
- Every preset looks different from before once rebuilt; how the reworked and new presets look in Studio is
  unverified (VERIFY steps 14.17 to 14.19).
