# @rgblox/asset-pipeline

An opt-in, local pipeline for game asset and UI images that uses your own Anthropic and OpenAI accounts (an API key,
or for Claude an OAuth sign-in). It is not part
of the RGblox plugin and is never bundled into it. See
[ADR-056](../../docs/adr/ADR-056-asset-generation-backend.md) for the design and what is still unverified.

Paid image calls always start with a dry run. The dry run shows the exact prompt, the sizes and an estimated USD
cost, and gives a `plan_hash`. The provider is called only when you run the same input again with
`--confirm <plan_hash>`.

## Use

Run these from `packages/asset-pipeline`. `--project` defaults to the current directory.

```bash
npm ci --ignore-scripts

# 1. Optional: rewrite a prompt with Claude Haiku 5.5. Use an API key, or sign in once with OAuth instead:
#      ant auth login
#      set -a; eval "$(ant auth print-credentials --env)"; set +a   # sets ANTHROPIC_AUTH_TOKEN
ANTHROPIC_API_KEY=... node src/cli.ts enhance --project ~/my-game \
  --input '{"request_id":"e1","mode":"icon","prompt":"golden sword with blue gem"}'

# 2. Optional: save a style. Revisions are versioned; pass expected_version when revising.
node src/cli.ts style create --project ~/my-game \
  --input '{"request_id":"s1","name":"Gothic","detailed_brief":"Dark fantasy, desaturated, blood-red accents","reference_asset_ids":["refs/mood.png"]}'

# 3. Dry run: no key needed, nothing is paid and nothing is written.
node src/cli.ts generate --project ~/my-game --input @request.json

# 4. After approving the estimate:
OPENAI_API_KEY=... node src/cli.ts generate --project ~/my-game --input @request.json --confirm <plan_hash>

node src/cli.ts status <job_id> --project ~/my-game
```

- Output: one JSON object on stdout and a one-line summary on stderr.
- Exit codes: 0 means done (dry runs included), 1 means error, 2 means the image job ran and failed.
- Asset types: `thumbnail`, `icon_gfx`, `cutout_ui` (transparent; checked after generation), `pixel_item`,
  `pixel_texture`, `badge`, `gamepass`, `profile_icon` and `uv_clothing`.
- Reference images are project-relative paths to PNG, JPEG or WebP files inside the project.

### Environment

| Variable | Needed for | Default |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` | `enhance` (the API key wins when both are set) | — |
| `OPENAI_API_KEY` | `generate --confirm` | — |
| `OPENAI_IMAGE_MODEL` | — | `gpt-image-2.5-sunburst` (or `gpt-image-2.5-flare`) |
| `ANTHROPIC_BASE_URL`, `OPENAI_BASE_URL` | — | the providers' public endpoints |

Keys and tokens are read from the environment only. They are never written to the project or printed.

`ANTHROPIC_AUTH_TOKEN` is the OAuth access token of a Claude Console sign-in (`ant auth login`):
- It is billed to that Console organization, like an API key. A claude.ai subscription, including the login Claude
  Code itself uses, does not pay for API calls.
- The token is short-lived and is not refreshed while it sits in the environment. Before a later session, run the
  `eval` line again; `print-credentials` refreshes the token when needed.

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
src/providers/    Module 5: LLMAdapter and ImageGenAdapter, with the Anthropic and OpenAI adapters
src/store.ts      Local state: atomic JSON, lock, idempotency records, reference reading
src/image-fit.ts  Crop and resample to the exact output size
src/cli.ts        Entry point
```

The PNG codec is shared with `packages/mcp-server` and lives in `packages/png`.

```bash
npm run typecheck
npm test          # no network: both providers are faked
```
