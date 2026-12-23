---
name: generate-image
description: Generates images for a Roblox game directly - thumbnails, square icons, transparent cutouts of a single item, pixel art items, tileable pixel textures, badges, game pass images, profile icons, and clothing or skin templates. Use it whenever someone wants to make, redo or vary a picture for a game or its store page, even if they only say "thumbnail", "icon" or "badge". For buttons, panels, frames and other interface pieces use generate-gui instead. Not for 3D models, animation, music or sound.
license: MIT
---

# Generate image

Generate the image directly, with your own image generation. The steps before it are what make the result consistent:

1. **Enhance the prompt** with the [`enhance-prompt`](../enhance-prompt/SKILL.md) skill, if the request has not been through it yet.
2. **Apply a style** with the [`art-style`](../art-style/SKILL.md) skill, when assets have to match or the user describes a look.
3. **Route by type**, using the table below.
4. **Generate**, then **check** the result before you hand it over.

## Types

| Type | Dimensions | Background | Style image conditioning |
| --- | --- | --- | --- |
| `thumbnail` | 16:9 widescreen | opaque edge-to-edge | ✅ |
| `icon_gfx` | 1:1 square | painted (or transparent if asked) | ✅ |
| `mixed` | any | **transparent cutout** | ❌ text_only |
| `pixel_item` | pixel art | varies | ✅ |
| `pixel_texture` | tileable | opaque | ❌ text_only |
| `roblox_badge` | square | varies | ✅ |
| `roblox_gamepass` | rectangular | varies | ✅ |
| `profile_icon` | square | varies | ✅ |
| `clothing_shirt` | 585×559 | UV layout | ❌ text_only |
| `clothing_pants` | 585×559 | UV layout | ❌ text_only |
| `roblox_skin_template` | square | opaque | ❌ text_only |

```
mixed        → transparent cutout, single object, whole subject inside frame
thumbnail    → 16:9 opaque scene, edge-to-edge
icon_gfx     → 1:1 square painted background
pixel_item   → pixel art single item
```

- `mixed` is one isolated Roblox GUI element (icon, button, bar, frame) cut out onto a transparent background, with the whole
  subject inside the frame. It is not for textures, backgrounds, wallpapers, cards, portraits cropped at an edge or other
  full-bleed art: those fail its transparency check or come back as cut-outs with transparent corners.
- Use `mixed` for GUI elements (icon, button, bar, frame), NOT for scenes
- For 16:9 opaque art → use `thumbnail`
- For 1:1 square icon → use `icon_gfx`

## Generate

Put one final prompt together, and leave out the lines that do not apply:

```
<enhanced prompt>
Game style: <game_style>
Style, which wins over the prompt when they conflict: <detailed_brief> <style_brief>
Format: <the type's dimensions and background>
```

- `count` is 1 to 6, and 1 unless the user asks for more. A count above 1 returns variations of the same subject.
- Send the content references along with the prompt, and the style references too when the style is applied as
  `text_and_images`.
- Deliver PNG. Label each result with the first ~18 characters of the prompt and its number: "Fantasy RPG base 1",
  "gold coin icon, 1".
- If you cannot generate images here, say so and give the user the final prompt instead. Never imply that an image exists when
  it does not.

## Check

Look at every image, and generate it again when it fails:

- **Transparent result:** the background is really transparent, not white and not a painted checkerboard, and the whole subject
  is inside the frame.
- **No text asked for:** there is no writing anywhere in the image.
- **Text asked for:** every word is spelled exactly as the user gave it.
- **Type:** the dimensions and background match the table, with clothing at exactly 585×559.
- **Badge or game pass:** Roblox crops these to a circle on upload, so everything important sits inside that circle.
- **Style:** the image follows the brief, and a set looks like one set.

To remove a background, split an image into parts or convert it afterwards, use the
[`prepare-asset`](../prepare-asset/SKILL.md) skill.
