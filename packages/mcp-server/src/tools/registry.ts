import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { compileShorthand, stripProse } from "../core/compact.ts";
import { guardNote, serverGuardMode, type ServerGuard } from "../core/guard-mode.ts";
import { analyzeGui, compileGui, GUI_NODE_KINDS, GUI_QA_RULES, GUI_STYLES, GUI_TEMPLATES, GUI_THEMES, RARITY_COLORS, VIEWPORT_PRESETS, type GuiBlueprint } from "../core/gui.ts";
import { GUI_PALETTES } from "../core/palette.ts";
import { ICON_CELLS, ICON_FINISHES } from "../core/icon-atlas.ts";
import { HIFI_ASSET_NAMES, HIFI_ASSETS, HIFI_FORMAT, hifiLayout, importHifiReport, parseHifiManifest, recordHifi, renderHifiAsset, type HifiAssetName, type HifiManifest, type MeshReport } from "../core/hifi-assets.ts";
import { emitLuauBuilder, resolveAssetFormat, type AssetFormat } from "../core/luau-emit.ts";
import { analyzeModel3d, COLOR_PRESETS, compileModel3d, proceduralModel, MATERIAL_PRESETS, MESH_QA_RULES, MODEL3D_NODE_KINDS, MODEL3D_TEMPLATES, R15_SCALE_REFERENCE, STYLE_PALETTES, type Model3dBlueprint, type Model3dQA, type Model3dStyleName, type Model3dTemplateName, type RojoModelNode } from "../core/model3d.ts";
import { renderModelPreview } from "../core/model-preview.ts";
import { analyzeWorld, compileLightingRig, compileWorld, LIGHTING_PRESETS, WORLD_BIOMES, type LightingMood, type WorldBiomeName, type WorldBlueprint } from "../core/world.ts";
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
import { installedVersion } from "../version.ts";
import { ALL_STEPS, runLadder, type StepName } from "../verify/ladder.ts";
import { listScenarios, runScenario } from "../verify/playtest.ts";
import { fail, ok, openProject, projectDir, studioLanding, type ToolContext, type ToolResult } from "./context.ts";
import { designMode } from "./gui-design.ts";
import { checkIconSet, iconSetPaths, iconsMode, readIconAtlas } from "./gui-icons.ts";
import { animBuild, animBuildSchema, vfxBuild, vfxBuildSchema } from "./motion.ts";
import { sfxBuild, sfxBuildSchema } from "./sound.ts";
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
      description: "Connection, open Studios, target, tool drift, project mode, snapshots, guard mode. Read-only.",
      inputSchema: { project_dir: projectDirArg, studio_id: studioIdArg },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (a) => {
      // The installed copy's version (ADR-017): a copy that missed updates shows here.
      const version = installedVersion();
      const out: Record<string, unknown> = { rgblox: version, node: process.version };
      const session = ctx.session();
      out.transport = session.transport.describe();
      // ADR-012: "handoff" (Antigravity) lets the agent confirm clean dry runs without a yes; "bypass" (Claude Code) does
      // so only while the session runs with bypass permissions, as the guard notes on each dry run.
      out.guard = serverGuardMode(ctx.env);
      out.guard_note = guardNote(out.guard as ServerGuard);
      let summary = `RGblox ${version}, transport ${session.transport.kind}, guard ${out.guard}`;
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
      description: "Summarize project mode (native/script-sync/rojo), counts, and tree outline. Read-only.",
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
      description: "Generate sourcemap.json for luau-lsp (no external sync tool required). Writes only if write=true.",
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
      description: "Optional Rojo adapter: run `rojo build` only when the project uses Rojo.",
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
      description: "Compile shorthand prompts (c:, e:, f:, r:, 3d:, ui:, w:, a:, fx:, sfx:, /code, /explain) with compact output contracts, or strip prose around code fences. Read-only.",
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

  // model_build mode=meshes (ADR-035): generated high-fidelity assets (and imported mesh-pipeline reports) as OBJ, GLB
  // and PBR maps under assets/meshes, with a manifest whose sha256 hashes guard the recorded upload ids.
  const MESH_DIR = "assets/meshes";
  const MESH_UPLOAD =
    "Uploading is yours: import each <part>.glb in Studio (Import 3D, file units in studs) or upload it as a mesh, and each map PNG as an image; then record the ids with model_build mode=meshes mesh_asset=<asset> record={<part>: id, color: id, normal: id, roughness: id, metalness: id} write=true";
  const readMeshManifest = (rootAbs: string): HifiManifest | undefined => {
    const file = join(rootAbs, MESH_DIR, "manifest.json");
    if (!existsSync(file)) return undefined;
    const m = parseHifiManifest(readFileSync(file, "utf8"));
    if ("error" in m) throw new Error(`${MESH_DIR}/manifest.json: ${m.error}`);
    return m;
  };
  const meshStatus = (m: HifiManifest | undefined, n: string): Record<string, unknown> => {
    const e = m?.assets[n];
    if (!e) return { name: n, written: false };
    const id = (v: { id?: string }): Record<string, string> => (v.id ? { id: v.id } : {});
    return {
      name: n,
      class: e.class,
      qa: `${e.qa.grade} (${e.qa.score})`,
      parts: Object.fromEntries(Object.entries(e.parts).map(([k, v]) => [k, { glb: `${MESH_DIR}/${v.glb}`, triangles: v.triangles, size: v.size, pivot: v.pivot, px_per_stud: v.texelDensity, ...id(v) }])),
      maps: Object.fromEntries(Object.entries(e.maps).map(([k, v]) => [k, { file: `${MESH_DIR}/${v.file}`, size: v.size, ...id(v) }])),
      ...(e.materialVariant
        ? {
            material_variant: {
              name: e.materialVariant.name,
              base_material: e.materialVariant.baseMaterial,
              studs_per_tile: e.materialVariant.studsPerTile,
              maps: Object.fromEntries(Object.entries(e.materialVariant.maps).map(([k, v]) => [`tile-${k}`, { file: `${MESH_DIR}/${v.file}`, ...id(v) }])),
              use: "a suggestion: create it in MaterialService with these maps for large floors or terrain",
            },
          }
        : {}),
    };
  };
  const modelBuildMeshes = async (a: Record<string, unknown>): Promise<ToolResult> => {
    const p = openProject(ctx, a.project_dir as string | undefined);
    const rootAbs = resolve(p.root);
    const dir = join(rootAbs, MESH_DIR);
    const manifestFile = join(dir, "manifest.json");
    const previous = readMeshManifest(rootAbs);
    const inDir = (rel: string): string | undefined => {
      const f = resolve(dir, rel);
      return f.startsWith(dir + sep) ? f : undefined;
    };
    const read = (rel: string): Uint8Array | undefined => {
      const f = inDir(rel);
      return f && existsSync(f) ? new Uint8Array(readFileSync(f)) : undefined;
    };
    const name = typeof a.mesh_asset === "string" ? a.mesh_asset.trim() : undefined;
    if (a.record !== undefined) {
      if (!name || !previous?.assets[name]) return fail(`Recording needs mesh_asset naming a written asset (${Object.keys(previous?.assets ?? {}).join(", ") || "none written yet"}).`);
      const ids = a.record as Record<string, string>;
      const rec = recordHifi(previous, name, ids, read);
      if (!a.write) return ok(`Dry run: would record ${Object.keys(ids).length} id(s) for ${name}.`, { dry_run: true, ...meshStatus(rec, name) });
      writeFileSync(manifestFile, prettyJson(rec));
      return ok(`Recorded ${Object.keys(ids).length} id(s) for ${name}.`, { manifest: `${MESH_DIR}/manifest.json`, ...meshStatus(rec, name), next: [`model_build mesh_asset=${name} format=luau write=true builds it from the recorded meshes`] });
    }
    if (typeof a.report === "string") {
      const reportFile = inDir(a.report.startsWith(`${MESH_DIR}/`) ? a.report.slice(MESH_DIR.length + 1) : a.report);
      if (!reportFile || !reportFile.endsWith(".json") || !existsSync(reportFile)) return fail(`report must be a .json file inside ${MESH_DIR} (the mesh-pipeline scripts write it there).`);
      const imp = importHifiReport(JSON.parse(readFileSync(reportFile, "utf8")) as MeshReport, read, previous);
      const next: HifiManifest = { format: HIFI_FORMAT, assets: { ...(previous?.assets ?? {}), [imp.name]: imp.entry } };
      const head = `${imp.name}: ${Object.keys(imp.entry.parts).length} part(s), QA ${imp.entry.qa.grade} (${imp.entry.qa.score})`;
      if (!a.write) return ok(`Dry run import ${head}.`, { dry_run: true, ...meshStatus(next, imp.name), qa_issues: imp.entry.qa.issues });
      writeFileSync(manifestFile, prettyJson(next));
      return ok(`Imported ${head}.`, {
        manifest: `${MESH_DIR}/manifest.json`,
        ...meshStatus(next, imp.name),
        qa_issues: imp.entry.qa.issues,
        ...(imp.dropped.length ? { note: `Changed files dropped the recorded id of ${imp.dropped.join(", ")}.` } : {}),
        next: [MESH_UPLOAD],
      });
    }
    if (name && !(HIFI_ASSET_NAMES as readonly string[]).includes(name)) return fail(`mesh_asset must be one of ${HIFI_ASSET_NAMES.join(", ")} to write (imported assets come in through report).`);
    const names = name ? [name as HifiAssetName] : [...HIFI_ASSET_NAMES];
    if (!a.write) {
      return ok(`Mesh assets: ${names.length} generated (${names.filter((n) => previous?.assets[n]).length} written).`, {
        dry_run: true,
        dir: MESH_DIR,
        assets: names.map((n) => ({ description: HIFI_ASSETS[n].description, ...meshStatus(previous, n) })),
        imported: Object.keys(previous?.assets ?? {}).filter((n) => !(HIFI_ASSET_NAMES as readonly string[]).includes(n)),
        qa_rules: MESH_QA_RULES,
        next: ["write=true writes the OBJ, GLB, PBR maps, preview contact sheet and manifest (up to a minute per asset at 2048 px)", MESH_UPLOAD],
      });
    }
    const mapSize = a.map_size === undefined ? undefined : Number(a.map_size);
    let manifest: HifiManifest = previous ?? { format: HIFI_FORMAT, assets: {} };
    let written = 0;
    const dropped: string[] = [];
    const hash = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");
    for (const n of names) {
      const r = renderHifiAsset(n, { ...(mapSize !== undefined ? { mapSize } : {}), ...(previous ? { previous } : {}) });
      if (!previous?.assets[n]) {
        for (const rel of Object.keys(r.files)) if (existsSync(join(dir, rel))) return fail(`${MESH_DIR}/${rel} exists and was not written by model_build; move it first.`);
      }
      for (const [rel, bytes] of Object.entries(r.files)) {
        const f = join(dir, rel);
        if (existsSync(f) && hash(readFileSync(f)) === hash(bytes)) continue;
        mkdirSync(dirname(f), { recursive: true });
        writeFileSync(f, bytes);
        written++;
      }
      manifest = { format: HIFI_FORMAT, assets: { ...manifest.assets, [n]: r.entry } };
      dropped.push(...r.dropped.map((d) => `${n}/${d}`));
    }
    writeFileSync(manifestFile, prettyJson(manifest));
    return ok(`${written ? "Wrote" : "Unchanged:"} ${names.join(", ")} in ${MESH_DIR} (${written} file(s)).`, {
      dir: MESH_DIR,
      manifest: `${MESH_DIR}/manifest.json`,
      written,
      assets: names.map((n) => ({ ...meshStatus(manifest, n), preview: `${MESH_DIR}/${n}/preview.png` })),
      ...(dropped.length ? { note: `Changed files dropped the recorded id of ${dropped.join(", ")}: upload the new files and record their ids.` } : {}),
      next: [MESH_UPLOAD, "Look at each preview.png (front, 3/4, side, top), then at the uploaded result in Studio: the look is unverified until seen there."],
    });
  };

  // model_build format=procedural (ADR-015): the model, built around the origin, inside a ProceduralModel whose
  // generator rebuilds it from attributes (colours, Detail) and Size.
  const modelBuildProcedural = async (a: Record<string, unknown>): Promise<ToolResult> => {
    const p = openProject(ctx, a.project_dir as string | undefined);
    if (p.mode === "script-sync") return fail("format=procedural writes a .model.json; a Script Sync project needs native or Rojo mode for it.");
    const rootAbs = resolve(p.root);
    const rawBp = (a.blueprint ? { ...(a.blueprint as Record<string, unknown>) } : {}) as Partial<Model3dBlueprint>;
    if (a.template && !rawBp.template) rawBp.template = a.template as Model3dTemplateName;
    if (a.style && !rawBp.style) rawBp.style = a.style as Model3dStyleName;
    if (!rawBp.name && rawBp.template) rawBp.name = rawBp.template.replace(/[^A-Za-z0-9]/g, "");
    if (!rawBp.template && !rawBp.parts && !rawBp.children) return fail("mode=build requires template or blueprint.");
    const meshes = readMeshManifest(rootAbs);
    const res = compileModel3d({ ...(rawBp as Model3dBlueprint), origin: "center" }, meshes ? { meshes } : {});
    const safeName = String((rawBp.name ?? "Model").replace(/[^A-Za-z0-9_-]/g, "_"));
    const node = proceduralModel(res.model, safeName);
    const gen = (node.children ?? []).find((c) => c.name === "Generator");
    const source = String(gen?.properties?.Source ?? "");
    const attrs = [...source.matchAll(/^\t(Color\d+|Detail) = /gm)].map((m) => m[1]);
    const summary = { format: "procedural", project_mode: p.mode, qa: res.qa, size: (node.properties?.Size as { Vector3: number[] }).Vector3, attributes: attrs, generator_lines: source.split("\n").length };
    if (!a.write) return ok(`Dry run 3D model (procedural): ${res.qa.partCount} part(s), ${res.qa.issues.length} QA issue(s), attributes ${attrs.join(", ")}.`, { dry_run: true, ...summary });
    const outRel = typeof a.output === "string" && a.output.trim() ? a.output : `src/workspace/${safeName}.model.json`;
    const out = resolve(rootAbs, outRel);
    if (!out.startsWith(rootAbs + sep) || !out.endsWith(".model.json")) return fail("output must be a .model.json path inside the project for format=procedural");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, prettyJson(node));
    const rel = relative(rootAbs, out).split(sep).join(posix.sep);
    const land = studioLanding(rootAbs, rel, "Workspace");
    return ok(`Wrote ${rel} (ProceduralModel, ${res.qa.partCount} parts, ${res.qa.issues.length} QA issue(s)).${land.note}`, { file: rel, ...land.data, ...summary });
  };

  reg(
    "model_build",
    {
      description: "Build micro-detailed 3D Roblox models (21 node kinds incl. voxel and recorded PBR meshes, welded assemblies, decals/particles, 8 trending genre kits) as .model.json, --!strict Luau or a ProceduralModel (attributes recolour, trim detail and resize in Studio) with spatial and mesh QA graded A-F, inspect existing models, list presets, or write high-fidelity mesh assets (chest, dungeon kit, wolf: OBJ/GLB + 2K PBR maps) and record their uploaded ids.",
      inputSchema: {
        project_dir: projectDirArg,
        mode: z.enum(["build", "inspect", "presets", "meshes", "preview"]).optional().describe("build (default), inspect (.model.json QA), presets, meshes (list, write, record or import assets/meshes), preview (offline PNG)."),
        template: z.enum(MODEL3D_TEMPLATES as unknown as [string, ...string[]]).optional().describe("Trending 3D genre kit: horror-corridor, anime-shrine, fps-cover-kit, cozy-island-cabin, runway-stage, obby-stage, stylized-weapon, vehicle-chassis."),
        style: z.enum(Object.keys(STYLE_PALETTES) as [string, ...string[]]).optional().describe("Style palette: anime, horror, cozy, tactical, cyberpunk, simulator, glam, fantasy."),
        blueprint: z.record(z.string(), z.unknown()).optional().describe("Custom 3D blueprint object (merged with template/style if provided)."),
        format: z.enum(["auto", "model.json", "luau", "procedural"]).optional().describe("Output format: auto (adapts to project mode), model.json, --!strict luau builder, or procedural (ProceduralModel + generator, .model.json)."),
        output: z.string().optional().describe("Relative .model.json or .luau path inside project (for write=true)."),
        write: z.boolean().optional().describe("Write output file to disk (default false: dry-run QA)."),
        file: z.string().optional().describe("Existing .model.json path inside project (for mode=inspect)."),
        mesh_asset: z.string().optional().describe("Mesh asset: treasure-chest, dungeon-kit or wolf (or an imported one). mode=meshes: the one to write or record; mode=build: build its layout from the recorded meshes."),
        record: z.record(z.string(), z.string()).optional().describe("mode=meshes: uploaded ids for mesh_asset keyed by part (body, lid, wall...), map (color, normal, roughness, metalness) or tile-<map>; files must be unchanged since written."),
        map_size: z.number().int().optional().describe("mode=meshes write: PBR map size, a power of two 64-4096 (default 2048)."),
        report: z.string().optional().describe("mode=meshes: a mesh-pipeline report JSON inside assets/meshes to import (QA'd like the generated assets)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => {
      const mode = (a.mode as "build" | "inspect" | "presets" | "meshes" | "preview" | undefined) ?? "build";
      if (mode === "meshes") return modelBuildMeshes(a);
      if (a.mesh_asset && !a.blueprint && !a.template && (mode === "build" || mode === "preview")) {
        const layout = hifiLayout(a.mesh_asset as HifiAssetName);
        a = { ...a, blueprint: { name: layout.name, ...(layout.streamingMode ? { streamingMode: layout.streamingMode } : {}), parts: layout.nodes } };
      }
      if (a.format === "procedural" && mode === "build") return modelBuildProcedural(a);
      if (mode === "presets") {
        return ok(`3D presets: ${Object.keys(COLOR_PRESETS).length} colors, ${MATERIAL_PRESETS.length} materials, ${MODEL3D_TEMPLATES.length} templates, ${Object.keys(STYLE_PALETTES).length} styles.`, {
          colors: COLOR_PRESETS,
          materials: MATERIAL_PRESETS,
          styles: STYLE_PALETTES,
          templates: MODEL3D_TEMPLATES,
          r15_scale: R15_SCALE_REFERENCE,
          node_kinds: MODEL3D_NODE_KINDS,
          mesh_assets: HIFI_ASSET_NAMES,
          mesh_qa_rules: MESH_QA_RULES,
          modifiers: ["mirror", "repeat", "radial"],
          assembly: ["anchored", "welded (rootPart, anchorRoot)"],
          formats: ["auto", "model.json", "luau", "procedural"],
        });
      }
      const p = openProject(ctx, a.project_dir as string | undefined);
      const rootAbs = resolve(p.root);
      // mode=preview (ADR-039): an offline picture of the model, for the model-critic agent or a person to look at.
      const preview = (model: RojoModelNode, label: string, qa: Model3dQA): ToolResult => {
        const r = renderModelPreview(model);
        const res = ok(`Preview ${label}: ${r.parts} part(s) drawn, views ${r.views.join(", ")}.`, {
          size: `${r.width}x${r.height}`,
          views: r.views,
          qa: { grade: qa.grade, parts: qa.partCount, issues: qa.issues.map((i) => i.code) },
          notes: r.notes,
        });
        res.content.push({ type: "image", data: r.png.toString("base64"), mimeType: "image/png" });
        return res;
      };
      if (mode === "preview" && typeof a.file === "string" && a.file.trim()) {
        const target = resolve(rootAbs, a.file);
        if (!target.startsWith(rootAbs + sep) || !target.endsWith(".model.json")) return fail("file must be a .model.json path inside the project");
        if (!existsSync(target)) return fail(`File not found: ${a.file}`);
        const model = JSON.parse(readFileSync(target, "utf8")) as RojoModelNode;
        return preview(model, a.file, analyzeModel3d(model));
      }
      if (mode === "inspect") {
        if (typeof a.file !== "string" || !a.file.trim()) return fail("mode=inspect requires file (relative .model.json path).");
        const target = resolve(rootAbs, a.file);
        if (!target.startsWith(rootAbs + sep) || !target.endsWith(".model.json")) return fail("file must be a .model.json path inside the project");
        if (!existsSync(target)) return fail(`File not found: ${a.file}`);
        const model = JSON.parse(readFileSync(target, "utf8")) as RojoModelNode;
        const qa = analyzeModel3d(model);
        return ok(`QA ${a.file}: ${qa.partCount} part(s), ${qa.issues.length} issue(s), tier=${qa.complexityTier}.`, { file: a.file, qa });
      }
      const rawBp = (a.blueprint ? { ...(a.blueprint as Record<string, unknown>) } : {}) as Partial<Model3dBlueprint>;
      if (a.template && !rawBp.template) rawBp.template = a.template as Model3dTemplateName;
      if (a.style && !rawBp.style) rawBp.style = a.style as Model3dStyleName;
      if (!rawBp.name && rawBp.template) rawBp.name = rawBp.template.replace(/[^A-Za-z0-9]/g, "");
      if (!rawBp.template && !rawBp.parts && !rawBp.children) return fail(`mode=${mode} requires template or blueprint${mode === "preview" ? " (or file)" : ""}.`);
      const meshes = readMeshManifest(rootAbs);
      const res = compileModel3d(rawBp as Model3dBlueprint, meshes ? { meshes } : {});
      if (mode === "preview") return preview(res.model, String(rawBp.name ?? res.model.name ?? "model"), res.qa);
      const fmt = resolveAssetFormat(a.format as AssetFormat | undefined, p.mode);
      const usesMeshes = JSON.stringify(res.model).includes('"RGbloxMesh"');
      const meshInfo = {
        ...(res.pendingMeshes ? { pending_meshes: res.pendingMeshes, pending_note: "left out until their mesh ids are recorded (model_build mode=meshes)" } : {}),
        ...(usesMeshes && fmt !== "luau" ? { mesh_note: "Studio does not let scripts or sync set MeshId; format=luau creates the MeshParts through AssetService and is the route to use (a .model.json MeshPart is unverified)." } : {}),
      };
      const safeName = String((rawBp.name ?? res.model.name ?? "Model").replace(/[^A-Za-z0-9_-]/g, "_"));
      const luauCode = fmt === "luau" ? emitLuauBuilder({ ...res.model, name: safeName }, `RGblox 3D builder: ${safeName}`) : undefined;
      if (!a.write) {
        return ok(`Dry run 3D model (${fmt}): ${res.qa.partCount} part(s), ${res.qa.issues.length} QA issue(s), tier=${res.qa.complexityTier}.`, {
          dry_run: true,
          format: fmt,
          project_mode: p.mode,
          qa: res.qa,
          ...meshInfo,
          ...(luauCode ? { luau: luauCode } : {}),
        });
      }
      const outRel =
        typeof a.output === "string" && a.output.trim()
          ? a.output
          : fmt === "luau"
            ? `src/shared/${safeName}Builder.luau`
            : `src/workspace/${safeName}.model.json`;
      const out = resolve(rootAbs, outRel);
      const expectedExt = fmt === "luau" ? ".luau" : ".model.json";
      if (!out.startsWith(rootAbs + sep) || !out.endsWith(expectedExt)) {
        return fail(`output must be a ${expectedExt} path inside the project for format=${fmt}`);
      }
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, luauCode ?? prettyJson(res.model));
      const rel = relative(rootAbs, out).split(sep).join(posix.sep);
      const land = studioLanding(rootAbs, rel, fmt === "luau" ? undefined : "Workspace");
      return ok(`Wrote ${rel} (${res.qa.partCount} parts, ${res.qa.issues.length} QA issue(s), ${fmt}).${land.note}`, { file: rel, ...land.data, format: fmt, project_mode: p.mode, qa: res.qa, ...meshInfo });
    },
  );

  reg(
    "gui_build",
    {
      description: "Build themed Roblox GUIs (10 ForgeGUI-style themes, 10 styles, 12 palettes or one from the game's own colours, 17 screen kits, 246 original icons drawn natively or from one uploaded atlas, 9-slice, Luau tween controller) as .model.json or --!strict Luau with 21-rule UX QA (no emoji: writes refused); inspect existing GUI, list presets, or render the icon atlas.",
      inputSchema: {
        project_dir: projectDirArg,
        mode: z.enum(["build", "inspect", "presets", "icons", "design"]).optional().describe("build (default), inspect (.model.json GUI QA), presets, icons (list; write=true renders the atlas; atlas_image records its upload), or design (a .design.json in file)."),
        template: z.enum(GUI_TEMPLATES as unknown as [string, ...string[]]).optional().describe("Screen kit: hud, shop, inventory, settings, dialog, quest-log, leaderboard, daily-reward, gacha-summon, battle-pass, combat-hud, character-loadout, main-menu, pause, results, codes, rebirth."),
        theme: z.union([z.string(), z.record(z.string(), z.unknown())]).optional().describe("Theme name, or { base, style, palette or palette_from (1-3 hex: accent, secondary, background), mode (dark|light), tokens }."),
        blueprint: z.record(z.string(), z.unknown()).optional().describe("Custom GUI blueprint object (merged with template/theme if provided)."),
        format: z.enum(["auto", "model.json", "luau"]).optional().describe("Output format: auto (adapts to project mode), model.json, or --!strict luau builder."),
        output: z.string().optional().describe("Relative .model.json or .luau path inside project (for write=true)."),
        write: z.boolean().optional().describe("Write output (and controller if emit_controller) to disk (default false: dry-run QA)."),
        emit_controller: z.boolean().optional().describe("Also generate a --!strict LocalScript: button tweens, and for each root panel with a CloseButton a backdrop, Esc/ButtonB close of the topmost modal and gamepad focus."),
        controller_output: z.string().optional().describe("Relative .luau path inside project for controller (when write=true & emit_controller=true)."),
        file: z.string().optional().describe("Existing .model.json path inside project (for mode=inspect)."),
        icon_set: z.string().optional().describe("Icon atlas name under assets/ui/icons (default icons); build reads it, mode=icons writes it."),
        icons: z.array(z.string()).optional().describe("mode=icons: icon names to render (default the 64 core icons; name extended ones to add them)."),
        icon_finish: z.enum(ICON_FINISHES).optional().describe("mode=icons: 3d (default: thick, lit from the top left, glints, navy outline), chunky (outline + drop shadow), outlined, shaded, flat, sticker, silhouette, duotone, render (offline 3D render of modelled objects: studio light, materials, no outline; slower), pack (the owner's icon pack style; slower). Rendering again keeps the finish recorded in the atlas manifest unless given."),
        icon_cell: z.union([z.literal(ICON_CELLS[0]), z.literal(ICON_CELLS[1]), z.literal(ICON_CELLS[2])]).optional().describe("mode=icons: atlas cell size in px (default 128, or the one recorded in the atlas manifest)."),
        icon_ink: z.string().optional().describe("mode=icons: #RRGGBB of system icons and of all icons in silhouette/duotone (default #FFFFFF, tintable by ImageColor3)."),
        icon_colors: z
          .record(z.string(), z.record(z.string(), z.string()))
          .optional()
          .describe('mode=icons: per-icon role colours, e.g. {"coin":{"base":"#FFB703","accent":"#9A5E12"}} (roles base, accent, shade, light); replaces the set for this render, {} clears. Both default to assets/ui/style.json icon_palette, then the manifest\'s recorded palette.'),
        atlas_image: z.string().optional().describe("mode=icons: asset id of the uploaded atlas PNG, recorded in its manifest (write=true)."),
        design_action: z.enum(["validate", "compile", "preview", "inspect"]).optional().describe("mode=design: validate (default; QA of every mode), compile (screens + controllers), preview (offline HTML), inspect."),
        design_mode: z.string().optional().describe("mode=design: document mode (default the first)."),
        design_node: z.string().optional().describe("mode=design inspect: frame or frame/node id."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (a) => {
      const mode = (a.mode as "build" | "inspect" | "presets" | "icons" | "design" | undefined) ?? "build";
      if (mode === "presets") {
        return ok(`GUI presets: ${Object.keys(GUI_THEMES).length} themes, ${GUI_STYLES.length} styles, ${Object.keys(GUI_PALETTES).length} palettes, ${GUI_TEMPLATES.length} templates, ${GUI_NODE_KINDS.length} node kinds, ${GUI_QA_RULES.length} QA rules.`, {
          themes: GUI_THEMES,
          styles: GUI_STYLES,
          palettes: GUI_PALETTES,
          templates: GUI_TEMPLATES,
          node_kinds: GUI_NODE_KINDS,
          qa_rules: GUI_QA_RULES,
          rarity_colors: RARITY_COLORS,
          viewports: VIEWPORT_PRESETS,
        });
      }
      const p = openProject(ctx, a.project_dir as string | undefined);
      const rootAbs = resolve(p.root);
      if (mode === "icons") return iconsMode(rootAbs, a);
      if (mode === "design") {
        const set = checkIconSet(a.icon_set);
        if (typeof set !== "string") return fail(set.error);
        const stored = readIconAtlas(rootAbs, set);
        return designMode(rootAbs, a, p.mode, { atlas: stored.manifest, atlasStale: stored.stale, ...(stored.invalid ? { atlasError: `${iconSetPaths(set).manifest}: ${stored.invalid}` } : {}) });
      }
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
      const iconSet = checkIconSet(a.icon_set);
      if (typeof iconSet !== "string") return fail(iconSet.error);
      const stored = readIconAtlas(rootAbs, iconSet);
      const res = compileGui(rawBp, {
        atlas: stored.manifest,
        atlasStale: stored.stale,
        ...(stored.invalid ? { atlasError: `${iconSetPaths(iconSet).manifest}: ${stored.invalid}` } : {}),
      });
      const fmt = resolveAssetFormat(a.format as AssetFormat | undefined, p.mode);
      const safeScreen = String(res.model.name ?? "AppGui").replace(/[^A-Za-z0-9_-]/g, "_");
      const luauCode = fmt === "luau" ? emitLuauBuilder(res.model, `RGblox GUI builder (${res.theme}): ${safeScreen}`) : undefined;
      if (!a.write) {
        // A dry run reports QA and counts, not the compiled tree (ADR-036 B1): write=true writes everything.
        const luauLines = luauCode ? luauCode.split("\n").length : undefined;
        return ok(`Dry run GUI (${res.theme}, ${fmt}): grade ${res.qa.grade} (${res.qa.score}/100), ${res.qa.guiObjectCount} GuiObject(s), ${res.qa.issues.length} issue(s).${luauLines ? ` write=true writes the ${luauLines}-line --!strict builder.` : ""}`, {
          dry_run: true,
          format: fmt,
          project_mode: p.mode,
          theme: res.theme,
          qa: res.qa,
          ...(luauLines ? { luau_lines: luauLines } : {}),
          ...(res.controller ? { controller: res.controller } : {}),
        });
      }
      const emoji = res.qa.issues.filter((i) => i.code === "emoji-text");
      if (emoji.length > 0) {
        return fail(
          `Not written: emoji or pictographic symbols in ${emoji.map((i) => i.node).join(", ")}. Use plain words or an icon node; RGblox never writes emoji into a GUI.`,
          { qa: res.qa },
        );
      }
      const outRel =
        typeof a.output === "string" && a.output.trim()
          ? a.output
          : fmt === "luau"
            ? `src/client/${safeScreen}Builder.luau`
            : `src/gui/${safeScreen}.model.json`;
      const out = resolve(rootAbs, outRel);
      const expectedExt = fmt === "luau" ? ".luau" : ".model.json";
      if (!out.startsWith(rootAbs + sep) || !out.endsWith(expectedExt)) {
        return fail(`output must be a ${expectedExt} path inside the project for format=${fmt}`);
      }
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, luauCode ?? prettyJson(res.model));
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
      const land = studioLanding(rootAbs, rel, fmt === "luau" ? undefined : "StarterGui");
      return ok(
        `Wrote ${rel}${controllerRel ? ` and ${controllerRel}` : ""} (grade ${res.qa.grade}, ${res.qa.score}/100, ${fmt}).${land.note}`,
        { file: rel, ...land.data, ...(controllerRel ? { controller_file: controllerRel } : {}), format: fmt, project_mode: p.mode, theme: res.theme, qa: res.qa },
      );
    },
  );

  reg(
    "world_build",
    {
      description: "Build AAA Roblox world zones (10 biomes, 8 lighting/Clouds moods with LightingStyle and wind, smooth voxel Terrain Luau, sightlines) as .model.json or --!strict Luau with 11-rule World QA, inspect worlds, or list presets.",
      inputSchema: {
        project_dir: projectDirArg,
        mode: z.enum(["build", "lighting", "inspect", "presets"]).optional().describe("build (default), lighting (LightingStyle rig + wind + Atmosphere/Clouds/PostFX), inspect (.model.json World QA), or presets."),
        biome: z.enum(WORLD_BIOMES as unknown as [string, ...string[]]).optional().describe("Biome preset: tropical-island, cyber-city-hub, japanese-sanctuary, haunted-manor-grounds, tactical-arena, fashion-plaza, desert-canyon, snowy-peaks, volcanic-crater, enchanted-forest."),
        lighting: z.enum(Object.keys(LIGHTING_PRESETS) as [string, ...string[]]).optional().describe("Lighting mood: golden-hour, cyberpunk-night, stylized-day, horror-fog, cozy-dusk, arctic-crisp, volcanic-ember, glam-pastel, lookdev-stage (neutral, for judging PBR meshes), cinematic-day, moody-night."),
        world: z.record(z.string(), z.unknown()).optional().describe("Custom WorldBlueprint object (zones, size, seed, style, biome, lighting, lightingOverrides)."),
        format: z.enum(["auto", "model.json", "luau"]).optional().describe("Output format: auto (adapts to project mode), model.json, or --!strict luau builder."),
        emit_terrain: z.boolean().optional().describe("Emit --!strict chunked math.noise Workspace.Terrain Luau generator (default true in dry-run preview)."),
        emit_lighting_script: z.boolean().optional().describe("Also emit --!strict Lighting/Atmosphere/Clouds/PostFX setup Luau script."),
        output: z.string().optional().describe("Relative .model.json or .luau path inside project (for write=true)."),
        terrain_output: z.string().optional().describe("Relative .luau path inside project for Terrain generator (when write=true)."),
        lighting_output: z.string().optional().describe("Relative .luau path inside project for Lighting applier (when write=true)."),
        write: z.boolean().optional().describe("Write output files to disk (default false: dry-run QA)."),
        file: z.string().optional().describe("Existing .model.json path inside project (for mode=inspect)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => {
      const mode = (a.mode as "build" | "lighting" | "inspect" | "presets" | undefined) ?? "build";
      if (mode === "presets") {
        return ok(`World presets: ${WORLD_BIOMES.length} biomes, ${Object.keys(LIGHTING_PRESETS).length} lighting moods, ${MODEL3D_NODE_KINDS.length} 3D node kinds.`, {
          biomes: WORLD_BIOMES,
          lighting_moods: Object.keys(LIGHTING_PRESETS),
          lighting_presets: LIGHTING_PRESETS,
          zone_roles: ["spawn", "landmark", "midground", "prop", "path"],
          node_kinds: MODEL3D_NODE_KINDS,
        });
      }
      const p = openProject(ctx, a.project_dir as string | undefined);
      const rootAbs = resolve(p.root);
      if (mode === "lighting") {
        const rig = compileLightingRig(a.lighting as LightingMood | undefined);
        const safeMood = rig.mood.replace(/[^A-Za-z0-9_-]/g, "_");
        if (!a.write) {
          return ok(`Dry run lighting rig (${rig.mood}, LightingStyle ${String(rig.lightingProps.LightingStyle)}): ${rig.children.length} effect/sky child(ren).`, {
            dry_run: true,
            mood: rig.mood,
            lighting_props: rig.lightingProps,
            children: rig.children,
            luau: rig.luauApplier,
          });
        }
        const lOutRel = typeof a.lighting_output === "string" && a.lighting_output.trim()
          ? a.lighting_output
          : typeof a.output === "string" && a.output.trim()
            ? a.output
            : `src/server/${safeMood}Lighting.luau`;
        const lOut = resolve(rootAbs, lOutRel);
        if (!lOut.startsWith(rootAbs + sep) || !lOut.endsWith(".luau")) return fail("lighting output must be a .luau path inside the project");
        mkdirSync(dirname(lOut), { recursive: true });
        writeFileSync(lOut, rig.luauApplier);
        const rel = relative(rootAbs, lOut).split(sep).join(posix.sep);
        return ok(`Wrote lighting applier ${rel} (${rig.mood}).`, { file: rel, mood: rig.mood, lighting_props: rig.lightingProps });
      }
      if (mode === "inspect") {
        if (typeof a.file !== "string" || !a.file.trim()) return fail("mode=inspect requires file (relative .model.json path).");
        const target = resolve(rootAbs, a.file);
        if (!target.startsWith(rootAbs + sep) || !target.endsWith(".model.json")) return fail("file must be a .model.json path inside the project");
        if (!existsSync(target)) return fail(`File not found: ${a.file}`);
        const model = JSON.parse(readFileSync(target, "utf8")) as RojoModelNode;
        const qa = analyzeWorld(model);
        return ok(`World QA ${a.file}: grade ${qa.grade} (${qa.score}/100), ${qa.zoneCount} zone(s), ${qa.totalParts} part(s), ${qa.issues.length} issue(s).`, { file: a.file, qa });
      }

      const rawBp = (a.world ? { ...(a.world as Record<string, unknown>) } : {}) as WorldBlueprint;
      if (a.biome && !rawBp.biome) rawBp.biome = a.biome as WorldBiomeName;
      if (a.lighting && !rawBp.lighting) rawBp.lighting = a.lighting as LightingMood;
      if (a.emit_terrain !== undefined && rawBp.emitTerrain === undefined) rawBp.emitTerrain = Boolean(a.emit_terrain);
      if (a.emit_lighting_script !== undefined && rawBp.emitLightingScript === undefined) rawBp.emitLightingScript = Boolean(a.emit_lighting_script);
      if (!rawBp.biome && (!rawBp.zones || rawBp.zones.length === 0)) rawBp.biome = "tropical-island";

      const res = compileWorld(rawBp);
      const fmt = resolveAssetFormat(a.format as AssetFormat | undefined, p.mode);
      const safeName = String((rawBp.name ?? res.model.name ?? "World").replace(/[^A-Za-z0-9_-]/g, "_"));
      const luauCode = fmt === "luau" ? emitLuauBuilder({ ...res.model, name: safeName }, `RGblox World builder: ${safeName} (${res.biome})`) : undefined;

      if (!a.write) {
        return ok(`Dry run world (${res.biome}, ${res.lightingMood}, ${fmt}): grade ${res.qa.grade} (${res.qa.score}/100), ${res.qa.zoneCount} zone(s), ${res.qa.totalParts} part(s).`, {
          dry_run: true,
          format: fmt,
          project_mode: p.mode,
          biome: res.biome,
          lighting_mood: res.lightingMood,
          lighting_props: res.lightingRig.lightingProps,
          qa: res.qa,
          ...(luauCode ? { luau: luauCode } : {}),
          ...(res.terrainScript ? { terrain_luau: res.terrainScript } : {}),
          ...(rawBp.emitLightingScript ? { lighting_luau: res.lightingRig.luauApplier } : {}),
        });
      }

      const outRel = typeof a.output === "string" && a.output.trim()
        ? a.output
        : fmt === "luau"
          ? `src/shared/${safeName}World.luau`
          : `src/workspace/${safeName}.model.json`;
      const out = resolve(rootAbs, outRel);
      const expectedExt = fmt === "luau" ? ".luau" : ".model.json";
      if (!out.startsWith(rootAbs + sep) || !out.endsWith(expectedExt)) {
        return fail(`output must be a ${expectedExt} path inside the project for format=${fmt}`);
      }
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, luauCode ?? prettyJson(res.model));
      const rel = relative(rootAbs, out).split(sep).join(posix.sep);

      let terrainRel: string | undefined;
      if (res.terrainScript && (a.emit_terrain === true || typeof a.terrain_output === "string")) {
        const tOutRel = typeof a.terrain_output === "string" && a.terrain_output.trim()
          ? a.terrain_output
          : `src/server/${safeName}Terrain.luau`;
        const tOut = resolve(rootAbs, tOutRel);
        if (!tOut.startsWith(rootAbs + sep) || !tOut.endsWith(".luau")) return fail("terrain_output must be a .luau path inside the project");
        mkdirSync(dirname(tOut), { recursive: true });
        writeFileSync(tOut, res.terrainScript);
        terrainRel = relative(rootAbs, tOut).split(sep).join(posix.sep);
      }

      let lightingRel: string | undefined;
      if (a.emit_lighting_script === true || typeof a.lighting_output === "string") {
        const lOutRel = typeof a.lighting_output === "string" && a.lighting_output.trim()
          ? a.lighting_output
          : `src/server/${safeName}Lighting.luau`;
        const lOut = resolve(rootAbs, lOutRel);
        if (!lOut.startsWith(rootAbs + sep) || !lOut.endsWith(".luau")) return fail("lighting_output must be a .luau path inside the project");
        mkdirSync(dirname(lOut), { recursive: true });
        writeFileSync(lOut, res.lightingRig.luauApplier);
        lightingRel = relative(rootAbs, lOut).split(sep).join(posix.sep);
      }

      const land = studioLanding(rootAbs, rel, fmt === "luau" ? undefined : "Workspace");
      return ok(
        `Wrote ${rel}${terrainRel ? `, ${terrainRel}` : ""}${lightingRel ? `, ${lightingRel}` : ""} (grade ${res.qa.grade}, ${res.qa.score}/100, ${fmt}).${land.note}`,
        {
          file: rel,
          ...land.data,
          ...(terrainRel ? { terrain_file: terrainRel } : {}),
          ...(lightingRel ? { lighting_file: lightingRel } : {}),
          format: fmt,
          project_mode: p.mode,
          biome: res.biome,
          lighting_mood: res.lightingMood,
          qa: res.qa,
        },
      );
    },
  );

  reg(
    "anim_build",
    {
      description: "Build character animations like an engine animation toolset: 37 procedural R15/R6 clips, 9 packs, custom keyframes with markers, AnimGraph state machine (blend spaces, directional strafes, crouch, swim, sit) driver, IK driver, 15-rule Anim QA. Dry run unless write=true; publishing ids stays manual.",
      inputSchema: animBuildSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => animBuild(ctx, a),
  );

  reg(
    "vfx_build",
    {
      description: "Build Niagara-style VFX systems (particles, beams, trails, shells, lights, timeline, quality tiers): 63 presets from master to basic craft, 17 mutation-aura variants, ink variants, 12 generated particle and ribbon texture sheets, 7 generated meshes with spin, custom systems, bundles, VfxPlayer runtime with projectiles, 21-rule VFX QA, PNG preview frames to look at before Studio. Dry run unless write=true.",
      inputSchema: vfxBuildSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => vfxBuild(ctx, a),
  );

  reg(
    "sfx_build",
    {
      description: "Build sound kits RGblox synthesizes itself: 50 presets (UI, pickups, combat, magic, sci-fi, movement, footsteps, ambience), 13 packs, procedural music loops (6 genres), custom recipes or own asset ids, one sound atlas to upload once, SfxPlayer on Roblox's Audio API, 17-rule SFX QA. Dry run unless write=true.",
      inputSchema: sfxBuildSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (a) => sfxBuild(ctx, a),
  );

  return names;
}
