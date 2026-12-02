---
name: modeling-3d
description: Design and build production-grade 3D models, props, buildings, vehicles, weapons, and trending Roblox genre kits using RGblox's `model_build` engine (13 primitives incl. wedge/pillar/tree/fence/light_fixture, 8 genre templates, 8 style palettes, mirror/radial/repeat, PBR SurfaceAppearance, Future-lighting spatial QA, `.model.json` or `--!strict` Luau output) or Studio's AI/CSG tools. Use when creating, editing, scaling, or QA-checking 3D objects or structures. Not for 2D ScreenGui layouts (`rgblox:ui`) or Creator Store moderation/licensing rules (`rgblox:assets`).
allowed-tools: mcp__plugin_rgblox_rgblox__model_build mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__studio_diff Read Glob
---

# Precision 3D Modeling Workflow

Follow this pipeline for every 3D request:

1. **Adapt to project structure (`project_inspect`)**: keep `format: "auto"` (or explicit `"luau"` / `"model.json"`). Use Rojo `.model.json` workflows only when the project uses Rojo; non-Rojo projects work natively or with emitted `--!strict` Luau builders.
2. **Clarify, pick style & scale to R15**: establish silhouette, genre palette (`anime`, `horror`, `cozy`, `tactical`, `cyberpunk`, `simulator`, `glam`, `fantasy`), and stud dimensions (`references/proportions-and-pbr.md`).
   - R15 avatar: `5.5` studs tall, `2` studs wide. Doors >= `4 x 7` studs, stair rise <= `1.2` studs, ceilings ~`10` studs.
3. **Choose the best build path**:
   - **Trending Kits & Parametric Builds**: use `model_build` with `template` (`horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`) + `style`, or custom 13-primitive blueprints (`references/blueprints.md`).
   - **Organic/Sculpted Hero Meshes**: use Studio's `generate_mesh` / `generate_procedural_model` + `wait_job_finished` (guard asks), then wrap with `SurfaceAppearance` PBR and `MeshPart` fidelity settings.
   - **Boolean Cuts / Custom Holes**: use Studio's `GeometryService` (`SubtractAsync`/`UnionAsync`) in `execute_luau` only when segmented parts cannot represent the silhouette, then audit/pull.
4. **Detail & Future-lighting pass (Macro -> Meso -> Micro)**:
   - **Macro**: primary bounding volume and recognizable silhouette from 50+ studs away.
   - **Meso**: structural trim, pillars, wedges, handrails, fences, roof overhangs, recessed windows, wheels/spokes.
   - **Micro**: `SurfaceAppearance` PBR maps, `MaterialVariant`, `light_fixture` (volumetric `Beam` shafts + shadow-casting limits), `Highlight`, `ProximityPrompt`, `Smoke`.
5. **Spatial QA gate (before writing or pushing)**:
   - Run `model_build` dry-run (`write: false`, or `mode: "inspect"` on an existing `.model.json`).
   - Fix **all** `z-fighting`, `floating-part`, `size-out-of-bounds`, `non-orthonormal-cframe`, `door-too-small-for-r15`, `stairs-steep-rise`, `shadow-light-overload` (`> 6` shadow lights), and `excessive-neon-bloom` (`> 20` Neon parts).
   - Check part budget (`<= 25` prop, `<= 100` hero, `<= 250` structure; above `250`, split or switch to `MeshPart`).
6. **Write, push & inspect visually**:
   - Write under a mapped folder (`src/workspace/...` or `src/shared/...Builder.luau`) with `model_build` (`write: true`).
   - Run `/rgblox:push` (or `/push` in Antigravity) after user approval, then verify silhouette and lighting with `screen_capture`.
