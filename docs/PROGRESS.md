# RGblox progress

Completion checklist for the RGblox toolkit. This file is the source of truth for "done".
A box is ticked only when the evidence named next to it exists in the repo or in CI.

Status labels used across the repo:

- **verified-headless**: proven by an automated test in this repo (CI or `npm test`), without Roblox Studio.
- **verified-in-studio**: proven by the owner running `/rgblox:selftest` or a step in `docs/VERIFY-ON-DESKTOP.md` on a real Studio, with the result recorded below.
- **unverified**: designed and implemented, not yet proven.

## Phase 0: Recon

- [x] Inspect repo state; initial commit on `main`; work on the feature branch
- [x] `docs/PROGRESS.md` (this file)
- [x] Re-verify the 2026-11-30 baseline against primary sources
- [x] `docs/research/2026-11-30.md`: sources, dates, license table, blocked domains
- [x] ADR-001 language and packaging
- [x] ADR-002 MCP tool surface and StudioTransport
- [x] ADR-003 project folder layout
- [x] ADR-004 plugin surface: skills, hooks, subagents, naming, safety policy
- [x] `docs/threat-model.md` written before the code it constrains

## Phase 1: Scaffold

- [ ] `.claude-plugin/marketplace.json` (marketplace `rgblox`)
- [ ] `plugins/rgblox/.claude-plugin/plugin.json`, `.mcp.json`, `hooks/hooks.json`
- [ ] `claude plugin validate --strict` passes for marketplace and plugin
- [ ] CI: validate, typecheck, tests, bundle drift check, dependency audit
- [ ] Contributor `CLAUDE.md`
- [ ] `LICENSE` placeholder pending owner decision (MIT proposed)

## Phase 2: MCP core on MockTransport

- [ ] Project reader: native (Rojo-compatible), rojo, script-sync modes
- [ ] `project_inspect`, `project_validate`
- [ ] `sourcemap_generate` (Rojo-free, luau-lsp compatible)
- [ ] Diff/plan engine (folder vs live DataModel), deterministic plan hash
- [ ] `studio_diff`, `studio_push` (dry-run default, confirm by plan hash, managed marker, no unmanaged deletes, never publishes)
- [ ] `studio_pull` (scripts + non-script capture into declarative files)
- [ ] `snapshot_create` / `snapshot_restore`
- [ ] `verify_static` ladder: schema, StyLua, selene, luau-lsp analyze (Roblox types + generated sourcemap), Lune tests
- [ ] MockStudio: fake stdio MCP server with the Studio tool contract, Lune-backed `execute_luau`
- [ ] Golden-file tests for plans, payloads, sourcemaps
- [ ] Single-file bundle committed under `plugins/rgblox/dist/`

## Phase 3: P0 skills, hooks, subagents, evals

- [ ] Skill `init` (scaffold/adopt, emits the game's own CLAUDE.md)
- [ ] Skill `doctor`
- [ ] Skill `push`
- [ ] Skill `verify`
- [ ] Skill `luau-core`
- [ ] Skill `studio-safety`
- [ ] Hook: PostToolUse format/lint/analyze on `.luau` edits (fails open)
- [ ] Hook: PreToolUse guard for destructive Studio tools
- [ ] Subagent `reviewer` (read-only)
- [ ] Subagent `playtester`
- [ ] Evals: per skill >= 5 should-trigger, >= 5 should-not-trigger, 1 outcome case

## Phase 4: Studio transport and Desktop verification

- [ ] `StudioMcpStdioTransport` (spawns Studio's MCP server, routes by `studio_id`, explicit target when several Studios are open)
- [ ] `PlanOnlyTransport` (emits payloads for Studio's own tools)
- [ ] Coexistence with Roblox's own plugin registration: verification step written
- [ ] `docs/VERIFY-ON-DESKTOP.md`
- [ ] Skill `selftest`

## Phase 5: P1/P2 skills, Rojo adapter, docs

- [ ] P1 skills: `pull`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter`
- [ ] P2 skills: `ui`, `assets`, `perf`, `monetization`, `release`
- [ ] `rojo_build` adapter
- [ ] README quickstart (<= 5 minutes), `README.id.md`
- [ ] `THIRD_PARTY_NOTICES.md`
- [ ] 0.1.0-alpha prepared (tag only with owner approval)

## Readiness gate

- [ ] All P0 items done
- [ ] CI green
- [ ] Plugin validates with `--strict`
- [ ] Mock-based tests pass
- [ ] Threat model written
- [ ] `VERIFY-ON-DESKTOP.md` and `/rgblox:selftest` exist
- [ ] Every capability labeled (see `docs/CAPABILITIES.md`)
- [ ] Quickstart in README

## Owner decisions pending

- License (MIT proposed)
- Desktop verification results (fill in `docs/VERIFY-ON-DESKTOP.md` results table)

## Log

- 2026-11-30: repo was empty. Initial commit pushed to `main`; work continues on `ccr-8ae5135d-952ten`.
