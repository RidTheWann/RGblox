import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { HIFI_FORMAT, hifiLayout, renderHifiAsset, type HifiAssetName, type HifiManifest, type MeshAssetEntry } from "../src/core/hifi-assets.ts";
import { emitLuauBuilder } from "../src/core/luau-emit.ts";
import { compileModel3d, MESH_QA_RULES, type BlueprintNode, type Model3dBlueprint, type RojoModelNode } from "../src/core/model3d.ts";
import { compileLightingRig, compileWorld, LIGHTING_PRESETS, type LightingMood } from "../src/core/world.ts";
import { run, which } from "../src/util/exec.ts";
import { cleanup, copyFixture, LUNE_PRELUDE, luneBin, parseResult, runLuneFiles, toolCaller } from "./helpers.ts";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const entries = new Map<string, MeshAssetEntry>();
/**
 * A 64 px render of the asset with every file recorded under made-up ids. It stands for the asset written at its
 * design size, so each part's texel density is scaled back to that size (64 px maps keep the tests fast).
 */
function recorded(name: HifiAssetName): MeshAssetEntry {
  let e = entries.get(name);
  if (!e) {
    e = renderHifiAsset(name, { mapSize: 64, preview: 32 }).entry;
    for (const p of Object.values(e.parts)) p.texelDensity = (p.texelDensity * e.nominalMapSize) / e.mapSize;
    let id = 1000;
    for (const p of Object.values(e.parts)) { p.id = `rbxassetid://${id++}`; p.recordedSha = p.sha256; }
    for (const m of Object.values(e.maps)) { m.id = `rbxassetid://${id++}`; m.recordedSha = m.sha256; }
    entries.set(name, e);
  }
  return clone(e);
}
const manifestOf = (...list: Array<[string, MeshAssetEntry]>): HifiManifest => ({ format: HIFI_FORMAT, assets: Object.fromEntries(list) });
const all = (): HifiManifest => manifestOf(["treasure-chest", recorded("treasure-chest")], ["dungeon-kit", recorded("dungeon-kit")], ["wolf", recorded("wolf")]);
const layoutBp = (name: HifiAssetName): Model3dBlueprint => {
  const l = hifiLayout(name);
  return { name: l.name, ...(l.streamingMode ? { streamingMode: l.streamingMode } : {}), parts: l.nodes as BlueprintNode[] };
};
const nodes = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodes)];
const meshParts = (m: RojoModelNode): RojoModelNode[] => nodes(m).filter((n) => n.className === "MeshPart");
const pos = (n: RojoModelNode): number[] => (n.properties!.CFrame as { CFrame: { position: number[] } }).CFrame.position;
const pivot = (n: RojoModelNode): number[] => {
  const off = (n.properties!.PivotOffset as { CFrame: { position: number[] } }).CFrame.position;
  return pos(n).map((v, i) => Math.round((v + off[i]!) * 1000) / 1000);
};
const codes = (bp: Model3dBlueprint, meshes: HifiManifest): string[] => compileModel3d(bp, { meshes }).qa.issues.map((i) => i.code).filter((c) => c.startsWith("mesh-"));
const one = (node: Record<string, unknown>): Model3dBlueprint => ({ name: "One", parts: [{ kind: "mesh", name: "M", ...node } as BlueprintNode] });

describe("mesh node (ADR-035)", () => {
  it("places recorded meshes as MeshParts with PBR, attributes and their pivot on the mesh origin", () => {
    const res = compileModel3d(layoutBp("treasure-chest"), { meshes: all() });
    assert.equal(res.pendingMeshes, undefined);
    assert.equal(res.qa.grade, "A", JSON.stringify(res.qa.issues));
    const [body, lid] = ["Body", "Lid"].map((n) => meshParts(res.model).find((p) => p.name === n)!);
    assert.equal(body!.properties!.MeshId, "rbxassetid://1000");
    assert.equal(lid!.attributes!.RGbloxMesh, "treasure-chest/lid");
    assert.equal(lid!.properties!.CollisionFidelity, "Hull");
    assert.equal(lid!.properties!.DoubleSided, false);
    // The lid's pivot is its hinge, 2.2 studs up and 1.3 back from the body's base centre.
    assert.deepEqual(pivot(lid!).map((v, i) => Math.round((v - pivot(body!)[i]!) * 1000) / 1000), [0, 2.2, 1.3]);
    assert.ok(pivot(body!).every((v) => Math.abs(v) < 0.01), "base centre on the model origin after auto-grounding");
    const sa = body!.children!.find((c) => c.className === "SurfaceAppearance")!;
    assert.deepEqual(Object.keys(sa.properties!).sort(), ["ColorMap", "MetalnessMap", "NormalMap", "RoughnessMap"]);
  });

  it("leaves unrecorded meshes out and lists them as pending", () => {
    const e = recorded("treasure-chest");
    delete e.parts.lid!.id;
    const res = compileModel3d(layoutBp("treasure-chest"), { meshes: manifestOf(["treasure-chest", e]) });
    assert.deepEqual(res.pendingMeshes, ["Lid (treasure-chest/lid)"]);
    assert.deepEqual(meshParts(res.model).map((p) => p.name), ["Body"]);
    assert.equal(res.qa.grade, "A");
  });

  it("builds the dungeon demo room (31 pieces, torch lights, atomic streaming) and the decorative wolf", () => {
    const room = compileModel3d(layoutBp("dungeon-kit"), { meshes: all() });
    assert.equal(meshParts(room.model).length, 31);
    assert.equal(room.qa.grade, "A", JSON.stringify(room.qa.issues));
    assert.equal(nodes(room.model).filter((n) => n.className === "PointLight").length, 4);
    assert.equal(room.model.properties!.ModelStreamingMode, "Atomic");
    const wolf = compileModel3d(layoutBp("wolf"), { meshes: all() });
    for (const p of meshParts(wolf.model)) assert.deepEqual([p.properties!.CanCollide, p.properties!.CanQuery, p.properties!.CanTouch], [false, false, false]);
    assert.equal(wolf.qa.grade, "A");
  });

  it("refuses to mirror a mesh", () => {
    assert.throws(() => compileModel3d(one({ mesh: "wolf/body", mirror: "x" }), { meshes: all() }), /cannot be mirrored/);
  });

  it("has one failing and one passing fixture per mesh QA rule", () => {
    const good = all();
    const pass = (bp: Model3dBlueprint, code: string): void => assert.ok(!codes(bp, good).includes(code), `${code} passes`);
    const failing: Record<(typeof MESH_QA_RULES)[number], () => void> = {
      "mesh-unknown": () => {
        assert.deepEqual(codes(one({ mesh: "wolf/tail" }), good), ["mesh-unknown"]);
        assert.deepEqual(compileModel3d(one({ mesh: "wolf/body" })).qa.issues.map((i) => i.code), ["mesh-unknown"], "no manifest");
        pass(one({ mesh: "wolf/body" }), "mesh-unknown");
      },
      "mesh-file-qa": () => {
        const m = clone(good);
        m.assets.wolf!.qa.issues.push({ severity: "error", code: "mesh-non-manifold", file: "wolf/body.obj", message: "x" });
        assert.deepEqual(codes(one({ mesh: "wolf/body" }), m), ["mesh-file-qa"]);
        pass(one({ mesh: "wolf/body" }), "mesh-file-qa");
      },
      "mesh-triangle-budget": () => {
        const m = clone(good);
        m.assets.wolf!.parts.body!.triangles = 25000;
        const r = compileModel3d(one({ mesh: "wolf/body" }), { meshes: m });
        assert.deepEqual(r.qa.issues.map((i) => [i.code, i.severity]), [["mesh-triangle-budget", "error"]]);
        m.assets.wolf!.parts.body!.triangles = 16000;
        m.assets.wolf!.class = "hero";
        assert.deepEqual(compileModel3d(one({ mesh: "wolf/body" }), { meshes: m }).qa.issues.map((i) => [i.code, i.severity]), [["mesh-triangle-budget", "warning"]]);
        pass(one({ mesh: "wolf/body" }), "mesh-triangle-budget");
      },
      "mesh-texel-density": () => {
        const scaled: Model3dBlueprint = { name: "Big", parts: [{ kind: "group", name: "G", scale: 2, children: [{ kind: "mesh", name: "M", mesh: "wolf/body" }] } as BlueprintNode] };
        assert.deepEqual(codes(scaled, good), ["mesh-texel-density"]);
        const big = compileModel3d(scaled, { meshes: good });
        assert.ok(meshParts(big.model)[0]!.properties!.Size, "scaled mesh still builds");
        pass(one({ mesh: "wolf/body" }), "mesh-texel-density");
      },
      "mesh-maps-missing": () => {
        const m = clone(good);
        delete m.assets.wolf!.maps.normal.id;
        assert.deepEqual(codes(one({ mesh: "wolf/body" }), m), ["mesh-maps-missing"]);
        const sa = meshParts(compileModel3d(one({ mesh: "wolf/body" }), { meshes: m }).model)[0]!.children!.find((c) => c.className === "SurfaceAppearance")!;
        assert.ok(!("NormalMap" in sa.properties!));
        pass(one({ mesh: "wolf/body" }), "mesh-maps-missing");
      },
      "mesh-stale-id": () => {
        const m = clone(good);
        m.assets.wolf!.parts.body!.recordedSha = "0".repeat(64);
        const r = compileModel3d(one({ mesh: "wolf/body" }), { meshes: m });
        assert.deepEqual(r.qa.issues.map((i) => i.code), ["mesh-stale-id"]);
        assert.deepEqual(r.pendingMeshes, ["M (wolf/body)"]);
        pass(one({ mesh: "wolf/body" }), "mesh-stale-id");
      },
      "mesh-kit-off-grid": () => {
        assert.deepEqual(codes(one({ mesh: "dungeon-kit/wall", pos: [2, 0, 0] }), good), ["mesh-kit-off-grid"]);
        assert.deepEqual(codes(one({ mesh: "dungeon-kit/wall", rot: [0, 45, 0] }), good), ["mesh-kit-off-grid"]);
        pass(one({ mesh: "dungeon-kit/wall", pos: [4, 0, 8], rot: [0, -90, 0] }), "mesh-kit-off-grid");
      },
      "mesh-decorative-collision": () => {
        assert.deepEqual(codes(one({ mesh: "wolf/body", canCollide: true }), good), ["mesh-decorative-collision"]);
        pass(one({ mesh: "treasure-chest/body", canCollide: true }), "mesh-decorative-collision");
      },
      "mesh-emissive-manual": () => {
        // An emissive mask is recorded but not written: the SurfaceAppearance keeps the four maps (ADR-051).
        const m = manifestOf(["af-vault-chest", recorded("af-vault-chest")]);
        const r = compileModel3d(one({ mesh: "af-vault-chest/body" }), { meshes: m });
        assert.deepEqual(r.qa.issues.map((i) => i.code), ["mesh-emissive-manual"]);
        assert.match(r.qa.issues[0]!.message, /EmissiveMaskContent/);
        const sa = meshParts(r.model)[0]!.children!.find((c) => c.className === "SurfaceAppearance")!;
        assert.deepEqual(Object.keys(sa.properties!).sort(), ["ColorMap", "MetalnessMap", "NormalMap", "RoughnessMap"]);
        pass(one({ mesh: "wolf/body" }), "mesh-emissive-manual");
      },
    };
    assert.deepEqual(Object.keys(failing).sort(), [...MESH_QA_RULES].sort());
    for (const f of Object.values(failing)) f();
  });

  it("grades model QA like the other QA (additive)", () => {
    const r = compileModel3d({ name: "Crate", parts: [{ kind: "part", name: "Body", size: [4, 4, 4] }] });
    assert.deepEqual([r.qa.grade, r.qa.score], ["A", 100]);
    const bad = compileModel3d(one({ mesh: "nope/x" }), { meshes: all() });
    assert.deepEqual([bad.qa.grade, bad.qa.score], ["B", 80]);
  });
});

describe("mesh builders (Luau, Rojo)", () => {
  const room = (): RojoModelNode => compileModel3d(layoutBp("treasure-chest"), { meshes: all() }).model;

  it("creates recorded meshes through AssetService and leaves other MeshParts as they were", () => {
    const code = emitLuauBuilder(room(), "chest");
    assert.match(code, /^--!strict\n/);
    assert.match(code, /local AssetService = game:GetService\("AssetService"\)/);
    assert.match(code, /AssetService:CreateMeshPartAsync\(Content\.fromAssetId\(1000\), \{ CollisionFidelity = Enum\.CollisionFidelity\.Box, RenderFidelity = Enum\.RenderFidelity\.Automatic \}\)/);
    assert.match(code, /AssetService:CreateSurfaceAppearanceAsync\(\{ ColorMap = Content\.fromAssetId\(\d+\), MetalnessMap = Content\.fromAssetId\(\d+\), NormalMap = Content\.fromAssetId\(\d+\), RoughnessMap = Content\.fromAssetId\(\d+\) \}\)/);
    assert.doesNotMatch(code, /\.MeshId =|\.ColorMap =/);
    assert.match(code, /\.PivotOffset = CFrame\.new\(/);
    // A hand-written mesh part (no RGbloxMesh) keeps the old output.
    const plain = emitLuauBuilder(compileModel3d({ name: "P", parts: [{ kind: "part", name: "M", shape: "Mesh", size: [1, 1, 1], meshId: "rbxassetid://5", pbr: { colorMap: "rbxassetid://6" } }] }).model, "p");
    assert.doesNotMatch(plain, /AssetService/);
    assert.match(plain, /Instance\.new\("MeshPart"\)/);
    assert.match(plain, /\.ColorMap = "rbxassetid:\/\/6"/);
  });

  it("the Luau builder runs under Lune with stubbed AssetService and Content", { skip: luneBin() ? false : "lune not found" }, () => {
    const stub = `local Content = { fromAssetId = function(id: number) return id end }
local made = { meshes = {}, looks = {} }
local AssetServiceStub = {
	CreateMeshPartAsync = function(_, id, opts)
		table.insert(made.meshes, id)
		local p = Instance.new("MeshPart")
		p.CollisionFidelity = opts.CollisionFidelity
		return p
	end,
	CreateSurfaceAppearanceAsync = function(_, maps)
		local n = 0
		for _ in maps do n += 1 end
		table.insert(made.looks, n)
		return Instance.new("SurfaceAppearance")
	end,
}
local game = { GetService = function(_, name) assert(name == "AssetService") return AssetServiceStub end }
`;
    const builder = emitLuauBuilder(room(), "chest").replace(/^--!strict\n/, "");
    const r = runLuneFiles(
      {
        "Chest.luau": `${LUNE_PRELUDE}${stub}local build = (function()\n${builder}\nend)()\nreturn { build = build, made = made }`,
        "run.luau": `local m = require("./Chest")
local model = m.build(nil)
local out = { meshes = m.made.meshes, looks = m.made.looks, parts = {} }
for _, d in model:GetDescendants() do
	if d:IsA("MeshPart") then
		local pv = d.CFrame * d.PivotOffset
		table.insert(out.parts, { d.Name, tostring(d.CollisionFidelity), math.round(pv.Position.Y * 100) / 100, d:GetAttribute("RGbloxMesh") })
	end
end
print(require("@lune/serde").encode("json", out))
`,
      },
      "run.luau",
    );
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.json, {
      meshes: [1000, 1001],
      looks: [4, 4],
      parts: [
        ["Body", "Enum.CollisionFidelity.Box", 0, "treasure-chest/body"],
        ["Lid", "Enum.CollisionFidelity.Hull", 2.2, "treasure-chest/lid"],
      ],
    });
  });

  it("type-checks under --!strict", { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-mesh-lsp-"));
    try {
      writeFileSync(join(dir, "ChestBuilder.luau"), emitLuauBuilder(room(), "chest"));
      writeFileSync(join(dir, "RoomBuilder.luau"), emitLuauBuilder(compileModel3d(layoutBp("dungeon-kit"), { meshes: all() }).model, "room"));
      const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", "ChestBuilder.luau", "RoomBuilder.luau"], { cwd: dir });
      assert.deepEqual((r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l)), []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rojo builds the .model.json of every mesh layout", { skip: which("rojo") ? false : "rojo not on PATH" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-mesh-rojo-"));
    try {
      const src = join(dir, "src");
      const { mkdirSync } = await import("node:fs");
      mkdirSync(src);
      for (const n of ["treasure-chest", "dungeon-kit", "wolf"] as const) writeFileSync(join(src, `${n}.model.json`), JSON.stringify(compileModel3d(layoutBp(n), { meshes: all() }).model));
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "Meshes", tree: { $path: "src" } }));
      const r = await run(which("rojo")!, ["build", "default.project.json", "-o", "out.rbxm"], { cwd: dir });
      assert.equal(r.code, 0, r.stderr + r.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("model_build mode=meshes", () => {
  it("writes, records (hash-checked) and builds a mesh asset; imports a pipeline report", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller({ baseDir: dir, env: process.env, session: () => { throw new Error("no studio"); } });
      const dry = parseResult(await call("model_build", { mode: "meshes" }));
      assert.match(dry.summary, /^Mesh assets: 5 generated \(0 written\)/);
      assert.ok(!existsSync(join(dir, "assets/meshes")), "dry run writes nothing");
      const w = parseResult(await call("model_build", { mode: "meshes", mesh_asset: "treasure-chest", map_size: 64, write: true }));
      assert.match(w.summary, /^Wrote treasure-chest in assets\/meshes/);
      for (const f of ["manifest.json", "treasure-chest/body.glb", "treasure-chest/lid.obj", "treasure-chest/normal.png", "treasure-chest/preview.png"]) assert.ok(existsSync(join(dir, "assets/meshes", f)), f);
      const again = parseResult(await call("model_build", { mode: "meshes", mesh_asset: "treasure-chest", map_size: 64, write: true }));
      assert.match(again.summary, /^Unchanged:/);
      // Pending until recorded.
      const pending = parseResult(await call("model_build", { mesh_asset: "treasure-chest", format: "luau" }));
      assert.deepEqual(pending.data.pending_meshes, ["Body (treasure-chest/body)", "Lid (treasure-chest/lid)"]);
      const rec = parseResult(await call("model_build", { mode: "meshes", mesh_asset: "treasure-chest", record: { body: "rbxassetid://11", lid: "12", color: "13", normal: "14", roughness: "15", metalness: "16" }, write: true }));
      assert.match(rec.summary, /^Recorded 6 id\(s\) for treasure-chest/);
      const built = parseResult(await call("model_build", { mesh_asset: "treasure-chest", format: "luau" }));
      assert.equal(built.data.pending_meshes, undefined);
      // A dry run reports the builder's length, not its source (ADR-045); the written builder holds the ids.
      assert.equal(built.data.luau, undefined);
      assert.ok((built.data.luau_lines as number) > 10);
      const wroteLuau = parseResult(await call("model_build", { mesh_asset: "treasure-chest", format: "luau", write: true }));
      assert.match(readFileSync(join(dir, wroteLuau.data.file as string), "utf8"), /CreateMeshPartAsync\(Content\.fromAssetId\(12\)/);
      const json = parseResult(await call("model_build", { mesh_asset: "treasure-chest", format: "model.json" }));
      assert.match(String(json.data.mesh_note), /format=luau/);
      // An edited file refuses its id.
      writeFileSync(join(dir, "assets/meshes/treasure-chest/lid.obj"), "# edited\n");
      const refused = parseResult(await call("model_build", { mode: "meshes", mesh_asset: "treasure-chest", record: { lid: "17" }, write: true }));
      assert.ok(refused.isError);
      assert.match(refused.summary, /do not match the manifest/);
      // Import: reuse the chest's own files as an external asset.
      writeFileSync(
        join(dir, "assets/meshes/crate.report.json"),
        JSON.stringify({ format: "rgblox-mesh-report/1", asset: "crate", class: "hero", map_size: 64, parts: [{ name: "body", obj: "treasure-chest/body.obj", glb: "treasure-chest/body.glb", collision: "Box" }], maps: { color: "treasure-chest/color.png", normal: "treasure-chest/normal.png", roughness: "treasure-chest/roughness.png", metalness: "treasure-chest/metalness.png" } }),
      );
      const imp = parseResult(await call("model_build", { mode: "meshes", report: "crate.report.json", write: true }));
      // Held to the same rules: 64 px maps on a hero prop miss its 102.4 px/stud target.
      assert.match(imp.summary, /^Imported crate: 1 part\(s\), QA [A-F]/);
      assert.ok((imp.data.qa_issues as Array<{ code: string }>).some((i) => i.code === "mesh-texel-density"));
      const manifest = JSON.parse(readFileSync(join(dir, "assets/meshes/manifest.json"), "utf8")) as HifiManifest;
      assert.equal(manifest.assets.crate!.parts.body!.triangles, manifest.assets["treasure-chest"]!.parts.body!.triangles);
      const outside = parseResult(await call("model_build", { mode: "meshes", report: "../../package.json" }));
      assert.ok(outside.isError);
      assert.match(outside.summary, /inside assets\/meshes/);
    } finally {
      cleanup(dir);
    }
  });
});

describe("lookdev and cinematic lighting moods (ADR-035)", () => {
  const MOODS: LightingMood[] = ["lookdev-stage", "cinematic-day", "moody-night"];

  it("are realistic, quality-first, bounded and grade A in a world", () => {
    for (const mood of MOODS) {
      const spec = LIGHTING_PRESETS[mood];
      assert.equal(spec.style, "Realistic", mood);
      assert.equal(spec.prioritizeQuality, true, mood);
      assert.ok(spec.bloomIntensity <= 0.5 && Math.abs(spec.ccSaturation) <= 0.15 && (spec.dofFarIntensity ?? 0) <= 0.15, `${mood}: post stack stays subtle`);
      const w = compileWorld({ name: "Stage", biome: "tactical-arena", lighting: mood });
      assert.equal(w.qa.grade, "A", `${mood}: ${JSON.stringify(w.qa.issues)}`);
    }
    // The lookdev stage grades nothing: colours are judged as authored.
    const look = LIGHTING_PRESETS["lookdev-stage"];
    assert.deepEqual([look.ccContrast, look.ccSaturation, look.ccTint, look.sunRaysIntensity, look.cloudCover], [0, 0, "#FFFFFF", 0, 0]);
    assert.ok(LIGHTING_PRESETS["moody-night"].clockTime < 3 && LIGHTING_PRESETS["moody-night"].brightness < 1);
  });

  it("their Luau appliers type-check under --!strict", { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-moods-lsp-"));
    try {
      const files = MOODS.map((m) => {
        writeFileSync(join(dir, `${m}.luau`), compileLightingRig(m).luauApplier);
        return `${m}.luau`;
      });
      const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", ...files], { cwd: dir });
      assert.deepEqual((r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l)), []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rojo builds a world lit by each of them", { skip: which("rojo") ? false : "rojo not on PATH" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-moods-rojo-"));
    try {
      const { mkdirSync } = await import("node:fs");
      mkdirSync(join(dir, "src"));
      for (const m of MOODS) writeFileSync(join(dir, "src", `World_${m}.model.json`), JSON.stringify(compileWorld({ name: "Stage", biome: "tactical-arena", lighting: m }).model));
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "Moods", tree: { $path: "src" } }));
      const r = await run(which("rojo")!, ["build", "default.project.json", "-o", "out.rbxm"], { cwd: dir });
      assert.equal(r.code, 0, r.stderr + r.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
