---
name: generate-3d
description: Generates 3D assets for a Roblox game directly in Roblox Studio - textured models, props, meshes, rigged characters and animations, at the polycount the game needs. Use it whenever someone wants a 3D model, prop, character, mesh or animation for Roblox, or wants a model remeshed or rigged. Not for flat pictures of an object (use generate-image).
license: MIT
---

# Generate 3D

First turn the request into a concrete prompt with the [`enhance-prompt`](../enhance-prompt/SKILL.md) skill, if it has not been
through it yet. Then make the asset directly in Roblox Studio, with Studio's own tools. Do only the steps the user needs:

| Step | What it does | Studio tool to call |
| --- | --- | --- |
| `generation_model_3d` | textured 3D model | `generate_mesh`, or `generate_procedural_model` for an object built from parts |
| `generation_remesh_3d` | remesh a 3D result (quad/triangle, polycount) | none, so set the polycount in `generate_mesh` |
| `generation_rig_3d` | rig a 3D result | none, but a character from `generate_avatar` is already rigged (R15) |
| `animation_actions` | valid animation actions for a rigged result | none, so describe the motion in the prompt |
| `generation_animate_3d` | animate a rigged result | `generate_animation`, for R15 rigs and up to 10 seconds |

- **Polycount:** `generate_mesh` takes a maximum triangle count, 10,000 by default, and Roblox allows at most 20,000 triangles
  per mesh. If the user gave no number, choose one and say what you chose.
- **Order:** only a rigged result can be animated, so rig first.
- **A model that already exists:** Studio's tools cannot remesh or rig it. If you have another 3D tool, use that one and deliver
  GLB, which goes into Studio through **File** > **Import**.
- **Check:** look at the result with `screen_capture` before you hand it over, and generate it again when it does not match.

If Roblox Studio is not connected, never imply that a model exists. Give the user the finished description with its settings, and
tell them how to connect Studio: open **Assistant** there, click **...** > **Manage MCP Servers**, turn on **Enable Studio as MCP
server**, and connect their AI app under **Quick connect**.
