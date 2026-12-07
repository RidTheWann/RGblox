// Benchmark of gui_build mode=icons (ADR-023): time and peak memory of each step a session goes through, every step in
// a fresh Node process (a new MCP server session) unless it says "same process". It calls the tool's own handler on a
// temporary project, so planning, rendering, encoding and writing are all counted; module loading is not.
//
//   node scripts/bench-icons.mjs [--src <dir holding src/>] [--finishes render,3d] [--cells 64,96,128] [--json]
//
// --src points at another copy of the sources (for example `git archive` of an older commit) to compare versions.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

if (process.argv[2] === "--child") {
  // One step: run the handler once (or a list of calls in one process) and print time and peak RSS as JSON.
  const { src, dir, calls } = JSON.parse(process.argv[3]);
  const { iconsMode } = await import(pathToFileURL(join(src, "src/tools/gui-icons.ts")).href);
  const times = [];
  let summary = "";
  for (const args of calls) {
    const t0 = performance.now();
    const r = iconsMode(dir, args);
    times.push(performance.now() - t0);
    summary = r.content[0].text.split("\n")[0];
    if (r.isError) throw new Error(summary);
  }
  console.log(JSON.stringify({ times, maxRssMb: process.resourceUsage().maxRSS / 1024, summary }));
  process.exit(0);
}

const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const src = resolve(opt("src", join(here, "..")));
const finishes = opt("finishes", "render,3d").split(",");
const cells = opt("cells", "64,96,128").split(",").map(Number);
const asJson = process.argv.includes("--json");

function step(dir, calls) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child", JSON.stringify({ src, dir, calls })], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

const dirSize = (d) => {
  let n = 0;
  try {
    for (const f of readdirSync(d)) n += statSync(join(d, f)).size;
  } catch {
    return 0;
  }
  return n;
};

const rows = [];
for (const finish of finishes) {
  for (const cell of cells) {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-bench-"));
    try {
      const base = { icon_finish: finish, icon_cell: cell };
      const recolor = { icon_colors: { coin: { base: "#2EC27E" } } };
      const r = {};
      r.dryRunFirst = step(dir, [base]);
      r.writeCold = step(dir, [{ ...base, write: true }]);
      step(dir, [{ atlas_image: "1", write: true }]);
      r.dryRunSame = step(dir, [{}]);
      r.writeSame = step(dir, [{ write: true }]);
      r.sessionDryThenWrite = step(dir, [recolor, { ...recolor, write: true }]);
      step(dir, [{ atlas_image: "2", write: true }]);
      r.dryRunOneIcon = step(dir, [{ icon_colors: { coin: { base: "#E63946" } } }]);
      r.writeOneIcon = step(dir, [{ icon_colors: { coin: { base: "#E63946" } }, write: true }]);
      const cache = join(dir, ".rgblox/cache/icons");
      rows.push({ finish, cell, cacheKb: Math.round(dirSize(cache) / 1024), ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ms: v.times.map((t) => Math.round(t)), rssMb: Math.round(v.maxRssMb) }])) });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

if (asJson) {
  console.log(JSON.stringify({ src, node: process.version, rows }, null, 2));
} else {
  const cols = ["dryRunFirst", "writeCold", "dryRunSame", "writeSame", "sessionDryThenWrite", "dryRunOneIcon", "writeOneIcon"];
  console.log(`src ${src}, node ${process.version}; ms per call (peak RSS MB of the process)`);
  console.log(["finish", "cell", ...cols, "cache KB"].join(" | "));
  for (const row of rows) {
    console.log([row.finish, row.cell, ...cols.map((c) => `${row[c].ms.join(" + ")} (${row[c].rssMb})`), row.cacheKb].join(" | "));
  }
}
// Keep a copy of the last result for the ADR when asked.
if (opt("out", "")) writeFileSync(opt("out", ""), JSON.stringify({ src, node: process.version, rows }, null, 2) + "\n");
