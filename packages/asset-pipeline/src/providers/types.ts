// Provider seams. Business logic depends only on these types; the Anthropic and OpenAI adapters implement them, and
// another provider is one more file that implements the same type.

import type { ImageGenSpec, Quality } from "../router/route.ts";

export type LLMCompletionRequest = {
  system: string;
  user: string;
  maxOutputTokens: number;
  signal: AbortSignal;
};

export type LLMCompletion = {
  text: string;
  /** Cost of this call from the provider's reported usage, or null when the provider reported none. */
  cost_usd: number | null;
};

export type LLMAdapter = {
  /** Provider and model, recorded with results, e.g. "anthropic:claude-haiku-5-5". */
  readonly id: string;
  /** Throws on transport, quota, refusal or provider errors. */
  complete(req: LLMCompletionRequest): Promise<LLMCompletion>;
};

export type ImageMime = "image/png" | "image/jpeg" | "image/webp";

export type ReferenceImage = {
  /** Project-relative path, as given in the request. */
  path: string;
  role: "content" | "style";
  bytes: Uint8Array;
  mime: ImageMime;
};

export type CostEstimate = {
  usd: number;
  /** Where the figures come from, so a reader can judge the estimate. */
  basis: string;
  lines: { item: string; usd: number }[];
};

export type ImagePlan = {
  /** "WIDTHxHEIGHT" sent to the provider; the result is then cropped and resampled to the spec's output size. */
  generation_size: string;
  estimate: CostEstimate;
};

export type ImageGenResult = {
  /** Encoded images as returned (PNG requested). */
  images: Uint8Array[];
  /** Cost from the provider's reported usage, or null when none was reported. */
  cost_usd: number | null;
};

export type ImageGenAdapter = {
  /** Provider and model, e.g. "openai:gpt-image-2.5-sunburst". Part of the plan hash. */
  readonly id: string;
  /**
   * Set when the outputs are fixed before the run (images an agent already made with a tool connected to its
   * session): their hash joins the request's identity, so one request_id cannot be reused for other images.
   */
  readonly fingerprint?: string;
  /** Deterministic and offline: the size to request and the estimated cost. Never calls the provider. */
  plan(spec: ImageGenSpec, quality: Quality, references: number): ImagePlan;
  /** The paid call. Throws ProviderError on failure. */
  generate(req: {
    spec: ImageGenSpec;
    quality: Quality;
    generation_size: string;
    references: ReferenceImage[];
    signal: AbortSignal;
  }): Promise<ImageGenResult>;
};

export class ProviderError extends Error {
  /** HTTP status, or 0 for network errors and timeouts. */
  readonly status: number;
  /** "rejected": the provider refused the request (normally not billed). "unknown": it may have been billed. */
  readonly billing: "rejected" | "unknown";
  constructor(message: string, status: number) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.billing = status >= 400 && status < 500 ? "rejected" : "unknown";
  }
}
