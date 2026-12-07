import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { AGY_MANIFEST, CLAUDE_MANIFEST, pluginContentHash, pluginContentVersion } from "../scripts/plugin-version.ts";
import { installedVersion, VERSION } from "../src/version.ts";
import { pkgRoot } from "./helpers.ts";

const pluginDir = join(pkgRoot, "..", "..", "plugins", "rgblox");

function manifest(dir: string, rel: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(dir, rel), "utf8")) as Record<string, unknown>;
}

/**
 * ADR-017: Claude Code keeps an installed plugin until the version in its plugin.json changes. RGblox's version never
 * changed, so `/plugin update` answered "already at the latest version" and every install kept its first copy (owner
 * report R5: the guard still asked in bypass permissions, from a copy older than ADR-012).
 */
describe("plugin version follows the plugin's content (ADR-017)", () => {
  it("the Claude Code manifest carries the content version of the plugin folder", () => {
    assert.equal(manifest(pluginDir, CLAUDE_MANIFEST).version, pluginContentVersion(pluginDir, VERSION));
  });

  it("Antigravity's manifest keeps the base version", () => {
    assert.equal(manifest(pluginDir, AGY_MANIFEST).version, VERSION);
  });

  it("any change to a plugin file gives a new version; line endings, OS junk, eval results and the version field do not", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-plugin-version-"));
    try {
      cpSync(pluginDir, dir, { recursive: true });
      const base = pluginContentHash(dir);
      assert.match(base, /^[0-9a-f]{12}$/);
      assert.equal(base, pluginContentHash(pluginDir), "a copy of the folder has the same version");

      const skill = join(dir, "skills", "push", "SKILL.md");
      const text = readFileSync(skill, "utf8");
      writeFileSync(skill, text.replace(/\n/g, "\r\n"));
      assert.equal(pluginContentHash(dir), base, "a checkout with CRLF line endings has the same version");
      writeFileSync(skill, text);

      for (const rel of [CLAUDE_MANIFEST, AGY_MANIFEST]) {
        const m = manifest(dir, rel);
        writeFileSync(join(dir, rel), JSON.stringify({ ...m, version: "9.9.9+000000000000" }, null, 2) + "\n");
      }
      assert.equal(pluginContentHash(dir), base, "stamping the version does not change the version");

      writeFileSync(join(dir, ".DS_Store"), "junk");
      mkdirSync(join(dir, "evals", "results"), { recursive: true });
      writeFileSync(join(dir, "evals", "results", "run.json"), "{}");
      writeFileSync(join(dir, "hooks", "debug.log"), "log");
      assert.equal(pluginContentHash(dir), base, "ignored files (.gitignore) do not count");

      writeFileSync(skill, text + "\nOne more line.\n");
      const changedSkill = pluginContentHash(dir);
      assert.notEqual(changedSkill, base, "a changed skill is a new version");
      writeFileSync(skill, text);

      const hooksJson = join(dir, "hooks", "hooks.json");
      const hooks = readFileSync(hooksJson, "utf8");
      writeFileSync(hooksJson, hooks.replace('"timeout": 15', '"timeout": 16'));
      assert.notEqual(pluginContentHash(dir), base, "a changed hook registration is a new version");
      writeFileSync(hooksJson, hooks);

      const m = manifest(dir, CLAUDE_MANIFEST);
      writeFileSync(join(dir, CLAUDE_MANIFEST), JSON.stringify({ ...m, description: "changed" }, null, 2) + "\n");
      assert.notEqual(pluginContentHash(dir), base, "a changed manifest field other than version is a new version");
      writeFileSync(join(dir, CLAUDE_MANIFEST), JSON.stringify(m, null, 2) + "\n");

      const icon = join(dir, "assets", "icon.png");
      const png = readFileSync(icon);
      png[png.length - 20] = png[png.length - 20]! ^ 0xff;
      writeFileSync(icon, png);
      assert.notEqual(pluginContentHash(dir), base, "a changed binary file is a new version");

      assert.equal(pluginContentVersion(pluginDir, "1.2.3"), `1.2.3+${pluginContentHash(pluginDir)}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the server reads the installed copy's version from the manifest beside its bundle", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-installed-"));
    try {
      const bundle = pathToFileURL(join(dir, "dist", "rgblox-mcp.mjs")).href;
      assert.equal(installedVersion(bundle), VERSION, "no manifest: the base version");
      mkdirSync(join(dir, ".antigravity-plugin"), { recursive: true });
      writeFileSync(join(dir, AGY_MANIFEST), JSON.stringify({ name: "rgblox", version: "0.1.0-alpha.0" }));
      assert.equal(installedVersion(bundle), "0.1.0-alpha.0", "an Antigravity copy");
      mkdirSync(join(dir, ".claude-plugin"), { recursive: true });
      writeFileSync(join(dir, CLAUDE_MANIFEST), JSON.stringify({ name: "rgblox", version: "0.1.0-alpha.0+0123456789ab" }));
      assert.equal(installedVersion(bundle), "0.1.0-alpha.0+0123456789ab", "a Claude Code copy");
      writeFileSync(join(dir, CLAUDE_MANIFEST), "{ not json");
      assert.equal(installedVersion(bundle), "0.1.0-alpha.0", "a broken manifest is skipped");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
