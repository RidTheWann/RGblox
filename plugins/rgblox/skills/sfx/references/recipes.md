# Custom cues, recipes and music

A cue is a preset name or an object. Fields: `name` (lowercase, digits, dashes), one source (`preset`, `recipe`,
`music` or `assets`), then `category` (`ui`, `sfx`, `ambience`, `music`), `spatial`, `volume`, `pitch`,
`pitchJitter` (semitones), `volumeJitter`, `cooldown` (s), `maxVoices`, `priority` (0-10), `loop` and `rolloff`
(`{ min, max, mode }` in studs; modes `InverseTapered`, `Inverse`, `Linear`, `LinearSquared`).

## Synth recipes

A recipe is layers mixed at their start times, then an optional echo, a DC blocker, a loop crossfade (when `loop`)
or short edge fades, and one gain that meets the kit's loudness target under -1 dBFS.

| Layer field | Meaning |
| --- | --- |
| `wave` | `sine`, `triangle`, `square`, `saw`, `noise` (white), `pink`, `brown`, `fm` (two operators), `pluck` (plucked string), `modal` (decaying partials) |
| `freq`, `freqEnd`, `slideCurve` | Start and end pitch in Hz (an exponential glide); `slideCurve` > 1 drops late, < 1 early |
| `vibrato`, `steps` | `{ rate, depth }` (depth in semitones); arpeggio `[[time, semitones], ...]` |
| `duty`, `dutyEnd` | Square pulse width, 0.05-0.95 |
| `fm` | `{ ratio, index, indexEnd }`: bells and metal at non-integer ratios, electric piano at 1 |
| `modes` | `[[ratio, amplitude, seconds to -60 dB], ...]` for `modal` |
| `pluck` | `{ decay (0.9-0.9999), brightness (0-1) }` |
| `attack`, `hold`, `decay`, `sustain`, `release`, `curve` | Envelope in seconds; `sustain` is a level; `curve` shapes the fall |
| `gain`, `start`, `duration` | dB, start time in the sound, layer length |
| `filter` | `{ type, freq, freqEnd, q, gain }`, types `lowpass`, `highpass`, `bandpass`, `notch`, `allpass`, `peaking`, `lowshelf`, `highshelf` |
| `tremolo`, `drive`, `crush` | `{ rate, depth }`; soft-clip amount; `{ bits, hold }` for lo-fi grit |

Recipe fields: `layers`, `duration`, `echo` (`{ delay, feedback, mix }`), `loop`, `seed`.

Start from the closest preset (`sfx_build mode="presets"`) and change one thing at a time: pitch and glide set what
a sound is, the envelope sets how it hits, filters set how far or muffled it feels. Render with `split: true` and
listen before shipping.

```json
{
  "name": "door-creak",
  "category": "sfx",
  "spatial": true,
  "rolloff": { "min": 6, "max": 60 },
  "pitchJitter": 1.5,
  "recipe": {
    "layers": [
      { "wave": "saw", "freq": 180, "freqEnd": 140, "vibrato": { "rate": 9, "depth": 0.6 }, "attack": 0.05, "decay": 0.9, "filter": { "type": "bandpass", "freq": 900, "q": 2 }, "gain": -6 },
      { "wave": "noise", "attack": 0.002, "decay": 0.05, "filter": { "type": "highpass", "freq": 2500 }, "gain": -18, "start": 0.85 }
    ]
  }
}
```

## Music cues

`music` takes `genre` (`lofi`, `chiptune`, `upbeat`, `epic`, `ambient`, `spooky`), `seed` (same seed, same loop),
`key` (C, C#, Db ... B), `mode` (`major`, `minor`, `dorian`, `mixolydian`, `lydian`, `phrygian`, `harmonic-minor`),
`bpm` (50-180) and `bars` (2-16). Unset fields come from the genre and the seed. A music cue is 2D, loops, and plays
on the `music` bus; audition seeds with `sfx_build mode="music"` before adding one to the kit.

```json
{
  "name": "boss-theme",
  "music": { "genre": "epic", "seed": 12, "key": "D", "bars": 8 },
  "volume": 0.9
}
```

How the composer works: the progression's chords are thirds stacked from the mode's own scale (so every note is in the
key) and voiced with the least movement; the bass plays roots, fifths and octaves; the melody is a two-bar motif in
A A' B A'' phrases that lands on chord tones on strong beats; drums are 16-step patterns, swung in `lofi`. Every note
is rendered into a buffer exactly one loop long, with tails wrapped to the start, so the loop has no seam.
