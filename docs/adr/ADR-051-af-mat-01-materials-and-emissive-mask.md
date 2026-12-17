# ADR-051: AF-MAT-01 material library, the emissive mask channel and the AF-PRP-01A vault chest

- Status: accepted
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) AETHERFORGE Phase 2 mission (Batch A: "establish the AF-MAT-01
  material pipeline") and their go-ahead of 2026-12-17 to build AF-MAT-01 with an emissive channel, then AF-PRP-01A.
- Amends: ADR-035 (generated mesh assets, manifest `rgblox-meshes/1`), ADR-039 (map look rules, Blender review)
- Related: `packages/mcp-server/src/core/af-materials.ts`, `src/core/hifi-mesh.ts`, `src/core/hifi-assets.ts`,
  `src/core/model3d.ts`, `scripts/blender-review.py`, `tests/af-materials.test.ts`, `tests/hifi-model.test.ts`

## Context

The AETHERFORGE Phase 2 handoff specifies twelve PBR materials, M01 to M12, each with a base colour, a metallic
range, a roughness range and surface detail. Its map boundary is:

- ColorMap is sRGB, with subtle ambient occlusion baked in (Roblox has no AO slot).
- NormalMap is tangent space, OpenGL (+Y).
- RoughnessMap and MetalnessMap are linear greyscale.
- EmissiveMaskContent is a linear greyscale mask, used only for M07, M09 and M11.
- AO, curvature and height stay Blender-only intermediates.
- The reference boards are never production maps.

Its first prop, AF-PRP-01A (Plate 8), is a 4.2 x 3.0 x 2.8 stud Mechanical Vault Chest with a 1,600-triangle base and
a 1,100-triangle lid, in prop class.

What RGblox had before:

- The procedural baker (`bakeAtlas`) already wrote the colour map as sRGB, the normal map as OpenGL, and roughness
  and metalness as linear greyscale.
- No emissive channel existed anywhere: not in the baker, the manifest, the QA, model_build or the Blender review.
- A Blender review of the existing `treasure-chest` with its real maps passed the technical checks but showed a
  different design from Plate 8: a wooden pirate chest, not obsidian, gold and a cyan conduit.

## Options

1. **A new material framework.** Material classes, a registry and a shader graph. Rejected: one more `MaterialFn`
   does the job, and AGENTS.md rules out a framework used once.
2. **One module of twelve material functions behind the existing `MaterialFn`, plus an optional emissive channel
   through the existing baker, manifest and QA. Chosen.**
3. **Emissive as a fifth required map.** Rejected: every existing manifest, import report and recorded id would
   change.

## Decision

### Materials (`af-materials.ts`)

- `AF_MATERIALS` holds the handoff's table: names, base colours, accents, metallic and roughness ranges, emissive
  flag and detail.
- `afMaterial` bakes each material procedurally, keyed by `M01`..`M12` on a primitive. Every baked texel is clamped
  into its material's metallic and roughness ranges, so the spec holds by construction.
- Detail per material:
  - **M01:** hammered facets with burnished ridges, micro-pitting, chamfer wear.
  - **M02:** brushed streaks along the grain.
  - **M03:** engraved spiral scrollwork with a frame line, wear smudges.
  - **M04:** verdigris in the low ground and pits, burnished ridges.
  - **M05:** tiles with razor seams.
  - **M06:** overlapping scales along the flow, keratin striations.
  - **M07:** cleaved facets with luminous fracture veins.
  - **M08:** stepped running-bond masonry, chips, pores, dust.
  - **M09:** grain, knots and hairline glowing grooves.
  - **M10:** frost, with polished bevels.
  - **M11:** horizontal conduits on upright faces, with a strictly binary lit floor and gold clamps.
  - **M12:** pebbled grain, creases, stitched seams.

### The emissive channel

- `SurfaceSample.emissive` is optional. The baker allocates and writes an emissive mask only when some texel emits,
  so every existing asset bakes byte-identically: `treasure-chest`, `dungeon-kit` and `wolf` at 256 px hash the same
  before and after, previews included.
- The manifest gains an optional `maps.emissive` entry, written as `emissive.png` in 8-bit greyscale. `record` takes
  its id like any other map.
- Two map QA rules are added:
  - `map-not-greyscale` now covers the mask.
  - `map-emissive-spill` warns when more than a quarter of the UV-covered surface is lit.
- The TypeScript contact sheet and the Blender review show the glow. In the Blender review, emission is the mask times
  the colour map, as the handoff describes it. This is a lookdev approximation, not Roblox's shader.

### Studio wiring is not written (`mesh-emissive-manual`)

`model_build` does not set `EmissiveMaskContent`. The pinned API definitions confirm that `SurfaceAppearance` has
`EmissiveMaskContent: Content`, `EmissiveStrength` and `EmissiveTint`. What this session could not verify:

- how Rojo serialises a `Content` property in `.model.json`;
- whether `AssetService:CreateSurfaceAppearanceAsync` accepts the mask.

Rather than guess, the build keeps the four maps and raises `mesh-emissive-manual`, which names the mask and tells the
owner to set it, with `EmissiveStrength` and `EmissiveTint`, in Studio.

### Deviations from the spec, and why

1. **Luma floor.** Non-metal texels (metalness at or below 0.78) are lifted, hue kept, to the PBR albedo floor the map
   QA checks (luma 0.102). Two places are affected:
   - M01 #12151B and M05 #14181F sit just below the floor and end up about #161A21.
   - The near-black M06 crevices (#0E1116) and the baked AO in dark crevices.

   Depth reads from the normal map instead.
2. **M11 frame.** The frame is dark metal (#181D24, metallic 0.85), as specified. A dark metallic albedo renders
   black and dull, which `map-metal-albedo` reports. On an asset dominated by M11 that warning is expected. The vault
   chest uses M11 only for its conduit band, so the frame stays well under the warning's share.
3. **M10 transparency.** M10's transparency (0.45–0.65) is a MeshPart property. The maps describe its frosted
   surface only.

### AF-PRP-01A (`af-vault-chest`)

- **Class and maps:** prop class at 1024 px (51.2 px/stud).
- **Body (1,552 triangles):**
  - a gold plinth, an M01 obsidian core and gold corner posts;
  - rim bands;
  - an M11 conduit band at the channel centre line (one lit floor, with gold clamps);
  - a gold lock plate with an M07 sapphire gem;
  - two astrolabe medallions;
  - gold ring handles.
- **Lid (1,048 triangles):**
  - a bevelled M01 prism;
  - gold straps following the profile;
  - gold rails framing both ends and the edges;
  - an M07 medallion, the hasp and hinge knuckles.
- **Layout:** height 3.0 studs closed, pivot at the bottom centre, the lid on the rear hinge axis.
- **QA:** grade A at 1024 px.

A second asset, `af-material-board`, puts the twelve materials on tiles (plate, raised panel, boss) for lookdev.

## Evidence

- `tests/af-materials.test.ts`:
  - the exact spec values;
  - 3,000 deterministic samples per material inside its metallic and roughness ranges, with the albedo floor;
  - emission only in M07, M09 and M11, binary in M11, under a quarter of samples;
  - M05 strictly dielectric;
  - the mask written only for emitting assets, greyscale and recordable;
  - the vault chest's size, pivots and triangle split.
- `tests/hifi-model.test.ts`: the failing and passing fixture for `mesh-emissive-manual`; the SurfaceAppearance
  keeps four maps.
- Existing hifi tests pass unchanged, including the byte-identical checks.
- **Blender 5.3.1 Cycles renders** (`scripts/blender-review.mjs`) of both new assets with their real maps and mask:
  - The board's first round showed a mirrored order, coarse M03 scrollwork, M06 reading as quilting, and M09 grooves
    too dense. All four were reworked.
  - The vault chest's first round showed stray emissive dots on the conduit band's top face and bare lid ends. Both
    were fixed: conduits run on upright faces only, and gold rails now frame the lid ends.
- Not evidence of Roblox rendering: Studio is still the owner's check (`docs/VERIFY-ON-DESKTOP.md`).

## Consequences

- `model_build mode=meshes` lists five generated assets.
  - `af-vault-chest` takes about 5 s at 1024 px.
  - `af-material-board` takes about 9 s at 2048 px.
- Old manifests without `maps.emissive` read unchanged.
- An emissive mask must be uploaded and set in Studio by hand until a verified wiring replaces
  `mesh-emissive-manual`.
- The Blender mesh pipeline (`rgblox_mesh_pipeline.py`) still bakes four maps. An emissive bake there is follow-up
  work.
- Unverified until seen in Studio:
  - the look of every material under Roblox lighting;
  - the emissive strength and tint that read well;
  - M10 with part transparency.
