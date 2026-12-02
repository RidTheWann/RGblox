import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { isPlainObject } from "../util/json.ts";
import { parseScriptFile, type Convention } from "./naming.ts";
import { SINGLETON_CLASSES, type InstanceNode, type LoadedProject, type Mode, type ProjectIssue, type RgbloxConfig } from "./types.ts";

export const CONFIG_FILE = "rgblox.json";
export const DEFAULT_PROJECT_FILE = "default.project.json";

const ROJO_TOP_KEYS = new Set([
  "name", "tree", "servePort", "serveAddress", "servePlaceIds", "blockedPlaceIds", "placeId", "gameId",
  "globIgnorePaths", "emitLegacyScripts", "syncRules", "$schema",
]);
const UNSUPPORTED_EXT = [".rbxm", ".rbxmx", ".csv", ".toml", ".yaml", ".yml"];

export class ProjectError extends Error {}

/** Find the project root: the given dir must contain rgblox.json or a *.project.json. */
export function resolveProjectRoot(dir: string): string {
  const root = resolve(dir);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new ProjectError(`Project directory not found: ${root}`);
  if (existsSync(join(root, CONFIG_FILE)) || existsSync(join(root, DEFAULT_PROJECT_FILE))) return root;
  const projectFiles = readdirSync(root).filter((f) => f.endsWith(".project.json"));
  if (projectFiles.length > 0) return root;
  throw new ProjectError(
    `No ${CONFIG_FILE} or *.project.json in ${root}. Run /rgblox:init to scaffold or adopt a game folder.`,
  );
}

function readJson(file: string, issues: ProjectIssue[], rel: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    issues.push({ severity: "error", code: "json-parse", message: `Invalid JSON: ${(e as Error).message}`, file: rel });
    return undefined;
  }
}

export function loadConfig(root: string, issues: ProjectIssue[]): { config: RgbloxConfig; hasConfigFile: boolean } {
  const file = join(root, CONFIG_FILE);
  const defaults: RgbloxConfig = { version: 1, project: DEFAULT_PROJECT_FILE };
  if (!existsSync(file)) {
    const projectFiles = readdirSync(root).filter((f) => f.endsWith(".project.json")).sort();
    if (!existsSync(join(root, DEFAULT_PROJECT_FILE)) && projectFiles[0]) defaults.project = projectFiles[0];
    return { config: defaults, hasConfigFile: false };
  }
  const raw = readJson(file, issues, CONFIG_FILE);
  if (!isPlainObject(raw)) {
    issues.push({ severity: "error", code: "config-shape", message: `${CONFIG_FILE} must be a JSON object`, file: CONFIG_FILE });
    return { config: defaults, hasConfigFile: true };
  }
  const known = new Set(["$schema", "version", "mode", "project", "studio", "push", "verify", "scriptSync", "playtest"]);
  for (const key of Object.keys(raw)) {
    if (!known.has(key)) issues.push({ severity: "warning", code: "config-unknown-key", message: `Unknown key "${key}"`, file: CONFIG_FILE });
  }
  if (raw.version !== 1) issues.push({ severity: "error", code: "config-version", message: `"version" must be 1`, file: CONFIG_FILE });
  if (raw.mode !== undefined && !["native", "rojo", "script-sync"].includes(raw.mode as string)) {
    issues.push({ severity: "error", code: "config-mode", message: `"mode" must be native, rojo or script-sync`, file: CONFIG_FILE });
  }
  const config = { ...defaults, ...(raw as Partial<RgbloxConfig>), version: 1 } as RgbloxConfig;
  const rootAbs = resolve(root);
  if (
    typeof config.project !== "string" ||
    isAbsolute(config.project) ||
    config.project.includes("..") ||
    config.project.startsWith("\\") ||
    !resolve(rootAbs, config.project).startsWith(rootAbs + sep)
  ) {
    issues.push({ severity: "error", code: "config-project", message: `"project" must be a relative file name`, file: CONFIG_FILE });
    config.project = DEFAULT_PROJECT_FILE;
  }
  if (config.mode === "script-sync") {
    const roots = config.scriptSync?.roots;
    if (!Array.isArray(roots) || roots.length === 0) {
      issues.push({ severity: "error", code: "config-script-sync", message: `mode "script-sync" needs scriptSync.roots`, file: CONFIG_FILE });
    }
  }
  return { config, hasConfigFile: true };
}

interface BuildCtx {
  root: string;
  issues: ProjectIssue[];
  emitLegacyScripts: boolean;
  scriptSyncDirs: Map<string, string>; // abs dir -> instance path string
  ignoreGlobs: RegExp[];
}

function relPath(ctx: BuildCtx, abs: string): string {
  return relative(ctx.root, abs).split(sep).join(posix.sep);
}

function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + re + "$");
}

function newNode(name: string, className: string, path: string[]): InstanceNode {
  return { name, className, path, properties: {}, attributes: {}, children: [], filePaths: [], isService: false, ignoreUnknownInstances: false };
}

function applyMeta(node: InstanceNode, metaFile: string, ctx: BuildCtx, allowClassName: boolean): void {
  const rel = relPath(ctx, metaFile);
  const meta = readJson(metaFile, ctx.issues, rel);
  if (!isPlainObject(meta)) return;
  node.filePaths.push(rel);
  if (meta.className !== undefined) {
    if (allowClassName && typeof meta.className === "string") node.className = meta.className;
    else ctx.issues.push({ severity: "error", code: "meta-classname", message: `className is only allowed in init.meta.json of a folder`, file: rel });
  }
  if (isPlainObject(meta.properties)) Object.assign(node.properties, meta.properties);
  if (isPlainObject(meta.attributes)) Object.assign(node.attributes, meta.attributes);
  if (typeof meta.ignoreUnknownInstances === "boolean") node.ignoreUnknownInstances = meta.ignoreUnknownInstances;
}

function modelToNode(model: unknown, name: string, parentPath: string[], rel: string, ctx: BuildCtx): InstanceNode | undefined {
  if (!isPlainObject(model) || typeof model.className !== "string") {
    ctx.issues.push({ severity: "error", code: "model-shape", message: `JSON model needs a string "className"`, file: rel });
    return undefined;
  }
  const node = newNode(name, model.className, [...parentPath, name]);
  if (isPlainObject(model.properties)) Object.assign(node.properties, model.properties);
  if (isPlainObject(model.attributes)) Object.assign(node.attributes, model.attributes);
  if (typeof (node.properties as Record<string, unknown>).Source === "string") {
    node.source = node.properties.Source as string;
    delete node.properties.Source;
  }
  if (Array.isArray(model.children)) {
    for (const child of model.children) {
      if (!isPlainObject(child) || typeof child.name !== "string") {
        ctx.issues.push({ severity: "error", code: "model-child-name", message: `Each child in a JSON model needs a "name"`, file: rel });
        continue;
      }
      const c = modelToNode(child, child.name, node.path, rel, ctx);
      if (c) node.children.push(c);
    }
  }
  return node;
}

/** Build the subtree for a directory mapped by `$path` (Rojo rules) or a Script Sync root. */
function buildDir(absDir: string, name: string, parentPath: string[], ctx: BuildCtx, convention: Convention): InstanceNode {
  const path = [...parentPath, name];
  const entries = readdirSync(absDir, { withFileTypes: true }).filter((e) => !isIgnored(ctx, join(absDir, e.name)));
  const syncRoot = ctx.scriptSyncDirs.get(absDir);
  const conv: Convention = syncRoot !== undefined ? "script-sync" : convention;

  // Init script decides the class of the directory itself.
  let node = newNode(name, "Folder", path);
  node.dir = relPath(ctx, absDir);
  for (const e of entries) {
    if (!e.isFile()) continue;
    const info = parseScriptFile(e.name, conv, ctx.emitLegacyScripts);
    if (info?.isInit) {
      if (node.source !== undefined) {
        ctx.issues.push({ severity: "error", code: "duplicate-init", message: `More than one init script`, file: relPath(ctx, join(absDir, e.name)) });
        continue;
      }
      node.className = info.className;
      if (info.runContext) node.runContext = info.runContext;
      node.source = readFileSync(join(absDir, e.name), "utf8");
      node.filePaths.push(relPath(ctx, join(absDir, e.name)));
    }
  }
  const initMeta = join(absDir, "init.meta.json");
  if (existsSync(initMeta)) applyMeta(node, initMeta, ctx, node.source === undefined);
  if (syncRoot !== undefined) node.scriptSyncOwned = true;

  const childNames = new Map<string, string>();
  const addChild = (child: InstanceNode, file: string): void => {
    const prev = childNames.get(child.name);
    if (prev !== undefined) {
      ctx.issues.push({ severity: "error", code: "duplicate-name", message: `Two files map to the instance name "${child.name}" (${prev})`, file });
      return;
    }
    childNames.set(child.name, file);
    if (node.scriptSyncOwned) markSync(child);
    node.children.push(child);
  };

  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const abs = join(absDir, e.name);
    const rel = relPath(ctx, abs);
    if (e.isDirectory()) {
      addChild(buildDir(abs, e.name, path, ctx, conv), rel);
      continue;
    }
    if (!e.isFile()) continue;
    const fname = e.name;
    if (fname === "init.meta.json") continue;
    const info = parseScriptFile(fname, conv, ctx.emitLegacyScripts);
    if (info) {
      if (info.isInit) continue;
      const child = newNode(info.name, info.className, [...path, info.name]);
      if (info.runContext) child.runContext = info.runContext;
      child.source = readFileSync(abs, "utf8");
      child.filePaths.push(rel);
      const metaName = fname.replace(/(\.(server|client|plugin|local|legacy))?\.(luau|lua)$/, ".meta.json");
      const metaAbs = join(absDir, metaName);
      if (metaName !== fname && existsSync(metaAbs)) applyMeta(child, metaAbs, ctx, false);
      addChild(child, rel);
      continue;
    }
    if (fname.endsWith(".meta.json")) {
      const stem = fname.slice(0, -".meta.json".length);
      const hasTarget = entries.some((o) => o.name !== fname && (o.name.startsWith(stem + ".") || o.name === stem));
      if (!hasTarget) ctx.issues.push({ severity: "warning", code: "orphan-meta", message: `No file or folder named "${stem}" for this meta file`, file: rel });
      continue;
    }
    if (conv === "script-sync") {
      ctx.issues.push({ severity: "warning", code: "script-sync-non-script", message: `Script Sync ignores non-script files`, file: rel });
      continue;
    }
    if (fname.endsWith(".model.json")) {
      const nm = fname.slice(0, -".model.json".length);
      const model = readJson(abs, ctx.issues, rel);
      const child = model === undefined ? undefined : modelToNode(model, nm, path, rel, ctx);
      if (child) {
        child.filePaths.push(rel);
        addChild(child, rel);
      }
      continue;
    }
    if (fname.endsWith(".project.json")) {
      ctx.issues.push({ severity: "warning", code: "nested-project", message: `Nested project files are not supported by RGblox (Rojo supports them)`, file: rel });
      continue;
    }
    if (fname.endsWith(".txt")) {
      const nm = fname.slice(0, -4);
      const child = newNode(nm, "StringValue", [...path, nm]);
      child.properties.Value = readFileSync(abs, "utf8");
      child.filePaths.push(rel);
      const metaAbs = join(absDir, `${nm}.meta.json`);
      if (existsSync(metaAbs)) applyMeta(child, metaAbs, ctx, false);
      addChild(child, rel);
      continue;
    }
    if (fname.endsWith(".json") || UNSUPPORTED_EXT.some((x) => fname.endsWith(x))) {
      ctx.issues.push({ severity: "warning", code: "unsupported-file", message: `Not supported by RGblox native sync (Rojo handles it); ignored`, file: rel });
      continue;
    }
    ctx.issues.push({ severity: "warning", code: "unknown-file", message: `Ignored: not a Roblox source file`, file: rel });
  }
  return node;
}

function markSync(node: InstanceNode): void {
  node.scriptSyncOwned = true;
  for (const c of node.children) markSync(c);
}

function isIgnored(ctx: BuildCtx, abs: string): boolean {
  const rel = relPath(ctx, abs);
  const base = rel.split("/").pop() ?? rel;
  if (base.startsWith(".")) return true;
  return ctx.ignoreGlobs.some((re) => re.test(rel));
}

function buildTreeNode(
  spec: Record<string, unknown>,
  name: string,
  parentPath: string[],
  ctx: BuildCtx,
  projectRel: string,
  isRoot: boolean,
): InstanceNode | undefined {
  const path = isRoot ? [] : [...parentPath, name];
  let node: InstanceNode;
  const $path = spec.$path;
  if ($path !== undefined) {
    const p = typeof $path === "string" ? $path : isPlainObject($path) && typeof $path.optional === "string" ? $path.optional : undefined;
    if (p === undefined || p.includes("..") || p.startsWith("/") || p.startsWith("\\") || /^[a-zA-Z]:/.test(p)) {
      ctx.issues.push({ severity: "error", code: "path-invalid", message: `"$path" of "${name}" must be a relative path inside the project`, file: projectRel });
      return undefined;
    }
    const rootAbs = resolve(ctx.root);
    const abs = resolve(rootAbs, p);
    if (abs !== rootAbs && !abs.startsWith(rootAbs + sep)) {
      ctx.issues.push({ severity: "error", code: "path-invalid", message: `"$path" of "${name}" must be a relative path inside the project`, file: projectRel });
      return undefined;
    }
    if (!existsSync(abs)) {
      if (isPlainObject($path)) return undefined; // optional path
      ctx.issues.push({ severity: "error", code: "path-missing", message: `"$path" ${p} of "${name}" does not exist`, file: projectRel });
      return undefined;
    }
    if (statSync(abs).isDirectory()) {
      node = buildDir(abs, name, parentPath, ctx, "rojo");
      node.path = path;
      reroot(node, path);
    } else {
      const fname = abs.split(sep).pop()!;
      const info = parseScriptFile(fname, "rojo", ctx.emitLegacyScripts);
      if (info) {
        node = newNode(name, info.className, path);
        if (info.runContext) node.runContext = info.runContext;
        node.source = readFileSync(abs, "utf8");
        node.filePaths.push(relPath(ctx, abs));
      } else if (fname.endsWith(".model.json")) {
        const model = readJson(abs, ctx.issues, relPath(ctx, abs));
        const m = model === undefined ? undefined : modelToNode(model, name, parentPath, relPath(ctx, abs), ctx);
        if (!m) return undefined;
        node = m;
        node.filePaths.push(relPath(ctx, abs));
      } else if (fname.endsWith(".txt")) {
        node = newNode(name, "StringValue", path);
        node.properties.Value = readFileSync(abs, "utf8");
        node.filePaths.push(relPath(ctx, abs));
      } else {
        ctx.issues.push({ severity: "warning", code: "unsupported-file", message: `"$path" file type not supported by RGblox native sync`, file: relPath(ctx, abs) });
        return undefined;
      }
    }
  } else {
    const cls = typeof spec.$className === "string" ? spec.$className : undefined;
    if (!cls) {
      ctx.issues.push({ severity: "error", code: "classname-missing", message: `"${name}" needs "$className" or "$path"`, file: projectRel });
      return undefined;
    }
    node = newNode(name, cls, path);
  }
  if (typeof spec.$className === "string" && $path !== undefined && node.className === "Folder") node.className = spec.$className;
  if (isPlainObject(spec.$properties)) Object.assign(node.properties, spec.$properties);
  if (isPlainObject(spec.$attributes)) Object.assign(node.attributes, spec.$attributes);
  if (typeof spec.$ignoreUnknownInstances === "boolean") node.ignoreUnknownInstances = spec.$ignoreUnknownInstances;
  else if ($path === undefined) node.ignoreUnknownInstances = true; // Rojo default for non-$path nodes
  node.isService = (parentPath.length === 0 && !isRoot) || SINGLETON_CLASSES.has(node.className);
  if (isRoot) node.filePaths.unshift(projectRel);

  const existing = new Set(node.children.map((c) => c.name));
  for (const key of Object.keys(spec).sort()) {
    if (key.startsWith("$")) continue;
    const childSpec = spec[key];
    if (!isPlainObject(childSpec)) {
      ctx.issues.push({ severity: "error", code: "tree-shape", message: `"${key}" must be an object`, file: projectRel });
      continue;
    }
    if (existing.has(key)) {
      ctx.issues.push({ severity: "error", code: "duplicate-name", message: `"${key}" is defined both in the tree and on disk`, file: projectRel });
      continue;
    }
    const child = buildTreeNode(childSpec, key, path, ctx, projectRel, false);
    if (child) node.children.push(child);
  }
  return node;
}

function reroot(node: InstanceNode, path: string[]): void {
  node.path = path;
  for (const c of node.children) reroot(c, [...path, c.name]);
}

export function detectMode(config: RgbloxConfig, hasConfigFile: boolean): { mode: Mode; modeSource: "config" | "detected" } {
  if (config.mode) return { mode: config.mode, modeSource: "config" };
  if (config.scriptSync?.roots?.length) return { mode: "script-sync", modeSource: "detected" };
  return { mode: hasConfigFile ? "native" : "rojo", modeSource: "detected" };
}

export function loadProject(dir: string): LoadedProject {
  const root = resolveProjectRoot(dir);
  const issues: ProjectIssue[] = [];
  const { config, hasConfigFile } = loadConfig(root, issues);
  const { mode, modeSource } = detectMode(config, hasConfigFile);
  const projectFile = join(root, config.project);
  const projectRel = config.project;
  let projectJson: unknown;
  if (existsSync(projectFile)) projectJson = readJson(projectFile, issues, projectRel);
  else issues.push({ severity: "error", code: "project-missing", message: `Project file ${projectRel} not found`, file: projectRel });

  const spec = isPlainObject(projectJson) ? projectJson : {};
  for (const key of Object.keys(spec)) {
    if (!ROJO_TOP_KEYS.has(key)) issues.push({ severity: "warning", code: "project-unknown-key", message: `Unknown top-level key "${key}"`, file: projectRel });
  }
  const emitLegacyScripts = spec.emitLegacyScripts === undefined ? true : spec.emitLegacyScripts === true;
  const ctx: BuildCtx = {
    root,
    issues,
    emitLegacyScripts,
    scriptSyncDirs: new Map(),
    ignoreGlobs: Array.isArray(spec.globIgnorePaths) ? (spec.globIgnorePaths as unknown[]).filter((g): g is string => typeof g === "string").map(globToRegExp) : [],
  };
  if (mode === "script-sync") {
    for (const r of config.scriptSync?.roots ?? []) {
      if (typeof r?.path !== "string" || r.path.includes("..")) continue;
      ctx.scriptSyncDirs.set(resolve(root, r.path), r.instance);
    }
  }
  let tree: InstanceNode | undefined;
  const treeSpec = spec.tree;
  if (isPlainObject(treeSpec)) {
    if (treeSpec.$className !== "DataModel" && projectJson !== undefined) {
      issues.push({ severity: "warning", code: "tree-not-datamodel", message: `RGblox syncs places; the tree root should be "$className": "DataModel"`, file: projectRel });
    }
    tree = buildTreeNode(treeSpec, typeof spec.name === "string" ? spec.name : "Game", [], ctx, projectRel, true);
  } else if (projectJson !== undefined) {
    issues.push({ severity: "error", code: "tree-missing", message: `Project file has no "tree" object`, file: projectRel });
  }
  if (!tree) tree = newNode(typeof spec.name === "string" ? spec.name : "Game", "DataModel", []);
  tree.className = "DataModel";

  if (mode === "script-sync") {
    // Script Sync roots map instance paths to dirs outside the Rojo tree; attach them.
    for (const r of config.scriptSync?.roots ?? []) {
      const abs = resolve(root, r.path);
      if (!existsSync(abs)) {
        issues.push({ severity: "error", code: "script-sync-root-missing", message: `Script Sync root ${r.path} does not exist`, file: CONFIG_FILE });
        continue;
      }
      const segs = r.instance.replace(/^game\./, "").split(".");
      if (segs.length < 2) {
        issues.push({ severity: "error", code: "script-sync-root", message: `Script Sync root instance must be below a service, e.g. ServerScriptService.Server`, file: CONFIG_FILE });
        continue;
      }
      let parent = tree;
      for (const seg of segs.slice(0, -1)) {
        let next = parent.children.find((c) => c.name === seg);
        if (!next) {
          next = newNode(seg, parent === tree ? seg : "Folder", [...parent.path, seg]);
          next.isService = parent === tree;
          next.ignoreUnknownInstances = true;
          parent.children.push(next);
        }
        parent = next;
      }
      const leaf = segs[segs.length - 1]!;
      if (parent.children.some((c) => c.name === leaf)) {
        issues.push({ severity: "error", code: "script-sync-overlap", message: `Script Sync root ${r.instance} is also defined in the project tree`, file: CONFIG_FILE });
        continue;
      }
      const node = buildDir(abs, leaf, parent.path, { ...ctx, scriptSyncDirs: new Map([[abs, r.instance]]) }, "script-sync");
      reroot(node, [...parent.path, leaf]);
      markSync(node);
      parent.children.push(node);
    }
  }

  return {
    root,
    mode,
    modeSource,
    config,
    hasConfigFile,
    projectFile: projectRel,
    projectName: typeof spec.name === "string" ? spec.name : "Game",
    emitLegacyScripts,
    tree,
    issues,
  };
}

export function walk(node: InstanceNode, fn: (n: InstanceNode, depth: number) => void, depth = 0): void {
  fn(node, depth);
  for (const c of node.children) walk(c, fn, depth + 1);
}

export function countNodes(tree: InstanceNode): { total: number; scripts: number; byClass: Record<string, number> } {
  let total = 0;
  let scripts = 0;
  const byClass: Record<string, number> = {};
  walk(tree, (n) => {
    if (n.path.length === 0) return;
    total++;
    if (n.source !== undefined) scripts++;
    byClass[n.className] = (byClass[n.className] ?? 0) + 1;
  });
  return { total, scripts, byClass };
}
