# ADR-046: Release notes and the CHANGELOG date are written when a tag is pushed

- Status: accepted. Not yet run on GitHub: the first `v*` tag after the merge is its test.
- Date: 2026-12-14
- Decided by: owner (RidTheWann), 2026-12-14: "I want to add an auto changelog function when a tag is created".
- Amends: ADR-018 (release steps). Related: `scripts/changelog.mjs`, `.github/workflows/release.yml`,
  `packages/mcp-server/tests/changelog.test.ts`, `CHANGELOG.md`

## Context

Until now a release took these manual steps:

1. A release pull request dates the changes in `CHANGELOG.md` (`chore(release): 0.5.0`).
2. After the merge, the owner pushes a `v*` tag.
3. Someone copies that section into the GitHub release, rewriting each `docs/...` link into a full URL.

Step 3 was missed once: the `v0.6.0` release has an empty body. Changes merged between releases now collect under
`## Unreleased` (since #35). When a tag comes before anyone dates them, `CHANGELOG.md` keeps calling them unreleased.

Constraints:

- Tags and releases are the owner's (AGENTS.md).
- `main` is protected and needs the `test` and `plugin` checks.
- Runtime and dev dependencies stay as they are.

## Options

1. **A changelog generator from commit messages** (conventional-changelog, release-please and similar). This is a
   new dependency. It produces commit-subject lists instead of the hand-written, ADR-linked entries, and
   release-please would also take over versioning, which `npm run build` owns (ADR-017).
2. **A workflow that commits the dated `CHANGELOG.md` straight to `main`.** It would bypass the pull requests and
   checks that `main` requires.
3. **One small script and a tag workflow** (chosen). The release notes are the hand-written section, with the commit
   subjects since the previous tag added under it. The change to `CHANGELOG.md` goes through a pull request.

## Decision

`scripts/changelog.mjs` (Node, no dependencies) has two commands:

- **`notes <vX.Y.Z>`** prints the release notes:
  - the version's section of `CHANGELOG.md` at the tag, or its `## Unreleased` section when the version has no
    section yet;
  - relative links pointed at the tag on GitHub;
  - then "Commits since <previous v* tag>" with the non-merge commit subjects, and a compare link.

  A tag that is not `vX.Y.Z` (optionally `-pre.release`) fails the run.
- **`release <X.Y.Z> [date]`** renames `## Unreleased` to `## X.Y.Z (date)`. It refuses when the version is already
  there or nothing is unreleased. A release pull request can run it by hand too.

`.github/workflows/release.yml` runs on `push: tags: ["v*"]`, or by hand with an existing tag:

1. It writes the notes. It creates the GitHub release with them, or fills the notes of a release whose body is empty.
   Notes someone already wrote are left as they are.
2. If `CHANGELOG.md` on `main` still has the changes under `## Unreleased`, it pushes branch `changelog/<tag>`
   holding the dated file and opens a pull request into `main`.

The workflow never creates, moves or deletes tags, and never force-pushes. It needs `contents: write` and
`pull-requests: write`.

## Evidence

- `tests/changelog.test.ts` (7 tests) covers:
  - section lookup;
  - links made absolute (URLs and anchors untouched);
  - notes with and without a previous tag, and the fallbacks to `Unreleased` and to a plain line;
  - malformed tags;
  - dating and its two refusals;
  - the workflow's trigger and its never tagging or force-pushing;
  - that this repository's `CHANGELOG.md` parses.
- Run locally at `v0.6.0`, `notes` prints the 0.6.0 section (3,341 B) with the three commits since `v0.5.0`.
- In a scratch clone of `main`, the workflow's git steps dated `Unreleased` as `0.7.0`. A second run refused,
  because `CHANGELOG.md` already had 0.7.0.
- Unverified until the first run on GitHub:
  - the `gh` calls;
  - the push from the workflow;
  - the pull request.

## Consequences

- A tag gets its release notes within a minute or two. To fill the empty `v0.6.0` notes, run the workflow by hand
  with `v0.6.0`.
- **One repository setting.** GitHub opens the changelog pull request only if Settings > Actions > General allows
  GitHub Actions to create pull requests. Otherwise the run warns, and the owner opens it from the pushed branch.
- **No CI on the changelog pull request.** A pull request opened with the workflow's token does not start CI, so its
  required `test` and `plugin` checks never run. It changes only `CHANGELOG.md`, outside `plugins/rgblox`, so the
  version stamp is not affected. The owner, as admin, can merge it anyway.
- Version numbers are still bumped by the release pull request (`package.json`, `src/version.ts`, the Antigravity
  manifest, `npm run build`). A tag without that bump gets notes and a dated changelog, but the plugin keeps
  reporting the old version.
