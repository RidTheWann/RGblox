// Local, Git-friendly state under <project>/assets/images: styles, jobs, idempotency records, the active manifest
// and the PNGs. JSON is written atomically (temp file + rename) with stable formatting so diffs stay readable.
// Bookkeeping runs under a short-lived lock file, never held across a provider call.

import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ImageMime } from "./providers/types.ts";

export const ASSET_DIR = "assets/images";
/** OpenAI's input image limit; larger references are refused before any paid call. */
export const MAX_REFERENCE_BYTES = 50 * 1024 * 1024;
const LOCK_STALE_MS = 120_000;
const LOCK_WAIT_MS = 15_000;

export type ProjectPaths = {
  root: string;
  dir: string;
  manifest: string;
  styles: string;
  jobs: string;
  requests: string;
  rejected: string;
  lock: string;
};

export function projectPaths(root: string): ProjectPaths {
  const abs = path.resolve(root);
  const dir = path.join(abs, ...ASSET_DIR.split("/"));
  return {
    root: abs,
    dir,
    manifest: path.join(dir, "manifest.json"),
    styles: path.join(dir, "styles"),
    jobs: path.join(dir, "jobs"),
    requests: path.join(dir, "requests"),
    rejected: path.join(dir, "rejected"),
    lock: path.join(dir, ".lock"),
  };
}

export type PipelineErrorCode =
  | "validation_error"
  | "idempotency_conflict"
  | "request_in_progress"
  | "plan_changed"
  | "style_not_found"
  | "version_conflict"
  | "reference_not_found"
  | "reference_invalid"
  | "missing_api_key"
  | "job_not_found"
  | "lock_timeout";

export class PipelineError extends Error {
  readonly code: PipelineErrorCode;
  readonly details: unknown;
  constructor(code: PipelineErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "PipelineError";
    this.code = code;
    this.details = details;
  }
}

/** Parses with zod and turns a failure into a validation_error listing each issue. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`);
  throw new PipelineError("validation_error", `invalid input: ${issues.join("; ")}`, { issues });
}

export function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** JSON with object keys sorted at every level and undefined dropped: equal values hash equally. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export function writeBytesAtomic(file: string, bytes: Uint8Array | string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, file);
}

export function writeJsonAtomic(file: string, value: unknown): void {
  writeBytesAtomic(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** Creates assets/images with a .gitignore for the lock and temp files, so the rest can be committed. */
export function ensureProjectDir(paths: ProjectPaths): void {
  fs.mkdirSync(paths.dir, { recursive: true });
  const ignore = path.join(paths.dir, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, ".lock\n*.tmp\n");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withLock<T>(paths: ProjectPaths, fn: () => T | Promise<T>): Promise<T> {
  ensureProjectDir(paths);
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      fs.writeFileSync(paths.lock, String(process.pid), { flag: "wx" });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const age = Date.now() - (fs.statSync(paths.lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > LOCK_STALE_MS) fs.rmSync(paths.lock, { force: true });
      else if (Date.now() > deadline) throw new PipelineError("lock_timeout", `${paths.lock} is held by another process`);
      else await sleep(25);
    }
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(paths.lock, { force: true });
  }
}

// --- idempotency records ---------------------------------------------------------------------------------------

export type Operation = "enhance_prompt" | "generate_image" | "style_create" | "style_revise";

export type RequestRecord = {
  request_id: string;
  operation: Operation;
  payload_hash: string;
  status: "pending" | "done";
  job_id: string | null;
  response: unknown;
  created_at: string;
  updated_at: string;
};

/** Hashed file name: request ids may contain ":" (invalid on Windows) and differ only in case. */
export function requestFile(paths: ProjectPaths, requestId: string): string {
  return path.join(paths.requests, `${sha256(requestId).slice(0, 32)}.json`);
}

/**
 * Same request_id and payload: the earlier record (replay, never re-run or re-paid). Same request_id with another
 * operation or payload: idempotency_conflict (HTTP 409 in spirit). Unknown request_id: null.
 */
export function findRequest(paths: ProjectPaths, operation: Operation, requestId: string, payloadHash: string): RequestRecord | null {
  const record = readJson<RequestRecord>(requestFile(paths, requestId));
  if (record === null) return null;
  if (record.operation !== operation || record.payload_hash !== payloadHash) {
    throw new PipelineError(
      "idempotency_conflict",
      `request_id ${requestId} was already used for a different ${record.operation === operation ? "payload" : `operation (${record.operation})`}; use a new request_id`,
      { request_id: requestId, operation: record.operation, job_id: record.job_id },
    );
  }
  return record;
}

export function saveRequest(paths: ProjectPaths, record: RequestRecord): void {
  writeJsonAtomic(requestFile(paths, record.request_id), record);
}

// --- reference images -----------------------------------------------------------------------------------------

function sniffMime(bytes: Uint8Array): ImageMime | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const tag = (a: number, b: number) => Buffer.from(bytes.subarray(a, b)).toString("latin1");
  if (tag(0, 4) === "RIFF" && tag(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Reads a project-relative image after resolving symlinks; refuses anything outside the project. */
export function readReference(paths: ProjectPaths, rel: string): { bytes: Uint8Array; mime: ImageMime; sha256: string } {
  let real: string;
  try {
    real = fs.realpathSync(path.resolve(paths.root, rel));
  } catch {
    throw new PipelineError("reference_not_found", `reference image ${rel} does not exist`, { path: rel });
  }
  const root = fs.realpathSync(paths.root);
  if (real !== root && !real.startsWith(root + path.sep)) {
    throw new PipelineError("reference_invalid", `reference image ${rel} resolves outside the project`, { path: rel });
  }
  const stat = fs.statSync(real);
  if (!stat.isFile() || stat.size > MAX_REFERENCE_BYTES) {
    throw new PipelineError("reference_invalid", `reference image ${rel} is not a file under 50 MB`, { path: rel });
  }
  const bytes = new Uint8Array(fs.readFileSync(real));
  const mime = sniffMime(bytes);
  if (mime === null) throw new PipelineError("reference_invalid", `reference image ${rel} is not a PNG, JPEG or WebP`, { path: rel });
  return { bytes, mime, sha256: sha256(bytes) };
}
