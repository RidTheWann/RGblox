# RGblox

Skills that let an AI model make the assets of a Roblox game directly: images, GUI, 3D models, animations and audio, with
consistent results.

| Skill | What it does |
| --- | --- |
| [`enhance-prompt`](skills/enhance-prompt/SKILL.md) | Turns a loose request into a concrete image prompt |
| [`art-style`](skills/art-style/SKILL.md) | Saves a look and keeps a whole set matching |
| [`generate-image`](skills/generate-image/SKILL.md) | Thumbnails, icons, cutouts, pixel art, textures, badges, game pass images, profile icons, clothing |
| [`generate-gui`](skills/generate-gui/SKILL.md) | Icons, frames, panels and buttons on a transparent background |
| [`generate-3d`](skills/generate-3d/SKILL.md) | 3D models, polycount, rigged characters and animations |
| [`generate-audio`](skills/generate-audio/SKILL.md) | Music and sound effects |
| [`prepare-asset`](skills/prepare-asset/SKILL.md) | Clean drawings from sketches, background removal, separated parts, conversions |

`generate-image` and `generate-gui` build on `enhance-prompt` and `art-style`, so install those with them.

## Install

```bash
npx skills add RidTheWann/RGblox --skill "*"
```

This installs all seven. Leave out `--skill "*"` to pick the ones you want. There are two other ways:

- **By hand:** copy the folders inside [`skills`](skills) into your AI model's skills folder, or upload each one as a zip in your
  AI app's skill settings.
- **In Roblox Studio's Assistant:** open **Assistant**, click **...** > **Assistant Settings** > **Skills** > **Add**, enter a
  skill's name and description, and paste the rest of its `SKILL.md` as the instructions.

There is no API or key to set up. The model reads the skills and makes the assets itself.

## What each kind needs

- **Images and GUI:** an AI model that can generate images. One that cannot still gives you the finished prompt.
- **3D, animations and sounds from the Creator Store:** Roblox Studio connected to your AI app. In Studio, open **Assistant**, click
  **...** > **Manage MCP Servers**, turn on **Enable Studio as MCP server**, and connect your app under **Quick connect**. Studio's
  own Assistant needs no connection.

## Use

Ask for what you need:

- "Make a thumbnail for my horror game: an abandoned hospital, with the title RUN!"
- "Make a wooden shop panel with the title SHOP and three item slots"
- "Make two badges and a VIP game pass image that match, dark fantasy style"
- "Make a low-poly treasure chest and put it next to the spawn"
- "Add a pickup sound for the coins"

## License

[MIT](LICENSE)
