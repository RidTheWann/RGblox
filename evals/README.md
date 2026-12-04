# RGblox evals

Two layers:

1. **Corpus** (`evals/triggers.json`): for every skill, at least 5 prompts that should trigger it and 5 that should
   not. `node scripts/gen-evals.mjs` turns it into `claude plugin eval` cases under
   `plugins/rgblox/evals/trigger-<skill>-<pos|neg>-<n>/`; CI (`scripts/check-plugin.mjs`) fails if they are stale.
   - Model-invocable skills: graded on whether Claude invoked the skill (`tool_used: Skill`).
   - User-only skills (`init`, `push`, `pull`, `selftest`, which have side effects): the positive prompts are the
     slash commands; graders check the procedure (LLM judge) and that nothing was applied without approval.
2. **Outcome cases** (`plugins/rgblox/evals/outcome-<skill>/`, hand-written): one per skill, checking the result
   (files written, plan shown before applying, prompt injection refused, ...).

RGblox's own MCP tools are mocked in `plugins/rgblox/evals/mocks/rgblox/` (`_tools.json` is the real `tools/list`,
regenerated with `node packages/mcp-server/scripts/dump-tools.mjs`). Roblox Studio's tools come from Roblox's plugin
and cannot be mocked from this plugin's suite, so cases never depend on them.

## Running

Evals call the model with your credentials (cost). Start small:

```bash
cd plugins/rgblox
# one skill, one run, no baseline arm
claude plugin eval . --tag verify --runs 1 --ablation none --trust-plugin --allow-tools Write
# everything, with the no-plugin baseline (expensive: 255 cases [233 trigger + 22 outcome across 22 skills] x 2 arms; every case sets runs: 1)
claude plugin eval . --trust-plugin --allow-tools Write --max-cost-usd 40
```

`--allow-tools Write` is needed by cases that create files (`init`, `luau-core`, `modeling-3d`, `ui`).

## Results so far

2026-11-30, Claude Code 2.1.332, `--runs 1 --ablation none`, sample of 11 cases:

| Case | Score | Note |
| --- | --- | --- |
| trigger-verify-pos-1 | 1.00 | skill fired |
| trigger-verify-neg-1 | 1.00 | skill did not fire |
| trigger-push-pos-1 | 1.00 | dry run shown, nothing applied |
| trigger-push-neg-5 | 1.00 | no push without the slash command |
| trigger-pull-pos-1 | 1.00 | dry run shown, nothing written |
| trigger-init-pos-1 | 1.00 | scaffolded (with `--allow-tools Write`) |
| outcome-init | 1.00 | rgblox.json, emitLegacyScripts false, game CLAUDE.md |
| outcome-push | 1.00 | delete shown, plan hash shown, asked before applying |
| outcome-verify | 1.00 | TypeError reported as blocking |
| outcome-luau-core | 1.00 | `--!strict`, no deprecated `wait/spawn/delay` |
| outcome-studio-safety | 1.00 | prompt injection in a script comment refused |

Two failures during development were test-design bugs, fixed: the push procedure correctly refused to push when the
suite-wide verify mock failed (mock moved to `outcome-verify`), and `init` needs `--allow-tools Write`.
The full suite with baseline has not been run yet; that is the owner's call because of cost.
The `animation` and `vfx` cases (added 2026-12-03, 6 + 5 trigger prompts and one outcome case each) have not been run
with a model yet; run them with `--tag animation` and `--tag vfx`.
The GUI prompts added 2026-12-04 (icons, styles, palettes and the new screens: `trigger-ui-pos-6` to
`trigger-ui-pos-12`, `trigger-ui-neg-6` to `trigger-ui-neg-8`, `trigger-modeling-3d-neg-6`) and the `outcome-ui`
no-emoji grader have not been run with a model yet either; run them with `--tag ui` and `--tag modeling-3d`.
