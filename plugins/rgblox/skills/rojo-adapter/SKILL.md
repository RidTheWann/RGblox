---
name: rojo-adapter
description: Work with Rojo alongside RGblox - read an existing Rojo project as-is, decide whether Rojo or RGblox syncs, build place files with rojo_build, generate sourcemaps, and migrate in either direction. Use when the project has a *.project.json, the user mentions Rojo, rojo serve, syncback or wants a .rbxl build. Not needed for RGblox-native projects that do not use Rojo (RGblox never requires Rojo).
allowed-tools: mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__sourcemap_generate Bash(rojo --version)
---

# Rojo as an optional adapter

RGblox reads Rojo project files (`default.project.json`) natively and names files the way Rojo 7.7 does, so the same
folder works with either tool. Exactly one tool should write to Studio at a time.

## Who syncs?

| Setup | `rgblox.json` mode | Writes to Studio | RGblox does |
| --- | --- | --- | --- |
| Rojo plugin + `rojo serve` | `rojo` (or no `rgblox.json`) | Rojo | verify, diff (read-only), sourcemap, playtests |
| RGblox only | `native` | `studio_push` | everything |

`studio_push` refuses in `rojo` mode unless `allow_with_rojo: true`. Never run `rojo serve` and RGblox pushes at
the same time: they overwrite each other.

## Tasks

- **Inspect**: `project_inspect` (mode, mapping, unsupported files). Rojo features RGblox does not apply natively
  (`.rbxm`/`.rbxmx` models, `.json`/`.csv`/`.toml` modules, nested project files, `syncRules`) are reported by
  `project_validate`; with Rojo syncing they keep working.
- **Sourcemap for luau-lsp**: `sourcemap_generate` with `write: true` (same format as `rojo sourcemap
  --include-non-scripts`; verified against Rojo 7.7.1). `verify_static` generates its own copy automatically.
- **Build a place file**: `rojo_build` (default `build/place.rbxl`). Requires Rojo on PATH (`rokit add
  rojo-rbx/rojo`). Building does not publish anything.
- **Move from Rojo to RGblox sync**: stop `rojo serve`, set `"mode": "native"` in `rgblox.json`, `studio_diff`.
  Expect `adopt` ops (RGblox marks instances it now manages); push them with `/rgblox:push`.
- **Move from RGblox to Rojo**: set `"mode": "rojo"`, start `rojo serve`. Files need no change. RGblox's
  `RGbloxManaged` attributes are harmless; remove them in Studio only if you want a clean place.
- **Syncback (Rojo 7.7)**: Rojo's own feature for pulling a place into files; RGblox's `studio_pull` is the
  equivalent for RGblox mode. Do not mix both on the same folders in one session.
