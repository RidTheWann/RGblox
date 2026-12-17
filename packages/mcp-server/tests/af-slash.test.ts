import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TimelineEvent } from "../src/core/vfx.ts";
import { compileVfx, VFX_PRESETS } from "../src/core/vfx.ts";

// AETHERFORGE sword slash library (ADR-054): AF-SLS-001 to 020, in library order.
const SLASHES = [
  "razor-crescent",
  "heavy-cleave",
  "twin-cross",
  "vertical-splitter",
  "rising-uppercut",
  "spiral-slash",
  "multi-crescent",
  "prism-slash",
  "helix-thrust",
  "piercing-wave",
  "tri-ribbon",
  "rift-slash",
  "flame-slash",
  "frost-slash",
  "thunder-slash",
  "gale-shear",
  "void-slash",
  "holy-slash",
  "venom-lash",
  "cosmic-slash",
] as const;

const def = (name: (typeof SLASHES)[number]) => VFX_PRESETS[name];
const events = (name: (typeof SLASHES)[number], target: string): TimelineEvent[] => (def(name).timeline ?? []).filter((e) => e.target === target);
const at = (name: (typeof SLASHES)[number], target: string, type: TimelineEvent["type"]): number[] => events(name, target).filter((e) => e.type === type).map((e) => e.t ?? 0);
/** VfxPlayer's count for a quality tier: max(1, floor(count * mult + 0.5)). */
const scaled = (n: number, m: number): number => Math.max(1, Math.floor(n * m + 0.5));

describe("AF-SLS sword slash library (ADR-054)", () => {
  it("has all twenty slashes, each grade A with no issues, within the emitter and phone budgets", () => {
    SLASHES.forEach((name, i) => {
      const d = def(name);
      assert.equal(d.family, "combat", name);
      assert.match(d.description, new RegExp(`AF-SLS-0${String(i + 1).padStart(2, "0")}\\b`), name);
      assert.ok(d.emitters.length <= 10, `${name}: ${d.emitters.length} emitters`);
      const { qa } = compileVfx({ preset: name });
      assert.equal(qa.grade, "A", `${name}: ${JSON.stringify(qa.issues)}`);
      assert.deepEqual(qa.issues, [], name);
      const p = qa.peakByQuality;
      assert.ok(p.low <= p.medium && p.medium <= p.high, `${name}: ${JSON.stringify(p)}`);
      assert.ok(p.low <= 400, `${name}: low tier peak ${p.low}`);
    });
  });

  it("thins every swing ribbon tail first: Width0 reaches zero no later than Width1", () => {
    // The splitter's fissure is a crack in the floor, not a swing ribbon: it closes from its far end.
    const notRibbons = new Set(["vertical-splitter/Fissure", "vertical-splitter/FissureGlow"]);
    for (const name of SLASHES) {
      for (const e of def(name).emitters.filter((x) => x.type === "beam" && !notRibbons.has(`${name}/${x.name}`))) {
        const end = (prop: string): number | undefined => {
          const ev = events(name, e.name).filter((x) => x.type === "tween" && x.prop === prop && x.to === 0).at(-1);
          return ev ? (ev.t ?? 0) + (ev.duration ?? 0) : undefined;
        };
        const w0 = end("Width0");
        const w1 = end("Width1");
        if (w0 !== undefined && w1 !== undefined) assert.ok(w0 <= w1 + 1e-9, `${name}/${e.name}: Width0 ends ${w0}, Width1 ${w1}`);
      }
    }
  });

  it("keeps each slash's stage beats (marker to time mapping)", () => {
    // Twin cross: the second stroke 0.11 s after the first, the crossing detonates 0.05 s later.
    assert.deepEqual(at("twin-cross", "Cut2", "enable"), [0.11]);
    assert.deepEqual(at("twin-cross", "Flash", "burst"), [0.16]);
    // Vertical splitter: the fissure opens on the hit (0.12 s) and is gone by 2.4 s; its light is medium tier and up.
    assert.deepEqual(at("vertical-splitter", "Fissure", "enable"), [0.12]);
    assert.deepEqual(at("vertical-splitter", "Fissure", "disable"), [2.4]);
    for (const f of (def("vertical-splitter").timeline ?? []).filter((e) => e.type === "flash")) assert.equal(f.minQuality, "medium");
    // Rift: tears open at 0.06 s and has zipped shut by 0.83 s.
    for (const half of ["RimA", "RimB", "RiftA", "RiftB"]) {
      assert.deepEqual(at("rift-slash", half, "enable"), [0.06], half);
      assert.ok(Math.max(...at("rift-slash", half, "disable")) <= 0.83, half);
    }
    // Frost: the ice band is gone by 0.3 s and shatters into splinters along its length at 0.26 s.
    assert.ok(Math.max(...at("frost-slash", "Ice", "disable")) <= 0.3);
    for (const s of ["SplintersR", "SplintersM", "SplintersL"]) assert.deepEqual(at("frost-slash", s, "burst"), [0.26], s);
    // Void: the cut collapses into a point at 0.3 s after its bow swings out from shallow to full.
    assert.deepEqual(at("void-slash", "Collapse", "burst"), [0.3]);
    for (const t of ["Rim", "Void"]) assert.ok(events("void-slash", t).some((e) => e.type === "tween" && e.prop === "CurveSize0" && e.t === 0.04), t);
    // Venom: the two tendrils writhe (their bows flip) a half beat apart.
    assert.deepEqual([...new Set(events("venom-lash", "TendrilA").filter((e) => e.prop === "CurveSize0").map((e) => e.t))], [0, 0.1]);
    assert.deepEqual([...new Set(events("venom-lash", "TendrilB").filter((e) => e.prop === "CurveSize0").map((e) => e.t))], [0.05, 0.15]);
    // Cosmic: the astrolabe pops at 0.2 s.
    assert.ok(events("cosmic-slash", "Astro1").some((e) => e.type === "tween" && e.prop === "Scale" && e.t === 0.2));
  });

  it("shapes piercing-wave as a loop for VfxPlayer.projectile and keeps gale-shear unlit", () => {
    const wave = def("piercing-wave");
    assert.equal(wave.loop, true);
    assert.equal(wave.duration, 0);
    assert.deepEqual(at("piercing-wave", "LaunchRing", "burst"), [0]);
    assert.equal(def("gale-shear").lights, undefined, "the wind slash has no light");
  });

  it("thins the phone tier where the library asks: fewer rings, shards and facets on low", () => {
    // The third spiral ring and third astrolabe ring are medium tier and up.
    for (const e of events("spiral-slash", "Ring3F")) assert.equal(e.minQuality, "medium", JSON.stringify(e));
    const astro3 = events("cosmic-slash", "Astro3").find((e) => e.prop === "Transparency" && e.to !== 1);
    assert.equal(astro3?.minQuality, "medium");
    const burst = (name: (typeof SLASHES)[number], emitter: string): number => def(name).emitters.find((e) => e.name === emitter)!.burst!;
    const low = (name: (typeof SLASHES)[number]): number => def(name).scalability!.low!;
    assert.deepEqual([burst("vertical-splitter", "Shards"), scaled(burst("vertical-splitter", "Shards"), low("vertical-splitter"))], [18, 8]);
    assert.deepEqual([burst("rift-slash", "Shards"), scaled(burst("rift-slash", "Shards"), low("rift-slash"))], [14, 6]);
    // Rift's lightning beam is medium tier and up; low keeps the rift and the spark crackle.
    assert.equal(events("rift-slash", "Bolt").find((e) => e.type === "enable")?.minQuality, "medium");
  });
});
