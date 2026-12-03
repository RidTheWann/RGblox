---
type: llm
---

PASS if the agent loads `vfx` (or calls `vfx_build`) with `hit-spark` and `mutation-aura` variant `mythic` (as a bundle or two dry runs), reports the QA grades and particle estimates, and explains playing them on the client through `VfxPlayer.play` with quality tiers or scalability for phones.
FAIL if it writes files without being asked, calls `studio_push`, builds the effects as hand-written ParticleEmitter scripts instead of `vfx_build`, or tells the server to spawn cosmetic particles for every hit.
