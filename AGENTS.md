# Working on RGblox (instructions for AI agents and contributors)

This file is the single source of the repository's rules for both supported agents and for human contributors
(`CONTRIBUTING.md`): Claude Code reads it through `CLAUDE.md`, and Google Antigravity reads it directly as an always-on
workspace rule. Edit rules here, not in copies. `plugins/rgblox/rules/AGENTS.md` is plugin content shipped to users'
game projects, not guidance for working on this repository.

RGblox is a dual-provider plugin marketplace and plugin (`plugins/rgblox/`, supporting both Claude Code via
`.claude-plugin/` and Google Antigravity via `.antigravity-plugin/`) with its MCP server source (`packages/mcp-server/`).
Read `docs/adr/` before changing architecture and `docs/threat-model.md` before changing anything that touches
Studio, files or the network.

## Engineering philosophy: the smallest correct change

Build the simplest correct and safe solution that satisfies the actual requirement. Priorities, in order: correctness
and safety; simplicity; maintainability and clarity; extensibility only when a demonstrated requirement needs it. The
best change is the smallest one that correctly and safely meets the actual request and keeps everything that works
working. Every abstraction, dependency, file and layer is a maintenance cost; add one only with a concrete, current
reason.

Doing what was asked (at any model and any effort level):

- Deliver the whole request at the quality its words imply. "All", "every" and plural requests cover every item
  (every variant, preset or screen); finishing some and calling it done is a failure. Do not swap in an easier task or
  shrink the request.
- Small architecture is not small effort. Keep the machinery minimal by reusing the existing builders, presets,
  runtimes and tools, and put the effort into the result. For creative work (VFX, animation, GUI, sound, 3D), work as
  a senior specialist in that craft would. In VFX that means layering, timing, motion, colour hierarchy and
  readability; a recolour or one changed number is not an upgrade.
- With a smaller budget, read less widely, but never cut the requested deliverable, the tests or honesty about what
  is unverified. If part of the request cannot be done, name that part and the reason; never present a partial result
  as complete.
- Example, "upgrade all the mutation VFX so they look much cooler". Right: read `mutation-aura` and `AURA_VARIANTS`
  in `src/core/vfx.ts` and the `vfx` skill. Rework every variant through the existing emitters, timeline, palette and
  scalability, so each one has its own clear signature: a layered silhouette, motion and colour hierarchy. Keep names
  and the API, QA grade A and the phone budget, update focused tests, and report each variant and that its look still
  needs a Studio check. Wrong: a new aura framework, manager, tool or preset system; colour tweaks only; a few
  variants; calling the result "artist-level" before anyone has seen it in Studio.

Before changing code:

- Read the code you will touch and its tests. Search (`rg`) for an existing tool, builder, validator, runtime, schema,
  type, helper or event that already does the job. Never build a second implementation of something RGblox already
  has, under any name.
- Name the smallest scope that solves the request, and stay inside it.

While changing code:

- Choose in this order: (1) a targeted edit to existing code; (2) a small extension of an existing system; (3) a new
  module, only when 1 and 2 cannot work; (4) a new subsystem, only when the architecture demonstrably cannot support
  the requirement, and with an ADR.
- No abstraction without a demonstrated problem: no managers, registries, factories, service layers, generic
  frameworks, plugin systems, dependency injection or extra interfaces for a single use. Two similar copies are cheaper
  than the wrong abstraction; three real ones can justify a shared function.
- No speculative generality: no options, hooks, configuration or compatibility layers for hypothetical futures.
- Dependencies: first use existing code or a few lines of your own. The runtime-dependency and licence rules under
  "Code rules" are hard limits; a dev dependency needs the same justification.
- Prefer editing existing files to creating new ones. Never split, move, rename or reformat code to make it look
  cleaner, and leave unrelated directories alone.
- Keep public APIs, MCP tool names and schemas, preset and file formats, runtime behaviour and conventions backward
  compatible unless the request asks for a break.
- No drive-by refactoring: working code outside the task stays as it is. Put improvement ideas in the report.

Justification test: for any new dependency, subsystem, manager, framework, major abstraction or breaking change, answer
these in the PR or report. Is it required by the request? Does it already exist? Could an existing function be changed
instead? Does it solve a current problem, not a hypothetical one? Is its size proportionate? Is there a simpler correct
alternative? If a simpler solution is equally correct, use it.

Scope:

- A bug fix fixes the bug and adds a regression test. A feature builds that feature on existing systems. An
  optimisation first shows the bottleneck (a measurement or other evidence), then changes only that. An architecture
  change states its benefits and costs, proceeds in steps and keeps compatibility.
- Never widen a task silently. If it seems to need more than five production files or a new subsystem, explain why
  before doing it. Evidence decides, not file count: a larger change that the requirement demonstrably needs is
  allowed.
- Tests cover the requirement and its real edge cases. Do not add test frameworks or abstractions just for
  testability. Run the narrowest relevant tests first, then the full suite.
- Docs change only where behaviour, interfaces or usage change. Keep each rule in one place and link to it.

Stop and report:

- Done means: the request works, existing behaviour is intact, the relevant tests pass, the change is easy to follow
  and nothing unneeded was added. Stop there: no extra features, polish or optimisation that nobody asked for.
- Prefer the least invasive, deterministic implementation. Ask only when a wrong guess would be costly. Use a single
  agent unless the tasks are truly independent.
- Report what changed, what was tested (command and result), the assumptions you made and what is still unverified
  (see the ground rules on claims).

## Ground rules

- Repo artifacts are in English. Reports to the owner (RidTheWann) are in Indonesian.
- Never claim a capability status you did not earn. Update `docs/CAPABILITIES.md` when tests change what is proven.
  Studio-dependent behaviour stays `unverified` until `docs/VERIFY-ON-DESKTOP.md` results say otherwise.
- `docs/PROGRESS.md` is the completion checklist; tick items only with evidence.
- Decisions go into ADRs (context, options, decision, evidence, consequences), not into commit messages alone.
- Do not copy code from prior art (see `THIRD_PARTY_NOTICES.md`); reimplement ideas.
- RGblox is MIT. Bundled dependencies must be permissive (MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD): the build
  fails otherwise. A new bundled package needs its exact row in `THIRD_PARTY_NOTICES.md`.
- Git: small conventional commits on a feature branch; PRs into `main`. No force-push, no tags/releases without the
  owner's approval, no secrets.

## Build and test

```bash
cd packages/mcp-server
npm ci --ignore-scripts
npm run typecheck
npm test                 # needs lune on PATH for MockStudio tests; stylua/selene/luau-lsp/rojo enable the rest
bash ../../scripts/setup-blender.sh                       # optional: Blender 5.3.1 for the Blender tests (or set RGBLOX_BLENDER)
node scripts/icon-review.mjs <icons> --before <old copy>  # after changing icon pixels: look before and after (ADR-024)
node scripts/icon-goldens.mjs --write                     # then record the reviewed cells; never to silence the test
npm run build            # regenerate plugins/rgblox/dist and stamp the plugin version; commit both (CI checks drift)
node ../../scripts/check-plugin.mjs
node ../../scripts/gen-evals.mjs        # after editing evals/triggers.json
claude plugin validate --strict ../.. && claude plugin validate --strict ../../plugins/rgblox
claude plugin validate --strict --profile directory ../../plugins/rgblox   # the Claude plugin directory's pre-checks
agy plugin validate ../../plugins/rgblox
```

`npm run build` stamps `.claude-plugin/plugin.json`'s version with a hash of every file under `plugins/rgblox`
(ADR-017: Claude Code only updates installed copies when that version changes). Run it last after any change in that
folder, including skill text and the eval generators; CI fails while the stamp is stale.

CI installs the pinned toolchain from `packages/mcp-server/tools.lock.json` (sha256-checked) and sets
`RGBLOX_DEFINITIONS`. Locally, `node scripts/install-tools.mjs <dir>` (in `packages/mcp-server`) does the same on Linux x86_64.

## Code rules (server and hooks)

- TypeScript with erasable syntax only (Node runs the sources directly in tests): no enums, namespaces or parameter
  properties; import with `.ts` extensions.
- Runtime dependencies are bundled; keep them to `@modelcontextprotocol/sdk` and `zod`. Exact pins only.
- Luau payloads (`src/luau/payloads.ts`) are static code; data travels only as JSON in `longString(...)`. Any change
  to payload bodies must keep the guard's byte-identical check (`src/hooks/guard.ts`) and the Lune-backed tests green.
- Tools stay token-lean: one summary line plus compact JSON, paginated lists, <= 21 tools.
- Anything that writes to Studio or files: dry run by default, confirm token derived from the exact plan.
- No network calls except `verify/definitions.ts` (opt-in, pinned URL, sha256).

## Plugin rules

- Skills: `plugins/rgblox/skills/<kebab-name>/SKILL.md`, <= 500 lines, description <= 1,024 chars (Antigravity cap)
  and says when to use and when not to. Side-effect skills set `disable-model-invocation: true`. `allowed-tools`
  never pre-approves Studio writes.
- Every skill has >= 5 should-trigger and >= 5 should-not-trigger prompts in `evals/triggers.json` and an
  `outcome-<skill>` case. Luau code blocks in `references/*.md` must type-check (tested).
- Keep Claude Code and Antigravity plugin files in sync: `.claude-plugin/plugin.json`, `.mcp.json`,
  `hooks/hooks.json` alongside `.antigravity-plugin/plugin.json`, `mcp_config.json`, root `hooks.json`, and
  `rules/AGENTS.md` (< 24 KB). Agents use `disallowedTools` (not string `tools:`) so both loaders parse them.
- Plugin MCP tool names in Claude Code are `mcp__plugin_rgblox_rgblox__<tool>`; Roblox's are
  `mcp__plugin_roblox-studio_<os>__<tool>`. Antigravity uses `<plugin>_<server>_<tool>` / camelCase hook payloads
  handled by `normalizeHookInput` in `src/hooks/guard.ts`.
- No `CLAUDE.md` inside the plugin directory (not loaded); put instructions in skills or `rules/AGENTS.md`.
