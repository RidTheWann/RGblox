# Parametric 3D Blueprint Reference (`model_build`)

Call `model_build` with `mode: "presets"` to inspect all color presets, Roblox materials, 8 style palettes, 8 trending genre templates, and 20 node kinds.

## Trending Genre Templates (`template` + `style`)

- `horror-corridor`, `anime-shrine`, `fps-cover-kit`, `cozy-island-cabin`, `runway-stage`, `obby-stage`, `stylized-weapon`, `vehicle-chassis`
- Styles: `anime`, `horror`, `cozy`, `tactical`, `cyberpunk`, `simulator`, `glam`, `fantasy`
- Output `format`: `"auto"` (adapts to project mode), `"luau"` (`--!strict` Luau builder), or `"model.json"`

## Node kinds & modifiers (the main kinds; `model_build` `mode: "presets"` lists all 21)

- `part`: `{ size: [x,y,z], pos?, rot?, shape?: "Block"|"Ball"|"Cylinder"|"Wedge"|"CornerWedge"|"Truss"|"Seat"|"VehicleSeat"|"SpawnLocation"|"Mesh", color?, material?, transparency?, canCollide?, canQuery?, pbr?, decals?: [{ face, texture, transparency? }], textures?: [{ face, texture, studsPerTileU?, studsPerTileV?, transparency? }], particles?: { texture?, color?, rate?, lifetime?: [min,max], speed?: [min,max], size?: number }, fire?: { color?, secondaryColor?, heat?, size? }, light?, highlight?, prompt?, smoke?, children? }`
- `wedge`: `{ kind: "wedge", size: [x,y,z], pos?, rot?, color?, material?, transparency?, pbr?, light?, highlight? }`
- `pillar`: `{ kind: "pillar", height?, radius?, round?, color?, trimColor?, material?, pos?, rot? }`
- `tree`: `{ kind: "tree", height?, style?: "round"|"pine"|"sakura", trunkColor?, canopyColor?, pos?, rot? }`
- `fence`: `{ kind: "fence", length?, height?, postSpacing?, rails?, color?, material?, pos?, rot? }`
- `light_fixture`: `{ kind: "light_fixture", fixtureType?: "sconce"|"lantern"|"ceiling"|"spotlight", housingColor?, lightColor?, range?, brightness?, volumetric?, shadows?, pos?, rot? }`
- `catenary`: `{ kind: "catenary", from: [x,y,z], to: [x,y,z], sag?, segments?, radius?, color?, material?, bulbs?: boolean, bulbColor? }`
- `boulder`: `{ kind: "boulder", size?: [x,y,z], lobes?, seed?, color?, material?, pos?, rot? }`
- `dome`: `{ kind: "dome", radius?, height?, rings?, finial?, color?, trimColor?, material?, pos?, rot? }`
- `frame_trim`: `{ kind: "frame_trim", width, depth, height, trimHeight?, trimDepth?, color?, material?, pos?, rot? }`
- `prop_cluster`: `{ kind: "prop_cluster", preset?: "forest-floor"|"urban-debris"|"dungeon-clutter"|"coastal-rocks"|"crystal-outcrop", radius?, count?, seed?, color?, accentColor?, pos?, rot? }`
- `hinge_door`: `{ kind: "hinge_door", width?, height?, thickness?, maxAngle?, dynamic?: boolean, doorColor?, frameColor?, handleColor?, material?, pos?, rot? }`
- `group`: `{ kind: "group", pos?, rot?, scale?, children: [...] }`
- `room`: `{ kind: "room", size: [w,h,d], wallThickness?, floor?, detailPass?: boolean, roof?: "flat"|"gable"|"none", roofPitch?, roofOverhang?, openings?: [{ wall: "N"|"S"|"E"|"W", offset?, width, height, bottom?, frame?, glass? }], wallColor?, wallMaterial?, floorColor?, floorMaterial?, roofColor?, roofMaterial?, trimColor? }`
- `stairs`: `{ kind: "stairs", steps, width, rise, run, solid?, handrails?, railHeight?, color?, material?, railColor? }`
- `arch`: `{ kind: "arch", span, height, thickness, depth, segments?, color?, material? }`
- `stack`: `{ kind: "stack", segments, height, bottomSize: [w,d], topSize: [w,d], shape?: "Block"|"Cylinder"|"Ball", twistDeg?, color?, topColor?, material? }`
- `wheel`: `{ kind: "wheel", radius, width, tireColor?, rimColor?, spokes?, axis?: "x"|"z" }`
- `tube`: `{ kind: "tube", from: [x,y,z], to: [x,y,z], radius, shape?: "Cylinder"|"Block", color?, material? }`
- `mesh`: `{ kind: "mesh", mesh: "<asset>/<part>", pos?, rot?, anchored?, canCollide?, castShadow?, light?, prompt?, attributes? }`: a PBR `MeshPart` from `assets/meshes/manifest.json` (ADR-035). `pos` places the mesh's own origin (base centre, hinge or snap corner); size, collision fidelity and maps come from the manifest. Without a recorded, current upload id the node is left out and listed in `pending_meshes`. No `mirror` (a mirrored mesh would turn inside out). Build mesh nodes with `format: "luau"`: Studio does not let scripts set `MeshId`, so the builder uses `AssetService:CreateMeshPartAsync`.
- Root-level streaming & LOD options on `Model3dBlueprint`: `streamingMode?: "Default"|"Atomic"|"Persistent"|"PersistentPerPlayer"`, `levelOfDetail?: "Automatic"|"StreamingMesh"|"Disabled"`. Modifiers on any node: `mirror: "x"|"z"|"xz"`, `repeat: { count, step: [dx,dy,dz], rotStep? }`, `radial: { count, radius, axis?: "y"|"x"|"z", startDeg?, endDeg?, faceCenter? }`.

## Example 1: Cozy Cottage (`room` + gable roof + `stairs` + lantern `light`)

```json
{
  "name": "CozyCottage",
  "autoGround": true,
  "parts": [
    {
      "kind": "room",
      "name": "MainHall",
      "size": [24, 11, 20],
      "wallThickness": 1,
      "roof": "gable",
      "roofPitch": 30,
      "roofOverhang": 1.5,
      "wallColor": "white",
      "wallMaterial": "Plaster",
      "floorColor": "dark_wood",
      "floorMaterial": "WoodPlanks",
      "roofColor": "terracotta",
      "roofMaterial": "Slate",
      "trimColor": "dark_wood",
      "openings": [
        { "wall": "S", "offset": 0, "width": 5, "height": 8, "bottom": 0, "frame": true },
        { "wall": "S", "offset": -7, "width": 4, "height": 4, "bottom": 3, "frame": true, "glass": true },
        { "wall": "S", "offset": 7, "width": 4, "height": 4, "bottom": 3, "frame": true, "glass": true },
        { "wall": "E", "offset": 0, "width": 5, "height": 4, "bottom": 3, "frame": true, "glass": true }
      ]
    },
    {
      "kind": "stairs",
      "name": "PorchSteps",
      "pos": [0, 0, 12],
      "steps": 3,
      "width": 6,
      "rise": 0.4,
      "run": 1.2,
      "color": "stone",
      "material": "Cobblestone"
    },
    {
      "kind": "part",
      "name": "PorchLantern",
      "shape": "Ball",
      "size": [0.9, 0.9, 0.9],
      "pos": [3.5, 7.5, 10.7],
      "color": "neon_gold",
      "material": "Neon",
      "light": { "type": "Point", "color": "neon_gold", "brightness": 1.8, "range": 22, "shadows": true }
    }
  ]
}
```

## Example 2: Stylized Car (`mirror` wheels + chassis + cab + headlights)

```json
{
  "name": "SportCoupe",
  "autoGround": true,
  "parts": [
    { "kind": "part", "name": "Chassis", "size": [7, 1.8, 15], "pos": [0, 2.1, 0], "color": "neon_red", "material": "SmoothPlastic", "reflectance": 0.2 },
    { "kind": "part", "name": "Cabin", "size": [6, 2.2, 7.5], "pos": [0, 4.1, 0.5], "color": "glass", "material": "Glass", "transparency": 0.35 },
    { "kind": "part", "name": "Roof", "size": [6.1, 0.4, 7], "pos": [0, 5.4, 0.5], "color": "neon_red", "material": "SmoothPlastic" },
    { "kind": "part", "name": "DriverSeat", "shape": "VehicleSeat", "size": [2, 1, 2], "pos": [0, 3.2, -1], "color": "black", "material": "Fabric" },
    { "kind": "wheel", "name": "WheelFront", "pos": [3.6, 1.5, -4.6], "radius": 1.5, "width": 1.1, "spokes": 5, "mirror": "x" },
    { "kind": "wheel", "name": "WheelRear", "pos": [3.6, 1.5, 4.6], "radius": 1.5, "width": 1.1, "spokes": 5, "mirror": "x" },
    { "kind": "part", "name": "Headlight", "size": [1.2, 0.6, 0.3], "pos": [2.2, 2.2, -7.55], "color": "neon_gold", "material": "Neon", "mirror": "x", "light": { "type": "Spot", "face": "Front", "range": 40, "angle": 60 } }
  ]
}
```

## Example 3: Fantasy Broadsword (`stack` blade + `tube` crossguard + pommel)

```json
{
  "name": "Runeblade",
  "autoGround": true,
  "parts": [
    { "kind": "part", "name": "Pommel", "shape": "Ball", "size": [0.7, 0.7, 0.7], "pos": [0, 0.35, 0], "color": "gold", "material": "Metal" },
    { "kind": "part", "name": "Grip", "shape": "Cylinder", "size": [1.8, 0.36, 0.36], "pos": [0, 1.4, 0], "rot": [0, 0, 90], "color": "dark_wood", "material": "Leather" },
    { "kind": "tube", "name": "Crossguard", "from": [-1.3, 2.4, 0], "to": [1.3, 2.4, 0], "radius": 0.22, "color": "gold", "material": "Metal" },
    { "kind": "stack", "name": "Blade", "pos": [0, 2.6, 0], "segments": 7, "height": 5.2, "bottomSize": [0.9, 0.22], "topSize": [0.15, 0.06], "color": "steel", "topColor": "neon_cyan", "material": "Metal" }
  ]
}
```

## Example 4: One-Call Trending Genre Kit as `--!strict` Luau Builder

```json
{
  "template": "anime-shrine",
  "style": "anime",
  "format": "luau",
  "write": true,
  "output": "src/shared/AnimeShrineBuilder.luau"
}
```
