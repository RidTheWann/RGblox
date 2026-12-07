# ADR-022: Icon palette in `gui_build mode=icons`

- Status: accepted
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) "deep audit remediation" directive of 2026-12-07 (P0: the
  game's palette must reach the icon atlas through a typed, validated, backward-compatible contract, from the
  project's style spec, with per-icon overrides; malformed values refused; nothing silently ignored; the manifest
  records what was used; palette changes invalidate the upload only when the image changes).
- Amends: ADR-013 (icon atlas), ADR-019 (render finish), ADR-020 (style spec)
- Related: `src/core/icon-palette.ts`, `src/core/icon-atlas.ts`, `src/tools/gui-icons.ts`, `tests/icon-palette.test.ts`

## Context

`renderIconAtlas` has taken `ink` (system icons, and every icon in silhouette and duotone) and per-icon `colors`
(the four roles `base`, `accent`, `shade`, `light`) since ADR-013, but `gui_build mode=icons` passed neither: every
atlas a project rendered used the white ink and the icons' built-in colours, whatever the game's theme. The style
spec of ADR-020 (`assets/ui/style.json`) had no place for icon colours, so a palette chosen once could not reach the
icons in later sessions. Nothing validated the values either: `renderIconAtlas` read any string as hex (`"white"`
became black) and dropped colours for unknown icons or roles without a word.

Which colours a finish reads is not uniform, so "apply the palette" needs exact rules. From the renderers:

- silhouette and duotone draw every icon from the ink alone (duotone takes two tones of it);
- a system icon takes one colour, `base` when set, else the ink; the 3d, outlined, chunky and sticker rims still
  pick dark or white from the ink's luminance;
- content icons read the roles of their layers (the 3d finish leaves out shading layers), and in the render finish
  whichever roles their hand-built model's materials use. Some model parts keep fixed colours whatever the palette:
  the sword's grip, the chest's dark band, the cart's rubber, the rocket's steel, the gamepad's sticks, the car's hubs
  and lamps, the wheel's gold and bulbs, the bomb's rope.

## Options

1. Pass `ink` and `colors` straight through as tool arguments only. The palette would live in the conversation and
   be lost in the next session; a re-render without them would silently drop it.
2. Arguments, plus the style spec as the project's durable source, plus the manifest as a record of the last render,
   with per-field precedence and strict validation; report values that cannot change the image.
3. Derive icon colours from the `gui_build` theme palette automatically. Recolours hand-picked icon colours behind
   the owner's back and cannot express per-icon choices; rejected.

## Decision

Option 2.

- `gui_build mode=icons` takes `icon_ink` (`#RRGGBB` or `#RGB`) and `icon_colors` (`{ icon: { role: hex } }`).
  `assets/ui/style.json` may hold `icon_palette: { ink?, colors? }` in the same shape.
- Each field (ink, colors) comes from the argument, else the style spec, else the palette the manifest recorded,
  else the default (white ink, built-in colours). `icon_colors` replaces the per-icon colours as a whole; `{}`
  clears them. Arguments are a one-render override: the manifest records them, and the style spec wins again on the
  next render without arguments. The response says where each field came from (`palette.source`).
- Everything is checked before anything renders or is written: hex syntax, icon names (with a suggestion), role
  names, unknown palette fields, and the style spec itself (not JSON, not an object, a bad `icon_palette`). A broken
  style spec is an error even when arguments are given: the spec is fixed, not bypassed. `renderIconAtlas` applies the
  same checks, so other callers cannot pass garbage either.
- Values are normalised to upper-case `#RRGGBB` and sorted (icons by name, roles in role order), so equal palettes
  write equal manifests. The manifest records `palette: { ink, colors? }`; manifests without it (written before this
  ADR) read as the default palette, which is what they were rendered with. A malformed recorded palette makes the
  manifest invalid, with the reason.
- A palette value that cannot change this render is reported in `palette_notes` (role unused by that icon in that
  finish, icon not in the set, ink unused by every icon in the set) and in the summary line; it is never dropped
  silently. Notes cover values set by this call or by the style spec.
- The upload follows the pixels, as before: a palette change that changes the image changes the manifest's
  `pixels` hash and drops the recorded upload; one that does not (an unused role, the same colour) keeps it.
- `icon_ink` or `icon_colors` together with `atlas_image` is refused: recording an upload renders nothing.

## Evidence

- `tests/icon-palette.test.ts` (14 tests): normalisation and every validation error; for all 37 content icons in the
  shaded and 3d finishes, and for eight render models, a role changes the cell's pixels exactly when the palette
  module says it is used (38, 41 and 67 role/icon pairs are unused in shaded, 3d and render, so the check
  discriminates); system icons recolour by `base` only; the ink changes a cell in every finish exactly where
  `iconUsesInk` says, with and without a `base` override; `gui_build` default, per-icon and ink renders checked on
  the PNG written to disk cell by cell; style spec, argument and manifest precedence including the style winning
  back after an argument render; upload kept on unchanged pixels and dropped on changed ones; malformed arguments
  and style specs write nothing; manifests without `palette` keep their upload.
- Default output is unchanged: rendering every finish at 64 and 128 px (render at 64) with the sources of the
  previous commit and with this change gives identical PNG bytes, pixel hashes and SVGs in all 17 cases.
- Mutation check: removing the `atlas_image` refusal, the system-icon `base` rule, the manifest palette check, the
  renderer's colour check, or swapping style and manifest precedence each fails at least one test. Excluding shading
  layers in the render finish's extrusion path is not observable today, because all 37 content icons have models.

No Studio run is involved: the palette changes the PNG RGBLOX writes, and the upload path is unchanged.

## Consequences

- Projects can keep icon colours in `assets/ui/style.json` and get them in every session; the `game-ui-pipeline`
  skill writes `icon_palette` there with the rest of the look.
- An atlas rendered with a new palette needs a new upload when its pixels change; the dry run says so before
  anything is written (`plan.upload`, `plan.dropped_image`).
- The SVGs written beside the atlas use the same per-icon colours and ink (they have no finish), so in the
  silhouette and duotone finishes they keep colours the atlas ignores.
- Fixed-colour model parts in the render finish stay as modelled; recolouring them would need new roles.
