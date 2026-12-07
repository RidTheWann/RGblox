/**
 * The plugin's version for Claude Code: the base version plus a hash of every file of the plugin folder (ADR-017).
 *
 * Claude Code keeps an installed plugin until the `version` in its `.claude-plugin/plugin.json` changes: an update that
 * finds the same version answers "already at the latest version" and keeps the copy it has. A version that never
 * changes therefore keeps every install at its first copy. `npm run build` stamps this version into the Claude Code
 * manifest; `npm run check-bundle` and `scripts/check-plugin.mjs` fail while it is stale. The hash ignores the version
 * fields themselves, line endings (a Windows checkout gives the same version) and files `.gitignore` keeps out of the
 * folder.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const CLAUDE_MANIFEST = ".claude-plugin/plugin.json";
export const AGY_MANIFEST = ".antigravity-plugin/plugin.json";
const MANIFESTS = new Set([CLAUDE_MANIFEST, AGY_MANIFEST]);

// What .gitignore keeps out of the plugin folder: eval runs, logs, OS files and local tool state.
const SKIP_DIRS = new Set([".git", "node_modules", ".rgblox"]);
const SKIP_FILES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);
const SKIP_PREFIXES = ["evals/results/"];

/** The plugin's files as sorted POSIX paths relative to `dir`. */
export function pluginFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !SKIP_PREFIXES.some((p) => `${path}/`.startsWith(p))) walk(path);
      } else if (e.isFile() && !SKIP_FILES.has(e.name) && !e.name.endsWith(".log")) {
        out.push(path);
      }
    }
  };
  walk("");
  return out.sort();
}

/** File bytes as they count: manifests without `version`, text with LF line endings, binaries as they are. */
function counted(rel: string, bytes: Buffer): Buffer {
  if (MANIFESTS.has(rel)) {
    const { version: _version, ...rest } = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>;
    return Buffer.from(JSON.stringify(rest), "utf8");
  }
  if (bytes.subarray(0, 8000).includes(0)) return bytes;
  return Buffer.from(bytes.toString("latin1").replace(/\r\n/g, "\n"), "latin1");
}

/** 12 hex digits of a SHA-256 over every counted file's path and content. */
export function pluginContentHash(dir: string): string {
  const all = createHash("sha256");
  for (const rel of pluginFiles(dir)) {
    const file = createHash("sha256").update(counted(rel, readFileSync(join(dir, rel)))).digest("hex");
    all.update(`${rel}\0${file}\n`);
  }
  return all.digest("hex").slice(0, 12);
}

/** `<base>+<hash>`: semver build metadata, which `claude plugin validate --strict` accepts. */
export function pluginContentVersion(dir: string, base: string): string {
  return `${base}+${pluginContentHash(dir)}`;
}

/** Write `version` into the manifest at `rel` when it differs. Returns whether the file changed. */
export function stampVersion(dir: string, rel: string, version: string): boolean {
  const file = join(dir, rel);
  const manifest = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  if (manifest.version === version) return false;
  manifest.version = version;
  writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
  return true;
}
