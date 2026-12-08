# ADR-032: mesh VFX: generated meshes, a mesh emitter and a spin event

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) requests of 2026-12-08: "lanjut buat mesh VFX untuk pusaran dan
  tornado" (the swirl rings and lightning tornado ADR-031 left out), then more effects like five reference images (a
  crescent slash wave, a drill thrust with a vortex at its tip, a lightning dash through shock rings, a stroke-claw
  slash, a ground vortex, three character auras) with an ink version of each.
- Amends: ADR-016 (generated assets: meshes beside sheets), ADR-029 (the preview draws meshes), ADR-031 (its
  out-of-scope swirl and tornado)
- Related: `packages/mcp-server/src/core/vfx-meshes.ts`, `src/core/vfx.ts`, `src/core/vfx-preview.ts`,
  `src/tools/motion.ts`, `src/luau/runtime/VfxPlayer.luau` (and the generated `src/luau/runtime.ts`),
  `tests/motion.test.ts`, `plugins/rgblox/skills/vfx/SKILL.md`

## Context

Swirl rings, tornado funnels, crescent waves, drills and ground vortices are, in Roblox games, rotating meshes with a
streaked texture: a solid curved band that particles and beams cannot draw. RGblox could not build one. Roblox offers
three ways to show a mesh, and RGblox may not upload assets itself (the owner uploads; ADR-016 records ids).

## Options

1. `EditableMesh` built at run time from code: no upload, but it is gated (ID-verified creators, memory budgets,
   permissions that change) and what a place may use is out of RGblox's control.
2. `MeshPart` with an uploaded mesh: `MeshId` is read-only from scripts and a Rojo build cannot set it to a working
   asset without Studio's import; scaling goes through `Size`, and the collision geometry is generated per mesh.
3. A `SpecialMesh` (`MeshType` `FileMesh`) inside a small non-colliding `Part`: `MeshId`, `TextureId`, `Scale` and
   `VertexColor` are plain writable properties, so a Rojo model can carry them; the Part gives a weldable,
   tweenable body. Same upload-and-record flow as the generated sheets.

## Decision

Option 3, on the ADR-016 pipeline.

- `vfx-meshes.ts` generates seven OBJ meshes deterministically from code: `swirl` (an outward flared spiral band),
  `tornado` (three strands twisting up a cone), `crescent` (a 160 degree blade arc bulging forward), `vortex` (seven
  strokes spiralling inward, flat), `shock-ring` (a thin ring), `drill` (four strands twisting round a spindle,
  origin at its base) and `strokes` (concentric claw arcs ahead of -Z, flat). Each band is a strip of triangles in
  both windings (a SpecialMesh has no double-sided option), with UVs that match the `swoosh` sheet: u from tail (0)
  to head (1), v across with the bright edge at 1. A manifest `vfx-meshes.json` (`rgblox-vfx-meshes/1`) keeps each
  mesh's file, size, vertex and triangle counts, OBJ sha256 and recorded id; recording checks the hash, as sheets do.
- `vfx_build mode="textures"` also writes the OBJ files and the manifest; `mesh` + `asset` record an uploaded id.
- A new emitter type `mesh` (`mesh`, `meshSize` in studs, `angles`) compiles to a Part (non-colliding, massless,
  `RGbloxMesh` attribute) holding a `SpecialMesh` named `Mesh` (`Scale` from `meshSize`, `VertexColor` from colour ×
  brightness, `TextureId` from a recorded `swoosh`) and a `Weld` to the effect root whose `C0` places it. Until its id
  is recorded, a mesh emitter is left out of the build and timeline events aimed at it are dropped, so builds stay
  valid and QA clean; the tool reports `pending_meshes`.
- A new timeline event `spin` (`amount` degrees per second about the mesh's local Y, optional `duration`) turns the
  Weld's `C0` each frame in VfxPlayer. A `tween` of `Scale` on a mesh Part scales its SpecialMesh relative to the
  built scale (`RGbloxBaseScale`); `stop()` fades mesh Parts out.
- The preview (`previewMeshes`) draws mesh emitters from their generated geometry, recorded or not, with back-face
  culling, depth sorting and the `swoosh` sheet sampled by UV, and names meshes still to record.
- Presets that use them: `swirl`, `lightning-tornado` (loop), `crescent-wave` (loop, for `VfxPlayer.projectile`),
  `drill-thrust`, `lightning-dash`, `streak-slash`, `ground-vortex` (loop). Presets other than `mutation-aura` may now
  declare `variants`; each new preset has an `ink` variant (dark non-glowing layers, a red accent, ink splashes).
  Three more `mutation-aura` variants from the aura references: `sparkle`, `cloud` and `blaze`.
- Six production files change (`vfx-meshes.ts` new; `vfx.ts`; `vfx-preview.ts`; `motion.ts`; `VfxPlayer.luau` with
  its generated `runtime.ts`), because a mesh touches each stage: generation, compile, preview, tool, runtime. No
  new tool, MCP schema break or format break: existing presets compile as before.

## Evidence

- Before: 466 tests, 0 skipped. After: 472, 0 skipped (pinned toolchain with Lune and Rojo).
- New tests: OBJ output is deterministic and every triangle has its reverse; recording checks the hash and id;
  compile leaves unrecorded meshes and their events out and builds recorded ones with Part, SpecialMesh and Weld; the
  preview turns a spinning mesh between frames; the tool writes the OBJ files and manifest, records an id and reports
  pending meshes; the Luau builder in Lune makes the Part, SpecialMesh and Weld.
- QA grade A with no issues for every new preset and variant, with and without recorded meshes. Peak particles at
  high tier (low tier in brackets): `swirl` 49 (25), `lightning-tornado` 39 (19), `crescent-wave` 43 (21), `drill-thrust` 37 (19),
  `lightning-dash` 54 (27), `streak-slash` 34 (17), `ground-vortex` 21 (11); `ink` variants add 5 to 14.
- Preview contact sheets of every new preset, variant and aura variant were looked at while tuning. A shaped emitter
  inside a volume Part was drawn at the effect root in the preview (an older bug); it now spawns at the volume.

## Consequences

- Seven more uploads (OBJ meshes) for the owner before mesh presets show their meshes; until then those presets play
  their particles, beams and lights only.
- Unverified in Studio: the import scale of the OBJ meshes (the build assumes about one stud per unit), the UV v
  direction, how bright `VertexColor` above 1 looks on a SpecialMesh, spinning by `Weld.C0`, the `Scale` tween, and
  how readable `ink` variants are on bright scenes (they are hard to see on the preview's dark background).
