import { existsSync } from "node:fs";
import { basename, isAbsolute, posix, resolve } from "node:path";
import { loadProject, walk } from "../project/load.ts";
import { displayPath, type InstanceNode, type LoadedProject } from "../project/types.ts";
import { createTransport, StudioSession } from "../transport/session.ts";

export interface ToolContext {
  baseDir: string;
  session(): StudioSession;
  env: NodeJS.ProcessEnv;
}

export function defaultContext(env: NodeJS.ProcessEnv = process.env): ToolContext {
  let s: StudioSession | undefined;
  return {
    baseDir: env.CLAUDE_PROJECT_DIR ?? process.cwd(),
    env,
    session() {
      s ??= new StudioSession(createTransport(env));
      return s;
    },
  };
}

export function projectDir(ctx: ToolContext, dir: string | undefined): string {
  const d = dir ? (isAbsolute(dir) ? dir : resolve(ctx.baseDir, dir)) : ctx.baseDir;
  if (!existsSync(d)) throw new Error(`project_dir not found: ${d}`);
  return d;
}

export function openProject(ctx: ToolContext, dir: string | undefined): LoadedProject {
  return loadProject(projectDir(ctx, dir));
}

/**
 * Where a file a builder just wrote lands in Studio. `studio_push` (native or Rojo-shaped mapping) or Studio's Script
 * Sync carries it to that DataModel path; a file no project mapping covers never reaches Studio, so the reply says how
 * to map it. `expect` names the service a `.model.json` must sit in to work (ScreenGuis render only from StarterGui).
 */
export function studioLanding(root: string, relFile: string, expect?: "StarterGui" | "Workspace"): { data: Record<string, unknown>; note: string } {
  const p = loadProject(root);
  let hit: InstanceNode | undefined;
  walk(p.tree, (n) => {
    if (!hit && n.filePaths.includes(relFile)) hit = n;
  });
  if (!hit) {
    const dir = posix.dirname(relFile);
    const entry =
      expect === "StarterGui"
        ? `"StarterGui": { "$className": "StarterGui", "$ignoreUnknownInstances": true, "$path": { "optional": "${dir}" } }`
        : expect === "Workspace"
          ? `"Workspace": { "$className": "Workspace", "Map": { "$path": { "optional": "${dir}" } } }`
          : `a "$path" entry for ${dir} (or a parent folder)`;
    return {
      data: { studio_path: null, not_mapped: `${basename(p.projectFile)} maps no folder above ${relFile}, so studio_push will not carry it to Studio. Add ${entry} to its tree, or write under a mapped folder.` },
      note: " Not mapped: studio_push will skip it (see not_mapped).",
    };
  }
  const node = hit as InstanceNode;
  const where = displayPath(node.path);
  const data: Record<string, unknown> = { studio_path: where };
  if (expect === "StarterGui" && node.path[0] !== "StarterGui") data.warning = `ScreenGuis render only from StarterGui; ${where} will not show on screen`;
  return { data, note: node.scriptSyncOwned ? ` Studio Script Sync carries it to ${where}.` : ` studio_push carries it to ${where}.` };
}

export interface ToolResult {
  [key: string]: unknown;
  /** The summary text first; a preview may add images after it. */
  content: [{ type: "text"; text: string }, ...Array<{ type: "image"; data: string; mimeType: string }>];
  isError?: boolean;
}

/** One summary line, then compact JSON (token-lean; ADR-002). */
export function ok(summary: string, data: Record<string, unknown>): ToolResult {
  return { content: [{ type: "text", text: `${summary}\n${JSON.stringify(data)}` }] };
}

export function fail(message: string, data: Record<string, unknown> = {}): ToolResult {
  return { isError: true, content: [{ type: "text", text: `${message}${Object.keys(data).length ? "\n" + JSON.stringify(data) : ""}` }] };
}
