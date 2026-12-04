# ADR-012: Guard mode `handoff` for full-handoff sessions

- Status: accepted
- Date: 2026-12-04
- Decided by: owner (RidTheWann), 2026-12-04: add a "skip permission" feature, because the guard "really demands
  security, but for users who want a full handoff it falls short". The switch, its scope and the floors below are the
  maintainer's call, recorded here for the owner's review.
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

So a user who hands a session off (bypass or auto mode, or an unattended session followed from the phone over Remote
Control, as in owner report R2) still gets an RGblox prompt for every confirmed push, pull and restore, risky Luau,
save, upload, generation and Open Cloud write, and Claude still stops to ask "Apply this plan?".

Two facts constrain a switch:

1. It must be the user's word, not the repository's or the model's. Claude Code reads plugin options (`pluginConfigs`)
   only from user or managed settings: "Claude Code ignores project and local entries because it substitutes these
   values into plugin hook, MCP, and LSP configurations, and a cloned repository must not be able to supply them"
   (settings reference, `pluginConfigs`). It exports each option to hooks as `CLAUDE_PLUGIN_OPTION_<KEY>` and
   substitutes `${user_config.KEY}` in a plugin's MCP config (plugin manifest reference, "User configuration"). An
   environment variable is weaker: a project's `.claude/settings.json` can set one through `env`. `rgblox.json` is
   weaker still: RGblox's tools and the model write it.
2. Claude Code's hook input carries `permission_mode` (`default`, `plan`, `acceptEdits`, `auto`, `dontAsk`,
   `bypassPermissions`); Antigravity's does not.

## Options

1. **Keep always-ask.** Rejected: it is the problem the owner reported.
2. **Follow Claude Code's permission mode** (no RGblox prompts in `bypassPermissions`). Only the user can enter bypass
   mode, so the signal is sound. Rejected as the default: it would silently remove the guard for every existing bypass
   user, Claude Code itself keeps hook and ask-rule prompts in auto and bypass modes, and Antigravity has no such
   field. Kept as a pointer: in those modes the guard's prompt says where the switch is.
3. **A setting in `rgblox.json` or another project file.** Rejected: the model and a cloned repository can write it,
   so injected text could turn the guard off.
4. **One environment variable for every client.** Rejected for Claude Code (a project's settings can set it). Used for
   Antigravity, which has no plugin options: `RGBLOX_GUARD`, documented as "set it in the environment that starts
   Antigravity, never in a project file".
5. **Chosen: a plugin option.** `guard_mode` in `userConfig` with fixed `options` (`ask`, `handoff`) and default
   `ask`. The hook reads `CLAUDE_PLUGIN_OPTION_GUARD_MODE`; `.mcp.json` passes `${user_config.guard_mode}` to the
   server as `RGBLOX_GUARD`. Antigravity: `RGBLOX_GUARD` for both.

## Decision

- `ask` behaves exactly as before.
- In `handoff` the guard returns no decision where it would ask, so the client's own permission mode decides: Claude
  Code's Manual mode prompts unless an allow rule matches, auto mode's classifier reviews the call, bypass mode runs
  it, `dontAsk` runs only allow-listed tools. The guard still never returns `allow`.
- Floors that stay in `handoff`:
  - the Open Cloud publish deny (ADR-004);
  - an `execute_luau` payload that claims to be RGblox's but is not byte-identical to RGblox's code is denied instead
    of asked, and hook input the guard cannot read is denied instead of asked: nobody reviews a handoff session, so
    what the guard cannot vouch for does not run;
  - the tools' own controls, which never depended on the guard: dry run first, `confirm` equal to a plan hash
    recomputed from the current folder and Studio, a snapshot before every apply, managed-only deletes, conflicts that
    block unless `force`, and read-back.
- The server reports the mode (`rgblox_status.guard` and its MCP instructions). In `handoff` Claude confirms clean dry
  runs of push, pull, restore and selftest without waiting for a chat yes. It still asks before `force`,
  `allow_delete_unmanaged`, resolving conflicts, and permanent writes outside the place (Open Cloud writes, uploads,
  generation), as the push, pull, studio-safety, assets and open-cloud skills say.
- In `ask` mode, when Claude Code reports `bypassPermissions`, `auto` or `dontAsk`, the guard's prompt ends with
  "For a full-handoff session, set RGblox's guard mode to handoff in /config."
- Values are parsed strictly: anything but `handoff` (case and surrounding spaces ignored) is `ask`, including an
  unsubstituted `${user_config.guard_mode}`.

## Evidence

- `tests/unit.test.ts`, "guard handoff mode (ADR-012)": mode resolution per client (a plain environment variable does
  not hand off Claude Code); each of the 19 asked calls in the test table, two of them in Antigravity's form, gets no
  decision in `handoff`; publish stays denied and a forged payload is denied; no input yields `allow`, and none yields `ask` in
  `handoff`; the pointer appears only in `bypassPermissions`, `auto` and `dontAsk`.
- `tests/bundle.test.ts`: the committed hooks bundle with `CLAUDE_PLUGIN_OPTION_GUARD_MODE=handoff` prints nothing for
  `save_place` under `bypassPermissions`, denies a publish and unreadable input, and asks (with the pointer) when only
  `RGBLOX_GUARD` is set; Antigravity hands off through `RGBLOX_GUARD`; the server bundle started with
  `RGBLOX_GUARD=handoff` says so in its instructions and in `rgblox_status`.
- `tests/studio-tools.test.ts`: `rgblox_status.guard` and the instructions for both modes.
- `claude plugin validate --strict plugins/rgblox` (Claude Code 2.1.336) passes and lists
  `optionDefaults: rgblox guard_mode` and `mcpServerEnv: rgblox ["RGBLOX_GUARD"]`.
- Not proven yet (`docs/VERIFY-ON-DESKTOP.md` step 9b): Claude Code's `/config` row and enable dialog for the option,
  a real hook process receiving `CLAUDE_PLUGIN_OPTION_GUARD_MODE`, Claude Code's export of the option replacing a
  same-named variable from a project's `env` (Claude Code's docs do not list `CLAUDE_PLUGIN_OPTION_*` among the names
  a project cannot set; a project trusted that far can run its own hooks anyway), and Antigravity passing
  `RGBLOX_GUARD` to the hook and the server.

## Consequences

- Users who hand off get no RGblox prompts. Their client's permission mode is then the only gate for the calls the
  guard used to ask about, apart from the floors. With bypass mode that means no gate: text injected into place
  content or tool output that steers Claude can make Studio writes, saves, uploads, generations and Open Cloud writes
  without a human (threat model T22). The user takes this on by choosing `handoff`; the READMEs and the option's
  description say what it does.
- The hook reads the option on every call; the server reads `RGBLOX_GUARD` when it starts, so its instructions and
  `rgblox_status` follow a change in the next session (or after reconnecting the server in `/mcp`). Either mismatch
  errs toward asking: a hook in `ask` mode still prompts, and a server in `ask` mode still has Claude wait for a yes.
- `options` in `userConfig` needs Claude Code 2.1.271 or later (older versions cannot load the plugin); RGblox already
  requires 2.1.281 (`docs/VERIFY-ON-DESKTOP.md`, step 0). Claude Code may show the option when the plugin is enabled
  or updated; the default `ask` changes nothing.
- The guard's tests now cover both modes, and any new guarded tool needs a case in the handoff table.
