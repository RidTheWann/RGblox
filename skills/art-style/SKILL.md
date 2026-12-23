---
name: art-style
description: Creates, revises and applies a saved art style for a Roblox game, so that separate images look like one set. A style is a detailed brief that works as a system prompt for the look, with up to 4 reference images and versions that never change. Use it when someone wants several game assets to match, describes a look to reuse, wants to change an art style, or asks for a new asset in the style of earlier ones. Not needed for a single image with no look to keep.
license: MIT
---

# Art style

A style is a real system prompt for the look of an image. **The style wins over the prompt when they conflict**, so the same
prompt can give a completely different output:

| Prompt: "Fantasy RPG base frame, warm parchment texture, intricate gold border, no text" | Output |
| --- | --- |
| no style | warm parchment, gold ornate border, blue gems, knight-vs-mage scene, pink sky |
| "Ultra dark fantasy, desaturated, gothic, blood-red, purple blacks" | dark metal border, skulls, gargoyle wings, dark purple background, red runes |

## Style identity (saved, versioned)

```json
{
  "name": "Dark Gothic",
  "detailed_brief": "Ultra dark fantasy aesthetic. Desaturated colors, gothic architecture, moody atmosphere, blood-red accents, weathered textures. Deep purples and blacks. No bright colors whatsoever.",
  "reference_asset_ids": ["...up to 4 images"]
}
```

- `name`: at most 120 characters
- `detailed_brief`: at most 8000 characters, the full system prompt
- `reference_asset_ids`: up to 4 images that show the look

Work with it like this:

- **`style_create`** saves version 1. If you can write files, keep it in the user's project as `styles/<name>.v1.json`, so the
  look outlives this conversation.
- **`style_revise`** makes the next version from the latest one, as `styles/<name>.v2.json`. Revisions are immutable: earlier
  versions stay exactly as they were, so older images can still be traced to the style that made them.
- **`expected_version`** is the version you started from. If a newer one exists by the time you save, read that one first and
  revise it instead of overwriting someone's change.
- **`style_get`** and **`style_list`** read one saved style, or all of them.

## Inline style (per generation, no save)

```json
{
  "style_brief": "4000 chars",
  "style_application": "text_only | text_and_images",
  "style_reference_asset_ids": "max 4"
}
```

An inline `style_brief` requires a saved style and cannot be used alone.

## Which image types support style images

| Type | `text_and_images` | `text_only` |
| --- | --- | --- |
| thumbnail, icon_gfx, pixel_item, roblox_badge, roblox_gamepass, profile_icon | ✅ | ✅ |
| mixed, clothing_shirt, clothing_pants, pixel_texture, roblox_skin_template | ❌ | ✅ |

**Content + style refs may not exceed 6 total** (style max 4, content max 8, but sum ≤ 6).

## Applying it

- `text_only`: put the brief into the final prompt, marked as winning over the rest.
- `text_and_images`: do the same, and send the style's reference images along.
- When a type takes `text_only`, tell the user that the style's reference images were not used.
