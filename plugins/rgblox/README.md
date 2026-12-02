# RGblox plugin

Build and iterate a Roblox game from Claude Code with your project folder as the source of truth and Roblox Studio as
a live target. RGblox composes on top of Roblox Studio's built-in MCP server: it adds a deterministic diff/push/pull
with dry run and undo, a headless Luau verification ladder (StyLua, selene, luau-lsp with Roblox types, Lune tests),
JSON playtest scenarios, curated skills, a read-only reviewer agent, a playtester agent, and safety hooks.

## Install

```
/plugin marketplace add RidTheWann/RGblox
/plugin install rgblox@rgblox
```

Requires Node.js 22+ on PATH and Roblox Studio with "Enable Studio as MCP server" turned on. Then run
`/rgblox:init` in your game folder and ask "check my RGblox setup".

## Commands you type

`/rgblox:init`, `/rgblox:push`, `/rgblox:pull`, `/rgblox:selftest`. Other skills (`verify`, `doctor`, `luau-core`,
`studio-safety`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter`, `ui`, `assets`, `perf`, `monetization`,
`release`) load automatically when relevant.

RGblox never saves or publishes your place, collects no telemetry, and only downloads Roblox type definitions when you
allow it. Documentation: https://github.com/RidTheWann/RGblox
