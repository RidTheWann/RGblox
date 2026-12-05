---
name: world-lighting
description: Configure AAA Roblox Studio Lighting (LightingStyle, Atmosphere, Sky, Clouds, PostFX, global wind), smooth procedural Workspace.Terrain, sightlines, biomes, and world layouts via `world_build` (10 biomes, 8 lighting moods, 10-rule World QA) and `model_build`. Use when setting up atmosphere, day/night cycles, horror ambiance, world composition, terrain, or visual mood tuning. Not for standalone single-prop geometry (`rgblox:modeling-3d`), ScreenGui layout (`rgblox:ui`), or particle effects and weather VFX (`rgblox:vfx`).
allowed-tools: mcp__plugin_rgblox_rgblox__world_build mcp__plugin_rgblox_rgblox__model_build mcp__plugin_rgblox_rgblox__project_inspect Read Glob
---

# AAA World Building, Lighting & Terrain

Use `world_build` to compose full multi-zone worlds, lighting/atmosphere/Clouds rigs, and chunked `Workspace.Terrain` Luau generators (`format: "auto"` gives `.model.json` in native and Rojo projects and `--!strict` Luau in Script Sync projects).

## Workflow

1. **Adapt & inspect (`project_inspect`)**: keep `format: "auto"` so `.model.json` is emitted in native and Rojo projects and `--!strict` Luau builders in Script Sync projects (terrain generators and lighting appliers are always Luau).
2. **Global Lighting & Clouds (`world_build` `mode: "lighting"` or `"presets"`)**: pick from 8 lighting presets (`golden-hour`, `cyberpunk-night`, `stylized-day`, `horror-fog`, `cozy-dusk`, `arctic-crisp`, `volcanic-ember`, `glam-pastel`) with paired `Atmosphere`, `Sky`, `Clouds`, `BloomEffect`, `ColorCorrectionEffect`, `SunRaysEffect`, and optional `DepthOfFieldEffect` (`references/presets.md`). Each mood sets `LightingStyle` (`Realistic`, or `Soft` for flat stylized looks), `PrioritizeLightingQuality` and `Workspace.GlobalWind`, which bends grass and clouds and the weather VFX that follow it. `Lighting.Technology` is deprecated and cannot be set from scripts: RGblox never writes it, and QA flags it in old files.
3. **World Layout & Procedural Terrain (`world_build` `mode: "build"`)**: choose from 10 biomes (`tropical-island`, `cyber-city-hub`, `japanese-sanctuary`, `haunted-manor-grounds`, `tactical-arena`, `fashion-plaza`, `desert-canyon`, `snowy-peaks`, `volcanic-crater`, `enchanted-forest`) or custom `zones` enforcing the 10–30s sightline rule to a Hero landmark, spawn clearance (`>= 10` studs), `ModelStreamingMode: "Atomic"` on zoned buildings, and `emit_terrain: true` (`references/world-building-and-terrain.md`). The terrain generator writes smooth 4-stud voxels in chunks with `WriteVoxels` and clears only its own box, never the whole map.
4. **Local practical lights & 10-Rule World QA**: keep shadow-casting lights (`Shadows: true`) `<= 10` across the world (`Shadows: false` on secondary fill/catenary bulbs) and fix any `missing-spawn`, `missing-landmark`, `zone-overlap`, `spawn-clutter`, `missing-atmosphere`, `shadow-light-overload`, `excessive-world-parts`, `missing-streaming-mode`, `shadow-softness-ignored` (ShadowSoftness needs `LightingStyle = Realistic`) or `deprecated-lighting-technology` issues until World QA reaches grade `A`.
5. **Verify contrast and readability**: push (`studio_push`) and inspect with `screen_capture` across bright and shadowed zones; make sure gameplay paths, SpawnLocation, and Hero landmarks stay readable.
