import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { leanSchema } from "../src/server.ts";
import { which } from "../src/util/exec.ts";
import { cleanup, copyFixture, fixtures, luneBin, parseResult, pkgRoot, toolCaller } from "./helpers.ts";

// ADR-036: what RGblox puts in a model's context must not grow by accident. The budget holds the figures
// scripts/token-bench.mjs measured; raise one only on purpose (`--budget`), with the reason in the commit.
const bench = join(pkgRoot, "..", "..", "scripts", "token-bench.mjs");
const budget = JSON.parse(readFileSync(join(fixtures, "token-budget.json"), "utf8")) as {
  fixed: Record<string, number>;
  tasks: Record<string, Record<string, number>>;
};
const mainTs = join(pkgRoot, "src", "main.ts");

type Report = {
  fixed: Record<string, { bytes: number } | number>;
  tasks: Array<{ name: string } & Record<string, number>>;
};

function runBench(args: string[]): Report {
  const dir = mkdtempSync(join(tmpdir(), "rgblox-token-bench-"));
  try {
    const out = join(dir, "report.json");
    const r = spawnSync(process.execPath, [bench, "--server", "src", "--json", out, ...args], { encoding: "utf8", env: { ...process.env, RGBLOX_GUARD: "" } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(readFileSync(out, "utf8")) as Report;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const over = (what: string, got: number, max: number) => `${what}: ${got} B is over its budget of ${max} B (tests/fixtures/token-budget.json; raise it only on purpose)`;

/** tools/list and instructions as a client receives them, from a server started in `cwd` with `env`. */
async function listed(cwd: string, env: Record<string, string>): Promise<string> {
  const transport = new StdioClientTransport({ command: process.execPath, args: [mainTs], cwd, stderr: "pipe", env: { PATH: process.env.PATH ?? "", RGBLOX_TRANSPORT: "plan-only", ...env } });
  const client = new Client({ name: "token-budget", version: "0" });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    return JSON.stringify({ instructions: client.getInstructions(), tools });
  } finally {
    await client.close();
  }
}

describe("token budget (ADR-036)", () => {
  it("keeps the fixed context (tools, instructions, skill and agent descriptions, rules) within budget", () => {
    const report = runBench(["--fixed-only"]);
    for (const [part, max] of Object.entries(budget.fixed)) {
      const v = report.fixed[part];
      const got = typeof v === "number" ? v : v!.bytes;
      assert.ok(got <= max, over(`fixed ${part}`, got, max));
    }
  });

  const toolchain = luneBin() && ["stylua", "selene", "luau-lsp", "rojo"].every((b) => which(b)) && process.env.RGBLOX_DEFINITIONS;
  it("keeps every benchmark task within its budget of calls, written, read and context bytes", { skip: toolchain ? false : "lune, stylua, selene, luau-lsp, rojo or RGBLOX_DEFINITIONS missing: results differ without them" }, () => {
    const report = runBench([]);
    assert.deepEqual(report.tasks.map((t) => t.name).sort(), Object.keys(budget.tasks).sort(), "the benchmark's tasks and the budget's must match");
    for (const t of report.tasks) {
      for (const [k, max] of Object.entries(budget.tasks[t.name]!)) {
        assert.ok(t[k]! <= max, k === "calls" ? `${t.name}: ${t[k]} calls, budget ${max}` : over(`${t.name} ${k}`, t[k]!, max));
      }
    }
    // ADR-038: the fast lane takes fewer calls and less context than the usual way, for the same files (the bench
    // exits non-zero when the files differ).
    const byName = new Map(report.tasks.map((t) => [t.name, t]));
    const lanes = report.tasks.filter((t) => t.name.endsWith("-fast"));
    assert.ok(lanes.length >= 5, "the bench runs a fast lane per builder");
    for (const fast of lanes) {
      const usual = byName.get(fast.name.replace(/-fast$/, "-usual"))!;
      assert.ok(fast.calls! < usual.calls!, `${fast.name}: ${fast.calls} calls, not fewer than the usual ${usual.calls}`);
      assert.ok(fast.context_bytes! < usual.context_bytes!, `${fast.name}: ${fast.context_bytes} B of context, not less than the usual ${usual.context_bytes}`);
    }
  });

  it("sends byte-identical tools and instructions whatever the folder and environment, so clients can cache them", async () => {
    const a = mkdtempSync(join(tmpdir(), "rgblox-cache-a-"));
    const b = mkdtempSync(join(tmpdir(), "rgblox-cache-b-"));
    try {
      const first = await listed(a, {});
      const second = await listed(b, { HOME: b, RGBLOX_STUDIO_COMMAND: "[]", LANG: "C", TZ: "Pacific/Auckland" });
      assert.equal(second, first);
      assert.ok(!first.includes(a) && !first.includes(b), "no working folder in the tool list");
    } finally {
      rmSync(a, { recursive: true, force: true });
      rmSync(b, { recursive: true, force: true });
    }
  });

  it("drops only JSON-schema keys that say nothing, never a parameter or a constraint", async () => {
    const sample = {
      type: "object",
      $schema: "http://json-schema.org/draft-07/schema#",
      properties: {
        maximum: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        $schema: { type: "string" },
        spec: { type: "object", propertyNames: { type: "string" }, additionalProperties: {} },
        strict: { type: "object", propertyNames: { type: "string", pattern: "^a" }, additionalProperties: { type: "number" } },
        count: { type: "integer", minimum: Number.MIN_SAFE_INTEGER, maximum: 10 },
      },
      required: ["spec"],
    };
    assert.deepEqual(leanSchema(sample), {
      type: "object",
      properties: {
        maximum: { type: "integer", minimum: 0 },
        $schema: { type: "string" },
        spec: { type: "object" },
        strict: { type: "object", propertyNames: { type: "string", pattern: "^a" }, additionalProperties: { type: "number" } },
        count: { type: "integer", maximum: 10 },
      },
      required: ["spec"],
    });
    const { tools } = JSON.parse(await listed(pkgRoot, {})) as { tools: Array<{ name: string; inputSchema: { type: string; properties?: Record<string, unknown> } }> };
    assert.equal(tools.length, 21);
    const text = JSON.stringify(tools);
    for (const key of ['"$schema"', '"propertyNames":{"type":"string"}', '"additionalProperties":{}', String(Number.MAX_SAFE_INTEGER)]) assert.ok(!text.includes(key), key);
    for (const t of tools) assert.equal(t.inputSchema.type, "object", t.name);
  });

  it("dry runs report the length of the Luau they would write, never its source (ADR-045)", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller({ baseDir: dir, env: process.env, session: () => { throw new Error("no studio"); } });
      const cases: Array<[string, Record<string, unknown>, string[]]> = [
        ["model_build", { template: "obby-stage", format: "luau" }, ["luau_lines"]],
        ["gui_build", { template: "shop", format: "luau", emit_controller: true }, ["luau_lines", "controller_lines"]],
        ["world_build", { biome: "snowy-peaks", lighting: "arctic-crisp", format: "luau", emit_terrain: true, emit_lighting_script: true }, ["luau_lines", "terrain_lines", "lighting_lines"]],
        ["world_build", { mode: "lighting", lighting: "cyberpunk-night" }, ["luau_lines"]],
        ["vfx_build", { preset: "fireball", format: "luau" }, ["luau_lines"]],
        ["anim_build", { mode: "graph", pack: "locomotion" }, ["config_lines", "driver_lines"]],
        ["anim_build", { mode: "ik", ik: { footPlant: true } }, ["driver_lines"]],
      ];
      for (const [tool, args, counts] of cases) {
        const r = parseResult(await call(tool, args));
        const what = `${tool} ${JSON.stringify(args)}`;
        assert.equal(r.isError, false, `${what}: ${r.summary}`);
        assert.equal(r.data.dry_run, true, what);
        for (const k of counts) assert.ok(Number.isInteger(r.data[k]) && (r.data[k] as number) > 5, `${what}: ${k} = ${String(r.data[k])}`);
        for (const k of ["luau", "controller", "terrain_luau", "lighting_luau", "config", "driver", "model"]) assert.equal(r.data[k], undefined, `${what}: ${k}`);
        assert.ok(!JSON.stringify(r.data).includes("--!strict"), `${what} holds Luau source`);
      }
    } finally {
      cleanup(dir);
    }
  });

  it("never lists a parameter's enum values again in its description (ADR-044)", async () => {
    const { tools } = JSON.parse(await listed(pkgRoot, {})) as { tools: Array<{ name: string; inputSchema: { properties?: Record<string, unknown> } }> };
    const enumOf = (s: Record<string, unknown>): unknown[] =>
      (s.enum as unknown[] | undefined) ?? ((s.items as Record<string, unknown> | undefined)?.enum as unknown[] | undefined) ?? ((s.anyOf as Array<Record<string, unknown>> | undefined) ?? []).flatMap(enumOf);
    const bare: string[] = [];
    for (const t of tools) {
      for (const [name, raw] of Object.entries(t.inputSchema.properties ?? {})) {
        const s = raw as Record<string, unknown>;
        const values = new Set(enumOf(s).map(String));
        const d = typeof s.description === "string" ? s.description : "";
        const colon = d.indexOf(": ");
        if (values.size < 3 || colon < 0) continue;
        // "Label: a, b, or c." where every item is one of the enum's values says nothing the schema does not.
        const items = d.slice(colon + 2).replace(/\.$/, "").split(/,\s*(?:or\s+)?/);
        if (items.length >= 3 && items.every((i) => values.has(i.trim()))) bare.push(`${t.name}.${name}`);
      }
    }
    assert.deepEqual(bare, [], "these descriptions repeat the enum the schema already sends");
  });
});
