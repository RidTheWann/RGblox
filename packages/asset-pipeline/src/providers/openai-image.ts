// ImageGenAdapter for OpenAI's GPT Image models, called with fetch. Text-only requests go to /images/generations;
// requests with reference images go to /images/edits (multipart, up to 16 images). PNG output is always requested,
// with background "transparent" for transparent asset types.
//
// gpt-image-1 was shut down on 2026-10-23; OpenAI names gpt-image-2.5-sunburst and gpt-image-2.5-flare as its
// replacements (deprecations page, read 2026-12-18). Both accept custom WIDTHxHEIGHT sizes: multiples of 16, aspect
// between 1:3 and 3:1, 655,360 to 8,294,400 pixels, sizes above 2560x1440 experimental.

import type { ImageGenSpec, Quality } from "../router/route.ts";
import { ProviderError, type CostEstimate, type ImageGenAdapter, type ImagePlan, type ReferenceImage } from "./types.ts";

export const OPENAI_DEFAULT_IMAGE_MODEL = "gpt-image-2.5-sunburst";

/** USD per million tokens from the model page (read 2026-12-18); both 2.5 models use the same rates. */
const MODEL_PRICES: Record<string, { textIn: number; imageIn: number; imageOut: number }> = {
  "gpt-image-2.5-sunburst": { textIn: 5, imageIn: 8, imageOut: 30 },
  "gpt-image-2.5-flare": { textIn: 5, imageIn: 8, imageOut: 30 },
};
export const OPENAI_IMAGE_MODELS = Object.keys(MODEL_PRICES);

/**
 * OpenAI publishes no per-image table for the 2.5 models, only the same $30/M output rate. The estimate uses the
 * published GPT-Image-2 per-image output costs at that rate, scaled by pixel count: square base 1024x1024,
 * non-square base 1536x1024. The job records the actual cost from the usage the API returns.
 */
const PER_IMAGE_OUTPUT_USD: Record<Quality, { square: number; other: number }> = {
  low: { square: 0.006, other: 0.005 },
  medium: { square: 0.053, other: 0.041 },
  high: { square: 0.211, other: 0.165 },
};
/** Assumed input tokens per reference image; the real count comes back in usage. */
const REFERENCE_TOKENS_ESTIMATE = 1500;

const MIN_PIXELS = 655_360;
const MAX_PIXELS = 2560 * 1440;

/**
 * The provider size closest to width x height within the model's size rules (both sides multiples of 16, aspect
 * within 1:3..3:1, pixel count within bounds); the runner then crops and resamples to the exact output size.
 * A small exhaustive search, so rounding can never break a rule.
 */
export function generationSize(width: number, height: number): { width: number; height: number } {
  const r = Math.min(3, Math.max(1 / 3, width / height));
  const pixels = Math.min(MAX_PIXELS, Math.max(MIN_PIXELS, width * height));
  let best = { width: 0, height: 0 };
  let bestScore = Infinity;
  for (let h = 16; h * 16 <= MAX_PIXELS; h += 16) {
    for (const w of [Math.floor((h * r) / 16) * 16, Math.ceil((h * r) / 16) * 16]) {
      if (w < 16 || w > 3 * h || h > 3 * w || w * h < MIN_PIXELS || w * h > MAX_PIXELS) continue;
      const score = Math.abs(Math.log(w / h / r)) + Math.abs(Math.log((w * h) / pixels));
      if (score < bestScore - 1e-12) {
        best = { width: w, height: h };
        bestScore = score;
      }
    }
  }
  return best;
}

export function providerPrompt(spec: ImageGenSpec, references: { role: "content" | "style" }[]): string {
  const lines = [spec.prompt];
  if (references.length > 0) {
    const nums = (role: "content" | "style") =>
      references.flatMap((r, i) => (r.role === role ? [i + 1] : [])).join(", ");
    const content = nums("content");
    const style = nums("style");
    const parts: string[] = [];
    const label = (list: string) => (list.includes(",") ? `images ${list} show` : `image ${list} shows`);
    if (content) parts.push(`${label(content)} the subject and content to keep`);
    if (style) parts.push(`${label(style)} the visual style to follow, not the subject`);
    lines.push(`Reference images: ${parts.join("; ")}.`);
  }
  if (spec.avoid.length > 0) lines.push(`Avoid: ${spec.avoid.join(", ")}.`);
  return lines.join("\n");
}

export type OpenAIImageOptions = {
  apiKey: string;
  model?: string;
  /** Defaults to https://api.openai.com/v1; OPENAI_BASE_URL in the CLI. */
  baseUrl?: string;
  fetch?: typeof fetch;
};

type ImagesResponse = {
  data?: { b64_json?: string }[];
  usage?: {
    input_tokens_details?: { text_tokens?: number; image_tokens?: number };
    output_tokens?: number;
    output_tokens_details?: { image_tokens?: number };
  };
  error?: { message?: string; code?: string };
};

export function createOpenAIImageAdapter(opts: OpenAIImageOptions): ImageGenAdapter {
  const model = opts.model ?? OPENAI_DEFAULT_IMAGE_MODEL;
  const prices = MODEL_PRICES[model];
  if (!prices) throw new Error(`unsupported image model ${model}; supported: ${OPENAI_IMAGE_MODELS.join(", ")}`);
  const baseUrl = (opts.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const doFetch = opts.fetch ?? fetch;

  function plan(spec: ImageGenSpec, quality: Quality, references: number): ImagePlan {
    const g = generationSize(spec.width, spec.height);
    const square = g.width === g.height;
    const base = square ? 1024 * 1024 : 1536 * 1024;
    const perImage = PER_IMAGE_OUTPUT_USD[quality][square ? "square" : "other"] * ((g.width * g.height) / base);
    const textTokens = Math.ceil(providerPrompt(spec, Array.from({ length: references }, () => ({ role: "content" as const }))).length / 4);
    const lines = [
      { item: `${spec.count} x ${g.width}x${g.height} ${quality} image output`, usd: perImage * spec.count },
      { item: `~${textTokens} prompt tokens`, usd: (textTokens * prices!.textIn) / 1e6 },
    ];
    if (references > 0) {
      lines.push({ item: `${references} reference image(s), ~${REFERENCE_TOKENS_ESTIMATE} tokens each`, usd: (references * REFERENCE_TOKENS_ESTIMATE * prices!.imageIn) / 1e6 });
    }
    const estimate: CostEstimate = {
      usd: Math.round(lines.reduce((a, l) => a + l.usd, 0) * 10000) / 10000,
      basis: `${model} at $${prices!.textIn}/$${prices!.imageIn}/$${prices!.imageOut} per 1M text-in/image-in/image-out tokens; per-image output from OpenAI's published GPT-Image-2 figures scaled by pixels. Estimate only: the job records the cost from returned usage.`,
      lines,
    };
    return { generation_size: `${g.width}x${g.height}`, estimate };
  }

  return {
    id: `openai:${model}`,
    plan,
    async generate({ spec, quality, generation_size, references, signal }) {
      const prompt = providerPrompt(spec, references);
      const fields: Record<string, string> = {
        model,
        prompt,
        n: String(spec.count),
        size: generation_size,
        quality,
        background: spec.background === "transparent" ? "transparent" : "opaque",
        output_format: "png",
      };
      let res: Response;
      try {
        if (references.length === 0) {
          res = await doFetch(`${baseUrl}/images/generations`, {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
            body: JSON.stringify({ ...fields, n: spec.count }),
            signal,
          });
        } else {
          const form = new FormData();
          for (const [k, v] of Object.entries(fields)) form.append(k, v);
          for (const ref of references as ReferenceImage[]) {
            form.append("image[]", new Blob([ref.bytes], { type: ref.mime }), ref.path.split("/").pop());
          }
          res = await doFetch(`${baseUrl}/images/edits`, {
            method: "POST",
            headers: { authorization: `Bearer ${opts.apiKey}` },
            body: form,
            signal,
          });
        }
      } catch (e) {
        throw new ProviderError(`OpenAI request failed: ${(e as Error).message}`, 0);
      }
      const body = (await res.json().catch(() => null)) as ImagesResponse | null;
      if (!res.ok) {
        const msg = body?.error?.message ?? res.statusText ?? "request failed";
        throw new ProviderError(`OpenAI ${res.status}${body?.error?.code ? ` ${body.error.code}` : ""}: ${msg.slice(0, 300)}`, res.status);
      }
      const images = (body?.data ?? []).flatMap((d) => (d.b64_json ? [new Uint8Array(Buffer.from(d.b64_json, "base64"))] : []));
      const u = body?.usage;
      const cost = u
        ? ((u.input_tokens_details?.text_tokens ?? 0) * prices.textIn +
            (u.input_tokens_details?.image_tokens ?? 0) * prices.imageIn +
            (u.output_tokens_details?.image_tokens ?? u.output_tokens ?? 0) * prices.imageOut) /
          1e6
        : null;
      return { images, cost_usd: cost };
    },
  };
}
