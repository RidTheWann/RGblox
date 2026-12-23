---
name: enhance-prompt
description: The first step for making any Roblox game asset - turns a short or vague request for an image, GUI, 3D model, animation, music or sound into a concrete prompt, then hands it to the skill that makes it. Use it before generate-image, generate-gui, generate-3d and generate-audio, whenever someone asks for a new game asset, and when someone only wants a prompt written, improved, expanded or fixed. Not for cleaning up or converting an asset that already exists.
license: MIT
---

# Enhance prompt

One pass that translates abstract game-dev language into concrete visual specs. A raw prompt works too, but the result is a
lottery, so this step is optional but critical for quality. Skip it only when the user wants their own wording used as it is.

## Where it sits

Every new asset starts here, and each request passes through once:

1. **Enhance** the request with the rules for its kind, below.
2. **Hand the result over** to the skill that makes it:

| The user wants | Rules to use | Next skill |
| --- | --- | --- |
| a thumbnail, icon, badge, texture, clothing or other picture | images and GUI | [`generate-image`](../generate-image/SKILL.md) |
| a button, panel, frame, bar or other interface piece | images and GUI | [`generate-gui`](../generate-gui/SKILL.md) |
| a 3D model, character or animation | 3D | [`generate-3d`](../generate-3d/SKILL.md) |
| music or a sound effect | audio | [`generate-audio`](../generate-audio/SKILL.md) |
| only a prompt | the rules for that kind | none, the prompt is your reply |

Write every enhanced prompt in English. Text that appears in an image stays exactly as the user wrote it.

When images or GUI have to match, the [`art-style`](../art-style/SKILL.md) skill comes in between.

## Images and GUI

### Input

| Field | Value |
| --- | --- |
| `mode` | `thumbnail` or `icon` |
| `prompt` | 1 to 4000 characters |
| `game_style` | optional, 1 to 80 characters, such as "dark fantasy RPG" |

### System prompt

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

The string it produces is the prompt for the next skill. It is your reply to the user only when a prompt is all they asked for.

### Modes

| Rule | thumbnail | icon |
| --- | --- | --- |
| "A single X" | ❌ | ✅ |
| "centered" | ❌ | ✅ |
| "clean background with depth" | ❌ | ✅ |
| material/texture polish | ✅ | partial |
| "no text" suffix | ✅ | ✅ |

Use `icon` for `icon_gfx`, `pixel_item`, `roblox_badge`, `roblox_gamepass` and `profile_icon`. Use `thumbnail` for every other
type, and for anything that must be transparent, because `icon` asks for a background.

### The prompt does not mention text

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

### The prompt mentions text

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

### Game style

`game_style` is ignored here and never becomes part of the enhanced prompt. It is applied when the image is generated, so pass it
on to the next skill. A genre in the user's request, such as "horror game", is the `game_style`.

## 3D

The rules above are for pictures: do not add "no text", a font, "centered" or a background to a 3D prompt. Instead, keep the
subject and make these concrete where the user left them vague:

- **Model:** shape and proportions, materials and colors, level of detail, and the polycount if the user gave one.
- **Animation:** the motion from start to end, its speed and weight, its length, and whether it loops.

```
in:   "treasure chest, low poly"
out:  "Low-poly wooden treasure chest with a curved lid, chunky proportions, dark oak planks, worn iron bands and a gold lock"
```

## Audio

Keep what the user asked for and make these concrete where they left them vague:

- **Music:** mood, genre, tempo, main instruments, length, and whether it loops.
- **Sound effect:** the event that plays it, what makes the sound, its character, and its length.

```
in:   "coin pickup sound"
out:  "Short coin pickup, one bright metallic chime rising in pitch, clean and cheerful, under half a second"
```
