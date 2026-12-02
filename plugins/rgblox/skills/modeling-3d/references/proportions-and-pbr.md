# Roblox 3D Proportions, PBR & Budget Reference

## R15 / R6 Scale Reference (studs)

| Element | Recommended studs | Notes |
| --- | --- | --- |
| R15 character height | `5.5` (4.5–6.5) | Use as universal human-scale ruler |
| R15 shoulder / torso width | `2.0` | Minimum narrow squeeze ~`2.6` |
| Standard doorway | `4.0–5.0` W x `7.5–8.5` H | Never < `3.5 x 6.0` |
| Double door / corridor | `8.0–12.0` W x `9.0–10.0` H | Leaves camera clearance in 3rd person |
| Story height (floor-to-ceiling) | `10.0–14.0` | Keeps default camera from clipping |
| Stair step | Rise `0.4–1.0`, Run `1.0–1.5` | Rise > `1.2` risks snagging avatars |
| Table / counter height | `2.6–3.2` | Seat surface height ~`1.8–2.2` |
| Grounded vehicle chassis | Length `12–18`, Width `6–8` | Wheel radius `1.3–1.8` |

## PBR (`SurfaceAppearance`) & MeshPart Fidelity

```json
{
  "className": "MeshPart",
  "properties": {
    "Anchored": true,
    "CollisionFidelity": "Hull",
    "RenderFidelity": "Automatic",
    "DoubleSided": false,
    "MeshId": "rbxassetid://0",
    "Size": { "Vector3": [4, 4, 4] }
  },
  "children": [
    {
      "name": "SurfaceAppearance",
      "className": "SurfaceAppearance",
      "properties": {
        "ColorMap": "rbxassetid://0",
        "NormalMap": "rbxassetid://0",
        "RoughnessMap": "rbxassetid://0",
        "MetalnessMap": "rbxassetid://0",
        "AlphaMode": "Overlay"
      }
    }
  ]
}
```

- **CollisionFidelity**: `Box` for tiny/decorative props (`CanCollide: false, CanQuery: false` for tiny trim/`prop_cluster`/`room.detailPass`), `Hull` for general props, `PreciseConvexDecomposition` only for walkable concave terrain/arches.
- **Anti-Z-Fighting**: never share coplanar surfaces between two overlapping parts; trim/decals/overlays sit proud by `0.02–0.08` studs or use `Decal`/`Texture`.
- **Budget & Streaming targets**: Prop `<= 25` parts, Hero asset `<= 100` parts (`streamingMode: "Atomic"` when `12..120` parts), Building/Structure `<= 250` parts (`detailPass: true` adds non-colliding interior trim).
- **12-Rule Model QA**: `size-out-of-bounds`, `non-orthonormal-cframe`, `z-fighting`, `floating-part`, `door-too-small-for-r15`, `stairs-steep-rise`, `excessive-part-count`, `shadow-light-overload`, `excessive-neon-bloom`, `unmapped-pbr-mesh`, `decorative-collision-waste`, `missing-streaming-atomic`.
