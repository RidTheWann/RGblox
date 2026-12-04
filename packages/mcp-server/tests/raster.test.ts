import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inflateSync } from "node:zlib";
import {
  blurMask,
  capsuleContour,
  circleContour,
  clipContour,
  contourArea,
  cutMask,
  dilateMask,
  encodePng,
  eraseMask,
  erodeMask,
  fillContours,
  maxMask,
  newImage,
  newMask,
  paintAtop,
  paintMask,
  polygonContour,
  reverseContour,
  roundRectContour,
  shiftMask,
  toRgba8,
  transformContour,
  type Contour,
  type Mask,
} from "../src/core/raster.ts";

// Test-local PNG reader: independent CRC32 and a filter-0-only decoder.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

interface Chunk {
  type: string;
  data: Buffer;
}

function readChunks(png: Buffer): Chunk[] {
  assert.deepEqual([...png.subarray(0, 8)], SIGNATURE);
  const chunks: Chunk[] = [];
  let off = 8;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const typeAndData = png.subarray(off + 4, off + 8 + len);
    const type = typeAndData.subarray(0, 4).toString("latin1");
    const crc = png.readUInt32BE(off + 8 + len);
    assert.equal(crc, crc32(typeAndData), `CRC of ${type}`);
    chunks.push({ type, data: Buffer.from(typeAndData.subarray(4)) });
    off += 12 + len;
  }
  assert.equal(off, png.length);
  return chunks;
}

function decodePng(png: Buffer): { w: number; h: number; rgba: Uint8Array } {
  const chunks = readChunks(png);
  const ihdr = chunks[0]!;
  assert.equal(ihdr.type, "IHDR");
  const w = ihdr.data.readUInt32BE(0);
  const h = ihdr.data.readUInt32BE(4);
  assert.deepEqual([...ihdr.data.subarray(8)], [8, 6, 0, 0, 0]);
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)));
  const stride = 1 + 4 * w;
  assert.equal(raw.length, h * stride);
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    assert.equal(raw[y * stride], 0, `filter byte of row ${y}`);
    rgba.set(raw.subarray(y * stride + 1, (y + 1) * stride), y * w * 4);
  }
  return { w, h, rgba };
}

function total(m: Mask): number {
  let s = 0;
  for (const v of m.a) s += v;
  return s;
}

function maxOf(m: Mask): number {
  let s = 0;
  for (const v of m.a) s = Math.max(s, v);
  return s;
}

function at(m: Mask, x: number, y: number): number {
  return m.a[y * m.w + x]!;
}

function rect(x0: number, y0: number, x1: number, y1: number): Contour {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

function near(actual: number, expected: number, relTol: number, label: string): void {
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * relTol, `${label}: ${actual} vs ${expected} (tol ${relTol})`);
}

describe("raster: PNG encoding", () => {
  it("writes signature, IHDR, a single IDAT with filter 0 rows, IEND, valid CRCs, deterministic bytes", () => {
    const w = 5;
    const h = 3;
    const rgba = new Uint8Array(w * h * 4).map((_, i) => (i * 37) & 0xff);
    const png = encodePng(w, h, rgba);
    const chunks = readChunks(png);
    assert.deepEqual(
      chunks.map((c) => c.type),
      ["IHDR", "IDAT", "IEND"],
    );
    const ihdr = chunks[0]!.data;
    assert.equal(ihdr.length, 13);
    assert.equal(ihdr.readUInt32BE(0), w);
    assert.equal(ihdr.readUInt32BE(4), h);
    assert.equal(ihdr[8], 8);
    assert.equal(ihdr[9], 6);
    assert.deepEqual([...ihdr.subarray(10)], [0, 0, 0]);
    const raw = inflateSync(chunks[1]!.data);
    assert.equal(raw.length, h * (1 + 4 * w));
    for (let y = 0; y < h; y++) assert.equal(raw[y * (1 + 4 * w)], 0);
    assert.equal(chunks[2]!.data.length, 0);
    assert.ok(encodePng(w, h, rgba).equals(png));
  });

  it("round-trips a 3x2 image", () => {
    const rgba = Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 1, 0, 0, 0, 0, 10, 20, 30, 40, 255, 255, 255, 255]);
    const out = decodePng(encodePng(3, 2, rgba));
    assert.equal(out.w, 3);
    assert.equal(out.h, 2);
    assert.deepEqual([...out.rgba], [...rgba]);
  });

  it("rejects a pixel buffer of the wrong length", () => {
    assert.throws(() => encodePng(2, 2, new Uint8Array(15)), RangeError);
  });
});

describe("raster: fillContours", () => {
  it("fills an axis-aligned square exactly", () => {
    const m = fillContours(10, 10, [rect(2, 2, 8, 8)]);
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        const inside = x >= 2 && x < 8 && y >= 2 && y < 8;
        assert.equal(at(m, x, y), inside ? 1 : 0, `pixel ${x},${y}`);
      }
    }
    assert.ok(Math.abs(total(m) - 36) < 1e-6);
  });

  it("anti-aliases a circle with the right area", () => {
    const m = fillContours(64, 64, [circleContour(32, 32, 20)]);
    near(total(m), Math.PI * 400, 0.005, "circle area");
    let partial = 0;
    for (const v of m.a) if (v > 0.05 && v < 0.95) partial++;
    assert.ok(partial >= 40, `partial pixels: ${partial}`);
    assert.ok(maxOf(m) <= 1);
  });

  it("gives fractional coverage on a half-pixel edge", () => {
    const m = fillContours(4, 4, [rect(0.5, 0, 2.25, 4)]);
    near(at(m, 0, 1), 0.5, 1e-6, "left edge");
    assert.equal(at(m, 1, 1), 1);
    near(at(m, 2, 1), 0.25, 1e-6, "right edge");
    assert.equal(at(m, 3, 1), 0);
  });

  it("resolves near-horizontal edges finely (vertical error <= 1/128)", () => {
    const m = fillContours(4, 4, [rect(0, 1.3, 4, 2.9)]);
    assert.ok(Math.abs(at(m, 1, 1) - 0.7) <= 1 / 128, `top ${at(m, 1, 1)}`);
    assert.ok(Math.abs(at(m, 1, 2) - 0.9) <= 1 / 128, `bottom ${at(m, 1, 2)}`);
  });

  it("uses nonzero winding for overlapping same-direction contours", () => {
    const sq = rect(2, 2, 8, 8);
    const m = fillContours(10, 10, [sq, sq]);
    assert.equal(maxOf(m), 1);
    assert.ok(Math.abs(total(m) - 36) < 1e-6);
    const c = circleContour(16.3, 15.7, 9.4);
    assert.deepEqual(fillContours(32, 32, [c, c]).a, fillContours(32, 32, [c]).a);
  });

  it("cuts holes with reversed contours", () => {
    const m = fillContours(64, 64, [circleContour(32, 32, 20), reverseContour(circleContour(32, 32, 10))]);
    near(total(m), Math.PI * 300, 0.01, "ring area");
    assert.equal(at(m, 32, 32), 0);
    assert.equal(at(m, 32, 32 - 15), 1);
  });

  it("accepts either orientation and points outside the mask", () => {
    const m = fillContours(10, 10, [reverseContour(rect(-5, -5, 5, 5))]);
    assert.ok(Math.abs(total(m) - 25) < 1e-6);
    const big = fillContours(8, 8, [rect(-100, -100, 100, 100)]);
    assert.equal(total(big), 64);
    assert.equal(total(fillContours(8, 8, [rect(20, 20, 30, 30)])), 0);
  });

  it("is deterministic", () => {
    const shapes = [circleContour(30.3, 31.7, 17.2), capsuleContour([5, 9], [50, 41], 6.5), reverseContour(circleContour(30, 30, 5))];
    assert.deepEqual(fillContours(64, 64, shapes).a, fillContours(64, 64, shapes).a);
  });

  it("rejects non-finite points", () => {
    assert.throws(() => fillContours(4, 4, [[[0, 0], [Number.NaN, 1], [1, 1]]]), RangeError);
  });
});

describe("raster: contour helpers", () => {
  it("clips with Sutherland-Hodgman", () => {
    const c = circleContour(32, 32, 20);
    const left = clipContour(c, [0, 0, 32, 64]);
    near(contourArea(left), contourArea(c) / 2, 0.01, "half circle");
    assert.deepEqual(clipContour(c, [100, 100, 10, 10]), []);
    const inner = clipContour(c, [30, 30, 4, 4]);
    near(contourArea(inner), 16, 1e-9, "rect inside the circle");
  });

  it("builds capsules and rounded rectangles with the expected area", () => {
    const len = 30;
    const width = 8;
    near(contourArea(capsuleContour([10, 10], [10 + len * 0.6, 10 + len * 0.8], width)), len * width + Math.PI * (width / 2) ** 2, 0.01, "capsule");
    assert.deepEqual(capsuleContour([5, 5], [5, 5], 10), circleContour(5, 5, 5));
    const r = 6;
    near(contourArea(roundRectContour(1, 2, 40, 24, r)), 40 * 24 - (4 - Math.PI) * r * r, 0.01, "round rect");
    near(contourArea(roundRectContour(0, 0, 10, 4, 99)), 10 * 4 - (4 - Math.PI) * 4, 0.01, "clamped radius");
    const square = roundRectContour(1, 2, 3, 4, 0);
    assert.equal(square.length, 4);
    assert.equal(contourArea(square), 12);
  });

  it("returns positive area from every helper and reverseContour flips the sign", () => {
    const shapes: Contour[] = [
      circleContour(0, 0, 5),
      circleContour(3, 4, 2, 7),
      capsuleContour([0, 0], [10, -3], 2),
      capsuleContour([10, -3], [0, 0], 2, 9),
      roundRectContour(0, 0, 10, 5, 2),
      roundRectContour(0, 0, 10, 5, 0),
      polygonContour([
        [0, 0],
        [0, 10],
        [10, 0],
      ]),
      polygonContour([
        [0, 0],
        [10, 0],
        [0, 10],
      ]),
      transformContour(circleContour(0, 0, 1), 3, 5, 5),
      clipContour(circleContour(0, 0, 5), [-2, -2, 10, 10]),
    ];
    for (const s of shapes) {
      const a = contourArea(s);
      assert.ok(a > 0, `area ${a}`);
      near(contourArea(reverseContour(s)), -a, 1e-12, "reversed area");
    }
  });

  it("transforms points and copies polygons", () => {
    assert.deepEqual(
      transformContour(
        [
          [1, 2],
          [3, 4],
        ],
        2,
        10,
        20,
      ),
      [
        [12, 24],
        [16, 28],
      ],
    );
    const pts: Contour = [
      [0, 0],
      [0, 1],
      [1, 0],
    ];
    const p = polygonContour(pts);
    assert.notEqual(p, pts);
    assert.deepEqual(pts[1], [0, 1]);
    near(contourArea(transformContour(rect(0, 0, 1, 1), 24 / 128, 0, 0)), (24 / 128) ** 2, 1e-9, "scaled area");
  });
});

describe("raster: mask operations", () => {
  it("unions and cuts masks", () => {
    const a = fillContours(10, 10, [rect(0, 0, 6, 10)]);
    const b = fillContours(10, 10, [rect(4, 0, 10, 10)]);
    assert.equal(total(maxMask(a, b)), 100);
    assert.equal(total(cutMask(a, b)), 40);
    assert.throws(() => maxMask(a, newMask(5, 5)), RangeError);
  });

  it("dilates by a disk", () => {
    const m = fillContours(48, 48, [circleContour(24, 24, 10)]);
    const d = dilateMask(m, 3);
    near(total(d), Math.PI * 169, 0.02, "dilated area");
    for (let i = 0; i < m.a.length; i++) assert.ok(d.a[i]! >= m.a[i]!, `pixel ${i} decreased`);
    const d2 = dilateMask(m, 1.5);
    near(total(d2), Math.PI * 11.5 ** 2, 0.02, "fractional radius");
    assert.deepEqual(dilateMask(m, 0).a, m.a);
    assert.notEqual(dilateMask(m, 0).a, m.a);
  });

  it("shifts by whole pixels", () => {
    const m = fillContours(10, 10, [rect(0, 0, 2, 2), rect(5, 5, 6, 6)]);
    const s = shiftMask(m, 3, -2);
    assert.equal(at(s, 8, 3), 1);
    assert.equal(at(s, 5, 5), 0);
    assert.equal(total(s), 1);
    assert.equal(total(shiftMask(m, 2.6, 0)), 5);
    assert.equal(at(shiftMask(m, 2.6, 0), 8, 5), 1);
  });

  it("erodes by a disk, the inverse of dilating the outside", () => {
    const m = fillContours(48, 48, [circleContour(24, 24, 10)]);
    const e = erodeMask(m, 3);
    near(total(e), Math.PI * 49, 0.03, "eroded area");
    for (let i = 0; i < m.a.length; i++) assert.ok(e.a[i]! <= m.a[i]! && e.a[i]! >= 0, `pixel ${i} grew or went negative`);
    assert.deepEqual(erodeMask(m, 0).a, m.a);
  });

  it("blurs while preserving total coverage", () => {
    const m = fillContours(64, 64, [circleContour(32, 32, 4)]);
    const b = blurMask(m, 3);
    near(total(b), total(m), 0.01, "blurred total");
    assert.ok(maxOf(b) < 1);
    const big = fillContours(96, 96, [circleContour(48, 48, 20)]);
    near(total(blurMask(big, 5)), total(big), 0.01, "large blur total");
    assert.deepEqual(blurMask(m, 0).a, m.a);
  });
});

describe("raster: compositing", () => {
  it("paints source-over and erases destination-out", () => {
    const full = fillContours(2, 2, [rect(0, 0, 2, 2)]);
    const img = newImage(2, 2);
    paintMask(img, full, { r: 1, g: 0, b: 0, a: 1 });
    assert.deepEqual([...toRgba8(img).subarray(0, 4)], [255, 0, 0, 255]);
    paintMask(img, full, { r: 0, g: 0, b: 1, a: 0.5 });
    const p = toRgba8(img);
    const expected = [128, 0, 127, 255];
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(p[i]! - expected[i]!) <= 1, `channel ${i}: ${p[i]}`);
    const half = newMask(2, 2);
    half.a.fill(0.5);
    eraseMask(img, half);
    const e = toRgba8(img);
    assert.ok(Math.abs(e[3]! - 128) <= 1, `alpha ${e[3]}`);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(e[i]! - p[i]!) <= 1, `straight channel ${i}`);
  });

  it("paints source-atop: colour only where the image has alpha, which stays as it was", () => {
    const img = newImage(3, 1);
    img.px.set([0, 0, 0, 0, 0.25, 0.25, 0.25, 0.5, 0, 0, 0, 1]);
    const m = newMask(3, 1);
    m.a.fill(1);
    paintAtop(img, m, { r: 1, g: 1, b: 1, a: 1 });
    assert.deepEqual([...img.px], [0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1]);
    m.a.fill(0.5);
    paintAtop(img, m, { r: 0, g: 0, b: 0, a: 1 });
    assert.deepEqual([...img.px], [0, 0, 0, 0, 0.25, 0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 1]);
  });

  it("clips a mask placed partly outside the image", () => {
    const img = newImage(4, 4);
    const m = fillContours(4, 4, [rect(0, 0, 4, 4)]);
    paintMask(img, m, { r: 0, g: 1, b: 0, a: 1 }, -2, 3);
    const out = toRgba8(img);
    let painted = 0;
    for (let i = 0; i < 16; i++) if (out[i * 4 + 3] === 255) painted++;
    assert.equal(painted, 2);
    assert.equal(out[(3 * 4 + 0) * 4 + 1], 255);
    assert.equal(out[(3 * 4 + 1) * 4 + 1], 255);
    assert.equal(out[(3 * 4 + 2) * 4 + 3], 0);
    paintMask(img, m, { r: 0, g: 1, b: 0, a: 1 }, 100, 100);
    eraseMask(img, m, -10, -10);
  });

  it("writes fully transparent pixels as zeros", () => {
    const img = newImage(1, 1);
    const m = newMask(1, 1);
    m.a[0] = 1;
    paintMask(img, m, { r: 0.3, g: 0.6, b: 0.9, a: 1 });
    eraseMask(img, m);
    assert.deepEqual([...toRgba8(img)], [0, 0, 0, 0]);
  });
});

describe("raster: performance", () => {
  it("renders a 1024x1024 sheet of 40 outlined icons with shadows in under 5 s", () => {
    const t0 = performance.now();
    const img = newImage(1024, 1024);
    for (let i = 0; i < 40; i++) {
      const cx = (i % 8) * 128;
      const cy = Math.floor(i / 8) * 128;
      const s = 128 / 24;
      const shapes = [
        transformContour(circleContour(12, 12, 9), s, 0, 0),
        reverseContour(transformContour(circleContour(12, 12, 4), s, 0, 0)),
        transformContour(capsuleContour([4, 20], [20, 4], 2.5), s, 0, 0),
        transformContour(roundRectContour(3, 3, 18, 18, 4), s, 0, 0),
      ];
      const fill = fillContours(128, 128, shapes);
      const outline = dilateMask(fill, 4);
      const shadow = blurMask(shiftMask(outline, 0, 4), 3);
      paintMask(img, shadow, { r: 0, g: 0, b: 0, a: 0.4 }, cx, cy);
      paintMask(img, outline, { r: 0.1, g: 0.1, b: 0.15, a: 1 }, cx, cy);
      paintMask(img, fill, { r: 1, g: 0.8, b: 0.2, a: 1 }, cx, cy);
    }
    const png = encodePng(1024, 1024, toRgba8(img));
    const ms = performance.now() - t0;
    assert.ok(png.length > 1000);
    assert.ok(ms < 5000, `took ${ms.toFixed(0)} ms`);
  });
});
