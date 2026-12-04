import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { analyzeGui, compileGui, GUI_TEMPLATES, GUI_THEMES } from "../src/core/gui.ts";
import { registerTools } from "../src/tools/registry.ts";
import { PlanOnlyTransport, StudioSession } from "../src/transport/session.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { findEmoji, hasEmoji } from "../src/util/emoji.ts";
import { cleanup, copyFixture, parseResult } from "./helpers.ts";

// GUI design rules (ADR-013): no emoji anywhere in generated GUIs, original icons, styles and palettes.

function toolCaller(dir: string): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
  const ctx: ToolContext = { baseDir: dir, env: {}, session: () => new StudioSession(new PlanOnlyTransport("test")) };
  const server = new McpServer({ name: "t", version: "0" });
  registerTools(server, ctx);
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>, extra: unknown) => Promise<ToolResult> }> })._registeredTools;
  return (name, args) => tools[name]!.handler(args, {});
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
