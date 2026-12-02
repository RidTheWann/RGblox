import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { loadProject } from "../project/load.ts";
import type { LoadedProject } from "../project/types.ts";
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

export interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

/** One summary line, then compact JSON (token-lean; ADR-002). */
export function ok(summary: string, data: Record<string, unknown>): ToolResult {
  return { content: [{ type: "text", text: `${summary}\n${JSON.stringify(data)}` }] };
}

export function fail(message: string, data: Record<string, unknown> = {}): ToolResult {
  return { isError: true, content: [{ type: "text", text: `${message}${Object.keys(data).length ? "\n" + JSON.stringify(data) : ""}` }] };
}
