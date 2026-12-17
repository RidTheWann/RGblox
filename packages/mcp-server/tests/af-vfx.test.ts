import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anglesXYZ, compileClip } from "../src/core/anim.ts";
import { compileAnimGraph } from "../src/core/anim-build.ts";
import { generateClip } from "../src/core/anim-generators.ts";
import type { RojoModelNode } from "../src/core/model3d.ts";
import { compileVfx, VFX_PRESETS } from "../src/core/vfx.ts";
import { GEN_MESHES, genMesh, meshBounds } from "../src/core/vfx-meshes.ts";

// AETHERFORGE Batch B (ADR-052): the AF-VFX-01 sword sweep and its blade contact, and the AF-VFX-02 ultimate impact.
const PATHS = { runtime: ["ReplicatedStorage", "Shared", "RGblox"], animations: ["ReplicatedStorage", "Shared", "Animations"] };
const nodes = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
type M = number[][];
const mul = (a: M, b: M): M => a.map((r) => [0, 1, 2].map((j) => r[0]! * b[0]![j]! + r[1]! * b[1]![j]! + r[2]! * b[2]![j]!));

/** Blade direction (yaw: + is left of facing; pitch) along RightGripAttachment's +Y, the R15 grip turned -90 about X. */
function bladeAt(poses: Record<string, { rot?: number[] }>): { yaw: number; pitch: number } {
  const r = (j: string): M => anglesXYZ((poses[j]?.rot ?? [0, 0, 0]) as [number, number, number]);
  let m = ["root", "chest", "upperArm.R", "lowerArm.R", "hand.R"].reduce<M>((acc, j) => mul(acc, r(j)), anglesXYZ([0, 0, 0]));
  m = mul(m, anglesXYZ([-90, 0, 0]));
  const b = [m[0]![1]!, m[1]![1]!, m[2]![1]!];
  return { yaw: (Math.atan2(-b[0]!, -b[2]!) * 180) / Math.PI, pitch: (Math.asin(b[1]!) * 180) / Math.PI };
}

describe("AF-VFX-01 sword sweep (ADR-052)", () => {
  it("follows the Kinetic Arc timing and grades A in every style", () => {
    const clip = generateClip("sword-sweep");
    assert.deepEqual(clip.keyframes.map((k) => k.t), [0, 0.14, 0.2, 0.24, 0.3, 0.55, 0.95]);
    assert.deepEqual(clip.markers, [{ t: 0.14, name: "TrailOn" }, { t: 0.24, name: "Hit" }, { t: 0.3, name: "TrailOff" }]);
    for (const style of ["smooth", "snappy", "weighty"] as const) assert.equal(compileClip(generateClip("sword-sweep", { style })).qa.grade, "A", style);
  });

  it("sweeps the blade horizontally one way, from the front-left to the far right, never thrusting", () => {
    const clip = generateClip("sword-sweep");
    let poses: Record<string, { rot?: number[] }> = {};
    const blade = clip.keyframes.map((k) => (poses = { ...poses, ...k.poses }) && bladeAt(poses));
    // Release (0.14), main sweep (0.2), contact (0.24), follow-through (0.3): within 10 degrees of level and turning right.
    const swing = blade.slice(1, 5);
    for (const b of swing) assert.ok(Math.abs(b.pitch) < 10, `blade pitch ${b.pitch}`);
    for (let i = 1; i < swing.length; i++) assert.ok(swing[i]!.yaw < swing[i - 1]!.yaw, "yaw keeps decreasing");
    assert.ok(swing[0]!.yaw > 30 && swing[0]!.yaw < 60, `release at ${swing[0]!.yaw}`);
    assert.ok(swing[2]!.yaw < -110 && swing[2]!.yaw > -150, `contact at ${swing[2]!.yaw}`);
  });

  it("plays the contact on the blade, not the fist, and the aether trail on the grip", () => {
    const sweep = compileAnimGraph({ name: "Knight", locomotion: false, actions: ["sword-sweep"] }, PATHS);
    assert.equal(sweep.markers.Hit, "blade-hit@RightGripAttachment");
    assert.equal(sweep.markers.TrailOn, "weapon-trail-aether@RightGripAttachment");
    assert.equal(sweep.markers.TrailOff, "stop:weapon-trail-aether");
    // The old slash had its hit spark at the hand, about 3 studs behind the blade's contact (ADR-050).
    const slash = compileAnimGraph({ name: "Old", rig: "R6", locomotion: false, actions: ["sword-slash"] }, PATHS);
    assert.equal(slash.markers.Hit, "blade-hit@RightGripAttachment");
    assert.equal(slash.markers.TrailOn, "weapon-trail@RightGripAttachment");
    const punch = compileAnimGraph({ name: "Boxer", locomotion: false, actions: ["punch", "sword-slash"] }, PATHS);
    assert.equal(punch.markers.Hit, "hit-spark@RightHand", "a fist still hits at the fist");
  });

  it("blade-hit puts every layer on the blade (the grip's +Y) and grades A", () => {
    const res = compileVfx({ preset: "blade-hit" });
    assert.equal(res.qa.grade, "A", JSON.stringify(res.qa.issues));
    for (const e of VFX_PRESETS["blade-hit"].emitters) assert.ok((e.offset?.[1] ?? 0) >= 2, `${e.name} sits on the blade`);
    const atts = nodes(res.model).filter((n) => n.className === "Attachment");
    assert.ok(atts.length >= 8);
    assert.ok(res.qa.peakByQuality.low < res.qa.peakByQuality.high);
  });

  it("weapon-trail aether adds a wake and recolours, leaving the reviewed trail as it was", () => {
    const base = compileVfx({ preset: "weapon-trail" });
    const aether = compileVfx({ preset: "weapon-trail", variant: "aether" });
    assert.equal(aether.name, "WeaponTrailAether");
    assert.equal(aether.qa.grade, "A");
    const trails = (r: typeof base): string[] => nodes(r.model).filter((n) => n.className === "Trail").map((n) => n.name!).sort();
    assert.deepEqual(trails(base), ["Blade", "Edge", "Glow"]);
    assert.deepEqual(trails(aether), ["Blade", "Edge", "Glow", "Wake"]);
    assert.equal(VFX_PRESETS["weapon-trail"].palette.primary, "#9fe8ff");
  });
});

describe("AF-VFX-02 ultimate impact (ADR-052)", () => {
  const def = VFX_PRESETS["ultimate-impact"];
  const at = (target: string): number[] => (def.timeline ?? []).filter((e) => e.target === target && e.type === "burst").map((e) => e.t);

  it("grades A inside the emitter, particle and light budgets", () => {
    const res = compileVfx({ preset: "ultimate-impact" });
    assert.equal(res.qa.grade, "A", JSON.stringify(res.qa.issues));
    assert.ok(res.qa.emitterCount <= 10, `${res.qa.emitterCount} emitters`);
    assert.ok(res.qa.estimatedPeakParticles <= 400);
    const light = def.lights![0]!;
    assert.deepEqual([light.range, light.shadows], [36, false]);
    assert.ok((def.timeline ?? []).some((e) => e.type === "flash" && e.t === 0.35 && e.brightness === 4 && e.duration === 0.45));
  });

  it("keeps the marker beats: charge 0, impact 0.35, shockwave peak 0.42, dissipate 0.8", () => {
    assert.deepEqual(at("Core"), [0.35]);
    assert.deepEqual(at("Cracks"), [0.35]);
    for (const layer of ["Ring", "Basalt", "Crystals", "Sparks"]) assert.equal(at(layer)[0], 0.42, layer);
    for (const layer of ["Smoke", "Embers"]) assert.equal(at(layer)[0], 0.8, layer);
    assert.ok((def.timeline ?? []).some((e) => e.type === "shake" && e.t === 0.35));
    assert.ok((def.timeline ?? []).some((e) => e.type === "disable" && e.target === "Inflow" && e.t === 0.35));
    // The crater holds its 3.5 s inside the system's life, so cleanup never cuts it off.
    const cracks = def.emitters.find((e) => e.name === "Cracks")!;
    assert.ok(0.35 + cracks.lifetime![1] <= def.duration);
  });

  it("on the low tier halves the debris and smoke but keeps the core, primary ring and crater", () => {
    const low = def.scalability!.low!;
    assert.equal(low, 0.5);
    for (const name of ["Core", "Ring", "Cracks"]) {
      const e = def.emitters.find((x) => x.name === name)!;
      assert.ok(Math.max(1, Math.floor((e.burst ?? 0) * low + 0.5)) >= (name === "Cracks" ? 4 : 1), name);
    }
  });

  it("builds the dome as a 480-triangle hemisphere on the ground", () => {
    const m = genMesh("dome");
    assert.equal(m.triangles.length, 480);
    assert.equal(GEN_MESHES.dome.origin, "bottom");
    const b = meshBounds(m);
    assert.ok(Math.abs(b.min[1]) < 1e-9 && Math.abs(b.max[1] - 0.5) < 1e-9);
    const res = compileVfx({ preset: "ultimate-impact", meshes: { dome: "rbxassetid://41", "shock-ring": "rbxassetid://42" } });
    assert.ok(nodes(res.model).some((n) => n.name === "Dome"), "the dome is built once its mesh id is recorded");
  });
});
