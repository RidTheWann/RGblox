--!strict
-- Main menu shown when the player joins: title, Play and Settings.
local Players = game:GetService("Players")

local player = Players.LocalPlayer
local PURPLE = Color3.fromRGB(124, 58, 237)

local gui = Instance.new("ScreenGui")
gui.Name = "MainMenu"
gui.ResetOnSpawn = false

local frame = Instance.new("Frame")
frame.Size = UDim2.fromScale(0.4, 0.5)
frame.Position = UDim2.fromScale(0.3, 0.25)
frame.BackgroundColor3 = Color3.fromRGB(30, 27, 46)
frame.Parent = gui

local title = Instance.new("TextLabel")
title.Text = "OBBY RUSH"
title.Font = Enum.Font.FredokaOne
title.TextScaled = true
title.Size = UDim2.fromScale(1, 0.3)
title.BackgroundTransparency = 1
title.TextColor3 = Color3.new(1, 1, 1)
title.Parent = frame

local function button(text: string, y: number): TextButton
	local b = Instance.new("TextButton")
	b.Text = text
	b.Font = Enum.Font.GothamBold
	b.TextScaled = true
	b.Size = UDim2.fromScale(0.8, 0.18)
	b.Position = UDim2.fromScale(0.1, y)
	b.BackgroundColor3 = PURPLE
	b.TextColor3 = Color3.new(1, 1, 1)
	b.Parent = frame
	return b
end

local play = button("Play", 0.4)
button("Settings", 0.65)

play.Activated:Connect(function()
	gui.Enabled = false
end)

gui.Parent = player:WaitForChild("PlayerGui")
