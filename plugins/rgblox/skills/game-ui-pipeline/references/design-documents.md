# Design documents: `gui_build` `mode: "design"`

A design document is one JSON file per interface, `<name>.design.json`, written the way a Figma-style design tool
holds a design: variables with modes, text and effect styles, components with variants and states, auto layout,
constraints, frames per device, and prototype actions. `gui_build` validates it, previews it offline, and compiles it
to the same native GUI and controller as every other screen (ADR-037). Nothing is read from or sent to any design
tool.

Use a design document for a whole interface that must stay consistent and restyle cleanly: several screens, a phone
and a desktop layout, a light and a dark mode, or a second theme. For one screen from a kit, a `template` is faster
(`rgblox:ui`).

## Start from the shipped files

`${CLAUDE_PLUGIN_ROOT}/skills/game-ui-pipeline/assets/design/` holds four documents. Copy the ones you need into the
project (for example into `design/`); a document reads its libraries relative to itself.

| File | What it shows |
| --- | --- |
| `library.design.json` | the starter library: primitive, brand, semantic and component collections, six text styles, three effect styles, motion, and 15 components (Button, IconButton, CurrencyPill, ProgressBar, Tab, TabBar, Toggle, Slider, ItemSlot, ListRow, Badge, Tooltip, Toast, ModalBody, ModalShell) |
| `action-hud.design.json` | a HUD with a desktop and a phone frame, a local Ability component, scifi and cyberpunk modes |
| `shop-inventory.design.json` | two views (shop, inventory), a frame per device each, a purchase overlay and a gamepad path |
| `main-menu-settings.design.json` | a menu and settings; dark and light switch while the game runs, fantasy is a second build |

## The document

```json
{
  "format": "rgblox-design/1",
  "name": "Main menu",
  "libraries": ["library.design.json"],
  "collections": { "pick": { "tier": "component", "modes": ["dark", "light"], "variables": { "...": {} } } },
  "modes": { "dark": { "theme": "minimal-dark", "brand": "minimal-dark", "ui": "theme" }, "light": { "...": "..." } },
  "textStyles": {}, "effectStyles": {}, "spacing": [], "radii": [], "motion": {},
  "components": {},
  "pages": [{ "name": "Menu", "frames": [] }]
}
```

Every part but `format`, `name` and `pages` is optional; a library supplies the rest.

### Variables and modes

- A collection has a `tier` (`primitive`, `semantic`, `component`), optional `modes`, and `variables` of type
  `color`, `number`, `string` or `boolean`, each with one `value` or per-mode `values`.
- An alias is `{collection.variable}`. A lower tier never reads a higher one (a primitive cannot alias a semantic
  colour), and cycles are refused.
- Three collections are built in: `theme` (its modes are the 10 `gui_build` themes), `style` and `palette`. Their
  variables are the theme tokens (`bg`, `surface`, `surface-alt`, `text`, `text-muted`, `line`, `accent`, `focus`,
  `success`, `warning`, `danger`, ...); `inspect` lists them for a frame.
- `modes` (document modes) pick one mode per collection: `{ "light": { "theme": "minimal-dark", "ui": "light" } }`.
  The first is the default.
- Colours, sizes, radii and spacing may all be variables: `"radius": "{brand.radius-m}"`.

### Styles and scales

`textStyles` (`font`: `display` or `body`, `size`), `effectStyles` (`kind`: `elevation` or `glow`, `color`,
`transparency`, `blur`, `offset`), `spacing` and `radii` (the scales the QA checks against), and `motion` (`seconds`,
`easing`, a Roblox `EasingStyle` name; `default` drives the state tweens).

### Nodes

Types: `frame` (no fill), `surface`, `button`, `text`, `icon`, `image`, `input`, `scroll`, `instance`. Fields:

- size: `w` and `h` are a number, `"hug"` (fit the content: AutomaticSize) or `"fill"` (share the parent's free
  space: UIFlexItem Fill); `minW`, `maxW`, `minH`, `maxH`.
- place: `x`, `y`, or `right` and `bottom` from those edges; `constraints` `{ "h": left|right|center|both|scale,
  "v": top|bottom|center|both|scale }`. Leave `x` out with `h: center` to centre it.
- auto layout: `layout` `{ dir: row|column, gap, padding (one number or [top, right, bottom, left]), align:
  start|center|end|space-between, cross: start|center|end, wrap }`, compiled to UIListLayout, UIPadding and
  UIFlexItem. A child with `absolute: true` is placed freely inside a layout parent.
- look: `fill`, `fillAlpha`, `radius`, `stroke` `{ color, width, alpha }`, `effect`, `clip`.
- text: `text`, `textStyle`, `textColor`, `textAlign`, `wrap`. Icons: `icon` (an RGblox icon name) and `iconColor`.
- behaviour: `visible`, `action`, `state` (`disabled` or `selected`, on instances).

Every colour is a variable. A raw value such as `"#FFFFFF"` is allowed but reported (`design-raw-value`).

### Components and instances

```json
"Chip": {
  "props": { "label": { "type": "text", "default": "Chip" }, "tone": { "type": "variant", "options": ["calm", "loud"], "default": "calm" } },
  "root": { "id": "chip", "type": "button", "w": "hug", "h": 32, "text": "@label", "...": "..." },
  "variants": [{ "when": { "tone": "loud" }, "set": { "root": { "fill": "{ui.accent}" } } }],
  "states": { "hover": { "root": {} }, "pressed": { "root": {} }, "focused": { "root": {} }, "disabled": { "root": {} } }
}
```

- Property types: `variant` (with `options`), `boolean`, `text`, `icon`, `instance` (swap in another component).
  `@name` reads a property anywhere in the component.
- `variants` apply `set` (keyed by node id inside the component, `root` for the root) when every `when` matches.
- `states`: `hover`, `pressed` and `focused` play at run time on the root; `disabled` and `selected` are baked into an
  instance that sets `state`. A button or input component needs all four of hover, pressed, focused and disabled.
- An instance: `{ "id": "buy", "type": "instance", "component": "Button", "props": { "label": "Buy" },
  "overrides": { "label": { "textColor": "{ui.text}" } } }`, plus its own place and size. Nodes inside it get ids
  `buy/<inner id>`.

### Frames

`{ id, name, screen, view, role: hud|menu|overlay, serves: [phone, tablet, desktop], size, displayOrder, fill,
layout, children }`.

- Frames with the same `screen` compile into one ScreenGui; each frame is one full-screen layer in it.
- `view` groups frames (main, settings); `serves` says which device classes a frame is for (phone up to 900 px wide,
  tablet up to 1366, desktop above). The controller shows the frame for the current view and device.
- `overlay` frames start hidden. One that holds a button named `CloseButton` is a modal for the controller: backdrop,
  Escape and ButtonB close it, and gamepad focus stays inside it.
- Menus put the first button in gamepad focus; HUDs never do (it would take the thumbstick).

### Actions

`"action": { "do": "open", "target": "Purchase" }`: `open:<frame name>`, `close` (the modal holding the button),
`navigate:<view>`, `mode:<document mode>`. Buttons without an action are for game code to wire.

## Run time

The compiled ScreenGui carries attributes the controller reads: `RGbloxModes` (each runtime mode's colours),
`RGbloxMode`, `RGbloxView`, `RGbloxMotion`; nodes carry `RGbloxBind`, `RGbloxStates`, `RGbloxAction` and
`RGbloxDisabled`. Game code switches modes and views the same way the buttons do:

```luau
local Players = game:GetService("Players")
local screen = Players.LocalPlayer:WaitForChild("PlayerGui"):WaitForChild("MainMenu")
screen:SetAttribute("RGbloxMode", "light")
screen:SetAttribute("RGbloxView", "settings")
```

Only modes that change colours alone switch at run time. A mode that changes radii, sizes or fonts (another theme) is
compiled on its own with `design_mode`; the compile result names those modes.

## Workflow

1. `gui_build { mode: "design", file }` (validate): the grade per mode and screen, the first 12 issues, counts. Each
   frame is checked at every device it serves, and again with text 35% longer.
2. Fix with small edits to the file (your edit tool), never by resending the document; validate again.
3. `design_action: "preview", write: true` writes `<name>.preview.html`. Open it in any browser, offline: mode,
   frame and viewport pickers, a +35% text check, a contact sheet and an inspect panel. It approximates Roblox
   (browser fonts, estimated text widths); Studio decides.
4. `design_action: "inspect"`, `design_node: "<frame>"` or `"<frame>/<node id>"`: one frame or node with its
   resolved values, a page at a time.
5. `design_action: "compile"` dry run: grades, object counts, runtime modes and the files it would write. Then
   `write: true` (and `design_mode` for each separate build) writes `src/gui/<Screen>.model.json` (or a Luau builder
   with `format: "luau"`) and `src/client/<Screen>Controller.client.luau`. Push with `/rgblox:push`.

## QA

The 16 design rules add to the compiler's own GUI QA in one A-F grade: `design-raw-value`, `near-duplicate-token`,
`unused-token`, `one-off-component` (the same structure built three times by hand), `spacing-scale`, `radius-scale`
(on the scale, inner corners concentric), `text-style-count` (8 at most), `elevation-count` (4 at most), `contrast`
(WCAG AA per mode), `semantic-color` (a `danger` that is not red), `missing-states`, `primary-actions` (one per
frame), `hud-center` (the middle 30% of a HUD stays clear), `text-expansion` (fit at 100%, warn at 135%),
`motion-token` (0.05 to 0.6 s, a known easing) and `instance-budget` (150 GuiObjects per frame).

Native icons are several frames each, and `icon-atlas-missing` stays until the icon atlas is uploaded and recorded
(phase 2); it costs no grade. `high-gui-count` counts one device frame of a screen at a time (the controller shows one),
so a frame inside `instance-budget` keeps the screen under it too. Keep the rest of the screen clean so it grades A.

## Not covered

- Roblox's StyleSheet and its token references are not used: modes are baked, and colours change at run time through
  the attributes above.
- Text widths are estimates; check long strings and other languages in Studio.
- Everything at run time (views, modes, states, actions) is tested on a Lune mock of the engine, not yet in Studio.
