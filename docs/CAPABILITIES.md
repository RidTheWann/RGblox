# Capability status

Every capability RGblox claims, with the evidence behind its label.

- **verified-headless**: an automated test in this repo proves it without Roblox Studio (`npm test` in
  `packages/mcp-server`, CI job `test`; or `scripts/check-plugin.mjs` / `claude plugin validate`, CI job `plugin`).
- **verified-in-studio**: proven on a real Studio by `docs/VERIFY-ON-DESKTOP.md`; the results table there is the
  evidence. RGblox is used for game development in real Studio (owner reports R1-R3), but the checklist has not been
  run step by step yet (no Studio in the authoring environment), so the finer checks it lists stay unverified until it
  is. An **owner report** (table "Owner reports" in that file) proves only what its evidence shows and is labelled as
  such.
- **unverified**: designed and implemented, not proven.

"MockStudio" below means the fake Studio MCP server in `packages/mcp-server/mock-studio`, whose `execute_luau` runs
RGblox's real Luau payloads in Lune 0.11.1 (`@lune/roblox`) against a place file. It proves RGblox's logic and Luau,
not Studio's behaviour.

| Capability | Status | Evidence |
| --- | --- | --- |
| Marketplace + plugin manifests valid (`--strict`) | verified-headless | CI `plugin`; `claude plugin validate --strict` (2.1.335) |
| Bundled third-party code is permissive-only, license texts shipped | verified-headless | `npm run check-bundle` (CI): allowlist + exact notices rows + `dist/THIRD_PARTY_LICENSES.txt` |
| Plugin loads its 22 skills, 5 agents, hooks, MCP server | verified-headless | `claude plugin validate` inventory; eval runs loaded the plugin |
| MCP server speaks MCP over stdio, 20 tools | verified-headless | `tests/bundle.test.ts` (committed bundle) |
| Project reader: Rojo naming incl. `emitLegacyScripts`, init dirs, meta, JSON models, `.txt` | verified-headless | `tests/unit.test.ts`, `tests/project.test.ts` |
| Script Sync naming and ownership | verified-headless | `tests/project.test.ts` |
| Sourcemap identical to `rojo sourcemap` 7.7.1 | verified-headless | golden files + live Rojo comparison in `tests/unit.test.ts` |
| Luau payloads: data isolation (long brackets), static code | verified-headless | fuzz + guard tests in `tests/unit.test.ts` |
| Content hash identical in Node and Luau | verified-headless | `tests/unit.test.ts` (runs the Luau in Lune) |
| Diff/plan engine: managed marker, conflicts, ambiguity, adopt, class change, determinism | verified-headless | `tests/project.test.ts`, `tests/e2e-push.test.ts` |
| Push: dry run, confirm by plan hash, snapshot, apply, read-back, idempotence | verified-headless (MockStudio) | `tests/e2e-push.test.ts` |
| Push against real Studio (`execute_luau` Edit, Source writes) | unverified | VERIFY-ON-DESKTOP steps 4-5 |
| Script Source via `ScriptEditorService:UpdateSourceAsync` | unverified | Lune lacks the service; selftest records the path used |
| ChangeHistoryService recording (Studio Undo of a push) | unverified | Lune lacks the methods (selftest reports `false` there, correctly); VERIFY step 6a |
| `multi_edit` fallback for sandboxed `execute_luau` | verified-headless (MockStudio, assumed schema) / unverified in Studio | `tests/studio-tools.test.ts`; Studio's real schema captured by selftest |
| Never deletes unmanaged instances (without explicit flag) | verified-headless (MockStudio) | `tests/e2e-push.test.ts`, selftest check `safety.refuse_unmanaged_delete` |
| Never calls `save_place` / publish | verified-headless | `tests/e2e-push.test.ts` call log; guard tests |
| Pull: scripts into files, adoption of existing places, path sanitizing | verified-headless (MockStudio) | `tests/e2e-push.test.ts`, `tests/adopt.test.ts`, `tests/unit.test.ts` |
| Pull scope `all` (non-script instances, curated properties) | verified-headless (partial) | capture payload exercised in e2e; property coverage limited by design |
| Snapshot restore (RGblox undo) | verified-headless (MockStudio) | `tests/e2e-push.test.ts`, `tests/studio-tools.test.ts` |
| Target selection: no guessing with several Studios | verified-headless (MockStudio) | `tests/studio-tools.test.ts` |
| `list_roblox_studios` output parsing | verified-headless against the shape in Roblox's eval mocks; unverified against real Studio | `tests/unit.test.ts` |
| StudioMcpStdioTransport launching `mcp.bat` / `StudioMCP` | unverified | VERIFY steps 2, 4 |
| Coexistence with Roblox's plugin registration | unverified | VERIFY step 10 |
| Plan-only transport (payloads via Roblox's tools) | verified-headless (MockStudio) | `tests/studio-tools.test.ts` |
| verify_static ladder: schema, StyLua, selene, luau-lsp (Roblox types + sourcemap), Lune tests | verified-headless (real binaries in CI) | `tests/ladder.test.ts`, `tests/templates.test.ts` |
| Pinned + checksummed Roblox definitions | verified-headless (checksum recorded); download path unverified on Desktop | `src/verify/definitions.ts`, CI install script |
| PostToolUse format/lint/analyze hook, fails open | verified-headless | `tests/ladder.test.ts` |
| PreToolUse guard decisions | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts` |
| Guard prompts shown by Claude Code (`[plugin:rgblox]`) | unverified | VERIFY step 9 |
| Handoff (ADR-012): no asks, publish and forged-payload denies kept, never `allow`; Claude Code hands off only when the hook input says `bypassPermissions` (auto mode still asks, no environment switch), Antigravity only with `RGBLOX_GUARD=handoff`; RGblox dry runs and, in bypass, every prompt carry a handoff note; skills, rules and server instructions leave nothing to approve in handoff; `rgblox_status.guard` and server instructions follow `.mcp.json`'s `bypass` | verified-headless | `tests/unit.test.ts` ("guard handoff mode"), `tests/bundle.test.ts`, `tests/studio-tools.test.ts`; `claude plugin validate --strict` passes |
| Handoff in a live client (a bypass-permissions session gets no RGblox prompt, the notes, and no questions from Claude; an auto-mode session still gets the prompt; Antigravity's `RGBLOX_GUARD`) | unverified | VERIFY step 9b |
| Playtest scenario runner | verified-headless (MockStudio, assumed `start_stop_play` schema) / unverified in Studio | `tests/studio-tools.test.ts`; VERIFY step 8 |
| Studio selftest tool | verified-headless (MockStudio) / unverified in Studio | `tests/studio-tools.test.ts`; VERIFY step 4 |
| `rojo_build` adapter, rojo-mode push refusal, sourcemap write containment | verified-headless (Rojo 7.7.1 in CI) | `tests/rojo.test.ts` |
| Skills trigger as intended (250 cases: 228 trigger + 22 outcome across 22 skills) | verified-headless (sample of 11 eval cases run 2026-11-30, before `animation`/`vfx` existed; trigger corpus generated/checked in CI) | `evals/README.md`, `scripts/gen-evals.mjs --check`; full paid suite not yet run |
| `init` templates pass the full ladder | verified-headless | `tests/templates.test.ts` |
| Luau examples in skill references type-check | verified-headless | `tests/templates.test.ts` |
| Antigravity plugin manifest, MCP config, hooks, rules, 22 skills & 5 agents valid | verified-headless (`check-plugin.mjs`); `agy` last run before `animation`/`vfx`/`animator` | `scripts/check-plugin.mjs` (22 skills, 20 tools); `agy plugin validate --json plugins/rgblox` with 20 skills & 4 agents: 0 errors, only `.mcp.json` & `hooks/hooks.json` multi-tool warnings (`agy` not available where the new skills were written) |
| Dual-protocol hooks (Claude Code & Antigravity camelCase `PreToolUse`/`PostToolUse`) + `PLUGIN_DATA` cache fallback | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts` |
| Token-saver mode (`skill_load`, `compact_prompt`, compact tool schemas, `token-saver` skill) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| Parametric 3D modeling compiler (19 primitives + micro-detailing) + trending kits + 12-rule spatial/Future-lighting/streaming QA (`model_build`, `modeling-3d`, `builder-3d`) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| AAA World building engine (6 biomes, 8 Future lighting/Clouds moods, procedural Terrain Luau, 8-rule World QA) (`world_build`, `world-lighting`, `builder-3d`) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| ForgeGUI-inspired GUI compiler + 10 themes + 17 screen kits + 9-slice + Luau tween controller + 19-rule WCAG/UX QA incl. the no-emoji error and write refusal (`gui_build`, `ui`, `ui-designer`) | verified-headless | `tests/unit.test.ts`, `tests/gui-design.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| 64 original icons (27 system, 37 content) on a 24-unit grid, checked definitions; native icons from GuiObjects; icon nodes and icons in buttons, currency pills, bars, toasts and slots; `unknown-icon` and `icon-atlas-missing` QA (`gui_build`, ADR-013) | verified-headless | `tests/gui-design.test.ts`, `tests/motion.test.ts` (Rojo builds and Lune-run builders of icon screens) |
| Icon atlas renderer: own rasterizer and PNG encoder, 8 finishes: `3d` by default (exact signed distances of the icon shapes lit from the top left in two soft steps with OKLCH tones, thin walls toward the top left, open knock holes, white glints on content icons, grey system icons, navy outline), `chunky` (the owner's first reference look), silhouettes, SVG per icon, manifest with sha256; `gui_build mode: "icons"` renders (again in the finish and cell the manifest records, unless asked for others), records the uploaded id and keeps it while a render has the same pixels (whatever zlib does to the bytes); the dry run reports the plan; malformed manifests are refused with the reason | verified-headless | `tests/raster.test.ts`, `tests/gui-design.test.ts` |
| Icons in Studio: native icon shapes (rotation, `UIGradient` half cuts, aspect), leading-icon buttons (`UIFlexItem`), atlas upload with `upload_image` and atlas cells (`ImageRectOffset`, `ImageColor3` tint), how the `3d` finish reads at phone size | unverified | VERIFY step 15 |
| GUI styles and palettes: 10 styles (`UIShadow` shadows, strokes, shading, optional gloss, tactical rail, ornate border), OKLCH palette generator from 1-3 game colours with 7:1 text contrast, 12 palettes, the ten themes retuned (no old utility-palette colour, no indigo or violet accent), layered theme input with errors for unknown names, nested corner radii (`gui_build`, ADR-013) | verified-headless | `tests/gui-style.test.ts`, `tests/motion.test.ts` (Rojo builds, Lune-run builders and luau-lsp `--!strict` for every style) |
| Styles in Studio: `UIShadow` look (hard, soft, glow, also on `CanvasGroup` panels), rims, rail, inner border, pixel font, own-colour palettes | unverified | VERIFY step 16 |
| GUI screens and anti-slop QA: `main-menu`, `pause`, `results`, `codes` and `rebirth` (built in every theme and style without filler copy, glyph buttons, font overload or over-round inner corners; the visible top-level pieces of every template stay apart at phone, tablet and desktop sizes (most templates have one such piece; nested pieces are checked where tests name them), the HUD docks clear of the bottom bars); `placeholder-copy`, `font-overload`, `radius-nesting` and `text-glyph-button` QA; `display` and `body` font roles; bar fills from `variant`, bar labels clear of the bar's icon on bars of any shape; dry runs show each native icon as one node and a Luau build by its line count (`gui_build`, ADR-013) | verified-headless | `tests/gui-design.test.ts`, `tests/gui-style.test.ts`, `tests/unit.test.ts`, `tests/native-push.test.ts`, `tests/motion.test.ts` (Rojo builds of every template) |
| Screens in Studio: the five new screens on phone, tablet and desktop, display fonts in titles, bar labels beside their icons, HUD docks clear of the hotbar and ability bar | unverified | VERIFY step 17 |
| Rojo-optional adaptive Luau builders (`luau-emit.ts`: `--!strict` Luau or `.model.json` via `format: "auto"`) | verified-headless | `tests/unit.test.ts`, `tests/bundle.test.ts` |
| Extended 3D/PBR/VFX/Lighting/Constraint/GUI codecs (`Rect`, `NumberSequence`, `ColorSequence`, `PhysicalProperties`, refs); Rojo-canonical sequences and implicit enums, both sequence forms accepted on push | verified-headless (value comparison, real `rojo build`) / unverified in Studio | `tests/unit.test.ts`, `tests/motion.test.ts`, `src/luau/payloads.ts`, ADR-011 |
| Generated GUI and 3D models render in a real Roblox session | verified-in-studio (owner report R1) | `docs/VERIFY-ON-DESKTOP.md` owner report R1: `gui_build` + `model_build` via Antigravity (Gemini 4 Neon, effort Xhigh) in the owner's game; screenshots in `docs/evidence/`. Does not show transport, file format, Studio version or phone/tablet layouts |
| RGblox used for game development in live Roblox Studio | verified-in-studio (owner reports R1, R2, R3) | `docs/VERIFY-ON-DESKTOP.md` owner reports: R1 and R2 show RGblox output in the owner's games, R3 is the owner's confirmation that RGblox is used for development in Studio. The finer checks (push transport, Studio Undo, conflicts, guard prompts, several Studios) have rows of their own |
| Antigravity + live Roblox Studio desktop integration | verified-in-studio (owner reports R1, R3) | R1 shows the builders in use from Antigravity in the owner's game; R3 confirms development use in Studio. VERIFY steps 1-11 not yet run as a checklist |
| Claude Code Desktop + live Roblox Studio desktop integration | verified-in-studio (owner reports R2, R3) | `docs/VERIFY-ON-DESKTOP.md` owner report R2: RGblox's slash VFX and sword-slash animation, built from a Claude Code session (Claude Opus 5.5, effort max), are used directly in the owner's game project, as the owner confirms; screenshots in `docs/evidence/`. Transport not shown; VERIFY steps 1-15 not yet run |
| Every builder output builds with `rojo build` 7.7.1 (anim packs, VFX presets and variants, 3D templates, GUI templates in every theme and style, world biomes) | verified-headless (Rojo 7.7.1 in CI) | `tests/motion.test.ts` |
| Luau builder scripts parse and run (VFX and animation builders execute in Lune, refs and markers wired; trees past Luau's 200-local limit, such as a 718-instance animation pack, build too) | verified-headless | `tests/motion.test.ts` |
| Character animation compiler: 22 R15/R6 generators x 3 styles, 6 packs, custom clips and custom rigs, markers, 13-rule Anim QA (`anim_build`, `animation`, `animator`) | verified-headless | `tests/motion.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| AnimGraph config/driver and IK driver generation; `AnimGraph` and `IKRig` runtimes type-check (`--!strict`), lint and format; graph logic (conditions, transitions, blend weights, marker specs) | verified-headless (static checks + pure logic in Lune) | `tests/motion.test.ts` |
| Animation playback in Studio (Animator, blend, actions, marker events, `KeyframeSequenceProvider` preview, IKControl solving) | verified-in-studio (owner report R2, partial) / rest unverified | Owner report R2: a sword-slash animation made with RGblox is used directly in the owner's game, as the owner confirms (the screenshot shows rig poses). AnimGraph blending, actions, marker events, preview and IK: VERIFY step 13 |
| Niagara-style VFX compiler: 28 presets, 14 aura variants, particles/beam/trail/shell emitters, 10 timeline events, scalability, 13-rule VFX QA (`vfx_build`, `vfx`, `animator`) | verified-headless | `tests/motion.test.ts`, `tests/bundle.test.ts`, `scripts/check-plugin.mjs` |
| `VfxPlayer` runtime type-checks, lints and formats; template names, quality scaling, timeline scheduling and cleanup time | verified-headless (static checks + pure logic in Lune) | `tests/motion.test.ts` |
| VFX rendering in Studio (emitters, built-in textures, follow, beams to targets, shake, culling, budget) | verified-in-studio (owner report R2, partial) / rest unverified | Owner report R2: RGblox's beam and glow render in Studio and the reworked slash wave is used in the owner's game, as the owner confirms; burst particles do not run in Edit mode (they need `VfxPlayer` in Play). R2 also found `slash-arc` rendering as a vertical ribbon (with FaceCamera off, a Beam's width follows the attachments' Y axis, which stood normal to the arc); fixed by making it camera-facing, with `tests/motion.test.ts` rejecting any bent Beam whose width stands normal to its arc (verified headless; Studio re-check is VERIFY step 14.4). Follow, shake, culling and budget: VERIFY step 14 |
