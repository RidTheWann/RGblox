import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { uniqueKeyframeNames } from "../src/core/anim.ts";
import { compileAnim } from "../src/core/anim-build.ts";
import { ANIM_PACK_NAMES } from "../src/core/anim-generators.ts";
import { compileGui, GUI_TEMPLATES } from "../src/core/gui.ts";
import { emitLuauBuilder } from "../src/core/luau-emit.ts";
import { compileModel3d, MODEL3D_TEMPLATES, type RojoModelNode } from "../src/core/model3d.ts";
import { fontFaceFor } from "../src/core/seq.ts";
import { valuesEqual } from "../src/core/values.ts";
import { AURA_VARIANTS, compileVfx, VFX_PRESET_NAMES, type VfxPresetName } from "../src/core/vfx.ts";
import { compileWorld, WORLD_BIOMES } from "../src/core/world.ts";
import { registerTools } from "../src/tools/registry.ts";
import { studioDiff, studioPush } from "../src/tools/studio.ts";
import type { ToolContext, ToolResult } from "../src/tools/context.ts";
import { luneBin, mockContext, parseResult, pkgRoot, type MockEnv } from "./helpers.ts";

// The path the owner uses: a model in Claude Code or Antigravity calls the builders, then `studio_push` writes the
// result into Studio over MCP. No Rojo anywhere. MockStudio runs the real push payloads in Lune against a place file.

const skip = luneBin() ? false : "lune not found (set RGBLOX_LUNE or put lune on PATH)";
const templates = join(pkgRoot, "..", "..", "plugins", "rgblox", "skills", "init", "templates");

/** A folder as `/rgblox:init new` leaves it. */
function scaffoldNewGame(): string {
  const dir = mkdtempSync(join(tmpdir(), "rgblox-native-"));
  cpSync(templates, dir, { recursive: true });
  renameSync(join(dir, "gitignore.txt"), join(dir, ".gitignore"));
  rmSync(join(dir, "CLAUDE.md.template"));
  rmSync(join(dir, "default.project.adopt.json"));
  const pj = join(dir, "default.project.json");
  writeFileSync(pj, readFileSync(pj, "utf8").replace("{{GAME_NAME}}", "NativeGame"));
  return dir;
}

function toolCaller(ctx: ToolContext): (name: string, args: Record<string, unknown>) => Promise<ToolResult> {
  const server = new McpServer({ name: "t", version: "0" });
  registerTools(server, ctx);
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (a: Record<string, unknown>, extra: unknown) => Promise<ToolResult> }> })._registeredTools;
  return (name, args) => tools[name]!.handler(args, {});
}

describe("native MCP path: builders -> studio_push -> Studio, no Rojo (MockStudio + Lune)", { skip }, () => {
  let dir: string;
  let mock: MockEnv;
  let call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
  const landed: Record<string, string> = {};
  let push: { summary: string; data: Record<string, unknown>; isError: boolean };

  before(() => {
    dir = scaffoldNewGame();
    mock = mockContext(dir);
    call = toolCaller(mock.ctx);
  });
  after(async () => {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const build = async (name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const r = parseResult(await call(name, { ...args, write: true }));
    assert.equal(r.isError, false, `${name}: ${r.summary}`);
    assert.equal(r.data.format, "model.json", `${name} picks .model.json in native mode`);
    assert.equal(typeof r.data.studio_path, "string", `${name} reports where the file lands: ${JSON.stringify(r.data)}`);
    landed[name + ":" + String(r.data.file)] = r.data.studio_path as string;
    return r.data;
  };

  it("every builder writes into a folder the new-game scaffold maps, and says where it lands", async () => {
    await build("anim_build", { pack: "locomotion", style: "snappy" });
    await build("anim_build", { pack: "brawler", style: "snappy" });
    await build("anim_build", { generator: "wave", rig: "R6", name: "Wave6" });
    const graph = parseResult(await call("anim_build", { mode: "graph", graph: { packs: ["locomotion", "brawler"] }, write: true }));
    assert.equal(graph.isError, false, graph.summary);
    await build("vfx_build", { bundle: ["hit-spark", "explosion", "energy-beam", "shield-bubble", "mutation-aura:mythic", "rain"] });
    await build("gui_build", { template: "hud", theme: "cartoon", emit_controller: true });
    await build("model_build", { template: "stylized-weapon" });
    await build("world_build", { biome: "tropical-island" });
    const sfx = parseResult(await call("sfx_build", { pack: ["ui", "pickups", "footsteps"], write: true }));
    assert.equal(sfx.isError, false, sfx.summary);
    assert.equal(sfx.data.studio_path, "game.ReplicatedStorage.Shared.Audio.SfxConfig", JSON.stringify(sfx.data));
    const proc = parseResult(await call("model_build", { template: "stylized-weapon", name: "ProcBlade", blueprint: { name: "ProcBlade" }, format: "procedural", write: true }));
    assert.equal(proc.isError, false, proc.summary);
    assert.equal(proc.data.studio_path, "game.Workspace.Map.ProcBlade", JSON.stringify(proc.data));

    const paths = Object.values(landed);
    assert.ok(paths.includes("game.ReplicatedStorage.Shared.Animations.BrawlerAnims"), JSON.stringify(landed));
    assert.ok(paths.includes("game.ReplicatedStorage.Shared.VFX.VFX"), JSON.stringify(landed));
    assert.ok(paths.some((p) => /^game\.StarterGui\.\w+$/.test(p)), JSON.stringify(landed));
    assert.ok(paths.filter((p) => p.startsWith("game.Workspace.Map.")).length === 2, JSON.stringify(landed));
  });

  it("an unmapped output is reported, with the mapping to add", async () => {
    const r = parseResult(await call("gui_build", { template: "shop", output: "art/Shop.model.json", write: true }));
    assert.equal(r.isError, false, r.summary);
    assert.equal(r.data.studio_path, null);
    assert.match(String(r.data.not_mapped), /"StarterGui"/);
    assert.match(r.summary, /Not mapped/);
    rmSync(join(dir, "art"), { recursive: true, force: true });
  });

  it("studio_push dry-runs, then applies everything with zero failed operations", async () => {
    const dry = parseResult(await studioPush(mock.ctx, {}));
    assert.equal(dry.isError, false, dry.summary);
    assert.deepEqual(dry.data.blockers ?? [], [], JSON.stringify(dry.data.blockers));
    const counts = dry.data.counts as Record<string, number>;
    assert.ok((counts.create ?? 0) > 400, JSON.stringify(counts));
    assert.equal(counts.delete, 0);

    push = parseResult(await studioPush(mock.ctx, { confirm: dry.data.plan_hash as string }));
    assert.equal(push.isError, false, push.summary);
    assert.deepEqual(push.data.failed, [], JSON.stringify(push.data.failed).slice(0, 2000));
    assert.ok(typeof push.data.snapshot === "string");
  });

  it("read-back matches, except properties Lune cannot keep in a place file (it has no default for them)", async () => {
    const remaining = push.data.remaining as { counts: Record<string, number> };
    assert.equal(remaining.counts.create ?? 0, 0);
    assert.equal(remaining.counts.delete ?? 0, 0);
    assert.equal(remaining.counts.conflicts ?? 0, 0);
    const diff = parseResult(await studioDiff(mock.ctx, { limit: 1000 }));
    const ops = diff.data.ops as Array<{ op: string; path: string; class: string; why: string }>;
    const pairs = new Set<string>();
    for (const op of ops) {
      assert.equal(op.op, "update", JSON.stringify(op));
      assert.match(op.why, /^props:/, JSON.stringify(op));
      for (const prop of op.why.slice("props:".length).split(",")) pairs.add(`${op.class}.${prop.trim()}`);
    }
    // Each leftover must be a property MockStudio's Lune cannot read on a new instance: such a property is dropped
    // when the mock saves its place file, so it can never read back there. Real Studio has defaults for all of them.
    const list = [...pairs].sort();
    const studio = (await mock.session.studios())[0]!;
    const got = await mock.session.execLuau<Record<string, string>>(
      `local out = {}
for _, pair in ${"{"} ${list.map((p) => JSON.stringify(p)).join(", ")} ${"}"} do
	local cls, prop = string.match(pair, "^(%w+)%.(%w+)$")
	local ok, err = pcall(function() return Instance.new(cls)[prop] end)
	out[pair] = if ok then "readable" else tostring(err)
end
return "RGBLOX<<" .. game:GetService("HttpService"):JSONEncode(out) .. ">>RGBLOX"`,
      studio,
      "Edit",
    );
    for (const pair of list) assert.match(got[pair] ?? "", /missing default value/, `${pair} differs after push but Lune can read it: a real mismatch`);
    assert.ok(list.length <= 4, list.join(" "));
  });

  it("Studio holds playable clips, effects, GUI, models and world with their values", async () => {
    const studio = (await mock.session.studios())[0]!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const got = await mock.session.execLuau<Record<string, any>>(
      `
local HttpService = game:GetService("HttpService")
local RS = game:GetService("ReplicatedStorage")
local out = {}
local anims = RS.Shared.Animations
local punch = anims.BrawlerAnims.Punch
local keys, poses, markers, names = 0, 0, {}, {}
for _, k in punch:GetChildren() do
	if k:IsA("Keyframe") then
		keys += 1
		names[k.Name] = true
		for _, d in k:GetDescendants() do
			if d:IsA("Pose") then poses += 1 end
			if d:IsA("KeyframeMarker") then table.insert(markers, d.Name) end
		end
	end
end
local uniqueNames = 0
for _ in names do uniqueNames += 1 end
out.punch = { priority = punch.Priority.Name, loop = punch.Loop, keys = keys, uniqueNames = uniqueNames, poses = poses, markers = markers }
local walk = anims.LocomotionAnims.Walk
out.walk = { loop = walk.Loop, priority = walk.Priority.Name }
local wave = anims:FindFirstChild("Wave6", true)
out.r6 = wave and wave.ClassName or "missing"
out.runtime = {}
for _, n in { "AnimGraph", "VfxPlayer", "SfxPlayer" } do
	local m = RS.Shared.RGblox:FindFirstChild(n)
	out.runtime[n] = m and m.ClassName or "missing"
end
local vfx = RS.Shared.VFX.VFX
local hs = vfx.HitSpark
local sparks = hs:FindFirstChildWhichIsA("ParticleEmitter", true)
out.hit = { anchored = hs.Anchored, transparency = hs.Transparency, collide = hs.CanCollide, meta = hs:GetAttribute("RGbloxVfx") ~= nil,
	rate = sparks.Rate, sizeKeys = #sparks.Size.Keypoints, colorKeys = #sparks.Color.Keypoints, burst = sparks:GetAttribute("RGbloxBurst") }
local beam = vfx.EnergyBeam:FindFirstChildWhichIsA("Beam", true)
out.beamTarget = beam and beam:GetAttribute("Rojo_Target_Attachment0") ~= nil
out.beamLinked = beam ~= nil and beam.Attachment0 ~= nil and beam.Attachment1 ~= nil
out.aura = vfx:FindFirstChild("MutationAuraMythic") ~= nil
local gui
for _, g in game:GetService("StarterGui"):GetChildren() do
	if g:IsA("ScreenGui") then gui = g end
end
out.gui = gui and { name = gui.Name, objects = #gui:GetDescendants(), managed = gui:GetAttribute("RGbloxManaged") } or "missing"
local map = workspace:FindFirstChild("Map")
out.map = {}
if map then
	for _, m in map:GetChildren() do
		-- A ProceduralModel holds only its generator until Studio runs it (Lune does not), so it is checked apart.
		if m.ClassName == "ProceduralModel" then continue end
		local parts = 0
		for _, d in m:GetDescendants() do
			if d:IsA("BasePart") then parts += 1 end
		end
		out.map[m.Name] = parts
	end
end
local procModel = workspace.Map:FindFirstChild("ProcBlade")
local procGen = procModel and procModel:FindFirstChild("Generator")
out.proc = procModel and { class = procModel.ClassName, linked = procModel.Generator == procGen, gen = procGen and procGen.ClassName, onGenerate = procGen ~= nil and string.find(procGen.Source, "OnGenerate", 1, true) ~= nil } or "missing"
local sfxConfig = RS.Shared:FindFirstChild("Audio") and RS.Shared.Audio:FindFirstChild("SfxConfig")
out.sfx = sfxConfig and { class = sfxConfig.ClassName, header = string.sub(sfxConfig.Source, 1, 30), managed = sfxConfig:GetAttribute("RGbloxManaged") } or "missing"
out.baseplateKept = workspace:FindFirstChild("Baseplate") ~= nil or #workspace:GetChildren() > 0
return "RGBLOX<<" .. HttpService:JSONEncode(out) .. ">>RGBLOX"`,
      studio,
      "Edit",
    );
    assert.equal(got.punch.priority, "Action", JSON.stringify(got));
    assert.equal(got.punch.loop, false);
    assert.ok(got.punch.keys >= 4);
    assert.equal(got.punch.uniqueNames, got.punch.keys, "keyframes have unique names (native sync needs unique sibling paths)");
    assert.ok(got.punch.poses > 20);
    assert.ok(got.punch.markers.includes("Hit"), JSON.stringify(got.punch));
    assert.equal(got.walk.loop, true);
    assert.equal(got.r6, "KeyframeSequence");
    assert.deepEqual(got.runtime, { AnimGraph: "ModuleScript", VfxPlayer: "ModuleScript", SfxPlayer: "ModuleScript" });
    assert.deepEqual(got.proc, { class: "ProceduralModel", linked: true, gen: "ModuleScript", onGenerate: true }, JSON.stringify(got.proc));
    assert.deepEqual(got.sfx, { class: "ModuleScript", header: "--!strict\n-- RGblox SFX config", managed: true }, JSON.stringify(got.sfx));
    assert.equal(got.hit.anchored, true);
    assert.equal(got.hit.transparency, 1);
    assert.equal(got.hit.collide, false);
    assert.equal(got.hit.meta, true);
    assert.ok(got.hit.sizeKeys >= 2 && got.hit.colorKeys >= 2, JSON.stringify(got.hit));
    assert.ok(got.hit.burst > 0, JSON.stringify(got.hit));
    assert.equal(got.beamTarget, true);
    assert.equal(got.beamLinked, true, "studio_push binds Rojo refs (Rojo_Target_<Prop> -> Rojo_Id) like rojo build does");
    assert.equal(got.aura, true);
    assert.notEqual(got.gui, "missing");
    assert.ok(got.gui.objects > 10, JSON.stringify(got.gui));
    assert.equal(got.gui.managed, true);
    const mapCounts = Object.values(got.map as Record<string, number>);
    assert.equal(mapCounts.length, 2, JSON.stringify(got.map));
    for (const n of mapCounts) assert.ok(n > 5, JSON.stringify(got.map));
  });

  it("a second push has nothing to create or delete (only the Lune-dropped properties above)", async () => {
    const again = parseResult(await studioPush(mock.ctx, {}));
    const counts = (again.data.counts ?? {}) as Record<string, number>;
    assert.equal(counts.create ?? 0, 0, again.summary);
    assert.equal(counts.delete ?? 0, 0, again.summary);
  });
});

describe("native sync invariants of builder output (no Studio needed)", () => {
  /** Sibling names that repeat: native sync finds instances by path, so it leaves such siblings untouched. */
  function duplicateSiblings(n: RojoModelNode, path = n.name ?? "?", out: string[] = []): string[] {
    const seen = new Map<string, number>();
    for (const c of n.children ?? []) seen.set(String(c.name), (seen.get(String(c.name)) ?? 0) + 1);
    for (const [name, count] of seen) if (count > 1) out.push(`${path} > ${name} x${count}`);
    for (const c of n.children ?? []) duplicateSiblings(c, `${path}.${c.name}`, out);
    return out;
  }

  it("keyframe names are unique and keep given names", () => {
    assert.deepEqual(uniqueKeyframeNames([undefined, undefined, "Keyframe", undefined]), ["Key01", "Key02", "Key03", "Key04"]);
    assert.deepEqual(uniqueKeyframeNames(["Windup", "Windup", undefined]), ["Windup", "Windup_2", "Key03"]);
    assert.equal(uniqueKeyframeNames(Array.from({ length: 120 }, () => undefined))[119], "Key120");
  });

  it("no builder output has same-named siblings", () => {
    const found: string[] = [];
    for (const pack of ANIM_PACK_NAMES) found.push(...duplicateSiblings(compileAnim({ pack }).model as RojoModelNode));
    for (const preset of VFX_PRESET_NAMES) found.push(...duplicateSiblings(compileVfx({ preset: preset as VfxPresetName }).model as RojoModelNode));
    for (const variant of Object.keys(AURA_VARIANTS)) found.push(...duplicateSiblings(compileVfx({ preset: "mutation-aura", variant }).model as RojoModelNode));
    for (const template of GUI_TEMPLATES) found.push(...duplicateSiblings(compileGui({ template }).model));
    for (const template of MODEL3D_TEMPLATES) found.push(...duplicateSiblings(compileModel3d({ template, name: template.replace(/-/g, "") }).model));
    for (const biome of WORLD_BIOMES) found.push(...duplicateSiblings(compileWorld({ biome }).model));
    assert.deepEqual(found, []);
  });

  it("GUI text uses the stored FontFace property, which push, comparison and Luau builders all handle", () => {
    const fonts: string[] = [];
    const visit = (n: RojoModelNode): void => {
      const props = (n.properties ?? {}) as Record<string, unknown>;
      assert.equal(props.Font, undefined, `${n.name} still sets the legacy Font alias`);
      if (props.FontFace) fonts.push(JSON.stringify(props.FontFace));
      for (const c of n.children ?? []) visit(c);
    };
    for (const template of GUI_TEMPLATES) visit(compileGui({ template }).model);
    assert.ok(fonts.length > 50);
    assert.deepEqual(fontFaceFor("GothamBold"), { Font: { family: "rbxasset://fonts/families/GothamSSm.json", weight: "Bold", style: "Normal" } });
    assert.deepEqual(fontFaceFor("SourceSansItalic"), { Font: { family: "rbxasset://fonts/families/SourceSansPro.json", weight: "Regular", style: "Italic" } });
    assert.equal(fontFaceFor("NotAFont"), undefined);
    const face = fontFaceFor("FredokaOne")!;
    assert.ok(valuesEqual(face, { Font: { family: "rbxasset://fonts/families/FredokaOne.json", weight: "Regular", style: "Normal" } }));
    assert.ok(!valuesEqual(face, { Font: { family: "rbxasset://fonts/families/FredokaOne.json", weight: "Bold", style: "Normal" } }));
    const luau = emitLuauBuilder(compileGui({ template: "hud" }).model);
    assert.match(luau, /FontFace = Font\.new\("rbxasset:\/\/fonts\/families\/\w+\.json", Enum\.FontWeight\.\w+, Enum\.FontStyle\.Normal\)/);
  });

  it("IgnoreGuiInset and ScreenInsets agree, as Studio links them", () => {
    const inset = compileGui({ template: "hud" }).model.properties as Record<string, unknown>;
    assert.equal(inset.IgnoreGuiInset, false);
    assert.equal(inset.ScreenInsets, "CoreUISafeInsets");
    const full = compileGui({ template: "hud", ignoreGuiInset: true }).model.properties as Record<string, unknown>;
    assert.equal(full.IgnoreGuiInset, true);
    assert.equal(full.ScreenInsets, "None");
  });

  it("part colors read back in 8-bit steps compare equal; real changes still differ", () => {
    const live = { Color3: [139 / 255, 94 / 255, 60 / 255] };
    assert.ok(valuesEqual({ Color3: [0.545, 0.369, 0.235] }, live));
    assert.ok(valuesEqual([0.545, 0.369, 0.235], live));
    assert.ok(!valuesEqual([0.545, 0.38, 0.235], live), "a different 8-bit value is a change");
    assert.ok(!valuesEqual([0.369, 0, 0], { Color3: [0.3686, 0, 0] }), "float-backed colors keep exact comparison");
  });
});
