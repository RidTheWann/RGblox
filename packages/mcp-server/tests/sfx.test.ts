import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { biquadCoeffs, dcOffset, envelopeEnds, integratedLoudness, kWeighting, loopSeam, peakDb, spectralCentroid, type Biquad } from "../src/core/audio/dsp.ts";
import { DEFAULT_LUFS, renderRecipe, SAMPLE_RATE, type SynthRecipe } from "../src/core/audio/synth.ts";
import { composeMusic, MUSIC_GENRES, renderMusic } from "../src/core/audio/music.ts";
import { decodeWav, encodeWav } from "../src/core/audio/wav.ts";
import { compileShorthand } from "../src/core/compact.ts";
import { CURATED_PROPS } from "../src/core/curated.ts";
import { compileVfx, VFX_PRESET_NAMES, VFX_PRESETS } from "../src/core/vfx.ts";
import { generateClip } from "../src/core/anim-generators.ts";
import { compileAnimGraph } from "../src/core/anim-build.ts";
import { LUAU_RUNTIMES } from "../src/luau/runtime.ts";
import { run, which } from "../src/util/exec.ts";
import { cleanup, copyFixture, fixtures, LUNE_PRELUDE, luneBin, parseResult, pkgRoot, runLuneFiles, toolCaller } from "./helpers.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { analyzeSfxKit, analyzeWav, CLIENT_SOUNDS, compileSfxKit, recordAtlas, renderAtlas, renderPresetSound, resolveCue, SFX_PACK_NAMES, SFX_PRESET_NAMES, SFX_PRESETS, SFX_QA_RULES, type RenderStat, type SfxCueSpec } from "../src/core/sfx.ts";

const TEMPLATES = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "init", "templates");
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

describe("sound kits: presets, atlas, config and QA (ADR-014)", () => {
  it("every preset renders on target: peak under -1 dBFS, loudness near -18 LUFS, no DC, seamless loops, short one-shots", () => {
    for (const name of SFX_PRESET_NAMES) {
      const p = SFX_PRESETS[name];
      const r = renderPresetSound(name);
      const seconds = r.samples.length / r.sampleRate;
      assert.ok(r.peakDb <= -1 + 1e-6, `${name} peak ${r.peakDb}`);
      assert.ok(Math.abs(r.lufs - -18) <= 3, `${name} loudness ${r.lufs}`);
      assert.ok(Math.abs(dcOffset(r.samples)) < 0.005, `${name} dc`);
      if (p.loop) assert.ok(loopSeam(r.samples) < 4, `${name} seam ${loopSeam(r.samples)}`);
      else assert.ok(seconds <= (p.category === "ui" ? 1.5 : 4), `${name} lasts ${seconds}s`);
      if (p.native) assert.ok(CLIENT_SOUNDS.includes(p.native), `${name} native ${p.native}`);
    }
  });

  it("presets sound like their family: UI ticks are bright and short, explosions are low and long", () => {
    const click = renderPresetSound("ui-click");
    const boom = renderPresetSound("explosion");
    assert.ok(spectralCentroid(click.samples, 48000) > 1500, "ui-click is bright");
    assert.ok(click.samples.length / 48000 < 0.2, "ui-click is short");
    assert.ok(spectralCentroid(boom.samples, 48000) < 1500, "explosion is low");
    assert.ok(boom.samples.length / 48000 > 0.6, "explosion has a tail");
    assert.ok(spectralCentroid(renderPresetSound("footstep-grass").samples, 48000) > spectralCentroid(renderPresetSound("land").samples, 48000), "grass steps are brighter than a landing thud");
  });

  it("every pack compiles at grade A; before the atlas is recorded only one warning lists the silent cues", () => {
    for (const pack of SFX_PACK_NAMES) {
      const kit = compileSfxKit({ pack });
      assert.equal(kit.qa.issues.filter((i) => i.severity === "error").length, 0, `${pack}: ${JSON.stringify(kit.qa.issues)}`);
      assert.equal(kit.qa.grade, "A", `${pack}: ${JSON.stringify(kit.qa.issues)}`);
      const missing = kit.qa.issues.filter((i) => i.code === "sfx-asset-missing");
      assert.ok(missing.length <= 1, pack);
      for (const cue of kit.cues) {
        if (cue.assets.length === 0) assert.match(missing[0]!.message, new RegExp(cue.name), `${pack}: ${cue.name} is listed as silent`);
      }
    }
  });

  it("the atlas lays cues out in order with silent gaps, inside Roblox's import limits", () => {
    const atlas = renderAtlas({ pack: "combat" });
    const d = decodeWav(atlas.wav);
    assert.equal(d.sampleRate, 48000);
    assert.equal(atlas.manifest.format, "rgblox-sfx-atlas/1");
    const regions = Object.entries(atlas.manifest.cues).sort((a, b) => a[1].start - b[1].start);
    assert.ok(regions.length >= 8);
    assert.ok(regions[0]![1].start >= 0.05);
    for (let i = 1; i < regions.length; i++) assert.ok(regions[i]![1].start - regions[i - 1]![1].end >= 0.2, `gap before ${regions[i]![0]}`);
    const rms = (a: number, b: number): number => {
      let s = 0;
      const x = d.data[0]!;
      const i0 = Math.round(a * 48000);
      const i1 = Math.round(b * 48000);
      for (let i = i0; i < i1; i++) s += x[i]! ** 2;
      return Math.sqrt(s / Math.max(1, i1 - i0));
    };
    for (let i = 1; i < regions.length; i++) assert.ok(rms(regions[i - 1]![1].end + 0.02, regions[i]![1].start - 0.02) < 1e-4, "gaps are silent");
    for (const [name, r] of regions) assert.ok(rms(r.start, r.end) > 0.005, `${name} has sound in its region`);
    assert.ok(atlas.wav.length < 20 * 1024 * 1024 && atlas.manifest.seconds < 420);
    assert.equal(atlas.manifest.pcm, sha(atlas.wav.subarray(44)));
  });

  it("falls back to client sounds before the atlas id is recorded, then plays every cue from the atlas", () => {
    const before = compileSfxKit({ pack: "movement" });
    const jump = before.cues.find((c) => c.name === "jump")!;
    assert.deepEqual(jump.assets, [{ id: "rbxasset://sounds/action_jump.mp3" }]);
    assert.deepEqual(before.cues.find((c) => c.name === "dash")!.assets, []);
    const atlas = renderAtlas({ pack: "movement" });
    assert.throws(() => recordAtlas(atlas.manifest, atlas.wav, "rbxassetid://0"), /asset id/);
    assert.throws(() => recordAtlas(atlas.manifest, encodeWav(new Float32Array(10), 48000), "rbxassetid://12345"), /does not match/);
    const recorded = recordAtlas(atlas.manifest, atlas.wav, "12345");
    assert.equal(recorded.asset, "rbxassetid://12345");
    const after = compileSfxKit({ pack: "movement" }, recorded);
    for (const cue of after.cues) {
      const region = recorded.cues[cue.name]!;
      assert.deepEqual(cue.assets, [{ id: "rbxassetid://12345", region: [region.start, region.end], ...(region.loop ? { loopRegion: [region.start, region.end] } : {}) }], cue.name);
    }
    assert.equal(after.qa.issues.filter((i) => i.code === "sfx-asset-missing").length, 0);
    // A re-render with other content keeps no stale id; the same content keeps it.
    assert.equal(renderAtlas({ pack: "movement" }, recorded).manifest.asset, "rbxassetid://12345");
    const changed = renderAtlas({ pack: "combat" }, recorded);
    assert.equal(changed.manifest.asset, undefined);
    assert.equal(changed.droppedAsset, "rbxassetid://12345");
    assert.equal(compileSfxKit({ pack: "movement" }, { ...recorded, pcm: "different" }).cues.find((c) => c.name === "dash")!.assets.length, 0, "a stale pairing is ignored");
  });

  it("custom cues: own recipes join the atlas, own asset ids are used as given", () => {
    const kit = compileSfxKit({
      cues: [
        { name: "door-creak", recipe: { layers: [{ wave: "saw", freq: 90, freqEnd: 140, filter: { type: "bandpass", freq: 700, q: 6 }, attack: 0.05, decay: 0.5, tremolo: { rate: 23, depth: 0.7 } }] }, spatial: true, rolloff: { min: 5, max: 60 } },
        { name: "theme", assets: ["rbxassetid://987654"], category: "music", loop: true },
        "coin",
      ],
    });
    assert.deepEqual(kit.cues.map((c) => c.name), ["door-creak", "theme", "coin"]);
    assert.deepEqual(kit.cues.find((c) => c.name === "theme")!.assets, [{ id: "rbxassetid://987654" }]);
    const atlas = renderAtlas({ cues: [{ name: "door-creak", recipe: { layers: [{ wave: "saw", freq: 90, decay: 0.4 }] } }, "coin"] });
    assert.deepEqual(Object.keys(atlas.manifest.cues).sort(), ["coin", "door-creak"]);
  });

  it("measures the envelope's ends: dead air before the onset and the level of the last 10 ms", () => {
    const sr = 1000;
    const tone = (n: number, amp: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => amp(i) * Math.sin(i));
    const late = envelopeEnds(tone(500, (i) => (i < 100 ? 0 : Math.exp(-(i - 100) / 40))), sr);
    assert.equal(late.onsetMs, 100);
    assert.ok(late.tailDb < -40);
    const cut = envelopeEnds(tone(300, () => 1), sr);
    assert.equal(cut.onsetMs, 0);
    assert.ok(cut.tailDb > -3);
  });

  it("each SFX QA rule fires on a sound kit that breaks it", () => {
    const stat: RenderStat = { seconds: 0.5, loop: false, peakDb: -1, lufs: -18, dc: 0, seam: 0 };
    const codes = (cues: SfxCueSpec[], stats: Record<string, typeof stat> = {}, kit: { maxVoices?: number; atlasSeconds?: number; atlasBytes?: number } = {}): string[] =>
      analyzeSfxKit(cues.map((c) => resolveCue(c)), stats, kit).issues.map((i) => i.code);
    assert.ok(codes([{ name: "a", assets: ["rbxasset://sounds/swordslash.wav"] }]).includes("sfx-unknown-native"));
    assert.ok(codes([{ name: "a", assets: ["rbxassetid://0"] }]).includes("sfx-placeholder-asset"));
    assert.ok(codes([{ name: "a", assets: ["https://example.com/a.mp3"] }]).includes("sfx-placeholder-asset"));
    assert.ok(codes([{ name: "a", preset: "coin" }], { a: { ...stat, peakDb: 0.5 } }).includes("sfx-clipping"));
    assert.ok(codes([{ name: "a", preset: "coin" }], { a: { ...stat, lufs: -26 } }).includes("sfx-loudness-off"));
    assert.ok(codes([{ name: "a", preset: "wind-loop" }], { a: { ...stat, loop: true, seam: 12 } }).includes("sfx-loop-seam"));
    assert.ok(codes([{ name: "a", preset: "coin" }], { a: { ...stat, dc: 0.02 } }).includes("sfx-dc-offset"));
    assert.ok(codes([{ name: "a", preset: "coin", pitchJitter: 0, volumeJitter: 0 }]).includes("sfx-no-variation"));
    assert.ok(codes([{ name: "a", preset: "ui-click", spatial: true, rolloff: { min: 5, max: 50 } }]).includes("sfx-ui-spatial"));
    assert.ok(codes([{ name: "a", preset: "explosion", rolloff: { min: 50, max: 10 } }]).includes("sfx-3d-range"));
    assert.ok(codes([{ name: "a", preset: "explosion", rolloff: { min: 10, max: 900 } }]).includes("sfx-3d-range"));
    assert.ok(codes([{ name: "a", preset: "coin" }], {}, { maxVoices: 64 }).includes("sfx-voice-budget"));
    assert.ok(codes([{ name: "a", preset: "coin", volume: 4 }]).includes("sfx-hot-volume"));
    assert.ok(codes([{ name: "a", preset: "coin" }], { a: { ...stat, seconds: 6 } }).includes("sfx-long-oneshot"));
    assert.ok(codes([{ name: "a", preset: "coin" }], {}, { atlasSeconds: 500 }).includes("sfx-import-limits"));
    assert.ok(codes([{ name: "a", preset: "coin" }, { name: "a", preset: "gem" }]).includes("sfx-duplicate-cue"));
    assert.ok(codes([{ name: "a", preset: "coin" }]).includes("sfx-asset-missing"));
    assert.ok(codes([{ name: "a", preset: "coin" }], { a: { ...stat, onsetMs: 120, tailDb: -60 } }).includes("sfx-late-onset"));
    assert.ok(codes([{ name: "a", preset: "coin" }], { a: { ...stat, onsetMs: 0, tailDb: -6 } }).includes("sfx-abrupt-end"));
    assert.deepEqual(codes([{ name: "a", preset: "coin" }], { a: { ...stat, onsetMs: 30, tailDb: -40 } }).filter((c) => c === "sfx-late-onset" || c === "sfx-abrupt-end"), []);
    for (const rule of SFX_QA_RULES) assert.ok(typeof rule === "string");
    assert.equal(SFX_QA_RULES.length, 17);
    // One warning is a B; the pending upload is listed but free (ADR-041).
    const one = analyzeSfxKit([resolveCue({ name: "a", preset: "coin" })], { a: { ...stat, dc: 0.02 } });
    assert.deepEqual([one.score, one.grade], [89, "B"]);
    const pending = analyzeSfxKit([resolveCue({ name: "a", preset: "coin" })], { a: stat });
    assert.deepEqual([pending.issues.map((i) => i.code), pending.grade], [["sfx-asset-missing"], "A"]);
  });

  it("checks a WAV against Roblox's import rules before upload", () => {
    const ok = analyzeWav(encodeWav(renderPresetSound("coin").samples, 48000));
    assert.deepEqual(ok.issues.filter((i) => i.severity === "error"), []);
    const hi = new Uint8Array(encodeWav(new Float32Array(9600).fill(0.1), 48000));
    new DataView(hi.buffer).setUint32(24, 96000, true);
    assert.ok(analyzeWav(hi).issues.some((i) => i.code === "sfx-import-limits" && /48 kHz/.test(i.message)));
    const long = encodeWav(new Float32Array(8000 * 60 * 7.5), 8000);
    assert.ok(analyzeWav(long).issues.some((i) => i.code === "sfx-import-limits" && /7 minutes/.test(i.message)));
  });
});

describe("SFX config passes the Luau toolchain", () => {
  it("type-checks under --!strict, passes selene and is StyLua-formatted", { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-sfx-lint-"));
    try {
      for (const f of [".luaurc", "stylua.toml", "selene.toml"]) copyFileSync(join(TEMPLATES, f), join(dir, f));
      const atlas = renderAtlas({ pack: ["ui", "combat"] });
      const recorded = recordAtlas(atlas.manifest, atlas.wav, "rbxassetid://555");
      const kits = {
        "SfxConfig.luau": compileSfxKit({ pack: ["ui", "combat"], cues: [{ name: "theme", assets: ["rbxassetid://987654"], category: "music", loop: true }] }, recorded).configLuau,
        "NativeConfig.luau": compileSfxKit({ pack: ["movement", "footsteps"], buses: { music: 0.3 } }).configLuau,
      };
      for (const [f, code] of Object.entries(kits)) writeFileSync(join(dir, f), code);
      const files = Object.keys(kits);
      const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", ...files], { cwd: dir });
      assert.deepEqual((r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l)), []);
      if (which("selene")) {
        copyFileSync(join(fixtures, "selene-std", "roblox.yml"), join(dir, "roblox.yml"));
        const s = await run(which("selene")!, ["--display-style=quiet", ...files], { cwd: dir });
        assert.equal(s.code, 0, s.stdout + s.stderr);
      }
      if (which("stylua")) {
        const s = await run(which("stylua")!, ["--check", ...files], { cwd: dir });
        assert.equal(s.code, 0, s.stdout + s.stderr);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("SfxPlayer runtime (ADR-014)", () => {
  const source = (): string => readFileSync(join(pkgRoot, "src", "luau", "runtime", "SfxPlayer.luau"), "utf8");

  it("pure helpers: pitch, gain, jitter, voice stealing, cooldown, footstep materials, buses", { skip: luneBin() ? false : "lune not found" }, () => {
    const r = runLuneFiles(
      {
        "SfxPlayer.luau": source(),
        "check.luau": `local S = require("./SfxPlayer")
local out = {}
out.octave = S.semitonesToSpeed(12)
out.down = S.semitonesToSpeed(-12)
out.gain = S.dbToGain(-6)
out.jitter = { S.jitter(2, 0), S.jitter(2, 0.5), S.jitter(2, 0.999999) }
out.steal = S.pickSteal({ { priority = 5, started = 1 }, { priority = 3, started = 5 }, { priority = 3, started = 2 } }, 5)
out.none = S.pickSteal({ { priority = 9, started = 1 } }, 5) == nil
out.cool = { S.coolingDown(1.0, 0.1, 1.05), S.coolingDown(1.0, 0.1, 1.2), S.coolingDown(nil, 0.1, 1) }
local m = { Grass = "footstep-grass", default = "footstep-stone" }
out.mat = { S.materialCue(m, "Grass"), S.materialCue(m, "Neon"), S.materialCue({}, "Neon") }
out.bus = S.busGain({ music = 0.5 }, { music = 0.4 }, "music")
out.asset = S.pickAsset({ { id = "a" }, { id = "b" } }, 0.99).id
out.empty = S.pickAsset({}, 0.5) == nil
print(require("@lune/serde").encode("json", out))
`,
      },
      "check.luau",
    );
    assert.equal(r.status, 0, r.stderr);
    const out = r.json as Record<string, unknown>;
    assert.equal(out.octave, 2);
    assert.equal(out.down, 0.5);
    assert.ok(Math.abs((out.gain as number) - 0.501187) < 1e-5);
    const j = out.jitter as number[];
    assert.ok(j[0] === -2 && j[1] === 0 && Math.abs(j[2]! - 2) < 1e-5);
    assert.equal(out.steal, 3, "lowest priority, then the oldest");
    assert.equal(out.none, true);
    assert.deepEqual(out.cool, [true, false, false]);
    assert.deepEqual(out.mat, ["footstep-grass", "footstep-stone", "footstep-stone"]);
    assert.ok(Math.abs((out.bus as number) - 0.2) < 1e-9);
    assert.equal(out.asset, "b");
    assert.equal(out.empty, true);
  });

  it("wires a 2D voice through its bus fader and a 3D voice into an emitter with its rolloff", { skip: luneBin() ? false : "lune not found" }, () => {
    const prelude = `${LUNE_PRELUDE}local game = roblox.Instance.new("DataModel")\nlocal workspace = game:GetService("Workspace")\nlocal warn = function(...) end\n`;
    const r = runLuneFiles(
      {
        "SfxPlayer.luau": prelude + source().replace(/^--!strict\n/, "").replace(/\nreturn SfxPlayer\n$/, "\nSfxPlayer._game = game\nreturn SfxPlayer\n"),
        "check.luau": `local S = require("./SfxPlayer")
local game = S._game
local function cue(spatial, category)
	return { assets = { { id = "rbxassetid://7", region = { 1.25, 1.5 } } }, category = category, spatial = spatial, volume = 0.8, pitch = 1, pitchJitter = 0, volumeJitter = 0, cooldown = 0, maxVoices = 2, priority = 5, loop = false, rolloff = { 6, 60 } }
end
S.setConfig({ version = 1, maxVoices = 8, buses = { master = 1, ui = 0.5, sfx = 1, ambience = 1, music = 1 }, materials = {}, cues = {} })
local out = {}
local two = S._buildVoice("click", cue(false, "ui"), nil)
local w2 = nil
for _, d in two.player:GetChildren() do if d.ClassName == "Wire" then w2 = d end end
out.twoD = { parent = two.player.Parent.Name, target = w2 and w2.TargetInstance.Name, region = { two.player.PlaybackRegion.Min, two.player.PlaybackRegion.Max }, asset = two.player.Asset, volume = two.player.Volume }
local mixer = game:GetService("SoundService"):FindFirstChild("RGbloxAudio")
local names = {}
for _, c in mixer:GetChildren() do table.insert(names, c.ClassName .. ":" .. c.Name) end
table.sort(names)
out.mixer = names
local part = require("@lune/roblox").Instance.new("Part")
part.Parent = game:GetService("Workspace")
local three = S._buildVoice("boom", cue(true, "sfx"), part)
local emitter = part:FindFirstChildOfClass("AudioEmitter")
local w3 = nil
for _, d in emitter:GetChildren() do if d.ClassName == "Wire" then w3 = d end end
out.threeD = { emitter = emitter ~= nil, wireFrom = w3 and w3.SourceInstance.ClassName, wireTo = w3 and w3.TargetInstance.ClassName, bounds = { emitter.DistanceAttenuationBounds.Min, emitter.DistanceAttenuationBounds.Max }, mode = tostring(emitter.DistanceAttenuationMode), volume = three.player.Volume, parts = #three.parts }
print(require("@lune/serde").encode("json", out))
`,
      },
      "check.luau",
    );
    assert.equal(r.status, 0, r.stderr);
    const out = r.json as { twoD: Record<string, unknown>; mixer: string[]; threeD: Record<string, unknown> };
    const { volume: v2, ...rest2 } = out.twoD;
    assert.deepEqual(rest2, { parent: "RGbloxAudio", target: "ui", region: [1.25, 1.5], asset: "rbxassetid://7" });
    assert.ok(Math.abs((v2 as number) - 0.8) < 1e-6, "Volume is a float property");
    for (const n of ["AudioDeviceOutput:Output", "AudioFader:Master", "AudioFader:ui", "AudioFader:sfx", "AudioFader:ambience", "AudioFader:music"]) assert.ok(out.mixer.includes(n), n);
    assert.equal(out.mixer.filter((n) => n.startsWith("Wire")).length, 5, "four buses into master, master into the output");
    assert.equal(out.threeD.emitter, true);
    assert.equal(out.threeD.wireFrom, "AudioPlayer");
    assert.equal(out.threeD.wireTo, "AudioEmitter");
    assert.deepEqual(out.threeD.bounds, [6, 60]);
    assert.equal(out.threeD.mode, "Enum.DistanceAttenuationMode.InverseTapered");
    assert.ok(Math.abs((out.threeD.volume as number) - 0.8) < 1e-6, "3D voices carry bus x master in their own volume");
    assert.equal(out.threeD.parts, 2);
  });
});

describe("sfx_build tool (ADR-014)", () => {
  const ctxFor = (dir: string): ToolContext => ({ baseDir: dir, env: process.env, session: () => { throw new Error("no Studio in this test"); } });

  it("lists presets, packs, client sounds and QA rules", async () => {
    const dir = copyFixture("native-basic");
    try {
      const r = parseResult(await toolCaller(ctxFor(dir))("sfx_build", { mode: "presets" }));
      assert.match(r.summary, /SFX presets: 50 presets, 13 packs, 11 client sounds, 17 QA rules\./);
      assert.equal((r.data.client_sounds as string[]).length, 11);
      assert.ok((r.data.presets as Record<string, unknown>).coin);
    } finally {
      cleanup(dir);
    }
  });

  it("build dry-runs without writing, then writes the config and SfxPlayer and refuses foreign files", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = (args: Record<string, unknown>): Promise<ToolResult> => toolCaller(ctxFor(dir))("sfx_build", args);
      const dry = parseResult(await call({ pack: ["ui", "movement"] }));
      assert.match(dry.summary, /^Dry run SFX kit Game: 14 cue\(s\), QA A/);
      assert.equal(existsSync(join(dir, "src/shared/Audio/SfxConfig.luau")), false);
      const sources = Object.fromEntries((dry.data.cues as Array<{ name: string; source: string }>).map((c) => [c.name, c.source]));
      assert.equal(sources.jump, "native");
      assert.equal(sources.dash, "silent");
      const w = parseResult(await call({ pack: ["ui", "movement"], write: true }));
      assert.equal(w.isError, false, w.summary);
      assert.ok(readFileSync(join(dir, "src/shared/Audio/SfxConfig.luau"), "utf8").startsWith("--!strict\n-- RGblox SFX config"));
      assert.deepEqual((w.data.runtimes as Array<{ status: string }>).map((r) => r.status), ["written"]);
      const again = parseResult(await call({ pack: ["ui", "movement"], write: true }));
      assert.deepEqual((again.data.runtimes as Array<{ status: string }>).map((r) => r.status), ["unchanged"]);
      writeFileSync(join(dir, "src/shared/Audio/Mine.luau"), "return {}\n");
      const refused = parseResult(await call({ pack: "ui", write: true, output: "src/shared/Audio/Mine.luau" }));
      assert.equal(refused.isError, true);
      assert.match(refused.summary, /not written by sfx_build/);
    } finally {
      cleanup(dir);
    }
  });

  it("render writes one deterministic atlas and manifest (and per-cue WAVs), record stores the id, build then uses it", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = (args: Record<string, unknown>): Promise<ToolResult> => toolCaller(ctxFor(dir))("sfx_build", args);
      const dry = parseResult(await call({ mode: "render", pack: "combat" }));
      assert.equal(dry.data.dry_run, true);
      assert.equal(existsSync(join(dir, "assets/sfx/sfx-atlas.wav")), false);
      const r1 = parseResult(await call({ mode: "render", pack: "combat", split: true, write: true }));
      assert.equal(r1.isError, false, r1.summary);
      const wav1 = readFileSync(join(dir, "assets/sfx/sfx-atlas.wav"));
      assert.ok(existsSync(join(dir, "assets/sfx/cues/explosion.wav")));
      const r2 = parseResult(await call({ mode: "render", pack: "combat", write: true }));
      assert.equal(r2.data.status, "unchanged");
      assert.ok(Buffer.compare(wav1, readFileSync(join(dir, "assets/sfx/sfx-atlas.wav"))) === 0);
      const bad = parseResult(await call({ mode: "record", asset: "nope", write: true }));
      assert.equal(bad.isError, true);
      const rec = parseResult(await call({ mode: "record", asset: "rbxassetid://4242", write: true }));
      assert.equal(rec.isError, false, rec.summary);
      const manifest = JSON.parse(readFileSync(join(dir, "assets/sfx/sfx-atlas.json"), "utf8")) as { asset: string };
      assert.equal(manifest.asset, "rbxassetid://4242");
      const built = parseResult(await call({ write: true }));
      assert.equal(built.isError, false, built.summary);
      const cfg = readFileSync(join(dir, "src/shared/Audio/SfxConfig.luau"), "utf8");
      assert.match(cfg, /rbxassetid:\/\/4242/);
      assert.match(built.summary, /8 cue\(s\)/, "build reuses the kit the atlas was rendered from");
      const insp = parseResult(await call({ mode: "inspect", file: "assets/sfx/sfx-atlas.wav" }));
      assert.deepEqual((insp.data.issues as Array<{ severity: string }>).filter((i) => i.severity === "error"), []);
    } finally {
      cleanup(dir);
    }
  });

  it("inspect reports a WAV Roblox would refuse", async () => {
    const dir = copyFixture("native-basic");
    try {
      const hi = new Uint8Array(encodeWav(new Float32Array(9600).fill(0.1), 48000));
      new DataView(hi.buffer).setUint32(24, 96000, true);
      writeFileSync(join(dir, "loud.wav"), hi);
      const r = parseResult(await toolCaller(ctxFor(dir))("sfx_build", { mode: "inspect", file: "loud.wav" }));
      assert.ok((r.data.issues as Array<{ code: string }>).some((i) => i.code === "sfx-import-limits"));
      const outside = parseResult(await toolCaller(ctxFor(dir))("sfx_build", { mode: "inspect", file: "../x.wav" }));
      assert.equal(outside.isError, true);
    } finally {
      cleanup(dir);
    }
  });
});

describe("sfx: shorthand", () => {
  it("compiles sfx: and /sfx into the sound contract", () => {
    for (const input of ["sfx: coin and footsteps", "/sfx coin and footsteps"]) {
      const c = compileShorthand(input);
      assert.equal(c.kind, "sfx");
      assert.equal(c.task, "coin and footsteps");
      assert.equal(c.suggested_skill, "sfx");
      assert.match(c.contract, /sfx_build/);
      assert.match(c.contract, /upload/);
    }
    assert.doesNotMatch(compileShorthand("w: tropical island").contract, /Future/);
  });
});

describe("curated properties for pull and diff (ADR-015)", () => {
  it("cover the Audio API, SoundService's listener, LightingStyle, grass length and ProceduralModel size", () => {
    const byClass = new Map(CURATED_PROPS.map((c) => [c.class, c.props]));
    assert.deepEqual(byClass.get("AudioPlayer"), ["Asset", "Volume", "PlaybackSpeed", "Looping", "PlaybackRegion", "LoopRegion", "AutoPlay"]);
    assert.ok(byClass.get("AudioEmitter")!.includes("DistanceAttenuationBounds"));
    assert.ok(byClass.get("AudioFader")!.includes("Volume"));
    assert.deepEqual(byClass.get("SoundService"), ["DefaultListenerLocation"]);
    assert.ok(byClass.get("Lighting")!.includes("LightingStyle") && byClass.get("Lighting")!.includes("PrioritizeLightingQuality"));
    assert.ok(!byClass.get("Lighting")!.includes("Technology"));
    assert.ok(byClass.get("Terrain")!.includes("GrassLength"));
    assert.deepEqual(byClass.get("ProceduralModel"), ["Size"]);
  });
});

describe("sound in VFX timelines and animation markers (ADR-014)", () => {
  const SOUNDED: Record<string, string> = { explosion: "explosion", "hit-spark": "punch-hit", "slash-arc": "sword-slash", "cash-burst": "coin", "level-up": "level-up", "lightning-strike": "thunder", "ice-shatter": "ice-shatter", "heal-pulse": "heal", "shield-bubble": "shield-up", "slap-impact": "slap", "impact-shockwave": "hit-heavy" };

  it("VFX presets name SFX cues that exist, and the cue reaches the template's timeline", () => {
    for (const name of VFX_PRESET_NAMES) {
      for (const ev of VFX_PRESETS[name].timeline ?? []) {
        if (ev.type === "sound" && ev.cue) assert.ok((SFX_PRESET_NAMES as string[]).includes(ev.cue), `${name}: ${ev.cue}`);
      }
    }
    for (const [vfx, cue] of Object.entries(SOUNDED)) {
      const timeline = VFX_PRESETS[vfx as keyof typeof VFX_PRESETS].timeline ?? [];
      assert.ok(timeline.some((e) => e.type === "sound" && e.cue === cue), `${vfx} plays ${cue}`);
      const meta = JSON.parse(String(compileVfx({ preset: vfx as keyof typeof VFX_PRESETS }).model.attributes!.RGbloxVfx)) as { timeline: Array<{ type: string; cue?: string }> };
      assert.ok(meta.timeline.some((e) => e.type === "sound" && e.cue === cue), `${vfx} template keeps the cue`);
    }
  });

  it("VfxPlayer routes a cue to SfxPlayer and a raw id to a Sound; AnimGraph parses sfx: marker specs", { skip: luneBin() ? false : "lune not found" }, () => {
    const files: Record<string, string> = Object.fromEntries(Object.entries(LUAU_RUNTIMES).map(([n, code]) => [`${n}.luau`, code]));
    files["check.luau"] = `local V = require("./VfxPlayer")
local A = require("./AnimGraph")
local out = {}
local k1, v1 = V.soundAction({ t = 0, type = "sound", cue = "coin" })
local k2, v2 = V.soundAction({ t = 0, type = "sound", soundId = "rbxassetid://5" })
local k3 = V.soundAction({ t = 0, type = "sound" })
out.cue = { k1, v1 }
out.id = { k2, v2 }
out.none = k3 == nil
local items = A.parseMarkerSpec("hit-spark@RightHand; sfx:punch-hit@RightHand; sfx:footstep")
out.items = {}
for _, it in items do table.insert(out.items, (if it.sfx then "sfx" else "vfx") .. ":" .. it.preset .. "@" .. tostring(it.part)) end
print(require("@lune/serde").encode("json", out))
`;
    const r = runLuneFiles(files, "check.luau");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.json, { cue: ["cue", "coin"], id: ["id", "rbxassetid://5"], none: true, items: ["vfx:hit-spark@RightHand", "sfx:punch-hit@RightHand", "sfx:footstep@nil"] });
  });

  it("walk and run clips mark each foot contact; a graph with sfx plays footsteps, jumps, landings and hits", () => {
    for (const gen of ["walk", "run"] as const) {
      const clip = generateClip(gen);
      const steps = (clip.markers ?? []).filter((m) => m.name === "Footstep");
      const period = clip.keyframes[clip.keyframes.length - 1]!.t;
      assert.deepEqual(steps.map((m) => m.value), ["R", "L"], gen);
      assert.ok(Math.abs(steps[0]!.t - period / 4) < 1e-6 && Math.abs(steps[1]!.t - (3 * period) / 4) < 1e-6, gen);
    }
    const g = compileAnimGraph({ name: "Hero", packs: ["locomotion", "brawler"], sfx: true }, { runtime: ["ReplicatedStorage", "Shared", "RGblox"], animations: ["ReplicatedStorage", "Shared", "Animations"] });
    assert.equal(g.markers.Footstep, "sfx:footstep");
    assert.match(g.markers.Launch!, /sfx:jump/);
    assert.match(g.markers.Land!, /sfx:land/);
    assert.match(g.markers.Hit!, /hit-spark@RightHand;sfx:punch-hit@RightHand/);
    assert.match(g.driverLuau, /SfxPlayer/);
    const quiet = compileAnimGraph({ name: "Quiet", packs: ["locomotion"] }, { runtime: ["ReplicatedStorage", "Shared", "RGblox"], animations: ["ReplicatedStorage", "Shared", "Animations"] });
    assert.equal(quiet.markers.Footstep, undefined, "no sound markers unless asked");
  });
});

describe("procedural music loops (ADR-016)", () => {
  it("each genre renders a seamless loop of whole bars at its tempo, on the loudness target", () => {
    for (const genre of MUSIC_GENRES) {
      const r = renderMusic({ genre, seed: 7 });
      const c = r.composition;
      const expected = (c.bars * c.beatsPerBar * 60) / c.bpm;
      assert.ok(Math.abs(r.samples.length / r.sampleRate - expected) <= 1 / r.sampleRate, `${genre}: ${r.samples.length / r.sampleRate} s is not ${c.bars} bars at ${c.bpm} bpm`);
      assert.ok(loopSeam(r.samples) < 4, `${genre}: loop seam ${loopSeam(r.samples)}`);
      assert.ok(Math.abs(r.lufs - DEFAULT_LUFS) <= 1, `${genre}: ${r.lufs} LUFS`);
      assert.ok(r.peakDb <= -1 + 1e-3, `${genre}: peak ${r.peakDb} dBFS`);
      assert.ok(Math.abs(dcOffset(r.samples)) < 0.005, `${genre}: DC`);
      assert.ok(c.bpm >= 50 && c.bpm <= 180, `${genre}: tempo ${c.bpm}`);
    }
  });

  it("the same seed gives the same bytes, another seed another melody, and every note stays in the key", () => {
    const a = renderMusic({ genre: "lofi", seed: 3, bars: 4 });
    const b = renderMusic({ genre: "lofi", seed: 3, bars: 4 });
    const c = renderMusic({ genre: "lofi", seed: 4, bars: 4 });
    assert.deepEqual(createHash("sha256").update(encodeWav(a.samples, a.sampleRate)).digest("hex"), createHash("sha256").update(encodeWav(b.samples, b.sampleRate)).digest("hex"));
    const melody = (m: typeof a): string => m.composition.notes.filter((n) => n.voice === m.composition.melodyVoice).map((n) => `${n.t}:${n.midi}`).join(" ");
    assert.ok(melody(a).length > 0);
    assert.notEqual(melody(a), melody(c));
    for (const genre of MUSIC_GENRES) {
      for (const key of ["C", "F#", "Bb"]) {
        const comp = composeMusic({ genre, seed: 11, key, bars: 4 });
        assert.equal(comp.tonic, { C: 0, "F#": 6, Bb: 10 }[key]);
        for (const n of comp.notes) assert.ok(comp.scale.includes(((n.midi % 12) + 12) % 12), `${genre} in ${key} ${comp.mode}: MIDI ${n.midi} (${n.voice}) is out of key`);
      }
    }
    assert.throws(() => composeMusic({ genre: "polka" as never }), /unknown music genre/);
    assert.throws(() => composeMusic({ genre: "lofi", key: "H" }), /key/);
  });

  it("a kit cue { name, music } renders into the atlas as a looping music cue on the music bus", () => {
    const kit = { cues: [{ name: "theme", music: { genre: "chiptune" as const, seed: 2, bars: 4 } }, "coin"] };
    const atlas = renderAtlas(kit);
    const theme = atlas.manifest.cues.theme!;
    assert.equal(theme.loop, true);
    const comp = composeMusic({ genre: "chiptune", seed: 2, bars: 4 });
    assert.ok(Math.abs(theme.end - theme.start - comp.seconds) < 0.002, `${theme.end - theme.start} vs ${comp.seconds}`);
    assert.ok(theme.seam < 4);
    const compiled = compileSfxKit(kit, recordAtlas(atlas.manifest, atlas.wav, "rbxassetid://777"));
    const cue = compiled.cues.find((x) => x.name === "theme")!;
    assert.equal(cue.category, "music");
    assert.equal(cue.loop, true);
    assert.equal(cue.spatial, false);
    assert.deepEqual(cue.assets[0]!.loopRegion, [theme.start, theme.end]);
    assert.ok(!("music" in cue), "the config carries no generator spec");
    assert.deepEqual(compiled.qa.issues, []);
    assert.throws(() => resolveCue({ name: "bad", music: { genre: "lofi", bars: 40 } }), /bars/);
  });

  it("sfx_build mode=music previews a loop and writes it for audition", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = (args: Record<string, unknown>): Promise<ToolResult> => toolCaller({ baseDir: dir, env: process.env, session: () => { throw new Error("no Studio"); } })("sfx_build", args);
      const dry = parseResult(await call({ mode: "music", music: { genre: "ambient", seed: 5, bars: 4 } }));
      assert.equal(dry.isError, false, dry.summary);
      assert.match(dry.summary, /^Dry run music loop ambient-5: \d+ bars? at \d+ bpm in [A-G][#b]? [a-z-]+, [\d.]+ s/);
      assert.ok(Array.isArray(dry.data.chords));
      assert.equal(existsSync(join(dir, "assets/sfx/music/ambient-5.wav")), false);
      const w = parseResult(await call({ mode: "music", music: { genre: "ambient", seed: 5, bars: 4 }, write: true }));
      assert.equal(w.isError, false, w.summary);
      const wav = decodeWav(new Uint8Array(readFileSync(join(dir, "assets/sfx/music/ambient-5.wav"))));
      assert.equal(wav.sampleRate, SAMPLE_RATE);
      assert.match(JSON.stringify(w.data.cue), /"music":\{"genre":"ambient","seed":5,"bars":4\}/);
      const presets = parseResult(await call({ mode: "presets" }));
      assert.deepEqual(Object.keys((presets.data.music as { genres: Record<string, unknown> }).genres).sort(), [...MUSIC_GENRES].sort());
    } finally {
      cleanup(dir);
    }
  });
});

describe("sfx skill references (D1)", () => {
  it("keeps the JSON cue examples in the sfx references valid and grade A", () => {
    const md = readFileSync(join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "sfx", "references", "recipes.md"), "utf8");
    const cues = [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!) as SfxCueSpec);
    assert.ok(cues.length >= 2);
    for (const c of cues) assert.doesNotThrow(() => resolveCue(c), c.name);
    const atlas = renderAtlas({ cues });
    const kit = compileSfxKit({ cues }, recordAtlas(atlas.manifest, atlas.wav, "rbxassetid://99"));
    assert.deepEqual(kit.qa.issues, [], JSON.stringify(kit.qa.issues));
  });
});
