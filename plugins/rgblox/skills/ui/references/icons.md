# Icons (`gui_build`)

64 original icons drawn for RGblox on a 24-unit grid (never copied from an icon library). `gui_build` with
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
| `render` | an offline 3D render: content icons as modelled objects seen from above and a little to the right, studio light, soft shading and materials, no outline; system icons as grey bevelled shapes that still tint. A sheet takes seconds to render (the dry run renders it too) |

Atlas steps:

1. `gui_build` `{ "mode": "icons" }`: dry run; lists the names and the atlas status (`not-rendered`, `rendered`,
   `uploaded`, `changed`, or `invalid` with the reason). It renders the sheet in memory and reports the `plan`: its
   size, whether a recorded upload stays or would be dropped, and the SVGs of icons that leave the set, which a write
   deletes.
2. `{ "mode": "icons", "write": true }` (optional `icons`, `icon_finish`, `icon_cell` 64/96/128, `icon_set`): writes
   `assets/ui/icons/icons.png`, `icons.json` and `icons/<name>.svg`.
3. The owner uploads the PNG once with Roblox's `upload_image`. The asset is permanent, so ask first.
4. `{ "mode": "icons", "atlas_image": "rbxassetid://123", "write": true }` records the id. Later builds read the
   manifest by themselves.

Rendering again keeps the finish and cell the manifest records unless `icon_finish` or `icon_cell` asks for others.
With the same icons, finish and cell it gives the same pixels and keeps the recorded id. Pixels and cell
layout are compared, not PNG bytes, so another zlib build does not force a new upload; any other render drops the id
(upload again). If the PNG changes after its manifest was written, builds fall back to native icons and say so; a
malformed manifest is never read, and QA names the field that is wrong. Every cell keeps a clear transparent border
(2 px at 64, 3 at 96, 4 at 128), outlines and shadows included, so cells never bleed into each other.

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
