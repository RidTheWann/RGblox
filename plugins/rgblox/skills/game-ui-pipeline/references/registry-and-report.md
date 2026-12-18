# Style spec, asset registry, statuses and modals

Both files live in the project, beside the icon atlas, so every session and every helper reads the same look and the
same list of assets. They are plain JSON: keep them sorted and small, and update them in the same step as the work.

## `assets/ui/style.json`: the look, written once

```json
{
  "version": 1,
  "references": ["ref-main-menu", "ref-shop"],
  "theme": {
    "base": "simulator",
    "style": "chunky",
    "palette_from": ["#FFB703", "#3A86FF", "#1B2440"],
    "mode": "dark",
    "tokens": { "cornerRadius": 18, "strokeThickness": 3 }
  },
  "icon_palette": { "colors": { "coin": { "base": "#FFB703", "accent": "#9A5E12" } } },
  "fonts": { "display": "FredokaOne", "body": "GothamBold" },
  "light": "top left, warm key, soft shadow down and right",
  "motion": { "feel": "snappy", "hover_scale": 1.04, "open_seconds": 0.22 },
  "padding_px": 8,
  "avoid": ["thin outlines", "pastel colours", "text on images"],
  "generator_styles": [{ "tool": "generator name", "style_id": "the id it returned", "version": 1 }],
  "changes": [{ "date": "2026-12-07", "what": "first version from ref-main-menu and ref-shop" }]
}
```

- `theme` is passed to `gui_build` exactly as it is. `gui_build` reads
  `icon_palette` (`ink` and per-icon `colors`, see the `ui` skill's `references/icons.md`) by itself on every
  `mode: "icons"` render. Everything else is for people and generators: write it from the reference, not from taste.
- `generator_styles` lists the saved styles made from this spec, one per generator, at the version every call
  passes. A spec change means a revised style, its new version here and a `changes` line.
- Change it only when the owner asks, and add a `changes` line saying what and why.

## `assets/ui/registry.json`: every asset, its source and its status

```json
{
  "version": 1,
  "assets": [
    {
      "id": "ref-main-menu",
      "kind": "reference",
      "file": "assets/ui/reference/main-menu.png",
      "source": "owner",
      "status": "registered"
    },
    {
      "id": "icons",
      "kind": "icon-atlas",
      "file": "assets/ui/icons/icons.png",
      "manifest": "assets/ui/icons/icons.json",
      "source": "gui_build mode=icons",
      "status": "imported",
      "asset_id": "rbxassetid://1234567890",
      "evidence": "atlas_image recorded; owner upload"
    },
    {
      "id": "panel-frame",
      "kind": "frame",
      "file": "assets/ui/frames/panel.png",
      "source": "generator name, prompt summary, reference ref-main-menu",
      "generation": { "request_id": "ui-panel-frame-1", "job_id": "the id it returned", "type": "the cut-out type", "style": "style id, version 1" },
      "approval": { "by": "owner", "date": "2026-12-07", "items": "plan item 3: one panel frame, one call", "cost": "the price or quota the plan showed" },
      "sha256": "sha256 of the file",
      "size": [256, 256],
      "nine_slice": { "sliceCenter": [48, 48, 208, 208], "sliceScale": 1 },
      "status": "generated",
      "checks": ["alpha", "trimmed", "palette"],
      "used_by": []
    }
  ],
  "screens": [
    {
      "id": "HudGui",
      "file": "src/StarterGui/HudGui.model.json",
      "status": "verified",
      "evidence": ["QA A 97/100 at phone, tablet, desktop", "verify_playtest tests/playtest/hud.json passed"],
      "accepted": { "by": "owner", "date": "2026-12-09", "seen": "Studio emulator at 16:9, 4:3 and phone, beside ref-main-menu" }
    },
    {
      "id": "ShopGui",
      "file": "src/StarterGui/ShopGui.model.json",
      "status": "implemented",
      "evidence": ["QA A 96/100 at phone, tablet, desktop", "verify_static passed on ShopGui.client.luau"]
    }
  ]
}
```

- `kind`: `reference`, `icon-atlas`, `icon`, `frame`, `button`, `background`, `particle-texture`, `sound-atlas`, `music`.
- `source` says how to make it again: the RGblox tool and its arguments, or the generator, the prompt in short and
  the reference passed.
- `approval` is required on every asset that cost money or quota, written before its first generator call: who
  approved, when, which plan items, and the cost shown. It covers those items once; a retry, a variation, another
  size or one more asset needs a new approval line, in handoff too.
- `used_by` lists the screens (`.model.json` or builder paths) that use it. An asset no screen uses is a candidate to
  drop, not to regenerate.
- `screens` lists each screen with its status, its evidence and, only once the owner has given it, `accepted`.
- Before generating anything, look here: an asset with status `verified` is reused as it is.

## Statuses: one ladder, each step needs its evidence

| Status | Means | Evidence to record |
| --- | --- | --- |
| Generated | An asset file exists and passed its checks (images: phase 3's alpha, trim, palette, one sprite, nine-slice data; sounds: `sfx_build`'s QA) | the file, its `sha256`, the checks; `approval` if it cost money or quota |
| Imported | In Roblox: uploaded by the owner, or inserted in Studio | the asset id the owner gave, or the Studio path |
| Implemented | Written to the project and used by a screen or script; the dry run's QA was grade A with no errors at phone, tablet and desktop; `verify_static` passed on its scripts | the file path, the QA line, the `verify_static` result |
| Tested | Its behaviour ran in a check that passed: a `verify_playtest` scenario in Studio (clicks, modals, keys, screenshots), or Lune specs (`tests/**/*.spec.luau`) that drive it, with `verify_static`'s `tests` step `passed`, not `skipped` | the check, its result and where it ran: "Studio playtest" or "Lune, headless" |
| Verified | The owner saw it working in Studio on the target devices (16:9, 4:3, phone), compared with the reference where there is one, and accepted it | `accepted`: who, when and what they looked at; the screenshots |

- Screens and scripts start at Implemented; Generated and Imported are for asset files (images, sounds).
- An item keeps the highest status whose evidence exists for its current version. Static checks (QA, StyLua, selene,
  luau-lsp) never make anything Tested, and nothing you check or capture yourself makes it Verified: only the
  owner's acceptance does, written down as they gave it. Ask for it with the screenshots; do not assume silence or
  "looks good so far" is acceptance.
- Any change sends an item back: a rebuilt screen, an edited script or a regenerated asset returns to the highest
  status its new version has evidence for (usually Implemented), and a re-rendered atlas whose image changed loses
  its upload (`dropped_image`) and is Generated again. Run the checks again before reporting it higher.
- "Done", "complete" and "matches the reference" are claims about Verified items only. A reference image is
  `registered`, not on the ladder.

## Delivery report

```markdown
## Interface delivery: <game>, <date>

| Item | Kind | Status | Evidence | Next step (who) |
| --- | --- | --- | --- | --- |
| HudGui | screen | Verified | playtest hud.json passed; accepted by the owner on 2026-12-09 (16:9, 4:3, phone, beside ref-main-menu) | none |
| ShopGui | screen | Implemented | ui/ShopGui.model.json; QA A 96/100 at phone, tablet, desktop; verify_static passed | push, then the shop playtest (owner) |
| ShopGui modal handling | script | Tested (Studio playtest) | verify_playtest shop-modal.json passed; screenshots in .rgblox/playtest/ | look at it on a phone, accept or list fixes (owner) |
| icons | icon-atlas | Imported | rbxassetid://1234567890 | none |
| panel-frame | frame | Generated | assets/ui/frames/panel.png, sha256 ...; approved by the owner on 2026-12-07 (plan item 3) | upload, record the id (owner) |

Spent: <each paid or quota call: what, which service, the approval it used>, or nothing.
Unverified: <each item below Verified, and why>.
Owner to do: <uploads, pushes, playtests, approvals, acceptance>.
```

## Modals: what the controller does, and hand-built panels

With `emit_controller: true`, `gui_build`'s controller treats every panel that sits straight under its `ScreenGui` and
holds a `CloseButton` as a modal (`ShopGui` > `ShopModal`). Open one by making it `Visible` or by enabling its screen.
While it is shown, the controller:

- puts a dimmed full-screen backdrop just under it that takes clicks and taps, so the HUD and anything else drawn
  under it get none. A tap on the backdrop does not close the modal; `CLOSE_ON_BACKDROP` at the top of the script
  turns that on.
- binds Escape and ButtonB through `ContextActionService` at High priority. The latest binding runs first and sinks
  the key, so one press closes only the topmost modal, across screens too, and HUD bindings to those keys stay quiet.
- closes the modal on the ButtonB press the engine uses to clear a gamepad selection inside it (Roblox's gamepad
  guide says ButtonB cancels GUI selections, so that press may never reach `ContextActionService`).
- starts gamepad focus on the modal's first content button, keeps it inside (`SelectionGroup`, `Stop` on every edge)
  and hands it back when the modal closes. HUD screens (`hud`, `combat-hud`) never take gamepad focus on start.
- releases its key bindings, connections and backdrop when the screen is destroyed, and attaches to the screen that
  replaces it (`ResetOnSpawn`).

So do not add a second blocker to a `gui_build` screen. Do give each modal screen a `DisplayOrder` above the HUD's,
`blueprint: { "displayOrder": 10 }` beside its `template` (screens default to 0): a backdrop only covers screens drawn
under its own. Scripts that read `UserInputService` directly still see Escape and ButtonB; they should check that no
modal is open.

Test it in play (phase 6): with one modal open and then two, click and tap where HUD buttons sit, press Escape and
ButtonB, and move the gamepad selection to every edge. RGblox's own tests type-check the controller and drive it
through those inputs on a simulated engine; Roblox has not run it. Until a playtest passes, the modal handling is
Implemented, not Tested.

For a panel `gui_build` did not make, the function below does the same, except the engine-taken ButtonB case: with a
gamepad selection inside the panel, the first ButtonB may only clear the selection and the second closes it. Call it
once per panel with the function that closes it, and call what it returns when the panel goes.

```luau
--!strict
local ContextActionService = game:GetService("ContextActionService")
local GuiService = game:GetService("GuiService")
local HttpService = game:GetService("HttpService")
local UserInputService = game:GetService("UserInputService")

-- Turns a hand-built panel (one gui_build did not make) into a modal while it is Visible: a backdrop under it takes
-- clicks and taps, Esc and ButtonB call `close` for the topmost modal only, gamepad focus stays inside it.
-- The panel must sit directly in its ScreenGui. Returns a function that undoes all of it; call that when the panel goes.
local function makeModal(panel: GuiObject, close: () -> ()): () -> ()
	local screen = panel.Parent :: Instance
	local backdrop = Instance.new("TextButton")
	backdrop.Name = panel.Name .. "Backdrop"
	backdrop.Text = ""
	backdrop.AutoButtonColor = false
	backdrop.Selectable = false
	backdrop.Modal = true
	backdrop.BackgroundColor3 = Color3.new(0, 0, 0)
	backdrop.BackgroundTransparency = 0.6
	backdrop.BorderSizePixel = 0
	backdrop.Size = UDim2.fromScale(1, 1)
	backdrop.Visible = false
	backdrop.Parent = screen

	panel.SelectionGroup = true
	panel.SelectionBehaviorUp = Enum.SelectionBehavior.Stop
	panel.SelectionBehaviorDown = Enum.SelectionBehavior.Stop
	panel.SelectionBehaviorLeft = Enum.SelectionBehavior.Stop
	panel.SelectionBehaviorRight = Enum.SelectionBehavior.Stop

	local action = "CloseModal/" .. panel.Name .. "/" .. HttpService:GenerateGUID(false)
	local shown = false
	local function sync()
		if panel.Visible == shown then
			return
		end
		shown = panel.Visible
		backdrop.Visible = shown
		if shown then
			local top = 0
			for _, child in screen:GetChildren() do
				if child ~= panel and child ~= backdrop and child:IsA("GuiObject") then
					top = math.max(top, child.ZIndex)
				end
			end
			backdrop.ZIndex = top + 1
			panel.ZIndex = top + 2
			-- The latest binding runs first and sinks the key: only the topmost modal closes, nothing under it hears it.
			ContextActionService:BindActionAtPriority(action, function(_, state)
				if state == Enum.UserInputState.Begin then
					close()
				end
				return Enum.ContextActionResult.Sink
			end, false, Enum.ContextActionPriority.High.Value, Enum.KeyCode.ButtonB, Enum.KeyCode.Escape)
			local selected = GuiService.SelectedObject
			if
				string.sub(UserInputService:GetLastInputType().Name, 1, 7) == "Gamepad"
				and (selected == nil or not selected:IsDescendantOf(panel))
			then
				for _, item in panel:GetDescendants() do
					if item:IsA("GuiButton") and item.Selectable then
						GuiService.SelectedObject = item
						break
					end
				end
			end
		else
			ContextActionService:UnbindAction(action)
			local selected = GuiService.SelectedObject
			if selected ~= nil and selected:IsDescendantOf(panel) then
				GuiService.SelectedObject = nil
			end
		end
	end

	local visible = panel:GetPropertyChangedSignal("Visible"):Connect(sync)
	sync()
	return function()
		visible:Disconnect()
		ContextActionService:UnbindAction(action)
		backdrop:Destroy()
	end
end

return makeModal
```
