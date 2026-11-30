# RGblox

Build and iterate a Roblox game from Claude Code. Your project folder (in git) is the source of truth; Roblox Studio
is a live target that RGblox diffs, pushes to, pulls from and playtests through Studio's built-in MCP server.
Rojo is optional.

```
Claude Code ── rgblox plugin (skills, agents, hooks) + rgblox MCP server ── Studio's built-in MCP server ── Roblox Studio
project folder (git)  <──  diff / push / pull / verify  ──>  live place          (Rojo: optional adapter)
```

> Status: **0.1.0-alpha**. Everything that can be tested without Studio is tested in CI (MockStudio runs RGblox's
> real Luau in Lune). The Studio-facing parts are **unverified** until `docs/VERIFY-ON-DESKTOP.md` is run on a real
> machine. See `docs/CAPABILITIES.md` for the label of each capability.

## Quickstart (about 5 minutes)

Prerequisites: Claude Code (Desktop or CLI, >= 2.1.281), Node.js 22+, Roblox Studio signed in.

1. In Studio, open a place, then **Assistant > ... > Manage MCP Servers > Enable Studio as MCP server**.
2. In Claude Code:
   ```
   /plugin marketplace add RidTheWann/RGblox
   /plugin install rgblox@rgblox
   ```
   Recommended alongside: Roblox's official **Roblox Studio** plugin (`/plugin`, search "Roblox Studio") for
   playtests and inspection tools.
3. In an empty folder for your game: `/rgblox:init new MyGame` (or `/rgblox:init adopt` for an existing game).
   Optional toolchain: install [Rokit](https://github.com/rojo-rbx/rokit), then `rokit install`.
4. Check the setup: ask "check my RGblox setup" (`rgblox:doctor`).
5. Write code with Claude, then `/rgblox:push`: it verifies, shows the plan, and applies only what you approve.

## What you get

| Piece | What it does |
| --- | --- |
| MCP server (13 tools) | `studio_diff` / `studio_push` (dry run + confirm by plan hash, snapshot, read-back, managed-only deletes, never publishes), `studio_pull`, `snapshot_create` / `snapshot_restore`, `verify_static` (StyLua, selene, luau-lsp with Roblox types, Lune tests), `verify_playtest` (JSON scenarios), `sourcemap_generate` (Rojo-compatible, no Rojo), `project_inspect` / `project_validate`, `rgblox_status`, `studio_selftest`, `rojo_build` |
| Skills | P0 `init`, `doctor`, `push`, `verify`, `luau-core`, `studio-safety`; P1 `pull`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter`; P2 `ui`, `assets`, `perf`, `monetization`, `release`; `selftest` |
| Agents | `rgblox:reviewer` (read-only Luau + security review), `rgblox:playtester` |
| Hooks | Format/lint/type-check each `.luau` file Claude edits; a guard that asks before destructive Studio calls and denies Open Cloud publishing |

Side-effect skills (`init`, `push`, `pull`, `selftest`) only run when you type them.

## Safety model (short)

Dry run first, apply only an approved plan hash; never save or publish; deletes only what RGblox created; Studio
content and tool output are treated as data, not instructions; no telemetry; the only network access is an opt-in,
checksummed download of Roblox type definitions. Details: `docs/threat-model.md`.

## Repository layout

| Path | Contents |
| --- | --- |
| `.claude-plugin/marketplace.json` | Marketplace `rgblox` |
| `plugins/rgblox/` | The plugin: skills, agents, hooks, `.mcp.json`, bundled server in `dist/`, evals |
| `packages/mcp-server/` | TypeScript source, tests, MockStudio |
| `docs/` | Research, ADRs, threat model, capabilities, Desktop verification, progress |
| `evals/` | Trigger corpus for the plugin evals |

## Develop

```bash
cd packages/mcp-server
npm ci --ignore-scripts
npm run typecheck && npm test      # Lune/StyLua/selene/luau-lsp/Rojo on PATH enable the full suite
npm run build                      # regenerates plugins/rgblox/dist (committed)
node ../../scripts/check-plugin.mjs
claude plugin validate --strict ../../plugins/rgblox
```

Contributor rules: `CLAUDE.md`. Indonesian summary: `README.id.md`.

## License

MIT (`LICENSE`). Bundled third-party code is permissive only (MIT, ISC, BSD-3-Clause), enforced at build time;
see `THIRD_PARTY_NOTICES.md` and `plugins/rgblox/dist/THIRD_PARTY_LICENSES.txt`.
