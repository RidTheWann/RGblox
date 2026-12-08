# ADR-027: AGENTS.md as the single rules file, and the smallest-correct-change policy

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) "Project-Wide Anti-Overengineering Enforcement" directive of
  2026-12-08 (one persistent engineering policy for every agent and contributor, whatever the model; no conflicting
  sources of truth; no source code changes).
- Related: `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`

## Context

The repository's rules lived in `CLAUDE.md`. RGblox is developed with two agents, Claude Code and Google Antigravity.
Antigravity reads a workspace `AGENTS.md` or `GEMINI.md`, not `CLAUDE.md`, and there was no such file at the root, so
it started without the rules. `CONTRIBUTING.md` restates the
rules for people. Nothing said how large a change should be, so agents could add abstractions, files, dependencies or
refactors that the task did not need.

## Options

1. Copy the rules into `AGENTS.md` (and any other entry file) and keep the copies in step by hand.
2. Keep `CLAUDE.md` as the source and point `AGENTS.md` at it. Antigravity's rule docs describe no import syntax, so it
   would get only the pointer.
3. Move the rules to `AGENTS.md` and make `CLAUDE.md` import it (`@AGENTS.md`, Claude Code's import syntax). Claude
   Code reads `AGENTS.md` by itself only when there is no `CLAUDE.md`, so the import is what carries it here.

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
- Claude Code, documented (code.claude.com/docs/en/memory): `@path` imports resolve relative to the importing file,
  and a `CLAUDE.md` that imports `@AGENTS.md` is the documented way to share one file. Observed: a Claude Code session
  restarted on this commit (installed CLI 2.1.339) listed `AGENTS.md`'s contents among its loaded project
  instructions, next to `CLAUDE.md`, as the import predicts.
- Antigravity, documented only (antigravity.google `docs/rules` and `docs/customization-discovery`): `AGENTS.md` and
  `GEMINI.md` in the workspace folder and its parents up to the repository root are always-on rules with no frontmatter,
  and files in subfolders below the workspace are not loaded. So with the repository root open, the root `AGENTS.md`
  applies and `plugins/rgblox/rules/AGENTS.md` does not. Not observed in Antigravity, and no `GEMINI.md` is needed.

## Consequences

- The policy's order is correctness and safety, then simplicity, then maintainability, then extensibility only when a
  demonstrated requirement needs it.
- Rules are edited in `AGENTS.md` only. Older ADRs that cite `CLAUDE.md` still hold, because `CLAUDE.md` loads the
  same rules.
- `plugins/rgblox/rules/AGENTS.md` keeps its name because Antigravity requires it. `AGENTS.md` notes that it is shipped
  plugin content, so agents that read nested `AGENTS.md` files are not misled.
