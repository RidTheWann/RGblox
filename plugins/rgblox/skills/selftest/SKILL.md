---
name: selftest
description: Run RGblox's Desktop selftest against the open Roblox Studio place and fill in the verification record - connection, both script write paths, read-back, snapshot undo, unmanaged-delete refusal, coexistence with Roblox's own plugin. Use only when the user types /rgblox:selftest or asks to verify RGblox on their machine. Not for checking a game's code (rgblox:verify) or general setup advice (rgblox:doctor).
disable-model-invocation: true
allowed-tools: Read mcp__plugin_rgblox_rgblox__rgblox_status mcp__plugin_rgblox_rgblox__studio_diff
---

# RGblox selftest (Desktop)

Proves on a real Studio what CI can only prove against MockStudio. It touches only a temporary folder
`ServerStorage.RGbloxSelftest_<stamp>`, which it deletes. Use a scratch place if possible (a new Baseplate is ideal).

## Steps

1. **Status.** `rgblox_status`. Record: RGblox version, Node version, transport (`stdio` expected), Studio name,
   tool count, missing/extra Studio tools, guard mode. If several Studios are open, ask which one and pass `studio_id`.
2. **Selftest.** First tell the owner, in one sentence, what it does (creates, edits and deletes a temporary folder in
   `ServerStorage`); only then call `studio_selftest` with `confirm: "run-selftest"` (the guard asks unless the
   session is in handoff; approve it). Keep the full JSON result. If the guard's prompt is declined or never answered,
   the selftest did not run: stop there and reply with what it would touch, that it did not run, the status results
   and whether the owner wants to run it again (a scratch place is safer).
3. **Coexistence.** Right after, use Roblox's own plugin tools (not RGblox): `list_roblox_studios`, then
   `get_studio_state` for the same Studio. Both must answer. Record whether the RGblox connection and Roblox's
   connection worked side by side. Check `/mcp` mentally: both `plugin:rgblox:rgblox` and the Roblox server listed.
4. **Studio Undo (manual, owner).** If `undo.change_history_recording` passed, ask the owner to try: run
   `/rgblox:push` on a tiny change in a scratch place, then press Ctrl+Z / Cmd+Z once in Studio, and report whether the
   whole push was undone in one step. Record the answer.
5. **Guard check.** Ask Claude (yourself) to run, via Roblox's `execute_luau`, the harmless code
   `return "guard-check"` and then `local x = Instance.new("Part") x:Destroy() return "ok"`: the first should run
   without an RGblox prompt, the second must show an RGblox `ask` prompt (in handoff, such as Claude Code with bypass
   permissions: no RGblox prompt). The owner may deny it; record what appeared and the permission mode.
6. **Record.** Open with one line saying what the selftest touched (only a temporary folder
   `ServerStorage.RGbloxSelftest_<stamp>`, which it creates, edits and deletes). Then show a table of every check (id,
   pass/fail/n.a., detail) and the facts (`executeLuauRawOutput`, `executeLuauSourceWritePath`,
   `changeHistoryRecording`, `multiEditSchema`). Tell the owner to paste it into the results table of
   `docs/VERIFY-ON-DESKTOP.md` in the RGblox repo (or send it back to the RGblox maintainer). The raw JSON is also saved
   in `.rgblox/selftest-<date>.json` when a game folder is open.

A failed check is a result, not something to work around. Do not retry with different settings unless the owner asks.
