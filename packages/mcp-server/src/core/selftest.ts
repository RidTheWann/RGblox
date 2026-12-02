import { contentHash } from "../luau/hash.ts";
import { applyPayload, capturePayload, probePayload, type WireOp } from "../luau/payloads.ts";
import type { StudioSession } from "../transport/session.ts";
import type { StudioInfo } from "../transport/types.ts";
import { recognizeMultiEdit } from "./apply.ts";
import { parseLiveState } from "./live.ts";
import { buildRestorePlan, type Snapshot } from "./snapshot.ts";

export interface Check {
  id: string;
  ok: boolean | null; // null = not applicable / could not run
  detail: string;
}

/**
 * Desktop selftest. Works only inside a temporary folder ServerStorage.RGbloxSelftest_<stamp>, which it deletes at
 * the end. Answers the open questions of ADR-002: which script-write path works, whether ChangeHistoryService
 * recordings are created, what execute_luau's raw output looks like, and Studio's real multi_edit schema.
 */
export async function runSelftest(session: StudioSession, studio: StudioInfo): Promise<{ ok: boolean; checks: Check[]; facts: Record<string, unknown> }> {
  const checks: Check[] = [];
  const facts: Record<string, unknown> = {};
  const stamp = Date.now().toString(36);
  const root = ["ServerStorage", `RGbloxSelftest_${stamp}`];
  const mod = [...root, "Probe"];
  const add = (id: string, ok: boolean | null, detail: string): void => {
    checks.push({ id, ok, detail });
  };
  const apply = async (ops: Omit<WireOp, "i">[], plan: string) =>
    session.execLuau<{ results?: Array<{ ok: boolean; err?: string; via?: string }>; recording?: boolean }>(
      applyPayload({ plan, chunk: "1/1", ops: ops.map((o, i) => ({ ...o, i })), allowDeleteUnmanaged: false, stopOnError: false }),
      studio,
      "Edit",
    );
  const liveHash = async (): Promise<string | undefined> => {
    const live = parseLiveState(await session.execLuau(probePayload({ roots: [root], points: [], want: [], scanServices: [], maxNodes: 10, maxDepth: 2 }), studio, "Edit"));
    return live.nodes.find((n) => n.p.join(".") === mod.join("."))?.h;
  };

  // 0. Facts about the connection.
  const tools = await session.tools(true);
  facts.toolCount = tools.length;
  facts.multiEditSchema = tools.find((t) => t.name === "multi_edit")?.inputSchema ?? null;
  facts.startStopPlaySchema = tools.find((t) => t.name === "start_stop_play")?.inputSchema ?? null;
  const raw = await session.call("execute_luau", { code: 'return "rgblox-raw-check"', datamodel_type: "Edit" }, studio);
  facts.executeLuauRawOutput = raw.text.slice(0, 200);
  add("execute_luau.returns_value", raw.text.includes("rgblox-raw-check"), `raw output: ${JSON.stringify(raw.text.slice(0, 120))}`);

  const srcA = `-- RGblox selftest ${stamp}\nreturn "A"\n`;
  const srcB = `-- RGblox selftest ${stamp}\nreturn "B" -- ]] ]=] unicode ✓\n`;
  const srcC = `-- RGblox selftest ${stamp}\nreturn "C"\n`;
  try {
    // 1. Create via execute_luau (Instance.new + .Source before parenting).
    const r1 = await apply(
      [
        { k: "create", p: root, parent: ["ServerStorage"], name: root[1]!, c: "Folder", mark: true },
        { k: "create", p: mod, parent: root, name: "Probe", c: "ModuleScript", src: srcA, mark: true, attrs: { Kind: { String: "selftest" } } },
      ],
      `selftest-${stamp}-1`,
    );
    const createOk = (r1.results ?? []).every((r) => r.ok);
    add("write.execute_luau.create", createOk, createOk ? "created folder + ModuleScript" : JSON.stringify(r1.results));
    add("undo.change_history_recording", r1.recording === true, r1.recording ? "TryBeginRecording returned a recording id" : "no ChangeHistoryService recording (Studio undo will not group RGblox pushes)");
    facts.changeHistoryRecording = r1.recording === true;
    const h1 = await liveHash();
    add("readback.hash.create", h1 === contentHash(srcA), `live ${h1} vs local ${contentHash(srcA)}`);

    // 2. Update via execute_luau (ScriptEditorService:UpdateSourceAsync, fallback .Source).
    const r2 = await apply([{ k: "update", p: mod, c: "ModuleScript", src: srcB, expect: contentHash(srcA) }], `selftest-${stamp}-2`);
    const via = r2.results?.[0]?.via;
    facts.executeLuauSourceWritePath = via ?? null;
    const h2 = await liveHash();
    add("write.execute_luau.update", r2.results?.[0]?.ok === true && h2 === contentHash(srcB), `via ${via ?? "?"}; ${r2.results?.[0]?.err ?? "ok"}; live ${h2}`);

    // 3. Update via multi_edit when the schema is recognized.
    const adapter = recognizeMultiEdit(tools);
    if (!adapter) {
      add("write.multi_edit.update", null, "multi_edit schema not recognized by RGblox; schema recorded in facts.multiEditSchema");
    } else {
      const args: Record<string, unknown> = { [adapter.pathKey]: "game." + mod.join("."), [adapter.editsKey]: [{ [adapter.oldKey]: srcB, [adapter.newKey]: srcC }] };
      if (adapter.datamodelKey) args[adapter.datamodelKey] = "Edit";
      const r3 = await session.call("multi_edit", args, studio);
      const h3 = await liveHash();
      add("write.multi_edit.update", !r3.isError && h3 === contentHash(srcC), `${r3.isError ? "error: " + r3.text.slice(0, 200) : "ok"}; live ${h3}`);
    }

    // 4. Snapshot + restore round trip (RGblox's own undo).
    const before = parseLiveState(await session.execLuau(capturePayload({ targets: [{ p: mod, subtree: false }], withProps: false, propsByClass: [], maxNodes: 5, maxDepth: 0 }, "selftest"), studio, "Edit"));
    const snap: Snapshot = { version: 1, id: `selftest-${stamp}`, createdAt: new Date().toISOString(), reason: "selftest", placeKey: "selftest", studioName: studio.name, touched: [{ p: mod, kind: "update" }], before: before.nodes };
    const beforeHash = before.nodes[0]?.h;
    await apply([{ k: "update", p: mod, c: "ModuleScript", src: `return "changed"\n` }], `selftest-${stamp}-4`);
    const restore = buildRestorePlan(snap);
    await apply(restore.ops, `selftest-${stamp}-restore`);
    const h4 = await liveHash();
    add("undo.snapshot_restore", h4 !== undefined && h4 === beforeHash, `restored ${h4} vs captured ${beforeHash}`);

    // 5. Unmanaged instances are refused for deletion.
    await session.execLuau(`local f = Instance.new("Folder") f.Name = "Unmanaged" f.Parent = game:GetService("ServerStorage"):FindFirstChild("${root[1]}") return "RGBLOX<<{}>>RGBLOX"`, studio, "Edit");
    const r5 = await apply([{ k: "delete", p: [...root, "Unmanaged"] }], `selftest-${stamp}-5`);
    add("safety.refuse_unmanaged_delete", r5.results?.[0]?.ok === false && /unmanaged/.test(r5.results?.[0]?.err ?? ""), r5.results?.[0]?.err ?? "deleted (unexpected)");
  } catch (e) {
    add("selftest.exception", false, (e as Error).message);
  } finally {
    try {
      // Mark the leftover unmanaged child so the managed delete of the root removes everything.
      await session.execLuau(
        `local f = game:GetService("ServerStorage"):FindFirstChild("${root[1]}") if f then f:Destroy() end return "RGBLOX<<{}>>RGBLOX"`,
        studio,
        "Edit",
      );
      const gone = parseLiveState(await session.execLuau(probePayload({ roots: [root], points: [], want: [], scanServices: [], maxNodes: 5, maxDepth: 1 }), studio, "Edit"));
      add("cleanup", gone.nodes.length === 0, gone.nodes.length === 0 ? "temporary folder removed" : "temporary folder still present; delete ServerStorage." + root[1] + " by hand");
    } catch (e) {
      add("cleanup", false, (e as Error).message);
    }
  }
  return { ok: checks.every((c) => c.ok !== false), checks, facts };
}
