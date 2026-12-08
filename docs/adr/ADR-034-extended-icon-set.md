# ADR-034: extended icon set beside the core 64

- Status: accepted
- Date: 2026-12-08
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

- `gui_build` lists 104 icons. An atlas that should hold extended icons names them in `icons`: up to 64 at 128 px,
  100 at 96 px or 256 at 64 px.
- How the new icons look in Studio is unverified, as for every icon (VERIFY-ON-DESKTOP).
- Later stages can add more subjects from the catalogue the same way. The default atlas stays the core 64 unless a
  future ADR changes it.
