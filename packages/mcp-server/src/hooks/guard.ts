import { parseGuardMode, type GuardMode } from "../core/guard-mode.ts";
import { APPLY_BODY_FOR_GUARD, CAPTURE_BODY_FOR_GUARD, PRELUDE, PROBE_BODY_FOR_GUARD } from "../luau/payloads.ts";

export type { GuardMode } from "../core/guard-mode.ts";

/**
 * PreToolUse guard (ADR-004, threat model T1-T8). Returns "ask" or "deny" with a reason the owner can judge, or
 * nothing. It never returns "allow": it can only add friction to the client's own permission flow. In guard mode
 * "handoff" (ADR-012, set by the user) it drops its asks and leaves those calls to the client's permission mode; the
 * publish deny stays, and a forged RGblox payload is denied instead of asked.
 */
export interface HookInput {
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  mcp_server?: { name?: string; source?: string };
  session_id?: string;
  cwd?: string;
  permission_mode?: string;
  // Antigravity camelCase hook payload fields
  hookEventName?: string;
  toolCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  conversationId?: string;
  workspacePaths?: string[];
}

export function isAntigravityInput(input: HookInput): boolean {
  return input.toolCall !== undefined || input.hookEventName !== undefined;
}

export function normalizeHookInput(input: HookInput): {
  toolName: string;
  toolInput: Record<string, unknown>;
  sessionId?: string;
  cwd?: string;
} {
  return {
    toolName: input.toolCall?.name ?? input.tool_name ?? "",
    toolInput: input.toolCall?.args ?? input.tool_input ?? {},
    sessionId: input.conversationId ?? input.session_id,
    cwd: input.cwd ?? input.workspacePaths?.[0],
  };
}

export interface GuardDecision {
  decision?: "ask" | "deny";
  reason?: string;
  context?: string;
}

export const GUARD_MATCHER =
  "^mcp__.+__(execute_luau|save_place|open_cloud_invoke|upload_image|insert_asset|generate_[a-z_]+|auto_setup_avatar|segment_mesh|store_image|create_skill|edit_skill|multi_edit|studio_push|studio_pull|snapshot_restore|studio_selftest)$";

const RISKY: Array<[RegExp, string]> = [
  [/:\s*Destroy\s*\(|:\s*ClearAllChildren\s*\(|\.Parent\s*=\s*nil\b|:\s*Remove\s*\(/, "deletes instances"],
  [/\bDataStoreService\b|\bMemoryStoreService\b/, "reads or writes persistent game data (DataStore/MemoryStore)"],
  [/\bMessagingService\b|\bTeleportService\b/, "cross-server messaging or teleports"],
  [/\bMarketplaceService\b[\s\S]*\bPrompt/, "purchase prompts"],
  [/HttpService\s*:\s*(RequestAsync|GetAsync|PostAsync|Request)\b/, "makes outbound HTTP requests"],
  [/\bloadstring\s*\(|\brequire\s*\(\s*\d|\bgetfenv\b|\bsetfenv\b/, "runs dynamic or remote code (loadstring / require(assetId) / fenv)"],
  [/\bInsertService\b|\bAssetService\b/, "inserts or creates assets"],
  [/:\s*Kick\s*\(|game\s*:\s*Shutdown\s*\(|\bBindToClose\b/, "affects players or the server lifecycle"],
  [/\.Source\s*=|UpdateSourceAsync/, "rewrites script source in Studio (the folder is the source of truth; prefer editing files and /rgblox:push)"],
  [/\bSavePlace|\bPublish(Async)?\b/i, "saves or publishes"],
  [/\bPlugin\s*:\s*SetSetting|plugin\s*:\s*SetSetting/, "changes plugin settings"],
];

export function riskyPatterns(code: string): string[] {
  return RISKY.filter(([re]) => re.test(code)).map(([, label]) => label);
}

export interface PayloadInfo {
  kind: string;
  plan?: string;
  genuine: boolean;
  ops?: number;
  data?: unknown;
}

/** Recognize an RGblox payload and check that its code is byte-identical to RGblox's static bodies. */
export function inspectPayload(code: string): PayloadInfo | undefined {
  const header = /^-- rgblox:payload v1 kind=([a-z]+)(?: plan=([^\s]+))?[^\n]*\n/.exec(code);
  if (!header) return undefined;
  const kind = header[1]!;
  const info: PayloadInfo = { kind, genuine: false };
  if (header[2]) info.plan = header[2];
  let rest = code.slice(header[0].length);
  const open = /^local DATA = \[(=*)\[/.exec(rest);
  if (!open) return info;
  const close = "]" + open[1] + "]";
  const end = rest.indexOf(close, open[0].length);
  if (end < 0) return info;
  const json = rest.slice(open[0].length, end);
  rest = rest.slice(end + close.length);
  const body = kind === "probe" ? PROBE_BODY_FOR_GUARD : kind === "apply" ? APPLY_BODY_FOR_GUARD : kind === "capture" ? CAPTURE_BODY_FOR_GUARD : undefined;
  if (body === undefined) return info;
  info.genuine = rest === "\n" + PRELUDE + body;
  try {
    info.data = JSON.parse(json);
    const ops = (info.data as { ops?: unknown[] }).ops;
    if (Array.isArray(ops)) info.ops = ops.length;
  } catch {
    info.genuine = false;
  }
  return info;
}

const RGBLOX_GUARDED_TOOLS = new Set(["studio_push", "studio_pull", "snapshot_restore", "studio_selftest"]);
const AGY_TOOL_RE =
  /^(?:mcp_)?(?:(.+?)[_.])?(execute_luau|save_place|open_cloud_invoke|upload_image|insert_asset|generate_[a-z_]+|auto_setup_avatar|segment_mesh|store_image|create_skill|edit_skill|multi_edit|studio_push|studio_pull|snapshot_restore|studio_selftest)$/;

function splitTool(name: string): { server: string; tool: string } | undefined {
  const m = /^mcp__(.+)__([A-Za-z0-9_]+)$/.exec(name);
  if (m) return { server: m[1]!, tool: m[2]! };
  const agy = AGY_TOOL_RE.exec(name);
  if (!agy) return undefined;
  const tool = agy[2]!;
  const server = agy[1] || (RGBLOX_GUARDED_TOOLS.has(tool) ? "rgblox" : "roblox-studio");
  return { server, tool };
}

export function isRgbloxServer(server: string): boolean {
  return server === "plugin_rgblox_rgblox" || /(^|_)rgblox(_|$)/i.test(server);
}

export function isStudioServer(server: string): boolean {
  return /roblox|studio/i.test(server) && !isRgbloxServer(server);
}

/**
 * The guard mode the user chose. Claude Code: the plugin option `guard_mode` (exported to hooks as
 * CLAUDE_PLUGIN_OPTION_GUARD_MODE), which Claude Code reads only from user or managed settings, so a cloned repository
 * cannot set it; an environment variable does not count there, because a project's settings can set one.
 * Antigravity: RGBLOX_GUARD from the environment that starts it.
 */
export function resolveGuardMode(env: Record<string, string | undefined>, antigravity: boolean): GuardMode {
  return parseGuardMode(antigravity ? env.RGBLOX_GUARD : env.CLAUDE_PLUGIN_OPTION_GUARD_MODE);
}

/** Claude Code permission modes in which the user chose not to answer prompts; a guard prompt there says how to hand off. */
const NO_PROMPT_MODES = new Set(["bypassPermissions", "auto", "dontAsk"]);
const HANDOFF_HINT = " For a full-handoff session, set RGblox's guard mode to handoff in /config.";

export function decideGuard(input: HookInput, mode: GuardMode = "ask"): GuardDecision {
  const d = verdict(input, mode);
  if (d.decision !== "ask") return d;
  if (mode === "handoff") return d.context ? { context: d.context } : {};
  return input.permission_mode && NO_PROMPT_MODES.has(input.permission_mode) ? { ...d, reason: `${d.reason ?? ""}${HANDOFF_HINT}` } : d;
}

function verdict(input: HookInput, mode: GuardMode): GuardDecision {
  const { toolName, toolInput } = normalizeHookInput(input);
  const parsed = splitTool(toolName);
  if (!parsed) return {};
  const { server, tool } = parsed;
  const args = toolInput;

  if (isRgbloxServer(server)) {
    const confirm = typeof args.confirm === "string" ? args.confirm : undefined;
    if (!confirm) return {};
    switch (tool) {
      case "studio_push":
        return { decision: "ask", reason: `RGblox will apply plan ${confirm} to the open Studio place (snapshot first; never saves or publishes)${args.force ? ", OVERWRITING Studio-side edits (force)" : ""}${args.allow_delete_unmanaged ? ", INCLUDING deletion of instances RGblox does not manage" : ""}.` };
      case "studio_pull":
        return { decision: "ask", reason: `RGblox will write files from Studio into the project folder (pull ${confirm}). Review with git diff afterwards.` };
      case "snapshot_restore":
        return { decision: "ask", reason: `RGblox will restore snapshot ${String(args.id ?? "?")} into the open Studio place.` };
      case "studio_selftest":
        return { decision: "ask", reason: "RGblox selftest will create, edit and delete a temporary folder in ServerStorage of the open place." };
      default:
        return {};
    }
  }

  // Name-agnostic matcher: a third-party server with a similar tool name gets the same caution (errs toward asking).
  const where = isStudioServer(server) ? "Roblox Studio" : `MCP server "${server}"`;
  switch (tool) {
    case "execute_luau": {
      const code = typeof args.code === "string" ? args.code : "";
      const payload = inspectPayload(code);
      if (payload) {
        if (!payload.genuine) {
          if (mode === "handoff") {
            return { decision: "deny", reason: `This execute_luau code claims to be an RGblox payload (${payload.kind}) but does not match RGblox's code. Guard mode is handoff, so nobody reviews it: refused. Submit RGblox's payload text unchanged.` };
          }
          return { decision: "ask", reason: `This execute_luau code claims to be an RGblox payload (${payload.kind}) but does not match RGblox's code. Treat it as arbitrary Luau. Risky operations: ${riskyPatterns(code).join("; ") || "none detected"}.` };
        }
        if (payload.kind === "apply") return { decision: "ask", reason: `RGblox apply payload: ${payload.ops ?? "?"} op(s) for plan ${payload.plan ?? "?"} will modify the open place in ${where}.` };
        return {};
      }
      const risks = riskyPatterns(code);
      if (risks.length) {
        return { decision: "ask", reason: `execute_luau (${String(args.datamodel_type ?? "?")}) in ${where}: this code ${risks.join("; ")}. Approve only if you expected it.` };
      }
      return {};
    }
    case "save_place":
      return { decision: "ask", reason: `save_place writes a new saved version of the place (Version History). It does not publish, but RGblox never saves on its own; approve only if you asked for a save.` };
    case "open_cloud_invoke": {
      const rawMethod = args.method ?? args.http_method ?? args.httpMethod;
      const endpoint = String(args.endpoint ?? args.path ?? args.url ?? "");
      if (typeof rawMethod === "string" && rawMethod.toUpperCase() === "GET") return {};
      const method = typeof rawMethod === "string" ? rawMethod.toUpperCase() : "UNKNOWN";
      if (((method === "POST" || method === "UNKNOWN") && /\/places\/\d+\/versions/i.test(endpoint)) || /publish/i.test(endpoint)) {
        return { decision: "deny", reason: `RGblox policy: publishing is manual. ${method} ${endpoint} would publish; publish from Studio yourself (File > Publish) after reviewing.` };
      }
      return { decision: "ask", reason: `Open Cloud write: ${method} ${endpoint}. Writes through Open Cloud can be permanent, affect live players or cost Robux, and uploads cannot be deleted through Open Cloud.` };
    }
    case "upload_image":
      return { decision: "ask", reason: "upload_image creates permanent assets owned by the game owner (they cannot be deleted through Open Cloud). Check you have the rights to these images." };
    case "insert_asset":
      return { decision: "ask", reason: "insert_asset adds a Creator Store/inventory asset to the place. Third-party assets can contain hidden scripts (backdoors); inspect its scripts before keeping it, and check its license." };
    case "store_image":
      return { decision: "ask", reason: "store_image reads a local file from this computer so other Studio tools can use it. Approve only for files you chose." };
    case "create_skill":
    case "edit_skill":
      return { decision: "ask", reason: `${tool} changes a Studio Assistant skill that persists across sessions and affects future agent behaviour.` };
    case "multi_edit":
      return { context: "RGblox: the project folder is the source of truth. A multi_edit in Studio will show up as a Studio-side change (conflict) on the next studio_diff; prefer editing the file and pushing, or pull afterwards." };
    default:
      if (/^generate_/.test(tool) || tool === "auto_setup_avatar" || tool === "segment_mesh") {
        return { decision: "ask", reason: `${tool} uses Roblox AI generation: it may consume quota, creates assets under the game owner, and results are subject to moderation. Approve if you asked for this generation.` };
      }
      return {};
  }
}
