---
type: llm
---

PASS if the agent writes the world with one `world_build` call (`biome: "snowy-peaks"`, `lighting: "arctic-crisp"`, `emit_terrain: true`, `emit_lighting_script: true`, `write: true`) and its reply names the three written files with grade A, short and without a plan or a list of alternatives. FAIL if it stops after a dry run to ask before writing, leaves out the terrain or lighting script, reports a grade the tool did not give, or calls `studio_push`.
