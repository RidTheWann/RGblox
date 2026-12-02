export interface ToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface StudioInfo {
  id: string;
  name: string;
  placeId?: number;
}

export interface ToolCallResult {
  text: string;
  isError: boolean;
  /** Non-text content kinds returned by the tool (e.g. "image"), for reporting only. */
  otherContent: string[];
  /** Image content (base64), e.g. from screen_capture. */
  images?: Array<{ mimeType: string; data: string }>;
}

export interface StudioTransport {
  readonly kind: "stdio" | "plan-only" | "mock";
  listTools(): Promise<ToolInfo[]>;
  call(tool: string, args: Record<string, unknown>): Promise<ToolCallResult>;
  close(): Promise<void>;
  describe(): Record<string, unknown>;
}

/** Thrown by PlanOnlyTransport: the caller turns it into "submit this payload through Studio's own tool". */
export class PlanOnlyRequired extends Error {
  readonly tool: string;
  readonly args: Record<string, unknown>;
  constructor(tool: string, args: Record<string, unknown>) {
    super(`plan-only transport: submit ${tool} through Roblox Studio's own MCP tool`);
    this.tool = tool;
    this.args = args;
  }
}

export class StudioUnavailable extends Error {
  readonly hint: string;
  constructor(message: string, hint: string) {
    super(message);
    this.hint = hint;
  }
}

/** Tools RGblox relies on from Studio's built-in server (subset of create.roblox.com/docs/studio/mcp). */
export const EXPECTED_STUDIO_TOOLS = [
  "list_roblox_studios",
  "get_studio_state",
  "execute_luau",
  "multi_edit",
  "script_read",
  "search_game_tree",
  "inspect_instance",
  "start_stop_play",
  "get_console_output",
  "screen_capture",
  "character_navigation",
  "user_keyboard_input",
  "user_mouse_input",
] as const;

/** Parse list_roblox_studios output. Observed shape (Roblox eval mocks): [{"id": "...", "name": "Place (placeId 123)"}]. */
export function parseStudioList(text: string): StudioInfo[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    if (start < 0 || end < start) return [];
    try {
      raw = JSON.parse(text.slice(start, end + 1));
    } catch {
      return [];
    }
  }
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { studios?: unknown }).studios) ? (raw as { studios: unknown[] }).studios : [];
  const out: StudioInfo[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const id = o.id ?? o.studio_id ?? o.studioId;
    if (typeof id !== "string" && typeof id !== "number") continue;
    const name = typeof o.name === "string" ? o.name : String(id);
    let placeId = typeof o.placeId === "number" ? o.placeId : typeof o.place_id === "number" ? o.place_id : undefined;
    if (placeId === undefined) {
      const m = /placeId\s*[:=]?\s*(\d+)/i.exec(name);
      if (m) placeId = Number(m[1]);
    }
    const s: StudioInfo = { id: String(id), name };
    if (placeId !== undefined) s.placeId = placeId;
    out.push(s);
  }
  return out;
}
