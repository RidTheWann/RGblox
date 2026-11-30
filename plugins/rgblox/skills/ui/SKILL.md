---
name: ui
description: Build Roblox game UI from the RGblox folder - ScreenGui structure as JSON models or code-built UI, scale-based layout, safe areas, input across mouse/touch/gamepad, and checking it with screenshots in play mode. Use when creating or fixing HUDs, menus, shops or other GUI. Not for 3D world building, Studio plugin widgets, or non-UI gameplay logic.
---

# Game UI

Check UI APIs with the API-currency protocol (`rgblox:luau-core`); UI APIs (layouts, styling, text, input) change often.

## Where UI lives

- **Code-built UI** (recommended for dynamic UI): a client module creates instances under the player's `PlayerGui`.
  Easy to diff, test and review in the folder.
- **Declarative UI** (static layouts): `*.model.json` under a mapped folder, e.g. `src/gui/MainHud.model.json` mapped
  to `StarterGui`. RGblox pushes its curated properties (Size, Position, AnchorPoint, colors, Text, Image...); set
  anything else in code.
- UI made in Studio's editor: `/rgblox:pull` with `scope: "all"` captures curated properties; review the JSON.

## Rules

- Size and position with **scale** (`UDim2.fromScale`) plus constraints (`UIAspectRatioConstraint`,
  `UISizeConstraint`), not fixed pixels. Test at phone, tablet and desktop sizes.
- Respect safe areas on mobile (`ScreenGui.ScreenInsets`, the top bar); do not put buttons under the notch.
- Every action reachable by mouse, touch **and** gamepad; set selection behaviour for gamepad navigation.
- `ResetOnSpawn = false` for persistent HUDs so state is not lost on respawn.
- UI shows server state; it never decides outcomes (purchases, rewards). Send intents through validated remotes.
- Text: use `TextScaled` sparingly with `UITextSizeConstraint`; leave room for localization (longer strings).
- Never display other players' unfiltered text; use Roblox's text filtering for user-generated text.

## Checking

Push, start a playtest, take `screen_capture` screenshots (via a `screenshot` step in a scenario or the playtester
agent) and look at them. Report layout problems with the screenshot path.
