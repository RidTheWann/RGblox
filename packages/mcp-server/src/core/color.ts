// Colour maths for GUI palettes (ADR-013): sRGB hex to OKLCH and back, gamut mapping and WCAG contrast.
// OKLab after Björn Ottosson's published matrices; lightness L is 0-1, chroma C is unbounded (sRGB stays under ~0.33),
// hue h is in degrees.

export type Rgb01 = [number, number, number];
export type Oklch = [l: number, c: number, h: number];

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** `#RRGGBB` in upper case from `#RGB`, `#RRGGBB` or either without `#`; throws on anything else. */
export function normalizeHex(input: string): string {
  const m = HEX.exec(String(input).trim());
  if (!m) throw new Error(`"${input}" is not a hex colour (use #RRGGBB)`);
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join("") : m[1]!;
  return `#${h.toUpperCase()}`;
}

export function hexToRgb(hex: string): Rgb01 {
  const h = normalizeHex(hex).slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb01;
}

export function rgbToHex(rgb: Rgb01): string {
  return `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const fromLinear = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

function rgbToOklab(rgb: Rgb01): [number, number, number] {
  const [r, g, b] = rgb.map(toLinear) as Rgb01;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Non-linear sRGB, unclamped: channels outside 0-1 mean the colour is out of gamut. */
function oklabToRgb(lab: [number, number, number]): Rgb01 {
  const [L, a, b] = lab;
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  const lin: Rgb01 = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((c) => (c < 0 ? -fromLinear(-c) : fromLinear(c))) as Rgb01;
}

export function hexToOklch(hex: string): Oklch {
  const [L, a, b] = rgbToOklab(hexToRgb(hex));
  const c = Math.hypot(a, b);
  const h = c < 1e-4 ? 0 : (Math.atan2(b, a) * 180) / Math.PI;
  return [L, c, (h + 360) % 360];
}

function oklchToRgb([l, c, h]: Oklch): Rgb01 {
  const rad = (h * Math.PI) / 180;
  return oklabToRgb([l, c * Math.cos(rad), c * Math.sin(rad)]);
}

const inGamut = (rgb: Rgb01): boolean => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** OKLCH to `#RRGGBB`; a colour outside sRGB keeps its lightness and hue and loses chroma until it fits. */
export function oklchToHex(color: Oklch): string {
  const l = Math.min(1, Math.max(0, color[0]));
  const h = ((color[2] % 360) + 360) % 360;
  let c = Math.max(0, color[1]);
  if (!inGamut(oklchToRgb([l, c, h]))) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToRgb([l, mid, h]))) lo = mid;
      else hi = mid;
    }
    c = lo;
  }
  return rgbToHex(oklchToRgb([l, c, h]));
}

/** WCAG 2 relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Rgb01;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio, 1-21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Smallest angle between two hues, 0-180 degrees. */
export function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}
