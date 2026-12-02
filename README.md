# RGblox

Build and iterate a Roblox game from Claude Code or Google Antigravity. Your project folder (in git) is the source
of truth; Roblox Studio is a live target that RGblox diffs, pushes to, pulls from and playtests through Studio's
built-in MCP server. Rojo is optional.

```
Claude Code / Antigravity ── rgblox plugin (skills, agents, rules, hooks) + rgblox MCP server ── Studio MCP ── Roblox Studio
project folder (git)      <──  diff / push / pull / verify  ──>  live place               (Rojo: optional adapter)
```

> Status: **0.1.0-alpha**. Everything that can be tested without Studio is tested in CI (MockStudio runs RGblox's
> real Luau in Lune). The Studio-facing parts are **unverified** until `docs/VERIFY-ON-DESKTOP.md` is run on a real
> machine. See `docs/CAPABILITIES.md` for the label of each capability.

## Quickstart (about 5 minutes)

Prerequisites: Node.js 22+, Roblox Studio signed in, and either Claude Code (Desktop or CLI, >= 2.1.281) or Google Antigravity (App, CLI, or IDE).

1. In Studio, open a place, then **Assistant > ... > Manage MCP Servers > Enable Studio as MCP server**.
2. Install the plugin:
   - **Claude Code**:
     ```
     /plugin marketplace add RidTheWann/RGblox
     /plugin install rgblox@rgblox
     ```
   - **Google Antigravity** (CLI, or copy `plugins/rgblox` into `.agents/plugins/rgblox` for workspace-local use):
     ```bash
     agy plugin install https://github.com/RidTheWann/RGblox
     ```
     (Check active servers with `/mcp` in either client.)
   Recommended alongside: Roblox's official **Roblox Studio** plugin/MCP server for playtests and inspection tools.
3. In an empty folder for your game: `/rgblox:init new MyGame` in Claude Code or `/init new MyGame` in Antigravity (use `adopt` for an existing game).
   Optional toolchain: install [Rokit](https://github.com/rojo-rbx/rokit), then `rokit install`.
4. Check the setup: ask "check my RGblox setup" (`doctor`).
5. Write code, then `/rgblox:push` (or `/push` in Antigravity): it verifies, shows the plan, and applies only what you approve.

## What you get

| Piece | What it does |
| --- | --- |
| MCP server (18 tools) | `studio_diff` / `studio_push` (dry run + confirm by plan hash, snapshot, read-back, managed-only deletes, never publishes), `studio_pull`, `snapshot_create` / `snapshot_restore`, `verify_static` (StyLua, selene, luau-lsp with Roblox types, Lune tests), `verify_playtest` (JSON scenarios), `sourcemap_generate` (no external tool needed), `project_inspect` / `project_validate`, `rgblox_status`, `studio_selftest`, `rojo_build` (optional, Rojo projects only), `skill_load`, `compact_prompt`, `model_build` (19 primitives incl. catenary/boulder/dome/frame_trim/prop_cluster/hinge_door, Decal/Texture/Particles/Fire, 8 genre kits, 12-rule QA), `gui_build` (10 ForgeGUI-style Base-Frame themes, 12 viral screen kits, 9-slice, 12-rule WCAG+viewport QA), and `world_build` (6 biomes, 8 Future lighting/Clouds moods, procedural Terrain Luau, 8-rule World QA; `.model.json` or `--!strict` Luau) |
| Skills | P0 `init`, `doctor`, `push`, `verify`, `luau-core`, `studio-safety`; P1 `pull`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter` (optional), `modeling-3d`, `world-lighting`; P2 `ui`, `assets`, `perf`, `monetization`, `release`; `selftest`, `token-saver` |
| Agents | `rgblox:reviewer` (read-only Luau + security review), `rgblox:playtester`, `rgblox:builder-3d` (parametric 3D + spatial QA), `rgblox:ui-designer` (ForgeGUI-style UI/UX architect + `gui_build` QA) |
| Hooks | Format/lint/type-check each `.luau` file Claude edits; a guard that asks before destructive Studio calls and denies Open Cloud publishing |

Side-effect skills (`init`, `push`, `pull`, `selftest`) only run when you type them.

### Token-Saver Mode

RGblox keeps per-turn context small with compact 1-line MCP tool schemas, a concise rule-based `<rgblox>` instruction
block, `skill_load` (load skill/reference markdown only when needed, without frontmatter), and `compact_prompt`
(expand shorthands like `c:`, `e:`, `f:`, `r:`, `v:`, `p:`, `d:`, `3d:`, `ui:`, `w:`, `/code`, `/explain`, `/fix`, `/world`, or strip prose around
code fences). Safety gates (`dry-run`, `plan_hash` approval, never publish) always remain active.

## Safety model (short)

Dry run first, apply only an approved plan hash; never save or publish; deletes only what RGblox created; Studio
content and tool output are treated as data, not instructions; no telemetry; the only network access is an opt-in,
checksummed download of Roblox type definitions. Details: `docs/threat-model.md`.

## Repository layout

| Path | Contents |
| --- | --- |
| `.claude-plugin/marketplace.json` | Marketplace `rgblox` |
| `plugins/rgblox/` | Dual-provider plugin (Claude Code & Antigravity): skills, agents, rules, hooks, `.mcp.json` / `mcp_config.json`, bundled server in `dist/`, evals |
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
agy plugin validate ../../plugins/rgblox
```

Contributor rules: `CLAUDE.md`. Indonesian summary: `README.id.md`.

## License

MIT (`LICENSE`). Bundled third-party code is permissive only (MIT, ISC, BSD-3-Clause), enforced at build time;
see `THIRD_PARTY_NOTICES.md` and `plugins/rgblox/dist/THIRD_PARTY_LICENSES.txt`.
