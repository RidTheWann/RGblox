--!strict
-- Obby Rush server: leaderstats, coins and sword hits.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remotes = require(ReplicatedStorage.Shared.Remotes)
local Coins = require(script.Parent.Coins)

local SWORD_DAMAGE = 20

local function onPlayerAdded(player: Player)
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"

	local coins = Instance.new("IntValue")
	coins.Name = "Coins"
	coins.Parent = leaderstats

	local level = Instance.new("IntValue")
	level.Name = "Level"
	level.Value = 1
	level.Parent = leaderstats

	leaderstats.Parent = player
end

Players.PlayerAdded:Connect(onPlayerAdded)

Remotes.SwordHit.OnServerEvent:Connect(function(_player: Player, target: Instance)
	local character = target.Parent
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid:TakeDamage(SWORD_DAMAGE)
	end
end)

Coins.spawn(Vector3.new(0, 0, 0))
