# ADR-007: Parametric 3D modeling engine, spatial QA, and extended 3D/PBR/VFX/Lighting sync

- Status: accepted (2026-12-02)
- Related: ADR-002, ADR-003, ADR-006
- Later: ADR-009 (13 node kinds, style palettes, genre templates, 2 lighting QA rules, Luau output) and ADR-010 (19
  node kinds, 12 QA rules) extended the engine; ADR-011 replaced its sequence and enum encoding with Rojo-valid forms.

## Context

Previously, RGblox's non-script support was limited to basic `BasePart`, `Part`, `Light`, `Decal`, and `GuiObject`
properties (`CURATED_PROPS`) without:
- Parametric 3D generation (multi-part geometry, rotated CFrame math, rooms with openings, stairs, arches, tapered
  stacks, wheels, point-to-point tubes, mirror/repeat/radial modifiers).
- Automated 3D spatial QA (`z-fighting`, floating disconnected parts, R15 door/stair scale checks, orthonormal CFrame
  validation, part-count budgets).
- Property/codec coverage for `MeshPart`, `SpecialMesh`, `SurfaceAppearance` (PBR), `Texture`, `Highlight`, `Lighting`,
  `Atmosphere`, `Sky`, Post-FX, VFX (`ParticleEmitter`, `Beam`, `Trail`, `Fire`, `Smoke`, `Sparkles`), physics
  constraints, `BillboardGui`/`SurfaceGui`/UI constraints, or value types `Rect`, `NumberSequence`, `ColorSequence`, and
  `PhysicalProperties`.

## Options considered

1. **Rely solely on raw `execute_luau` calls in Studio**: bypasses the git-first source of truth (ADR-003), produces no
   diffable `.model.json`, and skips static spatial QA before pushing.
2. **Add a pure Node parametric 3D compiler + spatial QA inspector (`model_build`) and expand RGblox's property/value
   codecs**: compiles declarative 3D blueprints into standard Rojo `.model.json` files with automated spatial QA, works
   headlessly with zero extra npm dependencies, and syncs cleanly through `studio_diff` / `studio_push` / `rojo_build`.

## Decision

Adopt **Option 2**:

1. **Parametric 3D engine & spatial QA (`src/core/model3d.ts` + `model_build` tool #16)**:
   - Supports 8 composable node kinds (`part`, `group`, `stairs`, `arch`, `room` with segmented openings & gable/flat
     roofs, `stack`, `wheel`, `tube`) and 3 modifiers (`mirror`, `repeat`, `radial`), capped at 2,000 expanded parts.
   - Emits Rojo `.model.json` (`autoGround`, R15 scale reference, orthonormal YXZ CFrames, PBR `SurfaceAppearance`,
     `PointLight`/`SpotLight`/`SurfaceLight`, `Highlight`, `ProximityPrompt`).
   - Runs `analyzeModel3d` QA checks (`size-out-of-bounds`, `non-orthonormal-cframe`, `z-fighting`, `floating-part`,
     `unanchored-part`, `door-too-small-for-r15`, `stairs-steep-rise`, `high-part-count`) both on blueprint compilation
     and on existing `.model.json` files (`mode: "inspect"`).
2. **Extended 3D/PBR/VFX/Lighting/Constraint coverage**:
   - Expanded `CURATED_PROPS` in `src/core/curated.ts`.
   - Added `Rect`, `NumberSequence`, `ColorSequence`, and `PhysicalProperties` encode/decode in `src/luau/payloads.ts`,
     `valuesEqual` in `src/core/values.ts`, and `mock-studio/lune-runner.luau` globals.
3. **Skills, agent, and shorthands**:
   - Added `modeling-3d` (with `references/blueprints.md` & `references/proportions-and-pbr.md`) and `world-lighting`
     (with `references/presets.md`), plus `builder-3d` agent (dual-compatible `disallowedTools`).
   - Added `3d:` / `/model` and `ui:` / `/ui` shorthands to `compact_prompt`.
4. **Tool budget update**:
   - Raise ADR-002's tool ceiling note from 15 to 16 tools (`_tools.json` stays compact at 16,956 bytes).

## Evidence

- `tests/unit.test.ts` verifies all 8 3D node kinds, all 3 modifiers, orthonormal CFrames, `autoGround`, every spatial
  QA rule, extended value comparisons, and `3d:` / `ui:` shorthands.
- `tests/bundle.test.ts` exercises `model_build` (`presets`, `build` dry-run & `write: true`, `inspect`) over real stdio
  against `plugins/rgblox/dist/rgblox-mcp.mjs`.
- `scripts/check-plugin.mjs` and `agy plugin validate --json plugins/rgblox` passed with 0 errors across all 20
  skills, 3 agents, and 16 tools.
