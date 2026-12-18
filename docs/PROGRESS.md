# RGblox progress

Completion checklist for the RGblox toolkit. This file is the source of truth for "done".
A box is ticked only when the evidence named next to it exists in the repo or in CI.

Status labels used across the repo (details per capability in `docs/CAPABILITIES.md`):

- **verified-headless**: proven by an automated test in this repo (CI or `npm test`), without Roblox Studio.
- **verified-in-studio**: proven by the owner running `/rgblox:selftest` or a step in `docs/VERIFY-ON-DESKTOP.md` on a real Studio, with the result recorded there, or by an owner report recorded there (R1-R3), which proves only what its evidence shows.
- **unverified**: designed and implemented, not yet proven.

## Phase 0: Recon

- [x] Inspect repo state; initial commit on `main`; work on the feature branch (`ccr-8ae5135d-952ten`)
- [x] `docs/PROGRESS.md` (this file)
- [x] Re-verify the 2026-11-30 baseline against primary sources (research doc, "Baseline re-verification")
- [x] `docs/research/2026-11-30.md`: sources, dates, license table, blocked domains
- [x] ADR-001 language and packaging (Node 22 bundle; crates.io blocked here)
- [x] ADR-002 MCP tool surface and StudioTransport
- [x] ADR-003 project folder layout (Rojo 7.7.1 mapping verified with the real binary)
- [x] ADR-004 plugin surface: skills, hooks, subagents, naming, safety policy
- [x] `docs/threat-model.md` written before the code it constrains

## Phase 1: Scaffold

- [x] `.claude-plugin/marketplace.json` (marketplace `rgblox`)
- [x] `plugins/rgblox/.claude-plugin/plugin.json`, `.mcp.json`, `hooks/hooks.json`, icon, plugin README
- [x] `claude plugin validate --strict` passes for marketplace and plugin (Claude Code 2.1.335)
- [x] CI (`.github/workflows/ci.yml`): `npm ci --ignore-scripts`, audit, typecheck, bundle drift, sha256-pinned toolchain, tests, strict validate, `check-plugin.mjs`
- [x] Contributor `CLAUDE.md`
- [x] `LICENSE`: MIT (owner decision 2026-11-30); bundle license guard + `dist/THIRD_PARTY_LICENSES.txt`

## Phase 2: MCP core on MockTransport

- [x] Project reader: native (Rojo-compatible), rojo, script-sync modes; services and singleton containers mapped to folders
- [x] `project_inspect`, `project_validate`
- [x] `sourcemap_generate` (Rojo-free; identical to `rojo sourcemap` 7.7.1 on the golden fixture)
- [x] Diff/plan engine (folder vs live DataModel), deterministic plan hash
- [x] `studio_diff`, `studio_push` (dry-run default, confirm by plan hash, managed marker, no unmanaged deletes, never publishes)
- [x] `studio_pull` (scripts + non-script capture into declarative files; adoption of existing places)
- [x] `snapshot_create` / `snapshot_restore`
- [x] `verify_static` ladder: schema, StyLua, selene, luau-lsp analyze (Roblox types + generated sourcemap), Lune tests
- [x] MockStudio: fake stdio MCP server with the Studio tool contract, Lune-backed `execute_luau`
- [x] Golden-file tests for sourcemaps; payload fuzz; Node/Luau hash equality; e2e plans over stdio (66 tests)
- [x] Single-file bundles committed under `plugins/rgblox/dist/` (+ `SHA256SUMS`, drift check)

## Phase 3: P0 skills, hooks, subagents, evals

- [x] Skill `init` (scaffold/adopt, emits the game's own CLAUDE.md; templates pass the full ladder in tests)
- [x] Skill `doctor`
- [x] Skill `push`
- [x] Skill `verify`
- [x] Skill `luau-core` (API-currency protocol; examples type-checked)
- [x] Skill `studio-safety`
- [x] Hook: PostToolUse format/lint/analyze on `.luau` edits (fails open)
- [x] Hook: PreToolUse guard for destructive Studio tools (`onFailure: block`, never returns allow)
- [x] Subagent `reviewer` (read-only)
- [x] Subagent `playtester`
- [x] Evals: per skill >= 5 should-trigger, >= 5 should-not-trigger, 1 outcome case (187 cases; sample of 11 run, all 1.00)
- [x] Eval workspace and trigger-first descriptions (ADR-025): trigger cases start in a copy of a small game
  (`plugins/rgblox/evals/fixtures/obby-rush`, run with `--scaffold`), RGblox's mocked tools answer as the real tools
  do on it (`tests/eval-mocks.test.ts`), skill descriptions say when to load the skill, and in Claude Code a prompt
  hook ties shorthands to `token-saver`; the whole suite measured on 2026-12-07 (`evals/README.md`)

## Phase 4: Studio transport and Desktop verification

- [x] `StudioMcpStdioTransport` (spawns Studio's MCP server, routes by `studio_id`, explicit target when several Studios are open) - verified-headless against MockStudio; unverified against Studio
- [x] `PlanOnlyTransport` (emits payloads for Studio's own tools) - verified-headless
- [x] Coexistence with Roblox's own plugin registration: verification step written (VERIFY step 10, selftest step 3)
- [x] `docs/VERIFY-ON-DESKTOP.md`
- [x] Skill `selftest` + tool `studio_selftest`
- [x] Claude Code + Studio live verification on Desktop - used for development in Studio (owner reports R2, R3); the step-by-step checklist is not run yet; owner report R2 (2026-12-04): RGblox's slash VFX and animation, built from Claude Code Desktop (Claude Opus 5.5, effort max), are used directly in the owner's game project, as the owner confirms (`docs/VERIFY-ON-DESKTOP.md`, `docs/evidence/`)

## Phase 5: P1/P2 skills, Rojo adapter, docs

- [x] P1 skills: `pull`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter`
- [x] P2 skills: `ui`, `assets`, `perf`, `monetization`, `release`
- [x] `rojo_build` adapter (tested with Rojo 7.7.1)
- [x] README quickstart (<= 5 minutes), `README.id.md`
- [x] `THIRD_PARTY_NOTICES.md` (bundled packages listed from the bundle itself)
- [x] 0.1.0 prepared (2026-12-07, at the owner's request "upgrade to the release version"; ADR-018, `CHANGELOG.md`); the tag `v0.1.0` waits for the merge into `main` and the owner's approval

## Phase 6: Antigravity support (multi-provider plugin)

- [x] ADR-005 (`docs/adr/ADR-005-antigravity-support.md`)
- [x] Antigravity manifest (`.antigravity-plugin/plugin.json`), `mcp_config.json`, root `hooks.json`, `rules/AGENTS.md`
- [x] Dual-compatible `reviewer` agent (`disallowedTools` instead of string `tools`)
- [x] Dual-protocol `rgblox-hooks.mjs` (Claude Code + Antigravity camelCase `PreToolUse`/`PostToolUse`) and `PLUGIN_DATA` cache fallback
- [x] `agy plugin validate --json plugins/rgblox` passes with 0 errors (20 skills, 4 agents, 2 hooks, 1 MCP server, 1 rule); `scripts/check-plugin.mjs` + `tests/bundle.test.ts` updated
- [x] Antigravity + Studio live verification on Desktop - used for development in Studio (owner reports R1, R3); the step-by-step checklist is not run yet; owner report R1 (2026-12-03): `gui_build` and `model_build` used from Antigravity (Gemini 4 Neon, effort Xhigh) and rendered in the owner's game (`docs/VERIFY-ON-DESKTOP.md`, `docs/evidence/`)

## Phase 7: Token-saver mode

- [x] ADR-006 (`docs/adr/ADR-006-token-saver-mode.md`)
- [x] Compact `SERVER_INSTRUCTIONS`, all 16 existing MCP tool schemas plus `skill_load`, `compact_prompt`, `model_build`, `gui_build`, `world_build` (18 total), and `rules/AGENTS.md` (`_tools.json` 16,266 -> 15,227 bytes for 18 tools)
- [x] On-demand `skill_load` tool (`src/tools/skills.ts`) and shorthand/strip `compact_prompt` tool (`src/core/compact.ts`)
- [x] Skill `token-saver` + trigger/outcome evals + mocks; verified via `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs`, and `agy plugin validate`

## Phase 8: Parametric 3D modeling engine & extended PBR/VFX/Lighting sync

- [x] ADR-007 (`docs/adr/ADR-007-3d-modeling-engine.md`)
- [x] Extended `CURATED_PROPS` (`MeshPart`, `SpecialMesh`, `SurfaceAppearance`, `Highlight`, `Lighting`, `Atmosphere`, `Sky`, Post-FX, VFX, physics constraints, 3D/layout UI) + `Rect`/`NumberSequence`/`ColorSequence`/`PhysicalProperties` codecs
- [x] Parametric 3D compiler & spatial QA engine (`src/core/model3d.ts` + `model_build` tool #16)
- [x] Skills `modeling-3d`, `world-lighting` + `builder-3d` agent + evals + `3d:`/`ui:` shorthands; verified via `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs`, and `agy plugin validate`

## Phase 9: ForgeGUI-inspired native GUI engine, Base-Frame theming & UX QA

- [x] ADR-008 (`docs/adr/ADR-008-forgegui-inspired-gui-engine.md`)
- [x] Extended GUI/9-slice `CURATED_PROPS` (`ScrollingFrame`, `CanvasGroup`, `ViewportFrame`, `UIScale`, `UIFlexItem`, `UIPageLayout`, `SliceCenter`/`SliceScale`, `ScreenInsets`)
- [x] Parametric GUI compiler, 8 Base-Frame themes, 8 screen kits, 18 components, Luau controller generator & 11-rule UX QA scorer (`src/core/gui.ts` + `gui_build` tool #17)
- [x] Upgraded `ui` skill + references (`themes-and-components.md`, `nine-slice-and-qa.md`), `ui-designer` agent, eval mock & unit/bundle tests

## Phase 10: Strictly Optional Rojo + Trending 3D & UI/UX Kits

- [x] ADR-009 (`docs/adr/ADR-009-rojo-optional-and-trending-3d-gui-kits.md`)
- [x] Shared `--!strict` Luau builder compiler (`src/core/luau-emit.ts`) + adaptive `format: "auto" | "luau" | "model.json"` in `model_build` & `gui_build`; de-emphasized Rojo across tools, rules, agents & skills
- [x] Upgraded `model3d.ts` (13 primitives incl. `wedge`/`pillar`/`tree`/`fence`/`light_fixture`, 8 trending genre kits, 8 style palettes, `shadow-light-overload` & `excessive-neon-bloom` QA checks)
- [x] Upgraded `gui.ts` (10 themes incl. `glam`/`cozy`, 12 viral screen kits incl. `gacha-summon`/`battle-pass`/`combat-hud`/`character-loadout`, layered specular UI juice, WCAG `low-contrast-text` QA, enhanced controller)

## Phase 11: AAA World Building, Procedural Terrain & 3D Micro-Detailing

- [x] ADR-010 (`docs/adr/ADR-010-world-building-and-micro-detail-3d.md`)
- [x] Expanded `CURATED_PROPS` (`Model.ModelStreamingMode`/`LevelOfDetail`, `Clouds`, `Terrain`) & `PROP_ENUM_MAP` (`ModelStreamingMode`, `Technology`)
- [x] Upgraded `model3d.ts` (19 primitives incl. `catenary`/`boulder`/`dome`/`frame_trim`/`prop_cluster`/`hinge_door`, `room.detailPass`, `Decal`/`Texture`/`ParticleEmitter`/`Fire`, `SpawnLocation`, `Atomic` streaming, 12-rule QA incl. `decorative-collision-waste` & `missing-streaming-atomic`)
- [x] Created `src/core/world.ts` + registered `world_build` (Tool #18): 6 Grade-A biomes, 8 Future lighting/Clouds/PostFX moods, chunked `math.noise` Terrain Luau generator, 8-rule World QA (`A–F`), `w:`/`/world` shorthand, updated `modeling-3d` & `world-lighting` skills + `builder-3d` agent + unit/bundle tests

## Phase 12: Character animation & Niagara-style VFX

- [x] ADR-011 (`docs/adr/ADR-011-character-animation-and-vfx-engine.md`); owner raised the tool cap to 20 (`CLAUDE.md`)
- [x] Pre-existing builder bugs fixed first: Rojo-canonical `NumberSequence`/`ColorSequence`, implicit enums (GUI files now build with Rojo), scoped `Rojo_Id` refs (the `light_fixture` beam now renders), Luau builders that parse (`luau-emit.ts`)
- [x] `anim_build` (tool #19): 22 R15/R6 generators x 3 styles, 6 packs, custom clips and rigs, markers, 13-rule Anim QA, AnimGraph config + client driver, IK driver (`src/core/anim*.ts`, `src/tools/motion.ts`)
- [x] `vfx_build` (tool #20): 28 presets, 14 aura variants, particles/beam/trail/shell emitters, 10 timeline events, scalability, bundles, 13-rule VFX QA (`src/core/vfx.ts`)
- [x] Static `--!strict` runtimes `AnimGraph`, `IKRig`, `VfxPlayer` (`src/luau/runtime/`, embedded by `scripts/gen-runtime.mjs`)
- [x] Skills `animation`, `vfx` (+ references), agent `animator`, `a:`/`fx:` shorthands, trigger corpus, outcome cases, mocks; neighbouring skills route animation/VFX requests to them
- [x] `tests/motion.test.ts`: every generator/preset/variant at grade A, each QA rule, tool handlers, Lune runs of runtimes and builders, luau-lsp/selene/StyLua, `rojo build` of every builder output
- [ ] Studio playback, IK and VFX rendering - VERIFY-ON-DESKTOP steps 13-14 not run; owner report R2: an RGblox slash animation and slash wave are used in the owner's game (owner-confirmed), and `slash-arc` rendered as a vertical ribbon instead of a crescent; fixed in code (camera-facing, test guards every bent Beam), Studio re-check is VERIFY step 14.4

## Phase 13: Handoff under bypass permissions (ADR-012)

- [x] Claude Code hands off only when the hook input says `bypassPermissions` (auto and every other mode still ask; no environment switch); Antigravity uses `RGBLOX_GUARD=handoff`; no plugin option, nothing to configure
- [x] Handoff drops the guard's asks (client permission mode decides, never `allow`), keeps the publish deny, denies forged payloads and unreadable input; RGblox dry runs and every bypass prompt (`UserPromptSubmit` hook) carry a handoff note; prompts in auto/dontAsk say only bypass hands off
- [x] Prompt reminder (ADR-043): every Claude Code prompt in a game folder carries the "RGblox reminder" line; rule 10 of `rules/AGENTS.md` for Antigravity; unit and bundle tests
- [x] Roblox API name checks and lean parameter descriptions (ADR-044): hints on luau-lsp's name findings, offline `Instance.new`/`GetService`/`Enum` check without luau-lsp, no enum lists repeated in tool descriptions (tools/list 29,087 -> 28,193 B, guarded by a test)
- [x] Dry runs without generated source (ADR-045): line counts instead of Luau in every builder's dry run; read bytes -16.5 % over the benchmark, written files unchanged
- [ ] Evals for ADR-043 to ADR-045: 5 of 14 focused cases run, gate not met (two cases below baseline, cause unproven; ADR-045)
- [x] No approvals at all in handoff: skills, rules and server instructions let Claude settle conflicts, `force`, unmanaged deletes and permanent writes itself and report them
- [x] `.mcp.json` starts the server with `RGBLOX_GUARD=bypass`; `rgblox_status.guard`, server instructions, rules and skills (push, pull, selftest, doctor, studio-safety, assets, open-cloud, token-saver, playtest-qa) follow the mode
- [x] Tests: `tests/unit.test.ts`, `tests/bundle.test.ts`, `tests/studio-tools.test.ts`; ADR-012, threat model T22, READMEs
- [ ] Live check in Claude Code and Antigravity - VERIFY-ON-DESKTOP step 9b not run

## Phase 14: GUI design system (ADR-013)

- [x] No-emoji rule: `src/util/emoji.ts`, QA error `emoji-text` (text, placeholder, names), `gui_build` refuses to write
  (`tests/gui-design.test.ts`)
- [x] 64 original icons (27 system, 37 content) with checked definitions (`src/core/icons.ts`) and a native renderer
  (`src/core/icon-native.ts`) (`tests/gui-design.test.ts`)
- [x] 40 extended icons (4 system, 36 content) with 3D models and golden cells; the default atlas stays the core 64
  (ADR-034) (`tests/gui-design.test.ts`, `tests/icon-render.test.ts`, `tests/icon-goldens.test.ts`)
- [x] Stage 2: 40 more extended icons (6 system, 34 content) with 3D models and golden cells, 80 extended in all
  (ADR-034) (`tests/gui-design.test.ts`, `tests/icon-render.test.ts`, `tests/icon-goldens.test.ts`)
- [x] Stages 3 to 5: 102 more extended icons (19 system, 83 content) with 3D models and golden cells: every distinct
  subject on the owner's list but brand logos, 246 icons and 182 extended in all (ADR-034)
  (`tests/gui-design.test.ts`, `tests/icon-render.test.ts`, `tests/icon-goldens.test.ts`)
- [x] Icon atlas: rasterizer and PNG encoder (`src/core/raster.ts`), finishes with `chunky`, silhouettes, SVGs, manifest (`src/core/icon-atlas.ts`) (`tests/raster.test.ts`,
  `tests/gui-design.test.ts`)
- [x] 3D icon finish `3d`, the new default (`src/core/icon-3d.ts`): exact signed distances of the shapes, lighting from
  the top left, thin walls toward the top left, glints and sparkles on content icons, grey system icons, open holes,
  navy outline (`tests/gui-design.test.ts`, "3d icon finish")
- [x] Icons in `gui_build`: icon nodes, icons in buttons, currency pills, bars, toasts and slots, close and plus icons,
  `mode: "icons"` (render, record the upload), atlas use in builds, QA `unknown-icon` and `icon-atlas-missing`
  (`src/tools/gui-icons.ts`) (`tests/gui-design.test.ts`, `tests/motion.test.ts`)
- [x] Styles and palettes: 10 styles (`flat`, `glossy`, `bevel`, `neon`, `sticker`, `chunky`, `soft`, `tactical`,
  `pixel`, `ornate`) with `UIShadow` shadows, strokes, shading, optional gloss and extras kept out of layouts; OKLCH
  colour maths and a palette generator (`src/core/color.ts`, `src/core/palette.ts`), 12 palettes, the ten themes
  retuned, layered theme input with errors for unknown names and unreadable colours, nested corner radii
  (`tests/gui-style.test.ts`, `tests/motion.test.ts`)
- [x] Screens: `main-menu`, `pause`, `results`, `codes` and `rebirth` (17 templates) with defaults that read like a real
  game, font roles (`display`, `body`), bar fills from `variant` with labels clear of the bar's icon, top-level pieces
  apart at phone, tablet and desktop sizes (`tests/gui-design.test.ts`, `tests/gui-style.test.ts`,
  `tests/motion.test.ts`)
- [x] Anti-slop QA: `placeholder-copy`, `font-overload`, `radius-nesting`, `text-glyph-button` (19 rules), and lean dry
  runs (native icons as one node, `luau_lines`) (`tests/gui-design.test.ts`)
- [x] Offline 3D icon renderer, the `render` finish (ADR-019): signed-distance solids, studio rig, 37 content models,
  extruded drawings for the rest, the content set inside the research bands (`tests/icon-render.test.ts`,
  `tests/gui-design.test.ts`)
- [x] Golden icon cells and visual review (ADR-024): every icon in every finish compared with reviewed fingerprints,
  a before-and-after review sheet; the `render` potion and sword reworked, every other cell byte-identical
  (`tests/icon-goldens.test.ts`, `tests/icon-render.test.ts`)
- [x] Whole-interface workflow skill `game-ui-pipeline` (ADR-020): phases, style spec and registry shapes, status
  ladder and report, rule 8 (`scripts/check-plugin.mjs`, `tests/gui-design.test.ts` "game-ui-pipeline skill",
  `tests/templates.test.ts`, trigger and outcome evals). Hardened on 2026-12-07: each status needs recorded evidence,
  only the owner's recorded acceptance makes an item Verified, a change sends an item back, approvals of paid or
  quota generation are recorded per plan item, and every phase has a "done when" check (`tests/gui-design.test.ts`
  holds the registry example to those rules)
- [x] Modal input isolation in the `gui_build` controller (ADR-021): backdrop per open modal, Escape and ButtonB
  close only the topmost modal through `ContextActionService`, focus kept inside and handed back, cleanup on destroy,
  no HUD focus on start; `makeModal` for hand-built panels (`tests/gui-controller.test.ts` on a Lune mock of the
  engine, `tests/templates.test.ts`)
- [x] Icon palette in `gui_build mode: "icons"` (ADR-022): `icon_ink`, `icon_colors`, the style spec's
  `icon_palette`, `palette_notes`, the upload kept while the pixels hold (`tests/icon-palette.test.ts`)
- [x] Icon render planning and cell cache (ADR-023): dry runs plan without drawing, unchanged writes draw nothing,
  finished cells cached in memory and under `.rgblox/cache/icons/` (`tests/icon-cache.test.ts`,
  `scripts/bench-icons.mjs`)
- [ ] Icons and the atlas upload checked in Studio (VERIFY step 15)
- [ ] Styles and palettes checked in Studio (VERIFY step 16)
- [ ] Screens checked in Studio, including the whole-interface plan and modal handling (VERIFY step 17, with 17.5
  and 17.6)

## Phase 15: sound, music, textures and every builder upgraded (ADR-014, ADR-015, ADR-016)

- [x] Research from primary sources (`docs/research/2026-12-04-sfx-and-builders.md`); the owner raised the tool cap to 21
- [x] `sfx_build` (tool #21): own synthesizer, 50 presets, 13 packs, one sound atlas, `SfxPlayer` on the Audio API,
  15-rule SFX QA; standards-checked filters and loudness
- [x] Sound cues in VFX timelines and animation markers (`sfx:` specs, `Footstep` by floor material)
- [x] Procedural music loops: 6 genres, seeded, in key, seamless whole bars (ADR-016)
- [x] World: LightingStyle and wind instead of the deprecated Technology (the old applier failed on its first line),
  smooth terrain scoped to its own box, four biomes, two QA rules
- [x] 3D: voxel kind, welded assemblies, ProceduralModel output, shadow and touch budgets; native push binds Rojo refs
- [x] Animation: 15 generators, 3 packs, directional strafes, Crouch/Swim/Sit, held Death; QA by rotation arc
- [x] VFX: 8 presets, wind-following weather, streak and area-emitter fixes from the docs, projectiles, 2 QA rules
- [x] Generated particle texture sheets (8 flipbooks; ADR-016)
- [x] Playtest allowlist and input steps; guard asks before Studio's `subagent`; selene 0.33.0, Lune 0.11.2
- [x] Plugin: `sfx` skill (23 skills), evals, rules and stale skill text updated
- [ ] Sound checked in Studio (VERIFY steps 18-19)
- [ ] Upgrades checked in Studio (VERIFY steps 20-24)

## Phase 16: high-fidelity PBR mesh assets (ADR-035)

- [x] Research and audit (`docs/research/2026-12-09-hifi-mesh.md`); ADR-035 with formats, rule ids and mood names
- [x] Deterministic generator, UV unwrap and trim mapping, tangents, OBJ and GLB writers, PBR baker, file QA
  (`hifi-mesh.ts`); `treasure-chest`, `dungeon-kit`, `wolf` within budgets, grade A at 2048 px (`hifi-assets.ts`)
- [x] `model_build mode="meshes"` (write, record, report import), `mesh` node and `mesh_asset`, `pending_meshes`,
  Luau builder through `AssetService`; 8 mesh QA rules with failing and passing fixtures; model QA grade
- [x] `mesh-pipeline` skill with a headless Blender script, evals (11 trigger + 1 outcome); its Blender test skips
  without Blender and passed through Blender 5.3.1's `bpy` module
- [x] Moods `lookdev-stage`, `cinematic-day`, `moody-night`; the eight older moods and all presets compile identically
- [x] Contact sheets and a Chromium review of the GLBs (`scripts/mesh-review.mjs`) looked at
- [ ] PBR meshes and moods checked in Studio (VERIFY step 25)
- [ ] `mesh-pipeline` evals run with `claude plugin eval`
- [x] AF-MAT-01 twelve-material library and the optional emissive mask (baker, manifest `maps.emissive`, `record`,
  `map-emissive-spill`, `mesh-emissive-manual`), `af-material-board` and the AF-PRP-01A `af-vault-chest`, both grade
  A; existing assets byte-identical; Cycles renders with the real maps and mask looked at (ADR-051,
  `tests/af-materials.test.ts`)
- [ ] AETHERFORGE materials, the vault chest and its emissive mask checked in Studio (VERIFY step 25.8)
- [ ] Emissive bake in the Blender `mesh-pipeline` script; `EmissiveMaskContent` written by `model_build` once verified

## Phase 17: token budget, measured savings (ADR-036)

- [x] Benchmark `scripts/token-bench.mjs` (fixed context by part, twelve scripted MCP tasks against MockStudio) and the
  main baseline with ranked candidates (`docs/research/2026-12-09-token-saver.md`)
- [x] Budget test `tests/token-budget.test.ts` (fixed context, every task, byte-identical tool list across sessions)
- [x] Lean `tools/list` (class A): -1,997 B per session, task context -3.3 %, results byte-identical
- [x] Class B: B1 (builder dry runs without the compiled tree, task context -9.3 %) and F (`compact_prompt` no longer
  recommended) passed their evals, every case at or above baseline, and shipped (ADR-036). B2 and B3 are not pursued
  (owner, 2026-12-09)

## Phase 18: design documents (ADR-037)

- [x] Research (`docs/research/2026-12-09-design-documents.md`) and ADR-037
- [x] `rgblox-design/1` schema, resolver, shared layout engine, compile mapping, 16 design QA rules with failing and
  passing fixtures, `gui_build mode: "design"` within the token budget
- [x] Offline HTML preview and contact sheets reviewed before and after (`scripts/design-review.mjs`)
- [x] Starter library and three demos at grade A in every mode and frame; each restyles by modes alone
- [x] Design runtime tested on the Lune engine mock (26 checks)
- [ ] Design runtime checked in Studio (VERIFY step 26)

## Phase 19: token-saver fast lane (ADR-038)

- [x] Effort, skill, subagent and environment facts checked in the docs and with Claude Code 2.1.340 against a local
  stand-in API (no spend); what a plugin can and cannot control written down (ADR-038)
- [x] Fast lane in `token-saver`: a recipe table per builder, the build call first, an escape hatch and a never-list;
  the skill's description and `rules/AGENTS.md` name it
- [x] `tests/fast-lane.test.ts`: 2,778 recipe builds at grade A, and the table checked against the code
- [x] Benchmark lanes and budget: 2 calls instead of 4 or 5, 41 to 57 % less context, written files byte-identical
- [x] Eval cases: seven outcome cases and three trigger prompts, with mocks equal to the real builders' answers
- [ ] Paid runs (wall-clock time, turns, thinking tokens, the new and affected cases) approved by the owner and run
- [ ] Routing to a lower-effort subagent measured (optional arm), and kept only if it shortens the wait

## Phase 20: look QA, previews and art director (ADR-039)

- [x] Grades: one warning is a B in VFX QA and in the shared model and mesh grade
- [x] Look rules: six for VFX, three for models, five for PBR maps (over UV-covered texels); tested
- [x] Z-fighting limited to real box faces; 64 template × style builds and 74 VFX presets and variants with no issue
- [x] Templates, presets, chest metal and wolf sculpt fixed (looked at in the offline and Blender renders)
- [x] `model_build mode="preview"`: four-view offline PNG of part-built models (`tests/model-preview.test.ts`)
- [x] `art-director` agent (read-only, rubric, PASS / REVISE / REJECT); replaced by the critics and judge of Phase 22
- [x] Blender lookdev review scripts; Blender end-to-end mesh-pipeline test runs where Blender is installed
- [ ] Studio look of the reworked wolf, chest metal, templates and VFX presets (VERIFY steps 14 and 25)
- [x] 3D rework after critic round 3 and the owner's wolf references (ADR-057): realistic wolf from anatomy,
  `sdfMesh` pinch and fold repairs, chest and dungeon fixes, curved cradle claws, bevelled Aetherfang blade,
  emissive bake in `mesh-pipeline`; all nine assets grade A, Blender renders looked at
- [ ] Studio look of the ADR-057 rework, the realistic wolf above all (VERIFY steps 4 and 5)
- [x] AETHERFORGE Batch B: `sword-sweep`, `blade-hit` on the blade, `weapon-trail:aether`, `ultimate-impact` and the
  `dome` mesh, grade A, external rubric reviews PASS (ADR-052, `tests/af-vfx.test.ts`)
- [ ] AETHERFORGE Batch B checked in Studio (VERIFY steps 14.22 to 14.24)
- [x] AETHERFORGE Batch C: `aether-dash`, `aether-transform`, the `orbit-ring` mesh and the afterimage and held-sheath
  snippets, grade A, external rubric reviews PASS (ADR-053, `tests/af-vfx.test.ts`)
- [ ] AETHERFORGE Batch C checked in Studio (VERIFY steps 14.25 and 14.26)
- [x] AETHERFORGE sword slash library: twenty presets AF-SLS-001 to 020, grade A, and the preview's per-frame curve
  sizes (ADR-054, `tests/af-slash.test.ts`, `tests/motion.test.ts`)
- [ ] AETHERFORGE sword slash library checked in Studio (VERIFY step 14.27)
- [x] AETHERFORGE Batch D: `af-weapon-pedestal`, `af-crystal-cradle`, `af-astrolabe-relic` and `af-aetherfang`, grade
  A, Blender renders looked at; external rubric reviews REVISE after round 2 (ADR-055, `tests/af-props.test.ts`)
- [ ] AETHERFORGE Batch D checked in Studio (VERIFY step 25.9)

## Phase 21: generated meshes tested in Blender (ADR-040)

- [x] Every generated GLB and OBJ imported into Blender with the default importers and measured (22 files)
- [x] `mesh-coplanar-faces` file rule; six chest and dungeon-kit parts fixed at the source; Cycles renders looked at
- [ ] Studio look of the fixed doorway, arch, walls and chest

## Phase 22: strict grades, a critic per feature and a QA judge (ADR-041)

- [x] One grade scale in GUI, world, animation and SFX (one warning is a B; pending uploads listed but free)
- [x] Look rules: `zone-model-qa`, `gui-default-style`, `gui-flat-surfaces`, `barely-moves`, `single-limb-motion`,
  `sfx-late-onset`, `sfx-abrupt-end`; each with a failing and a passing test
- [x] Shipped content kept at A: cyber and desert zones reworked, the sit clip breathes
- [x] Six critic agents and the `qa-judge`; hand-off gated by rule 9 of `rules/AGENTS.md`
- [ ] Critic and judge eval runs with a model
- [ ] Studio look of the reworked cyber-city and desert-canyon zones

## Phase 23: the owner's icon pack (ADR-042)

- [x] Option 3: the `pack` finish, a TypeScript port of `build_pd_icons.py`, held to the Python cells by fixtures
- [x] Option 2: `scripts/icon-pack-import.mjs` copied the script's sheets into an atlas byte for byte (removed
  2026-12-13 at the owner's request)
- [x] Pack goldens recorded after review; every other finish's cells unchanged
- [x] Owner's choice: the `pack` finish as it is, with the atlas gutter (2026-12-13)
- [x] Owner's decision on option 2: the importer is deleted (2026-12-13)
- [ ] Studio look of a `pack` atlas at phone size

## Readiness gate

- [x] All P0 items done
- [x] CI green (GitHub Actions on PRs #1–#10 and their merges into `main`: jobs `test` and `plugin` succeeded)
- [x] Plugin validates with `--strict`
- [x] Automated test suite passes (559 tests with the full toolchain on 2026-12-09 after ADR-037, 1 skipped without Blender; 475 tests, 0 skipped, on 2026-12-08 after ADR-033; 472 after ADR-032; 466 after ADR-031 and release 0.3.0; 462 after ADR-030; 461 after ADR-029; 459 after ADR-028; 458 after ADR-026; 448 on 2026-12-07 after ADR-021 to ADR-025; 401 after ADR-020, 398 after ADR-019 and 364 earlier that day; 359 on 2026-12-05; earlier: 291 tests across 57 suites with Lune/Rojo/StyLua/selene/luau-lsp on PATH, as in CI; tests that need a missing binary skip)
- [x] Threat model written
- [x] `VERIFY-ON-DESKTOP.md` and `/rgblox:selftest` exist
- [x] Every capability labeled (`docs/CAPABILITIES.md`)
- [x] Quickstart in README

## Owner decisions pending

- Run `docs/VERIFY-ON-DESKTOP.md` on Desktop and fill in its results table (turns the remaining `unverified` rows into `verified-in-studio`), including step 9b (handoff) and the new steps 12-17 for builders, animation, VFX, GUI icons, GUI styles and GUI screens.
- Publish the generated KeyframeSequences in Studio (Save to Roblox) and paste the ids into the AnimGraph config; RGblox never uploads.
- Evals: the whole suite ran on 2026-12-07 under the owner's audit directive (282 cases, about USD 27 per full run;
  results and the remaining misses in `evals/README.md`). When to run it again (each release, or only when skills
  change) is the owner's call, as is moving `evals/` out of the shipped plugin (ADR-018 option B).
- Tag `v0.1.0` and its GitHub release: after this release merges into `main`, with the owner's approval (the earlier
  plan tagged `v0.1.0-alpha` after the selftest table; on 2026-12-07 the owner asked for the release version first).
- Submit RGblox to the Claude plugin directory at claude.ai/directory/manage, from the owner's paid Claude account:
  steps and suggested answers in `docs/DIRECTORY-SUBMISSION.md` (ADR-018). Expect reviewer holds for the file count
  and the bundle's size; moving `evals/` out and shipping per-module code (ADR-018 option C) is the owner's call.
- ForgeGUI-like icons: route 1 is built (`render`, ADR-019). Whether `render` replaces `3d` as the default finish, once
  the owner has seen it; and whether to send 3 `icon_gfx` and 3 `mixed` ForgeGUI outputs from fixed prompts for
  measurement (research phase A).

## Log

- 2026-11-30: repo was empty. Initial commit pushed to `main`; phases 0-5 implemented and merged (PR #1).
- 2026-12-01/02: Phases 6–11 merged into `main` via PRs #2–#5 (Antigravity dual-provider support, Token-Saver, 19-primitive micro-detailed 3D engine, ForgeGUI-inspired 10-theme/12-template UI engine, Rojo-optional adaptive Luau builders, and AAA `world_build` biome/terrain/lighting compiler).
- 2026-12-03: Owner report R1 recorded (GUI and 3D builders used live from Antigravity with Gemini 4 Neon, effort Xhigh). Phase 12 implemented: `anim_build`, `vfx_build`, three Luau runtimes, skills `animation`/`vfx`, agent `animator`; builder output now Rojo-buildable and Luau builders parse.
- 2026-12-04: Owner report R2 recorded: RGblox used from Claude Code Desktop (Claude Opus 5.5, effort max, followed over Remote Control) directly in the owner's game project, as the owner confirms: a sword-slash wave and animation; four screenshots in `docs/evidence/`. Claude Code + Studio integration, VFX rendering and animation playback are now verified-in-studio (owner report R2, partial). The session found that an RGblox bent Beam renders as a vertical ribbon rather than a crescent. Fixed the same day: with FaceCamera off a Beam's width follows the attachments' Y axis, which `bend` left normal to the arc; `slash-arc` is now camera-facing and a test rejects bent beams whose width stands normal to their arc (Studio re-check pending).
- 2026-12-04: Phase 13: guard mode `handoff` (ADR-012) for full-handoff sessions, at the owner's request ("skip permission"): a user-only plugin option; the guard stops asking but keeps its denies. Live check is VERIFY step 9b.
- 2026-12-04: Phase 13 revised at the owner's request ("handoff only with bypass; auto must still trigger; make installation simpler"): the plugin option is gone, Claude Code hands off exactly in bypass permissions mode, and the READMEs open with a three-step install. 140 tests.
- 2026-12-04: Phase 13, third step at the owner's request ("in bypass, skip everything without approval"): Claude no longer asks anything in handoff, and a prompt hook tells it the session is handed off. 142 tests.
- 2026-12-04: Phase 14 started at the owner's request (more GUI designs, no emoji, a mature icon generator, output that reads as human work). First step: emoji and pictographic symbols are a GUI QA error and `gui_build` will not write them.
- 2026-12-04: Fixed a pre-existing builder bug found while adding icons: a Luau builder declared one local per instance in one function, so trees over 200 instances (the `locomotion` pack has 718) failed to compile with "Out of local registers". Each child is now built in its own `do` block, and Rojo ref holders go through a `refs` table.
- 2026-12-04: Phase 14, icons: 64 original icons with a native renderer and an atlas renderer, wired into `gui_build`. The owner asked for a chunky outlined game icon look; the default `chunky` finish draws it with RGblox's own drawings, and silhouettes cover the white and black variants. 200 tests.
- 2026-12-04: Phase 14, styles and palettes: ten styles drawn with `UIShadow` shadows, strokes and shading, an OKLCH palette generator that takes the game's own colours, twelve palettes, and the ten themes retuned off the old utility palette with no indigo or violet accent. Corner radii now nest. Misspelt theme, style or palette names are errors instead of a silent fallback. The background review of the icon commits found the gloss frame taking a slot in icon buttons' list layouts in six themes; decoration frames now stay out of layouts, with a test over every theme and style. 236 tests.
- 2026-12-04: Phase 14, the rest of the icon review: a currency without a name or an icon that is not a string no longer crashes the build; a grid item's bare asset id is an image; 9-slice buttons keep their text (a `Label`) and show their icon; cut-outs in icons on gradient buttons take the colour the gradient shows; every atlas cell keeps a transparent border in every finish and size (sticker shadows were cut off); a recorded upload is kept by pixels, not PNG bytes; malformed manifests are refused with the reason; the `mode: "icons"` dry run reports what a write would do, and `gui_build` is marked destructive. The bundle test still expected the presets line from before styles and palettes; fixed. 246 tests.
- 2026-12-04: Phase 14, 3D icons at the owner's request ("make the icons 3D illustrations so they look more premium", then a point of view like popular Roblox item icons, then "the view from the top left, and the 3D not too thick"): a new default finish `3d` (ADR-013). Each icon's own shapes become a height field from exact signed distances, lit from the top left in two soft steps with OKLCH tones, with thin walls toward the top left, open knock holes, white glints and sparkles on content icons and a navy outline; system icons stay grey for tinting, and the isometric dice and crate get no walls. Baked-in shading halves of heart, potion and bag are now `tone` layers that the 3D light replaces. Outline dilation skips covered interiors (same pixels, faster). A 128 px sheet of all 64 icons renders in under a second. Look in Studio unverified (VERIFY step 15). 258 tests.
- 2026-12-04: Phase 14, review of the 3D finish: cutting knock holes after the face went on also cut every anti-aliased edge, leaving a dashed navy seam between face and walls on all 64 icons; now only the walls are cut, where a knock opened the icon, before the face goes on (no navy inside any system icon whose drawing has no gap). The sparkle sits where the glint reaches farthest toward the light (at least halfway from the centre on every content icon; before, as low as -6 %) and is painted onto the body only, so no white specks land in the outline. Polygons are signed by winding number, the rasterizer's rule, so self-crossing outlines agree too (same signs as before on every icon; 118 M samples). Rendering an atlas again keeps its recorded finish and cell. One shared erosion and a source-atop paint in `raster.ts`. Inigo Quilez's distance formulas are credited in `THIRD_PARTY_NOTICES.md`; README finish counts fixed. 265 tests.
- 2026-12-04: Phase 14, screens and anti-slop QA: five new templates (`main-menu`, `pause`, `results`, `codes`, `rebirth`; 17 in all) whose defaults read like a real game, font roles (`display`, `body`), bar fills from a theme colour (`variant`), and four QA rules for the tells of generated UI: filler copy, more than three fonts, inner corners as round as their parent's, and buttons that are a typed symbol (19 rules). Dry runs show each native icon as one node and a Luau build by its line count. Approximate HTML renders of the screens at phone size (not Studio) caught the bar label under its icon and the HUD and combat-HUD left docks overlapping the bottom bars on phones and tablets; both fixed, with a test that lays out every template at phone, tablet and desktop sizes. Look in Studio unverified (VERIFY step 17). 283 tests.
- 2026-12-04: Phase 14, review of the screens: `radius-nesting` now warns once per rounded parent and names the
  children (a grid of 20 slots was 20 warnings) and skips corners drawn as pills; entry names in other scripts no
  longer collapse to duplicate `Item` siblings (accents dropped, `Entry2`, numbered repeats); the main menu's news and
  the rebirth multipliers come from the blueprint (`news`, `multiplier`), with no made-up news card; stat and reward
  rows show an uploaded image for an asset id; filler-copy rules leave chat prompts, TBD and "todo list" alone; glyph
  buttons are read from their own `Label`, not a badge. ADR-013 records the per-parent scoring and the dry-run
  contract change. 291 tests pass with the full toolchain.
- 2026-12-04: Owner report R3 recorded: the owner confirms RGblox has been used for development in Roblox Studio. The
  README status, `docs/CAPABILITIES.md` (a row for development use in live Studio; the Antigravity and Claude Code
  integration rows no longer partial) and the Studio live-verification items above now say so. Finer checks that real
  use has not shown (push transport, Studio Undo, conflicts, guard prompts, several Studios, and the GUI icons, styles
  and screens of PR #9) stay unverified until the checklist covers them. Skills and the animator agent now say what is
  proven in Studio instead of calling rendering and playback unverified.
- 2026-12-04: Documentation audit at the owner's request ("audit everything; update whatever is stale"): every README,
  `docs/` file, ADR, skill and agent checked against the code. Fixed: stale counts (291 tests, 255 eval cases, phases
  0-14, 20 tools in ADR-002), the Claude Code minimum (2.1.295, where the guard's `onFailure: "block"` arrived; the
  docs said 2.1.281), wrong lighting mood values and world QA thresholds in `world-lighting`, model QA rule names and
  blueprint enums in `modeling-3d`, the auto output format (Luau only for Script Sync), threat-model rows (risky
  patterns, the three Studio-writing tools, `verify_playtest`, icon atlas writes), a CAPABILITIES row for the native
  push path, supersession lines in the ADRs (ADR records keep the counts of their time), and the `playtester` agent,
  whose `disallowedTools` now blocks the writes its own text rules out.
- 2026-12-04: README rewrite at the owner's request ("easy to understand for newcomers, with pictures that prove the
  features, tidy and professional"): both READMEs open with a plain-language explanation, a flow diagram, a gallery of
  the owner-report screenshots (R1, R2) and headless proof, a three-step install, a "what to say" table, safety in plain
  words with the ask/handoff table, an honest status table and an FAQ; technical reference moved into collapsed
  sections, nothing removed. The headless proof (`docs/evidence/headless/`) comes from `scripts/readme-evidence.mjs`,
  which drives the bundled server over MCP stdio against MockStudio and records every result verbatim (push dry run,
  refused wrong confirm, applied and verified push, builder dry runs with QA grades, the icon atlas byte for byte) plus
  the `npm test` summary (291 pass, 0 skipped). No capability status changed.
- 2026-12-04: Community files at the owner's request ("open contributors and security; add star history to the
  README"): `CONTRIBUTING.md` (setup, checks and the rules from `CLAUDE.md` in contributor form), `SECURITY.md` (private
  reporting, supported versions, scope drawn from the threat model; handoff behaviour is out of scope by design, a
  publish in handoff is not), `CODE_OF_CONDUCT.md` (adapted from Contributor Covenant 2.1, CC BY 4.0), issue forms
  (bug report, feature request, security and setup links) and a pull request template. Both READMEs gain star,
  contributor and PRs-welcome badges and Contributing, Security and Star history sections. GitHub's private
  vulnerability reporting must be switched on in the repository settings for the report link to work.
- 2026-12-04/05: Phase 15 at the owner's request ("upgrade every capability except GUI and icons; I raise the cap by
  one, SFX; research deeply and apply it"; then "replicate how paid generators generate"). New `sfx_build` (tool #21)
  with its own synthesizer, a sound atlas uploaded once and `SfxPlayer` on the Audio API; procedural music in six
  genres; generated particle texture sheets; upgrades to every builder. Research found and fixed: the world lighting
  applier used the nonexistent `Enum.LightingTechnology` (it failed on its first line), terrain called
  `Terrain:Clear()` on the whole map, six VFX presets squeezed their streaks (positive `Squash` with
  `VelocityParallel`), rain and storm emitted from one point (shaped emitters under an Attachment), native push left
  Rojo refs unbound, Anim QA read quarter turns past 180 degrees as half turns, and the joint-limit rule ignored
  wrapped angles. A seeding bug that made every single-digit music seed identical was caught by its own test. Studio
  behaviour of all of it stays unverified (VERIFY steps 18-24). 359 tests, 0 skipped.
- 2026-12-05: Owner report R4: three Studio screenshots of voxel pets on display pedestals in the owner's game, added to `docs/evidence/`, both README galleries and the owner-report table. An icon sheet sent with them was not added: none of its sixteen icons is in RGblox's 64-icon set and `gui_build` takes no custom icon shapes, so it does not show RGblox output; it can be added once its source is known. No capability status changed beyond R4 joining the development-use row.
- 2026-12-07: Owner report R5: RGblox's guard still asked before `execute_luau` although Claude Code ran with bypass
  permissions. Root cause (ADR-017): the plugin's version never changed (`0.1.0-alpha.0` since the first install), so
  Claude Code never replaced an installed copy, and a copy from before ADR-012 asks in every mode; reproduced headless
  with Claude Code 2.1.337 (the old copy answers `ask` under `bypassPermissions`, and `claude plugin update` reports
  "already at the latest version"). Fix: `npm run build` stamps the Claude Code manifest's version with a hash of the
  plugin's files (`0.1.0-alpha.0+<12 hex>`); `npm run check-bundle` and `check-plugin.mjs` fail while the stamp is
  stale; `rgblox_status`, the server's MCP version and the doctor show the installed copy's version; both READMEs tell
  existing users to update once. In Claude Code 2.1.337 against a local git marketplace, an install of the old version
  updated to the stamped one, and the updated guard stayed silent in bypass and asked in auto. The guard's own
  behaviour did not change. The same update in Claude Code Desktop and in Antigravity stays unverified (VERIFY step
  1b). 364 tests, 0 skipped.
- 2026-12-07: Release 0.1.0 at the owner's request ("upgrade to the release version and upload to the Claude
  marketplace"; ADR-018): `VERSION`, `package.json` and the Antigravity manifest say `0.1.0`, the Claude Code manifest
  `0.1.0+<hash>`; `CHANGELOG.md` starts. The Claude plugin directory (claude.ai/directory/manage) takes submissions only
  from the owner's account, so RGblox was made ready for it: the plugin folder's README says what RGblox runs, reads,
  writes and sends and that it is not affiliated with Roblox, CI runs `claude plugin validate --strict --profile
  directory plugins/rgblox` (nothing to report with Claude Code 2.1.337), and `docs/DIRECTORY-SUBMISSION.md` gives the
  owner every form value. Reviewer holds are expected for 659 files (588 eval cases) and the 2.3 MiB server bundle.
  README status rows updated to 364 tests, 244 trigger + 23 outcome evals and owner reports R1-R4. 364 tests, 0
  skipped.
- 2026-12-07: Research snapshot at the owner's request ("analyse in depth how ForgeGUI generates icons, so RGblox's
  icons can later look 1:1 like ForgeGUI's"): `docs/research/2026-12-07-forgegui-icons.md`. ForgeGUI's icons come
  from hosted image models driven by prompts, with no seed and no outline, shadow or padding parameters, so not even
  ForgeGUI reproduces an icon 1:1; parity means using ForgeGUI itself or matching its look within measured bands.
  Measured at 512 px against 8 showcase items: RGblox's `3d` finish already matches the proportions (long side 74.5 %
  against 75.8 %) and differs in outline, cel shading, glints, camera, materials and resolution. Three routes and a
  phased plan (A-E) with target bands await the owner's choice. No code changed.
- 2026-12-07: Route 1 of the ForgeGUI research at the owner's request ("continue route 1", then "use C, start right
  away"): a ninth icon finish, `render` (ADR-019). RGblox's own signed-distance solids and sphere tracer render
  hand-built models of the 37 content icons under a studio rig (soft shadows, occlusion, GGX highlights, studio
  reflections, clear coat, textures, filmic tone curve) with no outline, framed at 76 % of the cell; every other icon
  is its drawing extruded, and system icons stay tintable greys. At 512 px on the research's ten icons the medians sit
  inside ForgeGUI's measured bands (long side 76.2 %, edge 1.71 px, outer ring 0.94, luminance spread 0.13); the
  potion's pale glass and the sword's thin blade are the outliers. `3d` stays the default until the owner decides.
  Look in Studio unverified (VERIFY step 15.5). 398 tests, 0 skipped.
- 2026-12-07: The owner's "MASTER WORKFLOW: game asset, HUD and GUI generation" (nine phases, from project analysis
  to a delivery report) became the model-invocable skill `game-ui-pipeline` (ADR-020), since this session has no
  game, Studio or reference images to run it on. It maps every phase to RGblox's tools, keeps a style spec and an
  asset registry under `assets/ui/`, puts RGblox's free offline assets first, holds paid generation until the owner
  approves the plan and its cost (rule 8, handoff included), builds upgrades and loading screens from blueprints and
  notifications from toasts (no such templates exist), and adds a `--!strict` blocker that stops input reaching
  what is behind a modal, which `gui_build`'s controller did not do. Tests tie the skill's screen table, its
  example style and its modal claims to `gui_build`; the blocker type-checks. Its behaviour in a game is unverified
  (VERIFY step 17.5). 401 tests, 0 skipped; 256 trigger and 24 outcome eval cases.
- 2026-12-07: Deep audit remediation at the owner's request ("MASTER DIRECTIVE: RGblox deep audit remediation,
  engineering hardening and production readiness"), each finding checked against the code before any change.
  Modal input isolation in `gui_build`'s controller (ADR-021; 57 checks on a Lune mock of the engine). The game's
  palette in `gui_build mode: "icons"` (ADR-022). Icon atlas planning and a cell cache (ADR-023: with the `render`
  finish at 128 px an unchanged dry run went from 11,953 ms to 4 ms and a one-icon recolour from 12,050 ms to 140 ms,
  output byte-identical). The `render` potion and sword reworked, with golden cells for all 64 icons in all 9
  finishes (ADR-024). `game-ui-pipeline` hardened: recorded evidence per status, only the owner's acceptance makes
  an item Verified, approvals recorded per plan item, "done when" checks. Every trigger and outcome eval run
  (ADR-025): three full runs with fixes between them, from 241/280 to 269/282 with every should-not-trigger prompt
  passing, then the cases the third round touches re-run (43 of 54 runs, then 6 of 13 on the final tree for its last
  two changes; the residual misses classified in `evals/README.md`); the fixes went into the eval fixture and mocks,
  skill descriptions and bodies, the prompt hook, `rgblox_status.guard_note` and the guard's ask reason.
  Nothing here was checked in Studio (VERIFY steps 15, 16, 17, 17.5 and 17.6). 448 tests, 0 skipped; 258 trigger
  and 24 outcome eval cases.
- 2026-12-08: Focused VFX quality upgrade at the owner's request ("RGblox - Focused VFX Quality Upgrade"; ADR-026),
  all in `src/core/vfx.ts`, no new tools, presets or runtime code. VFX QA's peak particles now follow the timeline:
  bursts at different times add while their particles live, `every` repeats in loops, rate emitters count only while
  enabled, plus `peakByQuality` per tier (`fireworks` was under-counted at 71 of 145). The shared `FLASH` hits full
  size on the first frame and `RING` expands with ease-out; `hit-spark` gains a readable ring, `slash-arc` a white
  core and a tail-first dissolve with no leftover sliver, `impact-shockwave` a contact flash, echo ring and delayed
  dust, `explosion` smoke that swells behind the fire, `energy-beam` impact sparks on its moving end, `dash-trail`
  the speed sparks its description promised. Nothing here was checked in Studio (no Studio was reachable): VERIFY
  steps 14.2, 14.4, 14.6 and 14.7. 458 tests, 0 skipped; headless proof re-recorded.
- 2026-12-08: Release 0.2.0 at the owner's request ("merge and upgrade the version" once CI is green): `VERSION`,
  `package.json` and the Antigravity manifest say `0.2.0`, the Claude Code manifest `0.2.0+<hash>`; `CHANGELOG.md`
  lists the changes since 0.1.0 (icons, GUI modals, `game-ui-pipeline`, hooks, evals, VFX and the contributor policy,
  ADR-019 to ADR-027). Tag and GitHub release wait for the owner's approval, as for 0.1.0 (ADR-018).
- 2026-12-08: Every `mutation-aura` variant reworked at the owner's request (all variants, before and after shown,
  an anime power-up look; ADR-028), in `src/core/vfx.ts` only: a shared flame sheath (`MUTATION_AURA`: rising
  velocity-aligned fire tongues, wisps, inner glow, flickering light, optional crackle and a ground ring that pulses
  with a flame surge) plus a signature per variant. Names and API unchanged; `magic-aura` untouched. All 14 grade A,
  at most 77 particles at full quality. The before/after pictures are an approximate canvas preview, not Roblox:
  VERIFY step 14.3. 459 tests, 0 skipped; headless proof re-recorded.
- 2026-12-08: VFX preview frames at the owner's request (the goal: the best VFX in Roblox; first step chosen by the
  owner: a visual preview; ADR-029). `vfx_build mode="preview"` simulates a compiled system's timeline as VfxPlayer
  plays it and returns a deterministic PNG contact sheet as an MCP image (`core/vfx-preview.ts` on `core/raster.ts`;
  no new tool or dependency); `write: true` saves it under `assets/vfx/previews`. The `vfx` skill and `animator`
  agent look before they write. How close it is to Studio: VERIFY step 14.8. 461 tests, 0 skipped; headless proof
  re-recorded.
- 2026-12-08: `power-aura` preset at the owner's request, an anime-style power-up (ADR-030):
  the `MUTATION_AURA` sheath drawn with sharp spikes, a foot fan, lightning over the body, debris, motes and a ground
  ring; two more generated sheets, `spike` and `bolt`; the preview draws recorded sheets and names unrecorded ones.
  Grade A, phone-tier peak 31. 462 tests, 0 skipped. Studio look: VERIFY step 14.9.
- 2026-12-08: Slash pack at the owner's request, in stages on one pull request (ADR-031): generated ribbon sheets for
  Beams and Trails (`swoosh`), the `ink` sheet, and the `cross-slash`, `ground-eruption` and `star-burst` presets.
  Swirl rings and the lightning tornado from the same references need mesh VFX and are not built. 466 tests, 0
  skipped. Studio look: VERIFY steps 14.10 to 14.12.
- 2026-12-08: Release 0.3.0 at the owner's request (a new version for this work, after tag and release v0.2.0):
  `VERSION`, `package.json` and the Antigravity manifest say `0.3.0`, the Claude Code manifest `0.3.0+<hash>`;
  `CHANGELOG.md` lists the changes since 0.2.0 (ADR-028 to ADR-031). Tag and GitHub release wait for the merge and
  the owner's approval.
- 2026-12-08: Mesh VFX at the owner's request (ADR-032): seven generated OBJ meshes recorded like sheets, a `mesh`
  emitter (a SpecialMesh welded to the effect root), a `spin` timeline event and a `Scale` tween; the `swirl` and
  `lightning-tornado` presets ADR-031 left out, then `crescent-wave`, `drill-thrust`, `lightning-dash`,
  `streak-slash` and `ground-vortex` at the owner's request, an `ink` variant of each, and the `sparkle`,
  `cloud` and `blaze` aura variants. 47 presets, 17 aura variants, grade A. 472 tests, 0 skipped. Studio look:
  VERIFY steps 14.13 to 14.16.
- 2026-12-08: Preset library at the owner's request (ADR-033): a craft level per preset, derived from its structure,
  and the listing hardest first; the 34 older presets reworked into layered, staged effects; sixteen new presets from
  `master` to `basic` (63 in all); `ink` variants for `cross-slash`, `ground-eruption`, `star-burst` and
  `power-aura`. Every preset grade A. 475 tests, 0 skipped. Studio look: VERIFY steps 14.17 to 14.19.
- 2026-12-08: Release 0.4.0 at the owner's request (after tag v0.3.0): `VERSION`, `package.json` and the Antigravity
  manifest say `0.4.0`, the Claude Code manifest `0.4.0+<hash>`; `CHANGELOG.md` lists the changes since 0.3.0
  (ADR-032 and ADR-033). Tag and GitHub release follow the merge, with the owner's approval.
- 2026-12-09: High-fidelity mesh assets at the owner's request (ADR-035): deterministic PBR MeshParts (a hinged
  treasure chest, a seven-piece dungeon kit on the 4-stud grid with one trim sheet, a two-part wolf) as OBJ + GLB
  with 2K colour, OpenGL normal, roughness and metalness maps, all grade A; a `mesh` node built through
  `AssetService` in Luau; 8 mesh QA rules and a graded model QA; the `mesh-pipeline` Blender skill (25 skills);
  `lookdev-stage`, `cinematic-day` and `moody-night` moods; contact sheets and a Chromium GLB review. No new tool.
  511 tests, 1 skipped where Blender is absent. Studio check: VERIFY step 25.
- 2026-12-09: Release 0.5.0 at the owner's request (after tag v0.4.0), once #28 and #29 merged: `VERSION`,
  `package.json` and the Antigravity manifest say `0.5.0`, the Claude Code manifest `0.5.0+<hash>`; `CHANGELOG.md`
  lists the changes since 0.4.0 (ADR-034 to ADR-038), with the entries #26 and #27 had left out. Headless proof
  re-recorded. Tag and GitHub release follow the merge, with the owner's approval.
- 2026-12-13: Release 0.6.0 at the owner's request (after 0.5.0): `package.json`, `src/version.ts` and the
  Antigravity manifest say `0.6.0`, the Claude Code manifest `0.6.0+<hash>`; `CHANGELOG.md` lists ADR-039 to
  ADR-042. Headless proof re-recorded with the icon atlas in the `pack` finish. Tag and GitHub release follow the
  merge, with the owner's approval.
- 2026-12-14: Release notes when a tag is pushed (ADR-046): `scripts/changelog.mjs` and
  `.github/workflows/release.yml` write the GitHub release from `CHANGELOG.md` plus the commits since the previous
  tag, and open a pull request that dates `Unreleased`. 7 tests in `tests/changelog.test.ts`; the git steps were
  run in a scratch clone. The `gh` steps are unverified until the first tag after the merge.
- 2026-12-14: `pack` is the only icon finish (ADR-047), at the owner's request before 0.7.0: the nine older finishes,
  `icon-3d.ts` and `icon-models.ts` removed; old manifests still read and drawn again in `pack`. `cart`, `play`,
  `refresh` and `swap` recoloured in `pd_designs.py` and exported; exactly those four goldens changed (246 cells
  remain). Studio look: VERIFY step 15.5.
- 2026-12-14: Six pack icons upgraded (ADR-048): `trophy`, `cash`, `cart`, `settings`, `swap`, `refresh` are
  detailed drawings in flat colour layers (`tools/icon-pack/flat_icons.py`) with the pack's colour grading and gloss;
  exactly those six goldens changed. Studio look: VERIFY step 15.5.
- 2026-12-14: Release 0.7.0 at the owner's request (after 0.6.0): `package.json`, `src/version.ts` and the Antigravity
  manifest say `0.7.0`, the Claude Code manifest `0.7.0+<hash>`; `CHANGELOG.md` lists ADR-043 to ADR-048. Headless
  proof re-recorded. Tag and GitHub release follow the merge, with the owner's approval; the release workflow
  (ADR-046) writes the notes.
- 2026-12-17: Blender 5.3.1 in the cloud (`scripts/setup-blender.sh`, sha256-checked, 22 s fresh) and an RGblox cloud
  environment whose setup script installs it with the Luau toolchain; the Blender tests honour `RGBLOX_BLENDER`, and a
  new end-to-end test bakes a two-material source. VFX preview (ADR-049): trails drawn moving and as swept surfaces,
  `figure=false` hides the scale character, `dash-trail` keeps the character visible. Studio look: VERIFY step 14.20.
- 2026-12-17: VFX visual acceptance (ADR-050). The preview now emits sphere particles along the surface normal and
  applies `VelocityInheritance`. `weapon-trail`, `dash-trail`, `charge-up` and `burn` were reworked through
  independent critic rounds and all grade A. `sword-slash` graphs put the trail on `RightGripAttachment`. A fresh
  session on the RGblox cloud environment confirmed Blender 5.3.1, bpy and Cycles CPU, both variables set and their
  paths present, the five Luau tools, `blender-review --vfx all` (28 views, 5.7 s), the mesh tests (4/4) and an
  idempotent setup (0.58 s). Next 3D phase: `docs/superpowers/plans/2026-12-17-3d-modeling-next-phase.md`. Studio
  look: VERIFY steps 14.20 and 14.21.
- 2026-12-17: AETHERFORGE Batch B (ADR-052). `sword-sweep` (38 generators), `blade-hit` and the sword `Hit` marker on
  the blade, the `weapon-trail` `aether` variant, `ultimate-impact` and the `dome` mesh (65 presets, 8 meshes); all
  grade A, `tests/af-vfx.test.ts`. Two rounds of external critics using the `vfx-critic` rubric on offline frames:
  every preset PASS in round 2, `ultimate-impact` borderline (1.50). Studio look: VERIFY steps 14.22 to 14.24.
- 2026-12-17: AETHERFORGE Batch C (ADR-053). `aether-dash` (premium dash beside an unchanged `dash-trail`) and
  `aether-transform` (looping transformation aura), the `orbit-ring` mesh (67 presets, 9 meshes), and type-checked
  snippets for two afterimages, a held Highlight sheath and an FOV kick; all grade A, `tests/af-vfx.test.ts`. Two
  rounds of external critics using the `vfx-critic` rubric on offline frames: both PASS (1.83 and 1.67); round 1 moved
  the plumes off the head. Studio look: VERIFY steps 14.25 and 14.26.
- 2026-12-17: AETHERFORGE sword slash library (ADR-054). Twenty slash presets, AF-SLS-001 to 020 (87 presets), on one
  shared swing-ribbon builder; all grade A, `tests/af-slash.test.ts`. The preview now snapshots tweened beam curve
  sizes per frame (regression test in `tests/motion.test.ts`). External critics using the `vfx-critic` rubric on
  offline frames: 15 of 20 PASS in round 1; of the five REVISE, four PASS in round 2 and `void-slash` stayed REVISE
  (1.33), changed afterwards and not re-reviewed. Studio look: VERIFY step 14.27.
- 2026-12-17: AETHERFORGE Batch D (ADR-055). Four generated mesh assets (nine in all), grade A at their design map
  sizes, `tests/af-props.test.ts`. They use a new band profile on `torusMesh` and a per-asset texel target (the sword,
  2K at 204.8 px/stud; the brief's 256 needs mirrored UVs). Blender 5.3.1 renders looked at after each round
  (`docs/evidence/2026-12-17-blender-review-af-*.png`). External critics using the `model-critic` rubric:
  - round 1: three REVISE and the relic REJECT;
  - round 2: all four REVISE (1.14 to 1.57);
  - round-2 fixes applied, not re-reviewed.

  Studio: VERIFY step 25.9.
- 2026-12-17: Release 0.8.0 at the owner's request (after 0.7.0): `package.json`, `src/version.ts` and the Antigravity
  manifest say `0.8.0`, the Claude Code manifest `0.8.0+<hash>`; `CHANGELOG.md` dates the Unreleased entries (ADR-049
  to ADR-055) as 0.8.0. Headless proof re-recorded. The token bench now scrubs tool install paths, so its budgets match
  on every machine (CI had read 4,419 B for `inspect` against 4,393 B). Tag `v0.8.0` follows the merge, at the owner's
  request; the release workflow (ADR-046) writes the notes.
- 2026-12-18: Release 0.9.0 at the owner's request (after 0.8.0): `package.json`, `src/version.ts` and the Antigravity
  manifest say `0.9.0`, the Claude Code manifest `0.9.0+<hash>`; `CHANGELOG.md` dates the Unreleased entries (ADR-056
  asset pipeline from PR #40, ADR-057 3D rework from PR #41) as 0.9.0. Headless proof re-recorded. Tag `v0.9.0`
  follows the merge, at the owner's request; the release workflow (ADR-046) writes the notes.
