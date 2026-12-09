import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { checkDesign, compileDesign, DESIGN_QA_RULES, DesignInvalid, drawList, inspectDesign, loadDesign, resolveDesign, type DesignScreen } from "../src/core/gui-design.ts";
import { designPreviewData, designPreviewHtml } from "../src/core/gui-design-preview.ts";
import { emitLuauBuilder } from "../src/core/luau-emit.ts";
import { leanTool } from "../src/server.ts";
import type { ToolResult } from "../src/tools/context.ts";
import { designMode } from "../src/tools/gui-design.ts";
import { run, which } from "../src/util/exec.ts";
import { fixtures, LUNE_PRELUDE, luneBin, pkgRoot, runLuneFiles } from "./helpers.ts";

const designDir = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "game-ui-pipeline", "assets", "design");
const readJson = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));
/** A shipped design document with its libraries read beside it. */
const shipped = (file: string) => loadDesign(readJson(join(designDir, file)), (lib) => readJson(join(dirname(join(designDir, file)), lib)));
const screensOf = (file: string, mode?: string): DesignScreen[] => compileDesign(resolveDesign(shipped(file), mode));

describe("design runtime on the Lune engine mock (ADR-037)", () => {
  it("switches views by device and navigation, repaints modes and states, and opens and closes overlays", { skip: luneBin() ? false : "lune not on PATH" }, () => {
    const mockDir = join(fixtures, "mock-roblox");
    const files: Record<string, string> = {
      "engine.luau": readFileSync(join(mockDir, "engine.luau"), "utf8"),
      "main.luau": readFileSync(join(mockDir, "design-scenarios.luau"), "utf8"),
    };
    for (const [name, file, mode] of [
      ["menu", "main-menu-settings.design.json", "dark"],
      ["shop", "shop-inventory.design.json", "simulator"],
    ] as const) {
      const [screen] = screensOf(file, mode);
      assert.ok(screen?.compiled.controller, `${file} emits a controller`);
      files[`${name}.model.json`] = JSON.stringify(screen.compiled.model);
      files[`${name}.client.luau`] = screen.compiled.controller;
    }
    const r = runLuneFiles(files, "main.luau");
    assert.equal(r.status, 0, r.stderr);
    const checks = r.json as Array<{ name: string; ok: boolean; detail?: string }>;
    assert.ok(Array.isArray(checks) && checks.length >= 25, `report: ${r.stdout.slice(-400)}`);
    assert.deepEqual(
      checks.filter((c) => !c.ok).map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ""}`),
      [],
    );
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Small documents for the unit tests: one screen, one frame, an own semantic collection, no library.

type Doc = Record<string, any>;
function baseDoc(children: unknown[] = [], frame: Record<string, unknown> = {}, extra: Doc = {}): Doc {
  return {
    format: "rgblox-design/1",
    name: "Test",
    collections: { c: { tier: "semantic", variables: { bg: { type: "color", value: "#101114" }, text: { type: "color", value: "#F4F4F6" }, accent: { type: "color", value: "#3B82F6" } } } },
    textStyles: { body: { font: "body", size: 16 } },
    pages: [
      {
        name: "P",
        frames: [
          {
            id: "f",
            name: "Main",
            screen: "TestGui",
            role: "menu",
            size: [800, 600],
            serves: ["desktop"],
            fill: "{c.bg}",
            children: [
              { id: "title", type: "text", text: "Hello", textStyle: "body", textColor: "{c.text}", x: 16, y: 16 },
              { id: "go", type: "button", name: "Go", text: "Go", textStyle: "body", textColor: "{c.bg}", fill: "{c.accent}", x: 16, y: 64, w: 120, h: 44, radius: 8 },
              ...children,
            ],
            ...frame,
          },
        ],
      },
    ],
    ...extra,
  };
}
const load = (doc: Doc) => loadDesign(doc);
const codesOf = (doc: Doc): Set<string> => new Set(checkDesign(load(doc)).flatMap((c) => c.issues.map((i) => i.code)));
const errorsOf = (doc: Doc): string[] => {
  try {
    resolveDesign(load(doc));
  } catch (e) {
    if (e instanceof DesignInvalid) return e.errors.map((x) => `${x.path}: ${x.message}`);
    throw e;
  }
  return [];
};
const boxes = (doc: Doc, viewport: [number, number] = [800, 600], frame = 0) => {
  const res = resolveDesign(load(doc));
  return new Map(drawList(res.frames[frame]!, viewport).items.map((i) => [i.id, i]));
};
const near = (a: number | undefined, b: number, what: string) => assert.ok(a !== undefined && Math.abs(a - b) < 0.6, `${what}: ${a} != ${b}`);
type ModelNode = { className: string; name?: string; properties?: Record<string, unknown>; attributes?: Record<string, unknown>; children?: ModelNode[] };
const findNode = (n: ModelNode, name: string): ModelNode | undefined => (n.name === name ? n : (n.children ?? []).map((c) => findNode(c, name)).find(Boolean));

describe("design documents: schema and resolution (ADR-037)", () => {
  it("names every schema problem with its path", () => {
    assert.throws(() => load({ ...baseDoc(), format: "rgblox-design/0" }), (e: unknown) => e instanceof DesignInvalid && e.errors.some((x) => x.path === "format"));
    assert.throws(() => load({ ...baseDoc(), colour: {} }), (e: unknown) => e instanceof DesignInvalid && /colour/.test(e.errors[0]!.message));
    assert.deepEqual(errorsOf(baseDoc([{ id: "t2", type: "text", text: "x", textStyle: "nope", textColor: "{c.text}" }])).length > 0, true);
    assert.match(errorsOf(baseDoc([{ id: "t2", type: "text", text: "x", textStyle: "body", textColor: "{c.missing}" }])).join("\n"), /missing/);
    assert.match(errorsOf(baseDoc([{ id: "title", type: "text", text: "x", textStyle: "body", textColor: "{c.text}" }])).join("\n"), /unique/);
  });

  it("resolves aliases through modes and rejects a lower tier reading a higher one and alias cycles", () => {
    const doc = baseDoc([], {}, {
      collections: {
        p: { tier: "primitive", variables: { night: { type: "color", value: "#0B0C10" }, day: { type: "color", value: "#F7F7F9" }, ink: { type: "color", value: "#141517" }, snow: { type: "color", value: "#FAFAFA" } } },
        c: {
          tier: "semantic",
          modes: ["dark", "light"],
          variables: {
            bg: { type: "color", values: { dark: "{p.night}", light: "{p.day}" } },
            text: { type: "color", values: { dark: "{p.snow}", light: "{p.ink}" } },
            accent: { type: "color", value: "#3B82F6" },
          },
        },
      },
      modes: { dark: { c: "dark" }, light: { c: "light" } },
    });
    const reg = load(doc);
    const dark = resolveDesign(reg, "dark").frames[0]!.root;
    const light = resolveDesign(reg, "light").frames[0]!.root;
    assert.equal(dark.fill?.hex.toUpperCase(), "#0B0C10");
    assert.equal(light.fill?.hex.toUpperCase(), "#F7F7F9");
    assert.equal(dark.fill?.token, "c.bg");
    const tier = structuredClone(doc);
    tier.collections.p.variables.night.value = "{c.accent}";
    assert.match(errorsOf(tier).join("\n"), /tier/i);
    const cycle = structuredClone(doc);
    cycle.collections.p.variables.night.value = "{p.day}";
    cycle.collections.p.variables.day.value = "{p.night}";
    assert.match(errorsOf(cycle).join("\n"), /cycle|loop|itself/i);
  });

  it("reads the built-in theme collection and restyles a document by mode alone", () => {
    const doc = baseDoc([{ id: "card", type: "surface", fill: "{theme.surface}", x: 200, y: 200, w: 120, h: 80, radius: 8 }], {}, { modes: { scifi: { theme: "scifi" }, cartoon: { theme: "cartoon" } } });
    const reg = load(doc);
    const a = resolveDesign(reg, "scifi").frames[0]!.root.children.find((c) => c.id === "card")!;
    const b = resolveDesign(reg, "cartoon").frames[0]!.root.children.find((c) => c.id === "card")!;
    assert.notEqual(a.fill?.hex, b.fill?.hex);
  });

  it("expands instances: defaults, props, variants, overrides, baked states and nested ids", () => {
    const doc = baseDoc([
      { id: "ok", type: "instance", component: "Chip", props: { label: "OK", tone: "loud" }, x: 300, y: 16, overrides: { label: { textColor: "{c.text}" } } },
      { id: "off", type: "instance", component: "Chip", x: 300, y: 80, state: "disabled" },
    ]);
    doc.components = {
      Chip: {
        props: { label: { type: "text", default: "Chip" }, tone: { type: "variant", options: ["calm", "loud"], default: "calm" } },
        root: { id: "chip", type: "button", w: 96, h: 32, fill: "{c.bg}", radius: 8, layout: { dir: "row", align: "center", cross: "center" }, children: [{ id: "label", type: "text", text: "@label", textStyle: "body", textColor: "{c.accent}" }] },
        variants: [{ when: { tone: "loud" }, set: { root: { fill: "{c.accent}" } } }],
        states: { hover: { root: { stroke: { color: "{c.text}", width: 2 } } }, pressed: { root: { fill: "{c.bg}" } }, focused: { root: { stroke: { color: "{c.accent}", width: 2 } } }, disabled: { root: { fill: "{c.text}" } } },
      },
    };
    const root = resolveDesign(load(doc)).frames[0]!.root;
    const ok = root.children.find((c) => c.id === "ok")!;
    const off = root.children.find((c) => c.id === "off")!;
    assert.equal(ok.fill?.token, "c.accent", "variant set");
    assert.equal(ok.children[0]!.id, "ok/label");
    assert.equal(ok.children[0]!.text, "OK");
    assert.equal(ok.children[0]!.textColor?.token, "c.text", "override");
    assert.equal(off.children[0]!.text, "Chip", "default prop");
    assert.equal(off.fill?.token, "c.text", "disabled is baked");
    assert.deepEqual(Object.keys(ok.states ?? {}).sort(), ["focused", "hover", "pressed"]);
    const bad = structuredClone(doc);
    bad.components.Chip.states.hover = { label: { textColor: "{c.text}" } };
    assert.match(errorsOf(bad).join("\n"), /root node only/);
    const prop = structuredClone(doc);
    prop.pages[0].frames[0].children[2].props.tone = "shout";
    assert.match(errorsOf(prop).join("\n"), /one of calm, loud/);
  });
});

describe("design documents: layout engine (ADR-037)", () => {
  const row = (children: unknown[], layout: Record<string, unknown> = {}) => baseDoc([{ id: "bar", type: "frame", x: 0, y: 200, w: 400, h: 60, layout: { dir: "row", gap: 10, padding: 10, ...layout }, children }]);

  it("shares free space between fill items after fixed and hug items, minimum sizes included", () => {
    const b = boxes(
      row([
        { id: "a", type: "frame", w: 100, h: 40 },
        { id: "b", type: "frame", w: "fill", h: 40, minW: 128 },
        { id: "c", type: "frame", w: "fill", h: 40, minW: 128 },
      ]),
    );
    // 400 - 20 padding - 100 - 20 gaps = 260, 130 each (the minimum does not count as fixed space).
    near(b.get("b")?.w, 130, "b");
    near(b.get("c")?.w, 130, "c");
    near(b.get("c")?.x, 400 - 10 - 130, "c.x");
  });

  it("aligns with space-between, centres on the cross axis and hugs a wrapping row's every line", () => {
    const b = boxes(row([{ id: "a", type: "frame", w: 50, h: 20 }, { id: "b", type: "frame", w: 50, h: 40 }], { align: "space-between", cross: "center" }));
    near(b.get("a")?.x, 10, "a.x");
    near(b.get("b")?.x, 340, "b.x");
    near(b.get("a")?.y, 200 + 10 + 10, "a centred");
    const grid = boxes(
      baseDoc([
        {
          id: "card",
          type: "frame",
          x: 0,
          y: 100,
          w: 300,
          layout: { dir: "column", gap: 0 },
          children: [{ id: "grid", type: "frame", w: 200, layout: { dir: "row", gap: 10, wrap: true }, children: [1, 2, 3, 4, 5].map((i) => ({ id: `s${i}`, type: "frame", w: 60, h: 60 })) }],
        },
      ]),
    );
    near(grid.get("grid")?.h, 130, "two lines of 60 and a gap");
    near(grid.get("card")?.h, 130, "the parent hugs both lines");
    near(grid.get("s4")?.y, 100 + 70, "s4 wraps to the second line");
  });

  it("pins to the right and bottom edges and centres when x is left out, at every viewport", () => {
    const doc = baseDoc([
      { id: "pin", type: "frame", right: 20, bottom: 30, w: 100, h: 50 },
      { id: "mid", type: "frame", y: 10, w: 200, h: 40, constraints: { h: "center", v: "top" } },
    ]);
    for (const vp of [[800, 600], [1200, 700]] as Array<[number, number]>) {
      const b = boxes(doc, vp);
      near(b.get("pin")?.x, vp[0] - 120, `pin.x at ${vp[0]}`);
      near(b.get("pin")?.y, vp[1] - 80, `pin.y at ${vp[1]}`);
      near(b.get("mid")?.x, (vp[0] - 200) / 2, `mid.x at ${vp[0]}`);
    }
  });

  it("gives a hidden fill item the size of a shown twin, so a hidden tab is not a zero-size button", () => {
    const doc = row([
      { id: "a", type: "button", name: "A", text: "A", textStyle: "body", textColor: "{c.text}", fill: "{c.bg}", w: "fill", h: 40 },
      { id: "b", type: "button", name: "B", text: "B", textStyle: "body", textColor: "{c.text}", fill: "{c.bg}", w: "fill", h: 40, visible: false },
    ]);
    assert.ok(!codesOf(doc).has("tiny-touch-target"));
  });

  it("reports text that does not fit, at 100% as an error and with 35% longer text as a warning", () => {
    const issues = (w: number) => checkDesign(load(baseDoc([{ id: "cta", type: "button", name: "Cta", text: "Continue", textStyle: "body", textColor: "{c.bg}", fill: "{c.accent}", x: 200, y: 300, w, h: 44, radius: 8 }]))).flatMap((c) => c.issues.filter((i) => i.code === "text-expansion"));
    assert.ok(issues(60).some((i) => i.severity === "error"), "60px cannot hold Continue");
    assert.ok(issues(118).some((i) => i.severity === "warning") && !issues(118).some((i) => i.severity === "error"), "118px holds it, not 35% more");
    assert.deepEqual(issues(200), []);
  });
});

describe("design documents: compile to Roblox (ADR-037)", () => {
  it("maps auto layout to UIListLayout, UIPadding and UIFlexItem, constraints to AnchorPoint and UDim2, and splits free children from the flow", () => {
    const doc = baseDoc([
      { id: "pin", type: "frame", name: "Pin", right: 20, bottom: 30, w: 100, h: 50 },
      {
        id: "bar",
        type: "frame",
        name: "Bar",
        x: 0,
        y: 200,
        w: 400,
        h: "hug",
        layout: { dir: "row", gap: 12, padding: 8, align: "space-between" },
        children: [
          { id: "a", type: "frame", name: "A", w: "fill", h: 40 },
          { id: "free", type: "frame", name: "Free", absolute: true, x: 4, y: 4, w: 10, h: 10 },
        ],
      },
    ]);
    const model = compileDesign(resolveDesign(load(doc)))[0]!.compiled.model as ModelNode;
    const pin = findNode(model, "Pin")!;
    assert.deepEqual(pin.properties?.Position, { UDim2: [[1, -20], [1, -30]] });
    assert.deepEqual(pin.properties?.AnchorPoint, { Vector2: [1, 1] });
    const bar = findNode(model, "Bar")!;
    assert.equal(bar.properties?.AutomaticSize, "Y", "hug height");
    const flow = findNode(bar, "Flow")!;
    const list = flow.children!.find((c) => c.className === "UIListLayout")!;
    assert.equal(list.properties?.FillDirection, "Horizontal");
    assert.equal(list.properties?.HorizontalFlex, "SpaceBetween");
    assert.deepEqual(list.properties?.Padding, { UDim: [0, 12] });
    assert.deepEqual(flow.children!.find((c) => c.className === "UIPadding")!.properties?.PaddingLeft, { UDim: [0, 8] });
    assert.equal(findNode(flow, "A")!.children!.find((c) => c.className === "UIFlexItem")!.properties?.FlexMode, "Fill");
    assert.ok(bar.children!.some((c) => c.name === "Free"), "the absolute child sits beside the flow, outside the list layout");
    assert.ok(!flow.children!.some((c) => c.name === "Free"));
  });

  it("bakes each mode and switches colour-only modes at run time through attributes", () => {
    const menu = screensOf("main-menu-settings.design.json", "dark")[0]!;
    assert.deepEqual(menu.runtimeModes, ["dark", "light"]);
    const model = menu.compiled.model as ModelNode;
    assert.equal(model.attributes?.RGbloxMode, "dark");
    const modes = JSON.parse(String(model.attributes?.RGbloxModes)) as Record<string, Record<string, string>>;
    assert.deepEqual(Object.keys(modes).sort(), ["dark", "light"]);
    assert.notEqual(modes.dark!["ui.bg"], modes.light!["ui.bg"]);
    assert.equal(model.attributes?.RGbloxView, "main");
    const settings = findNode(model, "SettingsDesktop")!;
    assert.equal(settings.attributes?.RGbloxView, "settings");
    assert.equal(settings.attributes?.RGbloxViewports, "tablet,desktop");
    assert.equal(findNode(settings, "Light")!.attributes?.RGbloxAction, "mode:light");
    assert.match(String(findNode(settings, "Light")!.attributes?.RGbloxBind), /pick\.light-fill/);
    assert.match(menu.compiled.controller ?? "", /GetAttributeChangedSignal\("RGbloxMode"\)/);
    // Fantasy changes radii and fonts too: it compiles on its own, with no runtime switch to the others.
    assert.deepEqual(screensOf("main-menu-settings.design.json", "fantasy")[0]!.runtimeModes, ["fantasy"]);
    // A document with one mode writes no colour bindings at all.
    assert.equal(findNode(compileDesign(resolveDesign(load(baseDoc())))[0]!.compiled.model as ModelNode, "Go")!.attributes, undefined);
  });

  it("starts overlays hidden and wires open, close and navigate actions to named targets", () => {
    const shop = screensOf("shop-inventory.design.json", "simulator")[0]!;
    const model = shop.compiled.model as ModelNode;
    const purchase = findNode(model, "Purchase")!;
    assert.equal(purchase.properties?.Visible, false);
    assert.ok(findNode(purchase, "CloseButton"), "the overlay is a modal for the controller");
    assert.equal(findNode(findNode(model, "ShopDesktop")!, "Buy")!.attributes?.RGbloxAction, "open:Purchase");
    assert.equal(findNode(findNode(model, "Purchase")!, "Cancel")!.attributes?.RGbloxAction, "close");
    assert.equal(findNode(findNode(model, "InventoryDesktop")!, "Empty")!.attributes?.RGbloxDisabled, true);
  });

  it("builds a design-compiled screen as a --!strict Luau builder that runs under Lune", { skip: luneBin() ? false : "lune not on PATH" }, () => {
    const hud = screensOf("action-hud.design.json", "scifi")[0]!;
    const builder = emitLuauBuilder(hud.compiled.model, "ActionHud test");
    const main = `${LUNE_PRELUDE}local build = require("./builder")\nlocal gui = build()\nlocal n = 0\nfor _, d in gui:GetDescendants() do if d:IsA("GuiObject") then n += 1 end end\nprint(require("@lune/serde").encode("json", { name = gui.Name, objects = n, flex = gui:FindFirstChild("UIFlexItem", true) ~= nil, modes = gui:GetAttribute("RGbloxModes") ~= nil }))\n`;
    // The builder is a module: the Roblox globals go at its top, where Studio would provide them.
    const r = runLuneFiles({ "builder.luau": LUNE_PRELUDE + builder.replace(/^--!strict\n/, ""), "main.luau": main }, "main.luau");
    assert.equal(r.status, 0, r.stderr.slice(0, 2000));
    const out = r.json as { name: string; objects: number; modes: boolean };
    assert.deepEqual(hud.runtimeModes, ["scifi"], "cyberpunk changes radii, so it is a separate build");
    assert.equal(out.name, "ActionHud");
    assert.ok(out.objects > 100, `objects ${out.objects}`);
    // The abilities have hover, press and focus states, so the builder carries the colour set the controller paints.
    assert.equal(out.modes, true, "the builder sets the screen's attributes");
  });

  it(
    "emits a design controller that type-checks under --!strict, passes selene and is StyLua-formatted",
    { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" },
    async () => {
      const templatesDir = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "init", "templates");
      const dir = mkdtempSync(join(tmpdir(), "rgblox-design-lint-"));
      try {
        for (const f of [".luaurc", "stylua.toml", "selene.toml"]) copyFileSync(join(templatesDir, f), join(dir, f));
        const files = ["menu.client.luau", "hud.client.luau"];
        writeFileSync(join(dir, files[0]!), screensOf("main-menu-settings.design.json", "dark")[0]!.compiled.controller!);
        writeFileSync(join(dir, files[1]!), screensOf("action-hud.design.json", "scifi")[0]!.compiled.controller!);
        const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", ...files], { cwd: dir });
        assert.deepEqual((r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l)), []);
        if (which("stylua")) {
          const s = await run(which("stylua")!, ["--check", ...files], { cwd: dir });
          assert.equal(s.code, 0, s.stdout);
        }
        if (which("selene")) {
          copyFileSync(join(fixtures, "selene-std", "roblox.yml"), join(dir, "roblox.yml"));
          const std = readFileSync(join(dir, "roblox.yml"), "utf8");
          const extra = ["Color3", "TweenInfo", "UDim2"].map((g) => `  ${g}:\n    any: true\n`).join("");
          writeFileSync(join(dir, "roblox.yml"), std.replace("globals:\n", `globals:\n${extra}`));
          const s = await run(which("selene")!, ["--display-style=quiet", ...files], { cwd: dir });
          assert.equal(s.code, 0, s.stdout + s.stderr);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});

/** A primary/secondary button component with every interactive state, for the component rules. */
const BTN = {
  props: { label: { type: "text", default: "Go" }, variant: { type: "variant", options: ["primary", "secondary"], default: "secondary" } },
  root: { id: "b", type: "button", w: 140, h: 44, fill: "{c.bg}", radius: 8, text: "@label", textStyle: "body", textColor: "{c.text}" },
  variants: [{ when: { variant: "primary" }, set: { root: { fill: "{c.accent}", textColor: "{c.bg}" } } }],
  states: { hover: { root: { stroke: { color: "{c.text}", width: 2 } } }, pressed: { root: { fill: "{c.accent}" } }, focused: { root: { stroke: { color: "{c.accent}", width: 2 } } }, disabled: { root: { fill: "{c.bg}" } } },
};
const withComponents = (doc: Doc, components: Doc): Doc => ({ ...doc, components });
const card = (id: string, y: number) => ({
  id,
  type: "surface",
  x: 400,
  y,
  w: 200,
  h: 60,
  fill: "{c.bg}",
  radius: 8,
  layout: { dir: "row", gap: 8, padding: 8 },
  children: [
    { id: `${id}-t`, type: "text", text: "Card", textStyle: "body", textColor: "{c.text}" },
    { id: `${id}-v`, type: "text", text: "12", textStyle: "body", textColor: "{c.text}" },
  ],
});
/** Text nodes using `n` text styles, or surfaces using `n` effect styles: the count rules count styles in use. */
const SIZES = [10, 12, 14, 16, 18, 20, 22, 24, 28];
const styled = (n: number): Doc => {
  const d = baseDoc(SIZES.slice(0, n).map((size, i) => ({ id: `ts${i}`, type: "text", text: "Aa", textStyle: `s${size}`, textColor: "{c.text}", x: 300 + i * 40, y: 400 })));
  d.textStyles = { body: { font: "body", size: 16 }, ...Object.fromEntries(SIZES.slice(0, n).map((size) => [`s${size}`, { font: "body", size }])) };
  return d;
};
const lifted = (n: number): Doc => {
  const d = baseDoc(Array.from({ length: n }, (_, i) => ({ id: `e${i}`, type: "surface", x: 250 + i * 100, y: 450, w: 80, h: 80, fill: "{c.accent}", radius: 8, effect: `e${i}` })));
  d.effectStyles = Object.fromEntries(Array.from({ length: n }, (_, i) => [`e${i}`, { kind: "elevation", color: "{c.bg}", transparency: 0.5, blur: 4 + i * 4, offset: [0, i + 1] }]));
  return d;
};
const addVar = (doc: Doc, name: string, value: string): Doc => {
  const d = structuredClone(doc);
  d.collections.c.variables[name] = { type: "color", value };
  return d;
};

/** Each rule: a document that breaks it and the nearest one that does not. */
const RULE_CASES: Record<(typeof DESIGN_QA_RULES)[number], { fail: () => Doc; pass: () => Doc }> = {
  "design-raw-value": {
    fail: () => baseDoc([{ id: "raw", type: "text", text: "Raw", textStyle: "body", textColor: "#FFFFFF", x: 16, y: 140 }]),
    pass: () => baseDoc([{ id: "raw", type: "text", text: "Raw", textStyle: "body", textColor: "{c.text}", x: 16, y: 140 }]),
  },
  "near-duplicate-token": {
    fail: () => addVar(baseDoc([{ id: "t2", type: "text", text: "Twin", textStyle: "body", textColor: "{c.text2}", x: 16, y: 140 }]), "text2", "#F4F4F5"),
    pass: () => addVar(baseDoc([{ id: "t2", type: "text", text: "Twin", textStyle: "body", textColor: "{c.text2}", x: 16, y: 140 }]), "text2", "#C8CBD2"),
  },
  "unused-token": {
    fail: () => addVar(baseDoc(), "spare", "#7A2E2E"),
    pass: () => baseDoc(),
  },
  "one-off-component": {
    fail: () => baseDoc([card("k1", 100), card("k2", 180), card("k3", 260)]),
    pass: () => baseDoc([card("k1", 100), card("k2", 180)]),
  },
  "spacing-scale": {
    fail: () => baseDoc([{ id: "row", type: "frame", x: 300, y: 300, layout: { dir: "row", gap: 13 }, children: [{ id: "x1", type: "frame", w: 20, h: 20 }, { id: "x2", type: "frame", w: 20, h: 20 }] }]),
    pass: () => baseDoc([{ id: "row", type: "frame", x: 300, y: 300, layout: { dir: "row", gap: 12 }, children: [{ id: "x1", type: "frame", w: 20, h: 20 }, { id: "x2", type: "frame", w: 20, h: 20 }] }]),
  },
  "text-style-count": {
    fail: () => styled(9),
    pass: () => styled(7),
  },
  contrast: {
    fail: () => addVar(baseDoc([{ id: "dim", type: "text", text: "Hard to read", textStyle: "body", textColor: "{c.dim}", x: 16, y: 140 }]), "dim", "#3A3B40"),
    pass: () => addVar(baseDoc([{ id: "dim", type: "text", text: "Hard to read", textStyle: "body", textColor: "{c.dim}", x: 16, y: 140 }]), "dim", "#B4B7BE"),
  },
  "semantic-color": {
    fail: () => addVar(baseDoc([{ id: "warn", type: "text", text: "Lost", textStyle: "body", textColor: "{c.danger}", x: 16, y: 140 }]), "danger", "#22C55E"),
    pass: () => addVar(baseDoc([{ id: "warn", type: "text", text: "Lost", textStyle: "body", textColor: "{c.danger}", x: 16, y: 140 }]), "danger", "#F87171"),
  },
  "radius-scale": {
    fail: () => baseDoc([{ id: "box", type: "surface", x: 300, y: 300, w: 80, h: 80, fill: "{c.accent}", radius: 7 }]),
    pass: () => baseDoc([{ id: "box", type: "surface", x: 300, y: 300, w: 80, h: 80, fill: "{c.accent}", radius: 8 }]),
  },
  "elevation-count": {
    fail: () => lifted(5),
    pass: () => lifted(4),
  },
  "missing-states": {
    fail: () => withComponents(baseDoc([{ id: "i1", type: "instance", component: "Btn", x: 300, y: 300 }]), { Btn: { ...BTN, states: { hover: BTN.states.hover } } }),
    pass: () => withComponents(baseDoc([{ id: "i1", type: "instance", component: "Btn", x: 300, y: 300 }]), { Btn: BTN }),
  },
  "primary-actions": {
    fail: () => withComponents(baseDoc([{ id: "i1", type: "instance", component: "Btn", props: { variant: "primary" }, x: 300, y: 300 }, { id: "i2", type: "instance", component: "Btn", props: { variant: "primary" }, x: 300, y: 360 }]), { Btn: BTN }),
    pass: () => withComponents(baseDoc([{ id: "i1", type: "instance", component: "Btn", props: { variant: "primary" }, x: 300, y: 300 }, { id: "i2", type: "instance", component: "Btn", x: 300, y: 360 }]), { Btn: BTN }),
  },
  "hud-center": {
    fail: () => baseDoc([{ id: "mid", type: "surface", w: 80, h: 80, fill: "{c.accent}", radius: 8, constraints: { h: "center", v: "center" } }], { role: "hud" }),
    pass: () => baseDoc([{ id: "mid", type: "surface", right: 16, bottom: 16, w: 80, h: 80, fill: "{c.accent}", radius: 8 }], { role: "hud" }),
  },
  "text-expansion": {
    fail: () => baseDoc([{ id: "cta", type: "button", name: "Cta", text: "Continue", textStyle: "body", textColor: "{c.bg}", fill: "{c.accent}", x: 200, y: 300, w: 60, h: 44, radius: 8 }]),
    pass: () => baseDoc([{ id: "cta", type: "button", name: "Cta", text: "Continue", textStyle: "body", textColor: "{c.bg}", fill: "{c.accent}", x: 200, y: 300, w: 200, h: 44, radius: 8 }]),
  },
  "motion-token": {
    fail: () => ({ ...baseDoc(), motion: { slow: { seconds: 2, easing: "Quad" } } }),
    pass: () => ({ ...baseDoc(), motion: { quick: { seconds: 0.2, easing: "Quad" } } }),
  },
  "instance-budget": {
    fail: () => baseDoc([{ id: "list", type: "scroll", x: 300, y: 100, w: 300, h: 400, layout: { dir: "column", gap: 4 }, children: Array.from({ length: 160 }, (_, i) => ({ id: `r${i}`, type: "text", text: `Row ${i}`, textStyle: "body", textColor: "{c.text}" })) }]),
    pass: () => baseDoc([{ id: "list", type: "scroll", x: 300, y: 100, w: 300, h: 400, layout: { dir: "column", gap: 4 }, children: Array.from({ length: 20 }, (_, i) => ({ id: `r${i}`, type: "text", text: `Row ${i}`, textStyle: "body", textColor: "{c.text}" })) }]),
  },
};

describe("design documents: the 16 design QA rules (ADR-037)", () => {
  it("the base fixture is clean", () => {
    const checks = checkDesign(load(baseDoc()));
    assert.deepEqual(checks.flatMap((c) => c.issues.map((i) => `${i.code} ${i.node}: ${i.message}`)), []);
    assert.equal(checks[0]!.screens[0]!.grade, "A");
  });
  for (const rule of DESIGN_QA_RULES) {
    it(`${rule}: fires on the failing fixture and not on the passing one`, () => {
      const c = RULE_CASES[rule];
      assert.ok(codesOf(c.fail()).has(rule), `${rule} should fire: ${[...codesOf(c.fail())].join(", ")}`);
      assert.ok(!codesOf(c.pass()).has(rule), `${rule} should not fire: ${[...codesOf(c.pass())].join(", ")}`);
    });
  }
});

describe("design documents: the shipped library and demos (ADR-037)", () => {
  const DOCS = ["library.design.json", "action-hud.design.json", "shop-inventory.design.json", "main-menu-settings.design.json"];
  for (const file of DOCS) {
    it(`${file}: grade A in every mode at every viewport it serves`, () => {
      const reg = shipped(file);
      const checks = checkDesign(reg);
      assert.equal(checks.length, reg.modes.length);
      for (const c of checks) for (const s of c.screens) assert.equal(s.grade, "A", `${file} ${c.mode} ${s.name}: ${s.score} ${c.issues.map((i) => i.code).join(", ")}`);
      // No error anywhere, and no design rule beyond what native icons without an atlas cost.
      const codes = new Set(checks.flatMap((c) => c.issues.map((i) => i.code)));
      for (const code of codes) assert.ok(["icon-atlas-missing", "high-gui-count"].includes(code), `${file}: ${code}`);
    });
  }

  it("the library holds the 13 starter components and every demo restyles into a second theme by modes alone", () => {
    const lib = shipped("library.design.json");
    for (const c of ["Button", "IconButton", "CurrencyPill", "ProgressBar", "TabBar", "Toggle", "Slider", "ItemSlot", "ListRow", "Badge", "Tooltip", "Toast", "ModalShell"]) assert.ok(lib.components.has(c), c);
    for (const file of DOCS.slice(1)) {
      const reg = shipped(file);
      const themes = new Set(reg.modes.map(([, sel]) => sel.theme));
      assert.ok(themes.size >= 2, `${file}: ${[...themes].join(", ")}`);
      const [a, b] = [...themes].map((t) => reg.modes.find(([, sel]) => sel.theme === t)![0]);
      const look = (m: string) => {
        const f = resolveDesign(reg, m).frames[0]!;
        return JSON.stringify(drawList(f, f.frame.size).items.map((i) => [i.fill, i.radius, i.font]));
      };
      assert.notEqual(look(a!), look(b!), `${file}: ${a} and ${b} look the same`);
    }
  });

  it("the HUD keeps the middle clear and the phone frame's left side free for the thumbstick", () => {
    const res = resolveDesign(shipped("action-hud.design.json"));
    const phone = res.frames.find((f) => f.frame.id === "phone")!;
    const { items } = drawList(phone, [844, 390]);
    for (const i of items.filter((x) => x.depth === 1)) {
      const lowerLeft = i.x < 844 * 0.4 && i.y + i.h > 390 * 0.45;
      assert.ok(!lowerLeft, `${i.id} sits where the thumbstick goes`);
    }
  });
});

describe("gui_build mode=design (ADR-037)", () => {
  const project = (): string => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-design-tool-"));
    mkdirSync(join(dir, "design"));
    writeFileSync(join(dir, "rgblox.json"), JSON.stringify({ version: 1, mode: "rojo", project: "default.project.json" }));
    writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "Game", tree: { $className: "DataModel" } }));
    for (const f of ["library.design.json", "main-menu-settings.design.json"]) copyFileSync(join(designDir, f), join(dir, "design", f));
    writeFileSync(join(dir, "design", "outside.design.json"), JSON.stringify({ ...(readJson(join(designDir, "main-menu-settings.design.json")) as object), libraries: ["../../library.design.json"] }));
    return dir;
  };
  const text = (r: ToolResult) => r.content.map((c) => ("text" in c ? c.text : "")).join("\n");
  const atlas = {};

  it("validates to grades and the first issues, inspects one node, and refuses paths outside the project", () => {
    const dir = project();
    try {
      const v = designMode(dir, { file: "design/main-menu-settings.design.json" }, "rojo", atlas);
      assert.ok(!v.isError, text(v));
      const [summary, json] = text(v).split("\n");
      assert.match(summary!, /3 mode\(s\) x 1 screen\(s\), lowest grade A/);
      const data = JSON.parse(json!) as { grades: Record<string, Record<string, string>>; issues: string[] };
      assert.deepEqual(Object.keys(data.grades), ["dark", "light", "fantasy"]);
      assert.ok(data.issues.length <= 12);
      const i = designMode(dir, { file: "design/main-menu-settings.design.json", design_action: "inspect", design_node: "settings-desktop/switch" }, "rojo", atlas);
      assert.ok(!i.isError, text(i));
      assert.match(text(i), /ThemeSwitch/);
      assert.ok(text(i).length < 6000, `inspect pages: ${text(i).length}`);
      assert.ok(designMode(dir, { file: "../escape.design.json" }, "rojo", atlas).isError);
      assert.match(text(designMode(dir, { file: "design/outside.design.json" }, "rojo", atlas)), /inside the project/);
      assert.match(text(designMode(dir, { file: "design/main-menu-settings.json" }, "rojo", atlas)), /\.design\.json/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("dry-runs compile and preview by default with a summary only, and writes on write=true without the document again", () => {
    const dir = project();
    try {
      const dry = designMode(dir, { file: "design/main-menu-settings.design.json", design_action: "compile" }, "rojo", atlas);
      assert.ok(!dry.isError, text(dry));
      assert.match(text(dry), /Dry run design/);
      assert.match(text(dry), /Modes fantasy change more than colours/);
      assert.ok(text(dry).length < 2500, `dry run stays small: ${text(dry).length}`);
      assert.doesNotMatch(text(dry), /"className"|UIListLayout/, "no compiled tree in the result");
      assert.ok(!existsSync(join(dir, "src")), "a dry run writes nothing");
      const wrote = designMode(dir, { file: "design/main-menu-settings.design.json", design_action: "compile", design_mode: "light", write: true }, "rojo", atlas);
      assert.ok(!wrote.isError, text(wrote));
      const model = JSON.parse(readFileSync(join(dir, "src", "gui", "MainMenu.model.json"), "utf8")) as ModelNode;
      assert.equal(model.attributes?.RGbloxMode, "light");
      assert.match(readFileSync(join(dir, "src", "client", "MainMenuController.client.luau"), "utf8"), /RGbloxModes/);
      const luau = designMode(dir, { file: "design/main-menu-settings.design.json", design_action: "compile", write: true, format: "luau" }, "script-sync", atlas);
      assert.ok(!luau.isError, text(luau));
      assert.match(readFileSync(join(dir, "src", "client", "MainMenuBuilder.luau"), "utf8"), /^--!strict/);
      assert.ok(designMode(dir, { file: "design/main-menu-settings.design.json", design_action: "compile", design_mode: "neon" }, "rojo", atlas).isError);
      const pdry = designMode(dir, { file: "design/main-menu-settings.design.json", design_action: "preview" }, "rojo", atlas);
      assert.match(text(pdry), /Dry run preview/);
      assert.ok(!existsSync(join(dir, "design", "main-menu-settings.preview.html")));
      designMode(dir, { file: "design/main-menu-settings.design.json", design_action: "preview", write: true }, "rojo", atlas);
      assert.match(readFileSync(join(dir, "design", "main-menu-settings.preview.html"), "utf8"), /RGBLOX_READY/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports an invalid document with its paths, not a stack", () => {
    const dir = project();
    try {
      writeFileSync(join(dir, "design", "bad.design.json"), JSON.stringify({ format: "rgblox-design/1", name: "Bad", pages: [{ name: "P", frames: [{ id: "f", screen: "S", role: "menu", size: [10, 10], children: [{ id: "x", type: "text", textColor: "{nope.no}" }] }] }] }));
      const r = designMode(dir, { file: "design/bad.design.json" }, "rojo", atlas);
      assert.ok(r.isError);
      assert.match(text(r), /not valid/);
      assert.match(text(r), /nope/);
      writeFileSync(join(dir, "design", "broken.design.json"), "{");
      assert.match(text(designMode(dir, { file: "design/broken.design.json" }, "rojo", atlas)), /Not JSON/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("design preview and inspect (ADR-037)", () => {
  it("writes one offline page with every mode, frame and viewport, and the +35% text variant", () => {
    const reg = shipped("main-menu-settings.design.json");
    const data = designPreviewData(reg);
    assert.deepEqual(data.modes, ["dark", "light", "fantasy"]);
    const html = designPreviewHtml(data);
    assert.match(html, /^<!DOCTYPE html>/i);
    assert.match(html, /approximation/i);
    assert.match(html, /RGBLOX_READY/);
    assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|https?:\/\//, "self-contained: no external fetch");
    const json = html.slice(html.indexOf("const DATA"));
    assert.doesNotMatch(json.slice(0, json.indexOf("\n")), /<\/script/i, "embedded JSON escapes <");
  });

  it("inspects a frame as a list of its nodes and one node with its resolved tokens", () => {
    const res = resolveDesign(shipped("shop-inventory.design.json"), "cartoon");
    const all = inspectDesign(res);
    assert.ok(Array.isArray((all as { frames?: unknown[] }).frames));
    const one = JSON.stringify(inspectDesign(res, "shop-desktop/buy"));
    assert.match(one, /open:Purchase/);
  });

  it("drops the execution key only when it forbids tasks", () => {
    const schema = { type: "object", properties: {} };
    assert.equal("execution" in leanTool({ name: "a", inputSchema: schema, execution: { taskSupport: "forbidden" } }), false);
    assert.deepEqual(leanTool({ name: "b", inputSchema: schema, execution: { taskSupport: "optional" } }).execution, { taskSupport: "optional" });
  });
});
