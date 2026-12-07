# Contributing to RGblox (instructions for Claude and humans)

RGblox is a dual-provider plugin marketplace and plugin (`plugins/rgblox/`, supporting both Claude Code via
`.claude-plugin/` and Google Antigravity via `.antigravity-plugin/`) with its MCP server source (`packages/mcp-server/`).
Read `docs/adr/` before changing architecture and `docs/threat-model.md` before changing anything that touches
Studio, files or the network.

## Ground rules

- Repo artifacts are in English. Reports to the owner (RidTheWann) are in Indonesian.
- Never claim a capability status you did not earn. Update `docs/CAPABILITIES.md` when tests change what is proven.
  Studio-dependent behaviour stays `unverified` until `docs/VERIFY-ON-DESKTOP.md` results say otherwise.
- `docs/PROGRESS.md` is the completion checklist; tick items only with evidence.
- Decisions go into ADRs (context, options, decision, evidence, consequences), not into commit messages alone.
- Do not copy code from prior art (see `THIRD_PARTY_NOTICES.md`); reimplement ideas.
- RGblox is MIT. Bundled dependencies must be permissive (MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD): the build
  fails otherwise. A new bundled package needs its exact row in `THIRD_PARTY_NOTICES.md`.
- Git: small conventional commits on a feature branch; PRs into `main`. No force-push, no tags/releases without the
  owner's approval, no secrets.

## Build and test

```bash
cd packages/mcp-server
npm ci --ignore-scripts
npm run typecheck
npm test                 # needs lune on PATH for MockStudio tests; stylua/selene/luau-lsp/rojo enable the rest
node scripts/icon-review.mjs <icons> --before <old copy>  # after changing icon pixels: look before and after (ADR-024)
node scripts/icon-goldens.mjs --write                     # then record the reviewed cells; never to silence the test
npm run build            # regenerate plugins/rgblox/dist and stamp the plugin version; commit both (CI checks drift)
node ../../scripts/check-plugin.mjs
node ../../scripts/gen-evals.mjs        # after editing evals/triggers.json
claude plugin validate --strict ../.. && claude plugin validate --strict ../../plugins/rgblox
claude plugin validate --strict --profile directory ../../plugins/rgblox   # the Claude plugin directory's pre-checks
agy plugin validate ../../plugins/rgblox
```

`npm run build` stamps `.claude-plugin/plugin.json`'s version with a hash of every file under `plugins/rgblox`
(ADR-017: Claude Code only updates installed copies when that version changes). Run it last after any change in that
folder, including skill text and the eval generators; CI fails while the stamp is stale.

CI installs the pinned toolchain from `packages/mcp-server/tools.lock.json` (sha256-checked) and sets
`RGBLOX_DEFINITIONS`. Locally, `node scripts/install-tools.mjs <dir>` (in `packages/mcp-server`) does the same on Linux x86_64.

## Code rules (server and hooks)

- TypeScript with erasable syntax only (Node runs the sources directly in tests): no enums, namespaces or parameter
  properties; import with `.ts` extensions.
- Runtime dependencies are bundled; keep them to `@modelcontextprotocol/sdk` and `zod`. Exact pins only.
- Luau payloads (`src/luau/payloads.ts`) are static code; data travels only as JSON in `longString(...)`. Any change
  to payload bodies must keep the guard's byte-identical check (`src/hooks/guard.ts`) and the Lune-backed tests green.
- Tools stay token-lean: one summary line plus compact JSON, paginated lists, <= 21 tools.
- Anything that writes to Studio or files: dry run by default, confirm token derived from the exact plan.
- No network calls except `verify/definitions.ts` (opt-in, pinned URL, sha256).

## Plugin rules

- Skills: `plugins/rgblox/skills/<kebab-name>/SKILL.md`, <= 500 lines, description <= 1,024 chars (Antigravity cap)
  and says when to use and when not to. Side-effect skills set `disable-model-invocation: true`. `allowed-tools`
  never pre-approves Studio writes.
- Every skill has >= 5 should-trigger and >= 5 should-not-trigger prompts in `evals/triggers.json` and an
  `outcome-<skill>` case. Luau code blocks in `references/*.md` must type-check (tested).
- Keep Claude Code and Antigravity plugin files in sync: `.claude-plugin/plugin.json`, `.mcp.json`,
  `hooks/hooks.json` alongside `.antigravity-plugin/plugin.json`, `mcp_config.json`, root `hooks.json`, and
  `rules/AGENTS.md` (< 24 KB). Agents use `disallowedTools` (not string `tools:`) so both loaders parse them.
- Plugin MCP tool names in Claude Code are `mcp__plugin_rgblox_rgblox__<tool>`; Roblox's are
  `mcp__plugin_roblox-studio_<os>__<tool>`. Antigravity uses `<plugin>_<server>_<tool>` / camelCase hook payloads
  handled by `normalizeHookInput` in `src/hooks/guard.ts`.
- No `CLAUDE.md` inside the plugin directory (not loaded); put instructions in skills or `rules/AGENTS.md`.
