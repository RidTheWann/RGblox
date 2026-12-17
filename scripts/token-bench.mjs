#!/usr/bin/env node
// Token benchmark (ADR-036): what RGblox puts in a model's context, measured in bytes, offline and without a model.
//
//   1. Fixed context, by part: the tools/list the server sends, its instructions, every skill and agent description
//      (frontmatter `description`) and plugins/rgblox/rules/AGENTS.md.
//   2. Scripted tasks replayed over real MCP stdio against MockStudio (a fake Studio whose Luau runs in Lune) on a copy
//      of the native-basic fixture: per task, the bytes the model writes (tool-call arguments), the bytes it reads
//      (tool results; image data counted apart) and the call count.
//
// Bytes are exact. Tokens are an ESTIMATE: bytes / 4 (a common average for English prose and JSON; real tokenizers
// differ by content), printed only as a guide. No tokenizer package is used.
//
// Usage (repo root): node scripts/token-bench.mjs [--server dist|src] [--fixed-only] [--json <file>]
//   --server dist (default) runs the shipped bundle plugins/rgblox/dist/rgblox-mcp.mjs; src runs the sources.
//   --fixed-only measures part 1 only (no Lune needed). --transcript <file> also saves every result text.
//   --budget <file> writes the measured figures as the budget tests/token-budget.test.ts holds the server to: run it
//   only on purpose (a change that is meant to cost more, or a saving), and say why in the commit.
// The lane-* tasks run one builder request on the usual way and on token-saver's fast lane (ADR-038); the bench fails
// unless both lanes write byte-identical files.
// Needs `npm ci --ignore-scripts` in packages/mcp-server, and for part 2 Lune on PATH (or RGBLOX_LUNE).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const pkg = join(root, "packages", "mcp-server");
const plugin = join(root, "plugins", "rgblox");
const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const serverKind = opt("--server") ?? "dist";
const fixedOnly = argv.includes("--fixed-only");
const jsonOut = opt("--json");
const transcriptOut = opt("--transcript");
const budgetOut = opt("--budget");
const serverArgs = serverKind === "src" ? [join(pkg, "src", "main.ts")] : [join(plugin, "dist", "rgblox-mcp.mjs")];

export const BYTES_PER_TOKEN = 4;
const bytes = (s) => Buffer.byteLength(s, "utf8");

const sdk = join(pkg, "node_modules", "@modelcontextprotocol", "sdk", "dist", "esm");
const { Client } = await import(pathToFileURL(join(sdk, "client", "index.js")).href);
const { StdioClientTransport } = await import(pathToFileURL(join(sdk, "client", "stdio.js")).href);

/** The frontmatter `description` of a markdown file (single line, as the repo writes them). */
function description(file) {
  const text = readFileSync(file, "utf8");
  const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
  return /^description:\s*(.*)$/m.exec(fm)?.[1] ?? "";
}

function which(bin) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [bin], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : undefined;
}

async function connect(cwd, env) {
  const transport = new StdioClientTransport({ command: process.execPath, args: serverArgs, cwd, stderr: "pipe", env });
  const client = new Client({ name: "rgblox-token-bench", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

// 1. Fixed context.
const baseEnv = { PATH: process.env.PATH ?? "", RGBLOX_TRANSPORT: "plan-only" };
const fixedClient = await connect(root, baseEnv);
const { tools } = await fixedClient.listTools();
const instructions = fixedClient.getInstructions() ?? "";
await fixedClient.close();
const skillsDir = join(plugin, "skills");
const skills = readdirSync(skillsDir)
  .filter((d) => existsSync(join(skillsDir, d, "SKILL.md")))
  .sort()
  .map((d) => ({ name: d, bytes: bytes(description(join(skillsDir, d, "SKILL.md"))) }));
const agentsDir = join(plugin, "agents");
const agents = readdirSync(agentsDir)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map((f) => ({ name: f.replace(/\.md$/, ""), bytes: bytes(description(join(agentsDir, f))) }));
const toolRows = tools.map((t) => ({ name: t.name, bytes: bytes(JSON.stringify(t)) }));
const sum = (rows) => rows.reduce((a, r) => a + r.bytes, 0);
const fixed = {
  tools: { bytes: bytes(JSON.stringify(tools)), count: tools.length, by_tool: toolRows },
  instructions: { bytes: bytes(instructions) },
  skill_descriptions: { bytes: sum(skills), count: skills.length, by_skill: skills },
  agent_descriptions: { bytes: sum(agents), count: agents.length, by_agent: agents },
  rules: { bytes: bytes(readFileSync(join(plugin, "rules", "AGENTS.md"), "utf8")) },
};
fixed.total = fixed.tools.bytes + fixed.instructions.bytes + fixed.skill_descriptions.bytes + fixed.agent_descriptions.bytes + fixed.rules.bytes;

// 2. Tasks.
/** A small custom shop panel, as a model would write it for gui_build. */
const CUSTOM_GUI = {
  name: "SwordShop",
  theme: { base: "fantasy", style: "chunky" },
  emitController: true,
  children: [
    {
      kind: "panel",
      name: "ShopPanel",
      pos: [0.5, 0.5],
      size: [0.6, 0.7],
      anchor: [0.5, 0.5],
      aspectRatio: 1.4,
      children: [
        { kind: "header", name: "Header", pos: [0.5, 0], size: [1, 0.16], anchor: [0.5, 0], title: "Blacksmith", showClose: true },
        {
          kind: "grid",
          name: "Swords",
          pos: [0.5, 0.2],
          size: [0.92, 0.62],
          anchor: [0.5, 0],
          items: [
            { name: "Iron Sword", icon: "sword", price: 120, rarity: "common" },
            { name: "Ember Blade", icon: "sword", price: 900, rarity: "epic" },
            { name: "Frost Edge", icon: "sword", price: 650, rarity: "rare" },
          ],
        },
        { kind: "currency", name: "Gold", pos: [0.04, 0.86], size: [0.3, 0.1], amount: "2,450", icon: "coin" },
        { kind: "button", name: "BuyButton", pos: [0.96, 0.86], size: [0.28, 0.1], anchor: [1, 0], text: "Buy", variant: "success", icon: "cart" },
      ],
    },
  ],
};

/**
 * Each task is what one finished request costs: the calls a model makes, in order. `{ plan_hash }` in an argument is
 * replaced by the plan hash of the task's previous studio_push answer. `setup` runs first and is not counted.
 */
const TASKS = [
  {
    name: "push-with-delete",
    what: "first sync, then a file deleted in the project: diff, dry run, confirm",
    setup: async (call, project) => {
      const dry = await call("studio_push", {});
      await call("studio_push", { confirm: planHash(dry) });
      unlinkSync(join(project, "src", "workspace", "Greeting.txt"));
    },
    calls: [["studio_diff", {}], ["studio_push", {}], ["studio_push", { confirm: "{plan_hash}" }]],
  },
  { name: "hud", what: "gui_build HUD: dry run, then write", calls: [["gui_build", { template: "hud", theme: "simulator" }], ["gui_build", { template: "hud", theme: "simulator", write: true }]] },
  {
    name: "custom-gui",
    what: "gui_build from a hand-written blueprint: dry run, then write (the model sends the blueprint twice)",
    calls: [["gui_build", { blueprint: CUSTOM_GUI }], ["gui_build", { blueprint: CUSTOM_GUI, write: true }]],
  },
  { name: "model", what: "model_build shrine: dry run, then write", calls: [["model_build", { template: "anime-shrine" }], ["model_build", { template: "anime-shrine", write: true }]] },
  {
    name: "world",
    what: "world_build island: dry run, then write",
    calls: [["world_build", { biome: "tropical-island", lighting: "golden-hour" }], ["world_build", { biome: "tropical-island", lighting: "golden-hour", write: true }]],
  },
  { name: "animation", what: "anim_build sword pack: dry run, then write", calls: [["anim_build", { pack: "sword-fighter" }], ["anim_build", { pack: "sword-fighter", write: true }]] },
  {
    name: "effect",
    what: "vfx_build slash: dry run, preview frames, then write",
    calls: [["vfx_build", { preset: "slash-arc" }], ["vfx_build", { preset: "slash-arc", mode: "preview" }], ["vfx_build", { preset: "slash-arc", write: true }]],
  },
  {
    name: "design",
    what: "gui_build mode=design on a shipped demo: validate, compile dry run, then write (the document is never sent)",
    setup: async (_call, project) => {
      const from = join(pkg, "..", "..", "plugins", "rgblox", "skills", "game-ui-pipeline", "assets", "design");
      for (const f of ["library.design.json", "main-menu-settings.design.json"]) cpSync(join(from, f), join(project, "design", f));
    },
    calls: [
      ["gui_build", { mode: "design", file: "design/main-menu-settings.design.json" }],
      ["gui_build", { mode: "design", file: "design/main-menu-settings.design.json", design_action: "compile" }],
      ["gui_build", { mode: "design", file: "design/main-menu-settings.design.json", design_action: "compile", write: true }],
    ],
  },
  { name: "sound", what: "sfx_build UI kit: dry run, then write", calls: [["sfx_build", { pack: "ui" }], ["sfx_build", { pack: "ui", write: true }]] },
  { name: "verify", what: "verify_static ladder", calls: [["verify_static", {}]] },
  { name: "inspect", what: "project_inspect, then GUI QA of the written HUD", calls: [["project_inspect", {}], ["gui_build", { mode: "inspect", file: "src/gui/MainHud.model.json" }]] },
  { name: "skill-load", what: "list skills, load the ui skill", calls: [["skill_load", {}], ["skill_load", { name: "ui" }]] },
  {
    name: "compact-prompt",
    what: "compile a shorthand, strip a reply",
    calls: [
      ["compact_prompt", { input: "ui: a shop with three swords and a close button" }],
      ["compact_prompt", { mode: "strip", input: "Sure! Here is the code:\n```luau\nprint(1)\n```\nLet me know if you need anything else." }],
    ],
  },
];

/**
 * Fast lane (ADR-038): one builder shorthand, the usual way and the fast lane. Both load token-saver (the shorthand
 * loads it) and end in the same write call. The usual way also loads the builder's skill and dry-runs first, and for
 * an effect looks at preview frames. It is modelled on the low side: it leaves out the project_inspect and presets
 * steps the builder skills also name.
 */
const LANES = [
  { name: "ui", skill: "ui", write: ["gui_build", { template: "shop", theme: "fantasy", write: true }] },
  { name: "3d", skill: "modeling-3d", write: ["model_build", { template: "fps-cover-kit", write: true }] },
  { name: "world", skill: "world-lighting", write: ["world_build", { biome: "snowy-peaks", lighting: "arctic-crisp", emit_terrain: true, emit_lighting_script: true, write: true }] },
  { name: "anim", skill: "animation", write: ["anim_build", { pack: "brawler", write: true }] },
  { name: "fx", skill: "vfx", preview: true, write: ["vfx_build", { preset: "fireball", write: true }] },
];
for (const lane of LANES) {
  const [tool, args] = lane.write;
  const { write: _write, ...dry } = args;
  const tokenSaver = ["skill_load", { name: "token-saver" }];
  TASKS.push(
    {
      name: `lane-${lane.name}-usual`,
      lane: lane.name,
      what: `${tool}: token-saver, the ${lane.skill} skill, dry run${lane.preview ? ", preview" : ""}, write`,
      calls: [tokenSaver, ["skill_load", { name: lane.skill }], [tool, dry], ...(lane.preview ? [[tool, { ...dry, mode: "preview" }]] : []), lane.write],
    },
    { name: `lane-${lane.name}-fast`, lane: lane.name, what: `${tool}: token-saver, then the write as the first build call`, calls: [tokenSaver, lane.write] },
  );
}

/** sha256 of every file a write result names (relative paths), to hold both lanes to byte-identical output. */
function writtenFiles(project, text) {
  const nl = text.indexOf("\n");
  const data = nl < 0 ? {} : JSON.parse(text.slice(nl + 1));
  const files = [data.file, data.controller_file, data.terrain_file, data.lighting_file, ...(data.runtimes ?? []).map((r) => r.file)].filter((f) => typeof f === "string");
  return Object.fromEntries(files.sort().map((f) => [f, createHash("sha256").update(readFileSync(join(project, f))).digest("hex")]));
}

/** Image tokens, ESTIMATED as width x height / 750 (Anthropic's published rule of thumb) from the PNG header. */
function imageTokenEstimate(base64) {
  const head = Buffer.from(base64.slice(0, 64), "base64");
  if (head.toString("ascii", 1, 4) !== "PNG") return 0;
  return Math.round((head.readUInt32BE(16) * head.readUInt32BE(20)) / 750);
}

function planHash(entry) {
  const nl = entry.text.indexOf("\n");
  return JSON.parse(entry.text.slice(nl + 1)).plan_hash;
}

const results = [];
const transcript = [];
if (!fixedOnly) {
  const lune = process.env.RGBLOX_LUNE ?? which("lune");
  if (!lune) {
    console.error("Lune not found: put lune on PATH or set RGBLOX_LUNE, or pass --fixed-only.");
    process.exit(1);
  }
  const project = mkdtempSync(join(tmpdir(), "rgblox-bench-"));
  const state = mkdtempSync(join(tmpdir(), "rgblox-bench-mock-"));
  cpSync(join(pkg, "tests", "fixtures", "native-basic"), project, { recursive: true });
  const client = await connect(project, {
    ...process.env,
    RGBLOX_GUARD: "",
    RGBLOX_STUDIO_COMMAND: JSON.stringify([process.execPath, join(pkg, "mock-studio", "server.ts")]),
    MOCK_STUDIO_DIR: state,
    MOCK_STUDIO_LUNE: lune,
  });
  // Paths and step timings vary from machine to machine and run to run: timings are counted as one digit, and a
  // tool's install path (project_inspect's rojo.binary) as a placeholder.
  const scrub = (s) =>
    s.split(project).join("<game>").split(state).join("<mock>").replace(/"(ms|duration_ms)":\d+/g, '"$1":0').replace(/"binary":"[^"]*"/g, '"binary":"<bin>"');
  async function call(name, args) {
    const r = await client.callTool({ name, arguments: args });
    const parts = r.content ?? [];
    const text = scrub(parts.filter((p) => p.type === "text").map((p) => p.text).join("\n"));
    const images = parts.filter((p) => p.type === "image");
    const imageBytes = images.reduce((a, p) => a + bytes(p.data), 0);
    const imageTokens = images.reduce((a, p) => a + imageTokenEstimate(p.data), 0);
    return { tool: name, args, text, imageBytes, imageTokens, isError: r.isError === true };
  }
  try {
    for (const task of TASKS) {
      if (task.setup) await task.setup(call, project);
      const calls = [];
      let last;
      for (const [name, rawArgs] of task.calls) {
        const args = JSON.parse(JSON.stringify(rawArgs).replace('"{plan_hash}"', () => JSON.stringify(planHash(last))));
        const e = await call(name, args);
        if (name === "studio_push") last = e;
        transcript.push({ task: task.name, tool: name, args, text: e.text });
        if (task.lane && args.write) task.outputs = writtenFiles(project, e.text.split("<game>").join(project));
        calls.push({ tool: name, args_bytes: bytes(JSON.stringify(args)), result_bytes: bytes(e.text), image_bytes: e.imageBytes, image_tokens: e.imageTokens, error: e.isError, summary: e.text.split("\n")[0] });
      }
      // What the model reads over the task: before each step (each call, and the final answer) it reads the fixed
      // context and everything said so far. Cache discounts are not applied: cached bytes are cheaper, not free.
      let history = 0;
      let context = 0;
      for (const c of calls) {
        context += fixed.total + history;
        history += c.args_bytes + c.result_bytes;
      }
      context += fixed.total + history;
      results.push({
        name: task.name,
        context_bytes: context,
        what: task.what,
        calls: calls.length,
        written_bytes: calls.reduce((a, c) => a + c.args_bytes, 0),
        read_bytes: calls.reduce((a, c) => a + c.result_bytes, 0),
        image_bytes: calls.reduce((a, c) => a + c.image_bytes, 0),
        image_tokens_estimate: calls.reduce((a, c) => a + c.image_tokens, 0),
        ...(task.outputs ? { outputs: task.outputs } : {}),
        detail: calls,
      });
    }
  } finally {
    await client.close();
    rmSync(project, { recursive: true, force: true });
    rmSync(state, { recursive: true, force: true });
  }
}

const lanes = LANES.map((l) => {
  const usual = results.find((t) => t.name === `lane-${l.name}-usual`);
  const fast = results.find((t) => t.name === `lane-${l.name}-fast`);
  if (!usual || !fast) return undefined;
  const identical = Object.keys(usual.outputs ?? {}).length > 0 && JSON.stringify(usual.outputs) === JSON.stringify(fast.outputs);
  const delta = (k) => ({ usual: usual[k], fast: fast[k] });
  return { lane: l.name, identical_outputs: identical, files: Object.keys(fast.outputs ?? {}), calls: delta("calls"), written_bytes: delta("written_bytes"), read_bytes: delta("read_bytes"), image_tokens_estimate: delta("image_tokens_estimate"), context_bytes: delta("context_bytes") };
}).filter(Boolean);

const report = {
  server: serverKind,
  bytes_per_token_estimate: BYTES_PER_TOKEN,
  fixed,
  tasks: results,
  lanes,
  task_totals: {
    calls: results.reduce((a, t) => a + t.calls, 0),
    written_bytes: results.reduce((a, t) => a + t.written_bytes, 0),
    read_bytes: results.reduce((a, t) => a + t.read_bytes, 0),
    image_bytes: results.reduce((a, t) => a + t.image_bytes, 0),
    image_tokens_estimate: results.reduce((a, t) => a + t.image_tokens_estimate, 0),
    context_bytes: results.reduce((a, t) => a + t.context_bytes, 0),
  },
};
if (transcriptOut) writeFileSync(transcriptOut, `${JSON.stringify(transcript, null, 2)}\n`);
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify(report, null, 2)}\n`);
if (budgetOut) {
  if (fixedOnly) throw new Error("--budget needs the tasks: drop --fixed-only");
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
  const budget = {
    note: "Upper bounds for tests/token-budget.test.ts, written by scripts/token-bench.mjs --budget (ADR-036). Change only on purpose, with the reason in the commit.",
    fixed: { tools: fixed.tools.bytes, instructions: fixed.instructions.bytes, skill_descriptions: fixed.skill_descriptions.bytes, agent_descriptions: fixed.agent_descriptions.bytes, rules: fixed.rules.bytes, total: fixed.total },
    tasks: Object.fromEntries(results.map((t) => [t.name, pick(t, ["calls", "written_bytes", "read_bytes", "image_tokens_estimate", "context_bytes"])])),
  };
  writeFileSync(budgetOut, `${JSON.stringify(budget, null, 2)}\n`);
}

const tok = (b) => `~${Math.round(b / BYTES_PER_TOKEN).toLocaleString("en-US")}`;
const pad = (s, n) => String(s).padEnd(n);
const num = (n) => String(n.toLocaleString("en-US")).padStart(9);
console.log(`Fixed context (${serverKind}); tokens are estimates at ${BYTES_PER_TOKEN} bytes each`);
for (const [k, v] of Object.entries({ tools: fixed.tools, instructions: fixed.instructions, skill_descriptions: fixed.skill_descriptions, agent_descriptions: fixed.agent_descriptions, rules: fixed.rules })) {
  console.log(`  ${pad(k, 20)}${num(v.bytes)} B ${tok(v.bytes)} tok`);
}
console.log(`  ${pad("total", 20)}${num(fixed.total)} B ${tok(fixed.total)} tok`);
if (results.length) {
  console.log("Tasks: calls, written bytes (arguments), read bytes (results), image bytes, context bytes (fixed + history read at each step)");
  for (const t of results) console.log(`  ${pad(t.name, 18)}${String(t.calls).padStart(3)}${num(t.written_bytes)}${num(t.read_bytes)}${num(t.image_bytes)}${num(t.context_bytes).padStart(11)}`);
  const tt = report.task_totals;
  console.log(`  images: ${tt.image_bytes.toLocaleString("en-US")} B of base64, ~${tt.image_tokens_estimate.toLocaleString("en-US")} tok (estimate: width x height / 750)`);
  console.log(`  ${pad("total", 18)}${String(tt.calls).padStart(3)}${num(tt.written_bytes)}${num(tt.read_bytes)}${num(tt.image_bytes)}${num(tt.context_bytes).padStart(11)} (~${Math.round(tt.context_bytes / BYTES_PER_TOKEN).toLocaleString("en-US")} tok)`);
}
if (lanes.length) {
  console.log("Fast lane vs usual way (ADR-038): calls, read bytes, image tokens (estimate), context bytes; outputs byte-identical?");
  for (const l of lanes) {
    const f = (k) => `${l[k].usual.toLocaleString("en-US")} -> ${l[k].fast.toLocaleString("en-US")}`;
    console.log(`  ${pad(l.lane, 6)} calls ${f("calls")}, read ${f("read_bytes")}, images ${f("image_tokens_estimate")}, context ${f("context_bytes")}; identical: ${l.identical_outputs ? "yes" : "NO"}`);
  }
  if (lanes.some((l) => !l.identical_outputs)) {
    console.error("The fast lane wrote different files from the usual way: it must change the wait, never the result.");
    process.exitCode = 1;
  }
}
