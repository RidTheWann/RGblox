import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, posix, relative, resolve, sep } from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { compileShorthand, stripProse } from "../core/compact.ts";
import { analyzeGui, compileGui, GUI_NODE_KINDS, GUI_TEMPLATES, GUI_THEMES, RARITY_COLORS, VIEWPORT_PRESETS, type GuiBlueprint } from "../core/gui.ts";
import { analyzeModel3d, COLOR_PRESETS, compileModel3d, MATERIAL_PRESETS, R15_SCALE_REFERENCE, type Model3dBlueprint, type RojoModelNode } from "../core/model3d.ts";
import { runSelftest } from "../core/selftest.ts";
import { listSnapshots } from "../core/snapshot.ts";
import { readState } from "../core/state.ts";
import { countNodes, resolveProjectRoot, walk } from "../project/load.ts";
import { unrepresentableName } from "../project/naming.ts";
import { buildSourcemap } from "../project/sourcemap.ts";
import { displayPath, type LoadedProject } from "../project/types.ts";
import { PlanOnlyRequired, StudioUnavailable } from "../transport/types.ts";
import { TargetAmbiguous } from "../transport/session.ts";
import { run, which } from "../util/exec.ts";
import { prettyJson } from "../util/json.ts";
import { VERSION } from "../version.ts";
import { ALL_STEPS, runLadder, type StepName } from "../verify/ladder.ts";
import { listScenarios, runScenario } from "../verify/playtest.ts";
import { fail, ok, openProject, projectDir, type ToolContext, type ToolResult } from "./context.ts";
import { listSkills, loadSkillDoc, resolveSkillsDir } from "./skills.ts";
import { snapshotCreate, snapshotRestore, studioDiff, studioPull, studioPush } from "./studio.ts";

const projectDirArg = z.string().optional().describe("Game folder (default: cwd).");
const studioIdArg = z.string().optional().describe("Studio id from rgblox_status (needed if multiple Studios open).");
const liveStateArg = z.string().optional().describe("Plan-only: raw execute_luau probe output.");

async function guarded(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof PlanOnlyRequired) {
      return ok("Plan-only mode: this step needs a Studio call RGblox cannot make itself.", { needs_studio_call: { tool: e.tool, arguments: e.args } });
    }
    if (e instanceof TargetAmbiguous) return fail(e.message, { studios: e.studios });
    if (e instanceof StudioUnavailable) return fail(`${e.message}\nHint: ${e.hint}`);
    return fail(`Error: ${(e as Error).message}`);
  }
}

export function registerTools(server: McpServer, ctx: ToolContext): string[] {
  const names: string[] = [];
  interface ToolConfig {
    description: string;
    inputSchema: Record<string, z.ZodType>;
    annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  }
  const reg = (name: string, config: ToolConfig, handler: (args: Record<string, unknown>) => Promise<ToolResult>): void => {
    names.push(name);
    (server.registerTool as unknown as (n: string, c: ToolConfig, h: (args: Record<string, unknown>) => Promise<ToolResult>) => void).call(
      server,
      name,
      config,
      async (args: Record<string, unknown>) => guarded(() => handler(args)),
    );
  };

  reg(
    "rgblox_status",
    {
      description: "Connection, open Studios, target, tool drift, project mode, snapshots. Read-only.",
      inputSchema: { project_dir: projectDirArg, studio_id: studioIdArg },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const out: Record<string, unknown> = { rgblox: VERSION, node: process.version };
      const session = ctx.session();
      out.transport = session.transport.describe();
      let summary = `RGblox ${VERSION}, transport ${session.transport.kind}`;
      let loadedProject: LoadedProject | undefined;
      try {
        const root = resolveProjectRoot(projectDir(ctx, a.project_dir as string | undefined));
        const p = openProject(ctx, root);
        loadedProject = p;
        const counts = countNodes(p.tree);
        out.project = { root, mode: p.mode, mode_source: p.modeSource, project_file: p.projectFile, emit_legacy_scripts: p.emitLegacyScripts, instances: counts.total, scripts: counts.scripts, errors: p.issues.filter((i) => i.severity === "error").length, warnings: p.issues.filter((i) => i.severity === "warning").length };
        const st = readState(root);
        out.last_push = Object.fromEntries(Object.entries(st.places).map(([k, v]) => [k, { at: v.updatedAt, plan: v.lastPlan ?? null, managed: Object.keys(v.nodes).length }]));
        out.snapshots = listSnapshots(root).slice(0, 5);
        summary += `, project mode ${p.mode}`;
      } catch (e) {
        out.project = { error: (e as Error).message };
      }
      if (!session.planOnly) {
        try {
          const studios = await session.studios();
          out.studios = studios;
          try {
            const t = await session.selectTarget(a.studio_id as string | undefined, loadedProject?.config);
            out.target = t;
            const state = await session.call("get_studio_state", {}, t);
            out.studio_state = state.text.slice(0, 500);
            summary += `, target "${t.name}"`;
          } catch (e) {
            out.target = { error: (e as Error).message };
            summary += `, ${studios.length} Studio(s) open, no target selected`;
          }
          out.studio_tools = await session.toolDiff();
        } catch (e) {
          out.studio = { error: (e as Error).message, hint: e instanceof StudioUnavailable ? e.hint : undefined };
          summary += ", Studio not reachable";
        }
      }
      return ok(summary, out);
    },
  );

  reg(
    "project_inspect",
    {
      description: "Summarize mode, Rojo detection, counts, and tree outline. Read-only.",
      inputSchema: {
        project_dir: projectDirArg,
        under: z.string().optional().describe('Subtree path, e.g. "ServerScriptService.Server".'),
        max_depth: z.number().int().min(1).max(20).optional(),
        cursor: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(500).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const p = openProject(ctx, a.project_dir as string | undefined);
      const under = typeof a.under === "string" ? a.under.replace(/^game\./, "").split(".") : [];
      const maxDepth = (a.max_depth as number | undefined) ?? 4;
      const rows: Array<Record<string, unknown>> = [];
      walk(p.tree, (n, depth) => {
        if (n.path.length === 0 || depth > maxDepth) return;
        if (under.length && !under.every((s, i) => n.path[i] === s)) return;
        const row: Record<string, unknown> = { path: displayPath(n.path), class: n.className };
        if (n.filePaths[0]) row.file = n.filePaths[0];
        if (n.runContext) row.runContext = n.runContext;
        if (n.scriptSyncOwned) row.scriptSync = true;
        rows.push(row);
      });
      const cursor = (a.cursor as number | undefined) ?? 0;
      const limit = (a.limit as number | undefined) ?? 200;
      const rojoBin = which("rojo", ctx.env);
      const counts = countNodes(p.tree);
      return ok(`${p.mode} project "${p.projectName}": ${counts.total} instances (${counts.scripts} scripts).`, {
        root: p.root,
        mode: p.mode,
        mode_source: p.modeSource,
        project_file: p.projectFile,
        has_rgblox_json: p.hasConfigFile,
        emit_legacy_scripts: p.emitLegacyScripts,
        rojo: { project_file: existsSync(resolve(p.root, "default.project.json")), binary: rojoBin ?? null },
        counts,
        issues: p.issues.length,
        tree: rows.slice(cursor, cursor + limit),
        next_cursor: cursor + limit < rows.length ? cursor + limit : null,
      });
    },
  );

  reg(
    "project_validate",
    {
      description: "Validate rgblox.json, *.project.json, models, meta, names. Read-only.",
      inputSchema: { project_dir: projectDirArg },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const p = openProject(ctx, a.project_dir as string | undefined);
      const issues = [...p.issues];
      walk(p.tree, (n) => {
        if (n.path.length < 2 || n.isService) return;
        const bad = unrepresentableName(n.name);
        if (bad && n.filePaths.length === 0) issues.push({ severity: "warning", code: "name-not-file-safe", message: `${displayPath(n.path)}: ${bad}` });
      });
      const errors = issues.filter((i) => i.severity === "error").length;
      return ok(errors ? `${errors} error(s), ${issues.length - errors} warning(s).` : `Valid (${issues.length} warning(s)).`, { valid: errors === 0, issues: issues.slice(0, 200), total: issues.length });
    },
  );

  reg(
    "sourcemap_generate",
    {
      description: "Generate Rojo-compatible sourcemap.json without Rojo. Writes only if write=true.",
      inputSchema: {
        project_dir: projectDirArg,
        write: z.boolean().optional().describe("Write file (default false)."),
        output: z.string().optional().describe("Output .json inside project (default sourcemap.json)."),
        include_non_scripts: z.boolean().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => {
      const p = openProject(ctx, a.project_dir as string | undefined);
      const sm = buildSourcemap(p.tree, a.include_non_scripts !== false);
      let nodes = 0;
      const count = (n: { children?: unknown[] }): void => {
        nodes++;
        for (const c of (n.children ?? []) as Array<{ children?: unknown[] }>) count(c);
      };
      count(sm);
      if (!a.write) return ok(`Sourcemap has ${nodes} node(s). Pass write: true to write it.`, { nodes });
      const out = resolve(p.root, (a.output as string | undefined) ?? "sourcemap.json");
      if (!out.startsWith(resolve(p.root) + sep) || !out.endsWith(".json")) return fail("output must be a .json path inside the project");
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, JSON.stringify(sm) + "\n");
      return ok(`Wrote ${relative(p.root, out).split(sep).join(posix.sep)} (${nodes} nodes).`, { file: relative(p.root, out).split(sep).join(posix.sep), nodes });
    },
  );

  reg(
    "verify_static",
    {
      description: "Run verify ladder: schema, StyLua, selene, luau-lsp, Lune tests. Read-only.",
      inputSchema: {
        project_dir: projectDirArg,
        steps: z.array(z.enum(ALL_STEPS as [StepName, ...StepName[]])).optional(),
        files: z.array(z.string()).optional().describe("Relative file paths to check."),
        download_definitions: z.boolean().optional().describe("Opt-in download of pinned Roblox type definitions."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const p = openProject(ctx, a.project_dir as string | undefined);
      const opts: Parameters<typeof runLadder>[1] = { env: ctx.env };
      if (a.steps) opts.steps = a.steps as StepName[];
      if (a.files) opts.files = a.files as string[];
      if (a.download_definitions) opts.downloadDefinitions = true;
      const r = await runLadder(p, opts);
      const line = r.steps.map((s) => `${s.step}:${s.status}${s.count ? `(${s.count})` : ""}`).join(" ");
      return ok(`${r.ok ? "PASS" : "FAIL"} ${line}`, r);
    },
  );

  reg(
    "studio_diff",
    {
      description: "Diff folder vs live Studio DataModel; returns ops and plan_hash. Read-only.",
      inputSchema: {
        project_dir: projectDirArg,
        studio_id: studioIdArg,
        live_state: liveStateArg,
        allow_delete_unmanaged: z.boolean().optional(),
        force: z.boolean().optional(),
        cursor: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(500).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (a) => studioDiff(ctx, a as never),
  );

  reg(
    "studio_push",
    {
      description: "Push folder to Studio. Dry-run by default; confirm=plan_hash snapshots, applies, verifies. Never publishes.",
      inputSchema: {
        project_dir: projectDirArg,
        studio_id: studioIdArg,
        confirm: z.string().optional().describe("Approved plan_hash from dry-run."),
        live_state: liveStateArg,
        allow_delete_unmanaged: z.boolean().optional(),
        force: z.boolean().optional().describe("Overwrite Studio-side edits."),
        allow_with_rojo: z.boolean().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    (a) => studioPush(ctx, a as never),
  );

  reg(
    "studio_pull",
    {
      description: "Pull Studio scripts (or scope=all models) into folder. Dry-run by default; confirm=pull_hash.",
      inputSchema: {
        project_dir: projectDirArg,
        studio_id: studioIdArg,
        scope: z.enum(["scripts", "all"]).optional(),
        paths: z.array(z.string()).optional().describe('Paths to pull, e.g. ["ServerScriptService.Server"].'),
        confirm: z.string().optional(),
        live_state: liveStateArg,
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    (a) => studioPull(ctx, a as never),
  );

  reg(
    "snapshot_create",
    {
      description: "Save live managed tree state to .rgblox/snapshots/.",
      inputSchema: {
        project_dir: projectDirArg,
        studio_id: studioIdArg,
        reason: z.string().max(200).optional(),
        paths: z.array(z.string()).optional(),
        capture_result: z.string().optional().describe("Plan-only: raw capture payload output."),
        plan: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => snapshotCreate(ctx, a as never),
  );

  reg(
    "snapshot_restore",
    {
      description: "Restore snapshot. No id=list; id=dry-run restore_hash; confirm=apply.",
      inputSchema: { project_dir: projectDirArg, studio_id: studioIdArg, id: z.string().optional(), confirm: z.string().optional() },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    (a) => snapshotRestore(ctx, a as never),
  );

  reg(
    "verify_playtest",
    {
      description: "Run tests/playtest/*.json in Studio (no scenario=list). Desktop only.",
      inputSchema: { project_dir: projectDirArg, studio_id: studioIdArg, scenario: z.string().optional().describe('Scenario file or "all".') },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (a) => {
      const p = openProject(ctx, a.project_dir as string | undefined);
      const list = listScenarios(p);
      if (!a.scenario) return ok(`${list.length} scenario(s).`, { scenarios: list });
      const session = ctx.session();
      if (session.planOnly) return fail("verify_playtest needs RGblox's Studio connection (stdio transport). In plan-only mode, drive the scenario with Studio's own tools or the playtester subagent.");
      const studio = await session.selectTarget(a.studio_id as string | undefined, p.config);
      const files = a.scenario === "all" ? list : [a.scenario as string];
      const results = [];
      for (const f of files) results.push(await runScenario(session, studio, p, f));
      const passed = results.filter((r) => r.ok).length;
      return ok(`${passed}/${results.length} scenario(s) passed.`, { results });
    },
  );

  reg(
    "studio_selftest",
    {
      description: 'Selftest Studio integration in temp ServerStorage folder. Requires confirm="run-selftest".',
      inputSchema: { project_dir: projectDirArg, studio_id: studioIdArg, confirm: z.string().optional() },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (a) => {
      if (a.confirm !== "run-selftest") {
        return ok('Dry run: the selftest creates ServerStorage.RGbloxSelftest_<stamp>, writes and restores a ModuleScript there, then deletes the folder. Call again with confirm: "run-selftest".', { dry_run: true });
      }
      const session = ctx.session();
      if (session.planOnly) return fail("studio_selftest needs RGblox's own Studio connection; the transport is plan-only. See docs/VERIFY-ON-DESKTOP.md for the manual steps.");
      let config;
      try {
        config = openProject(ctx, a.project_dir as string | undefined).config;
      } catch {
        config = undefined;
      }
      const studio = await session.selectTarget(a.studio_id as string | undefined, config);
      const report = await runSelftest(session, studio);
      try {
        const root = resolveProjectRoot(projectDir(ctx, a.project_dir as string | undefined));
        const dir = resolve(root, ".rgblox");
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, `selftest-${new Date().toISOString().slice(0, 10)}.json`), JSON.stringify({ studio, ...report }, null, 2));
      } catch {
        // no project folder: report only
      }
      const failedChecks = report.checks.filter((c) => c.ok === false).map((c) => c.id);
      return ok(report.ok ? `Selftest passed (${report.checks.length} checks) on "${studio.name}".` : `Selftest FAILED: ${failedChecks.join(", ")}`, { studio, ...report });
    },
  );

  reg(
    "rojo_build",
    {
      description: "Run `rojo build` to output a place/model inside project.",
      inputSchema: { project_dir: projectDirArg, output: z.string().optional().describe("Output .rbxl/.rbxlx/.rbxm/.rbxmx inside project.") },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (a) => {
      const p = openProject(ctx, a.project_dir as string | undefined);
      const bin = which("rojo", ctx.env);
      if (!bin) return fail("Rojo not found. Install: rokit add rojo-rbx/rojo");
      const outRel = (a.output as string | undefined) ?? "build/place.rbxl";
      const out = resolve(p.root, outRel);
      if (!out.startsWith(resolve(p.root) + sep) || !/\.(rbxl|rbxlx|rbxm|rbxmx)$/.test(out)) return fail("output must be a .rbxl/.rbxlx/.rbxm/.rbxmx path inside the project");
      mkdirSync(dirname(out), { recursive: true });
      const r = await run(bin, ["build", p.projectFile, "-o", out], { cwd: p.root, env: ctx.env });
      if (r.code !== 0) return fail(`rojo build failed (${r.code}): ${(r.stderr || r.stdout).slice(0, 800)}`);
      return ok(`Built ${outRel} with Rojo.`, { output: outRel, ms: r.ms, log: r.stdout.slice(-400) });
    },
  );

  reg(
    "skill_load",
    {
      description: "List or load bundled RGblox skill/reference docs on demand (saves startup context). Read-only.",
      inputSchema: {
        name: z.string().optional().describe("Skill name (omit to list available skills)."),
        reference: z.string().optional().describe("Optional reference filename under references/, e.g. patterns.md."),
        compact: z.boolean().optional().describe("Strip YAML frontmatter (default true)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const dir = resolveSkillsDir(ctx.env);
      if (!dir) return fail("RGblox skills directory not found.");
      if (!a.name) {
        const skills = listSkills(dir);
        return ok(`${skills.length} skill(s). Pass name to load.`, { skills });
      }
      const doc = loadSkillDoc(dir, a.name as string, a.reference as string | undefined, a.compact !== false);
      return ok(`Loaded ${doc.name}${doc.reference ? "/" + doc.reference : ""} (${doc.chars} chars).`, { ...doc });
    },
  );

  reg(
    "compact_prompt",
    {
      description: "Compile shorthand prompts (c:, e:, f:, r:, /code, /explain) with compact output contracts, or strip prose around code fences. Read-only.",
      inputSchema: {
        input: z.string().describe("Prompt text to compile, or model output to strip."),
        mode: z.enum(["compile", "strip"]).optional().describe("compile (default) or strip."),
        lang: z.string().optional().describe("Target language for code shorthands (default luau)."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      const mode = (a.mode as "compile" | "strip" | undefined) ?? "compile";
      if (mode === "strip") {
        const res = stripProse(a.input as string);
        return ok(`Stripped ${res.saved_chars} chars (${res.blocks} block(s)).`, { ...res });
      }
      const res = compileShorthand(a.input as string, (a.lang as string | undefined) ?? "luau");
      return ok(`Compiled ${res.kind} (${res.lang}).`, { ...res });
    },
  );

  reg(
    "model_build",
    {
      description: "Build Rojo .model.json from 3D blueprint (primitives, mirror/radial/repeat, rooms/stairs/arches/stacks/wheels/tubes) with 3D spatial QA, inspect existing .model.json, or list presets.",
      inputSchema: {
        project_dir: projectDirArg,
        mode: z.enum(["build", "inspect", "presets"]).optional().describe("build (default), inspect (.model.json QA), or presets."),
        blueprint: z.record(z.string(), z.unknown()).optional().describe("3D blueprint object (for mode=build)."),
        output: z.string().optional().describe("Relative .model.json path inside project (for write=true)."),
        write: z.boolean().optional().describe("Write .model.json to output (default false: dry-run QA + preview)."),
        file: z.string().optional().describe("Existing .model.json path inside project (for mode=inspect)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => {
      const mode = (a.mode as "build" | "inspect" | "presets" | undefined) ?? "build";
      if (mode === "presets") {
        return ok(`3D presets: ${Object.keys(COLOR_PRESETS).length} colors, ${MATERIAL_PRESETS.length} materials.`, {
          colors: COLOR_PRESETS,
          materials: MATERIAL_PRESETS,
          r15_scale: R15_SCALE_REFERENCE,
          node_kinds: ["part", "group", "stairs", "arch", "room", "stack", "wheel", "tube"],
          modifiers: ["mirror", "repeat", "radial"],
        });
      }
      const p = openProject(ctx, a.project_dir as string | undefined);
      const rootAbs = resolve(p.root);
      if (mode === "inspect") {
        if (typeof a.file !== "string" || !a.file.trim()) return fail("mode=inspect requires file (relative .model.json path).");
        const target = resolve(rootAbs, a.file);
        if (!target.startsWith(rootAbs + sep) || !target.endsWith(".model.json")) return fail("file must be a .model.json path inside the project");
        if (!existsSync(target)) return fail(`File not found: ${a.file}`);
        const model = JSON.parse(readFileSync(target, "utf8")) as RojoModelNode;
        const qa = analyzeModel3d(model);
        return ok(`QA ${a.file}: ${qa.partCount} part(s), ${qa.issues.length} issue(s), tier=${qa.complexityTier}.`, { file: a.file, qa });
      }
      if (!a.blueprint) return fail("mode=build requires blueprint.");
      const res = compileModel3d(a.blueprint as unknown as Model3dBlueprint);
      if (!a.write) {
        return ok(`Dry run 3D model: ${res.qa.partCount} part(s), ${res.qa.issues.length} QA issue(s), tier=${res.qa.complexityTier}.`, {
          dry_run: true,
          qa: res.qa,
          model: res.model,
        });
      }
      const outRel = typeof a.output === "string" && a.output.trim() ? a.output : `src/workspace/${String((a.blueprint as { name?: string }).name ?? "Model").replace(/[^A-Za-z0-9_-]/g, "_")}.model.json`;
      const out = resolve(rootAbs, outRel);
      if (!out.startsWith(rootAbs + sep) || !out.endsWith(".model.json")) return fail("output must be a .model.json path inside the project");
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, prettyJson(res.model));
      const rel = relative(rootAbs, out).split(sep).join(posix.sep);
      return ok(`Wrote ${rel} (${res.qa.partCount} parts, ${res.qa.issues.length} QA issue(s)).`, { file: rel, qa: res.qa });
    },
  );

  reg(
    "gui_build",
    {
      description: "Build themed Roblox GUI .model.json (ForgeGUI-style kits/themes/9-slice + optional Luau tween controller) with UX QA, inspect existing GUI, or list presets.",
      inputSchema: {
        project_dir: projectDirArg,
        mode: z.enum(["build", "inspect", "presets"]).optional().describe("build (default), inspect (.model.json GUI QA), or presets."),
        template: z.enum(GUI_TEMPLATES as unknown as [string, ...string[]]).optional().describe("Preset screen kit: hud, shop, inventory, settings, dialog, quest-log, leaderboard, daily-reward."),
        theme: z.union([z.string(), z.record(z.string(), z.unknown())]).optional().describe("Theme name or { base, tokens } override."),
        blueprint: z.record(z.string(), z.unknown()).optional().describe("Custom GUI blueprint object (merged with template/theme if provided)."),
        output: z.string().optional().describe("Relative .model.json path inside project (for write=true)."),
        write: z.boolean().optional().describe("Write .model.json (and controller if emit_controller) to disk (default false: dry-run QA + preview)."),
        emit_controller: z.boolean().optional().describe("Also generate --!strict Luau TweenService + gamepad controller."),
        controller_output: z.string().optional().describe("Relative .luau path inside project for controller (when write=true & emit_controller=true)."),
        file: z.string().optional().describe("Existing .model.json path inside project (for mode=inspect)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => {
      const mode = (a.mode as "build" | "inspect" | "presets" | undefined) ?? "build";
      if (mode === "presets") {
        return ok(`GUI presets: ${Object.keys(GUI_THEMES).length} themes, ${GUI_TEMPLATES.length} templates, ${GUI_NODE_KINDS.length} node kinds.`, {
          themes: GUI_THEMES,
          templates: GUI_TEMPLATES,
          node_kinds: GUI_NODE_KINDS,
          rarity_colors: RARITY_COLORS,
          viewports: VIEWPORT_PRESETS,
        });
      }
      const p = openProject(ctx, a.project_dir as string | undefined);
      const rootAbs = resolve(p.root);
      if (mode === "inspect") {
        if (typeof a.file !== "string" || !a.file.trim()) return fail("mode=inspect requires file (relative .model.json path).");
        const target = resolve(rootAbs, a.file);
        if (!target.startsWith(rootAbs + sep) || !target.endsWith(".model.json")) return fail("file must be a .model.json path inside the project");
        if (!existsSync(target)) return fail(`File not found: ${a.file}`);
        const model = JSON.parse(readFileSync(target, "utf8")) as RojoModelNode;
        const qa = analyzeGui(model);
        return ok(`GUI QA ${a.file}: grade ${qa.grade} (${qa.score}/100), ${qa.guiObjectCount} GuiObject(s), ${qa.issues.length} issue(s).`, { file: a.file, qa });
      }
      const rawBp = (a.blueprint ? { ...(a.blueprint as Record<string, unknown>) } : {}) as GuiBlueprint;
      if (a.template && !rawBp.template) rawBp.template = a.template as GuiBlueprint["template"];
      if (a.theme && !rawBp.theme) rawBp.theme = a.theme as GuiBlueprint["theme"];
      if (a.emit_controller !== undefined && rawBp.emitController === undefined) rawBp.emitController = Boolean(a.emit_controller);
      if (!rawBp.template && (!rawBp.children || rawBp.children.length === 0)) {
        return fail("mode=build requires template or blueprint.children.");
      }
      const res = compileGui(rawBp);
      if (!a.write) {
        return ok(`Dry run GUI (${res.theme}): grade ${res.qa.grade} (${res.qa.score}/100), ${res.qa.guiObjectCount} GuiObject(s), ${res.qa.issues.length} issue(s).`, {
          dry_run: true,
          theme: res.theme,
          qa: res.qa,
          model: res.model,
          ...(res.controller ? { controller: res.controller } : {}),
        });
      }
      const safeScreen = String(res.model.name ?? "AppGui").replace(/[^A-Za-z0-9_-]/g, "_");
      const outRel = typeof a.output === "string" && a.output.trim() ? a.output : `src/gui/${safeScreen}.model.json`;
      const out = resolve(rootAbs, outRel);
      if (!out.startsWith(rootAbs + sep) || !out.endsWith(".model.json")) return fail("output must be a .model.json path inside the project");
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, prettyJson(res.model));
      const rel = relative(rootAbs, out).split(sep).join(posix.sep);
      let controllerRel: string | undefined;
      if (res.controller) {
        const ctrlOutRel =
          typeof a.controller_output === "string" && a.controller_output.trim()
            ? a.controller_output
            : `src/client/${safeScreen}Controller.client.luau`;
        const ctrlOut = resolve(rootAbs, ctrlOutRel);
        if (!ctrlOut.startsWith(rootAbs + sep) || !ctrlOut.endsWith(".luau")) return fail("controller_output must be a .luau path inside the project");
        mkdirSync(dirname(ctrlOut), { recursive: true });
        writeFileSync(ctrlOut, res.controller);
        controllerRel = relative(rootAbs, ctrlOut).split(sep).join(posix.sep);
      }
      return ok(
        `Wrote ${rel}${controllerRel ? ` and ${controllerRel}` : ""} (grade ${res.qa.grade}, ${res.qa.score}/100).`,
        { file: rel, ...(controllerRel ? { controller_file: controllerRel } : {}), theme: res.theme, qa: res.qa },
      );
    },
  );

  return names;
}
