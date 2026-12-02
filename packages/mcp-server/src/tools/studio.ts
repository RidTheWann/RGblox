import { applyOps, DEFAULT_MAX_PAYLOAD_BYTES, chunkOps } from "../core/apply.ts";
import { buildProbeRequest, computePlan, summarizePlan, type Plan } from "../core/diff.ts";
import { parseLiveState, type LiveState } from "../core/live.ts";
import { applyPull, computePull, pullCaptureRequest, type PullScope } from "../core/pull.ts";
import { buildRestorePlan, captureRequestFor, listSnapshots, newSnapshotId, readSnapshot, touchedFromPlan, writeSnapshot, type Snapshot } from "../core/snapshot.ts";
import { placeKey, readState, writeState, type PlaceState } from "../core/state.ts";
import { applyPayload, capturePayload, parsePayloadResult, probePayload } from "../luau/payloads.ts";
import { walk } from "../project/load.ts";
import { displayPath, pathKey, type LoadedProject } from "../project/types.ts";
import { PlanOnlyRequired, type StudioInfo } from "../transport/types.ts";
import { fail, ok, openProject, type ToolContext, type ToolResult } from "./context.ts";

interface Common {
  project_dir?: string | undefined;
  studio_id?: string | undefined;
}

function planOnlyHint(): string {
  return "RGblox is in plan-only mode: submit the payload with Roblox Studio's own execute_luau tool (datamodel_type Edit, the studio_id from list_roblox_studios), then call this tool again passing the tool's raw text output.";
}

async function target(ctx: ToolContext, project: LoadedProject | undefined, studioId: string | undefined): Promise<StudioInfo> {
  return ctx.session().selectTarget(studioId, project?.config);
}

function lastFor(project: LoadedProject, key: string): PlaceState | undefined {
  return readState(project.root).places[key];
}

/** Get live state: probe through the transport, or parse `live_state` given back in plan-only mode. */
async function getLive(
  ctx: ToolContext,
  project: LoadedProject,
  args: Common & { live_state?: string | undefined },
): Promise<{ live: LiveState; studio?: StudioInfo; key: string } | { needs: ToolResult }> {
  if (args.live_state) {
    const live = parseLiveState(parsePayloadResult(args.live_state));
    return { live, key: placeKey(live.placeId, args.studio_id) };
  }
  const session = ctx.session();
  if (session.planOnly) {
    // Probe without last-push roots first: we do not know the place key yet.
    const req = buildProbeRequest(project, mergeAllPlaces(project));
    return {
      needs: ok("Plan-only: run this probe through Studio's execute_luau, then call again with live_state.", {
        needs_studio_call: { tool: "execute_luau", arguments: { datamodel_type: "Edit", code: probePayload(req) } },
        next: planOnlyHint(),
      }),
    };
  }
  const studio = await target(ctx, project, args.studio_id);
  // Two-step probe: the place key (placeId) decides which last-push state applies.
  let live = parseLiveState(await session.execLuau(probePayload(buildProbeRequest(project)), studio, "Edit"));
  const key = placeKey(live.placeId, studio.name);
  const last = lastFor(project, key);
  if (last && Object.keys(last.nodes).length) {
    live = parseLiveState(await session.execLuau(probePayload(buildProbeRequest(project, last)), studio, "Edit"));
  }
  return { live, studio, key };
}

function mergeAllPlaces(project: LoadedProject): PlaceState | undefined {
  const st = readState(project.root);
  const places = Object.values(st.places);
  if (!places.length) return undefined;
  const nodes: PlaceState["nodes"] = {};
  for (const p of places) Object.assign(nodes, p.nodes);
  return { updatedAt: "", nodes };
}

export async function studioDiff(ctx: ToolContext, args: Common & { live_state?: string; allow_delete_unmanaged?: boolean; force?: boolean; cursor?: number; limit?: number }): Promise<ToolResult> {
  const project = openProject(ctx, args.project_dir);
  const got = await getLive(ctx, project, args);
  if ("needs" in got) return got.needs;
  const plan = computePlan(project, got.live, { allowDeleteUnmanaged: args.allow_delete_unmanaged ?? false, force: args.force ?? false, last: lastFor(project, got.key) });
  const total = plan.ops.length;
  return ok(
    total === 0 && plan.issues.length === 0 ? "In sync: Studio matches the folder." : `${plan.counts.create} create, ${plan.counts.update} update, ${plan.counts.delete} delete, ${plan.counts.conflicts} conflict(s), ${plan.counts.unmanaged} unmanaged kept. plan_hash ${plan.planHash}`,
    { studio: got.studio?.name ?? null, place: got.key, mode: project.mode, ...summarizePlan(plan, args.limit ?? 50, args.cursor ?? 0) },
  );
}

function recordState(project: LoadedProject, key: string, live: LiveState, planHash: string): void {
  const st = readState(project.root);
  const nodes: PlaceState["nodes"] = {};
  const localKeys = new Set<string>();
  walk(project.tree, (n) => {
    if (n.path.length >= 2 && !n.scriptSyncOwned) localKeys.add(pathKey(n.path));
  });
  for (const n of live.nodes) {
    const k = pathKey(n.p);
    if (n.m && localKeys.has(k)) nodes[k] = n.h ? { h: n.h, c: n.c } : { c: n.c };
  }
  st.places[key] = { updatedAt: new Date().toISOString(), lastPlan: planHash, nodes };
  writeState(project.root, st);
}

export async function studioPush(
  ctx: ToolContext,
  args: Common & { confirm?: string; live_state?: string; allow_delete_unmanaged?: boolean; force?: boolean; allow_with_rojo?: boolean },
): Promise<ToolResult> {
  const project = openProject(ctx, args.project_dir);
  if (project.mode === "rojo" && !args.allow_with_rojo) {
    return fail("This is a Rojo-mode project: Rojo owns syncing (rojo serve). studio_push refuses so two writers do not fight. Use Rojo, add rgblox.json with \"mode\": \"native\", or pass allow_with_rojo: true.");
  }
  const got = await getLive(ctx, project, args);
  if ("needs" in got) return got.needs;
  const opts = { allowDeleteUnmanaged: args.allow_delete_unmanaged ?? false, force: args.force ?? false, last: lastFor(project, got.key) };
  const plan: Plan = computePlan(project, got.live, opts);
  const summary = summarizePlan(plan, 100, 0);
  if (!args.confirm) {
    return ok(
      plan.ops.length === 0
        ? "Dry run: nothing to push; Studio already matches the folder."
        : `Dry run: ${plan.ops.length} op(s). To apply, call studio_push again with confirm: "${plan.planHash}" (and the same flags).`,
      { dry_run: true, studio: got.studio?.name ?? null, place: got.key, ...summary },
    );
  }
  if (args.confirm !== plan.planHash) {
    return fail(`Refused: confirm ${args.confirm} does not match the current plan ${plan.planHash}. The folder or Studio changed since the dry run; review the new plan first.`, { dry_run: true, ...summary });
  }
  if (plan.blockers.length) return fail(`Refused: ${plan.blockers.join("; ")}`, summary);
  if (plan.ops.length === 0) return ok("Nothing to push; already in sync.", { place: got.key });

  const touched = touchedFromPlan(plan);
  const wireOps = plan.ops.map((o) => o.wire);
  const maxBytes = project.config.push?.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES;

  if (!got.studio) {
    // Plan-only: hand back the exact payloads, snapshot capture first.
    const chunks = chunkOps(wireOps, plan.planHash, maxBytes, opts.allowDeleteUnmanaged);
    return ok(`Plan-only push of ${plan.ops.length} op(s) in ${chunks.length} chunk(s). Submit the steps in order.`, {
      plan_hash: plan.planHash,
      steps: [
        { step: 1, tool: "execute_luau", arguments: { datamodel_type: "Edit", code: capturePayload(captureRequestFor(touched), "snapshot") }, then: `call snapshot_create with capture_result = the output and plan = "${plan.planHash}"` },
        ...chunks.map((c, i) => ({ step: i + 2, tool: "execute_luau", arguments: { datamodel_type: "Edit", code: applyPayload(c) } })),
        { step: chunks.length + 2, then: "call studio_diff (probe again) and expect 0 ops" },
      ],
      touched,
    });
  }

  const session = ctx.session();
  const studio = got.studio;
  const captured = parseLiveState(await session.execLuau(capturePayload(captureRequestFor(touched), "snapshot"), studio, "Edit"));
  const snap: Snapshot = {
    version: 1,
    id: newSnapshotId(plan.planHash),
    createdAt: new Date().toISOString(),
    reason: "before studio_push",
    plan: plan.planHash,
    placeKey: got.key,
    studioName: studio.name,
    touched,
    before: captured.nodes,
  };
  writeSnapshot(project.root, snap);

  const report = await applyOps(session, studio, wireOps, plan.planHash, {
    allowDeleteUnmanaged: opts.allowDeleteUnmanaged,
    maxPayloadBytes: maxBytes,
    scriptWrite: project.config.push?.scriptWrite ?? "auto",
  });
  const failed = report.results.filter((r) => !r.ok);
  // Read back and verify.
  const after = parseLiveState(await session.execLuau(probePayload(buildProbeRequest(project, opts.last)), studio, "Edit"));
  recordState(project, got.key, after, plan.planHash);
  const recheck = computePlan(project, after, { ...opts, last: readState(project.root).places[got.key] });
  const verified = recheck.ops.length === 0 && failed.length === 0;
  return ok(
    verified
      ? `Pushed ${plan.ops.length} op(s) and verified by read-back. Snapshot ${snap.id} (undo: snapshot_restore).`
      : `Pushed with problems: ${failed.length} failed op(s), ${recheck.ops.length} op(s) still differ. Snapshot ${snap.id}.`,
    {
      verified,
      plan_hash: plan.planHash,
      snapshot: snap.id,
      chunks: report.chunks,
      change_history_recording: report.recording.every(Boolean) && report.recording.length > 0,
      failed: failed.slice(0, 50),
      via: [...new Set(report.results.map((r) => r.via).filter(Boolean))],
      fallbacks: report.fallbacks,
      remaining: summarizePlan(recheck, 20, 0),
    },
  );
}

export async function studioPull(
  ctx: ToolContext,
  args: Common & { scope?: PullScope; paths?: string[]; confirm?: string; live_state?: string },
): Promise<ToolResult> {
  const project = openProject(ctx, args.project_dir);
  const scope = args.scope ?? "scripts";
  const only = args.paths?.map((p) => p.replace(/^game\./, "").split("."));
  const req = pullCaptureRequest(project, scope, only);
  let captured: LiveState;
  let studio: StudioInfo | undefined;
  if (args.live_state) captured = parseLiveState(parsePayloadResult(args.live_state));
  else if (ctx.session().planOnly) {
    return ok("Plan-only: run this capture through Studio's execute_luau, then call studio_pull again with live_state.", {
      needs_studio_call: { tool: "execute_luau", arguments: { datamodel_type: "Edit", code: capturePayload(req, "pull") } },
    });
  } else {
    studio = await target(ctx, project, args.studio_id);
    captured = parseLiveState(await ctx.session().execLuau(capturePayload(req, "pull"), studio, "Edit"));
  }
  if (captured.truncated) return fail("Capture truncated (instance limit). Pull a narrower set with paths.");
  const plan = computePull(project, captured, scope);
  const view = {
    writes: plan.writes.slice(0, 200).map((w) => ({ file: w.file, action: w.action, dir: w.dir ?? false, bytes: w.content?.length ?? 0, instance: w.instance, ...(w.note ? { note: w.note } : {}) })),
    writes_total: plan.writes.length,
    skipped: plan.skipped.slice(0, 100),
    local_only: plan.localOnly.slice(0, 100),
    pull_hash: plan.hash,
  };
  if (!args.confirm) {
    return ok(
      plan.writes.length ? `Dry run: ${plan.writes.length} file write(s). To apply, call studio_pull again with confirm: "${plan.hash}".` : "Dry run: the folder already matches Studio for this scope.",
      { dry_run: true, scope, ...view },
    );
  }
  if (args.confirm !== plan.hash) return fail(`Refused: confirm ${args.confirm} does not match the current pull plan ${plan.hash}.`, view);
  const written = applyPull(project, plan);
  // Pulled scripts now equal Studio: record their hashes so the next push does not flag them as Studio edits.
  if (studio || args.live_state) {
    const key = placeKey(captured.placeId, studio?.name ?? args.studio_id);
    const st = readState(project.root);
    const place = st.places[key] ?? { updatedAt: "", nodes: {} };
    for (const n of captured.nodes) if (n.m && n.h) place.nodes[pathKey(n.p)] = { h: n.h, c: n.c };
    place.updatedAt = new Date().toISOString();
    st.places[key] = place;
    writeState(project.root, st);
  }
  return ok(`Pulled ${written.length} file(s). Review with git diff before committing.`, { written, skipped: plan.skipped.slice(0, 100) });
}

export async function snapshotCreate(ctx: ToolContext, args: Common & { reason?: string; capture_result?: string; plan?: string; paths?: string[] }): Promise<ToolResult> {
  const project = openProject(ctx, args.project_dir);
  let captured: LiveState;
  let studioName = args.studio_id ?? "plan-only";
  const only = args.paths?.map((p) => p.replace(/^game\./, "").split("."));
  const req = pullCaptureRequest(project, "all", only);
  if (args.capture_result) captured = parseLiveState(parsePayloadResult(args.capture_result));
  else if (ctx.session().planOnly) {
    return ok("Plan-only: run this capture through Studio's execute_luau, then call snapshot_create again with capture_result.", {
      needs_studio_call: { tool: "execute_luau", arguments: { datamodel_type: "Edit", code: capturePayload(req, "snapshot") } },
    });
  } else {
    const studio = await target(ctx, project, args.studio_id);
    studioName = studio.name;
    captured = parseLiveState(await ctx.session().execLuau(capturePayload(req, "snapshot"), studio, "Edit"));
  }
  const touched = captured.nodes.filter((n) => !n.dup).map((n) => ({ p: n.p, kind: "update" as const, ...(n.pr ? { props: Object.keys(n.pr) } : {}), ...(n.a ? { attrs: Object.keys(n.a) } : {}) }));
  const snap: Snapshot = {
    version: 1,
    id: newSnapshotId(args.plan ?? args.reason ?? "manual"),
    createdAt: new Date().toISOString(),
    reason: args.reason ?? (args.plan ? "before plan-only push" : "manual"),
    placeKey: placeKey(captured.placeId, studioName),
    studioName,
    touched,
    before: captured.nodes,
  };
  if (args.plan) snap.plan = args.plan;
  writeSnapshot(project.root, snap);
  return ok(`Snapshot ${snap.id}: ${captured.nodes.length} instance(s) captured.`, { id: snap.id, nodes: captured.nodes.length, truncated: captured.truncated });
}

export async function snapshotRestore(ctx: ToolContext, args: Common & { id?: string; confirm?: string }): Promise<ToolResult> {
  const project = openProject(ctx, args.project_dir);
  if (!args.id) {
    const list = listSnapshots(project.root);
    return ok(`${list.length} snapshot(s). Pass id to preview a restore.`, { snapshots: list.slice(0, 30) });
  }
  const snap = readSnapshot(project.root, args.id);
  const plan = buildRestorePlan(snap);
  const preview = {
    id: snap.id,
    restore_hash: plan.hash,
    ops: plan.ops.slice(0, 100).map((o) => ({ op: o.k, path: displayPath(o.p) })),
    ops_total: plan.ops.length,
    notes: plan.notes,
  };
  if (!args.confirm) return ok(`Dry run: restore ${snap.id} = ${plan.ops.length} op(s). To apply, call again with confirm: "${plan.hash}".`, { dry_run: true, ...preview });
  if (args.confirm !== plan.hash) return fail(`Refused: confirm does not match restore plan ${plan.hash}.`, preview);
  const session = ctx.session();
  if (session.planOnly) {
    const chunks = chunkOps(plan.ops, plan.hash, project.config.push?.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES, false);
    return ok("Plan-only restore: submit these payloads in order through Studio's execute_luau.", { steps: chunks.map((c) => ({ tool: "execute_luau", arguments: { datamodel_type: "Edit", code: applyPayload(c) } })) });
  }
  const studio = await target(ctx, project, args.studio_id);
  const report = await applyOps(session, studio, plan.ops, plan.hash, {
    allowDeleteUnmanaged: false,
    maxPayloadBytes: project.config.push?.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES,
    scriptWrite: project.config.push?.scriptWrite ?? "auto",
  });
  const failed = report.results.filter((r) => !r.ok);
  // The restore is RGblox's own write: record the restored hashes so diff reports "folder differs" rather than
  // "edited in Studio".
  const after = parseLiveState(await session.execLuau(probePayload(buildProbeRequest(project, readState(project.root).places[snap.placeKey])), studio, "Edit"));
  recordState(project, snap.placeKey, after, `restore:${snap.id}`);
  return ok(failed.length ? `Restore finished with ${failed.length} failed op(s).` : `Restored snapshot ${snap.id} (${plan.ops.length} op(s)).`, { failed, notes: plan.notes });
}

export function isPlanOnlyError(e: unknown): e is PlanOnlyRequired {
  return e instanceof PlanOnlyRequired;
}
