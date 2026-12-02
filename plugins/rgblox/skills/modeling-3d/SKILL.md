---
name: modeling-3d
description: Design and build production-grade 3D models, props, buildings, vehicles, weapons, and modular kits in Roblox using RGblox's parametric `model_build` engine (primitives, mirror/radial/repeat, rooms/stairs/arches/stacks/wheels/tubes, PBR SurfaceAppearance, spatial QA) or Studio's AI/CSG tools. Use when creating, editing, scaling, or QA-checking 3D objects, structures, or `.model.json` assets. Not for 2D ScreenGui layouts (`rgblox:ui`) or Creator Store moderation/licensing rules (`rgblox:assets`).
allowed-tools: mcp__plugin_rgblox_rgblox__model_build mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__studio_diff Read Glob
---

# Precision 3D Modeling Workflow

Follow this pipeline for every 3D request:

1. **Clarify & scale to R15**: establish silhouette, function, and stud dimensions (`references/proportions-and-pbr.md`).
   - R15 avatar: `5.5` studs tall, `2` studs wide. Doors >= `4 x 7` studs, stair rise <= `1.2` studs, ceilings ~`10` studs.
2. **Choose the best build path**:
   - **Parametric/Modular/Hard-Surface** (buildings, rooms, furniture, weapons, vehicles, bridges, stylized trees, obby kits): compose a blueprint JSON and compile via `model_build` (`mode: "build"`). Detailed schemas & examples: `references/blueprints.md`.
   - **Organic/Sculpted Hero Meshes** (characters, statues, rocks, foliage packs): use Studio's `generate_mesh` / `generate_procedural_model` + `wait_job_finished` (guard asks), then wrap or pull into `.model.json` with `SurfaceAppearance` PBR and `MeshPart` fidelity settings.
   - **Boolean Cuts / Custom Holes**: use Studio's `GeometryService` (`SubtractAsync`/`UnionAsync`) in `execute_luau` only when segmented parts cannot represent the silhouette, then audit/pull.
3. **Detail pass (Macro -> Meso -> Micro)**:
   - **Macro**: primary bounding volume and recognizable silhouette from 50+ studs away.
   - **Meso**: structural trim, frames, bevels, handrails, roof overhangs, recessed windows, wheels/spokes, lights.
   - **Micro**: `SurfaceAppearance` PBR maps, `MaterialVariant`, `PointLight`/`SpotLight`, `Highlight`, `ProximityPrompt`, `ParticleEmitter` / `Beam`.
4. **Spatial QA gate (before writing or pushing)**:
   - Run `model_build` dry-run (`write: false`, or `mode: "inspect"` on an existing `.model.json`).
   - Fix **all** `z-fighting` (offset overlapping coplanar parts by >= `0.02` studs), `floating-part`, `size-out-of-bounds`, `non-orthonormal-cframe`, `door-too-small-for-r15`, and `stairs-steep-rise` findings.
   - Check part budget (`<= 25` prop, `<= 100` hero, `<= 250` structure; above `250`, split or switch to `MeshPart`).
5. **Write, push & inspect visually**:
   - Write `.model.json` under a mapped folder (`src/workspace/...`) with `model_build` (`write: true`).
   - Run `/rgblox:push` (or `/push` in Antigravity) after user approval, then verify silhouette and lighting from multiple angles with Studio's `screen_capture`.
