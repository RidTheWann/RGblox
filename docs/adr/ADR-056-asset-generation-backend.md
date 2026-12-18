# ADR-056: Local asset image pipeline (`packages/asset-pipeline`): session models by default, BYOK opt-in

- Status: accepted (2026-12-18). Calls to the real providers are unverified (see Consequences).
- Date: 2026-12-17, revised 2026-12-18
- Decided by: maintainer, on the owner's (RidTheWann) requests:
  - 2026-12-17: a modular game asset and UI image pipeline with a prompt enhancer, versioned styles, an asset type
    router, idempotent jobs and swappable providers.
  - 2026-12-18: drop the multi-tenant SaaS design for an opt-in, local, bring-your-own-key pipeline that follows
    RGblox's local-first rules.
  - 2026-12-18, later: do not tie the pipeline to one model. The agent running RGblox rewrites prompts with its own
    session model and makes images with whatever image tool is connected to its session; API keys become optional.
- Related:
  - ADR-008 and ADR-016: ForgeGUI-inspired engines that stay offline.
  - ADR-002 and threat model T2: dry run, then confirm with a hash of the recomputed plan.
  - ADR-020: delivery reports separate Generated from Verified.
  - ADR-027: smallest correct change.
  - ADR-035: `assets/meshes/manifest.json`.
  - `docs/threat-model.md` T25.

## Context

The owner shared a teardown of a paid generator's public MCP surface and asked for their own implementation of the
method on their own provider accounts. The teardown covered:

- prompt enhancement with a text branch and a no-text branch;
- saved style briefs with reference images;
- per-type routing;
- a transparent-cutout type with a checked result;
- idempotent request ids;
- per-job credits.

The first version of this ADR (2026-12-17) proposed a hosted backend: PostgreSQL with row-level security, a credit
ledger, S3 or R2 storage and a Hono HTTP server. On review the owner found that too heavy for this repository.
RGblox is MIT and local-first, needs no configuration, and treats the Git project folder as the source of truth.
Assets RGblox builds are files in the project with a manifest beside them (ADR-016, ADR-035), and RGblox never spends
money without a dry run and an explicit confirmation of the exact plan (ADR-002, T2, AGENTS.md).

The plugin itself cannot call paid image APIs. ADR-016 and AGENTS.md allow no network calls except the opt-in
definitions download, and no runtime dependencies beyond `@modelcontextprotocol/sdk` and `zod`.

## Options

1. **Inside `packages/mcp-server` as MCP tools.** Rejected: it breaks the plugin's network rule, its 21-tool ceiling
   and the offline guarantee users rely on, and it adds tokens to every session.
2. **A hosted multi-tenant service** (the 2026-12-17 design). Rejected by the owner: a database, object storage, row
   level security and a ledger to run and secure, for one owner's local projects.
3. **Chosen: a local CLI package, `packages/asset-pipeline`, with the owner's own keys.**
   - It is never bundled into `plugins/rgblox` and has no MCP tools, so it adds no session tokens.
   - State and outputs are plain files in the project folder.
   - Paid calls go through a dry-run cost gate.

## Decision

**Shape.**
- A package run with `node src/cli.ts` (Node 22.18+, erasable TypeScript, as in the rest of the repository).
- The only runtime dependency is `zod` (exact pin). Providers are called with `fetch`: the Anthropic and OpenAI SDKs
  would be the usual choice, but AGENTS.md keeps dependencies to what the code demonstrably needs, and one short
  request per provider does not need an SDK.
- CI runs the package's typecheck, audit and tests in their own job.

**Default: the agent's own session does the model work, with no key.**
- `enhance` without credentials returns the rewrite instructions (the system rules and the delimited user message).
  The agent's model writes the rewrite, and `enhance --rewrite` records it after the same invariants as an API reply,
  as enhancer `session:<source>`.
- `generate` without `--provider` returns a provider-neutral plan: output size, background, references and
  `tool_prompt` (the prompt, the role of each reference by position, and what to avoid). The agent makes the images
  with any image tool connected to its session, for example an MCP image generator or background remover.
- `generate --images a.png[,b.png] --source <tool>` adds them. The PNGs go through the same crop, resample, cutout
  check, job record and manifest as provider output, with provider `connected:<source>`.
  - Only PNG is accepted (the pipeline decodes PNG without dependencies). Anything else is refused before a byte is
    written, so a wrong path cannot copy another file into the project.
  - The images' hash is part of the request's identity: one request_id cannot be reused for other images.
  - Nothing is bought by the pipeline here, so there is no `--confirm`. The tool's own pricing and approval apply.

**Alignment with the observed method (second teardown, 2026-12-18).** A second teardown of the same service, from
another account, was compared line by line with this package. Ideas were reimplemented; no code, credentials or
endpoints from it were used.
- Already matching: the text and no-text enhancer branches with the default font line, "A single ..., centered"
  icon wording, style briefs and references with immutable versions, the content plus style reference cap of 6, the
  set of types that a style's images condition, a checked transparent cutout type, idempotent request ids.
- Changed to match:
  - Labels cut the first 18 characters back to a word boundary ("gold coin icon, 1", not "gold coin icon, wi 1").
  - The thumbnail enhancer mode only polishes materials and textures and keeps the user's wording; it no longer adds
    framing or background words.
  - `icon_gfx` stays a painted square by default and becomes a checked transparent cutout when the prompt asks for a
    transparent or no background.
- Not taken: credits, billing and free allowances (nothing is sold here); run logs, publishing, 3D, music, sound and
  automatic separation (outside this package); a skin template type (its layout was not in the teardown, so it is
  not guessed); a rectangular gamepass (Roblox uploads a square gamepass image, so `gamepass` stays 1:1).

**Opt-in provider calls (bring your own key).**
- `enhance` takes `ANTHROPIC_API_KEY` or, without a key, `ANTHROPIC_AUTH_TOKEN`.
  - The token is the OAuth access token of a Claude Console sign-in (`ant auth login`, then
    `ant auth print-credentials --env`), sent as `Authorization: Bearer`.
  - The API key wins when both are set, as in the SDKs.
  - Either way the call is billed to the Console organization. A claude.ai subscription login, including Claude
    Code's own, is not an API credential and is not used.
- `OPENAI_API_KEY` is used only by `generate --provider openai --confirm`; that dry run needs no key.
- Keys and tokens are read from the environment only and are never written, logged or put in errors.
- `ANTHROPIC_BASE_URL`, `OPENAI_BASE_URL` and `OPENAI_IMAGE_MODEL` are optional.

**Local state** lives in `<project>/assets/images/`, as JSON with stable formatting so Git diffs stay readable:

| Path | Contents |
| --- | --- |
| `styles/<style_id>.json` | Append-only versions |
| `jobs/<job_id>.json` | One file per job |
| `requests/<sha256(request_id)>.json` | Idempotency records |
| `manifest.json` | The active assets |
| `<type>/<slug>-<job8>.png` | Accepted images |
| `rejected/<job>-<n>.png` | Rejected images, kept for inspection |

- JSON rather than `node:sqlite`, because text diffs cleanly in Git.
- Writes are atomic (a temporary file, then rename).
- Bookkeeping runs under a lock file (`.lock`, stale after 120 s), never held across a provider call. A
  `.gitignore` there excludes only the lock and temporary files.

**Module 1, enhancer.** Unchanged in method:
- Branch selection and the invariants are deterministic. The LLM only rewrites wording.
- A failure falls back to the rule-only result.
- Claude Haiku 5.5 (`claude-haiku-5-5`) is the default model.
  - API version `2026-10-21`.
  - No `temperature`, `top_p` or `top_k`: that version rejects them.
  - `thinking: {type: "disabled"}`, which Haiku 5.5 accepts at its default effort.
  - `refusal` and `max_tokens` stop reasons count as failures.
- Each request_id is recorded once. A fallback is returned but not recorded, so the same request_id can try the LLM
  again.

**Module 2, styles.**
- Versions are immutable. A revision names `expected_version` and fails with `version_conflict` (giving the
  current version) when another revision came first.
- Create and revise are idempotent per request_id.
- Style ids are UUIDs, validated before use as file names.
- Reference images must exist inside the project.

**Module 3, router.**
- Unchanged, except that a reference is now a project-relative image path. The path is validated by schema, then
  resolved through symlinks and refused if it lands outside the project, is over 50 MB or is not PNG, JPEG or WebP by
  its magic bytes.
- `cutout_ui`'s 4:1 and 1:4 aspects became 3:1 and 1:3, the widest the image provider accepts.
- Each type now names its resampling: `nearest` for pixel types, `area` otherwise.

**Module 4, runner and cost gate.**
- `generate --provider openai` without `--confirm` is a dry run: no provider call and no file written. It returns:
  - the exact final prompt and the references with their sha256;
  - the generation and output sizes;
  - an estimated USD cost with its basis and line items;
  - a `plan_hash`: 16 hex characters of a sha256 over the input, the routed spec, the provider and model, the quality,
    the reference hashes and the estimate.
- `--confirm <hash>` recomputes the plan and runs only on an exact match. Otherwise it fails with `plan_changed`,
  which happens if the input, the style version, a reference file, the model or the estimate changed.
- A job moves queued → running → succeeded | failed. A lease marks a job whose process died as failed `interrupted`.
- Each output is decoded, centre-cropped and resampled to the type's exact size.
  - `cutout_ui` outputs then go through the transparency check.
  - A failed output is marked `rejected` with its reason and metrics, written to `rejected/` and kept out of the
    manifest.
  - The job succeeds if any output was accepted. If none was, it fails with `all_outputs_rejected`, billing `charged`:
    the provider did bill it, and there are no credits to refund.
- A repeated request_id with the same payload returns the earlier job and never pays again. A different payload is
  `idempotency_conflict`.
- Errors carry a billing class:
  - `rejected`: the provider refused the request (4xx);
  - `unknown`: a network failure or 5xx, which may have been billed;
  - `charged`.

**Module 5, providers.**
- `LLMAdapter` and `ImageGenAdapter` are the seams. A new provider means one new file.
- The image adapter targets OpenAI GPT Image with `gpt-image-2.5-sunburst` by default (`gpt-image-2.5-flare` also
  allowed), not `gpt-image-1`: OpenAI shut `gpt-image-1` down on 2026-10-23 and names these two as replacements.
- Requests use custom `WIDTHxHEIGHT` sizes, which must:
  - be multiples of 16;
  - have an aspect between 1:3 and 3:1;
  - have 655,360 to 3,686,400 pixels (capped at 2560x1440, the largest size that is not experimental).
- `background: "transparent"` and PNG output are requested for transparent types.
- References use `/images/edits` with multipart `image[]`. The prompt names each image's role (content or style) by
  position.
- The estimate scales OpenAI's published GPT-Image-2 per-image output costs by pixel count, at the 2.5 models'
  $30 per 1M image-output-token rate. Each job records the actual cost from the returned usage.

**Shared PNG codec.** The encoder and reader moved from `packages/mcp-server/src/core/{raster,hifi-mesh}.ts` to
`packages/png/png.ts`.
- Both packages import it by relative path, so there is no second decoder and neither package depends on the other.
- `raster.ts` and `hifi-mesh.ts` re-export it, so their importers are unchanged.

## Evidence

- `npm test` in `packages/asset-pipeline`: 66 tests, including the keyless flow end to end (rewrite instructions,
  `--rewrite`, plan, `--images` with an accepted and a rejected cutout, replay, a conflict on other images, a
  non-PNG refused with nothing written).
  - Enhancer, router and cutout checks.
  - Both adapters' request shapes, errors and costs against a fake `fetch`.
  - Generation sizes for every rule, and image fitting (premultiplied area, nearest, crop).
  - Styles: version conflict, immutability, replay, missing references and a symlink escape.
  - The runner:
    - the dry run writes nothing and calls nothing;
    - a wrong hash pays for nothing;
    - a replay pays once;
    - rejected cutouts stay out of the manifest;
    - provider errors;
    - reference and style changes change the hash;
    - interrupted leases;
    - enhancer idempotency.
  - The CLI end to end against a local HTTP fake of both APIs, including a check that no key reaches the project
    folder.
- `packages/mcp-server`: typecheck and the raster, high-fidelity mesh and material tests pass unchanged after the
  PNG move. The rebuilt bundle and the fixed token-budget test show no change in session tokens.
- Provider facts were read on 2026-12-18 from OpenAI's deprecations page, the image generation guide, the Images API
  reference, the model page for `gpt-image-2.5-sunburst` and the pricing page. Anthropic pricing and request rules
  come from the Claude API reference cached 2026-11-03.

## Consequences

- First real run of the keyless flow, 2026-12-18. 3D AI Studio and ForgeGUI refused for lack of credits; vidIQ's
  image tool (GPT Image 2.6, 24 vidIQ credits) made both images from the plan's `tool_prompt`.
  - The session model's rewrite was recorded as `session:claude-code`.
  - `cutout_ui`: a 1536x1536 RGBA PNG was accepted at 1024x1024 (71.9 % transparent, 28.1 % subject, no visible
    border pixels).
  - `icon_gfx`: the tool returned JPEG, which `--images` refused as documented. It was accepted at 512x512 after a
    conversion to PNG.
  - That run found one bug, now fixed: the icon enhancer's "clean background with depth" contradicted `cutout_ui`
    transparency, so the router drops it for transparent types.
  - It also showed that labels taken from the first 18 characters of an enhanced prompt are generic ("A single
    faceted i 1"). Labels now end at a word boundary ("A single faceted 1"), as the teardown shows; they stay generic.
  - The images' look still needs the owner's check; one run does not establish the cutout thresholds.
- No real provider has been called: no key was available.
  - Unverified: response shapes beyond the documented ones, estimate accuracy against billed usage, how well the
    models follow the composition lines (the `uv_clothing` template especially), and the cutout thresholds on real
    outputs.
  - The first real run should be checked by the owner, generated images included, before anything is marked
    verified.
- The estimate is a planning figure, not a quote. The plan hash binds the approval to the estimate as well, so a
  price-table change forces a new approval.
- No background-removal adapter: GPT Image produces transparency natively, so none is needed today.
- The PNG reader does not read palette, 16-bit or interlaced PNGs. Such outputs are rejected as `unsupported_png`.
- Many connected tools return JPEG or WebP. Those need PNG output from the tool, or a conversion before
  `--images`.
- Not an MCP tool and not in the plugin, so an RGblox session learns the keyless flow only from this package's
  README. Making agents find it on their own needs a skill, which adds its description to every session's context;
  that is a separate decision with its own ADR (the network rule, the guard and the token budget apply there).
