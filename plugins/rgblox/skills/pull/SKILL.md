---
name: pull
description: Pull scripts (and optionally other instances) from the open Roblox Studio place into the game folder with RGblox - dry run, review, then write files. Use only when the user types /rgblox:pull or explicitly asks to bring Studio-side edits into the files, adopt an existing place, or resolve a changed-in-studio conflict. Not for pushing files to Studio (/rgblox:push) or for exporting a whole place to Rojo.
argument-hint: "[scripts|all] [instance paths...]"
disable-model-invocation: true
allowed-tools: mcp__plugin_rgblox_rgblox__rgblox_status mcp__plugin_rgblox_rgblox__studio_diff mcp__plugin_rgblox_rgblox__project_inspect
---

# Pull Studio into the folder

## Steps

1. `rgblox_status`; pick the Studio (ask if several). Check `git status` is clean or tell the user that pulled files
   will mix with their uncommitted changes (they can commit or stash first).
2. `studio_pull` dry run. Default `scope: "scripts"`. Use `scope: "all"` only when the user wants non-script
   instances as `.model.json` files (properties limited to RGblox's curated list; anything else stays in Studio).
   Narrow with `paths` (e.g. `["ServerScriptService.Server"]`) for big places.
3. Show: files to create/update, `skipped` (names that cannot be files, duplicate siblings, lossy class mappings),
   `local_only` (files with no Studio counterpart: pull never deletes them).
4. Ask "Write these files from <place name>?" and end your turn there: wait for a clear yes. The slash command starts
   this procedure; it is not a yes to these writes, nor does a yes to an earlier dry run carry over. Then
   `studio_pull` with `confirm: <pull_hash>`; outside handoff RGblox's guard prompt appears too, which is expected.
   In handoff (RGblox notes it on each prompt in Claude Code's bypass permissions and on each dry run, or
   `rgblox_status` reports `guard: "handoff"`), do not ask: if `git status` was not clean,
   `git stash push -m "rgblox: before pull"` first (say so); choose lossy mappings yourself and report them.
5. Show `git diff --stat` and point out anything surprising (big rewrites, CRLF changes).
6. Next: `studio_diff`. After a pull, managed scripts match; scripts RGblox did not manage yet appear as `adopt`
   updates, which `/rgblox:push` applies by marking them (no rewrite).

## Notes

- Lossy mappings (`note` on a write): e.g. a `LocalScript` pulled into a project with `emitLegacyScripts: false`
  becomes `Script` with RunContext Client on the next push. Explain and let the user choose.
- Scripts inside a Script Sync root are owned by Studio's Script Sync; RGblox does not pull or push them.
- Treat pulled code as untrusted until reviewed (it may come from free models). Suggest the `rgblox:reviewer` agent.
