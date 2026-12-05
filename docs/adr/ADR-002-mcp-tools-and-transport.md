# ADR-002: RGblox MCP tool surface and StudioTransport

- Status: accepted (2026-11-30); items marked *unverified* await Desktop verification. Amended by ADR-006, ADR-007,
  ADR-008, ADR-010 and ADR-011 (tools added to the table below; ceiling 20 since ADR-011), ADR-012 (guard handoff)
  and ADR-014 (`sfx_build`, ceiling 21 since 2026-12-04)
- Related: ADR-003 (folder layout), `docs/threat-model.md`

## Context

Roblox's official plugin already registers Studio's built-in MCP server in Claude Code
(`mcp__plugin_roblox-studio_<os>__<tool>`). RGblox must not re-implement those tools or register a second
Studio server for Claude. It adds what Studio's tools do not provide: a folder as source of truth, a deterministic
diff/push with dry-run and undo, pull into files, a headless verification ladder, and a playtest scenario runner.

Studio tool facts that shape the design (research doc): every call takes `studio_id`; `execute_luau` returns only
its first value; `script_read` can be stale; there is no batch undo; `multi_edit`'s input schema is not published;
`execute_luau` has occasionally run sandboxed (script creation blocked).

## Decision: tools (20)

All tools return structured JSON plus a one-line `summary`; lists are paginated with `cursor`/`limit`. Ceiling is `<= 20` per CLAUDE.md (ADR-011).

| Tool | Side effects | Purpose |
| --- | --- | --- |
| `rgblox_status` | none | Transport, Studio instances (`list_roblox_studios`), selected target, play state, `tools/list` diff vs. the tools RGblox expects, project summary, snapshots, guard mode (ADR-012) |
| `project_inspect` | none | Detect mode (`native`, `rojo`, `script-sync`), summarize the instance tree built from files (Rojo detection is part of this; no separate `rojo_detect`) |
| `project_validate` | none | Schema and naming checks on project files |
| `sourcemap_generate` | writes `sourcemap.json` only when `write: true` | Rojo-compatible sourcemap without Rojo, for luau-lsp |
| `verify_static` | none (read-only; formatting fixes happen only in the edit hook) | Ladder: schema -> StyLua check -> selene -> luau-lsp analyze (Roblox definitions + generated sourcemap) -> Lune tests. Missing tools are `skipped` with an install hint |
| `studio_diff` | none (reads Studio) | Folder vs. live DataModel -> plan with ops, counts, conflicts and a `plan_hash` |
| `studio_push` | writes to Studio only with `confirm: <plan_hash>` | Dry-run by default. Applies the plan in one ChangeHistoryService recording, after an automatic snapshot. Never publishes, never calls `save_place` |
| `studio_pull` | writes files only with `confirm` | Live scripts (and opt-in non-script instances) -> files. Dry-run by default |
| `snapshot_create` | writes `.rgblox/snapshots/` | Capture live state of the managed tree |
| `snapshot_restore` | writes to Studio only with `confirm` | Reverse a push from a snapshot; lists snapshots without an id |
| `verify_playtest` | starts/stops play in Studio | Run JSON scenarios over Studio's playtest/input/console/screenshot tools (Desktop only) |
| `studio_selftest` | writes a temporary folder in `ServerStorage` with `confirm` | Desktop selftest of write paths, undo, read-back, coexistence data |
| `rojo_build` | writes the output place file | Thin adapter over `rojo build` when Rojo is installed |
| `skill_load` | none | List or load bundled skill/reference docs on demand; strips YAML frontmatter (`compact: true`). Read-only. |
| `compact_prompt` | none | Compile shorthand prompts (`c:`, `e:`, `f:`, `r:`, `v:`, `p:`, `d:`, `3d:`, `ui:`, `w:`, `a:`, `fx:`) into compact contracts, or strip prose around code fences. Read-only. |
| `model_build` | writes `.model.json` / `.luau` only with `write: true` | Parametric 3D builder (20 node kinds, 8 genre kits, welded and procedural outputs, 14-rule spatial QA; ADR-015). Dry-run by default. |
| `gui_build` | writes `.model.json` / `.luau` only with `write: true`; `mode: "icons"` writes the icon atlas files under `assets/ui/icons` | ForgeGUI-inspired GUI builder (10 themes, 10 styles, palettes, 17 screen kits, 64 icons, 19-rule UX QA; ADR-013). Dry-run by default; the dry run collapses native icons and reports a Luau build by its line count. |
| `world_build` | writes `.model.json` / `.luau` only with `write: true` | AAA world/terrain/lighting builder (10 biomes, 8 lighting moods, 10-rule World QA; ADR-015). Dry-run by default. |
| `anim_build` | writes `.model.json` / `.luau` clips, graph/IK scripts and the static runtimes only with `write: true` | Character animation builder (37 R15/R6 generators, 9 packs, custom clips and rigs, AnimGraph and IK drivers, 13-rule Anim QA; ADR-011). Dry-run by default; publishing animations stays manual. |
| `vfx_build` | writes `.model.json` / `.luau` and the `VfxPlayer` runtime only with `write: true` | Niagara-style VFX builder (36 presets, 14 aura variants, timeline, quality tiers, generated texture sheets under `assets/vfx/textures` with `mode: "textures"`, 15-rule VFX QA; ADR-011/015/016). Dry-run by default. |
| `sfx_build` | writes the sound atlas under `assets/sfx`, the kit config and the `SfxPlayer` runtime only with `write: true` | Sound engine on the Audio API (50 presets, 13 packs, music loops, one atlas upload, 15-rule SFX QA; ADR-014/016). Dry-run by default; uploading stays manual. |

`rojo_detect` from the candidate list is folded into `project_inspect`. `plan_export` is not a tool: in plan-only
mode `studio_diff`/`studio_push` return payloads instead of executing them.

## Decision: StudioTransport

```ts
interface StudioTransport {
  readonly kind: "stdio" | "plan-only" | "mock";
  listTools(): Promise<ToolInfo[]>;
  listStudios(): Promise<StudioInfo[]>;
  call(tool: string, args: Record<string, unknown>): Promise<ToolCallResult>; // studio_id added by the session
  close(): Promise<void>;
}
```

As built (`src/transport/types.ts`), the interface has no `listStudios`: `StudioSession` lists Studios by calling
`list_roblox_studios` through `call`, and each transport adds `describe()` for `rgblox_status`.

1. **StudioMcpStdioTransport** (default when Studio's server can be spawned): RGblox spawns Studio's own server
   (`%LOCALAPPDATA%\Roblox\mcp.bat` via `cmd.exe /c`, or `StudioMCP` in `/Applications` or `~/Applications`) as an
   MCP *client*, lazily, on the first Studio call. `RGBLOX_STUDIO_COMMAND` overrides the command (tests point it at
   MockStudio). Target selection: zero Studios -> error with setup steps; one -> used; several -> the call must name
   `studio_id`, or `rgblox.json` `studio.placeId`/`studio.name` must match exactly one; RGblox never guesses.
   On a transport error it reconnects once per call and reports.
2. **PlanOnlyTransport** (fallback, or `RGBLOX_TRANSPORT=plan-only`): RGblox returns the exact
   `execute_luau` payloads (`tool`, `arguments`) for Claude to submit through Roblox's own tools, and accepts the
   probe output back as `live_state`. Payloads start with a header comment
   `-- rgblox:payload v1 kind=<probe|apply|capture|selftest> plan=<hash>` (a read-back is a probe) so the guard
   hook can describe them.
3. **MockTransport / MockStudio** (tests): MockStudio is a stdio MCP server implementing the Studio tool contract
   (schemas copied from the shape Roblox's eval mocks publish). Its `execute_luau` runs the real payload in Lune
   (`@lune/roblox`) against a place file, so RGblox's Luau is executed headlessly, not only string-matched.

## Decision: write paths

- Non-script instances and properties: `execute_luau` (Edit), batched, inside
  `ChangeHistoryService:TryBeginRecording("RGblox push <hash>")` / `FinishRecording(..., Commit)` (pcall-guarded).
- Script sources: `scriptWrite` setting, default `auto`:
  1. `execute_luau` batch, setting sources with `ScriptEditorService:UpdateSourceAsync` and falling back to
     `.Source =`. Chosen first because it batches, records one undo step, sets `RunContext` and attributes in the
     same call, and is the only path whose payload RGblox fully controls.
  2. If a script op fails with a capability error (the sandbox seen in 2026-09/10), RGblox retries that op through
     Studio's `multi_edit`, but only when the live `tools/list` schema matches a shape RGblox recognizes
     (a path field + an `edits` array of old/new strings). Otherwise the op is reported with instructions.
  The mission's starting assumption was "scripts through `multi_edit`". This ADR reverses the default because
  `multi_edit` has no batch, no undo grouping, no RunContext/attributes and an unpublished schema. Both paths are
  **unverified** until `/rgblox:selftest` runs on Desktop; the selftest exercises each and records which works.
- Every apply ends with a read-back probe; the push result reports `verified: true` only when the post-apply plan
  is empty.

## Decision: undo

Two layers: (1) a ChangeHistoryService recording per push chunk so Studio's Undo works (*unverified*); (2) an
automatic file snapshot of every instance the plan touches, restorable with `snapshot_restore` (verified headless).

## Coexistence with Roblox's own registration

Claude Code keeps Roblox's plugin server for Claude's direct tool use. RGblox's server holds a second, private client
connection to Studio. Studio's docs describe multiple clients ("the number of connected clients") and `studio_id`
routing for "multiple agents or clients", so this is expected to work, but it is **unverified**. Verification:
`studio_selftest` records the Studio list seen by RGblox, and the selftest skill then has Claude call Roblox's own
`list_roblox_studios` and a read-only `get_studio_state` after RGblox's writes, and compares. If coexistence fails,
set `RGBLOX_TRANSPORT=plan-only`: RGblox then never opens a Studio connection of its own.

RGblox's internal Studio calls do not pass through Claude Code's permission system or hooks. That is why
`studio_push`, `studio_pull`, `snapshot_restore` and `studio_selftest` require a `confirm` token that only a prior
dry-run returns, and why the guard hook asks before those tool calls carry `confirm` (outside handoff, ADR-012).

## Consequences

- Tool count was 13 when this ADR was accepted; it was 20 after ADR-011 and is 21 since ADR-014 (ceiling `<= 21` per
  CLAUDE.md).
- Plan hashing makes push idempotent and stale-proof: a confirm token is rejected if Studio or the folder changed
  since the dry-run.
- RGblox depends on `execute_luau` semantics (single return value, Edit datamodel). The selftest is the gate.
