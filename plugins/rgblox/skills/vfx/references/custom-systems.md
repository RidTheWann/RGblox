# Custom VFX systems

Pass `system` to override a preset (emitters, lights and timeline entries merge by `name`) or to build from scratch
(no `preset`, at least one emitter). Units are studs and seconds; scale and intensity multiply afterwards.

## Value formats

| Field | Format |
| --- | --- |
| Colors | `"#ff8800"`, a color name, `[r, g, b]` (0-255), or a palette token `"primary"`, `"secondary"`, `"accent"` |
| Gradient (`color`) | One color, or `[[time, color], ...]` with time 0..1 (Roblox allows at most 20 keys) |
| Curve (`size`, `transparency`, `squash`, `widthScale`) | One number, or `[[time, value, envelope?], ...]` |
| Ranges (`lifetime`, `speed`, `spread`, `rotation`, `rotSpeed`, `width`, `curve`) | `[min, max]` |
| `texture` | Built-in name (`spark`, `fire`, `ember`, `smoke`, `smoke-dense`, `flash`, `shockwave`, `implosion`, `glow`, `vortex`) or `rbxassetid://<id>` |
| `textures` (system) | `{ EmitterName: texture }` swaps one emitter's texture, for example a preset layer |

## Emitter types

- `particles` (default): spawn (`rate`, `burst`, `enabled`), shape (`shape`: point, box, sphere, cylinder, disc;
  `shapeStyle`, `shapeInOut`, `shapePartial`, `direction`, `offset`), init (`lifetime`, `speed`, `spread`, `size`,
  `transparency`, `color`, `rotation`, `rotSpeed`), update (`acceleration`, `drag`, `squash`, `lockedToPart`,
  `velocityInheritance`, `timeScale`, `windAffectsDrag`), render (`texture`, `lightEmission`, `lightInfluence`,
  `brightness`, `zOffset`, `orientation`, `flipbook: { layout, mode, fps, startRandom }`).
- `beam`: `from`/`to` offsets, `bend` (`forward` or `up`), `width`, `curve`, `segments`, `textureSpeed`,
  `textureLength`, `textureMode`, `faceCamera`. `followTarget: true` moves the end to `options.to` every frame.
  `faceCamera` defaults to `true`; keep it for arcs. With `faceCamera: false` Roblox lays the ribbon's width along
  the attachments' Y axis, which `bend` leaves normal to the arc, so a bent beam renders as a wall, not a crescent.
  `followTarget: true` on a point `particles` emitter (no shape) puts it on the same moving end, for impact sparks
  where a laser lands; give it the beam's `to` as its `offset`.
- `trail`: `from`/`to` offsets (the two edges), `trailLifetime`, `minLength`, `widthScale`, `color`, `transparency`.
- `shell`: a non-colliding mesh-like Part welded to the root (`shellShape`: Ball, Cylinder, Block; `material`:
  ForceField, Neon, Glass, SmoothPlastic; `shellSize`) for shields, domes and pulses.

Lights: `{ name, type: "point" | "spot", color, brightness, range, angle, offset }`. Keep `brightness: 0` and use a
`flash` event for one-shot pops.

## Timeline events

All events have `t` (seconds from play), optional `every` (repeat period, for loops) and `minQuality` (skip on lower
tiers, good for shake).

| Type | Fields | Effect |
| --- | --- | --- |
| `burst` | `target`, `count` (defaults to the emitter `burst`) | `Emit(count)` scaled by quality |
| `enable`, `disable` | `target` | Toggle an emitter, beam, trail or light |
| `tween` | `target`, `prop`, `to`, `duration`, `easing`, `direction` | Tween a numeric property (Brightness, Width1, Range...) |
| `flash` | `target` (light), `brightness`, `duration` | Spike then fade a light |
| `shake` | `magnitude`, `duration`, `frequency` | Camera shake near the effect (players can turn it off) |
| `highlight` | `color`, `duration` | Fading Highlight on the target model |
| `sound` | `soundId`, `volume` | One-shot Sound at the effect (ids the user owns) |
| `jitter` | `target` (beam), `amount`, `duration`, `frequency` | Random beam curvature (lightning) |
| `flicker` | `target` (light), `amount` | Random brightness change; pair with `every` |

## Example: a charged ground slam

```json
{
  "name": "ChargedSlam",
  "palette": { "primary": "#7fd4ff", "secondary": "#2a5cff", "accent": "#ffffff" },
  "duration": 1.2,
  "emitters": [
    { "name": "Core", "burst": 1, "rate": 0, "lifetime": [0.12, 0.12], "speed": [0, 0], "size": [[0, 4], [1, 9]], "transparency": [[0, 0], [1, 1]], "color": "accent", "texture": "flash", "lightEmission": 1, "lightInfluence": 0 },
    { "name": "Ring", "burst": 1, "rate": 0, "lifetime": [0.5, 0.5], "speed": [0, 0], "size": [[0, 1], [1, 14]], "transparency": [[0, 0.1], [1, 1]], "color": "primary", "texture": "shockwave", "orientation": "VelocityPerpendicular", "lightEmission": 1 },
    { "name": "Sparks", "burst": 24, "rate": 0, "shape": "disc", "lifetime": [0.3, 0.6], "speed": [20, 34], "spread": [10, 180], "size": [[0, 0.4], [1, 0]], "color": [[0, "accent"], [1, "primary"]], "texture": "spark", "orientation": "VelocityParallel", "drag": 4, "lightEmission": 1 },
    { "name": "Dust", "burst": 12, "rate": 0, "shape": "disc", "lifetime": [0.8, 1.1], "speed": [6, 10], "spread": [5, 180], "size": [[0, 2], [1, 5]], "transparency": [[0, 0.4], [1, 1]], "color": "#c8c8d0", "texture": "smoke", "lightEmission": 0, "lightInfluence": 1, "drag": 3 }
  ],
  "lights": [{ "name": "Pop", "color": "primary", "brightness": 0, "range": 16 }],
  "timeline": [
    { "t": 0, "type": "burst", "target": "Core" },
    { "t": 0, "type": "burst", "target": "Ring" },
    { "t": 0, "type": "burst", "target": "Sparks" },
    { "t": 0.03, "type": "burst", "target": "Dust" },
    { "t": 0, "type": "flash", "target": "Pop", "brightness": 4, "duration": 0.25 },
    { "t": 0, "type": "shake", "magnitude": 0.4, "duration": 0.25, "frequency": 20, "minQuality": "medium" }
  ]
}
```

## Example: recolor and slow a preset

`preset: "campfire"` with `system`:

```json
{
  "palette": { "primary": "#6dff8a", "secondary": "#00a86b", "accent": "#e8ffe8" },
  "lights": [{ "name": "Fire", "range": 14 }],
  "scalability": { "low": 0.4 }
}
```

Unknown emitter or light names are added as new layers, so check the preset's names with a dry run first (QA flags
`timeline-unknown-target` when a timeline event names a layer that does not exist).
