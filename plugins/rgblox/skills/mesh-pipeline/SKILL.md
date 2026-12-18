---
name: mesh-pipeline
description: Use when the user has a mesh file (.glb, .gltf, .fbx or .obj from Blender, a marketplace they hold rights to, or an AI generator) and wants it Roblox-ready - cleaned, decimated to a triangle budget, scaled to studs with a sensible pivot, one UV atlas, baked PBR maps (colour, OpenGL normal, roughness, metalness) and GLB export - by running RGblox's headless Blender script, then importing and QA-grading the result with `model_build` mode=meshes. Also use before recording uploaded mesh ids for such a file. Not for building models out of parts (`rgblox:modeling-3d`), not for RGblox's own generated chest, dungeon kit or wolf (`model_build` mode=meshes writes those without Blender), not for AI mesh generation or Creator Store searches (`rgblox:assets`), and not for uploading: uploads stay the owner's step.
allowed-tools: mcp__plugin_rgblox_rgblox__model_build mcp__plugin_rgblox_rgblox__project_inspect Read Glob
---

# Mesh pipeline: an existing mesh to Roblox-ready PBR MeshParts

RGblox's MCP server never runs Blender and makes no network calls. This skill runs a bundled Blender script on the
user's machine, then the server imports the result and holds it to the same QA as its generated assets (ADR-035).

## 1. Before running anything

- **Rights.** Ask where the source came from if it is unclear. Process only meshes the user made, bought or has a
  licence for; RGblox does not download models.
- **Blender.** Find it, do not install it unasked:
  - `blender --version` on PATH (Linux, or a Windows/macOS PATH entry);
  - macOS: `/Applications/Blender.app/Contents/MacOS/Blender --version`;
  - Windows: `"C:\Program Files\Blender Foundation\Blender <version>\blender.exe" --version`;
  - Linux packages: `flatpak run org.blender.Blender --version` or `snap run blender --version`.
  The script is tested with Blender 5.3; 3.6 and newer should work but are unverified. If none is found, say so
  and stop: the rest needs Blender.
- **The brief.** Agree the asset name (kebab-case), class and height in studs with the user. Classes and their
  per-MeshPart budgets: `prop` 3,000 tris at 51.2 px/stud, `hero` 15,000 at 102.4, `kit` 6,000 at 102.4 (4-stud grid),
  `creature` 20,000 at 102.4 (Roblox's own limit is 20,000 per mesh). Heights: an R15 character is about 5 studs,
  a door 7-8, a table about 3 (`references/budgets-and-import.md`).

## 2. Run the script (dry: show the command first)

Show the command and where it writes (`assets/meshes/<asset>/` and `assets/meshes/<asset>.report.json` only), then
run it. It overwrites only that asset's own folder. The script is
`${CLAUDE_PLUGIN_ROOT}/skills/mesh-pipeline/scripts/rgblox_mesh_pipeline.py`; quote its path, which can contain spaces.

```bash
SCRIPT="<plugin root>/skills/mesh-pipeline/scripts/rgblox_mesh_pipeline.py"
blender --background --factory-startup --python "$SCRIPT" -- \
  --input path/to/crate.glb --asset crate --class prop --height 3 \
  --out assets/meshes --map-size 1024
```

Options: `--split-by-object` (one MeshPart per source object, at most 8; otherwise everything joins into `body`),
`--keep-uvs` (keep good source UVs instead of a fresh atlas), `--pivot center` (default `base-center`: feet or base
on the ground), `--target-tris N`, `--decorative` (no collision when built), `--collision Box|Hull|Default|PreciseConvexDecomposition`,
`--scale K` (studs per source unit, when `--height` is not given).

What it does, in order: import, apply transforms, join or split, scale to studs, pivot, keep a full-detail copy,
clean up (merge by distance, loose geometry, outward normals, triangles), decimate to the budget and repair
triangles the decimation folded over, unwrap one shared atlas with padding, bake each part from its own full-detail
copy with Cycles (base colour and metalness as authored, tangent-space normal in OpenGL Y+, roughness), write 8-bit
PNGs (greyscale roughness and metalness), and export each part as OBJ (for QA) and GLB with normals, tangents and
UVs (for upload), Y-up, in studs.

If Blender reports an error, read it before retrying; common causes are in `references/budgets-and-import.md`.
The report's `pipeline.warnings` names problems the script saw (open edges in the source, folds it could not
repair, texel density off target with a map size to try): pass them on before importing.

## 3. Import and QA

1. `model_build` `mode: "meshes"`, `report: "<asset>.report.json"` (dry run): reads the files, computes triangles,
   size, texel density and topology, and grades A-F (100 - 20 per error - 11 per warning:
   one warning is a B).
2. Fix until grade A, or explain each remaining warning to the user:
   - `mesh-triangle-budget`: lower `--target-tris`, or a bigger class if the asset really is a hero.
   - `mesh-texel-density`: change `--map-size` (density doubles with the map) or `--class`.
   - `mesh-non-manifold`, `mesh-flipped-normals`, `mesh-zero-area`: fix the source in Blender (holes, inside-out
     faces) or try without `--keep-uvs`; decimation rarely causes them.
   - `mesh-coplanar-faces`: two separate pieces share a face plane and overlap (they flicker in Studio and render
     black in Cycles); in Blender, sink one surface below the other or delete the hidden one.
   - `mesh-uv-range`, `mesh-uv-padding`: drop `--keep-uvs` so the script packs a fresh atlas.
   - `map-*`, `normal-map-convention`: rerun the script; do not hand-edit maps into other sizes.
   - `mesh-glb-attributes`: the GLB lacks tangents or UVs; rerun the script (it exports them).
3. `write: true` records the asset in `assets/meshes/manifest.json` with each file's sha256.

## 4. Upload, record, build (the owner uploads)

Uploading creates permanent assets owned by the game owner: the owner does it, RGblox and you do not.

1. The owner imports each `<part>.glb` in Studio (Import 3D; units in studs; check the size it shows against the
   report) or uploads it as a mesh, and uploads the four PNG maps as images (and `emissive.png` when the report
   lists one: record it as `"emissive"`, then set it as `EmissiveMaskContent` in Studio by hand).
2. Record the ids: `model_build` `mode: "meshes"`, `mesh_asset: "<asset>"`, `record: {"body": "rbxassetid://...",
   "color": "...", "normal": "...", "roughness": "...", "metalness": "..."}`, `write: true`. A file changed since it
   was written refuses its id: write or import again, upload the new file, record again.
3. Place it with a `mesh` node in any blueprint (`{"kind": "mesh", "mesh": "<asset>/body", "pos": [0, 0, 0]}`) and
   build with `format: "luau"`: Studio does not let scripts set `MeshId`, so the Luau builder creates the MeshParts
   with `AssetService:CreateMeshPartAsync` and the maps with `CreateSurfaceAppearanceAsync`. Meshes without a
   recorded id are left out and listed as `pending_meshes`.
4. Light it to judge it: `world_build` with `lighting: "lookdev-stage"` (neutral) before a graded mood
   (`cinematic-day`, `moody-night`).

## Honesty

Say what was checked headlessly (budgets, topology, UVs, map formats, GLB attributes) and what was not: how the
mesh and its maps look in Studio is unverified until the owner has seen them there.
