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
| B1 builder dry runs without the compiled tree (QA, counts, summary kept) | -201,749 B (-8.9 %), on the transcript | B | Needs the outcome evals listed in the research doc | proposed, waiting for eval approval |
| B2 confirm the push from `studio_diff`'s `plan_hash`, without a dry-run call | -54,813 B (-2.4 %), on the transcript | B, safety | Needs a safety review, the push and pull evals, and the guard's approval flow re-checked | proposed |
| B3 `project_dir` and `studio_id` described once | about -1,233 B fixed (about -2.0 %) | B | Needs all trigger evals for the builder skills | proposed |
| F stop recommending `compact_prompt` in the token-saver skill (API kept) | about one step (~54 KB of context) per use | B | Needs the token-saver trigger and outcome evals | proposed |
| D write by reference to a dry run | 884 B written per custom build (about 0.2 %) | B | Under the stop rule | not pursued |
| C a write's result repeating the dry run's QA | under 0.2 % | A | Under the stop rule | not pursued |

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
