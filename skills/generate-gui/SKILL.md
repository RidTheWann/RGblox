---
name: generate-gui
description: Generates GUI images for a Roblox game directly - icons, frames, panels, buttons, bars and other interface pieces, each cut out on a transparent background. Use it whenever someone wants a button, panel, frame, bar, slot, shop or inventory window, HUD piece or interface icon as an image, or a matching GUI set. Not for scenes, thumbnails, textures and other full-frame art (use generate-image), and not for building the interface layout in code.
license: MIT
---

# Generate GUI

Generate each piece directly, with your own image generation, as one isolated Roblox GUI element cut out onto a transparent
background, with the whole subject inside the frame:

1. **Enhance the prompt** with the [`enhance-prompt`](../enhance-prompt/SKILL.md) skill, if the request has not been through it
   yet. Use its `thumbnail` mode, because `icon` mode asks for a background.
2. **Apply a style** with the [`art-style`](../art-style/SKILL.md) skill, as `text_only`, when pieces have to match or the user
   describes a look.
3. **Pick the type:** `gui_icon`, `gui_frame`, `gui_panel`, `gui_button`, or `gui_asset` for anything else, such as a bar.
4. **Generate**, then **check** the result before you hand it over.

Make one element per image. Textures, backgrounds, wallpapers, cards and other full-bleed art cannot be cut out: use the
[`generate-image`](../generate-image/SKILL.md) skill for those.

## Generate

Put one final prompt together, and leave out the lines that do not apply:

```
<enhanced prompt>
Game style: <game_style>
Style, which wins over the prompt when they conflict: <detailed_brief> <style_brief>
Format: transparent cutout, single object, whole subject inside frame
```

- `count` is 1 to 6, and 1 unless the user asks for more. A count above 1 returns variations of the same subject.
- Deliver PNG, which keeps the transparency.
- If you cannot generate images here, say so and give the user the final prompt instead. Never imply that an image exists when
  it does not.

## Check

Look at every image, and generate it again when it fails:

- The background is really transparent, not white and not a painted checkerboard.
- The whole element is inside the frame, with nothing cut off at an edge.
- There is no writing unless it was asked for, and asked-for words are spelled exactly as the user gave them.
- The pieces of a set look like one set.

If several elements ended up in one image, split them with the [`prepare-asset`](../prepare-asset/SKILL.md) skill.
