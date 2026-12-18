import { test } from "node:test";
import assert from "node:assert/strict";
import { fitImage, type RgbaImage } from "../src/image-fit.ts";

function image(width: number, height: number, px: (x: number, y: number) => [number, number, number, number]): RgbaImage {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.set(px(x, y), (y * width + x) * 4);
  return { width, height, rgba };
}
const at = (img: RgbaImage, x: number, y: number) => [...img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

test("area: an exact 2x downscale averages each 2x2 block", () => {
  const src = image(4, 4, (x, y) => [x < 2 ? 0 : 200, y < 2 ? 100 : 50, (x + y) % 2 === 0 ? 0 : 100, 255]);
  const out = fitImage(src, 2, 2, "area");
  assert.deepEqual([out.width, out.height], [2, 2]);
  assert.deepEqual(at(out, 0, 0), [0, 100, 50, 255]);
  assert.deepEqual(at(out, 1, 1), [200, 50, 50, 255]);
});

test("area: transparent pixels add no dark fringe (premultiplied)", () => {
  // Left column opaque red, right column fully transparent black: the mixed pixel stays pure red at half alpha.
  const src = image(2, 2, (x) => (x === 0 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
  const out = fitImage(src, 1, 1, "area");
  assert.deepEqual(at(out, 0, 0), [255, 0, 0, 128]);
});

test("crop: a wider source is centre-cropped to the target aspect before scaling", () => {
  // 30x10 source, three 10-wide colour bands; a square target keeps only the middle band.
  const src = image(30, 10, (x) => (x < 10 ? [255, 0, 0, 255] : x < 20 ? [0, 255, 0, 255] : [0, 0, 255, 255]));
  for (const method of ["area", "nearest"] as const) {
    const out = fitImage(src, 5, 5, method);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) assert.deepEqual(at(out, x, y), [0, 255, 0, 255], `${method} ${x},${y}`);
  }
  // A taller source crops top and bottom.
  const tall = image(4, 12, (_x, y) => (y >= 4 && y < 8 ? [9, 9, 9, 255] : [200, 200, 200, 255]));
  assert.deepEqual(at(fitImage(tall, 2, 2, "area"), 0, 0), [9, 9, 9, 255]);
});

test("nearest: pixel art upscales into crisp blocks with no new colours", () => {
  const src = image(2, 2, (x, y) => (x === y ? [10, 20, 30, 255] : [240, 230, 220, 255]));
  const out = fitImage(src, 8, 8, "nearest");
  const colours = new Set<string>();
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) colours.add(at(out, x, y).join(","));
  assert.deepEqual([...colours].sort(), ["10,20,30,255", "240,230,220,255"]);
  assert.deepEqual(at(out, 3, 3), [10, 20, 30, 255]);
  assert.deepEqual(at(out, 4, 3), [240, 230, 220, 255]);
});

test("non-integer ratios keep full coverage and alpha; bad sizes are refused", () => {
  const src = image(1024, 1024, () => [100, 150, 200, 255]);
  const out = fitImage(src, 585, 559, "area");
  assert.deepEqual([out.width, out.height], [585, 559]);
  for (const [x, y] of [[0, 0], [584, 558], [292, 279]] as const) assert.deepEqual(at(out, x, y), [100, 150, 200, 255]);
  assert.throws(() => fitImage(src, 0, 10, "area"), RangeError);
  assert.throws(() => fitImage({ width: 2, height: 2, rgba: new Uint8Array(3) }, 1, 1, "area"), RangeError);
});
