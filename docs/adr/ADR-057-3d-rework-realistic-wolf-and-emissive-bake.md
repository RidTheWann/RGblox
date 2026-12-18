# ADR-057: 3D rework: a realistic wolf from anatomy, a sturdier surface-nets mesher and the emissive bake

- Status: accepted
- Date: 2026-12-18

## Context

After 0.8.0 the owner asked for the 3D modelling to be redone ("kamu ulang semuanya gapapa untuk 3D modelingnya").
A critic round on Blender renders of all nine generated mesh assets found these problems:

- `treasure-chest`: floating strap plates, rings turned the wrong way, plain lid end caps, flat wood.
- `dungeon-kit`: bare corners, stairs over the pillars, seams at cut bricks, a thin lintel and pillars.
- `wolf`: pipe legs with club paws, an owl-like front, a fox's muzzle, the tail merged into the rump, flat grey fur.
- `af-crystal-cradle`: straight claws.
- `af-aetherfang`: a stepped blade.

The critics were general-purpose agents applying `plugins/rgblox/agents/model-critic.md`, not the plugin's installed
agent.

For the wolf, the owner first sent a low-poly faceted wolf as a reference, and a faceted version was built and
pushed (commit f68b57b). The owner then sent an anatomy breakdown of a realistic grey wolf: skeleton, musculature,
wireframe, and fur and texture, from four views. Asked which direction to take, the owner chose "realistic"
("Ganti ke realistis").

Meshing the wolf exposed a weakness in `sdfMesh` (surface nets). Where two sheets of surface pass through one grid
cell, it left two kinds of defect, which QA rightly rejects:

- edges shared by four triangles (pinches);
- small folds wound against the normals.

Such places are a thin crease, or a lock of fur against the body. Adjusting the sculpt only moved the defect
somewhere else.

Separately, mesh files brought in through the `mesh-pipeline` skill lost any emission their materials had. The bake
wrote no emissive mask, although AF-MAT-01 assets carry one (ADR-051).

## Options

For the wolf:

1. **Keep the low-poly faceted wolf.** This was rejected by the owner's choice.
2. **Tune the old stylised sculpt.** It still read as a plush toy, with the wrong anatomy.
3. **Re-sculpt from anatomy** with the existing signed-distance tools, a fur coat that breaks the silhouette, and an
   agouti fur material.

For the mesher:

1. Make every sculpt avoid thin creases. This is fragile: tried, and the defect moved.
2. A new mesher, such as dual contouring. That is a new subsystem.
3. **Two local repairs in `sdfMesh`.**

## Decision

**The wolf**, option 3. The parts are still `body` + `head` MeshParts, with the pivot at the feet and about the same
size. The sculpt:

- **Landmarks:** skeleton landmarks place the muscle masses:
  - withers, shoulder blade to the point of shoulder, upper arm back to the elbow at brisket level, a straight
    forearm, a sloped pastern;
  - hip, femur to the stifle, gaskin to the hock with its point, a near-upright metatarsus.
- **Torso:** a deep narrow ribcage, withers, a tucked loin, a sloping croup, and a thick neck under a ruff mass.
- **Head:** grown 1.05x about its centre and set forward on the neck: a broad skull with a stop, a long, deep, boxy
  muzzle, cheekbones, a lower jaw, a cheek ruff, and tall ears. The face's colour masks are drawn on the head grown
  1.15x, so the head's fur (`headfur`) samples them there.
- **Tail:** set behind the croup, hanging to the hocks.
- **Refit to the owner's wolf kit:** the owner later sent a procedural Blender wolf kit (skeleton, muscle, wireframe
  and particle-hair layers). Its code is Blender-only and its hair does not carry to a MeshPart, so it was used as
  reference data only; no code was copied. Scaled to the same height at the withers, its landmarks matched the
  sculpt's shoulder, brisket, carpus and hock. Where they did not, the sculpt moved toward it: the head from about
  0.58 to 0.53 of the height at the withers (the kit has 0.42), the hip and croup back over the hock, the torso about
  10% wider, and the kit's cooler palette and coat pattern (pale ruff, pale feet, a muzzle darkening to the nose,
  claws, the tail's pale underside). The kit's walking pose and open jaw were not taken: the owner kept the static
  pose with the mouth closed.
- **Fur coat:** `furCoat` pushes the surface out by locks of noise stretched along the fur flow. The flow runs over
  the body toward the tail, and down the legs and the hanging tail. The coat is deep at the ruff, tail, belly fringe
  and breeches, and short on the legs.
- **Material:**
  - banded guard hairs with dark tips, clumped into locks;
  - silver-grey agouti flanks, a charcoal saddle and a paler ruff on the sides of the neck;
  - tawny legs and ears, with a dark line down the front of the forelegs, paling to cream at the feet, and dark claws;
  - cream underparts, throat, cheeks and muzzle sides;
  - a dark brow, muzzle bridge, lips and eye liner, and pale spots over the eyes;
  - a dark tail root, a tail darkening down its length over a pale underside, and a black tail tip;
  - amber eyes and a black nose.

**The mesher**, option 3. `sdfMesh` gains two repairs, run after the triangles are built:

- **Pinch collapse:** every edge used by more than two triangles is collapsed to its midpoint, and the triangles
  that become degenerate are dropped. Up to six passes.
- **Fold relaxation:** the corners of a triangle wound against the distance gradient are moved to their neighbours'
  mean. Up to eight passes.

The wolf is the only generated asset that uses `sdfMesh`.

**Other changes in this rework:**

- The sword's blade uses the new `bevelSlab`: flat faces and a bevel down to a thin edge.
- The cradle's claws are curved talons, made with the new `tubeMesh`.
- The `mesh-pipeline` Blender script bakes the source's emission into `emissive.png`:
  - only when some material emits;
  - R = the brightest channel;
  - an all-black mask is dropped.

  The report records it as `maps.emissive`, and `importHifiReport` grades and keeps it. `EmissiveMaskContent` stays a
  manual Studio step (ADR-051).
- Chest and dungeon fixes as the critics asked:
  - straps down the walls and under the floor;
  - rings flat against the end walls;
  - planked lid end caps with an arch band;
  - corner plinths, caps and quoins;
  - cut bricks flush to the module edges;
  - a doorway keystone;
  - thicker pillars.

  Every grid cell inside the demo room touches a pillar's base, so the stairs now start at the south arch and climb
  away from the room, on the 4-stud grid.

The faceted wolf's helpers, `flatShade` and the `[across, along]` radii for `tubeMesh`, were removed with it: nothing
else needed them.

## Evidence

- All nine assets grade A in `renderHifiAsset`.
- Wolf: body 12,400 and head 5,388 triangles after the refit (creature budget 20,000 a part).
- The mesher:
  - Without the two repairs, two spheres 0.03 or 0.05 apart at cell 0.1 mesh with triangles wound against their
    normals. With them, they are clean.
  - Without fold relaxation, the wolf drops to grade B (folded triangles at the tail root).
  - Without pinch collapse, the wolf has non-manifold edges.
- Blender renders (`scripts/blender-review.mjs`) of the chest, dungeon kit, wolf, cradle and sword were looked at
  after the changes. The wolf was compared with the owner's anatomy reference.
- Tests:
  - `tests/hifi-mesh.test.ts`: `bevelSlab`, `tubeMesh`, the two-sphere pinch case, and the wolf's budget.
  - `tests/af-props.test.ts`: the claws' curl and the blade's thin edge.
  - `tests/mesh-pipeline.test.ts`: the emissive bake through real Blender, and no mask when nothing emits.
  - `tests/hifi-model.test.ts`: the dungeon room's grid and the wolf's grade.

## Consequences

- The wolf's files changed. Anyone who uploaded the old wolf must upload the new files, because changed files drop
  their recorded ids.
- The fur is a sculpted coat and baked maps, not hair strands or cards. Up close it reads as a sculpted, painted
  wolf, not a groomed fur render like the reference's last panel.
- How the wolf, the fur maps and the face read in Roblox Studio is unverified (VERIFY-ON-DESKTOP step 4). A Blender
  render does not prove the Studio look.
- The mesher's repairs move a few vertices where surface nets failed. A sculpt that relied on those defects would
  change, but no other generated asset uses `sdfMesh`.
- The emissive bake depends on Blender's EMIT bake. It is tested with Blender 5.3.1 only.
