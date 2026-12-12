import { isPlainObject } from "../util/json.ts";
import { emitLuauBuilder } from "./luau-emit.ts";
import { scopeRojoRefs } from "./refs.ts";
import { implicitEnums } from "./seq.ts";
import {
  analyzeModel3d,
  compileModel3d,
  obbToAabb,
  parseColor,
  type Mat3,
  type Model3dBlueprint,
  type Model3dStyleName,
  type Model3dTemplateName,
  type RojoModelNode,
  type Vec3,
} from "./model3d.ts";

export type LightingMood =
  | "golden-hour"
  | "cyberpunk-night"
  | "stylized-day"
  | "horror-fog"
  | "cozy-dusk"
  | "arctic-crisp"
  | "volcanic-ember"
  | "glam-pastel"
  | "lookdev-stage"
  | "cinematic-day"
  | "moody-night";

export type WorldBiomeName =
  | "tropical-island"
  | "cyber-city-hub"
  | "japanese-sanctuary"
  | "haunted-manor-grounds"
  | "tactical-arena"
  | "fashion-plaza"
  | "desert-canyon"
  | "snowy-peaks"
  | "volcanic-crater"
  | "enchanted-forest";

export const WORLD_BIOMES: readonly WorldBiomeName[] = [
  "tropical-island",
  "cyber-city-hub",
  "japanese-sanctuary",
  "haunted-manor-grounds",
  "tactical-arena",
  "fashion-plaza",
  "desert-canyon",
  "snowy-peaks",
  "volcanic-crater",
  "enchanted-forest",
] as const;

export interface LightingMoodSpec {
  clockTime: number;
  brightness: number;
  ambient: string;
  outdoorAmbient: string;
  envDiffuse: number;
  envSpecular: number;
  shadowSoftness: number;
  exposure: number;
  atmoDensity: number;
  atmoOffset: number;
  atmoColor: string;
  atmoDecay: string;
  atmoGlare: number;
  atmoHaze: number;
  cloudCover: number;
  cloudDensity: number;
  cloudColor: string;
  bloomIntensity: number;
  bloomThreshold: number;
  ccContrast: number;
  ccSaturation: number;
  ccTint: string;
  sunRaysIntensity: number;
  dofFarIntensity?: number;
  /** Lighting.LightingStyle: Realistic (soft shadows, depth) or Soft (flat, stylized). Replaces the deprecated Technology. */
  style: "Realistic" | "Soft";
  /** Lighting.PrioritizeLightingQuality: keep shadows and shading before view distance as quality drops. */
  prioritizeQuality: boolean;
  /** Workspace.GlobalWind (studs/s): drives clouds, terrain grass and particles with WindAffectsDrag. */
  wind: Vec3;
}

export const LIGHTING_PRESETS: Record<LightingMood, LightingMoodSpec> = {
  "golden-hour": {
    clockTime: 17.4,
    brightness: 2.4,
    ambient: "#473D42",
    outdoorAmbient: "#755C52",
    envDiffuse: 0.75,
    envSpecular: 0.9,
    shadowSoftness: 0.25,
    exposure: 0.1,
    atmoDensity: 0.32,
    atmoOffset: 0.15,
    atmoColor: "#D9AD8F",
    atmoDecay: "#EB9461",
    atmoGlare: 0.35,
    atmoHaze: 1.6,
    cloudCover: 0.45,
    cloudDensity: 0.65,
    cloudColor: "#FFE4C4",
    bloomIntensity: 0.35,
    bloomThreshold: 0.95,
    ccContrast: 0.06,
    ccSaturation: 0.12,
    ccTint: "#FFF7ED",
    sunRaysIntensity: 0.14,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [6, 0, 3],
  },
  "cyberpunk-night": {
    clockTime: 22.5,
    brightness: 0.9,
    ambient: "#1A1F33",
    outdoorAmbient: "#242947",
    envDiffuse: 0.5,
    envSpecular: 1.0,
    shadowSoftness: 0.15,
    exposure: 0.2,
    atmoDensity: 0.42,
    atmoOffset: 0.0,
    atmoColor: "#242E57",
    atmoDecay: "#591F73",
    atmoGlare: 0.1,
    atmoHaze: 2.4,
    cloudCover: 0.55,
    cloudDensity: 0.75,
    cloudColor: "#312E81",
    bloomIntensity: 0.6,
    bloomThreshold: 0.9,
    ccContrast: 0.12,
    ccSaturation: 0.18,
    ccTint: "#E0E7FF",
    sunRaysIntensity: 0.04,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [3, 0, 1],
  },
  "stylized-day": {
    clockTime: 13.5,
    brightness: 2.2,
    ambient: "#596170",
    outdoorAmbient: "#8C99AD",
    envDiffuse: 0.85,
    envSpecular: 0.6,
    shadowSoftness: 0.35,
    exposure: 0.05,
    atmoDensity: 0.22,
    atmoOffset: 0.25,
    atmoColor: "#C2DBFA",
    atmoDecay: "#A6C7F2",
    atmoGlare: 0.15,
    atmoHaze: 1.1,
    cloudCover: 0.38,
    cloudDensity: 0.55,
    cloudColor: "#FFFFFF",
    bloomIntensity: 0.22,
    bloomThreshold: 1.0,
    ccContrast: 0.04,
    ccSaturation: 0.1,
    ccTint: "#FFFFFF",
    sunRaysIntensity: 0.08,
    style: "Soft",
    prioritizeQuality: false,
    wind: [8, 0, 4],
  },
  "horror-fog": {
    clockTime: 1.5,
    brightness: 0.45,
    ambient: "#17171A",
    outdoorAmbient: "#22242A",
    envDiffuse: 0.35,
    envSpecular: 0.7,
    shadowSoftness: 0.1,
    exposure: -0.15,
    atmoDensity: 0.58,
    atmoOffset: 0.0,
    atmoColor: "#27272A",
    atmoDecay: "#18181B",
    atmoGlare: 0.05,
    atmoHaze: 3.4,
    cloudCover: 0.82,
    cloudDensity: 0.85,
    cloudColor: "#3F3F46",
    bloomIntensity: 0.3,
    bloomThreshold: 0.95,
    ccContrast: 0.16,
    ccSaturation: -0.22,
    ccTint: "#CBD5E1",
    sunRaysIntensity: 0.02,
    dofFarIntensity: 0.25,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [2, 0, -1],
  },
  "cozy-dusk": {
    clockTime: 18.2,
    brightness: 1.8,
    ambient: "#3D314A",
    outdoorAmbient: "#6B526E",
    envDiffuse: 0.7,
    envSpecular: 0.8,
    shadowSoftness: 0.3,
    exposure: 0.12,
    atmoDensity: 0.34,
    atmoOffset: 0.12,
    atmoColor: "#F9A8D4",
    atmoDecay: "#7C3AED",
    atmoGlare: 0.25,
    atmoHaze: 1.7,
    cloudCover: 0.5,
    cloudDensity: 0.6,
    cloudColor: "#FBCFE8",
    bloomIntensity: 0.38,
    bloomThreshold: 0.92,
    ccContrast: 0.05,
    ccSaturation: 0.14,
    ccTint: "#FDF2F8",
    sunRaysIntensity: 0.12,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [3, 0, 2],
  },
  "arctic-crisp": {
    clockTime: 10.5,
    brightness: 2.5,
    ambient: "#5C768D",
    outdoorAmbient: "#94B3CC",
    envDiffuse: 0.9,
    envSpecular: 0.85,
    shadowSoftness: 0.4,
    exposure: 0.05,
    atmoDensity: 0.26,
    atmoOffset: 0.2,
    atmoColor: "#E0F2FE",
    atmoDecay: "#93C5FD",
    atmoGlare: 0.2,
    atmoHaze: 1.3,
    cloudCover: 0.3,
    cloudDensity: 0.45,
    cloudColor: "#F0F9FF",
    bloomIntensity: 0.28,
    bloomThreshold: 1.0,
    ccContrast: 0.05,
    ccSaturation: 0.04,
    ccTint: "#F0F9FF",
    sunRaysIntensity: 0.1,
    style: "Realistic",
    prioritizeQuality: false,
    wind: [14, 0, -6],
  },
  "volcanic-ember": {
    clockTime: 19.6,
    brightness: 1.4,
    ambient: "#3B1D14",
    outdoorAmbient: "#5E2A1A",
    envDiffuse: 0.55,
    envSpecular: 0.85,
    shadowSoftness: 0.2,
    exposure: 0.05,
    atmoDensity: 0.46,
    atmoOffset: 0.05,
    atmoColor: "#EA580C",
    atmoDecay: "#7F1D1D",
    atmoGlare: 0.3,
    atmoHaze: 2.8,
    cloudCover: 0.72,
    cloudDensity: 0.8,
    cloudColor: "#7C2D12",
    bloomIntensity: 0.52,
    bloomThreshold: 0.9,
    ccContrast: 0.14,
    ccSaturation: 0.15,
    ccTint: "#FFEDD5",
    sunRaysIntensity: 0.08,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [5, 0, 5],
  },
  "glam-pastel": {
    clockTime: 15.2,
    brightness: 2.3,
    ambient: "#6D546E",
    outdoorAmbient: "#A888A8",
    envDiffuse: 0.85,
    envSpecular: 0.95,
    shadowSoftness: 0.35,
    exposure: 0.12,
    atmoDensity: 0.24,
    atmoOffset: 0.2,
    atmoColor: "#FBCFE8",
    atmoDecay: "#F9A8D4",
    atmoGlare: 0.22,
    atmoHaze: 1.2,
    cloudCover: 0.35,
    cloudDensity: 0.45,
    cloudColor: "#FFF1F2",
    bloomIntensity: 0.32,
    bloomThreshold: 0.95,
    ccContrast: 0.03,
    ccSaturation: 0.12,
    ccTint: "#FFF1F2",
    sunRaysIntensity: 0.1,
    style: "Soft",
    prioritizeQuality: false,
    wind: [2, 0, 1],
  },
  // ADR-035: presenting PBR meshes. A neutral studio to judge materials (no colour grade, clear air, a 45-degree
  // key), then two graded moods for showing them in context.
  "lookdev-stage": {
    clockTime: 14.8,
    brightness: 3,
    ambient: "#3A3D42",
    outdoorAmbient: "#80858C",
    envDiffuse: 1,
    envSpecular: 1,
    shadowSoftness: 0.2,
    exposure: 0,
    atmoDensity: 0.08,
    atmoOffset: 0.3,
    atmoColor: "#C8CCD2",
    atmoDecay: "#B4BAC2",
    atmoGlare: 0,
    atmoHaze: 0.3,
    cloudCover: 0,
    cloudDensity: 0,
    cloudColor: "#FFFFFF",
    bloomIntensity: 0.1,
    bloomThreshold: 1.3,
    ccContrast: 0,
    ccSaturation: 0,
    ccTint: "#FFFFFF",
    sunRaysIntensity: 0,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [0, 0, 0],
  },
  "cinematic-day": {
    clockTime: 15.9,
    brightness: 3,
    ambient: "#3B4250",
    outdoorAmbient: "#7A8494",
    envDiffuse: 0.8,
    envSpecular: 1,
    shadowSoftness: 0.15,
    exposure: 0,
    atmoDensity: 0.3,
    atmoOffset: 0.2,
    atmoColor: "#C7D3E0",
    atmoDecay: "#9FB3C8",
    atmoGlare: 0.25,
    atmoHaze: 1.4,
    cloudCover: 0.35,
    cloudDensity: 0.6,
    cloudColor: "#FFFFFF",
    bloomIntensity: 0.25,
    bloomThreshold: 1.05,
    ccContrast: 0.1,
    ccSaturation: 0.05,
    ccTint: "#FFF6EA",
    sunRaysIntensity: 0.12,
    dofFarIntensity: 0.08,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [5, 0, 2],
  },
  "moody-night": {
    clockTime: 0.5,
    brightness: 0.6,
    ambient: "#14161F",
    outdoorAmbient: "#1E2433",
    envDiffuse: 0.35,
    envSpecular: 0.8,
    shadowSoftness: 0.12,
    exposure: 0.1,
    atmoDensity: 0.45,
    atmoOffset: 0,
    atmoColor: "#1B2333",
    atmoDecay: "#0E1320",
    atmoGlare: 0,
    atmoHaze: 2.2,
    cloudCover: 0.6,
    cloudDensity: 0.8,
    cloudColor: "#2A3142",
    bloomIntensity: 0.45,
    bloomThreshold: 0.92,
    ccContrast: 0.14,
    ccSaturation: -0.08,
    ccTint: "#D6E2FF",
    sunRaysIntensity: 0.02,
    dofFarIntensity: 0.12,
    style: "Realistic",
    prioritizeQuality: true,
    wind: [2, 0, 1],
  },
};

export interface CompiledLightingRig {
  mood: LightingMood;
  lightingProps: Record<string, unknown>;
  children: RojoModelNode[];
  luauApplier: string;
}

export function compileLightingRig(moodName: LightingMood = "golden-hour", overrides?: Partial<LightingMoodSpec>): CompiledLightingRig {
  const mood = LIGHTING_PRESETS[moodName] ? moodName : "golden-hour";
  const spec: LightingMoodSpec = { ...LIGHTING_PRESETS[mood], ...(overrides ?? {}) };

  // ADR-015: Lighting.Technology is deprecated, non-scriptable and Studio-only; LightingStyle and
  // PrioritizeLightingQuality replace it. ShadowSoftness only applies with LightingStyle = Realistic.
  const lightingProps: Record<string, unknown> = {
    LightingStyle: spec.style,
    PrioritizeLightingQuality: spec.prioritizeQuality,
    ClockTime: spec.clockTime,
    Brightness: spec.brightness,
    Ambient: { Color3: parseColor(spec.ambient) },
    OutdoorAmbient: { Color3: parseColor(spec.outdoorAmbient) },
    EnvironmentDiffuseScale: spec.envDiffuse,
    EnvironmentSpecularScale: spec.envSpecular,
    GlobalShadows: true,
    ...(spec.style === "Realistic" ? { ShadowSoftness: spec.shadowSoftness } : {}),
    ExposureCompensation: spec.exposure,
  };

  const children: RojoModelNode[] = [
    {
      name: "Atmosphere",
      className: "Atmosphere",
      properties: {
        Density: spec.atmoDensity,
        Offset: spec.atmoOffset,
        Color: { Color3: parseColor(spec.atmoColor) },
        Decay: { Color3: parseColor(spec.atmoDecay) },
        Glare: spec.atmoGlare,
        Haze: spec.atmoHaze,
      },
    },
    {
      name: "Sky",
      className: "Sky",
      properties: {
        CelestialBodiesShown: true,
        StarCount: mood === "cyberpunk-night" || mood === "horror-fog" || mood === "moody-night" ? 3000 : 1200,
        SunAngularSize: 18,
        MoonAngularSize: 11,
      },
    },
    {
      name: "Clouds",
      className: "Clouds",
      properties: {
        Enabled: true,
        Cover: spec.cloudCover,
        Density: spec.cloudDensity,
        Color: { Color3: parseColor(spec.cloudColor) },
      },
    },
    {
      name: "Bloom",
      className: "BloomEffect",
      properties: {
        Enabled: true,
        Intensity: spec.bloomIntensity,
        Size: 22,
        Threshold: spec.bloomThreshold,
      },
    },
    {
      name: "ColorCorrection",
      className: "ColorCorrectionEffect",
      properties: {
        Enabled: true,
        Contrast: spec.ccContrast,
        Saturation: spec.ccSaturation,
        TintColor: { Color3: parseColor(spec.ccTint) },
      },
    },
    {
      name: "SunRays",
      className: "SunRaysEffect",
      properties: {
        Enabled: true,
        Intensity: spec.sunRaysIntensity,
        Spread: 0.45,
      },
    },
  ];

  if (spec.dofFarIntensity !== undefined) {
    children.push({
      name: "DepthOfField",
      className: "DepthOfFieldEffect",
      properties: {
        Enabled: true,
        FarIntensity: spec.dofFarIntensity,
        FocusDistance: 45,
        InFocusRadius: 30,
        NearIntensity: 0,
      },
    });
  }

  const lightingFolder: RojoModelNode = { name: "LightingEffects", className: "Folder", children };
  const fxBuilder = emitLuauBuilder(lightingFolder, `Lighting effects builder (${mood})`);
  const luauApplier = [
    "--!strict",
    `-- Auto-generated by RGblox world_build (${mood} lighting: LightingStyle ${spec.style}, wind, Atmosphere/Clouds/PostFX).`,
    'local Lighting = game:GetService("Lighting")',
    'local Workspace = game:GetService("Workspace")',
    "",
    `Lighting.LightingStyle = Enum.LightingStyle.${spec.style}`,
    `Lighting.PrioritizeLightingQuality = ${spec.prioritizeQuality}`,
    `Workspace.GlobalWind = Vector3.new(${spec.wind.join(", ")})`,
    `Lighting.ClockTime = ${spec.clockTime}`,
    `Lighting.Brightness = ${spec.brightness}`,
    `Lighting.Ambient = Color3.new(${parseColor(spec.ambient).join(", ")})`,
    `Lighting.OutdoorAmbient = Color3.new(${parseColor(spec.outdoorAmbient).join(", ")})`,
    `Lighting.EnvironmentDiffuseScale = ${spec.envDiffuse}`,
    `Lighting.EnvironmentSpecularScale = ${spec.envSpecular}`,
    "Lighting.GlobalShadows = true",
    ...(spec.style === "Realistic" ? [`Lighting.ShadowSoftness = ${spec.shadowSoftness}`] : []),
    `Lighting.ExposureCompensation = ${spec.exposure}`,
    "",
    `local buildEffects = (function()\n${fxBuilder.replace(/^--!strict\n/, "")}\nend)()`,
    "local fxContainer = buildEffects(Lighting)",
    'local clouds = fxContainer:FindFirstChild("Clouds")',
    "if clouds and Workspace:FindFirstChildOfClass(\"Terrain\") then",
    "\tclouds.Parent = Workspace.Terrain",
    "end",
    "for _, child in ipairs(fxContainer:GetChildren()) do",
    "\tchild.Parent = Lighting",
    "end",
    "fxContainer:Destroy()",
    "",
  ].join("\n");

  return { mood, lightingProps, children, luauApplier };
}

export interface TerrainGenOptions {
  biome?: WorldBiomeName;
  size?: number;
  seed?: number;
  waterLevel?: number;
}

/** Terrain materials Roblox documents (creator docs `parts/terrain.md`), plus Water and Air. */
export const TERRAIN_MATERIALS: readonly string[] = [
  "Asphalt", "Basalt", "Brick", "Cobblestone", "Concrete", "CrackedLava", "Glacier", "Grass", "Ground", "Ice", "LeafyGrass",
  "Limestone", "Mud", "Pavement", "Rock", "Salt", "Sand", "Sandstone", "Slate", "Snow", "WoodPlanks", "Water", "Air",
];

export type TerrainMode = "island" | "hills" | "plaza" | "canyon" | "peaks" | "crater";

/** How a biome's terrain is shaped and painted (ADR-015). Heights are studs; slope is rise per stud. */
export interface TerrainProfile {
  mode: TerrainMode;
  /** Relief height above the level centre. */
  amp: number;
  /** Base noise frequency (cycles per stud) and octaves of fractal noise. */
  freq: number;
  octaves: number;
  /** Fraction of the half-size kept level around the centre for the spawn and the zones. */
  flat: number;
  /** Top of the level centre. */
  base: number;
  water?: { level: number; color: string; transparency: number; waveSize: number; waveSpeed: number };
  /** flat: level centre; low/mid/high/peak: bands by surface height; slope: steep faces; under: below the surface. */
  materials: { flat: string; low: string; mid: string; high: string; peak: string; slope: string; under: string };
  bands: { low: number; high: number; peak: number };
  slope: number;
  /** Terrain:SetMaterialColor per material. */
  colors: Record<string, string>;
  /** Terrain.GrassLength; grass decoration only renders on Grass. Omit for no decoration. */
  grass?: number;
}

export const TERRAIN_PROFILES: Record<WorldBiomeName, TerrainProfile> = {
  "tropical-island": {
    mode: "island", amp: 26, freq: 0.011, octaves: 4, flat: 0.62, base: -1,
    water: { level: -4, color: "#0EA5E9", transparency: 0.85, waveSize: 0.25, waveSpeed: 8 },
    materials: { flat: "Grass", low: "Sand", mid: "Grass", high: "Rock", peak: "Rock", slope: "Rock", under: "Ground" },
    bands: { low: -1.5, high: 12, peak: 20 }, slope: 0.9,
    colors: { Grass: "#6BB34A", Sand: "#E8D3A2", Rock: "#8C8A84", Ground: "#6E5A43" }, grass: 0.6,
  },
  "cyber-city-hub": {
    mode: "plaza", amp: 10, freq: 0.02, octaves: 3, flat: 0.66, base: -2,
    materials: { flat: "Pavement", low: "Concrete", mid: "Asphalt", high: "Slate", peak: "Slate", slope: "Concrete", under: "Concrete" },
    bands: { low: -3, high: 4, peak: 8 }, slope: 1.2,
    colors: { Pavement: "#3A3F4B", Concrete: "#4B5160", Asphalt: "#2B2F38", Slate: "#3C4250" },
  },
  "japanese-sanctuary": {
    mode: "hills", amp: 18, freq: 0.014, octaves: 4, flat: 0.62, base: -1,
    water: { level: -4, color: "#38BDF8", transparency: 0.85, waveSize: 0.15, waveSpeed: 6 },
    materials: { flat: "Grass", low: "Ground", mid: "Grass", high: "Slate", peak: "Rock", slope: "Rock", under: "Ground" },
    bands: { low: -2, high: 12, peak: 18 }, slope: 0.85,
    colors: { Grass: "#7FA650", Ground: "#5E4B3A", Slate: "#5D6470", Rock: "#7C7A76" }, grass: 0.45,
  },
  "haunted-manor-grounds": {
    mode: "hills", amp: 16, freq: 0.016, octaves: 5, flat: 0.6, base: -1,
    water: { level: -4, color: "#334155", transparency: 0.55, waveSize: 0.05, waveSpeed: 2 },
    materials: { flat: "Ground", low: "Mud", mid: "Grass", high: "Slate", peak: "Rock", slope: "Rock", under: "Mud" },
    bands: { low: -2, high: 10, peak: 16 }, slope: 0.8,
    colors: { Grass: "#3F4A2E", Ground: "#3B342C", Mud: "#2E2822", Slate: "#3A3F47", Rock: "#4A4846" }, grass: 0.8,
  },
  "tactical-arena": {
    mode: "plaza", amp: 8, freq: 0.02, octaves: 3, flat: 0.7, base: -2,
    materials: { flat: "Concrete", low: "Ground", mid: "Ground", high: "Rock", peak: "Rock", slope: "Rock", under: "Ground" },
    bands: { low: -3, high: 4, peak: 7 }, slope: 1,
    colors: { Concrete: "#6B6F73", Ground: "#7A6A55", Rock: "#6E6B66" },
  },
  "fashion-plaza": {
    mode: "plaza", amp: 6, freq: 0.02, octaves: 3, flat: 0.72, base: -2,
    materials: { flat: "Limestone", low: "Grass", mid: "Grass", high: "Limestone", peak: "Limestone", slope: "Limestone", under: "Ground" },
    bands: { low: -3, high: 3, peak: 6 }, slope: 1,
    colors: { Limestone: "#EEE5D8", Grass: "#8CCB6A", Ground: "#A08B72" }, grass: 0.3,
  },
  "desert-canyon": {
    mode: "canyon", amp: 28, freq: 0.012, octaves: 4, flat: 0.6, base: -1,
    materials: { flat: "Sand", low: "Sand", mid: "Sandstone", high: "Sandstone", peak: "Rock", slope: "Sandstone", under: "Sandstone" },
    bands: { low: 1, high: 10, peak: 20 }, slope: 0.7,
    colors: { Sand: "#E8C88E", Sandstone: "#C2703D", Rock: "#9A5A35" },
  },
  "snowy-peaks": {
    mode: "peaks", amp: 40, freq: 0.01, octaves: 5, flat: 0.6, base: -1,
    materials: { flat: "Snow", low: "Snow", mid: "Snow", high: "Glacier", peak: "Ice", slope: "Rock", under: "Rock" },
    bands: { low: -3, high: 16, peak: 28 }, slope: 1,
    colors: { Snow: "#F1F5F9", Glacier: "#BFDBFE", Ice: "#E0F2FE", Rock: "#64748B" },
  },
  "volcanic-crater": {
    mode: "crater", amp: 30, freq: 0.014, octaves: 4, flat: 0.55, base: -1,
    materials: { flat: "Basalt", low: "CrackedLava", mid: "Basalt", high: "Rock", peak: "Basalt", slope: "Rock", under: "Basalt" },
    bands: { low: 0, high: 14, peak: 24 }, slope: 0.8,
    colors: { Basalt: "#3F3F46", CrackedLava: "#EA580C", Rock: "#52525B" },
  },
  "enchanted-forest": {
    mode: "hills", amp: 14, freq: 0.015, octaves: 5, flat: 0.62, base: -1,
    water: { level: -4, color: "#14B8A6", transparency: 0.75, waveSize: 0.1, waveSpeed: 4 },
    materials: { flat: "Grass", low: "Mud", mid: "LeafyGrass", high: "Grass", peak: "Rock", slope: "Rock", under: "Ground" },
    bands: { low: -2, high: 9, peak: 16 }, slope: 0.85,
    colors: { Grass: "#4D7C0F", LeafyGrass: "#3F6212", Mud: "#3B2F2F", Rock: "#57534E", Ground: "#4A3728" }, grass: 0.9,
  },
};

const VOXEL = 4;

/** The box a terrain script owns: it clears this box and writes voxels only inside it. */
export function terrainBox(opts: TerrainGenOptions = {}): { min: Vec3; max: Vec3 } {
  const profile = TERRAIN_PROFILES[opts.biome ?? "tropical-island"];
  const half = Math.max(32, Math.round((opts.size ?? 160) / 2 / VOXEL) * VOXEL);
  const water = opts.waterLevel ?? profile.water?.level ?? profile.base;
  const floor = Math.floor((Math.min(water, profile.base) - 20) / VOXEL) * VOXEL;
  const top = Math.ceil((profile.base + profile.amp + 12) / VOXEL) * VOXEL;
  return { min: [-half, floor, -half], max: [half, top, half] };
}

function luauColor(hex: string): string {
  const [r, g, b] = parseColor(hex);
  return `Color3.fromRGB(${Math.round(r! * 255)}, ${Math.round(g! * 255)}, ${Math.round(b! * 255)})`;
}

/**
 * Smooth voxel terrain (ADR-015): fractal noise heights shaped by the biome's mode, written with Terrain:WriteVoxels at
 * the 4-stud voxel size with fractional occupancy at the surface, in 32x32-column chunks with a yield between them.
 * It clears only its own box (FillBlock with Air), never Terrain:Clear(), which erases all terrain in the place.
 */
export function generateTerrainLuau(opts: TerrainGenOptions = {}): string {
  const biome = opts.biome ?? "tropical-island";
  const p = TERRAIN_PROFILES[biome];
  const box = terrainBox(opts);
  const seed = ((opts.seed ?? 1337) % 10_000) * 0.0131;
  const water = opts.waterLevel ?? p.water?.level;
  const m = p.materials;
  const colorLines = Object.entries(p.colors).map(([mat, hex]) => `terrain:SetMaterialColor(Enum.Material.${mat}, ${luauColor(hex)})`);
  return [
    "--!strict",
    `-- Auto-generated by RGblox world_build: smooth voxel terrain (${biome}), written with WriteVoxels inside its own box.`,
    "-- It clears only that box (never Terrain:Clear(), which would erase all terrain in the place).",
    'local Workspace = game:GetService("Workspace")',
    "local terrain = Workspace.Terrain",
    // Decoration and GrassLength are missing from luau-lsp's Roblox types; an `any` alias keeps --!strict quiet.
    ...(p.grass !== undefined ? ["local terrainAny: any = terrain"] : []),
    "",
    `local MIN = Vector3.new(${box.min.join(", ")})`,
    `local MAX = Vector3.new(${box.max.join(", ")})`,
    `local RES = ${VOXEL}`,
    `local HALF = ${box.max[0]}`,
    `local SEED = ${seed}`,
    `local MODE = "${p.mode}"`,
    `local AMP = ${p.amp}`,
    `local FREQ = ${p.freq}`,
    `local OCTAVES = ${p.octaves}`,
    `local FLAT = ${p.flat}`,
    `local BASE = ${p.base}`,
    `local WATER: number? = ${water === undefined ? "nil" : water}`,
    `local LOW, HIGH, PEAK, SLOPE = ${p.bands.low}, ${p.bands.high}, ${p.bands.peak}, ${p.slope}`,
    `local M_FLAT, M_LOW, M_MID, M_HIGH = Enum.Material.${m.flat}, Enum.Material.${m.low}, Enum.Material.${m.mid}, Enum.Material.${m.high}`,
    `local M_PEAK, M_SLOPE, M_UNDER = Enum.Material.${m.peak}, Enum.Material.${m.slope}, Enum.Material.${m.under}`,
    "",
    "terrain:FillBlock(CFrame.new((MIN + MAX) / 2), MAX - MIN, Enum.Material.Air)",
    ...(p.water
      ? [
          `terrain.WaterColor = ${luauColor(p.water.color)}`,
          `terrain.WaterTransparency = ${p.water.transparency}`,
          `terrain.WaterWaveSize = ${p.water.waveSize}`,
          `terrain.WaterWaveSpeed = ${p.water.waveSpeed}`,
        ]
      : []),
    ...(p.grass !== undefined ? ["terrainAny.Decoration = true", `terrainAny.GrassLength = ${p.grass}`] : []),
    ...colorLines,
    "",
    "local function fbm(x: number, z: number): number",
    "\tlocal total, amp, freq, norm = 0, 1, FREQ, 0",
    "\tfor _ = 1, OCTAVES do",
    "\t\ttotal += math.noise(x * freq + SEED, z * freq - SEED, SEED * 0.5) * amp",
    "\t\tnorm += amp",
    "\t\tamp *= 0.5",
    "\t\tfreq *= 2",
    "\tend",
    "\treturn total / norm",
    "end",
    "",
    "local function heightAt(x: number, z: number): number",
    "\tlocal d = math.sqrt(x * x + z * z) / HALF",
    "\tlocal n = fbm(x, z)",
    "\tlocal h",
    '\tif MODE == "island" then',
    "\t\tlocal fall = math.clamp(1 - d * d, 0, 1)",
    "\t\th = (WATER or BASE) - 6 + fall * (BASE + 6 - (WATER or BASE) + AMP * (0.55 + 0.45 * n))",
    '\telseif MODE == "plaza" then',
    "\t\th = BASE + math.max(0, n) * AMP * math.clamp((d - FLAT) * 3, 0, 1)",
    '\telseif MODE == "canyon" then',
    "\t\tlocal ridge = 1 - math.abs(n)",
    "\t\th = BASE + math.floor(ridge * ridge * AMP / 4) * 4",
    '\telseif MODE == "peaks" then',
    "\t\tlocal ridge = 1 - math.abs(n)",
    "\t\th = BASE + ridge * ridge * AMP * math.clamp(d * 1.4, 0, 1)",
    '\telseif MODE == "crater" then',
    "\t\tlocal rim = math.exp(-((d - 0.8) * (d - 0.8)) / 0.02)",
    "\t\th = BASE + rim * AMP * (0.8 + 0.2 * n) + n * 3",
    "\telse",
    "\t\th = BASE + 1 + n * AMP * 1.8",
    "\tend",
    "\tif d < FLAT + 0.1 then",
    "\t\tlocal k = math.clamp((FLAT + 0.1 - d) / 0.1, 0, 1)",
    "\t\th += (BASE - h) * k",
    "\tend",
    "\treturn math.clamp(h, MIN.Y + RES, MAX.Y - RES)",
    "end",
    "",
    "local function surfaceMaterial(x: number, z: number, h: number): Enum.Material",
    "\tif math.sqrt(x * x + z * z) / HALF < FLAT and math.abs(h - BASE) < 0.5 then",
    "\t\treturn M_FLAT",
    "\tend",
    "\tlocal slope = (math.abs(heightAt(x + RES, z) - heightAt(x - RES, z)) + math.abs(heightAt(x, z + RES) - heightAt(x, z - RES))) / (4 * RES)",
    "\tif slope > SLOPE then",
    "\t\treturn M_SLOPE",
    "\tend",
    "\tif h <= LOW then",
    "\t\treturn M_LOW",
    "\telseif h >= PEAK then",
    "\t\treturn M_PEAK",
    "\telseif h >= HIGH then",
    "\t\treturn M_HIGH",
    "\tend",
    "\treturn M_MID",
    "end",
    "",
    "local CHUNK = 32",
    "local NY = (MAX.Y - MIN.Y) // RES",
    "for cx = MIN.X, MAX.X - RES, CHUNK * RES do",
    "\tfor cz = MIN.Z, MAX.Z - RES, CHUNK * RES do",
    "\t\tlocal nx = math.min(CHUNK, (MAX.X - cx) // RES)",
    "\t\tlocal nz = math.min(CHUNK, (MAX.Z - cz) // RES)",
    "\t\tlocal materials: { { { Enum.Material } } } = {}",
    "\t\tlocal occupancy: { { { number } } } = {}",
    "\t\tfor ix = 1, nx do",
    "\t\t\tlocal x = cx + (ix - 0.5) * RES",
    "\t\t\tlocal mx: { { Enum.Material } } = {}",
    "\t\t\tlocal ox: { { number } } = {}",
    "\t\t\tfor iy = 1, NY do",
    "\t\t\t\tmx[iy] = {}",
    "\t\t\t\tox[iy] = {}",
    "\t\t\tend",
    "\t\t\tfor iz = 1, nz do",
    "\t\t\t\tlocal z = cz + (iz - 0.5) * RES",
    "\t\t\t\tlocal h = heightAt(x, z)",
    "\t\t\t\tlocal surface = surfaceMaterial(x, z, h)",
    "\t\t\t\tfor iy = 1, NY do",
    "\t\t\t\t\tlocal y0 = MIN.Y + (iy - 1) * RES",
    "\t\t\t\t\tlocal solid = math.clamp((h - y0) / RES, 0, 1)",
    "\t\t\t\t\tif solid > 0 then",
    "\t\t\t\t\t\tmx[iy][iz] = if h - y0 > RES * 2 then M_UNDER else surface",
    "\t\t\t\t\t\tox[iy][iz] = solid",
    "\t\t\t\t\telseif WATER and y0 < WATER then",
    "\t\t\t\t\t\tmx[iy][iz] = Enum.Material.Water",
    "\t\t\t\t\t\tox[iy][iz] = math.clamp((WATER - y0) / RES, 0, 1)",
    "\t\t\t\t\telse",
    "\t\t\t\t\t\tmx[iy][iz] = Enum.Material.Air",
    "\t\t\t\t\t\tox[iy][iz] = 0",
    "\t\t\t\t\tend",
    "\t\t\t\tend",
    "\t\t\tend",
    "\t\t\tmaterials[ix] = mx",
    "\t\t\toccupancy[ix] = ox",
    "\t\tend",
    "\t\tlocal low = Vector3.new(cx, MIN.Y, cz)",
    "\t\tterrain:WriteVoxels(Region3.new(low, low + Vector3.new(nx * RES, NY * RES, nz * RES)), RES, materials, occupancy)",
    "\t\ttask.wait()",
    "\tend",
    "end",
    "",
  ].join("\n");
}

export interface WorldZoneSpec {
  name: string;
  role?: "spawn" | "landmark" | "midground" | "prop" | "path";
  pos: Vec3;
  rotY?: number;
  template?: Model3dTemplateName;
  style?: Model3dStyleName;
  blueprint?: Model3dBlueprint;
}

export interface WorldBlueprint {
  name?: string;
  biome?: WorldBiomeName;
  lighting?: LightingMood;
  style?: Model3dStyleName;
  size?: number;
  seed?: number;
  emitTerrain?: boolean;
  emitLightingScript?: boolean;
  zones?: WorldZoneSpec[];
  /** Per-property changes to the mood (ADR-015). `technology` is accepted only to be refused: it is deprecated. */
  lightingOverrides?: Partial<LightingMoodSpec> & { technology?: string; Technology?: string };
}

export interface WorldIssue {
  severity: "error" | "warning";
  code: string;
  target: string;
  message: string;
}

export interface WorldQA {
  zoneCount: number;
  totalParts: number;
  spawnCount: number;
  shadowLightCount: number;
  hasAtmosphere: boolean;
  maxLandmarkHeight: number;
  bounds: { min: Vec3; max: Vec3; size: Vec3 };
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  issues: WorldIssue[];
}

export interface CompiledWorld {
  biome: WorldBiomeName;
  lightingMood: LightingMood;
  model: RojoModelNode;
  lightingRig: CompiledLightingRig;
  terrainScript?: string;
  qa: WorldQA;
}

function round4(n: number): number {
  const r = Math.round(n * 10_000) / 10_000;
  return Object.is(r, -0) ? 0 : r;
}

function transformTree(node: RojoModelNode, offset: Vec3, rotYDeg = 0): void {
  const rad = (rotYDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const cf = (node.properties?.CFrame as { CFrame?: { position?: Vec3; orientation?: Mat3 } } | undefined)?.CFrame;
  if (cf?.position) {
    const [x, y, z] = cf.position;
    const rx = x * c + z * s;
    const rz = -x * s + z * c;
    cf.position = [round4(rx + offset[0]), round4(y + offset[1]), round4(rz + offset[2])];
    if (cf.orientation && rotYDeg !== 0) {
      const m = cf.orientation;
      cf.orientation = [
        [round4(c * m[0][0] + s * m[2][0]), round4(c * m[0][1] + s * m[2][1]), round4(c * m[0][2] + s * m[2][2])],
        [m[1][0], m[1][1], m[1][2]],
        [round4(-s * m[0][0] + c * m[2][0]), round4(-s * m[0][1] + c * m[2][1]), round4(-s * m[0][2] + c * m[2][2])],
      ];
    }
  }
  for (const ch of node.children ?? []) transformTree(ch, offset, rotYDeg);
}

function buildZoneModel(zone: WorldZoneSpec, defaultStyle: Model3dStyleName): RojoModelNode {
  const bp: Model3dBlueprint = zone.blueprint
    ? { ...zone.blueprint, name: zone.name }
    : zone.template
      ? { name: zone.name, template: zone.template, style: zone.style ?? defaultStyle }
      : { name: zone.name, parts: [{ kind: "part", name: "Marker", size: [2, 2, 2], pos: [0, 1, 0] }] };

  const compiled = compileModel3d(bp);
  const model: RojoModelNode = { ...compiled.model, name: zone.name };
  if (zone.pos[0] !== 0 || zone.pos[1] !== 0 || zone.pos[2] !== 0 || (zone.rotY ?? 0) !== 0) {
    transformTree(model, zone.pos, zone.rotY ?? 0);
  }
  return model;
}

export function buildBiomeBlueprint(bp: WorldBlueprint): {
  biome: WorldBiomeName;
  lighting: LightingMood;
  style: Model3dStyleName;
  zones: WorldZoneSpec[];
} {
  const biome: WorldBiomeName = bp.biome && WORLD_BIOMES.includes(bp.biome) ? bp.biome : "tropical-island";
  const seed = bp.seed ?? 101;

  const presets: Record<WorldBiomeName, { lighting: LightingMood; style: Model3dStyleName }> = {
    "tropical-island": { lighting: "golden-hour", style: "cozy" },
    "cyber-city-hub": { lighting: "cyberpunk-night", style: "cyberpunk" },
    "japanese-sanctuary": { lighting: "cozy-dusk", style: "anime" },
    "haunted-manor-grounds": { lighting: "horror-fog", style: "horror" },
    "tactical-arena": { lighting: "stylized-day", style: "tactical" },
    "fashion-plaza": { lighting: "glam-pastel", style: "glam" },
    "desert-canyon": { lighting: "golden-hour", style: "fantasy" },
    "snowy-peaks": { lighting: "arctic-crisp", style: "cozy" },
    "volcanic-crater": { lighting: "volcanic-ember", style: "fantasy" },
    "enchanted-forest": { lighting: "cozy-dusk", style: "anime" },
  };
  const cfg = presets[biome];
  const lighting = bp.lighting ?? cfg.lighting;
  const style = bp.style ?? cfg.style;

  if (bp.zones && bp.zones.length > 0) {
    return { biome, lighting, style, zones: bp.zones };
  }

  // Sightline rule: SpawnHub sits at Z=+46 looking directly North (-Z) through Midground (Z=0) to HeroLandmark (Z=-46).
  if (biome === "tropical-island") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "SpawnHub",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "SpawnHub",
            parts: [
              { kind: "part", name: "SpawnDeck", size: [18, 1.2, 18], pos: [0, 0.6, 0], color: "wood", material: "WoodPlanks" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.45, 0], color: "sand", material: "SmoothPlastic" },
              { kind: "catenary", name: "HarborLights", from: [-8, 6.5, -7], to: [8, 6.5, -7], sag: 1.5, segments: 6, bulbs: true, bulbColor: "neon_gold" },
            ],
          },
        },
        {
          name: "MainPierPath",
          role: "path",
          pos: [0, 0, 24],
          blueprint: {
            name: "MainPierPath",
            parts: [
              { kind: "part", name: "PierWalkway", size: [7, 1.0, 20], pos: [0, 0.5, 0], color: "wood", material: "WoodPlanks" },
              { kind: "fence", name: "PierRail_L", pos: [-3.2, 1.0, 0], rot: [0, 90, 0], length: 18, height: 2.8, color: "dark_wood" },
              { kind: "fence", name: "PierRail_R", pos: [3.2, 1.0, 0], rot: [0, 90, 0], length: 18, height: 2.8, color: "dark_wood" },
            ],
          },
        },
        { name: "FishingCabin", role: "midground", pos: [0, 0, -2], template: "cozy-island-cabin", style },
        {
          name: "CoastalLighthouse",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "CoastalLighthouse",
            parts: [
              { kind: "stack", name: "TowerShaft", pos: [0, 0, 0], segments: 5, height: 28, bottomSize: [12, 12], topSize: [7.5, 7.5], shape: "Cylinder", color: "white", topColor: "brick", material: "Concrete" },
              { kind: "dome", name: "BeaconCupola", pos: [0, 28, 0], radius: 4.2, height: 5.5, color: "iron", trimColor: "gold", finial: true },
              { kind: "light_fixture", name: "BeaconLight", pos: [0, 26, 0], fixtureType: "spotlight", housingColor: "iron", lightColor: "neon_gold", range: 48, brightness: 2.5, volumetric: true, shadows: true },
            ],
          },
        },
        {
          name: "WestGrove",
          role: "prop",
          pos: [-34, 0, 12],
          blueprint: {
            name: "WestGrove",
            parts: [
              { kind: "tree", name: "PalmA", pos: [-3, 0, -2], height: 15, style: "round", canopyColor: "grass" },
              { kind: "boulder", name: "CoastRock", pos: [3.5, 0, 2], size: [5.5, 3.5, 4.5], seed },
              { kind: "prop_cluster", name: "CoastClutter", pos: [0, 0, 0], preset: "coastal-rocks", radius: 7, count: 5, seed },
            ],
          },
        },
        {
          name: "EastOutcrop",
          role: "prop",
          pos: [34, 0, -18],
          blueprint: {
            name: "EastOutcrop",
            parts: [
              { kind: "boulder", name: "CliffBoulder", pos: [0, 0, 0], size: [7, 5, 6], seed: seed + 7 },
              { kind: "tree", name: "IslandPine", pos: [-4, 0, 4], height: 14, style: "pine" },
            ],
          },
        },
      ],
    };
  }

  if (biome === "cyber-city-hub") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "SpawnPlaza",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "SpawnPlaza",
            parts: [
              { kind: "part", name: "NeonFloor", size: [20, 1, 18], pos: [0, 0.5, 0], color: "obsidian", material: "Metal" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "neon_cyan", material: "SmoothPlastic" },
              { kind: "catenary", name: "PowerLine", from: [-9, 9, -7], to: [9, 9, -7], sag: 1.6, segments: 6, bulbs: true, bulbColor: "neon_cyan" },
            ],
          },
        },
        {
          name: "NeonGateBridge",
          role: "path",
          pos: [0, 0, 20],
          blueprint: {
            name: "NeonGateBridge",
            parts: [
              { kind: "part", name: "BridgeDeck", size: [10, 1, 18], pos: [0, 0.5, 0], color: "slate", material: "DiamondPlate" },
              // One glowing focal arch framed by a dark metal one and two thin edge rails: neon stays an accent.
              { kind: "arch", name: "CyberArch_Front", pos: [0, 1, 6], span: 9, height: 10, thickness: 1.1, depth: 1.2, segments: 10, color: "neon_cyan", material: "Neon" },
              { kind: "arch", name: "CyberArch_Back", pos: [0, 1, -6], span: 9, height: 10, thickness: 1.1, depth: 1.2, color: "obsidian", material: "Metal" },
              { kind: "part", name: "NeonRail_L", size: [0.3, 0.3, 17], pos: [-4.8, 1.15, 0], color: "neon_purple", material: "Neon" },
              { kind: "part", name: "NeonRail_R", size: [0.3, 0.3, 17], pos: [4.8, 1.15, 0], color: "neon_purple", material: "Neon" },
            ],
          },
        },
        { name: "CoverZone_West", role: "midground", pos: [-26, 0, -4], template: "fps-cover-kit", style },
        { name: "CoverZone_East", role: "midground", pos: [26, 0, -4], template: "fps-cover-kit", style, rotY: 180 },
        {
          name: "CyberSpire",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "CyberSpire",
            parts: [
              // A concrete plinth under the metal spire gives it a second surface and a base to stand on.
              { kind: "part", name: "SpirePlinth", size: [18, 1.5, 18], pos: [0, 0.75, 0], color: "slate", material: "Concrete" },
              { kind: "stack", name: "SpireCore", pos: [0, 1.5, 0], segments: 6, height: 34, bottomSize: [14, 14], topSize: [4.5, 4.5], twistDeg: 35, color: "obsidian", topColor: "neon_cyan", material: "Metal" },
              { kind: "dome", name: "RelayDome", pos: [0, 35.5, 0], radius: 3.5, height: 5, color: "obsidian", trimColor: "neon_cyan", material: "Metal", finial: true },
            ],
          },
        },
      ],
    };
  }

  if (biome === "japanese-sanctuary") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "CourtyardSpawn",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "CourtyardSpawn",
            parts: [
              { kind: "part", name: "StoneCourtyard", size: [18, 1, 18], pos: [0, 0.5, 0], color: "stone", material: "Cobblestone" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "white", material: "Marble" },
              { kind: "catenary", name: "FestivalLanterns", from: [-8, 7, -7], to: [8, 7, -7], sag: 1.4, segments: 6, bulbs: true, bulbColor: "neon_red" },
            ],
          },
        },
        { name: "ToriiShrine", role: "midground", pos: [0, 0, 6], template: "anime-shrine", style },
        {
          name: "SacredPagoda",
          role: "landmark",
          pos: [0, 0, -46],
          blueprint: {
            name: "SacredPagoda",
            parts: [
              { kind: "stack", name: "PagodaTiers", pos: [0, 0, 0], segments: 5, height: 30, bottomSize: [16, 16], topSize: [6, 6], color: "brick", topColor: "obsidian", material: "Wood" },
              { kind: "dome", name: "PagodaFinial", pos: [0, 30, 0], radius: 4, height: 6, color: "obsidian", trimColor: "gold", finial: true },
              { kind: "tree", name: "AncientSakura_L", pos: [-14, 0, 6], height: 15, style: "sakura" },
              { kind: "tree", name: "AncientSakura_R", pos: [14, 0, 6], height: 15, style: "sakura" },
            ],
          },
        },
      ],
    };
  }

  if (biome === "haunted-manor-grounds") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "FoggyGate",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "FoggyGate",
            parts: [
              { kind: "part", name: "GravelPad", size: [18, 1, 18], pos: [0, 0.5, 0], color: "slate", material: "Pavement" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "iron", material: "Slate" },
              { kind: "fence", name: "IronFence_L", pos: [-7, 1, -8], length: 6, height: 4, color: "obsidian", material: "Metal" },
              { kind: "fence", name: "IronFence_R", pos: [7, 1, -8], length: 6, height: 4, color: "obsidian", material: "Metal" },
            ],
          },
        },
        { name: "ManorHall", role: "midground", pos: [0, 0, 2], template: "horror-corridor", style },
        {
          name: "GothicBellTower",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "GothicBellTower",
            parts: [
              { kind: "stack", name: "BelfryBody", pos: [0, 0, 0], segments: 4, height: 32, bottomSize: [13, 13], topSize: [8, 8], color: "slate", topColor: "obsidian", material: "Cobblestone" },
              { kind: "dome", name: "SpireCap", pos: [0, 32, 0], radius: 4.5, height: 8, color: "obsidian", trimColor: "iron", finial: true },
              { kind: "tree", name: "DeadPine_L", pos: [-14, 0, 4], height: 16, style: "pine", canopyColor: "slate" },
              { kind: "prop_cluster", name: "CryptClutter", pos: [12, 0, 6], preset: "dungeon-clutter", radius: 6, count: 5, seed },
            ],
          },
        },
      ],
    };
  }

  if (biome === "desert-canyon") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "OasisCamp",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "OasisCamp",
            parts: [
              { kind: "part", name: "SandPad", size: [18, 1, 18], pos: [0, 0.5, 0], color: "#E8C88E", material: "Sand" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "#F59E0B", material: "Sandstone" },
              { kind: "tree", name: "OasisTree", pos: [-7, 1, 7], height: 9, style: "round", canopyColor: "#4D7C0F", trunkColor: "#8B5A2B" },
            ],
          },
        },
        {
          name: "CanyonPass",
          role: "midground",
          pos: [0, 0, 2],
          blueprint: {
            name: "CanyonPass",
            parts: [
              { kind: "arch", name: "SandstoneArch", pos: [0, 0, 0], span: 14, height: 12, thickness: 2.5, depth: 4, color: "#C2703D", material: "Sandstone" },
              // Dark weathered slate boulders under the warm sandstone arch: a value plan and a second surface.
              { kind: "boulder", name: "Boulder_L", pos: [-13, 0, 5], size: [6, 5, 6], color: "#6E3B22", material: "Slate", seed },
              { kind: "boulder", name: "Boulder_R", pos: [13, 0, -4], size: [5, 4, 7], color: "#6E3B22", material: "Slate", seed: seed + 1 },
            ],
          },
        },
        {
          name: "MesaSpire",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "MesaSpire",
            parts: [
              { kind: "stack", name: "Mesa", pos: [0, 0, 0], segments: 5, height: 34, bottomSize: [16, 14], topSize: [10, 9], color: "#C2703D", topColor: "#E0A060", material: "Sandstone" },
              { kind: "boulder", name: "MesaFoot_L", pos: [-12, 0, 5], size: [7, 5, 6], color: "#6E3B22", material: "Slate", seed: seed + 2 },
              { kind: "boulder", name: "MesaFoot_R", pos: [11, 0, -6], size: [6, 4, 6], color: "#6E3B22", material: "Slate", seed: seed + 3 },
            ],
          },
        },
      ],
    };
  }

  if (biome === "snowy-peaks") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "SkiLodgeDeck",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "SkiLodgeDeck",
            parts: [
              { kind: "part", name: "WoodDeck", size: [18, 1, 18], pos: [0, 0.5, 0], color: "#8B5A2B", material: "WoodPlanks" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "#E0F2FE", material: "Ice" },
              { kind: "fence", name: "DeckRail", pos: [0, 1, -8], length: 12, height: 3, color: "#6B4423", material: "Wood" },
            ],
          },
        },
        { name: "AlpineCabin", role: "midground", pos: [0, 0, 2], template: "cozy-island-cabin", style },
        {
          name: "IceSpire",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "IceSpire",
            parts: [
              { kind: "stack", name: "Spire", pos: [0, 0, 0], segments: 5, height: 36, bottomSize: [14, 14], topSize: [5, 5], color: "#BFDBFE", topColor: "#F8FAFC", material: "Glacier" },
              { kind: "tree", name: "Pine_L", pos: [-12, 0, 5], height: 14, style: "pine", canopyColor: "#1E3A2B" },
              { kind: "tree", name: "Pine_R", pos: [12, 0, 3], height: 12, style: "pine", canopyColor: "#1E3A2B" },
            ],
          },
        },
      ],
    };
  }

  if (biome === "volcanic-crater") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "BasaltLanding",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "BasaltLanding",
            parts: [
              { kind: "part", name: "BasaltPad", size: [18, 1, 18], pos: [0, 0.5, 0], color: "#3F3F46", material: "Basalt" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "#F97316", material: "Slate" },
            ],
          },
        },
        {
          name: "LavaBridge",
          role: "midground",
          pos: [0, 0, 2],
          blueprint: {
            name: "LavaBridge",
            parts: [
              { kind: "part", name: "LavaPool", size: [22, 0.4, 10], pos: [0, 0.2, 0], color: "#F97316", material: "CrackedLava", canCollide: true },
              { kind: "arch", name: "ObsidianBridge", pos: [0, 0.4, 0], span: 16, height: 6, thickness: 2, depth: 6, color: "#27272A", material: "Basalt" },
              { kind: "boulder", name: "Basalt_L", pos: [-14, 0, 4], size: [5, 4, 5], color: "#3F3F46", material: "Basalt", seed },
            ],
          },
        },
        {
          name: "VolcanoCone",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "VolcanoCone",
            parts: [
              { kind: "stack", name: "Cone", pos: [0, 0, 0], segments: 6, height: 30, bottomSize: [26, 26], topSize: [10, 10], color: "#3F3F46", topColor: "#7C2D12", material: "Basalt" },
              { kind: "part", name: "CraterGlow", size: [8, 0.6, 8], pos: [0, 30.3, 0], color: "#FB923C", material: "Neon", canCollide: false, canQuery: false, fire: { heat: 15, size: 10, color: "#F97316", secondaryColor: "#7C2D12" } },
            ],
          },
        },
      ],
    };
  }

  if (biome === "enchanted-forest") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "FairyRing",
          role: "spawn",
          pos: [0, 0, 46],
          blueprint: {
            name: "FairyRing",
            parts: [
              { kind: "part", name: "MossPad", size: [18, 1, 18], pos: [0, 0.5, 0], color: "#3F6212", material: "Grass" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "#A78BFA", material: "SmoothPlastic" },
              { kind: "catenary", name: "Fireflies", from: [-8, 6.5, -7], to: [8, 6.5, -7], sag: 1.6, segments: 6, bulbs: true, bulbColor: "#FDE68A" },
            ],
          },
        },
        { name: "ForestShrine", role: "midground", pos: [0, 0, 2], template: "anime-shrine", style },
        {
          name: "AncientTree",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "AncientTree",
            parts: [
              { kind: "tree", name: "WorldTree", pos: [0, 0, 0], height: 34, style: "round", canopyColor: "#15803D", trunkColor: "#5B3A1E" },
              { kind: "prop_cluster", name: "GlowCrystals", pos: [10, 0, 6], preset: "crystal-outcrop", radius: 4, count: 5, seed, color: "#C4B5FD" },
              { kind: "prop_cluster", name: "ForestFloor", pos: [-10, 0, 5], preset: "forest-floor", radius: 5, count: 6, seed: seed + 1 },
            ],
          },
        },
      ],
    };
  }

  if (biome === "fashion-plaza") {
    return {
      biome,
      lighting,
      style,
      zones: [
        {
          name: "LobbySpawn",
          role: "spawn",
          pos: [0, 0, 48],
          blueprint: {
            name: "LobbySpawn",
            parts: [
              { kind: "part", name: "MarblePad", size: [18, 1, 18], pos: [0, 0.5, 0], color: "marble", material: "Marble" },
              { kind: "part", name: "SpawnLocation", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "white", material: "Marble" },
              { kind: "catenary", name: "FairyLights", from: [-8, 7.5, -7], to: [8, 7.5, -7], sag: 1.4, segments: 6, bulbs: true, bulbColor: "#F472B6" },
            ],
          },
        },
        { name: "MainRunway", role: "midground", pos: [0, 0, 2], template: "runway-stage", style },
        {
          name: "GrandRotunda",
          role: "landmark",
          pos: [0, 0, -48],
          blueprint: {
            name: "GrandRotunda",
            parts: [
              { kind: "part", name: "RotundaPlinth", size: [22, 2, 18], pos: [0, 1, 0], color: "marble", material: "Marble" },
              { kind: "pillar", name: "RotundaCol_L", pos: [-8, 2, 6], height: 18, radius: 1, round: true, color: "marble", trimColor: "gold" },
              { kind: "pillar", name: "RotundaCol_R", pos: [8, 2, 6], height: 18, radius: 1, round: true, color: "marble", trimColor: "gold" },
              { kind: "dome", name: "GrandCupola", pos: [0, 20, 0], radius: 9, height: 10, color: "#FCE7F3", trimColor: "gold", finial: true },
            ],
          },
        },
      ],
    };
  }

  // "tactical-arena"
  return {
    biome,
    lighting,
    style,
    zones: [
      {
        name: "BlueTeamSpawn",
        role: "spawn",
        pos: [0, 0, 48],
        blueprint: {
          name: "BlueTeamSpawn",
          parts: [
            { kind: "part", name: "BlueFloor", size: [18, 1, 16], pos: [0, 0.5, 0], color: "slate", material: "Concrete" },
            { kind: "part", name: "SpawnLocation_Blue", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "neon_cyan", material: "SmoothPlastic" },
          ],
        },
      },
      {
        name: "RedTeamSpawn",
        role: "spawn",
        pos: [0, 0, -48],
        rotY: 180,
        blueprint: {
          name: "RedTeamSpawn",
          parts: [
            { kind: "part", name: "RedFloor", size: [18, 1, 16], pos: [0, 0.5, 0], color: "slate", material: "Concrete" },
            { kind: "part", name: "SpawnLocation_Red", shape: "SpawnLocation", size: [6, 0.5, 6], pos: [0, 1.25, 0], color: "neon_red", material: "SmoothPlastic" },
          ],
        },
      },
      { name: "WestLaneCover", role: "midground", pos: [-26, 0, 0], template: "fps-cover-kit", style },
      { name: "EastLaneCover", role: "midground", pos: [26, 0, 0], template: "fps-cover-kit", style, rotY: 180 },
      {
        name: "CenterWatchtower",
        role: "landmark",
        pos: [0, 0, 0],
        blueprint: {
          name: "CenterWatchtower",
          parts: [
            { kind: "stack", name: "TowerBase", pos: [0, 0, 0], segments: 3, height: 22, bottomSize: [12, 12], topSize: [8, 8], color: "concrete", topColor: "slate", material: "Concrete" },
            { kind: "dome", name: "RadarCap", pos: [0, 22, 0], radius: 4.5, height: 5, color: "slate", trimColor: "neon_gold", material: "Metal", finial: true },
          ],
        },
      },
    ],
  };
}

export function analyzeWorld(worldModel: RojoModelNode): WorldQA {
  const issues: WorldIssue[] = [];
  const zones = (worldModel.children ?? []).filter((c) => c.className === "Model" || (c.className === "Folder" && c.name !== "LightingRig"));

  let spawnCount = 0;
  let shadowLightCount = 0;
  let hasAtmosphere = false;
  let maxLandmarkHeight = 0;
  let totalParts = 0;

  const zoneFootprints: Array<{ name: string; min: Vec3; max: Vec3 }> = [];
  const spawnPositions: Array<{ name: string; pos: Vec3 }> = [];
  const nonFloorBlocks: Array<{ name: string; aabb: { min: Vec3; max: Vec3 } }> = [];

  const inspectWorldNode = (n: RojoModelNode, topZone?: string): void => {
    if (n.className === "Atmosphere") hasAtmosphere = true;
    if (n.className === "SpawnLocation") {
      spawnCount += 1;
      const cf = (n.properties?.CFrame as { CFrame?: { position?: Vec3 } } | undefined)?.CFrame;
      if (cf?.position) spawnPositions.push({ name: n.name ?? "SpawnLocation", pos: cf.position });
    }
    if (n.className === "PointLight" || n.className === "SpotLight" || n.className === "SurfaceLight") {
      if (n.properties?.Shadows !== false) shadowLightCount += 1;
    }
    if (
      n.className === "Part" ||
      n.className === "WedgePart" ||
      n.className === "CornerWedgePart" ||
      n.className === "MeshPart" ||
      n.className === "TrussPart" ||
      n.className === "Seat" ||
      n.className === "VehicleSeat"
    ) {
      totalParts += 1;
      const sz = (n.properties?.Size as { Vector3?: Vec3 } | undefined)?.Vector3 ?? [2, 2, 2];
      const cf = (n.properties?.CFrame as { CFrame?: { position?: Vec3; orientation?: Mat3 } } | undefined)?.CFrame;
      const pos: Vec3 = cf?.position ?? [0, 0, 0];
      const mat: Mat3 = cf?.orientation ?? [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
      const aabb = obbToAabb(pos, mat, sz);
      if (aabb.max[1] > maxLandmarkHeight) maxLandmarkHeight = round4(aabb.max[1]);
      const isFloorLike = sz[1] <= 2.2 && aabb.min[1] <= 1.5;
      if (!isFloorLike && (topZone ?? n.name)) {
        nonFloorBlocks.push({ name: n.name ?? topZone ?? "Block", aabb });
      }
    }
    for (const ch of n.children ?? []) inspectWorldNode(ch, topZone);
  };

  let worldMin: Vec3 = [Infinity, Infinity, Infinity];
  let worldMax: Vec3 = [-Infinity, -Infinity, -Infinity];

  for (const z of zones) {
    inspectWorldNode(z, z.name);
    const zQa = analyzeModel3d(z);
    if (zQa.partCount > 0) {
      zoneFootprints.push({ name: z.name ?? z.className, min: zQa.bounds.min, max: zQa.bounds.max });
      worldMin = [Math.min(worldMin[0], zQa.bounds.min[0]), Math.min(worldMin[1], zQa.bounds.min[1]), Math.min(worldMin[2], zQa.bounds.min[2])];
      worldMax = [Math.max(worldMax[0], zQa.bounds.max[0]), Math.max(worldMax[1], zQa.bounds.max[1]), Math.max(worldMax[2], zQa.bounds.max[2])];
      // Each zone is a model and meets the model QA, look rules included (ADR-041): one finding per zone, as severe as
      // its worst issue, so a floating prop or a one-material block-out no longer hides inside a grade-A world.
      if (zQa.issues.length > 0) {
        const codes = [...new Set(zQa.issues.map((i) => i.code))];
        issues.push({
          severity: zQa.issues.some((i) => i.severity === "error") ? "error" : "warning",
          code: "zone-model-qa",
          target: z.name ?? "Zone",
          message: `Zone "${z.name ?? "Zone"}" fails model QA (${codes.join(", ")}): ${zQa.issues[0]!.message}`,
        });
      }
      if (z.className === "Model" && zQa.partCount >= 20 && zQa.partCount <= 120 && !z.properties?.ModelStreamingMode) {
        issues.push({
          severity: "warning",
          code: "missing-streaming-mode",
          target: z.name ?? "Zone",
          message: `Zone "${z.name}" (${zQa.partCount} parts) lacks ModelStreamingMode="Atomic"`,
        });
      }
    }
  }
  for (const ch of worldModel.children ?? []) {
    if (!zones.includes(ch)) inspectWorldNode(ch);
  }

  if (spawnCount === 0) {
    issues.push({
      severity: "error",
      code: "missing-spawn",
      target: worldModel.name ?? "World",
      message: "World has no SpawnLocation; add a SpawnHub with SpawnLocation for safe onboarding",
    });
  }
  if (totalParts > 0 && maxLandmarkHeight < 22) {
    issues.push({
      severity: "warning",
      code: "missing-landmark",
      target: worldModel.name ?? "World",
      message: `Tallest structure is only ${maxLandmarkHeight} studs (< 22); add a hero landmark visible within 10-30s`,
    });
  }
  if (!hasAtmosphere) {
    issues.push({
      severity: "warning",
      code: "missing-atmosphere",
      target: worldModel.name ?? "World",
      message: "World has no Atmosphere / LightingRig; pair with compileLightingRig for cohesive mood",
    });
  }
  if (shadowLightCount > 10) {
    issues.push({
      severity: "warning",
      code: "shadow-light-overload",
      target: worldModel.name ?? "World",
      message: `${shadowLightCount} shadow-casting lights exceed 10 across world; disable Shadows on secondary lights`,
    });
  }
  if (totalParts > 1200) {
    issues.push({
      severity: "warning",
      code: "excessive-world-parts",
      target: worldModel.name ?? "World",
      message: `${totalParts} total parts in one world file; split zones for StreamingEnabled optimization`,
    });
  }

  for (let i = 0; i < zoneFootprints.length; i++) {
    const a = zoneFootprints[i]!;
    for (let j = i + 1; j < zoneFootprints.length; j++) {
      const b = zoneFootprints[j]!;
      const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
      const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
      if (ox > 1.0 && oz > 1.0) {
        issues.push({
          severity: "warning",
          code: "zone-overlap",
          target: `${a.name} <> ${b.name}`,
          message: `Zone horizontal footprints overlap by ${round4(ox)}x${round4(oz)} studs`,
        });
      }
    }
  }

  for (const sp of spawnPositions) {
    for (const blk of nonFloorBlocks) {
      const dx = Math.max(blk.aabb.min[0] - sp.pos[0], 0, sp.pos[0] - blk.aabb.max[0]);
      const dz = Math.max(blk.aabb.min[2] - sp.pos[2], 0, sp.pos[2] - blk.aabb.max[2]);
      const horizDist = Math.hypot(dx, dz);
      if (horizDist < 6 && blk.aabb.max[1] > sp.pos[1] + 0.5) {
        issues.push({
          severity: "warning",
          code: "spawn-clutter",
          target: `${sp.name} <> ${blk.name}`,
          message: `Obstacle within ${round4(horizDist)} studs of SpawnLocation obstructs sightline`,
        });
      }
    }
  }

  if (!Number.isFinite(worldMin[0])) {
    worldMin = [0, 0, 0];
    worldMax = [0, 0, 0];
  }

  const errCount = issues.filter((i) => i.severity === "error").length;
  const warnCount = issues.filter((i) => i.severity === "warning").length;
  const score = Math.max(0, Math.min(100, 100 - errCount * 20 - warnCount * 11)); // one warning grades B (ADR-041)
  const grade: WorldQA["grade"] = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F";

  return {
    zoneCount: zoneFootprints.length,
    totalParts,
    spawnCount,
    shadowLightCount,
    hasAtmosphere,
    maxLandmarkHeight,
    bounds: {
      min: worldMin,
      max: worldMax,
      size: [round4(worldMax[0] - worldMin[0]), round4(worldMax[1] - worldMin[1]), round4(worldMax[2] - worldMin[2])],
    },
    score,
    grade,
    issues: issues.slice(0, 60),
  };
}

export function compileWorld(raw: WorldBlueprint): CompiledWorld {
  const cfg = buildBiomeBlueprint(raw);
  const name = raw.name?.trim() || `${cfg.biome.replace(/(?:^|-)([a-z])/g, (_m, ch: string) => ch.toUpperCase())}World`;
  const { technology, Technology, ...moodOverrides } = raw.lightingOverrides ?? {};
  const lightingRig = compileLightingRig(cfg.lighting, moodOverrides);
  const children: RojoModelNode[] = [];
  for (const zone of cfg.zones) {
    children.push(buildZoneModel(zone, cfg.style));
  }
  children.push({
    name: "LightingRig",
    className: "Folder",
    attributes: { LightingMood: cfg.lighting, LightingStyle: LIGHTING_PRESETS[cfg.lighting].style },
    children: lightingRig.children,
  });

  const model: RojoModelNode = {
    name,
    className: "Folder",
    attributes: { Biome: cfg.biome, Style: cfg.style },
    children,
  };

  scopeRojoRefs(model, name);
  implicitEnums(model);
  const qa = analyzeWorld(model);
  // Lighting QA (ADR-015): ShadowSoftness only applies with LightingStyle = Realistic; Technology is deprecated.
  const mood = { ...LIGHTING_PRESETS[cfg.lighting], ...moodOverrides };
  if (moodOverrides.shadowSoftness !== undefined && mood.style === "Soft") {
    qa.issues.push({ severity: "warning", code: "shadow-softness-ignored", target: "Lighting", message: "ShadowSoftness only applies with LightingStyle = Realistic; this mood is Soft, so set style to Realistic or drop it" });
  }
  if (technology !== undefined || Technology !== undefined) {
    qa.issues.push({ severity: "warning", code: "deprecated-lighting-technology", target: "Lighting", message: "Lighting.Technology is deprecated and not scriptable; RGblox writes LightingStyle and PrioritizeLightingQuality instead" });
  }
  const errs = qa.issues.filter((i) => i.severity === "error").length;
  qa.score = Math.max(0, Math.min(100, 100 - errs * 20 - (qa.issues.length - errs) * 11));
  qa.grade = qa.score >= 90 ? "A" : qa.score >= 80 ? "B" : qa.score >= 70 ? "C" : qa.score >= 60 ? "D" : "F";
  const terrainScript =
    raw.emitTerrain !== false
      ? generateTerrainLuau({ biome: cfg.biome, size: raw.size ?? 160, seed: raw.seed ?? 1337 })
      : undefined;

  return {
    biome: cfg.biome,
    lightingMood: cfg.lighting,
    model,
    lightingRig,
    ...(terrainScript ? { terrainScript } : {}),
    qa,
  };
}
