import { biquadCoeffs, BiquadState, integratedLoudness, mulberry32, peakDb } from "./dsp.ts";
import { DEFAULT_LUFS, DEFAULT_PEAK_DB, renderLayer, SAMPLE_RATE, type Rendered, type SynthLayer } from "./synth.ts";

/**
 * Procedural music loops (ADR-016). A seeded composer turns a genre profile into a key, a tempo, a diatonic chord
 * progression, voice-led chords, a bass line, a phrase-structured melody (A A' B A'') and drum patterns; a renderer
 * plays every note through RGblox's synthesizer into a buffer exactly one loop long, wrapping tails back to the start
 * so the loop has no seam, then masters it (echo, tone, DC blocker, soft limiter, loudness target).
 * Theory used: chords are stacked thirds of the mode's own scale, so every note stays in the key; melodies walk the
 * scale (or its pentatonic subset) and land on chord tones on strong beats.
 */

export type MusicGenre = "lofi" | "chiptune" | "upbeat" | "epic" | "ambient" | "spooky";
export type MusicMode = "major" | "minor" | "dorian" | "mixolydian" | "lydian" | "phrygian" | "harmonic-minor";

export const MUSIC_MODES: Record<MusicMode, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  "harmonic-minor": [0, 2, 3, 5, 7, 8, 11],
};

export const MUSIC_MAX_SECONDS = 64;
const BEATS_PER_BAR = 4;

export interface MusicSpec {
  genre: MusicGenre;
  /** Same seed, same loop (default 1). */
  seed?: number;
  /** Tonic: C, C#, Db, ... B (default chosen by the seed). */
  key?: string;
  mode?: MusicMode;
  /** Beats per minute, 50-180 (default chosen by the seed within the genre's range). */
  bpm?: number;
  /** Whole bars of 4/4, 2-16 (default 8). */
  bars?: number;
}

/** A pitched note; times and lengths in beats. */
export interface MusicNote {
  t: number;
  dur: number;
  midi: number;
  vel: number;
  voice: string;
}

/** A drum hit; time in beats. */
export interface MusicHit {
  t: number;
  vel: number;
  voice: string;
}

export interface Composition {
  genre: MusicGenre;
  seed: number;
  key: string;
  tonic: number;
  mode: MusicMode;
  /** Pitch classes of the key. */
  scale: number[];
  bpm: number;
  bars: number;
  beatsPerBar: number;
  seconds: number;
  chords: Array<{ bar: number; degree: number; numeral: string; midi: number[] }>;
  melodyVoice: string;
  notes: MusicNote[];
  hits: MusicHit[];
}

type ChordStyle = "comp" | "arp" | "stabs" | "pad";
type BassRole = "root" | "fifth" | "oct";

interface GenreProfile {
  description: string;
  bpm: [number, number];
  keys: string[];
  mode: MusicMode;
  progressions: number[][];
  chordBars: 1 | 2;
  sevenths: boolean;
  swing: number;
  chords: { voice: string; style: ChordStyle; center: number };
  bass?: { voice: string; center: number; pattern: Array<[number, number, BassRole]> };
  melody: { voice: string; range: [number, number]; rhythm: keyof typeof RHYTHMS; pentatonic: boolean };
  drums?: Array<{ voice: string; patterns: string[] }>;
  extras?: Array<{ voice: string; everyBars: number; atBeat: number }>;
  master: { echo?: { beats: number; feedback: number; mix: number }; lowpass?: number; crackle?: boolean };
}

/** Bar rhythms: [onset, length] in beats. */
const RHYTHMS = {
  sparse: [
    [[0, 1.5], [2, 0.5], [2.5, 1.5]],
    [[0.5, 1], [1.5, 0.5], [3, 1]],
    [[0, 2], [2.5, 1.5]],
    [[1, 1], [2, 0.5], [2.5, 0.5], [3, 1]],
    [[0, 0.75], [0.75, 0.75], [1.5, 2.5]],
  ],
  straight: [
    [[0, 1], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]],
    [[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 1.5], [3.5, 0.5]],
    [[0, 1.5], [1.5, 0.5], [2, 0.5], [2.5, 1.5]],
    [[0.5, 0.5], [1, 0.5], [1.5, 1], [2.5, 0.5], [3, 1]],
  ],
  busy: [
    [[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 0.5], [3.5, 0.5]],
    [[0, 0.75], [0.75, 0.25], [1, 0.5], [1.5, 0.5], [2, 1], [3, 0.5], [3.5, 0.5]],
    [[0, 0.5], [0.5, 0.25], [0.75, 0.25], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 1]],
    [[0, 1], [1, 0.5], [1.5, 0.25], [1.75, 0.25], [2, 0.5], [2.5, 0.5], [3, 0.5], [3.5, 0.5]],
  ],
  long: [
    [[0, 2], [2, 2]],
    [[0, 3], [3, 1]],
    [[0, 1.5], [1.5, 0.5], [2, 2]],
    [[0, 4]],
  ],
  "sparse-long": [
    [[0, 3]],
    [[1, 2], [3, 1]],
    [[0, 2], [2, 2]],
    [],
    [[2, 2]],
  ],
} satisfies Record<string, Array<Array<[number, number]>>>;

export const MUSIC_GENRE_PROFILES: Record<MusicGenre, GenreProfile> = {
  lofi: {
    description: "Lo-fi hip hop: swung boom-bap drums, dusty electric-piano seventh chords, warm bass, sparse pentatonic lead, tape tone and vinyl crackle.",
    bpm: [72, 86],
    keys: ["C", "D", "Eb", "F", "G", "A", "Bb"],
    mode: "dorian",
    progressions: [
      [0, 3, 6, 2],
      [0, 3, 0, 4],
      [2, 6, 0, 0],
      [0, 6, 3, 4],
    ],
    chordBars: 1,
    sevenths: true,
    swing: 0.2,
    chords: { voice: "epiano", style: "comp", center: 60 },
    bass: { voice: "warm-bass", center: 40, pattern: [[0, 1.5, "root"], [2.5, 0.5, "fifth"], [3, 1, "root"]] },
    melody: { voice: "soft-lead", range: [67, 84], rhythm: "sparse", pentatonic: true },
    drums: [
      { voice: "lofi-kick", patterns: ["x.........x.....", "x......x..x.....", "x.........x..x.."] },
      { voice: "lofi-snare", patterns: ["....x.......x...", "....x.......x..o"] },
      { voice: "lofi-hat", patterns: ["x.x.x.x.x.x.x.x.", "x.xox.x.x.xox.x."] },
    ],
    master: { echo: { beats: 0.75, feedback: 0.25, mix: 0.16 }, lowpass: 5200, crackle: true },
  },
  chiptune: {
    description: "Chiptune: fast square-wave lead, sixteenth-note chord arpeggios, triangle bass jumping octaves, crunchy noise drums.",
    bpm: [138, 160],
    keys: ["C", "D", "E", "F", "G", "A"],
    mode: "major",
    progressions: [
      [0, 4, 5, 3],
      [5, 3, 0, 4],
      [0, 3, 4, 3],
      [0, 5, 3, 4],
    ],
    chordBars: 1,
    sevenths: false,
    swing: 0,
    chords: { voice: "chip-arp", style: "arp", center: 72 },
    bass: { voice: "chip-bass", center: 43, pattern: [[0, 0.5, "root"], [0.5, 0.5, "oct"], [1, 0.5, "root"], [1.5, 0.5, "oct"], [2, 0.5, "root"], [2.5, 0.5, "oct"], [3, 0.5, "fifth"], [3.5, 0.5, "oct"]] },
    melody: { voice: "chip-lead", range: [72, 88], rhythm: "busy", pentatonic: false },
    drums: [
      { voice: "chip-kick", patterns: ["x...x...x...x...", "x.......x.x....."] },
      { voice: "chip-snare", patterns: ["....x.......x...", "....x.......x.x."] },
      { voice: "chip-hat", patterns: ["x.x.x.x.x.x.x.x.", "xxx.xxx.xxx.xxx."] },
    ],
    master: { echo: { beats: 0.5, feedback: 0.2, mix: 0.08 } },
  },
  upbeat: {
    description: "Upbeat pop for simulators and lobbies: four-on-the-floor kick, claps, off-beat pluck chords, bouncy bass and a bright major-pentatonic lead.",
    bpm: [112, 128],
    keys: ["C", "D", "E", "F", "G", "A", "Bb"],
    mode: "major",
    progressions: [
      [0, 4, 5, 3],
      [0, 5, 3, 4],
      [3, 0, 4, 5],
      [5, 3, 0, 4],
    ],
    chordBars: 1,
    sevenths: false,
    swing: 0,
    chords: { voice: "pluck", style: "stabs", center: 64 },
    bass: { voice: "pop-bass", center: 40, pattern: [[0, 0.5, "root"], [1, 0.5, "root"], [1.5, 0.5, "oct"], [2, 0.5, "root"], [3, 0.5, "fifth"], [3.5, 0.5, "oct"]] },
    melody: { voice: "saw-lead", range: [69, 86], rhythm: "straight", pentatonic: true },
    drums: [
      { voice: "kick", patterns: ["x...x...x...x..."] },
      { voice: "clap", patterns: ["....x.......x...", "....x.......x..x"] },
      { voice: "hat", patterns: ["..x...x...x...x.", "..x.o.x...x.o.x."] },
    ],
    master: { echo: { beats: 0.75, feedback: 0.25, mix: 0.12 } },
  },
  epic: {
    description: "Epic battle: string pads, a driving eighth-note ostinato, a heroic brass melody, taiko drums and a cymbal swell into every fourth bar.",
    bpm: [88, 104],
    keys: ["C", "D", "E", "G", "A"],
    mode: "minor",
    progressions: [
      [0, 5, 2, 6],
      [0, 6, 5, 6],
      [0, 3, 5, 4],
      [0, 5, 6, 4],
    ],
    chordBars: 1,
    sevenths: false,
    swing: 0,
    chords: { voice: "strings", style: "pad", center: 57 },
    bass: { voice: "ostinato", center: 45, pattern: [[0, 0.5, "root"], [0.5, 0.5, "root"], [1, 0.5, "oct"], [1.5, 0.5, "root"], [2, 0.5, "fifth"], [2.5, 0.5, "root"], [3, 0.5, "oct"], [3.5, 0.5, "fifth"]] },
    melody: { voice: "brass", range: [60, 77], rhythm: "long", pentatonic: false },
    drums: [
      { voice: "taiko", patterns: ["x.....x...x.x...", "x.....x.x...x..."] },
      { voice: "taiko-hi", patterns: ["....x.......x...", "....x.......xx.."] },
    ],
    extras: [{ voice: "swell", everyBars: 4, atBeat: 12 }],
    master: { echo: { beats: 1, feedback: 0.3, mix: 0.18 } },
  },
  ambient: {
    description: "Calm ambient: slow Lydian pads changing every two bars, a sub bass, sparse glassy bells and a long echo. No drums.",
    bpm: [60, 72],
    keys: ["C", "D", "Eb", "F", "G", "A"],
    mode: "lydian",
    progressions: [
      [0, 1, 0, 4],
      [0, 1, 5, 4],
      [5, 1, 0, 4],
    ],
    chordBars: 2,
    sevenths: true,
    swing: 0,
    chords: { voice: "pad", style: "pad", center: 60 },
    bass: { voice: "sub", center: 38, pattern: [[0, 8, "root"]] },
    melody: { voice: "bell", range: [72, 88], rhythm: "sparse-long", pentatonic: true },
    master: { echo: { beats: 1.5, feedback: 0.45, mix: 0.3 } },
  },
  spooky: {
    description: "Spooky: harmonic-minor music box over a dark tremolo pad, a sub drone and a heartbeat; for horror maps and night levels.",
    bpm: [66, 80],
    keys: ["C", "D", "E", "F", "A"],
    mode: "harmonic-minor",
    progressions: [
      [0, 1, 0, 4],
      [0, 5, 1, 4],
      [0, 3, 1, 4],
    ],
    chordBars: 1,
    sevenths: true,
    swing: 0,
    chords: { voice: "dark-pad", style: "pad", center: 55 },
    bass: { voice: "sub", center: 36, pattern: [[0, 4, "root"]] },
    melody: { voice: "music-box", range: [79, 93], rhythm: "sparse", pentatonic: false },
    drums: [{ voice: "heartbeat", patterns: ["xo..............", "xo......xo......"] }],
    master: { echo: { beats: 1.5, feedback: 0.4, mix: 0.28 }, lowpass: 6500 },
  },
};

export const MUSIC_GENRES = Object.keys(MUSIC_GENRE_PROFILES) as MusicGenre[];

// ---------------------------------------------------------------------------------------------------------------
// Spec and theory helpers

const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function parseKey(key: string): { name: string; pc: number } {
  const m = /^([A-Ga-g])([#b]?)$/.exec(String(key).trim());
  if (!m) throw new Error(`key ${JSON.stringify(key)} must be a note name such as C, F# or Bb`);
  const letter = m[1]!.toUpperCase();
  const acc = m[2] ?? "";
  return { name: `${letter}${acc}`, pc: (NOTE_PC[letter]! + (acc === "#" ? 1 : acc === "b" ? -1 : 0) + 12) % 12 };
}

/**
 * FNV-1a of `seed:part` with a murmur3 finalizer, so each part of the piece draws from its own stream. (XOR-ing the
 * raw seed into the start state as well would cancel against its own digit: 3 ^ "3".charCodeAt(0) === 48 for every
 * single-digit seed.)
 */
function streamSeed(seed: number, part: string): number {
  let h = 0x811c9dc5;
  for (const ch of `${seed >>> 0}:${part}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Checks a music spec and fills its defaults (throws on anything out of range). */
export function normalizeMusicSpec(spec: MusicSpec): Required<MusicSpec> & { keyName: string; tonic: number } {
  if (!spec || typeof spec !== "object") throw new Error("music needs {genre, seed, key, mode, bpm, bars}");
  const profile = MUSIC_GENRE_PROFILES[spec.genre];
  if (!profile) throw new Error(`unknown music genre ${JSON.stringify(spec.genre)} (${MUSIC_GENRES.join(", ")})`);
  const seed = Number.isFinite(spec.seed) ? Math.abs(Math.trunc(spec.seed!)) >>> 0 : 1;
  const rng = mulberry32(streamSeed(seed, "setup"));
  const keyRoll = rng();
  const bpmRoll = rng();
  const key = parseKey(spec.key ?? profile.keys[Math.floor(keyRoll * profile.keys.length)]!);
  const mode = spec.mode ?? profile.mode;
  if (!MUSIC_MODES[mode]) throw new Error(`unknown mode ${JSON.stringify(mode)} (${Object.keys(MUSIC_MODES).join(", ")})`);
  const bpm = spec.bpm ?? Math.round(profile.bpm[0] + bpmRoll * (profile.bpm[1] - profile.bpm[0]));
  if (typeof bpm !== "number" || !Number.isFinite(bpm) || bpm < 50 || bpm > 180) throw new Error("bpm must be a number from 50 to 180");
  const bars = spec.bars ?? 8;
  if (!Number.isInteger(bars) || bars < 2 || bars > 16) throw new Error("bars must be a whole number from 2 to 16");
  if ((bars * BEATS_PER_BAR * 60) / bpm > MUSIC_MAX_SECONDS) throw new Error(`the loop would last over ${MUSIC_MAX_SECONDS} s: use fewer bars or a faster bpm`);
  return { genre: spec.genre, seed, key: key.name, keyName: key.name, tonic: key.pc, mode, bpm, bars };
}

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"];

function numeralFor(intervals: readonly number[], degree: number, seventh: boolean): string {
  const at = (k: number): number => intervals[k % 7]! + 12 * Math.floor(k / 7);
  const third = at(degree + 2) - at(degree);
  const fifth = at(degree + 4) - at(degree);
  const base = NUMERALS[degree]!;
  let name = third === 4 ? base : base.toLowerCase();
  if (third === 3 && fifth === 6) name += "°";
  else if (third === 4 && fifth === 8) name += "+";
  if (seventh) name += at(degree + 6) - at(degree) === 11 ? "maj7" : "7";
  return name;
}

/** Pitch nearest to `center` with pitch class `pc`. */
function nearestWithPc(pc: number, center: number): number {
  const base = center - ((((center - pc) % 12) + 12) % 12);
  return center - base > 6 ? base + 12 : base;
}

// ---------------------------------------------------------------------------------------------------------------
// Composer

export function composeMusic(spec: MusicSpec): Composition {
  const s = normalizeMusicSpec(spec);
  const profile = MUSIC_GENRE_PROFILES[s.genre];
  const intervals = MUSIC_MODES[s.mode];
  const scale = intervals.map((iv) => (s.tonic + iv) % 12);
  const at = (k: number): number => s.tonic + intervals[((k % 7) + 7) % 7]! + 12 * Math.floor(k / 7);
  const rngChords = mulberry32(streamSeed(s.seed, "chords"));
  const rngMelody = mulberry32(streamSeed(s.seed, "melody"));
  const rngDrums = mulberry32(streamSeed(s.seed, "drums"));
  const rngFeel = mulberry32(streamSeed(s.seed, "feel"));
  const progression = profile.progressions[Math.floor(rngChords() * profile.progressions.length)]!;
  const swingAt = (beat: number): number => {
    const frac = beat - Math.floor(beat);
    if (Math.abs(frac - 0.5) < 1e-9) return beat + profile.swing * 0.5;
    if (Math.abs(frac - 0.25) < 1e-9 || Math.abs(frac - 0.75) < 1e-9) return beat + profile.swing * 0.25;
    return beat;
  };
  const notes: MusicNote[] = [];
  const hits: MusicHit[] = [];

  // Chords: one per bar (or two bars), voiced near the profile's center with the least movement.
  const chords: Composition["chords"] = [];
  let prevVoicing: number[] | undefined;
  for (let bar = 0; bar < s.bars; bar++) {
    const degree = progression[Math.floor(bar / profile.chordBars) % progression.length]!;
    const tonesPc = [0, 2, 4, ...(profile.sevenths ? [6] : [])].map((k) => ((at(degree + k) % 12) + 12) % 12);
    let best: number[] = [];
    let bestCost = Infinity;
    for (let inv = 0; inv < tonesPc.length; inv++) {
      const order = [...tonesPc.slice(inv), ...tonesPc.slice(0, inv)];
      const voicing: number[] = [];
      let cur = nearestWithPc(order[0]!, profile.chords.center - 5);
      for (const pc of order) {
        while (((cur % 12) + 12) % 12 !== pc) cur++;
        voicing.push(cur);
        cur++;
      }
      const mean = voicing.reduce((x, y) => x + y, 0) / voicing.length;
      const move = prevVoicing ? voicing.reduce((acc, v, i) => acc + Math.abs(v - (prevVoicing![i] ?? v)), 0) : 0;
      const cost = Math.abs(mean - profile.chords.center) * 2 + move;
      if (cost < bestCost) {
        bestCost = cost;
        best = voicing;
      }
    }
    prevVoicing = best;
    chords.push({ bar, degree, numeral: numeralFor(intervals, degree, profile.sevenths), midi: best });
  }

  const chordVoice = profile.chords.voice;
  for (const ch of chords) {
    const t0 = ch.bar * BEATS_PER_BAR;
    if (profile.chords.style === "pad") {
      if (ch.bar % profile.chordBars !== 0) continue;
      const len = Math.min(profile.chordBars, s.bars - ch.bar) * BEATS_PER_BAR;
      for (const m of ch.midi) notes.push({ t: t0, dur: len, midi: m, vel: 0.8, voice: chordVoice });
    } else if (profile.chords.style === "comp") {
      for (const [on, dur, vel] of [
        [0, 2.5, 0.85],
        [2.75, 1.25, 0.65],
      ] as const) {
        for (const m of ch.midi) notes.push({ t: swingAt(t0 + on), dur, midi: m, vel: vel * (0.92 + rngFeel() * 0.08), voice: chordVoice });
      }
    } else if (profile.chords.style === "stabs") {
      for (let k = 0; k < 4; k++) for (const m of ch.midi) notes.push({ t: t0 + k + 0.5, dur: 0.35, midi: m, vel: 0.75, voice: chordVoice });
    } else {
      const tones = [...ch.midi, ch.midi[0]! + 12];
      for (let k = 0; k < 16; k++) notes.push({ t: t0 + k * 0.25, dur: 0.22, midi: tones[k % tones.length]!, vel: k % 4 === 0 ? 0.85 : 0.65, voice: chordVoice });
    }
  }

  // Bass: chord roots, diatonic fifths and octaves in the bass register.
  if (profile.bass) {
    for (const ch of chords) {
      const span = profile.chordBars;
      if (ch.bar % span !== 0 && profile.bass.pattern.some(([, dur]) => dur > BEATS_PER_BAR)) continue;
      const root = nearestWithPc(((at(ch.degree) % 12) + 12) % 12, profile.bass.center);
      const fifthPc = ((at(ch.degree + 4) % 12) + 12) % 12;
      const fifth = nearestWithPc(fifthPc, root + 7);
      for (const [on, dur, role] of profile.bass.pattern) {
        const len = Math.min(dur, (s.bars - ch.bar) * BEATS_PER_BAR - on);
        if (len <= 0) continue;
        notes.push({ t: swingAt(ch.bar * BEATS_PER_BAR + on), dur: len, midi: role === "root" ? root : role === "fifth" ? fifth : root + 12, vel: on === 0 ? 0.95 : 0.8, voice: profile.bass.voice });
      }
    }
  }

  // Melody: a two-bar motif (A) and a contrast (B) in A A' B A'' phrases; chord tones on strong beats.
  const melodyPcs = profile.melody.pentatonic ? pentatonicOf(intervals).map((iv) => (s.tonic + iv) % 12) : scale;
  const [lo, hi] = profile.melody.range;
  const pool: number[] = [];
  for (let m = lo; m <= hi; m++) if (melodyPcs.includes(m % 12)) pool.push(m);
  const rhythms = RHYTHMS[profile.melody.rhythm];
  const pickBar = (): Array<[number, number]> => rhythms[Math.floor(rngMelody() * rhythms.length)]!;
  const pickMotif = (): Array<Array<[number, number]>> => {
    const motif = [pickBar(), pickBar()];
    // A motif of two silent bars would leave the tune empty: the first bar always plays.
    while (motif[0]!.length === 0) motif[0] = pickBar();
    return motif;
  };
  const motifA = pickMotif();
  const motifB = pickMotif();
  const chordPcsAt = (bar: number): number[] => chords[bar]!.midi.map((m) => ((m % 12) + 12) % 12);
  const nearestIndex = (midi: number): number => {
    let best = 0;
    for (let i = 1; i < pool.length; i++) if (Math.abs(pool[i]! - midi) < Math.abs(pool[best]! - midi)) best = i;
    return best;
  };
  /** Nearest chord tone, searching the way the line is moving first and avoiding a repeat of `prev` when it can. */
  const toChordTone = (idx: number, bar: number, way: number, prev: number): number => {
    const pcs = chordPcsAt(bar);
    let fallback = -1;
    for (let d = 0; d < pool.length; d++) {
      for (const cand of d === 0 ? [idx] : [idx + d * way, idx - d * way]) {
        if (cand < 0 || cand >= pool.length || !pcs.includes(pool[cand]! % 12)) continue;
        if (cand !== prev) return cand;
        if (fallback < 0) fallback = cand;
      }
    }
    return fallback >= 0 ? fallback : idx;
  };
  let idx = nearestIndex((lo + hi) / 2);
  let prevIdx = -1;
  let dir = rngMelody() < 0.5 ? -1 : 1;
  const phraseA: number[] = [];
  const phrases = Math.ceil(s.bars / 2);
  for (let p = 0; p < phrases; p++) {
    const letter = ["A", "A", "B", "A"][p % 4]!;
    const motif = letter === "A" ? motifA : motifB;
    let k = 0;
    for (let half = 0; half < 2; half++) {
      const bar = p * 2 + half;
      if (bar >= s.bars) break;
      for (const [on, dur] of motif[half]!) {
        const strong = on === 0 || on === 2 || dur >= 1.5;
        if (letter === "A" && p > 0 && phraseA[k] !== undefined) {
          idx = phraseA[k]!;
          if (rngMelody() < 0.25) idx = Math.max(0, Math.min(pool.length - 1, idx + (rngMelody() < 0.5 ? -1 : 1)));
        } else {
          const step = rngMelody() < 0.7 ? 1 : 2;
          if (rngMelody() < 0.3) dir = -dir;
          idx += dir * step;
          if (idx < 0 || idx >= pool.length) {
            dir = -dir;
            idx = Math.max(0, Math.min(pool.length - 1, idx + 2 * dir * step));
          }
        }
        if (strong) idx = toChordTone(idx, bar, dir, prevIdx);
        prevIdx = idx;
        if (letter === "A" && p === 0) phraseA.push(idx);
        k++;
        notes.push({ t: swingAt(bar * BEATS_PER_BAR + on), dur, midi: pool[idx]!, vel: (strong ? 0.95 : 0.8) * (0.94 + rngMelody() * 0.06), voice: profile.melody.voice });
      }
    }
  }

  // Drums: one pattern variant per voice, x = hit, o = ghost; tiny seeded timing so it does not sound quantized.
  for (const lane of profile.drums ?? []) {
    const pattern = lane.patterns[Math.floor(rngDrums() * lane.patterns.length)]!;
    for (let bar = 0; bar < s.bars; bar++) {
      for (let step = 0; step < 16; step++) {
        const c = pattern[step];
        if (c !== "x" && c !== "o") continue;
        const beat = swingAt(bar * BEATS_PER_BAR + step / 4);
        hits.push({ t: beat + (rngDrums() - 0.5) * 0.01, vel: c === "x" ? 0.9 + rngDrums() * 0.1 : 0.45, voice: lane.voice });
      }
    }
  }
  for (const ex of profile.extras ?? []) {
    for (let bar = 0; bar + ex.everyBars <= s.bars; bar += ex.everyBars) hits.push({ t: bar * BEATS_PER_BAR + ex.atBeat, vel: 1, voice: ex.voice });
  }
  if (profile.master.crackle) {
    const beats = s.bars * BEATS_PER_BAR;
    const count = Math.round(((beats * 60) / s.bpm) * 5);
    for (let i = 0; i < count; i++) hits.push({ t: rngFeel() * beats, vel: 0.3 + rngFeel() * 0.7, voice: "crackle" });
  }

  notes.sort((a, b) => a.t - b.t || a.midi - b.midi);
  hits.sort((a, b) => a.t - b.t);
  return {
    genre: s.genre,
    seed: s.seed,
    key: s.keyName,
    tonic: s.tonic,
    mode: s.mode,
    scale,
    bpm: s.bpm,
    bars: s.bars,
    beatsPerBar: BEATS_PER_BAR,
    seconds: (s.bars * BEATS_PER_BAR * 60) / s.bpm,
    chords,
    melodyVoice: profile.melody.voice,
    notes,
    hits,
  };
}

/** Major pentatonic (1 2 3 5 6) for modes with a major third, minor pentatonic (1 b3 4 5 b7) otherwise; the whole
 * mode when the pentatonic is not inside it (harmonic minor has no b7). */
function pentatonicOf(intervals: readonly number[]): number[] {
  const family = intervals.includes(4) ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10];
  const kept = family.filter((iv) => intervals.includes(iv));
  return kept.length === 5 ? kept : [...intervals];
}

// ---------------------------------------------------------------------------------------------------------------
// Voices

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
const vdb = (vel: number): number => 20 * Math.log10(Math.max(0.05, vel));
const cents = (f: number, c: number): number => f * Math.pow(2, c / 1200);

type Voice = (midi: number, seconds: number, vel: number) => SynthLayer[];

const VOICES: Record<string, Voice> = {
  epiano: (m, s, v) => [{ wave: "fm", freq: hz(m), fm: { ratio: 1, index: 1.3, indexEnd: 0.3 }, attack: 0.004, decay: 0.9, sustain: 0.25, release: 0.35, duration: s + 0.35, gain: -15 + vdb(v), tremolo: { rate: 4.5, depth: 0.15 } }],
  "soft-lead": (m, s, v) => [
    { wave: "triangle", freq: hz(m), vibrato: { rate: 5, depth: 0.06 }, attack: 0.02, decay: 0.3, sustain: 0.6, release: 0.25, duration: s + 0.25, gain: -10 + vdb(v), filter: { type: "lowpass", freq: 2600 } },
    { wave: "sine", freq: hz(m + 12), attack: 0.02, decay: 0.2, sustain: 0.2, release: 0.2, duration: s + 0.2, gain: -24 + vdb(v) },
  ],
  pluck: (m, s, v) => [{ wave: "pluck", freq: hz(m), pluck: { decay: 0.996, brightness: 0.45 }, attack: 0.002, decay: Math.max(0.3, s + 0.15), curve: 1.5, gain: -12 + vdb(v) }],
  bell: (m, _s, v) => [{ wave: "modal", freq: hz(m), modes: [[1, 1, 2.2], [2.756, 0.45, 1.2], [5.404, 0.22, 0.6], [8.933, 0.1, 0.35]], attack: 0.002, decay: 2.2, curve: 1, gain: -12 + vdb(v) }],
  "music-box": (m, _s, v) => [{ wave: "modal", freq: hz(m), modes: [[1, 1, 1.4], [3.01, 0.35, 0.7], [5.95, 0.18, 0.35]], attack: 0.001, decay: 1.4, curve: 1, gain: -12 + vdb(v) }],
  "chip-lead": (m, s, v) => [{ wave: "square", freq: hz(m), duty: 0.25, vibrato: { rate: 6, depth: 0.1 }, attack: 0.004, decay: 0.08, sustain: 0.75, release: 0.03, duration: Math.max(0.05, s), gain: -17 + vdb(v) }],
  "chip-arp": (m, s, v) => [{ wave: "square", freq: hz(m), duty: 0.125, attack: 0.002, decay: 0.06, sustain: 0.5, release: 0.02, duration: Math.max(0.04, s), gain: -26 + vdb(v) }],
  "chip-bass": (m, s, v) => [{ wave: "triangle", freq: hz(m), attack: 0.003, decay: 0.05, sustain: 0.9, release: 0.02, duration: Math.max(0.05, s * 0.9), gain: -9 + vdb(v) }],
  "warm-bass": (m, s, v) => [{ wave: "triangle", freq: hz(m), attack: 0.006, decay: 0.3, sustain: 0.7, release: 0.08, duration: s + 0.08, gain: -12 + vdb(v), filter: { type: "lowpass", freq: 700 } }],
  "pop-bass": (m, s, v) => [{ wave: "saw", freq: hz(m), attack: 0.003, decay: 0.15, sustain: 0.5, release: 0.05, duration: s + 0.05, gain: -15 + vdb(v), filter: { type: "lowpass", freq: 650, q: 1.1 } }],
  sub: (m, s, v) => [{ wave: "sine", freq: hz(m), attack: 0.08, decay: 0.2, sustain: 0.9, release: 0.4, duration: s + 0.4, gain: -15 + vdb(v) }],
  ostinato: (m, s, v) => [{ wave: "saw", freq: hz(m), attack: 0.004, decay: 0.12, sustain: 0.3, release: 0.04, duration: s + 0.04, gain: -17 + vdb(v), filter: { type: "lowpass", freq: 1600 } }],
  strings: (m, s, v) => [-6, 6].map((c) => ({ wave: "saw" as const, freq: cents(hz(m), c), vibrato: { rate: 5, depth: 0.05 }, attack: 0.35, decay: 0.3, sustain: 0.85, release: 0.5, duration: s + 0.5, gain: -23 + vdb(v), filter: { type: "lowpass" as const, freq: 2200 } })),
  pad: (m, s, v) => [-8, 8].map((c) => ({ wave: "saw" as const, freq: cents(hz(m), c), attack: 0.9, decay: 0.5, sustain: 0.9, release: 1.6, duration: s + 1.6, gain: -25 + vdb(v), filter: { type: "lowpass" as const, freq: 1300 } })),
  "dark-pad": (m, s, v) => [-7, 7].map((c) => ({ wave: "saw" as const, freq: cents(hz(m), c), attack: 0.8, decay: 0.5, sustain: 0.9, release: 1.4, duration: s + 1.4, gain: -24 + vdb(v), filter: { type: "lowpass" as const, freq: 800 }, tremolo: { rate: 3, depth: 0.3 } })),
  brass: (m, s, v) => [
    { wave: "saw", freq: hz(m), attack: 0.06, decay: 0.3, sustain: 0.75, release: 0.15, duration: s + 0.15, gain: -16 + vdb(v), filter: { type: "lowpass", freq: 600, freqEnd: 2400 }, vibrato: { rate: 5, depth: 0.04 } },
    { wave: "square", freq: hz(m), duty: 0.5, attack: 0.06, decay: 0.3, sustain: 0.6, release: 0.15, duration: s + 0.15, gain: -24 + vdb(v), filter: { type: "lowpass", freq: 900 } },
  ],
  "saw-lead": (m, s, v) => [{ wave: "saw", freq: hz(m), vibrato: { rate: 5.5, depth: 0.08 }, attack: 0.01, decay: 0.1, sustain: 0.7, release: 0.06, duration: s + 0.06, gain: -17 + vdb(v), filter: { type: "lowpass", freq: 3200 } }],
};

type Drum = (vel: number, secondsPerBeat: number) => SynthLayer[];

const DRUMS: Record<string, Drum> = {
  kick: (v) => [
    { wave: "sine", freq: 130, freqEnd: 45, slideCurve: 0.35, attack: 0.001, decay: 0.3, curve: 1.5, gain: -9 + vdb(v) },
    { wave: "noise", attack: 0.0005, decay: 0.008, gain: -18 + vdb(v), filter: { type: "highpass", freq: 3000 } },
  ],
  "lofi-kick": (v) => [{ wave: "sine", freq: 110, freqEnd: 48, slideCurve: 0.4, attack: 0.002, decay: 0.35, curve: 1.5, gain: -9 + vdb(v) }],
  "lofi-snare": (v) => [
    { wave: "noise", attack: 0.001, decay: 0.16, gain: -13 + vdb(v), filter: { type: "bandpass", freq: 1500, q: 0.6 } },
    { wave: "triangle", freq: 180, freqEnd: 160, attack: 0.001, decay: 0.08, gain: -15 + vdb(v) },
  ],
  "lofi-hat": (v) => [{ wave: "noise", attack: 0.0005, decay: 0.03, curve: 1.5, gain: -22 + vdb(v), filter: { type: "highpass", freq: 5500 } }],
  clap: (v) =>
    [0, 0.011, 0.023].map((start, i) => ({ wave: "noise" as const, start, attack: 0.0005, decay: i === 2 ? 0.12 : 0.02, gain: -13 + vdb(v), filter: { type: "bandpass" as const, freq: 1400, q: 1 } })),
  hat: (v) => [{ wave: "noise", attack: 0.0005, decay: 0.035, curve: 1.5, gain: -19 + vdb(v), filter: { type: "highpass", freq: 7500 } }],
  "chip-kick": (v) => [{ wave: "square", duty: 0.5, freq: 180, freqEnd: 50, slideCurve: 0.5, attack: 0.001, decay: 0.07, gain: -15 + vdb(v), crush: { bits: 6 } }],
  "chip-snare": (v) => [{ wave: "noise", attack: 0.001, decay: 0.09, gain: -17 + vdb(v), crush: { bits: 4, hold: 3 } }],
  "chip-hat": (v) => [{ wave: "noise", attack: 0.0005, decay: 0.025, gain: -22 + vdb(v), crush: { bits: 4, hold: 2 }, filter: { type: "highpass", freq: 6000 } }],
  taiko: (v) => [
    { wave: "sine", freq: 78, freqEnd: 52, slideCurve: 0.6, attack: 0.002, decay: 0.6, curve: 1.5, gain: -10 + vdb(v) },
    { wave: "noise", attack: 0.001, decay: 0.12, gain: -15 + vdb(v), filter: { type: "lowpass", freq: 500 } },
  ],
  "taiko-hi": (v) => [
    { wave: "noise", attack: 0.001, decay: 0.12, gain: -13 + vdb(v), filter: { type: "bandpass", freq: 900, q: 0.8 } },
    { wave: "triangle", freq: 220, freqEnd: 180, attack: 0.001, decay: 0.07, gain: -17 + vdb(v) },
  ],
  swell: (v, spb) => [{ wave: "noise", attack: 4 * spb * 0.92, decay: 0.35, curve: 1.5, gain: -24 + vdb(v), filter: { type: "highpass", freq: 3500 } }],
  heartbeat: (v) => [{ wave: "sine", freq: 62, freqEnd: 46, slideCurve: 0.5, attack: 0.004, decay: 0.2, curve: 1.5, gain: -12 + vdb(v), filter: { type: "lowpass", freq: 200 } }],
  crackle: (v) => [{ wave: "noise", attack: 0.0002, decay: 0.002, gain: -34 + vdb(v), filter: { type: "highpass", freq: 2500 } }],
};

// ---------------------------------------------------------------------------------------------------------------
// Renderer

export interface MusicRender extends Rendered {
  composition: Composition;
}

function addWrapped(buf: Float64Array, x: Float64Array, at: number): void {
  const n = buf.length;
  let j = ((at % n) + n) % n;
  for (let i = 0; i < x.length; i++) {
    buf[j] = buf[j]! + x[i]!;
    if (++j === n) j = 0;
  }
}

/** Runs a stateful per-sample process over `passes` repeats of a periodic signal and keeps the last (steady state). */
function steadyState(x: Float64Array, passes: number, step: (v: number) => number): Float64Array {
  const n = x.length;
  const out = new Float64Array(n);
  for (let p = 0; p < passes; p++) {
    const last = p === passes - 1;
    for (let i = 0; i < n; i++) {
      const y = step(x[i]!);
      if (last) out[i] = y;
    }
  }
  return out;
}

function echoWrapped(x: Float64Array, delay: number, feedback: number, mix: number): Float64Array {
  const n = x.length;
  const d = Math.max(1, Math.min(n - 1, delay));
  const fb = Math.min(0.9, Math.max(0, feedback));
  // The echo tail falls 60 dB after d * ln(1000) / ln(1/fb) samples; run enough loops for it to settle.
  const tail = fb > 0 ? (d * Math.log(1000)) / Math.log(1 / fb) : d;
  const passes = Math.min(8, 2 + Math.ceil(tail / n));
  const line = new Float64Array(d);
  let pos = 0;
  return steadyState(x, passes, (v) => {
    const delayed = line[pos]!;
    line[pos] = v + fb * delayed;
    pos = (pos + 1) % d;
    return v + mix * delayed;
  });
}

function filterWrapped(x: Float64Array, type: "lowpass" | "highpass", freq: number, fs: number): Float64Array {
  const c = biquadCoeffs(type, freq, fs, Math.SQRT1_2);
  const st = new BiquadState();
  return steadyState(x, 3, (v) => st.process(c, v));
}

/** Soft knee: unchanged below 70% of the ceiling, then eased into it (tanh), so drum peaks stop at the ceiling. */
function softLimit(x: Float32Array, ceiling: number): void {
  const k = ceiling * 0.7;
  const room = ceiling - k;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    const a = Math.abs(v);
    if (a > k) x[i] = Math.sign(v) * (k + room * Math.tanh((a - k) / room));
  }
}

/** Renders a music loop: exactly `bars` whole bars long, seamless, at the loudness target under the peak ceiling. */
export function renderMusic(spec: MusicSpec, opts: { lufs?: number; peak?: number; sampleRate?: number } = {}): MusicRender {
  const comp = composeMusic(spec);
  const profile = MUSIC_GENRE_PROFILES[comp.genre];
  const fs = opts.sampleRate ?? SAMPLE_RATE;
  const spb = 60 / comp.bpm;
  const n = Math.round(comp.seconds * fs);
  const buf = new Float64Array(n);
  let voiceIndex = 0;
  const rngFor = (): (() => number) => mulberry32(streamSeed(comp.seed, `voice-${voiceIndex++}`));
  for (const note of comp.notes) {
    const voice = VOICES[note.voice];
    if (!voice) throw new Error(`no voice ${note.voice}`);
    for (const layer of voice(note.midi, note.dur * spb, note.vel)) {
      const x = renderLayer(layer, fs, rngFor());
      addWrapped(buf, x, Math.round((note.t * spb + (layer.start ?? 0)) * fs));
    }
  }
  for (const hit of comp.hits) {
    const drum = DRUMS[hit.voice];
    if (!drum) throw new Error(`no drum ${hit.voice}`);
    for (const layer of drum(hit.vel, spb)) {
      const x = renderLayer(layer, fs, rngFor());
      addWrapped(buf, x, Math.round((hit.t * spb + (layer.start ?? 0)) * fs));
    }
  }
  let mix: Float64Array = buf;
  if (profile.master.echo) mix = echoWrapped(mix, Math.round(profile.master.echo.beats * spb * fs), profile.master.echo.feedback, profile.master.echo.mix);
  if (profile.master.lowpass) mix = filterWrapped(mix, "lowpass", profile.master.lowpass, fs);
  // 30 Hz high-pass: removes DC and rumble that phone and laptop speakers cannot play anyway.
  mix = filterWrapped(mix, "highpass", 30, fs);

  const samples = Float32Array.from(mix);
  const target = opts.lufs ?? DEFAULT_LUFS;
  const ceilingDb = opts.peak ?? DEFAULT_PEAK_DB;
  const ceiling = Math.pow(10, ceilingDb / 20);
  if (!(peakDb(samples) > -120)) throw new Error("music renders silence");
  for (let pass = 0; pass < 6; pass++) {
    const g = Math.pow(10, (target - integratedLoudness(samples, fs)) / 20);
    for (let i = 0; i < n; i++) samples[i] = samples[i]! * g;
    if (peakDb(samples) <= ceilingDb) break;
    softLimit(samples, ceiling);
  }
  const p = peakDb(samples);
  if (p > ceilingDb) {
    const k = Math.pow(10, (ceilingDb - p) / 20);
    for (let i = 0; i < n; i++) samples[i] = samples[i]! * k;
  }
  return { samples, sampleRate: fs, lufs: integratedLoudness(samples, fs), peakDb: peakDb(samples), composition: comp };
}
