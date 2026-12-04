# ADR-009: Strictly Optional Rojo & Trending Worldwide 3D/GUI Kits

- Date: 2026-12-02
- Status: accepted; amended by ADR-011 (2026-12-03: Rojo-valid sequence and enum forms, and Luau builders rewritten so
  they parse, which none did before) and ADR-013 (2026-12-04: themes retuned, each with a style of its own; `TopGloss`
  only where the `gloss` token is on: the `glossy` style sets it, `bevel` no longer does)

## Context

Two product requirements drove this follow-up iteration:

1. **Rojo must be strictly optional and project-adaptive**: RGblox supports `native` (built-in Studio MCP push/pull), `script-sync` (Studio Script Sync `.luau` folders), and `rojo` (external Rojo projects). Foregrounding `.model.json` / Rojo everywhere alienates code-first or Script-Sync creators who never install or want Rojo.
2. **Worldwide trending 3D modeling & ForgeGUI / top-grossing Roblox UI/UX standards**: Analysis of 2025–2026 leading Roblox experiences (*Jujutsu Shenanigans*, *RIVALS*, *Fisch*, *The Mimic*, *Frontlines*, *Livetopia*, *Dress To Impress*, *Grow a Garden*, *Pet Sim 99*, *Anime Vanguards*) shows that standout games combine:
   - Stylized & atmospheric 3D kits: beveled cover/wedges, columns, stylized/sakura/pine trees, modular fences, practical light fixtures with volumetric beams, and careful Future-lighting shadow + neon bloom budgets.
   - Tactile, "juicy" multi-viewport UIs: glossy/beveled Base-Frame panels, specular top highlights, WCAG-compliant button contrast, 3D `ViewportFrame` showcases, Gacha/Summon banners, Battle Passes, Combat/Ability HUDs, and Character Loadouts.

## Decision

1. **Adaptive `--!strict` Luau Builder Compiler (`packages/mcp-server/src/core/luau-emit.ts`)**:
   - Implemented `emitLuauBuilder(root, headerComment?)` to compile any 3D or GUI hierarchy into a standalone `--!strict` Luau `ModuleScript` (`return function(parent: Instance?): Instance`) supporting `Vector3`, `Vector2`, `Color3`, `CFrame`, `UDim2`, `Rect`, `ColorSequence`, `NumberSequence`, `PhysicalProperties`, typed `Enum.<Type>.<Item>` mappings, and attributes.
   - Added `format: "auto" | "luau" | "model.json"` via `resolveAssetFormat`: automatically picks `"luau"` in `script-sync` projects, `"model.json"` for declarative RGblox native / Rojo projects, and allows explicit override anytime.
   - Updated tool descriptions, `rules/AGENTS.md`, skills, and agents so Rojo is only foregrounded when `project_inspect` detects `mode === "rojo"`.
2. **Trending 3D Engine Expansion (`packages/mcp-server/src/core/model3d.ts`)**:
   - Added **5 new primitives**: `wedge`, `pillar`, `tree`, `fence`, `light_fixture` (`13` node kinds total).
   - Added **8 style palettes** (`anime`, `horror`, `cozy`, `tactical`, `cyberpunk`, `simulator`, `glam`, `fantasy`) and **8 genre templates** (`horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`).
   - Added **2 Future-lighting/bloom QA checks**: `shadow-light-overload` (`> 6` shadow lights) and `excessive-neon-bloom` (`> 20` Neon parts).
3. **ForgeGUI + Top-Grossing UI Engine Expansion (`packages/mcp-server/src/core/gui.ts`)**:
   - Added `glam` & `cozy` themes (**10 themes** total) and layered `TopGloss` specular sheen highlights (`glossy` / `bevel` styles).
   - Added **4 viral screen kits**: `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout` (**12 templates** total, all Grade A across all 10 themes).
   - Added automatic WCAG luminance contrast selection (`contrastText`) plus **Rule #12 (`low-contrast-text`)** and enhanced the generated controller (`Escape`/`ButtonB` close, hover micro-tilt, click sound hook).

## Consequences

- Zero-Rojo users (native or Script Sync) can build both 3D worlds and complete GUIs cleanly as pure `--!strict` Luau or declarative `.model.json`, without changing external workflows.
- Adding typed Luau enums in `PROP_ENUM_MAP` keeps generated `--!strict` Luau builders aligned with `luau-lsp` analysis in CI.
