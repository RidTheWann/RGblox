import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compileLightingRig, LIGHTING_PRESETS, type LightingMood } from "../src/core/world.ts";
import { LUNE_PRELUDE, luneBin, runLuneFiles } from "./helpers.ts";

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
