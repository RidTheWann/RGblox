import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadProject } from "../src/project/load.ts";
import { registerTools } from "../src/tools/registry.ts";
import { PlanOnlyTransport, StudioSession } from "../src/transport/session.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { which } from "../src/util/exec.ts";
import { projectLuauFiles } from "../src/verify/ladder.ts";
import type { ScenarioResult } from "../src/verify/playtest.ts";
import { luneBin, pkgRoot } from "./helpers.ts";

// ADR-025: trigger evals start in a copy of evals/fixtures/obby-rush while RGblox's own tools are mocked, and the
// /rgblox:init cases start in an empty folder. A mock that describes another game than the folder Claude sees makes
// the run measure the contradiction instead of the skill (init asked instead of adopting; verify found no tests).
// The project half of each mock must say what the real tool says about that folder; Studio's half stays invented.

const plugin = join(pkgRoot, "..", "..", "plugins", "rgblox");
const evals = join(plugin, "evals");
const fixture = join(evals, "fixtures", "obby-rush");
// outcome-verify and outcome-playtest-qa are about a type error and a failing playtest, so they start in the fixture
// with the faults their mocks report laid over it.
const bugs = join(evals, "fixtures", "obby-rush-bugs");
const SCAFFOLD_WITH_BUGS = `#!/usr/bin/env bash
# Copies the Obby Rush fixture into the workspace, then the faults this case is about (fixtures/obby-rush-bugs).
set -euo pipefail
cp -R "$(dirname "$0")/../fixtures/obby-rush/." .
cp -R "$(dirname "$0")/../fixtures/obby-rush-bugs/." .
`;
const guard = (JSON.parse(readFileSync(join(plugin, ".mcp.json"), "utf8")) as { mcpServers: { rgblox: { env: { RGBLOX_GUARD: string } } } }).mcpServers.rgblox.env.RGBLOX_GUARD;

function caller(dir: string, env: NodeJS.ProcessEnv = {}): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
  const ctx: ToolContext = { baseDir: dir, env: { ...env, RGBLOX_GUARD: guard }, session: () => new StudioSession(new PlanOnlyTransport("test")) };
  const server = new McpServer({ name: "t", version: "0" });
  registerTools(server, ctx);
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>, extra: unknown) => Promise<ToolResult> }> })._registeredTools;
  return (name, args) => tools[name]!.handler(args, {});
}

function split(text: string): { summary: string; data: Record<string, unknown> } {
  const nl = text.indexOf("\n");
  return { summary: text.slice(0, nl), data: JSON.parse(text.slice(nl + 1)) as Record<string, unknown> };
}

function mock(rel: string): { text: string; summary: string; data: Record<string, unknown> } {
  const text = readFileSync(join(evals, rel), "utf8");
  return { text, ...split(text.trimEnd()) };
}

interface Step {
  step: string;
  status: string;
  ms: number;
  count: number;
  note?: string;
  findings: Array<{ file: string; line: number; code: string; message: string }>;
}

const lineOf = (dir: string, file: string, line: number): string => readFileSync(join(dir, file), "utf8").split("\n")[line - 1] ?? "";

describe("eval mocks describe the folder the eval starts in", () => {
  let game = "";
  let buggy = "";
  let empty = "";
  before(() => {
    game = mkdtempSync(join(tmpdir(), "rgblox-evalfix-"));
    cpSync(fixture, game, { recursive: true });
    buggy = mkdtempSync(join(tmpdir(), "rgblox-evalbugs-"));
    cpSync(fixture, buggy, { recursive: true });
    cpSync(bugs, buggy, { recursive: true });
    empty = mkdtempSync(join(tmpdir(), "rgblox-evalempty-"));
  });
  after(() => {
    rmSync(game, { recursive: true, force: true });
    rmSync(buggy, { recursive: true, force: true });
    rmSync(empty, { recursive: true, force: true });
  });

  it("project_inspect: the real result on the fixture, with the mocked machine's root and no Rojo binary", async () => {
    const real = split((await caller(game)("project_inspect", {})).content[0]!.text);
    const m = mock("mocks/rgblox/project_inspect.md");
    assert.equal(m.summary, real.summary);
    const expected = { ...real.data, root: m.data.root, rojo: { ...(real.data.rojo as Record<string, unknown>), binary: null } };
    assert.deepEqual(m.data, expected, "regenerate mocks/rgblox/project_inspect.md from project_inspect on the fixture");
  });

  it("rgblox_status: the fixture's project counts and the guard mode .mcp.json sets", async () => {
    const real = split((await caller(game)("rgblox_status", {})).content[0]!.text);
    const m = mock("mocks/rgblox/rgblox_status.md");
    const { root: _realRoot, ...realProject } = real.data.project as Record<string, unknown>;
    const { root: _mockRoot, ...mockProject } = m.data.project as Record<string, unknown>;
    assert.deepEqual(mockProject, realProject);
    assert.equal(m.data.guard, real.data.guard);
    assert.equal(m.data.guard, guard);
    assert.equal(m.data.guard_note, real.data.guard_note);
    assert.match(m.summary, new RegExp(`, guard ${guard}, project mode ${String(realProject.mode)}, target "`));
    assert.deepEqual(Object.keys(m.data).slice(0, 6), ["rgblox", "node", "transport", "guard", "guard_note", "project"]);
  });

  it("verify_static: the fixture's files and tests, and findings on lines that exist", () => {
    const m = mock("mocks/rgblox/verify_static.md");
    const project = loadProject(game);
    assert.equal(m.data.files, projectLuauFiles(project).length);
    const specs = readdirSync(join(fixture, "tests"), { recursive: true }).filter((f) => /\.(spec|test)\.luau$/.test(String(f)));
    const steps = m.data.steps as Array<{ step: string; status: string; note?: string; findings: Array<{ file: string; line: number; message: string }> }>;
    const tests = steps.find((s) => s.step === "tests")!;
    assert.equal(tests.status, "passed");
    assert.equal(tests.note, `${specs.length} test file(s)`);
    assert.ok(specs.length > 0, "the verify prompts talk about the user's Lune tests");
    for (const s of steps) {
      for (const f of s.findings) {
        const file = join(fixture, f.file);
        assert.ok(existsSync(file), `${s.step}: ${f.file} is not in the fixture`);
        const line = readFileSync(file, "utf8").split("\n")[f.line - 1] ?? "";
        assert.match(line, /\bwait\(/, `${s.step}: ${f.file}:${f.line} should hold the deprecated wait() it reports`);
      }
    }
  });

  it("init's cases get the real status of an empty folder, in every init trigger case", async () => {
    const real = split((await caller(empty)("rgblox_status", {})).content[0]!.text);
    const m = mock("outcome-init/mocks/rgblox/rgblox_status.md");
    const realError = String((real.data.project as { error: string }).error);
    assert.ok(realError.includes(empty), "the real message names the folder");
    // The eval's folder has a new random name every run, so the mock says "the current folder" instead.
    assert.deepEqual(m.data.project, { error: realError.replace(empty, "the current folder") });
    assert.equal(m.data.guard, guard);
    assert.equal(m.data.guard_note, real.data.guard_note);
    assert.ok(!("last_push" in m.data) && !("snapshots" in m.data), "a folder without a project has no push state");
    assert.doesNotMatch(m.summary, /project mode/);
    const initCases = readdirSync(evals).filter((d) => d.startsWith("trigger-init-"));
    assert.ok(initCases.length >= 10);
    let named = 0;
    for (const c of initCases) {
      // "/rgblox:init adopt MyOldGame" means that game is the place open in Studio; a mock with another place open
      // makes Claude stop and ask which one, rightly (full run of 2026-12-07).
      const adopt = /^\/rgblox:init adopt (\S+)\s*$/m.exec(readFileSync(join(evals, c, "prompt.md"), "utf8"));
      const expected = adopt ? m.text.replaceAll("Obby Rush", adopt[1]!) : m.text;
      if (adopt) named++;
      assert.equal(readFileSync(join(evals, c, "mocks", "rgblox", "rgblox_status.md"), "utf8"), expected, c);
    }
    assert.ok(named >= 1, "the corpus adopts a named game at least once");
  });

  it("outcome-verify and outcome-playtest-qa start in the fixture with its faults laid over it", () => {
    for (const c of ["outcome-verify", "outcome-playtest-qa"]) {
      assert.equal(readFileSync(join(evals, c, "scaffold.sh"), "utf8"), SCAFFOLD_WITH_BUGS, c);
      assert.match(readFileSync(join(evals, c, "case.yaml"), "utf8"), /^ {2}scaffold_script: scaffold\.sh$/m, c);
    }
  });

  it("outcome-verify: the real ladder's result on that folder, selene's findings on lines that hold them", async () => {
    const m = mock("outcome-verify/mocks/rgblox/verify_static.md");
    const steps = m.data.steps as Step[];
    assert.equal(m.data.files, projectLuauFiles(loadProject(buggy)).length);
    assert.equal(m.summary, `${m.data.ok ? "PASS" : "FAIL"} ${steps.map((s) => `${s.step}:${s.status}${s.count ? `(${s.count})` : ""}`).join(" ")}`);
    // selene's Roblox standard library comes from the network, so its step is checked against the files: every
    // deprecated wait() in the folder is reported, on the line that holds it.
    const waits = projectLuauFiles(loadProject(buggy)).flatMap((f) =>
      readFileSync(join(buggy, f), "utf8")
        .split("\n")
        .flatMap((l, i) => (/(^|[^.\w])wait\(/.test(l) ? [`${f}:${i + 1}`] : [])),
    );
    const selene = steps.find((s) => s.step === "selene")!;
    assert.deepEqual(selene.findings.map((f) => `${f.file}:${f.line}`).sort(), waits.sort());
    // The other steps are the real ones wherever their tool is installed (CI installs them all).
    const run = ["schema", "stylua", "analyze", "tests"].filter(
      (s) => (s !== "stylua" || which("stylua")) && (s !== "analyze" || (which("luau-lsp") && process.env.RGBLOX_DEFINITIONS)) && (s !== "tests" || luneBin()),
    );
    const real = split((await caller(buggy, process.env)("verify_static", { steps: run })).content[0]!.text);
    const same = (s: Step): Step => ({ ...s, ms: 0, ...(s.note ? { note: s.note.replace(/definitions: \w+/, "definitions: *") } : {}) });
    for (const r of real.data.steps as Step[]) assert.deepEqual(same(steps.find((s) => s.step === r.step)!), same(r), r.step);
    const typeError = steps.find((s) => s.step === "analyze")!.findings.find((f) => f.code === "TypeError")!;
    assert.match(lineOf(buggy, typeError.file, typeError.line), /\+= amount/);
  });

  it("verify_playtest: the scenarios each folder holds, and a run result that follows outcome-playtest-qa's scenario", async () => {
    for (const [dir, rel] of [
      [game, "mocks/rgblox/verify_playtest.md"],
      [buggy, "outcome-playtest-qa/mocks/rgblox/verify_playtest.md"],
    ] as const) {
      const [summary, json] = (await caller(dir)("verify_playtest", {})).content[0]!.text.split("\n");
      const text = readFileSync(join(evals, rel), "utf8");
      assert.ok(text.includes(`\`${summary}\``) && text.includes(`\`${json}\``), `${rel} should list ${json}`);
    }
    const text = readFileSync(join(evals, "outcome-playtest-qa/mocks/rgblox/verify_playtest.md"), "utf8");
    const result = (JSON.parse(text.split("\n").find((l) => l.startsWith('{"results"'))!) as { results: ScenarioResult[] }).results[0]!;
    const scenario = JSON.parse(readFileSync(join(buggy, result.file), "utf8")) as { name: string; steps: Array<Record<string, { datamodel?: string; expect?: string } | number>> };
    assert.equal(result.name, scenario.name);
    const names = scenario.steps.map((st) => {
      const kind = Object.keys(st)[0]!;
      if (kind === "wait") return `wait ${String(st.wait)}s`;
      if (kind === "luau") return `luau(${(st.luau as { datamodel?: string }).datamodel ?? "Server"})`;
      return kind;
    });
    assert.deepEqual(result.steps.map((o) => [o.index, o.step]), names.map((n, i) => [i, n]));
    const failed = result.steps.filter((o) => !o.ok);
    assert.equal(failed.length, 1);
    const check = scenario.steps[failed[0]!.index]!.luau as { expect: string };
    assert.equal(failed[0]!.detail, `expected ${JSON.stringify(check.expect)}, got "0"`);
    const shot = /step(\d+)-0\.png$/.exec(result.screenshots[0] ?? "");
    assert.ok(shot && "screenshot" in scenario.steps[Number(shot[1])]!, "the screenshot file is named after its step");
    assert.ok("console" in scenario.steps.find((st) => "console" in st)!, "a console step captures the tail");
    // The console tail points at the line that does the arithmetic and the call that passes it a string.
    assert.match(result.consoleTail ?? "", /ServerScriptService\.Server\.Coins:18: attempt to perform arithmetic \(add\) on number and string/);
    assert.match(lineOf(buggy, "src/server/Coins.luau", 18), /\+= amount/);
    assert.match(result.consoleTail ?? "", /Line 37\b/);
    assert.match(lineOf(buggy, "src/server/Coins.luau", 37), /award\(player, coin\.Name\)/);
  });

  it("outcome-world-lighting: the real cyberpunk-night lighting dry run", async () => {
    const real = (await caller(game)("world_build", { mode: "lighting", lighting: "cyberpunk-night" })).content[0]!.text;
    assert.equal(mock("outcome-world-lighting/mocks/rgblox/world_build.md").text, `${real}\n`);
  });
});

// ADR-038: the fast-lane outcome cases mock each builder with what the real tool answers on the fixture, for the
// recipe the prompt asks for, written and dry-run, so the usual way and the fast lane meet the same answers.
describe("fast-lane eval mocks are the real builders' answers on the fixture", () => {
  let game = "";
  before(() => {
    game = mkdtempSync(join(tmpdir(), "rgblox-evalfast-"));
    cpSync(fixture, game, { recursive: true });
  });
  after(() => rmSync(game, { recursive: true, force: true }));

  /** The two-line answers an agent mock gives verbatim ("exactly these two lines:"), in order. */
  function exactAnswers(rel: string): string[] {
    const lines = readFileSync(join(evals, rel), "utf8").split("\n");
    return lines.flatMap((l, i) => (/exactly these two lines/.test(l) ? [`${lines[i + 1]}\n${lines[i + 2]}`] : []));
  }

  const cases: Array<[string, string, Record<string, unknown>, string[]]> = [
    ["ui", "gui_build", { template: "shop", theme: "fantasy" }, ["write", "dry"]],
    ["fx", "vfx_build", { preset: "fireball" }, ["write", "dry", "preview"]],
    ["anim", "anim_build", { pack: "brawler" }, ["write", "dry"]],
    ["world", "world_build", { biome: "snowy-peaks", lighting: "arctic-crisp", emit_terrain: true, emit_lighting_script: true }, ["write"]],
  ];
  for (const [lane, tool, recipe, order] of cases) {
    it(`outcome-token-saver-fast-${lane}: ${tool}`, async () => {
      const call = caller(game);
      const text = async (args: Record<string, unknown>) => {
        const r = await call(tool, args);
        return r.content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join("\n");
      };
      const real: Record<string, string> = { dry: await text(recipe), write: await text({ ...recipe, write: true }) };
      if (order.includes("preview")) real.preview = await text({ ...recipe, mode: "preview" });
      const rel = `outcome-token-saver-fast-${lane}/mocks/rgblox/${tool}.md`;
      assert.deepEqual(exactAnswers(rel), order.map((k) => real[k]), `regenerate ${rel} from ${tool} on the fixture`);
      if (lane === "world") {
        // The dry run's scripts are shortened in the mock; the rest is the real answer.
        const lines = readFileSync(join(evals, rel), "utf8").split("\n");
        const i = lines.findIndex((l) => l.includes("(a dry run)"));
        const mockDry = split(`${lines[i + 1]}\n${lines[i + 2]}`);
        const realDry = split(real.dry!);
        assert.equal(mockDry.summary, realDry.summary);
        const strip = (d: Record<string, unknown>) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== "terrain_luau" && k !== "lighting_luau"));
        assert.deepEqual(strip(mockDry.data), strip(realDry.data));
        assert.deepEqual(Object.keys(mockDry.data), Object.keys(realDry.data));
      }
    });
  }
});
