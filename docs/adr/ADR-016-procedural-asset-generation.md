# ADR-016: Procedural asset generation: music loops and particle textures, made the way paid generators work, offline

- Status: accepted
- Date: 2026-12-05
- Decided by: owner (RidTheWann), 2026-12-05: paid generative AI services such as ForgeGUI "can be replicated"; "what
  I mean by replicate is the way it generates"; "continue". The owner expects such services to rely on third parties
  themselves.
- Amends: ADR-014 (`sfx_build` gains music cues and `mode: "music"`), ADR-011 (`vfx_build` gains generated textures)
- Research: `docs/research/2026-12-04-sfx-and-builders.md`; creator docs on particle flipbooks and audio imports

## Context

The owner uses paid generator services. ForgeGUI's MCP tools, for example, include `generation_music`,
`generation_sound_effect`, `generation_image` and `generation_model_3d`, with `enhance_prompt`, styles, status polling
and a library. From their tools, the method is: a request is turned into a structured description (prompt
enhancement and a style), a generator returns an asset, the asset is checked and kept in a library, and a weak result
is retried with a new request. Credits pay for every call. The models behind the tools are not public.

RGblox's rules exclude that route: no network calls except the opt-in definitions download, permissive bundled code
only, and output that tests can check headless. RGblox already makes its own sound effects (ADR-014) and icons
(ADR-013) with one upload per atlas. Games still lacked music, and particle effects could only use the ten textures
that ship with the client.

## Options

1. **Call the paid services from RGblox**: rejected (network rule, per-call credits, and a third-party dependency
   the owner wants to leave).
2. **Ship neural music and image models inside RGblox**: rejected. They weigh hundreds of megabytes or more, need a
   GPU or run slowly, most open models carry non-permissive or use-restricted licences, and sampled output cannot be
   checked byte for byte.
3. **Chosen: replicate the method with procedural generators.** The agent takes the prompt-enhancer role and turns a
   request into a spec (genre, key, tempo, seed; or texture kind, palette, frames). A deterministic generator built on
   domain rules renders the asset: music theory and synthesis for music, signed-distance shapes and seeded noise for
   textures. QA grades it (loudness, peak, loop seam, key; coverage, alpha falloff, cell borders). Iteration changes
   the seed or the spec instead of re-rolling a model. Music joins the single-upload sound atlas of ADR-014;
   each texture becomes one flipbook sheet, recorded like the icon atlas of ADR-013.

## Decision

**Music (`sfx_build`).**
- Genres `lofi`, `chiptune`, `upbeat`, `epic`, `ambient` and `spooky`, each a profile: tempo range, candidate keys,
  mode, chord progressions, chord style (comp, arpeggio, stabs, pad), bass pattern, melody voice, register and rhythm
  bank, drum patterns, and master effects.
- Composition: chords are thirds stacked from the mode's own scale (so every note stays in the key) and voiced near a
  register with the least movement; the bass plays roots, diatonic fifths and octaves; the melody is a two-bar motif
  in A A' B A'' phrases that walks the scale (or its pentatonic subset) and lands on chord tones on strong beats;
  drums are 16-step patterns with swing. Each part draws from its own seeded stream, so one seed always gives the same
  piece.
- Rendering: every note goes through the ADR-014 synthesizer into a buffer exactly one loop long; tails that pass the
  end wrap to the start, so the loop is seamless by construction. Echo and filters run over repeated loops until they
  settle; a soft-knee limiter and the loudness target (-18 LUFS, peak under -1 dBFS) finish the master.
- A kit cue `{ name, music: { genre, seed, key, mode, bpm, bars } }` renders into the sound atlas (still one upload),
  plays on the music bus and loops through its `LoopRegion`. `mode: "music"` previews a loop and writes it with a
  sidecar for auditioning.

**Particle textures (`vfx_build`).**
- Eight generated textures: `star`, `dot`, `droplet`, `ring`, `shard`, `leaf`, `smoke-puff` and `flame`, drawn as
  signed-distance shapes with soft alpha falloff and seeded noise, in white so that `ParticleEmitter.Color` tints
  them. Variant sheets (stars, droplets, shards, leaves) give each particle one random shape; `smoke-puff` plays once
  over a particle's life as it swells and breaks up; `flame` loops.
- One flipbook sheet per texture, not one shared atlas: a `ParticleEmitter` has no property that picks part of an
  image (the icon atlas works because `ImageLabel` has `ImageRectOffset`), and a flipbook plays every cell of its
  texture. Each sheet's size is an exact multiple of its grid, which Roblox requires, and every cell keeps a
  transparent border, because the docs warn that mip filtering bleeds between frames otherwise. Sheets stay at 512 px
  or less, as the docs advise smaller flipbooks for memory on phones.
- Recording follows the atlas pattern: rendered deterministically, uploaded once per sheet by the owner, the image id
  kept only while the pixels match. Preset emitters that name a sheet (24 of them) use the recorded id with its
  flipbook settings and keep flames upright; until a sheet is recorded they use their built-in texture.

## Evidence

- `tests/sfx.test.ts`, "procedural music loops (ADR-016)": every genre renders whole bars at its tempo with a loop
  seam under 4, -18 ± 1 LUFS, peak at most -1 dBFS and no DC; the same seed gives the same bytes and another seed
  another melody; every note is in the key for C, F# and Bb; a kit cue renders into the atlas as a looping music cue
  on the music bus with no QA issues; `sfx_build mode=music` previews, writes, and lists the genres.
- The "another seed" test caught a seeding bug: XOR-ing the seed into the hash state cancelled against the seed's own
  digit (`3 ^ "3".charCodeAt(0) === 48`), so every single-digit seed gave the same piece. Seeds now go through FNV-1a
  with a murmur3 finalizer.
- Mix balance was measured, not assumed: 72-85% of the energy of four genres sat below 120 Hz, a band phone speakers
  barely play. After rebalancing, the share is 29-67%.
- `tests/upgrades.test.ts`, "generated particle texture sheets (ADR-016)": every sheet renders to the same bytes twice,
  measures an exact multiple of its grid, keeps every cell border fully transparent, peaks above alpha 200 with soft
  edges in every cell, and has no two identical frames; the manifest records grid and pixel hashes; `record` refuses
  a PNG that differs from its manifest and an id survives a re-render only for unchanged pixels; presets switch to a
  recorded sheet with its flipbook settings and keep their built-in texture otherwise; `vfx_build mode=textures`
  renders, records, refuses foreign files, and builds pick the recorded id up.
- The sheets were checked by eye on a contact sheet during development; that review removed needle-thin droplet
  tips, flat-based flames and a hairline the soft edge left past each tip.

## Consequences

- Music and textures need no network, credits or model download, and a spec always regenerates the same file, so
  manifests can rebuild assets and tests can check them.
- Quality ceiling: rule-based composition and synthesis sound like game-style synth and chiptune music, not like
  recorded instruments or a neural generator. The owner can still give any cue their own asset ids.
- One upload per atlas keeps far inside Roblox's audio import limit (100 per 30 days for unverified creators).
- Loop playback through `AudioPlayer.LoopRegion` in Studio stays unverified until `docs/VERIFY-ON-DESKTOP.md`
  results say otherwise.
