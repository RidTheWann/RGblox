import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CaptureRequest, WireOp } from "../luau/payloads.ts";
import { MARKER_ATTRIBUTE, pathKey } from "../project/types.ts";
import { canonicalJson, sha256Hex } from "../util/json.ts";
import type { Plan } from "./diff.ts";
import { CURATED_PROPS } from "./curated.ts";
import type { LiveNode } from "./live.ts";
import { ensureStateDir } from "./state.ts";
import { isRestorable } from "./values.ts";

export interface Touched {
  p: string[];
  kind: "create" | "update" | "delete";
  props?: string[];
  attrs?: string[];
}

export interface Snapshot {
  version: 1;
  id: string;
  createdAt: string;
  reason: string;
  plan?: string;
  placeKey: string;
  studioName: string;
  touched: Touched[];
  /** Live state before the change: single nodes for updates, whole subtrees for deletes. */
  before: LiveNode[];
}

export function touchedFromPlan(plan: Plan): Touched[] {
  return plan.ops.map((o) => {
    const t: Touched = { p: o.path, kind: o.kind };
    if (o.wire.props) t.props = Object.keys(o.wire.props);
    const attrs = Object.keys(o.wire.attrs ?? {});
    if (o.wire.mark) attrs.push(MARKER_ATTRIBUTE);
    if (attrs.length) t.attrs = attrs;
    return t;
  });
}

export function captureRequestFor(touched: Touched[]): CaptureRequest {
  const targets: CaptureRequest["targets"] = [];
  let hasDeletes = false;
  for (const t of touched) {
    if (t.kind === "update") {
      const target: CaptureRequest["targets"][number] = { p: t.p, subtree: false };
      if (t.props?.length) target.props = t.props;
      targets.push(target);
    } else if (t.kind === "delete") {
      hasDeletes = true;
      targets.push({ p: t.p, subtree: true });
    }
  }
  return { targets, withProps: hasDeletes, propsByClass: hasDeletes ? CURATED_PROPS : [], maxNodes: 50000, maxDepth: 64 };
}

export function newSnapshotId(planOrReason: string, now = new Date()): string {
  const ts = now.toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  return `${ts}-${sha256Hex(planOrReason + now.getTime()).slice(0, 6)}`;
}

export function writeSnapshot(root: string, snap: Snapshot): string {
  const dir = join(ensureStateDir(root), "snapshots");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const file = join(dir, `${snap.id}.json`);
  writeFileSync(file, JSON.stringify(snap) + "\n");
  return file;
}

export function listSnapshots(root: string): Array<{ id: string; createdAt: string; reason: string; plan?: string; placeKey: string; touched: number }> {
  const dir = join(root, ".rgblox", "snapshots");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .reverse()
    .map((f) => {
      try {
        const s = JSON.parse(readFileSync(join(dir, f), "utf8")) as Snapshot;
        const item: { id: string; createdAt: string; reason: string; plan?: string; placeKey: string; touched: number } = {
          id: s.id,
          createdAt: s.createdAt,
          reason: s.reason,
          placeKey: s.placeKey,
          touched: s.touched.length,
        };
        if (s.plan) item.plan = s.plan;
        return item;
      } catch {
        return undefined;
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== undefined);
}

export function readSnapshot(root: string, id: string): Snapshot {
  if (!/^[0-9A-Za-z-]+$/.test(id)) throw new Error("Invalid snapshot id");
  const file = join(root, ".rgblox", "snapshots", `${id}.json`);
  if (!existsSync(file)) throw new Error(`Snapshot ${id} not found`);
  return JSON.parse(readFileSync(file, "utf8")) as Snapshot;
}

export interface RestorePlan {
  ops: Omit<WireOp, "i">[];
  hash: string;
  notes: string[];
}

/** Reverse a snapshot: delete what the push created, rewrite what it updated, recreate what it deleted. */
export function buildRestorePlan(snap: Snapshot): RestorePlan {
  const notes: string[] = [];
  const beforeIdx = new Map(snap.before.map((n) => [pathKey(n.p), n]));
  const deletes: Omit<WireOp, "i">[] = [];
  const creates: Omit<WireOp, "i">[] = [];
  const updates: Omit<WireOp, "i">[] = [];

  const created = snap.touched.filter((t) => t.kind === "create").map((t) => t.p);
  // Only delete top-most created paths; their descendants go with them.
  const createdKeys = new Set(created.map(pathKey));
  for (const p of created.sort((a, b) => b.length - a.length)) {
    const hasCreatedAncestor = p.some((_, i) => i > 0 && i < p.length && createdKeys.has(pathKey(p.slice(0, i))));
    if (!hasCreatedAncestor) deletes.push({ k: "delete", p });
  }

  for (const t of snap.touched) {
    if (t.kind === "update") {
      const b = beforeIdx.get(pathKey(t.p));
      if (!b) {
        notes.push(`No captured state for ${t.p.join(".")}; skipped`);
        continue;
      }
      const op: Omit<WireOp, "i"> = { k: "update", p: t.p };
      if (b.src !== undefined) op.src = b.src;
      if (b.rc) op.rc = b.rc;
      if (t.props?.length && b.pr) {
        const props: Record<string, unknown> = {};
        for (const k of t.props) {
          const v = b.pr[k];
          if (v !== undefined && isRestorable(v)) props[k] = v;
          else notes.push(`Property ${k} of ${t.p.join(".")} cannot be restored (${JSON.stringify(v)})`);
        }
        if (Object.keys(props).length) op.props = props;
      }
      if (t.attrs?.length) {
        const attrs: Record<string, unknown> = {};
        for (const k of t.attrs) {
          if (k === MARKER_ATTRIBUTE) {
            if (!b.m) attrs[k] = { Remove: true };
            continue;
          }
          const v = b.a?.[k];
          attrs[k] = v === undefined ? { Remove: true } : v;
        }
        if (Object.keys(attrs).length) op.attrs = attrs;
      }
      updates.push(op);
    } else if (t.kind === "delete") {
      const subtree = snap.before.filter((n) => n.p.length >= t.p.length && pathKey(n.p.slice(0, t.p.length)) === pathKey(t.p));
      subtree.sort((a, b) => a.p.length - b.p.length);
      for (const n of subtree) {
        if (n.dup) {
          notes.push(`${n.p.join(".")} had duplicate siblings and was not captured; not recreated`);
          continue;
        }
        const op: Omit<WireOp, "i"> = { k: "create", p: n.p, parent: n.p.slice(0, -1), name: n.p[n.p.length - 1]!, c: n.c };
        if (n.src !== undefined) op.src = n.src;
        if (n.rc) op.rc = n.rc;
        if (n.a) op.attrs = n.a;
        if (n.m) op.mark = true;
        if (n.pr) {
          const props: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(n.pr)) if (isRestorable(v)) props[k] = v;
          if (Object.keys(props).length) op.props = props;
        }
        creates.push(op);
      }
      notes.push(`Recreating ${t.p.join(".")} restores scripts, attributes and captured properties only (best effort for non-script instances)`);
    }
  }
  const ops = [...deletes, ...creates, ...updates];
  return { ops, notes, hash: sha256Hex(canonicalJson({ snapshot: snap.id, ops })).slice(0, 16) };
}
