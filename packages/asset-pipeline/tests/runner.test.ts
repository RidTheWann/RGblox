import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encodePng, readPng } from "../../png/png.ts";
import { createOpenAIImageAdapter } from "../src/providers/openai-image.ts";
import type { LLMAdapter } from "../src/providers/types.ts";
import { getJobStatus, label, LEASE_MS, readManifest, runEnhance, runGeneration, transition, type Job } from "../src/runner.ts";
import { PipelineError, projectPaths, type ProjectPaths } from "../src/store.ts";
import { createStyle, reviseStyle } from "../src/styles.ts";

function project(): ProjectPaths {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rgblox-runner-"));
  fs.mkdirSync(path.join(root, "refs"));
  fs.writeFileSync(path.join(root, "refs", "hero.png"), encodePng(2, 2, new Uint8Array(16).fill(90)));
  return projectPaths(root);
}

/** Every file under the project, relative and sorted: shows exactly what a call wrote. */
function files(paths: ProjectPaths): string[] {
  return (fs.readdirSync(paths.root, { recursive: true }) as string[])
    .filter((f) => fs.statSync(path.join(paths.root, f)).isFile())
    .map((f) => f.split(path.sep).join("/"))
    .sort();
}

/** A centred opaque disc on a transparent 64x64 canvas: passes the cutout check. */
function cutout(): Uint8Array {
  const rgba = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if ((x - 31.5) ** 2 + (y - 31.5) ** 2 < 20 ** 2) rgba.set([220, 40, 40, 255], (y * 64 + x) * 4);
  return encodePng(64, 64, rgba);
}
/** Full-bleed opaque art: fails the cutout check (opaque_background). */
const opaque = () => encodePng(64, 64, new Uint8Array(64 * 64 * 4).fill(255));

type Provider = { calls: { url: string; body: unknown }[]; image: ReturnType<typeof createOpenAIImageAdapter> };

/** The real OpenAI adapter over a fake fetch that answers with the given images (or an error status). */
function provider(images: () => Uint8Array[], status = 200): Provider {
  const calls: Provider["calls"] = [];
  const image = createOpenAIImageAdapter({
    apiKey: "sk-test",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: init?.body });
      const body =
        status === 200
          ? { data: images().map((b) => ({ b64_json: Buffer.from(b).toString("base64") })), usage: { input_tokens_details: { text_tokens: 50 }, output_tokens_details: { image_tokens: 1000 } } }
          : { error: { message: "blocked", code: "moderation_blocked" } };
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch,
  });
  return { calls, image };
}

const code = (c: string) => (e: unknown) => e instanceof PipelineError && e.code === c;

const icon = { request_id: "gen-icon-1", type: "icon_gfx", prompt: "golden sword with blue gem", count: 2 };

async function confirmed(paths: ProjectPaths, input: unknown, p: Provider): Promise<Job> {
  const dry = await runGeneration(paths, input, { image: p.image });
  assert.equal(dry.kind, "dry_run");
  const run = await runGeneration(paths, input, { image: p.image, confirm_hash: dry.kind === "dry_run" ? dry.plan.plan_hash : "" });
  assert.equal(run.kind, "job");
  return run.job;
}

test("dry run: returns the plan and a stable plan_hash, calls nothing and writes nothing", async () => {
  const paths = project();
  const p = provider(() => []);
  const before = files(paths);
  const a = await runGeneration(paths, icon, { image: p.image });
  const b = await runGeneration(paths, icon, { image: p.image });
  assert.equal(a.kind, "dry_run");
  assert.ok(a.kind === "dry_run" && b.kind === "dry_run");
  assert.match(a.plan.plan_hash, /^[0-9a-f]{16}$/);
  assert.equal(a.plan.plan_hash, b.plan.plan_hash);
  assert.equal(a.plan.output_size, "512x512");
  assert.equal(a.plan.generation_size, "816x816");
  assert.equal(a.plan.count, 2);
  assert.ok(a.plan.estimate.usd > 0);
  assert.match(a.plan.next, new RegExp(`confirm_hash "${a.plan.plan_hash}"`));
  assert.equal(p.calls.length, 0);
  assert.deepEqual(files(paths), before);

  const other = await runGeneration(paths, { ...icon, request_id: "gen-icon-2", quality: "high" }, { image: p.image });
  assert.ok(other.kind === "dry_run" && other.plan.plan_hash !== a.plan.plan_hash);
});

test("cost gate: a wrong confirm_hash pays for nothing", async () => {
  const paths = project();
  const p = provider(() => [cutout()]);
  const before = files(paths);
  await assert.rejects(runGeneration(paths, icon, { image: p.image, confirm_hash: "0000000000000000" }), code("plan_changed"));
  assert.equal(p.calls.length, 0);
  assert.deepEqual(files(paths), before);
});

test("confirmed run: writes fitted PNGs, the job, the manifest and the request record; a replay never pays twice", async () => {
  const paths = project();
  const p = provider(() => [cutout(), cutout()]);
  const job = await confirmed(paths, icon, p);
  assert.equal(job.status, "succeeded");
  assert.equal(job.error, null);
  assert.ok(job.cost_usd! > 0);
  assert.equal(p.calls.length, 1);
  assert.match(p.calls[0]!.url, /\/images\/generations$/);
  assert.deepEqual(job.outputs.map((o) => [o.status, o.label, o.artifact_ref]), [
    ["accepted", "golden sword with 1", `artifact:${job.job_id}:0`],
    ["accepted", "golden sword with 2", `artifact:${job.job_id}:1`],
  ]);
  for (const o of job.outputs) {
    assert.ok(o.file.startsWith("assets/images/icon_gfx/golden-sword-with-"), o.file);
    const decoded = readPng(fs.readFileSync(path.join(paths.root, o.file)));
    assert.deepEqual([decoded.width, decoded.height], [512, 512]);
  }
  const manifest = readManifest(paths);
  assert.deepEqual(manifest.assets.map((a) => a.artifact_ref).sort(), job.outputs.map((o) => o.artifact_ref).sort());
  assert.equal(manifest.assets[0]!.type, "icon_gfx");
  assert.equal(manifest.assets[0]!.provider, "openai:gpt-image-2.5-sunburst");
  assert.equal((await getJobStatus(paths, job.job_id)).status, "succeeded");
  assert.equal(fs.existsSync(paths.lock), false);

  // Same request again, dry or confirmed: the earlier job comes back and the provider is not called.
  const dry = await runGeneration(paths, icon, { image: p.image });
  const again = await runGeneration(paths, icon, { image: p.image, confirm_hash: job.plan_hash });
  assert.equal(dry.kind, "replay");
  assert.ok(again.kind === "replay" && again.job.job_id === job.job_id);
  assert.equal(p.calls.length, 1);
  assert.equal(readManifest(paths).assets.length, 2);

  // The same request_id with another payload is a conflict, not a new job.
  await assert.rejects(runGeneration(paths, { ...icon, prompt: "silver axe" }, { image: p.image }), code("idempotency_conflict"));
});

test("cutout_ui: failing outputs are rejected, kept out of the manifest and reported", async () => {
  const paths = project();
  const mixed = await confirmed(paths, { request_id: "cut-1", type: "cutout_ui", prompt: "red orb", count: 2 }, provider(() => [cutout(), opaque()]));
  assert.equal(mixed.status, "succeeded");
  const [good, bad] = mixed.outputs;
  assert.equal(good!.status, "accepted");
  assert.equal(bad!.status, "rejected");
  assert.equal(bad!.reason, "opaque_background");
  assert.equal(bad!.artifact_ref, null);
  assert.equal(bad!.file, `assets/images/rejected/${mixed.job_id}-2.png`);
  assert.ok(fs.existsSync(path.join(paths.root, bad!.file)));
  const accepted = readPng(fs.readFileSync(path.join(paths.root, good!.file)));
  assert.deepEqual([accepted.width, accepted.height, accepted.colorType], [1024, 1024, 6]);
  assert.deepEqual(readManifest(paths).assets.map((a) => a.file), [good!.file]);

  const none = await confirmed(paths, { request_id: "cut-2", type: "cutout_ui", prompt: "blue orb" }, provider(() => [opaque()]));
  assert.equal(none.status, "failed");
  assert.deepEqual(none.error && [none.error.code, none.error.billing], ["all_outputs_rejected", "charged"]);
  assert.equal(readManifest(paths).assets.length, 1);
});

test("short or failed provider results: fewer_outputs, no_outputs and provider errors", async () => {
  const paths = project();
  const short = await confirmed(paths, { ...icon, request_id: "short" }, provider(() => [cutout()]));
  assert.equal(short.status, "succeeded");
  assert.equal(short.outputs.length, 1);
  assert.equal(short.error?.code, "fewer_outputs");

  const empty = await confirmed(paths, { ...icon, request_id: "empty" }, provider(() => []));
  assert.deepEqual([empty.status, empty.error?.code], ["failed", "no_outputs"]);

  const refused = provider(() => [], 400);
  const failed = await confirmed(paths, { ...icon, request_id: "refused" }, refused);
  assert.equal(failed.status, "failed");
  assert.deepEqual(failed.error && [failed.error.code, failed.error.billing], ["provider_error", "rejected"]);
  assert.match(failed.error!.message, /moderation_blocked/);
  // A failed request stays failed for its request_id; a retry needs a new one.
  const replay = await runGeneration(paths, { ...icon, request_id: "refused" }, { image: refused.image, confirm_hash: failed.plan_hash });
  assert.equal(replay.kind, "replay");
  assert.equal(refused.calls.length, 1);
  assert.equal(readManifest(paths).assets.length, 1);
});

test("references and styles: their content is part of the plan_hash", async () => {
  const paths = project();
  const p = provider(() => [cutout()]);
  const input = { request_id: "ref-1", type: "thumbnail", prompt: "hero at the gate", content_reference_asset_ids: ["refs/hero.png"] };
  const dry = await runGeneration(paths, input, { image: p.image });
  assert.ok(dry.kind === "dry_run");
  assert.deepEqual(dry.plan.references.map((r) => [r.path, r.role]), [["refs/hero.png", "content"]]);

  fs.writeFileSync(path.join(paths.root, "refs", "hero.png"), encodePng(2, 2, new Uint8Array(16).fill(91)));
  const changed = await runGeneration(paths, input, { image: p.image });
  assert.ok(changed.kind === "dry_run" && changed.plan.plan_hash !== dry.plan.plan_hash);
  await assert.rejects(runGeneration(paths, input, { image: p.image, confirm_hash: dry.plan.plan_hash }), code("plan_changed"));

  const job = (await runGeneration(paths, input, { image: p.image, confirm_hash: changed.plan.plan_hash })) as { kind: "job"; job: Job };
  assert.equal(job.job.status, "succeeded");
  assert.match(p.calls[0]!.url, /\/images\/edits$/);
  assert.equal((p.calls[0]!.body as FormData).getAll("image[]").length, 1);

  await assert.rejects(
    runGeneration(paths, { ...input, request_id: "ref-2", content_reference_asset_ids: ["refs/missing.png"] }, { image: p.image }),
    code("reference_not_found"),
  );

  const style = await createStyle(paths, { request_id: "st-1", name: "Gothic", detailed_brief: "Dark fantasy, desaturated" });
  const styled = { request_id: "sty-1", type: "thumbnail", prompt: "hero at the gate", style_id: style.style_id };
  const v1 = await runGeneration(paths, styled, { image: p.image });
  assert.ok(v1.kind === "dry_run" && v1.plan.style_application?.style_version === 1);
  assert.match(v1.plan.prompt, /Dark fantasy, desaturated/);
  await reviseStyle(paths, { request_id: "st-2", style_id: style.style_id, expected_version: 1, detailed_brief: "Neon noir" });
  const v2 = await runGeneration(paths, styled, { image: p.image });
  assert.ok(v2.kind === "dry_run" && v2.plan.plan_hash !== v1.plan.plan_hash && v2.plan.style_application?.style_version === 2);
  await assert.rejects(runGeneration(paths, { ...styled, style_id: "00000000-0000-4000-8000-000000000002" }, { image: p.image }), code("style_not_found"));
});

test("status: a running job past its lease is closed as interrupted; unknown and malformed ids are errors", async () => {
  const paths = project();
  const job = await confirmed(paths, { ...icon, request_id: "lease" }, provider(() => [cutout(), cutout()]));
  const stale: Job = {
    ...job,
    job_id: "00000000-0000-4000-8000-0000000000aa",
    status: "running",
    outputs: [],
    finished_at: null,
    lease_expires_at: new Date(Date.now() - 1000).toISOString(),
  };
  fs.writeFileSync(path.join(paths.jobs, `${stale.job_id}.json`), JSON.stringify(stale));
  const live = { ...stale, job_id: "00000000-0000-4000-8000-0000000000bb", lease_expires_at: new Date(Date.now() + LEASE_MS).toISOString() };
  fs.writeFileSync(path.join(paths.jobs, `${live.job_id}.json`), JSON.stringify(live));

  const closed = await getJobStatus(paths, stale.job_id);
  assert.deepEqual([closed.status, closed.error?.code, closed.error?.billing], ["failed", "interrupted", "unknown"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(paths.jobs, `${stale.job_id}.json`), "utf8")).status, "failed");
  assert.equal((await getJobStatus(paths, live.job_id)).status, "running");
  await assert.rejects(getJobStatus(paths, "00000000-0000-4000-8000-0000000000cc"), code("job_not_found"));
  await assert.rejects(getJobStatus(paths, "../manifest"), code("validation_error"));
});

test("labels: first 18 characters without a trailing partial word, then the index (blueprint examples)", () => {
  assert.equal(label("Fantasy RPG base frame, warm parchment texture, intricate gold border, no text", 0), "Fantasy RPG base 1");
  assert.equal(label("gold coin icon, shiny, fantasy style, whole subject inside frame", 0), "gold coin icon, 1");
  assert.equal(label("golden sword with blue gem", 1), "golden sword with 2");
  assert.equal(label("A single faceted ice crystal gem", 0), "A single faceted 1");
  assert.equal(label("red orb", 0), "red orb 1");
  assert.equal(label("supercalifragilisticexpialidocious", 0), "supercalifragilist 1");
});

test("transitions: only queued -> running | failed and running -> succeeded | failed", () => {
  const base = { status: "queued" } as Job;
  const running = transition(base, "running");
  assert.equal(transition(running, "succeeded").status, "succeeded");
  assert.throws(() => transition(base, "succeeded"), /queued -> succeeded/);
  assert.throws(() => transition(transition(running, "failed"), "running"), /failed -> running/);
  assert.throws(() => transition(transition(running, "succeeded"), "failed"), /succeeded -> failed/);
});

test("enhance: a result is stored once per request_id; a rule-only fallback is not stored", async () => {
  const paths = project();
  let calls = 0;
  let fail = false;
  const llm: LLMAdapter = {
    id: "fake:llm",
    async complete() {
      calls++;
      if (fail) throw new Error("down");
      return { text: "A gleaming golden sword with a blue gem, centred, soft rim light", cost_usd: 0.0002 };
    },
  };
  const input = { request_id: "enh-1", mode: "icon", prompt: "golden sword with blue gem" };
  const first = await runEnhance(paths, input, llm);
  assert.deepEqual([first.fallback, first.replayed, first.enhancer, first.cost_usd], [false, false, "fake:llm", 0.0002]);
  const again = await runEnhance(paths, input, llm);
  assert.equal(again.replayed, true);
  assert.match(first.enhancedPrompt, /gleaming golden sword/);
  assert.equal(again.enhancedPrompt, first.enhancedPrompt);
  assert.equal(calls, 1);
  await assert.rejects(runEnhance(paths, { ...input, prompt: "silver axe" }, llm), code("idempotency_conflict"));

  fail = true;
  const fallback = await runEnhance(paths, { ...input, request_id: "enh-2" }, llm);
  assert.deepEqual([fallback.fallback, fallback.fallback_reason], [true, "llm_error"]);
  fail = false;
  const retried = await runEnhance(paths, { ...input, request_id: "enh-2" }, llm);
  assert.deepEqual([retried.fallback, retried.replayed], [false, false]);
  assert.equal(calls, 3);
});
