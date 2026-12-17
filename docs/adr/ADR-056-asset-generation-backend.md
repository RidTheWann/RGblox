# ADR-056: Asset generation backend (`packages/asset-pipeline`), separate from the plugin

- Status: proposed (modules 1 and 3 implemented; modules 2, 4 and 5 wait for the owner's confirmation)
- Date: 2026-12-17
- Decided by: maintainer, on the owner's (RidTheWann) request of 2026-12-17 for a modular game asset and UI image
  generation pipeline for their own project: prompt enhancer, versioned styles, asset type router, idempotent async
  jobs with credits, and swappable LLM, image and background-removal providers.
- Related: ADR-008 and ADR-016 (ForgeGUI-inspired engines that stay offline), `docs/threat-model.md`

## Context

The owner shared a teardown of a paid generator's public MCP surface (prompt enhancement with a text and a no-text
branch, a default typography spec, saved style briefs with reference images, per-type routing, a transparent-cutout
type with a refunded transparency check, idempotent request ids, credits reserved and settled per job) and asked for
their own implementation of the method on their own providers.

That service calls LLM and image providers over the network and charges credits. ADR-016 rejected exactly that route
for the plugin and its MCP server: no network calls except the opt-in definitions download, and only `@modelcontextprotocol/sdk`
and `zod` as bundled runtime dependencies. The plugin rules therefore cannot host it.

## Options

1. **Inside `packages/mcp-server`**: rejected. It breaks the network and dependency rules, the 21-tool ceiling and the
   offline guarantee users of the plugin rely on.
2. **A separate repository**: clean deployment boundary, but loses the shared PNG reader and test harness, and the
   owner asked for the work here.
3. **Chosen: a separate package, `packages/asset-pipeline`**, never bundled into `plugins/rgblox`. The plugin's rules
   (network, bundled dependencies, tool count) do not apply to it; its own rules are below. It can move to its own
   repository later without code changes except the one relative import noted under Consequences.

## Decision

- Runtime: Node 22 (TypeScript with erasable syntax, run directly, as in the rest of the repository); HTTP with Hono
  in module 4. Database: PostgreSQL 15+ (plain or Supabase), `db/migrations/0001_init.sql`. Object storage:
  S3-compatible (Cloudflare R2 or Supabase Storage) behind the storage step of module 4. Providers sit behind
  `LLMAdapter`, `ImageGenAdapter` and `BackgroundRemovalAdapter` (module 5).
- Runtime dependencies: `zod` (exact pin) now; Hono and a Postgres driver are added by module 4, each justified there.
- Module 1, `src/enhance/`: the branch (text or no text), the exact strings to render and the font rule are decided
  deterministically before the single LLM call, and enforced on its output afterwards. The LLM only rewrites wording.
  A failed, empty or timed-out call (6 s bound) falls back to the rule-only result, marked `fallback: true`.
  `game_style` is never sent to the enhancer and is returned separately.
- Module 3, `src/router/`: one registry row per asset type (sizes, background, composition, avoid list, whether style
  images may condition it, enhancer mode). Requests are validated with zod; style images are dropped, and reported as
  unapplied, on text-only types or past the 6-reference budget. `cutout_ui` results pass a transparency check (alpha
  present, at least 5 % transparent, at least 2 % subject, at most 3 % of the border ring visible); a failure carries
  `refundable: true` so the job layer releases the reservation.
- Schema: credits as balance plus reserved, an append-only ledger with one reserve and at most one settlement per
  job; immutable style versions with a deferred foreign key from the style head; a job state-machine trigger; row
  level security on with no policies (backend role only).

## Evidence

- `npm test` in `packages/asset-pipeline`: 28 tests (text-intent detection, both branches and icon framing, fallback
  and timeout, validation, every asset type, style channel downgrade and budget, cutout pass and failure cases).
- The migration was applied to PGlite (PostgreSQL 17) and exercised: deferred style FK, immutable versions, stale
  `expected_version` updates nothing, duplicate `request_id`, illegal transition `queued -> succeeded`, frozen
  terminal jobs, reserve/release/commit with a repeated settlement, `artifact_ref` generation.

## Consequences

- `src/router/cutout-check.ts` reuses `readPng` from `packages/mcp-server/src/core/hifi-mesh.ts` instead of a second
  PNG decoder. If the package moves to its own repository, that reader moves with it. It does not read palette,
  16-bit or interlaced PNGs; those fail the check as `unsupported_png` (refundable).
- Not covered by CI yet: `.github/workflows/ci.yml` runs only `packages/mcp-server`.
- Unverified until real providers run (module 5): the enhancer's output quality, how well image models follow the
  composition lines (the `uv_clothing` template layout especially), and the cutout thresholds on real outputs.
