/**
 * Audio DSP for sfx_build (ADR-014): biquad filters, ITU-R BS.1770 loudness, level and loop measurements, a seeded
 * generator. Biquad formulas follow the W3C Web Audio API (BiquadFilterNode); RGblox uses the linear-Q form
 * (alpha = sin(w0) / 2Q) for every type and S = 1 for shelves. The K-weighting filters are designed by the bilinear
 * transform from the analog prototypes whose constants libebur128 (MIT) publishes; at 48 kHz they equal the BS.1770
 * coefficient tables (tests/sfx.test.ts).
 */

export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export type FilterType = "lowpass" | "highpass" | "bandpass" | "notch" | "allpass" | "peaking" | "lowshelf" | "highshelf";

export const FILTER_TYPES: readonly FilterType[] = ["lowpass", "highpass", "bandpass", "notch", "allpass", "peaking", "lowshelf", "highshelf"];

/** Normalized biquad coefficients (divided by a0). f0 is clamped inside (1 Hz, Nyquist). */
export function biquadCoeffs(type: FilterType, f0: number, fs: number, q = Math.SQRT1_2, gainDb = 0): Biquad {
  const f = Math.min(Math.max(f0, 1), fs / 2 - 1);
  const w0 = (2 * Math.PI * f) / fs;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * Math.max(q, 1e-4));
  const A = Math.pow(10, gainDb / 40);
  const alphaS = (sin / 2) * Math.SQRT2;
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  switch (type) {
    case "lowpass":
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "highpass":
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "bandpass":
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "notch":
      b0 = 1;
      b1 = -2 * cos;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "allpass":
      b0 = 1 - alpha;
      b1 = -2 * cos;
      b2 = 1 + alpha;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case "peaking":
      b0 = 1 + alpha * A;
      b1 = -2 * cos;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos;
      a2 = 1 - alpha / A;
      break;
    case "lowshelf": {
      const k = 2 * alphaS * Math.sqrt(A);
      b0 = A * (A + 1 - (A - 1) * cos + k);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - k);
      a0 = A + 1 + (A - 1) * cos + k;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - k;
      break;
    }
    case "highshelf": {
      const k = 2 * alphaS * Math.sqrt(A);
      b0 = A * (A + 1 + (A - 1) * cos + k);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - k);
      a0 = A + 1 - (A - 1) * cos + k;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - k;
      break;
    }
    default:
      throw new Error(`unknown filter type ${String(type)}`);
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Direct form I state for one channel. */
export class BiquadState {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  process(c: Biquad, x: number): number {
    const y = c.b0 * x + c.b1 * this.x1 + c.b2 * this.x2 - c.a1 * this.y1 - c.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = Math.abs(y) < 1e-30 ? 0 : y;
    return this.y1;
  }
}

export function filterInPlace(x: Float32Array | Float64Array, c: Biquad): void {
  const st = new BiquadState();
  for (let i = 0; i < x.length; i++) x[i] = st.process(c, x[i]!);
}

/** ITU-R BS.1770 K-weighting at sample rate fs: [high shelf, high-pass]. */
export function kWeighting(fs: number): [Biquad, Biquad] {
  // Analog prototype constants as published in libebur128 (MIT), an implementation of BS.1770 / EBU R 128.
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const hp: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [shelf, hp];
}

/**
 * Integrated loudness in LUFS of a mono signal (ITU-R BS.1770): K-weighting, 400 ms blocks every 100 ms, absolute
 * gate -70 LKFS, relative gate -10 LU. A clip shorter than one block is measured ungated over its whole length.
 * Silence returns -Infinity.
 */
export function integratedLoudness(x: Float32Array, fs: number): number {
  const [shelf, hp] = kWeighting(fs);
  const y = new Float64Array(x.length);
  const s1 = new BiquadState();
  const s2 = new BiquadState();
  for (let i = 0; i < x.length; i++) y[i] = s2.process(hp, s1.process(shelf, x[i]!));
  const lk = (ms: number): number => (ms > 0 ? -0.691 + 10 * Math.log10(ms) : -Infinity);
  const block = Math.round(0.4 * fs);
  const hop = Math.round(0.1 * fs);
  if (y.length < block) {
    let sum = 0;
    for (const v of y) sum += v * v;
    return y.length ? lk(sum / y.length) : -Infinity;
  }
  const blocks: number[] = [];
  for (let start = 0; start + block <= y.length; start += hop) {
    let sum = 0;
    for (let i = start; i < start + block; i++) sum += y[i]! * y[i]!;
    blocks.push(sum / block);
  }
  const abs = blocks.filter((z) => lk(z) > -70);
  if (!abs.length) return -Infinity;
  const rel = lk(abs.reduce((s, z) => s + z, 0) / abs.length) - 10;
  const kept = abs.filter((z) => lk(z) > rel);
  return lk(kept.reduce((s, z) => s + z, 0) / kept.length);
}

/** Sample peak in dBFS (-Infinity for silence). */
export function peakDb(x: Float32Array): number {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  return m > 0 ? 20 * Math.log10(m) : -Infinity;
}

export function dcOffset(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v;
  return x.length ? s / x.length : 0;
}

/**
 * The envelope at its ends, in 10 ms RMS windows (ADR-041): how long the sound waits before it reaches -30 dB of its
 * loudest window (dead air at the start makes a cue feel late), and how loud its last window is against the loudest
 * (a one-shot that ends near full level is cut off, not decayed).
 */
export function envelopeEnds(x: Float32Array, sampleRate: number): { onsetMs: number; tailDb: number } {
  const w = Math.max(1, Math.round(sampleRate * 0.01));
  const rms: number[] = [];
  for (let i = 0; i < x.length; i += w) {
    let s = 0;
    const end = Math.min(x.length, i + w);
    for (let j = i; j < end; j++) s += x[j]! ** 2;
    rms.push(Math.sqrt(s / (end - i)));
  }
  const top = Math.max(0, ...rms);
  if (top === 0) return { onsetMs: 0, tailDb: -Infinity };
  const onset = rms.findIndex((v) => v > top * 0.0316);
  return { onsetMs: onset * 10, tailDb: 20 * Math.log10(Math.max(rms[rms.length - 1]!, 1e-9) / top) };
}

/**
 * How hard a loop jumps where its end meets its start, relative to the signal's own sample-to-sample movement: the
 * wrap's step in value plus its step in slope, over the RMS step inside the sound. About 1 means the seam is as smooth
 * as the rest; a click stands out many times above it (noise moves a lot between samples, a low tone very little).
 */
export function loopSeam(x: Float32Array): number {
  const n = x.length;
  if (n < 4) return 0;
  let sum = 0;
  for (let i = 1; i < n; i++) sum += (x[i]! - x[i - 1]!) ** 2;
  const typical = Math.sqrt(sum / (n - 1));
  if (typical === 0) return x[0] === x[n - 1] ? 0 : Infinity;
  const jump = Math.abs(x[0]! - x[n - 1]!);
  const slope = Math.abs(x[1]! - x[0]! - (x[n - 1]! - x[n - 2]!));
  return (jump + slope / 2) / typical;
}

/** Seeded 32-bit generator (mulberry32 idea): deterministic floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Magnitude-weighted mean frequency (Hz) over Hann-windowed 2048-sample frames. */
export function spectralCentroid(x: Float32Array, fs: number): number {
  const N = 2048;
  if (x.length < N) {
    const padded = new Float32Array(N);
    padded.set(x);
    x = padded;
  }
  let num = 0;
  let den = 0;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let start = 0; start + N <= x.length; start += N / 2) {
    for (let i = 0; i < N; i++) {
      re[i] = x[start + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const mag = Math.hypot(re[k]!, im[k]!);
      num += mag * ((k * fs) / N);
      den += mag;
    }
  }
  return den > 0 ? num / den : 0;
}

/** In-place iterative radix-2 FFT (length must be a power of two). */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k]!;
        const ui = im[i + k]!;
        const vr = re[i + k + len / 2]! * cr - im[i + k + len / 2]! * ci;
        const vi = re[i + k + len / 2]! * ci + im[i + k + len / 2]! * cr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}
