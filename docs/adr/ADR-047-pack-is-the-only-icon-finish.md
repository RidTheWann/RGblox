# ADR-047: `pack` is the only icon finish, and four pack icons are recoloured

- Status: accepted; the recolours of `cart`, `refresh` and `swap` are superseded by ADR-048 (six upgraded icons)
- Date: 2026-12-14
- Decided by: owner (RidTheWann), 2026-12-14, before the 0.7.0 release. Two requests:
  - "delete the old icon pack generation so that everything uses the newest; the newest is the one in the README"
    (the README's atlas is in the `pack` finish);
  - "make the shop icon red, the icon right of pause red on top and white below, the one right of that red and white
    as well, and the play icon white". On the atlas these are `cart`, `refresh`, `swap` and `play`.
- Amends: ADR-013 (icons), ADR-019 (offline 3D icon renderer), ADR-022 (icon palette), ADR-024 (golden icon cells),
  ADR-042 (the `pack` finish).
- Related: `src/core/icon-atlas.ts`, `src/core/icon-palette.ts`, `src/tools/gui-icons.ts`, `tools/icon-pack/pd_designs.py`

## Context

Since ADR-042 the atlas had ten finishes: `3d` (the default), `chunky`, `outlined`, `shaded`, `flat`, `sticker`,
`silhouette`, `duotone`, `render` and `pack`. The owner chose `pack` and wants it to be the only look.

The older finishes are large to keep:

- `icon-3d.ts` (540 lines) and `icon-models.ts` (2,470 lines, the 190 hand-built models of the `render` finish);
- their branches in `icon-atlas.ts` and `icon-palette.ts`;
- 2,214 of the 2,460 golden cells;
- a parameter description that listed every finish on every call.

The offline 3D renderer (`icon-render.ts`, `sdf3.ts`) also draws `model_build`'s previews, so it is not part of the
old finishes.

## Options

1. **Make `pack` the default and keep the others.** Smallest change, but the old looks stay one argument away, which
   the owner asked to end.
2. **Remove the older finishes and keep reading their manifests** (chosen). Games with an uploaded atlas keep
   working. The next render draws the atlas in `pack`, which needs one new upload.
3. **Remove them and refuse their manifests.** Every game's uploaded atlas would fall back to native icons until it is
   rendered again. That cost buys nothing.

## Decision

`ICON_FINISHES` is now `["pack"]`, and `renderCell` draws only the pack finish.

- **Kept for old atlases.** `LEGACY_ICON_FINISHES` lists the nine removed names. A manifest that records one is still
  read, its cells are shown, and its ink tint still applies.
- **Rendering again.** `gui_build mode: "icons"` always renders `pack`. It no longer keeps the finish the manifest
  recorded, so an old atlas is drawn again in `pack` and its recorded upload is dropped for a new one.
- **`icon_finish`.** It stays in the schema, accepts only `pack`, and refuses the old names.
- **Deleted:** `icon-3d.ts` and `icon-models.ts`, with their tests.
- **Kept:** `icon-render.ts`, `sdf3.ts` and `icon-look.ts`, whose look metrics test the renderer, for model previews.
- **Palette rules.** They are the pack's rules, unchanged for `pack`:
  - an icon the pack draws keeps its own colours;
  - a system icon takes `base`, else the ink;
  - every other icon reads all its roles.

The four recolours are made in `tools/icon-pack/pd_designs.py`, the source of truth, and exported with
`export_rgblox.py`. White is `#F6F8FF` and red is `#EE3461`, both already in the pack's palette:

| Icon | Change |
| --- | --- |
| `cart` | basket red, stripes light pink (`#FFC9D6`) |
| `play` | white, like `pause` |
| `refresh` | the top arrow red, the bottom arrow white |
| `swap` | the top arrow red, the bottom arrow white |

## Evidence

- **No drift before the edit.** The exporter reproduced the existing `icon-pack-designs.ts` byte for byte.
- **Only the four icons changed.** Recording the goldens again changed exactly four `pack` cells (`cart`, `play`,
  `refresh`, `swap`) and removed the nine old finishes. Every other `pack` cell is byte-identical, so removing the old
  code changed nothing in `pack`.
- **Reviewed before recording.** The cells were looked at before and after with `scripts/icon-review.mjs` (128 px,
  grey and dark tiles).
- **Smaller tool list.** `tools/list` is 391 bytes smaller (28,193 to 27,802), and the token budget was written again.
- **Tests:**
  - `gui-design`: only `pack`; open knock holes in `lock`, `save` and `undo`; an atlas recorded in `3d` is still read
    and is drawn again in `pack` with a new upload; `icon_finish: "3d"` is refused.
  - `icon-cache` and `icon-palette`: rewritten for the pack rules.
  - `icon-render`: keeps the renderer's tests.

## Consequences

- One look for every game's atlas. A game with an older atlas gets the pack look, and one new upload, the next time
  its atlas is rendered.
- **Golden cells: 2,460 to 246.** The icon tests run faster.
- **Python needed to change a pack drawing.** Changing a pack icon's colours or shapes means editing `pd_designs.py`
  and running the exporter, which needs Python with fontTools and the Inter Display Black font (see
  `tools/icon-pack/README.md`).
- **Python reference not re-rendered.** The Python reference cells in `tests/fixtures/icon-pack-python/` (`coin`,
  `heart`, `lucky-block`, `settings`, `shield`) do not include the recoloured icons, so they still hold.
- **Unverified:** how the four recoloured icons read in Studio at phone size (VERIFY step 15.5).
