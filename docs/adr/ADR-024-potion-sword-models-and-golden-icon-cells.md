# ADR-024: Potion and sword models, golden icon cells and visual review

- Status: accepted
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) "deep audit remediation" directive of 2026-12-07 (P1 models:
  localized fixes for the potion, too bright and specular, and the sword, too thin with soft edges; automated visual
  regression; compare the 2D, `3d` and `render` finishes; a documented visual review).
- Amends: ADR-019 (render finish: two of its models), ADR-022 (the `render` potion's colour roles)
- Related: `src/core/icon-models.ts`, `tests/icon-render.test.ts`, `tests/icon-goldens.test.ts`,
  `tests/icon-goldens.ts`, `tests/fixtures/icon-goldens.json`, `scripts/icon-goldens.mjs`, `scripts/icon-review.mjs`

## Context

ADR-019 recorded two `render` models outside the measured bands: the potion, "whose pale glass counts as specular
(0.35)", and the sword's "thin diagonal blade (1.88 px of edge)". The audit asked for both to be fixed without
touching the other models, and for a regression check that would show any other icon changing.

Measured on the models as they were (96 px unless stated; the band test's size):

- Potion: 37 % of its pixels near-white (the references: under 1 % in every sample), 35 % with luminance above
  0.85 (set median 7 %), luminance spread 0.22 (band 0.11-0.18). Its upper half is glass in the icon's `light` colour
  (#D6BDFF), a mirror finish with a full clear coat, so the studio light washes it to white: a milky flask. The
  drawing it depicts is a purple body, a darker neck in `shade` and one small `light` highlight.
- Sword: silhouette fill (solid share of the square on its long side) 0.232 against its drawing's 0.295, a fifth
  thinner, with the blade, guard, grip and pommel each narrower than the drawing draws them. The model also points
  the other way: its tip is to the upper left, while the drawing, and with it every other finish, has the tip to the
  upper right (principal axis -45 against +45 degrees).
- The sword's edge: 1.94 at 96 px, 1.88 at 512. The edge metric counts anti-aliased pixels per opaque boundary pixel,
  which depends on the edge's angle: the same bar under the same filter measures 1.05 level, 1.82 at 22.5 degrees and
  2.09 at 45 degrees at 96 px; at 512, level edges measure 1.01 to 1.85 (by where they fall on the pixel grid) and
  45-degree edges 1.99 to 2.02. The pickaxe, the other diagonal model, reads 1.99. The sword's edges are as soft as
  every other icon's; its number is its angle.

## Options

1. Change the renderer (a narrower filter on diagonals, less clear coat for every glossy material). Changes all 64
   icons for two models' problems, and the filter is already the one the references match on level edges. Rejected.
2. Change only the two models, keep every other cell byte-identical, and prove that with a fingerprint of every cell.
3. Change the edge metric to be angle-independent. The research bands were measured with the current metric; changing
   it would leave them uncomparable. Not done; the angle dependence is recorded and tested instead.

## Decision

Option 2.

- Potion: the glass takes the drawing's neck colour (`shade`), still a mirror finish with a full coat, and the liquid
  fills the flask to 0.3 of its radius above the centre (was 0.18). Same shape, same cork and liquid.
- Sword: the drawing's proportions (blade half-width 0.17 to 0.21 and a thicker spine, guard radius 0.085 to 0.12 with
  0.15 balls, grip radius 0.075 to 0.105, pommel 0.13 to 0.17, the hilt moved down to fit) and the drawing's direction
  (view yaw 28 to -28 and roll -45 to 45: tip to the upper right). Materials unchanged, the grip's fixed brown
  included.
- No anti-aliasing change for the sword: a test holds its edge to that of a plain bar at 45 degrees.
- Golden icon cells: `tests/fixtures/icon-goldens.json` holds the first 16 hex digits of sha256 over each icon's
  RGBA8 cell at 64 px with the default ink, for all 64 icons in all 9 finishes (576 cells). `tests/icon-goldens.test.ts`
  fails on any difference and names the cells. A change is accepted only after a person has looked at it:
  `node scripts/icon-review.mjs <icons> --before <older copy of packages/mcp-server>` draws the named icons in several
  finishes and sizes, before above after, on a grey and a dark tile; then `node scripts/icon-goldens.mjs --write`
  records the new cells and prints which changed, for the commit message. Hashes rather than stored pictures: 21 KB
  instead of a 64-icon sheet per finish, exact on the one platform CI uses (Node 22, Linux x64; the renderer is plain
  floating point with no randomness); a review sheet is drawn on demand.

## Evidence

- Tests first: `tests/icon-render.test.ts` "draws the potion as coloured liquid under tinted glass" (failed with
  near-white share 0.374) and "keeps the sword's drawing" (failed with fill 0.232 against 0.9 x 0.295); both pass after
  the change. "measures the sword's edges like any 45-degree edge" passes before and after (sword 1.94 and 1.92, bar
  at 45 degrees 2.09). The whole-set band test still passes.
- Golden cells: recorded on the old models, then a one-number change to the potion (emit 0.12 to 0.13) failed the
  test naming only `render/potion`. After this change exactly two of 576 cells differ: `render/potion` and
  `render/sword`. Every other icon, and these two in the other eight finishes, is byte-identical.
- Before and after (96 px; 512 px where stated):

| Metric | Potion before | Potion after | Sword before | Sword after |
| --- | --- | --- | --- | --- |
| Near-white ("specular") share | 0.374 (512: 0.347) | 0.0005 (512: 0.0004) | 0 | 0 |
| Share above luminance 0.85 | 0.352 | 0.000 | 0.006 | 0.008 |
| Mean luminance | 0.655 | 0.496 | 0.607 | 0.578 |
| Luminance spread (band 0.11-0.18) | 0.223 (512: 0.226) | 0.122 (512: 0.130) | 0.086 | 0.145 |
| Mean saturation | 0.30 | 0.47 | 0.13 | 0.26 |
| Mean colour against the flat drawing, CIE76 dE (lightness) | 36.9 (+25.3) | 12.7 (+10.8) | 7.0 (-7.0) | 8.4 (-7.8) |
| Silhouette fill, share of the drawing's | 1.00 | 1.00 | 0.79 | 0.96 |
| Principal axis (drawing: potion vertical, sword +45) | vertical | vertical | -45 | +45 |
| Edge, px (512) | 1.81 (1.71) | 1.81 (1.71) | 1.94 (1.88) | 1.92 (1.85) |
| Outer ring / interior (512) | 0.90 (1.08) | 0.84 (1.25) | - (0.77) | - (0.83) |
| Long side | 0.760 | 0.760 | 0.760 | 0.760 |

- Seen side by side (`scripts/icon-review.mjs potion,sword --finishes shaded,3d,render --cells 64,128 --before ...`):
  the potion reads as purple liquid under purple glass, like its drawing, instead of a pale flask; the sword is
  broader and points the way its drawing and its `3d` cell do. Both stay inside their cells with nothing cut off.

## Consequences

- In `render`, the potion's glass follows `shade`, and `light` no longer changes it: `gui_build` lists
  `colors.potion: light has no effect` in `palette_notes` (computed from the model, as ADR-022 does for every icon).
  Other finishes still use the drawing's roles.
- The potion's outer ring at 512 px is 1.25, a light rim (rim light on darker glass), just above the references'
  0.64-1.20; at 96 px it is 0.84 and the set median is unchanged. Clear coats of 0.6 instead of 1, or a liquid line
  at 0.45, move it by 0.04 at most; it is left as it is.
- Two other models still differ from their drawings in direction: the pickaxe leans the other way (principal axis
  -50 degrees against the drawing's +32) and the rocket is tilted (-54 against an upright drawing). They are not part
  of this change; a later one can turn them, with the same review.
- Any intentional change to icon pixels (a model, a finish, the renderer) now fails the golden test until it is
  reviewed and recorded; the failure message says how. The test adds about 5 seconds to `npm test`.
- Studio: how the new potion and sword read at phone size is unverified until VERIFY step 15.5 covers them.
