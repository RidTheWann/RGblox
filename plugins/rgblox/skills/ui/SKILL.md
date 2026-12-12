---
name: ui
description: Use whenever you create, change or review Roblox game UI, including small edits to an existing menu script - HUDs, main and pause menus, shops, inventories, gachas, battle passes, settings, game icons or an icon atlas, gamepad navigation, restyles (pixel-art, chunky, sticker), brand colours and fonts, or menus that look generic or AI-made. It runs RGblox's `gui_build` (10 themes, 10 styles, 12 palettes or one from the game's colours, 17 screen templates, 246 original icons drawn natively or as one uploaded 3D atlas, 9-slice, UI juice, a Luau tween controller with modal and gamepad focus, `.model.json` or `--!strict` Luau) and a 21-rule WCAG + viewport + anti-slop UX QA graded A-F, no emoji. Not for a whole interface planned with its assets and checked against a reference (`rgblox:game-ui-pipeline`), 3D models (`rgblox:modeling-3d`), world lighting (`rgblox:world-lighting`), UI sounds (`rgblox:sfx`), Studio plugin widgets, animation, particle VFX (`rgblox:animation`, `rgblox:vfx`), or non-UI gameplay logic.
allowed-tools: mcp__plugin_rgblox_rgblox__gui_build mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__studio_diff Read Glob
---

# Game UI (ForgeGUI-Inspired Native Engine)

Check UI APIs with `rgblox:luau-core`; UI APIs (layouts, styling, text, input) change often.

## ForgeGUI-Style Base-Frame Workflow

1. **Adapt to project structure (`project_inspect`)**: keep `format: "auto"` (or explicit `"luau"` / `"model.json"`). `auto` writes `.model.json` in native and Rojo projects (in native mode `/rgblox:push` carries it, no Rojo needed) and a `--!strict` Luau builder in Script Sync projects.
2. **Lock 1 theme** (`gui_build` with `mode: "presets"`): pick one theme (`glam`, `cozy`, `simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`), then make it the game's own: `palette_from` with one to three of the game's colours (or a curated `palette`), a `style` that fits the genre (`chunky` simulators, `sticker` party games, `pixel` retro, `tactical` shooters, `soft` cozy games), and `tokens` last (`references/themes-and-components.md`). Reuse the same theme object on every screen so all menus share one visual identity.
3. **Generate native vector kits + layered UI juice** (`gui_build` with `mode: "build"`):
   - Use any of **17 screen templates** (`hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`, `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`, `main-menu`, `pause`, `results`, `codes`, `rebirth`) or custom node trees (`references/themes-and-components.md`). Fill them with the game's own title, items, stats and copy.
   - The style draws the depth: gloss, a bevel lip, glow, sticker rims, chunky outlines with drop shadows, soft shadows, a tactical rail, pixel steps or an ornate border (`UIShadow`, never a layout slot). Nested corners shrink inside their parent, and text colours are picked for WCAG contrast.
   - Optionally enable `emit_controller: true` to emit a `--!strict` Luau `LocalScript`: hover and press tweens, `Toggle_` buttons, an optional `ClickSound`, and modal handling for every root panel that holds a `CloseButton` (a backdrop that takes clicks and taps, `Escape`/`ButtonB` close only the topmost modal through `ContextActionService`, gamepad focus kept inside and handed back, `CanvasGroup` fades). Menus take gamepad focus on start, HUDs never. It sends nothing to the server: purchases and settings the server keeps need your own `RemoteEvent`.
4. **Icons** (`references/icons.md`): set `icon` on `button`, `currency`, `bar`, `toast`, `slot` and grid `items`, or add a `kind: "icon"` node. Without an uploaded atlas, icons are flat native shapes and content icons raise one `icon-atlas-missing` warning. For the 3D look (the default finish: thick, lit from the top left, glints; `icon_finish` picks another, such as `render` for studio-lit 3D renders with no outline; `icon_ink`, `icon_colors` or the style spec's `icon_palette` set its colours), render the atlas (`mode: "icons"`, `write: true`), have the owner upload `assets/ui/icons/icons.png` once with Roblox's `upload_image` (a permanent asset), then record its id (`mode: "icons"`, `atlas_image`, `write: true`); builds then use atlas cells.
5. **Optional 9-Slice Image Skinning**: when importing raster artwork (e.g., from ForgeGUI), set `nineSlice: { image, sliceCenter, sliceScale }` so `ScaleType = Slice` keeps beveled corners crisp (`references/nine-slice-and-qa.md`).
6. **Dry-run UX QA Gate (`write: false`)**:
   - Require `score >= 90` (`grade: "A"`), `0` errors (`pixel-size-root`, `nine-slice-missing-center`, `emoji-text`), zero WCAG `low-contrast-text` issues, no `unknown-icon` (fix the name it suggests), and phone targets `>= 28px`. `icon-atlas-missing` stays until the atlas is uploaded.
   - Clear every anti-slop warning: `placeholder-copy` (write the game's own words), `text-glyph-button` (use `icon`), `font-overload` (`font: "display"` or `"body"`), `radius-nesting`, `gui-default-style` and `gui-flat-surfaces`. One warning
     grades B (ADR-041); `icon-atlas-missing`, the pending upload, is listed but costs nothing.
   - A dry run returns the grade, QA issues and counts, not the compiled tree (a Luau dry run also reports `luau_lines`); `write: true` writes every part.
7. **Write, push & check visually**:
   - Before calling a screen done or pushing it, ask the `rgblox:ui-critic` agent, then `rgblox:qa-judge` with its
     report; fix and repeat while the judge says BLOCKED.
   - Call `gui_build` with `write: true` (`.model.json` or `--!strict` Luau builder) + `screen_capture` playtest verification.
   - Report only what was proven: a written screen with a clean dry run is implemented, not tested; it is tested once a playtest that clicks through it passes (`verify_playtest`, `rgblox:playtest-qa`), and verified only when the owner has seen it in Studio on their devices and accepted it.

## Non-Negotiable Rules

- No emoji or pictographic symbols (stars, hearts, checks, crosses) in text, placeholders or instance names: write words, or use an icon. `gui_build` reports `emoji-text` as an error and refuses to write.
- No text glyphs as icons ("X", "+", "<", "?"): use `icon`. Pair icons with a word for actions, except universal ones (close, back, settings, play, sound).
- No filler copy (lorem ipsum, "Item 1", a bare "Label"): write the game's own words. Two fonts per screen: the theme's display font for titles and its body font for text (`font: "display"` / `"body"`).
- Colours come from the game: `palette_from` its own colours or a curated `palette`; never fall back to an indigo or violet accent, and keep success, warning and danger semantic.
- Never upload anything yourself unprompted: the atlas upload is the owner's call (permanent asset, threat model T7).
- Scale `UDim2` (`Size`/`Position`) + constraints (`UIAspectRatioConstraint`, `UISizeConstraint`, `UITextSizeConstraint`), never pure pixel roots.
- `ResetOnSpawn = false` and `ZIndexBehavior = Sibling` on `ScreenGui`; respect `CoreUISafeInsets` (`ScreenInsets`).
- Minimum touch target `>= 28px` on phone (`844x390`); keep `Selectable = true` on buttons for gamepad navigation.
- UI shows server state only; validate purchases/rewards on the server via `RemoteEvent`.
- Filter all player-authored text via Roblox `TextService`.
