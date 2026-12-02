# Themes, Screen Templates, and Components (`gui_build`)

Use `gui_build` with `mode: "presets"` to inspect exact live theme tokens at runtime.

## 8 Built-In Base-Frame Themes

| Theme | Aesthetic | Button Style | Typical Genre |
| --- | --- | --- | --- |
| `simulator` | Bright navy, gold accent, rounded bold borders | `glossy` | Simulator, Pet/Tycoon |
| `scifi` | Deep space slate, cyan neon stroke | `neon` | Sci-Fi, Shooter, Space |
| `fantasy` | Warm dark oak, gold bevel trim | `bevel` | RPG, Dungeon, Medieval |
| `cyberpunk` | Violet obsidian, rose + cyan duotone neon | `neon` | Action, Cyber, Obby |
| `minimal-dark` | Clean slate dark, indigo accent | `flat` | Lobby, Competitive, Tactical |
| `minimal-light` | Crisp off-white, cobalt blue accent | `flat` | Casual, Social, Educational |
| `military` | Olive drab, monospace tactical grid | `bevel` | Mil-Sim, Survival, FPS |
| `cartoon` | Cream + coral pop, chunky stroke | `glossy` | Obby, Party, Arcade |

## 8 Screen Templates (`template`)

`hud`, `shop`, `inventory`, `settings`, `dialog`, `quest-log`, `leaderboard`, `daily-reward`.

## 18 Node Kinds (`kind`)

- **Containers**: `frame`, `canvas` (`CanvasGroup`), `scroll` (`ScrollingFrame`), `panel` (`CanvasGroup` or 9-slice `ImageLabel` + corner/stroke/gradient)
- **Primitives**: `label`, `button` (`TextButton`/`ImageButton` + `UIScale`), `image`, `input` (`TextBox`), `viewport` (`ViewportFrame` + `UIAspectRatioConstraint`)
- **ForgeGUI Kits**: `header` (title + optional `CloseButton`), `currency` (badge + amount + `+` button), `bar` (HP/XP progress bar), `slot` (rarity stroke + badge/qty + action CTA), `grid` (`ScrollingFrame` + `UIGridLayout`), `tabs` (row of `Tab_*` buttons), `toggle` (`Toggle_<Name>` switch), `slider` (track + fill + `%`), `toast` (notification `CanvasGroup`)

## Rarity Accent Presets (`rarity`)

`common` (`#94A3B8`), `uncommon` (`#22C55E`), `rare` (`#38BDF8`), `epic` (`#A855F7`), `legendary` (`#F59E0B`), `mythic` (`#F43F5E`).

## Example: Shop Screen with Base-Frame Override + Luau Controller

```json
{
  "template": "shop",
  "theme": {
    "base": "cyberpunk",
    "tokens": { "accent": "#22D3EE", "cornerRadius": 10 }
  },
  "emit_controller": true,
  "write": true,
  "output": "src/gui/ShopGui.model.json",
  "controller_output": "src/client/ShopGuiController.client.luau",
  "blueprint": {
    "title": "CYBER ARMORY",
    "tabs": ["Blades", "Optics", "Boosts"],
    "items": [
      { "name": "Plasma Edge", "price": "500 Coins", "rarity": "epic", "badge": "NEW" },
      { "name": "Nova Visor", "price": "1,200 Coins", "rarity": "legendary" }
    ]
  }
}
```
