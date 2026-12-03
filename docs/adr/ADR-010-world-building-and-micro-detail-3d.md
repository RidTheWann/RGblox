# ADR-010: AAA World Building Engine, Procedural Terrain & 3D Micro-Detailing

- Status: accepted
- Date: 2026-12-02
- Later: ADR-011 raised the tool cap to 20 and found that the `light_fixture` volumetric beam had no attachments and
  that sequence/enum values did not build with Rojo; both are fixed there.

## Context

After shipping `gui_build` (ADR-008) and Rojo-optional adaptive Luau builders with trending 3D/GUI templates (ADR-009), RGblox needed first-class **multi-zone world building**, **procedural `Workspace.Terrain` generation**, **Future lighting/Clouds composition**, and **architectural/organic 3D micro-detailing** so builders can move seamlessly from standalone props to full playable worlds without blowing part budgets or Studio performance.

## Research & Audit Insights Applied

1. **AAA Sightlines & Landmark Rule (10–30s rule)**: Players leaving a `SpawnLocation` must immediately read a clear silhouette (`>= 18–22` studs hero landmark) with zero spawn clutter inside 6–10 studs and clean AABB separation across functional zones.
2. **Macro -> Meso -> Micro Geometry**: Bare blockouts lack tactile realism. Interior/exterior richness comes from low-cost non-colliding trim (`Pilaster_*`, `Cornice_*`), recessed frames (`frame_trim`), domed spires (`dome`), curved sag lights/cables (`catenary`), seeded organic rock lobes (`boulder`), scatter foliage/debris (`prop_cluster`), working physics-hinged doors (`hinge_door` with `HingeConstraint` Servo + `ProximityPrompt`), and surface detail instances (`Decal`, `Texture`, `ParticleEmitter`, `Fire`).
3. **Runtime Streaming & Collision Hygiene**: Decorative clutter must disable `CanCollide` and `CanQuery` so raycasts and humanoid movement stay fast (`decorative-collision-waste` check), while `12–120` part Models should declare `ModelStreamingMode = Enum.ModelStreamingMode.Atomic` (`missing-streaming-atomic` / `missing-streaming-mode`) so streamed assets never pop in half-assembled.
4. **Unified Future Lighting + Clouds + Chunked Terrain**: Setting `Lighting.Technology = Enum.LightingTechnology.Future` alongside paired `Atmosphere`, `Sky`, `Clouds`, `BloomEffect`, `ColorCorrectionEffect`, `SunRaysEffect`, and optional `DepthOfFieldEffect` keeps visual contrast consistent, while `math.noise` `Workspace.Terrain:FillBlock` scripts with spawn-flattening and `task.wait()` throttling build coastlines/hills cleanly without freezing Studio.

## Decision

1. **Curated Studio Property Sync (`src/core/curated.ts`, `src/core/luau-emit.ts`)**:
   - Expanded `Model` curated properties (`WorldPivot`, `LevelOfDetail`, `ModelStreamingMode`), added `Clouds` (`Cover`, `Density`, `Color`, `Enabled`) and `Terrain` (`WaterColor`, `WaterReflectance`, `WaterTransparency`, `WaterWaveSize`, `WaterWaveSpeed`, `Decoration`), and added `ModelStreamingMode` and `Technology` to `PROP_ENUM_MAP`.
2. **19-Primitive Micro-Detailed 3D Engine (`src/core/model3d.ts`)**:
   - Expanded `MODEL3D_NODE_KINDS` from 13 to **19**: added `catenary`, `boulder`, `dome`, `frame_trim`, `prop_cluster`, and `hinge_door`.
   - Added `DecalSpec`, `TextureSpec`, `ParticlesSpec`, `FireSpec`, `canQuery`, and `shape: "SpawnLocation"` on parts, `detailPass?: boolean` on `room`, and `streamingMode` / `levelOfDetail` on `Model3dBlueprint` (auto-assigning `ModelStreamingMode: "Atomic"` for `12–120` part Models).
   - Added `decorative-collision-waste` and `missing-streaming-atomic` to `analyzeModel3d` (**12 QA rules**).
3. **World Building, Terrain & Lighting Compiler (`src/core/world.ts` + `world_build` Tool #18)**:
   - Implemented **8 lighting moods** (`golden-hour`, `cyberpunk-night`, `stylized-day`, `horror-fog`, `cozy-dusk`, `arctic-crisp`, `volcanic-ember`, `glam-pastel`), **6 biome world kits** (`tropical-island`, `cyber-city-hub`, `japanese-sanctuary`, `haunted-manor-grounds`, `tactical-arena`, `fashion-plaza`), `--!strict` `generateTerrainLuau`, `--!strict` `luauApplier`, and **8-rule `analyzeWorld`** (`missing-spawn`, `missing-landmark`, `zone-overlap`, `spawn-clutter`, `missing-atmosphere`, `shadow-light-overload`, `excessive-world-parts`, `missing-streaming-mode`, scored `0–100` / `A–F`).
   - Registered `world_build` (Tool #18) with `build`, `lighting`, `inspect`, and `presets` modes, adaptive `format: "auto" | "model.json" | "luau"`, and strict project-root write containment; added `w:` / `/world` shorthand in `src/core/compact.ts`.

## Evidence

- `npm run typecheck`, `npm run build`, `npm run check-bundle`, and `npm test` in `packages/mcp-server` (unit tests for all 6 new 3D primitives, 12-rule Model QA, all 6 Grade-A biomes, all 8 lighting moods, terrain generator, 8-rule World QA, and stdio MCP bundle tests across all 18 tools).
- `node packages/mcp-server/scripts/dump-tools.mjs` (`18 tools`), `node scripts/gen-evals.mjs --check`, `node scripts/check-plugin.mjs`, and `agy plugin validate --json plugins/rgblox`.

## Consequences

- Tool count increases cleanly from 17 to 18 (`world_build` keeps one compact 4-mode schema aligned with `model_build` and `gui_build`).
- All multi-zone biome kits compile at Grade A (`100/100`) out of the box and adapt between Rojo `.model.json` and `--!strict` Luau automatically.
