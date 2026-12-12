import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { ANIM_GENERATOR_NAMES, ANIM_PACK_NAMES, ANIM_STYLE_NAMES } from "../src/core/anim-generators.ts";
import { GUI_STYLES, GUI_TEMPLATES, GUI_THEMES } from "../src/core/gui.ts";
import { MODEL3D_TEMPLATES, STYLE_PALETTES } from "../src/core/model3d.ts";
import { AURA_VARIANTS, VFX_PRESET_NAMES, VFX_PRESETS } from "../src/core/vfx.ts";
import { LIGHTING_PRESETS, WORLD_BIOMES } from "../src/core/world.ts";
import type { ToolResult } from "../src/tools/context.ts";
import { cleanup, copyFixture, parseResult, pkgRoot, toolCaller } from "./helpers.ts";

// The token-saver fast lane (ADR-038) writes a recipe without a dry run first. That is safe only while every recipe
// its table names builds at grade A, and while the table's names and counts match the code: these tests hold both.

const SKILL = readFileSync(join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "token-saver", "SKILL.md"), "utf8");
const LANE = SKILL.slice(SKILL.indexOf("## Fast lane"), SKILL.indexOf("## Tools"));
const THEMES = Object.keys(GUI_THEMES);
const MOODS = Object.keys(LIGHTING_PRESETS);
const MODEL_STYLES = Object.keys(STYLE_PALETTES);

/** The table row of a shorthand, such as `ui:`. */
function row(prefix: string): string {
  const line = LANE.split("\n").find((l) => l.startsWith(`| \`${prefix}\``));
  assert.ok(line, `fast-lane table has a ${prefix} row`);
  return line;
}

/** The backticked names in the skill text between two markers. */
function namesBetween(from: string, to: string): string[] {
  const text = LANE.slice(LANE.indexOf(from), LANE.indexOf(to));
  return [...text.matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]!);
}

/** Deterministic hex colours, so a failing sample replays. */
function colourSource(seed: number): () => string {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return `#${(s & 0xffffff).toString(16).padStart(6, "0").toUpperCase()}`;
  };
}

describe("token-saver fast lane: every recipe is grade A (ADR-038)", () => {
  let dir = "";
  let call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
  const failures: string[] = [];

  /** Dry-runs one recipe through the tool handler (the same build as write=true) and records any grade below A. */
  async function expectA(tool: string, args: Record<string, unknown>): Promise<void> {
    const r = parseResult(await call(tool, args));
    if (r.isError) {
      failures.push(`${tool} ${JSON.stringify(args)}: ${r.summary}`);
      return;
    }
    const d = r.data as { qa?: { grade: string } | Array<{ grade: string }>; clips?: Array<{ grade: string }> };
    const grades = Array.isArray(d.clips) ? d.clips.map((c) => c.grade) : Array.isArray(d.qa) ? d.qa.map((q) => q.grade) : [d.qa?.grade];
    if (grades.length === 0 || grades.some((g) => g !== "A")) failures.push(`${tool} ${JSON.stringify(args)}: ${grades.join("/")}`);
  }

  before(() => {
    dir = copyFixture("native-basic");
    call = toolCaller({ baseDir: dir, env: {}, session: () => { throw new Error("no Studio in these tests"); } });
  });
  after(() => cleanup(dir));

  it("ui: every template with every theme, base and style, title, controller and a sample of the game's colours", async () => {
    failures.length = 0;
    const next = colourSource(38);
    for (const template of GUI_TEMPLATES) {
      for (const theme of THEMES) await expectA("gui_build", { template, theme });
      for (const base of THEMES) for (const style of GUI_STYLES) await expectA("gui_build", { template, theme: { base, style } });
      for (let i = 0; i < 12; i++) {
        const palette_from = Array.from({ length: 1 + (i % 3) }, next);
        const theme = { base: THEMES[i % THEMES.length], ...(i % 2 ? { style: GUI_STYLES[i % GUI_STYLES.length] } : {}), palette_from };
        await expectA("gui_build", { template, theme });
      }
      await expectA("gui_build", { template, blueprint: { title: "LEGENDARY DRAGON FORGE" } });
      await expectA("gui_build", { template, emit_controller: true });
    }
    assert.deepEqual(failures, []);
  });

  it("3d: the three named kits in every style, and they are exactly the kits at grade A", async () => {
    failures.length = 0;
    const named = namesBetween("| `3d:`", "| `w:`").filter((n) => (MODEL3D_TEMPLATES as readonly string[]).includes(n));
    for (const template of named.length ? named : MODEL3D_TEMPLATES) for (const style of [undefined, ...MODEL_STYLES]) await expectA("model_build", { template, ...(style ? { style } : {}) });
    assert.deepEqual(failures, []);
    const atA: string[] = [];
    for (const template of MODEL3D_TEMPLATES) {
      const r = parseResult(await call("model_build", { template }));
      if ((r.data.qa as { grade: string }).grade === "A") atA.push(template);
    }
    // Every kit at A: the row says "any of N" (ADR-039 brought the last ones to A); otherwise it names exactly those at A.
    if (named.length === 0) assert.deepEqual(atA, [...MODEL3D_TEMPLATES], "the 3d row says any kit, so every kit must be at grade A");
    else assert.deepEqual(named, atA, "the 3d row names exactly the kits at grade A: add a kit once it reaches A, drop one that falls below");
  });

  it("w: every biome with the default and every lighting mood, terrain and lighting script included", async () => {
    failures.length = 0;
    for (const biome of WORLD_BIOMES) {
      for (const lighting of [undefined, ...MOODS]) await expectA("world_build", { biome, ...(lighting ? { lighting } : {}), emit_terrain: true, emit_lighting_script: true });
    }
    assert.deepEqual(failures, []);
  });

  it("a: every pack and generator in every style on both rigs", async () => {
    failures.length = 0;
    for (const rig of ["R15", "R6"]) {
      for (const style of [undefined, ...ANIM_STYLE_NAMES]) {
        const opts = { rig, ...(style ? { style } : {}) };
        for (const pack of ANIM_PACK_NAMES) await expectA("anim_build", { pack, ...opts });
        for (const generator of ANIM_GENERATOR_NAMES) await expectA("anim_build", { generator, ...opts });
      }
    }
    assert.deepEqual(failures, []);
  });

  it("fx: every preset and variant, a sample of palettes and a bundle", async () => {
    failures.length = 0;
    const next = colourSource(63);
    for (const preset of VFX_PRESET_NAMES) {
      await expectA("vfx_build", { preset });
      // A game's own palette may cost only the look rule that names colours too close in brightness (ADR-039).
      const palette = { primary: next(), secondary: next(), accent: next() };
      const r = parseResult(await call("vfx_build", { preset, palette }));
      const codes = (r.data.qa as Array<{ issues: Array<{ code: string }> }>).flatMap((q) => q.issues.map((i) => i.code));
      if (codes.some((c) => c !== "vfx-flat-colour")) failures.push(`vfx_build ${preset} ${JSON.stringify(palette)}: ${codes.join(", ")}`);
      for (const variant of Object.keys(VFX_PRESETS[preset].variants ?? {})) await expectA("vfx_build", { preset, variant });
    }
    for (const variant of Object.keys(AURA_VARIANTS)) await expectA("vfx_build", { preset: "mutation-aura", variant });
    await expectA("vfx_build", { bundle: ["hit-spark", "slash-arc", "mutation-aura:mythic"] });
    assert.deepEqual(failures, []);
  });
});

describe("token-saver fast lane: the table matches the code (ADR-038)", () => {
  it("counts each name list the way the code does", () => {
    assert.match(row("ui:"), new RegExp(`\`template\` \\(any of ${GUI_TEMPLATES.length}\\)`));
    assert.match(row("3d:"), new RegExp(`\`style\` \\(any of ${MODEL_STYLES.length}\\)`));
    assert.match(row("3d:"), new RegExp(`\`template\` \\(any of ${MODEL3D_TEMPLATES.length}\\)`));
    assert.match(row("w:"), new RegExp(`\`biome\` \\(any of ${WORLD_BIOMES.length}\\); \`lighting\` \\(any of ${MOODS.length}\\)`));
    assert.match(row("a:"), new RegExp(`\`pack\` \\(any of ${ANIM_PACK_NAMES.length}\\) or \`generator\` \\(any of ${ANIM_GENERATOR_NAMES.length}\\)`));
    assert.match(row("fx:"), new RegExp(`\`preset\` \\(any of ${VFX_PRESET_NAMES.length}\\)`));
  });

  it("lists every theme and style gui_build's schema leaves out, and no other", () => {
    assert.deepEqual(namesBetween("Theme names", "Styles:").filter((n) => n !== "theme" && n !== "base"), THEMES);
    assert.deepEqual(namesBetween("Styles:", "The tool schemas"), [...GUI_STYLES]);
  });

  it("keeps sfx, AnimGraph, Studio writes and deletes off the fast lane", () => {
    assert.equal(LANE.includes("| `sfx:`"), false, "sfx has no fast-lane row");
    for (const never of ["`sfx:`", '`mode: "graph"`', "Studio pushes, pulls and restores", "approvals", "conflicts", "deletes", "debugging", "anything irreversible"]) {
      assert.ok(LANE.slice(LANE.indexOf("Never on the fast lane")).includes(never), never);
    }
  });
});
