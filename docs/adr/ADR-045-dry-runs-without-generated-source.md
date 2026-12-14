# ADR-045: Dry runs report the Luau they would write by length, not by source

- Status: accepted. Class B (ADR-036): this changes what the model reads, so it ships only after the evals below pass
  at or above their baseline. The owner has not yet approved the budget for those evals.
- Date: 2026-12-14
- Decided by: owner (RidTheWann), 2026-12-14: "yes, maximise the savings; what matters is that the output stays as good
  as before the savings".
- Amends: ADR-036 (B1 kept the Luau in dry runs; this ADR removes it). Related: ADR-038 (fast lane), ADR-043,
  ADR-044
- Related: `packages/mcp-server/src/tools/registry.ts`, `src/tools/motion.ts`, `tests/token-budget.test.ts`,
  `tests/eval-mocks.test.ts`, `tests/bundle.test.ts`, `plugins/rgblox/evals/outcome-world-lighting/`,
  `plugins/rgblox/evals/outcome-token-saver-fast-world/`

## Context

ADR-036's B1 removed the compiled tree from builder dry runs. It left in the generated Luau source. It also listed
"the GUI controller's Luau (14,179 B in the `custom-gui` task) and the world's terrain Luau (4,854 B)" as the next
class B saving.

A survey of every dry run found the same pattern in seven places:

| Tool (dry run) | Field | Size in the benchmark |
| --- | --- | --- |
| `gui_build` with `emit_controller` | `controller` | 14,179 B |
| `world_build` | `terrain_luau`, `lighting_luau` (with `emit_lighting_script`) | 4,854 B; 4,608 + 2,663 B |
| `world_build` `mode: "lighting"` | `luau` (the applier) | about 2.7 KB (its eval mock: 4,012 B to 1,352 B) |
| `model_build`, `world_build`, `vfx_build` with `format: "luau"` | `luau` (the whole builder) | not in the benchmark (native fixture); hundreds of lines per build |
| `anim_build` `mode: "graph"` | `config`, `driver` | not in the benchmark |
| `anim_build` `mode: "ik"` | `driver` | not in the benchmark |

The model cannot change any of this source before `write: true` writes it. It does not need the source to decide:

- the QA grade, issues and counts are reported separately;
- the controller and drivers are LocalScripts with no API to call;
- `anim_build` `graph` already reports its states, actions, markers and the VFX and SFX it needs.

`sfx_build` already reported `config_lines` instead of its config, and the `gui_build` builder `luau_lines`.

The prices differ. A tool result is billed in full once, when it is first read, and then stays in the conversation
for every later step. The fixed context (tools, skill descriptions) is a cached prefix, billed at about a tenth of the
price after the first turn. A byte removed from a result is therefore worth more than a byte removed from the fixed
context.

## Options

1. **Trim skill descriptions (16 KB of fixed context).** Their savings are mostly cache reads. Their risk lands on the
   owner's condition: the descriptions decide whether a skill loads at all (ADR-025 tuned them with evals). Not done.
2. **Return a summary of each script (functions, events).** None of these scripts has an API that the caller uses,
   so a summary would be new code that nothing needs. Not done.
3. **Report the line count, as `sfx_build` and `gui_build` already do.** Chosen.

## Decision

Every dry run reports a count in place of the source. Every write is unchanged, byte for byte.

| Source field | Count field |
| --- | --- |
| `luau` | `luau_lines` |
| `controller` | `controller_lines` |
| `terrain_luau` | `terrain_lines` |
| `lighting_luau` | `lighting_lines` |
| `config` | `config_lines` |
| `driver` | `driver_lines` |

Nothing else changes: summaries, QA, counts, and the names, parameters and schemas of all tools. A model that needs
the code reads the written file, which is the code that will actually run.

## Evidence (headless)

- `scripts/token-bench.mjs` read bytes, after ADR-044 and after this ADR:

  | Task | Read bytes | Change |
  | --- | ---: | ---: |
  | `custom-gui` | 17,861 B to 3,691 B | -79 % |
  | `world` | 6,267 B to 1,417 B | -77 % |
  | `lane-world-usual` | 17,199 B to 9,935 B | -42 % |
  | Benchmark total | 160,726 B to 134,208 B | -16.5 % |

  `verify` read 807 B before and 573 B after. That change comes from running the bench with the pinned definitions,
  as CI does, not from this ADR.

  Calls and written bytes are unchanged in all 23 tasks. Context bytes: -1.1 % against ADR-044 and -2.2 % against
  main.
- A new test in `tests/token-budget.test.ts` covers seven dry runs (3D, GUI with a controller, world with terrain and
  lighting, the lighting rig, VFX, AnimGraph, IK). It checks that each reports its counts and holds no Luau source. It
  was run against the old code and failed there.
- The checks that read code moved to the written files, which are the code that ships:
  - `tests/hifi-model.test.ts` checks that the MeshPart builder holds the recorded ids;
  - `tests/bundle.test.ts` checks that the lighting applier sets `LightingStyle` and never `Technology`.
- The eval mocks for `outcome-world-lighting` and `outcome-token-saver-fast-world` are now the real tools' answers,
  unshortened. `tests/eval-mocks.test.ts` compares the world dry run in full instead of skipping its scripts.
- `_tools.json` was regenerated. It was stale after ADR-044's description change, and no test had caught it.

## Evals (pending the owner's budget)

The gate is ADR-036's: each case at or above its before-arm count over at least 3 runs per arm. The before arm is
`main` (b759101) and the after arm is this branch, so ADR-043's prompt reminder and ADR-044's descriptions are
measured together with this change.

- **Focused**: the 14 outcome cases that use these tools:
  - `outcome-world-lighting`, `outcome-ui`, `outcome-game-ui-pipeline`, `outcome-modeling-3d`, `outcome-animation`,
    `outcome-vfx`, `outcome-sfx`;
  - `outcome-token-saver-fast-ui`, `-3d`, `-anim`, `-fx`, `-world`, `-sfx`, `-escape`.

  That is 14 x 2 arms x 3 runs = 84 runs. At ADR-036's cost of about USD 0.11 per run, the estimate is USD 10 to 20.
- **Complete** (also every trigger case, since ADR-043's reminder rides on every prompt): 304 cases x 2 arms x 3 runs
  = 1,824 runs. At about USD 23 to 27 per suite run, the estimate is USD 140 to 160.

### Partial run (2026-12-14)

The focused run was started and then stopped by the owner's request to save the plan's weekly usage before merging.
It used the equivalent of USD 0.75. Only `outcome-world-lighting` ran:

- before: 3/3;
- after: 1/1. Two more runs were cut off by the stop (`interrupted`, the grader request aborted). They are not
  counted.

### Second run (2026-12-14, stopped by a usage guard)

The owner allowed up to 90 % of the five-hour usage. Before each case, the runner read the plan's usage from the CLI's
rate-limit event, and it stopped at 87 % (the seven-day usage was 84 %). Overage is disabled for the organisation, so
nothing was billed. The run used the equivalent of USD 3.87.

Each arm had 3 runs per case. `outcome-world-lighting` adds the first run's 3/3 before and 1/1 after.

| Case | Before (main) | After (this branch) |
| --- | ---: | ---: |
| `outcome-world-lighting` | 6/6 | 3/4 |
| `outcome-ui` | 3/3 | 3/3 |
| `outcome-token-saver-fast-world` | 1/3 | 1/3 |
| `outcome-token-saver-fast-ui` | 0/3 | 0/3 |
| `outcome-modeling-3d` | 2/3 | 1/3 |

The gate is **not met**: two cases are below their before arm.

- **`outcome-world-lighting`, the failing after run.** The judge failed it because it named no
  `EnvironmentDiffuseScale`, `EnvironmentSpecularScale` or `GlobalShadows`. The dry run still reports all three in
  `lighting_props`, and Atmosphere, Bloom and ColorCorrection in `children`. The reply used `luau_lines` ("the applier
  is 94 lines") and left the three properties out of its table. This looks like model variance, not missing
  information. That is not proven.
- **`outcome-modeling-3d`, every failure in both arms.** Each failure was "Reached maximum number of turns (8)". The
  `model_build` mock is an agent mock, which this ADR does not change. The difference may come from ADR-043's
  reminder adding steps (for example, critics), or from variance. The traces were not kept, so the cause is unknown.
- **Not run:** 9 cases (`-fast-3d`, `-anim`, `-fx`, `-sfx`, `-escape`, `outcome-animation`, `outcome-vfx`,
  `outcome-sfx`, `outcome-game-ui-pipeline`).

Next, after the limit resets: re-run `outcome-world-lighting` and `outcome-modeling-3d` with 6 runs per arm and
`--keep-temp`, so the traces show the cause. Then run the 9 remaining cases.

## Consequences

- Less is read in every dry run. The largest savings are in Luau-format projects, where the whole builder used to
  come back.
- A model can no longer quote the generated code from a dry run. After `write: true` it reads the file.
- Until the evals run, the claim that output quality is unchanged rests on the headless gate alone: identical written
  files, identical QA, identical calls. It is not yet measured with a model.
