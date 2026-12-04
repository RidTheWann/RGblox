import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { contrastRatio, hexToOklch, normalizeHex, oklchToHex } from "../src/core/color.ts";
import { CURATED_PROPS } from "../src/core/curated.ts";
import { buildTemplateBlueprint, compileGui, GUI_STYLES, GUI_TEMPLATES, GUI_THEMES, RARITY_COLORS, resolveTheme, type GuiBlueprint, type GuiNode } from "../src/core/gui.ts";
import { parseColor, type RojoModelNode } from "../src/core/model3d.ts";
import { GUI_PALETTES, paletteFrom } from "../src/core/palette.ts";
import { registerTools } from "../src/tools/registry.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { PlanOnlyTransport, StudioSession } from "../src/transport/session.ts";
import { cleanup, copyFixture, parseResult } from "./helpers.ts";

// Styles, palettes and retuned themes (ADR-013).

const hueOf = (hex: string): number => hexToOklch(hex)[2];
/** Indigo and violet: the default accent that reviewers call the first tell of generated UI. */
const inIndigoVioletBand = (hex: string): boolean => hexToOklch(hex)[1] > 0.04 && hueOf(hex) >= 268 && hueOf(hex) <= 310;
const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** Every hex the ten themes and the rarity colours used before Phase 14 (most from one public utility palette). */
const OLD_THEME_HEXES = new Set(
  "#06B6D4 #09101D #0B1324 #0D071A #0EA5E9 #0F172A #10B981 #111318 #111C33 #120B24 #141812 #161920 #16A34A #170F2E #172554 #172645 #172A2A #181B22 #1A2017 #1D3633 #1D4ED8 #1E293B #1E3A8A #1F1610 #1F261C #213E3B #221644 #222631 #22C55E #22D3EE #241911 #252A36 #2563EB #261224 #2B1B54 #2B3427 #2C524E #2D2118 #2E122B #2F3A2B #334155 #34D399 #376661 #38BDF8 #3B1938 #3B82F6 #3E2D20 #475569 #4A3525 #4ADE80 #4D5E44 #52224E #6366F1 #64748B #6B2D66 #84CC16 #94A3B8 #A3B18A #A7F3D0 #A855F7 #B45309 #BFDBFE #C084FC #C4B5FD #CBD5E1 #D6C3A5 #D97706 #DC2626 #E2E8F0 #EAB308 #ECFCCB #ECFDF5 #ECFEFF #EF4444 #F1F5F9 #F43F5E #F472B6 #F59E0B #F8FAFC #FACC15 #FB7185 #FB923C #FBBF24 #FBCFE8 #FCD34D #FDE68A #FEF3C7 #FF2A6D #FF5E7E #FFF1F2 #FFFBEB".split(
    " ",
  ),
);

const COLOR_KEYS = ["bg", "surface", "surfaceAlt", "accent", "accent2", "success", "warning", "danger", "text", "textMuted", "stroke", "outline"] as const;

function walk(n: RojoModelNode, visit: (n: RojoModelNode, parents: RojoModelNode[]) => void, parents: RojoModelNode[] = []): void {
  visit(n, parents);
  for (const c of n.children ?? []) walk(c, visit, [...parents, n]);
}
const find = (root: RojoModelNode, name: string): RojoModelNode => {
  let hit: RojoModelNode | undefined;
  walk(root, (n) => {
    if (!hit && n.name === name) hit = n;
  });
  assert.ok(hit, `no node named ${name}`);
  return hit;
};
const kid = (n: RojoModelNode, className: string): RojoModelNode | undefined => n.children?.find((c) => c.className === className);
const named = (n: RojoModelNode, name: string): RojoModelNode | undefined => n.children?.find((c) => c.name === name);
const color3 = (v: unknown): number[] => (v as { Color3: number[] }).Color3;
const hexOf = (v: unknown): string => `#${color3(v).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const cornerPx = (n: RojoModelNode): number | undefined => {
  const c = kid(n, "UICorner");
  if (!c) return undefined;
  const [scale, offset] = (c.properties?.CornerRadius as { UDim: [number, number] }).UDim;
  return scale > 0 ? undefined : offset;
};
const GUI_OBJECTS = new Set(["Frame", "TextLabel", "TextButton", "TextBox", "ImageLabel", "ImageButton", "ScrollingFrame", "CanvasGroup", "ViewportFrame"]);

function sampler(theme: GuiBlueprint["theme"]): GuiBlueprint {
  return {
    name: "StyleSampler",
    theme,
    children: [
      {
        kind: "panel",
        name: "Card",
        pos: [0.5, 0.5],
        anchor: [0.5, 0.5],
        size: [0.6, 0.7],
        aspectRatio: 1.4,
        children: [
          { kind: "header", name: "Hdr", pos: [0.5, 0.03], anchor: [0.5, 0], size: [0.94, 0.14], title: "Shop" },
          { kind: "button", name: "Buy", text: "Buy", pos: [0.05, 0.8], size: [0.3, 0.14] },
          { kind: "button", name: "CartBtn", text: "Cart", icon: "cart", pos: [0.4, 0.8], size: [0.3, 0.14] },
          { kind: "slot", name: "Sword", title: "Sword", price: "250", rarity: "rare", icon: "sword", pos: [0.05, 0.22], size: [0.25, 0.5] },
          { kind: "currency", name: "Coins", amount: "1,200", pos: [0.4, 0.22], size: [0.3, 0.12] },
          { kind: "bar", name: "Health", value: 60, max: 100, pos: [0.4, 0.4], size: [0.4, 0.08] },
        ],
      },
    ],
  };
}

describe("colour maths (OKLCH)", () => {
  it("converts sRGB hex to OKLCH and back", () => {
    const [l, c, h] = hexToOklch("#FF0000");
    assert.ok(Math.abs(l - 0.628) < 0.002 && Math.abs(c - 0.2577) < 0.002 && Math.abs(h - 29.23) < 0.3, `${l} ${c} ${h}`);
    const white = hexToOklch("#FFFFFF");
    assert.ok(Math.abs(white[0] - 1) < 1e-3 && white[1] < 1e-3);
    for (const hex of ["#FF7849", "#1F7AE0", "#0C0A14", "#F6F1E7", "#3FE0D0", "#808080"]) assert.equal(oklchToHex(hexToOklch(hex)), hex);
  });

  it("maps colours outside sRGB back into gamut by lowering chroma, keeping lightness and hue", () => {
    const hex = oklchToHex([0.7, 0.4, 150]);
    assert.match(hex, /^#[0-9A-F]{6}$/);
    const [l, c, h] = hexToOklch(hex);
    assert.ok(Math.abs(l - 0.7) < 0.02 && c < 0.4 && hueGap(h, 150) < 4, `${hex}: ${l} ${c} ${h}`);
  });

  it("normalizes hex input and rejects anything else", () => {
    assert.equal(normalizeHex("#f80"), "#FF8800");
    assert.equal(normalizeHex("ff8800"), "#FF8800");
    assert.equal(normalizeHex(" #1f7ae0 "), "#1F7AE0");
    for (const bad of ["#GG0000", "red", "#12345", ""]) assert.throws(() => normalizeHex(bad), /not a hex colour/);
    assert.ok(Math.abs(contrastRatio("#000000", "#FFFFFF") - 21) < 1e-6);
  });
});

describe("palette generator", () => {
  it("builds a dark palette around one game colour, keeping that colour exact", () => {
    const p = paletteFrom(["#ff8a00"]);
    assert.equal(p.accent, "#FF8A00");
    for (const k of COLOR_KEYS) assert.match(p[k], /^#[0-9A-F]{6}$/, k);
    for (const bg of [p.bg, p.surface, p.surfaceAlt]) {
      assert.ok(contrastRatio(p.text, bg) >= 7, `text on ${bg}`);
      assert.ok(contrastRatio(p.textMuted, bg) >= 4.5, `muted on ${bg}`);
    }
    assert.ok(hexToOklch(p.bg)[0] < 0.3, "dark background");
    assert.ok(hueGap(hueOf(p.accent2), hueOf(p.accent)) >= 60, "secondary differs from the accent");
    assert.ok(hueGap(hueOf(p.success), 148) < 20 && hueGap(hueOf(p.warning), 75) < 20 && hueGap(hueOf(p.danger), 25) < 20, "semantic colours stay semantic");
    assert.ok(hexToOklch(p.outline)[0] < hexToOklch(p.bg)[0], "outline darker than the background");
  });

  it("uses a second colour as the secondary accent and a third as the background, inferring light mode", () => {
    const dark = paletteFrom(["#FFC93C", "#4FB3FF", "#0F1626"]);
    assert.equal(dark.accent2, "#4FB3FF");
    assert.equal(dark.bg, "#0F1626");
    const light = paletteFrom(["#E0763C", "#2C8C7A", "#F6EBDD"]);
    assert.equal(light.bg, "#F6EBDD");
    assert.ok(contrastRatio(light.text, light.bg) >= 7 && contrastRatio(light.textMuted, light.surface) >= 4.5);
    assert.ok(hexToOklch(light.text)[0] < 0.4, "dark text on a light palette");
    const forced = paletteFrom(["#E0763C"], "light");
    assert.ok(hexToOklch(forced.bg)[0] > 0.9);
  });

  it("never derives an indigo or violet secondary", () => {
    for (const seed of ["#3FBF5A", "#7BC950", "#2ECC71", "#00C2A8", "#B6E33F", "#808080"]) {
      const p = paletteFrom([seed]);
      assert.equal(inIndigoVioletBand(p.accent2), false, `${seed} -> ${p.accent2}`);
    }
  });

  it("refuses bad input with a message that says what is wrong", () => {
    assert.throws(() => paletteFrom([]), /1 to 3 colours/);
    assert.throws(() => paletteFrom(["#111111", "#222222", "#333333", "#444444"]), /1 to 3 colours/);
    assert.throws(() => paletteFrom(["#GG0000"]), /not a hex colour/);
    assert.throws(() => paletteFrom(["#FF8800"], "sepia" as never), /mode must be dark or light/);
  });

  it("ships curated palettes that are readable and free of indigo or violet accents", () => {
    const names = Object.keys(GUI_PALETTES);
    assert.ok(names.length >= 10, `${names.length} palettes`);
    for (const name of names) {
      assert.match(name, /^[a-z]+(-[a-z]+)*$/);
      const spec = GUI_PALETTES[name]!;
      const p = paletteFrom(spec.colors, spec.mode);
      assert.equal(p.accent, normalizeHex(spec.colors[0]!), name);
      assert.ok(contrastRatio(p.text, p.bg) >= 7 && contrastRatio(p.text, p.surfaceAlt) >= 7, name);
      assert.ok(contrastRatio(p.textMuted, p.surface) >= 4.5, name);
      assert.equal(inIndigoVioletBand(p.accent) || inIndigoVioletBand(p.accent2), false, name);
    }
  });
});

describe("retuned themes", () => {
  it("keeps the ten theme names and gives each one style", () => {
    assert.deepEqual(Object.keys(GUI_THEMES).sort(), ["cartoon", "cozy", "cyberpunk", "fantasy", "glam", "military", "minimal-dark", "minimal-light", "scifi", "simulator"]);
    const styles = Object.fromEntries(Object.entries(GUI_THEMES).map(([k, t]) => [k, t.style]));
    assert.deepEqual(styles, {
      simulator: "chunky",
      scifi: "tactical",
      fantasy: "ornate",
      cyberpunk: "neon",
      "minimal-dark": "flat",
      "minimal-light": "flat",
      military: "bevel",
      cartoon: "sticker",
      glam: "glossy",
      cozy: "soft",
    });
    assert.deepEqual([...GUI_STYLES].sort(), ["bevel", "chunky", "flat", "glossy", "neon", "ornate", "pixel", "soft", "sticker", "tactical"]);
  });

  it("uses no colour from the old utility-palette themes and no indigo or violet accent", () => {
    for (const [name, t] of Object.entries(GUI_THEMES)) {
      for (const k of COLOR_KEYS) assert.equal(OLD_THEME_HEXES.has(t[k].toUpperCase()), false, `${name}.${k} ${t[k]}`);
      assert.equal(inIndigoVioletBand(t.accent), false, `${name} accent ${t.accent}`);
      assert.equal(inIndigoVioletBand(t.accent2), false, `${name} accent2 ${t.accent2}`);
    }
    for (const [tier, hex] of Object.entries(RARITY_COLORS)) assert.equal(OLD_THEME_HEXES.has(hex.toUpperCase()), false, tier);
    assert.equal(resolveTheme().name, "minimal-dark");
    assert.equal(inIndigoVioletBand(resolveTheme().tokens.accent), false);
  });

  it("builds templates from theme colours: no template sets a colour from the old utility palette", () => {
    const visit = (nodes: GuiNode[] | undefined, template: string): void => {
      for (const n of nodes ?? []) {
        for (const key of ["barColor", "textColor", "strokeColor", "bg", "iconColor"] as const) {
          const v = n[key];
          if (typeof v === "string") assert.equal(OLD_THEME_HEXES.has(v.toUpperCase()), false, `${template}: ${n.name}.${key} ${v}`);
        }
        visit(n.children, template);
      }
    };
    for (const template of GUI_TEMPLATES) visit(buildTemplateBlueprint({ template }).children, template);
    const hud = compileGui({ template: "hud", theme: { base: "minimal-dark", palette: "ember" } });
    const fill = (bar: string) => (find(find(hud.model, bar), "Fill").properties?.BackgroundColor3 as { Color3: number[] }).Color3.join();
    assert.equal(fill("HealthBar"), parseColor(hud.tokens.success).join(), "health follows the palette's success colour");
    assert.equal(fill("XpBar"), parseColor(hud.tokens.accent).join(), "XP follows the palette's accent");
  });

  it("keeps text readable on every theme surface", () => {
    for (const [name, t] of Object.entries(GUI_THEMES)) {
      for (const bg of [t.bg, t.surface, t.surfaceAlt]) assert.ok(contrastRatio(t.text, bg) >= 7, `${name}: text on ${bg}`);
      assert.ok(contrastRatio(t.textMuted, t.surface) >= 4.5, `${name}: muted on surface`);
      assert.equal(typeof t.gloss, "boolean", name);
      assert.ok(["none", "hard", "soft", "glow"].includes(t.shadow), `${name} shadow ${t.shadow}`);
    }
  });
});

describe("theme input", () => {
  it("layers a style over a base theme", () => {
    const r = resolveTheme({ base: "cartoon", style: "pixel" });
    assert.equal(r.name, "cartoon+pixel");
    assert.equal(r.tokens.style, "pixel");
    assert.equal(r.tokens.cornerRadius, 0);
    assert.equal(r.tokens.font, "Arcade");
    assert.equal(r.tokens.accent, GUI_THEMES.cartoon!.accent);
  });

  it("swaps colours for a named palette or a generated one, keeping the base shape and fonts", () => {
    const named = resolveTheme({ base: "fantasy", palette: "lagoon" });
    assert.equal(named.name, "fantasy+lagoon");
    assert.equal(named.tokens.font, "Fondamento");
    assert.equal(named.tokens.accent, paletteFrom(GUI_PALETTES.lagoon!.colors, GUI_PALETTES.lagoon!.mode).accent);
    const gen = resolveTheme({ base: "scifi", palette_from: ["#FFB000", "#2BD4C4"] });
    assert.equal(gen.name, "scifi+palette");
    assert.equal(gen.tokens.accent, "#FFB000");
    assert.equal(gen.tokens.accent2, "#2BD4C4");
    assert.equal(gen.tokens.style, "tactical");
    const lightGen = resolveTheme({ palette_from: ["#E0763C"], mode: "light" });
    assert.ok(hexToOklch(lightGen.tokens.bg)[0] > 0.9);
  });

  it("applies explicit tokens last and reads the old buttonStyle token as the style", () => {
    const r = resolveTheme({ base: "fantasy", style: "flat", tokens: { accent: "#38BDF8", cornerRadius: 20 } });
    assert.equal(r.name, "fantasy+flat+custom");
    assert.equal(r.tokens.accent, "#38BDF8");
    assert.equal(r.tokens.cornerRadius, 20);
    const legacy = resolveTheme({ base: "minimal-dark", tokens: { buttonStyle: "glossy" } as never });
    assert.equal(legacy.tokens.style, "glossy");
  });

  it("fills new tokens from the base for an old full token object and still compiles to grade A", () => {
    const old = {
      bg: "#111318", surface: "#181B22", surfaceAlt: "#222631", accent: "#6366F1", accent2: "#38BDF8", success: "#22C55E", warning: "#F59E0B",
      danger: "#EF4444", text: "#F8FAFC", textMuted: "#94A3B8", stroke: "#334155", cornerRadius: 12, strokeThickness: 1.5, font: "GothamBold",
      bodyFont: "GothamMedium", gradientAngle: 90, gradientLight: "#252A36", gradientDark: "#161920", panelTransparency: 0.04, buttonStyle: "flat",
    };
    const r = resolveTheme({ tokens: old as never });
    assert.equal(r.tokens.style, "flat");
    assert.equal(r.tokens.outline, GUI_THEMES["minimal-dark"]!.outline);
    assert.equal(typeof r.tokens.gloss, "boolean");
    const res = compileGui({ template: "shop", theme: { tokens: old as never } });
    assert.equal(res.qa.grade, "A", JSON.stringify(res.qa.issues));
  });

  it("refuses theme token colours it cannot read instead of drawing them grey", () => {
    assert.throws(() => resolveTheme({ base: "cyberpunk", tokens: { accent: "nope" } }), /tokens\.accent: "nope" is not a colour/);
    assert.throws(() => resolveTheme({ tokens: { outline: "#12345" } }), /tokens\.outline/);
    assert.equal(resolveTheme({ tokens: { accent: "#f80", danger: "#E5484D" } }).tokens.accent, "#f80");
  });

  it("names the valid choices when a theme, style or palette is unknown", () => {
    assert.throws(() => resolveTheme("cyber-punk"), /Unknown theme "cyber-punk".*cyberpunk/);
    assert.throws(() => resolveTheme({ style: "glassy" }), /Unknown style "glassy".*glossy/);
    assert.throws(() => resolveTheme({ palette: "ocean" }), /Unknown palette "ocean".*lagoon/);
    assert.throws(() => resolveTheme({ palette: "lagoon", palette_from: ["#FF8800"] }), /either palette or palette_from/);
    assert.throws(() => resolveTheme({ tokens: { style: "shiny" } as never }), /Unknown style "shiny"/);
  });
});

describe("styles", () => {
  const build = (style: string) => {
    const res = compileGui(sampler({ base: "minimal-dark", style }));
    return { res, card: find(res.model, "Card"), buy: find(res.model, "Buy"), hdr: find(res.model, "Hdr"), slot: find(res.model, "Sword") };
  };
  const shadowOf = (n: RojoModelNode) => kid(n, "UIShadow")?.properties as Record<string, unknown> | undefined;
  const blur = (s: Record<string, unknown>) => (s.BlurRadius as { UDim: [number, number] }).UDim;
  const offset = (s: Record<string, unknown>) => (s.Offset as { UDim2: [[number, number], [number, number]] }).UDim2;

  it("flat: solid fills, no gradients, gloss or shadows", () => {
    const { card, buy } = build("flat");
    for (const n of [card, buy]) {
      assert.equal(kid(n, "UIGradient"), undefined, n.name);
      assert.equal(kid(n, "UIShadow"), undefined, n.name);
    }
    assert.equal(named(buy, "TopGloss"), undefined);
  });

  it("glossy: gradient and top gloss on buttons, a soft shadow under panels", () => {
    const { card, buy } = build("glossy");
    assert.ok(kid(buy, "UIGradient") && named(buy, "TopGloss"));
    assert.ok(kid(card, "UIGradient"));
    assert.ok(blur(shadowOf(card)!)[0] > 0 || blur(shadowOf(card)!)[1] > 0);
  });

  it("bevel: a hard lip under buttons in a darker shade of the button", () => {
    const { buy } = build("bevel");
    const s = shadowOf(buy)!;
    assert.deepEqual(blur(s), [0, 0]);
    assert.ok(offset(s)[1][0] > 0, "offset down");
    const fill = parseColor(hexOf(buy.properties?.BackgroundColor3));
    const lip = color3(s.Color);
    assert.ok(lip.reduce((a, b) => a + b, 0) < fill.reduce((a, b) => a + b, 0), "lip darker than the button");
    assert.ok(kid(buy, "UIGradient"));
    assert.equal(named(buy, "TopGloss"), undefined);
  });

  it("neon: a centred glow in the accent colour and accent strokes", () => {
    const { res, buy } = build("neon");
    const s = shadowOf(buy)!;
    assert.deepEqual(offset(s), [[0, 0], [0, 0]]);
    assert.ok(blur(s)[0] > 0 || blur(s)[1] > 0);
    assert.equal(hexOf(s.Color), res.tokens.accent.toUpperCase());
    assert.equal(hexOf(kid(buy, "UIStroke")!.properties?.Color), res.tokens.accent.toUpperCase());
  });

  it("sticker: a white rim and a soft shadow", () => {
    const { buy, hdr } = build("sticker");
    assert.deepEqual(color3(kid(buy, "UIStroke")!.properties?.Color), [1, 1, 1]);
    assert.ok(blur(shadowOf(buy)!)[0] > 0 || blur(shadowOf(buy)!)[1] > 0);
    assert.ok(shadowOf(hdr), "cards get the shadow too");
  });

  it("chunky: thick dark outline, hard drop shadow and two-tone shading", () => {
    const { res, buy, slot } = build("chunky");
    const stroke = kid(buy, "UIStroke")!.properties!;
    assert.equal(hexOf(stroke.Color), res.tokens.outline.toUpperCase());
    assert.ok((stroke.Thickness as number) >= 2.5);
    const s = shadowOf(buy)!;
    assert.deepEqual(blur(s), [0, 0]);
    assert.equal(hexOf(s.Color), res.tokens.outline.toUpperCase());
    const kps = (kid(buy, "UIGradient")!.properties?.Color as { ColorSequence: { keypoints: Array<{ time: number; color: number[] }> } }).ColorSequence.keypoints;
    const step = kps.some((k, i) => i > 0 && k.time - kps[i - 1]!.time <= 0.01 && k.color.join() !== kps[i - 1]!.color.join());
    assert.ok(step, `hard step in ${JSON.stringify(kps)}`);
    assert.ok(shadowOf(slot), "slot cards get the hard shadow");
  });

  it("soft: no strokes, large radius, soft shadows", () => {
    const { card, buy } = build("soft");
    assert.equal(kid(card, "UIStroke"), undefined);
    assert.equal(kid(buy, "UIStroke"), undefined);
    assert.ok(cornerPx(card)! >= 16);
    assert.ok(blur(shadowOf(card)!)[0] > 0 || blur(shadowOf(card)!)[1] > 0);
  });

  it("tactical: square corners, an accent rail and see-through strokes", () => {
    const { card, buy } = build("tactical");
    assert.ok(cornerPx(card)! <= 2 && cornerPx(buy)! <= 2);
    const rail = named(card, "Rail");
    assert.equal(rail?.className, "Frame");
    assert.ok((kid(card, "UIStroke")!.properties?.Transparency as number) > 0);
  });

  it("pixel: square corners, mitred outlines, a stepped drop shadow and the pixel font for titles", () => {
    const { res, card, buy, hdr } = build("pixel");
    assert.equal(cornerPx(card), 0);
    assert.equal(cornerPx(buy), 0);
    assert.equal(kid(buy, "UIStroke")!.properties?.LineJoinMode, "Miter");
    const s = shadowOf(buy)!;
    assert.deepEqual(blur(s), [0, 0]);
    assert.ok(offset(s)[0][0] > 0 && offset(s)[1][0] > 0, "down and to the right");
    const title = named(hdr, "TitleLabel")!;
    assert.match(JSON.stringify(title.properties?.FontFace), /PressStart2P/);
    assert.equal(res.tokens.font, "Arcade");
  });

  it("ornate: a gold inner border on panels and toned buttons", () => {
    const { res, card, buy } = build("ornate");
    const inner = named(card, "InnerBorder")!;
    assert.equal(inner.className, "Frame");
    assert.equal(inner.properties?.BackgroundTransparency, 1);
    assert.equal(hexOf(kid(inner, "UIStroke")!.properties?.Color), res.tokens.accent.toUpperCase());
    assert.ok(kid(buy, "UIGradient"));
  });

  it("gloss is a switch of its own", () => {
    const on = compileGui(sampler({ base: "minimal-dark", style: "flat", tokens: { gloss: true } }));
    assert.ok(named(find(on.model, "Buy"), "TopGloss"));
    const off = compileGui(sampler({ base: "glam", tokens: { gloss: false } }));
    assert.equal(named(find(off.model, "Buy"), "TopGloss"), undefined);
  });

  it("never puts a decoration frame inside a layout, where it would take a slot", () => {
    for (const style of GUI_STYLES) {
      const res = compileGui(sampler({ base: "minimal-dark", style, tokens: { gloss: true } }));
      walk(res.model, (n) => {
        const layout = n.children?.some((c) => ["UIListLayout", "UIGridLayout", "UIPageLayout"].includes(c.className ?? ""));
        if (!layout) return;
        for (const c of n.children ?? []) assert.ok(!["TopGloss", "Rail", "InnerBorder"].includes(c.name ?? ""), `${style}: ${c.name} inside ${n.name}`);
      });
    }
  });

  it("nests corner radii: a rounded child is always less round than its rounded parent", () => {
    const check = (res: ReturnType<typeof compileGui>, label: string) =>
      walk(res.model, (n, parents) => {
        const own = cornerPx(n);
        if (own === undefined || own >= 99 || !GUI_OBJECTS.has(n.className)) return;
        const parent = [...parents].reverse().find((p) => GUI_OBJECTS.has(p.className) && cornerPx(p) !== undefined && cornerPx(p)! < 99);
        if (!parent || cornerPx(parent) === 0) return;
        assert.ok(own < cornerPx(parent)!, `${label}: ${n.name} (${own}) inside ${parent.name} (${cornerPx(parent)})`);
      });
    for (const theme of Object.keys(GUI_THEMES)) for (const template of GUI_TEMPLATES) check(compileGui({ template, theme }), `${theme}/${template}`);
    for (const style of GUI_STYLES) check(compileGui(sampler({ base: "minimal-dark", style })), style);
  });

  it("scores grade A in every style for every template", () => {
    for (const style of GUI_STYLES) {
      for (const template of GUI_TEMPLATES) {
        const res = compileGui({ template, theme: { base: "minimal-dark", style } });
        assert.equal(res.qa.grade, "A", `${style}/${template} got ${res.qa.score}: ${JSON.stringify(res.qa.issues)}`);
      }
    }
  });

  it("lays out only the icon and the label in an icon button, in every theme and style", () => {
    const themes: GuiBlueprint["theme"][] = [...Object.keys(GUI_THEMES), ...GUI_STYLES.map((style) => ({ base: "minimal-dark", style, tokens: { gloss: true } }))];
    for (const theme of themes) {
      const res = compileGui({ name: "IconButtons", theme, children: [{ kind: "button", name: "Buy", text: "Buy", icon: "cart", size: [0.3, 0.1] }] });
      const laidOut = (find(res.model, "Buy").children ?? []).filter((c) => GUI_OBJECTS.has(c.className ?? "")).map((c) => c.name);
      assert.deepEqual(laidOut, ["CartIcon", "Label"], JSON.stringify(theme));
    }
  });

  it("scores grade A with every palette and with a generated palette on every template", () => {
    const themes: GuiBlueprint["theme"][] = [
      ...Object.keys(GUI_PALETTES).map((palette) => ({ base: "cartoon", palette })),
      { base: "simulator", palette_from: ["#2EC27E", "#FFB000"] },
      { base: "cozy", palette_from: ["#C2410C"], mode: "light" as const },
    ];
    for (const theme of themes) {
      for (const template of GUI_TEMPLATES) {
        const res = compileGui({ template, theme });
        assert.equal(res.qa.grade, "A", `${JSON.stringify(theme)}/${template}: ${JSON.stringify(res.qa.issues)}`);
      }
    }
  });

  it("lets studio_pull read UIShadow back", () => {
    const entry = CURATED_PROPS.find((e) => e.class === "UIShadow");
    assert.deepEqual(entry?.props.slice().sort(), ["BlurRadius", "Color", "Enabled", "Inset", "Offset", "ShowBehindParent", "Spread", "Transparency", "ZIndex"]);
  });
});

describe("gui_build presets and errors", () => {
  function toolCaller(dir: string): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
    const ctx: ToolContext = { baseDir: dir, env: {}, session: () => new StudioSession(new PlanOnlyTransport("test")) };
    const server = new McpServer({ name: "t", version: "0" });
    registerTools(server, ctx);
    const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>, extra: unknown) => Promise<ToolResult> }> })._registeredTools;
    return (name, args) => tools[name]!.handler(args, {});
  }

  it("lists styles and palettes, and reports an unknown palette instead of guessing", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      const presets = parseResult(await call("gui_build", { mode: "presets" }));
      assert.match(presets.summary, /10 styles/);
      assert.match(presets.summary, /\d+ palettes/);
      assert.deepEqual(presets.data.styles, [...GUI_STYLES]);
      assert.deepEqual(Object.keys(presets.data.palettes as object), Object.keys(GUI_PALETTES));
      const bad = await call("gui_build", { template: "hud", theme: { base: "simulator", palette: "ocean" } });
      assert.equal(bad.isError, true);
      assert.match(parseResult(bad).summary, /Unknown palette "ocean"/);
    } finally {
      cleanup(dir);
    }
  });
});
