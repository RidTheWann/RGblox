# @rgblox/asset-pipeline

Backend for game asset and UI image generation: prompt enhancer, asset type router, versioned styles, idempotent
async jobs with credits, and swappable providers. Separate from the RGblox plugin and never bundled into it; see
[ADR-056](../../docs/adr/ADR-056-asset-generation-backend.md) for the decision and its status.

```
db/migrations/0001_init.sql   PostgreSQL schema: accounts, credits, assets, styles, idempotency keys, jobs, artifacts
src/enhance/                  Module 1: text-intent detection and the two-branch prompt enhancer
src/router/                   Module 3: asset type registry, request routing, cutout transparency check
src/providers/types.ts        Provider interfaces (concrete adapters arrive with module 5)
tests/                        node:test suites
```

```bash
npm ci --ignore-scripts
npm run typecheck
npm test
```
