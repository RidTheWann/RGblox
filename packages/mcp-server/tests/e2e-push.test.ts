import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { studioDiff, studioPull, studioPush, snapshotRestore } from "../src/tools/studio.ts";
import { cleanup, copyFixture, luneBin, mockContext, parseResult, type MockEnv } from "./helpers.ts";

const skip = luneBin() ? false : "lune not found (set RGBLOX_LUNE or put lune on PATH)";

describe("end-to-end over stdio: MockStudio + Lune", { skip }, () => {
  let dir: string;
  let mock: MockEnv;
  before(() => {
    dir = copyFixture("native-basic");
    mock = mockContext(dir);
  });
  after(async () => {
    await mock.close();
    cleanup(dir);
  });

  it("diff of an empty place plans creates for every managed instance", async () => {
    const r = parseResult(await studioDiff(mock.ctx, {}));
    assert.equal(r.isError, false, r.summary);
    const counts = r.data.counts as Record<string, number>;
    // Server, Main, Shared, Util, Map, Box, Greeting = 7 creates; Workspace Gravity = 1 update
    assert.equal(counts.create, 7, JSON.stringify(r.data));
    assert.equal(counts.update, 1);
    assert.equal(counts.delete, 0);
  });

  it("push without confirm is a dry run and changes nothing", async () => {
    const dry = parseResult(await studioPush(mock.ctx, {}));
    assert.equal(dry.data.dry_run, true);
    const again = parseResult(await studioDiff(mock.ctx, {}));
    assert.equal((again.data.counts as Record<string, number>).create, 7);
  });

  it("push with a stale or wrong confirm is refused", async () => {
    const r = parseResult(await studioPush(mock.ctx, { confirm: "0000000000000000" }));
    assert.equal(r.isError, true);
    assert.match(r.summary, /does not match/);
  });

  it("push with the dry-run hash applies, snapshots, and verifies by read-back", async () => {
    const dry = parseResult(await studioPush(mock.ctx, {}));
    const hash = dry.data.plan_hash as string;
    const res = parseResult(await studioPush(mock.ctx, { confirm: hash }));
    assert.equal(res.isError, false, res.summary + JSON.stringify(res.data));
    assert.equal(res.data.verified, true, JSON.stringify(res.data));
    assert.ok(typeof res.data.snapshot === "string");
    const after = parseResult(await studioDiff(mock.ctx, {}));
    assert.match(after.summary, /In sync/);
  });

  it("push is idempotent: a second dry run has nothing to do", async () => {
    const r = parseResult(await studioPush(mock.ctx, {}));
    assert.match(r.summary, /nothing to push/i);
  });

  it("a file edit becomes a single source update", async () => {
    const f = join(dir, "src", "shared", "Util.luau");
    writeFileSync(f, readFileSync(f, "utf8").replace("return a + b", "return b + a"));
    const d = parseResult(await studioDiff(mock.ctx, {}));
    const ops = d.data.ops as Array<{ op: string; path: string; why: string }>;
    assert.equal(ops.length, 1);
    assert.equal(ops[0]!.op, "update");
    assert.equal(ops[0]!.path, "game.ReplicatedStorage.Shared.Util");
    assert.match(ops[0]!.why, /source/);
    const res = parseResult(await studioPush(mock.ctx, { confirm: d.data.plan_hash as string }));
    assert.equal(res.data.verified, true, JSON.stringify(res.data));
  });

  it("removing a file deletes only the managed instance and never unmanaged ones", async () => {
    // An instance created directly in Studio (unmanaged) under a managed folder.
    await mock.session.execLuau(
      'local f = Instance.new("Folder") f.Name = "MadeInStudio" f.Parent = game:GetService("Workspace"):FindFirstChild("Map") return "RGBLOX<<{}>>RGBLOX"',
      (await mock.session.studios())[0]!,
      "Edit",
    );
    rmSync(join(dir, "src", "workspace", "Greeting.txt"));
    const d = parseResult(await studioDiff(mock.ctx, {}));
    const ops = d.data.ops as Array<{ op: string; path: string }>;
    assert.deepEqual(ops.map((o) => [o.op, o.path]), [["delete", "game.Workspace.Map.Greeting"]]);
    const issues = d.data.issues as Array<{ code: string; path: string }>;
    assert.ok(issues.some((i) => i.code === "unmanaged-kept" && i.path === "game.Workspace.Map.MadeInStudio"));
    const res = parseResult(await studioPush(mock.ctx, { confirm: d.data.plan_hash as string }));
    assert.equal(res.data.verified, true, JSON.stringify(res.data));
  });

  it("Studio-side edits to a managed script are reported as a conflict, not overwritten", async () => {
    const studio = (await mock.session.studios())[0]!;
    await mock.session.execLuau(
      'local s = game:GetService("ServerScriptService").Server.Main s.Source = "print(\\"edited in studio\\")" return "RGBLOX<<{}>>RGBLOX"',
      studio,
      "Edit",
    );
    const f = join(dir, "src", "server", "Main.server.luau");
    writeFileSync(f, readFileSync(f, "utf8") + "-- local change\n");
    const d = parseResult(await studioDiff(mock.ctx, {}));
    const issues = d.data.issues as Array<{ code: string }>;
    assert.ok(issues.some((i) => i.code === "changed-in-studio"), JSON.stringify(d.data));
    const res = parseResult(await studioPush(mock.ctx, { confirm: d.data.plan_hash as string }));
    assert.equal(res.isError, true);
    assert.match(res.summary, /conflict/);
  });

  it("pull brings Studio's version back into the folder (dry run first)", async () => {
    const dry = parseResult(await studioPull(mock.ctx, {}));
    const writes = dry.data.writes as Array<{ file: string; action: string }>;
    assert.ok(writes.some((w) => w.file === "src/server/Main.server.luau" && w.action === "update"), JSON.stringify(dry.data));
    const res = parseResult(await studioPull(mock.ctx, { confirm: dry.data.pull_hash as string }));
    assert.equal(res.isError, false, res.summary);
    assert.equal(readFileSync(join(dir, "src", "server", "Main.server.luau"), "utf8"), 'print("edited in studio")');
    const d = parseResult(await studioDiff(mock.ctx, {}));
    assert.deepEqual(d.data.ops, [], JSON.stringify(d.data));
    assert.equal((d.data.counts as Record<string, number>).unmanaged, 1);
  });

  it("snapshot_restore undoes the last push", async () => {
    const f = join(dir, "src", "shared", "Util.luau");
    const original = readFileSync(f, "utf8");
    writeFileSync(f, original.replace("return b + a", "return a * b"));
    const d = parseResult(await studioPush(mock.ctx, {}));
    const pushed = parseResult(await studioPush(mock.ctx, { confirm: d.data.plan_hash as string }));
    const snap = pushed.data.snapshot as string;
    const preview = parseResult(await snapshotRestore(mock.ctx, { id: snap }));
    assert.equal(preview.data.dry_run, true);
    const restored = parseResult(await snapshotRestore(mock.ctx, { id: snap, confirm: preview.data.restore_hash as string }));
    assert.equal(restored.isError, false, restored.summary);
    // Studio now has the pre-push source again, so the folder differs by exactly that script.
    const after = parseResult(await studioDiff(mock.ctx, {}));
    const ops = after.data.ops as Array<{ path: string }>;
    assert.deepEqual(ops.map((o) => o.path), ["game.ReplicatedStorage.Shared.Util"]);
  });

  it("RGblox never calls save_place or publishes", () => {
    const names = new Set(mock.calls().map((c) => c.name));
    assert.ok(!names.has("save_place"));
    assert.ok([...names].every((n) => ["list_roblox_studios", "execute_luau", "get_studio_state", "multi_edit"].includes(n)), [...names].join(","));
  });
});
