import assert from "node:assert/strict";
import { copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { formatHook } from "../src/hooks/format.ts";
import { loadProject } from "../src/project/load.ts";
import { which } from "../src/util/exec.ts";
import { runLadder } from "../src/verify/ladder.ts";
import { cleanup, copyFixture, fixtures } from "./helpers.ts";

const have = (b: string): boolean => which(b) !== undefined;
const defs = process.env.RGBLOX_DEFINITIONS;

describe("verify_static ladder with the real toolchain", () => {
  it("passes on the clean fixture (tools present) and skips cleanly when missing", { skip: have("stylua") ? false : "stylua not on PATH" }, async () => {
    const dir = copyFixture("native-basic");
    try {
      writeFileSync(join(dir, "selene.toml"), 'std = "roblox"\n');
      copyFileSync(join(fixtures, "selene-std", "roblox.yml"), join(dir, "roblox.yml"));
      const r = await runLadder(loadProject(dir), { env: process.env });
      const byStep = Object.fromEntries(r.steps.map((s) => [s.step, s]));
      assert.equal(byStep.schema!.status, "passed");
      assert.equal(byStep.stylua!.status, "passed", JSON.stringify(byStep.stylua));
      if (have("selene")) assert.equal(byStep.selene!.status, "passed", JSON.stringify(byStep.selene));
      if (have("luau-lsp") && defs) assert.equal(byStep.analyze!.status, "passed", JSON.stringify(byStep.analyze));
      if (have("lune")) assert.equal(byStep.tests!.status, "passed", JSON.stringify(byStep.tests));
      // No tools and no cached definitions (ADR-044 checks API names whenever definitions are cached).
      const none = await runLadder(loadProject(dir), { env: { PATH: "/nonexistent", CLAUDE_PLUGIN_DATA: "/nonexistent" } });
      assert.ok(none.steps.filter((s) => s.step !== "schema").every((s) => s.status === "skipped"), JSON.stringify(none.steps));
      assert.equal(none.ok, true);
    } finally {
      cleanup(dir);
    }
  });

  it("finds formatting, lint, type and test failures", { skip: have("stylua") && have("selene") ? false : "stylua/selene not on PATH" }, async () => {
    const dir = copyFixture("native-basic");
    try {
      writeFileSync(join(dir, "selene.toml"), 'std = "roblox"\n');
      copyFileSync(join(fixtures, "selene-std", "roblox.yml"), join(dir, "roblox.yml"));
      writeFileSync(join(dir, "src", "server", "Bad.server.luau"), 'local  unused=1\nlocal n: number = "text"\nwait(1)\n');
      writeFileSync(join(dir, "tests", "fail.spec.luau"), 'error("expected failure")\n');
      const r = await runLadder(loadProject(dir), { env: process.env });
      const byStep = Object.fromEntries(r.steps.map((s) => [s.step, s]));
      assert.equal(r.ok, false);
      assert.equal(byStep.stylua!.status, "failed");
      assert.ok(byStep.selene!.findings.some((f) => f.code === "deprecated"), JSON.stringify(byStep.selene));
      if (have("luau-lsp") && defs) assert.ok(byStep.analyze!.findings.some((f) => f.code === "TypeError"), JSON.stringify(byStep.analyze));
      if (have("lune")) assert.ok(byStep.tests!.findings.some((f) => f.file === "tests/fail.spec.luau"), JSON.stringify(byStep.tests));
    } finally {
      cleanup(dir);
    }
  });
});

describe("PostToolUse format hook", () => {
  it("formats an edited .luau file in place and reports lint findings", { skip: have("stylua") ? false : "stylua not on PATH" }, async () => {
    const dir = copyFixture("native-basic");
    try {
      writeFileSync(join(dir, "selene.toml"), 'std = "roblox"\n');
      copyFileSync(join(fixtures, "selene-std", "roblox.yml"), join(dir, "roblox.yml"));
      const f = join(dir, "src", "shared", "Fmt.luau");
      writeFileSync(f, "local  x=1\nwait(1)\nreturn x\n");
      const out = await formatHook({ tool_name: "Edit", tool_input: { file_path: f }, cwd: dir, session_id: `t${Date.now()}` });
      assert.match(out.context ?? "", /StyLua reformatted src\/shared\/Fmt\.luau/);
      if (have("selene")) assert.match(out.context ?? "", /deprecated/);
    } finally {
      cleanup(dir);
    }
  });

  it("ignores non-Luau files and plain .lua outside game folders", async () => {
    assert.deepEqual(await formatHook({ tool_input: { file_path: "/tmp/readme.md" } }), {});
    assert.deepEqual(await formatHook({ tool_input: { file_path: "/tmp/nvim/init.lua" } }), {});
  });
});
