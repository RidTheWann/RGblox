/**
 * MockStudio: a fake Roblox Studio MCP server (stdio) for headless tests.
 *
 * Tool names and the schemas of list_roblox_studios, get_studio_state, get_console_output, search_game_tree and
 * execute_luau follow the shapes published in Roblox/roblox-studio-agent-plugin evals/mocks/macos/_tools.json.
 * Schemas marked ASSUMED (multi_edit, script_read, start_stop_play, ...) are not published; RGblox must not rely
 * on them without the Desktop selftest.
 *
 * execute_luau runs the real code in Lune (@lune/roblox) against a place file per Studio instance.
 *
 * Env: MOCK_STUDIO_DIR (required, state dir), MOCK_STUDIO_STUDIOS (JSON [{id,name}]), MOCK_STUDIO_LUNE or
 * RGBLOX_LUNE (lune binary), MOCK_STUDIO_SANDBOX=1 (simulate the execute_luau capability sandbox for script writes),
 * MOCK_STUDIO_PLACE_ID (number, default 1234567890).
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const runner = join(here, "lune-runner.luau");
const stateDir = process.env.MOCK_STUDIO_DIR ?? join(process.cwd(), ".mock-studio");
mkdirSync(stateDir, { recursive: true });
const lune = process.env.MOCK_STUDIO_LUNE ?? process.env.RGBLOX_LUNE ?? "lune";
const studios: Array<{ id: string; name: string }> = process.env.MOCK_STUDIO_STUDIOS
  ? JSON.parse(process.env.MOCK_STUDIO_STUDIOS)
  : [{ id: "studio-1", name: "MockPlace (placeId 1234567890)" }];
const sandbox = process.env.MOCK_STUDIO_SANDBOX === "1";
const callLog = join(stateDir, "calls.jsonl");

const studioIdProp = { description: "Selects Roblox Studio instance, use the list_roblox_studios tool to get available instances", type: "string" };
const datamodelProp = { description: "The target datamodel to operate on.", enum: ["Edit", "Client", "Server"], type: "string" };
const obj = (properties: Record<string, unknown>, required: string[]) => ({ $schema: "http://json-schema.org/draft-07/schema#", type: "object", properties, required });

const TOOLS = [
  { name: "list_roblox_studios", description: "Lists the connected Roblox Studio instances.", inputSchema: obj({}, []) },
  { name: "get_studio_state", description: "Get the state of the studio.", inputSchema: obj({ studio_id: studioIdProp }, ["studio_id"]) },
  { name: "get_console_output", description: "Get the console output from the Studio output log.", inputSchema: obj({ studio_id: studioIdProp }, ["studio_id"]) },
  {
    name: "search_game_tree",
    description: "Explore the Roblox game hierarchy tree with flat JSON output.",
    inputSchema: obj({ datamodel_type: datamodelProp, head_limit: { type: "number" }, instance_type: { type: "string" }, keywords: { type: "string" }, max_depth: { type: "number" }, path: { type: "string" }, studio_id: studioIdProp }, ["datamodel_type", "studio_id"]),
  },
  { name: "execute_luau", description: "Executes Luau code in Roblox Studio.", inputSchema: obj({ code: { type: "string" }, datamodel_type: datamodelProp, studio_id: studioIdProp }, ["code", "datamodel_type", "studio_id"]) },
  // ASSUMED schemas below.
  {
    name: "multi_edit",
    description: "ASSUMED SCHEMA. Applies multiple edits to a script in one operation.",
    inputSchema: obj(
      { path: { type: "string" }, edits: { type: "array", items: { type: "object", properties: { old_string: { type: "string" }, new_string: { type: "string" } }, required: ["old_string", "new_string"] } }, datamodel_type: datamodelProp, studio_id: studioIdProp },
      ["path", "edits", "studio_id"],
    ),
  },
  { name: "script_read", description: "ASSUMED SCHEMA. Reads a script.", inputSchema: obj({ path: { type: "string" }, studio_id: studioIdProp }, ["path", "studio_id"]) },
  { name: "inspect_instance", description: "ASSUMED SCHEMA.", inputSchema: obj({ path: { type: "string" }, studio_id: studioIdProp }, ["path", "studio_id"]) },
  { name: "start_stop_play", description: "ASSUMED SCHEMA. Starts or stops playtesting.", inputSchema: obj({ start: { type: "boolean" }, studio_id: studioIdProp }, ["start", "studio_id"]) },
  { name: "screen_capture", description: "ASSUMED SCHEMA.", inputSchema: obj({ studio_id: studioIdProp }, ["studio_id"]) },
  { name: "character_navigation", description: "ASSUMED SCHEMA.", inputSchema: obj({ target: { type: "string" }, studio_id: studioIdProp }, ["studio_id"]) },
  { name: "user_keyboard_input", description: "ASSUMED SCHEMA.", inputSchema: obj({ actions: { type: "array" }, studio_id: studioIdProp }, ["studio_id"]) },
  { name: "user_mouse_input", description: "ASSUMED SCHEMA.", inputSchema: obj({ actions: { type: "array" }, studio_id: studioIdProp }, ["studio_id"]) },
  { name: "save_place", description: "ASSUMED SCHEMA. Saves the place (mock records it).", inputSchema: obj({ studio_id: studioIdProp }, ["studio_id"]) },
];

const playing = new Map<string, boolean>();
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function text(t: string, isError = false) {
  return { content: [{ type: "text", text: t }], isError };
}

function placeFile(id: string, datamodel: string): string {
  const base = join(stateDir, `${id.replace(/[^A-Za-z0-9_-]/g, "_")}.rbxl`);
  if (datamodel === "Edit") return base;
  return base.replace(/\.rbxl$/, ".play.rbxl");
}

function consoleFile(id: string): string {
  return join(stateDir, `${id.replace(/[^A-Za-z0-9_-]/g, "_")}.console.txt`);
}

function runLuau(id: string, code: string, datamodel: string): { ok: boolean; result?: string; error?: string } {
  const codeFile = join(stateDir, `code-${process.pid}-${Date.now()}.luau`);
  writeFileSync(codeFile, code);
  const place = placeFile(id, datamodel);
  const r = spawnSync(lune, ["run", runner, place, codeFile, datamodel, "1"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout) return { ok: false, error: `mock runner failed: ${r.stderr || r.error?.message}` };
  const line = r.stdout.trim().split(/\r?\n/).pop() ?? "{}";
  const resp = JSON.parse(line) as { ok: boolean; result?: string; error?: string; logs?: string[] | Record<string, never> };
  const logs = Array.isArray(resp.logs) ? resp.logs : [];
  if (logs.length) appendFileSync(consoleFile(id), logs.join("\n") + "\n");
  return resp;
}

function luauString(s: string): string {
  let level = 0;
  while ((s + "]" + "=".repeat(level) + "]").indexOf("]" + "=".repeat(level) + "]") !== s.length) level++;
  const eq = "=".repeat(level);
  return `[${eq}[${s.startsWith("\n") || s.startsWith("\r") ? "\n" : ""}${s}]${eq}]`;
}

function dotPathToLuau(path: string): string {
  const segs = path.replace(/^game\./, "").split(".");
  return `game:GetService(${luauString(segs[0]!)})` + segs.slice(1).map((s) => `:FindFirstChild(${luauString(s)})`).join("");
}

const server = new Server({ name: "MockStudio", version: "0.0.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const name = req.params.name;
  const args = (req.params.arguments ?? {}) as Record<string, unknown>;
  appendFileSync(callLog, JSON.stringify({ name, args: { ...args, code: typeof args.code === "string" ? (args.code as string).split("\n")[0] : undefined } }) + "\n");
  if (name === "list_roblox_studios") return text(JSON.stringify(studios));
  const id = String(args.studio_id ?? "");
  if (!studios.some((s) => s.id === id)) return text(`Unknown studio_id "${id}". Call list_roblox_studios.`, true);
  switch (name) {
    case "get_studio_state":
      return text(JSON.stringify({ playState: playing.get(id) ? "Play" : "Edit", availableDataModels: playing.get(id) ? ["Edit", "Server", "Client"] : ["Edit"] }));
    case "get_console_output":
      return text(existsSync(consoleFile(id)) ? readFileSync(consoleFile(id), "utf8") : "(no output)");
    case "execute_luau": {
      const dm = String(args.datamodel_type ?? "Edit");
      if (dm !== "Edit" && !playing.get(id)) return text(`Datamodel ${dm} is not available; start play first.`, true);
      const code = String(args.code ?? "");
      if (sandbox && /kind=apply/.test(code.split("\n")[0] ?? "") && /"src":/.test(code)) {
        return text("Error: lacking capability LoadUnownedAsset (mock sandbox): script source writes are blocked", true);
      }
      const r = runLuau(id, code, dm);
      return r.ok ? text(r.result ?? "nil") : text(r.error ?? "error", true);
    }
    case "script_read":
    case "multi_edit": {
      const path = String(args.path ?? "");
      const read = runLuau(id, `local s = ${dotPathToLuau(path)} return s and s.Source or "\\0missing"`, "Edit");
      if (!read.ok) return text(read.error ?? "error", true);
      if (name === "script_read") return read.result === "\0missing" ? text(`Script not found: ${path}`, true) : text(read.result ?? "");
      let src = read.result === "\0missing" ? "" : (read.result ?? "");
      for (const e of (args.edits ?? []) as Array<{ old_string: string; new_string: string }>) {
        if (e.old_string === "") src = e.new_string + src;
        else if (src.includes(e.old_string)) src = src.replace(e.old_string, () => e.new_string);
        else return text(`old_string not found in ${path}`, true);
      }
      const w = runLuau(id, `local s = ${dotPathToLuau(path)} if not s then error("create not supported by mock") end s.Source = ${luauString(src)} return "ok"`, "Edit");
      return w.ok ? text(`Edited ${path}`) : text(w.error ?? "error", true);
    }
    case "search_game_tree": {
      const p = typeof args.path === "string" && args.path ? dotPathToLuau(String(args.path)) : "game";
      const r = runLuau(id, `local root = ${p} local out = {} for _, c in ipairs(root:GetChildren()) do table.insert(out, c.Name .. ":" .. c.ClassName) end return table.concat(out, "\\n")`, "Edit");
      return r.ok ? text(r.result ?? "") : text(r.error ?? "error", true);
    }
    case "inspect_instance": {
      const r = runLuau(id, `local i = ${dotPathToLuau(String(args.path ?? ""))} return i and (i.ClassName .. " " .. i:GetFullName()) or "not found"`, "Edit");
      return r.ok ? text(r.result ?? "") : text(r.error ?? "error", true);
    }
    case "start_stop_play": {
      const start = args.start === true;
      if (start) {
        if (existsSync(placeFile(id, "Edit"))) copyFileSync(placeFile(id, "Edit"), placeFile(id, "Server"));
        playing.set(id, true);
        return text("Play started");
      }
      playing.set(id, false);
      return text("Play stopped");
    }
    case "screen_capture":
      return { content: [{ type: "image", data: PNG_1PX, mimeType: "image/png" }] };
    case "character_navigation":
    case "user_keyboard_input":
    case "user_mouse_input":
      return playing.get(id) ? text("ok") : text("Not in play mode", true);
    case "save_place":
      appendFileSync(join(stateDir, "saves.txt"), `${id}\n`);
      return text("Saved");
    default:
      return text(`Unknown tool ${name}`, true);
  }
});

await server.connect(new StdioServerTransport());
