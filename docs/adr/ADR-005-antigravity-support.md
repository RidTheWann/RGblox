# ADR-005: Dual-provider plugin support for Google Antigravity and Claude Code

- Status: accepted (2026-12-02); amended by ADR-012 (2026-12-04): Antigravity handoff through `RGBLOX_GUARD`, and
  unreadable guard input is denied in handoff
- Related: ADR-001, ADR-002, ADR-004, `docs/threat-model.md`

## Context

RGblox was initially packaged for Claude Code under `plugins/rgblox/` using `.claude-plugin/plugin.json`, `.mcp.json`,
`hooks/hooks.json`, skills, subagents, and the single-file Node 22 bundles in `plugins/rgblox/dist/`.

Google Antigravity (App, CLI, and IDE) supports multi-provider plugin repositories alongside Claude Code when the
plugin root provides Antigravity's native files:

- `.antigravity-plugin/plugin.json` (manifest, taking precedence over a root `plugin.json` and coexisting with `.claude-plugin/plugin.json`)
- `mcp_config.json` (MCP server launch config using `${PLUGIN_ROOT}`)
- Root `hooks.json` (named hook groups using Antigravity's camelCase stdin/stdout JSON contract and relative `./dist/...` commands)
- `rules/AGENTS.md` (always-on plugin rules under the 24 KB limit)

Running `agy plugin validate` against `plugins/rgblox/` also surfaced two cross-provider constraints:
1. Antigravity caps skill `description` length at 1,024 characters (all 17 RGblox skills are already 334–619 chars).
2. Antigravity requires agent `tools` frontmatter to be a YAML list of Antigravity tool names (`[]string`), whereas Claude Code's `reviewer.md` previously used a single comma-separated string (`tools: Read, Grep, ...`). Meanwhile `playtester.md`, which uses `disallowedTools`, loaded cleanly in both tools.

## Options considered

1. **Maintain a separate `plugins/rgblox-antigravity/` directory**: avoids cross-tool warnings on `.mcp.json` / `hooks/hooks.json`, but duplicates 17 skills, 2 agents, assets, and dist bundles, creating drift risk.
2. **Make `plugins/rgblox/` a dual-provider plugin**: keep one set of skills, agents, assets, and dist bundles while adding `.antigravity-plugin/plugin.json`, `mcp_config.json`, root `hooks.json`, `rules/AGENTS.md`, and dual-protocol support in `rgblox-hooks.mjs` and `definitions.ts`.

## Decision

Adopt **Option 2** (single dual-provider plugin at `plugins/rgblox/`):

1. **Manifest, MCP, Rules, and Hooks**:
   - Add `.antigravity-plugin/plugin.json` matching `name` (`rgblox`) and `version` (`0.1.0-alpha.0`) of `.claude-plugin/plugin.json`, referencing `assets/icon.png` (512x512) and 3 `suggestedPrompts`.
   - Add `mcp_config.json` launching `node ${PLUGIN_ROOT}/dist/rgblox-mcp.mjs` without duplicating `PLUGIN_ROOT`/`PLUGIN_DATA` in `env`.
   - Add root `hooks.json` with `rgblox-guard` (`PreToolUse`, matching both prefixed and bare guarded tool names) and `rgblox-format` (`PostToolUse`, matching Antigravity file write/edit tools), invoking `./dist/rgblox-hooks.mjs`.
   - Add `rules/AGENTS.md` capturing RGblox's folder-as-source-of-truth, dry-run/confirm, never-publish, and untrusted-data rules.
2. **Dual-protocol hooks & plugin data dir**:
   - Extend `src/hooks/guard.ts` and `src/hooks/format.ts` with `normalizeHookInput` and `isAntigravityInput` to accept both Claude Code (`tool_name`, `tool_input`, `session_id`, `file_path`) and Antigravity (`toolCall.name`, `toolCall.args`, `conversationId`, `workspacePaths`, `Path`/`TargetFile`/`path`) payloads, plus Antigravity/generic MCP tool name splitting.
   - Update `src/hooks/main.ts` to emit `{ decision, reason }` or `{}` for Antigravity `PreToolUse` (never `"allow"`, and `"ask"` on malformed Antigravity input, `"deny"` there in handoff since ADR-012) and `{}` for Antigravity `PostToolUse` (never setting `overwriteResult`).
   - Update `src/verify/definitions.ts` to fall back to `PLUGIN_DATA` when `CLAUDE_PLUGIN_DATA` is absent.
3. **Dual-compatible `reviewer` agent**:
   - Switch `plugins/rgblox/agents/reviewer.md` from `tools: Read, Grep, ...` to `disallowedTools: Write, Edit, MultiEdit, NotebookEdit, Bash, ...` (matching `playtester.md`), avoiding YAML `[]string` unmarshal errors and Antigravity tool-name hangs while preserving read-only enforcement in Claude Code.

## Evidence

- `agy plugin validate --json plugins/rgblox` last reported 0 errors (`20` skills, `4` agents, `2` hooks, `1` MCP server, `1` rule) and only the two expected multi-tool repo warnings on `.mcp.json` and `hooks/hooks.json`; it has not been run since ADR-011 added two skills and an agent (`docs/CAPABILITIES.md`).
- `scripts/check-plugin.mjs` enforces parity between `.claude-plugin/plugin.json` and `.antigravity-plugin/plugin.json`, validates `mcp_config.json`, `hooks.json`, `rules/AGENTS.md`, and enforces the 1,024-char skill description cap.
- `tests/unit.test.ts` and `tests/bundle.test.ts` verify `PLUGIN_DATA` fallback and both Claude Code and Antigravity stdin/stdout hook contracts against the compiled `rgblox-hooks.mjs` bundle.
- `claude plugin validate --strict` in CI continues to validate `.claude-plugin/marketplace.json` and `plugins/rgblox`.

## Consequences

- One codebase and one release artifact (`plugins/rgblox/`) serves Claude Code (Desktop & CLI) and Google Antigravity (App, CLI, & IDE).
- When running `agy plugin validate` on this multi-tool repo (locally; CI does not run it), `--json` filtering (as documented in Antigravity's multi-tool repository guide) is used rather than `--strict` because `.mcp.json` and `hooks/hooks.json` intentionally remain for Claude Code.
- Desktop Studio use from Antigravity is `verified-in-studio` by owner reports R1 and R3 (`docs/CAPABILITIES.md`); none of `docs/VERIFY-ON-DESKTOP.md` steps 1-17 has been run as a checklist yet, so the finer checks there stay `unverified`.
