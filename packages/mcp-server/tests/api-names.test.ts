import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { formatHook } from "../src/hooks/format.ts";
import { loadProject } from "../src/project/load.ts";
import { which } from "../src/util/exec.ts";
import { editDistance } from "../src/util/edit-distance.ts";
import { checkApiNames, closestName, explainFindings, loadRobloxApi, maskLuau, parseDefinitions } from "../src/verify/api-names.ts";
import type { Finding } from "../src/verify/ladder.ts";
import { runLadder } from "../src/verify/ladder.ts";
import { cleanup, copyFixture } from "./helpers.ts";

// A small definitions file in the pinned luau-lsp format (ADR-044).
const DEFS = `declare extern type Enum with
	function GetEnumItems(self): { any }
end
declare extern type EnumItem with
	Name: string
end
declare extern type EnumMaterial extends EnumItem with end
declare extern type EnumMaterial_INTERNAL extends Enum with
	Plastic: EnumMaterial
	Neon: EnumMaterial
end
declare extern type EnumPartType extends EnumItem with end
declare extern type EnumPartType_INTERNAL extends Enum with
	Ball: EnumPartType
	Block: EnumPartType
end
type ENUM_LIST = {
	Material: EnumMaterial_INTERNAL,
	PartType: EnumPartType_INTERNAL,
} & { GetEnums: (self: ENUM_LIST) -> { Enum } }
declare Enum: ENUM_LIST
declare extern type Vector3 with
	X: number
end
declare extern type Object with
	ClassName: string
end
declare extern type Instance extends Object with
	Name: string
	function Destroy(self): ()
end
declare extern type Part extends Instance with
	Material: EnumMaterial
end
declare extern type Humanoid extends Instance with
	@[deprecated {use = "Animator:LoadAnimation"}]
		function LoadAnimation(self, animation: any): any
	WalkSpeed: number
end
declare extern type Players extends Instance with
end
declare extern type DataStoreService extends Instance with
end
declare extern type ReplicatedStorage extends Instance with
end
`;
const api = parseDefinitions(DEFS);

const BAD = `--!strict
local DS = game:GetService("DataStorageService")
local p = Instance.new("Prat")
p.Material = Enum.Material.Plastik
local shape = Enum.PartTyp.Ball
local e = Instance.new('ParticleEffect')
`;

const lsp = (message: string): Finding => ({ file: "a.luau", line: 1, col: 1, severity: "error", code: "TypeError", message });

describe("Roblox API names (ADR-044)", () => {
  it("reads Instance classes, their members and enums from the definitions file", () => {
    for (const c of ["Instance", "Part", "Humanoid", "Players", "DataStoreService"]) assert.ok(api.classes.has(c), c);
    for (const c of ["Vector3", "Object", "EnumItem", "EnumMaterial", "EnumMaterial_INTERNAL"]) assert.ok(!api.classes.has(c), c);
    assert.deepEqual([...api.enums.keys()], ["Material", "PartType"]);
    assert.deepEqual([...api.enums.get("Material")!], ["Plastic", "Neon"]);
    // Members after an annotation line are indented twice.
    assert.deepEqual([...api.classes.get("Humanoid")!], ["LoadAnimation", "WalkSpeed"]);
    assert.equal(api.parents.get("Part"), "Instance");
  });

  it("suggests the closest name, counting a swapped pair as one edit, and nothing when none is close", () => {
    assert.equal(editDistance("prat", "part"), 2, "plain Levenshtein unchanged");
    assert.equal(editDistance("prat", "part", true), 1);
    assert.equal(editDistance("kitten", "sitting", true), 3);
    assert.equal(closestName("Prat", api.classes.keys()), "Part");
    assert.equal(closestName("DataStorageService", api.classes.keys()), "DataStoreService");
    assert.equal(closestName("replicatedstorag", api.classes.keys()), "ReplicatedStorage");
    assert.equal(closestName("WalkSpeeed", ["WalkSpeed", "JumpPower"]), "WalkSpeed");
    assert.equal(closestName("ParticleEffect", api.classes.keys()), undefined);
    assert.equal(closestName("Xyz", ["Part"]), undefined);
  });

  it("finds invented class, service and Enum names offline, with line, column and a hint", () => {
    const got = checkApiNames(BAD, "Bad.luau", api).map((f) => `${f.line}:${f.col} ${f.code} ${f.message}`);
    assert.deepEqual(got, [
      "2:16 unknown-service Invalid service name 'DataStorageService'; did you mean DataStoreService?",
      "3:11 unknown-class Invalid class name 'Prat'; did you mean Part?",
      "4:14 unknown-enum-item Enum.Material has no item 'Plastik'; did you mean Plastic?",
      "5:15 unknown-enum Enum has no enum 'PartTyp'; did you mean PartType?",
      "6:11 unknown-class Invalid class name 'ParticleEffect'",
    ]);
    for (const f of checkApiNames(BAD, "Bad.luau", api)) assert.equal(f.severity, "error");
  });

  it("does not flag real names, comments, strings, method calls on Enum or other tables", () => {
    const ok = [
      'local p = Instance.new("Part")',
      "local s = game:GetService('Players'):FindFirstChild('x')",
      "local r = game:FindService(\"ReplicatedStorage\")",
      "p.Material = Enum.Material.Plastic",
      "local all = Enum.Material:GetEnumItems()",
      "local n = Enum.Material.Neon.Name",
      "local m = Enum.Material",
      "local c = Instance.new(className)",
      "local x = lib.Enum.Fake.Item",
      'local y = MyLib.Instance.new("Nope")',
      '-- Instance.new("Nope") and Enum.Fake.X in a comment',
      "--[[ Enum.Fake\nInstance.new(\"Nope\") ]]",
      "--[==[ Enum.Fake ]] still a comment ]==]",
      'print("Enum.Fake.Item")',
      "local s = [[Enum.Fake]]",
      "local t = `{Enum.Fake}`",
    ].join("\n");
    assert.deepEqual(checkApiNames(ok, "Ok.luau", api), []);
    // After a comment or a string, lines and columns still match the source.
    const after = checkApiNames('--[[\n\n]] local a = "x"; local b = Instance.new("Prat")', "A.luau", api);
    assert.equal(after.length, 1);
    assert.deepEqual([after[0]!.line, after[0]!.col], [3, 29]);
  });

  it("masks comments and strings without moving any character", () => {
    const src = 'a --x\n"s" [[t]] --[[c\nd]] b';
    const masked = maskLuau(src, false);
    assert.equal(masked.length, src.length);
    assert.deepEqual([...masked].map((c, i) => (c === "\n") === (src[i] === "\n")), [...src].map(() => true));
    assert.equal(masked.replace(/\s+/g, " ").trim(), 'a " " [[ ]] b');
    assert.ok(maskLuau(src, true).includes('"s"'));
  });

  it("adds hints to luau-lsp's findings and drops its type dumps", () => {
    const enumDump = `Type 't1 where t1 = { AccessModifierType: Enum.AccessModifierType, AccessoryType: Enum.AccessoryType, ${"X: Enum.X, ".repeat(40)}... *TRUNCATED*' does not have key 'PartTyp'`;
    const longType = `Type '{ ${"field: number, ".repeat(20)}}' does not have key 'Foo'`;
    const out = explainFindings(
      [
        lsp(enumDump),
        lsp("Key 'Plastik' not found in external type 'Enum.Material'"),
        lsp("Invalid service name 'DataStorageService'"),
        lsp("Invalid class name 'Prat'"),
        lsp("Key 'WalkSpeeed' not found in external type 'Humanoid'"),
        lsp("Key 'Nam' not found in external type 'Part'"),
        lsp(longType),
        lsp("Unknown global 'wrkspace'"),
      ],
      api,
    ).map((f) => f.message);
    assert.deepEqual(out.slice(0, 6), [
      "Enum has no enum 'PartTyp'; did you mean PartType?",
      "Key 'Plastik' not found in external type 'Enum.Material'; did you mean Plastic?",
      "Invalid service name 'DataStorageService'; did you mean DataStoreService?",
      "Invalid class name 'Prat'; did you mean Part?",
      "Key 'WalkSpeeed' not found in external type 'Humanoid'; did you mean WalkSpeed?",
      "Key 'Nam' not found in external type 'Part'; did you mean Name?",
    ]);
    assert.ok(enumDump.length > 500 && out[0]!.length < 60);
    assert.match(out[6]!, /^Type '\{ field: number, .*\.\.\.' does not have key 'Foo'$/);
    assert.ok(out[6]!.length < 110, out[6]);
    assert.equal(out[7], "Unknown global 'wrkspace'");
    // Without definitions the enum dump is still dropped; the other messages are left as they are.
    const bare = explainFindings([lsp(enumDump), lsp("Invalid class name 'Prat'")], undefined).map((f) => f.message);
    assert.deepEqual(bare, ["Enum has no enum 'PartTyp'", "Invalid class name 'Prat'"]);
  });

  it("verify_static checks API names without luau-lsp when definitions are cached, and skips without either", async () => {
    const dir = copyFixture("native-basic");
    const tmp = mkdtempSync(join(tmpdir(), "rgblox-defs-"));
    try {
      const defsFile = join(tmp, "defs.d.luau");
      writeFileSync(defsFile, DEFS);
      writeFileSync(join(dir, "src", "server", "Bad.server.luau"), BAD);
      writeFileSync(join(dir, "src", "server", "Good.server.luau"), 'local p = Instance.new("Part")\np.Material = Enum.Material.Neon\n');
      const env = { PATH: "/nonexistent", RGBLOX_DEFINITIONS: defsFile };
      const analyze = async (files: string[], e: NodeJS.ProcessEnv) => (await runLadder(loadProject(dir), { steps: ["analyze"], files, env: e })).steps[0]!;
      const bad = await analyze(["src/server/Bad.server.luau"], env);
      assert.equal(bad.status, "failed");
      assert.deepEqual(bad.findings.map((f) => f.code), ["unknown-service", "unknown-class", "unknown-enum-item", "unknown-enum", "unknown-class"]);
      assert.equal(bad.findings[0]!.file, "src/server/Bad.server.luau");
      assert.match(bad.note!, /luau-lsp not found/);
      assert.match(bad.note!, /checked only Roblox API names/);
      const good = await analyze(["src/server/Good.server.luau"], env);
      assert.equal(good.status, "passed", JSON.stringify(good));
      const none = await analyze(["src/server/Bad.server.luau"], { PATH: "/nonexistent", CLAUDE_PLUGIN_DATA: join(tmp, "empty") });
      assert.equal(none.status, "skipped");
      assert.match(none.note!, /luau-lsp not found/);
      assert.match(none.note!, /download_definitions: true/);
    } finally {
      cleanup(dir);
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("the edit hook reports invented API names right after the edit when luau-lsp is missing", async () => {
    const dir = copyFixture("native-basic");
    const tmp = mkdtempSync(join(tmpdir(), "rgblox-defs-"));
    try {
      const defsFile = join(tmp, "defs.d.luau");
      writeFileSync(defsFile, DEFS);
      const f = join(dir, "src", "server", "Bad.server.luau");
      writeFileSync(f, BAD);
      const input = { tool_name: "Edit", tool_input: { file_path: f }, cwd: dir, session_id: `api${Date.now()}` };
      const out = await formatHook(input, { PATH: "/nonexistent", RGBLOX_DEFINITIONS: defsFile });
      assert.match(out.context!, /RGblox checks on src\/server\/Bad\.server\.luau: 5 finding\(s\)/);
      assert.match(out.context!, /:3 error unknown-class: Invalid class name 'Prat'; did you mean Part\?/);
      assert.match(out.context!, /did you mean DataStoreService\?/);
      // Without definitions: one notice per session that API names are unchecked.
      const noDefs = { PATH: "/nonexistent", CLAUDE_PLUGIN_DATA: join(tmp, "empty") };
      const first = await formatHook({ ...input, session_id: `nodefs${Date.now()}` }, noDefs);
      assert.match(first.context!, /Roblox API names unchecked/);
    } finally {
      cleanup(dir);
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

const realDefs = process.env.RGBLOX_DEFINITIONS;

describe("Roblox API names with the pinned definitions", { skip: realDefs ? false : "RGBLOX_DEFINITIONS not set" }, () => {
  it("knows the real classes, services and enums and corrects the usual inventions", () => {
    const real = loadRobloxApi(realDefs!)!;
    assert.ok(real.classes.size > 500 && real.enums.size > 300, `${real.classes.size} classes, ${real.enums.size} enums`);
    assert.equal(loadRobloxApi(realDefs!), real, "parsed once per process");
    const src = 'local a = game:GetService("ReplicatedStorag")\nlocal b = Instance.new("Prat")\nlocal c = Enum.Material.Plastik\nlocal d = Enum.KeyCode.E\nlocal e = game:GetService("TweenService")\nlocal f = Instance.new("ParticleEmitter")\n';
    assert.deepEqual(
      checkApiNames(src, "x.luau", real).map((f) => f.message),
      ["Invalid service name 'ReplicatedStorag'; did you mean ReplicatedStorage?", "Invalid class name 'Prat'; did you mean Part?", "Enum.Material has no item 'Plastik'; did you mean Plastic?"],
    );
    assert.match(explainFindings([lsp("Key 'WalkSpeeed' not found in external type 'Humanoid'")], real)[0]!.message, /did you mean WalkSpeed\?/);
  });

  it("verify_static with luau-lsp gives hints and no enum dump", { skip: which("luau-lsp") ? false : "luau-lsp not on PATH" }, async () => {
    const dir = copyFixture("native-basic");
    try {
      writeFileSync(join(dir, "src", "server", "Bad.server.luau"), "--!strict\nlocal p = Instance.new(\"Prat\")\nlocal s = Enum.PartTyp.Ball\nlocal h = Instance.new(\"Humanoid\")\nh.WalkSpeeed = 20\n");
      const step = (await runLadder(loadProject(dir), { steps: ["analyze"], files: ["src/server/Bad.server.luau"], env: process.env })).steps[0]!;
      const messages = step.findings.map((f) => f.message);
      assert.ok(messages.includes("Invalid class name 'Prat'; did you mean Part?"), JSON.stringify(messages));
      assert.ok(messages.includes("Enum has no enum 'PartTyp'; did you mean PartType?"), JSON.stringify(messages));
      assert.ok(messages.some((m) => /WalkSpeeed.*did you mean WalkSpeed\?/.test(m)), JSON.stringify(messages));
      assert.ok(messages.every((m) => !m.includes("t1 where")), JSON.stringify(messages));
    } finally {
      cleanup(dir);
    }
  });
});
