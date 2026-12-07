import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ICON_FINISHES, renderCell } from "../src/core/icon-atlas.ts";
import { ICON_NAMES, ICONS } from "../src/core/icons.ts";
import { toRgba8 } from "../src/core/raster.ts";

// Golden icon cells (ADR-024): a fingerprint of every icon's pixels in every finish, as last reviewed by eye. The test
// in icon-goldens.test.ts fails on any pixel change, naming the cells; `node scripts/icon-review.mjs` shows them, and
// `node scripts/icon-goldens.mjs --write` records them once they have been looked at and accepted.

export const GOLDEN_FILE = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "icon-goldens.json");
export const GOLDEN_CELL = 64;
export const GOLDEN_INK = "#FFFFFF";

export interface IconGoldens {
  about: string;
  cell: number;
  ink: string;
  /** finish -> icon -> the first 16 hex digits of sha256 over the cell's RGBA8 bytes. */
  finishes: Record<string, Record<string, string>>;
}

const ABOUT =
  "sha256 (first 16 hex digits) of each icon's RGBA8 cell at 64 px with the default ink, per finish (ADR-024). " +
  "A change here is a change users see: look at it with `node scripts/icon-review.mjs <icons>` before recording it " +
  "with `node scripts/icon-goldens.mjs --write`.";

/** Fingerprints of the current code's cells. */
export function iconGoldens(): IconGoldens {
  const finishes: Record<string, Record<string, string>> = {};
  for (const finish of ICON_FINISHES) {
    const row: Record<string, string> = {};
    for (const name of [...ICON_NAMES].sort()) {
      const rgba = toRgba8(renderCell(ICONS[name]!, GOLDEN_CELL, finish, GOLDEN_INK));
      row[name] = createHash("sha256").update(rgba).digest("hex").slice(0, 16);
    }
    finishes[finish] = row;
  }
  return { about: ABOUT, cell: GOLDEN_CELL, ink: GOLDEN_INK, finishes };
}

export function readGoldens(file = GOLDEN_FILE): IconGoldens {
  return JSON.parse(readFileSync(file, "utf8")) as IconGoldens;
}

export function writeGoldens(g: IconGoldens, file = GOLDEN_FILE): void {
  writeFileSync(file, `${JSON.stringify(g, null, 2)}\n`);
}

/** Cells that differ, as "finish/icon", plus cells only one side has. */
export function goldenChanges(want: IconGoldens, got: IconGoldens): string[] {
  const out: string[] = [];
  if (want.cell !== got.cell || want.ink !== got.ink) out.push(`cell/ink ${want.cell} ${want.ink} -> ${got.cell} ${got.ink}`);
  const finishes = new Set([...Object.keys(want.finishes), ...Object.keys(got.finishes)]);
  for (const finish of [...finishes].sort()) {
    const a = want.finishes[finish] ?? {};
    const b = got.finishes[finish] ?? {};
    for (const name of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      if (a[name] !== b[name]) out.push(`${finish}/${name}`);
    }
  }
  return out;
}
