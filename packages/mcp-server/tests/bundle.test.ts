import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { cleanup, copyFixture, luneBin, mockServer, pkgRoot } from "./helpers.ts";

const dist = join(pkgRoot, "..", "..", "plugins", "rgblox", "dist");
const serverBundle = join(dist, "rgblox-mcp.mjs");
const hooksBundle = join(dist, "rgblox-hooks.mjs");

describe("committed bundles", { skip: existsSync(serverBundle) ? false : "run npm run build first" }, () => {
  it("the MCP server bundle speaks MCP over stdio and exposes the 13 tools", async () => {
    const dir = copyFixture("native-basic");
    const state = mkdtempSync(join(tmpdir(), "rgblox-bundle-"));
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? "",
      CLAUDE_PROJECT_DIR: dir,
      RGBLOX_STUDIO_COMMAND: JSON.stringify([process.execPath, mockServer]),
      MOCK_STUDIO_DIR: state,
    };
    const lune = luneBin();
    if (lune) env.MOCK_STUDIO_LUNE = lune;
    const transport = new StdioClientTransport({ command: process.execPath, args: [serverBundle], env, stderr: "pipe" });
    const client = new Client({ name: "bundle-test", version: "0" });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.deepEqual(
        tools.map((t) => t.name).sort(),
        ["project_inspect", "project_validate", "rgblox_status", "rojo_build", "snapshot_create", "snapshot_restore", "sourcemap_generate", "studio_diff", "studio_pull", "studio_push", "studio_selftest", "verify_playtest", "verify_static"],
      );
      assert.ok(tools.length <= 15);
      const inspect = await client.callTool({ name: "project_inspect", arguments: {} });
      const text = (inspect.content as Array<{ text: string }>)[0]!.text;
      assert.match(text, /^native project "NativeBasic"/);
      if (lune) {
        const diff = await client.callTool({ name: "studio_diff", arguments: {} });
        assert.match((diff.content as Array<{ text: string }>)[0]!.text, /7 create/);
      }
      const instructions = client.getInstructions() ?? "";
      assert.match(instructions, /Never publish/);
    } finally {
      await client.close();
      cleanup(dir);
      rmSync(state, { recursive: true, force: true });
    }
  });

  it("the hooks bundle answers the guard protocol", () => {
    const r = spawnSync(process.execPath, [hooksBundle, "pre-tool-use"], {
      input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "mcp__plugin_roblox-studio_macos__save_place", tool_input: { studio_id: "x" } }),
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.hookSpecificOutput.permissionDecision, "ask");
  });

  it("the guard asks (never passes silently) on unreadable input", () => {
    const r = spawnSync(process.execPath, [hooksBundle, "pre-tool-use"], { input: "not json", encoding: "utf8" });
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, "ask");
  });
});
