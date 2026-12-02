import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix, relative, resolve, sep } from "node:path";
import { ensureStateDir } from "../core/state.ts";
import type { LoadedProject } from "../project/types.ts";
import type { StudioSession } from "../transport/session.ts";
import type { StudioInfo, ToolInfo } from "../transport/types.ts";
import { isPlainObject } from "../util/json.ts";

/**
 * Playtest scenarios: JSON files (default tests/playtest/*.json) run over Studio's own playtest tools.
 * Step forms (one key each):
 *   {"start_play": {}} | {"stop_play": {}}           start_stop_play (args inferred from Studio's schema, or "args")
 *   {"wait": 1.5}                                     seconds, max 60
 *   {"luau": {"datamodel": "Server", "code": "...", "expect": "text" | "expect_json": any}}
 *   {"console": {"expect_contains": "...", "expect_not_contains": "..."}}
 *   {"screenshot": {"args": {}}}                      screen_capture; images saved under .rgblox/playtest/
 *   {"call": "<studio tool>", "args": {...}, "expect_contains": "..."}   any other Studio tool, e.g. character_navigation
 */
export interface Scenario {
  name: string;
  steps: Array<Record<string, unknown>>;
}

export interface StepOutcome {
  index: number;
  step: string;
  ok: boolean;
  detail?: string;
}

export interface ScenarioResult {
  name: string;
  file: string;
  ok: boolean;
  steps: StepOutcome[];
  screenshots: string[];
  consoleTail?: string;
}

export const PLAYTEST_BLOCKED_TOOLS = new Set([
  "execute_luau",
  "save_place",
  "open_cloud_invoke",
  "upload_image",
  "insert_asset",
  "multi_edit",
  "auto_setup_avatar",
  "segment_mesh",
  "store_image",
  "create_skill",
  "edit_skill",
]);

export function listScenarios(project: LoadedProject): string[] {
  const rootAbs = resolve(project.root);
  const dir = resolve(rootAbs, project.config.playtest?.scenarios ?? "tests/playtest");
  if (dir !== rootAbs && !dir.startsWith(rootAbs + sep)) throw new Error("playtest.scenarios must be inside the project");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => relative(project.root, join(dir, f)).split(sep).join(posix.sep));
}

export function loadScenario(project: LoadedProject, file: string): Scenario {
  const abs = resolve(project.root, file);
  if (!abs.startsWith(resolve(project.root) + sep)) throw new Error("scenario must be inside the project");
  const raw = JSON.parse(readFileSync(abs, "utf8")) as unknown;
  if (!isPlainObject(raw) || !Array.isArray(raw.steps)) throw new Error(`${file}: a scenario needs "steps": [...]`);
  return { name: typeof raw.name === "string" ? raw.name : file, steps: raw.steps as Array<Record<string, unknown>> };
}

/** Build start_stop_play arguments from Studio's live schema (it is not published). */
export function startStopArgs(tools: ToolInfo[], start: boolean): Record<string, unknown> | undefined {
  const t = tools.find((x) => x.name === "start_stop_play");
  const props = (t?.inputSchema?.properties ?? {}) as Record<string, { type?: string; enum?: unknown[] }>;
  for (const [key, p] of Object.entries(props)) {
    if (key === "studio_id") continue;
    if (p.type === "boolean") return { [key]: start };
    if (Array.isArray(p.enum)) {
      const values = p.enum.map(String);
      const pick = values.find((v) => (start ? /^(start|play|run)/i.test(v) : /^(stop|end|edit)/i.test(v)));
      if (pick) return { [key]: pick };
    }
  }
  return Object.keys(props).filter((k) => k !== "studio_id").length === 0 ? {} : undefined;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function runScenario(session: StudioSession, studio: StudioInfo, project: LoadedProject, file: string): Promise<ScenarioResult> {
  const scenario = loadScenario(project, file);
  const tools = await session.tools();
  const outDir = join(ensureStateDir(project.root), "playtest", new Date().toISOString().replace(/[:.]/g, "-"));
  const result: ScenarioResult = { name: scenario.name, file, ok: true, steps: [], screenshots: [] };
  let playing = false;
  const record = (index: number, step: string, ok: boolean, detail?: string): void => {
    const o: StepOutcome = { index, step, ok };
    if (detail) o.detail = detail.slice(0, 600);
    result.steps.push(o);
    if (!ok) result.ok = false;
  };
  try {
    for (let i = 0; i < scenario.steps.length; i++) {
      const step = scenario.steps[i]!;
      const kind = Object.keys(step).find((k) => k !== "args" && !k.startsWith("expect")) ?? "?";
      const body = step[kind];
      if (kind === "start_play" || kind === "stop_play") {
        const start = kind === "start_play";
        const args = (isPlainObject(body) && isPlainObject(body.args) ? body.args : startStopArgs(tools, start)) as Record<string, unknown> | undefined;
        if (!args) {
          record(i, kind, false, "Cannot infer start_stop_play arguments from Studio's schema; give them explicitly: {\"start_play\": {\"args\": {...}}}");
          break;
        }
        const r = await session.call("start_stop_play", args, studio);
        playing = start ? !r.isError : playing && r.isError;
        record(i, kind, !r.isError, r.text);
        if (r.isError) break;
        continue;
      }
      if (kind === "wait") {
        const s = Math.min(Number(body) || 0, 60);
        await sleep(s * 1000);
        record(i, `wait ${s}s`, true);
        continue;
      }
      if (kind === "luau") {
        const b = (isPlainObject(body) ? body : {}) as { datamodel?: string; code?: string; expect?: string; expect_json?: unknown };
        const dm = b.datamodel ?? "Server";
        if (dm !== "Server" && dm !== "Client") {
          record(i, `luau(${dm})`, false, 'Playtest luau steps may only target "Server" or "Client" datamodel, not "Edit"');
          break;
        }
        const r = await session.call("execute_luau", { code: String(b.code ?? ""), datamodel_type: dm }, studio);
        let ok = !r.isError;
        let detail = r.text;
        if (ok && b.expect !== undefined) {
          ok = r.text.trim() === String(b.expect).trim();
          if (!ok) detail = `expected ${JSON.stringify(b.expect)}, got ${JSON.stringify(r.text.trim())}`;
        }
        if (ok && b.expect_json !== undefined) {
          try {
            ok = JSON.stringify(JSON.parse(r.text)) === JSON.stringify(b.expect_json);
          } catch {
            ok = false;
          }
          if (!ok) detail = `expected JSON ${JSON.stringify(b.expect_json)}, got ${r.text.trim().slice(0, 200)}`;
        }
        record(i, `luau(${dm})`, ok, detail);
        continue;
      }
      if (kind === "console") {
        const b = (isPlainObject(body) ? body : {}) as { expect_contains?: string; expect_not_contains?: string };
        const r = await session.call("get_console_output", {}, studio);
        result.consoleTail = r.text.slice(-2000);
        let ok = !r.isError;
        const problems: string[] = [];
        if (b.expect_contains && !r.text.includes(b.expect_contains)) problems.push(`missing "${b.expect_contains}"`);
        if (b.expect_not_contains && r.text.includes(b.expect_not_contains)) problems.push(`found "${b.expect_not_contains}"`);
        if (problems.length) ok = false;
        record(i, "console", ok, problems.join("; ") || undefined);
        continue;
      }
      if (kind === "screenshot") {
        const args = (isPlainObject(body) && isPlainObject(body.args) ? body.args : {}) as Record<string, unknown>;
        const r = await session.call("screen_capture", args, studio);
        for (const img of r.images ?? []) {
          mkdirSync(outDir, { recursive: true });
          const ext = img.mimeType.includes("png") ? "png" : img.mimeType.includes("jpeg") ? "jpg" : "bin";
          const file = join(outDir, `step${i}-${result.screenshots.length}.${ext}`);
          writeFileSync(file, Buffer.from(img.data, "base64"));
          result.screenshots.push(relative(project.root, file).split(sep).join(posix.sep));
        }
        record(i, "screenshot", !r.isError, r.isError ? r.text : `${r.images?.length ?? 0} image(s)`);
        continue;
      }
      if (kind === "call") {
        const tool = String(body);
        if (PLAYTEST_BLOCKED_TOOLS.has(tool) || tool.startsWith("generate_")) {
          record(i, `call ${tool}`, false, "Not allowed in scenarios: use a luau step for code; writes and uploads are out of scope for playtests");
          break;
        }
        const r = await session.call(tool, (isPlainObject(step.args) ? step.args : {}) as Record<string, unknown>, studio);
        let ok = !r.isError;
        const expect = step.expect_contains;
        if (ok && typeof expect === "string" && !r.text.includes(expect)) ok = false;
        record(i, `call ${tool}`, ok, r.text);
        continue;
      }
      record(i, kind, false, `Unknown step "${kind}"`);
      break;
    }
  } finally {
    if (playing) {
      const args = startStopArgs(tools, false) ?? {};
      await session.call("start_stop_play", args, studio).catch(() => undefined);
    }
  }
  return result;
}
