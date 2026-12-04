# ADR-012: Guard handoff follows bypass permissions

- Status: accepted (revised the same day; see "History")
- Date: 2026-12-04
- Decided by: owner (RidTheWann), 2026-12-04, in two steps: add a "skip permission" feature, because the guard "really
  demands security, but for users who want a full handoff it falls short"; then: "handoff must turn on only when the
  user uses bypass; in auto mode the guard must still trigger", and installation must get simpler. The floors below
  are the maintainer's call, recorded here for the owner's review.
- Related: ADR-004 (guard and safety policy), `docs/threat-model.md` (T1, T2, T6-T8, T16, T22)

## Context

ADR-004 made RGblox's guard a `PreToolUse` hook that answers `ask` or `deny` and never `allow`. The skills, the
Antigravity rules and the server's MCP instructions add a second gate: Claude waits for the user's yes in chat before
it passes `confirm` to `studio_push`, `studio_pull`, `snapshot_restore` or `studio_selftest`.

A hook's `ask` is a forced prompt in Claude Code, whatever the permission mode:

- Auto mode: "a PreToolUse hook's `"ask"` normally sends the tool call to the permission prompt, and the classifier
  doesn't decide it" (hooks reference, "PreToolUse `ask` decisions in auto mode"); "auto mode still shows you those
  prompts" (permission modes).
- Bypass permissions: the troubleshooting list for prompts that stay on in `bypassPermissions` includes "A `PreToolUse`
  hook answers `ask`" (permission modes, "Why the critical-path removal prompt stays on").
- `dontAsk` mode and `-p` runs deny a call that would prompt, so an `ask` there becomes a refusal.

So a user who hands a session off (an unattended session followed from the phone over Remote Control, as in owner
report R2) still got an RGblox prompt for every confirmed push, pull and restore, risky Luau, save, upload,
generation and Open Cloud write, and Claude still stopped to ask "Apply this plan?".

What a switch has to respect:

1. It must be the user's word, not the repository's or the model's. Claude Code's hook input carries
   `permission_mode` (`default`, `plan`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`), and only the user
   can put a session in `bypassPermissions`: "You can't enter `bypassPermissions` from a session you started without
   it enabled" (permission modes); it is enabled by a launch flag or by `permissions.defaultMode` in "user,
   `--settings`, or managed settings"; "`auto` and `bypassPermissions` don't take effect from project or local
   settings" (settings reference, `permissions.defaultMode`, since Claude Code 2.1.257); a hook's `setMode` to
   `bypassPermissions` "only takes effect if you launched the session with bypass mode already available" (hooks
   reference); and a project subagent's `permissionMode: bypassPermissions` applies "only when the main conversation
   does" (subagents, since 2.1.267). RGblox requires 2.1.281 (`docs/VERIFY-ON-DESKTOP.md`, step 0).
2. Antigravity's hook input has no permission mode.
3. Setting it up must be easy: the first version needed a `/config` option, and the owner found the setup confusing
   for non-technical users.

## Options

1. **Keep always-ask.** Rejected: it is the problem the owner reported.
2. **A plugin option** (`guard_mode` in `userConfig`, read by the hook as `CLAUDE_PLUGIN_OPTION_GUARD_MODE`). This was
   the first version of this ADR. Replaced: one more setting to find and explain, and it handed off in auto mode too,
   which the owner rejected.
3. **A setting in `rgblox.json` or another project file.** Rejected: the model and a cloned repository can write it,
   so injected text could turn the guard off.
4. **One environment variable for every client.** Rejected for Claude Code (a project's settings can set one through
   `env`). Used for Antigravity, which has no permission mode: `RGBLOX_GUARD`, documented as "set it in the
   environment that starts Antigravity, never in a project file".
5. **Chosen: follow Claude Code's permission mode, handing off in `bypassPermissions` only.** Nothing to configure;
   the user's existing choice of mode is the switch. Auto mode keeps RGblox's prompts, as the owner asked: there the
   classifier still reviews other calls, and a user who wants no prompts at all says so by choosing bypass.

## Decision

- Claude Code: the guard reads `permission_mode` on every call. `bypassPermissions` means handoff; every other mode,
  auto included, behaves exactly as before. No environment variable or plugin option changes this.
- Antigravity: handoff when the environment that starts Antigravity sets `RGBLOX_GUARD=handoff` (case and surrounding
  spaces ignored); anything else asks.
- In handoff the guard returns no decision where it would ask, so the client's own permission mode decides (bypass
  runs the call). The guard still never returns `allow`.
- Floors that stay in handoff:
  - the Open Cloud publish deny (ADR-004);
  - an `execute_luau` payload that claims to be RGblox's but is not byte-identical to RGblox's code is denied instead
    of asked, and hook input the guard cannot read is denied instead of asked (when it says `bypassPermissions`, or in
    Antigravity handoff): nobody reviews a handoff session, so what the guard cannot vouch for does not run;
  - the tools' own controls, which never depended on the guard: dry run first, `confirm` equal to a plan hash
    recomputed from the current folder and Studio, a snapshot before every apply, managed-only deletes, conflicts that
    block unless `force`, and read-back.
- Telling Claude: the MCP server cannot see Claude Code's permission mode, so in handoff the guard adds a note to each
  RGblox dry run (`studio_push`, `studio_pull`, `snapshot_restore`, `studio_selftest` without `confirm`): apply a
  clean plan without waiting for a yes; ask first for `force`, `allow_delete_unmanaged` or resolving conflicts.
  Claude Code's `.mcp.json` starts the server with `RGBLOX_GUARD=bypass`, so its instructions and
  `rgblox_status.guard` (`bypass`) state this rule, and an `RGBLOX_GUARD` meant for Antigravity cannot leak into
  Claude Code. In Antigravity the server reads `RGBLOX_GUARD` (`ask` or `handoff`) and its instructions say so.
- Claude still asks before `force`, `allow_delete_unmanaged`, resolving conflicts, and permanent writes outside the
  place (Open Cloud writes, uploads, generation), as the push, pull, studio-safety, assets and open-cloud skills say.
- When the guard asks in `auto` or `dontAsk` mode, its prompt ends with "RGblox's guard asks in every permission mode
  except bypass permissions."

## Evidence

- `tests/unit.test.ts`, "guard handoff mode (ADR-012)": per-call mode resolution (only `bypassPermissions` hands off
  Claude Code, whatever the environment; Antigravity only through `RGBLOX_GUARD`, and a `permission_mode` field in its
  input does not count); the same for unreadable input; each of the 19 asked calls in the test table, two of them in
  Antigravity's form, gets no decision in handoff; publish stays denied and a forged payload is denied; no input yields
  `allow`, and none yields `ask` in handoff; RGblox dry runs carry the handoff note only in handoff; the pointer appears
  only in `auto` and `dontAsk`.
- `tests/bundle.test.ts`: the committed hooks bundle prints nothing for `save_place` under `bypassPermissions`, asks
  (with the pointer) under `auto`, asks under `default` even with `RGBLOX_GUARD=handoff` or
  `CLAUDE_PLUGIN_OPTION_GUARD_MODE=handoff`, denies a publish, adds the note to a dry run, and denies unreadable input
  that says bypass while asking about other unreadable input; Antigravity hands off through `RGBLOX_GUARD`; the server
  bundle started with `.mcp.json`'s own `env` says `bypass` in its instructions and `rgblox_status`, and
  `mcp_config.json` does not pin the mode.
- `tests/studio-tools.test.ts`: `rgblox_status.guard` and the instructions for `ask`, `handoff` and `bypass`.
- Not proven yet (`docs/VERIFY-ON-DESKTOP.md` step 9b): a real Claude Code session's hook receiving
  `permission_mode: "bypassPermissions"` and `"auto"`, the note reaching Claude, and Antigravity passing
  `RGBLOX_GUARD` to the hook and the server.

## Consequences

- Users who start Claude Code with bypass permissions get no RGblox prompts and no "Apply this plan?" for clean plans.
  Bypass mode is then no gate at all for the calls the guard used to ask about, apart from the floors: text injected
  into place content or tool output that steers Claude can make Studio writes, saves, uploads, generations and Open
  Cloud writes without a human (threat model T22). The user takes this on by choosing bypass, which Claude Code
  already warns about when it is turned on; the READMEs say what RGblox does in that mode.
- Existing bypass users lose RGblox's prompts on upgrade. That is the owner's decision; the change is listed in the
  READMEs.
- Auto, Manual, `acceptEdits`, `plan` and `dontAsk` sessions keep every prompt; `dontAsk` keeps refusing what the guard
  asks about.
- The mode can change mid-session (Shift+Tab); the hook reads it on every call, and a dry run's note reflects the mode
  at that call. Claude only skips the chat yes after a note, so a stale belief errs toward asking.
- No plugin option and no `/config` step remain, so installing RGblox needs no configuration.
- The guard's tests cover both modes, and any new guarded tool needs a case in the handoff table.

## History

- First version (same day): handoff through a `guard_mode` plugin option set in `/config`, independent of the
  permission mode. Replaced by this version at the owner's request before it was merged.
