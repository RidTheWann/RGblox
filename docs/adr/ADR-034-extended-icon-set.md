# ADR-034: extended icon set beside the core 64

- Status: accepted
- Date: 2026-12-08 (stages 2 to 5: 2026-12-09)
- Decided by: owner (RidTheWann), 2026-12-08. The owner asked to "upgrade the icon pack in this project with" a Figma
  page. The page is a catalogue of the five reference icon sheets from ADR-013 (about 400 icons with an index of
  names). The owner then chose, from the options offered: "staged: a curated ~40 first", and for the atlas, "default
  stays the 64 old icons".
- Amends: ADR-013 (GUI design system and icons). Related: ADR-019 (offline 3D renderer), ADR-024 (golden icon cells)
- Related: `packages/mcp-server/src/core/icons.ts`, `src/core/icon-models.ts`, `src/core/icon-atlas.ts`,
  `src/tools/gui-icons.ts`, `tests/gui-design.test.ts`, `tests/fixtures/icon-goldens.json`

## Context

RGblox drew 64 icons (27 system, 37 content). The reference catalogue shows many subjects that game screens ask for
and RGblox did not have: fruit and nature, tools and weapons, clothing, money and shop items, quest and event icons.
The Figma file could not be read through Figma's MCP server (the account's tool-call limit was reached), so the owner
sent a screenshot of the page. The sheets are a third-party pack, so ADR-013's rule still holds: RGblox draws its own
icons in the same style and copies nothing.

Two limits shape the change:

- One atlas holds at most 64 icons at 128 px cells (a Roblox image is at most 1024 px). The atlas rendered every icon
  when `icons` was not given, so a larger set would make that call fail.
- Every content icon needs a hand-built model for the `render` finish (ADR-019), and every icon needs golden cells in
  all 9 finishes (ADR-024).

## Options

1. All the missing subjects at once (about 150 to 200): too large for one reviewed change.
2. **Chosen: a curated 40 first.** These are subjects that many game screens use, picked across sheets A to E. Brand
   logos are left out. More can follow in later stages.
3. Restyling the 64 icons only, with no new subjects: this does not add the subjects that were asked for.

For the atlas when `icons` is not given:

1. Render every icon at a smaller cell (96 or 64): the icons are less sharp, and every recorded upload changes.
2. Require `icons` once the set is larger than one sheet: this breaks the plain `mode: "icons"` call.
3. **Chosen: render the core 64 by default.** Extended icons go into an atlas when `icons` names them. A default
   atlas renders the same pixels as before, so recorded uploads stay valid.

## Decision

- 40 new icons in the same 24-unit grid and style. 4 system icons: `unlock`, `edit`, `save`, `chat`. 36 content
  icons: `apple`, `banana`, `tree`, `rock`, `cloud`, `sun`, `moon`, `snowflake`, `droplet`, `axe`, `hammer`, `bow`,
  `swords`, `shuriken`, `wand`, `anvil`, `shirt`, `cap`, `helmet`, `boot`, `piggy-bank`, `credit-card`, `gold-bar`,
  `target`, `bandage`, `thumbs-up`, `broken-heart`, `megaphone`, `lightbulb`, `magnet`, `map`, `castle`, `balloon`,
  `lantern`, `ball`, `fish`.
- Every new icon has a native form within the 8-part budget and, where curves need it, finer raster layers. Every new
  content icon has a 3D model for `render`.
- `CORE_ICON_NAMES` lists the 64 icons from ADR-013. `planIconAtlas` and `gui_build mode=icons` render them when
  `icons` is not given. The dry run lists the new icons as `extended`.
- Builds treat the new icons like any other: native by default, and from the atlas when the recorded atlas holds them.
  An extended icon missing from the uploaded atlas gets the existing `icon-atlas-missing` warning and draws natively.
- Each new icon keeps to the checks that apply to every icon. In the `3d` finish, the sparkle falls on the rim toward
  the light, so the banana, bow and wand are drawn with their main shape to the top left. The `render` look bands also
  apply: the boot's sole uses the shade colour, because its near-black accent read as a dark rim.

## Evidence

- `npm test`: 476 tests, 474 passed before the goldens were recorded. The 2 that failed were the golden checks, for
  the new cells only. After recording, the golden test passes. The goldens diff adds 360 cells (40 icons x 9
  finishes) and changes none of the core 64.
- Review sheets (`scripts/icon-review.mjs`) of all 40 icons were looked at in `flat`, `3d` and `render` at 96 px, and
  in `chunky`, `sticker`, `silhouette` and `duotone` at 64 px.

## Consequences

- `gui_build` lists 246 icons after stage 5. An atlas that should hold extended icons names them in `icons`: up to
  64 at 128 px, 100 at 96 px or 256 at 64 px. The whole set, all 182 extended icons and the 64 core ones, fits one
  64 px sheet.
- How the new icons look in Studio is unverified, as for every icon (VERIFY-ON-DESKTOP).
- Later stages added more subjects from the catalogue the same way (stages 2 to 5 below). The default atlas stays the
  core 64 unless a future ADR changes it.

## Stage 2 (2026-12-09)

The owner asked to continue ("Lanjut tahap 2"). The same rules apply: new subjects from the reference catalogue drawn
by RGblox in the house style, no brand logos, the default atlas still the core 64.

- 40 more icons. 6 system icons: `undo`, `redo`, `chart`, `calendar`, `link`, `cursor`. 34 content icons:
  `compass`, `binoculars`, `safe`, `feather`, `ice`, `party-popper`, `joystick`, `log`, `sparkles`, `bone`,
  `explosion`, `palette`, `hard-hat`, `flower`, `leaf`, `cactus`, `paint-brush`, `pants`, `anchor`, `teddy`,
  `wallet`, `battery`, `watch`, `tornado`, `ghost`, `dna`, `crystal-ball`, `signpost`, `dumbbell`, `portal`,
  `gauge`, `bucket`, `trident`, `basketball`. The set is now 144 icons: 37 system, 107 content, 80 extended.
- `ice` is an isometric drawing like `dice` and `crate`.
- The same checks shaped some drawings: the paint brush points its bristles to the top left so the `3d` sparkle
  falls on the lit side, and the anchor's ring and crossbar are larger so its mass is not all in the lower arc. The
  anchor's steel is lighter than the first draft, which nearly vanished on a mid-grey tile. The feather and leaf
  shade their half away from the light, and their `render` models lean the same way as the drawings.
- A fix to a helper added in this stage: the half-lens shape used for the feather's and leaf's shading had no area,
  so the shade colour changed no pixels; the icon-palette role test caught it.

Evidence:

- `npm test`: 476 tests, all passing after the goldens were recorded. The goldens diff adds 360 cells (40 icons x 9
  finishes) and changes none of the 104 earlier icons.
- Review sheets of all 40 icons were looked at in `3d`, `shaded`, `chunky`, `sticker`, `outlined` and `flat` at
  64 px, and the 34 models in `render` at 96 px.

## Stages 3 to 5 (2026-12-09)

The owner asked to go on "until the icon pack reaches its maximum" ("Lanjut hingga mencapai total maksimal icon
pack"), asked how many icons the reference holds, and then asked to apply all of them ("nah terapkan semua").

- The count: the five sheets hold about 400 images. Sheet C repeats sheet A's subjects in other colours, and many
  images are variants of one subject (several coins, gems, hearts or chests). That leaves about 250 distinct
  subjects. Brand logos (Robux, Discord, Twitter, TikTok and one game's logo) stay out, as in stage 1. About 102
  subjects were still missing. With them the set is 246 icons, which fits one 1024 px atlas at 64 px cells (at most
  256), so all of them were drawn, in three stages of 34.
- Stage 3: 19 system icons: `caret-up`, `caret-down`, `caret-left`, `caret-right`, `back`, `expand`, `collapse`,
  `click`, `music-off`, `exclamation`, `skip-next`, `skip-back`, `rewind`, `fast-forward`, `chevrons-up`,
  `chevrons-down`, `user-plus`, `user-minus`, `users`. 15 content icons: `token`, `basket`, `backpack`, `sneaker`,
  `tag`, `eraser`, `scroll`, `rating`, `fuel-can`, `arrow`, `color-wheel`, `spring`, `boombox`, `ammo`, `bulb-off`.
- Stage 4: 34 content icons: `grass`, `branch`, `paint-can`, `computer`, `keycap`, `mouse`, `fire-badge`, `storm`,
  `tablet`, `dash`, `lucky-block`, `dog`, `banana-peel`, `chess-king`, `chess-queen`, `chess-rook`, `chess-knight`,
  `chess-bishop`, `chess-pawn`, `prism`, `barn`, `hand`, `point`, `avatar`, `hoop`, `cone`, `hay-bale`, `rebirth`,
  `clapperboard`, `helicopter`, `thumbs-down`, `team`, `scissors`, `atom`.
- Stage 5: 34 content icons: `fist`, `ruby`, `topaz`, `net`, `marshmallow`, `ore`, `circus`, `tape`, `saber`,
  `bamboo`, `bed`, `tip-jar`, `snowball`, `calculator`, `seeds`, `tire`, `train`, `locomotive`, `glass`,
  `energy-drink`, `water-gun`, `paint-roller`, `remote`, `canoe`, `sticky-note`, `football`, `bowl`, `kettlebell`,
  `satellite-dish`, `tennis-ball`, `screw`, `boomerang`, `toilet`, `galaxy`.
- The set is now 246 icons: 56 system, 190 content, 182 extended. `lucky-block` is an isometric drawing like `dice`,
  `crate` and `ice`.
- The same checks shaped some drawings. For the `3d` sparkle, which falls on the rim toward the light: the
  helicopter's rotor is shorter and sits right of the mast, the atom's top-left electron is larger, the saber has a
  wide guard like the sword's, and the kettlebell's handle is thicker. For the `render` look bands: the computer's
  screen glows, the avatar's shirt and trousers are lighter, the tire's rubber is lifted off near-black, the water
  gun's tank holds light water colour, and the sticky note's paper is thick enough to leave no faint edge. The
  `back` arrow's ring uses a full cut so no seam shows, and `collapse` leaves wider gaps between its arrows so the
  `3d` outline does not show through them.
- From the review sheets: the net is drawn in the atlas as a tilted hoop with a mesh bag below it, because face-on
  it read as a strainer. The paint roller's frame is silver, because the first grey nearly vanished on a mid-grey
  tile. The avatar has its own colours, not those of a known default character. The ruby's model has stepped
  facets, and the topaz alternates facet colours around its table, so neither reads as a plain block or a drop.

Evidence:

- `npm test`: 476 tests, all passing after each stage's goldens were recorded. Each stage's goldens diff adds 306
  cells (34 icons x 9 finishes) and changes none of the earlier icons.
- Review sheets of every stage were looked at: the drawings in the 2D finishes (for stages 4 and 5 also `3d`,
  `chunky`, `outlined`, `sticker`, `silhouette` and `duotone` at 64 px) and the models in `render`. In the `silhouette`
  finish the kettlebell resembles a padlock; its colour finishes read as a kettlebell.
