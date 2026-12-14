import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix, relative, resolve, sep } from "node:path";
import { ensureStateDir } from "../core/state.ts";
import { walk } from "../project/load.ts";
import { buildSourcemap } from "../project/sourcemap.ts";
import type { LoadedProject } from "../project/types.ts";
import { INSTALL_HINTS, run, which } from "../util/exec.ts";
import { checkApiNames, explainFindings, loadRobloxApi } from "./api-names.ts";
import { resolveDefinitions } from "./definitions.ts";

export type StepName = "schema" | "stylua" | "selene" | "analyze" | "tests";
export const ALL_STEPS: StepName[] = ["schema", "stylua", "selene", "analyze", "tests"];

export interface Finding {
  file: string;
  line?: number;
  col?: number;
  severity: "error" | "warning";
  code: string;
  message: string;
}

export interface StepResult {
  step: StepName;
  status: "passed" | "failed" | "skipped" | "error";
  ms: number;
  count: number;
  findings: Finding[];
  note?: string;
}

export interface LadderOptions {
  steps?: StepName[];
  files?: string[];
  downloadDefinitions?: boolean;
  maxFindings?: number;
  env?: NodeJS.ProcessEnv;
}

function rel(root: string, abs: string): string {
  return relative(root, abs).split(sep).join(posix.sep);
}

export function projectLuauFiles(project: LoadedProject): string[] {
  const files = new Set<string>();
  walk(project.tree, (n) => {
    for (const f of n.filePaths) if (/\.luau?$/.test(f)) files.add(f);
  });
  return [...files].sort();
}

function listTests(project: LoadedProject): string[] {
  const dir = join(project.root, "tests");
  const out: string[] = [];
  const visit = (d: string): void => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const abs = join(d, e.name);
      if (e.isDirectory()) visit(abs);
      else if (/\.(spec|test)\.luau$/.test(e.name)) out.push(rel(project.root, abs));
    }
  };
  visit(dir);
  return out.sort();
}

const ANALYZE_LINE = /^(.*?)(?: \[[^\]]*\])?:(\d+):(\d+)(?:-\d+)?: \((\w+)\) ([A-Za-z]+): (.*)$/;

export function parseAnalyzeOutput(text: string, root: string): Finding[] {
  const out: Finding[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = ANALYZE_LINE.exec(line.trim());
    if (!m) continue;
    const file = m[1]!.startsWith("/") || /^[A-Za-z]:\\/.test(m[1]!) ? rel(root, m[1]!) : m[1]!.split(sep).join(posix.sep);
    const code = m[5]!;
    out.push({ file, line: Number(m[2]), col: Number(m[3]), severity: code === "TypeError" || code === "SyntaxError" ? "error" : "warning", code, message: m[6]! });
  }
  return out;
}

export function parseSeleneOutput(text: string): Finding[] {
  const out: Finding[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("{")) continue;
    try {
      const d = JSON.parse(line) as { type?: string; severity?: string; code?: string; message?: string; primary_label?: { filename?: string; span?: { start_line?: number; start_column?: number } } };
      if (d.type !== "Diagnostic") continue;
      const f: Finding = {
        file: (d.primary_label?.filename ?? "?").split(sep).join(posix.sep),
        severity: d.severity === "Error" ? "error" : "warning",
        code: d.code ?? "selene",
        message: d.message ?? "",
      };
      if (d.primary_label?.span?.start_line !== undefined) f.line = d.primary_label.span.start_line + 1;
      if (d.primary_label?.span?.start_column !== undefined) f.col = d.primary_label.span.start_column + 1;
      out.push(f);
    } catch {
      // ignore non-JSON lines
    }
  }
  return out;
}

export function parseStyluaOutput(text: string): Finding[] {
  const out: Finding[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("{")) continue;
    try {
      const d = JSON.parse(line) as { file?: string; mismatches?: Array<{ original_start_line?: number }> };
      if (!d.file) continue;
      const f: Finding = { file: d.file.split(sep).join(posix.sep), severity: "warning", code: "format", message: `${d.mismatches?.length ?? 1} formatting difference(s); StyLua would rewrite this file` };
      const first = d.mismatches?.[0]?.original_start_line;
      if (first !== undefined) f.line = first + 1;
      out.push(f);
    } catch {
      // ignore
    }
  }
  return out;
}

export async function runLadder(project: LoadedProject, opts: LadderOptions = {}): Promise<{ ok: boolean; steps: StepResult[]; files: number }> {
  const env = opts.env ?? process.env;
  const steps = opts.steps?.length ? opts.steps : ALL_STEPS;
  const cfg = project.config.verify ?? {};
  const max = opts.maxFindings ?? 50;
  const files = (opts.files?.length ? opts.files.map((f) => rel(project.root, resolve(project.root, f))) : projectLuauFiles(project)).filter((f) => !f.startsWith(".."));
  const results: StepResult[] = [];
  const finish = (step: StepName, start: number, status: StepResult["status"], findings: Finding[], note?: string): void => {
    const r: StepResult = { step, status, ms: Date.now() - start, count: findings.length, findings: findings.slice(0, max) };
    if (note) r.note = note;
    results.push(r);
  };

  for (const step of steps) {
    const start = Date.now();
    if (step === "schema") {
      const f: Finding[] = project.issues.map((i) => ({ file: i.file ?? project.projectFile, severity: i.severity, code: i.code, message: i.message }));
      finish("schema", start, f.some((x) => x.severity === "error") ? "failed" : "passed", f);
      continue;
    }
    if (files.length === 0 && step !== "tests") {
      finish(step, start, "skipped", [], "no Luau files in the project tree");
      continue;
    }
    if (step === "stylua") {
      if (cfg.stylua === false) { finish(step, start, "skipped", [], "disabled in rgblox.json"); continue; }
      const bin = which("stylua", env);
      if (!bin) { finish(step, start, "skipped", [], `StyLua not found. Install: ${INSTALL_HINTS.stylua}`); continue; }
      const r = await run(bin, ["--check", "--output-format=json", ...files], { cwd: project.root, env });
      const f = parseStyluaOutput(r.stdout);
      if (r.code !== 0 && f.length === 0) { finish(step, start, "error", [], `stylua exited ${r.code}: ${r.stderr.slice(0, 300)}`); continue; }
      finish(step, start, f.length ? "failed" : "passed", f);
      continue;
    }
    if (step === "selene") {
      if (cfg.selene === false) { finish(step, start, "skipped", [], "disabled in rgblox.json"); continue; }
      const bin = which("selene", env);
      if (!bin) { finish(step, start, "skipped", [], `selene not found. Install: ${INSTALL_HINTS.selene}`); continue; }
      if (!existsSync(join(project.root, "selene.toml"))) { finish(step, start, "skipped", [], 'No selene.toml; add one with std = "roblox" (/rgblox:init writes it)'); continue; }
      const r = await run(bin, ["--display-style", "json2", ...files], { cwd: project.root, env });
      const f = parseSeleneOutput(r.stdout);
      if (r.code !== 0 && f.length === 0) { finish(step, start, "error", [], `selene exited ${r.code}: ${(r.stderr || r.stdout).slice(0, 400)}`); continue; }
      const warnings = f.filter((x) => x.severity === "warning").length;
      finish(step, start, f.some((x) => x.severity === "error") ? "failed" : "passed", f, warnings ? `${warnings} warning(s)` : undefined);
      continue;
    }
    if (step === "analyze") {
      if (cfg.analyze === false) { finish(step, start, "skipped", [], "disabled in rgblox.json"); continue; }
      const bin = which("luau-lsp", env);
      const defs = await resolveDefinitions({ projectRoot: project.root, configured: (cfg as { definitions?: string }).definitions, allowDownload: opts.downloadDefinitions === true, env });
      const api = defs.path ? loadRobloxApi(defs.path) : undefined;
      if (!bin) {
        const missing = `luau-lsp not found. Install: ${INSTALL_HINTS["luau-lsp"]}`;
        if (!api) { finish(step, start, "skipped", [], defs.path ? missing : `${missing}. ${defs.note}`); continue; }
        // Without luau-lsp, check the Roblox API names models most often invent, offline (ADR-044).
        const f = files.flatMap((file) => {
          try {
            return checkApiNames(readFileSync(join(project.root, file), "utf8"), file, api);
          } catch {
            return [];
          }
        });
        finish(step, start, f.length ? "failed" : "passed", f, `${missing}; checked only Roblox API names (Instance.new, GetService, Enum) against definitions: ${defs.source}`);
        continue;
      }
      if (!defs.path) { finish(step, start, "skipped", [], defs.note); continue; }
      const smPath = join(ensureStateDir(project.root), "sourcemap.json");
      writeFileSync(smPath, JSON.stringify(buildSourcemap(project.tree, true)));
      const args = ["analyze", `--sourcemap=${smPath}`, `--definitions=@roblox=${defs.path}`, "--formatter=plain"];
      if (existsSync(join(project.root, ".luaurc"))) args.push(`--base-luaurc=${join(project.root, ".luaurc")}`);
      const r = await run(bin, [...args, ...files], { cwd: project.root, env, timeoutMs: 300_000 });
      const f = explainFindings(parseAnalyzeOutput(r.stdout + "\n" + r.stderr, project.root), api);
      if (r.code !== 0 && r.code !== 1 && f.length === 0) { finish(step, start, "error", [], `luau-lsp exited ${r.code}: ${r.stderr.slice(0, 300)}`); continue; }
      finish(step, start, f.some((x) => x.severity === "error") ? "failed" : "passed", f, `definitions: ${defs.source}${f.length ? `; ${f.filter((x) => x.severity === "warning").length} lint warning(s)` : ""}`);
      continue;
    }
    if (step === "tests") {
      if (cfg.tests === false) { finish(step, start, "skipped", [], "disabled in rgblox.json"); continue; }
      const tests = listTests(project);
      if (tests.length === 0) { finish(step, start, "skipped", [], "no tests/**/*.spec.luau files"); continue; }
      const bin = which("lune", env);
      if (!bin) { finish(step, start, "skipped", [], `Lune not found. Install: ${INSTALL_HINTS.lune}`); continue; }
      const f: Finding[] = [];
      for (const t of tests) {
        const r = await run(bin, ["run", t], { cwd: project.root, env, timeoutMs: 120_000 });
        if (r.code !== 0) f.push({ file: t, severity: "error", code: r.timedOut ? "timeout" : "test-failed", message: (r.stderr || r.stdout).trim().split(/\r?\n/).slice(-6).join(" | ").slice(0, 500) });
      }
      finish(step, start, f.length ? "failed" : "passed", f, `${tests.length} test file(s)`);
      continue;
    }
  }
  return { ok: results.every((r) => r.status === "passed" || r.status === "skipped"), steps: results, files: files.length };
}
