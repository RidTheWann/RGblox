# DataStore patterns

Every `luau` block in this file is type-checked in RGblox's CI.

## Profile load/save with UpdateAsync and BindToClose

```luau
--!strict
local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")

local STORE = DataStoreService:GetDataStore("PlayerProfiles_v1")
local SCHEMA_VERSION = 1

export type Profile = { version: number, coins: number }

local profiles: { [Player]: Profile } = {}
local loadFailed: { [Player]: boolean } = {}

local function defaultProfile(): Profile
	return { version = SCHEMA_VERSION, coins = 0 }
end

local function migrate(data: any): Profile
	if typeof(data) ~= "table" then
		return defaultProfile()
	end
	local profile = defaultProfile()
	if typeof(data.coins) == "number" then
		profile.coins = data.coins
	end
	return profile
end

local function load(player: Player)
	local key = "u_" .. player.UserId
	for attempt = 1, 3 do
		local ok, result = pcall(function()
			return STORE:GetAsync(key)
		end)
		if ok then
			profiles[player] = migrate(result)
			return
		end
		task.wait(attempt)
	end
	-- Never let a player play on a blank profile that would overwrite real data on leave.
	loadFailed[player] = true
	player:Kick("Could not load your data. Please rejoin.")
end

local function save(player: Player)
	local profile = profiles[player]
	if not profile or loadFailed[player] then
		return
	end
	local key = "u_" .. player.UserId
	local ok, err = pcall(function()
		STORE:UpdateAsync(key, function(_old: any)
			return profile
		end)
	end)
	if not ok then
		warn("save failed for", player.UserId, err)
	end
end

Players.PlayerAdded:Connect(load)
Players.PlayerRemoving:Connect(function(player: Player)
	save(player)
	profiles[player] = nil
	loadFailed[player] = nil
end)

game:BindToClose(function()
	for _, player in Players:GetPlayers() do
		task.spawn(save, player)
	end
	task.wait(3)
end)
```
