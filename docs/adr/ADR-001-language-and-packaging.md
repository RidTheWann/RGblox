# ADR-001: Language and packaging of the RGblox MCP server and hooks

- Status: accepted (2026-11-30)
- Deciders: lead engineer; owner review pending
- Later: ADR-005 (2026-12-02) serves the same two bundles to Google Antigravity (`mcp_config.json`, root
  `hooks.json`).

## Context

RGblox ships an MCP server (stdio) and hook scripts inside a Claude Code plugin installed with
`/plugin marketplace add RidTheWann/RGblox` + `/plugin install rgblox@rgblox`. The owner uses Claude Code
Desktop on Windows or macOS. Install must need no build step. Everything must be testable headlessly in the
Linux authoring sandbox, where `registry.npmjs.org` and GitHub release downloads work but `crates.io` is blocked.

Hooks also need a runtime. Claude Code runs exec-form hooks (`command` + `args`) without a shell; on Windows
`.cmd`/`.bat` shims cannot be exec'd, and `node <script>` is the documented portable pattern.

## Options

| Criterion | Node >= 22 single-file bundle committed in the plugin | Rust single binary | `.mcpb` bundle |
| --- | --- | --- | --- |
| Install on Windows/macOS | Needs Node 22+ on PATH (one-time prerequisite); no install step for RGblox itself | Needs one prebuilt binary per target (win-x64, win-arm64, mac-arm64, mac-x64) committed or downloaded; unsigned binaries meet SmartScreen/Gatekeeper friction when downloaded | Claude Code extracts it under the plugins root (>= 2.1.324); a Node-type bundle still needs a Node runtime, and how Claude Code supplies one is undocumented |
| Hooks | Same runtime as the server (`node dist/rgblox-hooks.mjs`) | Same binary with a `hook` subcommand | Not applicable; hooks still need a runtime |
| Headless testability here | Full: Node 22.23 present, npm reachable, `node --test` built in | Blocked: crates.io returns 403, so `rmcp`/`serde`/`tokio` cannot be fetched | Same as Node, plus packaging steps |
| MCP SDK maturity | Official TypeScript SDK `@modelcontextprotocol/sdk` 1.32.2 (2026-10-23), server and client | Official Rust SDK (`rmcp`) exists, younger | Uses the TS SDK |
| Supply-chain surface | Dev-time only: pinned lockfile, `npm ci --ignore-scripts`, `npm audit` in CI. Runtime ships one bundled file, no `node_modules`, checksum recorded | Smallest runtime surface (one binary), larger build surface (cargo tree), binaries need checksums and ideally signing | Same as Node + bundle tooling |
| Release complexity | Commit `dist/` on change; CI fails if the committed bundle drifts from source | Cross-compile matrix, artifact hosting, checksum manifest, update story | Extra packaging and versioning |

## Decision

Node >= 22, TypeScript source with erasable syntax only (so `node` runs `.ts` directly via type stripping for
tests), bundled by esbuild into two committed files:

- `plugins/rgblox/dist/rgblox-mcp.mjs`: the MCP server (`.mcp.json` runs `node ${CLAUDE_PLUGIN_ROOT}/dist/rgblox-mcp.mjs`)
- `plugins/rgblox/dist/rgblox-hooks.mjs`: all hook handlers (`node .../rgblox-hooks.mjs <event>`)

Runtime dependencies (`@modelcontextprotocol/sdk`, `zod`) are bundled; the plugin has no `package.json`, so
Claude Code installs nothing at plugin-cache time. Dev dependencies are exact-pinned with a lockfile v3.

The owner's Rust strength was the tiebreaker to consider; it did not decide because the Rust path cannot be built
or tested in the authoring environment and adds a cross-platform binary release pipeline.

## Evidence

- `node --version` = v22.23.5 here; `curl https://crates.io` -> 403 (see `docs/research/2026-11-30.md`).
- Claude Code docs, hooks reference: "The `node` plus script-path pattern works on every platform because `node.exe` is a real binary."
- Claude Code docs, plugin loading: dependency install only runs when the plugin root has `package.json` + lockfile; RGblox avoids it.
- CI job `test`, step "Bundle drift check" (`npm run check-bundle`), rebuilds and diffs `dist/`.

## Consequences

- Prerequisite: Node.js 22 or later on PATH on the owner's machine. `/rgblox:doctor` checks it; README states it.
  If Node is missing, the RGblox server fails to start (visible in `/mcp`) and the guard hook blocks the Studio
  tools it covers (`onFailure: "block"`, Claude Code 2.1.295 or later), which is the safe direction. How Antigravity
  treats a guard that fails to run is unverified (threat model T16).
- Hooks start a Node process per matching tool call (~40-80 ms). Matchers are narrow to keep this off the hot path.
  Since ADR-012 the `UserPromptSubmit` hook (Claude Code only) also starts one per prompt.
- Revisit if Claude Code documents a bundled JS runtime for plugins, or if crates.io becomes reachable and the owner
  wants a Rust port; the StudioTransport and plan formats are language-neutral JSON.
