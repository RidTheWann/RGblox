# ADR-030: power-aura preset with spike and bolt texture sheets

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-08 to make effects like two reference
  images of an anime power-up: a towering sheath of sharp flame spikes around a character, spikes fanning out at the
  feet, blue lightning crawling over the body, debris lifting off the ground and a glowing ground ring.
- Amends: ADR-016 (generated textures: two more sheets), ADR-029 (preview draws recorded sheets)
- Related: `packages/mcp-server/src/core/vfx.ts`, `src/core/vfx-textures.ts`, `src/core/vfx-preview.ts`,
  `src/tools/motion.ts`, `tests/motion.test.ts`, `plugins/rgblox/skills/vfx/SKILL.md`,
  `docs/VERIFY-ON-DESKTOP.md` step 14.9

## Context

The look in the references rests on two shapes that Roblox's built-in particle textures do not have: sharp, barbed
flame spikes (the built-in fire is a soft tongue, and stretching it only makes a longer soft tongue) and thin jagged
lightning arcs. Everything else in the look (layering, a sheath rising around the body, a pulsing ground ring,
crackle, a flickering light) is what `MUTATION_AURA` (ADR-028) already builds, sized for pets and items rather than
a character. The preview (ADR-029) drew every uploaded texture as a soft disc, so it could not show either shape.

## Options

1. Tune the existing fire texture and beams only: the spikes stay soft tongues; jittered beam arcs (as in
   `electric-shock`) need a runtime jitter event each and read as straight bands rather than arcs curling over limbs.
2. Two more generated sheets in the existing ADR-016 pipeline (`spike`, `bolt`), a `power-aura` preset that reuses
   `MUTATION_AURA` with spike flames and adds the character-specific layers, and the preview drawing recorded sheets
   from their own pixels.
3. Mesh flames or a new aura runtime: more code and assets for what particles with the right textures can show.

## Decision

Option 2.

- `spike`: four barbed flame spikes (a tall blade with sawtooth barbs, a white-hot core line, a thin halo and a soft
  root so overlapping spikes merge), random variants, kept upright, built-in `fire` until recorded. `bolt`: four
  jagged lightning arcs with a fork, random variants, built-in `spark` until recorded.
- `power-aura` (magic, looping, root 3x5x3 on the HumanoidRootPart): the `MUTATION_AURA` sheath with `spike` flames
  fanning out (wider spread, less stretch), a white-to-primary-to-secondary gradient, a fainter fill and wisps,
  crackle, and a ground ring at the feet every 0.7 s with a flame surge; plus `Fan` (low spikes splaying out from the
  feet), `Arcs` (`bolt` particles over the body in the accent colour), `Debris` (`shard` rocks lifting off) and
  `Motes`. Gold with blue lightning by default; `palette` recolours it, and `accent` colours the lightning apart from
  the flames.
- The preview takes the recorded sheets (`generated`) and draws their frames (variant per particle, loop by time,
  one-shot over life); `vfx_build mode="preview"` passes the project's recorded sheets and names the sheets a preset
  uses that are not recorded yet, since the preview and Studio then show the built-in fallback. Its framing keeps the
  whole reference figure in view, so a tall aura no longer cuts off the feet and ground ring.

## Evidence

- Before: 461 tests, 0 skipped. After: 462, 0 skipped (pinned toolchain with Lune and Rojo). The ADR-016 sheet test covers the new sheets (deterministic, exact grid, transparent cell borders, soft edges,
  distinct frames). New test: `power-aura` has every layer, the ring and fan at the feet, accent-coloured lightning,
  built-in textures until recorded and the `spike` and `bolt` sheets (with flipbook) once recorded, grade A with no
  issues, phone-tier peak 31 (75 at full quality), 9 emitters and 1 light. Preview tests: recorded sheets are drawn
  (no "soft discs" note, different pixels); the tool lists `pending_textures` until the sheets are recorded.
- Preview frames of the gold default and a blue palette, with the sheets recorded, were compared by eye with the
  reference images by the maintainer; they show the spiky fanning sheath, arcs and ring. They are the preview's
  approximation, not Roblox's renderer.

## Consequences

- 37 presets and 10 generated sheets. Until the owner uploads and records `spike` and `bolt`, the aura shows soft
  fire and sparkles where the spikes and arcs go: the intended look needs the upload (ADR-016 flow).
- The preview does not hide particles behind the figure (no depth test against it), so the figure reads lighter than
  in Studio, where the character covers the back half of the sheath.
- Unverified in Studio: how the spikes and arcs look, whether Cylinder-shaped emission directions match the
  preview's assumption, and the frame rate with several auras (VERIFY step 14.9).
