# @rgblox/asset-pipeline

A local pipeline for game asset and UI images. It is not part of the RGblox plugin and is never bundled into it. See
[ADR-056](../../docs/adr/ADR-056-asset-generation-backend.md) for the design and what is still unverified.

By default it calls no model and needs no key. The agent running RGblox (Claude Code or Antigravity) does the model
work with its own session:
- its own model rewrites the prompt;
- any image tool connected to its session makes the images.

The pipeline routes the request, keeps styles, crops and resamples to the exact size, checks transparency, and records
jobs and a manifest in the project. Calling Claude or OpenAI directly with your own credentials is optional.

## Use from an agent session (no key)

Run these from `packages/asset-pipeline`. `--project` defaults to the current directory.

```bash
# 1. Rewrite instructions; the session model writes the rewrite, then it is recorded (invariants enforced).
node src/cli.ts enhance --project ~/my-game --input '{"request_id":"e1","mode":"icon","prompt":"golden sword with blue gem"}'
node src/cli.ts enhance --project ~/my-game --input '{...same...}' --rewrite "A single golden sword ..." --source claude-code

# 2. Plan: output size, background, references and tool_prompt for any image tool.
node src/cli.ts generate --project ~/my-game --input @request.json

# 3. Make the images with a connected tool using tool_prompt (PNG; transparent for cutout_ui), then add them:
node src/cli.ts generate --project ~/my-game --input @request.json --images a.png,b.png --source "3d-ai-studio:gpt-image-2.5-flare"

node src/cli.ts status <job_id> --project ~/my-game
node src/cli.ts style create --project ~/my-game \
  --input '{"request_id":"s1","name":"Gothic","detailed_brief":"Dark fantasy, desaturated, blood-red accents","reference_asset_ids":["refs/mood.png"]}'
```

- Images must be PNG; outputs at any size are cropped to the type's aspect and resampled.
- `cutout_ui` outputs that fail the transparency check are kept in `rejected/` and out of the manifest.
- A request_id is recorded once. The same input with the same images replays; other images need a new request_id.

## Optional: call the providers with your own credentials

```bash
# Claude for enhance: an API key, or an OAuth sign-in to a Claude Console account.
ant auth login
set -a; eval "$(ant auth print-credentials --env)"; set +a   # sets ANTHROPIC_AUTH_TOKEN
node src/cli.ts enhance --project ~/my-game --input '...'

# OpenAI GPT Image: a dry run with an estimated USD cost and a plan_hash, then the approved paid call.
node src/cli.ts generate --project ~/my-game --input @request.json --provider openai
OPENAI_API_KEY=... node src/cli.ts generate --project ~/my-game --input @request.json --provider openai --confirm <plan_hash>
```

- Output: one JSON object on stdout and a one-line summary on stderr.
- Exit codes: 0 means done (plans included), 1 means error, 2 means the image job ran and failed.
- Asset types: `thumbnail`, `icon_gfx` (painted; transparent and checked when the prompt asks for a transparent or
  no background), `cutout_ui` (transparent; checked after generation), `pixel_item`,
  `pixel_texture`, `badge`, `gamepass`, `profile_icon` and `uv_clothing`.
- Reference images are project-relative paths to PNG, JPEG or WebP files inside the project.

### Environment (optional)

| Variable | Used by | Default |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` | `enhance` without `--rewrite` (the API key wins when both are set) | — |
| `OPENAI_API_KEY` | `generate --provider openai --confirm` | — |
| `OPENAI_IMAGE_MODEL` | `--provider openai` | `gpt-image-2.5-sunburst` (or `gpt-image-2.5-flare`) |
| `ANTHROPIC_BASE_URL`, `OPENAI_BASE_URL` | — | the providers' public endpoints |

Keys and tokens are read from the environment only. They are never written to the project or printed.

`ANTHROPIC_AUTH_TOKEN` is the OAuth access token of a Claude Console sign-in (`ant auth login`):
- It is billed to that Console organization, like an API key.
- The token is short-lived. Run the `eval` line again before a later session.

## Files written to the project

Everything goes under `assets/images/`. Commit it all, apart from what its `.gitignore` excludes:

| Path | Contents |
| --- | --- |
| `manifest.json` | Active assets: artifact ref, label, file, type, size, sha256, job, prompt, style version, provider |
| `<type>/<slug>-<job8>.png` | Accepted images at the type's exact size |
| `rejected/<job>-<n>.png` | Outputs that failed the cutout check; kept out of the manifest |
| `jobs/<job_id>.json` | Job record: plan hash, estimate, actual cost, outputs, errors |
| `styles/<style_id>.json` | Style versions, append-only |
| `requests/*.json` | Idempotency records: the same request_id never pays twice |

## Layout

```
src/enhance/      Module 1: text-intent detection and the two-branch prompt enhancer
src/styles.ts     Module 2: versioned styles with expected_version
src/router/       Module 3: asset type registry, request routing, cutout transparency check
src/runner.ts     Module 4: dry-run cost gate, jobs, idempotency, manifest
src/providers/    Module 5: LLMAdapter and ImageGenAdapter: connected-tool images, Anthropic and OpenAI
src/store.ts      Local state: atomic JSON, lock, idempotency records, reference reading
src/image-fit.ts  Crop and resample to the exact output size
src/cli.ts        Entry point
```

The PNG codec is shared with `packages/mcp-server` and lives in `packages/png`.

```bash
npm run typecheck
npm test          # no network: both providers are faked
```
