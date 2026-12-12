import { findEmoji } from "../util/emoji.ts";
import { isPlainObject } from "../util/json.ts";
import type { IconAtlasManifest } from "./icon-atlas.ts";
import { guiControllerSource, type GuiControllerOptions } from "./gui-controller.ts";
import { iconNode, type IconPlacement } from "./icon-native.ts";
import { ICON_NAMES, ICONS, isIconName } from "./icons.ts";
import { oklchToHex } from "./color.ts";
import { parseColor, type RojoModelNode, type Vec3 } from "./model3d.ts";
import { GUI_PALETTES, paletteFrom, type GuiPaletteColors, type PaletteMode } from "./palette.ts";
import { colorSeq, fontFaceFor, fontFaces, implicitEnums, numSeq } from "./seq.ts";

export type RarityTier = "common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic";
export type GuiTemplateName =
  | "hud"
  | "shop"
  | "inventory"
  | "settings"
  | "dialog"
  | "quest-log"
  | "leaderboard"
  | "daily-reward"
  | "gacha-summon"
  | "battle-pass"
  | "combat-hud"
  | "character-loadout"
  | "main-menu"
  | "pause"
  | "results"
  | "codes"
  | "rebirth";
export type GuiNodeKind =
  | "frame"
  | "canvas"
  | "scroll"
  | "panel"
  | "label"
  | "button"
  | "image"
  | "input"
  | "viewport"
  | "header"
  | "currency"
  | "bar"
  | "slot"
  | "grid"
  | "tabs"
  | "toggle"
  | "slider"
  | "toast"
  | "icon";

export const VIEWPORT_PRESETS = {
  phone: [844, 390] as const,
  tablet: [1024, 768] as const,
  desktop: [1920, 1080] as const,
} as const;

/** Leaderboard medals: the coin's gold and two metals, drawn as row edges so the rank text keeps the theme's contrast. */
const MEDAL_COLORS = { gold: "#F2B33D", silver: "#C3CAD5", bronze: "#C8834A" } as const;

export const RARITY_COLORS: Record<RarityTier, string> = {
  common: "#A0A8B3",
  uncommon: "#4CC35A",
  rare: "#3A9BEA",
  epic: "#A65DE8",
  legendary: "#F5A623",
  mythic: "#F0455A",
};

/**
 * Visual styles (ADR-013). Each one changes how surfaces are drawn, not their colours:
 * - glossy: shaded panels, buttons with a white gradient and a top gloss, soft panel shadows;
 * - bevel: shaded panels, toned buttons on a hard lip in a darker shade of the button;
 * - neon: solid panels, accent strokes and an accent glow;
 * - flat: solid fills, thin strokes, no shadows;
 * - sticker: a white rim and a soft shadow on everything;
 * - chunky: a thick dark outline, a hard drop shadow and two-tone shading (the look of the chunky icon finish);
 * - soft: no strokes, large radii, soft shadows;
 * - tactical: square corners, thin see-through accent strokes, an accent rail on panels;
 * - pixel: no rounding, mitred outlines, a stepped drop shadow, a pixel font for titles;
 * - ornate: shaded panels with an accent inner border, toned buttons, serif fonts.
 */
export const GUI_STYLES = ["glossy", "bevel", "neon", "flat", "sticker", "chunky", "soft", "tactical", "pixel", "ornate"] as const;
export type GuiStyle = (typeof GUI_STYLES)[number];
/** @deprecated The theme style was called buttonStyle before ADR-013; `tokens.buttonStyle` is still read as `style`. */
export type ButtonStyle = GuiStyle;
export type GuiShadow = "none" | "hard" | "soft" | "glow";
const GUI_SHADOWS: readonly GuiShadow[] = ["none", "hard", "soft", "glow"];

export interface GuiThemeTokens extends GuiPaletteColors {
  cornerRadius: number;
  strokeThickness: number;
  /** Display font: titles, buttons, amounts. */
  font: string;
  /** Body font: labels and descriptions. */
  bodyFont: string;
  gradientAngle: number;
  panelTransparency: number;
  style: GuiStyle;
  /** Top gloss highlight on buttons and bar fills. */
  gloss: boolean;
  shadow: GuiShadow;
}

type ThemeShape = Omit<GuiThemeTokens, keyof GuiPaletteColors>;

interface ThemeSpec {
  /** Seed colours for paletteFrom: accent, then secondary, then background. */
  colors: string[];
  mode?: PaletteMode;
  /** Colours set by hand where the generated ones do not fit the genre. */
  override?: Partial<GuiPaletteColors>;
  shape: ThemeShape;
}

const ok = (l: number, c: number, h: number): string => oklchToHex([l, c, h]);

/** The ten themes: own seed colours run through the palette generator, plus a shape (style, radius, fonts). */
const THEME_SPECS: Record<string, ThemeSpec> = {
  simulator: {
    colors: ["#FFC21A", "#4FC3FF"],
    // Simulator panels are a bright saturated blue, lighter than the generator's dark steps.
    override: { bg: ok(0.32, 0.13, 258), surface: ok(0.38, 0.145, 256), surfaceAlt: ok(0.44, 0.155, 253), stroke: ok(0.56, 0.15, 252), outline: ok(0.17, 0.07, 262), textMuted: ok(0.86, 0.05, 250) },
    shape: { style: "chunky", gloss: false, shadow: "hard", cornerRadius: 16, strokeThickness: 3.5, font: "FredokaOne", bodyFont: "GothamBold", gradientAngle: 90, panelTransparency: 0 },
  },
  scifi: {
    colors: ["#3FE0D0", "#FFB347", "#0A1420"],
    shape: { style: "tactical", gloss: false, shadow: "none", cornerRadius: 2, strokeThickness: 1, font: "Michroma", bodyFont: "GothamMedium", gradientAngle: 135, panelTransparency: 0.08 },
  },
  fantasy: {
    colors: ["#E9B949", "#3FA68C", "#22170F"],
    shape: { style: "ornate", gloss: false, shadow: "soft", cornerRadius: 10, strokeThickness: 2.5, font: "Fondamento", bodyFont: "Merriweather", gradientAngle: 90, panelTransparency: 0.02 },
  },
  cyberpunk: {
    colors: ["#FF3D7F", "#19E6E6", "#0E0B10"],
    shape: { style: "neon", gloss: false, shadow: "glow", cornerRadius: 4, strokeThickness: 1.5, font: "Sarpanch", bodyFont: "RobotoMono", gradientAngle: 120, panelTransparency: 0.06 },
  },
  "minimal-dark": {
    colors: ["#FF7849", "#2BC4B4", "#141517"],
    shape: { style: "flat", gloss: false, shadow: "none", cornerRadius: 12, strokeThickness: 1, font: "BuilderSansBold", bodyFont: "BuilderSansMedium", gradientAngle: 90, panelTransparency: 0 },
  },
  "minimal-light": {
    colors: ["#1F7AE0", "#E8743B", "#F2F3F5"],
    shape: { style: "flat", gloss: false, shadow: "none", cornerRadius: 12, strokeThickness: 1, font: "BuilderSansBold", bodyFont: "BuilderSansMedium", gradientAngle: 90, panelTransparency: 0 },
  },
  military: {
    colors: ["#D7A43C", "#8DB65A", "#171A13"],
    shape: { style: "bevel", gloss: false, shadow: "hard", cornerRadius: 4, strokeThickness: 2, font: "Oswald", bodyFont: "SourceSansBold", gradientAngle: 90, panelTransparency: 0.05 },
  },
  cartoon: {
    colors: ["#FF5A7A", "#2FB8F0", "#FFF4DC"],
    shape: { style: "sticker", gloss: false, shadow: "soft", cornerRadius: 18, strokeThickness: 3, font: "LuckiestGuy", bodyFont: "GothamBold", gradientAngle: 90, panelTransparency: 0 },
  },
  glam: {
    colors: ["#FF5FA8", "#FFCF5C", "#2A1027"],
    shape: { style: "glossy", gloss: true, shadow: "soft", cornerRadius: 18, strokeThickness: 2, font: "GothamBlack", bodyFont: "GothamMedium", gradientAngle: 120, panelTransparency: 0.02 },
  },
  cozy: {
    colors: ["#3D976E", "#E89B4F", "#F6F1E7"],
    shape: { style: "soft", gloss: false, shadow: "soft", cornerRadius: 20, strokeThickness: 2, font: "FredokaOne", bodyFont: "Nunito", gradientAngle: 90, panelTransparency: 0 },
  },
};

export const GUI_THEMES: Record<string, GuiThemeTokens> = Object.fromEntries(
  Object.entries(THEME_SPECS).map(([name, spec]) => [name, { ...paletteFrom(spec.colors, spec.mode), ...spec.override, ...spec.shape }]),
);

/** What choosing a style sets, before explicit tokens: effects, and the radius or fonts the style depends on. */
const STYLE_TOKENS: Record<GuiStyle, Partial<GuiThemeTokens>> = {
  glossy: { gloss: true, shadow: "soft" },
  bevel: { gloss: false, shadow: "hard" },
  neon: { gloss: false, shadow: "glow", strokeThickness: 1.5 },
  flat: { gloss: false, shadow: "none", strokeThickness: 1 },
  sticker: { gloss: false, shadow: "soft", strokeThickness: 3 },
  chunky: { gloss: false, shadow: "hard", strokeThickness: 3.5 },
  soft: { gloss: false, shadow: "soft", cornerRadius: 20 },
  tactical: { gloss: false, shadow: "none", cornerRadius: 2, strokeThickness: 1, font: "Oswald", bodyFont: "RobotoMono" },
  pixel: { gloss: false, shadow: "hard", cornerRadius: 0, strokeThickness: 3, font: "Arcade", bodyFont: "RobotoMono" },
  ornate: { gloss: false, shadow: "soft", strokeThickness: 2.5, font: "Fondamento", bodyFont: "Merriweather" },
};

type Part = "panel" | "card" | "control";

/** How a style draws surfaces. */
interface StyleLook {
  panelFill: "gradient" | "solid";
  controlFill: "gloss" | "tone" | "cel" | "solid";
  stroke: "stroke" | "outline" | "accent" | "rim" | "none";
  strokeTransparency: number;
  /** Parts that cast the theme's shadow. */
  shadowParts: readonly Part[];
  extra?: "rail" | "inner";
}

const STYLE_LOOKS: Record<GuiStyle, StyleLook> = {
  glossy: { panelFill: "gradient", controlFill: "gloss", stroke: "stroke", strokeTransparency: 0, shadowParts: ["panel"] },
  bevel: { panelFill: "gradient", controlFill: "tone", stroke: "stroke", strokeTransparency: 0, shadowParts: ["control"] },
  neon: { panelFill: "solid", controlFill: "solid", stroke: "accent", strokeTransparency: 0, shadowParts: ["panel", "control"] },
  flat: { panelFill: "solid", controlFill: "solid", stroke: "stroke", strokeTransparency: 0, shadowParts: [] },
  sticker: { panelFill: "solid", controlFill: "solid", stroke: "rim", strokeTransparency: 0, shadowParts: ["panel", "card", "control"] },
  chunky: { panelFill: "solid", controlFill: "cel", stroke: "outline", strokeTransparency: 0, shadowParts: ["panel", "card", "control"] },
  soft: { panelFill: "solid", controlFill: "solid", stroke: "none", strokeTransparency: 0, shadowParts: ["panel", "card", "control"] },
  tactical: { panelFill: "solid", controlFill: "solid", stroke: "accent", strokeTransparency: 0.35, shadowParts: [], extra: "rail" },
  pixel: { panelFill: "solid", controlFill: "solid", stroke: "outline", strokeTransparency: 0, shadowParts: ["panel", "card", "control"] },
  ornate: { panelFill: "gradient", controlFill: "tone", stroke: "accent", strokeTransparency: 0, shadowParts: ["panel"], extra: "inner" },
};

/** Templates whose controller puts the first button in gamepad focus on start: menus without a modal. */
const FOCUS_ON_START_TEMPLATES: ReadonlySet<GuiTemplateName> = new Set<GuiTemplateName>(["main-menu", "pause", "results", "dialog"]);

export const GUI_TEMPLATES: readonly GuiTemplateName[] = [
  "hud",
  "shop",
  "inventory",
  "settings",
  "dialog",
  "quest-log",
  "leaderboard",
  "daily-reward",
  "gacha-summon",
  "battle-pass",
  "combat-hud",
  "character-loadout",
  "main-menu",
  "pause",
  "results",
  "codes",
  "rebirth",
] as const;

export const GUI_NODE_KINDS: readonly GuiNodeKind[] = [
  "frame",
  "canvas",
  "scroll",
  "panel",
  "label",
  "button",
  "image",
  "input",
  "viewport",
  "header",
  "currency",
  "bar",
  "slot",
  "grid",
  "tabs",
  "toggle",
  "slider",
  "toast",
  "icon",
] as const;

/** Every code analyzeGui and compileGui can report (tests keep this list in step with the source). */
export const GUI_QA_RULES = [
  "emoji-text",
  "high-gui-count",
  "reset-on-spawn-hud",
  "zindex-conflict",
  "pixel-size-root",
  "missing-aspect-constraint",
  "missing-text-constraint",
  "low-contrast-text",
  "unsafe-top-bar",
  "nine-slice-missing-center",
  "scroll-missing-auto-canvas",
  "unselectable-button",
  "tiny-touch-target",
  "unknown-icon",
  "icon-atlas-missing",
  "placeholder-copy",
  "font-overload",
  "radius-nesting",
  "text-glyph-button",
  "gui-default-style",
  "gui-flat-surfaces",
] as const;

/** A theme: a name, or a base theme with a style, a palette and token overrides layered on top in that order. */
export interface GuiThemeSpec {
  /** One of the ten themes (default minimal-dark). */
  base?: string;
  /** One of GUI_STYLES: sets the style and the effects, radius or fonts it depends on. */
  style?: string;
  /** A GUI_PALETTES name: swaps every colour. */
  palette?: string;
  /** One to three of the game's colours (accent, secondary, background): generates every colour. */
  palette_from?: string[];
  /** Light or dark for palette_from (default: from the background colour, else dark). */
  mode?: PaletteMode;
  /** Token overrides, applied last; `buttonStyle` is read as `style`. */
  tokens?: Partial<GuiThemeTokens> & { buttonStyle?: string };
}
export type GuiThemeInput = string | GuiThemeSpec;

export interface NineSliceSpec {
  image?: string;
  sliceCenter?: [number, number, number, number];
  sliceScale?: number;
}

export interface GuiLayoutSpec {
  kind: "list" | "grid";
  direction?: "Vertical" | "Horizontal";
  padding?: number;
  cellSize?: [number, number];
  horizontalAlignment?: "Left" | "Center" | "Right";
  verticalAlignment?: "Top" | "Center" | "Bottom";
  wraps?: boolean;
  /** Gap between items in pixels (design documents, ADR-037); replaces the scale `padding` when given. */
  gap?: number;
  /** Spread items along the fill direction with equal space between them (UIListLayout HorizontalFlex/VerticalFlex). */
  spaceBetween?: boolean;
}

export interface GuiItemSpec {
  name: string;
  /** The figure a results stat or rebirth reward row shows beside its name ("12", "x2.5"). */
  value?: string;
  price?: string;
  rarity?: RarityTier;
  badge?: string;
  /** An RGblox icon name (coin, sword, ...), an image asset URI (rbxassetid://...) or a bare asset id (12345). */
  icon?: string;
  qty?: number;
}

export interface GuiSettingSpec {
  name: string;
  kind: "toggle" | "slider";
  value?: boolean | number;
}

export interface GuiCurrencySpec {
  name: string;
  amount?: string;
  color?: string;
  /** Icon name; default picked from the currency name (Gems: gem, Wins: trophy, anything else: coin). */
  icon?: string;
}

export interface GuiBarSpec {
  name: string;
  label?: string;
  value?: number;
  max?: number;
  color?: string;
  /** Theme colour of the fill when no colour is given (success by default). */
  variant?: GuiNode["variant"];
  icon?: string;
}

export interface GuiNode {
  kind?: GuiNodeKind;
  name: string;
  pos?: [number, number];
  size?: [number, number];
  posOffset?: [number, number];
  sizeOffset?: [number, number];
  anchor?: [number, number];
  bg?: string;
  bgAlpha?: number;
  text?: string;
  placeholder?: string;
  textColor?: string;
  textSize?: number;
  textScaled?: boolean;
  textX?: "Left" | "Center" | "Right";
  textY?: "Top" | "Center" | "Bottom";
  richText?: boolean;
  /** An Enum.Font name, or "display" / "body" for the theme's title and body fonts. */
  font?: string;
  image?: string;
  scaleType?: "Stretch" | "Slice" | "Tile" | "Fit" | "Crop";
  nineSlice?: NineSliceSpec;
  cornerRadius?: number;
  strokeColor?: string;
  strokeThickness?: number;
  gradient?: boolean;
  gradientColors?: [string, string];
  gradientAngle?: number;
  padding?: number | [number, number, number, number];
  aspectRatio?: number;
  minSize?: [number, number];
  maxSize?: [number, number];
  minTextSize?: number;
  maxTextSize?: number;
  uiScale?: number;
  zIndex?: number;
  layoutOrder?: number;
  visible?: boolean;
  clipsDescendants?: boolean;
  autoSize?: "None" | "X" | "Y" | "XY";
  autoCanvasSize?: "None" | "X" | "Y" | "XY";
  selectable?: boolean;
  layout?: GuiLayoutSpec;
  // Composite node options
  title?: string;
  subtitle?: string;
  showClose?: boolean;
  amount?: string;
  showPlus?: boolean;
  label?: string;
  value?: number;
  max?: number;
  barColor?: string;
  rarity?: RarityTier;
  price?: string;
  badge?: string;
  qty?: number;
  items?: GuiItemSpec[];
  tabs?: string[];
  activeTab?: number;
  enabled?: boolean;
  itemsLayout?: GuiLayoutSpec;
  /** Theme colour of a button, or of a bar's fill: primary (accent), secondary, success, danger, surface, warning. */
  variant?: "primary" | "secondary" | "success" | "danger" | "surface" | "warning";
  /** RGblox icon name: the glyph of an icon node, or the leading icon of a button, currency, bar, toast or slot. */
  icon?: string;
  /** Colour of one-colour (system) icons; default the text colour of the surface they sit on. */
  iconColor?: string;
  // Design-document fields (ADR-037): pixel padding, flex fill, an explicit shadow and attributes for the runtime.
  /** UIPadding in pixels: top, right, bottom, left. */
  paddingPx?: [number, number, number, number];
  /** Take the free space along the parent list's fill direction (UIFlexItem FlexMode Fill). */
  flexFill?: boolean;
  /** An explicit UIShadow (pixels) in place of the style's. */
  shadow?: { color: string; transparency: number; blur: number; offset: [number, number] };
  attributes?: Record<string, string | number | boolean>;
  /** Buttons and inputs: only the corner and the given stroke, none of the style's fills, gloss or shadow. */
  plain?: boolean;
  /** UIStroke transparency of a frame's or plain surface's own stroke. */
  strokeTransparency?: number;
  /** Wrap text (default true). */
  textWrapped?: boolean;
  children?: GuiNode[];
}

export interface GuiBlueprint {
  name?: string;
  screenType?: "ScreenGui" | "BillboardGui" | "SurfaceGui";
  template?: GuiTemplateName;
  theme?: GuiThemeInput;
  resetOnSpawn?: boolean;
  ignoreGuiInset?: boolean;
  displayOrder?: number;
  title?: string;
  subtitle?: string;
  items?: GuiItemSpec[];
  tabs?: string[];
  settings?: GuiSettingSpec[];
  currencies?: GuiCurrencySpec[];
  bars?: GuiBarSpec[];
  /** main-menu: the news card's title and text. Without it the card is left out. */
  news?: { title?: string; body?: string };
  /** rebirth: the multiplier now and after the rebirth, such as ["x2", "x3"]. */
  multiplier?: [string, string];
  children?: GuiNode[];
  emitController?: boolean;
  /** Gamepad focus on start, instead of the template's default (design documents: menus yes, HUDs no). */
  focusOnStart?: boolean;
  /** The controller also runs design-document modes, states, actions and responsive views (ADR-037). */
  designRuntime?: boolean;
}

export interface GuiIssue {
  severity: "error" | "warning";
  code: string;
  node: string;
  message: string;
}

export interface GuiViewportMetrics {
  viewport: [number, number];
  minButtonPx: number;
  rootCount: number;
}

export interface GuiQA {
  nodeCount: number;
  guiObjectCount: number;
  interactiveCount: number;
  constraintCount: number;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  viewports: {
    phone: GuiViewportMetrics;
    tablet: GuiViewportMetrics;
    desktop: GuiViewportMetrics;
  };
  issues: GuiIssue[];
}

export interface CompiledGui {
  theme: string;
  tokens: GuiThemeTokens;
  model: RojoModelNode;
  qa: GuiQA;
  /** Icon names used, those drawn from the uploaded atlas, and unknown names that were left out. */
  icons: { used: string[]; fromAtlas: string[]; unknown: string[] };
  controller?: string;
}

export interface CompileGuiOptions {
  /** Icon atlas manifest; icons it holds come from its uploaded image, the rest are drawn natively. */
  atlas?: IconAtlasManifest;
  /** The atlas PNG no longer matches its manifest: the atlas is not drawn from, and QA says why. */
  atlasStale?: boolean;
  /** The manifest on disk is malformed (path and reason): no atlas is used, and QA says why. */
  atlasError?: string;
  /** Findings from outside the compiler (design documents, ADR-037) that count toward the grade. */
  extraIssues?: GuiIssue[];
}

/** What one compile collects while it walks the blueprint. */
interface BuildState {
  count: number;
  atlas?: IconAtlasManifest;
  used: Set<string>;
  fromAtlas: Set<string>;
  /** Unknown icon name to the node that asked for it. */
  unknown: Map<string, string>;
  /** Corner radius (px) of the nearest rounded ancestor while its children compile. */
  radius?: number;
}

const MAX_GUI_NODES = 600;

function round4(n: number): number {
  const r = Math.round(n * 10_000) / 10_000;
  return Object.is(r, -0) ? 0 : r;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function color3Val(c: string | undefined, fallbackHex: string): { Color3: Vec3 } {
  const rgb = parseColor(c ?? fallbackHex, parseColor(fallbackHex));
  return { Color3: rgb };
}

function udim2Scale(sx: number, sy: number, ox = 0, oy = 0): { UDim2: [[number, number], [number, number]] } {
  return {
    UDim2: [
      [round4(sx), Math.round(ox)],
      [round4(sy), Math.round(oy)],
    ],
  };
}

const DEFAULT_THEME = "minimal-dark";

/** Theme tokens that hold colours: any form `parseColor` reads (hex, a colour preset name, an RGB triple). */
const COLOR_TOKENS: ReadonlyArray<keyof GuiPaletteColors> = [
  "bg",
  "surface",
  "surfaceAlt",
  "accent",
  "accent2",
  "success",
  "warning",
  "danger",
  "text",
  "textMuted",
  "stroke",
  "outline",
  "gradientLight",
  "gradientDark",
];

function pickName(kind: "theme" | "style" | "palette", value: unknown, valid: readonly string[]): string {
  const key = String(value).trim().toLowerCase();
  if (!valid.includes(key)) throw new Error(`Unknown ${kind} "${String(value)}"; ${kind === "theme" ? "themes" : `${kind}s`}: ${valid.join(", ")}`);
  return key;
}

/** Base theme, then palette or generated palette, then style, then explicit tokens. Unknown names are errors. */
export function resolveTheme(input?: GuiThemeInput): { name: string; tokens: GuiThemeTokens } {
  const raw: unknown = input;
  if (raw !== undefined && typeof raw !== "string" && !isPlainObject(raw)) {
    throw new Error("theme must be a theme name or { base, style, palette or palette_from, mode, tokens }");
  }
  const spec: GuiThemeSpec = input === undefined || input === "" ? {} : typeof input === "string" ? { base: input } : input;
  const baseName = spec.base === undefined ? DEFAULT_THEME : pickName("theme", spec.base, Object.keys(GUI_THEMES));
  const tokens: GuiThemeTokens = { ...GUI_THEMES[baseName]! };
  let name = baseName;
  if (spec.palette !== undefined && spec.palette_from !== undefined) throw new Error("Give either palette or palette_from, not both");
  if (spec.mode !== undefined && spec.palette_from === undefined) throw new Error("mode applies to palette_from only");
  if (spec.palette !== undefined) {
    const pal = pickName("palette", spec.palette, Object.keys(GUI_PALETTES));
    Object.assign(tokens, paletteFrom(GUI_PALETTES[pal]!.colors, GUI_PALETTES[pal]!.mode));
    name += `+${pal}`;
  } else if (spec.palette_from !== undefined) {
    Object.assign(tokens, paletteFrom(spec.palette_from, spec.mode));
    name += "+palette";
  }
  const overrides: Record<string, unknown> = { ...(isPlainObject(spec.tokens) ? spec.tokens : {}) };
  if (overrides.buttonStyle !== undefined && overrides.style === undefined) overrides.style = overrides.buttonStyle;
  delete overrides.buttonStyle;
  const styleIn = spec.style ?? overrides.style;
  if (styleIn !== undefined) {
    const style = pickName("style", styleIn, GUI_STYLES) as GuiStyle;
    Object.assign(tokens, STYLE_TOKENS[style], { style });
    if (spec.style !== undefined) name += `+${style}`;
  }
  delete overrides.style;
  if (overrides.shadow !== undefined && !GUI_SHADOWS.includes(overrides.shadow as GuiShadow)) {
    throw new Error(`Unknown shadow "${String(overrides.shadow)}"; shadows: ${GUI_SHADOWS.join(", ")}`);
  }
  const unread: Vec3 = [-1, -1, -1];
  for (const k of COLOR_TOKENS) {
    const v = overrides[k];
    if (v !== undefined && parseColor(v as string, unread) === unread) {
      throw new Error(`tokens.${k}: ${JSON.stringify(v)} is not a colour (use #RRGGBB)`);
    }
  }
  let custom = styleIn !== undefined && spec.style === undefined;
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined || !(k in tokens)) continue;
    (tokens as unknown as Record<string, unknown>)[k] = v;
    custom = true;
  }
  if (custom) name += "+custom";
  return { name, tokens };
}

function makeCorner(px: number): RojoModelNode {
  return {
    name: "UICorner",
    className: "UICorner",
    properties: { CornerRadius: { UDim: [0, Math.round(px)] } },
  };
}

function makeStroke(color: string, thickness: number, transparency = 0): RojoModelNode {
  return {
    name: "UIStroke",
    className: "UIStroke",
    properties: {
      Color: color3Val(color, "#334155"),
      Thickness: round4(thickness),
      Transparency: round4(transparency),
      ApplyStrokeMode: { Enum: "Border" },
    },
  };
}

function makeGradient(lightHex: string, darkHex: string, angle = 90): RojoModelNode {
  return {
    name: "UIGradient",
    className: "UIGradient",
    properties: {
      Rotation: Math.round(angle),
      Color: colorSeq([
        [0, parseColor(lightHex)],
        [1, parseColor(darkHex)],
      ]),
    },
  };
}

function makePadding(p: number | [number, number, number, number]): RojoModelNode {
  const [top, right, bottom, left] = Array.isArray(p) ? p : [p, p, p, p];
  return {
    name: "UIPadding",
    className: "UIPadding",
    properties: {
      PaddingTop: { UDim: [round4(top), 0] },
      PaddingRight: { UDim: [round4(right), 0] },
      PaddingBottom: { UDim: [round4(bottom), 0] },
      PaddingLeft: { UDim: [round4(left), 0] },
    },
  };
}

function makeAspect(ratio: number): RojoModelNode {
  return {
    name: "UIAspectRatioConstraint",
    className: "UIAspectRatioConstraint",
    properties: {
      AspectRatio: round4(ratio),
      AspectType: { Enum: "FitWithinMaxSize" },
      DominantAxis: { Enum: "Width" },
    },
  };
}

function makeSizeConstraint(minSize?: [number, number], maxSize?: [number, number]): RojoModelNode {
  const props: Record<string, unknown> = {};
  if (minSize) props.MinSize = { Vector2: [Math.round(minSize[0]), Math.round(minSize[1])] };
  if (maxSize) props.MaxSize = { Vector2: [Math.round(maxSize[0]), Math.round(maxSize[1])] };
  return { name: "UISizeConstraint", className: "UISizeConstraint", properties: props };
}

function makeTextConstraint(minText = 11, maxText = 32): RojoModelNode {
  return {
    name: "UITextSizeConstraint",
    className: "UITextSizeConstraint",
    properties: {
      MinTextSize: Math.round(minText),
      MaxTextSize: Math.round(maxText),
    },
  };
}

function makeLayoutNode(spec: GuiLayoutSpec): RojoModelNode {
  if (spec.kind === "grid") {
    const cell = spec.cellSize ?? [0.23, 0.44];
    const pad = spec.padding ?? 0.025;
    return {
      name: "UIGridLayout",
      className: "UIGridLayout",
      properties: {
        CellSize: udim2Scale(cell[0], cell[1]),
        CellPadding: udim2Scale(pad, pad),
        FillDirection: { Enum: spec.direction ?? "Horizontal" },
        HorizontalAlignment: { Enum: spec.horizontalAlignment ?? "Left" },
        VerticalAlignment: { Enum: spec.verticalAlignment ?? "Top" },
        SortOrder: { Enum: "LayoutOrder" },
      },
    };
  }
  const props: Record<string, unknown> = {
    FillDirection: { Enum: spec.direction ?? "Vertical" },
    HorizontalAlignment: { Enum: spec.horizontalAlignment ?? "Center" },
    VerticalAlignment: { Enum: spec.verticalAlignment ?? "Top" },
    Padding: { UDim: spec.gap !== undefined ? [0, Math.round(spec.gap)] : [round4(spec.padding ?? 0.03), 0] },
    SortOrder: { Enum: "LayoutOrder" },
  };
  if (spec.wraps) props.Wraps = true;
  if (spec.spaceBetween) props[(spec.direction ?? "Vertical") === "Horizontal" ? "HorizontalFlex" : "VerticalFlex"] = { Enum: "SpaceBetween" };
  return { name: "UIListLayout", className: "UIListLayout", properties: props };
}

function applyNineSlice(props: Record<string, unknown>, spec?: NineSliceSpec): void {
  if (!spec) return;
  if (spec.image) props.Image = spec.image;
  props.ScaleType = { Enum: "Slice" };
  const c = spec.sliceCenter ?? [16, 16, 48, 48];
  props.SliceCenter = {
    Rect: [
      [Math.round(c[0]), Math.round(c[1])],
      [Math.round(c[2]), Math.round(c[3])],
    ],
  };
  props.SliceScale = round4(spec.sliceScale ?? 1);
}

/** A node's font: its Enum.Font name, the theme's fonts for "display" and "body", else the fallback. */
function fontFor(node: GuiNode, tokens: GuiThemeTokens, fallback: string): string {
  if (node.font === "display") return tokens.font;
  if (node.font === "body") return tokens.bodyFont;
  return node.font ?? fallback;
}

function makeTextProps(
  node: GuiNode,
  tokens: GuiThemeTokens,
  defaults: {
    text?: string;
    color?: string;
    font?: string;
    textScaled?: boolean;
    xAlign?: "Left" | "Center" | "Right";
    yAlign?: "Top" | "Center" | "Bottom";
  },
): Record<string, unknown> {
  const scaled = node.textScaled ?? defaults.textScaled ?? true;
  const props: Record<string, unknown> = {
    Text: node.text ?? defaults.text ?? "",
    TextColor3: color3Val(node.textColor, defaults.color ?? tokens.text),
    Font: { Enum: fontFor(node, tokens, defaults.font ?? tokens.bodyFont) },
    TextScaled: scaled,
    TextWrapped: node.textWrapped ?? true,
    TextXAlignment: { Enum: node.textX ?? defaults.xAlign ?? "Center" },
    TextYAlignment: { Enum: node.textY ?? defaults.yAlign ?? "Center" },
  };
  if (!scaled && node.textSize) props.TextSize = node.textSize;
  if (node.richText) props.RichText = true;
  return props;
}

function relLuminance(rgb: Vec3): number {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

function wcagContrast(a: Vec3, b: Vec3): number {
  const l1 = relLuminance(a);
  const l2 = relLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function contrastText(bgHex: string): string {
  const bgRgb = parseColor(bgHex, parseColor("#181B22"));
  const darkRgb = parseColor("#0F172A");
  const lightRgb = parseColor("#FFFFFF");
  return wcagContrast(bgRgb, darkRgb) >= wcagContrast(bgRgb, lightRgb) ? "#0F172A" : "#FFFFFF";
}

const ASSET_URI = /^(rbxassetid|rbxasset|rbxthumb|rbxhttp|https?):\/\//i;

/** A grid item's art: an RGblox icon name, or an image (a content URI, or a bare asset id such as 12345). */
function gridItemArt(art: unknown): { icon?: string; image?: string } {
  if (art === undefined || art === null || art === "") return {};
  const v = String(art);
  if (/^\d{1,20}$/.test(v)) return { image: `rbxassetid://${v}` };
  return ASSET_URI.test(v) ? { image: v } : { icon: v };
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_v, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return row[b.length]!;
}

/** The closest icon name: a prefix match ("rocketship": rocket) or at most two edits ("coins": coin). */
export function suggestIcon(name: string): string | undefined {
  const n = name.toLowerCase().trim();
  let best: string | undefined;
  let bestScore = Infinity;
  for (const cand of ICON_NAMES) {
    const d = editDistance(n, cand);
    const prefix = n.length >= 3 && (n.startsWith(cand) || cand.startsWith(n));
    if (d > 2 && !prefix) continue;
    const score = prefix ? Math.min(d, 2) : d;
    if (score < bestScore) {
      best = cand;
      bestScore = score;
    }
  }
  return best;
}

const CURRENCY_ICONS: Array<[RegExp, string]> = [
  [/\b(gems?|diamonds?|crystals?|jewels?|rub(y|ies)|emeralds?|sapphires?)\b/, "gem"],
  [/\b(cash|money|bucks?|dollars?|bills?)\b/, "cash"],
  [/\b(wins?|trophy|trophies|cups?|victor(y|ies))\b/, "trophy"],
  [/\b(kills?|skulls?|bones?)\b/, "skull"],
  [/\b(rebirths?|prestiges?)\b/, "refresh"],
  [/\b(stars?|shards?)\b/, "star"],
  [/\b(hearts?|lives|life)\b/, "heart"],
  [/\b(energy|power|volts?|bolts?)\b/, "bolt"],
  [/\bkeys?\b/, "key"],
  [/\beggs?\b/, "egg"],
  [/\b(luck|clovers?)\b/, "clover"],
];

/** The icon a currency pill shows when its spec names none: guessed from whole words of its name, coin otherwise. */
export function currencyIcon(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
  return CURRENCY_ICONS.find(([re]) => re.test(words))?.[1] ?? "coin";
}

function mixHex(a: string, b: string, t: number): string {
  const ca = parseColor(a);
  const cb = parseColor(b);
  const hex = (i: number) =>
    Math.round((ca[i]! + (cb[i]! - ca[i]!) * t) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(0)}${hex(1)}${hex(2)}`.toUpperCase();
}

/**
 * An icon for a composite: the uploaded atlas cell when the atlas holds it, else native frames. An unknown name is
 * recorded for a QA warning and yields nothing, so a typo never breaks the build.
 */
function iconChild(state: BuildState, raw: unknown, placement: IconPlacement, at: string): RojoModelNode | undefined {
  // Blueprints arrive as JSON, so a number or object can stand where a name belongs; it is reported, never thrown on.
  const icon = typeof raw === "string" ? raw : String(raw);
  if (!isIconName(icon)) {
    if (!state.unknown.has(icon)) state.unknown.set(icon, at);
    return undefined;
  }
  state.used.add(icon);
  if (state.atlas?.image && state.atlas.icons[icon]) state.fromAtlas.add(icon);
  return iconNode(icon, { ...placement, atlas: state.atlas });
}

/** Lays a container out as [icon][text filling the rest]: a horizontal list with the label set to fill. */
function leadingIconRow(target: RojoModelNode, glyph: RojoModelNode, label: RojoModelNode, padded: boolean): void {
  glyph.properties = { ...glyph.properties, LayoutOrder: 1 };
  label.properties = { ...label.properties, LayoutOrder: 2 };
  label.children = [{ name: "UIFlexItem", className: "UIFlexItem", properties: { FlexMode: { Enum: "Fill" } } }, ...(label.children ?? [])];
  target.children ??= [];
  target.children.push({
    name: "UIListLayout",
    className: "UIListLayout",
    properties: {
      FillDirection: { Enum: "Horizontal" },
      HorizontalAlignment: { Enum: "Center" },
      VerticalAlignment: { Enum: "Center" },
      SortOrder: { Enum: "LayoutOrder" },
      Padding: { UDim: [0.03, 0] },
    },
  });
  if (padded) {
    target.children.push({
      name: "UIPadding",
      className: "UIPadding",
      properties: { PaddingLeft: { UDim: [0.05, 0] }, PaddingRight: { UDim: [0.05, 0] } },
    });
  }
  target.children.push(glyph, label);
}

function makeTopGloss(cornerPx: number): RojoModelNode {
  return {
    name: "TopGloss",
    className: "Frame",
    properties: {
      Size: udim2Scale(0.96, 0.42),
      Position: udim2Scale(0.5, 0.06),
      AnchorPoint: { Vector2: [0.5, 0] },
      BackgroundColor3: color3Val("#FFFFFF", "#FFFFFF"),
      BackgroundTransparency: 0.72,
      BorderSizePixel: 0,
      Active: false,
      ZIndex: 1,
    },
    children: [
      makeCorner(nest(cornerPx)),
      {
        name: "GlossFade",
        className: "UIGradient",
        properties: {
          Rotation: 90,
          Transparency: numSeq([
            [0, 0],
            [1, 1],
          ]),
        },
      },
    ],
  };
}

function variantColor(variant: GuiNode["variant"], tokens: GuiThemeTokens): string {
  switch (variant) {
    case "secondary":
      return tokens.accent2;
    case "success":
      return tokens.success;
    case "warning":
      return tokens.warning;
    case "danger":
      return tokens.danger;
    case "surface":
      return tokens.surfaceAlt;
    default:
      return tokens.accent;
  }
}

/** Radius for a child of a rounded surface: always smaller, so nested corners stay concentric. */
function nest(r: number): number {
  if (r >= 99) return 99;
  return r <= 2 ? 0 : r - Math.max(2, Math.round(r * 0.25));
}

/** A node's radius: as asked at the top level, below its nearest rounded ancestor's inside one. */
function fitRadius(state: BuildState, desired: number): number {
  const r = Math.max(0, Math.round(desired));
  return state.radius === undefined ? r : Math.min(r, nest(state.radius));
}

/** Radius for a part drawn inside a surface of radius `parent`; a square or pill surface defers to the nearest rounded ancestor. */
function insideRadius(state: BuildState, parent: number, desired: number): number {
  return parent > 0 && parent < 99 ? Math.min(Math.max(0, Math.round(desired)), nest(parent)) : fitRadius(state, desired);
}

/** Tracks and switches: pills, except in the square styles. */
function pillRadius(tokens: GuiThemeTokens, state: BuildState, parent: number): number {
  return tokens.cornerRadius >= 6 ? 99 : insideRadius(state, parent, tokens.cornerRadius);
}

function strokeColorFor(tokens: GuiThemeTokens): string {
  switch (STYLE_LOOKS[tokens.style].stroke) {
    case "outline":
      return tokens.outline;
    case "accent":
      return tokens.accent;
    case "rim":
      return "#FFFFFF";
    default:
      return tokens.stroke;
  }
}

/** The style's stroke; an explicit colour (rarity, a node's strokeColor) always draws, even in strokeless styles. */
function styleStroke(tokens: GuiThemeTokens, part: Part, override?: { color?: string; thickness?: number }): RojoModelNode | undefined {
  const look = STYLE_LOOKS[tokens.style];
  if (look.stroke === "none" && !override?.color && override?.thickness === undefined) return undefined;
  const thickness = override?.thickness ?? (part === "panel" ? tokens.strokeThickness : Math.max(1, tokens.strokeThickness * 0.85));
  const node = makeStroke(override?.color ?? strokeColorFor(tokens), thickness, look.strokeTransparency);
  if (tokens.style === "pixel") node.properties!.LineJoinMode = { Enum: "Miter" };
  return node;
}

/** Keypoints of a control's shading gradient (top to bottom), or undefined when the style fills controls flat. */
function controlStops(tokens: GuiThemeTokens, fill: string): Array<[number, Vec3]> | undefined {
  switch (STYLE_LOOKS[tokens.style].controlFill) {
    case "gloss":
      return [
        [0, [1, 1, 1]],
        [1, parseColor(fill)],
      ];
    case "tone":
      return [
        [0, [1, 1, 1]],
        [1, parseColor("#B4B4B4")],
      ];
    case "cel":
      return [
        [0, [1, 1, 1]],
        [0.6, [1, 1, 1]],
        [0.605, [0.78, 0.78, 0.78]],
        [1, [0.78, 0.78, 0.78]],
      ];
    default:
      return undefined;
  }
}

/** Button and bar-fill shading: a white gradient (glossy), a tone (bevel, ornate) or a hard two-tone step (chunky). */
function controlFill(tokens: GuiThemeTokens, fill: string): RojoModelNode | undefined {
  const stops = controlStops(tokens, fill);
  return stops && { name: "UIGradient", className: "UIGradient", properties: { Rotation: 90, Color: colorSeq(stops) } };
}

/**
 * The colour a control shows at height t (0 top, 1 bottom): UIGradient multiplies the fill, so a cut-out painted
 * inside the control must use this colour to read as a hole, not as a patch.
 */
function shownFill(tokens: GuiThemeTokens, fill: string, t: number): string {
  const stops = controlStops(tokens, fill);
  if (!stops) return fill;
  let mult = stops[stops.length - 1]![1];
  for (let i = 1; i < stops.length; i++) {
    const [ta, ca] = stops[i - 1]!;
    const [tb, cb] = stops[i]!;
    if (t > tb) continue;
    const f = tb > ta ? (t - ta) / (tb - ta) : 0;
    mult = [0, 1, 2].map((j) => ca[j]! + (cb[j]! - ca[j]!) * f) as Vec3;
    break;
  }
  const base = parseColor(fill);
  const hex = (j: number) =>
    Math.round(Math.min(1, base[j]! * mult[j]!) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(0)}${hex(1)}${hex(2)}`.toUpperCase();
}

const PART_INDEX: Record<Part, 0 | 1 | 2> = { panel: 0, card: 1, control: 2 };

/**
 * The theme's shadow as a UIShadow, which Roblox draws behind its parent and rounds with its UICorner, so it needs no
 * sibling frame and never takes a slot in a layout. Hard shadows have no blur; bevel's is a lip in a darker shade of
 * the surface; glow is a centred blur in the accent colour.
 */
function makeShadow(tokens: GuiThemeTokens, part: Part, fill: string): RojoModelNode | undefined {
  if (tokens.shadow === "none") return undefined;
  const look = STYLE_LOOKS[tokens.style];
  const parts: readonly Part[] = look.shadowParts.length > 0 ? look.shadowParts : ["panel"];
  if (!parts.includes(part)) return undefined;
  const k = PART_INDEX[part];
  let color = tokens.outline;
  let blur = 0;
  let off: [number, number] = [0, 0];
  let transparency = 0;
  if (tokens.shadow === "glow") {
    color = tokens.accent;
    blur = [0.04, 0.12, 0.25][k]!;
    transparency = part === "panel" ? 0.65 : 0.45;
  } else if (tokens.shadow === "hard") {
    if (tokens.style === "bevel") color = mixHex(fill, "#000000", 0.45);
    off = [tokens.style === "pixel" ? [0.008, 0.025, 0.03][k]! : 0, [0.012, 0.06, 0.1][k]!];
  } else {
    blur = [0.05, 0.15, 0.2][k]!;
    off = [0, [0.012, 0.04, 0.06][k]!];
    transparency = tokens.style === "soft" ? 0.72 : 0.55;
  }
  return {
    name: "UIShadow",
    className: "UIShadow",
    properties: {
      Color: color3Val(color, "#000000"),
      Transparency: transparency,
      BlurRadius: { UDim: [blur, 0] },
      Offset: udim2Scale(off[0], off[1]),
      ShowBehindParent: false,
    },
  };
}

/** Tactical rail or ornate inner border on a panel; never inside a layout, where a frame would take a slot. */
function panelExtra(tokens: GuiThemeTokens, radius: number): RojoModelNode | undefined {
  const extra = STYLE_LOOKS[tokens.style].extra;
  if (extra === "rail") {
    return {
      name: "Rail",
      className: "Frame",
      properties: {
        AnchorPoint: { Vector2: [0, 0.5] },
        Position: udim2Scale(0, 0.5),
        Size: udim2Scale(0, 1, 3, -16),
        BackgroundColor3: color3Val(tokens.accent, tokens.accent),
        BorderSizePixel: 0,
      },
    };
  }
  if (extra === "inner") {
    return {
      name: "InnerBorder",
      className: "Frame",
      properties: {
        AnchorPoint: { Vector2: [0.5, 0.5] },
        Position: udim2Scale(0.5, 0.5),
        Size: udim2Scale(1, 1, -12, -12),
        BackgroundTransparency: 1,
        BorderSizePixel: 0,
      },
      children: [makeCorner(nest(radius)), makeStroke(tokens.accent, 1, 0.45)],
    };
  }
  return undefined;
}

/** A bar fill: the style's control shading and, with gloss on, the top highlight. */
function fillShading(tokens: GuiThemeTokens, fill: string, radius: number): RojoModelNode[] {
  const out: RojoModelNode[] = [];
  const g = controlFill(tokens, fill);
  if (g) out.push(g);
  if (tokens.gloss) out.push(makeTopGloss(radius));
  return out;
}

interface DecoOptions {
  fill: string;
  radius: number;
  /** Stroke colour or thickness to use instead of the style's; false for none. */
  stroke?: { color?: string; thickness?: number } | false;
  /** Panels: explicit gradient colours, or false for none. */
  gradient?: [string, string] | false;
  gradientAngle?: number;
  /** The node lays its children out, so no decoration frames may be added. */
  layout?: boolean;
  /** A 9-slice image draws the surface: corner and stroke only. */
  image?: boolean;
  noShadow?: boolean;
}

/** Corner, stroke, shading, shadow, gloss and extras for one surface, as the theme's style draws it. */
function decorate(tokens: GuiThemeTokens, part: Part, o: DecoOptions): RojoModelNode[] {
  const look = STYLE_LOOKS[tokens.style];
  const out: RojoModelNode[] = [makeCorner(o.radius)];
  if (o.stroke !== false) {
    const st = styleStroke(tokens, part, o.stroke);
    if (st) out.push(st);
  }
  if (o.image) return out;
  if (part === "panel" && o.gradient !== false && (look.panelFill === "gradient" || o.gradient)) {
    const [a, b] = o.gradient || [tokens.gradientLight, tokens.gradientDark];
    out.push(makeGradient(a, b, o.gradientAngle ?? tokens.gradientAngle));
  }
  if (part === "control") {
    const g = controlFill(tokens, o.fill);
    if (g) out.push(g);
  }
  if (!o.noShadow) {
    const sh = makeShadow(tokens, part, o.fill);
    if (sh) out.push(sh);
  }
  if (part === "control" && tokens.gloss && !o.layout) out.push(makeTopGloss(o.radius));
  if (part === "panel" && !o.layout) {
    const ex = panelExtra(tokens, o.radius);
    if (ex) out.push(ex);
  }
  return out;
}

function compileGuiNode(node: GuiNode, tokens: GuiThemeTokens, state: BuildState): RojoModelNode {
  state.count += 1;
  if (state.count > MAX_GUI_NODES) {
    throw new Error(`GUI exceeds ${MAX_GUI_NODES} instances; split screens or paginate lists`);
  }

  const kind: GuiNodeKind = node.kind ?? "frame";
  const pos = node.pos ?? [0, 0];
  const size = node.size ?? [1, 1];
  const posOff = node.posOffset ?? [0, 0];
  const sizeOff = node.sizeOffset ?? [0, 0];

  const baseProps = (bgHex?: string, alpha?: number): Record<string, unknown> => {
    const props: Record<string, unknown> = {
      Size: udim2Scale(size[0], size[1], sizeOff[0], sizeOff[1]),
      Position: udim2Scale(pos[0], pos[1], posOff[0], posOff[1]),
      BackgroundColor3: color3Val(node.bg, bgHex ?? tokens.surface),
      BackgroundTransparency: round4(node.bgAlpha ?? alpha ?? 0),
      BorderSizePixel: 0,
    };
    if (node.anchor) props.AnchorPoint = { Vector2: [round4(node.anchor[0]), round4(node.anchor[1])] };
    if (node.zIndex !== undefined) props.ZIndex = Math.round(node.zIndex);
    if (node.layoutOrder !== undefined) props.LayoutOrder = Math.round(node.layoutOrder);
    if (node.visible !== undefined) props.Visible = node.visible;
    if (node.clipsDescendants) props.ClipsDescendants = true;
    if (node.autoSize) props.AutomaticSize = { Enum: node.autoSize };
    return props;
  };

  const attachModifiers = (target: RojoModelNode, isText = false, isInteractive = false, radius?: number): RojoModelNode => {
    target.children ??= [];
    if (node.layout) target.children.push(makeLayoutNode(node.layout));
    if (node.padding !== undefined) target.children.push(makePadding(node.padding));
    if (node.paddingPx) {
      const [t, r, b, l] = node.paddingPx;
      target.children.push({
        name: "UIPadding",
        className: "UIPadding",
        properties: { PaddingTop: { UDim: [0, Math.round(t)] }, PaddingRight: { UDim: [0, Math.round(r)] }, PaddingBottom: { UDim: [0, Math.round(b)] }, PaddingLeft: { UDim: [0, Math.round(l)] } },
      });
    }
    if (node.flexFill) target.children.push({ name: "UIFlexItem", className: "UIFlexItem", properties: { FlexMode: { Enum: "Fill" } } });
    if (node.shadow) {
      const sh = node.shadow;
      target.children.push({
        name: "UIShadow",
        className: "UIShadow",
        properties: {
          Color: color3Val(sh.color, "#000000"),
          Transparency: round4(sh.transparency),
          BlurRadius: { UDim: [0, Math.round(sh.blur)] },
          Offset: udim2Scale(0, 0, Math.round(sh.offset[0]), Math.round(sh.offset[1])),
          ShowBehindParent: false,
        },
      });
    }
    if (node.attributes) target.attributes = { ...node.attributes };
    if (node.aspectRatio !== undefined) target.children.push(makeAspect(node.aspectRatio));
    if (node.minSize || node.maxSize) target.children.push(makeSizeConstraint(node.minSize, node.maxSize));
    if (isText && (node.textScaled ?? true)) {
      target.children.push(makeTextConstraint(node.minTextSize ?? 11, node.maxTextSize ?? 32));
    }
    if (isInteractive || node.uiScale !== undefined) {
      target.children.push({
        name: "UIScale",
        className: "UIScale",
        properties: { Scale: round4(node.uiScale ?? 1) },
      });
    }
    if (node.children) {
      const outer = state.radius;
      if (radius !== undefined && radius > 0 && radius < 99) state.radius = radius;
      for (const child of node.children) {
        target.children.push(compileGuiNode(child, tokens, state));
      }
      state.radius = outer;
    }
    return target;
  };

  const R = tokens.cornerRadius;
  /** This node's corner: as given, else the theme's, kept below the nearest rounded ancestor's. */
  const ownRadius = (desired = R): number => (node.cornerRadius !== undefined ? Math.max(0, Math.round(node.cornerRadius)) : fitRadius(state, desired));
  const hasLayout = Boolean(node.layout);
  const strokeIn = node.strokeColor !== undefined || node.strokeThickness !== undefined ? { color: node.strokeColor, thickness: node.strokeThickness } : undefined;
  /** A plain surface (design documents, ADR-037): its corner and its own stroke only. */
  const plainDeco = (r: number): RojoModelNode[] =>
    node.strokeColor !== undefined && node.strokeThickness !== undefined ? [makeCorner(r), makeStroke(node.strokeColor, node.strokeThickness, node.strokeTransparency)] : [makeCorner(r)];

  // --- Composite Components (ForgeGUI Kits) ---
  if (kind === "header") {
    const r = ownRadius();
    const headerNode: RojoModelNode = {
      name: node.name || "Header",
      className: "Frame",
      properties: baseProps(tokens.surfaceAlt, 0),
      children: [
        ...decorate(tokens, "card", { fill: node.bg ?? tokens.surfaceAlt, radius: r, layout: hasLayout, stroke: strokeIn }),
        {
          name: "TitleLabel",
          className: "TextLabel",
          properties: {
            Size: udim2Scale(node.showClose === false ? 0.94 : 0.78, 0.72),
            Position: udim2Scale(0.04, 0.5),
            AnchorPoint: { Vector2: [0, 0.5] },
            BackgroundTransparency: 1,
            BorderSizePixel: 0,
            ...makeTextProps(node, tokens, {
              text: node.title ?? node.text ?? "PANEL",
              font: tokens.font,
              xAlign: "Left",
            }),
          },
          children: [makeTextConstraint(13, 30)],
        },
      ],
    };
    if (node.showClose !== false) {
      const glyph = iconChild(state, "close", { size: [0.56, 0.56], ink: contrastText(tokens.danger), surface: shownFill(tokens, tokens.danger, 0.5) }, "CloseButton");
      headerNode.children!.push({
        name: "CloseButton",
        className: "TextButton",
        properties: {
          Size: udim2Scale(0.11, 0.78),
          Position: udim2Scale(0.97, 0.5),
          AnchorPoint: { Vector2: [1, 0.5] },
          BackgroundColor3: color3Val(undefined, tokens.danger),
          BorderSizePixel: 0,
          AutoButtonColor: true,
          Selectable: true,
          Text: "",
        },
        children: [
          ...decorate(tokens, "control", { fill: tokens.danger, radius: insideRadius(state, r, R) }),
          makeAspect(1),
          { name: "UIScale", className: "UIScale", properties: { Scale: 1 } },
          glyph!,
        ],
      });
    }
    return attachModifiers(headerNode, false, false, r);
  }

  if (kind === "currency") {
    const pillColor = node.bg ?? tokens.surface;
    const accent = node.barColor ?? tokens.accent;
    const r = ownRadius();
    const glyph = iconChild(
      state,
      node.icon ?? currencyIcon(node.name ?? ""),
      { size: [0.2, 0.86], pos: [0.04, 0.5], anchor: [0, 0.5], ink: node.iconColor ?? accent, surface: pillColor, zIndex: 2 },
      node.name || "CurrencyPill",
    );
    const pill: RojoModelNode = {
      name: node.name || "CurrencyPill",
      className: "Frame",
      properties: baseProps(pillColor, 0.05),
      children: [
        ...decorate(tokens, "card", {
          fill: pillColor,
          radius: r,
          layout: hasLayout,
          stroke: node.barColor !== undefined ? { color: node.strokeColor ?? node.barColor, thickness: node.strokeThickness } : strokeIn,
        }),
        ...(glyph ? [glyph] : []),
        {
          name: "AmountLabel",
          className: "TextLabel",
          properties: {
            Size: udim2Scale(node.showPlus !== false ? 0.52 : 0.7, 0.74),
            Position: udim2Scale(0.26, 0.5),
            AnchorPoint: { Vector2: [0, 0.5] },
            BackgroundTransparency: 1,
            BorderSizePixel: 0,
            Text: node.amount ?? node.text ?? "1,250",
            TextColor3: color3Val(node.textColor, tokens.text),
            Font: { Enum: tokens.font },
            TextScaled: true,
            TextWrapped: true,
            TextXAlignment: { Enum: "Left" },
          },
          children: [makeTextConstraint(12, 24)],
        },
      ],
    };
    if (node.showPlus !== false) {
      const plus = iconChild(state, "plus", { size: [0.6, 0.6], ink: contrastText(tokens.success), surface: shownFill(tokens, tokens.success, 0.5) }, "AddButton");
      pill.children!.push({
        name: "AddButton",
        className: "TextButton",
        properties: {
          Size: udim2Scale(0.18, 0.78),
          Position: udim2Scale(0.95, 0.5),
          AnchorPoint: { Vector2: [1, 0.5] },
          BackgroundColor3: color3Val(undefined, tokens.success),
          BorderSizePixel: 0,
          AutoButtonColor: true,
          Selectable: true,
          Text: "",
        },
        children: [
          ...decorate(tokens, "control", { fill: tokens.success, radius: insideRadius(state, r, R) }),
          makeAspect(1),
          { name: "UIScale", className: "UIScale", properties: { Scale: 1 } },
          plus!,
        ],
      });
    }
    return attachModifiers(pill, false, false, r);
  }

  if (kind === "bar") {
    const val = node.value ?? 75;
    const max = Math.max(1, node.max ?? 100);
    const ratio = clamp(val / max, 0.02, 1);
    const fillHex = node.barColor ?? (node.variant ? variantColor(node.variant, tokens) : tokens.success);
    const r = ownRadius();
    const fillR = insideRadius(state, r, r);
    const barNode: RojoModelNode = {
      name: node.name || "ProgressBar",
      className: "Frame",
      properties: baseProps(tokens.bg, 0.1),
      children: [
        ...decorate(tokens, "card", { fill: node.bg ?? tokens.bg, radius: r, layout: hasLayout, stroke: strokeIn }),
        {
          name: "Fill",
          className: "Frame",
          properties: {
            Size: udim2Scale(ratio, 0.86),
            Position: udim2Scale(0.01, 0.5),
            AnchorPoint: { Vector2: [0, 0.5] },
            BackgroundColor3: color3Val(fillHex, tokens.success),
            BorderSizePixel: 0,
          },
          children: [makeCorner(fillR), ...fillShading(tokens, fillHex, fillR)],
        },
        {
          // With an icon over the bar's left end, the label centres in the rest of the bar so long text clears it.
          name: "BarLabel",
          className: "TextLabel",
          properties: {
            Size: udim2Scale(node.icon ? 0.82 : 0.92, 0.82),
            Position: udim2Scale(node.icon ? 0.55 : 0.5, 0.5),
            AnchorPoint: { Vector2: [0.5, 0.5] },
            BackgroundTransparency: 1,
            BorderSizePixel: 0,
            ZIndex: 2,
            Text: node.label ?? node.text ?? `${val} / ${max}`,
            TextColor3: color3Val(node.textColor, tokens.text),
            Font: { Enum: tokens.bodyFont },
            TextScaled: true,
            TextStrokeTransparency: 0.4,
          },
          children: [makeTextConstraint(11, 20)],
        },
      ],
    };
    if (node.icon) {
      const glyph = iconChild(
        state,
        node.icon,
        // 1.5 bar heights, but never wider than a quarter of the bar: on chunky bars it ends before the label starts.
        { size: [0.26, 1.5], pos: [0, 0.5], anchor: [0.5, 0.5], ink: node.iconColor ?? fillHex, surface: tokens.bg, zIndex: 3 },
        node.name || "ProgressBar",
      );
      if (glyph) barNode.children!.push(glyph);
    }
    return attachModifiers(barNode, false, false, r);
  }

  if (kind === "slot") {
    const rarity = node.rarity ?? "common";
    const rarityHex = RARITY_COLORS[rarity];
    const hasPrice = Boolean(node.price);
    const tile = mixHex(tokens.surfaceAlt, rarityHex, 0.75);
    const r = ownRadius();
    const innerR = insideRadius(state, r, R);
    const glyph =
      node.icon && !node.image
        ? iconChild(state, node.icon, { size: [0.84, 0.84], ink: node.iconColor ?? contrastText(tile), surface: tile }, node.name || "ItemSlot")
        : undefined;
    const slotNode: RojoModelNode = {
      name: node.name || "ItemSlot",
      className: "Frame",
      properties: baseProps(tokens.surfaceAlt, 0.02),
      children: [
        ...decorate(tokens, "card", {
          fill: node.bg ?? tokens.surfaceAlt,
          radius: r,
          layout: hasLayout,
          stroke: { color: node.strokeColor ?? rarityHex, thickness: node.strokeThickness ?? Math.max(2, tokens.strokeThickness) },
        }),
        {
          name: "IconArea",
          className: node.image ? "ImageLabel" : "Frame",
          properties: node.image
            ? {
                Size: udim2Scale(0.76, hasPrice ? 0.42 : 0.6),
                Position: udim2Scale(0.5, 0.08),
                AnchorPoint: { Vector2: [0.5, 0] },
                BackgroundTransparency: 1,
                BorderSizePixel: 0,
                Image: node.image,
                ScaleType: { Enum: "Fit" },
              }
            : {
                Size: udim2Scale(0.68, hasPrice ? 0.4 : 0.56),
                Position: udim2Scale(0.5, 0.1),
                AnchorPoint: { Vector2: [0.5, 0] },
                BackgroundColor3: color3Val(rarityHex, rarityHex),
                BackgroundTransparency: 0.25,
                BorderSizePixel: 0,
              },
          children: [makeCorner(innerR), makeAspect(1), ...(glyph ? [glyph] : [])],
        },
        {
          name: "ItemTitle",
          className: "TextLabel",
          properties: {
            Size: udim2Scale(0.9, 0.18),
            Position: udim2Scale(0.5, hasPrice ? 0.5 : 0.72),
            AnchorPoint: { Vector2: [0.5, 0] },
            BackgroundTransparency: 1,
            BorderSizePixel: 0,
            Text: node.title ?? node.name,
            TextColor3: color3Val(node.textColor, tokens.text),
            Font: { Enum: tokens.bodyFont },
            TextScaled: true,
            TextWrapped: true,
          },
          children: [makeTextConstraint(11, 18)],
        },
      ],
    };
    if (node.badge || node.qty !== undefined) {
      slotNode.children!.push({
        name: "Badge",
        className: "TextLabel",
        properties: {
          Size: udim2Scale(0.42, 0.18),
          Position: udim2Scale(0.94, 0.06),
          AnchorPoint: { Vector2: [1, 0] },
          BackgroundColor3: color3Val(rarityHex, rarityHex),
          BorderSizePixel: 0,
          ZIndex: 3,
          Text: node.badge ?? `x${node.qty ?? 1}`,
          TextColor3: color3Val(contrastText(rarityHex), "#0F172A"),
          Font: { Enum: tokens.font },
          TextScaled: true,
        },
        children: [makeCorner(innerR), makeTextConstraint(10, 14)],
      });
    }
    if (hasPrice) {
      slotNode.children!.push({
        name: "ActionButton",
        className: "TextButton",
        properties: {
          Size: udim2Scale(0.88, 0.28),
          Position: udim2Scale(0.5, 0.94),
          AnchorPoint: { Vector2: [0.5, 1] },
          BackgroundColor3: color3Val(undefined, tokens.success),
          BorderSizePixel: 0,
          AutoButtonColor: true,
          Selectable: true,
          Text: node.price!,
          TextColor3: color3Val(contrastText(tokens.success), "#FFFFFF"),
          Font: { Enum: tokens.font },
          TextScaled: true,
        },
        children: [
          ...decorate(tokens, "control", { fill: tokens.success, radius: innerR }),
          makeTextConstraint(11, 20),
          { name: "UIScale", className: "UIScale", properties: { Scale: 1 } },
        ],
      });
    }
    return attachModifiers(slotNode, false, false, r);
  }

  if (kind === "grid") {
    const gridLayout: GuiLayoutSpec = node.itemsLayout ?? {
      kind: "grid",
      cellSize: [0.23, 0.44],
      padding: 0.02,
    };
    const gridR = ownRadius();
    const scrollNode: RojoModelNode = {
      name: node.name || "ItemGrid",
      className: "ScrollingFrame",
      properties: {
        ...baseProps(tokens.bg, 0.35),
        CanvasSize: udim2Scale(0, 0),
        AutomaticCanvasSize: { Enum: node.autoCanvasSize ?? "Y" },
        ScrollBarThickness: 6,
        ScrollBarImageColor3: color3Val(tokens.accent, tokens.accent),
      },
      children: [makeCorner(gridR), makePadding(0.02), makeLayoutNode(gridLayout)],
    };
    const outer = state.radius;
    if (gridR > 0 && gridR < 99) state.radius = gridR;
    if (node.items) {
      for (const [idx, item] of node.items.entries()) {
        scrollNode.children!.push(
          compileGuiNode(
            {
              kind: "slot",
              name: item.name.replace(/[^A-Za-z0-9_-]/g, "") || `Slot${idx + 1}`,
              title: item.name,
              price: item.price,
              rarity: item.rarity,
              badge: item.badge,
              ...gridItemArt(item.icon),
              qty: item.qty,
              layoutOrder: idx + 1,
            },
            tokens,
            state,
          ),
        );
      }
    }
    state.radius = outer;
    return attachModifiers(scrollNode, false, false, gridR);
  }

  if (kind === "tabs") {
    const tabList = node.tabs ?? ["Featured", "Gear", "Passes"];
    const active = node.activeTab ?? 0;
    const count = Math.max(1, tabList.length);
    const tabWidth = round4((1 - 0.02 * (count - 1)) / count);
    const r = ownRadius();
    const tabR = insideRadius(state, r, R);
    const tabsNode: RojoModelNode = {
      name: node.name || "TabBar",
      className: "Frame",
      properties: baseProps(tokens.bg, 0.25),
      children: [
        makeCorner(r),
        makePadding(0.04),
        makeLayoutNode({ kind: "list", direction: "Horizontal", padding: 0.02, verticalAlignment: "Center" }),
      ],
    };
    for (const [idx, label] of tabList.entries()) {
      state.count += 1;
      const isSelected = idx === active;
      tabsNode.children!.push({
        name: `Tab_${label.replace(/[^A-Za-z0-9_-]/g, "") || idx + 1}`,
        className: "TextButton",
        properties: {
          Size: udim2Scale(tabWidth, 0.9),
          BackgroundColor3: color3Val(undefined, isSelected ? tokens.accent : tokens.surfaceAlt),
          BorderSizePixel: 0,
          LayoutOrder: idx + 1,
          AutoButtonColor: true,
          Selectable: true,
          Text: label,
          TextColor3: color3Val(undefined, isSelected ? contrastText(tokens.accent) : contrastText(tokens.surfaceAlt)),
          Font: { Enum: tokens.bodyFont },
          TextScaled: true,
        },
        children: [
          ...decorate(tokens, "control", { fill: isSelected ? tokens.accent : tokens.surfaceAlt, radius: tabR, noShadow: true }),
          makeTextConstraint(11, 20),
          { name: "UIScale", className: "UIScale", properties: { Scale: 1 } },
        ],
      });
    }
    return attachModifiers(tabsNode, false, false, r);
  }

  if (kind === "toggle") {
    const isOn = node.enabled ?? true;
    const r = ownRadius();
    const switchFill = isOn ? tokens.success : tokens.bg;
    const row: RojoModelNode = {
      name: node.name || "ToggleRow",
      className: "Frame",
      properties: baseProps(tokens.surfaceAlt, 0.05),
      children: [
        ...decorate(tokens, "card", { fill: node.bg ?? tokens.surfaceAlt, radius: r, layout: hasLayout, stroke: strokeIn }),
        {
          name: "RowLabel",
          className: "TextLabel",
          properties: {
            Size: udim2Scale(0.68, 0.72),
            Position: udim2Scale(0.04, 0.5),
            AnchorPoint: { Vector2: [0, 0.5] },
            BackgroundTransparency: 1,
            BorderSizePixel: 0,
            Text: node.label ?? node.text ?? node.name,
            TextColor3: color3Val(node.textColor, tokens.text),
            Font: { Enum: tokens.bodyFont },
            TextScaled: true,
            TextXAlignment: { Enum: "Left" },
          },
          children: [makeTextConstraint(12, 22)],
        },
        {
          name: `Toggle_${node.name}`,
          className: "TextButton",
          properties: {
            Size: udim2Scale(0.22, 0.76),
            Position: udim2Scale(0.96, 0.5),
            AnchorPoint: { Vector2: [1, 0.5] },
            BackgroundColor3: color3Val(undefined, isOn ? tokens.success : tokens.bg),
            BorderSizePixel: 0,
            AutoButtonColor: true,
            Selectable: true,
            Text: isOn ? "ON" : "OFF",
            TextColor3: color3Val(contrastText(isOn ? tokens.success : tokens.bg), "#FFFFFF"),
            Font: { Enum: tokens.font },
            TextScaled: true,
          },
          children: [
            ...decorate(tokens, "control", { fill: switchFill, radius: pillRadius(tokens, state, r) }),
            makeTextConstraint(11, 20),
            { name: "UIScale", className: "UIScale", properties: { Scale: 1 } },
          ],
        },
      ],
    };
    return attachModifiers(row, false, false, r);
  }

  if (kind === "slider") {
    const val = clamp(node.value ?? 0.75, 0, 1);
    const pct = Math.round(val * 100);
    const r = ownRadius();
    const trackR = pillRadius(tokens, state, r);
    const row: RojoModelNode = {
      name: node.name || "SliderRow",
      className: "Frame",
      properties: baseProps(tokens.surfaceAlt, 0.05),
      children: [
        ...decorate(tokens, "card", { fill: node.bg ?? tokens.surfaceAlt, radius: r, layout: hasLayout, stroke: strokeIn }),
        {
          name: "RowLabel",
          className: "TextLabel",
          properties: {
            Size: udim2Scale(0.45, 0.72),
            Position: udim2Scale(0.04, 0.5),
            AnchorPoint: { Vector2: [0, 0.5] },
            BackgroundTransparency: 1,
            BorderSizePixel: 0,
            Text: node.label ?? node.text ?? node.name,
            TextColor3: color3Val(node.textColor, tokens.text),
            Font: { Enum: tokens.bodyFont },
            TextScaled: true,
            TextXAlignment: { Enum: "Left" },
          },
          children: [makeTextConstraint(12, 22)],
        },
        {
          name: "Track",
          className: "Frame",
          properties: {
            Size: udim2Scale(0.36, 0.28),
            Position: udim2Scale(0.52, 0.5),
            AnchorPoint: { Vector2: [0, 0.5] },
            BackgroundColor3: color3Val(undefined, tokens.bg),
            BorderSizePixel: 0,
          },
          children: [
            makeCorner(trackR),
            {
              name: "Fill",
              className: "Frame",
              properties: {
                Size: udim2Scale(Math.max(0.06, val), 1),
                BackgroundColor3: color3Val(undefined, tokens.accent),
                BorderSizePixel: 0,
              },
              children: [makeCorner(trackR >= 99 ? 99 : insideRadius(state, trackR, trackR))],
            },
          ],
        },
        {
          name: "ValueLabel",
          className: "TextLabel",
          properties: {
            Size: udim2Scale(0.1, 0.7),
            Position: udim2Scale(0.97, 0.5),
            AnchorPoint: { Vector2: [1, 0.5] },
            BackgroundTransparency: 1,
            BorderSizePixel: 0,
            Text: `${pct}%`,
            TextColor3: color3Val(undefined, tokens.textMuted),
            Font: { Enum: tokens.bodyFont },
            TextScaled: true,
          },
          children: [makeTextConstraint(11, 18)],
        },
      ],
    };
    return attachModifiers(row, false, false, r);
  }

  if (kind === "toast") {
    const toastBg = node.bg ?? tokens.surface;
    const message: RojoModelNode = {
      name: "MessageLabel",
      className: "TextLabel",
      properties: {
        Size: udim2Scale(0.92, 0.78),
        Position: udim2Scale(0.5, 0.5),
        AnchorPoint: { Vector2: [0.5, 0.5] },
        BackgroundTransparency: 1,
        BorderSizePixel: 0,
        Text: node.text ?? node.title ?? "+250 Coins Earned!",
        TextColor3: color3Val(node.textColor, tokens.text),
        Font: { Enum: tokens.font },
        TextScaled: true,
      },
      children: [makeTextConstraint(12, 24)],
    };
    const r = ownRadius();
    const toastNode: RojoModelNode = {
      name: node.name || "ToastBanner",
      className: "CanvasGroup",
      properties: {
        ...baseProps(tokens.surface, 0.04),
        GroupTransparency: 0,
      },
      children: decorate(tokens, "card", {
        fill: toastBg,
        radius: r,
        layout: true,
        // A toast keeps an accent edge where the style's stroke is the quiet neutral one.
        stroke: strokeIn ?? (STYLE_LOOKS[tokens.style].stroke === "stroke" ? { color: tokens.accent, thickness: Math.max(1.5, tokens.strokeThickness) } : undefined),
      }),
    };
    const glyph = node.icon
      ? iconChild(state, node.icon, { size: [1, 0.72], ink: node.iconColor ?? tokens.accent, surface: toastBg }, node.name || "ToastBanner")
      : undefined;
    if (glyph) {
      message.properties = { ...message.properties, Size: udim2Scale(0, 0.78) };
      delete message.properties.Position;
      delete message.properties.AnchorPoint;
      leadingIconRow(toastNode, glyph, message, node.padding === undefined);
    } else {
      toastNode.children!.push(message);
    }
    return attachModifiers(toastNode, false, false, r);
  }

  if (kind === "icon") {
    const name = node.name || "Icon";
    const glyph = node.icon
      ? iconChild(
          state,
          node.icon,
          {
            name,
            ink: node.iconColor ?? tokens.text,
            surface: node.bg ?? tokens.surface,
            ...(node.zIndex !== undefined ? { zIndex: Math.round(node.zIndex) } : {}),
            ...(node.layoutOrder !== undefined ? { layoutOrder: Math.round(node.layoutOrder) } : {}),
          },
          name,
        )
      : undefined;
    if (!node.icon && !state.unknown.has("")) state.unknown.set("", name);
    // Placement goes through baseProps so offsets, anchors and visibility behave as on every other node.
    const placed = baseProps(tokens.surface, 1);
    const out: RojoModelNode = glyph ?? { name, className: "Frame", properties: {}, children: [] };
    out.properties = {
      ...out.properties,
      Size: placed.Size,
      Position: placed.Position,
      AnchorPoint: placed.AnchorPoint ?? { Vector2: [0, 0] },
      ...(placed.Visible !== undefined ? { Visible: placed.Visible } : {}),
      BackgroundTransparency: 1,
      BorderSizePixel: 0,
    };
    if (node.minSize || node.maxSize) out.children = [...(out.children ?? []), makeSizeConstraint(node.minSize, node.maxSize)];
    return out;
  }

  // --- Primitive / Styled Nodes ---
  if (kind === "panel") {
    const cls = node.nineSlice ? "ImageLabel" : "CanvasGroup";
    const props = baseProps(tokens.surface, tokens.panelTransparency);
    if (cls === "CanvasGroup") props.GroupTransparency = 0;
    applyNineSlice(props, node.nineSlice);
    const r = ownRadius();
    const panelNode: RojoModelNode = {
      name: node.name || "Panel",
      className: cls,
      properties: props,
      children: decorate(tokens, "panel", {
        fill: node.bg ?? tokens.surface,
        radius: r,
        layout: hasLayout,
        image: Boolean(node.nineSlice),
        stroke: strokeIn,
        noShadow: node.shadow !== undefined,
        gradient:
          node.gradient === false
            ? false
            : node.gradientColors
              ? [node.gradientColors[0], node.gradientColors[1]]
              : node.gradient === true
                ? [tokens.gradientLight, tokens.gradientDark]
                : undefined,
        gradientAngle: node.gradientAngle,
      }),
    };
    return attachModifiers(panelNode, false, false, r);
  }

  if (kind === "button") {
    const cls = node.nineSlice ? "ImageButton" : "TextButton";
    const bgHex = node.bg ?? variantColor(node.variant, tokens);
    const props: Record<string, unknown> = {
      ...baseProps(bgHex, 0),
      AutoButtonColor: true,
      Selectable: node.selectable ?? true,
    };
    const textColor = node.textColor ?? contrastText(bgHex);
    const iconOnly = node.text === "";
    const image = cls === "ImageButton";
    if (image) applyNineSlice(props, node.nineSlice);
    const r = ownRadius();
    const glyph = node.icon
      ? iconChild(
          state,
          node.icon,
          // Centred vertically, so cut-outs take the colour the button's gradient shows at mid-height.
          { ...(iconOnly ? { size: [0.62, 0.62] as [number, number] } : { size: [1, 0.6] as [number, number] }), ink: node.iconColor ?? textColor, surface: shownFill(tokens, bgHex, 0.5) },
          node.name || "Button",
        )
      : undefined;
    // An ImageButton has no Text, so a 9-slice button's words go in a Label child, as they do beside an icon.
    if (glyph || image) {
      if (!image) props.Text = "";
      const row = Boolean(glyph) && !iconOnly;
      const btn: RojoModelNode = {
        name: node.name || "Button",
        className: cls,
        properties: props,
        // A leading icon row lays the button's children out, so it gets no gloss frame.
        children: node.plain ? plainDeco(r) : decorate(tokens, "control", { fill: bgHex, radius: r, stroke: strokeIn, layout: hasLayout || row, image, noShadow: node.shadow !== undefined }),
      };
      const label: RojoModelNode | undefined = iconOnly
        ? undefined
        : {
            name: "Label",
            className: "TextLabel",
            properties: {
              Size: udim2Scale(row ? 0 : 0.86, 0.72),
              ...(row ? {} : { AnchorPoint: { Vector2: [0.5, 0.5] }, Position: udim2Scale(0.5, 0.5) }),
              BackgroundTransparency: 1,
              BorderSizePixel: 0,
              ...makeTextProps(node, tokens, { text: node.text ?? node.name, color: textColor, font: tokens.font }),
            },
            children: [makeTextConstraint(node.minTextSize ?? 11, node.maxTextSize ?? 32)],
          };
      if (glyph && label) leadingIconRow(btn, glyph, label, node.padding === undefined);
      else if (glyph) btn.children!.push(glyph);
      else if (label) btn.children!.push(label);
      return attachModifiers(btn, false, true, r);
    }
    Object.assign(props, makeTextProps(node, tokens, { text: node.text ?? node.name, color: textColor, font: tokens.font }));
    const btn: RojoModelNode = {
      name: node.name || "Button",
      className: cls,
      properties: props,
      children: node.plain ? plainDeco(r) : decorate(tokens, "control", { fill: bgHex, radius: r, stroke: strokeIn, layout: hasLayout, noShadow: node.shadow !== undefined }),
    };
    return attachModifiers(btn, true, true, r);
  }

  if (kind === "label") {
    const lbl: RojoModelNode = {
      name: node.name || "Label",
      className: "TextLabel",
      properties: {
        ...baseProps(tokens.surface, node.bg ? node.bgAlpha ?? 0 : 1),
        ...makeTextProps(node, tokens, { text: node.text ?? node.name }),
      },
    };
    return attachModifiers(lbl, true);
  }

  if (kind === "input") {
    const inputR = ownRadius();
    const box: RojoModelNode = {
      name: node.name || "InputBox",
      className: "TextBox",
      properties: {
        ...baseProps(tokens.bg, 0.1),
        PlaceholderText: node.placeholder ?? "Enter text...",
        ClearTextOnFocus: false,
        ...makeTextProps(node, tokens, { text: node.text ?? "" }),
      },
      children: [makeCorner(inputR)],
    };
    // A text field keeps a visible edge even in strokeless styles.
    if (node.plain) {
      box.children = plainDeco(inputR);
      return attachModifiers(box, true, false, inputR);
    }
    const edge = styleStroke(tokens, "card", {
      color: node.strokeColor ?? (STYLE_LOOKS[tokens.style].stroke === "none" ? tokens.stroke : undefined),
      thickness: node.strokeThickness,
    });
    if (edge) box.children!.push(edge);
    return attachModifiers(box, true, false, inputR);
  }

  if (kind === "image") {
    const props: Record<string, unknown> = {
      ...baseProps(tokens.surface, node.bg ? 0 : 1),
      Image: node.nineSlice?.image ?? node.image ?? "",
      ScaleType: { Enum: node.nineSlice ? "Slice" : node.scaleType ?? "Fit" },
    };
    applyNineSlice(props, node.nineSlice);
    const img: RojoModelNode = {
      name: node.name || "Image",
      className: "ImageLabel",
      properties: props,
    };
    if (node.cornerRadius !== undefined) img.children = [makeCorner(node.cornerRadius)];
    return attachModifiers(img, false, false, node.cornerRadius);
  }

  if (kind === "viewport") {
    const vpR = ownRadius();
    const vp: RojoModelNode = {
      name: node.name || "Preview3D",
      className: "ViewportFrame",
      properties: {
        ...baseProps(tokens.bg, 0.15),
        Ambient: color3Val("#CBD5E1", "#CBD5E1"),
        LightColor: color3Val("#FFFFFF", "#FFFFFF"),
      },
      children: [makeCorner(vpR)],
    };
    const edge = styleStroke(tokens, "card", strokeIn);
    if (edge) vp.children!.push(edge);
    vp.children!.push(makeAspect(node.aspectRatio ?? 1));
    return attachModifiers(vp, false, false, vpR);
  }

  if (kind === "scroll") {
    const scrollR = ownRadius();
    const sf: RojoModelNode = {
      name: node.name || "ScrollList",
      className: "ScrollingFrame",
      properties: {
        ...baseProps(tokens.bg, 0.3),
        CanvasSize: udim2Scale(0, 0),
        AutomaticCanvasSize: { Enum: node.autoCanvasSize ?? "Y" },
        ScrollBarThickness: 6,
        ScrollBarImageColor3: color3Val(tokens.accent, tokens.accent),
      },
      children: [makeCorner(scrollR)],
    };
    return attachModifiers(sf, false, false, scrollR);
  }

  if (kind === "canvas") {
    const canvasR = ownRadius();
    const cg: RojoModelNode = {
      name: node.name || "CanvasGroup",
      className: "CanvasGroup",
      properties: {
        ...baseProps(tokens.surface, node.bgAlpha ?? 0),
        GroupTransparency: 0,
      },
      children: [makeCorner(canvasR)],
    };
    return attachModifiers(cg, false, false, canvasR);
  }

  // Default: "frame"
  const frame: RojoModelNode = {
    name: node.name || "Frame",
    className: "Frame",
    properties: baseProps(tokens.surface, node.bg ? node.bgAlpha ?? 0 : 1),
  };
  if (node.cornerRadius !== undefined) frame.children = [makeCorner(node.cornerRadius)];
  // Only design documents give a frame a stroke (ADR-037); the templates' frames have none.
  if (node.strokeColor !== undefined && node.strokeThickness !== undefined) (frame.children ??= []).push(makeStroke(node.strokeColor, node.strokeThickness, node.strokeTransparency));
  return attachModifiers(frame, false, false, node.cornerRadius);
}

/** A rounded GuiObject and the children whose corners are as round as its own (`radius-nesting`). */
type RoundedParent = { r: number; name: string; path: string; offenders: string[] };

/** "Pet slots" and "arrow-right" as instance-name words: PetSlots, ArrowRight; "Épée" as Epee. Empty when no Latin letter or digit is left. */
function pascalName(text: string): string {
  const words = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
}

/** Unique instance-name words for a list of entries: a name in another script becomes Entry2, and repeats get a number. */
function entryNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.map((name, idx) => {
    const base = pascalName(name) || `Entry${idx + 1}`;
    let out = base;
    for (let n = 2; seen.has(out); n++) out = `${base}${n}`;
    seen.add(out);
    return out;
  });
}

/** A row of a results or rebirth list: [icon or uploaded image][name filling the middle][value in the display font]. */
function statRow(prefix: string, item: GuiItemSpec, key: string, idx: number, height: number): GuiNode {
  const art = gridItemArt(item.icon);
  const glyph: GuiNode[] = art.icon
    ? [{ kind: "icon", name: `${pascalName(art.icon) || key}Icon`, icon: art.icon, size: [0.14, 0.9], layoutOrder: 1 }]
    : art.image
      ? [{ kind: "image", name: `${key}Image`, image: art.image, size: [0.14, 0.9], aspectRatio: 1, layoutOrder: 1 }]
      : [];
  return {
    kind: "frame",
    name: `${prefix}_${key}`,
    size: [1, height],
    layoutOrder: idx + 1,
    layout: { kind: "list", direction: "Horizontal", padding: 0.03, horizontalAlignment: "Left", verticalAlignment: "Center" },
    children: [
      ...glyph,
      { kind: "label", name: "Name", size: [glyph.length > 0 ? 0.53 : 0.69, 0.78], text: item.name, textX: "Left", layoutOrder: 2 },
      { kind: "label", name: "Value", size: [0.27, 0.86], text: item.value ?? "", textX: "Right", font: "display", layoutOrder: 3 },
    ],
  };
}

/** Heights of a column whose first button leads: [first, each other] as shares of the column, gaps included. */
function leadHeights(count: number, lead: number, gap: number, most: number): [number, number] {
  if (count <= 1) return [lead, 0];
  return [lead, Math.min(most, (1 - lead - gap * (count - 1)) / (count - 1))];
}

export function buildTemplateBlueprint(bp: GuiBlueprint): GuiBlueprint {
  const tpl = bp.template ?? "shop";
  const out: GuiBlueprint = {
    name: bp.name,
    theme: bp.theme,
    resetOnSpawn: bp.resetOnSpawn ?? false,
    ignoreGuiInset: bp.ignoreGuiInset ?? false,
    displayOrder: bp.displayOrder ?? 0,
    emitController: bp.emitController,
  };

  if (tpl === "hud") {
    out.name ??= "MainHud";
    const currencies = bp.currencies ?? [
      { name: "Coins", amount: "2,450" },
      { name: "Gems", amount: "120" },
    ];
    const bars: GuiBarSpec[] = bp.bars ?? [
      { name: "HealthBar", label: "HP 100 / 100", value: 100, max: 100, variant: "success", icon: "heart" },
      { name: "XpBar", label: "LVL 5 - 420 / 600 XP", value: 420, max: 600, variant: "primary", icon: "star" },
    ];
    const hotbarItems: GuiItemSpec[] = bp.items ?? [
      { name: "Sword", rarity: "rare", badge: "1", icon: "sword" },
      { name: "Pickaxe", rarity: "uncommon", badge: "2", icon: "pickaxe" },
      { name: "Potion", rarity: "common", badge: "3", icon: "potion" },
      { name: "Bomb", rarity: "epic", badge: "4", icon: "bomb" },
    ];
    out.children = [
      {
        kind: "frame",
        name: "TopRightCurrency",
        pos: [0.98, 0.03],
        size: [0.36, 0.22],
        anchor: [1, 0],
        bgAlpha: 1,
        maxSize: [420, 140],
        layout: { kind: "list", direction: "Vertical", padding: 0.08, horizontalAlignment: "Right" },
        children: currencies.map((c, idx) => ({
          kind: "currency",
          name: c.name,
          size: [1, 0.44],
          amount: c.amount ?? "0",
          ...(c.color ? { barColor: c.color } : {}),
          ...(c.icon ? { icon: c.icon } : {}),
          layoutOrder: idx + 1,
        })),
      },
      {
        kind: "frame",
        name: "BottomLeftStats",
        pos: [0.04, 0.96],
        // Narrow enough to clear the centred hotbar on phones and tablets.
        size: [0.23, 0.16],
        anchor: [0, 1],
        bgAlpha: 1,
        maxSize: [380, 110],
        layout: { kind: "list", direction: "Vertical", padding: 0.1, verticalAlignment: "Bottom" },
        children: bars.map((b, idx) => ({
          kind: "bar",
          name: b.name,
          size: [1, 0.44],
          label: b.label,
          value: b.value,
          max: b.max,
          ...(b.color ? { barColor: b.color } : {}),
          ...(b.variant ? { variant: b.variant } : {}),
          ...(b.icon ? { icon: b.icon } : {}),
          layoutOrder: idx + 1,
        })),
      },
      {
        kind: "panel",
        name: "BottomHotbar",
        pos: [0.5, 0.96],
        size: [0.42, 0.18],
        anchor: [0.5, 1],
        aspectRatio: 4.5,
        minSize: [280, 64],
        maxSize: [520, 115],
        padding: 0.06,
        layout: { kind: "list", direction: "Horizontal", padding: 0.03, horizontalAlignment: "Center", verticalAlignment: "Center" },
        children: hotbarItems.slice(0, 4).map((item, idx) => ({
          kind: "slot",
          name: `Hotbar_${item.name}`,
          title: item.name,
          rarity: item.rarity,
          badge: item.badge ?? String(idx + 1),
          ...gridItemArt(item.icon),
          size: [0.22, 0.92],
          layoutOrder: idx + 1,
        })),
      },
      {
        kind: "toast",
        name: "ToastBanner",
        pos: [0.5, 0.04],
        size: [0.34, 0.09],
        anchor: [0.5, 0],
        text: bp.subtitle ?? "Quest Completed! +250 Coins",
        visible: false,
      },
    ];
    return out;
  }

  if (tpl === "shop") {
    out.name ??= "ShopGui";
    const items: GuiItemSpec[] = bp.items ?? [
      { name: "Cyber Blade", price: "250 Coins", rarity: "rare", icon: "sword" },
      { name: "Jet Pack", price: "750 Coins", rarity: "epic", icon: "rocket" },
      { name: "Dragon Egg", price: "1,500 Coins", rarity: "legendary", icon: "egg" },
      { name: "Starter Pack", price: "99 Gems", rarity: "uncommon", badge: "NEW", icon: "gift" },
      { name: "Starlight Core", price: "2,900 Coins", rarity: "mythic", badge: "HOT", icon: "star" },
      { name: "Iron Shield", price: "100 Coins", rarity: "common", icon: "shield" },
    ];
    out.children = [
      {
        kind: "panel",
        name: "ShopModal",
        pos: [0.5, 0.5],
        size: [0.74, 0.78],
        anchor: [0.5, 0.5],
        aspectRatio: 1.48,
        minSize: [340, 230],
        maxSize: [1080, 730],
        children: [
          {
            kind: "header",
            name: "Header",
            pos: [0.5, 0.03],
            size: [0.95, 0.13],
            anchor: [0.5, 0],
            title: bp.title ?? "ITEM SHOP",
          },
          {
            kind: "tabs",
            name: "CategoryTabs",
            pos: [0.5, 0.18],
            size: [0.95, 0.11],
            anchor: [0.5, 0],
            tabs: bp.tabs ?? ["Featured", "Weapons", "Cosmetics", "Passes"],
          },
          {
            kind: "grid",
            name: "ItemGrid",
            pos: [0.5, 0.31],
            size: [0.95, 0.65],
            anchor: [0.5, 0],
            items,
            itemsLayout: { kind: "grid", cellSize: [0.31, 0.56], padding: 0.02 },
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "inventory") {
    out.name ??= "InventoryGui";
    const items: GuiItemSpec[] = bp.items ?? [
      { name: "Frost Katana", rarity: "epic", qty: 1, icon: "sword" },
      { name: "Shadow Crown", rarity: "legendary", qty: 1, icon: "crown" },
      { name: "Health Potion", rarity: "common", qty: 12, icon: "potion" },
      { name: "Boost Chip", rarity: "rare", qty: 3, icon: "bolt" },
    ];
    out.children = [
      {
        kind: "panel",
        name: "InventoryModal",
        pos: [0.5, 0.5],
        size: [0.78, 0.78],
        anchor: [0.5, 0.5],
        aspectRatio: 1.55,
        minSize: [340, 220],
        maxSize: [1120, 720],
        children: [
          {
            kind: "header",
            name: "Header",
            pos: [0.5, 0.03],
            size: [0.95, 0.13],
            anchor: [0.5, 0],
            title: bp.title ?? "INVENTORY",
          },
          {
            kind: "tabs",
            name: "FilterTabs",
            pos: [0.5, 0.18],
            size: [0.95, 0.11],
            anchor: [0.5, 0],
            tabs: bp.tabs ?? ["All", "Weapons", "Pets", "Materials"],
          },
          {
            kind: "grid",
            name: "SlotGrid",
            pos: [0.025, 0.31],
            size: [0.58, 0.65],
            items,
            itemsLayout: { kind: "grid", cellSize: [0.46, 0.52], padding: 0.03 },
          },
          {
            kind: "panel",
            name: "DetailCard",
            pos: [0.975, 0.31],
            size: [0.35, 0.65],
            anchor: [1, 0],
            children: [
              {
                kind: "viewport",
                name: "ItemPreview3D",
                pos: [0.5, 0.06],
                size: [0.84, 0.44],
                anchor: [0.5, 0],
              },
              {
                kind: "label",
                name: "SelectedTitle",
                pos: [0.5, 0.54],
                size: [0.88, 0.12],
                anchor: [0.5, 0],
                text: items[0]?.name ?? "Selected Item",
              },
              {
                kind: "button",
                name: "EquipButton",
                pos: [0.5, 0.94],
                size: [0.86, 0.2],
                anchor: [0.5, 1],
                text: "EQUIP",
                variant: "success",
              },
            ],
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "settings") {
    out.name ??= "SettingsGui";
    const rows = bp.settings ?? [
      { name: "Music", kind: "toggle", value: true },
      { name: "SoundEffects", kind: "toggle", value: true },
      { name: "MasterVolume", kind: "slider", value: 0.8 },
      { name: "LowGraphics", kind: "toggle", value: false },
    ];
    out.children = [
      {
        kind: "panel",
        name: "SettingsModal",
        pos: [0.5, 0.5],
        size: [0.64, 0.74],
        anchor: [0.5, 0.5],
        aspectRatio: 1.35,
        minSize: [320, 235],
        maxSize: [860, 640],
        children: [
          {
            kind: "header",
            name: "Header",
            pos: [0.5, 0.03],
            size: [0.94, 0.14],
            anchor: [0.5, 0],
            title: bp.title ?? "SETTINGS",
          },
          {
            kind: "scroll",
            name: "SettingsList",
            pos: [0.5, 0.2],
            size: [0.94, 0.75],
            anchor: [0.5, 0],
            padding: 0.03,
            layout: { kind: "list", direction: "Vertical", padding: 0.04 },
            children: rows.map((r, idx) =>
              r.kind === "slider"
                ? {
                    kind: "slider",
                    name: r.name,
                    label: r.name.replace(/([A-Z])/g, " $1").trim(),
                    size: [0.98, 0.22],
                    value: typeof r.value === "number" ? r.value : 0.75,
                    layoutOrder: idx + 1,
                  }
                : {
                    kind: "toggle",
                    name: r.name,
                    label: r.name.replace(/([A-Z])/g, " $1").trim(),
                    size: [0.98, 0.22],
                    enabled: typeof r.value === "boolean" ? r.value : true,
                    layoutOrder: idx + 1,
                  },
            ),
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "dialog") {
    out.name ??= "DialogGui";
    out.children = [
      {
        kind: "panel",
        name: "DialogBox",
        pos: [0.5, 0.94],
        size: [0.68, 0.36],
        anchor: [0.5, 1],
        aspectRatio: 2.8,
        minSize: [340, 125],
        maxSize: [960, 340],
        children: [
          {
            kind: "header",
            name: "SpeakerHeader",
            pos: [0.5, 0.05],
            size: [0.95, 0.24],
            anchor: [0.5, 0],
            title: bp.title ?? "BLACKSMITH NPC",
            showClose: false,
          },
          {
            kind: "label",
            name: "BodyText",
            pos: [0.5, 0.34],
            size: [0.92, 0.32],
            anchor: [0.5, 0],
            text: bp.subtitle ?? "Ready to forge a stronger blade? Bring me 50 Iron Ore!",
            textX: "Left",
          },
          {
            kind: "button",
            name: "DeclineButton",
            pos: [0.3, 0.92],
            size: [0.34, 0.24],
            anchor: [0.5, 1],
            text: "Maybe Later",
            variant: "surface",
          },
          {
            kind: "button",
            name: "ConfirmButton",
            pos: [0.7, 0.92],
            size: [0.34, 0.24],
            anchor: [0.5, 1],
            text: "Accept Quest",
            variant: "success",
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "quest-log") {
    out.name ??= "QuestLogGui";
    out.children = [
      {
        kind: "panel",
        name: "QuestModal",
        pos: [0.5, 0.5],
        size: [0.7, 0.76],
        anchor: [0.5, 0.5],
        aspectRatio: 1.4,
        minSize: [330, 235],
        maxSize: [980, 700],
        children: [
          {
            kind: "header",
            name: "Header",
            pos: [0.5, 0.03],
            size: [0.94, 0.14],
            anchor: [0.5, 0],
            title: bp.title ?? "QUEST LOG",
          },
          {
            kind: "tabs",
            name: "QuestTabs",
            pos: [0.5, 0.19],
            size: [0.94, 0.11],
            anchor: [0.5, 0],
            tabs: bp.tabs ?? ["Active", "Daily", "Completed"],
          },
          {
            kind: "scroll",
            name: "QuestList",
            pos: [0.5, 0.33],
            size: [0.94, 0.63],
            anchor: [0.5, 0],
            padding: 0.03,
            layout: { kind: "list", direction: "Vertical", padding: 0.05 },
            children: [
              {
                kind: "panel",
                name: "Quest1",
                size: [0.98, 0.38],
                layoutOrder: 1,
                children: [
                  { kind: "label", name: "QuestTitle", pos: [0.04, 0.12], size: [0.62, 0.32], text: "Slay 10 Frost Golems", textX: "Left" },
                  { kind: "bar", name: "Progress", pos: [0.04, 0.52], size: [0.64, 0.34], label: "7 / 10", value: 7, max: 10 },
                  { kind: "button", name: "ClaimBtn", pos: [0.96, 0.5], size: [0.24, 0.62], anchor: [1, 0.5], text: "TRACK", variant: "secondary" },
                ],
              },
              {
                kind: "panel",
                name: "Quest2",
                size: [0.98, 0.38],
                layoutOrder: 2,
                children: [
                  { kind: "label", name: "QuestTitle", pos: [0.04, 0.12], size: [0.62, 0.32], text: "Collect 50 Star Shards", textX: "Left" },
                  { kind: "bar", name: "Progress", pos: [0.04, 0.52], size: [0.64, 0.34], label: "50 / 50", value: 50, max: 50 },
                  { kind: "button", name: "ClaimBtn", pos: [0.96, 0.5], size: [0.24, 0.62], anchor: [1, 0.5], text: "CLAIM", variant: "success" },
                ],
              },
            ],
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "leaderboard") {
    out.name ??= "LeaderboardGui";
    const rows: Array<{ rank: string; name: string; score: string; medal?: string }> = [
      { rank: "#1", name: "PixelKnight", score: "98,400", medal: MEDAL_COLORS.gold },
      { rank: "#2", name: "NovaBuilder", score: "84,120", medal: MEDAL_COLORS.silver },
      { rank: "#3", name: "BloxCrafter", score: "71,500", medal: MEDAL_COLORS.bronze },
      { rank: "#4", name: "SkyWalker", score: "54,900" },
    ];
    out.children = [
      {
        kind: "panel",
        name: "LeaderboardPanel",
        pos: [0.5, 0.5],
        size: [0.56, 0.74],
        anchor: [0.5, 0.5],
        aspectRatio: 1.15,
        minSize: [300, 260],
        maxSize: [780, 680],
        children: [
          {
            kind: "header",
            name: "Header",
            pos: [0.5, 0.03],
            size: [0.94, 0.14],
            anchor: [0.5, 0],
            title: bp.title ?? "TOP PLAYERS",
          },
          {
            kind: "scroll",
            name: "RankList",
            pos: [0.5, 0.2],
            size: [0.94, 0.75],
            anchor: [0.5, 0],
            padding: 0.03,
            layout: { kind: "list", direction: "Vertical", padding: 0.04 },
            children: rows.map((r, idx) => ({
              kind: "panel",
              name: `RankRow_${idx + 1}`,
              size: [0.98, 0.21],
              layoutOrder: idx + 1,
              ...(r.medal ? { strokeColor: r.medal, strokeThickness: 2 } : {}),
              children: [
                { kind: "label", name: "Rank", pos: [0.04, 0.5], size: [0.16, 0.72], anchor: [0, 0.5], text: r.rank, font: "display" },
                { kind: "label", name: "PlayerName", pos: [0.22, 0.5], size: [0.46, 0.72], anchor: [0, 0.5], text: r.name, textX: "Left" },
                { kind: "label", name: "Score", pos: [0.96, 0.5], size: [0.26, 0.72], anchor: [1, 0.5], text: r.score, textX: "Right" },
              ],
            })),
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "gacha-summon") {
    out.name ??= "GachaSummonGui";
    out.children = [
      {
        kind: "panel",
        name: "SummonModal",
        pos: [0.5, 0.5],
        size: [0.74, 0.78],
        anchor: [0.5, 0.5],
        aspectRatio: 1.48,
        minSize: [340, 230],
        maxSize: [1080, 730],
        children: [
          { kind: "header", name: "Header", pos: [0.5, 0.03], size: [0.95, 0.13], anchor: [0.5, 0], title: bp.title ?? "SUMMON BANNER" },
          { kind: "viewport", name: "BannerPreview", pos: [0.04, 0.19], size: [0.42, 0.54] },
          {
            kind: "panel",
            name: "OddsPanel",
            pos: [0.96, 0.19],
            size: [0.48, 0.4],
            anchor: [1, 0],
            children: [
              { kind: "label", name: "MythicOdds", pos: [0.5, 0.08], size: [0.9, 0.22], anchor: [0.5, 0], text: "MYTHIC  0.5%   |   LEGENDARY  3.0%", textColor: RARITY_COLORS.legendary },
              { kind: "label", name: "EpicOdds", pos: [0.5, 0.34], size: [0.9, 0.22], anchor: [0.5, 0], text: "EPIC  15.0%   |   RARE  81.5%", textColor: RARITY_COLORS.rare },
              { kind: "bar", name: "PityBar", pos: [0.5, 0.88], size: [0.9, 0.28], anchor: [0.5, 1], label: "PITY  42 / 50", value: 42, max: 50, barColor: RARITY_COLORS.mythic },
            ],
          },
          { kind: "toggle", name: "AutoSkip", label: "Auto Skip", pos: [0.96, 0.62], size: [0.48, 0.13], anchor: [1, 0], enabled: false },
          { kind: "button", name: "SummonX1Btn", pos: [0.27, 0.94], size: [0.42, 0.15], anchor: [0.5, 1], text: "SUMMON x1  (50 Gems)", variant: "secondary" },
          { kind: "button", name: "SummonX10Btn", pos: [0.73, 0.94], size: [0.42, 0.15], anchor: [0.5, 1], text: "SUMMON x10  (450 Gems)", variant: "warning" },
        ],
      },
    ];
    return out;
  }

  if (tpl === "battle-pass") {
    out.name ??= "BattlePassGui";
    const rewards: GuiItemSpec[] = bp.items ?? [
      { name: "Tier 1", price: "CLAIM", rarity: "common", badge: "x250", icon: "coin" },
      { name: "Tier 2", price: "CLAIM", rarity: "uncommon", badge: "Boost", icon: "bolt" },
      { name: "Tier 3", price: "LOCKED", rarity: "rare", badge: "Trail", icon: "flame" },
      { name: "Tier 4", price: "LOCKED", rarity: "epic", badge: "Sword", icon: "sword" },
      { name: "Tier 5", price: "LOCKED", rarity: "legendary", badge: "PET!", icon: "paw" },
    ];
    out.children = [
      {
        kind: "panel",
        name: "BattlePassModal",
        pos: [0.5, 0.5],
        size: [0.78, 0.76],
        anchor: [0.5, 0.5],
        aspectRatio: 1.58,
        minSize: [340, 215],
        maxSize: [1120, 710],
        children: [
          { kind: "header", name: "Header", pos: [0.5, 0.03], size: [0.95, 0.13], anchor: [0.5, 0], title: bp.title ?? "SEASON PASS" },
          { kind: "bar", name: "SeasonXpBar", pos: [0.5, 0.19], size: [0.95, 0.12], anchor: [0.5, 0], label: "TIER 12  •  780 / 1,000 XP", value: 780, max: 1000, variant: "warning", icon: "star" },
          {
            kind: "scroll",
            name: "RewardTrack",
            pos: [0.5, 0.34],
            size: [0.95, 0.43],
            anchor: [0.5, 0],
            autoCanvasSize: "X",
            padding: 0.02,
            layout: { kind: "list", direction: "Horizontal", padding: 0.02, verticalAlignment: "Center" },
            children: rewards.map((r, idx) => ({
              kind: "slot",
              name: `TierSlot_${idx + 1}`,
              title: r.name,
              price: r.price,
              rarity: r.rarity,
              badge: r.badge,
              ...gridItemArt(r.icon),
              size: [0.22, 0.92],
              layoutOrder: idx + 1,
            })),
          },
          { kind: "button", name: "UnlockPremiumBtn", pos: [0.5, 0.94], size: [0.48, 0.15], anchor: [0.5, 1], text: "UNLOCK PREMIUM PASS", variant: "warning" },
        ],
      },
    ];
    return out;
  }

  if (tpl === "combat-hud") {
    out.name ??= "CombatHudGui";
    out.children = [
      {
        kind: "panel",
        name: "MatchScorePill",
        pos: [0.5, 0.03],
        size: [0.28, 0.1],
        anchor: [0.5, 0],
        children: [
          { kind: "label", name: "TimerText", pos: [0.5, 0.5], size: [0.9, 0.78], anchor: [0.5, 0.5], text: "ROUND 2  •  01:45  •  3 - 1" },
        ],
      },
      {
        kind: "frame",
        name: "VitalsDock",
        pos: [0.04, 0.96],
        // Narrow enough to clear the centred ability bar on phones and tablets; capped like the HUD's stats.
        size: [0.21, 0.16],
        anchor: [0, 1],
        bgAlpha: 1,
        maxSize: [380, 110],
        layout: { kind: "list", direction: "Vertical", padding: 0.1, verticalAlignment: "Bottom" },
        children: [
          { kind: "bar", name: "HpBar", size: [1, 0.44], label: "HP 100 / 100", value: 100, max: 100, variant: "success", icon: "heart", layoutOrder: 1 },
          { kind: "bar", name: "UltimateBar", size: [1, 0.44], label: "AWAKENING 85%", value: 85, max: 100, variant: "secondary", icon: "bolt", layoutOrder: 2 },
        ],
      },
      {
        kind: "panel",
        name: "AbilityBar",
        pos: [0.5, 0.96],
        size: [0.46, 0.18],
        anchor: [0.5, 1],
        aspectRatio: 5.5,
        minSize: [300, 56],
        maxSize: [600, 110],
        padding: 0.05,
        layout: { kind: "list", direction: "Horizontal", padding: 0.025, horizontalAlignment: "Center", verticalAlignment: "Center" },
        children: ["Z", "X", "C", "V", "F"].map((keyLabel, idx) => ({
          kind: "button",
          name: `Skill_${keyLabel}`,
          size: [0.18, 0.88],
          text: keyLabel,
          variant: idx === 4 ? "warning" : "primary",
          layoutOrder: idx + 1,
        })),
      },
    ];
    return out;
  }

  if (tpl === "character-loadout") {
    out.name ??= "LoadoutGui";
    const items: GuiItemSpec[] = bp.items ?? [
      { name: "Cyber Helm", rarity: "epic", badge: "ON", icon: "shield" },
      { name: "Neon Katana", rarity: "legendary", badge: "+40", icon: "sword" },
      { name: "Ember Trail", rarity: "rare", icon: "flame" },
      { name: "Halo Aura", rarity: "mythic", icon: "star" },
    ];
    out.children = [
      {
        kind: "panel",
        name: "LoadoutModal",
        pos: [0.5, 0.5],
        size: [0.8, 0.78],
        anchor: [0.5, 0.5],
        aspectRatio: 1.6,
        minSize: [340, 212],
        maxSize: [1120, 700],
        children: [
          { kind: "header", name: "Header", pos: [0.5, 0.03], size: [0.95, 0.13], anchor: [0.5, 0], title: bp.title ?? "CHARACTER LOADOUT" },
          { kind: "tabs", name: "SlotTabs", pos: [0.5, 0.18], size: [0.95, 0.11], anchor: [0.5, 0], tabs: bp.tabs ?? ["Outfits", "Weapons", "Auras", "Pets"] },
          { kind: "grid", name: "LoadoutGrid", pos: [0.025, 0.31], size: [0.35, 0.64], items, itemsLayout: { kind: "grid", cellSize: [0.46, 0.46], padding: 0.03 } },
          { kind: "viewport", name: "CharacterStage3D", pos: [0.54, 0.31], size: [0.28, 0.64], anchor: [0.5, 0] },
          {
            kind: "panel",
            name: "StatsCard",
            pos: [0.975, 0.31],
            size: [0.28, 0.64],
            anchor: [1, 0],
            children: [
              { kind: "bar", name: "PowerStat", pos: [0.5, 0.1], size: [0.88, 0.18], anchor: [0.5, 0], label: "POWER  +145", value: 82, max: 100, variant: "danger" },
              { kind: "bar", name: "SpeedStat", pos: [0.5, 0.34], size: [0.88, 0.18], anchor: [0.5, 0], label: "SPEED  +24%", value: 64, max: 100, variant: "secondary" },
              { kind: "button", name: "EquipBestBtn", pos: [0.5, 0.92], size: [0.88, 0.24], anchor: [0.5, 1], text: "EQUIP BEST", variant: "success" },
            ],
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "main-menu") {
    out.name ??= "MainMenuGui";
    const entries = (bp.items ?? [
      { name: "Play", icon: "play" },
      { name: "Shop", icon: "cart" },
      { name: "Codes", icon: "gift" },
      { name: "Settings", icon: "settings" },
    ]).slice(0, 5);
    const gap = 0.04;
    const [lead, rest] = leadHeights(entries.length, 0.3, gap, 0.21);
    out.children = [
      {
        kind: "frame",
        name: "TitleBlock",
        pos: [0.05, 0.07],
        size: [0.46, 0.27],
        maxSize: [620, 260],
        children: [
          { kind: "label", name: "GameTitle", size: [1, 0.66], text: bp.title ?? "SKY FORGE", textX: "Left", font: "display", maxTextSize: 72 },
          { kind: "label", name: "Tagline", pos: [0, 0.7], size: [1, 0.26], text: bp.subtitle ?? "Forge gear, explore the floating isles, climb the ranks.", textX: "Left", font: "body", maxTextSize: 26 },
        ],
      },
      {
        kind: "frame",
        name: "MenuButtons",
        pos: [0.05, 0.38],
        size: [0.3, 0.56],
        maxSize: [360, 340],
        layout: { kind: "list", direction: "Vertical", padding: gap, horizontalAlignment: "Left" },
        children: ((keys) => entries.map((e, idx): GuiNode => ({
          kind: "button",
          name: `${keys[idx]}Button`,
          text: e.name.toUpperCase(),
          size: [idx === 0 ? 1 : 0.86, idx === 0 ? lead : rest],
          variant: idx === 0 ? "primary" : "surface",
          // Buttons carry RGblox icons only; an uploaded image on a menu entry is left out.
          ...(gridItemArt(e.icon).icon ? { icon: gridItemArt(e.icon).icon } : {}),
          layoutOrder: idx + 1,
        })))(entryNames(entries.map((e) => e.name))),
      },
    ];
    // News is the game's to write: without `news` the card is left out rather than filled with made-up copy.
    if (bp.news) out.children.push(
      {
        kind: "panel",
        name: "NewsCard",
        pos: [0.95, 0.52],
        size: [0.34, 0.6],
        anchor: [1, 0.5],
        aspectRatio: 1.15,
        minSize: [230, 200],
        maxSize: [460, 400],
        children: [
          { kind: "header", name: "NewsHeader", pos: [0.5, 0.05], size: [0.9, 0.2], anchor: [0.5, 0], title: bp.news.title ?? "NEWS", showClose: false },
          {
            kind: "label",
            name: "NewsBody",
            pos: [0.5, 0.3],
            size: [0.86, 0.38],
            anchor: [0.5, 0],
            text: bp.news.body ?? "",
            textX: "Left",
            textY: "Top",
            maxTextSize: 24,
          },
          { kind: "button", name: "PatchNotesButton", pos: [0.07, 0.93], size: [0.6, 0.18], anchor: [0, 1], text: "PATCH NOTES", variant: "secondary" },
        ],
      },
    );
    return out;
  }

  if (tpl === "pause") {
    out.name ??= "PauseGui";
    const actions = (bp.items ?? [
      { name: "Resume", icon: "play" },
      { name: "Settings", icon: "settings" },
      { name: "Lobby", icon: "home" },
    ]).slice(0, 4);
    const rows = (bp.settings ?? [
      { name: "Music", kind: "toggle", value: true },
      { name: "SoundEffects", kind: "toggle", value: true },
      { name: "CameraShake", kind: "toggle", value: false },
    ]).slice(0, 4);
    const gap = 0.06;
    const [lead, rest] = leadHeights(actions.length, 0.34, gap, 0.24);
    const rowH = Math.min(0.28, (1 - 0.05 * (rows.length - 1)) / Math.max(1, rows.length));
    out.children = [
      {
        kind: "panel",
        name: "PauseModal",
        pos: [0.5, 0.5],
        size: [0.62, 0.72],
        anchor: [0.5, 0.5],
        aspectRatio: 1.6,
        minSize: [340, 212],
        maxSize: [900, 560],
        children: [
          { kind: "header", name: "Header", pos: [0.5, 0.04], size: [0.94, 0.16], anchor: [0.5, 0], title: bp.title ?? "PAUSED", showClose: false },
          {
            kind: "frame",
            name: "Actions",
            pos: [0.03, 0.26],
            size: [0.44, 0.68],
            layout: { kind: "list", direction: "Vertical", padding: gap },
            children: ((keys) => actions.map((a, idx): GuiNode => ({
              kind: "button",
              name: `${keys[idx]}Button`,
              text: a.name.toUpperCase(),
              size: [1, idx === 0 ? lead : rest],
              variant: idx === 0 ? "primary" : /leave|lobby|quit|exit/i.test(a.name) ? "danger" : "surface",
              ...(gridItemArt(a.icon).icon ? { icon: gridItemArt(a.icon).icon } : {}),
              layoutOrder: idx + 1,
            })))(entryNames(actions.map((a) => a.name))),
          },
          {
            kind: "frame",
            name: "QuickSettings",
            pos: [0.97, 0.26],
            size: [0.46, 0.68],
            anchor: [1, 0],
            layout: { kind: "list", direction: "Vertical", padding: 0.05 },
            children: rows.map((r, idx) => {
              const label = r.name.replace(/([a-z])([A-Z])/g, "$1 $2");
              return r.kind === "slider"
                ? { kind: "slider", name: r.name, label, size: [1, rowH], value: typeof r.value === "number" ? r.value : 0.75, layoutOrder: idx + 1 }
                : { kind: "toggle", name: r.name, label, size: [1, rowH], enabled: typeof r.value === "boolean" ? r.value : true, layoutOrder: idx + 1 };
            }),
          },
        ],
      },
    ];
    return out;
  }

  if (tpl === "results") {
    out.name ??= "ResultsGui";
    const stats = (bp.items ?? [
      { name: "Eliminations", value: "12", icon: "skull" },
      { name: "Damage dealt", value: "4,820", icon: "bolt" },
      { name: "Time alive", value: "6:41", icon: "clock" },
    ]).slice(0, 4);
    const rewards = (bp.currencies ?? [
      { name: "Coins", amount: "+350" },
      { name: "Gems", amount: "+15" },
    ]).slice(0, 3);
    const level: GuiBarSpec = bp.bars?.[0] ?? { name: "LevelBar", label: "Level 8: 1,240 / 2,000 XP", value: 1240, max: 2000, variant: "primary", icon: "star" };
    const statH = (1 - 0.06 * (stats.length - 1)) / Math.max(1, stats.length);
    const rewardH = Math.min(0.44, (1 - 0.08 * (rewards.length - 1)) / Math.max(1, rewards.length));
    out.children = [
      {
        kind: "panel",
        name: "ResultsModal",
        pos: [0.5, 0.5],
        size: [0.72, 0.8],
        anchor: [0.5, 0.5],
        aspectRatio: 1.5,
        minSize: [350, 233],
        maxSize: [1020, 680],
        children: [
          { kind: "header", name: "Header", pos: [0.5, 0.03], size: [0.95, 0.14], anchor: [0.5, 0], title: bp.title ?? "VICTORY", showClose: false },
          { kind: "label", name: "Placement", pos: [0.035, 0.2], size: [0.45, 0.11], text: bp.subtitle ?? "1ST OF 12", textX: "Left", font: "display", maxTextSize: 40 },
          {
            kind: "frame",
            name: "Stats",
            pos: [0.035, 0.34],
            size: [0.45, 0.42],
            layout: { kind: "list", direction: "Vertical", padding: 0.06 },
            children: ((keys) => stats.map((st, idx) => statRow("Stat", st, keys[idx]!, idx, statH)))(entryNames(stats.map((st) => st.name))),
          },
          {
            kind: "panel",
            name: "RewardsCard",
            pos: [0.965, 0.2],
            size: [0.46, 0.56],
            anchor: [1, 0],
            children: [
              { kind: "label", name: "RewardsTitle", pos: [0.06, 0.06], size: [0.88, 0.16], text: "REWARDS", textX: "Left", font: "display" },
              {
                kind: "frame",
                name: "RewardList",
                pos: [0.06, 0.26],
                size: [0.88, 0.42],
                layout: { kind: "list", direction: "Vertical", padding: 0.08, horizontalAlignment: "Left" },
                children: rewards.map((c, idx) => ({
                  kind: "currency",
                  name: c.name,
                  size: [0.8, rewardH],
                  amount: c.amount ?? "+0",
                  showPlus: false,
                  ...(c.color ? { barColor: c.color } : {}),
                  ...(c.icon ? { icon: c.icon } : {}),
                  layoutOrder: idx + 1,
                })),
              },
              {
                kind: "bar",
                name: level.name,
                pos: [0.5, 0.92],
                size: [0.8, 0.16],
                anchor: [0.5, 1],
                label: level.label,
                value: level.value,
                max: level.max,
                ...(level.color ? { barColor: level.color } : {}),
                ...(level.variant ? { variant: level.variant } : {}),
                ...(level.icon ? { icon: level.icon } : {}),
              },
            ],
          },
          { kind: "button", name: "LobbyButton", pos: [0.035, 0.95], size: [0.3, 0.13], anchor: [0, 1], text: "LOBBY", icon: "home", variant: "surface" },
          { kind: "button", name: "PlayAgainButton", pos: [0.965, 0.95], size: [0.46, 0.13], anchor: [1, 1], text: "PLAY AGAIN", icon: "refresh", variant: "primary" },
        ],
      },
    ];
    return out;
  }

  if (tpl === "codes") {
    out.name ??= "CodesGui";
    out.children = [
      {
        kind: "panel",
        name: "CodesModal",
        pos: [0.5, 0.5],
        size: [0.54, 0.62],
        anchor: [0.5, 0.5],
        aspectRatio: 1.55,
        minSize: [330, 213],
        maxSize: [780, 503],
        children: [
          { kind: "header", name: "Header", pos: [0.5, 0.04], size: [0.94, 0.17], anchor: [0.5, 0], title: bp.title ?? "CODES" },
          { kind: "icon", name: "GiftIcon", icon: "gift", pos: [0.16, 0.56], size: [0.22, 0.42], anchor: [0.5, 0.5] },
          {
            kind: "label",
            name: "Hint",
            pos: [0.32, 0.26],
            size: [0.64, 0.2],
            text: bp.subtitle ?? "New codes drop with every update. Type one in for free rewards.",
            textX: "Left",
            maxTextSize: 22,
          },
          { kind: "input", name: "CodeInput", pos: [0.32, 0.5], size: [0.64, 0.17], placeholder: "Enter code" },
          { kind: "button", name: "RedeemButton", pos: [0.32, 0.71], size: [0.64, 0.17], text: "REDEEM", icon: "check", variant: "success" },
          { kind: "label", name: "StatusLabel", pos: [0.32, 0.9], size: [0.64, 0.08], text: "", textX: "Left", maxTextSize: 18 },
        ],
      },
    ];
    return out;
  }

  if (tpl === "rebirth") {
    out.name ??= "RebirthGui";
    const gains = (bp.items ?? [
      { name: "Coin multiplier", value: "x2.5", icon: "coin" },
      { name: "Rebirth tokens", value: "+1", icon: "star" },
    ]).slice(0, 3);
    const cost: GuiBarSpec = bp.bars?.[0] ?? { name: "CostBar", label: "742,000 / 1,000,000 Coins", value: 742000, max: 1000000, variant: "warning", icon: "coin" };
    const gainH = (1 - 0.06 * (gains.length - 1)) / Math.max(1, gains.length);
    const card = (name: string, caption: string, value: string, x: number, anchorX: number): GuiNode => ({
      kind: "panel",
      name,
      pos: [x, 0.5],
      size: [0.4, 1],
      anchor: [anchorX, 0.5],
      children: [
        { kind: "label", name: "Caption", pos: [0.5, 0.08], size: [0.8, 0.3], anchor: [0.5, 0], text: caption, maxTextSize: 18 },
        { kind: "label", name: "Multiplier", pos: [0.5, 0.92], size: [0.8, 0.52], anchor: [0.5, 1], text: value, font: "display", maxTextSize: 40 },
      ],
    });
    out.children = [
      {
        kind: "panel",
        name: "RebirthModal",
        pos: [0.5, 0.5],
        size: [0.6, 0.76],
        anchor: [0.5, 0.5],
        aspectRatio: 1.3,
        minSize: [320, 246],
        maxSize: [860, 660],
        children: [
          { kind: "header", name: "Header", pos: [0.5, 0.03], size: [0.94, 0.14], anchor: [0.5, 0], title: bp.title ?? "REBIRTH" },
          {
            kind: "frame",
            name: "MultiplierRow",
            pos: [0.5, 0.2],
            size: [0.94, 0.2],
            anchor: [0.5, 0],
            children: [
              card("NowCard", "NOW", bp.multiplier?.[0] ?? "x2", 0, 0),
              { kind: "icon", name: "ArrowRightIcon", icon: "arrow-right", pos: [0.5, 0.5], size: [0.12, 0.6], anchor: [0.5, 0.5] },
              card("NextCard", "NEXT", bp.multiplier?.[1] ?? "x3", 1, 1),
            ],
          },
          {
            kind: "frame",
            name: "Gains",
            pos: [0.06, 0.43],
            size: [0.88, 0.18],
            layout: { kind: "list", direction: "Vertical", padding: 0.06 },
            children: ((keys) => gains.map((g, idx) => statRow("Reward", g, keys[idx]!, idx, gainH)))(entryNames(gains.map((g) => g.name))),
          },
          {
            kind: "bar",
            name: cost.name,
            pos: [0.53, 0.65],
            size: [0.8, 0.08],
            anchor: [0.5, 0],
            label: cost.label,
            value: cost.value,
            max: cost.max,
            ...(cost.color ? { barColor: cost.color } : {}),
            ...(cost.variant ? { variant: cost.variant } : {}),
            ...(cost.icon ? { icon: cost.icon } : {}),
          },
          {
            kind: "label",
            name: "ResetNote",
            pos: [0.5, 0.76],
            size: [0.88, 0.06],
            anchor: [0.5, 0],
            text: bp.subtitle ?? "Coins and upgrades reset. Pets and gems stay.",
            maxTextSize: 18,
          },
          { kind: "button", name: "RebirthButton", pos: [0.5, 0.97], size: [0.5, 0.12], anchor: [0.5, 1], text: "REBIRTH", icon: "refresh", variant: "warning" },
        ],
      },
    ];
    return out;
  }

  // "daily-reward"
  out.name ??= "DailyRewardGui";
  const days: GuiItemSpec[] = bp.items ?? [
    { name: "Day 1", rarity: "common", badge: "+100", icon: "coin" },
    { name: "Day 2", rarity: "uncommon", badge: "+250", icon: "coin" },
    { name: "Day 3", rarity: "uncommon", badge: "+500", icon: "coin" },
    { name: "Day 4", rarity: "rare", badge: "x2 XP", icon: "bolt" },
    { name: "Day 5", rarity: "rare", badge: "+25", icon: "gem" },
    { name: "Day 6", rarity: "epic", badge: "Crate", icon: "crate" },
    { name: "Day 7", rarity: "legendary", badge: "PET!", icon: "egg" },
  ];
  out.children = [
    {
      kind: "panel",
      name: "DailyRewardModal",
      pos: [0.5, 0.5],
      size: [0.76, 0.74],
      anchor: [0.5, 0.5],
      aspectRatio: 1.55,
      minSize: [340, 220],
      maxSize: [1080, 700],
      children: [
        {
          kind: "header",
          name: "Header",
          pos: [0.5, 0.03],
          size: [0.95, 0.14],
          anchor: [0.5, 0],
          title: bp.title ?? "DAILY REWARDS",
        },
        {
          kind: "grid",
          name: "DaysGrid",
          pos: [0.5, 0.19],
          size: [0.95, 0.56],
          anchor: [0.5, 0],
          items: days,
          itemsLayout: { kind: "grid", cellSize: [0.23, 0.45], padding: 0.02 },
        },
        {
          kind: "button",
          name: "ClaimTodayButton",
          pos: [0.5, 0.94],
          size: [0.46, 0.16],
          anchor: [0.5, 1],
          text: "CLAIM DAY REWARD",
          variant: "success",
        },
      ],
    },
  ];
  return out;
}

/** The controller LocalScript for a screen (see gui-controller.ts). */
export function generateGuiController(screenName: string, opts: GuiControllerOptions = {}): string {
  return guiControllerSource(screenName, opts);
}

function readUdim2(val: unknown): [number, number, number, number] | undefined {
  if (isPlainObject(val) && Array.isArray(val.UDim2) && val.UDim2.length >= 2) {
    const x = val.UDim2[0] as unknown[];
    const y = val.UDim2[1] as unknown[];
    if (Array.isArray(x) && Array.isArray(y)) {
      return [Number(x[0] ?? 0), Number(x[1] ?? 0), Number(y[0] ?? 0), Number(y[1] ?? 0)];
    }
  }
  if (Array.isArray(val) && val.length >= 2 && Array.isArray(val[0]) && Array.isArray(val[1])) {
    return [Number(val[0][0] ?? 0), Number(val[0][1] ?? 0), Number(val[1][0] ?? 0), Number(val[1][1] ?? 0)];
  }
  return undefined;
}

function readVector2(val: unknown): [number, number] | undefined {
  if (isPlainObject(val) && Array.isArray(val.Vector2) && val.Vector2.length >= 2) {
    return [Number(val.Vector2[0]), Number(val.Vector2[1])];
  }
  if (Array.isArray(val) && val.length >= 2) return [Number(val[0]), Number(val[1])];
  return undefined;
}

function readEnum(val: unknown): string | undefined {
  if (typeof val === "string") return val;
  if (isPlainObject(val) && typeof val.Enum === "string") return val.Enum;
  return undefined;
}

const GUI_OBJECT_CLASSES = new Set([
  "Frame",
  "CanvasGroup",
  "ScrollingFrame",
  "TextLabel",
  "TextButton",
  "TextBox",
  "ImageLabel",
  "ImageButton",
  "ViewportFrame",
]);

const BUTTON_CLASSES = new Set(["TextButton", "ImageButton"]);
const TEXT_CLASSES = new Set(["TextLabel", "TextButton", "TextBox"]);
const IMAGE_CLASSES = new Set(["ImageLabel", "ImageButton"]);
const ROOT_CONTAINER_CLASSES = new Set(["Frame", "CanvasGroup", "ScrollingFrame", "ImageLabel"]);
const CONSTRAINT_CLASSES = new Set(["UIAspectRatioConstraint", "UISizeConstraint", "UITextSizeConstraint", "UICorner", "UIStroke", "UIScale", "UIListLayout", "UIGridLayout", "UIPageLayout", "UIFlexItem"]);

/** Copy that reads as unfinished or generated: lorem ipsum, stock names, Roblox's default texts, "Item 1" (ADR-013). */
const FILLER_COPY: readonly RegExp[] = [
  /\blorem ipsum\b|\bdolor sit amet\b/i,
  /\b(john|jane) doe\b/i,
  /\bacme\b/i,
  /\b(placeholder|sample text|your text here|text goes here|insert text|enter text)\b/i,
  // A leading TODO or FIXME marker; "Your todo list", "Type here to chat" and "TBD" are real game copy.
  /^\s*(todo|fixme)\b/i,
  /^(label|button|text|textlabel|textbutton|textbox|panel|title|heading)$/i,
  /^(item|option|button|label|text|title|card|product|tab|entry|thing|sample)\s*#?\d+$/i,
];

/** More font families than this on one screen reads as a ransom note: a display and a body font, one more at most. */
const MAX_FONT_FAMILIES = 3;

/** The icon to use instead of a typed symbol on a button (ADR-013). */
const GLYPH_ICONS: ReadonlyArray<[RegExp, string]> = [
  [/^[xX\u00D7]$/, "close"],
  [/^\+$/, "plus"],
  [/^[-\u2212\u2013]$/, "minus"],
  [/^(<|<<|\u2039|\u00AB|\u2190)$/, "chevron-left"],
  [/^(>|>>|\u203A|\u00BB|\u2192)$/, "chevron-right"],
  [/^(\^|\u2191)$/, "chevron-up"],
  [/^\u2193$/, "chevron-down"],
  [/^\?$/, "question"],
  [/^!$/, "alert"],
  [/^(\.\.\.|\u2026|=|\u2261)$/, "menu"],
  [/^\$$/, "cash"],
  [/^\*$/, "star"],
];

const stripTags = (text: string): string => text.replace(/<[^>]*>/g, "").trim();

/** A font family name from a text object's `FontFace` (Rojo's `{ Font: { family } }`) or its legacy `Font` enum. */
function fontFamilyOf(props: Record<string, unknown>): string | undefined {
  const short = (family: string) => family.replace(/^.*\//, "").replace(/\.json$/i, "");
  const face = props.FontFace;
  if (isPlainObject(face)) {
    const inner = isPlainObject(face.Font) ? face.Font : face;
    const family = inner.family ?? inner.Family;
    if (typeof family === "string" && family) return short(family);
  }
  const legacy = readEnum(props.Font);
  if (!legacy) return undefined;
  const mapped = fontFaceFor(legacy);
  return mapped ? short(mapped.Font.family) : legacy;
}

/** A corner radius in px when it is a plain offset corner between square and pill, else undefined. */
function offsetRadius(corner: RojoModelNode | undefined): number | undefined {
  const v = corner?.properties?.CornerRadius;
  const udim = isPlainObject(v) && Array.isArray(v.UDim) ? v.UDim : Array.isArray(v) ? v : undefined;
  if (!udim || udim.length < 2) return undefined;
  const [scale, offset] = [Number(udim[0]), Number(udim[1])];
  return scale === 0 && offset > 0 && offset < 99 ? offset : undefined;
}

/** What a button shows as its words: its own Text, else the TextLabel that carries them (icon and 9-slice buttons). */
function buttonWords(n: RojoModelNode): string | undefined {
  const own = n.properties?.Text;
  if (typeof own === "string" && stripTags(own) !== "") return stripTags(own);
  // Only the button's own Label: a badge such as "!" or a count is not what the button says.
  const label = (n.children ?? []).find((c) => c.className === "TextLabel" && c.name === "Label" && typeof c.properties?.Text === "string");
  return label ? stripTags(label.properties!.Text as string) : undefined;
}

/** The icon a button labelled with a lone typed symbol should use, "" when no icon fits, undefined when it is no glyph. */
function glyphIcon(words: string, name: string): string | undefined {
  if (words === "" || findEmoji(words).length > 0) return undefined;
  const lone = /^[\p{P}\p{S}]{1,3}$/u.test(words) || (/^[xX]$/.test(words) && /close|exit|dismiss|cancel/i.test(name));
  if (!lone) return undefined;
  return GLYPH_ICONS.find(([re]) => re.test(words))?.[1] ?? "";
}

function computeBoxForViewport(
  sizeUdim: [number, number, number, number] | undefined,
  parentBox: [number, number],
  aspect: number | undefined,
  minSize: [number, number] | undefined,
  maxSize: [number, number] | undefined,
): [number, number] {
  let w = sizeUdim ? sizeUdim[0] * parentBox[0] + sizeUdim[1] : parentBox[0];
  let h = sizeUdim ? sizeUdim[2] * parentBox[1] + sizeUdim[3] : parentBox[1];
  if (minSize) {
    w = Math.max(w, minSize[0]);
    h = Math.max(h, minSize[1]);
  }
  if (maxSize) {
    w = Math.min(w, maxSize[0]);
    h = Math.min(h, maxSize[1]);
  }
  if (aspect && aspect > 0 && w > 0 && h > 0) {
    if (w / h > aspect) {
      w = h * aspect;
    } else {
      h = w / aspect;
    }
  }
  return [round4(w), round4(h)];
}

/** UX QA of a GUI model. `extra` carries build-time findings (icons) that count toward the score like any other. */
export function analyzeGui(model: RojoModelNode, extra: GuiIssue[] = []): GuiQA {
  const issues: GuiIssue[] = [];
  const emojiIssues: GuiIssue[] = [];
  let nodeCount = 0;
  let guiObjectCount = 0;
  let interactiveCount = 0;
  let constraintCount = 0;

  const countTree = (n: RojoModelNode) => {
    nodeCount += 1;
    if (GUI_OBJECT_CLASSES.has(n.className)) guiObjectCount += 1;
    if (BUTTON_CLASSES.has(n.className)) interactiveCount += 1;
    if (CONSTRAINT_CLASSES.has(n.className)) constraintCount += 1;
    for (const c of n.children ?? []) countTree(c);
  };
  countTree(model);
  const rootEmoji = typeof model.name === "string" ? findEmoji(model.name) : [];
  if (rootEmoji.length > 0) {
    emojiIssues.push({
      severity: "error",
      code: "emoji-text",
      node: model.name!,
      message: `Name contains emoji or pictographic symbols (${rootEmoji.join(" ")}); use plain words (ADR-013)`,
    });
  }

  // A design screen's view layers (one per view and device class, RGbloxViewports) are alternatives the controller
  // shows one at a time, so only the largest counts toward what is on screen at once (ADR-041).
  const layerCount = (n: RojoModelNode): number => (GUI_OBJECT_CLASSES.has(n.className) ? 1 : 0) + (n.children ?? []).reduce((a, c) => a + layerCount(c), 0);
  const views = (model.children ?? []).filter((c) => typeof c.attributes?.RGbloxViewports === "string").map(layerCount);
  const shownCount = guiObjectCount - views.reduce((a, b) => a + b, 0) + Math.max(0, ...views);
  if (shownCount > 150) {
    issues.push({
      severity: "warning",
      code: "high-gui-count",
      node: model.name ?? model.className,
      message: `${shownCount} GuiObjects on screen at once exceed 150; paginate lists or pool slots`,
    });
  }

  const rootProps = model.properties ?? {};
  const isScreen = model.className === "ScreenGui";
  const ignoreInset = rootProps.IgnoreGuiInset === true;

  if (isScreen && rootProps.ResetOnSpawn === true) {
    issues.push({
      severity: "warning",
      code: "reset-on-spawn-hud",
      node: model.name ?? "ScreenGui",
      message: "ScreenGui has ResetOnSpawn=true; persistent HUD state will reset on respawn",
    });
  }

  const zBehavior = readEnum(rootProps.ZIndexBehavior);
  const topGuiChildren = (model.children ?? []).filter((c) => GUI_OBJECT_CLASSES.has(c.className));
  if (isScreen && (zBehavior === "Global" || (!zBehavior && topGuiChildren.length > 1))) {
    issues.push({
      severity: "warning",
      code: "zindex-conflict",
      node: model.name ?? "ScreenGui",
      message: `ZIndexBehavior is ${zBehavior ?? "unset (defaults Global)"}; set ZIndexBehavior="Sibling"`,
    });
  }

  const minButtonByVp: Record<keyof typeof VIEWPORT_PRESETS, number> = {
    phone: Infinity,
    tablet: Infinity,
    desktop: Infinity,
  };
  const rootCount = topGuiChildren.length;
  const families = new Set<string>();
  const roundedParents: RoundedParent[] = [];
  // Look rules (ADR-041): nodes left in Roblox's unstyled defaults, and the brightness of every visible fill.
  const unstyled: string[] = [];
  const fills: number[] = [];

  const walkGui = (
    n: RojoModelNode,
    path: string,
    depth: number,
    vpBoxes: Record<keyof typeof VIEWPORT_PRESETS, [number, number]>,
    rounded: RoundedParent | undefined,
  ) => {
    const props = n.properties ?? {};
    const children = n.children ?? [];
    for (const [field, value] of [["Name", n.name], ["Text", props.Text], ["PlaceholderText", props.PlaceholderText]] as const) {
      const found = typeof value === "string" ? findEmoji(value) : [];
      if (found.length > 0) {
        emojiIssues.push({
          severity: "error",
          code: "emoji-text",
          node: path,
          message: `${field} contains emoji or pictographic symbols (${found.join(" ")}); use plain words or an icon node (ADR-013)`,
        });
      }
    }
    if (GUI_OBJECT_CLASSES.has(n.className) && n !== model && !(typeof props.BackgroundTransparency === "number" && props.BackgroundTransparency >= 0.95)) {
      const bg = props.BackgroundColor3;
      const rgb = isPlainObject(bg) && Array.isArray(bg.Color3) ? (bg.Color3 as number[]) : undefined;
      if (bg === undefined || (rgb && rgb.every((v, k) => Math.abs(v - [163, 162, 165][k]! / 255) < 1 / 255))) unstyled.push(path);
      else if (rgb) fills.push(0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!);
    }
    if (TEXT_CLASSES.has(n.className)) {
      const family = fontFamilyOf(props);
      if (family) families.add(family);
      const shows = (typeof props.Text === "string" && props.Text !== "") || (typeof props.PlaceholderText === "string" && props.PlaceholderText !== "");
      if (shows && (!family || family === "Legacy")) unstyled.push(path);
      for (const [field, value] of [["Text", props.Text], ["PlaceholderText", props.PlaceholderText]] as const) {
        const text = typeof value === "string" ? stripTags(value) : "";
        if (text && FILLER_COPY.some((re) => re.test(text))) {
          issues.push({
            severity: "warning",
            code: "placeholder-copy",
            node: path,
            message: `${field} "${text.length > 40 ? `${text.slice(0, 37)}...` : text}" reads as filler; write the game's own words (ADR-013)`,
          });
        }
      }
    }
    const ownRadius = GUI_OBJECT_CLASSES.has(n.className) ? offsetRadius(children.find((c) => c.className === "UICorner")) : undefined;
    if (BUTTON_CLASSES.has(n.className)) {
      const words = buttonWords(n);
      const icon = words === undefined ? undefined : glyphIcon(words, n.name ?? "");
      if (icon !== undefined) {
        issues.push({
          severity: "warning",
          code: "text-glyph-button",
          node: path,
          message: icon
            ? `Button text "${words}" is a typed symbol; use icon: "${icon}" (with a word where the action needs one) (ADR-013)`
            : `Button text "${words}" is a typed symbol; use an icon instead (gui_build mode=icons lists them) (ADR-013)`,
        });
      }
    }
    const aspectNode = children.find((c) => c.className === "UIAspectRatioConstraint");
    const sizeConstraintNode = children.find((c) => c.className === "UISizeConstraint");
    const gridLayoutNode = children.find((c) => c.className === "UIGridLayout");
    const listLayoutNode = children.find((c) => c.className === "UIListLayout");

    const aspectVal = aspectNode && typeof aspectNode.properties?.AspectRatio === "number" ? aspectNode.properties.AspectRatio : undefined;
    const minSizeVal = sizeConstraintNode ? readVector2(sizeConstraintNode.properties?.MinSize) : undefined;
    const maxSizeVal = sizeConstraintNode ? readVector2(sizeConstraintNode.properties?.MaxSize) : undefined;
    const sizeUdim = readUdim2(props.Size);
    const posUdim = readUdim2(props.Position);

    const nextBoxes: Record<keyof typeof VIEWPORT_PRESETS, [number, number]> = {
      phone: GUI_OBJECT_CLASSES.has(n.className) ? computeBoxForViewport(sizeUdim, vpBoxes.phone, aspectVal, minSizeVal, maxSizeVal) : vpBoxes.phone,
      tablet: GUI_OBJECT_CLASSES.has(n.className) ? computeBoxForViewport(sizeUdim, vpBoxes.tablet, aspectVal, minSizeVal, maxSizeVal) : vpBoxes.tablet,
      desktop: GUI_OBJECT_CLASSES.has(n.className) ? computeBoxForViewport(sizeUdim, vpBoxes.desktop, aspectVal, minSizeVal, maxSizeVal) : vpBoxes.desktop,
    };

    let innerRounded = rounded;
    if (ownRadius !== undefined) {
      // A radius of half the shorter side or more is a pill, which reads as a shape of its own, not a nested corner.
      const pill = ownRadius * 2 >= Math.min(...nextBoxes.phone) - 0.5;
      if (rounded && ownRadius >= rounded.r && !pill) rounded.offenders.push(`${n.name ?? n.className} ${ownRadius}px`);
      innerRounded = { r: ownRadius, name: n.name ?? n.className, path, offenders: [] };
      roundedParents.push(innerRounded);
    }

    if (depth === 1 && ROOT_CONTAINER_CLASSES.has(n.className) && sizeUdim) {
      const [sx, ox, sy, oy] = sizeUdim;
      if ((sx === 0 && ox > 0) || (sy === 0 && oy > 0)) {
        issues.push({
          severity: "error",
          code: "pixel-size-root",
          node: path,
          message: "Top-level GUI container uses pure pixel Offset sizing; use scale UDim2 + constraints",
        });
      }
      // A layer that draws nothing (no fill, stroke, gradient, shadow or image) cannot look stretched (ADR-037).
      const drawsNothing = props.BackgroundTransparency === 1 && !IMAGE_CLASSES.has(n.className) && !children.some((c) => c.className === "UIStroke" || c.className === "UIGradient" || c.className === "UIShadow");
      if ((sx >= 0.35 && sy >= 0.35) && !aspectNode && !sizeConstraintNode && !drawsNothing) {
        issues.push({
          severity: "warning",
          code: "missing-aspect-constraint",
          node: path,
          message: "Large root GUI container lacks UIAspectRatioConstraint or UISizeConstraint",
        });
      }
    }

    if (n.className === "ViewportFrame" && !aspectNode && !sizeConstraintNode) {
      issues.push({
        severity: "warning",
        code: "missing-aspect-constraint",
        node: path,
        message: "ViewportFrame lacks UIAspectRatioConstraint or UISizeConstraint",
      });
    }

    if (TEXT_CLASSES.has(n.className) && props.TextScaled === true && !children.some((c) => c.className === "UITextSizeConstraint")) {
      issues.push({
        severity: "warning",
        code: "missing-text-constraint",
        node: path,
        message: "TextScaled=true without UITextSizeConstraint risks oversized text on large monitors",
      });
    }

    if (TEXT_CLASSES.has(n.className)) {
      const bgAlpha = typeof props.BackgroundTransparency === "number" ? props.BackgroundTransparency : 0;
      const bgVal = isPlainObject(props.BackgroundColor3) && Array.isArray(props.BackgroundColor3.Color3) ? (props.BackgroundColor3.Color3 as number[]) : undefined;
      const fgVal = isPlainObject(props.TextColor3) && Array.isArray(props.TextColor3.Color3) ? (props.TextColor3.Color3 as number[]) : undefined;
      if (bgAlpha <= 0.35 && bgVal && bgVal.length >= 3 && fgVal && fgVal.length >= 3) {
        const ratio = wcagContrast([Number(bgVal[0]), Number(bgVal[1]), Number(bgVal[2])], [Number(fgVal[0]), Number(fgVal[1]), Number(fgVal[2])]);
        if (ratio < 3.0) {
          issues.push({
            severity: "warning",
            code: "low-contrast-text",
            node: path,
            message: `WCAG contrast ratio ${round4(ratio)}:1 is below 3.0:1; increase text/background contrast`,
          });
        }
      }
    }

    if (ignoreInset && (depth === 1 || BUTTON_CLASSES.has(n.className)) && posUdim && posUdim[2] < 0.08 && props.Visible !== false) {
      issues.push({
        severity: "warning",
        code: "unsafe-top-bar",
        node: path,
        message: "Placed inside IgnoreGuiInset top bar zone (posY < 0.08); may collide with CoreGui/notch",
      });
    }

    if (IMAGE_CLASSES.has(n.className)) {
      const scaleType = readEnum(props.ScaleType);
      if (scaleType === "Slice" && !props.SliceCenter) {
        issues.push({
          severity: "error",
          code: "nine-slice-missing-center",
          node: path,
          message: "ScaleType=Slice requires SliceCenter Rect bounds",
        });
      }
    }

    if (n.className === "ScrollingFrame" && (gridLayoutNode || listLayoutNode)) {
      const autoCanvas = readEnum(props.AutomaticCanvasSize);
      if (!autoCanvas || autoCanvas === "None") {
        issues.push({
          severity: "warning",
          code: "scroll-missing-auto-canvas",
          node: path,
          message: "ScrollingFrame with layout lacks AutomaticCanvasSize (X/Y/XY)",
        });
      }
    }

    if (BUTTON_CLASSES.has(n.className)) {
      if (props.Selectable === false) {
        issues.push({
          severity: "warning",
          code: "unselectable-button",
          node: path,
          message: "Button has Selectable=false; unreachable via gamepad navigation",
        });
      }
      for (const vp of ["phone", "tablet", "desktop"] as const) {
        const minSide = Math.min(nextBoxes[vp][0], nextBoxes[vp][1]);
        minButtonByVp[vp] = Math.min(minButtonByVp[vp], minSide);
      }
      const phoneMin = Math.min(nextBoxes.phone[0], nextBoxes.phone[1]);
      if (phoneMin < 28) {
        issues.push({
          severity: "warning",
          code: "tiny-touch-target",
          node: path,
          message: `Touch target ~${round4(nextBoxes.phone[0])}x${round4(nextBoxes.phone[1])}px on phone (< 28px minimum)`,
        });
      }
    }

    // If ScrollingFrame uses UIGridLayout, children get sized by CellSize rather than parent's full frame
    let childBoxes = nextBoxes;
    if (gridLayoutNode) {
      const cellUdim = readUdim2(gridLayoutNode.properties?.CellSize);
      if (cellUdim) {
        childBoxes = {
          phone: computeBoxForViewport(cellUdim, nextBoxes.phone, undefined, undefined, undefined),
          tablet: computeBoxForViewport(cellUdim, nextBoxes.tablet, undefined, undefined, undefined),
          desktop: computeBoxForViewport(cellUdim, nextBoxes.desktop, undefined, undefined, undefined),
        };
      }
    }

    for (const c of children) {
      const label = c.name ? `${path}.${c.name}` : `${path}.${c.className}`;
      walkGui(c, label, depth + 1, childBoxes, innerRounded);
    }
  };

  for (const child of model.children ?? []) {
    const label = child.name ?? child.className;
    walkGui(
      child,
      label,
      1,
      {
        phone: [...VIEWPORT_PRESETS.phone],
        tablet: [...VIEWPORT_PRESETS.tablet],
        desktop: [...VIEWPORT_PRESETS.desktop],
      },
      undefined,
    );
  }
  // One warning per rounded parent: a grid of same-radius slots is one design decision, not twenty mistakes.
  for (const parent of roundedParents) {
    if (parent.offenders.length === 0) continue;
    const list = parent.offenders.length > 4 ? `${parent.offenders.slice(0, 4).join(", ")}...` : parent.offenders.join(", ");
    issues.push({
      severity: "warning",
      code: "radius-nesting",
      node: parent.path,
      message: `${parent.offenders.length} rounded ${parent.offenders.length === 1 ? "child" : "children"} of ${parent.name} (${parent.r}px) ${parent.offenders.length === 1 ? "is" : "are"} as round or rounder: ${list}; use its radius minus the gap (ADR-013)`,
    });
  }

  if (families.size > MAX_FONT_FAMILIES) {
    const list = [...families].sort();
    issues.push({
      severity: "warning",
      code: "font-overload",
      node: model.name ?? model.className,
      message: `${list.length} font families (${list.join(", ")}); keep a display and a body font, ${MAX_FONT_FAMILIES} at most (ADR-013)`,
    });
  }

  if (unstyled.length > 0) {
    issues.push({
      severity: "warning",
      code: "gui-default-style",
      node: unstyled[0]!,
      message: `${unstyled.length} node(s) keep Roblox's unstyled defaults (grey fill or the legacy font): ${unstyled.slice(0, 4).join(", ")}${unstyled.length > 4 ? ", ..." : ""}; give them theme colours and fonts so the screen does not read as a placeholder (ADR-041)`,
    });
  }
  if (fills.length >= 6 && Math.max(...fills) - Math.min(...fills) < 0.04) {
    issues.push({
      severity: "warning",
      code: "gui-flat-surfaces",
      node: model.name ?? model.className,
      message: `All ${fills.length} visible fills are one brightness, so panels, cards and buttons do not separate; layer them (background, surface, raised card, accent action) (ADR-041)`,
    });
  }

  // Emoji errors lead the list, then build findings, so the 60-issue cap never hides them.
  issues.unshift(...emojiIssues, ...extra);
  const errCount = issues.filter((i) => i.severity === "error").length;
  // One warning grades B, so A means no issue (ADR-041). A pending upload is a workflow step, not a flaw: it stays
  // listed but costs nothing.
  const warnCount = issues.filter((i) => i.severity === "warning" && i.code !== "icon-atlas-missing").length;
  const score = clamp(100 - errCount * 20 - warnCount * 11, 0, 100);
  const grade: GuiQA["grade"] = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F";

  return {
    nodeCount,
    guiObjectCount,
    interactiveCount,
    constraintCount,
    score,
    grade,
    viewports: {
      phone: { viewport: [...VIEWPORT_PRESETS.phone], minButtonPx: Number.isFinite(minButtonByVp.phone) ? round4(minButtonByVp.phone) : 0, rootCount },
      tablet: { viewport: [...VIEWPORT_PRESETS.tablet], minButtonPx: Number.isFinite(minButtonByVp.tablet) ? round4(minButtonByVp.tablet) : 0, rootCount },
      desktop: { viewport: [...VIEWPORT_PRESETS.desktop], minButtonPx: Number.isFinite(minButtonByVp.desktop) ? round4(minButtonByVp.desktop) : 0, rootCount },
    },
    issues: issues.slice(0, 60),
  };
}

/** Why content icons fell back to native frames, and what to do about it. */
function atlasMissingMessage(opts: CompileGuiOptions, list: string): string {
  const set = opts.atlas?.set ?? "icons";
  const again = "render it again (gui_build mode=icons write=true)";
  if (opts.atlasError) return `The icon atlas manifest is not usable (${opts.atlasError}), so ${list} render as flat native frames; ${again}.`;
  if (opts.atlasStale && opts.atlas?.image) {
    return `The "${set}" atlas PNG changed after its upload was recorded, so ${list} fall back to flat native frames; ${again}, upload it and record the new atlas_image.`;
  }
  if (opts.atlasStale) return `The "${set}" atlas PNG no longer matches its manifest, so ${list} render as flat native frames; ${again}, then upload it once and record atlas_image.`;
  if (!opts.atlas) {
    return `Content icons ${list} render as flat native frames; render the atlas (gui_build mode=icons write=true), upload its PNG once and record it with atlas_image for the 3D look.`;
  }
  if (!opts.atlas.image) return `The "${set}" atlas is rendered but not uploaded, so ${list} render as flat native frames; upload its PNG once and record it with atlas_image.`;
  return `Content icons ${list} are not in the uploaded "${set}" atlas and render as flat native frames; render it again with them (mode=icons) and upload again.`;
}

function iconIssuesFor(state: BuildState, screenName: string, opts: CompileGuiOptions): GuiIssue[] {
  const out: GuiIssue[] = [];
  for (const [icon, at] of state.unknown) {
    const hint = icon ? suggestIcon(icon) : undefined;
    out.push({
      severity: "warning",
      code: "unknown-icon",
      node: at,
      message: icon
        ? `Unknown icon "${icon}"${hint ? `; did you mean ${hint}?` : "."} It was left out (gui_build mode=icons lists all ${ICON_NAMES.length}).`
        : "Icon node names no icon; set icon to one of the names gui_build mode=icons lists.",
    });
  }
  const native = [...state.used].filter((n) => ICONS[n]!.kind === "content" && !state.fromAtlas.has(n)).sort();
  if (native.length > 0) out.push({ severity: "warning", code: "icon-atlas-missing", node: screenName, message: atlasMissingMessage(opts, native.join(", ")) });
  return out;
}

export function compileGui(rawBlueprint: GuiBlueprint, opts: CompileGuiOptions = {}): CompiledGui {
  const blueprint = rawBlueprint.template
    ? {
        ...buildTemplateBlueprint(rawBlueprint),
        ...(rawBlueprint.children && rawBlueprint.children.length > 0 ? {} : {}),
      }
    : rawBlueprint;

  const { name: themeName, tokens } = resolveTheme(blueprint.theme);
  const screenName = blueprint.name ?? "AppGui";
  const screenType = blueprint.screenType ?? "ScreenGui";

  const rootProps: Record<string, unknown> = {
    Enabled: true,
    ResetOnSpawn: blueprint.resetOnSpawn ?? false,
    ZIndexBehavior: { Enum: "Sibling" },
  };
  if (screenType === "ScreenGui") {
    // Studio links the two: IgnoreGuiInset = true means ScreenInsets = None. Contradicting values would not read back.
    const ignoreInset = blueprint.ignoreGuiInset ?? false;
    rootProps.IgnoreGuiInset = ignoreInset;
    rootProps.DisplayOrder = Math.round(blueprint.displayOrder ?? 0);
    rootProps.ScreenInsets = { Enum: ignoreInset ? "None" : "CoreUISafeInsets" };
  }

  const rootChildren: RojoModelNode[] = [];
  // A stale atlas (its PNG changed after the manifest was written) is never drawn from: its cells may have moved.
  const state: BuildState = { count: 1, atlas: opts.atlasStale ? undefined : opts.atlas, used: new Set(), fromAtlas: new Set(), unknown: new Map() };

  const baseNodes = blueprint.children ?? [];
  for (const child of baseNodes) {
    rootChildren.push(compileGuiNode(child, tokens, state));
  }
  if (rawBlueprint.template && rawBlueprint.children && rawBlueprint.children.length > 0) {
    for (const extra of rawBlueprint.children) {
      rootChildren.push(compileGuiNode(extra, tokens, state));
    }
  }

  const model: RojoModelNode = {
    name: screenName,
    className: screenType,
    properties: rootProps,
    children: rootChildren,
  };
  implicitEnums(model);
  fontFaces(model);

  const qa = analyzeGui(model, [...iconIssuesFor(state, screenName, opts), ...(opts.extraIssues ?? [])]);
  const out: CompiledGui = {
    theme: themeName,
    tokens,
    model,
    qa,
    icons: { used: [...state.used].sort(), fromAtlas: [...state.fromAtlas].sort(), unknown: [...state.unknown.keys()].filter(Boolean) },
  };
  if (rawBlueprint.emitController) {
    // Menus take gamepad focus on start; HUDs never (focus there takes the thumbstick from the character), and
    // screens with a modal focus inside it when it opens.
    out.controller = generateGuiController(screenName, {
      focusOnStart: rawBlueprint.focusOnStart ?? (rawBlueprint.template !== undefined && FOCUS_ON_START_TEMPLATES.has(rawBlueprint.template)),
      ...(rawBlueprint.designRuntime ? { design: true } : {}),
    });
  }
  return out;
}
