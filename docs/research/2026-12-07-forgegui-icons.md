# Research snapshot, 2026-12-07: how ForgeGUI generates icons, and what "1:1" would take

At the owner's request: "analyse in depth how ForgeGUI generates icons, so that RGblox's generated icons can later
look 1:1 like ForgeGUI's". This is analysis only: no RGblox code changed. Nothing was copied from ForgeGUI: no code,
prompts or artwork. Its showcase images were measured, not committed. RGblox reimplements ideas only
(`THIRD_PARTY_NOTICES.md` already lists ForgeGUI's generation tools as prior art, method only).

## How it was read

- Public sources only: no sign-up, no login, no call to ForgeGUI's API. `forgegui.com` and `devforum.roblox.com` did
  not resolve from the sandbox, so anything from them below is a search summary and says so.
- ForgeGUI's MCP contract: a dump of its production tool list (41 tools) committed in a public game repository [T],
  and a public Claude Code plugin that appears to be ForgeGUI's own (v1.9.7) [P]. Its source contract lives in a
  private repository that returns 404.
- Showcase images: a public front-end demo wired to ForgeGUI's production backend [D], commit `d43f106`. Which images
  are ForgeGUI output is not stated there; the item cut-outs below are labelled as generated assets on that page.
- Measurements: a research script (kept out of the repository) over the 8 showcase item cut-outs at 512 x 512 and
  over 10 RGblox content icons rendered at 512 x 512 in each finish.
- Labels: **confirmed** (stated in a source read), **likely**, **inferred** (deduced here).

## Short answer

1. ForgeGUI icons come from hosted image models driven by a prompt. Its marketing names Google's "Nano Banana" and
   OpenAI's "GPT Image V2"; its 16:9 outputs measure 1376 x 768, the 1K size of Google's Gemini 3 image models
   (likely). There is no model selector.
2. The look comes from the model and the prompt. ForgeGUI's API has no parameter for seed, size, outline, shadow,
   padding, palette or light, and its only image steps besides generation are separate tools: background removal,
   sheet splitting, colour-key or luminance alpha, and resizing (confirmed). It has a "prompt pipeline" with icon and
   thumbnail modes, exposed as `enhance_prompt` (confirmed); that every generation runs through it is inferred, and
   its templates are not public.
3. There is no seed, so ForgeGUI cannot reproduce its own output pixel for pixel; its own plugin says "visual
   consistency still requires inspection" (confirmed). "1:1" can therefore only mean one of two things: using
   ForgeGUI itself, or matching its look within measured bands.
4. RGblox's icons already match ForgeGUI's proportions (long side 74.5 % of the canvas against 75.8 %) and its clean
   cut-outs with no baked shadow. They differ in outline (a thick navy ring against none), shading (two soft cel steps
   against continuous render shading), highlights (large glints and sparkles against tiny specular spots), camera (a
   front view with relief against a three-quarter view), materials (flat colour against textures), resolution (128 px
   cells against 1024 px sources) and above all in range: 37 fixed content drawings against any prompt.

## How ForgeGUI makes an icon

| Step | What happens | Confidence | Source |
| --- | --- | --- | --- |
| 1. Request | One call: a prompt (up to 4,000 characters) and a family. Icon families: `icon_gfx` (square game icon on a painted background), `gui_icon` and `mixed` (one element cut out on transparency), `roblox_badge`, `roblox_gamepass`, `profile_icon`, `pixel_item`. Optional: a `game_style` route (`roblox` by default, `general`, `fortnite`, `minecraft`), up to 8 reference images, a pinned style identity, `count` 1-6 | confirmed | [T], [P-SKILL] |
| 2. Prompt stage | The style identity (a brief of up to 8,000 characters plus up to 4 images, versioned) is pinned to the job; the prompt most likely runs through the same pipeline `enhance_prompt` exposes | confirmed (pinning), inferred (pipeline) | [T], [P-STYLE] |
| 3. Model | A hosted image model; marketing lists Nano Banana, GPT Image V2 "and 10s of more models" | likely | [D], [G3] |
| 4. Cut-out check | `mixed` gets an automatic transparency check; a failure is refunded. Edges look matted (about 1.6 px of anti-aliasing at 512) | confirmed (check), inferred (matting) | [T], measured |
| 5. Storage | PNG in public storage, addressed as `mcp-artifact:<job>:<i>` | confirmed | [T], [HUD] |
| 6. Optional steps | `remove_background`; `auto_separate` (splits a sheet); `asset_prepare` (colour-key or luminance alpha, resize by contain, cover or stretch up to 4,096 px); `artifact_publish` (one PNG to a Roblox Image asset) | confirmed | [T], [P-PREP] |
| 7. Not there | No padding normalisation, outline, shadow, nine-slice or atlas step | confirmed | [T], [P#7] |

Sizes are not part of the contract (confirmed). Seen: square icons most likely 1024 x 1024, kept as the high-resolution
source and uploaded at 512 x 512 by one project [SN-dash] (likely); GUI canvases about 1,400-1,520 px wide (inferred).
Roblox keeps uploads at no more than 1,024 px on the long side, and its experience icons are 512 x 512 [RBX].

How a set stays consistent (confirmed): a pinned style identity; one call that returns a sheet of eight on a 4 x 2
grid, or `count` variations; edits that take an approved icon as reference. ForgeGUI's plugin adds checks of its own:
a hue check whose fix rotates off-palette pixels to the nearest palette hue, and never mixing framed and bare icons in
one row [P-GUI]. In Roblox, that plugin gives an icon depth with a sibling copy of the art: ink-coloured, 40 %
opaque, 3-5 px lower, one `ZIndex` below, no blur [P-GUI].

Known flaws (confirmed in [P-GUI], [P-SKILL]): hues nobody asked for in 3-21 % of a sheet's opaque pixels; ornate
gold rims on default panels; sheets that come back as one image; about half of a burst of 26 jobs ending as
`outcome_unknown`; a rate limit after about 60 calls a day. Generation is credit-metered (one icon request needed
1,600 credits [HUD]).

## The look, measured

The 8 item cut-outs from ForgeGUI's showcase [D] (`collage-02` to `collage-09`: a robot walker, an Uzi, a katana, an
arena diorama, a spiked gate, a cabin, a slender alien, a boulder) against RGblox's coin, gem, sword, potion, chest,
heart, trophy, key, shield and bag at 512 x 512. Median, with the range in brackets.

| Metric | ForgeGUI items (8) | RGblox `3d` (10) | RGblox `chunky` (10) | RGblox `flat` (10) |
| --- | --- | --- | --- | --- |
| Long side, % of canvas | 75.8 (71.9-85.0) | 74.5 (71.3-80.7) | 74.1 (69.1-80.9) | 66.8 (63.1-72.3) |
| Opaque area, % of canvas | 28.6 (3.8-43.0) | 33.4 (25.0-45.9) | 33.0 (23.9-45.5) | 24.5 (12.3-37.4) |
| Edge anti-aliasing, px | 1.63 (1.57-1.80) | 1.08 (0.81-1.25) | 1.02 (0.91-1.14) | 1.08 (0.78-1.33) |
| Alpha more than 6 px outside the shape, % | 0 | 0 | 0 | 0 |
| Outer 2 px ring / interior luminance | 0.91 (0.64-1.20) | 0.21 (0.19-0.28) | 0.26 (0.20-0.36) | 0.97 (0.87-1.02) |
| Share of the outer ring that is dark | 0.12 (0-0.16) | 1.00 | 1.00 | 0 |
| Mean saturation | 0.24 (0.02-0.57) | 0.63 (0.39-0.69) | 0.58 (0.35-0.66) | 0.69 (0.36-0.77) |
| Luminance spread (std) | 0.14 (0.11-0.18) | 0.24 (0.20-0.31) | 0.23 (0.14-0.29) | 0.12 (0-0.16) |
| Specular highlight pixels, share | under 0.01 in every sample | 0.05 (0.04-0.14) | 0 | 0 |

Read with care: eight samples of unstated provenance; saturation follows the subject (stone and metal against coins
and potions); the light-direction estimate was confounded by surface colour and is left out. By eye: ForgeGUI's items
are semi-realistic or hand-painted 3D renders, props seen from 20-35 degrees above and weapons in profile or on a
45-degree diagonal, soft studio light from the top or top left, continuous shading with ambient occlusion in creases,
textured materials (rust, worn paint, wood, moss, stone), no outline. Its other looks, one sample each: the `icon_gfx`
game icon is full bleed (subject about 85-90 % of the frame) on a painted background with a strong vignette (corner
luminance about 0.48 of the centre) in the subject's own hues; its "cartoony high-CTR" thumbnail has saturated
primaries and a thin white sticker stroke (about 1 px at 512) with a 1 px dark inner edge. A thick dark outline shows
up only where a user's prompt asked for one (likely, [SN-brand], [ZB]).

## RGblox's icon pipeline today (ADR-013)

- 64 drawings of its own (27 system, 37 content) on a 24-unit grid with a live area from 2 to 22; each is a stack of
  layers with roles `base`, `accent`, `shade`, `light` and `knock` (`core/icons.ts`).
- Two renderers: native GuiObjects, at most 8 parts an icon (`core/icon-native.ts`), and an atlas rasterizer
  (`core/icon-atlas.ts`) with eight finishes (`3d` by default, `chunky`, `outlined`, `shaded`, `flat`, `sticker`,
  `silhouette`, `duotone`) in 64, 96 or 128 px cells on a sheet of at most 1,024 px, uploaded once with Studio's
  `upload_image` (guarded).
- The `3d` finish (`core/icon-3d.ts`): a height field from exact signed distances of the shapes, a key light from the
  top left in two soft cel steps with OKLCH tones (cooler shadows, warmer lights), a Blinn-Phong highlight
  (shininess 28), contact shade (3 px at 128), a bounce light from the bottom right, 6 px walls swept toward the top
  left, a 5 px navy outline (`#1A1A40`), and a crescent glint plus a four-point sparkle on content icons.
- Deterministic and offline: the same request gives the same bytes, with no network, credits or rate limits.

## Gap analysis

| Aspect | ForgeGUI | RGblox now | Gap | Closable by |
| --- | --- | --- | --- | --- |
| Subjects | Anything a prompt describes | 37 content drawings, 27 system | Fundamental | Route 3, or route 1 fed by `model_build` blueprints |
| Camera | Three-quarter view from above; weapons in profile or on a diagonal | Front view with relief, walls toward the top left | Large | Real 3D solids and a camera (route 1) |
| Outline | None on items; thin white stroke in the cartoony look | 5 px navy at 128 (about 20 px at 512) | Large, easy | A finish without outline; a stroke variant |
| Shading | Continuous, ambient occlusion, no bands | Two cel steps | Medium | Continuous light, hemispheric ambient, occlusion |
| Highlights | Tiny spots, at most 0.25 % of the object, upper part | Glint and sparkle, about 5 % | Medium, easy | Specular from the material; no glint in that finish |
| Materials | Rust, paint, wood, moss, stone, gems | Flat colour with OKLCH tones | Large | Material presets with procedural noise |
| Palette | Follows the subject | Saturated candy colours | Medium | Material colours; `core/palette.ts` for game colours |
| Edges | About 1.6 px of anti-aliasing at 512 | About 1.05 px | Small | Supersampling and a softer alpha edge |
| Shadow | None baked; a 40 % sibling copy in Roblox | None in `3d`; hard drop in `chunky`; soft in `sticker` | Small | A sibling-shadow option in `gui_build` |
| Resolution | 1,024 px sources, 512 px uploads | 128 px cells at most | Medium | 256 and 512 px cells for the new finishes |
| Game icon (`icon_gfx`) | Painted background, vignette, subject's hues | None | Medium | A plate finish |
| Consistency | Style identity and references, no seed | Same bytes every time | RGblox ahead | Keep |
| Cost and failure | Credits, rate limits, `outcome_unknown` | Free, offline, always the same | RGblox ahead | Keep |

## Routes to "1:1"

1. **Offline 3D icon renderer in RGblox** (closest without a model). Turn each icon into 3D solids (extrusions with
   rounded bevels, lathed shapes for coins, bottles and cups), render them with a three-quarter camera, three-point
   studio light, ambient occlusion and material presets with procedural textures, with no outline. The same renderer
   could draw `model_build` blueprints (RGblox's 19 primitives), which widens the subjects from 37 to anything a
   blueprint describes. Deterministic, offline, measurable against the bands above. It reaches ForgeGUI's look family,
   never its exact pixels, and a hand-written blueprint is not a prompt.
2. **Live 3D icons in Studio**: `gui_build` shows a `model_build` model in a `ViewportFrame` with a three-quarter
   camera. A real render in the engine, no upload; but each viewport costs frame time, and it gives no PNG for badges,
   passes or the game icon.
3. **ForgeGUI itself**, through its own MCP server, on the user's own ForgeGUI account: the only literal 1:1, because
   the pixels are ForgeGUI's. RGblox would add what ForgeGUI lacks: fitting to the measured 76 %, an alpha check, the
   hue check, atlas packing, nine-slice data and the guarded upload. It is paid, needs the network (ForgeGUI's server,
   not RGblox's code, which keeps its no-network rule), and is not reproducible. ADR-008 already keeps imported art
   optional.

Recommendation: route 1 as RGblox's own path, route 3 as an optional, documented workflow for owners with a ForgeGUI
plan, and route 2 as a `gui_build` option for inventories. Each needs its own ADR before code.

## Plan (later, phase by phase)

| Phase | Work | Done when |
| --- | --- | --- |
| A. Measure | Bring the measurements into the repository as RGblox's own script (no new dependency), and "look tests" with the bands below. Ask the owner for 3 `icon_gfx` and 3 `mixed` outputs from fixed prompts, generated on the owner's account (kept out of git unless the owner allows), to close the open questions | The metrics run in CI over every finish |
| B. Quick wins | A `render` finish in the current pipeline: no outline, continuous shading, specular from the material instead of glints, softer edges, 256 and 512 px cells; a `cartoon` stroke variant; a `plate` finish for game icons, badges and passes; the sibling shadow in native icons | `render` falls inside the bands below for the 37 content icons |
| C. 3D renderer | Solids, camera, lights, occlusion, materials and textures; input from icon definitions with depth hints and from `model_build` blueprints | Side-by-side review with the owner's ForgeGUI samples; the bands hold |
| D. ForgeGUI bridge | A skill for owners who install ForgeGUI's plugin: generate there, then fit, check, pack and upload with RGblox | A recorded run on the owner's machine |
| E. Studio | Extend VERIFY step 15 to the new finishes | Owner's results table |

Target bands for `render`, from the measurements above (revisit after phase A): long side 72-85 % of the canvas,
centred horizontally; edge anti-aliasing 1.4-1.8 px at 512; no alpha more than 6 px outside the shape; outer ring at
0.6-1.2 of the interior's luminance with at most 16 % dark pixels (no outline); luminance spread 0.11-0.18; specular
pixels at most 0.25 % of the object, in its upper half; saturation set by the material, not raised globally.

## Open questions

1. The delivered size per family (`icon_gfx`, `mixed`, `gui_*`), and whether ForgeGUI upscales thumbnails.
2. Which model serves which family or plan, and whether `game_style` changes it.
3. The server-side prompt templates for icons and thumbnails, and the exact names of the web app's presets.
4. Whether cut-out alpha is native or matted.
5. Whether the 76 % fill is ForgeGUI's or the showcase designer's.
6. Default outline and shadow, with numbers, in the "cartoony high-CTR" mode.
7. How the web app's icon-set generator keeps a set consistent.
8. Credit cost per icon and how `count` multiplies it.

Closing 1, 4, 5 and 6 needs real outputs (phase A); 2, 3 and 7 may stay closed, since ForgeGUI does not publish them.

## Sources

ForgeGUI's MCP and plugin:

- [T] Production tool dump (41 tools): <https://github.com/KartikSakhuja02/CatchAnAlien/blob/HEAD/forgegui-diagnostics/tools.json>
- [P] Plugin that appears official, v1.9.7: <https://github.com/elwinhe/forgegui-plugins> (README, CHANGELOG,
  `plugins/forgegui-roblox-builder/.mcp.json`, and under `skills/forgegui-roblox-builder/`: [P-SKILL] `SKILL.md`,
  [P-GUI] `references/gui-art.md`, [P-STYLE] `references/style-identity.md`, [P-PREP]
  `references/preparation-installation.md`); issues [P#7] `/issues/7` and `/issues/15`
- [D] Front-end demo wired to ForgeGUI's production backend, commit `d43f106`:
  <https://github.com/doromiert-work/forgegui-demo> (`desktop/*.html`, `docs/index.md`, `assets/landing/*`)

Projects that used ForgeGUI:

- [SN] Sell Nukes: <https://github.com/Justice219/roblox-game-dev> (`assets/sellnukes-source/docs/brand.md`,
  `creator-dashboard.md`, `owner-requests.md`, `audio.md`)
- [HUD] <https://github.com/KartikSakhuja02/CatchAnAlien/blob/HEAD/StealAnAlien/HUD_V2_REPORT.md>
- [BC] <https://github.com/Gustavosigma/BrutalChess/blob/HEAD/dev/chars.py>
- [ZB] <https://github.com/ZenkiBald/Anime-Card-Roll/blob/HEAD/art/UI_KIT_PROMPTS.md> (a user's prompt pack; its
  images were made in Figma, so they are not ForgeGUI evidence)

Press, community and specifications:

- [GB] <https://gamesbeat.com/teen-founder-raises-3-2m-for-ai-game-development-startup-forgegui/> (search summary)
- [DF] <https://devforum.roblox.com/t/forgegui-high-ctr-roblox-game-icon-gfxs-thumbnails-more-using-ai/4599957>
  (search summary only)
- [G3] Gemini 3 image sizes: <https://github.com/lbjlaq/Antigravity-Manager/blob/HEAD/docs/gemini-3-image-guide.md>
- [OAI] <https://developers.openai.com/api/docs/guides/image-generation>
- [RBX] <https://create.roblox.com/docs/production/publishing/experience-icons>,
  <https://create.roblox.com/docs/production/publishing/badges>,
  <https://create.roblox.com/docs/production/monetization/passes>
