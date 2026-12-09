import { shapeSdf } from "./icon-3d.ts";
import type { Material, Scene, View } from "./icon-render.ts";
import { iconRoleColor, shapeBounds, shapeCenter, type IconColors, type IconDef, type IconLayer, type IconRole } from "./icons.ts";
import {
  around,
  blend,
  box,
  capsule,
  circle2,
  custom,
  cut,
  cut2,
  cylinder,
  ellipsoid,
  extrude,
  hull,
  inflate,
  inter,
  inter2,
  lathe,
  mirrorX,
  mirrorZ,
  move,
  move2,
  offset2,
  paint,
  poly2,
  rect2,
  scale,
  seg2,
  shell,
  sphere,
  sweep,
  torus,
  turn,
  turn2,
  union,
  union2,
  zones,
  type Shape2,
  type Vec2,
} from "./sdf3.ts";

// 3D models of RGblox's content icons for the `render` finish (ADR-019), built for RGblox from simple solids; each one
// depicts the same object as its 2D drawing in `icons.ts` and takes its colours from the icon's palette, so colour
// overrides recolour the model. Units are free (the renderer frames every model to the same share of the cell);
// y is up and z points at the viewer. Icons without a model (the system icons) are their 2D drawing extruded.

type Build = (c: IconColors) => Scene;

function kit(): { mats: Material[]; add: (m: Material) => number } {
  const mats: Material[] = [];
  return {
    mats,
    add: (m) => {
      mats.push(m);
      return mats.length - 1;
    },
  };
}

/** A point of the 24-unit icon grid (y down) on the model's picture plane (y up, 10 grid units per model unit). */
const g2 = (x: number, y: number): Vec2 => [(x - 12) / 10, (12 - y) / 10];

/** A half profile in (radius, y) from the axis back to the axis, mirrored so the axis lies inside the lathe. */
function profile(pts: readonly Vec2[]): Shape2 {
  return poly2([...pts, ...[...pts].reverse().map(([r, y]) => [-r, y] as const)]);
}

/** A smooth curve through the points (Catmull-Rom; ends kept), n samples per span. */
function smooth(pts: readonly Vec2[], n = 6): Vec2[] {
  const out: Vec2[] = [];
  const at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))]!;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** A regular star, first point straight up. */
function starPts(cx: number, cy: number, ro: number, ri: number, n = 5): Vec2[] {
  return Array.from({ length: n * 2 }, (_x, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 === 0 ? ro : ri;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  });
}

/** A section for `sweep`: half-thickness `edge` at the outline, rising at `slope` to `top` inside (bevels, ridges). */
function bevel(edge: number, slope: number, top: number): Shape2 {
  const run = (top - edge) / slope;
  return poly2([[0, edge], [-run, top], [-50, top], [-50, -top], [-run, -top], [0, -edge]]);
}

const metal = (color: string, rough = 0.28): Material => ({ color, metal: 1, rough });
const gloss = (color: string, rough = 0.35, coat = 0.5): Material => ({ color, rough, coat });
const matte = (color: string, rough = 0.8, grain = 0.08): Material => ({ color, rough, tex: { kind: "grain", scale: 12, amount: grain } });

/** Materials of a chess piece: its body and the darker bands. */
function chessMats(k: ReturnType<typeof kit>, c: IconColors): [number, number] {
  return [k.add(gloss(c.base, 0.35, 0.5)), k.add(gloss(c.shade, 0.4, 0.4))];
}

/** A chess piece's turned foot and stem up to `top`, with a collar band there and one above the foot. */
function chessBody(neck: number, top: number, body: number, band: number): ReturnType<typeof lathe> {
  const shape = lathe(profile(smooth([[0, -0.92], [0.62, -0.92], [0.62, -0.8], [0.5, -0.72], [0.46, -0.64], [neck + 0.1, -0.44], [neck, top - 0.1], [neck + 0.16, top - 0.04], [neck + 0.16, top], [0, top]], 3)));
  return zones(shape, (_x, y) => (y > top - 0.12 || (y < -0.7 && y > -0.82) ? band : body));
}

const MODELS: Record<string, Build> = {
  coin(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.26));
    const face = k.add(metal(c.base, 0.36));
    const T = 0.17;
    const disc = turn(cylinder(1, T, 0.07), "x", 90);
    const well = mirrorZ(move(turn(cylinder(0.8, 0.045), "x", 90), [0, 0, T]));
    const mark = move(extrude(seg2([0, -0.42], [0, 0.42], 0.22), 0.05, 0.035), [0, 0, T - 0.04]);
    return { solid: union(cut(paint(disc, gold), well, face), paint(mark, gold)), materials: k.mats, view: { yaw: 32, pitch: 12 } };
  },

  gem(c) {
    const k = kit();
    const stone = k.add({ color: c.base, rough: 0.06, coat: 1, emit: 0.06 });
    const planes: Array<[number, number, number, number]> = [[0, 1, 0, 0.45]];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const b = a + Math.PI / 8;
      planes.push([0.6 * Math.cos(a), 0.8, 0.6 * Math.sin(a), 0.72]);
      planes.push([0.669 * Math.cos(b), -0.743, 0.669 * Math.sin(b), 0.632]);
    }
    for (let i = 0; i < 16; i++) planes.push([Math.cos((i * Math.PI) / 8), 0, Math.sin((i * Math.PI) / 8), 1]);
    return { solid: paint(hull(planes), stone), materials: k.mats, view: { yaw: 20, pitch: 24 } };
  },

  heart(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.32, 0.6));
    const outline = union2(circle2(0.49, -0.39, 0.26), circle2(0.49, 0.39, 0.26), move2(turn2(rect2(0.573, 0.573, 0.14), 45), [0, -0.06]));
    return { solid: paint(extrude(outline, 0.34, 0.33), red), materials: k.mats, view: { yaw: 22, pitch: 12 } };
  },

  sword(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 1, rough: 0.22, tex: { kind: "brushed", scale: 8, amount: 0.06 } });
    const gold = k.add(metal(c.accent, 0.3));
    const grip = k.add({ color: "#5A3A22", rough: 0.75, tex: { kind: "stripes", scale: 14, amount: 0.35 } });
    // The drawing's proportions (blade, guard, grip and pommel as wide as it draws them) and its tip to the upper
    // right: the first model was a fifth thinner than the drawing and pointed the other way (ADR-024).
    const blade = sweep(poly2([[-0.21, -0.1], [0.21, -0.1], [0.21, 1.3], [0, 1.62], [-0.21, 1.3]]), bevel(0.014, 0.42, 0.075));
    const guard = union(capsule([-0.46, -0.195, 0], [0.46, -0.195, 0], 0.12), mirrorX(move(sphere(0.15), [0.49, -0.195, 0])));
    const handle = move(cylinder(0.105, 0.25, 0.02), [0, -0.545, 0]);
    const pommel = move(sphere(0.17), [0, -0.925, 0]);
    return {
      solid: union(paint(blade, steel), paint(union(guard, pommel), gold), paint(handle, grip)),
      materials: k.mats,
      view: { yaw: -28, pitch: 8, roll: 45 },
    };
  },

  shield(c) {
    const k = kit();
    const enamel = k.add({ color: c.base, rough: 0.45, coat: 0.35, tex: { kind: "grain", scale: 7, amount: 0.05 } });
    const gold = k.add(metal(c.accent, 0.3));
    const side = smooth([[0.75, 0.05], [0.66, -0.45], [0.36, -0.78], [0, -0.96]], 4);
    const outline = poly2([[-0.75, 0.78], [0.75, 0.78], ...side, ...[...side].reverse().slice(1).map(([x, y]) => [-x, y] as const)]);
    const dome = move(sphere(2.2), [0, 0, -1.9]);
    const plate = inter(shell(dome, 0.07), extrude(outline, 1.5));
    // The rim reaches a hair past the plate, so the plate's cut edge hides under the gold.
    const rim = inter(shell(dome, 0.1), extrude(cut2(offset2(outline, 0.012), offset2(outline, -0.11)), 1.5));
    const stripe = inter(shell(dome, 0.095), extrude(inter2(rect2(0.11, 2), offset2(outline, -0.05)), 1.5));
    return { solid: union(paint(plate, enamel), paint(union(rim, stripe), gold)), materials: k.mats, view: { yaw: 24, pitch: 10 } };
  },

  potion(c) {
    const k = kit();
    const liquid = k.add({ color: c.base, rough: 0.08, coat: 1, emit: 0.12 });
    // Glass tinted like the drawing's neck, over a flask filled most of the way: glass in the pale light colour read
    // as a milky flask, a third of it near-white (ADR-024).
    const glass = k.add({ color: c.shade, rough: 0.05, coat: 1 });
    const cork = k.add({ color: c.accent, rough: 0.85, tex: { kind: "grain", scale: 18, amount: 0.25 } });
    const flask = zones(blend(0.12, sphere(0.78), move(cylinder(0.22, 0.25, 0.03), [0, 0.85, 0])), (_x, y) => (y < 0.3 ? liquid : glass));
    const lip = paint(move(torus(0.235, 0.06), [0, 1.08, 0]), glass);
    const stopper = paint(move(cylinder(0.2, 0.14, 0.05), [0, 1.2, 0]), cork);
    return { solid: union(flask, lip, stopper), materials: k.mats, view: { yaw: 20, pitch: 12 } };
  },

  chest(c) {
    const k = kit();
    const wood = k.add({ color: c.base, rough: 0.7, tex: { kind: "wood", scale: 2.2, amount: 0.3 } });
    const gold = k.add(metal(c.accent, 0.32));
    const dark = k.add({ color: "#2A1A0E", rough: 0.9 });
    const W = 1;
    const D = 0.62;
    const base = move(box(W, 0.42, D, 0.04), [0, -0.3, 0]);
    const lid = inter(move(turn(cylinder(0.64, W, 0.04), "z", 90), [0, 0.12, 0]), move(box(W + 0.05, 0.4, 0.7), [0, 0.5, 0]));
    const body = union(base, lid);
    const grooves = inter(shell(base, 0.02), union(move(box(2, 0.012, 2), [0, -0.3, 0]), move(box(2, 0.012, 2), [0, -0.02, 0])));
    const straps = inter(inflate(body, 0.025), mirrorX(move(box(0.08, 2, 2), [0.6, 0, 0])));
    const trim = inter(inflate(body, 0.02), move(box(2, 0.035, 2), [0, 0.12, 0]));
    const lock = move(box(0.15, 0.17, 0.05, 0.03), [0, 0.04, D + 0.03]);
    const keyhole = move(extrude(union2(circle2(0.045, 0, 0.03), rect2(0.022, 0.06, 0, 0, -0.04)), 0.1), [0, 0.04, D + 0.1]);
    return {
      solid: union(cut(paint(body, wood), grooves), paint(union(straps, trim), gold), cut(paint(lock, gold), keyhole, dark)),
      materials: k.mats,
      view: { yaw: 28, pitch: 22 },
    };
  },

  key(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.28));
    const ring = extrude(cut2(circle2(0.44, -0.62, 0), circle2(0.2, -0.62, 0)), 0.085, 0.06);
    const shaft = capsule([-0.2, 0, 0], [1.02, 0, 0], 0.085);
    const collar = move(turn(torus(0.1, 0.045), "z", 90), [-0.16, 0, 0]);
    const teeth = union(move(box(0.075, 0.17, 0.07, 0.025), [0.62, -0.2, 0]), move(box(0.075, 0.12, 0.07, 0.025), [0.92, -0.15, 0]));
    return { solid: paint(union(ring, shaft, collar, teeth), gold), materials: k.mats, view: { yaw: 18, pitch: 16 } };
  },

  crown(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.28));
    const gem = k.add({ color: c.accent, rough: 0.06, coat: 1, emit: 0.08 });
    const velvet = k.add({ color: c.accent, rough: 0.95, tex: { kind: "grain", scale: 10, amount: 0.15 } });
    const band = lathe(rect2(0.08, 0.24, 0.03, 0.92, -0.12));
    const spike = move(turn(extrude(poly2([[-0.36, 0], [0.36, 0], [0, 0.62]]), 0.05, 0.03), "y", 90), [0.92, 0.08, 0]);
    const tip = move(sphere(0.1), [0.92, 0.74, 0]);
    const metalPart = paint(union(band, around(spike, 5), around(tip, 5)), gold);
    const gems = paint(around(move(ellipsoid(0.06, 0.1, 0.1), [1.0, -0.12, 0]), 5), gem);
    const cushion = paint(move(ellipsoid(0.84, 0.42, 0.84), [0, 0.02, 0]), velvet);
    return { solid: turn(union(metalPart, gems, cushion), "y", -18), materials: k.mats, view: { yaw: 25, pitch: 24 } };
  },

  trophy(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.26));
    const plinth = k.add({ color: c.accent, rough: 0.55, coat: 0.3, tex: { kind: "wood", scale: 3, amount: 0.2 } });
    const cup = lathe(profile([[0, 0], [0.18, 0.02], [0.5, 0.25], [0.7, 0.6], [0.76, 1.0], [0.78, 1.06], [0.7, 1.06], [0.66, 0.68], [0.48, 0.38], [0.2, 0.18], [0, 0.15]]));
    const stem = blend(0.1, move(cylinder(0.09, 0.28), [0, -0.22, 0]), move(sphere(0.15), [0, -0.2, 0]));
    const foot = lathe(rect2(0.42, 0.05, 0.03, 0, -0.55));
    const handle = mirrorX(inter(move(turn(torus(0.28, 0.06), "x", 90), [0.76, 0.62, 0]), move(box(0.4, 0.5, 0.2), [1.12, 0.62, 0])));
    const base = move(box(0.56, 0.16, 0.42, 0.04), [0, -0.76, 0]);
    return { solid: union(paint(union(cup, stem, foot, handle), gold), paint(base, plinth)), materials: k.mats, view: { yaw: 18, pitch: 18 } };
  },

  clock(c) {
    const k = kit();
    const case_ = k.add(gloss(c.base, 0.32, 0.6));
    const dial = k.add({ color: c.light, rough: 0.55 });
    const ink = k.add({ color: c.accent, rough: 0.4 });
    // Built face up (y), then turned to face the viewer: -z on the dial is 12 o'clock, +x is 3.
    const body = cut(cylinder(1, 0.16, 0.08), move(cylinder(0.86, 0.1), [0, 0.2, 0]), dial);
    const bezel = move(torus(0.9, 0.09), [0, 0.13, 0]);
    const ticks = around(move(box(0.07, 0.015, 0.025), [0.7, 0.115, 0]), 12);
    const hands = union(move(box(0.045, 0.015, 0.22), [0, 0.13, -0.2]), move(box(0.3, 0.015, 0.035), [0.28, 0.145, 0]), move(cylinder(0.06, 0.03), [0, 0.15, 0]));
    const model = union(paint(body, case_), paint(bezel, case_), paint(union(ticks, hands), ink));
    return { solid: turn(model, "x", 90), materials: k.mats, view: { yaw: 24, pitch: 12 } };
  },

  gift(c) {
    const k = kit();
    const wrap = k.add(gloss(c.base, 0.5, 0.35));
    const ribbon = k.add({ color: c.accent, rough: 0.3, metal: 0.4, coat: 0.4 });
    const crate = move(box(0.82, 0.58, 0.82, 0.04), [0, -0.3, 0]);
    const lid = move(box(0.9, 0.14, 0.9, 0.05), [0, 0.38, 0]);
    const skin = inflate(union(crate, lid), 0.015);
    const ribbons = union(inter(skin, box(0.14, 2, 2)), inter(skin, box(2, 2, 0.14)));
    const loop = (s: number) => move(turn(turn(torus(0.2, 0.07), "x", 90), "z", s * 35), [s * 0.22, 0.68, 0]);
    const bow = union(loop(1), loop(-1), move(sphere(0.12), [0, 0.58, 0]));
    return { solid: union(paint(union(crate, lid), wrap), paint(union(ribbons, bow), ribbon)), materials: k.mats, view: { yaw: 28, pitch: 24 } };
  },

  bag(c) {
    const k = kit();
    const cloth = k.add({ color: c.base, rough: 0.85, tex: { kind: "grain", scale: 12, amount: 0.12 } });
    const cord = k.add({ color: c.accent, rough: 0.55, metal: 0.3 });
    const sack = blend(0.3, move(ellipsoid(0.86, 0.74, 0.8), [0, -0.28, 0]), move(cylinder(0.24, 0.22), [0, 0.42, 0]));
    const top = blend(0.12, move(ellipsoid(0.36, 0.16, 0.36), [0, 0.72, 0]), around(move(ellipsoid(0.16, 0.12, 0.12), [0.26, 0.7, 0]), 5));
    const tie = move(torus(0.27, 0.07), [0, 0.5, 0]);
    return { solid: union(paint(blend(0.12, sack, top), cloth), paint(tie, cord)), materials: k.mats, view: { yaw: 20, pitch: 16 } };
  },

  cart(c) {
    const k = kit();
    const basket = k.add(gloss(c.base, 0.4, 0.4));
    const frame = k.add(metal(c.accent, 0.3));
    const rubber = k.add({ color: "#2C313C", rough: 0.7 });
    const outer = extrude(poly2([[-0.55, -0.2], [0.72, -0.2], [0.92, 0.55], [-0.62, 0.55]]), 0.48, 0.05);
    const inner = extrude(poly2([[-0.47, -0.12], [0.66, -0.12], [0.86, 0.75], [-0.56, 0.75]]), 0.4);
    const slots = union(move(box(0.5, 0.035, 0.6), [0.15, 0.08, 0]), move(box(0.55, 0.035, 0.6), [0.17, 0.3, 0]));
    const tub = cut(cut(outer, inner), slots);
    const handle = union(mirrorZ(capsule([-0.6, 0.5, 0.42], [-0.82, 0.85, 0.42], 0.045)), capsule([-0.82, 0.85, -0.5], [-0.82, 0.85, 0.5], 0.055));
    const rails = mirrorZ(union(capsule([-0.45, -0.38, 0.38], [0.7, -0.38, 0.38], 0.04), capsule([-0.4, -0.2, 0.38], [-0.4, -0.38, 0.38], 0.035), capsule([0.62, -0.2, 0.38], [0.62, -0.38, 0.38], 0.035)));
    const wheels = mirrorZ(union(move(turn(cylinder(0.11, 0.045, 0.02), "x", 90), [-0.38, -0.5, 0.38]), move(turn(cylinder(0.11, 0.045, 0.02), "x", 90), [0.62, -0.5, 0.38])));
    return { solid: union(paint(tub, basket), paint(union(handle, rails), frame), paint(wheels, rubber)), materials: k.mats, view: { yaw: 30, pitch: 18 } };
  },

  flag(c) {
    const k = kit();
    const cloth = k.add({ color: c.base, rough: 0.7, tex: { kind: "grain", scale: 14, amount: 0.08 } });
    const pole = k.add(metal(c.accent, 0.3));
    const flat = extrude(cut2(rect2(0.79, 0.38, 0.02, 0.07, 0.62), poly2([[0.9, 0.24], [0.9, 1.0], [0.6, 0.62]])), 0.025, 0.02);
    // Folds deepen away from the pole; the distance is divided by the fold's steepest slope to stay a safe bound.
    const wave = (x: number, y: number) => (0.22 * Math.sin(5 * (x + 0.72)) + 0.05 * Math.sin(3 * y)) * Math.min(1, (x + 0.72) / 0.4);
    const sheet = custom((x, y, z) => flat.d(x, y, z - wave(x, y)) / 1.9, [flat.lo[0], flat.lo[1], -0.32], [flat.hi[0], flat.hi[1], 0.32]);
    const staff = union(move(cylinder(0.055, 1.05, 0.02), [-0.76, 0, 0]), move(sphere(0.1), [-0.76, 1.12, 0]));
    return { solid: union(paint(sheet, cloth), paint(staff, pole)), materials: k.mats, view: { yaw: 34, pitch: 12 } };
  },

  paw(c) {
    const k = kit();
    const pad = k.add({ color: c.base, rough: 0.5, coat: 0.3, tex: { kind: "grain", scale: 10, amount: 0.06 } });
    const lobe = (x: number, y: number, r: number, depth: number) => move(ellipsoid(r, r, depth), [x, y, 0]);
    const palm = blend(0.16, lobe(-0.17, -0.4, 0.42, 0.26), lobe(0.17, -0.4, 0.42, 0.26), lobe(0, -0.18, 0.3, 0.22));
    const toe = (x: number, y: number, r: number) => move(ellipsoid(r, r * 1.08, r * 0.8), [x, y, 0]);
    const toes = union(toe(-0.64, 0.14, 0.23), toe(-0.26, 0.54, 0.24), toe(0.26, 0.54, 0.24), toe(0.64, 0.14, 0.23));
    return { solid: paint(union(palm, toes), pad), materials: k.mats, view: { yaw: 16, pitch: 14 } };
  },

  star(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.3));
    const outline = offset2(poly2(starPts(0, -0.08, 0.8, 0.36)), 0.06);
    return { solid: paint(inflate(sweep(outline, bevel(0.06, 0.7, 0.3)), 0.015), gold), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  bolt(c) {
    const k = kit();
    const charge = k.add({ color: c.base, rough: 0.3, coat: 0.6, emit: 0.05 });
    const pts = [g2(14.4, 3.2), g2(6.2, 13.2), g2(11.6, 13.2), g2(9.6, 20.8), g2(17.8, 10.4), g2(12.6, 10.4)];
    return { solid: paint(sweep(offset2(poly2(pts), 0.05), bevel(0.08, 0.6, 0.2)), charge), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  flame(c) {
    const k = kit();
    const outer = k.add({ color: c.base, rough: 0.5, emit: 0.55 });
    const inner = k.add({ color: c.light, rough: 0.5, emit: 0.9 });
    const big = [g2(12, 2.5), g2(15.2, 7.2), g2(18.2, 11), g2(18.6, 15.6), g2(16.4, 19.6), g2(12, 21.5), g2(7.6, 19.6), g2(5.4, 15.6), g2(6.2, 11.4), g2(8.4, 9.2), g2(9, 12.2), g2(10.6, 8)];
    const small = [g2(12, 11), g2(14.6, 14.4), g2(15, 17.4), g2(12, 19.8), g2(9, 17.4), g2(9.6, 14.6)];
    return {
      solid: union(paint(extrude(poly2(big), 0.22, 0.21), outer), paint(move(extrude(poly2(small), 0.16, 0.15), [0, 0, 0.12]), inner)),
      materials: k.mats,
      view: { yaw: 16, pitch: 8 },
    };
  },

  egg(c) {
    const k = kit();
    const shellM = k.add({ color: c.base, rough: 0.45, coat: 0.3 });
    const spotM = k.add({ color: c.accent, rough: 0.4, coat: 0.3 });
    const radius = (y: number) => {
      const t = Math.acos(Math.max(-1, Math.min(1, y)));
      return 0.72 * Math.sin(t) * (1 - 0.13 * Math.cos(t));
    };
    const pts: Vec2[] = [];
    for (let i = 0; i <= 40; i++) pts.push([radius(Math.cos((i / 40) * Math.PI)), Math.cos((i / 40) * Math.PI)]);
    // Spots as (degrees round from the front, height, size): the drawing's three, then some round the sides.
    const spots = [[-25, -0.32, 0.17], [24, 0.1, 0.14], [20, -0.56, 0.12], [72, 0.38, 0.13], [80, -0.3, 0.11], [-75, 0.3, 0.11], [-10, 0.62, 0.09]].map(([a, y, r]) => {
      const t = (a! * Math.PI) / 180;
      return [radius(y!) * Math.sin(t), y!, radius(y!) * Math.cos(t), r!] as const;
    });
    const spotted = zones(lathe(profile(pts)), (x, y, z) => (spots.some(([sx, sy, sz, r]) => (x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2 < r * r) ? spotM : shellM));
    return { solid: spotted, materials: k.mats, view: { yaw: 20, pitch: 12 } };
  },

  skull(c) {
    const k = kit();
    const bone = k.add({ color: c.base, rough: 0.6, tex: { kind: "grain", scale: 9, amount: 0.06 } });
    const hole = k.add({ color: c.accent, rough: 0.9 });
    const head = blend(0.25, move(ellipsoid(0.82, 0.76, 0.8), [0, 0.2, -0.04]), move(box(0.6, 0.3, 0.5, 0.26), [0, -0.22, 0.12]), move(box(0.4, 0.2, 0.36, 0.16), [0, -0.6, 0.16]));
    const holes = union(mirrorX(move(ellipsoid(0.21, 0.23, 0.3), [0.3, -0.06, 0.6])), move(ellipsoid(0.07, 0.11, 0.3), [0, -0.3, 0.62]));
    const teeth = union(...[-0.15, 0, 0.15].map((x) => move(box(0.012, 0.1, 0.3), [x, -0.62, 0.5])));
    return { solid: cut(cut(paint(head, bone), holes, hole), teeth, hole), materials: k.mats, view: { yaw: 18, pitch: 6 } };
  },

  dice(c) {
    const k = kit();
    const body = k.add(gloss(c.base, 0.3, 0.6));
    const pip = k.add({ color: c.accent, rough: 0.5 });
    const s = 0.8;
    const off = 0.065;
    const dent = (x: number, y: number, z: number, r = 0.12) => move(sphere(r), [x, y, z]);
    const pips = union(
      dent(0, s + 0.06, 0, 0.17),
      dent(-0.35, 0.35, s + off),
      dent(0.35, -0.35, s + off),
      dent(s + off, 0.38, -0.38),
      dent(s + off, 0, 0),
      dent(s + off, -0.38, 0.38),
    );
    return { solid: cut(paint(box(s, s, s, 0.17), body), pips, pip), materials: k.mats, view: { yaw: 32, pitch: 26 } };
  },

  crate(c) {
    const k = kit();
    const card = k.add({ color: c.base, rough: 0.85, tex: { kind: "grain", scale: 16, amount: 0.08 } });
    const tape = k.add(gloss(c.accent, 0.35, 0.3));
    const body = box(0.9, 0.62, 0.72, 0.03);
    const seam = move(box(0.95, 0.04, 0.008), [0, 0.62, 0]);
    const strip = inter(inter(inflate(body, 0.012), box(2, 2, 0.15)), move(box(2, 0.6, 2), [0, 0.5, 0]));
    return { solid: union(cut(paint(body, card), seam), paint(strip, tape)), materials: k.mats, view: { yaw: 32, pitch: 26 } };
  },

  clover(c) {
    const k = kit();
    const leafM = k.add(gloss(c.base, 0.45, 0.35));
    const stem = k.add({ color: c.shade, rough: 0.6 });
    // Each leaf is two soft lobes and a point, blended: the valley between the lobes reads as the vein.
    const leaf = blend(0.14, move(ellipsoid(0.25, 0.25, 0.11), [-0.16, 0.56, 0]), move(ellipsoid(0.25, 0.25, 0.11), [0.16, 0.56, 0]), move(ellipsoid(0.13, 0.3, 0.08), [0, 0.24, 0]));
    const leaves = union(...[45, 135, 225, 315].map((a) => turn(leaf, "z", a)));
    const stalk = union(capsule([0.02, -0.1, -0.04], [0.14, -0.6, -0.04], 0.06), capsule([0.14, -0.6, -0.04], [0.3, -1.0, -0.04], 0.06));
    return { solid: union(paint(leaves, leafM), paint(stalk, stem)), materials: k.mats, view: { yaw: 14, pitch: 16 } };
  },

  book(c) {
    const k = kit();
    const cover = k.add({ color: c.base, rough: 0.6, tex: { kind: "grain", scale: 10, amount: 0.08 } });
    const pages = k.add({ color: c.light, rough: 0.7, tex: { kind: "stripes", scale: 40, amount: 0.25, axis: "z" } });
    const label = k.add({ color: c.accent, rough: 0.5 });
    const boards = union(mirrorZ(move(box(0.7, 0.95, 0.045, 0.02), [0, 0, 0.19])), move(box(0.12, 0.95, 0.235, 0.1), [-0.66, 0, 0]));
    const block = move(box(0.66, 0.91, 0.15, 0.01), [0.02, 0, 0]);
    const plate = move(box(0.36, 0.2, 0.012, 0.01), [0.05, 0.35, 0.235]);
    return { solid: union(paint(boards, cover), paint(block, pages), paint(plate, label)), materials: k.mats, view: { yaw: 34, pitch: 14 } };
  },

  cash(c) {
    const k = kit();
    const note = k.add({ color: c.base, rough: 0.75, tex: { kind: "grain", scale: 14, amount: 0.06 } });
    const edges = k.add({ color: c.base, rough: 0.8, tex: { kind: "stripes", scale: 40, amount: 0.25 } });
    const print = k.add({ color: c.light, rough: 0.7 });
    const band = k.add(gloss(c.accent, 0.4, 0.3));
    const stack = paint(move(box(0.95, 0.14, 0.52, 0.02), [0, -0.05, 0]), edges);
    const tilt = (7 * Math.PI) / 180;
    const top = zones(turn(move(box(0.95, 0.014, 0.52, 0.01), [0, 0.105, 0]), "y", 7), (x, _y, z) => {
      const lx = x * Math.cos(tilt) - z * Math.sin(tilt);
      const lz = x * Math.sin(tilt) + z * Math.cos(tilt);
      const framed = Math.abs(lx) > 0.82 || Math.abs(lz) > 0.4;
      const seal = (lx / 0.22) ** 2 + (lz / 0.2) ** 2 < 1;
      return framed || seal ? print : note;
    });
    const strap = paint(inter(inflate(union(stack, top), 0.012), move(box(0.16, 1, 1), [-0.45, 0, 0])), band);
    return { solid: union(stack, top, strap), materials: k.mats, view: { yaw: 22, pitch: 34 } };
  },

  rocket(c) {
    const k = kit();
    const hullM = k.add(gloss(c.base, 0.35, 0.5));
    const red = k.add(gloss(c.accent, 0.35, 0.5));
    const glass = k.add({ color: c.shade, rough: 0.06, coat: 1 });
    const steel = k.add(metal("#8A96A3", 0.35));
    const fire = k.add({ color: c.light, rough: 0.6, emit: 1.1 });
    const body = zones(lathe(profile(smooth([[0, 1.15], [0.12, 1.08], [0.25, 0.9], [0.34, 0.65], [0.38, 0.35], [0.38, -0.35], [0.33, -0.58], [0.26, -0.68], [0, -0.68]], 5))), (_x, y) => (y > 0.62 ? red : hullM));
    const fins = paint(around(extrude(poly2([[0.3, -0.05], [0.62, -0.42], [0.66, -0.82], [0.3, -0.55]]), 0.045, 0.03), 3), red);
    const port = paint(move(turn(cylinder(0.14, 0.05, 0.03), "x", 90), [0, 0.22, 0.35]), glass);
    const rim = paint(move(turn(torus(0.15, 0.035), "x", 90), [0, 0.22, 0.37]), steel);
    const nozzle = paint(lathe(profile([[0, -0.66], [0.2, -0.66], [0.25, -0.82], [0, -0.82]])), steel);
    const flame = paint(lathe(profile(smooth([[0, -0.8], [0.18, -0.88], [0.15, -1.0], [0.06, -1.15], [0, -1.25]], 4))), fire);
    return { solid: union(body, fins, port, rim, nozzle, flame), materials: k.mats, view: { yaw: 25, pitch: 10, roll: -35 } };
  },

  gamepad(c) {
    const k = kit();
    const shellM = k.add(gloss(c.base, 0.4, 0.45));
    const pad = k.add(gloss(c.light, 0.4, 0.3));
    const red = k.add(gloss(c.accent, 0.25, 0.8));
    const blue = k.add(gloss(c.shade, 0.25, 0.8));
    const stick = k.add({ color: "#2B2F38", rough: 0.6 });
    const body = blend(0.22, box(0.6, 0.12, 0.3, 0.11), mirrorX(capsule([0.42, -0.06, 0], [0.64, -0.1, 0.42], 0.2)));
    const top = 0.12;
    const dpad = move(union(box(0.17, 0.04, 0.055, 0.02), box(0.055, 0.04, 0.17, 0.02)), [-0.4, top + 0.02, -0.02]);
    const button = (x: number, z: number) => move(cylinder(0.062, 0.045, 0.02), [x, top + 0.03, z]);
    const sticks = union(...[-0.17, 0.17].map((x) => move(union(cylinder(0.05, 0.05), move(cylinder(0.085, 0.025, 0.02), [0, 0.05, 0])), [x, top + 0.03, 0.17])));
    return {
      solid: union(
        paint(body, shellM),
        paint(union(dpad, button(0.4, -0.15), button(0.4, 0.11)), pad),
        paint(button(0.53, -0.02), red),
        paint(button(0.27, -0.02), blue),
        paint(sticks, stick),
      ),
      materials: k.mats,
      view: { yaw: 8, pitch: 38 },
    };
  },

  car(c) {
    const k = kit();
    const paintM = k.add(gloss(c.base, 0.25, 0.8));
    const glass = k.add({ color: c.light, rough: 0.05, coat: 1 });
    const tire = k.add({ color: c.accent, rough: 0.75 });
    const hub = k.add(metal("#C9D3DE", 0.3));
    const lamp = k.add({ color: "#FFF4C2", rough: 0.2, emit: 0.6 });
    const arches = mirrorX(mirrorZ(move(turn(cylinder(0.29, 0.2), "x", 90), [0.6, -0.22, 0.5])));
    const shellS = cut(blend(0.12, box(1, 0.24, 0.5, 0.18), move(box(0.52, 0.24, 0.42, 0.16), [-0.1, 0.38, 0])), arches);
    const bodyS = zones(shellS, (x, y) => (y > 0.3 && y < 0.56 && Math.abs(x + 0.1) < 0.5 ? glass : paintM));
    const tires = mirrorX(mirrorZ(move(turn(cylinder(0.24, 0.1, 0.06), "x", 90), [0.6, -0.22, 0.45])));
    const hubs = mirrorX(mirrorZ(move(turn(cylinder(0.12, 0.112, 0.02), "x", 90), [0.6, -0.22, 0.45])));
    const lamps = mirrorZ(move(sphere(0.07), [0.98, 0.05, 0.3]));
    return { solid: union(bodyS, paint(tires, tire), paint(hubs, hub), paint(lamps, lamp)), materials: k.mats, view: { yaw: 40, pitch: 20 } };
  },

  wheel(c) {
    const k = kit();
    const segs = [k.add(gloss(c.base)), k.add(gloss(c.shade)), k.add(gloss(c.light)), k.add(gloss(c.accent))];
    const gold = k.add(metal("#E8B93E", 0.28));
    const bulb = k.add({ color: "#FFF6D8", rough: 0.3, emit: 0.7 });
    const pointerM = k.add(gloss(c.shade, 0.3, 0.6));
    // Built face up (y), then turned to face the viewer.
    const disc = zones(cylinder(0.92, 0.09, 0.02), (x, _y, z) => segs[(((Math.floor((Math.atan2(z, x) / (2 * Math.PI)) * 8) % 8) + 8) % 8) % 4]!);
    const rim = torus(0.95, 0.07);
    const dividers = around(move(box(0.42, 0.105, 0.012), [0.5, 0, 0]), 8);
    const hubS = cylinder(0.16, 0.13, 0.04);
    const bulbs = paint(around(move(sphere(0.045), [0.95, 0.07, 0]), 16), bulb);
    const face = turn(union(disc, paint(union(rim, dividers, hubS), gold), bulbs), "x", 90);
    const pointer = paint(move(extrude(poly2([[-0.16, 0.14], [0.16, 0.14], [0, -0.16]]), 0.06, 0.03), [0, 1.0, 0.12]), pointerM);
    return { solid: union(face, pointer), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  bell(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.26));
    const clapperM = k.add(metal(c.accent, 0.35));
    const body = lathe(profile([...smooth([[0, 0.95], [0.26, 0.92], [0.44, 0.74], [0.52, 0.44], [0.56, 0.06], [0.68, -0.3], [0.88, -0.54], [0.97, -0.66]], 4), [0.93, -0.72], [0.62, -0.6], [0, -0.52]]));
    const loop = move(turn(torus(0.16, 0.055), "x", 90), [0, 1.07, 0]);
    const clapper = move(sphere(0.17), [0, -0.72, 0]);
    return { solid: union(paint(union(body, loop), gold), paint(clapper, clapperM)), materials: k.mats, view: { yaw: 18, pitch: 16 } };
  },

  pin(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.3, 0.7));
    const white = k.add(gloss(c.light, 0.4, 0.3));
    const body = blend(0.25, move(sphere(0.62), [0, 0.3, 0]), lathe(profile([[0, -1.05], [0.4, -0.05], [0, -0.05]])));
    const dot = move(turn(cylinder(0.25, 0.06, 0.03), "x", 90), [0, 0.3, 0.57]);
    return { solid: union(paint(body, red), paint(dot, white)), materials: k.mats, view: { yaw: 18, pitch: 8 } };
  },

  hourglass(c) {
    const k = kit();
    const glass = k.add({ color: c.base, rough: 0.05, coat: 1 });
    const sand = k.add({ color: c.shade, rough: 0.8, tex: { kind: "grain", scale: 25, amount: 0.15 } });
    const wood = k.add({ color: c.accent, rough: 0.6, tex: { kind: "wood", scale: 3, amount: 0.25 } });
    const pts = smooth([[0, 0.92], [0.32, 0.9], [0.45, 0.72], [0.42, 0.42], [0.24, 0.16], [0.07, 0.02], [0.07, -0.02], [0.24, -0.16], [0.42, -0.42], [0.45, -0.72], [0.32, -0.9], [0, -0.92]], 4);
    // The glass is opaque here, so the sand is painted where it would show through: a heap below, a remainder above.
    const bulbs = zones(lathe(profile(pts)), (_x, y) => (y < -0.55 || (y > 0.06 && y < 0.36) ? sand : glass));
    const frame = union(move(cylinder(0.58, 0.06, 0.03), [0, 0.98, 0]), move(cylinder(0.58, 0.06, 0.03), [0, -0.98, 0]), around(move(cylinder(0.045, 0.93), [0.5, 0, 0]), 3));
    return { solid: union(bulbs, paint(frame, wood)), materials: k.mats, view: { yaw: 22, pitch: 14 } };
  },

  pickaxe(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 1, rough: 0.32, tex: { kind: "brushed", scale: 7, amount: 0.06 } });
    const dark = k.add(metal(c.shade, 0.4));
    const wood = k.add({ color: c.accent, rough: 0.65, tex: { kind: "wood", scale: 6, amount: 0.25 } });
    const handle = capsule([0, -1.05, 0], [0, 0.78, 0], 0.075);
    const outerR = 1.42;
    const cy = -0.55;
    const span = 50;
    const outer: Vec2[] = [];
    const innerArc: Vec2[] = [];
    for (let i = 0; i <= 20; i++) {
      const a = ((-span + (2 * span * i) / 20) * Math.PI) / 180;
      const t = 0.18 * (1 - Math.abs(a / ((span * Math.PI) / 180)) ** 1.5);
      outer.push([outerR * Math.sin(a), cy + outerR * Math.cos(a)]);
      innerArc.push([(outerR - t) * Math.sin(a), cy + (outerR - t) * Math.cos(a)]);
    }
    const head = extrude(poly2([...outer, ...innerArc.reverse()]), 0.085, 0.05);
    const collar = move(box(0.11, 0.16, 0.1, 0.03), [0, 0.78, 0]);
    return { solid: union(paint(handle, wood), paint(head, steel), paint(collar, dark)), materials: k.mats, view: { yaw: 22, pitch: 10, roll: -40 } };
  },

  bomb(c) {
    const k = kit();
    const iron = k.add(gloss(c.base, 0.32, 0.6));
    const capM = k.add(metal(c.shade, 0.35));
    const rope = k.add({ color: "#C8B48A", rough: 0.9, tex: { kind: "stripes", scale: 30, amount: 0.3 } });
    const spark = k.add({ color: c.accent, rough: 0.5, emit: 1.3 });
    const cap = move(turn(cylinder(0.22, 0.12, 0.04), "z", -32), [0.4, 0.7, 0]);
    const fuse = union(capsule([0.47, 0.82, 0], [0.6, 1.0, 0.02], 0.045), capsule([0.6, 1.0, 0.02], [0.8, 1.08, 0.04], 0.045));
    const centre: [number, number, number] = [0.84, 1.1, 0.04];
    const rays = [0, 60, 120, 180, 240, 300].map((a) => {
      const t = (a * Math.PI) / 180;
      return capsule(centre, [centre[0] + 0.17 * Math.cos(t), centre[1] + 0.17 * Math.sin(t), centre[2]], 0.022);
    });
    return {
      solid: union(paint(sphere(0.82), iron), paint(cap, capM), paint(fuse, rope), paint(union(move(sphere(0.09), centre), ...rays), spark)),
      materials: k.mats,
      view: { yaw: 16, pitch: 10 },
    };
  },

  mail(c) {
    const k = kit();
    const paper = k.add({ color: c.base, rough: 0.8, tex: { kind: "grain", scale: 12, amount: 0.05 } });
    const flapM = k.add({ color: c.base, rough: 0.75 });
    const wax = k.add(gloss(c.accent, 0.3, 0.6));
    const env = box(0.95, 0.62, 0.05, 0.04);
    const flap = move(extrude(offset2(poly2([[-0.9, 0.58], [0.9, 0.58], [0, -0.1]]), 0.02), 0.018, 0.012), [0, 0, 0.065]);
    const seal = move(turn(cylinder(0.16, 0.04, 0.03), "x", 90), [0, -0.08, 0.1]);
    return { solid: union(paint(env, paper), paint(flap, flapM), paint(seal, wax)), materials: k.mats, view: { yaw: 20, pitch: 14 } };
  },

  face(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.35, 0.5));
    const ink = k.add({ color: c.accent, rough: 0.5 });
    const marks = (x: number, y: number) => {
      const eye = (ex: number) => ((x - ex) / 0.1) ** 2 + ((y - 0.18) / 0.15) ** 2 < 1;
      const smile = y < 0 && Math.abs(Math.hypot(x, y - 0.12) - 0.42) < 0.06 && Math.abs(x) < 0.36;
      return eye(-0.3) || eye(0.3) || smile;
    };
    return { solid: zones(box(0.85, 0.82, 0.62, 0.34), (x, y, z) => (z > 0.4 && marks(x, y) ? ink : skin)), materials: k.mats, view: { yaw: 18, pitch: 8 } };
  },

  // ---- the extended set (ADR-034) ----

  apple(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.28, 0.7));
    const leafM = k.add(gloss(c.accent, 0.45, 0.35));
    const stemM = k.add({ color: "#6B4A22", rough: 0.8 });
    const body = blend(0.35, move(sphere(0.6), [-0.27, 0, 0]), move(sphere(0.6), [0.27, 0, 0]), move(sphere(0.58), [0, -0.22, 0.02]));
    const fruit = cut(body, move(sphere(0.2), [0, 0.62, 0]), skin);
    const stem = capsule([0, 0.42, 0], [0.09, 0.86, 0], 0.05);
    const leaf = move(turn(ellipsoid(0.28, 0.11, 0.035), "z", 28), [0.34, 0.8, 0]);
    return { solid: union(paint(fruit, skin), paint(stem, stemM), paint(leaf, leafM)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  banana(c) {
    const k = kit();
    const peel = k.add(gloss(c.base, 0.4, 0.4));
    const tip = k.add({ color: c.accent, rough: 0.8 });
    // A torus arc for the curve, thinned toward both ends by blending smaller spheres along it.
    const at = (deg: number): [number, number, number] => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180), 0];
    const beads = [200, 220, 240, 260, 280, 300, 320, 340].map((a) => {
      const r = 0.26 * Math.sin(((a - 190) / 160) * Math.PI) + 0.05;
      return move(ellipsoid(r * 1.25, r, r), at(a));
    });
    const fruit = blend(0.2, ...beads);
    const stem = capsule(at(200), [-1.12, 0.02, 0], 0.07);
    const end = move(sphere(0.07), at(340));
    return { solid: union(paint(fruit, peel), paint(union(stem, end), tip)), materials: k.mats, view: { yaw: 16, pitch: 20, roll: 135 } };
  },

  tree(c) {
    const k = kit();
    const leaves = k.add(gloss(c.base, 0.5, 0.3));
    const bark = k.add({ color: c.accent, rough: 0.8, tex: { kind: "wood", scale: 4, amount: 0.3 } });
    const crown = blend(0.25, move(sphere(0.56), [0, 0.38, 0]), move(sphere(0.42), [-0.5, 0.08, 0.05]), move(sphere(0.42), [0.5, 0.08, 0.05]), move(sphere(0.4), [0, 0.1, 0.32]));
    const trunk = blend(0.08, move(cylinder(0.15, 0.45, 0.04), [0, -0.55, 0]), move(cylinder(0.24, 0.05, 0.04), [0, -0.96, 0]));
    return { solid: union(paint(crown, leaves), paint(trunk, bark)), materials: k.mats, view: { yaw: 18, pitch: 16 } };
  },

  rock(c) {
    const k = kit();
    const stone = k.add({ color: c.base, rough: 0.75, tex: { kind: "grain", scale: 10, amount: 0.12 } });
    const dirs: Array<[number, number, number, number]> = [
      [0, -1, 0, 0.42], [0, 1, 0.1, 0.55], [1, 0.3, 0.2, 0.78], [-1, 0.25, 0.1, 0.8], [0.2, 0.2, 1, 0.6], [-0.3, 0.1, -1, 0.6],
      [0.7, 0.9, 0.4, 0.75], [-0.6, 0.9, 0.5, 0.72], [0.8, -0.3, 0.7, 0.8], [-0.7, -0.2, 0.8, 0.78], [0.5, 0.8, -0.6, 0.8], [-0.4, 0.7, -0.7, 0.8],
    ];
    return { solid: paint(inflate(hull(dirs), 0.05), stone), materials: k.mats, view: { yaw: 22, pitch: 18 } };
  },

  cloud(c) {
    const k = kit();
    const puff = k.add({ color: c.base, rough: 0.55, coat: 0.2 });
    const shape = blend(0.22, move(sphere(0.42), [-0.55, -0.12, 0]), move(sphere(0.56), [-0.05, 0.12, 0]), move(sphere(0.4), [0.52, -0.08, 0]), move(sphere(0.34), [0.1, -0.2, 0.25]));
    return { solid: paint(inter(shape, move(box(2, 1, 2), [0, 0.68, 0])), puff), materials: k.mats, view: { yaw: 14, pitch: 14 } };
  },

  sun(c) {
    const k = kit();
    const core = k.add({ color: c.base, rough: 0.35, coat: 0.5, emit: 0.35 });
    const rayM = k.add({ color: c.accent, rough: 0.4, coat: 0.4, emit: 0.3 });
    const ray = extrude(offset2(poly2([[0.66, -0.14], [1.0, 0], [0.66, 0.14]]), 0.03), 0.08, 0.06);
    const rays = union(...[0, 45, 90, 135, 180, 225, 270, 315].map((a) => turn(ray, "z", a)));
    return { solid: union(paint(ellipsoid(0.6, 0.6, 0.34), core), paint(rays, rayM)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  moon(c) {
    const k = kit();
    const rockM = k.add({ color: c.base, rough: 0.6, tex: { kind: "grain", scale: 9, amount: 0.08 } });
    const crater = k.add({ color: c.accent, rough: 0.7 });
    const outline = cut2(circle2(0.9, -0.05, -0.04), circle2(0.74, 0.45, 0.38));
    const body = extrude(outline, 0.26, 0.25);
    const pits = union(move(sphere(0.13), [-0.55, -0.2, 0.28]), move(sphere(0.1), [-0.15, -0.62, 0.27]));
    return { solid: cut(paint(body, rockM), pits, crater), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  snowflake(c) {
    const k = kit();
    const ice = k.add({ color: c.base, rough: 0.12, coat: 1, emit: 0.05 });
    const hub = k.add({ color: c.light, rough: 0.2, coat: 1 });
    const arm = union(
      move(box(0.08, 0.92, 0.07, 0.05), [0, 0, 0]),
      ...[1, -1].flatMap((s) => [capsule([0, 0.48, 0], [s * 0.26, 0.74, 0], 0.065), capsule([0, -0.48, 0], [s * 0.26, -0.74, 0], 0.065)]),
    );
    const arms = union(arm, turn(arm, "z", 60), turn(arm, "z", -60));
    return { solid: union(paint(arms, ice), paint(turn(cylinder(0.2, 0.1, 0.05), "x", 90), hub)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  droplet(c) {
    const k = kit();
    const water = k.add({ color: c.base, rough: 0.06, coat: 1, emit: 0.05 });
    const drop = lathe(profile(smooth([[0, 1.0], [0.18, 0.62], [0.44, 0.15], [0.6, -0.25], [0.56, -0.6], [0.34, -0.84], [0, -0.9]], 6)));
    return { solid: paint(drop, water), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  axe(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 1, rough: 0.28, tex: { kind: "brushed", scale: 7, amount: 0.06 } });
    const wood = k.add({ color: c.accent, rough: 0.65, tex: { kind: "wood", scale: 6, amount: 0.25 } });
    const handle = capsule([0, -1.0, 0], [0, 0.95, 0], 0.08);
    const edge: Vec2[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = ((140 + (80 * i) / 12) * Math.PI) / 180;
      edge.push([0.1 + 0.78 * Math.cos(a), 0.52 + 0.62 * Math.sin(a)]);
    }
    const head = sweep(poly2([[0.16, 0.86], [0.16, 0.22], ...edge.reverse(), [-0.06, 0.86]]), bevel(0.012, 0.5, 0.1));
    return { solid: union(paint(handle, wood), paint(head, steel)), materials: k.mats, view: { yaw: 22, pitch: 8, roll: -32 } };
  },

  hammer(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 1, rough: 0.32 });
    const wood = k.add({ color: c.accent, rough: 0.65, tex: { kind: "wood", scale: 6, amount: 0.25 } });
    const handle = capsule([0, -1.05, 0], [0, 0.6, 0], 0.09);
    const head = union(move(box(0.55, 0.22, 0.22, 0.05), [0, 0.72, 0]), move(turn(cylinder(0.25, 0.08, 0.04), "z", 90), [0.58, 0.72, 0]), move(turn(cylinder(0.25, 0.08, 0.04), "z", 90), [-0.58, 0.72, 0]));
    return { solid: union(paint(handle, wood), paint(head, steel)), materials: k.mats, view: { yaw: 24, pitch: 12, roll: -34 } };
  },

  bow(c) {
    const k = kit();
    const wood = k.add({ color: c.base, rough: 0.55, coat: 0.3, tex: { kind: "wood", scale: 5, amount: 0.2 } });
    const stringM = k.add({ color: c.accent, rough: 0.6 });
    const shaft = k.add({ color: c.shade, rough: 0.6 });
    const tip = k.add(metal("#C9D3DE", 0.3));
    const grip = k.add({ color: c.light, rough: 0.8, tex: { kind: "stripes", scale: 16, amount: 0.3 } });
    const limb = inter(move(turn(torus(1.05, 0.07), "x", 90), [-0.55, 0, 0]), move(box(0.6, 1.2, 0.2), [0.2, 0, 0]));
    const ends = [1, -1].map((s) => [-0.55 + 1.05 * Math.cos(1.0), s * 1.05 * Math.sin(1.0), 0] as [number, number, number]);
    const string = capsule(ends[0]!, ends[1]!, 0.018);
    const arrow = capsule([-0.45, 0, 0.05], [0.72, 0, 0.05], 0.03);
    const head = move(turn(lathe(profile([[0, 0.2], [0.09, 0], [0, 0]])), "z", -90), [0.7, 0, 0.05]);
    const wrap = move(cylinder(0.1, 0.13, 0.03), [0.5, 0, 0]);
    return {
      solid: union(paint(limb, wood), paint(string, stringM), paint(arrow, shaft), paint(head, tip), paint(wrap, grip)),
      materials: k.mats,
      view: { yaw: 18, pitch: 10, roll: -135 },
    };
  },

  swords(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 1, rough: 0.22, tex: { kind: "brushed", scale: 8, amount: 0.06 } });
    const gold = k.add(metal(c.accent, 0.3));
    const one = (deg: number, z: number) =>
      move(
        turn(
          union(
            paint(sweep(poly2([[-0.14, -0.2], [0.14, -0.2], [0.14, 1.12], [0, 1.34], [-0.14, 1.12]]), bevel(0.012, 0.4, 0.055)), steel),
            paint(union(capsule([-0.32, -0.26, 0], [0.32, -0.26, 0], 0.08), move(cylinder(0.07, 0.2, 0.02), [0, -0.5, 0]), move(sphere(0.12), [0, -0.78, 0])), gold),
          ),
          "z",
          deg,
        ),
        [0, 0, z],
      );
    return { solid: union(one(45, 0.06), one(-45, -0.06)), materials: k.mats, view: { yaw: 10, pitch: 12 } };
  },

  shuriken(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 1, rough: 0.26, tex: { kind: "brushed", scale: 6, amount: 0.05 } });
    const outline = cut2(offset2(poly2(starPts(0, 0, 1, 0.3, 4)), 0.03), circle2(0.14));
    return { solid: paint(sweep(outline, bevel(0.015, 0.45, 0.11)), steel), materials: k.mats, view: { yaw: 20, pitch: 24, roll: 12 } };
  },

  wand(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.28));
    const stick = k.add(gloss(c.accent, 0.35, 0.5));
    const star = move(sweep(offset2(poly2(starPts(0, 0, 0.5, 0.22)), 0.04), bevel(0.04, 0.7, 0.18)), [0, 0.78, 0]);
    const rod = union(capsule([0, -1.05, 0], [0, 0.32, 0], 0.07), move(cylinder(0.11, 0.06, 0.02), [0, -0.78, 0]));
    return { solid: union(paint(star, gold), paint(rod, stick)), materials: k.mats, view: { yaw: 18, pitch: 10, roll: -38 } };
  },

  anvil(c) {
    const k = kit();
    const iron = k.add({ color: c.base, metal: 0.8, rough: 0.4 });
    const face = k.add({ color: c.light, metal: 1, rough: 0.25 });
    const side = poly2([[-1.0, 0.42], [0.78, 0.42], [0.78, 0.14], [0.36, 0.08], [0.26, -0.18], [0.26, -0.3], [0.55, -0.44], [0.55, -0.62], [-0.55, -0.62], [-0.55, -0.44], [-0.26, -0.3], [-0.26, -0.18], [-0.38, 0.08], [-0.62, 0.14]]);
    const body = extrude(side, 0.32, 0.05);
    return { solid: zones(body, (_x, y) => (y > 0.38 ? face : iron)), materials: k.mats, view: { yaw: 28, pitch: 20 } };
  },

  shirt(c) {
    const k = kit();
    const cloth = k.add({ color: c.base, rough: 0.8, tex: { kind: "grain", scale: 14, amount: 0.08 } });
    const stripe = k.add({ color: c.accent, rough: 0.8 });
    const outline = cut2(poly2([g2(8.6, 3.6), g2(15.4, 3.6), g2(21.2, 7.4), g2(19.2, 11.8), g2(16.8, 10.6), g2(16.8, 20.6), g2(7.2, 20.6), g2(7.2, 10.6), g2(4.8, 11.8), g2(2.8, 7.4)]), circle2(0.32, 0, 0.86));
    const body = sweep(offset2(outline, 0.03), bevel(0.06, 0.5, 0.16));
    return { solid: zones(body, (_x, y) => (y > -0.24 && y < -0.02 ? stripe : cloth)), materials: k.mats, view: { yaw: 16, pitch: 10 } };
  },

  cap(c) {
    const k = kit();
    const cloth = k.add({ color: c.base, rough: 0.7, tex: { kind: "grain", scale: 12, amount: 0.08 } });
    const brimM = k.add({ color: c.shade, rough: 0.6 });
    const button = k.add({ color: c.accent, rough: 0.5 });
    const dome = inter(sphere(0.75), move(box(1, 0.8, 1), [0, 0.78, 0]));
    const brim = move(cylinder(0.5, 0.035, 0.03), [0, 0.03, 0.62]);
    const top = move(sphere(0.09), [0, 0.76, 0]);
    return { solid: turn(union(paint(dome, cloth), paint(inter(brim, move(box(1, 1, 0.6), [0, 0, 0.9])), brimM), paint(top, button)), "y", -30), materials: k.mats, view: { yaw: 16, pitch: 22 } };
  },

  helmet(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 1, rough: 0.3 });
    const dark = k.add({ color: "#2A2F38", rough: 0.9 });
    const plumeM = k.add({ color: c.accent, rough: 0.8, tex: { kind: "grain", scale: 12, amount: 0.15 } });
    const helm = blend(0.1, move(sphere(0.7), [0, 0.12, 0]), move(cylinder(0.7, 0.42, 0.12), [0, -0.3, 0]));
    const slit = union(move(box(0.48, 0.05, 0.5), [0, -0.02, 0.55]), move(box(0.05, 0.3, 0.5), [0, -0.28, 0.55]));
    const plume = blend(0.1, move(ellipsoid(0.16, 0.24, 0.2), [0, 0.86, -0.05]), move(ellipsoid(0.13, 0.15, 0.26), [0, 0.92, -0.32]));
    return { solid: union(cut(paint(helm, steel), slit, dark), paint(plume, plumeM)), materials: k.mats, view: { yaw: 22, pitch: 10 } };
  },

  boot(c) {
    const k = kit();
    const leather = k.add({ color: c.base, rough: 0.55, coat: 0.25, tex: { kind: "grain", scale: 10, amount: 0.06 } });
    // The sole in the shade colour: the drawing's near-black accent read as a dark rim along the bottom.
    const sole = k.add({ color: c.shade, rough: 0.8 });
    const cuff = k.add({ color: c.light, rough: 0.6 });
    const outline = poly2([g2(6, 3.4), g2(13.6, 3.4), g2(13.6, 12.6), g2(19.4, 14), g2(21, 16.4), g2(21, 20.6), g2(5.4, 20.6), g2(5.4, 13)]);
    const body = extrude(offset2(outline, -0.02), 0.32, 0.14);
    return { solid: zones(body, (_x, y) => (y < -0.68 ? sole : y > 0.6 ? cuff : leather)), materials: k.mats, view: { yaw: 26, pitch: 10 } };
  },

  "piggy-bank"(c) {
    const k = kit();
    const pink = k.add(gloss(c.base, 0.35, 0.5));
    const dark = k.add({ color: c.accent, rough: 0.6 });
    const body = blend(
      0.12,
      ellipsoid(0.78, 0.6, 0.6),
      move(turn(cylinder(0.24, 0.12, 0.06), "z", 90), [0.78, 0, 0]),
      ...[[-0.38, 0.3], [0.38, 0.3], [-0.38, -0.3], [0.38, -0.3]].map(([x, z]) => move(cylinder(0.12, 0.2, 0.05), [x!, -0.56, z!])),
      ...[0.22, -0.22].map((z) => move(turn(extrude(poly2([[-0.14, 0], [0.14, 0], [0, 0.24]]), 0.04, 0.03), "y", 90), [0.42, 0.52, z])),
    );
    const slot = move(box(0.2, 0.06, 0.04), [-0.05, 0.6, 0]);
    const eyes = union(...[0.2, -0.2].map((z) => move(sphere(0.06), [0.55, 0.2, z * 1.6])));
    return { solid: union(cut(paint(body, pink), slot, dark), paint(eyes, dark)), materials: k.mats, view: { yaw: 36, pitch: 16 } };
  },

  "credit-card"(c) {
    const k = kit();
    const plastic = k.add(gloss(c.base, 0.25, 0.7));
    const chip = k.add(metal(c.accent, 0.3));
    const print = k.add({ color: c.light, rough: 0.5 });
    const card = box(0.95, 0.62, 0.035, 0.03);
    const marks = (x: number, y: number) => (x > -0.62 && x < 0.1 && y > -0.36 && y < -0.28) || (x > 0.38 && x < 0.62 && y > -0.42 && y < -0.2);
    const face = zones(card, (x, y, z) => (z > 0.02 && marks(x, y) ? print : plastic));
    const contact = move(box(0.17, 0.13, 0.02, 0.03), [-0.52, 0.14, 0.035]);
    return { solid: union(face, paint(contact, chip)), materials: k.mats, view: { yaw: 22, pitch: 22, roll: 8 } };
  },

  "gold-bar"(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.24));
    const planes: Array<[number, number, number, number]> = [[0, 1, 0, 0.3], [0, -1, 0, 0.3], [1, 0.35, 0, 0.88], [-1, 0.35, 0, 0.88], [0, 0.35, 1, 0.42], [0, 0.35, -1, 0.42]];
    return { solid: paint(inflate(hull(planes), 0.03), gold), materials: k.mats, view: { yaw: 26, pitch: 26 } };
  },

  target(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.35, 0.4));
    const white = k.add(gloss(c.light, 0.45, 0.3));
    const gold = k.add(gloss(c.accent, 0.3, 0.6));
    const disc = zones(cylinder(1, 0.12, 0.08), (x, _y, z) => {
      const r = Math.hypot(x, z);
      return r < 0.23 ? gold : r < 0.48 ? red : r < 0.74 ? white : red;
    });
    return { solid: turn(disc, "x", 90), materials: k.mats, view: { yaw: 22, pitch: 12 } };
  },

  bandage(c) {
    const k = kit();
    const strip = k.add({ color: c.base, rough: 0.7, tex: { kind: "grain", scale: 16, amount: 0.06 } });
    const pad = k.add({ color: c.light, rough: 0.85, tex: { kind: "grain", scale: 22, amount: 0.12 } });
    const hole = k.add({ color: c.shade, rough: 0.8 });
    const band = zones(box(1.0, 0.3, 0.05, 0.05), (x) => (Math.abs(x) < 0.3 ? pad : strip));
    const holes = union(...[-0.72, -0.56, 0.56, 0.72].flatMap((x) => [-0.1, 0.1].map((y) => move(sphere(0.035), [x, y, 0.065]))));
    return { solid: turn(cut(band, holes, hole), "z", 45), materials: k.mats, view: { yaw: 18, pitch: 16 } };
  },

  "thumbs-up"(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.4, 0.4));
    const sleeve = k.add(gloss(c.accent, 0.5, 0.3));
    const fist = blend(0.14, box(0.36, 0.42, 0.3, 0.2), ...[0.3, 0.1, -0.1, -0.3].map((y) => capsule([0.2, y, 0.05], [0.42, y, 0.05], 0.12)));
    const thumb = capsule([-0.08, 0.3, 0.05], [0.02, 0.95, 0.05], 0.17);
    const cuff = move(box(0.14, 0.5, 0.36, 0.06), [-0.56, -0.02, 0]);
    return { solid: union(paint(blend(0.12, fist, thumb), skin), paint(cuff, sleeve)), materials: k.mats, view: { yaw: 20, pitch: 10 } };
  },

  "broken-heart"(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.32, 0.6));
    const outline = union2(circle2(0.49, -0.39, 0.26), circle2(0.49, 0.39, 0.26), move2(turn2(rect2(0.573, 0.573, 0.14), 45), [0, -0.06]));
    const crack: Vec2[] = [[0.02, 1.2], [0.02, 0.62], [-0.14, 0.24], [0.12, -0.1], [-0.06, -0.5], [0.02, -1.2]];
    const left = poly2([...crack, [-1.4, -1.2] as const, [-1.4, 1.2] as const]);
    const right = poly2([...crack, [1.4, -1.2] as const, [1.4, 1.2] as const].reverse());
    const half = (side: Shape2, dx: number, deg: number) => move(turn(extrude(inter2(outline, offset2(side, -0.035)), 0.3, 0.29), "z", deg), [dx, 0, 0]);
    return { solid: paint(union(half(left, -0.06, 6), half(right, 0.06, -6)), red), materials: k.mats, view: { yaw: 20, pitch: 12 } };
  },

  megaphone(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.3, 0.6));
    const rim = k.add(gloss(c.accent, 0.4, 0.4));
    const grip = k.add({ color: c.shade, rough: 0.6 });
    const cone = lathe(profile([[0, -0.8], [0.22, -0.8], [0.62, 0.62], [0.62, 0.7], [0.54, 0.7], [0.16, -0.62], [0, -0.62]]));
    const lip = move(torus(0.6, 0.07), [0, 0.68, 0]);
    const handle = capsule([0, -0.3, 0.22], [0, -0.42, 0.62], 0.08);
    const model = union(paint(cone, red), paint(lip, rim), paint(move(cylinder(0.2, 0.1, 0.04), [0, -0.82, 0]), grip), paint(handle, grip));
    return { solid: turn(model, "z", -70), materials: k.mats, view: { yaw: 24, pitch: 10 } };
  },

  lightbulb(c) {
    const k = kit();
    const glass = k.add({ color: c.base, rough: 0.1, coat: 1, emit: 0.55 });
    const metalM = k.add({ color: c.accent, metal: 1, rough: 0.3, tex: { kind: "stripes", scale: 24, amount: 0.3, axis: "y" } });
    const bulb = blend(0.2, move(sphere(0.62), [0, 0.32, 0]), move(cylinder(0.3, 0.2), [0, -0.3, 0]));
    const base = lathe(profile([[0, -0.4], [0.32, -0.4], [0.32, -0.78], [0.2, -0.92], [0, -0.92]]));
    return { solid: union(paint(bulb, glass), paint(base, metalM)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  magnet(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.3, 0.6));
    const tipM = k.add(metal(c.accent, 0.25));
    const outline = union2(cut2(circle2(0.86, 0, 0.12), circle2(0.4, 0, 0.12)), rect2(0.23, 0.5, 0, -0.63, -0.38), rect2(0.23, 0.5, 0, 0.63, -0.38));
    const body = inter2(outline, union2(rect2(1, 0.6, 0, 0, 0.6), cut2(rect2(1, 1, 0, 0, -0.4), rect2(0.4, 1, 0, 0, -0.4))));
    return { solid: zones(extrude(body, 0.26, 0.1), (_x, y) => (y < -0.5 ? tipM : red)), materials: k.mats, view: { yaw: 20, pitch: 12 } };
  },

  map(c) {
    const k = kit();
    const paper = k.add({ color: c.base, rough: 0.8, tex: { kind: "grain", scale: 12, amount: 0.06 } });
    const fold = k.add({ color: c.shade, rough: 0.8 });
    const land = k.add({ color: c.light, rough: 0.8 });
    const mark = k.add({ color: c.accent, rough: 0.5 });
    const panel = (x: number, deg: number) => move(turn(box(0.31, 0.82, 0.02, 0.01), "y", deg), [x, 0, 0]);
    const sheet = union(panel(-0.6, 18), panel(0, -18), panel(0.6, 18));
    const paintAt = (x: number, y: number) => {
      if (Math.abs(Math.abs(x - 0.5) - Math.abs(y + 0.35)) < 0.05 && Math.abs(x - 0.5) < 0.16) return mark;
      if ((x + 0.65) ** 2 / 0.06 + (y - 0.3) ** 2 / 0.12 < 1) return land;
      return Math.abs(x) < 0.3 ? fold : paper;
    };
    return { solid: zones(sheet, (x, y) => paintAt(x, y)), materials: k.mats, view: { yaw: 14, pitch: 16 } };
  },

  castle(c) {
    const k = kit();
    const stone = k.add({ color: c.base, rough: 0.7, tex: { kind: "grain", scale: 10, amount: 0.1 } });
    const door = k.add({ color: c.accent, rough: 0.7, tex: { kind: "wood", scale: 6, amount: 0.25 } });
    const flagM = k.add(gloss("#E9475A", 0.5, 0.3));
    const merlons = (w: number, y: number, z: number) => union(...[-1, 0, 1].map((i) => move(box(0.08, 0.08, 0.08, 0.01), [i * w, y, z])));
    const tower = (x: number) => union(move(box(0.24, 0.68, 0.24, 0.02), [x, -0.22, 0]), move(box(0.28, 0.06, 0.28, 0.02), [x, 0.5, 0]), merlons(0.18, 0.62, 0.2));
    const wall = union(move(box(0.5, 0.46, 0.2, 0.02), [0, -0.44, 0]), merlons(0.3, 0.1, 0.12));
    const body = union(tower(-0.7), tower(0.7), wall);
    const gate = move(extrude(union2(rect2(0.16, 0.16, 0, 0, -0.74), circle2(0.16, 0, -0.58)), 0.05), [0, 0, 0.18]);
    const pole = move(cylinder(0.02, 0.2), [-0.7, 0.85, 0]);
    const flag = move(extrude(poly2([[0, 0], [0.28, 0.08], [0, 0.16]]), 0.015), [-0.7, 0.86, 0]);
    return { solid: union(cut(paint(body, stone), gate, door), paint(union(pole, flag), flagM)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  balloon(c) {
    const k = kit();
    const rubber = k.add(gloss(c.base, 0.18, 0.9));
    const cord = k.add({ color: c.accent, rough: 0.7 });
    const body = lathe(profile(smooth([[0, 1.0], [0.42, 0.88], [0.66, 0.5], [0.62, 0.0], [0.38, -0.42], [0.1, -0.62], [0, -0.64]], 6)));
    const knot = lathe(profile([[0, -0.58], [0.1, -0.74], [0, -0.74]]));
    const string = union(capsule([0, -0.74, 0], [0.08, -0.92, 0], 0.018), capsule([0.08, -0.92, 0], [-0.02, -1.1, 0], 0.018));
    return { solid: union(paint(union(body, knot), rubber), paint(string, cord)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  lantern(c) {
    const k = kit();
    const glow = k.add({ color: c.base, rough: 0.1, coat: 1, emit: 0.7 });
    const frame = k.add(metal(c.accent, 0.4));
    const flame = k.add({ color: c.light, rough: 0.4, emit: 1.2 });
    const glass = cylinder(0.36, 0.42, 0.06);
    const posts = around(move(cylinder(0.05, 0.42), [0.37, 0, 0]), 4);
    const caps = union(move(cylinder(0.46, 0.07, 0.04), [0, 0.48, 0]), move(cylinder(0.46, 0.07, 0.04), [0, -0.48, 0]), lathe(profile([[0, 0.8], [0.36, 0.52], [0, 0.52]])));
    const ring = move(turn(torus(0.14, 0.04), "x", 90), [0, 0.94, 0]);
    const fire = move(ellipsoid(0.1, 0.18, 0.1), [0, -0.04, 0.3]);
    return { solid: union(paint(glass, glow), paint(union(turn(posts, "y", 45), caps, ring), frame), paint(fire, flame)), materials: k.mats, view: { yaw: 22, pitch: 12 } };
  },

  ball(c) {
    const k = kit();
    const white = k.add(gloss(c.base, 0.35, 0.5));
    const black = k.add(gloss(c.accent, 0.4, 0.4));
    // Patches where an icosahedron's corners point: the twelve pentagons of a football.
    const t = (1 + Math.sqrt(5)) / 2;
    const raw: Array<[number, number, number]> = [];
    for (const a of [-1, 1]) for (const b of [-t, t]) raw.push([0, a, b], [a, b, 0], [b, 0, a]);
    // Turned so a patch faces the viewer.
    const dirs = raw.map(([x, y, z]) => {
      const l = Math.hypot(x, y, z);
      const a = Math.atan2(1, t);
      return [x / l, (y * Math.cos(a) - z * Math.sin(a)) / l, (y * Math.sin(a) + z * Math.cos(a)) / l] as const;
    });
    const ballS = zones(sphere(0.9), (x, y, z) => {
      const l = Math.hypot(x, y, z) || 1;
      return dirs.some(([a, b, cz]) => (a * x + b * y + cz * z) / l > 0.94) ? black : white;
    });
    return { solid: ballS, materials: k.mats, view: { yaw: 14, pitch: 10 } };
  },

  fish(c) {
    const k = kit();
    const scales = k.add(gloss(c.base, 0.3, 0.6));
    const fin = k.add(gloss(c.shade, 0.4, 0.4));
    const eyeM = k.add({ color: c.accent, rough: 0.3, coat: 0.8 });
    const white = k.add({ color: "#F4F7FB", rough: 0.4 });
    const body = ellipsoid(0.78, 0.5, 0.3);
    const tail = move(extrude(offset2(poly2([[0, 0], [0.5, 0.42], [0.42, 0], [0.5, -0.42]]), 0.03), 0.05, 0.04), [0.62, 0, 0]);
    const top = move(extrude(offset2(poly2([[-0.3, 0.3], [0.05, 0.66], [0.3, 0.32]]), 0.03), 0.04, 0.03), [0, 0, 0]);
    const eye = move(sphere(0.1), [-0.45, 0.12, 0.2]);
    const pupil = move(sphere(0.055), [-0.48, 0.12, 0.27]);
    return { solid: union(paint(body, scales), paint(union(tail, top), fin), paint(eye, white), paint(pupil, eyeM)), materials: k.mats, view: { yaw: 16, pitch: 10 } };
  },
  // ---- stage 2 (ADR-034) ----

  compass(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.28));
    const face = k.add({ color: c.light, rough: 0.5 });
    const north = k.add(gloss(c.accent, 0.3, 0.6));
    const south = k.add(gloss(c.shade, 0.3, 0.6));
    const body = cut(cylinder(0.92, 0.14, 0.07), move(cylinder(0.76, 0.1), [0, 0.16, 0]), face);
    const ring = move(turn(torus(0.14, 0.05), "x", 90), [0, 0, -1.02]);
    const half = (dir: 1 | -1) => move(turn(extrude(poly2([[-0.15, 0], [0.15, 0], [0, 0.62 * dir]]), 0.035, 0.02), "x", -90), [0, 0.1, 0]);
    const model = union(paint(body, gold), paint(ring, gold), paint(half(1), north), paint(half(-1), south), paint(move(cylinder(0.08, 0.06), [0, 0.12, 0]), gold));
    return { solid: turn(model, "x", 90), materials: k.mats, view: { yaw: 22, pitch: 14 } };
  },

  binoculars(c) {
    const k = kit();
    const body = k.add(gloss(c.base, 0.4, 0.4));
    const rubber = k.add({ color: c.shade, rough: 0.7 });
    const lens = k.add({ color: c.light, rough: 0.05, coat: 1, emit: 0.1 });
    const bridge = k.add(metal(c.accent, 0.3));
    const tube = (x: number) => union(paint(move(turn(cylinder(0.34, 0.5, 0.08), "x", 90), [x, 0, 0]), body), paint(move(turn(cylinder(0.38, 0.12, 0.05), "x", 90), [x, 0, -0.42]), rubber), paint(move(turn(cylinder(0.26, 0.04, 0.02), "x", 90), [x, 0, 0.5]), lens));
    const hinge = paint(move(box(0.22, 0.16, 0.3, 0.05), [0, 0.12, -0.05]), bridge);
    return { solid: union(tube(-0.42), tube(0.42), hinge), materials: k.mats, view: { yaw: 22, pitch: 24 } };
  },

  safe(c) {
    const k = kit();
    const steel = k.add({ color: c.base, metal: 0.8, rough: 0.35 });
    const door = k.add({ color: c.shade, metal: 0.8, rough: 0.4 });
    const dial = k.add(metal(c.light, 0.25));
    const handle = k.add(metal(c.accent, 0.3));
    const body = cut(box(0.86, 0.78, 0.7, 0.08), move(box(0.66, 0.58, 0.05), [0, 0.04, 0.72]), door);
    const knob = move(turn(cylinder(0.2, 0.06, 0.03), "x", 90), [-0.12, 0.06, 0.72]);
    const lever = move(box(0.04, 0.22, 0.05, 0.02), [0.42, 0.06, 0.74]);
    const feet = mirrorX(move(box(0.1, 0.06, 0.1, 0.02), [0.6, -0.84, 0.4]));
    return { solid: union(paint(body, steel), paint(knob, dial), paint(lever, handle), paint(feet, door)), materials: k.mats, view: { yaw: 26, pitch: 18 } };
  },

  feather(c) {
    const k = kit();
    const vane = k.add({ color: c.base, rough: 0.7, tex: { kind: "stripes", scale: 30, amount: 0.12 } });
    const quill = k.add({ color: c.accent, rough: 0.4, coat: 0.3 });
    const outline: Vec2[] = [];
    for (let i = 0; i <= 16; i++) outline.push([0.32 * Math.sin((Math.PI * i) / 16), -0.75 + (1.75 * i) / 16]);
    for (let i = 15; i > 0; i--) outline.push([-0.32 * Math.sin((Math.PI * i) / 16), -0.75 + (1.75 * i) / 16]);
    const blade = extrude(cut2(poly2(outline), seg2([0.32, -0.1], [0.05, 0.05], 0.04)), 0.035, 0.03);
    const shaft = capsule([0, -1.05, 0.02], [0, 0.95, 0.02], 0.035);
    return { solid: union(paint(blade, vane), paint(shaft, quill)), materials: k.mats, view: { yaw: 16, pitch: 10, roll: 45 } };
  },

  ice(c) {
    const k = kit();
    const iceM = k.add({ color: c.base, rough: 0.08, coat: 1, emit: 0.06 });
    const frost = k.add({ color: c.light, rough: 0.3, coat: 0.5 });
    const cube = zones(box(0.72, 0.72, 0.72, 0.16), (x, y, z) => (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 0.69 && (Math.abs(x) > 0.62 ? 1 : 0) + (Math.abs(y) > 0.62 ? 1 : 0) + (Math.abs(z) > 0.62 ? 1 : 0) >= 2 ? frost : iceM));
    return { solid: cube, materials: k.mats, view: { yaw: 32, pitch: 26 } };
  },

  "party-popper"(c) {
    const k = kit();
    const cone = k.add(gloss(c.base, 0.4, 0.4));
    const stripe = k.add(gloss(c.accent, 0.4, 0.4));
    const blue = k.add(gloss(c.light, 0.3, 0.6));
    const body = zones(lathe(profile([[0, -0.9], [0.06, -0.9], [0.42, 0.5], [0.42, 0.56], [0, 0.56]])), (_x, y) => (Math.abs(y + 0.35) < 0.07 || Math.abs(y - 0.12) < 0.07 ? stripe : cone));
    const bits = union(
      paint(move(sphere(0.09), [0.1, 0.92, 0]), blue),
      paint(move(turn(box(0.05, 0.12, 0.03), "z", 30), [-0.3, 0.84, 0.05]), stripe),
      paint(move(sphere(0.07), [0.44, 0.78, -0.05]), stripe),
      paint(move(turn(box(0.11, 0.05, 0.03), "z", -20), [-0.05, 1.12, 0]), blue),
      paint(move(sphere(0.06), [0.34, 1.12, 0.05]), cone),
    );
    return { solid: turn(union(body, bits), "z", -40), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  joystick(c) {
    const k = kit();
    const boxM = k.add(gloss(c.base, 0.4, 0.4));
    const stickM = k.add(metal(c.light, 0.3));
    const ball = k.add(gloss(c.accent, 0.2, 0.9));
    const base = box(0.9, 0.22, 0.6, 0.1);
    const stick = capsule([0, 0.1, 0], [0, 0.85, 0], 0.06);
    const top = move(sphere(0.28), [0, 0.98, 0]);
    const button = move(cylinder(0.11, 0.05, 0.02), [0.55, 0.24, 0.22]);
    return { solid: union(paint(base, boxM), paint(stick, stickM), paint(union(top, button), ball)), materials: k.mats, view: { yaw: 24, pitch: 22 } };
  },

  log(c) {
    const k = kit();
    const bark = k.add({ color: c.base, rough: 0.85, tex: { kind: "stripes", scale: 18, amount: 0.3, axis: "y" } });
    const wood = k.add({ color: c.light, rough: 0.6, tex: { kind: "wood", scale: 9, amount: 0.35 } });
    const log = turn(cylinder(0.42, 0.9, 0.06), "z", 90);
    return { solid: zones(log, (x) => (Math.abs(x) > 0.86 ? wood : bark)), materials: k.mats, view: { yaw: 40, pitch: 16 } };
  },

  sparkles(c) {
    const k = kit();
    const gold = k.add({ color: c.base, rough: 0.25, coat: 0.7, emit: 0.25 });
    const star = (x: number, y: number, r: number) => move(sweep(offset2(poly2(starPts(0, 0, r, r * 0.28, 4)), 0.02), bevel(0.02, 0.8, r * 0.2)), [x, y, 0]);
    return { solid: paint(union(star(-0.22, -0.15, 0.82), star(0.62, 0.62, 0.36), star(0.62, -0.62, 0.26)), gold), materials: k.mats, view: { yaw: 16, pitch: 12 } };
  },

  bone(c) {
    const k = kit();
    const boneM = k.add({ color: c.base, rough: 0.55, coat: 0.2 });
    const end = (x: number) => union(move(sphere(0.26), [x, 0.18, 0]), move(sphere(0.26), [x, -0.18, 0]));
    const shape = blend(0.12, capsule([-0.7, 0, 0], [0.7, 0, 0], 0.15), end(-0.78), end(0.78));
    return { solid: turn(paint(shape, boneM), "z", 40), materials: k.mats, view: { yaw: 16, pitch: 16 } };
  },

  explosion(c) {
    const k = kit();
    const fire = k.add({ color: c.base, rough: 0.5, emit: 0.6 });
    const core = k.add({ color: c.light, rough: 0.5, emit: 1 });
    const outer = sweep(offset2(poly2(starPts(0, 0, 1, 0.55, 9)), 0.03), bevel(0.04, 0.6, 0.18));
    const inner = move(sweep(offset2(poly2(starPts(0, 0, 0.6, 0.34, 7)), 0.03), bevel(0.04, 0.6, 0.16)), [0, 0, 0.1]);
    return { solid: union(paint(outer, fire), paint(inner, core)), materials: k.mats, view: { yaw: 14, pitch: 10 } };
  },

  palette(c) {
    const k = kit();
    const wood = k.add({ color: c.base, rough: 0.55, coat: 0.3, tex: { kind: "wood", scale: 4, amount: 0.2 } });
    const dots = [k.add(gloss(c.accent, 0.2, 0.8)), k.add(gloss(c.light, 0.2, 0.8)), k.add(gloss(c.shade, 0.2, 0.8)), k.add(gloss(c.accent, 0.2, 0.8))];
    const board = extrude(cut2(union2(circle2(0.86, -0.08, 0), circle2(0.42, 0.46, -0.34)), circle2(0.18, 0.46, -0.34)), 0.06, 0.05);
    const blob = (i: number, x: number, y: number) => paint(move(ellipsoid(0.16, 0.16, 0.09), [x, y, 0.07]), dots[i]!);
    return { solid: union(paint(board, wood), blob(0, -0.48, 0.24), blob(1, -0.06, 0.52), blob(2, 0.4, 0.32), blob(3, -0.44, -0.3)), materials: k.mats, view: { yaw: 18, pitch: 22 } };
  },

  "hard-hat"(c) {
    const k = kit();
    const plastic = k.add(gloss(c.base, 0.3, 0.6));
    const ridge = k.add(gloss(c.accent, 0.3, 0.6));
    const dome = inter(sphere(0.72), move(box(1, 0.8, 1), [0, 0.78, 0]));
    const brim = inter(move(cylinder(0.92, 0.04, 0.03), [0, 0.02, 0.08]), move(box(1, 1, 1), [0, 0, 0]));
    const rib = inter(inflate(dome, 0.035), box(0.09, 2, 2));
    return { solid: union(paint(union(dome, brim), plastic), paint(rib, ridge)), materials: k.mats, view: { yaw: 22, pitch: 18 } };
  },

  flower(c) {
    const k = kit();
    const petal = k.add(gloss(c.base, 0.45, 0.35));
    const middle = k.add({ color: c.accent, rough: 0.6, tex: { kind: "grain", scale: 20, amount: 0.2 } });
    const one = move(ellipsoid(0.34, 0.4, 0.14), [0, 0.5, 0]);
    const petals = union(...[0, 72, 144, 216, 288].map((a) => turn(one, "z", a)));
    return { solid: union(paint(petals, petal), paint(move(ellipsoid(0.3, 0.3, 0.18), [0, 0, 0.08]), middle)), materials: k.mats, view: { yaw: 14, pitch: 14 } };
  },

  leaf(c) {
    const k = kit();
    const green = k.add(gloss(c.base, 0.4, 0.4));
    const vein = k.add({ color: c.accent, rough: 0.6 });
    const outline: Vec2[] = [];
    for (let i = 0; i <= 16; i++) outline.push([0.46 * Math.sin((Math.PI * i) / 16), -0.8 + (1.75 * i) / 16]);
    for (let i = 15; i > 0; i--) outline.push([-0.46 * Math.sin((Math.PI * i) / 16), -0.8 + (1.75 * i) / 16]);
    const blade = sweep(poly2(outline), bevel(0.012, 0.25, 0.07));
    const rib = union(capsule([0, -1.05, 0.05], [0, 0.75, 0.05], 0.028), ...[-0.4, -0.1, 0.2].flatMap((y) => [capsule([0, y, 0.05], [0.26, y + 0.24, 0.04], 0.018), capsule([0, y, 0.05], [-0.26, y + 0.24, 0.04], 0.018)]));
    return { solid: union(paint(blade, green), paint(rib, vein)), materials: k.mats, view: { yaw: 18, pitch: 12, roll: 45 } };
  },

  cactus(c) {
    const k = kit();
    const green = k.add({ color: c.base, rough: 0.5, coat: 0.3, tex: { kind: "stripes", scale: 10, amount: 0.15, axis: "x" } });
    const clay = k.add({ color: c.accent, rough: 0.75 });
    const body = blend(0.1, capsule([0, -0.45, 0], [0, 0.82, 0], 0.27), capsule([-0.27, 0.05, 0], [-0.55, 0.05, 0], 0.15), capsule([-0.55, 0.05, 0], [-0.55, 0.42, 0], 0.15), capsule([0.27, 0.22, 0], [0.55, 0.22, 0], 0.15), capsule([0.55, 0.22, 0], [0.55, 0.62, 0], 0.15));
    const pot = lathe(profile([[0, -1.0], [0.36, -1.0], [0.46, -0.48], [0.5, -0.48], [0.5, -0.36], [0, -0.36]]));
    return { solid: union(paint(body, green), paint(pot, clay)), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  "paint-brush"(c) {
    const k = kit();
    const wood = k.add(gloss(c.base, 0.4, 0.4));
    const steel = k.add(metal(c.light, 0.3));
    const paintM = k.add(gloss(c.accent, 0.25, 0.7));
    const handle = capsule([0, 0.05, 0], [0, 1.05, 0], 0.09);
    const ferrule = move(cylinder(0.12, 0.16, 0.02), [0, -0.1, 0]);
    const tip = lathe(profile(smooth([[0, -0.95], [0.08, -0.82], [0.15, -0.5], [0.13, -0.25], [0, -0.25]], 4)));
    return { solid: union(paint(handle, wood), paint(ferrule, steel), paint(tip, paintM)), materials: k.mats, view: { yaw: 18, pitch: 10, roll: 135 } };
  },

  pants(c) {
    const k = kit();
    const denim = k.add({ color: c.base, rough: 0.8, tex: { kind: "grain", scale: 16, amount: 0.1 } });
    const band = k.add({ color: c.shade, rough: 0.7 });
    const button = k.add(metal(c.accent, 0.3));
    const outline = poly2([g2(5, 3.6), g2(19, 3.6), g2(20.4, 20.8), g2(14, 20.8), g2(12, 10.4), g2(10, 20.8), g2(3.6, 20.8)]);
    const body = sweep(offset2(outline, 0.02), bevel(0.06, 0.5, 0.16));
    const snap = move(turn(cylinder(0.06, 0.03, 0.01), "x", 90), [0, 0.71, 0.16]);
    return { solid: union(zones(body, (_x, y) => (y > 0.6 ? band : denim)), paint(snap, button)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  anchor(c) {
    const k = kit();
    const iron = k.add({ color: c.base, metal: 0.9, rough: 0.35 });
    const brass = k.add(metal(c.accent, 0.3));
    const ring = move(turn(torus(0.17, 0.06), "x", 90), [0, 0.88, 0]);
    const shank = capsule([0, 0.7, 0], [0, -0.78, 0], 0.08);
    const arc = inter(move(turn(torus(0.72, 0.08), "x", 90), [0, -0.05, 0]), move(box(1, 0.8, 0.2), [0, -0.85, 0]));
    const fluke = (s: number) => move(turn(extrude(poly2([[0, 0.2], [0.16, -0.08], [-0.16, -0.08]]), 0.06, 0.03), "z", s * 40), [s * 0.74, -0.02, 0]);
    const stock = capsule([-0.42, 0.5, 0], [0.42, 0.5, 0], 0.07);
    return { solid: union(paint(union(ring, shank, arc, fluke(1), fluke(-1)), iron), paint(stock, brass)), materials: k.mats, view: { yaw: 20, pitch: 10 } };
  },

  teddy(c) {
    const k = kit();
    const fur = k.add({ color: c.base, rough: 0.85, tex: { kind: "grain", scale: 14, amount: 0.15 } });
    const muzzleM = k.add({ color: c.light, rough: 0.8 });
    const dark = k.add(gloss(c.accent, 0.25, 0.8));
    const head = blend(0.1, ellipsoid(0.74, 0.68, 0.6), mirrorX(move(sphere(0.26), [0.58, 0.56, -0.05])));
    const inner = mirrorX(move(ellipsoid(0.13, 0.13, 0.06), [0.6, 0.6, 0.2]));
    const muzzle = move(ellipsoid(0.3, 0.24, 0.2), [0, -0.22, 0.48]);
    const face = union(move(ellipsoid(0.1, 0.07, 0.06), [0, -0.1, 0.66]), mirrorX(move(sphere(0.07), [0.27, 0.12, 0.54])));
    return { solid: union(paint(head, fur), paint(union(inner, muzzle), muzzleM), paint(face, dark)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  wallet(c) {
    const k = kit();
    const leather = k.add({ color: c.base, rough: 0.55, coat: 0.25, tex: { kind: "grain", scale: 10, amount: 0.08 } });
    const strap = k.add({ color: c.shade, rough: 0.55 });
    const stud = k.add(metal(c.accent, 0.28));
    const bill = k.add({ color: "#5FAF5A", rough: 0.75 });
    const body = box(0.9, 0.66, 0.16, 0.08);
    const flap = move(box(0.36, 0.24, 0.04, 0.06), [0.62, 0, 0.16]);
    const note = move(box(0.62, 0.2, 0.02, 0.01), [-0.12, 0.66, -0.04]);
    return { solid: union(paint(body, leather), paint(flap, strap), paint(move(turn(cylinder(0.07, 0.03, 0.01), "x", 90), [0.7, 0, 0.21]), stud), paint(note, bill)), materials: k.mats, view: { yaw: 22, pitch: 16 } };
  },

  battery(c) {
    const k = kit();
    const casing = k.add(gloss(c.base, 0.35, 0.4));
    const cap = k.add(metal(c.shade, 0.3));
    const charge = k.add({ color: c.accent, rough: 0.3, coat: 0.6, emit: 0.3 });
    const body = turn(cylinder(0.42, 0.78, 0.08), "z", 90);
    const tip = move(turn(cylinder(0.16, 0.08, 0.03), "z", 90), [0.84, 0, 0]);
    return { solid: union(zones(body, (x, _y, z) => (z > 0.3 && x > -0.7 && x < 0.15 ? charge : casing)), paint(tip, cap)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  watch(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.26));
    const face = k.add({ color: c.light, rough: 0.4, coat: 0.6 });
    const strapM = k.add({ color: c.accent, rough: 0.7, tex: { kind: "grain", scale: 12, amount: 0.1 } });
    const ink = k.add({ color: c.shade, rough: 0.4 });
    const caseS = cut(cylinder(0.62, 0.12, 0.05), move(cylinder(0.5, 0.08), [0, 0.14, 0]), face);
    const strap = union(move(box(0.32, 0.05, 0.45, 0.04), [0, -0.04, 0.95]), move(box(0.32, 0.05, 0.45, 0.04), [0, -0.04, -0.95]));
    const hands = union(move(box(0.03, 0.012, 0.2), [0, 0.08, -0.18]), move(box(0.16, 0.012, 0.03), [0.15, 0.09, 0]));
    const crown = move(turn(cylinder(0.07, 0.06, 0.02), "z", 90), [0.68, 0, 0]);
    return { solid: turn(union(paint(caseS, gold), paint(strap, strapM), paint(hands, ink), paint(crown, gold)), "x", 90), materials: k.mats, view: { yaw: 22, pitch: 12 } };
  },

  tornado(c) {
    const k = kit();
    const air = k.add({ color: c.base, rough: 0.5, coat: 0.2, tex: { kind: "stripes", scale: 14, amount: 0.2, axis: "y" } });
    const rings = union(...[0, 1, 2, 3, 4].map((i) => move(torus(0.86 - i * 0.17, 0.13 - i * 0.012), [0.06 * Math.sin(i * 1.4), 0.78 - i * 0.38, 0])));
    return { solid: paint(blend(0.12, rings), air), materials: k.mats, view: { yaw: 14, pitch: 18 } };
  },

  ghost(c) {
    const k = kit();
    const sheet = k.add({ color: c.base, rough: 0.5, coat: 0.3 });
    const eyes = k.add(gloss(c.accent, 0.2, 0.8));
    const body = cut(blend(0.2, move(sphere(0.66), [0, 0.28, 0]), move(cylinder(0.66, 0.4), [0, -0.3, 0])), union(...[-0.44, 0, 0.44].map((x) => move(sphere(0.2), [x, -0.72, 0.1]))));
    const face = mirrorX(move(ellipsoid(0.09, 0.13, 0.06), [0.24, 0.3, 0.62]));
    return { solid: union(paint(body, sheet), paint(face, eyes)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  dna(c) {
    const k = kit();
    const blue = k.add(gloss(c.base, 0.3, 0.6));
    const red = k.add(gloss(c.accent, 0.3, 0.6));
    const rungM = k.add(gloss(c.light, 0.35, 0.4));
    const strand = (phase: number) => {
      const parts = [];
      for (let i = 0; i < 16; i++) {
        const at = (t: number): [number, number, number] => [0.5 * Math.sin(t * 2 * Math.PI + phase), -1 + 2 * t, 0.5 * Math.cos(t * 2 * Math.PI + phase)];
        parts.push(capsule(at(i / 16), at((i + 1) / 16), 0.09));
      }
      return union(...parts);
    };
    const rungs = union(...[0.12, 0.3, 0.45, 0.62, 0.8].map((t) => {
      const a = t * 2 * Math.PI;
      return capsule([0.5 * Math.sin(a), -1 + 2 * t, 0.5 * Math.cos(a)], [-0.5 * Math.sin(a), -1 + 2 * t, -0.5 * Math.cos(a)], 0.04);
    }));
    return { solid: union(paint(strand(0), blue), paint(strand(Math.PI), red), paint(rungs, rungM)), materials: k.mats, view: { yaw: 16, pitch: 10, roll: -20 } };
  },

  "crystal-ball"(c) {
    const k = kit();
    const glass = k.add({ color: c.base, rough: 0.05, coat: 1, emit: 0.25 });
    const wood = k.add({ color: c.accent, rough: 0.55, coat: 0.3, tex: { kind: "wood", scale: 4, amount: 0.2 } });
    const stand = lathe(profile([[0, -0.95], [0.6, -0.95], [0.62, -0.82], [0.4, -0.66], [0.34, -0.5], [0, -0.5]]));
    return { solid: union(paint(move(sphere(0.72), [0, 0.15, 0]), glass), paint(stand, wood)), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  signpost(c) {
    const k = kit();
    const plank = k.add({ color: c.base, rough: 0.7, tex: { kind: "wood", scale: 5, amount: 0.3 } });
    const lower = k.add({ color: c.light, rough: 0.7, tex: { kind: "wood", scale: 5, amount: 0.3 } });
    const postM = k.add({ color: c.accent, rough: 0.8, tex: { kind: "wood", scale: 6, amount: 0.3 } });
    const post = move(box(0.09, 0.95, 0.09, 0.02), [0, -0.1, -0.1]);
    const right = extrude(poly2([[-0.75, 0.38], [0.55, 0.38], [0.85, 0.6], [0.55, 0.82], [-0.75, 0.82]]), 0.06, 0.03);
    const left = extrude(poly2([[0.75, -0.33], [-0.48, -0.33], [-0.78, -0.11], [-0.48, 0.11], [0.75, 0.11]]), 0.06, 0.03);
    return { solid: union(paint(post, postM), paint(right, plank), paint(left, lower)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  dumbbell(c) {
    const k = kit();
    const plate = k.add(gloss(c.base, 0.3, 0.6));
    const outer = k.add(gloss(c.shade, 0.3, 0.6));
    const steel = k.add(metal(c.accent, 0.28));
    const barS = turn(cylinder(0.07, 0.95, 0.02), "z", 90);
    const plates = mirrorX(move(turn(cylinder(0.42, 0.1, 0.04), "z", 90), [0.58, 0, 0]));
    const small = mirrorX(move(turn(cylinder(0.3, 0.07, 0.03), "z", 90), [0.78, 0, 0]));
    return { solid: union(paint(barS, steel), paint(plates, plate), paint(small, outer)), materials: k.mats, view: { yaw: 28, pitch: 18, roll: 20 } };
  },

  portal(c) {
    const k = kit();
    const rim = k.add(gloss(c.base, 0.3, 0.6));
    const swirl = k.add({ color: c.accent, rough: 0.3, emit: 0.7 });
    const deep = k.add({ color: c.shade, rough: 0.4, emit: 0.3 });
    const ring = turn(inter(torus(0.66, 0.16), box(1, 1, 1)), "x", 90);
    const frame = custom((x, y, z) => ring.d(x, y * 0.78, z), [-0.82, -1.06, -0.16], [0.82, 1.06, 0.16]);
    const vortex = zones(extrude(poly2(Array.from({ length: 24 }, (_x, i) => [0.68 * Math.cos((i / 24) * 2 * Math.PI), 0.88 * Math.sin((i / 24) * 2 * Math.PI)] as const)), 0.05), (x, y) => {
      const a = Math.atan2(y / 0.88, x / 0.66);
      const r = Math.hypot(x / 0.66, y / 0.88);
      return Math.sin(3 * a + 9 * r) > 0.2 ? swirl : deep;
    });
    return { solid: union(paint(frame, rim), vortex), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  gauge(c) {
    const k = kit();
    const face = k.add({ color: c.base, rough: 0.5, coat: 0.3 });
    const green = k.add(gloss(c.shade, 0.35, 0.4));
    const yellow = k.add(gloss(c.light, 0.35, 0.4));
    const red = k.add(gloss(c.accent, 0.3, 0.6));
    const dial = zones(extrude(union2(inter2(circle2(0.95, 0, -0.3), rect2(1, 0.5, 0, 0, 0.2)), rect2(0.95, 0.14, 0.06, 0, -0.34)), 0.1, 0.06), (x, y, z) => {
      const r = Math.hypot(x, y + 0.3);
      if (z < 0.06 || r < 0.66 || y < -0.28) return face;
      const a = Math.atan2(y + 0.3, x);
      return a > (2 * Math.PI) / 3 ? green : a > Math.PI / 3 ? yellow : red;
    });
    const needle = paint(capsule([0, -0.3, 0.14], [0.4, 0.3, 0.14], 0.045), red);
    const hub = paint(move(turn(cylinder(0.11, 0.05, 0.02), "x", 90), [0, -0.3, 0.14]), red);
    return { solid: union(dial, needle, hub), materials: k.mats, view: { yaw: 16, pitch: 14 } };
  },

  bucket(c) {
    const k = kit();
    const tin = k.add({ color: c.base, metal: 0.8, rough: 0.35 });
    const water = k.add({ color: c.accent, rough: 0.05, coat: 1, emit: 0.05 });
    const handleM = k.add(metal(c.light, 0.3));
    const pail = lathe(profile([[0, -0.72], [0.48, -0.72], [0.64, 0.5], [0.7, 0.5], [0.7, 0.6], [0.58, 0.6], [0.44, -0.6], [0, -0.6]]));
    const fill = move(cylinder(0.58, 0.02), [0, 0.42, 0]);
    const handle = inter(move(turn(torus(0.68, 0.035), "x", 90), [0, 0.55, 0]), move(box(1, 0.8, 0.2), [0, 1.3, 0]));
    return { solid: union(paint(pail, tin), paint(fill, water), paint(handle, handleM)), materials: k.mats, view: { yaw: 18, pitch: 22 } };
  },

  trident(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.26));
    const gem = k.add({ color: c.accent, rough: 0.06, coat: 1, emit: 0.1 });
    const shaft = capsule([0, -1.1, 0], [0, 0.1, 0], 0.06);
    const fork = extrude(cut2(union2(inter2(circle2(0.52, 0, 0.32), rect2(0.6, 0.3, 0, 0, 0.02)), rect2(0.065, 0.34, 0.03, -0.46, 0.62), rect2(0.065, 0.34, 0.03, 0.46, 0.62), rect2(0.075, 0.48, 0.03, 0, 0.6)), circle2(0.34, 0, 0.32)), 0.06, 0.03);
    const tips = union(...[-0.46, 0, 0.46].map((x) => move(extrude(poly2([[-0.11, 0], [0.11, 0], [0, 0.24]]), 0.05, 0.02), [x, x === 0 ? 1.06 : 0.94, 0])));
    const jewel = move(sphere(0.1), [0, 0.06, 0.06]);
    return { solid: union(paint(union(shaft, fork, tips), gold), paint(jewel, gem)), materials: k.mats, view: { yaw: 18, pitch: 8 } };
  },

  basketball(c) {
    const k = kit();
    const rubber = k.add({ color: c.base, rough: 0.6, tex: { kind: "grain", scale: 22, amount: 0.12 } });
    const seam = k.add({ color: c.accent, rough: 0.6 });
    const ball = zones(sphere(0.9), (x, y, z) => {
      const l = Math.hypot(x, y, z) || 1;
      const [u, v, w] = [x / l, y / l, z / l];
      const line = Math.abs(u) < 0.035 || Math.abs(v) < 0.035 || Math.abs(Math.hypot(u - 0.95, v) - 0.6) < 0.035 || Math.abs(Math.hypot(u + 0.95, v) - 0.6) < 0.035;
      return line && w > -0.2 ? seam : rubber;
    });
    return { solid: turn(ball, "y", -12), materials: k.mats, view: { yaw: 14, pitch: 10 } };
  },
  // ---- stage 3 (ADR-034) ----

  token(c) {
    const k = kit();
    const rim = k.add(gloss(c.base, 0.3, 0.6));
    const inner = k.add(gloss(c.accent, 0.25, 0.7));
    const swirl = k.add(gloss(c.light, 0.3, 0.6));
    const oct = poly2(Array.from({ length: 8 }, (_x, i) => [0.95 * Math.cos(((22.5 + 45 * i) * Math.PI) / 180), 0.95 * Math.sin(((22.5 + 45 * i) * Math.PI) / 180)] as const));
    const body = sweep(offset2(oct, 0.03), bevel(0.06, 0.6, 0.18));
    const face = move(turn(cylinder(0.64, 0.03, 0.02), "x", 90), [0, 0, 0.17]);
    const arm = move(extrude(cut2(cut2(circle2(0.5), circle2(0.33, 0.1, 0)), poly2([[0, 0], [0.7, 0.1], [0.7, -0.7]])), 0.03, 0.015), [0, 0, 0.2]);
    const dot = move(turn(cylinder(0.14, 0.04, 0.02), "x", 90), [0, 0, 0.2]);
    return { solid: union(paint(body, rim), paint(face, inner), paint(arm, swirl), paint(dot, swirl)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  basket(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.4, 0.4));
    const rimM = k.add(gloss(c.shade, 0.4, 0.4));
    const steel = k.add(metal(c.accent, 0.3));
    const trap = poly2([[-0.82, 0.2], [0.82, 0.2], [0.64, -0.72], [-0.64, -0.72]]);
    const hollow = cut(extrude(offset2(trap, 0.04), 0.42, 0.08), move(box(0.72, 0.4, 0.34, 0.06), [0, 0.5, 0]), rimM);
    const slots = union(...[-0.36, 0, 0.36].map((x) => move(box(0.07, 0.24, 0.2, 0.05), [x, -0.28, 0.46])));
    const body = cut(zones(hollow, (_x, y) => (y > 0.08 ? rimM : red)), slots, rimM);
    const handle = inter(turn(torus(0.6, 0.05), "x", 90), move(box(0.8, 0.5, 0.2), [0, 0.6, 0]));
    return { solid: union(body, paint(move(handle, [0, 0.12, 0]), steel)), materials: k.mats, view: { yaw: 20, pitch: 22 } };
  },

  backpack(c) {
    const k = kit();
    const leather = k.add(matte(c.base, 0.6, 0.06));
    const dark = k.add(matte(c.shade, 0.6, 0.06));
    const strap = k.add(gloss(c.accent, 0.5, 0.3));
    const body = box(0.68, 0.82, 0.36, 0.3);
    const flap = move(box(0.56, 0.22, 0.06, 0.1), [0, 0.34, 0.36]);
    const pocket = move(box(0.48, 0.3, 0.12, 0.1), [0, -0.36, 0.34]);
    const band = move(box(0.49, 0.06, 0.13, 0.03), [0, -0.12, 0.34]);
    const handle = move(turn(torus(0.16, 0.05), "x", 90), [0, 0.86, 0]);
    return { solid: union(paint(body, leather), paint(flap, dark), paint(pocket, dark), paint(band, strap), paint(handle, strap)), materials: k.mats, view: { yaw: 22, pitch: 12 } };
  },

  sneaker(c) {
    const k = kit();
    const cloth = k.add(gloss(c.base, 0.5, 0.3));
    const heel = k.add(gloss(c.shade, 0.5, 0.3));
    const sole = k.add({ color: c.accent, rough: 0.6 });
    const ankle = move(box(0.3, 0.36, 0.28, 0.14), [-0.5, 0.02, 0]);
    const toe = move(ellipsoid(0.62, 0.26, 0.29), [0.22, -0.3, 0]);
    const upper = cut(blend(0.18, ankle, toe), move(box(1.2, 0.3, 0.6), [0, -0.74, 0]));
    const base = extrude(rect2(0.88, 0.12, 0.12, 0.04, -0.54), 0.3, 0.08);
    const laces = union(capsule([-0.24, 0.1, 0.24], [-0.08, -0.02, 0.27], 0.035), capsule([-0.02, -0.04, 0.27], [0.14, -0.12, 0.28], 0.035));
    const shoe = zones(upper, (x) => (x < -0.62 ? heel : cloth));
    return { solid: union(shoe, paint(base, sole), paint(laces, sole)), materials: k.mats, view: { yaw: 28, pitch: 16 } };
  },

  tag(c) {
    const k = kit();
    const card = k.add(gloss(c.base, 0.45, 0.4));
    const ink = k.add({ color: c.accent, rough: 0.6 });
    const outline = cut2(offset2(poly2([g2(4.6, 4.6), g2(11.95, 4.32), g2(20.44, 12.8), g2(12.8, 20.44), g2(4.32, 11.95)]), 0.04), circle2(0.15, g2(8.2, 8.2)[0], g2(8.2, 8.2)[1]));
    const body = sweep(outline, bevel(0.04, 0.6, 0.1));
    const lines = union(move(extrude(seg2(g2(11.4, 15.6), g2(15.6, 11.4), 0.06), 0.02), [0, 0, 0.1]), move(extrude(seg2(g2(13.6, 17.8), g2(17.8, 13.6), 0.06), 0.02), [0, 0, 0.1]));
    return { solid: union(paint(body, card), paint(lines, ink)), materials: k.mats, view: { yaw: 16, pitch: 12 } };
  },

  eraser(c) {
    const k = kit();
    const rubber = k.add(matte(c.base, 0.75, 0.05));
    const sleeve = k.add(gloss(c.accent, 0.4, 0.4));
    const block = zones(box(0.34, 0.98, 0.22, 0.2), (_x, y) => (y < -0.28 && y > -0.62 ? sleeve : rubber));
    return { solid: turn(block, "z", 45), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  scroll(c) {
    const k = kit();
    const paper = k.add(matte(c.base, 0.8, 0.06));
    const roll = k.add(matte(c.shade, 0.7, 0.06));
    const wax = k.add(gloss(c.accent, 0.3, 0.6));
    const sheet = box(0.62, 0.64, 0.03, 0.02);
    const rolls = union(move(turn(cylinder(0.15, 0.8, 0.06), "z", 90), [0, 0.66, 0.02]), move(turn(cylinder(0.15, 0.8, 0.06), "z", 90), [0, -0.66, 0.02]));
    const lines = union(move(box(0.36, 0.03, 0.02, 0.01), [0, 0.24, 0.04]), move(box(0.26, 0.03, 0.02, 0.01), [-0.1, 0.0, 0.04]));
    const seal = move(turn(cylinder(0.17, 0.04, 0.02), "x", 90), [0.32, -0.3, 0.06]);
    return { solid: union(paint(sheet, paper), paint(rolls, roll), paint(lines, roll), paint(seal, wax)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  rating(c) {
    const k = kit();
    const gold = k.add(metal(c.base, 0.3));
    const starAt = (x: number, y: number, s: number) => move(inflate(sweep(offset2(poly2(starPts(0, 0, 0.8 * s, 0.36 * s)), 0.06 * s), bevel(0.06 * s, 0.7, 0.3 * s)), 0.015), [x, y, 0]);
    return { solid: paint(union(starAt(0, 0.3, 0.85), starAt(-0.68, -0.5, 0.58), starAt(0.68, -0.5, 0.58)), gold), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  "fuel-can"(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.35, 0.5));
    const dark = k.add(gloss(c.shade, 0.4, 0.4));
    const cap = k.add(metal(c.accent, 0.35));
    const body = cut(box(0.7, 0.72, 0.3, 0.12), move(turn(box(0.3, 0.3, 0.4), "z", 45), [0.72, 0.74, 0]));
    const handle = cut(move(box(0.36, 0.17, 0.12, 0.06), [-0.2, 0.86, 0]), move(box(0.22, 0.07, 0.2, 0.03), [-0.2, 0.86, 0]));
    const xMark = union(move(turn(box(0.05, 0.6, 0.03, 0.02), "z", 45), [-0.02, -0.08, 0.3]), move(turn(box(0.05, 0.6, 0.03, 0.02), "z", -45), [-0.02, -0.08, 0.3]));
    const spout = capsule([0.48, 0.56, 0], [0.78, 0.94, 0], 0.09);
    return { solid: union(paint(body, red), paint(handle, dark), paint(xMark, dark), paint(spout, cap)), materials: k.mats, view: { yaw: 24, pitch: 12 } };
  },

  arrow(c) {
    const k = kit();
    const wood = k.add(gloss(c.base, 0.45, 0.3));
    const steel = k.add(metal(c.light, 0.25));
    const feather = k.add({ color: c.accent, rough: 0.6, tex: { kind: "stripes", scale: 26, amount: 0.12 } });
    const shaft = capsule([0, -1.05, 0], [0, 0.7, 0], 0.045);
    const head = move(extrude(offset2(poly2([[0, 0.42], [0.2, 0], [0.08, 0.04], [-0.08, 0.04], [-0.2, 0]]), 0.02), 0.03, 0.02), [0, 0.66, 0]);
    const vane = extrude(poly2([[0.03, -0.55], [0.2, -0.78], [0.2, -1.02], [0.03, -0.92]]), 0.012);
    const vanes = union(vane, mirrorX(vane), turn(vane, "y", 90), turn(mirrorX(vane), "y", 90));
    return { solid: turn(union(paint(shaft, wood), paint(head, steel), paint(vanes, feather)), "z", 45), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  "color-wheel"(c) {
    const k = kit();
    const mats = [k.add(gloss(c.base, 0.3, 0.6)), k.add(gloss(c.light, 0.3, 0.6)), k.add(gloss(c.shade, 0.3, 0.6)), k.add(gloss(c.accent, 0.3, 0.6))];
    const disc = turn(cylinder(0.95, 0.12, 0.08), "x", 90);
    const sector = (x: number, y: number) => mats[Math.floor((((Math.atan2(-y, x) * 180) / Math.PI + 90 + 720) % 360) / 45) % 4]!;
    const hub = paint(move(turn(cylinder(0.16, 0.05, 0.03), "x", 90), [0, 0, 0.13]), mats[2]!);
    return { solid: union(zones(disc, sector), hub), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  spring(c) {
    const k = kit();
    const steel = k.add(metal(c.base, 0.25));
    const plate = k.add(metal(c.accent, 0.35));
    const coil = union(...[0, 1, 2, 3, 4].map((i) => move(turn(torus(0.5, 0.075), "x", 10), [0, -0.6 + 0.3 * i, 0])));
    const ends = union(move(cylinder(0.6, 0.05, 0.02), [0, 0.88, 0]), move(cylinder(0.6, 0.05, 0.02), [0, -0.88, 0]));
    return { solid: union(paint(coil, steel), paint(ends, plate)), materials: k.mats, view: { yaw: 18, pitch: 18 } };
  },

  boombox(c) {
    const k = kit();
    const shell = k.add(gloss(c.base, 0.35, 0.5));
    const trim = k.add(gloss(c.shade, 0.4, 0.4));
    const grill = k.add({ color: c.accent, rough: 0.7 });
    const screen = k.add({ color: c.light, rough: 0.2, coat: 0.6, emit: 0.15 });
    const body = box(0.95, 0.55, 0.32, 0.12);
    const speakers = union(...[-0.46, 0.46].map((x) => move(turn(cylinder(0.3, 0.04, 0.02), "x", 90), [x, -0.1, 0.31])));
    const cones = union(...[-0.46, 0.46].map((x) => move(turn(cylinder(0.11, 0.05, 0.02), "x", 90), [x, -0.1, 0.34])));
    const display = move(box(0.2, 0.1, 0.03, 0.02), [0, 0.28, 0.31]);
    const handle = inter(turn(torus(0.4, 0.06), "x", 90), move(box(0.6, 0.4, 0.2), [0, 0.4, 0]));
    return { solid: union(paint(body, shell), paint(speakers, grill), paint(cones, trim), paint(display, screen), paint(move(handle, [0, 0.52, 0]), trim)), materials: k.mats, view: { yaw: 20, pitch: 12 } };
  },

  ammo(c) {
    const k = kit();
    const brass = k.add(metal(c.base, 0.25));
    const copper = k.add(metal(c.accent, 0.3));
    const round = lathe(profile(smooth([[0, 0.62], [0.1, 0.56], [0.17, 0.4], [0.19, 0.2], [0.19, -0.74], [0.21, -0.76], [0.21, -0.84], [0, -0.84]], 3)));
    const bullet = zones(round, (_x, y) => (y > 0.18 ? copper : brass));
    return { solid: union(move(bullet, [-0.44, -0.04, 0]), move(bullet, [0, 0.1, 0]), move(bullet, [0.44, -0.04, 0])), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  "bulb-off"(c) {
    const k = kit();
    const glass = k.add({ color: c.base, rough: 0.12, coat: 1 });
    const metalM = k.add({ color: c.accent, metal: 1, rough: 0.3, tex: { kind: "stripes", scale: 24, amount: 0.3, axis: "y" } });
    const bulb = blend(0.2, move(sphere(0.62), [0, 0.32, 0]), move(cylinder(0.3, 0.2), [0, -0.3, 0]));
    const base = lathe(profile([[0, -0.4], [0.32, -0.4], [0.32, -0.78], [0.2, -0.92], [0, -0.92]]));
    return { solid: union(paint(bulb, glass), paint(base, metalM)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },
  // ---- stage 4 (ADR-034) ----

  grass(c) {
    const k = kit();
    const green = k.add(matte(c.base, 0.6, 0.05));
    const dark = k.add(matte(c.shade, 0.6, 0.05));
    const soil = k.add(matte(c.accent, 0.7, 0.08));
    const blade = (pts: Array<[number, number]>, z: number) => move(extrude(offset2(poly2(pts.map(([x, y]) => g2(x, y))), 0.02), 0.05, 0.04), [0, 0, z]);
    const back = union(blade([[4.2, 20.6], [3.4, 9], [8.2, 20.6]], -0.12), blade([[16.4, 20.6], [20.6, 9.6], [20.4, 20.6]], -0.12));
    const front = union(blade([[7.2, 20.6], [8.2, 5.2], [11.4, 20.6]], 0.08), blade([[13.4, 20.6], [16.6, 6], [17.4, 20.6]], 0.08), blade([[10.4, 20.6], [12.4, 3.2], [14.6, 20.6]], 0.16));
    const clump = move(box(0.84, 0.1, 0.24, 0.08), [0, -0.82, 0]);
    return { solid: union(paint(back, dark), paint(front, green), paint(clump, soil)), materials: k.mats, view: { yaw: 16, pitch: 12 } };
  },

  branch(c) {
    const k = kit();
    const bark = k.add({ color: c.base, rough: 0.75, tex: { kind: "stripes", scale: 18, amount: 0.12 } });
    const leafM = k.add(gloss(c.accent, 0.45, 0.4));
    const cutEnd = k.add(matte(c.light, 0.7, 0.06));
    const [a, b, t, l] = [g2(4.6, 4.6), g2(19.4, 19.4), g2(15.6, 5.6), g2(18.4, 4.2)];
    const stick = union(capsule([a[0], a[1], 0], [b[0], b[1], 0], 0.17), capsule([-0.14, 0.14, 0], [t[0], t[1], 0], 0.1));
    const shaped = zones(stick, (x, y) => (Math.hypot(x - a[0], y - a[1]) < 0.1 ? cutEnd : bark));
    const leaf = move(turn(ellipsoid(0.32, 0.14, 0.05), "z", 25), [l[0], l[1], 0.02]);
    return { solid: union(shaped, paint(leaf, leafM)), materials: k.mats, view: { yaw: 16, pitch: 12 } };
  },

  "paint-can"(c) {
    const k = kit();
    const tin = k.add(metal(c.base, 0.3));
    const rim = k.add(metal(c.shade, 0.35));
    const paintM = k.add(gloss(c.accent, 0.2, 0.8));
    const can = cylinder(0.68, 0.72, 0.05);
    const lip = move(torus(0.68, 0.05), [0, 0.72, 0]);
    const top = move(cylinder(0.64, 0.04, 0.02), [0, 0.74, 0]);
    const drips = union(...[[-0.3, 0.2], [0.12, 0.38], [0.42, 0.28]].map(([x, len]) => capsule([x!, 0.7, Math.sqrt(0.69 ** 2 - x! ** 2)], [x!, 0.7 - len!, Math.sqrt(0.69 ** 2 - x! ** 2)], 0.075)));
    return { solid: union(paint(can, tin), paint(lip, rim), paint(union(top, drips), paintM)), materials: k.mats, view: { yaw: 18, pitch: 20 } };
  },

  computer(c) {
    const k = kit();
    const shell = k.add(gloss(c.base, 0.4, 0.4));
    const stand = k.add(gloss(c.shade, 0.4, 0.4));
    const screen = k.add({ color: c.accent, rough: 0.15, coat: 0.8, emit: 0.25 });
    const glow = k.add({ color: c.light, rough: 0.3, emit: 0.6 });
    const monitor = move(box(0.95, 0.66, 0.1, 0.08), [0, 0.22, 0]);
    const glass = move(box(0.8, 0.5, 0.02, 0.02), [0, 0.24, 0.1]);
    const prompt = union(move(turn(box(0.13, 0.025, 0.02), "z", -40), [-0.48, 0.4, 0.13]), move(turn(box(0.13, 0.025, 0.02), "z", 40), [-0.48, 0.24, 0.13]), move(box(0.16, 0.025, 0.02), [-0.14, 0.1, 0.13]));
    const neck = move(box(0.14, 0.18, 0.06), [0, -0.58, -0.02]);
    const foot = move(box(0.5, 0.06, 0.22, 0.04), [0, -0.78, 0]);
    return { solid: union(paint(monitor, shell), paint(glass, screen), paint(prompt, glow), paint(union(neck, foot), stand)), materials: k.mats, view: { yaw: 20, pitch: 10 } };
  },

  keycap(c) {
    const k = kit();
    const cap = k.add(gloss(c.base, 0.45, 0.3));
    const skirt = k.add(gloss(c.shade, 0.45, 0.3));
    const ink = k.add({ color: c.accent, rough: 0.5 });
    const body = union(paint(move(box(0.9, 0.9, 0.16, 0.18), [0, 0, -0.14]), skirt), paint(move(box(0.74, 0.74, 0.16, 0.2), [0, 0.04, 0.06]), cap));
    const letter = union(move(box(0.06, 0.34, 0.03, 0.02), [-0.22, 0.04, 0.22]), move(turn(box(0.06, 0.24, 0.03, 0.02), "z", -45), [0.04, 0.2, 0.22]), move(turn(box(0.06, 0.24, 0.03, 0.02), "z", 45), [0.04, -0.12, 0.22]));
    return { solid: union(body, paint(letter, ink)), materials: k.mats, view: { yaw: 20, pitch: 22 } };
  },

  mouse(c) {
    const k = kit();
    const shell = k.add(gloss(c.base, 0.4, 0.4));
    const seam = k.add(gloss(c.shade, 0.5, 0.3));
    const wheel = k.add(gloss(c.accent, 0.35, 0.5));
    const body = inter(ellipsoid(0.58, 0.92, 0.42), move(box(1, 1, 0.6), [0, 0, 0.34]));
    const grooves = union(move(box(0.015, 0.4, 0.5), [0, 0.5, 0]), move(box(0.6, 0.015, 0.5), [0, 0.12, 0]));
    const scroll = move(turn(cylinder(0.08, 0.05, 0.02), "z", 90), [0, 0.46, 0.38]);
    return { solid: union(cut(paint(body, shell), grooves, seam), paint(scroll, wheel)), materials: k.mats, view: { yaw: 16, pitch: 26 } };
  },

  "fire-badge"(c) {
    const k = kit();
    const plate = k.add(gloss(c.base, 0.35, 0.5));
    const inset = k.add(gloss(c.shade, 0.4, 0.4));
    const fire = k.add({ color: c.accent, rough: 0.3, coat: 0.5, emit: 0.35 });
    const core = k.add({ color: c.light, rough: 0.3, emit: 0.6 });
    const hex = (r: number) => poly2(Array.from({ length: 6 }, (_x, i) => [r * Math.cos(((90 + 60 * i) * Math.PI) / 180), r * Math.sin(((90 + 60 * i) * Math.PI) / 180)] as const));
    const body = sweep(offset2(hex(0.92), 0.04), bevel(0.06, 0.6, 0.16));
    const face = move(extrude(hex(0.68), 0.03, 0.02), [0, 0, 0.15]);
    const flame = move(extrude(offset2(poly2([g2(12, 5.2), g2(15.4, 9.8), g2(16, 13.4), g2(14.8, 16.6), g2(12, 18), g2(9.2, 16.6), g2(8, 13.4), g2(8.8, 10.4), g2(10.4, 12.2)]), 0.03), 0.05, 0.04), [0, 0, 0.2]);
    const inner = move(extrude(poly2([g2(12, 10.4), g2(13.8, 13.4), g2(13.4, 15.8), g2(12, 16.6), g2(10.6, 15.8), g2(10.2, 13.8)]), 0.03, 0.02), [0, 0, 0.26]);
    return { solid: union(paint(body, plate), paint(face, inset), paint(flame, fire), paint(inner, core)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  storm(c) {
    const k = kit();
    const puff = k.add({ color: c.base, rough: 0.6, coat: 0.15 });
    const boltM = k.add({ color: c.accent, rough: 0.3, coat: 0.5, emit: 0.4 });
    const shape = blend(0.22, move(sphere(0.42), [-0.55, 0.2, 0]), move(sphere(0.56), [-0.05, 0.44, 0]), move(sphere(0.4), [0.52, 0.24, 0]), move(sphere(0.34), [0.1, 0.12, 0.25]));
    const cloudS = inter(shape, move(box(2, 1, 2), [0, 1.0, 0]));
    const bolt = move(extrude(offset2(poly2([g2(13.6, 12.4), g2(8.8, 18.2), g2(11.8, 18.2), g2(10.4, 22), g2(15.6, 16), g2(12.6, 16), g2(14.8, 12.4)]), 0.02), 0.07, 0.05), [0, 0.1, 0.1]);
    return { solid: union(paint(cloudS, puff), paint(bolt, boltM)), materials: k.mats, view: { yaw: 14, pitch: 12 } };
  },

  tablet(c) {
    const k = kit();
    const bezel = k.add(gloss(c.base, 0.35, 0.5));
    const screen = k.add({ color: c.accent, rough: 0.12, coat: 0.9, emit: 0.2 });
    const glare = k.add({ color: c.light, rough: 0.2, emit: 0.3 });
    const button = k.add(gloss(c.shade, 0.4, 0.4));
    const body = box(0.7, 0.94, 0.06, 0.1);
    const glass = move(box(0.6, 0.72, 0.01, 0.02), [0, 0.06, 0.06]);
    const streak = move(turn(box(0.04, 0.3, 0.01), "z", -45), [-0.22, 0.3, 0.075]);
    const home = move(turn(cylinder(0.06, 0.02, 0.01), "x", 90), [0, -0.8, 0.06]);
    return { solid: union(paint(body, bezel), paint(glass, screen), paint(streak, glare), paint(home, button)), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  dash(c) {
    const k = kit();
    const orb = k.add(gloss(c.base, 0.3, 0.6));
    const trail = k.add({ color: c.accent, rough: 0.35, coat: 0.4, emit: 0.2 });
    const body = blend(0.2, move(sphere(0.56), [0.32, 0, 0]), capsule([0.3, 0, 0], [-0.4, 0, 0], 0.16));
    const lines = union(capsule([-0.95, 0.42, 0], [-0.3, 0.42, 0], 0.07), capsule([-1.0, 0, 0.1], [-0.55, 0, 0.1], 0.07), capsule([-0.95, -0.42, 0], [-0.3, -0.42, 0], 0.07));
    return { solid: union(paint(body, orb), paint(lines, trail)), materials: k.mats, view: { yaw: 16, pitch: 10 } };
  },

  "lucky-block"(c) {
    const k = kit();
    const gold = k.add(gloss(c.base, 0.35, 0.5));
    const top = k.add(gloss(c.light, 0.35, 0.5));
    const starM = k.add({ color: c.accent, rough: 0.3, coat: 0.5 });
    const cube = zones(box(0.72, 0.72, 0.72, 0.12), (_x, y) => (y > 0.68 ? top : gold));
    const star = extrude(offset2(poly2(starPts(0, 0, 0.36, 0.16)), 0.02), 0.03, 0.015);
    const stars = union(move(star, [0, 0, 0.73]), move(turn(star, "y", 90), [0.73, 0, 0]));
    return { solid: union(cube, paint(stars, starM)), materials: k.mats, view: { yaw: 32, pitch: 26 } };
  },

  dog(c) {
    const k = kit();
    const fur = k.add(matte(c.base, 0.7, 0.06));
    const ear = k.add(matte(c.shade, 0.7, 0.06));
    const snout = k.add(matte(c.light, 0.7, 0.05));
    const ink = k.add(gloss(c.accent, 0.25, 0.7));
    const head = ellipsoid(0.72, 0.66, 0.58);
    const ears = union(move(turn(ellipsoid(0.2, 0.44, 0.12), "z", -12), [-0.7, 0.06, 0.02]), move(turn(ellipsoid(0.2, 0.44, 0.12), "z", 12), [0.7, 0.06, 0.02]));
    const muzzle = move(ellipsoid(0.36, 0.28, 0.3), [0, -0.26, 0.4]);
    const nose = move(ellipsoid(0.12, 0.09, 0.08), [0, -0.12, 0.68]);
    const eyes = union(move(sphere(0.08), [-0.28, 0.14, 0.52]), move(sphere(0.08), [0.28, 0.14, 0.52]));
    return { solid: union(paint(head, fur), paint(ears, ear), paint(muzzle, snout), paint(union(nose, eyes), ink)), materials: k.mats, view: { yaw: 14, pitch: 6 } };
  },

  "banana-peel"(c) {
    const k = kit();
    const peel = k.add(gloss(c.base, 0.45, 0.35));
    const inside = k.add(gloss(c.shade, 0.5, 0.3));
    const tipM = k.add(matte(c.accent, 0.6, 0.05));
    const stem = capsule([0, -0.1, 0], [0, 0.5, 0], 0.2);
    const flap = (deg: number, mat: number) => paint(move(turn(move(ellipsoid(0.17, 0.52, 0.08), [0, -0.46, 0]), "z", deg), [0, -0.05, 0]), mat);
    const tips = union(move(sphere(0.1), [-0.66, -0.74, 0]), move(sphere(0.1), [0.66, -0.74, 0]), move(box(0.06, 0.12, 0.06, 0.03), [0, 0.76, 0]));
    return { solid: union(paint(stem, peel), flap(-45, peel), flap(45, peel), flap(0, inside), paint(tips, tipM)), materials: k.mats, view: { yaw: 16, pitch: 14 } };
  },

  "chess-king"(c) {
    const k = kit();
    const [body, band] = chessMats(k, c);
    const crown = move(lathe(profile(smooth([[0, 0], [0.3, 0], [0.42, 0.3], [0.36, 0.38], [0, 0.38]], 3))), [0, 0.08, 0]);
    const cross = union(move(box(0.06, 0.2, 0.06, 0.02), [0, 0.68, 0]), move(box(0.17, 0.06, 0.06, 0.02), [0, 0.72, 0]));
    return { solid: union(chessBody(0.2, 0.1, body, band), paint(union(crown, cross), body)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  "chess-queen"(c) {
    const k = kit();
    const [body, band] = chessMats(k, c);
    const crown = move(lathe(profile(smooth([[0, 0], [0.26, 0], [0.42, 0.34], [0.3, 0.32], [0, 0.4]], 3))), [0, 0.06, 0]);
    const balls = union(around(move(sphere(0.07), [0.4, 0.44, 0]), 8), move(sphere(0.1), [0, 0.52, 0]));
    return { solid: union(chessBody(0.2, 0.08, body, band), paint(union(crown, balls), body)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  "chess-rook"(c) {
    const k = kit();
    const [body, band] = chessMats(k, c);
    const slots = union(move(box(0.7, 0.14, 0.08), [0, 0.78, 0]), move(box(0.08, 0.14, 0.7), [0, 0.78, 0]), move(cylinder(0.28, 0.2), [0, 0.86, 0]));
    const crown = cut(move(cylinder(0.48, 0.28, 0.04), [0, 0.52, 0]), slots, band);
    return { solid: union(chessBody(0.3, 0.26, body, band), paint(crown, body)), materials: k.mats, view: { yaw: 24, pitch: 22 } };
  },

  "chess-knight"(c) {
    const k = kit();
    const [body, band] = chessMats(k, c);
    const eye = k.add(gloss(c.accent, 0.3, 0.6));
    const head = move(extrude(offset2(poly2([g2(7.6, 16.4), g2(8.2, 13.4), g2(5.4, 12.6), g2(4, 10.6), g2(5, 8.6), g2(8.4, 6.4), g2(10.4, 3.2), g2(12, 4.8), g2(14.8, 5.6), g2(17.4, 9), g2(17.8, 13.4), g2(16.6, 16.4)]), 0.04), 0.2, 0.1), [0, 0.08, 0]);
    const eyes = union(move(sphere(0.06), [-0.24, 0.43, 0.2]), move(sphere(0.06), [-0.24, 0.43, -0.2]));
    return { solid: union(chessBody(0.26, -0.3, body, band), paint(head, body), paint(eyes, eye)), materials: k.mats, view: { yaw: 18, pitch: 8 } };
  },

  "chess-bishop"(c) {
    const k = kit();
    const [body, band] = chessMats(k, c);
    const mitre = cut(move(ellipsoid(0.3, 0.42, 0.3), [0, 0.44, 0]), move(turn(box(0.03, 0.2, 0.4), "z", -35), [0.12, 0.58, 0]), band);
    const ball = move(sphere(0.09), [0, 0.92, 0]);
    return { solid: union(chessBody(0.2, 0.08, body, band), paint(union(mitre, ball), body)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  "chess-pawn"(c) {
    const k = kit();
    const [body, band] = chessMats(k, c);
    return { solid: union(chessBody(0.2, -0.02, body, band), paint(move(sphere(0.32), [0, 0.32, 0]), body)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  prism(c) {
    const k = kit();
    const crystal = k.add({ color: c.base, rough: 0.12, coat: 1, emit: 0.08 });
    const s = 0.9;
    const planes: Array<[number, number, number, number]> = [];
    for (const x of [-1, 1]) for (const y of [-0.62, 0.62]) for (const z of [-1, 1]) planes.push([x, y, z, s]);
    return { solid: paint(turn(hull(planes), "y", 22), crystal), materials: k.mats, view: { yaw: 10, pitch: 12 } };
  },

  barn(c) {
    const k = kit();
    const wood = k.add({ color: c.base, rough: 0.7, tex: { kind: "stripes", scale: 16, amount: 0.1, axis: "y" } });
    const trim = k.add(matte(c.light, 0.6, 0.04));
    const door = k.add(matte(c.accent, 0.7, 0.06));
    const front = [g2(3.2, 10.6), g2(7, 4.8), g2(12, 3), g2(17, 4.8), g2(20.8, 10.6), g2(19.4, 21), g2(4.6, 21)];
    const body = extrude(poly2(front), 0.5, 0.06);
    const edge = (a: Vec2, b: Vec2) => move(extrude(seg2(a, b, 0.09), 0.53, 0.03), [0, 0, 0]);
    const roofTrim = union(edge(front[0]!, front[1]!), edge(front[1]!, front[2]!), edge(front[2]!, front[3]!), edge(front[3]!, front[4]!));
    const frame = move(box(0.36, 0.4, 0.03, 0.02), [0, -0.5, 0.5]);
    const panel = move(box(0.26, 0.34, 0.03, 0.01), [0, -0.5, 0.52]);
    const cross = union(move(turn(box(0.03, 0.4, 0.02), "z", 34), [0, -0.5, 0.55]), move(turn(box(0.03, 0.4, 0.02), "z", -34), [0, -0.5, 0.55]));
    const loft = move(box(0.16, 0.15, 0.03, 0.02), [0, 0.38, 0.5]);
    return { solid: union(paint(body, wood), paint(roofTrim, trim), paint(frame, trim), paint(panel, door), paint(cross, trim), paint(loft, trim)), materials: k.mats, view: { yaw: 24, pitch: 10 } };
  },

  hand(c) {
    const k = kit();
    const glove = k.add({ color: c.base, rough: 0.6, coat: 0.2 });
    const cuffM = k.add(gloss(c.accent, 0.45, 0.35));
    const palm = box(0.48, 0.42, 0.18, 0.16);
    const fingers = union(capsule([-0.32, 0.2, 0], [-0.4, 0.78, 0], 0.12), capsule([-0.1, 0.24, 0], [-0.1, 0.94, 0], 0.125), capsule([0.14, 0.24, 0], [0.2, 0.9, 0], 0.12), capsule([0.36, 0.14, 0], [0.5, 0.64, 0], 0.11));
    const thumb = capsule([-0.36, -0.12, 0.02], [-0.78, 0.26, 0.04], 0.13);
    const cuff = move(box(0.44, 0.13, 0.22, 0.08), [0, -0.56, 0]);
    return { solid: union(paint(blend(0.1, move(palm, [0, -0.08, 0]), fingers, thumb), glove), paint(cuff, cuffM)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  point(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.4, 0.4));
    const sleeve = k.add(gloss(c.accent, 0.5, 0.3));
    const fist = blend(0.12, box(0.42, 0.4, 0.28, 0.2), ...[0.18, -0.06, -0.3].map((y) => capsule([-0.36, y, 0.06], [0.1, y - 0.04, 0.12], 0.13)));
    const finger = capsule([-0.2, 0.22, 0.06], [-0.78, 0.82, 0.06], 0.13);
    const cuff = move(turn(box(0.2, 0.36, 0.32, 0.06), "z", 45), [0.56, -0.56, 0]);
    return { solid: union(paint(blend(0.1, move(fist, [0.14, -0.12, 0]), finger), skin), paint(cuff, sleeve)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  avatar(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.4, 0.4));
    const shirt = k.add(matte(c.accent, 0.6, 0.04));
    const pants = k.add(matte(c.shade, 0.6, 0.04));
    const ink = k.add({ color: c.shade, rough: 0.4 });
    const head = move(box(0.28, 0.27, 0.26, 0.1), [0, 0.68, 0]);
    const torso = move(box(0.42, 0.32, 0.2, 0.05), [0, 0.1, 0]);
    const arms = union(move(box(0.12, 0.3, 0.17, 0.05), [-0.56, 0.1, 0]), move(box(0.12, 0.3, 0.17, 0.05), [0.56, 0.1, 0]));
    const legs = union(move(box(0.19, 0.3, 0.19, 0.04), [-0.21, -0.52, 0]), move(box(0.19, 0.3, 0.19, 0.04), [0.21, -0.52, 0]));
    const eyes = union(move(sphere(0.045), [-0.1, 0.72, 0.26]), move(sphere(0.045), [0.1, 0.72, 0.26]));
    return { solid: union(paint(union(head, arms), skin), paint(torso, shirt), paint(legs, pants), paint(eyes, ink)), materials: k.mats, view: { yaw: 18, pitch: 8 } };
  },

  hoop(c) {
    const k = kit();
    const board = k.add(gloss(c.base, 0.35, 0.5));
    const netM = k.add(matte(c.shade, 0.6, 0.03));
    const rimM = k.add(gloss(c.accent, 0.35, 0.5));
    const panel = move(box(0.95, 0.6, 0.05, 0.05), [0, 0.38, -0.3]);
    const square = cut(move(box(0.32, 0.24, 0.02, 0.02), [0, 0.32, -0.24]), move(box(0.24, 0.16, 0.1), [0, 0.32, -0.24]));
    const ring = move(torus(0.36, 0.045), [0, -0.12, 0.12]);
    const net = union(around(capsule([0.36, -0.12, 0], [0.2, -0.72, 0], 0.025), 10), move(torus(0.2, 0.025), [0, -0.72, 0]), move(torus(0.28, 0.025), [0, -0.42, 0]));
    return { solid: union(paint(panel, board), paint(square, rimM), paint(ring, rimM), paint(move(net, [0, 0, 0.12]), netM)), materials: k.mats, view: { yaw: 18, pitch: 16 } };
  },

  cone(c) {
    const k = kit();
    const green = k.add(gloss(c.base, 0.35, 0.5));
    const shape = lathe(profile(smooth([[0, 0.96], [0.06, 0.9], [0.7, -0.7], [0.66, -0.82], [0, -0.84]], 3)));
    return { solid: paint(shape, green), materials: k.mats, view: { yaw: 18, pitch: 16 } };
  },

  "hay-bale"(c) {
    const k = kit();
    const straw = k.add({ color: c.base, rough: 0.85, tex: { kind: "stripes", scale: 22, amount: 0.16, axis: "x" } });
    const twine = k.add(matte(c.accent, 0.7, 0.05));
    const bale = box(0.95, 0.62, 0.55, 0.14);
    const bands = union(move(box(0.06, 0.64, 0.57, 0.03), [-0.42, 0, 0]), move(box(0.06, 0.64, 0.57, 0.03), [0.42, 0, 0]));
    return { solid: union(paint(bale, straw), paint(bands, twine)), materials: k.mats, view: { yaw: 24, pitch: 18 } };
  },

  rebirth(c) {
    const k = kit();
    const pink = k.add(gloss(c.base, 0.3, 0.6));
    const white = k.add(gloss(c.light, 0.3, 0.6));
    const gold = k.add(metal(c.accent, 0.3));
    const ring = turn(torus(0.76, 0.12), "x", 90);
    const upper = inter(ring, move(box(1.2, 0.6, 0.3), [0, 0.88, 0]));
    const lower = inter(ring, move(box(1.2, 0.6, 0.3), [0, -0.88, 0]));
    const head = extrude(offset2(poly2([[0.48, 0.3], [0.98, 0.3], [0.73, -0.06]]), 0.03), 0.1, 0.05);
    const star = sweep(offset2(poly2(starPts(0, 0, 0.42, 0.19)), 0.03), bevel(0.04, 0.7, 0.14));
    return { solid: union(paint(union(upper, head), pink), paint(union(lower, turn(head, "z", 180)), white), paint(star, gold)), materials: k.mats, view: { yaw: 16, pitch: 10 } };
  },

  clapperboard(c) {
    const k = kit();
    const slate = k.add(gloss(c.base, 0.45, 0.3));
    const darkM = k.add(gloss(c.shade, 0.45, 0.3));
    const chalk = k.add(matte(c.light, 0.6, 0.03));
    const dot = k.add(gloss(c.accent, 0.3, 0.6));
    const stripes = (x: number, y: number) => (Math.floor((x + y * 0.6) * 3.4 + 10) % 2 === 0 ? chalk : darkM);
    const board = zones(move(box(0.92, 0.56, 0.07, 0.05), [0, -0.3, 0]), (x, y) => (y > 0.08 ? stripes(x, y) : slate));
    const clapper = zones(move(turn(move(box(0.92, 0.12, 0.07, 0.03), [0.92, 0, 0]), "z", 16), [-0.92, 0.42, 0]), stripes);
    const lines = union(move(box(0.32, 0.025, 0.01), [-0.4, -0.3, 0.075]), move(box(0.2, 0.025, 0.01), [-0.52, -0.52, 0.075]));
    const light = move(turn(cylinder(0.09, 0.02, 0.01), "x", 90), [0.46, -0.44, 0.075]);
    return { solid: union(board, clapper, paint(lines, chalk), paint(light, dot)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  helicopter(c) {
    const k = kit();
    const paintM = k.add(gloss(c.base, 0.3, 0.6));
    const glass = k.add({ color: c.light, rough: 0.08, coat: 1, emit: 0.1 });
    const steel = k.add(metal(c.accent, 0.35));
    const cabin = move(ellipsoid(0.56, 0.48, 0.44), [-0.2, -0.06, 0]);
    const body = zones(blend(0.12, cabin, capsule([0.2, 0.02, 0], [1.0, 0.22, 0], 0.1), move(box(0.03, 0.16, 0.12, 0.02), [0.98, 0.38, 0])), (x, y, z) => (x < -0.36 && y > -0.08 && z > -0.1 ? glass : paintM));
    const rotor = union(move(box(1.0, 0.025, 0.06, 0.02), [-0.2, 0.62, 0]), move(turn(box(1.0, 0.025, 0.06, 0.02), "y", 90), [-0.2, 0.62, 0]), move(cylinder(0.05, 0.12), [-0.2, 0.5, 0]));
    const skids = union(capsule([-0.68, -0.68, 0.28], [0.3, -0.68, 0.28], 0.04), capsule([-0.68, -0.68, -0.28], [0.3, -0.68, -0.28], 0.04), capsule([-0.4, -0.68, 0.28], [-0.36, -0.46, 0.2], 0.03), capsule([0.06, -0.68, 0.28], [0.02, -0.46, 0.2], 0.03));
    return { solid: union(body, paint(union(rotor, skids), steel)), materials: k.mats, view: { yaw: 24, pitch: 14 } };
  },

  "thumbs-down"(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.4, 0.4));
    const sleeve = k.add(gloss(c.accent, 0.5, 0.3));
    const fist = blend(0.14, box(0.36, 0.42, 0.3, 0.2), ...[0.3, 0.1, -0.1, -0.3].map((y) => capsule([0.2, y, 0.05], [0.42, y, 0.05], 0.12)));
    const thumb = capsule([-0.08, 0.3, 0.05], [0.02, 0.95, 0.05], 0.17);
    const cuff = move(box(0.14, 0.5, 0.36, 0.06), [-0.56, -0.02, 0]);
    return { solid: turn(union(paint(blend(0.12, fist, thumb), skin), paint(cuff, sleeve)), "x", 180), materials: k.mats, view: { yaw: 20, pitch: 10 } };
  },

  team(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.35, 0.5));
    const ink = k.add({ color: c.accent, rough: 0.5 });
    const marks = (x: number, y: number) => {
      const eye = (ex: number) => ((x - ex) / 0.1) ** 2 + ((y - 0.18) / 0.15) ** 2 < 1;
      const smile = y < 0 && Math.abs(Math.hypot(x, y - 0.12) - 0.42) < 0.06 && Math.abs(x) < 0.36;
      return eye(-0.3) || eye(0.3) || smile;
    };
    const head = zones(box(0.85, 0.82, 0.62, 0.34), (x, y, z) => (z > 0.4 && marks(x, y) ? ink : skin));
    const at = (x: number, y: number) => move(scale(head, 0.5), [x, y, 0]);
    return { solid: union(at(-0.48, 0.48), at(0.48, 0.48), at(-0.48, -0.48), at(0.48, -0.48)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  scissors(c) {
    const k = kit();
    const steel = k.add(metal(c.base, 0.22));
    const grip = k.add(gloss(c.accent, 0.35, 0.5));
    const pin = k.add(metal(c.shade, 0.3));
    const lens = (a: Vec2, b: Vec2, w: number) => {
      const out: Vec2[] = [];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len = Math.hypot(dx, dy);
      const [nx, ny] = [-dy / len, dx / len];
      for (let i = 0; i <= 12; i++) out.push([a[0] + (dx * i) / 12 + nx * w * Math.sin((Math.PI * i) / 12), a[1] + (dy * i) / 12 + ny * w * Math.sin((Math.PI * i) / 12)]);
      for (let i = 11; i > 0; i--) out.push([a[0] + (dx * i) / 12 - nx * w * Math.sin((Math.PI * i) / 12), a[1] + (dy * i) / 12 - ny * w * Math.sin((Math.PI * i) / 12)]);
      return poly2(out);
    };
    const blades = union(move(extrude(lens(g2(13.6, 13.6), g2(2.6, 5.4), 0.17), 0.035, 0.02), [0, 0, 0.04]), move(extrude(lens(g2(13.6, 13.6), g2(5.4, 2.6), 0.17), 0.035, 0.02), [0, 0, -0.04]));
    const rings = union(move(turn(torus(0.3, 0.08), "x", 90), [g2(17.4, 14.4)[0], g2(17.4, 14.4)[1], 0]), move(turn(torus(0.3, 0.08), "x", 90), [g2(14.4, 17.4)[0], g2(14.4, 17.4)[1], 0]));
    const pivot = move(turn(cylinder(0.08, 0.1, 0.03), "x", 90), [g2(12.2, 12.2)[0], g2(12.2, 12.2)[1], 0]);
    return { solid: union(paint(blades, steel), paint(rings, grip), paint(pivot, pin)), materials: k.mats, view: { yaw: 16, pitch: 12 } };
  },

  atom(c) {
    const k = kit();
    const orbit = k.add(gloss(c.base, 0.3, 0.6));
    const core = k.add(gloss(c.accent, 0.3, 0.6));
    const electron = k.add({ color: c.light, rough: 0.2, coat: 0.6, emit: 0.4 });
    const ring = turn(torus(0.88, 0.045), "x", 20);
    const orbits = union(ring, turn(ring, "z", 60), turn(ring, "z", 120));
    const dots = union(move(sphere(0.08), [0.88, 0, 0]), move(sphere(0.08), [-0.44, 0.76, 0]), move(sphere(0.08), [-0.44, -0.76, 0]));
    return { solid: union(paint(orbits, orbit), paint(sphere(0.24), core), paint(turn(dots, "z", 15), electron)), materials: k.mats, view: { yaw: 14, pitch: 12 } };
  },
  // ---- stage 5 (ADR-034) ----

  fist(c) {
    const k = kit();
    const skin = k.add(gloss(c.base, 0.4, 0.4));
    const cuffM = k.add(gloss(c.accent, 0.45, 0.35));
    const knuckles = [-0.45, -0.15, 0.15, 0.45].map((x) => capsule([x, 0.42, 0.06], [x, 0.06, 0.26], 0.16));
    const thumb = capsule([-0.6, -0.16, 0.3], [0.14, -0.14, 0.38], 0.14);
    const hand = blend(0.08, box(0.6, 0.4, 0.3, 0.2), ...knuckles, thumb);
    const cuff = move(box(0.5, 0.18, 0.32, 0.08), [0, -0.62, 0]);
    return { solid: union(paint(hand, skin), paint(cuff, cuffM)), materials: k.mats, view: { yaw: 16, pitch: 8 } };
  },

  ruby(c) {
    const k = kit();
    const stone = k.add({ color: c.base, rough: 0.1, coat: 1, emit: 0.06 });
    const planes: Array<[number, number, number, number]> = [[0, 0, 1, 0.4], [0, 0, -1, 0.56]];
    const sides: Array<[number, number, number]> = [[1, 0, 0.86], [-1, 0, 0.86], [0, 1, 0.76], [0, -1, 0.76], [0.707, 0.707, 1.0], [-0.707, 0.707, 1.0], [0.707, -0.707, 1.0], [-0.707, -0.707, 1.0]];
    for (const [nx, ny, d] of sides) {
      planes.push([nx, ny, 0, d]);
      for (const [s, z, tilt] of [[1, 0.04, 0.72], [-1, -0.1, 0.62]] as const) {
        const [ax, ay, az] = [nx * tilt, ny * tilt, s * Math.sqrt(1 - tilt * tilt)];
        planes.push([ax, ay, az, ax * nx * d + ay * ny * d + az * z]);
      }
    }
    return { solid: paint(hull(planes), stone), materials: k.mats, view: { yaw: 18, pitch: 20 } };
  },

  topaz(c) {
    const k = kit();
    const stone = k.add({ color: c.base, rough: 0.06, coat: 1, emit: 0.08 });
    const facet = k.add({ color: c.shade, rough: 0.08, coat: 1, emit: 0.04 });
    const table = k.add({ color: c.base, rough: 0.04, coat: 1, emit: 0.22 });
    const pear = (tipY: number, cy: number, r: number) => {
      const a = Math.asin(r / (cy - tipY));
      const n = 28;
      const arc = Array.from({ length: n + 1 }, (_x, i) => {
        const t = -Math.PI / 2 + (Math.PI / 2 - a) + ((2 * Math.PI - 2 * (Math.PI / 2 - a)) * i) / n;
        return g2(12 + r * Math.cos(t), cy + r * Math.sin(t));
      });
      return poly2([g2(12, tipY), ...arc]);
    };
    const sector = (x: number, y: number) => Math.floor(((Math.atan2(y + 0.24, x) + Math.PI) / (2 * Math.PI)) * 14) % 2;
    const body = zones(sweep(offset2(pear(2.8, 14.4, 7), 0.02), bevel(0.05, 0.42, 0.24)), (x, y) => (sector(x, y) === 0 ? stone : facet));
    const top = move(extrude(pear(8, 14.4, 3.4), 0.02, 0.01), [0, 0, 0.24]);
    return { solid: union(body, paint(top, table)), materials: k.mats, view: { yaw: 16, pitch: 14 } };
  },

  net(c) {
    const k = kit();
    const mesh = k.add(matte(c.base, 0.6, 0.03));
    const rimM = k.add(metal(c.shade, 0.35));
    const wood = k.add(matte(c.accent, 0.7, 0.06));
    const hole = turn2(rect2(0.045, 0.045, 0.008), 45);
    const steps = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
    const holes = union2(...steps.flatMap((i) => steps.map((j) => move2(hole, [0.13 * i + (j % 2 === 0 ? 0 : 0.065), 0.13 * j]))));
    const bag = cut(inter(shell(ellipsoid(0.6, 0.6, 0.9), 0.012), move(box(1, 1, 1), [0, 0, -1])), extrude(holes, 2), mesh);
    const rim = turn(torus(0.6, 0.05), "x", 90);
    const head = move(scale(turn(turn(union(paint(bag, mesh), paint(rim, rimM)), "x", -62), "y", -20), 1.35), [0.2, 0.36, 0]);
    const handle = capsule([-0.5, 0.3, 0.1], [-1.0, -0.96, 0.2], 0.08);
    return { solid: union(head, paint(handle, wood)), materials: k.mats, view: { yaw: 14, pitch: 14 } };
  },

  marshmallow(c) {
    const k = kit();
    const soft = k.add({ color: c.base, rough: 0.75, coat: 0.1 });
    const toast = k.add({ color: c.shade, rough: 0.7, coat: 0.1 });
    const top = k.add({ color: c.light, rough: 0.75, coat: 0.1 });
    const wood = k.add(matte(c.accent, 0.7, 0.06));
    const puff = zones(move(cylinder(0.7, 0.5, 0.26), [0, 0.34, 0]), (_x, y) => (y > 0.76 ? top : y < 0.1 ? toast : soft));
    const stick = capsule([0, 0.1, 0], [0, -1.0, 0], 0.07);
    return { solid: union(puff, paint(stick, wood)), materials: k.mats, view: { yaw: 16, pitch: 22 } };
  },

  ore(c) {
    const k = kit();
    const stone = k.add(matte(c.base, 0.8, 0.12));
    const gold = k.add({ color: c.accent, metal: 1, rough: 0.22, emit: 0.06 });
    const rock = blend(0.25, move(ellipsoid(0.9, 0.58, 0.6), [0, -0.12, 0]), move(sphere(0.48), [-0.2, 0.3, 0.02]), move(sphere(0.38), [0.42, 0.12, -0.05]));
    const nug = (x: number, y: number, r: number, a: number) => move(turn(turn(box(r, r, r, r * 0.25), "z", a), "x", 35), [x, y, 0.5 - r * 0.2]);
    const nuggets = union(nug(-0.4, -0.26, 0.17, 20), nug(0.3, 0.22, 0.14, 40), nug(0.26, -0.4, 0.12, 10));
    return { solid: union(paint(rock, stone), paint(nuggets, gold)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  circus(c) {
    const k = kit();
    const red = k.add(gloss(c.base, 0.5, 0.3));
    const white = k.add(gloss(c.light, 0.5, 0.3));
    const door = k.add(matte(c.shade, 0.7, 0.04));
    const flagM = k.add(gloss(c.accent, 0.4, 0.4));
    const stripes = (x: number, _y: number, z: number) => (Math.floor(((Math.atan2(z, x) + Math.PI) / Math.PI) * 6) % 2 === 0 ? red : white);
    const tent = lathe(profile(smooth([[0, 0.92], [0.06, 0.88], [0.88, 0.1], [0.92, 0.06], [0.8, 0.04], [0.8, -0.9], [0, -0.9]], 2)));
    const body = zones(tent, stripes);
    const flap = move(box(0.2, 0.36, 0.1, 0.06), [0, -0.54, 0.74]);
    const pole = capsule([0, 0.86, 0], [0, 1.12, 0], 0.025);
    const pennant = move(extrude(poly2([[0, 0], [0.28, -0.07], [0, -0.14]]), 0.015), [0.02, 1.12, 0]);
    return { solid: union(body, paint(flap, door), paint(pole, door), paint(pennant, flagM)), materials: k.mats, view: { yaw: 18, pitch: 12 } };
  },

  tape(c) {
    const k = kit();
    const tapeM = k.add({ color: c.base, rough: 0.35, metal: 0.4, tex: { kind: "grain", scale: 10, amount: 0.06 } });
    const core = k.add(matte(c.accent, 0.8, 0.08));
    const roll = turn(cut(cylinder(0.86, 0.3, 0.03), cylinder(0.5, 0.5)), "x", 90);
    const ring = turn(cut(cylinder(0.5, 0.29), cylinder(0.38, 0.5)), "x", 90);
    const tail = move(box(0.015, 0.56, 0.3, 0.01), [0.86, -0.56, 0]);
    return { solid: union(paint(union(roll, tail), tapeM), paint(ring, core)), materials: k.mats, view: { yaw: 34, pitch: 12 } };
  },

  saber(c) {
    const k = kit();
    const glow = k.add({ color: c.base, rough: 0.2, coat: 0.6, emit: 0.55 });
    const steel = k.add(metal(c.accent, 0.3));
    const ring = k.add(metal(c.shade, 0.3));
    const [a, b, h] = [g2(10, 14), g2(19.6, 4.4), g2(4.2, 19.8)];
    const blade = capsule([a[0], a[1], 0], [b[0], b[1], 0], 0.16);
    const hilt = capsule([h[0], h[1], 0], [a[0] - 0.04, a[1] - 0.04, 0], 0.12);
    const guard = capsule([a[0] - 0.28, a[1] + 0.24, 0], [a[0] + 0.28, a[1] - 0.32, 0], 0.1);
    const pommel = move(sphere(0.14), [h[0] - 0.02, h[1] - 0.02, 0]);
    return { solid: union(paint(blade, glow), paint(union(hilt, pommel), steel), paint(guard, ring)), materials: k.mats, view: { yaw: 16, pitch: 10 } };
  },

  bamboo(c) {
    const k = kit();
    const stalk = k.add(gloss(c.base, 0.4, 0.4));
    const node = k.add(gloss(c.accent, 0.45, 0.3));
    const left = move(cylinder(0.26, 0.92, 0.05), [-0.48, 0, 0]);
    const right = move(cylinder(0.26, 0.7, 0.05), [0.42, -0.22, -0.12]);
    const rings = union(...[0.3, -0.34].map((y) => move(torus(0.26, 0.05), [-0.48, y, 0])), move(torus(0.26, 0.05), [0.42, -0.16, -0.12]));
    const leaves = union(move(turn(ellipsoid(0.42, 0.11, 0.04), "z", 35), [0.04, 0.6, 0.12]), move(turn(ellipsoid(0.26, 0.08, 0.035), "z", 55), [0.84, 0.16, -0.02]));
    return { solid: union(paint(union(left, right), stalk), paint(union(rings, leaves), node)), materials: k.mats, view: { yaw: 16, pitch: 10 } };
  },

  bed(c) {
    const k = kit();
    const blanket = k.add({ color: c.base, rough: 0.7, coat: 0.1 });
    const pillowM = k.add({ color: c.light, rough: 0.7, coat: 0.1 });
    const wood = k.add({ color: c.accent, rough: 0.6, tex: { kind: "stripes", scale: 16, amount: 0.1 } });
    const head = move(box(0.14, 0.78, 0.52, 0.06), [-0.84, -0.04, 0]);
    const rail = move(box(0.92, 0.16, 0.52, 0.04), [0, -0.46, 0]);
    const legs = union(move(box(0.12, 0.2, 0.08, 0.03), [0.82, -0.66, 0.42]), move(box(0.12, 0.2, 0.08, 0.03), [0.82, -0.66, -0.42]));
    const cover = zones(move(box(0.78, 0.24, 0.5, 0.12), [0.08, -0.12, 0]), (x) => (x < -0.24 ? pillowM : blanket));
    const pillow = move(box(0.22, 0.12, 0.38, 0.1), [-0.52, 0.2, 0]);
    return { solid: union(paint(union(head, rail, legs), wood), cover, paint(pillow, pillowM)), materials: k.mats, view: { yaw: 26, pitch: 18 } };
  },

  "tip-jar"(c) {
    const k = kit();
    const glass = k.add({ color: c.base, rough: 0.1, coat: 1, emit: 0.06 });
    const coins = k.add({ color: c.accent, metal: 1, rough: 0.28 });
    const lidM = k.add(metal(c.shade, 0.3));
    const jar = zones(cylinder(0.64, 0.66, 0.22), (_x, y, z) => (y < 0.08 - 0.06 * Math.sin(Math.atan2(z, _x) * 3) ? coins : glass));
    const lid = cut(move(cylinder(0.56, 0.1, 0.04), [0, 0.76, 0]), move(box(0.24, 0.1, 0.04), [0, 0.86, 0]));
    return { solid: union(jar, paint(lid, lidM)), materials: k.mats, view: { yaw: 18, pitch: 18 } };
  },

  snowball(c) {
    const k = kit();
    const snow = k.add({ color: c.base, rough: 0.85, tex: { kind: "grain", scale: 14, amount: 0.12 } });
    const ball = blend(0.14, sphere(0.7), move(sphere(0.3), [-0.56, 0.42, 0.06]), move(sphere(0.28), [0.2, 0.66, 0.02]), move(sphere(0.32), [0.58, -0.38, 0.04]), move(sphere(0.24), [-0.32, -0.6, 0.1]));
    return { solid: paint(ball, snow), materials: k.mats, view: { yaw: 14, pitch: 10 } };
  },

  calculator(c) {
    const k = kit();
    const body = k.add(gloss(c.base, 0.45, 0.3));
    const screen = k.add({ color: c.accent, rough: 0.2, coat: 0.6, emit: 0.3 });
    const keyM = k.add(gloss(c.light, 0.4, 0.4));
    const ink = k.add({ color: c.shade, rough: 0.5 });
    const shell = box(0.74, 0.94, 0.1, 0.1);
    const display = move(box(0.54, 0.22, 0.02, 0.02), [0, 0.54, 0.1]);
    const digits = move(box(0.26, 0.04, 0.01), [0.14, 0.54, 0.12]);
    const key = (x: number, y: number, h = 0.16) => move(box(0.16, h, 0.04, 0.05), [x, y, 0.1]);
    const keys = union(key(-0.38, 0.02), key(0, 0.02), key(-0.38, -0.42), key(0, -0.42));
    const big = key(0.4, -0.2, 0.38);
    return { solid: union(paint(shell, body), paint(display, screen), paint(digits, ink), paint(keys, keyM), paint(big, screen)), materials: k.mats, view: { yaw: 18, pitch: 18 } };
  },

  seeds(c) {
    const k = kit();
    const paper = k.add(matte(c.base, 0.75, 0.06));
    const crimp = k.add(matte(c.shade, 0.75, 0.06));
    const label = k.add(matte(c.light, 0.7, 0.03));
    const leaf = k.add(gloss(c.accent, 0.4, 0.4));
    const packet = zones(box(0.72, 0.92, 0.09, 0.06), (_x, y) => (y > 0.66 ? crimp : paper));
    const window = move(turn(cylinder(0.52, 0.02, 0.01), "x", 90), [0, -0.16, 0.09]);
    const soil = move(box(0.36, 0.1, 0.03, 0.04), [0, -0.46, 0.11]);
    const sprout = union(capsule([0, -0.44, 0.13], [0, -0.02, 0.13], 0.05), move(turn(ellipsoid(0.24, 0.1, 0.04), "z", 30), [-0.2, 0.08, 0.13]), move(turn(ellipsoid(0.24, 0.1, 0.04), "z", -30), [0.2, 0.14, 0.13]));
    return { solid: union(packet, paint(window, label), paint(soil, crimp), paint(sprout, leaf)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  tire(c) {
    const k = kit();
    const rubber = k.add({ color: c.base, rough: 0.8 });
    const groove = k.add({ color: c.shade, rough: 0.85 });
    const rim = k.add(metal(c.accent, 0.25));
    const hubM = k.add(metal(c.shade, 0.35));
    const tread = cut(torus(0.62, 0.32), around(move(box(0.08, 0.34, 0.05), [0.94, 0, 0]), 18), groove);
    const wheel = cut(move(cylinder(0.46, 0.18, 0.03), [0, 0, 0]), move(cylinder(0.32, 0.1), [0, 0.16, 0]), hubM);
    const nuts = around(move(cylinder(0.05, 0.1), [0.2, 0.2, 0]), 5);
    const hub = cylinder(0.1, 0.26, 0.02);
    const all = union(paint(tread, rubber), paint(wheel, rim), paint(union(nuts, hub), rim));
    return { solid: turn(all, "x", 90), materials: k.mats, view: { yaw: 24, pitch: 10 } };
  },

  train(c) {
    const k = kit();
    const paintM = k.add(gloss(c.base, 0.3, 0.6));
    const band = k.add(gloss(c.shade, 0.35, 0.5));
    const glass = k.add({ color: c.light, rough: 0.08, coat: 1, emit: 0.15 });
    const dark = k.add(gloss(c.accent, 0.5, 0.3));
    const lamp = k.add({ color: c.light, rough: 0.2, emit: 0.7 });
    const body = zones(move(box(0.7, 0.8, 0.62, 0.24), [0, 0.1, 0]), (_x, y) => (y > -0.12 && y < 0.02 ? band : paintM));
    const shield = move(box(0.52, 0.28, 0.03, 0.08), [0, 0.46, 0.61]);
    const lamps = union(move(sphere(0.1), [-0.4, -0.3, 0.6]), move(sphere(0.1), [0.4, -0.3, 0.6]));
    const bogie = move(box(0.52, 0.1, 0.5, 0.04), [0, -0.8, 0]);
    const rails = union(capsule([-0.42, -0.94, 0.9], [-0.42, -0.94, -0.6], 0.04), capsule([0.42, -0.94, 0.9], [0.42, -0.94, -0.6], 0.04));
    return { solid: union(body, paint(shield, glass), paint(lamps, lamp), paint(union(bogie, rails), dark)), materials: k.mats, view: { yaw: 22, pitch: 12 } };
  },

  locomotive(c) {
    const k = kit();
    const iron = k.add(gloss(c.base, 0.35, 0.5));
    const cabM = k.add(gloss(c.accent, 0.35, 0.5));
    const wheelM = k.add(metal(c.shade, 0.35));
    const lamp = k.add({ color: c.light, rough: 0.2, emit: 0.7 });
    const boiler = move(turn(cylinder(0.36, 0.58, 0.06), "z", 90), [-0.3, -0.06, 0]);
    const chimney = move(lathe(profile([[0, -0.3], [0.12, -0.3], [0.12, 0.08], [0.22, 0.22], [0.22, 0.3], [0, 0.3]])), [-0.64, 0.56, 0]);
    const dome = move(sphere(0.16), [-0.06, 0.3, 0]);
    const cab = cut(move(box(0.34, 0.56, 0.38, 0.04), [0.6, 0.18, 0]), move(box(0.18, 0.16, 0.5), [0.62, 0.46, 0]), lamp);
    const roof = move(box(0.42, 0.06, 0.44, 0.03), [0.6, 0.78, 0]);
    const wheels = union(...[-0.58, -0.04, 0.56].map((x) => move(turn(cylinder(0.26, 0.42, 0.03), "x", 90), [x, -0.66, 0])));
    const light = move(sphere(0.11), [-0.92, 0.06, 0]);
    return { solid: union(paint(union(boiler, chimney, dome, roof), iron), cab, paint(wheels, wheelM), paint(light, lamp)), materials: k.mats, view: { yaw: 26, pitch: 10 } };
  },

  glass(c) {
    const k = kit();
    const glassM = k.add({ color: c.base, rough: 0.08, coat: 1, emit: 0.06 });
    const juice = k.add({ color: c.accent, rough: 0.2, coat: 0.6, emit: 0.12 });
    const iceM = k.add({ color: c.light, rough: 0.1, coat: 1, emit: 0.15 });
    const body = lathe(profile([[0, -0.9], [0.5, -0.9], [0.64, 0.9], [0, 0.9]]));
    const cup = zones(inter(shell(body, 0.035), move(box(1, 0.9, 1), [0, -0.02, 0])), (_x, y) => (y < 0.28 ? juice : glassM));
    const drink = inter(inflate(body, -0.04), move(box(1, 0.6, 1), [0, -0.32, 0]));
    const ice = move(turn(box(0.14, 0.14, 0.14, 0.03), "y", 30), [-0.18, 0.3, 0.1]);
    const straw = capsule([0.14, 0.1, -0.06], [0.42, 1.12, -0.06], 0.045);
    return { solid: union(cup, paint(drink, juice), paint(ice, iceM), paint(straw, juice)), materials: k.mats, view: { yaw: 16, pitch: 18 } };
  },

  "energy-drink"(c) {
    const k = kit();
    const can = k.add(gloss(c.base, 0.3, 0.6));
    const tin = k.add(metal(c.light, 0.25));
    const boltM = k.add({ color: c.accent, rough: 0.3, coat: 0.5, emit: 0.3 });
    const bolt = poly2([g2(12.6, 5.8), g2(8.6, 12.8), g2(11.6, 12.8), g2(10.4, 18.4), g2(15.4, 10.8), g2(12.4, 10.8), g2(14.6, 5.8)]);
    const body = zones(cylinder(0.52, 0.86, 0.08), (x, y, z) => (y > 0.74 || y < -0.74 ? tin : z > 0 && bolt.d(x / 0.9, y) < 0 ? boltM : can));
    const tab = move(box(0.12, 0.02, 0.06, 0.02), [0, 0.88, 0.1]);
    return { solid: union(body, paint(tab, tin)), materials: k.mats, view: { yaw: 14, pitch: 14 } };
  },

  "water-gun"(c) {
    const k = kit();
    const plastic = k.add(gloss(c.base, 0.3, 0.6));
    const dark = k.add(gloss(c.shade, 0.35, 0.5));
    const tankM = k.add({ color: c.light, rough: 0.12, coat: 1, emit: 0.1 });
    const water = k.add({ color: c.accent, rough: 0.1, coat: 1, emit: 0.25 });
    const body = blend(0.08, capsule([-0.74, 0.1, 0], [0.44, 0.1, 0], 0.22), capsule([-0.46, 0, 0], [-0.64, -0.74, 0], 0.17));
    const nozzle = move(turn(cylinder(0.1, 0.18, 0.02), "z", 90), [0.62, 0.1, 0]);
    const trigger = capsule([-0.14, -0.14, 0], [-0.08, -0.4, 0], 0.05);
    const tank = move(sphere(0.34), [-0.1, 0.48, 0]);
    const cap = move(cylinder(0.09, 0.06, 0.02), [-0.1, 0.84, 0]);
    const drops = union(move(sphere(0.08), [0.96, 0.1, 0]), move(sphere(0.06), [0.9, 0.36, 0]));
    return { solid: union(paint(body, plastic), paint(union(nozzle, trigger, cap), dark), paint(tank, tankM), paint(drops, water)), materials: k.mats, view: { yaw: 18, pitch: 10 } };
  },

  "paint-roller"(c) {
    const k = kit();
    const nap = k.add({ color: c.base, rough: 0.8, tex: { kind: "grain", scale: 14, amount: 0.1 } });
    const steel = k.add(metal(c.accent, 0.3));
    const grip = k.add(gloss(c.shade, 0.4, 0.4));
    const roller = move(turn(cylinder(0.32, 0.72, 0.1), "z", 90), [-0.22, 0.62, 0]);
    const frame = union(capsule([0.5, 0.62, 0], [0.84, 0.62, 0], 0.04), capsule([0.84, 0.62, 0], [0.84, 0.1, 0], 0.04), capsule([0.84, 0.1, 0], [0.04, -0.06, 0], 0.04), capsule([0.04, -0.06, 0], [0.04, -0.3, 0], 0.05));
    const handle = capsule([0.04, -0.34, 0], [0.04, -0.94, 0], 0.13);
    return { solid: union(paint(roller, nap), paint(frame, steel), paint(handle, grip)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  remote(c) {
    const k = kit();
    const body = k.add(gloss(c.base, 0.4, 0.4));
    const keyM = k.add(gloss(c.light, 0.4, 0.4));
    const power = k.add({ color: c.accent, rough: 0.3, coat: 0.6, emit: 0.2 });
    const ink = k.add(gloss(c.shade, 0.4, 0.4));
    const shell = box(0.4, 0.94, 0.12, 0.2);
    const btn = (x: number, y: number, r: number) => move(turn(cylinder(r, 0.03, 0.02), "x", 90), [x, y, 0.12]);
    const pad = cut(btn(0, 0.12, 0.27), move(turn(cylinder(0.1, 0.1), "x", 90), [0, 0.12, 0.14]), ink);
    const keys = union(btn(-0.2, -0.32, 0.09), btn(0.2, -0.32, 0.09), btn(-0.2, -0.62, 0.09), btn(0.2, -0.62, 0.09));
    return { solid: union(paint(shell, body), paint(union(pad, keys), keyM), paint(btn(0, 0.62, 0.12), power)), materials: k.mats, view: { yaw: 18, pitch: 14 } };
  },

  canoe(c) {
    const k = kit();
    const wood = k.add({ color: c.base, rough: 0.6, tex: { kind: "stripes", scale: 16, amount: 0.1, axis: "y" } });
    const rimM = k.add(gloss(c.light, 0.5, 0.3));
    const paddleM = k.add(matte(c.accent, 0.6, 0.05));
    const hullS = ellipsoid(1.0, 0.36, 0.34);
    const hull = zones(inter(shell(hullS, 0.03), move(box(1.2, 0.5, 0.6), [0, -0.44, 0])), (_x, y) => (y > -0.03 ? rimM : wood));
    const seats = union(move(box(0.05, 0.02, 0.3), [-0.3, -0.04, 0]), move(box(0.05, 0.02, 0.3), [0.3, -0.04, 0]));
    const paddle = union(capsule([0.5, 0.94, 0.1], [-0.1, -0.24, 0.1], 0.035), move(turn(ellipsoid(0.1, 0.26, 0.03), "z", -27), [-0.24, -0.5, 0.12]));
    return { solid: union(hull, paint(seats, wood), paint(paddle, paddleM)), materials: k.mats, view: { yaw: 14, pitch: 24 } };
  },

  "sticky-note"(c) {
    const k = kit();
    const paper = k.add(matte(c.base, 0.7, 0.04));
    const top = k.add(matte(c.light, 0.7, 0.04));
    const fold = k.add(matte(c.shade, 0.7, 0.04));
    const ink = k.add({ color: c.accent, rough: 0.6 });
    const corner = poly2([[0.86, -0.34], [0.86, -0.86], [0.34, -0.86]]);
    const sheet = zones(extrude(cut2(rect2(0.86, 0.86, 0.04), corner), 0.05, 0.02), (_x, y) => (y > 0.52 ? top : paper));
    const flap = move(extrude(poly2([[0.86, -0.34], [0.34, -0.34], [0.34, -0.86]]), 0.03, 0.015), [0, 0, 0.06]);
    const lines = union(move(box(0.54, 0.035, 0.01), [0.04, 0.22, 0.05]), move(box(0.44, 0.035, 0.01), [-0.06, -0.12, 0.05]), move(box(0.24, 0.035, 0.01), [-0.26, -0.46, 0.05]));
    return { solid: union(sheet, paint(flap, fold), paint(lines, ink)), materials: k.mats, view: { yaw: 14, pitch: 14 } };
  },

  football(c) {
    const k = kit();
    const leather = k.add({ color: c.base, rough: 0.6, tex: { kind: "grain", scale: 16, amount: 0.12 } });
    const white = k.add(matte(c.accent, 0.5, 0.02));
    const ball = zones(ellipsoid(1.0, 0.56, 0.56), (x) => (Math.abs(Math.abs(x) - 0.66) < 0.06 ? white : leather));
    const seam = capsule([-0.3, 0, 0.54], [0.3, 0, 0.54], 0.03);
    const stitches = union(...[-0.2, 0, 0.2].map((x) => move(box(0.025, 0.1, 0.03, 0.01), [x, 0, 0.54])));
    return { solid: turn(union(ball, paint(union(seam, stitches), white)), "z", 45), materials: k.mats, view: { yaw: 10, pitch: 10 } };
  },

  bowl(c) {
    const k = kit();
    const glaze = k.add(gloss(c.base, 0.3, 0.6));
    const broth = k.add({ color: c.light, rough: 0.3, coat: 0.4 });
    const wood = k.add(matte(c.accent, 0.6, 0.05));
    const footM = k.add(gloss(c.shade, 0.35, 0.5));
    const shape = lathe(profile(smooth([[0, -0.62], [0.34, -0.62], [0.36, -0.54], [0.7, -0.3], [0.92, 0.12], [0.84, 0.12], [0.62, -0.26], [0, -0.4]], 3)));
    const bowl = zones(shape, (_x, y) => (y < -0.5 ? footM : y > -0.2 && y < -0.12 ? broth : glaze));
    const soup = move(cylinder(0.76, 0.02, 0.01), [0, 0, 0]);
    const sticks = union(capsule([0.1, 0.02, 0.12], [0.86, 0.9, -0.1], 0.035), capsule([0.2, 0.02, 0.2], [0.98, 0.78, 0.02], 0.035));
    return { solid: union(bowl, paint(soup, broth), paint(sticks, wood)), materials: k.mats, view: { yaw: 16, pitch: 24 } };
  },

  kettlebell(c) {
    const k = kit();
    const iron = k.add(gloss(c.base, 0.45, 0.3));
    const label = k.add({ color: c.accent, rough: 0.4, coat: 0.3 });
    const handle = move(turn(torus(0.36, 0.11), "x", 90), [0, 0.5, 0]);
    const body = zones(move(sphere(0.66), [0, -0.24, 0]), (x, y, z) => (z > 0.3 && Math.abs(x) < 0.2 && Math.abs(y + 0.24) < 0.12 ? label : iron));
    return { solid: union(paint(handle, iron), body), materials: k.mats, view: { yaw: 16, pitch: 10 } };
  },

  "satellite-dish"(c) {
    const k = kit();
    const white = k.add(gloss(c.base, 0.35, 0.5));
    const steel = k.add(metal(c.shade, 0.35));
    const feedM = k.add(gloss(c.accent, 0.3, 0.6));
    const cap = move(inter(shell(sphere(1), 0.035), move(box(1.2, 1.2, 0.2), [0, 0, -0.82])), [0, 0, 0.8]);
    const arm = capsule([0, 0, -0.18], [0, 0, 0.36], 0.03);
    const feed = move(sphere(0.09), [0, 0, 0.42]);
    const dish = move(turn(turn(union(paint(cap, white), paint(arm, steel), paint(feed, feedM)), "x", -32), "y", -28), [-0.08, 0.2, 0]);
    const post = capsule([0.1, 0.0, -0.1], [0.12, -0.78, -0.1], 0.06);
    const foot = move(box(0.42, 0.06, 0.26, 0.04), [0.12, -0.84, -0.1]);
    return { solid: union(dish, paint(union(post, foot), steel)), materials: k.mats, view: { yaw: 12, pitch: 12 } };
  },

  "tennis-ball"(c) {
    const k = kit();
    const felt = k.add({ color: c.base, rough: 0.9, tex: { kind: "grain", scale: 18, amount: 0.12 } });
    const seam = k.add(matte(c.accent, 0.6, 0.02));
    const ball = zones(sphere(0.9), (x, _y, z) => (Math.abs(x - 0.55 * z + 0.62) < 0.05 || Math.abs(x + 0.55 * z - 0.62) < 0.05 ? seam : felt));
    return { solid: ball, materials: k.mats, view: { yaw: 10, pitch: 10 } };
  },

  screw(c) {
    const k = kit();
    const steel = k.add(metal(c.base, 0.25));
    const dark = k.add(metal(c.shade, 0.35));
    const head = cut(move(lathe(profile(smooth([[0, 0.5], [0.5, 0.5], [0.66, 0.6], [0.6, 0.8], [0, 0.86]], 3))), [0, 0.12, 0]), move(box(0.08, 0.16, 0.8), [0, 0.98, 0]), dark);
    const shank = move(cylinder(0.24, 0.5), [0, 0.12, 0]);
    const tip = move(lathe(profile([[0, -0.36], [0.24, 0.02], [0, 0.02]])), [0, -0.38, 0]);
    const threads = union(...[0.42, 0.18, -0.06, -0.3, -0.5].map((y) => move(turn(torus(0.25, 0.06), "z", 10), [0, y, 0])));
    return { solid: union(paint(union(shank, tip, threads), steel), head), materials: k.mats, view: { yaw: 16, pitch: 18 } };
  },

  boomerang(c) {
    const k = kit();
    const wood = k.add({ color: c.base, rough: 0.55, coat: 0.2, tex: { kind: "stripes", scale: 14, amount: 0.08 } });
    const stripe = k.add(gloss(c.accent, 0.4, 0.4));
    const outline = poly2([g2(3.6, 5), g2(6.2, 3.2), g2(20.2, 5.6), g2(20.8, 8.6), g2(19.2, 10), g2(10.4, 9.2), g2(9.2, 10.4), g2(10, 19.2), g2(8.6, 20.8), g2(5.6, 20.2), g2(3.2, 6.2)]);
    const [p, q] = [g2(16, 7.4), g2(7.4, 16)];
    const body = zones(sweep(offset2(outline, 0.06), bevel(0.05, 0.6, 0.12)), (x, y) => (Math.abs(x - p[0]) < 0.07 || Math.abs(y - q[1]) < 0.07 ? stripe : wood));
    return { solid: body, materials: k.mats, view: { yaw: 14, pitch: 22 } };
  },

  toilet(c) {
    const k = kit();
    const china = k.add(gloss(c.base, 0.2, 0.8));
    const seatM = k.add(gloss(c.shade, 0.3, 0.6));
    const water = k.add({ color: c.accent, rough: 0.08, coat: 1, emit: 0.15 });
    const tank = move(box(0.6, 0.34, 0.22, 0.08), [0, 0.6, -0.34]);
    const bowl = move(inter(ellipsoid(0.62, 0.52, 0.56), move(box(1, 0.6, 1), [0, -0.6, 0])), [0, 0.04, 0.12]);
    const seat = move(cut(ellipsoid(0.68, 0.07, 0.62), ellipsoid(0.46, 0.2, 0.42)), [0, 0.08, 0.12]);
    const pool = move(ellipsoid(0.46, 0.03, 0.42), [0, 0.02, 0.12]);
    const stand = move(box(0.26, 0.3, 0.26, 0.06), [0, -0.64, 0.08]);
    const flush = move(box(0.1, 0.03, 0.03, 0.02), [-0.36, 0.74, -0.1]);
    return { solid: union(paint(union(tank, bowl, stand), china), paint(seat, seatM), paint(pool, water), paint(flush, water)), materials: k.mats, view: { yaw: 22, pitch: 20 } };
  },

  galaxy(c) {
    const k = kit();
    const arms = k.add({ color: c.base, rough: 0.3, coat: 0.4, emit: 0.35 });
    const core = k.add({ color: c.light, rough: 0.2, emit: 0.8 });
    const space = k.add({ color: c.shade, rough: 0.4, coat: 0.3 });
    const star = k.add({ color: c.accent, rough: 0.2, emit: 0.7 });
    const arm = (a0: number) => {
      const at = (t: number, side: number) => {
        const a = ((a0 + 250 * t) * Math.PI) / 180;
        const r = 1.6 + 7.4 * t + side * (1.9 * (1 - t) + 0.35);
        return g2(12 + r * Math.cos(a), 12 + r * Math.sin(a));
      };
      return poly2([...Array.from({ length: 29 }, (_x, i) => at(i / 28, 1)), ...Array.from({ length: 29 }, (_x, i) => at(1 - i / 28, -1))]);
    };
    const g3 = (x: number, y: number, z: number): [number, number, number] => [...g2(x, y), z];
    const disc = turn(cylinder(0.94, 0.03, 0.02), "x", 90);
    const spiral = move(extrude(union2(arm(200), arm(20)), 0.04, 0.02), [0, 0, 0.04]);
    const bulge = ellipsoid(0.32, 0.32, 0.18);
    const stars = union(move(sphere(0.07), g3(6.4, 16.6, 0.08)), move(sphere(0.06), g3(17.4, 6.4, 0.08)), move(sphere(0.04), g3(16.6, 16.4, 0.08)));
    return { solid: union(paint(disc, space), paint(spiral, arms), paint(bulge, core), paint(stars, star)), materials: k.mats, view: { yaw: 10, pitch: 24 } };
  },
};

/** Hand-built 3D models of the content icons, by icon name. */
export const ICON_MODELS: Readonly<Record<string, Build>> = MODELS;

// ---- extrusion: any icon's 2D drawing as a bevelled slab ----

/** Thickness, bevel and view of extruded drawings: seen a little from the right and below, so the bevel shows. */
const SLAB_DEPTH = 0.16;
const SLAB_BEVEL = 0.1;
export const SLAB_VIEW: View = { yaw: 16, pitch: -14 };

/** One layer's shape on the model plane (exact distances from `shapeSdf`, in model units). */
function layerShape(l: IconLayer): Shape2 {
  const s = l.shape;
  const [x0, y0, x1, y1] = shapeBounds(s);
  let out: Shape2 = { d: (x, y) => -shapeSdf(s, 12 + x * 10, 12 - y * 10) / 10, lo: [(x0 - 12) / 10, (12 - y1) / 10], hi: [(x1 - 12) / 10, (12 - y0) / 10] };
  if (l.round) out = offset2(out, l.round / 10);
  if (l.half !== undefined) {
    const [cx, cy] = shapeCenter(s);
    const t = (l.half * Math.PI) / 180;
    const [mx, my] = g2(cx, cy);
    const dx = Math.cos(t);
    const dy = -Math.sin(t);
    out = inter2(out, { d: (x, y) => -((x - mx) * dx + (y - my) * dy), lo: [-1e3, -1e3], hi: [1e3, 1e3] });
  }
  return out;
}

/**
 * An icon's 2D drawing as a bevelled slab: knocks cut through, each part coloured by its role (system icons in one
 * ink, under the neutral studio so a white ink stays tintable grey).
 */
export function extrudedScene(def: IconDef, ink: string, colors?: Partial<IconColors>): Scene {
  const layers = (def.raster ?? def.layers).filter((l) => !l.tone).map((l) => ({ role: l.role, shape: layerShape(l) }));
  let outline: Shape2 | undefined;
  for (const l of layers) {
    if (l.role === "knock") outline = outline ? cut2(outline, l.shape) : outline;
    else outline = outline ? union2(outline, l.shape) : l.shape;
  }
  if (!outline) throw new Error(`icon ${def.name} has nothing to extrude`);
  const k = kit();
  const byRole = new Map<IconRole, number>();
  for (const l of layers) {
    if (l.role === "knock" || byRole.has(l.role)) continue;
    const color = iconRoleColor(def, l.role, colors, ink);
    byRole.set(l.role, k.add(def.kind === "system" ? { color, rough: 0.38, coat: 0.35 } : gloss(color, 0.4, 0.4)));
  }
  const first = byRole.values().next().value ?? 0;
  const solid = zones(extrude(outline, SLAB_DEPTH, SLAB_BEVEL), (x, y) => {
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i]!;
      if (l.role === "knock") continue;
      if (l.shape.d(x, y) < 0.01) return byRole.get(l.role) ?? first;
    }
    return first;
  });
  return { solid, materials: k.mats, view: SLAB_VIEW, neutral: def.kind === "system" };
}

/** The scene an icon renders as in the `render` finish: its 3D model, or its drawing extruded. */
export function iconScene(def: IconDef, ink: string, colors?: Partial<IconColors>): Scene {
  const build = def.kind === "content" ? MODELS[def.name] : undefined;
  if (build && def.colors) return build({ ...def.colors, ...(colors ?? {}) });
  return extrudedScene(def, ink, colors);
}
