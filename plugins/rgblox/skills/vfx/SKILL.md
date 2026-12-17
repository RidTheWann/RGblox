---
name: vfx
description: Use whenever the user wants visual effects in a Roblox game - particles, hit sparks or impact effects (with an optional camera shake), ability VFX, auras, trails, beams, explosions, weather or reward bursts - including recolouring or retheming an existing effect, such as a blue fireball for the ice team. Builds Niagara-style VFX with `vfx_build`, from emitters (particles, beams, trails, shells), lights, a timeline and quality tiers to 87 presets (combat, magic, sci-fi, environment, rewards, movement) from master to basic craft with ink variants, generated texture sheets and spinning meshes, projectiles, palette, scale and intensity overrides, bundles, a VfxPlayer runtime and a 21-rule VFX QA. Not for animation clips (`rgblox:animation`), sounds (`rgblox:sfx`), Lighting or post-processing (`rgblox:world-lighting`), or GUI tweens (`rgblox:ui`).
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
2. `vfx_build mode="presets"`: presets with families, aura variants, textures, emitter types, timeline events, QA rules,
   listed hardest to make by hand first with a `craft` level (`master` to `basic`) and a `craft_ladder`. Match the
   level to the moment: a big ultimate earns a `master` preset; a frequent small effect wants a `basic` or
   `intermediate` one.
3. Dry run: `preset` (+ `variant`: aura variants for `mutation-aura`, `ink` for mesh presets and `cross-slash`, `ground-eruption`, `star-burst`, `power-aura`), `palette`, `scale` (0.05-20), `intensity` (0.1-4); or a custom
   `system` (`references/custom-systems.md`); or `bundle: ["hit-spark", "mutation-aura:mythic"]` for one Folder.
4. Look at it: `vfx_build mode="preview"` with the same arguments returns PNG frames across the effect (one-shots)
   or its steady loop, seen from behind the player (`view`: `game`, `front`, `side`, `top`; `ground: 0` for effects
   played on the floor; `quality: "low"` for phones; `times` to pick frames; `figure: false` hides the scale
   character; `file` and `name` for a written template). A system with a Trail is shown moving (a blade trail swings,
   a centred trail travels forward; `motion` in the result), since a still part lays no trail. Judge timing,
   layering, silhouette and colour, revise, look again. It approximates Roblox's renderer
   (notes list what it leaves out), so it does not replace the Play check below.
5. Fix QA to grade `A`. Report the dry run by name: the `vfx_build` call you ran (its preset, variant or bundle), each
   system's QA grade, emitters, lights and peak particles (`peakByQuality.low` for phones), and that `write: true`
   with the same arguments writes it. Grade `A` is a technical check, not proof the effect looks right: say the
   visual acceptance below is still to be checked in Play.
   Then `write: true` once the user wants the files. Output `src/shared/VFX/<Name>.model.json` (or a `--!strict` Luau
   builder in script-sync projects) plus `src/shared/RGblox/VfxPlayer.luau`.
6. Play it from code (`references/vfxplayer-runtime.md`): `VfxPlayer.play("hit-spark", part, { scale = 1 })`. Play
   cosmetic VFX on clients; the server fires a RemoteEvent with a position, not the effect itself. A loop returns a
   handle: keep it and call `handle.stop()` when its owner goes. For phones, call `VfxPlayer.autoQuality()` once on the
   client: it picks the low, medium or high tier from the player's graphics level, and the low tier scales bursts and
   rates by `scalability.low` (0.5 unless set) and skips timeline events marked `minQuality`; `setBudget(n)` caps how
   many systems play at once.
7. Marker-driven VFX: `anim_build mode="graph"` maps animation markers to presets (`Hit` -> `hit-spark@RightHand`;
   sword clips use `blade-hit@RightGripAttachment`, whose layers sit 2.8 studs up the blade).
8. `/rgblox:push` (dry run first), then playtest. RGblox beams and glow render in Studio and are used in a live game
   (owner report R2); culling, shake and quality tiers are not yet checked there (`docs/VERIFY-ON-DESKTOP.md` step 14).

## Picking presets

| Need | Preset |
| --- | --- |
| Melee contact, damage numbers moment | `hit-spark`, `blade-hit` (on a sword's contact: play it on `RightGripAttachment`), `slap-impact`, `slash-arc`, `cross-slash` (an X of two textured blades, a beat apart; record `swoosh` for the blade texture), `impact-shockwave` (ground slam), `ground-eruption` (spikes, dark ink strokes and crescent arcs bursting from the ground; blue by default), `star-burst` (a cross flare of four rays, star glints, a dome arc), `streak-slash` (a claw of concentric stroke arcs), `drill-thrust` (a spinning drill spear with a vortex at its tip), `lightning-dash` (a bolt dash through a line of shock rings), `wind-slash` (a pale crescent with leaves and speed lines) |
| Sword slash library (AF-SLS) | Twenty slashes, each played once at the character root at its release (forward is -Z): kinetic `razor-crescent`, `heavy-cleave`, `twin-cross`, `vertical-splitter`, `rising-uppercut`, `spiral-slash`; energy `multi-crescent`, `prism-slash`, `helix-thrust`, `piercing-wave` (a projectile loop: fly it with `VfxPlayer.projectile`), `tri-ribbon`, `rift-slash`; elemental `flame-slash`, `frost-slash`, `thunder-slash`, `gale-shear`, `void-slash`, `holy-slash`, `venom-lash`, `cosmic-slash`. Their stage beats are timed inside each preset from t = 0 |
| Status effects | `stun-stars` (on the Head), `burn`, `electric-shock`, `poison-cloud` |
| Guns, grenades, abilities | `muzzle-flash`, `explosion`, `fireball` and `crescent-wave` (a flying crescent blade; fly them with `VfxPlayer.projectile`), `swirl` (wind rings spiralling up), `lightning-tornado` (a twisting funnel with bolts), `ground-vortex` (a spiral turning on the floor), `charge-up` (Charge to Release), `lightning-strike` (sky to ground), `ice-shatter`; ultimates: `ultimate-impact` (charge, detonation at 0.35 s, shock dome and rings at 0.42 s, cracks that cool; play it at a ground CFrame), `sword-storm` (four cuts then a spinning claw), `meteor-strike` (falls 40 studs, lands at 0.5 s), `earth-spikes` (rows of rock spikes toward -Z), `fire-breath` (looping cone on the Head) |
| Buffs, zones, status | `magic-aura`, `heal-pulse`, `shield-bubble`, `poison-cloud`, `portal`, `black-hole` (looping dark core and turning accretion ring), `revive` (light pillar and feathers) |
| Power-up, transformation | `power-aura`: an anime power-up aura on a character (sharp spike sheath fanning out, foot fan, lightning over the body, debris, ground ring); gold with blue lightning by default, `palette` `{"primary":"#5fe3ff","secondary":"#1f6bff","accent":"#ffffff"}` for a blue one (`accent` colours the lightning). Its spikes and arcs need the `spike` and `bolt` sheets recorded (below). `aether-transform`: a looping transformation that frames the character (rune seal, sheath behind the body, plumes on the shoulder tops beside the head, two orbiting astrolabe rings, lightning, levitating shards), staged over 2.1 s, then a calm combat-idle loop; pair it with the held-sheath snippet in `references/vfxplayer-runtime.md` |
| Sci-fi | `energy-beam` (from the target to `options.to`, follows it), `teleport`, `shield-break` (play where a `shield-bubble` was) |
| Ambience | `campfire`, `fireflies`, `water-splash`; weather volumes `rain`, `snow`, `storm` (60x60 studs, `storm` 70x70: move them with the camera or scale them); they follow `Workspace.GlobalWind`; small loops: `bubbles`, `dust-motes`, `ember-float`, `falling-leaves`; `slime-splat` for goo, paint or mud |
| Spawning, items | `poof` (pets, NPCs, items appearing), `loot-beam` (drops; recolour per rarity), `fireworks`, `pickup-sparkle` (collecting items), `sparkle` (looping, "this is special") |
| Rewards, rarity | `cash-burst`, `level-up`, `confetti`, `mutation-aura` + variant (`common`..`mythic`, `gold`, `diamond`, `rainbow`, `glitch`, `neon`, `shadow`, `lava`, `galaxy`, `sparkle`, `cloud`, `blaze`): a power-up flame sheath with its own signature per variant; give small pets a smaller `scale` |
| Movement | `dash-trail`, `aether-dash` (a premium dash: shoulder rails, a wake behind the torso, shards, gold sparks and a brake skid; its two afterimages are the snippet in `references/vfxplayer-runtime.md`), `footstep-dust`, `weapon-trail` (looping; stop it with the handle), `smoke-trail` (looping, on rockets and exhausts) |

Looping presets (auras, portal, shield, poison cloud, fireball, crescent wave, tornado, ground vortex, black hole, fire
breath, smoke trail, the small ambient loops, campfire, weather, energy beam, weapon trail) run until
`handle.stop()`. One-shots clean up by themselves.

## Projectiles

`VfxPlayer.projectile("fireball", hand, target, { speed = 70, arc = 4, impact = "explosion", onArrive = fn })` flies a
looping system from a part or point to a point, or homes on a part, faces its travel, then stops it and plays the
impact. Stopping the returned handle cancels the impact. Damage stays on the server; this is the client's picture.

## Generated textures

Built-in particle textures are a short list. `vfx_build mode="textures"` renders twelve more (ADR-016, ADR-030, ADR-031): `star`,
`dot`, `droplet`, `ring`, `shard`, `leaf`, `bolt` (lightning arcs), `ink` (dark brush strokes, kept upright; give
them a dark colour and no light emission) (random variants), `spike` (barbed flame spikes,
random variants kept upright), `smoke-puff` (plays once over a particle's life), `flame` (loops, kept upright) and
`swoosh` (a slash blade for a Beam or Trail: `generated: "swoosh"` on a beam stretches it along the ribbon, tail at
`from`, head at `to`; plain until recorded). Each is one flipbook sheet, because a ParticleEmitter cannot use part of an image.

1. `vfx_build mode="textures" write=true` writes `assets/vfx/textures/<name>.png` and `vfx-textures.json`.
2. The owner uploads each PNG (Asset Manager > Import) and gives you its image id (not a decal id).
3. `vfx_build mode="textures" texture="flame" asset="rbxassetid://<id>" write=true` records it; the id is kept only
   while the pixels match.
4. Rebuild the effects: emitters that name a sheet (`generated: "flame"`; 133 preset emitters name one) use it with its
   flipbook settings; unrecorded sheets fall back to the built-in texture.

## Generated meshes and ink variants

Swirls, funnels, crescents, drills, shock rings and claw strokes are meshes (ADR-032). `vfx_build mode="textures"
write=true` also writes `assets/vfx/textures/<name>.obj` (`swirl`, `tornado`, `crescent`, `vortex`, `shock-ring`, `dome`, `orbit-ring`,
`drill`, `strokes`) and `vfx-meshes.json`. The owner imports each OBJ and gives you its mesh id; record it with
`vfx_build mode="textures" mesh="swirl" asset="rbxassetid://<id>" write=true`, then rebuild. Until a mesh is recorded
its emitter is left out of the build (`pending_meshes` names it) while the preview still draws it; record `swoosh` too
for the band texture. In a custom system, `type: "mesh"` with `mesh`, `meshSize` (studs) and `angles` places one; a
timeline `spin` event (`amount` degrees per second) turns it and a `tween` of `Scale` grows it. Every mesh preset, and
`cross-slash`, `ground-eruption`, `star-burst` and `power-aura`, has an `ink` variant: a dark, unlit brush look with a
red accent, for bright scenes.

## Design rules

- Layer like a film effect: a short bright core (flash, 0.05-0.15 s), secondary sparks or debris, a slow tail
  (smoke, embers), one light flash, optional shake. Readability beats particle count.
- Stage layers in time: flash, ring and sparks on the hit (`t` 0); dust and smoke 0.04-0.1 s later, fading in from
  transparent with a negative `zOffset` so they sit behind the fire. An echo is a second `burst` of the same emitter.
- Dissolve, never pop: tween a beam's `Width0` and `Width1` to 0 before its `disable` event (tween only to 0:
  timeline targets are not scaled). Thin a slash's tail before its leading edge so it reads as a swing.
- Additive glow: `lightEmission` near 1, `lightInfluence` 0. Smoke: `lightEmission` 0, `lightInfluence` near 1.
- Size curves grow then fade; transparency curves start near 0 and end at 1. Never pop out at full opacity.
- Use `palette` instead of editing colors per emitter, so one preset serves every team, element or rarity.
- An upgrade covers everything it names: "upgrade all mutation VFX" means every `mutation-aura` variant the game uses,
  each reworked with the craft in these rules (layers, timing, motion, colour hierarchy, its own signature) through
  `system` overrides, not a recolour. Report each one with its QA grade, peak and preview, and say its look still
  needs a Play check.
- Budget: under about 400 live particles per system on phones, at most 2 lights, no shadows, 10 emitters at most.
- Streaks: with `orientation: "VelocityParallel"` use a negative `squash`; a positive one squeezes the particle along
  its travel. Wind: `windAffectsDrag` needs a `drag` above 0, and drag slows falling particles, so add downward
  `acceleration`. Area emitters need a shape on the root (or an offset volume part); under an Attachment a particle
  spawns from one point.

## VFX QA (21 rules)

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
| `squash-orientation` | warning | `VelocityParallel` with positive `squash`: make it negative |
| `wind-without-drag` | warning | `windAffectsDrag` needs `drag` above 0 |
| `vfx-thin-layering` | warning | Fewer than 3 layers: add a core, a secondary and a residue (sparks, smoke, ground mark) |
| `vfx-single-beat` | warning | A one-shot with every event at one time: stage anticipation, hit and decay on the timeline |
| `vfx-pop-out` | warning | Particles end big and opaque: shrink or fade them over the last part of life |
| `vfx-static-particle` | warning | Size, transparency and colour all constant: animate at least one |
| `vfx-no-variation` | warning | Most emitters with fixed lifetime and speed and no rotation range: give them ranges |
| `vfx-flat-colour` | warning | Every layer the same brightness: a hot core, a mid and a darker edge |

Score: 100 minus 20 per error and 11 per warning, so grade `A` means no issue at all (ADR-039); ship grade `A`. The
last six are look rules: they catch effects that are valid but read as one flat blob. A grade is not a look: show the
`mode="preview"` frames, and for a second opinion ask the `rgblox:vfx-critic` agent, which looks at the pictures, then the `rgblox:qa-judge`. `mode="inspect"` re-checks a `.model.json`.
The peak follows the timeline: bursts at different times add while their particles live, `every` repeats in loops,
and rate emitters count only while enabled. `peakByQuality` gives it per tier.

## Visual acceptance (Play mode, separate from QA)

Burst emitters show nothing in Edit mode; check through `VfxPlayer` in Play. Unchecked items stay unverified.

- The hit lands on the first frame (flash at full size), then layers follow in order and fade; nothing pops off.
- Direction reads: slashes thin along the swing, sparks and streaks fly with the action, not up by default.
- Readable from the side, above and behind, at about 10 and 60 studs, on a dark and a bright background.
- It does not hide the character or the target for longer than the hit; lights flash briefly, never white out.
- On `setQuality("low")` it still reads; a loop stops cleanly with `handle.stop()` and `activeCount()` returns to 0.

## Safety

Dry run by default; `write: true` only after the user agrees. Built-in textures are Roblox's own `rbxasset://` files;
custom textures are asset ids the user owns. Never upload assets or save the place.
