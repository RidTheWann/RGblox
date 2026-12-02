# Lighting & Atmosphere Presets

Apply these under `Lighting` in `default.project.json` (`$properties` + child `.model.json` files).

## 1. Golden Hour Adventure

```json
{
  "Lighting": {
    "ClockTime": 17.4,
    "Brightness": 2.4,
    "Ambient": { "Color3": [0.28, 0.24, 0.26] },
    "OutdoorAmbient": { "Color3": [0.46, 0.36, 0.32] },
    "ColorShift_Top": { "Color3": [1.0, 0.78, 0.56] },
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
    "properties": { "Enabled": true, "Intensity": 0.35, "Size": 20, "Threshold": 0.95 }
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
    "properties": { "Enabled": true, "Intensity": 0.65, "Size": 28, "Threshold": 0.9 }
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
