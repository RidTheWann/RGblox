<p align="center"><img src=".claude-plugin/icon.png" alt="RGblox logo: a block with the letters R and G on its sides" width="128"></p>

<h1 align="center">RGblox</h1>

<p align="center"><b>Skills that let an AI model make the assets of your Roblox game: images, GUI, 3D models, animations and audio, in one consistent style.</b></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2dd4bf" alt="MIT license"></a>
  <a href="https://github.com/RidTheWann/RGblox/stargazers"><img src="https://img.shields.io/github/stars/RidTheWann/RGblox?style=flat&logo=github&color=fbbf24" alt="GitHub stars"></a>
  <img src="https://img.shields.io/badge/made%20for-Roblox%20Studio-2dd4bf" alt="Made for Roblox Studio">
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#skills">Skills</a> ·
  <a href="#use">Use</a> ·
  <a href="#what-each-kind-needs">Requirements</a> ·
  <a href="#update">Update</a>
</p>

## Install

### Claude Code

Add the RGblox marketplace, then install the plugin. In a terminal:

```bash
claude plugin marketplace add RidTheWann/RGblox
claude plugin install rgblox@rgblox
```

Or type this in a Claude Code chat:

```text
/plugin marketplace add RidTheWann/RGblox
/plugin install rgblox@rgblox
```

Start a new session afterwards. All seven skills are ready to use.

### Other AI apps

For any app that supports `SKILL.md` skills:

```bash
npx skills add RidTheWann/RGblox --skill "*"
```

Leave out `--skill "*"` to pick the ones you want.

<details>
<summary><b>Roblox Studio's Assistant, or by hand</b></summary>

- **Roblox Studio's Assistant:** open **Assistant**, click **...** > **Assistant Settings** > **Skills** > **Add**, enter a skill's
  name and description, and paste the rest of its `SKILL.md` as the instructions.
- **By hand:** copy the folders inside [`skills`](skills) into your AI model's skills folder, or upload each one as a zip in your
  AI app's skill settings.

</details>

There is no API key to set up, and nothing runs in the background: RGblox is only instructions that the model reads.

## How it works

Every new asset starts with `enhance-prompt`, which turns your request into a concrete prompt and passes it on:

```mermaid
flowchart LR
    U["Your request"] --> M["AI model"] --> S["RGblox skills"] --> E["enhance-prompt"]
    E --> A["art-style<br/>(when a set has to match)"]
    A --> I["generate-image"]
    A --> G["generate-gui"]
    E --> I
    E --> G
    E --> D["generate-3d"]
    E --> O["generate-audio"]
```

## Skills

| Step | Skill | What it does |
| --- | --- | --- |
| 1. Enhance | [`enhance-prompt`](skills/enhance-prompt/SKILL.md) | Turns a loose request into a concrete prompt and picks the next skill |
| 2. Style, optional | [`art-style`](skills/art-style/SKILL.md) | Saves a look and keeps a whole set of images matching |
| 3. Make | [`generate-image`](skills/generate-image/SKILL.md) | Thumbnails, icons, cutouts, pixel art, textures, badges, game pass images, profile icons, clothing |
| | [`generate-gui`](skills/generate-gui/SKILL.md) | Icons, frames, panels and buttons on a transparent background |
| | [`generate-3d`](skills/generate-3d/SKILL.md) | 3D models, polycount, rigged characters and animations |
| | [`generate-audio`](skills/generate-audio/SKILL.md) | Music and sound effects |
| Any time | [`prepare-asset`](skills/prepare-asset/SKILL.md) | For assets you already have: clean drawings from sketches, background removal, separated parts, conversions |

If you install only some of them, always include `enhance-prompt`.

## Use

Just ask. The model enhances your request first, then uses the right skill:

| You want | Try saying |
| --- | --- |
| A thumbnail | "Make a thumbnail for my horror game: an abandoned hospital, with the title RUN!" |
| GUI | "Make a wooden shop panel with the title SHOP and three item slots" |
| A matching set | "Make two badges and a VIP game pass image that match, dark fantasy style" |
| A better prompt | "Improve this image prompt: potion bottle, glowing red liquid" |
| A 3D model | "Make a low-poly treasure chest and put it next to the spawn" |
| Sound | "Add a pickup sound for the coins" |

## What each kind needs

- **Images and GUI:** a model that can generate images. Claude needs an image generation tool connected to it. Without one, you
  still get the finished prompt, ready to paste into any image generator.
- **3D, animations and sounds from the Creator Store:** Roblox Studio connected to your AI app. In Studio, open **Assistant**, click
  **...** > **Manage MCP Servers**, turn on **Enable Studio as MCP server**, and connect your app under **Quick connect**. Studio's
  own Assistant needs no connection.

## Update

Claude Code, in a terminal:

```bash
claude plugin marketplace update rgblox
claude plugin update rgblox@rgblox
```

Other AI apps:

```bash
npx skills update
```

## Privacy

RGblox contains only skill instructions. It has no AI model, script, hook or server, and it does not collect, store or send any data itself.

- Images, 3D models and sounds come from tools you already have, such as your own image generator or Roblox Studio. What you ask for goes to those tools, under their own terms and privacy policies.
- A saved art style is a file in your own project, in a `styles` folder.

Questions or security concerns: open an issue at https://github.com/RidTheWann/RGblox/issues

## License

[MIT](LICENSE)
