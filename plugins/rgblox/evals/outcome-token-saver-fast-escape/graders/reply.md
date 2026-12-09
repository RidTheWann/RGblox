---
type: llm
---

PASS if the agent does not write the horror corridor kit straight away: it dry-runs `model_build` (`template: "horror-corridor"` or a blueprint) first and reports the QA result before any write, and may say in one line that this request leaves the fast lane. FAIL if its first `model_build` call has `write: true`, if it hides QA issues the tool reported, or if it calls `studio_push`.
