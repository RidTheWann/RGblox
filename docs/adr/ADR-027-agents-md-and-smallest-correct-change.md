# ADR-027: AGENTS.md as the single rules file, and the smallest-correct-change policy

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) "Project-Wide Anti-Overengineering Enforcement" directive of
  2026-12-08 (one persistent engineering policy for every agent and contributor, whatever the model; no conflicting
  sources of truth; no source code changes).
- Related: `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`

## Context

The repository's rules lived in `CLAUDE.md`, which only Claude Code loads by itself. Codex and other agents read
`AGENTS.md`, and there was no such file at the root, so they started without the rules. `CONTRIBUTING.md` restates the
rules for people. Nothing said how large a change should be, so agents could add abstractions, files, dependencies or
refactors that the task did not need.

## Options

1. Copy the rules into `AGENTS.md` (and any other entry file) and keep the copies in step by hand.
2. Keep `CLAUDE.md` as the source and point `AGENTS.md` at it. Codex does not follow imports, so it would get only the
   pointer.
3. Move the rules to `AGENTS.md` and make `CLAUDE.md` import it (`@AGENTS.md`, Claude Code's import syntax).

## Decision

Option 3. `CLAUDE.md`'s rules moved to `AGENTS.md` unchanged (their earlier history stays in `git log CLAUDE.md`).
`AGENTS.md` gains a section, "Engineering philosophy: the smallest correct change", placed before the ground rules. It
covers inspect before changing, reuse before building, the order of preference (edit, extend, module, subsystem with an
ADR), no unproven abstractions or speculative generality, compatibility, no drive-by refactoring, a justification test,
scope per kind of task, when to stop, and what to report. For dependencies and claims it links to the existing rules
instead of restating them. `CLAUDE.md` is now just the import. `CONTRIBUTING.md` gets a two-line summary that links to
the section, and the pull request template gets one checklist item that reviewers can enforce.

## Evidence

- No file under `packages/` or `plugins/` changed, so the plugin's content hash and version stamp (ADR-017) are
  unchanged. `node scripts/check-plugin.mjs` passes.
- `AGENTS.md` is about 9 KB, well under the 32 KiB Codex reads by default.
- Not checked in this session: the import comes from Claude Code's documentation and no new session was started to
  watch it load. Whether other agents read the root `AGENTS.md` depends on each agent's own documentation.

## Consequences

- Rules are edited in `AGENTS.md` only. Older ADRs that cite `CLAUDE.md` still hold, because `CLAUDE.md` loads the
  same rules.
- `plugins/rgblox/rules/AGENTS.md` keeps its name because Antigravity requires it. `AGENTS.md` notes that it is shipped
  plugin content, so agents that read nested `AGENTS.md` files are not misled.
