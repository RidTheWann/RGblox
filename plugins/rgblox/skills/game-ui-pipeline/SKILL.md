---
name: game-ui-pipeline
description: End-to-end pipeline for a game's whole interface - read the project, turn reference images into a persistent style spec, plan every asset (RGblox's free offline icon atlas, native panels, particle textures and UI sounds first; paid generators only after the owner approves the plan and its cost), keep an asset registry, build the screens natively with `gui_build` (HUD, shop, inventory, upgrades, settings, notifications, loading, menus), add motion, check phone, tablet and desktop layouts, compare real screenshots with the reference, and report each item as Generated, Imported, Implemented, Tested or Verified. Use when the user wants a complete, consistent HUD and GUI system, a UI built from reference images or a style guide (load it before asking for images that did not arrive), or game UI assets planned, generated and wired in together. Not for one screen or a quick GUI fix (`rgblox:ui`), Creator Store and Studio generation details (`rgblox:assets`), 3D models (`rgblox:modeling-3d`), or gameplay logic.
allowed-tools: mcp__plugin_rgblox_rgblox__gui_build mcp__plugin_rgblox_rgblox__project_inspect mcp__plugin_rgblox_rgblox__project_validate mcp__plugin_rgblox_rgblox__studio_diff mcp__plugin_rgblox_rgblox__rgblox_status Read Glob
---

# Game interface pipeline: assets, HUD and GUI

The goal is one coherent, reusable and working interface system, not a pile of attractive images. Work in the phases
below, in order. Each phase ends with something written down (a brief, a spec, a registry entry, a QA result, a
screenshot), so the next session can pick up without guessing. Screen-level detail lives in `rgblox:ui`; load it when
you reach phase 4.

## Hard rules

- Never overwrite or rebuild a working system. Read what exists first; extend it, or write new screens next to it,
  and let `studio_diff` show every change before a push.
- When the owner gives a reference, follow it. Do not invent an unrelated style.
- Never build the interface as one flattened image. Screens are native GUI objects from `gui_build`; images are only
  icons, frames, buttons and backgrounds, each its own asset.
- Before the first call to any generator, read its live tool schema from your tool list and use only the parameters
  it lists. Never guess a parameter, a size or a style preset.
- Present the asset plan (what, how many, which tool, the expected cost or quota) before generating anything. Paid
  generation waits for the owner's approval of that spend, in handoff too: handing over Studio approvals does not
  hand over money. Studio's quota-metered tools follow `rgblox:assets`.
- Record each approval in the registry (who, when, which plan items, the cost). It covers exactly those items: a
  retry, an extra variation, another size or one more asset is new spend and needs its own approval.
- Never regenerate an asset the registry marks verified. Reuse it.
- Uploads are the owner's call: they are permanent. The owner uploads and gives you the ids to record.
- No emoji or text glyphs in any GUI text or name (`rgblox:ui`).
- A status rises only when its evidence is recorded, and any change to the item drops it back
  (`references/registry-and-report.md`). Verified needs the owner's own acceptance: never set it yourself, whatever
  your checks and screenshots show. A generator's run log or "verification" entry is what its caller reported, not
  something the generator checked: it is never evidence.
- Never call an untested feature complete, and never claim visual fidelity without comparing real screenshots.

## Phase 0: read the project (no writes)

1. `rgblox_status` and `project_inspect`: the mode (native, Script Sync, Rojo), where GUI and client scripts live.
2. Find the interface that exists: `gui_build` `mode: "inspect"` on each GUI `.model.json`, and a search of the client
   scripts for `ScreenGui`, controllers and the `RemoteEvent`s the UI listens to.
3. Read `assets/ui/style.json` and `assets/ui/registry.json` if they exist (`references/registry-and-report.md`).
4. Write a short brief for the owner: genre; platforms and input (touch, mouse and keyboard, gamepad); screens that
   exist and work (leave them alone); screens needed; for each screen, the data it shows and where that data comes
   from (server state, never client guesses). Ask only what the project cannot tell you.

Done when the owner has the brief and nothing was written.

## Phase 1: reference and style spec

- With reference images: look at them closely and write `assets/ui/style.json`: the `gui_build` theme object
  (`base`, `style`, `palette_from` with one to three colours taken from the reference, `mode`, `tokens`), the icon
  finish that matches (`render` for lit 3D objects with no outline, `3d` for thick icons with a navy outline, `chunky`
  for outlined packs with a hard shadow; the others in `${CLAUDE_PLUGIN_ROOT}/skills/ui/references/icons.md`),
  `icon_palette` when the reference's icons have their own colours (per-icon roles, read by `gui_build` itself),
  corner radius, stroke weight, shadow, light direction, the display and body fonts, the motion feel, and a short
  list of what the reference avoids. Register each reference image in the registry as kind `reference`.
- Without a reference: ask for one, or for one to three of the game's colours and the genre; propose one theme from
  `gui_build` `mode: "presets"` and record it the same way.
- The spec is the single source of the look. Every screen and asset reuses it as it is; change it only when the
  owner asks, and note why in the spec.

Done when `assets/ui/style.json` is written, every reference is registered, and a `gui_build` dry run of one screen
with the spec's theme is grade A with no errors.

## Phase 2: asset plan, then generation

1. List every asset the screens need, by category: icons, panel and button frames, backgrounds, particle textures,
   UI sounds, music. Skip what the registry already holds as verified.
2. Prefer RGblox's own sources: free, offline and the same every time.
   - Icons: the atlas (`gui_build` `mode: "icons"` in the `pack` finish, the spec's `icon_palette`; the 64 core icons, or the
     names in `icons` for extended ones such as `apple` or `castle`,
     transparent cells). Dry run first: its `plan` gives the sheet size and whether the recorded upload stays
     (`upload: "kept"`) or would be dropped (`dropped_image`: the owner uploads again), and `palette_notes` lists
     colours that change nothing. A write reuses cells rendered before (`cells_reused`; cache in
     `.rgblox/cache/icons`) and answers `unchanged: true` when nothing changed. `render` is the slowest finish:
     render once per spec change, not once per screen.
   - Panels, buttons, bars, slots, toasts: drawn natively by the theme and style; no image needed.
   - Particle textures: `vfx_build` `mode: "textures"`. UI sounds and music: `sfx_build` (`rgblox:sfx`).
3. Anything else comes from a generator: Studio's (`generate_texture`, `generate_material`, ...; quota and
   moderation, see `rgblox:assets`) or a paid service the owner has. Present the plan with its cost or quota; a paid
   one waits for the owner's approval, recorded in the registry. Then:
   - one asset per call, never a whole screen;
   - pick the type its schema offers for what the asset is:
     - one isolated element (icon, button, bar, frame, slot): a transparent cut-out type, with the whole element
       inside the frame and a small empty margin;
     - a background, wallpaper, card, portrait cropped at an edge or a tiling texture: an opaque type (a widescreen
       scene, a texture). A cut-out type fails its transparency check on these or returns transparent corners;
     - a square icon on a painted background: the square icon type;
   - write the prompt yourself: a generator draws a raw prompt as it is unless you call its enhance tool first.
     Name one subject ("A single ..., centered" for an icon), make vague materials concrete ("warm parchment
     texture", "polished gold"), and add nothing the plan item and the spec do not ask for;
   - GUI words are native labels, so end every prompt with "no text" (image models otherwise draw stray letters).
     Only when the owner wants words inside the image (a logo, a title card), drop "no text", write the words out and
     their treatment: "Text: <WORDS>. Font: <the spec's display font>, white fill, thick black stroke", unless the
     spec says otherwise;
   - when the generator keeps saved styles, create one once from `style.json` and the registered references, record
     its id and version in `style.json` (`generator_styles`), and pass both with every call. Revise it into a new
     version only when the spec changes, never a one-off brief (some generators refuse an inline brief without a saved
     style). A game-style or genre parameter belongs in the generation call; enhance tools ignore it;
   - pass the registered reference image with every call when the schema has a parameter for it, within its limits
     (ForgeGUI, 2026-12-17: content and style references at most 6 together); if it has none, describe the look from
     the spec, and say so. Read the reply: style images can go unapplied for some types (cut-outs, textures,
     clothing); when the reply says so or names no image channel, report that only the style's text was used;
   - give each plan item its own request id and record it with the job id. Reuse an id only to resend the same call
     after a timeout (the generator then returns the first result and charges once); another attempt is new spend,
     with a new approval and a new id;
   - stop and report when a call fails or comes back unknown; do not retry in a loop, and do not retry a paid call
     without a new approval. Out of credits is final for that call. A job whose outcome is unknown is checked by its
     job id, never generated again.

Done when every planned asset is made by RGblox, generated within a recorded approval, or listed as waiting for the
owner (an approval or an upload), and nothing was generated outside the approved plan.

## Phase 3: process and register

- Check every image before it is used: real transparency (no baked checkerboard, matte or halo), trimmed to its
  content with the padding the spec sets, colours inside the spec's palette (no stray hues), no stray letters or
  text unless the plan item asked for words, one sprite per file
  (RGblox has no sprite-slicing tool: use the image tools the session has, or ask the owner, and say which), and for
  frames and buttons that stretch, nine-slice data (`sliceCenter` in pixels and `sliceScale`;
  `${CLAUDE_PLUGIN_ROOT}/skills/ui/references/nine-slice-and-qa.md`).
- Record each asset in `assets/ui/registry.json` with its source, file, hash, size, nine-slice data, status and, once
  the owner has uploaded it, its asset id (`references/registry-and-report.md`). Name it after its plan item, not
  the generator's label (generators label from the first words of the prompt). The icon atlas keeps its own
  manifest (`assets/ui/icons/icons.json`); the registry points to it.

Done when every image a screen will use passed these checks and has a registry entry (Generated, or Imported once
the owner gives its id).

## Phase 4: native screens with `gui_build`

Load `rgblox:ui`. Build every screen with the spec's theme object, the game's own words and data, and icons by name:

| Screen | Build with |
| --- | --- |
| HUD | `template: "hud"` or `"combat-hud"` |
| Shop | `"shop"` (and `"gacha-summon"`, `"battle-pass"` where the game has them) |
| Inventory | `"inventory"` or `"character-loadout"` |
| Upgrades | no upgrade template: a custom `blueprint`, or `"rebirth"` for resets |
| Settings | `"settings"` |
| Notifications | `toast` nodes, shown and hidden by a client script on server events |
| Loading | no loading template: a custom `blueprint` with a `bar` and a `label` |
| Menus | `"main-menu"`, `"pause"`, `"results"`, `"codes"`, `"daily-reward"`, `"quest-log"`, `"leaderboard"`, `"dialog"` |

- For an interface that needs one component set across screens, phone and desktop layouts, light and dark modes or
  a second theme, write a design document instead and compile it with `gui_build` `mode: "design"`. Start from the
  shipped library and demos (`assets/design/`), and follow `references/design-documents.md`. The spec's theme and
  colours become the document's modes and variables.
- Dry run first (`write: false`). Write only screens that are new or that the owner asked to replace, each to its own
  `output`.
- The UI shows server state and sends requests; purchases, rewards and upgrades are checked on the server.
- Modals: with `emit_controller: true` every panel straight under its screen that holds a `CloseButton` is a modal.
  The controller adds a backdrop that takes clicks and taps, closes only the topmost modal on Escape or ButtonB, keeps
  gamepad focus inside it and hands it back on close. Give each modal screen a `DisplayOrder` above the HUD's
  (`blueprint: { "displayOrder": 10 }` beside the `template`) and add no second blocker. For a panel `gui_build` did
  not make, use the helper in `references/registry-and-report.md`. Test modals in play (phase 6).

Done when each new screen is written to its own `output` with a dry run at grade A and no errors at phone, tablet
and desktop, `verify_static` passed on its scripts, and the registry lists it as Implemented with that evidence.

## Phase 5: motion

- `emit_controller: true` gives hover feedback, fades, gamepad selection and closing. Keep feedback short and
  consistent with the spec's motion feel; reuse one set of timings everywhere.
- Extra motion is hand-written `--!strict` Luau; check it with `verify_static` and never animate layout properties
  that QA relies on (sizes held by constraints).

Done when every motion script passes `verify_static` and uses the spec's timings.

## Phase 6: responsive checks

- Every dry run's QA covers phone (844 x 390), tablet (1024 x 768) and desktop (1920 x 1080). Require grade A, no
  errors, phone touch targets of at least 28 px, no `unsafe-top-bar`, and text and aspect constraints in place.
- Then in Studio, once the screens are pushed: the device emulator at a 16:9 screen, a second ratio (4:3 tablet) and
  a phone. For each screen check text (readable, not cut), icons (sharp, right cell), safe area, touch targets, clipping,
  overlap between screens and the HUD, and hitboxes (the clickable area matches what is drawn). A `verify_playtest`
  scenario can capture screenshots and click through (`rgblox:playtest-qa`): include one that opens each modal and
  clicks where a HUD button sits behind it.
- Playtests need Studio on the owner's machine. Where Studio is not connected, write the scenarios and the checklist
  for the owner and keep the screens Implemented; a headless Lune spec run by `verify_static` makes an item Tested
  (Lune, headless), not Tested in Studio.

Done when every screen's dry-run QA passes and each modal screen has a passing playtest scenario, or the owner has the
scenarios and the checklist to run.

## Phase 7: visual fidelity

Put each real screenshot beside the reference. List the differences (palette, outline weight, corner radius, icon
finish, spacing, type, shadows), fix them in the spec or the theme rather than screen by screen, rebuild, and capture
again. Only a screenshot comparison supports a claim that a screen matches the reference.

Done when each screen with a reference has a real screenshot beside it and every listed difference is fixed or left
as it is by the owner's choice. Without screenshots this phase is not done, and the report says so.

## Phase 8: delivery

Report every asset and screen with one status and its evidence, using the table in
`references/registry-and-report.md`: Generated, Imported, Implemented, Tested, Verified. Say what remains unverified,
what the owner must do (uploads, pushes, playtests, acceptance), and what was spent against which approval. An item
without its evidence keeps the lower status; Verified items name the owner's acceptance.

Done when the registry and the report agree, item by item.
