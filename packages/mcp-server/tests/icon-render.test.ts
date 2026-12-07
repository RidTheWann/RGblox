import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderCell } from "../src/core/icon-atlas.ts";
import { lookMetrics } from "../src/core/icon-look.ts";
import { RENDER_FILL, renderScene, type Scene } from "../src/core/icon-render.ts";
import { ICON_MODELS, iconScene } from "../src/core/icon-models.ts";
import { CONTENT_ICON_NAMES, ICONS, SYSTEM_ICON_NAMES } from "../src/core/icons.ts";
import { blurMask, circleContour, dilateMask, fillContours, newImage, paintMask, type Image } from "../src/core/raster.ts";
import {
  blend,
  box,
  capsule,
  circle2,
  cut,
  cylinder,
  ellipsoid,
  extrude,
  inflate,
  inter,
  lathe,
  mirrorX,
  mirrorZ,
  move,
  paint,
  poly2,
  rect2,
  around,
  scale,
  seg2,
  sphere,
  sweep,
  hull,
  zones,
  torus,
  turn,
  union,
  type Solid,
} from "../src/core/sdf3.ts";

// The `render` finish (ADR-019): icons as 3D solids described by signed distances, ray-marched offline.

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

/** Every point the solid claims as inside (d < 0) lies within its bounds. */
function boundsHold(s: Solid, span = 4, step = 0.25): void {
  for (let x = -span; x <= span; x += step) {
    for (let y = -span; y <= span; y += step) {
      for (let z = -span; z <= span; z += step) {
        if (s.d(x, y, z) >= 0) continue;
        assert.ok(x >= s.lo[0] - 1e-9 && x <= s.hi[0] + 1e-9 && y >= s.lo[1] - 1e-9 && y <= s.hi[1] + 1e-9 && z >= s.lo[2] - 1e-9 && z <= s.hi[2] + 1e-9, `(${x}, ${y}, ${z}) is inside but out of bounds`);
      }
    }
  }
}

describe("3D signed distances (sdf3)", () => {
  it("measures exact distances to the primitives, negative inside", () => {
    near(sphere(1).d(3, 0, 0), 2);
    near(sphere(1).d(0, 0, 0), -1);
    near(box(1, 2, 3).d(4, 0, 0), 3);
    near(box(1, 2, 3).d(0, 0, 0), -1);
    near(box(1, 1, 1).d(2, 2, 1), Math.SQRT2);
    near(box(1, 1, 1, 0.5).d(0, 3, 0), 2, 1e-9);
    near(cylinder(1, 2).d(3, 0, 0), 2);
    near(cylinder(1, 2).d(0, 5, 0), 3);
    near(torus(2, 0.5).d(2, 0, 0), -0.5);
    near(torus(2, 0.5).d(0, 0, 0), 1.5);
    near(capsule([0, -1, 0], [0, 1, 0], 0.5).d(0, 3, 0), 1.5);
    near(capsule([0, -1, 0], [0, 1, 0], 0.5).d(2, 0, 0), 1.5);
  });

  it("keeps the ellipsoid a safe bound: never more than the true distance along its axes", () => {
    const e = ellipsoid(2, 1, 1);
    assert.ok(e.d(3, 0, 0) <= 1 + 1e-9 && e.d(3, 0, 0) > 0.5);
    assert.ok(e.d(0, 2, 0) <= 1 + 1e-9 && e.d(0, 2, 0) > 0.5);
    assert.ok(e.d(0, 0, 0) < 0);
  });

  it("draws 2D shapes with exact distances, negative inside", () => {
    near(circle2(1).d(3, 0), 2);
    near(rect2(1, 2).d(0, 4), 2);
    near(rect2(1, 1, 0.5).d(3, 0), 2);
    near(seg2([0, 0], [2, 0], 1).d(1, 2), 1.5);
    const tri = poly2([[0, 0], [2, 0], [0, 2]]);
    assert.ok(tri.d(0.5, 0.5) < 0);
    near(tri.d(-1, 0.5), 1);
    near(tri.d(1, -3), 3);
  });

  it("lathes a profile around the y axis: a lathed rectangle is a cylinder", () => {
    const disc = lathe(rect2(1, 2));
    const cyl = cylinder(1, 2);
    for (const [x, y, z] of [[3, 0, 0], [0, 5, 0], [0.5, 0.5, 0.2], [2, 3, -1]] as const) near(disc.d(x, y, z), cyl.d(x, y, z), 1e-9);
  });

  it("extrudes a 2D shape along z, with rounded edges when asked", () => {
    const slab = extrude(rect2(1, 1), 0.5);
    near(slab.d(0, 0, 2), 1.5);
    near(slab.d(3, 0, 0), 2);
    const soft = extrude(rect2(1, 1), 0.5, 0.25);
    near(soft.d(0, 0, 2), 1.5, 1e-9);
    assert.ok(soft.d(1, 1, 0.5) > 0, "corners are rounded off");
  });

  it("combines solids: union is the nearer, cut removes, intersection keeps the overlap, blend fills the crease", () => {
    const a = move(sphere(1), [-1, 0, 0]);
    const b = move(sphere(1), [1, 0, 0]);
    near(union(a, b).d(0, 3, 0), Math.hypot(1, 3) - 1);
    assert.ok(cut(sphere(1), sphere(0.5)).d(0, 0, 0) > 0, "the hole is outside");
    const lens = inter(move(sphere(1.5), [-1, 0, 0]), move(sphere(1.5), [1, 0, 0]));
    near(lens.d(0, 0, 0), -0.5);
    near(lens.d(-1.5, 0, 0), 1);
    assert.ok(blend(0.5, a, b).d(0, 1, 0) < union(a, b).d(0, 1, 0), "blend fills the crease between the spheres");
    near(inflate(box(1, 1, 1), 0.5).d(3, 0, 0), 1.5);
  });

  it("moves, turns, scales and mirrors without breaking distances", () => {
    near(move(sphere(1), [0, 2, 0]).d(0, 5, 0), 2);
    // A long box along x, turned 90 degrees about z, lies along y.
    const turned = turn(box(3, 0.5, 0.5), "z", 90);
    near(turned.d(0, 4, 0), 1, 1e-9);
    near(turned.d(4, 0, 0), 3.5, 1e-9);
    near(scale(sphere(1), 2).d(5, 0, 0), 3);
    const twins = mirrorX(move(sphere(0.5), [2, 0, 0]));
    near(twins.d(-2, 0, 0), -0.5);
    near(twins.d(2, 0, 0), -0.5);
    const pair = mirrorZ(move(sphere(0.5), [0, 0, 2]));
    near(pair.d(0, 0, -2), -0.5);
    near(pair.d(0, 0, 2), -0.5);
  });

  it("repeats a solid around the y axis", () => {
    const spokes = around(move(sphere(0.3), [2, 0, 0]), 4);
    for (const [x, z] of [[2, 0], [0, 2], [-2, 0], [0, -2]] as const) near(spokes.d(x, 0, z), -0.3, 1e-9);
    assert.ok(spokes.d(Math.SQRT2, 0, Math.SQRT2) > 0, "nothing between the copies");
  });

  it("bounds every solid tightly enough to hold all its inside points", () => {
    boundsHold(sphere(1.5));
    boundsHold(turn(box(2, 0.5, 0.5, 0.1), "y", 30));
    boundsHold(torus(2, 0.5));
    boundsHold(lathe(poly2([[0, -1], [1.5, -1], [0.5, 1], [0, 1]])));
    boundsHold(extrude(seg2([-2, 0], [2, 1], 0.6), 0.4, 0.1));
    boundsHold(blend(0.6, move(sphere(1), [-1, 0, 0]), move(sphere(1), [1.2, 0.3, 0])));
    boundsHold(around(move(sphere(0.4), [2, 0, 0]), 5));
    boundsHold(mirrorX(move(box(0.5, 0.5, 0.5), [1.5, 0, 0])));
  });

  it("sweeps a cross-section along a 2D outline: a slab section is the plain extrusion, a roof section makes ridges", () => {
    const slab = sweep(rect2(1, 1), rect2(10, 0.5, 0, -10, 0));
    const plain = extrude(rect2(1, 1), 0.5);
    for (const [x, y, z] of [[0, 0, 2], [3, 0, 0], [0.2, 0.3, 0.1], [2, 2, 1]] as const) near(slab.d(x, y, z), plain.d(x, y, z), 1e-9);
    // Half-thickness grows 1:1 with the distance inside, up to 0.5: thin at the rim, full in the middle.
    const roof = sweep(rect2(1, 1), poly2([[0, 0], [-0.5, 0.5], [-20, 0.5], [-20, -0.5], [-0.5, -0.5]]));
    assert.ok(roof.d(0.9, 0, 0.3) > 0 && roof.d(0, 0, 0.45) < 0, "thin near the rim, full thickness inside");
    boundsHold(roof);
  });

  it("builds convex solids from planes: six planes make a box", () => {
    const cube = hull([[1, 0, 0, 1], [-1, 0, 0, 1], [0, 1, 0, 1], [0, -1, 0, 1], [0, 0, 1, 1], [0, 0, -1, 1]]);
    near(cube.d(3, 0, 0), 2);
    near(cube.d(0, 0, 0), -1);
    boundsHold(cube);
  });

  it("paints regions of one solid by position", () => {
    const egg = zones(sphere(1), (_x, y) => (y > 0 ? 1 : 2));
    assert.equal(egg.m(0, 1, 0), 1);
    assert.equal(egg.m(0, -1, 0), 2);
    near(egg.d(0, 3, 0), 2);
  });

  it("reports the material of the surface nearest the point", () => {
    const s = union(paint(move(sphere(1), [-2, 0, 0]), 1), paint(move(sphere(1), [2, 0, 0]), 2));
    assert.equal(s.m(-2.5, 0, 0), 1);
    assert.equal(s.m(2.5, 0, 0), 2);
    const holed = cut(paint(sphere(1), 3), sphere(0.5), 4);
    assert.equal(holed.m(0.5, 0, 0), 4, "the cut face takes the cut's material");
    assert.equal(holed.m(1, 0, 0), 3);
  });
});

/** A disc of colour `rgb` (0..1), radius r, centred at (cx, cy) on a transparent `size` canvas. */
function disc(size: number, r: number, rgb: [number, number, number] = [0.5, 0.5, 0.5], cx = size / 2, cy = size / 2): Image {
  const img = newImage(size, size);
  paintMask(img, fillContours(size, size, [circleContour(cx, cy, r, 96)]), { r: rgb[0], g: rgb[1], b: rgb[2], a: 1 });
  return img;
}

describe("look metrics (icon-look)", () => {
  it("measures the subject's long side and how far it sits off centre", () => {
    const m = lookMetrics(disc(200, 76));
    near(m.longSide, 0.76, 0.011);
    near(m.offset[0], 0, 0.006);
    near(m.offset[1], 0, 0.006);
    const off = lookMetrics(disc(200, 40, [0.5, 0.5, 0.5], 80, 120));
    near(off.offset[0], -0.1, 0.006);
    near(off.offset[1], 0.1, 0.006);
  });

  it("counts about one anti-aliased pixel per edge pixel on a crisp edge, and no halo", () => {
    const m = lookMetrics(disc(200, 76, [0.5, 0.5, 0.5]));
    assert.ok(m.edge > 0.7 && m.edge < 1.3, `edge ${m.edge}`);
    assert.equal(m.halo, 0);
    const glow = disc(200, 60, [0.5, 0.5, 0.5]);
    paintMask(glow, blurMask(dilateMask(fillContours(200, 200, [circleContour(100, 100, 60, 96)]), 6), 6), { r: 1, g: 1, b: 1, a: 0.3 });
    assert.ok(lookMetrics(glow).halo > 0.01, "a glow reaches past 6 px");
  });

  it("tells an outlined icon from one without outline by its outer ring", () => {
    const plain = lookMetrics(disc(200, 76, [0.55, 0.55, 0.55]));
    near(plain.ring, 1, 0.05);
    assert.equal(plain.ringDark, 0);
    const outlined = disc(200, 76, [0.1, 0.1, 0.25]);
    paintMask(outlined, fillContours(200, 200, [circleContour(100, 100, 71, 96)]), { r: 0.55, g: 0.55, b: 0.55, a: 1 });
    const m = lookMetrics(outlined);
    assert.ok(m.ring < 0.6, `ring ${m.ring}`);
    assert.ok(m.ringDark > 0.16, `dark ${m.ringDark}`);
  });

  it("measures saturation, luminance spread and small white speculars in the upper half", () => {
    near(lookMetrics(disc(200, 76, [0.9, 0.1, 0.1])).sat, 0.889, 0.01);
    near(lookMetrics(disc(200, 76, [0.5, 0.5, 0.5])).sat, 0, 1e-9);
    near(lookMetrics(disc(200, 76, [0.5, 0.5, 0.5])).lumStd, 0, 1e-9);
    const shiny = disc(200, 76, [0.3, 0.4, 0.8]);
    paintMask(shiny, fillContours(200, 200, [circleContour(80, 60, 4, 32)]), { r: 1, g: 1, b: 1, a: 1 });
    const m = lookMetrics(shiny);
    assert.ok(m.specular > 0 && m.specular < 0.01, `specular ${m.specular}`);
    assert.ok(m.specularY !== undefined && m.specularY < 0.5, `specular at ${m.specularY}`);
    assert.ok(m.lumStd > 0.02);
  });

  it("finds where the light comes from: brighter upper left reads as about 135 degrees", () => {
    const size = 200;
    const img = newImage(size, size);
    const m = fillContours(size, size, [circleContour(100, 100, 76, 96)]);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const a = m.a[y * size + x]!;
        const v = 0.5 + ((100 - x) + (100 - y)) / 400;
        img.px.set([v * a, v * a, v * a, a], (y * size + x) * 4);
      }
    }
    const from = lookMetrics(img).lightFrom!;
    assert.ok(from > 125 && from < 145, `light from ${from}`);
  });
});

/** Straight (not premultiplied) RGBA of one pixel. */
function rgbaAt(img: Image, x: number, y: number): [number, number, number, number] {
  const i = (y * img.w + x) * 4;
  const a = img.px[i + 3]!;
  return a > 0 ? [img.px[i]! / a, img.px[i + 1]! / a, img.px[i + 2]! / a, a] : [0, 0, 0, 0];
}

const GREY = { color: "#9A9A9A", rough: 0.55 };

describe("offline 3D render (icon-render)", () => {
  const ball: Scene = { solid: sphere(1), materials: [GREY] };

  it("draws a transparent cut-out: clear corners, opaque middle, nothing past the subject", () => {
    const img = renderScene(ball, 64);
    assert.equal(rgbaAt(img, 0, 0)[3], 0);
    assert.equal(rgbaAt(img, 63, 63)[3], 0);
    assert.equal(rgbaAt(img, 32, 32)[3], 1);
    assert.equal(lookMetrics(img).halo, 0);
  });

  it("frames any subject to the same share of the cell, centred, wherever and however large it was modelled", () => {
    for (const s of [sphere(1), move(box(4, 1, 1), [9, -3, 2]), turn(move(cylinder(0.2, 3), [1, 1, 1]), "z", 30)]) {
      const m = lookMetrics(renderScene({ solid: s, materials: [GREY] }, 128));
      near(m.longSide, RENDER_FILL, 0.02);
      near(m.offset[0], 0, 0.012);
      near(m.offset[1], 0, 0.012);
    }
  });

  it("lights from the upper left, with no dark outline round the edge", () => {
    const m = lookMetrics(renderScene(ball, 128));
    assert.ok(m.lightFrom! > 100 && m.lightFrom! < 170, `light from ${m.lightFrom}`);
    assert.ok(m.ring >= 0.6 && m.ring <= 1.2, `ring ${m.ring}`);
    assert.ok(m.ringDark <= 0.16, `dark ring ${m.ringDark}`);
  });

  it("softens edges like the measured references: 1.4 to 1.8 px of anti-aliasing at 512", () => {
    const e = lookMetrics(renderScene({ solid: turn(box(1, 0.7, 0.5, 0.05), "y", 20), materials: [GREY] }, 512)).edge;
    assert.ok(e >= 1.4 && e <= 1.8, `edge ${e}`);
  });

  it("renders the same pixels every time", () => {
    const a = renderScene({ solid: union(sphere(1), move(box(0.5, 0.5, 0.5), [1, 0, 0])), materials: [GREY] }, 64);
    const b = renderScene({ solid: union(sphere(1), move(box(0.5, 0.5, 0.5), [1, 0, 0])), materials: [GREY] }, 64);
    assert.deepEqual(a.px, b.px);
  });

  it("keeps holes see-through: a ring seen face on shows the background in its middle", () => {
    const ring: Scene = { solid: turn(torus(1, 0.3), "x", 90), materials: [GREY], view: { yaw: 0, pitch: 0 } };
    const img = renderScene(ring, 64);
    assert.equal(rgbaAt(img, 32, 32)[3], 0);
  });

  it("colours each surface by its material", () => {
    const pair: Scene = {
      solid: union(paint(move(sphere(1), [-1.2, 0, 0]), 0), paint(move(sphere(1), [1.2, 0, 0]), 1)),
      materials: [{ color: "#D03030", rough: 0.6 }, { color: "#3050D0", rough: 0.6 }],
      view: { yaw: 0, pitch: 0 },
    };
    const img = renderScene(pair, 128);
    const [lr, , lb] = rgbaAt(img, 40, 64);
    const [rr, , rb] = rgbaAt(img, 88, 64);
    assert.ok(lr > lb && rb > rr, `left ${lr}/${lb}, right ${rr}/${rb}`);
  });

  it("mixes a texture's second colour into the base: spots on an egg", () => {
    const img = renderScene({ solid: sphere(1), materials: [{ color: "#F4EBDA", tex: { kind: "spots", scale: 3, amount: 1, color: "#2F9F3A" } }] }, 96);
    let green = 0;
    for (let y = 0; y < 96; y++) {
      for (let x = 0; x < 96; x++) {
        const [r, g, b, a] = rgbaAt(img, x, y);
        if (a > 0.99 && g > r + 0.15 && g > b + 0.15) green++;
      }
    }
    assert.ok(green > 50, `${green} green pixels`);
  });

  it("keeps a white subject pure grey under the neutral studio, so ImageColor3 can tint it", () => {
    const img = renderScene({ solid: union(sphere(1), move(box(0.6, 0.6, 0.6, 0.1), [0.9, 0.4, 0.3])), materials: [{ color: "#FFFFFF", rough: 0.4 }], neutral: true }, 64);
    for (let i = 0; i < 64 * 64; i++) {
      if (img.px[i * 4 + 3]! <= 0) continue;
      assert.ok(Math.abs(img.px[i * 4]! - img.px[i * 4 + 1]!) < 1e-9 && Math.abs(img.px[i * 4 + 1]! - img.px[i * 4 + 2]!) < 1e-9, `pixel ${i} is tinted`);
    }
  });

  it("lets emissive materials glow in the shade, and metals mirror the studio", () => {
    const lamp = (emit: number) => rgbaAt(renderScene({ solid: sphere(1), materials: [{ color: "#FF8040", emit }] }, 64), 44, 46)[0];
    assert.ok(lamp(1) > lamp(0) + 0.1, "the emissive sphere is brighter on its shaded side");
    const metal = renderScene({ solid: sphere(1), materials: [{ color: "#E0B040", metal: 1, rough: 0.3 }] }, 64);
    const top = rgbaAt(metal, 32, 16);
    const bottom = rgbaAt(metal, 32, 50);
    assert.ok(top[0] + top[1] > bottom[0] + bottom[1], "the metal is brighter where it faces the bright studio top");
  });
});

/** Mean straight colour of opaque pixels. */
function meanColor(img: Image): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < img.w * img.h; i++) {
    const a = img.px[i * 4 + 3]!;
    if (a < 0.99) continue;
    r += img.px[i * 4]! / a;
    g += img.px[i * 4 + 1]! / a;
    b += img.px[i * 4 + 2]! / a;
    n++;
  }
  return [r / n, g / n, b / n];
}

describe("3D icon models (icon-models)", () => {
  it("has a hand-built model for every content icon and none for system icons", () => {
    assert.deepEqual(Object.keys(ICON_MODELS).sort(), [...CONTENT_ICON_NAMES].sort());
  });

  it("takes model colours from the icon's palette, so colour overrides recolour the model", () => {
    const gold = meanColor(renderScene(iconScene(ICONS.coin!, "#FFFFFF"), 64));
    const silver = meanColor(renderScene(iconScene(ICONS.coin!, "#FFFFFF", { base: "#C0C6CC" }), 64));
    assert.ok(gold[0] - gold[2] > 0.25, `gold coin ${gold}`);
    assert.ok(Math.abs(silver[0] - silver[2]) < 0.1, `silver coin ${silver}`);
  });

  it("keeps every content model in the measured look bands: framed, centred, no halo, no bright or dark rim", () => {
    const rows = CONTENT_ICON_NAMES.map((name) => ({ name, m: lookMetrics(renderScene(iconScene(ICONS[name]!, "#FFFFFF"), 96)) }));
    for (const { name, m } of rows) {
      assert.ok(m.longSide >= 0.72 && m.longSide <= 0.8, `${name} long side ${m.longSide}`);
      assert.ok(Math.abs(m.offset[0]) <= 0.02 && Math.abs(m.offset[1]) <= 0.02, `${name} offset ${m.offset}`);
      assert.equal(m.halo, 0, `${name} halo`);
      if (!Number.isNaN(m.ring)) assert.ok(m.ring <= 1.3, `${name} outer ring ${m.ring}`);
      assert.ok(m.ringDark <= 0.2, `${name} dark ring ${m.ringDark}`);
    }
    // As a set, like the references: shaded (luminance spread 0.11-0.18), no outline, highlights in the upper half.
    const median = (v: Array<number | undefined>) => {
      const s = v.filter((x): x is number => x !== undefined && Number.isFinite(x)).sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)]!;
    };
    const spread = median(rows.map((r) => r.m.lumStd));
    assert.ok(spread >= 0.11 && spread <= 0.18, `median luminance spread ${spread}`);
    const ring = median(rows.map((r) => r.m.ring));
    assert.ok(ring >= 0.6 && ring <= 1.2, `median outer ring ${ring}`);
    const high = median(rows.map((r) => r.m.specularY));
    assert.ok(high < 0.5, `median highlight height ${high}`);
  });

  it("draws the potion as coloured liquid under tinted glass: under 1 % near-white, like the references (ADR-024)", () => {
    // The pale glass of the first model read as a milky flask: 37 % of it near-white.
    const m = lookMetrics(renderScene(iconScene(ICONS.potion!, "#FFFFFF"), 96));
    assert.ok(m.specular < 0.01, `potion near-white share ${m.specular}`);
  });

  it("keeps the sword's drawing: as full as the drawing and pointing the same way (ADR-024)", () => {
    const shape = (img: Image) => {
      const s = img.w;
      let x0 = s;
      let y0 = s;
      let x1 = -1;
      let y1 = -1;
      let n = 0;
      let mx = 0;
      let my = 0;
      const solid = (i: number) => img.px[i * 4 + 3]! >= 0.5;
      for (let i = 0; i < s * s; i++) {
        if (!solid(i)) continue;
        const x = i % s;
        const y = Math.floor(i / s);
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        n++;
        mx += x;
        my += y;
      }
      mx /= n;
      my /= n;
      let xy = 0;
      for (let i = 0; i < s * s; i++) if (solid(i)) xy += ((i % s) - mx) * -(Math.floor(i / s) - my);
      const long = Math.max(x1 - x0 + 1, y1 - y0 + 1);
      // Fill: solid share of the square on the long side. Lean: + when the long axis runs up to the right.
      return { fill: n / (long * long), lean: Math.sign(xy) };
    };
    const drawing = shape(renderCell(ICONS.sword!, 96, "flat", "#FFFFFF"));
    const model = shape(renderScene(iconScene(ICONS.sword!, "#FFFFFF"), 96));
    assert.ok(model.fill >= 0.9 * drawing.fill, `sword model fill ${model.fill} against the drawing's ${drawing.fill}`);
    assert.equal(model.lean, drawing.lean, "the model's blade points where the drawing's does");
  });

  it("measures the sword's edges like any 45-degree edge: the edge metric grows with the angle, not the softness (ADR-024)", () => {
    const bar = (roll: number) => lookMetrics(renderScene({ solid: box(1, 0.2, 0.1, 0.02), materials: [GREY], view: { yaw: 0, pitch: 0, roll } }, 96)).edge;
    const level = bar(0);
    const diagonal = bar(45);
    // The same bar, the same filter: a level edge reads about 1 px, a 45-degree one about 2.1 px.
    assert.ok(diagonal > level + 0.5, `level ${level}, diagonal ${diagonal}`);
    const sword = lookMetrics(renderScene(iconScene(ICONS.sword!, "#FFFFFF"), 96)).edge;
    assert.ok(sword <= diagonal + 0.05, `sword edge ${sword} against a plain 45-degree bar's ${diagonal}`);
  });

  it("extrudes the 2D drawing of an icon without a model, its holes kept open", () => {
    const scene = iconScene(ICONS.search!, "#FFFFFF");
    const img = renderScene(scene, 96);
    // The lens of the magnifier is a knock: its middle shows the background.
    let clear = 0;
    for (let y = 30; y < 50; y++) for (let x = 30; x < 50; x++) if (rgbaAt(img, x, y)[3] === 0) clear++;
    assert.ok(clear > 100, `${clear} clear pixels in the lens`);
  });

  it("renders system icons in tintable greys from a white ink, and in the ink's colour otherwise", () => {
    for (const name of ["settings", "home", "lock"]) {
      const img = renderScene(iconScene(ICONS[name]!, "#FFFFFF"), 64);
      for (let i = 0; i < 64 * 64; i++) {
        if (img.px[i * 4 + 3]! <= 0) continue;
        assert.ok(Math.abs(img.px[i * 4]! - img.px[i * 4 + 2]!) < 1e-9, `${name} pixel ${i} is tinted`);
      }
    }
    const [r, g, b] = meanColor(renderScene(iconScene(ICONS.home!, "#E9475A"), 64));
    assert.ok(r > g + 0.2 && r > b + 0.2, `red ink ${[r, g, b]}`);
    assert.equal(SYSTEM_ICON_NAMES.filter((n) => ICON_MODELS[n]).length, 0);
  });
});
