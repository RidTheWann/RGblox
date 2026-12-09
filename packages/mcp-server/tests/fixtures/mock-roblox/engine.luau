-- A small stand-in for the parts of the Roblox client a gui_build controller touches, for Lune.
-- It is not Roblox: input routing below is a model of documented behaviour, used to drive the
-- emitted Luau through scripted presses. Hit-testing, rendering and real gamepad selection are absent.
local serde = require("@lune/serde")
local Engine = {}

local now = 0

-- Signals -----------------------------------------------------------------------------------------
local Signal = {}
Signal.__index = Signal

function Signal.new()
	return setmetatable({ handlers = {}, waiting = {} }, Signal)
end

function Signal:Connect(fn)
	local conn = { Connected = true }
	function conn.Disconnect(c)
		c.Connected = false
	end
	table.insert(self.handlers, { fn = fn, conn = conn })
	return conn
end

function Signal:Once(fn)
	local conn
	conn = self:Connect(function(...)
		conn:Disconnect()
		fn(...)
	end)
	return conn
end

function Signal:Wait()
	table.insert(self.waiting, coroutine.running())
	return coroutine.yield()
end

function Signal:Fire(...)
	for _, h in table.clone(self.handlers) do
		if h.conn.Connected then
			h.fn(...)
		end
	end
	local waiting = self.waiting
	self.waiting = {}
	for _, co in waiting do
		local ok, err = coroutine.resume(co, ...)
		if not ok then
			error(err)
		end
	end
end

function Signal:live()
	local n = 0
	for _, h in self.handlers do
		if h.conn.Connected then
			n += 1
		end
	end
	return n
end

Engine.Signal = Signal

-- Enums -------------------------------------------------------------------------------------------
local function enum(typeName, items)
	local e = {}
	for name, value in items do
		e[name] = { Name = name, Value = value, EnumType = typeName }
	end
	return e
end

Engine.Enum = {
	KeyCode = enum("KeyCode", { ButtonA = 1000, ButtonB = 1001, ButtonSelect = 1002, Escape = 27, E = 101, Unknown = 0 }),
	UserInputType = enum("UserInputType", {
		Gamepad1 = 12,
		Gamepad2 = 13,
		Keyboard = 8,
		MouseButton1 = 0,
		MouseMovement = 4,
		Touch = 7,
	}),
	UserInputState = enum("UserInputState", { Begin = 0, Change = 1, End = 2, Cancel = 3 }),
	ContextActionResult = enum("ContextActionResult", { Sink = 0, Pass = 1 }),
	ContextActionPriority = enum("ContextActionPriority", { Low = 1000, Medium = 2000, Default = 2000, High = 3000 }),
	EasingStyle = enum("EasingStyle", { Quad = 3, Back = 5 }),
	EasingDirection = enum("EasingDirection", { In = 0, Out = 1 }),
	SelectionBehavior = enum("SelectionBehavior", { Escape = 0, Stop = 1 }),
	PlaybackState = enum("PlaybackState", { Begin = 0, Playing = 2, Completed = 4, Cancelled = 5 }),
}
local Enum = Engine.Enum

-- Instances ---------------------------------------------------------------------------------------
local SUPER = {
	TextButton = "GuiButton",
	ImageButton = "GuiButton",
	GuiButton = "GuiObject",
	TextLabel = "GuiObject",
	ImageLabel = "GuiObject",
	Frame = "GuiObject",
	CanvasGroup = "GuiObject",
	ScrollingFrame = "GuiObject",
	TextBox = "GuiObject",
	GuiObject = "GuiBase2d",
	ScreenGui = "LayerCollector",
	LayerCollector = "GuiBase2d",
	GuiBase2d = "Instance",
}

local DEFAULTS = {
	GuiObject = {
		Visible = true,
		Selectable = false,
		ZIndex = 1,
		Active = false,
		SelectionGroup = false,
		Rotation = 0,
		BackgroundTransparency = 0,
	},
	GuiButton = { Selectable = true, Active = true, Modal = false, AutoButtonColor = true },
	TextButton = { Text = "" },
	CanvasGroup = { GroupTransparency = 0 },
	LayerCollector = { Enabled = true, ResetOnSpawn = false },
	ScreenGui = { DisplayOrder = 0 },
	UIScale = { Scale = 1 },
}

local EVENTS = {
	Activated = true,
	MouseEnter = true,
	MouseLeave = true,
	MouseButton1Down = true,
	MouseButton1Up = true,
	DescendantAdded = true,
	AncestryChanged = true,
	Destroying = true,
	ChildAdded = true,
	InputBegan = true,
	LastInputTypeChanged = true,
	Completed = true,
	SelectionGained = true,
	SelectionLost = true,
}

local Instance = {}
local methods = {}
local meta = {}

local function isA(className, wanted)
	local c = className
	while c do
		if c == wanted then
			return true
		end
		c = SUPER[c]
	end
	return wanted == "Instance"
end

function meta.__index(self, key)
	local raw = rawget(self, "_props")
	if raw[key] ~= nil then
		return raw[key]
	end
	if methods[key] then
		return methods[key]
	end
	local extra = rawget(self, "_methods")
	if extra and extra[key] then
		return extra[key]
	end
	if EVENTS[key] then
		local s = Signal.new()
		raw[key] = s
		return s
	end
	local c = rawget(self, "ClassName")
	while c do
		local d = DEFAULTS[c]
		if d and d[key] ~= nil then
			return d[key]
		end
		c = SUPER[c]
	end
	return nil
end

local function descendants(inst, out)
	for _, child in rawget(inst, "_children") do
		table.insert(out, child)
		descendants(child, out)
	end
	return out
end

local function fireChanged(self, key)
	local signals = rawget(self, "_changed")
	local s = signals[key]
	if s then
		s:Fire()
	end
end

local function setParent(self, parent)
	local old = rawget(self, "_parent")
	if old == parent then
		return
	end
	if rawget(self, "_destroyed") and parent ~= nil then
		error("The Parent property of " .. self.Name .. " is locked")
	end
	if old then
		local list = rawget(old, "_children")
		local at = table.find(list, self)
		if at then
			table.remove(list, at)
		end
	end
	rawset(self, "_parent", parent)
	if parent then
		table.insert(rawget(parent, "_children"), self)
	end
	self.AncestryChanged:Fire(self, parent)
	for _, d in descendants(self, {}) do
		d.AncestryChanged:Fire(self, parent)
	end
	if parent then
		parent.ChildAdded:Fire(self)
		local waits = rawget(parent, "_waitChild")[self.Name]
		if waits then
			rawget(parent, "_waitChild")[self.Name] = nil
			for _, co in waits do
				local ok, err = coroutine.resume(co, self)
				if not ok then
					error(err)
				end
			end
		end
		local up = parent
		local added = { self }
		for _, d in descendants(self, {}) do
			table.insert(added, d)
		end
		while up do
			for _, a in added do
				up.DescendantAdded:Fire(a)
			end
			up = rawget(up, "_parent")
		end
	end
end

function meta.__newindex(self, key, value)
	if key == "Parent" then
		setParent(self, value)
		return
	end
	local props = rawget(self, "_props")
	if props[key] == value then
		return
	end
	props[key] = value
	fireChanged(self, key)
end

function Instance.new(className, parent)
	local self = setmetatable({
		ClassName = className,
		_props = { Name = className },
		_children = {},
		_changed = {},
		_attributes = {},
		_waitChild = {},
		_parent = nil,
	}, meta)
	if parent then
		self.Parent = parent
	end
	return self
end

-- Parent reads come from _parent.
local baseIndex = meta.__index
meta.__index = function(self, key)
	if key == "Parent" then
		return rawget(self, "_parent")
	end
	return baseIndex(self, key)
end

function methods:IsA(className)
	return isA(rawget(self, "ClassName"), className)
end

function methods:GetChildren()
	return table.clone(rawget(self, "_children"))
end

function methods:GetDescendants()
	return descendants(self, {})
end

function methods:FindFirstChild(name, recursive)
	local list = if recursive then descendants(self, {}) else rawget(self, "_children")
	for _, c in list do
		if c.Name == name then
			return c
		end
	end
	return nil
end

function methods:FindFirstChildOfClass(className)
	for _, c in rawget(self, "_children") do
		if rawget(c, "ClassName") == className then
			return c
		end
	end
	return nil
end

function methods:IsDescendantOf(ancestor)
	local p = rawget(self, "_parent")
	while p do
		if p == ancestor then
			return true
		end
		p = rawget(p, "_parent")
	end
	return false
end

function methods:GetPropertyChangedSignal(key)
	local signals = rawget(self, "_changed")
	signals[key] = signals[key] or Signal.new()
	return signals[key]
end

function methods:GetFullName()
	local parts = {}
	local p = self
	while p and rawget(p, "ClassName") ~= "DataModel" do
		table.insert(parts, 1, p.Name)
		p = rawget(p, "_parent")
	end
	return table.concat(parts, ".")
end

function methods:WaitForChild(name)
	local found = self:FindFirstChild(name)
	if found then
		return found
	end
	local waits = rawget(self, "_waitChild")
	waits[name] = waits[name] or {}
	table.insert(waits[name], coroutine.running())
	return coroutine.yield()
end

function methods:GetAttribute(name)
	return rawget(self, "_attributes")[name]
end

function methods:SetAttribute(name, value)
	local attrs = rawget(self, "_attributes")
	if attrs[name] == value then
		return
	end
	attrs[name] = value
	local s = rawget(self, "_changed")["@" .. name]
	if s then
		s:Fire()
	end
end

-- Attribute signals share the property-signal table under "@<name>".
function methods:GetAttributeChangedSignal(name)
	local signals = rawget(self, "_changed")
	signals["@" .. name] = signals["@" .. name] or Signal.new()
	return signals["@" .. name]
end

function methods:Destroy()
	if rawget(self, "_destroyed") then
		return
	end
	self.Destroying:Fire()
	for _, c in table.clone(rawget(self, "_children")) do
		c:Destroy()
	end
	setParent(self, nil)
	rawset(self, "_destroyed", true)
end

Engine.Instance = Instance

-- Datatypes ----------------------------------------------------------------------------------------
Engine.TweenInfo = {
	new = function(time, style, direction)
		return { Time = time, EasingStyle = style, EasingDirection = direction }
	end,
}
Engine.UDim2 = {
	fromScale = function(x, y)
		return { X = { Scale = x, Offset = 0 }, Y = { Scale = y, Offset = 0 } }
	end,
}
Engine.Color3 = {
	new = function(r, g, b)
		return { R = r, G = g, B = b }
	end,
	-- Colours from hex keep the hex, so a check can compare them with the token's value.
	fromHex = function(hex)
		return { Hex = string.upper((string.gsub(hex, "^#", ""))) }
	end,
}

-- Services and the world ----------------------------------------------------------------------------
function Engine.newWorld()
	local world = { tweens = {}, guid = 0, lastInputType = Enum.UserInputType.MouseMovement, log = {} }
	local game = Instance.new("DataModel")
	game.Name = "Game"
	local services = {}
	local function service(name)
		local s = Instance.new(name)
		s.Name = name
		s.Parent = game
		services[name] = s
		return s
	end
	rawset(game, "_methods", {
		GetService = function(_, name)
			return services[name] or error("no mock service " .. name)
		end,
	})

	local players = service("Players")
	local player = Instance.new("Player")
	player.Name = "Player1"
	player.Parent = players
	local playerGui = Instance.new("PlayerGui")
	playerGui.Name = "PlayerGui"
	playerGui.Parent = player
	players.LocalPlayer = player

	local gui = service("GuiService")
	gui.SelectedObject = nil

	local http = service("HttpService")
	rawset(http, "_methods", {
		GenerateGUID = function(_, _wrap)
			world.guid += 1
			return string.format("guid-%04d", world.guid)
		end,
		JSONDecode = function(_, text)
			return serde.decode("json", text)
		end,
	})

	-- The camera the design runtime reads the device class from; tests change ViewportSize.
	local workspace = service("Workspace")
	local camera = Instance.new("Camera")
	camera.ViewportSize = { X = 1920, Y = 1080 }
	camera.Parent = workspace
	workspace.CurrentCamera = camera
	world.workspace = workspace
	world.camera = camera

	local uis = service("UserInputService")
	rawset(uis, "_methods", {
		GetLastInputType = function()
			return world.lastInputType
		end,
		GetFocusedTextBox = function()
			return nil
		end,
	})

	-- ContextActionService: higher priority first, then the latest binding; anything but Pass sinks.
	local cas = service("ContextActionService")
	local bindings = {}
	local order = 0
	rawset(cas, "_methods", {
		BindActionAtPriority = function(_, name, fn, _touch, priority, ...)
			for i, b in bindings do
				if b.name == name then
					table.remove(bindings, i)
					break
				end
			end
			order += 1
			table.insert(bindings, { name = name, fn = fn, priority = priority, keys = { ... }, order = order })
		end,
		BindAction = function(self, name, fn, touch, ...)
			self:BindActionAtPriority(name, fn, touch, Enum.ContextActionPriority.Default.Value, ...)
		end,
		UnbindAction = function(_, name)
			for i, b in bindings do
				if b.name == name then
					table.remove(bindings, i)
					return
				end
			end
		end,
	})
	world.bindings = bindings

	local tweenService = service("TweenService")
	rawset(tweenService, "_methods", {
		Create = function(_, inst, info, goals)
			local tween = Instance.new("Tween")
			local entry = { tween = tween, inst = inst, info = info, goals = goals, state = "idle" }
			rawset(tween, "_methods", {
				Play = function()
					entry.state = "playing"
					table.insert(world.tweens, entry)
				end,
				Cancel = function()
					if entry.state == "playing" then
						entry.state = "cancelled"
						tween.Completed:Fire(Enum.PlaybackState.Cancelled)
					end
				end,
			})
			return tween
		end,
	})

	world.game = game
	world.playerGui = playerGui
	world.gui = gui
	world.uis = uis
	world.cas = cas
	world.Enum = Enum
	world.Instance = Instance
	return world
end

-- Finish every playing tween: apply its goals, then fire Completed.
function Engine.flushTweens(world)
	local list = world.tweens
	world.tweens = {}
	for _, e in list do
		if e.state == "playing" then
			for k, v in e.goals do
				e.inst[k] = v
			end
			e.state = "completed"
			e.tween.Completed:Fire(Enum.PlaybackState.Completed)
		end
	end
end

-- Route a key press the way the docs describe ContextActionService: highest priority, then the most
-- recent binding; a handler that does not return Pass sinks the input. Returns the names that ran.
function Engine.dispatch(world, keyCode, state)
	local list = {}
	for _, b in world.bindings do
		if table.find(b.keys, keyCode) then
			table.insert(list, b)
		end
	end
	table.sort(list, function(a, b)
		if a.priority ~= b.priority then
			return a.priority > b.priority
		end
		return a.order > b.order
	end)
	local ran = {}
	local input = { KeyCode = keyCode, UserInputState = state or Enum.UserInputState.Begin }
	for _, b in list do
		-- A handler may unbind actions; skip any that are gone.
		local still = false
		for _, live in world.bindings do
			if live == b then
				still = true
			end
		end
		if still then
			table.insert(ran, b.name)
			local result = b.fn(b.name, input.UserInputState, input)
			if result ~= Enum.ContextActionResult.Pass then
				break
			end
		end
	end
	return ran
end

function Engine.inputBegan(world, keyCode, processed)
	world.uis.InputBegan:Fire({ KeyCode = keyCode, UserInputState = Enum.UserInputState.Begin }, processed)
end

-- A key press nothing in the engine consumed: InputBegan reports it unprocessed, then
-- ContextActionService routes it. Returns the action names that ran.
function Engine.press(world, keyCode)
	Engine.inputBegan(world, keyCode, false)
	return Engine.dispatch(world, keyCode)
end

-- A ButtonB press the engine used to cancel the gamepad selection: the selection clears,
-- InputBegan reports the press as processed, and ContextActionService never sees it.
function Engine.cancelSelection(world)
	world.gui.SelectedObject = nil
	Engine.inputBegan(world, Engine.Enum.KeyCode.ButtonB, true)
end

function Engine.setClock(t)
	now = t
end

function Engine.advance(dt)
	now += dt
end

function Engine.clock()
	return now
end

-- Globals for a controller chunk: Roblox names from this engine, the rest from Lune.
function Engine.environment(world, scriptParent)
	local script = Instance.new("LocalScript")
	script.Name = "Controller"
	if scriptParent then
		script.Parent = scriptParent
	end
	local env = {
		game = world.game,
		script = script,
		Enum = Enum,
		Instance = Instance,
		TweenInfo = Engine.TweenInfo,
		UDim2 = Engine.UDim2,
		Color3 = Engine.Color3,
		os = { clock = Engine.clock },
		workspace = world.workspace,
	}
	return setmetatable(env, { __index = _G }), script
end

return Engine
