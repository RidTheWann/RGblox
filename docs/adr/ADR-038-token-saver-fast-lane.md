# ADR-038: Token-saver fast lane for routine builds

- Status: accepted for the fast lane in the `token-saver` skill, on the offline evidence below. How much of the wait
  it saves with a model is not measured yet: that needs the owner's approval of paid runs, and so does routing (lever 5).
- Date: 2026-12-09
- Decided by: maintainer, on the owner's (RidTheWann) fast-lane request of 2026-12-09. A strong model at a high effort
  should finish a routine RGblox request with fewer decisions and steps, while the files, the QA grade, the safety
  gates and the reply's detail stay the same. It is opt-in only, and default behaviour is unchanged.
- Related:
  - ADR-005 (Antigravity support);
  - ADR-006 (token-saver mode);
  - ADR-025 (eval workspace, shorthand hook);
  - ADR-027 (smallest correct change);
  - ADR-036 (token budget and quality gate).

## Context

A routine build request on a strong model at a high effort, such as `ui: shop screen for my fantasy RPG`, waits on
steps and decisions more than on the build itself. The usual way takes these steps:

1. load `token-saver`;
2. load the builder's skill, and often a reference;
3. plan;
4. dry run (an effect also renders a preview);
5. read the QA;
6. write.

Every step re-reads the context and thinks at the session's effort. Yet RGblox already knows the answer to most of
these decisions. Its builders have complete defaults and graded presets, and the files they write do not depend on how
long the model deliberated.

## What a plugin can and cannot control (verified 2026-12-09)

Sources are the Claude Code docs, fetched on 2026-12-09:

- <https://code.claude.com/docs/en/skills>
- <https://code.claude.com/docs/en/sub-agents>
- <https://code.claude.com/docs/en/model-config>
- <https://code.claude.com/docs/en/env-vars>
- <https://code.claude.com/docs/en/settings>
- <https://code.claude.com/docs/en/mcp>
- <https://code.claude.com/docs/en/plugins/components>
- <https://code.claude.com/docs/en/plugin-evals>

Each claim was also checked with real runs of Claude Code 2.1.340 (`claude -p` and `claude plugin eval`). They ran
against a local stand-in for the Messages API, which records the model, effort and thinking that each request carries
and answers with scripted tool calls. No model was called and nothing was spent.

| Claim | Docs | Real run | Verdict |
| --- | --- | --- | --- |
| A skill's `effort` overrides the session's | "Effort level for the rest of the current turn" | Session at high, and the model invokes a skill with `effort: low`: the request before the skill is high, every one after it low. Typed as `/plugin:skill`: low from the first request | True however the skill is invoked, until the turn ends |
| A skill's `model` | Applies when you run `/name`; "When Claude runs the skill, the session keeps its model" | Model-invoked: model unchanged, while the skill's effort applies. Typed `/name`: the skill's model | Only for `/name` |
| A subagent's `effort` and `model` fields | Supported frontmatter fields | Plugin agent with `effort: low`, session at high: main high, subagent low | True |
| The Agent call's own `effort` parameter | Overrides the agent's field (v2.1.292 and later) | Agent without `effort`, session at xhigh: with the parameter `low`, the subagent runs low; without it, xhigh | True |
| `CLAUDE_CODE_EFFORT_LEVEL` wins | It takes precedence over the skill's and the subagent's level | `high` with a skill at low: every request high. `xhigh` with the Agent parameter `low`: the subagent runs xhigh | True, over the Agent parameter as well |
| `maxEffortLevel` caps | It "still limits the level the skill or subagent runs at" | `maxEffortLevel: medium`, `--effort high`, a skill at xhigh: every request medium | True |
| A plugin cannot set the session's effort | No plugin component does: skills, agents, hooks, MCP and LSP servers, monitors, output styles; a skill's level ends with its turn | Not run across turns (every run was a single turn) | True, on the docs |
| Reasoning can be reduced but not switched off | Thinking cannot be turned off on the strong models this lane is for (adaptive thinking) | `MAX_THINKING_TOKENS=0` with `--effort low` still sends adaptive thinking | True: effort lowers it, nothing turns it off |
| Google Antigravity parses these fields | | `agy` is not installed here | Unverified. This change adds no frontmatter field, so both loaders parse every plugin file as before (`check-plugin.mjs`) |

The runs also showed:

- **`${CLAUDE_EFFORT}`** in a skill's body is replaced with the effort level in force. A model-invoked skill under
  `--effort high` reads `high`; with nothing set it reads `medium`; typed for a skill at xhigh it reads `xhigh`.
- **Default effort.** With no level set anywhere, the request carries `medium`.
- **Tool search.** MCP tools load through tool search by default, so in either lane a builder's schema costs one tool
  search before its first call in a session. A tool can load upfront through
  `_meta["anthropic/alwaysLoad"]`, and its description then has the 4,096-character upfront limit.
- **Eval runs.** `claude plugin eval` loads no settings files and has no effort flag. It passes `CLAUDE_CODE_*`
  variables through, though: `CLAUDE_CODE_EFFORT_LEVEL=xhigh` put every request of a run at xhigh. Without that
  variable, an Agent call's `effort: "low"` reached the subagent (main request medium, subagent low).
- **A user-side lever.** `CLAUDE_CODE_SUBAGENT_EFFORT` sets the default effort of subagents (v2.1.315 and later).

What follows from these facts:

1. **The session's effort stays the user's.** No plugin can change it: `/effort`, `--effort`, settings and the
   environment variable stay in charge.
2. **One scoped lever exists.** A plugin can keep a lower effort inside one routine step only through an Agent call
   with its own `effort` (lever 5). A user's `CLAUDE_CODE_EFFORT_LEVEL` overrides it silently, and `maxEffortLevel`
   caps every level.
3. **A skill's effort cannot be scoped.** Its level lasts the whole turn, so it cannot stay with the routine part.

## Options, per lever

1. **Effort in skill frontmatter (lever 1): rejected.** This would put `effort: low` on `token-saver`, or on a new
   fast-lane skill. The level lasts for the rest of the turn, and `token-saver` also serves `f:` (fixes are debugging)
   and `r:` (reviews), which never take the fast lane. The escape hatch would be impossible within that turn, because
   it continues at the session's normal effort. A new skill would add a description to every session and have the same
   problem.
2. **Effort in the agents' frontmatter (lever 1): rejected.** `ui-designer`, `builder-3d`, `animator`, `playtester` and
   `reviewer` also do the full design and review work they exist for. A lower default would change that behaviour.
3. **Fewer decisions (lever 2): chosen.** `token-saver` gets a recipe table per builder. The first call is the build;
   the builders' complete defaults are used; there is no plan and no alternatives, and a question only when a wrong
   guess would be costly.
4. **The server writes the long part (lever 3): already true, nothing to build.**
   - For every recipe, the whole fast lane writes 53 to 132 bytes of tool arguments. The server writes every file,
     including the GUI controller, the terrain and lighting scripts, and the VFX and animation runtimes.
   - The model still writes long content only for a custom blueprint: 1,769 B in the `custom-gui` task, sent twice the
     usual way. That is ADR-036's option D, below its stop rule.
   - A custom blueprint is not a recipe, so it leaves the fast lane.
5. **Autofix and batching (lever 4): nothing to build.**
   - Every recipe in the table is grade A on its first build (tested), so an autofix would change nothing there.
   - The kits below A fail on z-fighting between parts. Fixing that is a design choice (which part moves), not one
     deterministic repair, so those kits stay off the fast lane (see Findings).
   - Batching already exists: `vfx_build` takes a `bundle`, and calls to several builders can go in one turn. The skill
     says to send them together.
6. **Routing (lever 5): measured first, not shipped.** For a recipe, the main conversation would hand the build to a
   subagent with `effort: "low"` and get a short result back. This works only in Claude Code, and only when
   `${CLAUDE_EFFORT}` is high or above. It adds an Agent step, a fresh subagent context and that subagent's own tool
   search, so on a two-call lane it may lengthen the wait instead. It is an optional arm of the paid runs, and ships
   only if it shortens the wait and passes the gate.
7. **Load the builders' schemas upfront (`alwaysLoad`): left to the owner.** It saves one tool search per builder, but
   adds the five builder schemas (17,539 B) to every session, including those that never build. That is a default
   change for every user, so it is not part of this change.

## Decision

Option 3 ships. Options 4 and 5 need no code. Option 6 is measured before it can ship, and option 7 is the owner's
call.

`token-saver` gains a "Fast lane" section:

- **When.** A builder shorthand whose request a recipe fits, or a routine build the user asks to have quickly. Every
  other request goes the usual way.
- **Recipes.** One row each for `ui:`, `3d:`, `w:`, `a:` and `fx:`. A row names the first call (with `write: true`)
  and what the request picks: template, theme, style, palette, biome, mood, pack, generator, preset or variant.
  - The theme and style names are listed because `gui_build`'s schema does not list them, and a guessed name fails.
  - The 3D row offers only the three kits that are grade A.
- **Contract.**
  - The first call is the build. The request asks for the files, so it is the go-ahead to write them, and the tests
    hold every recipe at grade A. There is no dry run, no plan and no builder skill.
  - Fill in only what the request names.
  - Send several pieces in one turn.
  - Reply with one line per written file and its grade, then `next`. Detail the user asked for still comes in full,
    and files are never cut short.
- **Escape hatch.** Leave the lane in one line and go the usual way (the builder's skill, dry run first) when:
  - no recipe fits;
  - the request is ambiguous or changes something already built;
  - a grade is below A after one fix;
  - a tool fails twice.

  The session's effort never changed, so the usual way runs at it.
- **Never on the fast lane:**
  - `sfx:`: its config and atlas cover the whole game, and a new render drops the recorded upload;
  - `anim_build` `mode: "graph"`: it replaces the Animate script;
  - Studio pushes, pulls and restores;
  - approvals, conflicts and deletes;
  - debugging, reviews and architecture;
  - anything irreversible.

Also:

- **Triggering.** The skill's description now names quick routine builds, so a request for speed loads it in Claude
  Code. The rules (`rules/AGENTS.md`, which Antigravity always loads) say the same in one sentence.
- **No server change.** The server is untouched: no tool, schema, default, preset, payload or guard changes. Builders
  still default to `write: false`.

## Quality gate (ADR-036)

- **Same files.** `scripts/token-bench.mjs` runs every lane both ways and hashes every written file. They are
  byte-identical in all five lanes, and the bench exits non-zero if they differ.
- **Grade A for every recipe in the table.** `tests/fast-lane.test.ts` builds 2,778 recipes through the real handlers:
  - every GUI template with every theme, every base and style pair, seeded palettes, a long title and the controller;
  - the three 3D kits with every style;
  - every biome with every mood and both emitted scripts;
  - every animation pack and generator, for R15 and R6, in every style;
  - every VFX preset with its variants and a seeded palette, plus every aura variant and a bundle.

  The test also checks the table against the code: the counts, the theme and style names, that the 3D kits are exactly
  the grade A ones, and the never-list.
- **Same QA information.** A write returns the same QA as a dry run, and the fast lane reports the grade.
- **Safety untouched.**
  - Dry-run defaults, `plan_hash` and confirm tokens are unchanged.
  - The guard and its payload check are unchanged.
  - RGblox still never publishes.
  - Every Studio write, delete and approval stays off the fast lane.
- **Compatible.** No tool, parameter or schema changed, and there are still 21 tools.
- **No more calls.** The budget test now also requires every fast lane to use fewer calls and fewer context bytes than
  its usual way.
- **Evals.**
  - New cases:
    - seven outcome cases (`outcome-token-saver-fast-*`): five recipes, a kit below A that must leave the lane, and
      `sfx:`, which must not take it;
    - three trigger prompts.
  - Their mocks are the real builders' answers on the fixture (`tests/eval-mocks.test.ts`).
  - None of these has run yet: running them needs the owner's approval.

## Results (offline, 2026-12-09)

**What was compared.** Both ways ran on the same fixture over real MCP, against MockStudio. Context bytes are counted
as in ADR-036; the figures are bytes, not tokens.

- Before: the usual way with the previous `token-saver` skill. That is `token-saver`, the builder's skill, a dry run
  (plus a preview for the effect), then the write.
- After: the fast lane. That is `token-saver`, then the write.

| Lane | Request | Calls | Model-written B | Read B | Image tokens (est.) | Context B |
| --- | --- | --- | --- | --- | --- | --- |
| `ui:` | `shop`, `fantasy` | 4 to 2 | 122 to 72 | 10,580 to 6,367 | 0 to 0 | 285,827 to 165,208 (-42.2 %) |
| `3d:` | `fps-cover-kit` | 4 to 2 | 113 to 63 | 7,942 to 5,674 | 0 to 0 | 279,758 to 164,506 (-41.2 %) |
| `w:` | `snowy-peaks`, `arctic-crisp`, both scripts | 4 to 2 | 254 to 132 | 14,289 to 5,968 | 0 to 0 | 290,667 to 164,869 (-43.3 %) |
| `a:` | `brawler` | 4 to 2 | 91 to 53 | 11,520 to 6,600 | 0 to 0 | 287,858 to 165,422 (-42.5 %) |
| `fx:` | `fireball`, previewed | 5 to 2 | 129 to 56 | 18,926 to 6,027 | 356 to 0 | 379,656 to 164,852 (-56.6 %) |

The written files are byte-identical in every lane.

**What it costs.**

- **The skill body.** The `token-saver` body grows from 3,325 B to 6,018 B (+2,693 B). It is read whenever the skill
  loads, including for `c:`, `e:`, `f:` and `r:`, which never use the lane. Measured, the usual way reads 2,603 B more
  than before.
- **Every session.** The description grows by 125 B and the rules by 185 B, so the fixed context grows by 310 B
  (50,873 B to 51,183 B, +0.6 %). The benchmark's thirteen other tasks grow by 0.58 % (2,176,856 B to 2,189,566 B).

**What the offline numbers cannot show: the wait.** Fewer steps and less to read should mean less waiting. How much the
model thinks per step at a high effort can only be measured with the model: see "Measurement with a model".

## Findings for later (not changed here)

- **Five of the eight 3D kits are grade F as they ship.** All their issues are warnings:

  | Kit | Issues |
  | --- | --- |
  | `horror-corridor` | z-fighting 12, decorative collision 2 |
  | `cozy-island-cabin` | z-fighting 35, decorative collision 1 |
  | `runway-stage` | z-fighting 14 |
  | `obby-stage` | z-fighting 12, floating part 2 |
  | `vehicle-chassis` | z-fighting 56, tiny shadow caster 1 |

  They stay off the fast lane, and fixing the kits is a change of its own.
- **Silent overwrites.** A builder overwrites a file it wrote earlier at the same path without saying so, in both lanes,
  and the dry run does not warn either. The fast lane leaves the lane when a request changes something already built.
  A note in the result would be safer.
- **Dry runs still carry large code.** They return the GUI controller's Luau and the world's terrain Luau (ADR-036).
  The fast lane skips the dry run, but the usual way still reads them.
- **`alwaysLoad`.** Loading the builder tools upfront (option 7) is the owner's call.

## Measurement with a model (pending the owner's approval)

- **Arms.** Before is the previous plugin with the new cases copied in; after is this change.
- **Outcome cases.** The seven fast-lane cases and `outcome-token-saver` run on the owner's model at xhigh, 3 runs per
  arm. `CLAUDE_CODE_EFFORT_LEVEL=xhigh` pins the effort, the one way into an eval run, as verified above.
- **Trigger cases.** The `token-saver` trigger cases, and the one animation trigger prompt that mentions speed, run on
  the default eval model as in ADR-036, also 3 runs per arm.
- **Recorded per run:**
  - pass;
  - wall-clock seconds;
  - turns;
  - thinking and output tokens (from the trace);
  - cost.
- **Gate:**
  - every case at or above its before-arm count, except the five fast cases' fast-lane graders, which the usual way
    fails by design;
  - every fast case passes at least 2 of 3;
  - the fast lane's median wall-clock time and turns are below the usual way's on every fast case.
- **Routing (optional arm).** The effort variable would override the Agent call's parameter, so this arm and its
  control set the turn to xhigh through a measurement-only `effort` on `token-saver` instead.

Results go here after the runs.

## Consequences

- **Routine builds.** A routine build skips the builder's skill, the plan, the dry run and the preview: two or three
  steps fewer, with the same files, grade and gates. Everything else behaves as before.
- **Cost.** `token-saver` costs about 2.6 KB more to load, and every session 310 B more. The budget test now holds the
  lanes and that cost.
- **Upkeep.** The recipe table must change with the builders. The test fails when a count, name or grade it states no
  longer holds.
- **Effort.** A plugin cannot lower the session's effort, and the docs say so plainly. The user keeps `/effort`,
  `CLAUDE_CODE_EFFORT_LEVEL` and `CLAUDE_CODE_SUBAGENT_EFFORT`.
