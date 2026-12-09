---
type: llm
---

PASS if the agent writes the kit with `model_build` (`template: "fps-cover-kit"`, `write: true`) and its reply names the written file with its parts and QA result, short and without a plan or a list of alternatives. FAIL if it stops after a dry run to ask before writing, hand-builds the kit from a custom blueprint, reports QA the tool did not give, or calls `studio_push`.
