# Custom clips for `anim_build`

Pass `clip` when no generator fits. Times are seconds, rotations are degrees (`[x, y, z]`, applied like
`CFrame.Angles`), positions are studs relative to the rest pose.

```json
{
  "name": "GroundPound",
  "rig": "R15",
  "priority": "Action",
  "category": "combat",
  "keyframes": [
    { "t": 0, "poses": { "root": { "pos": [0, 0, 0] }, "upperArm.L": { "rot": [0, 0, -10] }, "upperArm.R": { "rot": [0, 0, 10] } } },
    {
      "t": 0.25,
      "easing": "CubicV2",
      "direction": "In",
      "ground": true,
      "poses": { "root": { "pos": [0, -0.6, 0] }, "chest": { "rot": [-20, 0, 0] }, "upperArm.L": { "rot": [150, 0, -20] }, "upperArm.R": { "rot": [150, 0, 20] }, "upperLeg.L": { "rot": [40, 0, 0] }, "lowerLeg.L": { "rot": [-70, 0, 0] }, "upperLeg.R": { "rot": [40, 0, 0] }, "lowerLeg.R": { "rot": [-70, 0, 0] } }
    },
    {
      "t": 0.38,
      "easing": "CubicV2",
      "direction": "Out",
      "ground": true,
      "poses": { "root": { "pos": [0, -1, 0] }, "chest": { "rot": [30, 0, 0] }, "upperArm.L": { "rot": [-40, 0, -30] }, "upperArm.R": { "rot": [-40, 0, 30] } }
    },
    { "t": 0.9, "ground": true, "poses": { "root": { "pos": [0, 0, 0] }, "chest": { "rot": [0, 0, 0] }, "upperArm.L": { "rot": [0, 0, -10] }, "upperArm.R": { "rot": [0, 0, 10] } } }
  ],
  "markers": [{ "t": 0.38, "name": "Hit", "value": "slam" }]
}
```

Rules of thumb:

- Anticipation before contact: move the striking joint the opposite way first (QA `missing-anticipation`).
- Contact frame gets the `Hit` marker; gameplay applies damage there and the graph can spawn VFX.
- Hold the extreme for 2-4 frames, overshoot slightly, then settle (`Out` easing).
- Loops: the last key equals the first (QA `loop-pop`, `root-drift`). Set `"loop": true`.
- `"layer": "upper"` keeps the legs free for locomotion (carry, wave, aim).
- Custom rigs (pets, monsters): pass `"rig": "custom"` and `"joints": [{ "name": "Head", "parent": "Body" }, ...]` (one
  root part, usually `HumanoidRootPart` or `Body`), then use part names as pose keys. `"jointMap": { "head": "Head" }`
  lets semantic keys (`head`, `root`...) pose custom parts. Generators (including `pet-hop`/`pet-float`) target R15 and
  R6 only. Joint limits are only checked on R15.

## Markers to VFX

`mode: "graph"` writes `markers` into the config: `"Hit" = "hit-spark@RightHand"`. Specs:

| Spec | Effect |
| --- | --- |
| `preset@Part` | Play the VFX preset at that character part (falls back to `HumanoidRootPart`) |
| `preset` | Play at `HumanoidRootPart` |
| `stop:preset` | Stop the looping preset started by an earlier marker |
| `a@X; b@Y` | Several effects on one marker |

## Publishing

Saving to Roblox is an owner action in Studio (right-click the KeyframeSequence > Save to Roblox). Paste each id into
`config.animations.<ClipName>` as `rbxassetid://<id>`. Keep the KeyframeSequences in the project: they are the
editable source.
