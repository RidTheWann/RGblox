// CLI entry point. Prints one JSON object on stdout and a one-line summary on stderr.
// Exit codes: 0 done (dry runs included), 1 error, 2 the image job ran and failed.
//
// API keys come only from the environment (bring your own key) and are never written or printed:
//   ANTHROPIC_API_KEY (enhance), OPENAI_API_KEY (generate --confirm). Optional: ANTHROPIC_BASE_URL, OPENAI_BASE_URL,
//   OPENAI_IMAGE_MODEL (one of the supported GPT Image models).

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createAnthropicLLM } from "./providers/anthropic.ts";
import { createOpenAIImageAdapter, OPENAI_DEFAULT_IMAGE_MODEL } from "./providers/openai-image.ts";
import { getJobStatus, runEnhance, runGeneration, type Job } from "./runner.ts";
import { PipelineError, projectPaths } from "./store.ts";
import { createStyle, getStyle, listStyles, reviseStyle } from "./styles.ts";

const USAGE = `Usage: node src/cli.ts <command> [--project <dir>] [options]

  enhance --input <json|@file|->                 rewrite a prompt (calls Claude; needs ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN)
  generate --input <json|@file|->                dry run: plan, estimated USD and plan_hash; nothing is paid
  generate --input <...> --confirm <plan_hash>   run the approved plan (needs OPENAI_API_KEY)
  status <job_id>                                read a job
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
  const detail =
    job.status === "succeeded" || job.status === "failed"
      ? `: ${accepted} accepted, ${rejected} rejected${job.error ? ` (${job.error.code})` : ""}; cost ${usd(job.cost_usd)} (estimated $${job.estimate.usd.toFixed(4)})`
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
      version: { type: "string" },
      help: { type: "boolean" },
    },
  });
  const [cmd, sub, arg] = positionals;
  if (values.help || cmd === undefined) return { json: { usage: USAGE }, summary: USAGE, code: cmd === undefined && !values.help ? 1 : 0 };
  const paths = projectPaths(values.project ?? process.cwd());

  switch (cmd) {
    case "enhance": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      const authToken = process.env.ANTHROPIC_AUTH_TOKEN;
      if (!apiKey && !authToken) {
        throw new PipelineError(
          "missing_api_key",
          'set ANTHROPIC_API_KEY, or sign in with `ant auth login` and run `set -a; eval "$(ant auth print-credentials --env)"; set +a` to set ANTHROPIC_AUTH_TOKEN',
        );
      }
      const llm = createAnthropicLLM({
        ...(apiKey ? { apiKey } : { authToken: authToken! }),
        ...(process.env.ANTHROPIC_BASE_URL ? { baseUrl: process.env.ANTHROPIC_BASE_URL } : {}),
      });
      const r = await runEnhance(paths, readInput(values.input), llm);
      const how = r.fallback ? `rule-only fallback (${r.fallback_reason})` : `${r.enhancer}, ${usd(r.cost_usd)}`;
      return { json: r, summary: `${r.replayed ? "Replayed: " : ""}enhanced (${r.branch} branch, ${how})`, code: 0 };
    }
    case "generate": {
      const confirm = values.confirm;
      const image = createOpenAIImageAdapter({
        // The dry run needs no key: planning is offline. The key is required only to run a confirmed plan.
        apiKey: confirm === undefined ? (process.env.OPENAI_API_KEY ?? "") : key("OPENAI_API_KEY"),
        model: process.env.OPENAI_IMAGE_MODEL || OPENAI_DEFAULT_IMAGE_MODEL,
        ...(process.env.OPENAI_BASE_URL ? { baseUrl: process.env.OPENAI_BASE_URL } : {}),
      });
      const r = await runGeneration(paths, readInput(values.input), confirm === undefined ? { image } : { image, confirm_hash: confirm });
      if (r.kind === "dry_run") {
        const p = r.plan;
        return {
          json: p,
          summary: `Dry run: ${p.count} ${p.type} ${p.output_size} (${p.provider} at ${p.generation_size}, ${p.quality}), estimated $${p.estimate.usd.toFixed(4)}. After approval: --confirm ${p.plan_hash}`,
          code: 0,
        };
      }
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
