import { blurMask, encodePng, type Mask } from "./raster.ts";
import type { RojoModelNode } from "./model3d.ts";
import { QUALITY_RANK, scaledCount, type Quality } from "./vfx.ts";
import { genMesh, GEN_MESH_NAMES, meshBounds, type GenMeshName, type MeshData } from "./vfx-meshes.ts";
import { FLIPBOOK_GRID, renderTextureSheet, type GenTextureName } from "./vfx-textures.ts";

/**
 * Offline preview of a compiled VFX system (ADR-029): simulates the `RGbloxVfx` timeline the way `VfxPlayer` plays
 * it (bursts, rates, enable/disable, tweens, light flashes, quality tiers, one-shot end) and draws a contact sheet of
 * frames as a PNG, so an agent and the owner can judge timing, layering, silhouette and colour before Studio.
 *
 * It is an approximation, not Roblox's renderer: built-in textures are drawn as procedural look-alikes, recorded
 * generated sheets (ADR-016) from their own pixels, other custom textures as soft discs, a Beam or Trail as a camera-facing ribbon, a shell as a translucent sphere or box; no
 * Lighting, shadows, wind, flipbooks or camera shake; a light bloom is added so glow reads. Deterministic: the same
 * model and options give the same bytes.
 */

type V3 = [number, number, number];
export type PreviewView = "game" | "front" | "side" | "top";

export interface PreviewOptions {
  /** Times in seconds; default: five frames across a one-shot, four across a loop's steady state. */
  times?: number[];
  view?: PreviewView;
  quality?: Quality;
  /** Ground height in studs relative to the root (default -3: the root is a HumanoidRootPart); null hides it. */
  ground?: number | null;
  /** Draw a 5-stud character standing on the ground for scale (default true). */
  reference?: boolean;
  /** Frame size in px (default 256, 96-512). */
  size?: number;
  /** Recorded generated sheets by name (as compileVfx takes them): emitters using their ids are drawn with their pixels. */
  generated?: Partial<Record<GenTextureName, { id: string }>>;
  /**
   * How the root moves while it plays (default auto). A Trail only draws where its part moved, so a still root shows
   * none: auto swings a trail held at one end (a blade) and sends a trail centred on the root forward.
   */
  motion?: PreviewMotion | "auto";
}

/** swing: the root turns 70 degrees each way about its forward axis every 0.8 s; travel: it moves forward (-Z) at
 * 24 studs/s with the camera following, so world-space particles and trail points stream back. */
export type PreviewMotion = "none" | "swing" | "travel";
const SWING_DEG = 70;
const SWING_PERIOD = 0.8;
const TRAVEL_SPEED = 24;

export interface PreviewFrame {
  t: number;
  particles: number;
}

export interface PreviewResult {
  png: Buffer;
  width: number;
  height: number;
  frames: PreviewFrame[];
  view: PreviewView;
  quality: Quality;
  /** The root motion the frames were simulated with. */
  motion: PreviewMotion;
  notes: string[];
}

// ---------------------------------------------------------------------------------------------------------------
// math

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x);

function rotate(v: V3, axis: V3, ang: number): V3 {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------------------------------------------------------
// compiled-model readers

type Props = Record<string, unknown>;
interface Seq {
  t: number[];
  v: number[];
}
interface ColSeq {
  t: number[];
  c: V3[];
}

function numSeq(p: unknown, fallback = 0): Seq {
  const k = (p as { NumberSequence?: { keypoints?: Array<{ time: number; value: number }> } } | undefined)?.NumberSequence?.keypoints;
  if (!k?.length) return { t: [0, 1], v: [fallback, fallback] };
  return { t: k.map((x) => x.time), v: k.map((x) => x.value) };
}

function colSeq(p: unknown): ColSeq {
  const k = (p as { ColorSequence?: { keypoints?: Array<{ time: number; color: V3 }> } } | undefined)?.ColorSequence?.keypoints;
  if (!k?.length) return { t: [0, 1], c: [[1, 1, 1], [1, 1, 1]] };
  return { t: k.map((x) => x.time), c: k.map((x) => x.color) };
}

function at(s: Seq, x: number): number {
  const { t, v } = s;
  if (x <= t[0]!) return v[0]!;
  for (let i = 1; i < t.length; i++) if (x <= t[i]!) return lerp(v[i - 1]!, v[i]!, (x - t[i - 1]!) / (t[i]! - t[i - 1]! || 1));
  return v[v.length - 1]!;
}

function colAt(s: ColSeq, x: number): V3 {
  const { t, c } = s;
  if (x <= t[0]!) return c[0]!;
  for (let i = 1; i < t.length; i++) {
    if (x <= t[i]!) {
      const u = (x - t[i - 1]!) / (t[i]! - t[i - 1]! || 1);
      const a = c[i - 1]!;
      const b = c[i]!;
      return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
    }
  }
  return c[c.length - 1]!;
}

const range = (p: unknown): [number, number] => {
  const r = (p as { NumberRange?: [number, number] } | undefined)?.NumberRange;
  return r ? [r[0], r[1]] : [0, 0];
};
const vec3 = (p: unknown, d: V3 = [0, 0, 0]): V3 => ((p as { Vector3?: V3 } | undefined)?.Vector3 ?? d).slice() as V3;
const num = (p: unknown, d: number): number => (typeof p === "number" && Number.isFinite(p) ? p : d);

interface Frame3 {
  pos: V3;
  right: V3;
  up: V3;
  back: V3;
  end?: boolean;
}

/** Attachment CFrame: Rojo orientation rows; columns are Right, Up, Back. */
function frameOf(node: RojoModelNode): Frame3 {
  const c = (node.properties?.CFrame as { CFrame?: { position: V3; orientation: [V3, V3, V3] } } | undefined)?.CFrame;
  const o = c?.orientation ?? [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  return { pos: (c?.position ?? [0, 0, 0]).slice() as V3, right: [o[0][0], o[1][0], o[2][0]], up: [o[0][1], o[1][1], o[2][1]], back: [o[0][2], o[1][2], o[2][2]], end: node.attributes?.RGbloxEnd === true };
}

const ROOT_FRAME: Frame3 = { pos: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1] };

function faceDir(f: Frame3, face: unknown): V3 {
  switch (face) {
    case "Bottom":
      return mul(f.up, -1);
    case "Right":
      return f.right;
    case "Left":
      return mul(f.right, -1);
    case "Back":
      return f.back;
    case "Front":
      return mul(f.back, -1);
    default:
      return f.up;
  }
}

interface Emitter {
  name: string;
  p: Props;
  frame: Frame3;
  onRoot: boolean;
  enabled: boolean;
  acc: number;
  size: Seq;
  transparency: Seq;
  squash: Seq;
  color: ColSeq;
  sprite: Sprite;
}
interface Ribbon {
  kind: "beam" | "trail";
  name: string;
  p: Props;
  a0?: Frame3;
  a1?: Frame3;
  enabled: boolean;
  pts: Array<{ t: number; a: V3; b: V3 }>;
  /** A recorded generated texture, stretched once along the ribbon. */
  tex?: Float32Array;
}
interface Light {
  name: string;
  p: Props;
  frame: Frame3;
  base: number;
  bright: number;
}
interface Shell {
  name: string;
  p: Props;
  pos: V3;
}
/** A generated mesh (ADR-032): drawn from the same geometry as its OBJ, turned by `spin`, scaled by a Scale tween. */
interface MeshItem {
  name: string;
  /** Part properties, plus Scale (the tweened factor, 1 at build). */
  p: Props;
  mesh: MeshData;
  pos: V3;
  /** Columns of the placement: right, up, back. */
  frame: Frame3;
  size: V3;
  col: V3;
  tex?: Float32Array;
  angle: number;
  spin?: { rate: number; until: number };
}
interface System {
  meta: { loop: boolean; duration: number; maxLifetime: number; timeline: Array<Record<string, unknown>>; scalability?: Partial<Record<Quality, number>> };
  rootSize: V3;
  emitters: Emitter[];
  ribbons: Ribbon[];
  lights: Light[];
  shells: Shell[];
  meshes: MeshItem[];
  notes: Set<string>;
}

function readSystem(root: RojoModelNode, generated: Map<string, GenTextureName> = new Map()): System {
  const raw = root.attributes?.RGbloxVfx;
  if (typeof raw !== "string") throw new Error(`${root.name ?? "model"} is not an RGblox VFX system (no RGbloxVfx attribute)`);
  const meta = JSON.parse(raw) as System["meta"];
  const sys: System = { meta, rootSize: vec3(root.properties?.Size, [1, 1, 1]), emitters: [], ribbons: [], lights: [], shells: [], meshes: [], notes: new Set() };
  const ids = new Map<string, Frame3>();
  const pending: Array<{ r: Ribbon; a0: unknown; a1: unknown }> = [];
  const visit = (n: RojoModelNode, frame: Frame3, onRoot: boolean): void => {
    const p = n.properties ?? {};
    if (n.className === "Attachment") {
      const f = frameOf(n);
      f.pos = add(frame.pos, f.pos);
      const id = n.attributes?.Rojo_Id;
      if (typeof id === "string") ids.set(id, f);
      for (const c of n.children ?? []) visit(c, f, false);
      return;
    }
    if (n.className === "ParticleEmitter") {
      const tex = String(p.Texture ?? "");
      sys.emitters.push({ name: n.name ?? "", p, frame, onRoot, enabled: p.Enabled !== false, acc: 0, size: numSeq(p.Size, 1), transparency: numSeq(p.Transparency, 0), squash: numSeq(p.Squash, 0), color: colSeq(p.Color), sprite: spriteFor(tex, sys.notes, generated.get(tex)) });
    } else if (n.className === "Beam" || n.className === "Trail") {
      const r: Ribbon = { kind: n.className === "Beam" ? "beam" : "trail", name: n.name ?? "", p: { ...p }, enabled: p.Enabled !== false, pts: [] };
      const gen = generated.get(String(p.Texture ?? ""));
      if (gen) {
        r.tex = spriteFor("", sys.notes, gen).a;
        sys.notes.add("Generated ribbon textures are drawn stretched once, tail at Attachment0, with the texture's top on the ribbon's left; Roblox's orientation is assumed.");
      }
      sys.ribbons.push(r);
      pending.push({ r, a0: n.attributes?.Rojo_Target_Attachment0, a1: n.attributes?.Rojo_Target_Attachment1 });
      if (p.Texture && !gen) sys.notes.add("Beam and Trail textures are not drawn; ribbons show colour, width and transparency.");
    } else if (n.className === "PointLight" || n.className === "SpotLight" || n.className === "SurfaceLight") {
      const base = num(n.attributes?.RGbloxBaseBrightness, num(p.Brightness, 1));
      sys.lights.push({ name: n.name ?? "", p, frame, base, bright: num(p.Brightness, 1) });
    } else if (n.className === "Part" && n !== root && GEN_MESH_NAMES.includes(n.attributes?.RGbloxMesh as GenMeshName)) {
      const sm = (n.children ?? []).find((c) => c.className === "SpecialMesh")?.properties ?? {};
      const texId = String(sm.TextureId ?? "");
      const gen = generated.get(texId);
      const f = frameOf(n);
      sys.meshes.push({
        name: n.name ?? "",
        p: { ...p, Scale: 1 },
        mesh: genMesh(n.attributes!.RGbloxMesh as GenMeshName),
        pos: f.pos,
        frame: f,
        size: vec3(sm.Scale, [1, 1, 1]),
        // A SpecialMesh tints its texture with VertexColor; without a texture it shows the Part's colour.
        col: gen ? vec3(sm.VertexColor, [1, 1, 1]) : ((p.Color as { Color3?: V3 } | undefined)?.Color3 ?? [1, 1, 1]),
        tex: gen ? spriteFor("", sys.notes, gen).a : undefined,
        angle: 0,
      });
      if (!sm.MeshId) sys.notes.add(`Mesh ${n.name} is drawn from its generated geometry but has no recorded mesh id yet: Studio builds leave it out until its OBJ is uploaded and recorded.`);
      if (texId && !gen) sys.notes.add("Mesh textures other than the recorded generated sheets are not drawn.");
      return;
    } else if (n.className === "Part" && n !== root) {
      const c = (p.CFrame as { CFrame?: { position: V3 } } | undefined)?.CFrame;
      sys.shells.push({ name: n.name ?? "", p: { ...p }, pos: c?.position ?? [0, 0, 0] });
      // A shaped emitter with an offset sits in an invisible volume Part at that offset (compileVfx): spawn there.
      for (const ch of n.children ?? []) visit(ch, { ...ROOT_FRAME, pos: add(frame.pos, c?.position ?? [0, 0, 0]) }, onRoot);
      return;
    }
    for (const c of n.children ?? []) visit(c, frame, onRoot);
  };
  for (const c of root.children ?? []) visit(c, ROOT_FRAME, true);
  for (const { r, a0, a1 } of pending) {
    r.a0 = typeof a0 === "string" ? ids.get(a0) : undefined;
    r.a1 = typeof a1 === "string" ? ids.get(a1) : undefined;
  }
  return sys;
}

// ---------------------------------------------------------------------------------------------------------------
// sprites: procedural look-alikes of Roblox's built-in particle textures

interface Sprite {
  kind: string;
  /** Alpha table, SPRITE x SPRITE, v up (row 0 is the top). */
  a: Float32Array;
  /** Flipbook frames of a generated sheet, and how a particle picks one. */
  frames?: Float32Array[];
  play?: "single" | "oneshot" | "loop" | "variants";
  fps?: number;
}
const SPRITE = 64;
const sprites = new Map<string, Sprite>();

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b9);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function noise(x: number, y: number, s: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, s);
  const b = hash2(ix + 1, iy, s);
  const c = hash2(ix, iy + 1, s);
  const d = hash2(ix + 1, iy + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const SPRITE_ALPHA: Record<string, (u: number, v: number) => number> = {
  glow: (u, v) => {
    const r = Math.hypot(u, v);
    return clamp01(1 - r) ** 2.2;
  },
  flash: (u, v) => {
    const r = Math.hypot(u, v);
    return clamp01(1 - r) ** 1.4 * (r < 0.18 ? 1 : 0.9);
  },
  ember: (u, v) => {
    const r = Math.hypot(u, v);
    return Math.max(r < 0.14 ? 1 : 0, clamp01(1 - r) ** 4);
  },
  spark: (u, v) => {
    const r = Math.hypot(u, v);
    const core = clamp01(1 - r * 2.2) ** 1.5;
    const rays = Math.max(clamp01(1 - Math.abs(v) * 14) * clamp01(1 - Math.abs(u)), clamp01(1 - Math.abs(u) * 14) * clamp01(1 - Math.abs(v)));
    return Math.min(1, core + rays * 0.9);
  },
  ring: (u, v) => {
    const r = Math.hypot(u, v);
    return clamp01(1 - Math.abs(r - 0.8) / 0.12) ** 1.5;
  },
  vortex: (u, v) => {
    const r = Math.hypot(u, v);
    const a = Math.atan2(v, u);
    return clamp01(1 - Math.abs(r - 0.6) / 0.35) * (0.55 + 0.45 * Math.sin(a * 3 + r * 9));
  },
  smoke: (u, v) => {
    const r = Math.hypot(u, v);
    const n = noise(u * 2.5 + 7, v * 2.5 + 3, 11) * 0.6 + noise(u * 5 + 1, v * 5 + 9, 12) * 0.4;
    return clamp01(1 - r) ** 1.3 * clamp01(0.35 + n) * 0.85;
  },
  fire: (u, v) => {
    // Teardrop pointing up: wide soft base, tapering tip.
    const w = 0.55 * clamp01((v + 1) / 1.6) ** 0.5 * clamp01((1 - v) / 0.9);
    const x = w > 0 ? Math.abs(u) / w : 9;
    const n = noise(u * 3 + 2, v * 3 + 5, 21);
    return clamp01(1 - x) ** 1.2 * clamp01(1 - Math.abs(v + 0.2) / 1.1) * (0.75 + 0.25 * n);
  },
  disc: (u, v) => clamp01(1 - Math.hypot(u, v)) ** 1.5,
};

const TEXTURE_KINDS: Array<[string, string]> = [
  ["sparkles_main", "spark"],
  ["fire_sparks_main", "ember"],
  ["fire_main", "fire"],
  ["explosion01_smoke_main", "smoke"],
  ["smoke_main", "smoke"],
  ["explosion01_core_main", "flash"],
  ["explosion01_shockwave_main", "ring"],
  ["explosion01_implosion_main", "ring"],
  ["forcefield_glow_main", "glow"],
  ["forcefield_vortex_main", "vortex"],
];

/** A generated sheet's frames, box-filtered down to SPRITE size; coverage is alpha times brightness. */
function sheetSprite(name: GenTextureName): Sprite {
  const sheet = renderTextureSheet(name);
  const [cols] = FLIPBOOK_GRID[sheet.layout];
  const inner = sheet.cell - 2 * sheet.pad;
  const frames: Float32Array[] = [];
  for (let f = 0; f < sheet.frames; f++) {
    const ox = (f % cols) * sheet.cell + sheet.pad;
    const oy = Math.floor(f / cols) * sheet.cell + sheet.pad;
    const a = new Float32Array(SPRITE * SPRITE);
    for (let y = 0; y < SPRITE; y++) {
      for (let x = 0; x < SPRITE; x++) {
        let sum = 0;
        let n = 0;
        for (let py = Math.floor((y * inner) / SPRITE); py < Math.floor(((y + 1) * inner) / SPRITE); py++) {
          for (let px = Math.floor((x * inner) / SPRITE); px < Math.floor(((x + 1) * inner) / SPRITE); px++) {
            const i = ((oy + py) * sheet.width + ox + px) * 4;
            sum += (sheet.rgba[i + 3]! / 255) * (sheet.rgba[i]! / 255);
            n++;
          }
        }
        a[y * SPRITE + x] = n ? sum / n : 0;
      }
    }
    frames.push(a);
  }
  return { kind: `generated:${name}`, a: frames[0]!, frames, play: sheet.play, fps: (sheet.fps[0] + sheet.fps[1]) / 2 };
}

function spriteFor(texture: string, notes: Set<string>, generated?: GenTextureName): Sprite {
  if (generated) {
    let g = sprites.get(`generated:${generated}`);
    if (!g) sprites.set(`generated:${generated}`, (g = sheetSprite(generated)));
    return g;
  }
  let kind = TEXTURE_KINDS.find(([k]) => texture.includes(k))?.[1];
  if (!kind) {
    kind = "disc";
    if (texture) notes.add("Custom or uploaded particle textures are drawn as soft discs.");
  }
  let s = sprites.get(kind);
  if (!s) {
    const a = new Float32Array(SPRITE * SPRITE);
    const f = SPRITE_ALPHA[kind]!;
    for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) a[y * SPRITE + x] = f(((x + 0.5) / SPRITE) * 2 - 1, 1 - ((y + 0.5) / SPRITE) * 2);
    s = { kind, a };
    sprites.set(kind, s);
  }
  return s;
}

/** The flipbook frame a particle shows: a fixed random variant, a loop over time, or once over its life. */
function flipbookFrame(s: Sprite, q: { age: number; life: number; k: number }): Float32Array {
  const f = s.frames;
  if (!f || f.length < 2) return s.a;
  const i = s.play === "variants" ? q.k * f.length : s.play === "oneshot" ? (q.age / q.life) * f.length : q.k * f.length + q.age * (s.fps ?? 20);
  return f[Math.floor(i) % f.length]!;
}

function sample(s: Sprite | Float32Array, u: number, v: number): number {
  const tab = s instanceof Float32Array ? s : s.a;
  // u, v in [-1, 1], v up.
  const x = ((u + 1) / 2) * SPRITE - 0.5;
  const y = ((1 - v) / 2) * SPRITE - 0.5;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const g = (cx: number, cy: number): number => (cx < 0 || cy < 0 || cx >= SPRITE || cy >= SPRITE ? 0 : tab[cy * SPRITE + cx]!);
  return (g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy;
}

// ---------------------------------------------------------------------------------------------------------------
// simulation (mirrors VfxPlayer's timeline semantics)

interface Particle {
  em: Emitter;
  pos: V3;
  vel: V3;
  age: number;
  life: number;
  rot: number;
  rs: number;
  /** Fixed per-particle random (0-1): its flipbook variant or start frame. */
  k: number;
}

interface Snapshot {
  t: number;
  parts: Array<{ pos: V3; vel: V3; age: number; life: number; rot: number; k: number; em: Emitter }>;
  ribbons: Array<{ r: Ribbon; width0: number; width1: number; curve0: number; curve1: number; pts: Ribbon["pts"]; a: V3; b: V3; enabled: boolean }>;
  lights: Array<{ l: Light; bright: number; pos: V3 }>;
  shells: Array<{ s: Shell; transparency: number }>;
  meshes: Array<{ m: MeshItem; transparency: number; scale: number; angle: number }>;
}

const EASE: Record<string, (x: number) => number> = {
  Linear: (x) => x,
  Quad: (x) => x * x,
  Cubic: (x) => x ** 3,
  Quart: (x) => x ** 4,
  Quint: (x) => x ** 5,
  Sine: (x) => 1 - Math.cos((x * Math.PI) / 2),
  Exponential: (x) => (x === 0 ? 0 : 2 ** (10 * x - 10)),
  Circular: (x) => 1 - Math.sqrt(1 - x * x),
};

function ease(style: unknown, dir: unknown, x: number): number {
  const f = EASE[String(style)] ?? EASE.Quad!;
  if (dir === "In") return f(x);
  if (dir === "InOut") return x < 0.5 ? f(2 * x) / 2 : 1 - f(2 - 2 * x) / 2;
  return 1 - f(1 - x);
}

/** The motion auto picks: none without a trail; swing when the first trail's attachments sit on one side of the root
 * (a blade from the hand), travel when they straddle it (a dash, projectile or exhaust). */
export function autoMotion(sys: Pick<System, "ribbons">): PreviewMotion {
  const tr = sys.ribbons.find((r) => r.kind === "trail" && r.a0 && r.a1);
  if (!tr) return "none";
  return dot(tr.a0!.pos, tr.a1!.pos) >= 0 ? "swing" : "travel";
}

function simulate(sys: System, times: number[], quality: Quality, seed: number, motion: PreviewMotion = "none"): Snapshot[] {
  const R = rng(seed);
  const mult = quality === "high" ? 1 : num(sys.meta.scalability?.[quality], quality === "low" ? 0.5 : 0.8);
  const rank = QUALITY_RANK[quality];
  const dt = 1 / 120;
  const end = Math.max(...times);
  const events: Array<Record<string, unknown> & { t: number }> = [];
  for (const e of sys.meta.timeline ?? []) {
    if ((QUALITY_RANK[e.minQuality as Quality] ?? 1) > rank) continue;
    const t0 = Math.max(0, num(e.t, 0));
    const every = num(e.every, 0);
    if (sys.meta.loop && every > 0) for (let t = t0; t <= end + 1e-9; t += every) events.push({ ...e, t });
    else events.push({ ...e, t: t0 });
  }
  events.sort((a, b) => a.t - b.t);
  for (const type of ["shake", "jitter", "highlight"]) if (sys.meta.timeline?.some((e) => e.type === type)) sys.notes.add(`Timeline ${type} events are not shown.`);
  const byName = (n: unknown): Array<Emitter | Ribbon | Light | Shell | MeshItem> => [...sys.emitters, ...sys.ribbons, ...sys.lights, ...sys.shells, ...sys.meshes].filter((x) => x.name === n);
  const tweens: Array<{ x: { p: Props }; prop: string; from: number; to: number; t0: number; d: number; style: unknown; dir: unknown }> = [];
  const flashes: Array<{ l: Light; b: number; t0: number; d: number; rest: number }> = [];
  const parts: Particle[] = [];
  const out: Snapshot[] = [];
  let ei = 0;
  let ended = false;
  let next = 0;
  const wanted = [...times].sort((a, b) => a - b);
  let spawned = 0;
  // The root's turn about its forward axis (swing) at the current step; travel moves the world instead (see below).
  let turn = 0;
  // The root's own velocity at a point, for VelocityInheritance: the swing's angular rate, or the forward travel.
  let spinRate = 0;
  const rootVel = (pos: V3): V3 => (motion === "travel" ? [0, 0, -TRAVEL_SPEED] : cross([0, 0, spinRate], pos));
  const posed = (v: V3): V3 => (turn ? rotate(v, [0, 0, 1], turn) : v);

  const spawn = (em: Emitter, count: number): void => {
    const p = em.p;
    const life = range(p.Lifetime);
    const speed = range(p.Speed);
    const spread = (p.SpreadAngle as { Vector2?: [number, number] } | undefined)?.Vector2 ?? [0, 0];
    const rotation = range(p.Rotation);
    const rotSpeed = range(p.RotSpeed);
    for (let i = 0; i < count; i++) {
      let pos = em.frame.pos;
      // A sphere emits along its surface normal (ShapeInOut picks out or in), not along EmissionDirection.
      let normal: V3 | undefined;
      if (em.onRoot) {
        const [sx, sy, sz] = sys.rootSize;
        const surf = p.ShapeStyle === "Surface";
        const shape = String(p.Shape ?? "Box");
        if (shape === "Cylinder" || shape === "Disc") {
          const a = R() * Math.PI * 2;
          const r = (sx / 2) * (surf ? 1 : Math.sqrt(R()));
          pos = add(pos, [Math.cos(a) * r, shape === "Disc" ? 0 : (R() - 0.5) * sy, Math.sin(a) * r]);
        } else if (shape === "Sphere") {
          const d = norm([R() - 0.5, R() - 0.5, R() - 0.5]);
          pos = add(pos, mul(d, (sx / 2) * (surf ? 1 : Math.cbrt(R()))));
          normal = d;
        } else pos = add(pos, [(R() - 0.5) * sx, (R() - 0.5) * sy, (R() - 0.5) * sz]);
      }
      let dir = normal ?? faceDir(em.frame, p.EmissionDirection);
      const ax1 = norm(cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const ax2 = norm(cross(dir, ax1));
      dir = rotate(dir, ax1, ((R() * 2 - 1) * spread[0] * Math.PI) / 180);
      dir = rotate(dir, ax2, ((R() * 2 - 1) * spread[1] * Math.PI) / 180);
      if (p.ShapeInOut === "Inward") dir = mul(dir, -1);
      pos = posed(pos);
      dir = posed(dir);
      const inherit = num(p.VelocityInheritance, 0);
      const vel = mul(dir, lerp(speed[0], speed[1], R()));
      parts.push({ em, pos, vel: inherit > 0 && motion !== "none" ? add(vel, mul(rootVel(pos), inherit)) : vel, age: 0, life: Math.max(0.01, lerp(life[0], life[1], R())), rot: lerp(rotation[0], rotation[1], R()), rs: lerp(rotSpeed[0], rotSpeed[1], R()), k: (spawned++ * 0.6180339887) % 1 });
    }
  };

  for (let step = 0; next < wanted.length; step++) {
    const t = step * dt;
    if (motion === "swing") {
      turn = ((SWING_DEG * Math.PI) / 180) * Math.sin((2 * Math.PI * t) / SWING_PERIOD);
      spinRate = ((SWING_DEG * Math.PI) / 180) * ((2 * Math.PI) / SWING_PERIOD) * Math.cos((2 * Math.PI * t) / SWING_PERIOD);
    }
    while (ei < events.length && events[ei]!.t <= t + 1e-9) {
      const e = events[ei++]!;
      const targets = e.target === undefined ? [] : byName(e.target);
      switch (e.type) {
        case "burst":
          for (const x of targets) if ("sprite" in x) spawn(x, scaledCount(num(e.count, 10), mult));
          break;
        case "enable":
        case "disable":
          for (const x of targets) if ("enabled" in x) x.enabled = e.type === "enable";
          break;
        case "tween":
          for (const x of targets) if (typeof e.prop === "string" && typeof e.to === "number") tweens.push({ x, prop: e.prop, from: num(x.p[e.prop], 0), to: e.to, t0: e.t, d: Math.max(1e-4, num(e.duration, 0.3)), style: e.easing, dir: e.direction });
          break;
        case "flash":
          for (const x of targets) if ("base" in x) flashes.push({ l: x, b: num(e.brightness, 2), t0: e.t, d: Math.max(1e-4, num(e.duration, 0.2)), rest: sys.meta.loop ? x.base : 0 });
          break;
        case "flicker":
          for (const x of targets) if ("base" in x) x.bright = x.base * (1 + (R() * 2 - 1) * num(e.amount, 0.3));
          break;
        case "spin":
          for (const x of targets) if ("angle" in x) x.spin = { rate: (num(e.amount, 360) * Math.PI) / 180, until: e.duration === undefined ? Infinity : e.t + num(e.duration, 0) };
          break;
        default:
          break;
      }
    }
    if (!sys.meta.loop && sys.meta.duration > 0 && t >= sys.meta.duration && !ended) {
      ended = true;
      for (const x of [...sys.emitters, ...sys.ribbons]) x.enabled = false;
    }
    for (const tw of tweens) if (t >= tw.t0) tw.x.p[tw.prop] = lerp(tw.from, tw.to, ease(tw.style, tw.dir, clamp01((t - tw.t0) / tw.d)));
    for (const f of flashes) if (t >= f.t0) f.l.bright = lerp(f.b, f.rest, clamp01((t - f.t0) / f.d));
    for (const m of sys.meshes) if (m.spin && t < m.spin.until) m.angle += m.spin.rate * dt;
    for (const em of sys.emitters) {
      const rate = num(em.p.Rate, 0) * mult;
      if (!em.enabled || rate <= 0) continue;
      em.acc += rate * dt;
      const n = Math.floor(em.acc);
      em.acc -= n;
      if (n) spawn(em, n);
    }
    for (const r of sys.ribbons) {
      if (r.kind !== "trail") continue;
      const life = num(r.p.Lifetime, 2);
      r.pts = r.pts.filter((q) => t - q.t < life);
      // New point objects: snapshots already taken keep the old ones.
      if (motion === "travel") r.pts = r.pts.map((q) => ({ t: q.t, a: add(q.a, [0, 0, TRAVEL_SPEED * dt]), b: add(q.b, [0, 0, TRAVEL_SPEED * dt]) }));
      if (r.enabled && r.a0 && r.a1) r.pts.push({ t, a: posed(r.a0.pos), b: posed(r.a1.pos) });
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i]!;
      const ts = num(q.em.p.TimeScale, 1);
      q.age += dt * ts;
      if (q.age >= q.life) {
        parts.splice(i, 1);
        continue;
      }
      const acc = vec3(q.em.p.Acceleration);
      q.vel = mul(add(q.vel, mul(acc, dt * ts)), 2 ** (-num(q.em.p.Drag, 0) * dt * ts));
      q.pos = add(q.pos, mul(q.vel, dt * ts));
      // Travel: the camera follows the root, so particles left in the world drift back; locked ones ride along.
      if (motion === "travel" && q.em.p.LockedToPart !== true) q.pos = add(q.pos, [0, 0, TRAVEL_SPEED * dt]);
      q.rot += q.rs * dt * ts;
    }
    while (next < wanted.length && t + dt > wanted[next]! - 1e-9) {
      out.push({
        t: wanted[next]!,
        parts: parts.map((q) => ({ pos: q.pos, vel: q.vel, age: q.age, life: q.life, rot: q.rot, k: q.k, em: q.em })),
        ribbons: sys.ribbons.map((r) => ({ r, width0: num(r.p.Width0, 1), width1: num(r.p.Width1, 1), curve0: num(r.p.CurveSize0, 0), curve1: num(r.p.CurveSize1, 0), pts: r.pts.slice(), a: r.a0?.pos ?? [0, 0, 0], b: r.a1?.pos ?? [0, 0, 0], enabled: r.enabled })).filter((x) => x.r.kind === "trail" || x.enabled),
        lights: sys.lights.filter((l) => l.p.Enabled !== false).map((l) => ({ l, bright: l.bright, pos: l.frame.pos })),
        shells: sys.shells.map((s) => ({ s, transparency: num(s.p.Transparency, 0) })),
        meshes: sys.meshes.map((m) => ({ m, transparency: num(m.p.Transparency, 0), scale: num(m.p.Scale, 1), angle: m.angle })),
      });
      next++;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// rendering

interface Camera {
  pos: V3;
  fwd: V3;
  right: V3;
  up: V3;
  f: number;
  cx: number;
  cy: number;
}

interface Proj {
  x: number;
  y: number;
  z: number;
  k: number;
}

function project(c: Camera, p: V3): Proj {
  const d = sub(p, c.pos);
  const z = dot(d, c.fwd);
  const zz = Math.max(z, 0.05);
  return { x: c.cx + (c.f * dot(d, c.right)) / zz, y: c.cy - (c.f * dot(d, c.up)) / zz, z, k: c.f / zz };
}

const VIEW_DIR: Record<PreviewView, V3> = {
  // From behind the character (it faces -Z), a little above and to the right: the usual player camera.
  game: norm([0.45, 0.42, 1]),
  front: norm([0.15, 0.25, -1]),
  side: norm([1, 0.2, 0.05]),
  top: norm([0.05, 1, 0.25]),
};

function makeCamera(view: PreviewView, target: V3, radius: number, size: number): Camera {
  const fov = (40 * Math.PI) / 180;
  const dir = VIEW_DIR[view];
  const dist = Math.max(4, (radius * 1.12) / Math.tan(fov / 2));
  const pos = add(target, mul(dir, dist));
  const fwd = norm(sub(target, pos));
  const right = norm(cross(fwd, Math.abs(fwd[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0]));
  const up = cross(right, fwd);
  return { pos, fwd, right, up, f: size / 2 / Math.tan(fov / 2), cx: size / 2, cy: size / 2 };
}

/** Opaque float RGB canvas for one frame. */
interface Canvas {
  w: number;
  h: number;
  rgb: Float32Array;
}

/** Roblox-style blend: LightEmission 0 is alpha blending, 1 is additive; in between mixes the two. */
function blend(cv: Canvas, i: number, col: V3, a: number, emission: number): void {
  if (a <= 0) return;
  const keep = 1 - a * (1 - emission);
  const o = i * 3;
  cv.rgb[o] = cv.rgb[o]! * keep + col[0] * a;
  cv.rgb[o + 1] = cv.rgb[o + 1]! * keep + col[1] * a;
  cv.rgb[o + 2] = cv.rgb[o + 2]! * keep + col[2] * a;
}

function drawBackground(cv: Canvas): void {
  for (let y = 0; y < cv.h; y++) {
    const u = y / cv.h;
    const c: V3 = [lerp(0.085, 0.03, u), lerp(0.1, 0.035, u), lerp(0.15, 0.055, u)];
    for (let x = 0; x < cv.w; x++) cv.rgb.set(c, (y * cv.w + x) * 3);
  }
}

function drawLine(cv: Canvas, a: Proj, b: Proj, col: V3, alpha: number): void {
  const n = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)));
  for (let i = 0; i <= n; i++) {
    const u = n ? i / n : 0;
    const x = Math.round(lerp(a.x, b.x, u));
    const y = Math.round(lerp(a.y, b.y, u));
    if (x >= 0 && y >= 0 && x < cv.w && y < cv.h) blend(cv, y * cv.w + x, col, alpha, 0);
  }
}

function drawGrid(cv: Canvas, cam: Camera, ground: number, center: V3, span: number): void {
  const step = span > 40 ? 8 : span > 16 ? 4 : 2;
  const n = Math.ceil(span / step) + 2;
  const ox = Math.round(center[0] / step) * step;
  const oz = Math.round(center[2] / step) * step;
  const near = 0.3;
  const clip = (a: V3, b: V3): [Proj, Proj] | undefined => {
    const za = dot(sub(a, cam.pos), cam.fwd);
    const zb = dot(sub(b, cam.pos), cam.fwd);
    if (za < near && zb < near) return undefined;
    if (za < near) a = add(a, mul(sub(b, a), (near - za) / (zb - za)));
    else if (zb < near) b = add(b, mul(sub(a, b), (near - zb) / (za - zb)));
    return [project(cam, a), project(cam, b)];
  };
  for (let i = -n; i <= n; i++) {
    for (const [a, b] of [
      [[ox + i * step, ground, oz - n * step], [ox + i * step, ground, oz + n * step]],
      [[ox - n * step, ground, oz + i * step], [ox + n * step, ground, oz + i * step]],
    ] as Array<[V3, V3]>) {
      const seg = clip(a, b);
      if (seg) drawLine(cv, seg[0], seg[1], [0.45, 0.55, 0.7], 0.16);
    }
  }
}

/** Projected convex polygon fill (flat colour), for the reference figure and shells. */
function fillPoly(cv: Canvas, pts: Array<[number, number]>, col: V3, alpha: number, emission: number): void {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const x1 = Math.min(cv.w - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(cv.h - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let inside = 0;
      // 2x2 supersampling for a soft edge.
      for (const [sx, sy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ]) {
        const px = x + sx!;
        const py = y + sy!;
        let pos = 0;
        let neg = 0;
        for (let i = 0; i < pts.length; i++) {
          const [ax, ay] = pts[i]!;
          const [bx, by] = pts[(i + 1) % pts.length]!;
          const c = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
          if (c > 0) pos++;
          else if (c < 0) neg++;
        }
        if (pos === 0 || neg === 0) inside++;
      }
      if (inside) blend(cv, y * cv.w + x, col, (alpha * inside) / 4, emission);
    }
  }
}

function drawFigure(cv: Canvas, cam: Camera, ground: number): void {
  // A blocky 5-stud character (legs 2, torso 2, head 1) facing -Z, as a scale reference.
  const box = (c: V3, h: V3, shade: number): void => {
    const corners: V3[] = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) corners.push([c[0] + sx * h[0], c[1] + sy * h[1], c[2] + sz * h[2]]);
    const faces = [
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 5, 7, 3],
    ];
    const normals: V3[] = [
      [-1, 0, 0],
      [1, 0, 0],
      [0, -1, 0],
      [0, 1, 0],
      [0, 0, -1],
      [0, 0, 1],
    ];
    faces.forEach((f, i) => {
      const n = normals[i]!;
      const center = add(c, [n[0] * h[0], n[1] * h[1], n[2] * h[2]]);
      if (dot(n, sub(cam.pos, center)) <= 0) return;
      const lit = 0.55 + 0.45 * Math.max(0, dot(n, norm([0.4, 0.8, 0.3])));
      const g = shade * lit;
      fillPoly(cv, f.map((k) => {
        const p = project(cam, corners[k]!);
        return [p.x, p.y] as [number, number];
      }), [g * 0.95, g, g * 1.15], 1, 0);
    });
  };
  const y = ground;
  box([-0.5, y + 1, 0], [0.48, 1, 0.48], 0.2);
  box([0.5, y + 1, 0], [0.48, 1, 0.48], 0.2);
  box([0, y + 3, 0], [1, 1, 0.5], 0.24);
  box([-1.5, y + 3, 0], [0.48, 1, 0.48], 0.21);
  box([1.5, y + 3, 0], [0.48, 1, 0.48], 0.21);
  box([0, y + 4.6, 0], [0.55, 0.55, 0.55], 0.26);
}

function drawGlow(cv: Canvas, p: Proj, radius: number, col: V3, intensity: number): void {
  if (p.z <= 0.1 || radius < 0.5 || intensity <= 0) return;
  const x0 = Math.max(0, Math.floor(p.x - radius));
  const x1 = Math.min(cv.w - 1, Math.ceil(p.x + radius));
  const y0 = Math.max(0, Math.floor(p.y - radius));
  const y1 = Math.min(cv.h - 1, Math.ceil(p.y + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const r = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) / radius;
      if (r < 1) blend(cv, y * cv.w + x, col, intensity * (1 - r) ** 2, 1);
    }
  }
}

function drawParticle(cv: Canvas, cam: Camera, q: Snapshot["parts"][number]): void {
  const p = q.em.p;
  const u = q.age / q.life;
  const size = at(q.em.size, u);
  const alpha = clamp01(1 - at(q.em.transparency, u));
  if (size <= 0.001 || alpha <= 0.004) return;
  const s = project(cam, q.pos);
  if (s.z <= 0.2) return;
  const col = colAt(q.em.color, u);
  const emission = clamp01(num(p.LightEmission, 0));
  const brightness = num(p.Brightness, 1);
  const c: V3 = [col[0] * brightness, col[1] * brightness, col[2] * brightness];
  let half = (size / 2) * s.k;
  let sx = 1;
  let sy = 1;
  let ang = (-q.rot * Math.PI) / 180;
  const squash = at(q.em.squash, u);
  if (squash < 0) {
    sy = 1 - squash * 0.8;
    sx = 1 / Math.sqrt(sy);
  } else if (squash > 0) {
    sx = 1 + squash * 0.8;
    sy = 1 / Math.sqrt(sx);
  }
  const orient = p.Orientation;
  let flat: { ux: number; uy: number; vx: number; vy: number } | undefined;
  if (orient === "VelocityParallel" && len(q.vel) > 1e-4) {
    // The texture's top points along the travel.
    const s2 = project(cam, add(q.pos, mul(norm(q.vel), 0.05)));
    ang = Math.atan2(s2.x - s.x, -(s2.y - s.y));
  } else if (orient === "VelocityPerpendicular") {
    const n = norm(len(q.vel) > 1e-4 ? q.vel : [0, 1, 0]);
    const a1 = norm(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
    const b1 = cross(n, a1);
    const pa = project(cam, add(q.pos, mul(a1, size / 2)));
    const pb = project(cam, add(q.pos, mul(b1, size / 2)));
    flat = { ux: pa.x - s.x, uy: pa.y - s.y, vx: pb.x - s.x, vy: pb.y - s.y };
    half = Math.max(Math.hypot(flat.ux, flat.uy), Math.hypot(flat.vx, flat.vy));
  }
  const reach = half * Math.max(sx, sy) * 1.02 + 1;
  if (reach < 0.3) return;
  const x0 = Math.max(0, Math.floor(s.x - reach));
  const x1 = Math.min(cv.w - 1, Math.ceil(s.x + reach));
  const y0 = Math.max(0, Math.floor(s.y - reach));
  const y1 = Math.min(cv.h - 1, Math.ceil(s.y + reach));
  if (x0 > x1 || y0 > y1) return;
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  // Tiny particles still cover at least a pixel's worth of light.
  const boost = half < 0.75 ? Math.min(4, 0.75 / Math.max(half, 0.05)) ** 2 * 0.5 : 1;
  const det = flat ? flat.ux * flat.vy - flat.uy * flat.vx : 0;
  const tab = flipbookFrame(q.em.sprite, q);
  if (flat && Math.abs(det) < 1e-6) return;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - s.x;
      const dy = y + 0.5 - s.y;
      let uu: number;
      let vv: number;
      if (flat) {
        uu = (dx * flat.vy - dy * flat.vx) / det;
        vv = (flat.ux * dy - flat.uy * dx) / det;
      } else {
        // Screen y is down; sprite v is up.
        const rx = dx * cos + dy * sin;
        const ry = -dx * sin + dy * cos;
        uu = rx / (half * sx);
        vv = -ry / (half * sy);
      }
      if (uu < -1 || uu > 1 || vv < -1 || vv > 1) continue;
      const a = sample(tab, uu, vv) * alpha * boost;
      if (a > 0.002) blend(cv, y * cv.w + x, c, Math.min(1, a), emission);
    }
  }
}

/** Camera-facing ribbon through screen points, each with a half width, colour and alpha. */
/** Camera-facing ribbon; `u` (0-1 along it) and `tex` map a stretched texture onto it. */
function drawRibbon(cv: Canvas, pts: Array<{ x: number; y: number; hw: number; col: V3; a: number; u?: number }>, emission: number, tex?: Float32Array): void {
  if (pts.length < 2) return;
  const maxHw = Math.max(...pts.map((p) => p.hw));
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.x)) - maxHw - 1));
  const x1 = Math.min(cv.w - 1, Math.ceil(Math.max(...pts.map((p) => p.x)) + maxHw + 1));
  const y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y)) - maxHw - 1));
  const y1 = Math.min(cv.h - 1, Math.ceil(Math.max(...pts.map((p) => p.y)) + maxHw + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let best = Infinity;
      let bi = 0;
      let bt = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const l2 = ex * ex + ey * ey;
        const t = l2 > 0 ? clamp01(((px - a.x) * ex + (py - a.y) * ey) / l2) : 0;
        const d = Math.hypot(px - (a.x + ex * t), py - (a.y + ey * t));
        if (d < best) {
          best = d;
          bi = i;
          bt = t;
        }
      }
      const a = pts[bi]!;
      const b = pts[bi + 1]!;
      const hw = lerp(a.hw, b.hw, bt);
      const cover = clamp01(hw + 0.5 - best);
      if (cover <= 0) continue;
      let alpha = lerp(a.a, b.a, bt) * cover;
      if (tex) {
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const cx = a.x + ex * bt;
        const cy = a.y + ey * bt;
        // Screen y is down: the texture's top lies on the ribbon's left, seen from its tail.
        const side = ex * (py - cy) - ey * (px - cx) < 0 ? -1 : 1;
        alpha *= sample(tex, lerp(a.u ?? 0, b.u ?? 1, bt) * 2 - 1, (side * best) / Math.max(hw, 0.5));
      }
      const col: V3 = [lerp(a.col[0], b.col[0], bt), lerp(a.col[1], b.col[1], bt), lerp(a.col[2], b.col[2], bt)];
      blend(cv, y * cv.w + x, col, alpha, emission);
    }
  }
}

function drawBeam(cv: Canvas, cam: Camera, rb: Snapshot["ribbons"][number]): void {
  const p = rb.r.p;
  const A = rb.r.a0;
  const B = rb.r.a1;
  if (!A || !B) return;
  const P0 = rb.a;
  const P3 = rb.b;
  // Curve sizes as they were at this frame (they can be tweened), like the widths.
  const P1 = add(P0, mul(A.right, rb.curve0));
  const P2 = sub(P3, mul(B.right, rb.curve1));
  const n = Math.max(8, Math.min(48, num(p.Segments, 10)));
  const tr = numSeq(p.Transparency, 0);
  const cs = colSeq(p.Color);
  const brightness = num(p.Brightness, 1);
  const pts: Array<{ x: number; y: number; hw: number; col: V3; a: number; u: number }> = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const v = 1 - u;
    const w = add(add(mul(P0, v * v * v), mul(P1, 3 * v * v * u)), add(mul(P2, 3 * v * u * u), mul(P3, u * u * u)));
    const s = project(cam, w);
    if (s.z <= 0.2) continue;
    const col = colAt(cs, u);
    pts.push({ x: s.x, y: s.y, hw: (lerp(rb.width0, rb.width1, u) / 2) * s.k, col: [col[0] * brightness, col[1] * brightness, col[2] * brightness], a: clamp01(1 - at(tr, u)), u });
  }
  drawRibbon(cv, pts, clamp01(num(p.LightEmission, 0)), rb.r.tex);
}

function drawTrail(cv: Canvas, cam: Camera, rb: Snapshot["ribbons"][number], t: number): void {
  const p = rb.r.p;
  const life = num(p.Lifetime, 2);
  const tr = numSeq(p.Transparency, 0);
  const ws = numSeq(p.WidthScale, 1);
  const cs = colSeq(p.Color);
  // FaceCamera off (Roblox's default): the trail is the surface its two attachments swept, seen at its real angle
  // (a blade swing seen edge-on is a line); WidthScale draws each edge in toward the middle.
  if (p.FaceCamera !== true) {
    const emission = clamp01(num(p.LightEmission, 0));
    const edge = rb.pts.map((q) => {
      const age = clamp01((t - q.t) / life);
      const mid = mul(add(q.a, q.b), 0.5);
      const w = at(ws, age);
      return { a: project(cam, add(mid, mul(sub(q.a, mid), w))), b: project(cam, add(mid, mul(sub(q.b, mid), w))), col: colAt(cs, age), al: clamp01(1 - at(tr, age)), u: 1 - age };
    });
    for (let i = 0; i + 1 < edge.length; i++) {
      const e0 = edge[i]!;
      const e1 = edge[i + 1]!;
      // Two triangles per step; v runs across the trail from Attachment0 (-1) to Attachment1 (1).
      const quad: Array<[Proj, Proj, Proj, [number, number, number], [number, number, number]]> = [
        [e0.a, e0.b, e1.b, [0, 0, 1], [-1, 1, 1]],
        [e0.a, e1.b, e1.a, [0, 1, 1], [-1, 1, -1]],
      ];
      for (const [A, B, C, w, v] of quad) {
        if (A.z <= 0.2 || B.z <= 0.2 || C.z <= 0.2) continue;
        const area = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
        if (Math.abs(area) < 1e-6) continue;
        const x0 = Math.max(0, Math.floor(Math.min(A.x, B.x, C.x)));
        const x1 = Math.min(cv.w - 1, Math.ceil(Math.max(A.x, B.x, C.x)));
        const y0 = Math.max(0, Math.floor(Math.min(A.y, B.y, C.y)));
        const y1 = Math.min(cv.h - 1, Math.ceil(Math.max(A.y, B.y, C.y)));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const w0 = ((B.x - px) * (C.y - py) - (B.y - py) * (C.x - px)) / area;
            const w1 = ((C.x - px) * (A.y - py) - (C.y - py) * (A.x - px)) / area;
            const w2 = 1 - w0 - w1;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            // w: 0 at the older end of this step, 1 at the newer; interpolate age-driven colour and alpha.
            const k = w0 * w[0] + w1 * w[1] + w2 * w[2];
            const col: V3 = [lerp(e0.col[0], e1.col[0], k), lerp(e0.col[1], e1.col[1], k), lerp(e0.col[2], e1.col[2], k)];
            let alpha = lerp(e0.al, e1.al, k);
            if (rb.r.tex) alpha *= sample(rb.r.tex, lerp(e0.u, e1.u, k) * 2 - 1, w0 * v[0] + w1 * v[1] + w2 * v[2]);
            blend(cv, y * cv.w + x, col, alpha, emission);
          }
        }
      }
    }
    return;
  }
  const pts = rb.pts
    .map((q) => {
      const age = clamp01((t - q.t) / life);
      const mid = mul(add(q.a, q.b), 0.5);
      const s = project(cam, mid);
      return { x: s.x, y: s.y, hw: ((len(sub(q.a, q.b)) / 2) * at(ws, age)) * s.k, col: colAt(cs, age), a: clamp01(1 - at(tr, age)), z: s.z, u: 1 - age };
    })
    .filter((q) => q.z > 0.2);
  drawRibbon(cv, pts, clamp01(num(p.LightEmission, 0)), rb.r.tex);
}

function drawShell(cv: Canvas, cam: Camera, sh: Snapshot["shells"][number]): void {
  const p = sh.s.p;
  const size = vec3(p.Size, [1, 1, 1]);
  const col = (p.Color as { Color3?: V3 } | undefined)?.Color3 ?? [1, 1, 1];
  const a = clamp01(1 - sh.transparency);
  const neon = p.Material === "Neon";
  const s = project(cam, sh.s.pos);
  if (s.z <= 0.2 || a <= 0) return;
  const r = (Math.max(size[0], size[1], size[2]) / 2) * s.k;
  const x0 = Math.max(0, Math.floor(s.x - r));
  const x1 = Math.min(cv.w - 1, Math.ceil(s.x + r));
  const y0 = Math.max(0, Math.floor(s.y - r));
  const y1 = Math.min(cv.h - 1, Math.ceil(s.y + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y) / r;
      if (d >= 1) continue;
      // ForceField and glass read as a fresnel rim; neon as a solid glow.
      const rim = neon ? 0.85 : 0.12 + 0.88 * d ** 3;
      blend(cv, y * cv.w + x, col, a * rim * clamp01((1 - d) * r), neon ? 0.6 : 1);
    }
  }
}

/** World position of a mesh vertex: placement times a turn about the mesh's own up axis, at Scale times its size. */
function meshPoint(m: MeshItem, v: V3, scale: number, angle: number): V3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = v[0] * m.size[0] * scale;
  const y = v[1] * m.size[1] * scale;
  const z = v[2] * m.size[2] * scale;
  // CFrame.Angles(0, a, 0): x' = x cos + z sin, z' = -x sin + z cos.
  const lx = x * c + z * s;
  const lz = -x * s + z * c;
  return add(m.pos, add(add(mul(m.frame.right, lx), mul(m.frame.up, y)), mul(m.frame.back, lz)));
}

/** Front-facing triangles, far to near, with the texture (or flat alpha) and a little facing shade. */
function drawMesh(cv: Canvas, cam: Camera, sm: Snapshot["meshes"][number]): void {
  const { m, scale, angle } = sm;
  const alpha = clamp01(1 - sm.transparency);
  if (alpha <= 0 || scale <= 0) return;
  const pts = m.mesh.positions.map((v) => meshPoint(m, v, scale, angle));
  const scr = pts.map((p) => project(cam, p));
  const tris: Array<{ z: number; i: [number, number, number] }> = [];
  for (const tri of m.mesh.triangles) {
    const [a, b, c] = tri.map((i) => scr[i]!) as [Proj, Proj, Proj];
    if (a.z <= 0.2 || b.z <= 0.2 || c.z <= 0.2) continue;
    // Screen y is down: a counter-clockwise (front) triangle has a negative signed area here.
    if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >= 0) continue;
    tris.push({ z: (a.z + b.z + c.z) / 3, i: tri });
  }
  tris.sort((p, q) => q.z - p.z);
  const light = norm([0.4, 0.8, 0.3]);
  for (const { i } of tris) {
    const [a, b, c] = i.map((k) => scr[k]!) as [Proj, Proj, Proj];
    const [ua, ub, uc] = i.map((k) => m.mesh.uvs[k]!);
    const n = norm(cross(sub(pts[i[1]]!, pts[i[0]]!), sub(pts[i[2]]!, pts[i[0]]!)));
    const shade = 0.72 + 0.28 * Math.abs(dot(n, light));
    const col: V3 = [m.col[0] * shade, m.col[1] * shade, m.col[2] * shade];
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const x1 = Math.min(cv.w - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const y1 = Math.min(cv.h - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
        const w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        let k = alpha;
        if (m.tex) {
          const u = w0 * ua![0] + w1 * ub![0] + w2 * uc![0];
          const v = w0 * ua![1] + w1 * ub![1] + w2 * uc![1];
          k *= sample(m.tex, u * 2 - 1, v * 2 - 1);
        }
        blend(cv, y * cv.w + x, col, k, 0.5);
      }
    }
  }
}

function bloom(cv: Canvas): void {
  const n = cv.w * cv.h;
  for (let ch = 0; ch < 3; ch++) {
    const m: Mask = { w: cv.w, h: cv.h, a: new Float32Array(n) };
    for (let i = 0; i < n; i++) m.a[i] = Math.max(0, cv.rgb[i * 3 + ch]! - 0.55);
    const b = blurMask(m, Math.max(2, cv.w / 48));
    for (let i = 0; i < n; i++) cv.rgb[i * 3 + ch] = cv.rgb[i * 3 + ch]! + b.a[i]! * 0.8;
  }
}

function defaultTimes(meta: System["meta"]): number[] {
  const life = Math.max(0.1, num(meta.maxLifetime, 1));
  if (meta.loop) {
    const t0 = Math.max(1.5, 2 * life);
    return [t0, t0 + 0.25, t0 + 0.5, t0 + 0.75];
  }
  // A one-shot is visible until its last event's particles die; impacts change fastest at the start.
  const last = Math.max(0, ...(meta.timeline ?? []).map((e) => num(e.t, 0)));
  const end = Math.max(0.2, last + life);
  return [0.03, ...[0.14, 0.3, 0.55, 0.85].map((k) => Math.round(Math.max(0.05, end * k) * 1000) / 1000)];
}

/** Renders a contact sheet of a compiled VFX system (one root Part with an `RGbloxVfx` attribute). */
export function renderVfxPreview(model: RojoModelNode, opts: PreviewOptions = {}): PreviewResult {
  const quality = opts.quality ?? "high";
  const view = opts.view ?? "game";
  const size = Math.round(Math.min(512, Math.max(96, opts.size ?? 256)));
  const ground = opts.ground === undefined ? -3 : opts.ground;
  const reference = opts.reference ?? true;
  const generated = new Map(Object.entries(opts.generated ?? {}).map(([name, g]) => [g!.id, name as GenTextureName]));
  const probe = readSystem(model, generated);
  const times = (opts.times?.length ? opts.times : defaultTimes(probe.meta)).slice(0, 8).map((t) => Math.min(60, Math.max(0, t)));
  const seed = seedOf(String(model.name ?? "vfx"));
  // Simulate on fresh copies: the timeline mutates emitter, beam and light state.
  const sys = readSystem(structuredClone(model), generated);
  const motion = !opts.motion || opts.motion === "auto" ? autoMotion(sys) : opts.motion;
  const snaps = simulate(sys, times, quality, seed, motion);
  const notes = new Set(sys.notes);
  if (motion === "swing") notes.add(`Motion: the root swings ${SWING_DEG} degrees each way about its forward axis every ${SWING_PERIOD} s, so its trails draw a weapon swing; in a game the part's own motion lays them.`);
  if (motion === "travel") notes.add(`Motion: the root travels forward at ${TRAVEL_SPEED} studs/s with the camera following, so its trails and world-space particles stream back; in a game the part's own motion lays them.`);
  // Frame every snapshot the same way: centre and radius from the root, attachments and live particles.
  const pts: V3[] = [[0, 0, 0], mul(sys.rootSize, 0.5), mul(sys.rootSize, -0.5)];
  for (const r of sys.ribbons) for (const f of [r.a0, r.a1]) if (f) pts.push(f.pos);
  // A mesh's reach at its largest tweened scale: the corners of its bounds, kept in frame below.
  const meshCorners: V3[] = [];
  for (const m of sys.meshes) {
    const big = Math.max(1, ...snaps.flatMap((s) => s.meshes.filter((x) => x.m === m).map((x) => x.scale)));
    const b = meshBounds(m.mesh);
    for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) meshCorners.push(meshPoint(m, [x, y, z], big, 0));
  }
  pts.push(...meshCorners);
  for (const s of snaps) for (const q of s.parts) pts.push(q.pos);
  for (const s of snaps) for (const rb of s.ribbons) for (const q of rb.pts) pts.push(q.a, q.b);
  if (reference && ground !== null) pts.push([0, ground, 0], [0, ground + 5.2, 0]);
  const center = mul(pts.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / pts.length);
  const dists = pts.map((p) => len(sub(p, center))).sort((a, b) => a - b);
  let radius = Math.max(2.5, dists[Math.floor(dists.length * 0.75)] ?? 2.5);
  // Keep the whole reference figure, feet to head, in frame.
  if (reference && ground !== null) radius = Math.max(radius, len(sub([0, ground, 0], center)) * 1.1, len(sub([0, ground + 5.2, 0], center)) * 1.1);
  for (const c of meshCorners) radius = Math.max(radius, len(sub(c, center)) * 0.9);
  const cam = makeCamera(view, center, radius, size);
  const gap = 6;
  const W = snaps.length * size + (snaps.length - 1) * gap;
  const sheet = new Uint8Array(W * size * 4);
  for (let i = 0; i < W * size; i++) sheet.set([11, 13, 18, 255], i * 4);
  const frames: PreviewFrame[] = [];
  const tMax = Math.max(...times, 1e-3);
  snaps.forEach((snap, fi) => {
    const cv: Canvas = { w: size, h: size, rgb: new Float32Array(size * size * 3) };
    drawBackground(cv);
    if (ground !== null) drawGrid(cv, cam, ground, center, radius * 2.5);
    for (const l of snap.lights) {
      const col = (l.l.p.Color as { Color3?: V3 } | undefined)?.Color3 ?? [1, 1, 1];
      const range = num(l.l.p.Range, 8);
      drawGlow(cv, project(cam, l.pos), range * 0.55 * project(cam, l.pos).k, col, Math.min(0.5, l.bright * 0.08));
      if (ground !== null) drawGlow(cv, project(cam, [l.pos[0], ground, l.pos[2]]), range * 0.6 * project(cam, [l.pos[0], ground, l.pos[2]]).k, col, Math.min(0.35, l.bright * 0.05));
    }
    if (reference && ground !== null) drawFigure(cv, cam, ground);
    // Painter's order, far to near; ZOffset moves a layer toward the camera.
    const items: Array<{ z: number; draw: () => void }> = [];
    for (const q of snap.parts) items.push({ z: dot(sub(q.pos, cam.pos), cam.fwd) - num(q.em.p.ZOffset, 0), draw: () => drawParticle(cv, cam, q) });
    for (const rb of snap.ribbons) {
      const mid = mul(add(rb.a, rb.b), 0.5);
      items.push({ z: dot(sub(mid, cam.pos), cam.fwd), draw: () => (rb.r.kind === "beam" ? drawBeam(cv, cam, rb) : drawTrail(cv, cam, rb, snap.t)) });
    }
    for (const sh of snap.shells) items.push({ z: dot(sub(sh.s.pos, cam.pos), cam.fwd), draw: () => drawShell(cv, cam, sh) });
    for (const sm of snap.meshes) items.push({ z: dot(sub(sm.m.pos, cam.pos), cam.fwd), draw: () => drawMesh(cv, cam, sm) });
    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.draw();
    bloom(cv);
    // Time bar: where this frame sits between 0 and the last frame.
    const barY = size - 4;
    const fill = Math.round((snap.t / tMax) * (size - 12));
    for (let x = 6; x < size - 6; x++) {
      const on = x - 6 < fill;
      for (let y = barY; y < barY + 2; y++) cv.rgb.set(on ? [0.75, 0.82, 0.95] : [0.22, 0.25, 0.32], (y * size + x) * 3);
    }
    const ox = fi * (size + gap);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const s = (y * size + x) * 3;
        const d = (y * W + ox + x) * 4;
        // Soft shoulder instead of a hard clip, so overlapping glow keeps its colour.
        for (let ch = 0; ch < 3; ch++) {
          const v = cv.rgb[s + ch]!;
          sheet[d + ch] = Math.round(255 * (v <= 0.8 ? v : 0.8 + 0.2 * (1 - Math.exp(-(v - 0.8) / 0.2))));
        }
        sheet[d + 3] = 255;
      }
    }
    frames.push({ t: snap.t, particles: snap.parts.length });
  });
  notes.add("Approximate preview, not Roblox's renderer: judge timing, layering, silhouette and colour here; confirm the look in Play.");
  return { png: encodePng(W, size, sheet), width: W, height: size, frames, view, quality, motion, notes: [...notes] };
}
