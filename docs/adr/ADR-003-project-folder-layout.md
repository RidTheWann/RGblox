# ADR-003: Project folder layout v1

- Status: accepted (2026-11-30)
- Related: ADR-002
- Later (2026-12-03): the `/rgblox:init` template (`plugins/rgblox/skills/init/templates/default.project.json`) maps
  the optional `src/workspace` to `Workspace.Map` and an optional `src/gui` to `StarterGui`, where builder output
  lands.

## Context

The game's folder (a git repo) is the source of truth. Adopting Rojo later must cost nothing, an existing Rojo
project must be read as-is, and a team already using Studio's Script Sync must not be broken. Rojo and Script Sync
disagree on file naming (verified 2026-11-30 with Rojo 7.7.1 and `scripting/sync.md`):

| File | Rojo 7.7.1 (`emitLegacyScripts` default `true`) | Rojo with `emitLegacyScripts: false` | Studio Script Sync |
| --- | --- | --- | --- |
| `x.luau`, `x.lua` | ModuleScript | ModuleScript | ModuleScript (`.luau`) |
| `x.server.luau` | Script (RunContext Legacy) | Script, RunContext Server | Script, RunContext Server |
| `x.client.luau` | LocalScript | Script, RunContext Client | Script, RunContext Client |
| `x.plugin.luau` | Script (Legacy) | Script, RunContext Plugin | Script, RunContext Plugin |
| `x.local.luau` | ModuleScript named `x.local` | same | LocalScript |
| `x.legacy.luau` | ModuleScript named `x.legacy` | same | Script, RunContext Legacy |
| `dir/init*.luau` | script with children | same | script with children |
| `x.txt` | StringValue | StringValue | ignored |
| `x.json` | ModuleScript (JSON as table) | same | ignored |
| `x.model.json` | instance from JSON model | same | ignored |
| `x.meta.json`, `init.meta.json` | properties/attributes for the sibling or folder | same | ignored |

## Decision

A game folder contains:

```
my-game/
  rgblox.json             # RGblox settings (mode, Studio target, verify, push)
  default.project.json    # Rojo project file: the DataModel mapping (RGblox reads it; Rojo can use it unchanged)
  src/
    server/               # -> ServerScriptService.Server
    client/               # -> StarterPlayer.StarterPlayerScripts.Client
    shared/               # -> ReplicatedStorage.Shared
    workspace/            # optional declarative instances (*.model.json) -> Workspace.<name>
  tests/                  # Lune unit tests (*.spec.luau) for pure modules
  stylua.toml  selene.toml  .luaurc  rokit.toml (optional)
  CLAUDE.md               # the game's own instructions, emitted by /rgblox:init
  .rgblox/                # local state, snapshots, caches (gitignored)
```

1. The mapping file is a Rojo project file. RGblox reads the subset it needs: `name`, `tree`, `$className`, `$path`,
   `$properties`, `$attributes`, `$ignoreUnknownInstances`, `emitLegacyScripts`, `globIgnorePaths`. Unknown keys are
   kept and reported, never rewritten. New projects set `"emitLegacyScripts": false` so RunContext is explicit and
   `x.client.luau` means the same thing in Rojo and in Script Sync.
2. Modes (`rgblox.json` `mode`, detected when absent):
   - `native`: RGblox syncs (`studio_push`/`studio_pull`); Rojo naming.
   - `rojo`: a Rojo project without `rgblox.json`, or `mode: "rojo"`. Rojo owns sync (`rojo serve`). RGblox reads,
     verifies, diffs, builds sourcemaps; `studio_push` refuses unless `allow_with_rojo: true`, to prevent two
     writers fighting.
   - `script-sync`: Studio's Script Sync owns scripts in the roots listed in `rgblox.json` `scriptSync.roots`.
     Script Sync naming is used inside those roots. RGblox never writes scripts there and never adds attributes or
     tags to scripts there (Script Sync ignores scripts with them).
3. File types supported in v1: scripts, `init*` scripts, folders, `.model.json` (Rojo JSON model:
   `className`, `properties`, `attributes`, `children`), `.meta.json`/`init.meta.json`, `.txt`. `.json` modules,
   `.rbxm`, `.rbxmx`, `.csv`, `.toml`, `.yaml` are reported by `project_validate` as unsupported-in-native-mode
   (they still work through Rojo).
4. Property values follow Rojo's JSON forms: explicit (`{"Vector3": [1,2,3]}`, `{"Enum": 512}`) or implicit
   (`[1,2,3]`, `"Neon"`, `true`). Implicit values are coerced in Studio against the current property type, because
   RGblox ships no reflection database.
5. Managed marker: instances RGblox creates or updates get the attribute `RGbloxManaged = true` (except in
   script-sync roots). Push deletes only instances that carry the marker. Unmarked instances under a managed folder
   are reported as `unmanaged` and kept, unless the call sets `allow_delete_unmanaged: true`.
6. Instance identity is the full name path from `game`. Duplicate sibling names make that path ambiguous; such
   instances are reported and never modified.
7. `.rgblox/state.json` remembers per place the hashes of the last push, which turns "Studio changed since the last
   push" into a reported `conflict` instead of a silent overwrite.

## Evidence

- `rojo sourcemap --include-non-scripts` and `rojo build` on a fixture with every suffix (research doc).
- `sourcemap_generate` output is golden-tested against `rojo sourcemap` output for the same fixture.

## Consequences

- `rojo serve` / `rojo build` work on an RGblox project without changes.
- `x.local.luau` and `x.legacy.luau` are avoided in native projects because Rojo treats them as ModuleScripts.
- Non-script capture is limited to curated property lists per class in v1 (no reflection database); see ADR-002.
