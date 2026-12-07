# ADR-019: Offline 3D icon renderer (the `render` icon finish)

- Status: accepted (the default finish stays `3d` until the owner has seen `render`)
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) requests of 2026-12-07: "continue route 1 for ForgeGUI icons",
  then "use C, start right away" (C: a hand-built 3D model for every content icon, and the 2D drawing extruded for every
  other icon). The owner opted out of further questions for this work.
- Amends: ADR-013 (a ninth icon finish; the icon set, the atlas format and the upload flow are unchanged)
- Related: `docs/research/2026-12-07-forgegui-icons.md` (route 1, phases A-C, the target bands)

## Context

The research snapshot measured eight ForgeGUI item cut-outs against RGblox's icon finishes. ForgeGUI's items are 3D
renders: a three-quarter camera, soft studio light from the top left, continuous shading with occlusion in creases,
textured materials and no outline. RGblox's `3d` finish matched their proportions but not their look: a navy outline
(outer ring at 0.21 of the interior's luminance against ForgeGUI's 0.91), cel steps, glints, a front view and crisp
edges (1.08 px of anti-aliasing against 1.63). No ForgeGUI pixels can be reproduced without ForgeGUI itself (its images
come from hosted models with no seed), so route 1 aims at the look within the measured bands, offline and
deterministic, with RGblox's own subjects.

Constraints: no new runtime dependency (the bundle may hold only `@modelcontextprotocol/sdk` and `zod`), no network,
deterministic output (the atlas keeps an upload while its pixels stay the same), no copied code or artwork, and a
PNG that the existing atlas, manifest and upload flow take as they are.

## Options

1. More 2D shading inside the current rasterizer (phase B's "quick wins": no outline, continuous shading, softer
   edges). Cheap, but still a front view of flat shapes: no camera, no occlusion, no materials.
2. A triangle rasterizer with a z-buffer. Needs a mesh for every icon and a mesher for smooth shapes; smooth bevels,
   blends and lathed profiles cost many triangles, and edges need their own anti-aliasing.
3. Signed-distance solids rendered by sphere tracing (chosen). Bevels, blends, lathes, sweeps and cuts are a few lines
   each; shadows and occlusion come from the same distance function; anti-aliasing only resamples edge pixels.
4. Live `ViewportFrame` icons in Studio (route 2). A real engine render, but no PNG for passes, badges or the game
   icon, a frame cost per viewport, and every check needs Studio.
5. ForgeGUI on the owner's account (route 3). The only literal 1:1, but paid, networked and not reproducible; it stays
   an optional workflow (research phase D).

Subjects, within option 3: (A) extrude every 2D drawing, (B) model only some icons, (C) a hand-built model for each of
the 37 content icons and the drawing extruded for everything else. The owner chose C.

## Decision

- `src/core/sdf3.ts`: a small vocabulary of signed-distance solids written for RGblox from textbook geometry: 2D shapes
  (circle, rounded rectangle, segment, polygon by winding number, union, cut, intersection, offset, move, turn), 3D
  primitives (sphere, rounded box, ellipsoid, cylinder, torus, capsule, convex hull of planes), lathe, extrusion with
  rounded edges, sweep of a section along an outline, union, smooth blend, cut, intersection, inflate, shell, polar
  repetition, mirrors, turns, materials by part or by position. Distances are exact or a lower bound, and every solid
  carries bounds that unions use to skip far parts.
- `src/core/icon-render.ts`: an orthographic three-quarter camera (25 degrees round, 20 above, per-model overrides),
  sphere tracing at 0.9 of the distance, a studio rig fixed to the camera (warm key from the upper left with soft
  shadows, cool fill, rim, sky and floor ambient with five-sample occlusion), GGX highlights with Schlick's Fresnel
  (damped on dielectrics), reflections of a procedural studio (sky, floor, the key's softbox, a reflector card behind
  the camera), clear coat, emission, value-noise textures (grain, brushed, wood, flecks, stripes), a filmic tone curve
  and sRGB output. The subject is framed by a hit-test pre-pass so its long side fills 76 % of the cell, centred, and
  pixels at silhouettes, material seams and depth steps are resampled 4 x 4 under a tent filter. Nothing is outlined
  and nothing is drawn outside the subject.
- `src/core/icon-models.ts`: 37 hand-built models in the icons' own palettes, so colour overrides recolour them; every
  other icon is its drawing extruded with a rounded bevel, knocks cut through, seen a little from below. System icons
  render under the same rig in equal-luminance greys, so a white ink stays grey and `ImageColor3` tints it.
- `src/core/icon-look.ts`: the research script's measurements as RGblox code, so tests hold the finish to the bands.
- The finish is `render`, appended to `ICON_FINISHES`; `gui_build mode: "icons"` takes it like any other finish.
  `3d` stays the default until the owner decides.

## Evidence

- `tests/icon-render.test.ts` (33 tests): exact distances of the primitives and transforms, bounds that hold every
  inside point, framing at 76 % for any placement and size, light from the upper left with no dark rim, 1.4-1.8 px of
  edge anti-aliasing at 512, identical pixels on every run, see-through holes, materials, textures, tintable greys,
  a model for every content icon and none for system icons, colour overrides, open knocks in extrusions, and the whole
  content set inside the look bands at 96 px (each model framed, centred, no halo, outer ring at most 1.3, dark ring at
  most 20 %; set medians: luminance spread 0.11-0.18, outer ring 0.6-1.2, highlights in the upper half). The band test
  fails with the reflector card, the lighter floor, the damped Fresnel and the softer rim taken out (coin outer ring
  1.51).
- `tests/gui-design.test.ts`: `render` cells are the renderer's pixels, colour overrides reach the model, and every
  icon keeps a transparent gutter in every finish and cell size, `render` included.
- Measured at 512 px on the research snapshot's ten icons (coin, gem, sword, potion, chest, heart, trophy, key,
  shield, bag), median with the range:

| Metric | ForgeGUI items (8) | RGblox `3d` (10) | RGblox `render` (10) |
| --- | --- | --- | --- |
| Long side, % of canvas | 75.8 (71.9-85.0) | 74.5 (71.3-80.7) | 76.2 (76.0-76.2) |
| Edge anti-aliasing, px | 1.63 (1.57-1.80) | 1.08 (0.81-1.25) | 1.71 (1.63-1.88) |
| Alpha more than 6 px outside the shape, % | 0 | 0 | 0 |
| Outer 2 px ring / interior luminance | 0.91 (0.64-1.20) | 0.21 (0.19-0.28) | 0.94 (0.77-1.10) |
| Share of the outer ring that is dark | 0.12 (0-0.16) | 1.00 | 0 (0-0.06) |
| Mean saturation | 0.24 (0.02-0.57) | 0.63 (0.39-0.69) | 0.58 (0.31-0.86) |
| Luminance spread (std) | 0.14 (0.11-0.18) | 0.24 (0.20-0.31) | 0.13 (0.10-0.23) |
| Specular highlight pixels, share | under 0.01 in every sample | 0.05 (0.04-0.14) | 0.0006 (0-0.35) |

  Outside the bands: the sword's thin diagonal blade (1.88 px of edge), and the potion, whose pale glass counts as
  "specular" (0.35; the metric takes any near-white pixel). Saturation follows the subjects (coins and potions against
  stone and metal), as the snapshot warned. Update: ADR-024 reworks both models (the potion's glass is tinted, under
  0.001 near-white; the sword has its drawing's proportions and direction) and shows that the sword's edge figure
  comes from its 45-degree angle, not from softer edges.
- Speed on the 4-core authoring container: all 64 icons in 4.3 s at 64 px, 8.2 s at 96, 13.4 s at 128 (the `3d`
  finish: under 1 s); the 128 px sheet is 468 KB (the `3d` sheet: 406 KB).

## Consequences

- `render` reaches ForgeGUI's look family, not its pixels, and its subjects are RGblox's 37 modelled objects; every
  other icon is an extruded drawing. Drawing new subjects from `model_build` blueprints (research phase C's other
  input) is future work.
- A `render` atlas takes seconds, and the `mode: "icons"` dry run renders the sheet too. The skill reference says so.
- Changing a content icon's drawing does not change its model: the test that pairs every content icon with a model
  catches new icons, not drift between a drawing and its model.
- How `render` icons read in Studio at phone size is unverified until VERIFY step 15 covers it.
- The published formulas the renderer follows (GGX, Schlick's Fresnel, a filmic tone-curve fit, the polynomial smooth
  minimum, value noise) are reimplemented from their descriptions and credited in `THIRD_PARTY_NOTICES.md`.
