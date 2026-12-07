import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ICON_FINISHES } from "../src/core/icon-atlas.ts";
import { ICON_NAMES } from "../src/core/icons.ts";
import { goldenChanges, iconGoldens, readGoldens } from "./icon-goldens.ts";

// Visual regression (ADR-024): every icon, every finish, compared with the pixels last reviewed by eye.

describe("golden icon cells", () => {
  it("draws every icon in every finish exactly as last reviewed", () => {
    const want = readGoldens();
    const changed = goldenChanges(want, iconGoldens());
    assert.deepEqual(
      changed,
      [],
      `${changed.length} icon cell(s) changed. If that was meant, look at them (node scripts/icon-review.mjs <icons> --before ` +
        "<older copy of packages/mcp-server>) and record them (node scripts/icon-goldens.mjs --write); otherwise it is a regression.",
    );
  });

  it("covers every finish and every icon", () => {
    const want = readGoldens();
    assert.deepEqual(Object.keys(want.finishes).sort(), [...ICON_FINISHES].sort());
    for (const finish of ICON_FINISHES) assert.deepEqual(Object.keys(want.finishes[finish]!).sort(), [...ICON_NAMES].sort(), finish);
  });

  it("names exactly the cells that differ", () => {
    const a = { about: "", cell: 64, ink: "#FFFFFF", finishes: { flat: { coin: "1", gem: "2" }, render: { coin: "3" } } };
    const b = { about: "", cell: 64, ink: "#FFFFFF", finishes: { flat: { coin: "1", gem: "9" }, render: { coin: "3", star: "4" } } };
    assert.deepEqual(goldenChanges(a, b), ["flat/gem", "render/star"]);
    assert.deepEqual(goldenChanges(a, { ...a, cell: 96 }), ["cell/ink 64 #FFFFFF -> 96 #FFFFFF"]);
  });
});
