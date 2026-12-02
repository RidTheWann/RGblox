import { contentHash } from "../luau/hash.ts";
import type { ProbeRequest, WireOp } from "../luau/payloads.ts";
import { walk } from "../project/load.ts";
import { displayPath, MARKER_ATTRIBUTE, pathKey, type InstanceNode, type LoadedProject } from "../project/types.ts";
import { canonicalJson, sha256Hex } from "../util/json.ts";
import { indexLive, type LiveNode, type LiveState } from "./live.ts";
import type { PlaceState } from "./state.ts";
import { valuesEqual } from "./values.ts";

export type OpKind = "create" | "update" | "delete";

export interface PlanOp {
  kind: OpKind;
  path: string[];
  className: string;
  /** Human-readable reasons: "new", "source", "props:Size,Anchored", "attrs:Tier", "runContext", "adopt", "managed-removed" */
  why: string[];
  wire: Omit<WireOp, "i">;
}

export interface PlanIssue {
  kind: "conflict" | "blocked" | "unmanaged" | "script-sync";
  path: string[];
  code: string;
  message: string;
}

export interface Plan {
  ops: PlanOp[];
  issues: PlanIssue[];
  planHash: string;
  counts: { create: number; update: number; delete: number; unchanged: number; conflicts: number; blocked: number; unmanaged: number };
  /** Apply is refused while this is non-empty (conflicts without force, truncated probe, ...). */
  blockers: string[];
}

export interface DiffOptions {
  allowDeleteUnmanaged?: boolean;
  force?: boolean;
  last?: PlaceState;
}

/** Managed roots: every non-service child of a service in the local tree (Script Sync roots excluded). */
export function managedRoots(project: LoadedProject): InstanceNode[] {
  const roots: InstanceNode[] = [];
  const visit = (n: InstanceNode): void => {
    for (const child of n.children) {
      if (child.scriptSyncOwned) continue;
      if (child.isService) visit(child);
      else roots.push(child);
    }
  };
  visit(project.tree);
  return roots;
}

/** Service-like nodes mapped to a directory (e.g. "ServerScriptService": {"$path": "src/server"}). */
export function dirMappedContainers(project: LoadedProject): InstanceNode[] {
  const out: InstanceNode[] = [];
  walk(project.tree, (n) => {
    if (n.isService && n.dir && !n.scriptSyncOwned) out.push(n);
  });
  return out;
}

export function buildProbeRequest(project: LoadedProject, last?: PlaceState, limits = { maxNodes: 20000, maxDepth: 64 }): ProbeRequest {
  const roots = managedRoots(project).map((n) => n.path);
  const want: ProbeRequest["want"] = [];
  const points: string[][] = [];
  walk(project.tree, (n) => {
    if (n.path.length === 0 || n.scriptSyncOwned) return;
    const props = Object.keys(n.properties);
    if (props.length > 0) want.push({ p: n.path, props });
    if (n.isService && (props.length > 0 || Object.keys(n.attributes).length > 0)) points.push(n.path);
  });
  // Roots RGblox pushed before but that no longer exist locally must still be probed to be deleted.
  const rootKeys = new Set(roots.map(pathKey));
  const serviceLike = new Set<string>();
  walk(project.tree, (n) => {
    if (n.isService) serviceLike.add(pathKey(n.path));
  });
  if (last) {
    for (const [key, rec] of Object.entries(last.nodes)) {
      const p = JSON.parse(key) as string[];
      if (rec && !rootKeys.has(key) && serviceLike.has(pathKey(p.slice(0, -1)))) {
        roots.push(p);
        rootKeys.add(key);
      }
    }
  }
  const scanServices = project.tree.children.filter((s) => !s.scriptSyncOwned).map((s) => s.name);
  return { roots, points, want, scanServices, maxNodes: limits.maxNodes, maxDepth: limits.maxDepth };
}

function isDescendantKey(path: string[], ancestors: Set<string>): boolean {
  for (let i = path.length - 1; i > 0; i--) if (ancestors.has(pathKey(path.slice(0, i)))) return true;
  return false;
}

export function computePlan(project: LoadedProject, live: LiveState, opts: DiffOptions = {}): Plan {
  const liveIdx = indexLive(live);
  const localIdx = new Map<string, InstanceNode>();
  walk(project.tree, (n) => {
    if (n.path.length > 0) localIdx.set(pathKey(n.path), n);
  });
  const deletes: PlanOp[] = [];
  const creates: PlanOp[] = [];
  const updates: PlanOp[] = [];
  const issues: PlanIssue[] = [];
  let unchanged = 0;
  const blockedKeys = new Set<string>(); // subtrees we must not touch
  const recreated = new Set<string>(); // subtrees being created (descendants are creates too)
  const last = opts.last?.nodes ?? {};

  const createSubtree = (n: InstanceNode, why: string): void => {
    recreated.add(pathKey(n.path));
    const wire: Omit<WireOp, "i"> = { k: "create", p: n.path, parent: n.path.slice(0, -1), name: n.name, c: n.className, mark: true };
    if (Object.keys(n.properties).length) wire.props = n.properties;
    if (Object.keys(n.attributes).length) wire.attrs = n.attributes;
    if (n.source !== undefined) wire.src = n.source;
    if (n.runContext && n.className === "Script") wire.rc = n.runContext;
    creates.push({ kind: "create", path: n.path, className: n.className, why: [why], wire });
    for (const c of n.children) createSubtree(c, "new");
  };

  const visit = (n: InstanceNode): void => {
    const key = pathKey(n.path);
    if (n.scriptSyncOwned) {
      if (n.path.length === 2) issues.push({ kind: "script-sync", path: n.path, code: "owned-by-script-sync", message: "Scripts here are synced by Studio's Script Sync; RGblox does not write them" });
      return;
    }
    const L = liveIdx.get(key);
    if (n.isService) {
      // Services are never created, marked or deleted; only declared properties/attributes are reconciled.
      const why: string[] = [];
      const wire: Omit<WireOp, "i"> = { k: "update", p: n.path };
      diffFields(n, L, wire, why);
      if (why.length) updates.push({ kind: "update", path: n.path, className: n.className, why, wire });
      for (const c of n.children) visit(c);
      return;
    }
    if (!L) {
      createSubtree(n, "new");
      return;
    }
    if (L.dup) {
      blockedKeys.add(key);
      issues.push({ kind: "blocked", path: n.path, code: "ambiguous", message: `${L.dup} live instances share this path; RGblox will not modify them` });
      return;
    }
    if (L.c !== n.className) {
      if (L.m) {
        deletes.push({ kind: "delete", path: n.path, className: L.c, why: [`class ${L.c} -> ${n.className}`], wire: { k: "delete", p: n.path } });
        createSubtree(n, `replace ${L.c}`);
      } else {
        blockedKeys.add(key);
        issues.push({ kind: "conflict", path: n.path, code: "class-mismatch-unmanaged", message: `Live ${L.c} is not managed by RGblox but the folder defines ${n.className}` });
      }
      return;
    }
    const why: string[] = [];
    const wire: Omit<WireOp, "i"> = { k: "update", p: n.path, c: n.className };
    let conflict: PlanIssue | undefined;
    if (n.source !== undefined) {
      const h = contentHash(n.source);
      if (L.h !== h) {
        const rec = last[key];
        if (L.h === "unreadable") {
          conflict = { kind: "blocked", path: n.path, code: "source-unreadable", message: "Studio did not allow reading this script's Source" };
        } else if (!L.m && !opts.force) {
          conflict = { kind: "conflict", path: n.path, code: "unmanaged-differs", message: "Live script is not managed by RGblox and differs from the folder. Pull it first, or push with force" };
        } else if (L.m && rec?.h && rec.h !== L.h && !opts.force) {
          conflict = { kind: "conflict", path: n.path, code: "changed-in-studio", message: "Script was edited in Studio since the last push. Pull to keep Studio's version, or push with force" };
        } else {
          wire.src = n.source;
          if (L.h) wire.expect = L.h;
          why.push("source");
        }
      }
      if (n.runContext && n.className === "Script" && L.rc !== n.runContext) {
        wire.rc = n.runContext;
        why.push("runContext");
      }
    }
    diffFields(n, L, wire, why);
    if (conflict) {
      issues.push(conflict);
    } else if (!L.m) {
      wire.mark = true;
      why.push(why.length ? "mark" : "adopt");
    }
    if (!conflict && why.length) updates.push({ kind: "update", path: n.path, className: n.className, why, wire });
    else if (!conflict) unchanged++;
    for (const c of n.children) visit(c);
  };

  for (const svc of project.tree.children) visit(svc);

  // Live instances under managed subtrees that the folder no longer defines.
  const deletedKeys = new Set<string>();
  for (const L of [...live.nodes].sort((a, b) => a.p.length - b.p.length)) {
    const key = pathKey(L.p);
    if (localIdx.has(key)) continue;
    if (L.p.length < 2) continue;
    if (isDescendantKey(L.p, deletedKeys) || isDescendantKey(L.p, blockedKeys) || isDescendantKey(L.p, recreated)) continue;
    const parentLocal = localIdx.get(pathKey(L.p.slice(0, -1)));
    if (parentLocal?.scriptSyncOwned) continue;
    if (L.dup) {
      issues.push({ kind: "blocked", path: L.p, code: "ambiguous", message: `${L.dup} live instances share this path; left untouched` });
      blockedKeys.add(key);
      continue;
    }
    if (L.m) {
      deletes.push({ kind: "delete", path: L.p, className: L.c, why: ["managed-removed"], wire: { k: "delete", p: L.p } });
      deletedKeys.add(key);
    } else if (opts.allowDeleteUnmanaged && parentLocal && !parentLocal.isService && !parentLocal.ignoreUnknownInstances) {
      deletes.push({ kind: "delete", path: L.p, className: L.c, why: ["unmanaged-removed (allow_delete_unmanaged)"], wire: { k: "delete", p: L.p } });
      deletedKeys.add(key);
    } else {
      issues.push({ kind: "unmanaged", path: L.p, code: "unmanaged-kept", message: `${L.c} exists in Studio only and is not managed by RGblox; kept` });
      blockedKeys.add(key);
    }
  }

  deletes.sort((a, b) => b.path.length - a.path.length);
  const ops = [...deletes, ...creates, ...updates];
  const blockers: string[] = [];
  if (live.truncated) blockers.push("The live probe was truncated (instance limit); narrow the project or raise the limit");
  for (const e of live.errors) blockers.push(`Probe error at ${displayPath(e.p)}: ${e.err}`);
  const conflicts = issues.filter((i) => i.kind === "conflict");
  if (conflicts.length) blockers.push(`${conflicts.length} conflict(s): resolve with studio_pull or push with force`);
  if (project.issues.some((i) => i.severity === "error")) blockers.push("The project has validation errors (see project_validate)");

  const planHash = sha256Hex(canonicalJson({ ops: ops.map((o) => o.wire), issues: issues.map((i) => [i.code, i.path]), blockers })).slice(0, 16);
  return {
    ops,
    issues,
    planHash,
    blockers,
    counts: {
      create: creates.length,
      update: updates.length,
      delete: deletes.length,
      unchanged,
      conflicts: conflicts.length,
      blocked: issues.filter((i) => i.kind === "blocked").length,
      unmanaged: issues.filter((i) => i.kind === "unmanaged").length,
    },
  };
}

function diffFields(n: InstanceNode, L: LiveNode | undefined, wire: Omit<WireOp, "i">, why: string[]): void {
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(n.properties)) {
    if (!valuesEqual(v, L?.pr?.[k])) props[k] = v;
  }
  if (Object.keys(props).length) {
    wire.props = props;
    why.push("props:" + Object.keys(props).sort().join(","));
  }
  const attrs: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(n.attributes)) {
    if (k === MARKER_ATTRIBUTE) continue;
    if (!valuesEqual(v, L?.a?.[k])) attrs[k] = v;
  }
  if (Object.keys(attrs).length) {
    wire.attrs = attrs;
    why.push("attrs:" + Object.keys(attrs).sort().join(","));
  }
}

/** Compact, token-lean view of a plan for tool results. */
export function summarizePlan(plan: Plan, limit = 50, cursor = 0): Record<string, unknown> {
  const slice = plan.ops.slice(cursor, cursor + limit).map((o) => ({
    op: o.kind,
    path: displayPath(o.path),
    class: o.className,
    why: o.why.join(" "),
  }));
  return {
    plan_hash: plan.planHash,
    counts: plan.counts,
    blockers: plan.blockers,
    ops: slice,
    next_cursor: cursor + limit < plan.ops.length ? cursor + limit : null,
    issues: plan.issues.slice(0, 50).map((i) => ({ kind: i.kind, code: i.code, path: displayPath(i.path), message: i.message })),
    issues_total: plan.issues.length,
  };
}
