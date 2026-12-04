# RGblox

**Build, design, and verify Roblox games directly from Git using Claude Code or Google Antigravity.**

`v0.1.0-alpha` · `MIT` · `Claude Code & Google Antigravity` · `Rojo Optional` · `20 MCP Tools · 22 Skills · 5 Agents`

> **[Bahasa Indonesia (`README.id.md`)](README.id.md)** · **[Plugin README](plugins/rgblox/README.md)** · **[Capabilities Matrix](docs/CAPABILITIES.md)** · **[Desktop Verification](docs/VERIFY-ON-DESKTOP.md)** · **[Threat Model](docs/threat-model.md)**

Your project folder (in Git) is the single source of truth; Roblox Studio acts as the live runtime target synced over Studio's built-in MCP server. **Rojo is completely optional**—native/Script-Sync projects get first-class `--!strict` Luau builders automatically (`format: "auto"`), while existing Rojo projects seamlessly keep `.model.json` and `rojo_build` workflows.

## Install in 3 steps

You need **Roblox Studio** and **Claude Code** (the **Code** tab of the Claude desktop app, or the `claude` app in a terminal). There is nothing to configure.

1. **Install Node.js** (free; RGblox runs on it): download the **LTS** installer from [nodejs.org](https://nodejs.org) and click through it. Skip this if `node --version` already shows 22 or newer.
2. **Let Studio talk to AI tools**: in Roblox Studio, open your place, then **Assistant > ⋯ > Manage MCP Servers** and turn on **Enable Studio as MCP server**.
3. **Add RGblox to Claude Code**: type this in a Claude Code chat, confirm, and pick **User** when it asks where to install:
   ```text
   /plugin install rgblox --marketplace RidTheWann/RGblox
   ```
   If the desktop app says the command isn't available there, run this in a terminal instead (needs the `claude` terminal app; the desktop app picks it up too):
   ```bash
   claude plugin install rgblox --marketplace RidTheWann/RGblox
   ```

That's it. Start a new Claude Code session in your game's folder and say **"check my RGblox setup"**. Then ask for what you want, for example "make a coin HUD" or "add a sword slash effect", and approve the plan RGblox shows you before it changes your place.

- **Google Antigravity** instead of Claude Code: `agy plugin install https://github.com/RidTheWann/RGblox`, then step 2.
- **Let Claude work without stopping to ask**: run Claude Code with **bypass permissions** (desktop app: turn it on in Settings, then choose it in the mode menu; terminal: `claude --dangerously-skip-permissions`). RGblox then stops asking too: Claude syncs, runs code and settles conflicts by itself and tells you what it changed; publishing stays blocked. Use it on a place you can restore. In every other mode, Auto included, RGblox asks before it changes your place.

> [!NOTE]
> **Status (`0.1.0-alpha`)**: RGblox is **used for game development in live Roblox Studio**, from Google Antigravity and Claude Code Desktop (owner reports R1-R3 in [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md)). Everything testable without a GUI client (diff/push plans, MockStudio/Lune payloads, Luau verification ladder, 3D/UI/World/animation/VFX compilers, Luau runtimes, and plugin contracts) is verified headless in CI (**291 automated tests**, **233 trigger + 22 outcome evals**). Finer Studio checks that real use has not shown yet (the push transport, Studio Undo of a push, conflicts, guard prompts and handoff, several Studios, and the newest GUI icons, styles and screens) stay `unverified` until the checklist in that file covers them. See [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md).
>
> **Field report R1 (2026-12-03)**: the owner used `gui_build` and `model_build` from **Google Antigravity** (Gemini 4 Neon, effort Xhigh) on a live game, and the generated HUD and voxel models rendered in Roblox ([screenshots](docs/evidence/)). This proves the rendering it shows, not the rest of the checklist.
>
> **Field report R2 (2026-12-04)**: the owner used RGblox from **Claude Code Desktop** with **Claude Opus 5.5** (effort max) directly in their game project: a sword-slash wave and slash animation built with RGblox are part of the game ([screenshots](docs/evidence/)). The session also found that an RGblox bent Beam rendered as a vertical ribbon rather than a crescent (fixed since: `slash-arc` now faces the camera; the Studio re-check is VERIFY step 14.4). This proves the use it shows, not the rest of the checklist.

---

## Architecture

```text
+-----------------------------------+       +----------------------------------------+       +---------------------+
|   Claude Code / Antigravity       | <---> |  RGblox Plugin + Bundled MCP (20 tools)| <---> | Roblox Studio MCP   |
|   22 Skills · 5 Agents · Guards   |       |  Diff/Push · Verify · 3D · World · GUI |       | Live Place Target   |
|                                   |       |  Animation · VFX · Luau runtimes       |       |                     |
+-----------------------------------+       +----------------------------------------+       +---------------------+
                 ^                                              ^
                 |                                              |
                 +------- Git Project Folder (Source of Truth) -+   (Rojo adapter optional: active only in Rojo projects)
```

---

## Core Capabilities

### 1. Deterministic Studio Sync & Undo
- **Dry-run by default**: `studio_diff` and `studio_push` compute deterministic `plan_hash` approvals before modifying anything in Studio.
- **Safe round-trips**: managed markers (`RGbloxManaged`), automatic pre-push snapshots (`snapshot_create` / `snapshot_restore`), conflict detection on Studio-side edits, and safe pull (`studio_pull`).

### 2. Headless Verification & Playtesting
- **`verify_static` ladder**: Schema validation, StyLua, selene, `luau-lsp` (with pinned Roblox `globalTypes.d.luau` and Rojo-free `sourcemap_generate`), and Lune unit tests.
- **`verify_playtest`**: Executes JSON playtest scenarios against live/mock Studio instances.

### 3. Micro-Detailed 3D Modeling Engine (`model_build`)
- **19 parametric primitives**: `part`, `group`, `room` (with `detailPass` interior pilasters & cornices), `stairs`, `arch`, `stack`, `wheel`, `tube`, `wedge`, `pillar`, `tree`, `fence`, `light_fixture` (volumetric beams), `catenary`, `boulder`, `dome`, `frame_trim`, `prop_cluster` (`CanCollide=false, CanQuery=false`), and `hinge_door` (`HingeConstraint` Servo + `ProximityPrompt`).
- **8 trending genre kits & 8 style palettes**: `horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`.
- **Rich surface/VFX & streaming metadata**: `SurfaceAppearance` PBR, `Decal`, `Texture`, `ParticleEmitter`, `Fire`, `SpawnLocation`, and auto `ModelStreamingMode: "Atomic"` (`12–120` part Models).
- **12-Rule Spatial QA**: catches `z-fighting`, floating parts, R15 scale errors, shadow light overload (`> 6`), Neon over-bloom (`> 20`), decorative collision waste, and missing `Atomic` streaming.

### 4. AAA World Building, Terrain & Future Lighting (`world_build`)
- **6 Grade-A biomes**: `tropical-island`, `cyber-city-hub`, `japanese-sanctuary`, `haunted-manor-grounds`, `tactical-arena`, `fashion-plaza`.
- **8 `Future` lighting & `Clouds` moods**: `golden-hour`, `cyberpunk-night`, `stylized-day`, `horror-fog`, `cozy-dusk`, `arctic-crisp`, `volcanic-ember`, `glam-pastel` — emitting both Rojo `LightingRig` trees and `--!strict` `luauApplier` scripts.
- **Procedural `Workspace.Terrain` generator**: `--!strict` Luau using `math.noise`, spawn-flattening, shoreline water tuning, and chunked `task.wait()` yields (160 columns per yield).
- **8-Rule World QA (`0–100`, Grade `A–F`)**: enforces 10–30s sightlines to a tall hero landmark, spawn clearance (`spawn-clutter`), non-overlapping zones, atmosphere presence, shadow-light budget, and streaming modes.

### 5. ForgeGUI-Inspired Native UI Engine (`gui_build`)
- **10 Base-Frame themes**: `glam`, `cozy`, `simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`, each with its own colours, style and fonts. None defaults to an indigo or violet accent.
- **10 styles and 12 palettes**: `flat`, `glossy`, `bevel`, `neon`, `sticker`, `chunky` (thick outline, hard drop shadow, cel shading), `soft`, `tactical`, `pixel` and `ornate`, with shadows drawn by `UIShadow`. Use a curated `palette` or `palette_from` with one to three of your game's own colours: the accent stays exact and the rest is generated in OKLCH with readable text contrast. Layer them as `{ base, style, palette or palette_from, tokens }`. Nested corners always shrink inside their parent.
- **17 screen kits & 19 components**: `hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`, `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`, `main-menu`, `pause`, `results`, `codes`, `rebirth`. Titles use the theme's display font and body text its body font; bars take their fill from a theme colour (`variant`).
- **Production polish**: optional gloss highlights, 9-slice `SliceCenter`/`SliceScale`, responsive `UIScale` / `UIAspectRatioConstraint` / `UITextSizeConstraint`, `--!strict` `TweenService` + Esc/gamepad controller, and **19-rule WCAG & multi-viewport UX QA** (`A–F`). Emoji and pictographic symbols in GUI text or names are an error, and `gui_build` refuses to write them. Four rules catch the tells of generated UI: filler copy (lorem ipsum, "Item 1"), more than three fonts, inner corners as round as their parent's, and buttons that are a typed symbol instead of an icon.
- **64 original icons** (27 system, 37 content) on a 24-unit grid: icon nodes, and icons in buttons, currency pills, bars, toasts and item slots. They draw natively from Frames with no upload, or come from one icon atlas (`mode: "icons"`: PNG, SVGs and a manifest; a `3d` finish by default: thick icons lit from the top left with white glints and a navy outline, plus `chunky`, silhouettes and five more) that you upload to Roblox once. Close and add buttons use real icons, not the letters "X" and "+".

### 6. Character Animation Engine (`anim_build`)
- **22 procedural R15/R6 clips** in `smooth`, `snappy` or `weighty` timing: locomotion (`idle`, `walk`, `run`, `jump`, `fall`, `land`, `climb`), combat (`punch`, `combo-3`, `sword-slash`, `slap`, `throw`, `grab`, `carry`, `block`, `hit-react`, `knockdown`), emotes (`wave`, `cheer`, `dance`) and creatures (`pet-hop`, `pet-float`); 6 packs (`locomotion`, `brawler`, `sword-fighter`, `steal-and-slap`, `emotes`, `pet`).
- **Custom keyframe clips and custom rigs** with gameplay markers (`Hit`, `TrailOn`, `Release`...), upper-body layering, mirroring and intensity.
- **AnimGraph** (Anim Blueprint-style state machine with a speed blend space, action slots and marker-driven VFX) and **IKRig** (foot planting, head look-at, hand reach on `IKControl`), both static `--!strict` runtimes.
- **13-rule Anim QA** (`A–F`): loop pops, root drift, joint limits, pose snaps, missing anticipation or hit markers, priorities. Publishing clips stays a manual Studio step.

### 7. Niagara-Style VFX Engine (`vfx_build`)
- **Systems, not single emitters**: particles, beams, trails and shells with spawn/shape/init/update/render settings, lights, a 10-event timeline (`burst`, `tween`, `flash`, `shake`, `highlight`, `jitter`...) and low/medium/high scalability.
- **28 presets** across combat, magic, sci-fi, environment, rewards and movement, plus **14 mutation-aura variants** (`common`…`mythic`, `gold`, `diamond`, `rainbow`, `glitch`, `galaxy`...). Re-theme any preset with `palette`, `scale` and `intensity`; bundle several into one folder.
- **`VfxPlayer` runtime**: play at a part, attachment, model or position, follow targets, beams to moving targets, quality tiers, distance culling, an active budget, accessible camera shake and automatic cleanup.
- **13-rule VFX QA** (`A–F`): particle budget, overdraw, missing attachments, light overload, dead emitters, one-shots that never end, placeholder textures.

### 8. Token-Saver Mode (`compact_prompt` & `skill_load`)
- Minimal 1-line MCP tool schemas + concise `<rgblox_rules>` + on-demand `skill_load` (loads skill/reference docs without frontmatter overhead).
- 12 shorthand compilers (`c:`, `3d:`, `ui:`, `w:`, `a:`, `fx:`, etc.) and automatic prose stripping around code fences — while keeping all dry-run and confirmation safety gates strictly enforced.

---

## Setup details

**Requirements**: Node.js 22+, Roblox Studio (signed in) with **Enable Studio as MCP server** turned on, and **Claude Code** 2.1.295 or later (the guard blocks a Studio write when the guard itself fails only from 2.1.295) or **Google Antigravity** (App, CLI, or IDE).

- **Other ways to install**: in the desktop app, **+** > **Add plugins** lists plugins from marketplaces you have added. In a terminal with Claude Code older than 2.1.292, add the marketplace first:
  ```bash
  claude plugin marketplace add RidTheWann/RGblox
  claude plugin install rgblox@rgblox
  ```
  Google Antigravity: `agy plugin install https://github.com/RidTheWann/RGblox` (or copy `plugins/rgblox` to `.agents/plugins/rgblox`).
- **Recommended alongside**: Roblox's official **Roblox Studio** plugin/MCP server for interactive playtest and inspection tools.
- **Start a game folder**: `/rgblox:init new MyGame` (Claude Code) or `/init new MyGame` (Antigravity); use `adopt` for an existing project.
- **Optional extra checks**: install [Rokit](https://github.com/rojo-rbx/rokit), then run `rokit install` in the game folder for StyLua, selene, luau-lsp and Lune. RGblox works without them.
- **Check your setup**: ask `"check my RGblox setup"` (`doctor`).
- **Day to day**: generate scripts, 3D models, GUIs, worlds, animations or VFX -> run `/rgblox:push` (or `/push`) -> check the dry-run plan and its `plan_hash` -> approve it.

---

## Plugin Surface Reference

### MCP Tools (20)

| Category | Tools |
| --- | --- |
| **Project & Status** | `project_inspect`, `project_validate`, `sourcemap_generate`, `rgblox_status`, `rojo_build` *(Rojo projects only)* |
| **Studio Sync & Recovery** | `studio_diff`, `studio_push`, `studio_pull`, `snapshot_create`, `snapshot_restore`, `studio_selftest` |
| **Verification** | `verify_static`, `verify_playtest` |
| **Builders (`.model.json` / `--!strict` Luau)** | `model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build` |
| **Token Optimization** | `skill_load`, `compact_prompt` |

### Skills (22) & Agents (5)

- **P0 Core**: `init`, `doctor`, `push`, `verify`, `luau-core`, `studio-safety`
- **P1 Workflows**: `pull`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter` *(optional)*, `modeling-3d`, `world-lighting`
- **P2 Polish & Growth**: `ui`, `animation`, `vfx`, `assets`, `perf`, `monetization`, `release`, `selftest`, `token-saver`
- **Specialized Subagents**: `rgblox:reviewer` (read-only Luau & security review), `rgblox:playtester`, `rgblox:builder-3d` (`model_build` + `world_build` artist), `rgblox:ui-designer` (`gui_build` UX architect), `rgblox:animator` (`anim_build` + `vfx_build` animator and VFX artist)

### Token-Saver Shorthands

| Prefix / Command | Target | Contract |
| --- | --- | --- |
| `c:` / `/code` | Code generation | Single complete fenced block (`--!strict` Luau by default) |
| `e:` / `/explain` | Quick explanation | Answer first, <= 3 lines |
| `f:` / `/fix` | Bug fix | Minimal diff or fenced fix only |
| `r:` / `/review` | Code review | Bullets only: `file:line severity - issue -> fix` |
| `v:` / `/verify` | Static checks | Runs `verify_static`, 1 line per step |
| `p:` / `/push` | Studio sync | Dry-run `studio_push`, prints `plan_hash` & deletes, waits for approval (handoff: applies without asking) |
| `d:` / `/doctor` | Diagnostics | Compact table via `rgblox_status` |
| `3d:` / `/model` | 3D asset | R15 silhouette -> `model_build` (19 kinds) -> fix 12-rule QA -> output |
| `ui:` / `/ui` | Game GUI | Theme + style + palette -> `gui_build` (icons, no emoji) -> QA grade A -> output + controller |
| `w:` / `/world` | World & Lighting | Biome + 10–30s sightlines + `Future` lighting + Terrain -> `world_build` -> QA grade A |
| `a:` / `/anim` | Character animation | Generator/pack + style -> `anim_build` -> Anim QA grade A -> clips + AnimGraph |
| `fx:` / `/vfx` | VFX | Preset/variant + palette -> `vfx_build` -> VFX QA grade A -> template + `VfxPlayer` |

---

## Safety Guarantees

- **Dry-run & approval token**: `studio_push`, `studio_pull`, `snapshot_restore`, and `studio_selftest` preview changes first and require an exact confirm value (the recomputed `plan_hash`, `pull_hash` or `restore_hash`; `"run-selftest"` for the selftest). Builder tools (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`) default to `write: false`, strictly contain written paths inside the project root, and never overwrite scripts or runtimes they did not write.
- **No accidental publish or save**: RGblox never calls `save_place` or publish endpoints and never uploads animations or assets; the PreToolUse guard denies Open Cloud publish/version POSTs and, in its default mode, asks before destructive `execute_luau`, permanent uploads, or Studio writes (`onFailure: "block"`).
- **Handoff only under bypass permissions**: in Manual, Accept edits, Plan and Auto modes the guard prompts before confirmed Studio writes, risky Luau, saves, uploads and Open Cloud writes (in `dontAsk` those prompts become refusals), and Claude waits for your yes before it applies a plan. Start Claude Code with **bypass permissions** and RGblox hands off completely: no RGblox prompts and no questions from Claude, which applies plans, settles conflicts, deletes unmanaged instances and makes permanent writes (uploads, generation, Open Cloud) on its own and reports them with snapshot ids for undo (earlier versions prompted in bypass sessions too). Only publishing stays blocked, and forged RGblox payloads are refused. Only you can start a session with bypass permissions (a project's settings cannot), so there is nothing to configure. Google Antigravity has no such mode: set `RGBLOX_GUARD=handoff` in the environment that starts it, never in a project file ([ADR-012](docs/adr/ADR-012-guard-handoff-mode.md)).
- **Zero unmanaged deletes & zero telemetry**: Managed deletes only target `RGbloxManaged` instances; Studio content and tool outputs are treated as untrusted data; only opt-in checksummed download is `globalTypes.d.luau`. See [`docs/threat-model.md`](docs/threat-model.md).

---

## Repository Layout & Documentation Index

| Path | Purpose |
| --- | --- |
| [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json) | Claude Code marketplace manifest (`rgblox`) |
| [`plugins/rgblox/`](plugins/rgblox/README.md) | Dual-provider plugin (Claude Code & Antigravity): skills, agents, rules, hooks, configs, bundled `dist/`, evals |
| [`packages/mcp-server/`](packages/mcp-server/) | TypeScript MCP server source, hooks, MockStudio, tests |
| [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) | Evidence-backed status table (`verified-headless`, `verified-in-studio`, `unverified`) |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Phase checklist (Phases 0–14) & readiness gate |
| [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) | Step-by-step live Studio verification runbook & owner reports |
| [`docs/evidence/`](docs/evidence/) | Screenshots behind owner reports (R1: GUI and 3D builders in Antigravity; R2: slash VFX, rig poses and the game in Play from a Claude Code session) |
| [`docs/threat-model.md`](docs/threat-model.md) | STRIDE threat model & security controls (T1–T22) |
| [`docs/adr/`](docs/adr/) | Architecture Decision Records (`ADR-001` through `ADR-013`) |
| [`evals/README.md`](evals/README.md) | Eval harness & 255-case corpus (233 trigger + 22 outcome) documentation |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Permissive-only bundled dependency inventory & prior-art attributions |

<details>
<summary><strong>Architecture Decision Records (ADR-001 to ADR-013)</strong></summary>

1. [ADR-001: Language and Packaging](docs/adr/ADR-001-language-and-packaging.md)
2. [ADR-002: MCP Tools and Transport](docs/adr/ADR-002-mcp-tools-and-transport.md)
3. [ADR-003: Project Folder Layout](docs/adr/ADR-003-project-folder-layout.md)
4. [ADR-004: Plugin Surface and Safety](docs/adr/ADR-004-plugin-surface-and-safety.md)
5. [ADR-005: Antigravity Support](docs/adr/ADR-005-antigravity-support.md)
6. [ADR-006: Token-Saver Mode](docs/adr/ADR-006-token-saver-mode.md)
7. [ADR-007: 3D Modeling Engine](docs/adr/ADR-007-3d-modeling-engine.md)
8. [ADR-008: ForgeGUI-Inspired GUI Engine](docs/adr/ADR-008-forgegui-inspired-gui-engine.md)
9. [ADR-009: Rojo Optional and Trending 3D/GUI Kits](docs/adr/ADR-009-rojo-optional-and-trending-3d-gui-kits.md)
10. [ADR-010: World Building and Micro-Detail 3D](docs/adr/ADR-010-world-building-and-micro-detail-3d.md)
11. [ADR-011: Character Animation and Niagara-Style VFX](docs/adr/ADR-011-character-animation-and-vfx-engine.md)
12. [ADR-012: Guard Handoff Follows Bypass Permissions](docs/adr/ADR-012-guard-handoff-mode.md)
13. [ADR-013: GUI Design System, Original Icons and the No-Emoji Rule](docs/adr/ADR-013-gui-design-system-icons-no-emoji.md)

</details>

---

## Development & Verification

```bash
cd packages/mcp-server
npm ci --ignore-scripts
npm run typecheck
npm run build                      # Regenerate plugins/rgblox/dist (CI checks drift & permissive licenses)
npm run check-bundle
node scripts/gen-runtime.mjs --check  # Embedded Luau runtimes match src/luau/runtime/*.luau
npm test                           # Install Lune/StyLua/selene/luau-lsp/Rojo on PATH for all 291 tests

cd ../..
node packages/mcp-server/scripts/dump-tools.mjs
node scripts/gen-evals.mjs --check
node scripts/check-plugin.mjs
agy plugin validate --json plugins/rgblox
```

License: **MIT** ([`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)).
