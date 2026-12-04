# ADR-006: Token-saver mode (compact schemas, on-demand skill_load, shorthand/strip compact_prompt)

- Status: accepted (2026-12-02)
- Related: ADR-002, ADR-004, ADR-005
- Later: ADR-007, ADR-010 and ADR-011 added the `3d:`/`ui:`, `w:` and `a:`/`fx:` shorthands; ADR-011 raised the tool
  ceiling to 20; in ADR-012's handoff the guard hooks drop their asks.

## Context

Every MCP server session injects `SERVER_INSTRUCTIONS` and all registered tool schemas (`tools/list`) into the
model's context window on every turn. Meanwhile, users working iteratively in Claude Code or Antigravity often want
terse, code-first replies (`c: ...`, `e: ...`, `/code ...`) and on-demand access to skill/reference docs without
pre-loading verbose instructions or prose preambles/closers.

At the same time, RGblox must stay within ADR-002's `<= 15` MCP tool ceiling and preserve every safety invariant
(dry-run before `confirm`, `plan_hash` approval, never save/publish, untrusted data rule).

## Options considered

1. **Rewrite RGblox as a separate Python MCP server** (generic token-saver template): breaks RGblox's Node 22
   single-file bundle (ADR-001), duplicates Studio/Rojo/verify logic, and drops safety guards.
2. **Add native token-saver primitives inside RGblox's MCP server & plugin**: tighten `SERVER_INSTRUCTIONS`,
   all existing tool schemas, and `rules/AGENTS.md`; add two read-only tools (`skill_load` and `compact_prompt`,
   bringing total tools to 15); and add a `token-saver` skill.

## Decision

Adopt **Option 2**:

1. **Compact `SERVER_INSTRUCTIONS` and tool schemas**:
   - Condense `SERVER_INSTRUCTIONS` in `src/server.ts` to a compact rule block (`<rgblox>...</rgblox>`) preserving
     folder-as-source-of-truth, dry-run/confirm, never-publish, and untrusted-data rules.
   - Tighten descriptions of all 13 existing tools and shared parameters in `src/tools/registry.ts` without renaming
     any tool or parameter.
2. **On-demand skill loader (`skill_load`)**:
   - Read-only tool (`src/tools/skills.ts`) that lists bundled skills + `references/*.md` or loads one skill/reference
     on demand with YAML frontmatter stripped (`compact: true` by default), enforcing strict containment inside the
     skills directory.
3. **Shorthand compiler & output stripper (`compact_prompt`)**:
   - Read-only tool (`src/core/compact.ts`) with two modes:
     - `compile` (default): expands shorthand prefixes (`c:` / `/code`, `e:` / `/explain`, `f:` / `/fix`,
       `r:` / `/review`, `v:` / `/verify`, `p:` / `/push`, `d:` / `/doctor`) into a compact `<contract>...</contract>`
       plus `<task>...</task>` while keeping safety gates intact.
     - `strip`: extracts fenced code blocks when present, or strips common conversational preambles/closers.
4. **Plugin surface (`token-saver` skill & `rules/AGENTS.md`)**:
   - Add `plugins/rgblox/skills/token-saver/SKILL.md` (18th skill) with trigger + outcome evals and mocks.
   - Compact `plugins/rgblox/rules/AGENTS.md` to rule-based `<rgblox_rules>` syntax.

## Evidence

- Even after adding 2 new tools (13 -> 15 tools, staying at ADR-002's `<= 15` limit), `plugins/rgblox/evals/mocks/rgblox/_tools.json` shrank from **16,266 bytes** to **15,227 bytes** (-1,039 bytes).
- `tests/unit.test.ts` verifies shorthand compilation, prose stripping, on-demand skill/reference loading, and path-traversal rejection.
- `tests/bundle.test.ts` exercises `skill_load` and `compact_prompt` over real stdio against `plugins/rgblox/dist/rgblox-mcp.mjs`.
- `scripts/check-plugin.mjs` and `agy plugin validate --json plugins/rgblox` passed with 0 errors across all 18 skills and 15 tools.

## Consequences

- Clients get lower per-turn schema overhead and can load skills/references or normalize shorthand prompts on demand.
- Safety gates (`studio_push` dry-run/`confirm`, `studio_pull`, `snapshot_restore`, `studio_selftest`, guard hooks, never-publish) remain unconditional; since ADR-012 the guard hooks drop their asks (not their denies) in handoff.
