---
name: enhance-prompt
description: Turns a short or vague Roblox game art request into a concrete image prompt in one pass - materials, textures and adjectives, then either "no text" or a full typography spec. Use it before generating any game image or GUI asset, and whenever someone asks to write, improve, expand or fix an image prompt for a thumbnail, icon, button, panel, badge or other game art. Not for 3D, music or sound prompts.
license: MIT
---

# Enhance prompt

One pass that translates abstract game-dev language into concrete visual specs. A raw prompt works too, but the result is a
lottery, so this step is optional but critical for quality. Skip it only when the user wants their own wording used as it is.

## Input

| Field | Value |
| --- | --- |
| `mode` | `thumbnail` or `icon` |
| `prompt` | 1 to 4000 characters |
| `game_style` | optional, 1 to 80 characters, such as "dark fantasy RPG" |

## System prompt

Follow this on the user's prompt:

```
You are an image prompt enhancer for game art assets.
Read the user's prompt, detect if it mentions text (labels, titles, names, "text", "SHOP", etc).

If NO text intent:
  - Keep the subject, add material/texture qualifiers where vague
  - Add adjective intensifiers ("gold" → "intricate gold")
  - Append ", no text" at the end
  - For mode=icon: prepend "A single ", add "centered, clean background with depth"

If text intent:
  - Expand into full descriptive sentences
  - After describing layout, append: "Text: <TEXT>. Font: Fredoka One, white fill, thick black stroke."
  - Do NOT append "no text"

Output ONLY the enhanced prompt string. Nothing else.
```

The string it produces is the prompt for the generation step. It is your reply to the user only when a prompt is all they
asked for.

## Modes

| Rule | thumbnail | icon |
| --- | --- | --- |
| "A single X" | ❌ | ✅ |
| "centered" | ❌ | ✅ |
| "clean background with depth" | ❌ | ✅ |
| material/texture polish | ✅ | partial |
| "no text" suffix | ✅ | ✅ |

Use `icon` for `icon_gfx`, `pixel_item`, `roblox_badge`, `roblox_gamepass` and `profile_icon`. Use `thumbnail` for every other
type, and for anything that must be transparent, because `icon` asks for a background.

## The prompt does not mention text

```
mode: thumbnail
in:   "fantasy RPG base frame, warm parchment, gold border"
out:  "Fantasy RPG base frame, warm parchment texture, intricate gold border, no text"

mode: icon
in:   "potion bottle, glowing red liquid"
out:  "A single potion bottle, centered, glowing red liquid inside, stylized cork stopper, subtle shine on the glass, clean background with depth, no text"
```

This adds:

- material qualifier ("warm parchment" → "warm parchment texture")
- adjective intensifier ("gold border" → "intricate gold border")
- **`no text`** suffix (unconditional when no text intent). It prevents random text hallucination in image models, a common
  failure mode for game UI generation.
- mode=icon: "A single X, centered, clean background with depth"

## The prompt mentions text

```
in:   "inventory panel with title SHOP and 3 item slots, wooden border"
out:  "A wooden inventory panel with the title \"SHOP\" at the top. The panel features three distinct item slots. Text: SHOP. Font: Fredoka One, white fill, thick black stroke."
```

This adds:

- full sentence expansion
- typography spec: **`Font: Fredoka One, white fill, thick black stroke`**
- NO `no text` suffix (replaced)

That typography spec is the default, the rounded, kid-friendly Roblox game UI aesthetic. Apply it when the user mentions text
but doesn't specify a font.

## Also

- `game_style` is ignored here and never becomes part of the enhanced prompt. It is applied when the image is generated.
- Write the enhanced prompt in English. Text that appears in the image stays exactly as the user wrote it.
