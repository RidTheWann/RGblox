import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, posix, relative, resolve, sep } from "node:path";
import { contentHash } from "../luau/hash.ts";
import type { CaptureRequest } from "../luau/payloads.ts";
import { walk } from "../project/load.ts";
import { scriptFileName, unrepresentableName, type Convention } from "../project/naming.ts";
import { displayPath, isScriptClass, pathKey, type InstanceNode, type LoadedProject, type RunContext } from "../project/types.ts";
import { canonicalJson, prettyJson, sha256Hex } from "../util/json.ts";
import { CURATED_PROPS } from "./curated.ts";
import { dirMappedContainers, managedRoots } from "./diff.ts";
import type { LiveNode, LiveState } from "./live.ts";
import { liveToRojo } from "./values.ts";

export type PullScope = "scripts" | "all";

export interface FileWrite {
  file: string; // relative, forward slashes
  action: "create" | "update";
  content?: string; // undefined for directory creation
  dir?: boolean;
  instance: string;
  note?: string;
}

export interface PullPlan {
  writes: FileWrite[];
  skipped: Array<{ instance: string; reason: string }>;
  localOnly: string[];
  hash: string;
}

export function pullCaptureRequest(project: LoadedProject, scope: PullScope, only?: string[][]): CaptureRequest {
  // Directory-mapped services/containers are captured whole so new Studio children are discovered (adoption);
  // other managed roots are captured individually.
  const containers = dirMappedContainers(project).map((n) => n.path);
  const under = (p: string[]): boolean => containers.some((c) => c.length < p.length && c.every((s, i) => p[i] === s));
  const roots = only?.length ? only : [...containers, ...managedRoots(project).map((n) => n.path).filter((p) => !under(p))];
  return {
    targets: roots.map((p) => ({ p, subtree: true })),
    withProps: scope === "all",
    propsByClass: scope === "all" ? CURATED_PROPS : [],
    maxNodes: 50000,
    maxDepth: 64,
  };
}

function toRel(root: string, abs: string): string {
  return relative(root, abs).split(sep).join(posix.sep);
}

/** Resolve a relative file under the project root and refuse anything that escapes it (threat model T9). */
export function safeJoin(root: string, relDir: string, name: string): string {
  const abs = resolve(root, relDir, name);
  const rootAbs = resolve(root);
  if (abs !== rootAbs && !abs.startsWith(rootAbs + sep)) throw new Error(`refusing to write outside the project: ${relDir}/${name}`);
  return abs;
}

export function computePull(project: LoadedProject, captured: LiveState, scope: PullScope): PullPlan {
  const writes: FileWrite[] = [];
  const skipped: PullPlan["skipped"] = [];
  const localIdx = new Map<string, InstanceNode>();
  walk(project.tree, (n) => {
    if (n.path.length) localIdx.set(pathKey(n.path), n);
  });
  const liveIdx = new Map<string, LiveNode>();
  const childrenOf = new Map<string, LiveNode[]>();
  for (const n of captured.nodes) {
    liveIdx.set(pathKey(n.p), n);
    const pk = pathKey(n.p.slice(0, -1));
    if (!childrenOf.has(pk)) childrenOf.set(pk, []);
    childrenOf.get(pk)!.push(n);
  }
  const convention: Convention = project.mode === "script-sync" ? "script-sync" : "rojo";
  const hasScriptDescendant = (n: LiveNode): boolean => (childrenOf.get(pathKey(n.p)) ?? []).some((c) => isScriptClass(c.c) || hasScriptDescendant(c));

  const writeFile = (relFile: string, content: string, instance: string, note?: string): void => {
    const abs = safeJoin(project.root, "", relFile);
    if (existsSync(abs)) {
      const cur = readFileSync(abs, "utf8");
      if (cur === content) return;
      writes.push({ file: relFile, action: "update", content, instance, ...(note ? { note } : {}) });
    } else {
      writes.push({ file: relFile, action: "create", content, instance, ...(note ? { note } : {}) });
    }
  };

  const modelJson = (n: LiveNode, includeChildren: boolean): Record<string, unknown> => {
    const m: Record<string, unknown> = { className: n.c };
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(n.pr ?? {})) {
      const r = liveToRojo(v);
      if (r !== undefined) props[k] = r;
    }
    if (Object.keys(props).length) m.properties = props;
    if (n.a && Object.keys(n.a).length) m.attributes = attrsToRojo(n.a);
    if (includeChildren) {
      const kids = (childrenOf.get(pathKey(n.p)) ?? []).filter((c) => !c.dup).map((c) => ({ name: c.p[c.p.length - 1]!, ...modelJson(c, true) }));
      if (kids.length) m.children = kids;
    }
    return m;
  };

  // Place a live node (and its subtree) into directory `relDir`.
  const place = (n: LiveNode, relDir: string): void => {
    const name = n.p[n.p.length - 1]!;
    const label = displayPath(n.p);
    if (n.dup) {
      skipped.push({ instance: label, reason: "duplicate sibling names" });
      return;
    }
    const local = localIdx.get(pathKey(n.p));
    const kids = childrenOf.get(pathKey(n.p)) ?? [];
    // Existing local file: rewrite in place (keeps the user's naming).
    if (local && local.source !== undefined && n.src !== undefined && local.filePaths[0] && !local.dir) {
      if (contentHash(local.source) !== n.h) writeFile(local.filePaths[0], n.src, label);
      for (const c of kids) {
        if (scope === "all" || isScriptClass(c.c) || hasScriptDescendant(c)) {
          skipped.push({ instance: displayPath(c.p), reason: "parent is a single script file locally; convert it to an init script directory to pull its children" });
        }
      }
      return;
    }
    const bad = unrepresentableName(name);
    if (bad) {
      skipped.push({ instance: label, reason: bad });
      return;
    }
    if (isScriptClass(n.c)) {
      if (n.src === undefined) {
        skipped.push({ instance: label, reason: "source not readable" });
        return;
      }
      const fn = scriptFileName(name, n.c, n.rc as RunContext | undefined, convention, project.emitLegacyScripts);
      if (!fn) {
        skipped.push({ instance: label, reason: `no file mapping for ${n.c}` });
        return;
      }
      if (kids.length === 0) {
        const existingInit = local?.dir ? local.filePaths.find((f) => /\/init\.[a-z.]*luau?$/.test(f)) : undefined;
        writeFile(existingInit ?? posix.join(relDir, fn.fileName), n.src, label, fn.lossy);
        return;
      }
      const dir = local?.dir ?? posix.join(relDir, name);
      const initName = "init" + fn.fileName.slice(name.length);
      const initFile = local?.filePaths.find((f) => f.startsWith(dir + "/init.")) ?? posix.join(dir, initName);
      writeFile(initFile, n.src, label, fn.lossy);
      for (const c of kids) place(c, dir);
      return;
    }
    if (scope === "scripts") {
      // Non-script containers: only descend into them to find scripts.
      // Only containers that hold scripts matter in this scope; empty folders and other instances stay in Studio.
      if (hasScriptDescendant(n)) {
        if (!local && n.c !== "Folder") {
          skipped.push({ instance: label, reason: `${n.c} container holding scripts is not written in scope "scripts" (use scope "all")` });
          return;
        }
        const dir = local?.dir ?? posix.join(relDir, name);
        if (!local) writes.push({ file: dir, action: "create", dir: true, instance: label });
        for (const c of kids) if (isScriptClass(c.c) || hasScriptDescendant(c)) place(c, dir);
      }
      return;
    }
    if (n.c === "Folder" || hasScriptDescendant(n)) {
      const dir = local?.dir ?? posix.join(relDir, name);
      if (!existsSync(safeJoin(project.root, "", dir))) writes.push({ file: dir, action: "create", dir: true, instance: label });
      if (n.c !== "Folder" || n.a || n.pr) {
        const meta: Record<string, unknown> = {};
        if (n.c !== "Folder") meta.className = n.c;
        const mj = modelJson(n, false);
        if (mj.properties) meta.properties = mj.properties;
        if (mj.attributes) meta.attributes = mj.attributes;
        if (Object.keys(meta).length) writeFile(posix.join(dir, "init.meta.json"), prettyJson(meta), label);
      }
      for (const c of kids) place(c, dir);
      return;
    }
    const target = local?.filePaths.find((f) => f.endsWith(".model.json")) ?? posix.join(relDir, `${name}.model.json`);
    writeFile(target, prettyJson(modelJson(n, true)), label, "properties limited to RGblox's curated list");
  };

  const placedRoots = new Set<string>();
  for (const container of dirMappedContainers(project)) {
    for (const c of childrenOf.get(pathKey(container.path)) ?? []) {
      placedRoots.add(pathKey(c.p));
      place(c, container.dir!);
    }
  }
  for (const root of managedRoots(project)) {
    if (placedRoots.has(pathKey(root.path))) continue;
    const live = liveIdx.get(pathKey(root.path));
    if (!live) continue;
    if (!root.dir) {
      // Roots defined inline in the project file (no $path dir) cannot receive files.
      skipped.push({ instance: displayPath(root.path), reason: "defined in the project file, not a directory; edit it there" });
      continue;
    }
    for (const c of childrenOf.get(pathKey(root.path)) ?? []) place(c, root.dir);
  }

  const localOnly: string[] = [];
  for (const root of managedRoots(project)) {
    walk(root, (n) => {
      if (n === root) return;
      if (!liveIdx.has(pathKey(n.path)) && n.filePaths[0]) localOnly.push(n.filePaths[0]);
    });
  }
  const hash = sha256Hex(canonicalJson(writes.map((w) => [w.file, w.action, w.content === undefined ? null : sha256Hex(w.content)]))).slice(0, 16);
  return { writes, skipped, localOnly, hash };
}

function attrsToRojo(a: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a)) {
    if (typeof v === "string") out[k] = { String: v };
    else if (typeof v === "boolean") out[k] = { Bool: v };
    else if (typeof v === "number") out[k] = { Float64: v };
    else {
      const r = liveToRojo(v);
      if (r !== undefined) out[k] = r;
    }
  }
  return out;
}

export function applyPull(project: LoadedProject, plan: PullPlan): string[] {
  const written: string[] = [];
  for (const w of plan.writes) {
    const abs = safeJoin(project.root, "", w.file);
    if (w.dir) {
      mkdirSync(abs, { recursive: true });
    } else {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, w.content ?? "");
    }
    written.push(toRel(project.root, abs));
  }
  return written;
}
