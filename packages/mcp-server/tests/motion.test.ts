import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
import { analyzeVfx, AURA_VARIANTS, compileVfx, compileVfxBundle, VFX_PRESET_NAMES } from "../src/core/vfx.ts";
import { LUAU_RUNTIMES } from "../src/luau/runtime.ts";
import { animBuild, vfxBuild } from "../src/tools/motion.ts";
import type { ToolContext } from "../src/tools/context.ts";
import { run, which } from "../src/util/exec.ts";
import { cleanup, copyFixture, fixtures, luneBin, pkgRoot } from "./helpers.ts";

const templatesDir = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "init", "templates");
const PATHS = { runtime: ["ReplicatedStorage", "Shared", "RGblox"], animations: ["ReplicatedStorage", "Shared", "Animations"] };

function codes(issues: Array<{ code: string }>): string[] {
  return [...new Set(issues.map((i) => i.code))].sort();
}

function text(r: { content: Array<{ text: string }> }): string {
  return r.content[0]!.text;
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
      ["keyframe-bloat", { name: "Dense", keyframes: Array.from({ length: 300 }, (_, i) => ({ t: i / 100, poses: { head: { rot: [Math.sin(i / 10) * 10, 0, 0] as [number, number, number] } } })) }],
    ];
    for (const [code, spec] of cases) {
      const res = compileClip({ rig: "R15", ...spec });
      assert.ok(codes(res.qa.issues).includes(code), `${code}: got ${codes(res.qa.issues).join(",")}`);
    }
    assert.equal(analyzeAnimation({ name: "Empty", className: "KeyframeSequence" }).issues[0]!.code, "too-few-keyframes");
  });

  it("emits graph configs, drivers and IK drivers that name every clip they need", () => {
    const g = compileAnimGraph({ name: "Hero", packs: ["brawler", "sword-fighter"], actions: ["slap", "wave"] }, PATHS);
    assert.deepEqual(Object.keys(g.config.states as object).sort(), ["Climb", "Fall", "Ground", "Jump", "Land"]);
    for (const clip of ["Idle", "Walk", "Run", "Punch", "Combo3", "SwordSlash", "Slap", "Wave"]) assert.ok(g.clipsNeeded.includes(clip), clip);
    assert.equal(g.markers.Hit, "slap-impact@RightHand");
    assert.equal(g.markers.TrailOff, "stop:weapon-trail");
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
    assert.equal(VFX_PRESET_NAMES.length, 36);
    assert.equal(Object.keys(AURA_VARIANTS).length, 14);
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

  it("applies palette, scale and intensity overrides", () => {
    const base = compileVfx({ preset: "campfire" });
    const big = compileVfx({ preset: "campfire", scale: 2, intensity: 2, palette: { primary: "#00ff00" } });
    const rate = (n: RojoModelNode): number => Number((n.children ?? []).flatMap((c) => [c, ...(c.children ?? [])]).find((c) => c.name === "Flames")?.properties?.Rate);
    assert.equal(rate(big.model), rate(base.model) * 2);
    assert.deepEqual((big.model.properties?.Size as { Vector3: number[] }).Vector3, [3.2, 0.8, 3.2]);
    assert.throws(() => compileVfx({ preset: "hit-spark", variant: "gold" }), /variant applies to preset mutation-aura only/);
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

describe("motion tools", () => {
  it("anim_build: presets, dry run, write, inspect, graph and ik with runtimes", async () => {
    const dir = copyFixture("native-basic");
    const ctx = ctxFor(dir);
    try {
      assert.match(text(await animBuild(ctx, { mode: "presets" })), /37 generators, 9 packs, 3 styles, 13 QA rules/);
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
      assert.match(text(await vfxBuild(ctx, { mode: "presets" })), /36 presets, 14 aura variants, 10 timeline events, 15 QA rules/);
      const dry = await vfxBuild(ctx, { preset: "mutation-aura", variant: "rainbow" });
      assert.match(text(dry), /Dry run VFX MutationAuraRainbow \(model\.json\): 1 system\(s\), lowest QA 100\/100/);
      const luau = await vfxBuild(ctx, { preset: "slash-arc", format: "luau" });
      assert.match(text(luau), /--!strict/);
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
local beams, linked = 0, 0
for _, d in vfx:GetDescendants() do
	if d.ClassName == "Beam" then
		beams += 1
		if d.Attachment0 and d.Attachment1 then linked += 1 end
	end
end
local ks = require("./Anim")(nil)
local keyframes, markers = 0, 0
for _, d in ks:GetDescendants() do
	if d.ClassName == "Keyframe" then keyframes += 1 end
	if d.ClassName == "KeyframeMarker" then markers += 1 end
end
print(require("@lune/serde").encode("json", { root = vfx.ClassName, beams = beams, linked = linked, ks = ks.ClassName, keyframes = keyframes, markers = markers, priority = tostring(ks.Priority) }))
`,
      );
      const r = spawnSync(luneBin()!, ["run", join(dir, "run.luau")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout.trim().split("\n").pop()!);
      assert.equal(out.root, "Part");
      assert.equal(out.beams, 2);
      assert.equal(out.linked, 2);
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
