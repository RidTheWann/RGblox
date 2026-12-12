# ADR-042: the owner's icon pack script as the `pack` finish and as an imported atlas

- Status: proposed (two options built side by side for the owner to judge; one of them may be removed afterwards)
- Date: 2026-12-12
- Decided by: owner (RidTheWann), 2026-12-12. The owner shared a Python icon pack pipeline (`build_pd_icons.py`,
  `pd_designs.py`) and asked to apply it to RGblox rather than improve RGblox's own finish. From the three ways
  offered (Node starts the Python script; ship the script's PNGs as an atlas; port the script to TypeScript) the owner
  chose: "try ways 2 and 3 first, I want to judge them".
- Amends: ADR-013 (icons), ADR-022 (icon palette), ADR-024 (golden icon cells). Related: ADR-019, ADR-023, ADR-034
- Related: `tools/icon-pack/`, `packages/mcp-server/src/core/icon-pack.ts`, `src/core/icon-pack-designs.ts`,
  `src/core/icon-atlas.ts`, `scripts/icon-pack-import.mjs`, `tests/icon-pack.test.ts`

## Context

The owner's script draws 103 icons on a 100-unit grid as SVG layers. It rasterises them at 480 px with resvg, then:

- extrudes a slab toward the lower left;
- adds a faceted bevel from a smoothed distance field, warm HSV tones, a diagonal sheen band and white glints;
- draws a thick navy outline and scales each icon to fill its 128 px cell.

RGblox's MCP server runs on Node and bundles only `@modelcontextprotocol/sdk` and `zod`. Python, numpy, scipy, Pillow
and resvg are not available to a user's game project.

## Options

1. **Node starts the Python script.** This is the exact look, but every user needs Python and four native packages.
   Not built.
2. **Ship the script's PNGs as an atlas.** The script runs once on a maintainer's machine, and a small importer copies
   its cells into an RGblox atlas. Built as `scripts/icon-pack-import.mjs`.
3. **Port the script to TypeScript** as a tenth finish, `pack`. Built as `src/core/icon-pack.ts`.

## Decision

Options 2 and 3 are both in the tree so the owner can compare them in Studio. Once the owner has chosen, the option
they do not choose is removed in a follow-up.

**Option 2, the importer.** `node scripts/icon-pack-import.mjs <sheets dir> <game root> [--set pack] [--icons a,b]`
does the following:

- reads the script's `pd.json` and sheets with its own PNG reader;
- copies each 128 px cell byte for byte into an atlas with finish `pack`;
- writes `assets/ui/icons/<set>.png` and its manifest;
- names the core icons the pack does not draw.

**Option 3, the `pack` finish.**

- `tools/icon-pack/export_rgblox.py` exports `pd_designs.py` to `icon-pack-designs.ts`. It writes layers as SVG text
  and bakes font glyphs into paths. The plugin needs no Python and no font.
- `icon-pack.ts` ports the script's pipeline:
  - SVG paths, transforms and strokes;
  - an exact distance transform and a scipy-style Gaussian;
  - the slab, bevel, tones, sheen, glints and outline;
  - the script's view fitting;
  - a premultiplied Lanczos-3 resample.
- The 101 RGblox icons the pack draws use its drawing. The other 145 icons are RGblox drawings converted to pack
  layers: one layer per run of shapes with the same role, tone and half, with knock-outs as cuts. They are then drawn
  through the same pipeline.

Changes to existing rules:

- Pack-drawn icons keep the pack's own colours. They take no palette roles, no ink and no `ImageColor3` tint.
- RGblox-drawn icons keep the palette as in every other finish.
- The `pack` finish keeps RGblox's atlas gutter (`max(2, cell/32)` px): an icon that would touch the cell edge is
  scaled down until the gutter plus 3 px is clear. This makes such icons about 8 % smaller than the script's at
  128 px.

## Evidence

- **Fidelity of option 3.** All 103 designs were rendered in the script's own framing (gutter switched off) over
  navy and compared with the Python output:
  - mean absolute difference: median 2.30/255, worst 5.89/255;
  - pixels more than 32/255 off: median 1.5 %, worst 5.0 % (chest, face, hand, team);
  - five cells are kept as fixtures, and `tests/icon-pack.test.ts` holds them under 5/255 mean and 5 % far-off
    pixels.
- **Option 2's output.** 64 of 64 imported cells are byte-identical to the Python sheets, and the manifest passes
  RGblox's manifest check. A PIL-written sheet (filters 1, 2 and 4) is a test fixture.
- **Bleed risk of option 2.** 100 of the script's 103 cells reach the cell edge. With `ImageRectOffset`, a cell whose
  pixels touch its neighbour can show a hairline of the next icon when Studio scales the image. Studio has not shown
  this yet.
- **Coverage.**
  - Option 2 draws only the pack's 103 icons. Of RGblox's core 64, 21 are missing (`chevron-up`, `chevron-down`,
    `arrow-left`, `menu`, `alert`, `user`, `pause`, `question`, `trash`, `bag`, `paw`, `egg`, `skull`, `clover`,
    `book`, `cash`, `wheel`, `bell`, `pin`, `pickaxe`, `mail`).
  - Option 3 draws all 246 icons.
- **Cost.**
  - Option 3 takes about 0.3 s per new 128 px cell and 0.06 s per 64 px cell. The atlas cell cache (ADR-023)
    reuses drawn cells.
  - The golden cells grow by 246 (2,460 in all). Recording them takes about 40 s.
- **Goldens.** Every other finish's cells are byte-identical after the change. The pack cells were looked at before
  they were recorded.

## Consequences

- `ICON_FINISHES` gains `pack` at the end. Existing manifests, finishes and defaults are unchanged.
- The tool list grows by 51 bytes (the `pack` value and its few words in `icon_finish`), so the token budget
  (ADR-036) is raised by that amount per call.
- The original drawings are maintained in `tools/icon-pack/pd_designs.py`. `icon-pack-designs.ts` is generated and
  never edited by hand.
- The glyphs use Inter Display Black (SIL OFL 1.1) in place of Segoe UI Black, which the script read from Windows and
  RGblox may not redistribute. The baked outlines are the only font data shipped.
- `pack_icon_pack.py` from the same folder repacks a third-party icon pack. It is not part of RGblox.
- **Unverified:** how `pack` cells read in Studio at phone size, and whether option 2's edge-to-edge cells bleed.
  Both need VERIFY step 15 with a `pack` atlas.
