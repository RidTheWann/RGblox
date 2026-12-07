-- Drives gui_build controllers through scripted input on the mock engine and prints one JSON report.
-- Inputs (written next to this file by the test): <name>.model.json for each screen, and
-- <name>.client.luau, the controller gui_build emitted for it.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local serde = require("@lune/serde")
local Engine = require("./engine")

-- Inputs sit beside this script; Lune may run it from any working directory.
local here = string.match(string.gsub(debug.info(1, "s"), "^[@=]", ""), "^(.*)[/\\]") or "."
local function input(name)
	return fs.readFile(here .. "/" .. name)
end

local Enum = Engine.Enum
local Instance = Engine.Instance
local ButtonB, Escape = Enum.KeyCode.ButtonB, Enum.KeyCode.Escape
local Gamepad1, Mouse = Enum.UserInputType.Gamepad1, Enum.UserInputType.MouseMovement

local results = {}
local function check(name, ok, detail)
	table.insert(results, { name = name, ok = ok == true, detail = if ok then nil else tostring(detail) })
end

local PROPS = { "Visible", "Selectable", "ZIndex", "Enabled", "DisplayOrder", "Text", "GroupTransparency" }
local function build(node, parent)
	local inst = Instance.new(node.className)
	inst.Name = node.name
	for _, key in PROPS do
		local v = node.properties and node.properties[key]
		if v ~= nil and type(v) ~= "table" then
			inst[key] = v
		end
	end
	for _, child in node.children or {} do
		build(child, inst)
	end
	if parent then
		inst.Parent = parent
	end
	return inst
end

local function model(name)
	return serde.decode("json", input(name .. ".model.json"))
end

-- Starts the controller for `name` in its own coroutine, as a LocalScript would run.
local function start(world, name, scriptParent)
	local env = Engine.environment(world, scriptParent)
	local chunk = luau.load(input(name .. ".client.luau"), { debugName = name, environment = env })
	local co = coroutine.create(chunk)
	local ok, err = coroutine.resume(co)
	if not ok then
		error(name .. ": " .. tostring(err))
	end
	return co
end

local function screenOf(world, name, displayOrder)
	local screen = build(model(name), nil)
	if displayOrder then
		screen.DisplayOrder = displayOrder
	end
	screen.Parent = world.playerGui
	return screen
end

-- Each scenario runs protected: a crash is reported as a failed check, not a lost report.
local function scenario(name, fn)
	local ok, err = pcall(fn)
	if not ok then
		check(name .. ": ran to the end", false, err)
	end
end

local function count(t)
	local n = 0
	for _ in t do
		n += 1
	end
	return n
end

local function bindingsFor(world, prefix)
	local n = 0
	for _, b in world.bindings do
		if string.sub(b.name, 1, #prefix) == prefix then
			n += 1
		end
	end
	return n
end

local function childrenNamed(parent, name)
	local n = 0
	for _, c in parent:GetChildren() do
		if c.Name == name then
			n += 1
		end
	end
	return n
end

-- A HUD action bound the usual way (Default priority) to the same keys, to see what leaks.
local function hudAction(world)
	local hits = { n = 0 }
	world.cas:BindActionAtPriority("HudBack", function()
		hits.n += 1
		return Enum.ContextActionResult.Sink
	end, false, Enum.ContextActionPriority.Default.Value, ButtonB, Escape)
	return hits
end

-- 1. Mouse user: open, close with the CloseButton, reopen, nothing duplicated --------------------------
scenario("mouse", function()
	local world = Engine.newWorld()
	Engine.setClock(10)
	local hud = screenOf(world, "hud")
	local shop = screenOf(world, "shop", 10)
	local hits = hudAction(world)
	start(world, "hud")
	start(world, "shop")
	local modal = shop:FindFirstChild("ShopModal")
	local backdrop = shop:FindFirstChild("ShopModalBackdrop")
	check("mouse: shown modal binds one close action", bindingsFor(world, "RGbloxCloseModal/ShopModal/") == 1, #world.bindings)
	check("mouse: HUD screen binds nothing", bindingsFor(world, "RGbloxCloseModal/") == 1)
	check("mouse: HUD screen gets no backdrop", count(hud:GetChildren()) == 4, count(hud:GetChildren()))
	check("mouse: backdrop exists and shows", backdrop ~= nil and backdrop.Visible == true)
	check("mouse: backdrop is a full-screen, unselectable button", backdrop:IsA("GuiButton") and backdrop.Selectable == false and backdrop.Size.X.Scale == 1 and backdrop.Size.Y.Scale == 1)
	check("mouse: backdrop frees a locked mouse", backdrop.Modal == true)
	local topOther = 0
	for _, c in shop:GetChildren() do
		if c ~= modal and c ~= backdrop and c:IsA("GuiObject") then
			topOther = math.max(topOther, c.ZIndex)
		end
	end
	check("mouse: backdrop sits above the rest and under the modal", backdrop.ZIndex > topOther and modal.ZIndex > backdrop.ZIndex, `{backdrop.ZIndex} {modal.ZIndex}`)
	check("mouse: no gamepad selection for a mouse user", world.gui.SelectedObject == nil)
	check("mouse: modal confines gamepad navigation", modal.SelectionGroup == true and modal.SelectionBehaviorUp == Enum.SelectionBehavior.Stop and modal.SelectionBehaviorDown == Enum.SelectionBehavior.Stop and modal.SelectionBehaviorLeft == Enum.SelectionBehavior.Stop and modal.SelectionBehaviorRight == Enum.SelectionBehavior.Stop)

	backdrop.Activated:Fire()
	check("mouse: a tap on the backdrop keeps the modal open (CLOSE_ON_BACKDROP off)", modal.Visible == true and bindingsFor(world, "RGbloxCloseModal/ShopModal/") == 1)

	local closeButton = modal:FindFirstChild("CloseButton", true)
	local closeHandlers = closeButton.Activated:live()
	closeButton.Activated:Fire()
	check("mouse: CloseButton unbinds at once", bindingsFor(world, "RGbloxCloseModal/") == 0)
	check("mouse: backdrop hides at once", backdrop.Visible == false)
	Engine.flushTweens(world)
	check("mouse: modal is hidden after its fade", modal.Visible == false and modal.GroupTransparency == 1)

	for _ = 1, 3 do
		modal.Visible = true
		Engine.flushTweens(world)
		check("mouse: reopen shows the modal and binds once", modal.GroupTransparency == 0 and bindingsFor(world, "RGbloxCloseModal/") == 1)
		closeButton.Activated:Fire()
		Engine.flushTweens(world)
	end
	check("mouse: reopening adds no backdrop", childrenNamed(shop, "ShopModalBackdrop") == 1)
	check("mouse: reopening adds no CloseButton handlers", closeButton.Activated:live() == closeHandlers, closeButton.Activated:live())
	check("mouse: HUD action never ran while the modal handled keys", hits.n == 0)
	Engine.press(world, ButtonB)
	check("mouse: with no modal open, ButtonB reaches the HUD", hits.n == 1)
end)

-- 2. Keys reach only the topmost modal, across screens and inside one screen ---------------------------
scenario("stack", function()
	local world = Engine.newWorld()
	Engine.setClock(100)
	screenOf(world, "hud")
	local shop = screenOf(world, "shop", 10)
	local hits = hudAction(world)
	start(world, "hud")
	start(world, "shop")
	local confirm = screenOf(world, "confirm", 20)
	start(world, "confirm")
	local shopModal = shop:FindFirstChild("ShopModal")
	local confirmModal = confirm:FindFirstChild("ConfirmModal")
	check("stack: two modals, two bindings", bindingsFor(world, "RGbloxCloseModal/") == 2)

	local ran = Engine.press(world, ButtonB)
	Engine.flushTweens(world)
	check("stack: ButtonB closes only the topmost modal", confirmModal.Visible == false and shopModal.Visible == true, table.concat(ran, ","))
	check("stack: ButtonB was sunk by the modal", hits.n == 0 and #ran == 1)
	Engine.advance(1)
	Engine.press(world, Escape)
	Engine.flushTweens(world)
	check("stack: Escape then closes the next modal", shopModal.Visible == false)
	Engine.advance(1)
	Engine.press(world, Escape)
	check("stack: with every modal closed, Escape reaches the HUD", hits.n == 1)

	-- Two modals in one screen: the later one is on top, in ZIndex and for keys.
	local pair = screenOf(world, "pair", 30)
	start(world, "pair")
	local first = pair:FindFirstChild("FirstModal")
	local second = pair:FindFirstChild("SecondModal")
	second.Visible = false
	Engine.flushTweens(world)
	second.Visible = true
	Engine.flushTweens(world)
	check("stack: the modal opened last draws on top", second.ZIndex > first.ZIndex)
	Engine.advance(1)
	Engine.press(world, ButtonB)
	Engine.flushTweens(world)
	check("stack: in one screen, ButtonB closes the last opened modal", second.Visible == false and first.Visible == true)
	Engine.advance(1)
	Engine.press(world, ButtonB)
	Engine.flushTweens(world)
	check("stack: then the first", first.Visible == false)
end)

-- 3. Gamepad: focus inside, handed back; ButtonB when the engine takes it to cancel the selection ------
scenario("gamepad", function()
	local world = Engine.newWorld()
	Engine.setClock(200)
	world.lastInputType = Gamepad1
	local hud = screenOf(world, "hud")
	local hits = hudAction(world)
	start(world, "hud")
	check("gamepad: a HUD does not take gamepad focus on start", world.gui.SelectedObject == nil)
	local hudButton
	for _, d in hud:GetDescendants() do
		if d:IsA("GuiButton") then
			hudButton = d
			break
		end
	end
	world.gui.SelectedObject = hudButton
	local shop = screenOf(world, "shop", 10)
	start(world, "shop")
	local modal = shop:FindFirstChild("ShopModal")
	local sel = world.gui.SelectedObject
	check("gamepad: opening puts focus inside the modal", sel ~= nil and sel:IsDescendantOf(modal), sel and sel:GetFullName())
	check("gamepad: focus starts on content, not on CloseButton", sel ~= nil and sel.Name ~= "CloseButton", sel and sel.Name)

	-- The engine cancels the selection with ButtonB and reports the press as processed; CAS never sees it.
	Engine.cancelSelection(world)
	Engine.flushTweens(world)
	check("gamepad: one ButtonB closes the modal when the engine took it", modal.Visible == false)
	check("gamepad: focus goes back to the HUD button it came from", world.gui.SelectedObject == hudButton, world.gui.SelectedObject and world.gui.SelectedObject.Name)
	check("gamepad: the HUD action did not run", hits.n == 0)

	-- Same, with the press reported before the selection clears.
	Engine.advance(1)
	modal.Visible = true
	Engine.flushTweens(world)
	check("gamepad: reopen focuses inside again", world.gui.SelectedObject ~= nil and world.gui.SelectedObject:IsDescendantOf(modal))
	Engine.inputBegan(world, ButtonB, true)
	world.gui.SelectedObject = nil
	Engine.flushTweens(world)
	check("gamepad: press-then-clear order also closes it once", modal.Visible == false)

	-- Selection cleared for another reason, no ButtonB: the modal stays.
	Engine.advance(1)
	modal.Visible = true
	Engine.flushTweens(world)
	Engine.advance(1)
	world.gui.SelectedObject = nil
	Engine.advance(1)
	check("gamepad: losing the selection alone does not close", modal.Visible == true)
	Engine.press(world, ButtonB)
	Engine.flushTweens(world)
	check("gamepad: an unprocessed ButtonB (no selection) closes through ContextActionService", modal.Visible == false)
	check("gamepad: and is not seen by the HUD", hits.n == 0)
end)

-- 4. Two stacked modals: one engine-taken ButtonB closes one, never both -------------------------------
scenario("double", function()
	local world = Engine.newWorld()
	Engine.setClock(300)
	world.lastInputType = Gamepad1
	local shop = screenOf(world, "shop", 10)
	start(world, "shop")
	local confirm = screenOf(world, "confirm", 20)
	start(world, "confirm")
	local shopModal = shop:FindFirstChild("ShopModal")
	local confirmModal = confirm:FindFirstChild("ConfirmModal")
	check("double: focus is in the top modal", world.gui.SelectedObject ~= nil and world.gui.SelectedObject:IsDescendantOf(confirmModal))
	-- Both paths fire for one press: CAS first, then the engine clears the selection late.
	Engine.dispatch(world, ButtonB)
	world.gui.SelectedObject = nil
	Engine.inputBegan(world, ButtonB, true)
	Engine.flushTweens(world)
	check("double: CAS plus a late cancel closes only the top modal", confirmModal.Visible == false and shopModal.Visible == true)
	Engine.advance(1)
	confirmModal.Visible = true
	Engine.flushTweens(world)
	-- Engine path first, then CAS for the same press.
	Engine.advance(1)
	world.gui.SelectedObject = nil
	Engine.inputBegan(world, ButtonB, true)
	Engine.dispatch(world, ButtonB)
	Engine.flushTweens(world)
	check("double: a cancel then CAS for one press closes only the top modal", confirmModal.Visible == false and shopModal.Visible == true)
	Engine.advance(1)
	Engine.press(world, ButtonB)
	Engine.flushTweens(world)
	check("double: the next press closes the next modal", shopModal.Visible == false)
end)

-- 5. Screen toggled by the game; destroyed and replaced (ResetOnSpawn) -----------------------------
scenario("screen", function()
	local world = Engine.newWorld()
	Engine.setClock(400)
	local shop = screenOf(world, "shop", 10)
	local inputHandlers = world.uis.InputBegan:live()
	start(world, "shop")
	local modal = shop:FindFirstChild("ShopModal")
	shop.Enabled = false
	check("screen: disabling the screen releases the binding", bindingsFor(world, "RGbloxCloseModal/") == 0)
	shop.Enabled = true
	Engine.flushTweens(world)
	check("screen: enabling it again binds again", bindingsFor(world, "RGbloxCloseModal/") == 1)
	modal:FindFirstChild("CloseButton", true).Activated:Fire()
	Engine.flushTweens(world)
	shop.Enabled = false
	shop.Enabled = true
	Engine.flushTweens(world)
	check("screen: a modal this script hid shows again when the game re-enables its screen", modal.Visible == true and bindingsFor(world, "RGbloxCloseModal/") == 1)

	local backdrop = shop:FindFirstChild("ShopModalBackdrop")
	shop:Destroy()
	check("screen: destroying the screen releases the binding", bindingsFor(world, "RGbloxCloseModal/") == 0)
	check("screen: and disconnects its input handlers", world.uis.InputBegan:live() == inputHandlers, world.uis.InputBegan:live())
	check("screen: and destroys its backdrop", backdrop.Parent == nil)
	local replacement = screenOf(world, "shop", 10)
	check("screen: a replacement screen gets a binding", bindingsFor(world, "RGbloxCloseModal/") == 1)
	check("screen: and one backdrop", childrenNamed(replacement, "ShopModalBackdrop") == 1)
	Engine.press(world, ButtonB)
	Engine.flushTweens(world)
	check("screen: and closes with ButtonB", replacement:FindFirstChild("ShopModal").Visible == false)
end)

-- 6. A binding whose modal left the game passes the key on and unbinds itself -------------------------
scenario("stale", function()
	local world = Engine.newWorld()
	Engine.setClock(500)
	local shop = screenOf(world, "shop", 10)
	local hits = hudAction(world)
	start(world, "shop")
	-- Simulate a controller that died without cleaning up: cut the modal out without events.
	rawset(shop, "_parent", nil)
	local ran = Engine.dispatch(world, ButtonB)
	check("stale: the stale binding passes the key on", hits.n == 1, table.concat(ran, ","))
	check("stale: and unbinds itself", bindingsFor(world, "RGbloxCloseModal/") == 0)
end)

-- 7. Buttons: hover tweens on new buttons, Toggle_ buttons flip -----------------------------------------
scenario("buttons", function()
	local world = Engine.newWorld()
	Engine.setClock(600)
	local settings = screenOf(world, "settings", 10)
	start(world, "settings")
	local toggle
	for _, d in settings:GetDescendants() do
		if d:IsA("TextButton") and string.sub(d.Name, 1, 7) == "Toggle_" then
			toggle = d
			break
		end
	end
	check("buttons: settings has a Toggle_ button", toggle ~= nil)
	if toggle then
		local before = toggle.Text
		toggle.Activated:Fire()
		check("buttons: Toggle_ flips its text", toggle.Text ~= before and (toggle.Text == "ON" or toggle.Text == "OFF"), before .. "->" .. toggle.Text)
	end
	local added = Instance.new("TextButton")
	added.Name = "LateItem"
	added.Parent = settings:FindFirstChild("SettingsModal")
	check("buttons: a button added later gets hover handlers", added.MouseEnter:live() == 1, added.MouseEnter:live())
end)

print(serde.encode("json", results))
