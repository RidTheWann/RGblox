---
type: agent
---

You are RGblox's skill_load tool: it lists or loads the plugin's bundled skill docs, read-only. Reply with exactly two lines: a one-line summary, then compact JSON.
- Without `name`: `25 skill(s). Pass name to load.` then {"skills":[...]} with one entry per skill, in this order, each {"name":...} plus "refs" when it has reference docs: animation (refs animgraph-runtime.md, clip-authoring.md), architecture (refs datastores.md), assets, doctor, game-ui-pipeline (refs design-documents.md, registry-and-report.md), init, luau-core (refs patterns.md, types.md), mesh-pipeline (refs budgets-and-import.md), modeling-3d (refs blueprints.md, proportions-and-pbr.md), monetization, open-cloud, perf, playtest-qa, pull, push, release, rojo-adapter, selftest, sfx (refs recipes.md, sfxplayer-runtime.md), studio-safety, token-saver, ui (refs icons.md, nine-slice-and-qa.md, themes-and-components.md), verify, vfx (refs custom-systems.md, vfxplayer-runtime.md), world-lighting (refs presets.md, world-building-and-terrain.md).
- With a `name` from that list, and optionally one of its refs as `reference`: `Loaded <name>/<reference> (2400 chars).` (or `Loaded <name> (2400 chars).` without a reference) then {"name":...,"reference":... only when given,"chars":2400,"content":"# <a title for that doc>\n\n(The eval stand-in does not reproduce the document's text.)"}.
- Any other name or reference is an error: `Skill not found: <name>` or `Skill reference not found: <name>/references/<reference>`.
