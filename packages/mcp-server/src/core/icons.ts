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

/** Points on a circle from angle a0 to a1 (degrees, 0 = +x, clockwise on screen), ends included. */
function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, n = 12): Array<[number, number]> {
  return Array.from({ length: n + 1 }, (_x, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [round3(cx + r * Math.cos(a)), round3(cy + r * Math.sin(a))] as [number, number];
  });
}

/** A curved band between two arcs over the same angles (crescents, bows, bananas): outer one way, inner back. */
function bandPts(outer: [number, number, number], inner: [number, number, number], a0: number, a1: number, n = 12): Array<[number, number]> {
  return [...arcPts(outer[0], outer[1], outer[2], a0, a1, n), ...arcPts(inner[0], inner[1], inner[2], a1, a0, n)];
}

/** Regular polygon with n corners, the first at angle a0 (degrees). */
function ngonPts(cx: number, cy: number, r: number, n: number, a0 = -90): Array<[number, number]> {
  return arcPts(cx, cy, r, a0, a0 + 360 - 360 / n, n - 1);
}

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

// ---- the extended set (ADR-034): subjects game UIs ask for beyond the core 64, drawn for RGblox in the same style ----
// They are listed by `gui_build` mode=icons and used like any icon, but an atlas holds them only when `icons` names
// them: the default atlas stays the core 64, which is all a 1024 px sheet holds at 128 px cells.

const SYSTEM_MORE: Array<Omit<IconDef, "kind">> = [
  {
    name: "unlock",
    tags: ["unlocked", "open", "available"],
    layers: [
      circle(15.4, 7.2, 5.2, "base", -90),
      circle(15.4, 7.2, 2.7, "knock", -90),
      rect(10.2, 7, 2.5, 4.6),
      rect(18.1, 7, 2.5, 2.2),
      rect(3.5, 10.5, 15, 11, 2.5),
      circle(11, 14.8, 1.7, "knock"),
      bar(11, 15.4, 11, 18, 1.6, "knock"),
    ],
  },
  {
    name: "edit",
    tags: ["pencil", "rename", "write", "customize"],
    layers: [bar(8.4, 15.6, 17.6, 6.4, 4.6), diamond(5.6, 18.4, 2.6, 0.4), bar(5.8, 14, 10, 18.2, 1.1, "knock"), bar(13.8, 6, 18, 10.2, 1.1, "knock")],
    raster: [
      poly([[6.6, 14.4], [16, 5], [16.8, 4.6], [17.6, 4.6], [19.4, 6.4], [19.4, 7.2], [19, 8], [9.6, 17.4], [4, 20]], "base", 0.4),
      bar(5.8, 14, 10, 18.2, 1.1, "knock"),
      bar(13.8, 6, 18, 10.2, 1.1, "knock"),
    ],
  },
  {
    name: "save",
    tags: ["disk", "floppy", "store", "progress"],
    layers: [rect(3.5, 3.5, 17, 17, 2.6), rect(7.4, 3.5, 9.2, 6.2, 1, "knock"), rect(12.8, 4.6, 2.2, 3.8, 0.5), rect(6.8, 12.6, 10.4, 6.4, 1.2, "knock")],
  },
  {
    name: "chat",
    tags: ["message", "talk", "speech", "dialogue"],
    layers: [rect(2.8, 3.8, 18.4, 13.2, 4.2), diamond(7.4, 17, 3, 0.4), circle(7.8, 10.4, 1.5, "knock"), circle(12, 10.4, 1.5, "knock"), circle(16.2, 10.4, 1.5, "knock")],
    raster: [rect(2.8, 3.8, 18.4, 13.2, 4.2), poly([[5.4, 15.4], [11, 15.4], [4.8, 20.8]], "base", 0.5), circle(7.8, 10.4, 1.5, "knock"), circle(12, 10.4, 1.5, "knock"), circle(16.2, 10.4, 1.5, "knock")],
  },
  // Stage 2 (ADR-034).
  {
    name: "undo",
    tags: ["back", "revert", "return", "rewind"],
    layers: [circle(13.4, 12.4, 7.4, "base", -90), circle(13.4, 12.4, 4.6, "knock", -90), rect(16.8, 12.2, 4, 7.6, 1.4), diamond(7.4, 12.2, 4.6, 0.5, "base", 90)],
  },
  {
    name: "redo",
    tags: ["forward", "repeat", "again"],
    layers: [circle(10.6, 12.4, 7.4, "base", -90), circle(10.6, 12.4, 4.6, "knock", -90), rect(3.2, 12.2, 4, 7.6, 1.4), diamond(16.6, 12.2, 4.6, 0.5, "base", 90)],
  },
  {
    name: "chart",
    tags: ["stats", "graph", "leaderboard", "progress", "analytics"],
    layers: [rect(4, 12, 4.2, 7.4, 1), rect(9.9, 7.4, 4.2, 12, 1), rect(15.8, 3.4, 4.2, 16, 1), bar(3.2, 20.8, 20.8, 20.8, 1.8)],
  },
  {
    name: "calendar",
    tags: ["date", "daily", "event", "schedule", "login"],
    layers: [rect(3.5, 5, 17, 16.4, 2.6), bar(8, 2.8, 8, 6.4, 2.4), bar(16, 2.8, 16, 6.4, 2.4), rect(6, 10.6, 4.8, 3.6, 0.8, "knock"), rect(13.2, 10.6, 4.8, 3.6, 0.8, "knock"), rect(6, 15.8, 4.8, 3.6, 0.8, "knock"), rect(13.2, 15.8, 4.8, 3.6, 0.8, "knock")],
  },
  {
    name: "link",
    tags: ["chain", "connect", "share", "url", "invite"],
    layers: [bar(5.8, 18.2, 10.6, 13.4, 5.6), bar(6.4, 17.6, 10, 14, 2.4, "knock"), bar(13.4, 10.6, 18.2, 5.8, 5.6), bar(14, 10, 17.6, 6.4, 2.4, "knock"), bar(9.4, 14.6, 14.6, 9.4, 2.4)],
  },
  {
    name: "cursor",
    tags: ["pointer", "click", "select", "tap", "mouse"],
    layers: [bar(5.6, 4, 5.6, 18.2, 2.6), bar(5.6, 4, 16.6, 14, 2.6), bar(5.6, 18.2, 10, 14.6, 2.6), circle(8.8, 12, 3.6), bar(10.4, 14.2, 16.6, 14, 2.6), bar(11.2, 15.4, 13.8, 20.6, 3)],
    raster: [poly([[5, 3], [17.8, 14.4], [12.4, 14.8], [15.6, 20.6], [12.8, 22], [9.8, 16], [5, 19.8]], "base", 0.6)],
  },
  // Stage 3 (ADR-034).
  { name: "caret-up", tags: ["up", "triangle", "raise", "increase"], layers: [diamond(12, 16.6, 9.4, 1.4, "base", -90)] },
  { name: "caret-down", tags: ["down", "triangle", "dropdown", "lower"], layers: [diamond(12, 7.4, 9.4, 1.4, "base", 90)] },
  { name: "caret-left", tags: ["left", "triangle", "previous"], layers: [diamond(16.6, 12, 9.4, 1.4, "base", 180)] },
  { name: "caret-right", tags: ["right", "triangle", "next"], layers: [diamond(7.4, 12, 9.4, 1.4, "base", 0)] },
  {
    name: "back",
    tags: ["return", "go back", "exit", "leave"],
    layers: [circle(14, 12.8, 6.4, "base", 0), circle(14, 12.8, 3.8, "knock"), bar(9.6, 7.7, 14, 7.7, 2.6), bar(5.6, 17.9, 14, 17.9, 2.6), diamond(8.8, 7.7, 4.6, 0.5, "base", 180)],
  },
  {
    name: "expand",
    tags: ["fullscreen", "maximize", "enlarge", "grow"],
    layers: [bar(4, 4, 4, 9.6), bar(4, 4, 9.6, 4), bar(20, 4, 14.4, 4), bar(20, 4, 20, 9.6), bar(4, 20, 4, 14.4), bar(4, 20, 9.6, 20), bar(20, 20, 14.4, 20), bar(20, 20, 20, 14.4)],
    raster: [
      poly([[3, 3], [10.4, 3], [3, 10.4]], "base", 0.8),
      poly([[21, 3], [21, 10.4], [13.6, 3]], "base", 0.8),
      poly([[3, 21], [3, 13.6], [10.4, 21]], "base", 0.8),
      poly([[21, 21], [13.6, 21], [21, 13.6]], "base", 0.8),
      bar(5.4, 5.4, 10, 10, 2.6),
      bar(18.6, 5.4, 14, 10, 2.6),
      bar(5.4, 18.6, 10, 14, 2.6),
      bar(18.6, 18.6, 14, 14, 2.6),
    ],
  },
  {
    name: "collapse",
    tags: ["exit fullscreen", "minimize", "shrink", "smaller"],
    layers: [bar(9.4, 4, 9.4, 9.4), bar(4, 9.4, 9.4, 9.4), bar(14.6, 4, 14.6, 9.4), bar(20, 9.4, 14.6, 9.4), bar(9.4, 20, 9.4, 14.6), bar(4, 14.6, 9.4, 14.6), bar(14.6, 20, 14.6, 14.6), bar(20, 14.6, 14.6, 14.6)],
    raster: [
      poly([[10, 10], [10, 3.6], [3.6, 10]], "base", 0.8),
      poly([[14, 10], [20.4, 10], [14, 3.6]], "base", 0.8),
      poly([[10, 14], [3.6, 14], [10, 20.4]], "base", 0.8),
      poly([[14, 14], [14, 20.4], [20.4, 14]], "base", 0.8),
      bar(3.6, 3.6, 7.6, 7.6, 2.6),
      bar(20.4, 3.6, 16.4, 7.6, 2.6),
      bar(3.6, 20.4, 7.6, 16.4, 2.6),
      bar(20.4, 20.4, 16.4, 16.4, 2.6),
    ],
  },
  {
    name: "click",
    tags: ["tap", "press", "clicker", "select", "cursor"],
    layers: [bar(9.85, 8.35, 9.85, 19, 2.2), bar(9.85, 8.35, 18.1, 15.85, 2.2), bar(9.85, 19, 13.15, 16.3, 2.2), circle(12.25, 14.35, 2.7), bar(13.45, 16, 18.1, 15.85, 2.2), bar(14.05, 16.9, 16, 20.8, 2.4), bar(9.4, 2.8, 9.4, 4.6, 2.2), bar(4.6, 7.6, 6.4, 7.6, 2.2)],
    raster: [
      poly([[9.4, 7.6], [19, 16.15], [14.95, 16.45], [17.35, 20.8], [15.25, 21.85], [13, 17.35], [9.4, 20.2]], "base", 0.6),
      bar(9.4, 2.6, 9.4, 4.6, 2.2),
      bar(4.4, 7.6, 6.4, 7.6, 2.2),
      bar(5.6, 3.8, 6.9, 5.1, 2.2),
      bar(13.6, 4, 12.6, 5.2, 2.2),
    ],
  },
  {
    name: "music-off",
    tags: ["music muted", "no music", "song off", "quiet"],
    layers: [bar(9.4, 17, 9.4, 6.2, 2.2), bar(18.9, 15, 18.9, 4.2, 2.2), bar(9.4, 6.2, 18.9, 4.2, 3.2), circle(7, 17.5, 2.9), circle(16.5, 15.5, 2.9), bar(3.6, 3.6, 20.4, 20.4, 5, "knock"), bar(4, 4, 20, 20, 2.4)],
  },
  { name: "exclamation", tags: ["important", "warning", "new", "notice", "attention"], layers: [bar(12, 4.2, 12, 14.4, 3.6), circle(12, 19.2, 2.2)] },
  {
    name: "skip-next",
    tags: ["next track", "skip", "forward", "next"],
    layers: [diamond(5.2, 12, 8.4, 1, "base", 0), rect(15.4, 3.6, 3.4, 16.8, 1.2)],
  },
  {
    name: "skip-back",
    tags: ["previous track", "back", "previous", "restart"],
    layers: [diamond(18.8, 12, 8.4, 1, "base", 180), rect(5.2, 3.6, 3.4, 16.8, 1.2)],
  },
  { name: "rewind", tags: ["fast backward", "rewind", "slower", "back"], layers: [diamond(11.6, 12, 7.6, 0.9, "base", 180), diamond(19.6, 12, 7.6, 0.9, "base", 180)] },
  { name: "fast-forward", tags: ["speed up", "skip ahead", "faster", "x2"], layers: [diamond(4.4, 12, 7.6, 0.9, "base", 0), diamond(12.4, 12, 7.6, 0.9, "base", 0)] },
  { name: "chevrons-up", tags: ["rank up", "level up", "upgrade", "promote"], layers: [bar(5.5, 12, 12, 5.5), bar(12, 5.5, 18.5, 12), bar(5.5, 18.5, 12, 12), bar(12, 12, 18.5, 18.5)] },
  { name: "chevrons-down", tags: ["rank down", "downgrade", "scroll down", "more"], layers: [bar(5.5, 5.5, 12, 12), bar(12, 12, 18.5, 5.5), bar(5.5, 12, 12, 18.5), bar(12, 18.5, 18.5, 12)] },
  {
    name: "user-plus",
    tags: ["add friend", "invite", "follow", "join"],
    layers: [circle(9.4, 8.4, 4), circle(9.4, 21.6, 7.6, "base", -90), bar(18.4, 6, 18.4, 12.4, 2.4), bar(15.2, 9.2, 21.6, 9.2, 2.4)],
  },
  {
    name: "user-minus",
    tags: ["remove friend", "unfriend", "kick", "block"],
    layers: [circle(9.4, 8.4, 4), circle(9.4, 21.6, 7.6, "base", -90), bar(15.2, 9.2, 21.6, 9.2, 2.4)],
  },
  {
    name: "users",
    tags: ["friends", "team", "party", "group", "players"],
    layers: [circle(16.4, 7.4, 3.4), circle(16.4, 19.4, 6.4, "base", -90), circle(9.2, 9.6, 5.6, "knock"), circle(9.2, 22.4, 9.4, "knock", -90), circle(9.2, 9.6, 4.2), circle(9.2, 22, 8, "base", -90)],
  },
];

/** A pointed lens from a to b (leaves, feathers), half-width w at its middle; `side` keeps one half: 1 right of a->b on screen (y down), -1 left. */
function lensPts(a: Pt2, b: Pt2, w: number, side = 0, n = 12): Array<[number, number]> {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  const [nx, ny] = [-dy / len, dx / len];
  const at = (t: number, s: number): [number, number] => [round3(a[0] + dx * t + nx * s * w * Math.sin(Math.PI * t)), round3(a[1] + dy * t + ny * s * w * Math.sin(Math.PI * t))];
  const one = Array.from({ length: n + 1 }, (_x, i) => at(i / n, side === -1 ? -1 : 1));
  const other = Array.from({ length: n + 1 }, (_x, i) => at(1 - i / n, side === 0 ? -1 : 0));
  return [...one, ...other.slice(1, -1)];
}
/** The two strands of a DNA helix as short capsules: x = 12 +- 4.6 sin, from y = 3 to 21. */
const HELIX = (sign: 1 | -1, role: IconRole): IconLayer[] =>
  Array.from({ length: 12 }, (_x, i) => {
    const y = (k: number) => 3 + (18 * k) / 12;
    const x = (k: number) => round3(12 + sign * 4.6 * Math.sin((k / 12) * 2 * Math.PI));
    return bar(x(i), round3(y(i)), x(i + 1), round3(y(i + 1)), 2.2, role);
  });
const ICE = isoBox(3.2, 12.2, 21, 8);
/** An elliptical ring (centre, radii, thickness t) turned by rot degrees, as one polygon with its hole. */
function ellipseRing(cx: number, cy: number, rx: number, ry: number, t: number, rot: number, n = 40): Array<[number, number]> {
  const [c, s] = [Math.cos((rot * Math.PI) / 180), Math.sin((rot * Math.PI) / 180)];
  const at = (a: number, k: number): [number, number] => {
    const [x, y] = [(rx + k) * Math.cos(a), (ry + k) * Math.sin(a)];
    return [round3(cx + x * c - y * s), round3(cy + x * s + y * c)];
  };
  const outer = Array.from({ length: n + 1 }, (_x, i) => at((2 * Math.PI * i) / n, t / 2));
  const inner = Array.from({ length: n + 1 }, (_x, i) => at((2 * Math.PI * (n - i)) / n, -t / 2));
  return [...outer, ...inner];
}
const LUCKY = isoBox(3.4, 12.4, 21, 8.2);
/** Four small faces in a grid (team). */
const TEAM_FACES: IconLayer[] = [
  [7.1, 7.1],
  [16.9, 7.1],
  [7.1, 16.9],
  [16.9, 16.9],
].flatMap(([x, y]) => [
  rect(x! - 4.3, y! - 4.3, 8.6, 8.6, 3),
  circle(x! - 1.8, y! - 1, 0.8, "accent"),
  circle(x! + 1.8, y! - 1, 0.8, "accent"),
  circle(x!, y! + 1.2, 2, "accent", 90),
  circle(x!, y! + 0.7, 1.5, "base", 90),
]);
/** Points turned by deg degrees (clockwise on screen) about c. */
function turnPts(pts: ReadonlyArray<readonly [number, number]>, deg: number, c: Pt2): Array<[number, number]> {
  const [co, si] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return pts.map(([x, y]) => [round3(c[0] + (x - c[0]) * co - (y - c[1]) * si), round3(c[1] + (x - c[0]) * si + (y - c[1]) * co)]);
}
/** One arm of a spiral galaxy around (12, 12): from the core outward, turning clockwise from a0 and tapering. */
function spiralArm(a0: number, sweep = 250, n = 28): Array<[number, number]> {
  const at = (t: number, side: number): [number, number] => {
    const a = ((a0 + sweep * t) * Math.PI) / 180;
    const r = 1.6 + 7.4 * t + side * (1.9 * (1 - t) + 0.35);
    return [round3(12 + r * Math.cos(a)), round3(12 + r * Math.sin(a))];
  };
  return [...Array.from({ length: n + 1 }, (_x, i) => at(i / n, 1)), ...Array.from({ length: n + 1 }, (_x, i) => at(1 - i / n, -1))];
}
/** The bug net's mesh: diamond holes in the bag below the hoop. */
const NET_HOLES: IconLayer[] = [[10.4, 10.6], [13, 10.6], [15.6, 10.6], [18.2, 10.6], [11.7, 13.2], [14.3, 13.2], [16.9, 13.2], [13, 15.8], [15.6, 15.8], [14.6, 18.2]].map(([x, y]) => diamond(x!, y!, 0.95, 0, "knock"));
/** Notches of a tyre's tread around its rim. */
const TIRE_TREAD: IconLayer[] = Array.from({ length: 16 }, (_x, i) => {
  const a = ((i * 22.5 + 11.25) * Math.PI) / 180;
  return diamond(round3(12 + 9.9 * Math.cos(a)), round3(12 + 9.9 * Math.sin(a)), 1.1, 0, "knock");
});
/** The satellite dish tipped 30 degrees towards the upper left about its centre. */
const DISH: Pt2 = [11, 9.4];
const SNOW_ARMS = [-90, -30, 30, 90, 150, 210].map((a) => (a * Math.PI) / 180);
const BALL_PATCHES = [0, 1, 2, 3, 4].map((i) => ((-90 + 36 + 72 * i) * Math.PI) / 180);
/** Mirror across the anti-diagonal (x + y = 24): top left and bottom right swap. */
const BANANA = (pts: Array<[number, number]>): Array<[number, number]> => pts.map(([x, y]) => [round3(24 - y), round3(24 - x)]);
/** Turned 135 degrees counterclockwise about the centre and drawn a little smaller, so its corners stay on the canvas. */
const BOW = (pts: Array<[number, number]>): Array<[number, number]> => {
  const [c, n] = [Math.cos((-135 * Math.PI) / 180), Math.sin((-135 * Math.PI) / 180)];
  return pts.map(([x, y]) => [round3(12 + 0.9 * ((x - 12) * c - (y - 12) * n)), round3(12 + 0.9 * ((x - 12) * n + (y - 12) * c))]);
};
const SHURIKEN = starPts(12, 12, 10, 3.2, 4);
/** Balloon outline: an egg turned over, wider at the top. */
const BALLOON = eggPts(12, 10, 7.2, 8.2, 7).map(([x, y]) => [x, round3(20 - y)] as [number, number]);

const CONTENT_MORE: Array<Omit<IconDef, "kind">> = [
  {
    name: "apple",
    tags: ["fruit", "food", "health", "snack"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#5FAF5A" },
    layers: [circle(9.2, 13.8, 6.6), circle(14.8, 13.8, 6.6), tone(circle(14.8, 13.8, 6.6, "shade", 0)), bar(12, 8.4, 12.9, 3.8, 1.6, "accent"), diamond(16.4, 5, 2.4, 0.6, "accent"), circle(7.9, 11.2, 1.4, "light")],
    raster: [
      circle(9.2, 13.8, 6.6),
      circle(14.8, 13.8, 6.6),
      tone(circle(14.8, 13.8, 6.6, "shade", 0)),
      bar(12, 8.4, 12.9, 3.8, 1.6, "accent"),
      poly([[13.4, 6.8], [15.2, 3.8], [19.4, 3], [18, 6], [14.6, 7.4]], "accent", 0.5),
      circle(7.9, 11.2, 1.4, "light"),
    ],
  },
  {
    name: "banana",
    tags: ["fruit", "food", "monkey", "snack"],
    colors: { base: "#F6D04D", shade: "#D9A21E", light: "#FFF0B0", accent: "#6B4A22" },
    // Drawn with its outer curve to the top left, where the light falls; BANANA mirrors the arcs to put it there.
    layers: [bar(18, 4.8, 10.4, 8.8, 4.2), bar(10.4, 8.8, 6.6, 18, 4.2), bar(18.2, 4.6, 20.6, 3.6, 1.6, "accent"), circle(6.4, 18.8, 1.2, "accent")],
    raster: [
      poly(BANANA(bandPts([8, 4, 14.4], [6, 1, 13], 14, 101, 16)), "base", 0.3),
      tone(poly(BANANA(bandPts([6, 1, 14.4], [6, 1, 13], 18, 98, 14)), "shade")),
      poly(BANANA(bandPts([8, 4, 14.4], [8, 4, 13.4], 28, 86, 10)), "light"),
      bar(17.8, 3.8, 20.6, 2.8, 1.8, "accent"),
      circle(7.8, 19.4, 1.1, "accent"),
    ],
  },
  {
    name: "tree",
    tags: ["forest", "nature", "wood", "plant"],
    colors: { base: "#4CB050", shade: "#2F7F35", light: "#9BE08F", accent: "#8A5A2B" },
    layers: [rect(10.2, 13.6, 3.6, 8, 1, "accent"), circle(12, 9.4, 7), circle(6.8, 12.6, 4.6), circle(17.2, 12.6, 4.6), tone(circle(17.2, 12.6, 4.6, "shade", 0)), circle(9.2, 6.8, 1.6, "light")],
  },
  {
    name: "rock",
    tags: ["stone", "ore", "boulder", "resource"],
    colors: { base: "#9AA4AF", shade: "#6F7A86", light: "#D3DAE1", accent: "#5B6570" },
    layers: [rect(3.4, 8.4, 17.4, 11.4, 4.6), circle(10.6, 9.6, 5), tone(rect(13.4, 12, 7.4, 7.8, 2.6, "shade")), circle(8.4, 9.4, 1.6, "light"), bar(7.6, 16, 10.4, 13.4, 0.9, "accent")],
    raster: [
      poly([[4.2, 19.6], [3.2, 14.2], [5.8, 9.2], [10.2, 5.2], [15.8, 5.8], [19.8, 10.4], [21, 16.2], [19.2, 19.6]], "base", 0.8),
      tone(poly([[13.6, 12], [19.8, 10.4], [21, 16.2], [19.2, 19.6], [12.4, 19.6]], "shade", 0.4)),
      poly([[6.2, 9.4], [10.2, 5.6], [13.4, 7.4], [9.4, 11]], "light", 0.4),
      bar(7.6, 16, 10.4, 13.4, 0.9, "accent"),
    ],
  },
  {
    name: "cloud",
    tags: ["weather", "sky", "sync", "server"],
    colors: { base: "#E3EBF5", shade: "#B9C8DC", light: "#FFFFFF", accent: "#8FA8C8" },
    layers: [circle(8.2, 13.8, 4.6), circle(13, 10.6, 5.8), circle(17.4, 14.2, 3.8), rect(3.6, 13.8, 17.6, 4.2, 2.1), tone(rect(4.4, 15.8, 16, 2.2, 1.1, "shade"))],
  },
  {
    name: "sun",
    tags: ["day", "weather", "summer", "light"],
    colors: { base: "#F6C945", shade: "#E39A1E", light: "#FFF2B3", accent: "#F28C28" },
    layers: [bar(12, 2.8, 12, 21.2, 3, "accent"), bar(2.8, 12, 21.2, 12, 3, "accent"), bar(5.5, 5.5, 18.5, 18.5, 3, "accent"), bar(18.5, 5.5, 5.5, 18.5, 3, "accent"), circle(12, 12, 6.2), tone(circle(12, 12, 6.2, "shade", 90)), circle(9.8, 9.8, 1.6, "light")],
    raster: [
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
        const t = (a * Math.PI) / 180;
        const at = (r: number, da: number): [number, number] => [round3(12 + r * Math.cos(t + da)), round3(12 + r * Math.sin(t + da))];
        return poly([at(7.4, -0.32), at(10.2, 0), at(7.4, 0.32)], "accent", 0.5);
      }),
      circle(12, 12, 6.2),
      tone(circle(12, 12, 6.2, "shade", 90)),
      circle(9.8, 9.8, 1.6, "light"),
    ],
  },
  {
    name: "moon",
    tags: ["night", "sleep", "dark", "lunar"],
    colors: { base: "#F2D06B", shade: "#C9A13A", light: "#FFF3C4", accent: "#D9B24A" },
    layers: [circle(11.4, 12.4, 9.2), tone(circle(11.4, 12.4, 9.2, "shade", 90)), circle(16.4, 8, 7.4, "knock"), circle(6.6, 14.2, 1.5, "accent"), circle(10.6, 18.2, 1.1, "accent"), circle(5.4, 9.6, 1, "light")],
  },
  {
    name: "snowflake",
    tags: ["snow", "ice", "freeze", "winter", "frost"],
    colors: { base: "#8FD3F4", shade: "#4FA3D9", light: "#E6F7FF", accent: "#4FA3D9" },
    layers: [bar(12, 2.8, 12, 21.2, 2.6), bar(4.03, 7.4, 19.97, 16.6, 2.6), bar(4.03, 16.6, 19.97, 7.4, 2.6), circle(12, 12, 3.2, "shade"), circle(12, 12, 1.6, "light")],
    raster: [
      bar(12, 2.8, 12, 21.2, 2.6),
      bar(4.03, 7.4, 19.97, 16.6, 2.6),
      bar(4.03, 16.6, 19.97, 7.4, 2.6),
      ...SNOW_ARMS.flatMap((t) => {
        const [mx, my] = [12 + 6 * Math.cos(t), 12 + 6 * Math.sin(t)];
        return [-0.75, 0.75].map((d) => bar(round3(mx), round3(my), round3(mx + 3.4 * Math.cos(t + d)), round3(my + 3.4 * Math.sin(t + d)), 2));
      }),
      circle(12, 12, 3.2, "shade"),
      circle(12, 12, 1.6, "light"),
    ],
  },
  {
    name: "droplet",
    tags: ["water", "liquid", "rain", "hydration"],
    colors: { base: "#3EA7F0", shade: "#1F74C2", light: "#BDE6FF", accent: "#1F74C2" },
    layers: [circle(12, 14.6, 6.8), diamond(12, 10.4, 6.2, 0.8), tone(circle(12, 14.6, 6.8, "shade", 0)), circle(9.4, 14, 1.6, "light")],
    raster: [
      poly([[12, 2.6], ...arcPts(12, 14.6, 6.8, -38, 218, 20).slice(0, 21)], "base", 0.3),
      tone(poly([[12, 2.6], ...arcPts(12, 14.6, 6.8, -38, 90, 12), [12, 14.6]], "shade", 0.3)),
      circle(9.4, 14, 1.6, "light"),
    ],
  },
  {
    name: "axe",
    tags: ["chop", "wood", "tool", "lumber", "weapon"],
    colors: { base: "#B9C3CE", shade: "#8A96A3", light: "#EEF2F6", accent: "#A8693A" },
    layers: [bar(7, 20.6, 16.4, 4.2, 2.4, "accent"), circle(10.4, 8.6, 5.6, "base", 180), rect(10.2, 5.8, 5, 5.6, 1), circle(7.6, 7, 1.2, "light")],
    raster: [
      bar(7, 20.6, 16.4, 4.2, 2.4, "accent"),
      poly([[15.6, 3], [17.4, 5.6], [13.6, 9.8], ...arcPts(11.2, 8.6, 6.8, 122, 236, 12), [11.4, 5.4]], "base", 0.5),
      tone(poly([[13.6, 9.8], ...arcPts(11.2, 8.6, 6.8, 122, 180, 6), [9.6, 8.6]], "shade", 0.3)),
      poly(bandPts([11.2, 8.6, 6.8], [12.8, 8.6, 6.4], 132, 228, 10), "light", 0.2),
    ],
  },
  {
    name: "hammer",
    tags: ["build", "craft", "tool", "smith", "repair"],
    colors: { base: "#8A96A3", shade: "#5E6A78", light: "#C9D3DE", accent: "#A8693A" },
    layers: [bar(6.6, 20.6, 14.6, 8.8, 2.6, "accent"), bar(11.4, 4.6, 19.8, 10.4, 5), bar(11.4, 4.6, 13.6, 6.1, 5, "light")],
    raster: [
      bar(6.6, 20.6, 14.6, 8.8, 2.6, "accent"),
      poly([[12.85, 2.72], [21.15, 8.32], [18.35, 12.48], [10.05, 6.88]], "base", 0.6),
      tone(poly([[19.7, 10.4], [18.35, 12.48], [10.05, 6.88], [11.4, 4.8]], "shade", 0.3)),
      poly([[12.85, 2.72], [15.3, 4.37], [12.5, 8.53], [10.05, 6.88]], "light", 0.6),
    ],
  },
  {
    name: "bow",
    tags: ["archery", "arrow", "ranged", "weapon", "hunt"],
    colors: { base: "#B5753A", shade: "#7E4D22", light: "#E3A866", accent: "#EEF1F4" },
    layers: [circle(6, 12, 10.4, "base", 0), circle(6, 12, 8.2, "knock", 0), bar(6, 2.2, 6, 21.8, 1, "accent"), bar(4, 12, 18.6, 12, 1.4, "shade"), diamond(19.6, 12, 2.2, 0.3, "accent"), rect(14.6, 10.2, 2.6, 3.6, 0.8, "light")],
    // The atlas draws it diagonally, the arrow to the top left where the light falls (BOW turns the points).
    raster: [
      poly(BOW(bandPts([5, 12, 10.6], [3, 12, 10.4], -68, 68, 16))),
      poly(BOW([[7.2, 2.4], [7.8, 2.4], [7.8, 21.6], [7.2, 21.6]]), "accent"),
      poly(BOW([[3.4, 11.3], [18, 11.3], [18, 12.7], [3.4, 12.7]]), "shade", 0.2),
      poly(BOW([[17.4, 9.8], [21.4, 12], [17.4, 14.2]]), "accent", 0.3),
      poly(BOW([[3, 10.4], [5.6, 12], [3, 13.6], [2.4, 12]]), "light", 0.2),
      poly(BOW([[13.2, 10.2], [15.8, 10.2], [15.8, 13.8], [13.2, 13.8]]), "light", 0.4),
    ],
  },
  {
    name: "swords",
    tags: ["battle", "pvp", "fight", "duel", "combat"],
    colors: { base: "#DCE3EA", shade: "#8E9DAB", light: "#FFFFFF", accent: "#C7862F" },
    layers: [bar(6.4, 17.6, 19.2, 4.8, 3), bar(17.6, 17.6, 4.8, 4.8, 3), tone(bar(8.2, 15.8, 19.2, 4.8, 1, "shade")), tone(bar(15.8, 15.8, 4.8, 4.8, 1, "shade")), bar(5.2, 14.4, 9.6, 18.8, 2.2, "accent"), bar(14.4, 18.8, 18.8, 14.4, 2.2, "accent"), circle(4.2, 19.8, 1.7, "accent"), circle(19.8, 19.8, 1.7, "accent")],
  },
  {
    name: "shuriken",
    tags: ["ninja", "throw", "star", "weapon"],
    colors: { base: "#9AA4AF", shade: "#5E6A78", light: "#D3DAE1", accent: "#3A3F4B" },
    layers: [bar(12, 2.6, 12, 21.4, 3.6), bar(2.6, 12, 21.4, 12, 3.6), circle(12, 12, 4.4), circle(12, 12, 1.6, "knock")],
    raster: [
      poly(SHURIKEN, "base", 0.4),
      ...[0, 2, 4, 6].map((i) => tone(poly([[12, 12], SHURIKEN[i]!, SHURIKEN[i + 1]!], "shade"))),
      circle(12, 12, 2.6, "accent"),
      circle(12, 12, 1.4, "knock"),
    ],
  },
  {
    name: "wand",
    tags: ["magic", "spell", "wizard", "mana"],
    colors: { base: "#F2C14E", shade: "#C9921F", light: "#FFF0B8", accent: "#6A4BB0" },
    layers: [bar(19.4, 19.4, 11.4, 11.4, 2.4, "accent"), diamond(8.6, 8.6, 5.4, 0.8), rect(4.8, 4.8, 7.6, 7.6, 1), diamond(18.4, 6.4, 1.6, 0.2, "light"), diamond(4.6, 17.4, 1.2, 0.2, "light")],
    raster: [
      bar(19.4, 19.4, 11.6, 11.6, 2.4, "accent"),
      poly(starPts(8.8, 8.8, 6.4, 2.9), "base", 0.9),
      tone(poly(starPts(8.8, 8.8, 6.4, 2.9).filter((_p, i) => i <= 5).concat([[8.8, 8.8]]), "shade", 0.9)),
      poly(starPts(18.6, 6.2, 2, 0.6, 4), "light"),
      poly(starPts(4.6, 17.6, 1.6, 0.5, 4), "light"),
    ],
  },
  {
    name: "anvil",
    tags: ["forge", "smith", "craft", "upgrade"],
    colors: { base: "#6F7A86", shade: "#46505C", light: "#A9B4C0", accent: "#3A3F4B" },
    layers: [rect(3, 7.4, 18, 4.2, 1.2), rect(9.4, 11, 5.2, 5, 0, "shade"), rect(5.6, 15.6, 12.8, 4.4, 1.2), rect(7.4, 7.4, 13.6, 1.4, 0.6, "light")],
    raster: [
      poly([[2.6, 7.6], [21, 7.4], [21, 11.6], [16.2, 11.6], [14.6, 14], [14.6, 15.6], [18.4, 17.4], [18.4, 20.2], [5.6, 20.2], [5.6, 17.4], [9.4, 15.6], [9.4, 14], [7.8, 11.6], [7, 10.6], [3.4, 9.4]], "base", 0.5),
      tone(poly([[14.6, 14], [16.2, 11.6], [21, 11.6], [21, 10.6], [14.6, 10.6]], "shade")),
      rect(7.4, 7.4, 13.6, 1.4, 0.6, "light"),
      rect(5.6, 18.6, 12.8, 1.6, 0.6, "accent"),
    ],
  },
  {
    name: "shirt",
    tags: ["clothes", "outfit", "avatar", "wear", "skin"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#A9C6FF", accent: "#F4F7FB" },
    layers: [bar(4.6, 9.6, 8.4, 5.8, 4.2), bar(19.4, 9.6, 15.6, 5.8, 4.2), rect(6.8, 4, 10.4, 16.6, 1.6), tone(rect(13.6, 4, 3.6, 16.6, 0, "shade")), rect(6.8, 12, 10.4, 2.2, 0, "accent"), circle(12, 3.4, 3.2, "knock")],
    raster: [
      poly([[8.6, 3.6], [15.4, 3.6], [21.2, 7.4], [19.2, 11.8], [16.8, 10.6], [16.8, 20.6], [7.2, 20.6], [7.2, 10.6], [4.8, 11.8], [2.8, 7.4]], "base", 0.7),
      tone(poly([[13.6, 4.4], [15.4, 3.6], [21.2, 7.4], [19.2, 11.8], [16.8, 10.6], [16.8, 20.6], [13.6, 20.6]], "shade")),
      rect(7.2, 12, 9.6, 2.2, 0, "accent"),
      circle(12, 3.4, 3.2, "knock"),
    ],
  },
  {
    name: "cap",
    tags: ["hat", "clothes", "avatar", "accessory", "wear"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#F4F7FB" },
    layers: [circle(11, 14.6, 8.4, "base", -90), rect(2.6, 13.4, 16.8, 3, 1.2), tone(bar(11, 7, 11, 14.6, 0.8, "shade")), bar(12.4, 15.6, 20.6, 16.6, 3.2, "shade"), circle(11, 6.2, 1.3, "accent"), circle(7.4, 10.6, 1.4, "light")],
  },
  {
    name: "helmet",
    tags: ["armor", "knight", "defense", "gear"],
    colors: { base: "#B9C3CE", shade: "#8A96A3", light: "#EEF2F6", accent: "#E9475A" },
    layers: [bar(10.4, 3.2, 16.4, 2.8, 2.6, "accent"), circle(12, 12, 8, "base", -90), rect(4, 11.6, 16, 9.4, 2.4), tone(rect(14.4, 5, 5.6, 16, 2.4, "shade")), bar(7.4, 13, 16.6, 13, 1.6, "knock"), bar(12, 13, 12, 18.4, 1.4, "knock"), circle(8, 8.4, 1.3, "light")],
  },
  {
    name: "boot",
    tags: ["speed", "shoes", "walk", "gear", "wear"],
    colors: { base: "#A8693A", shade: "#7E4D22", light: "#D69A5E", accent: "#3A2A1E" },
    layers: [rect(5.6, 3.4, 8, 15, 1.6), rect(5.6, 13, 15.4, 7.6, 2.4), tone(rect(14.6, 13.6, 6.4, 5, 2.4, "shade")), rect(5, 18.6, 16.4, 2.6, 1, "accent"), rect(5.2, 3.4, 8.8, 3, 1, "light")],
    raster: [
      poly([[6, 3.4], [13.6, 3.4], [13.6, 12.6], [19.4, 14], [21, 16.4], [21, 20.6], [5.4, 20.6], [5.4, 13]], "base", 0.8),
      tone(poly([[13.6, 12.6], [19.4, 14], [21, 16.4], [21, 18.8], [13.6, 18.8]], "shade", 0.4)),
      rect(5, 18.6, 16.4, 2.6, 1, "accent"),
      rect(5.2, 3.4, 8.8, 3, 1, "light"),
    ],
  },
  {
    name: "piggy-bank",
    tags: ["savings", "bank", "money", "deposit"],
    colors: { base: "#F49AB8", shade: "#D56F94", light: "#FFD3E2", accent: "#7E2F4F" },
    layers: [rect(6, 17, 3, 4.2, 1, "shade"), rect(13.6, 17, 3, 4.2, 1, "shade"), diamond(8.6, 7, 2.6, 0.5, "shade"), rect(3, 7.2, 16.6, 12.4, 6.2), circle(19.2, 12.6, 2.8), rect(9.4, 6.8, 5, 1.4, 0.7, "accent"), circle(14.8, 11, 1, "accent"), circle(6.8, 10.6, 1.3, "light")],
  },
  {
    name: "credit-card",
    tags: ["card", "pay", "purchase", "premium", "robux"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#A9C6FF", accent: "#F2C14E" },
    layers: [rect(2.6, 5.2, 18.8, 13.6, 2.2), tone(rect(2.6, 14.6, 18.8, 4.2, 2.2, "shade")), rect(5.2, 8.4, 4.4, 3.4, 0.8, "accent"), rect(5.2, 14.4, 7.6, 1.4, 0.7, "light"), circle(17.4, 14.8, 1.6, "accent")],
  },
  {
    name: "gold-bar",
    tags: ["gold", "ingot", "treasure", "wealth", "premium"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#9A5E12" },
    layers: [rect(4.6, 6.4, 14.8, 5, 1, "light"), rect(2.6, 11, 18.8, 7.6, 1.2), tone(rect(15.4, 11, 6, 7.6, 1.2, "shade")), rect(8.8, 13.4, 6.4, 2.6, 0.8, "accent")],
    raster: [
      poly([[7.2, 6.2], [16.8, 6.2], [19.6, 11], [4.4, 11]], "light", 0.6),
      poly([[4.4, 11], [19.6, 11], [21.4, 18.6], [2.6, 18.6]], "base", 0.6),
      tone(poly([[15.6, 11], [19.6, 11], [21.4, 18.6], [16.4, 18.6]], "shade", 0.3)),
      rect(8.8, 13.4, 6.4, 2.6, 0.8, "accent"),
    ],
  },
  {
    name: "target",
    tags: ["aim", "goal", "mission", "objective", "bullseye"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#F4F7FB", accent: "#F2C14E" },
    layers: [circle(12, 12, 9.6), tone(circle(12, 12, 9.6, "shade", 90)), circle(12, 12, 7, "light"), circle(12, 12, 4.6), circle(12, 12, 2.2, "accent")],
  },
  {
    name: "bandage",
    tags: ["heal", "health", "medkit", "first aid", "repair"],
    colors: { base: "#F4C69B", shade: "#C98F5E", light: "#FFF1E2", accent: "#C98F5E" },
    layers: [bar(5.4, 18.6, 18.6, 5.4, 6.4), bar(10, 14, 14, 10, 6.4, "light"), circle(6.3, 16.3, 0.7, "shade"), circle(7.7, 17.7, 0.7, "shade"), circle(16.3, 6.3, 0.7, "shade"), circle(17.7, 7.7, 0.7, "shade")],
    raster: [
      bar(5.4, 18.6, 18.6, 5.4, 6.4),
      poly([[11.7, 7.47], [16.53, 12.3], [12.3, 16.53], [7.47, 11.7]], "light", 0.5),
      circle(6.3, 16.3, 0.7, "shade"),
      circle(7.7, 17.7, 0.7, "shade"),
      circle(16.3, 6.3, 0.7, "shade"),
      circle(17.7, 7.7, 0.7, "shade"),
    ],
  },
  {
    name: "thumbs-up",
    tags: ["like", "rate", "approve", "good", "vote"],
    colors: { base: "#F6C945", shade: "#D9A21E", light: "#FFF2B3", accent: "#4F7FD9" },
    layers: [rect(3, 10.6, 4.8, 10, 1.2, "accent"), bar(10.8, 11.6, 12.4, 4.2, 3.8), rect(8.4, 10.4, 11.2, 10.6, 2.6), tone(bar(15.4, 13.8, 19, 13.8, 0.9, "shade")), tone(bar(15.4, 17.2, 19, 17.2, 0.9, "shade")), circle(11.4, 5.6, 1, "light")],
  },
  {
    name: "broken-heart",
    tags: ["lose", "life lost", "breakup", "damage", "unlike"],
    colors: { base: "#C9435F", shade: "#93283F", light: "#F29AAE", accent: "#6E1A2E" },
    layers: [circle(8.1, 9.4, 4.9), circle(15.9, 9.4, 4.9), diamond(12, 12.6, 8.1, 1.4), tone(circle(15.9, 9.4, 4.9, "shade", 0)), circle(7.6, 8.4, 1.5, "light"), bar(12.4, 6.2, 10.4, 10.8, 1.3, "knock"), bar(10.4, 10.8, 13.6, 14.2, 1.3, "knock"), bar(13.6, 14.2, 11.8, 19.6, 1.3, "knock")],
  },
  {
    name: "megaphone",
    tags: ["announce", "news", "shout", "event", "broadcast"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#F4F7FB" },
    layers: [rect(2.8, 9.2, 4, 5.6, 1, "shade"), rect(6, 8.4, 9.6, 7.2, 1.4), rect(15, 4.4, 3.6, 15.2, 1.8, "accent"), bar(9.4, 15.6, 8.6, 19.6, 2.4, "shade"), circle(9, 10.4, 1, "light")],
    raster: [
      rect(2.8, 9.2, 4, 5.6, 1, "shade"),
      bar(9.4, 15, 8.6, 19.6, 2.4, "shade"),
      poly([[6, 9], [17.6, 3.8], [17.6, 20.2], [6, 15]], "base", 0.6),
      tone(poly([[6, 12], [17.6, 12], [17.6, 20.2], [6, 15]], "shade")),
      rect(16.4, 3.6, 3.6, 16.8, 1.8, "accent"),
      poly([[7.4, 9.6], [12, 7.4], [12, 8.8], [7.4, 10.8]], "light", 0.3),
    ],
  },
  {
    name: "lightbulb",
    tags: ["idea", "hint", "tip", "tutorial", "light"],
    colors: { base: "#F6D04D", shade: "#D9A21E", light: "#FFF6CF", accent: "#8A96A3" },
    layers: [circle(12, 9.4, 7), rect(8.6, 12.4, 6.8, 4.4, 1.4), tone(circle(12, 9.4, 7, "shade", 0)), rect(8.6, 16.4, 6.8, 1.9, 0.8, "accent"), rect(9.2, 18.5, 5.6, 1.9, 0.8, "accent"), circle(12, 21, 1.2, "accent"), circle(9.4, 7.4, 1.8, "light")],
  },
  {
    name: "magnet",
    tags: ["collect", "attract", "pull", "loot", "powerup"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#E8ECF1" },
    layers: [circle(12, 11, 8.4, "base", -90), circle(12, 11, 3.8, "knock", -90), rect(3.6, 11, 4.6, 5.8), rect(15.8, 11, 4.6, 5.8), rect(3.6, 16.4, 4.6, 4.4, 0.8, "accent"), rect(15.8, 16.4, 4.6, 4.4, 0.8, "accent"), tone(rect(15.8, 5, 4.6, 11.8, 0, "shade")), circle(7.4, 7.6, 1.3, "light")],
  },
  {
    name: "map",
    tags: ["world", "travel", "quest", "explore", "treasure"],
    colors: { base: "#EFE3C8", shade: "#CDB98F", light: "#9BD08F", accent: "#E9475A" },
    layers: [rect(3, 4.6, 18, 15, 1), rect(9, 4.6, 6, 15, 0, "shade"), circle(6.2, 9, 1.8, "light"), bar(15.4, 13.4, 18.6, 16.6, 1.6, "accent"), bar(18.6, 13.4, 15.4, 16.6, 1.6, "accent")],
    raster: [
      poly([[3, 6], [9, 4], [15, 6], [21, 4], [21, 18], [15, 20], [9, 18], [3, 20]], "base", 0.5),
      poly([[9, 4], [15, 6], [15, 20], [9, 18]], "shade"),
      poly([[4.4, 8], [7.6, 7], [8, 10.4], [5, 11.6]], "light", 0.6),
      bar(9.4, 9.4, 11.6, 11.2, 1, "accent"),
      bar(12.4, 12.4, 14.2, 13.6, 1, "accent"),
      bar(15.4, 13.4, 18.6, 16.6, 1.6, "accent"),
      bar(18.6, 13.4, 15.4, 16.6, 1.6, "accent"),
    ],
  },
  {
    name: "castle",
    tags: ["kingdom", "base", "fortress", "clan", "guild"],
    colors: { base: "#B9C3CE", shade: "#8A96A3", light: "#EEF2F6", accent: "#5C3818" },
    layers: [rect(5, 10, 14, 11, 0.6), rect(2.6, 5.6, 5.4, 15.4, 0.6), rect(16, 5.6, 5.4, 15.4, 0.6), rect(4.4, 5.6, 1.8, 1.8, 0, "knock"), rect(17.8, 5.6, 1.8, 1.8, 0, "knock"), rect(11.1, 10, 1.8, 1.8, 0, "knock"), tone(rect(16, 5.6, 5.4, 15.4, 0.6, "shade")), rect(9.6, 14.6, 4.8, 6.4, 2.4, "accent")],
    raster: [
      rect(5, 10, 14, 11, 0.6),
      rect(2.6, 5.6, 5.4, 15.4, 0.6),
      rect(16, 5.6, 5.4, 15.4, 0.6),
      tone(rect(16, 5.6, 5.4, 15.4, 0.6, "shade")),
      rect(4.4, 5.6, 1.8, 1.8, 0, "knock"),
      rect(17.8, 5.6, 1.8, 1.8, 0, "knock"),
      rect(8.2, 10, 1.8, 1.8, 0, "knock"),
      rect(14, 10, 1.8, 1.8, 0, "knock"),
      rect(9.6, 14.6, 4.8, 6.4, 2.4, "accent"),
      rect(4.2, 10.4, 2, 3, 1, "accent"),
      rect(17.8, 10.4, 2, 3, 1, "accent"),
      bar(5.3, 5.6, 5.3, 2.4, 0.8, "accent"),
      poly([[5.6, 2.2], [9, 3.2], [5.6, 4.4]], "light", 0.2),
    ],
  },
  {
    name: "balloon",
    tags: ["party", "event", "birthday", "float", "celebrate"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#8E9DAB" },
    layers: [bar(12, 18, 12.8, 21.8, 0.8, "accent"), diamond(12, 17.2, 1.6, 0.3, "shade"), circle(12, 9.6, 7.4), tone(circle(12, 9.6, 7.4, "shade", 0)), circle(9, 6.6, 1.8, "light")],
    raster: [
      bar(12, 18, 12.4, 19.6, 0.8, "accent"),
      bar(12.4, 19.6, 11.6, 21.6, 0.8, "accent"),
      poly([[10.6, 18.6], [13.4, 18.6], [12, 16.4]], "shade", 0.3),
      poly(BALLOON),
      tone({ ...poly(BALLOON, "shade"), half: 0 }),
      circle(9, 6.6, 1.8, "light"),
    ],
  },
  {
    name: "lantern",
    tags: ["light", "night", "dungeon", "torch", "glow"],
    colors: { base: "#FFC857", shade: "#E08A1E", light: "#FFF3C4", accent: "#4A5160" },
    layers: [rect(7, 6.4, 10, 12.6, 2.4), circle(12, 13, 2.6, "light"), bar(9.6, 7, 9.6, 18.6, 1, "accent"), bar(14.4, 7, 14.4, 18.6, 1, "accent"), rect(6, 4.6, 12, 2.6, 1, "accent"), rect(6, 18.4, 12, 2.6, 1, "accent"), circle(12, 3.2, 1.8, "accent"), circle(12, 3.2, 0.8, "knock")],
    raster: [
      rect(7, 6.4, 10, 12.6, 2.4),
      tone(rect(14.4, 6.4, 2.6, 12.6, 0, "shade")),
      poly(eggPts(12, 13.2, 2.2, 3.6, 2.2), "light", 0.2),
      bar(9.6, 7, 9.6, 18.6, 1, "accent"),
      bar(14.4, 7, 14.4, 18.6, 1, "accent"),
      rect(6, 4.6, 12, 2.6, 1, "accent"),
      rect(6, 18.4, 12, 2.6, 1, "accent"),
      circle(12, 3.2, 1.8, "accent"),
      circle(12, 3.2, 0.8, "knock"),
    ],
  },
  {
    name: "ball",
    tags: ["soccer", "football", "sport", "kick", "goal"],
    colors: { base: "#EEF2F6", shade: "#BFC9D4", light: "#FFFFFF", accent: "#2C313C" },
    layers: [circle(12, 12, 9.4), tone(circle(12, 12, 9.4, "shade", 0)), diamond(12, 12, 3, 0.4, "accent"), circle(12, 4.6, 1.8, "accent"), circle(5.2, 14.6, 1.8, "accent"), circle(18.8, 14.6, 1.8, "accent")],
    raster: [
      circle(12, 12, 9.4),
      tone(circle(12, 12, 9.4, "shade", 0)),
      poly(ngonPts(12, 12, 3.4, 5), "accent", 0.3),
      // Rim patches: pentagons pointing at the centre, their outer corners pulled in to the ball's edge.
      ...BALL_PATCHES.map((t) =>
        poly(
          ngonPts(12 + 8.6 * Math.cos(t), 12 + 8.6 * Math.sin(t), 3, 5, (t * 180) / Math.PI + 180).map(([x, y]) => {
            const r = Math.hypot(x - 12, y - 12);
            const k = r > 9 ? 9 / r : 1;
            return [round3(12 + (x - 12) * k), round3(12 + (y - 12) * k)] as [number, number];
          }),
          "accent",
        ),
      ),
    ],
  },
  {
    name: "fish",
    tags: ["fishing", "catch", "sea", "food", "pet"],
    colors: { base: "#3EA7F0", shade: "#1F74C2", light: "#BDE6FF", accent: "#223047" },
    layers: [diamond(19.2, 12, 3.8, 0.6, "shade"), diamond(11.6, 7, 2.6, 0.4, "shade"), rect(3, 6.8, 14.4, 10.4, 5.2), tone(rect(4.6, 13.6, 11.6, 3.2, 1.6, "light")), circle(7.6, 10.8, 1.6, "light"), circle(7.4, 10.8, 0.8, "accent")],
    raster: [
      poly([[15.4, 12], [21.4, 6.6], [20.2, 12], [21.4, 17.4]], "shade", 0.6),
      poly([[8, 7.6], [11.4, 4.2], [15, 5.4], [14.4, 8]], "shade", 0.5),
      poly(eggPts(10, 12, 7.2, 5.4, 5.4), "base", 0.2),
      tone(rect(5, 13.8, 10.6, 2.8, 1.4, "light")),
      circle(7.2, 10.8, 1.6, "light"),
      circle(7, 10.8, 0.8, "accent"),
      bar(11.4, 9.2, 11.4, 14.8, 0.7, "shade"),
    ],
  },
  // Stage 2 (ADR-034).
  {
    name: "compass",
    tags: ["navigate", "explore", "direction", "quest"],
    colors: { base: "#F2B33D", shade: "#3A5A9E", light: "#F4F7FB", accent: "#E9475A" },
    layers: [circle(12, 12, 9.4), circle(12, 12, 7.2, "light"), diamond(12, 8.8, 3.6, 0.3, "accent", -90), diamond(12, 15.2, 3.6, 0.3, "shade", 90), circle(12, 12, 1.4)],
    raster: [
      circle(12, 12, 9.4),
      circle(12, 12, 7.2, "light"),
      poly([[12, 5.2], [14.2, 12], [9.8, 12]], "accent", 0.3),
      poly([[12, 18.8], [14.2, 12], [9.8, 12]], "shade", 0.3),
      circle(12, 12, 1.4),
      circle(12, 3.6, 1.2),
    ],
  },
  {
    name: "binoculars",
    tags: ["scout", "look", "explore", "spectate", "zoom"],
    colors: { base: "#4A6FB5", shade: "#2F4F8A", light: "#BDE6FF", accent: "#C9D3DE" },
    layers: [rect(2.6, 6.6, 8.4, 14, 3.6), rect(13, 6.6, 8.4, 14, 3.6), rect(9.6, 8.4, 4.8, 5.4, 1.2, "accent"), tone(rect(2.6, 6.6, 8.4, 4, 2, "shade")), tone(rect(13, 6.6, 8.4, 4, 2, "shade")), circle(6.8, 16.4, 2.8, "light"), circle(17.2, 16.4, 2.8, "light")],
  },
  {
    name: "safe",
    tags: ["vault", "bank", "storage", "secure", "savings"],
    colors: { base: "#8A96A3", shade: "#5E6A78", light: "#C9D3DE", accent: "#F2B33D" },
    layers: [rect(5, 18.4, 3, 3, 0.6, "shade"), rect(16, 18.4, 3, 3, 0.6, "shade"), rect(3, 3.4, 18, 16, 2.4), tone(rect(5.4, 5.8, 13.2, 11.2, 1.4, "shade")), circle(11, 11.4, 3.8, "light"), circle(11, 11.4, 1.4, "shade"), bar(16.6, 8.8, 16.6, 14, 1.6, "accent")],
  },
  {
    name: "feather",
    tags: ["quill", "light", "write", "jump", "float"],
    colors: { base: "#E3EBF5", shade: "#B9C8DC", light: "#FFFFFF", accent: "#8E9DAB" },
    layers: [bar(7.6, 16.4, 17.6, 6.4, 6.4), tone(bar(9.6, 16, 17.4, 8.2, 2.4, "shade")), bar(3.8, 20.2, 17.6, 6.4, 1.1, "accent")],
    raster: [
      poly(lensPts([5.4, 18.6], [20.2, 3.8], 4.6), "base", 0.2),
      tone(poly(lensPts([5.4, 18.6], [20.2, 3.8], 4.6, 1), "shade", 0.2)),
      bar(11.6, 12.4, 13.6, 15.6, 0.8, "knock"),
      bar(3.6, 20.4, 18.6, 5.4, 1.1, "accent"),
    ],
  },
  {
    name: "ice",
    iso: true,
    tags: ["ice cube", "frozen", "freeze", "cold", "block"],
    colors: { base: "#8FD3F4", shade: "#5FAFDB", light: "#DDF4FF", accent: "#FFFFFF" },
    layers: [rect(4, 4, 16, 16, 3.4), rect(4, 4, 16, 5, 2.4, "light"), rect(7, 11, 3, 6, 1.5, "accent")],
    raster: [
      poly([ICE.T, ICE.R, ICE.C, ICE.L], "light", 1.2),
      poly([ICE.L, ICE.C, ICE.B, ICE.LB], "base", 1.2),
      poly([ICE.C, ICE.R, ICE.RB, ICE.B], "shade", 1.2),
      poly(faceQuad(ICE.L, sub(ICE.C, ICE.L), sub(ICE.LB, ICE.L), 0.18, 0.32, 0.18, 0.62), "accent", 0.3),
      poly(faceQuad(ICE.L, sub(ICE.T, ICE.L), sub(ICE.C, ICE.L), 0.3, 0.75, 0.22, 0.36), "accent", 0.3),
    ],
  },
  {
    name: "party-popper",
    tags: ["party", "celebrate", "event", "confetti", "win"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#4FC3F7", accent: "#E9475A" },
    layers: [bar(4.4, 19.6, 11.6, 12.4, 5.4), bar(5.8, 15.4, 8.6, 18.2, 1.4, "accent"), bar(8.4, 12.8, 11.2, 15.6, 1.4, "accent"), circle(17.6, 5.4, 1.5, "light"), rect(12.6, 3, 2.2, 3.6, 0.8, "accent"), circle(19.4, 11.4, 1.3, "accent"), rect(16.4, 8.6, 3.2, 2, 0.8, "light")],
    raster: [
      poly([[3, 21], [8.4, 9.6], [14.4, 15.6]], "base", 0.6),
      tone(poly([[3, 21], [11.4, 12.6], [14.4, 15.6]], "shade", 0.6)),
      bar(5.2, 16.2, 7.8, 18.8, 1.3, "accent"),
      bar(7.4, 12.6, 11.4, 16.6, 1.3, "accent"),
      poly([[8.4, 9.6], [14.4, 15.6], [13.2, 9.8]], "light", 0.6),
      circle(17.6, 5.4, 1.5, "light"),
      rect(12.6, 2.8, 2.2, 3.6, 0.8, "accent"),
      circle(19.6, 11.6, 1.3, "accent"),
      rect(16.4, 8.4, 3.4, 2, 0.8, "light"),
      circle(8.2, 4.6, 1.1, "base"),
    ],
  },
  {
    name: "joystick",
    tags: ["arcade", "controller", "minigame", "play", "retro"],
    colors: { base: "#5B6CB0", shade: "#3E4C8A", light: "#C9D3DE", accent: "#E9475A" },
    layers: [rect(3.6, 14, 16.8, 7.4, 2.4), tone(rect(3.6, 17.8, 16.8, 3.6, 1.6, "shade")), bar(12, 15.4, 12, 8.6, 2.2, "light"), circle(12, 6.6, 3.8, "accent"), circle(17.2, 16, 1.3, "accent"), circle(10.6, 5.2, 1, "light")],
  },
  {
    name: "log",
    tags: ["wood", "timber", "lumber", "resource", "material"],
    colors: { base: "#A8693A", shade: "#7E4D22", light: "#E3B07A", accent: "#5C3818" },
    layers: [rect(2.6, 7.6, 15.4, 9.8, 4.9), circle(17.2, 12.5, 4.9, "light"), circle(17.2, 12.5, 3, "shade"), circle(17.2, 12.5, 1.4, "light"), bar(5.4, 10.4, 10.6, 10.4, 0.9, "accent"), bar(7.6, 14.4, 13, 14.4, 0.9, "accent")],
  },
  {
    name: "sparkles",
    tags: ["shiny", "magic", "new", "rare", "special"],
    colors: { base: "#F6D04D", shade: "#E0A82E", light: "#FFF6CF", accent: "#FFFFFF" },
    layers: [diamond(9.6, 13.4, 7.6, 1.2), rect(6.6, 10.4, 6, 6, 0), diamond(18, 6, 3, 0.4), diamond(18, 18, 2.4, 0.3), circle(9.6, 13.4, 1.6, "light")],
    raster: [
      poly(starPts(9.6, 13.4, 8, 2.4, 4), "base", 0.5),
      tone(poly([[9.6, 13.4], ...starPts(9.6, 13.4, 8, 2.4, 4).slice(2, 5)], "shade", 0.5)),
      poly(starPts(18, 6, 3.8, 1.1, 4), "base", 0.3),
      poly(starPts(18.2, 18, 2.8, 0.8, 4), "base", 0.3),
      circle(9.6, 13.4, 1.4, "light"),
    ],
  },
  {
    name: "bone",
    tags: ["pet", "dog", "treat", "fossil", "skeleton"],
    colors: { base: "#F1EAD8", shade: "#CFC2A3", light: "#FFFFFF", accent: "#CFC2A3" },
    layers: [bar(6.6, 17.4, 17.4, 6.6, 3.8), circle(4.8, 16.4, 2.8), circle(7.6, 19.2, 2.8), circle(16.4, 4.8, 2.8), circle(19.2, 7.6, 2.8), tone(circle(7.6, 19.2, 2.8, "shade", 90)), tone(circle(19.2, 7.6, 2.8, "shade", 0))],
  },
  {
    name: "explosion",
    tags: ["boom", "blast", "damage", "crit", "impact"],
    colors: { base: "#F28C28", shade: "#D9531E", light: "#FFE066", accent: "#E9475A" },
    layers: [diamond(12, 12, 10.4, 1), rect(4.6, 4.6, 14.8, 14.8, 1.6), circle(12, 12, 5.6, "light"), circle(10.6, 10.6, 1.6, "accent")],
    raster: [
      poly(starPts(12, 12.4, 10.2, 5.6, 9), "base", 0.5),
      tone(poly(starPts(12, 12.4, 10.2, 5.6, 9).filter((_p, i) => i >= 9).concat([[12, 12.4]]), "shade", 0.5)),
      poly(starPts(12, 12.4, 6, 3.4, 7), "light", 0.4),
      circle(12, 12.4, 1.8, "accent"),
    ],
  },
  {
    name: "palette",
    tags: ["paint", "color", "art", "customize", "skin"],
    colors: { base: "#E3B07A", shade: "#5FAF5A", light: "#4F7FD9", accent: "#E9475A" },
    layers: [circle(11, 12, 9.2), circle(16.6, 15.8, 4.6), circle(16.6, 15.8, 2.2, "knock"), circle(6.8, 9.6, 1.9, "accent"), circle(11.4, 6.6, 1.9, "light"), circle(16.2, 8.6, 1.9, "shade"), circle(7.2, 15, 1.9, "accent")],
  },
  {
    name: "hard-hat",
    tags: ["build", "builder", "construction", "work", "tycoon"],
    colors: { base: "#F6C945", shade: "#D9A21E", light: "#FFF2B3", accent: "#E8A317" },
    layers: [circle(12, 15, 8.2, "base", -90), rect(2.6, 14.4, 18.8, 3.4, 1.7), tone(rect(2.6, 16, 18.8, 1.8, 0.9, "shade")), bar(12, 7.4, 12, 14.4, 2.6, "accent"), circle(8.2, 11, 1.3, "light")],
  },
  {
    name: "flower",
    tags: ["plant", "garden", "nature", "bloom", "grow"],
    colors: { base: "#F07FB0", shade: "#C9578A", light: "#FFD3E6", accent: "#F6C945" },
    layers: [
      ...[0, 1, 2, 3, 4].map((i) => {
        const t = ((-90 + 72 * i) * Math.PI) / 180;
        return circle(round3(12 + 5.4 * Math.cos(t)), round3(12.4 + 5.4 * Math.sin(t)), 4.2);
      }),
      circle(12, 12.4, 3.4, "accent"),
      tone(circle(12, 12.4, 3.4, "shade", 90)),
      circle(7.6, 7.6, 1.2, "light"),
    ],
  },
  {
    name: "leaf",
    tags: ["nature", "plant", "eco", "grow", "herb"],
    colors: { base: "#5FAF5A", shade: "#3D7E3A", light: "#A7DDA2", accent: "#2F6B2C" },
    layers: [bar(7.4, 16.6, 16.8, 7.2, 7.6), tone(bar(9.4, 16.6, 17, 9, 3, "shade")), bar(3.6, 20.4, 15.6, 8.4, 1.2, "accent"), circle(9.6, 9.6, 1.3, "light")],
    raster: [
      poly(lensPts([5, 19], [20.6, 3.4], 5.8), "base", 0.3),
      tone(poly(lensPts([5, 19], [20.6, 3.4], 5.8, 1), "shade", 0.3)),
      bar(3.4, 20.6, 16.4, 7.6, 1.1, "accent"),
      bar(9.6, 14.4, 8.4, 10.4, 0.8, "accent"),
      bar(13, 11, 12.2, 7.4, 0.8, "accent"),
      bar(10.4, 13.6, 14.4, 14.8, 0.8, "accent"),
      poly(lensPts([8.6, 9.4], [12.4, 5.6], 0.9), "light"),
    ],
  },
  {
    name: "cactus",
    tags: ["desert", "plant", "spike", "western", "dry"],
    colors: { base: "#5FAF5A", shade: "#3D7E3A", light: "#A7DDA2", accent: "#C9784A" },
    layers: [bar(5.8, 7.6, 5.8, 12.2, 2.8), bar(5.8, 12.2, 9.6, 12.2, 2.8), bar(18.2, 6, 18.2, 10.4, 2.8), bar(14.4, 10.4, 18.2, 10.4, 2.8), rect(9.2, 3.2, 5.6, 15.4, 2.8), tone(rect(12.6, 3.4, 2.2, 15, 1.1, "shade")), rect(6.6, 16.6, 10.8, 5, 1.2, "accent"), circle(10.8, 6, 0.9, "light")],
  },
  {
    name: "paint-brush",
    tags: ["paint", "art", "draw", "customize", "color"],
    colors: { base: "#A8693A", shade: "#7E4D22", light: "#C9D3DE", accent: "#4F7FD9" },
    layers: [bar(13.4, 13.4, 20.2, 20.2, 2.6), bar(10.6, 10.6, 13.6, 13.6, 3.4, "light"), bar(4.4, 4.4, 10, 10, 4, "accent")],
    raster: [
      bar(13.4, 13.4, 20.2, 20.2, 2.6),
      tone(bar(14.6, 13.8, 20.4, 19.6, 1, "shade")),
      bar(10.6, 10.6, 13.6, 13.6, 3.4, "light"),
      poly([[9, 11.4], [11.4, 9], [8.2, 4.4], [3.2, 3], [4.6, 8]], "accent", 0.8),
    ],
  },
  {
    name: "pants",
    tags: ["clothes", "jeans", "outfit", "avatar", "wear"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#A9C6FF", accent: "#C47F1A" },
    layers: [rect(5, 3.6, 14, 6, 1), bar(7.2, 8, 6.8, 19.2, 4.6), bar(16.8, 8, 17.2, 19.2, 4.6), tone(bar(16.8, 8, 17.2, 19.2, 1.6, "shade")), rect(5, 3.6, 14, 2.6, 0.8, "shade"), circle(12, 4.9, 0.9, "accent")],
    raster: [
      poly([[5, 3.6], [19, 3.6], [20.4, 20.8], [14, 20.8], [12, 10.4], [10, 20.8], [3.6, 20.8]], "base", 0.6),
      tone(poly([[14.6, 6.2], [19, 6.2], [20.4, 20.8], [17.4, 20.8]], "shade", 0.4)),
      rect(5, 3.6, 14, 2.6, 0.8, "shade"),
      circle(12, 4.9, 0.9, "accent"),
      bar(12, 6.6, 12, 9.6, 0.8, "shade"),
      bar(6.8, 8.4, 9.4, 8.4, 0.8, "light"),
    ],
  },
  {
    name: "anchor",
    tags: ["ship", "sea", "dock", "boat", "harbor"],
    colors: { base: "#8D99A6", shade: "#5E6A78", light: "#C9D3DE", accent: "#C47F1A" },
    layers: [circle(12, 5, 3), circle(12, 5, 1.2, "knock"), circle(12, 12.4, 8, "base", 90), circle(12, 12.4, 5.6, "knock", 90), bar(12, 7.4, 12, 19.6, 2.6), bar(6.8, 9.6, 17.2, 9.6, 2.6, "accent"), diamond(5, 13.4, 2.6, 0.3), diamond(19, 13.4, 2.6, 0.3)],
  },
  {
    name: "teddy",
    tags: ["bear", "toy", "pet", "plush", "cute"],
    colors: { base: "#B5753A", shade: "#7E4D22", light: "#E3B07A", accent: "#3A2A1E" },
    layers: [circle(5.8, 6.6, 3.4), circle(18.2, 6.6, 3.4), circle(12, 13.2, 8.4), circle(12, 16.2, 3.6, "light"), circle(12, 15.2, 1.3, "accent"), circle(8.8, 11.6, 1.2, "accent"), circle(15.2, 11.6, 1.2, "accent")],
    raster: [
      circle(5.8, 6.6, 3.4),
      circle(18.2, 6.6, 3.4),
      circle(5.8, 6.6, 1.6, "light"),
      circle(18.2, 6.6, 1.6, "light"),
      circle(12, 13.2, 8.4),
      tone(circle(12, 13.2, 8.4, "shade", 90)),
      circle(12, 16.2, 3.6, "light"),
      circle(12, 15.2, 1.3, "accent"),
      circle(8.8, 11.6, 1.2, "accent"),
      circle(15.2, 11.6, 1.2, "accent"),
    ],
  },
  {
    name: "wallet",
    tags: ["money", "pay", "funds", "balance", "currency"],
    colors: { base: "#8A5A2B", shade: "#5C3818", light: "#C98B4E", accent: "#F2B33D" },
    layers: [rect(5, 3.6, 12, 5, 0.8, "light"), rect(3, 6.4, 18, 14, 2.6), tone(rect(3, 6.4, 18, 3.4, 1.7, "shade")), rect(13.6, 11, 7.4, 5.4, 1.8, "shade"), circle(16.6, 13.7, 1.3, "accent"), bar(5.2, 17.8, 11.4, 17.8, 0.7, "light")],
  },
  {
    name: "battery",
    tags: ["energy", "charge", "power", "stamina", "fuel"],
    colors: { base: "#C9D3DE", shade: "#8A96A3", light: "#FFFFFF", accent: "#5FAF5A" },
    layers: [rect(2.8, 6.8, 16.6, 10.4, 2.4), rect(19, 9.6, 2.6, 4.8, 0.8, "shade"), rect(4.8, 8.8, 8.8, 6.4, 1, "accent"), tone(rect(2.8, 14.8, 16.6, 2.4, 1.2, "shade")), bar(5.6, 9.8, 8.6, 9.8, 0.8, "light")],
  },
  {
    name: "watch",
    tags: ["time", "timer", "clock", "wrist", "speedrun"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#F4F7FB", accent: "#8A5A2B" },
    layers: [rect(8.4, 2.4, 7.2, 19.2, 2, "accent"), circle(12, 12, 7), rect(18.4, 10.8, 2.2, 2.4, 0.6), circle(12, 12, 5.2, "light"), bar(12, 12, 12, 8.6, 1.3, "shade"), bar(12, 12, 14.6, 13.4, 1.3, "shade")],
  },
  {
    name: "tornado",
    tags: ["wind", "storm", "spin", "weather", "disaster"],
    colors: { base: "#9FB4C8", shade: "#6F87A0", light: "#DDE8F2", accent: "#6F87A0" },
    layers: [bar(3.6, 4.6, 20.4, 4.6, 3.4), bar(5.8, 9, 18.2, 9, 3.2), bar(7.8, 13.2, 16, 13.2, 3), bar(9.8, 17, 14, 17, 2.6), bar(11.8, 20.4, 12.6, 20.4, 2), tone(bar(13, 4.6, 20.4, 4.6, 1.2, "shade")), bar(5, 4, 11, 4, 1, "light")],
  },
  {
    name: "ghost",
    tags: ["spooky", "halloween", "spirit", "haunt", "invisible"],
    colors: { base: "#E3EBF5", shade: "#B9C8DC", light: "#FFFFFF", accent: "#2C313C" },
    layers: [circle(12, 10.2, 7.6), rect(4.4, 10.2, 15.2, 9.2, 0), circle(6.9, 19.4, 2.5), circle(12, 19.4, 2.5), circle(17.1, 19.4, 2.5), tone(rect(14.6, 6, 5, 13.4, 2.5, "shade")), circle(9.4, 10.6, 1.4, "accent"), circle(14.6, 10.6, 1.4, "accent")],
  },
  {
    name: "dna",
    tags: ["mutation", "evolve", "gene", "science", "upgrade"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#A9C6FF", accent: "#E9475A" },
    layers: [bar(7.4, 3, 16.6, 12, 2.4), bar(16.6, 12, 7.4, 21, 2.4), bar(16.6, 3, 7.4, 12, 2.4, "accent"), bar(7.4, 12, 16.6, 21, 2.4, "accent"), bar(9.4, 7.4, 14.6, 7.4, 1.4, "light"), bar(9.4, 16.6, 14.6, 16.6, 1.4, "light")],
    raster: [
      ...[5.25, 7.5, 9.75, 14.25, 16.5, 18.75].map((y) => {
        const x = Math.abs(4.6 * Math.sin(((y - 3) / 18) * 2 * Math.PI)) - 0.6;
        return bar(round3(12 - x), y, round3(12 + x), y, 1.3, "light");
      }),
      ...HELIX(-1, "accent"),
      ...HELIX(1, "base"),
    ],
  },
  {
    name: "crystal-ball",
    tags: ["magic", "fortune", "predict", "orb", "mystic"],
    colors: { base: "#8E5BD9", shade: "#5E3A9E", light: "#E6D6FF", accent: "#B98348" },
    layers: [rect(6.4, 17, 11.2, 4.6, 1.4, "accent"), rect(8.2, 15.6, 7.6, 2.4, 0.8, "accent"), circle(12, 10.2, 8), tone(circle(12, 10.2, 8, "shade", 0)), circle(9, 7.2, 2, "light"), circle(13.6, 12.4, 0.9, "light")],
  },
  {
    name: "signpost",
    tags: ["direction", "sign", "travel", "quest", "info"],
    colors: { base: "#C98B4E", shade: "#8A5A2B", light: "#E3B07A", accent: "#7E4D22" },
    layers: [rect(10.8, 8, 2.4, 13.6, 0.8, "accent"), rect(3, 4.6, 14.4, 7.6, 1.2), diamond(17.4, 8.4, 3.8, 0.4), tone(rect(3, 10.2, 14.4, 2, 0.8, "shade")), bar(5.6, 7.6, 12.6, 7.6, 1, "shade"), rect(5.8, 13.6, 12.4, 5, 1, "light")],
    raster: [
      rect(10.8, 8, 2.4, 13.6, 0.8, "accent"),
      poly([[3, 4.6], [17.4, 4.6], [21, 8.4], [17.4, 12.2], [3, 12.2]], "base", 0.6),
      tone(poly([[3, 10.2], [19.1, 10.2], [17.4, 12.2], [3, 12.2]], "shade", 0.4)),
      bar(5.6, 7.6, 13.6, 7.6, 1, "shade"),
      poly([[7, 13.6], [19.2, 13.6], [19.2, 18.6], [7, 18.6], [4.4, 16.1]], "light", 0.6),
      bar(9, 16.1, 16.6, 16.1, 0.9, "accent"),
    ],
  },
  {
    name: "dumbbell",
    tags: ["strength", "training", "gym", "power", "lift"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#B9C3CE" },
    layers: [bar(4, 12, 20, 12, 2.4, "accent"), rect(4.4, 5.4, 3.8, 13.2, 1.4), rect(15.8, 5.4, 3.8, 13.2, 1.4), rect(2.2, 7.8, 2.6, 8.4, 1, "shade"), rect(19.2, 7.8, 2.6, 8.4, 1, "shade"), bar(5.6, 7.2, 5.6, 10, 0.9, "light"), bar(17, 7.2, 17, 10, 0.9, "light")],
  },
  {
    name: "portal",
    tags: ["teleport", "warp", "gate", "travel", "dimension"],
    colors: { base: "#8E5BD9", shade: "#5E3A9E", light: "#E6D6FF", accent: "#4FC3F7" },
    layers: [rect(4.6, 2.6, 14.8, 18.8, 7.4), rect(7, 5.2, 10, 13.6, 5, "shade"), rect(9.2, 8, 5.6, 8, 2.8, "accent"), circle(8, 7, 1.2, "light"), circle(16, 17.6, 0.9, "light")],
    raster: [
      rect(4.6, 2.6, 14.8, 18.8, 7.4),
      rect(7, 5.2, 10, 13.6, 5, "shade"),
      poly(bandPts([12, 12, 4.6], [12.8, 12.4, 3.6], 200, 340, 10), "accent", 0.2),
      poly(bandPts([12, 12, 4.6], [11.2, 11.6, 3.6], 20, 160, 10), "accent", 0.2),
      rect(10.4, 9.6, 3.2, 4.8, 1.6, "light"),
      circle(8, 7, 1.2, "light"),
      circle(16, 17.6, 0.9, "light"),
    ],
  },
  {
    name: "gauge",
    tags: ["speed", "speedometer", "meter", "power", "rpm"],
    colors: { base: "#F4F7FB", shade: "#5FAF5A", light: "#F2C14E", accent: "#E9475A" },
    layers: [rect(2.4, 15, 19.2, 3, 1.2, "shade"), circle(12, 15, 9.6, "shade", -90), circle(12, 15, 6.6, "base", -90), bar(12, 15, 16, 9.4, 1.6, "accent"), circle(12, 15, 1.8, "accent")],
    raster: [
      poly(wedgePts(12, 15, 9.6, 180, 240), "shade"),
      poly(wedgePts(12, 15, 9.6, 240, 300), "light"),
      poly(wedgePts(12, 15, 9.6, 300, 360), "accent"),
      circle(12, 15, 6.4, "base", -90),
      rect(2.4, 15, 19.2, 3.4, 1.2, "base"),
      bar(12, 15, 16.2, 9.4, 1.6, "accent"),
      circle(12, 15, 1.9, "accent"),
    ],
  },
  {
    name: "bucket",
    tags: ["water", "pail", "fill", "collect", "farm"],
    colors: { base: "#8A96A3", shade: "#5E6A78", light: "#C9D3DE", accent: "#3EA7F0" },
    layers: [circle(12, 9.6, 7.4, "light", -90), circle(12, 9.6, 6.2, "knock", -90), rect(5, 8, 14, 12.6, 2), rect(3.4, 6.8, 17.2, 3.2, 1.6, "light"), rect(5.2, 7.6, 13.6, 1.6, 0.8, "accent"), tone(rect(14.6, 10, 4.4, 10.6, 1.6, "shade"))],
    raster: [
      circle(12, 9.6, 7.4, "light", -90),
      circle(12, 9.6, 6.2, "knock", -90),
      poly([[4.4, 8], [19.6, 8], [17.8, 20.8], [6.2, 20.8]], "base", 0.8),
      tone(poly([[15, 9.6], [19.4, 9.6], [17.8, 20.8], [14.2, 20.8]], "shade", 0.4)),
      rect(3.4, 6.8, 17.2, 3.2, 1.6, "light"),
      rect(5.2, 7.6, 13.6, 1.6, 0.8, "accent"),
    ],
  },
  {
    name: "trident",
    tags: ["sea", "weapon", "ocean", "king", "spear"],
    colors: { base: "#F2C14E", shade: "#C9921F", light: "#FFF0B8", accent: "#3EA7F0" },
    layers: [bar(12, 9, 12, 21.4, 2.2), bar(12, 2.6, 12, 10, 2.4), bar(6.2, 3.6, 6.2, 9.4, 2.4), bar(17.8, 3.6, 17.8, 9.4, 2.4), circle(12, 10.2, 6, "base", 90), circle(12, 10.2, 3.6, "knock", 90), circle(12, 13.6, 1.4, "accent")],
    raster: [
      bar(12, 12, 12, 21.4, 2.2, "shade"),
      bar(12, 4, 12, 13, 2.4),
      poly([[10.4, 4.6], [12, 1.8], [13.6, 4.6]], "base", 0.3),
      bar(6.2, 4.8, 6.2, 10, 2.4),
      poly([[4.6, 5.2], [6.2, 2.4], [7.8, 5.2]], "base", 0.3),
      bar(17.8, 4.8, 17.8, 10, 2.4),
      poly([[16.2, 5.2], [17.8, 2.4], [19.4, 5.2]], "base", 0.3),
      poly(bandPts([12, 9.4, 6.6], [12, 9.4, 4.4], 0, 180, 12)),
      circle(12, 13.8, 1.5, "accent"),
      bar(11.4, 5, 11.4, 10.4, 0.7, "light"),
    ],
  },
  {
    name: "basketball",
    tags: ["sport", "ball", "hoop", "shoot", "score"],
    colors: { base: "#F28C28", shade: "#C2581A", light: "#FFC28A", accent: "#3A2A1E" },
    layers: [circle(12, 12, 9.4), tone(circle(12, 12, 9.4, "shade", 0)), bar(12, 2.8, 12, 21.2, 1), bar(2.8, 12, 21.2, 12, 1), circle(8.4, 8.4, 1.4, "light")],
    raster: [
      circle(12, 12, 9.4),
      tone(circle(12, 12, 9.4, "shade", 0)),
      bar(12, 2.8, 12, 21.2, 1, "accent"),
      bar(2.8, 12, 21.2, 12, 1, "accent"),
      poly(bandPts([2.4, 12, 7.6], [2.4, 12, 6.6], -62, 62, 12), "accent"),
      poly(bandPts([21.6, 12, 7.6], [21.6, 12, 6.6], 118, 242, 12), "accent"),
      circle(8, 7.4, 1.3, "light"),
    ],
  },
  // Stage 3 (ADR-034).
  {
    name: "token",
    tags: ["portal token", "event currency", "ticket coin", "special coin"],
    colors: { base: "#9B6BE0", shade: "#6E43B5", light: "#E2CCFF", accent: "#F07AD8" },
    layers: [circle(12, 13.2, 9.4, "shade"), circle(12, 11.6, 9.4), circle(12, 11.6, 6.4, "accent"), circle(12, 11.6, 3.6), circle(12, 11.6, 1.6, "accent"), circle(8.2, 7, 1.2, "light")],
    raster: [
      poly(ngonPts(12, 13.2, 9.6, 8, -67.5), "shade", 0.6),
      poly(ngonPts(12, 11.6, 9.6, 8, -67.5), "base", 0.6),
      circle(12, 11.6, 6.4, "accent"),
      poly(bandPts([12, 11.6, 5], [12.9, 11.6, 3.2], -70, 200, 16), "base"),
      circle(12, 11.6, 1.6, "base"),
      circle(8.2, 7, 1.2, "light"),
    ],
  },
  {
    name: "basket",
    tags: ["shopping basket", "shop", "buy", "store", "groceries"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#8A96A3" },
    layers: [circle(12, 10.4, 7, "accent", -90), circle(12, 10.4, 5.4, "knock", -90), rect(3, 9.4, 18, 3.4, 1.4, "shade"), rect(4.6, 12, 14.8, 8.6, 1.8), bar(8.6, 14.6, 8.9, 18.2, 1.5, "shade"), bar(12, 14.6, 12, 18.2, 1.5, "shade"), bar(15.4, 14.6, 15.1, 18.2, 1.5, "shade"), rect(4, 10, 6, 1.2, 0.6, "light")],
    raster: [
      poly(bandPts([12, 10.4, 7], [12, 10.4, 5.4], 180, 360, 16), "accent"),
      poly([[4.2, 12], [19.8, 12], [18, 20.6], [6, 20.6]], "base", 0.8),
      rect(3, 9.4, 18, 3.4, 1.4, "shade"),
      bar(8.6, 14.6, 8.9, 18.2, 1.5, "shade"),
      bar(12, 14.6, 12, 18.2, 1.5, "shade"),
      bar(15.4, 14.6, 15.1, 18.2, 1.5, "shade"),
      rect(4, 10, 6, 1.2, 0.6, "light"),
    ],
  },
  {
    name: "backpack",
    tags: ["bag", "inventory", "storage", "school", "adventure"],
    colors: { base: "#D9894A", shade: "#A8622E", light: "#F2B985", accent: "#7A4A22" },
    layers: [circle(12, 5.8, 2.8, "accent", -90), circle(12, 5.8, 1.4, "knock", -90), rect(4.8, 5.4, 14.4, 16, 4.6), rect(6.6, 7.6, 10.8, 4.2, 2.1, "shade"), rect(7.4, 13.4, 9.2, 6.4, 2, "shade"), rect(7.4, 13.4, 9.2, 1.8, 0.9, "accent"), bar(6.6, 9.2, 6.6, 11.6, 1.2, "light")],
  },
  {
    name: "sneaker",
    tags: ["shoe", "speed", "run", "trainers", "walk speed"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FFB3BD", accent: "#D9D1C3" },
    layers: [rect(4, 8.6, 6.4, 8, 2.4), rect(4, 12, 16.6, 5, 2.5), tone(rect(4, 8.6, 3, 8, 1.4, "shade")), rect(3, 16.2, 18.4, 3.6, 1.8, "accent"), bar(10.6, 11.2, 12.4, 12.6, 1.2, "accent"), bar(12.8, 12, 14.6, 13.4, 1.2, "accent"), circle(6.6, 10.4, 1, "light")],
    raster: [
      poly([[3.6, 16.6], [4.2, 9.6], [5.2, 8.2], [8.6, 8], [10.6, 10.8], [15.6, 12.2], [19.4, 13.6], [20.8, 16.6]], "base", 0.8),
      tone(poly([[3.6, 16.6], [4.2, 9.6], [5.2, 8.2], [6.6, 8.1], [6.6, 16.6]], "shade", 0.8)),
      rect(3, 16.2, 18.6, 3.6, 1.8, "accent"),
      bar(10.6, 11.2, 12.4, 12.6, 1.2, "accent"),
      bar(12.8, 12, 14.6, 13.4, 1.2, "accent"),
      bar(14.4, 16.6, 19.6, 16.6, 0.9, "shade"),
      circle(6.6, 10.4, 1, "light"),
    ],
  },
  {
    name: "tag",
    tags: ["price tag", "label", "sale", "price", "luggage tag"],
    colors: { base: "#F2B33D", shade: "#D08A1E", light: "#FFE39A", accent: "#9A5E12" },
    layers: [bar(8.6, 8.6, 15.6, 15.6, 10.4), circle(8.2, 8.2, 1.5, "knock"), bar(11.4, 15.6, 15.6, 11.4, 1.2, "accent"), bar(13.6, 17.8, 17.8, 13.6, 1.2, "accent"), circle(6.4, 11.2, 0.9, "light")],
    raster: [
      poly([[4.6, 4.6], [11.95, 4.32], [20.44, 12.8], [12.8, 20.44], [4.32, 11.95]], "base", 0.8),
      tone(poly([[4.6, 4.6], [20.44, 12.8], [12.8, 20.44], [4.32, 11.95]], "shade", 0.8)),
      circle(8.2, 8.2, 1.5, "knock"),
      bar(11.4, 15.6, 15.6, 11.4, 1.2, "accent"),
      bar(13.6, 17.8, 17.8, 13.6, 1.2, "accent"),
      circle(6.4, 10.6, 0.9, "light"),
    ],
  },
  {
    name: "eraser",
    tags: ["rubber", "erase", "clear", "delete", "school"],
    colors: { base: "#F48FB1", shade: "#D9668E", light: "#FFD3E2", accent: "#4F7FD9" },
    layers: [bar(5.4, 5.4, 18.6, 18.6, 7.4), tone(bar(5, 7.2, 16.6, 18.8, 2.6, "shade")), bar(14, 14, 15.6, 15.6, 7.4, "accent"), circle(6.4, 6.4, 1.3, "light")],
    raster: [
      bar(5.4, 5.4, 18.6, 18.6, 7.4),
      tone(bar(5, 7.2, 16.6, 18.8, 2.6, "shade")),
      poly([[15.41, 10.17], [17.8, 12.56], [12.56, 17.8], [10.17, 15.41]], "accent"),
      circle(6.4, 6.4, 1.3, "light"),
    ],
  },
  {
    name: "scroll",
    tags: ["quest", "letter", "spell", "recipe", "parchment"],
    colors: { base: "#EFE3C8", shade: "#CDB98F", light: "#FFF8E6", accent: "#C8443C" },
    layers: [rect(5.6, 5.4, 12.8, 13.2, 1), bar(4, 5.4, 20, 5.4, 3.8, "shade"), bar(4, 18.6, 20, 18.6, 3.8, "shade"), bar(8.4, 9.6, 15.6, 9.6, 1.2, "shade"), bar(8.4, 12.4, 13.6, 12.4, 1.2, "shade"), circle(15.2, 15, 1.9, "accent"), bar(5.4, 4.6, 9.4, 4.6, 1, "light")],
  },
  {
    name: "rating",
    tags: ["stars", "score", "review", "difficulty", "level stars"],
    colors: { base: "#F6C343", shade: "#D99A1E", light: "#FFF1B8", accent: "#E9A62B" },
    layers: [diamond(12, 9.8, 6.2, 0.8), rect(7.8, 5.6, 8.4, 8.4, 0.8), diamond(6, 16.8, 4, 0.5), rect(3.3, 14.1, 5.4, 5.4, 0.5), diamond(18, 16.8, 4, 0.5), rect(15.3, 14.1, 5.4, 5.4, 0.5), circle(10.6, 8.6, 0.9, "light")],
    raster: [
      poly(starPts(12, 9.8, 6.6, 2.9), "base", 0.9),
      tone(poly(starPts(12, 9.8, 6.6, 2.9).filter((_p, i) => i <= 5).concat([[12, 9.8]]), "shade", 0.9)),
      poly(starPts(6, 16.9, 4.4, 1.9), "base", 0.6),
      tone(poly(starPts(6, 16.9, 4.4, 1.9).filter((_p, i) => i <= 5).concat([[6, 16.9]]), "shade", 0.6)),
      poly(starPts(18, 16.9, 4.4, 1.9), "base", 0.6),
      tone(poly(starPts(18, 16.9, 4.4, 1.9).filter((_p, i) => i <= 5).concat([[18, 16.9]]), "shade", 0.6)),
      circle(10.4, 8.4, 0.9, "light"),
    ],
  },
  {
    name: "fuel-can",
    tags: ["jerrycan", "gas", "petrol", "fuel", "refill"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#FF9DAA", accent: "#5E6A78" },
    layers: [rect(6, 4, 7.2, 3.6, 1.4, "shade"), rect(7.4, 5.2, 4.4, 1.4, 0.6, "knock"), rect(4.4, 7.4, 14, 14, 2.4), bar(16.4, 7.4, 19.6, 4.2, 2.8, "accent"), bar(7.6, 11, 15.2, 18.4, 1.4, "shade"), bar(15.2, 11, 7.6, 18.4, 1.4, "shade"), bar(6.4, 10, 6.4, 13, 1, "light")],
    raster: [
      rect(6, 4, 7.2, 3.6, 1.4, "shade"),
      rect(7.4, 5.2, 4.4, 1.4, 0.6, "knock"),
      poly([[4.4, 7.4], [15, 7.4], [18.4, 10.6], [18.4, 21.4], [4.4, 21.4]], "base", 1.6),
      bar(16.2, 8, 19.6, 4.4, 2.8, "accent"),
      bar(7.6, 11, 15.2, 18.4, 1.4, "shade"),
      bar(15.2, 11, 7.6, 18.4, 1.4, "shade"),
      bar(6.4, 10, 6.4, 13, 1, "light"),
    ],
  },
  {
    name: "arrow",
    tags: ["archery", "projectile", "ammo", "shoot", "bow"],
    colors: { base: "#A8693A", shade: "#7E4D22", light: "#C9D3DE", accent: "#8E5BD0" },
    layers: [bar(6.6, 6.6, 19, 19, 1.8), rect(3.4, 3.4, 4.6, 4.6, 0.8, "light"), bar(17, 15.2, 20.4, 18.6, 2.2, "accent"), bar(15.2, 17, 18.6, 20.4, 2.2, "accent")],
    raster: [
      bar(6.6, 6.6, 19.6, 19.6, 1.8),
      poly([[3.4, 3.4], [9.06, 4.82], [6.9, 6.9], [4.82, 9.06]], "light", 0.4),
      poly([[14.71, 14.71], [18.67, 14.99], [21.5, 17.82], [18.96, 18.96]], "accent", 0.4),
      poly([[14.71, 14.71], [14.99, 18.67], [17.82, 21.5], [18.96, 18.96]], "accent", 0.4),
    ],
  },
  {
    name: "color-wheel",
    tags: ["colours", "palette", "paint", "dye", "customize"],
    colors: { base: "#E9475A", shade: "#5FAF5A", light: "#F6D04D", accent: "#4F7FD9" },
    layers: [circle(12, 12, 9.4), circle(12, 12, 9.4, "light", 0), circle(12, 12, 9.4, "accent", 90), circle(12, 12, 2.4, "shade")],
    raster: [
      poly(wedgePts(12, 12, 9.4, -90, -45, 6), "base"),
      poly(wedgePts(12, 12, 9.4, -45, 0, 6), "light"),
      poly(wedgePts(12, 12, 9.4, 0, 45, 6), "shade"),
      poly(wedgePts(12, 12, 9.4, 45, 90, 6), "accent"),
      poly(wedgePts(12, 12, 9.4, 90, 135, 6), "base"),
      poly(wedgePts(12, 12, 9.4, 135, 180, 6), "light"),
      poly(wedgePts(12, 12, 9.4, 180, 225, 6), "shade"),
      poly(wedgePts(12, 12, 9.4, 225, 270, 6), "accent"),
    ],
  },
  {
    name: "spring",
    tags: ["coil", "jump", "bounce", "boost", "trampoline"],
    colors: { base: "#A9B4C0", shade: "#6F7A86", light: "#E3E9EF", accent: "#5E6A78" },
    layers: [bar(6, 4.4, 18, 5.6), bar(6, 7.6, 18, 8.8), bar(6, 10.8, 18, 12), bar(6, 14, 18, 15.2), bar(6, 17.2, 18, 18.4), bar(5, 20, 19, 20, 2.4, "accent"), bar(5, 3.4, 19, 3.4, 2.4, "accent")],
    raster: [
      bar(18, 5.6, 6, 7.6, 1.6, "shade"),
      bar(18, 8.8, 6, 10.8, 1.6, "shade"),
      bar(18, 12, 6, 14, 1.6, "shade"),
      bar(18, 15.2, 6, 17.2, 1.6, "shade"),
      bar(5, 3.4, 19, 3.4, 2.4, "accent"),
      bar(6, 4.4, 18, 5.6, 2.6),
      bar(6, 7.6, 18, 8.8, 2.6),
      bar(6, 10.8, 18, 12, 2.6),
      bar(6, 14, 18, 15.2, 2.6),
      bar(6, 17.2, 18, 18.4, 2.6),
      bar(5, 20.4, 19, 20.4, 2.4, "accent"),
      bar(7, 4.2, 10.4, 4.5, 0.8, "light"),
    ],
  },
  {
    name: "boombox",
    tags: ["radio", "music", "stereo", "dj", "party"],
    colors: { base: "#F2C14E", shade: "#C9921F", light: "#FFF0B8", accent: "#3A3F4B" },
    layers: [rect(7, 3.6, 10, 4.4, 1.6, "shade"), rect(8.6, 5.2, 6.8, 2.8, 0.8, "knock"), rect(3, 7.2, 18, 13, 2.6), circle(7.8, 14.4, 3.2, "accent"), circle(16.2, 14.4, 3.2, "accent"), circle(7.8, 14.4, 1.2, "shade"), circle(16.2, 14.4, 1.2, "shade"), rect(9.8, 9, 4.4, 2.4, 0.6, "light")],
  },
  {
    name: "ammo",
    tags: ["bullets", "reload", "shots", "magazine", "rounds"],
    colors: { base: "#F2B33D", shade: "#C47F1A", light: "#FFE39A", accent: "#C8643B" },
    layers: [bar(6.6, 6.6, 6.6, 10.6, 4.4, "accent"), rect(4.4, 10, 4.4, 10.4, 0.8), bar(12, 4.4, 12, 8.6, 4.4, "accent"), rect(9.8, 8, 4.4, 12.4, 0.8), bar(17.4, 6.6, 17.4, 10.6, 4.4, "accent"), rect(15.2, 10, 4.4, 10.4, 0.8), bar(4.4, 19, 19.6, 19, 1.4, "shade"), bar(10.8, 10, 10.8, 18, 0.9, "light")],
  },
  {
    name: "bulb-off",
    tags: ["light off", "dark", "no idea", "power off", "night"],
    colors: { base: "#7D8896", shade: "#56606C", light: "#C9D3DE", accent: "#A9B4C0" },
    layers: [circle(12, 9.4, 7), rect(8.6, 12.4, 6.8, 4.4, 1.4), tone(circle(12, 9.4, 7, "shade", 0)), rect(8.6, 16.4, 6.8, 1.9, 0.8, "accent"), rect(9.2, 18.5, 5.6, 1.9, 0.8, "accent"), circle(12, 21, 1.2, "accent"), circle(9.4, 7.4, 1.8, "light")],
  },
  // Stage 4 (ADR-034).
  {
    name: "grass",
    tags: ["plant", "field", "nature", "farm", "lawn"],
    colors: { base: "#5FAF5A", shade: "#3D7E3A", light: "#A7DDA2", accent: "#2F6E39" },
    layers: [bar(5.6, 19.4, 4, 9.6, 3), bar(9.2, 19.4, 8.6, 6, 3.2), bar(12.4, 19.4, 12.4, 4, 3.4), bar(15.4, 19.4, 16.4, 7, 3.2), bar(18.6, 19.4, 20, 10, 3), rect(3.6, 17.4, 16.8, 3.8, 1.8, "shade"), bar(11.8, 8, 11.6, 14, 0.9, "light")],
    raster: [
      poly([[4.2, 20.6], [3.4, 9], [8.2, 20.6]], "shade", 0.5),
      poly([[16.4, 20.6], [20.6, 9.6], [20.4, 20.6]], "shade", 0.5),
      poly([[7.2, 20.6], [8.2, 5.2], [11.4, 20.6]], "base", 0.5),
      poly([[13.4, 20.6], [16.6, 6], [17.4, 20.6]], "base", 0.5),
      poly([[10.4, 20.6], [12.4, 3.2], [14.6, 20.6]], "base", 0.5),
      rect(3.6, 18.6, 16.8, 2.6, 1.2, "accent"),
      bar(11.8, 8.4, 11.4, 15, 0.9, "light"),
    ],
  },
  {
    name: "branch",
    tags: ["stick", "wood", "twig", "craft", "material"],
    colors: { base: "#A8693A", shade: "#7E4D22", light: "#D9A671", accent: "#5FAF5A" },
    layers: [bar(4.6, 4.6, 19.4, 19.4, 3.6), tone(bar(5, 6.6, 18, 19.6, 1.2, "shade")), bar(10.6, 10.6, 15.6, 5.6, 2.2), circle(18, 4.6, 2.4, "accent"), circle(4.6, 4.6, 1.3, "light")],
    raster: [
      bar(4.6, 4.6, 19.4, 19.4, 3.6),
      tone(bar(5, 6.6, 18, 19.6, 1.2, "shade")),
      bar(10.6, 10.6, 15.6, 5.6, 2.2),
      poly(lensPts([15, 6.2], [20.8, 3.2], 2.4), "accent", 0.3),
      circle(4.6, 4.6, 1.3, "light"),
    ],
  },
  {
    name: "paint-can",
    tags: ["paint", "bucket", "dye", "colour", "decorate"],
    colors: { base: "#B4BFCB", shade: "#8A96A3", light: "#E3E9EF", accent: "#E9475A" },
    layers: [rect(4.6, 6.4, 14.8, 14.8, 2), tone(rect(15, 6.4, 4.4, 14.8, 1.6, "shade")), rect(4.6, 4.6, 14.8, 4, 2, "accent"), bar(8, 8, 8, 12.6, 2.2, "accent"), bar(13.4, 8, 13.4, 10.6, 2.2, "accent"), bar(7, 14.4, 7, 18.4, 1.2, "light")],
  },
  {
    name: "computer",
    tags: ["monitor", "pc", "terminal", "code", "screen"],
    colors: { base: "#8A96A3", shade: "#5E6A78", light: "#8EF0A0", accent: "#34536F" },
    layers: [rect(3, 3.6, 18, 13.4, 2), rect(5, 5.6, 14, 9.4, 1, "accent"), bar(7.4, 8.2, 9, 9.8, 1.1, "light"), bar(9, 9.8, 7.4, 11.4, 1.1, "light"), bar(10.6, 11.6, 13.6, 11.6, 1.1, "light"), rect(10, 16.8, 4, 2.6, 0, "shade"), rect(6.6, 19.2, 10.8, 2, 1, "shade")],
  },
  {
    name: "keycap",
    tags: ["keyboard", "key", "hotkey", "shortcut", "press"],
    colors: { base: "#C9D3DE", shade: "#8A96A3", light: "#F2F5F8", accent: "#3A3F4B" },
    layers: [rect(3, 3.6, 18, 17.6, 3.4, "shade"), rect(4.4, 3.6, 15.2, 13.8, 2.6), bar(9.4, 7.2, 9.4, 14, 1.8, "accent"), bar(14.6, 7.2, 10.2, 11, 1.8, "accent"), bar(11.2, 10.4, 14.6, 14, 1.8, "accent"), bar(6.2, 5.4, 10, 5.4, 1, "light")],
  },
  {
    name: "mouse",
    tags: ["computer mouse", "click", "pc", "controls", "input"],
    colors: { base: "#C9D3DE", shade: "#8A96A3", light: "#F2F5F8", accent: "#4F7FD9" },
    layers: [rect(5.6, 3, 12.8, 18.6, 6.4), tone(rect(14.2, 10.6, 3.8, 10.4, 1.9, "shade")), bar(12, 3.6, 12, 10, 0.8, "shade"), bar(5.8, 10, 18.2, 10, 0.8, "shade"), rect(11, 5.2, 2, 3.4, 1, "accent"), circle(8.4, 6.4, 1.1, "light")],
  },
  {
    name: "fire-badge",
    tags: ["emblem", "burn", "fire power", "element", "perk"],
    colors: { base: "#E8613C", shade: "#B53E22", light: "#FFE08A", accent: "#F6C945" },
    layers: [circle(12, 12, 9.4), circle(12, 12, 7, "shade"), diamond(12, 13.4, 4.6, 1.4, "accent"), circle(12, 14.6, 3.4, "accent"), circle(12, 15, 1.8, "light"), circle(8.6, 6.8, 1.1, "light")],
    raster: [
      poly(ngonPts(12, 12, 9.8, 6, -90), "base", 0.8),
      poly(ngonPts(12, 12, 7.2, 6, -90), "shade", 0.4),
      poly([[12, 5.2], [15.4, 9.8], [16, 13.4], [14.8, 16.6], [12, 18], [9.2, 16.6], [8, 13.4], [8.8, 10.4], [10.4, 12.2]], "accent", 0.6),
      poly([[12, 10.4], [13.8, 13.4], [13.4, 15.8], [12, 16.6], [10.6, 15.8], [10.2, 13.8]], "light", 0.4),
      circle(8.8, 6.6, 1, "light"),
    ],
  },
  {
    name: "storm",
    tags: ["thunder", "lightning", "weather", "rain", "event"],
    colors: { base: "#8FA0B8", shade: "#6B7C94", light: "#C9D3E2", accent: "#F6C945" },
    layers: [circle(8.2, 10.2, 4.6), circle(13, 7, 5.8), circle(17.4, 10.6, 3.8), rect(3.6, 10.2, 17.6, 4.2, 2.1), tone(rect(4.4, 12.2, 16, 2.2, 1.1, "shade")), bar(13, 13.4, 10, 17.6, 2.4, "accent"), bar(10, 17.6, 13.6, 16.6, 2.4, "accent"), bar(13.6, 16.6, 10.8, 21.2, 2.4, "accent")],
    raster: [
      circle(8.2, 10.2, 4.6),
      circle(13, 7, 5.8),
      circle(17.4, 10.6, 3.8),
      rect(3.6, 10.2, 17.6, 4.2, 2.1),
      tone(rect(4.4, 12.2, 16, 2.2, 1.1, "shade")),
      circle(10.6, 5.6, 1.2, "light"),
      poly([[13.6, 12.4], [8.8, 18.2], [11.8, 18.2], [10.4, 22], [15.6, 16], [12.6, 16], [14.8, 12.4]], "accent", 0.5),
    ],
  },
  {
    name: "tablet",
    tags: ["device", "screen", "ipad", "phone", "display"],
    colors: { base: "#8A96A3", shade: "#5E6A78", light: "#D6EEFF", accent: "#4F9BE0" },
    layers: [rect(4, 2.8, 16, 18.4, 2.6), rect(5.8, 4.6, 12.4, 13.6, 1, "accent"), circle(12, 19.6, 0.8, "shade"), bar(7.8, 10.6, 11.4, 7, 1.6, "light"), bar(8.2, 14, 13, 9.2, 1, "light")],
  },
  {
    name: "dash",
    tags: ["speed", "sprint", "fast", "boost", "run"],
    colors: { base: "#4F9BE0", shade: "#2F6FB8", light: "#D6EEFF", accent: "#8FD3F4" },
    layers: [circle(15, 12, 6.2), tone(circle(15, 12, 6.2, "shade", 90)), bar(3.6, 7.8, 10, 7.8, 2.4, "accent"), bar(2.8, 12, 8.8, 12, 2.4, "accent"), bar(3.6, 16.2, 10, 16.2, 2.4, "accent"), circle(13.2, 9.8, 1.8, "light")],
    raster: [
      poly([...arcPts(15, 12, 6.2, -118, 118, 20), [6.4, 12]], "base", 0.6),
      tone(poly([...arcPts(15, 12, 6.2, 0, 118, 12), [6.4, 12], [21.2, 12]], "shade", 0.6)),
      bar(3, 7.2, 8.6, 7.2, 2, "accent"),
      bar(2.6, 12, 5.2, 12, 2, "accent"),
      bar(3, 16.8, 8.6, 16.8, 2, "accent"),
      circle(13.2, 9.8, 1.8, "light"),
    ],
  },
  {
    name: "lucky-block",
    iso: true,
    tags: ["mystery box", "random", "surprise", "loot", "question block"],
    colors: { base: "#F2B33D", shade: "#D08A1E", light: "#FFD86B", accent: "#FFFFFF" },
    layers: [rect(3.5, 6, 17, 14, 1.8), rect(3.5, 6, 17, 4.2, 1.8, "light"), diamond(8.4, 14.6, 3, 0.4, "accent"), diamond(15.6, 14.6, 3, 0.4, "accent")],
    raster: [
      poly([LUCKY.T, LUCKY.R, LUCKY.C, LUCKY.L], "light", 0.8),
      poly([LUCKY.L, LUCKY.C, LUCKY.B, LUCKY.LB], "base", 0.8),
      poly([LUCKY.C, LUCKY.R, LUCKY.RB, LUCKY.B], "shade", 0.8),
      poly(starPts(0.5, 0.52, 0.34, 0.15).map(([s, t]) => onFace(LUCKY.L, sub(LUCKY.C, LUCKY.L), sub(LUCKY.LB, LUCKY.L), s, t)), "accent", 0.3),
      poly(starPts(0.5, 0.52, 0.34, 0.15).map(([s, t]) => onFace(LUCKY.C, sub(LUCKY.R, LUCKY.C), sub(LUCKY.B, LUCKY.C), s, t)), "accent", 0.3),
    ],
  },
  {
    name: "dog",
    tags: ["pet", "puppy", "animal", "companion", "doge"],
    colors: { base: "#D9A066", shade: "#A8622E", light: "#F6E0C0", accent: "#3A2A1E" },
    layers: [circle(12, 12.6, 8), bar(5.2, 6.4, 4.4, 13, 4.6, "shade"), bar(18.8, 6.4, 19.6, 13, 4.6, "shade"), circle(12, 16.4, 4, "light"), circle(12, 14.6, 1.6, "accent"), circle(8.8, 11, 1.2, "accent"), circle(15.2, 11, 1.2, "accent")],
    raster: [
      circle(12, 12.6, 8),
      tone(circle(12, 12.6, 8, "shade", 90)),
      bar(5.2, 6.4, 4.4, 13, 4.6, "shade"),
      bar(18.8, 6.4, 19.6, 13, 4.6, "shade"),
      circle(12, 16.4, 4, "light"),
      circle(12, 14.6, 1.6, "accent"),
      bar(12, 15.6, 12, 17.6, 0.8, "accent"),
      circle(8.8, 11, 1.2, "accent"),
      circle(15.2, 11, 1.2, "accent"),
      circle(9.2, 10.6, 0.4, "light"),
      circle(15.6, 10.6, 0.4, "light"),
    ],
  },
  {
    name: "banana-peel",
    tags: ["slip", "trap", "trash", "prank", "fruit"],
    colors: { base: "#F6D04D", shade: "#D9A21E", light: "#FFF3B0", accent: "#8A5A2B" },
    layers: [bar(12, 6.4, 12, 13, 4.2), bar(10.8, 12, 4.6, 19.2, 3.6), bar(13.2, 12, 19.4, 19.2, 3.6), bar(12, 12.6, 12, 20.2, 3.4, "shade"), circle(4.6, 19.2, 1.6, "accent"), circle(19.4, 19.2, 1.6, "accent"), rect(11, 3.2, 2, 3.2, 0.6, "accent"), bar(10.9, 7.4, 10.9, 10.6, 1, "light")],
  },
  {
    name: "chess-king",
    tags: ["chess", "king", "strategy", "boss", "board game"],
    colors: { base: "#F2E6CF", shade: "#CDB98F", light: "#FFFFFF", accent: "#B08A5A" },
    layers: [bar(12, 2.6, 12, 6.4, 1.6), bar(10.2, 4.2, 13.8, 4.2, 1.6), rect(8, 6.6, 8, 4.4, 1.6), rect(9.6, 10.6, 4.8, 5.4, 1), rect(8.2, 10.4, 7.6, 1.6, 0.8, "shade"), rect(7.4, 15.6, 9.2, 2.4, 1, "shade"), rect(5.4, 17.8, 13.2, 3.4, 1.4), circle(9.8, 8.4, 0.9, "light")],
    raster: [
      bar(12, 2.4, 12, 6.4, 1.6),
      bar(10.2, 4.2, 13.8, 4.2, 1.6),
      poly([[7.6, 6.4], [16.4, 6.4], [15, 11], [9, 11]], "base", 1),
      poly([[9.6, 10.6], [14.4, 10.6], [15.6, 16], [8.4, 16]], "base", 0.6),
      rect(8.2, 10.4, 7.6, 1.6, 0.8, "shade"),
      rect(7.4, 15.6, 9.2, 2.4, 1, "shade"),
      rect(5.4, 17.8, 13.2, 3.4, 1.4),
      tone(rect(5.4, 19.6, 13.2, 1.6, 0.8, "shade")),
      circle(9.6, 8.2, 0.9, "light"),
    ],
  },
  {
    name: "chess-queen",
    tags: ["chess", "queen", "strategy", "royal", "board game"],
    colors: { base: "#B5753A", shade: "#7E4D22", light: "#E3B07A", accent: "#5C3A1E" },
    layers: [circle(8.4, 4.6, 1.4), circle(12, 3.4, 1.4), circle(15.6, 4.6, 1.4), rect(7.4, 5.4, 9.2, 4, 1.6), rect(9.6, 8.6, 4.8, 7.4, 1), rect(8.4, 10.8, 7.2, 1.6, 0.8, "shade"), rect(7.4, 15.6, 9.2, 2.4, 1, "shade"), rect(5.4, 17.8, 13.2, 3.4, 1.4)],
    raster: [
      circle(6.8, 5.4, 1.3),
      circle(9.4, 3.9, 1.3),
      circle(12, 3.2, 1.3),
      circle(14.6, 3.9, 1.3),
      circle(17.2, 5.4, 1.3),
      poly([[6.6, 6], [9.4, 5], [12, 4.6], [14.6, 5], [17.4, 6], [15, 11], [9, 11]], "base", 0.8),
      poly([[9.6, 10.6], [14.4, 10.6], [15.6, 16], [8.4, 16]], "base", 0.6),
      rect(8.4, 10.6, 7.2, 1.6, 0.8, "shade"),
      rect(7.4, 15.6, 9.2, 2.4, 1, "shade"),
      rect(5.4, 17.8, 13.2, 3.4, 1.4),
      tone(rect(5.4, 19.6, 13.2, 1.6, 0.8, "shade")),
      circle(9.6, 7.4, 0.9, "light"),
    ],
  },
  {
    name: "chess-rook",
    tags: ["chess", "rook", "castle", "tower", "board game"],
    colors: { base: "#F2E6CF", shade: "#CDB98F", light: "#FFFFFF", accent: "#B08A5A" },
    layers: [rect(6, 3.6, 12, 5.4, 0.8), rect(9.4, 2.6, 1.8, 2.6, 0, "knock"), rect(12.8, 2.6, 1.8, 2.6, 0, "knock"), rect(7.8, 8.6, 8.4, 8, 0.6), rect(6, 8, 12, 1.6, 0.6, "shade"), rect(6.8, 15.6, 10.4, 2.4, 1, "shade"), rect(5.2, 17.8, 13.6, 3.4, 1.4), bar(9.4, 10.6, 9.4, 14.4, 1, "light")],
  },
  {
    name: "chess-knight",
    tags: ["chess", "knight", "horse", "strategy", "board game"],
    colors: { base: "#B5753A", shade: "#7E4D22", light: "#E3B07A", accent: "#3A2A1E" },
    layers: [circle(12.4, 10.6, 5.4), bar(6, 10.4, 10, 7.4, 4.2), diamond(11.4, 4.4, 2, 0.3), rect(8.4, 11.6, 8.8, 5, 1.4), rect(6.6, 15.6, 10.8, 2.4, 1, "shade"), rect(5.2, 17.8, 13.6, 3.4, 1.4), circle(9.6, 8.6, 0.9, "accent")],
    raster: [
      poly([[7.6, 16.4], [8.2, 13.4], [5.4, 12.6], [4, 10.6], [5, 8.6], [8.4, 6.4], [10.4, 3.2], [12, 4.8], [14.8, 5.6], [17.4, 9], [17.8, 13.4], [16.6, 16.4]], "base", 0.8),
      tone(poly([[14.8, 5.6], [17.4, 9], [17.8, 13.4], [16.6, 16.4], [14.4, 16.4], [15.2, 12], [13.4, 7.4]], "shade", 0.6)),
      rect(6.6, 15.6, 10.8, 2.4, 1, "shade"),
      rect(5.2, 17.8, 13.6, 3.4, 1.4),
      tone(rect(5.2, 19.6, 13.6, 1.6, 0.8, "shade")),
      circle(9.6, 8.4, 0.9, "accent"),
      circle(5.4, 10.8, 0.6, "accent"),
    ],
  },
  {
    name: "chess-bishop",
    tags: ["chess", "bishop", "strategy", "piece", "board game"],
    colors: { base: "#F2E6CF", shade: "#CDB98F", light: "#FFFFFF", accent: "#B08A5A" },
    layers: [circle(12, 3.4, 1.4), circle(12, 8.6, 4), bar(13.4, 5.6, 11.4, 8.6, 1, "knock"), rect(10, 11.4, 4, 4.6, 1), rect(8.4, 11.2, 7.2, 1.6, 0.8, "shade"), rect(7.4, 15.6, 9.2, 2.4, 1, "shade"), rect(5.4, 17.8, 13.2, 3.4, 1.4), circle(10.4, 7.6, 0.9, "light")],
    raster: [
      circle(12, 3.2, 1.4),
      poly(eggPts(12, 8.8, 4, 4.8, 3), "base"),
      bar(13.6, 5.6, 11.6, 8.6, 1, "knock"),
      poly([[10, 11.4], [14, 11.4], [15.4, 16], [8.6, 16]], "base", 0.6),
      rect(8.4, 11.2, 7.2, 1.6, 0.8, "shade"),
      rect(7.4, 15.6, 9.2, 2.4, 1, "shade"),
      rect(5.4, 17.8, 13.2, 3.4, 1.4),
      tone(rect(5.4, 19.6, 13.2, 1.6, 0.8, "shade")),
      circle(10.4, 7.6, 0.9, "light"),
    ],
  },
  {
    name: "chess-pawn",
    tags: ["chess", "pawn", "strategy", "piece", "board game"],
    colors: { base: "#B5753A", shade: "#7E4D22", light: "#E3B07A", accent: "#5C3A1E" },
    layers: [circle(12, 7.4, 3.8), rect(9.8, 10, 4.4, 6.4, 1), rect(8.4, 10, 7.2, 1.8, 0.9, "shade"), rect(7.6, 15.6, 8.8, 2.4, 1, "shade"), rect(5.6, 17.8, 12.8, 3.4, 1.4), circle(10.6, 6.2, 1, "light")],
    raster: [
      circle(12, 7.4, 3.8),
      poly([[10, 11.2], [14, 11.2], [15.4, 16], [8.6, 16]], "base", 0.6),
      rect(8.4, 10, 7.2, 1.8, 0.9, "shade"),
      rect(7.6, 15.6, 8.8, 2.4, 1, "shade"),
      rect(5.6, 17.8, 12.8, 3.4, 1.4),
      tone(rect(5.6, 19.6, 12.8, 1.6, 0.8, "shade")),
      circle(10.6, 6.2, 1, "light"),
    ],
  },
  {
    name: "prism",
    tags: ["crystal", "octahedron", "gem", "mana", "shard"],
    colors: { base: "#9B6BE0", shade: "#6E43B5", light: "#C9A8F5", accent: "#E2CCFF" },
    layers: [diamond(12, 12, 9.4, 1), diamond(12, 12, 9.4, 1, "shade", 90), diamond(9, 9.6, 3.2, 0.4, "light"), circle(10, 7.4, 0.9, "accent")],
    raster: [
      poly([[12, 2.4], [4, 11.6], [13, 12.6]], "light", 0.6),
      poly([[12, 2.4], [13, 12.6], [20, 11.6]], "base", 0.6),
      poly([[4, 11.6], [13, 12.6], [12, 21.6]], "base", 0.6),
      poly([[13, 12.6], [20, 11.6], [12, 21.6]], "shade", 0.6),
      bar(9.4, 6.2, 7.2, 9, 1, "accent"),
    ],
  },
  {
    name: "barn",
    tags: ["farm", "house", "stable", "ranch", "storage"],
    colors: { base: "#D9473F", shade: "#A8302A", light: "#F4F1EA", accent: "#7A2A24" },
    layers: [rect(4.6, 9, 14.8, 12, 1), diamond(12, 10, 8.4, 1.2, "base", -90), rect(8.4, 13, 7.2, 8, 0.6, "light"), rect(9.4, 13.8, 5.2, 7.2, 0, "accent"), bar(9.6, 14, 14.4, 20.8, 1, "light"), bar(14.4, 14, 9.6, 20.8, 1, "light"), rect(10.4, 6.6, 3.2, 3, 0.4, "light")],
    raster: [
      poly([[3.2, 10.6], [7, 4.8], [12, 3], [17, 4.8], [20.8, 10.6], [19.4, 21], [4.6, 21]], "base", 0.6),
      tone(poly([[17, 4.8], [20.8, 10.6], [19.4, 21], [17.4, 21], [17.4, 9.6]], "shade", 0.4)),
      bar(3.2, 10.6, 7, 4.8, 1.2, "light"),
      bar(7, 4.8, 12, 3, 1.2, "light"),
      bar(12, 3, 17, 4.8, 1.2, "light"),
      bar(17, 4.8, 20.8, 10.6, 1.2, "light"),
      rect(8.4, 13, 7.2, 8, 0.6, "light"),
      rect(9.4, 13.8, 5.2, 7.2, 0, "accent"),
      bar(9.8, 14.2, 14.2, 20.6, 1, "light"),
      bar(14.2, 14.2, 9.8, 20.6, 1, "light"),
      rect(10.4, 6.6, 3.2, 3, 0.4, "light"),
      rect(11, 7.2, 2, 1.8, 0.2, "accent"),
    ],
  },
  {
    name: "hand",
    tags: ["wave", "hello", "glove", "hi", "stop"],
    colors: { base: "#EEF2F6", shade: "#C3CDD8", light: "#FFFFFF", accent: "#4F7FD9" },
    layers: [rect(6.6, 9.6, 11, 9.8, 4), bar(8.2, 10.4, 7.6, 4.8, 2.8), bar(11.2, 9.6, 11.2, 3.4, 2.8), bar(14.2, 9.6, 14.8, 4, 2.8), bar(16.8, 11, 18, 6.8, 2.6), bar(7.2, 15, 4, 11, 3), tone(rect(13.8, 11.4, 3.6, 7.6, 1.8, "shade")), rect(7.4, 18.6, 9.2, 3, 1, "accent")],
  },
  {
    name: "point",
    tags: ["pointer", "tap here", "tutorial", "hint", "finger"],
    colors: { base: "#F6C945", shade: "#D9A21E", light: "#FFF2B3", accent: "#4F7FD9" },
    layers: [rect(9, 10.4, 10, 9.6, 3.6), bar(10.8, 12, 4.8, 6, 3.2), bar(10.6, 15.6, 7.8, 13.4, 3), tone(bar(13.4, 13.6, 17.6, 13.6, 0.9, "shade")), tone(bar(13.4, 16.8, 17.6, 16.8, 0.9, "shade")), bar(16.6, 19.6, 19.6, 21, 3.4, "accent"), circle(5.6, 6.8, 0.9, "light")],
  },
  {
    name: "avatar",
    tags: ["character", "player", "skin", "outfit", "emote"],
    colors: { base: "#F6C945", shade: "#6F8BC4", light: "#FFF2B3", accent: "#EF5B6B" },
    layers: [rect(8.2, 2.6, 7.6, 6.6, 2), rect(7, 9.6, 10, 6.6, 1.2, "accent"), rect(4, 9.6, 2.6, 6.2, 1), rect(17.4, 9.6, 2.6, 6.2, 1), rect(7.4, 16.4, 4.4, 5.2, 1, "shade"), rect(12.2, 16.4, 4.4, 5.2, 1, "shade"), circle(9.8, 4.4, 0.8, "light")],
    raster: [
      rect(8.2, 2.6, 7.6, 6.6, 2),
      rect(7, 9.6, 10, 6.6, 1.2, "accent"),
      rect(4, 9.6, 2.6, 6.2, 1),
      rect(17.4, 9.6, 2.6, 6.2, 1),
      rect(7.4, 16.4, 4.4, 5.2, 1, "shade"),
      rect(12.2, 16.4, 4.4, 5.2, 1, "shade"),
      circle(10.6, 5.6, 0.7, "shade"),
      circle(13.4, 5.6, 0.7, "shade"),
      circle(9.8, 4, 0.6, "light"),
    ],
  },
  {
    name: "hoop",
    tags: ["basketball hoop", "net", "goal", "sport", "score"],
    colors: { base: "#F2F5F8", shade: "#C3CDD8", light: "#FFFFFF", accent: "#E8613C" },
    layers: [rect(3.4, 3, 17.2, 11.6, 1.6), rect(8.6, 6.4, 6.8, 5, 0.8, "accent"), rect(9.8, 7.6, 4.4, 2.6, 0.4), rect(8, 14.6, 8, 6.4, 1, "shade"), diamond(10.2, 16.6, 1.1, 0, "knock"), diamond(13.8, 16.6, 1.1, 0, "knock"), diamond(12, 19, 1.1, 0, "knock"), bar(7, 14.2, 17, 14.2, 1.8, "accent")],
    raster: [
      rect(3.4, 3, 17.2, 11.6, 1.6),
      tone(rect(3.4, 11.6, 17.2, 3, 1.4, "shade")),
      rect(8.6, 6.4, 6.8, 5, 0.8, "accent"),
      rect(9.8, 7.6, 4.4, 2.6, 0.4),
      poly([[7.6, 14.4], [16.4, 14.4], [14.8, 21], [9.2, 21]], "shade", 0.4),
      diamond(10.2, 16.6, 1.1, 0, "knock"),
      diamond(13.8, 16.6, 1.1, 0, "knock"),
      diamond(12, 19, 1.1, 0, "knock"),
      bar(7, 14.2, 17, 14.2, 1.8, "accent"),
    ],
  },
  {
    name: "cone",
    tags: ["shape", "party hat", "primitive", "geometry", "spike"],
    colors: { base: "#5FC46A", shade: "#3D8E48", light: "#A8E6AF", accent: "#2F6E39" },
    layers: [bar(12, 4.4, 12, 8, 2.6), rect(8.6, 8, 6.8, 6, 1), rect(5.8, 13.6, 12.4, 6.4, 2), tone(rect(14.4, 8, 3.8, 12, 1.4, "shade")), bar(10.6, 7, 8.4, 15, 1.1, "light")],
    raster: [
      poly(eggPts(12, 18.8, 8, 2.4, 2.4), "base"),
      poly([[12, 2.6], [20, 18.8], [4, 18.8]], "base", 0.8),
      tone(poly([[12, 2.6], [20, 18.8], [17.4, 20.4], [14.4, 21.1]], "shade", 0.6)),
      bar(10.6, 7, 7.6, 15.6, 1.1, "light"),
    ],
  },
  {
    name: "hay-bale",
    tags: ["hay", "farm", "straw", "feed", "harvest"],
    colors: { base: "#E8C25A", shade: "#C49A2E", light: "#F6E19A", accent: "#A8693A" },
    layers: [rect(2.8, 6, 18.4, 13.6, 2.4), rect(2.8, 6, 18.4, 3.6, 1.8, "light"), tone(bar(5, 12.4, 9, 12.4, 0.9, "shade")), tone(bar(10.6, 15.6, 14.6, 15.6, 0.9, "shade")), tone(bar(17.4, 12, 19.4, 12, 0.9, "shade")), rect(7, 6, 1.6, 13.6, 0, "accent"), rect(15.4, 6, 1.6, 13.6, 0, "accent")],
  },
  {
    name: "rebirth",
    tags: ["prestige", "reset", "reborn", "ascend", "cycle"],
    colors: { base: "#F06292", shade: "#C2185B", light: "#FFFFFF", accent: "#F6C945" },
    layers: [circle(12, 12, 9, "base", -90), circle(12, 12, 9, "light", 90), circle(12, 12, 6.4, "knock"), diamond(12, 12, 3.6, 0.5, "accent"), rect(9.4, 9.4, 5.2, 5.2, 0.5, "accent")],
    raster: [
      poly(bandPts([12, 12, 9], [12, 12, 6.2], 200, 340, 14), "base"),
      poly([[21.77, 8.44], [16.7, 10.29], [19.48, 13.32]], "base", 0.4),
      poly(bandPts([12, 12, 9], [12, 12, 6.2], 20, 160, 14), "light"),
      poly([[2.23, 15.56], [7.3, 13.71], [4.52, 10.68]], "light", 0.4),
      poly(starPts(12, 12.3, 4.2, 1.9), "accent", 0.5),
    ],
  },
  {
    name: "clapperboard",
    tags: ["movie", "film", "cutscene", "video", "action"],
    colors: { base: "#5E6878", shade: "#444C5A", light: "#F2F5F8", accent: "#E9475A" },
    layers: [rect(3, 9.6, 18, 11.4, 1.6), rect(3, 9.6, 18, 3, 0.8, "shade"), bar(3.8, 8.4, 19.4, 4.4, 2.8, "shade"), bar(7.6, 10.2, 8.8, 12, 1.4, "light"), bar(12.4, 10.2, 13.6, 12, 1.4, "light"), bar(6, 15.6, 12.4, 15.6, 1, "light"), bar(6, 18.2, 10, 18.2, 1, "light"), circle(16.4, 17, 1.4, "accent")],
    raster: [
      rect(3, 9.6, 18, 11.4, 1.6),
      rect(3, 9.6, 18, 3, 0.8, "shade"),
      poly([[6, 9.6], [8.4, 9.6], [9.6, 12.6], [7.2, 12.6]], "light"),
      poly([[11, 9.6], [13.4, 9.6], [14.6, 12.6], [12.2, 12.6]], "light"),
      poly([[16, 9.6], [18.4, 9.6], [19.6, 12.6], [17.2, 12.6]], "light"),
      poly([[3, 8.4], [19.4, 3.6], [20.4, 6.4], [3.6, 10.6]], "shade", 0.4),
      poly([[6.4, 7.4], [8.8, 6.7], [10.6, 9.1], [8.2, 9.8]], "light"),
      poly([[11.4, 5.9], [13.8, 5.2], [15.6, 7.6], [13.2, 8.3]], "light"),
      circle(3.8, 9.6, 1, "accent"),
      bar(6, 15.6, 12.4, 15.6, 1, "light"),
      bar(6, 18.2, 10, 18.2, 1, "light"),
      circle(16.4, 17, 1.4, "accent"),
    ],
  },
  {
    name: "helicopter",
    tags: ["chopper", "vehicle", "fly", "air", "transport"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#BFE3FF", accent: "#8A96A3" },
    layers: [bar(7.4, 6.2, 17.6, 6.2, 1.6, "accent"), bar(11.8, 6.4, 11.8, 8, 1.4, "accent"), bar(14, 12.4, 20.6, 10, 2.4), bar(20.4, 10.4, 21.2, 7.4, 1.8), circle(10, 13, 5.8), circle(8, 12.2, 2.9, "light", 180), bar(5.4, 19.8, 14.6, 19.8, 1.4, "accent"), bar(8, 17.6, 7.6, 19.8, 1.2, "accent")],
    raster: [
      bar(7.4, 6.2, 17.6, 6.2, 1.6, "accent"),
      bar(11.8, 6.4, 11.8, 8, 1.4, "accent"),
      bar(14, 12.4, 20.6, 10, 2.4),
      bar(20.4, 10.4, 21.2, 7.4, 1.8),
      poly(eggPts(10, 13, 6.2, 5.8, 5.4), "base"),
      tone(poly(eggPts(10, 13, 6.2, 5.8, 5.4).filter(([, y]) => y >= 13), "shade")),
      circle(8, 12.2, 2.9, "light", 180),
      bar(5.4, 19.8, 14.6, 19.8, 1.4, "accent"),
      bar(8, 17.6, 7.6, 19.8, 1.2, "accent"),
      bar(12.4, 17.6, 12.8, 19.8, 1.2, "accent"),
    ],
  },
  {
    name: "thumbs-down",
    tags: ["dislike", "bad", "reject", "vote", "no"],
    colors: { base: "#F6C945", shade: "#D9A21E", light: "#FFF2B3", accent: "#E9475A" },
    layers: [rect(3, 3.4, 4.8, 10, 1.2, "accent"), bar(10.8, 12.4, 12.4, 19.8, 3.8), rect(8.4, 3, 11.2, 10.6, 2.6), tone(bar(15.4, 6.8, 19, 6.8, 0.9, "shade")), tone(bar(15.4, 10.2, 19, 10.2, 0.9, "shade")), circle(11.4, 18.4, 1, "light")],
  },
  {
    name: "team",
    tags: ["squad", "group", "party", "guild", "members"],
    colors: { base: "#F6C945", shade: "#D9A21E", light: "#FFF6CF", accent: "#3A2A1E" },
    layers: [rect(2.8, 2.8, 8.6, 8.6, 3), rect(12.6, 2.8, 8.6, 8.6, 3), rect(2.8, 12.6, 8.6, 8.6, 3), rect(12.6, 12.6, 8.6, 8.6, 3), circle(7.1, 8.4, 1.8, "accent", 90), circle(16.9, 8.4, 1.8, "accent", 90), circle(7.1, 18.2, 1.8, "accent", 90), circle(16.9, 18.2, 1.8, "accent", 90)],
    raster: TEAM_FACES,
  },
  {
    name: "scissors",
    tags: ["cut", "trim", "craft", "edit", "snip"],
    colors: { base: "#C9D3DE", shade: "#8A96A3", light: "#F2F5F8", accent: "#E9475A" },
    layers: [circle(17.4, 14.4, 3.8, "accent"), circle(14.4, 17.4, 3.8, "accent"), circle(17.4, 14.4, 2.2, "knock"), circle(14.4, 17.4, 2.2, "knock"), bar(12.8, 12.8, 3.2, 5.8, 2.8), bar(12.8, 12.8, 5.8, 3.2, 2.8), circle(12, 12, 1.4, "shade")],
    raster: [
      circle(17.4, 14.4, 3.8, "accent"),
      circle(14.4, 17.4, 3.8, "accent"),
      circle(17.4, 14.4, 2.2, "knock"),
      circle(14.4, 17.4, 2.2, "knock"),
      poly(lensPts([13.6, 13.6], [2.6, 5.4], 1.7), "base", 0.3),
      poly(lensPts([13.6, 13.6], [5.4, 2.6], 1.7), "base", 0.3),
      tone(poly(lensPts([13.6, 13.6], [5.4, 2.6], 1.7, 1), "shade", 0.3)),
      circle(12.2, 12.2, 1.4, "shade"),
    ],
  },
  {
    name: "atom",
    tags: ["science", "research", "lab", "tech", "physics"],
    colors: { base: "#4F9BE0", shade: "#2F6FB8", light: "#BFE3FF", accent: "#E9475A" },
    layers: [circle(12, 12, 9.4), circle(12, 12, 7.8, "knock"), circle(12, 12, 2.8, "accent"), circle(7.3, 3.9, 1.9, "light"), circle(16.7, 20.1, 1.5, "light")],
    raster: [
      poly(ellipseRing(12, 12, 9.4, 3.6, 1.6, 0), "base"),
      poly(ellipseRing(12, 12, 9.4, 3.6, 1.6, 60), "base"),
      poly(ellipseRing(12, 12, 9.4, 3.6, 1.6, 120), "shade"),
      circle(12, 12, 2.8, "accent"),
      circle(7.3, 3.9, 1.9, "light"),
      circle(16.7, 20.1, 1.5, "light"),
    ],
  },
  // Stage 5 (ADR-034).
  {
    name: "fist",
    tags: ["punch", "fight", "attack", "strength", "power"],
    colors: { base: "#F6C945", shade: "#D9A21E", light: "#FFF2B3", accent: "#E9475A" },
    layers: [rect(4.4, 7, 15.2, 10.6, 3.2), circle(7.2, 7.4, 2.6), circle(12, 6.8, 2.6), circle(16.8, 7.4, 2.6), tone(bar(9.6, 5.6, 9.6, 10.4, 0.9, "shade")), tone(bar(14.4, 5.6, 14.4, 10.4, 0.9, "shade")), tone(bar(5.8, 14.6, 13.8, 13, 0.9, "shade")), rect(6.4, 17, 11.2, 4.6, 1.2, "accent")],
    raster: [
      rect(4.4, 7, 15.2, 10.6, 3.2),
      circle(7.2, 7.4, 2.6),
      circle(12, 6.8, 2.6),
      circle(16.8, 7.4, 2.6),
      tone(rect(15.4, 8.4, 4.2, 9.2, 2, "shade")),
      tone(bar(9.6, 5.6, 9.6, 10.4, 0.9, "shade")),
      tone(bar(14.4, 5.6, 14.4, 10.4, 0.9, "shade")),
      tone(bar(5.8, 14.8, 13.8, 13.2, 2.8, "shade")),
      bar(5.8, 13.8, 13.8, 12.2, 2.8),
      rect(6.4, 17, 11.2, 4.6, 1.2, "accent"),
      circle(6.4, 6.6, 0.9, "light"),
    ],
  },
  {
    name: "ruby",
    tags: ["gem", "jewel", "red", "precious", "currency"],
    colors: { base: "#E5394B", shade: "#A81D33", light: "#FF9AA6", accent: "#7A1022" },
    layers: [rect(3.4, 4.4, 17.2, 15.2, 4.2), rect(3.4, 4.4, 17.2, 6, 4.2, "light"), rect(14.6, 4.4, 6, 15.2, 4.2, "shade"), rect(3.4, 13.6, 17.2, 6, 4.2, "accent"), rect(7.8, 8.4, 8.4, 7.2, 1, "base"), bar(9.6, 12.6, 12, 10.2, 0.9, "light")],
    raster: [
      poly([[7.6, 4.4], [16.4, 4.4], [20.6, 8.6], [20.6, 15.4], [16.4, 19.6], [7.6, 19.6], [3.4, 15.4], [3.4, 8.6]], "base", 0.5),
      poly([[3.4, 15.4], [3.4, 8.6], [7.6, 4.4], [16.4, 4.4], [14.4, 8.4], [9.6, 8.4], [7.8, 10.2], [7.8, 13.8]], "light", 0.3),
      poly([[20.6, 8.6], [20.6, 15.4], [16.4, 19.6], [14.4, 15.6], [16.2, 13.8], [16.2, 10.2]], "shade", 0.3),
      poly([[16.4, 19.6], [7.6, 19.6], [9.6, 15.6], [14.4, 15.6]], "accent", 0.3),
      bar(9.6, 12.6, 12, 10.2, 0.9, "light"),
    ],
  },
  {
    name: "topaz",
    tags: ["gem", "jewel", "amber", "precious", "pear"],
    colors: { base: "#F5A623", shade: "#C27510", light: "#FFE0A3", accent: "#9A5508" },
    layers: [circle(12, 14.4, 7), diamond(12, 10, 7.2, 2), tone(circle(12, 14.4, 7, "shade", 0)), tone(diamond(12, 10, 7.2, 2, "shade", 0)), circle(12, 14.4, 3.4, "light"), diamond(12, 11.4, 3.4, 0.6, "light"), circle(8.8, 12.4, 0.9, "light")],
    raster: [
      poly([[12, 2.8], ...arcPts(12, 14.4, 7, -37.1, 217.1, 28)], "base", 0.5),
      tone(poly([[12, 2.8], ...arcPts(12, 14.4, 7, -37.1, 90, 14)], "shade", 0.3)),
      bar(12, 3.6, 12, 8, 0.7, "accent"),
      bar(5.4, 14.4, 8.6, 14.4, 0.7, "accent"),
      bar(15.4, 14.4, 18.6, 14.4, 0.7, "accent"),
      bar(12, 17.8, 12, 21, 0.7, "accent"),
      poly([[12, 8], ...arcPts(12, 14.4, 3.6, -34.2, 214.2, 20)], "light", 0.3),
      tone(poly([[12, 8], ...arcPts(12, 14.4, 3.6, -34.2, 90, 10)], "base", 0.3)),
      circle(9, 11.8, 0.8, "light"),
    ],
  },
  {
    name: "net",
    tags: ["bug net", "catch", "capture", "pet", "collect"],
    colors: { base: "#EEF2F6", shade: "#8A96A3", light: "#FFFFFF", accent: "#A8693A" },
    layers: [bar(9.2, 14.8, 3.8, 20.2, 2.4, "accent"), circle(3.8, 20.2, 1.5, "accent"), circle(14.4, 9.6, 7.4, "shade"), circle(14.4, 9.6, 6, "base"), diamond(12.9, 8.1, 1.25, 0, "knock"), diamond(15.9, 8.1, 1.25, 0, "knock"), diamond(12.9, 11.1, 1.25, 0, "knock"), diamond(15.9, 11.1, 1.25, 0, "knock")],
    raster: [
      bar(7.6, 9.6, 3.6, 20, 2.2, "accent"),
      circle(3.6, 20, 1.4, "accent"),
      poly([[7.8, 8.5], [9.4, 14], [13.4, 18.6], [16.6, 20.6], [18.8, 17], [20.6, 11], [20.6, 5.1]]),
      tone(poly([[17.2, 7.6], [20.6, 5.1], [20.6, 11], [18.8, 17], [16.6, 20.6], [16.4, 13]], "shade")),
      ...NET_HOLES,
      poly(turnPts(eggPts(14.2, 6.8, 6.6, 3.2, 3.2, 32), -15, [14.2, 6.8]), "light"),
      poly(ellipseRing(14.2, 6.8, 6.6, 3.2, 1.4, -15), "shade"),
    ],
  },
  {
    name: "marshmallow",
    tags: ["campfire", "snack", "sweet", "roast", "candy"],
    colors: { base: "#F8E7D6", shade: "#E2B68A", light: "#FFFFFF", accent: "#9C6234" },
    layers: [bar(12, 14, 12, 21.4, 2, "accent"), rect(4.6, 3.6, 14.8, 11.6, 4), tone(rect(13.6, 3.6, 5.8, 11.6, 2.8, "shade")), rect(4.6, 3.6, 14.8, 4.4, 2.2, "light"), tone(rect(4.6, 11.4, 14.8, 3.8, 1.9, "shade")), bar(7.4, 9.4, 7.4, 11.4, 1.2, "light")],
    raster: [
      bar(12, 14, 12, 21.4, 2, "accent"),
      rect(4.6, 3.6, 14.8, 11.6, 4),
      tone(rect(13.6, 3.6, 5.8, 11.6, 2.8, "shade")),
      poly(eggPts(12, 5.8, 7.4, 2.2, 2.2, 32), "light"),
      tone(poly([[4.6, 11.4], [19.4, 11.4], [19.4, 11.6], ...arcPts(15.4, 11.2, 4, 0, 90, 6), ...arcPts(8.6, 11.2, 4, 90, 180, 6)], "shade", 0.2)),
      circle(8.4, 12.8, 0.7, "accent"),
      circle(15.8, 13.2, 0.6, "accent"),
      bar(7.4, 9.4, 7.4, 10.8, 1.2, "light"),
    ],
  },
  {
    name: "ore",
    tags: ["mining", "mineral", "gold ore", "resource", "vein"],
    colors: { base: "#8C96A1", shade: "#646E7A", light: "#C9D1D9", accent: "#F6C945" },
    layers: [rect(3.2, 7.4, 17.6, 12.4, 4.2), circle(10.4, 8.8, 4.8), tone(rect(13.8, 10.4, 7, 9.4, 2.8, "shade")), diamond(8, 14.4, 2.6, 0.4, "accent"), diamond(15.2, 9.6, 2.2, 0.4, "accent"), diamond(14.4, 16, 1.8, 0.4, "accent"), circle(8.2, 6.8, 1.2, "light")],
    raster: [
      poly([[3.4, 18.6], [2.8, 12.6], [5.6, 7.4], [10.6, 4.2], [16.4, 5.2], [20.6, 10], [21.2, 16], [18.4, 19.8], [7.4, 20.2]], "base", 0.8),
      tone(poly([[14, 11.4], [20.6, 10], [21.2, 16], [18.4, 19.8], [12.6, 20]], "shade", 0.4)),
      tone(poly([[5.6, 7.4], [10.6, 4.2], [13.6, 6.6], [8.6, 10.2]], "light", 0.4)),
      poly(ngonPts(8, 14.6, 2.8, 6), "accent", 0.3),
      poly(ngonPts(15.2, 9, 2.4, 6, 0), "accent", 0.3),
      poly(ngonPts(14.8, 16.2, 2, 6), "accent", 0.3),
      circle(7.2, 13.6, 0.7, "light"),
      circle(14.4, 8.2, 0.6, "light"),
    ],
  },
  {
    name: "circus",
    tags: ["tent", "carnival", "fair", "show", "event"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#F7F3EE", accent: "#F6C945" },
    layers: [diamond(12, 11.4, 8.4, 1, "base", -90), diamond(12, 11.4, 3.6, 0.4, "light", -90), rect(4, 11, 16, 10.2, 1), rect(6.6, 12, 2.6, 9.2, 0, "light"), rect(14.8, 12, 2.6, 9.2, 0, "light"), rect(9.6, 14.4, 4.8, 6.8, 2.4, "shade"), circle(12, 2.8, 1.3, "accent")],
    raster: [
      bar(12, 3.4, 12, 1.4, 0.8, "shade"),
      poly([[12.4, 1.2], [15.4, 2], [12.4, 2.8]], "accent", 0.2),
      poly([[12, 3], [20.8, 11.6], [3.2, 11.6]], "base", 0.6),
      poly([[12, 3], [6.4, 11.6], [9.2, 11.6]], "light", 0.2),
      poly([[12, 3], [14.8, 11.6], [17.6, 11.6]], "light", 0.2),
      rect(4.4, 11, 15.2, 10.2, 0.8),
      rect(6.6, 12, 2.6, 9.2, 0, "light"),
      rect(14.8, 12, 2.6, 9.2, 0, "light"),
      rect(9.6, 14.4, 4.8, 6.8, 2.4, "shade"),
      circle(4.9, 11.8, 1.9, "light"),
      circle(8.45, 11.8, 1.9),
      circle(12, 11.8, 1.9, "light"),
      circle(15.55, 11.8, 1.9),
      circle(19.1, 11.8, 1.9, "light"),
    ],
  },
  {
    name: "tape",
    tags: ["duct tape", "repair", "fix", "stick", "build"],
    colors: { base: "#AEB8C3", shade: "#7F8B98", light: "#DCE3EA", accent: "#C9A274" },
    layers: [rect(15.2, 10.6, 4.2, 10.8, 0.4), tone(rect(17.4, 10.6, 2, 10.8, 0.4, "shade")), circle(11, 10.6, 8.4), tone(circle(11, 10.6, 8.4, "shade", 0)), circle(11, 10.6, 4.4, "accent"), circle(11, 10.6, 3, "knock"), circle(6.8, 6.4, 1.2, "light")],
    raster: [
      poly([[15.2, 10.6], [19.4, 10.6], [19.4, 21.4], [18.35, 20.4], [17.3, 21.4], [16.25, 20.4], [15.2, 21.4]]),
      tone(poly([[17.4, 10.6], [19.4, 10.6], [19.4, 21.4], [18.35, 20.4], [17.4, 21.3]], "shade")),
      circle(11, 10.6, 8.4),
      tone(circle(11, 10.6, 8.4, "shade", 0)),
      circle(11, 10.6, 4.4, "accent"),
      circle(11, 10.6, 3, "knock"),
      poly(bandPts([11, 10.6, 7.6], [11, 10.6, 6.8], 190, 250, 8), "light"),
    ],
  },
  {
    name: "saber",
    tags: ["energy sword", "laser", "blade", "weapon", "glow"],
    colors: { base: "#5EE0FF", shade: "#2FA8D6", light: "#F2FDFF", accent: "#5E6878" },
    layers: [bar(10, 14, 19.6, 4.4, 4.4), bar(10.4, 13.6, 19.4, 4.6, 1.8, "light"), bar(4.2, 19.8, 9.6, 14.4, 3, "accent"), bar(6.8, 11.6, 12.4, 17.2, 2.6, "shade"), tone(bar(5.4, 17.4, 6.6, 18.6, 3.2, "shade")), circle(3.8, 20.2, 1.5, "shade")],
  },
  {
    name: "bamboo",
    tags: ["plant", "panda", "nature", "stalk", "zen"],
    colors: { base: "#7CC35A", shade: "#4F9437", light: "#C8EBA6", accent: "#3D7A2A" },
    layers: [rect(4.6, 2.8, 5.2, 18.4, 1.8), tone(rect(7.8, 2.8, 2, 18.4, 1, "shade")), rect(13.6, 7, 5.2, 14.2, 1.8), tone(rect(16.8, 7, 2, 14.2, 1, "shade")), bar(4.2, 9, 10.2, 9, 1.4, "accent"), bar(4.2, 15.4, 10.2, 15.4, 1.4, "accent"), bar(13.2, 13.6, 19.2, 13.6, 1.4, "accent"), bar(10.6, 8.4, 16.6, 3.8, 2.4, "accent")],
    raster: [
      rect(4.6, 2.8, 5.2, 18.4, 1.8),
      tone(rect(7.8, 2.8, 2, 18.4, 1, "shade")),
      rect(13.6, 7, 5.2, 14.2, 1.8),
      tone(rect(16.8, 7, 2, 14.2, 1, "shade")),
      bar(4.2, 9, 10.2, 9, 1.4, "accent"),
      bar(4.2, 15.4, 10.2, 15.4, 1.4, "accent"),
      bar(13.2, 13.6, 19.2, 13.6, 1.4, "accent"),
      poly(lensPts([9.8, 8.8], [17.4, 3.2], 1.7), "accent", 0.3),
      poly(lensPts([18.4, 13.2], [21.4, 9.4], 1.1), "accent", 0.3),
      bar(6.2, 4.6, 6.2, 7.4, 1, "light"),
      bar(15.2, 8.6, 15.2, 11.8, 1, "light"),
    ],
  },
  {
    name: "bed",
    tags: ["sleep", "rest", "respawn", "home", "furniture"],
    colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#F2F5F8", accent: "#A8693A" },
    layers: [rect(2.8, 5, 3.6, 16.2, 1.2, "accent"), rect(2.8, 15, 18.4, 3.4, 1, "accent"), rect(18.4, 15, 2.8, 6.2, 0.8, "accent"), rect(5.8, 10.6, 15.4, 5.6, 1.8), tone(rect(5.8, 14, 15.4, 2.2, 1, "shade")), rect(6.6, 7.8, 5.6, 3.8, 1.8, "light"), rect(12.6, 10.6, 1.4, 5.6, 0.4, "light")],
  },
  {
    name: "tip-jar",
    tags: ["donate", "tip", "money", "support", "jar"],
    colors: { base: "#CFEAF6", shade: "#9CCBE0", light: "#FFFFFF", accent: "#F2B33D" },
    layers: [rect(5, 6.6, 14, 14.6, 3.6), rect(5.6, 12.4, 12.8, 8.2, 3, "accent"), circle(8.6, 12.8, 2.2, "accent"), circle(12.4, 12.2, 2.2, "accent"), circle(15.8, 12.8, 2.2, "accent"), rect(6.4, 3.4, 11.2, 3.6, 1.2, "shade"), bar(7.4, 8.6, 7.4, 10.6, 1.2, "light")],
    raster: [
      rect(5, 6.6, 14, 14.6, 3.6),
      tone(rect(15.4, 6.6, 3.6, 14.6, 2, "shade")),
      rect(5.6, 12.4, 12.8, 8.2, 3, "accent"),
      circle(8.6, 12.8, 2.2, "accent"),
      circle(12.4, 12.2, 2.2, "accent"),
      circle(15.8, 12.8, 2.2, "accent"),
      bar(10.6, 16.4, 13.6, 16.4, 1, "light"),
      rect(6.4, 3.4, 11.2, 3.6, 1.2, "shade"),
      bar(10.2, 5.2, 13.8, 5.2, 0.9, "accent"),
      bar(7.4, 8.6, 7.4, 10.6, 1.2, "light"),
    ],
  },
  {
    name: "snowball",
    tags: ["winter", "throw", "snow", "ice", "freeze"],
    colors: { base: "#EEF6FC", shade: "#BCD3E6", light: "#FFFFFF", accent: "#8FB5D6" },
    layers: [circle(12, 13, 7.8), circle(5.2, 9.4, 3), circle(14, 5.6, 3), circle(18.2, 16.4, 3.2), tone(circle(12, 13, 7.8, "shade", 0)), tone(circle(18.2, 16.4, 3.2, "shade", 0)), circle(9.4, 15.6, 1, "accent"), circle(15, 11.4, 0.9, "accent")],
    raster: [
      circle(12, 13, 7.8),
      circle(5.2, 9.4, 3),
      circle(14, 5.6, 3),
      circle(18.2, 16.4, 3.2),
      circle(8.6, 19, 2.4),
      tone(circle(12, 13, 7.8, "shade", 0)),
      tone(circle(18.2, 16.4, 3.2, "shade", 0)),
      circle(9.4, 15.6, 1, "accent"),
      circle(15, 11.4, 0.9, "accent"),
      circle(12.4, 17.6, 0.7, "accent"),
      circle(6.4, 8.4, 1.1, "light"),
    ],
  },
  {
    name: "calculator",
    tags: ["math", "numbers", "count", "stats", "compute"],
    colors: { base: "#4A5260", shade: "#343A45", light: "#E8EDF2", accent: "#7FD99A" },
    layers: [rect(4.4, 2.6, 15.2, 18.8, 2.6), rect(6.4, 4.6, 11.2, 4.6, 1, "accent"), bar(10.4, 6.9, 15.6, 6.9, 1.2, "shade"), rect(6.4, 11, 3.4, 3.4, 0.8, "light"), rect(10.4, 11, 3.4, 3.4, 0.8, "light"), rect(6.4, 15.4, 3.4, 3.4, 0.8, "light"), rect(10.4, 15.4, 3.4, 3.4, 0.8, "light"), rect(14.4, 11, 3.2, 7.8, 0.8, "accent")],
  },
  {
    name: "seeds",
    tags: ["seed packet", "farming", "plant", "grow", "sow"],
    colors: { base: "#E8D3A8", shade: "#C4AA78", light: "#FFF6E0", accent: "#5FAF5A" },
    layers: [rect(4.6, 3, 14.8, 18.4, 1.4), tone(rect(16.2, 3, 3.2, 18.4, 1, "shade")), rect(4.6, 3, 14.8, 3.2, 0.8, "shade"), circle(12, 13.6, 5.4, "light"), bar(12, 17.4, 12, 12.4, 1.4, "accent"), circle(9.6, 11.6, 2.2, "accent"), circle(14.4, 11, 2.2, "accent")],
    raster: [
      rect(4.6, 3, 14.8, 18.4, 1.4),
      tone(rect(16.2, 3, 3.2, 18.4, 1, "shade")),
      poly([[4.6, 3], [19.4, 3], [19.4, 6.2], [18.47, 5.4], [17.55, 6.2], [16.62, 5.4], [15.7, 6.2], [14.77, 5.4], [13.85, 6.2], [12.92, 5.4], [12, 6.2], [11.07, 5.4], [10.15, 6.2], [9.22, 5.4], [8.3, 6.2], [7.37, 5.4], [6.45, 6.2], [5.52, 5.4], [4.6, 6.2]], "shade"),
      circle(12, 13.6, 5.4, "light"),
      rect(8.2, 16.4, 7.6, 2.4, 1.2, "shade"),
      bar(12, 17, 12, 12.4, 1.2, "accent"),
      poly(lensPts([12, 12.8], [7.6, 10.4], 1.6), "accent", 0.2),
      poly(lensPts([12, 12.2], [16.4, 9.4], 1.6), "accent", 0.2),
    ],
  },
  {
    name: "tire",
    tags: ["tyre", "wheel", "car", "vehicle", "rubber"],
    colors: { base: "#4F5764", shade: "#383F4A", light: "#9AA6B2", accent: "#C9D3DE" },
    layers: [circle(12, 12, 9.4), tone(circle(12, 12, 9.4, "shade", 0)), circle(12, 12, 5.4, "accent"), circle(12, 12, 3.8, "shade"), circle(12, 12, 1.6, "accent"), circle(12, 9.4, 0.6, "light"), circle(14.4, 13.4, 0.6, "light"), circle(9.6, 13.4, 0.6, "light")],
    raster: [
      circle(12, 12, 9.6),
      tone(circle(12, 12, 9.6, "shade", 0)),
      ...TIRE_TREAD,
      poly(bandPts([12, 12, 7.8], [12, 12, 7], 200, 250, 8), "light"),
      circle(12, 12, 5.6, "accent"),
      circle(12, 12, 4, "shade"),
      circle(12, 12, 1.8, "accent"),
      ...[0, 1, 2, 3, 4].map((i) => circle(round3(12 + 2.9 * Math.cos(((-90 + 72 * i) * Math.PI) / 180)), round3(12 + 2.9 * Math.sin(((-90 + 72 * i) * Math.PI) / 180)), 0.6, "light")),
    ],
  },
  {
    name: "train",
    tags: ["subway", "metro", "rail", "transport", "travel"],
    colors: { base: "#E9475A", shade: "#B42B40", light: "#D6EEFF", accent: "#3A3F4B" },
    layers: [rect(5, 2.6, 14, 16.4, 4.2), rect(6.8, 4.8, 10.4, 5.6, 1.6, "light"), rect(5, 11.6, 14, 1.6, 0, "shade"), circle(8.6, 15, 1.4, "light"), circle(15.4, 15, 1.4, "light"), rect(7, 18.4, 10, 1.8, 0.6, "accent"), bar(6.4, 19.2, 4.4, 21.6, 1.2, "accent"), bar(17.6, 19.2, 19.6, 21.6, 1.2, "accent")],
    raster: [
      rect(5, 2.6, 14, 16.4, 4.2),
      tone(rect(15.6, 2.6, 3.4, 16.4, 2, "shade")),
      rect(6.8, 4.8, 10.4, 5.6, 1.6, "light"),
      tone(poly([[12.6, 4.8], [17.2, 4.8], [17.2, 6.6], [14.4, 10.4], [9.6, 10.4]], "shade", 0.4)),
      rect(5, 11.6, 14, 1.6, 0, "shade"),
      circle(8.6, 15, 1.4, "light"),
      circle(15.4, 15, 1.4, "light"),
      rect(7, 18.4, 10, 1.8, 0.6, "accent"),
      bar(6.4, 19.2, 4.4, 21.6, 1.2, "accent"),
      bar(17.6, 19.2, 19.6, 21.6, 1.2, "accent"),
    ],
  },
  {
    name: "locomotive",
    tags: ["steam train", "engine", "rail", "transport", "railway"],
    colors: { base: "#4F5868", shade: "#353C48", light: "#F6C945", accent: "#E9475A" },
    layers: [rect(3, 9, 12.4, 7.6, 3.4), rect(13.6, 4.6, 7.6, 12, 1, "accent"), rect(15.4, 6.6, 4, 3.6, 0.8, "light"), rect(5.2, 4.2, 3.4, 5.6, 0.8), circle(6.8, 18.6, 2.6, "shade"), circle(12.2, 18.6, 2.6, "shade"), circle(18, 18.6, 2.6, "shade"), circle(3.6, 10.6, 1.2, "light")],
    raster: [
      rect(3, 9, 12.4, 7.6, 3.4),
      tone(rect(3, 13.6, 12.4, 3, 1.5, "shade")),
      rect(13.6, 4.6, 7.6, 12, 1, "accent"),
      rect(13, 3.6, 8.8, 1.8, 0.6, "shade"),
      rect(15.4, 6.6, 4, 3.6, 0.8, "light"),
      poly([[5.6, 9.4], [8.2, 9.4], [9, 4.4], [4.8, 4.4]], "base", 0.3),
      rect(4.4, 3.4, 4.8, 1.8, 0.6, "shade"),
      rect(9.8, 7.4, 2.4, 2, 1, "light"),
      poly([[2.4, 16.2], [5.2, 16.2], [5.2, 20.4], [2.6, 20.4]], "accent", 0.3),
      circle(6.8, 18.6, 2.6, "shade"),
      circle(12.2, 18.6, 2.6, "shade"),
      circle(18, 18.6, 2.6, "shade"),
      circle(6.8, 18.6, 0.9, "accent"),
      circle(12.2, 18.6, 0.9, "accent"),
      circle(18, 18.6, 0.9, "accent"),
      bar(6.8, 18.6, 12.2, 18.6, 0.8, "light"),
      circle(3.6, 10.6, 1.2, "light"),
    ],
  },
  {
    name: "glass",
    tags: ["drink", "juice", "cup", "beverage", "refresh"],
    colors: { base: "#D6EEFA", shade: "#A7CDE3", light: "#FFFFFF", accent: "#F28C28" },
    layers: [bar(13.6, 12, 17.8, 2.2, 1.4, "accent"), rect(6, 4, 12, 17.4, 2.2), rect(6.8, 9.4, 10.4, 11.2, 1.8, "accent"), diamond(10, 10.6, 1.8, 0.3, "light"), bar(8.2, 5.6, 8.2, 7.6, 1.2, "light"), tone(rect(14.8, 4, 3.2, 5.4, 1.4, "shade"))],
    raster: [
      bar(13.6, 12, 17.8, 2.2, 1.4, "accent"),
      poly([[5.4, 3.6], [18.6, 3.6], [17.2, 21.2], [6.8, 21.2]], "base", 0.6),
      tone(poly([[15.2, 3.6], [18.6, 3.6], [17.2, 21.2], [14.4, 21.2]], "shade", 0.4)),
      poly([[6.3, 9.2], [17.7, 9.2], [16.7, 20.2], [7.3, 20.2]], "accent", 0.4),
      poly(eggPts(12, 9.2, 5.7, 0.8, 0.8, 24), "accent"),
      diamond(10, 10.8, 1.8, 0.3, "light"),
      bar(8, 5.6, 8.6, 15.4, 1.1, "light"),
    ],
  },
  {
    name: "energy-drink",
    tags: ["can", "soda", "boost", "drink", "power"],
    colors: { base: "#2FBF71", shade: "#1E8A50", light: "#E3EBF0", accent: "#F6C945" },
    layers: [rect(6, 4.2, 12, 16.6, 2.4), tone(rect(14.6, 4.2, 3.4, 16.6, 1.6, "shade")), rect(6.6, 2.4, 10.8, 2.6, 1, "light"), rect(6.6, 19.6, 10.8, 2, 1, "light"), bar(13.4, 6.8, 10, 12.4, 2.2, "accent"), bar(10, 12.4, 14, 11.6, 2.2, "accent"), bar(14, 11.6, 10.6, 17.4, 2.2, "accent"), bar(8, 6.6, 8, 9.4, 1.2, "light")],
    raster: [
      rect(6, 4.2, 12, 16.6, 2.4),
      tone(rect(14.6, 4.2, 3.4, 16.6, 1.6, "shade")),
      rect(6.6, 2.4, 10.8, 2.6, 1, "light"),
      rect(6.6, 19.6, 10.8, 2, 1, "light"),
      poly([[12.6, 5.8], [8.6, 12.8], [11.6, 12.8], [10.4, 18.4], [15.4, 10.8], [12.4, 10.8], [14.6, 5.8]], "accent", 0.5),
      bar(8, 6.6, 8, 9.4, 1.2, "light"),
    ],
  },
  {
    name: "water-gun",
    tags: ["squirt gun", "toy", "splash", "summer", "blaster"],
    colors: { base: "#F28C28", shade: "#C2581A", light: "#BFE3FF", accent: "#4F9BE0" },
    layers: [circle(11, 7.4, 3.6, "accent"), bar(4.6, 11, 16.4, 11, 4.4), tone(bar(5, 12.6, 16, 12.6, 1.4, "shade")), rect(16, 9.8, 4, 2.4, 0.8, "shade"), bar(7.4, 12.4, 5.6, 19.4, 3.4), bar(10.6, 13.2, 11.4, 15.8, 1.2, "shade"), circle(21.6, 11, 0.9, "accent"), circle(9.8, 6.2, 1, "light")],
    raster: [
      circle(11, 7.4, 3.6, "accent"),
      rect(10.2, 3, 1.6, 1.4, 0.4, "shade"),
      bar(4.6, 11, 16.4, 11, 4.4),
      tone(bar(5, 12.6, 16, 12.6, 1.4, "shade")),
      rect(16, 9.8, 4, 2.4, 0.8, "shade"),
      bar(7.4, 12.4, 5.6, 19.4, 3.4),
      tone(bar(8.4, 14, 7, 19.6, 1.2, "shade")),
      bar(10.6, 13.2, 11.4, 15.8, 1.2, "shade"),
      circle(21.6, 11, 0.9, "accent"),
      circle(21, 8.2, 0.6, "accent"),
      circle(9.8, 6.2, 1, "light"),
    ],
  },
  {
    name: "paint-roller",
    tags: ["paint", "decorate", "wall", "colour", "build"],
    colors: { base: "#4F9BE0", shade: "#2F6FB8", light: "#BFE3FF", accent: "#B4BFCB" },
    layers: [rect(2.8, 3, 15, 6.4, 3.2), tone(rect(2.8, 6.8, 15, 2.6, 1.3, "shade")), bar(5.4, 4.8, 12, 4.8, 1, "light"), bar(17.4, 6.2, 20.4, 6.2, 1.4, "accent"), bar(20.4, 6.2, 20.4, 11.6, 1.4, "accent"), bar(20.4, 11.6, 12.4, 13.4, 1.4, "accent"), bar(12.4, 13.4, 12.4, 21, 3, "accent")],
    raster: [
      rect(2.8, 3, 15, 6.4, 3.2),
      tone(rect(2.8, 6.8, 15, 2.6, 1.3, "shade")),
      bar(5.4, 4.8, 12, 4.8, 1, "light"),
      bar(17.4, 6.2, 20.4, 6.2, 1.4, "accent"),
      bar(20.4, 6.2, 20.4, 11.6, 1.4, "accent"),
      bar(20.4, 11.6, 12.4, 13.4, 1.4, "accent"),
      bar(12.4, 13.4, 12.4, 15.4, 1.6, "accent"),
      rect(10.8, 15, 3.2, 6.6, 1.4, "shade"),
      circle(6.4, 11.6, 1.1),
    ],
  },
  {
    name: "remote",
    tags: ["remote control", "tv", "channel", "controls", "device"],
    colors: { base: "#4A5260", shade: "#343A45", light: "#E8EDF2", accent: "#E9475A" },
    layers: [rect(7.2, 2.6, 9.6, 18.8, 4.2), circle(12, 5.8, 1.3, "accent"), circle(12, 10.8, 2.8, "light"), circle(12, 10.8, 1.2, "shade"), circle(9.8, 15.2, 1, "light"), circle(14.2, 15.2, 1, "light"), circle(9.8, 18.2, 1, "light"), circle(14.2, 18.2, 1, "light")],
    raster: [
      rect(7.2, 2.6, 9.6, 18.8, 4.2),
      tone(rect(14, 2.6, 2.8, 18.8, 1.4, "shade")),
      circle(12, 5.8, 1.3, "accent"),
      circle(12, 10.8, 2.8, "light"),
      circle(12, 10.8, 1.2, "shade"),
      circle(9.8, 15.2, 1, "light"),
      circle(14.2, 15.2, 1, "light"),
      circle(9.8, 18.2, 1, "light"),
      circle(14.2, 18.2, 1, "light"),
    ],
  },
  {
    name: "canoe",
    tags: ["boat", "paddle", "river", "row", "travel"],
    colors: { base: "#D9844A", shade: "#A85F2E", light: "#F4C59A", accent: "#8A5A2B" },
    layers: [bar(17.4, 3.4, 11.4, 15, 1.4, "accent"), bar(10.8, 16.2, 8.6, 20.4, 3, "accent"), rect(3, 11.8, 18, 5.6, 2.8), tone(rect(3, 14.4, 18, 3, 1.5, "shade")), rect(2.6, 11.4, 18.8, 1.6, 0.8, "light"), bar(3.4, 12.2, 2.6, 10.4, 1.4), bar(20.6, 12.2, 21.4, 10.4, 1.4)],
    raster: [
      bar(17.4, 3.4, 11.4, 15, 1.4, "accent"),
      poly(lensPts([11.6, 14.6], [8.2, 21.2], 1.8), "accent", 0.3),
      poly([[2.2, 10.4], [4.6, 12.4], [19.4, 12.4], [21.8, 10.4], [20.8, 14], [17.6, 17.4], [6.4, 17.4], [3.2, 14]], "base", 0.6),
      tone(poly([[3.1, 14.6], [20.9, 14.6], [20.4, 15], [17.6, 17.4], [6.4, 17.4], [3.6, 15]], "shade", 0.4)),
      poly([[2.2, 10.4], [4.6, 12.4], [19.4, 12.4], [21.8, 10.4], [21.5, 11.6], [19.6, 13.6], [4.4, 13.6], [2.5, 11.6]], "light", 0.3),
      rect(8.4, 12.4, 1.4, 1.2, 0, "accent"),
      rect(14.2, 12.4, 1.4, 1.2, 0, "accent"),
    ],
  },
  {
    name: "sticky-note",
    tags: ["note", "memo", "reminder", "todo", "paper"],
    colors: { base: "#F8D74A", shade: "#D9B21E", light: "#FFF1A8", accent: "#B58A12" },
    layers: [rect(3.4, 3.4, 17.2, 17.2, 1.2), rect(3.4, 3.4, 17.2, 3.4, 1.2, "light"), bar(6.6, 9.8, 17.4, 9.8, 1.2, "accent"), bar(6.6, 13.2, 17.4, 13.2, 1.2, "accent"), bar(6.6, 16.6, 12.4, 16.6, 1.2, "accent"), diamond(20.6, 20.6, 4, 0, "knock")],
    raster: [
      poly([[3.4, 3.4], [20.6, 3.4], [20.6, 15.4], [15.4, 20.6], [3.4, 20.6]], "base", 0.6),
      rect(3.4, 3.4, 17.2, 3.4, 1.2, "light"),
      bar(6.6, 9.8, 17.4, 9.8, 1.2, "accent"),
      bar(6.6, 13.2, 15.4, 13.2, 1.2, "accent"),
      bar(6.6, 16.6, 11.4, 16.6, 1.2, "accent"),
      poly([[20.6, 15.4], [15.4, 15.4], [15.4, 20.6]], "shade", 0.4),
    ],
  },
  {
    name: "football",
    tags: ["american football", "rugby", "sport", "throw", "touchdown"],
    colors: { base: "#A0522D", shade: "#7A3A1E", light: "#D99A6C", accent: "#F7F3EE" },
    layers: [bar(7, 17, 17, 7, 9.6), bar(9.6, 14.4, 14.4, 9.6, 1, "accent"), bar(9.6, 12.8, 11.2, 14.4, 0.9, "accent"), bar(11.2, 11.2, 12.8, 12.8, 0.9, "accent"), bar(12.8, 9.6, 14.4, 11.2, 0.9, "accent"), bar(4.6, 15.4, 8.6, 19.4, 1.2, "accent"), bar(15.4, 4.6, 19.4, 8.6, 1.2, "accent"), circle(8.4, 11.4, 1, "light")],
    raster: [
      poly(lensPts([3, 21], [21, 3], 5.6, 0, 16), "base", 0.4),
      tone(poly(lensPts([3, 21], [21, 3], 5.6, 1, 16), "shade", 0.4)),
      bar(4.55, 15.35, 8.65, 19.45, 1.2, "accent"),
      bar(15.35, 4.55, 19.45, 8.65, 1.2, "accent"),
      bar(9.6, 14.4, 14.4, 9.6, 1, "accent"),
      bar(9.6, 12.8, 11.2, 14.4, 0.9, "accent"),
      bar(11.2, 11.2, 12.8, 12.8, 0.9, "accent"),
      bar(12.8, 9.6, 14.4, 11.2, 0.9, "accent"),
      circle(8, 11, 0.9, "light"),
    ],
  },
  {
    name: "bowl",
    tags: ["ramen", "soup", "food", "meal", "noodles"],
    colors: { base: "#E9534A", shade: "#B03A33", light: "#FFE6B0", accent: "#8A5A2B" },
    layers: [bar(12.6, 10.8, 20.4, 3.4, 1.2, "accent"), bar(14.2, 11.4, 21.4, 5.2, 1.2, "accent"), rect(3.2, 9.4, 17.6, 3.6, 1.8), rect(4.4, 9.9, 15.2, 2.6, 1.3, "light"), circle(12, 11.2, 8.8, "base", 90), rect(8.4, 18.8, 7.2, 2.4, 1, "shade"), bar(6.4, 14.8, 17.6, 14.8, 1, "light")],
    raster: [
      bar(12.6, 10.8, 20.4, 3.4, 1.2, "accent"),
      bar(14.2, 11.4, 21.4, 5.2, 1.2, "accent"),
      rect(8.4, 18.8, 7.2, 2.4, 1, "shade"),
      poly(arcPts(12, 11.2, 8.8, 0, 180, 20), "base"),
      tone(poly([[12, 11.2], ...arcPts(12, 11.2, 8.8, 0, 75, 10)], "shade")),
      poly(eggPts(12, 11.2, 8.8, 1.8, 1.8, 32)),
      poly(eggPts(12, 11.2, 7.6, 1.2, 1.2, 32), "light"),
      bar(6.4, 15, 17.6, 15, 1, "light"),
    ],
  },
  {
    name: "kettlebell",
    tags: ["gym", "strength", "workout", "fitness", "weight"],
    colors: { base: "#4A5260", shade: "#343A45", light: "#8A96A3", accent: "#F6C945" },
    layers: [circle(12, 6.6, 5.2), circle(12, 6.6, 2.6, "knock"), circle(12, 14.6, 7), tone(circle(12, 14.6, 7, "shade", 0)), rect(9.6, 13.6, 4.8, 3.2, 0.8, "accent"), circle(8.6, 11.8, 1.2, "light")],
  },
  {
    name: "satellite-dish",
    tags: ["antenna", "signal", "broadcast", "radar", "network"],
    colors: { base: "#E3E9EF", shade: "#AEB8C3", light: "#FFFFFF", accent: "#E9475A" },
    layers: [bar(12, 15, 12, 19.6, 2, "shade"), rect(7.4, 19.2, 9.2, 2.2, 1, "shade"), circle(12, 8, 8, "base", 90), rect(4, 6.8, 16, 2.4, 1.2, "light"), bar(12, 8, 12, 3.8, 0.9, "shade"), circle(12, 3.4, 1.4, "accent")],
    raster: [
      bar(14.7, 15.4, 14.7, 19.6, 2, "shade"),
      rect(10, 19.2, 9.4, 2.2, 1, "shade"),
      poly(turnPts(arcPts(11, 9.4, 7.4, 0, 180, 16), -30, DISH)),
      tone(poly(turnPts([[11, 9.4], ...arcPts(11, 9.4, 7.4, 0, 80, 8)], -30, DISH), "shade")),
      poly(turnPts(eggPts(11, 9.4, 7.4, 1.5, 1.5, 32), -30, DISH), "light"),
      poly(turnPts(eggPts(11, 9.4, 6, 0.9, 0.9, 32), -30, DISH), "shade"),
      bar(11, 9.4, 8, 4.2, 0.9, "shade"),
      circle(8, 4.2, 1.4, "accent"),
    ],
  },
  {
    name: "tennis-ball",
    tags: ["tennis", "sport", "ball", "serve", "court"],
    colors: { base: "#CFE04A", shade: "#A3B52E", light: "#F1F8B5", accent: "#FFFFFF" },
    layers: [circle(12, 12, 9.2), tone(circle(12, 12, 9.2, "shade", 0)), bar(6.4, 5.6, 8.8, 12, 1.4, "accent"), bar(8.8, 12, 6.4, 18.4, 1.4, "accent"), bar(17.6, 5.6, 15.2, 12, 1.4, "accent"), bar(15.2, 12, 17.6, 18.4, 1.4, "accent"), circle(12, 6, 1.1, "light")],
    raster: [
      circle(12, 12, 9.2),
      tone(circle(12, 12, 9.2, "shade", 0)),
      poly(bandPts([2.4, 12, 7.9], [2.4, 12, 6.5], -62, 62, 14), "accent"),
      poly(bandPts([21.6, 12, 7.9], [21.6, 12, 6.5], 118, 242, 14), "accent"),
      circle(12, 6, 1.1, "light"),
    ],
  },
  {
    name: "screw",
    tags: ["bolt", "hardware", "build", "fix", "craft"],
    colors: { base: "#C9D3DE", shade: "#8A96A3", light: "#F2F5F8", accent: "#5E6878" },
    layers: [rect(5.4, 4, 13.2, 4.4, 1.6), rect(11.1, 3.2, 1.8, 2.6, 0, "knock"), rect(9.2, 8, 5.6, 10, 0.6), diamond(12, 17.6, 2.8, 0.4, "base", 90), tone(rect(12.8, 8, 2, 10, 0.4, "shade")), bar(8.4, 10.6, 15.6, 9.2, 1.2, "shade"), bar(8.4, 13.6, 15.6, 12.2, 1.2, "shade"), bar(8.6, 16.6, 15.4, 15.2, 1.2, "shade")],
    raster: [
      rect(5.4, 4, 13.2, 4.4, 1.6),
      tone(rect(5.4, 6.6, 13.2, 1.8, 0.9, "shade")),
      rect(11.1, 3.2, 1.8, 2.6, 0, "knock"),
      bar(7.4, 5.4, 9.6, 5.4, 0.9, "light"),
      rect(9.2, 8, 5.6, 10, 0.6),
      poly([[9.2, 17.4], [14.8, 17.4], [12, 20.6]], "base", 0.3),
      tone(rect(12.8, 8, 2, 10, 0.4, "shade")),
      bar(8.4, 10.6, 15.6, 9.2, 1.2, "shade"),
      bar(8.4, 13.6, 15.6, 12.2, 1.2, "shade"),
      bar(8.6, 16.6, 15.4, 15.2, 1.2, "shade"),
    ],
  },
  {
    name: "boomerang",
    tags: ["throw", "return", "toy", "weapon", "outback"],
    colors: { base: "#D9844A", shade: "#A85F2E", light: "#F4C59A", accent: "#E9475A" },
    layers: [bar(6.4, 6.4, 19.4, 7.6, 4.4), bar(6.4, 6.4, 7.6, 19.4, 4.4), tone(bar(9.4, 9.6, 19, 10, 1.2, "shade")), tone(bar(9.6, 9.4, 10, 19, 1.2, "shade")), bar(16.2, 5.2, 15.8, 9.8, 1.4, "accent"), bar(5.2, 16.2, 9.8, 15.8, 1.4, "accent"), bar(8, 5.2, 13.8, 5.6, 1, "light")],
    raster: [
      poly([[3.6, 5], [6.2, 3.2], [20.2, 5.6], [20.8, 8.6], [19.2, 10], [10.4, 9.2], [9.2, 10.4], [10, 19.2], [8.6, 20.8], [5.6, 20.2], [3.2, 6.2]], "base", 0.9),
      tone(poly([[9.4, 8.2], [19.6, 8.8], [19.2, 10], [10.4, 9.2], [9.2, 10.4], [10, 19.2], [8.8, 19.6], [8.2, 9.4]], "shade", 0.4)),
      bar(16.2, 5, 15.8, 9.4, 1.4, "accent"),
      bar(5, 16.2, 9.4, 15.8, 1.4, "accent"),
      bar(7.4, 4.8, 13.8, 5.4, 1, "light"),
    ],
  },
  {
    name: "toilet",
    tags: ["bathroom", "restroom", "wc", "potty", "meme"],
    colors: { base: "#F2F5F8", shade: "#C3CDD8", light: "#FFFFFF", accent: "#4F9BE0" },
    layers: [rect(5.4, 2.6, 13.2, 7.4, 1.6), tone(rect(5.4, 8, 13.2, 2, 0.8, "shade")), bar(6.8, 4.8, 9.2, 4.8, 1.2, "accent"), rect(8.6, 17.4, 6.8, 4, 0.8), circle(12, 12.2, 7, "base", 90), tone(rect(14.2, 12.4, 4.6, 5, 2, "shade")), rect(3.4, 10, 17.2, 3.4, 1.7, "shade")],
    raster: [
      rect(5.4, 2.6, 13.2, 7.4, 1.6),
      tone(rect(5.4, 8, 13.2, 2, 0.8, "shade")),
      bar(6.8, 4.8, 9.2, 4.8, 1.2, "accent"),
      poly([[8.6, 17], [15.4, 17], [16, 21.4], [8, 21.4]], "base", 0.4),
      poly(arcPts(12, 12, 7.2, 0, 180, 16), "base"),
      tone(poly([[12, 12], ...arcPts(12, 12, 7.2, 0, 70, 8)], "shade")),
      poly(eggPts(12, 11.8, 8.6, 1.8, 1.8, 32), "shade"),
      poly(eggPts(12, 11.8, 6.6, 1, 1, 32), "accent"),
    ],
  },
  {
    name: "galaxy",
    tags: ["space", "universe", "cosmos", "stars", "nebula"],
    colors: { base: "#9B7BF2", shade: "#3A2C7A", light: "#FFF4D6", accent: "#7FDBFF" },
    layers: [circle(12, 12, 9.4, "shade"), bar(4.8, 8.4, 12, 12, 3.2), bar(12, 12, 19.2, 15.6, 3.2), circle(12, 12, 3.4), circle(12, 12, 2.2, "light"), diamond(6, 17, 1.4, 0, "accent"), diamond(18, 6.6, 1.4, 0, "accent")],
    raster: [
      circle(12, 12, 9.4, "shade"),
      poly(spiralArm(200), "base", 0.3),
      poly(spiralArm(20), "base", 0.3),
      circle(12, 12, 3.2),
      circle(12, 12, 2, "light"),
      poly(starPts(6.4, 16.6, 1.6, 0.5, 4), "accent"),
      poly(starPts(17.4, 6.4, 1.4, 0.45, 4), "accent"),
      circle(16.6, 16.4, 0.6, "light"),
      circle(7.2, 7.6, 0.5, "light"),
    ],
  },
];

export const ICONS: Readonly<Record<string, IconDef>> = Object.fromEntries([
  ...[...SYSTEM, ...SYSTEM_MORE].map((d) => [d.name, { ...d, kind: "system" as const }]),
  ...[...CONTENT, ...CONTENT_MORE].map((d) => [d.name, { ...d, kind: "content" as const }]),
]);
export const ICON_NAMES: readonly string[] = Object.keys(ICONS);
export const SYSTEM_ICON_NAMES: readonly string[] = [...SYSTEM, ...SYSTEM_MORE].map((d) => d.name);
export const CONTENT_ICON_NAMES: readonly string[] = [...CONTENT, ...CONTENT_MORE].map((d) => d.name);
/** The core 64 (ADR-013): what an atlas holds when `icons` names none, as many as one sheet holds at 128 px cells. */
export const CORE_ICON_NAMES: readonly string[] = [...SYSTEM, ...CONTENT].map((d) => d.name);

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
