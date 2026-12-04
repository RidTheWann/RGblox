---
name: open-cloud
description: Use Roblox Open Cloud from Claude Code through Studio's open_cloud_invoke (no API key) with per-game permissions - read game settings, manage developer products and passes, data stores, assets - safely and without publishing. Use when the user asks for something only Open Cloud can do for their published game. Not for in-place edits (use the folder and /rgblox:push), not for publishing (always manual), and not for unpublished local places.
---

# Open Cloud through Studio

Studio's MCP server exposes `open_cloud_invoke` (Roblox's plugin tools). Studio holds the credentials; the client
never sees them. Permissions are per game, per person, set by the owner in Studio: **MCP** (bottom-right) > **MCP
Permissions**, levels Safe / Balanced (default) / Full / Custom.

Requirements: a place that belongs to a **published** game, the user can manage that game, and for data stores in
Studio, Game Settings > Security > Enable Studio Access to API Services.

## Before calling

1. Load Studio's own skills for this, they are kept current by Roblox: `skill` tool with `rbx-open-cloud-usage`
   (endpoints, errors) and `rbx-permissions` (which scopes a task needs). Prefer them over memory.
2. Work out the minimal scopes. If a scope is missing, tell the user exactly which section and toggle to enable;
   never ask for "Full access" to be safe.
3. Show the request (method, endpoint under `https://apis.roblox.com`, body) and its effect. Reads (`GET`) are fine to
   run; writes need a yes (RGblox's guard asks as well). In handoff, run them without asking and report the effect.

## Never

- Publish a place (`POST .../places/{id}/versions` with publish semantics): denied by RGblox's guard. Publishing is
  done by the user in Studio.
- Upload assets without confirming rights and permanence: uploads are owned by the game owner (a group if the group
  owns the game) and Open Cloud cannot delete them.
- Change prices, products or passes without showing before/after values.
- Write to production data stores to "test". Use a separate test key or experience.

## Errors (from Roblox's docs)

| Error | Meaning |
| --- | --- |
| `Scope '<scope>' has not been granted` | Enable that permission in the MCP Permissions tab |
| HTTP 401/403 with the scope enabled | That endpoint does not accept the MCP token; use the Creator Dashboard or an API key |
| `lacking capability <capability>` | Only "Connect to the internet" (Network) can be granted |
| `domain <d> is not in the Assistant HTTP allowlist` | Add it under Connect to the internet > HTTP domain allow list |
| `Studio access to APIs is not allowed` | Enable Studio Access to API Services in Game Settings > Security |
