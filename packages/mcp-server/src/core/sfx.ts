import { createHash } from "node:crypto";
import { dcOffset, envelopeEnds, integratedLoudness, loopSeam, peakDb } from "./audio/dsp.ts";
import { normalizeMusicSpec, renderMusic, type MusicSpec } from "./audio/music.ts";
import { DEFAULT_LUFS, renderRecipe, SAMPLE_RATE, type Rendered, type SynthLayer, type SynthRecipe } from "./audio/synth.ts";
import { decodeWav, encodeWav } from "./audio/wav.ts";

/**
 * Sound kits for sfx_build (ADR-014). A kit is a set of cues: each cue is a synthesized recipe (rendered into one sound
 * atlas the owner uploads once), the owner's own asset ids, or a client sound that ships with Roblox. The kit compiles
 * to a config ModuleScript that SfxPlayer reads, and SFX QA grades it A-F.
 */

export type SfxCategory = "ui" | "sfx" | "ambience" | "music";
export const SFX_CATEGORIES: readonly SfxCategory[] = ["ui", "sfx", "ambience", "music"];
export type SfxBus = "master" | SfxCategory;
export const SFX_BUS_DEFAULTS: Record<SfxBus, number> = { master: 1, ui: 0.8, sfx: 1, ambience: 0.6, music: 0.5 };
export type RolloffMode = "InverseTapered" | "Inverse" | "Linear" | "LinearSquared";

/** The eleven audio files in the client manifest of 0.749.0.7491426 (rbxasset://sounds/<file>; no upload needed). */
export const CLIENT_SOUNDS: readonly string[] = [
  "action_falling.ogg",
  "action_footsteps_plastic.mp3",
  "action_get_up.mp3",
  "action_jump.mp3",
  "action_jump_land.mp3",
  "action_swim.mp3",
  "impact_explosion_03.mp3",
  "impact_water.mp3",
  "oof.ogg",
  "ouch.ogg",
  "volume_slider.ogg",
];

/** Roblox's import rules for audio (creator docs, audio/assets.md). */
export const IMPORT_LIMITS = { bytes: 20 * 1024 * 1024, seconds: 7 * 60, sampleRate: 48_000, channels: [1, 2, 3, 6] } as const;

export type SfxFamily = "ui" | "pickup" | "combat" | "magic" | "scifi" | "movement" | "footstep" | "ambience";

export interface SfxPresetDef {
  family: SfxFamily;
  description: string;
  category: SfxCategory;
  spatial: boolean;
  recipe: SynthRecipe;
  volume?: number;
  pitchJitter?: number;
  volumeJitter?: number;
  cooldown?: number;
  maxVoices?: number;
  priority?: number;
  loop?: boolean;
  rolloff?: { min: number; max: number; mode?: RolloffMode };
  native?: string;
  frequent?: boolean;
}

// Recipe helpers --------------------------------------------------------------------------------------------------
const L = (wave: SynthLayer["wave"], o: Omit<SynthLayer, "wave"> = {}): SynthLayer => ({ wave, ...o });
const bp = (freq: number, q = 1, freqEnd?: number): SynthLayer["filter"] => ({ type: "bandpass", freq, q, ...(freqEnd ? { freqEnd } : {}) });
const lp = (freq: number, freqEnd?: number, q?: number): SynthLayer["filter"] => ({ type: "lowpass", freq, ...(freqEnd ? { freqEnd } : {}), ...(q ? { q } : {}) });
const hp = (freq: number, freqEnd?: number): SynthLayer["filter"] => ({ type: "highpass", freq, ...(freqEnd ? { freqEnd } : {}) });
const NEAR = { min: 4, max: 40 };
const MID = { min: 10, max: 120 };
const FAR = { min: 20, max: 300 };

const PRESETS = {
  // UI (2D) ---------------------------------------------------------------------------------------------------------
  "ui-click": {
    family: "ui", description: "Short bright tick for buttons.", category: "ui", spatial: false, native: "volume_slider.ogg", frequent: true, cooldown: 0.03, maxVoices: 3, pitchJitter: 0.4, volumeJitter: 1,
    recipe: { layers: [L("sine", { freq: 1900, freqEnd: 1300, attack: 0.001, decay: 0.045, curve: 3 }), L("noise", { filter: hp(4500), attack: 0.0005, decay: 0.012, curve: 3, gain: -10 })] },
  },
  "ui-hover": {
    family: "ui", description: "Soft high blip when the pointer enters a button.", category: "ui", spatial: false, native: "volume_slider.ogg", frequent: true, cooldown: 0.08, maxVoices: 2, volume: 0.5, pitchJitter: 0.3,
    recipe: { layers: [L("sine", { freq: 2600, freqEnd: 2900, attack: 0.002, decay: 0.03, curve: 2.5 })] },
  },
  "ui-open": {
    family: "ui", description: "Rising airy swish with a chime for opening a panel.", category: "ui", spatial: false, cooldown: 0.1,
    recipe: { layers: [L("pink", { filter: bp(700, 1.4, 3200), attack: 0.03, decay: 0.16, curve: 1.6 }), L("sine", { freq: 660, freqEnd: 990, start: 0.04, attack: 0.005, decay: 0.16 }), L("sine", { freq: 1320, freqEnd: 1980, start: 0.04, decay: 0.1, gain: -12 })] },
  },
  "ui-close": {
    family: "ui", description: "Falling swish for closing a panel.", category: "ui", spatial: false, cooldown: 0.1,
    recipe: { layers: [L("pink", { filter: bp(3000, 1.4, 650), attack: 0.02, decay: 0.15, curve: 1.6 }), L("sine", { freq: 880, freqEnd: 550, start: 0.02, decay: 0.12 })] },
  },
  "ui-confirm": {
    family: "ui", description: "Two notes up: accepted.", category: "ui", spatial: false, cooldown: 0.08,
    recipe: { layers: [L("triangle", { freq: 660, attack: 0.003, decay: 0.12 }), L("triangle", { freq: 990, start: 0.075, attack: 0.003, decay: 0.2 }), L("sine", { freq: 1980, start: 0.075, decay: 0.12, gain: -14 })] },
  },
  "ui-error": {
    family: "ui", description: "Two low buzzy notes down: refused.", category: "ui", spatial: false, cooldown: 0.15,
    recipe: { layers: [L("square", { freq: 220, duty: 0.4, filter: lp(1800), attack: 0.003, hold: 0.05, decay: 0.08 }), L("square", { freq: 175, duty: 0.4, filter: lp(1600), start: 0.12, attack: 0.003, hold: 0.06, decay: 0.14 })] },
  },
  "ui-notify": {
    family: "ui", description: "Soft bell for a toast or message.", category: "ui", spatial: false, cooldown: 0.25,
    recipe: { layers: [L("fm", { freq: 880, fm: { ratio: 3.5, index: 2.2, indexEnd: 0.2 }, attack: 0.002, decay: 0.7 }), L("sine", { freq: 1320, decay: 0.45, gain: -10 })] },
  },
  "ui-tick": {
    // A countdown tick should sound the same every second (a metronome), so it is not a "frequent" cue that varies.
    family: "ui", description: "Woodblock tick for countdowns and timers.", category: "ui", spatial: false, native: "volume_slider.ogg", cooldown: 0.05,
    recipe: { layers: [L("modal", { freq: 1150, modes: [[1, 1, 0.06], [2.32, 0.45, 0.035], [4.1, 0.2, 0.02]], decay: 0.08 }), L("noise", { filter: hp(3000), decay: 0.006, gain: -20 })] },
  },
  "ui-go": {
    family: "ui", description: "Bright held beep that ends a countdown.", category: "ui", spatial: false, cooldown: 0.3,
    recipe: { layers: [L("square", { freq: 880, duty: 0.5, filter: lp(5000), attack: 0.003, hold: 0.25, decay: 0.2 }), L("sine", { freq: 1760, hold: 0.25, decay: 0.15, gain: -10 })] },
  },
  "ui-purchase": {
    family: "ui", description: "Two metal bells and a click: bought.", category: "ui", spatial: false, cooldown: 0.2,
    recipe: { layers: [L("noise", { filter: hp(3500), decay: 0.01, gain: -6 }), L("modal", { freq: 1400, modes: [[1, 1, 0.45], [2.7, 0.55, 0.3], [5.1, 0.3, 0.18]], decay: 0.5 }), L("modal", { freq: 1870, modes: [[1, 1, 0.5], [2.7, 0.5, 0.3]], start: 0.07, decay: 0.55 })] },
  },
  "ui-toggle": {
    family: "ui", description: "Two-step click for a switch.", category: "ui", spatial: false, native: "volume_slider.ogg", cooldown: 0.05,
    recipe: { layers: [L("sine", { freq: 1000, decay: 0.03, curve: 3 }), L("sine", { freq: 1500, start: 0.035, decay: 0.035, curve: 3 })] },
  },
  // Pickups and rewards (2D for the local player) --------------------------------------------------------------------
  coin: {
    family: "pickup", description: "Classic two-note coin.", category: "sfx", spatial: false, frequent: true, cooldown: 0.02, maxVoices: 4, pitchJitter: 0.3, volumeJitter: 1,
    recipe: { layers: [L("square", { freq: 988, duty: 0.5, steps: [[0.07, 5]], filter: lp(6000), attack: 0.001, hold: 0.07, decay: 0.3 }), L("sine", { freq: 1976, steps: [[0.07, 5]], hold: 0.07, decay: 0.25, gain: -12 })] },
  },
  gem: {
    family: "pickup", description: "Glassy sparkle climbing a fifth and an octave.", category: "sfx", spatial: false, frequent: true, cooldown: 0.03, maxVoices: 4, pitchJitter: 0.3,
    recipe: { layers: [L("fm", { freq: 1320, fm: { ratio: 2, index: 3, indexEnd: 0.4 }, steps: [[0.06, 7], [0.12, 12]], attack: 0.002, hold: 0.12, decay: 0.4 }), L("triangle", { freq: 2640, vibrato: { rate: 9, depth: 0.3 }, start: 0.12, decay: 0.3, gain: -12 })] },
  },
  "power-up": {
    family: "pickup", description: "Fast rising arpeggio with an opening filter.", category: "sfx", spatial: false, cooldown: 0.2,
    recipe: { layers: [L("square", { freq: 330, duty: 0.3, steps: [[0.06, 4], [0.12, 7], [0.18, 12], [0.24, 16]], filter: lp(1200, 6000), attack: 0.002, hold: 0.28, decay: 0.2 }), L("saw", { freq: 165, freqEnd: 330, filter: lp(900), hold: 0.3, decay: 0.15, gain: -10 })] },
  },
  "key-pickup": {
    family: "pickup", description: "Small metal jingle.", category: "sfx", spatial: false, cooldown: 0.1,
    recipe: { layers: [L("modal", { freq: 2200, modes: [[1, 1, 0.25], [2.6, 0.5, 0.15], [4.4, 0.3, 0.1]], decay: 0.3 }), L("modal", { freq: 2650, modes: [[1, 1, 0.25], [2.6, 0.4, 0.15]], start: 0.06, decay: 0.3 })] },
  },
  heal: {
    family: "magic", description: "Soft rising chime with a shimmer.", category: "sfx", spatial: true, rolloff: MID, cooldown: 0.3,
    recipe: { layers: [L("sine", { freq: 523, steps: [[0.1, 4], [0.2, 7], [0.3, 12]], attack: 0.02, hold: 0.35, decay: 0.5 }), L("pink", { filter: hp(4000), attack: 0.2, decay: 0.6, gain: -18 }), L("triangle", { freq: 1046, steps: [[0.1, 4], [0.2, 7], [0.3, 12]], hold: 0.35, decay: 0.4, gain: -14 })] },
  },
  "level-up": {
    family: "pickup", description: "Fanfare arpeggio with an echo.", category: "sfx", spatial: false, cooldown: 0.5, priority: 7,
    recipe: { echo: { delay: 0.12, feedback: 0.3, mix: 0.25 }, layers: [L("square", { freq: 523, duty: 0.25, steps: [[0.09, 4], [0.18, 7], [0.27, 12]], filter: lp(5000), attack: 0.002, hold: 0.36, decay: 0.45 }), L("triangle", { freq: 262, steps: [[0.09, 4], [0.18, 7], [0.27, 12]], hold: 0.36, decay: 0.5, gain: -6 })] },
  },
  "reward-chest": {
    family: "pickup", description: "Lid creak, then a sparkle burst.", category: "sfx", spatial: true, rolloff: MID, cooldown: 0.5, priority: 6,
    recipe: { layers: [L("saw", { freq: 95, freqEnd: 140, filter: bp(650, 5), tremolo: { rate: 26, depth: 0.7 }, attack: 0.03, decay: 0.22 }), L("fm", { freq: 1760, fm: { ratio: 2.01, index: 3, indexEnd: 0.3 }, steps: [[0.08, 4], [0.16, 7]], start: 0.18, attack: 0.002, hold: 0.16, decay: 0.45 }), L("noise", { filter: hp(6000), start: 0.18, attack: 0.05, decay: 0.4, gain: -16 })] },
  },
  "xp-tick": {
    family: "pickup", description: "Tiny upward blip for counters filling.", category: "sfx", spatial: false, frequent: true, cooldown: 0.015, maxVoices: 3, pitchJitter: 0.5, volume: 0.7,
    recipe: { layers: [L("sine", { freq: 1400, freqEnd: 1850, attack: 0.001, decay: 0.035, curve: 2.5 })] },
  },
  // Combat (3D) -----------------------------------------------------------------------------------------------------
  whoosh: {
    family: "combat", description: "Swing through the air.", category: "sfx", spatial: true, rolloff: MID, frequent: true, maxVoices: 4, pitchJitter: 1, volumeJitter: 1.5,
    recipe: { layers: [L("pink", { filter: bp(500, 1.2, 2300), attack: 0.05, decay: 0.17, curve: 1.4 }), L("noise", { filter: bp(1800, 2, 3600), attack: 0.06, decay: 0.12, gain: -10 })] },
  },
  "sword-slash": {
    family: "combat", description: "Blade swish with a metallic ring.", category: "sfx", spatial: true, rolloff: MID, frequent: true, maxVoices: 4, pitchJitter: 0.8, volumeJitter: 1.5,
    recipe: { layers: [L("pink", { filter: bp(900, 1.3, 3200), attack: 0.03, decay: 0.18, curve: 1.5 }), L("modal", { freq: 2600, modes: [[1, 0.6, 0.25], [2.4, 0.4, 0.18], [4.1, 0.2, 0.1]], start: 0.05, decay: 0.3, gain: -8 })] },
  },
  "punch-hit": {
    family: "combat", description: "Body thump with a slap of air.", category: "sfx", spatial: true, rolloff: MID, frequent: true, maxVoices: 4, pitchJitter: 1, volumeJitter: 1.5,
    recipe: { layers: [L("sine", { freq: 150, freqEnd: 60, attack: 0.001, decay: 0.12 }), L("noise", { filter: lp(1500), decay: 0.05, gain: -4 }), L("noise", { filter: hp(3000), decay: 0.012, gain: -10 })] },
  },
  slap: {
    family: "combat", description: "Sharp open-hand crack.", category: "sfx", spatial: true, rolloff: MID, frequent: true, maxVoices: 4, pitchJitter: 1, volumeJitter: 1.5,
    recipe: { layers: [L("noise", { filter: bp(2500, 0.8), attack: 0.0005, decay: 0.05, curve: 3 }), L("sine", { freq: 420, freqEnd: 200, decay: 0.04, gain: -6 }), L("noise", { filter: hp(5000), decay: 0.02, gain: -8 })] },
  },
  "hit-heavy": {
    family: "combat", description: "Big low impact with grit.", category: "sfx", spatial: true, rolloff: FAR, maxVoices: 3, priority: 7, pitchJitter: 0.8, volumeJitter: 1,
    recipe: { layers: [L("sine", { freq: 90, freqEnd: 38, attack: 0.001, decay: 0.38, drive: 1 }), L("brown", { filter: lp(420), decay: 0.3 }), L("noise", { filter: bp(1200, 1), decay: 0.08, gain: -6 })] },
  },
  "block-clang": {
    family: "combat", description: "Metal on metal: a guarded hit.", category: "sfx", spatial: true, rolloff: MID, maxVoices: 3, pitchJitter: 0.6,
    recipe: { layers: [L("modal", { freq: 520, modes: [[1, 1, 0.9], [2.32, 0.5, 0.6], [4.25, 0.3, 0.4], [6.63, 0.2, 0.25]], attack: 0.003, decay: 0.9, drive: 0.6 }), L("noise", { filter: hp(2500), decay: 0.015, gain: -16 })] },
  },
  "bow-shot": {
    family: "combat", description: "String twang and an arrow's hiss.", category: "sfx", spatial: true, rolloff: MID, maxVoices: 3, pitchJitter: 0.6,
    recipe: { layers: [L("pluck", { freq: 110, pluck: { decay: 0.994, brightness: 0.25 }, decay: 0.45 }), L("pink", { filter: bp(1500, 1.5, 4200), start: 0.02, attack: 0.02, decay: 0.15, gain: -6 })] },
  },
  "laser-shot": {
    family: "scifi", description: "Zappy descending blaster.", category: "sfx", spatial: true, rolloff: MID, frequent: true, maxVoices: 4, pitchJitter: 0.7,
    recipe: { layers: [L("square", { freq: 1800, freqEnd: 260, slideCurve: 0.5, duty: 0.3, filter: lp(7000), attack: 0.001, decay: 0.18 }), L("sine", { freq: 1200, freqEnd: 200, slideCurve: 0.5, decay: 0.16, gain: -6 })] },
  },
  explosion: {
    family: "combat", description: "Blast, low boom and crackling tail.", category: "sfx", spatial: true, rolloff: FAR, native: "impact_explosion_03.mp3", maxVoices: 3, priority: 8, pitchJitter: 0.8, volumeJitter: 1,
    recipe: { layers: [L("brown", { filter: lp(700, 160), attack: 0.012, decay: 1.25, curve: 1.5, drive: 2 }), L("sine", { freq: 70, freqEnd: 32, attack: 0.006, decay: 0.8, drive: 1 }), L("noise", { filter: bp(900, 0.8), attack: 0.004, decay: 0.3, gain: -10 }), L("noise", { filter: bp(1200, 1), crush: { hold: 6 }, start: 0.1, attack: 0.05, decay: 0.8, gain: -22 })] },
  },
  thunder: {
    family: "magic", description: "Crack, then a long rolling rumble.", category: "sfx", spatial: false, priority: 8, cooldown: 1,
    recipe: { layers: [L("noise", { filter: hp(1200), attack: 0.001, decay: 0.12, curve: 3 }), L("brown", { filter: lp(300, 120), start: 0.05, attack: 0.1, decay: 1.8, curve: 1.3, tremolo: { rate: 3, depth: 0.5 } })] },
  },
  "magic-cast": {
    family: "magic", description: "Swelling FM shimmer for a spell.", category: "sfx", spatial: true, rolloff: MID, maxVoices: 3, pitchJitter: 0.5,
    recipe: { layers: [L("fm", { freq: 440, fm: { ratio: 1.5, index: 6, indexEnd: 1 }, attack: 0.08, decay: 0.65 }), L("triangle", { freq: 1760, vibrato: { rate: 7, depth: 0.4 }, attack: 0.1, decay: 0.5, gain: -12 }), L("pink", { filter: hp(3000), attack: 0.15, decay: 0.4, gain: -16 })] },
  },
  "magic-impact": {
    family: "magic", description: "Spell landing: FM thump and sparkle.", category: "sfx", spatial: true, rolloff: MID, maxVoices: 3, pitchJitter: 0.6,
    recipe: { layers: [L("fm", { freq: 220, fm: { ratio: 0.5, index: 5, indexEnd: 0 }, attack: 0.001, decay: 0.5 }), L("noise", { filter: bp(900, 1), decay: 0.18, gain: -6 }), L("sine", { freq: 2400, freqEnd: 3200, start: 0.03, decay: 0.2, gain: -14 })] },
  },
  "shield-up": {
    family: "scifi", description: "Rising resonant charge for a shield.", category: "sfx", spatial: true, rolloff: MID, cooldown: 0.3,
    recipe: { layers: [L("saw", { freq: 200, freqEnd: 600, filter: { type: "lowpass", freq: 800, freqEnd: 3200, q: 4 }, attack: 0.2, hold: 0.05, decay: 0.3 }), L("sine", { freq: 120, attack: 0.15, hold: 0.1, decay: 0.3, gain: -6 })] },
  },
  "ice-shatter": {
    family: "magic", description: "Crystal break: glassy partials and grit.", category: "sfx", spatial: true, rolloff: MID, maxVoices: 3, pitchJitter: 0.8,
    recipe: { echo: { delay: 0.05, feedback: 0.25, mix: 0.2 }, layers: [L("modal", { freq: 3100, modes: [[1, 1, 0.3], [1.37, 0.7, 0.25], [2.1, 0.5, 0.2], [2.9, 0.3, 0.12]], decay: 0.35 }), L("noise", { filter: hp(5000), decay: 0.12, curve: 3, gain: -4 }), L("modal", { freq: 4300, modes: [[1, 1, 0.2], [1.6, 0.6, 0.15]], start: 0.04, decay: 0.25, gain: -6 })] },
  },
  // Movement --------------------------------------------------------------------------------------------------------
  jump: {
    family: "movement", description: "Springy hop.", category: "sfx", spatial: true, rolloff: NEAR, native: "action_jump.mp3", frequent: true, pitchJitter: 0.6,
    recipe: { layers: [L("sine", { freq: 300, freqEnd: 720, attack: 0.002, decay: 0.15 }), L("noise", { filter: hp(2500), attack: 0.01, decay: 0.06, gain: -14 })] },
  },
  land: {
    family: "movement", description: "Soft thud on landing.", category: "sfx", spatial: true, rolloff: NEAR, native: "action_jump_land.mp3", frequent: true, pitchJitter: 0.8, volumeJitter: 1.5,
    recipe: { layers: [L("sine", { freq: 120, freqEnd: 50, attack: 0.001, decay: 0.15 }), L("noise", { filter: lp(800), decay: 0.08, gain: -4 })] },
  },
  "double-jump": {
    family: "movement", description: "Airy puff with a lift.", category: "sfx", spatial: true, rolloff: NEAR, frequent: true, pitchJitter: 0.6,
    recipe: { layers: [L("pink", { filter: bp(1500, 1.3, 3500), attack: 0.01, decay: 0.18 }), L("sine", { freq: 600, freqEnd: 1100, decay: 0.12, gain: -8 })] },
  },
  dash: {
    family: "movement", description: "Fast falling whoosh.", category: "sfx", spatial: true, rolloff: NEAR, frequent: true, pitchJitter: 0.8,
    recipe: { layers: [L("pink", { filter: bp(2500, 1.2, 800), attack: 0.02, decay: 0.2 }), L("sine", { freq: 200, freqEnd: 100, decay: 0.12, gain: -8 })] },
  },
  splash: {
    family: "movement", description: "Water splash with bubbles.", category: "sfx", spatial: true, rolloff: MID, native: "impact_water.mp3", pitchJitter: 0.8,
    recipe: { layers: [L("noise", { filter: bp(1200, 0.9, 380), attack: 0.003, decay: 0.4 }), L("sine", { freq: 700, freqEnd: 1100, start: 0.08, decay: 0.05, gain: -10 }), L("sine", { freq: 900, freqEnd: 1400, start: 0.16, decay: 0.04, gain: -12 }), L("sine", { freq: 620, freqEnd: 980, start: 0.23, decay: 0.05, gain: -14 })] },
  },
  // Footsteps (3D, short rolloff) ------------------------------------------------------------------------------------
  "footstep-grass": {
    family: "footstep", description: "Soft crunch on grass and dirt.", category: "sfx", spatial: true, rolloff: NEAR, frequent: true, maxVoices: 6, pitchJitter: 1, volumeJitter: 2, volume: 0.6,
    recipe: { layers: [L("noise", { filter: bp(2600, 0.6), attack: 0.004, decay: 0.09 }), L("noise", { filter: lp(800), decay: 0.05, gain: -6 })] },
  },
  "footstep-stone": {
    family: "footstep", description: "Hard click and a short thud.", category: "sfx", spatial: true, rolloff: NEAR, native: "action_footsteps_plastic.mp3", frequent: true, maxVoices: 6, pitchJitter: 1, volumeJitter: 2, volume: 0.6,
    recipe: { layers: [L("noise", { filter: bp(2500, 0.7), decay: 0.03, curve: 3 }), L("sine", { freq: 180, freqEnd: 90, decay: 0.06, gain: -2 }), L("noise", { filter: bp(900, 1), decay: 0.045, gain: -4 })] },
  },
  "footstep-wood": {
    family: "footstep", description: "Hollow knock on planks.", category: "sfx", spatial: true, rolloff: NEAR, frequent: true, maxVoices: 6, pitchJitter: 1, volumeJitter: 2, volume: 0.6,
    recipe: { layers: [L("modal", { freq: 220, modes: [[1, 1, 0.12], [2.1, 0.5, 0.08], [3.9, 0.2, 0.05]], decay: 0.14 }), L("noise", { filter: lp(2500), decay: 0.03, gain: -6 })] },
  },
  "footstep-metal": {
    family: "footstep", description: "Ringing step on metal.", category: "sfx", spatial: true, rolloff: NEAR, frequent: true, maxVoices: 6, pitchJitter: 1, volumeJitter: 2, volume: 0.6,
    recipe: { layers: [L("modal", { freq: 700, modes: [[1, 1, 0.32], [2.7, 0.45, 0.22], [5.2, 0.25, 0.14]], attack: 0.002, decay: 0.34, drive: 0.6 }), L("noise", { filter: hp(3000), decay: 0.012, gain: -14 })] },
  },
  "footstep-sand": {
    family: "footstep", description: "Soft shuffle on sand.", category: "sfx", spatial: true, rolloff: NEAR, frequent: true, maxVoices: 6, pitchJitter: 1, volumeJitter: 2, volume: 0.6,
    recipe: { layers: [L("noise", { filter: lp(2200), attack: 0.012, decay: 0.12, curve: 1.5 })] },
  },
  "footstep-snow": {
    family: "footstep", description: "Squeaky crunch on snow and ice.", category: "sfx", spatial: true, rolloff: NEAR, frequent: true, maxVoices: 6, pitchJitter: 1, volumeJitter: 2, volume: 0.6,
    recipe: { layers: [L("noise", { filter: bp(1800, 0.8), crush: { hold: 3 }, attack: 0.008, decay: 0.12 }), L("noise", { filter: lp(4000), decay: 0.06, gain: -8 })] },
  },
  // Ambience loops (2D beds) ----------------------------------------------------------------------------------------
  "wind-loop": {
    family: "ambience", description: "Gusting wind bed.", category: "ambience", spatial: false, loop: true, volume: 0.7, maxVoices: 1,
    recipe: { loop: true, duration: 6, layers: [L("pink", { filter: bp(420, 0.9), tremolo: { rate: 0.17, depth: 0.55 }, attack: 0, sustain: 1, duration: 6 }), L("brown", { filter: lp(300), sustain: 1, duration: 6, gain: -6 })] },
  },
  "rain-loop": {
    family: "ambience", description: "Steady rain hiss with patter.", category: "ambience", spatial: false, loop: true, volume: 0.7, maxVoices: 1,
    recipe: { loop: true, duration: 5, layers: [L("noise", { filter: bp(4500, 0.4), sustain: 1, duration: 5 }), L("pink", { filter: lp(5000), sustain: 1, duration: 5, gain: -4 }), L("noise", { filter: bp(3000, 2), crush: { hold: 5 }, sustain: 1, duration: 5, tremolo: { rate: 11, depth: 0.6 }, gain: -12 })] },
  },
  "fire-loop": {
    family: "ambience", description: "Low roar with crackles.", category: "ambience", spatial: true, rolloff: MID, loop: true, volume: 0.8, maxVoices: 2,
    recipe: { loop: true, duration: 5, layers: [L("brown", { filter: lp(500), sustain: 1, duration: 5 }), L("noise", { filter: bp(3200, 1.5), crush: { hold: 9 }, tremolo: { rate: 13, depth: 0.9 }, sustain: 1, duration: 5, gain: -8 })] },
  },
  "cave-drone": {
    family: "ambience", description: "Deep slow-breathing drone.", category: "ambience", spatial: false, loop: true, volume: 0.6, maxVoices: 1,
    recipe: { loop: true, duration: 8, layers: [L("sine", { freq: 55, sustain: 1, duration: 8, tremolo: { rate: 0.125, depth: 0.4 } }), L("sine", { freq: 82.5, sustain: 1, duration: 8, gain: -6, tremolo: { rate: 0.25, depth: 0.5 } }), L("pink", { filter: lp(220), sustain: 1, duration: 8, gain: -10 })] },
  },
  "ocean-loop": {
    family: "ambience", description: "Waves rolling in and out.", category: "ambience", spatial: false, loop: true, volume: 0.7, maxVoices: 1,
    recipe: { loop: true, duration: 8, layers: [L("brown", { filter: lp(700), tremolo: { rate: 0.125, depth: 0.8 }, sustain: 1, duration: 8 }), L("pink", { filter: hp(1500), tremolo: { rate: 0.125, depth: 0.9 }, sustain: 1, duration: 8, gain: -10 })] },
  },
  "machine-hum": {
    family: "scifi", description: "Electrical hum for machines and bases.", category: "ambience", spatial: true, rolloff: MID, loop: true, volume: 0.6, maxVoices: 2,
    recipe: { loop: true, duration: 4, layers: [L("saw", { freq: 60, filter: lp(320), sustain: 1, duration: 4 }), L("sine", { freq: 120, sustain: 1, duration: 4, tremolo: { rate: 4, depth: 0.25 }, gain: -6 }), L("square", { freq: 240, duty: 0.1, filter: lp(900), sustain: 1, duration: 4, gain: -18 })] },
  },
} satisfies Record<string, SfxPresetDef>;

export type SfxPresetName = keyof typeof PRESETS;
export const SFX_PRESETS: Record<SfxPresetName, SfxPresetDef> = PRESETS;
export const SFX_PRESET_NAMES = Object.keys(PRESETS) as SfxPresetName[];

export type SfxPackName = "ui" | "countdown" | "pickups" | "combat" | "magic" | "scifi" | "movement" | "footsteps" | "ambience" | "steal-and-slap" | "sword-fighter" | "simulator" | "obby";
export const SFX_PACKS: Record<SfxPackName, { description: string; cues: SfxPresetName[] }> = {
  ui: { description: "Menus and buttons.", cues: ["ui-click", "ui-hover", "ui-open", "ui-close", "ui-confirm", "ui-error", "ui-notify", "ui-purchase", "ui-toggle"] },
  countdown: { description: "Round timers.", cues: ["ui-tick", "ui-go"] },
  pickups: { description: "Collectables and rewards.", cues: ["coin", "gem", "power-up", "key-pickup", "heal", "level-up", "reward-chest", "xp-tick"] },
  combat: { description: "Melee, ranged and explosions.", cues: ["whoosh", "sword-slash", "punch-hit", "slap", "hit-heavy", "block-clang", "bow-shot", "explosion"] },
  magic: { description: "Spells and elements.", cues: ["magic-cast", "magic-impact", "heal", "ice-shatter", "thunder", "shield-up"] },
  scifi: { description: "Blasters, shields and machines.", cues: ["laser-shot", "shield-up", "machine-hum", "power-up"] },
  movement: { description: "Jumps, landings, dashes and water.", cues: ["jump", "land", "double-jump", "dash", "splash"] },
  footsteps: { description: "Footsteps per floor material (SfxPlayer.footstep).", cues: ["footstep-grass", "footstep-stone", "footstep-wood", "footstep-metal", "footstep-sand", "footstep-snow"] },
  ambience: { description: "Looping beds.", cues: ["wind-loop", "rain-loop", "fire-loop", "cave-drone", "ocean-loop"] },
  "steal-and-slap": { description: "Slap and steal party games.", cues: ["slap", "whoosh", "hit-heavy", "coin", "ui-purchase", "jump", "land", "ui-click", "reward-chest"] },
  "sword-fighter": { description: "Sword combat games.", cues: ["sword-slash", "whoosh", "block-clang", "hit-heavy", "punch-hit", "level-up"] },
  simulator: { description: "Simulators: collect, upgrade, rebirth.", cues: ["coin", "gem", "xp-tick", "level-up", "reward-chest", "ui-click", "ui-purchase", "ui-notify"] },
  obby: { description: "Obstacle courses.", cues: ["jump", "land", "double-jump", "dash", "splash", "ui-go", "ui-tick", "level-up"] },
};
export const SFX_PACK_NAMES = Object.keys(SFX_PACKS) as SfxPackName[];

/** Floor material -> footstep cue (SfxPlayer.footstep); unknown materials use `default`. */
export const FOOTSTEP_MATERIALS: Record<string, string> = {
  Grass: "footstep-grass", LeafyGrass: "footstep-grass", Ground: "footstep-grass", Mud: "footstep-grass", Fabric: "footstep-grass", Carpet: "footstep-grass",
  Sand: "footstep-sand", Salt: "footstep-sand",
  Snow: "footstep-snow", Glacier: "footstep-snow", Ice: "footstep-snow",
  Wood: "footstep-wood", WoodPlanks: "footstep-wood",
  Metal: "footstep-metal", DiamondPlate: "footstep-metal", CorrodedMetal: "footstep-metal", Foil: "footstep-metal",
  Water: "splash",
  default: "footstep-stone",
};

export const SFX_QA_RULES = [
  "sfx-asset-missing",
  "sfx-unknown-native",
  "sfx-placeholder-asset",
  "sfx-clipping",
  "sfx-loudness-off",
  "sfx-loop-seam",
  "sfx-dc-offset",
  "sfx-no-variation",
  "sfx-ui-spatial",
  "sfx-3d-range",
  "sfx-voice-budget",
  "sfx-hot-volume",
  "sfx-long-oneshot",
  "sfx-late-onset",
  "sfx-abrupt-end",
  "sfx-import-limits",
  "sfx-duplicate-cue",
] as const;

// Cues ------------------------------------------------------------------------------------------------------------

export interface SfxCueSpec {
  name: string;
  preset?: SfxPresetName;
  recipe?: SynthRecipe;
  /** A procedural music loop (ADR-016): genre, seed, key, mode, bpm, bars. Plays on the music bus, looped. */
  music?: MusicSpec;
  /** Own asset ids (rbxassetid://123, a bare number or rbxasset://sounds/<client file>); several = variants. */
  assets?: string[];
  category?: SfxCategory;
  spatial?: boolean;
  volume?: number;
  pitch?: number;
  pitchJitter?: number;
  volumeJitter?: number;
  cooldown?: number;
  maxVoices?: number;
  priority?: number;
  loop?: boolean;
  rolloff?: { min: number; max: number; mode?: RolloffMode };
  /** A client sound file name used until the atlas id is recorded; false for none. */
  native?: string | false;
  frequent?: boolean;
}

export interface ResolvedCue {
  name: string;
  category: SfxCategory;
  spatial: boolean;
  volume: number;
  pitch: number;
  pitchJitter: number;
  volumeJitter: number;
  cooldown: number;
  maxVoices: number;
  priority: number;
  loop: boolean;
  rolloff?: { min: number; max: number; mode: RolloffMode };
  frequent: boolean;
  recipe?: SynthRecipe;
  music?: MusicSpec;
  assets?: string[];
  native?: string;
}

const CUE_NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function resolveCue(raw: SfxCueSpec | string): ResolvedCue {
  const spec: SfxCueSpec = typeof raw === "string" ? { name: raw, preset: raw as SfxPresetName } : raw;
  if (typeof spec.name !== "string" || !CUE_NAME.test(spec.name)) throw new Error(`cue name ${JSON.stringify(spec.name)} must be lowercase letters, digits and dashes`);
  const music = spec.music ? musicOf(spec.music) : undefined;
  const presetName = spec.preset ?? (!spec.recipe && !spec.assets && !music && spec.name in SFX_PRESETS ? (spec.name as SfxPresetName) : undefined);
  const preset = presetName ? SFX_PRESETS[presetName] : undefined;
  if (presetName && !preset) throw new Error(`unknown SFX preset ${presetName} (see sfx_build mode=presets)`);
  if (!preset && !spec.recipe && !spec.assets?.length && !music) throw new Error(`cue ${spec.name} needs a preset, a recipe, music or assets`);
  if (music && (spec.recipe || preset)) throw new Error(`cue ${spec.name}: music replaces preset and recipe; give one`);
  const category = spec.category ?? preset?.category ?? (music ? "music" : "sfx");
  if (!SFX_CATEGORIES.includes(category)) throw new Error(`cue ${spec.name}: category must be one of ${SFX_CATEGORIES.join(", ")}`);
  const spatial = spec.spatial ?? preset?.spatial ?? false;
  const loop = spec.loop ?? preset?.loop ?? spec.recipe?.loop ?? (music ? true : false);
  const rolloffIn = spec.rolloff ?? preset?.rolloff ?? (spatial ? MID : undefined);
  const native = spec.native === false ? undefined : (spec.native ?? preset?.native);
  const recipe = spec.recipe ?? (spec.assets?.length && !spec.preset ? undefined : preset?.recipe);
  return {
    name: spec.name,
    category,
    spatial,
    volume: spec.volume ?? preset?.volume ?? 1,
    pitch: spec.pitch ?? 1,
    pitchJitter: spec.pitchJitter ?? preset?.pitchJitter ?? 0,
    volumeJitter: spec.volumeJitter ?? preset?.volumeJitter ?? 0,
    cooldown: spec.cooldown ?? preset?.cooldown ?? 0,
    maxVoices: Math.max(1, Math.round(spec.maxVoices ?? preset?.maxVoices ?? (loop ? 1 : 3))),
    priority: Math.min(10, Math.max(0, spec.priority ?? preset?.priority ?? 5)),
    loop,
    ...(rolloffIn ? { rolloff: { min: rolloffIn.min, max: rolloffIn.max, mode: (rolloffIn as { mode?: RolloffMode }).mode ?? "InverseTapered" } } : {}),
    frequent: spec.frequent ?? preset?.frequent ?? false,
    ...(recipe ? { recipe: { ...recipe, loop } } : {}),
    ...(music && !spec.assets?.length ? { music } : {}),
    ...(spec.assets?.length ? { assets: spec.assets.map(String) } : {}),
    ...(native ? { native } : {}),
  };
}

/** A checked music spec with only its known fields, in a fixed order (it is stored in the atlas manifest). */
function musicOf(m: MusicSpec): MusicSpec {
  normalizeMusicSpec(m);
  const out: MusicSpec = { genre: m.genre };
  if (m.seed !== undefined) out.seed = m.seed;
  if (m.key !== undefined) out.key = m.key;
  if (m.mode !== undefined) out.mode = m.mode;
  if (m.bpm !== undefined) out.bpm = m.bpm;
  if (m.bars !== undefined) out.bars = m.bars;
  return out;
}

export interface SfxKitSpec {
  name?: string;
  pack?: SfxPackName | SfxPackName[];
  cues?: Array<SfxCueSpec | string>;
  buses?: Partial<Record<SfxBus, number>>;
  maxVoices?: number;
  /** Loudness target for rendered sounds (LUFS). */
  lufs?: number;
  /** Floor material -> cue overrides for footsteps. */
  materials?: Record<string, string>;
}

/** Pack cues first, then custom cues (a custom cue replaces a pack cue of the same name). */
export function kitCues(spec: SfxKitSpec): ResolvedCue[] {
  const out: ResolvedCue[] = [];
  const packs = spec.pack === undefined ? [] : Array.isArray(spec.pack) ? spec.pack : [spec.pack];
  for (const p of packs) {
    if (!SFX_PACKS[p]) throw new Error(`unknown SFX pack ${p} (see sfx_build mode=presets)`);
    for (const c of SFX_PACKS[p].cues) if (!out.some((o) => o.name === c)) out.push(resolveCue(c));
  }
  for (const raw of spec.cues ?? []) {
    const cue = resolveCue(raw);
    const at = out.findIndex((o) => o.name === cue.name && packs.length > 0);
    if (at >= 0) out[at] = cue;
    else out.push(cue);
  }
  if (!out.length) throw new Error("the kit has no cues: give pack, cues or both");
  return out;
}

// Rendering -------------------------------------------------------------------------------------------------------

export interface RenderStat {
  seconds: number;
  loop: boolean;
  peakDb: number;
  lufs: number;
  dc: number;
  seam: number;
  /** Envelope ends (ADR-041); absent for stats read back from an atlas manifest. */
  onsetMs?: number;
  tailDb?: number;
}

const renderCache = new Map<string, Rendered>();

function recipeKey(recipe: SynthRecipe, lufs: number): string {
  return createHash("sha256").update(JSON.stringify({ recipe, lufs })).digest("hex").slice(0, 16);
}

function renderCached(recipe: SynthRecipe, lufs = DEFAULT_LUFS): Rendered {
  const key = recipeKey(recipe, lufs);
  let r = renderCache.get(key);
  if (!r) {
    r = renderRecipe({ ...recipe, lufs });
    if (renderCache.size > 256) renderCache.clear();
    renderCache.set(key, r);
  }
  return r;
}

function renderMusicCached(music: MusicSpec, lufs: number): Rendered {
  const key = `music:${recipeKey(music as unknown as SynthRecipe, lufs)}`;
  let r = renderCache.get(key);
  if (!r) {
    r = renderMusic(music, { lufs });
    if (renderCache.size > 256) renderCache.clear();
    renderCache.set(key, r);
  }
  return r;
}

/** Whether RGblox renders this cue into the atlas (a synthesized recipe or a music loop). */
function rendered(c: ResolvedCue): boolean {
  return !!(c.recipe || c.music);
}

function renderCue(c: ResolvedCue, lufs: number): Rendered {
  return c.music ? renderMusicCached(c.music, lufs) : renderCached(c.recipe!, lufs);
}

function cueKey(c: ResolvedCue, lufs: number): string {
  return c.music ? recipeKey({ music: c.music } as unknown as SynthRecipe, lufs) : recipeKey(c.recipe!, lufs);
}

export function renderPresetSound(name: SfxPresetName, lufs = DEFAULT_LUFS): Rendered {
  const p = SFX_PRESETS[name];
  if (!p) throw new Error(`unknown SFX preset ${String(name)}`);
  return renderCached({ ...p.recipe, loop: p.loop ?? p.recipe.loop ?? false }, lufs);
}

function statOf(r: Rendered, loop: boolean): RenderStat {
  return { seconds: r.samples.length / r.sampleRate, loop, peakDb: r.peakDb, lufs: r.lufs, dc: dcOffset(r.samples), seam: loop ? loopSeam(r.samples) : 0, ...envelopeEnds(r.samples, r.sampleRate) };
}

export const ATLAS_FORMAT = "rgblox-sfx-atlas/1";
export const ATLAS_FILE = "sfx-atlas.wav";
const ATLAS_PREROLL = 0.05;
const ATLAS_GAP = 0.25;

export interface AtlasCue {
  start: number;
  end: number;
  loop: boolean;
  lufs: number;
  peak: number;
  dc: number;
  seam: number;
  recipe: string;
}

export interface AtlasManifest {
  format: typeof ATLAS_FORMAT;
  file: string;
  sampleRate: number;
  seconds: number;
  bytes: number;
  /** sha256 of the WAV file and of its PCM data. */
  sha256: string;
  pcm: string;
  lufs: number;
  cues: Record<string, AtlasCue>;
  /** The uploaded asset id, kept only while `recordedPcm` equals `pcm`. */
  asset?: string;
  recordedPcm?: string;
  /** The kit the atlas was rendered from, so record and build need not repeat it. */
  kit?: SfxKitSpec;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Renders every synthesized cue of the kit into one WAV with silent gaps, plus per-cue WAVs. */
export function renderAtlas(spec: SfxKitSpec, previous?: AtlasManifest): { wav: Uint8Array; manifest: AtlasManifest; files: Record<string, Uint8Array>; stats: Record<string, RenderStat>; droppedAsset?: string } {
  const lufs = spec.lufs ?? DEFAULT_LUFS;
  const cues = kitCues(spec).filter(rendered);
  if (!cues.length) throw new Error("no cue in this kit has a recipe or music to render (own asset ids are not rendered)");
  const parts: Array<{ name: string; r: Rendered; loop: boolean }> = cues.map((c) => ({ name: c.name, r: renderCue(c, lufs), loop: c.loop }));
  const fs = SAMPLE_RATE;
  let cursor = ATLAS_PREROLL;
  const regions: Record<string, AtlasCue> = {};
  const stats: Record<string, RenderStat> = {};
  for (const p of parts) {
    const len = p.r.samples.length / fs;
    const st = statOf(p.r, p.loop);
    stats[p.name] = st;
    regions[p.name] = { start: round3(cursor), end: round3(cursor + len), loop: p.loop, lufs: round3(st.lufs), peak: round3(st.peakDb), dc: round3(st.dc), seam: round3(st.seam), recipe: cueKey(cues.find((c) => c.name === p.name)!, lufs) };
    cursor = Math.ceil((cursor + len + ATLAS_GAP) * 1000) / 1000;
  }
  const total = Math.round((cursor + ATLAS_PREROLL - ATLAS_GAP + 0.05) * fs);
  const mix = new Float32Array(total);
  for (const p of parts) {
    const at = Math.round(regions[p.name]!.start * fs);
    mix.set(p.r.samples, at);
  }
  const wav = encodeWav(mix, fs);
  const pcm = createHash("sha256").update(wav.subarray(44)).digest("hex");
  const manifest: AtlasManifest = {
    format: ATLAS_FORMAT,
    file: ATLAS_FILE,
    sampleRate: fs,
    seconds: round3(total / fs),
    bytes: wav.length,
    sha256: createHash("sha256").update(wav).digest("hex"),
    pcm,
    lufs,
    cues: regions,
    kit: spec,
  };
  let droppedAsset: string | undefined;
  if (previous?.asset) {
    if (previous.recordedPcm === pcm) {
      manifest.asset = previous.asset;
      manifest.recordedPcm = pcm;
    } else droppedAsset = previous.asset;
  }
  const files: Record<string, Uint8Array> = {};
  for (const p of parts) files[p.name] = encodeWav(p.r.samples, fs);
  return { wav, manifest, files, stats, ...(droppedAsset ? { droppedAsset } : {}) };
}

/** Normalizes an asset id: rbxassetid://123 or 123. Throws for anything else, including 0. */
export function normalizeAssetId(id: string): string {
  const m = /^(?:rbxassetid:\/\/)?(\d{1,20})$/.exec(String(id).trim());
  if (!m || /^0+$/.test(m[1]!)) throw new Error(`not an asset id: ${JSON.stringify(id)} (expected rbxassetid://<number> from the upload)`);
  return `rbxassetid://${m[1]}`;
}

/** Records the uploaded atlas id. The WAV must be the one the manifest describes (same PCM), so ids never go stale. */
export function recordAtlas(manifest: AtlasManifest, wav: Uint8Array, assetId: string): AtlasManifest {
  const id = normalizeAssetId(assetId);
  const pcm = createHash("sha256").update(wav.subarray(44)).digest("hex");
  if (pcm !== manifest.pcm) throw new Error("the atlas WAV does not match its manifest (re-render, upload the new file, then record its id)");
  return { ...manifest, asset: id, recordedPcm: pcm };
}

function atlasUsable(m: AtlasManifest | undefined): m is AtlasManifest & { asset: string } {
  return !!m && typeof m.asset === "string" && m.recordedPcm === m.pcm;
}

// Compile -----------------------------------------------------------------------------------------------------------

export interface CueAsset {
  id: string;
  region?: [number, number];
  loopRegion?: [number, number];
}

export interface CompiledCue extends Omit<ResolvedCue, "recipe" | "assets" | "native" | "frequent"> {
  assets: CueAsset[];
}

export interface SfxIssue {
  severity: "error" | "warning";
  code: (typeof SFX_QA_RULES)[number];
  cue: string;
  message: string;
}

export interface SfxQA {
  cues: number;
  silent: string[];
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  issues: SfxIssue[];
}

function playableAssets(c: ResolvedCue, atlas: AtlasManifest | undefined): CueAsset[] {
  if (c.assets?.length) return c.assets.map((id) => ({ id: /^\d+$/.test(id) ? `rbxassetid://${id}` : id }));
  if (rendered(c) && atlasUsable(atlas) && atlas.cues[c.name]) {
    const r = atlas.cues[c.name]!;
    return [{ id: atlas.asset, region: [r.start, r.end], ...(r.loop ? { loopRegion: [r.start, r.end] as [number, number] } : {}) }];
  }
  if (c.native) return [{ id: `rbxasset://sounds/${c.native}` }];
  return [];
}

export function analyzeSfxKit(cues: ResolvedCue[], stats: Record<string, RenderStat>, kit: { maxVoices?: number; atlasSeconds?: number; atlasBytes?: number; atlas?: AtlasManifest; lufs?: number } = {}): SfxQA {
  const target = kit.lufs ?? DEFAULT_LUFS;
  const issues: SfxIssue[] = [];
  const add = (severity: SfxIssue["severity"], code: SfxIssue["code"], cue: string, message: string): void => {
    issues.push({ severity, code, cue, message });
  };
  const seen = new Set<string>();
  const silent: string[] = [];
  for (const c of cues) {
    if (seen.has(c.name)) add("error", "sfx-duplicate-cue", c.name, `Two cues are named ${c.name}; SfxPlayer would only keep one`);
    seen.add(c.name);
    for (const id of c.assets ?? []) {
      const nat = /^rbxasset:\/\/sounds\/(.+)$/.exec(id);
      if (nat) {
        if (!CLIENT_SOUNDS.includes(nat[1]!)) add("error", "sfx-unknown-native", c.name, `${id} does not ship with the Roblox client (client 0.749 has ${CLIENT_SOUNDS.length} sounds: see sfx_build mode=presets)`);
      } else if (!/^(?:rbxassetid:\/\/)?\d+$/.test(id) || /^(?:rbxassetid:\/\/)?0+$/.test(id)) {
        add("error", "sfx-placeholder-asset", c.name, `${JSON.stringify(id)} is not a Roblox asset id; upload the sound and use rbxassetid://<id>`);
      }
    }
    if (c.native && !CLIENT_SOUNDS.includes(c.native)) add("error", "sfx-unknown-native", c.name, `rbxasset://sounds/${c.native} does not ship with the Roblox client`);
    if (playableAssets(c, kit.atlas).length === 0) silent.push(c.name);
    const st = stats[c.name];
    if (st) {
      if (st.peakDb > -1 + 0.01) add("error", "sfx-clipping", c.name, `Peak ${st.peakDb.toFixed(2)} dBFS is above the -1 dBFS ceiling; it can clip after Roblox's transcode`);
      if (Math.abs(st.lufs - target) > 3) add("warning", "sfx-loudness-off", c.name, `Loudness ${st.lufs.toFixed(1)} LUFS is more than 3 LU from the kit target (${target}); it will sound ${st.lufs < target ? "quiet" : "loud"} next to the others`);
      if (st.loop && st.seam > 4) add("warning", "sfx-loop-seam", c.name, `The loop's end does not meet its start (seam ${st.seam.toFixed(1)}x the sound's own movement): it clicks each time it loops`);
      if (Math.abs(st.dc) > 0.005) add("warning", "sfx-dc-offset", c.name, `DC offset ${st.dc.toFixed(3)}: starts and stops click; high-pass the recipe`);
      const limit = c.category === "ui" ? 1.5 : 4;
      if (!c.loop && st.onsetMs !== undefined && st.onsetMs > 40) add("warning", "sfx-late-onset", c.name, `${st.onsetMs} ms of near silence before the sound starts: it feels late against the action; trim the head`);
      if (!c.loop && st.tailDb !== undefined && st.tailDb > -18) add("warning", "sfx-abrupt-end", c.name, `Ends at ${st.tailDb.toFixed(1)} dB of its loudest moment: it is cut off, not decayed; give it a release`);
      if (!c.loop && st.seconds > limit) add("warning", "sfx-long-oneshot", c.name, `One-shot lasts ${st.seconds.toFixed(2)} s (over ${limit} s for ${c.category}); long tails pile up when it repeats`);
    }
    if (c.frequent && c.pitchJitter === 0 && c.volumeJitter === 0 && (c.assets?.length ?? 1) <= 1) add("warning", "sfx-no-variation", c.name, "Plays often but never varies: give it pitchJitter or volumeJitter, or several assets, so repeats do not sound mechanical");
    if (c.category === "ui" && c.spatial) add("warning", "sfx-ui-spatial", c.name, "UI sounds belong to the player, not a place in the world: make it 2D (spatial: false)");
    if (c.spatial) {
      const r = c.rolloff;
      if (!r || r.min >= r.max) add("warning", "sfx-3d-range", c.name, "3D cue without a valid rolloff (min < max studs)");
      else if (r.max > 400) add("warning", "sfx-3d-range", c.name, `Heard up to ${r.max} studs away: most of the map hears it; keep 3D cues under 400 studs or make it 2D`);
    }
    if (c.volume > 3) add("warning", "sfx-hot-volume", c.name, `Volume ${c.volume} is above 3; raise it in the mix (bus) or re-render instead`);
  }
  if ((kit.maxVoices ?? 24) > 32) add("warning", "sfx-voice-budget", "*", `maxVoices ${kit.maxVoices} is above 32 voices; phones mix fewer sounds well`);
  const loops = cues.filter((c) => c.loop).length;
  if (loops > 8) add("warning", "sfx-voice-budget", "*", `${loops} looping cues: keep at most 8 beds and drones in one kit`);
  if ((kit.atlasSeconds ?? 0) > IMPORT_LIMITS.seconds) add("error", "sfx-import-limits", "*", `The atlas lasts ${kit.atlasSeconds} s; Roblox imports audio shorter than 7 minutes: split the kit`);
  if ((kit.atlasBytes ?? 0) > IMPORT_LIMITS.bytes) add("error", "sfx-import-limits", "*", `The atlas is ${(kit.atlasBytes! / 1048576).toFixed(1)} MB; Roblox imports audio under 20 MB: split the kit`);
  if (silent.length) add("warning", "sfx-asset-missing", silent.join(", "), `Silent until the sound atlas id is recorded (render, upload once, record): ${silent.join(", ")}`);
  const errors = issues.filter((i) => i.severity === "error").length;
  // One warning grades B (ADR-041); a kit waiting for its one upload is a workflow step and costs nothing.
  const warnings = issues.filter((i) => i.severity === "warning" && i.code !== "sfx-asset-missing").length;
  const score = Math.max(0, 100 - errors * 20 - warnings * 11);
  return { cues: cues.length, silent, score, grade: score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F", issues };
}

const COLUMN_WIDTH = 120;
const TAB = 4;
const luauKey = (k: string): string => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `[${JSON.stringify(k)}]`);

function luauScalar(v: unknown): string | undefined {
  if (v === null || v === undefined) return "nil";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : "0";
  if (typeof v === "string") return JSON.stringify(v);
  return undefined;
}

function luauInline(v: unknown): string {
  const sc = luauScalar(v);
  if (sc !== undefined) return sc;
  if (Array.isArray(v)) return v.length ? `{ ${v.map(luauInline).join(", ")} }` : "{}";
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
  return entries.length ? `{ ${entries.map(([k, x]) => `${luauKey(k)} = ${luauInline(x)}`).join(", ")} }` : "{}";
}

/** Luau table text laid out the way StyLua does: one line when it fits in 120 columns, else one entry per line. */
function luauValue(v: unknown, depth: number, prefix: number): string {
  const inline = luauInline(v);
  if (luauScalar(v) !== undefined || depth * TAB + prefix + inline.length + 1 <= COLUMN_WIDTH) return inline;
  const ind = "\t".repeat(depth + 1);
  const close = "\t".repeat(depth);
  if (Array.isArray(v)) return `{\n${v.map((x) => `${ind}${luauValue(x, depth + 1, 0)},`).join("\n")}\n${close}}`;
  const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
  return `{\n${entries.map(([k, x]) => `${ind}${luauKey(k)} = ${luauValue(x, depth + 1, luauKey(k).length + 3)},`).join("\n")}\n${close}}`;
}

export const SFX_CONFIG_HEADER = "--!strict\n-- RGblox SFX config";

export function emitSfxConfigLuau(config: Record<string, unknown>): string {
  return `${SFX_CONFIG_HEADER} (generated by sfx_build; SfxPlayer reads it). Regenerate with sfx_build rather than editing.\nlocal config = ${luauValue(config, 0, "local config = ".length)}\n\nreturn config\n`;
}

/** Compiles a kit to SfxPlayer's config, with SFX QA. Synthesized cues use the recorded atlas when its PCM matches. */
export function compileSfxKit(spec: SfxKitSpec, atlas?: AtlasManifest): { name: string; cues: CompiledCue[]; config: Record<string, unknown>; configLuau: string; qa: SfxQA; stats: Record<string, RenderStat> } {
  const name = (spec.name ?? "Game").replace(/[^A-Za-z0-9_]/g, "") || "Game";
  const cues = kitCues(spec);
  const lufs = spec.lufs ?? DEFAULT_LUFS;
  const stats: Record<string, RenderStat> = {};
  for (const c of cues) {
    if (!rendered(c)) continue;
    const fromAtlas = atlas?.cues[c.name];
    stats[c.name] = fromAtlas && atlas!.lufs === lufs ? { seconds: fromAtlas.end - fromAtlas.start, loop: fromAtlas.loop, peakDb: fromAtlas.peak, lufs: fromAtlas.lufs, dc: fromAtlas.dc, seam: fromAtlas.seam } : statOf(renderCue(c, lufs), c.loop);
  }
  const compiled: CompiledCue[] = cues.map((c) => {
    const { recipe: _r, music: _m, assets: _a, native: _n, frequent: _f, ...rest } = c;
    return { ...rest, assets: playableAssets(c, atlas) };
  });
  const maxVoices = Math.max(1, Math.round(spec.maxVoices ?? 24));
  const qa = analyzeSfxKit(cues, stats, { maxVoices, atlas, lufs, ...(atlas ? { atlasSeconds: atlas.seconds, atlasBytes: atlas.bytes } : {}) });
  const buses = { ...SFX_BUS_DEFAULTS, ...(spec.buses ?? {}) };
  const config: Record<string, unknown> = {
    version: 1,
    name,
    maxVoices,
    buses,
    materials: { ...FOOTSTEP_MATERIALS, ...(spec.materials ?? {}) },
    cues: Object.fromEntries(
      compiled.map((c) => [
        c.name,
        {
          assets: c.assets.map((a) => ({ id: a.id, ...(a.region ? { region: a.region } : {}), ...(a.loopRegion ? { loopRegion: a.loopRegion } : {}) })),
          category: c.category,
          spatial: c.spatial,
          volume: c.volume,
          pitch: c.pitch,
          pitchJitter: c.pitchJitter,
          volumeJitter: c.volumeJitter,
          cooldown: c.cooldown,
          maxVoices: c.maxVoices,
          priority: c.priority,
          loop: c.loop,
          ...(c.rolloff ? { rolloff: [c.rolloff.min, c.rolloff.max], rolloffMode: c.rolloff.mode } : {}),
        },
      ]),
    ),
  };
  return { name, cues: compiled, config, configLuau: emitSfxConfigLuau(config), qa, stats };
}

// WAV inspection ----------------------------------------------------------------------------------------------------

export interface WavReport {
  sampleRate: number;
  channels: number;
  bits: number;
  seconds: number;
  bytes: number;
  peakDb: number;
  lufs: number;
  dc: number;
  issues: Array<{ severity: "error" | "warning"; code: string; message: string }>;
}

/** Checks a WAV against Roblox's import rules and RGblox's levels before the owner uploads it. */
export function analyzeWav(bytes: Uint8Array): WavReport {
  const d = decodeWav(bytes);
  const mono = new Float32Array(d.frames);
  for (const ch of d.data) for (let i = 0; i < d.frames; i++) mono[i] = mono[i]! + ch[i]! / d.channels;
  const seconds = d.frames / d.sampleRate;
  const issues: WavReport["issues"] = [];
  if (d.sampleRate > IMPORT_LIMITS.sampleRate) issues.push({ severity: "error", code: "sfx-import-limits", message: `Sample rate ${d.sampleRate} Hz: Roblox imports audio at 48 kHz or less` });
  if (seconds >= IMPORT_LIMITS.seconds) issues.push({ severity: "error", code: "sfx-import-limits", message: `Lasts ${seconds.toFixed(1)} s: Roblox imports audio shorter than 7 minutes` });
  if (bytes.length >= IMPORT_LIMITS.bytes) issues.push({ severity: "error", code: "sfx-import-limits", message: `${(bytes.length / 1048576).toFixed(1)} MB: Roblox imports audio under 20 MB` });
  if (!(IMPORT_LIMITS.channels as readonly number[]).includes(d.channels)) issues.push({ severity: "error", code: "sfx-import-limits", message: `${d.channels} channels: Roblox imports mono, stereo, 3.0 or 5.1` });
  const pk = peakDb(mono);
  const lufs = d.frames ? integratedLoudness(mono, d.sampleRate) : -Infinity;
  const dc = dcOffset(mono);
  if (pk > -1 + 0.01) issues.push({ severity: "warning", code: "sfx-clipping", message: `Peak ${pk.toFixed(2)} dBFS: keep peaks at or under -1 dBFS` });
  if (Number.isFinite(lufs) && Math.abs(lufs - DEFAULT_LUFS) > 6) issues.push({ severity: "warning", code: "sfx-loudness-off", message: `Loudness ${lufs.toFixed(1)} LUFS (RGblox kits sit at ${DEFAULT_LUFS})` });
  if (Math.abs(dc) > 0.005) issues.push({ severity: "warning", code: "sfx-dc-offset", message: `DC offset ${dc.toFixed(3)}` });
  return { sampleRate: d.sampleRate, channels: d.channels, bits: d.bits, seconds: round3(seconds), bytes: bytes.length, peakDb: round3(pk), lufs: Number.isFinite(lufs) ? round3(lufs) : -Infinity, dc: round3(dc), issues };
}
