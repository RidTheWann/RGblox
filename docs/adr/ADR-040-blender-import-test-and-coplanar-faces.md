# ADR-040: Testing generated meshes in Blender, and the coplanar-face rule

- Status: accepted. Everything below is tested offline in headless Blender 5.3.1. How the meshes look in Studio is
  unverified.
- Date: 2026-12-12
- Decided by: maintainer, on a request from the owner (RidTheWann) on 2026-12-12: use Blender to test what the project
  generates when it is brought into Blender.
- Related:
  - ADR-035 (high-fidelity mesh assets and the mesh pipeline);
  - ADR-039 (look rules and the Blender lookdev review).

## Context

The mesh QA (`checkMesh` in `src/core/hifi-mesh.ts`) checked each part on its own terms: manifold, wound, unwrapped.
Nobody had opened the files in a second tool the way a user would. Every generated mesh file was imported into
Blender with the default glTF and OBJ importers:

- the PBR parts of `treasure-chest`, `dungeon-kit` and `wolf`, as GLB and OBJ;
- the VFX meshes.

Blender then measured each file: triangles, size, manifold edges, loose vertices, degenerate faces, signed volume,
custom normals against winding, UV range and materials. The assets were also rendered with Cycles
(`scripts/blender-review.mjs`).

What the import showed:

- **Geometry imports correctly.** Triangle counts and sizes match the manifest, and the axes are converted correctly.
  Every part is closed and manifold with a positive volume. Normals agree with winding, and UVs lie in 0..1. GLB and
  OBJ are identical.
- **The VFX meshes are double-sided open ribbons.** This is by design: a SpecialMesh has no DoubleSided, so each
  triangle is written twice, once each way.
- **The GLB carries no textures.** Blender shows it untextured: the material is white and rough, and the OBJ has no
  material. This is by design (ADR-035): the four maps are separate PNG files that the SurfaceAppearance uses.
  `blender-review.mjs` applies them.
- **A real defect.** Cycles rendered the dungeon doorway's lintel top and inner jambs black. They were coplanar
  overlapping faces: two separate shells of one mesh had a face in the same plane, facing the same way, overlapping.
  - In Studio these faces z-fight: they flicker.
  - The mesh QA could not see this, because each shell was valid on its own.
  - A detector run over every part found the same defect in six parts:

    | Part | Overlapping triangle pairs |
    | --- | --- |
    | chest body | 40 |
    | chest lid | 12 |
    | wall | 12 |
    | wall corner | 39 |
    | arch | 12 |
    | doorway | 72 |

  - Among the defects:
    - wall cores flush with their plinth, cap and quoins;
    - the doorway's buried bricks 0.005 studs in front of the quoins;
    - the two plinths of the corner overlapping at the joint;
    - the chest's iron bands and straps sharing back planes;
    - the lid's end caps sharing the rim boards' underside.

## Options

1. Fix the six parts by hand and add nothing to QA. The next asset, or a user's imported mesh, can repeat the defect
   unseen.
2. Add a Blender-backed test to `npm test`. Blender is not part of the pinned toolchain, and CI would skip the test.
3. Add a pure TypeScript file rule that finds overlapping coplanar faces from different shells, and fix the sources.
   It runs everywhere `checkMesh` runs: generated assets, the mesh pipeline for imported meshes, and tests.

## Decision

Option 3.

- `mesh-coplanar-faces` is a new error in `checkMesh`. It is reported once per file, with the number of triangle
  pairs and up to three places. How it works:
  - Shells are found by welding positions and joining triangles.
  - Triangles are bucketed by normal and plane offset.
  - Two triangles count as a pair when:
    - they belong to different shells;
    - they face the same way;
    - they lie within 0.005 studs of the same plane;
    - they overlap by more than 0.001 studs (a separating-axis test).
  - Faces that only touch along an edge do not count, nor do faces that face opposite ways (a double-sided ribbon).
- The threshold is 0.005 studs. Closer surfaces still fight for depth at play distances. An inset of 0.001, which the
  plinths used, is not enough.
- The six parts were fixed at the source, `src/core/hifi-assets.ts`:
  - **Wall run:** the core stops 0.02 short of the run's ends and of the ground.
  - **Wall corner:**
    - the second run starts past the first run's plinth;
    - the corner post rises 0.04 above the ground.
  - **Doorway:**
    - the bricks stop short of the quoins;
    - the lintel core's top is at 7.74, below the cap.
  - **Arch:**
    - the spandrel's top is at 7.97;
    - the cap's half width is 3.98.
  - **Chest body:**
    - the iron bands sink into the planks;
    - the side bands are 0.006 narrower than the front and back bands.
  - **Chest lid:** the end caps' underside sits 0.012 above the rim boards' underside.

## Evidence

- `tests/hifi-mesh.test.ts`, `mesh-coplanar-faces`:
  - two boxes that share a face plane and overlap fail;
  - the same boxes 0.005 apart pass;
  - two boxes side by side pass.
- Every generated part reports 0 pairs. Every asset still grades A.
- After the fixes, Blender imports all 22 files (11 parts, GLB and OBJ) with no errors. Each file has:
  - 0 non-manifold edges and 0 boundary edges;
  - 0 loose vertices and 0 degenerate faces;
  - a positive volume;
  - UVs in 0..1.
- Cycles renders after the fixes show no black faces:
  - `docs/evidence/2026-12-12-blender-review-dungeon-kit.png`;
  - `docs/evidence/2026-12-12-blender-review-treasure-chest.png`.

## Consequences

- Imported meshes with this defect now grade B or lower in the mesh pipeline. The `mesh-pipeline` skill tells the user
  how to fix them in Blender.
- The generated files changed. Ids recorded for the old files are dropped on the next write, as ADR-035 intends.
- The check adds a pass over the triangles, bucketed by plane. It stays fast at the largest part, the 12k-triangle wolf
  body.
- The Blender import test itself is a manual dev step. It is not in CI, because Blender is not in the pinned
  toolchain.
