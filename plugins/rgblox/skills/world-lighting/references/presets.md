# AAA Lighting, Clouds & Atmosphere Presets (`world_build`)

Call `world_build` with `mode: "presets"` to retrieve live JSON values for all **11 lighting moods** and **10 biome kits**, or `mode: "lighting"` to generate both a Rojo-compatible LightingRig tree and a `--!strict` Luau applier script (`Clouds`, `Atmosphere`, `Sky`, `PostFX`). For terrain, zoning, and sightlines see `world-building-and-terrain.md`.

## All 11 Mood Matrix (Quick Comparison)

| Mood | `ClockTime` | `Brightness` | `AtmoDensity` | `CloudCover` | Best Genre / Biome |
| --- | --- | --- | --- | --- | --- |
| `golden-hour` | `17.4` | `2.4` | `0.32` | `0.45` | `tropical-island`, adventure lobbies |
| `cyberpunk-night` | `22.5` | `0.9` | `0.42` | `0.55` | `cyber-city-hub`, neon simulators |
| `stylized-day` | `13.5` | `2.2` | `0.22` | `0.38` | `tactical-arena`, obbies, tycoons |
| `horror-fog` | `1.5` | `0.45` | `0.58` | `0.82` | `haunted-manor-grounds`, survival |
| `cozy-dusk` | `18.2` | `1.8` | `0.34` | `0.50` | `japanese-sanctuary`, café/RPG |
| `arctic-crisp` | `10.5` | `2.5` | `0.26` | `0.30` | Snow peaks, glacier obbies |
| `volcanic-ember` | `19.6` | `1.4` | `0.46` | `0.72` | Boss arenas, caldera raids |
| `glam-pastel` | `15.2` | `2.3` | `0.24` | `0.35` | `fashion-plaza`, Dress-to-Impress hubs |
| `lookdev-stage` | `14.8` | `3` | `0.08` | `0` | Judging PBR materials and meshes under neutral light |
| `cinematic-day` | `15.9` | `3` | `0.30` | `0.35` | Trailers, showcase shots, hero assets by day |
| `moody-night` | `0.5` | `0.6` | `0.45` | `0.60` | Torch-lit dungeons, night showcases |

The last three (ADR-035) use `LightingStyle` `Realistic` with `PrioritizeLightingQuality`; how they look in Studio is
unverified until checked there.

## 1. Golden Hour Adventure

```json
{
  "Lighting": {
    "ClockTime": 17.4,
    "Brightness": 2.4,
    "Ambient": { "Color3": [0.28, 0.24, 0.26] },
    "OutdoorAmbient": { "Color3": [0.46, 0.36, 0.32] },
    "EnvironmentDiffuseScale": 0.75,
    "EnvironmentSpecularScale": 0.9,
    "GlobalShadows": true,
    "ShadowSoftness": 0.25,
    "ExposureCompensation": 0.1
  },
  "Atmosphere": {
    "className": "Atmosphere",
    "properties": {
      "Density": 0.32,
      "Offset": 0.15,
      "Color": { "Color3": [0.85, 0.68, 0.56] },
      "Decay": { "Color3": [0.92, 0.58, 0.38] },
      "Glare": 0.35,
      "Haze": 1.6
    }
  },
  "SunRays": {
    "className": "SunRaysEffect",
    "properties": { "Enabled": true, "Intensity": 0.14, "Spread": 0.45 }
  },
  "Bloom": {
    "className": "BloomEffect",
    "properties": { "Enabled": true, "Intensity": 0.35, "Size": 22, "Threshold": 0.95 }
  }
}
```

## 2. Cyberpunk Night Neon

```json
{
  "Lighting": {
    "ClockTime": 22.5,
    "Brightness": 0.9,
    "Ambient": { "Color3": [0.1, 0.12, 0.2] },
    "OutdoorAmbient": { "Color3": [0.14, 0.16, 0.28] },
    "EnvironmentDiffuseScale": 0.5,
    "EnvironmentSpecularScale": 1.0,
    "GlobalShadows": true,
    "ShadowSoftness": 0.15,
    "ExposureCompensation": 0.2
  },
  "Atmosphere": {
    "className": "Atmosphere",
    "properties": {
      "Density": 0.42,
      "Offset": 0.0,
      "Color": { "Color3": [0.14, 0.18, 0.34] },
      "Decay": { "Color3": [0.35, 0.12, 0.45] },
      "Glare": 0.1,
      "Haze": 2.4
    }
  },
  "Bloom": {
    "className": "BloomEffect",
    "properties": { "Enabled": true, "Intensity": 0.6, "Size": 22, "Threshold": 0.9 }
  },
  "ColorCorrection": {
    "className": "ColorCorrectionEffect",
    "properties": { "Enabled": true, "Contrast": 0.12, "Saturation": 0.18 }
  }
}
```

## 3. Stylized Daytime (Obby / Simulator)

```json
{
  "Lighting": {
    "ClockTime": 13.5,
    "Brightness": 2.2,
    "Ambient": { "Color3": [0.35, 0.38, 0.44] },
    "OutdoorAmbient": { "Color3": [0.55, 0.6, 0.68] },
    "EnvironmentDiffuseScale": 0.85,
    "EnvironmentSpecularScale": 0.6,
    "GlobalShadows": true,
    "ShadowSoftness": 0.35,
    "ExposureCompensation": 0.05
  },
  "Atmosphere": {
    "className": "Atmosphere",
    "properties": {
      "Density": 0.22,
      "Offset": 0.25,
      "Color": { "Color3": [0.76, 0.86, 0.98] },
      "Decay": { "Color3": [0.65, 0.78, 0.95] },
      "Glare": 0.15,
      "Haze": 1.1
    }
  }
}
```
