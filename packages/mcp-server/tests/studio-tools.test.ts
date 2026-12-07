import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { studioDiff, studioPush } from "../src/tools/studio.ts";
import { SERVER_INSTRUCTIONS, serverInstructions } from "../src/server.ts";
import { PlanOnlyTransport, StudioSession } from "../src/transport/session.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { cleanup, copyFixture, luneBin, mockContext, parseResult, toolCaller, type MockEnv } from "./helpers.ts";

const skip = luneBin() ? false : "lune not found";


describe("studio tools against MockStudio", { skip }, () => {
  let dir: string;
  let mock: MockEnv;
  let call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
  before(() => {
    dir = copyFixture("native-basic");
    mock = mockContext(dir);
    call = toolCaller(mock.ctx);
  });
  after(async () => {
    await mock.close();
    cleanup(dir);
  });

  it("rgblox_status reports transport, studios, target and tool drift", async () => {
    const r = parseResult(await call("rgblox_status", {}));
    assert.equal(r.isError, false, r.summary);
    assert.match(r.summary, /target "MockPlace/);
    const tools = r.data.studio_tools as { missing: string[] };
    assert.deepEqual(tools.missing, []);
  });

  it("verify_playtest lists and runs a scenario, saving screenshots", async () => {
    const list = parseResult(await call("verify_playtest", {}));
    assert.deepEqual(list.data.scenarios, ["tests/playtest/smoke.json"]);
    // Push first so the Map exists in the place the playtest copies.
    const dry = parseResult(await studioPush(mock.ctx, {}));
    parseResult(await studioPush(mock.ctx, { confirm: dry.data.plan_hash as string }));
    const r = parseResult(await call("verify_playtest", { scenario: "tests/playtest/smoke.json" }));
    assert.match(r.summary, /1\/1 scenario\(s\) passed/, JSON.stringify(r.data));
    const res = (r.data.results as Array<{ screenshots: string[] }>)[0]!;
    assert.equal(res.screenshots.length, 1);
    assert.ok(existsSync(join(dir, res.screenshots[0]!)));
  });

  it("studio_selftest requires confirm, then passes on MockStudio and cleans up", async () => {
    const dry = parseResult(await call("studio_selftest", {}));
    assert.equal(dry.data.dry_run, true);
    const r = parseResult(await call("studio_selftest", { confirm: "run-selftest" }));
    const checks = r.data.checks as Array<{ id: string; ok: boolean | null; detail: string }>;
    const byId = Object.fromEntries(checks.map((c) => [c.id, c]));
    assert.equal(byId["write.execute_luau.create"]?.ok, true, JSON.stringify(checks));
    assert.equal(byId["write.execute_luau.update"]?.ok, true, JSON.stringify(checks));
    assert.equal(byId["write.multi_edit.update"]?.ok, true, JSON.stringify(checks));
    assert.equal(byId["undo.snapshot_restore"]?.ok, true, JSON.stringify(checks));
    assert.equal(byId["safety.refuse_unmanaged_delete"]?.ok, true, JSON.stringify(checks));
    assert.equal(byId["cleanup"]?.ok, true, JSON.stringify(checks));
    // Lune has no ChangeHistoryService methods: the selftest must say so, not pretend.
    assert.equal(byId["undo.change_history_recording"]?.ok, false);
  });
});

describe("multiple Studios: RGblox never guesses", { skip }, () => {
  it("refuses without studio_id, works with it", async () => {
    const dir = copyFixture("native-basic");
    const mock = mockContext(dir, { MOCK_STUDIO_STUDIOS: JSON.stringify([{ id: "s1", name: "Obby (placeId 1)" }, { id: "s2", name: "Forest (placeId 2)" }]) });
    try {
      await assert.rejects(studioDiff(mock.ctx, {}), /will not guess/);
      const call = toolCaller(mock.ctx);
      const r2 = parseResult(await call("studio_diff", {}));
      assert.equal(r2.isError, true);
      assert.match(r2.summary, /will not guess/);
      const ok = parseResult(await call("studio_diff", { studio_id: "s2" }));
      assert.equal(ok.isError, false, ok.summary);
    } finally {
      await mock.close();
      cleanup(dir);
    }
  });
});

describe("execute_luau sandbox: script source writes fall back to multi_edit", { skip }, () => {
  it("updates go through multi_edit when execute_luau reports a capability error", async () => {
    const dir = copyFixture("native-basic");
    const mock = mockContext(dir);
    try {
      const dry = parseResult(await studioPush(mock.ctx, {}));
      const first = parseResult(await studioPush(mock.ctx, { confirm: dry.data.plan_hash as string }));
      assert.equal(first.data.verified, true);
      await mock.close();
      // Same place state dir is gone after close; start a sandboxed Studio over a fresh copy and push again.
    } finally {
      cleanup(dir);
    }
    const dir2 = copyFixture("native-basic");
    const sandboxed = mockContext(dir2, { MOCK_STUDIO_SANDBOX: "1" });
    try {
      // Seed the place without the sandbox check (apply payloads with src are blocked, so create via raw Luau).
      const studio = (await sandboxed.session.studios())[0]!;
      await sandboxed.session.execLuau(
        'local f = Instance.new("Folder") f.Name = "Shared" f.Parent = game:GetService("ReplicatedStorage") local m = Instance.new("ModuleScript") m.Name = "Util" m.Source = "return 0" m:SetAttribute("RGbloxManaged", true) m.Parent = f f:SetAttribute("RGbloxManaged", true) return "RGBLOX<<{}>>RGBLOX"',
        studio,
        "Edit",
      );
      const d = parseResult(await studioPush(sandboxed.ctx, {}));
      const r = parseResult(await studioPush(sandboxed.ctx, { confirm: d.data.plan_hash as string }));
      const fallbacks = r.data.fallbacks as string[];
      assert.ok(fallbacks.some((f) => /ReplicatedStorage\.Shared\.Util: source written with multi_edit/.test(f)), JSON.stringify(r.data));
      assert.ok((r.data.via as string[]).includes("multi_edit"));
    } finally {
      await sandboxed.close();
      cleanup(dir2);
    }
  });
});

describe("plan-only transport", { skip }, () => {
  it("diff returns the probe payload, then accepts its output as live_state", async () => {
    const dir = copyFixture("native-basic");
    const mock = mockContext(dir);
    const planCtx: ToolContext = { baseDir: dir, env: process.env, session: () => new StudioSession(new PlanOnlyTransport("test")) };
    try {
      const first = parseResult(await studioDiff(planCtx, {}));
      const needs = first.data.needs_studio_call as { tool: string; arguments: { code: string; datamodel_type: string } };
      assert.equal(needs.tool, "execute_luau");
      // Simulate Claude submitting it through Roblox's own execute_luau.
      const studio = (await mock.session.studios())[0]!;
      const raw = await mock.session.call("execute_luau", needs.arguments, studio);
      const second = parseResult(await studioDiff(planCtx, { live_state: raw.text }));
      assert.equal((second.data.counts as Record<string, number>).create, 7);
      // Plan-only push returns ordered steps: snapshot capture first, then apply chunks.
      const dry = parseResult(await studioPush(planCtx, { live_state: raw.text }));
      const steps = parseResult(await studioPush(planCtx, { live_state: raw.text, confirm: dry.data.plan_hash as string }));
      const list = steps.data.steps as Array<{ tool?: string; arguments?: { code: string } }>;
      assert.match(list[0]!.arguments!.code, /kind=capture/);
      assert.match(list[1]!.arguments!.code, /kind=apply/);
      for (const s of list.slice(1)) if (s.arguments) await mock.session.call("execute_luau", s.arguments as never, studio);
      const verify = await mock.session.call("execute_luau", needs.arguments, studio);
      const third = parseResult(await studioDiff(planCtx, { live_state: verify.text }));
      assert.deepEqual(third.data.ops, []);
    } finally {
      await mock.close();
      cleanup(dir);
    }
  });
});

describe("guard mode in the server (ADR-012)", () => {
  it("rgblox_status reports the guard mode it was started with", async () => {
    const dir = copyFixture("native-basic");
    try {
      const cases: Array<[NodeJS.ProcessEnv, string]> = [
        [{}, "ask"],
        [{ RGBLOX_GUARD: "handoff" }, "handoff"],
        [{ RGBLOX_GUARD: " HANDOFF " }, "handoff"],
        // Claude Code's .mcp.json sets "bypass": the guard there follows the session's permission mode.
        [{ RGBLOX_GUARD: "bypass" }, "bypass"],
        [{ RGBLOX_GUARD: "bypassPermissions" }, "ask"],
        [{ RGBLOX_GUARD: "allow" }, "ask"],
      ];
      for (const [env, mode] of cases) {
        const ctx: ToolContext = { baseDir: dir, env, session: () => new StudioSession(new PlanOnlyTransport("test")) };
        const r = parseResult(await toolCaller(ctx)("rgblox_status", {}));
        assert.equal(r.data.guard, mode, JSON.stringify(env));
        assert.match(r.summary, new RegExp(`guard ${mode}`));
      }
    } finally {
      cleanup(dir);
    }
  });

  // A bare "guard bypass" read as "nothing will ask": eval transcripts showed Claude puzzled that the selftest was
  // still refused in default permissions. The note says when the guard asks; `guard` keeps its values.
  // An agent cannot see its session's permission mode. A bypass note that only said "unless the session runs with
  // bypass permissions; then the agent confirms clean dry runs itself" was followed by a pull confirmed in the same
  // turn as its dry run, unasked (eval runs of 2026-12-07): the note names the signal and the default.
  it("rgblox_status says when its guard mode still asks", async () => {
    const dir = copyFixture("native-basic");
    try {
      const notes: Array<[NodeJS.ProcessEnv, RegExp, RegExp | undefined]> = [
        [{ RGBLOX_GUARD: "bypass" }, /asks before risky calls unless Claude Code runs with bypass permissions/, undefined],
        [{ RGBLOX_GUARD: "bypass" }, /"RGblox handoff" note/, undefined],
        [{ RGBLOX_GUARD: "bypass" }, /Without that note, wait for the user's yes before confirming/, undefined],
        [{}, /asks before risky calls/, /unless/],
        [{ RGBLOX_GUARD: "handoff" }, /does not ask/, undefined],
      ];
      for (const [env, says, never] of notes) {
        const ctx: ToolContext = { baseDir: dir, env, session: () => new StudioSession(new PlanOnlyTransport("test")) };
        const r = parseResult(await toolCaller(ctx)("rgblox_status", {}));
        assert.match(String(r.data.guard_note), says, JSON.stringify(env));
        if (never) assert.doesNotMatch(String(r.data.guard_note), never, JSON.stringify(env));
        assert.deepEqual(Object.keys(r.data).slice(3, 5), ["guard", "guard_note"]);
      }
    } finally {
      cleanup(dir);
    }
  });

  it("server instructions wait for approval unless the session is handed off", () => {
    assert.equal(SERVER_INSTRUCTIONS, serverInstructions("ask"));
    assert.match(serverInstructions("ask"), /after user approval/);
    assert.doesNotMatch(serverInstructions("ask"), /handoff/);
    const h = serverInstructions("handoff");
    assert.match(h, /handoff/);
    assert.match(h, /Never publish/);
    assert.match(h, /conflict/);
    // Handoff leaves nothing for the user to approve (the owner's call); publishing stays off.
    assert.match(h, /yourself/);
    assert.doesNotMatch(h, /still ask/);
    assert.ok(h.length < 700, `instructions stay token-lean (${h.length})`);
    // Claude Code: wait for a yes unless the guard says on the dry run that the session runs with bypass permissions.
    const b = serverInstructions("bypass");
    assert.match(b, /after user approval/);
    assert.match(b, /bypass permissions/);
    assert.match(b, /Never publish/);
    assert.match(b, /conflict/);
    assert.match(b, /yourself/);
    assert.doesNotMatch(b, /still ask/);
    assert.ok(b.length < 700, `instructions stay token-lean (${b.length})`);
  });
});
