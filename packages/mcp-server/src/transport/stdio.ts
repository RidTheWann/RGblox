import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { VERSION } from "../version.ts";
import { StudioUnavailable, type StudioTransport, type ToolCallResult, type ToolInfo } from "./types.ts";

export interface StudioCommand {
  command: string;
  args: string[];
  cwd?: string;
  source: "env" | "windows" | "macos";
}

/**
 * Where Studio's built-in MCP server lives (create.roblox.com/docs/studio/mcp, verified 2026-11-30).
 * RGBLOX_STUDIO_COMMAND (JSON array: [command, ...args]) overrides it; tests point it at MockStudio.
 */
export function resolveStudioCommand(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): StudioCommand | undefined {
  const override = env.RGBLOX_STUDIO_COMMAND;
  if (override) {
    const parsed = JSON.parse(override) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0 || !parsed.every((x) => typeof x === "string")) {
      throw new StudioUnavailable("RGBLOX_STUDIO_COMMAND must be a JSON array of strings", 'Example: ["node", "/path/to/mock-studio.mjs"]');
    }
    return { command: parsed[0] as string, args: parsed.slice(1) as string[], source: "env" };
  }
  if (platform === "win32") {
    const local = env.LOCALAPPDATA;
    if (!local) return undefined;
    const dir = join(local, "Roblox");
    if (!existsSync(join(dir, "mcp.bat"))) return undefined;
    // Exactly the launch shape of Roblox's own plugin (plugin.json, v0.2.3): cmd expands %LOCALAPPDATA% itself and
    // the command contains no inner quotes that Node's Windows argument quoting could mangle.
    return { command: "cmd.exe", args: ["/c", "cd /d %LOCALAPPDATA%\\Roblox && .\\mcp.bat"], cwd: dir, source: "windows" };
  }
  if (platform === "darwin") {
    for (const base of ["/Applications", join(homedir(), "Applications")]) {
      const bin = join(base, "RobloxStudio.app", "Contents", "MacOS", "StudioMCP");
      if (existsSync(bin)) return { command: bin, args: [], source: "macos" };
    }
  }
  return undefined;
}

export class StudioMcpStdioTransport implements StudioTransport {
  readonly kind = "stdio" as const;
  private client: Client | undefined;
  private connecting: Promise<Client> | undefined;
  private stderrTail: string[] = [];
  private readonly cmd: StudioCommand;
  private readonly timeoutMs: number;

  constructor(cmd: StudioCommand, timeoutMs = 120_000) {
    this.cmd = cmd;
    this.timeoutMs = timeoutMs;
  }

  describe(): Record<string, unknown> {
    return { kind: this.kind, command: this.cmd.command, source: this.cmd.source, connected: this.client !== undefined };
  }

  private async connect(): Promise<Client> {
    if (this.client) return this.client;
    if (!this.connecting) {
      this.connecting = (async () => {
        const params: ConstructorParameters<typeof StdioClientTransport>[0] = {
          command: this.cmd.command,
          args: this.cmd.args,
          env: { ...getDefaultEnvironment(), ...pickEnv(process.env) },
          stderr: "pipe",
        };
        if (this.cmd.cwd) params.cwd = this.cmd.cwd;
        const transport = new StdioClientTransport(params);
        transport.stderr?.on("data", (chunk: Buffer) => {
          this.stderrTail.push(chunk.toString("utf8"));
          if (this.stderrTail.length > 20) this.stderrTail.shift();
        });
        const client = new Client({ name: "rgblox", version: VERSION }, { capabilities: {} });
        client.onclose = () => {
          this.client = undefined;
          this.connecting = undefined;
        };
        try {
          await client.connect(transport, { timeout: 30_000 });
        } catch (e) {
          this.connecting = undefined;
          throw new StudioUnavailable(
            `Could not connect to Roblox Studio's MCP server: ${(e as Error).message}. ${this.stderrTail.join("").slice(-500)}`,
            "Open Roblox Studio, open a place, and turn on Assistant > ... > Manage MCP Servers > Enable Studio as MCP server. Then retry.",
          );
        }
        this.client = client;
        return client;
      })();
    }
    return this.connecting;
  }

  async listTools(): Promise<ToolInfo[]> {
    const client = await this.connect();
    const out: ToolInfo[] = [];
    let cursor: string | undefined;
    do {
      const res = await client.listTools(cursor ? { cursor } : {}, { timeout: 30_000 });
      for (const t of res.tools) out.push({ name: t.name, description: t.description ?? "", inputSchema: t.inputSchema as Record<string, unknown> });
      cursor = res.nextCursor;
    } while (cursor);
    return out;
  }

  async call(tool: string, args: Record<string, unknown>): Promise<ToolCallResult> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const client = await this.connect();
        const res = await client.callTool({ name: tool, arguments: args }, undefined, { timeout: this.timeoutMs, resetTimeoutOnProgress: true });
        const content = Array.isArray(res.content) ? res.content : [];
        const text = content
          .filter((c): c is { type: "text"; text: string } => (c as { type?: string }).type === "text")
          .map((c) => c.text)
          .join("\n");
        const otherContent = content.map((c) => (c as { type?: string }).type ?? "unknown").filter((t) => t !== "text");
        const images = content
          .filter((c): c is { type: "image"; data: string; mimeType: string } => (c as { type?: string }).type === "image")
          .map((c) => ({ mimeType: c.mimeType, data: c.data }));
        return { text, isError: res.isError === true, otherContent, ...(images.length ? { images } : {}) };
      } catch (e) {
        lastError = e;
        if (e instanceof StudioUnavailable) throw e;
        // Connection drops are common (research doc); reconnect once.
        await this.close();
      }
    }
    throw new StudioUnavailable(`Studio call ${tool} failed: ${(lastError as Error)?.message}`, "Check that Studio is open and its MCP server is enabled; RGblox reconnected once and gave up.");
  }

  async close(): Promise<void> {
    const c = this.client;
    this.client = undefined;
    this.connecting = undefined;
    if (c) await c.close().catch(() => undefined);
  }
}

function pickEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    if (k.startsWith("MOCK_STUDIO_") || k === "LOCALAPPDATA" || k === "APPDATA" || k === "RGBLOX_LUNE") out[k] = v;
  }
  return out;
}
