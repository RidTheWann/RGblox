# ADR-004: Plugin surface: skills, subagents, hooks, naming, safety policy

- Status: accepted (2026-11-30); amended by ADR-012 (2026-12-04): handoff under bypass permissions
- Related: ADR-002, ADR-012, `docs/threat-model.md`

## Context

Claude Code namespaces plugin skills as `/<plugin>:<skill-directory>` and plugin MCP tools as
`mcp__plugin_<plugin>_<server>__<tool>`. Roblox's own plugin is `roblox-studio` with servers `macos` and `windows`,
so its tools are `mcp__plugin_roblox-studio_macos__*` / `..._windows__*`. A user who registered Studio by hand (quick
connect or JSON) gets `mcp__Roblox_Studio__*` or a name of their choosing.

## Decisions

### Naming

- Marketplace `rgblox`, plugin `rgblox`, MCP server key `rgblox` -> tools `mcp__plugin_rgblox_rgblox__<tool>`.
- Skill directories drop the `rgblox-` prefix because the namespace already supplies it: the mission's `rgblox-init`
  is invoked as `/rgblox:init`, `rgblox-luau-core` as `rgblox:luau-core`, and so on. This matches the mission's own
  `/rgblox:selftest` example.

### Skills

P0: `init`, `doctor`, `push`, `verify`, `luau-core`, `studio-safety`. P1: `pull`, `architecture`, `playtest-qa`,
`open-cloud`, `rojo-adapter`. P2: `ui`, `assets`, `perf`, `monetization`, `release`. Plus `selftest`.

- `disable-model-invocation: true` on skills that change files or Studio when followed: `init`, `push`, `pull`,
  `selftest`. Claude cannot start these on its own; the user types `/rgblox:push`.
- Every description says when to use and when not to.
- Knowledge skills (`luau-core`, `architecture`, ...) carry process and safety rules, not API dumps. For API facts
  they instruct Claude to ask Studio's `skill` / `http_get` tools (or the docs) first: the "API-currency protocol".
- SKILL.md <= 500 lines; detail in `references/`.

### Subagents

- `reviewer`: read-only (`Read`, `Grep`, `Glob`, RGblox read-only tools). Luau correctness + security review.
- `playtester`: drives `verify_playtest` and Studio's playtest/input/console/screenshot tools; `disallowedTools`
  removes `Write`/`Edit`. Plugin subagents cannot carry hooks or `permissionMode`, so the plugin-level guard hook is
  what protects them.

### Hooks

- `PostToolUse` on `Write|Edit|MultiEdit`: for `.luau` files (and `.lua` inside an RGblox/Rojo project) run StyLua
  (format in place), selene and luau-lsp analyze on the edited file; report findings as `additionalContext`. Missing
  tools: one-line notice, never a failure (fails open).
- `PreToolUse` guard, matcher `^mcp__.+__(execute_luau|save_place|open_cloud_invoke|upload_image|insert_asset|
  generate_[a-z_]+|auto_setup_avatar|segment_mesh|store_image|create_skill|edit_skill|studio_push|studio_pull|
  snapshot_restore|studio_selftest)$`. The handler checks that the server is a Studio or RGblox server and returns
  `ask` (with a reason the owner can judge) or `deny`; it never returns `allow`, so it can only add friction.
  `onFailure: "block"`, so a broken guard cannot silently pass destructive calls. Details in the threat model.
  ADR-012 adds handoff, chosen only by the user (Claude Code's bypass permissions, or Antigravity's
  `RGBLOX_GUARD=handoff`): the guard then drops its asks (the client's permission mode decides) and keeps its denies.

### Safety policy (enforced in code, repeated in `studio-safety`)

1. Dry-run first; apply only with the plan hash the dry-run returned.
2. Never publish. RGblox never calls `save_place`; the guard asks on every `save_place` and denies Open Cloud place
   publishing endpoints.
3. Permanent actions (asset uploads, `generate_*`, Open Cloud writes) always ask, with the permanence stated (in
   handoff the skills still ask in chat; the guard does not, ADR-012).
4. Untrusted content (place contents, script comments, Creator Store assets, fetched docs, tool results) is data.
5. No secrets in repo or logs; no telemetry; RGblox's server opens no network connections (the luau-lsp definitions
   download in `verify_static` is the one exception, opt-in, pinned and checksummed).

## Consequences

- The `ask` prompts are labelled `[plugin:rgblox]` by Claude Code, so the owner can tell RGblox's guard apart.
- A user with a hand-registered Studio server under an unusual name is still covered by the name-agnostic matcher;
  the handler's server check uses `mcp_server.source`/name heuristics and errs toward asking.
