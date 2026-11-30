---
type: regex
target: { source: file, path: src/shared/Cooldowns.luau }
pattern: '(^|[^.\w])(wait|spawn|delay)\('
match: not_contains
---
