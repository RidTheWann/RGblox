import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { spawnSync } from "node:child_process";
import { importHifiReport, type MeshReport } from "../src/core/hifi-assets.ts";
import { chamferBox, computeTangents, meshToGlb, meshToObj, newMesh, readPng, unwrapAtlas, xf } from "../src/core/hifi-mesh.ts";
import { which } from "../src/util/exec.ts";

// The mesh-pipeline skill's Blender script: its plain-Python half (arguments, budgets, PNG writer, report) runs
// without Blender; the bpy half only where Blender is installed.
const scripts = join(dirname(fileURLToPath(import.meta.url)), "../../../plugins/rgblox/skills/mesh-pipeline/scripts");
const script = join(scripts, "rgblox_mesh_pipeline.py");
const python = which("python3");
// The same Blender scripts/blender-review.mjs runs: RGBLOX_BLENDER when set, else the one on PATH.
const blender = process.env.RGBLOX_BLENDER || which("blender");
const run = (cmd: string, args: string[]): { code: number | null; stdout: string; stderr: string } => {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 600_000, maxBuffer: 1 << 26 });
  return { code: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? String(r.error ?? "") };
};

const DRIVER = String.raw`
import json, sys
sys.path.insert(0, sys.argv[1])
import rgblox_mesh_pipeline as p
out = sys.argv[2]
res = {}
def code(argv):
    try:
        p.parse_args(argv)
        return 0
    except SystemExit as e:
        return e.code
base = ["--input", "a.glb", "--asset", "crate", "--out", out]
res["errors"] = [
    code(["--input", "a.glb", "--asset", "Crate!", "--out", out]),
    code(["--input", "a.blend", "--asset", "crate", "--out", out]),
    code(base + ["--map-size", "300"]),
    code(base + ["--target-tris", "50000"]),
    code(base + ["--height", "0"]),
]
a = p.parse_args(base + ["--class", "hero", "--map-size", "256", "--height", "3"])
res["defaults"] = [a.target_tris, a.pivot, a.collision, a.cls]
res["script_args"] = p.script_args(["blender", "--background", "--python", "x.py", "--", "--asset", "x"])
taken = set()
res["names"] = [p.part_name(n, taken) for n in ["Lid.001", "Lid 001", "---", "Body"]]
res["ratio"] = [p.decimate_ratio(100, 200), p.decimate_ratio(40000, 20000)]
res["padding"] = [p.padding_px(256), p.padding_px(1024), p.padding_px(2048)]
res["texel"] = [p.texel_density(1024, 0.25, 100), p.texel_density(1024, 0, 100), p.suggest_map_size(512, 78.4, 51.2), p.suggest_map_size(1024, 51.2, 102.4)]
size = a.map_size
looks = {"color": [None, 3], "normal": [[0.5, 0.5, 1.0, 1.0], 3], "roughness": [[0.7, 0.7, 0.7, 1.0], 1], "metalness": [[-0.2, 0, 0, 1.0], 1]}
import os
os.makedirs(os.path.join(out, "crate"), exist_ok=True)
for k, (px, ch) in looks.items():
    pixels = []
    for y in range(size):
        for x in range(size):
            pixels += px if px else [x / (size - 1.0), y / (size - 1.0), 1.3, 1.0]
    with open(os.path.join(out, "crate", k + ".png"), "wb") as f:
        f.write(p.png_bytes(size, size, ch, p.rows_from_pixels(pixels, size, size, ch)))
with open(os.path.join(out, "crate.report.json"), "w") as f:
    json.dump(p.build_report(a, ["body"], {"blender": "none (test)"}), f)
print(json.dumps(res))
`;

describe("mesh-pipeline Blender script", { skip: python ? false : "python3 not on PATH" }, () => {
  it("is valid Python", () => {
    const r = run(python!, ["-I", "-c", "import sys; compile(open(sys.argv[1]).read(), sys.argv[1], 'exec')", script]);
    assert.equal(r.code, 0, r.stderr);
  });

  it("checks its arguments, writes PNGs and a report that model_build imports", () => {
    const out = mkdtempSync(join(tmpdir(), "rgblox-pipeline-"));
    try {
      writeFileSync(join(out, "driver.py"), DRIVER);
      const r = run(python!, ["-I", "-B", join(out, "driver.py"), scripts, out]);
      assert.equal(r.code, 0, r.stderr);
      const res = JSON.parse(r.stdout) as Record<string, unknown>;
      assert.deepEqual(res.errors, [2, 2, 2, 2, 2]);
      assert.deepEqual(res.defaults, [15000, "base-center", "Hull", "hero"]);
      assert.deepEqual(res.script_args, ["--asset", "x"]);
      assert.deepEqual(res.names, ["lid-001", "lid-001-2", "part", "body"]);
      assert.deepEqual(res.ratio, [1, 0.5]);
      assert.deepEqual(res.padding, [4, 4, 8], "never under the 4 px the importer's QA checks");
      assert.deepEqual(res.texel, [51.2, 0, 256, 2048]);

      // The PNG writer: RGB and greyscale, flipped from Blender's bottom-up rows, clamped.
      const color = readPng(readFileSync(join(out, "crate/color.png")));
      assert.deepEqual([color.width, color.height, color.colorType], [256, 256, 2]);
      const px = (x: number, y: number): number[] => [...color.rgba!.subarray((y * 256 + x) * 4, (y * 256 + x) * 4 + 3)];
      assert.deepEqual(px(0, 0), [0, 255, 255], "the top row is Blender's last row");
      assert.deepEqual(px(255, 255), [255, 0, 255]);
      const metal = readPng(readFileSync(join(out, "crate/metalness.png")));
      assert.equal(metal.colorType, 0);
      assert.equal(metal.rgba![0], 0);

      // The report imports: OBJ and GLB written by RGblox's own writers stand in for Blender's exports.
      const m = newMesh("body");
      chamferBox(m, xf([0, 1, 0]), [1, 1, 1], 0.1, "stone");
      unwrapAtlas([m], { size: 256, density: 32, padding: 4 });
      computeTangents(m);
      mkdirSync(join(out, "crate"), { recursive: true });
      writeFileSync(join(out, "crate/body.obj"), meshToObj(m, "test"));
      writeFileSync(join(out, "crate/body.glb"), meshToGlb(m, "body"));
      const report = JSON.parse(readFileSync(join(out, "crate.report.json"), "utf8")) as MeshReport;
      const read = (rel: string): Uint8Array | undefined => (existsSync(join(out, rel)) ? readFileSync(join(out, rel)) : undefined);
      const { name, entry } = importHifiReport(report, read);
      assert.equal(name, "crate");
      assert.equal(entry.class, "hero");
      assert.equal(entry.parts.body!.triangles, m.tris.length);
      assert.equal(entry.parts.body!.pivot, "base-center");
      const codes = new Set(entry.qa.issues.map((i) => i.code));
      // The fixture maps are single flat values, which only the look rules (map-flat-*) may report.
      for (const c of codes) assert.ok(!/^(map-(?!flat-)|normal-map|mesh-glb|mesh-non-manifold|mesh-flipped)/.test(c), `unexpected ${c}`);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("runs end to end in headless Blender", { skip: blender ? false : "blender not on PATH (or RGBLOX_BLENDER)" }, () => {
    // Exercised only where Blender is installed: a cube exported by Blender itself goes through the whole pipeline.
    const out = mkdtempSync(join(tmpdir(), "rgblox-blender-"));
    try {
      const src = join(out, "cube.obj");
      const make = `import bpy\nbpy.ops.wm.read_factory_settings(use_empty=True)\nbpy.ops.mesh.primitive_monkey_add()\nbpy.ops.object.modifier_add(type="SUBSURF")\nbpy.ops.object.modifier_apply(modifier="Subdivision")\n(bpy.ops.wm.obj_export if hasattr(bpy.ops.wm, "obj_export") else bpy.ops.export_scene.obj)(filepath=${JSON.stringify(src)})\n`;
      writeFileSync(join(out, "make.py"), make);
      assert.equal(run(blender!, ["--background", "--factory-startup", "--python", join(out, "make.py")]).code, 0);
      const r = run(blender!, ["--background", "--factory-startup", "--python", script, "--", "--input", src, "--asset", "monkey", "--class", "prop", "--height", "2", "--map-size", "256", "--out", out]);
      assert.equal(r.code, 0, r.stderr || r.stdout);
      const report = JSON.parse(readFileSync(join(out, "monkey.report.json"), "utf8")) as MeshReport;
      const { entry } = importHifiReport(report, (rel) => (existsSync(join(out, rel)) ? readFileSync(join(out, rel)) : undefined));
      assert.ok(entry.parts.body!.triangles <= 3000);
      assert.ok(Math.abs(entry.parts.body!.size[1] - 2) < 0.05);
      // Suzanne has open eye sockets: the script says so, and the importer's QA agrees.
      const warnings = (report as unknown as { pipeline: { warnings: string[] } }).pipeline.warnings;
      assert.ok(warnings.some((w) => w.includes("open or shared edges")), warnings.join("; "));
      assert.ok(entry.qa.issues.some((i) => i.code === "mesh-non-manifold"));
      // Suzanne carries no material, so its baked colour and roughness are one flat value: the look rules say so.
      assert.ok(entry.qa.issues.some((i) => i.code === "map-flat-color") && entry.qa.issues.some((i) => i.code === "map-flat-roughness"));
      assert.ok(!entry.qa.issues.some((i) => /^(mesh-flipped|mesh-glb|mesh-uv-padding|map-(?!flat-)|normal-map)/.test(i.code)), JSON.stringify(entry.qa.issues));
      // Nothing emits, so no emissive mask is written or listed.
      assert.ok(!report.maps.emissive && !entry.maps.emissive && !existsSync(join(out, "monkey", "emissive.png")));
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("packs its atlas with the full padding, so a many-island multi-material part grades A", { skip: blender ? false : "blender not on PATH (or RGBLOX_BLENDER)" }, () => {
    // A bevelled crate with two iron bands and a gold knob (three materials, about 8.8k triangles, many islands).
    // Packed with Blender's default SCALED margin, islands landed closer than the 4 px QA checks (87 texels at 512 px,
    // grade B); FRACTION keeps the margin a share of the whole map.
    const out = mkdtempSync(join(tmpdir(), "rgblox-blender-"));
    try {
      const src = join(out, "crate.glb");
      const make = String.raw`
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name, color, metal, rough):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color + (1,)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    return m
bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 1))
b = bpy.context.object
b.data.materials.append(mat("wood", (0.35, 0.2, 0.1), 0, 0.7))
m = b.modifiers.new("B", "BEVEL"); m.width = 0.08; m.segments = 4
bpy.ops.object.modifier_apply(modifier="B")
m = b.modifiers.new("S", "SUBSURF"); m.levels = 2; m.subdivision_type = "SIMPLE"
bpy.ops.object.modifier_apply(modifier="S")
iron = mat("iron", (0.3, 0.3, 0.32), 1, 0.4)
for z in (0.25, 1.75):
    bpy.ops.mesh.primitive_torus_add(major_radius=1.42, minor_radius=0.08, major_segments=64, minor_segments=12, location=(0, 0, z))
    bpy.context.object.data.materials.append(iron)
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.2, location=(0, -1.05, 1))
bpy.context.object.data.materials.append(mat("gold", (0.8, 0.6, 0.25), 1, 0.25))
bpy.ops.export_scene.gltf(filepath=${JSON.stringify(src)}, export_format="GLB")
`;
      writeFileSync(join(out, "make.py"), make);
      assert.equal(run(blender!, ["--background", "--factory-startup", "--python", join(out, "make.py")]).code, 0);
      const r = run(blender!, ["--background", "--factory-startup", "--python", script, "--", "--input", src, "--asset", "crate", "--class", "prop", "--height", "2", "--map-size", "512", "--out", out]);
      assert.equal(r.code, 0, r.stderr || r.stdout);
      const report = JSON.parse(readFileSync(join(out, "crate.report.json"), "utf8")) as MeshReport;
      const { entry } = importHifiReport(report, (rel) => (existsSync(join(out, rel)) ? readFileSync(join(out, rel)) : undefined));
      assert.ok(!entry.qa.issues.some((i) => i.code === "mesh-uv-padding"), JSON.stringify(entry.qa.issues));
      assert.equal(entry.qa.grade, "A", JSON.stringify(entry.qa.issues));
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("bakes each part's authored material, with no bleed where parts meet", { skip: blender ? false : "blender not on PATH (or RGBLOX_BLENDER)" }, () => {
    // A bumpy red metal orb sunk into a blue painted plinth, joined into one part: the colour, metalness and
    // roughness maps must carry each material (the first test's source has none), the normal map the bumps, and the
    // orb's visible triangles must not bake the plinth's blue along the seam. The orb also glows orange, so an
    // emissive mask is baked: bright on the orb, black on the plinth.
    const out = mkdtempSync(join(tmpdir(), "rgblox-blender-"));
    try {
      const src = join(out, "orb.glb");
      const make = String.raw`
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name, color, metal, rough, glow=None):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color + (1,)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = glow + (1,)
        b.inputs["Emission Strength"].default_value = 1.0
    return m
bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1, location=(0, 0, 1.2))
s = bpy.context.object
d = s.modifiers.new("D", "DISPLACE")
d.texture = bpy.data.textures.new("n", "VORONOI")
d.strength = 0.08
bpy.ops.object.modifier_apply(modifier="D")
s.data.materials.append(mat("metal", (0.8, 0.1, 0.05), 1.0, 0.25, glow=(1.0, 0.45, 0.1)))
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.15))
bpy.context.object.scale = (1.6, 1.6, 0.3)
bpy.context.object.data.materials.append(mat("paint", (0.05, 0.15, 0.7), 0.0, 0.85))
bpy.ops.export_scene.gltf(filepath=${JSON.stringify(src)}, export_format="GLB")
`;
      writeFileSync(join(out, "make.py"), make);
      assert.equal(run(blender!, ["--background", "--factory-startup", "--python", join(out, "make.py")]).code, 0);
      const r = run(blender!, ["--background", "--factory-startup", "--python", script, "--", "--input", src, "--asset", "orb", "--class", "prop", "--height", "3", "--map-size", "512", "--out", out]);
      assert.equal(r.code, 0, r.stderr || r.stdout);
      const report = JSON.parse(readFileSync(join(out, "orb.report.json"), "utf8")) as unknown as { pipeline: { scale: number } };
      // Sample every exported triangle's maps at its UV centroid, sorted by where it sits (height is Y, as in the file;
      // the plinth top is 0.3 source units up, scaled; triangles within 0.1 studs of it straddle the seam and are left out, as is the orb's cap sunk in the plinth: the plinth is its flat sides and
      // bottom).
      const check = String.raw`
import bpy, json, sys
d = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=d + "/orb/body.obj", forward_axis="NEGATIVE_Z", up_axis="Y")
o = [x for x in bpy.context.scene.objects if x.type == "MESH"][0]
maps = {}
for k in ("color", "normal", "roughness", "metalness", "emissive"):
    img = bpy.data.images.load(d + "/orb/" + k + ".png")
    maps[k] = (img.size[0], list(img.pixels))
uv = o.data.uv_layers.active.data
top = 0.3 * float(sys.argv[-1])  # the plinth top: 0.3 source units up from the base-centre pivot, scaled
res = {"orb": [], "plinth": []}
for p in o.data.polygons:
    c = sum((o.data.vertices[v].co for v in p.vertices), o.data.vertices[0].co * 0) / 3
    z = c.y  # this import keeps the file's Y up
    plinth = z < top - 0.05 and max(abs(n) for n in p.normal) > 0.999  # its flat sides and bottom
    if not plinth and z < top + 0.1:  # the seam, and the orb's cap sunk in the plinth
        continue
    u = sum(uv[i].uv.x for i in p.loop_indices) / 3
    v = sum(uv[i].uv.y for i in p.loop_indices) / 3
    row = {}
    for k, (w, px) in maps.items():
        i = (min(w - 1, int(v * w)) * w + min(w - 1, int(u * w))) * 4
        row[k] = px[i:i + 3]
    res["plinth" if plinth else "orb"].append(row)
print("CHECK " + json.dumps(res))
`;
      writeFileSync(join(out, "check.py"), check);
      const c = run(blender!, ["--background", "--factory-startup", "--python", join(out, "check.py"), "--", out, String(report.pipeline.scale)]);
      const line = c.stdout.split("\n").find((l) => l.startsWith("CHECK "));
      assert.ok(line, c.stderr || c.stdout);
      type Row = Record<"color" | "normal" | "roughness" | "metalness" | "emissive", number[]>;
      const res = JSON.parse(line.slice(6)) as { orb: Row[]; plinth: Row[] };
      assert.ok(res.orb.length > 500 && res.plinth.length >= 4, `${res.orb.length} orb, ${res.plinth.length} plinth triangles`);
      const share = (rows: Row[], f: (r: Row) => boolean): number => rows.filter(f).length / rows.length;
      const red = (r: Row): boolean => r.color[0]! > 0.6 && r.color[2]! < 0.4;
      const blue = (r: Row): boolean => r.color[2]! > 0.6 && r.color[0]! < 0.4;
      assert.ok(share(res.orb, blue) < 0.01, `orb triangles baked with the plinth's blue: ${(share(res.orb, blue) * 100).toFixed(2)} %`);
      assert.ok(share(res.orb, red) > 0.97, "the orb bakes red (sRGB, unlit: no lighting in the albedo)");
      assert.ok(share(res.plinth, blue) > 0.9, "the plinth bakes blue");
      assert.ok(share(res.orb, (r) => r.metalness[0]! > 0.9) > 0.97 && share(res.plinth, (r) => r.metalness[0]! < 0.1) > 0.9, "metalness per material");
      assert.ok(share(res.orb, (r) => Math.abs(r.roughness[0]! - 0.25) < 0.05) > 0.97 && share(res.plinth, (r) => Math.abs(r.roughness[0]! - 0.85) < 0.05) > 0.9, "roughness per material");
      // The bumps reach the normal map (tilted texels on the orb), the flat plinth stays flat.
      const tilt = (r: Row): number => Math.hypot(r.normal[0]! - 0.5, r.normal[1]! - 0.5) * 2;
      assert.ok(share(res.orb, (r) => tilt(r) > 0.08) > 0.3, "the orb's bumps are in the normal map");
      assert.ok(share(res.plinth, (r) => tilt(r) < 0.05) > 0.9, "the plinth's normal map is flat");
      // The emissive mask: the orb's brightest emission channel (1.0) on the orb, nothing on the plinth.
      assert.ok(share(res.orb, (r) => r.emissive[0]! > 0.9) > 0.97, "the orb glows in the emissive mask");
      assert.ok(share(res.plinth, (r) => r.emissive[0]! < 0.05) > 0.9, "the plinth does not glow");
      const fullReport = JSON.parse(readFileSync(join(out, "orb.report.json"), "utf8")) as MeshReport;
      assert.equal(fullReport.maps.emissive, "orb/emissive.png");
      const { entry } = importHifiReport(fullReport, (rel) => (existsSync(join(out, rel)) ? readFileSync(join(out, rel)) : undefined));
      assert.equal(entry.maps.emissive?.file, "orb/emissive.png");
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
  it("blender-review fills the sheet with a single view (no empty second column)", { skip: blender ? false : "blender not on PATH (or RGBLOX_BLENDER)" }, () => {
    const out = mkdtempSync(join(tmpdir(), "rgblox-blender-review-"));
    try {
      const m = newMesh("box");
      chamferBox(m, xf([0, 0.5, 0]), [0.5, 0.5, 0.5], 0.1, "x");
      writeFileSync(join(out, "box.obj"), meshToObj(m, "test"));
      const png = join(out, "one.png");
      const scene = {
        out: png,
        cell: 32,
        samples: 1,
        views: [[30, 20]],
        objects: [{ file: join(out, "box.obj"), glow: { color: [1, 0.5, 0.2], strength: 2 }, instances: [{ r: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }] }],
      };
      writeFileSync(join(out, "scene.json"), JSON.stringify(scene));
      const reviewPy = join(dirname(fileURLToPath(import.meta.url)), "../scripts/blender-review.py");
      const r = run(blender!, ["--background", "--factory-startup", "--python", reviewPy, "--", join(out, "scene.json")]);
      assert.equal(r.code, 0, r.stderr.slice(-2000));
      const img = readPng(readFileSync(png));
      assert.deepEqual([img.width, img.height], [32, 32]);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
