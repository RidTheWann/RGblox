# ADR-057: 3D rework: a low-poly faceted wolf, lofted tubes, flat shading and the emissive bake

- Status: accepted
- Date: 2026-12-18

## Context

After 0.8.0 the owner asked for the 3D modelling to be redone ("kamu ulang semuanya gapapa untuk 3D modelingnya").
A critic round on Blender renders of all nine generated mesh assets found these problems:

- `treasure-chest`: the strap plates floated below the base, the side rings were turned the wrong way, the lid's
  end caps were plain, and the wood albedo was flat.
- `dungeon-kit`: the corners were bare, the stairs overlapped the pillars, cut bricks left seams at the module
  edges, and the lintel and pillars were thin.
- `wolf`: the legs read as thin pipes with club paws, the front view read as an owl, the muzzle as a fox's, the tail
  merged into the rump, and the fur was a flat grey.
- `af-crystal-cradle`: the claws were straight.
- `af-aetherfang`: the blade was stepped.

The critics were general-purpose agents applying `plugins/rgblox/agents/model-critic.md`, not the plugin's installed
agent.

During the wolf rework the owner sent a reference image: a low-poly, faceted wolf, flat shaded, with broad planes,
fur shards at the mane, cheeks, chest and tail, tall ears and slim angular legs. The owner said "this is how the wolf
model should be".

Separately, mesh files brought in through the `mesh-pipeline` skill lost any emission their materials had. The bake
wrote no emissive mask, although AF-MAT-01 assets carry one (ADR-051).

## Options

1. **Keep the smooth signed-distance sculpt and tune it.** Thicker legs, a blunter muzzle and a darker saddle were
   tried and kept the sculpt grade A, but it still looked nothing like the reference. Surface nets also turned out
   to be fragile on thin, tapered features: a slightly different tail blend made non-manifold pinches and flipped
   slivers that QA rejects, at random places (grid aliasing).
2. **Mesh the sculpt on a coarse grid and flat-shade it.** This was tried. It gives small, uniform, grid-aligned
   facets that read as noise, not as the reference's broad planes.
3. **Loft the body from a few rings and flat-shade it.** The torso, neck, legs, paws, tail, skull and jaw are tubes
   whose rings change width and height along a spine, with 5 to 8 sides. Fur shards are flat three-sided spikes.
   Every triangle gets the face normal.

## Decision

Option 3, built on what exists:

- `tubeMesh` (added for the cradle claws in this rework) now also takes a radius as an `[across, along]` pair, so one
  call lofts a changing cross-section. A plain number behaves as before.
- New `flatShade(mesh)` gives every triangle its own three vertices with the face normal. It runs before the unwrap,
  which keeps per-vertex normals, so the facets stay crisp in the exported OBJ and GLB.
- The wolf is still `body` + `head` MeshParts with the pivot at its feet and the same overall size. It is now made of:
  - an octagonal torso with a spine ridge, deep at the ribs and tucked at the loin;
  - six-sided legs that break at the elbow, wrist, stifle and hock, with wedge paws;
  - a lifted, brushed-out tail;
  - a hexagonal skull and muzzle and a pentagonal jaw;
  - tall flattened ears, almond eye pyramids and a pyramid nose;
  - about 60 fur shards: two mane rings, cheeks, chest bib, belly, elbows, hocks, haunches, back and tail.
- The wolf's material keeps the countershading:
  - pale grey flanks, a grey saddle, a cream belly, chest, muzzle, cheeks and inner legs;
  - charcoal ear backs, eye rims and tail tip;
  - one tint per facet, and faint brush strokes along the body in the normal map.
- The sword's blade uses the new `bevelSlab`: flat faces and a bevel down to a thin edge along one outline.
- The cradle's claws are curved talons made with `tubeMesh`.
- The `mesh-pipeline` Blender script bakes the source's emission into `emissive.png`:
  - only when some material emits;
  - R = the brightest channel;
  - an all-black mask is dropped.

  The report records it as `maps.emissive`, and `importHifiReport` grades and keeps it. `EmissiveMaskContent` stays a
  manual Studio step, as in ADR-051.
- Chest and dungeon fixes as the critics asked:
  - the chest's straps run down the walls and under the floor;
  - the chest's rings hang flat against the end walls;
  - the lid's end caps are planked, with an arch band;
  - the corners have a plinth, a cap and quoins;
  - cut bricks run flush to the module edges;
  - the doorway has a keystone;
  - the pillars are thicker.

  Every grid cell inside the demo room touches a pillar's base, so the stairs now start at the south arch and climb
  away from the room, on the 4-stud grid.

`sdfMesh` stays exported, though no generated asset uses it now: it is working code, and removing it is not part of
this request.

## Evidence

- All nine assets grade A in `renderHifiAsset`.
- Wolf: body 1,190 and head 204 triangles, down from about 17,300.
- Blender renders (`scripts/blender-review.mjs`) of the chest, dungeon kit, wolf, cradle and sword were looked at
  after the changes. The wolf was compared with the owner's reference.
- Tests:
  - `tests/hifi-mesh.test.ts`: `bevelSlab`, `tubeMesh`, the lofted tube with flat shading, and the wolf's budget
    (now 1,000 to 4,000 triangles).
  - `tests/af-props.test.ts`: the claws' curl and the blade's thin edge.
  - `tests/mesh-pipeline.test.ts`: the emissive bake, through real Blender, and no mask for a material that does not
    emit.
  - `tests/hifi-model.test.ts`: the dungeon room's grid.

## Consequences

- The wolf is a different style (low-poly, flat shaded) and much cheaper. Anyone who uploaded the old wolf must
  upload the new files: changed files drop their recorded ids, as before.
- The wolf's maps carry little detail by design; the facets carry the look.
- How the facets, the saddle and the shard silhouettes look in Roblox Studio is unverified (VERIFY-ON-DESKTOP step 4).
  A Blender render does not prove the Studio look.
- The emissive bake depends on Blender's EMIT bake. It is tested with Blender 5.3.1 only.
