<p align="center">
  <img src="docs/evidence/headless/banner.png" alt="RGblox: build Roblox games by asking an AI, and approve every change before it reaches your place" width="100%">
</p>

<p align="center">
  <a href="https://github.com/RidTheWann/RGblox/actions/workflows/ci.yml"><img src="https://github.com/RidTheWann/RGblox/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-0.8.0-2dd4bf" alt="Version 0.8.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2dd4bf" alt="MIT license"></a>
  <a href="https://github.com/RidTheWann/RGblox/stargazers"><img src="https://img.shields.io/github/stars/RidTheWann/RGblox?style=flat&logo=github&color=fbbf24" alt="GitHub stars"></a>
  <a href="https://github.com/RidTheWann/RGblox/graphs/contributors"><img src="https://img.shields.io/github/contributors/RidTheWann/RGblox?color=2dd4bf" alt="Contributors"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-2dd4bf" alt="Pull requests welcome"></a>
  <a href="https://github.com/sponsors/RidTheWann"><img src="https://img.shields.io/badge/sponsor-RidTheWann-ea4aaa?logo=githubsponsors&logoColor=white" alt="Sponsor RidTheWann"></a>
  <br>
  <img src="https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Google%20Antigravity-2dd4bf" alt="Works with Claude Code and Google Antigravity">
</p>

<p align="center">
  <b>English</b> · <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="#get-started-in-3-steps">Install</a> ·
  <a href="#see-it-in-action">Proof</a> ·
  <a href="#your-place-stays-safe">Safety</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#contributing">Contributing</a> ·
  <a href="#security">Security</a> ·
  <a href="#sponsor">Sponsor</a> ·
  <a href="docs/CAPABILITIES.md">Capabilities</a>
</p>

---

## What is RGblox?

**RGblox is a free add-on for AI coding assistants ([Claude Code](https://claude.com/claude-code) and Google Antigravity) that lets you build a Roblox game by describing what you want in plain words.**

You say *"make a coin counter HUD"* or *"add a sword slash effect"*. The AI creates it in your game folder, RGblox checks its quality, and then shows you exactly what will change in Roblox Studio. **Nothing reaches your place until that plan is approved**, and RGblox saves an undo point before every change.

```mermaid
flowchart LR
    A["You ask<br/>in plain words"] --> B["AI + RGblox create it<br/>in your game folder"]
    B --> C["Quality check and<br/>a plan for Studio"]
    C --> D{"Approve<br/>the plan?"}
    D -- "Yes" --> E["Applied to Roblox Studio,<br/>checked, undo point saved"]
    D -- "Change it" --> B
```

**Who it is for:** Roblox creators who want an AI helper that can build UI, 3D models, worlds, animations, effects and scripts, without letting it change their game behind their back. You do not need to set up Rojo or any other tool.

## See it in action

### In real Roblox games

These screenshots come from the owner's own games in Roblox Studio and show parts made with RGblox ([owner reports R1, R2 and R4](docs/VERIFY-ON-DESKTOP.md)).

<table>
  <tr>
    <td width="50%"><img src="docs/evidence/2026-12-03-antigravity-gui-hud.jpg" alt="Game HUD built with gui_build: storm timer, cash counter, alert banners, a Welcome back popup, side menu and action buttons"></td>
    <td width="50%"><img src="docs/evidence/2026-12-03-antigravity-3d-models.jpg" alt="Voxel creatures, altars and leaderboard boards built with model_build"></td>
  </tr>
  <tr>
    <td><b>Game UI</b> (<code>gui_build</code>): HUD bars, alerts, a "Welcome back" popup, side menu and action buttons with key hints. Google Antigravity, R1.</td>
    <td><b>3D models</b> (<code>model_build</code>): voxel creatures, altars and leaderboard boards. Google Antigravity, R1.</td>
  </tr>
  <tr>
    <td><img src="docs/evidence/2026-12-04-claude-code-slash-vfx-variants.jpg" alt="Two variants of the RGblox sword-slash wave compared on a dark floor, with rigs in slash poses"></td>
    <td><img src="docs/evidence/2026-12-04-claude-code-slash-poses.jpg" alt="Rigs in sword-slash animation poses with glowing blades"></td>
  </tr>
  <tr>
    <td><b>Visual effects</b> (<code>vfx_build</code>): two versions of a sword-slash wave compared side by side. Claude Code, R2.</td>
    <td><b>Character animation</b> (<code>anim_build</code>): rigs in sword-slash poses. Claude Code, R2.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/evidence/2026-12-04-claude-code-game-play.jpg" alt="The owner's sword game in Play mode" width="77%">
  <img src="docs/evidence/2026-12-04-claude-code-session.jpg" alt="The Claude Code session that built the slash effect, followed from a phone" width="20%">
  <br>
  <sub>The owner's sword game in Play. Its slash wave and slash animation were built with RGblox, in the Claude Code session on the right (followed from a phone). R2.</sub>
</p>

<p align="center">
  <img src="docs/evidence/2026-12-05-voxel-pets-wolf.jpg" alt="A voxel white wolf with a red collar on a display pedestal, with a three-headed black hound and a golden bird behind it" width="32%">
  <img src="docs/evidence/2026-12-05-voxel-pets-hound.jpg" alt="A three-headed black voxel hound with glowing lava cracks on a display pedestal" width="32%">
  <img src="docs/evidence/2026-12-05-voxel-pets-bird.jpg" alt="A golden voxel bird with spread wings and a glowing halo on a display pedestal" width="32%">
  <br>
  <sub><b>3D models</b> in the owner's game in Studio: voxel pets (a white wolf, a three-headed lava hound and a golden bird with a halo) on display pedestals, with stalls behind them. Made with RGblox, per the owner. R4.</sub>
</p>

### Proof you can re-run yourself

The images below are not mock-ups. [`scripts/readme-evidence.mjs`](scripts/readme-evidence.mjs) starts the same RGblox server that ships in the plugin, talks to it over the real MCP protocol, points it at **MockStudio** (a stand-in for Roblox Studio whose Luau code runs in [Lune](https://github.com/lune-org/lune)), and copies every answer word for word. The raw record is in [`docs/evidence/headless/`](docs/evidence/headless/).

**Safe sync.** A change is only a plan until it is approved. A wrong approval code is refused; the right one applies the change, reads Studio back to check it and saves an undo snapshot.

<p align="center"><img src="docs/evidence/headless/safe-push.png" alt="Five recorded calls: see the plan, dry run, wrong approval refused, approved plan applied and verified, Studio in sync" width="92%"></p>

**Built-in quality checks.** Every builder grades its own result before writing anything, and shows its warnings (here a z-fighting warning on a 3D model, and a reminder to upload the icon image).

<p align="center"><img src="docs/evidence/headless/builders-qa.png" alt="Five builder dry runs with their quality grades: GUI A 95/100, 3D model 1 warning, world A 100/100, animation 100/100, VFX 100/100" width="92%"></p>

<table>
  <tr>
    <td width="42%" valign="top"><img src="docs/evidence/headless/icon-atlas.png" alt="The 64 core game icons rendered by gui_build in the pack finish"></td>
    <td width="58%" valign="top"><img src="docs/evidence/headless/tests.png" alt="npm test: 629 tests, 629 passed, 0 failed, 0 skipped, 128 suites"></td>
  </tr>
  <tr>
    <td valign="top"><b>246 original icons</b> (the 64 core ones shown), rendered by <code>gui_build</code> into one image you upload to Roblox once, here in the <code>pack</code> finish. Shown exactly as the tool wrote it.</td>
    <td valign="top"><b>629 automated tests</b>, run with the real Luau toolchain and Blender: all 629 pass; without Blender, as in CI, four skip. CI runs them on every pull request.</td>
  </tr>
</table>

## Get started in 3 steps

**You need:** Roblox Studio (Windows or macOS) and Claude Code: the **Code** tab of the Claude desktop app, or the `claude` command in a terminal. There is nothing to configure.

1. **Install Node.js** (free; RGblox runs on it). Download the **LTS** installer from [nodejs.org](https://nodejs.org) and click through it. Skip this if `node --version` already shows 22 or newer.
2. **Let Studio talk to AI tools.** In Roblox Studio, open your place, then go to **Assistant > ⋯ > Manage MCP Servers** and turn on **Enable Studio as MCP server**.
3. **Add RGblox to Claude Code.** Type this in a Claude Code chat, confirm, and pick **User** when it asks where to install:

   ```text
   /plugin install rgblox --marketplace RidTheWann/RGblox
   ```

   If the desktop app says that command is not available there, run this in a terminal instead (the desktop app picks it up too):

   ```bash
   claude plugin install rgblox --marketplace RidTheWann/RGblox
   ```

**That's it.** Start a new Claude Code session in your game's folder and say **"check my RGblox setup"**.

> [!IMPORTANT]
> **Installed RGblox before 7 December 2026?** Your copy never updated: Claude Code only replaces a plugin when its version changes, and RGblox's did not. Later fixes are missing from it, such as no guard prompts under bypass permissions. Update once in a terminal, then restart Claude Code ([ADR-017](docs/adr/ADR-017-plugin-version-follows-content.md)):
>
> ```bash
> claude plugin marketplace update rgblox
> claude plugin update rgblox@rgblox
> ```

> [!TIP]
> **Using Google Antigravity instead?** Run `agy plugin install https://github.com/RidTheWann/RGblox`, then do step 2.

<details>
<summary><b>Other ways to install, and optional extras</b></summary>

- **Requirements in detail:** Node.js 22+, Roblox Studio (signed in) with **Enable Studio as MCP server** on, and **Claude Code 2.1.295 or later** (from that version the guard blocks a Studio write if the guard itself fails) or **Google Antigravity** (App, CLI or IDE).
- **From the desktop app's menu:** **+** > **Add plugins** lists plugins from marketplaces you have added.
- **Claude Code older than 2.1.292** in a terminal: add the marketplace first.

  ```bash
  claude plugin marketplace add RidTheWann/RGblox
  claude plugin install rgblox@rgblox
  ```

- **Google Antigravity by hand:** copy `plugins/rgblox` to `.agents/plugins/rgblox`.
- **Update:** run `claude plugin marketplace update rgblox` and `claude plugin update rgblox@rgblox`, then restart Claude Code. RGblox's version changes with every change to the plugin, so each update brings the latest one; `/plugin` can also turn on auto-update for the RGblox marketplace (it is off for marketplaces other than Anthropic's). "check my RGblox setup" shows the version you run.
- **Recommended alongside:** Roblox's official **Roblox Studio** plugin/MCP server, for interactive playtesting and inspection.
- **Start a new game folder:** `/rgblox:init new MyGame` (Claude Code) or `/init new MyGame` (Antigravity). Use `adopt` instead of `new` for an existing project.
- **Optional extra checks:** install [Rokit](https://github.com/rojo-rbx/rokit), then run `rokit install` in the game folder to get StyLua, selene, luau-lsp and Lune. RGblox works without them.

</details>

## How to use it

Just ask. RGblox gives the AI the right tools and know-how for each kind of request:

| You want to... | Try saying | What RGblox uses |
| --- | --- | --- |
| Check that everything is connected | "check my RGblox setup" | `doctor` skill, `rgblox_status` |
| Make a HUD, shop, menu or popup | "make a coin HUD in a cartoon style" | `gui_build` |
| Make the whole interface in one style, assets included | "build my game's whole UI from this reference image" | `game-ui-pipeline` skill, `gui_build` |
| Make a 3D prop or building | "build a cozy island cabin" | `model_build` |
| Make a map with terrain and lighting | "make a tropical island at golden hour" | `world_build` |
| Animate characters | "add a sword slash animation" | `anim_build` |
| Add visual effects | "add a sword slash effect" | `vfx_build` |
| Add sound and music | "add footsteps, coin sounds and lofi lobby music" | `sfx_build` |
| Check your scripts for mistakes | "verify my scripts" | `verify_static` |
| Send your changes to Studio | "push my changes" or `/rgblox:push` | `studio_diff`, `studio_push` |
| Bring edits made in Studio back to the folder | "pull from Studio" or `/rgblox:pull` | `studio_pull` |
| Undo a push | "restore the last snapshot" | `snapshot_restore` |

**What happens after you ask:**

1. The AI builds what you asked for as a **preview**, with a quality grade (A to F).
2. It saves the result as files in your game folder, which you can keep in Git.
3. RGblox compares the folder with Studio and shows the **plan**: what will be created, changed or deleted.
4. The plan is approved: by you, or by Claude when you chose to let it work on its own (see below).
5. RGblox applies the plan, reads Studio back to check it worked, and keeps a **snapshot** so you can undo.

## Your place stays safe

- **Plan first, always.** Every write to Studio starts as a dry run. To apply it, the approval must carry a code computed from that exact plan, so a stale or guessed approval does nothing.
- **Undo points.** RGblox takes a snapshot before every push; ask to restore it at any time.
- **It only deletes what it made.** RGblox marks the instances it creates (`RGbloxManaged`) and leaves everything else alone, unless you (or Claude, in bypass mode) decide otherwise.
- **No accidental publishing.** RGblox never saves or publishes your place and never uploads animations or assets. Its guard blocks publishing through Open Cloud.
- **No tracking.** RGblox collects no telemetry. Its only download is Roblox's type definitions for code checks, which you opt into and which are checked against a fixed checksum. (Your prompts still go to the AI provider you use, as with any AI assistant.)

**When does RGblox ask before acting?**

| How you run the AI | What RGblox does |
| --- | --- |
| Any normal mode: Manual, Accept edits, Plan, Auto | Asks before it changes your place, runs risky code, saves, uploads or writes to Open Cloud. Claude waits for your yes before applying a plan. |
| **Bypass permissions** (desktop: turn it on in Settings, then pick it in the mode menu; terminal: `claude --dangerously-skip-permissions`) | Hands off completely: Claude syncs, runs code and settles conflicts by itself, then reports what it changed with snapshot ids for undo. **Publishing stays blocked.** Use it on a place you can restore. |

Only you can start a session in bypass mode; a project's settings cannot. Google Antigravity has no such mode: set `RGBLOX_GUARD=handoff` in the environment that starts it, never in a project file ([ADR-012](docs/adr/ADR-012-guard-handoff-mode.md)). Full details: [threat model](docs/threat-model.md).

## What RGblox can build

| Area | What you can ask for | Built-in quality check |
| --- | --- | --- |
| **Game UI** (`gui_build`) | 17 ready screens (HUD, shop, inventory, daily reward, battle pass, gacha, main menu...), 10 themes, 10 styles, palettes from your game's own colours, 246 original icons | 21 rules, grade A–F: readability, button size on phone/tablet/desktop, no emoji, no filler text |
| **3D models** (`model_build`) | Props and buildings from 21 building blocks (voxels and meshes too), welded or as editable procedural models, 8 genre kits (horror corridor, anime shrine, obby stage, vehicle chassis...), PBR MeshParts with 2K maps (treasure chest, modular dungeon kit, wolf) and a Blender skill for your own mesh files | 22 rules, grade A–F: z-fighting, floating parts, character scale, too many lights or neon, triangle budgets, texel density, topology, UVs and maps |
| **Worlds** (`world_build`) | 10 complete biomes, 11 lighting moods with wind (lookdev and cinematic ones too), smooth generated terrain | 11 rules, grade A–F: sightlines, spawn clearance, atmosphere, lighting budget |
| **Animation** (`anim_build`) | 38 ready clips (walk, strafe, crouch, swim, roll, sword slash, kicks, spells, combos, emotes, pets), 9 packs, your own keyframes, a state machine and foot/head IK | 15 rules, grade A–F: loop pops, joint limits, missing hit markers |
| **Visual effects** (`vfx_build`) | 87 presets from master to basic craft (combat, magic, status effects, weather, rewards...) and 17 aura variants, generated particle textures and meshes, projectiles, preview frames, plus a player script for culling, quality levels and cleanup | 15 rules, grade A–F: particle budget, overdraw, effects that never end |
| **Sound and music** (`sfx_build`) | 50 sound effects in 13 packs, music loops in 6 genres, footsteps by floor material, a mixer, all made by RGblox and uploaded as one file | 17 rules, grade A–F: loudness, clipping, loop seams, late starts, cut-off tails, voices, import limits |
| **Code** (`verify_static`, `verify_playtest`) | Strict-typed Luau, formatting, linting, type checking, unit tests, scripted playtests | StyLua, selene, luau-lsp and Lune |
| **Studio sync** (`studio_*`, `snapshot_*`) | Send to Studio, pull Studio edits back, snapshots and restore | Plan approval code, conflict detection, read-back check |

<details>
<summary><b>Full feature details</b></summary>

### 1. Deterministic Studio sync and undo
- **Dry run by default:** `studio_diff` and `studio_push` compute a deterministic `plan_hash` approval before modifying anything in Studio.
- **Safe round trips:** managed markers (`RGbloxManaged`), automatic pre-push snapshots (`snapshot_create` / `snapshot_restore`), conflict detection on Studio-side edits, and safe pull (`studio_pull`).

### 2. Headless verification and playtesting
- **`verify_static` ladder:** schema validation, StyLua, selene, `luau-lsp` (with pinned Roblox `globalTypes.d.luau` and Rojo-free `sourcemap_generate`), and Lune unit tests.
- **`verify_playtest`:** runs JSON playtest scenarios against live or mock Studio instances.

### 3. 3D modeling engine (`model_build`)
- **21 parametric node kinds:** `mesh` (a PBR `MeshPart` from `assets/meshes/manifest.json`, pivot and collision from the manifest), `voxel` (layered colour grids merged into few boxes), `part`, `group`, `room` (with `detailPass` interior pilasters and cornices), `stairs`, `arch`, `stack`, `wheel`, `tube`, `wedge`, `pillar`, `tree`, `fence`, `light_fixture` (volumetric beams), `catenary`, `boulder`, `dome`, `frame_trim`, `prop_cluster` (`CanCollide=false, CanQuery=false`), and `hinge_door` (`HingeConstraint` Servo + `ProximityPrompt`).
- **8 genre kits and 8 style palettes:** `horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`.
- **Surfaces, VFX and streaming metadata:** `SurfaceAppearance` PBR, `Decal`, `Texture`, `ParticleEmitter`, `Fire`, `SpawnLocation`, and automatic `ModelStreamingMode: "Atomic"` (12–120 part Models).
- **Welded assemblies and procedural models:** `assembly: "welded"` welds every part to one root so a prop moves as one; `format: "procedural"` writes a `ProceduralModel` whose attributes recolour, trim detail and resize it in Studio.
- **14-rule spatial QA:** catches loose parts in welded assemblies, tiny shadow casters, z-fighting, floating parts, R15 scale errors, shadow light overload (> 6), Neon over-bloom (> 20), decorative collision waste, and missing `Atomic` streaming. Look rules flag models that are valid but bland: one brightness band, one material, or mostly default grey. Mesh nodes add 8 rules (unknown mesh, file QA, triangle budget, texel density, missing maps, stale upload id, kit grid, decorative collision), and the result is graded A–F; one warning is a B ([ADR-039](docs/adr/ADR-039-look-qa-previews-and-art-director.md)).
- **Offline preview** (`mode: "preview"`): one PNG of the model from four views (front three-quarter, back three-quarter, front, top), drawn without Studio so you, or the `model-critic` agent, can judge the look before pushing. It is an approximation, so the Studio look is still to be checked.
- **PBR mesh assets (`mode: "meshes"`, ADR-035):** a hinged `treasure-chest`, a 7-piece `dungeon-kit` on a 4-stud grid with one trim sheet and a 31-piece demo room, and a `wolf` sculpted in two parts, written as OBJ + GLB with colour, OpenGL normal, roughness and metalness maps at 2048 px, budgets and texel density checked (all grade A). You upload them, `record` the ids, and the `--!strict` Luau builder creates them with `AssetService:CreateMeshPartAsync`. The `mesh-pipeline` skill runs a bundled headless Blender script on your own `.glb`/`.fbx`/`.obj` files (cleanup, decimation, studs and pivot, atlas, PBR bake, GLB export) and the server grades the result the same way.

### 4. World building, terrain and lighting (`world_build`)
- **10 biomes:** `tropical-island`, `cyber-city-hub`, `japanese-sanctuary`, `haunted-manor-grounds`, `tactical-arena`, `fashion-plaza`, `desert-canyon`, `snowy-peaks`, `volcanic-crater`, `enchanted-forest`.
- **11 lighting and `Clouds` moods** (each sets `LightingStyle`, `PrioritizeLightingQuality` and `Workspace.GlobalWind`; the deprecated `Technology` is never written): `golden-hour`, `cyberpunk-night`, `stylized-day`, `horror-fog`, `cozy-dusk`, `arctic-crisp`, `volcanic-ember`, `glam-pastel`, plus `lookdev-stage`, `cinematic-day` and `moody-night` for presenting assets, emitted both as Rojo `LightingRig` trees and `--!strict` `luauApplier` scripts.
- **Procedural `Workspace.Terrain` generator:** `--!strict` Luau writing smooth 4-stud voxels with `WriteVoxels` in chunks, per-biome materials and colours, water, and clearing only its own box (never the whole map).
- **11-rule world QA (0–100, grade A–F):** soft shadows on a lighting style that ignores them, attempts to set `Technology`, 10–30 s sightlines to a tall hero landmark, spawn clearance (`spawn-clutter`), non-overlapping zones, atmosphere presence, shadow-light budget, streaming modes, and each zone passing the model QA with its look rules (`zone-model-qa`).

### 5. ForgeGUI-inspired native UI engine (`gui_build`)
- **10 base themes:** `glam`, `cozy`, `simulator`, `scifi`, `fantasy`, `cyberpunk`, `minimal-dark`, `minimal-light`, `military`, `cartoon`, each with its own colours, style and fonts. None defaults to an indigo or violet accent.
- **10 styles and 12 palettes:** `flat`, `glossy`, `bevel`, `neon`, `sticker`, `chunky` (thick outline, hard drop shadow, cel shading), `soft`, `tactical`, `pixel` and `ornate`, with shadows drawn by `UIShadow`. Use a curated `palette`, or `palette_from` with one to three of your game's own colours: the accent stays exact and the rest is generated in OKLCH with readable text contrast. Layer them as `{ base, style, palette or palette_from, tokens }`. Nested corners always shrink inside their parent.
- **17 screen kits and 19 components:** `hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`, `gacha-summon`, `battle-pass`, `combat-hud`, `character-loadout`, `main-menu`, `pause`, `results`, `codes`, `rebirth`. Titles use the theme's display font and body text its body font; bars take their fill from a theme colour (`variant`).
- **Production polish:** optional gloss highlights, 9-slice `SliceCenter`/`SliceScale`, responsive `UIScale` / `UIAspectRatioConstraint` / `UITextSizeConstraint`, a `--!strict` `TweenService` + Esc/gamepad controller, and **21-rule WCAG and multi-viewport UX QA** (A–F). Emoji and pictographic symbols in GUI text or names are an error, and `gui_build` refuses to write them. Four rules catch the tells of generated UI: filler copy (lorem ipsum, "Item 1"), more than three fonts, inner corners as round as their parent's, and buttons that are a typed symbol instead of an icon.
- **246 original icons** (56 system, 190 content; an atlas holds the 64 core ones unless you name others) on a 24-unit grid: icon nodes, and icons in buttons, currency pills, bars, toasts and item slots. They draw natively from Frames with no upload, or come from one icon atlas (`mode: "icons"`: PNG, SVGs and a manifest; in the `pack` finish: thick navy outline, faceted warm bevels, sheen and glints, from the owner's icon pack script) that you upload to Roblox once. Close and add buttons use real icons, not the letters "X" and "+".
- **Whole-interface pipeline** (`game-ui-pipeline` skill, ADR-020): for a complete HUD and menu system, often from a reference image. A style spec and an asset registry kept in the project, an asset plan (RGblox's free offline icons, panels, textures and sounds first; paid generation only after you approve its cost), native screens, a blocker behind each modal, phone, tablet and desktop checks, a screenshot comparison with the reference, and a report that marks each item Generated, Imported, Implemented, Tested or Verified.
- **Design documents** (`mode: "design"`, ADR-037): one Figma-style JSON file per interface (`rgblox-design/1`) with variables in tiers and modes, text and effect styles, components with variants and states, auto layout, constraints and prototype actions. `gui_build` validates it, compiles it with the same compiler, QA and controller (16 more design rules in the same A–F grade), inspects one node at a time and writes an offline HTML preview (an approximation). A starter library and three demos (action HUD, shop and inventory, main menu and settings) ship with the skill; each restyles into a second theme by modes alone. The runtime (views, modes, states, actions) is tested on a Lune engine mock, not yet in Studio.

### 6. Character animation engine (`anim_build`)
- **38 procedural R15/R6 clips** in `smooth`, `snappy` or `weighty` timing: locomotion (`idle`, `walk`, `run`, `jump`, `fall`, `land`, `climb`, `crouch`, `crouch-walk`, `strafe-left`, `strafe-right`, `walk-back`, `swim`, `sit`), moves (`roll`, `dash`), combat (`punch`, `combo-3`, `sword-slash`, `sword-sweep`, `slap`, `throw`, `grab`, `carry`, `block`, `hit-react`, `knockdown`, `kick`, `spin-attack`, `ground-slam`, `cast`, `death`), emotes (`wave`, `cheer`, `dance`, `victory`) and creatures (`pet-hop`, `pet-float`); 9 packs (`locomotion`, `movement-plus`, `brawler`, `martial`, `sword-fighter`, `mage`, `steal-and-slap`, `emotes`, `pet`).
- **Custom keyframe clips and custom rigs** with gameplay markers (`Hit`, `TrailOn`, `Release`...), upper-body layering, mirroring and intensity.
- **AnimGraph** (an Anim Blueprint-style state machine with a speed blend space, directional strafes for shift-lock cameras, crouch, swim and sit states, action slots and marker-driven VFX and sounds) and **IKRig** (foot planting, head look-at, hand reach on `IKControl`), both static `--!strict` runtimes.
- **15-rule anim QA** (A–F): loop pops, root drift, joint limits, pose snaps, missing anticipation or hit markers, priorities, clips that barely move or move one limb. Publishing clips stays a manual Studio step.

### 7. Niagara-style VFX engine (`vfx_build`)
- **Systems, not single emitters:** particles, beams, trails and shells with spawn/shape/init/update/render settings, lights, spinning meshes, an 11-event timeline (`burst`, `tween`, `flash`, `shake`, `highlight`, `jitter`, `spin`...) and low/medium/high scalability.
- **87 presets**, listed hardest to make by hand first (`master` to `basic`), across combat, status effects, magic, sci-fi, environment (wind-following rain, snow and storm), rewards (loot beam, fireworks), movement (`aether-dash`) an anime power-up aura (`power-aura`: spike flame sheath, lightning over the body, ground ring) and a transformation aura (`aether-transform`) a 20-slash sword library (kinetic `razor-crescent` to `spiral-slash`, energy `multi-crescent` to `rift-slash`, elemental `flame-slash` to `cosmic-slash`) and anime impacts (`cross-slash`, `ground-eruption`, `star-burst`, `blade-hit` on a sword's edge) and mesh effects (`swirl`, `lightning-tornado`, `crescent-wave`, `drill-thrust`, `lightning-dash`, `streak-slash`, `ground-vortex`, each with an `ink` version), set pieces (`ultimate-impact`, `sword-storm`, `meteor-strike`, `black-hole`, `earth-spikes`, `revive`) and small ambient loops (`sparkle`, `dust-motes`, `ember-float`, `falling-leaves`, `bubbles`), plus **17 mutation-aura variants** (`common`…`mythic`, `gold`, `diamond`, `rainbow`, `glitch`, `galaxy`, `sparkle`, `cloud`, `blaze`...). Re-theme any preset with `palette`, `scale` and `intensity`; bundle several into one folder.
- **`VfxPlayer` runtime:** play at a part, attachment, model or position, follow targets, beams to moving targets, quality tiers, distance culling, an active budget, accessible camera shake and automatic cleanup.
- **`VfxPlayer.projectile`** flies a fireball (or any looping effect) to a point or a moving target, in an arc, and plays its impact on arrival.
- **Generated particle textures** (`mode: "textures"`): twelve sheets (stars, droplets, shards, leaves, smoke puffs, flames, flame spikes, lightning arcs, ink strokes, a slash blade for beams...) drawn by RGblox, uploaded once each.
- **Preview frames** (`mode: "preview"`): PNG frames of any effect, simulated from its timeline, seen from behind the player, the front, the side or above, so it can be judged and revised before Studio. An approximation of Roblox's renderer; the look is still confirmed in Play.
- **21-rule VFX QA** (A–F): particle budget, overdraw, missing attachments, light overload, dead emitters, one-shots that never end, placeholder textures. Also streaks squeezed the wrong way and wind without drag. Six look rules catch effects that read as one flat blob: fewer than three layers, everything on one beat, particles that pop out, particles that never change, no variation, and layers of one brightness. One warning is a B ([ADR-039](docs/adr/ADR-039-look-qa-previews-and-art-director.md)).

### 7b. Sound and music engine (`sfx_build`)
- **RGblox makes the sound:** an offline synthesizer (oscillators, noise, FM, plucked strings, bells, filters) renders 50 presets in 13 packs (UI, pickups, combat, magic, sci-fi, movement, footsteps by floor material, ambience) and your own recipes.
- **Music loops in 6 genres** (`lofi`, `chiptune`, `upbeat`, `epic`, `ambient`, `spooky`), composed from music theory and a seed: in key, whole bars, seamless.
- **One upload:** every sound and loop goes into one sound atlas you upload once; RGblox never uploads. Until then, sounds with a Roblox client sound already play.
- **`SfxPlayer` on the Audio API:** buses and a volume mixer, voice limits, cooldowns, ducking, 3D sound at parts, footsteps, button sounds, server-to-client events, music crossfades; animation markers and VFX timelines play sounds too.
- **17-rule SFX QA** (A–F): loudness, clipping, loop seams, DC offset, variation, voice budget, Roblox import limits.

### 8. Token-saver mode (`compact_prompt` and `skill_load`)
- Minimal one-line MCP tool schemas, concise `<rgblox_rules>`, and on-demand `skill_load` (loads skill and reference docs without frontmatter overhead).
- 13 shorthand compilers (`c:`, `3d:`, `ui:`, `w:`, `a:`, `fx:`, `sfx:`, and more) and automatic prose stripping around code fences, while every dry-run and confirmation gate stays enforced.
- Measured, not guessed: `scripts/token-bench.mjs` counts the fixed context and thirteen scripted tasks over real MCP, and `tests/token-budget.test.ts` fails when either grows past its recorded budget ([ADR-036](docs/adr/ADR-036-token-budget-and-lean-tool-list.md)). The tool list is 6.4 % smaller than before it, with the same schemas.
- Fast lane for routine builds ([ADR-038](docs/adr/ADR-038-token-saver-fast-lane.md)): when a `ui:`, `3d:`, `w:`, `a:` or `fx:` request fits one of the skill's recipes, or you ask for a routine build quickly, the build call comes first, with no builder skill, plan or dry run. The files are the same byte for byte, every recipe is grade A (tested) and every gate stays; offline that is 2 calls instead of 4 or 5. A plugin cannot lower the session's effort: that stays yours (`/effort`).

</details>

## Project status

RGblox **0.8.0** is its current release ([changelog](CHANGELOG.md)). Here is exactly what has been proven, and how:

| Status | What | Evidence |
| --- | --- | --- |
| **Used in real Roblox Studio** | Game development in the owner's games from Google Antigravity and Claude Code Desktop, including the GUI, 3D, animation and VFX builders shown above | Owner reports R1–R4 in [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md), screenshots in [`docs/evidence/`](docs/evidence/) |
| **Verified automatically (headless)** | Diff and push plans, MockStudio/Lune payloads, the Luau check ladder, all six builders, the Luau runtimes and the plugin contracts | **629 automated tests**, run in CI on every pull request |
| **Measured with a model** | Whether Claude loads the right skill and follows it, on a small fixture game with mocked tools | **258 trigger + 24 outcome evals**, run with `claude plugin eval` (not in CI; results in [`evals/README.md`](evals/README.md)) |
| **Not verified yet** | The push transport in detail, Studio's own Undo of a push, conflicts, guard prompts and handoff, several Studios at once, and the newest GUI icons, styles and screens | Stays `unverified` until the checklist in [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) covers it |

<details>
<summary><b>Owner field reports</b></summary>

- **R1 (2026-12-03):** the owner used `gui_build` and `model_build` from **Google Antigravity** (Gemini 4 Neon, effort Xhigh) on a live game, and the generated HUD and voxel models rendered in Roblox. This proves the rendering it shows, not the rest of the checklist.
- **R2 (2026-12-04):** the owner used RGblox from **Claude Code Desktop** with **Claude Opus 5.5** (effort max) directly in their game project: a sword-slash wave and slash animation built with RGblox are part of the game. The session also found that an RGblox bent Beam rendered as a vertical ribbon rather than a crescent (fixed since: `slash-arc` now faces the camera; the Studio re-check is VERIFY step 14.4). This proves the use it shows, not the rest of the checklist.
- **R3 (2026-12-04):** the owner confirmed that RGblox has been used for development in Roblox Studio.

The full, evidence-backed capability table is [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md).

</details>

## FAQ

<details>
<summary><b>Do I need to know how to code?</b></summary>

No, you can ask in plain words. It helps to know your way around Roblox Studio's Explorer, because the plan RGblox shows lists the objects it will create, change or delete. Read that list before approving.
</details>

<details>
<summary><b>Is it free?</b></summary>

RGblox itself is free and open source under the MIT license. The AI assistant you use with it (Claude Code or Google Antigravity) has its own plans and terms.
</details>

<details>
<summary><b>Do I need Rojo?</b></summary>

No. Without Rojo, RGblox builds `--!strict` Luau builder scripts (`format: "auto"`) and syncs through Studio's built-in MCP server. Existing Rojo projects keep their `.model.json` files and `rojo_build`.
</details>

<details>
<summary><b>Can it break or publish my game?</b></summary>

It never saves or publishes your place and never uploads assets. Every change is a plan that must be approved, it only deletes objects it created unless you (or Claude, in bypass mode) decide otherwise, and it takes a snapshot before every push so you can restore it. In bypass-permissions mode Claude approves plans itself, so use that mode on a place you can restore.
</details>

<details>
<summary><b>Something isn't working. What do I do?</b></summary>

Say **"check my RGblox setup"**: it reports what is connected and what is missing. If it cannot find Studio, check that **Enable Studio as MCP server** is on (step 2). If RGblox still asks under bypass permissions, or a fix you read about is missing, update RGblox (see "Installed RGblox before 7 December 2026?" above). If that does not help, [open an issue](https://github.com/RidTheWann/RGblox/issues) with what the check printed.
</details>

## For developers

<details>
<summary><b>Architecture</b></summary>

Your project folder (in Git) is the single source of truth; Roblox Studio is the live target, synced over Studio's built-in MCP server. The Rojo adapter is active only in Rojo projects.

```mermaid
flowchart LR
    AI["Claude Code / Google Antigravity<br/>25 skills · 12 agents · guard hooks"] <--> MCP["RGblox MCP server (21 tools)<br/>diff/push · verify · 3D · world · GUI<br/>animation · VFX · sound · Luau runtimes"]
    MCP <--> Studio["Roblox Studio MCP<br/>live place"]
    Git[("Git project folder<br/>source of truth")] <--> MCP
```

</details>

<details>
<summary><b>MCP tools (20)</b></summary>

| Category | Tools |
| --- | --- |
| **Project and status** | `project_inspect`, `project_validate`, `sourcemap_generate`, `rgblox_status`, `rojo_build` *(Rojo projects only)* |
| **Studio sync and recovery** | `studio_diff`, `studio_push`, `studio_pull`, `snapshot_create`, `snapshot_restore`, `studio_selftest` |
| **Verification** | `verify_static`, `verify_playtest` |
| **Builders (`.model.json` / `--!strict` Luau)** | `model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`, `sfx_build` |
| **Token optimization** | `skill_load`, `compact_prompt` |

</details>

<details>
<summary><b>Skills (25) and agents (5)</b></summary>

- **P0 core:** `init`, `doctor`, `push`, `verify`, `luau-core`, `studio-safety`
- **P1 workflows:** `pull`, `architecture`, `playtest-qa`, `open-cloud`, `rojo-adapter` *(optional)*, `modeling-3d`, `mesh-pipeline`, `world-lighting`, `game-ui-pipeline`
- **P2 polish and growth:** `ui`, `animation`, `vfx`, `sfx`, `assets`, `perf`, `monetization`, `release`, `selftest`, `token-saver`
- **Specialized subagents:** `rgblox:reviewer` (read-only Luau and security review), `rgblox:playtester`, `rgblox:builder-3d` (`model_build` + `world_build` artist), `rgblox:ui-designer` (`gui_build` UX architect), `rgblox:animator` (`anim_build` + `vfx_build` animator and VFX artist), a read-only critic for each builder (`rgblox:model-critic`, `world-critic`, `ui-critic`, `anim-critic`, `vfx-critic`, `sound-critic`: each re-runs its QA, looks at the offline previews or measurements and returns PASS, REVISE or REJECT), and `rgblox:qa-judge`, which re-runs every QA and approves only grade A results whose critic said PASS
- **Commands:** `/rgblox:init`, `/rgblox:push`, `/rgblox:pull`, `/rgblox:selftest` in Claude Code; `/init`, `/push`, `/pull`, `/selftest` in Antigravity.

</details>

<details>
<summary><b>Token-saver shorthands</b></summary>

| Prefix / command | Target | Contract |
| --- | --- | --- |
| `c:` / `/code` | Code generation | Single complete fenced block (`--!strict` Luau by default) |
| `e:` / `/explain` | Quick explanation | Answer first, <= 3 lines |
| `f:` / `/fix` | Bug fix | Minimal diff or fenced fix only |
| `r:` / `/review` | Code review | Bullets only: `file:line severity - issue -> fix` |
| `v:` / `/verify` | Static checks | Runs `verify_static`, 1 line per step |
| `p:` / `/push` | Studio sync | Dry-run `studio_push`, prints `plan_hash` and deletes, waits for approval (handoff: applies without asking) |
| `d:` / `/doctor` | Diagnostics | Compact table via `rgblox_status` |
| `3d:` / `/model` | 3D asset | R15 silhouette -> `model_build` (21 kinds) -> fix QA to grade A -> output |
| `ui:` / `/ui` | Game GUI | Theme + style + palette -> `gui_build` (icons, no emoji) -> QA grade A -> output + controller |
| `w:` / `/world` | World and lighting | Biome + 10–30 s sightlines + lighting style and wind + Terrain -> `world_build` -> QA grade A |
| `a:` / `/anim` | Character animation | Generator/pack + style -> `anim_build` -> Anim QA grade A -> clips + AnimGraph |
| `fx:` / `/vfx` | VFX | Preset/variant + palette -> `vfx_build` -> VFX QA grade A -> template + `VfxPlayer` |
| `sfx:` / `/sfx` | Sound | Pack/cues/music -> `sfx_build` -> SFX QA grade A -> atlas (one upload) + `SfxPlayer` |

When a `3d:`, `ui:`, `w:`, `a:` or `fx:` request fits a recipe, it takes the fast lane: the build call first, with the same files, grade A and gates ([ADR-038](docs/adr/ADR-038-token-saver-fast-lane.md)). Anything else, `sfx:` and every Studio write go the way the table shows.

</details>

<details>
<summary><b>Safety guarantees in detail</b></summary>

- **Dry run and approval token:** `studio_push`, `studio_pull`, `snapshot_restore` and `studio_selftest` preview changes first and require an exact confirm value (the recomputed `plan_hash`, `pull_hash` or `restore_hash`; `"run-selftest"` for the selftest). Builder tools (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`) default to `write: false`, keep written paths strictly inside the project root, and never overwrite scripts or runtimes they did not write.
- **No accidental publish or save:** RGblox never calls `save_place` or publish endpoints and never uploads animations or assets; the PreToolUse guard denies Open Cloud publish/version POSTs and, in its default mode, asks before destructive `execute_luau`, permanent uploads or Studio writes (`onFailure: "block"`).
- **Handoff only under bypass permissions:** in Manual, Accept edits, Plan and Auto modes the guard prompts before confirmed Studio writes, risky Luau, saves, uploads and Open Cloud writes (in `dontAsk` those prompts become refusals), and Claude waits for your yes before it applies a plan. Under bypass permissions RGblox hands off completely: no RGblox prompts and no questions from Claude, which applies plans, settles conflicts, deletes unmanaged instances and makes permanent writes (uploads, generation, Open Cloud) on its own and reports them with snapshot ids for undo. Only publishing stays blocked, and forged RGblox payloads are refused.
- **Zero unmanaged deletes and zero telemetry:** managed deletes only target `RGbloxManaged` instances; Studio content and tool outputs are treated as untrusted data; the only download is the opt-in, checksummed `globalTypes.d.luau`. See [`docs/threat-model.md`](docs/threat-model.md).

</details>

<details>
<summary><b>Repository layout and documentation</b></summary>

| Path | Purpose |
| --- | --- |
| [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json) | Claude Code marketplace manifest (`rgblox`) |
| [`plugins/rgblox/`](plugins/rgblox/README.md) | The plugin for Claude Code and Antigravity: skills, agents, rules, hooks, configs, bundled `dist/`, evals |
| [`packages/mcp-server/`](packages/mcp-server/) | TypeScript MCP server source, hooks, MockStudio, tests |
| [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) | Evidence-backed status table (`verified-headless`, `verified-in-studio`, `unverified`) |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Phase checklist (phases 0–14) and readiness gate |
| [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) | Step-by-step live Studio verification runbook and owner reports |
| [`docs/evidence/`](docs/evidence/) | Screenshots behind the owner reports, and the re-runnable headless proof in [`headless/`](docs/evidence/headless/) |
| [`docs/threat-model.md`](docs/threat-model.md) | STRIDE threat model and security controls (T1–T22) |
| [`docs/adr/`](docs/adr/) | Architecture Decision Records (ADR-001 to ADR-039) |
| [`evals/README.md`](evals/README.md) | Eval harness, the 282-case corpus (258 trigger + 24 outcome) and its results |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Permissive-only bundled dependency inventory and prior-art attributions |
| [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | How to contribute, how to report a vulnerability, and the community rules |

**Architecture Decision Records:**
[001 Language and packaging](docs/adr/ADR-001-language-and-packaging.md) ·
[002 MCP tools and transport](docs/adr/ADR-002-mcp-tools-and-transport.md) ·
[003 Project folder layout](docs/adr/ADR-003-project-folder-layout.md) ·
[004 Plugin surface and safety](docs/adr/ADR-004-plugin-surface-and-safety.md) ·
[005 Antigravity support](docs/adr/ADR-005-antigravity-support.md) ·
[006 Token-saver mode](docs/adr/ADR-006-token-saver-mode.md) ·
[007 3D modeling engine](docs/adr/ADR-007-3d-modeling-engine.md) ·
[008 ForgeGUI-inspired GUI engine](docs/adr/ADR-008-forgegui-inspired-gui-engine.md) ·
[009 Rojo optional and trending 3D/GUI kits](docs/adr/ADR-009-rojo-optional-and-trending-3d-gui-kits.md) ·
[010 World building and micro-detail 3D](docs/adr/ADR-010-world-building-and-micro-detail-3d.md) ·
[011 Character animation and Niagara-style VFX](docs/adr/ADR-011-character-animation-and-vfx-engine.md) ·
[012 Guard handoff follows bypass permissions](docs/adr/ADR-012-guard-handoff-mode.md) ·
[013 GUI design system, original icons and the no-emoji rule](docs/adr/ADR-013-gui-design-system-icons-no-emoji.md) ·
[014 Sound effects engine](docs/adr/ADR-014-sound-effects-engine.md) ·
[015 Builder and pipeline upgrades](docs/adr/ADR-015-builder-and-pipeline-upgrades.md) ·
[016 Procedural asset generation](docs/adr/ADR-016-procedural-asset-generation.md) ·
[017 The plugin's version follows its content](docs/adr/ADR-017-plugin-version-follows-content.md) ·
[018 First release and the Claude plugin directory](docs/adr/ADR-018-release-and-plugin-directory.md) ·
[019 Offline 3D icon renderer](docs/adr/ADR-019-offline-3d-icon-renderer.md) ·
[020 The whole-interface workflow skill](docs/adr/ADR-020-game-interface-pipeline-skill.md) ·
[021 Modal input isolation](docs/adr/ADR-021-modal-input-isolation.md) ·
[022 Icon palette](docs/adr/ADR-022-icon-palette.md) ·
[023 Icon atlas planning and the cell cache](docs/adr/ADR-023-icon-render-planning-and-cell-cache.md) ·
[024 Potion and sword models, golden icon cells](docs/adr/ADR-024-potion-sword-models-and-golden-icon-cells.md) ·
[025 Eval workspace and trigger-first descriptions](docs/adr/ADR-025-eval-workspace-and-trigger-first-descriptions.md) ·
[026 VFX impact timing and a timeline-aware particle peak](docs/adr/ADR-026-vfx-impact-timing-and-timeline-aware-peak.md) ·
[027 AGENTS.md and the smallest correct change](docs/adr/ADR-027-agents-md-and-smallest-correct-change.md) ·
[028 Mutation aura as a power-up flame sheath](docs/adr/ADR-028-mutation-aura-power-up-sheath.md) ·
[029 VFX preview frames before Studio](docs/adr/ADR-029-vfx-preview-frames.md) ·
[030 Power aura with spike and bolt sheets](docs/adr/ADR-030-power-aura-spike-and-bolt-sheets.md) ·
[031 Slash pack: ribbon textures and anime impacts](docs/adr/ADR-031-slash-pack-ribbon-textures.md) ·
[032 Mesh VFX: generated meshes and spin](docs/adr/ADR-032-mesh-vfx-generated-meshes.md) ·
[033 Preset library from master to basic craft](docs/adr/ADR-033-preset-library-craft-ladder.md) ·
[034 Extended icon set](docs/adr/ADR-034-extended-icon-set.md) ·
[035 High-fidelity mesh assets](docs/adr/ADR-035-high-fidelity-mesh-assets.md) ·
[036 Token budget and lean tool list](docs/adr/ADR-036-token-budget-and-lean-tool-list.md) ·
[037 Design documents](docs/adr/ADR-037-design-documents.md) ·
[038 Token-saver fast lane](docs/adr/ADR-038-token-saver-fast-lane.md) ·
[039 Look QA, previews and art director](docs/adr/ADR-039-look-qa-previews-and-art-director.md)

</details>

<details>
<summary><b>Build, test and regenerate the proof images</b></summary>

```bash
cd packages/mcp-server
npm ci --ignore-scripts
npm run typecheck
npm run build                         # Regenerate plugins/rgblox/dist and stamp the plugin version (run it last after any change under plugins/rgblox; CI checks drift)
npm run check-bundle
node scripts/gen-runtime.mjs --check  # Embedded Luau runtimes match src/luau/runtime/*.luau
npm test                              # Put Lune/StyLua/selene/luau-lsp/Rojo on PATH to run all 629 tests

cd ../..
node packages/mcp-server/scripts/dump-tools.mjs
node scripts/gen-evals.mjs --check
node scripts/check-plugin.mjs
agy plugin validate --json plugins/rgblox
node scripts/readme-evidence.mjs      # Re-record docs/evidence/headless (needs Lune; Playwright to re-render the PNGs)
```

`node packages/mcp-server/scripts/install-tools.mjs <dir>` installs the pinned toolchain (sha256-checked) on Linux x86_64. Contribution rules are in [`AGENTS.md`](AGENTS.md) (Claude Code reads it through `CLAUDE.md`) and [`CONTRIBUTING.md`](CONTRIBUTING.md).

</details>

## Contributing

Contributions are welcome: bug reports, results from testing in Roblox Studio, docs and translation fixes, new presets
and code. Start with **[CONTRIBUTING.md](CONTRIBUTING.md)**, which covers the setup, the checks to run and the rules
every change follows. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

<p align="center">
  <a href="https://github.com/RidTheWann/RGblox/issues/new?template=bug_report.yml"><b>Report a bug</b></a> ·
  <a href="https://github.com/RidTheWann/RGblox/issues/new?template=feature_request.yml"><b>Suggest a feature</b></a> ·
  <a href="https://github.com/RidTheWann/RGblox/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22"><b>Good first issues</b></a>
</p>

<p align="center">
  <a href="https://github.com/RidTheWann/RGblox/graphs/contributors"><img src="https://contrib.rocks/image?repo=RidTheWann/RGblox" alt="RGblox contributors"></a>
</p>

## Security

Found a vulnerability? **Please do not open a public issue.** Report it privately through GitHub's
**[private vulnerability reporting](https://github.com/RidTheWann/RGblox/security/advisories/new)**. What is in scope,
which versions get fixes and what to include are in **[SECURITY.md](SECURITY.md)**. How RGblox protects your place is
explained in [Your place stays safe](#your-place-stays-safe) and the [threat model](docs/threat-model.md).

## Sponsor

RGblox is created and maintained by **Ridwan Gatro** ([@RidTheWann](https://github.com/RidTheWann)). It is free and
open source. If it saves you time on your games, you can support its development through GitHub Sponsors.

<p align="center">
  <a href="https://github.com/sponsors/RidTheWann"><img src="https://img.shields.io/badge/Sponsor%20Ridwan%20Gatro-GitHub%20Sponsors-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Sponsor Ridwan Gatro on GitHub Sponsors"></a>
</p>

## Star history

If RGblox helps you, a star helps other Roblox creators find it.

<p align="center">
  <a href="https://www.star-history.com/#RidTheWann/RGblox&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=RidTheWann/RGblox&type=Date&theme=dark">
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=RidTheWann/RGblox&type=Date">
      <img alt="RGblox star history chart" src="https://api.star-history.com/svg?repos=RidTheWann/RGblox&type=Date" width="80%">
    </picture>
  </a>
</p>

---

<p align="center">
  <b>MIT licensed</b> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="CODE_OF_CONDUCT.md">Code of Conduct</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="https://github.com/sponsors/RidTheWann">Sponsor</a> ·
  <a href="THIRD_PARTY_NOTICES.md">Third-party notices</a><br>
  Created and maintained by <a href="https://github.com/RidTheWann">Ridwan Gatro</a><br>
  <sub>RGblox is an independent project and is not affiliated with or endorsed by Roblox Corporation, Anthropic or Google. Roblox and Roblox Studio are trademarks of Roblox Corporation.</sub>
</p>
