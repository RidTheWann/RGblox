import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { ICON_FINISHES, renderCell, renderIconAtlas, sha256, type IconAtlasManifest } from "../src/core/icon-atlas.ts";
import { hasPackDesign } from "../src/core/icon-pack.ts";
import { iconRolesUsed, iconUsesInk, normalizeHex, paletteNotes, parseIconPalette } from "../src/core/icon-palette.ts";
import { CONTENT_ICON_NAMES, ICONS, SYSTEM_ICON_NAMES } from "../src/core/icons.ts";
import { toRgba8 } from "../src/core/raster.ts";
import { PlanOnlyTransport, StudioSession } from "../src/transport/session.ts";
import type { ToolResult } from "../src/tools/context.ts";
import { cleanup, copyFixture, decodePng, parseResult, toolCaller } from "./helpers.ts";

// Icon palette (ADR-022): per-icon colours and the system ink, from gui_build arguments or assets/ui/style.json.

const callIn = (dir: string): ((name: string, args: Record<string, unknown>) => Promise<ToolResult>) =>
  toolCaller({ baseDir: dir, env: {}, session: () => new StudioSession(new PlanOnlyTransport("test")) });

const cellHash = (name: string, finish: (typeof ICON_FINISHES)[number], ink: string, colors?: Record<string, string>): string =>
  sha256(toRgba8(renderCell(ICONS[name]!, 64, finish, ink, colors)));

/** sha256 of one cell's RGBA8 bytes, cut from a decoded sheet at the offset its manifest records. */
function cellBytes(png: Uint8Array, manifest: IconAtlasManifest, name: string): string {
  const sheet = decodePng(png);
  const { offset, size } = manifest.icons[name]!;
  const rows: Uint8Array[] = [];
  for (let y = 0; y < size[1]; y++) {
    const start = ((offset[1] + y) * sheet.w + offset[0]) * 4;
    rows.push(sheet.rgba.subarray(start, start + size[0] * 4));
  }
  return sha256(Buffer.concat(rows));
}

describe("icon palette: values", () => {
  it("normalizes #RGB and #RRGGBB to upper-case #RRGGBB and rejects anything else", () => {
    assert.equal(normalizeHex("#fff"), "#FFFFFF");
    assert.equal(normalizeHex(" #a1B2c3 "), "#A1B2C3");
    for (const bad of ["fff", "#ffff", "#12345", "#1234567", "#12345678", "#GGGGGG", "red", "", 0xffffff, null, undefined, ["#fff"]]) {
      assert.equal(normalizeHex(bad), undefined, String(bad));
    }
  });

  it("validates a palette and names the path of the first fault", () => {
    const ok = parseIconPalette({ ink: "#000", colors: { coin: { base: "#ffb703", accent: "#C77800" } } }, "icon_palette");
    assert.deepEqual(ok, { palette: { ink: "#000000", colors: { coin: { accent: "#C77800", base: "#FFB703" } } } });
    assert.deepEqual(parseIconPalette({}, "x"), { palette: {} });
    const err = (raw: Record<string, unknown>): string => {
      const r = parseIconPalette(raw, "icon_palette", (n) => (n === "coins" ? "coin" : undefined));
      assert.ok("error" in r, JSON.stringify(r));
      return r.error;
    };
    assert.match(err({ ink: "white" }), /icon_palette\.ink.*#RRGGBB/);
    assert.match(err({ colors: { coin: { base: "#12345" } } }), /icon_palette\.colors\.coin\.base/);
    assert.match(err({ colors: { coin: { primary: "#123456" } } }), /icon_palette\.colors\.coin\.primary.*base, accent, shade, light/);
    assert.match(err({ colors: { coins: { base: "#123456" } } }), /unknown icon "coins".*did you mean coin/);
    assert.match(err({ colors: ["coin"] }), /icon_palette\.colors must be an object/);
    assert.match(err({ colors: { coin: "#123456" } }), /icon_palette\.colors\.coin must be an object/);
    assert.match(err({ colors: {}, extra: 1 }), /icon_palette\.extra is not a palette field/);
  });
});

describe("icon palette: what each finish uses", () => {
  it("uses no role colours in silhouette and duotone, only base for system icons, and the ink only where it shows", () => {
    for (const name of Object.keys(ICONS)) {
      const def = ICONS[name]!;
      for (const finish of ICON_FINISHES) {
        const roles = iconRolesUsed(name, finish);
        // The pack finish draws the icons its own drawings cover in their own colours (ADR-042).
        const own = finish === "pack" && hasPackDesign(name);
        if (finish === "silhouette" || finish === "duotone" || own) assert.deepEqual([...roles], [], `${name} ${finish}`);
        else if (def.kind === "system") assert.deepEqual([...roles], ["base"], `${name} ${finish}`);
        else assert.ok(roles.size > 0, `${name} ${finish}`);
        assert.equal(iconUsesInk(name, finish), (def.kind === "system" && !own) || finish === "silhouette" || finish === "duotone", `${name} ${finish}`);
      }
    }
  });

  it("is right about every role of every content icon in the 2D finishes: a used role changes pixels, an unused one never does", () => {
    for (const finish of ["shaded", "3d"] as const) {
      for (const name of CONTENT_ICON_NAMES) {
        const base = cellHash(name, finish, "#FFFFFF");
        const used = iconRolesUsed(name, finish);
        for (const role of ["base", "accent", "shade", "light"] as const) {
          const changed = cellHash(name, finish, "#FFFFFF", { [role]: "#13A8F0" }) !== base;
          assert.equal(changed, used.has(role), `${name} ${finish} ${role}: pixels ${changed ? "changed" : "unchanged"}`);
        }
      }
    }
  });

  it("is right about system icons: base recolours them, the other roles never do", () => {
    for (const name of SYSTEM_ICON_NAMES.slice(0, 6)) {
      for (const finish of ["flat", "outlined", "render"] as const) {
        const plain = cellHash(name, finish, "#FFFFFF");
        assert.notEqual(cellHash(name, finish, "#FFFFFF", { base: "#13A8F0" }), plain, `${name} ${finish} base`);
        for (const role of ["accent", "shade", "light"]) assert.equal(cellHash(name, finish, "#FFFFFF", { [role]: "#13A8F0" }), plain, `${name} ${finish} ${role}`);
      }
    }
  });

  it("is right about the ink in every finish: it changes the cell exactly where iconUsesInk says so", () => {
    for (const name of ["coin", "gem", "plus", "close"]) {
      for (const finish of ICON_FINISHES) {
        for (const colors of [undefined, { base: "#E63946" }]) {
          const changed = cellHash(name, finish, "#FFFFFF", colors) !== cellHash(name, finish, "#13A8F0", colors);
          assert.equal(changed, iconUsesInk(name, finish, colors), `${name} ${finish} ${colors ? "with base" : "plain"}: pixels ${changed ? "changed" : "unchanged"}`);
        }
      }
    }
  });

  it("is right about the roles the render finish's models read (sampled models, 64 px)", () => {
    for (const name of ["coin", "gem", "sword", "potion", "chest", "heart", "shield", "key"]) {
      const base = cellHash(name, "render", "#FFFFFF");
      const used = iconRolesUsed(name, "render");
      for (const role of ["base", "accent", "shade", "light"] as const) {
        const changed = cellHash(name, "render", "#FFFFFF", { [role]: "#13A8F0" }) !== base;
        assert.equal(changed, used.has(role), `${name} render ${role}: pixels ${changed ? "changed" : "unchanged"}`);
      }
    }
  });

  it("names every override that changes nothing, instead of ignoring it", () => {
    const notes = paletteNotes({ ink: "#000000", colors: { coin: { base: "#123456" }, plus: { accent: "#123456" }, heart: { base: "#654321" } } }, ["coin", "plus"], "duotone");
    assert.ok(notes.some((n) => /coin.*base.*no effect.*duotone/.test(n)), notes.join(" | "));
    assert.ok(notes.some((n) => /plus.*accent/.test(n)), notes.join(" | "));
    assert.ok(notes.some((n) => /heart.*not in this set/.test(n)), notes.join(" | "));
    assert.deepEqual(paletteNotes({ ink: "#000000" }, ["coin"], "flat"), ["ink #000000 has no effect: no icon in this set uses it in the flat finish"]);
    assert.deepEqual(paletteNotes({ colors: { coin: { base: "#123456" } } }, ["coin"], "flat"), []);
  });
});

describe("gui_build mode=icons palette", () => {
  const icons = ["coin", "gem", "plus", "close"];

  it("renders the default palette when none is given: the same pixels as before palettes existed", async () => {
    const dir = copyFixture("native-basic");
    try {
      const wrote = parseResult(await callIn(dir)("gui_build", { mode: "icons", write: true, icons, icon_finish: "chunky", icon_cell: 64 }));
      assert.equal(wrote.isError, false, wrote.summary);
      const manifest = JSON.parse(readFileSync(join(dir, "assets/ui/icons/icons.json"), "utf8")) as IconAtlasManifest;
      assert.equal(manifest.pixels, renderIconAtlas({ icons, finish: "chunky", cell: 64 }).manifest.pixels);
      assert.deepEqual(manifest.palette, { ink: "#FFFFFF" });
      assert.deepEqual(wrote.data.palette, { ink: "#FFFFFF", colors: {}, source: { ink: "default", colors: "default" } });
    } finally {
      cleanup(dir);
    }
  });

  it("applies icon_colors to that icon only and icon_ink to system icons, and records both in the manifest", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = callIn(dir);
      const plain = renderIconAtlas({ icons, finish: "flat", cell: 64 });
      const wrote = parseResult(await call("gui_build", { mode: "icons", write: true, icons, icon_finish: "flat", icon_cell: 64, icon_ink: "#1b2440", icon_colors: { coin: { base: "#3A86FF" } } }));
      assert.equal(wrote.isError, false, wrote.summary);
      const manifest = JSON.parse(readFileSync(join(dir, "assets/ui/icons/icons.json"), "utf8")) as IconAtlasManifest;
      assert.deepEqual(manifest.palette, { ink: "#1B2440", colors: { coin: { base: "#3A86FF" } } });
      const painted = renderIconAtlas({ icons, finish: "flat", cell: 64, ink: "#1B2440", colors: { coin: { base: "#3A86FF" } } });
      assert.equal(manifest.pixels, painted.manifest.pixels, "the manifest describes the image on disk");
      const before = plain.png;
      const after = readFileSync(join(dir, "assets/ui/icons/icons.png"));
      assert.notEqual(cellBytes(after, manifest, "coin"), cellBytes(before, plain.manifest, "coin"), "coin repainted");
      assert.equal(cellBytes(after, manifest, "gem"), cellBytes(before, plain.manifest, "gem"), "gem untouched");
      assert.notEqual(cellBytes(after, manifest, "plus"), cellBytes(before, plain.manifest, "plus"), "system icon in the ink");

      // The next render with no palette arguments keeps the recorded one: same pixels.
      const again = parseResult(await call("gui_build", { mode: "icons", write: true, icons }));
      assert.equal(again.isError, false, again.summary);
      assert.deepEqual(again.data.palette, { ink: "#1B2440", colors: { coin: { base: "#3A86FF" } }, source: { ink: "manifest", colors: "manifest" } });
      assert.equal(JSON.parse(readFileSync(join(dir, "assets/ui/icons/icons.json"), "utf8")).pixels, manifest.pixels);
      // icon_colors {} clears the per-icon colours; the ink stays.
      const cleared = parseResult(await call("gui_build", { mode: "icons", write: true, icons, icon_colors: {} }));
      assert.deepEqual(cleared.data.palette, { ink: "#1B2440", colors: {}, source: { ink: "manifest", colors: "args" } });
    } finally {
      cleanup(dir);
    }
  });

  it("reads the palette from assets/ui/style.json, lets arguments win, and keeps the upload only while pixels hold", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = callIn(dir);
      mkdirSync(join(dir, "assets/ui"), { recursive: true });
      writeFileSync(join(dir, "assets/ui/style.json"), JSON.stringify({ theme: { base: "simulator" }, icon_palette: { colors: { coin: { base: "#2EC27E" } } } }));
      const first = parseResult(await call("gui_build", { mode: "icons", write: true, icons, icon_finish: "flat", icon_cell: 64 }));
      assert.deepEqual(first.data.palette, { ink: "#FFFFFF", colors: { coin: { base: "#2EC27E" } }, source: { ink: "default", colors: "style" } });
      await call("gui_build", { mode: "icons", atlas_image: "4242", write: true });

      const same = parseResult(await call("gui_build", { mode: "icons", icons }));
      assert.equal((same.data.plan as { upload: string }).upload, "kept", "unchanged palette: same pixels, upload kept");
      const unused = parseResult(await call("gui_build", { mode: "icons", icons, icon_colors: { coin: { base: "#2EC27E" }, gem: { accent: "#000000" }, plus: { accent: "#000000" } } }));
      assert.equal((unused.data.plan as { upload: string }).upload, "kept", "an override with no effect keeps the pixels");
      const notes = unused.data.palette_notes as string[];
      assert.ok(notes.some((n) => /plus.*accent/.test(n)) && notes.some((n) => /gem.*accent/.test(n)), JSON.stringify(notes));
      const changed = parseResult(await call("gui_build", { mode: "icons", icons, icon_colors: { coin: { base: "#E63946" } } }));
      assert.equal((changed.data.plan as { upload: string; dropped_image?: string }).upload, "needed");
      assert.equal((changed.data.plan as { dropped_image?: string }).dropped_image, "rbxassetid://4242");
      assert.equal((changed.data.palette as { source: { colors: string } }).source.colors, "args");
      // Arguments are one render's override: the manifest records them, but the style spec wins again next time.
      await call("gui_build", { mode: "icons", write: true, icons, icon_colors: { coin: { base: "#E63946" } } });
      const recorded = JSON.parse(readFileSync(join(dir, "assets/ui/icons/icons.json"), "utf8")) as IconAtlasManifest;
      assert.deepEqual(recorded.palette?.colors, { coin: { base: "#E63946" } });
      const back = parseResult(await call("gui_build", { mode: "icons", icons }));
      assert.deepEqual(back.data.palette, { ink: "#FFFFFF", colors: { coin: { base: "#2EC27E" } }, source: { ink: "manifest", colors: "style" } });
      assert.equal((back.data.plan as { upload: string }).upload, "needed", "back to the style's colours: new pixels");
    } finally {
      cleanup(dir);
    }
  });

  it("refuses a malformed palette from arguments or style.json and writes nothing", async () => {
    const dir = copyFixture("native-basic");
    try {
      const call = callIn(dir);
      const refused = async (args: Record<string, unknown>, pattern: RegExp): Promise<void> => {
        const r = parseResult(await call("gui_build", { mode: "icons", write: true, icons, ...args }));
        assert.equal(r.isError, true, JSON.stringify(args));
        assert.match(r.summary, pattern);
        assert.equal(existsSync(join(dir, "assets/ui/icons")), false, "nothing written");
      };
      await refused({ icon_ink: "white" }, /icon_ink.*#RRGGBB/);
      await refused({ icon_colors: { coin: { base: "#12" } } }, /icon_colors\.coin\.base/);
      await refused({ icon_colors: { coin: { glow: "#123456" } } }, /icon_colors\.coin\.glow/);
      await refused({ icon_colors: { coins: { base: "#123456" } } }, /unknown icon "coins".*coin/);
      mkdirSync(join(dir, "assets/ui"), { recursive: true });
      writeFileSync(join(dir, "assets/ui/style.json"), "{ not json");
      await refused({}, /assets\/ui\/style\.json is not JSON/);
      writeFileSync(join(dir, "assets/ui/style.json"), JSON.stringify({ icon_palette: { ink: "#12345G" } }));
      await refused({}, /style\.json icon_palette\.ink/);
      // Arguments do not rescue a broken style.json: the spec must be fixed, not bypassed.
      await refused({ icon_ink: "#FFFFFF" }, /style\.json icon_palette\.ink/);
    } finally {
      cleanup(dir);
    }
  });

  it("checks the palette in the core renderer, in a hand-edited manifest, and refuses it beside atlas_image", async () => {
    assert.throws(() => renderIconAtlas({ icons: ["coin"], ink: "white" }), /ink must be a colour like #RRGGBB/);
    assert.throws(() => renderIconAtlas({ icons: ["coin"], colors: { dragon: { base: "#FFFFFF" } } }), /colors has an unknown icon "dragon"/);
    assert.throws(() => renderIconAtlas({ icons: ["coin"], colors: { coin: { glow: "#FFFFFF" } as never } }), /colors\.coin\.glow is not a colour role/);
    assert.equal(renderIconAtlas({ icons: ["plus"], ink: "#fff" }).manifest.pixels, renderIconAtlas({ icons: ["plus"] }).manifest.pixels, "#fff is #FFFFFF");
    const dir = copyFixture("native-basic");
    try {
      const call = callIn(dir);
      const path = join(dir, "assets/ui/icons/icons.json");
      await call("gui_build", { mode: "icons", write: true, icons, icon_finish: "flat", icon_cell: 64 });
      const mixed = parseResult(await call("gui_build", { mode: "icons", atlas_image: "77", icon_ink: "#000000", write: true }));
      assert.equal(mixed.isError, true);
      assert.match(mixed.summary, /atlas_image only records an upload/);
      assert.equal(JSON.parse(readFileSync(path, "utf8")).image, undefined, "nothing recorded");
      // A hand-edited palette that is not a palette makes the manifest unusable, and says why.
      writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), palette: { ink: "blue" } }));
      const status = parseResult(await call("gui_build", { mode: "icons" }));
      assert.deepEqual(status.data.atlas, { status: "invalid", reason: 'palette.ink must be a colour like #RRGGBB or #RGB, not "blue"' });
    } finally {
      cleanup(dir);
    }
  });

  it("renders the same bytes for the same palette, and reads manifests written before palettes existed", async () => {
    const a = renderIconAtlas({ icons, finish: "sticker", cell: 64, ink: "#22AA55", colors: { gem: { base: "#FF00AA" } } });
    const b = renderIconAtlas({ icons, finish: "sticker", cell: 64, ink: "#22AA55", colors: { gem: { base: "#FF00AA" } } });
    assert.equal(sha256(a.png), sha256(b.png));
    const dir = copyFixture("native-basic");
    try {
      const call = callIn(dir);
      await call("gui_build", { mode: "icons", write: true, icons, icon_finish: "flat", icon_cell: 64 });
      const path = join(dir, "assets/ui/icons/icons.json");
      const { palette: _drop, ...old } = JSON.parse(readFileSync(path, "utf8")) as IconAtlasManifest;
      writeFileSync(path, JSON.stringify({ ...old, image: "rbxassetid://99" }));
      const plan = parseResult(await call("gui_build", { mode: "icons", icons }));
      assert.equal(plan.isError, false, plan.summary);
      assert.equal((plan.data.plan as { upload: string }).upload, "kept");
      assert.deepEqual(plan.data.palette, { ink: "#FFFFFF", colors: {}, source: { ink: "default", colors: "default" } });
    } finally {
      cleanup(dir);
    }
  });
});
