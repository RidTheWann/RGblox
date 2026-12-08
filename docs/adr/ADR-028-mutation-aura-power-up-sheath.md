# ADR-028: mutation-aura as a power-up flame sheath with a signature per variant

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-08 to rework every `mutation-aura` variant,
  show it before and after, and make it look like an anime power-up aura.
- Amends: ADR-011 (VFX engine: the `mutation-aura` preset and `AURA_VARIANTS`)
- Related: `packages/mcp-server/src/core/vfx.ts`, `packages/mcp-server/tests/motion.test.ts`,
  `plugins/rgblox/skills/vfx/SKILL.md`, `docs/VERIFY-ON-DESKTOP.md` step 14.3

## Context

Every `mutation-aura` variant was the same two emitters: soft round glows drifting up from a cylinder around the
target, and sparkles. A variant changed the palette, the rate and the light, and some added one extra emitter. A
canvas preview of the compiled models (the scenes the owner was shown) read as loose coloured dots: no silhouette, no
motion beyond a drift, and rarities told apart mainly by colour. The `vfx` skill says an upgrade means each variant
gets its own signature, not a recolour. `magic-aura` shares the old base (`AURA_BASE`) and was not part of the request.

## Options

1. Hand-write a full emitter list per variant: 14 copies of the same sheath, which drift apart when one is tuned.
2. One builder for the shared sheath, parameterised by the few things that differ (flame rate and colour, flame
   overrides, crackle, pulse, light flicker), with each variant's signature layers in its `extra` list.
3. A new aura system or runtime feature (procedural lightning, mesh flames): more code for a look that particles
   and the existing timeline can already give.

## Decision

Option 2, all in `packages/mcp-server/src/core/vfx.ts`. `MUTATION_AURA` builds the sheath:

- `Aura`: fire tongues rising from the cylinder surface, velocity-aligned and stretched along their travel (negative
  `squash`), white-hot to primary to secondary over their life, following the target (`lockedToPart`).
- `Wisps`: wider, fainter tongues that close the tongues into one sheath; `Core`: a soft glow behind them
  (`zOffset` -1); `Sparkles` as before.
- Optional `Crackle` (short velocity-aligned spark streaks) and `Pulse` (a flat ease-out ground ring from `RING`)
  whose looping `every` burst comes with a surge burst of `Aura`, so the flame breathes with the ring.
- A looping `flicker` on the `Glow` light.

`AURA_VARIANTS` gains optional `flame`, `crackle`, `pulse` and `flicker` fields; `palette`, `rate`, `light`,
`gradient` and `extra` keep their meaning (`gradient` colours the flame). Rarity is a ladder: common is a calm silver
flame; uncommon adds a slow pulse and drifting spores; rare the first crackle; epic a storm of crackle and a nervous
light; legendary a tall golden pillar with a flare and rays above the head; mythic a crimson flame burning to
near-black tips with embers. The specials keep their identity: gold gleams, diamond ice-white with glints and
shards, rainbow spectrum tongues, glitch stepped colours with short jerky tongues and blocks, neon pink to cyan with
dense crackle, shadow a light-absorbing smoke flame with a violet rim, lava cooling to crust with embers and a smoke
plume, galaxy violet to deep blue with stars and a nebula swirl. The names `Aura`, `Sparkles` and `Glow`, the
variant names, the template names and the API are unchanged, so `system` overrides still merge. `magic-aura` keeps
`AURA_BASE`.

## Evidence

- Before: 458 tests, 0 skipped. After: 459, 0 skipped (pinned toolchain with Lune and Rojo). The new test checks that
  every variant has the sheath layers and velocity-aligned rising tongues; that, with every colour removed, no two
  variants compile to the same effect; that a pulse repeats with a flame surge; that the rarity ladder raises flame
  rate and never lowers light; and that `magic-aura` is unchanged. Every variant is grade A with no issues.
- Peak particles at full quality (low tier in brackets), before to after: common 20 (8) to 24 (9), uncommon 27 (11)
  to 42 (18), rare 35 (14) to 43 (18), epic 43 (17) to 51 (21), legendary 54 (21) to 68 (28), mythic 66 (26) to 77
  (31), gold 43 (17) to 53 (22), diamond 48 (19) to 57 (23), rainbow 51 (20) to 56 (23), glitch 51 (20) to 41 (16),
  neon 47 (19) to 56 (23), shadow 41 (16) to 48 (19), lava 57 (23) to 74 (30), galaxy 53 (21) to 66 (26). At most 8
  emitters and 1 light per variant.
- The before and after pictures shown to the owner come from a throwaway canvas preview of the compiled models
  (approximate textures, an added bloom, the cylinder shape taken as vertical). They are not Roblox renders.
- **Not seen in Studio.** Whether the sheath reads as one flame in play is unverified until
  `docs/VERIFY-ON-DESKTOP.md` step 14.3 is run.

## Consequences

- The aura is taller than before: tongues rise about four studs above the target's box. On small pets or items,
  play it with a smaller `scale`.
- Written aura templates keep the old look until rebuilt (`vfx_build ... write=true`).
- The look depends on Roblox's `fire` texture under `VelocityParallel`; if it reads poorly in Studio, the fix is the
  shared builder's flame layer, once, for every variant.
