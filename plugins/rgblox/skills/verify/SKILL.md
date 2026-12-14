---
name: verify
description: Verify a Roblox game folder with RGblox's headless ladder (project schema, StyLua, selene, luau-lsp type checking with Roblox types, Lune unit tests) and fix what it finds; optionally run playtest scenarios in Studio. Use after changing Luau code, before a push, or when the user asks to check, lint, type-check or test the game, asks whether there are any selene/luau-lsp/StyLua errors, or wants to make sure nothing is broken after a refactor. Load it before calling verify_static so findings get fixed, not just listed. Not for setup problems (rgblox:doctor) or for reviewing design/security (rgblox:reviewer agent).
allowed-tools: mcp__plugin_rgblox_rgblox__verify_static mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__sourcemap_generate Read Grep Glob
---

# Verify the game

The ladder runs cheapest first. A step that cannot run (tool missing, no tests) is `skipped` with a hint; skipped is
not a failure, but say what was not checked. Never claim "verified" for a skipped step.

## Steps

1. `verify_static` (all steps). For a quick check of a few files after an edit, pass `files`.
2. Read the result per step:
   - **schema** errors: fix project files first (bad `$path`, duplicate names, invalid JSON models). Everything else
     depends on the tree being right.
   - **stylua** `failed`: formatting only. The edit hook formats files Claude writes; for others, ask before
     reformatting files the user wrote by hand (it is a large diff; in handoff, format them and say so).
   - **selene**: fix errors; fix warnings that point at real bugs (unused variables hiding typos, deprecated APIs);
     explain any you leave.
   - **analyze** (luau-lsp, `--!strict`): fix `TypeError`s properly. Do not silence them with `any` casts or by
     removing `--!strict`. If a type looks wrong because an engine API changed, check the API (see
     `rgblox:luau-core`, API-currency protocol) before working around it. Without luau-lsp it checks only Roblox API
     names (`unknown-class`, `unknown-service`, `unknown-enum`, `unknown-enum-item`). A finding that says "did you
     mean X?" names the real API: use it. Without a hint, look the API up; never replace one guessed name with another.
   - **tests**: failing Lune specs show the last lines of output; reproduce by reading the spec.
3. `analyze` skipped because definitions are not cached: ask the user once (in handoff, don't), then run
   `verify_static` with `download_definitions: true` (fetches a pinned, checksummed file from
   raw.githubusercontent.com).
4. Re-run `verify_static` until clean, or until only findings the user accepted remain.
5. Optional, needs Studio: if `tests/playtest/*.json` exist and the code has been pushed, offer `verify_playtest`
   (or delegate to the `rgblox:playtester` agent for exploratory checks).

Report: one line per step (passed / failed / skipped and why), what you fixed, what remains.
