import { biquadCoeffs, BiquadState, integratedLoudness, mulberry32, peakDb, type Biquad, type FilterType } from "./dsp.ts";

/**
 * RGblox's sound synthesizer (ADR-014). A recipe is layers mixed at their start times; each layer is a source
 * (oscillator, noise, two-operator FM, plucked string or decaying modal partials) shaped by a pitch path, an envelope,
 * an optional swept biquad, tremolo, drive and bit crush. The mix gets an optional echo, a DC blocker, a seamless loop
 * crossfade or short edge fades, then one gain that meets the loudness target without passing the peak ceiling.
 * Ideas, not code: sfxr's slide/envelope/filter set (Pettersson 2007), FM (Chowning 1973), plucked strings
 * (Karplus and Strong 1983), PolyBLEP for band-limited edges, the Voss-McCartney pink noise scheme.
 */

export const SAMPLE_RATE = 48_000;
export const DEFAULT_LUFS = -18;
export const DEFAULT_PEAK_DB = -1;
export const MAX_SECONDS = 30;

export type Wave = "sine" | "triangle" | "square" | "saw" | "noise" | "pink" | "brown" | "fm" | "pluck" | "modal";
export const WAVES: readonly Wave[] = ["sine", "triangle", "square", "saw", "noise", "pink", "brown", "fm", "pluck", "modal"];

export interface SynthLayer {
  wave: Wave;
  /** Hz at the start (pitched sources). */
  freq?: number;
  /** Hz at the end of the layer: an exponential glide. */
  freqEnd?: number;
  /** Glide shape: progress^curve (1 = even in pitch, > 1 = late drop, < 1 = early). */
  slideCurve?: number;
  /** Vibrato: rate Hz, depth in semitones. */
  vibrato?: { rate: number; depth: number };
  /** Arpeggio: from each time (s), pitch is raised by the semitones given. */
  steps?: Array<[number, number]>;
  /** Square pulse width (0.05-0.95) at the start and end. */
  duty?: number;
  dutyEnd?: number;
  /** FM: modulator at freq x ratio; index in radians, swept to indexEnd. */
  fm?: { ratio: number; index: number; indexEnd?: number };
  /** Modal partials: [frequency ratio, amplitude, seconds to -60 dB]. */
  modes?: Array<[number, number, number]>;
  /** Plucked string: feedback (0.9-0.9999) and brightness (0-1). */
  pluck?: { decay?: number; brightness?: number };
  /** Envelope in seconds; sustain is a level (0-1). */
  attack?: number;
  hold?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  /** Envelope exponent for the decay and release (default 2: falls fast, tails off). */
  curve?: number;
  /** Layer gain in dB. */
  gain?: number;
  /** Start time of the layer in the sound (s). */
  start?: number;
  /** Layer length (s); default attack + hold + decay (+ release when sustained). */
  duration?: number;
  filter?: { type: FilterType; freq: number; freqEnd?: number; q?: number; gain?: number };
  tremolo?: { rate: number; depth: number };
  /** Soft clip drive (0 = clean). */
  drive?: number;
  /** Bit crush: bit depth and sample-and-hold length in samples. */
  crush?: { bits?: number; hold?: number };
}

export interface SynthRecipe {
  layers: SynthLayer[];
  /** Total length (s); default the end of the last layer. */
  duration?: number;
  echo?: { delay: number; feedback: number; mix: number };
  /** Crossfade the tail into the head so the sound loops without a seam. */
  loop?: boolean;
  seed?: number;
  /** Integrated loudness target in LUFS (default -18). */
  lufs?: number;
  /** Sample-peak ceiling in dBFS (default -1). */
  peak?: number;
}

export interface Rendered {
  samples: Float32Array;
  sampleRate: number;
  lufs: number;
  peakDb: number;
}

function layerLength(l: SynthLayer): number {
  if (typeof l.duration === "number") return Math.max(0.005, l.duration);
  const a = l.attack ?? 0.004;
  const h = l.hold ?? 0;
  const d = l.decay ?? 0.25;
  const sustained = (l.sustain ?? 0) > 0;
  return a + h + d + (sustained ? (l.release ?? 0.08) : 0);
}

/** Envelope level at time t (s) of a layer that lasts len seconds. */
function envelope(l: SynthLayer, t: number, len: number): number {
  const a = Math.max(0, l.attack ?? 0.004);
  const h = Math.max(0, l.hold ?? 0);
  const d = Math.max(1e-4, l.decay ?? 0.25);
  const s = Math.min(1, Math.max(0, l.sustain ?? 0));
  const r = Math.max(1e-4, l.release ?? 0.08);
  const curve = Math.max(0.25, l.curve ?? 2);
  if (t < a) return t / a;
  if (t < a + h) return 1;
  const relStart = len - r;
  let level: number;
  if (t < a + h + d) {
    const u = (t - a - h) / d;
    level = s + (1 - s) * Math.pow(1 - u, curve);
  } else level = s;
  if (s > 0 && t >= relStart) {
    const u = Math.min(1, (t - relStart) / r);
    level *= Math.pow(1 - u, curve);
  }
  return level;
}

/** PolyBLEP correction for a unit step at phase t (0-1) with phase increment dt. */
function blep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

function hashSeed(seed: number, index: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (index + 0x7f4a7c15), 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  return Math.imul(h, 0xc2b2ae35) >>> 0;
}

/** Renders one layer (a voice) at `fs`; music.ts plays its notes through this. */
export function renderLayer(l: SynthLayer, fs: number, rng: () => number): Float64Array {
  const len = Math.min(MAX_SECONDS, layerLength(l));
  const n = Math.max(1, Math.round(len * fs));
  const out = new Float64Array(n);
  const f0 = Math.max(1, l.freq ?? 440);
  const f1 = Math.max(1, l.freqEnd ?? f0);
  const slideCurve = Math.max(0.1, l.slideCurve ?? 1);
  const steps = (l.steps ?? []).slice().sort((x, y) => x[0] - y[0]);
  const gain = Math.pow(10, (l.gain ?? 0) / 20);
  let phase = 0;
  let modPhase = 0;
  // Noise state
  const pinkRows = new Float64Array(8);
  let pinkCounter = 0;
  let pinkSum = 0;
  for (let i = 0; i < 8; i++) {
    pinkRows[i] = rng() * 2 - 1;
    pinkSum += pinkRows[i]!;
  }
  let brown = 0;
  // Plucked string state
  let ring: Float64Array | undefined;
  let ringPos = 0;
  if (l.wave === "pluck") {
    const size = Math.max(2, Math.round(fs / f0));
    ring = new Float64Array(size);
    for (let i = 0; i < size; i++) ring[i] = rng() * 2 - 1;
  }
  const modes = l.wave === "modal" ? (l.modes?.length ? l.modes : [[1, 1, len]] as Array<[number, number, number]>).map(([ratio, amp, t60]) => ({ ratio, amp, k: 6.907755 / Math.max(0.01, t60), ph: rng() * 2 * Math.PI })) : [];
  const filt = l.filter;
  const fstate = new BiquadState();
  let coeffs: Biquad | undefined;
  let held = 0;
  const holdN = Math.max(1, Math.round(l.crush?.hold ?? 1));
  const levels = l.crush?.bits ? Math.pow(2, Math.max(1, Math.min(16, l.crush.bits)) - 1) : 0;
  const drive = Math.max(0, l.drive ?? 0);
  const driveNorm = drive > 0 ? Math.tanh(1 + drive) : 1;

  for (let i = 0; i < n; i++) {
    const t = i / fs;
    const u = n > 1 ? i / (n - 1) : 0;
    let freq = f0 * Math.pow(f1 / f0, Math.pow(u, slideCurve));
    let semis = 0;
    for (const [at, st] of steps) if (t >= at) semis = st;
    if (l.vibrato) semis += l.vibrato.depth * Math.sin(2 * Math.PI * l.vibrato.rate * t);
    if (semis) freq *= Math.pow(2, semis / 12);
    const dt = Math.min(0.49, freq / fs);
    let s: number;
    switch (l.wave) {
      case "sine":
        s = Math.sin(2 * Math.PI * phase);
        break;
      case "triangle":
        s = 2 * Math.abs(2 * phase - 1) - 1;
        break;
      case "square": {
        const duty = Math.min(0.95, Math.max(0.05, (l.duty ?? 0.5) + ((l.dutyEnd ?? l.duty ?? 0.5) - (l.duty ?? 0.5)) * u));
        s = phase < duty ? 1 : -1;
        s += blep(phase, dt);
        s -= blep((phase + 1 - duty) % 1, dt);
        break;
      }
      case "saw":
        s = 2 * phase - 1 - blep(phase, dt);
        break;
      case "noise":
        s = rng() * 2 - 1;
        break;
      case "pink": {
        pinkCounter = (pinkCounter + 1) & 0xff;
        let k = 0;
        while (k < 7 && ((pinkCounter >> k) & 1) === 0) k++;
        pinkSum -= pinkRows[k]!;
        pinkRows[k] = rng() * 2 - 1;
        pinkSum += pinkRows[k]!;
        s = (pinkSum + (rng() * 2 - 1)) / 9;
        break;
      }
      case "brown":
        brown = brown * 0.996 + (rng() * 2 - 1) * 0.06;
        s = brown * 3;
        break;
      case "fm": {
        const idx = (l.fm?.index ?? 2) + ((l.fm?.indexEnd ?? l.fm?.index ?? 2) - (l.fm?.index ?? 2)) * u;
        s = Math.sin(2 * Math.PI * phase + idx * Math.sin(2 * Math.PI * modPhase));
        modPhase += (freq * (l.fm?.ratio ?? 2)) / fs;
        modPhase -= Math.floor(modPhase);
        break;
      }
      case "pluck": {
        const r = ring!;
        const next = (ringPos + 1) % r.length;
        const b = Math.min(1, Math.max(0, l.pluck?.brightness ?? 0.5));
        const fb = Math.min(0.9999, Math.max(0.9, l.pluck?.decay ?? 0.995));
        s = r[ringPos]!;
        r[ringPos] = fb * (b * r[ringPos]! + (1 - b) * 0.5 * (r[ringPos]! + r[next]!));
        ringPos = next;
        break;
      }
      case "modal": {
        s = 0;
        for (const m of modes) s += m.amp * Math.exp(-m.k * t) * Math.sin(2 * Math.PI * f0 * m.ratio * t + m.ph);
        break;
      }
      default:
        throw new Error(`unknown wave ${String(l.wave)}`);
    }
    phase += freq / fs;
    phase -= Math.floor(phase);
    if (filt) {
      if (i % 16 === 0 || !coeffs) {
        const fc = filt.freq * Math.pow((filt.freqEnd ?? filt.freq) / filt.freq, u);
        coeffs = biquadCoeffs(filt.type, fc, fs, filt.q ?? Math.SQRT1_2, filt.gain ?? 0);
      }
      s = fstate.process(coeffs, s);
    }
    if (drive > 0) s = Math.tanh(s * (1 + drive)) / driveNorm;
    if (levels) s = Math.round(s * levels) / levels;
    if (holdN > 1) {
      if (i % holdN === 0) held = s;
      s = held;
    }
    let amp = envelope(l, t, len) * gain;
    if (l.tremolo) amp *= 1 - Math.min(1, Math.max(0, l.tremolo.depth)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * l.tremolo.rate * t));
    out[i] = s * amp;
  }
  return out;
}

/** Renders a recipe to 48 kHz mono samples normalized to its loudness target under its peak ceiling. */
export function renderRecipe(recipe: SynthRecipe, opts: { seed?: number; sampleRate?: number } = {}): Rendered {
  const fs = opts.sampleRate ?? SAMPLE_RATE;
  if (!recipe.layers?.length) throw new Error("recipe has no layers");
  const seed = (recipe.seed ?? opts.seed ?? 1) >>> 0;
  const end = Math.max(...recipe.layers.map((l) => Math.max(0, l.start ?? 0) + layerLength(l)));
  const total = Math.min(MAX_SECONDS, Math.max(0.02, recipe.duration ?? end));
  const n = Math.round(total * fs);
  const mix = new Float64Array(n);
  recipe.layers.forEach((l, idx) => {
    const buf = renderLayer(l, fs, mulberry32(hashSeed(seed, idx)));
    const at = Math.round(Math.max(0, l.start ?? 0) * fs);
    for (let i = 0; i < buf.length && at + i < n; i++) mix[at + i] = mix[at + i]! + buf[i]!;
  });
  if (recipe.echo) {
    const d = Math.max(1, Math.round(Math.max(0.01, recipe.echo.delay) * fs));
    const fb = Math.min(0.9, Math.max(0, recipe.echo.feedback));
    const wet = Math.min(1, Math.max(0, recipe.echo.mix));
    const line = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const delayed = i >= d ? mix[i - d]! + fb * line[i - d]! : 0;
      line[i] = delayed;
    }
    for (let i = 0; i < n; i++) mix[i] = mix[i]! + wet * line[i]!;
  }
  // DC blocker: a 20 Hz high-pass keeps asymmetric waves and integrated noise centred.
  const dc = biquadCoeffs("highpass", 20, fs, Math.SQRT1_2);
  const dcs = new BiquadState();
  for (let i = 0; i < n; i++) mix[i] = dcs.process(dc, mix[i]!);
  let out: Float64Array;
  if (recipe.loop) {
    const fade = Math.min(Math.round(0.25 * fs), Math.floor(n / 4));
    out = new Float64Array(n - fade);
    out.set(mix.subarray(0, n - fade));
    for (let i = 0; i < fade; i++) {
      const w = (i + 0.5) / fade;
      out[i] = mix[i]! * Math.sin((w * Math.PI) / 2) + mix[n - fade + i]! * Math.cos((w * Math.PI) / 2);
    }
  } else {
    out = mix;
    const fin = Math.min(Math.round(0.002 * fs), n >> 2);
    const fout = Math.min(Math.round(0.008 * fs), n >> 2);
    for (let i = 0; i < fin; i++) out[i] = out[i]! * (i / fin);
    for (let i = 0; i < fout; i++) out[n - 1 - i] = out[n - 1 - i]! * (i / fout);
  }
  const samples = Float32Array.from(out);
  const raw = integratedLoudness(samples, fs);
  const rawPeak = peakDb(samples);
  if (!Number.isFinite(raw) || !Number.isFinite(rawPeak) || rawPeak < -120) throw new Error("recipe renders silence");
  const target = recipe.lufs ?? DEFAULT_LUFS;
  const ceiling = recipe.peak ?? DEFAULT_PEAK_DB;
  const gainDb = Math.min(target - raw, ceiling - rawPeak);
  const g = Math.pow(10, gainDb / 20);
  for (let i = 0; i < samples.length; i++) samples[i] = samples[i]! * g;
  // Float32 rounding can nudge the peak a hair over the ceiling: trim it.
  const p = peakDb(samples);
  if (p > ceiling) {
    const k = Math.pow(10, (ceiling - p) / 20);
    for (let i = 0; i < samples.length; i++) samples[i] = samples[i]! * k;
  }
  return { samples, sampleRate: fs, lufs: integratedLoudness(samples, fs), peakDb: peakDb(samples) };
}
