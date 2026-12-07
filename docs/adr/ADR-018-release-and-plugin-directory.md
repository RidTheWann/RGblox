# ADR-018: First release (0.1.0) and the Claude plugin directory

- Status: accepted (the directory listing itself waits for the owner's submission)
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-07: "upgrade to the release version and
  upload to the Claude marketplace". The version number and the packaging choice are recorded here for the owner's
  review.
- Amends: ADR-017 (its base version is now `0.1.0`), ADR-001 (packaging, read against the directory's rules)
- Related: `docs/DIRECTORY-SUBMISSION.md` (the owner's steps), `CHANGELOG.md`

## Context

RGblox's version was `0.1.0-alpha.0`, and its only marketplace is this repository
(`claude plugin marketplace add RidTheWann/RGblox`). Anthropic's catalog of plugins is the Claude plugin directory.
Its pages, read on 2026-12-07, say:

- Anyone on a paid Claude plan submits at `https://claude.ai/directory/manage` ("Submit new", "Plugin bundle"), from a
  GitHub repository that the GitHub account connected in that Claude organization can push to. Each plugin folder is
  one submission; the plugin path is the folder that holds `.claude-plugin/plugin.json`, and users receive only that
  folder. The form asks for the repository, the plugin path, the tracked branch or tag, four data-handling answers, a
  contact email and four acknowledgements; the listing itself comes from `plugin.json` and the folder's README.
- Every version is validated and safety-scanned, and a person reviews a new listing before it goes live. Publishing
  needs a public repository (RidTheWann/RGblox is public). The directory follows the tracked branch or tag, checks
  each new commit, and keeps serving the last published version while a newer one is held or fails.
- Results are "blocks", "held for a reviewer" (not a rejection, but raised again on each version that still trips
  the rule), warnings and notes. The scan looks for behaviour a plugin does not disclose, "such as sending data
  elsewhere, running hidden code, or changing Claude's permission settings", and asks the README to describe
  everything the plugin runs, sends or fetches.

Measured against those rules on 2026-12-07:

- No blocking rule found. `claude plugin validate --strict --profile directory plugins/rgblox` (Claude Code 2.1.337,
  "a subset of what it runs") reports nothing. By hand: the name `rgblox` is lowercase and not reserved; `license`,
  `author`, `description` and `version` are set; the README has over 900 words; every file is text or PNG; no symbolic
  links, submodules, LFS pointers, `.gitattributes` or junk files; hook and MCP commands are
  `node ${CLAUDE_PLUGIN_ROOT}/dist/...` with plain arguments; the repository archive is 5.2 MB.
- Rules that hold a version for a reviewer, which RGblox trips:
  1. "At most 512 files in the plugin": the folder has 659, 588 of them eval cases under `evals/`.
  2. "Each non-image, non-font file under 256 KiB": `dist/rgblox-mcp.mjs` is 2,381,237 bytes. It is unminified
     esbuild output: about 950 KiB of RGblox's own code (largest module `src/core/gui.ts`, 120 KiB) and about
     1,350 KiB of the 14 bundled packages (zod alone is 850 KiB, its v3 and v4 both pulled in by the MCP SDK).
  3. Possibly "compiled, packed, or minified code" that the scan cannot read: whether it reads a 2.3 MiB bundle is
     not known.
  4. Possibly the name: names "that could be confused with an existing listing or brand" are held, and RGblox
     resembles Roblox.

## Options

Version:

1. `0.1.0`, the release of `0.1.0-alpha.0`. Semantic Versioning keeps 0.y.z for initial development.
2. `1.0.0`, which declares a stable public API. RGblox's tool contracts still change, and its Studio behaviour beyond
   the owner reports is unverified (`docs/CAPABILITIES.md`).

Packaging for the directory:

- A. Submit the plugin folder as it is and let a reviewer look at the holds. A person reviews a new listing anyway, and
  the directory's default has a reviewer publish each version.
- B. Move `evals/` out of the plugin folder (71 files left). Clears hold 1 only; the bundle still holds every version.
- C. B, plus ship readable per-module code (the TypeScript sources, which Node >= 22.18 runs directly, or per-file
  JavaScript) and only the used files of the bundled packages, each under 256 KiB, instead of one bundle. Could clear
  holds 1-3, but replaces ADR-001's bundle, the byte-for-byte drift check, `SHA256SUMS`, the license allowlist and the
  threat model's assumptions about what runs, and every file limit would need its own CI check.

Tracked branch: `main`, as users of this repository's marketplace already get it and CI gates it; or a release tag,
which would need a Settings change in the directory for every release.

## Decision

- Version `0.1.0` (option 1): `VERSION` in `src/version.ts`, `package.json`, the Antigravity manifest; `npm run build`
  stamps the Claude Code manifest `0.1.0+<hash>` (ADR-017). `CHANGELOG.md` starts with it.
- Packaging A now. C is the plan if the review asks for it, or if held versions keep updates waiting; that is the
  owner's call, because it changes the build that ADR-001 and the threat model rest on.
- The plugin folder's README says what RGblox runs, reads, writes and sends, states that RGblox is not affiliated with
  Roblox Corporation, and links to the full documentation by URL.
- CI's `plugin` job also runs `claude plugin validate --strict --profile directory plugins/rgblox`, so a change the
  directory would block fails CI.
- The owner submits with the values in `docs/DIRECTORY-SUBMISSION.md`: repository `RidTheWann/RGblox`, plugin path
  `plugins/rgblox`, tracked branch `main`. RGblox cannot submit for the owner: it needs the owner's account, contact
  email and acknowledgements.
- No tag or GitHub release from this branch: `v0.1.0` goes on `main` after the merge, with the owner's approval
  (CLAUDE.md).

## Evidence

- 2026-12-07, at version `0.1.0+dd92fc2f6e7e`: `npm test` 364 pass, 0 skipped (full toolchain); `npm run check-bundle`
  no drift; `scripts/check-plugin.mjs` ok; `scripts/gen-evals.mjs --check` up to date; `claude plugin validate
  --strict` passes for the marketplace and the plugin; with `--profile directory`, "These checks found nothing to
  report".
- File facts: `git ls-files plugins/rgblox | wc -l` is 659; `stat` gives 2,381,237 bytes for `dist/rgblox-mcp.mjs`;
  bundle composition from esbuild's metafile.
- Pages read: `https://claude.com/docs/plugins/submit.md`, `https://claude.com/docs/directory/publish.md`,
  `https://claude.com/docs/plugins/pre-submission-checklist.md`,
  `https://claude.com/changelog/claude-directory-submission-portal`. The Software Directory Terms and Policy they link
  were not read here; the owner accepts them when submitting.

## Consequences

- Users of this repository's marketplace get 0.1.0 once this branch is merged into `main`; copies from before
  2026-12-07 need the one-time update in `CHANGELOG.md`.
- The listing is not proven until the owner submits and the directory publishes it; `docs/CAPABILITIES.md` says so.
  The READMEs name the directory as an install source only after that.
- Every version the directory holds waits for a reviewer. If that makes updates slow, option C is the remedy.
- The directory's rules can change; re-run `claude plugin validate --strict --profile directory plugins/rgblox` and
  re-read the pre-submission checklist before submitting.
- A user who installs RGblox from both this repository's marketplace and the directory gets two copies with the same
  tools and hooks; `docs/DIRECTORY-SUBMISSION.md` says to keep one.
