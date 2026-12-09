# Research: Figma-style design documents for Roblox GUI (2026-12-09)

Owner request: a design-document workflow for Roblox GUI and HUD with variables and modes, styles, components with
properties, variants and states, auto layout, constraints and prototype actions. It also needs an offline canvas
preview, QA rules in the existing grade, a starter library and three demos. The constraints: no new MCP tool, no
runtime dependency, no network, and existing templates byte-identical. Decision: ADR-037.

## What a Figma-style document holds, and the Roblox equivalent

| Concept | In a design tool | In Roblox (what RGblox compiles to) |
| --- | --- | --- |
| Variables | named values in collections, aliases between them | resolved at compile time; colours that change by mode are also kept as attributes |
| Modes | one value per mode per variable (light/dark, brands) | each mode baked; colour-only modes switched by the controller at run time |
| Tiers | primitive to semantic to component tokens | a check that a lower tier never aliases a higher one |
| Text and effect styles | type scale, shadows, glows | font and TextSize; `UIShadow` (already emitted by the style system) |
| Components | properties (variant, boolean, text, instance swap), variants, interactive states | expanded at compile time; hover, pressed and focused play through attributes and TweenService |
| Auto layout | direction, gap, padding, alignment, hug/fill, wrap | `UIListLayout` (Padding, HorizontalFlex/VerticalFlex, Wraps), `UIPadding`, `UIFlexItem` (FlexMode Fill), AutomaticSize |
| Constraints | left/right/center/both/scale | AnchorPoint plus UDim2 scale and offset |
| Frames per device | breakpoints | one layer per frame, shown by device class (viewport width) |
| Prototype | on click: open, close, navigate, set mode | `RGbloxAction` attributes run by the controller |

A `UIListLayout` places every child of its parent. A design node that mixes a layout with freely placed children
therefore compiles to a `Flow` frame that holds the layout, with the free children beside it.

## Options considered

1. **Read or write a design tool's files or API.** Rejected: the owner excluded it, and it needs the network and
   vendor formats.
2. **Roblox StyleSheets** (StyleRule and token attributes) for the modes. Rejected for now. This project has not
   checked in Studio how token changes and transitions behave at run time, and baked values work on every client
   today. Revisit when `docs/VERIFY-ON-DESKTOP.md` has results.
3. **A JSON document compiled by the existing GUI compiler** (chosen). The resolver expands the document into the
   `GuiBlueprint` that `compileGui` already turns into a model, a Luau builder and a controller. The compiler's QA
   grades the result. One layout engine (`gui-design-layout.ts`) serves both the QA and the preview, so they cannot
   disagree.

## Measurements

- **Token cost** (`scripts/token-bench.mjs`, task `design`): validate, compile dry run, then write costs 3 calls,
  257 B written and 2,095 B read. The document is never sent. For comparison, a hand-written blueprint sent twice
  (`custom-gui`) costs 1,769 B written and 38,463 B read. Fixed context after the change: tools 29,054 B against the
  29,446 B budget.
- **Object counts** (GuiObjects per frame, no icon atlas):

  | Frame | GuiObjects |
  | --- | --- |
  | action HUD, desktop | 119 |
  | action HUD, phone | 100 |
  | shop, desktop | 110 |
  | shop, phone | 107 |
  | inventory, desktop | 81 |
  | inventory, phone | 77 |
  | purchase overlay | 33 |
  | main menu, desktop | 26 |
  | main menu, phone | 16 |
  | settings, desktop | 43 |
  | settings, phone | 39 |

  A screen holds all its frames, so the HUD (219) and the shop (408) pass the compiler's 150-per-screen warning.
  The cause is native icons, drawn as several Frames each. With the icon atlas uploaded, each icon is one
  ImageLabel.
- **Grades** (every mode, every device class served, and text 35% longer):

  | Document | Grade |
  | --- | --- |
  | library | A 95 |
  | action HUD | A 90 (icon-atlas-missing, high-gui-count) |
  | shop and inventory | A 90 (icon-atlas-missing, high-gui-count) |
  | main menu and settings | A 95 (icon-atlas-missing) |

## Review loop

Each demo was rendered with `scripts/design-review.mjs` (Playwright screenshots of the preview, per mode) and looked
at before and after each fix. Problems found this way and fixed:

- the toast overlapped the player card and the objective card at tablet size;
- two fill buttons in a row did not share their row (the minimum width counted as fixed space);
- a wrapping item grid measured one line high and spilled out of its window;
- the phone XP bar reached into the thumbstick area.

Contact sheets (preview approximations, not Roblox renders):

- Action HUD in `scifi`, before and after the toast and XP-bar fixes:
  [before](../evidence/2026-12-09-design-hud-before.png), [after](../evidence/2026-12-09-design-hud-after.png).
- Main menu and settings restyled by modes alone: [dark](../evidence/2026-12-09-design-menu-dark.png),
  [light](../evidence/2026-12-09-design-menu-light.png), [fantasy](../evidence/2026-12-09-design-menu-fantasy.png).

## Not verified

The runtime (views by device, mode switches, states, actions, overlays) runs on a Lune mock of the engine
(`tests/fixtures/mock-roblox/design-scenarios.luau`), not in Studio. The preview approximates Roblox text widths with
browser fonts.
