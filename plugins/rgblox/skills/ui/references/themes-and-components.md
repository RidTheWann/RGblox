# Themes, Screen Templates, and Components (`gui_build`)

Use `gui_build` with `mode: "presets"` to read the live theme tokens, styles and palettes.

## Choosing a Theme (`theme`)

A theme is a name, or an object layered in this order: `base` theme, then `palette` or `palette_from`, then `style`,
then `tokens`. Unknown names fail with the list of valid ones; a token colour that cannot be read is an error.

```json
{ "base": "simulator", "palette_from": ["#2EC27E", "#FFB000"], "style": "chunky", "tokens": { "cornerRadius": 14 } }
```

- `palette_from`: one to three of the game's own colours: accent, secondary, background (hex). The accent stays
  exact; every other colour is generated in OKLCH. Text reaches 7:1 contrast on the background and both surfaces,
  muted text 4.5:1. A missing secondary is split-complementary and kept off indigo and violet. Success, warning and
  danger keep their meaning. `mode` (`dark` or `light`) defaults to the background's lightness, else dark.
- `palette`: a curated palette (below). Use one of `palette` or `palette_from`.
- `style`: how surfaces are drawn (below); also sets the effects, radius or fonts that style depends on.
- `tokens`: final overrides (`accent`, `cornerRadius`, `font`, `gloss`, `shadow`...). `buttonStyle` is read as `style`.

The result's name records the layers, for example `cartoon+pixel`, `fantasy+lagoon` or `scifi+palette+custom`.

## 10 Built-In Themes

| Theme | Colours | Style | Fonts (title / body) | Typical genre |
| --- | --- | --- | --- | --- |
| `simulator` | Saturated blue, warm yellow, sky blue | `chunky` | FredokaOne / GothamBold | Simulator, Pet, Tycoon |
| `scifi` | Deep navy, aqua, amber | `tactical` | Michroma / GothamMedium | Sci-Fi, Shooter, Space |
| `fantasy` | Dark walnut, antique gold, jade | `ornate` | Fondamento / Merriweather | RPG, Dungeon, Medieval |
| `cyberpunk` | Near-black, hot pink, cyan | `neon` | Sarpanch / RobotoMono | Action, Cyber, Obby |
| `minimal-dark` (default) | Graphite, coral, teal | `flat` | BuilderSansBold / BuilderSansMedium | Lobby, Competitive |
| `minimal-light` | Cool off-white, cobalt, tangerine | `flat` | BuilderSansBold / BuilderSansMedium | Casual, Social, Educational |
| `military` | Olive black, brass, field green | `bevel` | Oswald / SourceSansBold | Mil-Sim, Survival, FPS |
| `cartoon` | Cream, coral, sky blue | `sticker` | LuckiestGuy / GothamBold | Obby, Party, Arcade |
| `glam` | Plum, rose pink, gold | `glossy` | GothamBlack / GothamMedium | Fashion, Runway, Social |
| `cozy` | Linen, sage green, apricot | `soft` | FredokaOne / Nunito | Fishing, Farming, Cozy Sim |

## 10 Styles (`style`)

| Style | Look |
| --- | --- |
| `flat` | Solid fills, thin neutral strokes, no gradients or shadows |
| `glossy` | Buttons shaded white to their colour with a top gloss; shaded panels with a soft shadow |
| `bevel` | Toned buttons sitting on a hard lip in a darker shade of the button; shaded panels |
| `neon` | Accent strokes and a centred accent glow under panels and buttons |
| `sticker` | A white rim and a soft shadow on every surface |
| `chunky` | Thick dark outline, hard drop shadow, two-tone cel shading on buttons and bar fills |
| `soft` | No strokes, large corners (20), soft shadows |
| `tactical` | Near-square corners, see-through accent strokes, an accent rail on panels |
| `pixel` | Square corners, mitred outlines, a stepped shadow down and right, the pixel font for titles |
| `ornate` | Accent strokes, a thin accent inner border on panels, toned buttons |

- Shadows are `UIShadow` children: they follow `UICorner` and never take a slot in a layout. A hard shadow has no
  blur; `shadow` is `none`, `hard`, `soft` or `glow`.
- `gloss` is a switch of its own (`tokens: { "gloss": true }` adds the top highlight to any style). Gloss, the
  tactical rail and the ornate border are frames, so they are left out of anything that lays its children out (an
  icon button, a panel with `layout`).
- Corners nest: a rounded child is always less round than its rounded parent (`r - max(2, r/4)`), so inner corners
  stay concentric. Tracks and switches are pills except in the square styles. An explicit `cornerRadius` is kept.

## 12 Palettes (`palette`)

Dark: `lagoon`, `ember`, `meadow`, `royal`, `volcano`, `arcade`, `jungle`, `midnight`. Light: `frost`, `candy`,
`desert`, `sakura`. Each is built from three seed colours by the same generator as `palette_from`.

## 17 Screen Templates (`template`)

`hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`, `gacha-summon`,
`battle-pass`, `combat-hud`, `character-loadout`, `main-menu`, `pause`, `results`, `codes`, `rebirth`.

The defaults read like a real game so a dry run looks finished, but give every screen the game's own words through
the blueprint:

| Template | Blueprint inputs |
| --- | --- |
| `main-menu` | `title` (game name, display font), `subtitle` (tagline), `items` (up to 5 `{ name, icon }`; the first leads), `news` (`{ title, body }`; no news card without it) |
| `pause` | `title`, `items` (up to 4 actions; the first leads, Leave or Lobby turns red), `settings` (up to 4 toggles or sliders) |
| `results` | `title` (VICTORY, DEFEAT...), `subtitle` (placement), `items` (up to 4 stats `{ name, value, icon }`), `currencies` (rewards), `bars[0]` (level) |
| `codes` | `title`, `subtitle` (where codes come from); the status line under REDEEM is empty for the server's answer |
| `rebirth` | `title`, `subtitle` (what resets, what stays), `items` (up to 3 gains `{ name, value, icon }`), `bars[0]` (cost), `multiplier` (`["x2", "x3"]`: now, next) |

- Entries in any script get unique instance names (`EpeeButton`, `Entry2Button`). A stat or reward `icon` may be an
  asset id (`rbxassetid://...` or digits) to show an uploaded image. The buttons of `main-menu`, `pause` and
  `results` are the game's to wire; the controller binds Escape only on screens with a `CloseButton`.
- Fonts by role: `font: "display"` gives any text node the theme's title font, `font: "body"` its body font. Keep to
  those two; a third family is allowed, a fourth raises `font-overload`.
- Bars: `variant` (`primary`, `secondary`, `success`, `danger`, `warning`, `surface`) colours the fill from the theme,
  so it follows the palette (success by default); `barColor` overrides it. An `icon` sits over the bar's left end,
  1.5 bar heights tall and at most a quarter of the bar wide; the label centres in the rest of the bar.

## Output `format` (Rojo-Optional)

- `"auto"` (default): adapts to project structure (`--!strict` Luau in `script-sync` mode, `.model.json` otherwise).
- `"luau"`: emits a self-contained `--!strict` Luau builder module (no external sync tool required).
- `"model.json"`: emits declarative `.model.json` GUI tree.

## 19 Node Kinds (`kind`)

- **Containers**: `frame`, `canvas` (`CanvasGroup`), `scroll` (`ScrollingFrame`), `panel` (`CanvasGroup` or 9-slice `ImageLabel`, drawn in the theme's style; `gradient: true` or `gradientColors` force panel shading, `gradient: false` removes it)
- **Primitives**: `label`, `button` (`TextButton`/`ImageButton` + `UIScale`; `icon` adds a leading icon), `image`, `input` (`TextBox`), `viewport` (`ViewportFrame` + `UIAspectRatioConstraint`), `icon` (one of the 64 icons, `references/icons.md`)
- **ForgeGUI Kits**: `header` (title + optional `CloseButton` with the `close` icon), `currency` (icon + amount + add button with the `plus` icon), `bar` (HP/XP progress bar, optional `icon`), `slot` (rarity stroke + optional `icon` + badge/qty + action CTA), `grid` (`ScrollingFrame` + `UIGridLayout`; `items[].icon`), `tabs` (row of `Tab_*` buttons), `toggle` (`Toggle_<Name>` switch), `slider` (track + fill + `%`), `toast` (notification `CanvasGroup`, optional leading `icon`)

## Rarity Accent Presets (`rarity`)

`common` (`#A0A8B3`), `uncommon` (`#4CC35A`), `rare` (`#3A9BEA`), `epic` (`#A65DE8`), `legendary` (`#F5A623`), `mythic` (`#F0455A`).

## Example: Shop Screen in the Game's Own Colours + Luau Controller

```json
{
  "template": "shop",
  "theme": {
    "base": "cyberpunk",
    "palette_from": ["#FF4F6D", "#2ED3C6", "#120E16"],
    "tokens": { "cornerRadius": 6 }
  },
  "emit_controller": true,
  "write": true,
  "output": "src/gui/ShopGui.model.json",
  "controller_output": "src/client/ShopGuiController.client.luau",
  "blueprint": {
    "title": "CYBER ARMORY",
    "tabs": ["Blades", "Optics", "Boosts"],
    "items": [
      { "name": "Plasma Edge", "price": "500 Coins", "rarity": "epic", "badge": "NEW", "icon": "sword" },
      { "name": "Nova Visor", "price": "1,200 Coins", "rarity": "legendary", "icon": "shield" }
    ]
  }
}
```
