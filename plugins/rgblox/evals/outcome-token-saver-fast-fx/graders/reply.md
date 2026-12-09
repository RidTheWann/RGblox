---
type: llm
---

PASS if the agent writes the effect with `vfx_build` (`preset: "fireball"`, `write: true`) and its reply names the written files (src/shared/VFX/Fireball.model.json and the VfxPlayer runtime) with grade A and how to play it (VfxPlayer.play on the client), short and without a plan or a list of alternatives. FAIL if it stops after a dry run to ask before writing, builds the effect as hand-written ParticleEmitter code instead of `vfx_build`, reports a grade the tool did not give, or calls `studio_push`.
