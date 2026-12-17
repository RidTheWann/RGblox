# ADR-050: VFX visual acceptance, sphere emission and inheritance in the preview, and the trail on the grip

- Status: accepted
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-17 to finish the visual acceptance of
  `dash-trail` and `weapon-trail` with independent critic reviews, audit the high-impact presets, and improve the
  timing and attachment of the weapon trail and hit effects.
- Amends: ADR-049 (preview motion, `dash-trail`, `weapon-trail`), ADR-029 (VFX preview), the `anim_build` graph
  markers
- Related: `packages/mcp-server/src/core/vfx-preview.ts`, `src/core/vfx.ts`, `src/core/anim-build.ts`,
  `tests/motion.test.ts`, `tests/upgrades.test.ts`, `plugins/rgblox/skills/animation/SKILL.md`

## Context

After ADR-049 an independent review, applying the `vfx-critic` rubric to the preview frames, rated `dash-trail` PASS
and `weapon-trail` PASS, both at or close to the 1.5 threshold. The owner asked for both to sit comfortably above it,
for the other high-impact presets to be audited from visual evidence, and for the weapon trail and hit effects to be
attached and timed properly.

The audit rendered 16 presets and variants: `charge-up`, `burn`, `slash-arc`, `power-aura`, four `mutation-aura`
variants, `explosion`, `fireball`, `meteor-strike`, `black-hole`, `sword-storm`, `lightning-tornado`,
`crescent-wave` and `drill-thrust`. Two of them were weak:

- `charge-up` was a small ring around a dot. Its gather and streak layers did not converge.
- `burn` was scattered candle-like teardrops. Its smoke and licks could not be seen.

The others read well and were left unchanged.

Two preview faults showed up during the audit:

- **Sphere emitters.** A sphere-shaped emitter spawned its particles along `EmissionDirection`. Roblox emits from a
  sphere along the surface normal, with `ShapeInOut` choosing out or in. The preview therefore drew every inward
  "gather" as a vertical rain, and every outward burst as a fountain. Ten presets use sphere emitters, and every one
  of them is written for radial emission.
- **Velocity inheritance.** `VelocityInheritance` was not simulated, so sparks meant to fly with a swing hung in
  place.

The `anim_build` graph played `weapon-trail@RightHand`. `weapon-trail` lays its blade along the part's +Y. On an R15
or R6 hand, +Y runs back up the forearm, so in a game the trail would hug the arm instead of following a held blade.
The marker timing itself is sound:

| Style | TrailOn (end of wind-up) | Hit (contact) | TrailOff (end of follow-through) |
| --- | --- | --- | --- |
| smooth | 0.26 s | 0.404 s | 0.524 s |
| snappy | 0.20 s | 0.272 s | 0.352 s |

A graceful `stop()` disables the trails and lets them fade over their lifetime.

## Options

1. Change the presets only, and judge them with the faulty preview.
2. Fix the two preview faults in the existing simulator, rework the weak presets against the corrected frames, and
   point the trail marker at the hand's grip attachment.
3. Add a weapon-detection runtime that attaches trails to an equipped Tool's Handle.

## Decision

Option 2. Option 3 adds runtime logic for a case the marker spec already covers: `partFor` finds any descendant by
name, and `VfxPlayer.play` takes an Attachment.

- **Preview.** A sphere emitter on the root emits along the surface normal; `ShapeInOut` Inward flips it. Box emitters
  still follow `EmissionDirection`. A particle adds `VelocityInheritance` times the root's velocity at its spawn point:
  the swing's angular rate crossed with its position, or the travel speed.
- **Markers.** `sword-slash` maps `TrailOn` to `weapon-trail@RightGripAttachment`. The grip's +Y points the way a
  held blade leaves the fist. Default R15 and R6 hands carry `RightGripAttachment`; if a rig lacks it, `partFor` falls
  back to the HumanoidRootPart, as before. The timing is unchanged.
- **`weapon-trail`.**
  - `Blade` is a band from 0.9 to 3 studs with a white edge, cyan, then a deep-blue tail.
  - A crisp `Edge` trail along the tip outlives the body.
  - `Glow` is a lingering halo.
  - `Sparks` inherit the swing and are thrown as streaks.
  - Dim `Motes` hang where the blade passed.
  - TrailOn fires a spark spray and a `Glint` light.
- **`dash-trail`.**
  - The streak sits behind the back.
  - The rails taper into blue.
  - The air ring stands across the dash with an echo.
  - Lines and sparks are told apart.
  - The dust is warm, soft and lit.
- **`charge-up`.**
  - Gather and streaks converge from 3 studs out.
  - A hot white core sits inside a wide halo, and stays steady on the low tier.
  - A softer ring, a streak burst on each pulse, and crackle on the off-beat.
- **`burn`.**
  - Overlapping tongues fade in, stretch and lick up from a wider, lower box that wraps the hips and arms.
  - Red-dark tips, and a dark smoke frame above.
  - Thin bright licks, streaking embers, and a flare of light on every ember pop.

Names, families, the API and grade A are kept for every changed preset.

## Evidence

- **Preview tests:**
  - A sphere emitter renders byte-identical frames whether its direction is Top or Bottom, while a box emitter does
    not.
  - Inheritance changes nothing on a still root and throws particles on a swinging one.
- **Preset tests:**
  - `weapon-trail`: the colour steps, a halo wider than the blade and lingering longer, and inherited sparks.
  - `charge-up`: the core overlaps itself on the low tier.
  - `burn`: the smoke sits above the flames and carries a little emission.
  - The graph maps `TrailOn` to the grip.
- **Volume parts.** The volume-part count rises from 14 to 17, because burn's Flames, Smoke and Licks emit from
  welded, offset volumes. `burn` keeps 65% of its rate on the low tier (low-tier peak 56) so that its body still
  reads as one fire.
- **Critic rounds.** Independent general-purpose agents applied the `vfx-critic` rubric to game, side, front and
  low-tier frames. They were not the plugin's own critic agent, and nothing was seen in Studio.

  | Preset | Before | Round 2 | Round 3 | Round 4 |
  | --- | --- | --- | --- | --- |
  | `dash-trail` | PASS 1.5 | PASS 1.83 | PASS 1.83 | see below |
  | `weapon-trail` | REVISE 1.33 | PASS 1.5 | PASS 2.0 | see below |
  | `charge-up` | not reviewed | PASS 1.83 | PASS 2.0 | not re-reviewed |
  | `burn` | not reviewed | REVISE 1.0 | PASS 1.5 | see below |

  Each round's fixes were applied before the next.
- **QA.** Every changed preset grades A. Particle peaks:

  | Preset | Peak | Low tier |
  | --- | --- | --- |
  | `dash-trail` | 37 | 20 |
  | `weapon-trail` | 18 | 9 |
  | `charge-up` | 42 | 21 |
  | `burn` | 87 | 56 |

## Consequences

- Previews of the ten sphere-emitter presets change: gathers now converge, bursts spread, and the new frames match
  Roblox's sphere behaviour. Previews of presets that use `VelocityInheritance` change when the root moves.
- Hit effects are unchanged. `Hit` fires at the contact pose, which is right. For a sword slash it plays
  `hit-spark@RightHand`, so the spark lands at the fist, not at the blade's contact point about 3 studs further out.
  A marker spec has no offset, so moving it needs either a new attachment on the weapon or an offset field in the
  marker spec. That is left for a later change; for now, games can play their own hit effect at the target.
- Graphs built from now on place the sword trail on the grip. Graphs already written keep the spec they were written
  with, until the graph is built again.
- Unverified in Studio: the grip attachment's orientation with real tools and animations, each preset's look with
  Bloom and real flipbooks, and `charge-up`'s size on a hand. These are VERIFY steps 14.20 and 14.21.
