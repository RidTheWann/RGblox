import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AF_MATERIAL_IDS, AF_MATERIALS, afMaterial } from "../src/core/af-materials.ts";
import { HIFI_FORMAT, hifiLayout, recordHifi, renderHifiAsset, type HifiManifest } from "../src/core/hifi-assets.ts";
import { checkMaps, hashInt, readPng, type SampleCtx, type V3 } from "../src/core/hifi-mesh.ts";
import { encodePng, encodePngGray } from "../src/core/raster.ts";

const codes = (issues: Array<{ code: string }>): string[] => issues.map((i) => i.code);
/** Deterministic samples over every face direction, edge distance and position a primitive can hand the baker. */
function samples(mat: string, n = 3000): SampleCtx[] {
  const normals: V3[] = [[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0.6, 0.8, 0]];
  return Array.from({ length: n }, (_, i) => ({
    mat,
    p: [hashInt(i, 1) * 6 - 3, hashInt(i, 2) * 4, hashInt(i, 3) * 6 - 3] as V3,
    n: normals[i % normals.length]!,
    edge: hashInt(i, 4) < 0.3 ? hashInt(i, 5) * 0.05 : hashInt(i, 6) * 0.6,
    grain: i % 2 ? [1, 0, 0] : [0, 1, 0],
    seed: hashInt(i, 7),
  }));
}
const luma = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe("AF-MAT-01 material library (ADR-051)", () => {
  it("carries the AETHERFORGE spec values exactly", () => {
    assert.deepEqual([...AF_MATERIAL_IDS], ["M01", "M02", "M03", "M04", "M05", "M06", "M07", "M08", "M09", "M10", "M11", "M12"]);
    const brief: Record<string, [string, string, [number, number], [number, number]]> = {
      M01: ["Forged Obsidian Metal", "#12151B", [0.55, 0.75], [0.34, 0.62]],
      M02: ["Brushed Titanium", "#9EA4AC", [0.92, 0.98], [0.24, 0.36]],
      M03: ["Polished Champagne Gold", "#D4B26F", [0.95, 1], [0.18, 0.3]],
      M04: ["Ancient Bronze", "#7E6346", [0.15, 0.85], [0.32, 0.78]],
      M05: ["Black Ceramic", "#14181F", [0, 0], [0.1, 0.22]],
      M06: ["Dragon Scales", "#1F242C", [0, 0.08], [0.42, 0.82]],
      M07: ["Magical Sapphire Crystal", "#10254C", [0, 0], [0.06, 0.16]],
      M08: ["Weathered Basalt Stone", "#2B2F36", [0, 0], [0.74, 0.92]],
      M09: ["Enchanted Wood", "#2B211B", [0, 0], [0.56, 0.74]],
      M10: ["Frosted Glass", "#AEB8C2", [0, 0], [0.08, 0.52]],
      M11: ["Energy-Infused Metal", "#181D24", [0, 0.85], [0.28, 0.44]],
      M12: ["Premium Leather", "#231D19", [0, 0.2], [0.64, 0.84]],
    };
    for (const id of AF_MATERIAL_IDS) {
      const s = AF_MATERIALS[id];
      assert.deepEqual([s.name, s.base, s.metal, s.rough], brief[id], id);
    }
    assert.deepEqual(AF_MATERIALS.M11.accents, { trim: "#D4B26F", core: "#00F0FF", coreAlt: "#8B2EF5" });
    assert.deepEqual(AF_MATERIAL_IDS.filter((id) => AF_MATERIALS[id].emissive), ["M07", "M09", "M11"]);
  });

  it("bakes every texel inside its material's metallic and roughness ranges, with emission only where specified", () => {
    for (const id of AF_MATERIAL_IDS) {
      const spec = AF_MATERIALS[id];
      let lit = 0;
      const rough: number[] = [];
      for (const c of samples(id)) {
        const s = afMaterial(c);
        assert.ok(s.metalness >= spec.metal[0] - 1e-9 && s.metalness <= spec.metal[1] + 1e-9, `${id} metal ${s.metalness}`);
        assert.ok(s.roughness >= spec.rough[0] - 1e-9 && s.roughness <= spec.rough[1] + 1e-9, `${id} rough ${s.roughness}`);
        assert.ok(s.color.every((v) => v >= 0 && v <= 1) && Number.isFinite(s.height), id);
        // Non-metal texels keep the PBR albedo floor the map QA checks (the spec's near-black bases are lifted to it).
        if (s.metalness <= 0.78) assert.ok(luma(s.color) >= 0.1, `${id} albedo ${s.color.map((v) => Math.round(v * 255))}`);
        if ((s.emissive ?? 0) > 0) lit++;
        if (id === "M11" && s.emissive !== undefined) assert.ok(s.emissive === 1, "M11 emission is binary");
        rough.push(s.roughness);
      }
      if (spec.emissive) assert.ok(lit > 0 && lit < 3000 * 0.25, `${id} lit ${lit}`);
      else assert.equal(lit, 0, `${id} must not emit`);
      // A material with a roughness range uses it: no single-value (CG plastic) roughness.
      if (spec.rough[1] > spec.rough[0]) assert.ok(Math.max(...rough) - Math.min(...rough) > (spec.rough[1] - spec.rough[0]) * 0.3, `${id} roughness spread`);
    }
    for (const c of samples("M05")) assert.equal(afMaterial(c).metalness, 0, "black ceramic is strictly dielectric");
    assert.throws(() => afMaterial({ ...samples("M01")[0]!, mat: "M13" }), /unknown AF-MAT-01 material/);
  });

  it("writes an emissive mask only for assets whose materials emit, and QA checks it", () => {
    const chest = renderHifiAsset("treasure-chest", { mapSize: 64, preview: 32 });
    assert.equal(chest.entry.maps.emissive, undefined);
    assert.ok(!Object.keys(chest.files).some((f) => f.endsWith("emissive.png")));
    const vault = renderHifiAsset("af-vault-chest", { mapSize: 128, preview: 32 });
    const em = vault.entry.maps.emissive!;
    assert.equal(em.file, "af-vault-chest/emissive.png");
    const png = readPng(vault.files[em.file] as Buffer);
    assert.deepEqual([png.width, png.colorType], [128, 0], "greyscale, the size of the other maps");
    // Mask rules: greyscale, and emission kept to veins and conduits.
    const gray = (v: number): Buffer => encodePngGray(64, 64, new Uint8Array(64 * 64).fill(v));
    const noise = (i: number): number => ((Math.imul(i + 1, 2654435761) >>> 9) & 63) - 32;
    const good = {
      color: encodePng(64, 64, new Uint8Array(64 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : 120 + noise(i)))),
      normal: encodePng(64, 64, new Uint8Array(64 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : [128, 128, 220][i % 4]! + noise(i)))),
      roughness: encodePngGray(64, 64, new Uint8Array(64 * 64).map((_, i) => 160 + noise(i))),
      metalness: gray(0),
    };
    assert.deepEqual(checkMaps({ ...good, emissive: gray(0) }, "a/"), []);
    assert.deepEqual(codes(checkMaps({ ...good, emissive: gray(255) }, "a/")), ["map-emissive-spill"]);
    assert.deepEqual(codes(checkMaps({ ...good, emissive: encodePng(64, 64, new Uint8Array(64 * 64 * 4).fill(0)) }, "a/")), ["map-not-greyscale"]);
    // Its id is recorded like the other maps.
    const manifest: HifiManifest = { format: HIFI_FORMAT, assets: { "af-vault-chest": vault.entry } };
    const read = (rel: string): Uint8Array | undefined => (vault.files[rel] === undefined ? undefined : Buffer.from(vault.files[rel]!));
    assert.equal(recordHifi(manifest, "af-vault-chest", { emissive: "77" }, read).assets["af-vault-chest"]!.maps.emissive!.id, "rbxassetid://77");
    assert.throws(() => recordHifi({ format: HIFI_FORMAT, assets: { "treasure-chest": chest.entry } }, "treasure-chest", { emissive: "77" }, read), /no part or map named emissive/);
  });

  it("AF-PRP-01A vault chest: the brief's size, pivots, triangle split and materials", () => {
    const { entry } = renderHifiAsset("af-vault-chest", { mapSize: 128, preview: 32 });
    assert.equal(entry.class, "prop");
    assert.equal(entry.nominalMapSize, 1024);
    const { body, lid } = entry.parts;
    // Chest_Base about 1,600 triangles, Chest_Lid about 1,100: both inside the prop budget of 3,000.
    assert.ok(body!.triangles <= 1600 && lid!.triangles <= 1100, `${body!.triangles} / ${lid!.triangles}`);
    assert.deepEqual([body!.pivot, lid!.pivot], ["base-center", "hinge"]);
    assert.ok(Math.abs(body!.bounds.min[1]) < 1e-6, "base on y = 0");
    // 4.2 W x 3.0 H x 2.8 D studs: the body's shell (handles and trim stand a little proud) plus the closed lid.
    const lidAt = hifiLayout("af-vault-chest").nodes.find((n) => n.name === "Lid")!.pos!;
    const height = lidAt[1] + lid!.bounds.max[1];
    assert.ok(Math.abs(height - 3) < 0.1, `height ${height}`);
    assert.ok(Math.abs(body!.bounds.max[2] - 1.4) < 0.05 && Math.abs(lidAt[2] - 1.4) < 1e-9, "hinge on the back edge");
    assert.ok(Math.abs(body!.size[0] - 4.2) < 0.2, `width ${body!.size[0]}`);
    assert.equal(entry.qa.issues.filter((i) => i.code !== "mesh-texel-density").length, 0, JSON.stringify(entry.qa.issues));
  });
});
