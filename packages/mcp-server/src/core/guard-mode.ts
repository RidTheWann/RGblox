/**
 * Guard modes (ADR-012). "ask", the default: RGblox's guard asks before risky calls, and the agent waits for the
 * user's yes before it confirms a plan. "handoff": the user handed those approvals to the agent; the guard stops asking
 * and leaves each call to the client's own permission mode, and the agent confirms clean dry runs itself.
 * Claude Code hands off exactly when the session runs with bypass permissions (the hook reads it per call); Antigravity,
 * which reports no permission mode, hands off when the environment that starts it sets RGBLOX_GUARD=handoff.
 */
export type GuardMode = "ask" | "handoff";

/**
 * What the MCP server knows about the guard: "ask" or "handoff" from Antigravity's RGBLOX_GUARD, or "bypass" where
 * Claude Code's `.mcp.json` says the guard follows the session's permission mode (handoff only in bypass permissions).
 */
export type ServerGuard = GuardMode | "bypass";

/** Anything but "handoff" (case and surrounding spaces ignored) is "ask". */
export function parseGuardMode(raw: string | undefined): GuardMode {
  return raw?.trim().toLowerCase() === "handoff" ? "handoff" : "ask";
}

/** The MCP server's view: `RGBLOX_GUARD`, which Claude Code's `.mcp.json` sets to "bypass" and Antigravity inherits. */
export function serverGuardMode(env: Record<string, string | undefined>): ServerGuard {
  return env.RGBLOX_GUARD?.trim().toLowerCase() === "bypass" ? "bypass" : parseGuardMode(env.RGBLOX_GUARD);
}

/**
 * One line for rgblox_status: when the guard in this mode still asks (a bare "bypass" reads as "never asks"). The
 * agent cannot see its session's permission mode, so the bypass line names the signal it can see: the hook's
 * "RGblox handoff" note on prompts and dry runs.
 */
export function guardNote(mode: ServerGuard): string {
  if (mode === "bypass") {
    return 'RGblox\'s guard asks before risky calls unless Claude Code runs with bypass permissions; only then does an "RGblox handoff" note come with each prompt and dry run, and the agent confirms clean dry runs itself. Without that note, wait for the user\'s yes before confirming a plan.';
  }
  if (mode === "handoff") return "The user handed approvals to the agent: RGblox's guard does not ask, and the agent confirms clean dry runs itself and reports what ran.";
  return "RGblox's guard asks before risky calls, and the agent waits for the user's yes before it confirms a plan.";
}
