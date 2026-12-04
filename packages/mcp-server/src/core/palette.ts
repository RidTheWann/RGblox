import { hexToOklch, normalizeHex, oklchToHex, type Oklch } from "./color.ts";

// Palette generator (ADR-013): a full GUI colour set from one to three of the game's own colours, built in OKLCH so
// lightness steps read evenly. The first colour is the accent and stays exact; a second is the secondary accent; a
// third is the background (used as given when it is dark enough, or light enough in light mode) or else tints the
// neutrals. Semantic colours (success, warning, danger) keep their meaning whatever the accent is.

export type PaletteMode = "dark" | "light";

export interface GuiPaletteColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  accent: string;
  accent2: string;
  success: string;
  warning: string;
  danger: string;
  text: string;
  textMuted: string;
  stroke: string;
  /** Dark line and shadow colour for outlined styles (chunky, pixel) and drop shadows. */
  outline: string;
  /** UIGradient multipliers for panel shading: white at the top, a tinted grey at the bottom. */
  gradientLight: string;
  gradientDark: string;
}

/** Curated palettes, each from its seed colours (accent, secondary, background). */
export const GUI_PALETTES: Record<string, { colors: string[]; mode: PaletteMode }> = {
  lagoon: { colors: ["#FF8A5B", "#2EC4B6", "#0D2A33"], mode: "dark" },
  ember: { colors: ["#FF6A2B", "#FFC247", "#1C1412"], mode: "dark" },
  meadow: { colors: ["#7BC950", "#FFD23F", "#14241A"], mode: "dark" },
  royal: { colors: ["#E8B83A", "#D9465A", "#1E1A16"], mode: "dark" },
  volcano: { colors: ["#FF3D2E", "#FFB800", "#1A1010"], mode: "dark" },
  arcade: { colors: ["#FF2E88", "#1EE3CF", "#0B0F14"], mode: "dark" },
  jungle: { colors: ["#3FBF5A", "#F2A93B", "#0F1F17"], mode: "dark" },
  midnight: { colors: ["#FFC93C", "#4FB3FF", "#0F1626"], mode: "dark" },
  frost: { colors: ["#2F9BD8", "#3FBFAE", "#EEF5FA"], mode: "light" },
  candy: { colors: ["#FF5D8F", "#2FBFAF", "#FFF4F7"], mode: "light" },
  desert: { colors: ["#E0763C", "#2C8C7A", "#F6EBDD"], mode: "light" },
  sakura: { colors: ["#E8578A", "#4E9F6E", "#FFF7F5"], mode: "light" },
};

const ok = (l: number, c: number, h: number): string => oklchToHex([l, c, h]);
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** A secondary hue for the accent: split-complementary, moved off indigo and violet (hue 255-315) to magenta. */
function secondaryHue(h: number): number {
  const s = (h + 150) % 360;
  return s >= 255 && s <= 315 ? 330 : s;
}

export function paletteFrom(colors: readonly string[], mode?: PaletteMode): GuiPaletteColors {
  if (!Array.isArray(colors) || colors.length < 1 || colors.length > 3) throw new Error("palette_from takes 1 to 3 colours (accent, secondary, background)");
  if (mode !== undefined && mode !== "dark" && mode !== "light") throw new Error(`mode must be dark or light, not "${String(mode)}"`);
  const [c1, c2, c3] = colors.map((c) => normalizeHex(c));
  const accent = c1!;
  const p: Oklch = hexToOklch(accent);
  const base = c3 ? hexToOklch(c3) : undefined;
  const m: PaletteMode = mode ?? (base && base[0] > 0.6 ? "light" : "dark");

  // Neutrals take the background's hue (or the accent's), with little chroma unless a colourful background was given.
  const nh = base && base[1] > 0.005 ? base[2] : p[2];
  const nc = base ? Math.min(base[1], 0.14) : Math.min(0.03, p[1] * 0.2);

  let bg: string;
  let surface: string;
  let surfaceAlt: string;
  let stroke: string;
  let outline: string;
  let text: string;
  let textMuted: string;
  let gradientDark: string;
  if (m === "dark") {
    bg = c3 && base![0] <= 0.3 ? c3 : ok(0.18, nc, nh);
    const L = hexToOklch(bg)[0];
    surface = ok(L + 0.05, nc * 1.05, nh);
    surfaceAlt = ok(L + 0.1, nc * 1.1, nh);
    stroke = ok(L + 0.2, Math.min(nc * 1.2, 0.12), nh);
    outline = ok(Math.max(0.08, L - 0.08), nc * 0.8, nh);
    text = ok(0.975, Math.min(nc, 0.012), nh);
    textMuted = ok(0.8, Math.min(nc * 0.8, 0.03), nh);
    gradientDark = ok(0.8, Math.min(nc, 0.02), nh);
  } else {
    bg = c3 && base![0] >= 0.9 ? c3 : ok(0.955, nc * 0.6, nh);
    const L = hexToOklch(bg)[0];
    surface = ok(Math.min(0.995, L + 0.03), nc * 0.4, nh);
    surfaceAlt = ok(Math.min(1, L + 0.045), nc * 0.25, nh);
    stroke = ok(L - 0.13, Math.min(nc, 0.06), nh);
    outline = ok(0.24, Math.min(nc * 0.8, 0.05), nh);
    text = ok(0.24, Math.min(nc, 0.03), nh);
    textMuted = ok(0.47, Math.min(nc, 0.03), nh);
    gradientDark = ok(0.92, Math.min(nc, 0.015), nh);
  }

  let accent2: string;
  if (c2) accent2 = c2;
  else {
    const grey = p[1] < 0.03;
    const h2 = grey ? 75 : secondaryHue(p[2]);
    const l2 = m === "dark" ? clamp(p[0], 0.68, 0.82) : clamp(p[0], 0.52, 0.66);
    accent2 = ok(l2, grey ? 0.14 : clamp(p[1], 0.09, 0.16), h2);
  }

  const dark = m === "dark";
  return {
    bg,
    surface,
    surfaceAlt,
    accent,
    accent2,
    success: ok(dark ? 0.74 : 0.58, 0.17, 148),
    warning: ok(dark ? 0.8 : 0.7, 0.16, 75),
    danger: ok(dark ? 0.66 : 0.56, 0.2, 25),
    text,
    textMuted,
    stroke,
    outline,
    gradientLight: "#FFFFFF",
    gradientDark,
  };
}
