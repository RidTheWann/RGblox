# ADR-008: ForgeGUI-Inspired Native GUI Engine (`gui_build`) & UX QA

- Date: 2026-12-02
- Status: accepted; extended by ADR-009 (2026-12-02: `glam` and `cozy` themes, four screen kits, contrast rule, Luau
  output); sequence and enum output fixed by ADR-011; amended by ADR-013 (2026-12-04: no-emoji rule, original icons
  and `mode: "icons"`, styles, palettes, retuned themes, more screens, lean dry-run output)

## Context

An audit of **ForgeGUI** (AI-powered game UI generator for Roblox/Unity/Unreal) showed clear strengths and structural weaknesses:

- **Strengths worth adopting**:
  1. **Base-Frame & Duplicate workflow**: establish one visual theme (colors, strokes, corners, gradients, typography, button styling, rarity accents) and reuse it consistently across every screen (`HUD`, `Shop`, `Inventory`, `Settings`, `Dialog`, `QuestLog`, `Leaderboard`, `DailyReward`).
  2. **Modular component vocabulary**: headers with close buttons, currency pills, progress bars, rarity-coded item slots, scrollable grids, tab bars, toggles, sliders, and toast notifications.
  3. **9-Slice scaling support**: `ScaleType = Slice` + `SliceCenter` (`Rect`) + `SliceScale` for clean imported image borders across aspect ratios.
  4. **Interactive `TweenService` Luau wiring**: hover/press feedback and modal open/close transitions.
- **Limitations RGblox must avoid**:
  1. **Raster-only dependence**: flat PNG exports require Roblox moderation delays, Creator Store asset uploads, and Studio HTTP permissions (`Allow HTTP Requests`), and blur or stretch on high-DPI / mobile displays unless manually sliced.
  2. **Manual layout & constraint repair**: users must hand-fix `ZIndex`, `UIAspectRatioConstraint`, `UITextSizeConstraint`, safe-area top bar insets, touch targets, and gamepad focus after import.
  3. **Disjointed Luau snippets**: generated UI lacks controller-safe `CanvasGroup` transitions or server-authoritative `RemoteEvent` hooks.

## Decision

1. **Vector-first native compilation (`packages/mcp-server/src/core/gui.ts`) with optional 9-slice skinning**:
   - Export **pure Rojo `.model.json` GUI hierarchies** (`ScreenGui`, `CanvasGroup`, `ScrollingFrame`, `Frame`, `TextLabel`, `TextButton`, `TextBox`, `ImageLabel`, `ImageButton`, `ViewportFrame`, `UICorner`, `UIStroke`, `UIGradient`, `UIPadding`, `UIListLayout`, `UIGridLayout`, `UIAspectRatioConstraint`, `UISizeConstraint`, `UITextSizeConstraint`, `UIScale`).
   - Support optional `nineSlice: { image, sliceCenter, sliceScale }` so imported ForgeGUI PNG frames integrate seamlessly using existing `Rect` codecs (`payloads.ts` / `values.ts`).
2. **Design System & Screen Kits**:
   - Provide **8 Base-Frame themes** (`simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`) with `{ base, tokens }` inheritance.
   - Provide **8 ready-to-use screen templates** (`hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`) and **18 node kinds**.
   - Provide optional `--!strict` Luau controller generation (`emit_controller: true`) wiring `TweenService`, `UIScale`, `CanvasGroup.GroupTransparency`, toggle switching, close handlers, and gamepad `GuiService.SelectedObject` focus.
3. **Automated Multi-Viewport UX & Spatial QA (`analyzeGui`)**:
   - Check 11 rules (`reset-on-spawn-hud`, `zindex-conflict`, `pixel-size-root`, `missing-aspect-constraint`, `missing-text-constraint`, `unsafe-top-bar`, `tiny-touch-target`, `nine-slice-missing-center`, `scroll-missing-auto-canvas`, `unselectable-button`, `high-gui-count`), compute Phone (`844x390`), Tablet (`1024x768`), Desktop (`1920x1080`) button sizes, and output score (`0-100`) + grade (`A-F`).
4. **Expanded Property Sync & MCP Surface (`gui_build`, tool #17)**:
   - Extend `CURATED_PROPS` with `ScrollingFrame`, `CanvasGroup`, `ViewportFrame`, `UIScale`, `UIFlexItem`, `UIPageLayout`, `SliceCenter`/`SliceScale` on `ImageLabel`/`ImageButton`, and safe-area properties on `ScreenGui`.
   - Register `gui_build` (dry-run by default; `build`, `inspect`, `presets` modes) alongside subagent `ui-designer` and enriched `ui` skill references. Raises tool ceiling note cleanly from 16 to 17 tools.

## Consequences

- Every ForgeGUI-style workflow runs locally, deterministically, and without external HTTP/cloud credit lock-in, while staying fully compatible with optional imported 9-slice `rbxassetid://` art.
- Owner report R1 showed generated GUI rendering in a Roblox session of the owner's game (`verified-in-studio` by owner report, `docs/CAPABILITIES.md`). Phone and tablet layouts, `TextService` filtering and the icons, styles and screens of ADR-013 remain `unverified` until exercised on Desktop (`docs/VERIFY-ON-DESKTOP.md` steps 12 and 15-17).
