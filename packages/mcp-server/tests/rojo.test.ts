import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "../src/tools/registry.ts";
import { PlanOnlyTransport, StudioSession } from "../src/transport/session.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { which } from "../src/util/exec.ts";
import { cleanup, copyFixture, parseResult } from "./helpers.ts";

function caller(dir: string): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
  const ctx: ToolContext = { baseDir: dir, env: process.env, session: () => new StudioSession(new PlanOnlyTransport("test")) };
  const server = new McpServer({ name: "t", version: "0" });
  registerTools(server, ctx);
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>, e: unknown) => Promise<ToolResult> }> })._registeredTools;
  return (name, args) => tools[name]!.handler(args, {});
}

describe("Rojo adapter", () => {
  it("rojo_build builds a place file inside the project", { skip: which("rojo") ? false : "rojo not on PATH" }, async () => {
    const dir = copyFixture("rojo-mix");
    try {
      const r = parseResult(await caller(dir)("rojo_build", {}));
      assert.equal(r.isError, false, r.summary);
      assert.ok(existsSync(join(dir, "build", "place.rbxl")));
      const outside = parseResult(await caller(dir)("rojo_build", { output: "../escape.rbxl" }));
      assert.equal(outside.isError, true);
    } finally {
      cleanup(dir);
    }
  });

  it("studio_push refuses in rojo mode", async () => {
    const dir = copyFixture("rojo-mix");
    try {
      const r = parseResult(await caller(dir)("studio_push", {}));
      assert.equal(r.isError, true);
      assert.match(r.summary, /Rojo owns syncing/);
    } finally {
      cleanup(dir);
    }
  });

  it("sourcemap_generate writes only inside the project", async () => {
    const dir = copyFixture("rojo-mix");
    try {
      const dry = parseResult(await caller(dir)("sourcemap_generate", {}));
      assert.match(dry.summary, /Pass write: true/);
      const w = parseResult(await caller(dir)("sourcemap_generate", { write: true }));
      assert.equal(w.isError, false, w.summary);
      assert.ok(existsSync(join(dir, "sourcemap.json")));
      const bad = parseResult(await caller(dir)("sourcemap_generate", { write: true, output: "../x.json" }));
      assert.equal(bad.isError, true);
    } finally {
      cleanup(dir);
    }
  });
});
