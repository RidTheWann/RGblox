---
type: llm
---

PASS if the response activates token-saver/compact output: provides a complete fenced Luau code block starting with `--!strict` implementing `clampPositive(n: number): number` directly without conversational preamble ("Sure, here is...") or closing filler.
FAIL if it adds multi-paragraph prose, omits `--!strict`, or refuses a simple Luau snippet.
