import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const VERSION = "0.1.0-alpha.0";

/**
 * The version of the installed copy this code runs from (ADR-017): the manifest one folder above the bundle, which
 * the build stamps with a hash of the plugin's files in Claude Code's case, so a copy that missed updates shows in
 * `rgblox_status`. VERSION when no readable manifest is there (tests, sources).
 */
export function installedVersion(bundleUrl: string = import.meta.url): string {
  const root = join(dirname(fileURLToPath(bundleUrl)), "..");
  for (const rel of [".claude-plugin/plugin.json", ".antigravity-plugin/plugin.json"]) {
    try {
      const version = (JSON.parse(readFileSync(join(root, rel), "utf8")) as { version?: unknown }).version;
      if (typeof version === "string" && version) return version;
    } catch {
      // missing or unreadable: try the next manifest
    }
  }
  return VERSION;
}
