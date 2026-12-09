# ADR-037: Figma-style design documents compiled by `gui_build`

- Status: accepted
- Date: 2026-12-09
- Decided by: maintainer, on the owner's (RidTheWann) design-document request of 2026-12-09.
- Related:
  - ADR-013 (GUI themes and radius nesting)
  - ADR-021 (modal controller)
  - ADR-027 (smallest correct change)
  - ADR-036 (token budget)
  - `docs/research/2026-12-09-design-documents.md`
  - `plugins/rgblox/skills/game-ui-pipeline/references/design-documents.md`

## Context

`gui_build` builds screens from templates or hand-written blueprints. That works for one screen. A whole interface
needs more, and the owner asked for all of it:

- a component set reused across screens, with properties, variants and states;
- tokens in tiers, with modes (light and dark, a second theme);
- auto layout and constraints that hold on phone, tablet and desktop;
- prototype actions;
- an offline preview to look at before anything reaches Studio.

All of it had to come without a new MCP tool, a runtime dependency or a network call, and without changing a single
byte of what the existing templates and presets produce.

## Options

1. **Import from a design tool** (its API or files). Excluded by the owner; it needs the network and vendor formats.
2. **Roblox StyleSheets for tokens and modes.** This project has not verified in Studio how their runtime token
   changes and transitions behave, and the existing compiler bakes values that work on every client.
3. **A JSON design document resolved into the blueprint the compiler already takes.** Reuses `compileGui`, its QA,
   its Luau builder and its controller; adds a resolver, one layout engine and a preview.

## Decision

Option 3, as one more `gui_build` mode: `mode: "design"`, with `design_action` set to validate, compile, preview or
inspect. Compile and preview are dry runs unless `write: true` is given.

- **Format `rgblox-design/1`** (`src/core/gui-design.ts`, zod schema):
  - Variable collections in three tiers, with modes and aliases. The built-in `theme`, `style` and `palette`
    collections read the existing theme tokens.
  - Text and effect styles, the spacing and radius scales, motion tokens.
  - Components with variant, boolean, text, icon and instance properties, variants and the six states.
  - Instances with overrides; frames with view, role and device classes; actions.
  - Libraries are other `.design.json` files inside the project.
- **Resolution:**
  - A lower tier never aliases a higher one, and cycles are refused.
  - Instances expand with their ids prefixed.
  - `disabled` and `selected` are baked. `hover`, `pressed` and `focused` stay root-only runtime states.
- **One layout engine** (`src/core/gui-design-layout.ts`) does hug, fill, gaps, padding, alignment (space-between
  included), wrap, right and bottom offsets, auto-centring and constraints. The QA rules and the preview both use
  it, so what the preview shows is what QA checks.
- **Compile** maps:
  - auto layout to `UIListLayout`, `UIPadding` and `UIFlexItem` (Fill);
  - hug to AutomaticSize;
  - constraints to AnchorPoint and UDim2;
  - each frame to a full-screen layer of its screen.

  Nodes that mix a layout with free children become a `Flow` frame plus the free children, since a `UIListLayout`
  places every child of its parent. New `GuiNode` fields carry it: `paddingPx`, `flexFill`, `shadow`,
  `attributes`, `plain`, `strokeTransparency` and `textWrapped`, plus `spaceBetween` on the layout spec. None is set
  by a template, a preset or a style.
- **Modes:**
  - Each mode compiles on its own.
  - Modes with the same shape (only colours differ) also become a runtime set: `RGbloxModes` on the screen, and
    `RGbloxBind` on each painted node.
  - The compile result names the modes that need their own build.
- **Runtime:** `guiControllerSource(..., { design: true })` adds a block that only reads those attributes:
  - views by device class (viewport width; phone up to 900 px, tablet up to 1366, desktop above) and by
    `RGbloxView`;
  - colour modes;
  - component states, tweened with the motion token; a state paints over the base binds, so leaving a state
    restores what it changed;
  - `open`, `close`, `navigate` and `mode` actions;
  - disabled instances are not wired.

  Templates and presets emit nothing new.
- **QA:** 16 rules (`DESIGN_QA_RULES`) report into the compiler's own A-F grade through `extraIssues`. The rules
  are:
  - raw values, near-duplicate tokens, unused tokens, one-off structures;
  - spacing scale, radius scale and concentric corners;
  - at most 8 text styles, at most 4 elevations;
  - contrast per mode, semantic colours;
  - missing states, more than one primary action;
  - the HUD's centre zone;
  - text at 100% and 135% length;
  - motion tokens;
  - 150 GuiObjects per frame.

  Two changes to the compiler's QA:
  - It accepts `extraIssues`.
  - `missing-aspect-constraint` no longer flags a frame that draws nothing (transparent, no stroke, gradient or
    shadow): the full-screen view layers.

  Both leave every template's and preset's grade and output byte-identical (hash gate against main).
- **Preview** (`src/core/gui-design-preview.ts`):
  - One offline HTML page: every mode, frame and viewport, text at +35%, a contact sheet and a click-to-inspect
    panel.
  - It is labelled an approximation (browser fonts, estimated text widths).
  - `scripts/design-review.mjs` screenshots it per mode for before-and-after reviews.
- **Token budget** (the owner's addendum to ADR-036):
  - Results are summaries: grades, counts and the first 12 issues. Never the compiled tree.
  - Inspect returns one frame or node at a time.
  - Preview writes a file.
  - The agent edits the document in place; a write names the file and never resends the document.
  - The new parameters cost 448 B of `tools/list`. Dropping `execution: {taskSupport: "forbidden"}` saves more
    (ADR-036 note), so the fixed context fell from 29,446 B to 29,054 B.
  - The bench's `design` task has its own budget entry.
- **Shipped files** (`plugins/rgblox/skills/game-ui-pipeline/assets/design/`):
  - the starter library (15 components, 7 modes);
  - three demos: an action HUD (desktop and phone frames), a shop and inventory (views, a purchase overlay, a
    gamepad path), and a main menu and settings (dark and light switch at run time, fantasy builds separately).

## Evidence

- `tests/design-doc.test.ts` (44 tests) covers:
  - the schema and its errors, aliases through modes, tiers and cycles;
  - the built-in theme collection, instance expansion;
  - layout: fill sharing with minimum sizes, space-between, wrap height, edge pins and centring, hidden fill items;
  - the compile mapping, runtime modes, overlays and actions;
  - each of the 16 rules on a failing and a passing fixture;
  - the library and every demo at grade A in every mode;
  - the tool mode: dry runs return no tree, writes, refusals and errors;
  - the preview page, inspect, and `leanTool`;
  - a Lune run of a design-compiled Luau builder;
  - luau-lsp `--!strict`, StyLua and selene on the design controller;
  - 26 scripted runtime checks on the Lune engine mock (`design-scenarios.luau`): views by device and navigation,
    mode repaint and the mode-driven selected segment, states (a regression check fails on the earlier state
    logic), the overlay opening and closing, and the disabled slot left unwired.
- The GUI hash gate (models, QA, controllers, rules, presets) matches main: `2074 d54d555b...`.
- The token budget test passes with the new `design` task.

## Consequences

- One document restyles an interface by modes, and the compiled screens keep the existing compiler, QA, builder
  and controller. A fix there reaches design documents too.
- Without the icon atlas, native icons are several Frames each. Screens with many icons and several device frames
  pass the compiler's 150-GuiObject warning (the HUD demo 219, the shop demo 408). They grade A 90, with no room for
  another warning until the atlas is recorded.
- Studio behaviour is unverified: views, modes, states and actions run on a Lune mock of the engine, and the preview
  is an approximation. `docs/VERIFY-ON-DESKTOP.md` lists the checks.
- If Roblox StyleSheets are verified later, a compile option could emit them in place of the baked colour sets.
  That would be a new ADR.
