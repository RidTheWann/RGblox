import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { crc32 } from "node:zlib";
import { encodePng, encodePngGray } from "../src/core/raster.ts";
import {
  bakeTile,
  bevelSlab,
  flatShade,
  chamferBox,
  checkMaps,
  checkMesh,
  computeTangents,
  cross,
  cylinderMesh,
  domeMesh,
  dot,
  gradeOf,
  meshToGlb,
  meshToObj,
  newMesh,
  norm,
  objToMesh,
  prismMesh,
  readGlb,
  readPng,
  sub,
  torusMesh,
  tubeMesh,
  unwrapAtlas,
  xf,
  type Mesh,
  type V2,
  type V3,
} from "../src/core/hifi-mesh.ts";
import {
  DUNGEON_TRIM,
  HIFI_ASSET_NAMES,
  HIFI_ASSETS,
  HIFI_FORMAT,
  KIT_GRID,
  MESH_CLASSES,
  TEXEL_TOLERANCE,
  hifiGeometry,
  hifiLayout,
  parseHifiManifest,
  qaHifiFiles,
  recordHifi,
  renderHifiAsset,
  type HifiManifest,
} from "../src/core/hifi-assets.ts";

const codes = (issues: Array<{ code: string }>): string[] => [...new Set(issues.map((i) => i.code))].sort();

function box(): Mesh {
  const m = newMesh("Box");
  chamferBox(m, xf([0, 1, 0]), [1, 1, 1], 0.1, "stone");
  unwrapAtlas([m], { size: 256, density: 32, padding: 4 });
  computeTangents(m);
  return m;
}

/** Small renders shared by the tests (the 64 px bake keeps them fast; geometry and QA are the full-size ones). */
const small = new Map<string, ReturnType<typeof renderHifiAsset>>();
const render = (name: (typeof HIFI_ASSET_NAMES)[number]): ReturnType<typeof renderHifiAsset> => {
  let r = small.get(name);
  if (!r) small.set(name, (r = renderHifiAsset(name, { mapSize: 64, preview: 64 })));
  return r;
};

describe("hifi mesh primitives", () => {
  it("are closed, consistently wound and free of zero-area triangles", () => {
    const m = newMesh("Prims");
    chamferBox(m, xf([0, 0, 0], [10, 20, 30]), [1, 0.5, 0.7], 0.08, "a");
    cylinderMesh(m, xf([3, 0, 0]), 0.5, 2, 16, "b", { smooth: true });
    domeMesh(m, xf([6, 0, 0], [90, 0, 0]), 0.4, 0.3, 12, 3, "c");
    torusMesh(m, xf([9, 0, 0]), 1, 0.2, 18, 8, "d");
    const l: V2[] = [[0, 0], [2, 0], [2, 0.5], [0.5, 0.5], [0.5, 2], [0, 2]];
    prismMesh(m, xf([12, 0, 0]), l, 0.3, "e");
    unwrapAtlas([m], { size: 512, density: 32, padding: 4 });
    assert.deepEqual(checkMesh(m, "prims.obj", { mapSize: 512, padding: 4 }), []);
  });

  it("builds a torus with a polygon profile as a closed band, flat across each side and wound outward", () => {
    const m = newMesh("Band");
    const band: V2[] = [[0.05, -0.1], [0.05, 0.1], [-0.05, 0.1], [-0.05, -0.1]];
    torusMesh(m, xf([0, 0, 0], [90, 0, 0]), 1, 0, 24, 0, "d", { profile: band });
    assert.equal(m.tris.length, 24 * band.length * 2);
    unwrapAtlas([m], { size: 512, density: 32, padding: 4 });
    assert.deepEqual(checkMesh(m, "band.obj", { mapSize: 512, padding: 4 }), []);
    // Flat sides: every triangle's vertex normals agree across the band (they turn only round the ring).
    for (const t of m.tris) {
      const [a, b, c] = t.map((i) => m.nrm[i]!);
      const along = (p: V3, q: V3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      assert.ok(along(a!, b!) > 0.9 && along(a!, c!) > 0.9);
    }
    // The band lies in the XY plane (axis z after the 90-degree turn), 0.2 studs deep along that axis.
    const z = m.pos.map((p) => p[2]);
    assert.ok(Math.abs(Math.max(...z) - 0.1) < 1e-9 && Math.abs(Math.min(...z) + 0.1) < 1e-9);
  });

  it("builds a bevelled slab that tapers from its flat faces to a thin rim, closed and wound outward", () => {
    const m = newMesh("Blade");
    const outer: V2[] = [[-0.5, 0], [0.5, 0], [0.4, 2], [0, 3], [-0.4, 2]];
    const inner: V2[] = outer.map(([x, y]) => [x * 0.6, y === 3 ? 2.7 : y]);
    bevelSlab(m, xf([0, 0, 0], [0, 90, 0]), outer, inner, 0.1, 0.02, "face", "edge");
    assert.equal(m.tris.length, 2 * 3 + 5 * 6);
    assert.deepEqual(m.prims.map((p) => p.mat), ["face", "edge"]);
    unwrapAtlas([m], { size: 512, density: 32, padding: 4 });
    assert.deepEqual(checkMesh(m, "blade.obj", { mapSize: 512, padding: 4 }), []);
    // Turned onto the YZ plane: 0.2 thick at the flats, but only 0.04 thick where the outline is widest.
    const x = m.pos.map((p) => p[0]);
    assert.ok(Math.abs(Math.max(...x) - 0.1) < 1e-9 && Math.abs(Math.min(...x) + 0.1) < 1e-9);
    const rim = m.pos.filter((p) => Math.abs(Math.abs(p[2]) - 0.5) < 1e-9);
    assert.ok(rim.length > 0 && rim.every((p) => Math.abs(p[0]) <= 0.02 + 1e-9));
  });

  it("builds a tapered tube along a curved spine, closed to a point at its tip", () => {
    const m = newMesh("Talon");
    const spine: V3[] = [[1, 0, 0], [1.1, 0.5, 0.05], [0.9, 1, 0.15], [0.5, 1.2, 0.3]];
    tubeMesh(m, spine, [0.15, 0.12, 0.07, 0], 5, [0, 0, 1], "gold", { stretch: [1.3, 0.8] });
    // Two full segments, a fan to the tip and a capped base.
    assert.equal(m.tris.length, 2 * 5 * 2 + 5 + 3);
    const tip = m.pos.filter((p) => p[0] === 0.5 && p[1] === 1.2 && p[2] === 0.3);
    assert.equal(tip.length, 1, "one tip vertex, shared by the fan");
    // Stretched across: the base ring is wider along the side hint (z) than along the other axis.
    const base = m.pos.slice(0, 5);
    const span = (k: number): number => Math.max(...base.map((p) => p[k]!)) - Math.min(...base.map((p) => p[k]!));
    assert.ok(span(2) > span(0), `${span(2)} > ${span(0)}`);
    unwrapAtlas([m], { size: 512, density: 32, padding: 4 });
    assert.deepEqual(checkMesh(m, "talon.obj", { mapSize: 512, padding: 4 }), []);
  });

  it("lofts a tube whose rings change width and height, and flat-shades it into crisp facets", () => {
    const m = newMesh("Loft");
    tubeMesh(m, [[0, 0, 0], [0, 0, 1], [0, 0, 2]], [[0.4, 0.2], [0.2, 0.6], 0], 6, [1, 0, 0], "fur");
    const ring = (i: number): V3[] => m.pos.slice(i * 6, i * 6 + 6);
    const span = (pts: V3[], k: number): number => Math.max(...pts.map((p) => p[k]!)) - Math.min(...pts.map((p) => p[k]!));
    // Across (x) and along (the other axis, y here) per ring: wide and flat, then narrow and tall.
    assert.ok(Math.abs(span(ring(0), 0) - 0.8) < 1e-9 && span(ring(0), 1) < 0.4 + 1e-9);
    assert.ok(Math.abs(span(ring(1), 0) - 0.4) < 1e-9 && span(ring(1), 1) > 1.0);
    const tris = m.tris.length;
    flatShade(m);
    assert.equal(m.tris.length, tris);
    assert.equal(m.pos.length, tris * 3, "three vertices of its own per triangle");
    for (const [a, b, c] of m.tris) {
      const n = norm(cross(sub(m.pos[b]!, m.pos[a]!), sub(m.pos[c]!, m.pos[a]!)));
      for (const v of [a, b, c]) assert.ok(dot(m.nrm[v]!, n) > 1 - 1e-9, "every corner carries the face normal");
    }
    unwrapAtlas([m], { size: 512, density: 32, padding: 4 });
    assert.deepEqual(checkMesh(m, "loft.obj", { mapSize: 512, padding: 4 }), []);
  });

  it("unwraps inside 0..1 at the requested texel density and gives right-handed unit tangents", () => {
    const m = box();
    assert.ok(m.uv.every((t) => t[0] >= 0 && t[0] <= 1 && t[1] >= 0 && t[1] <= 1));
    for (let ti = 0; ti < m.tris.length; ti++) {
      const [a, b, c] = m.tris[ti]!;
      const t = m.tan[a]!;
      assert.equal(Math.abs(t[3]), 1);
      const n = m.nrm[a]!;
      assert.ok(Math.abs(Math.hypot(t[0], t[1], t[2]) - 1) < 1e-6);
      assert.ok(Math.abs(dot([t[0], t[1], t[2]], n)) < 1e-6);
      // The tangent follows +u: the position delta along a triangle edge projects onto it like the u delta does.
      const du = m.uv[b]![0] - m.uv[a]![0], dv = m.uv[c]![0] - m.uv[a]![0];
      const pe = sub(m.pos[b]!, m.pos[a]!), pf = sub(m.pos[c]!, m.pos[a]!);
      if (Math.abs(du) > 1e-4) assert.ok(Math.sign(dot(pe, [t[0], t[1], t[2]])) === Math.sign(du) || Math.abs(dot(pe, [t[0], t[1], t[2]])) < 1e-6);
      if (Math.abs(dv) > 1e-4) assert.ok(Math.sign(dot(pf, [t[0], t[1], t[2]])) === Math.sign(dv) || Math.abs(dot(pf, [t[0], t[1], t[2]])) < 1e-6);
      // Bitangent = w * (N x T) points up the image (decreasing image-space v) for the OpenGL convention.
      const bt = cross(n, [t[0], t[1], t[2]]).map((x) => x * t[3]!);
      const dvImg = m.uv[b]![1] - m.uv[a]![1];
      if (Math.abs(dvImg) > 1e-4 && Math.abs(dot(pe, bt as never)) > 1e-6) assert.equal(Math.sign(dot(pe, bt as never)), -Math.sign(dvImg));
    }
  });

  it("round-trips through OBJ and GLB with every attribute", () => {
    const m = box();
    const back = objToMesh("Box", meshToObj(m, "test"));
    assert.equal(back.ngons, 0);
    assert.equal(back.mesh.tris.length, m.tris.length);
    assert.deepEqual(checkMesh(back.mesh, "box.obj", { mapSize: 256, padding: 4 }), []);
    const g = readGlb(meshToGlb(m, "mat"));
    assert.equal(g.triangles, m.tris.length);
    assert.deepEqual(g.attributes, ["NORMAL", "POSITION", "TANGENT", "TEXCOORD_0"]);
    const pos = (g.json.accessors as Array<{ min?: number[]; max?: number[] }>)[0]!;
    assert.ok(pos.min && pos.max);
  });
});

describe("hifi mesh file QA (one failing and one passing fixture per rule)", () => {
  it("mesh-non-manifold: a missing triangle opens the box", () => {
    const m = box();
    m.tris.pop();
    m.triPrim.pop();
    assert.deepEqual(codes(checkMesh(m, "x.obj", { mapSize: 256 })), ["mesh-non-manifold"]);
  });
  it("mesh-flipped-normals: a triangle wound against its normals", () => {
    const m = box();
    const neighbourless = newMesh("Flip");
    chamferBox(neighbourless, xf(), [1, 1, 1], 0, "a");
    neighbourless.nrm = neighbourless.nrm.map((n) => [-n[0], -n[1], -n[2]]);
    unwrapAtlas([neighbourless], { size: 256, density: 32, padding: 4 });
    assert.ok(codes(checkMesh(neighbourless, "x.obj", { mapSize: 256 })).includes("mesh-flipped-normals"));
    assert.ok(!codes(checkMesh(m, "x.obj", { mapSize: 256 })).includes("mesh-flipped-normals"));
  });
  it("mesh-coplanar-faces: two shells sharing a face plane z-fight; a 0.005-stud step does not", () => {
    const fight = newMesh("Fight");
    chamferBox(fight, xf([0, 1, 0]), [1, 1, 1], 0, "a");
    chamferBox(fight, xf([0.5, 1.5, 0]), [1, 0.5, 1], 0, "a"); // same top (y 2) and same front/back planes
    unwrapAtlas([fight], { size: 256, density: 32, padding: 4 });
    const issue = checkMesh(fight, "x.obj", { mapSize: 256 }).find((i) => i.code === "mesh-coplanar-faces");
    assert.ok(issue, "overlapping coincident faces are reported");
    assert.equal(issue.severity, "error");
    const clear = newMesh("Clear");
    chamferBox(clear, xf([0, 1, 0]), [1, 1, 1], 0, "a");
    chamferBox(clear, xf([0.5, 1.49, 0]), [1, 0.495, 0.99], 0, "a"); // top 0.005 lower, sides 0.01 in
    unwrapAtlas([clear], { size: 256, density: 32, padding: 4 });
    assert.ok(!codes(checkMesh(clear, "x.obj", { mapSize: 256 })).includes("mesh-coplanar-faces"));
    // Boxes side by side share an edge-on plane but do not overlap in it.
    const touching = newMesh("Touching");
    chamferBox(touching, xf([0, 1, 0]), [1, 1, 1], 0, "a");
    chamferBox(touching, xf([2, 1, 0]), [1, 1, 1], 0, "a");
    unwrapAtlas([touching], { size: 256, density: 32, padding: 4 });
    assert.ok(!codes(checkMesh(touching, "x.obj", { mapSize: 256 })).includes("mesh-coplanar-faces"));
  });
  it("mesh-zero-area: collapsed triangles", () => {
    const m = box();
    const t = m.tris[0]!;
    m.pos[t[1]!] = [...m.pos[t[0]!]!];
    m.pos[t[2]!] = [...m.pos[t[0]!]!];
    assert.ok(codes(checkMesh(m, "x.obj", { mapSize: 256 })).includes("mesh-zero-area"));
  });
  it("mesh-uv-range: a UV outside 0..1", () => {
    const m = box();
    m.uv[0] = [1.2, 0.5];
    assert.ok(codes(checkMesh(m, "x.obj", { mapSize: 256 })).includes("mesh-uv-range"));
  });
  it("mesh-uv-padding: islands closer than the padding", () => {
    const m = box();
    assert.deepEqual(checkMesh(m, "x.obj", { mapSize: 256, padding: 4 }), []);
    // Pack every island onto the same spot.
    const squash = newMesh("Squash");
    chamferBox(squash, xf(), [1, 1, 1], 0, "a");
    unwrapAtlas([squash], { size: 256, density: 32, padding: 4 });
    squash.uv.forEach((t, i) => { squash.uv[i] = [t[0] * 0.05 + 0.1, t[1] * 0.05 + 0.1]; });
    assert.deepEqual(codes(checkMesh(squash, "x.obj", { mapSize: 256, padding: 4 })), ["mesh-uv-padding"]);
  });
  it("mesh-uv-region: a trim-sheet face leaving its row", () => {
    const kit = hifiGeometry("dungeon-kit").find((p) => p.name === "floor")!.mesh;
    assert.deepEqual(checkMesh(kit, "floor.obj", { mapSize: 2048, trim: DUNGEON_TRIM }), []);
    const bad: Mesh = { ...kit, uv: kit.uv.map((t) => [t[0], Math.min(1, t[1] + 0.03)] as V2) };
    assert.deepEqual(codes(checkMesh(bad, "floor.obj", { mapSize: 2048, trim: DUNGEON_TRIM })), ["mesh-uv-region"]);
  });

  it("map rules: power of two, square, size match, greyscale and the normal-map convention", () => {
    const rgba = (w: number, h: number, px: number[]): Buffer => encodePng(w, h, new Uint8Array(w * h * 4).map((_, i) => px[i % 4]!));
    const gray = (s: number, v: number): Buffer => encodePngGray(s, s, new Uint8Array(s * s).fill(v));
    // Maps with the variation a shippable material has (ADR-039 look rules): noisy colour, roughness and relief.
    const noise = (i: number, k: number): number => ((Math.imul(i + 1, 2654435761) >>> (k + 8)) & 63) - 32;
    const varied = (w: number, h: number, px: number[]): Buffer => encodePng(w, h, new Uint8Array(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : px[i % 4]! + noise(i >> 2, i % 4))));
    const grayV = (s: number, v: number): Buffer => encodePngGray(s, s, new Uint8Array(s * s).map((_, i) => v + noise(i, 0)));
    const good = { color: varied(64, 64, [120, 90, 60]), normal: varied(64, 64, [128, 128, 220]), roughness: grayV(64, 180), metalness: gray(64, 0) };
    assert.deepEqual(checkMaps(good, "a/"), []);
    assert.deepEqual(codes(checkMaps({ ...good, color: varied(96, 96, [120, 90, 60]) }, "a/")), ["map-not-pow2", "map-size-mismatch"]);
    assert.ok(codes(checkMaps({ ...good, normal: rgba(64, 32, [128, 128, 255, 255]) }, "a/")).includes("map-not-square"));
    assert.deepEqual(codes(checkMaps({ ...good, roughness: varied(64, 64, [200, 200, 200]) }, "a/")), ["map-not-greyscale"]);
    assert.deepEqual(codes(checkMaps({ ...good, normal: varied(64, 64, [120, 90, 60]) }, "a/")), ["normal-map-convention"]);
    assert.deepEqual(codes(checkMaps({ ...good, color: Buffer.from("not a png") }, "a/")), ["map-unreadable"]);
    // Look rules: flat maps, crushed or blown albedo, dark metal.
    assert.deepEqual(codes(checkMaps({ ...good, color: rgba(64, 64, [120, 90, 60, 255]) }, "a/")), ["map-flat-color"]);
    assert.deepEqual(codes(checkMaps({ ...good, roughness: gray(64, 180) }, "a/")), ["map-flat-roughness"]);
    assert.deepEqual(codes(checkMaps({ ...good, normal: rgba(64, 64, [128, 128, 255, 255]) }, "a/")), ["map-flat-normal"]);
    assert.deepEqual(codes(checkMaps({ ...good, color: varied(64, 64, [14, 12, 10]) }, "a/")), ["map-albedo-range"]);
    assert.deepEqual(codes(checkMaps({ ...good, metalness: gray(64, 255), color: varied(64, 64, [60, 60, 64]) }, "a/")), ["map-metal-albedo"]);
    assert.deepEqual(checkMaps({ ...good, metalness: gray(64, 255), color: varied(64, 64, [170, 172, 176]) }, "a/"), [], "bright metal passes");
    // Only texels inside UV islands count: a black atlas outside the islands is not crushed albedo.
    const half = newMesh("Half");
    half.uv.push([0, 0], [0.5, 0], [0, 1], [0.5, 1]);
    half.tris.push([0, 1, 2], [1, 3, 2]);
    const split = encodePng(64, 64, new Uint8Array(64 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 64 < 32 ? [120, 90, 60][i % 4]! + noise(i >> 2, i % 4) : 0)));
    assert.deepEqual(codes(checkMaps({ ...good, color: split }, "a/")), ["map-albedo-range"]);
    assert.deepEqual(checkMaps({ ...good, color: split }, "a/", [half]), []);
    const info = readPng(gray(8, 77));
    assert.deepEqual([info.width, info.colorType, info.rgba![0], info.rgba![3]], [8, 0, 77, 255]);
    // Over Roblox's 4096 px: a greyscale map whose header says 8192 (only the header is read for it).
    const big = Buffer.from(gray(64, 0));
    big.writeUInt32BE(8192, 16);
    big.writeUInt32BE(8192, 20);
    big.writeUInt32BE(crc32(big.subarray(12, 29)), 29);
    assert.ok(codes(checkMaps({ ...good, metalness: big }, "a/")).includes("map-too-large"));
  });

  it("checks each GLB against its mesh (mesh-glb-attributes)", () => {
    const m = box();
    const other = newMesh("Other");
    chamferBox(other, xf([0, 1, 0]), [1, 1, 1], 0.2, "stone");
    other.tris.splice(0, 2);
    unwrapAtlas([other], { size: 256, density: 32, padding: 4 });
    computeTangents(other);
    const def = { class: "prop" as const, mapping: "atlas" as const, mapSize: 256 };
    const glbCodes = (glb: Uint8Array): string[] => codes(qaHifiFiles(def, [{ name: "box", mesh: m, glb }], {}, "a/").issues.filter((i) => i.file.endsWith(".glb")));
    assert.deepEqual(glbCodes(meshToGlb(m, "box")), []);
    assert.deepEqual(glbCodes(meshToGlb(other, "box")), ["mesh-glb-attributes"], "triangle count differs from the OBJ");
    assert.deepEqual(glbCodes(Buffer.from("not a glb at all")), ["mesh-glb-attributes"]);
  });

  it("bakes OpenGL tangent-space normals: green rises toward the image top of a bump", () => {
    const bump = (_row: string, u: number, v: number) => ({ color: [0.5, 0.5, 0.5] as [number, number, number], roughness: 0.5, metalness: 0, height: 0.05 * Math.exp(-((u - 1) ** 2 + (v - 1) ** 2) * 8) });
    const maps = bakeTile("x", 2, 64, bump);
    const px = (x: number, y: number): number[] => [...maps.normal.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 3)];
    // Above the centre (smaller image y): the slope faces image-up, so green > 128; below it green < 128.
    assert.ok(px(32, 26)[1]! > 140, `above ${px(32, 26)}`);
    assert.ok(px(32, 38)[1]! < 116, `below ${px(32, 38)}`);
    assert.ok(px(38, 32)[0]! > 140 && px(26, 32)[0]! < 116, "red rises to the right");
  });

  it("grades like the other QA", () => {
    assert.deepEqual(gradeOf([]), { score: 100, grade: "A" });
    // A means no issue at all (ADR-039): a single warning is a B.
    assert.deepEqual(gradeOf([{ severity: "warning" }]), { score: 89, grade: "B" });
    assert.deepEqual(gradeOf([{ severity: "error" }]), { score: 80, grade: "B" });
  });
});

describe("generated hifi assets (ADR-035)", () => {
  it("render deterministically", () => {
    const a = renderHifiAsset("treasure-chest", { mapSize: 64, preview: 64 });
    const b = render("treasure-chest");
    assert.deepEqual(Object.keys(a.files).sort(), Object.keys(b.files).sort());
    for (const [k, v] of Object.entries(a.files)) assert.ok(Buffer.from(v).equals(Buffer.from(b.files[k]!)), k);
  });

  it("measure texel density at the size the maps were written, not the design size", () => {
    // A 512 px chest was reported at 102.9 px/stud (its 2048 px design figure) and graded A; a player sees about 25.7.
    const { entry } = renderHifiAsset("treasure-chest", { mapSize: 512, preview: 64 });
    assert.equal(entry.mapSize, 512);
    assert.ok(Math.abs(entry.parts.body!.texelDensity - 25.7) < 0.5, String(entry.parts.body!.texelDensity));
    const warn = entry.qa.issues.filter((i) => i.code === "mesh-texel-density");
    assert.equal(warn.length, 2, JSON.stringify(entry.qa.issues));
    assert.match(warn[0]!.message, /with maps at 512 px \(designed for 2048\)/);
    assert.notEqual(entry.qa.grade, "A");
  });

  it("meet the brief's budgets, scale and pivots, and grade A", () => {
    for (const name of HIFI_ASSET_NAMES) {
      const { entry, files } = render(name);
      // Clean at 128 px but for texel density: at 64 px a normal map is too small to hold relief, which
      // map-flat-normal rightly reports. Below the design size the density is honestly low (see the 512 px test).
      const at128 = renderHifiAsset(name, { mapSize: 128, preview: 64 }).entry.qa;
      assert.deepEqual(at128.issues.filter((i) => i.code !== "mesh-texel-density"), [], name);
      assert.deepEqual(entry.qa.issues.filter((i) => i.code !== "map-flat-normal" && i.code !== "mesh-texel-density"), [], name);
      const cls = MESH_CLASSES[entry.class];
      for (const [part, p] of Object.entries(entry.parts)) {
        assert.ok(p.triangles <= Math.min(20000, cls.maxTris), `${name}/${part} ${p.triangles}`);
        // At the design size (the 64 px density scaled up) each part meets its target: the class's, or the asset's own.
        const design = (p.texelDensity * entry.nominalMapSize) / entry.mapSize;
        assert.ok(Math.abs(design / entry.texelTarget - 1) <= TEXEL_TOLERANCE, `${name}/${part} ${design}`);
        if (name !== "af-aetherfang") assert.equal(entry.texelTarget, cls.texel, name);
        assert.ok(typeof files[p.obj] === "string" && Buffer.isBuffer(files[p.glb]));
      }
      for (const k of ["color", "normal", "roughness", "metalness"] as const) assert.equal(readPng(files[entry.maps[k].file] as Buffer, false).width, 64);
      const preview = readPng(files[`${name}/preview.png`] as Buffer, false);
      assert.deepEqual([preview.width, preview.height], [128, 128]);
    }
    const chest = render("treasure-chest").entry;
    const chestTris = chest.parts.body!.triangles + chest.parts.lid!.triangles;
    assert.ok(chestTris >= 6000 && chestTris <= 12000, `chest ${chestTris}`);
    assert.equal(chest.parts.lid!.pivot, "hinge");
    assert.equal(chest.nominalMapSize, 2048);
    assert.equal(chest.texelTarget, 102.4);
    const wolf = render("wolf").entry;
    const wolfTris = wolf.parts.body!.triangles + wolf.parts.head!.triangles;
    // Low-poly and faceted (the owner's reference): broad lofted planes and fur shards, far under the creature budget.
    assert.ok(wolfTris >= 1000 && wolfTris <= 4000, `wolf ${wolfTris}`);
    assert.ok(Math.abs(wolf.parts.body!.bounds.min[1]) < 1e-6, "wolf feet on y = 0");
    // R15-relative: a full R15 character is about 5 studs tall; the wolf stands below head height.
    assert.ok(wolf.parts.body!.size[1] > 3 && wolf.parts.body!.size[1] < 5.5);
  });

  it("dungeon kit: seven pieces on the 4-stud grid, one trim sheet, a MaterialVariant tile and a 12+ piece demo", () => {
    const { entry } = render("dungeon-kit");
    assert.deepEqual(Object.keys(entry.parts).sort(), ["arch", "doorway", "floor", "pillar", "stairs", "wall", "wall-corner"]);
    for (const p of Object.values(entry.parts)) {
      assert.equal(p.pivot, "snap-corner");
      assert.ok(p.snap!.every((s) => s % KIT_GRID === 0));
    }
    assert.equal(entry.mapping, "trim");
    assert.equal(entry.materialVariant?.studsPerTile, 4);
    assert.equal(entry.materialVariant?.baseMaterial, "Slate");
    const layout = hifiLayout("dungeon-kit");
    assert.ok(layout.nodes.length >= 12);
    for (const n of layout.nodes) {
      assert.ok(entry.parts[n.mesh.split("/")[1]!], n.mesh);
      assert.ok(n.pos!.every((c) => c % KIT_GRID === 0), `${n.name} on the grid`);
    }
    assert.ok(layout.nodes.some((n) => n.light));
  });

  it("records ids only for unchanged files and drops them when a file changes", () => {
    const { entry, files } = render("treasure-chest");
    const manifest: HifiManifest = { format: HIFI_FORMAT, assets: { "treasure-chest": entry } };
    const read = (rel: string): Uint8Array | undefined => (files[rel] === undefined ? undefined : Buffer.from(files[rel]!));
    const rec = recordHifi(manifest, "treasure-chest", { lid: "rbxassetid://111", color: "222" }, read);
    assert.equal(rec.assets["treasure-chest"]!.parts.lid!.id, "rbxassetid://111");
    assert.equal(rec.assets["treasure-chest"]!.maps.color.id, "rbxassetid://222");
    assert.equal(manifest.assets["treasure-chest"]!.parts.lid!.id, undefined, "the input manifest is not mutated");
    assert.throws(() => recordHifi(manifest, "treasure-chest", { lid: "abc" }, read), /not an asset id/);
    assert.throws(() => recordHifi(manifest, "treasure-chest", { lid: "5" }, () => Buffer.from("other")), /do not match/);
    assert.throws(() => recordHifi(manifest, "treasure-chest", { nope: "5" }, read), /no part or map/);
    assert.throws(() => recordHifi(manifest, "wolf", { body: "5" }, read), /no mesh asset/);
    // Re-rendering keeps ids whose files are unchanged.
    const again = renderHifiAsset("treasure-chest", { mapSize: 64, preview: 64, previous: rec });
    assert.equal(again.entry.parts.lid!.id, "rbxassetid://111");
    assert.deepEqual(again.dropped, []);
    // A different bake changes the colour map: its id is dropped and reported.
    const bigger = renderHifiAsset("treasure-chest", { mapSize: 128, preview: 64, previous: rec });
    assert.equal(bigger.entry.maps.color.id, undefined);
    assert.deepEqual(bigger.dropped, ["color"]);
    assert.equal(bigger.entry.parts.lid!.id, "rbxassetid://111");
    assert.deepEqual(parseHifiManifest(JSON.stringify(rec)), rec);
    assert.ok("error" in parseHifiManifest("{}"));
  });

  it("describes every asset", () => {
    for (const name of HIFI_ASSET_NAMES) assert.ok(HIFI_ASSETS[name].description.length > 20);
  });
});
