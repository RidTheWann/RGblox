/**
 * The --!strict LocalScript gui_build writes with emit_controller (ADR-021): hover and press tweens, Toggle_
 * buttons, and a modal stack. A modal is a root child of the screen holding a CloseButton; while one is shown a
 * backdrop takes pointer input, Esc/ButtonB close the topmost modal through ContextActionService (latest binding
 * first, sunk), and gamepad focus stays inside it. tests/gui-controller.test.ts type-checks, formats and lints it
 * for every template and drives it through scripted input on a Lune mock of the engine; Studio has not run it.
 */
export interface GuiControllerOptions {
  /** Put the first button in gamepad focus when the screen starts: for menus, never for a HUD (focus takes the stick). */
  focusOnStart?: boolean;
  /** Also run design-document modes, component states, prototype actions and responsive views (ADR-037). */
  design?: boolean;
}

/** The design-document runtime (ADR-037), inside attach(): it reads only the attributes gui_build wrote. */
const DESIGN_RUNTIME = `	-- Design documents (ADR-037): modes, component states, prototype actions and responsive views, all read from
	-- attributes gui_build wrote. Game code switches the mode with screen:SetAttribute("RGbloxMode", "<mode>").
	local function decode(value: any): { [string]: any }
		if type(value) ~= "string" then
			return {}
		end
		local ok, out = pcall(HttpService.JSONDecode, HttpService, value)
		return if ok and type(out) == "table" then out else {}
	end
	local modes = decode(screen:GetAttribute("RGbloxModes"))
	local stateInfo = HOVER_INFO
	local motion = decode(screen:GetAttribute("RGbloxMotion"))
	if type(motion.seconds) == "number" and type(motion.easing) == "string" then
		local found, style = pcall(function(): any
			return (Enum.EasingStyle :: any)[motion.easing]
		end)
		if found and style then
			stateInfo = TweenInfo.new(motion.seconds, style, Enum.EasingDirection.Out)
		end
	end

	local function tokenColor(name: string): Color3?
		local mode = screen:GetAttribute("RGbloxMode")
		local set = if type(mode) == "string" then modes[mode] else nil
		local hex = if type(set) == "table" then set[name] else nil
		return if type(hex) == "string" then Color3.fromHex(hex) else nil
	end

	-- Paints inst from { Property = token }; "UIStroke.Color" paints its stroke, "Ink" and "Knock" the parts of a
	-- native icon (Knock: the cut-outs, in the colour of the surface behind). Tweened when info is given.
	local function paint(inst: Instance, binds: { [string]: any }, info: TweenInfo?)
		for prop, name in binds do
			local color = if type(name) == "string" then tokenColor(name) else nil
			if color and (prop == "Ink" or prop == "Knock") then
				for _, part in inst:GetChildren() do
					if part:IsA("Frame") and (string.sub(part.Name, -5) == "Knock") == (prop == "Knock") then
						part.BackgroundColor3 = color
					end
				end
				if prop == "Ink" and inst:IsA("ImageLabel") then
					inst.ImageColor3 = color
				end
				continue
			end
			local target: Instance? = inst
			local key = prop
			local childClass, childProp = string.match(prop, "^(%w+)%.(%w+)$")
			if childClass and childProp then
				target = inst:FindFirstChildOfClass(childClass)
				key = childProp
			end
			if color and target then
				if info then
					TweenService:Create(target, info, { [key] = color }):Play()
				else
					(target :: any)[key] = color
				end
			end
		end
	end

	local function applyMode()
		for _, desc in screen:GetDescendants() do
			local binds = desc:GetAttribute("RGbloxBind")
			if binds ~= nil then
				paint(desc, decode(binds), nil)
			end
		end
	end

	local function deviceClass(): string
		local camera = workspace.CurrentCamera
		local width = if camera then camera.ViewportSize.X else 1920
		return if width <= 900 then "phone" elseif width <= 1366 then "tablet" else "desktop"
	end

	-- Each root child with RGbloxView is one view; RGbloxViewports lists the device classes it serves.
	local function showViews()
		local view = screen:GetAttribute("RGbloxView")
		local device = deviceClass()
		for _, child in screen:GetChildren() do
			local name = child:GetAttribute("RGbloxView")
			if child:IsA("GuiObject") and type(name) == "string" then
				local serves = child:GetAttribute("RGbloxViewports")
				child.Visible = name == view
					and (
						type(serves) ~= "string"
						or string.find("," .. serves .. ",", "," .. device .. ",", 1, true) ~= nil
					)
			end
		end
	end

	local function act(btn: GuiButton, action: string)
		local verb, arg = string.match(action, "^(%a+):?(.*)$")
		if verb == "open" then
			local target = screen:FindFirstChild(arg or "")
			if target and target:IsA("GuiObject") then
				target.Visible = true
			end
		elseif verb == "close" then
			for _, m in modals do
				if btn:IsDescendantOf(m.root) then
					close(m)
				end
			end
		elseif verb == "navigate" then
			screen:SetAttribute("RGbloxView", arg)
		elseif verb == "mode" then
			screen:SetAttribute("RGbloxMode", arg)
		end
	end

	local function wireDesign(btn: GuiButton)
		-- A disabled instance keeps its baked disabled look and runs no action.
		if btn:GetAttribute("RGbloxDisabled") == true then
			return
		end
		local action = btn:GetAttribute("RGbloxAction")
		if type(action) == "string" then
			table.insert(
				connections,
				btn.Activated:Connect(function()
					act(btn, action)
				end)
			)
		end
		local states = decode(btn:GetAttribute("RGbloxStates"))
		if next(states) == nil then
			return
		end
		local base = decode(btn:GetAttribute("RGbloxBind"))
		-- A state paints over the base binds, so leaving one state (pressed to hover) restores what it changed.
		local function show(state: string)
			local look = table.clone(base)
			local s = states[state]
			if type(s) == "table" then
				for prop, name in s do
					look[prop] = name
				end
			end
			paint(btn, look, stateInfo)
		end
		local events: { [string]: RBXScriptSignal } = {
			hover = btn.MouseEnter,
			default = btn.MouseLeave,
			pressed = btn.MouseButton1Down,
			focused = btn.SelectionGained,
		}
		for state, event in events do
			table.insert(
				connections,
				event:Connect(function()
					show(state)
				end)
			)
		end
		table.insert(
			connections,
			btn.MouseButton1Up:Connect(function()
				show("hover")
			end)
		)
		table.insert(
			connections,
			btn.SelectionLost:Connect(function()
				show("default")
			end)
		)
	end

	for _, desc in screen:GetDescendants() do
		if desc:IsA("GuiButton") then
			wireDesign(desc)
		end
	end
	table.insert(connections, screen:GetAttributeChangedSignal("RGbloxMode"):Connect(applyMode))
	table.insert(connections, screen:GetAttributeChangedSignal("RGbloxView"):Connect(showViews))
	local camera = workspace.CurrentCamera
	if camera then
		table.insert(connections, camera:GetPropertyChangedSignal("ViewportSize"):Connect(showViews))
	end
	applyMode()
	showViews()

`;

export function guiControllerSource(screenName: string, opts: GuiControllerOptions = {}): string {
  const safeName = screenName.replace(/[^A-Za-z0-9_-]/g, "") || "AppGui";
  return `--!strict
-- Auto-generated by RGblox gui_build: hover and press tweens, Toggle_ buttons and a modal stack.
-- A modal is a direct child of the screen that holds a button named CloseButton. Open one by making it
-- Visible (or by enabling the screen); this script closes it by fading it out and setting Visible = false.
-- While a modal is shown:
--   * a backdrop just under it takes clicks and taps, so nothing behind it (a HUD included) receives them;
--   * Esc and ButtonB close the topmost modal only: each open modal binds them through ContextActionService,
--     the latest binding runs first and sinks the key, so the modal under it and the HUD never see it;
--   * gamepad selection starts inside it, cannot leave it, and is handed back when it closes.
local ContextActionService = game:GetService("ContextActionService")
local GuiService = game:GetService("GuiService")
local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")

local SCREEN_NAME = "${safeName}"
-- Put the first button in gamepad focus when the screen starts (never on a HUD: focus there takes the stick).
local FOCUS_ON_START = ${opts.focusOnStart === true ? "true" : "false"}
-- A click or tap on the backdrop closes the modal when true. Off by default: a stray tap should not cancel a purchase.
local CLOSE_ON_BACKDROP = false
local BACKDROP_TRANSPARENCY = 0.6
local CLOSE_KEYS = { Enum.KeyCode.ButtonB, Enum.KeyCode.Escape }
-- Seconds within which a ButtonB press and the engine clearing the gamepad selection count as one press.
local BACK_PRESS_WINDOW = 0.3
-- PlayerGui attribute: when a back press last closed a modal, so a second screen's script does not close another.
local BACK_CLOSE_ATTRIBUTE = "RGbloxBackCloseClock"

local HOVER_INFO = TweenInfo.new(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
local MODAL_INFO = TweenInfo.new(0.22, Enum.EasingStyle.Back, Enum.EasingDirection.Out)

local playerGui = Players.LocalPlayer:WaitForChild("PlayerGui")

type Modal = {
	root: GuiObject,
	backdrop: TextButton,
	action: string,
	open: boolean,
	closing: Tween?,
	hiddenByScript: boolean,
	returnTo: GuiObject?,
}

local function usingGamepad(): boolean
	return string.sub(UserInputService:GetLastInputType().Name, 1, 7) == "Gamepad"
end

local function firstSelectable(root: Instance): GuiObject?
	local fallback: GuiObject? = nil
	for _, desc in root:GetDescendants() do
		if desc:IsA("GuiButton") and desc.Selectable and desc.Visible then
			if desc.Name ~= "CloseButton" then
				return desc
			end
			fallback = fallback or desc
		end
	end
	return fallback
end

local function playClick(screen: Instance)
	local sound = screen:FindFirstChild("ClickSound", true)
	if sound and sound:IsA("Sound") then
		sound:Play()
	end
end

local function tweenScale(btn: GuiObject, target: number, rot: number?)
	local uiScale = btn:FindFirstChildOfClass("UIScale")
	if uiScale then
		TweenService:Create(uiScale, HOVER_INFO, { Scale = target }):Play()
	end
	if rot ~= nil then
		TweenService:Create(btn, HOVER_INFO, { Rotation = rot }):Play()
	end
end

local function attach(screen: LayerCollector): () -> ()
	local connections: { RBXScriptConnection } = {}
	local modals: { Modal } = {}
	local stack: { Modal } = {}
	local backdrops: { [Instance]: boolean } = {}
	local bound: { [Instance]: boolean } = {}

	local function bindButton(btn: GuiButton)
		if bound[btn] or backdrops[btn] then
			return
		end
		bound[btn] = true
		table.insert(
			connections,
			btn.MouseEnter:Connect(function()
				tweenScale(btn, 1.04, 1)
			end)
		)
		table.insert(
			connections,
			btn.MouseLeave:Connect(function()
				tweenScale(btn, 1.0, 0)
			end)
		)
		table.insert(
			connections,
			btn.MouseButton1Down:Connect(function()
				tweenScale(btn, 0.95, 0)
			end)
		)
		table.insert(
			connections,
			btn.MouseButton1Up:Connect(function()
				tweenScale(btn, 1.04, 0)
			end)
		)
		table.insert(
			connections,
			btn.Activated:Connect(function()
				playClick(screen)
				if string.sub(btn.Name, 1, 7) == "Toggle_" and btn:IsA("TextButton") then
					btn.Text = if btn.Text == "ON" then "OFF" else "ON"
					-- Fire a RemoteEvent here for settings the server keeps.
				end
			end)
		)
	end

	local function topModal(): Modal?
		return stack[#stack]
	end

	local function raise(m: Modal)
		local top = 0
		for _, child in screen:GetChildren() do
			if child ~= m.root and child ~= m.backdrop and child:IsA("GuiObject") then
				top = math.max(top, child.ZIndex)
			end
		end
		m.backdrop.ZIndex = top + 1
		m.root.ZIndex = top + 2
	end

	local function focus(target: GuiObject?)
		if GuiService.SelectedObject ~= target then
			GuiService.SelectedObject = target
		end
	end

	local close: (m: Modal) -> ()

	-- One back press closes one modal, whichever path saw it first (here or a second screen's script).
	local function backClose(m: Modal)
		local last = playerGui:GetAttribute(BACK_CLOSE_ATTRIBUTE)
		if type(last) == "number" and os.clock() - last < BACK_PRESS_WINDOW then
			return
		end
		playerGui:SetAttribute(BACK_CLOSE_ATTRIBUTE, os.clock())
		close(m)
	end

	local function activate(m: Modal)
		if m.open then
			return
		end
		m.open = true
		m.hiddenByScript = false
		if m.closing then
			m.closing:Cancel()
			m.closing = nil
		end
		local root = m.root
		if root:IsA("CanvasGroup") then
			root.GroupTransparency = 1
			TweenService:Create(root, MODAL_INFO, { GroupTransparency = 0 }):Play()
		end
		raise(m)
		m.backdrop.Visible = true
		table.insert(stack, m)
		ContextActionService:BindActionAtPriority(
			m.action,
			function(_: string, state: Enum.UserInputState, _: InputObject): Enum.ContextActionResult?
				if not m.open or not root:IsDescendantOf(game) then
					ContextActionService:UnbindAction(m.action)
					return Enum.ContextActionResult.Pass
				end
				if state == Enum.UserInputState.Begin then
					backClose(m)
				end
				return Enum.ContextActionResult.Sink
			end,
			false,
			Enum.ContextActionPriority.High.Value,
			table.unpack(CLOSE_KEYS)
		)
		local selected = GuiService.SelectedObject
		if selected == nil or not selected:IsDescendantOf(root) then
			m.returnTo = selected
			if usingGamepad() then
				focus(firstSelectable(root))
			end
		end
	end

	local function deactivate(m: Modal)
		if not m.open then
			return
		end
		m.open = false
		local at = table.find(stack, m)
		if at then
			table.remove(stack, at)
		end
		ContextActionService:UnbindAction(m.action)
		m.backdrop.Visible = false
		local selected = GuiService.SelectedObject
		if (selected ~= nil and selected:IsDescendantOf(m.root)) or (selected == nil and usingGamepad()) then
			local below = topModal()
			local back = m.returnTo
			m.returnTo = nil
			if below then
				focus(firstSelectable(below.root))
			elseif back and back:IsDescendantOf(game) and back.Visible then
				focus(back)
			else
				focus(nil)
			end
		end
	end

	close = function(m: Modal)
		if not m.open then
			return
		end
		m.hiddenByScript = true
		deactivate(m)
		local root = m.root
		if root:IsA("CanvasGroup") then
			local fade = TweenService:Create(root, HOVER_INFO, { GroupTransparency = 1 })
			m.closing = fade
			fade.Completed:Connect(function(state: Enum.PlaybackState)
				if state == Enum.PlaybackState.Completed and m.closing == fade then
					m.closing = nil
					root.Visible = false
				end
			end)
			fade:Play()
		else
			root.Visible = false
		end
	end

	local function sync(m: Modal)
		if m.closing then
			return
		end
		if screen.Enabled and m.root.Visible then
			activate(m)
		else
			deactivate(m)
		end
	end

	for _, child in screen:GetChildren() do
		local closeButton = child:FindFirstChild("CloseButton", true)
		if child:IsA("GuiObject") and closeButton and closeButton:IsA("GuiButton") then
			local backdrop = Instance.new("TextButton")
			backdrop.Name = child.Name .. "Backdrop"
			backdrop.Text = ""
			backdrop.AutoButtonColor = false
			backdrop.Selectable = false
			backdrop.Modal = true
			backdrop.BackgroundColor3 = Color3.new(0, 0, 0)
			backdrop.BackgroundTransparency = BACKDROP_TRANSPARENCY
			backdrop.BorderSizePixel = 0
			backdrop.Size = UDim2.fromScale(1, 1)
			backdrop.Visible = false
			backdrops[backdrop] = true
			backdrop.Parent = screen
			local m: Modal = {
				root = child,
				backdrop = backdrop,
				action = "RGbloxCloseModal/" .. child.Name .. "/" .. HttpService:GenerateGUID(false),
				open = false,
				closing = nil,
				hiddenByScript = false,
				returnTo = nil,
			}
			table.insert(modals, m)
			child.SelectionGroup = true
			child.SelectionBehaviorUp = Enum.SelectionBehavior.Stop
			child.SelectionBehaviorDown = Enum.SelectionBehavior.Stop
			child.SelectionBehaviorLeft = Enum.SelectionBehavior.Stop
			child.SelectionBehaviorRight = Enum.SelectionBehavior.Stop
			for _, desc in child:GetDescendants() do
				if desc.Name == "CloseButton" and desc:IsA("GuiButton") then
					table.insert(
						connections,
						desc.Activated:Connect(function()
							close(m)
						end)
					)
				end
			end
			table.insert(
				connections,
				backdrop.Activated:Connect(function()
					if CLOSE_ON_BACKDROP and topModal() == m then
						close(m)
					end
				end)
			)
			table.insert(
				connections,
				child:GetPropertyChangedSignal("Visible"):Connect(function()
					sync(m)
				end)
			)
		end
	end

	for _, desc in screen:GetDescendants() do
		if desc:IsA("GuiButton") then
			bindButton(desc)
		end
	end
	table.insert(
		connections,
		screen.DescendantAdded:Connect(function(desc: Instance)
			if desc:IsA("GuiButton") then
				bindButton(desc)
			end
		end)
	)

	if #modals > 0 then
		table.insert(
			connections,
			screen:GetPropertyChangedSignal("Enabled"):Connect(function()
				for _, m in modals do
					if screen.Enabled and m.hiddenByScript and not m.closing then
						-- The game opened the screen again: show the modal this script hid.
						m.hiddenByScript = false
						m.root.Visible = true
					end
					sync(m)
				end
			end)
		)

		-- When a gamepad selection is active the engine may take ButtonB to cancel it, so the key never
		-- reaches ContextActionService. If the selection it cancelled was in the topmost modal, close that.
		local lastBack = -math.huge
		local pending: Modal? = nil
		local pendingAt = -math.huge
		local lastSelected: GuiObject? = GuiService.SelectedObject
		table.insert(
			connections,
			UserInputService.InputBegan:Connect(function(input: InputObject, _: boolean)
				if input.KeyCode ~= Enum.KeyCode.ButtonB then
					return
				end
				lastBack = os.clock()
				local m = pending
				pending = nil
				if m and m.open and lastBack - pendingAt < BACK_PRESS_WINDOW then
					backClose(m)
				end
			end)
		)
		table.insert(
			connections,
			GuiService:GetPropertyChangedSignal("SelectedObject"):Connect(function()
				local now = GuiService.SelectedObject
				local before = lastSelected
				lastSelected = now
				if now ~= nil or before == nil then
					return
				end
				local m = topModal()
				if not m or not before:IsDescendantOf(m.root) then
					return
				end
				if os.clock() - lastBack < BACK_PRESS_WINDOW then
					backClose(m)
				else
					pending = m
					pendingAt = os.clock()
				end
			end)
		)
		table.insert(
			connections,
			UserInputService.LastInputTypeChanged:Connect(function()
				local m = topModal()
				if m and usingGamepad() and GuiService.SelectedObject == nil then
					focus(firstSelectable(m.root))
				end
			end)
		)
	end

${opts.design === true ? DESIGN_RUNTIME : ""}	for _, m in modals do
		sync(m)
	end
	if FOCUS_ON_START and #stack == 0 and screen.Enabled and usingGamepad() then
		focus(firstSelectable(screen))
	end

	return function()
		for _, c in connections do
			c:Disconnect()
		end
		table.clear(connections)
		for _, m in modals do
			ContextActionService:UnbindAction(m.action)
			m.open = false
			if m.closing then
				m.closing:Cancel()
				m.closing = nil
			end
			m.backdrop:Destroy()
		end
		table.clear(stack)
	end
end

local holder = script.Parent
local screen: Instance = if holder and holder:IsA("LayerCollector") then holder else playerGui:WaitForChild(SCREEN_NAME)
while screen:IsA("LayerCollector") do
	local detach = attach(screen)
	local done = false
	local gone = screen.Destroying:Connect(function()
		if not done then
			done = true
			detach()
		end
	end)
	while screen:IsDescendantOf(playerGui) do
		screen.AncestryChanged:Wait()
	end
	gone:Disconnect()
	if not done then
		done = true
		detach()
	end
	if holder == screen then
		break
	end
	-- ResetOnSpawn (or the game) replaced the screen: attach to the new one.
	screen = playerGui:WaitForChild(SCREEN_NAME)
end
`;
}
