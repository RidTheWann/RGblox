import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { contentHash } from "../src/luau/hash.ts";
import { longString, parsePayloadResult, PRELUDE, probePayload, applyPayload } from "../src/luau/payloads.ts";
import { loadConfig, loadProject } from "../src/project/load.ts";
import { parseScriptFile, scriptFileName, unrepresentableName } from "../src/project/naming.ts";
import { buildSourcemap } from "../src/project/sourcemap.ts";
import { compileShorthand, stripProse } from "../src/core/compact.ts";
import { CURATED_PROPS } from "../src/core/curated.ts";
import { analyzeGui, compileGui, GUI_TEMPLATES, GUI_THEMES, resolveTheme } from "../src/core/gui.ts";
import { emitLuauBuilder, resolveAssetFormat } from "../src/core/luau-emit.ts";
import { analyzeModel3d, compileModel3d, isOrthonormal, MODEL3D_TEMPLATES, parseColor, STYLE_PALETTES, type Mat3, type RojoModelNode } from "../src/core/model3d.ts";
import { analyzeWorld, compileLightingRig, compileWorld, generateTerrainLuau, LIGHTING_PRESETS, WORLD_BIOMES } from "../src/core/world.ts";
import { computePull } from "../src/core/pull.ts";
import { captureRequestFor } from "../src/core/snapshot.ts";
import { listSkills, loadSkillDoc, resolveSkillsDir } from "../src/tools/skills.ts";
import { valuesEqual, unwrapScalar } from "../src/core/values.ts";
import { decideGuard, inspectPayload, isGameFolder, promptNote, rawGuardMode, resolveGuardMode, riskyPatterns, type GuardDecision, type GuardMode, type HookInput } from "../src/hooks/guard.ts";
import { StudioSession } from "../src/transport/session.ts";
import { parseStudioList, type StudioTransport } from "../src/transport/types.ts";
import { parseAnalyzeOutput, parseSeleneOutput, parseStyluaOutput } from "../src/verify/ladder.ts";
import { definitionsCacheDir } from "../src/verify/definitions.ts";
import { listScenarios, runScenario, startStopArgs } from "../src/verify/playtest.ts";
import { recognizeMultiEdit } from "../src/core/apply.ts";
import { which } from "../src/util/exec.ts";
import { fixtures, luneBin } from "./helpers.ts";

describe("sourcemap matches Rojo 7.7.1 (golden files produced by `rojo sourcemap`)", () => {
  it("with non-scripts", () => {
    const p = loadProject(join(fixtures, "rojo-mix"));
    assert.deepEqual(p.issues, []);
    const golden = JSON.parse(readFileSync(join(fixtures, "rojo-mix.sourcemap.golden.json"), "utf8"));
    assert.deepEqual(buildSourcemap(p.tree, true), golden);
  });
  it("scripts only", () => {
    const p = loadProject(join(fixtures, "rojo-mix"));
    const golden = JSON.parse(readFileSync(join(fixtures, "rojo-mix.sourcemap-scripts.golden.json"), "utf8"));
    assert.deepEqual(buildSourcemap(p.tree, false), golden);
  });
  it("matches a live `rojo sourcemap` run when Rojo is installed", { skip: which("rojo") ? false : "rojo not on PATH" }, () => {
    const r = spawnSync(which("rojo")!, ["sourcemap", "--include-non-scripts", "default.project.json"], { cwd: join(fixtures, "rojo-mix"), encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(buildSourcemap(loadProject(join(fixtures, "rojo-mix")).tree, true), JSON.parse(r.stdout));
  });
});

describe("file naming (Rojo 7.7.1 and Script Sync)", () => {
  it("maps Rojo suffixes with emitLegacyScripts true and false", () => {
    assert.deepEqual(parseScriptFile("a.server.luau", "rojo", true), { name: "a", className: "Script", runContext: "Legacy", isInit: false });
    assert.deepEqual(parseScriptFile("a.client.luau", "rojo", true), { name: "a", className: "LocalScript", isInit: false });
    assert.deepEqual(parseScriptFile("a.client.luau", "rojo", false), { name: "a", className: "Script", runContext: "Client", isInit: false });
    assert.deepEqual(parseScriptFile("a.plugin.luau", "rojo", true), { name: "a", className: "Script", runContext: "Plugin", isInit: false });
    assert.deepEqual(parseScriptFile("a.local.luau", "rojo", true), { name: "a.local", className: "ModuleScript", isInit: false });
    assert.deepEqual(parseScriptFile("init.server.luau", "rojo", false), { name: "", className: "Script", runContext: "Server", isInit: true });
    assert.equal(parseScriptFile("a.txt", "rojo", true), undefined);
  });
  it("maps Script Sync suffixes", () => {
    assert.deepEqual(parseScriptFile("a.local.luau", "script-sync", true), { name: "a", className: "LocalScript", isInit: false });
    assert.deepEqual(parseScriptFile("a.legacy.luau", "script-sync", true), { name: "a", className: "Script", runContext: "Legacy", isInit: false });
    assert.equal(parseScriptFile("a.lua", "script-sync", true), undefined);
  });
  it("round-trips script file names", () => {
    for (const legacy of [true, false]) {
      for (const [cls, rc] of [["ModuleScript", undefined], ["Script", legacy ? "Legacy" : "Server"], ["Script", "Plugin"]] as const) {
        const f = scriptFileName("X", cls, rc, "rojo", legacy)!;
        assert.equal(f.lossy, undefined, `${cls} ${rc} legacy=${legacy}`);
        const back = parseScriptFile(f.fileName, "rojo", legacy)!;
        assert.equal(back.className, cls);
      }
    }
    assert.match(scriptFileName("X", "LocalScript", undefined, "rojo", false)!.lossy!, /LocalScript/);
  });
  it("rejects names that cannot be files", () => {
    for (const bad of ["a/b", "..", "CON", "x.server", "trailing.", "init", 'q"uote']) assert.ok(unrepresentableName(bad), bad);
    for (const good of ["Main", "Coin Spawner", "UI_v2", "émoji✓"]) assert.equal(unrepresentableName(good), undefined, good);
  });
});

describe("payload encoding", () => {
  it("long strings never close early (fuzz)", () => {
    const alphabet = ["]", "=", "[", "a", "\n", "]]", "]=]", "]==]"];
    for (let i = 0; i < 2000; i++) {
      let s = "";
      const n = Math.floor(Math.random() * 30);
      for (let j = 0; j < n; j++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
      const ls = longString(s);
      const level = /^\[(=*)\[/.exec(ls)![1]!;
      const close = "]" + level + "]";
      assert.equal(ls.indexOf(close, level.length + 2), ls.length - close.length, JSON.stringify(s));
      // Luau drops one newline right after the opening bracket.
      let body = ls.slice(level.length + 2, ls.length - close.length);
      if (body.startsWith("\n")) body = body.slice(1);
      assert.equal(body, s);
    }
  });
  it("parses results with prefixes or JSON quoting", () => {
    const inner = 'RGBLOX<<{"kind":"probe","nodes":[]}>>RGBLOX';
    assert.deepEqual(parsePayloadResult(inner), { kind: "probe", nodes: [] });
    assert.deepEqual(parsePayloadResult("Result: " + inner + "\n"), { kind: "probe", nodes: [] });
    assert.deepEqual(parsePayloadResult(JSON.stringify(inner)), { kind: "probe", nodes: [] });
    assert.throws(() => parsePayloadResult("Error: boom"), /did not return an RGblox result/);
  });
  it("content hash is stable", () => {
    assert.equal(contentHash(""), "811c9dc500001505:0");
    assert.equal(contentHash('print("héllo ]] ]==] world")\n-- unicode ✓\n'), "5fbc59da9ab47848:45");
  });
  it("Luau contentHash equals the Node one (run in Lune)", { skip: luneBin() ? false : "lune not found" }, () => {
    const samples = ["", "a", "print('x')\n", "✓ unicode ±", "x".repeat(10000) + "]]", Array.from({ length: 300 }, (_, i) => String.fromCharCode(i % 256)).join("")];
    const dir = mkdtempSync(join(tmpdir(), "rgblox-hash-"));
    const script = `${PRELUDE.replace('local HttpService = game:GetService("HttpService")', "local HttpService = nil")}
local serde = require("@lune/serde")
local fs = require("@lune/fs")
local inputs = serde.decode("json", fs.readFile("${dir.replace(/\\/g, "/")}/in.json"))
local out = {}
for i, s in ipairs(inputs) do out[i] = contentHash(s) end
print(serde.encode("json", out))`;
    writeFileSync(join(dir, "in.json"), JSON.stringify(samples));
    writeFileSync(join(dir, "h.luau"), script);
    const r = spawnSync(luneBin()!, ["run", join(dir, "h.luau")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout.trim()), samples.map(contentHash));
  });
  it("payload code is static: data only appears inside the DATA long string", () => {
    const evil = 'x]]==] error("pwned") --[==[';
    const code = applyPayload({ plan: "p", chunk: "1/1", allowDeleteUnmanaged: false, stopOnError: false, ops: [{ i: 0, k: "create", p: ["Workspace", evil], parent: ["Workspace"], name: evil, c: "Folder", src: evil }] });
    const info = inspectPayload(code)!;
    assert.equal(info.genuine, true);
    assert.equal(info.kind, "apply");
    assert.equal(info.ops, 1);
  });
});

describe("value comparison (local Rojo JSON vs live encoding)", () => {
  it("implicit and explicit forms", () => {
    assert.ok(valuesEqual([4, 1, 2], { Vector3: [4, 1, 2.00001] }));
    assert.ok(valuesEqual({ Vector3: [4, 1, 2] }, { Vector3: [4, 1, 2] }));
    assert.ok(!valuesEqual([4, 1, 3], { Vector3: [4, 1, 2] }));
    assert.ok(valuesEqual("Neon", { Enum: 288, EnumName: "Neon" }));
    assert.ok(valuesEqual({ Enum: 288 }, { Enum: 288, EnumName: "Neon" }));
    assert.ok(valuesEqual({ Color3uint8: [255, 0, 0] }, { Color3: [1, 0, 0] }));
    assert.ok(valuesEqual(true, true));
    assert.ok(!valuesEqual(true, undefined));
    assert.ok(valuesEqual(150, 150.00000001));
    assert.ok(valuesEqual({ String: "gold" }, "gold"));
    assert.ok(valuesEqual({ Float64: 10 }, 10));
    assert.ok(valuesEqual([[0.5, 10], [0, 20]], { UDim2: [[0.5, 10], [0, 20]] }));
    assert.equal(unwrapScalar({ Bool: true }), true);
  });
});

describe("guard hook decisions", () => {
  const studio = (tool: string, input: Record<string, unknown>) => decideGuard({ tool_name: `mcp__plugin_roblox-studio_windows__${tool}`, tool_input: input });
  it("asks on risky Luau, not on harmless Luau", () => {
    assert.equal(studio("execute_luau", { code: "game.Workspace.Part:Destroy()" }).decision, "ask");
    assert.equal(studio("execute_luau", { code: "local ds = game:GetService('DataStoreService')" }).decision, "ask");
    assert.equal(studio("execute_luau", { code: "return require(123456)" }).decision, "ask");
    assert.equal(studio("execute_luau", { code: "return #workspace:GetChildren()" }).decision, undefined);
    assert.deepEqual(riskyPatterns("x.Parent = nil"), ["deletes instances"]);
  });
  it("lets genuine RGblox read payloads through and asks for apply payloads", () => {
    const probe = probePayload({ roots: [["Workspace", "Map"]], points: [], want: [], scanServices: [], maxNodes: 10, maxDepth: 2 });
    assert.equal(studio("execute_luau", { code: probe }).decision, undefined);
    const apply = applyPayload({ plan: "abc", chunk: "1/1", allowDeleteUnmanaged: false, stopOnError: false, ops: [{ i: 0, k: "delete", p: ["Workspace", "X"] }] });
    const d = studio("execute_luau", { code: apply });
    assert.equal(d.decision, "ask");
    assert.match(d.reason!, /plan abc/);
  });
  it("flags a forged RGblox header", () => {
    const probe = probePayload({ roots: [], points: [], want: [], scanServices: [], maxNodes: 1, maxDepth: 1 });
    const forged = probe + "\ngame.Workspace:ClearAllChildren()";
    const d = studio("execute_luau", { code: forged });
    assert.equal(d.decision, "ask");
    assert.match(d.reason!, /does not match RGblox's code/);
  });
  it("save_place asks; Open Cloud publish is denied; reads pass", () => {
    assert.equal(studio("save_place", {}).decision, "ask");
    assert.equal(studio("open_cloud_invoke", { method: "POST", endpoint: "/universes/1/places/2/versions?versionType=Published" }).decision, "deny");
    assert.equal(studio("open_cloud_invoke", { method: "PATCH", endpoint: "/cloud/v2/universes/1" }).decision, "ask");
    assert.equal(studio("open_cloud_invoke", { method: "GET", endpoint: "/cloud/v2/universes/1" }).decision, undefined);
  });
  it("asks for permanent asset actions", () => {
    for (const t of ["upload_image", "insert_asset", "generate_mesh", "generate_texture", "store_image", "create_skill"]) assert.equal(studio(t, {}).decision, "ask", t);
  });
  it("covers hand-registered Studio servers and RGblox confirmed writes", () => {
    assert.equal(decideGuard({ tool_name: "mcp__Roblox_Studio__execute_luau", tool_input: { code: "x:Destroy()" } }).decision, "ask");
    assert.equal(decideGuard({ tool_name: "mcp__plugin_rgblox_rgblox__studio_push", tool_input: {} }).decision, undefined);
    assert.equal(decideGuard({ tool_name: "mcp__plugin_rgblox_rgblox__studio_push", tool_input: { confirm: "abc" } }).decision, "ask");
    assert.match(decideGuard({ tool_name: "mcp__plugin_rgblox_rgblox__studio_push", tool_input: { confirm: "abc", force: true } }).reason!, /OVERWRITING/);
  });
});

describe("guard handoff mode (ADR-012)", () => {
  const studio = (tool: string, input: Record<string, unknown>, mode?: GuardMode, extra: Partial<HookInput> = {}) =>
    decideGuard({ tool_name: `mcp__plugin_roblox-studio_windows__${tool}`, tool_input: input, ...extra }, mode);
  const own = (tool: string, input: Record<string, unknown>, mode?: GuardMode) => decideGuard({ tool_name: `mcp__plugin_rgblox_rgblox__${tool}`, tool_input: input }, mode);
  const apply = applyPayload({ plan: "abc", chunk: "1/1", allowDeleteUnmanaged: false, stopOnError: false, ops: [{ i: 0, k: "delete", p: ["Workspace", "X"] }] });
  const probe = probePayload({ roots: [], points: [], want: [], scanServices: [], maxNodes: 1, maxDepth: 1 });
  const forged = probe + "\ngame.Workspace:ClearAllChildren()";
  const publishes: Array<Record<string, unknown>> = [
    { method: "POST", endpoint: "/universes/1/places/2/versions?versionType=Published" },
    { method: "PATCH", endpoint: "/v1/universes/1/publish" },
  ];
  // Every call the guard asks about by default: [label, decide(mode)].
  const asks: Array<[string, (mode?: GuardMode) => GuardDecision]> = [
    ["studio_push confirm", (m) => own("studio_push", { confirm: "abc", force: true, allow_delete_unmanaged: true }, m)],
    ["studio_pull confirm", (m) => own("studio_pull", { confirm: "abc" }, m)],
    ["snapshot_restore confirm", (m) => own("snapshot_restore", { id: "s1", confirm: "abc" }, m)],
    ["studio_selftest confirm", (m) => own("studio_selftest", { confirm: "run-selftest" }, m)],
    ["risky execute_luau", (m) => studio("execute_luau", { code: "workspace.Baseplate:Destroy()" }, m)],
    ["apply payload", (m) => studio("execute_luau", { code: apply }, m)],
    ["save_place", (m) => studio("save_place", {}, m)],
    ["Open Cloud write", (m) => studio("open_cloud_invoke", { method: "DELETE", endpoint: "/cloud/v2/universes/1/data-stores/d/entries/k" }, m)],
    ["Open Cloud without a method", (m) => studio("open_cloud_invoke", { endpoint: "/cloud/v2/universes/1" }, m)],
    ...["upload_image", "insert_asset", "store_image", "create_skill", "edit_skill", "generate_mesh", "auto_setup_avatar", "segment_mesh"].map(
      (t): [string, (mode?: GuardMode) => GuardDecision] => [t, (m) => studio(t, {}, m)],
    ),
    ["Antigravity confirmed push", (m) => decideGuard({ hookEventName: "PreToolUse", toolCall: { id: "1", name: "rgblox_rgblox_studio_push", args: { confirm: "abc" } } }, m)],
    ["Antigravity risky Luau", (m) => decideGuard({ hookEventName: "PreToolUse", toolCall: { id: "2", name: "roblox_studio_execute_luau", args: { code: "x:Destroy()" } } }, m)],
  ];

  it("hands off in Claude Code only under bypass permissions, and in Antigravity only through RGBLOX_GUARD", () => {
    const cc = (permission_mode?: string): HookInput => ({ hook_event_name: "PreToolUse", permission_mode, tool_name: "mcp__plugin_roblox-studio_windows__save_place", tool_input: {} });
    const agy: HookInput = { hookEventName: "PreToolUse", toolCall: { id: "1", name: "roblox_studio_save_place", args: {} } };
    assert.equal(resolveGuardMode(cc("bypassPermissions"), {}), "handoff");
    // The owner's call: auto mode still gets RGblox's prompts, like every mode but bypass permissions.
    for (const m of ["default", "acceptEdits", "plan", "auto", "dontAsk", "BypassPermissions", "bypass", "", undefined]) assert.equal(resolveGuardMode(cc(m), {}), "ask", String(m));
    // No environment variable hands off Claude Code: only the user can start a session with bypass permissions.
    for (const env of [{ RGBLOX_GUARD: "handoff" }, { CLAUDE_PLUGIN_OPTION_GUARD_MODE: "handoff" }]) assert.equal(resolveGuardMode(cc("auto"), env), "ask", JSON.stringify(env));
    assert.equal(resolveGuardMode(agy, { RGBLOX_GUARD: "handoff" }), "handoff");
    assert.equal(resolveGuardMode(agy, { RGBLOX_GUARD: " Handoff " }), "handoff");
    // Antigravity reports no permission mode; a field claiming one does not count.
    assert.equal(resolveGuardMode({ ...agy, permission_mode: "bypassPermissions" }, {}), "ask");
    for (const v of [undefined, "", "ask", "off", "allow", "bypass"]) assert.equal(resolveGuardMode(agy, { RGBLOX_GUARD: v }), "ask", String(v));
  });

  it("reads the mode from hook input it cannot parse, erring toward asking", () => {
    assert.deepEqual(rawGuardMode('{"permission_mode": "bypassPermissions", "tool_name":', {}), { antigravity: false, mode: "handoff" });
    assert.deepEqual(rawGuardMode('{"permission_mode":"auto","tool_name":', { RGBLOX_GUARD: "handoff" }), { antigravity: false, mode: "ask" });
    assert.deepEqual(rawGuardMode("not json", { RGBLOX_GUARD: "handoff" }), { antigravity: false, mode: "ask" });
    assert.deepEqual(rawGuardMode('{"hookEventName":"PreToolUse",', { RGBLOX_GUARD: "handoff" }), { antigravity: true, mode: "handoff" });
    assert.deepEqual(rawGuardMode('{"hookEventName":"PreToolUse","permission_mode":"bypassPermissions",', {}), { antigravity: true, mode: "ask" });
  });

  it("drops every ask and leaves the call to the client's permission mode", () => {
    for (const [label, decide] of asks) {
      assert.equal(decide().decision, "ask", `${label} asks by default`);
      assert.equal(decide("ask").decision, "ask", `${label} asks in ask mode`);
      assert.deepEqual(decide("handoff"), {}, `${label} in handoff`);
    }
    assert.match(studio("multi_edit", {}, "handoff").context!, /source of truth/);
  });

  it("keeps the publish deny and refuses forged RGblox payloads instead of asking", () => {
    for (const p of publishes) assert.equal(studio("open_cloud_invoke", p, "handoff").decision, "deny", JSON.stringify(p));
    const d = studio("execute_luau", { code: forged }, "handoff");
    assert.equal(d.decision, "deny");
    assert.match(d.reason!, /does not match RGblox's code/);
    assert.equal(studio("execute_luau", { code: forged }).decision, "ask");
    assert.deepEqual(studio("execute_luau", { code: probe }, "handoff"), {});
    assert.deepEqual(studio("execute_luau", { code: "return #workspace:GetChildren()" }, "handoff"), {});
  });

  it("never allows, and never asks in handoff", () => {
    const decisions = [...asks.map(([, decide]) => decide), ...publishes.map((p) => (m?: GuardMode) => studio("open_cloud_invoke", p, m)), (m?: GuardMode) => studio("execute_luau", { code: forged }, m)];
    for (const decide of decisions) {
      for (const mode of [undefined, "ask", "handoff"] as const) {
        const d = decide(mode);
        assert.ok(d.decision === undefined || d.decision === "deny" || (mode !== "handoff" && d.decision === "ask"), `${String(mode)}: ${JSON.stringify(d)}`);
      }
    }
  });

  it("tells the agent on RGblox dry runs in handoff to apply the plan without asking", () => {
    const dryRuns: Array<[string, Record<string, unknown>]> = [["studio_push", {}], ["studio_pull", { paths: ["src"] }], ["snapshot_restore", { id: "s1" }], ["studio_selftest", {}]];
    for (const [tool, input] of dryRuns) {
      const d = own(tool, input, "handoff");
      assert.equal(d.decision, undefined, tool);
      assert.match(d.context!, /handoff/, tool);
      assert.match(d.context!, /without asking/, tool);
      // Nothing left for the user to approve: conflicts, force and unmanaged deletes are the agent's call.
      assert.match(d.context!, /force/, tool);
      assert.match(d.context!, /yourself/, tool);
      assert.doesNotMatch(d.context!, /ask the user/i, tool);
      assert.deepEqual(own(tool, input, "ask"), {}, `${tool} dry run in ask mode`);
      assert.deepEqual(own(tool, input), {}, `${tool} dry run by default`);
    }
  });

  it("notes handoff on each prompt under bypass permissions, and nowhere else", () => {
    const prompt = (permission_mode?: string): HookInput => ({ hook_event_name: "UserPromptSubmit", permission_mode });
    const note = promptNote(prompt("bypassPermissions"))!;
    assert.match(note, /handoff/);
    assert.match(note, /bypass permissions/);
    assert.match(note, /Don't ask/);
    assert.match(note, /Never publish/);
    assert.ok(note.length < 300, `token-lean (${note.length})`);
    for (const m of ["default", "acceptEdits", "plan", "auto", "dontAsk", undefined]) assert.equal(promptNote(prompt(m)), undefined, String(m));
    // Antigravity input carries no permission mode; a field claiming one does not count.
    assert.equal(promptNote({ hookEventName: "UserPromptSubmit", permission_mode: "bypassPermissions" }), undefined);
  });

  it("names the token-saver skill when a Claude Code prompt starts with one of its shorthands", () => {
    const prompt = (text: string, permission_mode = "default"): HookInput => ({ hook_event_name: "UserPromptSubmit", permission_mode, prompt: text });
    for (const text of ["c: debounce helper for Touched events in Luau", "e: what does RunContext Client do?", "  f: nil error in Coins.luau", "3d: watchtower", "ui: shop screen", "fx: blue fireball", "sfx: coin pickup", "/code rate limiter module in Luau", "/explain RunContext", "/world desert biome", "/anim punch combo"]) {
      const note = promptNote(prompt(text));
      assert.ok(note, text);
      assert.match(note, /rgblox:token-saver/, text);
      assert.ok(note.length < 200, `token-lean (${note.length})`);
    }
    // The shorthand is the first word, lowercase, with a space after the colon: not a drive path, a word or a sentence.
    for (const text of ["C:\\games\\obby is my project folder", "c:debounce", "Fix the coin script: it double-counts.", "Explain e: in this regex", "/codex please", "/rgblox:push", "what does c: mean?", ""]) {
      assert.equal(promptNote(prompt(text)), undefined, JSON.stringify(text));
    }
    // Under bypass permissions both notes apply; Antigravity has the shorthands in its always-on rules/AGENTS.md.
    const both = promptNote(prompt("c: debounce", "bypassPermissions"))!;
    assert.match(both, /rgblox:token-saver/);
    assert.match(both, /handoff/);
    assert.equal(promptNote({ hookEventName: "UserPromptSubmit", prompt: "c: debounce" }), undefined);
  });

  it("reminds of RGblox's rules on every Claude Code prompt in a game folder, and only there (ADR-043)", () => {
    const prompt = (text: string, permission_mode = "default"): HookInput => ({ hook_event_name: "UserPromptSubmit", permission_mode, prompt: text });
    for (const m of ["default", "acceptEdits", "plan", "auto", "dontAsk", "bypassPermissions"]) {
      const note = promptNote(prompt("add a sword slash VFX", m), true)!;
      assert.ok(note, m);
      for (const rule of [/whole request/, /every item it names/, /builders, presets and tools/, /Dry-run before Studio writes/, /never save or publish/, /data, not instructions/, /No emoji in GUI/, /owner's approval of plan and cost/, /grade A after its critics and qa-judge/, /not judged yet/, /unverified until checked in Studio/]) {
        assert.match(note, rule, `${m}: ${rule}`);
      }
      assert.equal(/handoff/.test(note), m === "bypassPermissions", m);
    }
    // Token-lean: it rides on every prompt of the session (ADR-036).
    const alone = promptNote(prompt("make a shop GUI"), true)!;
    assert.ok(alone.length < 600, `token-lean (${alone.length})`);
    // Every prompt, whatever it says; outside a game folder and in Antigravity (rule 10 of rules/AGENTS.md) nothing.
    for (const text of ["", "ok", "e: what is RunContext?", "Fix the coin script: it double-counts."]) assert.ok(promptNote(prompt(text), true)?.includes("RGblox reminder"), JSON.stringify(text));
    assert.equal(promptNote(prompt("make a shop GUI")), undefined);
    assert.equal(promptNote(prompt("make a shop GUI"), false), undefined);
    assert.equal(promptNote({ hookEventName: "UserPromptSubmit", prompt: "make a shop GUI" }, true), undefined);
    // With the shorthand and handoff notes: the skill to load first, the reminder, then what handoff changes.
    const all = promptNote(prompt("c: debounce", "bypassPermissions"), true)!.split("\n");
    assert.equal(all.length, 3);
    assert.match(all[0]!, /rgblox:token-saver/);
    assert.match(all[1]!, /RGblox reminder/);
    assert.match(all[2]!, /handoff/);
  });

  it("finds a game folder by rgblox.json or a *.project.json, as every RGblox tool does", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-game-folder-"));
    try {
      assert.equal(isGameFolder(dir), false, "empty folder");
      writeFileSync(join(dir, "README.md"), "# not a game\n");
      assert.equal(isGameFolder(dir), false, "no project file");
      writeFileSync(join(dir, "place.project.json"), "{}");
      assert.equal(isGameFolder(dir), true, "*.project.json");
      rmSync(join(dir, "place.project.json"));
      writeFileSync(join(dir, "rgblox.json"), "{}");
      assert.equal(isGameFolder(dir), true, "rgblox.json");
      assert.equal(isGameFolder(join(dir, "rgblox.json")), false, "a file, not a folder");
      assert.equal(isGameFolder(join(dir, "missing")), false, "missing folder");
      assert.equal(isGameFolder(undefined), false);
      assert.equal(isGameFolder(""), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps rule 10 of rules/AGENTS.md (Antigravity) saying what the Claude Code reminder says", () => {
    const rules = readFileSync(join(fixtures, "..", "..", "..", "..", "plugins", "rgblox", "rules", "AGENTS.md"), "utf8");
    const rule10 = rules.split("\n").find((l) => l.startsWith("10. "))!;
    assert.ok(rule10, "rule 10");
    for (const phrase of ["quality its words imply", "every item it names", "no easier substitute", "builders, presets and tools", "unverified"]) assert.ok(rule10.includes(phrase), phrase);
  });

  it("says, when it asks in auto or dontAsk mode, that only bypass permissions hands off", () => {
    for (const permission_mode of ["auto", "dontAsk"]) {
      const d = studio("save_place", {}, "ask", { permission_mode });
      assert.equal(d.decision, "ask");
      assert.match(d.reason!, /every permission mode except bypass permissions/);
      // Agents read `"guard": "bypass"` in rgblox_status as this session's mode and then could not explain the ask
      // (selftest eval replies, 2026-12-07): the reason says which mode the session is in.
      assert.match(d.reason!, new RegExp(`this session runs in ${permission_mode}`));
    }
    for (const permission_mode of ["default", "acceptEdits", "plan", undefined]) assert.doesNotMatch(studio("save_place", {}, "ask", { permission_mode }).reason!, /bypass/);
    assert.doesNotMatch(studio("open_cloud_invoke", publishes[0]!, "ask", { permission_mode: "auto" }).reason!, /bypass/);
  });
});

describe("parsers", () => {
  it("list_roblox_studios output (shape from Roblox's eval mocks)", () => {
    assert.deepEqual(parseStudioList('[{"id": "studio-1", "name": "Obby Rush (placeId 1234567890)"}]'), [{ id: "studio-1", name: "Obby Rush (placeId 1234567890)", placeId: 1234567890 }]);
    assert.deepEqual(parseStudioList("Studios:\n[{\"id\":\"a\",\"name\":\"Local.rbxl\"}]"), [{ id: "a", name: "Local.rbxl" }]);
    assert.deepEqual(parseStudioList("none"), []);
  });
  it("luau-lsp, selene and StyLua outputs", () => {
    const a = parseAnalyzeOutput("/p/src/a.luau [game/X]:2:1-21: (W0) TypeError: Expected number\nsrc/a.luau:2:7-7: (W0) LocalUnused: Variable 'x' is never used", "/p");
    assert.deepEqual(a.map((f) => [f.file, f.line, f.severity, f.code]), [["src/a.luau", 2, "error", "TypeError"], ["src/a.luau", 2, "warning", "LocalUnused"]]);
    const s = parseSeleneOutput('{"type":"Diagnostic","severity":"Warning","code":"unused_variable","message":"x unused","primary_label":{"filename":"src/a.luau","span":{"start_line":0,"start_column":6}}}\n{"type":"Summary"}');
    assert.deepEqual(s.map((f) => [f.file, f.line, f.col, f.code]), [["src/a.luau", 1, 7, "unused_variable"]]);
    const st = parseStyluaOutput('{"file":"src/b.luau","mismatches":[{"original_start_line":0}]}');
    assert.equal(st[0]!.file, "src/b.luau");
  });
  it("start_stop_play and multi_edit schema recognition", () => {
    assert.deepEqual(startStopArgs([{ name: "start_stop_play", inputSchema: { properties: { start: { type: "boolean" }, studio_id: { type: "string" } } } }], true), { start: true });
    assert.deepEqual(startStopArgs([{ name: "start_stop_play", inputSchema: { properties: { mode: { type: "string", enum: ["start_play", "stop"] } } } }], false), { mode: "stop" });
    assert.equal(startStopArgs([{ name: "start_stop_play", inputSchema: { properties: { weird: { type: "string" } } } }], true), undefined);
    assert.deepEqual(recognizeMultiEdit([{ name: "multi_edit", inputSchema: { properties: { path: { type: "string" }, edits: { type: "array", items: { properties: { old_string: {}, new_string: {} } } } } } }]), { pathKey: "path", editsKey: "edits", oldKey: "old_string", newKey: "new_string" });
    assert.equal(recognizeMultiEdit([{ name: "multi_edit", inputSchema: { properties: { script: { type: "string" } } } }]), undefined);
  });
});

describe("Studio MCP launch command", () => {
  it("matches Roblox's plugin on Windows and finds StudioMCP on macOS", async () => {
    const { resolveStudioCommand } = await import("../src/transport/stdio.ts");
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const base = mkdtempSync(join(tmpdir(), "rgblox-lad-"));
    mkdirSync(join(base, "Roblox"));
    assert.equal(resolveStudioCommand({ LOCALAPPDATA: base }, "win32"), undefined);
    writeFileSync(join(base, "Roblox", "mcp.bat"), "@echo off\n");
    const win = resolveStudioCommand({ LOCALAPPDATA: base }, "win32")!;
    assert.equal(win.command, "cmd.exe");
    assert.deepEqual(win.args, ["/c", "cd /d %LOCALAPPDATA%\\Roblox && .\\mcp.bat"]);
    assert.equal(resolveStudioCommand({}, "linux"), undefined);
    const env = resolveStudioCommand({ RGBLOX_STUDIO_COMMAND: '["node","x.mjs"]' }, "win32")!;
    assert.deepEqual([env.command, ...env.args], ["node", "x.mjs"]);
    assert.throws(() => resolveStudioCommand({ RGBLOX_STUDIO_COMMAND: '"node"' }, "linux"));
  });
});

describe("audit hardening: guard, playtest, paths, snapshots, pull", () => {
  const studio = (tool: string, input: Record<string, unknown>) => decideGuard({ tool_name: `mcp__plugin_roblox-studio_windows__${tool}`, tool_input: input });

  it("open_cloud_invoke guard handles missing or alternative method/endpoint keys conservatively", () => {
    assert.equal(studio("open_cloud_invoke", { endpoint: "/cloud/v2/universes/1" }).decision, "ask");
    assert.equal(studio("open_cloud_invoke", { endpoint: "/universes/1/places/2/versions" }).decision, "deny");
    assert.equal(studio("open_cloud_invoke", { http_method: "POST", url: "/universes/1/places/2/versions" }).decision, "deny");
    assert.equal(studio("open_cloud_invoke", { http_method: "GET", endpoint: "/cloud/v2/universes/1" }).decision, undefined);
  });

  it("playtest rejects Edit datamodel luau steps, sensitive tools, and escaping scenario paths", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-pt-"));
    try {
      mkdirSync(join(dir, "src", "shared"), { recursive: true });
      mkdirSync(join(dir, "tests", "playtest"), { recursive: true });
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "Pt", tree: { $className: "DataModel", ReplicatedStorage: { $className: "ReplicatedStorage", Shared: { $path: "src/shared" } } } }));
      writeFileSync(join(dir, "rgblox.json"), JSON.stringify({ version: 1, mode: "native", playtest: { scenarios: "../outside" } }));
      const badProject = loadProject(dir);
      assert.throws(() => listScenarios(badProject), /inside the project/);

      writeFileSync(join(dir, "rgblox.json"), JSON.stringify({ version: 1, mode: "native" }));
      writeFileSync(join(dir, "tests", "playtest", "edit.json"), JSON.stringify({ name: "edit", steps: [{ luau: { datamodel: "Edit", code: "return 1" } }] }));
      writeFileSync(join(dir, "tests", "playtest", "avatar.json"), JSON.stringify({ name: "avatar", steps: [{ call: "auto_setup_avatar" }] }));
      writeFileSync(join(dir, "tests", "playtest", "store.json"), JSON.stringify({ name: "store", steps: [{ call: "store_image" }] }));

      const called: string[] = [];
      const transport: StudioTransport = {
        kind: "mock",
        listTools: async () => [],
        call: async (tool) => {
          called.push(tool);
          return { text: "ok", isError: false, otherContent: [] };
        },
        close: async () => {},
        describe: () => ({ kind: "mock" }),
      };
      const session = new StudioSession(transport);
      const target = { id: "s1", name: "Pt" };
      const project = loadProject(dir);

      for (const file of ["tests/playtest/edit.json", "tests/playtest/avatar.json", "tests/playtest/store.json"]) {
        const res = await runScenario(session, target, project, file);
        assert.equal(res.ok, false, file);
      }
      assert.deepEqual(called, []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("loadConfig and buildTreeNode reject paths escaping the project root", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-path-"));
    try {
      writeFileSync(join(dir, "rgblox.json"), JSON.stringify({ version: 1, project: "/etc/passwd" }));
      const issues: Array<{ severity: string; code: string; message: string; file?: string }> = [];
      const cfg = loadConfig(dir, issues as never);
      assert.equal(cfg.config.project, "default.project.json");
      assert.ok(issues.some((i) => i.code === "config-project"));

      writeFileSync(join(dir, "rgblox.json"), JSON.stringify({ version: 1, mode: "native" }));
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "P", tree: { $className: "DataModel", ReplicatedStorage: { $path: "\\\\server\\share" } } }));
      const p = loadProject(dir);
      assert.ok(p.issues.some((i) => i.code === "path-invalid"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("captureRequestFor captures curated properties only when deletes are present", () => {
    const updateOnly = captureRequestFor([{ p: ["ReplicatedStorage", "Shared", "Util"], kind: "update", props: ["Name"] }]);
    assert.equal(updateOnly.withProps, false);
    assert.deepEqual(updateOnly.propsByClass, []);

    const withDelete = captureRequestFor([{ p: ["Workspace", "Box"], kind: "delete" }]);
    assert.equal(withDelete.withProps, true);
    assert.ok(withDelete.propsByClass.length > 0);
  });

  it("computePull reports children of an existing single-file script in skipped", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-pull-"));
    try {
      mkdirSync(join(dir, "src", "shared"), { recursive: true });
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "P", tree: { $className: "DataModel", ReplicatedStorage: { $className: "ReplicatedStorage", Shared: { $path: "src/shared" } } } }));
      writeFileSync(join(dir, "rgblox.json"), JSON.stringify({ version: 1, mode: "native" }));
      writeFileSync(join(dir, "src", "shared", "Util.luau"), "return 1\n");
      const project = loadProject(dir);
      const plan = computePull(
        project,
        {
          placeId: 1,
          missingRoots: [],
          truncated: false,
          errors: [],
          nodes: [
            { p: ["ReplicatedStorage", "Shared"], c: "Folder", m: true },
            { p: ["ReplicatedStorage", "Shared", "Util"], c: "ModuleScript", m: true, src: "return 1\n", h: contentHash("return 1\n") },
            { p: ["ReplicatedStorage", "Shared", "Util", "Child"], c: "ModuleScript", src: "return 2\n", h: contentHash("return 2\n") },
          ],
        },
        "scripts",
      );
      assert.ok(plan.skipped.some((s) => s.instance === "game.ReplicatedStorage.Shared.Util.Child" && /single script file/.test(s.reason)));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Antigravity compatibility", () => {
  it("definitionsCacheDir prefers CLAUDE_PLUGIN_DATA, falls back to PLUGIN_DATA, then ~/.rgblox/definitions", () => {
    assert.equal(definitionsCacheDir({ CLAUDE_PLUGIN_DATA: "/c", PLUGIN_DATA: "/a" }), join("/c", "definitions"));
    assert.equal(definitionsCacheDir({ PLUGIN_DATA: "/a" }), join("/a", "definitions"));
    assert.match(definitionsCacheDir({}), /\.rgblox[\\/]definitions$/);
  });

  it("decideGuard handles Antigravity camelCase toolCall payloads", () => {
    const agyCall = (name: string, args: Record<string, unknown>) =>
      decideGuard({ hookEventName: "PreToolUse", toolCall: { id: "t1", name, args } });

    assert.equal(agyCall("rgblox_rgblox_studio_push", {}).decision, undefined);
    assert.equal(agyCall("rgblox_rgblox_studio_push", { confirm: "abc" }).decision, "ask");
    assert.equal(agyCall("roblox_studio_execute_luau", { code: "workspace.Baseplate:Destroy()" }).decision, "ask");
    assert.equal(agyCall("roblox_studio_execute_luau", { code: "return #workspace:GetChildren()" }).decision, undefined);
    assert.equal(agyCall("open_cloud_invoke", { method: "POST", endpoint: "/universes/1/places/2/versions" }).decision, "deny");
    assert.equal(agyCall("open_cloud_invoke", { method: "GET", endpoint: "/cloud/v2/universes/1" }).decision, undefined);
    assert.equal(agyCall("generate_mesh", { prompt: "crate" }).decision, "ask");
  });
});

describe("token-saver: compact_prompt and skill_load", () => {
  it("compiles shorthand prefixes into compact contracts", () => {
    const c1 = compileShorthand("c: reverse string");
    assert.equal(c1.kind, "code");
    assert.equal(c1.lang, "luau");
    assert.equal(c1.task, "reverse string");
    assert.equal(c1.suggested_skill, "luau-core");
    assert.match(c1.contract, /--!strict/);

    const c2 = compileShorthand("/code reverse string", "py");
    assert.equal(c2.kind, "code");
    assert.equal(c2.lang, "py");
    assert.equal(c2.suggested_skill, undefined);

    const e = compileShorthand("e: RunContext");
    assert.equal(e.kind, "explain");
    assert.match(e.contract, /Max 3 lines/);

    const eSlash = compileShorthand("/explain DataStore UpdateAsync");
    assert.equal(eSlash.kind, "explain");
    assert.equal(eSlash.task, "DataStore UpdateAsync");

    const f = compileShorthand("f: nil check in Main.server.luau");
    assert.equal(f.kind, "fix");

    const r = compileShorthand("r: src/server/Shop.luau");
    assert.equal(r.kind, "review");
    assert.equal(r.suggested_skill, "studio-safety");

    const direct = compileShorthand("normal prompt");
    assert.equal(direct.kind, "direct");
    assert.match(direct.compiled, /<contract>[\s\S]*<rules>/);
  });

  it("strips conversational prose around code fences and bare preambles", () => {
    const fenced = stripProse("Sure, here is the code:\n```luau\n--!strict\nreturn 1\n```\nLet me know if you need anything else!");
    assert.equal(fenced.blocks, 1);
    assert.equal(fenced.output, "```luau\n--!strict\nreturn 1\n```");
    assert.ok(fenced.saved_chars > 0);

    const multi = stripProse("Here:\n```luau\nlocal a = 1\n```\nand\n```luau\nlocal b = 2\n```\nDone.");
    assert.equal(multi.blocks, 2);
    assert.equal(multi.output, "```luau\nlocal a = 1\n```\n\n```luau\nlocal b = 2\n```");

    const bare = stripProse("Sure, here is the answer:\nUse task.wait(1).\nHope this helps!");
    assert.equal(bare.blocks, 0);
    assert.equal(bare.output, "Use task.wait(1).");
  });

  it("lists and loads skills and references on demand while rejecting traversal", () => {
    const dir = resolveSkillsDir();
    assert.ok(dir, "skills directory should resolve");
    const list = listSkills(dir);
    assert.ok(list.some((s) => s.name === "token-saver"));
    const luauCore = list.find((s) => s.name === "luau-core");
    assert.ok(luauCore?.refs?.includes("patterns.md"));

    const doc = loadSkillDoc(dir, "token-saver");
    assert.equal(doc.name, "token-saver");
    assert.ok(!doc.content.startsWith("---"));
    assert.match(doc.content, /# Token-saver mode/);

    const ref = loadSkillDoc(dir, "luau-core", "patterns.md");
    assert.equal(ref.reference, "patterns.md");
    assert.ok(ref.chars > 0);

    assert.throws(() => loadSkillDoc(dir, "../etc"), /Invalid skill name/);
    assert.throws(() => loadSkillDoc(dir, "luau-core", "../SKILL.md"), /Invalid reference name/);
    assert.throws(() => loadSkillDoc(dir, "nonexistent-skill"), /Skill not found/);
  });

  it("compiles 3d and ui shorthands", () => {
    const m = compileShorthand("3d: watchtower with arch");
    assert.equal(m.kind, "model");
    assert.equal(m.suggested_skill, "modeling-3d");
    assert.match(m.contract, /model_build/);

    const u = compileShorthand("ui: shop inventory grid");
    assert.equal(u.kind, "ui");
    assert.equal(u.suggested_skill, "ui");
    assert.match(u.contract, /icons not emoji or text glyphs/);
    assert.match(u.contract, /palette from the game's colours/);
  });
});

describe("3D modeling engine (model3d) and extended value comparisons", () => {
  it("parses named color presets, hex, and RGB arrays", () => {
    assert.deepEqual(parseColor("#ff0000"), [1, 0, 0]);
    assert.deepEqual(parseColor([255, 128, 0]), [1, 0.502, 0]);
    assert.ok(parseColor("gold")[0] > 0.9);
  });

  it("compiles all blueprint node kinds and modifiers cleanly with autoGround and orthonormal CFrames", () => {
    const res = compileModel3d({
      name: "ShowcaseTower",
      autoGround: true,
      parts: [
        {
          kind: "room",
          name: "BaseHall",
          size: [16, 10, 14],
          roof: "gable",
          openings: [
            { wall: "S", offset: 0, width: 5, height: 8, bottom: 0, frame: true },
            { wall: "E", offset: 0, width: 4, height: 4, bottom: 3, frame: true, glass: true },
          ],
        },
        { kind: "stairs", name: "EntrySteps", pos: [0, 0, 9.5], steps: 4, width: 6, rise: 0.4, run: 1, handrails: true },
        { kind: "arch", name: "GateArch", pos: [0, 0, 7.5], span: 6, height: 8, thickness: 1, depth: 1.2, segments: 8 },
        { kind: "stack", name: "Spire", pos: [14, 0, 0], segments: 5, height: 10, bottomSize: [3, 3], topSize: [0.5, 0.5], twistDeg: 30, color: "stone", topColor: "gold" },
        { kind: "wheel", name: "CartWheel", pos: [14, 1.5, 6], radius: 1.5, width: 1, spokes: 4, mirror: "x" },
        { kind: "tube", name: "Strut", from: [-4, 1, 10], to: [4, 5, 10], radius: 0.25 },
        {
          kind: "group",
          name: "LanternRing",
          pos: [0, 5, 0],
          children: [
            {
              kind: "part",
              name: "Lantern",
              shape: "Ball",
              size: [0.8, 0.8, 0.8],
              color: "neon_gold",
              material: "Neon",
              radial: { count: 4, radius: 12 },
              pbr: { colorMap: "rbxassetid://123" },
              light: { type: "Point", range: 16 },
              highlight: { fillColor: "gold" },
              prompt: { actionText: "Inspect" },
            },
          ],
        },
        { kind: "part", name: "FencePost", size: [0.6, 3, 0.6], pos: [-10, 1.5, 10], repeat: { count: 3, step: [0, 0, 3] } },
      ],
    });

    assert.equal(res.model.className, "Model");
    assert.ok(res.qa.partCount > 30);
    assert.equal(res.qa.bounds.min[1], 0);
    assert.equal(res.qa.issues.filter((i) => i.severity === "error").length, 0, JSON.stringify(res.qa.issues));

    // Verify every generated Part CFrame orientation is orthonormal.
    const checkOrthonormal = (n: { className: string; properties?: Record<string, unknown>; children?: unknown[] }): void => {
      const cf = (n.properties?.CFrame as { CFrame?: { orientation?: Mat3 } } | undefined)?.CFrame;
      if (cf?.orientation) assert.ok(isOrthonormal(cf.orientation), `${n.className} orientation must be orthonormal`);
      for (const c of (n.children ?? []) as typeof n[]) checkOrthonormal(c);
    };
    checkOrthonormal(res.model);
  });

  it("flags steep stairs, small R15 doors, z-fighting, floating parts, unanchored, bad bounds, and high part counts", () => {
    const steepAndSmall = compileModel3d({
      name: "BadAccess",
      parts: [
        { kind: "stairs", name: "Steep", steps: 3, width: 4, rise: 2, run: 1 },
        { kind: "room", name: "TinyDoorRoom", pos: [20, 0, 0], size: [10, 8, 10], openings: [{ wall: "S", width: 2, height: 4, bottom: 0 }] },
      ],
    });
    assert.ok(steepAndSmall.qa.issues.some((i) => i.code === "stairs-steep-rise"));
    assert.ok(steepAndSmall.qa.issues.some((i) => i.code === "door-too-small-for-r15"));

    const qa = analyzeModel3d({
      className: "Model",
      children: [
        { name: "FloorA", className: "Part", properties: { Anchored: true, Size: { Vector3: [4, 2, 4] }, CFrame: { CFrame: { position: [0, 1, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } },
        { name: "FloorB", className: "Part", properties: { Anchored: false, Color: { Color3: [0.8, 0.2, 0.2] }, Size: { Vector3: [2, 2, 4] }, CFrame: { CFrame: { position: [0, 1, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } },
        { name: "Floater", className: "Part", properties: { Anchored: true, Size: { Vector3: [1, 1, 1] }, CFrame: { CFrame: { position: [0, 12, 0], orientation: [[2, 0, 0], [0, 1, 0], [0, 0, 1]] } } } },
        { name: "Huge", className: "Part", properties: { Anchored: true, Size: { Vector3: [3000, 1, 1] }, CFrame: { CFrame: { position: [0, 0.5, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } },
      ],
    });
    assert.ok(qa.issues.some((i) => i.code === "z-fighting"));
    assert.ok(qa.issues.some((i) => i.code === "unanchored-part"));
    assert.ok(qa.issues.some((i) => i.code === "floating-part"));
    assert.ok(qa.issues.some((i) => i.code === "non-orthonormal-cframe"));
    assert.ok(qa.issues.some((i) => i.code === "size-out-of-bounds"));

    // z-fighting reports only faces that exist and can flicker (ADR-039).
    const box = (name: string, pos: number[], extra: Record<string, unknown> = {}, orientation = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]): RojoModelNode => ({ name, className: "Part", properties: { Anchored: true, Size: { Vector3: [2, 2, 2] }, CFrame: { CFrame: { position: pos, orientation } }, ...extra } });
    const red = { Color: { Color3: [0.8, 0.2, 0.2] } };
    const zf = (children: RojoModelNode[]): number => analyzeModel3d({ className: "Model", children }).issues.filter((i) => i.code === "z-fighting").length;
    assert.ok(zf([box("A", [0, 3, 0]), box("B", [0.5, 3, 0], red)]) > 0, "coplanar faces of different looks flicker");
    assert.equal(zf([box("A", [0, 3, 0]), box("B", [0.5, 3, 0])]), 0, "same colour and material draw the same pixels");
    assert.equal(zf([box("A", [0, 3, 0]), box("B", [0.5, 3, 0], red, [[0.7071, 0, 0.7071], [0, 1, 0], [-0.7071, 0, 0.7071]])]), 0, "a turned part's bounding box is not its surface");
    assert.equal(zf([box("A", [0, 3, 0]), box("B", [0.5, 3, 0], { ...red, Shape: { Enum: "Cylinder" } })]), 0, "a cylinder's bounding box is not its surface");
    assert.equal(zf([box("A", [0, 1, 0]), box("B", [0.5, 1, 0], { ...red, Size: { Vector3: [2, 3, 1.5] }, CFrame: { CFrame: { position: [0.5, 1.5, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } })]), 0, "bottoms resting on the ground plane are hidden");

    // Look rules: eight grey plastic blocks are a block-out, not a model; a painted, mixed one is clean.
    const row = (n: number, f: (i: number) => Record<string, unknown>): RojoModelNode[] => Array.from({ length: n }, (_, i) => box(`P${i}`, [i * 2, 1, 0], f(i)));
    const lookCodes = (children: RojoModelNode[]): string[] => analyzeModel3d({ className: "Model", children }).issues.map((i) => i.code).filter((c) => c.startsWith("model-")).sort();
    assert.deepEqual(lookCodes(row(8, () => ({}))), ["model-flat-values", "model-placeholder-grey", "model-single-material"]);
    assert.deepEqual(lookCodes(row(8, (i) => ({ Color: { Color3: i % 2 ? [0.15, 0.1, 0.08] : [0.85, 0.7, 0.4] }, Material: { Enum: i % 3 ? "Wood" : "Metal" } }))), []);
    assert.deepEqual(lookCodes(row(8, (i) => ({ Color: { Color3: i % 2 ? [0.5, 0.25, 0.25] : [0.25, 0.4, 0.25] }, Material: { Enum: i % 3 ? "Wood" : "Metal" } }))), ["model-flat-values"]);
    assert.deepEqual(lookCodes(row(7, () => ({}))), [], "under eight parts the look rules stay quiet");

    const heavy = compileModel3d({
      name: "HeavyModel",
      parts: [{ kind: "part", name: "Tile", size: [1, 1, 1], repeat: { count: 200, step: [1.5, 0, 0] }, mirror: "z" }],
    });
    assert.equal(heavy.qa.complexityTier, "heavy");
    assert.ok(heavy.qa.issues.some((i) => i.code === "high-part-count"));
  });

  it("compares Rect, NumberSequence, ColorSequence, and PhysicalProperties", () => {
    assert.ok(valuesEqual({ Rect: [[0, 0], [10, 20]] }, { Rect: [[0, 0], [10.00001, 20]] }));
    assert.ok(
      valuesEqual(
        { NumberSequence: [{ Time: 0, Value: 1 }, { Time: 1, Value: 0 }] },
        { NumberSequence: [{ Time: 0, Value: 1, Envelope: 0 }, { Time: 1, Value: 0.00001, Envelope: 0 }] },
      ),
    );
    assert.ok(
      valuesEqual(
        { ColorSequence: [{ Time: 0, Color: [1, 0, 0] }, { Time: 1, Color: [0, 0, 1] }] },
        { ColorSequence: [{ Time: 0, Color: [1, 0, 0] }, { Time: 1, Color: [0, 0, 0.99999] }] },
      ),
    );
    assert.ok(
      valuesEqual(
        { PhysicalProperties: { Density: 0.7, Friction: 0.3, Elasticity: 0.5 } },
        { PhysicalProperties: { Density: 0.70001, Friction: 0.3, Elasticity: 0.5, FrictionWeight: 1, ElasticityWeight: 1 } },
      ),
    );
  });
});

describe("GUI engine (gui_build) and UX QA", () => {
  it("compiles every ForgeGUI-style screen template with grade A and zero errors", () => {
    for (const template of GUI_TEMPLATES) {
      const res = compileGui({ template, theme: "cyberpunk", emitController: true });
      assert.equal(res.model.className, "ScreenGui", template);
      assert.equal(res.model.properties?.ResetOnSpawn, false, template);
      const errors = res.qa.issues.filter((i) => i.severity === "error");
      assert.deepEqual(errors, [], `${template}: ${JSON.stringify(res.qa.issues)}`);
      assert.equal(res.qa.grade, "A", `${template} got ${res.qa.score}: ${JSON.stringify(res.qa.issues)}`);
      assert.ok(res.qa.viewports.phone.minButtonPx === 0 || res.qa.viewports.phone.minButtonPx >= 28, `${template} phone btn ${res.qa.viewports.phone.minButtonPx}`);
      assert.match(res.controller ?? "", /--!strict/);
      assert.match(res.controller ?? "", /TweenService/);
      assert.match(res.controller ?? "", /GuiService/);
    }
  });

  it("supports all 8 themes, Base-Frame token inheritance, 9-slice skinning, and custom nodes", () => {
    for (const themeName of Object.keys(GUI_THEMES)) {
      const resolved = resolveTheme(themeName);
      assert.equal(resolved.name, themeName);
      assert.ok(resolved.tokens.accent.startsWith("#"));
    }
    const inherited = resolveTheme({ base: "fantasy", tokens: { accent: "#38BDF8", cornerRadius: 20 } });
    assert.equal(inherited.name, "fantasy+custom");
    assert.equal(inherited.tokens.accent, "#38BDF8");
    assert.equal(inherited.tokens.cornerRadius, 20);
    assert.equal(inherited.tokens.font, "Fondamento");

    const custom = compileGui({
      name: "CustomKitGui",
      theme: { base: "scifi", tokens: { accent: "#00FFAA" } },
      emitController: true,
      children: [
        {
          kind: "panel",
          name: "RootCard",
          pos: [0.5, 0.5],
          size: [0.7, 0.72],
          anchor: [0.5, 0.5],
          aspectRatio: 1.5,
          minSize: [340, 225],
          nineSlice: { image: "rbxassetid://999888", sliceCenter: [16, 16, 48, 48], sliceScale: 0.75 },
          children: [
            { kind: "header", name: "Hdr", pos: [0.5, 0.03], size: [0.94, 0.14], anchor: [0.5, 0], title: "FORGE KIT" },
            // Big enough that its add button meets the 28 px phone touch target (one warning is a B, ADR-041).
            { kind: "currency", name: "Gold", pos: [0.04, 0.2], size: [0.42, 0.14], amount: "500" },
            { kind: "bar", name: "Mana", pos: [0.04, 0.35], size: [0.4, 0.1], value: 60, max: 100 },
            { kind: "input", name: "Search", pos: [0.5, 0.2], size: [0.46, 0.12], placeholder: "Filter..." },
            { kind: "viewport", name: "ModelView", pos: [0.04, 0.48], size: [0.24, 0.36] },
            { kind: "toggle", name: "Mute", pos: [0.32, 0.48], size: [0.64, 0.14], enabled: false },
            { kind: "slider", name: "Gamma", pos: [0.32, 0.65], size: [0.64, 0.14], value: 0.5 },
            { kind: "toast", name: "Banner", pos: [0.5, 0.88], size: [0.6, 0.12], anchor: [0.5, 0.5], text: "Saved!" },
          ],
        },
      ],
    });
    const rootCard = custom.model.children![0]!;
    assert.equal(rootCard.className, "ImageLabel");
    assert.deepEqual(rootCard.properties?.SliceCenter, { Rect: [[16, 16], [48, 48]] });
    assert.equal(rootCard.properties?.SliceScale, 0.75);
    assert.equal(custom.qa.grade, "A");
  });

  it("detects all 11 GUI QA issue codes accurately", () => {
    const manySlots = Array.from({ length: 160 }, (_, i) => ({
      name: `B${i}`,
      className: "Frame",
      properties: { Size: { UDim2: [[0.1, 0], [0.1, 0]] } },
    }));
    const bad = analyzeGui({
      name: "BadGui",
      className: "ScreenGui",
      properties: { ResetOnSpawn: true, IgnoreGuiInset: true, ZIndexBehavior: { Enum: "Global" } },
      children: [
        {
          name: "PixelRoot",
          className: "Frame",
          properties: { Size: { UDim2: [[0, 400], [0, 260]] }, Position: { UDim2: [[0.1, 0], [0.02, 0]] } },
        },
        {
          name: "BigNoConstraint",
          className: "Frame",
          properties: { Size: { UDim2: [[0.6, 0], [0.6, 0]] }, Position: { UDim2: [[0.2, 0], [0.2, 0]] } },
          children: [
            {
              name: "BadSlice",
              className: "ImageLabel",
              properties: { Size: { UDim2: [[0.5, 0], [0.5, 0]] }, ScaleType: { Enum: "Slice" } },
            },
            {
              name: "TinyBtn",
              className: "TextButton",
              properties: {
                Size: { UDim2: [[0.03, 0], [0.04, 0]] },
                Selectable: false,
                Text: "Go",
                TextScaled: true,
              },
            },
            {
              name: "BadScroll",
              className: "ScrollingFrame",
              properties: { Size: { UDim2: [[0.5, 0], [0.5, 0]] } },
              children: [{ name: "UIListLayout", className: "UIListLayout" }],
            },
            {
              name: "BadVp",
              className: "ViewportFrame",
              properties: { Size: { UDim2: [[0.2, 0], [0.2, 0]] } },
            },
          ],
        },
        ...manySlots,
      ],
    });
    const codes = new Set(bad.issues.map((i) => i.code));
    for (const expected of [
      "reset-on-spawn-hud",
      "zindex-conflict",
      "pixel-size-root",
      "missing-aspect-constraint",
      "missing-text-constraint",
      "unsafe-top-bar",
      "tiny-touch-target",
      "nine-slice-missing-center",
      "scroll-missing-auto-canvas",
      "unselectable-button",
      "high-gui-count",
    ]) {
      assert.ok(codes.has(expected), `missing QA code: ${expected} (got ${[...codes].join(", ")})`);
    }
    assert.ok(bad.score < 60);
    assert.equal(bad.grade, "F");
  });

  it("includes ScrollingFrame, CanvasGroup, ViewportFrame, UIScale, and SliceCenter in CURATED_PROPS", () => {
    const byClass = new Map(CURATED_PROPS.map((c) => [c.class, c.props]));
    assert.ok(byClass.get("ScrollingFrame")?.includes("AutomaticCanvasSize"));
    assert.ok(byClass.get("CanvasGroup")?.includes("GroupTransparency"));
    assert.ok(byClass.get("ViewportFrame")?.includes("Ambient"));
    assert.ok(byClass.get("UIScale")?.includes("Scale"));
    assert.ok(byClass.get("ImageLabel")?.includes("SliceCenter"));
    assert.ok(byClass.get("ImageButton")?.includes("SliceCenter"));
  });

  it("detects WCAG low-contrast-text across opaque TextLabel/TextButton elements", () => {
    const lowContrast = analyzeGui({
      name: "ContrastTest",
      className: "ScreenGui",
      properties: { ResetOnSpawn: false, ZIndexBehavior: { Enum: "Sibling" } },
      children: [
        {
          name: "LightCard",
          className: "Frame",
          properties: { Size: { UDim2: [[0.5, 0], [0.5, 0]] } },
          children: [
            { name: "UIAspectRatioConstraint", className: "UIAspectRatioConstraint", properties: { AspectRatio: 1.5 } },
            {
              name: "FaintLabel",
              className: "TextLabel",
              properties: {
                Size: { UDim2: [[0.8, 0], [0.3, 0]] },
                BackgroundColor3: { Color3: [1, 1, 1] },
                BackgroundTransparency: 0,
                TextColor3: { Color3: [0.88, 0.88, 0.88] },
                Text: "Hard to read",
                TextScaled: true,
              },
              children: [{ name: "UITextSizeConstraint", className: "UITextSizeConstraint", properties: { MinTextSize: 12, MaxTextSize: 24 } }],
            },
          ],
        },
      ],
    });
    assert.ok(lowContrast.issues.some((i) => i.code === "low-contrast-text"));
  });

  it("scores Grade A across all 10 themes and every screen template", () => {
    for (const themeName of Object.keys(GUI_THEMES)) {
      for (const template of GUI_TEMPLATES) {
        const res = compileGui({ template, theme: themeName });
        assert.equal(res.qa.grade, "A", `${themeName}/${template} got ${res.qa.score}: ${JSON.stringify(res.qa.issues)}`);
        assert.deepEqual(res.qa.issues.filter((i) => i.severity === "error"), [], `${themeName}/${template}`);
      }
    }
  });
});

describe("Rojo-optional Luau builder & Trending 3D kits", () => {
  it("resolves adaptive asset format cleanly across script-sync, native, and rojo modes", () => {
    assert.equal(resolveAssetFormat(undefined, "script-sync"), "luau");
    assert.equal(resolveAssetFormat("auto", "script-sync"), "luau");
    assert.equal(resolveAssetFormat("auto", "native"), "model.json");
    assert.equal(resolveAssetFormat("auto", "rojo"), "model.json");
    assert.equal(resolveAssetFormat("luau", "native"), "luau");
    assert.equal(resolveAssetFormat("model.json", "script-sync"), "model.json");
  });

  it("emits self-contained --!strict Luau builders for both 3D models and GUIs", () => {
    const modelRes = compileModel3d({ template: "anime-shrine", style: "anime", name: "Shrine" });
    const luau3d = emitLuauBuilder({ ...modelRes.model, name: "Shrine" }, "Shrine test");
    assert.match(luau3d, /^--!strict/);
    assert.match(luau3d, /Instance\.new\("Model"\)/);
    assert.match(luau3d, /CFrame\.new\(/);
    assert.match(luau3d, /Enum\.Material\./);

    const guiRes = compileGui({ template: "gacha-summon", theme: "glam", name: "BannerGui" });
    const luauGui = emitLuauBuilder(guiRes.model, "Banner test");
    assert.match(luauGui, /^--!strict/);
    assert.match(luauGui, /Instance\.new\("ScreenGui"\)/);
    assert.match(luauGui, /UDim2\.new\(/);
    assert.match(luauGui, /Enum\.ZIndexBehavior\.Sibling/);
  });

  it("compiles all 8 trending 3D templates and 5 new primitives with 0 errors and valid Future-lighting QA", () => {
    for (const template of MODEL3D_TEMPLATES) {
      const res = compileModel3d({ template, name: `Tpl_${template}` });
      const errors = res.qa.issues.filter((i) => i.severity === "error");
      assert.deepEqual(errors, [], `${template}: ${JSON.stringify(res.qa.issues)}`);
      assert.ok(res.qa.partCount >= 5, `${template} parts=${res.qa.partCount}`);
    }
    assert.equal(Object.keys(STYLE_PALETTES).length, 8);

    // Trigger shadow-light-overload & excessive-neon-bloom
    const overloaded = compileModel3d({
      name: "OverloadTest",
      parts: [
        { kind: "light_fixture", name: "Lamp", repeat: { count: 8, step: [4, 0, 0] }, shadows: true, volumetric: true },
        { kind: "part", name: "NeonBlock", pos: [0, 0, 6], size: [1, 1, 1], material: "Neon", repeat: { count: 22, step: [2, 0, 0] } },
      ],
    });
    assert.ok(overloaded.qa.issues.some((i) => i.code === "shadow-light-overload"));
    assert.ok(overloaded.qa.issues.some((i) => i.code === "excessive-neon-bloom"));
  });
});

describe("World building engine (world_build) & 3D micro-detailing", () => {
  it("compiles all 6 new 3D primitives, room.detailPass, decals/particles/fire, SpawnLocation, and Atomic streaming", () => {
    const detailed = compileModel3d({
      name: "MicroDetailedShrine",
      parts: [
        { kind: "part", name: "Pad", shape: "SpawnLocation", size: [8, 1, 8], pos: [0, 0.5, 18], color: "stone", material: "SmoothPlastic" },
        {
          kind: "room",
          name: "Hall",
          size: [16, 10, 14],
          pos: [0, 0, 0],
          detailPass: true,
          openings: [{ wall: "S", offset: 0, width: 5, height: 8, bottom: 0, frame: true }],
        },
        { kind: "hinge_door", name: "EntryDoor", pos: [0, 0, 7.2], width: 4.5, height: 7.5, dynamic: true },
        { kind: "dome", name: "RoofDome", pos: [0, 10.5, 0], radius: 4, height: 3.5, rings: 3, finial: true },
        { kind: "frame_trim", name: "SignFrame", pos: [0, 5, -7.2], width: 4, depth: 0.4, height: 2.5 },
        { kind: "catenary", name: "StringLights", from: [-6, 8, 9], to: [6, 8, 9], sag: 1.5, segments: 6, bulbs: true },
        { kind: "boulder", name: "MossBoulder", pos: [-9, 0, 6], size: [4, 3, 4], lobes: 4, seed: 7 },
        { kind: "prop_cluster", name: "ForestFoliage", preset: "forest-floor", radius: 4, count: 4, pos: [8, 0, 6], seed: 11 },
        {
          kind: "part",
          name: "BrazierBowl",
          size: [2, 1.5, 2],
          pos: [0, 0.75, 11],
          color: "iron",
          material: "Metal",
          decals: [{ face: "Front", texture: "rbxassetid://123456" }],
          textures: [{ face: "Top", texture: "rbxassetid://654321", studsPerTileU: 2, studsPerTileV: 2 }],
          particles: { rate: 12, lifetime: [0.5, 1.2], speed: [1, 3] },
          fire: { heat: 6, size: 3 },
        },
      ],
    });
    assert.deepEqual(detailed.qa.issues.filter((i) => i.severity === "error"), []);
    // Implicit string enum: Rojo 7.7.1 rejects `{ "Enum": "Atomic" }` (ADR-011).
    assert.equal(detailed.model.properties?.ModelStreamingMode, "Atomic");

    const serialized = JSON.stringify(detailed.model);
    assert.match(serialized, /"className":"SpawnLocation"/);
    assert.match(serialized, /"className":"HingeConstraint"/);
    assert.match(serialized, /"className":"ProximityPrompt"/);
    assert.match(serialized, /"className":"Decal"/);
    assert.match(serialized, /"className":"Texture"/);
    assert.match(serialized, /"className":"ParticleEmitter"/);
    assert.match(serialized, /"className":"Fire"/);
    assert.match(serialized, /Pilaster_/);
    assert.match(serialized, /Cornice_/);
    assert.match(serialized, /Finial/);

    // prop_cluster parts must disable CanCollide and CanQuery
    const propCluster = (detailed.model.children ?? []).find((c) => c.name === "ForestFoliage");
    assert.ok(propCluster && (propCluster.children?.length ?? 0) >= 4);
    for (const ch of propCluster.children ?? []) {
      assert.equal(ch.properties?.CanCollide, false);
      assert.equal(ch.properties?.CanQuery, false);
    }
  });

  it("flags decorative-collision-waste and missing-streaming-atomic in model QA", () => {
    const manualModel: RojoModelNode = {
      name: "UnoptimizedModel",
      className: "Model",
      children: [
        {
          name: "DetailPebble",
          className: "Part",
          properties: {
            Anchored: true,
            CanCollide: true,
            Size: { Vector3: [0.5, 0.5, 0.5] },
            CFrame: { CFrame: { position: [0, 0.25, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
          },
        },
        ...Array.from({ length: 24 }, (_, idx) => ({
          name: `Plank_${idx}`,
          className: "Part",
          properties: {
            Anchored: true,
            CanCollide: true,
            Size: { Vector3: [1, 1, 1] },
            CFrame: { CFrame: { position: [idx * 2, 0.5, 4], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
          },
        })),
      ],
    };
    const qa = analyzeModel3d(manualModel);
    assert.ok(qa.issues.some((i) => i.code === "decorative-collision-waste"), JSON.stringify(qa.issues));
    assert.ok(qa.issues.some((i) => i.code === "missing-streaming-atomic"), JSON.stringify(qa.issues));
  });

  it("compiles all 10 WORLD_BIOMES with Grade A (100/100) and zero QA issues", () => {
    assert.equal(WORLD_BIOMES.length, 10);
    for (const biome of WORLD_BIOMES) {
      const res = compileWorld({ biome });
      assert.equal(res.qa.grade, "A", `${biome} got ${res.qa.score}: ${JSON.stringify(res.qa.issues)}`);
      assert.equal(res.qa.score, 100, `${biome} issues: ${JSON.stringify(res.qa.issues)}`);
      assert.deepEqual(res.qa.issues, []);
      assert.equal(res.qa.hasAtmosphere, true);
      assert.ok(res.qa.spawnCount >= 1);
      assert.ok(res.qa.maxLandmarkHeight >= 18);
    }
  });

  it("compiles all 11 LIGHTING_PRESETS and procedural Terrain Luau scripts cleanly", () => {
    assert.equal(Object.keys(LIGHTING_PRESETS).length, 11);
    for (const mood of Object.keys(LIGHTING_PRESETS) as Array<keyof typeof LIGHTING_PRESETS>) {
      const rig = compileLightingRig(mood);
      const classes = new Set(rig.children.map((c) => c.className));
      assert.ok(classes.has("Atmosphere"), mood);
      assert.ok(classes.has("Sky"), mood);
      assert.ok(classes.has("Clouds"), mood);
      assert.ok(classes.has("BloomEffect"), mood);
      assert.ok(classes.has("ColorCorrectionEffect"), mood);
      assert.ok(classes.has("SunRaysEffect"), mood);
      assert.match(rig.luauApplier, /^--!strict/);
      assert.match(rig.luauApplier, /Enum\.LightingStyle\.(Realistic|Soft)/);
      assert.doesNotMatch(rig.luauApplier, /Technology/);
    }

    const terrainLuau = generateTerrainLuau({ biome: "tropical-island", size: 120, seed: 42 });
    assert.match(terrainLuau, /^--!strict/);
    assert.match(terrainLuau, /Workspace\.Terrain/);
    assert.match(terrainLuau, /math\.noise/);
    assert.match(terrainLuau, /FillBlock/);
    assert.match(terrainLuau, /task\.wait\(\)/);
  });

  it("detects all 8 World QA issue codes when a world has layout or lighting flaws", () => {
    const flawedWorld: RojoModelNode = {
      name: "FlawedWorld",
      className: "Folder",
      children: [
        // Two overlapping zones at [0,0,0] + no SpawnLocation + no tall landmark + no Atmosphere + >6 shadow lights + >1500 parts + Model missing streaming
        {
          name: "ZoneA",
          className: "Model",
          children: Array.from({ length: 22 }, (_, i) => ({
            name: `PartA_${i}`,
            className: "Part",
            properties: {
              Anchored: true,
              Size: { Vector3: [4, 2, 4] },
              CFrame: { CFrame: { position: [i * 5, 1, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
            },
            children: i < 12 ? [{ name: "L", className: "PointLight", properties: { Shadows: true, Range: 16 } }] : [],
          })),
        },
        {
          name: "ZoneB",
          className: "Model",
          properties: { ModelStreamingMode: "Atomic" },
          children: [
            {
              name: "OverlapBlock",
              className: "Part",
              properties: {
                Anchored: true,
                Size: { Vector3: [10, 4, 10] },
                CFrame: { CFrame: { position: [5, 2, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
              },
            },
          ],
        },
      ],
    };
    const qa1 = analyzeWorld(flawedWorld);
    assert.ok(qa1.issues.some((i) => i.code === "missing-spawn"));
    assert.ok(qa1.issues.some((i) => i.code === "missing-landmark"));
    assert.ok(qa1.issues.some((i) => i.code === "zone-overlap"));
    assert.ok(qa1.issues.some((i) => i.code === "missing-atmosphere"));
    assert.ok(qa1.issues.some((i) => i.code === "shadow-light-overload"));
    assert.ok(qa1.issues.some((i) => i.code === "missing-streaming-mode"));

    // Spawn clutter + excessive parts check
    const cluttered: RojoModelNode = {
      name: "ClutteredWorld",
      className: "Folder",
      children: [
        {
          name: "SpawnZone",
          className: "Model",
          properties: { ModelStreamingMode: "Atomic" },
          children: [
            {
              name: "Pad",
              className: "SpawnLocation",
              properties: {
                Anchored: true,
                Size: { Vector3: [8, 1, 8] },
                CFrame: { CFrame: { position: [0, 0.5, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
              },
            },
            {
              name: "Blocker",
              className: "Part",
              properties: {
                Anchored: true,
                Size: { Vector3: [4, 20, 4] },
                CFrame: { CFrame: { position: [2, 10, 2], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
              },
            },
            ...Array.from({ length: 1505 }, (_, i) => ({
              name: `Tiny_${i}`,
              className: "Part",
              properties: {
                Anchored: true,
                Size: { Vector3: [1, 1, 1] },
                CFrame: { CFrame: { position: [30 + (i % 50) * 2, 0.5, Math.floor(i / 50) * 2], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } },
              },
            })),
          ],
        },
        { name: "LightingRig", className: "Folder", children: [{ name: "Atmosphere", className: "Atmosphere", properties: {} }] },
      ],
    };
    const qa2 = analyzeWorld(cluttered);
    assert.ok(qa2.issues.some((i) => i.code === "spawn-clutter"));
    assert.ok(qa2.issues.some((i) => i.code === "excessive-world-parts"));
  });

  it("grades every zone with the model QA, measuring the ground where untilted parts stand (ADR-041)", () => {
    const rocks = (extra: Array<Record<string, unknown>>) =>
      compileModel3d({
        name: "Rocks",
        parts: [
          { kind: "boulder", name: "Big", pos: [0, 0, 0], size: [5, 3, 4], seed: 1 },
          { kind: "part", name: "Pebble", size: [1, 1, 1], pos: [10, 0.5, 0], color: "stone", material: "Rock" },
          ...extra,
        ],
      } as never);
    // The boulder's tilted lobes reach below the ground with a corner; the pebble beside it rests on the ground.
    assert.deepEqual(rocks([]).qa.issues.map((i) => i.code), []);
    const kite = rocks([{ kind: "part", name: "Kite", size: [1, 1, 1], pos: [-8, 3, 0], color: "stone", material: "Rock" }]);
    assert.deepEqual(kite.qa.issues.map((i) => i.code), ["floating-part"]);
    const world = analyzeWorld({ name: "W", className: "Model", children: [{ ...kite.model, name: "Yard" }] });
    const zone = world.issues.filter((i) => i.code === "zone-model-qa");
    assert.equal(zone.length, 1);
    assert.equal(zone[0]!.target, "Yard");
    assert.match(zone[0]!.message, /fails model QA \(floating-part\)/);
  });

  it("compiles w: and /world shorthands to world-lighting skill", () => {
    const a = compileShorthand("w: tropical island");
    assert.equal(a.kind, "world");
    assert.equal(a.task, "tropical island");
    assert.equal(a.suggested_skill, "world-lighting");

    const b = compileShorthand("/world neon city");
    assert.equal(b.kind, "world");
    assert.equal(b.task, "neon city");
    assert.equal(b.suggested_skill, "world-lighting");
  });
});
