# 9-Slice Image Skinning, Responsive Targets & UX QA

## 9-Slice Image Skinning (ForgeGUI PNG Import Pattern)

When combining Studio-uploaded PNG frames/buttons (for example assets exported from ForgeGUI and uploaded via Creator Store / `rbxassetid://`) with native RGblox `.model.json` layouts, attach `nineSlice` on `panel`, `button`, or `image`:

```json
{
  "kind": "panel",
  "name": "BeveledCard",
  "pos": [0.5, 0.5],
  "size": [0.65, 0.7],
  "anchor": [0.5, 0.5],
  "aspectRatio": 1.45,
  "minSize": [320, 220],
  "maxSize": [960, 660],
  "nineSlice": {
    "image": "rbxassetid://1234567890",
    "sliceCenter": [24, 24, 232, 232],
    "sliceScale": 0.5
  }
}
```

## Multi-Viewport Targets Checked by `gui_build`

| Viewport | Resolution | Requirement |
| --- | --- | --- |
| `phone` | `844 x 390` | Minimum interactive button >= `28px` |
| `tablet` | `1024 x 768` | Aspect constraints keep panels framed |
| `desktop` | `1920 x 1080` | `UITextSizeConstraint` + `UISizeConstraint` prevent bloat |

## QA Issue Codes & Remedies (`mode: "inspect"`)

| Code | Severity | Meaning & Fix |
| --- | --- | --- |
| `emoji-text` | error | Emoji or pictographic symbol (star, heart, check) in `Text`, `PlaceholderText` or a name; write words or use an icon. `write: true` is refused |
| `pixel-size-root` | error | Top-level container uses pure pixel `Offset`; switch to scale `UDim2` |
| `nine-slice-missing-center` | error | `ScaleType = Slice` missing `SliceCenter` `Rect`; set `sliceCenter` |
| `reset-on-spawn-hud` | warning | `ResetOnSpawn = true` resets state on death; set `false` |
| `zindex-conflict` | warning | `ZIndexBehavior = Global` (or unset with siblings); set `"Sibling"` |
| `missing-aspect-constraint` | warning | Large container or `ViewportFrame` lacks aspect/size constraint |
| `missing-text-constraint` | warning | `TextScaled = true` lacks `UITextSizeConstraint` |
| `unsafe-top-bar` | warning | `IgnoreGuiInset = true` with `posY < 0.08`; respect `CoreUISafeInsets` |
| `tiny-touch-target` | warning | Button < `28px` on phone (`844x390`); increase scale/min size |
| `scroll-missing-auto-canvas` | warning | `ScrollingFrame` with layout lacks `AutomaticCanvasSize` |
| `unselectable-button` | warning | `Selectable = false` breaks gamepad navigation; set `true` |
| `low-contrast-text` | warning | Opaque text element WCAG contrast < `3.0:1`; use high-contrast text color |
| `high-gui-count` | warning | `> 150` GuiObjects on screen at once (a design screen's device frames count one at a time); paginate lists or reuse pooled slots (native icons count; atlas icons are one each) |
| `unknown-icon` | warning | `icon` names no RGblox icon; the message suggests the closest name, the icon is left out |
| `icon-atlas-missing` | warning | Content icons drawn as flat native shapes (no uploaded atlas holds them, or its PNG changed after upload); render and upload the atlas (`references/icons.md`). One per screen |
| `placeholder-copy` | warning | Filler text: lorem ipsum, John Doe, Acme, "placeholder", a leading TODO or FIXME, a bare "Label"/"Button", "Item 1". Write the game's own words |
| `font-overload` | warning | More than three font families on one screen; keep the theme's display and body fonts (`font: "display"` or `"body"` on a node). One per screen |
| `radius-nesting` | warning | Rounded children whose corner radius is not smaller than their rounded parent's (one warning per parent, naming them; pills are skipped); use the parent's radius minus the gap between them |
| `gui-default-style` | warning | Visible nodes left in Roblox's unstyled defaults: the grey `163,162,165` fill or no font (legacy) on shown text. Give them theme colours and fonts (ADR-041). One per screen |
| `gui-flat-surfaces` | warning | Six or more visible fills all within 4% brightness: panels, cards and buttons do not separate. Layer background, surface, raised card and accent (ADR-041). One per screen |
| `text-glyph-button` | warning | A button's own text or `Label` is only a typed symbol (`X`, `+`, `>`, `?`, `...`); use `icon:` instead (the message names one), with a word where the action needs it |

Scoring: starts at `100`, minus `15` per `error` and `5` per `warning`. Target `grade: "A"` (`>= 90`).
