// Contact sheets of a design document (ADR-037): every frame at the viewports it serves, at 100 % and 135 % text,
// one PNG per mode, drawn by the offline preview page (the same layout engine as the compiler and QA). Run it before
// and after a change to a document and compare the sheets; they approximate Roblox, so Studio has the last word.
//
//   node scripts/design-review.mjs <doc.design.json> [--modes a,b] [--out dir]
//
// Needs Playwright with a Chromium (require("playwright") must resolve).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const file = process.argv[2];
if (!file || file.startsWith("--")) {
  console.error("usage: node scripts/design-review.mjs <doc.design.json> [--modes a,b] [--out dir]");
  process.exit(2);
}
const design = await import(pathToFileURL(join(here, "../src/core/gui-design.ts")).href);
const preview = await import(pathToFileURL(join(here, "../src/core/gui-design-preview.ts")).href);
const abs = resolve(file);
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const reg = design.loadDesign(read(abs), (lib) => read(resolve(dirname(abs), lib)));
const data = preview.designPreviewData(reg);
const out = resolve(opt("out", "design-review"));
mkdirSync(out, { recursive: true });
const page = join(out, "preview.html");
writeFileSync(page, preview.designPreviewHtml(data));

const require = createRequire(join(process.cwd(), "noop.js"));
let playwright;
try {
  playwright = require("playwright");
} catch {
  playwright = createRequire(import.meta.url)("playwright");
}
const browser = await playwright.chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1800, height: 1000 }, deviceScaleFactor: 1 });
const slug = reg.doc.name.replace(/[^A-Za-z0-9_-]+/g, "-").toLowerCase();
const modes = opt("modes", data.modes.join(",")).split(",");
for (const mode of modes) {
  if (!data.modes.includes(mode)) {
    console.error(`no mode "${mode}"; modes: ${data.modes.join(", ")}`);
    process.exit(2);
  }
  await tab.goto(`${pathToFileURL(page).href}?mode=${encodeURIComponent(mode)}&sheet=1`);
  await tab.waitForFunction(() => window.RGBLOX_READY === true);
  const png = join(out, `${slug}-${mode}.png`);
  await tab.screenshot({ path: png, fullPage: true });
  console.log(png);
}
await browser.close();
