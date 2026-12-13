import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { iconGutter, packLayersOf, renderCell, renderIconAtlas } from "../src/core/icon-atlas.ts";
import { atlasIcon } from "../src/core/icon-native.ts";
import { PACK_DESIGNS } from "../src/core/icon-pack-designs.ts";
import { designLayers, hasPackDesign, packCamera, parseTransform, pathPolylines, renderPackWork, resampleToCell, svgPieces } from "../src/core/icon-pack.ts";
import { iconRolesUsed, iconUsesInk } from "../src/core/icon-palette.ts";
import { parseManifest } from "../src/tools/gui-icons.ts";
import { ICON_NAMES, ICONS } from "../src/core/icons.ts";
import { toRgba8 } from "../src/core/raster.ts";
import { decodePng } from "./helpers.ts";

// The pack finish (ADR-042): tools/icon-pack/build_pd_icons.py in TypeScript. The fixtures are cells of the Python
// script itself (128 px, glyphs from Inter Display Black), the reference the port is held to.

const FIXTURES = join(import.meta.dirname, "fixtures", "icon-pack-python");
const NAVY = [36, 52, 110];

/** Mean and share above 32 of the largest channel difference of two 128 px cells, each laid over the game's navy. */
function difference(a: Uint8Array, b: Uint8Array): { mean: number; off: number } {
  let sum = 0;
  let off = 0;
  for (let i = 0; i < 128 * 128; i++) {
    let d = 0;
    for (let c = 0; c < 3; c++) {
      const va = (a[i * 4 + c]! * a[i * 4 + 3]!) / 255 + NAVY[c]! * (1 - a[i * 4 + 3]! / 255);
      const vb = (b[i * 4 + c]! * b[i * 4 + 3]!) / 255 + NAVY[c]! * (1 - b[i * 4 + 3]! / 255);
      d = Math.max(d, Math.abs(va - vb));
    }
    sum += d;
    if (d > 32) off++;
  }
  return { mean: sum / (128 * 128), off: off / (128 * 128) };
}

describe("pack finish: SVG subset", () => {
  it("reads path commands, absolute and relative, with arcs and curves", () => {
    const [sq] = pathPolylines("M10 10 H20 V20 L10 20 Z");
    assert.deepEqual(sq!.pts, [[10, 10], [20, 10], [20, 20], [10, 20]]);
    assert.equal(sq!.closed, true);
    const [rel] = pathPolylines("M10 10 l5 0 v5 h-5 z");
    assert.deepEqual(rel!.pts, [[10, 10], [15, 10], [15, 15], [10, 15]]);
    // A half circle of radius 10 from (0, 0) to (20, 0), sweeping through (10, 10) (y down, sweep flag 0).
    const [arc] = pathPolylines("M0 0 A10 10 0 0 0 20 0");
    const pts = arc!.pts;
    assert.deepEqual(pts[pts.length - 1], [20, 0]);
    for (const [x, y] of pts) assert.ok(Math.abs(Math.hypot(x - 10, y) - 10) < 1e-6, `${x},${y} on the circle`);
    assert.ok(pts.some(([x, y]) => Math.abs(x - 10) < 0.5 && y > 9.9), "through the bottom");
    const [q] = pathPolylines("M0 0 Q10 20 20 0");
    assert.ok(Math.abs(Math.max(...q!.pts.map((p) => p[1])) - 10) < 0.05, "a quadratic peaks halfway to its control point");
    assert.throws(() => pathPolylines("M0 0 T10 10"), /unsupported path command/);
  });

  it("composes transforms as SVG does, rotating about a point", () => {
    const m = parseTransform("rotate(90 50 50)");
    const p = [m[0] * 60 + m[2] * 50 + m[4], m[1] * 60 + m[3] * 50 + m[5]];
    assert.ok(Math.abs(p[0]! - 50) < 1e-9 && Math.abs(p[1]! - 60) < 1e-9, `(60, 50) turns to (50, 60): ${p}`);
    const t = parseTransform("translate(10 0) scale(2)");
    assert.deepEqual([t[0], t[4]], [2, 10]);
  });

  it("parses every layer of every pack drawing into non-empty pieces", () => {
    assert.equal(Object.keys(PACK_DESIGNS).length, 103);
    for (const [name, design] of Object.entries(PACK_DESIGNS)) {
      for (const [color, svg] of design.layers) {
        assert.match(color, /^#[0-9A-F]{6}$/, name);
        assert.ok(svgPieces(svg).length > 0, `${name}: ${svg.slice(0, 60)}`);
      }
    }
    // Every drawing but the two the RGblox set has no name for is an RGblox icon.
    assert.deepEqual(Object.keys(PACK_DESIGNS).filter((n) => !ICON_NAMES.includes(n)), ["medal", "vip"]);
  });

  it("strokes lines and outlines with round caps as wide as the stroke", () => {
    const [stroke] = svgPieces('<line x1="10" y1="50" x2="90" y2="50" stroke="#fff" stroke-width="10" stroke-linecap="round"/>');
    const xs = stroke!.flat().map((p) => p[0]);
    const ys = stroke!.flat().map((p) => p[1]);
    assert.ok(Math.abs(Math.min(...xs) - 5) < 1e-6 && Math.abs(Math.max(...xs) - 95) < 1e-6, "round caps");
    assert.ok(Math.abs(Math.min(...ys) - 45) < 1e-6 && Math.abs(Math.max(...ys) - 55) < 1e-6, "width");
    assert.equal(svgPieces('<path d="M0 0 L10 10" fill="none" stroke="#fff" stroke-width="2"/>').length, 1, "no fill");
  });
});

describe("pack finish: render", () => {
  it("matches the Python script's own cells within 5/255 on average, with its framing", () => {
    for (const name of ["coin", "lucky-block", "settings", "heart", "shield"]) {
      const want = decodePng(readFileSync(join(FIXTURES, `${name}.png`)));
      const d = PACK_DESIGNS[name]!;
      // A gutter of -3 keeps the script's framing: the cell is the working render resized, as PIL does.
      const got = toRgba8(resampleToCell(renderPackWork(designLayers(d, packCamera(d.tilt, d.boxed)), 128), 128, -3));
      const { mean, off } = difference(want.rgba, got);
      assert.ok(mean < 5, `${name}: mean difference ${mean.toFixed(2)}`);
      assert.ok(off < 0.05, `${name}: ${(off * 100).toFixed(1)} % of pixels differ by more than 32`);
    }
  });

  it("fits every icon to its cell with the atlas gutter, where the script's cells reach the edge", () => {
    const d = PACK_DESIGNS.coin!;
    const work = renderPackWork(designLayers(d, packCamera(d.tilt, d.boxed)), 128);
    const edge = (img: Uint8Array) => {
      let n = 0;
      for (let i = 0; i < 128; i++) for (const [x, y] of [[i, 0], [i, 127], [0, i], [127, i]] as const) if (img[(y * 128 + x) * 4 + 3]! > 0) n++;
      return n;
    };
    assert.ok(edge(toRgba8(resampleToCell(work, 128, -3))) > 0, "the script's framing touches the edge");
    const cell = toRgba8(renderCell(ICONS.coin!, 128, "pack", "#FFFFFF"));
    assert.equal(edge(cell), 0);
    let [x0, x1] = [128, -1];
    for (let i = 0; i < 128 * 128; i++) {
      if (cell[i * 4 + 3]! === 0) continue;
      x0 = Math.min(x0, i % 128);
      x1 = Math.max(x1, i % 128);
    }
    assert.ok(x0 >= iconGutter(128) && 127 - x1 >= iconGutter(128), `gutter ${x0}, ${127 - x1}`);
    assert.ok(x1 - x0 + 1 >= 110, `the coin fills the cell: ${x1 - x0 + 1} px wide`);
  });

  it("is deterministic and draws RGblox's own drawing for icons the pack does not draw", () => {
    assert.equal(hasPackDesign("coin"), true);
    assert.equal(hasPackDesign("apple"), false);
    const a = toRgba8(renderCell(ICONS.apple!, 64, "pack", "#FFFFFF"));
    assert.deepEqual(toRgba8(renderCell(ICONS.apple!, 64, "pack", "#FFFFFF")), a);
    const red = toRgba8(renderCell(ICONS.apple!, 64, "pack", "#FFFFFF", { base: "#2F8CFF" }));
    assert.notDeepEqual(red, a, "an RGblox drawing takes the palette");
    const coin = toRgba8(renderCell(ICONS.coin!, 64, "pack", "#FFFFFF"));
    assert.deepEqual(toRgba8(renderCell(ICONS.coin!, 64, "pack", "#13A8F0", { base: "#2F8CFF" })), coin, "a pack drawing keeps its own colours");
  });

  it("keeps details drawn on top of a part flat, as the pack's own details are, and shades the parts", () => {
    // Shaded layers get the slab, bevel and glints; the skull's eyes, nose and teeth sit on the skull, so a glint
    // there would read as a white ring in each eye.
    const flat = (name: string) => packLayersOf(ICONS[name]!, "#FFFFFF").map((l) => l.opts.shade === false);
    assert.deepEqual(flat("skull"), [false, true]);
    // The apple's leaf stands out of the fruit and keeps its shading; its shade tone, thin stalk and light are flat.
    assert.deepEqual(flat("apple"), [false, true, true, false, true]);
  });

  it("is right about the roles RGblox drawings read in the pack finish (sampled, 64 px)", () => {
    const hash = (name: string, colors?: Record<string, string>) => Buffer.from(toRgba8(renderCell(ICONS[name]!, 64, "pack", "#FFFFFF", colors))).toString("base64");
    const sample = ["apple", "skull", "bell", "egg", "cloud", "piggy-bank", "helmet", "broken-heart"];
    for (const name of sample) {
      assert.equal(hasPackDesign(name), false, name);
      const base = hash(name);
      const used = iconRolesUsed(name, "pack");
      for (const role of ["base", "accent", "shade", "light"] as const) {
        const changed = hash(name, { [role]: "#13A8F0" }) !== base;
        assert.equal(changed, used.has(role), `${name} ${role}: pixels ${changed ? "changed" : "unchanged"}`);
      }
    }
  });

  it("tells the palette and the atlas which icons keep the pack's colours", () => {
    assert.deepEqual([...iconRolesUsed("close", "pack")], []);
    assert.equal(iconUsesInk("close", "pack"), false);
    assert.deepEqual([...iconRolesUsed("trash", "pack")], ["base"]);
    assert.equal(iconUsesInk("trash", "pack"), true);
    assert.equal(iconUsesInk("trash", "pack", { base: "#FF0000" }), false, "the outline is navy whatever the ink");
    const atlas = renderIconAtlas({ icons: ["close", "trash"], finish: "pack", cell: 64 });
    const manifest = { ...atlas.manifest, image: "rbxassetid://1" };
    const tint = (icon: string) => (atlasIcon(icon, manifest, { ink: "#FF0000" }).properties as Record<string, unknown>).ImageColor3;
    assert.equal(tint("close"), undefined, "the pack's red close badge is not tinted");
    assert.ok(tint("trash"), "a white RGblox system icon still is");
  });
});

describe("pack finish: importing the Python script's own sheets (cara 2)", () => {
  it("copies the script's cells byte for byte into an atlas gui_build reads", () => {
    const sheets = join(FIXTURES, "sheets");
    const game = mkdtempSync(join(tmpdir(), "rgblox-pack-"));
    try {
      const script = join(import.meta.dirname, "..", "scripts", "icon-pack-import.mjs");
      const said = execFileSync(process.execPath, [script, sheets, game], { encoding: "utf8" });
      assert.match(said, /Imported 2 icons/);
      const parsed = parseManifest(readFileSync(join(game, "assets/ui/icons/pack.json"), "utf8"));
      assert.ok("manifest" in parsed, JSON.stringify(parsed));
      const { manifest } = parsed as { manifest: { finish: string; icons: Record<string, { offset: [number, number] }> } };
      assert.equal(manifest.finish, "pack");
      const atlas = decodePng(readFileSync(join(game, "assets/ui/icons/pack.png")));
      // The fixture sheet is PIL's PNG (sub, up and Paeth filters); its cells must come through unchanged.
      for (const [name, file] of [["coin", "coin.png"], ["close", undefined]] as const) {
        const [ox, oy] = manifest.icons[name]!.offset;
        const cell = new Uint8Array(128 * 128 * 4);
        for (let y = 0; y < 128; y++) cell.set(atlas.rgba.subarray(((oy + y) * atlas.w + ox) * 4, ((oy + y) * atlas.w + ox + 128) * 4), y * 128 * 4);
        if (file) assert.deepEqual(cell, decodePng(readFileSync(join(FIXTURES, file))).rgba, name);
        else assert.ok(cell.some((v, i) => i % 4 === 3 && v === 255), `${name} is drawn`);
      }
    } finally {
      rmSync(game, { recursive: true, force: true });
    }
  });
});
