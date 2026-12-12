# Icons (`gui_build`)

246 original icons drawn for RGblox on a 24-unit grid (never copied from an icon library): the 64 core icons and 182
extended ones (ADR-034). `gui_build` with
`mode: "icons"` lists them.

## Names

- **System** (one colour; they take the text colour of what they sit on): `close`, `check`, `plus`, `minus`,
  `chevron-left`, `chevron-right`, `chevron-up`, `chevron-down`, `arrow-left`, `arrow-right`, `menu`, `settings`,
  `info`, `alert`, `lock`, `search`, `home`, `user`, `sound`, `mute`, `play`, `pause`, `refresh`, `swap`, `question`,
  `trash`, `music`.
- **Content** (their own colours): `coin`, `gem`, `heart`, `sword`, `shield`, `potion`, `chest`, `key`, `crown`,
  `trophy`, `clock`, `gift`, `bag`, `cart`, `flag`, `paw`, `star`, `bolt`, `flame`, `egg`, `skull`, `dice`, `crate`,
  `clover`, `book`, `cash`, `rocket`, `gamepad`, `car`, `wheel`, `bell`, `pin`, `hourglass`, `pickaxe`, `bomb`,
  `mail`, `face`.
- **Extended system**: `unlock`, `edit`, `save`, `chat`, `undo`, `redo`, `chart`, `calendar`, `link`, `cursor`,
  `caret-up`, `caret-down`, `caret-left`, `caret-right`, `back`, `expand`, `collapse`, `click`, `music-off`,
  `exclamation`, `skip-next`, `skip-back`, `rewind`, `fast-forward`, `chevrons-up`, `chevrons-down`, `user-plus`,
  `user-minus`, `users`.
- **Extended content**: `apple`, `banana`, `tree`, `rock`, `cloud`, `sun`, `moon`, `snowflake`, `droplet`, `axe`,
  `hammer`, `bow`, `swords`, `shuriken`, `wand`, `anvil`, `shirt`, `cap`, `helmet`, `boot`, `piggy-bank`,
  `credit-card`, `gold-bar`, `target`, `bandage`, `thumbs-up`, `broken-heart`, `megaphone`, `lightbulb`, `magnet`,
  `map`, `castle`, `balloon`, `lantern`, `ball`, `fish`, `compass`, `binoculars`, `safe`, `feather`, `ice`,
  `party-popper`, `joystick`, `log`, `sparkles`, `bone`, `explosion`, `palette`, `hard-hat`, `flower`, `leaf`,
  `cactus`, `paint-brush`, `pants`, `anchor`, `teddy`, `wallet`, `battery`, `watch`, `tornado`, `ghost`, `dna`,
  `crystal-ball`, `signpost`, `dumbbell`, `portal`, `gauge`, `bucket`, `trident`, `basketball`, `token`, `basket`,
  `backpack`, `sneaker`, `tag`, `eraser`, `scroll`, `rating`, `fuel-can`, `arrow`, `color-wheel`, `spring`, `boombox`,
  `ammo`, `bulb-off`, `grass`, `branch`, `paint-can`, `computer`, `keycap`, `mouse`, `fire-badge`, `storm`, `tablet`,
  `dash`, `lucky-block`, `dog`, `banana-peel`, `chess-king`, `chess-queen`, `chess-rook`, `chess-knight`,
  `chess-bishop`, `chess-pawn`, `prism`, `barn`, `hand`, `point`, `avatar`, `hoop`, `cone`, `hay-bale`, `rebirth`,
  `clapperboard`, `helicopter`, `thumbs-down`, `team`, `scissors`, `atom`, `fist`, `ruby`, `topaz`, `net`,
  `marshmallow`, `ore`, `circus`, `tape`, `saber`, `bamboo`, `bed`, `tip-jar`, `snowball`, `calculator`, `seeds`,
  `tire`, `train`, `locomotive`, `glass`, `energy-drink`, `water-gun`, `paint-roller`, `remote`, `canoe`,
  `sticky-note`, `football`, `bowl`, `kettlebell`, `satellite-dish`, `tennis-ball`, `screw`, `boomerang`, `toilet`,
  `galaxy`.

Extended icons work everywhere core icons do. An atlas holds them only when `icons` names them: without `icons` it
renders the 64 core icons, all that fit one sheet at 128 px cells. A game that uses extended icons renders its own
list (up to 64 at `icon_cell` 128, 100 at 96, 256 at 64: the whole set fits one 64 px sheet); an icon missing from
the uploaded atlas draws natively with `icon-atlas-missing`.

An unknown name is the warning `unknown-icon` with the closest name; the icon is left out, the build goes on.

## Where icons go

| Node | Fields | Result |
| --- | --- | --- |
| `icon` | `icon`, `iconColor` (system icons), `bg` (colour under the icon; fills its cut-outs) | a square icon; takes `pos`, `size`, `anchor`, `visible`, `zIndex`, `layoutOrder` and `minSize`/`maxSize` only |
| `button` | `icon`, `iconColor` | leading icon and a label that fills the rest (`UIFlexItem`); `text: ""` makes an icon-only button, centred. A 9-slice button works the same; its text goes in a `Label` |
| `currency` | `icon` | icon left of the amount; default from whole words of the name: Gems `gem`, Cash or Bucks `cash`, Wins `trophy`, Kills `skull`, Rebirths `refresh`, Stars `star`, Lives `heart`, Energy `bolt`, Keys `key`, Eggs `egg`, otherwise `coin` |
| `bar` | `icon` | icon over the bar's left end, above the label |
| `toast` | `icon` | leading icon |
| `slot`, grid `items[]` | `icon`: an icon name, an image URI (`rbxassetid://...`) or a bare asset id (`12345`) | icon on the rarity tile; a slot given both `image` and `icon` shows the image |

Header close buttons and currency add buttons use `close` and `plus` on their own.

## Native icons and the atlas

- **Native** (default): one Frame per shape inside a square container. Works with no upload; flat (no outline,
  shadow or shading); up to 8 GuiObjects per icon. Content icons drawn this way add one `icon-atlas-missing` warning
  per screen.
- **Atlas**: one PNG sprite sheet, an SVG per icon and a manifest under `assets/ui/icons/`. Each icon becomes one
  `ImageLabel` showing its cell; one-colour icons are tinted with `ImageColor3`.

| `icon_finish` | Look |
| --- | --- |
| `3d` (default) | a thick object seen from the top left: lit face in two soft steps, thin top and left walls, navy outline; content icons get a white glint and sparkle, system icons stay grey for tinting |
| `chunky` | thick dark outline, hard drop shadow, two-tone shading |
| `outlined` | dark outline, shading |
| `shaded` | shading, no outline |
| `flat` | plain colours |
| `sticker` | white rim and a soft shadow |
| `silhouette` | one colour (white by default), inner details cut out |
| `duotone` | two tones of one colour |
| `render` | an offline 3D render: content icons as modelled objects seen from above and a little to the right, studio light, soft shading and materials, no outline; system icons as grey bevelled shapes that still tint. A new sheet takes seconds to render; cells already drawn are reused |
| `pack` | the owner's icon pack style: thick navy outline, faceted warm bevel, diagonal sheen, a slab toward the lower left, each icon filling its cell. Icons the pack draws keep its own colours (no palette, no tint); the others are RGblox drawings in the same style and take the palette. Slower to render the first time |

Atlas steps:

1. `gui_build` `{ "mode": "icons" }`: dry run; lists the names and the atlas status (`not-rendered`, `rendered`,
   `uploaded`, `changed`, or `invalid` with the reason). It reports the `plan`: its size, whether a recorded upload
   stays or would be dropped, and the SVGs of icons that leave the set, which a write deletes; and the `palette` it
   would use. It draws nothing unless an upload is recorded and the request differs from the recorded render, and
   then only cells not drawn before.
2. `{ "mode": "icons", "write": true }` (optional `icons`, `icon_finish`, `icon_cell` 64/96/128, `icon_set`,
   `icon_ink`, `icon_colors`): writes `assets/ui/icons/icons.png`, `icons.json` and `icons/<name>.svg`.
3. The owner uploads the PNG once with Roblox's `upload_image`. The asset is permanent, so ask first.
4. `{ "mode": "icons", "atlas_image": "rbxassetid://123", "write": true }` records the id. Later builds read the
   manifest by themselves.

Rendering again keeps the finish, cell and palette the manifest records unless arguments (or, for the palette, the
style spec) ask for others.
With the same icons, finish and cell it gives the same pixels and keeps the recorded id. Pixels and cell
layout are compared, not PNG bytes, so another zlib build does not force a new upload; any other render drops the id
(upload again). Finished cells are cached, in memory for the session and in `.rgblox/cache/icons/` (safe to delete)
for later ones: a write with nothing changed draws nothing and keeps the PNG (`unchanged: true`), and a colour change
redraws only that icon; replies count `cells_drawn` and `cells_reused`. If the PNG changes after its manifest was
written, builds fall back to native icons and say so; a
malformed manifest is never read, and QA names the field that is wrong. Every cell keeps a clear transparent border
(2 px at 64, 3 at 96, 4 at 128), outlines and shadows included, so cells never bleed into each other.

### Colours: `icon_ink` and `icon_colors`

- `icon_ink` (`#RRGGBB` or `#RGB`): system icons, and every icon in `silhouette` and `duotone`. White by default so
  `ImageColor3` tints it in Studio; set another only when those icons must not be tinted.
- `icon_colors`: per-icon role colours, `{ "coin": { "base": "#FFB703", "accent": "#9A5E12" } }`. Roles are `base`,
  `accent`, `shade`, `light`; a system icon reads only `base`. It replaces the per-icon colours for this render, and
  `{}` clears them.
- Without arguments each field comes from `assets/ui/style.json` `icon_palette` (`{ "ink", "colors" }`, same shape),
  else the palette the manifest recorded, else the defaults; `palette.source` in the reply says which. Keep the
  game's icon colours in the style spec so every session renders the same atlas.
- A value that changes nothing in this finish (a role the icon does not use there, an icon outside the set, an ink
  no icon uses) is listed in `palette_notes`. Some `render` model parts keep their own colours (a sword's grip, wheel
  hubs, a bomb's rope).
- Malformed colours, unknown icons or roles, and a broken style spec are refused before anything is written. New
  colours mean new pixels, so check the dry run's `plan.upload` before asking the owner for another upload.

## Design rules

- One finish for the whole game, like one theme. `3d` suits simulators and other bright games; `flat` or
  `silhouette` suit minimal and tactical UIs.
- System icons for actions, content icons for things (currencies, items, rewards).
- Pair an icon with a word for actions, except universal ones: close, back, settings, play, pause, sound.
- Never tint content icons; let system icons follow the text colour.
- Tappable icons need the same 28 px phone minimum as any button.

```json
{
  "blueprint": {
    "name": "Wallet",
    "children": [
      { "kind": "currency", "name": "Gems", "amount": "120", "pos": [0.98, 0.03], "size": [0.3, 0.12], "anchor": [1, 0] },
      { "kind": "button", "name": "ShopButton", "text": "Shop", "icon": "cart", "pos": [0.02, 0.5], "size": [0.18, 0.12] },
      { "kind": "button", "name": "SettingsButton", "text": "", "icon": "settings", "pos": [0.02, 0.66], "size": [0.1, 0.12] }
    ]
  }
}
```

Grid items in a template take an icon name too: `"items": [{ "name": "Iron Sword", "price": "250", "rarity": "rare",
"icon": "sword" }]`.
