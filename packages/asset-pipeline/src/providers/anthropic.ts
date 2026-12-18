// LLMAdapter for the Claude Messages API, called with fetch (no SDK: the package keeps its runtime dependencies to
// zod, AGENTS.md). One short non-streaming request per prompt rewrite.
//
// Credentials: an API key (x-api-key) or an OAuth access token from a Claude Console sign-in (`ant auth login`), sent
// as Authorization: Bearer. As in the SDKs, the API key wins when both are given.
//
// API version 2026-10-21 rejects temperature, top_p and top_k on every model, so none are sent. Thinking is turned
// off for latency: Claude Haiku 5.5 accepts { type: "disabled" } at its default effort (medium).

import { ProviderError, type LLMAdapter, type LLMCompletion, type LLMCompletionRequest } from "./types.ts";

export const ANTHROPIC_DEFAULT_MODEL = "claude-haiku-5-5";
export const ANTHROPIC_API_VERSION = "2026-10-21";

/** USD per million tokens, first-party API, prompts up to 100K tokens (Anthropic pricing, cached 2026-11-03). */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

export type AnthropicOptions = {
  apiKey?: string;
  /** OAuth access token, e.g. from `ant auth print-credentials --access-token`; used when apiKey is absent. */
  authToken?: string;
  model?: string;
  /** Defaults to https://api.anthropic.com; ANTHROPIC_BASE_URL in the CLI. */
  baseUrl?: string;
  fetch?: typeof fetch;
};

type MessagesResponse = {
  content?: { type: string; text?: string }[];
  stop_reason?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
};

async function errorMessage(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as MessagesResponse | null;
  return (body?.error?.message ?? res.statusText ?? "request failed").slice(0, 300);
}

export function createAnthropicLLM(opts: AnthropicOptions): LLMAdapter {
  const model = opts.model ?? ANTHROPIC_DEFAULT_MODEL;
  const baseUrl = (opts.baseUrl ?? "https://api.anthropic.com").replace(/\/+$/, "");
  const doFetch = opts.fetch ?? fetch;
  const price = PRICES[model];
  if (!opts.apiKey && !opts.authToken) throw new Error("an Anthropic API key or OAuth access token is required");
  const auth: Record<string, string> = opts.apiKey ? { "x-api-key": opts.apiKey } : { authorization: `Bearer ${opts.authToken}` };

  return {
    id: `anthropic:${model}`,
    async complete(req: LLMCompletionRequest): Promise<LLMCompletion> {
      let res: Response;
      try {
        res = await doFetch(`${baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...auth,
            "anthropic-version": ANTHROPIC_API_VERSION,
          },
          body: JSON.stringify({
            model,
            max_tokens: req.maxOutputTokens,
            thinking: { type: "disabled" },
            system: req.system,
            messages: [{ role: "user", content: req.user }],
          }),
          signal: req.signal,
        });
      } catch (e) {
        throw new ProviderError(`Anthropic request failed: ${(e as Error).message}`, 0);
      }
      if (!res.ok) throw new ProviderError(`Anthropic ${res.status}: ${await errorMessage(res)}`, res.status);

      const body = (await res.json()) as MessagesResponse;
      // A refusal or a cut-off answer is not a usable rewrite; the enhancer falls back to its rule-only result.
      if (body.stop_reason === "refusal") throw new ProviderError("Anthropic declined the request (refusal)", 200);
      if (body.stop_reason === "max_tokens") throw new ProviderError("Anthropic output was cut off at max_tokens", 200);
      const text = (body.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      const u = body.usage;
      const cost =
        price && u && typeof u.input_tokens === "number" && typeof u.output_tokens === "number"
          ? (u.input_tokens * price.input + u.output_tokens * price.output) / 1e6
          : null;
      return { text, cost_usd: cost };
    },
  };
}
