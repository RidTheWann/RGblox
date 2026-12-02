import { applyPayload, capturePayload, type ApplyRequest, type WireOp } from "../luau/payloads.ts";
import { displayPath } from "../project/types.ts";
import type { StudioInfo, ToolInfo } from "../transport/types.ts";
import { LuauError, type StudioSession } from "../transport/session.ts";
import { parseLiveState } from "./live.ts";

export const DEFAULT_MAX_PAYLOAD_BYTES = 180_000;

export function chunkOps(ops: Omit<WireOp, "i">[], plan: string, maxBytes: number, allowDeleteUnmanaged: boolean): ApplyRequest[] {
  const numbered = ops.map((o, i) => ({ ...o, i }) as WireOp);
  const chunks: WireOp[][] = [];
  let current: WireOp[] = [];
  let size = 0;
  for (const op of numbered) {
    const s = JSON.stringify(op).length;
    if (current.length > 0 && size + s > maxBytes) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(op);
    size += s;
  }
  if (current.length) chunks.push(current);
  return chunks.map((c, idx) => ({
    plan,
    chunk: `${idx + 1}/${chunks.length}`,
    ops: c,
    allowDeleteUnmanaged,
    stopOnError: false,
  }));
}

export interface OpResult {
  i: number;
  kind: string;
  path: string;
  ok: boolean;
  via?: string;
  err?: string;
}

export interface ApplyReport {
  chunks: number;
  results: OpResult[];
  recording: boolean[];
  fallbacks: string[];
}

interface RawApplyResult {
  results?: Array<{ i: number; ok: boolean; via?: string; err?: string }> | Record<string, never>;
  recording?: boolean;
}

export async function applyOps(
  session: StudioSession,
  studio: StudioInfo,
  ops: Omit<WireOp, "i">[],
  planHash: string,
  opts: { allowDeleteUnmanaged: boolean; maxPayloadBytes: number; scriptWrite: "auto" | "execute_luau" | "multi_edit" },
): Promise<ApplyReport> {
  const chunks = chunkOps(ops, planHash, opts.maxPayloadBytes, opts.allowDeleteUnmanaged);
  const report: ApplyReport = { chunks: chunks.length, results: [], recording: [], fallbacks: [] };
  const byIndex = new Map<number, WireOp>();
  for (const c of chunks) for (const op of c.ops) byIndex.set(op.i, op);

  for (const chunk of chunks) {
    let raw: RawApplyResult;
    try {
      raw = await session.execLuau<RawApplyResult>(applyPayload(chunk), studio, "Edit");
    } catch (e) {
      // The whole chunk failed (compile error, sandbox, size). Record every op as failed.
      const msg = (e as Error).message;
      for (const op of chunk.ops) report.results.push({ i: op.i, kind: op.k, path: displayPath(op.p), ok: false, err: msg });
      if (e instanceof LuauError && e.capability) report.fallbacks.push("execute_luau reported a capability restriction for the whole chunk");
      continue;
    }
    report.recording.push(raw.recording === true);
    const results = Array.isArray(raw.results) ? raw.results : [];
    for (const r of results) {
      const op = byIndex.get(r.i);
      const item: OpResult = { i: r.i, kind: op?.k ?? "?", path: op ? displayPath(op.p) : "?", ok: r.ok };
      if (r.via) item.via = r.via;
      if (r.err) item.err = r.err;
      report.results.push(item);
    }
  }

  if (opts.scriptWrite !== "execute_luau") {
    const failedSourceUpdates = report.results.filter((r) => {
      const op = byIndex.get(r.i);
      return !r.ok && op?.k === "update" && op.src !== undefined && (opts.scriptWrite === "multi_edit" || /capabilit/i.test(r.err ?? ""));
    });
    if (failedSourceUpdates.length) {
      const adapter = recognizeMultiEdit(await session.tools());
      if (!adapter) {
        report.fallbacks.push(`multi_edit fallback unavailable: Studio's multi_edit schema is not one RGblox recognizes (see /rgblox:selftest)`);
      } else {
        for (const r of failedSourceUpdates) {
          const op = byIndex.get(r.i)!;
          try {
            await multiEditReplace(session, studio, adapter, op.p, op.src!);
            r.ok = true;
            r.via = "multi_edit";
            delete r.err;
            report.fallbacks.push(`${displayPath(op.p)}: source written with multi_edit`);
          } catch (e) {
            r.err = `${r.err ?? ""} | multi_edit fallback: ${(e as Error).message}`;
          }
        }
      }
    }
  }
  return report;
}

export interface MultiEditAdapter {
  pathKey: string;
  editsKey: string;
  oldKey: string;
  newKey: string;
  datamodelKey?: string;
}

/** Recognize Studio's multi_edit input schema at runtime (it is not published; see ADR-002). */
export function recognizeMultiEdit(tools: ToolInfo[]): MultiEditAdapter | undefined {
  const t = tools.find((x) => x.name === "multi_edit");
  const props = (t?.inputSchema?.properties ?? {}) as Record<string, { type?: string; items?: { properties?: Record<string, unknown> } }>;
  const pathKey = ["path", "file_path", "script_path", "instance_path", "target"].find((k) => props[k]?.type === "string");
  const editsKey = ["edits", "changes"].find((k) => props[k]?.type === "array");
  if (!pathKey || !editsKey) return undefined;
  const itemProps = props[editsKey]?.items?.properties ?? {};
  const pairs: Array<[string, string]> = [["old_string", "new_string"], ["old_text", "new_text"], ["oldText", "newText"], ["search", "replace"], ["old", "new"]];
  const pair = pairs.find(([o, n]) => o in itemProps && n in itemProps);
  if (!pair) return undefined;
  const adapter: MultiEditAdapter = { pathKey, editsKey, oldKey: pair[0], newKey: pair[1] };
  if ("datamodel_type" in props) adapter.datamodelKey = "datamodel_type";
  return adapter;
}

async function multiEditReplace(session: StudioSession, studio: StudioInfo, a: MultiEditAdapter, path: string[], newSource: string): Promise<void> {
  // Read the exact current source fresh (never from script_read, which can be stale).
  const cap = parseLiveState(
    await session.execLuau(capturePayload({ targets: [{ p: path, subtree: false }], withProps: false, propsByClass: [], maxNodes: 1, maxDepth: 0 }, "multi_edit-read"), studio, "Edit"),
  );
  const current = cap.nodes[0]?.src;
  if (current === undefined) throw new Error("could not read current source");
  const args: Record<string, unknown> = {
    [a.pathKey]: "game." + path.join("."),
    [a.editsKey]: [{ [a.oldKey]: current, [a.newKey]: newSource }],
  };
  if (a.datamodelKey) args[a.datamodelKey] = "Edit";
  const res = await session.call("multi_edit", args, studio);
  if (res.isError) throw new Error(res.text.slice(0, 300));
}
