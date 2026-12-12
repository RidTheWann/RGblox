import assert from "node:assert/strict";
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { analyzeGui, compileGui, currencyIcon, GUI_NODE_KINDS, GUI_QA_RULES, GUI_STYLES, GUI_TEMPLATES, GUI_THEMES, VIEWPORT_PRESETS, type GuiBlueprint, type GuiCurrencySpec, type GuiNode } from "../src/core/gui.ts";
import { hexToOklch } from "../src/core/color.ts";
import { addGlints, extrude, heightField, POV, shadeFace, shadeTones, shapeSdf } from "../src/core/icon-3d.ts";
import { atlasCapacity, ICON_CELLS, planIconAtlas, ICON_FINISHES, iconSvg, renderCell, renderIcon, renderIconAtlas, sha256, shapeContour, type IconAtlasManifest } from "../src/core/icon-atlas.ts";
import { iconScene } from "../src/core/icon-models.ts";
import { renderScene } from "../src/core/icon-render.ts";
import { atlasIcon, iconNode, nativeIcon } from "../src/core/icon-native.ts";
import { CONTENT_ICON_NAMES, CORE_ICON_NAMES, ICON_NAMES, iconIssues, ICONS, NATIVE_PART_BUDGET, SYSTEM_ICON_NAMES, type IconDef, type IconShape } from "../src/core/icons.ts";
import { fillContours, newImage, newMask, paintMask, toRgba8, transformContour, type Image } from "../src/core/raster.ts";
import { parseColor, type RojoModelNode } from "../src/core/model3d.ts";
import { fontFaceFor } from "../src/core/seq.ts";
import { registerTools } from "../src/tools/registry.ts";
import { PlanOnlyTransport, StudioSession } from "../src/transport/session.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { findEmoji, hasEmoji } from "../src/util/emoji.ts";
import { cleanup, copyFixture, parseResult, pkgRoot } from "./helpers.ts";

// GUI design rules (ADR-013): no emoji anywhere in generated GUIs, original icons, styles and palettes.

function toolCaller(dir: string): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
  const ctx: ToolContext = { baseDir: dir, env: {}, session: () => new StudioSession(new PlanOnlyTransport("test")) };
  const server = new McpServer({ name: "t", version: "0" });
  registerTools(server, ctx);
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>, extra: unknown) => Promise<ToolResult> }> })._registeredTools;
  return (name, args) => tools[name]!.handler(args, {});
}

/** Builds a blueprint with write=true and reads the written model: dry runs carry no compiled tree (ADR-036 B1). */
async function writtenGui(call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>, dir: string, blueprint: unknown): Promise<RojoModelNode> {
  const wrote = parseResult(await call("gui_build", { blueprint, format: "model.json", write: true }));
  assert.equal(wrote.isError, false, wrote.summary);
  return JSON.parse(readFileSync(join(dir, wrote.data.file as string), "utf8")) as RojoModelNode;
}

describe("no-emoji rule", () => {
  it("finds emoji, keycaps, flags, modifiers, ZWJ sequences and pictographic stars or hearts", () => {
    const positives: Array<[string, string]> = [
      ["Win \u{1F600}", "\u{1F600}"],
      ["❤️", "❤️"],
      ["\u{1F1EE}\u{1F1E9}", "\u{1F1EE}\u{1F1E9}"],
      ["1️⃣", "1️⃣"],
      ["\u{1F44D}\u{1F3FD}", "\u{1F44D}\u{1F3FD}"],
      ["\u{1F468}‍\u{1F469}‍\u{1F467}", "\u{1F468}‍\u{1F469}‍\u{1F467}"],
      ["★ Rare", "★"],
      ["♥ Lives", "♥"],
      ["Coins \u{1FA99}", "\u{1FA99}"],
      ["\u2713 Done", "\u2713"],
      ["Swap \u2194\uFE0F", "\u2194\uFE0F"],
      // Arrows outside the Arrows block are emoji arrows even without U+FE0F.
      ["Up \u2B06", "\u2B06"],
      ["Next \u27A1", "\u27A1"],
      ["Back \u2934", "\u2934"],
    ];
    for (const [text, seq] of positives) {
      assert.equal(hasEmoji(text), true, text);
      assert.deepEqual(findEmoji(text), [seq], text);
    }
  });

  it("leaves letters, punctuation, arrows, bullets and the (c) (R) TM marks alone", () => {
    for (const text of ["© 2026 Studio", "Brand™", "Acme®", "Next →", "x2 • Rare", "Ünïcödé ñ", "漢字", "50% OFF!", "Lv. 12 / 99", ""]) {
      assert.equal(hasEmoji(text), false, text);
      assert.deepEqual(findEmoji(text), [], text);
    }
  });

  it("returns at most five distinct sequences", () => {
    const text = "\u{1F600}\u{1F600}\u{1F601}\u{1F602}\u{1F603}\u{1F604}\u{1F605}\u{1F606}";
    assert.deepEqual(findEmoji(text), ["\u{1F600}", "\u{1F601}", "\u{1F602}", "\u{1F603}", "\u{1F604}"]);
  });

  it("QA reports emoji-text as an error in Text, PlaceholderText and instance names, first in the list", () => {
    const qa = analyzeGui({
      name: "Gui",
      className: "ScreenGui",
      properties: { ZIndexBehavior: { Enum: "Sibling" }, ResetOnSpawn: false },
      children: [
        {
          name: "Root",
          className: "Frame",
          properties: { Size: { UDim2: [[0.5, 0], [0.5, 0]] } },
          children: [
            { name: "UIAspectRatioConstraint", className: "UIAspectRatioConstraint", properties: { AspectRatio: 1.5 } },
            { name: "Title", className: "TextLabel", properties: { Text: "Shop \u{1F6D2}" } },
            { name: "Code", className: "TextBox", properties: { Text: "", PlaceholderText: "Enter code ✨" } },
            { name: "Buy\u{1F4B0}", className: "TextButton", properties: { Text: "Buy", Size: { UDim2: [[0.3, 0], [0.2, 0]] } } },
            { name: "Rich", className: "TextLabel", properties: { Text: '<font color="#FF0000">⭐</font> 5' } },
          ],
        },
      ],
    });
    const emoji = qa.issues.filter((i) => i.code === "emoji-text");
    assert.equal(emoji.length, 4, JSON.stringify(qa.issues));
    assert.ok(emoji.every((i) => i.severity === "error"));
    assert.deepEqual(
      emoji.map((i) => i.node),
      ["Root.Title", "Root.Code", "Root.Buy\u{1F4B0}", "Root.Rich"],
    );
    assert.match(emoji[1]!.message, /PlaceholderText/);
    assert.match(emoji[2]!.message, /Name/);
    assert.equal(qa.issues[0]!.code, "emoji-text", "emoji errors lead the list so truncation never hides them");
  });

  it("a blueprint with emoji copy compiles with the error, and the built-in templates contain none", () => {
    const res = compileGui({
      name: "Promo",
      children: [{ kind: "toast", name: "Banner", pos: [0.5, 0.5], size: [0.5, 0.12], anchor: [0.5, 0.5], text: "Double XP \u{1F525}" }],
    });
    assert.ok(res.qa.issues.some((i) => i.code === "emoji-text" && i.severity === "error"));
    for (const template of GUI_TEMPLATES) {
      for (const theme of Object.keys(GUI_THEMES)) {
        const built = compileGui({ template, theme, emitController: true });
        assert.equal(built.qa.issues.filter((i) => i.code === "emoji-text").length, 0, `${template}/${theme}`);
        assert.equal(hasEmoji(JSON.stringify(built.model)) || hasEmoji(built.controller ?? ""), false, `${template}/${theme}`);
      }
    }
  });

  it("gui_build refuses to write a GUI with emoji and says where they are; the dry run reports them", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      const blueprint = {
        name: "Promo",
        children: [{ kind: "toast", name: "Banner", pos: [0.5, 0.5], size: [0.5, 0.12], anchor: [0.5, 0.5], text: "Double XP \u{1F525}" }],
      };
      const dry = parseResult(await call("gui_build", { blueprint, format: "model.json" }));
      assert.equal(dry.isError, false, dry.summary);
      const qa = dry.data.qa as { issues: Array<{ code: string }> };
      assert.ok(qa.issues.some((i) => i.code === "emoji-text"), JSON.stringify(qa));

      const wrote = parseResult(await call("gui_build", { blueprint, format: "model.json", write: true, output: "src/gui/Promo.model.json" }));
      assert.equal(wrote.isError, true, wrote.summary);
      assert.match(wrote.summary, /emoji/i);
      assert.match(wrote.summary, /Banner/);
      assert.equal(existsSync(join(dir, "src", "gui", "Promo.model.json")), false);
    } finally {
      cleanup(dir);
    }
  });
});

/** Test-local PNG reader for RGblox's encoder (8-bit RGBA, filter 0 on every row). */
function readPng(png: Buffer): { w: number; h: number; rgba: Uint8Array } {
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let off = 8;
  let w = 0;
  let h = 0;
  const idat: Buffer[] = [];
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const type = png.toString("latin1", off + 4, off + 8);
    const data = png.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      assert.equal(data[8], 8);
      assert.equal(data[9], 6);
    }
    if (type === "IDAT") idat.push(data);
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    assert.equal(raw[y * (w * 4 + 1)], 0, "filter 0");
    rgba.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
  }
  return { w, h, rgba };
}

const alphaAt = (img: { w: number; rgba: Uint8Array }, x: number, y: number): number => img.rgba[(y * img.w + x) * 4 + 3]!;

/** The same PNG with its pixel data deflated at another level: same image, different bytes (another zlib build). */
function recompress(png: Buffer, level: number): Buffer {
  const chunks: Array<{ type: string; data: Buffer }> = [];
  for (let off = 8; off < png.length; ) {
    const len = png.readUInt32BE(off);
    chunks.push({ type: png.toString("latin1", off + 4, off + 8), data: png.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)));
  const chunk = (type: string, data: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "latin1");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = chunks.find((c) => c.type === "IHDR")!.data;
  return Buffer.concat([png.subarray(0, 8), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level })), chunk("IEND", Buffer.alloc(0))]);
}

describe("icon set (ADR-013)", () => {
  it("has 246 original icons: 56 one-colour system icons and 190 coloured content icons, 64 of them the core set", () => {
    assert.equal(ICON_NAMES.length, 246);
    assert.equal(SYSTEM_ICON_NAMES.length, 56);
    assert.equal(CONTENT_ICON_NAMES.length, 190);
    assert.equal(new Set(ICON_NAMES).size, ICON_NAMES.length);
    // The core set is the ADR-013 set, unchanged and first; the extended set (ADR-034) follows it.
    assert.equal(CORE_ICON_NAMES.length, 64);
    assert.deepEqual(CORE_ICON_NAMES.slice(0, 3), ["close", "check", "plus"]);
    assert.equal(CORE_ICON_NAMES.at(-1), "face");
    for (const name of ["unlock", "edit", "save", "chat"]) assert.equal(ICONS[name]?.kind, "system", name);
    for (const name of ["apple", "tree", "axe", "shirt", "piggy-bank", "target", "magnet", "castle", "fish"]) assert.equal(ICONS[name]?.kind, "content", name);
    for (const name of ["close", "check", "plus", "settings", "lock", "play", "refresh", "swap", "question", "trash"]) assert.equal(ICONS[name]?.kind, "system", name);
    for (const name of ["coin", "gem", "heart", "sword", "chest", "star", "egg", "skull", "dice", "crate", "rocket", "face"]) assert.equal(ICONS[name]?.kind, "content", name);
  });

  it("every definition stays on the canvas, inside the native part budget and uses only native shapes natively", () => {
    for (const name of ICON_NAMES) {
      const def = ICONS[name]!;
      assert.deepEqual(iconIssues(def), [], name);
      assert.ok(def.layers.length <= NATIVE_PART_BUDGET, name);
      assert.ok(def.tags.length > 0, name);
      assert.equal(hasEmoji(name + def.tags.join(" ")), false, name);
      if (def.kind === "system") {
        assert.equal(def.colors, undefined, name);
        assert.ok(def.layers.every((l) => l.role === "base" || l.role === "knock"), `${name}: system icons are one colour`);
      } else {
        assert.ok(def.colors && ["base", "shade", "light", "accent"].every((r) => /^#[0-9A-F]{6}$/.test(def.colors![r as "base"])), name);
      }
    }
  });

  it("flags shapes off the canvas, polygons in native layers and tilted half cuts", () => {
    const issues = iconIssues({
      name: "Bad Name",
      kind: "content",
      tags: ["x"],
      layers: [
        { role: "base", shape: { k: "circle", c: [30, 12], r: 4 } },
        { role: "base", shape: { k: "poly", pts: [[2, 2], [10, 2], [6, 8]] } },
        { role: "base", shape: { k: "rect", x: 2, y: 2, w: 10, h: 4, r: 0 }, half: 0 },
        { role: "base", shape: { k: "circle", c: [12, 12], r: 4 }, half: 45 },
      ],
    });
    assert.equal(issues.length, 6, issues.join("\n"));
    assert.match(issues.join("\n"), /kebab-case/);
    assert.match(issues.join("\n"), /leaves the canvas/);
    assert.match(issues.join("\n"), /polygon/);
    assert.match(issues.join("\n"), /non-square/);
    assert.match(issues.join("\n"), /multiple of 90/);
    assert.match(issues.join("\n"), /default colours/);
  });
});

describe("native icons", () => {
  const color = (n: RojoModelNode) => (n.properties?.BackgroundColor3 as { Color3: number[] }).Color3;

  it("builds a transparent square container with one Frame per layer, painted bottom to top", () => {
    for (const name of ICON_NAMES) {
      const node = nativeIcon(name);
      assert.equal(node.className, "Frame", name);
      assert.equal(node.properties?.BackgroundTransparency, 1, name);
      const [aspect, ...parts] = node.children!;
      assert.equal(aspect!.className, "UIAspectRatioConstraint", name);
      assert.equal(aspect!.properties?.AspectRatio, 1, name);
      assert.equal(parts.length, ICONS[name]!.layers.length, name);
      const z = parts.map((p) => p.properties?.ZIndex as number);
      assert.ok(z.every((v, i) => i === 0 || v > z[i - 1]!), `${name}: ZIndex ${z}`);
      assert.ok(z[0]! > (node.properties?.ZIndex as number), name);
    }
  });

  it("maps shapes to scale units: circles and capsules round fully, bars rotate, diamonds turn 45 degrees", () => {
    const close = nativeIcon("close");
    const bar = close.children![1]!;
    assert.equal(bar.properties?.Rotation, 45);
    const len = Math.hypot(11, 11);
    assert.deepEqual(bar.properties?.Size, { UDim2: [[Math.round(((len + 2.5) / 24) * 1e4) / 1e4, 0], [Math.round((2.5 / 24) * 1e4) / 1e4, 0]] });
    assert.deepEqual(bar.children?.[0]?.properties?.CornerRadius, { UDim: [0.5, 0] });
    const alert = nativeIcon("alert").children![1]!;
    assert.equal(alert.properties?.Rotation, 45);
    const coinFace = nativeIcon("coin").children![2]!;
    assert.deepEqual(coinFace.properties?.Position, { UDim2: [[0.5, 0], [Math.round((11.5 / 24) * 1e4) / 1e4, 0]] });
    assert.deepEqual(coinFace.properties?.AnchorPoint, { Vector2: [0.5, 0.5] });
  });

  it("cuts half shapes with a transparency step turned toward the kept side", () => {
    const lock = nativeIcon("lock");
    const shackle = lock.children![1]!;
    const grad = shackle.children!.find((c) => c.className === "UIGradient")!;
    assert.equal(grad.properties?.Rotation, -90);
    const keys = (grad.properties?.Transparency as { NumberSequence: { keypoints: Array<{ time: number; value: number }> } }).NumberSequence.keypoints;
    assert.deepEqual(keys.map((k) => [k.time, k.value]), [[0, 1], [0.499, 1], [0.501, 0], [1, 0]]);
    // A diamond is already turned 45 degrees, so its cut turns 45 degrees less.
    const play = nativeIcon("play").children![1]!;
    assert.equal(play.children!.find((c) => c.className === "UIGradient")!.properties?.Rotation, -45);
  });

  it("paints system icons in the ink, content icons in their colours and knocks in the surface colour", () => {
    const check = nativeIcon("check", { ink: "#FF0000" });
    assert.ok(check.children!.slice(1).every((p) => color(p).join() === "1,0,0"));
    const info = nativeIcon("info", { ink: "#FFFFFF", surface: "#102030" });
    const knocks = info.children!.slice(1).filter((p) => /Knock$/.test(String(p.name)));
    assert.equal(knocks.length, 2);
    assert.ok(knocks.every((p) => color(p).join() === parseColor("#102030").join()));
    const coin = nativeIcon("coin", { colors: { base: "#00FF00" } }).children!.slice(1);
    assert.ok(coin.some((p) => color(p).join() === "0,1,0"));
    assert.ok(coin.some((p) => color(p).join() === parseColor(ICONS.coin!.colors!.shade).join()), "other roles keep their colours");
    assert.throws(() => nativeIcon("not-an-icon"), /unknown icon/);
  });

  it("every native icon passes GUI QA inside a ScreenGui", () => {
    const qa = analyzeGui({
      name: "Icons",
      className: "ScreenGui",
      properties: { ZIndexBehavior: { Enum: "Sibling" }, ResetOnSpawn: false },
      children: [
        {
          name: "Grid",
          className: "Frame",
          properties: { Size: { UDim2: [[0.3, 0], [0.3, 0]] } },
          children: ICON_NAMES.map((name, i) => nativeIcon(name, { size: [0.1, 0.1], pos: [(i % 8) / 8, Math.floor(i / 8) / 8], anchor: [0, 0] })),
        },
      ],
    });
    assert.deepEqual(qa.issues.filter((i) => i.severity === "error"), []);
  });

  it("uses the uploaded atlas cell when the manifest has an image, and the native form otherwise", () => {
    const manifest: IconAtlasManifest = {
      format: "rgblox-icon-atlas/1",
      set: "icons",
      finish: "chunky",
      cell: 128,
      size: [1024, 1024],
      pixels: "0".repeat(64),
      sha256: "0".repeat(64),
      image: "rbxassetid://123",
      icons: { coin: { offset: [256, 128], size: [128, 128] }, close: { offset: [0, 0], size: [128, 128] } },
    };
    const coin = atlasIcon("coin", manifest);
    assert.equal(coin.className, "ImageLabel");
    assert.equal(coin.properties?.Image, "rbxassetid://123");
    assert.deepEqual(coin.properties?.ImageRectOffset, { Vector2: [256, 128] });
    assert.deepEqual(coin.properties?.ImageRectSize, { Vector2: [128, 128] });
    assert.equal(coin.properties?.ImageColor3, undefined, "coloured icons keep their own colours");
    assert.deepEqual(atlasIcon("close", manifest, { ink: "#FF0000" }).properties?.ImageColor3, { Color3: [1, 0, 0] });
    assert.equal(iconNode("coin", { atlas: manifest }).className, "ImageLabel");
    assert.equal(iconNode("gem", { atlas: manifest }).className, "Frame", "not in the sheet: native");
    assert.equal(iconNode("coin", { atlas: { ...manifest, image: undefined } }).className, "Frame", "not uploaded yet: native");
  });
});

describe("icon atlas", () => {
  const atlas = renderIconAtlas();

  it("renders the 64 core icons by default into one deterministic 1024 px sheet in the default 3d finish with a matching manifest", () => {
    assert.equal(atlas.manifest.format, "rgblox-icon-atlas/1");
    assert.equal(atlas.manifest.finish, "3d");
    assert.equal(atlas.manifest.cell, 128);
    assert.deepEqual(atlas.manifest.size, [1024, 1024]);
    assert.equal(atlas.manifest.image, undefined);
    assert.equal(atlas.manifest.sha256, sha256(atlas.png));
    assert.equal(Object.keys(atlas.manifest.icons).length, 64);
    assert.deepEqual(Object.keys(atlas.manifest.icons), [...CORE_ICON_NAMES]);
    assert.ok(CORE_ICON_NAMES.length <= atlasCapacity(128));
    const again = renderIconAtlas();
    assert.ok(again.png.equals(atlas.png), "same input, same bytes");
    const png = readPng(atlas.png);
    assert.deepEqual([png.w, png.h], [1024, 1024]);
  });

  it("places cells on the grid without overlap and keeps a transparent border round every cell", () => {
    const png = readPng(atlas.png);
    const seen = new Set<string>();
    for (const [name, { offset, size }] of Object.entries(atlas.manifest.icons)) {
      assert.deepEqual(size, [128, 128]);
      assert.ok(offset[0] % 128 === 0 && offset[1] % 128 === 0 && offset[0] + 128 <= 1024 && offset[1] + 128 <= 1024, name);
      assert.ok(!seen.has(offset.join()), name);
      seen.add(offset.join());
      for (let i = 0; i < 128; i++) {
        for (const [x, y] of [[i, 0], [i, 127], [0, i], [127, i], [i, 1], [i, 126], [1, i], [126, i]] as const) {
          assert.equal(alphaAt(png, offset[0] + x, offset[1] + y), 0, `${name} bleeds at ${x},${y}`);
        }
      }
    }
  });

  it("keeps a transparent gutter round every icon in every finish and cell size, outlines and shadows included", () => {
    // Gaps (top, right, bottom, left) between the cell edge and the first visible pixel.
    const gaps = (px: Float32Array, cell: number): number[] => {
      let [t, r, b, l] = [cell, cell, cell, cell];
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          if (px[(y * cell + x) * 4 + 3]! * 255 < 0.5) continue;
          t = Math.min(t, y);
          b = Math.min(b, cell - 1 - y);
          l = Math.min(l, x);
          r = Math.min(r, cell - 1 - x);
        }
      }
      return [t, r, b, l];
    };
    for (const finish of ICON_FINISHES) {
      for (const cell of ICON_CELLS) {
        const gutter = Math.max(2, Math.round(cell / 32));
        let tightest: number = cell;
        for (const name of ICON_NAMES) {
          const g = gaps(renderCell(ICONS[name]!, cell, finish, "#FFFFFF").px, cell);
          assert.ok(Math.min(...g) >= gutter, `${name} ${finish}@${cell} gaps ${g.join(", ")} (need ${gutter})`);
          tightest = Math.min(tightest, ...g);
        }
        assert.ok(tightest <= cell / 8, `${finish}@${cell}: icons fill the cell (tightest gap ${tightest})`);
      }
    }
  });

  it("supports every finish and cell size, and cuts knocks out as transparent pixels", () => {
    assert.deepEqual([...ICON_FINISHES], ["3d", "chunky", "outlined", "shaded", "flat", "sticker", "silhouette", "duotone", "render", "pack"]);
    for (const finish of ICON_FINISHES) {
      for (const cell of [64, 96, 128]) {
        const a = renderIconAtlas({ icons: ["info", "coin", "skull"], finish, cell });
        assert.deepEqual(a.manifest.size, [cell * 3, cell], `${finish}@${cell}`);
      }
    }
    // The dot of "i" is a knock: transparent in the middle (cell 128, margin 8, scale 112/24).
    const info = renderIconAtlas({ icons: ["info"], finish: "flat" });
    const px = readPng(info.png);
    const s = 112 / 24;
    assert.equal(alphaAt(px, Math.round(8 + 12 * s), Math.round(8 + 7.6 * s)), 0);
    assert.equal(alphaAt(px, Math.round(8 + 5 * s), Math.round(8 + 12 * s)), 255, "the disc itself is opaque");
  });

  it("silhouettes use one ink and cut inner details out as holes", () => {
    const sil = renderCell(ICONS.skull!, 128, "silhouette", "#000000");
    const s = 112 / 24;
    const at = (x: number, y: number) => Math.round(8 + y * s) * 128 + Math.round(8 + x * s);
    assert.equal(sil.px[at(8.8, 11.4) * 4 + 3], 0, "eye is a hole");
    assert.equal(sil.px[at(15.2, 11.4) * 4 + 3], 0, "both eyes are holes");
    assert.ok(sil.px[at(12, 6) * 4 + 3]! > 0.99, "skull is solid");
    for (let i = 0; i < 128 * 128; i++) {
      const a = sil.px[i * 4 + 3]!;
      if (a > 0) assert.ok(sil.px[i * 4]! < 1e-6 && sil.px[i * 4 + 1]! < 1e-6 && sil.px[i * 4 + 2]! < 1e-6, "one ink");
    }
  });

  it("refuses unknown, repeated or too many icons and unknown finishes or cells, with a clear message", () => {
    assert.throws(() => renderIconAtlas({ icons: ["coin", "dragon"] }), /unknown icon\(s\): dragon/);
    assert.throws(() => renderIconAtlas({ icons: ["coin", "coin"] }), /listed twice: coin/);
    assert.throws(() => renderIconAtlas({ cell: 100 }), /cell must be one of 64, 96, 128/);
    assert.throws(() => renderIconAtlas({ finish: "glossy" as never }), /finish must be one of/);
    assert.equal(atlasCapacity(128), 64);
    assert.equal(atlasCapacity(96), 100);
    assert.equal(atlasCapacity(64), 256);
  });

  it("adds extended icons only when named: the whole set fits one 64 px sheet", () => {
    const extended = ICON_NAMES.filter((n) => !CORE_ICON_NAMES.includes(n));
    assert.equal(extended.length, 182);
    const plan = planIconAtlas({ icons: extended.slice(0, 100), cell: 96 });
    assert.equal(plan.names.length, 100);
    assert.deepEqual(plan.size, [960, 960]);
    assert.throws(() => planIconAtlas({ icons: [...ICON_NAMES] }), /246 icons do not fit one 1024px atlas at cell 128 \(max 64\)/);
    assert.equal(planIconAtlas({ icons: [...ICON_NAMES], cell: 64 }).names.length, 246);
  });

  it("writes one well-formed 24-unit SVG per icon", () => {
    assert.deepEqual(Object.keys(atlas.svgs).sort(), [...CORE_ICON_NAMES].sort());
    for (const [name, svg] of Object.entries(atlas.svgs)) {
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24"/, name);
      assert.ok(!/NaN|undefined/.test(svg), name);
      const opens = (svg.match(/<(svg|g|defs|mask|clipPath)[ >]/g) ?? []).length;
      const closes = (svg.match(/<\/(svg|g|defs|mask|clipPath)>/g) ?? []).length;
      assert.equal(opens, closes, name);
      const ids = [...svg.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(new Set(ids).size, ids.length, name);
    }
    assert.match(iconSvg("info"), /<mask id="k1"/);
    assert.match(iconSvg("lock"), /<clipPath id="h0">/);
    assert.match(iconSvg("star"), /stroke-linejoin="round"/);
  });
});

describe("3d icon finish", () => {
  const CELL = 128;
  const straight = (img: Image, i: number): [number, number, number, number] => {
    const a = img.px[i * 4 + 3]!;
    return a > 0 ? [img.px[i * 4]! / a, img.px[i * 4 + 1]! / a, img.px[i * 4 + 2]! / a, a] : [0, 0, 0, 0];
  };
  const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  /** Width and height of the pixels that pass `keep`. */
  const extent = (img: Image, keep: (r: number, g: number, b: number, a: number) => boolean): [number, number] => {
    let [x0, y0, x1, y1] = [img.w, img.h, -1, -1];
    for (let y = 0; y < img.h; y++) {
      for (let x = 0; x < img.w; x++) {
        if (!keep(...straight(img, y * img.w + x))) continue;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
    return [x1 - x0 + 1, y1 - y0 + 1];
  };
  /** Transparent pixels the outside cannot reach: holes inside the icon. */
  const enclosed = (img: Image): number => {
    const { w, h } = img;
    const seen = new Uint8Array(w * h);
    const stack: number[] = [];
    const push = (i: number) => {
      if (seen[i] || img.px[i * 4 + 3]! > 0.02) return;
      seen[i] = 1;
      stack.push(i);
    };
    for (let i = 0; i < w; i++) {
      push(i);
      push((h - 1) * w + i);
    }
    for (let i = 0; i < h; i++) {
      push(i * w);
      push(i * w + w - 1);
    }
    while (stack.length > 0) {
      const i = stack.pop()!;
      const x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < (h - 1) * w) push(i + w);
    }
    let holes = 0;
    for (let i = 0; i < w * h; i++) if (!seen[i] && img.px[i * 4 + 3]! <= 0.02) holes++;
    return holes;
  };

  it("offers a render finish: the offline 3D render of the icon's model, or of its drawing extruded", () => {
    for (const name of ["coin", "settings"]) {
      const cell = renderCell(ICONS[name]!, 64, "render", "#FFFFFF");
      assert.deepEqual(cell.px, renderScene(iconScene(ICONS[name]!, "#FFFFFF"), 64).px, name);
    }
    const tinted = renderCell(ICONS.coin!, 64, "render", "#FFFFFF", { base: "#C0C6CC" });
    assert.deepEqual(tinted.px, renderScene(iconScene(ICONS.coin!, "#FFFFFF", { base: "#C0C6CC" }), 64).px, "colour overrides reach the model");
    assert.equal(renderIconAtlas({ icons: ["coin"], finish: "render", cell: 64 }).manifest.finish, "render");
  });

  it("is the default finish of the atlas", () => {
    assert.equal(ICON_FINISHES[0], "3d");
    assert.equal(renderIconAtlas({ icons: ["coin"] }).manifest.finish, "3d");
  });

  it("measures signed distances that agree with each shape's filled outline", () => {
    const shapes: IconShape[] = [
      { k: "circle", c: [12, 12], r: 6 },
      { k: "rect", x: 4, y: 6, w: 14, h: 9, r: 2 },
      { k: "rect", x: 5, y: 5, w: 10, h: 12, r: 0 },
      { k: "bar", a: [5, 5], b: [18, 15], w: 3 },
      { k: "diamond", c: [12, 12], d: 7, r: 1 },
      ICONS.star!.raster![0]!.shape,
      ICONS.flame!.raster![0]!.shape,
    ];
    const s = 4;
    for (const shape of shapes) {
      const m = fillContours(96, 96, [transformContour(shapeContour(shape), s, 0, 0)]);
      for (let y = 0; y < 96; y += 2) {
        for (let x = 0; x < 96; x += 2) {
          const d = shapeSdf(shape, (x + 0.5) / s, (y + 0.5) / s);
          if (Math.abs(d) < 0.3) continue;
          assert.equal(d > 0, m.a[y * 96 + x]! > 0.5, `${shape.k} at ${x},${y}: distance ${d.toFixed(2)}`);
        }
      }
    }
    assert.equal(shapeSdf({ k: "circle", c: [12, 12], r: 6 }, 12, 12), 6);
    assert.ok(Math.abs(shapeSdf({ k: "rect", x: 4, y: 6, w: 14, h: 9, r: 2 }, 11, 10.5) - 4.5) < 1e-9);
    assert.ok(Math.abs(shapeSdf({ k: "bar", a: [5, 5], b: [18, 15], w: 3 }, 11.5, 10) - 1.5) < 1e-9);
    assert.ok(Math.abs(shapeSdf({ k: "diamond", c: [12, 12], d: 7, r: 0 }, 12, 12) - 3.5 * Math.SQRT2) < 1e-9);
    assert.ok(Math.abs(shapeSdf({ k: "circle", c: [12, 12], r: 6 }, 20, 12) + 2) < 1e-9, "negative outside");
  });

  it("signs polygon distances by the rasterizer's nonzero rule, also where an outline crosses itself", () => {
    // A five-point star drawn in one stroke: its centre is wound twice, so the nonzero fill covers it.
    const pts = Array.from({ length: 5 }, (_, i): [number, number] => {
      const t = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
      return [12 + 9 * Math.cos(t), 12 + 9 * Math.sin(t)];
    });
    const star: IconShape = { k: "poly", pts };
    const s = 4;
    const m = fillContours(96, 96, [transformContour(shapeContour(star), s, 0, 0)]);
    assert.ok(m.a[48 * 96 + 48]! > 0.99, "the rasterizer fills the centre");
    for (let y = 0; y < 96; y += 2) {
      for (let x = 0; x < 96; x += 2) {
        const d = shapeSdf(star, (x + 0.5) / s, (y + 0.5) / s);
        if (Math.abs(d) < 0.3) continue;
        assert.equal(d > 0, m.a[y * 96 + x]! > 0.5, `star at ${x},${y}: distance ${d.toFixed(2)}`);
      }
    }
    assert.ok(Math.abs(shapeSdf({ k: "poly", pts: [[4, 4], [20, 4], [20, 20], [4, 20]] }, 12, 10) - 6) < 1e-9);
    assert.ok(Math.abs(shapeSdf({ k: "poly", pts: [[4, 4], [4, 20], [20, 20], [20, 4]] }, 12, 10) - 6) < 1e-9, "either winding");
    assert.ok(Math.abs(shapeSdf({ k: "poly", pts: [[4, 4], [20, 4], [20, 20], [4, 20]] }, 24, 12) + 4) < 1e-9, "negative outside");
  });

  it("shades a colour toward a darker, cooler tone and lights it toward a lighter, warmer one; greys stay grey", () => {
    const [l, , h] = hexToOklch("#F2B33D");
    const tones = shadeTones("#F2B33D");
    const [dl, , dh] = hexToOklch(tones.dark);
    const [ll, , lh] = hexToOklch(tones.light);
    const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    assert.ok(dl < l - 0.1, `shadow ${tones.dark} is darker`);
    assert.ok(ll > l + 0.05, `light ${tones.light} is lighter`);
    assert.ok(gap(dh, 290) < gap(h, 290) - 5, "the shadow hue moves toward violet");
    assert.ok(gap(lh, 85) <= gap(h, 85), "the light hue moves toward warm yellow");
    for (const grey of ["#FFFFFF", "#808080", "#1A1A1A"]) {
      for (const tone of Object.values(shadeTones(grey))) assert.ok(tone.slice(1, 3) === tone.slice(3, 5) && tone.slice(3, 5) === tone.slice(5, 7), `${grey} -> ${tone}`);
    }
    assert.equal(shadeTones("#FFFFFF").light, "#FFFFFF", "white cannot get lighter");
  });

  it("lights the face from the top left and keeps the shape's coverage", () => {
    const disc: IconDef = { name: "disc", kind: "system", tags: [], layers: [{ role: "base", shape: { k: "circle", c: [12, 12], r: 9 } }] };
    const albedo = renderIcon(disc, CELL, { ink: "#808080", inset: 8 });
    const face = shadeFace(albedo, heightField(disc, CELL, 8), 1);
    let tl = 0;
    let br = 0;
    let nTl = 0;
    let nBr = 0;
    for (let i = 0; i < CELL * CELL; i++) {
      assert.ok(Math.abs(face.px[i * 4 + 3]! - albedo.px[i * 4 + 3]!) < 1e-6, "same coverage");
      const [r, g, b, a] = straight(face, i);
      if (a < 0.999) continue;
      const d = (i % CELL) + Math.floor(i / CELL) - (CELL - 1);
      if (d < -24) {
        tl += lum(r, g, b);
        nTl++;
      } else if (d > 24) {
        br += lum(r, g, b);
        nBr++;
      }
    }
    assert.ok(nTl > 500 && nBr > 500);
    assert.ok(tl / nTl > br / nBr + 0.05, `upper left ${(tl / nTl).toFixed(3)} vs lower right ${(br / nBr).toFixed(3)}`);
  });

  it("sweeps walls up and to the left for `depth` px, darker than the face, top walls lighter than side walls", () => {
    const w = 64;
    const face = newMask(w, w);
    for (let y = 20; y < 44; y++) for (let x = 20; x < 44; x++) face.a[y * w + x] = 1;
    const albedo = newImage(w, w);
    paintMask(albedo, face, { r: 0.5, g: 0.5, b: 0.5, a: 1 });
    const walls = extrude(face, albedo, 6, POV.dir);
    const at = (x: number, y: number) => straight(walls, y * w + x);
    assert.ok(at(18, 30)[3] > 0.9, "left wall");
    assert.ok(at(30, 16)[3] > 0.9, "top wall");
    assert.equal(at(46, 30)[3], 0, "nothing to the right");
    assert.equal(at(30, 46)[3], 0, "nothing below");
    assert.equal(at(30, 12)[3], 0, "no deeper than depth");
    assert.ok(at(30, 17)[1] < 0.5 && at(18, 30)[1] < 0.5, "walls are darker than the face");
    assert.ok(at(30, 17)[1] > at(18, 30)[1], "the top wall catches more light than the left one");
  });

  it("gives icons thickness toward the top left, except drawings that are isometric already", () => {
    const bar = (w: number, h: number, iso?: boolean): IconDef => ({
      name: "bar",
      kind: "system",
      tags: [],
      layers: [{ role: "base", shape: { k: "rect", x: 12 - w / 2, y: 12 - h / 2, w, h, r: 0 } }],
      ...(iso ? { iso } : {}),
    });
    const body = (r: number, _g: number, b: number, a: number) => a > 0.5 && r > 0.45 && b - r < 0.03;
    const [w3, h3] = extent(renderCell(bar(18, 2), CELL, "3d", "#FFFFFF"), body);
    const [wi, hi] = extent(renderCell(bar(18, 2, true), CELL, "3d", "#FFFFFF"), body);
    assert.ok(h3 / w3 > (1.3 * hi) / wi, `a flat bar gains height: ${w3}x${h3} vs ${wi}x${hi}`);
    const [vw3, vh3] = extent(renderCell(bar(2, 18), CELL, "3d", "#FFFFFF"), body);
    const [vwi, vhi] = extent(renderCell(bar(2, 18, true), CELL, "3d", "#FFFFFF"), body);
    assert.ok(vw3 / vh3 > (1.15 * vwi) / vhi, `an upright bar gains width: ${vw3}x${vh3} vs ${vwi}x${vhi}`);
  });

  it("adds a white glint and sparkle inside content icons only", () => {
    /** Pure white pixels at least `inset` px inside the icon's outer edge: a sparkle, not a white rim. */
    const white = (img: Image, inset = 8) => {
      let n = 0;
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          const [r, g, b, a] = straight(img, y * img.w + x);
          if (!(a > 0.999 && r > 0.99 && g > 0.99 && b > 0.99)) continue;
          let deep = true;
          for (let dy = -inset; dy <= inset && deep; dy++) {
            for (let dx = -inset; dx <= inset; dx++) {
              const [qx, qy] = [x + dx, y + dy];
              if (qx < 0 || qy < 0 || qx >= img.w || qy >= img.h || img.px[(qy * img.w + qx) * 4 + 3]! < 0.5) {
                deep = false;
                break;
              }
            }
          }
          if (deep) n++;
        }
      }
      return n;
    };
    assert.ok(white(renderCell(ICONS.coin!, CELL, "3d", "#FFFFFF")) >= 15, "the coin sparkles");
    assert.equal(white(renderCell(ICONS.close!, CELL, "3d", "#FFE08A")), 0, "system icons stay plain");
    assert.equal(white(renderCell(ICONS.coin!, CELL, "sticker", "#FFFFFF")), 0, "a white rim does not count");
  });

  it("draws the navy outline, and a white rim round dark system inks", () => {
    const count = (img: Image, rgb: [number, number, number]) => {
      const px = toRgba8(img);
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] === rgb[0] && px[i + 1] === rgb[1] && px[i + 2] === rgb[2] && px[i + 3] === 255) n++;
      return n;
    };
    const navy = [0x1a, 0x1a, 0x40] as [number, number, number];
    assert.equal(POV.outlineColor, "#1A1A40");
    assert.ok(count(renderCell(ICONS.coin!, CELL, "3d", "#FFFFFF"), navy) > 300);
    const dark = renderCell(ICONS.close!, CELL, "3d", "#000000");
    assert.ok(count(dark, [255, 255, 255]) > 300, "white rim");
    assert.equal(count(dark, navy), 0);
  });

  it("keeps white system icons grey so ImageColor3 tints them evenly", () => {
    for (const name of ["settings", "home", "lock"]) {
      const img = renderCell(ICONS[name]!, CELL, "3d", "#FFFFFF");
      for (let i = 0; i < CELL * CELL; i++) {
        if (img.px[i * 4 + 3]! <= 0) continue;
        // Greys and the navy outline both have red equal to green, and so does every blend of them.
        assert.ok(Math.abs(img.px[i * 4]! - img.px[i * 4 + 1]!) < 1e-5, `${name} pixel ${i % CELL},${Math.floor(i / CELL)} is tinted`);
      }
    }
  });

  it("keeps knock holes open: no wall shows through the key's ring", () => {
    assert.ok(enclosed(renderCell(ICONS.key!, CELL, "3d", "#FFFFFF")) >= 30);
    assert.ok(enclosed(renderCell(ICONS.key!, CELL, "flat", "#FFFFFF")) >= 30, "the flat key has the same hole");
  });

  it("leaves no seam where the face meets its walls: the navy outline shows only at the icon's edges", () => {
    // White system icons are pure greys, so blue above red is the outline showing through: as a share of the navy.
    const share = (img: Image, i: number) => {
      const [r, , b, a] = straight(img, i);
      return a > 0.99 ? (b - r) / ((0x40 - 0x1a) / 255) : 0;
    };
    // The user's neck and the home's eave are gaps in the drawings that the walls almost close: the outline shows
    // there on purpose, as a thin dark line.
    for (const name of SYSTEM_ICON_NAMES.filter((n) => n !== "user" && n !== "home")) {
      const img = renderCell(ICONS[name]!, CELL, "3d", "#FFFFFF");
      const s = Float32Array.from({ length: CELL * CELL }, (_, i) => share(img, i));
      const stray: string[] = [];
      for (let y = 0; y < CELL; y++) {
        for (let x = 0; x < CELL; x++) {
          if (s[y * CELL + x]! <= 0.12) continue;
          let outline = false;
          for (let dy = -2; dy <= 2 && !outline; dy++) {
            for (let dx = -2; dx <= 2 && !outline; dx++) {
              const [qx, qy] = [x + dx, y + dy];
              outline = qx >= 0 && qy >= 0 && qx < CELL && qy < CELL && s[qy * CELL + qx]! > 0.5;
            }
          }
          if (!outline) stray.push(`${x},${y}`);
        }
      }
      assert.deepEqual(stray.slice(0, 5), [], `${name}: ${stray.length} px of navy inside the icon`);
    }
  });

  /** A content icon's face (laid out about as `render3d` does), and a mid-grey body of that face, glinted. */
  const glints = new Map<string, { face: ReturnType<typeof newMask>; body: Image; before: Float32Array }>();
  const glinted = (name: string) => {
    const done = glints.get(name);
    if (done) return done;
    const albedo = renderIcon(ICONS[name]!, CELL, { inset: 12, form: true });
    const face = newMask(CELL, CELL);
    for (let i = 0; i < face.a.length; i++) face.a[i] = albedo.px[i * 4 + 3]!;
    const body = newImage(CELL, CELL);
    paintMask(body, face, { r: 0.5, g: 0.5, b: 0.5, a: 1 });
    const before = Float32Array.from({ length: CELL * CELL }, (_, i) => body.px[i * 4 + 3]!);
    addGlints(body, face, 1);
    glints.set(name, { face, body, before });
    return { face, body, before };
  };

  it("puts the sparkle on the lit rim, at least halfway from the centre toward the light", () => {
    // The key light comes from the top left: measure along its direction in the image, from the face's centre.
    const [lx, ly] = [-0.5 / Math.hypot(0.5, 0.7), -0.7 / Math.hypot(0.5, 0.7)];
    for (const name of CONTENT_ICON_NAMES) {
      const { face, body } = glinted(name);
      let [cx, cy, ca] = [0, 0, 0];
      for (let i = 0; i < face.a.length; i++) {
        cx += ((i % CELL) + 0.5) * face.a[i]!;
        cy += (Math.floor(i / CELL) + 0.5) * face.a[i]!;
        ca += face.a[i]!;
      }
      [cx, cy] = [cx / ca, cy / ca];
      const along = (x: number, y: number) => (x - cx) * lx + (y - cy) * ly;
      // Pure white is the sparkle: the glint is 95 % white over the grey.
      let [sx, sy, n, reach] = [0, 0, 0, 0];
      for (let i = 0; i < face.a.length; i++) {
        const [x, y] = [(i % CELL) + 0.5, Math.floor(i / CELL) + 0.5];
        if (face.a[i]! > 0.5) reach = Math.max(reach, along(x, y));
        const [r, g, b, a] = straight(body, i);
        if (a > 0.999 && r > 0.99 && g > 0.99 && b > 0.99) [sx, sy, n] = [sx + x, sy + y, n + 1];
      }
      assert.ok(n > 20, `${name} has a sparkle`);
      const at = along(sx / n, sy / n);
      assert.ok(at > 0.5 * reach, `${name}: sparkle ${at.toFixed(1)} px toward the light, the face reaches ${reach.toFixed(1)}`);
    }
  });

  it("keeps the sparkle on the icon: glints add nothing where the body is clear", () => {
    for (const name of CONTENT_ICON_NAMES) {
      const { body, before } = glinted(name);
      let spilled = 0;
      for (let i = 0; i < before.length; i++) if (body.px[i * 4 + 3]! > before[i]! + 1e-6) spilled++;
      assert.equal(spilled, 0, `${name}: ${spilled} px of glint off the icon`);
    }
  });

  it("leaves shading layers out of the albedo when asked for the form only", () => {
    const def: IconDef = {
      name: "t",
      kind: "content",
      tags: [],
      colors: { base: "#4F7FD9", shade: "#2F5AA8", light: "#A9C6FF", accent: "#E8C25A" },
      layers: [{ role: "base", shape: { k: "rect", x: 2, y: 2, w: 20, h: 20, r: 0 } }, { role: "shade", shape: { k: "rect", x: 12, y: 2, w: 10, h: 20, r: 0 }, tone: true }],
    };
    const right = (img: Image) => straight(img, 32 * 64 + 50).slice(0, 3).map((v) => Math.round(v * 255));
    assert.deepEqual(right(renderIcon(def, 64)), [0x2f, 0x5a, 0xa8]);
    assert.deepEqual(right(renderIcon(def, 64, { form: true })), [0x4f, 0x7f, 0xd9]);
  });

  it("marks the baked-in shading of heart, potion and bag as tone, and the dice, crate, ice and lucky-block drawings as isometric", () => {
    const toneAt = (name: string) => (ICONS[name]!.raster ?? ICONS[name]!.layers).flatMap((l, i) => (l.tone ? [i] : []));
    assert.deepEqual(toneAt("heart"), [3, 4]);
    assert.deepEqual(toneAt("potion"), [2]);
    assert.deepEqual(toneAt("bag"), [1]);
    assert.deepEqual(ICON_NAMES.filter((n) => ICONS[n]!.iso), ["dice", "crate", "ice", "lucky-block"]);
  });
});

const findNode = (n: RojoModelNode, name: string): RojoModelNode | undefined => {
  if (n.name === name) return n;
  for (const c of n.children ?? []) {
    const f = findNode(c, name);
    if (f) return f;
  }
  return undefined;
};
const bgOf = (n: RojoModelNode) => (n.properties?.BackgroundColor3 as { Color3: number[] }).Color3.join();

describe("icons in gui_build", () => {
  it("an icon node draws the named icon natively, inked in the theme text colour unless iconColor is given", () => {
    const res = compileGui({
      name: "T",
      theme: "fantasy",
      children: [
        { kind: "icon", name: "Gear", icon: "settings", pos: [0.9, 0.1], size: [0.06, 0.06], anchor: [1, 0] },
        { kind: "icon", name: "Dismiss", icon: "close", iconColor: "#FF0000", size: [0.05, 0.05] },
      ],
    });
    const gear = findNode(res.model, "Gear")!;
    assert.equal(gear.className, "Frame");
    assert.equal(gear.children![0]!.className, "UIAspectRatioConstraint");
    assert.deepEqual(gear.properties?.Position, { UDim2: [[0.9, 0], [0.1, 0]] });
    assert.deepEqual(gear.properties?.AnchorPoint, { Vector2: [1, 0] });
    const parts = gear.children!.slice(1);
    assert.ok(parts.filter((p) => !/Knock$/.test(p.name!)).every((p) => bgOf(p) === parseColor(res.tokens.text).join()));
    assert.ok(parts.filter((p) => /Knock$/.test(p.name!)).every((p) => bgOf(p) === parseColor(res.tokens.surface).join()), "cut-outs take the surface colour");
    assert.ok(findNode(res.model, "Dismiss")!.children!.slice(1).every((p) => bgOf(p) === "1,0,0"));
    assert.deepEqual(res.icons, { used: ["close", "settings"], fromAtlas: [], unknown: [] });
    assert.deepEqual(res.qa.issues, []);
  });

  it("an unknown icon name is a warning with a suggestion and keeps an empty placeholder, never a crash", () => {
    const res = compileGui({
      name: "T",
      children: [
        { kind: "icon", name: "Money", icon: "coins", size: [0.05, 0.05] },
        { kind: "button", name: "Launch", text: "Launch", icon: "rocketship", size: [0.2, 0.1] },
      ],
    });
    const unknown = res.qa.issues.filter((i) => i.code === "unknown-icon");
    assert.equal(unknown.length, 2, JSON.stringify(res.qa.issues));
    assert.match(unknown[0]!.message, /"coins".*did you mean coin\b/);
    assert.match(unknown[1]!.message, /"rocketship".*did you mean rocket\b/);
    assert.equal(findNode(res.model, "Money")!.className, "Frame");
    assert.equal(findNode(res.model, "Launch")!.properties?.Text, "Launch", "no icon: a plain text button");
    assert.deepEqual(res.icons.unknown, ["coins", "rocketship"]);
  });

  it("a currency without a name and an icon that is not a string never crash the build", () => {
    const res = compileGui({
      name: "T",
      children: [
        { kind: "currency", amount: "5", size: [0.3, 0.1] } as unknown as GuiNode,
        { kind: "button", name: "Go", text: "Go", icon: 5 as unknown as string, size: [0.2, 0.1] },
      ],
    });
    assert.ok(findNode(findNode(res.model, "CurrencyPill")!, "CoinIcon"), "a nameless currency shows a coin");
    const unknown = res.qa.issues.filter((i) => i.code === "unknown-icon");
    assert.equal(unknown.length, 1, JSON.stringify(res.qa.issues));
    assert.match(unknown[0]!.message, /^Unknown icon "5"\. It was left out/);
    const hud = compileGui({ template: "hud", currencies: [{ amount: "5" } as unknown as GuiCurrencySpec] });
    assert.equal(hud.qa.grade, "A", JSON.stringify(hud.qa.issues));
  });

  it("a grid item whose icon is a bare number shows that uploaded image", () => {
    const res = compileGui({ name: "T", children: [{ kind: "grid", name: "Grid", size: [0.4, 0.4], items: [{ name: "Pack", icon: "12345" }] }] });
    const area = findNode(findNode(res.model, "Pack")!, "IconArea")!;
    assert.equal(area.className, "ImageLabel");
    assert.equal(area.properties?.Image, "rbxassetid://12345");
    assert.deepEqual(res.icons.unknown, []);
  });

  it("a stale atlas that was never uploaded says the PNG no longer matches, not that it changed after upload", () => {
    const atlas = renderIconAtlas({ icons: ["coin"] });
    const bp: GuiBlueprint = { name: "T", children: [{ kind: "currency", name: "Coins", size: [0.3, 0.1] }] };
    const neverUploaded = compileGui(bp, { atlas: atlas.manifest, atlasStale: true }).qa.issues.find((i) => i.code === "icon-atlas-missing")!;
    assert.doesNotMatch(neverUploaded.message, /after upload/);
    assert.match(neverUploaded.message, /no longer matches its manifest/);
    const uploaded = compileGui(bp, { atlas: { ...atlas.manifest, image: "rbxassetid://9" }, atlasStale: true });
    assert.equal(findNode(uploaded.model, "CoinIcon")!.className, "Frame", "a stale atlas is never drawn from");
    assert.match(uploaded.qa.issues.find((i) => i.code === "icon-atlas-missing")!.message, /changed after its upload was recorded/);
  });

  it("knocks in a button icon match the button as its gradient shows it behind the icon", () => {
    type Kp = { time: number; color: number[] };
    const seqAt = (kps: Kp[], t: number): number[] => {
      for (let i = 1; i < kps.length; i++) {
        const [a, b] = [kps[i - 1]!, kps[i]!];
        if (t <= b.time) return a.color.map((c, j) => c + (b.color[j]! - c) * ((t - a.time) / (b.time - a.time || 1)));
      }
      return kps[kps.length - 1]!.color;
    };
    const rgb = (n: RojoModelNode) => (n.properties?.BackgroundColor3 as { Color3: number[] }).Color3;
    for (const style of GUI_STYLES) {
      const res = compileGui({ name: "T", theme: { base: "minimal-dark", style }, children: [{ kind: "button", name: "Opts", text: "", icon: "settings", size: [0.1, 0.1] }] });
      const btn = findNode(res.model, "Opts")!;
      const grad = btn.children!.find((c) => c.className === "UIGradient");
      const mult = grad ? seqAt((grad.properties?.Color as { ColorSequence: { keypoints: Kp[] } }).ColorSequence.keypoints, 0.5) : [1, 1, 1];
      const want = rgb(btn).map((c, i) => c * mult[i]!);
      const knock = findNode(btn, "SettingsIcon")!.children!.find((c) => /Knock$/.test(c.name!))!;
      assert.ok(rgb(knock).every((c, i) => Math.abs(c - want[i]!) < 1.5 / 255), `${style}: knock ${rgb(knock)} on ${want}`);
    }
  });

  it("9-slice buttons keep their text as a Label and show their icon, centred when it is the only content", () => {
    const skin = { image: "rbxassetid://5", sliceCenter: [8, 8, 24, 24] as [number, number, number, number] };
    const res = compileGui({
      name: "T",
      children: [
        { kind: "button", name: "Buy", text: "Buy", nineSlice: skin, size: [0.3, 0.1] },
        { kind: "button", name: "Gear", text: "", icon: "settings", nineSlice: skin, size: [0.1, 0.1] },
        { kind: "button", name: "Cart", text: "Cart", icon: "cart", nineSlice: skin, size: [0.3, 0.1] },
      ],
    });
    const buy = findNode(res.model, "Buy")!;
    assert.equal(buy.className, "ImageButton");
    assert.equal(findNode(buy, "Label")!.properties?.Text, "Buy");
    const gear = findNode(res.model, "Gear")!;
    const glyph = findNode(gear, "SettingsIcon")!;
    assert.deepEqual(glyph.properties?.AnchorPoint, { Vector2: [0.5, 0.5] });
    assert.deepEqual(glyph.properties?.Position, { UDim2: [[0.5, 0], [0.5, 0]] });
    assert.equal(findNode(gear, "Label"), undefined);
    const cart = findNode(res.model, "Cart")!;
    assert.ok(findNode(cart, "CartIcon"));
    assert.equal(findNode(cart, "Label")!.properties?.Text, "Cart");
    assert.ok(cart.children!.some((c) => c.className === "UIListLayout"));
    assert.deepEqual(res.qa.issues.filter((i) => i.severity === "error"), []);
  });

  it("close and add buttons carry the close and plus icons instead of X and + text", () => {
    const shop = compileGui({ template: "shop" });
    const close = findNode(shop.model, "CloseButton")!;
    assert.equal(close.properties?.Text, "");
    assert.equal(findNode(close, "CloseIcon")!.children!.filter((c) => c.className === "Frame").length, 2);
    const hud = compileGui({ template: "hud" });
    const add = findNode(hud.model, "AddButton")!;
    assert.equal(add.properties?.Text, "");
    assert.ok(findNode(add, "PlusIcon"));
    assert.ok(findNode(add, "PlusIcon")!.children!.slice(1).every((p) => bgOf(p) === parseColor("#FFFFFF").join() || bgOf(p) === parseColor("#0F172A").join()));
  });

  it("currency pills pick their icon from the currency name; an explicit icon wins", () => {
    const res = compileGui({
      template: "hud",
      currencies: [
        { name: "Coins", amount: "10" },
        { name: "Gems", amount: "5" },
        { name: "Wins", amount: "3" },
        { name: "Tickets", amount: "2", icon: "star" },
      ],
    });
    assert.ok(findNode(findNode(res.model, "Coins")!, "CoinIcon"));
    assert.ok(findNode(findNode(res.model, "Gems")!, "GemIcon"));
    assert.ok(findNode(findNode(res.model, "Wins")!, "TrophyIcon"));
    assert.ok(findNode(findNode(res.model, "Tickets")!, "StarIcon"));
  });

  it("guesses currency icons from whole words of the name, PascalCase included, and falls back to coin", () => {
    const cases: Array<[string, string]> = [
      ["Coins", "coin"],
      ["SuperGems", "gem"],
      ["Diamonds", "gem"],
      ["Monkey Bucks", "cash"],
      ["Wins", "trophy"],
      ["Wings", "coin"],
      ["Winter Tokens", "coin"],
      ["Kills", "skull"],
      ["Rebirths", "refresh"],
      ["StarShards", "star"],
      ["Lives", "heart"],
      ["Energy", "bolt"],
      ["Monkeys", "coin"],
      ["Keys", "key"],
    ];
    for (const [name, icon] of cases) assert.equal(currencyIcon(name), icon, name);
  });

  it("buttons take a leading icon and move their text to a Label that fills the rest; empty text makes an icon-only button", () => {
    const res = compileGui({
      name: "T",
      children: [
        { kind: "button", name: "Buy", text: "Buy", icon: "cart", size: [0.3, 0.1] },
        { kind: "button", name: "Options", text: "", icon: "settings", size: [0.08, 0.08] },
      ],
    });
    const buy = findNode(res.model, "Buy")!;
    assert.equal(buy.properties?.Text, "");
    const layout = buy.children!.find((c) => c.className === "UIListLayout")!;
    assert.equal(layout.properties?.FillDirection, "Horizontal");
    const icon = buy.children!.find((c) => c.name === "CartIcon")!;
    const label = buy.children!.find((c) => c.name === "Label")!;
    assert.equal(label.className, "TextLabel");
    assert.equal(label.properties?.Text, "Buy");
    assert.ok(label.children!.some((c) => c.className === "UIFlexItem" && c.properties?.FlexMode === "Fill"));
    assert.ok((icon.properties?.LayoutOrder as number) < (label.properties?.LayoutOrder as number));
    const options = findNode(res.model, "Options")!;
    assert.equal(options.properties?.Text, "");
    assert.ok(!options.children!.some((c) => c.className === "UIListLayout" || c.name === "Label"));
    assert.ok(findNode(options, "SettingsIcon"));
    assert.deepEqual(res.qa.issues.filter((i) => i.severity === "error"), []);
  });

  it("keeps a bar's label clear of its icon, centred in the rest of the bar", () => {
    const span = (icon?: string): [number, number] => {
      const res = compileGui({ name: "T", children: [{ kind: "bar", name: "Xp", size: [0.6, 0.1], label: "Level 8: 1,240 / 2,000 XP", ...(icon ? { icon } : {}) }] });
      const p = findNode(res.model, "BarLabel")!.properties as { Size: { UDim2: number[][] }; Position: { UDim2: number[][] }; AnchorPoint: { Vector2: number[] } };
      const w = p.Size.UDim2[0]![0]!;
      const x = p.Position.UDim2[0]![0]! - p.AnchorPoint.Vector2[0]! * w;
      return [x, x + w];
    };
    const [l0, r0] = span();
    assert.ok(Math.abs(l0 + r0 - 1) < 1e-9, "centred on the bar without an icon");
    // The icon is centred on the bar's left end, 1.5 bar heights tall and at most 0.26 of the bar wide: it reaches 0.13 in.
    const [l1, r1] = span("star");
    assert.ok(l1 >= 0.125, `the label starts at ${l1}, under the icon`);
    assert.ok(r1 >= 0.95 && r1 <= 0.97, `and still runs to the right end (${r1})`);
  });

  it("keeps a bar's label clear of its icon whatever the bar's shape", () => {
    // Pixel boxes inside a bar W x H, sized as Roblox does: size, then a square fitted inside it, then position and anchor.
    type Props = { Size: { UDim2: number[][] }; Position: { UDim2: number[][] }; AnchorPoint?: { Vector2: number[] } };
    const span = (n: RojoModelNode, w: number, h: number): [number, number] => {
      const p = n.properties as unknown as Props;
      let bw = p.Size.UDim2[0]![0]! * w + p.Size.UDim2[0]![1]!;
      const bh = p.Size.UDim2[1]![0]! * h + p.Size.UDim2[1]![1]!;
      if (n.children?.some((c) => c.className === "UIAspectRatioConstraint")) bw = Math.min(bw, bh);
      const x = p.Position.UDim2[0]![0]! * w + p.Position.UDim2[0]![1]! - (p.AnchorPoint?.Vector2[0] ?? 0) * bw;
      return [x, x + bw];
    };
    const bar = findNode(compileGui({ name: "T", children: [{ kind: "bar", name: "Xp", size: [0.6, 0.1], label: "Level 8: 1,240 / 2,000 XP", icon: "star" }] }).model, "Xp")!;
    const icon = bar.children!.find((c) => c.name === "StarIcon")!;
    const label = bar.children!.find((c) => c.name === "BarLabel")!;
    // From long and thin to as chunky as a HUD bar gets on a tablet (about 4:1) and beyond.
    for (const shape of [10, 6, 4.3, 3, 2]) {
      const [w, h] = [300, 300 / shape];
      const [, iconRight] = span(icon, w, h);
      const [labelLeft] = span(label, w, h);
      assert.ok(iconRight <= labelLeft, `${shape}:1 bar: the icon reaches ${iconRight.toFixed(1)} px, the label starts at ${labelLeft.toFixed(1)} px`);
    }
    // Long thin bars keep the full-size icon: 1.5 bar heights.
    const [l10, r10] = span(icon, 300, 30);
    assert.equal(r10 - l10, 45);
  });

  it("bars show the icon over their left end, toasts lead with it, slots hold it in the icon area", () => {
    const res = compileGui({
      name: "T",
      children: [
        { kind: "bar", name: "Health", icon: "heart", size: [0.3, 0.05] },
        { kind: "toast", name: "Toast", icon: "trophy", text: "Quest complete", size: [0.3, 0.08] },
        { kind: "slot", name: "Slot", icon: "sword", size: [0.1, 0.15] },
        { kind: "grid", name: "Grid", size: [0.4, 0.4], items: [{ name: "Gem Pack", icon: "gem" }, { name: "Custom", icon: "rbxassetid://123" }] },
      ],
    });
    const bar = findNode(res.model, "Health")!;
    const heart = findNode(bar, "HeartIcon")!;
    assert.deepEqual(heart.properties?.Position, { UDim2: [[0, 0], [0.5, 0]] });
    assert.ok((heart.properties?.ZIndex as number) > (findNode(bar, "BarLabel")!.properties?.ZIndex as number));
    assert.ok(findNode(findNode(res.model, "Toast")!, "TrophyIcon"));
    assert.ok(findNode(findNode(findNode(res.model, "Slot")!, "IconArea")!, "SwordIcon"));
    assert.ok(findNode(findNode(findNode(res.model, "GemPack")!, "IconArea")!, "GemIcon"));
    const custom = findNode(findNode(res.model, "Custom")!, "IconArea")!;
    assert.equal(custom.className, "ImageLabel");
    assert.equal(custom.properties?.Image, "rbxassetid://123");
    assert.deepEqual(res.qa.issues.filter((i) => i.severity === "error"), []);
  });

  it("an uploaded atlas turns icons into ImageLabels; without one, content icons raise a single icon-atlas-missing warning", () => {
    const atlas = renderIconAtlas({ icons: ["coin", "gem", "plus"] });
    const uploadedManifest: IconAtlasManifest = { ...atlas.manifest, image: "rbxassetid://42" };
    const bp: GuiBlueprint = {
      name: "T",
      children: [
        { kind: "currency", name: "Coins", size: [0.3, 0.12] },
        { kind: "icon", name: "GemGlyph", icon: "gem", size: [0.05, 0.05] },
      ],
    };
    const native = compileGui(bp);
    const missing = native.qa.issues.filter((i) => i.code === "icon-atlas-missing");
    assert.equal(missing.length, 1, JSON.stringify(native.qa.issues));
    assert.match(missing[0]!.message, /coin, gem/);
    assert.match(missing[0]!.message, /mode=icons/);
    assert.equal(native.qa.score, 100, "a pending upload is listed but costs nothing (ADR-041)");
    assert.equal(findNode(native.model, "CoinIcon")!.className, "Frame");

    const uploaded = compileGui(bp, { atlas: uploadedManifest });
    const coin = findNode(uploaded.model, "CoinIcon")!;
    assert.equal(coin.className, "ImageLabel");
    assert.equal(coin.properties?.Image, "rbxassetid://42");
    assert.deepEqual(coin.properties?.ImageRectOffset, { Vector2: uploadedManifest.icons.coin!.offset });
    assert.ok(findNode(uploaded.model, "PlusIcon")!.properties?.ImageColor3, "system icons are tinted");
    assert.deepEqual(uploaded.qa.issues, []);
    assert.deepEqual(uploaded.icons.fromAtlas, ["coin", "gem", "plus"]);

    const notUploaded = compileGui(bp, { atlas: atlas.manifest });
    assert.match(notUploaded.qa.issues.find((i) => i.code === "icon-atlas-missing")!.message, /not uploaded/);
    const partial = compileGui({ ...bp, children: [...bp.children!, { kind: "icon", name: "Life", icon: "heart" }] }, { atlas: uploadedManifest });
    assert.match(partial.qa.issues.find((i) => i.code === "icon-atlas-missing")!.message, /heart/);
    assert.deepEqual(compileGui({ name: "T", children: [{ kind: "icon", name: "Dismiss", icon: "close" }] }).qa.issues, [], "system icons look right natively");
  });

  it("GUI_QA_RULES lists exactly the codes the GUI compiler and QA can report", () => {
    const source = readFileSync(new URL("../src/core/gui.ts", import.meta.url), "utf8");
    const codes = new Set([...source.matchAll(/code: "([a-z-]+)"/g)].map((m) => m[1]));
    assert.deepEqual([...codes].sort(), [...GUI_QA_RULES].sort());
  });

  it("gui_build mode=icons dry run lists the set and the files it would write, and writes nothing", async () => {
    const dir = copyFixture("native-basic");
    try {
      const res = parseResult(await toolCaller(dir)("gui_build", { mode: "icons" }));
      assert.equal(res.isError, false, res.summary);
      assert.match(res.summary, /246 icons .* the 64 core ones/);
      assert.match(res.summary, /renders 64 as a 3d atlas/);
      assert.equal(res.data.dry_run, true);
      assert.equal((res.data.system as string[]).length, 56);
      assert.equal((res.data.content as string[]).length, 190);
      assert.equal((res.data.extended as string[]).length, 182);
      assert.ok((res.data.extended as string[]).includes("piggy-bank"));
      assert.deepEqual(res.data.files, { png: "assets/ui/icons/icons.png", manifest: "assets/ui/icons/icons.json", svg_dir: "assets/ui/icons/icons" });
      assert.deepEqual(res.data.atlas, { status: "not-rendered" });
      assert.equal(existsSync(join(dir, "assets")), false);
    } finally {
      cleanup(dir);
    }
  });

  it("gui_build mode=icons writes the atlas, records the upload, keeps it across identical renders and uses it in builds", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      const icons = ["coin", "gem", "plus", "close"];
      const wrote = parseResult(await call("gui_build", { mode: "icons", write: true, icons, icon_finish: "chunky" }));
      assert.equal(wrote.isError, false, wrote.summary);
      assert.ok(JSON.stringify(wrote.data).length < 3000, "no image bytes in the result");
      const png = readFileSync(join(dir, "assets/ui/icons/icons.png"));
      const manifestPath = join(dir, "assets/ui/icons/icons.json");
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as IconAtlasManifest;
      assert.equal(manifest.sha256, sha256(png));
      assert.deepEqual(Object.keys(manifest.icons).sort(), [...icons].sort());
      assert.deepEqual(readdirSync(join(dir, "assets/ui/icons/icons")).sort(), ["close.svg", "coin.svg", "gem.svg", "plus.svg"]);

      const planned = parseResult(await call("gui_build", { mode: "icons", atlas_image: "12345" }));
      assert.equal(planned.data.dry_run, true);
      assert.equal(JSON.parse(readFileSync(manifestPath, "utf8")).image, undefined);
      const bad = parseResult(await call("gui_build", { mode: "icons", atlas_image: "my-image", write: true }));
      assert.equal(bad.isError, true);
      const recorded = parseResult(await call("gui_build", { mode: "icons", atlas_image: "12345", write: true }));
      assert.equal(recorded.isError, false, recorded.summary);
      assert.equal(JSON.parse(readFileSync(manifestPath, "utf8")).image, "rbxassetid://12345");

      const blueprint = { name: "Wallet", children: [{ kind: "currency", name: "Coins", size: [0.3, 0.08] }] };
      const model = await writtenGui(call, dir, blueprint);
      assert.equal(findNode(model, "CoinIcon")!.className, "ImageLabel");
      assert.equal(findNode(model, "CoinIcon")!.properties?.Image, "rbxassetid://12345");

      const same = parseResult(await call("gui_build", { mode: "icons", write: true, icons, icon_finish: "chunky" }));
      assert.match(same.summary, /upload kept/);
      assert.equal(JSON.parse(readFileSync(manifestPath, "utf8")).image, "rbxassetid://12345");
      const changed = parseResult(await call("gui_build", { mode: "icons", write: true, icons, icon_finish: "sticker" }));
      assert.match(changed.summary, /rbxassetid:\/\/12345 was dropped; upload the PNG again/);
      assert.equal(JSON.parse(readFileSync(manifestPath, "utf8")).image, undefined);

      await call("gui_build", { mode: "icons", atlas_image: "rbxassetid://777", write: true });
      appendFileSync(join(dir, "assets/ui/icons/icons.png"), Buffer.from([0]));
      const stale = parseResult(await call("gui_build", { blueprint, format: "model.json" }));
      assert.equal(findNode(await writtenGui(call, dir, blueprint), "CoinIcon")!.className, "Frame");
      const qa = stale.data.qa as { issues: Array<{ code: string; message: string }> };
      assert.match(qa.issues.find((i) => i.code === "icon-atlas-missing")!.message, /changed after/);
    } finally {
      cleanup(dir);
    }
  });

  it("gui_build mode=icons keeps a recorded upload when the same pixels come back as different PNG bytes", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      const icons = ["coin", "gem"];
      await call("gui_build", { mode: "icons", write: true, icons });
      await call("gui_build", { mode: "icons", atlas_image: "12345", write: true });
      // Another zlib build deflates the same pixels differently, as if an earlier Node wrote this PNG.
      const pngPath = join(dir, "assets/ui/icons/icons.png");
      const manifestPath = join(dir, "assets/ui/icons/icons.json");
      const older = recompress(readFileSync(pngPath), 1);
      assert.ok(!older.equals(readFileSync(pngPath)), "different bytes");
      writeFileSync(pngPath, older);
      writeFileSync(manifestPath, JSON.stringify({ ...JSON.parse(readFileSync(manifestPath, "utf8")), sha256: sha256(older) }));
      const again = parseResult(await call("gui_build", { mode: "icons", write: true, icons }));
      assert.equal(again.isError, false, again.summary);
      assert.match(again.summary, /upload kept/);
      assert.equal(again.data.upload, "kept");
      const after = JSON.parse(readFileSync(manifestPath, "utf8")) as IconAtlasManifest;
      assert.equal(after.image, "rbxassetid://12345");
      assert.equal(after.sha256, sha256(readFileSync(pngPath)));
    } finally {
      cleanup(dir);
    }
  });

  it("gui_build mode=icons dry run renders in memory and says whether the upload stays and which SVGs would go", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      await call("gui_build", { mode: "icons", write: true, icons: ["coin", "gem", "plus"] });
      await call("gui_build", { mode: "icons", atlas_image: "12345", write: true });
      const manifestPath = join(dir, "assets/ui/icons/icons.json");
      const before = readFileSync(manifestPath, "utf8");
      const same = parseResult(await call("gui_build", { mode: "icons", icons: ["coin", "gem", "plus"] }));
      assert.equal(same.data.dry_run, true);
      assert.deepEqual(same.data.plan, { icons: 3, finish: "3d", cell: 128, size: [384, 128], upload: "kept", svgs_removed: [] });
      assert.match(same.summary, /upload stays/);
      const fewer = parseResult(await call("gui_build", { mode: "icons", icons: ["coin"] }));
      const plan = fewer.data.plan as { upload: string; dropped_image?: string; svgs_removed: string[] };
      assert.equal(plan.upload, "needed");
      assert.equal(plan.dropped_image, "rbxassetid://12345");
      assert.deepEqual(plan.svgs_removed, ["gem.svg", "plus.svg"]);
      assert.match(fewer.summary, /rbxassetid:\/\/12345 would be dropped/);
      assert.match(fewer.summary, /gem\.svg, plus\.svg/);
      assert.equal(readFileSync(manifestPath, "utf8"), before, "a dry run writes nothing");
      assert.ok(existsSync(join(dir, "assets/ui/icons/icons/gem.svg")));
      const wrote = parseResult(await call("gui_build", { mode: "icons", write: true, icons: ["coin"] }));
      assert.deepEqual(wrote.data.svgs_removed, ["gem.svg", "plus.svg"]);
      assert.equal(wrote.data.dropped_image, "rbxassetid://12345");
    } finally {
      cleanup(dir);
    }
  });

  it("gui_build mode=icons renders again in the recorded finish and cell unless asked for others", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      await call("gui_build", { mode: "icons", write: true, icons: ["coin", "gem"], icon_finish: "flat", icon_cell: 64 });
      await call("gui_build", { mode: "icons", atlas_image: "12345", write: true });
      const plan = async (args: Record<string, unknown>) => parseResult(await call("gui_build", { mode: "icons", icons: ["coin", "gem"], ...args })).data.plan as { finish: string; cell: number; upload: string };
      const same = await plan({});
      assert.deepEqual([same.finish, same.cell, same.upload], ["flat", 64, "kept"], "the same look, so the upload stays");
      const other = await plan({ icon_finish: "3d" });
      assert.equal(other.finish, "3d");
      assert.equal(other.cell, 64, "the cell stays unless asked");
      assert.equal((await plan({ icon_cell: 128 })).finish, "flat");
      writeFileSync(join(dir, "assets/ui/icons/icons.json"), "{ not json");
      const broken = await plan({});
      assert.deepEqual([broken.finish, broken.cell], ["3d", 128], "an unreadable manifest records nothing");
    } finally {
      cleanup(dir);
    }
  });

  it("gui_build reads only a well-formed atlas manifest and says what is wrong with a broken one", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      await call("gui_build", { mode: "icons", write: true, icons: ["coin"] });
      const manifestPath = join(dir, "assets/ui/icons/icons.json");
      const good = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
      const blueprint = { name: "Wallet", children: [{ kind: "currency", name: "Coins", size: [0.3, 0.08] }] };
      const broken: Array<[Record<string, unknown>, RegExp]> = [
        [{ image: "my-image" }, /image/],
        [{ finish: "glossy" }, /finish/],
        [{ cell: 100 }, /cell/],
        [{ size: [128] }, /size/],
        [{ icons: { coin: { offset: "0,0", size: [128, 128] } } }, /coin/],
        [{ icons: { coin: { offset: [1024, 0], size: [128, 128] } } }, /coin/],
      ];
      for (const [patch, reason] of broken) {
        writeFileSync(manifestPath, JSON.stringify({ ...good, image: "rbxassetid://5", ...patch }));
        const listed = parseResult(await call("gui_build", { mode: "icons" }));
        const atlas = listed.data.atlas as { status: string; reason?: string };
        assert.equal(atlas.status, "invalid", JSON.stringify(patch));
        assert.match(atlas.reason ?? "", reason);
        for (const format of ["model.json", "luau"]) {
          const built = parseResult(await call("gui_build", { blueprint, format }));
          assert.equal(built.isError, false, built.summary);
        }
        const built = parseResult(await call("gui_build", { blueprint, format: "model.json" }));
        assert.equal(findNode(await writtenGui(call, dir, blueprint), "CoinIcon")!.className, "Frame");
        const qa = built.data.qa as { issues: Array<{ code: string; message: string }> };
        assert.match(qa.issues.find((i) => i.code === "icon-atlas-missing")!.message, /manifest is not usable/);
        const record = parseResult(await call("gui_build", { mode: "icons", atlas_image: "77", write: true }));
        assert.equal(record.isError, true, JSON.stringify(patch));
        assert.match(record.summary, reason);
      }
      writeFileSync(manifestPath, JSON.stringify({ ...good, image: "4242" }));
      assert.equal(findNode(await writtenGui(call, dir, blueprint), "CoinIcon")!.properties?.Image, "rbxassetid://4242", "a bare id reads as rbxassetid");
    } finally {
      cleanup(dir);
    }
  });

  it("gui_build is annotated as destructive: mode=icons deletes SVGs and can drop a recorded upload", () => {
    const server = new McpServer({ name: "t", version: "0" });
    registerTools(server, { baseDir: ".", env: {}, session: () => new StudioSession(new PlanOnlyTransport("test")) });
    const tools = (server as unknown as { _registeredTools: Record<string, { annotations?: { destructiveHint?: boolean } }> })._registeredTools;
    assert.equal(tools.gui_build!.annotations?.destructiveHint, true);
  });

  it("gui_build mode=icons refuses unsafe set names, unknown icons and unknown finishes", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      for (const args of [
        { mode: "icons", icon_set: "../evil", write: true },
        { mode: "icons", icon_set: "Hud Icons", write: true },
        { mode: "icons", icons: ["dragon"], write: true },
      ]) {
        const res = parseResult(await call("gui_build", args));
        assert.equal(res.isError, true, JSON.stringify(args));
      }
      assert.equal(existsSync(join(dir, "assets")), false);
    } finally {
      cleanup(dir);
    }
  });
});

describe("anti-slop QA rules", () => {
  type Issue = { code: string; node: string; message: string; severity: string };
  const at = (res: { qa: { issues: Issue[] } }, code: string): Issue[] => res.qa.issues.filter((i) => i.code === code);

  it("warns about filler copy in labels, buttons and placeholders, and leaves real copy alone", () => {
    const line = (name: string, y: number, text: string): GuiNode => ({ kind: "label", name, pos: [0.05, y], size: [0.4, 0.08], text });
    const res = compileGui({
      name: "Filler",
      children: [
        line("Blurb", 0.02, "Lorem ipsum dolor sit amet"),
        { kind: "button", name: "Buy", pos: [0.5, 0.02], size: [0.3, 0.12], text: "Button" },
        line("Owner", 0.12, "Made by John Doe"),
        { kind: "input", name: "Search", pos: [0.05, 0.22], size: [0.4, 0.1] },
        line("First", 0.34, "Item 1"),
        line("Brand", 0.44, "ACME Corp"),
        line("Note", 0.54, "TODO: real reward"),
        line("Streak", 0.64, "Day 1"),
        line("Column", 0.74, "Name"),
        line("Rank", 0.84, "#1"),
        { kind: "input", name: "Code", pos: [0.5, 0.74], size: [0.3, 0.1], placeholder: "Enter code" },
      ],
    });
    const hits = at(res, "placeholder-copy");
    assert.deepEqual(hits.map((i) => i.node).sort(), ["Blurb", "Brand", "Buy", "First", "Note", "Owner", "Search"]);
    assert.ok(hits.every((i) => i.severity === "warning"));
    assert.match(hits.find((i) => i.node === "Search")!.message, /PlaceholderText "Enter text\.\.\."/);
    assert.match(hits.find((i) => i.node === "Buy")!.message, /Text "Button"/);
  });

  it("lets text ask for the theme's display or body font by role", () => {
    const res = compileGui({
      name: "Roles",
      theme: "fantasy",
      children: [
        { kind: "label", name: "Big", size: [0.5, 0.1], text: "Dragon's Keep", font: "display" },
        { kind: "label", name: "Small", pos: [0, 0.2], size: [0.5, 0.1], text: "Hold the gate", font: "body" },
      ],
    });
    assert.match(JSON.stringify(findNode(res.model, "Big")!.properties?.FontFace), /Fondamento/);
    assert.match(JSON.stringify(findNode(res.model, "Small")!.properties?.FontFace), /Merriweather/);
  });

  it("warns once per screen when text mixes more than three font families; weights of one family count once", () => {
    const lines = (fonts: string[]): GuiNode[] =>
      fonts.map((font, i) => ({ kind: "label", name: `Line${i + 1}`, pos: [0.05, 0.05 + i * 0.12], size: [0.6, 0.1], text: "Welcome back", font }));
    const mixed = compileGui({ name: "Ransom", children: lines(["Arcade", "Bangers", "Creepster", "Oswald"]) });
    const hits = at(mixed, "font-overload");
    assert.equal(hits.length, 1);
    assert.equal(hits[0]!.node, "Ransom");
    assert.match(hits[0]!.message, /4 font families \(Bangers, Creepster, Oswald, PressStart2P\)/);
    assert.deepEqual(at(compileGui({ name: "Trio", children: lines(["Arcade", "Bangers", "Oswald"]) }), "font-overload"), []);
    assert.deepEqual(at(compileGui({ name: "Weights", children: lines(["Gotham", "GothamBold", "GothamMedium", "GothamBlack", "Oswald"]) }), "font-overload"), []);

    const label = (name: string, font: Record<string, unknown>): RojoModelNode => ({
      name,
      className: "TextLabel",
      properties: { Size: { UDim2: [[0.5, 0], [0.1, 0]] }, Text: "Welcome back", ...font },
    });
    const family = (f: string) => ({ FontFace: { Font: { family: `rbxasset://fonts/families/${f}.json`, weight: "Regular", style: "Normal" } } });
    const handMade: RojoModelNode = {
      name: "Hand",
      className: "ScreenGui",
      properties: { ZIndexBehavior: { Enum: "Sibling" } },
      children: [label("A", family("Bangers")), label("B", family("Creepster")), label("C", { Font: { Enum: "Oswald" } }), label("D", { Font: "Merriweather" })],
    };
    assert.equal(analyzeGui(handMade).issues.filter((i) => i.code === "font-overload").length, 1, "reads FontFace and legacy Font");
  });

  it("look rules: unstyled Roblox defaults and one-brightness surfaces grade B (ADR-041)", () => {
    const frame = (name: string, props: Record<string, unknown> = {}): RojoModelNode => ({ name, className: "Frame", properties: { Size: { UDim2: [[0.2, 0], [0.1, 0]] }, ...props } });
    const fill = (rgb: [number, number, number]) => ({ BackgroundColor3: { Color3: rgb } });
    const screen = (children: RojoModelNode[]): RojoModelNode => ({ name: "Hand", className: "ScreenGui", properties: { ZIndexBehavior: { Enum: "Sibling" } }, children });
    const grey = analyzeGui(screen([frame("Plain"), { name: "Title", className: "TextLabel", properties: { Text: "Shop", BackgroundTransparency: 1 } }]));
    assert.equal(at({ qa: grey } as never, "gui-default-style").length, 1);
    assert.match(grey.issues.find((i) => i.code === "gui-default-style")!.message, /2 node\(s\).*Plain, Title/);
    assert.equal(grey.grade, "B");
    const flat = analyzeGui(screen(Array.from({ length: 6 }, (_, i) => frame(`F${i}`, fill([0.2, 0.2, 0.21])))));
    assert.deepEqual(flat.issues.map((i) => i.code), ["gui-flat-surfaces"]);
    const layered = analyzeGui(screen([0.1, 0.15, 0.2, 0.25, 0.3, 0.8].map((v, i) => frame(`L${i}`, fill([v, v, v])))));
    assert.deepEqual(layered.issues, []);
    // An empty-text button keeps no font to style; a transparent frame shows no fill.
    const quiet = analyzeGui(screen([{ name: "Hit", className: "TextButton", properties: { Text: "", ...fill([0.2, 0.6, 0.3]) } }, frame("Glass", { BackgroundTransparency: 1 })]));
    assert.deepEqual(quiet.issues.filter((i) => i.code.startsWith("gui-")), []);
  });

  it("high-gui-count counts one design view layer at a time, and every other layer in full (ADR-041)", () => {
    const labels = (n: number): RojoModelNode[] => Array.from({ length: n }, (_, i) => ({ name: `T${i}`, className: "TextLabel", properties: { Text: "x", BackgroundTransparency: 1 } }));
    const layer = (name: string, n: number, viewports?: string): RojoModelNode => ({ name, className: "Frame", properties: { BackgroundTransparency: 1 }, ...(viewports ? { attributes: { RGbloxViewports: viewports } } : {}), children: labels(n) });
    const screen = (children: RojoModelNode[]): RojoModelNode => ({ name: "Hud", className: "ScreenGui", children });
    const codes = (m: RojoModelNode) => analyzeGui(m).issues.filter((i) => i.code === "high-gui-count");
    assert.deepEqual(codes(screen([layer("Desktop", 100, "desktop"), layer("Phone", 100, "phone")])), [], "device frames are alternatives");
    const plain = codes(screen([layer("Desktop", 100), layer("Phone", 100)]));
    assert.match(plain[0]!.message, /^202 GuiObjects on screen at once/, "plain panels all count");
    assert.equal(codes(screen([layer("Desktop", 160, "desktop"), layer("Phone", 10, "phone")])).length, 1, "the largest view still counts");
  });

  it("warns when a rounded child is as round as its rounded parent, and skips pills, scale corners and square parents", () => {
    const res = compileGui({
      name: "Corners",
      children: [
        {
          kind: "panel",
          name: "Card",
          pos: [0.5, 0.5],
          size: [0.6, 0.6],
          anchor: [0.5, 0.5],
          aspectRatio: 1.5,
          cornerRadius: 12,
          children: [
            { kind: "button", name: "Same", pos: [0.05, 0.1], size: [0.4, 0.25], text: "Equip", cornerRadius: 12 },
            { kind: "button", name: "Rounder", pos: [0.55, 0.1], size: [0.4, 0.25], text: "Sell", cornerRadius: 16 },
            { kind: "button", name: "Nested", pos: [0.05, 0.6], size: [0.4, 0.25], text: "Trade", cornerRadius: 8 },
            { kind: "button", name: "Pill", pos: [0.55, 0.6], size: [0.4, 0.25], text: "Gift", cornerRadius: 99 },
          ],
        },
      ],
    });
    const hits = at(res, "radius-nesting");
    assert.deepEqual(hits.map((i) => i.node), ["Card"], "one warning per rounded parent");
    assert.match(hits[0]!.message, /2 rounded children of Card \(12px\) are as round or rounder: Same 12px, Rounder 16px/);

    const corner = (udim: [number, number]): RojoModelNode => ({ name: "UICorner", className: "UICorner", properties: { CornerRadius: { UDim: udim } } });
    const frame = (name: string, udim: [number, number] | undefined, kids: RojoModelNode[] = [], scale: [number, number] = [0.5, 0.3]): RojoModelNode => ({
      name,
      className: "Frame",
      properties: { Size: { UDim2: [[scale[0], 0], [scale[1], 0]] } },
      children: [...(udim ? [corner(udim)] : []), ...kids],
    });
    const handMade: RojoModelNode = {
      name: "Hand",
      className: "ScreenGui",
      properties: { ZIndexBehavior: { Enum: "Sibling" } },
      children: [
        frame("Circle", [0.5, 0], [frame("InCircle", [0, 12])]),
        frame("Pill", [0, 99], [frame("InPill", [0, 12])]),
        frame("Square", [0, 0], [frame("InSquare", [0, 12])]),
        frame("Round", [0, 12], [frame("Gap", undefined, [frame("Deep", [0, 12], [], [1, 1]), frame("Tucked", [0, 9])])]),
      ],
    };
    assert.deepEqual(
      analyzeGui(handMade).issues.filter((i) => i.code === "radius-nesting").map((i) => i.node),
      ["Round"],
    );
  });

  it("keeps a grid of same-radius slots at one radius-nesting warning, and skips pills drawn with an offset radius", () => {
    const corner = (r: number): RojoModelNode => ({ name: "UICorner", className: "UICorner", properties: { CornerRadius: { UDim: [0, r] } } });
    const slots: RojoModelNode[] = Array.from({ length: 20 }, (_v, i) => ({ name: `Slot${i + 1}`, className: "Frame", properties: { Size: { UDim2: [[0, 80], [0, 80]] } }, children: [corner(8)] }));
    const screen: RojoModelNode = {
      name: "Inv",
      className: "ScreenGui",
      properties: { ResetOnSpawn: false, ZIndexBehavior: { Enum: "Sibling" } },
      children: [
        {
          name: "Card",
          className: "Frame",
          properties: { Size: { UDim2: [[0.6, 0], [0.7, 0]] }, Position: { UDim2: [[0.2, 0], [0.15, 0]] } },
          children: [
            corner(8),
            { name: "UIAspectRatioConstraint", className: "UIAspectRatioConstraint", properties: { AspectRatio: 1.4 } },
            { name: "Grid", className: "ScrollingFrame", properties: { Size: { UDim2: [[1, 0], [0.8, 0]] }, AutomaticCanvasSize: { Enum: "Y" } }, children: [{ name: "UIGridLayout", className: "UIGridLayout", properties: {} }, ...slots] },
            { name: "Buy", className: "TextButton", properties: { Size: { UDim2: [[0, 160], [0, 44]] }, Position: { UDim2: [[0.3, 0], [0.85, 0]] }, Text: "Buy" }, children: [corner(22)] },
          ],
        },
      ],
    };
    const qa = analyzeGui(screen);
    const hits = qa.issues.filter((i) => i.code === "radius-nesting");
    assert.equal(hits.length, 1, JSON.stringify(hits));
    assert.match(hits[0]!.message, /^20 rounded children of Card/);
    assert.ok(!hits[0]!.message.includes("Buy"), "a 44px-tall button with a 22px radius is a pill");
  });

  it("leaves chat prompts, TBD dates and words that merely contain todo alone", () => {
    const res = compileGui({
      name: "Copy",
      children: [
        { kind: "input", name: "Chat", pos: [0.05, 0.05], size: [0.5, 0.1], placeholder: "Type here to chat" },
        { kind: "label", name: "Next", pos: [0.05, 0.2], size: [0.5, 0.1], text: "Next tournament: TBD" },
        { kind: "label", name: "List", pos: [0.05, 0.35], size: [0.5, 0.1], text: "Your todo list" },
        { kind: "label", name: "Note", pos: [0.05, 0.5], size: [0.5, 0.1], text: "TODO: write the reward" },
      ],
    });
    assert.deepEqual(at(res, "placeholder-copy").map((i) => i.node), ["Note"]);
  });

  it("reads a button's own Label, not a notification badge, when looking for a typed symbol", () => {
    const button: RojoModelNode = {
      name: "Inbox",
      className: "ImageButton",
      properties: { Size: { UDim2: [[0, 60], [0, 60]] }, Image: "rbxassetid://1" },
      children: [{ name: "Badge", className: "TextLabel", properties: { Text: "!", Size: { UDim2: [[0, 18], [0, 18]] } } }],
    };
    const qa = analyzeGui({ name: "S", className: "ScreenGui", properties: { ResetOnSpawn: false, ZIndexBehavior: { Enum: "Sibling" } }, children: [button] });
    assert.deepEqual(qa.issues.filter((i) => i.code === "text-glyph-button"), []);
  });

  it("warns about buttons labelled with a lone symbol and names the icon to use", () => {
    const btn = (name: string, text: string, extra: Partial<GuiNode> = {}): GuiNode => ({ kind: "button", name, text, size: [0.09, 1], ...extra });
    const res = compileGui({
      name: "Glyphs",
      children: [
        {
          kind: "frame",
          name: "Row",
          size: [1, 0.2],
          layout: { kind: "list", direction: "Horizontal", padding: 0.01 },
          children: [
            btn("CloseButton", "X"),
            btn("AddCoins", "+"),
            btn("Back", "<"),
            btn("Help", "?"),
            btn("More", "..."),
            btn("Skill_X", "X"),
            btn("Buy", "Buy +1"),
            btn("Dismiss", "", { icon: "close" }),
            btn("Quit", "✖"),
            btn("ExitPanel", "x", { nineSlice: { image: "rbxassetid://1" } }),
          ],
        },
      ],
    });
    const hits = at(res, "text-glyph-button");
    assert.deepEqual(hits.map((i) => i.node).sort(), ["Row.AddCoins", "Row.Back", "Row.CloseButton", "Row.ExitPanel", "Row.Help", "Row.More"]);
    const msg = (n: string) => hits.find((i) => i.node === `Row.${n}`)!.message;
    assert.match(msg("CloseButton"), /icon: "close"/);
    assert.match(msg("ExitPanel"), /icon: "close"/);
    assert.match(msg("AddCoins"), /icon: "plus"/);
    assert.match(msg("Back"), /icon: "chevron-left"/);
    assert.match(msg("Help"), /icon: "question"/);
    assert.match(msg("More"), /icon: "menu"/);
    assert.ok(res.qa.issues.some((i) => i.code === "emoji-text" && i.node === "Row.Quit"), "an emoji glyph stays an emoji error");
  });
});

describe("screen templates", () => {
  const NEW_SCREENS = ["main-menu", "pause", "results", "codes", "rebirth"];
  const SLOP = ["placeholder-copy", "font-overload", "radius-nesting", "text-glyph-button"];

  it("adds main-menu, pause, results, codes and rebirth to the twelve screens", () => {
    assert.equal(GUI_TEMPLATES.length, 17);
    for (const t of NEW_SCREENS) assert.ok((GUI_TEMPLATES as readonly string[]).includes(t), t);
  });

  it("builds every template in every theme and style without filler copy, glyph buttons, font overload or corners as round as their parent's", () => {
    const themes: GuiBlueprint["theme"][] = [...Object.keys(GUI_THEMES), ...GUI_STYLES.map((style) => ({ base: "minimal-dark", style }))];
    for (const template of GUI_TEMPLATES) {
      for (const theme of themes) {
        const res = compileGui({ template, theme });
        assert.deepEqual(res.qa.issues.filter((i) => SLOP.includes(i.code)), [], `${template}/${JSON.stringify(theme)}`);
      }
    }
  });

  it("lays out every template's top-level pieces without overlaps on phone, tablet and desktop", () => {
    type Box = [number, number, number, number];
    const ud = (v: unknown): number[] => ((v as { UDim2?: number[][] } | undefined)?.UDim2 ?? [[0, 0], [0, 0]]).flat();
    /** Roblox's sizing as gui_build's QA models it: scale and offset, then UISizeConstraint, then the aspect ratio. */
    const box = (n: RojoModelNode, [vw, vh]: readonly [number, number]): Box => {
      const p = n.properties ?? {};
      const [sx, ox, sy, oy] = ud(p.Size);
      let [w, h] = [sx! * vw + ox!, sy! * vh + oy!];
      const limits = n.children?.find((c) => c.className === "UISizeConstraint")?.properties;
      const min = (limits?.MinSize as { Vector2?: number[] } | undefined)?.Vector2;
      const max = (limits?.MaxSize as { Vector2?: number[] } | undefined)?.Vector2;
      if (min) [w, h] = [Math.max(w, min[0]!), Math.max(h, min[1]!)];
      if (max) [w, h] = [Math.min(w, max[0]!), Math.min(h, max[1]!)];
      const aspect = n.children?.find((c) => c.className === "UIAspectRatioConstraint")?.properties?.AspectRatio as number | undefined;
      if (aspect) [w, h] = w / h > aspect ? [h * aspect, h] : [w, w / aspect];
      const [px, opx, py, opy] = ud(p.Position);
      const [ax, ay] = (p.AnchorPoint as { Vector2?: number[] } | undefined)?.Vector2 ?? [0, 0];
      const x = px! * vw + opx! - ax! * w;
      const y = py! * vh + opy! - ay! * h;
      return [x, y, x + w, y + h];
    };
    for (const template of GUI_TEMPLATES) {
      const { model } = compileGui({ template });
      const pieces = (model.children ?? []).filter((c) => !c.className.startsWith("UI") && c.properties?.Visible !== false);
      for (const [vp, size] of Object.entries(VIEWPORT_PRESETS)) {
        const boxes = pieces.map((c) => [c.name, box(c, size)] as const);
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const [a, b] = [boxes[i]![1], boxes[j]![1]];
            const overlap = Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.5 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5;
            assert.ok(!overlap, `${template} on ${vp}: ${boxes[i]![0]} [${a.map(Math.round)}] overlaps ${boxes[j]![0]} [${b.map(Math.round)}]`);
          }
        }
      }
    }
  });

  it("main-menu: the game's title in the display font, PLAY leading a column of icon buttons, news off to the right", () => {
    const res = compileGui({ template: "main-menu", title: "PET KINGDOM", theme: "cartoon", news: { title: "SEASON 2", body: "Dragon pets hatch from today." } });
    assert.equal(res.model.name, "MainMenuGui");
    const title = findNode(res.model, "GameTitle")!;
    assert.equal(title.properties?.Text, "PET KINGDOM");
    assert.deepEqual(title.properties?.FontFace, fontFaceFor(res.tokens.font), "the title uses the theme's display font");
    const column = findNode(res.model, "MenuButtons")!;
    const buttons = column.children!.filter((c) => c.className === "TextButton");
    assert.deepEqual(buttons.map((b) => b.name), ["PlayButton", "ShopButton", "CodesButton", "SettingsButton"]);
    for (const b of buttons) {
      assert.ok(b.children!.some((c) => /Icon$/.test(c.name ?? "")), `${b.name} has an icon`);
      assert.ok((findNode(b, "Label")!.properties?.Text as string).length > 2, `${b.name} has a word`);
    }
    assert.equal(findNode(buttons[0]!, "Label")!.properties?.Text, "PLAY");
    assert.equal(bgOf(buttons[0]!), parseColor(res.tokens.accent).join(), "PLAY is the accent action");
    assert.ok(buttons.slice(1).every((b) => bgOf(b) !== bgOf(buttons[0]!)), "the other entries are quieter");
    const sizeY = (n: RojoModelNode) => (n.properties?.Size as { UDim2: number[][] }).UDim2[1]![0]!;
    assert.ok(buttons.slice(1).every((b) => sizeY(b) < sizeY(buttons[0]!)), "PLAY is the tallest");
    const posX = (n: RojoModelNode) => (n.properties?.Position as { UDim2: number[][] }).UDim2[0]![0]!;
    assert.ok(posX(column) < 0.2, "the menu sits on the left");
    assert.ok(posX(findNode(res.model, "NewsCard")!) > 0.8, "the news card sits on the right");

    const custom = compileGui({ template: "main-menu", items: [{ name: "Start", icon: "play" }, { name: "Pets", icon: "paw" }] });
    const names = findNode(custom.model, "MenuButtons")!.children!.filter((c) => c.className === "TextButton").map((b) => b.name);
    assert.deepEqual(names, ["StartButton", "PetsButton"]);
    assert.ok(findNode(findNode(custom.model, "PetsButton")!, "PawIcon"));
  });

  it("pause: RESUME leads, quick sound toggles sit beside the actions, and there is no close cross", () => {
    const res = compileGui({ template: "pause" });
    assert.equal(res.model.name, "PauseGui");
    assert.equal(findNode(res.model, "CloseButton"), undefined, "RESUME closes the pause screen");
    assert.ok(findNode(findNode(res.model, "ResumeButton")!, "PlayIcon"));
    assert.ok(findNode(findNode(res.model, "LobbyButton")!, "HomeIcon"));
    assert.ok(findNode(res.model, "Toggle_Music"));
    const custom = compileGui({ template: "pause", title: "TIME OUT", settings: [{ name: "CameraShake", kind: "toggle", value: false }] });
    assert.ok(findNode(custom.model, "Toggle_CameraShake"));
    assert.equal(findNode(custom.model, "Toggle_Music"), undefined);
    assert.equal(findNode(custom.model, "TitleLabel")!.properties?.Text, "TIME OUT");
  });

  it("results: placement, stat rows with icons, rewards in the game's currencies with no add button, a level bar, then PLAY AGAIN", () => {
    const res = compileGui({
      template: "results",
      title: "DEFEAT",
      subtitle: "5TH OF 12",
      items: [{ name: "Eliminations", value: "3", icon: "skull" }],
      currencies: [{ name: "Coins", amount: "+120" }],
    });
    assert.equal(res.model.name, "ResultsGui");
    assert.equal(findNode(res.model, "TitleLabel")!.properties?.Text, "DEFEAT");
    assert.equal(findNode(res.model, "Placement")!.properties?.Text, "5TH OF 12");
    const row = findNode(res.model, "Stat_Eliminations")!;
    assert.ok(findNode(row, "SkullIcon"));
    assert.equal(findNode(row, "Value")!.properties?.Text, "3");
    const coins = findNode(res.model, "Coins")!;
    assert.equal(findNode(coins, "AmountLabel")!.properties?.Text, "+120");
    assert.equal(findNode(coins, "AddButton"), undefined, "rewards are not a shop");
    assert.ok(findNode(res.model, "LevelBar"));
    assert.ok(findNode(findNode(res.model, "PlayAgainButton")!, "RefreshIcon"));
    assert.ok(findNode(findNode(res.model, "LobbyButton")!, "HomeIcon"));
    const defaults = compileGui({ template: "results" });
    assert.ok(findNode(defaults.model, "Stat_Eliminations") && findNode(defaults.model, "Gems"));
  });

  it("codes: a text box with a real placeholder, REDEEM with the check icon, and an empty status line for the server's answer", () => {
    const res = compileGui({ template: "codes" });
    assert.equal(res.model.name, "CodesGui");
    const box = findNode(res.model, "CodeInput")!;
    assert.equal(box.className, "TextBox");
    assert.equal(box.properties?.PlaceholderText, "Enter code");
    assert.equal(box.properties?.ClearTextOnFocus, false);
    assert.ok(findNode(findNode(res.model, "RedeemButton")!, "CheckIcon"));
    assert.equal(findNode(res.model, "StatusLabel")!.properties?.Text, "");
    assert.ok(findNode(res.model, "GiftIcon"));
  });

  it("rebirth: the multiplier now and next, what the player gains, the cost bar, and REBIRTH in the warning colour", () => {
    const res = compileGui({ template: "rebirth" });
    assert.equal(res.model.name, "RebirthGui");
    assert.ok(findNode(res.model, "NowCard") && findNode(res.model, "NextCard"));
    assert.ok(findNode(res.model, "ArrowRightIcon"));
    assert.ok(findNode(findNode(res.model, "CostBar")!, "CoinIcon"));
    const button = findNode(res.model, "RebirthButton")!;
    assert.equal(bgOf(button), parseColor(res.tokens.warning).join());
    assert.ok(findNode(button, "RefreshIcon"));
    const custom = compileGui({
      template: "rebirth",
      items: [{ name: "Pet slots", value: "+1", icon: "paw" }],
      bars: [{ name: "CostBar", label: "3 / 10 Wins", value: 3, max: 10, icon: "trophy" }],
    });
    assert.ok(findNode(findNode(custom.model, "Reward_PetSlots")!, "PawIcon"));
    assert.ok(findNode(findNode(custom.model, "CostBar")!, "TrophyIcon"));
  });

  it("rebirth: leaves a gap between the gains, the cost bar, the reset note and the button", () => {
    const modal = findNode(compileGui({ template: "rebirth" }).model, "RebirthModal")!;
    const rows = ["Gains", "CostBar", "ResetNote", "RebirthButton"].map((name) => {
      const p = findNode(modal, name)!.properties as { Size: { UDim2: number[][] }; Position: { UDim2: number[][] }; AnchorPoint?: { Vector2: number[] } };
      const top = p.Position.UDim2[1]![0]! - (p.AnchorPoint?.Vector2[1] ?? 0) * p.Size.UDim2[1]![0]!;
      return [name, top, top + p.Size.UDim2[1]![0]!] as const;
    });
    for (let i = 1; i < rows.length; i++) {
      const gap = rows[i]![1] - rows[i - 1]![2];
      assert.ok(gap >= 0.02, `${rows[i - 1]![0]} to ${rows[i]![0]}: ${gap.toFixed(3)} of the modal's height`);
    }
  });

  it("names entries in any script uniquely, so native sync can tell them apart", () => {
    const dupes = (n: RojoModelNode, out: string[] = []): string[] => {
      const seen = new Set<string>();
      for (const c of n.children ?? []) {
        if (seen.has(c.name ?? "")) out.push(`${n.name}/${c.name}`);
        seen.add(c.name ?? "");
        dupes(c, out);
      }
      return out;
    };
    const ru = [{ name: "Играть", icon: "play" }, { name: "Магазин", icon: "cart" }, { name: "Настройки", icon: "settings" }];
    for (const bp of [
      { template: "main-menu", items: ru },
      { template: "pause", items: [{ name: "再開" }, { name: "設定" }, { name: "ロビー" }] },
      { template: "results", items: [{ name: "สังหาร", value: "3" }, { name: "ความเสียหาย", value: "900" }] },
      { template: "rebirth", items: [{ name: "코인 배수", value: "x2" }, { name: "환생 토큰", value: "+1" }] },
      { template: "main-menu", items: [{ name: "Épée", icon: "sword" }, { name: "Été", icon: "star" }] },
    ] as GuiBlueprint[]) {
      const res = compileGui(bp);
      assert.deepEqual(dupes(res.model), [], `${bp.template}`);
    }
  });

  it("takes the main menu's news and the rebirth multipliers from the blueprint, and shows no made-up news", () => {
    const plain = compileGui({ template: "main-menu", title: "PET KINGDOM" });
    assert.equal(findNode(plain.model, "NewsCard"), undefined, "no news card without news");
    assert.ok(!JSON.stringify(plain.model).includes("Frost Peaks"));
    const news = compileGui({ template: "main-menu", news: { title: "SEASON 2", body: "Dragon pets hatch from today." } });
    assert.equal(findNode(news.model, "NewsHeader")!.children!.some((c) => c.properties?.Text === "SEASON 2"), true);
    assert.equal(findNode(news.model, "NewsBody")!.properties?.Text, "Dragon pets hatch from today.");
    const rebirth = compileGui({ template: "rebirth", multiplier: ["x4", "x6"] });
    assert.equal(findNode(findNode(rebirth.model, "NowCard")!, "Multiplier")!.properties?.Text, "x4");
    assert.equal(findNode(findNode(rebirth.model, "NextCard")!, "Multiplier")!.properties?.Text, "x6");
  });

  it("shows an uploaded image for a stat, reward or menu entry given an asset id", () => {
    const res = compileGui({ template: "results", items: [{ name: "Kills", value: "3", icon: "rbxassetid://999" }] });
    assert.deepEqual(res.qa.issues.filter((i) => i.code === "unknown-icon"), []);
    const row = findNode(res.model, "Stat_Kills")!;
    assert.ok(findNode(row, "KillsImage")?.className === "ImageLabel");
    const menu = compileGui({ template: "main-menu", items: [{ name: "Play", icon: "rbxassetid://5" }] });
    assert.deepEqual(menu.qa.issues.filter((i) => i.code === "unknown-icon"), []);
  });

  it("gives template bars and items icons: HUD bars a heart and a star, hotbar and shop items their objects", () => {
    const hud = compileGui({ template: "hud" });
    assert.ok(findNode(findNode(hud.model, "HealthBar")!, "HeartIcon"));
    assert.ok(findNode(findNode(hud.model, "XpBar")!, "StarIcon"));
    const hotbar = findNode(hud.model, "BottomHotbar")!.children!.filter((c) => c.className === "Frame" && c.name?.startsWith("Hotbar_"));
    assert.equal(hotbar.length, 4);
    for (const slot of hotbar) assert.ok(findNode(slot, "IconArea")!.children!.some((c) => /Icon$/.test(c.name ?? "")), slot.name);
    assert.deepEqual(findNode(hud.model, "BottomLeftStats")!.properties?.Position, { UDim2: [[0.04, 0], [0.96, 0]] });
    const shop = compileGui({ template: "shop" });
    const slots = findNode(shop.model, "ItemGrid")!.children!.filter((c) => c.className === "Frame");
    assert.equal(slots.length, 6);
    for (const slot of slots) assert.ok(findNode(slot, "IconArea")!.children!.some((c) => /Icon$/.test(c.name ?? "")), slot.name);
  });

  it("a bar takes its fill from a variant, and an explicit barColor still wins", () => {
    const res = compileGui({
      name: "Bars",
      children: [
        { kind: "bar", name: "Hp", size: [0.4, 0.06], variant: "danger" },
        { kind: "bar", name: "Xp", pos: [0, 0.1], size: [0.4, 0.06], variant: "secondary", barColor: "#123456" },
        { kind: "bar", name: "Plain", pos: [0, 0.2], size: [0.4, 0.06] },
      ],
    });
    const fill = (bar: string) => bgOf(findNode(findNode(res.model, bar)!, "Fill")!);
    assert.equal(fill("Hp"), parseColor(res.tokens.danger).join());
    assert.equal(fill("Xp"), parseColor("#123456").join());
    assert.equal(fill("Plain"), parseColor(res.tokens.success).join());
  });

  it("gui_build dry runs report QA and counts without the compiled tree, and writes keep every part", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller(dir);
      const dry = parseResult(await call("gui_build", { template: "shop", format: "model.json" }));
      assert.equal(dry.isError, false, dry.summary);
      assert.equal(dry.data.model, undefined, "no compiled tree in a dry run (ADR-036 B1)");
      const compiled = compileGui({ template: "shop" });
      assert.deepEqual(dry.data.qa, compiled.qa, "the dry run keeps every QA field");
      assert.match(dry.summary, new RegExp(`grade ${compiled.qa.grade} \\(${compiled.qa.score}/100\\), ${compiled.qa.guiObjectCount} GuiObject`));
      const wrote = parseResult(await call("gui_build", { template: "shop", format: "model.json", write: true }));
      assert.equal(wrote.isError, false, wrote.summary);
      const written = JSON.parse(readFileSync(join(dir, wrote.data.file as string), "utf8")) as RojoModelNode;
      assert.ok(findNode(written, "SwordIcon")!.children!.length > 2, "the file keeps every part");

      // A Luau dry run says how long the builder is instead of returning its source or its tree.
      const luauDry = parseResult(await call("gui_build", { template: "shop", format: "luau" }));
      assert.equal(luauDry.data.luau, undefined);
      assert.equal(luauDry.data.model, undefined);
      assert.ok((luauDry.data.luau_lines as number) > 100);
      assert.match(luauDry.summary, new RegExp(`writes the ${luauDry.data.luau_lines}-line --!strict builder`));
      assert.ok(JSON.stringify(luauDry.data).length < 10000, `${JSON.stringify(luauDry.data).length} chars`);
      const luauWrote = parseResult(await call("gui_build", { template: "shop", format: "luau", write: true }));
      const source = readFileSync(join(dir, luauWrote.data.file as string), "utf8");
      assert.equal(source.split("\n").length, luauDry.data.luau_lines);
      assert.match(source, /SwordIcon/);
    } finally {
      cleanup(dir);
    }
  });
});

describe("game-ui-pipeline skill (its claims about gui_build)", () => {
  const dir = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "game-ui-pipeline");
  const skill = readFileSync(join(dir, "SKILL.md"), "utf8");
  const ref = readFileSync(join(dir, "references", "registry-and-report.md"), "utf8");
  const examples = [...ref.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>);

  it("names only real templates and node kinds in its screen table", () => {
    const table = skill.slice(skill.indexOf("| Screen | Build with |"), skill.indexOf("\n\n", skill.indexOf("| Screen | Build with |")));
    const templates = [...table.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]!);
    const kinds = [...table.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]!).filter((k) => k !== "blueprint");
    assert.ok(templates.length >= 15 && kinds.length >= 3, `${templates.length} templates, ${kinds.length} kinds`);
    for (const t of templates) assert.ok((GUI_TEMPLATES as readonly string[]).includes(t), `unknown template ${t}`);
    for (const k of kinds) assert.ok((GUI_NODE_KINDS as readonly string[]).includes(k), `unknown node kind ${k}`);
  });

  it("gives a style spec whose theme builds every template at grade A with no errors, and a real icon finish", () => {
    const style = examples[0]!;
    assert.ok((ICON_FINISHES as readonly string[]).includes(style.icon_finish as string), String(style.icon_finish));
    for (const template of GUI_TEMPLATES) {
      const res = compileGui({ template, theme: style.theme as GuiBlueprint["theme"] });
      assert.equal(res.qa.grade, "A", template);
      assert.deepEqual(res.qa.issues.filter((i) => i.severity === "error"), [], template);
    }
  });

  it("keeps its registry example to its own status rules: approvals on generated assets, owner acceptance on Verified", () => {
    const ladder = ["Generated", "Imported", "Implemented", "Tested", "Verified"];
    const rows = [...ref.matchAll(/^\| (\w+) \| /gm)].map((m) => m[1]!).filter((s) => ladder.includes(s));
    assert.deepEqual(rows, ladder);
    const registry = examples[1] as { assets: Array<Record<string, unknown>>; screens?: Array<Record<string, unknown>> };
    const items = [...registry.assets, ...(registry.screens ?? [])];
    assert.ok((registry.screens ?? []).length > 0, "the example shows how screens are tracked");
    for (const item of items) {
      const status = String(item.status);
      assert.ok(["registered", ...ladder.map((s) => s.toLowerCase())].includes(status), `${item.id}: ${status}`);
      if (/generator/.test(String(item.source ?? ""))) {
        const approval = item.approval as Record<string, unknown> | undefined;
        assert.ok(approval && ["by", "date", "items", "cost"].every((k) => typeof approval[k] === "string"), `${item.id} has no approval`);
      }
      const accepted = item.accepted as Record<string, unknown> | undefined;
      if (status === "verified") assert.ok(accepted && ["by", "date", "seen"].every((k) => typeof accepted[k] === "string"), `${item.id} is verified without acceptance`);
      else assert.equal(accepted, undefined, `${item.id} has an acceptance but is ${status}`);
    }
  });

  it("is right that modal panels sit straight under their ScreenGui and that blueprint.displayOrder raises the screen", () => {
    let modals = 0;
    for (const template of GUI_TEMPLATES) {
      const { model } = compileGui({ template, displayOrder: 10 });
      assert.equal(model.properties?.DisplayOrder, 10, template);
      const walk = (n: RojoModelNode, depth: number): void => {
        if (/Modal$/.test(n.name ?? "")) {
          assert.equal(depth, 1, `${template}: ${n.name}`);
          modals++;
        }
        for (const c of n.children ?? []) walk(c, depth + 1);
      };
      walk(model, 0);
    }
    assert.ok(modals >= 10, String(modals));
  });
});
