import type { RojoModelNode } from "./model3d.ts";

/**
 * Rojo-canonical values: sequences and enums (`rojo build` 7.7.1 rejects the legacy `[{ Time, Value }]` arrays).
 * RGblox's own push payload, value comparison and Luau emitter accept both forms (ADR-011).
 */
export type Rgb = [number, number, number];

export interface RojoNumberSequence {
  NumberSequence: { keypoints: Array<{ time: number; value: number; envelope: number }> };
}

export interface RojoColorSequence {
  ColorSequence: { keypoints: Array<{ time: number; color: Rgb }> };
}

function r4(n: number): number {
  const r = Math.round(n * 10_000) / 10_000;
  return Object.is(r, -0) ? 0 : r;
}

/** NumberSequence from `[time, value, envelope?]` points (times are clamped to 0..1, ends forced to 0 and 1). */
export function numSeq(points: Array<[number, number, number?]>): RojoNumberSequence {
  const pts = normalizeTimes(points.map((p) => ({ t: p[0], v: p })));
  return { NumberSequence: { keypoints: pts.map(({ t, v }) => ({ time: t, value: r4(v[1]), envelope: r4(Math.max(0, v[2] ?? 0)) })) } };
}

/** ColorSequence from `[time, rgb]` points. */
export function colorSeq(points: Array<[number, Rgb]>): RojoColorSequence {
  const pts = normalizeTimes(points.map((p) => ({ t: p[0], v: p })));
  return { ColorSequence: { keypoints: pts.map(({ t, v }) => ({ time: t, color: v[1].map((c) => r4(Math.min(1, Math.max(0, c)))) as Rgb })) } };
}

/** Constant NumberSequence (two keypoints, as Roblox stores it). */
export function constSeq(value: number): RojoNumberSequence {
  return numSeq([
    [0, value],
    [1, value],
  ]);
}

function normalizeTimes<T>(pts: Array<{ t: number; v: T }>): Array<{ t: number; v: T }> {
  const sorted = pts.map((p) => ({ t: Math.min(1, Math.max(0, p.t)), v: p.v })).sort((a, b) => a.t - b.t);
  if (sorted.length === 0) return sorted;
  if (sorted.length === 1) return [{ t: 0, v: sorted[0]!.v }, { t: 1, v: sorted[0]!.v }];
  sorted[0]!.t = 0;
  sorted[sorted.length - 1]!.t = 1;
  return sorted.map((p) => ({ t: r4(p.t), v: p.v }));
}

/**
 * Rewrites `{ "Enum": "Name" }` property values to the implicit string form. Rojo 7.7.1 reads an explicit `Enum`
 * only as a number and rejects the name form; RGblox's push payload, comparator and Luau emitter accept both.
 */
export function implicitEnums(root: RojoModelNode): RojoModelNode {
  const props = root.properties;
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const keys = Object.keys(v);
        const inner = (v as { Enum?: unknown }).Enum;
        if (keys.length === 1 && keys[0] === "Enum" && typeof inner === "string") props[k] = inner;
      }
    }
  }
  for (const c of root.children ?? []) implicitEnums(c);
  return root;
}

/**
 * `Enum.Font` names to the `FontFace` they stand for (family file, weight, style), as Roblox maps them
 * (`Font.fromEnum`). `Font` is a legacy alias that place files do not store; `FontFace` is the stored property.
 */
const FONT_FACES: Record<string, [string, string?, string?]> = {
  AmaticSC: ["AmaticSC"],
  Antique: ["RomanAntique"],
  Arcade: ["PressStart2P"],
  Arial: ["Arial"],
  ArialBold: ["Arial", "Bold"],
  Arimo: ["Arimo"],
  ArimoBold: ["Arimo", "Bold"],
  Bangers: ["Bangers"],
  Bodoni: ["AccanthisADFStd"],
  BuilderSans: ["BuilderSans"],
  BuilderSansBold: ["BuilderSans", "Bold"],
  BuilderSansExtraBold: ["BuilderSans", "ExtraBold"],
  BuilderSansMedium: ["BuilderSans", "Medium"],
  Cartoon: ["ComicNeueAngular"],
  Code: ["Inconsolata"],
  Creepster: ["Creepster"],
  DenkOne: ["DenkOne"],
  Fantasy: ["Balthazar"],
  Fondamento: ["Fondamento"],
  FredokaOne: ["FredokaOne"],
  Garamond: ["Guru"],
  Gotham: ["GothamSSm"],
  GothamBlack: ["GothamSSm", "Heavy"],
  GothamBold: ["GothamSSm", "Bold"],
  GothamMedium: ["GothamSSm", "Medium"],
  GrenzeGotisch: ["GrenzeGotisch"],
  Highway: ["HighwayGothic"],
  IndieFlower: ["IndieFlower"],
  JosefinSans: ["JosefinSans"],
  Jura: ["Jura"],
  Kalam: ["Kalam"],
  Legacy: ["LegacyArial"],
  LuckiestGuy: ["LuckiestGuy"],
  Merriweather: ["Merriweather"],
  Michroma: ["Michroma"],
  Nunito: ["Nunito"],
  Oswald: ["Oswald"],
  PatrickHand: ["PatrickHand"],
  PermanentMarker: ["PermanentMarker"],
  Roboto: ["Roboto"],
  RobotoCondensed: ["RobotoCondensed"],
  RobotoMono: ["RobotoMono"],
  Sarpanch: ["Sarpanch"],
  SciFi: ["Zekton"],
  SourceSans: ["SourceSansPro"],
  SourceSansBold: ["SourceSansPro", "Bold"],
  SourceSansItalic: ["SourceSansPro", "Regular", "Italic"],
  SourceSansLight: ["SourceSansPro", "Light"],
  SourceSansSemibold: ["SourceSansPro", "SemiBold"],
  SpecialElite: ["SpecialElite"],
  TitilliumWeb: ["TitilliumWeb"],
  Ubuntu: ["Ubuntu"],
};

/** Rojo's explicit `Font` value for a legacy `Enum.Font` name, or undefined for names outside the table. */
export function fontFaceFor(enumName: string): { Font: { family: string; weight: string; style: string } } | undefined {
  const face = Object.hasOwn(FONT_FACES, enumName) ? FONT_FACES[enumName] : undefined;
  if (!face) return undefined;
  return { Font: { family: `rbxasset://fonts/families/${face[0]}.json`, weight: face[1] ?? "Regular", style: face[2] ?? "Normal" } };
}

/**
 * Rewrites legacy `Font` properties to the stored `FontFace` property (same look; files and tools that read place
 * files see it). Unknown font names keep `Font`, which Studio still accepts.
 */
export function fontFaces(root: RojoModelNode): RojoModelNode {
  const props = root.properties;
  if (props && props.Font !== undefined && props.FontFace === undefined) {
    const v = props.Font;
    const name = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { Enum?: unknown }).Enum === "string" ? (v as { Enum: string }).Enum : undefined;
    const face = name ? fontFaceFor(name) : undefined;
    if (face) {
      delete props.Font;
      props.FontFace = face;
    }
  }
  for (const c of root.children ?? []) fontFaces(c);
  return root;
}
