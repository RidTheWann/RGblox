#!/usr/bin/env node
// Regenerates the headless proof images the README shows (docs/evidence/headless/).
//
// What it does, all locally and without network or a model:
//   1. runs `npm test` in packages/mcp-server and keeps the summary (tests.txt);
//   2. starts the bundled server (plugins/rgblox/dist/rgblox-mcp.mjs) over real MCP stdio, points it at MockStudio
//      (a fake Studio whose execute_luau runs in Lune) and a copy of the native-basic fixture, calls the tools a
//      user's requests turn into, and records every result verbatim (transcript.json) plus the icon atlas it renders;
//   3. renders the recorded text into PNG cards with Playwright (optional: skipped with a note if not installed).
//
// Needs: `npm ci --ignore-scripts` in packages/mcp-server, Lune on PATH (or RGBLOX_LUNE), and for step 3 the
// `playwright` package with Chromium. StyLua, selene, luau-lsp and Rojo on PATH let every test run instead of skipping.
// Usage (repo root): node scripts/readme-evidence.mjs [--skip-tests]
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const pkg = join(root, "packages", "mcp-server");
const out = join(root, "docs", "evidence", "headless");
mkdirSync(out, { recursive: true });

function which(bin) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [bin], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : undefined;
}
const lune = process.env.RGBLOX_LUNE ?? which("lune");
if (!lune) {
  console.error("Lune not found: put lune on PATH or set RGBLOX_LUNE (node packages/mcp-server/scripts/install-tools.mjs <dir>).");
  process.exit(1);
}

// 1. Test suite summary.
if (!process.argv.includes("--skip-tests")) {
  const r = spawnSync("npm", ["test"], { cwd: pkg, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64 * 1024 * 1024 });
  const text = `${r.stdout}\n${r.stderr}`;
  const num = (k) => Number((new RegExp(`^# ${k} (\\d+)`, "m").exec(text) ?? [])[1] ?? NaN);
  const suites = [...text.matchAll(/^(not ok|ok) \d+ - (.+)$/gm)].map((m) => `${m[1] === "ok" ? "ok" : "FAIL"}  ${m[2]}`);
  const summary = [
    `# tests ${num("tests")}`,
    `# suites ${num("suites")}`,
    `# pass ${num("pass")}`,
    `# fail ${num("fail")}`,
    `# cancelled ${num("cancelled")}`,
    `# skipped ${num("skipped")}`,
    `# node ${process.version}`,
    ...suites,
  ].join("\n");
  writeFileSync(join(out, "tests.txt"), `${summary}\n`);
  console.log(summary.split("\n").slice(0, 6).join("\n"));
}

// 2. Real MCP calls against MockStudio.
const sdk = join(pkg, "node_modules", "@modelcontextprotocol", "sdk", "dist", "esm");
const { Client } = await import(pathToFileURL(join(sdk, "client", "index.js")).href);
const { StdioClientTransport } = await import(pathToFileURL(join(sdk, "client", "stdio.js")).href);

const project = mkdtempSync(join(tmpdir(), "rgblox-demo-"));
const state = mkdtempSync(join(tmpdir(), "rgblox-mock-"));
cpSync(join(pkg, "tests", "fixtures", "native-basic"), project, { recursive: true });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, "plugins", "rgblox", "dist", "rgblox-mcp.mjs")],
  cwd: project,
  stderr: "pipe",
  env: {
    ...process.env,
    RGBLOX_STUDIO_COMMAND: JSON.stringify([process.execPath, join(pkg, "mock-studio", "server.ts")]),
    MOCK_STUDIO_DIR: state,
    MOCK_STUDIO_LUNE: lune,
  },
});
const client = new Client({ name: "rgblox-readme-evidence", version: "1.0.0" });
await client.connect(transport);

const log = [];
async function call(name, args = {}) {
  const r = await client.callTool({ name, arguments: { project_dir: project, ...args } });
  const text = (r.content?.[0]?.text ?? "").split(project).join("<game>");
  const nl = text.indexOf("\n");
  log.push({ tool: name, args, isError: r.isError === true, summary: nl < 0 ? text : text.slice(0, nl), result: text });
  return log[log.length - 1];
}

const listed = await client.listTools();
await call("studio_diff");
const dry = await call("studio_push");
const planHash = JSON.parse(dry.result.slice(dry.result.indexOf("\n") + 1)).plan_hash;
await call("studio_push", { confirm: "0000000000000000" });
await call("studio_push", { confirm: planHash });
await call("studio_diff");
await call("gui_build", { template: "hud", theme: "simulator" });
await call("model_build", { template: "anime-shrine" });
await call("world_build", { biome: "tropical-island", lighting: "golden-hour" });
await call("anim_build", { pack: "sword-fighter" });
await call("vfx_build", { preset: "slash-arc" });
await call("gui_build", { mode: "icons", write: true, icon_finish: "pack" });
await client.close();

writeFileSync(
  join(out, "transcript.json"),
  `${JSON.stringify({ server: "plugins/rgblox/dist/rgblox-mcp.mjs", studio: "MockStudio + Lune", fixture: "tests/fixtures/native-basic", tools: listed.tools.map((t) => t.name), calls: log }, null, 2)}\n`,
);
copyFileSync(join(project, "assets", "ui", "icons", "icons.png"), join(out, "icon-atlas.png"));
rmSync(project, { recursive: true, force: true });
rmSync(state, { recursive: true, force: true });
console.log(`Recorded ${log.length} tool calls (${listed.tools.length} tools listed) -> docs/evidence/headless/transcript.json`);

// 3. Render the cards.
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  console.log("playwright not installed: transcript.json, tests.txt and icon-atlas.png updated, PNG cards not re-rendered.");
  process.exit(0);
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const C = { bg: "#0d1320", panel: "#151d2e", line: "#24304a", text: "#e6ebf5", dim: "#8f9bb3", teal: "#2dd4bf", amber: "#fbbf24", red: "#f87171", green: "#4ade80" };
const shell = (body, width) => `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:${width}px;background:transparent;font-family:Inter,system-ui,sans-serif;color:${C.text};-webkit-font-smoothing:antialiased}
.card{background:${C.bg};border:1px solid ${C.line};border-radius:18px;overflow:hidden}
.bar{display:flex;align-items:center;gap:8px;padding:14px 20px;background:${C.panel};border-bottom:1px solid ${C.line}}
.dot{width:12px;height:12px;border-radius:50%}
.bar .t{margin-left:10px;font:500 13px "JetBrains Mono",monospace;color:${C.dim}}
.head{padding:26px 30px 6px}
.head h1{font:700 26px "Inter Display",Inter,sans-serif;letter-spacing:-.01em}
.head p{margin-top:6px;font-size:14px;color:${C.dim}}
.mono{font-family:"JetBrains Mono",monospace}
.foot{padding:14px 30px 22px;font-size:12px;color:${C.dim}}
</style></head><body><div class="card" id="card">${body}</div></body></html>`;
const bar = (title) => `<div class="bar"><span class="dot" style="background:#f87171"></span><span class="dot" style="background:#fbbf24"></span><span class="dot" style="background:#4ade80"></span><span class="t">${esc(title)}</span></div>`;
const foot = `<div class="foot">Recorded verbatim by <span class="mono">scripts/readme-evidence.mjs</span>: RGblox's bundled MCP server talking to MockStudio (a fake Studio whose Luau runs in Lune). Headless proof, not a Roblox Studio screenshot.</div>`;

const byTool = (tool, n = 0) => log.filter((e) => e.tool === tool)[n];
const argText = (a) => {
  const keys = Object.keys(a);
  return keys.length ? ` ${keys.map((k) => `${k}: ${JSON.stringify(a[k])}`).join(", ")}` : "";
};

// Card: the push flow.
const steps = [
  ["See the plan first", byTool("studio_diff", 0), C.teal],
  ["Nothing changes until it is approved", byTool("studio_push", 0), C.teal],
  ["A wrong or outdated approval is refused", byTool("studio_push", 1), C.red],
  ["The approved plan is applied, checked and saved for undo", byTool("studio_push", 2), C.green],
  ["Studio now matches the project folder", byTool("studio_diff", 1), C.green],
];
const pushCard = shell(
  `${bar("RGblox · studio_diff / studio_push · MockStudio")}
  <div class="head"><h1>Every change to your place starts as a plan you approve</h1><p>Five real calls, in order. The approval is a code computed from the exact plan, so a stale or guessed one cannot apply anything.</p></div>
  <div style="padding:14px 30px 4px;display:flex;flex-direction:column;gap:12px">
  ${steps
    .map(
      ([label, e, color], i) => `<div style="display:grid;grid-template-columns:40px 1fr;gap:16px;align-items:start;background:${C.panel};border:1px solid ${C.line};border-left:4px solid ${color};border-radius:12px;padding:14px 18px">
      <div style="width:34px;height:34px;border-radius:50%;background:${color}22;color:${color};display:flex;align-items:center;justify-content:center;font:700 16px Inter">${i + 1}</div>
      <div><div style="font:600 16px Inter">${esc(label)}</div>
      <div class="mono" style="margin-top:6px;font-size:13px;color:${C.amber}">&gt; ${esc(e.tool + argText(e.args))}</div>
      <div class="mono" style="margin-top:4px;font-size:13px;line-height:1.5;color:${e.isError ? C.red : C.text}">${esc(e.summary)}</div></div></div>`,
    )
    .join("")}
  </div>${foot}`,
  1100,
);

// Card: builders and their QA.
const builderRows = [
  ["A game HUD", byTool("gui_build", 0)],
  ["A 3D shrine model", byTool("model_build", 0)],
  ["A whole island with lighting", byTool("world_build", 0)],
  ["Sword-fighting animations", byTool("anim_build", 0)],
  ["A sword-slash effect", byTool("vfx_build", 0)],
];
const verdict = (e) => {
  const g = /grade ([A-F]) \((\d+)\/100\)/.exec(e.summary);
  if (g) return [`${g[1]} · ${g[2]}/100`, g[1] === "A" ? C.green : C.amber];
  const q = /lowest QA (\d+)\/100/.exec(e.summary);
  if (q) return [`${q[1]}/100`, Number(q[1]) >= 90 ? C.green : C.amber];
  const issues = /(\d+) QA issue\(s\)/.exec(e.summary);
  if (issues) return [Number(issues[1]) === 0 ? "no issues" : `${issues[1]} warning`, Number(issues[1]) === 0 ? C.green : C.amber];
  return ["", C.dim];
};
const firstIssue = (e) => {
  try {
    const d = JSON.parse(e.result.slice(e.result.indexOf("\n") + 1));
    const qa = Array.isArray(d.qa) ? d.qa[0] : d.qa;
    const i = qa?.issues?.[0];
    return i ? `${i.severity} ${i.code}: ${i.message}` : "";
  } catch {
    return "";
  }
};
const builderCard = shell(
  `${bar("RGblox · builders, dry run (nothing written)")}
  <div class="head"><h1>Builders grade their own work before anything is written</h1><p>Each request first comes back as a preview with a quality check. Warnings are shown, not hidden.</p></div>
  <div style="padding:14px 30px 4px;display:flex;flex-direction:column;gap:10px">
  ${builderRows
    .map(([label, e]) => {
      const [badge, color] = verdict(e);
      const issue = firstIssue(e);
      return `<div style="display:grid;grid-template-columns:1fr 150px;gap:18px;align-items:center;background:${C.panel};border:1px solid ${C.line};border-radius:12px;padding:14px 18px">
      <div><div style="font:600 16px Inter">${esc(label)} <span class="mono" style="font-weight:500;font-size:13px;color:${C.amber};margin-left:8px">${esc(e.tool + argText(e.args))}</span></div>
      <div class="mono" style="margin-top:6px;font-size:13px;line-height:1.5">${esc(e.summary)}</div>
      ${issue ? `<div class="mono" style="margin-top:4px;font-size:12px;line-height:1.5;color:${C.amber}">${esc(issue)}</div>` : ""}</div>
      <div style="justify-self:end;padding:8px 14px;border-radius:999px;background:${color}22;color:${color};font:700 15px Inter;white-space:nowrap">${esc(badge)}</div></div>`;
    })
    .join("")}
  </div>${foot}`,
  1100,
);

// Card: tests.
const testsTxt = existsSync(join(out, "tests.txt")) ? readFileSync(join(out, "tests.txt"), "utf8") : "";
const tv = (k) => (new RegExp(`^# ${k} (\\S+)`, "m").exec(testsTxt) ?? [])[1] ?? "?";
const suiteLines = testsTxt.split("\n").filter((l) => /^(ok|FAIL) {2}/.test(l));
const stat = (n, label, color) => `<div style="flex:1;background:${C.panel};border:1px solid ${C.line};border-radius:12px;padding:16px 18px"><div style="font:800 34px 'Inter Display',Inter;color:${color}">${esc(n)}</div><div style="margin-top:2px;font-size:13px;color:${C.dim}">${esc(label)}</div></div>`;
const testsCard = shell(
  `${bar("packages/mcp-server · npm test")}
  <div class="head"><h1>The automated test suite</h1><p>Real Lune, StyLua, selene, luau-lsp and Rojo binaries (the versions pinned in tools.lock.json), Node ${esc(tv("node"))}.</p></div>
  <div style="padding:14px 30px 0;display:flex;gap:12px">${stat(tv("tests"), "tests", C.text)}${stat(tv("pass"), "passed", C.green)}${stat(tv("fail"), "failed", tv("fail") === "0" ? C.text : C.red)}${stat(tv("skipped"), "skipped", tv("skipped") === "0" ? C.text : C.amber)}${stat(tv("suites"), "suites", C.text)}</div>
  <div class="mono" style="padding:18px 30px 0;columns:3;column-gap:22px;font-size:11.5px;line-height:1.75">
  ${suiteLines
    .map((l) => {
      const good = l.startsWith("ok");
      return `<div style="break-inside:avoid;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span style="color:${good ? C.green : C.red}">${good ? "ok" : "FAIL"}</span> <span style="color:${C.text}">${esc(l.slice(4))}</span></div>`;
    })
    .join("")}
  </div><div class="foot">Suite names and counts copied from the run's TAP output by <span class="mono">scripts/readme-evidence.mjs</span> (tests.txt). CI runs the same suite on every pull request.</div>`,
  1100,
);

// Banner: brand plus real icons cropped from the atlas gui_build rendered above.
const icon = `data:image/png;base64,${readFileSync(join(root, "plugins", "rgblox", "assets", "icon.png")).toString("base64")}`;
const atlas = `data:image/png;base64,${readFileSync(join(out, "icon-atlas.png")).toString("base64")}`;
// Atlas cells (8 per row, in ICON_NAMES order): coin, gem, heart, sword, shield, chest, crown, trophy, gift, star,
// lightning, fire. 64 px per cell at deviceScaleFactor 2 shows the 128 px cells pixel for pixel.
const picks = [27, 28, 29, 30, 31, 33, 35, 36, 38, 43, 44, 45];
const cell = (i) => `<div style="width:64px;height:64px;background:url(${atlas}) ${-(i % 8) * 64}px ${-Math.floor(i / 8) * 64}px/512px 512px no-repeat"></div>`;
const banner = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{width:1280px;font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}</style></head><body>
<div id="card" style="position:relative;height:360px;border-radius:22px;overflow:hidden;background:radial-gradient(900px 420px at 85% 50%,#16314a 0%,${C.bg} 60%);border:1px solid ${C.line};display:flex;align-items:center;padding:0 64px;gap:40px">
  <div style="flex:1;display:flex;flex-direction:column;gap:18px">
    <div style="display:flex;align-items:center;gap:18px"><img src="${icon}" style="width:72px;height:72px;border-radius:16px"><div style="font:800 58px 'Inter Display',Inter;letter-spacing:-.02em;color:${C.text}">RGblox</div></div>
    <div style="font:600 27px Inter;line-height:1.3;color:${C.text};max-width:640px">Build Roblox games by asking an AI, and approve every change before it reaches your place.</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">${["Claude Code", "Google Antigravity", "Roblox Studio", "MIT licensed"].map((t, i) => `<span style="padding:7px 14px;border-radius:999px;font:600 14px Inter;color:${i < 3 ? C.teal : C.amber};background:${i < 3 ? C.teal : C.amber}1a;border:1px solid ${i < 3 ? C.teal : C.amber}55">${t}</span>`).join("")}</div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(4,64px);gap:18px">${picks.map(cell).join("")}</div>
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1320, height: 900 } });
for (const [file, html] of [
  ["banner.png", banner],
  ["safe-push.png", pushCard],
  ["builders-qa.png", builderCard],
  ["tests.png", testsCard],
]) {
  await page.setContent(html, { waitUntil: "load" });
  await page.locator("#card").screenshot({ path: join(out, file), omitBackground: true });
  // A 256-colour palette keeps the cards sharp at about a third of the size. icon-atlas.png stays byte for byte what
  // gui_build wrote (its sha256 is in transcript.json).
  const magick = which("magick") ?? which("convert");
  if (magick) spawnSync(magick, [join(out, file), "-strip", "-dither", "FloydSteinberg", "-colors", "256", `PNG8:${join(out, file)}`]);
  console.log(`rendered docs/evidence/headless/${file}${magick ? " (quantized)" : ""}`);
}
await browser.close();
