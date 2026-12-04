// RGblox's own icon set (ADR-013). Every icon is drawn for RGblox on a 24-unit grid (y down), live area 2..22,
// keylines: circle diameter 20, square 18, portrait 16x20, landscape 20x16. Nothing here is traced from or copied
// out of an icon library.
//
// One definition feeds two renderers:
// - `icon-native.ts` turns `layers` into Frames (circles and capsules through UICorner, rotation for bars and
//   diamonds, a UIGradient transparency step for `half`), so the icon needs no upload;
// - `icon-atlas.ts` rasterizes `raster ?? layers` into a PNG sprite sheet and writes SVGs.
// `knock` layers cut holes: the atlas erases them, the native renderer paints them in the surface colour the icon sits
// on (a native icon therefore needs a known, solid surface behind it).

export type IconRole = "base" | "accent" | "shade" | "light" | "knock";
export type IconKind = "system" | "content";
export type Pt2 = readonly [number, number];

export type IconShape =
  | { k: "circle"; c: Pt2; r: number }
  | { k: "rect"; x: number; y: number; w: number; h: number; r: number }
  /** Capsule from a to b with round caps, width w. */
  | { k: "bar"; a: Pt2; b: Pt2; w: number }
  /** Square turned 45 degrees around c; d = centre-to-corner distance; r = corner radius. */
  | { k: "diamond"; c: Pt2; d: number; r: number }
  /** Polygon (raster only). */
  | { k: "poly"; pts: readonly Pt2[] };

export interface IconLayer {
  role: IconRole;
  shape: IconShape;
  /** Keep only the half-plane through the shape's centre that faces this direction (degrees, 0 = +x, 90 = +y). */
  half?: number;
  /** Atlas only: grow the shape by this many grid units to round its corners (stars, bolts, flames). */
  round?: number;
  /**
   * Shading only: changes colour, not form, so silhouettes merge it instead of setting it off, and the 3D finish
   * leaves it out (its own light does that shading).
   */
  tone?: boolean;
}

export interface IconColors {
  base: string;
  accent: string;
  shade: string;
  light: string;
}

export interface IconDef {
  name: string;
  kind: IconKind;
  tags: readonly string[];
  /** Native-capable layers, painted in order. */
  layers: readonly IconLayer[];
  /** Finer layers for the atlas (polygons allowed); defaults to `layers`. */
  raster?: readonly IconLayer[];
  /** Default colours (content icons); system icons take one colour from the theme. */
  colors?: IconColors;
  /** Drawn in isometric view with its own top and sides: the 3D finish lights it but adds no walls. */
  iso?: boolean;
}

export const ICON_GRID = 24;
export const ICON_LIVE: readonly [number, number] = [2, 22];
/** Most GuiObjects a native icon may use (parts, not counting its container and aspect constraint). */
export const NATIVE_PART_BUDGET = 8;
/** Glyph stroke width of the system icons. */
const W = 2.5;

// ---- tiny constructors (keep the definitions readable) ----
const circle = (x: number, y: number, r: number, role: IconRole = "base", half?: number): IconLayer => ({ role, shape: { k: "circle", c: [x, y], r }, ...(half === undefined ? {} : { half }) });
const rect = (x: number, y: number, w: number, h: number, r = 0, role: IconRole = "base", half?: number): IconLayer => ({ role, shape: { k: "rect", x, y, w, h, r }, ...(half === undefined ? {} : { half }) });
const bar = (x1: number, y1: number, x2: number, y2: number, w = W, role: IconRole = "base"): IconLayer => ({ role, shape: { k: "bar", a: [x1, y1], b: [x2, y2], w } });
const diamond = (x: number, y: number, d: number, r = 0, role: IconRole = "base", half?: number): IconLayer => ({ role, shape: { k: "diamond", c: [x, y], d, r }, ...(half === undefined ? {} : { half }) });
const poly = (pts: Array<[number, number]>, role: IconRole = "base", round?: number): IconLayer => ({ role, shape: { k: "poly", pts }, ...(round ? { round } : {}) });
/** A shading layer: same shape rules, but silhouettes merge it. */
const tone = (l: IconLayer): IconLayer => ({ ...l, tone: true });

/** Polygon for a regular star (outer radius ro, inner ri), first point straight up. */
function starPts(cx: number, cy: number, ro: number, ri: number, n = 5): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 === 0 ? ro : ri;
    pts.push([round3(cx + r * Math.cos(a)), round3(cy + r * Math.sin(a))]);
  }
  return pts;
}

/** Polygon for an ellipse-like egg: wider at the bottom. */
function eggPts(cx: number, cy: number, rx: number, ryTop: number, ryBottom: number, n = 48): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = Math.sin(a);
    const ry = s < 0 ? ryTop : ryBottom;
    const squeeze = s < 0 ? 1 - 0.18 * -s : 1;
    pts.push([round3(cx + rx * squeeze * Math.cos(a)), round3(cy + ry * s)]);
  }
  return pts;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Point O + s*U + t*V on a parallelogram face (isometric boxes). */
function onFace(o: Pt2, u: Pt2, v: Pt2, sv: number, tv: number): [number, number] {
  return [round3(o[0] + sv * u[0] + tv * v[0]), round3(o[1] + sv * u[1] + tv * v[1])];
}

/** The face region s0..s1 x t0..t1 as a polygon. */
function faceQuad(o: Pt2, u: Pt2, v: Pt2, s0: number, s1: number, t0: number, t1: number): Array<[number, number]> {
  return [onFace(o, u, v, s0, t0), onFace(o, u, v, s1, t0), onFace(o, u, v, s1, t1), onFace(o, u, v, s0, t1)];
}

/** A round dot of radius r (face units) centred at (s, t) on a face: an ellipse once projected. */
function faceDot(o: Pt2, u: Pt2, v: Pt2, sv: number, tv: number, r: number, n = 20): Array<[number, number]> {
  return Array.from({ length: n }, (_x, i) => {
    const a = (i / n) * Math.PI * 2;
    return onFace(o, u, v, sv + r * Math.cos(a), tv + r * Math.sin(a));
  });
}

/** Pie slice of a circle from angle a0 to a1 (degrees, 0 = +x, increasing clockwise on screen). */
function wedgePts(cx: number, cy: number, r: number, a0: number, a1: number, n = 10): Array<[number, number]> {
  const pts: Array<[number, number]> = [[cx, cy]];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    pts.push([round3(cx + r * Math.cos(a)), round3(cy + r * Math.sin(a))]);
  }
  return pts;
}

/** Isometric box corners: top T, left L, right R, centre C, bottom B, left-bottom LB, right-bottom RB. */
function isoBox(top: number, mid: number, bottom: number, halfW: number): Record<"T" | "L" | "R" | "C" | "B" | "LB" | "RB", [number, number]> {
  const rise = (mid - top) / 2;
  return {
    T: [12, top],
    L: [12 - halfW, top + rise],
    R: [12 + halfW, top + rise],
    C: [12, mid],
    B: [12, bottom],
    LB: [12 - halfW, bottom - rise],
    RB: [12 + halfW, bottom - rise],
  };
}

const sub = (a: Pt2, b: Pt2): [number, number] => [a[0] - b[0], a[1] - b[1]];
const DICE = isoBox(2.8, 11.8, 21.2, 7.8);
const CRATE = isoBox(3.6, 12.6, 21, 8.2);

// ---- system icons: one colour (theme text), knocks cut details ----
const SYSTEM: Array<Omit<IconDef, "kind">> = [
  { name: "close", tags: ["x", "dismiss", "exit"], layers: [bar(6.5, 6.5, 17.5, 17.5), bar(17.5, 6.5, 6.5, 17.5)] },
  { name: "check", tags: ["ok", "done", "confirm"], layers: [bar(5, 12.5, 9.8, 17.3), bar(9.8, 17.3, 19, 7.2)] },
  { name: "plus", tags: ["add", "more", "buy"], layers: [bar(12, 5, 12, 19), bar(5, 12, 19, 12)] },
  { name: "minus", tags: ["remove", "less"], layers: [bar(5, 12, 19, 12)] },
  { name: "chevron-left", tags: ["back", "previous"], layers: [bar(14.5, 5.5, 8.5, 12), bar(8.5, 12, 14.5, 18.5)] },
  { name: "chevron-right", tags: ["next", "forward"], layers: [bar(9.5, 5.5, 15.5, 12), bar(15.5, 12, 9.5, 18.5)] },
  { name: "chevron-up", tags: ["up", "expand"], layers: [bar(5.5, 14.5, 12, 8.5), bar(12, 8.5, 18.5, 14.5)] },
  { name: "chevron-down", tags: ["down", "collapse"], layers: [bar(5.5, 9.5, 12, 15.5), bar(12, 15.5, 18.5, 9.5)] },
  { name: "arrow-left", tags: ["back", "return"], layers: [bar(19, 12, 5.5, 12), bar(11, 6.5, 5.5, 12), bar(5.5, 12, 11, 17.5)] },
  { name: "arrow-right", tags: ["go", "continue"], layers: [bar(5, 12, 18.5, 12), bar(13, 6.5, 18.5, 12), bar(18.5, 12, 13, 17.5)] },
  { name: "menu", tags: ["hamburger", "list"], layers: [bar(4.5, 6.5, 19.5, 6.5), bar(4.5, 12, 19.5, 12), bar(4.5, 17.5, 19.5, 17.5)] },
  {
    name: "settings",
    tags: ["gear", "options", "cog"],
    layers: [
      bar(12, 4.4, 12, 19.6, 4.2),
      bar(4.4, 12, 19.6, 12, 4.2),
      bar(6.6, 6.6, 17.4, 17.4, 4.2),
      bar(17.4, 6.6, 6.6, 17.4, 4.2),
      circle(12, 12, 6.8),
      circle(12, 12, 2.9, "knock"),
    ],
  },
  { name: "info", tags: ["help", "about"], layers: [circle(12, 12, 9.5), circle(12, 7.6, 1.6, "knock"), bar(12, 11, 12, 16.6, 2.6, "knock")] },
  { name: "alert", tags: ["warning", "attention"], layers: [diamond(12, 12, 10, 2.2), bar(12, 7.6, 12, 12.8, 2.6, "knock"), circle(12, 16.4, 1.6, "knock")] },
  {
    name: "lock",
    tags: ["locked", "secure"],
    layers: [
      circle(12, 9, 6, "base", -90),
      circle(12, 9, 3.5, "knock", -90),
      rect(6, 8.5, 2.5, 2.5),
      rect(15.5, 8.5, 2.5, 2.5),
      rect(4.5, 10.5, 15, 11, 2.5),
      circle(12, 14.8, 1.7, "knock"),
      bar(12, 15.4, 12, 18, 1.6, "knock"),
    ],
  },
  { name: "search", tags: ["find", "magnifier"], layers: [circle(10.5, 10.5, 7), circle(10.5, 10.5, 4.4, "knock"), bar(15.6, 15.6, 19.8, 19.8, 3)] },
  { name: "home", tags: ["lobby", "main"], layers: [rect(6, 10.5, 12, 10.5, 1.5), bar(3.8, 11.2, 12, 3.8, 2.8), bar(12, 3.8, 20.2, 11.2, 2.8), rect(10.3, 15, 3.4, 6, 1, "knock")] },
  { name: "user", tags: ["profile", "player", "account"], layers: [circle(12, 8, 4.4), circle(12, 22, 8.5, "base", -90)] },
  {
    name: "sound",
    tags: ["audio", "volume", "music"],
    layers: [
      rect(2.5, 9, 4.5, 6, 1),
      diamond(11, 12, 6.5, 0.8, "base", 180),
      circle(11, 12, 9.6, "base", 0),
      circle(11, 12, 7.5, "knock", 0),
      circle(11, 12, 5.6, "base", 0),
      circle(11, 12, 3.5, "knock", 0),
    ],
  },
  { name: "mute", tags: ["silent", "audio off"], layers: [rect(2.5, 9, 4.5, 6, 1), diamond(11, 12, 6.5, 0.8, "base", 180), bar(14.5, 9.2, 19.8, 14.8, 2.4), bar(19.8, 9.2, 14.5, 14.8, 2.4)] },
  {
    name: "play",
    tags: ["start", "resume"],
    layers: [diamond(8.5, 12, 8.6, 1.2, "base", 0)],
    raster: [poly([[7, 4.5], [19.5, 12], [7, 19.5]])],
  },
  { name: "pause", tags: ["stop", "hold"], layers: [rect(6, 5, 4.5, 14, 1.2), rect(13.5, 5, 4.5, 14, 1.2)] },
  {
    name: "refresh",
    tags: ["reload", "retry", "restock", "again"],
    layers: [circle(12, 12.5, 7.6), circle(12, 12.5, 4.9, "knock"), rect(12, 2.5, 10, 10, 0, "knock"), diamond(12.4, 6.25, 4.2, 0.6, "base", 0)],
  },
  {
    name: "swap",
    tags: ["trade", "exchange", "switch"],
    layers: [bar(5, 8.5, 16.5, 8.5), diamond(16, 8.5, 4.2, 0.6, "base", 0), bar(7.5, 15.5, 19, 15.5), diamond(8, 15.5, 4.2, 0.6, "base", 180)],
  },
  {
    name: "question",
    tags: ["help", "hint", "unknown", "faq"],
    layers: [circle(12, 8.6, 5.4, "base", -90), circle(12, 8.6, 2.9, "knock", -90), circle(7.85, 8.6, 1.25), bar(16.15, 8.6, 12, 12.8), bar(12, 12.8, 12, 14.4), circle(12, 18.6, 1.7)],
  },
  {
    name: "trash",
    tags: ["delete", "remove", "discard", "bin"],
    layers: [rect(9.5, 3, 5, 3, 1), bar(4.5, 6.2, 19.5, 6.2, 2.4), rect(6.3, 8.2, 11.4, 13, 1.8), bar(10, 11.2, 10, 18.2, 1.4, "knock"), bar(14, 11.2, 14, 18.2, 1.4, "knock")],
  },
  {
    name: "music",
    tags: ["song", "sound", "radio", "boombox"],
    layers: [bar(9.4, 17, 9.4, 6.2, 2.2), bar(18.9, 15, 18.9, 4.2, 2.2), bar(9.4, 6.2, 18.9, 4.2, 3.2), circle(7, 17.5, 2.9), circle(16.5, 15.5, 2.9)],
  },
];

// ---- content icons: four roles, default colours chosen for RGblox (warm, readable on dark and light) ----
const CONTENT: Array<Omit<IconDef, "kind">> = [
  {
    name: "coin",
    tags: ["gold", "cash", "currency", "money"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#9A5E12" },
    layers: [circle(12, 13, 9, "shade"), circle(12, 11.5, 9), circle(12, 11.5, 6.4, "shade"), circle(12, 11.5, 5.1), bar(12, 8.8, 12, 14.2, 2.2, "light"), circle(8.2, 7.4, 1.3, "light")],
  },
  {
    name: "gem",
    tags: ["diamond", "crystal", "premium", "currency"],
    colors: { base: "#38C6D6", shade: "#1C8AA3", light: "#BDF4F8", accent: "#0F5E73" },
    layers: [diamond(12, 12, 9.6, 1.6), diamond(12, 12, 9.6, 1.6, "shade", 0), diamond(9.6, 9.4, 2.3, 0.5, "light")],
    raster: [
      poly([[7.5, 4.5], [16.5, 4.5], [21, 9.5], [12, 20.5], [3, 9.5]]),
      poly([[12, 9.5], [21, 9.5], [12, 20.5]], "shade"),
      poly([[7.5, 4.5], [12, 4.5], [9.8, 9.5], [3, 9.5]], "light"),
      poly([[16.5, 4.5], [21, 9.5], [14.2, 9.5]], "shade"),
    ],
  },
  {
    name: "heart",
    tags: ["health", "life", "love", "like"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#7E1A2B" },
    layers: [circle(8.1, 9.4, 4.9), circle(15.9, 9.4, 4.9), diamond(12, 12.6, 8.1, 1.4), tone(circle(15.9, 9.4, 4.9, "shade", 0)), tone(diamond(12, 12.6, 8.1, 1.4, "shade", 0)), circle(7.6, 8.4, 1.5, "light")],
  },
  {
    name: "sword",
    tags: ["attack", "damage", "weapon", "combat"],
    colors: { base: "#DCE3EA", shade: "#8E9DAB", light: "#FFFFFF", accent: "#C7862F" },
    layers: [bar(8.5, 15.5, 19, 5, 3.4), bar(8.5, 15.5, 19, 5, 1.2, "shade"), bar(5.3, 12.7, 11.3, 18.7, 2.6, "accent"), bar(4.2, 19.8, 7.2, 16.8, 2.4, "shade"), circle(3.9, 20.1, 1.7, "accent")],
    raster: [
      poly([[7.2, 14.4], [17, 4.6], [20.2, 3.8], [19.4, 7], [9.6, 16.8]]),
      tone(poly([[8.4, 15.6], [18.8, 5.2], [19.4, 7], [9.6, 16.8]], "shade")),
      bar(5.3, 12.7, 11.3, 18.7, 2.6, "accent"),
      bar(4.2, 19.8, 7.2, 16.8, 2.4, "shade"),
      circle(3.9, 20.1, 1.7, "accent"),
    ],
  },
  {
    name: "shield",
    tags: ["defense", "armor", "protect"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#A9C6FF", accent: "#E8C25A" },
    layers: [rect(4.5, 3.5, 15, 10.5, 2.4), diamond(12, 13.5, 7.5, 1.6), rect(12, 3.5, 7.5, 10.5, 2.4, "shade"), rect(12, 3.5, 3, 10.5, 0, "shade"), diamond(12, 13.5, 7.5, 1.6, "shade", 0), bar(12, 6, 12, 17.5, 2.2, "accent")],
    raster: [
      poly([[4.5, 4.2], [19.5, 4.2], [19.5, 12], [12, 21.5], [4.5, 12]]),
      tone(poly([[12, 4.2], [19.5, 4.2], [19.5, 12], [12, 21.5]], "shade")),
      bar(12, 6.5, 12, 17.5, 2.2, "accent"),
    ],
  },
  {
    name: "potion",
    tags: ["heal", "elixir", "buff", "magic"],
    colors: { base: "#8E5BD9", shade: "#5E3A9E", light: "#D6BDFF", accent: "#B98348" },
    layers: [rect(9.5, 4.5, 5, 6, 1, "shade"), circle(12, 15, 6.8), tone(circle(12, 15, 6.8, "shade", 90)), rect(8.8, 2.5, 6.4, 2.8, 1.2, "accent"), circle(9.4, 13.2, 1.5, "light")],
  },
  {
    name: "chest",
    tags: ["loot", "treasure", "reward", "crate"],
    colors: { base: "#B5753A", shade: "#7E4D22", light: "#E3A866", accent: "#F2C14E" },
    layers: [rect(3, 10, 18, 10, 2, "shade"), rect(3, 5, 18, 6.2, 2.6), rect(3, 10, 18, 1.8, 0.9, "light"), rect(10.4, 8.6, 3.2, 5, 1, "accent")],
  },
  {
    name: "key",
    tags: ["unlock", "access", "open"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#9A5E12" },
    layers: [bar(11, 12, 20, 12, 2.8), bar(16.6, 12, 16.6, 16, 2.4), bar(19.6, 12, 19.6, 15, 2.4), circle(7.5, 12, 5.2), circle(7.5, 12, 2.2, "knock")],
  },
  {
    name: "crown",
    tags: ["vip", "rank", "king", "premium"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#D9475A" },
    layers: [diamond(6.2, 13, 4.6, 0.6), diamond(12, 11.2, 5.6, 0.6), diamond(17.8, 13, 4.6, 0.6), rect(4, 13.8, 16, 6.2, 1.2), circle(6.2, 7.6, 1.5, "light"), circle(12, 4.8, 1.6, "light"), circle(17.8, 7.6, 1.5, "light"), circle(12, 17.2, 1.4, "accent")],
  },
  {
    name: "trophy",
    tags: ["win", "victory", "leaderboard", "achievement"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#9A5E12" },
    layers: [circle(5.6, 8, 2.9), circle(5.6, 8, 1.3, "knock"), circle(18.4, 8, 2.9), circle(18.4, 8, 1.3, "knock"), rect(6, 3.5, 12, 6, 0.8), circle(12, 9.4, 6, "base", 90), rect(10.8, 14.5, 2.4, 4, 0, "shade"), rect(7.5, 18.3, 9, 3, 1, "shade")],
  },
  {
    name: "clock",
    tags: ["time", "timer", "cooldown", "daily"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#F4F7FB", accent: "#223047" },
    layers: [circle(12, 12, 9.5), circle(12, 12, 7.4, "light"), bar(12, 12, 12, 7, 2, "accent"), bar(12, 12, 15.4, 14, 2, "accent"), circle(12, 12, 1.4, "accent")],
  },
  {
    name: "gift",
    tags: ["present", "reward", "daily", "bonus"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#F2C14E" },
    layers: [rect(4.2, 11, 15.6, 10, 1.5), rect(3, 7.8, 18, 4, 1.2, "shade"), rect(10.8, 7.8, 2.4, 13.2, 0, "accent"), circle(9.6, 5.8, 2.4, "accent"), circle(14.4, 5.8, 2.4, "accent")],
  },
  {
    name: "bag",
    tags: ["inventory", "pouch", "backpack", "money"],
    colors: { base: "#5FAF5A", shade: "#3D7E3A", light: "#A7DDA2", accent: "#E8C25A" },
    layers: [circle(12, 14.6, 7.2), tone(circle(12, 14.6, 7.2, "shade", 0)), rect(9.2, 6.4, 5.6, 4, 1.2, "shade"), diamond(12, 4.6, 2.8, 0.4), bar(8.4, 9.8, 15.6, 9.8, 1.8, "accent"), circle(9.4, 13.4, 1.4, "light")],
  },
  {
    name: "cart",
    tags: ["shop", "store", "buy"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#A9C6FF", accent: "#C9D3DE" },
    layers: [bar(2.8, 5, 5.6, 5, 2, "accent"), bar(5.6, 5, 7.2, 15, 2, "accent"), rect(6.6, 7, 14, 7.4, 2), bar(7.6, 16.4, 18.6, 16.4, 2, "accent"), circle(8.6, 19.6, 1.9, "accent"), circle(17.4, 19.6, 1.9, "accent")],
  },
  {
    name: "flag",
    tags: ["checkpoint", "goal", "quest", "report"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#8E9DAB" },
    layers: [rect(7, 4, 13, 9, 1), diamond(20, 8.5, 3, 0, "knock"), bar(6, 3.6, 6, 21, 2.2, "accent")],
  },
  {
    name: "paw",
    tags: ["pet", "companion", "animal"],
    colors: { base: "#B5753A", shade: "#7E4D22", light: "#E3A866", accent: "#5C3818" },
    layers: [circle(10.3, 16, 4.2), circle(13.7, 16, 4.2), circle(5.6, 10.6, 2.3), circle(9.4, 6.6, 2.4), circle(14.6, 6.6, 2.4), circle(18.4, 10.6, 2.3)],
  },
  {
    name: "star",
    tags: ["rating", "favourite", "xp", "rare"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#9A5E12" },
    layers: [diamond(12, 12.2, 9.4, 1), rect(5.6, 5.8, 12.8, 12.8, 1), diamond(12, 12.2, 3.2, 0.6, "light")],
    raster: [poly(starPts(12, 12.8, 8.6, 3.9), "base", 1.3), tone(poly(starPts(12, 12.8, 8.6, 3.9).filter((_p, i) => i <= 5).concat([[12, 12.8]]), "shade", 1.3)), circle(9.6, 9.8, 1.1, "light")],
  },
  {
    name: "bolt",
    tags: ["energy", "power", "speed", "boost"],
    colors: { base: "#F2C14E", shade: "#C9921F", light: "#FFF0B8", accent: "#7A5410" },
    layers: [bar(14.5, 3.5, 8.5, 12.5, 3.4), bar(8.5, 12.5, 15.5, 11.5, 3.4), bar(15.5, 11.5, 9.5, 20.5, 3.4)],
    raster: [poly([[14.4, 3.2], [6.2, 13.2], [11.6, 13.2], [9.6, 20.8], [17.8, 10.4], [12.6, 10.4]], "base", 0.8)],
  },
  {
    name: "flame",
    tags: ["fire", "streak", "hot", "burn"],
    colors: { base: "#F06A2B", shade: "#C2401A", light: "#FFC857", accent: "#8E2A10" },
    layers: [circle(12, 15, 6.6), diamond(12, 11.4, 6.8, 1.2), circle(12, 16.6, 3.2, "light")],
    raster: [
      poly([[12, 2.5], [15.2, 7.2], [18.2, 11], [18.6, 15.6], [16.4, 19.6], [12, 21.5], [7.6, 19.6], [5.4, 15.6], [6.2, 11.4], [8.4, 9.2], [9, 12.2], [10.6, 8]]),
      poly([[12, 11], [14.6, 14.4], [15, 17.4], [12, 19.8], [9, 17.4], [9.6, 14.6]], "light"),
    ],
  },
  {
    name: "egg",
    tags: ["hatch", "pet", "gacha", "mystery"],
    colors: { base: "#F4EBDA", shade: "#CDBE9F", light: "#FFFFFF", accent: "#5FAF5A" },
    layers: [circle(12, 14.6, 7.2), circle(12, 10.4, 5.8), circle(9, 15.2, 1.6, "accent"), circle(14.8, 11, 1.3, "accent"), circle(14.4, 17.6, 1.1, "accent")],
    raster: [
      poly(eggPts(12, 13.2, 7.6, 10.4, 8.3)),
      circle(9, 15.2, 1.6, "accent"),
      circle(14.8, 11, 1.3, "accent"),
      circle(14.4, 17.6, 1.1, "accent"),
    ],
  },
  {
    name: "skull",
    tags: ["death", "danger", "boss", "kill"],
    colors: { base: "#ECEDE8", shade: "#BFC3C7", light: "#FFFFFF", accent: "#3A3F4B" },
    layers: [circle(12, 10.4, 8.2), rect(7.5, 13.5, 9, 7, 2.4), circle(8.8, 11.4, 2.3, "accent"), circle(15.2, 11.4, 2.3, "accent"), diamond(12, 15.1, 1.3, 0.3, "accent"), bar(10.3, 18.3, 10.3, 19.9, 1, "accent"), bar(13.7, 18.3, 13.7, 19.9, 1, "accent")],
  },
  {
    name: "dice",
    iso: true,
    tags: ["random", "luck", "roll", "chance"],
    colors: { base: "#E9ECEF", shade: "#C3C9D2", light: "#FFFFFF", accent: "#3A3F4B" },
    layers: [rect(4, 4, 16, 16, 3.6), circle(8, 8, 1.6, "accent"), circle(16, 8, 1.6, "accent"), circle(12, 12, 1.6, "accent"), circle(8, 16, 1.6, "accent"), circle(16, 16, 1.6, "accent")],
    raster: [
      poly([DICE.T, DICE.R, DICE.C, DICE.L], "light", 0.8),
      poly([DICE.L, DICE.C, DICE.B, DICE.LB], "base", 0.8),
      poly([DICE.C, DICE.R, DICE.RB, DICE.B], "shade", 0.8),
      poly(faceDot(DICE.L, sub(DICE.T, DICE.L), sub(DICE.C, DICE.L), 0.5, 0.5, 0.17), "accent"),
      poly(faceDot(DICE.L, sub(DICE.C, DICE.L), sub(DICE.LB, DICE.L), 0.3, 0.3, 0.12), "accent"),
      poly(faceDot(DICE.L, sub(DICE.C, DICE.L), sub(DICE.LB, DICE.L), 0.7, 0.7, 0.12), "accent"),
      poly(faceDot(DICE.C, sub(DICE.R, DICE.C), sub(DICE.B, DICE.C), 0.25, 0.25, 0.11), "accent"),
      poly(faceDot(DICE.C, sub(DICE.R, DICE.C), sub(DICE.B, DICE.C), 0.5, 0.5, 0.11), "accent"),
      poly(faceDot(DICE.C, sub(DICE.R, DICE.C), sub(DICE.B, DICE.C), 0.75, 0.75, 0.11), "accent"),
    ],
  },
  {
    name: "crate",
    iso: true,
    tags: ["box", "package", "delivery", "supply"],
    colors: { base: "#C98B4E", shade: "#A86C38", light: "#E2B07A", accent: "#F2D7A6" },
    layers: [rect(3.5, 6, 17, 14, 1.8), rect(3.5, 6, 17, 4.2, 1.8, "light"), rect(10.8, 6, 2.4, 8, 0, "accent")],
    raster: [
      poly([CRATE.T, CRATE.R, CRATE.C, CRATE.L], "light", 0.6),
      poly([CRATE.L, CRATE.C, CRATE.B, CRATE.LB], "base", 0.6),
      poly([CRATE.C, CRATE.R, CRATE.RB, CRATE.B], "shade", 0.6),
      poly(faceQuad(CRATE.L, sub(CRATE.T, CRATE.L), sub(CRATE.C, CRATE.L), 0, 1, 0.42, 0.58), "accent"),
      poly(faceQuad(CRATE.L, sub(CRATE.C, CRATE.L), sub(CRATE.LB, CRATE.L), 0.42, 0.58, 0, 0.42), "accent"),
      poly(faceQuad(CRATE.C, sub(CRATE.R, CRATE.C), sub(CRATE.B, CRATE.C), 0.18, 0.5, 0.58, 0.8), "accent"),
    ],
  },
  {
    name: "clover",
    tags: ["luck", "lucky", "boost", "charm"],
    colors: { base: "#4CB050", shade: "#2F7F35", light: "#9BE08F", accent: "#2F7F35" },
    layers: [bar(12, 13, 13, 21, 1.8, "shade"), circle(8.4, 8.4, 4), circle(15.6, 8.4, 4), circle(8.4, 15.6, 4), circle(15.6, 15.6, 4), circle(12, 12, 2.2, "light")],
    raster: [
      bar(12, 13, 13.2, 21.4, 1.8, "shade"),
      rect(6.4, 6.4, 5, 5, 0.8), circle(8.9, 6.4, 2.5), circle(6.4, 8.9, 2.5),
      rect(12.6, 6.4, 5, 5, 0.8), circle(15.1, 6.4, 2.5), circle(17.6, 8.9, 2.5),
      rect(6.4, 12.6, 5, 5, 0.8), circle(6.4, 15.1, 2.5), circle(8.9, 17.6, 2.5),
      rect(12.6, 12.6, 5, 5, 0.8), circle(17.6, 15.1, 2.5), circle(15.1, 17.6, 2.5),
      circle(8.2, 6.8, 1, "light"), circle(15.8, 6.8, 1, "light"),
    ],
  },
  {
    name: "book",
    tags: ["quest", "lore", "guide", "journal", "codex"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#F4F1EA", accent: "#A9C6FF" },
    layers: [rect(5.5, 17, 13.5, 4, 1.2, "light"), rect(5, 3, 14, 16, 2), rect(5, 3, 3, 16, 1.5, "shade"), rect(10.5, 7, 6, 2.2, 1, "accent"), rect(10.5, 10.6, 4, 1.4, 0.7, "accent")],
  },
  {
    name: "cash",
    tags: ["money", "bills", "bucks", "currency", "income"],
    colors: { base: "#5FAF5A", shade: "#3D7E3A", light: "#A7DDA2", accent: "#F2C14E" },
    layers: [rect(3.5, 14, 17, 5, 1.5, "shade"), rect(3.5, 7, 17, 9, 1.5), circle(10, 11.5, 2.6, "light"), rect(15, 7, 2.8, 12, 0, "accent")],
  },
  {
    name: "rocket",
    tags: ["launch", "boost", "speed", "rebirth", "space"],
    colors: { base: "#EEF1F4", shade: "#4F7FD9", light: "#FFC857", accent: "#E9475A" },
    layers: [circle(12, 19.4, 2.2, "light"), rect(5, 12.5, 4.5, 6.5, 2, "accent"), rect(14.5, 12.5, 4.5, 6.5, 2, "accent"), bar(12, 7, 12, 15, 7), circle(12, 7, 3.5, "accent", -90), circle(12, 11, 2, "shade")],
    raster: [
      poly([[12, 17.2], [14, 19], [12, 22], [10, 19]], "light", 0.6),
      poly([[8.6, 11.8], [8.6, 17.6], [5, 19], [5.4, 15]], "accent", 0.7),
      poly([[15.4, 11.8], [15.4, 17.6], [19, 19], [18.6, 15]], "accent", 0.7),
      bar(12, 7, 12, 15, 7),
      circle(12, 7, 3.5, "accent", -90),
      circle(12, 11, 2, "shade"),
      rect(10.2, 15.6, 3.6, 2.4, 0.8, "shade"),
    ],
  },
  {
    name: "gamepad",
    tags: ["controller", "play", "console", "minigame"],
    colors: { base: "#4A5160", shade: "#3E8EDB", light: "#E8ECF1", accent: "#E9475A" },
    layers: [rect(3, 7.5, 18, 11, 5.2), bar(6.6, 13, 10.2, 13, 1.8, "light"), bar(8.4, 11.2, 8.4, 14.8, 1.8, "light"), circle(15.4, 12, 1.4, "accent"), circle(17.6, 14.2, 1.4, "shade")],
  },
  {
    name: "car",
    tags: ["vehicle", "drive", "race", "garage"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#BFE3F7", accent: "#2C313C" },
    layers: [rect(6.5, 6.5, 10.5, 6.5, 2.6), rect(3, 11, 18, 6.5, 2.4), rect(8, 8, 3.4, 3.4, 1, "light"), rect(12.6, 8, 3.4, 3.4, 1, "light"), circle(7.6, 17.4, 2.6, "accent"), circle(16.4, 17.4, 2.6, "accent"), circle(7.6, 17.4, 1, "shade"), circle(16.4, 17.4, 1, "shade")],
  },
  {
    name: "wheel",
    tags: ["spin", "prize", "lucky", "reward", "roulette"],
    colors: { base: "#F2B33D", shade: "#E9475A", light: "#4F7FD9", accent: "#5FAF5A" },
    layers: [circle(12, 13, 8.6), circle(12, 13, 8.6, "shade", 0), circle(12, 13, 8.6, "accent", 90), circle(12, 13, 2.2, "light"), diamond(12, 3, 3, 0.4, "shade", 90)],
    raster: [
      poly(wedgePts(12, 13, 8.6, -90, -45)), poly(wedgePts(12, 13, 8.6, -45, 0), "shade"), poly(wedgePts(12, 13, 8.6, 0, 45), "light"), poly(wedgePts(12, 13, 8.6, 45, 90), "accent"),
      poly(wedgePts(12, 13, 8.6, 90, 135)), poly(wedgePts(12, 13, 8.6, 135, 180), "shade"), poly(wedgePts(12, 13, 8.6, 180, 225), "light"), poly(wedgePts(12, 13, 8.6, 225, 270), "accent"),
      circle(12, 13, 2.2, "light"),
      poly([[9, 2.6], [15, 2.6], [12, 6.6]], "shade", 0.5),
    ],
  },
  {
    name: "bell",
    tags: ["notification", "alert", "news", "reminder"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#9A5E12" },
    layers: [circle(12, 3.9, 1.6, "shade"), circle(12, 19.3, 2.1, "shade"), circle(12, 10.6, 6.4, "base", -90), rect(5.6, 10.6, 12.8, 5.6), bar(4.2, 16.5, 19.8, 16.5, 3), circle(9.4, 8.4, 1.3, "light")],
  },
  {
    name: "pin",
    tags: ["location", "map", "waypoint", "teleport"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FFFFFF", accent: "#7E1A2B" },
    layers: [diamond(12, 14.4, 5, 1), circle(12, 9.5, 7), circle(12, 9.5, 2.8, "light")],
  },
  {
    name: "hourglass",
    tags: ["time", "wait", "cooldown", "limited"],
    colors: { base: "#CFE8F5", shade: "#F2B33D", light: "#FFFFFF", accent: "#A8693A" },
    layers: [diamond(12, 5, 7, 1, "base", 90), diamond(12, 19, 7, 1, "base", -90), diamond(12, 8.6, 3.4, 0.5, "shade", 90), diamond(12, 19, 4.2, 0.6, "shade", -90), bar(4.8, 4, 19.2, 4, 2.4, "accent"), bar(4.8, 20, 19.2, 20, 2.4, "accent")],
  },
  {
    name: "pickaxe",
    tags: ["mine", "dig", "tool", "ore"],
    colors: { base: "#B9C3CE", shade: "#8A96A3", light: "#EEF2F6", accent: "#A8693A" },
    layers: [bar(13.2, 8.2, 5, 20, 2.6, "accent"), bar(4.6, 10.4, 13.2, 5.4, 3.2), bar(13.2, 5.4, 20, 12.2, 3.2), circle(13.2, 6.6, 2.2, "shade")],
  },
  {
    name: "bomb",
    tags: ["explosive", "danger", "blast", "trap"],
    colors: { base: "#3A3F4B", shade: "#8A96A3", light: "#8C95A3", accent: "#F2A93B" },
    layers: [bar(16.4, 7.2, 19.2, 4.4, 1.4, "shade"), bar(14.6, 9.2, 16.2, 7.6, 3.6, "shade"), circle(11, 14, 7.4), circle(8.2, 11.4, 1.8, "light"), circle(19.6, 3.8, 1.8, "accent")],
  },
  {
    name: "mail",
    tags: ["inbox", "message", "letter", "gift code"],
    colors: { base: "#EFE3C8", shade: "#CDB98F", light: "#FFFFFF", accent: "#E9475A" },
    layers: [rect(3, 6, 18, 12.5, 2), bar(3.8, 6.8, 12, 12.8, 1.6, "shade"), bar(12, 12.8, 20.2, 6.8, 1.6, "shade"), circle(12, 12.6, 2, "accent")],
  },
  {
    name: "face",
    tags: ["player", "avatar", "friend", "emote", "mood"],
    colors: { base: "#F6C945", shade: "#D9A21E", light: "#FFF6CF", accent: "#3A2A1E" },
    layers: [rect(3.5, 3.5, 17, 17, 6), circle(8.8, 10.4, 1.7, "accent"), circle(15.2, 10.4, 1.7, "accent"), circle(12, 13.2, 4.2, "accent", 90), circle(12, 12.4, 3.3, "base", 90), circle(9.3, 9.8, 0.55, "light"), circle(15.7, 9.8, 0.55, "light")],
  },
];

export const ICONS: Readonly<Record<string, IconDef>> = Object.fromEntries([
  ...SYSTEM.map((d) => [d.name, { ...d, kind: "system" as const }]),
  ...CONTENT.map((d) => [d.name, { ...d, kind: "content" as const }]),
]);
export const ICON_NAMES: readonly string[] = Object.keys(ICONS);
export const SYSTEM_ICON_NAMES: readonly string[] = SYSTEM.map((d) => d.name);
export const CONTENT_ICON_NAMES: readonly string[] = CONTENT.map((d) => d.name);

export function isIconName(name: unknown): name is string {
  return typeof name === "string" && Object.prototype.hasOwnProperty.call(ICONS, name);
}

/** True when the native layers draw the same outline as the atlas (no raster-only refinement). */
export function isExactNative(name: string): boolean {
  return ICONS[name] !== undefined && ICONS[name]!.raster === undefined;
}

/** Centre the `half` cut passes through. */
export function shapeCenter(s: IconShape): [number, number] {
  switch (s.k) {
    case "circle":
    case "diamond":
      return [s.c[0], s.c[1]];
    case "rect":
      return [s.x + s.w / 2, s.y + s.h / 2];
    case "bar":
      return [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
    case "poly": {
      const n = s.pts.length;
      return [s.pts.reduce((a, p) => a + p[0], 0) / n, s.pts.reduce((a, p) => a + p[1], 0) / n];
    }
  }
}

/** Bounding box [x0, y0, x1, y1] of one shape in grid units. */
export function shapeBounds(s: IconShape): [number, number, number, number] {
  switch (s.k) {
    case "circle":
      return [s.c[0] - s.r, s.c[1] - s.r, s.c[0] + s.r, s.c[1] + s.r];
    case "rect":
      return [s.x, s.y, s.x + s.w, s.y + s.h];
    case "bar": {
      const h = s.w / 2;
      return [Math.min(s.a[0], s.b[0]) - h, Math.min(s.a[1], s.b[1]) - h, Math.max(s.a[0], s.b[0]) + h, Math.max(s.a[1], s.b[1]) + h];
    }
    case "diamond":
      return [s.c[0] - s.d, s.c[1] - s.d, s.c[0] + s.d, s.c[1] + s.d];
    case "poly": {
      const xs = s.pts.map((p) => p[0]);
      const ys = s.pts.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
  }
}

/** Bounding box of a layer after its `half` cut. */
export function layerBounds(l: IconLayer): [number, number, number, number] {
  const b = shapeBounds(l.shape);
  if (l.half === undefined) return b;
  const s = l.shape;
  const cx = s.k === "rect" ? s.x + s.w / 2 : s.k === "circle" || s.k === "diamond" ? s.c[0] : (b[0] + b[2]) / 2;
  const cy = s.k === "rect" ? s.y + s.h / 2 : s.k === "circle" || s.k === "diamond" ? s.c[1] : (b[1] + b[3]) / 2;
  const q = ((Math.round(l.half / 90) % 4) + 4) % 4;
  if (q === 0) b[0] = Math.max(b[0], cx);
  if (q === 1) b[1] = Math.max(b[1], cy);
  if (q === 2) b[2] = Math.min(b[2], cx);
  if (q === 3) b[3] = Math.min(b[3], cy);
  return b;
}

/** Problems with a definition: shapes outside the canvas, polygons or tilted halves in native layers, over budget. */
export function iconIssues(def: IconDef): string[] {
  const issues: string[] = [];
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(def.name)) issues.push(`${def.name}: name must be kebab-case`);
  const check = (layers: readonly IconLayer[], native: boolean) => {
    for (const [i, l] of layers.entries()) {
      // Bars and diamonds reach their box only at caps and corners; 0.5 grid units of slack covers the round-off.
      const [x0, y0, x1, y1] = layerBounds(l);
      const grow = l.round ?? 0;
      const pad = (l.role === "knock" ? 2 : 0.5) - grow;
      if (x0 < ICON_LIVE[0] - 1 - pad || y0 < ICON_LIVE[0] - 1 - pad || x1 > ICON_LIVE[1] + 1 + pad || y1 > ICON_LIVE[1] + 1 + pad) {
        issues.push(`${def.name}: layer ${i} leaves the canvas (${[x0, y0, x1, y1].map((n) => Math.round(n * 10) / 10).join(", ")})`);
      }
      if (native && l.shape.k === "poly") issues.push(`${def.name}: layer ${i} is a polygon; native layers use circle, rect, bar or diamond`);
      if (native && l.half !== undefined) {
        const square = l.shape.k === "circle" || l.shape.k === "diamond" || (l.shape.k === "rect" && l.shape.w === l.shape.h);
        if (!square) issues.push(`${def.name}: layer ${i} uses half on a non-square shape`);
        if (l.half % 90 !== 0) issues.push(`${def.name}: layer ${i} half must be a multiple of 90 degrees`);
      }
    }
  };
  check(def.layers, true);
  if (def.raster) check(def.raster, false);
  if (def.layers.length > NATIVE_PART_BUDGET) issues.push(`${def.name}: ${def.layers.length} native parts (budget ${NATIVE_PART_BUDGET})`);
  if (def.kind === "content" && !def.colors) issues.push(`${def.name}: content icons need default colours`);
  return issues;
}

/** Resolves a role to a hex colour. System icons paint every non-knock role in `ink`. */
export function iconRoleColor(def: IconDef, role: Exclude<IconRole, "knock">, colors?: Partial<IconColors>, ink?: string): string {
  if (def.kind === "system") return colors?.base ?? ink ?? "#FFFFFF";
  const merged = { ...def.colors!, ...(colors ?? {}) };
  return merged[role];
}
