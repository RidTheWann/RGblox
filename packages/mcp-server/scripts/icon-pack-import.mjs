// Cara 2 of ADR-042: the owner's Python icon pack (tools/icon-pack/build_pd_icons.py) imported pixel for pixel as an
// RGblox icon atlas, so gui_build draws its icons from the script's own PNGs. Nothing is redrawn: each 128 px cell is
// copied from the script's sheets into an atlas laid out as gui_build lays one out, with a manifest (finish "pack").
// Upload the PNG with Roblox's upload_image and record its id with gui_build mode=icons atlas_image as for any atlas.
// Rendering the set again with gui_build mode=icons replaces these pixels by the TypeScript port's (cara 3).
//
//   node scripts/icon-pack-import.mjs <dir with pd.json and its sheets> <game project root>
//        [--set pack] [--icons coin,gem,...]   (default: the RGblox icons the pack draws, core ones first, at most 64)
//
// The script's cells reach the cell edge (no gutter), so a neighbouring cell may bleed in when Roblox scales the
// image; the TypeScript port keeps a gutter. That is one of the points to judge between the two.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const atlas = await import(pathToFileURL(join(here, "../src/core/icon-atlas.ts")).href);
const icons = await import(pathToFileURL(join(here, "../src/core/icons.ts")).href);
const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const [packDir, projectDir] = process.argv.slice(2);
if (!packDir || !projectDir || packDir.startsWith("--") || projectDir.startsWith("--")) {
  console.error("usage: node scripts/icon-pack-import.mjs <dir with pd.json> <game project root> [--set pack] [--icons a,b]");
  process.exit(2);
}

/** 8-bit RGBA or RGB PNG, any filter, not interlaced: the PNGs PIL writes. */
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let w = 0;
  let h = 0;
  let channels = 4;
  const idat = [];
  for (let p = 8; p < buf.length; ) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString("latin1", p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || (data[9] !== 6 && data[9] !== 2) || data[12] !== 0) throw new Error("only 8-bit RGB(A), not interlaced");
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === "IDAT") idat.push(data);
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const out = new Uint8Array(w * h * 4);
  const prev = new Uint8Array(stride);
  const line = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i];
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v;
      if (f === 0) v = x;
      else if (f === 1) v = x + a;
      else if (f === 2) v = x + b;
      else if (f === 3) v = x + ((a + b) >> 1);
      else if (f === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      } else throw new Error(`PNG filter ${f}`);
      line[i] = v & 255;
    }
    prev.set(line);
    for (let px = 0; px < w; px++) {
      for (let c = 0; c < 3; c++) out[(y * w + px) * 4 + c] = line[px * channels + c];
      out[(y * w + px) * 4 + 3] = channels === 4 ? line[px * channels + 3] : 255;
    }
  }
  return { w, h, rgba: out };
}

const meta = JSON.parse(readFileSync(join(packDir, "pd.json"), "utf8"));
if (meta.cell !== 128) throw new Error(`the pack's cells are ${meta.cell} px; this import takes 128 px cells`);
const sheets = meta.images.map((f) => decodePng(readFileSync(join(packDir, f))));
const drawn = Object.keys(meta.icons).filter((n) => icons.isIconName(n));
const core = new Set(icons.CORE_ICON_NAMES);
const names = opt("icons", undefined)?.split(",") ?? [...drawn.filter((n) => core.has(n)), ...drawn.filter((n) => !core.has(n))].slice(0, atlas.atlasCapacity(128));
const missing = names.filter((n) => !meta.icons[n]);
if (missing.length > 0) throw new Error(`the pack does not draw: ${missing.join(", ")}`);
const set = opt("set", "pack");
const plan = atlas.planIconAtlas({ set, icons: names, finish: "pack", cell: 128 });
const cell = (_plan, name) => {
  const [s, x0, y0] = meta.icons[name];
  const sheet = sheets[s];
  const out = new Uint8Array(128 * 128 * 4);
  for (let y = 0; y < 128; y++) out.set(sheet.rgba.subarray(((y0 + y) * sheet.w + x0) * 4, ((y0 + y) * sheet.w + x0 + 128) * 4), y * 128 * 4);
  return out;
};
const result = atlas.encodeIconAtlas(plan, atlas.atlasPixels(plan, cell));
const dir = join(resolve(projectDir), "assets", "ui", "icons");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${set}.png`), result.png);
writeFileSync(join(dir, `${set}.json`), `${JSON.stringify(result.manifest, null, 2)}\n`);
console.log(`Imported ${names.length} icons of the Python pack into assets/ui/icons/${set}.png (${plan.size.join(" x ")}) and ${set}.json.`);
console.log(`Not in it (the pack does not draw them; gui_build draws them natively): ${icons.CORE_ICON_NAMES.filter((n) => !names.includes(n)).join(", ") || "none"}.`);
