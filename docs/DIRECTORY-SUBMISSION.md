# Submitting RGblox to the Claude plugin directory

The Claude plugin directory is Anthropic's catalog of plugins (ADR-018). Only the owner can submit RGblox: the
directory needs the owner's paid Claude account, a GitHub connection in that account's Claude organization, a contact
email and four acknowledgements. These steps follow Anthropic's pages as read on 2026-12-07 (links at the end); the
portal can change, so read the pre-submission checklist again before submitting.

## Before you submit

1. Merge the release branch into `main`. The directory follows the tracked branch, and its first scan takes the
   newest commit there.
2. Check that CI on `main` is green. Its `plugin` job runs the directory's own pre-checks:
   `claude plugin validate --strict --profile directory plugins/rgblox` ("These checks found nothing to report").
3. In claude.ai, connect GitHub for the Claude organization you submit from, with a GitHub account that can push to
   `RidTheWann/RGblox`. The repository is public, so no source upload is needed.

## Submit

1. Open <https://claude.ai/directory/manage>, choose **Submit new**, then **Plugin bundle**.
2. **Source**:
   - Repository: `RidTheWann/RGblox`
   - Plugin path: `plugins/rgblox`
   - Branch or tag: leave empty (the default branch, `main`)
   - Click **Validate**. Nothing should block. Expect these as "held for a reviewer" (a hold is not a rejection):
     more than 512 files in the plugin (1,149 of its 1,222 are eval cases in `evals/`), a file over 256 KiB
     (`dist/rgblox-mcp.mjs`, 2.3 MiB), possibly the bundled code and possibly the name's likeness to Roblox. What to
     answer about each is under "If the review asks".
3. **Listing details** (read-only): taken from `plugins/rgblox/.claude-plugin/plugin.json` and
   `plugins/rgblox/README.md`. Check the name (RGblox), the description and the icon.
4. **Data handling**. Suggested answers, true for 0.1.0 (the plugin README's "What RGblox runs, reads, writes and
   sends" is the basis; change them if RGblox changes):
   - Reads or stores personal data: **No**. RGblox reads and writes the user's game project folder and the place open
     in Roblox Studio, and keeps its state and snapshots in the project's `.rgblox/` folder on the user's machine.
   - Sends data to services other than its declared connectors: **No**. Its only network request is the opt-in
     download of Roblox type definitions from `raw.githubusercontent.com` (declared in `plugin.json`), which sends no
     project data. No telemetry.
   - How long it keeps data: on the user's machine until the user deletes it; nothing is kept anywhere else.
   - Intended for people under 18: your answer. RGblox is a developer tool for Claude Code and Google Antigravity
     users; suggested: **No**.
5. **Compliance**: an email address where Anthropic can reach you about the submission (yours; it is not stored in
   this repository), and the four acknowledgements, after reading the Anthropic Software Directory Terms and Policy.
6. **Review and submit**:
   - How new versions reach the directory: **GitHub push webhook** (the default), so each merge into `main` is checked.
   - Auto-publish: the default has an Anthropic reviewer publish each version. "The reviewer publishes only the first
     version" lets later versions that pass go live without waiting for a person (owner report R5 showed the cost of
     fixes that do not reach users). Held versions still wait for a reviewer either way.

## If the review asks

- **The bundle** (`dist/rgblox-mcp.mjs`, `dist/rgblox-hooks.mjs`): built by `npm run build` from the TypeScript in
  `packages/mcp-server`, unminified; CI rebuilds it and fails if a committed byte differs (`npm run check-bundle`);
  `dist/SHA256SUMS` holds its hashes and `dist/THIRD_PARTY_LICENSES.txt` the licenses of its 14 bundled packages (MIT,
  ISC, BSD-3-Clause). ADR-001 explains why RGblox bundles; ADR-018 option C is the alternative if the directory needs
  per-module files under 256 KiB.
- **The file count**: 1,149 of the 1,222 files are eval cases (prompts, graders, mock tool results, and the small
  game they start in) that `claude plugin eval` reads; no session runs them. ADR-018 option B moves them out of the
  plugin folder.
- **The name**: RGblox is an independent project, not affiliated with Roblox Corporation; the plugin README says so.
- **The hooks**: the `PreToolUse` guard only asks or denies, never allows; it hands off only in a session the user
  started with bypass permissions, and keeps denying Open Cloud publishing there (ADR-012). The prompt hook adds a
  note in that same case, and one line naming the `token-saver` skill when a prompt starts with an RGblox shorthand
  such as `c:` (ADR-025). It reads only the prompt and the permission mode Claude Code passes it, and makes no
  network call.

## After it is published

- The listing page shows how to install it. Anthropic's documentation, as a search summary describes it, surfaces
  the directory in Claude Code as the `claude-plugins-official` marketplace
  (`/plugin install rgblox@claude-plugins-official`); use the command the listing page shows.
- Then name the directory as an install source in both READMEs and `plugins/rgblox/README.md`, and set the
  CAPABILITIES row "Listed in the Claude plugin directory" with the listing's link as evidence.
- Users should install RGblox from one marketplace only: installed from both this repository and the directory, it
  runs twice (two MCP servers, two guards).
- Updates: merge into `main`; the directory checks the commit and publishes it under your auto-publish choice. The
  version changes with every build that changes the plugin (ADR-017), which meets the directory's "raise `version`
  with every release".
- The portal's Usage tab shows installs by product surface and version.

## Sources

- <https://claude.com/docs/plugins/submit.md>
- <https://claude.com/docs/directory/publish.md>
- <https://claude.com/docs/plugins/pre-submission-checklist.md>
- <https://claude.com/changelog/claude-directory-submission-portal>
- Anthropic Software Directory Terms: <https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms>
- Anthropic Software Directory Policy: <https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy>
