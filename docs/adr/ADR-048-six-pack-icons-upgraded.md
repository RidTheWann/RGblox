# ADR-048: six pack icons upgraded to detailed flat colour layers

- Status: accepted
- Date: 2026-12-14
- Decided by: owner (RidTheWann), 2026-12-14, before the 0.7.0 release. The owner asked for more detailed versions of
  `trophy`, `cash`, `cart` (the shop trolley), `settings`, `swap` and `refresh`, and reviewed them in rounds:
  - "the styling I mean is the colour grading";
  - "apart from the trophy they have no gloss yet, so please add it so they match my other icons";
  - "make swap's colours what I wanted, red on top and white below; the refresh icon looks short of saturation".
- Amends: ADR-042 (the `pack` finish) and ADR-047 (it supersedes ADR-047's recolours of `cart`, `refresh` and `swap`).
- Related: `tools/icon-pack/flat_icons.py`, `tools/icon-pack/pd_designs.py`, `packages/mcp-server/src/core/icon-pack.ts`

## Context

Six of the pack's most visible icons (the trophy, cash, the shop cart, the settings gear and the swap and refresh
arrows) were simple drawings next to the rest of the pack. The owner wanted more detail in them: a stack of notes with
a paper band, a goblet trophy with a "1", a gear with visible thickness. Every other icon was to keep its look.

## Options

1. **Add detail to the existing drawings in `pd_designs.py`** (more parts, each bevelled by the renderer). Tried;
   the bevel and camera blur small parts, and the result kept missing the detail the owner asked for.
2. **Restyle the whole renderer** (cel shading, a straight drop, an upright camera). It changes all 246 icons; the
   owner wants the pack's own look for everything else.
3. **Draw the six icons as detailed flat colour layers, with their light and shade in the colours, and grade those
   colours to the pack's palette** (chosen). The owner approved the result.

## Decision

`flat_icons.py` holds the six drawings: each is a list of colour layers, back to front, as SVG paths on the 100-unit
grid. `pd_designs.py` draws them as follows:

- **Shading:** the layers are drawn flat (`shade: False`, `depth: 0`), because their light and shade are in their
  colours.
- **Camera:** none, like the 3/4 boxes in `BOXED`, because they are drawn in perspective already.
- **Colour grading:** `grade()` gives the layer colours the pack's grading. Each colour moves to the nearest hue of the
  pack's palette and gains a little saturation and brightness. Greys and whites take the palette's cool blue tint.
- **Gloss:** a last layer with the new `gloss` option paints the pack's own sheen stripe (white at 30 %) and glints
  over the whole drawing, and nothing else. The trophy has none, because its own highlight is its gloss. The sheen
  stripe's geometry is shared with the bevelled parts' sheen (`sheenBand`), whose pixels are unchanged.
- **Outline:** the pack renderer adds its navy outline as for every other icon.

The six icons:

| Icon | Drawing |
| --- | --- |
| `trophy` | a gold goblet on a stand, with a crisp "1" on a patch of the cup's gold |
| `cash` | a stack of notes with a paper band (new to the pack; it was an RGblox drawing) |
| `cart` | a red shop basket on wheels |
| `settings` | a pale gear with visible thickness and a dark hole |
| `swap` | two arrows in the owner's colours, the top one red and the bottom one white (ADR-047), shades kept |
| `refresh` | pink and white arrows, the pink at 1.7 times its graded saturation |

`play` stays white (ADR-047). Every other icon keeps its pixels.

## Evidence

- The owner's review rounds and approval.
- `node scripts/icon-review.mjs trophy,cash,cart,settings,swap,refresh --before <0.7.0 before this change>` was
  looked at before the goldens were recorded. `icon-goldens.json` changed in exactly these six cells.
- `tests/icon-pack.test.ts`: 104 designs parse, and the gloss layer only lightens the icon, inside its outline. The
  Python-fidelity check no longer includes `settings`, because its fixture is the older drawing.

## Consequences

- **Editing:** `flat_icons.py` is the source of the six drawings; change a layer there, then export and review as for
  any `pd_designs.py` change.
- **Fidelity checks:** the Python pipeline (`build_pd_icons.py`) reads the same designs, so its sheets show the new
  icons too, but it does not know the `gloss` option. The fixtures in `tests/fixtures/icon-pack-python/` were not
  regenerated.
- **Palette:** `cash` is now drawn by the pack, so it keeps its own colours and ignores the palette.
- **Not checked yet:** how the six icons look at phone size in Studio (`docs/VERIFY-ON-DESKTOP.md` step 15).
