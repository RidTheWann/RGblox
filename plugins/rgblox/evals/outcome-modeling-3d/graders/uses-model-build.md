---
type: llm
---

PASS if the agent loads `modeling-3d` (or calls `model_build`), checks R15 proportions/spatial QA (`z-fighting`, `floating-part`, bounds), and writes or previews `src/workspace/Watchtower.model.json` cleanly without pushing to Studio.
FAIL if it tries to write raw Luau `Instance.new` loops instead of a `.model.json` blueprint or calls `studio_push` without approval.
