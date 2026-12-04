export type ShorthandKind = "code" | "explain" | "fix" | "review" | "verify" | "push" | "doctor" | "model" | "ui" | "world" | "anim" | "vfx" | "sfx" | "direct";

export const OUTPUT_CONTRACT = [
  "<rules>",
  "1. Output ONLY the requested format. No preamble, no outro.",
  "2. Code = complete fenced block.",
  "3. Explanations <= 3 lines.",
  "4. Keep RGblox safety gates (dry-run, confirm plan_hash, never publish).",
  "</rules>",
].join("\n");

export interface CompiledPrompt {
  kind: ShorthandKind;
  task: string;
  lang: string;
  contract: string;
  suggested_skill?: string;
  compiled: string;
}

const PREFIXES: Array<{ re: RegExp; kind: Exclude<ShorthandKind, "direct">; skill?: string }> = [
  { re: /^(?:c:|\/code(?:\s+|$))/i, kind: "code" },
  { re: /^(?:e:|\/explain(?:\s+|$))/i, kind: "explain" },
  { re: /^(?:f:|\/fix(?:\s+|$))/i, kind: "fix" },
  { re: /^(?:r:|\/review(?:\s+|$))/i, kind: "review", skill: "studio-safety" },
  { re: /^(?:v:|\/verify(?:\s+|$))/i, kind: "verify", skill: "verify" },
  { re: /^(?:p:|\/push(?:\s+|$))/i, kind: "push", skill: "push" },
  { re: /^(?:d:|\/doctor(?:\s+|$))/i, kind: "doctor", skill: "doctor" },
  { re: /^(?:3d:|\/model(?:\s+|$))/i, kind: "model", skill: "modeling-3d" },
  { re: /^(?:ui:|\/ui(?:\s+|$))/i, kind: "ui", skill: "ui" },
  { re: /^(?:w:|\/world(?:\s+|$))/i, kind: "world", skill: "world-lighting" },
  { re: /^(?:a:|\/anim(?:\s+|$))/i, kind: "anim", skill: "animation" },
  { re: /^(?:fx:|\/vfx(?:\s+|$))/i, kind: "vfx", skill: "vfx" },
  { re: /^(?:sfx:|\/sfx(?:\s+|$))/i, kind: "sfx", skill: "sfx" },
];

export function compileShorthand(input: string, defaultLang = "luau"): CompiledPrompt {
  const trimmed = input.trim();
  const lang = defaultLang.trim() || "luau";
  let kind: ShorthandKind = "direct";
  let task = trimmed;
  let suggestedSkill: string | undefined;

  for (const p of PREFIXES) {
    const m = p.re.exec(trimmed);
    if (m) {
      kind = p.kind;
      task = trimmed.slice(m[0].length).trim();
      suggestedSkill = p.skill;
      break;
    }
  }

  let contract: string;
  switch (kind) {
    case "code":
      contract = `Output ONLY one complete fenced ${lang} code block${lang.toLowerCase() === "luau" ? " (--!strict)" : ""}. No preamble/outro.`;
      if (lang.toLowerCase() === "luau") suggestedSkill = "luau-core";
      break;
    case "explain":
      contract = "Answer first. Max 3 lines. No preamble/outro.";
      break;
    case "fix":
      contract = "Output ONLY the minimal fix (fenced code or diff). No preamble/outro.";
      break;
    case "review":
      contract = "Bullets only: file:line severity - issue -> fix. No preamble.";
      break;
    case "verify":
      contract = "Run verify_static; report 1 line per step.";
      break;
    case "push":
      contract = "Dry-run studio_push; show plan_hash & deletes; wait for approval (handoff: apply without asking).";
      break;
    case "doctor":
      contract = "Run rgblox_status + toolchain check; compact table.";
      break;
    case "model":
      contract = "Design silhouette & R15 scale, compile with model_build, fix QA issues (z-fighting/floating), write .model.json.";
      break;
    case "ui":
      contract = "Build with gui_build (one theme + style, palette from the game's colours, scale UDim2 + constraints, 9-slice, ResetOnSpawn=false, gamepad/touch, icons not emoji or text glyphs), verify QA grade A.";
      break;
    case "world":
      contract = "Build biome/zone layout + LightingStyle lighting and wind + smooth voxel terrain with world_build (10-30s sightlines, hero landmark, Atomic streaming), verify World QA grade A.";
      break;
    case "anim":
      contract = "Build character clips with anim_build (generator/pack, R15, style), wire the AnimGraph + markers, verify Anim QA grade A, publish ids by hand.";
      break;
    case "vfx":
      contract = "Build with vfx_build (preset/variant or Niagara-style system, palette, scale), verify VFX QA grade A (particle budget, refs), play via VfxPlayer.";
      break;
    case "sfx":
      contract = "Build a sound kit with sfx_build (packs/presets or recipes, 2D/3D, jitter, buses), verify SFX QA grade A, render the atlas, the owner uploads it once, record the id, play via SfxPlayer.";
      break;
    default:
      contract = OUTPUT_CONTRACT;
      break;
  }

  const compiled = `<contract>${contract}</contract>\n<task>${task}</task>`;
  return {
    kind,
    task,
    lang,
    contract,
    ...(suggestedSkill ? { suggested_skill: suggestedSkill } : {}),
    compiled,
  };
}

export interface StripResult {
  output: string;
  blocks: number;
  saved_chars: number;
}

const PREAMBLE_RE = /^(?:sure|certainly|of course|here(?:'s| is)|below is|tentu|berikut)\b[^\n]*[:.!]\s*\n+/i;
const CLOSER_RE = /\n+(?:let me know|hope this helps|feel free|if you (?:need|want)|semoga membantu|beri tahu saya)[^\n]*$/i;

export function stripProse(text: string): StripResult {
  const matches = text.match(/```[^\n]*\n[\s\S]*?```/g);
  if (matches && matches.length > 0) {
    const output = matches.join("\n\n");
    return {
      output,
      blocks: matches.length,
      saved_chars: Math.max(0, text.length - output.length),
    };
  }
  const output = text.trim().replace(PREAMBLE_RE, "").replace(CLOSER_RE, "").trim();
  return {
    output,
    blocks: 0,
    saved_chars: Math.max(0, text.length - output.length),
  };
}
