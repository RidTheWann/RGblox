/**
 * Guard modes (ADR-012). "ask", the default: RGblox's guard asks before risky calls in every permission mode, and the
 * agent waits for the user's yes before it confirms a plan. "handoff": the user handed those approvals to the agent;
 * the guard stops asking and leaves each call to the client's own permission mode, and the agent confirms clean dry
 * runs itself. Only the user sets it: Claude Code's plugin option `guard_mode` or, in Antigravity, `RGBLOX_GUARD`.
 */
export type GuardMode = "ask" | "handoff";

/** Anything but "handoff" (case and surrounding spaces ignored) is "ask", including an unsubstituted placeholder. */
export function parseGuardMode(raw: string | undefined): GuardMode {
  return raw?.trim().toLowerCase() === "handoff" ? "handoff" : "ask";
}

/**
 * The MCP server's guard mode: `RGBLOX_GUARD`. Claude Code sets it from the plugin option in the plugin's `.mcp.json`
 * (overriding any inherited value); Antigravity passes the environment that starts it.
 */
export function serverGuardMode(env: Record<string, string | undefined>): GuardMode {
  return parseGuardMode(env.RGBLOX_GUARD);
}
