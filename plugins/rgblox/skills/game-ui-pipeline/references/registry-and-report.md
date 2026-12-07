# Style spec, asset registry, statuses and the modal blocker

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
  "icon_finish": "render",
  "fonts": { "display": "FredokaOne", "body": "GothamBold" },
  "light": "top left, warm key, soft shadow down and right",
  "motion": { "feel": "snappy", "hover_scale": 1.04, "open_seconds": 0.22 },
  "padding_px": 8,
  "avoid": ["thin outlines", "pastel colours", "text on images"],
  "changes": [{ "date": "2026-12-07", "what": "first version from ref-main-menu and ref-shop" }]
}
```

- `theme` is passed to `gui_build` exactly as it is; `icon_finish` goes to `mode: "icons"`. Everything else is for
  people and generators: write it from the reference, not from taste.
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
      "source": "gui_build mode=icons, icon_finish=render",
      "status": "imported",
      "asset_id": "rbxassetid://1234567890",
      "evidence": "atlas_image recorded; owner upload"
    },
    {
      "id": "panel-frame",
      "kind": "frame",
      "file": "assets/ui/frames/panel.png",
      "source": "generator name, prompt summary, reference ref-main-menu",
      "sha256": "sha256 of the file",
      "size": [256, 256],
      "nine_slice": { "sliceCenter": [48, 48, 208, 208], "sliceScale": 1 },
      "status": "generated",
      "checks": ["alpha", "trimmed", "palette"],
      "used_by": []
    }
  ]
}
```

- `kind`: `reference`, `icon-atlas`, `icon`, `frame`, `button`, `background`, `particle-texture`, `sound-atlas`, `music`.
- `source` says how to make it again: the RGblox tool and its arguments, or the generator, the prompt in short and
  the reference passed. A paid asset also records what it cost.
- `used_by` lists the screens (`.model.json` or builder paths) that use it. An asset no screen uses is a candidate to
  drop, not to regenerate.
- Before generating anything, look here: an asset with status `verified` is reused as it is.

## Statuses: one ladder, each step needs its evidence

| Status | Means | Evidence to record |
| --- | --- | --- |
| Generated | The file exists and passed phase 3 (alpha, trim, palette, one sprite, nine-slice data) | the file, its `sha256`, the checks |
| Imported | In Roblox: uploaded by the owner, or inserted in Studio | the asset id the owner gave, or the Studio path |
| Implemented | Written to the project and used by a screen or script; the dry run's QA was grade A with no errors at phone, tablet and desktop | the file path and the QA line |
| Tested | Its behaviour ran in a check that passed: `verify_static` on its scripts, a `verify_playtest` scenario (clicks, modals, keys, screenshots) | the check and its result |
| Verified | Seen working in Studio on the target devices, matching the reference | screenshots at 16:9, 4:3 and phone, compared with the reference; who looked |

An asset or screen keeps the highest status whose evidence exists. "Done", "complete" and "matches the reference"
are claims about Verified items only. A reference image is `registered`, not on the ladder.

## Delivery report

```markdown
## Interface delivery: <game>, <date>

| Item | Kind | Status | Evidence | Next step (who) |
| --- | --- | --- | --- | --- |
| ShopGui | screen | Implemented | ui/ShopGui.model.json; QA A 96/100 at phone, tablet, desktop | push, then emulator screenshots (owner) |
| ShopModal blocker | script | Tested | verify_playtest shop-modal.json passed; screenshots in .rgblox/playtest/ | compare with the reference (owner) |
| icons | icon-atlas | Imported | rbxassetid://1234567890 | none |
| panel-frame | frame | Generated | assets/ui/frames/panel.png, sha256 ... | upload, record the id (owner) |

Spent: <what, on which service>, or nothing.
Unverified: <each item below Verified, and why>.
Owner to do: <uploads, pushes, playtests, approvals>.
```

## Modal blocker: stop input reaching what is behind a modal

`gui_build`'s screens put the modal panel straight under its `ScreenGui` (`ShopGui` > `ShopModal`), and its controller
fades the panel in and out by its `Visible` property. To make a modal block the interface below it:

1. Give the modal's screen a `DisplayOrder` above the HUD's: `blueprint: { "displayOrder": 10 }` beside its
   `template` (screens default to 0).
2. Call the function below once from the screen's client script, with the panel and the gameplay keys to hold while
   it is open (an empty list sinks none). It adds a dimmed full-screen button under the panel that takes clicks and
   taps, frees the mouse in first person, keeps gamepad selection inside the panel, and sinks the listed keys for
   `ContextActionService` bindings of a lower priority. Scripts that read `UserInputService` directly still see those
   keys: they should check that no modal is open.
3. Test it in play (phase 6): with the modal open, click and tap where HUD buttons sit, move the gamepad selection
   to every edge, and press the sunk keys. Until that run passes, the blocker is Implemented, not Tested.

```luau
--!strict
local ContextActionService = game:GetService("ContextActionService")
local GuiService = game:GetService("GuiService")
local UserInputService = game:GetService("UserInputService")

-- Makes a modal panel block what is behind it while it is visible. The panel must sit directly in its ScreenGui,
-- and that ScreenGui's DisplayOrder must be above the HUD's. Returns the connection that keeps the blocker in step.
local function blockBehind(panel: GuiObject, sinkKeys: { Enum.KeyCode }): RBXScriptConnection
	local blocker = Instance.new("TextButton")
	blocker.Name = panel.Name .. "Blocker"
	blocker.Text = ""
	blocker.AutoButtonColor = false
	blocker.Selectable = false
	blocker.Modal = true
	blocker.BackgroundColor3 = Color3.new(0, 0, 0)
	blocker.BackgroundTransparency = 0.45
	blocker.BorderSizePixel = 0
	blocker.Size = UDim2.fromScale(1, 1)
	blocker.ZIndex = panel.ZIndex - 1
	blocker.Visible = false
	blocker.Parent = panel.Parent

	panel.SelectionGroup = true
	panel.SelectionBehaviorUp = Enum.SelectionBehavior.Stop
	panel.SelectionBehaviorDown = Enum.SelectionBehavior.Stop
	panel.SelectionBehaviorLeft = Enum.SelectionBehavior.Stop
	panel.SelectionBehaviorRight = Enum.SelectionBehavior.Stop

	local action = panel.Name .. "ModalSink"
	local function sync()
		blocker.Visible = panel.Visible
		local selected = GuiService.SelectedObject
		if panel.Visible then
			if #sinkKeys > 0 then
				ContextActionService:BindActionAtPriority(action, function()
					return Enum.ContextActionResult.Sink
				end, false, Enum.ContextActionPriority.High.Value, table.unpack(sinkKeys))
			end
			if UserInputService.GamepadEnabled and (selected == nil or not selected:IsDescendantOf(panel)) then
				for _, item in panel:GetDescendants() do
					if item:IsA("GuiButton") and item.Selectable then
						GuiService.SelectedObject = item
						break
					end
				end
			end
		else
			ContextActionService:UnbindAction(action)
			if selected ~= nil and selected:IsDescendantOf(panel) then
				GuiService.SelectedObject = nil
			end
		end
	end

	sync()
	return panel:GetPropertyChangedSignal("Visible"):Connect(sync)
end

return blockBehind
```
