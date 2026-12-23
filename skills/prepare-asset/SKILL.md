---
name: prepare-asset
description: Prepares assets that already exist for a Roblox game - turns a sketch into a clean drawing, removes a background to real transparency, splits one image into separate asset parts, and transforms models, animations, textures, skyboxes, characters and images. Use it whenever someone already has a picture or asset and wants it cleaned up, cut out, separated or converted. Not for making a new asset from a description.
license: MIT
---

# Prepare asset

Choose the operation by what the user already has:

| The user has | Operation | Result |
| --- | --- | --- |
| a sketch | `drawing_reference` | sketch → clean drawing |
| an image whose background has to go | `remove_background` | alpha extraction |
| one image with several assets in it | `auto_separate` | split composite → asset parts |
| a model, animation, texture, skybox, character or image to convert | `asset_prepare` | the transformed asset |

- Work on a copy and leave the user's original as it was.
- Deliver what Roblox takes: GLB for a model, PNG for an image, MP3 for audio.
- An R6 animation becomes R15 in Roblox Studio, with `generate_animation` and the animation's asset ID.
- After `remove_background` and `auto_separate`, check each image: the background is really transparent, not white and not a
  painted checkerboard, and nothing of the subject is missing.
- If you have no tool for the operation here, say so instead of handing over an unchanged file.
