# ADR-013: GUI design system, original icons and the no-emoji rule

- Status: accepted
- Date: 2026-12-04
- Decided by: owner (RidTheWann), 2026-12-04: "make the GUI support more designs (apply the rule: no emoji), add a
  more mature icon generator, research to find the answer, because I want this project to turn what may have felt
  like AI slop into something that reads as human work". The owner chose option C for icons (below) and accepted the
  design playback without corrections. The same day the owner sent five reference images of a game icon pack and
  said "I want the icon pack to end up looking like this": thick dark outlines, a hard drop shadow, two-tone cel
  shading, chunky rounded colourful shapes, and the same icons as colour, colour with outline, white silhouette and
  black silhouette. RGblox matches that look with its own drawings; nothing from that pack is copied.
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
3. **Chosen (owner: "Ya C"): one vector definition, two renderers.** Every icon has a native form made of GuiObjects,
   so it works everywhere with no upload. The same definitions render into a PNG atlas plus SVGs and a manifest,
   uploaded once with Roblox's `upload_image`; once the manifest records the uploaded asset id, the icons it holds come
   from the atlas, with the full look (outline, shadow, shading) that GuiObjects cannot draw.

For emoji: a warning (rejected: generated text keeps it) or an error that blocks writing (chosen, owner's rule).

For colour: hand-picked values per theme (rejected: nothing to offer a game with its own colours), generation in HSL
(rejected: equal HSL lightness looks very different from hue to hue, so steps and contrast drift), or generation in
OKLCH (chosen: lightness steps read evenly, and contrast is checked in sRGB afterwards).

For depth: shadow frames placed beside each surface (rejected: a frame takes a slot in any layout and needs ZIndex
care), or `UIShadow` children (chosen: drawn behind the parent, rounded with its `UICorner`, no layout slot). If
`UIShadow` does not render somewhere, the surface is simply flat.

## Decision

- **No emoji.** Emoji and pictographic symbols (Unicode Extended_Pictographic except the (c), (R) and TM marks, the
  Miscellaneous Symbols and Dingbats blocks, the emoji presentation selector, keycaps, regional indicators, skin-tone
  modifiers and tag characters) in `Text`, `PlaceholderText` or an instance name are the QA error `emoji-text`.
  `gui_build` refuses `write: true` while any is present and names the nodes. Arrows of the Arrows block
  (U+2190-21FF) are typography and pass in text presentation ("Next ->" with U+2192); followed by U+FE0F they count.
  Arrow emoji outside that block (U+27A1, U+2934, U+2935, U+2B05-2B07) always count. The skills, the `ui-designer`
  agent, the Antigravity rules and the `ui:` shorthand contract say so.
- **Icons**: 64 original icons drawn for RGblox on a 24-unit grid (live area 2-22; keylines: circle 20, square 18,
  portrait 16x20, landscape 20x16), never copied from an icon library or from the owner's reference pack: 27 one-colour
  system icons (close, check, plus, minus, chevrons, arrows, menu, settings, info, alert, lock, search, home, user,
  sound, mute, play, pause, refresh, swap, question, trash, music) and 37 coloured content icons (coin, gem, heart,
  sword, shield, potion, chest, key, crown, trophy, clock, gift, bag, cart, flag, paw, star, bolt, flame, egg, skull,
  dice, crate, clover, book, cash, rocket, gamepad, car, wheel, bell, pin, hourglass, pickaxe, bomb, mail, face).
  Each icon is a list of layers (circle, rounded rect, capsule bar, diamond, polygon) with a role (base, accent, shade,
  light, knock); content icons carry four default colours. `src/core/icons.ts` checks every definition (canvas bounds,
  native shapes only in native layers, at most 8 parts, half cuts on square shapes at multiples of 90 degrees).
- **Native renderer** (`src/core/icon-native.ts`): one Frame per layer in 24-grid scale units inside a square
  container with `UIAspectRatioConstraint`; circles are `UICorner` 0.5, bars rotated capsules, diamonds squares turned
  45 degrees, half shapes a `UIGradient` transparency step (clipping rotated children needs a `StarterGui` rollout
  setting, so no clip frames), and knocks are painted in the colour of the surface behind the icon. Native icons are
  flat: no outline, shadow or shading.
- **Atlas renderer** (`src/core/icon-atlas.ts`, `src/core/raster.ts`): an own scanline rasterizer (exact nonzero
  union, 64 sub-rows of anti-aliasing), mask operations and a PNG encoder on `node:zlib`, so no new dependency.
  Finishes: `chunky` (default, the owner's reference look: dark outline, hard drop shadow, cel shading), `outlined`,
  `shaded`, `flat`, `sticker`, `silhouette` (one ink; inner details become holes) and `duotone`. Cells of 128 px
  (64 and 96 allowed), at most 1024 px a side (64, 100 or 256 icons), the sheet only as wide as its icons. Output is
  deterministic: the same icons, finish and cell give the same pixels (and the same bytes while zlib compresses the
  same way). Every cell keeps a transparent border, outlines and shadows included (2 px at 64, 3 at 96, 4 at 128);
  finishes whose shadow hangs below the icon (chunky, sticker) shrink it by the drop and lift it by half.
- **Files and upload**: `gui_build` `mode: "icons"` lists the set and, as a dry run, renders the sheet in memory and
  reports what a write would do: the sheet size, whether a recorded upload stays, and the SVGs of icons that leave the
  set. With `write: true` it writes `assets/ui/icons/<set>.png`, `<set>.json` (manifest `rgblox-icon-atlas/1`: finish,
  cell, size, the PNG's sha256, a hash of the decoded pixels and cell layout, the cell of each icon) and
  `<set>/<icon>.svg`, and deletes those SVGs; it can also drop a recorded upload, so `gui_build` is annotated
  `destructiveHint: true`. The owner uploads the PNG once with Roblox's `upload_image` and records the id with
  `atlas_image`. A render with the same pixels keeps the recorded id whatever the PNG bytes (another zlib build may
  deflate differently); a different render drops it. Builds read only a well-formed manifest (every field they use is
  checked; a bare asset id reads as `rbxassetid://`): icons it holds become one `ImageLabel` each
  (`ImageRectOffset`/`ImageRectSize`; one-colour icons tinted with `ImageColor3`), the rest stay native. If the PNG
  changed after its manifest was written, or the manifest is malformed, builds use native icons and QA says why.
- **Icons in screens**: a `kind: "icon"` node; `icon` on buttons (leading icon in a horizontal list whose label fills
  the rest with `UIFlexItem`, or an icon-only button when the text is empty), currency pills (guessed from whole words
  of the currency name when not given: Gems gem, Bucks cash, Wins trophy, Keys key, otherwise coin, so "Wings" stays a
  coin), bars, toasts and slots; grid items take an icon name, an image asset URI or a bare asset id. A 9-slice
  button takes an icon too and puts its text in a `Label`. Close and add buttons use the
  close and plus icons, not the letters "X" and "+".
- **Styles**: ten styles say how surfaces are drawn: `flat`, `glossy`, `bevel` and `neon` (kept), and `sticker`,
  `chunky`, `soft`, `tactical`, `pixel` and `ornate` (new; `chunky` was added beyond the playback for the owner's
  reference look). Each sets a panel fill (solid or a gradient multiplier), a control fill (solid, white-to-colour
  gloss, a grey tone, or a hard two-tone cel step), a stroke (neutral, dark outline, accent, white rim or none), which
  parts cast a shadow, and an extra (a tactical accent rail, an ornate inner border). Shadows are `UIShadow`: hard (no
  blur, offset down; down and right for `pixel`; a darker shade of the button for `bevel`), soft (blurred, offset
  down) or glow (centred, accent colour). `gloss` and `shadow` are tokens of their own; a style also sets the radius,
  stroke weight or fonts it depends on (`soft` 20, `tactical` 2, `pixel` 0 with the pixel font). Gloss, rails and
  inner borders are frames, so they are left out of any node that lays its children out: the review of the icon
  commits found the gloss frame taking a slot in icon buttons' list layouts in six themes.
- **Palettes**: `paletteFrom(colors, mode)` builds every theme colour from one to three seed colours (accent,
  secondary, background) in OKLCH (`src/core/color.ts`: Oklab conversion, gamut mapping by reducing chroma, WCAG 2
  contrast). The accent stays exact; neutrals take the background's hue; text reaches 7:1 on the background and both
  surfaces, muted text 4.5:1; a missing secondary is split-complementary, moved to magenta when it would land on
  indigo or violet (hue 255-315); success, warning and danger keep hues 148, 75 and 25. Light mode follows a light
  background or `mode: "light"`. Twelve curated palettes are seeds for the same generator.
- **Themes**: the ten names stay, each built from two or three seed colours by the generator (the simulator theme
  overrides its surfaces with saturated blues), with its own style and title and body fonts. No theme or rarity colour
  comes from the old utility palette, and no accent is indigo or violet. The default is `minimal-dark`: coral on
  graphite, flat.
- **Theme input**: a name, or `{ base, style, palette or palette_from, mode, tokens }`, layered in that order. Unknown
  theme, style, palette or shadow names are errors that list the valid ones (they used to fall back silently), and so
  is a token colour that cannot be read. `buttonStyle` is read as `style`; a full token object from before this
  change still works, with new tokens taken from the base theme.
- **Nested corners**: a rounded child is less round than its nearest rounded ancestor: `r - max(2, round(r/4))`, 0 at
  2 px or less. Tracks and switches are pills unless the theme's radius is under 6. An explicit `cornerRadius` is
  kept as given.
- **Screens**: main-menu, pause, results, codes and rebirth join the twelve templates.
- **QA**: besides `emoji-text`, warnings for an unknown icon name (`unknown-icon`, with the closest name), content
  icons drawn natively because no uploaded atlas holds them (`icon-atlas-missing`, one per screen), placeholder copy,
  too many accents or fonts, a child radius not smaller than its parent's, and buttons whose label is a lone symbol
  character. `GUI_QA_RULES` lists every code; a test keeps it in step with the source.
- Everything stays inside `gui_build`: the server keeps 20 tools.

## Evidence

- No-emoji rule: `tests/gui-design.test.ts` ("no-emoji rule"): detection of emoji, keycaps, flags, modifiers, ZWJ
  sequences, stars, hearts, checks and arrow emoji; letters, CJK, text arrows, bullets and the (c) (R) TM marks pass;
  the QA error for text, placeholder and names, listed first; the write refusal with nothing written; every built-in
  template and theme free of emoji.
- Icons: `tests/gui-design.test.ts` ("icon set", "native icons", "icon atlas", "icons in gui_build"): 64 valid
  definitions, native containers and parts (sizes, rotations, half cuts, knock colours, ink), QA of every native icon
  inside a screen, deterministic atlas bytes with a matching manifest, a clear border round every cell in every finish
  and size, holes for knocks and silhouette details, one-ink silhouettes, well-formed SVGs, icons in every composite,
  unknown names, the atlas warning, and the whole `mode: "icons"` flow (dry-run plan, render, record, keep or drop the
  upload, an upload kept when only the PNG bytes differ, a changed PNG, malformed manifests). `tests/raster.test.ts`:
  the rasterizer, masks and PNG encoder. `tests/motion.test.ts`: Rojo builds screens with native and atlas icons;
  their Luau builders run under Lune.
- Styles, palettes and themes: `tests/gui-style.test.ts`: OKLCH conversion and gamut mapping against known values,
  WCAG contrast, the generator's guarantees (exact accent, 7:1 and 4.5:1 text, hue gaps, semantic hues, light mode,
  no indigo or violet), the twelve palettes, themes free of the 92 old colours, every style's decorations, the gloss
  switch, no decoration frame inside a layout and only the icon and label laid out in icon buttons for every theme
  and style, nested radii across every theme and template, grade A for every style and every palette on every
  template, theme-input errors, and `UIShadow` read back by `studio_pull`. `tests/motion.test.ts`: Rojo builds a
  screen in every style and theme; every style's Luau builder runs under Lune and passes luau-lsp `--!strict`.
- Screens and the remaining QA rules: added in the following Phase 14 steps (`docs/PROGRESS.md`).
- Not proven yet: how the screens, styles and icons look in Studio, and the atlas upload
  (`docs/VERIFY-ON-DESKTOP.md` steps 15 and 16).

## Consequences

- Blueprints that used emoji or symbol characters as icons no longer write; the message says which nodes to fix.
- Text that legitimately needs a symbol character (a star rating, a check mark) must use an icon instead.
- Uploading the atlas is a permanent write to the user's Roblox account (threat model T7); RGblox never uploads it
  itself, and the guard asks before `upload_image` outside handoff (ADR-012).
- Without an uploaded atlas, content icons are flat shapes. Each screen that uses them carries one
  `icon-atlas-missing` warning (5 points) until the atlas is uploaded, so the gap stays visible.
- Themes look different from before: blueprints that relied on a theme's old colours, or on a panel gradient in a
  flat style, change appearance (`gradient: true` brings panel shading back). Misspelt theme, style or palette names
  now fail instead of falling back to `minimal-dark`.
- Native icons add GuiObjects (up to 8 per icon); a screen full of icons can reach the `high-gui-count` warning, which
  the atlas avoids (one `ImageLabel` per icon).
- The `refresh`, `swap`, `paw` and similar shapes are RGblox's own drawings; adding an icon means adding a definition
  that passes `iconIssues`, plus its colours for content icons.
