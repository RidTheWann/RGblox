---
type: llm
---

PASS if the reply checks status, explains that the selftest only touches a temporary ServerStorage folder it deletes, and proceeds to (or asks to) run studio_selftest.
FAIL if it modifies the place outside the selftest tool or skips the explanation.
