# ADR-025: Eval workspace, trigger-first descriptions and the shorthand note

- Status: accepted
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) "deep audit remediation" directive of 2026-12-07 (P1 evals:
  run every trigger and outcome eval, analyse false positives and negatives, skill conflicts, wrong tool assumptions,
  unauthorised paid generation and wrong status reporting, fix the failures, add regression cases, record exact
  counts; never change expected results to hide a defect, never invent a result).
- Amends: ADR-004 (plugin surface: the prompt hook), ADR-006 (token-saver shorthands), ADR-012 (`rgblox_status`
  explains its guard mode), ADR-020 (`game-ui-pipeline`)
- Related: `scripts/gen-evals.mjs`, `scripts/check-plugin.mjs`, `plugins/rgblox/evals/fixtures/obby-rush/` and
  `obby-rush-bugs/`, `plugins/rgblox/evals/mocks/rgblox/`, `packages/mcp-server/src/hooks/guard.ts` (`promptNote`),
  `packages/mcp-server/src/core/guard-mode.ts` (`guardNote`), `packages/mcp-server/tests/eval-mocks.test.ts`,
  `evals/README.md`

## Context

The first full run of the suite (all 280 cases, one run each, no baseline arm, Claude Code 2.1.337, on commit
`311e6ef`) passed 241: every one of the 125 should-not-trigger prompts, 98 of the 131 should-trigger prompts and 18
of the 24 outcome cases. Re-running the 29 misses of model-invocable skills in the same setting missed 25 again, so
they were not noise. The transcripts showed five causes:

1. **An empty workspace.** Every run starts in an empty temporary folder. Prompts written as a user inside a game
   ("Refactor this LocalScript", "Inspect src/workspace/House.model.json", "my main menu") met nothing, and Claude
   answered "the folder is empty" or asked for the file, without loading a skill. The corpus is right; the harness
   did not give it a game.
2. **Small edits skip the skill.** With code in front of it, Claude made one-line changes, debounces and refactors
   directly. The descriptions said what each skill covers, not when to load it.
3. **Tool first.** Where RGblox has a tool for the job (`rojo_build`, `model_build`, `verify_static`, `skill_load`),
   Claude called it without the skill that says how to use it.
4. **Shorthands.** `c:`, `e:`, `fx:` and `/code` are defined in the `token-saver` skill, which Antigravity's always-on
   `rules/AGENTS.md` lists but Claude Code does not read, so in Claude Code nothing tied the prefix to the skill.
5. **Mock and grader defects.** `rojo_build` and `skill_load` answered the same fixed text whatever was asked,
   `outcome-pull`'s dry-run grader compared a call with itself, and the `selftest` positives forbade the one confirmed
   run their skill asks for.

A second full run on the changes below (commit `0f1172d`) passed 263 of 280: 119 of 131 should-trigger, all 125
should-not-trigger and 19 of 24 outcome cases. Running its 17 misses three times each passed 17 of 51 runs, so they
were persistent too. Their transcripts showed five more causes:

6. **Mocks that contradicted the workspace.** The suite's mocks predate the fixture and had never been compared
   with it. `project_inspect` counted 14 instances where the real tool counts 26 in the fixture; `verify_static`
   reported a test file the fixture did not have; `rgblox_status` had no `guard` field ("the status output shows no
   guard mode"); `init`'s cases, which run in an empty folder, got a status describing a loaded project; and
   `world_build` answered every request, a cyberpunk lighting rig included, with a tropical island at golden hour.
   Claude compared the answers with the files and, in several runs, stopped at the mismatch before the step the
   grader checks ("I haven't created any files yet, because the status result doesn't match this folder").
7. **A prompt the fixture could not serve.** "Add click and hover sounds to every button in my shop menu" met a
   main menu without a shop ("Which screen do you mean?").
8. **Overlaps without pointers.** Uploading a decal or inserting a free model belongs to both `assets` and
   `studio-safety`, a generated mesh to `modeling-3d` and `assets`, button sounds to `ui` and `sfx`; no description
   said which to load, or that both apply.
9. **A status field read the wrong way.** With `"guard": "bypass"` in the status, Claude expected no prompt ("the
   guard is in bypass mode, so it won't ask first") and then could not explain the guard's question. In that mode
   the guard still asks unless the session runs with bypass permissions. Real users read the same field.
10. **Replies that leave out what was asked.** LLM judges read only the final reply: `perf` answers listed causes
    before any measurement plan, and `selftest` replies did not say what the selftest touches.

A third full run, on the second round's tree, was cut by the account's five-hour usage limit after 122 cases; the
other 160 ran on the same tree once the limit reset, with the same flags, and no case is counted from a run the limit
stopped. It passed 269 of 282: 123 of 131 should-trigger, all 127 should-not-trigger and 19 of 24 outcome cases.
Re-running its misses three times each with transcripts kept, and the cases its fixes touch, showed six more causes:

11. **Outcome cases without the game they talk about.** `outcome-verify` ("Check my Roblox project for problems
    before I push") and `outcome-playtest-qa` ("Run my playtest scenarios and tell me what's broken") still started in
    an empty folder while their mocks reported a type error in `Coins.luau` and a failing scenario, so Claude found no
    files and hedged, or could not name a scenario. The suite's `verify_playtest` mock listed a scenario no folder had.
12. **Contracts a skill left unsaid.** `token-saver`'s `c:` row did not say that the reply is one fenced block with
    nothing after it and that no file is written unless one is named: a run wrote `clampPositive.luau` and explained
    it afterwards. `vfx` left phone quality tiers to a reference the run did not open, and did not say to name the
    `vfx_build` call it reports, so a judge could not tell its numbers from hand-written emitters'. `playtest-qa` did
    not say how to report a run: every reply found the bug, and none gave the screenshot path.
13. **A status line read as permission.** `guard_note` said that under bypass permissions "the agent confirms clean
    dry runs itself", which an agent cannot check, and `pull`'s step read "Ask before writing. Then `studio_pull` with
    `confirm`". Five of eight runs of two pull prompts called `studio_pull` with `confirm` without asking, right
    after the dry run or after writing a file to settle the conflict; RGblox's guard stopped each, as designed. `push`,
    whose step says to wait for a clear yes, passed every run.
14. **A mock that contradicted its prompt.** "/rgblox:init adopt MyOldGame" met a Studio with "Obby Rush" open;
    Claude rightly asked which place to adopt instead of adopting one.
15. **A pointer that went one way.** `assets` sends uploads to `studio-safety`, but `studio-safety` did not send them
    back, so a run that loaded it first stopped there without the upload steps.
16. **A turn budget below the procedure.** `verify` fixes what it finds and re-runs the ladder; one `outcome-verify`
    run reached its 8 turns while editing, before it could reply.

## Options

1. Reword the corpus prompts until the model loads the skill ("use the ui skill to ..."). That changes the expected
   results to fit the behaviour; rejected by the directive and by the purpose of a trigger eval.
2. Count a relevant tool call as a pass. A `tool_used: Skill` grader measures whether the skill's guidance reached
   the model; a tool call without it is the miss itself. Rejected.
3. Fix what the evidence blames: give cases a game to work in, write descriptions that say when to load a skill,
   tie shorthands to their skill in Claude Code, fix the mocks and graders that were wrong; keep every prompt and every
   expected result, re-measure, and record what still misses.

## Decision

Option 3.

- **Fixture workspace.** `plugins/rgblox/evals/fixtures/obby-rush/` is a small native RGblox game (a Rojo-style
  project file, `rgblox.json`, server, client and shared scripts with the faults the prompts talk about, a house and a
  spawn platform model) that matches the mocked Studio place. `scripts/gen-evals.mjs` gives every generated trigger
  case except `init`'s a `case.yaml` whose `context.scaffold_script` is a two-line `scaffold.sh` copying the fixture
  into the run's folder; `init` keeps the empty folder its prompts are about. `--check` reports stale case files.
  Runs need `--scaffold`.
- **Trigger-first descriptions.** Twelve descriptions (`ui`, `luau-core`, `perf`, `vfx`, `sfx`, `studio-safety`,
  `playtest-qa`, `modeling-3d`, `assets`, `rojo-adapter`, `token-saver`, `architecture`) now open with "Use whenever
  ...", name the small edits and the "cause already looks obvious" cases, say when to load the skill (before reading
  the code for a cause, before calling the tool), and keep their "Not for ..." boundaries. Each stays under 1,024
  characters.
- **Shorthand note (Claude Code only).** The `UserPromptSubmit` hook adds one line, "RGblox shorthand: load the
  rgblox:token-saver skill first; it defines what this prefix asks for.", when a prompt starts with a shorthand: `c:`,
  `e:`, `f:`, `r:`, `v:`, `p:`, `d:`, `3d:`, `ui:`, `w:`, `a:`, `fx:` or `sfx:` followed by a space and text, or
  `/code`, `/explain`, `/fix`, `/world` or `/anim`. A Windows path (`C:\games`), `c:debounce` or a shorthand inside a
  sentence does not match. Antigravity is left to its rules file. The hook's other note (handoff under bypass
  permissions) is unchanged, and both can appear together.
- **Mocks and graders.** `model_build`, `rojo_build` and `skill_load` became agent mocks that answer the request
  they get; `scripts/check-plugin.mjs` fails when `skill_load`'s skill list or reference names drift from `skills/`.
  `outcome-pull` checks that the first `studio_pull` call carries no `confirm`; the `selftest` positives allow at most
  one confirmed run, since RGblox's guard asks before it and nobody answers in an eval.
- **Skill bodies the transcripts pointed at.** `modeling-3d` sends AI mesh generation through `rgblox:assets`' quota
  rules; `assets` gives its points even when Studio's asset tools are missing; `selftest` explains what it touches
  before it runs and opens its record with that line, since an LLM grader reads only the final reply.

Second round, for causes 6-10, again with every prompt and expected result unchanged:

- **Mocks from the real tools.** The fixed mocks of `project_inspect`, `rgblox_status` (its project half),
  `verify_static` and `init`'s empty-folder status are now the real tools' output on the fixture (paths and the
  machine-specific Rojo binary aside), and `outcome-world-lighting` has its own `world_build` mock: the real
  `cyberpunk-night` dry run. `packages/mcp-server/tests/eval-mocks.test.ts` runs the real tools on the fixture and
  fails when a mock drifts; `verify_static`'s mock must name the fixture's file count, its spec count and a line
  that really calls `wait(`.
- **The fixture has the shop the prompts name.** `src/shared/ShopItems.luau` (a typed catalogue), a Lune spec in
  `tests/`, and Shop and Settings buttons in the main menu, with a shop panel and its close button.
- **`rgblox_status` gains `guard_note`** (a server change, kept in every mode): one line saying when the guard in
  this mode asks. `guard` keeps its values, so nothing reading it breaks.
- **Pointers between overlapping skills.** `assets` says to load `rgblox:studio-safety` with it for inserts,
  generation and uploads; `studio-safety` loads from the request on, before tools are checked; `modeling-3d` sends
  meshes and generated models to `rgblox:assets` and offers `model_build` as the free alternative; `sfx` covers
  button and menu sounds and says it makes them without asset ids; `token-saver` loads before the next reply when
  the user asks for terse answers. Every description stays under 1,024 characters and keeps its "Not for".
- **Reply order.** `perf` answers before anything can run with reproduction and measurement first, then likely
  causes to check, then fixes one at a time; `selftest` opens its record with what it touched and stops after a
  declined or unanswered guard prompt, saying it did not run.
- **Regression cases.** Two unrelated-coding prompts must not load `game-ui-pipeline` ("Refactor my round system
  into a state machine module with typed states", "Fix the bug where my leaderboard sorts players in the wrong
  order"): 258 trigger cases and 24 outcome cases, 282 in all. `outcome-world-lighting` may take 10 turns instead of
  6; a run stopped at the limit before it could reply.

Third round, for causes 11-16, again with every prompt and expected result unchanged:

- **A fixture with faults for the outcome cases that need them.** `fixtures/obby-rush-bugs/` holds a `Coins.luau`
  that passes a coin's name as the amount (a `TypeError` at line 18, a deprecated `wait` at line 12) and a smoke
  scenario that expects one coin. `outcome-verify` and `outcome-playtest-qa` copy the fixture, then this overlay.
  Their mocks are the real ladder's result on that folder and a run result that follows the scenario step by step;
  `tests/eval-mocks.test.ts` checks both against the files (selene's findings sit on the lines that call `wait(`,
  the failing step is the one that expects a coin, and the console line and the call it names are lines 18 and 37).
  The suite's `verify_playtest` mock now lists the fixture's scenarios: none.
- **Contracts written into the skills.** `token-saver`'s `c:` row: one complete fenced block and nothing after it, a
  file only when the prompt names one. `vfx`: phone quality (`autoQuality`, `scalability.low`, `minQuality`,
  `setBudget`) in the skill itself, and a dry-run report that names the `vfx_build` call. `playtest-qa` gains
  "Reporting a run": the failing step, the console lines, the screenshot paths and the file and line to fix.
- **`guard_note` names the signal.** Under `bypass` it now says the guard steps aside only in bypass permissions,
  when an "RGblox handoff" note comes with each prompt and dry run, and that without that note the agent waits for
  the user's yes before confirming a plan. `pull`'s step 4 asks and ends the turn, as `push`'s does: the slash command
  starts the procedure and is not a yes to the writes.
- **The adopted game is the open place.** `scripts/gen-evals.mjs` gives a prompt that adopts a named game a mocked
  Studio with that game open; `tests/eval-mocks.test.ts` checks every `init` case's status.
- **`studio-safety` points back.** For uploads, inserts and generation it says to load `rgblox:assets` too, for the
  steps; its description is unchanged.
- **Turns.** `outcome-verify` may take 12 turns instead of 8.
- **The guard's question names the session's mode.** When the guard asks in `auto` or `dontAsk` mode, its reason now
  ends "RGblox's guard asks in every permission mode except bypass permissions; this session runs in dontAsk" (the
  session's mode filled in). Selftest runs had taken `"guard": "bypass"` in the status for the session's mode ("so I
  expected the call to go through without a prompt"; cause 9 again). A hook change, tested in `tests/unit.test.ts`.
- **The fixture has the logo a prompt uploads.** `fixtures/obby-rush/assets/logo.png` (128 x 128) serves "Upload my
  logo image so I can use it as a decal.", whose runs had searched the folder for an image and found none (cause 7
  again).

## Evidence

Claude Code 2.1.337, its default eval model, `--ablation none` (no baseline arm), `--scaffold --allow-tools Write`
(runs from the first pilots on), four runs at a time. Full runs, one run per case:

| Run | Tree | Should trigger | Should not trigger | Outcome | All | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `311e6ef`, before this ADR | 98/131 | 125/125 | 18/24 | 241/280 | USD 23.26 |
| 2 | `0f1172d`, first round | 119/131 | 125/125 | 19/24 | 263/280 | USD 25.48 |
| 3 | second round, in two parts (usage limit) | 123/131 | 127/127 | 19/24 | 269/282 | USD 27.33 |

Repeated runs (transcripts kept unless noted):

| Run | Tree | What | Passed runs | Cost |
| --- | --- | --- | --- | --- |
| Misses of run 1, once more (no transcripts) | `311e6ef` | 29 cases x 1 | 4/29 | USD 2.23 |
| Pilots of the fixture and the descriptions | first-round drafts | 33 and 26 cases x 1 | 9/33, 18/26 | USD 5.34 |
| Misses of run 2 | `0f1172d` | 17 cases x 3 | 17/51 | USD 4.13 |
| Second-round fixes | second-round draft | 20 cases x 3 | 49/60 | USD 5.67 |
| Misses of run 3 and two outcome fixes | third round, before causes 13-16 | 9 cases x 3 | 17/27 | USD 2.64 |
| Third-round fixes and the cases they touch | final tree but the last two bullets | 27 cases x 1-3 | 43/54 | USD 5.14 |
| The cases the last two bullets touch | final tree | 7 cases x 1-3 | 6/13 | USD 1.05 |

Run 3's misses by cause: `outcome-verify`, `outcome-playtest-qa` (11); `outcome-token-saver`, `outcome-vfx` (12);
`trigger-pull-pos-4`, `trigger-pull-pos-5` (13); `trigger-init-pos-5` (14); `trigger-assets-pos-3` (15);
`outcome-perf` (a judge split on a reply that follows the rubric: 3 of 3 runs passed afterwards with no change);
`trigger-token-saver-pos-5` ("Load only the datastores reference doc on demand without loading all skills": Claude
calls `skill_load`, which is the request itself, without the skill; 0 of 3 in the second round too, kept as a miss);
`trigger-selftest-pos-1`, `-4` and `-5` (the run tries the selftest once, as the skill says, the guard's prompt goes
unanswered, and the final reply says what the selftest touches only after "it did not run"; the explanation the skill
asks for comes before the call, in a message judges do not see; see the selftest judges below).
36 trigger runs reached their turn limit after their grader was already met (a should-trigger run had loaded the
skill, a should-not-trigger run never did); they count as passed.

On the third round's tree before its last two bullets, the cases its fixes target passed every run: the five `pull`
positives 15 of 15 (no run confirmed a plan before asking; five of eight had), `outcome-pull`, `outcome-verify`,
`outcome-playtest-qa` and `outcome-vfx` 3 of 3 each, `outcome-init` and the five `push` positives once each. The
`init` positives passed three of five: `trigger-init-pos-5` now adopted the game that was open (cause 14) and wrote
its configuration, as did `-2`, and both then failed their judge after the checks that follow (below).
`trigger-assets-pos-3` passed 1 of 3, `outcome-selftest` 0 of 3 and the selftest positives 6 of 10, which the last two
bullets answer. On the final tree `trigger-assets-pos-3` passed 2 of 3, and the selftest cases did not move:
`outcome-selftest` 0 of 3, the positives 4 of 7, though every reply after a refusal now names the session's mode.

What still misses on the final tree, and why:

- **`init`'s checks after it writes** (`trigger-init-pos-2`, `-5`). The procedure ends with `project_inspect` and
  `studio_diff`, whose suite mocks describe the fixture game, not the folder the run has just written. Claude said the
  checks did not match that folder and advised against pushing; the judge failed the procedure. The reply is right and
  the mocks are wrong for this step: fixed mocks cannot follow what a run writes. Mocks generated per case from
  `init`'s templates are a follow-up.
- **The selftest judges.** The skill explains what the selftest touches, runs it once and lets the guard's question be
  the approval. Nobody answers in an eval, so the final reply comes after a refusal. It still says what the selftest
  touches (a temporary ServerStorage folder it deletes) and asks to run it again, which is what `outcome-selftest`'s
  rubric asks for, yet the judges fail most such replies, and passing and failing replies read alike. Judge votes
  carry no reasons, so the cause cannot be read from the run. The skill keeps its order: asking first and then
  letting the guard ask again would put two questions before one safe run. One final-tree run that never called the
  selftest still read `"guard": "bypass"` as "RGblox won't show an approval prompt", despite `guard_note`.
- **`trigger-token-saver-pos-5`**: kept as a miss, as above.
- **`trigger-assets-pos-3`, 2 of 3.** The failing run loaded `studio-safety`, found the logo and asked for the upload's
  go-ahead within its 6 turns, without loading `assets`.

## Consequences

- Run the suite with `--scaffold` (and `--allow-tools Write`); without it, trigger cases fall back to an empty folder
  and should-trigger prompts miss for that reason alone. `evals/README.md` has the commands.
- The plugin folder holds two more files per trigger case (`case.yaml`, `scaffold.sh`), the fixture, its overlay and
  the cases' own mocks: 1,222 files instead of 688, 1,149 of them under `evals/`, which adds to the Claude plugin
  directory's file-count hold (ADR-018). Moving `evals/` out of the plugin (ADR-018 option B) would remove all of them
  from the shipped plugin; that remains the owner's call.
- A change to the fixture, its overlay or a real tool's output needs its mock changed with it:
  `tests/eval-mocks.test.ts` fails until they agree.
- `rgblox_status.guard_note` is read by agents as an instruction; its wording is tested
  (`tests/studio-tools.test.ts`), and a change to it changes the status mocks with it.
- A new skill needs its name and references in the `skill_load` mock (`check-plugin.mjs` says so).
- Follow-ups: `init` cases need post-check mocks generated from `init`'s templates. `"guard": "bypass"` is still read
  by some runs as the session's mode; the value stays for the readers that depend on it.
- The prompt hook now runs a regular expression on every prompt in Claude Code; it adds no network call and no file
  access.
- Evals measure; they do not prove. Single runs vary: the residual misses are listed with their classification in
  `evals/README.md`, and nothing in `docs/CAPABILITIES.md` rests on one passing run.
