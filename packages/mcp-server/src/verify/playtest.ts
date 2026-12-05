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
 *   {"move_to": "Workspace.Goal" | {"args": {...}}}  character_navigation (args inferred from Studio's live schema)
 *   {"keys": [...actions] | {"args": {...}}}          user_keyboard_input
 *   {"mouse": [...actions] | {"args": {...}}}         user_mouse_input
 *   {"wait_until": {"datamodel": "Server", "code": "return <condition>", "timeout": 10, "interval": 0.5}}
 *                                                     polls the code until it returns true (timeout at most 60 s)
 *   {"call": "<studio tool>", "args": {...}, "expect_contains": "..."}   a Studio tool on PLAYTEST_ALLOWED_TOOLS
 *
 * Scenarios reach Studio over RGblox's own connection, which the client's guard never sees, so only an allowlist of
 * read-only, playtest and input tools may be called (ADR-015): tools Roblox adds later stay closed until listed here.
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

/** Studio tools a scenario's `call` step may use (everything else, including future tools, is refused). */
export const PLAYTEST_ALLOWED_TOOLS: ReadonlySet<string> = new Set([
  "get_studio_state",
  "get_console_output",
  "screen_capture",
  "character_navigation",
  "user_keyboard_input",
  "user_mouse_input",
  "search_game_tree",
  "inspect_instance",
  "script_read",
  "script_search",
  "script_grep",
  "list_roblox_studios",
]);

type SchemaProp = { type?: string | string[] };

/**
 * Arguments for an input tool from a scenario shorthand, using Studio's live schema (it is not published). A string
 * goes to a string property named like a path or target; a list of actions to an array property; [x, y, z] to an
 * array or object property named like a position. Undefined when nothing fits: the step then asks for explicit args.
 */
export function inferInputArgs(tools: ToolInfo[], tool: string, value: unknown): Record<string, unknown> | undefined {
  const props = (tools.find((t) => t.name === tool)?.inputSchema?.properties ?? {}) as Record<string, SchemaProp>;
  const entries = Object.entries(props).filter(([k]) => k !== "studio_id");
  const typed = (p: SchemaProp, t: string): boolean => (Array.isArray(p.type) ? p.type.includes(t) : p.type === t);
  const isVec = Array.isArray(value) && value.length === 3 && value.every((v) => typeof v === "number");
  if (typeof value === "string") {
    const hit = entries.find(([k, p]) => typed(p, "string") && /path|instance|target|destination/i.test(k));
    return hit ? { [hit[0]]: value } : undefined;
  }
  if (isVec) {
    const named = entries.filter(([k]) => /position|target|destination|point|location/i.test(k));
    const arr = named.find(([, p]) => typed(p, "array"));
    if (arr) return { [arr[0]]: value };
    const obj = named.find(([, p]) => typed(p, "object"));
    const [x, y, z] = value as number[];
    return obj ? { [obj[0]]: { x, y, z } } : undefined;
  }
  if (Array.isArray(value)) {
    const arr = entries.find(([, p]) => typed(p, "array"));
    return arr ? { [arr[0]]: value } : undefined;
  }
  return undefined;
}

const INPUT_STEPS: Record<string, string> = { move_to: "character_navigation", keys: "user_keyboard_input", mouse: "user_mouse_input" };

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
      if (INPUT_STEPS[kind]) {
        const tool = INPUT_STEPS[kind]!;
        const args = isPlainObject(body) && isPlainObject(body.args) ? (body.args as Record<string, unknown>) : inferInputArgs(tools, tool, body);
        if (!args) {
          record(i, kind, false, `Cannot infer ${tool} arguments from Studio's schema; give them explicitly: {"${kind}": {"args": {...}}}`);
          break;
        }
        const r = await session.call(tool, args, studio);
        record(i, kind, !r.isError, r.text);
        if (r.isError) break;
        continue;
      }
      if (kind === "wait_until") {
        const b = (isPlainObject(body) ? body : {}) as { datamodel?: string; code?: string; timeout?: number; interval?: number };
        const dm = b.datamodel ?? "Server";
        if (dm !== "Server" && dm !== "Client") {
          record(i, `wait_until(${dm})`, false, 'wait_until may only target the "Server" or "Client" datamodel');
          break;
        }
        const timeout = Math.min(Math.max(Number(b.timeout) || 10, 0.1), 60);
        const interval = Math.min(Math.max(Number(b.interval) || 0.5, 0.05), 10);
        const deadline = Date.now() + timeout * 1000;
        let last = "";
        let held = false;
        for (;;) {
          const r = await session.call("execute_luau", { code: String(b.code ?? ""), datamodel_type: dm }, studio);
          last = r.text.trim();
          if (!r.isError && last === "true") {
            held = true;
            break;
          }
          // Poll until the deadline itself, with a last check at it: breaking when the next sleep would pass the
          // deadline gave up a whole interval early (a 1 s timeout at 0.25 s steps stopped checking at 0.75 s).
          const remaining = deadline - Date.now();
          if (remaining <= 0) break;
          await sleep(Math.min(interval * 1000, remaining));
        }
        record(i, `wait_until(${dm})`, held, held ? undefined : `timed out after ${timeout}s; last result ${JSON.stringify(last.slice(0, 200))}`);
        if (!held) break;
        continue;
      }
      if (kind === "call") {
        const tool = String(body);
        if (!PLAYTEST_ALLOWED_TOOLS.has(tool)) {
          record(i, `call ${tool}`, false, `${tool} is not on the playtest allowlist (${[...PLAYTEST_ALLOWED_TOOLS].join(", ")}); use start_play/stop_play, luau, wait_until or the input steps`);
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
