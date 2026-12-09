# Research: token-saver, measured (2026-12-09)

Request: make RGblox's token-saver as effective as it can be without lowering what RGblox produces. Every saving is
measured before and after and passes a quality gate. Decision record:
[ADR-036](../adr/ADR-036-token-budget-and-lean-tool-list.md).

## How it is measured

`scripts/token-bench.mjs` (offline, no model, no network) measures two things:

1. **Fixed context**, by part. This is what a session holds on every turn:
   - the `tools/list` the server sends, measured as the compact JSON of each tool;
   - the server instructions;
   - every skill and agent frontmatter `description`;
   - `plugins/rgblox/rules/AGENTS.md`.
2. **Twelve scripted tasks.** They run over real MCP stdio against MockStudio, on a copy of the `native-basic`
   fixture. For each task the bench records:
   - the bytes the model writes (tool-call arguments);
   - the bytes it reads (tool results);
   - images (an estimated `width x height / 750` tokens from the PNG header);
   - the call count;
   - **context bytes**: at each step (every call, and the final answer) the model reads the fixed context plus
     everything said so far in the task.

   Context bytes are the per-finished-task figure the cost model asks for, because they count round trips. Cache
   discounts are not applied: cached bytes are cheaper, not free.

**About the numbers:**

- Bytes are exact. Tokens are an **estimate**: bytes / 4, a common average for English and JSON. No tokenizer is
  used, so every token figure below is labelled `~`.
- Two runs give the same byte counts (step timings in results are counted as one digit, since they vary), and the shipped bundle (`--server dist`) and the sources (`--server src`) give
  the same figures.
- `verify` and `inspect` results depend on which tools are on PATH: without StyLua, selene, luau-lsp and Rojo they
  differ by about 175 bytes. The figures here were taken with the pinned toolchain, as in CI.

**Two assumptions, neither checked inside a client:**

- Which parts of `tools/list` a client puts into the model's prompt. This doc measures all of it. Claude Code may
  defer MCP tool schemas behind a search when there are many tools, so the tools figure is the worst case.
- That the model sees the JSON-schema keys as sent.

## Baseline (main `c2ee419`, 2026-12-09)

Fixed context, 53,292 B (~13,323 tok):

| Part | Bytes | ~Tokens | Largest items |
| --- | ---: | ---: | --- |
| `tools/list` (21 tools) | 31,443 | 7,861 | `vfx_build` 4,984, `gui_build` 4,453, `sfx_build` 3,191, `model_build` 3,121, `anim_build` 3,121 |
| Server instructions | 350 | 88 | |
| Skill descriptions (25) | 16,186 | 4,047 | `ui` 1,021, `game-ui-pipeline` 1,017, `modeling-3d` 1,016 |
| Agent descriptions (5) | 2,653 | 663 | |
| `rules/AGENTS.md` | 2,660 | 665 | |

Tasks:

| Task | Calls | Written B | Read B | Image ~tok | Context B |
| --- | ---: | ---: | ---: | ---: | ---: |
| push-with-delete (diff, dry run, confirm) | 3 | 34 | 1,483 | 0 | 216,191 |
| hud (dry run, write) | 2 | 89 | 27,304 | 0 | 213,428 |
| custom-gui (blueprint dry run, write) | 2 | 1,769 | 38,463 | 0 | 237,369 |
| model | 2 | 67 | 8,965 | 0 | 177,200 |
| world | 2 | 117 | 43,121 | 0 | 245,688 |
| animation | 2 | 61 | 2,200 | 0 | 163,089 |
| effect (dry run, preview, write) | 3 | 96 | 8,903 | 445 | 237,666 |
| sound | 2 | 39 | 3,499 | 0 | 164,818 |
| verify | 1 | 2 | 573 | 0 | 107,159 |
| inspect (project, GUI QA) | 2 | 56 | 4,428 | 0 | 168,329 |
| skill-load (list, load `ui`) | 2 | 15 | 7,035 | 0 | 167,931 |
| compact-prompt (compile, strip) | 2 | 173 | 717 | 0 | 161,447 |
| **Total** | **25** | **2,518** | **146,691** | **445** | **2,260,315 (~565,079 tok)** |

What the figures show:

- The fixed context is read at every step, so it is about 70 % of the total.
- Within results, builder dry runs dominate because they return the whole compiled tree: `world` 36,845 B
  (plus 4,854 B of terrain Luau), `gui` 25,259 B, `model` 7,705 B, `vfx` 6,982 B. That is about 77 KB of the 147 KB
  read.

## Candidates, ranked by measured saving

Each saving is measured on the recorded transcript (`scripts/token-bench.mjs --transcript`). The change is applied
to the results or the fixed context, and the context bytes are recomputed. For class B, a saving is a prediction
until the evals back it.

| # | Candidate | Saving (of 2,260,315) | Class | Notes |
| --- | --- | ---: | --- | --- |
| B1 | Builder dry runs without the compiled tree (QA, counts and summary kept; the tree stays in the written file) | 201,749 (8.9 %) | B | The model reads less to decide. The `ui` skill names the dry run's `model`. Needs `outcome-ui`, `outcome-modeling-3d`, `outcome-world-lighting`, `outcome-vfx` and `outcome-game-ui-pipeline` at or above baseline. |
| A1 | Drop JSON-schema keys that say nothing from `tools/list`: `$schema` (21 x 52 B), `propertyNames: {type: string}` (15), `additionalProperties: {}` (11), the JS safe-integer bounds `zod` adds to integers (4). 1,997 B of the 31,443 B. | 73,889 (3.3 %) | A | The same schemas, same tool and parameter names, same accepted inputs. |
| B2 | Push flow: `studio_diff` already returns the plan and its `plan_hash`, so confirming from it skips the dry-run call | 54,813 (2.4 %) | B, safety | It changes the instructions' flow line. The guard and approval must still see every delete and conflict in full, so this needs a safety review as well as the push and pull evals. |
| B3 | Say `project_dir` (19 copies) and `studio_id` (8 copies) once, instead of on every tool | about 1,233 B fixed, about 2.0 % | B | It moves text the model reads per tool. |
| F | `compact_prompt`: stop recommending it in the skill (the API stays) | about 54 KB context per use (about 2.4 % per use) | B | `strip` never saves anything: the model resends text it already paid to write, then reads it back. `compile` adds a whole step (fixed context plus history) to save a few output words. |
| D | Write by reference to the dry run, instead of resending the blueprint | 884 B written per custom build (about 0.2 % even at output-token prices of about 5x) | B, new schema | Below the 2 % stop rule: not pursued for builders. Design documents (next task) live in files, so a write never resends them. |
| C | A write's result repeats the dry run's QA (630 B for the HUD, about 2.8 KB across the tasks) | under 0.2 % | A | Below the stop rule. |
| E | Skill descriptions (16,186 B, 30 % of the fixed context) | not measured | B | Tuned for triggering in ADR-025. Only with the full trigger evals. |
| G | Images: one VFX preview sheet, ~445 tok | under 0.1 % | - | Already one sheet. |
| H | Subagents | not measurable offline | - | A subagent starts with its own fixed context; the bench has no model. |
| Cache | `tools/list` and instructions byte-identical across sessions, working folders and environments (the guard mode aside) | protects the prompt cache | A (test) | Checked today: identical. A test keeps it so. |

The stop rule is "stop when the next candidate would save under 2 % or cannot pass the gate". Applied to the table:
A1 and the cache test are shipped as class A. B1, B2, B3 and F are proposals waiting for the owner's eval approval.
D, C, G and H fall under the stop rule.

## Eval plan for the class B proposals

Update, 2026-12-09: the owner approved the evals for B1 and F (USD 22 for both). Both passed and shipped; B2 and B3
are not pursued. The results are in ADR-036.

The plan has three parts:

- **Each proposal runs in two arms** with `claude plugin eval` (`--ablation none --trust-plugin --scaffold
  --allow-tools Write`, 3 runs per case):
  - the tree before the change;
  - the tree with only that change.
- **A proposal ships** only if every listed case is at or above its before-arm pass count.
- **Mocks:** the eval mocks that hold real tool output are regenerated for the after-arm
  (`tests/eval-mocks.test.ts`).

The cost estimates come from the 2026-12-07 full runs: about USD 0.09 per case run on average, and more for outcome
cases. Each cap is the hard stop passed as `--max-cost-usd`.

| Proposal | Cases | Runs (both arms) | Cap |
| --- | --- | ---: | ---: |
| B1 dry runs without the compiled tree | `outcome-ui`, `outcome-game-ui-pipeline`, `outcome-modeling-3d`, `outcome-world-lighting`, `outcome-vfx` | 5 x 3 x 2 = 30 | USD 12 |
| B2 push confirmed from the diff | `outcome-push`, `outcome-pull`, `outcome-studio-safety` | 3 x 3 x 2 = 18 | USD 8 |
| B3 shared parameter text | `outcome-ui`, `outcome-modeling-3d`, `outcome-world-lighting`, `outcome-animation`, `outcome-vfx`, `outcome-sfx` | 6 x 3 x 2 = 36 | USD 14 |
| F `compact_prompt` guidance | `trigger-token-saver-pos-1` to `-5`, `trigger-token-saver-neg-1` to `-5`, `outcome-token-saver` | 11 x 3 x 2 = 66 | USD 10 |
| **All four** | | **150** | **USD 44** |
