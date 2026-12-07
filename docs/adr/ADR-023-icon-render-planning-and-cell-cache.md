# ADR-023: Icon atlas planning and the cell cache

- Status: accepted
- Date: 2026-12-07
- Decided by: maintainer, on the owner's (RidTheWann) "deep audit remediation" directive of 2026-12-07 (P1: measure
  the icon render; a dry run must not render unless needed; separate planning, hashing, rendering and writing; a
  per-icon cache keyed on everything that draws a cell, failing safe on corruption, deterministic, kept only for a
  measured benefit; document the method and the results).
- Amends: ADR-013 (icon atlas), ADR-019 (render finish), ADR-022 (palette)
- Related: `src/core/icon-atlas.ts`, `src/core/icon-cache.ts`, `src/tools/gui-icons.ts`, `tests/icon-cache.test.ts`,
  `scripts/bench-icons.mjs`

## Context

`gui_build mode=icons` rendered the whole sheet on every call before it looked at `write`: a dry run, a re-render
with nothing changed and a one-icon colour change all cost a full render. The `render` finish ray-marches every
pixel, so for the default 64 icons that is 4 to 12 seconds a call (measured below); the other finishes take 0.3 to
0.8 seconds. A dry run needs pixels for one question only, whether a recorded upload survives, and many dry runs
cannot even ask it (nothing uploaded yet, or the PNG changed by hand).

## Options

1. Render only on `write=true`. The dry run could no longer say whether the upload survives a change, which the
   skills rely on before asking the owner for an upload. Rejected.
2. Split the work (plan, cells, sheet, PNG) and draw only what a question needs; keep finished cells in a cache
   keyed on everything that draws them, in memory for the session and on disk for later ones; record a key of the
   whole render in the manifest so an unchanged request is recognised without drawing.
3. Render cells in worker threads. Speeds up the first render only (about 3x on four cores at best), adds a worker
   bundle and start-up cost to every call, and leaves repeated calls as slow as the first. Not now; it can be added
   on top of 2 if first renders matter.
4. Cheaper dry-run renders (lower resolution). Cannot answer an exact pixel question. Rejected.

## Decision

Option 2.

- `planIconAtlas` checks the request and lays out the sheet without drawing; `renderCellRgba` draws one cell;
  `atlasPixels` assembles RGBA8 cells into the sheet and its `pixels` hash; `encodeIconAtlas` writes the PNG, SVGs
  and manifest. `renderIconAtlas(opts)` composes them and gives the same bytes as before; it takes an optional cell
  source.
- A cell's key is sha256 of the drawing code's fingerprint, the icon, the finish, the cell size, the ink and that
  icon's colours: every input of `renderCell`. The fingerprint is sha256 of the running bundle, or of every module
  in `src/core` when run from sources, so any code change re-keys everything; there is no hand-bumped version to
  forget. The ink is always part of the key: changing it redraws every cell once.
- The render key is sha256 of the sheet's layout and every cell key. `gui_build` writes it to the manifest
  (`render_key`); it is only compared, never parsed.
- Dry run: no pixels unless an upload is recorded, the PNG is unchanged and the render key differs. Then cells come
  from memory, then disk, then the renderer. The dry run writes nothing, cache files included.
- Write: if the render key matches and the PNG on disk matches its manifest, nothing is drawn and the PNG is not
  rewritten (`unchanged: true`); the manifest and SVGs are written again as they were. Otherwise the sheet is built
  from cached and new cells, written, and new cells are stored.
- Memory: one LRU of 32 MB per server process. Disk: `.rgblox/cache/icons/<key>.cell` (the `.rgblox` folder carries
  a `*` .gitignore), a header of magic, cell size, key and sha256 of the bytes, written to a temporary file and
  renamed. An entry whose length, magic, size, key or hash does not check out is not used: the cell is drawn again
  and, in a write run, the entry replaced. Over 64 MB, a write run deletes the least recently used entries down to
  48 MB. A cache that cannot be written only costs a render later.
- Replies keep their fields; they add `cells_drawn` and `cells_reused`, and `unchanged` on an unchanged write.

## Evidence

- `tests/icon-cache.test.ts` (12 tests): keys change with each input and with the code; a cell comes from memory,
  then from disk in a new session, with the rendered bytes; a dry-run cache writes nothing; five kinds of damaged
  entry (truncated, a flipped byte, foreign magic, another cell's entry, empty) are drawn again and replaced, and a
  dry run leaves them as found; memory and disk stay within their limits, least recently used first; through
  `gui_build`: a first dry run draws and writes nothing; an unchanged write draws nothing and leaves the PNG's bytes
  and time alone; an unchanged dry run keeps the upload without drawing, also with the disk cache deleted; a one-icon
  colour change draws that cell only, from an earlier session's disk cache, and gives the bytes of an uncached
  render; manifests without `render_key` decide the upload by pixels; a damaged cache never reaches the PNG.
- A mutation check of eleven faults (key without the ink, no key or hash check on disk entries, a dry run that
  always draws, no unchanged write, a dry run that stores, a write that does not store cells it got from memory, no
  pruning, pruning without use times, an upload kept without comparing pixels, ...) fails at least one test for each
  but one: a redundant length check on memory hits, removed.
- The default atlas in every finish (64 and 128 px; `render` at 64) is byte-identical to the previous commit: PNG,
  pixel hash and SVGs, 17 of 17.

Benchmark (`node scripts/bench-icons.mjs`): all 64 icons, each step a fresh Node process calling the tool's handler
on a temporary project (time of the call, module loading excluded; peak RSS of the process), on an Intel Xeon at
2.30 GHz with 4 cores and Node 22.23.5. Steps in order: first dry run; first write; upload recorded; dry run and
write with nothing changed; a session (one process) that dry-runs then writes one icon's new colour; upload recorded
again; dry run and write of another colour for that icon in new processes. Milliseconds (peak RSS MB):

| finish | cell | first dry run | first write | same, dry run | same, write | session dry + write | one icon, dry run | one icon, write |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| before: render | 64 | 4208 (146) | 4077 (147) | 3886 (143) | 4072 (146) | 4176 + 4046 (167) | 4047 (145) | 3982 (144) |
| after: render | 64 | 3 (98) | 4334 (144) | 4 (98) | 8 (103) | 69 + 42 (112) | 72 (119) | 101 (119) |
| before: render | 96 | 7410 (169) | 7758 (164) | 7703 (172) | 7740 (176) | 7526 + 7381 (176) | 7602 (169) | 7710 (173) |
| after: render | 96 | 3 (107) | 7499 (171) | 3 (105) | 7 (106) | 101 + 77 (121) | 98 (123) | 152 (125) |
| before: render | 128 | 12048 (181) | 11894 (181) | 11953 (173) | 12017 (181) | 11917 + 12071 (182) | 12050 (172) | 12288 (173) |
| after: render | 128 | 3 (103) | 11983 (170) | 4 (105) | 10 (106) | 152 + 100 (136) | 140 (127) | 229 (132) |
| before: 3d | 64 | 316 (132) | 328 (133) | 331 (134) | 330 (127) | 313 + 214 (139) | 329 (132) | 323 (129) |
| after: 3d | 64 | 3 (104) | 369 (128) | 4 (106) | 8 (107) | 41 + 59 (113) | 42 (119) | 108 (121) |
| before: 3d | 128 | 808 (167) | 825 (162) | 803 (163) | 828 (167) | 811 + 685 (184) | 801 (164) | 830 (168) |
| after: 3d | 128 | 3 (106) | 832 (149) | 4 (105) | 8 (104) | 86 + 138 (137) | 83 (125) | 206 (131) |

The 3d rows at 96 px follow the same pattern (before about 500 ms each; after 3 to 147 ms). The disk cache held
1.0, 2.3 and 4.2 MB after these steps at 64, 96 and 128 px. A first write costs the same as before (every cell is
drawn), plus up to about 40 ms for storing cells.

These numbers are from one machine and one run each; they show orders of magnitude, not a guarantee. No Studio run
is involved: the PNG, manifest and upload path are unchanged.

## Consequences

- Dry runs are instant unless they must compare pixels, and then they draw only cells not seen before; repeated
  renders and colour tweaks no longer pay for the whole sheet.
- A first render of a new finish, cell size or ink still takes the full time; so does the first render after every
  RGblox update (the code fingerprint changes).
- Projects get up to 64 MB of cache under `.rgblox/cache/icons/`, which is safe to delete at any time.
- A dry run without a recorded upload no longer draws, so it cannot surface a drawing failure; the write would.
  Drawing is deterministic and every icon is drawn in every finish by the tests.
