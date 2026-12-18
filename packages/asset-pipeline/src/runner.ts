// Module 4: the local job runner. Every paid image call goes through a dry run first: the plan (exact prompt, size,
// references, estimated USD) and its plan_hash come back without touching the provider, and the call runs only when
// confirm_hash equals the plan_hash computed again at run time. Jobs, idempotency records and the manifest live in
// the project folder (store.ts). Outputs that fail the cutout check are written to rejected/ and never reach the
// active manifest.

import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { encodePng, readPng } from "../../png/png.ts";
import { enhancePrompt, EnhancePromptInput, type EnhancePromptResult } from "./enhance/enhance-prompt.ts";
import { fitImage } from "./image-fit.ts";
import type { CostEstimate, ImageGenAdapter, LLMAdapter, ReferenceImage } from "./providers/types.ts";
import { ProviderError } from "./providers/types.ts";
import { verifyCutoutPixels, type CutoutMetrics } from "./router/cutout-check.ts";
import { GenerateImageInput, providerPrompt, routeImageRequest, type ImageGenSpec, type StyleApplication } from "./router/route.ts";
import {
  canonicalJson,
  findRequest,
  parseInput,
  PipelineError,
  readJson,
  readReference,
  saveRequest,
  sha256,
  withLock,
  writeBytesAtomic,
  writeJsonAtomic,
  type ProjectPaths,
} from "./store.ts";
import { getStyle } from "./styles.ts";

export const PROVIDER_TIMEOUT_MS = 5 * 60_000;
/** A job still "running" this long after it started is treated as interrupted (the process died mid-run). */
export const LEASE_MS = PROVIDER_TIMEOUT_MS + 5 * 60_000;
const PLAN_VERSION = 1;

// --- enhance ---------------------------------------------------------------------------------------------------

/**
 * Runs the enhancer once per request_id. Only real LLM results are recorded: a rule-only fallback is returned but
 * not stored, so the same request_id can try the LLM again.
 */
export async function runEnhance(
  paths: ProjectPaths,
  raw: unknown,
  llm: LLMAdapter,
  timeoutMs?: number,
): Promise<EnhancePromptResult & { replayed: boolean }> {
  const input = parseInput(EnhancePromptInput, raw);
  const payloadHash = sha256(canonicalJson({ operation: "enhance_prompt", input }));
  const earlier = findRequest(paths, "enhance_prompt", input.request_id, payloadHash);
  if (earlier !== null) return { ...(earlier.response as EnhancePromptResult), replayed: true };
  const result = await enhancePrompt(input, timeoutMs === undefined ? { llm } : { llm, timeoutMs });
  if (!result.fallback) {
    await withLock(paths, () => {
      if (findRequest(paths, "enhance_prompt", input.request_id, payloadHash) !== null) return;
      const now = new Date().toISOString();
      saveRequest(paths, {
        request_id: input.request_id,
        operation: "enhance_prompt",
        payload_hash: payloadHash,
        status: "done",
        job_id: null,
        response: result,
        created_at: now,
        updated_at: now,
      });
    });
  }
  return { ...result, replayed: false };
}

// --- jobs ------------------------------------------------------------------------------------------------------

export type JobStatus = "queued" | "running" | "succeeded" | "failed";

export type JobOutput = {
  index: number;
  status: "accepted" | "rejected";
  label: string;
  /** Project-relative path of the written PNG (rejected outputs go to assets/images/rejected/). */
  file: string;
  sha256: string;
  width: number;
  height: number;
  /** Accepted outputs only. */
  artifact_ref: string | null;
  /** Rejected outputs only. */
  reason: string | null;
  metrics: CutoutMetrics | null;
};

export type JobError = { code: string; message: string; billing: "none" | "rejected" | "unknown" | "charged" };

export type Job = {
  job_id: string;
  request_id: string;
  operation: "generate_image";
  status: JobStatus;
  payload_hash: string;
  plan_hash: string;
  input: GenerateImageInput;
  spec: ImageGenSpec;
  provider: string;
  generation_size: string;
  references: { path: string; role: "content" | "style"; sha256: string }[];
  estimate: CostEstimate;
  cost_usd: number | null;
  outputs: JobOutput[];
  error: JobError | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  lease_expires_at: string | null;
};

const TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  queued: ["running", "failed"],
  running: ["succeeded", "failed"],
  succeeded: [],
  failed: [],
};

/** queued -> running | failed; running -> succeeded | failed; terminal jobs never change. */
export function transition(job: Job, to: JobStatus, patch: Partial<Job> = {}): Job {
  if (!TRANSITIONS[job.status].includes(to)) throw new Error(`invalid job transition ${job.status} -> ${to}`);
  return { ...job, ...patch, status: to };
}

const jobFile = (paths: ProjectPaths, id: string) => path.join(paths.jobs, `${id}.json`);
const rel = (paths: ProjectPaths, abs: string) => path.relative(paths.root, abs).split(path.sep).join("/");

function saveJob(paths: ProjectPaths, job: Job): void {
  writeJsonAtomic(jobFile(paths, job.job_id), job);
}

/**
 * The first 18 characters of the prompt without a trailing partial word, then the 1-based index:
 * "Fantasy RPG base frame, ..." -> "Fantasy RPG base 1", "gold coin icon, shiny ..." -> "gold coin icon, 1".
 */
export function label(prompt: string, index: number): string {
  const head = prompt.slice(0, 18);
  const cutsWord = prompt.length > 18 && /\S/.test(prompt.charAt(18)) && /\S$/.test(head) && head.includes(" ");
  return `${(cutsWord ? head.slice(0, head.lastIndexOf(" ")) : head).trimEnd()} ${index + 1}`;
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "asset"
  );
}

// --- manifest --------------------------------------------------------------------------------------------------

export type ManifestEntry = {
  artifact_ref: string;
  label: string;
  file: string;
  type: string;
  width: number;
  height: number;
  sha256: string;
  job_id: string;
  request_id: string;
  prompt: string;
  game_style: string | null;
  style: { style_id: string; style_version: number } | null;
  provider: string;
  created_at: string;
};

export type Manifest = { version: 1; assets: ManifestEntry[] };

function updateManifest(paths: ProjectPaths, job: Job): void {
  const manifest = readJson<Manifest>(paths.manifest) ?? { version: 1, assets: [] };
  const entries: ManifestEntry[] = job.outputs
    .filter((o) => o.status === "accepted")
    .map((o) => ({
      artifact_ref: o.artifact_ref!,
      label: o.label,
      file: o.file,
      type: job.spec.type,
      width: o.width,
      height: o.height,
      sha256: o.sha256,
      job_id: job.job_id,
      request_id: job.request_id,
      prompt: job.input.prompt,
      game_style: job.input.game_style ?? null,
      style: job.spec.style_application
        ? { style_id: job.spec.style_application.style_id, style_version: job.spec.style_application.style_version }
        : null,
      provider: job.provider,
      created_at: job.finished_at!,
    }));
  const assets = [...manifest.assets.filter((a) => a.job_id !== job.job_id), ...entries].sort((a, b) => a.file.localeCompare(b.file));
  writeJsonAtomic(paths.manifest, { version: 1, assets });
}

// --- plan ------------------------------------------------------------------------------------------------------

export type GenerationPlan = {
  dry_run: true;
  plan_hash: string;
  request_id: string;
  type: string;
  count: number;
  quality: string;
  provider: string;
  generation_size: string;
  output_size: string;
  background: "opaque" | "transparent";
  prompt: string;
  avoid: string[];
  /** One prompt for any image tool: prompt, reference roles by position and things to avoid. */
  tool_prompt: string;
  references: { path: string; role: "content" | "style"; sha256: string }[];
  style_application: StyleApplication | null;
  estimate: CostEstimate;
  checks: { transparency: boolean };
  next: string;
};

type Prepared = {
  input: GenerateImageInput;
  payloadHash: string;
  spec: ImageGenSpec;
  references: ReferenceImage[];
  plan: GenerationPlan;
};

function prepare(paths: ProjectPaths, raw: unknown, image: ImageGenAdapter): Prepared | { replay: Job } {
  const input = parseInput(GenerateImageInput, raw);
  const payloadHash = sha256(canonicalJson({ operation: "generate_image", input, images: image.fingerprint ?? null }));
  const earlier = findRequest(paths, "generate_image", input.request_id, payloadHash);
  if (earlier !== null) {
    const job = earlier.job_id ? readJson<Job>(jobFile(paths, earlier.job_id)) : null;
    if (job !== null) return { replay: job };
    throw new PipelineError("request_in_progress", `request_id ${input.request_id} has no job record yet`);
  }

  const style = input.style_id === undefined ? null : getStyle(paths, input.style_id, input.style_version);
  const spec = routeImageRequest(input, style);
  const references: ReferenceImage[] = [];
  const hashes: Prepared["plan"]["references"] = [];
  for (const [role, list] of [["content", spec.content_reference_asset_ids], ["style", spec.style_reference_asset_ids]] as const) {
    for (const p of list) {
      const ref = readReference(paths, p);
      references.push({ path: p, role, bytes: ref.bytes, mime: ref.mime });
      hashes.push({ path: p, role, sha256: ref.sha256 });
    }
  }
  const providerPlan = image.plan(spec, input.quality, references.length);
  // The hash covers everything that decides what is bought: the routed spec (prompt, size, style), the provider and
  // model, the quality, the reference bytes and the estimate. Any change needs a new approval.
  const planHash = sha256(
    canonicalJson({ v: PLAN_VERSION, payloadHash, spec, provider: image.id, quality: input.quality, generation_size: providerPlan.generation_size, references: hashes, usd: providerPlan.estimate.usd }),
  ).slice(0, 16);
  return {
    input,
    payloadHash,
    spec,
    references,
    plan: {
      dry_run: true,
      plan_hash: planHash,
      request_id: input.request_id,
      type: spec.type,
      count: spec.count,
      quality: input.quality,
      provider: image.id,
      generation_size: providerPlan.generation_size,
      output_size: `${spec.width}x${spec.height}`,
      background: spec.background,
      prompt: spec.prompt,
      avoid: spec.avoid,
      tool_prompt: providerPrompt(spec, references),
      references: hashes,
      style_application: spec.style_application,
      estimate: providerPlan.estimate,
      checks: spec.checks,
      next: `Paid call not made. After the owner approves about $${providerPlan.estimate.usd.toFixed(4)}, run again with the same input and confirm_hash "${planHash}".`,
    },
  };
}

// --- run -------------------------------------------------------------------------------------------------------

export type GenerateResult =
  | { kind: "dry_run"; plan: GenerationPlan }
  | { kind: "replay"; job: Job }
  | { kind: "job"; job: Job };

export type GenerateDeps = {
  image: ImageGenAdapter;
  /** The plan_hash the owner approved; without it nothing is paid for and the plan is returned. */
  confirm_hash?: string;
  timeoutMs?: number;
};

function processOutput(paths: ProjectPaths, job: Job, bytes: Uint8Array, index: number): JobOutput {
  const { spec } = job;
  const name = label(job.input.prompt, index);
  const rejected = (reason: string, metrics: CutoutMetrics | null = null): JobOutput => {
    const file = path.join(paths.rejected, `${job.job_id}-${index + 1}.png`);
    writeBytesAtomic(file, bytes);
    return { index, status: "rejected", label: name, file: rel(paths, file), sha256: sha256(bytes), width: 0, height: 0, artifact_ref: null, reason, metrics };
  };

  let decoded: ReturnType<typeof readPng>;
  try {
    decoded = readPng(bytes);
  } catch {
    return rejected("not_png");
  }
  if (spec.checks.transparency && (decoded.colorType === 0 || decoded.colorType === 2)) return rejected("no_alpha_channel");
  if (decoded.rgba === undefined) return rejected("unsupported_png");
  const fitted = fitImage({ width: decoded.width, height: decoded.height, rgba: decoded.rgba }, spec.width, spec.height, spec.resample);
  if (spec.checks.transparency) {
    const verdict = verifyCutoutPixels(fitted.width, fitted.height, fitted.rgba);
    if (!verdict.ok) return rejected(verdict.reason, verdict.metrics);
  }
  const png = encodePng(fitted.width, fitted.height, fitted.rgba);
  const file = path.join(paths.dir, spec.type, `${slug(name)}-${job.job_id.slice(0, 8)}.png`);
  writeBytesAtomic(file, png);
  return {
    index,
    status: "accepted",
    label: name,
    file: rel(paths, file),
    sha256: sha256(png),
    width: fitted.width,
    height: fitted.height,
    artifact_ref: `artifact:${job.job_id}:${index}`,
    reason: null,
    metrics: null,
  };
}

async function finish(paths: ProjectPaths, job: Job): Promise<Job> {
  return withLock(paths, () => {
    saveJob(paths, job);
    if (job.status === "succeeded") updateManifest(paths, job);
    saveRequest(paths, {
      request_id: job.request_id,
      operation: "generate_image",
      payload_hash: job.payload_hash,
      status: "done",
      job_id: job.job_id,
      response: { job_id: job.job_id, status: job.status },
      created_at: job.created_at,
      updated_at: job.finished_at!,
    });
    return job;
  });
}

export async function runGeneration(paths: ProjectPaths, raw: unknown, deps: GenerateDeps): Promise<GenerateResult> {
  const prepared = prepare(paths, raw, deps.image);
  if ("replay" in prepared) return { kind: "replay", job: await getJobStatus(paths, prepared.replay.job_id) };
  const { input, payloadHash, spec, references, plan } = prepared;
  if (deps.confirm_hash === undefined) return { kind: "dry_run", plan };
  if (deps.confirm_hash !== plan.plan_hash) {
    throw new PipelineError(
      "plan_changed",
      `confirm_hash ${deps.confirm_hash} does not match the current plan ${plan.plan_hash}: the input, style, references, provider or estimate changed since the dry run. Review the new plan first.`,
      { plan },
    );
  }

  // Claim the request_id and create the job atomically; a concurrent run of the same request replays instead.
  const created = await withLock(paths, (): Job | { replay: Job } => {
    const earlier = findRequest(paths, "generate_image", input.request_id, payloadHash);
    if (earlier?.job_id) {
      const job = readJson<Job>(jobFile(paths, earlier.job_id));
      if (job !== null) return { replay: job };
    }
    const now = new Date().toISOString();
    const job: Job = {
      job_id: randomUUID(),
      request_id: input.request_id,
      operation: "generate_image",
      status: "queued",
      payload_hash: payloadHash,
      plan_hash: plan.plan_hash,
      input,
      spec,
      provider: deps.image.id,
      generation_size: plan.generation_size,
      references: plan.references,
      estimate: plan.estimate,
      cost_usd: null,
      outputs: [],
      error: null,
      created_at: now,
      started_at: null,
      finished_at: null,
      lease_expires_at: null,
    };
    saveJob(paths, job);
    saveRequest(paths, {
      request_id: input.request_id,
      operation: "generate_image",
      payload_hash: payloadHash,
      status: "pending",
      job_id: job.job_id,
      response: null,
      created_at: now,
      updated_at: now,
    });
    return job;
  });
  if ("replay" in created) return { kind: "replay", job: created.replay };

  const started = new Date();
  let job = transition(created, "running", {
    started_at: started.toISOString(),
    lease_expires_at: new Date(started.getTime() + LEASE_MS).toISOString(),
  });
  saveJob(paths, job);

  let result: Awaited<ReturnType<ImageGenAdapter["generate"]>>;
  try {
    result = await deps.image.generate({
      spec,
      quality: input.quality,
      generation_size: plan.generation_size,
      references,
      signal: AbortSignal.timeout(deps.timeoutMs ?? PROVIDER_TIMEOUT_MS),
    });
  } catch (e) {
    const err: JobError =
      e instanceof ProviderError
        ? { code: "provider_error", message: e.message, billing: e.billing }
        : { code: "provider_error", message: (e as Error).message, billing: "unknown" };
    job = transition(job, "failed", { error: err, finished_at: new Date().toISOString(), lease_expires_at: null });
    return { kind: "job", job: await finish(paths, job) };
  }

  const outputs = result.images.slice(0, spec.count).map((bytes, i) => processOutput(paths, job, bytes, i));
  const accepted = outputs.filter((o) => o.status === "accepted").length;
  const finished = new Date().toISOString();
  const missing = spec.count - result.images.length;
  if (accepted > 0) {
    job = transition(job, "succeeded", {
      outputs,
      cost_usd: result.cost_usd,
      finished_at: finished,
      lease_expires_at: null,
      error: missing > 0 ? { code: "fewer_outputs", message: `provider returned ${result.images.length} of ${spec.count} images`, billing: "charged" } : null,
    });
  } else {
    job = transition(job, "failed", {
      outputs,
      cost_usd: result.cost_usd,
      finished_at: finished,
      lease_expires_at: null,
      error: {
        code: outputs.length === 0 ? "no_outputs" : "all_outputs_rejected",
        message:
          outputs.length === 0
            ? "the provider returned no images"
            : `every output failed the checks (${outputs.map((o) => o.reason).join(", ")}); nothing was added to the manifest`,
        billing: "charged",
      },
    });
  }
  return { kind: "job", job: await finish(paths, job) };
}

// --- status ----------------------------------------------------------------------------------------------------

function interrupted(job: Job, now: number): boolean {
  return job.status === "running" && job.lease_expires_at !== null && Date.parse(job.lease_expires_at) < now;
}

/** Reads a job; a "running" job past its lease is closed as failed ("interrupted"), since its process is gone. */
export async function getJobStatus(paths: ProjectPaths, jobId: string): Promise<Job> {
  const id = parseInput(z.uuid(), jobId);
  const job = readJson<Job>(jobFile(paths, id));
  if (job === null) throw new PipelineError("job_not_found", `job ${id} does not exist`, { job_id: id });
  if (!interrupted(job, Date.now())) return job;
  const failed = transition(job, "failed", {
    finished_at: new Date().toISOString(),
    lease_expires_at: null,
    error: { code: "interrupted", message: "the run stopped before it finished; the provider may have billed it", billing: "unknown" },
  });
  return finish(paths, failed);
}

export function readManifest(paths: ProjectPaths): Manifest {
  return readJson<Manifest>(paths.manifest) ?? { version: 1, assets: [] };
}
