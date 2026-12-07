--!strict
-- Sword: click to swing and tell the server what was hit.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remotes = require(ReplicatedStorage.Shared.Remotes)

local player = Players.LocalPlayer
local mouse = player:GetMouse()
local swinging = false

mouse.Button1Down:Connect(function()
	if swinging then
		return
	end
	swinging = true
	local target = mouse.Target
	if target then
		Remotes.SwordHit:FireServer(target)
	end
	wait(0.5)
	swinging = false
end)
