import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { inflateSync } from "node:zlib";
import { join } from "node:path";
import { describe, it } from "node:test";
import { analyzeAnimation, compileClip, type ClipSpec } from "../src/core/anim.ts";
import { compileAnim, compileAnimGraph, compileIkDriver, luauValue } from "../src/core/anim-build.ts";
import { ANIM_GENERATOR_NAMES, ANIM_PACK_NAMES, ANIM_STYLE_NAMES, generateClip } from "../src/core/anim-generators.ts";
import { compileGui, GUI_STYLES, GUI_TEMPLATES, GUI_THEMES, type GuiBlueprint } from "../src/core/gui.ts";
import { renderIconAtlas } from "../src/core/icon-atlas.ts";
import { ICON_NAMES } from "../src/core/icons.ts";
import { emitLuauBuilder } from "../src/core/luau-emit.ts";
import { compileModel3d, MODEL3D_TEMPLATES, type RojoModelNode } from "../src/core/model3d.ts";
import { compileWorld, WORLD_BIOMES } from "../src/core/world.ts";
import { analyzeVfx, AURA_VARIANTS, compileVfx, compileVfxBundle, presetCraft, VFX_PRESET_NAMES, VFX_PRESETS, VFX_TEXTURES } from "../src/core/vfx.ts";
import type { TimelineEvent } from "../src/core/vfx.ts";
import { generatedTextures, recordTexture, renderTextureSet } from "../src/core/vfx-textures.ts";
import { GEN_MESH_NAMES, GEN_MESHES, generatedMeshes, genMesh, meshBounds, meshObj, recordMesh, renderMeshSet } from "../src/core/vfx-meshes.ts";
import { renderVfxPreview } from "../src/core/vfx-preview.ts";
import { LUAU_RUNTIMES } from "../src/luau/runtime.ts";
import { animBuild, vfxBuild } from "../src/tools/motion.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { run, which } from "../src/util/exec.ts";
import { cleanup, copyFixture, decodePng, fixtures, luneBin, pkgRoot } from "./helpers.ts";

const templatesDir = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "init", "templates");
const PATHS = { runtime: ["ReplicatedStorage", "Shared", "RGblox"], animations: ["ReplicatedStorage", "Shared", "Animations"] };

function codes(issues: Array<{ code: string }>): string[] {
  return [...new Set(issues.map((i) => i.code))].sort();
}

function text(r: ToolResult): string {
  return r.content[0].text;
}

function ctxFor(dir: string): ToolContext {
  return {
    baseDir: dir,
    env: process.env,
    session() {
      throw new Error("no Studio in motion tests");
    },
  };
}

/** Every composite in one screen, for checking a style's output in Rojo, Lune and luau-lsp. */
function styleSheet(style: string): GuiBlueprint {
  return {
    name: `Styled${style.replace(/^./, (c) => c.toUpperCase())}`,
    theme: { base: "minimal-dark", style, tokens: { gloss: true } },
    children: [
      {
        kind: "panel",
        name: "Card",
        pos: [0.5, 0.5],
        anchor: [0.5, 0.5],
        size: [0.7, 0.8],
        children: [
          { kind: "header", name: "Hdr", pos: [0.5, 0.02], anchor: [0.5, 0], size: [0.96, 0.1], title: "Shop" },
          { kind: "tabs", name: "Tabs", pos: [0.02, 0.14], size: [0.6, 0.07], tabs: ["Gear", "Pets"] },
          { kind: "button", name: "Buy", text: "Buy", pos: [0.02, 0.88], size: [0.2, 0.09] },
          { kind: "button", name: "CartBtn", text: "Cart", icon: "cart", pos: [0.25, 0.88], size: [0.2, 0.09] },
          { kind: "button", name: "GearBtn", text: "", icon: "settings", pos: [0.48, 0.88], size: [0.08, 0.09] },
          { kind: "currency", name: "Coins", amount: "1,200", pos: [0.65, 0.14], size: [0.3, 0.07] },
          { kind: "bar", name: "Health", icon: "heart", value: 60, max: 100, pos: [0.65, 0.24], size: [0.3, 0.05] },
          { kind: "toggle", name: "Music", label: "Music", pos: [0.65, 0.32], size: [0.3, 0.08] },
          { kind: "slider", name: "Volume", label: "Volume", value: 0.4, pos: [0.65, 0.42], size: [0.3, 0.08] },
          { kind: "input", name: "Code", placeholder: "Code", pos: [0.65, 0.52], size: [0.3, 0.08] },
          { kind: "toast", name: "Toast", icon: "trophy", text: "Quest complete", pos: [0.65, 0.62], size: [0.3, 0.08] },
          {
            kind: "grid",
            name: "Items",
            pos: [0.02, 0.23],
            size: [0.6, 0.62],
            items: [
              { name: "Sword", price: "250", rarity: "rare", icon: "sword" },
              { name: "Shield", price: "180", rarity: "epic", icon: "shield" },
            ],
          },
        ],
      },
    ],
  };
}

describe("anim engine", () => {
  it("compiles every generator x style x rig to grade A with no QA issues", () => {
    for (const rig of ["R15", "R6"] as const) {
      for (const style of ANIM_STYLE_NAMES) {
        for (const gen of ANIM_GENERATOR_NAMES) {
          const res = compileClip({ ...generateClip(gen, { style }), rig });
          assert.deepEqual(res.qa.issues, [], `${gen}/${style}/${rig}`);
          assert.equal(res.qa.grade, "A");
          assert.ok(res.qa.keyframeCount >= 2);
        }
      }
    }
  });

  it("keeps markers, loop flags and priorities from the generator metadata", () => {
    const slash = compileClip({ ...generateClip("sword-slash"), rig: "R15" });
    assert.deepEqual(slash.qa.markerNames.sort(), ["Hit", "TrailOff", "TrailOn"]);
    assert.equal(slash.qa.priority, "Action");
    const walk = compileClip({ ...generateClip("walk"), rig: "R15" });
    assert.equal(walk.qa.loop, true);
    assert.equal(walk.model.properties?.Priority, "Movement");
    const mirrored = generateClip("punch", { mirror: true });
    assert.ok(mirrored.keyframes.some((k) => "upperArm.L" in k.poses));
  });

  it("builds packs as one Folder of uniquely named KeyframeSequences", () => {
    for (const pack of ANIM_PACK_NAMES) {
      const res = compileAnim({ pack });
      assert.equal(res.model.className, "Folder");
      const names = (res.model.children ?? []).map((c) => c.name);
      assert.equal(new Set(names).size, names.length);
      for (const c of res.clips) assert.equal(c.qa.grade, "A", `${pack}/${c.name}`);
    }
    assert.throws(() => compileAnim({ generators: ["punch"], clips: [{ ...generateClip("punch"), name: "Punch" }] }), /duplicate clip name/);
  });

  it("compiles custom rigs through their joint tree and semantic joint map", () => {
    const flap = (rot: number): ClipSpec["keyframes"][number]["poses"] => ({ head: { rot: [rot / 3, 0, 0] }, WingL: { rot: [0, 0, -rot] }, WingR: { rot: [0, 0, rot] } });
    const spec: ClipSpec = {
      name: "PetFlap",
      rig: "custom",
      loop: true,
      priority: "Idle",
      category: "creature",
      joints: [
        { name: "Body", parent: "HumanoidRootPart" },
        { name: "Head", parent: "Body" },
        { name: "WingL", parent: "Body" },
        { name: "WingR", parent: "Body" },
      ],
      jointMap: { head: "Head" },
      keyframes: [
        { t: 0, poses: flap(30) },
        { t: 0.3, poses: flap(-30) },
        { t: 0.6, poses: flap(30) },
      ],
    };
    const res = compileClip(spec);
    assert.equal(res.qa.grade, "A", JSON.stringify(res.qa.issues));
    const rootPose = res.model.children![0]!.children![0]!;
    assert.equal(rootPose.name, "HumanoidRootPart");
    const body = rootPose.children![0]!;
    assert.equal(body.name, "Body");
    assert.deepEqual((body.children ?? []).map((c) => c.name).sort(), ["Head", "WingL", "WingR"]);
    assert.throws(() => compileClip({ ...spec, joints: [] }), /needs joints/);
    assert.throws(() => compileClip({ ...spec, joints: [...spec.joints!, { name: "Tail", parent: "Hips" }] }), /exactly one root/);
  });

  it("keeps the JSON examples in the animation and vfx skill references at grade A", () => {
    const skills = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills");
    const blocks = (file: string): unknown[] => [...readFileSync(join(skills, file), "utf8").matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]!));
    const clips = blocks("animation/references/clip-authoring.md") as ClipSpec[];
    assert.ok(clips.length >= 1);
    for (const c of clips) assert.equal(compileClip(c).qa.grade, "A", c.name);
    const [slam, campfire] = blocks("vfx/references/custom-systems.md") as Array<Record<string, unknown>>;
    assert.equal(compileVfx(slam!).qa.grade, "A");
    const recolored = compileVfx({ preset: "campfire", ...campfire! });
    assert.equal(recolored.qa.grade, "A");
    assert.match(JSON.stringify(recolored.model), /"Range":14/);
  });

  it("triggers each Anim QA rule on a clip built to break it", () => {
    const rest = { head: { rot: [0, 0, 0] as [number, number, number] } };
    const cases: Array<[string, ClipSpec]> = [
      ["too-few-keyframes", { name: "Lonely", keyframes: [{ t: 0, poses: rest }] }],
      ["zero-length", { name: "Lonely", keyframes: [{ t: 0, poses: rest }] }],
      ["marker-out-of-range", { name: "Nod", keyframes: [{ t: 0, poses: rest }, { t: 1, poses: { head: { rot: [20, 0, 0] } } }], markers: [{ t: 5, name: "Late" }] }],
      ["unknown-joint", { name: "Tail", keyframes: [{ t: 0, poses: { tail: { rot: [0, 0, 0] } } }, { t: 1, poses: { tail: { rot: [20, 0, 0] } } }] }],
      ["root-drift", { name: "Slide", loop: true, keyframes: [{ t: 0, poses: { root: { pos: [0, 0, 0] } } }, { t: 1, poses: { root: { pos: [0, 0, 2] } } }] }],
      ["loop-pop", { name: "Bob", loop: true, keyframes: [{ t: 0, poses: rest }, { t: 1, poses: { head: { rot: [30, 0, 0] } } }] }],
      ["joint-limit", { name: "Knee", keyframes: [{ t: 0, poses: { "lowerLeg.L": { rot: [0, 0, 0] } } }, { t: 1, poses: { "lowerLeg.L": { rot: [60, 0, 0] } } }] }],
      ["pose-snap", { name: "Twitch", keyframes: [{ t: 0, poses: rest }, { t: 0.02, poses: { head: { rot: [50, 0, 0] } } }, { t: 1, poses: rest }] }],
      ["linear-only", { name: "Robot", keyframes: [0, 0.5, 1].map((t, i) => ({ t, easing: "Linear" as const, poses: { head: { rot: [i * 10, 0, 0] as [number, number, number] } } })) }],
      ["missing-hit-marker", { name: "Punch", category: "combat", priority: "Action", keyframes: [{ t: 0, poses: rest }, { t: 0.4, poses: { "upperArm.R": { rot: [80, 0, 0] } } }] }],
      [
        "missing-anticipation",
        {
          name: "Jab",
          category: "combat",
          priority: "Action",
          keyframes: [
            { t: 0, poses: { "upperArm.R": { rot: [0, 0, 0] } } },
            { t: 0.2, poses: { "upperArm.R": { rot: [90, 0, 0] } } },
            { t: 0.5, poses: { "upperArm.R": { rot: [0, 0, 0] } } },
          ],
          markers: [{ t: 0.2, name: "Hit" }],
        },
      ],
      ["priority-mismatch", { name: "Walk", priority: "Action", keyframes: [{ t: 0, poses: rest }, { t: 1, poses: { head: { rot: [5, 0, 0] } } }] }],
      ["barely-moves", { name: "Frozen", keyframes: [{ t: 0, poses: rest }, { t: 1, poses: { head: { rot: [1, 0, 0] } } }] }],
      ["single-limb-motion", { name: "Swing", category: "combat", priority: "Action", keyframes: [{ t: 0, poses: { "upperArm.R": { rot: [0, 0, 0] } } }, { t: 0.4, poses: { "upperArm.R": { rot: [80, 0, 0] } } }] }],
      ["keyframe-bloat", { name: "Dense", keyframes: Array.from({ length: 300 }, (_, i) => ({ t: i / 100, poses: { head: { rot: [Math.sin(i / 10) * 10, 0, 0] as [number, number, number] } } })) }],
    ];
    for (const [code, spec] of cases) {
      const res = compileClip({ rig: "R15", ...spec });
      assert.ok(codes(res.qa.issues).includes(code), `${code}: got ${codes(res.qa.issues).join(",")}`);
    }
    assert.equal(analyzeAnimation({ name: "Empty", className: "KeyframeSequence" }).issues[0]!.code, "too-few-keyframes");
    // A held guard counts every posed joint, so its tremble is not "one limb"; one warning is a B (ADR-041).
    const guard = compileClip({ rig: "R15", name: "Guard", category: "combat", priority: "Action", loop: true, keyframes: [0, 0.5].map((t) => ({ t, poses: { chest: { rot: [-10, 0, 0] as [number, number, number] }, "upperArm.R": { rot: [80 + t * 4, 0, 0] as [number, number, number] }, "upperArm.L": { rot: [80, 0, 0] as [number, number, number] }, "upperLeg.R": { rot: [-10, 0, 0] as [number, number, number] } } })).concat([{ t: 1, poses: { chest: { rot: [-10, 0, 0] }, "upperArm.R": { rot: [80, 0, 0] }, "upperArm.L": { rot: [80, 0, 0] }, "upperLeg.R": { rot: [-10, 0, 0] } } }]) });
    assert.ok(!codes(guard.qa.issues).includes("single-limb-motion"), codes(guard.qa.issues).join(","));
    const swing = compileClip({ rig: "R15", name: "Frozen", keyframes: [{ t: 0, poses: rest }, { t: 1, poses: { head: { rot: [1, 0, 0] } } }] });
    assert.deepEqual([swing.qa.issues.length, swing.qa.score], [1, 89]);
  });

  it("emits graph configs, drivers and IK drivers that name every clip they need", () => {
    const g = compileAnimGraph({ name: "Hero", packs: ["brawler", "sword-fighter"], actions: ["slap", "wave"] }, PATHS);
    assert.deepEqual(Object.keys(g.config.states as object).sort(), ["Climb", "Fall", "Ground", "Jump", "Land"]);
    for (const clip of ["Idle", "Walk", "Run", "Punch", "Combo3", "SwordSlash", "Slap", "Wave"]) assert.ok(g.clipsNeeded.includes(clip), clip);
    assert.equal(g.markers.Hit, "slap-impact@RightHand");
    assert.equal(g.markers.TrailOff, "stop:weapon-trail");
    // On the hand the trail's +Y blade ran up the forearm; the grip attachment points along a held blade.
    assert.equal(g.markers.TrailOn, "weapon-trail@RightGripAttachment");
    assert.match(g.driverLuau, /require\(animations:WaitForChild\("HeroAnimConfig"\)/);
    const r6 = compileAnimGraph({ name: "Old", rig: "R6", locomotion: false, actions: ["punch"] }, PATHS);
    assert.equal(r6.markers.Hit, "hit-spark@Right Arm");
    assert.deepEqual(Object.keys(r6.config.states as object), ["Idle"]);
    const ik = compileIkDriver({ name: "Hero", lookAt: "none" }, PATHS.runtime);
    assert.deepEqual(ik.features, ["footPlant"]);
    assert.doesNotMatch(ik.driverLuau, /lookAtCamera/);
    assert.equal(luauValue({ a: [1, true, "x"], "b-c": { end: 1 } }), '{ a = { 1, true, "x" }, ["b-c"] = { ["end"] = 1 } }');
  });
});

describe("vfx engine", () => {
  it("compiles all presets and every mutation-aura variant to grade A", () => {
    for (const preset of VFX_PRESET_NAMES) {
      const res = compileVfx({ preset });
      assert.deepEqual(res.qa.issues, [], preset);
      assert.equal(res.model.className, "Part");
      assert.equal(res.model.properties?.CanCollide, false);
      const meta = JSON.parse(String(res.model.attributes?.RGbloxVfx));
      assert.equal(meta.loop, res.qa.loop);
      if (!meta.loop) assert.ok(meta.duration > 0, preset);
    }
    for (const variant of Object.keys(AURA_VARIANTS)) {
      const res = compileVfx({ preset: "mutation-aura", variant });
      assert.deepEqual(res.qa.issues, [], variant);
    }
    assert.equal(VFX_PRESET_NAMES.length, 87);
    assert.equal(Object.keys(AURA_VARIANTS).length, 17);
  });

  it("layers and stages every preset: three or more layers, and one-shots play in beats, not all at once", () => {
    for (const preset of VFX_PRESET_NAMES) {
      const meta = JSON.parse(String(compileVfx({ preset }).model.attributes?.RGbloxVfx)) as { loop: boolean; timeline: Array<{ t: number; type: string }> };
      // Counted without recorded meshes: the particles, beams and trails alone must carry the effect.
      const layers = compileVfx({ preset }).qa.emitterCount;
      assert.ok(layers >= 3, `${preset} has ${layers} layer(s)`);
      if (!meta.loop) assert.ok(new Set(meta.timeline.filter((e) => e.type !== "sound").map((e) => e.t)).size >= 2, `${preset} fires everything at once`);
    }
  });

  it("new presets span every craft level and keep their beats: meteor lands on time, cuts and spike rows stagger", () => {
    const counts = new Map<string, number>();
    for (const n of VFX_PRESET_NAMES) counts.set(presetCraft(n).label, (counts.get(presetCraft(n).label) ?? 0) + 1);
    for (const level of ["master", "expert", "advanced", "intermediate", "basic"]) assert.ok((counts.get(level) ?? 0) >= 5, `${level}: ${counts.get(level)}`);
    for (const n of ["sword-storm", "meteor-strike"] as const) assert.ok(presetCraft(n).level >= 4, n);
    for (const n of ["sparkle", "dust-motes", "ember-float", "falling-leaves"] as const) assert.equal(presetCraft(n).label, "basic", n);
    const tl = (preset: Parameters<typeof compileVfx>[0]["preset"]): Array<{ t: number; type: string; target?: string; prop?: string; duration?: number }> => JSON.parse(String(compileVfx({ preset }).model.attributes!.RGbloxVfx)).timeline;
    // meteor-strike: the meteor falls 40 studs in exactly the time before the impact layers burst.
    const meteor = VFX_PRESETS["meteor-strike"].emitters.find((e) => e.name === "Meteor")!;
    const land = tl("meteor-strike").find((e) => e.type === "burst" && e.target === "Flash")!.t;
    assert.equal(meteor.speed![0] * meteor.lifetime![0], 40);
    assert.equal(meteor.lifetime![0], land);
    // sword-storm: four cuts a beat apart, each thinning tail-first, then the finale after the last cut.
    const storm = tl("sword-storm");
    const starts = ["Cut2", "Cut3", "Cut4"].map((c) => storm.find((e) => e.type === "enable" && e.target === c)!.t);
    assert.deepEqual(starts, [0.08, 0.16, 0.24]);
    for (const c of ["Cut1", "Cut2", "Cut3", "Cut4"]) {
      const end = (prop: string): number => storm.filter((e) => e.target === c && e.prop === prop).map((e) => e.t + e.duration!)[0]!;
      assert.ok(end("Width0") < end("Width1"), c);
    }
    assert.ok(storm.find((e) => e.type === "burst" && e.target === "Flash")!.t > 0.24);
    // earth-spikes: rows farther from the caster burst later.
    const rows = tl("earth-spikes").filter((e) => e.type === "burst" && /^Spikes\d$/.test(e.target ?? ""));
    assert.deepEqual(rows.map((e) => e.target), ["Spikes1", "Spikes2", "Spikes3", "Spikes4"]);
    assert.ok(rows.every((e, i) => i === 0 || e.t > rows[i - 1]!.t));
  });

  it("ink variants: eleven presets turn into dark unlit brush strokes with a red accent, still grade A", () => {
    const inked = VFX_PRESET_NAMES.filter((n) => VFX_PRESETS[n].variants?.ink);
    assert.deepEqual(inked.sort(), ["crescent-wave", "cross-slash", "drill-thrust", "ground-eruption", "ground-vortex", "lightning-dash", "lightning-tornado", "power-aura", "star-burst", "streak-slash", "swirl"]);
    for (const preset of inked) {
      const res = compileVfx({ preset, variant: "ink" });
      assert.deepEqual(res.qa.issues, [], preset);
      const all = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(all)];
      const dark = VFX_PRESETS[preset].variants!.ink!.emitters!.filter((e) => e.lightEmission === 0 && e.lightInfluence === 0).map((e) => e.name);
      assert.ok(dark.length > 0, preset);
      for (const name of dark) {
        const node = all(res.model).find((n) => n.name === name && n.className !== "Part" && n.className !== "Attachment");
        assert.ok(node?.className === "ParticleEmitter" || node?.className === "Beam", `${preset}.${name}`);
        assert.equal(node.properties?.LightEmission, 0, `${preset}.${name}`);
      }
    }
  });

  it("gives every mutation-aura variant the flame sheath and a signature of its own, not a recolour", () => {
    const emittersOf = (variant: string): RojoModelNode[] => (compileVfx({ preset: "mutation-aura", variant }).model.children ?? []).flatMap((c) => (c.className === "ParticleEmitter" ? [c] : (c.children ?? []).filter((d) => d.className === "ParticleEmitter")));
    const shapes = new Set<string>();
    for (const variant of Object.keys(AURA_VARIANTS)) {
      const res = compileVfx({ preset: "mutation-aura", variant });
      assert.equal(res.qa.grade, "A", variant);
      assert.ok(res.qa.peakByQuality.low <= 400 && res.qa.emitterCount <= 10, variant);
      const ems = emittersOf(variant);
      const names = ems.map((e) => e.name);
      for (const layer of ["Aura", "Core", "Wisps", "Sparkles"]) assert.ok(names.includes(layer), `${variant} ${layer}`);
      // Flame tongues: rising, stretched along their travel (negative squash), following the body. Cloud puffs and
      // flipbook flames face the camera unstretched instead.
      const flame = ems.find((e) => e.name === "Aura")!.properties!;
      const facing = variant === "cloud" || variant === "blaze";
      assert.equal(flame.Orientation, facing ? "FacingCamera" : "VelocityParallel", variant);
      assert.equal(flame.EmissionDirection, "Top", variant);
      assert.equal(flame.LockedToPart, true, variant);
      const squash = (flame.Squash as { NumberSequence: { keypoints: Array<{ value: number }> } }).NumberSequence.keypoints;
      assert.ok(squash.every((k) => (facing ? k.value === 0 : k.value < 0)), variant);
      // With every colour removed, no two variants are the same effect.
      const meta = JSON.parse(String(res.model.attributes?.RGbloxVfx));
      shapes.add(JSON.stringify([ems.map((e) => ({ ...e.properties, Color: undefined })), meta.timeline]));
      // A pulsing ground ring repeats in the loop together with a flame surge.
      if (names.includes("Pulse")) {
        const pulse = meta.timeline.find((e: { target?: string }) => e.target === "Pulse");
        assert.ok(pulse.every > 0, variant);
        assert.ok(meta.timeline.some((e: { target?: string; every?: number }) => e.target === "Aura" && e.every === pulse.every), variant);
      }
    }
    assert.equal(shapes.size, Object.keys(AURA_VARIANTS).length);
    // Rarity reads as a ladder: more flame, never less light.
    const ladder = ["common", "uncommon", "rare", "epic", "legendary", "mythic"].map((v) => AURA_VARIANTS[v]!);
    for (let i = 1; i < ladder.length; i++) {
      assert.ok(ladder[i]!.rate! > ladder[i - 1]!.rate!, `rate ${i}`);
      assert.ok(ladder[i]!.light! >= ladder[i - 1]!.light!, `light ${i}`);
    }
    // magic-aura keeps its own soft glow aura.
    assert.ok(!compileVfx({ preset: "magic-aura" }).model.children?.some((c) => c.name === "Wisps"));
  });

  it("cross-slash cuts an X: two swoosh blades a beat apart that thin tail-first, with a flash where they cross", () => {
    const res = compileVfx({ preset: "cross-slash" });
    assert.equal(res.qa.grade, "A");
    assert.deepEqual(res.qa.issues, []);
    const meta = JSON.parse(String(res.model.attributes?.RGbloxVfx));
    const nodes = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
    const beams = nodes(res.model).filter((n) => n.className === "Beam");
    assert.deepEqual(beams.map((b) => b.name).sort(), ["Slash1", "Slash1Core", "Slash2", "Slash2Core"]);
    for (const b of beams) assert.equal(b.properties?.FaceCamera, true, b.name);
    const at = (type: string, target: string): number => meta.timeline.find((e: { type: string; target?: string }) => e.type === type && e.target === target)?.t;
    assert.equal(nodes(res.model).find((n) => n.name === "Slash2")!.properties?.Enabled, false);
    assert.equal(at("enable", "Slash2"), 0.07);
    assert.equal(at("burst", "Flash"), 0.07, "the flash lands on the second cut");
    for (const blade of ["Slash1", "Slash2"]) {
      const tweens = meta.timeline.filter((e: { type: string; target?: string }) => e.type === "tween" && e.target === blade);
      const end = (prop: string): number => tweens.filter((e: { prop: string }) => e.prop === prop).map((e: { t: number; duration: number }) => e.t + e.duration)[0];
      assert.ok(end("Width0") < end("Width1"), `${blade} thins from its tail`);
    }
    const set = renderTextureSet();
    const generated = generatedTextures(recordTexture(set.manifest, "swoosh", set.files.swoosh!, "rbxassetid://47"));
    const up = nodes(compileVfx({ preset: "cross-slash", generated }).model).filter((n) => n.name === "Slash1" || n.name === "Slash2");
    for (const b of up) assert.equal(b.properties?.Texture, "rbxassetid://47", b.name);
  });

  it("ground-eruption bursts spikes, dark ink strokes and crescent arcs out of the ground in a staged beat", () => {
    const res = compileVfx({ preset: "ground-eruption" });
    assert.equal(res.qa.grade, "A");
    assert.deepEqual(res.qa.issues, []);
    const nodes = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
    const em = (name: string): Record<string, unknown> => nodes(res.model).find((n) => n.name === name && (n.className === "ParticleEmitter" || n.className === "Beam"))!.properties!;
    // Ink is dark and unlit, so it reads as strokes against the glow, not as more light.
    assert.equal(em("Ink").LightEmission, 0);
    assert.equal(em("Ink").Orientation, "VelocityParallel");
    assert.equal(em("Spikes").Orientation, "VelocityParallel");
    const meta = JSON.parse(String(res.model.attributes?.RGbloxVfx));
    const first = (target: string): number => Math.min(...meta.timeline.filter((e: { target?: string; type: string }) => e.target === target && (e.type === "burst" || e.type === "enable")).map((e: { t: number }) => e.t));
    assert.equal(first("Spikes"), 0);
    assert.ok(first("Ink") > 0 && first("Arc1") > 0 && first("Arc2") > first("Arc1"), "ink and arcs follow the burst");
    // An echo of spikes keeps the eruption alive past the first frame.
    assert.ok(meta.timeline.some((e: { target?: string; t: number }) => e.target === "Spikes" && e.t > 0));
    const set = renderTextureSet();
    let m = recordTexture(set.manifest, "spike", set.files.spike!, "rbxassetid://41");
    m = recordTexture(m, "ink", set.files.ink!, "rbxassetid://53");
    m = recordTexture(m, "swoosh", set.files.swoosh!, "rbxassetid://47");
    const up = nodes(compileVfx({ preset: "ground-eruption", generated: generatedTextures(m) }).model);
    const tex = (name: string): unknown => up.find((n) => n.name === name && (n.className === "ParticleEmitter" || n.className === "Beam"))!.properties!.Texture;
    assert.deepEqual([tex("Spikes"), tex("Ink"), tex("Arc1")], ["rbxassetid://41", "rbxassetid://53", "rbxassetid://47"]);
  });

  it("star-burst flares a cross of four sharp rays that retract, horizontal last, with star glints and a dome arc", () => {
    const res = compileVfx({ preset: "star-burst" });
    assert.equal(res.qa.grade, "A");
    assert.deepEqual(res.qa.issues, []);
    const nodes = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
    const rays = nodes(res.model).filter((n) => n.className === "Beam" && (n.name ?? "").startsWith("Ray"));
    assert.equal(rays.length, 4);
    // Thick at the hit point, a sharp tip, facing the camera.
    for (const r of rays) assert.ok((r.properties!.Width0 as number) > 0 && r.properties!.Width1 === 0 && r.properties!.FaceCamera === true, r.name);
    const meta = JSON.parse(String(res.model.attributes?.RGbloxVfx));
    const off = (n: string): number => meta.timeline.find((e: { type: string; target?: string }) => e.type === "disable" && e.target === n).t;
    assert.ok(off("RayRight") > off("RayUp") && off("RayLeft") > off("RayDown"));
    assert.ok(meta.timeline.some((e: { type: string; target?: string }) => e.type === "enable" && e.target === "Dome"));
    assert.equal(nodes(res.model).find((n) => n.name === "Glints")!.className, "ParticleEmitter");
  });

  it("power-aura layers spike flames, a foot fan, body lightning, debris and a ground ring, and uses the recorded sheets", () => {
    const nodes = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
    const em = (model: RojoModelNode, name: string): Record<string, unknown> => nodes(model).find((n) => n.className === "ParticleEmitter" && n.name === name)!.properties!;
    const res = compileVfx({ preset: "power-aura" });
    assert.equal(res.qa.grade, "A");
    assert.ok(res.qa.peakByQuality.low <= 60, `phone peak ${res.qa.peakByQuality.low}`);
    const meta = JSON.parse(String(res.model.attributes?.RGbloxVfx));
    assert.equal(meta.loop, true);
    for (const layer of ["Aura", "Core", "Wisps", "Crackle", "Pulse", "Fan", "Arcs", "Debris", "Motes"]) assert.ok(em(res.model, layer), layer);
    // The ring and the foot fan sit at the feet of a character whose root is the HumanoidRootPart.
    const parentOf = (name: string): RojoModelNode => nodes(res.model).find((n) => n.children?.some((c) => c.name === name))!;
    for (const layer of ["Pulse", "Fan"]) assert.ok((parentOf(layer).properties?.CFrame as { CFrame: { position: number[] } }).CFrame.position[1]! <= -2.5, layer);
    // The lightning takes the accent colour, so a palette recolours it apart from the flames.
    const arcColor = (props: Record<string, unknown>): number[] => (props.Color as { ColorSequence: { keypoints: Array<{ color: number[] }> } }).ColorSequence.keypoints[0]!.color;
    assert.deepEqual(arcColor(em(compileVfx({ preset: "power-aura", palette: { accent: "#ff0000" } }).model, "Arcs")), [1, 0, 0]);
    // Until the sheets are recorded the layers use built-in textures; recorded, the spike and bolt sheets.
    assert.equal(em(res.model, "Aura").Texture, VFX_TEXTURES.fire);
    const set = renderTextureSet();
    const generated = generatedTextures(recordTexture(recordTexture(set.manifest, "spike", set.files.spike!, "rbxassetid://41"), "bolt", set.files.bolt!, "rbxassetid://43"));
    const up = compileVfx({ preset: "power-aura", generated });
    for (const layer of ["Aura", "Fan"]) assert.equal(em(up.model, layer).Texture, "rbxassetid://41", layer);
    assert.equal(em(up.model, "Arcs").Texture, "rbxassetid://43");
    assert.equal(em(up.model, "Arcs").FlipbookLayout, "Grid2x2");
    assert.deepEqual(up.qa.issues, []);
  });

  it("wires beams, trails and shell welds through unique Rojo refs", () => {
    const bundle = compileVfxBundle([{ preset: "slash-arc" }, { preset: "energy-beam" }, { preset: "dash-trail" }, { preset: "shield-bubble" }]);
    const ids = new Map<string, number>();
    const refs: string[] = [];
    const visit = (n: RojoModelNode): void => {
      for (const [k, v] of Object.entries(n.attributes ?? {})) {
        if (k === "Rojo_Id") ids.set(String(v), (ids.get(String(v)) ?? 0) + 1);
        if (k.startsWith("Rojo_Target_")) refs.push(String(v));
      }
      for (const c of n.children ?? []) visit(c);
    };
    visit(bundle.model);
    for (const [id, count] of ids) assert.equal(count, 1, `duplicate ${id}`);
    for (const r of refs) assert.ok(ids.has(r), `dangling ${r}`);
    assert.ok(refs.length >= 10);
    assert.throws(() => compileVfxBundle([{ preset: "hit-spark" }, { preset: "hit-spark" }]), /duplicate VFX system name/);
  });

  it("keeps bent Beams readable: no preset renders its arc as a wall standing on the curve", () => {
    // Roblox curves a Beam through P1 = A0 + CurveSize0 * A0.XAxis and P2 = A1 - CurveSize1 * A1.XAxis
    // (creator-docs effects/beams.md, "Curve"). With FaceCamera off, the ribbon's width runs along each
    // attachment's Y axis (SecondaryAxis; the docs' Attachments-Rotated diagram), so a Y axis normal to the
    // bend plane turns a crescent into a vertical band. Owner report R2 saw exactly that on slash-arc.
    type V = [number, number, number];
    const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const along = (a: V, dir: V, k: number): V => [a[0] + dir[0] * k, a[1] + dir[1] * k, a[2] + dir[2] * k];
    const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (a: V): V => {
      const l = Math.hypot(...a);
      return [a[0] / l, a[1] / l, a[2] / l];
    };
    const frame = (n: RojoModelNode): { pos: V; x: V; y: V } => {
      const c = (n.properties?.CFrame as { CFrame: { position: V; orientation: [V, V, V] } }).CFrame;
      const m = c.orientation;
      return { pos: c.position, x: [m[0][0], m[1][0], m[2][0]], y: [m[0][1], m[1][1], m[2][1]] };
    };
    let bent = 0;
    for (const preset of VFX_PRESET_NAMES) {
      const nodes: RojoModelNode[] = [];
      const visit = (n: RojoModelNode): void => {
        nodes.push(n);
        for (const c of n.children ?? []) visit(c);
      };
      visit(compileVfx({ preset }).model);
      for (const beam of nodes.filter((n) => n.className === "Beam")) {
        const p = beam.properties ?? {};
        const c0 = Number(p.CurveSize0 ?? 0);
        const c1 = Number(p.CurveSize1 ?? 0);
        if (c0 === 0 && c1 === 0) continue;
        const att = (key: string): RojoModelNode => nodes.find((n) => n.attributes?.Rojo_Id === beam.attributes?.[key])!;
        const a0 = frame(att("Rojo_Target_Attachment0"));
        const a1 = frame(att("Rojo_Target_Attachment1"));
        const p1 = along(a0.pos, a0.x, c0);
        const p2 = along(a1.pos, a1.x, -c1);
        let n = cross(sub(a1.pos, a0.pos), sub(p1, a0.pos));
        if (Math.hypot(...n) < 1e-6) n = cross(sub(a1.pos, a0.pos), sub(p2, a0.pos));
        if (Math.hypot(...n) < 1e-6) continue;
        bent++;
        if (preset === "slash-arc") assert.ok(p1[2] < 0 && p2[2] < 0, "slash-arc bends toward the root's -Z");
        if (p.FaceCamera === true) continue;
        for (const y of [a0.y, a1.y]) {
          assert.ok(Math.abs(dot(unit(y), unit(n))) < 0.5, `${preset}.${beam.name}: width axis stands normal to its arc, so it renders as a wall`);
        }
      }
    }
    assert.ok(bent >= 2, `expected bent beams to check, found ${bent}`);
  });

  it("hits on the first frame: flashes start big and peak within ~one frame, rings expand fast then settle", () => {
    const find = (preset: Parameters<typeof compileVfx>[0]["preset"], name: string): RojoModelNode => {
      const all: RojoModelNode[] = [];
      const visit = (n: RojoModelNode): void => {
        all.push(n);
        for (const c of n.children ?? []) visit(c);
      };
      visit(compileVfx({ preset }).model);
      return all.find((n) => n.className === "ParticleEmitter" && n.name === name)!;
    };
    const keys = (n: RojoModelNode, prop: string): Array<[number, number]> => (n.properties?.[prop] as { NumberSequence: { keypoints: Array<{ time: number; value: number }> } }).NumberSequence.keypoints.map((k) => [k.time, k.value]);
    const at = (kps: Array<[number, number]>, t: number): number => {
      const i = kps.findIndex(([kt]) => kt >= t);
      if (kps[i]![0] === t) return kps[i]![1];
      const [t0, v0] = kps[i - 1]!;
      const [t1, v1] = kps[i]!;
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    };
    for (const [preset, name] of [["hit-spark", "Flash"], ["explosion", "Core"], ["impact-shockwave", "Flash"], ["poof", "Flash"]] as const) {
      const size = keys(find(preset, name), "Size");
      const peak = Math.max(...size.map(([, v]) => v));
      assert.ok(size[0]![1] >= peak * 0.5, `${preset}.${name} starts at ${size[0]![1]} of ${peak}`);
      assert.ok(size.find(([, v]) => v >= peak / 1.2 - 1e-9)![0] <= 0.15, `${preset}.${name} reaches full size within 15% of its life`);
      assert.ok(at(keys(find(preset, name), "Transparency"), 0.25) <= 0.1, `${preset}.${name} holds bright through its first quarter`);
    }
    for (const [preset, name] of [["impact-shockwave", "Wave"], ["explosion", "Ring"], ["hit-spark", "Ring"], ["heal-pulse", "Ring"]] as const) {
      const size = keys(find(preset, name), "Size");
      const grown = (at(size, 0.35) - size[0]![1]) / (size[size.length - 1]![1] - size[0]![1]);
      assert.ok(grown >= 0.7, `${preset}.${name}: ${Math.round(grown * 100)}% of its growth by 35% of its life (ease-out)`);
    }
  });

  it("stages and dissolves the combat presets instead of popping layers on and off", () => {
    const timeline = (preset: Parameters<typeof compileVfx>[0]["preset"]): Array<{ t: number; type: string; target?: string; prop?: string; to?: number; duration?: number }> =>
      JSON.parse(String(compileVfx({ preset }).model.attributes!.RGbloxVfx)).timeline;
    // slash-arc: a white-hot Core inside the coloured Arc; both widths reach 0 before each beam is disabled.
    const slash = timeline("slash-arc");
    for (const beam of ["Arc", "Core"]) {
      const off = slash.find((e) => e.type === "disable" && e.target === beam)!.t;
      for (const prop of ["Width0", "Width1"]) {
        const tw = slash.find((e) => e.type === "tween" && e.target === beam && e.prop === prop);
        assert.ok(tw && tw.to === 0 && tw.t + tw.duration! <= off, `${beam}.${prop} thins to 0 before ${beam} is disabled`);
      }
    }
    // The tail (Width0) thins before the leading edge (Width1), so the arc reads as a swing.
    const arcEnd = (prop: string): number => slash.filter((e) => e.target === "Arc" && e.prop === prop).map((e) => e.t + e.duration!)[0]!;
    assert.ok(arcEnd("Width0") < arcEnd("Width1"));
    // impact-shockwave: flash and ring on the hit, an echo ring, then the dust.
    const slam = timeline("impact-shockwave");
    const bursts = (tl: typeof slam, target: string): number[] => tl.filter((e) => e.type === "burst" && e.target === target).map((e) => e.t);
    assert.deepEqual(bursts(slam, "Flash"), [0]);
    assert.deepEqual(bursts(slam, "Wave"), [0, 0.09]);
    assert.ok(bursts(slam, "Dust")[0]! > 0);
    // explosion: smoke swells up behind the fire after the flash instead of covering the core on frame one.
    const boom = compileVfx({ preset: "explosion" });
    assert.ok(bursts(timeline("explosion"), "Smoke")[0]! > bursts(timeline("explosion"), "Core")[0]!);
    const smoke = JSON.stringify(boom.model).match(/"name":"Smoke","className":"ParticleEmitter".*?"ZOffset":(-?[\d.]+)/);
    assert.ok(smoke && Number(smoke[1]) < 0, "smoke sorts behind the fire");
    // At 0.3 s the second smoke puff lands while the core, fireball, sparks, debris, ground ring, first smoke and
    // embers are still alive (the camera-facing shock ring has gone).
    assert.equal(boom.qa.estimatedPeakParticles, 1 + 14 + 16 + 30 + 1 + 12 + 14 + 5);
  });

  it("puts energy-beam's impact sparks on the beam's moving end", () => {
    const all: RojoModelNode[] = [];
    const visit = (n: RojoModelNode): void => {
      all.push(n);
      for (const c of n.children ?? []) visit(c);
    };
    visit(compileVfx({ preset: "energy-beam", scale: 2 }).model);
    const ends = all.filter((n) => n.className === "Attachment" && n.attributes?.RGbloxEnd === true);
    const pos = (n: RojoModelNode): number[] => (n.properties?.CFrame as { CFrame: { position: number[] } }).CFrame.position;
    assert.equal(ends.length, 5);
    for (const name of ["Impact", "Scorch", "Haze"]) assert.ok(ends.some((n) => n.children?.[0]?.name === name), name);
    for (const e of ends) assert.deepEqual(pos(e), [0, 0, -40], "every end starts at the scaled beam end");
  });

  it("applies palette, scale and intensity overrides", () => {
    const base = compileVfx({ preset: "campfire" });
    const big = compileVfx({ preset: "campfire", scale: 2, intensity: 2, palette: { primary: "#00ff00" } });
    const rate = (n: RojoModelNode): number => Number((n.children ?? []).flatMap((c) => [c, ...(c.children ?? [])]).find((c) => c.name === "Flames")?.properties?.Rate);
    assert.equal(rate(big.model), rate(base.model) * 2);
    assert.deepEqual((big.model.properties?.Size as { Vector3: number[] }).Vector3, [3.2, 0.8, 3.2]);
    assert.throws(() => compileVfx({ preset: "hit-spark", variant: "gold" }), /variant applies to these presets only: .*mutation-aura/);
    assert.throws(() => compileVfx({ preset: "mutation-aura", variant: "plaid" }), /unknown mutation-aura variant/);
  });

  it("triggers each VFX QA rule on a system built to break it", () => {
    const p = (over: Record<string, unknown>) => ({ name: "Bad", rate: 5, lifetime: [1, 1] as [number, number], ...over });
    const compiled: Array<[string, Parameters<typeof compileVfx>[0]]> = [
      ["particle-budget", { emitters: [p({ name: "Flood", rate: 500, lifetime: [3, 3] })], loop: true }],
      ["overdraw-risk", { emitters: [p({ name: "Fog", rate: 30, size: 12, lightEmission: 1 })], loop: true }],
      ["vfx-light-overload", { emitters: [p({})], lights: [{ name: "L1" }, { name: "L2" }, { name: "L3" }], loop: true }],
      ["excessive-emitters", { emitters: Array.from({ length: 11 }, (_, i) => p({ name: `E${i}` })), loop: true }],
      ["oneshot-never-ends", { emitters: [p({})], loop: false, duration: 0 }],
      ["dead-emitter", { emitters: [p({ rate: 0 })], loop: true }],
      ["timeline-unknown-target", { emitters: [p({})], loop: true, timeline: [{ t: 0, type: "burst", target: "Nope" }] }],
      ["long-lifetime", { emitters: [p({ lifetime: [12, 12] })], loop: false, duration: 1 }],
      ["placeholder-texture", { emitters: [p({ texture: "rbxassetid://0" })], loop: true }],
      ["squash-orientation", { emitters: [p({ orientation: "VelocityParallel", squash: 2 })], loop: true }],
      ["wind-without-drag", { emitters: [p({ windAffectsDrag: true })], loop: true }],
    ];
    for (const [code, spec] of compiled) {
      const res = compileVfx(spec);
      assert.ok(codes(res.qa.issues).includes(code), `${code}: got ${codes(res.qa.issues).join(",")}`);
    }
    const raw = analyzeVfx({
      name: "HandMade",
      className: "Part",
      properties: {},
      children: [
        { name: "Spray", className: "ParticleEmitter", properties: { Rate: 400, Lifetime: { NumberRange: [1, 1] } } },
        { name: "Laser", className: "Beam" },
        { name: "Streak", className: "Trail" },
      ],
    });
    for (const code of ["beam-missing-attachments", "trail-missing-attachments", "missing-scalability", "vfx-collision-waste", "oneshot-never-ends"]) {
      assert.ok(codes(raw.issues).includes(code), `${code}: got ${codes(raw.issues).join(",")}`);
    }
  });
});

describe("vfx QA peak particles (timeline-aware)", () => {
  type Spec = Parameters<typeof compileVfx>[0];
  const burst = (name: string, count: number, life: number) => ({ name, burst: count, rate: 0, lifetime: [life, life] as [number, number] });
  const peak = (spec: Spec): number => compileVfx(spec).qa.estimatedPeakParticles;

  it("adds bursts at different times while the earlier particles are still alive", () => {
    const emitters = [burst("A", 100, 1), burst("B", 100, 1)];
    assert.equal(peak({ emitters, duration: 2, timeline: [{ t: 0, type: "burst", target: "A" }, { t: 0.5, type: "burst", target: "B" }] }), 200);
    // A burst that starts as another's particles expire does not overlap it (lifetimes are half-open).
    assert.equal(peak({ emitters, duration: 2, timeline: [{ t: 0, type: "burst", target: "A" }, { t: 1, type: "burst", target: "B" }] }), 100);
    // The same emitter burst twice (an echo ring) counts both waves.
    assert.equal(peak({ emitters: [burst("Wave", 1, 0.45)], duration: 1, timeline: [{ t: 0, type: "burst", target: "Wave" }, { t: 0.09, type: "burst", target: "Wave" }] }), 2);
    // fireworks: the rocket tail is still alive when the shell, glitter, flash and ring burst 0.62 s later.
    assert.equal(compileVfx({ preset: "fireworks" }).qa.estimatedPeakParticles, 34 + 70 + 40 + 1 + 1);
  });

  it("uses each emitter's own lifetime", () => {
    const emitters = [burst("Short", 50, 0.2), burst("Long", 80, 2), burst("Mid", 30, 0.5)];
    const timeline = [
      { t: 0, type: "burst" as const, target: "Short" },
      { t: 0.1, type: "burst" as const, target: "Long" },
      { t: 0.3, type: "burst" as const, target: "Mid" },
    ];
    // At 0.1 s: Short 50 + Long 80 = 130; at 0.3 s Short is gone: Long 80 + Mid 30 = 110.
    assert.equal(peak({ emitters, duration: 2.5, timeline }), 130);
  });

  it("counts rate emitters only while they are enabled, ramping over one lifetime", () => {
    const stream = { name: "Stream", rate: 100, lifetime: [0.5, 0.5] as [number, number], enabled: true };
    // Enabled for 0.2 s of a 0.5 s lifetime: at most 100 x 0.2 = 20 alive, not 100 x 0.5.
    assert.equal(peak({ emitters: [stream], duration: 1, timeline: [{ t: 0.2, type: "disable", target: "Stream" }] }), 20);
    // A burst at 0.3 s meets the 20 stream particles still alive (they live until 0.5-0.7 s).
    assert.equal(peak({ emitters: [stream, burst("Pop", 30, 1)], duration: 1, timeline: [{ t: 0.2, type: "disable", target: "Stream" }, { t: 0.3, type: "burst", target: "Pop" }] }), 50);
    // A loop holds rate x lifetime; an emitter enabled later counts from then on.
    assert.equal(peak({ emitters: [{ name: "Flames", rate: 40, lifetime: [1, 1] }], loop: true }), 40);
    assert.equal(peak({ emitters: [{ name: "Late", rate: 50, lifetime: [1, 1], enabled: false }], loop: true, timeline: [{ t: 1, type: "enable", target: "Late" }] }), 50);
    // A one-shot stops its emitters at its duration.
    assert.equal(peak({ emitters: [{ name: "Brief", rate: 100, lifetime: [2, 2], enabled: true }], duration: 0.3 }), 30);
  });

  it("repeats looping bursts with every, as VfxPlayer does, and only in loops", () => {
    const emitters = [burst("Pulse", 10, 1)];
    const timeline = [{ t: 0, type: "burst" as const, target: "Pulse", every: 0.25 }];
    assert.equal(peak({ emitters, loop: true, timeline }), 40);
    assert.equal(peak({ emitters, duration: 2, timeline }), 10);
  });

  it("reports the peak per quality tier with the runtime's rounding and minQuality skips", () => {
    const spec: Spec = {
      emitters: [burst("Sparks", 25, 1), burst("Extra", 40, 1), { name: "Glow", rate: 50, lifetime: [1, 1] }],
      loop: true,
      scalability: { low: 0.4, medium: 0.7 },
      timeline: [
        { t: 0, type: "burst", target: "Sparks" },
        { t: 0, type: "burst", target: "Extra", minQuality: "medium" },
      ],
    };
    const qa = compileVfx(spec).qa;
    assert.equal(qa.estimatedPeakParticles, 25 + 40 + 50);
    // low: round(25 x 0.4) = 10, Extra skipped, 50 x 0.4 = 20; medium: round(17.5) = 18, 28, 35.
    assert.deepEqual(qa.peakByQuality, { low: 30, medium: 81, high: 115 });
    // A tiny burst never scales to nothing (VfxPlayer.scaledCount keeps at least one particle).
    assert.deepEqual(compileVfx({ emitters: [burst("One", 1, 1)], duration: 1, scalability: { low: 0.1 }, timeline: [{ t: 0, type: "burst", target: "One" }] }).qa.peakByQuality, { low: 1, medium: 1, high: 1 });
  });

  it("handles large counts and dense repeats exactly and deterministically", () => {
    const spec: Spec = {
      emitters: [burst("Big1", 5000, 1), burst("Big2", 5000, 1), { name: "Flood", rate: 1000, lifetime: [2, 2] }, burst("Drizzle", 10, 3)],
      loop: true,
      timeline: [
        { t: 3, type: "burst", target: "Big1" },
        { t: 3.5, type: "burst", target: "Big2" },
        { t: 0, type: "burst", target: "Drizzle", every: 1 / 64 },
      ],
    };
    const first = compileVfx(spec).qa;
    // At 3.5 s: both big bursts, the stream at its plateau (1000 x 2) and 3 x 64 overlapping drizzle waves of 10.
    assert.equal(first.estimatedPeakParticles, 5000 + 5000 + 2000 + 1920);
    assert.deepEqual(compileVfx(spec).qa, first);
    assert.ok(codes(first.issues).includes("particle-budget"));
  });

  it("keeps every preset inside the phone budget on the low tier", () => {
    for (const preset of VFX_PRESET_NAMES) {
      const qa = compileVfx({ preset }).qa;
      assert.ok(qa.peakByQuality.low <= qa.peakByQuality.medium && qa.peakByQuality.medium <= qa.peakByQuality.high, preset);
      assert.ok(qa.peakByQuality.low <= 400, `${preset}: ${qa.peakByQuality.low} particles on the low tier`);
    }
  });
});

describe("motion tools", () => {
  it("anim_build: presets, dry run, write, inspect, graph and ik with runtimes", async () => {
    const dir = copyFixture("native-basic");
    const ctx = ctxFor(dir);
    try {
      assert.match(text(await animBuild(ctx, { mode: "presets" })), /38 generators, 9 packs, 3 styles, 13 QA rules/);
      const dry = await animBuild(ctx, { generator: "punch", style: "snappy" });
      assert.match(text(dry), /Dry run animation Punch \(model\.json\): 1 clip\(s\), lowest QA 100\/100/);
      assert.ok(!existsSync(join(dir, "src/shared/Animations")));
      const wrote = await animBuild(ctx, { pack: "brawler", write: true });
      assert.match(text(wrote), /Wrote src\/shared\/Animations\/BrawlerAnims\.model\.json \(5 clip\(s\)/);
      assert.match(text(await animBuild(ctx, { mode: "inspect", file: "src/shared/Animations/BrawlerAnims.model.json" })), /Anim QA .*: 5 clip\(s\), lowest 100\/100, 0 issue/);
      const graph = await animBuild(ctx, { mode: "graph", name: "Hero", graph: { packs: ["brawler"] }, write: true });
      assert.match(text(graph), /Wrote AnimGraph Hero: src\/shared\/Animations\/HeroAnimConfig\.luau, src\/client\/HeroAnimate\.client\.luau, src\/shared\/RGblox\/AnimGraph\.luau \(written\), src\/shared\/RGblox\/VfxPlayer\.luau \(written\)/);
      assert.equal(readFileSync(join(dir, "src/shared/RGblox/AnimGraph.luau"), "utf8"), LUAU_RUNTIMES.AnimGraph);
      assert.match(text(await animBuild(ctx, { mode: "graph", name: "Hero", graph: { packs: ["brawler"] }, write: true })), /AnimGraph\.luau \(unchanged\)/);
      writeFileSync(join(dir, "src/shared/RGblox/AnimGraph.luau"), "-- edited by hand\n");
      assert.match(text(await animBuild(ctx, { mode: "graph", name: "Hero", graph: { packs: ["brawler"] }, write: true })), /AnimGraph\.luau \(kept-existing\)/);
      writeFileSync(join(dir, "src/client/MineAnimate.client.luau"), "print('mine')\n");
      assert.match(text(await animBuild(ctx, { mode: "graph", name: "Mine", write: true })), /was not written by anim_build/);
      assert.match(text(await animBuild(ctx, { mode: "ik", name: "Hero", write: true })), /Wrote IK driver src\/client\/HeroIK\.client\.luau and src\/shared\/RGblox\/IKRig\.luau \(written\)/);
      assert.match(text(await animBuild(ctx, { mode: "ik", ik: { footPlant: false, lookAt: "none" } })), /needs footPlant or lookAt/);
      assert.match(text(await animBuild(ctx, { generator: "wave", write: true, output: "../escape.model.json" })), /inside the project/);
      assert.match(text(await animBuild(ctx, {})), /requires generator, pack or clip/);
    } finally {
      cleanup(dir);
    }
  });

  it("vfx_build: presets, dry run, bundle write, inspect, runtime and library hints", async () => {
    const dir = copyFixture("native-basic");
    const ctx = ctxFor(dir);
    try {
      assert.match(text(await vfxBuild(ctx, { mode: "presets" })), /87 presets, 17 aura variants, 11 timeline events, 21 QA rules/);
      const listing = JSON.parse(text(await vfxBuild(ctx, { mode: "presets" })).split("\n").slice(1).join("\n")) as { craft_ladder: Record<string, string[]>; presets: Record<string, { craft: string }> };
      assert.deepEqual(Object.keys(listing.craft_ladder), ["master", "expert", "advanced", "intermediate", "basic"]);
      assert.deepEqual(Object.values(listing.craft_ladder).flat().sort(), [...VFX_PRESET_NAMES].sort());
      for (const [level, names] of Object.entries(listing.craft_ladder)) assert.ok(names.length > 0, `no ${level} preset`);
      const order = Object.keys(listing.presets);
      assert.ok(order.indexOf("lightning-dash") < order.indexOf("hit-spark") && order.indexOf("hit-spark") < order.indexOf("rain"));
      const dry = await vfxBuild(ctx, { preset: "mutation-aura", variant: "rainbow" });
      assert.match(text(dry), /Dry run VFX MutationAuraRainbow \(model\.json\): 1 system\(s\), lowest QA 100\/100/);
      const luau = await vfxBuild(ctx, { preset: "slash-arc", format: "luau" });
      assert.match(text(luau), /"luau_lines":\d+/);
      assert.doesNotMatch(text(luau), /--!strict\\n/, "a dry run reports the builder's length, not its source (ADR-045)");
      const wrote = await vfxBuild(ctx, { bundle: ["hit-spark", "slap-impact", "mutation-aura:gold"], write: true });
      assert.match(text(wrote), /Wrote src\/shared\/VFX\/VFX\.model\.json \(3 system\(s\), lowest QA 100\/100, model\.json\) and src\/shared\/RGblox\/VfxPlayer\.luau \(written\)/);
      assert.match(text(wrote), /"library":"game\.ReplicatedStorage\.Shared\.VFX"/);
      assert.match(text(await vfxBuild(ctx, { mode: "inspect", file: "src/shared/VFX/VFX.model.json" })), /VFX QA .*: 3 system\(s\), lowest 100\/100/);
      assert.match(text(await vfxBuild(ctx, { mode: "runtime", write: true })), /VfxPlayer: src\/shared\/RGblox\/VfxPlayer\.luau \(unchanged\)/);
      const elsewhere = await vfxBuild(ctx, { preset: "campfire", write: true, output: "src/workspace/Fx/Campfire.model.json" });
      assert.match(text(elsewhere), /VfxPlayer\.setLibrary\(game\.Workspace\.Map\.Fx\)/);
      await assert.rejects(vfxBuild(ctx, { bundle: ["nope"] }), /unknown VFX preset nope/);
    } finally {
      cleanup(dir);
    }
  });
});

/** Decodes the previewer's own PNGs (8-bit RGBA, filter 0 on every row) into rows of bytes. */
function decodePreview(png: Buffer): { w: number; h: number; px: Uint8Array } {
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const idat: Buffer[] = [];
  for (let o = 8; o < png.length; ) {
    const n = png.readUInt32BE(o);
    if (png.toString("latin1", o + 4, o + 8) === "IDAT") idat.push(png.subarray(o + 8, o + 8 + n));
    o += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    assert.equal(raw[y * (w * 4 + 1)], 0);
    px.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
  }
  return { w, h, px };
}

/** Mean brightness (0-255) of each frame of a preview sheet. */
function frameBrightness(png: Buffer, frames: number, size: number): number[] {
  const { w, px } = decodePreview(png);
  return Array.from({ length: frames }, (_, f) => {
    let sum = 0;
    for (let y = 0; y < size - 8; y++) for (let x = 0; x < size; x++) {
      const i = (y * w + f * (size + 6) + x) * 4;
      sum += (px[i]! + px[i + 1]! + px[i + 2]!) / 3;
    }
    return sum / (size * (size - 8));
  });
}

describe("vfx preview (ADR-029)", () => {
  it("draws each frame with the beam curve sizes it had then, not the last ones (a tweened bow)", () => {
    // One upright beam whose only change is a CurveSize tween at 0.1 s: straight in the first frame, bowed sideways in
    // the second. The snapshot used to read CurveSize live, so every frame showed the final bow and the two frames
    // came out equal.
    const bow = (prop: "CurveSize0" | "CurveSize1", to: number): TimelineEvent => ({ t: 0.1, type: "tween", target: "Arc", prop, to, duration: 0.01 });
    const model = compileVfx({
      emitters: [{ name: "Arc", type: "beam", from: [0, -3, -2], to: [0, 3, -2], curve: [0, 0], width: [1, 1], segments: 16, color: "#ffffff", lightEmission: 1, faceCamera: true }],
      duration: 0.5,
      timeline: [bow("CurveSize0", 4), bow("CurveSize1", -4)],
    }).model;
    const size = 96;
    const png = decodePng(renderVfxPreview(model, { times: [0.05, 0.3], size, reference: false, ground: null, view: "front" }).png);
    let diff = 0;
    // The bottom 8 rows hold the time bar, which differs between frames anyway.
    for (let y = 0; y < size - 8; y++) for (let x = 0; x < size * 4; x++) diff += Math.abs(png.rgba[y * png.w * 4 + x]! - png.rgba[y * png.w * 4 + (size + 6) * 4 + x]!);
    assert.ok(diff > 10000, `straight and bowed frames differ (${diff})`);
  });
  it("renders a deterministic contact sheet that follows the timeline", () => {
    const model = compileVfx({ preset: "hit-spark" }).model;
    const a = renderVfxPreview(model);
    assert.ok(a.png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
    assert.deepEqual([a.width, a.height], [5 * 256 + 4 * 6, 256]);
    assert.ok(renderVfxPreview(model).png.equals(a.png), "same model and options, same bytes");
    // The hit lands on the first frame and everything has burnt out by the last.
    assert.equal(a.frames[0]!.t, 0.03);
    assert.ok(a.frames[0]!.particles > 0);
    const light = frameBrightness(a.png, 5, 256);
    assert.ok(light[0]! > light[4]! + 2, `flash fades: ${light.map((v) => v.toFixed(1)).join(", ")}`);
    // A slash's beams are gone after their disable events.
    const slash = renderVfxPreview(compileVfx({ preset: "slash-arc" }).model, { times: [0.03, 0.4] });
    const [on, off] = frameBrightness(slash.png, 2, 256);
    assert.ok(on! > off! + 2);
    // Loops show their steady state; the low tier spawns fewer particles, as VfxPlayer does on phones.
    const aura = compileVfx({ preset: "mutation-aura", variant: "mythic" }).model;
    const high = renderVfxPreview(aura, { times: [3] });
    const low = renderVfxPreview(aura, { times: [3], quality: "low" });
    assert.ok(low.frames[0]!.particles < high.frames[0]!.particles * 0.7, `${low.frames[0]!.particles} vs ${high.frames[0]!.particles}`);
    assert.ok(high.notes.some((n) => /not Roblox's renderer/.test(n)));
    assert.ok(renderVfxPreview(compileVfx({ preset: "explosion" }).model).notes.some((n) => /shake events are not shown/.test(n)));
    // Recorded generated sheets are drawn from their own pixels, not as soft discs.
    const set = renderTextureSet();
    let m = recordTexture(set.manifest, "spike", set.files.spike!, "rbxassetid://41");
    m = recordTexture(m, "bolt", set.files.bolt!, "rbxassetid://43");
    const generated = generatedTextures(m);
    const sheath = compileVfx({ preset: "power-aura", generated }).model;
    const plain = renderVfxPreview(sheath, { times: [1.5] });
    assert.ok(plain.notes.some((n) => /soft discs/.test(n)));
    const drawn = renderVfxPreview(sheath, { times: [1.5], generated });
    assert.ok(!drawn.notes.some((n) => /soft discs/.test(n)));
    assert.ok(!drawn.png.equals(plain.png));
    // A recorded ribbon sheet is drawn along the beam instead of a flat band.
    const ribbon = generatedTextures(recordTexture(set.manifest, "swoosh", set.files.swoosh!, "rbxassetid://47"));
    const beam = (gen?: typeof ribbon): RojoModelNode => compileVfx({ loop: true, ...(gen ? { generated: gen } : {}), emitters: [{ name: "Blade", type: "beam", generated: "swoosh", from: [-4, 0, 0], to: [4, 0, 0], width: [3, 3], enabled: true }] }).model;
    const flat = renderVfxPreview(beam(), { times: [0.5], view: "front", reference: false });
    const bladed = renderVfxPreview(beam(ribbon), { times: [0.5], view: "front", reference: false, generated: ribbon });
    assert.ok(bladed.notes.some((n) => /ribbon textures are drawn stretched/.test(n)));
    assert.ok(!bladed.notes.some((n) => /textures are not drawn/.test(n)));
    assert.ok(frameBrightness(bladed.png, 1, 256)[0]! < frameBrightness(flat.png, 1, 256)[0]!, "the blade shape covers less than a flat band");
  });

  it("moves the root so trails draw, sweeps blade trails as surfaces and hides the figure on request", () => {
    // A still root lays no trail: auto motion swings a trail held at one end and sends a centred one forward.
    const blade = compileVfx({ preset: "weapon-trail" }).model;
    const still = renderVfxPreview(blade, { motion: "none", reference: false, times: [1.75] });
    const swung = renderVfxPreview(blade, { reference: false, times: [1.75] });
    assert.equal(still.motion, "none");
    assert.equal(swung.motion, "swing");
    assert.ok(swung.notes.some((n) => /swings 70 degrees/.test(n)));
    assert.ok(frameBrightness(swung.png, 1, 256)[0]! > frameBrightness(still.png, 1, 256)[0]! + 1, "the swing lays a visible trail");
    for (const p of ["dash-trail", "smoke-trail", "fireball"] as const) assert.equal(renderVfxPreview(compileVfx({ preset: p }).model, { times: [0.1] }).motion, "travel", p);
    assert.equal(renderVfxPreview(compileVfx({ preset: "hit-spark" }).model, { times: [0.1] }).motion, "none", "no trail, no motion");
    // FaceCamera off: the swing sweeps a flat fan, so seen edge-on (side view) it covers far less than seen face-on.
    const face = frameBrightness(renderVfxPreview(blade, { reference: false, ground: null, times: [1.75], view: "front" }).png, 1, 256)[0]!;
    const edge = frameBrightness(renderVfxPreview(blade, { reference: false, ground: null, times: [1.75], view: "side" }).png, 1, 256)[0]!;
    const empty = frameBrightness(renderVfxPreview(compileVfx({ loop: true, emitters: [{ name: "Off", rate: 0, enabled: false }] }).model, { reference: false, ground: null, times: [1.75] }).png, 1, 256)[0]!;
    assert.ok(edge - empty < (face - empty) * 0.35, `edge-on ${(edge - empty).toFixed(2)} vs face-on ${(face - empty).toFixed(2)}`);
    // The scale figure is optional: off, the frame holds the floor and the effect only.
    const shock = compileVfx({ preset: "impact-shockwave" }).model;
    assert.ok(!renderVfxPreview(shock, { reference: false }).png.equals(renderVfxPreview(shock).png));
  });

  it("emits sphere particles along the surface normal and lets particles inherit the root's swing", () => {
    // Roblox emits from a sphere along its normal (ShapeInOut picks out or in), so EmissionDirection does not apply.
    const shaped = (shape: "sphere" | "box", direction: "Top" | "Bottom") =>
      renderVfxPreview(compileVfx({ loop: true, size: [4, 4, 4], emitters: [{ name: "P", rate: 40, shape, shapeStyle: "Surface", direction, speed: [8, 8], lifetime: [0.4, 0.4], size: 0.4, color: "#ffffff", texture: "glow", lightEmission: 1 }] }).model, { reference: false, ground: null, times: [1] }).png;
    assert.ok(shaped("sphere", "Top").equals(shaped("sphere", "Bottom")), "a sphere ignores EmissionDirection");
    assert.ok(!shaped("box", "Top").equals(shaped("box", "Bottom")), "a box follows it");
    // VelocityInheritance adds the root's own velocity: nothing on a still root, a throw along the swing on a moving one.
    const sparks = (inherit: number, motion: "none" | "swing") =>
      renderVfxPreview(compileVfx({ loop: true, emitters: [{ name: "S", rate: 60, offset: [0, 3, 0], speed: [0, 0], lifetime: [0.5, 0.5], size: 0.5, color: "#ffffff", texture: "glow", lightEmission: 1, velocityInheritance: inherit }] }).model, { reference: false, ground: null, motion, view: "front", times: [1] }).png;
    assert.ok(sparks(0, "none").equals(sparks(1, "none")), "a still root passes on no velocity");
    assert.ok(!sparks(0, "swing").equals(sparks(1, "swing")), "a swinging root throws its sparks");
  });

  it("charge-up converges on a steady core and burn reads as one mass under its smoke", () => {
    const em = (p: "charge-up" | "burn") => Object.fromEntries(VFX_PRESETS[p].emitters.map((e) => [e.name, e]));
    const life = (e: { lifetime?: [number, number] }) => e.lifetime![0];
    const charge = em("charge-up");
    // On the low tier (half rate) a 0.25 s core at rate 10 left about one particle: the focal point flickered.
    assert.ok(life(charge.Core!) * (charge.Core!.rate ?? 0) * 0.5 >= 1.5, "the core overlaps itself on the low tier");
    for (const n of ["Gather", "Streaks"]) assert.equal(charge[n]!.shapeInOut, "Inward", n);
    const burn = em("burn");
    assert.ok(Array.isArray(burn.Flames!.squash), "tongues stretch as they rise");
    assert.ok((burn.Smoke!.offset?.[1] ?? 0) >= 2, "smoke starts above the flames");
    assert.ok((burn.Smoke!.lightEmission ?? 0) > 0, "the fire keeps its smoke from going black");
    for (const p of ["charge-up", "burn"] as const) assert.equal(compileVfx({ preset: p }).qa.grade, "A", p);
  });

  it("dash-trail keeps the dashing character visible: a see-through streak and thin rails", () => {
    const res = compileVfx({ preset: "dash-trail" });
    assert.equal(res.qa.grade, "A");
    const trails: Record<string, RojoModelNode> = {};
    const atts: Record<string, number[]> = {};
    const walk = (n: RojoModelNode): void => {
      if (n.className === "Trail") trails[n.name!] = n;
      if (n.className === "Attachment") atts[String(n.attributes?.Rojo_Id)] = ((n.properties?.CFrame as { CFrame?: { position: number[] } })?.CFrame?.position ?? [0, 0, 0]);
      for (const c of n.children ?? []) walk(c);
    };
    walk(res.model);
    assert.deepEqual(Object.keys(trails).sort(), ["RailL", "RailR", "Streak"]);
    const width = (t: RojoModelNode): number => {
      const [a, b] = [atts[String(t.attributes?.Rojo_Target_Attachment0)]!, atts[String(t.attributes?.Rojo_Target_Attachment1)]!];
      return Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    };
    const start = (t: RojoModelNode): number => (t.properties!.Transparency as { NumberSequence: { keypoints: Array<{ value: number }> } }).NumberSequence.keypoints[0]!.value;
    // A 3-stud near-opaque additive sheet behind the root covered the character in the player camera.
    assert.ok(width(trails.Streak!) <= 2.2 && start(trails.Streak!) >= 0.3, `streak ${width(trails.Streak!)} studs, transparency ${start(trails.Streak!)}`);
    for (const r of ["RailL", "RailR"]) assert.ok(width(trails[r]!) <= 0.3 && trails[r]!.properties!.FaceCamera === false, r);
    assert.equal((trails.Streak!.properties!.Color as { ColorSequence: { keypoints: unknown[] } }).ColorSequence.keypoints.length, 3, "white to primary to secondary");
  });

  it("weapon-trail separates a white edge, a see-through blue tail and a wider soft halo", () => {
    const res = compileVfx({ preset: "weapon-trail" });
    assert.equal(res.qa.grade, "A");
    const em = Object.fromEntries(VFX_PRESETS["weapon-trail"].emitters.map((e) => [e.name, e]));
    const span = (e: { from?: number[]; to?: number[] }): number => Math.abs(e.to![1]! - e.from![1]!);
    // A flat white fan with a halo the same width read as one layer and covered the head.
    assert.deepEqual(em.Blade!.color, [[0, "accent"], [0.12, "primary"], [0.6, "secondary"], [1, "secondary"]]);
    assert.ok(span(em.Glow!) >= 1.4 * span(em.Blade!), "the halo is wider than the blade");
    assert.ok((em.Glow!.transparency as number[][])[0]![1]! >= 0.6, "the halo stays soft");
    assert.ok((em.Sparks!.velocityInheritance ?? 0) > 0, "sparks are thrown with the swing");
    assert.ok((em.Glow!.trailLifetime ?? 0) > (em.Blade!.trailLifetime ?? 0), "the halo lingers behind the blade");
  });

  it("vfx_build mode=preview returns the image, saves it on write and reads written bundles", async () => {
    const dir = copyFixture("native-basic");
    const ctx = ctxFor(dir);
    try {
      const dry = await vfxBuild(ctx, { mode: "preview", preset: "impact-shockwave", ground: 0, view: "side" });
      assert.match(text(dry), /^Preview ImpactShockwave: 5 frames \(0\.03s, .*\), side view, high quality\./);
      assert.match(text(dry), /"qa":\{"grade":"A"/);
      const img = dry.content[1];
      assert.equal(img?.type, "image");
      assert.equal(img?.mimeType, "image/png");
      assert.ok(Buffer.from(img!.data, "base64").subarray(1, 4).toString() === "PNG");
      assert.equal(existsSync(join(dir, "assets/vfx/previews")), false, "dry run writes nothing");
      const saved = await vfxBuild(ctx, { mode: "preview", preset: "mutation-aura", variant: "galaxy", times: [2, 2.5], write: true });
      assert.match(text(saved), /Saved assets\/vfx\/previews\/MutationAuraGalaxy\.png\./);
      assert.ok(readFileSync(join(dir, "assets/vfx/previews/MutationAuraGalaxy.png")).equals(Buffer.from(saved.content[1]!.data, "base64")));
      await vfxBuild(ctx, { bundle: ["hit-spark", "mutation-aura:gold"], write: true });
      const fromFile = await vfxBuild(ctx, { mode: "preview", file: "src/shared/VFX/VFX.model.json", name: "MutationAuraGold" });
      assert.match(text(fromFile), /Preview MutationAuraGold: 4 frames/);
      assert.match(text(fromFile), /"systems":\["HitSpark","MutationAuraGold"\]/);
      assert.match(text(await vfxBuild(ctx, { mode: "preview", file: "src/shared/VFX/VFX.model.json", name: "Nope" })), /has no system named Nope \(HitSpark, MutationAuraGold\)/);
      assert.match(text(await vfxBuild(ctx, { mode: "preview", bundle: ["hit-spark"] })), /mode=preview shows one system/);
      // Sheets not recorded yet are named, since the preview (and Studio) shows their built-in fallback.
      const pending = await vfxBuild(ctx, { mode: "preview", preset: "power-aura", times: [1.5] });
      assert.match(text(pending), /"pending_textures":\["spike","ring","bolt","shard","dot"\]/);
      assert.match(text(pending), /Not recorded yet/);
      await vfxBuild(ctx, { mode: "textures", write: true });
      for (const [i, sheet] of ["spike", "bolt", "ring", "shard", "dot"].entries()) await vfxBuild(ctx, { mode: "textures", texture: sheet, asset: `rbxassetid://${500 + i}`, write: true });
      const ready = await vfxBuild(ctx, { mode: "preview", preset: "power-aura", times: [1.5] });
      assert.doesNotMatch(text(ready), /pending_textures|soft discs/);
      // A system name from a hand-written file stays a plain file name inside the previews folder.
      writeFileSync(join(dir, "src/shared/VFX/Odd.model.json"), JSON.stringify({ ...compileVfx({ preset: "poof" }).model, name: "../../src/Evil" }));
      assert.match(text(await vfxBuild(ctx, { mode: "preview", file: "src/shared/VFX/Odd.model.json", write: true })), /Saved assets\/vfx\/previews\/______src_Evil\.png\./);
    } finally {
      cleanup(dir);
    }
  });
});

describe("vfx meshes (ADR-032)", () => {
  const nodes = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
  const recorded = { swirl: "rbxassetid://71", tornado: "rbxassetid://72" };

  it("generates deterministic, double-sided OBJ meshes one stud across with the swoosh UV layout", () => {
    for (const name of GEN_MESH_NAMES) {
      const obj = meshObj(name);
      assert.equal(meshObj(name), obj, "same bytes every run");
      const m = genMesh(name);
      const v = obj.split("\n").filter((l) => l.startsWith("v ")).length;
      const f = obj.split("\n").filter((l) => l.startsWith("f ")).length;
      assert.deepEqual([v, f], [m.positions.length, m.triangles.length]);
      assert.ok(m.triangles.length <= 10_000, `${name}: ${m.triangles.length} triangles`);
      for (const t of m.triangles) for (const i of t) assert.ok(i >= 0 && i < m.positions.length);
      // Every triangle also exists with the opposite winding: a SpecialMesh has no DoubleSided.
      const key = (t: number[]): string => t.map((i) => m.positions[i]!.map((x) => x.toFixed(4)).join(",")).join("|");
      const keys = new Set(m.triangles.map(key));
      for (const [a, b, c] of m.triangles.slice(0, 200)) assert.ok(keys.has(key([a, c, b])), `${name}: back face`);
      for (const [u, w] of m.uvs) assert.ok(u >= 0 && u <= 1 && w >= 0 && w <= 1);
      const b = meshBounds(m);
      const across = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
      assert.ok(across > 0.85 && across < 1.75, `${name} is ${across} at its largest`);
      if (GEN_MESHES[name].origin === "bottom") assert.ok(Math.abs(b.min[1]) < 0.01, "a funnel's tip sits at the origin");
    }
  });

  it("records an uploaded mesh id only for the OBJ the manifest describes", () => {
    const set = renderMeshSet();
    assert.deepEqual(Object.keys(set.manifest.meshes), ["swirl", "tornado", "crescent", "vortex", "shock-ring", "drill", "strokes", "dome", "orbit-ring"]);
    assert.throws(() => recordMesh(set.manifest, "swirl", "# another file\n", "rbxassetid://5"), /does not match its manifest/);
    assert.throws(() => recordMesh(set.manifest, "swirl", set.files.swirl, "decal 5"), /not an asset id/);
    const rec = recordMesh(set.manifest, "swirl", set.files.swirl, "71");
    assert.deepEqual(generatedMeshes(rec), { swirl: "rbxassetid://71" });
    // A re-render with the same bytes keeps the id; a stale id (other bytes) is dropped and reported.
    assert.deepEqual(renderMeshSet(rec).dropped, []);
    assert.equal(renderMeshSet(rec).manifest.meshes.swirl!.asset, "rbxassetid://71");
    const stale = { ...rec, meshes: { ...rec.meshes, swirl: { ...rec.meshes.swirl!, recordedObj: "0".repeat(64), obj: "0".repeat(64) } } };
    assert.deepEqual(renderMeshSet(stale).dropped, ["swirl"]);
  });

  it("compiles mesh emitters to a SpecialMesh part on a Weld once recorded, and leaves them out before", () => {
    for (const preset of ["swirl", "lightning-tornado"] as const) {
      const before = compileVfx({ preset });
      assert.deepEqual(before.qa.issues, [], `${preset} without meshes`);
      assert.equal(nodes(before.model).filter((n) => n.className === "SpecialMesh").length, 0);
      const meta = JSON.parse(String(before.model.attributes?.RGbloxVfx));
      assert.ok(!meta.timeline.some((e: { type: string }) => e.type === "spin"), "events of a left-out mesh are dropped");
      const after = compileVfx({ preset, meshes: recorded });
      assert.equal(after.qa.grade, "A");
      assert.deepEqual(after.qa.issues, []);
      const parts = nodes(after.model).filter((n) => n.attributes?.RGbloxMesh !== undefined);
      assert.equal(parts.length, preset === "swirl" ? 3 : 2);
      for (const p of parts) {
        const mesh = p.children!.find((c) => c.className === "SpecialMesh")!;
        const weld = p.children!.find((c) => c.className === "Weld")!;
        assert.equal(mesh.properties!.MeshType, "FileMesh");
        assert.equal(mesh.properties!.MeshId, recorded[p.attributes!.RGbloxMesh as "swirl" | "tornado"]);
        assert.equal(mesh.properties!.TextureId, undefined, "no texture until the swoosh sheet is recorded");
        assert.deepEqual(weld.properties!.C0, p.properties!.CFrame);
        assert.equal(weld.attributes!.Rojo_Target_Part1, p.attributes!.Rojo_Id);
        assert.equal(p.properties!.CanCollide, false);
        const m = JSON.parse(String(after.model.attributes?.RGbloxVfx));
        assert.ok(m.timeline.some((e: { type: string; target?: string }) => e.type === "spin" && e.target === p.name), `${p.name} spins`);
      }
    }
    const tornado = compileVfx({ preset: "lightning-tornado", meshes: recorded });
    assert.equal(JSON.parse(String(tornado.model.attributes?.RGbloxVfx)).loop, true);
    // The funnels turn in opposite directions.
    const spins = JSON.parse(String(tornado.model.attributes?.RGbloxVfx)).timeline.filter((e: { type: string }) => e.type === "spin");
    assert.ok(spins.some((e: { amount: number }) => e.amount > 0) && spins.some((e: { amount: number }) => e.amount < 0));
    // The swoosh sheet textures the bands once recorded; scale scales the mesh and its offset.
    const set = renderTextureSet();
    const generated = generatedTextures(recordTexture(set.manifest, "swoosh", set.files.swoosh!, "rbxassetid://47"));
    const big = compileVfx({ preset: "swirl", meshes: recorded, generated, scale: 2 });
    const low = nodes(big.model).find((n) => n.name === "BandLow")!;
    const mesh = low.children!.find((c) => c.className === "SpecialMesh")!;
    assert.equal(mesh.properties!.TextureId, "rbxassetid://47");
    assert.deepEqual((mesh.properties!.Scale as { Vector3: number[] }).Vector3, [7.2, 11.52, 7.2]);
    assert.deepEqual((low.properties!.CFrame as { CFrame: { position: number[] } }).CFrame.position, [0, -4.6, 0]);
    // A preview keeps the bands without a MeshId so they can be drawn before upload.
    const preview = compileVfx({ preset: "swirl", previewMeshes: true });
    const kept = nodes(preview.model).filter((n) => n.className === "SpecialMesh");
    assert.equal(kept.length, 3);
    assert.ok(kept.every((n) => n.properties!.MeshId === undefined));
  });

  it("previews meshes from their geometry, turned by spin and grown by a Scale tween", () => {
    const withMeshes = compileVfx({ preset: "swirl", meshes: recorded }).model;
    const without = compileVfx({ preset: "swirl" }).model;
    const a = renderVfxPreview(withMeshes, { times: [0.3], reference: false });
    const b = renderVfxPreview(without, { times: [0.3], reference: false });
    assert.ok(frameBrightness(a.png, 1, 256)[0]! > frameBrightness(b.png, 1, 256)[0]! + 2, "the bands add light");
    const notRecorded = renderVfxPreview(compileVfx({ preset: "swirl", previewMeshes: true }).model, { times: [0.3] });
    assert.ok(notRecorded.notes.some((n) => /no recorded mesh id yet/.test(n)));
    // The funnel turns between two close frames of the loop; particles are not the only change.
    const tornado = compileVfx({ preset: "lightning-tornado", meshes: recorded, emitters: ["Strike1", "Strike2", "Arcs", "Debris", "Dust", "Sparks"].map((name) => ({ name, rate: 0, enabled: false })) }).model;
    const t = renderVfxPreview(tornado, { times: [2, 2.05], ground: 0, reference: false });
    const { w, px } = decodePreview(t.png);
    let changed = 0;
    for (let y = 0; y < 248; y++) for (let x = 0; x < 256; x++) if (Math.abs(px[(y * w + x) * 4]! - px[(y * w + 262 + x) * 4]!) > 8) changed++;
    assert.ok(changed > 500, `the funnel spins: ${changed} pixels changed`);
  });

  it("vfx_build writes the OBJ meshes, records their ids and builds them in", async () => {
    const dir = copyFixture("native-basic");
    const ctx = ctxFor(dir);
    try {
      const dry = await vfxBuild(ctx, { preset: "swirl" });
      assert.match(text(dry), /"pending_meshes":\["swirl"\]/);
      const prev = await vfxBuild(ctx, { mode: "preview", preset: "swirl" });
      assert.match(text(prev), /"pending_meshes":\["swirl"\]/);
      assert.match(text(prev), /no recorded mesh id yet/);
      const wrote = await vfxBuild(ctx, { mode: "textures", write: true });
      assert.match(text(wrote), /9 meshes \(0 recorded\)/);
      const obj = readFileSync(join(dir, "assets/vfx/textures/swirl.obj"), "utf8");
      assert.equal(obj, meshObj("swirl"));
      assert.ok(existsSync(join(dir, "assets/vfx/textures/tornado.obj")));
      assert.match(text(await vfxBuild(ctx, { mode: "textures", mesh: "swirl" })), /Recording a mesh needs/);
      assert.match(text(await vfxBuild(ctx, { mode: "textures", mesh: "swirl", asset: "rbxassetid://71" })), /^Dry run: would record rbxassetid:\/\/71/);
      assert.match(text(await vfxBuild(ctx, { mode: "textures", mesh: "swirl", asset: "rbxassetid://71", write: true })), /Recorded rbxassetid:\/\/71 for assets\/vfx\/textures\/swirl\.obj; 1 preset\(s\) now build it/);
      assert.match(text(await vfxBuild(ctx, { mode: "textures", write: true })), /Unchanged: .*9 meshes \(1 recorded\)/);
      writeFileSync(join(dir, "assets/vfx/textures/tornado.obj"), "# edited\n");
      await assert.rejects(vfxBuild(ctx, { mode: "textures", mesh: "tornado", asset: "72", write: true }), /tornado\.obj does not match its manifest/);
      const built = await vfxBuild(ctx, { preset: "swirl", write: true });
      assert.doesNotMatch(text(built), /pending_meshes/);
      const model = JSON.parse(readFileSync(join(dir, "src/shared/VFX/Swirl.model.json"), "utf8")) as RojoModelNode;
      assert.equal(nodes(model).filter((n) => n.className === "SpecialMesh" && n.properties?.MeshId === "rbxassetid://71").length, 3);
      const presets = await vfxBuild(ctx, { mode: "presets" });
      assert.match(text(presets), /"emitter_types":\["particles","beam","trail","shell","mesh"\]/);
      assert.match(text(presets), /"generated_meshes":\{"swirl":\{"origin":"center"/);
    } finally {
      cleanup(dir);
    }
  });

  it("the Luau builder of a mesh system runs under Lune with its welds and meshes wired", { skip: luneBin() ? false : "lune not found" }, () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-mesh-"));
    try {
      const prelude = 'local roblox = require("@lune/roblox")\nlocal Instance, CFrame, Vector3, Vector2, Color3, NumberRange, NumberSequence, NumberSequenceKeypoint, ColorSequence, ColorSequenceKeypoint, Enum = roblox.Instance, roblox.CFrame, roblox.Vector3, roblox.Vector2, roblox.Color3, roblox.NumberRange, roblox.NumberSequence, roblox.NumberSequenceKeypoint, roblox.ColorSequence, roblox.ColorSequenceKeypoint, roblox.Enum\n';
      writeFileSync(join(dir, "Vfx.luau"), prelude + emitLuauBuilder(compileVfx({ preset: "lightning-tornado", meshes: recorded }).model, "vfx").replace(/^--!strict\n/, ""));
      writeFileSync(
        join(dir, "run.luau"),
        `local vfx = require("./Vfx")(nil)
local out = { welds = 0, meshes = {} }
for _, d in vfx:GetDescendants() do
	if d.ClassName == "Weld" and d.Part0 == vfx and d.Part1 == d.Parent then out.welds += 1 end
	if d.ClassName == "SpecialMesh" then table.insert(out.meshes, tostring(d.MeshType) .. " " .. d.MeshId) end
end
print(require("@lune/serde").encode("json", out))
`,
      );
      const r = spawnSync(luneBin()!, ["run", join(dir, "run.luau")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout.trim().split("\n").pop()!);
      assert.equal(out.welds, 2);
      assert.deepEqual(out.meshes, ["Enum.MeshType.FileMesh rbxassetid://72", "Enum.MeshType.FileMesh rbxassetid://72"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Luau runtimes", () => {
  it("runtime.ts is generated from src/luau/runtime/*.luau", () => {
    const r = spawnSync(process.execPath, [join(pkgRoot, "scripts", "gen-runtime.mjs"), "--check"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(Object.keys(LUAU_RUNTIMES).sort(), ["AnimGraph", "IKRig", "SfxPlayer", "VfxPlayer"]);
    for (const code of Object.values(LUAU_RUNTIMES)) assert.match(code, /^--!strict\n/);
  });

  it("pure runtime helpers behave under Lune", { skip: luneBin() ? false : "lune not found" }, () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-runtime-"));
    try {
      for (const [n, code] of Object.entries(LUAU_RUNTIMES)) writeFileSync(join(dir, `${n}.luau`), code);
      writeFileSync(
        join(dir, "check.luau"),
        `local V = require("./VfxPlayer")
local A = require("./AnimGraph")
local I = require("./IKRig")
local out = {}
local meta = { v = 1, loop = true, duration = 0, maxLifetime = 1, cullDistance = 400, scalability = { low = 0.4 }, timeline = {
	{ t = 0, type = "burst", target = "A" },
	{ t = 1.5, type = "flash", target = "L", every = 5 },
	{ t = 0.2, type = "shake", minQuality = "medium" },
} }
local tl = V.compileTimeline(meta, "low")
out.timeline = #tl
out.firstFrame = #V.occurrences(tl, 0, 0.016)
out.repeats = #V.occurrences(tl, 0, 12)
out.highTimeline = #V.compileTimeline(meta, "high")
out.name = V.templateName("hit-spark")
out.low = V.qualityMultiplier(meta, "low")
out.count = V.scaledCount(10, 0.4)
out.cleanup = V.cleanupTime({ v = 1, loop = false, duration = 1, maxLifetime = 0.5, cullDistance = 0, scalability = {}, timeline = {} })
local w = A.blendWeights({ { at = 0, anim = "Idle" }, { at = 8, anim = "Walk", speed = 8 }, { at = 16, anim = "Run", speed = 16 } }, 12)
out.walk, out.run = w.Walk, w.Run
out.stride = A.playbackSpeed({ at = 8, anim = "Walk", speed = 8 }, 12)
local cfg = { animations = {}, initial = "Ground", anyState = { { to = "Climb", when = { { param = "climbing", op = "==", value = true } } } }, states = { Ground = { transitions = { { to = "Fall", when = { { param = "airborne", op = "==", value = true } } } } }, Fall = {}, Climb = {}, Land = { transitions = { { to = "Ground", after = 0.3 } } } } }
out.fall = A.evaluate(cfg, "Ground", { airborne = true }, 0).to
out.climb = A.evaluate(cfg, "Ground", { climbing = true, airborne = true }, 0).to
out.wait = A.evaluate(cfg, "Land", {}, 0.1) == nil
out.land = A.evaluate(cfg, "Land", {}, 0.31).to
local m = A.parseMarkerSpec("hit-spark@RightHand; stop:weapon-trail")
out.marker = m[1].preset .. "|" .. m[1].part .. "|" .. tostring(m[2].stop) .. "|" .. m[2].preset
out.plant = { I.plantWeight(-0.1, 1.2), I.plantWeight(0.3, 1.2), I.plantWeight(2, 1.2) }
print(require("@lune/serde").encode("json", out))
`,
      );
      const r = spawnSync(luneBin()!, ["run", join(dir, "check.luau")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout.trim().split("\n").pop()!);
      assert.deepEqual(out, {
        timeline: 2,
        firstFrame: 1,
        repeats: 4,
        highTimeline: 3,
        name: "HitSpark",
        low: 0.4,
        count: 4,
        cleanup: 1.6,
        walk: 0.5,
        run: 0.5,
        stride: 1.5,
        fall: "Fall",
        climb: "Climb",
        wait: true,
        land: "Ground",
        marker: "hit-spark|RightHand|true|weapon-trail",
        plant: [1, 1, 0],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("Luau builders for VFX and animations run under Lune and wire their references", { skip: luneBin() ? false : "lune not found" }, () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-builders-"));
    try {
      const prelude = 'local roblox = require("@lune/roblox")\nlocal Instance, CFrame, Vector3, Vector2, Color3, NumberRange, NumberSequence, NumberSequenceKeypoint, ColorSequence, ColorSequenceKeypoint, Enum = roblox.Instance, roblox.CFrame, roblox.Vector3, roblox.Vector2, roblox.Color3, roblox.NumberRange, roblox.NumberSequence, roblox.NumberSequenceKeypoint, roblox.ColorSequence, roblox.ColorSequenceKeypoint, roblox.Enum\n';
      const strip = (code: string): string => prelude + code.replace(/^--!strict\n/, "");
      writeFileSync(join(dir, "Vfx.luau"), strip(emitLuauBuilder(compileVfx({ preset: "energy-beam" }).model, "vfx")));
      writeFileSync(join(dir, "Anim.luau"), strip(emitLuauBuilder(compileAnim({ generator: "sword-slash" }).model, "anim")));
      writeFileSync(
        join(dir, "run.luau"),
        `local vfx = require("./Vfx")(nil)
local beams, linked, ends = 0, 0, {}
for _, d in vfx:GetDescendants() do
	if d.ClassName == "Beam" then
		beams += 1
		if d.Attachment0 and d.Attachment1 then linked += 1 end
	end
	if d.ClassName == "Attachment" and d:GetAttribute("RGbloxEnd") == true then
		local child = d:FindFirstChildWhichIsA("ParticleEmitter")
		table.insert(ends, if child then child.Name else "beam-end")
	end
end
table.sort(ends)
local ks = require("./Anim")(nil)
local keyframes, markers = 0, 0
for _, d in ks:GetDescendants() do
	if d.ClassName == "Keyframe" then keyframes += 1 end
	if d.ClassName == "KeyframeMarker" then markers += 1 end
end
print(require("@lune/serde").encode("json", { root = vfx.ClassName, beams = beams, linked = linked, ends = ends, ks = ks.ClassName, keyframes = keyframes, markers = markers, priority = tostring(ks.Priority) }))
`,
      );
      const r = spawnSync(luneBin()!, ["run", join(dir, "run.luau")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout.trim().split("\n").pop()!);
      assert.equal(out.root, "Part");
      assert.equal(out.beams, 2);
      assert.equal(out.linked, 2);
      // VfxPlayer moves every RGbloxEnd attachment to options.to: both beam ends and the Impact sparks.
      assert.deepEqual(out.ends, ["Haze", "Impact", "Scorch", "beam-end", "beam-end"]);
      assert.equal(out.ks, "KeyframeSequence");
      assert.ok(out.keyframes >= 5);
      assert.equal(out.markers, 3);
      assert.match(out.priority, /Action/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("Luau builders of trees past Luau's 200-local limit still compile and run (animation pack, icon GUI)", { skip: luneBin() ? false : "lune not found" }, () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-big-builders-"));
    try {
      const prelude =
        'local roblox = require("@lune/roblox")\nlocal Instance, CFrame, Vector3, Vector2, Color3, UDim, UDim2, Rect, NumberRange, NumberSequence, NumberSequenceKeypoint, ColorSequence, ColorSequenceKeypoint, Enum, Font = roblox.Instance, roblox.CFrame, roblox.Vector3, roblox.Vector2, roblox.Color3, roblox.UDim, roblox.UDim2, roblox.Rect, roblox.NumberRange, roblox.NumberSequence, roblox.NumberSequenceKeypoint, roblox.ColorSequence, roblox.ColorSequenceKeypoint, roblox.Enum, roblox.Font\n';
      const count = (n: RojoModelNode): number => 1 + (n.children ?? []).reduce((sum, c) => sum + count(c), 0);
      const pack = compileAnim({ pack: "locomotion" }).model as RojoModelNode;
      const gui = compileGui({
        name: "IconSheet",
        children: [
          { kind: "button", name: "Buy", text: "Buy", icon: "cart", pos: [0.1, 0.8], size: [0.3, 0.1] },
          { kind: "toast", name: "Toast", icon: "trophy", text: "Quest complete", pos: [0.5, 0.05], size: [0.3, 0.08] },
          {
            kind: "frame",
            name: "Grid",
            size: [0.5, 0.5],
            children: ICON_NAMES.map((icon, i) => ({ kind: "icon" as const, name: `I_${icon}`, icon, pos: [(i % 8) / 8, Math.floor(i / 8) / 8] as [number, number], size: [0.12, 0.12] as [number, number] })),
          },
        ],
      }).model;
      assert.ok(count(pack) > 600 && count(gui) > 600, `${count(pack)} / ${count(gui)}`);
      writeFileSync(join(dir, "Pack.luau"), prelude + emitLuauBuilder(pack, "pack").replace(/^--!strict\n/, ""));
      writeFileSync(join(dir, "Gui.luau"), prelude + emitLuauBuilder(gui, "gui").replace(/^--!strict\n/, ""));
      writeFileSync(
        join(dir, "run.luau"),
        `local pack = require("./Pack")(nil)
local gui = require("./Gui")(nil)
local flex = 0
for _, d in gui:GetDescendants() do
	if d.ClassName == "UIFlexItem" then flex += 1 end
end
print(require("@lune/serde").encode("json", { pack = #pack:GetDescendants(), gui = #gui:GetDescendants(), flex = flex }))
`,
      );
      const r = spawnSync(luneBin()!, ["run", join(dir, "run.luau")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout.trim().split("\n").pop()!);
      assert.equal(out.pack, count(pack) - 1);
      assert.equal(out.gui, count(gui) - 1);
      assert.equal(out.flex, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("styled GUI builders run under Lune with their shadows, strokes and gradients", { skip: luneBin() ? false : "lune not found" }, () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-styled-builders-"));
    try {
      const prelude =
        'local roblox = require("@lune/roblox")\nlocal Instance, CFrame, Vector3, Vector2, Color3, UDim, UDim2, Rect, NumberRange, NumberSequence, NumberSequenceKeypoint, ColorSequence, ColorSequenceKeypoint, Enum, Font = roblox.Instance, roblox.CFrame, roblox.Vector3, roblox.Vector2, roblox.Color3, roblox.UDim, roblox.UDim2, roblox.Rect, roblox.NumberRange, roblox.NumberSequence, roblox.NumberSequenceKeypoint, roblox.ColorSequence, roblox.ColorSequenceKeypoint, roblox.Enum, roblox.Font\n';
      const tally = (n: RojoModelNode, acc: Record<string, number> = {}): Record<string, number> => {
        acc[n.className ?? ""] = (acc[n.className ?? ""] ?? 0) + 1;
        for (const c of n.children ?? []) tally(c, acc);
        return acc;
      };
      const expected: Record<string, Record<string, number>> = {};
      for (const style of GUI_STYLES) {
        const model = compileGui(styleSheet(style)).model;
        expected[style] = tally(model);
        writeFileSync(join(dir, `${style}.luau`), prelude + emitLuauBuilder(model, "gui").replace(/^--!strict\n/, ""));
      }
      writeFileSync(
        join(dir, "run.luau"),
        `local out = {}
for _, style in { ${GUI_STYLES.map((s) => `"${s}"`).join(", ")} } do
	local gui = require("./" .. style)(nil)
	local n = { all = #gui:GetDescendants(), shadow = 0, stroke = 0, gradient = 0 }
	for _, d in gui:GetDescendants() do
		if d.ClassName == "UIShadow" then n.shadow += 1 end
		if d.ClassName == "UIStroke" then n.stroke += 1 end
		if d.ClassName == "UIGradient" then n.gradient += 1 end
	end
	out[style] = n
end
print(require("@lune/serde").encode("json", out))
`,
      );
      const r = spawnSync(luneBin()!, ["run", join(dir, "run.luau")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout.trim().split("\n").pop()!) as Record<string, { all: number; shadow: number; stroke: number; gradient: number }>;
      for (const style of GUI_STYLES) {
        const e = expected[style]!;
        const total = Object.values(e).reduce((a, b) => a + b, 0);
        assert.deepEqual(out[style], { all: total - 1, shadow: e.UIShadow ?? 0, stroke: e.UIStroke ?? 0, gradient: e.UIGradient ?? 0 }, style);
      }
      assert.ok(out.chunky!.shadow > 0 && out.flat!.shadow === 0, "chunky casts shadows, flat does not");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runtimes and generated scripts type-check under --!strict, pass selene and are StyLua-formatted", { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-runtime-lint-"));
    try {
      for (const f of [".luaurc", "stylua.toml", "selene.toml"]) copyFileSync(join(templatesDir, f), join(dir, f));
      const files: string[] = [];
      const put = (name: string, code: string): void => {
        writeFileSync(join(dir, name), code);
        files.push(name);
      };
      for (const [n, code] of Object.entries(LUAU_RUNTIMES)) put(`${n}.luau`, code);
      const g = compileAnimGraph({ name: "Hero", packs: ["brawler", "sword-fighter", "emotes"], actions: ["slap"] }, PATHS);
      put("HeroAnimConfig.luau", g.configLuau);
      put("HeroAnimate.client.luau", g.driverLuau);
      put("HeroIK.client.luau", compileIkDriver({ name: "Hero" }, PATHS.runtime).driverLuau);
      put("FeetIK.client.luau", compileIkDriver({ name: "Feet", lookAt: "none" }, PATHS.runtime).driverLuau);
      put("VfxBuilder.luau", emitLuauBuilder(compileVfx({ preset: "lightning-strike" }).model, "vfx"));
      put("AnimBuilder.luau", emitLuauBuilder(compileAnim({ generator: "combo-3" }).model, "anim"));
      put("PackBuilder.luau", emitLuauBuilder(compileAnim({ pack: "locomotion" }).model, "pack"));
      for (const style of GUI_STYLES) put(`Gui_${style}Builder.luau`, emitLuauBuilder(compileGui(styleSheet(style)).model, "gui"));
      const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", ...files], { cwd: dir });
      const problems = (r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l));
      assert.deepEqual(problems, []);
      if (which("stylua")) {
        const scripts = files.filter((f) => !/Builder\.luau$/.test(f));
        const s = await run(which("stylua")!, ["--check", ...scripts], { cwd: dir });
        assert.equal(s.code, 0, s.stdout);
      }
      if (which("selene")) {
        copyFileSync(join(fixtures, "selene-std", "roblox.yml"), join(dir, "roblox.yml"));
        const std = readFileSync(join(dir, "roblox.yml"), "utf8");
        const extra = ["Color3", "TweenInfo", "CFrame", "Vector3", "NumberSequence", "NumberSequenceKeypoint", "ColorSequence", "ColorSequenceKeypoint", "NumberRange", "UserSettings", "warn", "typeof", "RaycastParams"].map((g) => `  ${g}:\n    any: true\n`).join("");
        writeFileSync(join(dir, "roblox.yml"), std.replace("globals:\n", `globals:\n${extra}`));
        const runtimes = Object.keys(LUAU_RUNTIMES).map((n) => `${n}.luau`);
        const s = await run(which("selene")!, ["--display-style=quiet", ...runtimes, "HeroAnimate.client.luau", "HeroIK.client.luau"], { cwd: dir });
        assert.equal(s.code, 0, s.stdout + s.stderr);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("rojo build of every builder output", () => {
  it("builds all anim packs, VFX presets, aura variants, 3D templates, GUI kits and world biomes", { skip: which("rojo") ? false : "rojo not on PATH" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-rojo-all-"));
    try {
      const src = join(dir, "src");
      mkdirSync(src);
      const put = (name: string, model: RojoModelNode): void => writeFileSync(join(src, `${name}.model.json`), JSON.stringify(model));
      for (const pack of ANIM_PACK_NAMES) put(`Anim_${pack}`, compileAnim({ pack }).model);
      put("Anim_R6", compileAnim({ pack: "brawler", rig: "R6", name: "R6Brawler" }).model);
      for (const preset of VFX_PRESET_NAMES) put(`Vfx_${preset}`, compileVfx({ preset }).model);
      for (const variant of Object.keys(AURA_VARIANTS)) put(`Aura_${variant}`, compileVfx({ preset: "mutation-aura", variant }).model);
      for (const template of MODEL3D_TEMPLATES) put(`Model_${template}`, compileModel3d({ template, name: template.replace(/-/g, "") }).model);
      for (const template of GUI_TEMPLATES) put(`Gui_${template}`, compileGui({ template }).model);
      for (const style of GUI_STYLES) put(`Gui_style_${style}`, compileGui(styleSheet(style)).model);
      for (const theme of Object.keys(GUI_THEMES)) put(`Gui_theme_${theme}`, compileGui({ template: "shop", theme }).model);
      put("Gui_palette_from", compileGui({ template: "hud", theme: { base: "cartoon", palette_from: ["#E0763C", "#2C8C7A"] } }).model);
      const iconSheet = {
        name: "IconSheet",
        children: [
          { kind: "button" as const, name: "Buy", text: "Buy", icon: "cart", pos: [0.1, 0.8] as [number, number], size: [0.3, 0.1] as [number, number] },
          { kind: "toast" as const, name: "Toast", icon: "trophy", text: "Quest complete", size: [0.3, 0.08] as [number, number] },
          { kind: "bar" as const, name: "Health", icon: "heart", size: [0.3, 0.05] as [number, number] },
          ...ICON_NAMES.map((icon) => ({ kind: "icon" as const, name: `I_${icon}`, icon, size: [0.05, 0.05] as [number, number] })),
        ],
      };
      put("Gui_icons_native", compileGui(iconSheet).model);
      const atlas = renderIconAtlas({ icons: ICON_NAMES.slice(0, 20) });
      put("Gui_icons_atlas", compileGui(iconSheet, { atlas: { ...atlas.manifest, image: "rbxassetid://1" } }).model);
      for (const biome of WORLD_BIOMES) put(`World_${biome}`, compileWorld({ biome }).model);
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "All", tree: { $path: "src" } }));
      const r = await run(which("rojo")!, ["build", "default.project.json", "-o", "out.rbxm"], { cwd: dir });
      assert.equal(r.code, 0, r.stderr + r.stdout);
      assert.ok(existsSync(join(dir, "out.rbxm")));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
