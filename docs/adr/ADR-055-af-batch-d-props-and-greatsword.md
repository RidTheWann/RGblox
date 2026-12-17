# ADR-055: AETHERFORGE Batch D props and the Aetherfang greatsword

- Status: accepted
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-17 to continue with Batch D of the
  AETHERFORGE Phase 2 mission.
- Related: ADR-035 (generated PBR mesh assets), ADR-051 (AF-MAT-01 and the emissive mask, AF-PRP-01A),
  `packages/mcp-server/src/core/hifi-assets.ts`, `src/core/hifi-mesh.ts`, `src/core/model3d.ts`,
  `tests/af-props.test.ts`, `tests/hifi-mesh.test.ts`

## Context

Batch D asks for three props from Plate 8 and the hero weapon from Plates 2 and 3, in AF-MAT-01 materials:

| Id | Asset | Brief |
| --- | --- | --- |
| AF-PRP-01E | Weapon Pedestal | 5.0 × 3.6 × 3.0 studs, one MeshPart (2,200 tris), base pivot, Box or Hull, a top socket for AF-WPN-01 |
| AF-PRP-01C | Sapphire Crystal Cradle | 3.5 × 4.8 × 3.5, Cradle_Silver (1,400) + Crystal_Cluster (1,200), Hull, PointLight 8 studs |
| AF-PRP-01B | Floating Astrolabe Relic | 2.6³, three concentric ring MeshParts (800 each), sphere-centre pivot, CanCollide off, client gimbal, subtle cyan glow |
| AF-WPN-01 | Aetherfang Greatsword | 7.2 long, guard 1.9, blade 0.22 thick, grip pivot (+Y up the blade, edge -Z), Blade_Main 4,800 + Hilt_Astrolabe 4,600 + Core_Sapphire 1,400 tris, Box, CanCollide off, Massless, a 2K atlas at ≥ 256 px/stud, core PointLight 6 studs |

The mission's process: block out, add structure and materials, look at Blender renders, check mesh, budget, pivot,
UVs and scale, and review with the model critic. It also says not to add detail just to use up the triangle budget.

RGblox already generates PBR mesh assets: the `HIFI_ASSETS` table, primitives, the atlas unwrap and bake, file QA, the
manifest, `record`, and `model_build` mesh nodes with decorative flags and layout lights. AF-MAT-01 and the vault
chest (ADR-051) use the same path.

## Options

1. Model the four in Blender by hand and import them through `mesh-pipeline`. Sculpting and retopology are not
   reproducible headlessly, and the result could not be regenerated or tested.
2. Add four generated assets to `HIFI_ASSETS`, built from the existing primitives. This is the decision.
3. A weapon system: a Tool with an invisible Handle, welds, Motor6D gimbals and Massless parts. The brief places these
   in game code, and no builder needs them now.

## Decision

Option 2, with two small extensions of the mesh code.

- **Four assets:** `af-weapon-pedestal`, `af-crystal-cradle`, `af-astrolabe-relic` (prop class) and `af-aetherfang`
  (hero class), each with its layout. `MeshPivot` gains two labels, `grip` (a weapon's hand point) and `center` (a
  floating object's middle). A label only describes the pivot; the mesh origin is the pivot, as before.
  - **Pedestal:** three stepped obsidian tiers. They carry:
    - gold bands, cyan conduits round the base and a gold strap spine down the front;
    - a gold panel with a sapphire gem, and a silver cornice under the top block;
    - an obsidian fork whose gold-lined saddle (0.5 studs wide, floor at y 3.0 with a 0.02 liner, open along Z) takes
      the greatsword lying on its edge.
  - **Cradle:** a silver base in two tiers with a gold rim, a cyan energy band, a sapphire bed and four gold talon
    claws. A crystal cluster leans outward round a tall centre crystal, with two strays on the lower tier. The
    cluster's layout node carries a cyan PointLight (range 8).
  - **Relic:** three machined bands on one centre, each its own decorative MeshPart, linked by gold pivot pins (outer
    to middle on X, middle to inner on Y):
    - a chunky equatorial gold scale ring with graduation ticks;
    - an upright patinated bronze (M04) ring with an arrow-tipped pointer needle and a counterweight;
    - a slim inner gold ring at rest 22° off the front, whose four silver prongs hold a sapphire octahedron.

    Gem studs sit at uneven angles. A subtle cyan PointLight (range 6) is on the inner ring.
  - **Greatsword:**
    - **Blade:** a stepped obsidian blade inside a brushed-silver edge slab (a honed edge round its outline), with a
      silver fuller frame and a sapphire vein strip.
    - **Hilt:** a gold ricasso cage around a faceted sapphire core, and a silver crossguard with silver tips and
      riveted gold brackets. An astrolabe of three gold rings circles the guard: an equator, plus two meridians
      turned 30° so that they read as rings from the face. Below it are a leather grip with diagonal wrap bands, gold
      ferrules and an octagonal pommel with side gems.
    - **Core:** a PointLight (range 6).
    - **Parts:** blade, hilt and core, all decorative.
- **`torusMesh` takes an optional `profile`:** a polygon cross-section, flat across each side, for machined bands.
  Unlike a round tube's fixed edge distance, a band reports its real distance to its edges, so M03's engraved frame
  line and the wear rules land on it. The relic's rings use it. Round tubes stay the default; existing assets are
  byte-identical.
- **An asset can set its own texel target (`texel`).** The atlas unwrap, the file QA and the manifest's `texelTarget`
  use it. `model_build`'s `mesh-texel-density` check now reads the manifest's `texelTarget` instead of the class's,
  which is the same value for every other asset. Only `af-aetherfang` sets one.

### Found while reviewing the renders

- **Rotation order.** `rotMat` applies X, then Y, then Z. So one `xf` with a yaw and a tilt tilts about world Z after
  the yaw. That made every crystal lean the same way, every relic stud point +X, and the three sword rings share one
  axis. These builders now compose the yaw and the tilt explicitly (`xfCompose`).
- **M12 on a torus bakes as stitching.** The torus reports a fixed edge distance of 0.05, near M12's 0.06 seam line, so
  every leather wrap torus came out as gold stitch dashes. The wraps are thin cylinders instead. M12 and the torus are
  unchanged.
- **M11 glows only on its channel lines** (y = 0.3 + 0.6k on upright faces), some of them in the alternate violet
  (#8B2EF5): cyan at y 0.3, 1.5 and 2.7, violet at 0.9 and 2.1. Conduits placed between them baked black, so the
  pedestal's sit at y 0.3 and 1.5 and the cradle's band at y 0.3.

### Deviations from the brief, and why

- **Triangle counts are far under the targets:**

  | Asset | Built | Target |
  | --- | --- | --- |
  | Pedestal | 1,276 | 2,200 |
  | Cradle | 1,384 + 330 | 1,400 + 1,200 |
  | Relic rings | 774 / 692 / 582 | 800 each |
  | Sword | 280 + 2,662 + 20 | 4,800 + 4,600 + 1,400 |

  The budgets are ceilings, and the mission says not to add detail to fill them. The blade's look comes from its
  stepped slabs and maps, not from triangles.
- **Sword texel density is 204.8 px/stud on one 2K atlas, not ≥ 256 with a separate 512 px core UV.** At 256 the
  sword does not fit one 2K atlas, and the unwrap scales it back to about 200. The brief reaches 256 by mirroring the
  symmetric blade faces, which the atlas unwrap does not do. One atlas per asset is the manifest's format.
- **The blade measures 0.24 over its inlays.** The fuller frame and the vein strip stand 0.01 proud of the 0.22 slab:
  unioned primitives cannot cut a recess.
- **Material values and patterns are AF-MAT-01's.** The brief's blade metallic of 0.25–0.35 differs from M01's own
  0.55–0.75, which the critics read as dark metal rather than stone. The M07 crystal base stays the dark navy #10254C,
  glowing only in its veins, so the crystals are darker than the silver base. The critics' notes on M01's even cell
  pattern, M07's evenly spread cracks and M04's blotchy patina are about the shared library materials. A blade
  variant or retuned patterns would change AF-MAT-01 (and the vault chest) outside this batch.
- **The sword's crossguard stays 1.9 studs and its blade about 55 % of its length.** The critic suggested a longer
  guard; the brief fixes 1.9, and Plate 3's blade is about 52 % of the sword's length. A longer blade would move the
  pivot out of the grip's upper third.
- **Game code, not generated:**
  - the Tool and its invisible Handle part, welds, `Massless` and unanchoring (the layout is an anchored display
    model);
  - the relic's gimbal rotation, and an optional Motor6D split of the sword's outer ring;
  - mounting the sword in the pedestal.
- **The emissive mask is set by hand in Studio** (`mesh-emissive-manual`, ADR-051).
- **The light brightness values** (0.6 relic, 0.8 sword core, 1.2 cradle) are mine; the brief gives only ranges.

## Evidence

- **QA.** All four grade A at their design map sizes, no issues: pedestal and cradle at 1,024 px, relic at 1,024, sword
  at 2,048. Every mesh rule ran: non-manifold, zero-area, flipped normals, coplanar faces, UV range, UV padding,
  triangle budget, texel density.
- **Tests.**
  - `tests/af-props.test.ts` checks each asset against its brief:
    - sizes, pivots, triangle splits, collision and decorative flags;
    - the pedestal's saddle (its floor height and a slot wider than the blade);
    - the cradle's footprint, and that its crystals lean outward on both axes;
    - the relic's three ring planes on one centre;
    - the sword's length, guard, blade thickness, grip pivot, ring spread and its 2K and 204.8 target;
    - the compiled MeshParts' CanCollide and CanQuery, the lights;
    - no `mesh-texel-density` warning for the sword in `model_build`.
  - `tests/hifi-mesh.test.ts` checks the band profile (closed, wound outward, flat sides) and per-asset texel targets.
  - `tests/hifi-model.test.ts` counts nine generated assets.
- **Renders.** Blender 5.3.1 Cycles renders with the real generated maps, looked at after each round:
  `docs/evidence/2026-12-17-blender-review-af-weapon-pedestal.png`, `-af-crystal-cradle.png`,
  `-af-astrolabe-relic.png` and `-af-aetherfang.png`.
- **Critic review.** External reviewers applying the `model-critic` rubric: general-purpose agents, not the installed
  plugin's `model-critic`. `qa-judge` was not run.
  - Round 1:
    - pedestal REVISE 1.43;
    - cradle REVISE 1.43;
    - relic REJECT 1.0 (round wire hoops reading as a crosshair, even studs, a tiny core);
    - sword REVISE 1.0 (rings as a thin X from the face, a gold-striped grip, a dim round core).
  - Every geometry fix was applied: the relic rebuilt, the sword's rings, wraps, core and atlas, the pedestal's
    conduits, spine and cornice, the cradle's band, claws and asymmetry.
  - Round 2, all REVISE:
    - pedestal 1.43 (the conduits glowed violet, a fourth loud hue);
    - cradle 1.57 (the claws still read as flat plates; the strays were too small);
    - relic 1.14 (no pivot pins, no band hierarchy, a crosshair in the front view);
    - sword 1.14 (a guard as dark as the blade, no edge read, a small core, the stepped tip seen from above).
  - After round 2, applied but not re-reviewed:
    - pedestal: cyan conduits, a silver cornice, a larger gem, a gold saddle liner;
    - cradle: a sapphire bed and larger strays;
    - relic: pivot pins, a chunky outer and slim inner band, an arrow needle and counterweight, the inner ring at
      rest 22° off the front, real band edges (the engraved frame line);
    - sword: a silver edge slab and guard, a core 1.25 times larger, flatter tip steps.

    Whether they now pass is not known.
  - Open: the cradle's claws are still flat in plan (prisms cannot curve), and the sword's top view still shows the
    stepped slabs and the material's cells. Its texel density is uniform at 186 to 203 px/stud on every triangle, so
    these are not UV squash.

## Consequences

- Nine generated mesh assets; the four older AETHERFORGE and ADR-035 assets are unchanged.
- `model_build`'s texel check follows the manifest's `texelTarget`. Manifests written before this ADR carry the class
  target there, so they behave as before.
- **Unverified in Studio** (VERIFY step 25.9):
  - the four assets uploaded and built;
  - the glow with the emissive mask set;
  - the lights;
  - the sword in a character's hand (scale, grip orientation);
  - its fit in the pedestal's saddle;
  - a client gimbal on the relic.
