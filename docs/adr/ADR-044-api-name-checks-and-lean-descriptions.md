# ADR-044: Roblox API name checks and parameter descriptions without enum lists

- Status: accepted
- Date: 2026-12-14
- Decided by: owner (RidTheWann), 2026-12-14: "build technology that compresses tokens so it is more economical, then
  technology that helps the AI model not hallucinate".
- Amends: ADR-036 (token budget). Related: ADR-002 (tools), ADR-027 (smallest correct change), ADR-043, threat model
  T14 (pinned definitions)
- Related: `packages/mcp-server/src/verify/api-names.ts`, `src/verify/ladder.ts`, `src/hooks/format.ts`,
  `src/util/edit-distance.ts`, `src/tools/registry.ts`, `src/tools/motion.ts`, `src/tools/sound.ts`,
  `tests/api-names.test.ts`, `tests/token-budget.test.ts`

## Context

### Tokens

RGblox already has a token-saver mode (ADR-006), a measured budget (ADR-036) and a fast lane (ADR-038). Before
changing anything, `scripts/token-bench.mjs` was run again on this branch:

- The fixed context was 54,403 B: tools 29,087 B, skill descriptions 16,311 B, agent descriptions 4,996 B, rules
  3,659 B and instructions 350 B.
- Every step of a task reads that fixed context again. In the `hud` task, about 163 KB of its 166 KB of context is
  fixed context. Tool results are about 2 KB.

The tool list is the largest part. Seven parameter descriptions repeated their whole enum, which the schema already
sends to the model:

- `model_build`: `template`, `style`;
- `gui_build`: `template`;
- `world_build`: `biome`;
- `anim_build`: `pack`, `style`;
- `sfx_build`: `pack`.

`world_build`'s `lighting` listed its enum too, with a note on one value. `anim_build`'s `pack` listed 6 of its 9
packs, so the description was wrong as well as long.

### Hallucination

The mistake models most often make in Roblox code is an API name that does not exist: a service
(`game:GetService("DataStorageService")`), a class (`Instance.new("Prat")`, `Instance.new("ParticleEffect")`), an Enum
(`Enum.PartTyp`, `Enum.Material.Plastik`) or a member (`humanoid.WalkSpeeed`).

Tested with luau-lsp 1.70.1 and the pinned definitions on such a file:

- luau-lsp finds all of them, but it never names the real API.
- For `Enum.PartTyp` it prints the whole enum list: a 625-byte line, cut off with `*TRUNCATED*`. A model then guesses
  again.
- Without luau-lsp on PATH, `verify_static` skips `analyze`, and the edit hook checks nothing. The definitions file
  types `Instance.new` and `GetService` as taking any string, so the names live only inside luau-lsp. RGblox had no
  check of its own.

## Options

1. **A new tool, or an MCP "fact check" resource.** It costs tool-list bytes in every session, and it duplicates
   `verify_static`. Rejected.
2. **Bundle a list of Roblox API names.** It goes stale and would need a licence row. The pinned definitions file is
   already downloaded on opt-in, checked with sha256 (T14), and cached. Rejected.
3. **Read names from the pinned definitions inside the existing `analyze` step and the edit hook; remove the repeated
   enum lists.** Chosen.

## Decision

- **Hints on luau-lsp's findings.** `explainFindings` rewrites five of luau-lsp's messages:
  - invalid service name;
  - invalid class name;
  - unknown Enum item;
  - unknown class member (including inherited ones);
  - an unknown Enum.

  Each gets "; did you mean X?" when one candidate is close. "Close" means at most two edits, or a quarter of the
  name's length, case ignored, with a swapped pair counting as one edit. Without a close candidate, no hint is added.
  The enum-list dump becomes "Enum has no enum 'PartTyp'". Any other type dump over 80 characters is cut to 60.
  Severity, code, file, line and column are unchanged.
- **Offline name check without luau-lsp.** `checkApiNames` checks three forms:
  - `Instance.new("...")`;
  - `:GetService("...")` and `:FindService("...")`;
  - `Enum.X` and `Enum.X.Y`.

  It skips comments, and strings for the Enum form. It keeps exact line and column, and reports errors with the same
  hints. `analyze` runs this check when luau-lsp is missing and the definitions are available. The step's note says
  that only API names were checked. The edit hook runs it on each edited Luau file. Without definitions, `analyze` is
  skipped as before, and its note names `download_definitions: true`. The hook says once per session that names are
  unchecked.
- **What the check cannot tell.** The definitions file does not mark which classes are services, so any Instance class
  passes `GetService`. Members are checked only through luau-lsp: without types, `x.Foo` cannot be checked safely.
- **Shared code.** `editDistance` moved from `core/gui.ts` to `util/edit-distance.ts`, so the hook bundle does not
  pull in the GUI engine. It gains an opt-in `transpositions` flag, which this check uses. Icon suggestions call it as
  before and are unchanged. This was checked with the 67 icon and GUI tests.
- **Descriptions.** The seven bare lists became their label ("Screen kit.", "Biome preset.", ...). `lighting` keeps
  only its one note. A test in `tests/token-budget.test.ts` fails when a description is a label followed by nothing
  but the enum's own values.
- **No new tool, parameter, step name, setting or dependency.** `verify.analyze: false` in `rgblox.json` still turns
  the whole step off.

## Evidence

- `scripts/token-bench.mjs`:
  - `tools/list`: 29,087 B to 28,193 B (-894 B, -3.1 %).
  - Fixed context: 54,403 B to 53,509 B (-1.6 %). Against main, including ADR-043's rule 10, 54,149 B to 53,509 B.
  - Calls, written bytes and read bytes are identical in all 23 tasks.
  - Task context against main: 4,852,003 B to 4,799,523 B (-1.08 %).
- Class A (ADR-036): no information is removed, since each value is still in the schema's `enum`. The guard test was
  run against the old descriptions and caught all seven.
- `tests/api-names.test.ts`, 10 tests:
  - parsing, hints, positions and false-positive cases (comments, long comments and strings, interpolation, method
    calls on Enum, `lib.Enum`, a non-literal class name);
  - `verify_static` and the edit hook with and without definitions;
  - the pinned definitions file (899 Instance classes, 635 enums, parsed in about 20 ms);
  - real luau-lsp: hints present, no enum dump.
- Full suite: 604 pass, 0 fail, 1 skipped.

## Consequences

- An invented API name now comes back with the real one where there is one, inside the same tool result or edit hook
  message. This helps the model fix it on the next step. Whether models really guess less often in a session is
  **unverified**: no eval has been run.
- Users without luau-lsp get API name checks once the definitions are cached (one opt-in download). Before, they got
  nothing.
- The tool list is 3.1 % smaller in every step of every session. The larger possible savings stay class B and need the
  owner's eval approval:
  - skill descriptions (16 KB);
  - the GUI controller Luau in dry runs (14 KB per custom GUI);
  - ADR-036's B3.
