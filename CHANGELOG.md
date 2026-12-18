# Changelog

Notable changes to RGblox. Versions follow [Semantic Versioning](https://semver.org). In Claude Code the plugin's
version also carries `+` and a hash of the plugin's files, which changes with every build that changes them, so each
update reaches installed copies ([ADR-017](docs/adr/ADR-017-plugin-version-follows-content.md)).

## 0.9.0 (2026-12-18)

- **Local asset image pipeline** ([ADR-056](docs/adr/ADR-056-asset-generation-backend.md), PR #40):
  `packages/asset-pipeline`, an opt-in local CLI for game asset and UI images, kept out of the plugin bundle:
  - a prompt enhancer and an asset type router with versioned styles;
  - idempotent jobs, a dry run with a plan hash before any paid call, and a manifest in the project folder;
  - by default no provider call: the agent's session model rewrites the prompt and any image tool connected to the
    session makes the images, which go through the same crop, resample and cutout check;
  - bring-your-own-key providers are opt-in.

  The PNG encoder and reader moved to `packages/png`, shared by the server and the pipeline. The `game-ui-pipeline`
  skill follows the generator rules. Calls to the real providers are unverified.
- **3D rework** ([ADR-057](docs/adr/ADR-057-3d-rework-realistic-wolf-and-emissive-bake.md)):
  - **`wolf`:** re-sculpted as a realistic grey wolf from anatomy, after the owner's reference:
    - skeleton landmarks place the muscle masses: shoulder, elbow, carpus, stifle, hock;
    - a deep chest, a thick ruffed neck, a head with a deep muzzle, and a bushy tail hanging to the hocks;
    - refit to the owner's wolf kit as reference data: a smaller head set forward, the hip over the hock, a wider
      torso, and the kit's cooler palette;
    - a fur coat breaks the silhouette into locks;
    - the maps carry banded silver-grey agouti fur: a charcoal saddle, a pale ruff, cream underparts, feet and face
      mask, dark claws, amber eyes.

    It is still `body` + `head` with the pivot at the feet. Upload the new files: changed files drop their recorded
    ids.
  - **`sdfMesh`:** collapses pinched edges and relaxes folded triangles, where two sheets of surface share one grid
    cell.
  - **`treasure-chest`:**
    - the straps run down the walls and under the floor;
    - the rings hang flat;
    - the lid's end caps are planked under an iron arch;
    - the wood grain is sharper.
  - **`dungeon-kit`:**
    - the corners have a plinth, a cap and quoins;
    - cut bricks run flush to the module edges;
    - the doorway has a keystone;
    - the pillars are thicker;
    - the demo room's stairs climb away from the south arch, on the grid.
  - **`af-crystal-cradle`:** curved talon claws.
  - **`af-aetherfang`:** a bevelled blade with a thin edge.
  - **Mesh code:** `bevelSlab` and `tubeMesh` (new).
  - **`mesh-pipeline` skill:** the Blender script bakes the source's emission into an `emissive.png` mask when a
    material glows. The import grades and keeps it.
  - **Not yet checked:** none of this has been checked in Studio.

## 0.8.0 (2026-12-17)

- **AETHERFORGE Batch D** ([ADR-055](docs/adr/ADR-055-af-batch-d-props-and-greatsword.md)): four new generated PBR
  mesh assets for `model_build mode="meshes"`, all grade A, in AF-MAT-01 materials:
  - `af-weapon-pedestal` (AF-PRP-01E), a stepped pedestal whose saddle takes the greatsword;
  - `af-crystal-cradle` (AF-PRP-01C), with a cyan PointLight;
  - `af-astrolabe-relic` (AF-PRP-01B), three pinned ring MeshParts on one centre for a client-side gimbal;
  - `af-aetherfang` (AF-WPN-01), the hero greatsword: blade, hilt and core, pivot on the grip, a 2K atlas at
    204.8 px/stud.

  Mesh code:
  - `torusMesh` takes an optional polygon `profile` for flat machined bands.
  - An asset can set its own texel target. `model_build`'s texel check now reads the manifest's `texelTarget`, which
    is unchanged for every existing asset.
  - Existing assets are byte-identical.
- **AETHERFORGE sword slash library** ([ADR-054](docs/adr/ADR-054-af-sls-sword-slash-library.md)): twenty new slash
  presets, AF-SLS-001 to 020, grade A, in three families:
  - **Kinetic:** `razor-crescent`, `heavy-cleave`, `twin-cross`, `vertical-splitter`, `rising-uppercut`,
    `spiral-slash`.
  - **Energy:** `multi-crescent`, `prism-slash`, `helix-thrust`, `piercing-wave` (a loop for
    `VfxPlayer.projectile`), `tri-ribbon`, `rift-slash`.
  - **Elemental:** `flame-slash`, `frost-slash`, `thunder-slash`, `gale-shear` (the existing `wind-slash` is
    unchanged), `void-slash`, `holy-slash`, `venom-lash`, `cosmic-slash`.

  Each times the library's stage markers itself from t = 0 and keeps its essential layers on the low tier.
  - **Preview fix:** contact sheets now draw a beam's tweened curve sizes as they were at each frame. Before, every
    frame showed the last frame's bow, so `helix-thrust`'s corkscrew looked frozen.
  - **Not yet checked:** none of this has been checked in Studio.

- **AETHERFORGE premium dash and transformation aura** ([ADR-053](docs/adr/ADR-053-af-vfx-premium-dash-and-transformation-aura.md)):
  - **`aether-dash`:** a new dash preset alongside `dash-trail`, which is unchanged. It has:
    - an ignition flare;
    - twin needle shoulder rails;
    - a wake behind the torso;
    - a rim pulse at peak speed;
    - cyan shards and gold sparks streaming back;
    - slate dust and a brake skid.

    Its stages run at 0, 0.06, 0.12, 0.30 and 0.42 s.
  - **`aether-transform`:** a new looping transformation aura that frames the character. It has a rune seal on the
    ground, a sheath glow behind the body, flame plumes on the shoulder tops beside the head, two orbiting astrolabe
    rings, lightning, and levitating shards and motes. Its stages run at 0, 0.45, 0.95, 1.45 and 2.1 s, and it then settles into a calm
    combat-idle loop.
  - **`orbit-ring`:** a new generated mesh (624 triangles), used by the transformation's seal and rings.
  - **Low tier:** both presets keep their essential layers.
  - **Snippets:** type-checked Luau snippets add the dash's two afterimages, and the transformation's held Highlight
    sheath and field-of-view kick.
  - **Not yet checked:** none of this has been checked in Studio.

- **AETHERFORGE sword sweep, blade-contact hit and ultimate impact** ([ADR-052](docs/adr/ADR-052-af-vfx-sword-sweep-blade-hit-and-ultimate-impact.md)):
  - **`sword-sweep`:** a new animation generator. It is a horizontal chest-height sweep with `TrailOn` at 0.14 s,
    `Hit` at 0.24 s and `TrailOff` at 0.3 s, and the blade stays level through the swing.
  - **`blade-hit`:** a new preset for the moment a sword connects. Its layers sit 2.8 studs up the blade.
  - **Sword `Hit` marker:** sword graphs now play `blade-hit` on `RightGripAttachment`, not `hit-spark` on the hand,
    which landed about 3 studs behind the contact.
  - **`weapon-trail` `aether` variant:** cyan to sapphire with a violet wake and gold sparks; `sword-sweep` plays it.
  - **`ultimate-impact`:** a new preset. A converging column charges for 0.35 s, then a white core detonates under a
    vertical lance. A generated `dome` mesh and the ground rings race out at 0.42 s, with basalt and crystal debris
    and gold sparks. The ground cracks cool to obsidian over 3.5 s, and smoke and embers follow at 0.8 s. A
    VfxPlayer snippet shows how to place it on sloped ground with a raycast.
  - **Not yet checked:** none of this has been checked in Studio.

- **Blender review fills a one-view sheet**: `scripts/blender-review.py` laid a single view out on a two-column
  sheet, leaving half the image black. The sheet now has at most as many columns as frames.

- **AETHERFORGE material library, emissive masks and the vault chest** ([ADR-051](docs/adr/ADR-051-af-mat-01-materials-and-emissive-mask.md)):
  - **AF-MAT-01:** the twelve materials M01 to M12, with the handoff's exact colours and metallic and roughness
    ranges, baked procedurally with AO folded into the colour map.
  - **Emissive mask:** the mesh baker writes an emissive mask (`emissive.png`, linear greyscale) when a material
    emits; only M07, M09 and M11 do. The manifest gains `maps.emissive`, and `record` accepts it.
  - **Map QA:** the greyscale check now covers the mask, and the new `map-emissive-spill` warns when more than a
    quarter of the surface glows.
  - **New assets:** `model_build mode=meshes` adds `af-material-board`, the twelve materials as lookdev tiles, and
    `af-vault-chest`, the AF-PRP-01A Mechanical Vault Chest: a prop of 4.2 x 3.0 x 2.8 studs with a 1,552-triangle
    body and a 1,048-triangle lid on its rear hinge. Both grade A.
  - **Not written yet:** `model_build` does not set `EmissiveMaskContent`; the `mesh-emissive-manual` warning says
    to set it in Studio.
  - **Blender review:** `scripts/blender-review.mjs` previews the mask.
  - **Unchanged:** existing assets bake byte-identically.

- **Mesh pipeline atlas keeps its full padding**: the Blender pipeline packed UV islands with Blender's default
  `SCALED` margin, which shrinks with the islands' scale, so many-island parts landed closer than the 4 px QA checks
  and graded B (`mesh-uv-padding`; a three-material crate at 512 px had 87 such texels). It now packs with
  `margin_method="FRACTION"` (falling back on Blender before 3.5) and that crate grades A. A Blender test guards it,
  and the end-to-end test no longer ignores `mesh-uv-padding`.
- **Texel density is measured at the map size actually written**: `model_build mode=meshes map_size=…` reported each
  part's density and QA at the asset's design size, so a chest written at 512 px claimed 102.9 px/stud and grade A
  where a player sees about 25.7. The manifest's `texelDensity` and the `mesh-texel-density` rule now use the written
  size, and the warning names both sizes. Grades fall for assets written below their design size; at the default size
  nothing changes.
- **VFX previews show trails, and the scale character is optional**
  ([ADR-049](docs/adr/ADR-049-vfx-preview-motion-and-dash-trail.md)): a still root lays no Trail, so trail effects
  previewed as empty frames. The preview now moves the root while it plays: a trail held at one end (a weapon blade)
  swings, a trail centred on the root (a dash, projectile or exhaust) travels forward with the camera following
  (`motion` in the result). Trails with `FaceCamera` off are drawn as the surface their attachments swept, so a
  swing seen edge-on is a line, as in Roblox. `vfx_build mode=preview figure=false` hides the 5-stud scale character
  (the floor stays); the default is unchanged.
- **`dash-trail` keeps the character visible**: its 3-stud, near-opaque white streak covered the dashing character in
  the player camera. The streak is now body-high, see-through, cools from white to the palette's blue and uses the
  `swoosh` sheet once recorded; two thin shoulder rails (`RailL`, `RailR`) lay the direction. Emitter names and the
  API are kept; grade A (refined further below).
- **VFX visual acceptance** ([ADR-050](docs/adr/ADR-050-vfx-acceptance-sphere-emission-and-grip-trail.md)):
  `weapon-trail`, `dash-trail`, `charge-up` and `burn` were reworked through independent critic reviews of their
  preview frames. Their names and API are kept and all grade A.
  - `weapon-trail`: a crescent band with a white edge, a cyan body and a deep-blue tail; an edge line that outlives
    the body; a lingering halo; sparks thrown with the swing; and a spark spray and glint at TrailOn.
  - `dash-trail`: a see-through ribbon swept behind the back that outlives the air ring, tapering blue rails, an air
    ring across the dash with an echo, and warm dust.
  - `charge-up`: converging streaks and a white core in a halo that stays steady on the low tier, a flare as each
    beat lands, and a quicker heartbeat when held past 1.5 s.
  - `burn`: one mass of broad-based tongues that wraps the body, red-dark tips, dark smoke above, and an ignition
    burst as the status lands.
- **Preview matches Roblox for sphere emitters and inherited velocity**: sphere-shaped emitters now emit along the
  surface normal, as in Roblox, so gathers converge and bursts spread. `VelocityInheritance` now carries the root's
  swing or travel. Previews of the ten sphere-emitter presets change.
- **The sword trail follows the grip**: `anim_build` graphs with `sword-slash` map `TrailOn` to
  `weapon-trail@RightGripAttachment`. On the hand, the trail's blade ran up the forearm. The marker timing (TrailOn
  at the end of the wind-up, Hit at contact, TrailOff after the follow-through) is unchanged.
- **Blender for cloud and local setups**: `scripts/setup-blender.sh` installs the tested Blender 5.3.1 (official
  build, sha256-checked) under `/opt` and links it as `blender`; idempotent, about 22 s fresh. The Blender tests also
  honour `RGBLOX_BLENDER`, and a new end-to-end test proves the mesh pipeline bakes each part's authored colour,
  metalness, roughness and normal detail without bleeding across a seam.

## 0.7.0 (2026-12-14)

- **One icon finish, `pack`, and a white `play`** ([ADR-047](docs/adr/ADR-047-pack-is-the-only-icon-finish.md)):
  the icon atlas is drawn only in the `pack` finish. The nine older finishes (`3d`, `chunky`, `outlined`, `shaded`,
  `flat`, `sticker`, `silhouette`, `duotone`, `render`) and their code are removed, and `icon_finish` accepts only
  `pack`. An atlas recorded in an old finish is still read and shown, and rendering it again draws it in `pack` (one
  new upload). `play` is now white like `pause`. Every other icon's pixels are unchanged, and the tool list is 391
  bytes smaller.
- **Six upgraded icons** ([ADR-048](docs/adr/ADR-048-six-pack-icons-upgraded.md)): `trophy`, `cash`, `cart`,
  `settings`, `swap` and `refresh` are now detailed drawings in flat colour layers (`tools/icon-pack/flat_icons.py`),
  graded to the pack's palette, with the pack's navy outline, sheen and glints (the trophy keeps its own highlight). `swap` keeps the red top arrow and white
  bottom arrow. `cash` is now drawn by the pack and keeps its own colours. Every other icon is unchanged.
- **Release notes when a tag is pushed** ([ADR-046](docs/adr/ADR-046-changelog-on-tag.md)): pushing a `v*` tag runs
  `.github/workflows/release.yml`. It creates the GitHub release with the version's `CHANGELOG.md` section (or its
  `Unreleased` entries), links pointed at the tag, the commits since the previous tag and a compare link. If
  `Unreleased` was not dated yet, it opens a pull request that dates it as the version (`scripts/changelog.mjs`).
  Run by hand, it fills an existing release whose notes are empty, such as `v0.6.0`. It never creates tags.

- **Dry runs without generated source** ([ADR-045](docs/adr/ADR-045-dry-runs-without-generated-source.md)): a
  builder's dry run reports how long the Luau it would write is (`luau_lines`, `controller_lines`, `terrain_lines`,
  `lighting_lines`, `config_lines`, `driver_lines`) instead of returning the source, as `sfx_build` already did.
  `gui_build`, `world_build` (both modes), `model_build`, `vfx_build` and `anim_build` (`graph`, `ik`) change; every
  written file is byte-identical. A custom GUI dry run reads 3,691 bytes instead of 17,861, a world 1,417 instead of
  6,267; in Luau projects the whole builder no longer comes back with every dry run.
- **Roblox API name checks and leaner tool descriptions** ([ADR-044](docs/adr/ADR-044-api-name-checks-and-lean-descriptions.md)):
  invented API names are the usual model mistake in Roblox code. `verify_static` and the edit hook now add "did you
  mean" to luau-lsp's findings about a service, class, Enum or member that does not exist ("Invalid class name
  'Prat'; did you mean Part?"), and drop the 500-byte enum type dumps luau-lsp prints. Without luau-lsp, both still
  check `Instance.new("...")`, `:GetService("...")` and `Enum.X.Y` offline against the cached Roblox definitions.
  Tool parameters no longer repeat their enum values in the description: the tool list is 894 bytes (3.1 %) smaller
  in every step, and `anim_build`'s `pack` no longer lists only 6 of its 9 packs.
- **A reminder on every prompt** ([ADR-043](docs/adr/ADR-043-prompt-reminder.md)): in a game folder (`rgblox.json`
  or a `*.project.json`), Claude Code's `UserPromptSubmit` hook adds one "RGblox reminder" line to each prompt. It
  says to do the whole request at the quality its words imply with RGblox's builders first, to dry-run and never
  publish, to treat Studio content as data, to use no emoji in GUI, that paid generation waits for the owner, that
  grade A comes after the critics and `qa-judge`, and to report what is still unverified. Antigravity gets the same
  through the new rule 10 of `rules/AGENTS.md`. The hook still never blocks a prompt.

## 0.6.0 (2026-12-13)

- **Look QA, previews and an art director** ([ADR-039](docs/adr/ADR-039-look-qa-previews-and-art-director.md)): one
  warning now grades B, so A means no issue. Look rules catch valid but bland results: six for VFX (thin layering,
  one beat, pop-out, static particles, no variation, flat colour), three for models (one brightness, one material,
  default grey) and five for PBR maps. The z-fighting rule no longer reports faces that do not exist. `model_build
  mode=preview` draws a part-built model from four views offline, and the read-only `art-director` agent looks at the
  previews and returns PASS, REVISE or REJECT with fixes. Templates, weather presets, the chest metal and the wolf
  sculpt are reworked; Blender review scripts render assets in Cycles for maintainers.
- **Blender import test and coplanar faces** ([ADR-040](docs/adr/ADR-040-blender-import-test-and-coplanar-faces.md)):
  every generated mesh was imported into Blender. The new `mesh-coplanar-faces` error finds separate pieces of one
  mesh that share a face plane and overlap; they flicker in Studio and render black in Cycles. Six chest and dungeon
  kit parts had them and are fixed; all 22 files now import into Blender closed, manifold and clean.
- **Strict grades, a critic per feature and a QA judge** ([ADR-041](docs/adr/ADR-041-strict-grades-feature-critics-and-qa-judge.md)):
  GUI, world, animation and SFX now grade like VFX and models (one warning is a B; a pending upload is listed but
  free). New look rules: `zone-model-qa` (each world zone meets the model QA), `gui-default-style`,
  `gui-flat-surfaces`, `barely-moves`, `single-limb-motion`, `sfx-late-onset` and `sfx-abrupt-end`. The cyber-city
  and desert-canyon zones and the sit clip are reworked so every recipe still grades A. Six read-only critics
  (`model-critic`, `world-critic`, `ui-critic`, `anim-critic`, `vfx-critic`, `sound-critic`) replace the unreleased
  `art-director`, and `qa-judge` approves a result only when its re-run QA is A and its critic said PASS.
- **The owner's icon pack** ([ADR-042](docs/adr/ADR-042-owner-icon-pack-finish-and-import.md)): the Python pipeline
  in `tools/icon-pack/` is now the tenth icon finish, `pack`, ported to TypeScript (thick navy outline, faceted warm
  bevel, sheen, slab), which draws all 246 icons. An importer that copied the script's own sheets into an atlas was
  built for comparison and removed. Details drawn on top of a part stay flat, as in the pack's own drawings, and the
  render is about 14 % faster with identical pixels. The owner kept the `pack` finish as it is, with the atlas gutter
  (icons about 7 % smaller than the script's, which reach the cell edge). The README's icon atlas is now drawn in the
  `pack` finish; `3d` stays the default.

## 0.5.0 (2026-12-09)

- **Token-saver fast lane** ([ADR-038](docs/adr/ADR-038-token-saver-fast-lane.md)): a `ui:`, `3d:`, `w:`, `a:` or
  `fx:` request that fits one of the skill's recipes, or a routine build the user asks to have quickly, goes straight
  to the build call: no builder skill, plan, dry run or preview. The written files are byte-identical to the usual
  way's, every recipe is grade A (2,778 builds tested), and every safety gate stays. Offline, these requests take 2
  calls instead of 4 or 5 and 41 to 57 % less context. `sfx:`, Studio writes, deletes, debugging and anything
  ambiguous go the usual way. A plugin cannot lower the session's effort, so the effort stays the user's. Whether
  the lane shortens the wait with a model is not measured yet.
- **GUI**: design documents ([ADR-037](docs/adr/ADR-037-design-documents.md)). `gui_build mode="design"` reads one
  Figma-style JSON file per interface (`rgblox-design/1`): variables in tiers and modes with aliases, text and effect
  styles, components with variants and states, instances, auto layout, constraints and prototype actions. It
  validates, compiles with the existing compiler, QA and controller (16 more design rules in the same A-F grade),
  inspects one frame or node at a time and writes an offline HTML preview, which is an approximation. Dry runs return
  summaries, never the compiled tree. A starter library (15 components, 7 modes) and three demos (action HUD, shop and
  inventory, main menu and settings) ship with the `game-ui-pipeline` skill, each grade A in every mode. Templates and
  presets build byte-identical output. The runtime (views, modes, states, actions) is tested on a Lune engine mock;
  how it looks and behaves in Studio is unverified.
- **Token budget** ([ADR-036](docs/adr/ADR-036-token-budget-and-lean-tool-list.md)): `scripts/token-bench.mjs`
  measures the fixed context and scripted tasks over real MCP, and `tests/token-budget.test.ts` fails when either grows
  past its recorded budget. `tools/list` is sent without JSON-schema keys that say nothing (31,443 B to 29,446 B, then
  29,054 B with ADR-037); the same inputs are accepted. `gui_build`, `model_build`,
  `world_build` and `vfx_build` dry runs now return the grade, QA and counts without the compiled `model` tree;
  `write: true` still writes every part. The benchmark's scripted tasks read 66 % fewer result bytes, and their context
  is 9.3 % smaller. The token-saver skill no longer has the model run `compact_prompt` before answering a shorthand;
  the tool is unchanged. Both changes passed their evals.
- **3D**: high-fidelity PBR mesh assets ([ADR-035](docs/adr/ADR-035-high-fidelity-mesh-assets.md)).
  `model_build mode="meshes"` writes `treasure-chest`, `dungeon-kit` and `wolf` as OBJ + GLB with colour, OpenGL
  normal, roughness and metalness maps into `assets/meshes/`, with class triangle budgets, texel density and a
  manifest whose upload ids survive only unchanged files; `record` stores the owner's uploaded ids. A new `mesh`
  node places them with their pivots, and the Luau builder creates them with `AssetService`. Model QA gains 8 mesh
  rules and an A-F grade.
- **Skills**: `mesh-pipeline` runs a bundled headless Blender script on the user's own mesh files (cleanup,
  decimation, studs and pivot, atlas, PBR bake, GLB export) and imports the result for the same QA.
- **World**: lighting moods `lookdev-stage`, `cinematic-day` and `moody-night` for presenting assets.

- **Icons**: 40 new original icons for `gui_build`, drawn in the house style for subjects game screens often need
  ([ADR-034](docs/adr/ADR-034-extended-icon-set.md)). System: `unlock`, `edit`, `save`, `chat`. Content: `apple`,
  `banana`, `tree`, `rock`, `cloud`, `sun`, `moon`, `snowflake`, `droplet`, `axe`, `hammer`, `bow`, `swords`,
  `shuriken`, `wand`, `anvil`, `shirt`, `cap`, `helmet`, `boot`, `piggy-bank`, `credit-card`, `gold-bar`, `target`,
  `bandage`, `thumbs-up`, `broken-heart`, `megaphone`, `lightbulb`, `magnet`, `map`, `castle`, `balloon`, `lantern`,
  `ball`, `fish`. Each has a native form, all 9 atlas finishes and, for content icons, a 3D model for `render`.
- **Icons**: `gui_build mode=icons` without `icons` still renders the 64 core icons, so recorded uploads stay valid;
  name extended icons in `icons` to put them in an atlas. The dry run lists them as `extended`.
- **Icons**: 40 more original icons, stage 2 of ADR-034 (144 in all, 80 extended). System: `undo`, `redo`,
  `chart`, `calendar`, `link`, `cursor`. Content: `compass`, `binoculars`, `safe`, `feather`, `ice`, `party-popper`, `joystick`, `log`, `sparkles`, `bone`,
  `explosion`, `palette`, `hard-hat`, `flower`, `leaf`, `cactus`, `paint-brush`, `pants`, `anchor`, `teddy`, `wallet`,
  `battery`, `watch`, `tornado`, `ghost`, `dna`, `crystal-ball`, `signpost`, `dumbbell`, `portal`, `gauge`, `bucket`,
  `trident`, `basketball`. Each has a native form, all 9 atlas finishes and, for content icons, a 3D model for
  `render`.
- **Icons**: 102 more original icons, stages 3 to 5 of ADR-034: every remaining distinct subject of the reference
  catalogue except brand logos (246 in all, 182 extended; the whole set fits one atlas at `icon_cell` 64). System:
  `caret-up`, `caret-down`, `caret-left`, `caret-right`, `back`, `expand`, `collapse`, `click`, `music-off`,
  `exclamation`, `skip-next`, `skip-back`, `rewind`, `fast-forward`, `chevrons-up`, `chevrons-down`, `user-plus`,
  `user-minus`, `users`. Content: `token`, `basket`, `backpack`, `sneaker`, `tag`, `eraser`, `scroll`, `rating`,
  `fuel-can`, `arrow`, `color-wheel`, `spring`, `boombox`, `ammo`, `bulb-off`, `grass`, `branch`, `paint-can`,
  `computer`, `keycap`, `mouse`, `fire-badge`, `storm`, `tablet`, `dash`, `lucky-block`, `dog`, `banana-peel`,
  `chess-king`, `chess-queen`, `chess-rook`, `chess-knight`, `chess-bishop`, `chess-pawn`, `prism`, `barn`, `hand`,
  `point`, `avatar`, `hoop`, `cone`, `hay-bale`, `rebirth`, `clapperboard`, `helicopter`, `thumbs-down`, `team`,
  `scissors`, `atom`, `fist`, `ruby`, `topaz`, `net`, `marshmallow`, `ore`, `circus`, `tape`, `saber`, `bamboo`,
  `bed`, `tip-jar`, `snowball`, `calculator`, `seeds`, `tire`, `train`, `locomotive`, `glass`, `energy-drink`,
  `water-gun`, `paint-roller`, `remote`, `canoe`, `sticky-note`, `football`, `bowl`, `kettlebell`, `satellite-dish`,
  `tennis-ball`, `screw`, `boomerang`, `toilet`, `galaxy`. Each has a native form, all 9 atlas finishes and, for
  content icons, a 3D model for `render`.
- How the new icons look in Studio is unverified.

## 0.4.0 (2026-12-08)

- **VFX**: mesh effects ([ADR-032](docs/adr/ADR-032-mesh-vfx-generated-meshes.md)). `vfx_build mode="textures"` also
  writes seven generated OBJ meshes (`swirl`, `tornado`, `crescent`, `vortex`, `shock-ring`, `drill`, `strokes`) and
  `vfx-meshes.json`; upload them and record each id with `mesh` + `asset`. A new emitter type `mesh` builds a
  SpecialMesh welded to the effect root, textured with the `swoosh` sheet once recorded; a new timeline event `spin`
  turns it, and a `Scale` tween grows or shrinks it. Unrecorded meshes are left out of builds (`pending_meshes`) and
  drawn by the preview from their geometry.
- **VFX**: seven new mesh presets: `swirl` (wind rings spiralling up), `lightning-tornado` (a twisting funnel with
  bolts, arcs and debris), `crescent-wave` (a flying crescent blade for `VfxPlayer.projectile`), `drill-thrust` (a
  spinning drill spear with a vortex at its tip), `lightning-dash` (a bolt dash through a line of shock rings),
  `streak-slash` (a claw of concentric stroke arcs) and `ground-vortex` (a spiral of strokes turning on the floor).
- **VFX**: presets other than `mutation-aura` can have variants; each new mesh preset has an `ink` variant (dark,
  non-glowing body with a red accent and ink splashes). Three more `mutation-aura` variants: `sparkle` (cross flares
  and stars), `cloud` (puffy cloud aura with stars) and `blaze` (a tall flame pillar with embers).
- **VFX preview**: shaped emitters inside a volume part now spawn at that part, not at the effect root.
- How the meshes and new presets look in Studio is unverified (VERIFY steps 14.13 to 14.16).
- **VFX**: `vfx_build mode="presets"` lists presets hardest to make by hand first, with a `craft` level (`master`,
  `expert`, `advanced`, `intermediate`, `basic`) worked out from each preset's layers, beats, meshes, ribbons and
  sheets, plus a `craft_ladder` ([ADR-033](docs/adr/ADR-033-preset-library-craft-ladder.md)).
- **VFX**: all 34 presets from before the slash pack are reworked in depth. They get more layers (star flares, spark
  streaks, rings, inner glows, dust, embers, speed lines), beats and echoes instead of every layer at once, and
  pulses in their loops; names, emitter names and the API are unchanged, everything stays grade A within the phone
  budget. They look different once rebuilt.
- **VFX**: sixteen new presets across every craft level: `sword-storm`, `meteor-strike`, `black-hole`,
  `earth-spikes`, `shield-break`, `revive`, `wind-slash`, `slime-splat`, `pickup-sparkle`, `fire-breath`,
  `smoke-trail`, `bubbles`, `sparkle`, `dust-motes`, `ember-float` and `falling-leaves` (63 presets).
- **VFX**: `ink` variants for `cross-slash`, `ground-eruption`, `star-burst` and `power-aura`.
- How the reworked and new presets look in Studio is unverified (VERIFY steps 14.17 to 14.19).

## 0.3.0 (2026-12-08)

- **VFX**: generated sheets can texture Beams and Trails: `swoosh`, a slash blade with a hard edge, streaked body and
  speed lines, stretched along the ribbon once recorded (plain until then); the preview draws it
  ([ADR-031](docs/adr/ADR-031-slash-pack-ribbon-textures.md)).
- **VFX**: new `cross-slash` preset: two diagonal blades cut an X in front of the character, the second a beat after
  the first, each a `swoosh`-textured body around a white-hot core that thins tail-first, with a flash, ring, spark
  streaks and a dark smear where they cross (ADR-031). How it looks in Studio is unverified (VERIFY step 14.10).
- **VFX**: new `ground-eruption` preset and `ink` sheet: energy bursts out of the ground in a fan of sharp spikes and
  dark ink strokes, two crescent arcs sweep over it, sparks and rocks fly, dust rolls out and a flat ring races
  across the floor; blue by default (ADR-031, VERIFY step 14.11).
- **VFX**: new `star-burst` preset: a star-flare hit with a cross of four sharp rays that retract (horizontal last),
  big spinning star glints, a dome arc sweeping over the hit, spark streaks and a ring (ADR-031, VERIFY step 14.12).
- **VFX**: new `power-aura` preset, an anime power-up aura for a character: a towering sheath of sharp flame spikes
  fanning out around the body, low spikes splaying at the feet, lightning crawling over the body, debris and motes
  rising and a pulsing ground ring; gold with blue lightning by default, any colours through `palette` (`accent`
  colours the lightning). Two more generated texture sheets make the shapes: `spike` (barbed flame spikes) and `bolt`
  (jagged lightning arcs); upload and record them for the intended look, as built-in textures stand in until then.
  The preview draws recorded sheets from their own pixels and names sheets still to record
  ([ADR-030](docs/adr/ADR-030-power-aura-spike-and-bolt-sheets.md)). How it looks in Studio is unverified (VERIFY
  step 14.9).
- **VFX**: `vfx_build mode="preview"` returns PNG frames of an effect, simulated from its compiled timeline as
  VfxPlayer plays it, so agents and owners can look at timing, layering, silhouette and colour and revise before
  Studio ([ADR-029](docs/adr/ADR-029-vfx-preview-frames.md)). Views from behind the player, front, side and top, any
  quality tier, chosen frame times, and written templates by file; `write: true` saves the sheet under
  `assets/vfx/previews`. It approximates Roblox's renderer and lists what it leaves out; how close it is to Studio is
  unverified (VERIFY step 14.8).
- **VFX**: every `mutation-aura` variant is a power-up flame sheath: velocity-aligned fire tongues rising around the
  target, wider wisps closing them into one silhouette, an inner glow and a flickering light, with crackle and a
  pulsing ground ring as rarity climbs. Each variant has its own signature (for example legendary's rays above the
  head, shadow's light-absorbing smoke flame with a violet rim, galaxy's nebula), not only its colour
  ([ADR-028](docs/adr/ADR-028-mutation-aura-power-up-sheath.md)). Names and API are unchanged; the aura is taller, so
  scale it down on small pets. Rebuild written templates to pick it up. How it looks in Studio is unverified (VERIFY
  step 14.3).

## 0.2.0 (2026-12-08)

- **VFX**: VFX QA's peak particles follow the timeline: bursts at different times add up while their particles live,
  looping `every` bursts repeat, and rate emitters count only while enabled; `peakByQuality` gives the peak per
  quality tier for phones ([ADR-026](docs/adr/ADR-026-vfx-impact-timing-and-timeline-aware-peak.md)). `fireworks` was
  under-counted (71 of 145). Flashes reach full size on the first frame and rings expand with ease-out in every preset
  built on them; `hit-spark` gains a readable ring, `slash-arc` a white-hot core and a tail-first dissolve with no
  leftover sliver, `impact-shockwave` a contact flash, echo ring and delayed dust, `explosion` smoke that swells behind
  the fire, `energy-beam` impact sparks on its moving end (`followTarget` on a point particle emitter), and
  `dash-trail` the spark streaks its description promised. Rebuild written templates to pick these up. How they look
  in Studio is unverified (VERIFY steps 14.2, 14.4, 14.6, 14.7).
- **Contributors**: the repository's rules live in `AGENTS.md`, read by Google Antigravity directly and by Claude Code
  through `CLAUDE.md`, with an engineering policy: correctness and safety first, then the simplest change that
  delivers the whole request at specialist quality ([ADR-027](docs/adr/ADR-027-agents-md-and-smallest-correct-change.md)).
  The `vfx` skill says an upgrade covers every variant it names.
- **Icons**: a ninth icon finish, `render` ([ADR-019](docs/adr/ADR-019-offline-3d-icon-renderer.md)): an offline 3D
  renderer with hand-built models of the 37 content icons, studio light, soft shading, materials and no outline, aimed
  at the look of ForgeGUI's item icons within the bands measured in
  [`docs/research/2026-12-07-forgegui-icons.md`](docs/research/2026-12-07-forgegui-icons.md). Other icons render as
  their drawing extruded. `3d` stays the default. How `render` icons look in Studio is unverified (VERIFY step 15).
- **Icons**: the atlas takes the game's colours ([ADR-022](docs/adr/ADR-022-icon-palette.md)): `gui_build
  mode: "icons"` accepts `icon_ink` and per-icon `icon_colors`, and reads `icon_palette` from `assets/ui/style.json`
  when they are not given; the manifest records the palette used. Malformed colours are refused, colours that change
  nothing are listed in `palette_notes`, and atlases rendered without a palette come out exactly as before.
- **Icons**: icon renders reuse what is already drawn ([ADR-023](docs/adr/ADR-023-icon-render-planning-and-cell-cache.md)).
  A dry run no longer renders the sheet unless it must compare pixels with a recorded upload, an unchanged write
  draws nothing, and a colour change redraws one icon: with the `render` finish at 128 px these went from about 12 s
  to under a quarter of a second. Finished cells are cached in memory and under `.rgblox/cache/icons/`; a first
  render takes as long as before.
- **Icons**: the `render` potion and sword reworked ([ADR-024](docs/adr/ADR-024-potion-sword-models-and-golden-icon-cells.md)).
  The potion is purple liquid under glass tinted in its `shade` colour instead of a pale, near-white flask (so in
  `render` its `light` colour no longer changes it, and `palette_notes` says so); the sword has its drawing's
  proportions and points the same way as in the other finishes. Every other icon is unchanged, which the tests now
  check for all 64 icons in all 9 finishes against reviewed fingerprints; `scripts/icon-review.mjs` draws icons
  before and after for review.
- **GUI**: modals in `gui_build`'s controller (`emit_controller: true`) are isolated
  ([ADR-021](docs/adr/ADR-021-modal-input-isolation.md)). Every panel straight under its screen that holds a
  `CloseButton` is a modal; while one is open, a dimmed backdrop under it takes clicks and taps, Escape and ButtonB
  close only the topmost modal (bound through `ContextActionService` and sunk, so the HUD does not hear them),
  gamepad focus stays inside and goes back on close, and everything is released when the screen goes. HUDs no
  longer take gamepad focus on start. Regenerate controllers written before. Checked on a Lune mock of the engine;
  how it behaves in a game is unverified (VERIFY steps 17.5 and 17.6).
- **Skills**: `game-ui-pipeline` ([ADR-020](docs/adr/ADR-020-game-interface-pipeline-skill.md)), the owner's
  whole-interface workflow: project analysis, a style spec and an asset registry under `assets/ui/`, an asset plan
  with RGblox's free offline sources first and paid generation only after the owner approves its cost (also rule 8),
  native `gui_build` screens with the controller's modal handling, phone, tablet and desktop checks, a screenshot
  comparison with the reference, and a report that marks each item Generated, Imported, Implemented, Tested or
  Verified. Each status needs its recorded evidence: static checks make an item Implemented, a passing playtest (or
  Lune specs, reported as headless) Tested, and only the owner's recorded acceptance Verified; a change sends an item
  back. Approvals of paid or quota generation are recorded per plan item, and a retry or a variation needs a new
  one. Every phase ends with a "done when" check. 24 skills.
- **Skills**: descriptions say when to load the skill, not only what it covers
  ([ADR-025](docs/adr/ADR-025-eval-workspace-and-trigger-first-descriptions.md)), small edits included.
  `studio-safety` loads as soon as the user asks for something that changes the place or the account (running Luau
  in Studio, inserting a free model, generating, uploading, Open Cloud writes, saving or publishing), before tools are
  checked, and `assets` brings it along; "generate a mesh" goes to `assets` (with `model_build` offered as the free
  alternative), button and menu sounds to `sfx`, which makes sounds without asset ids; `token-saver` loads when the
  user asks for terse replies, `luau-core` before the first edit, `game-ui-pipeline` before asking for reference
  images that did not arrive. `perf` answers with the reproduction and measurement plan first; `assets` tells a user
  without Studio what it will do once connected; `selftest` stops after a declined guard prompt and says what it
  would have touched.
- **Skills**: `/rgblox:pull` shows the dry run, asks and ends its turn: the slash command is not a yes to the writes
  (runs had confirmed pulls unasked, which RGblox's guard stopped). `playtest-qa` says how to report a run (failing
  step, console lines, screenshot paths, the file and line to fix); `vfx` covers phone quality tiers itself and names
  the `vfx_build` call it reports; `token-saver`'s `c:` replies are one code block and nothing after it, with a file
  only when one is named; `studio-safety` sends uploads, inserts and generation to `assets` for the steps.
- **Hooks**: in Claude Code, a prompt that starts with an RGblox shorthand (`c:`, `fx:`, `/code` ...) gets one line
  telling Claude to load `rgblox:token-saver`, which defines it (ADR-025). Antigravity keeps its rules file. When the
  guard asks in auto or dontAsk mode, its reason now names the session's mode.
- **Server**: `rgblox_status` adds `guard_note`, a line saying when the guard in its mode still asks: `bypass` asks
  unless Claude Code runs with bypass permissions, which an "RGblox handoff" note on each prompt and dry run shows;
  without that note the agent waits for the user's yes. `guard` keeps its values.
- **Evals**: trigger cases start in a copy of a small game, `evals/fixtures/obby-rush` (run with `--scaffold`), and
  `outcome-verify` and `outcome-playtest-qa` in that game with the faults they ask about (`obby-rush-bugs`); the
  mocks of RGblox's tools describe those folders as the real tools do, and `/rgblox:init`'s cases an empty folder
  with the named game open in Studio, which `tests/eval-mocks.test.ts` checks. Two unrelated-coding prompts must not
  load `game-ui-pipeline` (282 cases). The last full run passed 269 of 282; results and the remaining misses are in
  [`evals/README.md`](evals/README.md).

## 0.1.0 (2026-12-07)

First release, at the owner's request. It is the `0.1.0-alpha.0` line, finished, with the fix below.

- **Studio sync**: `studio_diff`, `studio_push` and `studio_pull` with a dry run by default, a `plan_hash` confirmation
  and snapshots for undo; a selftest in a temporary folder.
- **Checks**: a headless Luau ladder (StyLua, selene, luau-lsp, Lune), playtest scenarios, project inspection and
  validation, Rojo builds (Rojo is optional).
- **Builders**: 3D models, GUI (themes, styles, palettes, screen templates, 64 original icons), worlds and terrain,
  character animation (clips, AnimGraph, IK), VFX and SFX, each with its own QA rules.
- **Plugin**: 21 MCP tools, 23 skills, 5 agents, token-saver shorthands, and hooks: a fail-closed guard before Studio
  writes that hands off in bypass permissions ([ADR-012](docs/adr/ADR-012-guard-handoff-mode.md)), and Luau formatting
  and linting after edits. One plugin folder serves Claude Code and Google Antigravity.
- **Fixed**: installed copies never updated, because the plugin's version never changed; a copy from before ADR-012
  kept asking before running code under bypass permissions (owner report R5). The version now follows the plugin's
  files, and `rgblox_status` and the doctor show which copy is installed.
- **Plugin directory**: the plugin folder's README says what RGblox runs, reads, writes and sends, and CI runs the
  directory's pre-checks ([ADR-018](docs/adr/ADR-018-release-and-plugin-directory.md)).

What is proven, and what is not yet: [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md). Studio behaviour beyond the
owner reports stays unverified until [`docs/VERIFY-ON-DESKTOP.md`](docs/VERIFY-ON-DESKTOP.md) is run.

### Updating from 0.1.0-alpha.0

Claude Code kept copies installed before 2026-12-07 on `0.1.0-alpha.0`. Update once in a terminal, then restart
Claude Code:

```
claude plugin marketplace update rgblox
claude plugin update rgblox@rgblox
```

Google Antigravity: update RGblox through its plugin manager, or run the README's install command again.
