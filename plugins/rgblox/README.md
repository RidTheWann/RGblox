# RGblox Plugin

**Dual-provider Roblox game engineering plugin for Claude Code and Google Antigravity.**

RGblox is an independent open-source project (MIT). It is not affiliated with, endorsed by or sponsored by Roblox
Corporation; Roblox and Roblox Studio are its trademarks.

Your project folder (Git) is the source of truth and Roblox Studio is the live target via Studio's built-in MCP server. **Rojo is completely optional**—native/Script-Sync projects emit `--!strict` Luau builders automatically, while Rojo projects keep `.model.json` and `rojo_build` compatibility.

## What's Inside

- **21 MCP Tools**: deterministic Studio sync (`studio_diff`, `studio_push`, `studio_pull`, `snapshot_create`, `snapshot_restore`, `studio_selftest`), headless verification (`verify_static`, `verify_playtest`, `sourcemap_generate`), project management (`project_inspect`, `project_validate`, `rgblox_status`, `rojo_build`), token optimization (`skill_load`, `compact_prompt`), and parametric builders (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`, `sfx_build`).
- **24 Skills**: workflow skills (`init`, `doctor`, `push`, `pull`, `verify`, `selftest`), Luau & systems (`luau-core`, `architecture`, `studio-safety`, `playtest-qa`, `open-cloud`, `rojo-adapter`), art, motion & world (`modeling-3d`, `world-lighting`, `ui`, `game-ui-pipeline`, `animation`, `vfx`, `sfx`, `assets`), and tuning/shipping (`perf`, `monetization`, `release`, `token-saver`).
- **12 Specialized Agents**: `reviewer` (read-only Luau/security audit), `playtester`, `builder-3d` (19-primitive 3D + 6-biome AAA world & terrain artist), `ui-designer` (ForgeGUI-inspired 10-theme/10-style/17-template UI architect with palettes from the game's own colours, 246 original icons and no emoji), `animator` (22-clip character animation with AnimGraph/IK plus 28-preset Niagara-style VFX), six read-only critics, one per builder (`model-critic`, `world-critic`, `ui-critic`, `anim-critic`, `vfx-critic`, `sound-critic`: PASS, REVISE or REJECT), and `qa-judge`, which re-runs every QA and approves only grade A results that their critic passed.
- **Dual-Protocol Safety & Quality Hooks**: automatic PostToolUse formatting/linting on `.luau` edits plus a fail-closed PreToolUse guard that asks before Studio writes and blocks Open Cloud publishing. In a bypass-permissions session it hands off instead (below), and a Claude Code `UserPromptSubmit` hook tells Claude not to ask.

## Install

1. Install [Node.js](https://nodejs.org) 22 or newer (the LTS installer).
2. In Roblox Studio: **Assistant > ⋯ > Manage MCP Servers**, turn on **Enable Studio as MCP server**.
3. **Claude Code**: type in a chat, confirm, and choose **User**:
   ```text
   /plugin install rgblox --marketplace RidTheWann/RGblox
   ```
   Or from a terminal: `claude plugin install rgblox --marketplace RidTheWann/RGblox` (Claude Code 2.1.292+; older:
   `claude plugin marketplace add RidTheWann/RGblox`, then `claude plugin install rgblox@rgblox`).

   **Google Antigravity** (CLI, App, or IDE): `agy plugin install https://github.com/RidTheWann/RGblox`

Nothing to configure. Start a new session in your game folder and say "check my RGblox setup".

## Commands & Shorthands

- **Claude Code**: `/rgblox:init`, `/rgblox:push`, `/rgblox:pull`, `/rgblox:selftest`
- **Google Antigravity**: `/init`, `/push`, `/pull`, `/selftest`
- **Token-Saver Shorthands** (`compact_prompt`): `c:` (`/code`), `e:` (`/explain`), `f:` (`/fix`), `r:` (`/review`), `v:` (`/verify`), `p:` (`/push`), `d:` (`/doctor`), `3d:` (`/model`), `ui:` (`/ui`), `w:` (`/world`), `a:` (`/anim`), `fx:` (`/vfx`).
  When a builder shorthand fits one of `token-saver`'s recipes, the build call comes first: same files, grade A and gates, fewer steps.

## When RGblox asks, and when it hands off

- **Every mode except bypass permissions** (Manual, Accept edits, Plan, Auto; in `dontAsk` its prompts become refusals): RGblox's guard asks before confirmed pushes, pulls and restores, risky Luau, saves, uploads and Open Cloud writes, and Claude waits for your yes before applying a plan.
- **Bypass permissions** (desktop app: turn it on in Settings, then pick it in the mode menu; terminal: `claude --dangerously-skip-permissions`): RGblox hands off completely. No RGblox prompts and no questions from Claude: it applies plans, settles conflicts, deletes unmanaged instances and makes permanent writes on its own, then reports them with snapshot ids for undo. Only publishing stays blocked. Only you can turn bypass on; a project cannot.
- **Google Antigravity** has no bypass mode: set `RGBLOX_GUARD=handoff` in the environment that starts Antigravity, never in a project file. `/rgblox:doctor` (`/doctor`) shows the guard mode.

RGblox never saves or publishes your place, never uploads animations or assets, collects zero telemetry, and keeps every write behind a dry run and `plan_hash` confirmation, approved by you or, in handoff, by Claude.

## What RGblox runs, reads, writes and sends

- **Runs**: its own MCP server (`node dist/rgblox-mcp.mjs`, local, over stdio) and hook script (`node
  dist/rgblox-hooks.mjs`). To reach Studio, the server starts Roblox Studio's own MCP server: `mcp.bat` in
  `%LOCALAPPDATA%\Roblox` on Windows, the one inside Roblox Studio's app on macOS, or the command in
  `RGBLOX_STUDIO_COMMAND`. When they are on your PATH, it runs StyLua, selene, luau-lsp, Lune and Rojo on your project
  for checks and builds. It installs nothing.
- **Hooks**: `PreToolUse` on Studio-writing tools (Roblox Studio's, and RGblox's push, pull, restore and selftest) asks
  before risky writes, and denies Open Cloud publishing and RGblox Studio code that differs from its own; it never
  approves a tool call itself. `UserPromptSubmit` adds short notes to your prompts and never blocks one: in a
  game folder (`rgblox.json` or a `*.project.json`), a reminder of RGblox's rules on every prompt; the token-saver
  skill for a shorthand prompt; and, in a bypass-permissions session, that the session is handed off. `PostToolUse` on `Write`, `Edit` and `MultiEdit` of a `.luau` file formats that file in
  place with StyLua and reports what selene and luau-lsp find, when those tools are installed.
- **Reads**: your project folder and, through Studio's MCP server, the place open in Studio.
- **Writes**: files in your project folder when a tool you call writes them (builders, `studio_pull`), RGblox state
  and snapshots in the project's `.rgblox/` folder, and Studio changes only through a dry run and its `plan_hash`
  confirmation.
- **Network**: none by default. Only `verify_static` with `download_definitions: true` downloads Roblox type
  definitions from `raw.githubusercontent.com` (one pinned luau-lsp 1.70.1 file, SHA-256 checked) into the plugin's
  data folder (or `~/.rgblox/definitions`). It sends no project data. No telemetry, analytics or accounts.
- **Data**: stays on your machine, in your project folder and the plugin's data folder, until you delete it.
- **Source**: `dist/` is built by `npm run build` from the TypeScript sources in
  [`packages/mcp-server`](https://github.com/RidTheWann/RGblox/tree/main/packages/mcp-server), unminified. CI rebuilds
  it and fails if a committed byte differs; `dist/SHA256SUMS` holds its hashes and `dist/THIRD_PARTY_LICENSES.txt`
  the licenses of the bundled packages (MIT, ISC, BSD-3-Clause).
- **Other folders**: `evals/` holds eval cases for `claude plugin eval` (prompts, graders and mock tool results, not
  code your sessions run). `.antigravity-plugin/`, `mcp_config.json`, `hooks.json` and `rules/` are the same plugin
  for Google Antigravity.

Full documentation: [github.com/RidTheWann/RGblox](https://github.com/RidTheWann/RGblox#readme).
