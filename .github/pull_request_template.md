## What this changes

<!-- One or two sentences: what changes for someone using RGblox, and why. Link the issue: "Closes #123". -->

## How it was tested

<!-- Commands you ran and their result, plus any Studio check (name the docs/VERIFY-ON-DESKTOP.md step). -->

## Checklist

- [ ] `npm run typecheck` and `npm test` pass in `packages/mcp-server` (say which tests were skipped for missing tools)
- [ ] `npm run build` was run and `plugins/rgblox/dist` is committed (if the server or hooks changed)
- [ ] `node scripts/check-plugin.mjs` passes (and `node scripts/gen-evals.mjs` was run after editing `evals/triggers.json`)
- [ ] `docs/CAPABILITIES.md` changes only what tests or Studio results prove; Studio-only behaviour stays `unverified`
- [ ] The change is the smallest that solves the issue: no new abstraction, dependency, subsystem, refactor or breaking change without the justification `AGENTS.md` asks for
- [ ] Decisions are in an ADR; new bundled packages are permissive and listed in `THIRD_PARTY_NOTICES.md`
- [ ] Claude Code and Antigravity plugin files are kept in step (if the plugin changed)
- [ ] Studio and file writes stay dry-run by default with a confirm token; no new network calls
- [ ] No secrets, API keys or personal data in the diff
