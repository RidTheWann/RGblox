# ADR-017: The plugin's version follows its content, so updates reach installed copies

- Status: accepted
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) report of 2026-12-07: "fix the guard that still warns about
  code execution although Claude Code is already in bypass mode". The choice of version format is recorded here for
  the owner's review.
- Amends: ADR-012 (its handoff reaches users only through this), ADR-001 (packaging)
- Related: `docs/threat-model.md` (security fixes must reach installed copies)

## Context

The owner ran Claude Code with bypass permissions, and RGblox's guard still asked before `execute_luau` ran code.
Since ADR-012 (2026-12-04) the guard asks nothing under bypass permissions, and the committed hooks bundle prints
nothing for that input (`tests/bundle.test.ts`).

The cause is delivery, not the guard. Claude Code installs a marketplace plugin into a cache folder named after the
`version` in its `.claude-plugin/plugin.json` and replaces that copy only when the version changes. RGblox's version
had been `0.1.0-alpha.0` since its first commit and never changed, so every `/plugin update` and every marketplace
refresh found "the same version" and kept the copy from the first install. A user who installed before ADR-012 has run
the always-ask guard ever since, whatever was merged later.

Evidence, gathered headless with Claude Code 2.1.337 (built 2026-12-04), an isolated `CLAUDE_CONFIG_DIR` and a local
git marketplace served over smart HTTP (the same code path as a GitHub marketplace):

1. Installed RGblox at `5593f16` (before ADR-012): cache folder `.../cache/rgblox/rgblox/0.1.0-alpha.0`,
   `gitCommitSha` `5593f16`.
2. Moved the marketplace to `a414fb6` (main, with ADR-012), ran `claude plugin marketplace update rgblox` and
   `claude plugin update rgblox@rgblox`: "rgblox is already at the latest version (0.1.0-alpha.0)". The marketplace
   clone was at `a414fb6`; the installed copy stayed at `5593f16`.
3. The cached hooks bundle answered a `PreToolUse` call with `permission_mode: "bypassPermissions"` for
   `workspace.Baseplate:Destroy()` with `ask`: "execute_luau (Edit) in Roblox Studio: this code deletes instances.
   Approve only if you expected it." main's bundle printed nothing for the same input.
4. Claude Code's update code compares the installed version with the version it computes for the new copy as
   strings: the manifest's `version` when there is one ("Using manifest version"), else the marketplace entry's,
   else the git commit (first 12 hex digits). Equal strings mean "up to date". Auto-update runs the same update
   function and is off for third-party marketplaces unless the user turns it on.

## Options

1. **Bump the version by hand in every change**, with a CI check against the base branch. Rejected: it relies on
   every contributor and session remembering it, needs the base branch's history in CI, and two pull requests can bump
   to the same version, so the second change would again not reach anyone.
2. **Drop `version` from the Claude Code manifest**, so Claude Code versions each commit by its git SHA. Tried in the
   same setup: every commit of main updated installs (also commits that change nothing in the plugin). Rejected:
   `claude plugin validate --strict`, which CI runs, fails on "No version specified".
3. **Chosen: the version carries a hash of the plugin's files**: `<base>+<12 hex digits>` (semver build metadata),
   where the base is `VERSION` in `packages/mcp-server/src/version.ts` and the hash covers every file under
   `plugins/rgblox`. Any change to a skill, agent, hook registration, bundle, manifest field or asset gives a new
   version; a commit that changes nothing in the folder keeps it, so installs are not refreshed for nothing.

## Decision

- `packages/mcp-server/scripts/plugin-version.ts` computes the hash: SHA-256 over each file's path and content,
  sorted, the first 12 hex digits. It ignores the `version` fields of both manifests (stamping does not change the
  hash), line endings in text files (a Windows checkout gives the same version) and what `.gitignore` keeps out of the
  folder (`evals/results/`, logs, `.DS_Store`, `Thumbs.db`, `desktop.ini`, `node_modules`, `.rgblox`).
- `npm run build` stamps the version into `.claude-plugin/plugin.json` after writing the bundles. Run it last, after
  any change under `plugins/rgblox` (a skill, `dump-tools.mjs`, `gen-evals.mjs`).
- `npm run check-bundle` (CI job `test`) and `scripts/check-plugin.mjs` (CI job `plugin`) fail while the stamp is
  stale and say to run `npm run build`.
- The installed copy says which build it is: the MCP server reads the manifest beside its bundle and reports that
  version in `rgblox_status` (`rgblox` and the summary line) and as its MCP server version. The doctor skill warns
  when the version has no hash (a copy from before this change) and gives the update commands.
- Antigravity's manifest keeps the base version (`VERSION` in `src/version.ts`: `0.1.0-alpha.0` when this was
  decided, `0.1.0` from ADR-018): `agy` was not available to validate a version with build metadata, and how
  Antigravity decides to update a plugin is not documented. `check-plugin.mjs` checks it against `VERSION`.
- Users who installed before this change must update once by hand, as the README says:
  `claude plugin marketplace update rgblox`, `claude plugin update rgblox@rgblox`, then restart Claude Code. From then
  on each update that finds a changed plugin installs it.

## Evidence

- `tests/plugin-version.test.ts`: the committed manifest carries the content version of the folder; Antigravity's
  keeps the base; a copy of the folder has the same version; CRLF line endings, a changed `version` field, OS junk,
  eval results and logs leave it unchanged; a changed skill, hook registration, manifest field or binary file changes
  it; the server reads the installed copy's version from the manifest beside its bundle (Claude Code's first, then
  Antigravity's, else the base).
- `tests/bundle.test.ts`: the committed server bundle reports the manifest's version (with its hash) in
  `rgblox_status` and as its MCP server version.
- Claude Code 2.1.337, same setup as above, with the fixed tree served as main: an install of `0.1.0-alpha.0` from
  `5593f16` updated with "Plugin "rgblox" updated from 0.1.0-alpha.0 to 0.1.0-alpha.0+8a10faec1dd4"; the updated
  hooks bundle printed nothing for the bypass input and still asked under `auto`. Versions `<base>+<hash>` passed
  `claude plugin validate --strict`; two different hashes updated in both directions (no ordering), and a commit that
  left the version unchanged answered "already at the latest version". Without a manifest version the update also
  worked but strict validation failed (option 2).
- Not proven yet (`docs/VERIFY-ON-DESKTOP.md` step 1b): the update in the owner's Claude Code Desktop, and Antigravity.

## Consequences

- Every merged change to the plugin reaches users who run `claude plugin update rgblox@rgblox` (or who turned on
  auto-update for the RGblox marketplace), including security fixes to the guard.
- Contributors run `npm run build` after editing anything under `plugins/rgblox`, also for a skill text; CI says so
  when they forget. Two pull requests that both change the plugin conflict on the version line, so the second one is
  rebuilt on top of the first.
- The version shown in `/plugin` and by the doctor is longer (`0.1.0-alpha.0+8a10faec1dd4`). Its hash is not ordered:
  it names a build, it does not say which build is newer. Claude Code compares versions for equality only, as tested.
- Existing installs keep the old guard until their owners update once; nothing in RGblox can update them, because
  RGblox makes no network calls of its own.
