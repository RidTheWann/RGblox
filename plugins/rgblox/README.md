# RGblox plugin

Build and iterate a Roblox game from Claude Code or Google Antigravity with your project folder as the source of truth
and Roblox Studio as a live target. RGblox composes on top of Roblox Studio's built-in MCP server: it adds a
deterministic diff/push/pull with dry run and undo, a headless Luau verification ladder (StyLua, selene, luau-lsp
with Roblox types, Lune tests), JSON playtest scenarios, curated skills, specialized agents (`reviewer`,
`playtester`, `builder-3d`, `ui-designer`), GUI/3D/World parametric builders (`gui_build`, `model_build`, `world_build`), workspace rules, and safety hooks.

## Install

**Claude Code**:
```
/plugin marketplace add RidTheWann/RGblox
/plugin install rgblox@rgblox
```

**Google Antigravity** (CLI, App, or IDE):
```bash
agy plugin install https://github.com/RidTheWann/RGblox
```

Requires Node.js 22+ on PATH and Roblox Studio with "Enable Studio as MCP server" turned on. Then run
`/rgblox:init` (Claude Code) or `/init` (Antigravity) in your game folder and ask "check my RGblox setup".

## Commands you type

Claude Code: `/rgblox:init`, `/rgblox:push`, `/rgblox:pull`, `/rgblox:selftest`.
Antigravity: `/init`, `/push`, `/pull`, `/selftest`.
Other skills (`verify`, `doctor`, `luau-core`, `studio-safety`, `architecture`, `playtest-qa`, `open-cloud`,
`rojo-adapter` [optional], `modeling-3d`, `world-lighting`, `ui`, `assets`, `perf`, `monetization`, `release`, `token-saver`)
load automatically when relevant (or on demand via `skill_load`). Use shorthands like `c:`, `e:`, `f:`, `r:`, `3d:`, `ui:`, `w:`
or `compact_prompt` for concise replies; Rojo is optional and `model_build`/`gui_build`/`world_build` emit `--!strict` Luau or `.model.json` automatically.

RGblox never saves or publishes your place, collects no telemetry, and only downloads Roblox type definitions when you
allow it. Documentation: https://github.com/RidTheWann/RGblox
