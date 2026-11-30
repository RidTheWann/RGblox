import { parsePayloadResult } from "../luau/payloads.ts";
import type { RgbloxConfig } from "../project/types.ts";
import { resolveStudioCommand, StudioMcpStdioTransport } from "./stdio.ts";
import {
  EXPECTED_STUDIO_TOOLS,
  parseStudioList,
  PlanOnlyRequired,
  StudioUnavailable,
  type StudioInfo,
  type StudioTransport,
  type ToolCallResult,
  type ToolInfo,
} from "./types.ts";

export class PlanOnlyTransport implements StudioTransport {
  readonly kind = "plan-only" as const;
  readonly reason: string;
  constructor(reason: string) {
    this.reason = reason;
  }
  describe(): Record<string, unknown> {
    return { kind: this.kind, reason: this.reason };
  }
  async listTools(): Promise<ToolInfo[]> {
    return [];
  }
  async call(tool: string, args: Record<string, unknown>): Promise<ToolCallResult> {
    throw new PlanOnlyRequired(tool, args);
  }
  async close(): Promise<void> {}
}

export function createTransport(env: NodeJS.ProcessEnv = process.env): StudioTransport {
  const mode = (env.RGBLOX_TRANSPORT ?? "auto").toLowerCase();
  if (mode === "plan-only") return new PlanOnlyTransport("RGBLOX_TRANSPORT=plan-only");
  const cmd = resolveStudioCommand(env);
  if (!cmd) {
    if (mode === "stdio") {
      throw new StudioUnavailable("Roblox Studio's MCP server was not found on this machine", "Install Roblox Studio, or set RGBLOX_STUDIO_COMMAND.");
    }
    return new PlanOnlyTransport("Roblox Studio's MCP server was not found on this machine (no mcp.bat / StudioMCP)");
  }
  return new StudioMcpStdioTransport(cmd);
}

export class TargetAmbiguous extends Error {
  readonly studios: StudioInfo[];
  constructor(studios: StudioInfo[]) {
    super(
      `${studios.length} Roblox Studio instances are open; RGblox will not guess. Pass studio_id, or set "studio": {"placeId": ...} in rgblox.json. Open: ` +
        studios.map((s) => `${s.id} = ${s.name}`).join("; "),
    );
    this.studios = studios;
  }
}

export class StudioSession {
  readonly transport: StudioTransport;
  private toolCache: ToolInfo[] | undefined;

  constructor(transport: StudioTransport) {
    this.transport = transport;
  }

  get planOnly(): boolean {
    return this.transport.kind === "plan-only";
  }

  async tools(refresh = false): Promise<ToolInfo[]> {
    if (!this.toolCache || refresh) this.toolCache = await this.transport.listTools();
    return this.toolCache;
  }

  async toolDiff(): Promise<{ missing: string[]; extra: string[]; total: number }> {
    const names = new Set((await this.tools(true)).map((t) => t.name));
    return {
      missing: EXPECTED_STUDIO_TOOLS.filter((t) => !names.has(t)),
      extra: [...names].filter((n) => !(EXPECTED_STUDIO_TOOLS as readonly string[]).includes(n)).sort(),
      total: names.size,
    };
  }

  async studios(): Promise<StudioInfo[]> {
    const res = await this.transport.call("list_roblox_studios", {});
    if (res.isError) throw new StudioUnavailable(`list_roblox_studios failed: ${res.text}`, "Open a place in Roblox Studio with the MCP server enabled.");
    return parseStudioList(res.text);
  }

  /** Target selection: explicit id > unique rgblox.json match > the only open Studio. Never guesses. */
  async selectTarget(requested: string | undefined, config?: RgbloxConfig): Promise<StudioInfo> {
    const list = await this.studios();
    if (requested) {
      const hit = list.find((s) => s.id === requested);
      if (!hit) throw new StudioUnavailable(`No open Studio has id ${requested}`, "Call rgblox_status to see open Studio instances.");
      return hit;
    }
    if (list.length === 0) {
      throw new StudioUnavailable("No Roblox Studio instance is connected", "Open a place in Roblox Studio and enable Assistant > ... > Manage MCP Servers > Enable Studio as MCP server.");
    }
    const want = config?.studio;
    if (want?.placeId !== undefined || want?.name !== undefined) {
      const matches = list.filter((s) => (want.placeId !== undefined ? s.placeId === want.placeId : true) && (want.name !== undefined ? s.name === want.name || s.name.startsWith(want.name + " (") : true));
      if (matches.length === 1) return matches[0]!;
      if (matches.length === 0) {
        throw new StudioUnavailable(
          `No open Studio matches rgblox.json studio ${JSON.stringify(want)}. Open: ${list.map((s) => s.name).join("; ")}`,
          "Open the right place, fix rgblox.json, or pass studio_id explicitly.",
        );
      }
      throw new TargetAmbiguous(matches);
    }
    if (list.length === 1) return list[0]!;
    throw new TargetAmbiguous(list);
  }

  async call(tool: string, args: Record<string, unknown>, studio: StudioInfo): Promise<ToolCallResult> {
    return this.transport.call(tool, { ...args, studio_id: studio.id });
  }

  /** Run an RGblox payload and parse its JSON result. Throws PlanOnlyRequired in plan-only mode. */
  async execLuau<T = Record<string, unknown>>(code: string, studio: StudioInfo, datamodel: "Edit" | "Server" | "Client" = "Edit"): Promise<T> {
    const res = await this.call("execute_luau", { code, datamodel_type: datamodel }, studio);
    if (res.isError) throw new LuauError(res.text);
    return parsePayloadResult<T>(res.text);
  }
}

export class LuauError extends Error {
  readonly capability: boolean;
  constructor(text: string) {
    super(`execute_luau failed: ${text.slice(0, 600)}`);
    this.capability = /lacking capability|capabilit/i.test(text);
  }
}
