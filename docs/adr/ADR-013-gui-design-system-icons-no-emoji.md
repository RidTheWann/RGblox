# ADR-013: GUI design system, original icons and the no-emoji rule

- Status: accepted
- Date: 2026-12-04
- Decided by: owner (RidTheWann), 2026-12-04: "make the GUI support more designs (apply the rule: no emoji), add a
  more mature icon generator, research to find the answer, because I want this project to turn what may have felt
  like AI slop into something that reads as human work". The owner chose option C for icons (below) and accepted the
  design playback without corrections. The same day the owner sent five reference images of a game icon pack and
  said "I want the icon pack to end up looking like this": thick dark outlines, a hard drop shadow, two-tone cel
  shading, chunky rounded colourful shapes, and the same icons as colour, colour with outline, white silhouette and
  black silhouette. RGblox matches that look with its own drawings; nothing from that pack is copied. Later the same
  day the owner asked for "the icons as 3D illustrations so they look more premium", then to "play with the point of
  view so the style looks like this" with a reference sheet of Roblox item icons ("like this picture, used a lot in
  viral Roblox games"), and after a first preview: "the view from the top left is better, and the 3D texture not too
  thick; make the 3D style and point of view resemble this". The `3d` finish (below) follows that direction.
- Amends: ADR-008 (GUI engine). Related: ADR-002 and ADR-011 (20-tool ceiling), ADR-004 (safety),
  `docs/threat-model.md` T7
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

For the 3D look of the atlas:

1. **A real 3D render** (a mesh per icon rendered in Blender or a Studio `ViewportFrame`): what creators of such icon
   sheets describe, but it needs a model per icon and a renderer or Studio, so it is neither headless nor
   deterministic, and the 64 icons are 2D drawings with no model.
2. **Front-on 2.5D**: a height field from the 2D shapes, lit, no visible thickness. Tried first; it reads as embossed
   or pillowed shapes, not as objects.
3. **Chosen: 2.5D with a point of view.** The lit height field plus thin walls swept toward the camera's side (the top
   left, at the owner's request), white glints and a navy outline: the reference look, headless, deterministic, no
   new dependency, from the same 64 drawings.

The height comes from exact signed distances of the icon shapes rather than a raster distance transform: in the spike
the transform's staircase showed as streaks on round shapes, which exact distances avoid, and they are faster. The
rounded-box distance and the polynomial smooth minimum follow Inigo Quilez's published formulas (credited in
`THIRD_PARTY_NOTICES.md`); a polygon is signed by its winding number, the rule the rasterizer fills by, so the height
and the drawn outline agree even where an outline crosses itself.

For emoji: a warning (rejected: generated text keeps it) or an error that blocks writing (chosen, owner's rule).

For colour: hand-picked values per theme (rejected: nothing to offer a game with its own colours), generation in HSL
(rejected: equal HSL lightness looks very different from hue to hue, so steps and contrast drift), or generation in
OKLCH (chosen: lightness steps read evenly, and contrast is checked in sRGB afterwards).

For depth: shadow frames placed beside each surface (rejected: a frame takes a slot in any layout and needs ZIndex
care), or `UIShadow` children (chosen: drawn behind the parent, rounded with its `UICorner`, no layout slot). If
`UIShadow` does not render somewhere, the surface is simply flat.

For QA warnings that repeat by design: one warning per offending node (rejected: a grid of twenty slots with the
card's radius costs 100 points for one decision, and buries every other warning) or one per rounded parent that names
its offending children (chosen). Corners of half the shorter side or more are pills, a shape of their own, and are not
compared. For template copy: defaults for every text (rejected for news: a made-up update note ships as if it were
the game's) or defaults only where a neutral value exists (chosen: the main menu has no news card unless `news` is
given; rebirth multipliers default to x2 and x3 and take `multiplier`).

For dry runs: return the whole model and the Luau code (rejected: a styled screen with icons ran to tens of
thousands of tokens, past the tools' token budget) or collapse each native icon to one node and report the Luau by
its line count (chosen). This changes the dry-run contract for existing callers; `write: true` is unchanged.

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
  Finishes: `3d` (default since the owner asked for 3D icons; below), `chunky` (the owner's first reference look: dark
  outline, hard drop shadow, cel shading), `outlined`, `shaded`, `flat`, `sticker`, `silhouette` (one ink; inner
  details become holes) and `duotone`. Cells of 128 px
  (64 and 96 allowed), at most 1024 px a side (64, 100 or 256 icons), the sheet only as wide as its icons. Output is
  deterministic: the same icons, finish and cell give the same pixels (and the same bytes while zlib compresses the
  same way). Every cell keeps a transparent border, outlines and shadows included (2 px at 64, 3 at 96, 4 at 128);
  finishes whose shadow hangs below the icon (chunky, sticker) shrink it by the drop and lift it by half.
- **3D finish** (`src/core/icon-3d.ts`): each icon as a small thick object seen from the top left.
  - Height: runs of same-role layers form parts. A layer that overlaps what its part already holds blends into it
    with a polynomial smooth maximum (3 grid units) wherever it lies within that reach, so a narrow gap beside it
    fills a little too; a layer that overlaps nothing keeps its own edges. Each part rounds over within 10 px of its
    edge (at 128 px; everything scales with the cell), a part lying wholly on what is below it adds a low relief
    (0.35), knock holes bevel their rims down, and a soft dome spans the icon.
  - Light: normals from the smoothed heights; a key light from the top left in two soft steps (cel), a small Blinn-Phong
    highlight, bounce light from below right and contact shade in creases. Shadow and light tones are made in OKLCH:
    shadows darker, a little more saturated and turned toward violet, lights lighter and turned toward warm yellow;
    greys stay grey, so white system icons render in greys only and `ImageColor3` tints them evenly.
  - Walls: the face's coverage swept 6 px toward the top left (direction (-0.6, -1)); each wall takes the colour just
    inside the face, darkened by the way it faces (the top wall lighter than the side wall). Knock holes stay open:
    before the face goes on, the walls are cut where a knock opened the icon (the icon with its knocks filled, minus
    the face), so no wall shows inside a hole and the face's anti-aliased edges keep the wall behind them, with no
    seam. The isometric `dice` and `crate` (`iso`) get no walls.
  - Glints: content icons get a white crescent just inside the rim that faces the light and a four-point sparkle
    where the crescent reaches farthest toward the light; both are painted onto the body only (source-atop), so no
    white lands in the outline. System icons get none.
  - Outline: 5 px, navy `#1A1A40`; white round a dark system ink. The drawing shrinks by half the walls' reach and is
    centred with its walls, so every cell keeps its transparent border.
  - Shading layers that only describe light (`tone`: the shading halves of heart, potion and bag, and the existing
    sword, shield and star shading) are left out of the 3D face; other finishes still draw them.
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
- **Palettes**: `paletteFrom(colors, mode)` (`src/core/palette.ts`) builds every theme colour from one to three seed
  colours (accent, secondary, background) in OKLCH (`src/core/color.ts`: Oklab conversion, gamut mapping by reducing
  chroma, WCAG 2 contrast). The accent stays exact; neutrals take the background's hue; text reaches 7:1 on the
  background and both surfaces, muted text 4.5:1; a missing secondary is split-complementary, moved to magenta when it
  would land on indigo or violet (hue 255-315); success, warning and danger keep hues 148, 75 and 25. Light mode
  follows a light background or `mode: "light"`. Twelve curated palettes are seeds for the same generator.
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
- **Screens**: main-menu, pause, results, codes and rebirth join the twelve templates (17). Each takes the game's
  title, items, stats, currencies, bars, news (`news: { title, body }`, main menu only; no news card without it) and
  multipliers (`multiplier`, rebirth) from the blueprint, and its defaults read like a real game (a named world, real
  stats), never filler or made-up news. Entry names become unique instance names in any script ("Épée" gives
  `EpeeButton`, a name in Cyrillic or Japanese `Entry2Button`, repeats a number). A stat or reward with an asset id
  shows that image; a menu or pause button with one keeps its word and no icon. RESUME, close and the menu buttons
  are the game's to wire: the controller binds Escape only on screens with a `CloseButton`. Every template's top-level pieces stay apart at phone, tablet and desktop
  sizes: the HUD and combat-HUD left docks are narrower so they clear the bottom bars on phones.
- **Fonts and bars**: any text node can ask for the theme's fonts by role (`font: "display"` for titles, `"body"` for
  text). A bar takes its fill from a theme colour (`variant`, success by default; `barColor` still wins), so template
  bars follow the palette. A bar's icon is 1.5 bar heights but at most 0.26 of the bar wide, and the label centres in
  the rest of the bar, so the two stay apart on bars of any shape.
- **QA**: besides `emoji-text`, warnings for an unknown icon name (`unknown-icon`, with the closest name), content
  icons drawn natively because no uploaded atlas holds them (`icon-atlas-missing`, one per screen), filler copy
  (`placeholder-copy`: lorem ipsum, John Doe, Acme, "placeholder", a leading TODO or FIXME, a bare "Label", "Item 1";
  chat prompts, "TBD" and words such as "todo list" pass), more than three
  font families on one screen (`font-overload`, weights of one family counting once), rounded children as round as
  their rounded parent (`radius-nesting`, one warning per parent naming them; pills, scale corners and square parents
  are skipped), and buttons whose own label is a lone typed symbol (`text-glyph-button`, naming the icon to use; a
  badge such as "!" is not the label). 19 rules; `GUI_QA_RULES` lists every code and a
  test keeps it in step with the source.
- **Lean dry runs**: a dry run's `model` shows each native icon as one node (its container with `icon` and `parts`)
  and a Luau build by its line count (`luau_lines`) instead of the code, so the answer stays small; `write: true`
  writes every part.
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
  upload, an upload kept when only the PNG bytes differ, a changed PNG, malformed manifests, rendering again in the
  recorded finish and cell). `tests/raster.test.ts`: the rasterizer, masks (erosion included), source-over and
  source-atop painting, and the PNG encoder. `tests/motion.test.ts`: Rojo builds screens with native and atlas icons;
  their Luau builders run under Lune.
- 3D finish: `tests/gui-design.test.ts` ("3d icon finish"): the default finish; signed distances that agree with each
  shape's filled outline (circle, rounded rect, rect, bar, diamond, star and flame polygons, and a five-point star
  drawn in one self-crossing stroke, signed by the nonzero rule); OKLCH tones (shadow darker
  and toward violet, light lighter and toward yellow, greys grey, white stays white); a face lit brighter on its upper
  left than on its lower right with unchanged coverage; walls swept up and left for the given depth only, darker than
  the face, the top wall lighter than the side; thickness gained by flat and upright bars but not by isometric
  drawings; white sparkles inside content icons only, at least halfway from the centre toward the light on every
  content icon and never off the body; the navy outline and the white rim of dark system inks; no navy seam between
  face and walls on the system icons (the user's neck and the home's eave are gaps in the drawings, where a thin dark
  line is meant to show); white system icons in greys only (every pixel has red equal to green); the key's ring hole
  kept open; `tone` layers left
  out of the form; `tone` and `iso` flags on the right icons. The gutter test covers `3d` in every cell size. A full
  128 px sheet of 64 icons renders in under a second (measured headless). Prototype previews were sent to the owner.
- Styles, palettes and themes: `tests/gui-style.test.ts`: OKLCH conversion and gamut mapping against known values,
  WCAG contrast, the generator's guarantees (exact accent, 7:1 and 4.5:1 text, hue gaps, semantic hues, light mode,
  no indigo or violet), the twelve palettes, themes free of the 92 old colours, every style's decorations, the gloss
  switch, no decoration frame inside a layout and only the icon and label laid out in icon buttons for every theme
  and style, nested radii across every theme and template, grade A for every style and every palette on every
  template, theme-input errors, and `UIShadow` read back by `studio_pull`. `tests/motion.test.ts`: Rojo builds a
  screen in every style and theme; every style's Luau builder runs under Lune and passes luau-lsp `--!strict`.
- Screens and the anti-slop rules: `tests/gui-design.test.ts` ("anti-slop QA rules", "screen templates"): filler copy
  caught in labels, buttons and placeholders while real copy passes; font roles; one `font-overload` per screen with
  weights of a family counted once; `radius-nesting` once per parent (a grid of 20 same-radius slots is one warning) with its exceptions; filler rules
  that leave chat prompts, TBD and "todo list" alone; glyph buttons with the icon to use, badges ignored; unique entry
  names in Russian, Japanese, Thai, Korean and accented Latin; news and multipliers from the blueprint and no news
  card without news; asset-id images on stat rows; the five
  new screens and their layouts (title and tagline fonts, the leading button, toggles beside the pause actions,
  results without add buttons, the empty codes status line, the rebirth cost bar in the warning colour); every
  template in every theme and style free of filler copy, glyph buttons, font overload and over-round inner corners; the top-level
  pieces of every template apart at phone, tablet and desktop sizes (scale and offset, then `UISizeConstraint`, then
  aspect ratio, as QA measures); bar fills from `variant`; a bar's label clear of its icon on bars from 10:1 to 2:1; gaps between the
  rebirth screen's stacked pieces; template bars and items
  with icons; dry runs that show each native icon as one node and still write every part. `tests/gui-style.test.ts`:
  no template sets a colour from the old palette, and HUD bars follow the palette. `tests/unit.test.ts`: grade A for
  every template in every theme. `tests/motion.test.ts`: Rojo builds every template. Approximate HTML renders of the
  new screens (not Studio) found the bar label under its icon, the HUD docks overlapping the bottom bars on phones,
  the HUD bar icons reaching under their labels on tablets and the rebirth note touching its button; all are fixed
  and covered by the tests above.
- Not proven yet: how the screens, styles and icons look in Studio, and the atlas upload
  (`docs/VERIFY-ON-DESKTOP.md` steps 15, 16 and 17).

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
- A dry run no longer returns the generated Luau or every native icon frame: callers read `luau_lines` and the
  collapsed icon nodes, and write to get the code. Screens with filler copy, symbol buttons, more than three fonts
  or inner corners as round as their parent's now lose 5 points per warning (one per rounded parent).
- The main menu shows no news card unless the blueprint gives `news`; the rebirth cards take `multiplier`.
- Text scales per label (`TextScaled` with a size cap), so on phones and tablets labels of one role can differ by a
  few pixels. Uniform text sizes would need a `UIScale` or a script; not done here.
- The HUD and combat-HUD left docks are narrower than before (0.23 and 0.21 of the screen width); blueprints that
  relied on the old size change shape.
- Native icons add GuiObjects (up to 8 per icon); a screen full of icons can reach the `high-gui-count` warning, which
  the atlas avoids (one `ImageLabel` per icon).
- The `refresh`, `swap`, `paw` and similar shapes are RGblox's own drawings; adding an icon means adding a definition
  that passes `iconIssues`, plus its colours for content icons.
- The default look of a new atlas is now `3d`. Rendering an existing atlas again keeps the finish and cell its
  manifest records, so an atlas made before keeps its look (and, with the same icons, its upload); `icon_finish: "3d"`
  switches it, and the PNG must then be uploaded again.
- A `3d` cell draws its icon slightly smaller (11 px margin at 128 instead of 8) to make room for the walls. A new
  icon must look right lit from the top left: shading that only describes light belongs in a `tone` layer, and an
  icon drawn with its own top and sides sets `iso`.
- How the 3D finish reads in Studio, at phone size and when tinted, is unverified until VERIFY step 15 is run.
