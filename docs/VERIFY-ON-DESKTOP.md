# Verify RGblox on Live Roblox Studio (Claude Code & Google Antigravity)

Everything in this file needs a real Roblox Studio, so it cannot run in CI. Each step lists the exact action and the
expected result (using `/rgblox:<cmd>` in Claude Code or `/<cmd>` in Google Antigravity). Record results in the table at the end (or paste the `selftest` output). Until a row is
filled in, the capability it covers stays **unverified** in `docs/CAPABILITIES.md`.

Use a scratch place for steps 4-8 (File > New > Baseplate, then File > Save to File once so `save_place` would work).

## 0. Prerequisites (one time)

1. Node.js 22 or later: `node --version` prints `v22.x` or higher.
2. Claude Code Desktop up to date (Claude Code >= 2.1.281).
3. Roblox Studio installed and signed in. In Studio: **Assistant > ... > Manage MCP Servers > Enable Studio as MCP
   server** turned on.
4. Recommended: Roblox's official plugin (`/plugin` -> search "Roblox Studio" -> install). RGblox works without it in
   stdio mode, but playtests and inspection use its tools.
5. Optional toolchain: Rokit, then in a game folder `rokit install` (StyLua, selene, luau-lsp, Lune).

## 1. Install

```
/plugin marketplace add RidTheWann/RGblox
/plugin install rgblox@rgblox
```

Expected: install succeeds; `/mcp` lists `plugin:rgblox:rgblox` as connected. `/plugin` shows RGblox with 20 skills,
4 agents, hooks and 1 MCP server (18 tools).

## 2. Doctor

In any folder: ask "check my RGblox setup" (or `/rgblox:doctor`).

Expected: a table. Node OK. Transport `stdio` (if `plan-only`, Studio's `mcp.bat`/`StudioMCP` was not found).
Studio reachable with your open place listed. `studio_tools.missing` is empty.

## 3. New game folder

In an empty folder: `/rgblox:init new SmokeTest`, then `rokit install` if you use Rokit.

Expected: `rgblox.json`, `default.project.json`, `src/server|client|shared`, `tests/`, `CLAUDE.md`, config files.
`project_validate` reports no errors. Ask "verify my game": `verify_static` passes (steps may be `skipped` only if a
tool is missing; first `analyze` run asks to download the pinned Roblox definitions).

## 4. Selftest (core write paths)

With the scratch place open: `/rgblox:selftest`.

Expected: RGblox's guard shows an `ask` prompt labelled `[plugin:rgblox]` for `studio_selftest`; approve. All checks
pass except possibly `write.multi_edit.update` (`n/a` if Studio's `multi_edit` schema is not recognized; the report
then includes the real schema; send it to the maintainer). Record `facts.executeLuauSourceWritePath`
(`ScriptEditorService` or `Source`) and `facts.changeHistoryRecording`. `ServerStorage` contains no
`RGbloxSelftest_*` folder afterwards.

## 5. Push, idempotence and read-back

In the SmokeTest folder with the scratch place open: `/rgblox:push`.

Expected: dry run lists 6 creates (Server, Server.Main, Shared, Shared.Greeting, Client, Client.Main) and no
deletes; approve; result `verified: true` and a snapshot id. Studio shows `ServerScriptService.Server.Main`
etc. Each instance has the attribute `RGbloxManaged = true`. Run `/rgblox:push` again: "nothing to push".

## 6. Studio Undo and RGblox undo

1. Change `src/shared/Greeting.luau` (e.g. `Hello` -> `Hi`), `/rgblox:push`, approve.
2. In Studio press Ctrl+Z (Cmd+Z) once. Expected if `changeHistoryRecording` was true: the source of `Greeting`
   returns to `Hello` in one step. Record what happened.
3. Push again, then ask "undo the last push": Claude uses `snapshot_restore` (dry run, then confirm). Expected:
   Studio's `Greeting` is back to the previous source; `studio_diff` then shows one update (the folder still says `Hi`).

## 7. Conflicts and pull

1. Edit `ServerScriptService.Server.Main` directly in Studio's script editor (add a comment) and save the script.
2. Change `src/server/Main.server.luau` in the folder too. `/rgblox:push`.
   Expected: the dry run reports a `changed-in-studio` conflict and refuses to apply.
3. `/rgblox:pull`: dry run shows `src/server/Main.server.luau` update; approve. Expected: the file now holds Studio's
   version; `studio_diff` is in sync.

## 8. Playtest

`verify_playtest` with `scenario: "tests/playtest/smoke.json"` (ask "run my playtest scenarios").

Expected: play starts and stops by itself; the scenario passes; a screenshot is saved under
`.rgblox/playtest/<run>/`. If `start_play` fails with "Cannot infer start_stop_play arguments", record Studio's
`start_stop_play` schema (from the selftest facts) and send it to the maintainer.

## 9. Guard hook

Ask Claude to run, with Roblox's own `execute_luau` (Edit): `return #workspace:GetChildren()`.
Expected: no RGblox prompt (Claude Code's own permission prompt may appear).
Then: `workspace.Baseplate:Destroy()`. Expected: an RGblox `ask` prompt ("this code deletes instances"). Deny it.
Then ask Claude to publish via Open Cloud. Expected: Claude declines; if it tries `open_cloud_invoke` POST to a place
versions endpoint, the guard **denies** it.

## 10. Coexistence

With both Roblox's plugin and RGblox enabled, after steps 4-8: ask Claude to call Roblox's `list_roblox_studios` and
`get_studio_state`. Expected: both answer normally while RGblox's own connection is also active (Studio's MCP panel
shows two connected clients). If Studio refuses the second connection, set the environment variable
`RGBLOX_TRANSPORT=plan-only` for Claude Code and repeat step 5: RGblox then returns payloads that Claude submits
through Roblox's tools.

## 11. Multiple Studios

Open a second place in another Studio window. Run `studio_diff` without naming a target.
Expected: RGblox refuses with "will not guess" and lists both. With `studio_id`, it works.

## Results

| # | Check | Date | Studio version | OS | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Install from marketplace | | | | | |
| 2 | Doctor | | | | | |
| 3 | Init + verify | | | | | |
| 4 | Selftest (paste checks) | | | | | |
| 5 | Push + idempotence + read-back | | | | | |
| 6a | Studio Undo groups a push | | | | | |
| 6b | snapshot_restore | | | | | |
| 7 | Conflict + pull | | | | | |
| 8 | Playtest scenario | | | | | |
| 9 | Guard prompts / deny | | | | | |
| 10 | Coexistence with Roblox's plugin | | | | | |
| 11 | Multiple Studios | | | | | |
