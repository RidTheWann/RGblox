# Contributing to RGblox

Thanks for helping. RGblox is an alpha, one-maintainer project, so small and well-explained changes are the easiest to
review and merge. Issues and pull requests may be written in English or Bahasa Indonesia; files in the repository are
English.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems are never reported
in public: see [SECURITY.md](SECURITY.md).

## Ways to help

| You can... | How |
| --- | --- |
| **Report a bug** | [Open a bug report](https://github.com/RidTheWann/RGblox/issues/new?template=bug_report.yml). Include what `check my RGblox setup` prints. |
| **Suggest a feature** | [Open a feature request](https://github.com/RidTheWann/RGblox/issues/new?template=feature_request.yml). Say what you want to make in your game, not only which tool to change. |
| **Verify in Roblox Studio** | Run steps from [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) and share the result in an issue. Many features stay `unverified` until someone does this. |
| **Improve docs or the translation** | Fix anything unclear in the READMEs, skills or `docs/`. Keep [`README.md`](README.md) and [`README.id.md`](README.id.md) in step. |
| **Write code** | Pick an issue labelled `good first issue` or `help wanted`, or open an issue first for anything larger than a small fix. |

## Before you start

1. **Open an issue first** for new tools, new skills, behaviour changes or anything that touches Studio writes, files
   or the network, so the approach can be agreed before you spend time on it.
2. **Read the design records.** [`docs/adr/`](docs/adr/) explains why things are the way they are, and
   [`docs/threat-model.md`](docs/threat-model.md) lists the controls a change must keep.
3. **Using an AI assistant?** [`AGENTS.md`](AGENTS.md) holds the same rules in a form agents load automatically
   (Claude Code reads it through `CLAUDE.md`).

## Set up and run the checks

You need Node.js 22.18 or newer. The full test suite also needs Lune, StyLua, selene, luau-lsp and Rojo on your `PATH`;
without them those tests are skipped, not failed.

```bash
cd packages/mcp-server
npm ci --ignore-scripts
node scripts/install-tools.mjs /tmp/rgblox-tools   # Linux x86_64: the pinned toolchain, sha256-checked
export PATH="/tmp/rgblox-tools/bin:$PATH" RGBLOX_DEFINITIONS=/tmp/rgblox-tools/globalTypes.d.luau

npm run typecheck
npm test
npm run build                                      # regenerate plugins/rgblox/dist, stamp the plugin version; commit both (CI checks drift)

cd ../..
node scripts/check-plugin.mjs
node scripts/gen-evals.mjs                         # after editing evals/triggers.json
```

On macOS or Windows, install the tools with [Rokit](https://github.com/rojo-rbx/rokit) (`rokit install`) instead of
`install-tools.mjs`.

## Rules every change follows

**Smallest correct change** (the full rules: [Engineering philosophy](AGENTS.md#engineering-philosophy-the-smallest-correct-change))
- Reuse what exists and change as little as solves the issue: no new abstraction, dependency, subsystem, rename or
  refactor unless the issue needs it, and say why in the pull request when it does.
- Keep public APIs, tool interfaces, formats and behaviour compatible, and stop when the issue is solved.

**Honesty about what works**
- Never claim a capability you did not prove. Update [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) when tests change
  what is proven; anything that needs Studio stays `unverified` until
  [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) records a result.
- Tick items in [`docs/PROGRESS.md`](docs/PROGRESS.md) only with evidence.
- Record decisions in an ADR (context, options, decision, evidence, consequences), not only in a commit message.

**Safety**
- Anything that writes to Studio or files is a dry run by default and needs a confirm token derived from the exact plan.
- No network calls, except the opt-in, pinned and checksummed download in `verify/definitions.ts`.
- Luau payloads (`src/luau/payloads.ts`) are static code; data travels only as JSON in `longString(...)`. Keep the
  guard's byte-identical check (`src/hooks/guard.ts`) and the Lune-backed tests green.

**Code**
- TypeScript with erasable syntax only (no enums, namespaces or parameter properties); import with `.ts` extensions.
- Runtime dependencies stay `@modelcontextprotocol/sdk` and `zod`, with exact pins. Bundled packages must be
  permissive (MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD) and listed in
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md); the build fails otherwise.
- Tools stay token-lean: one summary line plus compact JSON, paginated lists, at most 21 tools.
- Do not copy code from prior art; reimplement the idea and credit it in `THIRD_PARTY_NOTICES.md`.

**Plugin**
- Skills live in `plugins/rgblox/skills/<kebab-name>/SKILL.md` (at most 500 lines, description at most 1,024
  characters, saying when to use it and when not to). Each needs at least 5 should-trigger and 5 should-not-trigger
  prompts in [`evals/triggers.json`](evals/triggers.json) and an `outcome-<skill>` case.
- Keep the Claude Code and Google Antigravity files in step: `.claude-plugin/plugin.json`, `.mcp.json`,
  `hooks/hooks.json` alongside `.antigravity-plugin/plugin.json`, `mcp_config.json`, the root `hooks.json` and
  `rules/AGENTS.md`.

## Commits and pull requests

- Work on a branch and open the pull request into `main`. Fill in the template; CI must pass.
- Use small [Conventional Commits](https://www.conventionalcommits.org/) (`feat(gui): ...`, `fix(sync): ...`,
  `docs(readme): ...`).
- No force-pushes to shared branches, and no tags or releases: the maintainer makes those.
- Add a line under `## Unreleased` in `CHANGELOG.md` for a notable change. When the maintainer pushes a `v*` tag, the
  release workflow turns those lines into the release notes and dates them
  ([ADR-046](docs/adr/ADR-046-changelog-on-tag.md)).
- Never commit secrets, API keys or `.env` files.

## License

RGblox is [MIT licensed](LICENSE). By contributing, you agree that your contribution is released under the same
license.
