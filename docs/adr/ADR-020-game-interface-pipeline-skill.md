# ADR-020: The whole-interface workflow as a skill (`game-ui-pipeline`)

- Status: accepted
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) "MASTER WORKFLOW: game asset, HUD and GUI generation" of
  2026-12-07 (nine phases: project analysis, reference analysis and a persistent style spec, asset generation, asset
  processing and a registry, native GUI, motion, responsive checks, a screenshot-based fidelity pass, and a delivery
  report that separates Generated, Imported, Implemented, Tested and Verified). The owner opted out of further
  questions for this work.
- Amends: ADR-008 and ADR-013 (no change to `gui_build`; a skill and a rule above them)
- Related: ADR-012 (handoff), ADR-016 (procedural assets), ADR-019 (the `render` icon finish)
- Amended by: ADR-021 (the controller now isolates modal input; the reference blocker became `makeModal`)
- Amended 2026-12-18: generator rules from the observed paid-generator method (section at the end)

## Context

The workflow arrived as instructions for an agent, not as a request for one game: this session has no game project,
no Studio and no reference images, so it cannot be run end to end here. What RGblox can do is make every later
session run it the same way, with the tools RGblox has.

Several of its rules sit on top of what RGblox already does or already forbids: native screens from `gui_build`, the
icon atlas, particle textures and sounds made offline, uploads left to the owner (rules 3 and 7), the guard and
handoff (ADR-012), and "never claim a status you did not earn" (`docs/CAPABILITIES.md`). Others are new:

- a style spec and an asset registry kept in the project, so sessions do not drift from the look;
- an asset plan, with its cost, approved before any paid generation, also in handoff;
- a status ladder for delivered items, each step tied to its evidence;
- modals that stop input reaching the interface below. `gui_build`'s controller fades a modal, closes it on Escape
  or ButtonB and gives gamepads a first selection, but nothing sits between the modal and the HUD;
- screenshots at 16:9, a second ratio and a phone, compared with the reference, before any claim of fidelity.

The workflow also names screens `gui_build` has no template for (upgrades, notifications, loading) and steps RGblox
has no tool for (sprite separation, trimming, background removal), and it asks to inspect a generator's live schema
before calling it. The skill has to say what to do in each case without inventing tools or parameters.

## Options

1. **Answer in chat only.** Lost at the end of the session; the next session would improvise again.
2. **Extend `rgblox:ui`.** The `ui` skill is about one screen and stays short (39 lines); the workflow is about the
   whole system, its assets and its proof. Mixing them would load the pipeline for every button fix and blur the
   trigger boundary between a quick GUI fix and a full interface.
3. **A new tool (for example `ui_pipeline`).** The phases are judgement and coordination across existing tools,
   Studio's tools and the owner; a tool would hide decisions that need the owner, and RGblox keeps to 21 tools.
4. **A new model-invocable skill, a reference, a rule and an eval (chosen).** The skill sequences the phases over the
   tools that exist, the reference holds the file shapes, the statuses, the report and the modal blocker, rule 8
   carries the spending rule to sessions that never load the skill, and the evals keep its trigger boundary honest.

## Decision

- `plugins/rgblox/skills/game-ui-pipeline/SKILL.md` (model-invocable, read-only `allowed-tools`): hard rules, then
  phases 0-8 mapped to real tools. Screens without a template: upgrades from a custom blueprint (or `rebirth` for
  resets), notifications from `toast` nodes, loading from a custom blueprint with a `bar` and a `label`. Steps with no
  RGblox tool say so and fall back to the session's tools or the owner. Generators are called only with the
  parameters their live schema lists, one asset per call, with the registered reference when the schema takes one.
- `references/registry-and-report.md`: `assets/ui/style.json` (the `gui_build` theme object plus the notes a
  generator needs), `assets/ui/registry.json` (source, file, hash, nine-slice data, status, asset id, users), the
  status ladder with the evidence each step needs, the delivery report, and a modal blocker in `--!strict` Luau.
- The blocker follows the panel's `Visible` (so it works with the controller's fades): a dimmed full-screen button
  under the panel with `Modal` set, gamepad selection held inside the panel, and an optional list of keys sunk at a
  high `ContextActionService` priority. The modal's screen gets a `DisplayOrder` above the HUD's through
  `blueprint.displayOrder`.
- Paid generation waits for the owner's approval of the plan and its cost in every mode, handoff included: handing
  over Studio approvals does not hand over money. Studio's quota-metered tools keep `rgblox:assets`' rules.
- `rules/AGENTS.md` rule 8; pointers from `rgblox:ui` (its "Not for") and the `ui-designer` agent.

## Evidence

- `scripts/check-plugin.mjs`: 24 skills; the new skill's description (962 characters) says when to use it and when
  not, its `allowed-tools` pre-approve no Studio write, its references exist.
- `evals/triggers.json`: 6 should-trigger and 6 should-not-trigger prompts (the latter include two of `ui`'s own
  prompts, to hold the boundary); `plugins/rgblox/evals/outcome-game-ui-pipeline` checks that the agent plans, prices
  and asks before generating or writing, and that it invents no `loading` or `upgrade` template.
- `tests/gui-design.test.ts`, "game-ui-pipeline skill": the screen table names only real templates and node kinds;
  the example style builds all 17 templates at grade A with no errors; every `...Modal` panel is a direct child of
  its `ScreenGui` and `blueprint.displayOrder` reaches `DisplayOrder`. Mutating the table (`"upgrade"`, a `popup`
  node) or the example's finish made these tests fail.
- `tests/templates.test.ts`: the blocker type-checks under `--!strict` with the Roblox definitions and is
  StyLua-formatted. Whether it stops clicks, taps, gamepad selection and keys in a real game is not proven:
  VERIFY step 17.5.

## Consequences

- Sessions asked for a whole interface load one skill and leave a style spec, a registry and a report behind, so the
  next session continues instead of restarting.
- The skill does not make anything work by itself: what it promises still rests on `gui_build` (verified-headless),
  the owner's uploads, and Studio checks (unverified until VERIFY step 17.5 and the owner's screenshots).
- If `gui_build` gains loading or upgrade templates, or a modal backdrop, the screen table and the blocker change
  with it; the tests above fail when the table names something `gui_build` does not have.

## Amendment 2026-12-18: generator rules from the observed method

Context. The owner shared a teardown of ForgeGUI's public MCP surface, probed live on 2026-12-17 (the same one behind
ADR-056), and asked for its findings in RGblox's features. Phase 2 step 3 is the one place where RGblox tells an agent
how to call an image generator, so the findings that change how a call should be made go there. Ideas only: no
credentials, endpoints or code from the teardown are used.

Decision. Phase 2 step 3, phase 3 and the hard rules now say:
- Pick the generator's type by the asset: a transparent cut-out type for one isolated element, an opaque type for
  backgrounds, cards and textures (the teardown's cut-out type rejects those or returns transparent corners), the
  square icon type for an icon on a painted background. The old "ask for a transparent background" for every asset
  was wrong for backgrounds.
- Write the prompt before the call: generation does not enhance a raw prompt, and the enhance step is a separate,
  optional tool. One subject ("A single ..., centered" for icons) and concrete materials.
- End every prompt with "no text" unless the owner wants words in the image; then write them out with the default
  treatment the teardown found (the display font, white fill, thick black stroke). Phase 3 checks for stray letters.
- Saved styles: one per generator, made from `style.json`, recorded with its version (`generator_styles`) and passed
  on every call; a spec change is a new version. A game-style parameter goes in the generation call (enhance ignores
  it). Reference limits (6 content and style references together on ForgeGUI) and unapplied style images are read from
  the reply and reported.
- One request id per plan item, recorded with the job id; the same id only to resend after a timeout. Out of credits
  is final; an unknown outcome is checked by job id, never generated again.
- Registry names come from the plan item, not the generator's label (the first words of the prompt), and a
  generator's caller-reported "verification" is never evidence.

Not taken, and why:
- `gui_build` and the icon atlas are unchanged. Their themes already include the teardown's default typography
  (`simulator` and `cozy` use FredokaOne), and their output is native and deterministic, so prompt rules do not
  apply to them.
- The teardown's 3D, music and sound findings are tool listings with no behaviour that changes how RGblox works:
  `mesh-pipeline` already takes generated meshes to a triangle budget, and `sfx_build` already groups sounds by use.
- Credits, publishing and run bookkeeping: RGblox spends nothing itself and never publishes.

Evidence. `tests/gui-design.test.ts` still parses the reference's JSON examples (now with `generator_styles` and
`generation`) and checks the screen table; `gui_build` reads only `icon_palette` from `style.json`, so the new key
changes nothing it does.

Eval run, 2026-12-18 (`evals/README.md`): every existing `game-ui-pipeline` case passed its graders. A new case,
`outcome-game-ui-pipeline-generator`, asks for the requests the agent would send a paid generator. The run measured
as loading the skill passed the generator-rules grader (so did two earlier runs, before the loads-skill grader
existed); runs without the plugin, or that did not load the skill, failed it (0 of 3 and 0 of 4). The skill loaded in
1 of 5 measured runs on that prompt, so the open problem is the description's trigger for single requests to an image
generator.

Trigger fix, same day. The description now opens with "Use whenever" as ADR-025 set for the other skills, names
icons, frames, buttons and backgrounds made with an image generator (the prompts and settings to send one included),
and says the skill sets each generator request; the asset list in it was shortened to stay under 1,024 characters.
`evals/triggers.json` gained four should-trigger and two should-not-trigger prompts. Re-run: all 22
`game-ui-pipeline` cases passed, the generator case passed 5 of 5 runs, and the nearest `ui` and `assets` cases
passed except `assets-pos-2`, whose misses load `modeling-3d`, not this skill (`evals/README.md`).
