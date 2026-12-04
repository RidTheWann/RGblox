# RGblox Plugin

**Dual-provider Roblox game engineering plugin for Claude Code and Google Antigravity.**

Your project folder (Git) is the source of truth and Roblox Studio is the live target via Studio's built-in MCP server. **Rojo is completely optional**—native/Script-Sync projects emit `--!strict` Luau builders automatically, while Rojo projects keep `.model.json` and `rojo_build` compatibility.

## What's Inside

- **20 MCP Tools**: deterministic Studio sync (`studio_diff`, `studio_push`, `studio_pull`, `snapshot_create`, `snapshot_restore`, `studio_selftest`), headless verification (`verify_static`, `verify_playtest`, `sourcemap_generate`), project management (`project_inspect`, `project_validate`, `rgblox_status`, `rojo_build`), token optimization (`skill_load`, `compact_prompt`), and parametric builders (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`).
- **22 Skills**: workflow skills (`init`, `doctor`, `push`, `pull`, `verify`, `selftest`), Luau & systems (`luau-core`, `architecture`, `studio-safety`, `playtest-qa`, `open-cloud`, `rojo-adapter`), art, motion & world (`modeling-3d`, `world-lighting`, `ui`, `animation`, `vfx`, `assets`), and tuning/shipping (`perf`, `monetization`, `release`, `token-saver`).
- **5 Specialized Agents**: `reviewer` (read-only Luau/security audit), `playtester`, `builder-3d` (19-primitive 3D + 6-biome AAA world & terrain artist), `ui-designer` (ForgeGUI-inspired 10-theme/12-template UI architect), and `animator` (22-clip character animation with AnimGraph/IK plus 28-preset Niagara-style VFX).
- **Dual-Protocol Safety & Quality Hooks**: automatic PostToolUse formatting/linting on `.luau` edits plus a fail-closed PreToolUse guard that asks before Studio writes and blocks Open Cloud publishing. For full-handoff sessions you can switch it to `handoff` (below).

## Install

**Claude Code**:
```text
/plugin marketplace add RidTheWann/RGblox
/plugin install rgblox@rgblox
```

**Google Antigravity** (CLI, App, or IDE):
```bash
agy plugin install https://github.com/RidTheWann/RGblox
```

Requires **Node.js 22+** on `PATH` and Roblox Studio with **Enable Studio as MCP server** turned on.

## Commands & Shorthands

- **Claude Code**: `/rgblox:init`, `/rgblox:push`, `/rgblox:pull`, `/rgblox:selftest`
- **Google Antigravity**: `/init`, `/push`, `/pull`, `/selftest`
- **Token-Saver Shorthands** (`compact_prompt`): `c:` (`/code`), `e:` (`/explain`), `f:` (`/fix`), `r:` (`/review`), `v:` (`/verify`), `p:` (`/push`), `d:` (`/doctor`), `3d:` (`/model`), `ui:` (`/ui`), `w:` (`/world`), `a:` (`/anim`), `fx:` (`/vfx`).

## Guard mode (ask or handoff)

- **`ask`** (default): RGblox's guard asks before confirmed pushes, pulls and restores, risky Luau, saves, uploads and Open Cloud writes, and Claude waits for your yes before applying a plan.
- **`handoff`**: for sessions you hand off fully (for example Claude Code's bypass or auto mode). RGblox stops asking and your client's permission mode decides those calls; Claude applies clean dry-run plans without waiting. It still asks you before `force`, deleting unmanaged instances, resolving conflicts and permanent writes outside the place, and publishing stays blocked.
- **Turn it on**: Claude Code: `/config`, RGblox's **Guard mode** = `handoff` (stored in your user settings; a project cannot set it). Google Antigravity: set `RGBLOX_GUARD=handoff` in the environment that starts Antigravity, never in a project file. `/rgblox:doctor` (`/doctor`) shows the mode.

RGblox never saves or publishes your place, never uploads animations or assets, collects zero telemetry, and keeps every write behind a dry run and `plan_hash` confirmation, approved by you or, in `handoff`, by Claude. Full documentation: [`../../README.md`](../../README.md).
