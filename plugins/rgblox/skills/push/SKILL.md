---
name: push
description: Push the game folder into the open Roblox Studio place with RGblox - verify, diff, show the plan, apply only the approved plan hash, then confirm by read-back. Use only when the user types /rgblox:push or explicitly asks to push or sync their files into Studio. Not for pulling Studio edits into files (use /rgblox:pull), not for publishing or saving the place (never done by RGblox), and not for Rojo-served projects.
argument-hint: "[--force] [--allow-delete-unmanaged]"
disable-model-invocation: true
allowed-tools: mcp__plugin_rgblox_rgblox__rgblox_status mcp__plugin_rgblox_rgblox__verify_static mcp__plugin_rgblox_rgblox__studio_diff mcp__plugin_rgblox_rgblox__project_validate
---

# Push the folder into Studio

`studio_push` is the only RGblox tool that writes to Studio. It is safe by construction (dry run first, confirm by
plan hash, snapshot before apply, managed-only deletes, read-back), but the decision to apply belongs to the user:
plan by plan (the default) or in advance (handoff: the user started Claude Code with bypass permissions, or set
`RGBLOX_GUARD=handoff` for Antigravity).

## Steps

1. **Target.** `rgblox_status`. If several Studios are open and `rgblox.json` does not pick one, ask which (show
   names), then pass `studio_id` to every call. If the project is in `rojo` mode, stop: Rojo owns syncing.
2. **Verify.** `verify_static` with `steps: ["schema", "stylua", "selene", "analyze"]`. Errors block the push: fix
   them first (show the findings). Warnings: mention, continue.
3. **Diff.** `studio_push` without `confirm` (dry run). Show the user:
   - counts (create / update / delete) and the ops list (group long lists by folder);
   - every **delete** explicitly;
   - conflicts and what they mean (below);
   - the `plan_hash`.
4. **Ask.** "Apply this plan to <place name>?" Wait for a clear yes. A yes to an earlier plan does not carry over.
   In handoff (RGblox notes it on each prompt in Claude Code's bypass permissions and on each dry run, or
   `rgblox_status` reports `guard: "handoff"`), do not ask: settle conflicts and flags yourself (below), say which
   plan you are applying, and go on.
5. **Apply.** `studio_push` with `confirm: <plan_hash>` and the same flags. Outside handoff the user's permission
   prompt and RGblox's guard prompt appear (auto mode included); that is expected. In handoff nothing prompts.
6. **Report.** `verified` (read-back found no remaining differences), the snapshot id (undo with
   `snapshot_restore`), `change_history_recording` (whether Studio's Undo groups the push), failed ops, fallbacks.
   If not verified, show `remaining` and stop; do not loop pushes.
7. Suggest a playtest (`verify_playtest` or the `rgblox:playtester` agent) and a git commit. Never call
   `save_place` or publish; tell the user to save/publish from Studio when they are happy.

## Conflicts and flags

- `changed-in-studio`: the script was edited in Studio after the last push. Default: run `/rgblox:pull` to keep
  Studio's version, then re-apply local intent. Only pass `force: true` if the user says to discard Studio's edits.
- `unmanaged-differs`: a script with the same path exists in Studio but RGblox never managed it. Pull it first
  (adoption), or force if the user confirms the file version should win.
- `class-mismatch-unmanaged` / `ambiguous`: RGblox will not touch these. Explain; the user fixes them in Studio or
  renames in the folder.
- `unmanaged-kept`: Studio-only instances under a managed folder. Kept. Only with the user's explicit request,
  `allow_delete_unmanaged: true` deletes them (they are in the snapshot).
- The plan hash changes whenever the folder or Studio changes. If `confirm` is refused, show the new plan again.
- In handoff these are your calls, made without asking: keep Studio's edits by pulling when they look deliberate,
  otherwise `force`; fix `class-mismatch-unmanaged` / `ambiguous` yourself (rename in the folder, or fix the instance
  with Luau); pass `allow_delete_unmanaged` when the change needs it. Everything is in the snapshot; report each
  choice with the snapshot id.

## Plan-only transport

If `rgblox_status` reports `plan-only`, `studio_push` returns `needs_studio_call` / `steps`: run each payload with
Roblox's own `execute_luau` (`datamodel_type: "Edit"`, `studio_id` from `list_roblox_studios`) in order, pass outputs
back as instructed (`live_state`, `snapshot_create` with `capture_result`), then `studio_diff` to verify. Submit the
payload text unchanged.
