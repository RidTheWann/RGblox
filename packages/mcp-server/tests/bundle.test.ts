import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { cleanup, copyFixture, luneBin, mockServer, pkgRoot } from "./helpers.ts";

const pluginDir = join(pkgRoot, "..", "..", "plugins", "rgblox");
const dist = join(pluginDir, "dist");
const serverBundle = join(dist, "rgblox-mcp.mjs");
const hooksBundle = join(dist, "rgblox-hooks.mjs");

describe("committed bundles", { skip: existsSync(serverBundle) ? false : "run npm run build first" }, () => {
  it("the MCP server bundle speaks MCP over stdio and exposes the 21 tools", async () => {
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
        [
          "anim_build",
          "compact_prompt",
          "gui_build",
          "model_build",
          "project_inspect",
          "project_validate",
          "rgblox_status",
          "rojo_build",
          "sfx_build",
          "skill_load",
          "snapshot_create",
          "snapshot_restore",
          "sourcemap_generate",
          "studio_diff",
          "studio_pull",
          "studio_push",
          "studio_selftest",
          "verify_playtest",
          "verify_static",
          "vfx_build",
          "world_build",
        ],
      );
      assert.ok(tools.length <= 21);
      const sfxPresets = await client.callTool({ name: "sfx_build", arguments: { mode: "presets" } });
      assert.match((sfxPresets.content as Array<{ text: string }>)[0]!.text, /^SFX presets: 50 presets, 13 packs, 11 client sounds, 17 QA rules\./);
      const sfxDry = await client.callTool({ name: "sfx_build", arguments: { pack: "pickups" } });
      assert.match((sfxDry.content as Array<{ text: string }>)[0]!.text, /^Dry run SFX kit Game: 8 cue\(s\), QA A/);
      const inspect = await client.callTool({ name: "project_inspect", arguments: {} });
      const text = (inspect.content as Array<{ text: string }>)[0]!.text;
      assert.match(text, /^native project "NativeBasic"/);
      const presets = await client.callTool({ name: "model_build", arguments: { mode: "presets" } });
      assert.match((presets.content as Array<{ text: string }>)[0]!.text, /3D presets:/);
      const modelDry = await client.callTool({
        name: "model_build",
        arguments: {
          blueprint: {
            name: "Crate",
            parts: [{ kind: "part", name: "Body", size: [4, 4, 4], color: "wood", material: "WoodPlanks" }],
          },
        },
      });
      assert.match((modelDry.content as Array<{ text: string }>)[0]!.text, /Dry run 3D model \(model\.json\): 1 part/);
      const modelLuau = await client.callTool({
        name: "model_build",
        arguments: { template: "anime-shrine", style: "anime", format: "luau" },
      });
      const modelLuauText = (modelLuau.content as Array<{ text: string }>)[0]!.text;
      assert.match(modelLuauText, /Dry run 3D model \(luau\):/);
      // Dry runs report the builder's length, not its source (ADR-045).
      assert.match(modelLuauText, /"luau_lines":\d+/);
      assert.doesNotMatch(modelLuauText, /--!strict\\n/);
      const modelWrite = await client.callTool({
        name: "model_build",
        arguments: {
          write: true,
          output: "src/workspace/Crate.model.json",
          blueprint: {
            name: "Crate",
            parts: [{ kind: "part", name: "Body", size: [4, 4, 4], color: "wood", material: "WoodPlanks" }],
          },
        },
      });
      assert.match((modelWrite.content as Array<{ text: string }>)[0]!.text, /Wrote src\/workspace\/Crate\.model\.json/);
      const modelQa = await client.callTool({
        name: "model_build",
        arguments: { mode: "inspect", file: "src/workspace/Crate.model.json" },
      });
      assert.match((modelQa.content as Array<{ text: string }>)[0]!.text, /QA src\/workspace\/Crate\.model\.json: 1 part/);
      const guiPresets = await client.callTool({ name: "gui_build", arguments: { mode: "presets" } });
      assert.match((guiPresets.content as Array<{ text: string }>)[0]!.text, /GUI presets: 10 themes, 10 styles, 12 palettes, 17 templates, 19 node kinds, 21 QA rules/);
      const guiDry = await client.callTool({
        name: "gui_build",
        arguments: { template: "shop", theme: "cyberpunk", emit_controller: true },
      });
      assert.match((guiDry.content as Array<{ text: string }>)[0]!.text, /Dry run GUI \(cyberpunk, model\.json\): grade A/);
      const guiLuau = await client.callTool({
        name: "gui_build",
        arguments: { template: "gacha-summon", theme: "glam", format: "luau" },
      });
      const guiLuauText = (guiLuau.content as Array<{ text: string }>)[0]!.text;
      assert.match(guiLuauText, /Dry run GUI \(glam, luau\): grade A/);
      assert.match(guiLuauText, /"luau_lines":\d+/);
      assert.doesNotMatch(guiLuauText, /--!strict\\n/);
      const guiWrite = await client.callTool({
        name: "gui_build",
        arguments: {
          template: "shop",
          theme: "cyberpunk",
          write: true,
          output: "src/gui/ShopGui.model.json",
          emit_controller: true,
          controller_output: "src/gui/ShopGuiController.client.luau",
        },
      });
      assert.match((guiWrite.content as Array<{ text: string }>)[0]!.text, /Wrote src\/gui\/ShopGui\.model\.json and src\/gui\/ShopGuiController\.client\.luau/);
      const guiQa = await client.callTool({
        name: "gui_build",
        arguments: { mode: "inspect", file: "src/gui/ShopGui.model.json" },
      });
      assert.match((guiQa.content as Array<{ text: string }>)[0]!.text, /GUI QA src\/gui\/ShopGui\.model\.json: grade A/);
      const skillsList = await client.callTool({ name: "skill_load", arguments: {} });
      assert.match((skillsList.content as Array<{ text: string }>)[0]!.text, /skill\(s\)/);
      const loaded = await client.callTool({ name: "skill_load", arguments: { name: "token-saver" } });
      assert.match((loaded.content as Array<{ text: string }>)[0]!.text, /Loaded token-saver/);
      const compiled = await client.callTool({ name: "compact_prompt", arguments: { input: "c: ping" } });
      assert.match((compiled.content as Array<{ text: string }>)[0]!.text, /^Compiled code \(luau\)\./);
      const stripped = await client.callTool({
        name: "compact_prompt",
        arguments: { mode: "strip", input: "Sure, here is the code:\n```luau\nreturn 1\n```\nHope this helps!" },
      });
      assert.match((stripped.content as Array<{ text: string }>)[0]!.text, /1 block\(s\)/);
      const worldPresets = await client.callTool({ name: "world_build", arguments: { mode: "presets" } });
      assert.match((worldPresets.content as Array<{ text: string }>)[0]!.text, /World presets: 10 biomes, 11 lighting moods, 21 3D node kinds/);
      const worldLighting = await client.callTool({
        name: "world_build",
        arguments: { mode: "lighting", lighting: "cyberpunk-night" },
      });
      const worldLightingText = (worldLighting.content as Array<{ text: string }>)[0]!.text;
      assert.match(worldLightingText, /Dry run lighting rig \(cyberpunk-night, LightingStyle Realistic\):/);
      assert.match(worldLightingText, /"luau_lines":\d+/);
      // The applier it writes sets LightingStyle, never the deprecated Technology.
      const lightingWrite = await client.callTool({ name: "world_build", arguments: { mode: "lighting", lighting: "cyberpunk-night", write: true } });
      const applierFile = join(dir, JSON.parse((lightingWrite.content as Array<{ text: string }>)[0]!.text.split("\n")[1]!).file as string);
      const applier = readFileSync(applierFile, "utf8");
      rmSync(applierFile); // the push below counts the project's files
      assert.match(applier, /^--!strict/);
      assert.match(applier, /Enum\.LightingStyle\.Realistic/);
      assert.doesNotMatch(applier, /Technology/);
      const worldDry = await client.callTool({
        name: "world_build",
        arguments: { biome: "tropical-island", format: "luau", emit_terrain: true },
      });
      const worldDryText = (worldDry.content as Array<{ text: string }>)[0]!.text;
      assert.match(worldDryText, /Dry run world \(tropical-island, golden-hour, luau\): grade A/);
      assert.match(worldDryText, /"luau_lines":\d+,"terrain_lines":\d+/);
      assert.doesNotMatch(worldDryText, /--!strict\\n/);
      const worldWrite = await client.callTool({
        name: "world_build",
        arguments: {
          biome: "tactical-arena",
          write: true,
          output: "src/worlds/Arena.model.json",
          emit_terrain: true,
          terrain_output: "src/worlds/ArenaTerrain.luau",
        },
      });
      assert.match((worldWrite.content as Array<{ text: string }>)[0]!.text, /Wrote src\/worlds\/Arena\.model\.json, src\/worlds\/ArenaTerrain\.luau/);
      const worldQa = await client.callTool({
        name: "world_build",
        arguments: { mode: "inspect", file: "src/worlds/Arena.model.json" },
      });
      assert.match((worldQa.content as Array<{ text: string }>)[0]!.text, /World QA src\/worlds\/Arena\.model\.json: grade A/);
      if (lune) {
        const diff = await client.callTool({ name: "studio_diff", arguments: {} });
        const diffText = (diff.content as Array<{ text: string }>)[0]!.text;
        assert.match(diffText, /9 create/);
        assert.match(diffText, /game\.Workspace\.Map\.Crate\.Body/);
      }
      const animPresets = await client.callTool({ name: "anim_build", arguments: { mode: "presets" } });
      assert.match((animPresets.content as Array<{ text: string }>)[0]!.text, /Animation presets: 38 generators, 9 packs/);
      const animWrite = await client.callTool({ name: "anim_build", arguments: { generator: "slap", style: "snappy", write: true } });
      assert.match((animWrite.content as Array<{ text: string }>)[0]!.text, /Wrote src\/shared\/Animations\/Slap\.model\.json \(1 clip\(s\), lowest QA 100\/100/);
      const vfxWrite = await client.callTool({ name: "vfx_build", arguments: { preset: "slap-impact", write: true } });
      assert.match((vfxWrite.content as Array<{ text: string }>)[0]!.text, /Wrote src\/shared\/VFX\/SlapImpact\.model\.json .* src\/shared\/RGblox\/VfxPlayer\.luau \(written\)/);
      const vfxBad = await client.callTool({ name: "vfx_build", arguments: { bundle: ["nope"] } });
      assert.equal(vfxBad.isError, true);
      assert.match((vfxBad.content as Array<{ text: string }>)[0]!.text, /unknown VFX preset nope/);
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

  it("the hooks bundle speaks Antigravity camelCase PreToolUse and PostToolUse protocols", () => {
    const risky = spawnSync(process.execPath, [hooksBundle, "pre-tool-use"], {
      input: JSON.stringify({
        hookEventName: "PreToolUse",
        toolCall: { id: "1", name: "roblox_studio_execute_luau", args: { code: "workspace.Part:Destroy()" } },
      }),
      encoding: "utf8",
    });
    assert.equal(risky.status, 0, risky.stderr);
    assert.equal(JSON.parse(risky.stdout).decision, "ask");

    const denyPublish = spawnSync(process.execPath, [hooksBundle, "pre-tool-use"], {
      input: JSON.stringify({
        hookEventName: "PreToolUse",
        toolCall: { id: "2", name: "open_cloud_invoke", args: { method: "POST", endpoint: "/universes/1/places/2/versions" } },
      }),
      encoding: "utf8",
    });
    assert.equal(denyPublish.status, 0, denyPublish.stderr);
    assert.equal(JSON.parse(denyPublish.stdout).decision, "deny");

    const harmless = spawnSync(process.execPath, [hooksBundle, "pre-tool-use"], {
      input: JSON.stringify({
        hookEventName: "PreToolUse",
        toolCall: { id: "3", name: "roblox_studio_execute_luau", args: { code: "return #workspace:GetChildren()" } },
      }),
      encoding: "utf8",
    });
    assert.equal(harmless.status, 0, harmless.stderr);
    assert.deepEqual(JSON.parse(harmless.stdout), {});

    const badAgy = spawnSync(process.execPath, [hooksBundle, "pre-tool-use"], {
      input: '{"hookEventName":"PreToolUse",',
      encoding: "utf8",
    });
    assert.equal(badAgy.status, 0, badAgy.stderr);
    assert.equal(JSON.parse(badAgy.stdout).decision, "ask");

    const post = spawnSync(process.execPath, [hooksBundle, "post-tool-use"], {
      input: JSON.stringify({
        hookEventName: "PostToolUse",
        toolCall: { id: "4", name: "write_file", args: { Path: "README.md" } },
      }),
      encoding: "utf8",
    });
    assert.equal(post.status, 0, post.stderr);
    assert.deepEqual(JSON.parse(post.stdout), {});
  });

  /** Run the hooks bundle with only the guard-mode settings given here (none inherited from this shell). */
  function runGuard(input: string, env: Record<string, string> = {}) {
    const base: NodeJS.ProcessEnv = { ...process.env };
    delete base.CLAUDE_PLUGIN_OPTION_GUARD_MODE;
    delete base.RGBLOX_GUARD;
    const r = spawnSync(process.execPath, [hooksBundle, "pre-tool-use"], { input, encoding: "utf8", env: { ...base, ...env } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  }

  it("Claude Code hands off under bypass permissions only; auto mode still asks", () => {
    const call = (permission_mode: string, tool = "save_place", tool_input: Record<string, unknown> = {}) =>
      JSON.stringify({ hook_event_name: "PreToolUse", permission_mode, tool_name: `mcp__plugin_roblox-studio_macos__${tool}`, tool_input });
    assert.equal(runGuard(call("bypassPermissions")), "");
    const asked = JSON.parse(runGuard(call("auto"))).hookSpecificOutput;
    assert.equal(asked.permissionDecision, "ask");
    assert.match(asked.permissionDecisionReason, /except bypass permissions/);
    // No environment variable hands off Claude Code.
    for (const env of [{ RGBLOX_GUARD: "handoff" }, { CLAUDE_PLUGIN_OPTION_GUARD_MODE: "handoff" }] as Array<Record<string, string>>) {
      assert.equal(JSON.parse(runGuard(call("default"), env)).hookSpecificOutput.permissionDecision, "ask", JSON.stringify(env));
    }
    const publish = call("bypassPermissions", "open_cloud_invoke", { method: "POST", endpoint: "/universes/1/places/2/versions" });
    assert.equal(JSON.parse(runGuard(publish)).hookSpecificOutput.permissionDecision, "deny");
    const dryRun = JSON.stringify({ hook_event_name: "PreToolUse", permission_mode: "bypassPermissions", tool_name: "mcp__plugin_rgblox_rgblox__studio_push", tool_input: {} });
    assert.match(JSON.parse(runGuard(dryRun)).hookSpecificOutput.additionalContext, /handoff/);
    // Nobody reviews a bypass session, so input the guard cannot read is refused there and asked about elsewhere.
    assert.equal(JSON.parse(runGuard('{"permission_mode":"bypassPermissions","tool_name":')).hookSpecificOutput.permissionDecision, "deny");
    assert.equal(JSON.parse(runGuard('{"permission_mode":"auto","tool_name":')).hookSpecificOutput.permissionDecision, "ask");
  });

  it("notes handoff on each prompt of a bypass-permissions session, and never blocks a prompt", () => {
    const run = (input: string) => {
      const r = spawnSync(process.execPath, [hooksBundle, "user-prompt-submit"], { input, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    const out = JSON.parse(run(JSON.stringify({ hook_event_name: "UserPromptSubmit", permission_mode: "bypassPermissions", prompt: "add a sword slash" }))).hookSpecificOutput;
    assert.equal(out.hookEventName, "UserPromptSubmit");
    assert.match(out.additionalContext, /handoff/);
    assert.equal(run(JSON.stringify({ hook_event_name: "UserPromptSubmit", permission_mode: "auto", prompt: "add a sword slash" })), "");
    assert.equal(run("not json"), "");
    // A token-saver shorthand names the skill that defines it, in every permission mode (ADR-025).
    const shorthand = JSON.parse(run(JSON.stringify({ hook_event_name: "UserPromptSubmit", permission_mode: "default", prompt: "c: debounce helper" }))).hookSpecificOutput;
    assert.match(shorthand.additionalContext, /rgblox:token-saver/);
    assert.doesNotMatch(shorthand.additionalContext, /handoff/);
    // Claude Code only (Antigravity hands off through RGBLOX_GUARD and the server's instructions); fails open.
    const entry = JSON.parse(readFileSync(join(pluginDir, "hooks", "hooks.json"), "utf8")).hooks.UserPromptSubmit?.[0]?.hooks?.[0];
    assert.deepEqual(entry?.args, ["${CLAUDE_PLUGIN_ROOT}/dist/rgblox-hooks.mjs", "user-prompt-submit"]);
    assert.equal(entry?.onFailure, undefined);
    // In a game folder (the hook input's cwd) every prompt carries RGblox's reminder (ADR-043); elsewhere it does not.
    const game = mkdtempSync(join(tmpdir(), "rgblox-prompt-"));
    try {
      const at = (cwd: string, permission_mode = "default") => run(JSON.stringify({ hook_event_name: "UserPromptSubmit", permission_mode, cwd, prompt: "add a sword slash" }));
      assert.equal(at(game), "");
      writeFileSync(join(game, "rgblox.json"), "{}");
      const reminder = JSON.parse(at(game)).hookSpecificOutput;
      assert.equal(reminder.hookEventName, "UserPromptSubmit");
      assert.match(reminder.additionalContext, /RGblox reminder/);
      assert.doesNotMatch(reminder.additionalContext, /handoff/);
      assert.match(JSON.parse(at(game, "bypassPermissions")).hookSpecificOutput.additionalContext, /RGblox reminder[\s\S]*handoff/);
      assert.equal(at(join(game, "missing")), "");
      // Antigravity has no prompt hook in its hooks.json; its always-on rules carry rule 10.
      assert.equal(run(JSON.stringify({ hookEventName: "UserPromptSubmit", workspacePaths: [game], prompt: "add a sword slash" })), "");
    } finally {
      rmSync(game, { recursive: true, force: true });
    }
  });

  it("guard mode handoff in Antigravity comes from RGBLOX_GUARD", () => {
    const risky = JSON.stringify({ hookEventName: "PreToolUse", toolCall: { id: "1", name: "roblox_studio_execute_luau", args: { code: "workspace.Part:Destroy()" } } });
    assert.deepEqual(JSON.parse(runGuard(risky, { RGBLOX_GUARD: "handoff" })), {});
    assert.equal(JSON.parse(runGuard(risky)).decision, "ask");
    assert.equal(JSON.parse(runGuard('{"hookEventName":"PreToolUse",', { RGBLOX_GUARD: "handoff" })).decision, "deny");
  });

  it("the server bundle reports guard mode handoff to the model", async () => {
    const dir = copyFixture("native-basic");
    const env: Record<string, string> = { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: dir, RGBLOX_TRANSPORT: "plan-only", RGBLOX_GUARD: "handoff" };
    const client = new Client({ name: "bundle-test", version: "0" });
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverBundle], env, stderr: "pipe" }));
      assert.match(client.getInstructions() ?? "", /handoff/);
      const status = await client.callTool({ name: "rgblox_status", arguments: {} });
      assert.match((status.content as Array<{ text: string }>)[0]!.text, /guard handoff/);
    } finally {
      await client.close();
      cleanup(dir);
    }
  });

  it("the server bundle reports the installed plugin's version, so a stale copy shows (ADR-017)", async () => {
    const version = (JSON.parse(readFileSync(join(pluginDir, ".claude-plugin", "plugin.json"), "utf8")) as { version: string }).version;
    assert.match(version, /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?\+[0-9a-f]{12}$/);
    const dir = copyFixture("native-basic");
    const env: Record<string, string> = { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: dir, RGBLOX_TRANSPORT: "plan-only" };
    const client = new Client({ name: "bundle-test", version: "0" });
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverBundle], env, stderr: "pipe" }));
      assert.equal(client.getServerVersion()?.version, version);
      const status = await client.callTool({ name: "rgblox_status", arguments: {} });
      const text = (status.content as Array<{ text: string }>)[0]!.text;
      assert.ok(text.startsWith(`RGblox ${version},`), text.split("\n")[0]);
      assert.equal((JSON.parse(text.slice(text.indexOf("\n") + 1)) as { rgblox: string }).rgblox, version);
    } finally {
      await client.close();
      cleanup(dir);
    }
  });

  it("the server bundle started as Claude Code's .mcp.json starts it follows bypass permissions", async () => {
    const mcp = JSON.parse(readFileSync(join(pluginDir, ".mcp.json"), "utf8")).mcpServers.rgblox;
    assert.deepEqual(mcp.env, { RGBLOX_GUARD: "bypass" });
    // Antigravity passes the environment that starts it, so its config must not pin the guard mode.
    assert.equal(JSON.parse(readFileSync(join(pluginDir, "mcp_config.json"), "utf8")).mcpServers.rgblox.env?.RGBLOX_GUARD, undefined);
    const dir = copyFixture("native-basic");
    const env: Record<string, string> = { PATH: process.env.PATH ?? "", CLAUDE_PROJECT_DIR: dir, RGBLOX_TRANSPORT: "plan-only", ...mcp.env };
    const client = new Client({ name: "bundle-test", version: "0" });
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverBundle], env, stderr: "pipe" }));
      assert.match(client.getInstructions() ?? "", /bypass permissions/);
      const status = await client.callTool({ name: "rgblox_status", arguments: {} });
      assert.match((status.content as Array<{ text: string }>)[0]!.text, /guard bypass/);
    } finally {
      await client.close();
      cleanup(dir);
    }
  });
});
