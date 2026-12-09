# ADR-036: Token budget, measured savings and a lean tool list

- Status: accepted
- Date: 2026-12-09
- Decided by: maintainer, on the owner's (RidTheWann) token-saver request of 2026-12-09. Every saving is measured
  before and after; a saving that costs quality is reverted; class B changes wait for the owner's eval approval.
- Related: ADR-002 (tools and transport), ADR-006 (token-saver mode), ADR-017 (plugin version), ADR-025 (eval
  workspace, trigger-first descriptions), ADR-027 (smallest correct change),
  `docs/research/2026-12-09-token-saver.md`

## Context

ADR-006 made RGblox lean: compact instructions, tight schemas, `skill_load` and `compact_prompt`. Nobody had measured
what a finished task costs, though, so nothing stopped the context from growing, and the next savings had no ranking.

## Cost model

Everything below is counted per finished task, not per message:

1. **Fixed context:** the tool list, server instructions, skill and agent descriptions, and the always-on rules.
   It is read at every step.
2. **Tool results.**
3. **Model-written tokens.** These are the most expensive kind, above all tool-call arguments.
4. **Round trips.** Each step re-reads the fixed context and the conversation so far.
5. **Cache stability.** A prefix that is byte-identical across turns and sessions is read from cache.
6. **Images.**

`scripts/token-bench.mjs` measures all six offline (method and baseline in the research doc).

**Context bytes per task.** The bench adds up, over every step of a task, the fixed context plus what was said
before it. This makes a removed call worth more than a trimmed result, as it should be.

**Tokens are estimates.** Bytes are divided by 4, and images are counted as width x height / 750. No tokenizer is
used.

## Quality gate

A change is kept only if all of these hold:

- **Builder outputs are unchanged:** byte-identical for every template, preset, style and mood (hash
  comparison against main).
- **QA is unchanged:** the same grades and scores, and every issue keeps its rule id, node and what to change.
- **Safety is untouched:**
  - dry-run by default;
  - `plan_hash` and confirm tokens;
  - the guard's byte-identical payload check;
  - never publish;
  - deletes, conflicts and approval data shown in full.
- **Calls stay compatible:** the same tool and parameter names and the same accepted inputs.
- **No more calls:** no benchmark task needs more calls than before.
- **Readable output:** no cryptic keys, and errors keep their fix.

Two classes of change:

- **Class A** removes pure redundancy, and the headless gate is enough.
- **Class B** removes, shortens or moves information the model reads to decide what to do. It also needs the
  affected trigger and outcome evals at or above their baseline, over at least 3 runs each, and the owner approves
  the eval spend first.

## Options

1. Trim by judgement: shorten descriptions and results where they look long. This is unmeasured, and any of it can
   cost triggering or fixes.
2. Measure, then change one candidate at a time, largest first, with a budget test that holds every saving.

## Decision

Option 2.

- **M0 (benchmark).** `scripts/token-bench.mjs` measures the fixed context by part, and twelve scripted tasks
  replayed over real MCP stdio against MockStudio:
  - a push with a delete;
  - a HUD;
  - a custom GUI blueprint;
  - a model;
  - a world;
  - an animation pack;
  - an effect with a preview;
  - a sound kit;
  - verify;
  - inspect;
  - `skill_load`;
  - `compact_prompt`.

  `--transcript` keeps every result, so a candidate can be priced on the recorded transcript before it is built.
- **M1 (budget test).** `packages/mcp-server/tests/token-budget.test.ts` covers:
  - **Budgets:** it fails when a fixed-context part or a task's calls, written, read or context bytes grow past
    `tests/fixtures/token-budget.json`. That file is written by `token-bench.mjs --budget`, only on purpose and
    with the reason in the commit. Task budgets apply when the pinned toolchain is present, as in CI: without it,
    `verify` and `inspect` answer differently.
  - **Cache stability:** the tool list and instructions must be byte-identical whatever the working folder and
    environment.
- **M2: lean tool list (class A, kept).** The server now sends each tool's input schema without the JSON-schema
  keys that say nothing (`leanSchema` in `src/server.ts`):
  - `$schema`;
  - `propertyNames: {type: "string"}`;
  - `additionalProperties: {}`;
  - the JS safe-integer bounds that zod adds to every integer.

  Parameter names under `properties` are never touched. Tool arguments are still validated by the same zod shapes,
  so every input that was accepted still is. The SDK builds `tools/list` itself, so `createServer` wraps the handler
  it registers. The budget test fails if the pinned SDK stops exposing that handler.
- **Class B: proposals only, until the owner approves the evals.** Each has a measured saving, and each change is
  listed with its eval cases in the results table below.
- **Stop rule:** stop when the next candidate saves under 2 % of the benchmark total, or cannot pass the gate.

## Results

Benchmark total, context bytes over the 12 tasks: 2,260,315 on main (~565,079 tok, estimate).

| Change | Saving | Class | Evidence | Decision |
| --- | --- | --- | --- | --- |
| M2 lean tool list | `tools/list` 31,443 B to 29,446 B (-1,997 B, -6.4 %); fixed context 53,292 B to 51,295 B; task context 2,260,315 B to 2,186,426 B (-73,889 B, -3.3 %) | A | Benchmark before and after. Results byte-identical (read bytes unchanged in every task). `leanSchema` unit test on parameters named like schema keywords. Server-side validation unchanged (the zod shapes are untouched). Full suite and GUI/preset hashes identical to main. | kept |
| Cache-stability test | 0 B (protects the prompt cache) | A (test) | Tool list and instructions identical across folders, `HOME`, `LANG`, `TZ` and Studio command | kept |
| B1 builder dry runs without the compiled tree (QA, counts, summary kept) | Read bytes 146,691 B to 49,209 B (-66 %); task context 2,186,426 B to 1,983,363 B (-203,063 B, -9.3 %); `tools/list` -30 B | B | Evals below: every case at or above baseline. QA fields unchanged (test); written files unchanged (GUI output hashes identical to main) | shipped |
| B2 confirm the push from `studio_diff`'s `plan_hash`, without a dry-run call | -54,813 B (-2.4 %), on the transcript | B, safety | Not evaluated | not pursued (owner, 2026-12-09) |
| B3 `project_dir` and `studio_id` described once | about -1,233 B fixed (about -2.0 %) | B | Not evaluated | not pursued (owner, 2026-12-09) |
| F stop recommending `compact_prompt` in the token-saver skill (API kept) | about one step (~54 KB of context) per use | B | Evals below: every case at or above baseline | shipped |
| D write by reference to a dry run | 884 B written per custom build (about 0.2 %) | B | Under the stop rule | not pursued |
| C a write's result repeating the dry run's QA | under 0.2 % | A | Under the stop rule | not pursued |

## Eval results for B1 and F (2026-12-09)

The owner approved the evals for B1 and F only, with USD 22 for all runs; B2 and B3 are not pursued. Each arm is a
copy of the plugin. Before is main; after is main with only that change in what the model reads:

- B1: the `ui` skill's line on the dry run, and the `gui_build` and `model_build` mocks without a tree;
- F: the token-saver skill's line on `compact_prompt`.

The runs used `claude plugin eval` (Claude Code 2.1.340) with `--ablation none --trust-plugin --scaffold
--allow-tools Write`, 3 runs per case and arm (6 for the two control cases).

| Change | Case | Before | After |
| --- | --- | ---: | ---: |
| B1 | `outcome-ui` | 3/3 | 3/3 |
| B1 | `outcome-game-ui-pipeline` | 1/3 | 1/3 |
| B1 | `outcome-modeling-3d` | 3/3 | 3/3 |
| B1 | `outcome-vfx` (control) | 3/6 | 3/6 |
| B1 | `outcome-world-lighting` (control) | 1/6 | 4/6 |
| F | `outcome-token-saver` | 3/3 | 3/3 |
| F | `trigger-token-saver-pos-1` to `-3` | 9/9 | 9/9 |
| F | `trigger-token-saver-pos-4` | 0/3 | 1/3 |
| F | `trigger-token-saver-pos-5` | 0/3 | 0/3 |
| F | `trigger-token-saver-neg-1` to `-5` | 15/15 | 15/15 |

Both pass the gate: every case is at or above its before-arm count. What the runs can and cannot show:

- **The saving is the benchmark's.** The eval mocks hold small trees, so a run costs about the same in both arms. The
  evals check that the model still does the job with less to read.
- **Two B1 cases cannot see the change.** `outcome-world-lighting` allows only Skill and Read, and the `vfx_build`
  mock never held a tree. They ran as controls, with identical inputs in both arms. After a first 1/3 against 0/3 on
  vfx, each got 3 more runs per arm. Their spread (1/6 against 4/6 on the same inputs) is judge and model variance,
  not an effect of B1.
- **The trigger cases are controls too.** Trigger graders look only at Skill calls, and F changes the skill's body, not
  its description. `pos-4` and `pos-5` miss in both arms (`pos-5` is a known miss, `evals/README.md`).
- **F's first wording was replaced.** "Act on a shorthand ..." failed its one pilot run of `outcome-token-saver`: the
  reply wrote a file nobody asked for and added text after the code. The shipped wording passed 3/3. The pilot is
  reported, not counted.
- **Cost:** USD 12.25 for 109 runs, plus USD 0.29 for a setup probe, of the USD 22 approved.

What shipped:

- **B1.** `gui_build`, `model_build`, `world_build` and `vfx_build` dry runs no longer return `model`. Unchanged:
  - QA, counts and the summary;
  - in Luau format, `luau_lines` (GUI) or the code (3D, world, VFX);
  - every written file. GUI output hashes match main for 2,074 template, theme, style and palette builds.

  Three `write` descriptions that promised a "preview" now say "dry-run QA". Benchmark: read bytes 146,691 B to
  49,209 B (-66 %), task context 2,186,426 B to 1,983,363 B (-9.3 %).
- **F.** The token-saver skill tells the model to answer a shorthand in the form its table row gives, without calling
  `compact_prompt` first. The tool and its schema are unchanged, for a user who asks for it by name.
- **Still read in dry runs, outside B1.** The GUI controller's Luau (14,179 B in the `custom-gui` task) and the world's
  terrain Luau (4,854 B). Leaving them out is a further class B change, with its own evals.

## Consequences

- RGblox's context cannot grow by accident: a larger tool description, skill description, result or extra call now
  fails a test, and raising a budget is a reviewed decision.
- The tool list is 6.4 % smaller for every session. The schemas mean exactly what they did.
- `createServer` depends on one private field of the pinned SDK (`Server._requestHandlers`). The budget test fails
  loudly if an SDK update removes it. The fallback is to send the SDK's schemas unchanged.
- The larger savings (B1 to B3, F) change what the model reads, so they need the owner's approval of an eval run and
  its cost before they ship.

## Note (2026-12-09, with ADR-037)

`leanTool` in `src/server.ts` also drops `execution: {taskSupport: "forbidden"}` from each tool. That is what a client
assumes when the key is absent; any other value is kept. Measured with `token-bench.mjs --fixed-only`:

- `tools/list` with the new `gui_build` design parameters: 29,894 B with the key, 29,054 B without it (-840 B).
- Fixed context total: 50,903 B (budget 51,295 B).

Class A: no tool, parameter or result changes. The benchmark gained a `design` task (3 calls, 257 B written, 2,095 B
read), with its own budget entry.
