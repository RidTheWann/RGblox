---
name: playtest-qa
description: Use whenever a gameplay bug should be reproduced, behaviour checked in play mode, or a regression check added, even when the likely cause is already visible in the code. Plans and runs playtests of a Roblox game in Studio with RGblox - write JSON playtest scenarios, run them with verify_playtest, drive Studio's play/input/console/screenshot tools, and turn a bug report into a reproducible check. Not for static checks without Studio (rgblox:verify) or for code review (rgblox:reviewer agent).
allowed-tools: mcp__plugin_rgblox_rgblox__rgblox_status mcp__plugin_rgblox_rgblox__studio_diff Read Glob
---

# Playtest QA

Playtests need a live Studio with the latest code pushed. `studio_diff` should show no pending ops; otherwise you are
testing stale code (push first, with the user's approval, or by yourself in handoff).

## Scenario files (`tests/playtest/*.json`)

```json
{
  "name": "coin pickup adds to leaderstats",
  "steps": [
    { "start_play": {} },
    { "wait": 3 },
    { "luau": { "datamodel": "Server", "code": "return #game:GetService('Players'):GetPlayers()", "expect": "1" } },
    { "call": "character_navigation", "args": { "...": "Studio's own arguments for this tool" } },
    { "wait": 1 },
    { "luau": { "datamodel": "Server", "code": "local p = game:GetService('Players'):GetPlayers()[1] return p.leaderstats.Coins.Value", "expect": "1" } },
    { "console": { "expect_not_contains": "Error" } },
    { "screenshot": {} },
    { "stop_play": {} }
  ]
}
```

- `luau` steps observe; they must not change game state except to set up the test (e.g. teleport a character).
- `expect` compares the trimmed text output; `expect_json` compares parsed JSON. Return a string or JSON.
- `call` passes arguments straight to a Studio tool. Studio's argument shapes are not published; read the tool's
  schema from your tool list before writing `args`, and keep them in the scenario once they work.
- Writes, uploads, `save_place` and `multi_edit` are refused inside scenarios.

## Running

- `verify_playtest` with no args lists scenarios; `scenario: "<file>"` runs one, `"all"` runs every file. Play is
  always stopped at the end. Screenshots are saved under `.rgblox/playtest/<run>/`.
- For exploration, the `rgblox:playtester` agent combines scenarios with Studio's own tools. Studio's `subagent`
  (`playtest`) can help too, but confirm its claims with console output or state reads.
- Prefer screenshots; record video only when motion or timing is the question.

## Reporting a run

Say how many scenarios passed. For each failing one, give:

- its file and the failing step: the step's index, what it expected and what came back;
- the console lines that explain it (`consoleTail`), quoted;
- the screenshot paths from the result, so the user can open what the camera saw;
- the file and line to fix in the folder: the console names Studio's instance path
  (`ServerScriptService.Server.Coins:18`), which maps to a file through the project.

A failing scenario is fixed only when a re-run passes; until then, say it fails.

## From bug report to regression check

1. Reproduce manually with Studio's tools; capture the console lines and a screenshot.
2. Encode the shortest reliable reproduction as a scenario with an `expect` that fails now.
3. Fix the code (in the folder), push, re-run until it passes. Keep the scenario.

Flaky step? Add a `wait`, or poll in Luau (`for i = 1, 20 do ... task.wait(0.25) end`) and return the final state,
instead of loosening the assertion.
