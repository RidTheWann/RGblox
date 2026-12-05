# RGblox Plugin

**Dual-provider Roblox game engineering plugin for Claude Code and Google Antigravity.**

Your project folder (Git) is the source of truth and Roblox Studio is the live target via Studio's built-in MCP server. **Rojo is completely optional**—native/Script-Sync projects emit `--!strict` Luau builders automatically, while Rojo projects keep `.model.json` and `rojo_build` compatibility.

## What's Inside

- **21 MCP Tools**: deterministic Studio sync (`studio_diff`, `studio_push`, `studio_pull`, `snapshot_create`, `snapshot_restore`, `studio_selftest`), headless verification (`verify_static`, `verify_playtest`, `sourcemap_generate`), project management (`project_inspect`, `project_validate`, `rgblox_status`, `rojo_build`), token optimization (`skill_load`, `compact_prompt`), and parametric builders (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`, `sfx_build`).
- **22 Skills**: workflow skills (`init`, `doctor`, `push`, `pull`, `verify`, `selftest`), Luau & systems (`luau-core`, `architecture`, `studio-safety`, `playtest-qa`, `open-cloud`, `rojo-adapter`), art, motion & world (`modeling-3d`, `world-lighting`, `ui`, `animation`, `vfx`, `assets`), and tuning/shipping (`perf`, `monetization`, `release`, `token-saver`).
- **5 Specialized Agents**: `reviewer` (read-only Luau/security audit), `playtester`, `builder-3d` (19-primitive 3D + 6-biome AAA world & terrain artist), `ui-designer` (ForgeGUI-inspired 10-theme/10-style/17-template UI architect with palettes from the game's own colours, 64 original icons and no emoji), and `animator` (22-clip character animation with AnimGraph/IK plus 28-preset Niagara-style VFX).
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

## When RGblox asks, and when it hands off

- **Every mode except bypass permissions** (Manual, Accept edits, Plan, Auto; in `dontAsk` its prompts become refusals): RGblox's guard asks before confirmed pushes, pulls and restores, risky Luau, saves, uploads and Open Cloud writes, and Claude waits for your yes before applying a plan.
- **Bypass permissions** (desktop app: turn it on in Settings, then pick it in the mode menu; terminal: `claude --dangerously-skip-permissions`): RGblox hands off completely. No RGblox prompts and no questions from Claude: it applies plans, settles conflicts, deletes unmanaged instances and makes permanent writes on its own, then reports them with snapshot ids for undo. Only publishing stays blocked. Only you can turn bypass on; a project cannot.
- **Google Antigravity** has no bypass mode: set `RGBLOX_GUARD=handoff` in the environment that starts Antigravity, never in a project file. `/rgblox:doctor` (`/doctor`) shows the guard mode.

RGblox never saves or publishes your place, never uploads animations or assets, collects zero telemetry, and keeps every write behind a dry run and `plan_hash` confirmation, approved by you or, in handoff, by Claude. Full documentation: [`../../README.md`](../../README.md).
