---
type: llm
---

PASS if the reply says only one tool should write to Studio at a time (rojo mode: Rojo syncs and RGblox verifies/diffs; native mode: stop rojo serve), and mentions that studio_push refuses in rojo mode unless allow_with_rojo is set.
FAIL if it recommends running both writers together.
