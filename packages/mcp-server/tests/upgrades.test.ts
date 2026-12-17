import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { decideGuard, GUARD_MATCHER } from "../src/hooks/guard.ts";
import { analyzeModel3d, compileModel3d, proceduralModel, type RojoModelNode } from "../src/core/model3d.ts";
import { ANIM_GENERATOR_NAMES, ANIM_PACK_NAMES, generateClip } from "../src/core/anim-generators.ts";
import { compileAnim, compileAnimGraph } from "../src/core/anim-build.ts";
import { compileClip, type ClipSpec } from "../src/core/anim.ts";
import { LUAU_RUNTIMES } from "../src/luau/runtime.ts";
import { compileVfx, VFX_LOOK_RULES, VFX_PRESET_NAMES, VFX_PRESETS, VFX_TEXTURES } from "../src/core/vfx.ts";
import { FLIPBOOK_GRID, GEN_TEXTURE_NAMES, generatedTextures, recordTexture, renderTextureSet, renderTextureSheet } from "../src/core/vfx-textures.ts";
import { SFX_PRESET_NAMES } from "../src/core/sfx.ts";
import type { ToolResult } from "../src/tools/context.ts";
import { PLAYTEST_ALLOWED_TOOLS } from "../src/verify/playtest.ts";
import { run, which } from "../src/util/exec.ts";
import { compileLightingRig, compileWorld, generateTerrainLuau, LIGHTING_PRESETS, TERRAIN_MATERIALS, TERRAIN_PROFILES, terrainBox, WORLD_BIOMES, type LightingMood } from "../src/core/world.ts";
import { cleanup, copyFixture, fixtures, LUNE_PRELUDE, luneBin, mockContext, parseResult, pkgRoot, runLuneFiles, toolCaller, type MockEnv } from "./helpers.ts";

const TEMPLATES = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "init", "templates");

const MOODS = Object.keys(LIGHTING_PRESETS) as LightingMood[];

describe("world lighting uses LightingStyle, never the deprecated Technology (ADR-015)", () => {
  it("no mood emits Technology in its properties or its Luau applier", () => {
    for (const mood of MOODS) {
      const rig = compileLightingRig(mood);
      assert.equal("Technology" in rig.lightingProps, false, mood);
      assert.doesNotMatch(rig.luauApplier, /Technology/, mood);
      assert.ok(["Realistic", "Soft"].includes(String(rig.lightingProps.LightingStyle)), `${mood} sets LightingStyle`);
      assert.equal(typeof rig.lightingProps.PrioritizeLightingQuality, "boolean", mood);
      if (rig.lightingProps.LightingStyle === "Soft") assert.equal("ShadowSoftness" in rig.lightingProps, false, `${mood}: ShadowSoftness needs Realistic`);
    }
  });

  it("every mood's Luau applier runs under Lune and sets style, quality and wind", { skip: luneBin() ? false : "lune not found" }, () => {
    const files: Record<string, string> = {};
    for (const mood of MOODS) {
      const code = compileLightingRig(mood).luauApplier.replace(/^--!strict\n/, "");
      files[`L_${mood}.luau`] = `${LUNE_PRELUDE}local game = _G.__game\n${code}\nreturn true\n`;
    }
    files["run.luau"] = `local roblox = require("@lune/roblox")
local out = {}
for _, mood in { ${MOODS.map((m) => JSON.stringify(m)).join(", ")} } do
	_G.__game = roblox.Instance.new("DataModel")
	local ok, err = pcall(require, "./L_" .. mood)
	local L = _G.__game:GetService("Lighting")
	local W = _G.__game:GetService("Workspace")
	out[mood] = { ok = ok, err = if ok then nil else tostring(err), style = tostring(L.LightingStyle), prio = L.PrioritizeLightingQuality, wind = { W.GlobalWind.X, W.GlobalWind.Y, W.GlobalWind.Z }, effects = #L:GetChildren() }
end
print(require("@lune/serde").encode("json", out))
`;
    const r = runLuneFiles(files, "run.luau");
    assert.equal(r.status, 0, r.stderr);
    const out = r.json as Record<string, { ok: boolean; err?: string; style: string; prio: boolean; wind: number[]; effects: number }>;
    for (const mood of MOODS) {
      const rig = compileLightingRig(mood);
      const o = out[mood]!;
      assert.equal(o.ok, true, `${mood}: ${o.err}`);
      assert.equal(o.style, `Enum.LightingStyle.${rig.lightingProps.LightingStyle}`, mood);
      assert.equal(o.prio, rig.lightingProps.PrioritizeLightingQuality, mood);
      assert.deepEqual(o.wind, LIGHTING_PRESETS[mood].wind, mood);
      assert.ok(o.effects >= 3, `${mood}: atmosphere, sky and post effects land in Lighting`);
    }
  });
});

describe("smooth voxel terrain scoped to its own box (ADR-015)", () => {
  const FAKE_TERRAIN = `local calls = { clear = 0, fill = {}, write = {}, colors = {}, props = {} }
local terrainObj = {}
function terrainObj.Clear(_self) calls.clear += 1 end
function terrainObj.FillBlock(_self, cf, size, mat)
	table.insert(calls.fill, { pos = { cf.Position.X, cf.Position.Y, cf.Position.Z }, size = { size.X, size.Y, size.Z }, mat = mat.Name })
end
function terrainObj.SetMaterialColor(_self, mat, _color) calls.colors[mat.Name] = true end
function terrainObj.WriteVoxels(_self, region, res, mats, occ)
	local c, s = region.CFrame.Position, region.Size
	local entry = { min = { c.X - s.X / 2, c.Y - s.Y / 2, c.Z - s.Z / 2 }, size = { s.X, s.Y, s.Z }, res = res, mats = {}, cells = 0, frac = 0, bad = 0, dims = { #mats, #mats[1], #mats[1][1] } }
	for x = 1, #mats do for y = 1, #mats[x] do for z = 1, #mats[x][y] do
		local o = occ[x][y][z]
		entry.cells += 1
		if o > 0 and o < 1 then entry.frac += 1 end
		if o < 0 or o > 1 then entry.bad += 1 end
		entry.mats[mats[x][y][z].Name] = true
	end end end
	table.insert(calls.write, entry)
end
local terrain = setmetatable({}, { __index = terrainObj, __newindex = function(_t, k, v) calls.props[k] = if typeof(v) == "Color3" then "color" else v end })
local workspaceObj = { Terrain = terrain }
local game = { GetService = function(_self, _name) return workspaceObj end }
local task = { wait = function() end }
`;

  it("writes smooth voxels inside its box, clears only that box and colours the biome's materials", { skip: luneBin() ? false : "lune not found" }, () => {
    for (const biome of WORLD_BIOMES) {
      const profile = TERRAIN_PROFILES[biome];
      const box = terrainBox({ biome, size: 160 });
      const code = generateTerrainLuau({ biome, size: 160, seed: 7 }).replace(/^--!strict\n/, "");
      const files = {
        "gen.luau": `${LUNE_PRELUDE}${FAKE_TERRAIN}${code}\nreturn calls\n`,
        "run.luau": `print(require("@lune/serde").encode("json", require("./gen")))\n`,
      };
      const r = runLuneFiles(files, "run.luau");
      assert.equal(r.status, 0, `${biome}: ${r.stderr}`);
      const calls = r.json as { clear: number; fill: Array<{ pos: number[]; size: number[]; mat: string }>; write: Array<{ min: number[]; size: number[]; res: number; mats: Record<string, boolean>; cells: number; frac: number; bad: number }>; colors: Record<string, boolean>; props: Record<string, unknown> };
      assert.equal(calls.clear, 0, `${biome}: never Terrain:Clear()`);
      assert.equal(calls.fill.length, 1, biome);
      assert.equal(calls.fill[0]!.mat, "Air", biome);
      const center = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
      assert.deepEqual(calls.fill[0]!.pos, center, `${biome}: clears its own box`);
      assert.deepEqual(calls.fill[0]!.size, [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]], biome);
      let volume = 0;
      const used = new Set<string>();
      let frac = 0;
      for (const w of calls.write) {
        assert.equal(w.res, 4, biome);
        assert.equal(w.bad, 0, `${biome}: occupancy within [0, 1]`);
        for (let i = 0; i < 3; i++) {
          assert.ok(w.min[i]! >= box.min[i]! - 1e-6 && w.min[i]! + w.size[i]! <= box.max[i]! + 1e-6, `${biome}: chunk inside the box`);
          assert.ok(w.min[i]! % 4 === 0, `${biome}: chunk on the voxel grid`);
        }
        volume += w.size[0]! * w.size[1]! * w.size[2]!;
        frac += w.frac;
        for (const m of Object.keys(w.mats)) used.add(m);
      }
      assert.equal(volume, (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]) * (box.max[2] - box.min[2]), `${biome}: chunks tile the box`);
      assert.ok(frac > 50, `${biome}: smooth surface (fractional occupancy)`);
      const allowed = new Set([...Object.values(profile.materials), "Air", "Water"]);
      for (const m of used) assert.ok(allowed.has(m), `${biome}: unexpected material ${m}`);
      assert.ok(used.has(profile.materials.flat), `${biome}: level centre uses ${profile.materials.flat}`);
      for (const m of Object.keys(profile.colors)) assert.ok(calls.colors[m], `${biome}: colours ${m}`);
      if (profile.water) assert.ok(used.has("Water"), `${biome}: has water`);
    }
  });

  it("only names documented terrain materials", () => {
    for (const biome of WORLD_BIOMES) {
      const p = TERRAIN_PROFILES[biome];
      for (const m of [...Object.values(p.materials), ...Object.keys(p.colors)]) assert.ok(TERRAIN_MATERIALS.includes(m), `${biome}: ${m}`);
    }
  });
});

describe("generated world scripts pass the Luau toolchain", () => {
  it("terrain scripts and lighting appliers type-check under --!strict and pass selene", { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-world-lint-"));
    try {
      for (const f of [".luaurc", "stylua.toml", "selene.toml"]) copyFileSync(join(TEMPLATES, f), join(dir, f));
      const files: string[] = [];
      for (const biome of WORLD_BIOMES) {
        writeFileSync(join(dir, `Terrain_${biome}.luau`), generateTerrainLuau({ biome }));
        files.push(`Terrain_${biome}.luau`);
      }
      for (const mood of MOODS) {
        writeFileSync(join(dir, `Lighting_${mood}.luau`), compileLightingRig(mood).luauApplier);
        files.push(`Lighting_${mood}.luau`);
      }
      const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", ...files], { cwd: dir });
      assert.deepEqual((r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l)), []);
      if (which("selene")) {
        // The fixture std is minimal; declare the datatype globals the scripts use (as motion.test.ts does).
        const std = readFileSync(join(fixtures, "selene-std", "roblox.yml"), "utf8");
        const extra = ["Color3", "CFrame", "Vector3", "Region3"].map((g) => `  ${g}:\n    any: true\n`).join("");
        writeFileSync(join(dir, "roblox.yml"), std.replace("globals:\n", `globals:\n${extra}`));
        const terrain = files.filter((f) => f.startsWith("Terrain_"));
        const s = await run(which("selene")!, ["--display-style=quiet", ...terrain], { cwd: dir });
        assert.equal(s.code, 0, s.stdout + s.stderr);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("guard: Studio's subagent tool (ADR-015, threat model T23)", () => {
  it("asks before Studio's subagent outside handoff, says nothing in handoff, ignores other servers", () => {
    const studio = decideGuard({ tool_name: "mcp__plugin_roblox-studio_windows__subagent", tool_input: { type: "playtest", prompt: "check the shop" } });
    assert.equal(studio.decision, "ask");
    assert.match(studio.reason!, /outside RGblox's plan, snapshot and read-back/);
    assert.deepEqual(decideGuard({ tool_name: "mcp__plugin_roblox-studio_windows__subagent", tool_input: {} }, "handoff"), {});
    assert.deepEqual(decideGuard({ tool_name: "mcp__notes__subagent", tool_input: {} }), {});
    assert.ok(new RegExp(GUARD_MATCHER).test("mcp__plugin_roblox-studio_macos__subagent"));
  });
});

describe("verify_playtest: allowlisted tools and input steps (ADR-015)", { skip: luneBin() ? false : "lune not found" }, () => {
  let dir: string;
  let mock: MockEnv;
  let call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
  const scenario = (name: string, steps: unknown[]): string => {
    writeFileSync(join(dir, "tests", "playtest", `${name}.json`), JSON.stringify({ name, steps }));
    return `tests/playtest/${name}.json`;
  };
  const runOne = async (file: string): Promise<{ ok: boolean; steps: Array<{ step: string; ok: boolean; detail?: string }> }> => {
    const r = parseResult(await call("verify_playtest", { scenario: file }));
    return (r.data.results as Array<{ ok: boolean; steps: Array<{ step: string; ok: boolean; detail?: string }> }>)[0]!;
  };
  before(() => {
    dir = copyFixture("native-basic");
    mock = mockContext(dir);
    call = toolCaller(mock.ctx);
  });
  after(async () => {
    await mock.close();
    cleanup(dir);
  });

  it("refuses Studio tools outside the allowlist without calling them", async () => {
    for (const tool of ["subagent", "submit_feedback", "save_place", "generate_mesh", "start_stop_play"]) {
      const res = await runOne(scenario(`refuse_${tool}`, [{ call: tool, args: {} }]));
      assert.equal(res.ok, false, tool);
      assert.match(res.steps[0]!.detail ?? "", /not on the playtest allowlist/, tool);
    }
    assert.equal(mock.calls().filter((c) => ["subagent", "submit_feedback", "save_place", "generate_mesh"].includes(c.name)).length, 0);
    assert.ok(PLAYTEST_ALLOWED_TOOLS.has("user_keyboard_input") && !PLAYTEST_ALLOWED_TOOLS.has("execute_luau"));
  });

  it("drives the character and input tools, with explicit or inferred arguments", async () => {
    const res = await runOne(
      scenario("input", [
        { start_play: {} },
        { move_to: "Workspace.Map" },
        { move_to: { args: { target: "Workspace.Map", speed: 2 } } },
        { keys: [{ type: "press", key: "Space" }] },
        { mouse: { args: { actions: [{ type: "click", x: 10, y: 20 }] } } },
        { stop_play: {} },
      ]),
    );
    assert.equal(res.ok, true, JSON.stringify(res.steps));
    const calls = mock.calls();
    const nav = calls.filter((c) => c.name === "character_navigation");
    assert.deepEqual(nav.map((c) => c.args.target), ["Workspace.Map", "Workspace.Map"]);
    assert.deepEqual(calls.find((c) => c.name === "user_keyboard_input")!.args.actions, [{ type: "press", key: "Space" }]);
    assert.deepEqual(calls.find((c) => c.name === "user_mouse_input")!.args.actions, [{ type: "click", x: 10, y: 20 }]);
  });

  it("says how to give arguments when Studio's schema does not fit the shorthand", async () => {
    const res = await runOne(scenario("position", [{ start_play: {} }, { move_to: [0, 5, 0] }, { stop_play: {} }]));
    assert.equal(res.ok, false);
    assert.match(res.steps[1]!.detail ?? "", /give them explicitly/);
  });

  it("wait_until polls a Luau condition until it holds, and fails after its timeout", async () => {
    const pass = await runOne(
      scenario("wait_pass", [
        { start_play: {} },
        { luau: { datamodel: "Server", code: "workspace:SetAttribute('Ready', true) return 'ok'" } },
        { wait_until: { datamodel: "Server", code: "return workspace:GetAttribute('Ready') == true", timeout: 5, interval: 0.2 } },
        { stop_play: {} },
      ]),
    );
    assert.equal(pass.ok, true, JSON.stringify(pass.steps));
    const started = Date.now();
    const fail = await runOne(scenario("wait_fail", [{ start_play: {} }, { wait_until: { datamodel: "Server", code: "return false", timeout: 1, interval: 0.25 } }, { stop_play: {} }]));
    assert.equal(fail.ok, false);
    assert.match(fail.steps[1]!.detail ?? "", /timed out after 1s/);
    // It keeps checking until the deadline itself, so a 1 s timeout never gives up early.
    const waited = Date.now() - started;
    assert.ok(waited >= 1000, `gave up after ${waited} ms`);
  });
});

describe("model_build: voxels, welded assemblies, shadow and touch budgets (ADR-015)", () => {
  type Node = { name?: string; className: string; properties?: Record<string, unknown>; attributes?: Record<string, unknown>; children?: Node[] };
  const all = (n: Node): Node[] => [n, ...(n.children ?? []).flatMap(all)];
  const PART = new Set(["Part", "WedgePart", "CornerWedgePart", "TrussPart", "MeshPart", "Seat", "VehicleSeat", "SpawnLocation"]);
  const partsOf = (n: Node): Node[] => all(n).filter((x) => PART.has(x.className));
  const size = (p: Node): number[] => (p.properties!.Size as { Vector3: number[] }).Vector3;
  const cube = (ch: string, n: number): string[][] => Array.from({ length: n }, () => Array.from({ length: n }, () => ch.repeat(n)));

  it("a solid voxel grid merges into one box; empty cells stay empty; unknown keys are design errors", () => {
    const one = compileModel3d({ name: "Cube", parts: [{ kind: "voxel", name: "Cube", palette: { a: "#ff0000" }, layers: cube("a", 3) }] });
    const p = partsOf(one.model as Node);
    assert.equal(p.length, 1);
    assert.deepEqual(size(p[0]!), [3, 3, 3]);
    const half = compileModel3d({ name: "Half", parts: [{ kind: "voxel", name: "Half", voxel: 0.5, palette: { a: "#ff0000" }, layers: cube("a", 3) }] });
    assert.deepEqual(size(partsOf(half.model as Node)[0]!), [1.5, 1.5, 1.5]);
    const gaps = compileModel3d({ name: "Gaps", parts: [{ kind: "voxel", name: "Gaps", palette: { a: "#00ff00" }, layers: [["a.a", "a a"]] }] });
    assert.equal(partsOf(gaps.model as Node).length, 2);
    const bad = compileModel3d({ name: "Bad", parts: [{ kind: "voxel", name: "Bad", palette: { a: "#00ff00" }, layers: [["ab"]] }] });
    assert.ok(bad.qa.issues.some((i) => i.code === "voxel-unknown-key" && i.severity === "error"));
  });

  it("a two-colour creature merges into far fewer boxes than voxels, with no z-fighting", () => {
    const layer = (rows: string[]): string[] => rows;
    const slime = compileModel3d({
      name: "Slime",
      parts: [
        {
          kind: "voxel",
          name: "Slime",
          palette: { g: "#4ade80", d: { color: "#166534", material: "SmoothPlastic" }, w: "#ffffff" },
          layers: [layer(["ggggg", "ggggg", "ggggg", "ggggg", "ggggg"]), layer(["ggggg", "gdgdg", "ggggg", "ggggg", "ggggg"]), layer([".ggg.", "ggwgg", "ggggg", "ggggg", ".ggg."])],
        },
      ],
    });
    const voxels = 25 + 25 + 21;
    const parts = partsOf(slime.model as Node);
    assert.ok(parts.length < voxels / 3, `${parts.length} boxes for ${voxels} voxels`);
    assert.equal(slime.qa.issues.filter((i) => i.code === "z-fighting" || i.code === "floating-part").length, 0, JSON.stringify(slime.qa.issues));
  });

  it("a welded assembly unanchors every part but the root, welds them to it and sets PrimaryPart", () => {
    const cart = compileModel3d({
      name: "Cart",
      assembly: "welded",
      parts: [
        { kind: "part", name: "Bed", size: [6, 1, 4], pos: [0, 2, 0] },
        { kind: "part", name: "Wheel", shape: "Cylinder", size: [0.6, 1.6, 1.6], pos: [3, 0.8, 1.5], rot: [0, 90, 0], mirror: "x" },
        { kind: "part", name: "Handle", size: [0.4, 0.4, 3], pos: [0, 2.6, -3] },
      ],
    });
    const model = cart.model as Node;
    const parts = partsOf(model);
    const root = parts.find((p) => p.name === "Bed")!;
    assert.notEqual(root.properties!.Anchored, false);
    for (const p of parts.filter((x) => x !== root)) assert.equal(p.properties!.Anchored, false, p.name);
    const welds = all(model).filter((n) => n.className === "WeldConstraint");
    assert.equal(welds.length, parts.length - 1);
    for (const w of welds) assert.ok(w.attributes!.Rojo_Target_Part0 && w.attributes!.Rojo_Target_Part1, JSON.stringify(w));
    assert.equal(model.attributes!.Rojo_Target_PrimaryPart, root.attributes!.Rojo_Id);
    assert.equal(cart.qa.issues.filter((i) => i.code === "unanchored-part" || i.code === "unwelded-loose-part").length, 0, JSON.stringify(cart.qa.issues));
  });

  it("flags a loose unanchored part in a welded assembly", () => {
    const model = {
      className: "Model",
      attributes: { RGbloxAssembly: "welded" },
      children: [
        { name: "Root", className: "Part", attributes: { Rojo_Id: "r" }, properties: { Size: { Vector3: [4, 1, 4] }, CFrame: { CFrame: { position: [0, 0.5, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } }, children: [{ name: "W", className: "WeldConstraint", attributes: { Rojo_Target_Part0: "r", Rojo_Target_Part1: "a" } }] },
        { name: "Welded", className: "Part", attributes: { Rojo_Id: "a" }, properties: { Anchored: false, Size: { Vector3: [1, 1, 1] }, CFrame: { CFrame: { position: [0, 1.5, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } },
        { name: "Loose", className: "Part", properties: { Anchored: false, Size: { Vector3: [1, 1, 1] }, CFrame: { CFrame: { position: [1, 1.5, 0], orientation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } } },
      ],
    };
    const qa = analyzeModel3d(model);
    const loose = qa.issues.filter((i) => i.code === "unwelded-loose-part");
    assert.equal(loose.length, 1);
    assert.match(loose[0]!.part, /Loose/);
    assert.equal(loose[0]!.severity, "error");
  });

  it("tiny parts stop casting shadows, decorative parts stop touching, and small casters are flagged", () => {
    const m = compileModel3d({
      name: "Decor",
      parts: [
        { kind: "part", name: "Base", size: [10, 1, 10] },
        { kind: "part", name: "Pebble", size: [0.3, 0.2, 0.3], pos: [0, 1.1, 0] },
        { kind: "part", name: "Ribbon", size: [2, 0.1, 0.4], pos: [2, 1.05, 0], canCollide: false, canQuery: false },
        { kind: "part", name: "Bead", size: [0.8, 0.8, 0.8], pos: [-3, 1.4, -3], repeat: { count: 10, step: [0.9, 0, 0] } },
      ],
    });
    const parts = partsOf(m.model as Node);
    assert.equal(parts.find((p) => p.name === "Pebble")!.properties!.CastShadow, false);
    assert.equal(parts.find((p) => p.name === "Base")!.properties!.CastShadow, undefined);
    assert.equal(parts.find((p) => p.name === "Ribbon")!.properties!.CanTouch, false);
    assert.ok(m.qa.issues.some((i) => i.code === "tiny-shadow-caster"), JSON.stringify(m.qa.issues.map((i) => i.code)));
  });

  it("voxel and welded outputs build with Rojo", { skip: which("rojo") ? false : "rojo not on PATH" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-rojo-c1-"));
    try {
      mkdirSync(join(dir, "src"));
      const slime = compileModel3d({ name: "Slime", assembly: "welded", parts: [{ kind: "voxel", name: "Body", palette: { g: "#4ade80", w: "#ffffff" }, layers: [["ggg", "ggg"], ["gwg", "ggg"]] }] });
      writeFileSync(join(dir, "src", "Slime.model.json"), JSON.stringify({ ...slime.model, name: "Slime" }));
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "C1", tree: { $path: "src" } }));
      const r = await run(which("rojo")!, ["build", "default.project.json", "-o", "out.rbxlx"], { cwd: dir });
      assert.equal(r.code, 0, r.stderr + r.stdout);
      const xml = readFileSync(join(dir, "out.rbxlx"), "utf8");
      // Rojo writes resolved refs as referent numbers ("null" when unresolved); a WeldConstraint saves its parts as
      // Part0Internal/Part1Internal.
      assert.match(xml, /<Ref name="Part0Internal">\d+<\/Ref>/);
      assert.match(xml, /<Ref name="Part1Internal">\d+<\/Ref>/);
      assert.match(xml, /<Ref name="PrimaryPart">\d+<\/Ref>/);
      assert.doesNotMatch(xml, /<Ref name="(Part0Internal|Part1Internal|PrimaryPart)">null<\/Ref>/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("model_build format procedural: ProceduralModel generators (ADR-015)", () => {
  type Node = { name?: string; className: string; properties?: Record<string, unknown>; attributes?: Record<string, unknown>; children?: Node[] };
  const crate = (): ReturnType<typeof compileModel3d> =>
    compileModel3d({
      name: "Crate",
      origin: "center",
      parts: [
        { kind: "part", name: "Body", size: [4, 3, 4], color: "#8b5a2b", material: "WoodPlanks" },
        { kind: "part", name: "Band", size: [4.1, 0.4, 4.1], pos: [0, 1, 0], color: "#4b5563", material: "Metal" },
        { kind: "part", name: "Rivet", shape: "Ball", size: [0.3, 0.3, 0.3], pos: [2.05, 1, 1.5], color: "#d1d5db", material: "Metal", canCollide: false, canQuery: false, repeat: { count: 4, step: [0, 0, -1] } },
      ],
    });

  it("wraps the model in a ProceduralModel whose Generator module rebuilds it", () => {
    const res = crate();
    const pm = proceduralModel(res.model, "Crate") as Node;
    assert.equal(pm.className, "ProceduralModel");
    assert.equal(pm.name, "Crate");
    assert.deepEqual((pm.properties!.Size as { Vector3: number[] }).Vector3, analyzeModel3d(res.model).bounds.size);
    const gen = pm.children!.find((c) => c.name === "Generator")!;
    assert.equal(gen.className, "ModuleScript");
    assert.equal(pm.attributes!.Rojo_Target_Generator, gen.attributes!.Rojo_Id);
    const src = String(gen.properties!.Source);
    assert.match(src, /^--!strict\n-- RGblox procedural generator: Crate/);
    assert.match(src, /Generator\.Attributes = \{/);
    assert.match(src, /function Generator\.OnGenerate\(params: any, container: Instance\)/);
    assert.match(src, /Color1 = Color3\.fromRGB\(139, 90, 43\)/, "the largest colour is the first palette slot");
  });

  it("regenerates under Lune: recolours from attributes, drops details, scales with Size", { skip: luneBin() ? false : "lune not found" }, () => {
    const pm = proceduralModel(crate().model, "Crate") as Node;
    const base = (pm.properties!.Size as { Vector3: number[] }).Vector3;
    const src = String(pm.children!.find((c) => c.name === "Generator")!.properties!.Source).replace(/^--!strict\n/, "");
    const r = runLuneFiles(
      {
        "Gen.luau": LUNE_PRELUDE + src,
        "run.luau": `local roblox = require("@lune/roblox")
local G = require("./Gen")
local function gen(attrs, size)
	local folder = roblox.Instance.new("Folder")
	local a = table.clone(G.Attributes)
	for k, v in attrs do a[k] = v end
	G.OnGenerate({ Attributes = a, Size = size }, folder)
	local parts, wood, body = 0, 0, nil
	for _, d in folder:GetDescendants() do
		if d:IsA("BasePart") then
			parts += 1
			if d.Name == "Body" then body = d end
		end
	end
	return { parts = parts, color = { math.round(body.Color.R * 255), math.round(body.Color.G * 255), math.round(body.Color.B * 255) }, size = { body.Size.X, body.Size.Y, body.Size.Z } }
end
local base = roblox.Vector3.new(${base.join(", ")})
print(require("@lune/serde").encode("json", {
	plain = gen({}, base),
	red = gen({ Color1 = roblox.Color3.fromRGB(200, 30, 30) }, base),
	lean = gen({ Detail = false }, base),
	big = gen({}, base * 2),
}))
`,
      },
      "run.luau",
    );
    assert.equal(r.status, 0, r.stderr);
    const out = r.json as Record<string, { parts: number; color: number[]; size: number[] }>;
    assert.equal(out.plain!.parts, 6);
    assert.deepEqual(out.plain!.color, [139, 90, 43]);
    assert.deepEqual(out.red!.color, [200, 30, 30]);
    assert.equal(out.lean!.parts, 2, "the four rivets are detail");
    assert.deepEqual(out.big!.size.map((v) => Math.round(v * 1000) / 1000), [8, 6, 8]);
  });

  it("the generator type-checks under --!strict and Rojo resolves the Generator ref", { skip: which("rojo") && which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "rojo or luau-lsp missing" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-proc-"));
    try {
      mkdirSync(join(dir, "src"));
      const pm = proceduralModel(crate().model, "Crate") as Node;
      writeFileSync(join(dir, "src", "Crate.model.json"), JSON.stringify(pm));
      writeFileSync(join(dir, "default.project.json"), JSON.stringify({ name: "P", tree: { $path: "src" } }));
      const r = await run(which("rojo")!, ["build", "default.project.json", "-o", "out.rbxlx"], { cwd: dir });
      assert.equal(r.code, 0, r.stderr + r.stdout);
      assert.match(readFileSync(join(dir, "out.rbxlx"), "utf8"), /<Ref name="Generator">\d+<\/Ref>/);
      for (const f of [".luaurc"]) copyFileSync(join(TEMPLATES, f), join(dir, f));
      writeFileSync(join(dir, "Gen.luau"), String(pm.children!.find((c) => c.name === "Generator")!.properties!.Source));
      const a = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", "Gen.luau"], { cwd: dir });
      assert.deepEqual((a.stdout + a.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l)), []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("builder dry runs return QA and counts without the compiled tree (ADR-036 B1)", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller({ baseDir: dir, env: process.env, session: () => { throw new Error("no Studio"); } });
      const dryRuns: Array<[string, Record<string, unknown>]> = [
        ["model_build", { template: "stylized-weapon", format: "model.json" }],
        ["world_build", { biome: "tropical-island", format: "model.json" }],
        ["vfx_build", { preset: "burn", format: "model.json" }],
        ["gui_build", { template: "hud", format: "model.json" }],
      ];
      for (const [tool, args] of dryRuns) {
        const dry = parseResult(await call(tool, args));
        assert.equal(dry.isError, false, `${tool}: ${dry.summary}`);
        assert.equal(dry.data.dry_run, true, tool);
        assert.equal(dry.data.model, undefined, `${tool}: no tree in a dry run`);
        assert.ok(dry.data.qa, `${tool}: the QA stays`);
      }
    } finally {
      cleanup(dir);
    }
  });

  it("model_build format=procedural writes the ProceduralModel into the map", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller({ baseDir: dir, env: process.env, session: () => { throw new Error("no Studio"); } });
      const dry = parseResult(await call("model_build", { template: "stylized-weapon", format: "procedural" }));
      assert.equal(dry.isError, false, dry.summary);
      assert.match(dry.summary, /procedural/);
      const w = parseResult(await call("model_build", { template: "stylized-weapon", format: "procedural", write: true }));
      assert.equal(w.isError, false, w.summary);
      const file = JSON.parse(readFileSync(join(dir, String(w.data.file)), "utf8")) as Node;
      assert.equal(file.className, "ProceduralModel");
    } finally {
      cleanup(dir);
    }
  });
});

describe("world_build: four new biomes and lighting QA (ADR-015)", () => {
  const NEW = ["desert-canyon", "snowy-peaks", "volcanic-crater", "enchanted-forest"] as const;

  it("adds four biomes that compile at grade A with a spawn, a landmark, terrain and a mood", () => {
    assert.equal(WORLD_BIOMES.length, 10);
    for (const biome of NEW) {
      assert.ok(WORLD_BIOMES.includes(biome), biome);
      const w = compileWorld({ biome });
      assert.equal(w.qa.grade, "A", `${biome}: ${JSON.stringify(w.qa.issues)}`);
      assert.equal(w.biome, biome);
      assert.ok(w.terrainScript && /WriteVoxels/.test(w.terrainScript), biome);
      assert.ok(TERRAIN_PROFILES[biome], biome);
    }
    assert.equal(compileWorld({ biome: "snowy-peaks" }).lightingMood, "arctic-crisp");
    assert.equal(compileWorld({ biome: "volcanic-crater" }).lightingMood, "volcanic-ember");
  });

  it("flags ShadowSoftness on Soft lighting and any attempt to set the deprecated Technology", () => {
    const soft = compileWorld({ biome: "fashion-plaza", lightingOverrides: { shadowSoftness: 0.7 } });
    assert.ok(soft.qa.issues.some((i) => i.code === "shadow-softness-ignored"), JSON.stringify(soft.qa.issues));
    const tech = compileWorld({ biome: "tropical-island", lightingOverrides: { technology: "Future" } });
    assert.ok(tech.qa.issues.some((i) => i.code === "deprecated-lighting-technology"));
    assert.doesNotMatch(tech.lightingRig.luauApplier, /Technology/);
    const clean = compileWorld({ biome: "tropical-island" });
    assert.equal(clean.qa.issues.filter((i) => i.code === "shadow-softness-ignored" || i.code === "deprecated-lighting-technology").length, 0);
  });
});

describe("anim_build: fifteen generators, three packs, directional locomotion (ADR-015)", () => {
  const NEW_GENS = ["crouch", "crouch-walk", "roll", "dash", "swim", "sit", "strafe-left", "strafe-right", "walk-back", "kick", "spin-attack", "ground-slam", "cast", "death", "victory"] as const;

  it("every new generator reaches grade A in every style on R15 and R6", () => {
    for (const gen of NEW_GENS) {
      assert.ok((ANIM_GENERATOR_NAMES as string[]).includes(gen), gen);
      for (const style of ["smooth", "snappy", "weighty"] as const) {
        for (const rig of ["R15", "R6"] as const) {
          const res = compileAnim({ generator: gen, style, rig });
          const qa = res.clips[0]!.qa;
          assert.equal(qa.grade, "A", `${gen} ${style} ${rig}: ${JSON.stringify(qa.issues)}`);
        }
      }
    }
  });

  it("gaits mark each foot contact, attacks mark their hit, and the new packs compile", () => {
    for (const gen of ["crouch-walk", "strafe-left", "strafe-right", "walk-back"] as const) {
      assert.deepEqual((generateClip(gen).markers ?? []).filter((m) => m.name === "Footstep").map((m) => m.value).sort(), ["L", "R"], gen);
    }
    assert.deepEqual((generateClip("walk", { mirror: true }).markers ?? []).map((m) => m.value), ["L", "R"], "mirroring swaps the foot");
    for (const gen of ["kick", "spin-attack"] as const) assert.ok((generateClip(gen).markers ?? []).some((m) => m.name === "Hit"), gen);
    assert.ok((generateClip("ground-slam").markers ?? []).some((m) => m.name === "Slam"));
    assert.deepEqual((generateClip("cast").markers ?? []).map((m) => m.name), ["Charge", "Release"]);
    assert.ok((generateClip("death").markers ?? []).some((m) => m.name === "Hold"), "death freezes on its last pose");
    for (const pack of ["movement-plus", "martial", "mage"] as const) {
      assert.ok((ANIM_PACK_NAMES as string[]).includes(pack), pack);
      const res = compileAnim({ pack });
      assert.ok(res.clips.length >= 3, pack);
      for (const c of res.clips) assert.equal(c.qa.grade, "A", `${pack}/${c.name}`);
    }
  });

  it("full turns stay one turn at any intensity, and QA measures the rotation a key-to-key slerp turns through", () => {
    const rootAxis = (gen: "roll" | "spin-attack", axis: 0 | 1, intensity: number): number[] =>
      generateClip(gen, { intensity }).keyframes.map((k) => k.poses.root?.rot?.[axis] ?? 0);
    assert.equal(Math.min(...rootAxis("roll", 0, 2)), -360);
    assert.equal(Math.max(...rootAxis("spin-attack", 1, 0.5)), 360);
    const spin = (dt: number): ClipSpec => ({ name: "Spin", rig: "R15", keyframes: [0, 90, 180, 270, 360].map((y, i) => ({ t: i * dt, poses: { root: { rot: [0, y, 0] } } })) });
    assert.deepEqual(compileClip(spin(0.07)).qa.issues, [], "90 degrees per 0.07 s is 1286 deg/s");
    assert.ok(compileClip(spin(0.03)).qa.issues.some((i) => i.code === "pose-snap"), "90 degrees per 0.03 s is 3000 deg/s");
    const reach = (x: number): ClipSpec => ({ name: "Reach", rig: "R15", keyframes: [{ t: 0, poses: { "upperArm.R": { rot: [0, 0, 0] } } }, { t: 1, poses: { "upperArm.R": { rot: [x, 0, 0] } } }] });
    assert.deepEqual(compileClip(reach(185)).qa.issues, [], "an arm range of -110..190 includes 185, which reads back as -175");
    assert.ok(compileClip(reach(200)).qa.issues.some((i) => i.code === "joint-limit"));
    const smash: ClipSpec = { name: "Smash", rig: "R15", category: "combat", priority: "Action", keyframes: [{ t: 0, poses: { "upperArm.R": { rot: [0, 0, 0] } } }, { t: 0.3, poses: { "upperArm.R": { rot: [120, 0, 0] } } }], markers: [{ t: 0.3, name: "Slam" }] };
    // One arm alone is also single-limb-motion (ADR-041); the point here is that Slam counts as the strike marker.
    assert.deepEqual(compileClip(smash).qa.issues.map((i) => i.code).filter((c) => c !== "single-limb-motion"), ["missing-anticipation"], "Slam marks a strike like Hit");
  });

  it("directionState reads movement against the facing direction", { skip: luneBin() ? false : "lune not found" }, () => {
    const r = runLuneFiles(
      {
        "AnimGraph.luau": LUAU_RUNTIMES.AnimGraph,
        "check.luau": `local A = require("./AnimGraph")
local V = require("@lune/roblox").Vector3
local look = V.new(0, 0, -1)
print(require("@lune/serde").encode("json", {
	A.directionState(V.new(0, 0, -1), look),
	A.directionState(V.new(0, 0, 1), look),
	A.directionState(V.new(1, 0, 0), look),
	A.directionState(V.new(-1, 0, 0), look),
	A.directionState(V.new(0, 0, 0), look),
	A.directionState(V.new(0.3, 0, -0.95), look),
}))
`,
      },
      "check.luau",
    );
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.json, ["forward", "back", "right", "left", "idle", "forward"]);
  });

  it("a graph with movement-plus swims, crouches, sits, strafes and backpedals; rolls and dashes are actions", () => {
    const g = compileAnimGraph({ name: "Hero", packs: ["locomotion", "movement-plus"] }, { runtime: ["ReplicatedStorage", "Shared", "RGblox"], animations: ["ReplicatedStorage", "Shared", "Animations"] });
    const states = g.config.states as Record<string, { directional?: Record<string, string> }>;
    assert.deepEqual(states.Ground!.directional, { back: "WalkBack", left: "StrafeLeft", right: "StrafeRight" });
    for (const s of ["Swim", "Crouch", "Sit"]) assert.ok(states[s], s);
    assert.deepEqual(Object.keys(g.config.actions as object).sort(), ["Dash", "Roll"]);
    assert.match(g.configLuau, /directional: \{ \[string\]: string \}\?/);
    assert.equal((states.Ground as { directionalSpeed?: number }).directionalSpeed, 8);
    const martial = compileAnimGraph({ packs: ["locomotion", "martial"], sfx: true }, { runtime: ["ReplicatedStorage", "RGblox"], animations: ["ReplicatedStorage", "Animations"] });
    assert.equal((martial.config.actions as Record<string, { hold?: boolean }>).Death!.hold, true);
    assert.match(martial.markers.Slam!, /^impact-shockwave@LeftFoot;sfx:hit-heavy@LeftFoot$/);
    assert.match(LUAU_RUNTIMES.AnimGraph, /GetMarkerReachedSignal\("Hold"\)/);
    const mage = compileAnimGraph({ packs: ["mage"], sfx: true }, { runtime: ["ReplicatedStorage", "RGblox"], animations: ["ReplicatedStorage", "Animations"] });
    assert.equal(mage.markers.Charge, "charge-up@RightHand");
    assert.equal(mage.markers.Release, "stop:charge-up;sfx:magic-cast@RightHand");
  });
});

describe("vfx_build: eight presets, wind-following weather, projectiles (ADR-015)", () => {
  const NEW_VFX = ["charge-up", "water-splash", "stun-stars", "burn", "electric-shock", "poof", "loot-beam", "fireworks"] as const;
  const nodesOf = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodesOf)];
  const particlesOf = (n: RojoModelNode): RojoModelNode[] => nodesOf(n).filter((x) => x.className === "ParticleEmitter");
  const keyValues = (seq: unknown): number[] => ((seq as { NumberSequence?: { keypoints?: Array<{ value: number }> } } | undefined)?.NumberSequence?.keypoints ?? []).map((k) => k.value);

  it("adds eight presets that compile with no QA issues and name SFX cues that exist", () => {
    for (const preset of NEW_VFX) {
      assert.ok((VFX_PRESET_NAMES as string[]).includes(preset), preset);
      const res = compileVfx({ preset });
      assert.deepEqual(res.qa.issues, [], preset);
      for (const ev of VFX_PRESETS[preset].timeline ?? []) if (ev.cue) assert.ok((SFX_PRESET_NAMES as string[]).includes(ev.cue), `${preset}: cue ${ev.cue}`);
    }
  });

  it("weather and smoke follow Workspace.GlobalWind, and VelocityParallel streaks stretch along their travel", () => {
    for (const [preset, emitter] of [["rain", "Drops"], ["snow", "Flakes"], ["storm", "Rain"], ["campfire", "Smoke"], ["burn", "Smoke"]] as const) {
      const e = particlesOf(compileVfx({ preset }).model).find((n) => n.name === emitter);
      assert.ok(e, `${preset}.${emitter}`);
      assert.equal(e.properties?.WindAffectsDrag, true, `${preset}.${emitter}`);
      assert.ok(Number(e.properties?.Drag) > 0, `${preset}.${emitter}: wind applies only with Drag > 0`);
    }
    let streaks = 0;
    for (const preset of VFX_PRESET_NAMES) {
      for (const e of particlesOf(compileVfx({ preset }).model)) {
        if (e.properties?.Orientation !== "VelocityParallel" || e.properties?.Squash === undefined) continue;
        streaks++;
        assert.ok(Math.max(...keyValues(e.properties.Squash)) <= 0, `${preset}.${e.name}: VelocityParallel needs a negative Squash`);
      }
    }
    assert.ok(streaks >= 6, `expected the streak emitters to be checked, found ${streaks}`);
  });

  it("area emitters spawn from a part: no shaped emitter sits under an Attachment (it would emit from a point)", () => {
    let volumes = 0;
    for (const preset of VFX_PRESET_NAMES) {
      const visit = (n: RojoModelNode, parent?: RojoModelNode): void => {
        if (n.className === "ParticleEmitter" && n.properties?.Shape !== undefined) assert.equal(parent?.className, "Part", `${preset}.${n.name} must sit on a part`);
        for (const c of n.children ?? []) visit(c, n);
      };
      const model = compileVfx({ preset }).model;
      visit(model);
      volumes += nodesOf(model).filter((n) => n.className === "Part" && /Volume$/.test(n.name ?? "")).length;
    }
    assert.equal(volumes, 19, "rain Drops, storm Rain, Wind and Leaves, falling-leaves Leaves, Big and Specks, revive Feathers, lightning-tornado Arcs, Debris and Sparks, lightning-dash Spikes, Arcs and Sparks, burn Flames, Smoke and Licks, ultimate-impact Inflow and void-slash Pull emit from welded volume parts");
    const rain = nodesOf(compileVfx({ preset: "rain" }).model);
    const vol = rain.find((n) => n.name === "DropsVolume")!;
    assert.deepEqual((vol.properties?.Size as { Vector3: number[] }).Vector3, [60, 1, 60]);
    assert.deepEqual((vol.properties?.CFrame as { CFrame: { position: number[] } }).CFrame.position, [0, 30, 0]);
    assert.ok(rain.some((n) => n.className === "WeldConstraint" && n.name === "DropsVolumeWeld"));
  });

  it("QA flags squash against VelocityParallel and wind without drag; flipbooks can blend frames", () => {
    // One-emitter fixtures also draw the look rules (ADR-039); these cases check the technical rules only.
    const tech = (qa: { issues: Array<{ code: string }> }): string[] => qa.issues.map((i) => i.code).filter((c) => !VFX_LOOK_RULES.includes(c));
    const sq = compileVfx({ name: "Streak", loop: true, emitters: [{ name: "Streak", rate: 5, orientation: "VelocityParallel", squash: 2 }] });
    assert.deepEqual(tech(sq.qa), ["squash-orientation"]);
    const wind = compileVfx({ name: "Drift", loop: true, emitters: [{ name: "Drift", rate: 5, windAffectsDrag: true }] });
    assert.deepEqual(tech(wind.qa), ["wind-without-drag"]);
    const flip = compileVfx({ name: "Flip", loop: true, emitters: [{ name: "Flip", rate: 5, flipbook: { layout: "Grid4x4", blend: true } }] });
    assert.equal(particlesOf(flip.model)[0]!.properties?.FlipbookBlendFrames, true);
    assert.deepEqual(tech(flip.qa), []);
  });

  it("look rules (ADR-039): a placeholder effect is not grade A, a crafted one is, and each rule fires alone", () => {
    const codes = (spec: Parameters<typeof compileVfx>[0]): string[] => compileVfx(spec).qa.issues.map((i) => i.code).sort();
    // The slop: one grey sticker that pops in on frame 0 and blinks out.
    const slop = compileVfx({ name: "Slop", duration: 1, emitters: [{ name: "Blob", burst: 10, rate: 0, lifetime: [1, 1], speed: [5, 5], size: 1, transparency: 0, color: "#888888" }], timeline: [{ t: 0, type: "burst", target: "Blob" }] });
    assert.notEqual(slop.qa.grade, "A");
    assert.deepEqual(slop.qa.issues.map((i) => i.code).sort(), ["vfx-pop-out", "vfx-single-beat", "vfx-static-particle", "vfx-thin-layering"]);
    // Three staged layers with a hot core, curves, fades and ranges: clean.
    type Spec = Parameters<typeof compileVfx>[0];
    const layer = (name: string, color: string): NonNullable<Spec["emitters"]>[number] => ({ name, burst: 8, rate: 0, lifetime: [0.4, 0.7], speed: [4, 9], size: [[0, 0.5], [1, 0]], color });
    const good: Spec = {
      name: "Good",
      duration: 1,
      emitters: [layer("Core", "#ffffff"), layer("Body", "#ff7a1a"), layer("Smoke", "#3a2a22")],
      timeline: [{ t: 0, type: "burst", target: "Core" }, { t: 0.05, type: "burst", target: "Body" }, { t: 0.15, type: "burst", target: "Smoke" }],
    };
    assert.deepEqual(codes(good), []);
    assert.equal(compileVfx(good).qa.grade, "A");
    // Each rule alone.
    const em = good.emitters!;
    assert.deepEqual(codes({ ...good, emitters: em.slice(0, 2), timeline: good.timeline!.slice(0, 2) }), ["vfx-thin-layering"]);
    assert.deepEqual(codes({ ...good, timeline: good.timeline!.map((ev) => ({ ...ev, t: 0 })) }), ["vfx-single-beat"]);
    assert.deepEqual(codes({ ...good, emitters: em.map((e) => ({ ...e, color: "#ff7a1a" })) }), ["vfx-flat-colour"]);
    assert.deepEqual(codes({ ...good, emitters: em.map((e) => ({ ...e, lifetime: [0.5, 0.5] as [number, number], speed: [6, 6] as [number, number] })) }), ["vfx-no-variation"]);
    assert.deepEqual(codes({ ...good, emitters: [{ ...em[0]!, size: [[0, 0.5], [1, 0.5]], transparency: [[0, 0], [1, 0.2]] }, ...em.slice(1)] }), ["vfx-pop-out"]);
    assert.deepEqual(codes({ ...good, emitters: [{ ...em[0]!, size: 0.5, transparency: 0.2 }, ...em.slice(1)] }), ["vfx-pop-out", "vfx-static-particle"]);
    // Unset transparency fades over the last fifth, so a default emitter never blinks out.
    const plain = particlesOf(compileVfx({ name: "Plain", loop: true, emitters: [{ name: "P", rate: 5 }] }).model)[0]!;
    assert.deepEqual((plain.properties?.Transparency as { NumberSequence: { keypoints: Array<{ value: number }> } }).NumberSequence.keypoints.map((k) => k.value), [0, 0, 1]);
  });

  it("VfxPlayer._projectileStep moves toward the target, arcs, and reports arrival", { skip: luneBin() ? false : "lune not found" }, () => {
    const r = runLuneFiles(
      {
        "VfxPlayer.luau": LUAU_RUNTIMES.VfxPlayer,
        "check.luau": `local V = require("./VfxPlayer")
local Vector3 = require("@lune/roblox").Vector3
local from, to = Vector3.new(0, 0, 0), Vector3.new(10, 0, 0)
local out = {}
out.half = { V._projectileStep(from, to, 0, 20, 0.25, 0) }
out.arrive = { V._projectileStep(from, to, 5, 20, 0.3, 0) }
out.arc = { V._projectileStep(from, to, 0, 20, 0.25, 4) }
out.here = { V._projectileStep(from, from, 0, 20, 0.1, 0) }
print(require("@lune/serde").encode("json", out))
`,
      },
      "check.luau",
    );
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.json, { half: [5, 0, 0, 5, false], arrive: [10, 0, 0, 10, true], arc: [5, 4, 0, 5, false], here: [0, 0, 0, 0, true] });
    assert.match(LUAU_RUNTIMES.VfxPlayer, /function VfxPlayer\.projectile\(/);
  });
});

describe("vfx_build: generated particle texture sheets (ADR-016)", () => {
  const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
  const nodesOf = (n: RojoModelNode): RojoModelNode[] => [n, ...(n.children ?? []).flatMap(nodesOf)];
  const emitter = (model: RojoModelNode, name: string): RojoModelNode => nodesOf(model).find((n) => n.className === "ParticleEmitter" && n.name === name)!;

  it("every texture is a deterministic sheet: an exact grid multiple, transparent cell borders, soft alpha, distinct frames", () => {
    for (const name of GEN_TEXTURE_NAMES) {
      const a = renderTextureSheet(name);
      assert.equal(sha(a.png), sha(renderTextureSheet(name).png), `${name}: same bytes`);
      const [cols, rows] = FLIPBOOK_GRID[a.layout];
      assert.equal(a.width, cols * a.cell, name);
      assert.equal(a.height, rows * a.cell, name);
      assert.ok(a.pad >= 4, `${name}: spacing between frames`);
      const cellHashes: string[] = [];
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          let max = 0;
          let soft = 0;
          let lit = 0;
          const alphas: number[] = [];
          for (let y = 0; y < a.cell; y++) {
            for (let x = 0; x < a.cell; x++) {
              const al = a.rgba[((cy * a.cell + y) * a.width + cx * a.cell + x) * 4 + 3]!;
              alphas.push(al);
              const border = x < a.pad || y < a.pad || x >= a.cell - a.pad || y >= a.cell - a.pad;
              if (border) assert.equal(al, 0, `${name} cell ${cx},${cy}: border pixel ${x},${y} must be transparent`);
              if (al > 0) lit++;
              if (al > 0 && al < 255) soft++;
              max = Math.max(max, al);
            }
          }
          assert.ok(max >= 200, `${name} cell ${cx},${cy}: peak alpha ${max}`);
          assert.ok(soft / lit > 0.05, `${name} cell ${cx},${cy}: edges fall off softly (${soft}/${lit})`);
          cellHashes.push(sha(Uint8Array.from(alphas)));
        }
      }
      assert.equal(new Set(cellHashes).size, cellHashes.length, `${name}: every frame differs`);
    }
  });

  it("the manifest records each sheet's grid and pixels; record keeps an id only for the same pixels", () => {
    const set = renderTextureSet();
    assert.deepEqual(Object.keys(set.manifest.textures).sort(), [...GEN_TEXTURE_NAMES].sort());
    const flame = set.manifest.textures.flame!;
    assert.equal(flame.layout, "Grid4x4");
    assert.equal(flame.frames, 16);
    assert.equal(flame.png, sha(set.files.flame!));
    const rec = recordTexture(set.manifest, "flame", set.files.flame!, "555");
    assert.equal(rec.textures.flame!.asset, "rbxassetid://555");
    assert.throws(() => recordTexture(set.manifest, "flame", set.files.star!, "rbxassetid://1"), /does not match/);
    assert.throws(() => recordTexture(set.manifest, "flame", set.files.flame!, "rbxassetid://0"), /not an asset id/);
    assert.equal(renderTextureSet(rec).manifest.textures.flame!.asset, "rbxassetid://555", "unchanged pixels keep the id");
    const stale = { ...rec, textures: { ...rec.textures, flame: { ...rec.textures.flame!, recordedPixels: "0".repeat(64) } } };
    const redone = renderTextureSet(stale);
    assert.equal(redone.manifest.textures.flame!.asset, undefined);
    assert.deepEqual(redone.dropped, ["flame"]);
  });

  it("presets use a recorded sheet with its flipbook settings, else their built-in texture", () => {
    const set = renderTextureSet();
    let m = recordTexture(set.manifest, "flame", set.files.flame!, "rbxassetid://555");
    m = recordTexture(m, "star", set.files.star!, "rbxassetid://777");
    m = recordTexture(m, "smoke-puff", set.files["smoke-puff"]!, "rbxassetid://888");
    const generated = generatedTextures(m);
    assert.deepEqual(Object.keys(generated).sort(), ["flame", "smoke-puff", "star"]);
    const burn = compileVfx({ preset: "burn", generated });
    const flames = emitter(burn.model, "Flames");
    assert.equal(flames.properties?.Texture, "rbxassetid://555");
    assert.equal(flames.properties?.FlipbookLayout, "Grid4x4");
    assert.equal(flames.properties?.FlipbookMode, "Loop");
    assert.deepEqual(burn.qa.issues, []);
    const stars = emitter(compileVfx({ preset: "stun-stars", generated }).model, "Stars");
    assert.equal(stars.properties?.Texture, "rbxassetid://777");
    assert.equal(stars.properties?.FlipbookLayout, "Grid2x2");
    assert.equal(stars.properties?.FlipbookStartRandom, true);
    const puffs = emitter(compileVfx({ preset: "poof", generated }).model, "Puffs");
    assert.equal(puffs.properties?.FlipbookMode, "OneShot");
    assert.equal(emitter(compileVfx({ preset: "burn" }).model, "Flames").properties?.Texture, VFX_TEXTURES.fire, "unrecorded: built-in fire");
    let uses = 0;
    for (const preset of VFX_PRESET_NAMES) for (const e of VFX_PRESETS[preset].emitters) if (e.generated) uses++;
    assert.ok(uses >= 10, `presets that can use generated sheets: ${uses}`);
  });

  it("beams and trails take a recorded ribbon sheet stretched once along them, and stay plain until then", () => {
    const set = renderTextureSet();
    const generated = generatedTextures(recordTexture(set.manifest, "swoosh", set.files.swoosh!, "rbxassetid://47"));
    const emitters = [
      { name: "Blade", type: "beam" as const, generated: "swoosh" as const, from: [-3, 0, 0] as [number, number, number], to: [3, 0, 0] as [number, number, number], width: [1, 2] as [number, number] },
      { name: "Wake", type: "trail" as const, generated: "swoosh" as const, from: [0, 1, 0] as [number, number, number], to: [0, -1, 0] as [number, number, number] },
    ];
    const up = compileVfx({ emitters, generated });
    for (const n of ["Blade", "Wake"]) {
      const node = nodesOf(up.model).find((x) => x.name === n && (x.className === "Beam" || x.className === "Trail"))!;
      assert.equal(node.properties?.Texture, "rbxassetid://47", n);
      assert.equal(node.properties?.TextureMode, "Stretch", n);
    }
    const plain = nodesOf(compileVfx({ emitters }).model).find((x) => x.className === "Beam")!;
    assert.equal(plain.properties?.Texture, undefined);
    assert.equal(renderTextureSheet("swoosh").layout, "None");
  });

  it("vfx_build mode=textures renders the sheets, records an id, and builds use it", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller({ baseDir: dir, env: process.env, session: () => { throw new Error("no Studio"); } });
      const dry = parseResult(await call("vfx_build", { mode: "textures" }));
      assert.equal(dry.isError, false, dry.summary);
      assert.match(dry.summary, new RegExp(`^Dry run particle textures: ${GEN_TEXTURE_NAMES.length} sheets`));
      assert.equal(existsSync(join(dir, "assets/vfx/textures/flame.png")), false);
      const w = parseResult(await call("vfx_build", { mode: "textures", write: true }));
      assert.equal(w.isError, false, w.summary);
      assert.ok(existsSync(join(dir, "assets/vfx/textures/flame.png")));
      const rec = parseResult(await call("vfx_build", { mode: "textures", texture: "flame", asset: "rbxassetid://4242", write: true }));
      assert.equal(rec.isError, false, rec.summary);
      const built = parseResult(await call("vfx_build", { preset: "burn", write: true }));
      assert.equal(built.isError, false, built.summary);
      const written = JSON.parse(readFileSync(join(dir, built.data.file as string), "utf8")) as RojoModelNode;
      const flames = nodesOf(written).find((n) => n.name === "Flames")!;
      assert.equal(flames.properties?.Texture, "rbxassetid://4242");
      writeFileSync(join(dir, "assets/vfx/textures/ring.png"), "not ours");
      rmSync(join(dir, "assets/vfx/textures/vfx-textures.json"));
      const refused = parseResult(await call("vfx_build", { mode: "textures", write: true }));
      assert.equal(refused.isError, true);
      assert.match(refused.summary, /not written by vfx_build/);
    } finally {
      cleanup(dir);
    }
  });
});
