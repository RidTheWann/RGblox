import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { z } from "zod";
import { WAVES } from "../core/audio/synth.ts";
import { FILTER_TYPES } from "../core/audio/dsp.ts";
import {
  analyzeWav,
  ATLAS_FILE,
  CLIENT_SOUNDS,
  compileSfxKit,
  FOOTSTEP_MATERIALS,
  IMPORT_LIMITS,
  recordAtlas,
  renderAtlas,
  SFX_BUS_DEFAULTS,
  SFX_CONFIG_HEADER,
  SFX_PACK_NAMES,
  SFX_PACKS,
  SFX_PRESET_NAMES,
  SFX_PRESETS,
  SFX_QA_RULES,
  type AtlasManifest,
  type SfxCueSpec,
  type SfxKitSpec,
  type SfxPackName,
} from "../core/sfx.ts";
import { LUAU_RUNTIMES } from "../luau/runtime.ts";
import { prettyJson } from "../util/json.ts";
import { fail, ok, openProject, studioLanding, type ToolContext, type ToolResult } from "./context.ts";
import { inside, instancePathForDir, ownedBy, rel, str, writeRuntime } from "./motion.ts";

/** sfx_build (ADR-014): sound kits RGblox synthesizes, one atlas upload, SfxPlayer on the Audio API. */

const projectDirArg = z.string().optional().describe("Game folder (default: cwd).");
const packEnum = z.enum(SFX_PACK_NAMES as [string, ...string[]]);

export const sfxBuildSchema = {
  project_dir: projectDirArg,
  mode: z.enum(["build", "render", "record", "runtime", "inspect", "presets"]).optional().describe("build (config + SfxPlayer, default), render (sound atlas WAV + manifest), record (store the uploaded atlas id), runtime, inspect (check a WAV before upload), presets."),
  pack: z.union([packEnum, z.array(packEnum)]).optional().describe("Cue pack(s): ui, countdown, pickups, combat, magic, scifi, movement, footsteps, ambience, steal-and-slap, sword-fighter, simulator, obby."),
  cues: z.array(z.union([z.string(), z.record(z.string(), z.unknown())])).optional().describe("Preset names or custom cues {name, preset|recipe|assets, category, spatial, volume, pitchJitter, volumeJitter, cooldown, maxVoices, priority, loop, rolloff}."),
  name: z.string().optional().describe("Kit name (default Game)."),
  buses: z.record(z.string(), z.number()).optional().describe("Bus volumes: master, ui, sfx, ambience, music."),
  max_voices: z.number().int().min(1).max(64).optional().describe("Voices playing at once (default 24)."),
  lufs: z.number().min(-36).max(-8).optional().describe("Loudness of rendered sounds (default -18 LUFS)."),
  asset: z.string().optional().describe("mode=record: the uploaded atlas id (rbxassetid://...)."),
  split: z.boolean().optional().describe("mode=render: also write one WAV per cue to audition."),
  output: z.string().optional().describe("Config .luau path (default src/shared/Audio/SfxConfig.luau)."),
  assets_dir: z.string().optional().describe("Atlas folder (default assets/sfx)."),
  runtime_dir: z.string().optional().describe("Folder for the static Luau runtimes (default src/shared/RGblox)."),
  write: z.boolean().optional().describe("Write files (default false: dry run)."),
  file: z.string().optional().describe("mode=inspect: .wav path inside the project."),
};

const SFX_USAGE = 'local SfxPlayer = require(ReplicatedStorage.Shared.RGblox.SfxPlayer); SfxPlayer.play("coin"); SfxPlayer.play("explosion", part)';
const UPLOAD_STEP = "Upload the atlas WAV once yourself (Studio: Asset Manager > Import; or the Creator Dashboard; or Open Cloud). RGblox never uploads. Then sfx_build mode=record asset=rbxassetid://<id> write=true, then sfx_build write=true.";

function kitFromArgs(a: Record<string, unknown>): SfxKitSpec | undefined {
  const spec: SfxKitSpec = {};
  if (a.pack) spec.pack = a.pack as SfxPackName | SfxPackName[];
  if (Array.isArray(a.cues)) spec.cues = a.cues as Array<SfxCueSpec | string>;
  if (!spec.pack && !spec.cues) return undefined;
  if (str(a.name)) spec.name = str(a.name)!;
  if (a.buses) spec.buses = a.buses as SfxKitSpec["buses"];
  if (typeof a.max_voices === "number") spec.maxVoices = a.max_voices;
  if (typeof a.lufs === "number") spec.lufs = a.lufs;
  return spec;
}

function readManifest(file: string): AtlasManifest | undefined {
  if (!existsSync(file)) return undefined;
  const m = JSON.parse(readFileSync(file, "utf8")) as AtlasManifest;
  if (m.format !== "rgblox-sfx-atlas/1" || typeof m.pcm !== "string" || typeof m.cues !== "object") throw new Error(`${file} is not an RGblox sound atlas manifest`);
  return m;
}

const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

export async function sfxBuild(ctx: ToolContext, a: Record<string, unknown>): Promise<ToolResult> {
  const mode = (a.mode as string | undefined) ?? "build";
  if (mode === "presets") {
    const presets = Object.fromEntries(
      SFX_PRESET_NAMES.map((n) => {
        const p = SFX_PRESETS[n];
        return [n, { family: p.family, category: p.category, spatial: p.spatial, ...(p.loop ? { loop: true } : {}), ...(p.native ? { native: p.native } : {}), description: p.description }];
      }),
    );
    return ok(`SFX presets: ${SFX_PRESET_NAMES.length} presets, ${SFX_PACK_NAMES.length} packs, ${CLIENT_SOUNDS.length} client sounds, ${SFX_QA_RULES.length} QA rules.`, {
      presets,
      packs: Object.fromEntries(SFX_PACK_NAMES.map((n) => [n, SFX_PACKS[n].cues])),
      client_sounds: CLIENT_SOUNDS.map((f) => `rbxasset://sounds/${f}`),
      buses: SFX_BUS_DEFAULTS,
      footstep_materials: FOOTSTEP_MATERIALS,
      recipe: { waves: WAVES, filters: FILTER_TYPES, layer: "wave, freq, freqEnd, slideCurve, vibrato{rate,depth st}, steps[[t,st]], duty, fm{ratio,index,indexEnd}, modes[[ratio,amp,t60]], pluck{decay,brightness}, attack, hold, decay, sustain, release, curve, gain dB, start, duration, filter{type,freq,freqEnd,q,gain}, tremolo{rate,depth}, drive, crush{bits,hold}", recipe: "layers, duration, echo{delay,feedback,mix}, loop, seed" },
      import_limits: { max_mb: IMPORT_LIMITS.bytes / 1048576, max_seconds: IMPORT_LIMITS.seconds, max_sample_rate: IMPORT_LIMITS.sampleRate },
      qa_rules: SFX_QA_RULES,
      usage: SFX_USAGE,
    });
  }
  const p = openProject(ctx, a.project_dir as string | undefined);
  const rootAbs = resolve(p.root);
  const runtimeDir = str(a.runtime_dir) ?? "src/shared/RGblox";
  const assetsDir = resolve(rootAbs, str(a.assets_dir) ?? "assets/sfx");
  if (assetsDir !== rootAbs && !assetsDir.startsWith(rootAbs + sep)) return fail("assets_dir must be inside the project");
  const atlasFile = join(assetsDir, ATLAS_FILE);
  const manifestFile = join(assetsDir, "sfx-atlas.json");

  if (mode === "inspect") {
    const f = str(a.file);
    if (!f) return fail("mode=inspect requires file (a .wav path inside the project).");
    const target = inside(rootAbs, f, ".wav");
    if (!target) return fail("file must be a .wav path inside the project");
    if (!existsSync(target)) return fail(`File not found: ${f}`);
    const report = analyzeWav(new Uint8Array(readFileSync(target)));
    const errors = report.issues.filter((i) => i.severity === "error").length;
    return ok(`WAV ${f}: ${report.sampleRate} Hz, ${report.channels} ch, ${report.seconds} s, ${report.lufs} LUFS, peak ${report.peakDb} dBFS; ${errors ? `${errors} import error(s)` : "Roblox can import it"}.`, { file: f, ...report });
  }

  if (mode === "runtime") {
    if (!a.write) return ok("Dry run SfxPlayer runtime.", { dry_run: true, file: `${runtimeDir}/SfxPlayer.luau`, usage: SFX_USAGE, bytes: LUAU_RUNTIMES.SfxPlayer.length });
    const r = writeRuntime(rootAbs, runtimeDir, "SfxPlayer");
    return ok(`SfxPlayer: ${r.file} (${r.status}).`, { runtimes: [r], usage: SFX_USAGE });
  }

  const previous = readManifest(manifestFile);

  if (mode === "record") {
    if (!previous) return fail(`No sound atlas yet: run sfx_build mode=render write=true first (${rel(rootAbs, manifestFile)}).`);
    if (!existsSync(atlasFile)) return fail(`${rel(rootAbs, atlasFile)} is missing: render it again.`);
    const id = str(a.asset);
    if (!id) return fail("mode=record requires asset (the id Roblox gave the uploaded atlas, rbxassetid://...).");
    const recorded = recordAtlas(previous, new Uint8Array(readFileSync(atlasFile)), id);
    if (!a.write) return ok(`Dry run: would record ${recorded.asset} for ${rel(rootAbs, atlasFile)} (${Object.keys(recorded.cues).length} cue(s)).`, { dry_run: true, asset: recorded.asset, cues: Object.keys(recorded.cues) });
    writeFileSync(manifestFile, prettyJson(recorded));
    return ok(`Recorded ${recorded.asset} in ${rel(rootAbs, manifestFile)}; sfx_build write=true now plays every rendered cue from the atlas.`, { asset: recorded.asset, manifest: rel(rootAbs, manifestFile), next: ["sfx_build write=true", "studio_push (dry run, then confirm)"] });
  }

  const kit = kitFromArgs(a) ?? previous?.kit;
  if (!kit) return fail("Give pack and/or cues (see sfx_build mode=presets), or render a kit first.");

  if (mode === "render") {
    const res = renderAtlas(kit, previous);
    const summary = { cues: Object.keys(res.manifest.cues).length, seconds: res.manifest.seconds, mb: Math.round((res.manifest.bytes / 1048576) * 100) / 100, regions: res.manifest.cues, ...(res.droppedAsset ? { dropped_asset: res.droppedAsset } : {}) };
    if (!a.write) return ok(`Dry run sound atlas: ${summary.cues} cue(s), ${summary.seconds} s, ${summary.mb} MB.`, { dry_run: true, ...summary });
    if (existsSync(atlasFile) && !previous) return fail(`${rel(rootAbs, atlasFile)} exists and was not written by sfx_build; pick another assets_dir.`);
    const unchanged = existsSync(atlasFile) && sha256(new Uint8Array(readFileSync(atlasFile))) === res.manifest.sha256 && previous?.pcm === res.manifest.pcm;
    mkdirSync(assetsDir, { recursive: true });
    if (!unchanged) writeFileSync(atlasFile, res.wav);
    writeFileSync(manifestFile, prettyJson(res.manifest));
    const split: string[] = [];
    if (a.split) {
      mkdirSync(join(assetsDir, "cues"), { recursive: true });
      for (const [name, wav] of Object.entries(res.files)) {
        const f = join(assetsDir, "cues", `${name}.wav`);
        writeFileSync(f, wav);
        split.push(rel(rootAbs, f));
      }
    }
    const kept = res.manifest.asset;
    return ok(`${unchanged ? "Sound atlas unchanged" : "Wrote sound atlas"} ${rel(rootAbs, atlasFile)} (${summary.cues} cue(s), ${summary.seconds} s, ${summary.mb} MB)${kept ? `; ${kept} still matches` : ""}.`, {
      status: unchanged ? "unchanged" : "written",
      file: rel(rootAbs, atlasFile),
      manifest: rel(rootAbs, manifestFile),
      ...(split.length ? { split } : {}),
      ...summary,
      ...(kept ? { asset: kept } : { next: [UPLOAD_STEP] }),
      ...(res.droppedAsset ? { note: `The atlas changed, so ${res.droppedAsset} no longer matches it: upload the new file and record its id.` } : {}),
    });
  }

  // build
  const res = compileSfxKit(kit, previous);
  const cues = res.cues.map((c) => ({
    name: c.name,
    category: c.category,
    spatial: c.spatial,
    loop: c.loop,
    source: c.assets.length === 0 ? "silent" : c.assets[0]!.region ? "atlas" : c.assets[0]!.id.startsWith("rbxasset://") ? "native" : "asset",
  }));
  const head = `SFX kit ${res.name}: ${cues.length} cue(s), QA ${res.qa.grade} (${res.qa.score}/100)`;
  const outRel = str(a.output) ?? "src/shared/Audio/SfxConfig.luau";
  const out = inside(rootAbs, outRel, ".luau");
  if (!out) return fail("output must be a .luau path inside the project");
  const libPath = instancePathForDir(p, rel(rootAbs, dirname(out)));
  const notes: string[] = [];
  if (!libPath) notes.push(`${rel(rootAbs, dirname(out))} is not mapped by the project file; map it under ReplicatedStorage so clients can require the config`);
  else if (!["ReplicatedStorage", "ReplicatedFirst"].includes(libPath[0]!)) notes.push(`the config lands in ${libPath[0]}, which clients cannot see; use a ReplicatedStorage folder`);
  const defaultConfig = libPath?.join(".") === "ReplicatedStorage.Shared.Audio" && outRel.endsWith("SfxConfig.luau");
  const usage = defaultConfig ? SFX_USAGE : `SfxPlayer.setConfig(require(game.${libPath ? libPath.join(".") : "<config folder>"}.${outRel.split("/").pop()!.replace(/\.luau$/, "")})) first; then ${SFX_USAGE}`;
  if (!a.write) {
    return ok(`Dry run ${head}.`, { dry_run: true, cues, qa: res.qa, config_lines: res.configLuau.split("\n").length, ...(previous?.asset ? { atlas: previous.asset } : {}), ...(notes.length ? { notes } : {}), usage });
  }
  if (!ownedBy(out, SFX_CONFIG_HEADER)) return fail(`${outRel} exists and was not written by sfx_build; pick another output.`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, res.configLuau);
  const runtime = writeRuntime(rootAbs, runtimeDir, "SfxPlayer");
  const land = studioLanding(rootAbs, rel(rootAbs, out));
  const silent = cues.filter((c) => c.source === "silent").map((c) => c.name);
  return ok(`Wrote ${rel(rootAbs, out)} (${head}) and ${runtime.file} (${runtime.status}).${land.note}`, {
    file: rel(rootAbs, out),
    ...land.data,
    runtimes: [runtime],
    cues,
    qa: res.qa,
    ...(notes.length ? { notes } : {}),
    usage,
    next: [
      ...(silent.length ? [`${silent.length} cue(s) are silent until the atlas is uploaded: sfx_build mode=render write=true, then ${UPLOAD_STEP}`] : []),
      "studio_push (dry run, then confirm) puts the config and SfxPlayer in Studio; Rojo is not needed.",
    ],
  });
}
