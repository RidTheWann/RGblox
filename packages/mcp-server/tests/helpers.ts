import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "../src/tools/registry.ts";
import { StudioSession } from "../src/transport/session.ts";
import { StudioMcpStdioTransport } from "../src/transport/stdio.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { which } from "../src/util/exec.ts";

export const here = dirname(fileURLToPath(import.meta.url));
export const pkgRoot = join(here, "..");
export const fixtures = join(here, "fixtures");
export const mockServer = join(pkgRoot, "mock-studio", "server.ts");

/** Lune binary for Lune-backed tests: RGBLOX_LUNE, then PATH. Undefined -> those tests are skipped. */
export function luneBin(): string | undefined {
  if (process.env.RGBLOX_LUNE && existsSync(process.env.RGBLOX_LUNE)) return process.env.RGBLOX_LUNE;
  return which("lune");
}

/** Roblox globals for Luau run under Lune (generated scripts expect them as globals, as in Studio). */
export const LUNE_PRELUDE =
  'local roblox = require("@lune/roblox")\n' +
  "local Instance, CFrame, Vector3, Vector2, Color3, UDim, UDim2, Rect, NumberRange, NumberSequence, NumberSequenceKeypoint, ColorSequence, ColorSequenceKeypoint, Enum, Font, Region3, PhysicalProperties = roblox.Instance, roblox.CFrame, roblox.Vector3, roblox.Vector2, roblox.Color3, roblox.UDim, roblox.UDim2, roblox.Rect, roblox.NumberRange, roblox.NumberSequence, roblox.NumberSequenceKeypoint, roblox.ColorSequence, roblox.ColorSequenceKeypoint, roblox.Enum, roblox.Font, roblox.Region3, roblox.PhysicalProperties\n";

/**
 * Writes `files` into a temp dir and runs `main` with Lune. The last stdout line is parsed as JSON when it can be.
 * Callers check `luneBin()` first and skip without it.
 */
export function runLuneFiles(files: Record<string, string>, main: string): { status: number | null; stdout: string; stderr: string; json: unknown } {
  const dir = mkdtempSync(join(tmpdir(), "rgblox-lune-"));
  try {
    for (const [name, code] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), code);
    }
    const r = spawnSync(luneBin()!, ["run", join(dir, main)], { encoding: "utf8", timeout: 120_000 });
    let json: unknown;
    try {
      json = JSON.parse(r.stdout.trim().split("\n").pop() ?? "");
    } catch {
      json = undefined;
    }
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, json };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function copyFixture(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `rgblox-${name}-`));
  cpSync(join(fixtures, name), dir, { recursive: true });
  return dir;
}

export function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

export interface MockEnv {
  stateDir: string;
  ctx: ToolContext;
  session: StudioSession;
  close(): Promise<void>;
  calls(): Array<{ name: string; args: Record<string, unknown> }>;
}

/** A ToolContext whose session talks to MockStudio over real stdio (StudioMcpStdioTransport). */
export function mockContext(projectDir: string, extraEnv: Record<string, string> = {}): MockEnv {
  const stateDir = mkdtempSync(join(tmpdir(), "rgblox-mockstudio-"));
  const lune = luneBin();
  const env: Record<string, string> = { MOCK_STUDIO_DIR: stateDir, ...extraEnv };
  if (lune) env.MOCK_STUDIO_LUNE = lune;
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
  const transport = new StudioMcpStdioTransport({ command: process.execPath, args: [mockServer], source: "env" }, 60_000);
  const session = new StudioSession(transport);
  const ctx: ToolContext = { baseDir: projectDir, env: process.env, session: () => session };
  return {
    stateDir,
    ctx,
    session,
    async close() {
      await transport.close();
      for (const k of Object.keys(env)) delete process.env[k];
      rmSync(stateDir, { recursive: true, force: true });
    },
    calls() {
      const f = join(stateDir, "calls.jsonl");
      if (!existsSync(f)) return [];
      return readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
    },
  };
}

export function parseResult(r: ToolResult): { summary: string; data: Record<string, unknown>; isError: boolean } {
  const text = r.content[0]?.text ?? "";
  const nl = text.indexOf("\n");
  const summary = nl < 0 ? text : text.slice(0, nl);
  let data: Record<string, unknown> = {};
  if (nl >= 0) {
    try {
      data = JSON.parse(text.slice(nl + 1));
    } catch {
      data = { raw: text.slice(nl + 1) };
    }
  }
  return { summary, data, isError: r.isError === true };
}

/** Call a registered tool handler directly (same code path the MCP server uses). */
export function toolCaller(ctx: ToolContext): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
  const server = new McpServer({ name: "t", version: "0" });
  registerTools(server, ctx);
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>, extra: unknown) => Promise<ToolResult> }> })._registeredTools;
  return (name, args) => tools[name]!.handler(args, {});
}

/** Decodes a PNG written by RGblox's encoder (8-bit RGBA, filter 0 on every row) to straight RGBA8 bytes. */
export function decodePng(png: Uint8Array): { w: number; h: number; rgba: Uint8Array } {
  const buf = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  let w = 0;
  let h = 0;
  const idat: Buffer[] = [];
  for (let off = 8; off < buf.length; ) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("latin1", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) throw new Error("decodePng reads 8-bit RGBA only");
    }
    if (type === "IDAT") idat.push(data);
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    if (raw[y * (w * 4 + 1)] !== 0) throw new Error("decodePng reads filter 0 only");
    rgba.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
  }
  return { w, h, rgba };
}
