import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { biquadCoeffs, dcOffset, integratedLoudness, kWeighting, loopSeam, peakDb, type Biquad } from "../src/core/audio/dsp.ts";
import { renderRecipe, SAMPLE_RATE, type SynthRecipe } from "../src/core/audio/synth.ts";
import { decodeWav, encodeWav } from "../src/core/audio/wav.ts";

const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** |H(e^{jw})| of a normalized biquad. */
function gainAt(c: Biquad, w: number): number {
  const re = (cs: number[], k: number): number => cs.reduce((s, v, i) => s + v * Math.cos(-k * i), 0);
  const im = (cs: number[], k: number): number => cs.reduce((s, v, i) => s + v * Math.sin(-k * i), 0);
  const num = [c.b0, c.b1, c.b2];
  const den = [1, c.a1, c.a2];
  return Math.hypot(re(num, w), im(num, w)) / Math.hypot(re(den, w), im(den, w));
}

function sine(freq: number, amp: number, seconds: number, fs = SAMPLE_RATE): Float32Array {
  const x = new Float32Array(Math.round(seconds * fs));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * freq * i) / fs);
  return x;
}

describe("audio DSP core (ADR-014)", () => {
  it("biquads follow the Web Audio formulas: lowpass passes DC and stops Nyquist, bandpass peaks at unity", () => {
    const lp = biquadCoeffs("lowpass", 1000, 48000, Math.SQRT1_2);
    assert.ok(Math.abs(gainAt(lp, 0) - 1) < 1e-9);
    assert.ok(gainAt(lp, Math.PI) < 1e-9);
    const hp = biquadCoeffs("highpass", 1000, 48000, Math.SQRT1_2);
    assert.ok(gainAt(hp, 0) < 1e-9);
    assert.ok(Math.abs(gainAt(hp, Math.PI) - 1) < 1e-9);
    const bp = biquadCoeffs("bandpass", 2000, 48000, 4);
    assert.ok(Math.abs(gainAt(bp, (2 * Math.PI * 2000) / 48000) - 1) < 1e-9);
    const pk = biquadCoeffs("peaking", 3000, 48000, 1, 6);
    assert.ok(Math.abs(20 * Math.log10(gainAt(pk, (2 * Math.PI * 3000) / 48000)) - 6) < 1e-6);
  });

  it("K-weighting at 48 kHz equals the ITU-R BS.1770 coefficient tables", () => {
    const [shelf, hp] = kWeighting(48000);
    const close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
    assert.ok(close(shelf.b0, 1.53512485958697) && close(shelf.b1, -2.69169618940638) && close(shelf.b2, 1.19839281085285), JSON.stringify(shelf));
    assert.ok(close(shelf.a1, -1.69065929318241) && close(shelf.a2, 0.73248077421585), JSON.stringify(shelf));
    assert.ok(close(hp.b0, 1) && close(hp.b1, -2) && close(hp.b2, 1), JSON.stringify(hp));
    assert.ok(close(hp.a1, -1.99004745483398) && close(hp.a2, 0.99007225036621), JSON.stringify(hp));
  });

  it("a 997 Hz sine at -20 dBFS peak reads -23.0 LUFS; silence and short clips are handled", () => {
    const l = integratedLoudness(sine(997, 0.1, 5), SAMPLE_RATE);
    assert.ok(Math.abs(l - -23.0) < 0.1, String(l));
    assert.equal(integratedLoudness(new Float32Array(48000), SAMPLE_RATE), -Infinity);
    const short = integratedLoudness(sine(997, 0.1, 0.1), SAMPLE_RATE);
    assert.ok(Math.abs(short - -23.0) < 0.3, `ungated short clip ${short}`);
  });

  it("WAV round trip keeps 16-bit samples; 24-bit and float WAVs decode", () => {
    const x = sine(440, 0.5, 0.25);
    const bytes = encodeWav(x, SAMPLE_RATE);
    assert.equal(Buffer.from(bytes.subarray(0, 4)).toString("ascii"), "RIFF");
    const d = decodeWav(bytes);
    assert.deepEqual([d.sampleRate, d.channels, d.bits, d.float, d.frames], [48000, 1, 16, false, x.length]);
    let worst = 0;
    for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(d.data[0]![i]! - x[i]!));
    assert.ok(worst <= 1 / 32767 + 1e-9, String(worst));
    // Hand-built 24-bit stereo and 32-bit float mono files.
    const wav = (fmt: number, bits: number, channels: number, payload: Buffer): Uint8Array => {
      const h = Buffer.alloc(44);
      h.write("RIFF", 0, "ascii");
      h.writeUInt32LE(36 + payload.length, 4);
      h.write("WAVEfmt ", 8, "ascii");
      h.writeUInt32LE(16, 16);
      h.writeUInt16LE(fmt, 20);
      h.writeUInt16LE(channels, 22);
      h.writeUInt32LE(44100, 24);
      h.writeUInt32LE((44100 * channels * bits) / 8, 28);
      h.writeUInt16LE((channels * bits) / 8, 32);
      h.writeUInt16LE(bits, 34);
      h.write("data", 36, "ascii");
      h.writeUInt32LE(payload.length, 40);
      return new Uint8Array(Buffer.concat([h, payload]));
    };
    const p24 = Buffer.alloc(6);
    p24.writeIntLE(4194304, 0, 3); // +0.5 left
    p24.writeIntLE(-8388608, 3, 3); // -1 right
    const d24 = decodeWav(wav(1, 24, 2, p24));
    assert.deepEqual([d24.channels, d24.bits, d24.sampleRate], [2, 24, 44100]);
    assert.ok(Math.abs(d24.data[0]![0]! - 0.5) < 1e-6 && d24.data[1]![0] === -1);
    const pf = Buffer.alloc(8);
    pf.writeFloatLE(0.25, 0);
    pf.writeFloatLE(-0.75, 4);
    const df = decodeWav(wav(3, 32, 1, pf));
    assert.equal(df.float, true);
    assert.deepEqual([...df.data[0]!], [0.25, -0.75]);
    assert.throws(() => decodeWav(new Uint8Array([1, 2, 3])), /not a RIFF\/WAVE file/);
  });

  it("renders deterministically: same recipe and seed, same bytes; another seed changes noise", () => {
    const recipe: SynthRecipe = { layers: [{ wave: "noise", decay: 0.3, filter: { type: "bandpass", freq: 1500, freqEnd: 400, q: 2 } }, { wave: "square", freq: 300, freqEnd: 120, duty: 0.3, decay: 0.25 }] };
    const a = sha(encodeWav(renderRecipe(recipe, { seed: 5 }).samples, SAMPLE_RATE));
    const b = sha(encodeWav(renderRecipe(recipe, { seed: 5 }).samples, SAMPLE_RATE));
    const c = sha(encodeWav(renderRecipe(recipe, { seed: 6 }).samples, SAMPLE_RATE));
    assert.equal(a, b);
    assert.notEqual(a, c);
  });

  it("normalizes to the loudness target under the peak ceiling, with no DC offset", () => {
    const r = renderRecipe({ layers: [{ wave: "saw", freq: 220, attack: 0.01, decay: 0.6, sustain: 0.5, release: 0.2, duration: 1.2 }, { wave: "square", freq: 110, duty: 0.2, attack: 0.01, sustain: 0.6, duration: 1.2, gain: -6 }] });
    assert.equal(r.sampleRate, 48000);
    assert.ok(Math.abs(r.lufs - -18) < 0.5, String(r.lufs));
    assert.ok(r.peakDb <= -1 + 1e-6, String(r.peakDb));
    assert.ok(Math.abs(peakDb(r.samples) - r.peakDb) < 1e-6);
    assert.ok(Math.abs(dcOffset(r.samples)) < 0.001, String(dcOffset(r.samples)));
    const quiet = renderRecipe({ lufs: -24, layers: [{ wave: "sine", freq: 660, attack: 0.02, sustain: 1, duration: 1 }] });
    assert.ok(Math.abs(quiet.lufs - -24) < 0.5, String(quiet.lufs));
  });

  it("loops are seamless and every layer kind renders", () => {
    const loop = renderRecipe({ loop: true, duration: 3, layers: [{ wave: "brown", attack: 0, sustain: 1, duration: 3 }, { wave: "pink", sustain: 1, duration: 3, filter: { type: "lowpass", freq: 900 }, gain: -6 }] });
    assert.ok(loopSeam(loop.samples) < 4, String(loopSeam(loop.samples)));
    // A tone cut mid-cycle clicks: the metric must flag it.
    const cut = Float32Array.from({ length: 4800 }, (_v, i) => 0.5 * Math.sin((2 * Math.PI * 101 * i) / 48000));
    assert.ok(loopSeam(cut) > 10, String(loopSeam(cut)));
    for (const layer of [
      { wave: "sine" as const, freq: 880, decay: 0.2, vibrato: { rate: 6, depth: 0.5 } },
      { wave: "triangle" as const, freq: 440, decay: 0.2, steps: [[0.05, 4], [0.1, 7]] as Array<[number, number]> },
      { wave: "fm" as const, freq: 520, fm: { ratio: 3.5, index: 4, indexEnd: 0.5 }, decay: 0.6 },
      { wave: "pluck" as const, freq: 196, pluck: { decay: 0.996, brightness: 0.6 }, decay: 0.9 },
      { wave: "modal" as const, freq: 340, modes: [[1, 1, 0.5], [2.76, 0.5, 0.3], [5.4, 0.25, 0.15]] as Array<[number, number, number]>, decay: 0.6 },
      { wave: "noise" as const, decay: 0.1, crush: { bits: 6, hold: 4 }, drive: 2, tremolo: { rate: 18, depth: 0.6 } },
    ]) {
      const r = renderRecipe({ layers: [layer] });
      assert.ok(r.samples.length > 1000 && Number.isFinite(r.lufs), layer.wave);
    }
    assert.throws(() => renderRecipe({ layers: [{ wave: "sine", freq: 440, gain: -400, decay: 0.1 }] }), /renders silence/);
  });
});
