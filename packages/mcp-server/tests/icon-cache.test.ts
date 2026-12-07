import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { atlasPixels, planIconAtlas, renderCellRgba, renderIconAtlas, type IconAtlasManifest } from "../src/core/icon-atlas.ts";
import { CELL_CACHE_DIR, CellMemory, IconCellCache, cellKey, clearIconCellMemory, codeFingerprint } from "../src/core/icon-cache.ts";
import { iconsMode } from "../src/tools/gui-icons.ts";
import { cleanup, copyFixture, parseResult } from "./helpers.ts";

// The icon cell cache (ADR-023): finished cells keyed on everything that draws them, in memory for a session and on
// disk under .rgblox/ across sessions, so a dry run or an unchanged render costs no ray marching.

const SIX = ["coin", "gem", "heart", "plus", "close", "star"];
const HEX64 = /^[0-9a-f]{64}$/;

const run = (dir: string, args: Record<string, unknown>) => parseResult(iconsMode(dir, args));
const cellsOf = (r: { data: Record<string, unknown> }) => ({ rendered: r.data.cells_drawn, reused: r.data.cells_reused });
const cacheDir = (dir: string) => join(dir, CELL_CACHE_DIR);
const cacheFiles = (dir: string) => (existsSync(cacheDir(dir)) ? readdirSync(cacheDir(dir)).filter((f) => f.endsWith(".cell")) : []);
const manifestOf = (dir: string) => JSON.parse(readFileSync(join(dir, "assets/ui/icons/icons.json"), "utf8")) as IconAtlasManifest & { render_key?: string };

beforeEach(() => clearIconCellMemory());

describe("icon cell cache: keys", () => {
  it("names every input of a cell and the code that draws it", () => {
    const base = { name: "coin", finish: "render", cell: 64, ink: "#FFFFFF" } as const;
    const keys = [
      cellKey(base, "code-a"),
      cellKey({ ...base, name: "gem" }, "code-a"),
      cellKey({ ...base, finish: "3d" }, "code-a"),
      cellKey({ ...base, cell: 96 }, "code-a"),
      cellKey({ ...base, ink: "#000000" }, "code-a"),
      cellKey({ ...base, colors: { base: "#123456" } }, "code-a"),
      cellKey({ ...base, colors: { accent: "#123456" } }, "code-a"),
      cellKey(base, "code-b"),
    ];
    assert.equal(new Set(keys).size, keys.length, "every input changes the key");
    for (const k of keys) assert.match(k, HEX64);
    assert.equal(cellKey(base, "code-a"), keys[0], "the same inputs give the same key");
  });

  it("fingerprints the drawing code once per process", () => {
    assert.match(codeFingerprint(), HEX64);
    assert.equal(codeFingerprint(), codeFingerprint());
  });
});

describe("icon cell cache: storage", () => {
  it("serves a cell from memory, then from disk in a new session, and the bytes are the rendered ones", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-cells-"));
    try {
      const plan = planIconAtlas({ icons: ["coin"], finish: "flat", cell: 64 });
      const fresh = renderCellRgba(plan, "coin");
      const cache = new IconCellCache({ root: dir, persist: true });
      assert.deepEqual(cache.cell(plan, "coin"), fresh);
      assert.deepEqual(cache.cell(plan, "coin"), fresh);
      assert.deepEqual(cache.stats, { rendered: 1, memory: 1, disk: 0, corrupt: 0 });
      assert.equal(readFileSync(join(dir, ".rgblox/.gitignore"), "utf8"), "*\n", "the state folder stays out of git");
      clearIconCellMemory();
      const later = new IconCellCache({ root: dir, persist: false });
      assert.deepEqual(later.cell(plan, "coin"), fresh);
      assert.deepEqual(later.stats, { rendered: 0, memory: 0, disk: 1, corrupt: 0 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes nothing to disk when it may not persist", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-cells-"));
    try {
      new IconCellCache({ root: dir, persist: false }).cell(planIconAtlas({ icons: ["coin"], finish: "flat", cell: 64 }), "coin");
      assert.equal(existsSync(join(dir, ".rgblox")), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("never serves a damaged entry: it renders the cell again and replaces the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-cells-"));
    try {
      const plan = planIconAtlas({ icons: ["coin", "gem"], finish: "flat", cell: 64 });
      const fresh = { coin: renderCellRgba(plan, "coin"), gem: renderCellRgba(plan, "gem") };
      const seed = new IconCellCache({ root: dir, persist: true });
      seed.cell(plan, "coin");
      seed.cell(plan, "gem");
      const [coinFile, gemFile] = ["coin", "gem"].map((n) => join(cacheDir(dir), `${cellKey({ name: n, finish: "flat", cell: 64, ink: "#FFFFFF" })}.cell`));
      const good = { coin: readFileSync(coinFile!), gem: readFileSync(gemFile!) };
      const damage: Array<[string, () => void]> = [
        ["truncated", () => writeFileSync(coinFile!, good.coin.subarray(0, good.coin.length - 7))],
        ["one payload byte flipped", () => writeFileSync(coinFile!, Buffer.from(good.coin.map((b, i) => (i === good.coin.length - 100 ? b ^ 0xff : b))))],
        ["foreign magic", () => writeFileSync(coinFile!, Buffer.concat([Buffer.from("NOTACELL"), good.coin.subarray(8)]))],
        ["another cell's entry", () => writeFileSync(coinFile!, good.gem)],
        ["empty", () => writeFileSync(coinFile!, "")],
      ];
      for (const [what, hurt] of damage) {
        hurt();
        clearIconCellMemory();
        const cache = new IconCellCache({ root: dir, persist: true });
        assert.deepEqual(cache.cell(plan, "coin"), fresh.coin, what);
        assert.deepEqual(cache.stats, { rendered: 1, memory: 0, disk: 0, corrupt: 1 }, what);
        assert.deepEqual(readFileSync(coinFile!), good.coin, `${what}: replaced by a good entry`);
      }
      // A dry-run cache does not repair (it writes nothing), but it does not use the damage either.
      writeFileSync(coinFile!, good.gem);
      clearIconCellMemory();
      const dry = new IconCellCache({ root: dir, persist: false });
      assert.deepEqual(dry.cell(plan, "coin"), fresh.coin);
      assert.deepEqual(readFileSync(coinFile!), good.gem, "left as found");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps memory and disk within their limits, dropping the least recently used first", () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-cells-"));
    try {
      const plan = planIconAtlas({ icons: SIX, finish: "flat", cell: 64 });
      const cellBytes = 64 * 64 * 4;
      const memory = new CellMemory(3 * cellBytes);
      const cache = new IconCellCache({ root: dir, persist: true, memory, diskLimitBytes: 4 * (cellBytes + 200) });
      for (const name of SIX) cache.cell(plan, name);
      assert.ok(memory.bytes <= 3 * cellBytes, `memory ${memory.bytes}`);
      assert.equal(memory.size, 3);
      cache.cell(plan, "close"); // recent: from memory
      assert.equal(cache.stats.memory, 1);
      cache.cell(plan, "coin"); // evicted from memory long ago, still on disk until pruned
      assert.equal(cache.stats.disk, 1);
      cache.flush();
      const files = cacheFiles(dir);
      assert.ok(files.length <= 4 && files.length >= 2, `${files.length} files after pruning`);
      const keyOf = (n: string) => `${cellKey({ name: n, finish: "flat", cell: 64, ink: "#FFFFFF" })}.cell`;
      assert.ok(files.includes(keyOf("coin")), "a cell read from disk counts as recently used");
      assert.ok(!files.includes(keyOf("gem")), "the least recently used cell goes first");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("gui_build mode=icons with the cell cache", () => {
  it("plans a first dry run without rendering anything or writing anything", () => {
    const dir = copyFixture("native-basic");
    try {
      const r = run(dir, { icons: SIX, icon_finish: "render", icon_cell: 64 });
      assert.equal(r.isError, false, r.summary);
      assert.deepEqual(cellsOf(r), { rendered: 0, reused: 0 });
      assert.deepEqual((r.data.plan as { size: number[] }).size, renderIconAtlas({ icons: SIX, finish: "flat", cell: 64 }).manifest.size);
      assert.equal((r.data.plan as { upload: string }).upload, "needed");
      assert.equal(existsSync(join(dir, ".rgblox")), false);
      assert.equal(existsSync(join(dir, "assets/ui/icons")), false);
    } finally {
      cleanup(dir);
    }
  });

  it("leaves an unchanged atlas alone: no render, the PNG untouched, the same manifest", () => {
    const dir = copyFixture("native-basic");
    try {
      const first = run(dir, { icons: SIX, icon_finish: "3d", icon_cell: 64, write: true });
      assert.deepEqual(cellsOf(first), { rendered: 6, reused: 0 });
      assert.match(manifestOf(dir).render_key ?? "", HEX64);
      const png = join(dir, "assets/ui/icons/icons.png");
      const before = { bytes: readFileSync(png), mtime: statSync(png).mtimeMs, manifest: manifestOf(dir) };
      clearIconCellMemory();
      const again = run(dir, { icons: SIX, write: true });
      assert.equal(again.isError, false, again.summary);
      assert.equal(again.data.unchanged, true);
      assert.deepEqual(cellsOf(again), { rendered: 0, reused: 0 });
      assert.match(again.summary, /unchanged/i);
      assert.deepEqual(readFileSync(png), before.bytes);
      assert.equal(statSync(png).mtimeMs, before.mtime, "not rewritten");
      assert.deepEqual(manifestOf(dir), before.manifest);
      assert.equal(again.data.sha256, before.manifest.sha256);
      assert.equal(again.data.bytes, before.bytes.length);
    } finally {
      cleanup(dir);
    }
  });

  it("keeps a recorded upload on an unchanged dry run without rendering, in a new session too", () => {
    const dir = copyFixture("native-basic");
    try {
      run(dir, { icons: SIX, icon_finish: "render", icon_cell: 64, write: true });
      run(dir, { atlas_image: "5150", write: true });
      clearIconCellMemory();
      rmSync(cacheDir(dir), { recursive: true });
      const r = run(dir, { icons: SIX });
      assert.equal((r.data.plan as { upload: string }).upload, "kept");
      assert.deepEqual(cellsOf(r), { rendered: 0, reused: 0 });
    } finally {
      cleanup(dir);
    }
  });

  it("renders only the cell a colour change touches, using the disk cache of an earlier session", () => {
    const dir = copyFixture("native-basic");
    try {
      run(dir, { icons: SIX, icon_finish: "render", icon_cell: 64, write: true });
      run(dir, { atlas_image: "5150", write: true });
      clearIconCellMemory();
      const recolor = { icon_colors: { coin: { base: "#2EC27E" } } };
      const dry = run(dir, { icons: SIX, ...recolor });
      assert.equal((dry.data.plan as { upload: string }).upload, "needed");
      assert.deepEqual(cellsOf(dry), { rendered: 1, reused: 5 });
      assert.equal(cacheFiles(dir).length, 6, "the dry run stored nothing");
      const wrote = run(dir, { icons: SIX, ...recolor, write: true });
      assert.deepEqual(cellsOf(wrote), { rendered: 0, reused: 6 }, "the dry run's cells are still in memory");
      assert.equal(cacheFiles(dir).length, 7, "the write stored the new coin it got from memory");
      assert.equal(wrote.data.upload, "needed");
      const fresh = renderIconAtlas({ icons: SIX, finish: "render", cell: 64, colors: recolor.icon_colors });
      assert.equal(manifestOf(dir).pixels, fresh.manifest.pixels, "cached cells give the uncached image");
      assert.deepEqual(readFileSync(join(dir, "assets/ui/icons/icons.png")), fresh.png);
      // Back to the first colours: every cell is on disk, nothing renders.
      clearIconCellMemory();
      const back = run(dir, { icons: SIX, icon_colors: {}, write: true });
      assert.deepEqual(cellsOf(back), { rendered: 0, reused: 6 });
      assert.equal(manifestOf(dir).pixels, renderIconAtlas({ icons: SIX, finish: "render", cell: 64 }).manifest.pixels);
    } finally {
      cleanup(dir);
    }
  });

  it("decides the upload by pixels for manifests written before render keys, and a damaged cache never reaches the PNG", () => {
    const dir = copyFixture("native-basic");
    try {
      run(dir, { icons: SIX, icon_finish: "flat", icon_cell: 64, write: true });
      run(dir, { atlas_image: "77", write: true });
      const path = join(dir, "assets/ui/icons/icons.json");
      const { render_key: _gone, ...old } = manifestOf(dir);
      writeFileSync(path, JSON.stringify(old));
      for (const f of cacheFiles(dir)) {
        const buf = readFileSync(join(cacheDir(dir), f));
        buf[buf.length - 1] = buf[buf.length - 1]! ^ 0x55;
        writeFileSync(join(cacheDir(dir), f), buf);
      }
      clearIconCellMemory();
      const dry = run(dir, { icons: SIX });
      assert.equal((dry.data.plan as { upload: string }).upload, "kept", "same pixels: the upload holds");
      assert.deepEqual(cellsOf(dry), { rendered: 6, reused: 0 }, "every damaged cell rendered again");
      const wrote = run(dir, { icons: SIX, write: true });
      assert.equal(wrote.data.upload, "kept");
      assert.equal(manifestOf(dir).pixels, renderIconAtlas({ icons: SIX, finish: "flat", cell: 64 }).manifest.pixels);
      assert.match(manifestOf(dir).render_key ?? "", HEX64, "the next render records its key");
    } finally {
      cleanup(dir);
    }
  });
});

describe("icon atlas assembly", () => {
  it("assembles the same pixels from cells as the whole-sheet render did", () => {
    const plan = planIconAtlas({ icons: SIX, finish: "sticker", cell: 96, ink: "#22AA55", colors: { gem: { base: "#FF00AA" } } });
    const atlas = renderIconAtlas({ icons: SIX, finish: "sticker", cell: 96, ink: "#22AA55", colors: { gem: { base: "#FF00AA" } } });
    assert.equal(atlasPixels(plan).pixels, atlas.manifest.pixels);
  });
});
