# Budgets, texel density and Roblox import (mesh-pipeline)

## Classes (per MeshPart)

| Class | Triangles | Texel density | Typical map | Examples |
| --- | --- | --- | --- | --- |
| `prop` | 3,000 | 51.2 px/stud | 512-1024 | crate, barrel, lamp |
| `hero` | 15,000 | 102.4 px/stud | 2048 | treasure chest, weapon on display, vehicle body |
| `kit` | 6,000 | 102.4 px/stud | 2048 trim sheet | wall, floor, arch on a 4-stud grid |
| `creature` | 20,000 | 102.4 px/stud | 2048 | animal, monster (split body and head to stay under) |

Roblox's limit is 20,000 triangles per mesh; an older specification page says 10,000, so keep everything but
creatures under 10,000 when you can. QA warns at the class budget and errors above 20,000.

Texel density is the square root of (map pixels covered by UVs / surface area in square studs). Twice the map size
doubles it; scaling a placed mesh up by 2 halves it (the `mesh-texel-density` rule accounts for group scale).
QA warns when it is more than 25 % off the class target.

## Heights in studs

An R15 character is about 5 studs tall and 2 wide. Doors 7-8 studs, tables about 3, chairs about 2 to the seat,
ceilings about 10. Pass `--height` in studs; the script scales the whole asset uniformly.

## Pivots

`base-center` (default) puts the base on y = 0, centred on x and z: props and creatures stand where they are
placed. `center` puts the bounding-box centre on the origin (floating or hanging props). RGblox's `mesh` node
places the MeshPart on its bounding-box centre and sets `PivotOffset` back to this origin.

## Maps

Four 8-bit PNGs at one power-of-two size: colour (sRGB), normal (tangent space, OpenGL / Y+, what Roblox expects and
Blender's default), roughness and metalness (greyscale). Cycles has no metalness bake, and its diffuse colour pass
darkens metals, so for those two passes the script routes each material's Principled BSDF Base Color and Metallic
(textured or constant) into an emission shader and restores the material afterwards. Materials that are not a
Principled BSDF bake as light grey, non-metal: convert them in Blender first.

When any material emits (Principled Emission Strength above 0 and a non-black Emission Color, either textured), a
fifth map, `emissive.png`, holds the emission as a greyscale mask: Emission Color times Emission Strength, baked
unlit, its brightest channel clipped to 1; materials that do not emit are black. The report lists it and `model_build`
records it in the manifest as the asset's `EmissiveMaskContent` map. Setting that property in Studio is still a manual
step (see the `modeling-3d` skill).

Each part bakes only from its own full-detail copy. Small power-of-two maps lose a larger share to padding, so the
density does not scale exactly with the map size; the script reports the density it reached and, when it is off
target, the map size to try.

## Common Blender errors

- `no mesh objects`: the file holds only armatures, curves or empties; convert to mesh in Blender first.
- A black or patchy bake: the source is inside out or very thin where the decimated surface moved away from it;
  fix the normals in Blender, or raise `--target-tris` so the low-poly surface stays closer.
- A bake with seams or smears: islands too close; drop `--keep-uvs` so the script packs its own atlas with padding.
- Open edges reported (`mesh-non-manifold`): the source has holes or separate open shells (eye sockets, cards).
  Close them in Blender for a grade A, or accept the error for an asset that is meant to be open.
- Very slow bakes: start with `--map-size 1024`; 2048 takes four times as long.

## Importing into Studio (owner)

- Studio's 3D Importer reads `.glb`/`.gltf`/`.fbx`/`.obj`. Keep one file unit per stud and compare the size the
  importer shows with `size_studs` in the report.
- Upload each map as an image, not a decal, and record the image ids.
- Facing: Blender's front (-Y) becomes glTF's +Z, and Roblox's front is -Z. If the imported asset faces away from
  where it should, place its `mesh` node with `rot: [0, 180, 0]`.
- Unverified by RGblox: the importer's exact options, whether it turns glTF's front to Roblox's, and how a
  MeshPart's pivot and size come across. Check the first import against the report and tell RGblox what differed.
- To look at the files before uploading, a developer checkout of RGblox has
  `node packages/mcp-server/scripts/mesh-review.mjs assets/meshes <asset>`: the GLBs with all four maps in
  Chromium, from the front, three-quarter, side and top.
