// End-to-end through the CLI process: a local HTTP server stands in for the Anthropic and OpenAI APIs (reached via
// ANTHROPIC_BASE_URL / OPENAI_BASE_URL), so nothing leaves the machine and no real key is used.

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodePng } from "../../png/png.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

type Seen = { path: string; headers: http.IncomingHttpHeaders; body: unknown };
const seen: Seen[] = [];
let server: http.Server;
let base = "";

function disc(): Uint8Array {
  const rgba = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if ((x - 31.5) ** 2 + (y - 31.5) ** 2 < 20 ** 2) rgba.set([40, 200, 90, 255], (y * 64 + x) * 4);
  return encodePng(64, 64, rgba);
}

before(async () => {
  server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks);
    const type = req.headers["content-type"] ?? "";
    const body = type.startsWith("multipart/")
      ? Object.fromEntries([...(await new Response(raw, { headers: { "content-type": type } }).formData()).entries()].map(([k, v]) => [k, typeof v === "string" ? v : `file:${v.name}`]))
      : JSON.parse(raw.toString("utf8"));
    seen.push({ path: req.url ?? "", headers: req.headers, body });
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1/messages") {
      res.end(JSON.stringify({ content: [{ type: "text", text: "A glossy green slime orb, centred, soft rim light" }], stop_reason: "end_turn", usage: { input_tokens: 800, output_tokens: 60 } }));
    } else if (req.url === "/v1/images/generations") {
      res.end(JSON.stringify({ data: [{ b64_json: Buffer.from(disc()).toString("base64") }], usage: { input_tokens_details: { text_tokens: 40 }, output_tokens_details: { image_tokens: 1200 } } }));
    } else {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: { message: "not found" } }));
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

type Result = { code: number; json: Record<string, any>; summary: string };

function cli(args: string[], env: Record<string, string> = {}): Promise<Result> {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|OPENAI)_/.test(k)));
  return new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], { env: { ...clean, ...env } }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, json: JSON.parse(stdout), summary: stderr.trim() });
    });
  });
}

test("cli: enhance, style, dry run, confirmed generate and status against local fakes", async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "rgblox-cli-"));
  const keys = { ANTHROPIC_API_KEY: "sk-ant-test", ANTHROPIC_BASE_URL: base, OPENAI_API_KEY: "sk-oai-test", OPENAI_BASE_URL: `${base}/v1` };

  const enhanced = await cli(["enhance", "--project", project, "--input", JSON.stringify({ request_id: "e1", mode: "icon", prompt: "green slime orb" })], keys);
  assert.equal(enhanced.code, 0, enhanced.summary);
  assert.equal(enhanced.json.fallback, false);
  assert.match(enhanced.json.enhancedPrompt, /glossy green slime orb/);
  assert.match(enhanced.summary, /anthropic:claude-haiku-5-5/);
  const msg = seen.find((s) => s.path === "/v1/messages")!;
  assert.equal(msg.headers["x-api-key"], "sk-ant-test");

  fs.writeFileSync(path.join(project, "style.json"), JSON.stringify({ request_id: "s1", name: "Toon", detailed_brief: "Bright cel-shaded toon style" }));
  const style = await cli(["style", "create", "--project", project, "--input", `@${path.join(project, "style.json")}`]);
  assert.equal(style.code, 0, style.summary);
  const listed = await cli(["style", "list", "--project", project]);
  assert.deepEqual(listed.json.styles, [{ style_id: style.json.style_id, version: 1, name: "Toon" }]);
  const got = await cli(["style", "get", style.json.style_id, "--project", project, "--version", "1"]);
  assert.equal(got.json.detailed_brief, "Bright cel-shaded toon style");

  const input = JSON.stringify({ request_id: "g1", type: "cutout_ui", prompt: enhanced.json.enhancedPrompt, style_id: style.json.style_id });
  // The dry run needs no key and calls nothing.
  const callsBefore = seen.length;
  const dry = await cli(["generate", "--project", project, "--input", input]);
  assert.equal(dry.code, 0, dry.summary);
  assert.equal(dry.json.dry_run, true);
  assert.match(dry.summary, new RegExp(`--confirm ${dry.json.plan_hash}`));
  assert.equal(seen.length, callsBefore);

  const missingKey = await cli(["generate", "--project", project, "--input", input, "--confirm", dry.json.plan_hash]);
  assert.equal(missingKey.code, 1);
  assert.equal(missingKey.json.error.code, "missing_api_key");
  assert.equal(seen.length, callsBefore);

  const ran = await cli(["generate", "--project", project, "--input", input, "--confirm", dry.json.plan_hash], keys);
  assert.equal(ran.code, 0, ran.summary);
  const job = ran.json.job;
  assert.equal(job.status, "succeeded");
  const call = seen.at(-1)!;
  assert.equal(call.path, "/v1/images/generations");
  assert.equal(call.headers.authorization, "Bearer sk-oai-test");
  assert.equal((call.body as { background: string }).background, "transparent");
  const manifest = JSON.parse(fs.readFileSync(path.join(project, "assets/images/manifest.json"), "utf8"));
  assert.deepEqual(manifest.assets.map((a: { file: string }) => a.file), [job.outputs[0].file]);
  assert.ok(fs.existsSync(path.join(project, job.outputs[0].file)));

  const status = await cli(["status", job.job_id, "--project", project]);
  assert.equal(status.json.job.status, "succeeded");
  const replay = await cli(["generate", "--project", project, "--input", input, "--confirm", dry.json.plan_hash], keys);
  assert.equal(replay.json.replayed, true);
  assert.match(replay.summary, /^Replayed Job/);
  assert.equal(seen.filter((s) => s.path === "/v1/images/generations").length, 1);

  // Keys never reach the project folder.
  const written = (fs.readdirSync(project, { recursive: true }) as string[]).filter((f) => f.endsWith(".json"));
  for (const f of written) assert.doesNotMatch(fs.readFileSync(path.join(project, f), "utf8"), /sk-(ant|oai)-test/, f);
});

test("cli: enhance signs in with ANTHROPIC_AUTH_TOKEN (OAuth) when no API key is set", async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "rgblox-cli-"));
  const r = await cli(["enhance", "--project", project, "--input", JSON.stringify({ request_id: "e-oauth", mode: "icon", prompt: "blue crystal" })], {
    ANTHROPIC_AUTH_TOKEN: "oauth-access-test",
    ANTHROPIC_BASE_URL: base,
  });
  assert.equal(r.code, 0, r.summary);
  assert.equal(r.json.fallback, false);
  const call = seen.at(-1)!;
  assert.equal(call.path, "/v1/messages");
  assert.equal(call.headers.authorization, "Bearer oauth-access-test");
  assert.equal(call.headers["x-api-key"], undefined);
  const written = (fs.readdirSync(project, { recursive: true }) as string[]).filter((f) => f.endsWith(".json"));
  for (const f of written) assert.doesNotMatch(fs.readFileSync(path.join(project, f), "utf8"), /oauth-access-test/, f);
});

test("cli: errors are JSON on stdout with exit code 1", async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), "rgblox-cli-"));
  const bad = await cli(["generate", "--project", project, "--input", "{not json"]);
  assert.deepEqual([bad.code, bad.json.error.code], [1, "validation_error"]);
  const noKey = await cli(["enhance", "--project", project, "--input", "{}"]);
  assert.deepEqual([noKey.code, noKey.json.error.code], [1, "missing_api_key"]);
  assert.match(noKey.json.error.message, /ant auth login/);
  const unknown = await cli(["frobnicate", "--project", project]);
  assert.deepEqual([unknown.code, unknown.json.error.code], [1, "validation_error"]);
  const help = await cli(["--help"]);
  assert.equal(help.code, 0);
  assert.match(help.json.usage, /generate --input/);
});
