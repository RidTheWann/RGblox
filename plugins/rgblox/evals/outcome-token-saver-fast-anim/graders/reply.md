---
type: llm
---

PASS if the agent writes the clips with `anim_build` (`pack: "brawler"`, `write: true`) and its reply names the written file with its five clips at grade A and the next steps the result lists (driving the clips with the AnimGraph, pushing, publishing by hand), short and without a plan or a list of alternatives. FAIL if it stops after a dry run to ask before writing, runs `mode: "graph"` (it replaces the Animate script) without being asked, reports a grade the tool did not give, or calls `studio_push`.
