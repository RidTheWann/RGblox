import { test } from "node:test";
import assert from "node:assert/strict";
import { encodePng } from "../../png/png.ts";
import { ANTHROPIC_API_VERSION, createAnthropicLLM } from "../src/providers/anthropic.ts";
import { createOpenAIImageAdapter, generationSize, providerPrompt } from "../src/providers/openai-image.ts";
import { ProviderError } from "../src/providers/types.ts";
import { GenerateImageInput, routeImageRequest } from "../src/router/route.ts";

type Call = { url: string; init: RequestInit };

/** A fetch stand-in that records each call and answers with the given status and JSON body. */
function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

const req = () => ({ system: "sys", user: "hello", maxOutputTokens: 1024, signal: new AbortController().signal });

// --- Anthropic -------------------------------------------------------------------------------------------------

test("anthropic: request shape (version header, no sampling parameters, thinking off) and cost from usage", async () => {
  const calls: Call[] = [];
  const llm = createAnthropicLLM({
    apiKey: "sk-test",
    baseUrl: "http://example.test/",
    fetch: fakeFetch(200, {
      content: [{ type: "text", text: "Hello " }, { type: "text", text: "world" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 1000, output_tokens: 200 },
    }, calls),
  });
  assert.equal(llm.id, "anthropic:claude-haiku-5-5");
  const out = await llm.complete(req());
  assert.equal(out.text, "Hello world");
  assert.ok(Math.abs(out.cost_usd! - (1000 * 0.1 + 200 * 0.5) / 1e6) < 1e-12);

  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, "http://example.test/v1/messages");
  const headers = calls[0]!.init.headers as Record<string, string>;
  assert.equal(headers["x-api-key"], "sk-test");
  assert.equal(headers["anthropic-version"], ANTHROPIC_API_VERSION);
  const body = JSON.parse(calls[0]!.init.body as string);
  assert.deepEqual(body, {
    model: "claude-haiku-5-5",
    max_tokens: 1024,
    thinking: { type: "disabled" },
    system: "sys",
    messages: [{ role: "user", content: "hello" }],
  });
  for (const k of ["temperature", "top_p", "top_k"]) assert.equal(k in body, false, k);
});

test("anthropic: an OAuth access token goes on Authorization: Bearer; an API key wins when both are given", async () => {
  const ok = { content: [{ type: "text", text: "x" }], stop_reason: "end_turn" };
  const calls: Call[] = [];
  await createAnthropicLLM({ authToken: "oauth-token", fetch: fakeFetch(200, ok, calls) }).complete(req());
  const headers = calls[0]!.init.headers as Record<string, string>;
  assert.equal(headers.authorization, "Bearer oauth-token");
  assert.equal("x-api-key" in headers, false);

  await createAnthropicLLM({ apiKey: "sk-key", authToken: "oauth-token", fetch: fakeFetch(200, ok, calls) }).complete(req());
  const both = calls[1]!.init.headers as Record<string, string>;
  assert.equal(both["x-api-key"], "sk-key");
  assert.equal("authorization" in both, false);

  assert.throws(() => createAnthropicLLM({}), /API key or OAuth access token/);
});

test("anthropic: unknown model prices give a null cost, not a guess", async () => {
  const llm = createAnthropicLLM({
    apiKey: "k",
    model: "claude-other",
    fetch: fakeFetch(200, { content: [{ type: "text", text: "x" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }),
  });
  assert.equal((await llm.complete(req())).cost_usd, null);
});

test("anthropic: HTTP errors, refusals, max_tokens cut-offs and network failures throw ProviderError", async () => {
  const http = createAnthropicLLM({ apiKey: "k", fetch: fakeFetch(429, { error: { message: "rate limited" } }) });
  await assert.rejects(http.complete(req()), (e: unknown) => e instanceof ProviderError && e.status === 429 && e.billing === "rejected" && /rate limited/.test(e.message));

  const server = createAnthropicLLM({ apiKey: "k", fetch: fakeFetch(529, { error: { message: "overloaded" } }) });
  await assert.rejects(server.complete(req()), (e: unknown) => e instanceof ProviderError && e.billing === "unknown");

  for (const stop of ["refusal", "max_tokens"]) {
    const llm = createAnthropicLLM({ apiKey: "k", fetch: fakeFetch(200, { content: [{ type: "text", text: "partial" }], stop_reason: stop }) });
    await assert.rejects(llm.complete(req()), new RegExp(stop));
  }

  const down = createAnthropicLLM({
    apiKey: "k",
    fetch: (async () => {
      throw new TypeError("connect ECONNREFUSED");
    }) as typeof fetch,
  });
  await assert.rejects(down.complete(req()), (e: unknown) => e instanceof ProviderError && e.status === 0 && /ECONNREFUSED/.test(e.message));
});

// --- OpenAI images ---------------------------------------------------------------------------------------------

const spec = (over: Record<string, unknown> = {}) =>
  routeImageRequest(GenerateImageInput.parse({ request_id: "g-1", type: "icon_gfx", prompt: "golden sword", ...over }), null);

test("openai: generationSize follows the model's size rules", () => {
  const cases: [number, number][] = [[1920, 1080], [512, 512], [1024, 1024], [1536, 512], [512, 1536], [585, 559], [8000, 100], [5000, 5000]];
  for (const [w, h] of cases) {
    const g = generationSize(w, h);
    const label = `${w}x${h} -> ${g.width}x${g.height}`;
    assert.equal(g.width % 16, 0, label);
    assert.equal(g.height % 16, 0, label);
    assert.ok(g.width * g.height >= 655_360 && g.width * g.height <= 2560 * 1440, label);
    assert.ok(g.width / g.height <= 3 + 1e-9 && g.height / g.width <= 3 + 1e-9, label);
  }
  assert.deepEqual(generationSize(1920, 1080), { width: 1920, height: 1088 });
  assert.deepEqual(generationSize(512, 512), { width: 816, height: 816 });
  assert.deepEqual(generationSize(1024, 1024), { width: 1024, height: 1024 });
});

test("openai: providerPrompt names each reference's role by position and lists what to avoid", () => {
  const s = spec();
  const text = providerPrompt(s, [{ role: "content" }, { role: "style" }, { role: "style" }]);
  assert.ok(text.startsWith(s.prompt));
  assert.match(text, /Reference images: image 1 shows the subject and content to keep; images 2, 3 show the visual style to follow, not the subject\./);
  assert.match(text, /Avoid: .*watermark/);
  assert.doesNotMatch(providerPrompt(s, []), /Reference images/);
});

test("openai: plan is offline and its estimate scales with count, quality and references", () => {
  let called = false;
  const adapter = createOpenAIImageAdapter({
    apiKey: "",
    fetch: (async () => {
      called = true;
      throw new Error("no network in plan");
    }) as typeof fetch,
  });
  assert.equal(adapter.id, "openai:gpt-image-2.5-sunburst");
  const one = adapter.plan(spec(), "medium", 0);
  assert.equal(one.generation_size, "816x816");
  assert.ok(one.estimate.usd > 0);
  assert.match(one.estimate.basis, /Estimate only/);
  const two = adapter.plan(spec({ count: 2 }), "medium", 0);
  assert.ok(two.estimate.usd > one.estimate.usd * 1.9);
  assert.ok(adapter.plan(spec(), "high", 0).estimate.usd > one.estimate.usd);
  assert.ok(adapter.plan(spec(), "low", 0).estimate.usd < one.estimate.usd);
  const refs = adapter.plan(spec(), "medium", 2);
  assert.equal(refs.estimate.lines.length, 3);
  assert.ok(refs.estimate.usd > one.estimate.usd);
  assert.equal(called, false);
  assert.throws(() => createOpenAIImageAdapter({ apiKey: "k", model: "gpt-image-1" }), /unsupported image model gpt-image-1/);
});

const png = encodePng(2, 2, new Uint8Array(16).fill(200));
const b64 = Buffer.from(png).toString("base64");

test("openai: a text-only request posts JSON to /images/generations and prices the returned usage", async () => {
  const calls: Call[] = [];
  const adapter = createOpenAIImageAdapter({
    apiKey: "sk-img",
    baseUrl: "http://example.test/v1/",
    fetch: fakeFetch(200, {
      data: [{ b64_json: b64 }, { b64_json: b64 }],
      usage: { input_tokens_details: { text_tokens: 100, image_tokens: 0 }, output_tokens: 2000, output_tokens_details: { image_tokens: 2000 } },
    }, calls),
  });
  const s = spec({ type: "cutout_ui", count: 2 });
  const out = await adapter.generate({ spec: s, quality: "high", generation_size: "1024x1024", references: [], signal: new AbortController().signal });
  assert.equal(out.images.length, 2);
  assert.deepEqual(Buffer.from(out.images[0]!), Buffer.from(png));
  assert.ok(Math.abs(out.cost_usd! - (100 * 5 + 2000 * 30) / 1e6) < 1e-12);

  assert.equal(calls[0]!.url, "http://example.test/v1/images/generations");
  assert.equal((calls[0]!.init.headers as Record<string, string>).authorization, "Bearer sk-img");
  const body = JSON.parse(calls[0]!.init.body as string);
  assert.deepEqual(
    { ...body, prompt: undefined },
    { model: "gpt-image-2.5-sunburst", prompt: undefined, n: 2, size: "1024x1024", quality: "high", background: "transparent", output_format: "png" },
  );
  assert.equal(body.prompt, providerPrompt(s, []));
});

test("openai: references go to /images/edits as multipart image[] in order", async () => {
  const calls: Call[] = [];
  const adapter = createOpenAIImageAdapter({ apiKey: "k", model: "gpt-image-2.5-flare", fetch: fakeFetch(200, { data: [{ b64_json: b64 }] }, calls) });
  const s = spec();
  const out = await adapter.generate({
    spec: s,
    quality: "low",
    generation_size: "816x816",
    references: [
      { path: "refs/a.png", role: "content", bytes: png, mime: "image/png" },
      { path: "refs/style/b.webp", role: "style", bytes: new Uint8Array([1, 2, 3]), mime: "image/webp" },
    ],
    signal: new AbortController().signal,
  });
  assert.equal(out.images.length, 1);
  assert.equal(out.cost_usd, null);
  assert.equal(calls[0]!.url, "https://api.openai.com/v1/images/edits");
  const form = calls[0]!.init.body as FormData;
  assert.equal(form.get("model"), "gpt-image-2.5-flare");
  assert.equal(form.get("background"), "opaque");
  assert.equal(form.get("n"), "1");
  assert.match(String(form.get("prompt")), /image 1 shows the subject.*image 2 shows the visual style/s);
  const images = form.getAll("image[]") as File[];
  assert.deepEqual(images.map((f) => [f.name, f.type, f.size]), [["a.png", "image/png", png.length], ["b.webp", "image/webp", 3]]);
});

test("openai: errors carry status, code and billing class", async () => {
  const bad = createOpenAIImageAdapter({ apiKey: "k", fetch: fakeFetch(400, { error: { message: "prompt rejected", code: "moderation_blocked" } }) });
  const run = (a: ReturnType<typeof createOpenAIImageAdapter>) =>
    a.generate({ spec: spec(), quality: "low", generation_size: "816x816", references: [], signal: new AbortController().signal });
  await assert.rejects(run(bad), (e: unknown) => e instanceof ProviderError && e.status === 400 && e.billing === "rejected" && /moderation_blocked: prompt rejected/.test(e.message));
  const flaky = createOpenAIImageAdapter({ apiKey: "k", fetch: fakeFetch(502, "Bad Gateway") });
  await assert.rejects(run(flaky), (e: unknown) => e instanceof ProviderError && e.status === 502 && e.billing === "unknown");
  const down = createOpenAIImageAdapter({
    apiKey: "k",
    fetch: (async () => {
      throw new Error("socket hang up");
    }) as typeof fetch,
  });
  await assert.rejects(run(down), (e: unknown) => e instanceof ProviderError && e.status === 0);
});
