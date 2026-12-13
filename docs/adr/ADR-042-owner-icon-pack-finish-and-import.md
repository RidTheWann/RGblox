# ADR-042: the owner's icon pack script as the `pack` finish and as an imported atlas

- Status: accepted for option 3. On 2026-12-13 the owner kept the `pack` finish as it is, with the atlas gutter
  ("just use the current one"), then asked to delete option 2's importer, which is removed.
- Date: 2026-12-12
- Decided by: owner (RidTheWann), 2026-12-12. The owner shared a Python icon pack pipeline (`build_pd_icons.py`,
  `pd_designs.py`) and asked to apply it to RGblox rather than improve RGblox's own finish. From the three ways
  offered (Node starts the Python script; ship the script's PNGs as an atlas; port the script to TypeScript) the owner
  chose: "try ways 2 and 3 first, I want to judge them".
- Amends: ADR-013 (icons), ADR-022 (icon palette), ADR-024 (golden icon cells). Related: ADR-019, ADR-023, ADR-034
- Related: `tools/icon-pack/`, `packages/mcp-server/src/core/icon-pack.ts`, `src/core/icon-pack-designs.ts`,
  `src/core/icon-atlas.ts`, `tests/icon-pack.test.ts`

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

Options 2 and 3 were both built so the owner could compare them. The owner chose option 3, and option 2 was removed
(see Consequences).

**Option 2, the importer (removed).**
`node scripts/icon-pack-import.mjs <sheets dir> <game root> [--set pack] [--icons a,b]` did the following:

- read the script's `pd.json` and sheets with its own PNG reader;
- copied each 128 px cell byte for byte into an atlas with finish `pack`;
- wrote `assets/ui/icons/<set>.png` and its manifest;
- named the core icons the pack does not draw.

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
  layers: one layer per run of shapes with the same role, tone, half and shading, with knock-outs as cuts. They are
  then drawn through the same pipeline. As in the pack's own drawings, only parts that shape the silhouette are
  shaded (slab, bevel, sheen, glints). Tones, light spots, thin parts and details lying at least 80 % on earlier
  layers (eyes, spots, stripes) are drawn flat. Without that rule a glint drew a white ring inside each of the
  skull's eyes.

Changes to existing rules:

- Pack-drawn icons keep the pack's own colours. They take no palette roles, no ink and no `ImageColor3` tint.
- RGblox-drawn icons keep the palette as in every other finish.
- The `pack` finish keeps RGblox's atlas gutter (`max(2, cell/32)` px): an icon that would touch the cell edge is
  scaled down until the gutter plus 3 px is clear. Measured over all 246 icons at 128 px, the longest side
  averages 118.9 px against the script's 127.6 px (about 7 % smaller). That is the largest size a 4 px gutter allows
  (128 - 2 x 4 - 1 = 119). Searching for the smallest margin that keeps the gutter clear gave 119.1 px, so the fixed
  margin stays. Making the icons larger means giving up the gutter.

## Evidence

- **Where the remaining difference comes from.**
  - The script's framing (`fit_view`) gives the same view in TypeScript, except for chest and hand, whose silhouette
    bounds differ by 1 px.
  - The rest of the difference is a thin line along every edge: resvg's anti-aliasing against RGblox's exact-area
    coverage.
  - Shifting the TypeScript render by a quarter or half pixel helps some icons and hurts others, so this is not an
    offset to correct. Removing it would need resvg itself.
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
  - Option 3 takes about 0.2 s per new 128 px cell and 0.05 s per 64 px cell, averaged over all 246 icons. It was
    0.23 s and 0.054 s before the distance transform and Gaussian lost their per-pixel closures and the bevel, sheen
    and composite were confined to each part's window. These changes leave every pixel identical; the goldens are
    the check. The atlas cell cache (ADR-023) reuses drawn cells. Further speed would mean approximating the
    Gaussian, which changes the facets.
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
- Option 2's importer (`scripts/icon-pack-import.mjs`), its test and its sheet fixture were deleted at the owner's
  request on 2026-12-13. `build_pd_icons.py` stays: it renders the Python cells the `pack` finish is held to.
- **Unverified:** how `pack` cells read in Studio at phone size. That needs VERIFY step 15 with a `pack` atlas.
