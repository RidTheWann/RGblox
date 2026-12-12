# ADR-039: Look rules, offline previews and an art-director agent

- Status: accepted. Everything below is tested offline. How any result looks in Studio is unverified.
- Superseded in part by ADR-041 (2026-12-12): the `art-director` agent is replaced by one critic agent per feature and
  a `qa-judge`, and the one-warning-is-a-B grade now covers GUI, world, animation and SFX as well.
- Date: 2026-12-12
- Decided by: maintainer, on three requests from the owner (RidTheWann) on 2026-12-12:
  - make the 3D modelling and VFX much better, using Blender to make the results professional;
  - tighten QA, because it often passes results that are ugly or look like AI slop;
  - add an AI to the project that can look at every generated result and judge it, so QA is more thorough.
- Related:
  - ADR-015 (procedural 3D models);
  - ADR-019 (offline icon renderer);
  - ADR-035 (high-fidelity mesh assets and the mesh pipeline);
  - ADR-036 (token budget).

## Context

RGblox grades every generated result A to F. Before this ADR, a grade said only that the result was valid. A model
could be eight unpainted grey blocks, an effect could be one emitter whose particles never change, and a PBR albedo
could be baked black, and all three still got an A. Two flaws made the grades unreliable:

- **Warnings were too cheap.** One warning cost 6 points (VFX) or 10 points (models and meshes). A result with one
  warning still graded A.
- **One rule cried wolf.** The model z-fighting rule reported faces that do not exist: rotated parts, cylinders,
  wedges, faces with the same look, and floors resting on the ground. Of the 64 template × style builds, 48 graded F
  for this reason alone. Users learn to ignore a rule that cries wolf, so it hid the real problems as well.

The looks themselves were judged only by people in Studio. The agents had no picture of a part-built model, so they
could not look at one.

## Options

1. **Rules only.** Add more numeric checks.
   - Cheap and deterministic.
   - Cannot judge silhouette, hierarchy or appeal.
2. **An image model inside the server.** Score the renders with a vision model.
   - Breaks the "no network calls" rule and needs API keys.
3. **Rules for the measurable, plus a host-side judge.** Add rules for what can be measured, and offline pictures
   for everything the agents make. A plugin subagent then looks at the pictures with the host's own multimodal
   model.
   - Needs no network, keys or runtime dependency.

## Decision

Option 3.

### Grades

- A warning now costs 11 points in VFX QA and in the shared model and mesh grade (`gradeOf`). Grade A now means no
  issue at all.

### Look rules (all warnings)

**VFX** (`VFX_LOOK_RULES`). The VFX QA now has 21 rules.

| Rule | Fires when |
| --- | --- |
| `vfx-thin-layering` | the effect has fewer than 3 layers |
| `vfx-single-beat` | in a one-shot, every event happens at one time |
| `vfx-pop-out` | particles end big and opaque |
| `vfx-static-particle` | size, transparency and colour are all constant |
| `vfx-no-variation` | most emitters have a fixed lifetime and speed and no rotation range |
| `vfx-flat-colour` | the brightness of the layers spreads less than 0.12 |

A particle with no transparency set now fades out over the last 20 % of its life.

**Models** apply these rules when there are 8 or more visible parts:

| Rule | Fires when |
| --- | --- |
| `model-flat-values` | the parts' luma spreads less than 0.15 |
| `model-single-material` | every part has the same material |
| `model-placeholder-grey` | at least half the parts are Roblox's default grey |

**PBR maps** check only texels covered by UV islands, so empty atlas space never counts:

| Rule | Fires when |
| --- | --- |
| `map-albedo-range` | non-metal albedo is crushed to black or white |
| `map-metal-albedo` | metal areas have a dark albedo |
| `map-flat-color` | the colour map is flat |
| `map-flat-roughness` | the roughness map is flat |
| `map-flat-normal` | the normal map is flat |

### Z-fighting

The rule now compares only real box faces: axis-aligned Blocks that are not meshes. It skips:

- pairs with the same colour and material;
- faces lying on the model's ground plane.

### Fixes to what RGblox ships

- **Templates:**
  - window glass is inset in its frame;
  - the light-fixture lens no longer collides;
  - the obby pads have posts;
  - the runway steps are clear of the catwalk;
  - the vehicle's small lights cast no shadow;
  - the horror corridor's roof uses the stone colour instead of the trim colour, a large surface that was a saturated
    accent (seen in the new preview).
- **VFX presets:** rain, storm and snow fade their particles out.
- **Chest metal:** blackened iron, worn bright where it is polished.
- **Wolf:** re-sculpted with:
  - jointed legs and paws;
  - a tucked loin;
  - a bushy tail;
  - flat, triangular ears.

### Offline pictures

`model_build mode=preview` draws a part-built model from four views as one inline PNG: front three-quarter, back
three-quarter, front and top.

- **Input:** the same template, style and blueprint as a build, or `file=`.
- **Renderer:** ADR-019's renderer. Each visible BasePart becomes a signed-distance shape (block, ball, cylinder along
  X, wedge or corner wedge) placed by its CFrame. A uniform grid gives each cell the parts that can be nearest there.
  The distance is exact within one cell of a part and a lower bound everywhere else, as tested against brute force.
- **Notes say what it leaves out:**
  - invisible parts;
  - see-through parts, which it draws solid;
  - mesh parts, drawn as their bounding box;
  - lights, particles, decals and beams.
- **Speed:** a template renders in 2 to 5 s at 384 px a view.
- **Other results** already have pictures:
  - VFX: `vfx_build mode=preview`;
  - mesh assets: `preview.png` and the maps;
  - icons: the atlas PNG.

### The art-director agent

A read-only subagent (`agents/art-director.md`):

1. Takes a picture of each result.
2. Looks at it before reading the QA.
3. Scores each domain's criteria from 0 to 2:
   - models: silhouette, value structure, colour hierarchy, material read, proportion, detail density;
   - VFX: layering, timing, shape, value and readability;
   - PBR maps and icons.
4. Lists any AI-slop tells.
5. Gives a verdict, PASS, REVISE or REJECT, with up to five concrete fixes.

It must report "QA A but looks bad", and must not call anything verified in Studio. GUI layouts and worlds have no
offline picture. The agent says so and asks for a Studio screenshot.

### Blender review (development tool)

`scripts/blender-review.mjs` and `.py` render GLB and OBJ assets and VFX meshes in Blender's Cycles renderer:

- studio lights;
- AgX tone mapping;
- the four PBR maps, with OpenGL-convention normals;
- a contact sheet of views.

These are for maintainers checking generated assets. The server never calls Blender. The repository's end-to-end
mesh-pipeline test runs when `blender` is on the PATH.

## Evidence

- **Tests:**
  - `tests/model-preview.test.ts`: deterministic bytes, notes, the grid checked against brute force over 4,000
    points, and the tool's inline image;
  - `tests/upgrades.test.ts`: the VFX look rules, each on its own and as slop against a staged three-layer spec;
  - `tests/hifi-mesh.test.ts`: the map rules and UV coverage;
  - `tests/unit.test.ts`: the z-fighting regressions and the model look rules;
  - `tests/fast-lane.test.ts`: every template and style is A.
- **Clean results:**
  - all 74 VFX presets and variants grade A;
  - all 64 template × style builds have no issues;
  - the wolf body has 12,124 triangles and its head 5,208, at grade A.
- **Renders** in `docs/evidence/`:
  - `2026-12-12-model-preview-horror-corridor-before.png` and `-after.png`;
  - `2026-12-12-model-preview-cozy-cabin.png`;
  - `2026-12-12-blender-review-wolf.png`;
  - `2026-12-12-blender-review-treasure-chest.png`.

## Consequences

- Results that were A with one warning are now B. Users see more warnings, and each one is real.
- The fixed tool schemas and the agent descriptions grew. The token budget (ADR-036) was raised on purpose, by the
  bytes of `mode=preview` and of the new agent's description.
- The art-director's verdict comes from a model, so it can vary between runs. It is a reviewer, not a gate. The
  deterministic grades stay the gate.
- The previews are not Studio. Lighting, post effects, materials and mesh surfaces differ, so a Studio look is still
  needed. The templates are still simple shapes; an art-director REVISE on their silhouettes is expected and is the
  next work.
- **Not done:** Blender ambient-occlusion baking in the mesh pipeline, and an offline picture of GUI screens and
  worlds.
