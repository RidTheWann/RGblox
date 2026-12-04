# AAA World Building, Sightlines & Procedural Terrain (`world_build`)

Call `world_build` with `mode: "presets"` for available biomes and lighting moods, or `mode: "build"` with `biome` / custom `zones` to compile modular `.model.json` / `--!strict` Luau zones + `Workspace.Terrain` Luau generator + `LightingRig` + 8-rule World QA.

## Sightlines & Composition Rules

1. **10–30 Second Sightline Rule**: from the `SpawnLocation`, the player must immediately see a **Hero Landmark** (`>= 22` studs tall, or `missing-landmark` warns; elevated/lit/silhouetted) along a clear unobstructed corridor within 10–30 seconds of walking.
2. **Spawn Clearance Buffer**: keep non-ground obstacles `>= 10` studs away from any `SpawnLocation` pad; the `spawn-clutter` World QA check flags any within `6` studs.
3. **Zone Separation**: place distinct functional zones (`spawn`, `landmark`, `midground`, `path`, `prop`) with non-intersecting AABB footprints (`zone-overlap` QA check).
4. **Foreground -> Midground -> Hero Layering**: frame players with low collisionless foreground clutter (`prop_cluster`, boulders, fences), guide paths with `catenary` festoons or light fixtures, and anchor identity with a tall centerpiece landmark.

## 6 Built-in Biome Kits

| Biome | Default Lighting | Style | Key Elements |
| --- | --- | --- | --- |
| `tropical-island` | `golden-hour` | `cozy` | Coastal spawn dock, cove cabin, lighthouse landmark, granite boulders, palm trees, `island` terrain |
| `cyber-city-hub` | `cyberpunk-night` | `cyberpunk` | Plaza spawn, twin neon skyscrapers, `catenary` cables, rooftop holographic signs, `hills` terrain |
| `japanese-sanctuary` | `cozy-dusk` | `anime` | Torii gate entry, tiered shrine pagoda landmark, lantern avenue, sakura groves, `hills` terrain |
| `haunted-manor-grounds` | `horror-fog` | `horror` | Iron-gate spawn, gothic manor focal structure, dead pines, eerie cemetery fences, `hills` terrain |
| `tactical-arena` | `stylized-day` | `tactical` | Mirrored team spawns, central sniper tower landmark, ballistic bunker cover, `plaza` terrain |
| `fashion-plaza` | `glam-pastel` | `glam` | Ribbon-arch spawn, illuminated runway stage, VIP pillars & neon catenary, `plaza` terrain |

## Procedural `Workspace.Terrain` Generator (`emit_terrain`)

`world_build` generates `--!strict` Luau scripts using `math.noise` heightfields, center spawn flattening (keeps playable spawn flat), coastal sand/rock material blending, shoreline `Enum.Material.Water` tuning (`WaterColor`, `WaterTransparency`, `WaterWaveSize`, `WaterWaveSpeed`, `Decoration`), and `task.wait()` chunking every 160 columns so Studio never freezes.

## Streaming & Performance Guardrails

- Set `ModelStreamingMode: "Atomic"` on zoned `Model` buildings/props (`12..120` parts) so streamed structures appear whole rather than piecemeal (`missing-streaming-mode` check).
- Keep total shadow-casting lights (`Shadows: true`) at `<= 10` across the world (`shadow-light-overload` check).
- Keep manual blockout part counts at `1200` or fewer per world (`excessive-world-parts` check); offload large landmasses to `Workspace.Terrain` and repetitive props to `MeshPart`.

## Example `world_build` Custom Zone Blueprint

```json
{
  "biome": "japanese-sanctuary",
  "lighting": "cozy-dusk",
  "format": "auto",
  "emit_terrain": true,
  "emit_lighting_script": true,
  "world": {
    "name": "KyotoPlaza",
    "size": 180,
    "seed": 404
  }
}
```
