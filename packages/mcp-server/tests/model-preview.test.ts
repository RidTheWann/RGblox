import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelSolid, renderModelPreview } from "../src/core/model-preview.ts";
import { compileModel3d, type Model3dBlueprint } from "../src/core/model3d.ts";
import { cleanup, copyFixture, parseResult, toolCaller } from "./helpers.ts";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const props: Model3dBlueprint = {
  name: "PreviewProps",
  parts: [
    { kind: "part", name: "Base", pos: [0, 0.5, 0], size: [8, 1, 6], color: "#5b3a29", material: "WoodPlanks" },
    { kind: "part", name: "Orb", shape: "Ball", pos: [-2, 2, 0], size: [2, 2, 2], color: "#c084fc", material: "Neon", light: { brightness: 1, range: 8 } },
    { kind: "part", name: "Pipe", shape: "Cylinder", pos: [2, 1.5, 0], size: [3, 1, 1], color: "#9ca3af", material: "Metal" },
    { kind: "wedge", name: "Ramp", pos: [0, 1.5, 2], size: [2, 1, 2], color: "#57534e", material: "Slate" },
    { kind: "part", name: "Hitbox", pos: [0, 3, 0], size: [10, 6, 8], transparency: 1, color: "#ffffff" },
  ],
};

describe("model preview (ADR-039)", () => {
  it("renders a deterministic 2x2 sheet of the visible parts and says what it leaves out", () => {
    const model = compileModel3d(props).model;
    const a = renderModelPreview(model, { cell: 96 });
    const b = renderModelPreview(model, { cell: 96 });
    assert.deepEqual(a.png.subarray(0, 8), PNG);
    assert.equal(a.width, 192);
    assert.equal(a.height, 192);
    assert.ok(a.png.equals(b.png), "same model, same bytes");
    assert.equal(a.parts, 4);
    assert.deepEqual(a.views, ["front three-quarter", "back three-quarter", "front", "top"]);
    assert.ok(a.notes.some((n) => /1 invisible part/.test(n)), a.notes.join(" | "));
    assert.ok(a.notes.some((n) => /Not drawn: 1 PointLight/.test(n)), a.notes.join(" | "));
    assert.ok(a.notes.some((n) => /not Studio/.test(n)));
    assert.throws(() => renderModelPreview(compileModel3d({ name: "Empty", parts: [{ kind: "part", name: "Ghost", size: [1, 1, 1], transparency: 1 }] }).model), /no visible part/);
  });

  it("the grid gives the exact nearest distance near the parts and never overshoots far from them", () => {
    // Axis-aligned blocks scattered over a wide area: the grid must match a brute-force box distance.
    const boxes: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [];
    for (let i = 0; i < 60; i++) boxes.push({ pos: [((i * 37) % 50) - 25, ((i * 11) % 7) + 1, ((i * 53) % 40) - 20], size: [1 + (i % 3), 1 + (i % 4) * 0.5, 1 + (i % 5) * 0.4] });
    const model = compileModel3d({ name: "Scatter", parts: boxes.map((b, i) => ({ kind: "part" as const, name: `B${i}`, pos: b.pos, size: b.size, color: "#808080" })) }).model;
    const { solid, parts } = modelSolid(model);
    assert.equal(parts, 60);
    // compileModel3d recentres the model: read each box back as built.
    const built = (model.children ?? []).map((c) => {
      const pr = c.properties as { Size: number[] | { Vector3: number[] }; CFrame: { CFrame: { position: number[] } } };
      return { pos: pr.CFrame.CFrame.position, size: Array.isArray(pr.Size) ? pr.Size : pr.Size.Vector3 };
    });
    assert.equal(built.length, 60);
    const sharp = (x: number, y: number, z: number): number => {
      let best = Infinity;
      for (const b of built) {
        const q = [Math.abs(x - b.pos[0]!) - b.size[0]! / 2, Math.abs(y - b.pos[1]!) - b.size[1]! / 2, Math.abs(z - b.pos[2]!) - b.size[2]! / 2];
        const out = Math.hypot(Math.max(q[0]!, 0), Math.max(q[1]!, 0), Math.max(q[2]!, 0));
        best = Math.min(best, out + Math.min(Math.max(q[0]!, q[1]!, q[2]!), 0));
      }
      return best;
    };
    // The grid cell: the longest side of the parts' bounds over 24.
    const side = (a: number): number => Math.max(...built.map((b) => b.pos[a]! + b.size[a]! / 2)) - Math.min(...built.map((b) => b.pos[a]! - b.size[a]! / 2));
    const reach = Math.max(side(0), side(1), side(2)) / 24 - 1e-6;
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 4000; i++) {
      const x = rnd() * 70 - 35;
      const y = rnd() * 16 - 4;
      const z = rnd() * 56 - 28;
      const g = solid.d(x, y, z);
      const s = sharp(x, y, z);
      // The 0.03 edge rounding moves the surface inward by at most 0.03 * (sqrt(3) - 1): within that of the sharp boxes,
      // never short of them within a cell (where the grid is exact) and never past them anywhere (a lower bound).
      assert.ok(g <= s + 0.03, `overshoot at ${x},${y},${z}: ${g} > ${s}`);
      if (s < reach) assert.ok(g >= s - 1e-9 && g <= s + 0.03, `inexact at ${x},${y},${z}: ${g} vs ${s}`);
    }
  });

  it("model_build mode=preview returns the picture inline, from a template or a file", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = toolCaller({ baseDir: dir, env: process.env, session: () => { throw new Error("no studio"); } });
      const r = await call("model_build", { mode: "preview", blueprint: { name: "Tiny", parts: [{ kind: "part", name: "Block", pos: [0, 1, 0], size: [2, 2, 2], color: "#cc4444" }] } });
      const p = parseResult(r);
      assert.equal(p.isError, false, p.summary);
      assert.match(p.summary, /^Preview Tiny: 1 part\(s\) drawn/);
      assert.equal(p.data.size, "768x768");
      const img = r.content.find((c) => c.type === "image") as { data: string; mimeType: string } | undefined;
      assert.equal(img?.mimeType, "image/png");
      assert.deepEqual(Buffer.from(img!.data, "base64").subarray(0, 8), PNG);
      const missing = parseResult(await call("model_build", { mode: "preview" }));
      assert.ok(missing.isError);
      assert.match(missing.summary, /requires template or blueprint \(or file\)/);
      const outside = parseResult(await call("model_build", { mode: "preview", file: "../x.model.json" }));
      assert.ok(outside.isError);
    } finally {
      cleanup(dir);
    }
  });
});
