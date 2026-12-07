import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { compileGui, GUI_TEMPLATES, type GuiBlueprint, type GuiNode } from "../src/core/gui.ts";
import { run, which } from "../src/util/exec.ts";
import { fixtures, luneBin, pkgRoot, runLuneFiles } from "./helpers.ts";

const templatesDir = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "init", "templates");
const mockDir = join(fixtures, "mock-roblox");

/** A modal panel the way the pipeline skill writes custom screens: a header (with its CloseButton) and a button. */
function modalPanel(name: string): GuiNode {
  return {
    kind: "panel",
    name,
    pos: [0.5, 0.5],
    size: [0.5, 0.5],
    anchor: [0.5, 0.5],
    children: [
      { kind: "header", name: "Header", pos: [0.5, 0], size: [1, 0.2], anchor: [0.5, 0], title: name },
      { kind: "button", name: "OkButton", pos: [0.5, 0.8], size: [0.4, 0.2], anchor: [0.5, 0.5], text: "OK" },
    ],
  };
}

/** Screens the scenarios load: three templates and two custom modal screens (one with two modals). */
const SCENARIO_SCREENS: Record<string, GuiBlueprint> = {
  hud: { template: "hud" },
  shop: { template: "shop" },
  settings: { template: "settings" },
  confirm: { name: "ConfirmGui", children: [modalPanel("ConfirmModal")] },
  pair: { name: "PairGui", children: [modalPanel("FirstModal"), modalPanel("SecondModal")] },
};

function controllerFor(bp: GuiBlueprint): string {
  const c = compileGui({ ...bp, emitController: true }).controller;
  assert.ok(c, "emitController yields a controller");
  return c;
}

describe("gui_build controller (modal input isolation, ADR-021)", () => {
  it("binds Esc/ButtonB per open modal through ContextActionService and never drops a processed ButtonB blindly", () => {
    for (const template of GUI_TEMPLATES) {
      const c = controllerFor({ template });
      assert.match(c, /^--!strict\n/, template);
      assert.match(c, /ContextActionService:BindActionAtPriority\(/, template);
      assert.match(c, /Enum\.ContextActionPriority\.High\.Value/, template);
      assert.match(c, /return Enum\.ContextActionResult\.Sink/, template);
      assert.match(c, /ContextActionService:UnbindAction\(m\.action\)/, template);
      assert.match(c, /screen\.Destroying:Connect/, template);
      assert.match(c, /\.SelectionGroup = true/, template);
      // The old controller returned early on every processed input, which drops the ButtonB press the engine
      // takes to cancel a gamepad selection inside the modal.
      assert.doesNotMatch(c, /if processed then/, template);
      assert.doesNotMatch(c, /FindFirstChildOfClass\("CanvasGroup"\)/, `${template}: the close target is the modal holding the CloseButton`);
    }
  });

  it("puts gamepad focus on start only on menus, never on a HUD", () => {
    const focus = (bp: GuiBlueprint): string => /local FOCUS_ON_START = (true|false)/.exec(controllerFor(bp))?.[1] ?? "missing";
    assert.equal(focus({ template: "hud" }), "false");
    assert.equal(focus({ template: "combat-hud" }), "false");
    assert.equal(focus({ name: "CustomHud", children: [{ kind: "button", name: "Shop", text: "SHOP" }] }), "false");
    for (const t of ["main-menu", "pause", "results", "dialog"] as const) assert.equal(focus({ template: t }), "true", t);
    for (const t of ["shop", "inventory", "settings"] as const) assert.equal(focus({ template: t }), "false", `${t}: focus moves inside the modal when it opens`);
  });

  it(
    "type-checks under --!strict, passes selene and is StyLua-formatted for every template",
    { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" },
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "rgblox-controller-lint-"));
      try {
        for (const f of [".luaurc", "stylua.toml", "selene.toml"]) copyFileSync(join(templatesDir, f), join(dir, f));
        const files: string[] = [];
        for (const template of GUI_TEMPLATES) {
          writeFileSync(join(dir, `${template}.client.luau`), controllerFor({ template }));
          files.push(`${template}.client.luau`);
        }
        writeFileSync(join(dir, "pair.client.luau"), controllerFor(SCENARIO_SCREENS.pair!));
        files.push("pair.client.luau");
        const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", ...files], { cwd: dir });
        const problems = (r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l));
        assert.deepEqual(problems, []);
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

  it(
    "handles mouse, keys, gamepad, stacked modals, screen toggles and destruction on a Lune mock of the engine",
    { skip: luneBin() ? false : "lune not on PATH" },
    () => {
      const files: Record<string, string> = {
        "engine.luau": readFileSync(join(mockDir, "engine.luau"), "utf8"),
        "main.luau": readFileSync(join(mockDir, "controller-scenarios.luau"), "utf8"),
      };
      for (const [file, bp] of Object.entries(SCENARIO_SCREENS)) {
        const built = compileGui({ ...bp, emitController: true });
        files[`${file}.model.json`] = JSON.stringify(built.model);
        files[`${file}.client.luau`] = built.controller!;
      }
      const r = runLuneFiles(files, "main.luau");
      assert.equal(r.status, 0, r.stderr);
      const checks = r.json as Array<{ name: string; ok: boolean; detail?: string }>;
      assert.ok(Array.isArray(checks) && checks.length >= 50, `report: ${r.stdout.slice(-400)}`);
      const failed = checks.filter((c) => !c.ok).map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ""}`);
      assert.deepEqual(failed, []);
    },
  );
});
