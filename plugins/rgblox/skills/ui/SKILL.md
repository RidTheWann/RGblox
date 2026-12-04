---
name: ui
description: Build Roblox game UI from the RGblox folder - ForgeGUI-inspired themed kits via `gui_build` (10 themes incl. glam/cozy, 12 viral screen templates incl. gacha-summon/battle-pass/combat-hud/character-loadout, layered UI juice, 9-slice, Luau tween controller, `.model.json` or `--!strict` Luau output, 13-rule WCAG + viewport UX QA A-F, no emoji). Use when creating or fixing HUDs, shops, gachas, battle passes, inventories, or other GUI. Not for 3D asset modeling (`rgblox:modeling-3d`), multi-zone world/lighting composition (`rgblox:world-lighting`), Studio plugin widgets, character animation or particle VFX (`rgblox:animation`, `rgblox:vfx`), or non-UI gameplay logic.
allowed-tools: mcp__plugin_rgblox_rgblox__gui_build mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__studio_diff Read Glob
---

# Game UI (ForgeGUI-Inspired Native Engine)

Check UI APIs with `rgblox:luau-core`; UI APIs (layouts, styling, text, input) change often.

## ForgeGUI-Style Base-Frame Workflow

1. **Adapt to project structure (`project_inspect`)**: keep `format: "auto"` (or explicit `"luau"` / `"model.json"`). Use Rojo `.model.json` workflows only when the project uses Rojo; code-first / Script Sync projects work seamlessly via `--!strict` Luau builders (`format: "luau"`).
2. **Lock 1 Base-Frame theme** (`gui_build` with `mode: "presets"`): pick one theme (`glam`, `cozy`, `simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`) or inherit `{ "base": "glam", "tokens": { "accent": "#..." } }` and reuse it across every screen so all menus share one visual identity.
3. **Generate native vector kits + layered UI juice** (`gui_build` with `mode: "build"`):
   - Use any of **12 viral screen templates** (`hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`, `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`) or custom node trees (`references/themes-and-components.md`).
   - Glossy/bevel themes automatically add layered top specular highlights (`TopGloss`), vertical gradients, and high-contrast WCAG text selection.
   - Optionally enable `emit_controller: true` to emit a `--!strict` Luau `LocalScript` wired to `TweenService` (hover bounce + tilt, `CanvasGroup` fade), `UserInputService` (`Escape`/`ButtonB` close), `GuiService.SelectedObject` (gamepad), optional `ClickSound`, and server-authoritative `RemoteEvent` hooks.
4. **Optional 9-Slice Image Skinning**: when importing raster artwork (e.g., from ForgeGUI), set `nineSlice: { image, sliceCenter, sliceScale }` so `ScaleType = Slice` keeps beveled corners crisp (`references/nine-slice-and-qa.md`).
5. **Dry-run UX QA Gate (`write: false`)**:
   - Require `score >= 90` (`grade: "A"`), `0` errors (`pixel-size-root`, `nine-slice-missing-center`, `emoji-text`), zero WCAG `low-contrast-text` issues, and phone targets `>= 28px`.
6. **Write, push & check visually**:
   - Call `gui_build` with `write: true` (`.model.json` or `--!strict` Luau builder) + `screen_capture` playtest verification.

## Non-Negotiable Rules

- No emoji or pictographic symbols (stars, hearts, checks, crosses) in text, placeholders or instance names: write words, or use an icon. `gui_build` reports `emoji-text` as an error and refuses to write.
- Scale `UDim2` (`Size`/`Position`) + constraints (`UIAspectRatioConstraint`, `UISizeConstraint`, `UITextSizeConstraint`), never pure pixel roots.
- `ResetOnSpawn = false` and `ZIndexBehavior = Sibling` on `ScreenGui`; respect `CoreUISafeInsets` (`ScreenInsets`).
- Minimum touch target `>= 28px` on phone (`844x390`); keep `Selectable = true` on buttons for gamepad navigation.
- UI shows server state only; validate purchases/rewards on the server via `RemoteEvent`.
- Filter all player-authored text via Roblox `TextService`.
