// CLI entry point. Prints one JSON object on stdout and a one-line summary on stderr.
// Exit codes: 0 done (plans included), 1 error, 2 the image job ran and failed.
//
// By default no provider is called and no key is needed: the agent running RGblox does the model work with what its
// session already has. `enhance` returns the rewrite instructions and takes the session model's rewrite back with
// --rewrite; `generate` returns a plan for any image tool connected to the session and takes the PNGs back with
// --images. Provider calls are opt-in, with credentials from the environment only (never written or printed):
//   enhance: ANTHROPIC_API_KEY, or ANTHROPIC_AUTH_TOKEN (an OAuth access token from a Claude Console sign-in:
//     `set -a; eval "$(ant auth print-credentials --env)"; set +a`); the API key wins when both are set.
//   generate --provider openai --confirm <plan_hash>: OPENAI_API_KEY.
//   Optional: ANTHROPIC_BASE_URL, OPENAI_BASE_URL, OPENAI_IMAGE_MODEL (one of the supported GPT Image models).

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { buildSystemPrompt, buildUserMessage, EnhancePromptInput } from "./enhance/enhance-prompt.ts";
import { detectTextIntent } from "./enhance/text-intent.ts";
import { createAnthropicLLM } from "./providers/anthropic.ts";
import { createConnectedToolAdapter, readToolImages } from "./providers/connected-tool.ts";
import { createOpenAIImageAdapter, OPENAI_DEFAULT_IMAGE_MODEL } from "./providers/openai-image.ts";
import { getJobStatus, runEnhance, runGeneration, type Job } from "./runner.ts";
import type { LLMAdapter } from "./providers/types.ts";
import { parseInput, PipelineError, projectPaths } from "./store.ts";
import { createStyle, getStyle, listStyles, reviseStyle } from "./styles.ts";

const USAGE = `Usage: node src/cli.ts <command> [--project <dir>] [options]

Model work done by the agent's own session (no key):
  enhance --input <json|@file|->                     rewrite instructions for the session model
  enhance --input <...> --rewrite <text|@file|->     record the session model's rewrite (invariants enforced)
  generate --input <...>                             plan for any image tool connected to the session
  generate --input <...> --images <a.png[,b.png]> [--source <tool>]
                                                     add the PNGs the tool made: crop, resample, check, manifest
Opt-in provider calls (your own keys):
  enhance --input <...>                              with ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN set: calls Claude
  generate --input <...> --provider openai           dry run: estimated USD and plan_hash; nothing is paid
  generate --input <...> --provider openai --confirm <plan_hash>   run the approved plan (needs OPENAI_API_KEY)
Other:
  status <job_id>
  style create --input <...> | style revise --input <...>
  style get <style_id> [--version <n>] | style list

State and outputs live in <project>/assets/images (default project: the current directory).`;

type Out = { json: unknown; summary: string; code: number };

function readInput(value: string | undefined): unknown {
  if (value === undefined) throw new PipelineError("validation_error", "--input is required");
  const text = value === "-" ? fs.readFileSync(0, "utf8") : value.startsWith("@") ? fs.readFileSync(value.slice(1), "utf8") : value;
  try {
    return JSON.parse(text);
  } catch {
    throw new PipelineError("validation_error", "--input is not valid JSON");
  }
}

function readText(value: string): string {
  return value === "-" ? fs.readFileSync(0, "utf8") : value.startsWith("@") ? fs.readFileSync(value.slice(1), "utf8") : value;
}

function key(name: string): string {
  const v = process.env[name];
  if (!v) throw new PipelineError("missing_api_key", `${name} is not set; this command calls a paid API with your own key`);
  return v;
}

const usd = (v: number | null) => (v === null ? "unknown" : `$${v.toFixed(4)}`);

function jobOut(job: Job, replayed: boolean): Out {
  const accepted = job.outputs.filter((o) => o.status === "accepted").length;
  const rejected = job.outputs.length - accepted;
  const head = `${replayed ? "Replayed " : ""}Job ${job.job_id} ${job.status}`;
  const cost = job.provider.startsWith("connected:")
    ? `made with ${job.provider.slice("connected:".length)}; any cost is charged there`
    : `cost ${usd(job.cost_usd)} (estimated $${job.estimate.usd.toFixed(4)})`;
  const detail =
    job.status === "succeeded" || job.status === "failed"
      ? `: ${accepted} accepted, ${rejected} rejected${job.error ? ` (${job.error.code})` : ""}; ${cost}`
      : "";
  return { json: { replayed, job }, summary: head + detail, code: job.status === "failed" ? 2 : 0 };
}

export async function run(argv: string[]): Promise<Out> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      project: { type: "string" },
      input: { type: "string" },
      confirm: { type: "string" },
      provider: { type: "string" },
      images: { type: "string" },
      source: { type: "string" },
      rewrite: { type: "string" },
      version: { type: "string" },
      help: { type: "boolean" },
    },
  });
  const [cmd, sub, arg] = positionals;
  if (values.help || cmd === undefined) return { json: { usage: USAGE }, summary: USAGE, code: cmd === undefined && !values.help ? 1 : 0 };
  const paths = projectPaths(values.project ?? process.cwd());

  switch (cmd) {
    case "enhance": {
      const raw = readInput(values.input);
      const apiKey = process.env.ANTHROPIC_API_KEY;
      const authToken = process.env.ANTHROPIC_AUTH_TOKEN;
      let llm: LLMAdapter;
      if (values.rewrite !== undefined) {
        // The rewrite came from the model of the agent's own session; it passes the same invariants as an API reply.
        const text = readText(values.rewrite);
        llm = { id: `session:${values.source ?? "agent"}`, complete: async () => ({ text, cost_usd: null }) };
      } else if (apiKey || authToken) {
        llm = createAnthropicLLM({
          ...(apiKey ? { apiKey } : { authToken: authToken! }),
          ...(process.env.ANTHROPIC_BASE_URL ? { baseUrl: process.env.ANTHROPIC_BASE_URL } : {}),
        });
      } else {
        const input = parseInput(EnhancePromptInput, raw);
        const intent = detectTextIntent(input.prompt);
        return {
          json: {
            needs_rewrite: true,
            request_id: input.request_id,
            branch: intent.hasTextIntent ? "text" : "no_text",
            system: buildSystemPrompt(input.mode, intent),
            user: buildUserMessage(input.mode, input.prompt, intent),
            next: "Write the rewrite yourself following `system` for the message in `user` (reply with the prompt only), then run enhance again with the same --input and --rewrite <text|@file|->.",
          },
          summary: `Rewrite needed (${intent.hasTextIntent ? "text" : "no_text"} branch): follow "system", then run again with --rewrite. No API key used.`,
          code: 0,
        };
      }
      const r = await runEnhance(paths, raw, llm);
      const how = r.fallback ? `rule-only fallback (${r.fallback_reason})` : `${r.enhancer}${r.cost_usd === null ? "" : `, ${usd(r.cost_usd)}`}`;
      return { json: r, summary: `${r.replayed ? "Replayed: " : ""}enhanced (${r.branch} branch, ${how})`, code: 0 };
    }
    case "generate": {
      const raw = readInput(values.input);
      if (values.provider === "openai") {
        const confirm = values.confirm;
        const image = createOpenAIImageAdapter({
          // The dry run needs no key: planning is offline. The key is required only to run a confirmed plan.
          apiKey: confirm === undefined ? (process.env.OPENAI_API_KEY ?? "") : key("OPENAI_API_KEY"),
          model: process.env.OPENAI_IMAGE_MODEL || OPENAI_DEFAULT_IMAGE_MODEL,
          ...(process.env.OPENAI_BASE_URL ? { baseUrl: process.env.OPENAI_BASE_URL } : {}),
        });
        const r = await runGeneration(paths, raw, confirm === undefined ? { image } : { image, confirm_hash: confirm });
        if (r.kind === "dry_run") {
          const p = r.plan;
          return {
            json: p,
            summary: `Dry run: ${p.count} ${p.type} ${p.output_size} (${p.provider} at ${p.generation_size}, ${p.quality}), estimated $${p.estimate.usd.toFixed(4)}. After approval: --provider openai --confirm ${p.plan_hash}`,
            code: 0,
          };
        }
        return jobOut(r.job, r.kind === "replay");
      }
      if (values.provider !== undefined) throw new PipelineError("validation_error", `unknown --provider ${values.provider}; supported: openai (leave it out to use a tool connected to the session)`);
      if (values.confirm !== undefined) {
        throw new PipelineError("validation_error", "--confirm runs a paid --provider openai plan; images made with a connected tool are added with --images");
      }

      const files = values.images === undefined ? [] : values.images.split(",").map((f) => f.trim()).filter((f) => f !== "");
      const images = values.images === undefined ? [] : readToolImages(files);
      const image = createConnectedToolAdapter({ ...(values.source ? { source: values.source } : {}), images });
      const planned = await runGeneration(paths, raw, { image });
      if (planned.kind !== "dry_run") return jobOut(planned.job, true);
      const p = planned.plan;
      if (images.length === 0) {
        const transparent = p.background === "transparent";
        const next =
          `Make ${p.count} image(s) with an image tool connected to this session: send tool_prompt` +
          (p.references.length > 0 ? `, with the reference images in the listed order` : "") +
          `, aiming for ${p.output_size} or larger in the same proportions` +
          (transparent ? `, on a transparent background (PNG with alpha; a background-removal tool may be used)` : "") +
          `. Save PNG files, then run generate again with the same --input and --images <a.png[,b.png]> --source <tool:model>. ` +
          `The pipeline crops to the aspect, resamples to ${p.output_size}${transparent ? ", checks the transparency" : ""} and records the result.`;
        return {
          json: { ...p, estimate: undefined, next },
          summary: `Plan: ${p.count} ${p.type} ${p.output_size}${transparent ? " transparent" : ""}. Make it with a connected image tool using tool_prompt, then run again with --images.`,
          code: 0,
        };
      }
      if (images.length > p.count) {
        throw new PipelineError("validation_error", `${images.length} images given for count ${p.count}; set "count" in the input to the number of images`);
      }
      // The images already exist and nothing is bought, so the plan is confirmed with its own hash.
      const r = await runGeneration(paths, raw, { image, confirm_hash: p.plan_hash });
      if (r.kind === "dry_run") throw new Error("a confirmed run returned a plan");
      return jobOut(r.job, r.kind === "replay");
    }
    case "status":
      return jobOut(await getJobStatus(paths, sub ?? ""), false);
    case "style": {
      if (sub === "create" || sub === "revise") {
        const r = await (sub === "create" ? createStyle : reviseStyle)(paths, readInput(values.input));
        return { json: r, summary: `${r.replayed ? "Replayed: " : ""}style ${r.style_id} v${r.version} "${r.name}"`, code: 0 };
      }
      if (sub === "get") {
        const version = values.version === undefined ? undefined : Number(values.version);
        if (version !== undefined && !Number.isInteger(version)) throw new PipelineError("validation_error", "--version must be an integer");
        const s = getStyle(paths, arg ?? "", version);
        return { json: s, summary: `style ${s.style_id} v${s.style_version} "${s.name}"`, code: 0 };
      }
      if (sub === "list") {
        const list = listStyles(paths);
        return { json: { styles: list }, summary: `${list.length} style(s)`, code: 0 };
      }
      throw new PipelineError("validation_error", `unknown style command ${sub ?? ""}`);
    }
    default:
      throw new PipelineError("validation_error", `unknown command ${cmd}\n${USAGE}`);
  }
}

async function main(): Promise<void> {
  let out: Out;
  try {
    out = await run(process.argv.slice(2));
  } catch (e) {
    const err =
      e instanceof PipelineError
        ? { code: e.code, message: e.message, details: e.details ?? null }
        : { code: "internal_error", message: (e as Error).message, details: null };
    out = { json: { error: err }, summary: `Error (${err.code}): ${err.message}`, code: 1 };
  }
  process.stdout.write(`${JSON.stringify(out.json)}\n`);
  process.stderr.write(`${out.summary}\n`);
  process.exitCode = out.code;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main();
