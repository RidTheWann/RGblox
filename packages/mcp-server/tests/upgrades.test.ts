import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { run, which } from "../src/util/exec.ts";
import { compileLightingRig, generateTerrainLuau, LIGHTING_PRESETS, TERRAIN_MATERIALS, TERRAIN_PROFILES, terrainBox, WORLD_BIOMES, type LightingMood } from "../src/core/world.ts";
import { fixtures, LUNE_PRELUDE, luneBin, pkgRoot, runLuneFiles } from "./helpers.ts";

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
