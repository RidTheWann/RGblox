# 3D modeling next phase: evidence and plan

Status: **in progress**. Steps 1 and 2 are done (2026-12-17, with regression tests; see the CHANGELOG). The rest is
proposed; each step needs its own tests and, where marked, an ADR before code.

**Goal:** better procedural models and generated meshes on the systems RGblox already has (`model_build`,
`src/core/model3d.ts`, the hifi mesh assets in `src/core/hifi-mesh.ts` and `hifi-assets.ts`, the Blender pipeline in
`plugins/rgblox/skills/mesh-pipeline/scripts/rgblox_mesh_pipeline.py`, `scripts/blender-review.mjs`). No new
subsystem, manager or framework.

## Audit (2026-12-17)

The audit was read-only, with Blender 5.3.1 headless. Focused tests: `node --test tests/mesh-pipeline.test.ts
tests/model-preview.test.ts tests/hifi-mesh.test.ts tests/hifi-model.test.ts` gave 40 tests, 38 pass and 2 skipped
(those two need luau-lsp definitions, which were not set in that shell).

| System | What exists | Observed | Weaknesses |
| --- | --- | --- | --- |
| `model_build` part models | `model3d.ts`: 21 node kinds, 8 templates, 8 styles, QA `analyzeModel3d`, look rules (`lookRules`, only at >= 8 visible parts) | 64 template x style builds all grade A, 7-44 parts. Cabin and shrine read well. | `stylized-weapon` (7 parts, so it skips the look rules) is a flat slab blade with no taper, fuller or grip wrap. `vehicle-chassis` has no body shell, windshield or arches. `fps-cover-kit` ramps render almost black. No silhouette or proportion QA. Boxes have no bevels (`chamferBox` exists only for hifi meshes). |
| Blender mesh pipeline | Import, cleanup, COLLAPSE decimation with fold repair, `smart_project` and `pack_islands` atlas, Cycles bake of colour, normal, roughness and metalness, OBJ/GLB, `rgblox-mesh-report/1`; `importHifiReport` re-grades | Orb + plinth test: maps correct, no seam bleed (`tests/mesh-pipeline.test.ts`). A 10.5k-tri, three-material crate went to 3,000 tris in 11 s at 62.7 px/stud but **graded B** (`mesh-uv-padding`, 6,762 texels). With `pack_islands(margin_method="FRACTION", margin=…)` in a scratch copy it graded A. UV coverage 68.7 %; 186 of 3,000 triangles (6 %) are buried inside other shells. | The pipeline test regex ignores `mesh-uv-padding`, so no test asserts the grade of pipeline output. Front axis unverified: a marker on the source's -Y did not show in the review's front view (ADR-035 names the risk). |
| PBR | Colour, OpenGL normal, roughness, metalness (`MAP_NAMES`); `SurfaceAppearance`; maps 64-4096 px | Hifi chest, wolf and dungeon kit grade A at 512 and 2048 px | No AO or cavity in colour (ADR-039 "not done"); no emissive mask. **Texel density uses the nominal map size**: `qaHifiFiles` and the manifest call `meshStats(p.mesh, def.mapSize)` (`hifi-assets.ts` near lines 844 and 888). At `map_size` 512 the chest reports 102.9 px/stud and grade A, while the real figure is about 25.7. |
| Topology QA | `checkMesh`: non-manifold, zero-area, flipped, coplanar overlap across shells, UV range and padding, GLB attributes, triangle budgets, mean texel density, kit grid, decorative collision | Hifi assets clean | Not checked: buried faces, slivers, UV stretch, texel uniformity across islands (mean only), LODs, collision fidelity, skinning |
| Previews | `model_build mode=preview` (SDF, 2x2 views); `blender-review.mjs` (Cycles, AgX), about 9 s at cell 256 / 16 samples | Chest and wolf reviews look right | The model preview draws MeshParts as bounding boxes (`model-preview.ts` `collect`), and draws no lights |

## Plan, ranked by value per risk

Each step is a targeted edit to an existing function. Run the narrow tests first, then `npm test`, `npm run build`
and the plugin validators.

1. **Atlas padding in the Blender pipeline (bug).**
   - Change: in `rgblox_mesh_pipeline.py`, call `pack_islands(margin_method="FRACTION", margin=margin)`, falling back to
     the old call on a `TypeError` from an older Blender.
   - Test: the orb and crate pipeline tests assert `qa.grade === "A"`, and the test regex stops ignoring
     `mesh-uv-padding`.
   - Risk: low. Blender before 4.0 is unverified.
2. **Honest texel density when `map_size` is lowered (bug).**
   - Change: in `qaHifiFiles` and `renderHifiAsset`, measure with the size actually written (the manifest already
     carries `nominalMapSize`).
   - Test: an asset written at 512 px warns `mesh-texel-density`.
   - Risk: grades change for anyone who lowered `map_size`; needs a CHANGELOG line.
3. **Front axis option for the pipeline.**
   - Change: add an opt-in `--front -y|+y` to `parse_args` that rotates before export. The default stays as is.
   - Test: a marker at source -Y lands at file -Z (Blender test).
   - Risk: low. Studio facing stays a VERIFY item.
4. **Template quality on existing node kinds.**
   - Change: in `buildModel3dTemplate`, give `stylized-weapon` a tapered mirrored-wedge blade, fuller, ricasso and
     grip wraps (`repeat`), so it reaches 8+ parts and the look rules apply. Give `vehicle-chassis` a body shell,
     Glass windshield, bumpers and arches. Fix the dark `fps-cover-kit` ramps.
   - Test: the fast-lane 64 builds stay A, previews are re-rendered and looked at, and `model-critic` reviews them.
   - Risk: low. Template output changes, so goldens are refreshed on purpose.
5. **AO or cavity in the colour map.**
   - Change: in the pipeline, add `--ao <0..1>`, an extra Cycles AO bake multiplied into colour. In the TS baker,
     darken by the existing edge and concavity terms in the asset `MaterialFn`s.
   - Test: a crevice texel is darker than an open face, and `map-albedo-range` still passes.
   - Risk: medium (bake time; double darkening under Studio lighting).
6. **`mesh-hidden-faces` warning in `checkMesh`.**
   - Change: a ray-parity test reusing the shell and bucket structures of the coplanar check. It is a warning only:
     removing faces would open shells.
   - Test: a box inside a box warns; boxes side by side pass.
   - Risk: medium (time on the 12k-tri wolf; intentional overlaps).
7. **Draw MeshParts in the model preview.**
   - Change: when the hifi manifest is present, `collect` reads the asset's triangles and draws them.
   - Test: a dungeon layout preview differs from its box version and stays deterministic.
   - Risk: medium (SDF over triangles is slow; may need a coarse grid).
8. **Part blueprint to PBR mesh (phase 2, ADR first).**
   - Change: today every new PBR asset needs TypeScript code (`HIFI_ASSET_NAMES` has 3). Extend `mode=meshes` with a
     part blueprint baked through the existing `chamferBox`, `cylinderMesh`, `prismMesh`, `unwrapAtlas`, `bakeAtlas`
     and material functions.
   - Risk: high; likely more than five files. Needs an ADR with options before any code.

Deferred with no proposal: LOD chains, skinned creatures, emissive masks.

## Unverified

How any asset looks, faces and scales in Studio. The `margin_method` behaviour on Blender older than 5.3.1. Whether
the nominal-size density figure was intentional (step 2 decides with an explicit note either way).
