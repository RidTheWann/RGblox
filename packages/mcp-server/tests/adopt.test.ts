import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { studioDiff, studioPull, studioPush } from "../src/tools/studio.ts";
import { cleanup, copyFixture, luneBin, mockContext, parseResult } from "./helpers.ts";

describe("adopting an existing place (services mapped to folders)", { skip: luneBin() ? false : "lune not found" }, () => {
  it("pull writes Studio's scripts to files, push adopts them without rewriting, nothing is deleted", async () => {
    const dir = copyFixture("adopt-place");
    const mock = mockContext(dir);
    try {
      const studio = (await mock.session.studios())[0]!;
      await mock.session.execLuau(
        [
          'local sss = game:GetService("ServerScriptService")',
          'local s = Instance.new("Script") s.Name = "GameLoop" s.Source = "print(\\"loop\\")" s.Parent = sss',
          'local lib = Instance.new("ModuleScript") lib.Name = "Lib" lib.Source = "return {}" lib.Parent = sss',
          'local child = Instance.new("ModuleScript") child.Name = "Helper" child.Source = "return 1" child.Parent = lib',
          'local rs = game:GetService("ReplicatedStorage")',
          'local cfg = Instance.new("ModuleScript") cfg.Name = "Config" cfg.Source = "return { speed = 16 }" cfg.Parent = rs',
          'local remote = Instance.new("RemoteEvent") remote.Name = "Ping" remote.Parent = rs',
          'local sps = game:GetService("StarterPlayer"):FindFirstChildOfClass("StarterPlayerScripts")',
          'local c = Instance.new("LocalScript") c.Name = "Hud" c.Source = "print(\\"hud\\")" c.Parent = sps',
          'return "RGBLOX<<{}>>RGBLOX"',
        ].join("\n"),
        studio,
        "Edit",
      );
      const dry = parseResult(await studioPull(mock.ctx, {}));
      const files = (dry.data.writes as Array<{ file: string }>).map((w) => w.file).sort();
      assert.deepEqual(files, ["src/client/Hud.client.luau", "src/server/GameLoop.server.luau", "src/server/Lib", "src/server/Lib/Helper.luau", "src/server/Lib/init.luau", "src/shared/Config.luau"].filter((f) => f !== "src/server/Lib"), JSON.stringify(dry.data));
      parseResult(await studioPull(mock.ctx, { confirm: dry.data.pull_hash as string }));
      assert.equal(readFileSync(join(dir, "src/server/Lib/init.luau"), "utf8"), "return {}");
      assert.ok(existsSync(join(dir, "src/client/Hud.client.luau")));
      const diff = parseResult(await studioDiff(mock.ctx, {}));
      const ops = diff.data.ops as Array<{ op: string; why: string }>;
      assert.ok(ops.length > 0 && ops.every((o) => o.op === "update" && o.why === "adopt"), JSON.stringify(diff.data));
      const res = parseResult(await studioPush(mock.ctx, { confirm: diff.data.plan_hash as string }));
      assert.equal(res.data.verified, true, JSON.stringify(res.data));
      // The RemoteEvent was never pulled (scope scripts) and stays untouched.
      const after = parseResult(await studioDiff(mock.ctx, {}));
      assert.deepEqual(after.data.ops, []);
    } finally {
      await mock.close();
      cleanup(dir);
    }
  });
});
