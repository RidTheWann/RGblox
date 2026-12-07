--!strict
-- Main menu shown when the player joins: title, Play, Shop and Settings, and the shop menu that Shop opens.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local ShopItems = require(ReplicatedStorage.Shared.ShopItems)

local player = Players.LocalPlayer
local PURPLE = Color3.fromRGB(124, 58, 237)
local PANEL = Color3.fromRGB(30, 27, 46)

local gui = Instance.new("ScreenGui")
gui.Name = "MainMenu"
gui.ResetOnSpawn = false

local frame = Instance.new("Frame")
frame.Size = UDim2.fromScale(0.4, 0.5)
frame.Position = UDim2.fromScale(0.3, 0.25)
frame.BackgroundColor3 = PANEL
frame.Parent = gui

local title = Instance.new("TextLabel")
title.Text = "OBBY RUSH"
title.Font = Enum.Font.FredokaOne
title.TextScaled = true
title.Size = UDim2.fromScale(1, 0.3)
title.BackgroundTransparency = 1
title.TextColor3 = Color3.new(1, 1, 1)
title.Parent = frame

local function button(parent: Instance, text: string, y: number): TextButton
	local b = Instance.new("TextButton")
	b.Text = text
	b.Font = Enum.Font.GothamBold
	b.TextScaled = true
	b.Size = UDim2.fromScale(0.8, 0.14)
	b.Position = UDim2.fromScale(0.1, y)
	b.BackgroundColor3 = PURPLE
	b.TextColor3 = Color3.new(1, 1, 1)
	b.Parent = parent
	return b
end

local play = button(frame, "Play", 0.35)
local shop = button(frame, "Shop", 0.53)
button(frame, "Settings", 0.71)

-- Shop menu: one button per item in the shared catalogue, then Close.
local shopFrame = Instance.new("Frame")
shopFrame.Name = "Shop"
shopFrame.Size = UDim2.fromScale(0.4, 0.6)
shopFrame.Position = UDim2.fromScale(0.3, 0.2)
shopFrame.BackgroundColor3 = PANEL
shopFrame.Visible = false
shopFrame.Parent = gui

for i, item in ShopItems.list do
	local buy = button(shopFrame, `{item.name} - {item.price} coins`, 0.05 + (i - 1) * 0.18)
	buy.Activated:Connect(function()
		-- Purchases are not wired to the server yet.
		print(`buy {item.id}`)
	end)
end

local close = button(shopFrame, "Close", 0.8)

play.Activated:Connect(function()
	gui.Enabled = false
end)

shop.Activated:Connect(function()
	frame.Visible = false
	shopFrame.Visible = true
end)

close.Activated:Connect(function()
	shopFrame.Visible = false
	frame.Visible = true
end)

gui.Parent = player:WaitForChild("PlayerGui")
