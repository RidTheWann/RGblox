// Golden icon cells (ADR-024): checks the current code's icon pixels against tests/fixtures/icon-goldens.json, or
// records them after a change has been reviewed.
//
//   node scripts/icon-goldens.mjs           list the cells that changed (exit 1 if any)
//   node scripts/icon-goldens.mjs --write   record the current cells (only after looking at them:
//                                           node scripts/icon-review.mjs <icons> --before <older copy of the package>)
import { GOLDEN_FILE, goldenChanges, iconGoldens, readGoldens, writeGoldens } from "../tests/icon-goldens.ts";

const got = iconGoldens();
if (process.argv.includes("--write")) {
  let changed;
  try {
    changed = goldenChanges(readGoldens(), got);
  } catch {
    changed = undefined;
  }
  writeGoldens(got);
  const what = changed === undefined ? "first recording" : changed.length ? `${changed.length} cell(s) changed: ${changed.join(", ")}` : "no change";
  console.log(`Wrote ${GOLDEN_FILE} (${what}).`);
} else {
  const changed = goldenChanges(readGoldens(), got);
  console.log(changed.length ? `${changed.length} cell(s) differ from the goldens: ${changed.join(", ")}` : "Every icon cell matches its golden.");
  process.exit(changed.length ? 1 : 0);
}
