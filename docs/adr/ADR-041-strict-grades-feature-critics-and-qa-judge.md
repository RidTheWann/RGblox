# ADR-041: One grading scale, look rules in every feature, a critic per feature and a QA judge

- Status: accepted. The grading and the rules are tested offline. The agents are written; no eval has run them with a
  model yet. How any result looks, moves or sounds in Studio is unverified.
- Date: 2026-12-12
- Decided by: maintainer, on a request from the owner (RidTheWann) on 2026-12-12:
  - upgrade the QA of every feature so the results are truly premium;
  - add an AI for each feature;
  - add an AI judge that decides what passes.
- Related:
  - ADR-013 (GUI anti-slop QA);
  - ADR-014 (sound kits);
  - ADR-015 (worlds);
  - ADR-036 (token budget);
  - ADR-039 (look rules, previews and the art-director agent, partly superseded here);
  - ADR-040 (coplanar faces).

## Context

ADR-039 made one warning cost a grade for VFX, models and meshes: 100 - 20 per error - 11 per warning, so A means no
issue. The other features still graded on older, cheaper scales:

| Feature | Per error | Per warning | What a warning cost |
| --- | --- | --- | --- |
| GUI | 15 | 5 | Two warnings still graded A. |
| World | 20 | 10 | One warning still graded A, at 90. |
| Animation | 20 | 6 | One warning still graded A. |
| SFX | 20 | 6 | One warning still graded A. |

Only ADR-039 had look rules, which catch results that are valid but bland. A screen made of default grey boxes, a
world zone with a floating prop or a one-material block-out, a frozen sitting clip, and a sound that starts after dead
air all graded A.

The `art-director` agent of ADR-039 judged models, VFX, meshes and icons. It did not cover worlds, animation or
sound. Nothing gated the hand-off: a result was "done" when its builder said so.

## Options

1. Keep the per-feature scales and add rules only. Rules would stay cheap: one warning in GUI cost 5 points.
2. One scale everywhere, plus look rules per feature built from data the builders already produce. Split the review
   into one critic per feature, plus a judge that approves.
3. One "super critic" agent for every feature. It is simpler to list, but its prompt would hold every domain's rubric
   on every call. The owner also asked for an AI per feature.

## Decision

Option 2.

### Grading

GUI, world (both the world QA and the lighting QA), animation and SFX now grade 100 - 20 per error - 11 per warning:
one warning is a B. The same scale already applied to VFX, models and meshes, so every feature now grades the same
way.

Two warnings mark a workflow step that waits for the owner, not a flaw: `icon-atlas-missing` and `sfx-asset-missing`.
They stay in the issue list but cost nothing. The owner uploads the atlas once (rule 3 of `rules/AGENTS.md`), and
until then every build would otherwise grade B.

`high-gui-count` now costs a grade, so it counts what is on screen at once. A design screen compiles one view layer
per view and device class (`RGbloxViewports`), and the controller shows one of them at a time. The rule counts the
largest of those layers plus everything else in full; hidden panels and overlays outside the view layers still count.
Before, the shipped shop demo summed five alternative frames to 408 GuiObjects, although no frame is over 110. Each
frame stays under the design rule `instance-budget` (150 per frame), and the demos no longer tolerate the warning.

### Look rules

All the new rules are warnings.

- **World**, `zone-model-qa`. Each zone is scored by the model QA, look rules included, and reports once with its
  worst severity.
  - The floating-part rule now measures the ground where the untilted parts stand, at most one stud above the lowest
    point. Before, a boulder's tilted lobe sunk into the ground made every prop that rests on the ground "float".
- **GUI**:
  - `gui-default-style`: visible nodes left at Roblox's grey `163,162,165` fill, or shown text with no font or the
    legacy font.
  - `gui-flat-surfaces`: six or more visible fills within 4 % brightness of each other.
- **Animation**:
  - `barely-moves`: no joint turns 2 degrees.
  - `single-limb-motion`: a full-body R15 action in which one or two joints move or are held away from rest.
- **SFX**, measured on the rendered audio in 10 ms RMS windows:
  - `sfx-late-onset`: more than 40 ms of near silence (below -30 dB of the loudest window) before a one-shot starts.
  - `sfx-abrupt-end`: a one-shot whose last window is within 18 dB of its loudest window.

### Shipped content fixed rather than the rules loosened

- **Cyber city:**
  - `NeonGateBridge`: one neon focal arch, a dark metal arch and two thin neon rails. Before, 24 neon parts washed out
    the bloom.
  - `CyberSpire`: a concrete plinth under the metal spire.
- **Desert canyon:** `CanyonPass` and `MesaSpire` get dark slate boulders under the warm sandstone.
- **Animation:** the sit clip breathes 2.5 degrees in the chest. Before, it moved 1.5 degrees and read as frozen.
- **Tests:** one GUI test fixture had a 24 px add button, below the 28 px phone touch target. It is now sized to meet
  it.

### Agents

ADR-039's `art-director` is replaced by six read-only critics, one per builder:

- `model-critic` (models and mesh assets);
- `world-critic`;
- `ui-critic`;
- `anim-critic`;
- `vfx-critic`;
- `sound-critic`.

Each critic:

- re-runs its feature's QA;
- looks at what can be seen offline: model and world previews, VFX frames, mesh maps, icon atlases;
- or reads what can be measured: keyframes, recipes, loudness, onset and tail;
- scores its domain's rubric 0 to 2;
- returns `VERDICT: PASS|REVISE|REJECT`, with an `UNSEEN:` or `UNHEARD:` line for what it could not check.

The `qa-judge`:

- re-runs every QA itself;
- checks every critic report for a verdict, matching grades, full scores and the unseen line;
- returns APPROVED only when every result grades A and its critic said PASS, and BLOCKED otherwise, with the changes
  that unblock it.

Subagents cannot start subagents. So `rules/AGENTS.md` rule 9 has the main conversation run the critics (in
parallel), then the judge with their reports, before calling a generated result done or pushing it. A fast-lane build
(ADR-038) stays two calls and reports "not judged yet" unless the user asks for the review.

The art-director never shipped in a release (it existed only on this branch), so replacing it breaks nobody.

## Evidence

Scans built every shipped recipe and preset through the real tools. Under the new scale and rules, all are grade A:

| Feature | Builds | Grade | Issues still listed |
| --- | --- | --- | --- |
| GUI | 1,870 | all A | only `icon-atlas-missing` |
| World | 120 | all A | none |
| Animation | 664 clips | all A | none |
| SFX | 14 kits | all A | only `sfx-asset-missing` |

Focused tests have a failing and a passing case for each new rule:

- `tests/gui-design.test.ts`, the GUI look rules;
- `tests/unit.test.ts`, `zone-model-qa` and the ground under tilted rocks;
- `tests/motion.test.ts`, the animation rules and a held guard that is not "one limb";
- `tests/sfx.test.ts`, the envelope measurement, both SFX rules, one warning grading B and a pending upload grading
  A.

## Consequences

- User blueprints that passed before can now grade B: a screen with default-styled nodes, a world zone with a floating
  part, a clip that barely moves, a cue with dead air. That is the intent. Each message names the fix.
- The plugin has 12 agents instead of 6. The token budget was re-recorded on purpose (ADR-036):
  - the always-loaded agent descriptions grow from 3,196 to 4,996 bytes;
  - `rules/AGENTS.md` grows from 2,845 to 3,405 bytes, for rule 9;
  - the fixed context grows from 51,738 to 54,098 bytes (+4.6 %).
  - The `inspect` task keeps `main`'s 4,428-byte read budget: `project_inspect` reports the absolute path of the `rojo`
    binary, so its size depends on the machine. A budget recorded where that path is shorter failed CI by 2 bytes.
- A judge approval is offline. Looks, motion and sound stay unverified until the owner checks them in Studio
  (`docs/VERIFY-ON-DESKTOP.md`). The critics and the judge have not been run in an eval with a model yet.
