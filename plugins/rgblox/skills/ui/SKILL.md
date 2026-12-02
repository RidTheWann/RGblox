---
name: ui
description: Build Roblox game UI from the RGblox folder - ForgeGUI-inspired themed kits via `gui_build` (8 themes, 8 screen templates, 9-slice support, Luau TweenService controllers, UX QA scoring A-F), scale-based layout, safe areas, mouse/touch/gamepad input, and screenshot verification. Use when creating or fixing HUDs, shops, inventories, settings, dialogs, or other GUI. Not for 3D world building (`rgblox:modeling-3d`), Studio plugin widgets, or non-UI gameplay logic.
allowed-tools: mcp__plugin_rgblox_rgblox__gui_build mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__studio_diff Read Glob
---

# Game UI (ForgeGUI-Inspired Native Engine)

Check UI APIs with `rgblox:luau-core`; UI APIs (layouts, styling, text, input) change often.

## ForgeGUI-Style Base-Frame Workflow

1. **Lock 1 Base-Frame theme** (`gui_build` with `mode: "presets"`): pick one theme (`simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`) or inherit `{ "base": "cyberpunk", "tokens": { "accent": "#..." } }` and reuse it across every screen so Shop, Inventory, HUD, Settings, and Dialog share one visual kit.
2. **Generate native vector kits or custom blueprints** (`gui_build` with `mode: "build"`):
   - Use preset `template` kits (`hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`) or custom node trees (`references/themes-and-components.md`).
   - Optionally enable `emit_controller: true` to emit a `--!strict` Luau `LocalScript` wired to `TweenService` (hover/press `UIScale`, `CanvasGroup` fade), `GuiService.SelectedObject` (gamepad), and server-authoritative `RemoteEvent` hooks.
3. **Optional 9-Slice Image Skinning**: when importing raster artwork (e.g., from ForgeGUI), set `nineSlice: { image, sliceCenter, sliceScale }` so `ScaleType = Slice` keeps beveled corners crisp (`references/nine-slice-and-qa.md`).
4. **Dry-run UX QA Gate (`write: false`)**:
   - Require `score >= 90` (`grade: "A"`), `0` errors (`pixel-size-root`, `nine-slice-missing-center`), and zero warnings on phone (`844x390`), tablet (`1024x768`), and desktop (`1920x1080`).
5. **Write, push & check visually**:
   - Call `gui_build` with `write: true` (and `mode: "inspect"` for hand-edited `.model.json`).
   - Run `/rgblox:push` (or `/push`) once approved, then verify with `screen_capture` in playtest.

## Non-Negotiable Rules

- Scale `UDim2` (`Size`/`Position`) + constraints (`UIAspectRatioConstraint`, `UISizeConstraint`, `UITextSizeConstraint`), never pure pixel roots.
- `ResetOnSpawn = false` and `ZIndexBehavior = Sibling` on `ScreenGui`; respect `CoreUISafeInsets` (`ScreenInsets`).
- Minimum touch target `>= 28px` on phone (`844x390`); keep `Selectable = true` on buttons for gamepad navigation.
- UI shows server state only; validate purchases/rewards on the server via `RemoteEvent`.
- Filter all player-authored text via Roblox `TextService`.
