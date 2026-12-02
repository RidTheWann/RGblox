import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/**
 * Roblox type definitions for luau-lsp analyze. Pinned to a luau-lsp release tag so the bytes never change, and
 * checked against a sha256 recorded on 2026-11-30 (threat model T14). Download happens only when the caller opts in.
 */
export const DEFINITIONS_PIN = {
  tag: "1.70.1",
  url: "https://raw.githubusercontent.com/JohnnyMorganz/luau-lsp/1.70.1/scripts/globalTypes.d.luau",
  sha256: "2857efa8245485f8c25c19c018ee1ef9b46afab4efd2ea70fc3257cd3faf7080",
};

export function definitionsCacheDir(env: NodeJS.ProcessEnv = process.env): string {
  const pluginData = env.CLAUDE_PLUGIN_DATA ?? env.PLUGIN_DATA;
  if (pluginData) return join(pluginData, "definitions");
  return join(homedir(), ".rgblox", "definitions");
}

export interface DefinitionsResult {
  path?: string;
  source: "config" | "env" | "cache" | "downloaded" | "missing";
  note?: string;
}

export async function resolveDefinitions(opts: { projectRoot: string; configured?: string; allowDownload: boolean; env?: NodeJS.ProcessEnv }): Promise<DefinitionsResult> {
  const env = opts.env ?? process.env;
  if (opts.configured) {
    const p = resolve(opts.projectRoot, opts.configured);
    return existsSync(p) ? { path: p, source: "config" } : { source: "missing", note: `verify.definitions file not found: ${opts.configured}` };
  }
  if (env.RGBLOX_DEFINITIONS) {
    return existsSync(env.RGBLOX_DEFINITIONS) ? { path: env.RGBLOX_DEFINITIONS, source: "env" } : { source: "missing", note: "RGBLOX_DEFINITIONS points to a missing file" };
  }
  const dir = definitionsCacheDir(env);
  const cached = join(dir, `globalTypes-${DEFINITIONS_PIN.tag}.d.luau`);
  if (existsSync(cached) && sha256File(cached) === DEFINITIONS_PIN.sha256) return { path: cached, source: "cache" };
  if (!opts.allowDownload) {
    return {
      source: "missing",
      note: `Roblox type definitions not cached. Re-run verify_static with download_definitions: true (fetches ${DEFINITIONS_PIN.url}, sha256-checked), or set verify.definitions in rgblox.json.`,
    };
  }
  const res = await fetch(DEFINITIONS_PIN.url);
  if (!res.ok) return { source: "missing", note: `Download failed: HTTP ${res.status}` };
  const buf = Buffer.from(await res.arrayBuffer());
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== DEFINITIONS_PIN.sha256) return { source: "missing", note: `Checksum mismatch for downloaded definitions (got ${got}); not used` };
  mkdirSync(dir, { recursive: true });
  writeFileSync(cached, buf);
  return { path: cached, source: "downloaded" };
}

function sha256File(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}
