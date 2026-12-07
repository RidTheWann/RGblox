// Visual review sheet for icons (ADR-024): the named icons in several finishes and cell sizes, on a mid-grey and a
// dark tile, scaled up by whole pixels so edges stay readable. With --before, every icon gets two rows: the older
// code's cells, then the current code's. Look at the sheet before recording new goldens (scripts/icon-goldens.mjs).
//
//   node scripts/icon-review.mjs potion,sword [--finishes flat,shaded,3d,render] [--cells 64,96,128]
//        [--before <older copy of packages/mcp-server>] [--ink #FFFFFF] [--out review.png]
//
// An older copy: mkdir -p /tmp/old && git archive <commit> packages/mcp-server/src | tar -x -C /tmp/old
//                then --before /tmp/old/packages/mcp-server
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const names = (process.argv[2] ?? "").split(",").filter(Boolean);
if (names.length === 0 || names[0].startsWith("--")) {
  console.error("usage: node scripts/icon-review.mjs <icon,icon,...> [--finishes ...] [--cells ...] [--before <dir>] [--out file.png]");
  process.exit(2);
}
const finishes = opt("finishes", "flat,shaded,3d,render").split(",");
const cells = opt("cells", "64,96,128").split(",").map(Number);
const ink = opt("ink", "#FFFFFF");
const out = resolve(opt("out", "icon-review.png"));
const before = opt("before", undefined);

const load = async (pkg) => ({
  atlas: await import(pathToFileURL(join(pkg, "src/core/icon-atlas.ts")).href),
  icons: await import(pathToFileURL(join(pkg, "src/core/icons.ts")).href),
  raster: await import(pathToFileURL(join(pkg, "src/core/raster.ts")).href),
});
const now = await load(join(here, ".."));
const old = before ? await load(resolve(before)) : undefined;
for (const name of names) {
  if (!now.icons.ICONS[name]) {
    console.error(`unknown icon "${name}"`);
    process.exit(2);
  }
}

const tile = 2 * Math.max(...cells);
const BACKS = [
  [96, 104, 118],
  [28, 30, 40],
];
const rows = names.flatMap((name) => (old ? [{ name, code: old, label: "before" }, { name, code: now, label: "after" }] : [{ name, code: now, label: "" }]));
const cols = finishes.flatMap((finish) => cells.flatMap((cell) => BACKS.map((bg) => ({ finish, cell, bg }))));
const W = cols.length * tile;
const H = rows.length * tile;
const sheet = new Uint8Array(W * H * 4);
rows.forEach(({ name, code }, r) => {
  const def = code.icons.ICONS[name];
  cols.forEach(({ finish, cell, bg }, c) => {
    if (!def || !code.atlas.ICON_FINISHES.includes(finish)) return;
    const rgba = code.raster.toRgba8(code.atlas.renderCell(def, cell, finish, ink));
    const k = Math.floor(tile / cell);
    const pad = (tile - k * cell) >> 1;
    for (let y = 0; y < tile; y++) {
      for (let x = 0; x < tile; x++) {
        const sx = Math.floor((x - pad) / k);
        const sy = Math.floor((y - pad) / k);
        const inside = sx >= 0 && sy >= 0 && sx < cell && sy < cell;
        const i = (sy * cell + sx) * 4;
        const a = inside ? rgba[i + 3] / 255 : 0;
        const o = ((r * tile + y) * W + c * tile + x) * 4;
        for (let ch = 0; ch < 3; ch++) sheet[o + ch] = Math.round((inside ? rgba[i + ch] : 0) * a + bg[ch] * (1 - a));
        sheet[o + 3] = 255;
      }
    }
  });
});
writeFileSync(out, now.raster.encodePng(W, H, sheet));
console.log(`Wrote ${out} (${W} x ${H}).`);
console.log(`Rows: ${rows.map((r) => (r.label ? `${r.name} (${r.label})` : r.name)).join(", ")}`);
console.log(`Columns, each on grey then dark: ${finishes.flatMap((f) => cells.map((c) => `${f} ${c}`)).join(", ")}`);
