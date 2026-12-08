# ADR-029: VFX preview frames before Studio

- Status: accepted
- Date: 2026-12-08
- Decided by: maintainer, on the owner's (RidTheWann) goal of 2026-12-08 that RGblox make the best VFX in Roblox,
  and the owner's choice of a visual preview as the first step.
- Amends: ADR-011 (VFX engine: `vfx_build` gains `mode: "preview"`), ADR-002 (a tool result may carry an image)
- Related: `packages/mcp-server/src/core/vfx-preview.ts`, `packages/mcp-server/src/tools/motion.ts`,
  `plugins/rgblox/skills/vfx/SKILL.md`, `docs/threat-model.md` T20, `docs/VERIFY-ON-DESKTOP.md` step 14.8

## Context

VFX quality is judged by eye: timing, layering, silhouette, colour hierarchy. Until now the only feedback an agent
got from `vfx_build` was numbers (QA grade, peak particles); the look could be seen only in Studio, in Play mode,
which agents usually cannot reach and owners check rarely. Every VFX upgrade was made blind. During the 2026-12-08
work a throwaway canvas preview of compiled models, run in a browser, showed what the numbers did not: the energy
beam is a flat neon tube (its beams have no texture), and the mutation auras read as loose dots. That preview
needed Chromium and lived outside the repository.

## Options

1. Keep working blind and rely on the owner's Studio checks.
2. Ship the browser preview: needs Playwright and Chromium at run time, a dependency the plugin cannot bundle.
3. An offline rasterizer in TypeScript on `core/raster.ts` (already used for icons and texture sheets: PNG encoder,
   blur), reading the compiled model and simulating its timeline, returned as an MCP image.
4. Render through Studio (`verify_playtest` screenshots): real, but needs a running Studio and Play mode; it remains
   the acceptance check, not the iteration loop.

## Decision

Option 3. `renderVfxPreview` (`core/vfx-preview.ts`) reads one compiled system (the root Part's `RGbloxVfx` timeline
and its emitters, beams, trails, shells and lights) and simulates it as `VfxPlayer` plays it: bursts with
`scaledCount`, rates times the tier multiplier, `minQuality` skips, `every` repeats in loops, enable and disable,
numeric tweens with Roblox easing, light flashes and flicker, and a one-shot's emitters disabled at its duration.
Particles follow lifetime, speed, spread, shape (Box, Sphere, Cylinder taken as vertical, Disc), acceleration,
drag, rotation, `TimeScale` and the size, transparency, colour and squash curves; `VelocityParallel` and
`VelocityPerpendicular` orient them. Blending follows `LightEmission` (alpha to additive). Built-in textures are
drawn as procedural look-alikes, custom textures as soft discs; beams and trails as camera-facing ribbons, shells as
translucent spheres. A floor grid and a 5-stud character give scale; a light bloom is added so glow reads.

`vfx_build mode="preview"` takes the build arguments (or `file` and `name` for a written template) plus `times`,
`view` (`game`: behind and above, as a player sees it; `front`, `side`, `top`), `quality` and `ground`, and returns
the summary line, compact JSON (frame times, live particles per frame, QA for compiled specs, notes on what the
preview leaves out) and the PNG contact sheet as an image item. Default frames: the first at 0.03 s and four more
across a one-shot until its last event's particles die; four across a loop's steady state. `write: true` also saves
`assets/vfx/previews/<System>.png`. No new tool (still 21), no dependency, no network.

## Evidence

- Deterministic: the same model and options give the same bytes (tested). A frame renders in well under a second;
  all 36 presets render in about 7 s together on the authoring machine (worst, `dash-trail`, 0.36 s).
- Tests (`tests/motion.test.ts`, "vfx preview"): sheet size and PNG signature; the hit's first frame is brighter
  than its last; a slash is gone after its disable events; the low tier spawns fewer particles than high; notes
  name what is not shown; the tool returns the image, writes nothing on a dry run, saves on `write: true` and reads
  a written bundle by system name; a system name from a hand-written file stays a plain file name in the previews
  folder.
- **How close it is to Studio is not measured.** No Studio was reachable. Side-by-side comparison is
  `docs/VERIFY-ON-DESKTOP.md` step 14.8.

## Consequences

- Agents can look, revise and look again before anything reaches Studio; the `vfx` skill and the `animator` agent
  say so. It is a judgement aid, not a QA rule: nothing is graded from pixels.
- Its gaps are known and listed in every result's notes (beam and trail textures, flipbooks, Lighting, shadows,
  wind, camera shake, beam jitter, highlights); a wrong impression is possible where those matter.
- `ToolResult.content` is the summary text first, optionally followed by images; every existing result is unchanged.
