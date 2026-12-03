---
name: init
description: Scaffold a new Roblox game folder for RGblox, or adopt an existing one (a Rojo project, a Script Sync folder, or a place that only lives in Studio), and write the game's own CLAUDE.md. Use when the user types /rgblox:init or asks to start or set up a Roblox game project folder. Not for checking an existing setup (use rgblox:doctor) or for pushing code (use /rgblox:push).
argument-hint: "[new|adopt] [game name]"
disable-model-invocation: true
allowed-tools: Read Glob mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__rgblox_status mcp__plugin_rgblox_rgblox__studio_diff
---

# Set up a game folder for RGblox

Goal: a folder that RGblox can diff, push, pull and verify, with Rojo-compatible files (so Rojo stays an option)
and a `CLAUDE.md` that tells future sessions how to work on this game.

Templates live in `${CLAUDE_PLUGIN_ROOT}/skills/init/templates/`. Read them; do not invent other layouts.

## 1. Find out what exists (read-only)

1. Look at the current directory (Glob). Note: `rgblox.json`, `default.project.json` or other `*.project.json`,
   `src/`, `rokit.toml`/`aftman.toml`, `.git`.
2. Call `rgblox_status`. It tells you whether Studio is reachable and which place is open.
3. Decide the case and tell the user in one or two sentences what you will do:

| Situation | Case |
| --- | --- |
| Empty or nearly empty folder, new game | **New** |
| `default.project.json` exists (Rojo project) | **Adopt Rojo**: keep it as is |
| Studio's Script Sync already writes into this folder | **Adopt Script Sync** |
| The game exists only in Studio (scripts made there) | **Adopt from Studio** |

If `rgblox.json` already exists, stop: the folder is set up. Suggest `rgblox:doctor` instead.
Never delete or overwrite an existing file without asking; list conflicts and ask.

## 2. New game

Copy these templates, replacing `{{GAME_NAME}}`:
`rgblox.json`, `default.project.json`, `stylua.toml`, `selene.toml`, `.luaurc`, `rokit.toml`,
`gitignore.txt` -> `.gitignore` (append if one exists), `src/server/Main.server.luau`, `src/client/Main.client.luau`,
`src/shared/Greeting.luau`, `tests/greeting.spec.luau`, `tests/playtest/smoke.json`.

The project file also maps two optional folders for the builders: `src/gui` to `StarterGui` (`gui_build`) and
`src/workspace` to `Workspace.Map` (`model_build`, `world_build`). They need not exist yet; once a builder writes into
them, `/rgblox:push` carries the result to Studio. No Rojo is needed for any of this.

## 3. Adopt

- **Rojo project**: do not touch `default.project.json`. Write `rgblox.json` from the template but set
  `"mode": "rojo"` if the user keeps `rojo serve` for syncing, or `"native"` if RGblox should push instead
  (then they must stop `rojo serve`: two writers fight). Ask which. Add missing `selene.toml`, `stylua.toml`,
  `.luaurc` only if absent.
- **Script Sync**: write `rgblox.json` with `"mode": "script-sync"` and `scriptSync.roots` listing each synced
  folder as `{ "instance": "ServerScriptService.Server", "path": "<folder on disk>" }`. RGblox will verify and diff
  these scripts but never write them (Studio's Script Sync owns them). Scripts with attributes or tags are ignored by
  Script Sync; mention it if the user relies on them.
- **From Studio**: use `default.project.adopt.json` (services mapped straight to folders, `emitLegacyScripts: true`
  so existing LocalScripts and legacy Scripts keep their class). Create `src/server`, `src/shared`, `src/client`,
  `src/character`. Then tell the user to run `/rgblox:pull` to bring the scripts in (pull is dry-run first), then
  `/rgblox:push` once: it only marks the instances as RGblox-managed ("adopt"), it does not rewrite them.
- **Any adopted project**: generated GUI, models and worlds reach Studio only from a mapped folder. If the user wants
  them, add the `StarterGui` and `Workspace.Map` entries from `default.project.json` (with the user's agreement). The
  builders' replies name the Studio path (`studio_path`) or say how to map a file (`not_mapped`).

## 4. Write the game's CLAUDE.md

Fill `CLAUDE.md.template`: `{{GAME_NAME}}`, `{{MODE}}`, `{{EMIT_LEGACY}}`, and `{{LAYOUT_ROWS}}` with one table row
per mapped folder (from `project_inspect`). If a `CLAUDE.md` exists, append an "RGblox" section instead of replacing.

## 5. Check the result

1. `project_validate`: must report no errors.
2. `project_inspect`: show the user the mapped tree (short).
3. Suggest `rokit install` for the toolchain if `rgblox:doctor` reports tools missing (do not run installers yourself
   unless asked).
4. If Studio is connected: `studio_diff` and show the counts. Do not push; the user runs `/rgblox:push`.

Report what was created, in a short list, plus the next command to run.
