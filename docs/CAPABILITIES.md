# Capability status

Every capability RGblox claims, with the evidence behind its label.

- **verified-headless**: an automated test in this repo proves it without Roblox Studio (`npm test` in
  `packages/mcp-server`, CI job `test`; or `scripts/check-plugin.mjs` / `claude plugin validate`, CI job `plugin`).
- **verified-in-studio**: proven on a real Studio by `docs/VERIFY-ON-DESKTOP.md`; the results table there is the
  evidence. Nothing is in this state yet (no Studio in the authoring environment).
- **unverified**: designed and implemented, not proven.

"MockStudio" below means the fake Studio MCP server in `packages/mcp-server/mock-studio`, whose `execute_luau` runs
RGblox's real Luau payloads in Lune 0.11.1 (`@lune/roblox`) against a place file. It proves RGblox's logic and Luau,
not Studio's behaviour.

| Capability | Status | Evidence |
| --- | --- | --- |
| Marketplace + plugin manifests valid (`--strict`) | verified-headless | CI `plugin`; `claude plugin validate --strict` (2.1.332) |
| Bundled third-party code is permissive-only, license texts shipped | verified-headless | `npm run check-bundle` (CI): allowlist + exact notices rows + `dist/THIRD_PARTY_LICENSES.txt` |
| Plugin loads its 20 skills, 4 agents, hooks, MCP server | verified-headless | `claude plugin validate` inventory; eval runs loaded the plugin |
| MCP server speaks MCP over stdio, 18 tools | verified-headless | `tests/bundle.test.ts` (committed bundle) |
| Project reader: Rojo naming incl. `emitLegacyScripts`, init dirs, meta, JSON models, `.txt` | verified-headless | `tests/unit.test.ts`, `tests/project.test.ts` |
| Script Sync naming and ownership | verified-headless | `tests/project.test.ts` |
| Sourcemap identical to `rojo sourcemap` 7.7.1 | verified-headless | golden files + live Rojo comparison in `tests/unit.test.ts` |
| Luau payloads: data isolation (long brackets), static code | verified-headless | fuzz + guard tests in `tests/unit.test.ts` |
| Content hash identical in Node and Luau | verified-headless | `tests/unit.test.ts` (runs the Luau in Lune) |
| Diff/plan engine: managed marker, conflicts, ambiguity, adopt, class change, determinism | verified-headless | `tests/project.test.ts`, `tests/e2e-push.test.ts` |
| Push: dry run, confirm by plan hash, snapshot, apply, read-back, idempotence | verified-headless (MockStudio) | `tests/e2e-push.test.ts` |
| Push against real Studio (`execute_luau` Edit, Source writes) | unverified | VERIFY-ON-DESKTOP steps 4-5 |
| Script Source via `ScriptEditorService:UpdateSourceAsync` | unverified | Lune lacks the service; selftest records the path used |
| ChangeHistoryService recording (Studio Undo of a push) | unverified | Lune lacks the methods (selftest reports `false` there, correctly); VERIFY step 6a |
| `multi_edit` fallback for sandboxed `execute_luau` | verified-headless (MockStudio, assumed schema) / unverified in Studio | `tests/studio-tools.test.ts`; Studio's real schema captured by selftest |
| Never deletes unmanaged instances (without explicit flag) | verified-headless (MockStudio) | `tests/e2e-push.test.ts`, selftest check `safety.refuse_unmanaged_delete` |
| Never calls `save_place` / publish | verified-headless | `tests/e2e-push.test.ts` call log; guard tests |
| Pull: scripts into files, adoption of existing places, path sanitizing | verified-headless (MockStudio) | `tests/e2e-push.test.ts`, `tests/adopt.test.ts`, `tests/unit.test.ts` |
| Pull scope `all` (non-script instances, curated properties) | verified-headless (partial) | capture payload exercised in e2e; property coverage limited by design |
| Snapshot restore (RGblox undo) | verified-headless (MockStudio) | `tests/e2e-push.test.ts`, `tests/studio-tools.test.ts` |
| Target selection: no guessing with several Studios | verified-headless (MockStudio) | `tests/studio-tools.test.ts` |
| `list_roblox_studios` output parsing | verified-headless against the shape in Roblox's eval mocks; unverified against real Studio | `tests/unit.test.ts` |
| StudioMcpStdioTransport launching `mcp.bat` / `StudioMCP` | unverified | VERIFY steps 2, 4 |
| Coexistence with Roblox's plugin registration | unverified | VERIFY step 10 |
| Plan-only transport (payloads via Roblox's tools) | verified-headless (MockStudio) | `tests/studio-tools.test.ts` |
| verify_static ladder: schema, StyLua, selene, luau-lsp (Roblox types + sourcemap), Lune tests | verified-headless (real binaries in CI) | `tests/ladder.test.ts`, `tests/templates.test.ts` |
| Pinned + checksummed Roblox definitions | verified-headless (checksum recorded); download path unverified on Desktop | `src/verify/definitions.ts`, CI install script |
| PostToolUse format/lint/analyze hook, fails open | verified-headless | `tests/ladder.test.ts` |
| PreToolUse guard decisions | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts` |
| Guard prompts shown by Claude Code (`[plugin:rgblox]`) | unverified | VERIFY step 9 |
| Playtest scenario runner | verified-headless (MockStudio, assumed `start_stop_play` schema) / unverified in Studio | `tests/studio-tools.test.ts`; VERIFY step 8 |
| Studio selftest tool | verified-headless (MockStudio) / unverified in Studio | `tests/studio-tools.test.ts`; VERIFY step 4 |
| `rojo_build` adapter, rojo-mode push refusal, sourcemap write containment | verified-headless (Rojo 7.7.1 in CI) | `tests/rojo.test.ts` |
| Skills trigger as intended (220 cases: 200 trigger + 20 outcome across 20 skills) | verified-headless (sample of 11 eval cases run 2026-11-30; trigger corpus generated/checked in CI) | `evals/README.md`, `scripts/gen-evals.mjs --check`; full paid suite not yet run |
| `init` templates pass the full ladder | verified-headless | `tests/templates.test.ts` |
| Luau examples in skill references type-check | verified-headless | `tests/templates.test.ts` |
| Antigravity plugin manifest, MCP config, hooks, rules, 20 skills & 4 agents valid | verified-headless | `agy plugin validate --json plugins/rgblox` (0 errors; only `.mcp.json` & `hooks/hooks.json` multi-tool warnings); `scripts/check-plugin.mjs` |
| Dual-protocol hooks (Claude Code & Antigravity camelCase `PreToolUse`/`PostToolUse`) + `PLUGIN_DATA` cache fallback | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts` |
| Token-saver mode (`skill_load`, `compact_prompt`, compact tool schemas, `token-saver` skill) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| Parametric 3D modeling compiler (19 primitives + micro-detailing) + trending kits + 12-rule spatial/Future-lighting/streaming QA (`model_build`, `modeling-3d`, `builder-3d`) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| AAA World building engine (6 biomes, 8 Future lighting/Clouds moods, procedural Terrain Luau, 8-rule World QA) (`world_build`, `world-lighting`, `builder-3d`) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| ForgeGUI-inspired GUI compiler + 10 themes + 12 viral screen kits + 9-slice + Luau tween controller + 12-rule WCAG/UX QA (`gui_build`, `ui`, `ui-designer`) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| Rojo-optional adaptive Luau builders (`luau-emit.ts`: `--!strict` Luau or `.model.json` via `format: "auto"`) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts` |
| Extended 3D/PBR/VFX/Lighting/Constraint/GUI codecs (`Rect`, `NumberSequence`, `ColorSequence`, `PhysicalProperties`) | verified-headless (value comparison) / unverified in Studio | `tests/unit.test.ts`, `src/luau/payloads.ts` |
| Antigravity + live Roblox Studio desktop integration | unverified | Not yet run in Antigravity Desktop/CLI against a live Studio |
