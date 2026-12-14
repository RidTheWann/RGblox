import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { loadProject } from "../project/load.ts";
import { buildSourcemap } from "../project/sourcemap.ts";
import { ensureStateDir } from "../core/state.ts";
import { INSTALL_HINTS, run, which } from "../util/exec.ts";
import { checkApiNames, explainFindings, loadRobloxApi } from "../verify/api-names.ts";
import { resolveDefinitions } from "../verify/definitions.ts";
import { parseAnalyzeOutput, parseSeleneOutput, type Finding } from "../verify/ladder.ts";
import { normalizeHookInput, type HookInput } from "./guard.ts";

/** Walk up from a file to the nearest RGblox/Rojo game folder. */
export function findGameRoot(file: string, maxUp = 10): string | undefined {
  let dir = dirname(resolve(file));
  for (let i = 0; i < maxUp; i++) {
    if (existsSync(join(dir, "rgblox.json")) || existsSync(join(dir, "default.project.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
  return undefined;
}

export interface FormatOutcome {
  context?: string;
}

function noticeOnce(sessionId: string | undefined, key: string): boolean {
  if (!sessionId) return true;
  const marker = join(tmpdir(), `rgblox-notice-${sessionId.replace(/[^A-Za-z0-9-]/g, "")}-${key}`);
  if (existsSync(marker)) return false;
  try {
    writeFileSync(marker, "1");
  } catch {
    // ignore
  }
  return true;
}

/**
 * PostToolUse on Write/Edit/MultiEdit (or Antigravity write_file/edit_file): StyLua (in place), selene and luau-lsp
 * analyze on the edited Luau file; without luau-lsp, the Roblox API name check (ADR-044). Fails open.
 */
export async function formatHook(input: HookInput, env: NodeJS.ProcessEnv = process.env): Promise<FormatOutcome> {
  const norm = normalizeHookInput(input);
  const file =
    typeof norm.toolInput.file_path === "string"
      ? norm.toolInput.file_path
      : typeof norm.toolInput.Path === "string"
        ? norm.toolInput.Path
        : typeof norm.toolInput.TargetFile === "string"
          ? norm.toolInput.TargetFile
          : typeof norm.toolInput.path === "string"
            ? norm.toolInput.path
            : undefined;
  if (!file) return {};
  const abs = resolve(norm.cwd ?? process.cwd(), file);
  const isLuau = abs.endsWith(".luau");
  const root = findGameRoot(abs);
  if (!isLuau && !(abs.endsWith(".lua") && root)) return {};
  if (!existsSync(abs)) return {};
  const cwd = root ?? dirname(abs);
  const relFile = relative(cwd, abs).split(sep).join(posix.sep);
  const lines: string[] = [];
  const missing: string[] = [];

  const stylua = which("stylua", env);
  if (stylua) {
    const check = await run(stylua, ["--check", relFile], { cwd, env, timeoutMs: 20_000 });
    if (check.code === 1) {
      const fix = await run(stylua, [relFile], { cwd, env, timeoutMs: 20_000 });
      if (fix.code === 0) lines.push(`StyLua reformatted ${relFile}. Re-read the file before editing it again.`);
      else lines.push(`StyLua could not format ${relFile}: ${fix.stderr.trim().slice(0, 300)}`);
    } else if (check.code !== 0) {
      lines.push(`StyLua: ${check.stderr.trim().slice(0, 300)}`);
    }
  } else missing.push(`stylua (${INSTALL_HINTS.stylua})`);

  const findings: Finding[] = [];
  const selene = which("selene", env);
  if (selene && existsSync(join(cwd, "selene.toml"))) {
    const r = await run(selene, ["--display-style", "json2", relFile], { cwd, env, timeoutMs: 30_000 });
    findings.push(...parseSeleneOutput(r.stdout));
    if (r.code !== 0 && !r.stdout.includes('"type":"Summary"')) lines.push(`selene did not run: ${(r.stderr || r.stdout).trim().split("\n")[0]?.slice(0, 200)}`);
  } else if (!selene) missing.push(`selene (${INSTALL_HINTS.selene})`);

  const lsp = which("luau-lsp", env);
  const defs = root ? await resolveDefinitions({ projectRoot: root, allowDownload: false, env }) : undefined;
  const api = defs?.path ? loadRobloxApi(defs.path) : undefined;
  if (lsp && root && defs) {
    if (defs.path) {
      try {
        const project = loadProject(root);
        const sm = join(ensureStateDir(root), "sourcemap.json");
        writeFileSync(sm, JSON.stringify(buildSourcemap(project.tree, true)));
        const args = ["analyze", `--sourcemap=${sm}`, `--definitions=@roblox=${defs.path}`, "--formatter=plain"];
        if (existsSync(join(root, ".luaurc"))) args.push(`--base-luaurc=${join(root, ".luaurc")}`);
        const r = await run(lsp, [...args, relFile], { cwd, env, timeoutMs: 45_000 });
        findings.push(...explainFindings(parseAnalyzeOutput(r.stdout + "\n" + r.stderr, cwd), api));
      } catch (e) {
        lines.push(`luau-lsp analyze skipped: ${(e as Error).message.slice(0, 200)}`);
      }
    } else if (noticeOnce(norm.sessionId, "defs")) {
      lines.push("Type checking skipped: Roblox definitions are not cached yet. Run verify_static with download_definitions: true once.");
    }
  } else if (!lsp) {
    missing.push(`luau-lsp (${INSTALL_HINTS["luau-lsp"]})`);
    // Without luau-lsp, the Roblox API names models most often invent are still checked, offline (ADR-044).
    if (api) findings.push(...checkApiNames(readFileSync(abs, "utf8"), relFile, api));
    else if (root && noticeOnce(norm.sessionId, "defs")) {
      lines.push("Roblox API names unchecked: definitions are not cached yet. Run verify_static with download_definitions: true once.");
    }
  }

  if (findings.length) {
    const shown = findings.slice(0, 15).map((f) => `${f.file}${f.line ? ":" + f.line : ""} ${f.severity} ${f.code}: ${f.message}`);
    lines.push(`RGblox checks on ${relFile}: ${findings.length} finding(s)`, ...shown);
    if (findings.length > 15) lines.push(`... ${findings.length - 15} more (run verify_static)`);
  }
  if (missing.length && noticeOnce(norm.sessionId, "missing")) {
    lines.push(`RGblox edit checks skipped for missing tools: ${missing.join(", ")}. /rgblox:doctor lists the toolchain.`);
  }
  return lines.length ? { context: lines.join("\n") } : {};
}
