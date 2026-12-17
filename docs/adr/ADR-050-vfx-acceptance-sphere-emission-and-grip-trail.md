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
  - `Blade` is a band from 1.4 to 3 studs with a white edge, cyan, then a deep-blue tail.
  - A crisp `Edge` trail along the tip outlives the body.
  - `Glow` is a lingering halo from 1.3 studs, so it reads as a crescent band, not a wedge from the grip.
  - `Sparks` inherit the swing and are thrown as streaks, large enough to read on the low tier.
  - Dim `Motes` hang where the blade passed.
  - TrailOn fires a spark spray and a `Glint` light.
- **`dash-trail`.**
  - The streak sits behind the back as a flat ribbon swept along the path, not a camera-facing trail: without the
    swoosh sheet a camera-facing trail drew a pill over the torso. Its head fades in, and it outlives the air ring
    (lifetime 0.4 s, disabled at 0.45 s).
  - The air ring starts more see-through, so the streak leads the silhouette.
  - The rails are a quarter stud wide and taper into blue.
  - The air ring stands across the dash with an echo.
  - Lines and sparks are told apart.
  - The dust is warm, soft and lit, in more, smaller puffs.
- **`charge-up`.**
  - Gather and streaks converge from 3 studs out.
  - A hot white core sits inside a wide halo, and stays steady on the low tier.
  - A softer ring, a streak burst on each pulse, and crackle on the off-beat.
  - A short white `Flare` lands in the core at the end of each beat.
  - Held past 1.5 s, the ring and crackle also fall on the half beats, so a long hold escalates.
- **`burn`.**
  - Overlapping tongues fade in, stretch and lick up from a wider box (3.2 × 3.4 × 1.6) that wraps the hips,
    arms and shoulders. Each is wide at birth and pointed only late, so no tongue hangs below the hips. A newborn
    tongue fades in from orange, so the pale accent sits only inside the mass.
  - A stronger inner glow fuses the tongues on the low tier.
  - Red-dark tips, and a denser dark smoke frame above.
  - Thin bright licks, streaking embers, and a flare of light on every ember pop.
  - An ignition burst and light flash as the status lands.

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
  welded, offset volumes. `burn` keeps 65% of its rate on the low tier (low-tier peak 68) so that its body still
  reads as one fire.
- **Critic rounds.** Independent general-purpose agents applied the `vfx-critic` rubric to game, side, front and
  low-tier frames. They were not the plugin's own critic agent, and nothing was seen in Studio.

  | Preset | Before | R2 | R3 | R4 | R5 | R6 | R7 | R8–R9 | Shipped |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | `dash-trail` | PASS 1.5 | PASS 1.83 | PASS 1.83 | PASS 1.67 | PASS 1.5 | PASS 1.5 | PASS 1.83 | — | R7, 1.83 |
  | `weapon-trail` | REVISE 1.33 | PASS 1.5 | PASS 2.0 | PASS 1.83 | PASS 2.0 | PASS 1.83 | — | — | R6, 1.83 |
  | `charge-up` | — | PASS 1.83 | PASS 2.0 | — | PASS 1.83 | PASS 1.83 | — | — | R6, 1.83 |
  | `burn` | — | REVISE 1.0 | PASS 1.5 | PASS 1.5 | PASS 1.67 | PASS 1.5 | PASS 1.67 | PASS 1.5, REVISE 1.17 | R7, 1.67 |

  From round 5 on, each critic scored both the state with generated sheets recorded and the plain state that ships
  until the sheets are uploaded, taking the lower score. Different critics score the same frames up to a third of a
  point apart. The burn changes of rounds 8 and 9 (a lower rate, a raised and smaller fire, a shorter pale window)
  scored worse, so `burn` was returned to its round-7 values; its renders are byte-identical to round 7's.
  Remaining critic points, left for a later change: `burn`'s tongues read as flat petal cards because the generated
  `flame` sheet tapers to a point at its base, and its char smoke barely separates from a dark sky; `dash-trail`'s
  plain streak reads as a flat pane until the `swoosh` sheet is uploaded; `weapon-trail` has no release accent at
  TrailOff.
  Each round's fixes were applied before the next, except the reverted burn changes of rounds 8 and 9.
- **QA.** Every changed preset grades A. Particle peaks:

  | Preset | Peak | Low tier |
  | --- | --- | --- |
  | `dash-trail` | 41 | 22 |
  | `weapon-trail` | 20 | 10 |
  | `charge-up` | 47 | 24 |
  | `burn` | 105 | 68 |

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
