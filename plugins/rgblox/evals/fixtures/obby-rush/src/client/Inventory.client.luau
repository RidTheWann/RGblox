--!strict
-- Inventory screen: a grid of item slots, toggled with the I key.
local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")

local player = Players.LocalPlayer
local ITEMS = { "Sword", "Speed Coil", "Gravity Coil", "Coin Magnet" }

local gui = Instance.new("ScreenGui")
gui.Name = "Inventory"
gui.Enabled = false
gui.ResetOnSpawn = false

local panel = Instance.new("Frame")
panel.Size = UDim2.fromScale(0.5, 0.6)
panel.Position = UDim2.fromScale(0.25, 0.2)
panel.BackgroundColor3 = Color3.fromRGB(30, 27, 46)
panel.Parent = gui

local corner = Instance.new("UICorner")
corner.CornerRadius = UDim.new(0, 12)
corner.Parent = panel

local grid = Instance.new("UIGridLayout")
grid.CellSize = UDim2.fromOffset(96, 96)
grid.CellPadding = UDim2.fromOffset(8, 8)
grid.Parent = panel

for _, name in ITEMS do
	local slot = Instance.new("TextButton")
	slot.Name = name
	slot.Text = name
	slot.Font = Enum.Font.Gotham
	slot.TextWrapped = true
	slot.BackgroundColor3 = Color3.fromRGB(124, 58, 237)
	slot.TextColor3 = Color3.new(1, 1, 1)
	slot.Parent = panel
end

UserInputService.InputBegan:Connect(function(input: InputObject, processed: boolean)
	if not processed and input.KeyCode == Enum.KeyCode.I then
		gui.Enabled = not gui.Enabled
	end
end)

gui.Parent = player:WaitForChild("PlayerGui")
