---
name: vfx
description: Build Niagara-style game VFX with `vfx_build`: emitters (particles, beams, trails, shells) with spawn, shape, init, update and render settings, lights, a timeline (burst, enable, disable, tween, flash, shake, highlight, sound, jitter, flicker) and low/medium/high scalability. 28 presets: combat (hit spark, slap, slash, shockwave, explosion, muzzle flash), magic (aura, heal, portal, fireball, lightning, ice, poison), sci-fi (beam, teleport, shield), environment (campfire, rain, snow, fireflies, storm), rewards (cash, level-up, confetti, mutation aura in 14 variants) and movement (dash, footstep dust, weapon trail). Palette, scale and intensity overrides, bundles, a VfxPlayer runtime and a 13-rule VFX QA. Use when the user wants particles, hit or impact effects, ability VFX, auras, trails, beams, explosions, weather particles or reward bursts. Not for character animation clips (`rgblox:animation`), global Lighting/Atmosphere/post-processing (`rgblox:world-lighting`), or GUI tweens (`rgblox:ui`).
allowed-tools: mcp__plugin_rgblox_rgblox__vfx_build mcp__plugin_rgblox_rgblox__project_inspect Read Glob
---

# VFX systems (`vfx_build`)

A system compiles to an invisible, anchored, non-colliding root Part (a template) holding emitters, attachments and
lights. Its `RGbloxVfx` attribute carries the timeline, so the static `VfxPlayer` runtime clones, places, sequences,
scales and cleans it up.

| Niagara idea | RGblox |
| --- | --- |
| System / emitter | Root Part / `particles`, `beam`, `trail`, `shell` emitters |
| Spawn, shape, init, update, render modules | `rate`/`burst`; `shape`; `lifetime`, `speed`, `size`...; `acceleration`, `drag`; `texture`, `lightEmission`, `flipbook` |
| Curves and gradients | `size`, `transparency`, `squash` curves; `color` gradients (Rojo-canonical sequences) |
| Event track / sequencer | `timeline` events with `t`, `every` (repeat) and `minQuality` |
| Scalability | `scalability: { low, medium, high }` multipliers, distance culling, active budget |
| User parameters | `palette` (`primary`, `secondary`, `accent`), `scale`, `intensity`, per-play options |

## Workflow

1. `project_inspect` for the folder mapped to `ReplicatedStorage` (default `src/shared`).
2. `vfx_build mode="presets"`: presets with families, aura variants, textures, emitter types, timeline events, QA rules.
3. Dry run: `preset` (+ `variant` for `mutation-aura`), `palette`, `scale` (0.05-20), `intensity` (0.1-4); or a custom
   `system` (`references/custom-systems.md`); or `bundle: ["hit-spark", "mutation-aura:mythic"]` for one Folder.
4. Fix QA to grade `A`, then `write: true`. Output `src/shared/VFX/<Name>.model.json` (or a `--!strict` Luau builder in
   script-sync projects) plus `src/shared/RGblox/VfxPlayer.luau`.
5. Play it from code (`references/vfxplayer-runtime.md`): `VfxPlayer.play("hit-spark", part, { scale = 1 })`. Play
   cosmetic VFX on clients; the server fires a RemoteEvent with a position, not the effect itself.
6. Marker-driven VFX: `anim_build mode="graph"` maps animation markers to presets (`Hit` -> `hit-spark@RightHand`).
7. `/rgblox:push` (dry run first), then playtest. RGblox beams and glow render in Studio and are used in a live game
   (owner report R2); culling, shake and quality tiers are not yet checked there (`docs/VERIFY-ON-DESKTOP.md` step 14).

## Picking presets

| Need | Preset |
| --- | --- |
| Melee contact, damage numbers moment | `hit-spark`, `slap-impact`, `slash-arc`, `impact-shockwave` |
| Guns, grenades, abilities | `muzzle-flash`, `explosion`, `fireball` (loop, on the projectile), `lightning-strike` (sky to ground), `ice-shatter` |
| Buffs, zones, status | `magic-aura`, `heal-pulse`, `shield-bubble`, `poison-cloud`, `portal` |
| Sci-fi | `energy-beam` (from the target to `options.to`, follows it), `teleport` |
| Ambience | `campfire`, `fireflies`; weather volumes `rain`, `snow`, `storm` (60x60 studs, `storm` 70x70: move them with the camera or scale them) |
| Rewards, rarity | `cash-burst`, `level-up`, `confetti`, `mutation-aura` + variant (`common`..`mythic`, `gold`, `diamond`, `rainbow`, `glitch`, `neon`, `shadow`, `lava`, `galaxy`) |
| Movement | `dash-trail`, `footstep-dust`, `weapon-trail` (looping; stop it with the handle) |

Looping presets (auras, portal, shield, poison cloud, fireball, campfire, weather, energy beam, weapon trail) run until
`handle.stop()`. One-shots clean up by themselves.

## Design rules

- Layer like a film effect: a short bright core (flash, 0.05-0.15 s), secondary sparks or debris, a slow tail
  (smoke, embers), one light flash, optional shake. Readability beats particle count.
- Additive glow: `lightEmission` near 1, `lightInfluence` 0. Smoke: `lightEmission` 0, `lightInfluence` near 1.
- Size curves grow then fade; transparency curves start near 0 and end at 1. Never pop out at full opacity.
- Use `palette` instead of editing colors per emitter, so one preset serves every team, element or rarity.
- Budget: under about 400 live particles per system on phones, at most 2 lights, no shadows, 10 emitters at most.

## VFX QA (13 rules)

| Code | Severity | Fix |
| --- | --- | --- |
| `particle-budget` | warning > 400, error > 1200 | Lower rate, lifetime or burst; add scalability |
| `missing-scalability` | warning | Heavy systems need `scalability.low` < 1 |
| `overdraw-risk` | warning | Big, many, additive particles cost fill rate |
| `beam-missing-attachments`, `trail-missing-attachments` | error | Beams and trails need both attachments |
| `vfx-light-overload` | warning | At most 2 lights, none with shadows |
| `excessive-emitters` | warning | Over 10 emitters: merge or split |
| `oneshot-never-ends` | error | One-shots need a positive `duration` |
| `dead-emitter` | warning | Rate 0 and no burst, or disabled and never enabled |
| `timeline-unknown-target` | error | Timeline targets must name an emitter or light |
| `long-lifetime` | warning | Over 10 s in a one-shot delays cleanup |
| `vfx-collision-waste` | warning | VFX parts: CanCollide, CanQuery, CanTouch false |
| `placeholder-texture` | error | Replace `rbxassetid://0` with a real id or a built-in texture name |

Score: 100 minus 20 per error and 6 per warning; ship grade `A`. `mode="inspect"` re-checks a `.model.json`.

## Safety

Dry run by default; `write: true` only after the user agrees. Built-in textures are Roblox's own `rbxasset://` files;
custom textures are asset ids the user owns. Never upload assets or save the place.
