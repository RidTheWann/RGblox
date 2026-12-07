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
