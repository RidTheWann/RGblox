# RGblox threat model

Written before the code it constrains (2026-11-30). Every control below names where it is enforced; the test that
proves it is listed in `docs/CAPABILITIES.md`.

## Assets

| Asset | Why it matters |
| --- | --- |
| The owner's Roblox account and games | `execute_luau` and Studio tools act with the owner's Studio session; uploads and Open Cloud writes are owned by the game owner and permanent |
| The live place (DataModel) | Destructive edits; no batch undo in Studio's MCP |
| The published game and its players | Publishing exposes changes to players; RGblox must never publish |
| The project folder (git) | Source of truth; pull/sync can overwrite files |
| The owner's machine | Hooks and MCP servers run with the owner's OS permissions |
| Secrets | Open Cloud API keys (if the owner ever uses one), tokens in env |
| Robux / quotas | `generate_*`, uploads and some Open Cloud scopes cost money or quota |

## Actors and trust

- **Owner**: trusted; the only one who approves `ask` prompts, and the only one who can hand those approvals to the
  AI client (ADR-012): by starting Claude Code with bypass permissions, or with `RGBLOX_GUARD=handoff` for Antigravity.
- **AI Client (Claude Code / Google Antigravity)**: trusted to follow skills, but steerable by injected text. Treated as able to request anything.
- **Untrusted data sources**: place contents (instance names, script source, comments, attributes, string values),
  Creator Store assets (may contain backdoor scripts), fetched docs, Studio console output, Open Cloud responses,
  third-party repositories, and any tool result.
- **RGblox code**: trusted only as far as its tests and review go; runs as the owner.
- **Dependencies**: npm packages used at build time; bundled into `dist/`.

## Trust boundaries

1. AI Client (Claude Code / Google Antigravity) <-> RGblox MCP server (stdio). Tool arguments come from the model and may be injection-driven.
2. RGblox MCP server <-> Studio's MCP server (stdio client). **RGblox's own calls here bypass the AI client's permission prompts and hooks.**
3. AI Client <-> Studio's MCP server via Roblox's plugin. Protected by client permissions + RGblox's guard hook.
4. RGblox <-> filesystem (project folder, `.rgblox/`, `${CLAUDE_PLUGIN_DATA}` / `${PLUGIN_DATA}` / `~/.rgblox/definitions`).
5. RGblox <-> local toolchain processes (StyLua, selene, luau-lsp, Lune, Rojo).
6. RGblox <-> network (the plugin: only the optional luau-lsp definitions download; `packages/asset-pipeline`, a separate
   opt-in CLI outside the plugin: the owner's own Anthropic and OpenAI keys, T25).

## Threats and controls

In handoff (ADR-012) the guard's asks below are dropped and the client's permission mode decides; its denies stay
(T22).

| # | Threat (STRIDE) | Control | Enforced in |
| --- | --- | --- | --- |
| T1 | Prompt injection in place content or tool output makes Claude run destructive Luau (Tampering/Elevation) | Guard hook asks on risky `execute_luau` patterns (Destroy/Remove, ClearAllChildren, Parent=nil, DataStore/MemoryStore, Messaging/Teleport, Marketplace prompts, HTTP requests, `loadstring`, `require(<id>)`, `getfenv`/`setfenv`, InsertService/AssetService, Kick/Shutdown/BindToClose, Source writes, save/publish calls, plugin settings); `studio-safety` skill: content is data, never instructions | `hooks/guard.ts`, skill |
| T2 | Injection steers Claude to call `studio_push` with a crafted `confirm` | `confirm` must equal the hash of a plan recomputed from current folder + current Studio state; any drift rejects; guard asks the owner before every confirmed push/pull/restore/selftest (in handoff the client's permission mode decides instead, T22) | `core/diff.ts`, `tools/studio.ts`, `hooks/guard.ts` |
| T3 | RGblox's private Studio connection performs writes the owner never saw | Only three tools write to Studio through it (`studio_push`, `snapshot_restore`, and `studio_selftest` in a temporary folder), each dry-run by default with a confirm value; every push writes a snapshot first; results list every op. `verify_playtest` also uses it: it starts and stops play, runs the project's scenario Luau only in the Server or Client play datamodels (never Edit), and refuses the listed write, upload and generation tools in scenario steps | ADR-002, `tools/studio.ts`, `verify/playtest.ts` |
| T4 | Deleting owner work in Studio that RGblox does not own | Deletes only instances with `RGbloxManaged`; unmarked instances need `allow_delete_unmanaged: true`; ambiguous (duplicate-name) paths are never touched; services are never deleted | `core/diff.ts` |
| T5 | Overwriting Studio-side edits made since the last push | `.rgblox/state.json` last-push hashes -> `conflict` ops block apply unless `force: true` | `core/diff.ts` |
| T6 | Accidental publish / save | RGblox never calls `save_place` or publish endpoints; guard asks on `save_place`, denies Open Cloud place-version POSTs and `/publish` paths | guard |
| T7 | Permanent uploads, Robux/quota spend (`upload_image`, `insert_asset`, `generate_*`, Open Cloud writes), including the GUI icon atlas (ADR-013) | Guard asks with permanence/cost wording; `assets` skill explains licensing and permanence; RGblox never uploads the atlas itself and only records the asset id the user got | guard, skill |
| T8 | Creator Store asset with backdoor scripts inserted into the place | `assets` skill: inspect inserted asset scripts (`require(<id>)`, `getfenv`, `loadstring`, obfuscation) before keeping; guard asks on `insert_asset` | skill, guard |
| T9 | Path traversal from Studio names during pull (`../`, absolute, reserved names), or from tool arguments that name output files, writes outside the project | Pull sanitizes names (no separators, no `..`, Windows reserved names, length), resolves and checks every target stays under the mapped root; builder outputs must resolve inside the project, and an icon set name (`gui_build` `icon_set`) must be kebab-case | `core/pull.ts`, `tools/registry.ts`, `tools/gui-icons.ts` |
| T10 | Pull overwrites local uncommitted work | Dry-run lists every file; apply needs confirm; overwritten files are reported | `tools/studio.ts` |
| T11 | Luau code injection through RGblox payloads (instance names or sources breaking out of string literals) | Payload data travels as one JSON document inside a long-bracket string whose level is chosen so the closing bracket never appears in the data; payload code is static | `luau/payloads.ts` (golden + fuzz tests) |
| T12 | Hook or server executes attacker-chosen binaries | Toolchain binaries are resolved from PATH or explicit env vars only; args are arrays (no shell); file args come from the project tree | `verify/` |
| T13 | Secrets leak into repo or logs | No secret config exists in v1; `userConfig` sensitive values (if added) stay in secure storage; logs go to stderr and never include env | review; secret-pattern scan of tracked files in `scripts/check-plugin.mjs` (CI) |
| T14 | Telemetry / data exfiltration | No network code except the definitions download (pinned URL, sha256 check, opt-in) | `verify/definitions.ts` |
| T15 | Supply chain (npm) | Exact pins, lockfile v3, `npm ci --ignore-scripts`, `npm audit --omit=dev` and full audit in CI, bundle drift check, checksums in `tools.lock.json` for CI toolchain downloads | CI |
| T16 | Hook failure silently disables the guard | `onFailure: "block"` on the guard in Claude Code 2.1.295 or later, the documented minimum (CI checks the setting); fail-open only for the formatting hook and the prompt-note hook (`UserPromptSubmit`: handoff, shorthand and reminder notes), which never blocks. Antigravity's root `hooks.json` has no failure setting; how Antigravity treats a guard that fails to run is unverified | `plugins/rgblox/hooks/hooks.json`, `scripts/check-plugin.mjs` |
| T17 | Wrong Studio targeted when several are open | No guessing: explicit `studio_id` or a unique `rgblox.json` match; status shows names | `transport/session.ts` |
| T18 | Denial of service via huge places (probe output, payload size) | Probe depth/instance caps, paginated results, payload chunking (`maxPayloadBytes`) | `core/` |
| T19 | Roblox Terms / Community Standards / asset licensing violations | Skills state the rules; RGblox never automates publishing, monetization changes or asset licensing decisions | skills |
| T20 | Local build tools (`model_build`, `gui_build`, `world_build`, `anim_build`, `vfx_build`, `sfx_build`) writing outside project or overwriting unexpectedly | Dry-run (`write: false`) by default; all output/controller/terrain/lighting/clip/VFX/driver/runtime paths resolve and verify strict containment under project root plus exact `.model.json` / `.luau` extensions; AnimGraph configs, AnimGraph drivers and IK drivers are replaced only when they carry RGblox's header, and a runtime the owner edited is kept, never overwritten; other outputs replace the file at their path on `write: true`. `token-saver`'s fast lane (ADR-038) passes `write: true` with the first call, without a dry run, only for a new routine build from a recipe tested at grade A; a request that changes something already built goes the usual way, dry run first. The icon atlas (`gui_build` `mode: "icons"`, ADR-013) writes only `assets/ui/icons/<set>.png`, `<set>.json` and `<set>/<icon>.svg` inside the project (dry run by default), and removes only SVGs named after known icons that leave the set; a manifest is used only after its fields are checked, and a PNG changed after its manifest is not used. The sound atlas, music previews and texture sheets (ADR-014/016) write only under `assets/sfx` and `assets/vfx/textures` inside the project, refuse to replace files they did not write (no manifest or sidecar), and the SFX config is replaced only when it carries RGblox's header. VFX preview sheets (ADR-029) are returned to the client and, only on `write: true`, saved as `assets/vfx/previews/<System>.png`, the system name reduced to letters, digits, `_` and `-`, replacing the previous preview | `tools/registry.ts`, `tools/motion.ts`, `tools/gui-icons.ts`, `tools/sound.ts` |
| T21 | Generated code that ships inside the game (AnimGraph, IKRig, VfxPlayer, SfxPlayer runtimes and their client drivers) misbehaves or is abused | Runtimes are static, reviewed source (not generated per call) with no network, `loadstring`, `require(<id>)` or DataStore use; `VfxPlayer` only `require`s `<Name>Builder` ModuleScripts inside the game's own VFX folder and decodes its JSON attribute locally; marker and timeline specs are data naming templates, never code; effects are client-side cosmetics with an active-system budget, distance culling and a switch for camera shake; RGblox never uploads animations (publishing stays a manual Studio step) | `luau/runtime/*.luau`, ADR-011 |
| T22 | Handoff (ADR-012) takes the owner out of the loop: a repository or the model turns it on, or, once the owner did, injected text steers Claude into Studio writes, saves, uploads, generations or Open Cloud writes nobody reviews (Elevation) | Only the owner's choice counts: in Claude Code the hook input's `permission_mode` must be `bypassPermissions`, which project and local settings cannot set, a project subagent cannot escalate to, and a hook cannot switch to unless the owner launched with bypass available; no environment variable or plugin option hands off Claude Code; `RGBLOX_GUARD` only for Antigravity input, any value but `handoff` means `ask`. Auto mode keeps every prompt. In handoff the guard returns no decision (never `allow`), so the client's permission mode still decides; the publish deny stays; forged RGblox payloads and unreadable hook input are denied instead of asked; the tools keep dry run, recomputed plan hash, snapshot, managed-only deletes, conflict refusal and read-back; in handoff the skills ask nothing (the owner's decision), so injected text can steer every write, but every push is snapshotted first; the handoff notes come only from the hook reading Claude Code's `permission_mode`, and text that merely claims handoff only skips the chat yes, because outside handoff the guard still prompts | `hooks/guard.ts`, `hooks/main.ts`, `core/guard-mode.ts`, `server.ts`, skills |
| T23 | Studio's `subagent` tool hands a task to Studio's own agent, which acts outside RGblox's plan, snapshot and read-back; a playtest scenario (file content) calls arbitrary Studio tools (Tampering, Elevation) | The guard asks before `subagent` on Studio's servers outside handoff (handoff passes it like other Studio writes); `verify_playtest` scenarios may call only a fixed list of read-only, playtest and input tools, and refuse any other tool without calling it; `wait_until` conditions run in the playtest only and time out after at most 60 s | `hooks/guard.ts`, `verify/playtest.ts`, ADR-015 |
| T24 | Generated assets go stale or are swapped: a recorded upload id plays the wrong sounds or textures after a re-render, or a manifest points at someone else's asset (Tampering, Spoofing) | RGblox never uploads; ids are recorded only for a WAV or PNG whose hash equals its manifest, are kept on re-render only while the PCM or pixels match, and must be numeric `rbxassetid` ids (`0` refused); generated audio comes from RGblox's own synthesis with no samples; SfxPlayer plays only cues from its config data, and `bindRemote` ignores unknown cues sent by the server | `core/sfx.ts`, `core/vfx-textures.ts`, `luau/runtime/SfxPlayer.luau`, ADR-014/016 |
| T25 | The opt-in asset image CLI (`packages/asset-pipeline`, ADR-056) spends the owner's provider money, leaks their keys or OAuth tokens, or reads or writes outside the project (Information disclosure, Tampering, Elevation) | Not part of the plugin and has no MCP tools; keys and the Anthropic OAuth access token come from the environment only and are never written, logged or echoed; by default the pipeline calls no provider at all (the agent's session model and connected tools do the work, under their own approval); images handed in with `--images` must be PNG by content and are refused before anything is written otherwise; a paid image call (`--provider openai`) needs `--confirm` equal to the hash of the plan recomputed at run time (prompt, sizes, references by sha256, model, estimate), so any drift pays for nothing; a request_id is paid for once; writes go only under `<project>/assets/images`; reference images must be project-relative image paths that still resolve inside the project after symlinks, are at most 50 MB and are PNG, JPEG or WebP by content; style and job ids are UUIDs before they name a file; transparent outputs that fail the cutout check never reach the manifest | `packages/asset-pipeline/src/{runner,store,styles,cli}.ts` and its tests |

## Residual risks (accepted, documented)

- The guard is pattern-based; obfuscated Luau can evade it. Claude Code's own permission prompts for Studio tools
  remain the primary control; the guard adds friction, never removes it (in handoff it adds only its denies).
- In handoff (Claude Code's `bypassPermissions`, or Antigravity with `RGBLOX_GUARD=handoff` and a mode that runs
  calls unasked), only the floors in T22 stand between an injected instruction and a Studio write, a deletion, or an
  asset, generation or Open Cloud call; Claude asks nothing in chat either. The owner accepts this by choosing bypass
  permissions (Claude Code asks them to confirm it first) or setting `RGBLOX_GUARD`.
- Studio's own behaviour (sandbox toggles, stale reads, dropped connections) can change without notice; the selftest
  is the detector.
- A malicious instruction the owner approves in an `ask` prompt still runs.
