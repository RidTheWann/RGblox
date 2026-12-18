import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encodePng } from "../../png/png.ts";
import { PipelineError, projectPaths, type ProjectPaths } from "../src/store.ts";
import { createStyle, getStyle, listStyles, reviseStyle } from "../src/styles.ts";

function project(): ProjectPaths {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rgblox-styles-"));
  fs.mkdirSync(path.join(root, "refs"));
  fs.writeFileSync(path.join(root, "refs", "a.png"), encodePng(1, 1, new Uint8Array([1, 2, 3, 255])));
  fs.writeFileSync(path.join(root, "refs", "b.png"), encodePng(1, 1, new Uint8Array([4, 5, 6, 255])));
  return projectPaths(root);
}

const code = (c: string) => (e: unknown) => e instanceof PipelineError && e.code === c;

const create = { request_id: "style-1", name: "Gothic", detailed_brief: "Dark fantasy, desaturated", reference_asset_ids: ["refs/a.png"] };

test("create: writes version 1 to assets/images/styles/<id>.json; the same request replays without writing", async () => {
  const paths = project();
  const first = await createStyle(paths, create);
  assert.equal(first.version, 1);
  assert.equal(first.replayed, false);
  const file = path.join(paths.styles, `${first.style_id}.json`);
  const stored = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(stored.versions.length, 1);
  assert.deepEqual(stored.versions[0].reference_asset_ids, ["refs/a.png"]);
  assert.ok(fs.readFileSync(path.join(paths.dir, ".gitignore"), "utf8").includes(".lock"));
  assert.equal(fs.existsSync(paths.lock), false);

  const again = await createStyle(paths, create);
  assert.deepEqual(again, { ...first, replayed: true });
  assert.equal(fs.readdirSync(paths.styles).length, 1);

  await assert.rejects(createStyle(paths, { ...create, name: "Other" }), code("idempotency_conflict"));
});

test("create: validation and reference checks happen before anything is written", async () => {
  const paths = project();
  await assert.rejects(createStyle(paths, { ...create, name: "" }), code("validation_error"));
  await assert.rejects(createStyle(paths, { ...create, extra: 1 }), code("validation_error"));
  await assert.rejects(createStyle(paths, { ...create, reference_asset_ids: ["../x.png"] }), code("validation_error"));
  await assert.rejects(createStyle(paths, { ...create, reference_asset_ids: ["refs/missing.png"] }), code("reference_not_found"));
  fs.writeFileSync(path.join(paths.root, "refs", "fake.png"), "not an image");
  await assert.rejects(createStyle(paths, { ...create, reference_asset_ids: ["refs/fake.png"] }), code("reference_invalid"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "rgblox-outside-"));
  fs.writeFileSync(path.join(outside, "secret.png"), encodePng(1, 1, new Uint8Array(4)));
  fs.symlinkSync(path.join(outside, "secret.png"), path.join(paths.root, "refs", "link.png"));
  await assert.rejects(createStyle(paths, { ...create, reference_asset_ids: ["refs/link.png"] }), code("reference_invalid"));
  assert.deepEqual(listStyles(paths), []);
});

test("revise: appends a version, keeps earlier versions unchanged, and refuses a stale expected_version", async () => {
  const paths = project();
  const { style_id } = await createStyle(paths, create);
  const v1 = getStyle(paths, style_id, 1);

  const v2 = await reviseStyle(paths, { request_id: "rev-1", style_id, expected_version: 1, detailed_brief: "Dark fantasy, blood-red accents" });
  assert.equal(v2.version, 2);
  assert.deepEqual(getStyle(paths, style_id, 1), v1);
  const latest = getStyle(paths, style_id);
  assert.equal(latest.style_version, 2);
  assert.equal(latest.name, "Gothic");
  assert.equal(latest.detailed_brief, "Dark fantasy, blood-red accents");
  assert.deepEqual(latest.reference_asset_ids, ["refs/a.png"]);

  // Another session still holding version 1 must not overwrite version 2.
  await assert.rejects(
    reviseStyle(paths, { request_id: "rev-2", style_id, expected_version: 1, name: "Lost update" }),
    (e: unknown) => code("version_conflict")(e) && (e as PipelineError & { details: { current_version: number } }).details.current_version === 2,
  );
  // A replay of rev-1 returns its result instead of conflicting.
  assert.deepEqual(await reviseStyle(paths, { request_id: "rev-1", style_id, expected_version: 1, detailed_brief: "Dark fantasy, blood-red accents" }), { ...v2, replayed: true });

  const v3 = await reviseStyle(paths, { request_id: "rev-3", style_id, expected_version: 2, reference_asset_ids: ["refs/b.png", "refs/a.png"] });
  assert.equal(v3.version, 3);
  assert.deepEqual(getStyle(paths, style_id).reference_asset_ids, ["refs/b.png", "refs/a.png"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(paths.styles, `${style_id}.json`), "utf8")).versions.length, 3);
});

test("revise and get: unknown styles, versions and ids are reported, and empty revisions are refused", async () => {
  const paths = project();
  const { style_id } = await createStyle(paths, create);
  await assert.rejects(reviseStyle(paths, { request_id: "r", style_id, expected_version: 1 }), code("validation_error"));
  await assert.rejects(
    reviseStyle(paths, { request_id: "r", style_id: "00000000-0000-4000-8000-000000000001", expected_version: 1, name: "x" }),
    code("style_not_found"),
  );
  assert.throws(() => getStyle(paths, style_id, 9), code("style_not_found"));
  assert.throws(() => getStyle(paths, "../../etc/passwd"), code("validation_error"));
});

test("list: latest version of each style, sorted by name", async () => {
  const paths = project();
  assert.deepEqual(listStyles(paths), []);
  const b = await createStyle(paths, { ...create, request_id: "s-b", name: "Neon" });
  const a = await createStyle(paths, { ...create, request_id: "s-a", name: "Gothic" });
  await reviseStyle(paths, { request_id: "r-b", style_id: b.style_id, expected_version: 1, name: "Neon city" });
  assert.deepEqual(listStyles(paths), [
    { style_id: a.style_id, version: 1, name: "Gothic" },
    { style_id: b.style_id, version: 2, name: "Neon city" },
  ]);
});
