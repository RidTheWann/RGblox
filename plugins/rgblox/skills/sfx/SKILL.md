---
name: sfx
description: Use whenever the user wants sound in a Roblox game - sound effects, button click and hover sounds or other UI sounds, pickup sounds, jingles, footsteps, hit or explosion sounds, ambience, background music, a music volume slider or mixer, music ducked under dialogue, or sounds on animation markers and VFX - and load it before asking the user for sound asset ids: RGblox makes the sounds itself. `sfx_build` is the sound engine RGblox runs itself on Roblox's Audio API; it synthesizes 50 presets in 13 packs, custom synth recipes and procedural music loops in 6 genres, renders them into one sound atlas the owner uploads once, and adds a SfxPlayer runtime (buses, voices, cooldowns, ducking, 3D sound, footsteps, music) with a 17-rule SFX QA. Not for uploading or publishing audio (the owner does that by hand), voice chat, licensed songs or Creator Store searches (`rgblox:assets`), particle effects (`rgblox:vfx`) or animation clips (`rgblox:animation`).
allowed-tools: mcp__plugin_rgblox_rgblox__sfx_build mcp__plugin_rgblox_rgblox__project_inspect Read Glob
---

# Game sound (`sfx_build`)

RGblox makes its own sound: every preset and music loop is synthesized offline and deterministically, then rendered
into one sound atlas (one WAV, each cue at its own region). The owner uploads that file once; RGblox never uploads.
Playback uses Roblox's Audio API, which Roblox recommends over `Sound`/`SoundGroup`: each voice is an `AudioPlayer`
wired to a bus `AudioFader` (2D) or to an `AudioEmitter` at a part (3D), with an `AudioDeviceOutput` at the end.

## Workflow

1. `project_inspect` for the folder mapped to `ReplicatedStorage` (default `src/shared`).
2. `sfx_build mode="presets"`: presets, packs, client sounds, buses, footstep materials, music genres, QA rules.
3. Dry run the kit: `pack` (one or several) and/or `cues` (preset names or custom cues). Fix QA.
4. `sfx_build mode="render" write=true`: writes `assets/sfx/sfx-atlas.wav` and `sfx-atlas.json` (`split: true` also
   writes one WAV per cue to audition).
5. The owner uploads the WAV once (Studio Asset Manager > Import, the Creator Dashboard, or Open Cloud) and gives you
   the id. `sfx_build mode="record" asset="rbxassetid://<id>" write=true` stores it; the manifest keeps the id only
   while the WAV's samples match, so a re-render never plays the wrong sounds.
6. `sfx_build write=true`: writes `src/shared/Audio/SfxConfig.luau` and `src/shared/RGblox/SfxPlayer.luau`.
7. `/rgblox:push` (dry run first), then playtest. Studio playback of the atlas regions stays unverified until
   `docs/VERIFY-ON-DESKTOP.md` results say otherwise.

Before the atlas id is recorded, cues with a client sound play it (`ui-click`, `ui-hover`, `ui-tick`, `ui-toggle`,
`explosion`, `jump`, `land`, `splash`, `footstep-stone`); the rest are silent and QA lists them in one warning.

## Picking cues

| Need | Pack or cues |
| --- | --- |
| Menus, buttons, purchases | `ui`; round timers `countdown` (`ui-tick`, `ui-go`) |
| Coins, gems, chests, level-ups | `pickups`; `simulator` for collect-upgrade-rebirth games |
| Fights | `combat` (`whoosh`, `sword-slash`, `punch-hit`, `slap`, `hit-heavy`, `block-clang`, `bow-shot`, `explosion`); `sword-fighter`, `steal-and-slap` |
| Abilities | `magic` (`magic-cast`, `magic-impact`, `heal`, `ice-shatter`, `thunder`, `shield-up`); `scifi` |
| Movement | `movement` (`jump`, `land`, `double-jump`, `dash`, `splash`); `obby` |
| Footsteps | `footsteps` (grass, stone, wood, metal, sand, snow); `SfxPlayer.footstep` picks one per floor material |
| Beds and drones | `ambience` (`wind-loop`, `rain-loop`, `fire-loop`, `cave-drone`, `ocean-loop`); `machine-hum` |
| Background music | a music cue (below) |

Custom cues override pack cues of the same name: `{ name, preset | recipe | music | assets, category, spatial,
volume, pitchJitter, volumeJitter, cooldown, maxVoices, priority, loop, rolloff }`. `assets` are the owner's own ids
(several ids become random variants); recipes are in `references/recipes.md`.

## Music loops

Music is composed from rules and a seed (ADR-016), the way paid generators work but offline: a genre profile sets the
tempo range, mode, chord progressions, instruments and drums; the seed picks key, tempo, progression and melody.
Loops are whole bars and seamless, at the kit's loudness target.

| Genre | Feel | Tempo | Mode |
| --- | --- | --- | --- |
| `lofi` | Swung drums, electric-piano sevenths, warm bass, vinyl crackle | 72-86 | dorian |
| `chiptune` | Square lead, 16th-note arpeggios, triangle bass, noise drums | 138-160 | major |
| `upbeat` | Four-on-the-floor, off-beat plucks, bouncy bass: lobbies, simulators | 112-128 | major |
| `epic` | Strings, eighth-note ostinato, brass melody, taiko, cymbal swells | 88-104 | minor |
| `ambient` | Slow Lydian pads, sub bass, sparse bells, long echo; no drums | 60-72 | lydian |
| `spooky` | Harmonic-minor music box, tremolo pad, sub drone, heartbeat | 66-80 | harmonic minor |

1. Audition: `sfx_build mode="music" music={ genre: "lofi", seed: 3 }` reports key, tempo, chords, length and
   loudness; `write=true` writes `assets/sfx/music/lofi-3.wav` to listen to. Try other seeds until one fits.
2. Ship: add the cue to the kit, `cues: [{ name: "lobby-theme", music: { genre: "lofi", seed: 3 } }, ...]`, then render,
   upload and record as above. Music cues loop on the `music` bus.
3. Play: `SfxPlayer.playMusic("lobby-theme", 2)` crossfades over 2 seconds; `stopMusic(fade)` ends it.

`music` also takes `key` (C, F#, Bb...), `mode`, `bpm` (50-180) and `bars` (2-16; default 8). Longer loops repeat less
but make the atlas bigger: keep each under about 30 seconds.

## Playing sounds

The runtime API is in `references/sfxplayer-runtime.md`. The essentials:

- `SfxPlayer.play("coin")` plays in 2D; `SfxPlayer.play("explosion", part)` plays in 3D at a part, attachment, model,
  `Vector3` or `CFrame`.
- Sounds are cosmetic: play them on clients. The server fires a `RemoteEvent` with the cue and a position, and clients
  that called `SfxPlayer.bindRemote(remote)` play it.
- `bindButton(button)` adds `ui-click`/`ui-hover`; `bindFootsteps(character)` plays a step per stride by floor
  material; `setVolume(bus, v, fade)` drives a settings menu; `duck("music", 0.4, 1.5)` makes room for a line.

## Sounds on animations and effects

- Animation markers: `anim_build mode="graph"` with `sfx: true` maps markers to cues (`Footstep` -> `sfx:footstep`,
  `Hit` -> `sfx:punch-hit@RightHand`, `Land` -> `sfx:land`, `Release` -> `sfx:whoosh` or `sfx:magic-cast`). Specs
  join with `;`, after any VFX spec: `"hit-spark@RightHand;sfx:punch-hit@RightHand"`.
- VFX timelines: `{ "t": 0, "type": "sound", "cue": "explosion" }`; presets already name their cues. `VfxPlayer`
  finds the `SfxPlayer` next to it, or takes one through `VfxPlayer.setSfx(module)`.

## Mixing rules

- Rendered cues share one loudness target (default -18 LUFS, peak -1 dBFS); balance with buses, not by making
  sounds louder. Default buses: master 1, ui 0.8, sfx 1, ambience 0.6, music 0.5.
- UI sounds are 2D. World sounds are 3D with a rolloff under 400 studs.
- Frequent sounds (footsteps, hits, ticks) need `pitchJitter` or `volumeJitter` so repeats do not sound mechanical.
- Loops (ambience, music) take one voice each; keep at most eight in a kit. Phones mix 24-32 voices well.
- 3D sound needs a listener: SfxPlayer makes one on the camera unless `SoundService.DefaultListenerLocation` is
  `Character` or `Camera`, where the engine makes it.

## SFX QA (17 rules)

| Code | Severity | Fix |
| --- | --- | --- |
| `sfx-asset-missing` | warning | Silent until the atlas id is recorded: render, upload once, record |
| `sfx-unknown-native` | error | Only the 11 client sounds under `rbxasset://sounds/` exist |
| `sfx-placeholder-asset` | error | Use a real `rbxassetid://<id>` |
| `sfx-clipping` | error | Peak above -1 dBFS: re-render |
| `sfx-loudness-off` | warning | More than 3 LU from the kit target |
| `sfx-loop-seam` | warning | The loop's end does not meet its start |
| `sfx-dc-offset` | warning | High-pass the recipe |
| `sfx-no-variation` | warning | Frequent cue without jitter or variants |
| `sfx-ui-spatial` | warning | UI sounds belong in 2D |
| `sfx-3d-range` | warning | 3D cue needs min < max rolloff, under 400 studs |
| `sfx-voice-budget` | warning | Over 32 voices, or over 8 loops |
| `sfx-hot-volume` | warning | Volume over 3: change the mix instead |
| `sfx-long-oneshot` | warning | One-shots over 4 s (1.5 s for UI) pile up |
| `sfx-late-onset` | warning | Over 40 ms of near silence before a one-shot starts: it feels late; trim the head |
| `sfx-abrupt-end` | warning | A one-shot ending within 18 dB of its loudest moment is cut off: give it a release |
| `sfx-import-limits` | error | Atlas over 7 minutes or 20 MB: split the kit |
| `sfx-duplicate-cue` | error | Two cues with one name |

Score: 100 minus 20 per error and 11 per warning (`sfx-asset-missing`, the pending upload, is listed but free), so
grade `A` means no issue (ADR-041); ship grade `A`, then ask the `rgblox:sound-critic` agent and `rgblox:qa-judge`
before calling the kit done. `mode="inspect" file="..."` checks any WAV against
Roblox's import rules before an upload.

## Safety

Dry run by default; `write: true` only after the user agrees. RGblox never uploads sound, never saves or publishes the
place. Roblox imports mp3, ogg, wav and flac under 20 MB and 7 minutes at up to 48 kHz, and unverified creators may
upload 100 audio files per 30 days: one atlas keeps every kit to one upload. RGblox renders its sounds and music from
its own code, with no recorded samples; audio ids the owner adds from elsewhere keep their own terms.
