# Third-party notices

RGblox itself is MIT-licensed (`LICENSE`).

## Bundled into `plugins/rgblox/dist/`

Only the MCP server bundle (`rgblox-mcp.mjs`) contains third-party code; the hooks bundle (`rgblox-hooks.mjs`)
contains only RGblox's own code. The list below is derived from esbuild's metafile at build time, not by hand:
`packages/mcp-server/scripts/build.mjs` enumerates every bundled package, **fails the build if any license is not on
a permissive allowlist** (MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD; so no GPL, LGPL, AGPL, MPL, EPL or
unknown licenses), fails if a package is missing from this table, and writes the full license texts to
`plugins/rgblox/dist/THIRD_PARTY_LICENSES.txt`, which ships with the plugin. CI runs the same check
(`npm run check-bundle`).

| Package | Version | License |
| --- | --- | --- |
| @modelcontextprotocol/sdk | 1.32.2 | MIT |
| ajv | 8.20.0 | MIT |
| ajv-formats | 3.0.1 | MIT |
| cross-spawn | 7.1.2 | MIT |
| fast-deep-equal | 3.1.3 | MIT |
| fast-uri | 3.1.9 | BSD-3-Clause |
| isexe | 2.0.0 | ISC |
| json-schema-traverse | 1.0.0 | MIT |
| path-key | 3.1.1 | MIT |
| shebang-command | 2.0.0 | MIT |
| shebang-regex | 3.0.0 | MIT |
| which | 2.0.2 | ISC |
| zod | 4.6.7 | MIT |
| zod-to-json-schema | 3.25.2 | ISC |

Copyleft status: none of the bundled packages is copyleft (checked 2026-11-30, 14 packages: 10 MIT, 3 ISC,
1 BSD-3-Clause).

## Tools RGblox runs but does not ship

RGblox calls these as separate programs found on the user's PATH; it does not bundle, modify or redistribute them,
so their licenses do not extend to RGblox. Licenses checked in each repository on 2026-11-30:
StyLua (MPL-2.0), selene (MPL-2.0), Lune (MPL-2.0), Rojo (MPL-2.0), luau-lsp (MIT), Rokit (MIT).

CI downloads them from their GitHub releases (pinned, sha256-checked, `packages/mcp-server/tools.lock.json`) only to
run tests; nothing from them is committed. The Roblox type definitions for luau-lsp (`globalTypes.d.luau`, from the
luau-lsp repository, MIT) are downloaded on the user's request into a cache, pinned and checksummed; they are not
shipped in the plugin.

Test-only code (`packages/mcp-server/mock-studio`, `tests/`) is not part of the plugin.

## Font outlines

`packages/mcp-server/src/core/icon-pack-designs.ts` (ADR-042) holds the outlines of two glyphs, `$` and `?`, from
Inter Display Black (Copyright 2020 The Inter Project Authors, SIL Open Font License 1.1), baked into icon drawings
by `tools/icon-pack/export_rgblox.py`. No font file is shipped.

## Specifications and documentation consulted

- Roblox Creator Docs (`Roblox/creator-docs`): prose under CC-BY-4.0, code samples under MIT (per that repository's
  README, checked 2026-11-30). RGblox paraphrases the documentation and does not redistribute it.
- Claude Code documentation (code.claude.com/docs).
- Unreal Engine documentation (Animation Sequences and Notifies, Animation Blueprints and Blend Spaces, Control Rig/IK
  Rig, Niagara): concepts only, for ADR-011. No engine code, assets or text are used.
- W3C Web Content Accessibility Guidelines 2: the relative-luminance and contrast-ratio formulas, reimplemented in
  `packages/mcp-server/src/core/color.ts` (ADR-013).
- W3C Web Audio API (BiquadFilterNode): the biquad filter formulas, reimplemented in
  `packages/mcp-server/src/core/audio/dsp.ts` (ADR-014).
- ITU-R BS.1770 loudness (K-weighting, gating): the standard was not reachable from the sandbox; the filter design
  constants were read from libebur128 (MIT) as numbers and the measurement reimplemented (ADR-014).
- Published algorithms reimplemented from their descriptions: two-operator FM synthesis (Chowning, 1973), plucked
  strings (Karplus and Strong, 1983), PolyBLEP band-limited edges, Voss-McCartney pink noise, the mulberry32 generator,
  FNV-1a hashing and the murmur3 finalizer (both public domain), and free-free bar mode ratios for bells (ADR-014/016).
- Published rendering methods reimplemented from their descriptions for the `render` icon finish
  (`packages/mcp-server/src/core/icon-render.ts`, `sdf3.ts`, ADR-019): sphere tracing of signed distances (Hart,
  1996), the GGX microfacet distribution (Walter et al., 2007) with Schlick's Fresnel approximation (1994), the
  widely published curve fit of the ACES filmic tone curve (Krzysztof Narkowicz), and soft shadows and ambient
  occlusion estimated from the distance field, as described in Inigo Quilez's articles.

VFX presets refer to Roblox's built-in particle textures (`rbxasset://textures/particles/*`) by path; those files ship
with Roblox Studio and the client, not with RGblox.

## Prior art studied (ideas only, no code copied)

| Project | License | Idea credited |
| --- | --- | --- |
| Roblox/roblox-studio-agent-plugin | MIT | Composing on Studio's built-in server; eval layout with MCP mocks; ask-which-Studio safety |
| m4bwav/roblox-agent | MIT | One registration of Studio's server; dated research; evidence before "done" |
| fizzyhex/luau-skills | MIT | StyLua/selene/luau-lsp hooks on edit |
| EL4CTEO/roblox-skills | MIT | Type-checking skill examples in CI |
| spencerrios64/roblox-gamedev | Apache-2.0 | Router-style skill descriptions |
| AshExplained/roblox-skills | MIT | Creator Store backdoor audit checklist |
| joxan2137/ogsync-sync | none found | Token-lean consolidated tools (idea only) |
| Pugbread/ro-sync | none found | Capturing non-script instances into files (idea only) |
| boshyxd/robloxstudio-mcp | MIT | Not used (superseded by Studio's built-in server) |
| Material Design iconography (Google) | documentation (concepts only) | 24-unit icon grid, live area and keyline shapes (ADR-013) |
| Tabler Icons design guide | MIT (guide read, no icon used) | 24 px canvas with round caps and joins (ADR-013) |
| Oklab colour space (Björn Ottosson, 2020) | reference code described as public domain (Wikipedia, `oklab` npm package); article not reachable from the sandbox | Published Oklab matrices reimplemented for OKLCH palettes and gamut mapping (`src/core/color.ts`, ADR-013) |
| Owner-supplied reference images of a game icon pack (source not given) | unknown (style only; nothing traced or copied) | Chunky finish: thick dark outline, hard drop shadow, two-tone shading, white and black silhouettes (ADR-013) |
| Owner-supplied reference sheet of Roblox item icons (source not given) | unknown (style only; nothing traced or copied) | 3D finish: objects seen from the top left with thin walls, two-step cel tones, white glints and four-point sparkles, a navy outline (ADR-013) |
| Inigo Quilez, "2D distance functions" and "Smooth minimum" (iquilezles.org/articles/distfunctions2d, /articles/smin) | articles (formulas only; no code copied) | The rounded-box distance, distances to a polygon's edges and the polynomial smooth minimum, reimplemented for the 3D finish's height field (`src/core/icon-3d.ts`, ADR-013); polygons are signed by winding number instead, like RGblox's rasterizer |
| sfxr (Tomas Pettersson, 2007) | MIT | A small parameter set (slide, envelope, filter, arpeggio) for game sound recipes (ADR-014) |
| libebur128 (Jan Kokemüller) | MIT | BS.1770 K-weighting constants and gating steps, as numbers (ADR-014) |
| Paid generator services (for example ForgeGUI's generation tools) | proprietary (method only, observed from their tool list) | Prompt to structured spec, generate, check, retry: RGblox's offline music and texture generators (ADR-016) |
| Unreal Engine (Epic Games) | proprietary (concepts only) | Sequence + notify markers, state machine + blend space graph, IK layer, Niagara-style system/emitter/module split with timeline and scalability (ADR-011) |

Roblox, Roblox Studio and related marks belong to Roblox Corporation. Unreal Engine and Niagara are trademarks of
Epic Games, Inc. RGblox is not affiliated with or endorsed by
Roblox Corporation, Epic Games or Anthropic.
