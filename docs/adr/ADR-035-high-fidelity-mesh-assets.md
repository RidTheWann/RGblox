# ADR-035: high-fidelity mesh assets (PBR MeshParts, mesh QA, Blender pipeline, lookdev moods)

- Status: accepted
- Date: 2026-12-09
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-09: a creator asks in plain words for a
  prop, a modular kit or a creature and gets Roblox-ready MeshPart assets with full PBR `SurfaceAppearance`,
  consistent texel density, clean topology within budgets, stud scale and pivots, plus lookdev and cinematic
  lighting; built on existing systems, tested headless, honest about what needs Studio. Later the same day: "if there
  is no place to review the model results, you may build that on Chromium".
- Amends: ADR-007 (a `mesh` node kind and a graded spatial QA), ADR-016 (generated assets: PBR meshes beside sheets
  and meshes), ADR-032 (the hash-and-record pattern, now for MeshParts)
- Related: research and fact sources `docs/research/2026-12-09-hifi-mesh.md`;
  `packages/mcp-server/src/core/hifi-mesh.ts`, `src/core/hifi-assets.ts`, `src/core/model3d.ts`,
  `src/core/luau-emit.ts`, `src/core/world.ts`, `src/core/raster.ts`, `src/tools/registry.ts`;
  `plugins/rgblox/skills/mesh-pipeline/`; `packages/mcp-server/scripts/mesh-review.mjs`;
  tests `hifi-mesh.test.ts`, `hifi-model.test.ts`, `mesh-pipeline.test.ts`

## Context

`model_build` (ADR-007) composes models from Roblox parts. A part with `shape: "Mesh"` could already carry a
`MeshId` and PBR maps, but nothing produced a mesh, its UVs or maps, recorded its upload, checked its budget or
density, or set its pivot, and the Luau builder wrote `MeshId`, which Studio does not let scripts set. RGblox makes
no network calls, uploads nothing and ships no Blender: meshes have to be generated deterministically in the server
or processed on the owner's machine, and uploads stay the owner's step (ADR-016).

## Options

1. **Generated meshes only, in the server.** Deterministic geometry, UVs, tangents and baked maps in TypeScript;
   no external tools. Covers RGblox's own assets; cannot clean up a mesh the creator already has.
2. **Blender only.** A headless Blender script for every asset. Blender is not on every machine (nor in CI), and
   the server cannot run it (no child processes for content; ADR-004).
3. **Both, meeting at one file format and one QA** (chosen). The server generates its own assets; a skill runs a
   bundled Blender script on the owner's machine for theirs; both write the same files and the server grades both.
4. **`EditableMesh` at run time.** Gated by creator verification and memory budgets (ADR-032); not chosen.

## Decision

Option 3. Zero new MCP tools and no schema breaks: everything goes through `model_build` and `world_build`.

### Generator and baker (`hifi-mesh.ts`)

Indexed triangle meshes with chamfered boxes, cylinders, domes, tori, prisms and signed-distance sculpts (`sdf3`
reused); a chart unwrap (normal-bucketed charts, planar projection, shelf packing with padding) or trim-sheet
mapping; Lengyel tangents with handedness; OBJ and GLB writers (GLB: `POSITION`, `NORMAL`, `TANGENT`, `TEXCOORD_0`,
UV origin top-left as glTF requires); a UV-space baker that evaluates each asset's material functions per texel into
colour, OpenGL (Y+) tangent-space normal, roughness and metalness at one power-of-two size, dilated into the gutters;
an 8-bit greyscale PNG encoder (`raster.ts`); file QA (below); and an offline contact sheet (front, three-quarter,
side, top) from the generated geometry and colour map.

### Assets and budgets (`hifi-assets.ts`)

| Class | Triangles per MeshPart | Texel density |
| --- | --- | --- |
| `prop` | 3,000 | 51.2 px/stud |
| `hero` | 15,000 | 102.4 px/stud |
| `kit` | 6,000 (4-stud grid) | 102.4 px/stud |
| `creature` | 20,000 (Roblox's per-mesh limit) | 102.4 px/stud |

QA warns at the class budget, errors above 20,000, and warns when density is more than 25 % off the class target.
Three generated assets, all at 2048 px maps:

- `treasure-chest` (hero): `body` 7,356 and `lid` 2,478 triangles, the lid's origin on its hinge; edge wear in the
  maps.
- `dungeon-kit` (kit): `wall`, `wall-corner`, `floor`, `pillar`, `arch`, `doorway`, `stairs` with snap-corner
  origins on the 4-stud grid, one shared trim sheet (rows: bricks 8, flagstones 4, cut stone 2, steps 1, column 2,
  block face 1.25 studs), and a tiling `MaterialVariant` suggestion (`tile-*.png`, the owner creates it in
  MaterialService). Its layout is a 31-piece room with four torch `PointLight`s and `ModelStreamingMode` `Atomic`.
- `wolf` (creature): `body` 9,984 and `head` 4,816 triangles, pivot at the feet, the body about 4.3 studs tall
  and 6.7 long, sized against a 5-stud R15 avatar.

### Manifest and report formats

- `assets/meshes/manifest.json`, format `rgblox-meshes/1`: per asset its class, mapping, map size, texel target,
  parts (OBJ and GLB path, sha256 over both, triangles, vertices, size, bounds, texel density, pivot, decorative,
  metallic, collision, snap), maps (file, sha256, size), the optional material variant, the QA result, and each
  recorded id with the `recordedSha` it was recorded for. An id survives only while its file's hash is unchanged
  (ADR-032's rule).
- `<asset>.report.json`, format `rgblox-mesh-report/1`: what the Blender script hands to the server (asset, class,
  map size, parts with their OBJ, GLB, pivot, decorative and collision, the four maps, and the script's own
  `pipeline` statistics and warnings). The server recomputes everything it grades from the files.

### `model_build`

- `mode: "meshes"`: dry run lists the assets and their status; `write: true` writes the generated files and the
  manifest (refuses to overwrite a file the manifest does not own, skips unchanged ones); `report` imports a
  pipeline report; `record` stores uploaded ids (`rbxassetid://N`, keyed by part, map or `tile-<map>`).
  `mesh_asset` in build mode builds the asset's layout.
- A `mesh` node kind (`mesh: "<asset>/<part>"`, `pos`, `rot`, collision, light, prompt, attributes). It compiles to
  a `MeshPart` (`RGbloxMesh` attribute) with its recorded `MeshId`, a `SurfaceAppearance` with the four maps, its
  manifest collision fidelity, `RenderFidelity` `Automatic`, `CFrame` on the bounding-box centre and `PivotOffset`
  back to the mesh origin. Decorative parts are `CanCollide` and `CanQuery` false. A node without a recorded,
  current id is left out and listed in `pending_meshes`; mirroring a mesh is refused.
- The Luau builder creates mesh parts with `AssetService:CreateMeshPartAsync(Content.fromAssetId(id),
  { CollisionFidelity, RenderFidelity })` and their maps with `AssetService:CreateSurfaceAppearanceAsync({ ColorMap
  = Content.fromAssetId(id), ... })`; other parts keep their old output. Because the `.model.json` route cannot carry
  a working `MeshId` without Studio's import, the tool recommends `format: "luau"` for mesh nodes.
- Spatial QA gains eight rules: `mesh-unknown`, `mesh-file-qa`, `mesh-triangle-budget`, `mesh-texel-density`,
  `mesh-maps-missing`, `mesh-stale-id`, `mesh-kit-off-grid`, `mesh-decorative-collision`. Model QA now reports an
  additive `score` and `grade` (`100 - 20 x errors - 10 x warnings`, A at 90 or more), as world, GUI and VFX QA do.
  Box-face rules (z-fighting) skip mesh parts, whose bounding boxes are not their surfaces.
- File QA (used for generated and imported assets): `mesh-non-manifold`, `mesh-zero-area`, `mesh-flipped-normals`,
  `mesh-coplanar-faces` (added by ADR-040),
  `mesh-uv-range`, `mesh-uv-region` (trim rows), `mesh-uv-padding` (4 px), `mesh-glb-attributes`, `map-unreadable`,
  `map-not-square`, `map-not-pow2`, `map-size-mismatch`, `map-too-large`, `map-not-greyscale`,
  `normal-map-convention`, plus the budget and density rules above.

### Blender pipeline skill (`mesh-pipeline`)

A bundled `rgblox_mesh_pipeline.py` runs in the owner's Blender (`--background --factory-startup`): import (.glb,
.gltf, .fbx, .obj), apply transforms, join or split by object (8 parts at most), scale to studs and pivot, clean up,
decimate to the class budget and repair folds the decimation made, one shared atlas, Cycles bakes per part from that
part's own full-detail copy (base colour and metalness routed through emission so metals keep their albedo), raw
8-bit PNGs, and OBJ plus GLB-with-tangents per part, then the report. Argument checks, budgets, the PNG writer and
the report are plain Python (no bpy) and tested without Blender. The MCP server never runs Blender.

### Lighting moods (`world.ts`)

Three more moods, all `LightingStyle` `Realistic` with `PrioritizeLightingQuality`: `lookdev-stage` (neutral key,
low bloom, for judging materials), `cinematic-day` (late-afternoon warm key and cool fill) and `moody-night` (low
moonlight, fog, stars, stronger bloom for torch light). `ColorGradingEffect` is not written: its members are in the
pinned definitions, but how its presets look was not checked. The eight existing moods compile byte-identically.

### Review in Chromium (dev script)

`scripts/mesh-review.mjs` embeds an asset's GLBs and maps in a self-contained WebGL2 page (no library, no network)
and screenshots it with the preinstalled Playwright Chromium from the contact sheet's four views: GGX shading with
all four maps and back faces culled. It checks the upload files themselves (attributes, UV orientation, tangent
handedness, normal convention), which the offline sheet, drawn from in-memory geometry, cannot.

### Scope

Seven production files change in the server (two new: `hifi-mesh.ts`, `hifi-assets.ts`; `raster.ts`,
`model3d.ts`, `luau-emit.ts`, `world.ts`, `registry.ts`), plus the skill's Python script. More than AGENTS.md's
five-file guide, because the request crosses every stage: generation and baking, the file formats, the model
compiler, its Luau output, the tool surface, and lighting. No new tool, dependency, network call or format break.

## Evidence

- Tests: 476 before this work (0 skipped). After: 511, with one skipped where Blender is not installed (the
  end-to-end Blender test); it passed here through Blender 5.3.1's `bpy` module standing in for the `blender` CLI.
- Every generated asset grades A (100) at 2048 px with no QA issue: chest 102.9 / 101.2 px/stud; kit 86.4 to 102.2
  px/stud; wolf 102.7 / 100.9 px/stud. Baking all three takes about 75 s on one core (the kit about 48 s).
- Rule fixtures: each of the eight spatial mesh rules has one failing and one passing blueprint; each file rule is
  triggered by a broken mesh, GLB or map in `hifi-mesh.test.ts`.
- The dungeon room layout compiles to 31 MeshParts and four PointLights, grade A; its Luau output runs under Lune
  with stubbed `AssetService` and `Content`, type-checks with luau-lsp against the pinned definitions, and the
  `.model.json` output builds with Rojo.
- 90 preset combinations (templates, styles, the eight original moods, biomes) hash identically before and after.
- Blender pipeline, run here with `bpy` 5.3.1: a closed two-object FBX (22,784 triangles) became `icosphere` 15,000
  and `cylinder` 2,304 at 102.66 px/stud, imported with grade A; Suzanne (open eye sockets) is reported by the
  script and by QA as non-manifold, as it should be.
- Contact sheets `docs/evidence/2026-12-09-hifi-{treasure-chest,dungeon-kit,wolf}.png` and the Chromium reviews of
  the GLBs were looked at; the GLB renders match the offline sheets.

## Consequences

- More owner uploads: per asset one mesh per part and four images (eight more for the kit's material variant), then
  `record`. Until then mesh nodes are pending and left out of builds.
- Unverified in Studio (see `docs/VERIFY-ON-DESKTOP.md`): the importer's scale and orientation for these GLBs
  (Blender's front, -Y, becomes glTF's +Z while Roblox's front is -Z: a `rot` of `[0, 180, 0]` may be needed),
  `CreateMeshPartAsync` and `CreateSurfaceAppearanceAsync` with asset ids at run time, the pivots, how the maps and
  moods look under Studio's renderer, and `Workspace.MeshStreamingAndImprovedLoDs` (not in the pinned definitions;
  RGblox does not write it).
- The kit's 2048 px bake is the slowest step of `model_build mode=meshes` (about 48 s); `map_size` lowers it.
