import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HIFI_FORMAT, hifiGeometry, hifiLayout, renderHifiAsset, type HifiAssetName, type MeshAssetEntry } from "../src/core/hifi-assets.ts";
import { compileModel3d, type BlueprintNode, type RojoModelNode } from "../src/core/model3d.ts";

// AETHERFORGE Batch D (ADR-055): the AF-PRP-01E/01C/01B props and the AF-WPN-01 greatsword against their briefs.
const rendered = new Map<string, MeshAssetEntry>();
const entry = (name: HifiAssetName): MeshAssetEntry => {
  let e = rendered.get(name);
  if (!e) rendered.set(name, (e = renderHifiAsset(name, { mapSize: 128, preview: 32 }).entry));
  return e;
};
const near = (a: number, b: number, tol: number, what: string): void => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
/** QA at a 128 px test map: every rule but texel density (which refers to the design map size) must stay silent. */
const cleanQa = (e: MeshAssetEntry): void => {
  assert.equal(e.qa.issues.filter((i) => i.code !== "mesh-texel-density").length, 0, JSON.stringify(e.qa.issues));
};
/** The asset's layout compiled with every file recorded under made-up ids: its MeshParts and its mesh QA codes. */
function compiled(name: HifiAssetName): RojoModelNode[] & { codes: string[] } {
  const e = structuredClone(entry(name));
  let id = 500;
  for (const p of Object.values(e.parts)) {
    p.texelDensity = (p.texelDensity * e.nominalMapSize) / e.mapSize;
    p.id = `rbxassetid://${id++}`;
    p.recordedSha = p.sha256;
  }
  for (const m of Object.values(e.maps)) if (m) m.id = `rbxassetid://${id++}`;
  const l = hifiLayout(name);
  const r = compileModel3d({ name: l.name, parts: l.nodes as BlueprintNode[] }, { meshes: { format: HIFI_FORMAT, assets: { [name]: e } } });
  const all = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(all)];
  return Object.assign(all(r.model).filter((n) => n.className === "MeshPart"), { codes: r.qa.issues.map((i) => i.code) });
}
const light = (part: RojoModelNode): Record<string, unknown> | undefined => part.children?.find((c) => c.className === "PointLight")?.properties;

describe("AETHERFORGE Batch D props and greatsword (ADR-055)", () => {
  it("AF-PRP-01E weapon pedestal: one MeshPart of the brief's size with a saddle socket for the greatsword", () => {
    const e = entry("af-weapon-pedestal");
    cleanQa(e);
    assert.deepEqual(Object.keys(e.parts), ["pedestal"]);
    const p = e.parts.pedestal!;
    assert.ok(p.triangles <= 2200, `${p.triangles}`);
    assert.deepEqual([p.pivot, p.collision, p.decorative], ["base-center", "Box", false]);
    near(p.bounds.min[1], 0, 1e-6, "base on y = 0");
    // 5.0 W x 3.6 H x 3.0 D studs; trim and conduits stand a little proud.
    near(p.size[0], 5, 0.15, "width");
    near(p.size[1], 3.6, 0.1, "height");
    near(p.size[2], 3, 0.15, "depth");
    // The socket: no surface over the centre line above the saddle floor (y 3.0), horns rising half a stud higher on
    // either side, and a slot wider than the greatsword's blade and grip.
    const v = hifiGeometry("af-weapon-pedestal")[0]!.mesh.pos;
    const centre = v.filter(([x]) => Math.abs(x) <= 0.25).map(([, y]) => y);
    near(Math.max(...centre), 3.02, 1e-6, "saddle floor (its gold liner)");
    for (const side of [-1, 1]) assert.ok(Math.max(...v.filter(([x]) => x * side > 0.8).map(([, y]) => y)) >= 3.5, "horn");
    const slot = Math.min(...v.filter(([, y]) => Math.abs(y - 3) < 1e-6).map(([x]) => Math.abs(x)).filter((x) => x > 0.2)) * 2;
    assert.ok(slot >= 0.5 && entry("af-aetherfang").parts.blade!.size[0] < slot, `slot ${slot}`);
  });

  it("AF-PRP-01C crystal cradle: a collidable silver cradle, a decorative crystal cluster and an 8-stud cyan light", () => {
    const e = entry("af-crystal-cradle");
    cleanQa(e);
    const { cradle, crystals } = e.parts;
    assert.ok(cradle!.triangles <= 1400 && crystals!.triangles <= 1200, `${cradle!.triangles} / ${crystals!.triangles}`);
    assert.deepEqual([cradle!.pivot, cradle!.collision, cradle!.decorative], ["base-center", "Hull", false]);
    assert.deepEqual([crystals!.collision, crystals!.decorative], ["Hull", true]);
    near(cradle!.bounds.min[1], 0, 1e-6, "base on y = 0");
    // 3.5 W x 4.8 H x 3.5 D: the cluster leans outward but stays inside the cradle's footprint.
    const at = hifiLayout("af-crystal-cradle").nodes.find((n) => n.name === "Crystals")!;
    near(at.pos![1] + crystals!.bounds.max[1], 4.8, 0.1, "height");
    for (const axis of [0, 2]) {
      assert.ok(cradle!.size[axis]! <= 3.5 && cradle!.size[axis]! >= 3.3, `cradle ${axis} ${cradle!.size[axis]}`);
      assert.ok(Math.max(-crystals!.bounds.min[axis]!, crystals!.bounds.max[axis]!) <= 1.75, `crystals ${axis}`);
    }
    // The lean is outward in every direction (each crystal tilted away from the centre, not all one way).
    near(crystals!.bounds.min[0] + crystals!.bounds.max[0], 0, 0.4, "x balance");
    near(crystals!.bounds.min[2] + crystals!.bounds.max[2], 0, 0.4, "z balance");
    // The claws curl over the crystals and turn sideways as they climb: near their tips (the only cradle geometry
    // above y 1.9) every point is turned off the claw's own diagonal, so they read as hooks from above, not plates.
    const tips = hifiGeometry("af-crystal-cradle")[0]!.mesh.pos.filter((p) => p[1] > 1.9);
    assert.ok(tips.length > 0);
    for (const [px, , pz] of tips) {
      // Signed offset from the nearest diagonal (45 + 90k degrees), in [-45, 45).
      const off = (((((Math.atan2(-pz, px) * 180) / Math.PI) % 90) + 90) % 90) - 45;
      assert.ok(Math.abs(off) > 3 && Math.abs(off) < 30, `claw tip at ${off.toFixed(1)} degrees off its diagonal`);
    }
    const [c, x] = compiled("af-crystal-cradle");
    assert.equal(c!.properties!.CanCollide, true);
    assert.deepEqual([x!.properties!.CanCollide, x!.properties!.CanQuery], [false, false]);
    assert.equal(light(x!)!.Range, 8);
  });

  it("AF-PRP-01B astrolabe relic: three decorative rings on one centre, one per plane, each within 800 triangles", () => {
    const e = entry("af-astrolabe-relic");
    cleanQa(e);
    assert.deepEqual(Object.keys(e.parts), ["outer", "middle", "inner"]);
    const thin: number[] = [];
    for (const p of Object.values(e.parts)) {
      assert.ok(p!.triangles <= 800, `${p!.triangles}`);
      assert.deepEqual([p!.pivot, p!.decorative, p!.collision], ["center", true, "Box"]);
      // Pivoted on the sphere centre, so a client gimbal can spin each ring in place.
      for (let a = 0; a < 3; a++) near(p!.bounds.min[a]! + p!.bounds.max[a]!, 0, 0.1, `centre ${a}`);
      assert.ok(Math.max(...p!.size) <= 2.7, `size ${p!.size}`);
      thin.push(p!.size.indexOf(Math.min(...p!.size)));
    }
    assert.deepEqual(thin, [1, 2, 0], "equatorial, upright XY and upright YZ rings");
    const nodes = hifiLayout("af-astrolabe-relic").nodes;
    assert.ok(nodes.every((n) => JSON.stringify(n.pos) === JSON.stringify(nodes[0]!.pos)), "one shared centre");
    const parts = compiled("af-astrolabe-relic");
    assert.ok(parts.every((p) => p.properties!.CanCollide === false && p.properties!.CanQuery === false));
    assert.equal(light(parts[2]!)!.Range, 6);
  });

  it("AF-WPN-01 Aetherfang: 7.2 studs from pommel to tip, a 1.9 guard, a thin blade, grip pivot and the split budget", () => {
    const e = entry("af-aetherfang");
    cleanQa(e);
    assert.equal(e.class, "hero");
    // The brief's 2K atlas at twice the hero density (its 256 px/stud needs mirrored UVs, ADR-055).
    assert.deepEqual([e.nominalMapSize, e.texelTarget], [2048, 204.8]);
    assert.ok(e.maps.emissive, "sapphire veins and core glow");
    const { blade, hilt, core } = e.parts;
    assert.ok(blade!.triangles <= 4800 && hilt!.triangles <= 4600 && core!.triangles <= 1400);
    assert.ok(blade!.triangles + hilt!.triangles + core!.triangles <= 10800);
    for (const p of [blade, hilt, core]) assert.deepEqual([p!.pivot, p!.decorative, p!.collision], ["grip", true, "Box"]);
    // Sword space: the origin is the grip pivot, +Y runs up the blade.
    near(hilt!.bounds.min[1], -1.55, 0.02, "pommel");
    near(blade!.bounds.max[1], 5.65, 0.02, "tip");
    near(hilt!.size[2], 1.9, 0.05, "guard width");
    assert.ok(blade!.size[0] >= 0.22 && blade!.size[0] <= 0.25, `blade thickness ${blade!.size[0]}`);
    // A bevelled section, not stacked slabs: at its widest the blade is a thin edge (0.04), not its full thickness.
    const widest = hifiGeometry("af-aetherfang")[0]!.mesh.pos.filter((p) => Math.abs(p[2]) > 0.555);
    assert.ok(widest.length > 0 && widest.every((p) => Math.abs(p[0]) <= 0.02 + 1e-9), "the cutting edge tapers to 0.04");
    assert.ok(blade!.size[2] < hilt!.size[2], "the guard overhangs the blade");
    // The orbital rings stand in more than one plane: they reach well out across the blade's thickness axis too.
    assert.ok(hilt!.size[0] > 1.2, `ring spread ${hilt!.size[0]}`);
    // The origin sits in the upper third of the leather grip (between the ferrules at y -1.0 and 0.5).
    const grip = hifiGeometry("af-aetherfang")[1]!.mesh.pos.filter(([x, y, z]) => Math.hypot(x, z) <= 0.131 && y > -1 && y < 0.5).map(([, y]) => y);
    const [lo, hi] = [Math.min(...grip), Math.max(...grip)];
    assert.ok(0 >= lo + ((hi - lo) * 2) / 3 - 0.05 && 0 <= hi, `grip ${lo}..${hi}`);
    const parts = compiled("af-aetherfang");
    assert.ok(parts.every((p) => p.properties!.CanCollide === false));
    // model_build checks density against the asset's own target, not the hero class's 102.4.
    assert.ok(!parts.codes.includes("mesh-texel-density"), parts.codes.join());
    assert.equal(light(parts[2]!)!.Range, 6);
  });
});
