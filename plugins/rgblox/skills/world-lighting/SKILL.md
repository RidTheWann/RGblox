---
name: world-lighting
description: Craft Roblox lighting, skybox, atmosphere, post-processing effects (Bloom, ColorCorrection, DepthOfField, SunRays), and particle/beam/trail VFX in `.model.json` or Lighting configuration. Use when setting scene mood, time of day, fog, weather, environmental FX, or optimizing lighting contrast. Not for 3D geometry modeling (`rgblox:modeling-3d`) or 2D HUDs (`rgblox:ui`).
allowed-tools: mcp__plugin_rgblox_rgblox__model_build mcp__plugin_rgblox_rgblox__project_inspect Read Glob
---

# World Lighting, Atmosphere & VFX

Lighting and atmosphere transform simple geometry into polished scenes. Apply changes declaratively under `Lighting` in `default.project.json` or via `.model.json` files so every preset is version-controlled in git.

## Workflow

1. **Pick a mood preset** from `references/presets.md` (Golden Hour, Cyberpunk Neon, Stylized Daytime, Cozy Indoor, Horror Fog) or tune from one.
2. **Layer from global to local**:
   - **`Lighting` service properties**: `ClockTime`, `Brightness`, `Ambient`, `OutdoorAmbient`, `EnvironmentDiffuseScale` (`0.5–1.0` for PBR reflections), `EnvironmentSpecularScale`, `GlobalShadows`, `ShadowSoftness`, `ExposureCompensation`.
   - **`Atmosphere`** (prefer over legacy `FogStart`/`FogEnd`): `Density`, `Offset`, `Color`, `Decay`, `Glare`, `Haze`.
   - **`Sky`**: skybox textures, `StarCount`, `SunAngularSize`, `MoonAngularSize`.
   - **Post-FX** (restraint is key): `BloomEffect` (`Threshold >= 0.9` so only Neon/bright highlights glow), `ColorCorrectionEffect` (subtle contrast/saturation), `SunRaysEffect`, optional `DepthOfFieldEffect` (keep `NearIntensity: 0` during fast action).
   - **Local practical lights & VFX**: `PointLight` / `SpotLight` / `SurfaceLight` inside lantern/fixture parts (`Shadows: true` only on hero lights to save GPU), plus `ParticleEmitter`, `Beam`, or `Trail` with `NumberSequence` / `ColorSequence`.
3. **Verify contrast and readability**: push (`studio_push`) and inspect with `screen_capture` across bright and shadowed zones; make sure gameplay paths and players stay readable.
