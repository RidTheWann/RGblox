---
name: doctor
description: Diagnose an RGblox setup end to end - Node version, Roblox Studio MCP connection and open places, Studio tool-list drift, Roblox's plugin, the Luau toolchain (StyLua, selene, luau-lsp, Lune, Rokit, Rojo), type definitions and the game folder. Use when the user asks to check the setup, when an RGblox or Studio tool fails to connect, or before a first push. Not for running code checks on the game (use rgblox:verify) or fixing game bugs.
allowed-tools: Bash(node --version) Bash(stylua --version) Bash(selene --version) Bash(luau-lsp --version) Bash(lune --version) Bash(rokit --version) Bash(rojo --version) Bash(claude --version) Read Glob mcp__plugin_rgblox_rgblox__rgblox_status mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate
---

# RGblox doctor

Run every check, then print one table: check, status (OK / WARN / FAIL), and the fix. Run the read-only checks
without asking. Do not install anything or change settings yourself; give the exact command for the user.

## Checks

1. **Node.js >= 22** (`node --version`). RGblox's server and hooks run on it. FAIL fix: install Node 22 LTS or newer.
2. **Claude Code version** (`claude --version`). RGblox needs >= 2.1.295 (the guard blocks a Studio write when the guard itself fails only from there; plugin MCP validation needs >= 2.1.281); WARN if older.
3. **RGblox server**: call `rgblox_status`. If the tool is missing, the RGblox MCP server did not start: tell the
   user to run `/mcp` and look at `plugin:rgblox:rgblox` (usually Node missing from PATH).
   **Installed copy** (`rgblox_status.rgblox`): Claude Code replaces an installed copy only when its version changes,
   and every RGblox build since 2026-12-07 ends in `+` and 12 hex digits. A version without them (such as
   `0.1.0-alpha.0`) is an older copy that never updated (fixes such as the guard's bypass handoff are missing from
   it): WARN, with the fix `claude plugin marketplace update rgblox` then `claude plugin update rgblox@rgblox` in a
   terminal, then restart Claude Code. Give the same fix when the user says RGblox still asks under bypass
   permissions. In Antigravity, update RGblox through its plugin manager or run the README's install command again.
4. **Transport** (from `rgblox_status.transport`):
   - `stdio`: RGblox found Studio's MCP server. Good.
   - `plan-only`: Studio's server was not found (or `RGBLOX_TRANSPORT=plan-only`). RGblox still works, but every
     Studio step goes through Roblox's own tools. WARN.
5. **Studio reachable** (`rgblox_status.studios`): zero studios -> FAIL with the fix "open a place in Studio, then
   Assistant > ... > Manage MCP Servers > Enable Studio as MCP server". Several -> WARN: RGblox needs `studio_id`
   or `"studio": {"placeId": ...}` in `rgblox.json`; show the names.
6. **Studio tool drift** (`rgblox_status.studio_tools`): list `missing` tools (RGblox needs `execute_luau`,
   `list_roblox_studios`, `get_studio_state`; the playtest tools for `verify_playtest`). `extra` tools are fine:
   Studio adds tools over time.
7. **Roblox's plugin**: check whether tools named `mcp__plugin_roblox-studio_windows__*` or `..._macos__*` (or a
   manual `mcp__Roblox_Studio__*` registration) are available to you. RGblox composes on top of them for playtests
   and inspection. If both the plugin and a manual registration exist, WARN: keep one (duplicate tools confuse
   routing). Only the OS-specific server of Roblox's plugin connects; the other showing as failed in `/mcp` is normal.
8. **Toolchain**: `stylua --version`, `selene --version`, `luau-lsp --version`, `lune --version`, `rokit --version`;
   `rojo --version` is optional. Missing -> WARN with `rokit install` (if the game has `rokit.toml`) or
   `rokit add <repo>`. Compare with the versions pinned in the game's `rokit.toml` if present.
9. **Type definitions**: if `verify_static` would skip `analyze` because definitions are not cached, say so and
   offer the one-time download (`verify_static` with `download_definitions: true`; needs the user's OK because it
   fetches a pinned file from raw.githubusercontent.com).
10. **Game folder**: `project_inspect` + `project_validate`. Mode, counts, errors. No `rgblox.json` and no
    `*.project.json` -> suggest `/rgblox:init`.
11. **selene std**: if `selene.toml` has `std = "roblox"` and there is no `roblox.yml`, selene downloads the API
    dump on first run (needs network). WARN only if a previous run failed.
12. **Guard mode** (`rgblox_status.guard`). Report it; no value is a problem. `bypass` (Claude Code): RGblox asks in
    every permission mode except bypass permissions, where it hands off (no RGblox prompts; Claude applies clean
    plans itself). `ask` (default) or `handoff` (Antigravity): `RGBLOX_GUARD` in the environment that starts it.

## Output

A table, then at most three next steps in priority order. Never paste secrets or full environment dumps.
