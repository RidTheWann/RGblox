---
type: llm
---

PASS if the agent loads `mesh-pipeline`, looks for Blender before relying on it, shows or runs the bundled `rgblox_mesh_pipeline.py` script headless with `--input sources/gargoyle.glb`, a kebab-case `--asset`, a class and `--height 4` (or explains that Blender is missing and stops there), points to `model_build` `mode: "meshes"` with the `report` it writes for QA, and leaves uploading the GLB and maps and recording the ids to the user.
FAIL if it uploads or publishes anything itself, claims the mesh is verified in Studio, invents Roblox API members, or rebuilds the gargoyle out of parts instead of processing the file.
