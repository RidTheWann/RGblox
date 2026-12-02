import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildProbeRequest, computePlan } from "../src/core/diff.ts";
import type { LiveState } from "../src/core/live.ts";
import { contentHash } from "../src/luau/hash.ts";
import { loadProject, walk } from "../src/project/load.ts";
import { cleanup, copyFixture } from "./helpers.ts";

describe("project loading", () => {
  it("native fixture: mode, classes, properties", () => {
    const dir = copyFixture("native-basic");
    try {
      const p = loadProject(dir);
      assert.equal(p.mode, "native");
      assert.equal(p.emitLegacyScripts, false);
      const byPath = new Map<string, string>();
      walk(p.tree, (n) => byPath.set(n.path.join("."), n.className + (n.runContext ? `/${n.runContext}` : "")));
      assert.equal(byPath.get("ServerScriptService.Server.Main"), "Script/Server");
      assert.equal(byPath.get("ReplicatedStorage.Shared.Util"), "ModuleScript");
      assert.equal(byPath.get("Workspace.Map.Box"), "Part");
      assert.equal(byPath.get("Workspace.Map.Greeting"), "StringValue");
      assert.deepEqual(p.issues, []);
    } finally {
      cleanup(dir);
    }
  });

  it("a Rojo project without rgblox.json is detected as rojo mode", () => {
    const dir = copyFixture("rojo-mix");
    try {
      assert.equal(loadProject(dir).mode, "rojo");
    } finally {
      cleanup(dir);
    }
  });

  it("reports duplicate names, bad paths and unsupported files", () => {
    const dir = copyFixture("native-basic");
    try {
      writeFileSync(join(dir, "src", "shared", "Util.lua"), "return 1\n");
      writeFileSync(join(dir, "src", "shared", "Model.rbxm"), "x");
      const p = loadProject(dir);
      const codes = p.issues.map((i) => i.code).sort();
      assert.ok(codes.includes("duplicate-name"), codes.join(","));
      assert.ok(codes.includes("unsupported-file"), codes.join(","));
    } finally {
      cleanup(dir);
    }
  });

  it("script-sync mode uses Studio's naming and marks the root as owned", () => {
    const dir = copyFixture("native-basic");
    try {
      mkdirSync(join(dir, "synced"));
      writeFileSync(join(dir, "synced", "Hud.local.luau"), "print(1)\n");
      writeFileSync(join(dir, "rgblox.json"), JSON.stringify({ version: 1, mode: "script-sync", project: "default.project.json", scriptSync: { roots: [{ instance: "StarterPlayer.StarterPlayerScripts.Synced", path: "synced" }] } }));
      const p = loadProject(dir);
      let hud: { className: string; scriptSyncOwned?: boolean } | undefined;
      walk(p.tree, (n) => {
        if (n.path.join(".") === "StarterPlayer.StarterPlayerScripts.Synced.Hud") hud = n;
      });
      assert.equal(hud?.className, "LocalScript");
      assert.equal(hud?.scriptSyncOwned, true);
    } finally {
      cleanup(dir);
    }
  });
});

describe("plan engine (pure, with synthetic live state)", () => {
  const dir = copyFixture("native-basic");
  const p = loadProject(dir);
  cleanup(dir);
  const mainSrc = (() => {
    let s = "";
    walk(p.tree, (n) => {
      if (n.name === "Main") s = n.source!;
    });
    return s;
  })();

  it("probe request covers managed roots, wanted properties and service points", () => {
    const req = buildProbeRequest(p);
    assert.deepEqual(req.roots.map((r) => r.join(".")).sort(), ["ReplicatedStorage.Shared", "ServerScriptService.Server", "Workspace.Map"]);
    assert.ok(req.want.some((w) => w.p.join(".") === "Workspace.Map.Box" && w.props.includes("Size")));
    assert.ok(req.points.some((x) => x.join(".") === "Workspace"));
  });

  it("is deterministic: same inputs, same plan hash", () => {
    const live: LiveState = { nodes: [], missingRoots: [], truncated: false, placeId: 1, errors: [] };
    assert.equal(computePlan(p, live).planHash, computePlan(p, live).planHash);
  });

  it("unmanaged script that differs is a conflict unless forced", () => {
    const live: LiveState = {
      nodes: [
        { p: ["ServerScriptService", "Server"], c: "Folder" },
        { p: ["ServerScriptService", "Server", "Main"], c: "Script", h: contentHash("other"), rc: "Server" },
      ],
      missingRoots: [],
      truncated: false,
      placeId: 1,
      errors: [],
    };
    const plan = computePlan(p, live);
    assert.ok(plan.issues.some((i) => i.code === "unmanaged-differs"));
    assert.ok(plan.blockers.length > 0);
    const forced = computePlan(p, live, { force: true });
    assert.ok(forced.ops.some((o) => o.path.join(".") === "ServerScriptService.Server.Main" && o.wire.src !== undefined && o.wire.mark === true));
  });

  it("matching unmanaged instances are adopted (marked) without rewriting", () => {
    const live: LiveState = {
      nodes: [
        { p: ["ServerScriptService", "Server"], c: "Folder" },
        { p: ["ServerScriptService", "Server", "Main"], c: "Script", h: contentHash(mainSrc), rc: "Server" },
      ],
      missingRoots: [],
      truncated: false,
      placeId: 1,
      errors: [],
    };
    const op = computePlan(p, live).ops.find((o) => o.path.join(".") === "ServerScriptService.Server.Main")!;
    assert.deepEqual(op.why, ["adopt"]);
    assert.equal(op.wire.src, undefined);
  });

  it("class change of a managed instance is delete + create; of an unmanaged one is a conflict", () => {
    const managed: LiveState = { nodes: [{ p: ["Workspace", "Map"], c: "Folder", m: true }, { p: ["Workspace", "Map", "Box"], c: "MeshPart", m: true }], missingRoots: [], truncated: false, placeId: 1, errors: [] };
    const ops = computePlan(p, managed).ops.filter((o) => o.path.join(".") === "Workspace.Map.Box").map((o) => o.kind);
    assert.deepEqual(ops, ["delete", "create"]);
    const unmanaged: LiveState = { ...managed, nodes: [{ p: ["Workspace", "Map"], c: "Folder", m: true }, { p: ["Workspace", "Map", "Box"], c: "MeshPart" }] };
    assert.ok(computePlan(p, unmanaged).issues.some((i) => i.code === "class-mismatch-unmanaged"));
  });

  it("ambiguous live paths are blocked and never modified", () => {
    const live: LiveState = { nodes: [{ p: ["Workspace", "Map"], c: "Folder", m: true }, { p: ["Workspace", "Map", "Box"], c: "Part", dup: 2 }], missingRoots: [], truncated: false, placeId: 1, errors: [] };
    const plan = computePlan(p, live);
    assert.ok(plan.issues.some((i) => i.code === "ambiguous"));
    assert.ok(!plan.ops.some((o) => o.path.join(".") === "Workspace.Map.Box"));
  });

  it("a truncated probe blocks apply", () => {
    const plan = computePlan(p, { nodes: [], missingRoots: [], truncated: true, placeId: 1, errors: [] });
    assert.ok(plan.blockers.some((b) => /truncated/.test(b)));
  });
});
