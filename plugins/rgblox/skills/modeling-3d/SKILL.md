---
name: modeling-3d
description: Use whenever you create, edit, scale or QA-check 3D objects or structures in a Roblox game, including a quick inspection of a .model.json for z-fighting, floating parts or R15 scale; load it before calling `model_build`. Designs production-grade models, props, buildings, vehicles, weapons and trending genre kits with RGblox's `model_build` engine (21 node kinds incl. dome, voxel and mesh, welded assemblies, 8 genre templates, 8 style palettes, mirror/radial/repeat, PBR SurfaceAppearance, generated PBR MeshParts, decals/particles/fire, ModelStreamingMode, graded spatial QA, `.model.json`, `--!strict` Luau or ProceduralModel output) or Studio's CSG tools. Not for 2D ScreenGui layouts (`rgblox:ui`), multi-zone worlds (`rgblox:world-lighting`), cleaning up a mesh file (`rgblox:mesh-pipeline`), a mesh to generate ("generate a mesh of..."), AI-generated meshes and Creator Store assets with their cost and licensing (`rgblox:assets`), or character animation and gameplay VFX (`rgblox:animation`, `rgblox:vfx`).
allowed-tools: mcp__plugin_rgblox_rgblox__model_build mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__studio_diff Read Glob
---

# Precision 3D Modeling Workflow

Follow this pipeline for every 3D request:

1. **Adapt to project structure (`project_inspect`)**: keep `format: "auto"` (or explicit `"luau"` / `"model.json"`). `auto` writes `.model.json` in native and Rojo projects (in native mode `/rgblox:push` carries it, no Rojo needed) and a `--!strict` Luau builder in Script Sync projects.
2. **Clarify, pick style & scale to R15**: establish silhouette, genre palette (`anime`, `horror`, `cozy`, `tactical`, `cyberpunk`, `simulator`, `glam`, `fantasy`), and stud dimensions (`references/proportions-and-pbr.md`).
   - R15 avatar: `5.5` studs tall, `2` studs wide. Doors >= `4 x 7` studs, stair rise <= `1.2` studs, ceilings ~`10` studs.
3. **Choose the best build path**:
   - **Trending Kits & Parametric Builds**: use `model_build` with `template` (`horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`) + `style`, or custom blueprints of 20 node kinds (`references/blueprints.md`).
   - **PBR MeshParts (`model_build` `mode: "meshes"`)**: RGblox generates `treasure-chest` (hero, hinged lid), `dungeon-kit` (7 pieces on a 4-stud grid, one trim sheet) and `wolf` (creature, body and head) as OBJ + GLB with 2K colour, normal, roughness and metalness maps, budgets and texel density checked, into `assets/meshes/` (dry run first, then `write: true`). The owner uploads them; `record` stores the ids; `mesh` nodes or `mesh_asset` then build them with `format: "luau"`. A mesh file the user already has goes through `rgblox:mesh-pipeline`.
   - **Organic/Sculpted Hero Meshes**: when the user asks for a mesh or a generated model, load `rgblox:assets` first (cost, quota, licensing) and offer `model_build` as the free alternative when parts can carry the shape. Studio's `generate_mesh` / `generate_procedural_model` + `wait_job_finished` (guard asks), under `rgblox:assets`' rules: generation may use the owner's quota and creates moderated assets, so confirm the prompt, count and target first and never batch variations unasked. Then wrap with `SurfaceAppearance` PBR and `MeshPart` fidelity settings. Prefer `model_build` when parts can carry the shape (no quota).
   - **Boolean Cuts / Custom Holes**: use Studio's `GeometryService` (`SubtractAsync`/`UnionAsync`) in `execute_luau` only when segmented parts cannot represent the silhouette, then audit/pull.
4. **Detail & lighting pass (Macro -> Meso -> Micro)**:
   - **Macro**: primary bounding volume and recognizable silhouette from 50+ studs away; set `streamingMode: "Atomic"` for 12–120 part hero/structure assemblies.
   - **Meso**: structural trim, `room` with `detailPass: true` (interior pilasters & cornices), `pillar`, `wedge`, `dome`, `arch`, `fence`, `frame_trim`, `hinge_door` (Servo + `ProximityPrompt`), wheels/spokes.
   - **Micro**: `SurfaceAppearance` PBR maps, `MaterialVariant`, `decals`, `textures`, `particles`, `fire`, `catenary` cables/festoon lights, seeded `boulder` & `prop_cluster` (`CanCollide: false, CanQuery: false`), `light_fixture` (volumetric `Beam` shafts + shadow-casting limits), `Highlight`.
5. **Spatial QA gate (before writing or pushing; graded A-F, aim for A)**:
   - Run `model_build` dry-run (`write: false`, or `mode: "inspect"` on an existing `.model.json`).
   - Fix **all** `z-fighting`, `floating-part`, `size-out-of-bounds`, `non-orthonormal-cframe`, `door-too-small-for-r15`, `stairs-steep-rise`, `shadow-light-overload` (`> 6` shadow lights), `excessive-neon-bloom` (`> 20` Neon parts), `decorative-collision-waste` (tiny parts, `0.6` studs or less, keeping `CanCollide`), and `missing-streaming-atomic` (20–120 part `Model`s without `ModelStreamingMode`).
   - Fix the look rules too (ADR-039; a warning costs 11, so one keeps a model from `A`): `model-flat-values` (8+ visible parts within one brightness band), `model-single-material` and `model-placeholder-grey` (mostly Roblox's default grey).
   - Mesh nodes add `mesh-unknown`, `mesh-file-qa`, `mesh-triangle-budget`, `mesh-texel-density`, `mesh-maps-missing`, `mesh-stale-id`, `mesh-kit-off-grid` and `mesh-decorative-collision`; report `pending_meshes` to the user rather than hiding them.
   - Check part budget (`<= 25` prop, `<= 100` hero, `<= 250` structure; above `250`, split or switch to `MeshPart`).
6. **Write, push & inspect visually**:
   - Look before writing: `model_build` `mode: "preview"` (same template, style and blueprint, or `file`) renders four views offline. Check silhouette, value and colour hierarchy yourself, then ask the `rgblox:model-critic` agent for a verdict and the `rgblox:qa-judge` for approval. It is not Studio: say the Studio look is unverified.
   - Write under a mapped folder (`src/workspace/...` or `src/shared/...Builder.luau`) with `model_build` (`write: true`).
   - Run `/rgblox:push` (or `/push` in Antigravity) after user approval (in handoff, without asking), then verify silhouette and lighting with `screen_capture`.
