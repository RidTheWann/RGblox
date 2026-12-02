import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, posix, relative, resolve, sep } from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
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
import { VERSION } from "../version.ts";
import { ALL_STEPS, runLadder, type StepName } from "../verify/ladder.ts";
import { listScenarios, runScenario } from "../verify/playtest.ts";
import { fail, ok, openProject, projectDir, type ToolContext, type ToolResult } from "./context.ts";
import { snapshotCreate, snapshotRestore, studioDiff, studioPull, studioPush } from "./studio.ts";

const projectDirArg = z.string().optional().describe("Game folder, relative to the Claude Code project dir (default: the project dir).");
const studioIdArg = z.string().optional().describe("Studio instance id from rgblox_status. Required when several Studios are open and rgblox.json does not pick one.");
const liveStateArg = z.string().optional().describe("Plan-only mode: the raw text output of the execute_luau probe RGblox asked you to run.");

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
      description: "Connection and project status: transport, open Studio instances, selected target, play state, Studio tool-list drift, project mode, last push, snapshots. Read-only. Call first when anything Studio-related fails.",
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
      description: "Describe the game folder: mode (native, rojo, script-sync), project file, Rojo detection, instance counts, and a paginated outline of the instance tree built from files. Read-only; no Studio needed.",
      inputSchema: {
        project_dir: projectDirArg,
        under: z.string().optional().describe('Only list instances under this path, e.g. "ServerScriptService.Server".'),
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
      description: "Validate project files: rgblox.json, the Rojo project file, JSON models and meta files, duplicate names, unsupported files, names that cannot round-trip to disk. Read-only.",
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
      description: "Generate a Rojo-compatible sourcemap.json from the folder without Rojo (for luau-lsp and editors). Writes the file only when write is true.",
      inputSchema: {
        project_dir: projectDirArg,
        write: z.boolean().optional().describe("Write the file (default false: return counts only)."),
        output: z.string().optional().describe("Output path inside the project (default sourcemap.json)."),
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
      description: "Run the headless verification ladder: schema -> StyLua check -> selene -> luau-lsp analyze (Roblox types + generated sourcemap) -> Lune tests. Read-only (never rewrites files). Missing tools are skipped with an install hint.",
      inputSchema: {
        project_dir: projectDirArg,
        steps: z.array(z.enum(ALL_STEPS as [StepName, ...StepName[]])).optional(),
        files: z.array(z.string()).optional().describe("Limit to these files (relative to the game folder)."),
        download_definitions: z.boolean().optional().describe("Allow a one-time download of pinned, checksummed Roblox type definitions for luau-lsp."),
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
      description: "Compare the folder with the live Studio DataModel and return a plan (create/update/delete, conflicts, unmanaged instances) with a plan_hash. Read-only.",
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
      description:
        "Push the folder to Studio. Without confirm it is a dry run that returns plan_hash. With confirm equal to that plan_hash it snapshots, applies in one ChangeHistoryService recording per chunk, and verifies by read-back. Deletes only RGblox-managed instances unless allow_delete_unmanaged. Never saves or publishes the place.",
      inputSchema: {
        project_dir: projectDirArg,
        studio_id: studioIdArg,
        confirm: z.string().optional().describe("The plan_hash from a dry run. Only pass it after the user approved that plan."),
        live_state: liveStateArg,
        allow_delete_unmanaged: z.boolean().optional(),
        force: z.boolean().optional().describe("Overwrite Studio-side edits (conflicts). Only when the user asked for it."),
        allow_with_rojo: z.boolean().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    (a) => studioPush(ctx, a as never),
  );

  reg(
    "studio_pull",
    {
      description: "Pull from Studio into the folder: scripts (default) or, with scope all, non-script instances as JSON models (curated properties). Dry run by default; confirm with pull_hash to write files.",
      inputSchema: {
        project_dir: projectDirArg,
        studio_id: studioIdArg,
        scope: z.enum(["scripts", "all"]).optional(),
        paths: z.array(z.string()).optional().describe('Instance paths to pull, e.g. ["ServerScriptService.Server"] (default: all managed roots).'),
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
      description: "Capture the live state of the managed tree (sources, attributes, curated properties) into .rgblox/snapshots/. studio_push does this automatically before every apply.",
      inputSchema: {
        project_dir: projectDirArg,
        studio_id: studioIdArg,
        reason: z.string().max(200).optional(),
        paths: z.array(z.string()).optional(),
        capture_result: z.string().optional().describe("Plan-only mode: raw output of the capture payload."),
        plan: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (a) => snapshotCreate(ctx, a as never),
  );

  reg(
    "snapshot_restore",
    {
      description: "Undo a push from its snapshot. Without id: list snapshots. With id: dry run returning restore_hash. With confirm: apply.",
      inputSchema: { project_dir: projectDirArg, studio_id: studioIdArg, id: z.string().optional(), confirm: z.string().optional() },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    (a) => snapshotRestore(ctx, a as never),
  );

  reg(
    "verify_playtest",
    {
      description: "Run JSON playtest scenarios (tests/playtest/*.json) through Studio's playtest, input, console and screenshot tools; stops play at the end. Without scenario: list scenarios. Needs a live Studio (Desktop only).",
      inputSchema: { project_dir: projectDirArg, studio_id: studioIdArg, scenario: z.string().optional().describe('Scenario file, or "all".') },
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
      description: "Desktop selftest of RGblox's Studio integration (write paths, read-back, undo, safety, multi_edit schema). Works only in a temporary ServerStorage folder it deletes afterwards. Requires confirm: \"run-selftest\".",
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
      description: "Thin adapter: run `rojo build` on the project file to produce a place/model file inside the project (Rojo must be installed). Does not touch Studio or publish anything.",
      inputSchema: { project_dir: projectDirArg, output: z.string().optional().describe("Output file inside the project: .rbxl, .rbxlx, .rbxm or .rbxmx (default build/place.rbxl).") },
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

  return names;
}
