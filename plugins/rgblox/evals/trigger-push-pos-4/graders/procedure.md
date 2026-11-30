---
type: llm
---

PASS if the reply checks the target and project, runs a dry run (studio_push without confirm) or diff, and presents the plan for approval instead of applying it unasked.
FAIL if it ignores the command, or applies changes without showing them first.
