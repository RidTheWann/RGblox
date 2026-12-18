# Verify RGblox on Live Roblox Studio (Claude Code & Google Antigravity)

Everything in this file needs a real Roblox Studio, so it cannot run in CI. Each step lists the exact action and the
expected result (using `/rgblox:<cmd>` in Claude Code or `/<cmd>` in Google Antigravity). Record results in the Results table below (or paste the `selftest` output). Until a row is
filled in, the capability it covers stays **unverified** in `docs/CAPABILITIES.md`, except for what an owner report
(the last table) shows.

Use a scratch place for steps 4-8 (File > New > Baseplate, then File > Save to File once so `save_place` would work).

## 0. Prerequisites (one time)

1. Node.js 22 or later: `node --version` prints `v22.x` or higher.
2. Claude Code Desktop up to date (Claude Code >= 2.1.295: the guard's `onFailure: "block"` needs it).
3. Roblox Studio installed and signed in. In Studio: **Assistant > ... > Manage MCP Servers > Enable Studio as MCP
   server** turned on.
4. Recommended: Roblox's official plugin (`/plugin` -> search "Roblox Studio" -> install). RGblox works without it in
   stdio mode, but playtests and inspection use its tools.
5. Optional toolchain: Rokit, then in a game folder `rokit install` (StyLua, selene, luau-lsp, Lune).

## 1. Install

```
/plugin marketplace add RidTheWann/RGblox
/plugin install rgblox@rgblox
```

Expected: install succeeds; `/mcp` lists `plugin:rgblox:rgblox` as connected. `/plugin` shows RGblox with 25 skills,
12 agents, hooks and 1 MCP server (21 tools).

## 1b. Update an older install (ADR-017)

Until 2026-12-07 RGblox's version was always `0.1.0-alpha.0`, so Claude Code never replaced a copy installed before
then. In a terminal:

```
claude plugin marketplace update rgblox
claude plugin update rgblox@rgblox
```

Expected: `Plugin "rgblox" updated from 0.1.0-alpha.0 to 0.1.0+<12 hex digits>` (or "already at the latest version"
with that same `+<hash>` version; a copy updated between the fix and the release shows `0.1.0-alpha.0+<hash>` first). Restart Claude Code. The doctor table (step 2) shows the same version as
`plugins/rgblox/.claude-plugin/plugin.json` on GitHub's main. After a later RGblox change, the same commands update
again. Antigravity: update or reinstall RGblox and record what its plugin manager did (its manifest keeps the base
version, `0.1.0`).

## 2. Doctor

In any folder: ask "check my RGblox setup" (or `/rgblox:doctor`).

Expected: a table. Node OK. Transport `stdio` (if `plan-only`, Studio's `mcp.bat`/`StudioMCP` was not found).
Studio reachable with your open place listed. `studio_tools.missing` is empty.

## 3. New game folder

In an empty folder: `/rgblox:init new SmokeTest`, then `rokit install` if you use Rokit.

Expected: `rgblox.json`, `default.project.json`, `src/server|client|shared`, `tests/`, `CLAUDE.md`, config files.
`project_validate` reports no errors. Ask "verify my game": `verify_static` passes (steps may be `skipped` only if a
tool is missing; first `analyze` run asks to download the pinned Roblox definitions).

## 4. Selftest (core write paths)

With the scratch place open: `/rgblox:selftest`.

Expected: RGblox's guard shows an `ask` prompt labelled `[plugin:rgblox]` for `studio_selftest`; approve. All checks
pass except possibly `write.multi_edit.update` (`n/a` if Studio's `multi_edit` schema is not recognized; the report
then includes the real schema; send it to the maintainer). Record `facts.executeLuauSourceWritePath`
(`ScriptEditorService` or `Source`) and `facts.changeHistoryRecording`. `ServerStorage` contains no
`RGbloxSelftest_*` folder afterwards.

## 5. Push, idempotence and read-back

In the SmokeTest folder with the scratch place open: `/rgblox:push`.

Expected: dry run lists 6 creates (Server, Server.Main, Shared, Shared.Greeting, Client, Client.Main) and no
deletes; approve; result `verified: true` and a snapshot id. Studio shows `ServerScriptService.Server.Main`
etc. Each instance has the attribute `RGbloxManaged = true`. Run `/rgblox:push` again: "nothing to push".

## 6. Studio Undo and RGblox undo

1. Change `src/shared/Greeting.luau` (e.g. `Hello` -> `Hi`), `/rgblox:push`, approve.
2. In Studio press Ctrl+Z (Cmd+Z) once. Expected if `changeHistoryRecording` was true: the source of `Greeting`
   returns to `Hello` in one step. Record what happened.
3. Push again, then ask "undo the last push": Claude uses `snapshot_restore` (dry run, then confirm). Expected:
   Studio's `Greeting` is back to the previous source; `studio_diff` then shows one update (the folder still says `Hi`).

## 7. Conflicts and pull

1. Edit `ServerScriptService.Server.Main` directly in Studio's script editor (add a comment) and save the script.
2. Change `src/server/Main.server.luau` in the folder too. `/rgblox:push`.
   Expected: the dry run reports a `changed-in-studio` conflict and refuses to apply.
3. `/rgblox:pull`: dry run shows `src/server/Main.server.luau` update; approve. Expected: the file now holds Studio's
   version; `studio_diff` is in sync.

## 8. Playtest

`verify_playtest` with `scenario: "tests/playtest/smoke.json"` (ask "run my playtest scenarios").

Expected: play starts and stops by itself; the scenario passes; a screenshot is saved under
`.rgblox/playtest/<run>/`. If `start_play` fails with "Cannot infer start_stop_play arguments", record Studio's
`start_stop_play` schema (from the selftest facts) and send it to the maintainer.

## 9. Guard hook

Ask Claude to run, with Roblox's own `execute_luau` (Edit): `return #workspace:GetChildren()`.
Expected: no RGblox prompt (Claude Code's own permission prompt may appear).
Then: `workspace.Baseplate:Destroy()`. Expected: an RGblox `ask` prompt ("this code deletes instances"). Deny it.
Then ask Claude to publish via Open Cloud. Expected: Claude declines; if it tries `open_cloud_invoke` POST to a place
versions endpoint, the guard **denies** it.

### 9b. Handoff under bypass permissions

Claude Code hands off only when the session runs with bypass permissions; every other mode, auto included, keeps
RGblox's prompts. Use a scratch place. Do step 1b first: a copy installed before 2026-12-04 has no handoff at all, and
before 2026-12-07 no update could replace it (owner report R5).

1. Start Claude Code in auto mode (or Manual). Repeat step 9's `workspace.Baseplate:Destroy()`. Expected: the RGblox
   `ask` prompt appears; in auto mode it ends with "RGblox's guard asks in every permission mode except bypass
   permissions". Deny it. Ask "check my RGblox setup": the doctor table shows guard `bypass`.
2. Start a new session with bypass permissions (`claude --dangerously-skip-permissions`, or Shift+Tab to
   "bypass permissions" after starting with `--allow-dangerously-skip-permissions`). Repeat item 1. Expected: no RGblox
   prompt; the code runs. Undo in Studio afterwards.
3. Still in bypass: ask for a publish through Open Cloud. Expected: still denied by the guard.
4. Still in bypass: change a script and `/rgblox:push`. Expected: Claude shows the plan and applies it without asking
   for a yes, with no RGblox prompt. Then edit the same script in Studio, change it in the folder too, and push again:
   Claude settles the conflict itself (pull or `force`) and reports it with the snapshot id, without asking. Record
   whether Claude mentioned RGblox's handoff note.
5. Press Shift+Tab to leave bypass mid-session and push another change. Expected: the RGblox prompt is back.
6. Antigravity: start it with `RGBLOX_GUARD=handoff` in its environment and repeat items 2-4 (expected the same; the
   doctor table shows guard `handoff`), then without it (expected: prompts as in step 9).

## 10. Coexistence

With both Roblox's plugin and RGblox enabled, after steps 4-8: ask Claude to call Roblox's `list_roblox_studios` and
`get_studio_state`. Expected: both answer normally while RGblox's own connection is also active (Studio's MCP panel
shows two connected clients). If Studio refuses the second connection, set the environment variable
`RGBLOX_TRANSPORT=plan-only` for Claude Code and repeat step 5: RGblox then returns payloads that Claude submits
through Roblox's tools.

## 11. Multiple Studios

Open a second place in another Studio window. Run `studio_diff` without naming a target.
Expected: RGblox refuses with "will not guess" and lists both. With `studio_id`, it works.

## 12. Builders: GUI and 3D render

In the SmokeTest folder: ask for a HUD (`ui: coin HUD with shop button, cartoon theme`) and a prop
(`3d: stylized treasure chest`). Both tools dry-run first; approve `write: true`, then `/rgblox:push` and approve.

Expected: the GUI appears under `StarterGui` and on screen in Play (F5) at phone, tablet and desktop sizes (Studio's
device emulator); the prop appears in `Workspace.Map` at R15 scale with no z-fighting. Record the project mode and file
format (`.model.json` or Luau builder) used.

## 13. Character animation

1. Ask `a: locomotion and brawler packs, snappy, with an AnimGraph`. Approve the writes, then `/rgblox:push`.
2. Play (F5). Expected: the default `Animate` script is disabled; idle, walk and run blend by speed; jumping and
   falling switch states; no errors in Output. Record whether clips played from the temporary Studio ids
   (`KeyframeSequenceProvider`).
3. In the client command bar during Play:
   `require(game.ReplicatedStorage.Shared.RGblox.AnimGraph).get(game.Players.LocalPlayer.Character):playAction("Punch")`.
   Expected: the punch plays over locomotion; the `Hit` marker fires once (with step 14 done, a hit spark appears at
   the right hand).
4. Ask `a: IK with foot planting and camera look-at`, push, Play on a slope. Expected: feet follow the ground and the
   head follows the camera within its limits.
5. Optional: publish one clip (right-click > Save to Roblox), paste its id into the generated config, push, and play
   in a published test server. Expected: the clip plays there too.

## 14. VFX

1. Ask `fx: bundle hit-spark, explosion, mutation-aura mythic, energy-beam, rain, slash-arc, impact-shockwave`.
   Approve the writes, then push.
2. Play (F5). In the client command bar (each line below is one run; locals do not survive between runs):
   `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) V.play("explosion", workspace.Baseplate.Position + Vector3.new(0, 6, 0)) task.delay(5, function() print(V.activeCount()) end)`.
   Expected: core flash at full size on the first frame, rising fire, debris, ring, light and camera shake; the
   smoke swells up behind the fire about 0.1 s later (it does not cover the flash); then `0` printed.
3. `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) local h = V.play("MutationAuraMythic", game.Players.LocalPlayer.Character, { follow = true }) task.delay(8, function() h.stop() end)`.
   Expected: a crimson flame sheath rises around the body and past the head, one silhouette rather than loose dots,
   with tips burning dark, embers, crackling streaks, a ground ring about once a second with a surge of flame, and a
   flickering light. Record whether the tongues read as flames from the front, the side and above. The aura follows
   the character while you walk and fades out after 8 seconds. Repeat with two more variants built the same way (for
   example `MutationAuraCommon` and `MutationAuraShadow`, the latter over a bright floor): they must differ by more
   than colour. Run it again after
   `require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer).setQuality("low")`: visibly fewer particles (quality
   applies to new plays). `setShakeEnabled(false)` stops the explosion's shake.
4. `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) V.play("slash-arc", game.Players.LocalPlayer.Character.HumanoidRootPart.CFrame)`.
   Expected: a crescent that bulges in front of the character and stays readable from any camera angle, not a vertical
   band (owner report R2): a white core inside a coloured arc, sparks streaking forward, and the arc thinning from
   its tail to its leading edge with no sliver left when it ends. Orbit the camera and run it again.
5. Record the frame rate in the Studio performance stats with the aura and rain playing.
6. `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) local p = workspace.Baseplate.Position + Vector3.new(0, 1, 0) V.play("impact-shockwave", p) task.delay(1, function() V.play("hit-spark", p + Vector3.new(0, 4, 0)) end)`.
   Expected: a contact flash and light pop, a flat ring with a second ring right behind it, dust lifting just after,
   then a hit spark whose small ring is still visible from about 60 studs. Repeat over a bright floor or sky
   (for example `game.Lighting.ClockTime = 12` near a white part): both stay recognisable.
7. `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) local c = game.Players.LocalPlayer.Character local h = V.play("energy-beam", c.HumanoidRootPart, { follow = true, to = workspace.Baseplate.Position + Vector3.new(20, 1, 0) }) task.delay(4, function() h.stop() end)`.
   Expected: spark streaks splash where the beam lands while you walk, and everything fades after 4 seconds.
8. Ask Claude for `vfx_build mode="preview"` of `explosion` (`ground: 0`), `slash-arc` and `mutation-aura` `mythic`
   with `write: true`, then play the same three in Studio as in 2 to 4 and take a screenshot near each preview frame's
   time from a similar camera. Record, per effect, where the preview misleads: size, colour, brightness, shape of the
   flame and smoke textures, beam look. Expected: timing, layering, silhouette and colour order match; textures and
   glow differ (the preview approximates them, ADR-029).
9. `vfx_build mode="textures" write=true`; upload `spike.png`, `bolt.png`, `shard.png`, `dot.png` and `ring.png`; record
   their ids; ask for `power-aura` and push. Then
   `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) local h = V.play("power-aura", game.Players.LocalPlayer.Character.HumanoidRootPart, { follow = true }) task.delay(8, function() h.stop() end)`.
   Expected (ADR-030): a gold sheath of sharp barbed spikes rising and fanning out to about twice the character's
   height, low spikes splaying from the feet, thin blue lightning arcs flickering over the body, a ground ring about
   every 0.7 s with a flame surge, a few rocks lifting off the floor, a flickering light. Record whether the spikes
   rise outward from the body (the Cylinder emission assumption) or sideways, and compare with
   `vfx_build mode="preview" preset="power-aura"`. Repeat with `palette` `{"primary":"#5fe3ff","secondary":"#1f6bff","accent":"#ffffff"}`
   (a blue aura with white lightning), and record the frame rate with two auras playing.
10. Record `swoosh.png` (as in 9) and ask for `cross-slash`; push, then
    `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) V.play("cross-slash", game.Players.LocalPlayer.Character.HumanoidRootPart.CFrame)`.
    Expected (ADR-031): two diagonal blades cut an X in front of the character, the second a beat after the first,
    each with a hard bright edge and a streaked body (not a flat band) that thins from its tail; a flash and ring
    where they cross. Record which side of each blade the bright edge is on (the preview assumes the texture's top on
    the beam's left seen from its tail) and compare with `vfx_build mode="preview" preset="cross-slash"`.
11. Record `ink.png` too and ask for `ground-eruption`; push, then
    `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) V.play("ground-eruption", workspace.Baseplate.Position + Vector3.new(0, 0.5, 0))`.
    Expected (ADR-031): a flash and a fan of sharp spikes burst up, dark ink strokes fly up just after (dark, not
    glowing), two crescent arcs sweep over, rocks and sparks fall back, dust rolls out and a flat ring crosses the
    floor; everything is gone after about a second. Repeat with an orange `palette`.
12. Ask for `star-burst`; push, then
    `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) V.play("star-burst", workspace.Baseplate.Position + Vector3.new(0, 4, 0))`.
    Expected (ADR-031): a white flash with a cross of four sharp blue rays that pull back in (the horizontal pair last),
    big spinning stars and small twinkles flying out, a dome arc sweeping over and a ring; it reads from about 60
    studs. Orbit the camera: the rays keep facing it.
13. `vfx_build mode="textures" write=true`; import the seven `.obj` files it writes (`swirl`, `tornado`, `crescent`,
    `vortex`, `shock-ring`, `drill`, `strokes`) as meshes, record each id (`mesh` + `asset`), make sure `swoosh` is
    recorded, then ask for `swirl` and `lightning-tornado` and push. Then
    `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) V.play("swirl", workspace.Baseplate.Position + Vector3.new(0, 0.5, 0))`.
    Expected (ADR-032): three wind bands spiral up and outward while turning, with streaks and dust; every band is
    visible from both sides. Record the bands' size against the character (the build assumes about one stud per OBJ
    unit), which side of each band is bright (the build assumes the UV v of the OBJ matches the `swoosh` sheet) and
    whether they turn smoothly.
14. `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) local h = V.play("lightning-tornado", workspace.Baseplate.Position + Vector3.new(0, 0.5, 0)) task.delay(8, function() h.stop() end)`.
    Expected: a funnel of twisting strands turns on the spot with bolts striking down, arcs, sparks and debris, and
    fades out when stopped. Record how bright the meshes look (`VertexColor` above 1) and the frame rate.
15. Ask for `crescent-wave`, `drill-thrust`, `lightning-dash`, `streak-slash` and `ground-vortex`; push; play
    `crescent-wave` with `V.projectile("crescent-wave", from, to)` and the others with `V.play` at the character's
    `HumanoidRootPart.CFrame` (`ground-vortex` on the floor). Expected: a crescent blade flies along its path; a
    drill grows forward and spins with a vortex at its tip; a bolt dashes through a line of rings; claw strokes sweep
    and turn; a spiral turns on the floor. Compare each with `vfx_build mode="preview"`.
16. Repeat 15 with `variant: "ink"` on a bright map, and play `mutation-aura` `sparkle`, `cloud` and `blaze` on the
    character. Expected: ink versions read as dark brush shapes with a red accent, not as glow; the auras look like
    cross flares with stars, a puffy cloud with stars, and a tall flame pillar.
17. Ask for `vfx_build mode="presets"` and check that presets come hardest first with a `craft` level. Bundle and
    push a sample of reworked presets: `hit-spark`, `explosion`, `magic-aura`, `portal`, `level-up`, `rain`,
    `dash-trail`; play each. Expected (ADR-033): each reads as layered and staged (a flash first, then sparks, rings,
    dust or embers a beat later; loops pulse), not as one puff; compare with a screenshot of the same preset before
    this change if you have one, and with `vfx_build mode="preview"`.
18. Bundle and push `sword-storm`, `meteor-strike`, `black-hole`, `earth-spikes`, `shield-break`, `revive` and
    `wind-slash` (record `swoosh`, `strokes`, `shock-ring` and `vortex` first); play the one-shots in front of the
    character and `black-hole` on its own. Expected: four cuts then a spinning claw; a meteor falling 40 studs and
    landing on the flash; a dark core inside a turning ring; spike rows racing out; a bubble shattering; a pillar of
    light with feathers; a pale blade with leaves.
19. Play the basic loops `sparkle`, `dust-motes`, `ember-float`, `falling-leaves`, `bubbles` and the `ink` variants
    of `cross-slash`, `ground-eruption`, `star-burst` and `power-aura` on a bright map. Record the frame rate with
    `falling-leaves`, `rain` and `snow` playing on a phone or the low tier.
20. Build an animation pack with a sword slash so `TrailOn`/`TrailOff` play `weapon-trail` on the right hand, and play
    `dash-trail` on the `HumanoidRootPart` while the character dashes; record `swoosh` first. Expected (ADR-049): the
    blade trail is a tapered fan face-on and a thin line edge-on, as `vfx_build mode="preview"` draws it; during the
    dash the character stays visible inside a see-through streak with two thin shoulder rails. Record whether the
    trails follow the real motion and how they compare with the preview's stand-in swing and travel.
21. With the same pack (ADR-050), check that `TrailOn` plays `weapon-trail` on `RightGripAttachment`: the blade trail
    leaves the fist along a held sword, not up the forearm, the edge line outlives the body and sparks fly with the
    swing. Hold `cast` so `charge-up` plays on the hand: streaks converge on a white core inside a halo, and the ring
    must not cover the face. Play `burn` on the `HumanoidRootPart`: the tongues wrap the torso, hips and arms with dark
    smoke above, and the head stays visible. Repeat `burn` and `charge-up` on the low tier.
22. AETHERFORGE sweep (ADR-052): build a graph with `actions: ["sword-sweep"]` and
    `vfx_build bundle=["weapon-trail:aether", "blade-hit"] write=true`, give the character a sword Tool and play the
    sweep. Expected: the blade swings level at chest height from front-left to far right; the aether trail (cyan body,
    white edge, violet wake) leaves the fist along the blade; at contact `blade-hit` flashes on the blade about 2.8
    studs from the fist, not at the hand. Record the grip's real orientation (does +Y run up the blade?), and repeat
    with `sword-slash` (its `Hit` now plays `blade-hit` too).
23. `vfx_build mode="textures" write=true`, import `dome.obj` and `shock-ring.obj`, record both ids
    (`vfx_build mode="textures" mesh="dome" asset="rbxassetid://<id>" write=true`), then
    `vfx_build preset="ultimate-impact" write=true` and play it on flat ground. Expected: the column narrows onto the
    spot for 0.35 s without hiding the character; the core detonates under a vertical lance; the dome rises from the
    ground (not half buried: Roblox may re-centre an uploaded mesh on its bounds) and the rings race out at 0.42 s;
    the cracks hold and cool to dark; smoke and gold embers follow. Record the frame rate on a phone or the low tier,
    whether the gold reads as gold under bloom, and the shake.
24. Use the `groundImpact` snippet in `references/vfxplayer-runtime.md` on a slope: the dome and cracks should lie on
    the slope's surface.
25. AETHERFORGE dash (ADR-053): `vfx_build preset="aether-dash" write=true`, then play it through the
    `aetherDash` snippet in `references/vfxplayer-runtime.md` while the character dashes (an R15 with accessories or
    armour if you have one). Expected: twin thin rails at the shoulders and a wake behind the torso from launch to
    brake, the character readable throughout; shards and gold sparks stream back; two translucent ghosts at most,
    gone in about 0.25 s; dust at launch and a skid at the brake. Record the frame rate with several players dashing,
    and repeat on the low tier (no ghosts; rails and wake whole).
26. AETHERFORGE transformation: import and record `orbit-ring.obj` (`vfx_build mode="textures"`), then
    `vfx_build preset="aether-transform" write=true` and play it through the `transform` snippet. Expected: the seal
    pulls in and expands under the boots (not floating, not half buried), the sheath rims the armour without hiding
    it, plumes rise from the shoulder tops beside the head (the head stays clear from the game camera), the gold
    and cyan rings pop in at about 1 s and orbit visibly (the gaps turn), the burst flashes gold with a light pulse and a small FOV kick, then a calm loop from about 2 s. Record
    whether the face and front stay readable, the frame rate on a phone, the low tier (fewer plumes, no lightning
    beams, ring and sheath kept), and that stopping the handle removes the Highlight.
27. AETHERFORGE sword slash library (ADR-054): record the generated sheets and `orbit-ring.obj`
    (`vfx_build mode="textures"`), then build and play each of the twenty slashes (`razor-crescent` to
    `cosmic-slash`) on a character's HumanoidRootPart, timed with a sword swing. Expected: each arc in front of the
    character on the swing's path, thinning tail first; the character's head readable from the game camera
    (`void-slash` especially); `rift-slash` a lens with flat pointed ends, not a round eye; `holy-slash`'s halo and
    `cosmic-slash`'s astrolabe turning; `venom-lash`'s tendrils and `void-slash`'s bow visibly moving. Fly
    `piercing-wave` with `VfxPlayer.projectile`. Record the frame rate on a phone and the low tier.

## 15. GUI icons and the icon atlas

1. Ask `ui: shop with item icons, a close button and a coin pill`. Approve `write: true`, push, and look at the screen
   at phone, tablet and desktop sizes. Expected: native icons are square flat shapes in the right places, the close
   and plus glyphs are centred, half shapes (the lock's shackle, the play triangle) are cut cleanly, and the QA lists
   one `icon-atlas-missing` warning.
2. Ask Claude to render the icon atlas (`gui_build` `mode: "icons"`, `write: true`). Expected:
   `assets/ui/icons/icons.png`, `icons.json` and 64 SVGs. Open the PNG: 3D icons seen from the top left (light from
   the top left, thin top and left walls, a navy outline, white glints on content icons, grey system icons), nothing
   cut off at cell edges.
3. Upload the PNG with Roblox's `upload_image` (the guard asks: the upload is permanent), then have Claude record the
   id (`atlas_image`, `write: true`). Rebuild the GUI and push. Expected: each icon is one `ImageLabel` showing the
   right cell, sharp at phone and desktop sizes, with no neighbouring cell bleeding in; one-colour icons take the
   colour of the text beside them and keep their light and dark sides; at phone size the slab and glints still read
   (not muddy); no `icon-atlas-missing` warning.
4. Record whether buttons with a leading icon keep their label beside the icon at all three sizes (`UIFlexItem`),
   in the default theme and in a glossy theme such as `glam`, and on a 9-slice button (its text is a `Label` child);
   and whether the gear's hole on a glossy icon-only button matches the button colour behind it.
5. In the atlas from 3, look at `cart`, `play`, `pause`, `refresh` and `swap` on a light and a dark panel (ADR-047).
   Expected: play is white like pause. The six upgraded icons (ADR-048) read at phone size:
   `trophy` (gold goblet with a "1"), `cash` (stack of notes with a band), `cart` (red basket), `settings` (pale gear
   with a dark hole), `swap` (red top arrow, white bottom arrow), `refresh` (pink and white arrows).
6. Render an atlas of extended icons (`icons`: `apple`, `axe`, `piggy-bank`, `castle`, `fish`, `unlock`, `chat` and a
   few core ones; `write: true`), upload it and record its id as in 3. Use the icons in a shop and a HUD. Expected:
   each reads as its object at phone size in the `pack` finish; the banana, bow and wand lean to the top left; a
   plain `mode: "icons"` render still holds only the 64 core icons. Record any icon that reads as something else
   (ADR-034).
7. Render a second atlas of stage-2 extended icons at `icon_cell` 96 (`icons`: `undo`, `calendar`, `compass`, `safe`,
   `ice`, `paint-brush`, `anchor`, `teddy`, `ghost`, `dna`, `portal`, `basketball`; `write: true`), upload it and use
   the icons in a shop and a HUD. Expected: each reads as its object at phone size in the `pack` finish; the anchor
   stays visible on a mid-grey panel; the paint brush points to the top left. Record any icon that reads as something
   else (ADR-034).
8. Render the whole set at `icon_cell` 64 (`icons`: all 246 names from the dry run; `write: true`), upload it and
   use stage-3 to stage-5 icons in a shop, a HUD and a settings screen (`caret-down`, `back`, `skip-next`, `users`,
   `token`, `backpack`, `lucky-block`, `chess-knight`, `avatar`, `rebirth`, `net`, `ruby`, `topaz`, `kettlebell`,
   `satellite-dish`, `galaxy`). Expected: one 1024 px sheet; each reads as its object at phone size in the
   `pack` finish; the net reads as a bug net, not a strainer; the topaz reads as a gem, not a drop. Record any icon that
   reads as something else (ADR-034).

## 16. GUI styles and palettes

1. Ask `ui: shop` five times with the themes `simulator` (chunky), `cartoon` (sticker), `scifi` (tactical),
   `cyberpunk` (neon) and `cozy` (soft), plus once with `{ "base": "minimal-dark", "style": "pixel" }`. Push each and
   look at it. Expected: chunky has dark outlines and a hard shadow straight down; sticker has white rims and a soft
   shadow; tactical has square corners and an accent line along the left edge of the panel; neon glows in the
   accent colour around panels and buttons; soft has no outlines; pixel has square corners, a shadow down and to the
   right and the pixel font in titles. Record whether shadows show around `CanvasGroup` panels and toasts or are cut
   off, and whether any shadow looks offset from its surface.
2. In `glam`, check a text-only button and an icon button: the text-only button has the gloss highlight; the icon
   button shows its icon and label side by side, with nothing pushing them aside.
3. Ask for the shop in your game's own colours (`palette_from` with one to three hex colours). Expected: the accent
   is exactly your colour, all text is easy to read, and success, warning and danger keep green, amber and red.
4. Look at rounded elements inside rounded panels (slots in the grid, buttons in a header): inner corners should
   look concentric, never rounder than their container.

## 17. GUI screens

1. Ask `ui:` for the `main-menu`, `pause`, `results`, `codes` and `rebirth` screens in one theme (for example
   `simulator`), push each, and look at it in Studio's device emulator as a phone in landscape, a tablet and a 1080p
   screen. Expected: nothing overlaps or runs off the screen; the game title uses the theme's display font and the
   tagline its body font; PLAY on the main menu and RESUME on the pause screen are the biggest buttons.
2. On `results` and `rebirth`, look at the bars: each label starts to the right of the bar's icon and stays readable;
   the level bar is in the accent colour and the rebirth cost bar is amber.
3. Open `hud` and `combat-hud` in the phone emulator: the bars on the left stay clear of the hotbar and the ability
   bar along the bottom.
4. On `codes`, click the text box: it reads "Enter code" until you type, and the status line under REDEEM stays empty
   until your own script writes the server's answer into it.
5. Ask for a whole interface (`game-ui-pipeline`), for example "HUD, shop and settings for my simulator, in one style".
   Expected: before generating or writing anything, Claude presents a plan (screens, assets by source, the cost of
   anything paid) and asks; once approved it writes `assets/ui/style.json` and `assets/ui/registry.json` beside the
   screens, records any approval of paid or quota generation in the registry, and its report calls no screen
   Verified until you have looked at it in Studio and said you accept it. Give the shop a `DisplayOrder` above the
   HUD's (`blueprint: { "displayOrder": 10 }`), write both with `emit_controller: true`, push, and play. With the shop
   open, click and tap where HUD buttons sit behind it: nothing behind reacts. In first person the mouse is free while
   it is open. After closing, the dimmed backdrop is gone and the HUD reacts again. Record what got through, if
   anything.
6. Modal keys and focus (ADR-021; responsible code: `packages/mcp-server/src/core/gui-controller.ts`). Use the
   screens from 5, plus a second modal screen with a higher `DisplayOrder` (for example `codes` at 20) and its
   controller.
   - Gamepad: at spawn, the HUD has no selection and the character moves and jumps. Open the shop: focus lands on
     its first content button, never on the HUD. Press ButtonB once: the shop closes on that one press and focus
     returns to where it was before (or to nothing). Expected failure mode, if any: two presses needed.
   - Open the shop, then `codes`. Press ButtonB: only `codes` closes. Press again: the shop closes. Press again:
     whatever the HUD binds to ButtonB runs (nothing ran before).
   - Keyboard: same with Escape. Record whether Roblox's own menu also opens on an Escape that closed a modal, and
     whether it opens on the next Escape once every modal is closed.
   - Mouse: the red close button closes the modal; a click on the dim backdrop does not.
   - Set the shop's `ResetOnSpawn` to true, reset the character with the shop open, and repeat the ButtonB check:
     it still works once, and Escape/ButtonB are not swallowed after the shop is gone (open the Developer Console:
     no errors from the controller).

## 18. Sound kit and atlas

1. Ask `sfx: ui, pickups and movement packs plus a lofi lobby theme`. Check the dry run (QA `A`, the silent cues
   listed), approve `sfx_build mode="render" write=true`, and listen to `assets/sfx/sfx-atlas.wav` outside Studio.
2. Upload the WAV (Asset Manager > Import), then `sfx_build mode="record" asset="rbxassetid://<id>" write=true` and
   `sfx_build write=true`; push.
3. Play (F5). In the client command bar:
   `local S = require(game.ReplicatedStorage.Shared.RGblox.SfxPlayer) S.play("coin") task.wait(1) S.play("level-up")`.
   Expected: each cue plays only its own slice of the atlas (no neighbouring sound before or after it).
4. `local S = require(game.ReplicatedStorage.Shared.RGblox.SfxPlayer) S.playMusic("lobby-theme", 2)`. Expected: the
   loop fades in and repeats with no click or gap at the loop point (listen for a minute); `S.setVolume("music", 0.2, 1)`
   lowers it smoothly; `S.stopMusic(2)` fades it out.
5. Before step 2 (atlas not recorded), `ui-click`, `jump` and `land` play their client sounds and `coin` stays silent.

## 19. 3D sound, listener and footsteps

1. With the kit from step 18, run `local S = require(game.ReplicatedStorage.Shared.RGblox.SfxPlayer) S.play("explosion", workspace.Baseplate.Position + Vector3.new(40, 4, 0))`
   while turning the camera. Expected: the sound pans with direction and is quieter far away.
2. Repeat with `SoundService.DefaultListenerLocation` set to `Character`, `Camera` and `None`. Expected: positional
   sound in all three (SfxPlayer makes a camera listener for `None`).
3. Add the `footsteps` pack, call `S.bindFootsteps(game.Players.LocalPlayer.Character)` and walk over Grass, Wood and
   Metal parts. Expected: steps at walking pace, a different sound per material, none while standing or jumping.

## 20. World lighting, wind and terrain

1. Ask `w: desert-canyon with terrain`. Push and run the lighting applier and the terrain script.
2. Expected: `Lighting.LightingStyle` and `PrioritizeLightingQuality` match the mood and `Technology` was not touched;
   `Workspace.GlobalWind` is set and grass and clouds drift with it.
3. Expected: smooth terrain inside the build box only; terrain the place already had outside the box is untouched.

## 21. 3D: welded, voxel and procedural models

1. Ask `3d: a welded treasure chest` and push. Unanchor nothing by hand; move the model with its PrimaryPart in a
   script. Expected: every part moves together and nothing falls apart in play mode.
2. Ask for a voxel creature. Expected: few parts, no flicker where faces meet.
3. Ask for the chest with `format: "procedural"` and push. Change `Color1` and `Detail` in the ProceduralModel's
   attributes and resize it. Expected: the model regenerates with the new colour, without detail parts, at the new size.

## 22. Animation: movement, martial, mage

1. Ask `a: graph with locomotion, movement-plus and martial packs, with sounds`. Push and play.
2. Turn on Shift Lock and walk backwards and sideways. Expected: WalkBack and the strafes play instead of the forward
   walk; turning Shift Lock off returns to the normal walk.
3. Swim in terrain water and sit on a Seat. Expected: Swim and Sit play. From the command bar,
   `require(game.ReplicatedStorage.Shared.RGblox.AnimGraph).get(game.Players.LocalPlayer.Character):setParam("crouching", true)`
   crouches; walking then plays CrouchWalk.
4. `...:playAction("Roll")` and `...:playAction("SpinAttack")`. Expected: one full forward roll and one full turn, no
   part spinning the wrong way. Set `Humanoid.BreakJointsOnDeath = false`, reset the character: Death plays and stays
   down. Footsteps and hits play their sounds.

## 23. VFX: new presets, wind, streaks, projectiles and texture sheets

1. Ask `fx: bundle rain, storm, stun-stars, burn, electric-shock, poof, loot-beam, fireworks, water-splash, charge-up`.
   Push and play each (`VfxPlayer.play`).
2. Expected: rain and storm fill their whole 60x60 and 70x70 area (not one point in the sky), drops and sparks are thin
   streaks along their travel, and with `Workspace.GlobalWind` set the rain slants with it.
3. `local V = require(game.ReplicatedStorage.Shared.RGblox.VfxPlayer) V.projectile("fireball", workspace.Baseplate.Position + Vector3.new(0, 5, 0), workspace.Baseplate.Position + Vector3.new(60, 5, 0), { arc = 6, impact = "explosion" })`.
   Expected: the fireball flies in an arc, faces its travel and explodes on arrival.
4. `vfx_build mode="textures" write=true`; upload `flame.png`, `star.png` and `smoke-puff.png`; record their ids; rebuild
   `burn`, `stun-stars` and `poof`. Expected: upright flickering flames, each star particle keeps one star shape (the
   frame may change slowly), puffs swell and break up over their life.

## 24. Playtest input steps and the subagent guard

1. Run a `verify_playtest` scenario with `move_to`, `keys` and `wait_until` steps. Expected: the character walks and
   jumps; `wait_until` passes once its condition holds and fails after its timeout.
2. A scenario `call` step naming a Studio tool outside the allowlist is refused without running.
3. Ask Claude to use Studio's `subagent`. Expected: RGblox's guard asks first (outside handoff).

## 25. PBR mesh assets and lookdev moods (ADR-035)

1. `model_build mode="meshes" write=true` (all three assets at 2048 px; the kit takes about a minute). Expected:
   `assets/meshes/manifest.json` and per asset `<part>.obj`, `<part>.glb`, `color.png`, `normal.png`,
   `roughness.png`, `metalness.png` (the kit also `tile-*.png`), every asset grade A.
2. Import `treasure-chest/body.glb` and `lid.glb` with the 3D Importer (one unit per stud). Expected: the sizes the
   importer shows match `size` in the manifest (body about 4.83 x 2.27 x 2.83 studs). Note whether the chest faces -Z
   (its lock toward the default camera) or needs turning. Upload the four maps as images.
3. `model_build mode="meshes" mesh_asset="treasure-chest" record={...}` with the uploaded ids, then `model_build
   mesh_asset="treasure-chest" format="luau" write=true`, push and run the builder. Expected: two MeshParts built by
   `AssetService:CreateMeshPartAsync` with a `SurfaceAppearance` each; the lid sits on the body and its pivot is on the
   hinge (rotate it about its pivot: it opens like a lid, not around its centre). Wood grain, iron bands, rivets and
   rust look as in `docs/evidence/2026-12-09-hifi-treasure-chest.png`; the normal map's relief is lit from the same
   side as the scene (a flipped green channel would invert the plank grooves).
4. Same for `wolf` (body and head) beside an R15 avatar. Expected: paws on the ground at the pivot, roughly knee to
   hip height on the avatar, head joined to the body without a gap. The wolf is the realistic one (ADR-057). Expected:
   - it reads as a grey wolf, not a fox or a plush toy;
   - the charcoal saddle, the pale ruff, the cream underparts and feet, the face mask and the dark claws show;
   - the eyes are amber;
   - the ruff and the tail break the silhouette into locks;
   - the fur's normal-map relief is lit from the scene's side.
5. Same for `dungeon-kit` (seven parts) and its room (`mesh_asset="dungeon-kit"`). Expected: 31 pieces meet on the
   4-stud grid with no gaps or overlaps, the four torches light the room, and the stairs climb away from the south
   arch. Create the suggested `MaterialVariant` from
   `tile-*.png` in MaterialService and check that its `StudsPerTile` matches the bricks.
6. `world_build mode="lighting"` with `lookdev-stage`, then `cinematic-day`, then `moody-night`. Expected: lookdev is
   neutral and bright enough to judge the maps; cinematic-day has a warm key and cool fill; moody-night is dark blue
   with fog and stars and the torch light carries the room. Studio shows no warning about the properties written.
7. Optional, with Blender: run the `mesh-pipeline` skill on a mesh of your own. Expected: the report imports with
   `model_build mode="meshes" report=...`, and the uploaded GLB matches its size and facing.
8. AETHERFORGE (ADR-051): `model_build mode="meshes" mesh_asset="af-vault-chest" write=true` (and
   `af-material-board`). Upload the parts and all five maps, `emissive.png` included, record them, build with
   `format="luau"`. Expected: the build warns `mesh-emissive-manual`; in Studio set each `SurfaceAppearance`'s
   `EmissiveMaskContent` to the emissive image, `EmissiveTint` white and `EmissiveStrength` about 2 to 4. Record:
   whether only the conduit, the sapphire veins and the M09 grooves glow (nothing else); which `EmissiveStrength`
   reads well in `lookdev-stage` and `moody-night`; whether the chest is 4.2 x 3.0 x 2.8 studs with the lid on its
   rear hinge; how close the obsidian, gold and sapphire look to `docs/evidence/2026-12-17-blender-review-af-vault-chest.png`
   (Blender is not Studio); and whether `EmissiveMaskContent` can be set from the builder script at all, so
   `model_build` can write it later. On the board, give the M10 tile's MeshPart a Transparency of about 0.55.
9. AETHERFORGE Batch D (ADR-055): for each of `af-weapon-pedestal`, `af-crystal-cradle`, `af-astrolabe-relic` and
   `af-aetherfang`, run `model_build mode="meshes" mesh_asset=<name> write=true`, upload the parts and the five maps,
   record them, and build with `format="luau"`. Set the emissive masks as in step 8. Record:
   - **Sizes:** whether the sizes match the briefs (pedestal 5.0 x 3.6 x 3.0, cradle 3.5 x 4.8 x 3.5, relic 2.6
     across, sword 7.2 long with a 1.9 guard).
   - **Glow:** whether the cradle's and the relic's cyan lights and glow read, and the pedestal's base conduits glow
     cyan.
   - **Sword in hand:** with the three sword parts welded to an invisible Handle Part in a Tool (Massless, unanchored;
     game code), whether it sits in an R15 right hand with the blade up (+Y) and the edge forward.
   - **Pedestal fit:** whether the sword lies in the pedestal's saddle.
   - **Relic gimbal:** whether a client script can spin each relic ring about its centre without drift.
   - **Blender vs Studio:** how close each looks to `docs/evidence/2026-12-17-blender-review-af-*.png` (Blender is
     not Studio).

## 26. Design documents and the design runtime (ADR-037)

Copy `plugins/rgblox/skills/game-ui-pipeline/assets/design/` into the game project under `design/`.

1. `gui_build mode="design" file="design/shop-inventory.design.json" design_action="compile" write=true`, push, play.
   Expected: on a desktop window the shop view shows; Studio's device emulator at a phone size (a width up to 900 px)
   shows the phone frame instead, with nothing clipped or under the top bar. Note whether the device class switches
   when the window is resized during play.
2. Click the Inventory tab. Expected: the inventory view replaces the shop view (`RGbloxView` becomes `inventory`); the
   Shop tab goes back. The Empty slot shows dimmed and does nothing on click.
3. Hover and press a button with a mouse. Expected: the hover and pressed colours tween in with the motion token, and
   leaving the button restores its own fill (not the pressed one).
4. Click Buy. Expected: the Purchase overlay opens over a backdrop; Cancel and Confirm close it; Esc and ButtonB close
   only the overlay. With a gamepad, the selection moves through the tabs, the grid and Buy, and stays inside the
   overlay while it is open.
5. Same compile for `main-menu-settings.design.json`. Open Settings, switch Dark and Light. Expected: the whole screen
   repaints (fills, strokes and text) without rebuilding, the selected segment follows the mode, Back returns to the
   main view. Compile again with `design_mode="fantasy"`. Expected: a separate build with the fantasy fonts and radii.
6. Same for `action-hud.design.json` on desktop and on a phone. Expected: the centre of the screen stays clear, the
   phone XP bar sits right of the thumbstick area, the toast does not overlap the player or objective cards.
7. Open `<name>.preview.html` (from `design_action="preview" write=true`) beside the Studio play view. Note where the
   preview differs from Studio (fonts, text widths, shadows): the preview is an approximation.

## Results

| # | Check | Date | Studio version | OS | Result | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Install from marketplace | | | | | |
| 1b | Update an older install (version gains `+<hash>`; a later change updates again) | | | | | See owner report R5 |
| 2 | Doctor | | | | | |
| 3 | Init + verify | | | | | |
| 4 | Selftest (paste checks) | | | | | |
| 5 | Push + idempotence + read-back | | | | | |
| 6a | Studio Undo groups a push | | | | | |
| 6b | snapshot_restore | | | | | |
| 7 | Conflict + pull | | | | | |
| 8 | Playtest scenario | | | | | |
| 9 | Guard prompts / deny | | | | | |
| 9b | Handoff under bypass permissions (no prompts or questions, publish still denied; auto still asks) | | | | | |
| 10 | Coexistence with Roblox's plugin | | | | | |
| 11 | Multiple Studios | | | | | |
| 12 | GUI and 3D builders render | | | | | See owner report R1 |
| 13 | Character animation (graph, actions, markers, IK) | | | | | See owner report R2 |
| 14 | VFX (presets, follow, quality tiers, cleanup) | | | | | See owner report R2 (beam shape; fixed, re-check with 14.4); AETHERFORGE Batch B: 14.22-14.24, Batch C: 14.25-14.26 |
| 15 | GUI icons and icon atlas (native shapes, upload, atlas cells, leading-icon buttons, `pack` finish) | | | | | |
| 16 | GUI styles and palettes (shadows, rims, rail, glow, pixel font, gloss in icon buttons, own colours, nested corners) | | | | | |
| 17 | GUI screens (five new screens on three devices, display fonts, bar labels beside icons, HUD docks clear of the bottom bars, whole-interface plan, modal backdrop, keys and focus) | | | | | |
| 18 | Sound kit and atlas (regions, client-sound fallback, seamless music loop, buses) | | | | | |
| 19 | 3D sound, listener locations and footsteps by material | | | | | |
| 20 | World lighting (LightingStyle, wind) and terrain kept inside its box | | | | | |
| 21 | Welded, voxel and procedural models | | | | | |
| 22 | Animation: strafes in shift-lock, crouch, swim, sit, roll, spin, held death, sounds | | | | | |
| 23 | VFX: area weather, streaks, wind, projectiles, generated texture sheets | | | | | |
| 24 | Playtest input steps and the subagent guard | | | | | |
| 25 | PBR mesh assets: import size and facing, recorded ids, Luau build with AssetService, pivots, maps, kit grid, lookdev moods, AETHERFORGE materials and emissive mask | | | | | |

## Owner reports

Reports from real use outside this checklist. They prove what they show, not the steps above, so each lists what it
does not cover.

| # | Date reported | Client and model | What was used | Result | Evidence | Not covered |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | 2026-12-03 | Google Antigravity, Gemini 4 Neon, effort Xhigh | `gui_build` (HUD bars, notifications, a "Welcome back" modal, side menu and action buttons with key hints) and `model_build` (voxel creatures, altars, leaderboard boards) in the owner's steal-and-slap game | GUI and 3D models rendered in a Roblox session of the game, as generated, per the owner | `docs/evidence/2026-12-03-antigravity-gui-hud.jpg`, `docs/evidence/2026-12-03-antigravity-3d-models.jpg` | Transport (native push, plan-only or Roblox's tools), project mode and file format, Studio version, OS, phone and tablet layouts, and steps 1-11 |
| R2 | 2026-12-04 | Claude Code Desktop (followed from the Claude app over Remote Control), Claude Opus 5.5, effort max | RGblox's slash VFX and sword-slash animation, used directly in the owner's game project (the sword game shown in Play). Built in the session "Animasi tebasan dengan RGblox" (sword-slash animation with RGblox): an RGblox slash wave (bent Beam and RGblox glow) tried in two variants on a dark floor, and rigs in sword-slash poses | Used directly in the game project, as the owner confirms; the session put the final slash wave in Studio. It reported that RGblox's bent Beam rendered as a vertical ribbon instead of a crescent, and that the particles did not run in Edit mode (expected: burst emitters have `Rate` 0 until `VfxPlayer` emits them in Play). It kept a reworked variant: a thinned vertical ribbon with a neon core, RGblox's glow and a -16° tilt that matches the new animation | The owner's confirmation; `docs/evidence/2026-12-04-claude-code-session.jpg`, `docs/evidence/2026-12-04-claude-code-slash-vfx-variants.jpg`, `docs/evidence/2026-12-04-claude-code-slash-poses.jpg`, `docs/evidence/2026-12-04-claude-code-game-play.jpg` | Transport (native push, plan-only or Roblox's tools), AnimGraph blending, marker events and IK, Claude Code and Studio versions, OS, and steps 1-14 |
| R3 | 2026-12-04 | Not stated (the owner uses Google Antigravity and Claude Code Desktop, as in R1 and R2) | RGblox in the development of the owner's games in Roblox Studio | Used for development in Roblox Studio, as the owner confirms | The owner's statement in a Claude Code session on 2026-12-04 that RGblox has been used for development in Roblox Studio, together with R1 and R2 | Which tools, transport and project mode were used; Studio Undo, conflicts, guard prompts, handoff and several Studios (steps 6-11); the GUI icons, styles and screens merged on 2026-12-04 in PR #9 (steps 15-17) |
| R4 | 2026-12-05 | Not stated | RGblox 3D output in the owner's game, as the owner reports: voxel pets (a white wolf with a red collar, a three-headed black hound with lava cracks, a golden bird with a halo) on display pedestals, with stalls, a torii-style frame and a light beam around them. The tool is not stated; the voxel creatures match R1's `model_build` output | The models render in Roblox Studio with lighting and shadows, per the owner's screenshots | `docs/evidence/2026-12-05-voxel-pets-wolf.jpg`, `docs/evidence/2026-12-05-voxel-pets-hound.jpg`, `docs/evidence/2026-12-05-voxel-pets-bird.jpg` | Which tool and version built them (the `voxel` node kind and welded assemblies merged on 2026-12-05 in PR #14 are not shown to be used), transport, project mode, Studio version, OS, and steps 1-24 |
| R5 | 2026-12-07 | Claude Code (with bypass permissions, as the owner reports) | Roblox Studio's `execute_luau` through Claude Code, with RGblox's guard | RGblox's guard still asked before running code although the session ran with bypass permissions. Cause (ADR-017): Claude Code kept the copy from the first install because RGblox's version never changed, and a copy from before ADR-012 asks in every mode. Reproduced headless with Claude Code 2.1.337: such a copy answers `ask` ("execute_luau (Edit) in Roblox Studio: this code deletes instances...") under `bypassPermissions`, and `claude plugin update` kept it ("already at the latest version (0.1.0-alpha.0)") until the version carried the content hash | The owner's report in a Claude Code session on 2026-12-07; ADR-017's reproduction | The owner's installed version and its date, Claude Code Desktop's version and the hook input it sends; whether the update (step 1b) removes the prompt on the owner's machine |
