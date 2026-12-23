---
name: generate-audio
description: Gets music and sound effects for a Roblox game - background music, themes and loops, and sounds for interface, combat, ambient, movement, collectible and notification events. Use it whenever someone wants music for their game, or a sound for a click, hit, footstep, pickup, alert or similar event. Not for speech or voice-over.
license: MIT
---

# Generate audio

Music and sound effects for a Roblox game. First turn the request into a concrete prompt with the
[`enhance-prompt`](../enhance-prompt/SKILL.md) skill, if it has not been through it yet. Then settle the kind:

| Kind | Rule |
| --- | --- |
| Music (`generation_music`) | max 600 seconds direct, 420 seconds when it is published to Roblox |
| Sound effect (`generation_sound_effect`) | one category, chosen by the event that plays it: `ui`, `combat`, `ambient`, `movement`, `collectible` or `notification` |

Then get it in one of two ways, and tell the user which one it was:

1. **Generate it**, if you have an audio tool. Deliver MP3, which goes into Studio through **File** > **Import**. Roblox accepts a
   single track under 20 MB, at 48 kHz or less.
2. **Take it from Roblox's Creator Store**, if you do not. Studio has no tool that generates music or sound effects, but the store
   has more than 100,000 free ones. With Roblox Studio connected, find audio that fits the category and length with
   `search_asset`, then place it with `insert_asset`.

If neither is possible here, never imply that a sound exists. Give the user the finished description with its length or category,
and tell them how to connect Studio: open **Assistant** there, click **...** > **Manage MCP Servers**, turn on **Enable Studio as
MCP server**, and connect their AI app under **Quick connect**.
