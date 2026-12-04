# ADR-013: GUI design system, original icons and the no-emoji rule

- Status: accepted
- Date: 2026-12-04
- Decided by: owner (RidTheWann), 2026-12-04: "make the GUI support more designs (apply the rule: no emoji), add a
  more mature icon generator, research to find the answer, because I want this project to turn what may have felt
  like AI slop into something that reads as human work". The owner chose option C for icons (below) and accepted the
  design playback without corrections.
- Amends: ADR-008 (GUI engine). Related: ADR-002 (20-tool ceiling), ADR-004 (safety), `docs/threat-model.md` T7
- Research: `docs/research/2026-12-04.md`

## Context

`gui_build` (ADR-008) compiles themed screens with a 12-rule UX QA, and owner report R1 showed its screens render in
a real game. What it produced still carried the marks people associate with machine-made UI:

- Every theme colour came from one public utility palette, and the default theme's accent was the indigo that design
  reviewers now call the first tell of generated UI.
- No icons: an item slot was a coloured square, the coin badge a plain circle, close and add buttons were the letters
  "X" and "+". Nothing stopped a blueprint from using emoji or symbol characters as icons, which render differently on
  each device, ignore the theme and are the most cited sign of generated UI.
- One look per theme: gradients and gloss on every panel, one corner radius everywhere, one font per theme.

Roblox's own guidance (UI/UX design and "Choose an art style" in the creator docs) asks for a limited palette, icons
that are simple and consistent and carry genre meaning, conventions (X to close, grey when disabled, red price when
unaffordable, a lock when locked), clear emphasis between primary, secondary and tertiary actions, and stylized fonts
only for titles.

Platform limits that shape the options:

- `Path2D` draws strokes only (no fill), its control points are not scriptable properties, so neither Rojo files nor
  RGblox's push can write them.
- `ImageLabel` with `ImageRectOffset`/`ImageRectSize` shows one cell of a sprite sheet; the image must be an uploaded
  asset. Roblox's Studio MCP server offers `upload_image`, which RGblox's guard already asks about (ADR-004).
- `UIShadow` is documented, but parts of it may still be behind a Studio beta, so it can only be optional.

## Options

For icons:

1. **Native GuiObjects only** (Frames, corners, rotation). Works with no upload, but curves and fills are limited.
2. **Raster atlas only** (PNG sprite sheet). Any shape, but nothing shows until the user uploads it.
3. **Chosen (owner: "Ya C"): one vector definition, two renderers.** System icons (close, check, arrows, settings,
   lock and similar) are native GuiObjects, so they work everywhere with no upload. Content icons (coin, gem, heart,
   sword, chest and similar) render into a PNG atlas plus SVGs and a manifest, uploaded once with Roblox's
   `upload_image`; until the manifest records the uploaded asset id, every icon that has a native form falls back to it.

For emoji: a warning (rejected: generated text keeps it) or an error that blocks writing (chosen, owner's rule).

## Decision

- **No emoji.** Emoji and pictographic symbols (Unicode Extended_Pictographic except the (c), (R) and TM marks, the
  Miscellaneous Symbols and Dingbats blocks, the emoji presentation selector, keycaps, regional indicators, skin-tone
  modifiers and tag characters) in `Text`, `PlaceholderText` or an instance name are the QA error `emoji-text`.
  `gui_build` refuses `write: true` while any is present and names the nodes. Arrows count only in emoji
  presentation. The skills, the `ui-designer` agent, the Antigravity rules and the `ui:` shorthand contract say so.
- **Icons**: about 40 original icons drawn for RGblox on a 24-unit grid (live area 2-22; keylines: circle 20,
  square 18, portrait 16x20, landscape 20x16), never copied from an icon library. System icons render natively in at
  most 8 parts. Content icons render to an atlas: 128 px cells (64 and 96 allowed), 8 columns, 1024 px wide; finishes
  flat, duotone, outlined and sticker; files under `assets/ui/icons/`; manifest format `rgblox-icon-atlas/1` with the
  PNG's sha256 and, once uploaded, its asset id (dropped when the PNG changes).
- **Styles and palettes**: styles flat, sticker, soft, tactical, pixel and ornate join glossy, bevel and neon; gloss
  becomes optional. The ten theme names stay and are retuned off the utility palette (no indigo or violet default).
  A palette generator takes one to three game colours.
- **Screens**: main-menu, pause, results, codes and rebirth join the twelve templates.
- **QA**: besides `emoji-text`, warnings for placeholder copy, too many accents or fonts, a child radius not smaller
  than its parent's, buttons whose label is a lone symbol character, and atlas icons without an uploaded image.
- Everything stays inside `gui_build`: the server keeps 20 tools.

## Evidence

- No-emoji rule: `tests/gui-design.test.ts` ("no-emoji rule"): detection of emoji, keycaps, flags, modifiers, ZWJ
  sequences, stars, hearts and checks; letters, CJK, arrows, bullets and the (c) (R) TM marks pass; the QA error for
  text, placeholder and names, listed first; the write refusal with nothing written; every built-in template and
  theme free of emoji.
- Icons, atlas, styles, palettes, screens and the other QA rules: added in the following Phase 14 steps
  (`docs/PROGRESS.md`).
- Not proven yet: how the screens look in Studio (`docs/VERIFY-ON-DESKTOP.md`).

## Consequences

- Blueprints that used emoji or symbol characters as icons no longer write; the message says which nodes to fix.
- Text that legitimately needs a symbol character (a star rating, a check mark) must use an icon instead.
- Uploading the atlas is a permanent write to the user's Roblox account (threat model T7); RGblox never uploads it
  itself, and the guard asks before `upload_image` outside handoff (ADR-012).
