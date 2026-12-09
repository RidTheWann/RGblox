-- Drives the design-document runtime (ADR-037) of gui_build controllers on the mock engine and prints one JSON
-- report. Inputs written next to this file by the test: menu and shop (<name>.model.json and <name>.client.luau),
-- compiled from the main-menu-settings and shop-inventory demo documents.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local serde = require("@lune/serde")
local Engine = require("./engine")

local here = string.match(string.gsub(debug.info(1, "s"), "^[@=]", ""), "^(.*)[/\\]") or "."
local function input(name)
	return fs.readFile(here .. "/" .. name)
end

local Instance = Engine.Instance

local results = {}
local function check(name, ok, detail)
	table.insert(results, { name = name, ok = ok == true, detail = if ok then nil else tostring(detail) })
end

local PROPS = { "Visible", "Selectable", "ZIndex", "Enabled", "DisplayOrder", "Text" }
local function build(node, parent)
	local inst = Instance.new(node.className)
	inst.Name = node.name
	for _, key in PROPS do
		local v = node.properties and node.properties[key]
		if v ~= nil and type(v) ~= "table" then
			inst[key] = v
		end
	end
	for k, v in node.attributes or {} do
		inst:SetAttribute(k, v)
	end
	for _, child in node.children or {} do
		build(child, inst)
	end
	if parent then
		inst.Parent = parent
	end
	return inst
end

local function load(world, name)
	local screen = build(serde.decode("json", input(name .. ".model.json")), nil)
	screen.Parent = world.playerGui
	local env = Engine.environment(world)
	local chunk = luau.load(input(name .. ".client.luau"), { debugName = name, environment = env })
	local co = coroutine.create(chunk)
	local ok, err = coroutine.resume(co)
	if not ok then
		error(name .. ": " .. tostring(err))
	end
	return screen
end

local function scenario(name, fn)
	local ok, err = pcall(fn)
	if not ok then
		check(name .. ": ran to the end", false, err)
	end
end

local function layer(screen, name)
	return screen:FindFirstChild(name)
end

local function find(root, name)
	return root and root:FindFirstChild(name, true)
end

-- The hex a token has in the screen's current mode.
local function tokenHex(screen, token)
	local modes = serde.decode("json", screen:GetAttribute("RGbloxModes"))
	local set = modes[screen:GetAttribute("RGbloxMode")]
	return set and set[token] and string.upper((string.gsub(set[token], "^#", "")))
end

local function bindHex(screen, inst, prop)
	local binds = serde.decode("json", inst:GetAttribute("RGbloxBind"))
	return tokenHex(screen, binds[prop])
end

local function hexOf(color)
	return if type(color) == "table" then color.Hex else nil
end

-- 1. Views: the device class picks the frame, navigate switches the view ------------------------------------
scenario("views", function()
	local world = Engine.newWorld()
	local menu = load(world, "menu")
	local main, mainPhone = layer(menu, "MainDesktop"), layer(menu, "MainPhone")
	local settings, settingsPhone = layer(menu, "SettingsDesktop"), layer(menu, "SettingsPhone")
	check("views: the desktop menu shows at 1920 wide", main.Visible and not mainPhone.Visible and not settings.Visible)
	find(main, "Settings").Activated:Fire()
	check("views: Settings navigates to the settings view", menu:GetAttribute("RGbloxView") == "settings")
	check("views: the desktop settings frame shows", settings.Visible and not main.Visible and not settingsPhone.Visible)
	world.camera.ViewportSize = { X = 844, Y = 390 }
	check("views: a phone-sized camera shows the phone frame", settingsPhone.Visible and not settings.Visible)
	find(settingsPhone, "BackButton").Activated:Fire()
	check("views: BackButton returns to the menu on the phone frame", mainPhone.Visible and not settingsPhone.Visible and not main.Visible)
	world.camera.ViewportSize = { X = 1100, Y = 800 }
	check("views: a tablet-sized camera shows the frame that serves tablets", main.Visible and not mainPhone.Visible)
end)

-- 2. Modes: mode:light repaints every bound colour from the light set ------------------------------------------
scenario("modes", function()
	local world = Engine.newWorld()
	local menu = load(world, "menu")
	local settings = layer(menu, "SettingsDesktop")
	local backdrop = settings:FindFirstChild("Backdrop")
	check("modes: starts in the baked mode", menu:GetAttribute("RGbloxMode") == "dark")
	check("modes: the backdrop is painted from the dark set", hexOf(backdrop.BackgroundColor3) == bindHex(menu, backdrop, "BackgroundColor3"), hexOf(backdrop.BackgroundColor3))
	local darkBg = hexOf(backdrop.BackgroundColor3)
	find(settings, "Light").Activated:Fire()
	check("modes: Light switches the mode", menu:GetAttribute("RGbloxMode") == "light")
	local lightBg = hexOf(backdrop.BackgroundColor3)
	check("modes: the backdrop takes the light colour", lightBg == bindHex(menu, backdrop, "BackgroundColor3") and lightBg ~= darkBg, tostring(darkBg) .. "->" .. tostring(lightBg))
	local dark, light = find(settings, "Dark"), find(settings, "Light")
	check(
		"modes: the selected segment follows the mode",
		hexOf(light.BackgroundColor3) == tokenHex(menu, "ui.accent") and hexOf(dark.BackgroundColor3) ~= tokenHex(menu, "ui.accent"),
		tostring(hexOf(light.BackgroundColor3))
	)
	local title = find(settings, "Title")
	check("modes: text colours repaint too", hexOf(title.TextColor3) == bindHex(menu, title, "TextColor3"))
	dark.Activated:Fire()
	check("modes: Dark switches back", menu:GetAttribute("RGbloxMode") == "dark" and hexOf(backdrop.BackgroundColor3) == darkBg)
end)

-- 3. States: hover, press, release and focus paint the component's state colours, then restore them -----------
scenario("states", function()
	local world = Engine.newWorld()
	local menu = load(world, "menu")
	local friends = find(layer(menu, "MainDesktop"), "Friends")
	local stroke = friends:FindFirstChildOfClass("UIStroke")
	local states = serde.decode("json", friends:GetAttribute("RGbloxStates"))
	local function hexIn(state, prop)
		return tokenHex(menu, states[state][prop])
	end
	Engine.flushTweens(world)
	local baseFill = hexOf(friends.BackgroundColor3)
	friends.MouseEnter:Fire()
	Engine.flushTweens(world)
	check("states: hover paints the hover stroke", hexOf(stroke.Color) == hexIn("hover", "UIStroke.Color"), hexOf(stroke.Color))
	friends.MouseButton1Down:Fire()
	Engine.flushTweens(world)
	check("states: press paints the pressed fill", hexOf(friends.BackgroundColor3) == hexIn("pressed", "BackgroundColor3"))
	friends.MouseButton1Up:Fire()
	Engine.flushTweens(world)
	check("states: release restores the fill the press changed", hexOf(friends.BackgroundColor3) == baseFill, hexOf(friends.BackgroundColor3))
	check("states: and keeps the hover stroke", hexOf(stroke.Color) == hexIn("hover", "UIStroke.Color"))
	friends.MouseLeave:Fire()
	Engine.flushTweens(world)
	check("states: leaving restores the stroke", hexOf(stroke.Color) == bindHex(menu, friends, "UIStroke.Color"))
	friends.SelectionGained:Fire()
	Engine.flushTweens(world)
	check("states: gamepad focus paints the focus stroke", hexOf(stroke.Color) == hexIn("focused", "UIStroke.Color"))
	friends.SelectionLost:Fire()
	Engine.flushTweens(world)
	check("states: losing focus restores it", hexOf(stroke.Color) == bindHex(menu, friends, "UIStroke.Color"))
end)

-- 4. Overlays: open shows the purchase overlay, Cancel closes it; a disabled slot is not wired -----------------
scenario("overlay", function()
	local world = Engine.newWorld()
	local shop = load(world, "shop")
	local purchase = layer(shop, "Purchase")
	check("overlay: the purchase overlay starts hidden", purchase and not purchase.Visible)
	find(layer(shop, "ShopDesktop"), "Buy").Activated:Fire()
	check("overlay: Buy opens it", purchase.Visible)
	find(purchase, "Cancel").Activated:Fire()
	Engine.flushTweens(world)
	check("overlay: Cancel closes it", not purchase.Visible)
	find(layer(shop, "ShopDesktop"), "Buy").Activated:Fire()
	find(purchase, "CloseButton").Activated:Fire()
	Engine.flushTweens(world)
	check("overlay: so does its CloseButton", not purchase.Visible)
	local empty = find(layer(shop, "InventoryDesktop"), "Empty")
	check("overlay: the disabled slot carries RGbloxDisabled", empty and empty:GetAttribute("RGbloxDisabled") == true)
	check("overlay: and gets no design handlers", empty and empty.SelectionGained:live() == 0, empty and empty.SelectionGained:live())
end)

print(serde.encode("json", results))
