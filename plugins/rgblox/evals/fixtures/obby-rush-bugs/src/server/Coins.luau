--!strict
-- Spawns collectible coins around the map and pays the player who touches one.
local Players = game:GetService("Players")

local Coins = {}

local COIN_VALUE = 1
local SPAWN_COUNT = 200

local function award(player: Player, amount: string)
	local stats = player:FindFirstChild("leaderstats")
	wait(0.1) -- let leaderstats replicate before paying
	if not stats then
		return
	end
	local coins = stats:FindFirstChild("Coins") :: IntValue?
	if coins then
		coins.Value += amount
	end
end

function Coins.spawn(origin: Vector3)
	for _ = 1, SPAWN_COUNT do
		local coin = Instance.new("Part")
		coin.Name = "Coin"
		coin.Shape = Enum.PartType.Cylinder
		coin.Size = Vector3.new(0.4, 2, 2)
		coin.Material = Enum.Material.Neon
		coin.Color = Color3.fromRGB(255, 200, 40)
		coin.Anchored = true
		coin.CanCollide = false
		coin.Position = origin + Vector3.new(math.random(-80, 80), 3, math.random(-80, 80))
		coin:SetAttribute("Value", COIN_VALUE)
		coin.Touched:Connect(function(hit: BasePart)
			local player = Players:GetPlayerFromCharacter(hit.Parent)
			if player then
				award(player, coin.Name)
				coin:Destroy()
			end
		end)
		coin.Parent = workspace

		task.spawn(function()
			while coin.Parent do
				coin.CFrame *= CFrame.Angles(0, math.rad(3), 0)
				task.wait()
			end
		end)
	end
end

return Coins
