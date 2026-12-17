# ADR-052: AF-VFX-01 sword sweep, the blade-contact hit and the AF-VFX-02 ultimate impact

- Status: accepted
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) AETHERFORGE Phase 2 mission, Batch B ("AF-VFX-01-V3
  continuity" and "AF-VFX-02 explosion"), and their go-ahead of 2026-12-17 to continue with Batch B.
- Amends: ADR-050 (the sword-slash `Hit` marker), ADR-032 (generated meshes)
- Related: `packages/mcp-server/src/core/anim-generators.ts`, `src/core/anim-build.ts`, `src/core/vfx.ts`,
  `src/core/vfx-meshes.ts`, `tests/af-vfx.test.ts`, `plugins/rgblox/skills/vfx/references/vfxplayer-runtime.md`

## Context

The AETHERFORGE handoff asks for two effects:

- **AF-VFX-01, a continuous sword sweep.** The swing has one readable arc: a coil, a release at about 0.14 s, a
  contact at about 0.24 s and a follow-through. The trail is cyan with a violet wake, and the contact flashes where the
  blade meets the target.
- **AF-VFX-02, an ultimate impact** in eight layers:
  - L1 an implosion charge;
  - L2 a detonation core;
  - L3 a shock dome;
  - L4 ground rings;
  - L5 debris;
  - L6 ground cracks that hold and cool;
  - L7 placement on the ground's surface;
  - L8 smoke and embers.

  It names marker beats at 0, 0.35, 0.42 and 0.8 s. It wants a white core, a cyan and sapphire body, violet accents
  and restrained gold.

What RGblox had:

- **`sword-slash`**: an overhead-diagonal clip.
- **Its `Hit` marker**: `hit-spark@RightHand`. ADR-050 measured that this puts the spark at the fist, about 3 studs
  behind where the blade makes contact.
- **`weapon-trail`**: reviewed in ADR-050, on `RightGripAttachment`, with the blade along the grip's +Y.
- **`explosion`**: a basic fireball, with no charge, dome or lasting crater.
- **The QA rule `excessive-emitters`**: a warning (grade B) above ten ParticleEmitters, Beams and Trails in one system.
  Mesh parts do not count.
- **The mission's limits**: "do not invent parameters for vfx_build or model_build" and "do not invent unsupported
  marker-offset parameters".

## Options

1. **The hit offset.**
   - (a) Add a marker-offset parameter.
   - (b) Add a weapon-detection runtime.
   - (c) Add a preset whose emitters already sit up the blade, and play it on the grip.
2. **The sweep.**
   - (a) Retime `sword-slash`. This changes a clip that games already use.
   - (b) Add a new generator.
3. **The ultimate.**
   - (a) Reuse `explosion` with a palette.
   - (b) Add a preset built from the existing emitters, timeline, meshes and scalability.
4. **L7 placement.**
   - (a) Raycast inside VfxPlayer.
   - (b) Leave the raycast to game code. `VfxPlayer.play` already accepts a CFrame.

## Decision

1(c), 2(b), 3(b) and 4(b). No new parameter, tool, runtime or file format.

- **`sword-sweep` generator.**
  - A horizontal chest-height sweep from a coil.
  - Beats at 0, 0.14, 0.2, 0.24, 0.3, 0.55 and 0.95 s in `smooth`, scaled by style.
  - Markers: `TrailOn` 0.14, `Hit` 0.24, `TrailOff` 0.3.
  - The wrist (`hand.R` x about -72 to -84) keeps the grip's +Y, and with it the blade, level through the sweep.
    Forward kinematics gives blade yaws of 78, 45, -61, -125 (contact), -145, -101 and -14 degrees, with pitch near 0
    during the sweep.
  - Grade A in all three styles.
- **`blade-hit` preset.**
  - The contact on the blade: every layer is offset 2.1 to 2.8 studs along the grip's +Y. That is the same convention
    as `weapon-trail`, so playing it on `RightGripAttachment` lands it where the blade meets the target.
  - The layers are:
    - a cyan-tinted white flash;
    - a four-point star;
    - a thin fast cyan ring;
    - cyan shards;
    - gold needle sparks;
    - a delayed fracture of shards;
    - violet wisps;
    - two late pops of gold motes.
  - Sound `hit-heavy`, a light pop, and a shake from the medium tier up.
- **The `Hit` marker.** `anim_build` graphs map `Hit` to `blade-hit@RightGripAttachment` for `sword-slash` and
  `sword-sweep`. A punch, slap or kick still wins `Hit` with `hit-spark` at the hand.
- **`weapon-trail` `aether` variant.**
  - The template is `WeaponTrailAether`.
  - The palette is white-cyan to deep sapphire.
  - The glow fades into violet, and the sparks are gold.
  - A violet `Wake` trail lingers behind the blade.
  - The reviewed base trail is unchanged.
  - `sword-sweep` plays this variant (`TrailOn` / `stop:weapon-trail-aether`).
- **`ultimate-impact` preset.** It runs 3.9 s, grades A, peaks at about 92 particles (about 48 on the low tier), and
  has a cull distance of 800.

  | Layer | Contents |
  | --- | --- |
  | L1 implosion column | A violet-to-cyan beam that narrows from 6 to 0.4 studs over 0.35 s, its base faded so it never covers the character; energy streaks drawn inward. |
  | L2 core | At 0.35 s the column flares into a vertical lance. A white flash grows through cyan and sapphire into violet. A light (range 36, no shadows), a shake and the explosion sound. |
  | L3 dome | A generated hemisphere mesh (`dome`, 480 triangles, origin at its base) that scales to 13 studs. |
  | L4 rings | A flat ground ring to 34 studs that cools to sapphire, an echo at 0.52 s, and a mesh shock ring tilted 18 degrees in violet. |
  | L5 debris | Dark basalt chunks and cyan crystal shards in a cone, plus gold needle sparks. |
  | L6 cracks | Seven generated bolts flat on the ground at random rotations. They hold 3.5 s and cool through sapphire and indigo to obsidian. |
  | L8 dissipation | Dark ground-rolling smoke and rising gold embers at 0.8 and 1.1 s. |

  On the low tier, bursts scale by 0.5. Single bursts (the core and the primary ring) never drop below one.

- **L7.** The VfxPlayer reference gains a type-checked snippet. It raycasts down and plays the effect at a CFrame whose
  up vector is the surface normal.

### Deviations from the handoff, and why

- **Fewer named layers.** The handoff lists more sub-layers than ten particle, beam and trail emitters allow before
  `excessive-emitters` drops the grade to B. Four were merged:
  - the lance became the column beam's flare;
  - the dome glow became the core's growing size curve;
  - the ring echo became a second burst of the same ring;
  - the scorch became the cracks' cooling gradient.
- **No spiral in the charge.** The charge is a converging column and inward streaks. A spiral needs a vortex mesh, and
  it read as a swirl rather than a charge.
- **The raycast stays in game code (L7).** Game code owns its collision groups and ignore lists.
- **No directional bias in `blade-hit`.** The burst is radial, because the grip's swing axis is not known to the
  preset. Both critics accepted this.

## Evidence

- **Tests.**
  - `tests/af-vfx.test.ts` (9 tests):
    - the sweep's timing and markers;
    - grade A in every style;
    - a forward-kinematics check that the blade stays level and turns one way;
    - the graph markers for sweep, slash (R6) and punch;
    - `blade-hit` on the blade, grade A;
    - the aether variant's name and its extra wake, with the base trail unchanged;
    - `ultimate-impact` grade A within ten emitters and 400 particles;
    - its beats at 0.35, 0.42 and 0.8 s;
    - its low tier;
    - the dome mesh's 480 triangles and grounded bounds.
  - Count updates in `tests/motion.test.ts`, `tests/upgrades.test.ts` and `tests/bundle.test.ts`.
- **External critic reviews.** Two rounds by general-purpose agents applying the `vfx-critic` rubric
  (`plugins/rgblox/agents/vfx-critic.md`) to offline preview frames. These were external critics using the same
  rubric, not the installed plugin's `vfx-critic` agent, and `qa-judge` was not run.

  | Preset | Round 1 | Round 2 |
  | --- | --- | --- |
  | `ultimate-impact` | REVISE (average 1.5, single-palette slop tell) | PASS, borderline at average 1.50 |
  | `blade-hit` | PASS 1.67 | PASS 1.67 |
  | `weapon-trail:aether` | PASS 1.67 | PASS 1.83 |

  After round 2 these were applied but not re-reviewed:
  - the column's base fades out;
  - the blade-hit ring lives 0.18 s, not 0.11 s;
  - the ultimate's ground ring and cracks cool toward sapphire sooner.
- **Open critic notes:**
  - the cracks read as a closed outline from above;
  - sparks marked gold render near-white on the generated sheets;
  - the aether motes look like bubbles;
  - the dome looks lopsided in side views.

## Consequences

- 65 VFX presets, 38 animation generators and 8 generated meshes.
- Existing presets, clips and graphs compile as before, except that a graph's `Hit` with `sword-slash` and no fist
  attack now plays `blade-hit` on the grip instead of `hit-spark` on the hand.
- `dome` needs an uploaded mesh id, like the other generated meshes. Until then `ultimate-impact` builds without it,
  and the preview draws it.
- **Unverified in Studio** (VERIFY steps 14.22 to 14.24):
  - the grip orientation with real tools;
  - where `blade-hit` lands on contact;
  - the dome's pivot. Roblox may re-centre an uploaded mesh on its bounds, so the dome could sit half underground.
  - how bloom treats the gold;
  - the raycast placement on a slope.
