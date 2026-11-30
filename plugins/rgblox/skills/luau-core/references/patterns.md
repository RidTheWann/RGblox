# Luau patterns for RGblox games

Every `luau` block in this file is type-checked in RGblox's CI (luau-lsp, strict, Roblox definitions).

## Module with typed state and cleanup

```luau
--!strict
local Players = game:GetService("Players")

export type Session = {
	player: Player,
	joinedAt: number,
	connections: { RBXScriptConnection },
}

local Sessions = {}
local active: { [Player]: Session } = {}

function Sessions.start(player: Player): Session
	local session: Session = { player = player, joinedAt = os.clock(), connections = {} }
	table.insert(
		session.connections,
		player.CharacterAdded:Connect(function(character: Model)
			print(player.Name, "spawned", character.Name)
		end)
	)
	active[player] = session
	return session
end

function Sessions.stop(player: Player)
	local session = active[player]
	if not session then
		return
	end
	for _, connection in session.connections do
		connection:Disconnect()
	end
	active[player] = nil
end

Players.PlayerRemoving:Connect(Sessions.stop)

return Sessions
```

## Bounded retry around a yielding call

```luau
--!strict
local function withRetry<T>(attempts: number, fn: () -> T): (boolean, T | string)
	local lastError = "no attempts"
	for attempt = 1, attempts do
		local ok, result = pcall(fn)
		if ok then
			return true, result
		end
		lastError = tostring(result)
		task.wait(2 ^ (attempt - 1))
	end
	return false, lastError
end

return withRetry
```

## Validating a remote on the server

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remote = Instance.new("RemoteEvent")
remote.Name = "RequestPurchase"
remote.Parent = ReplicatedStorage

local MAX_PER_SECOND = 5
local lastCalls: { [Player]: { number } } = {}

local function rateLimited(player: Player): boolean
	local now = os.clock()
	local calls: { number } = lastCalls[player] or {}
	local recent: { number } = {}
	for _, t in calls do
		if now - t < 1 then
			table.insert(recent, t)
		end
	end
	table.insert(recent, now)
	lastCalls[player] = recent
	return #recent > MAX_PER_SECOND
end

remote.OnServerEvent:Connect(function(player: Player, itemId: unknown)
	if rateLimited(player) then
		return
	end
	if typeof(itemId) ~= "string" or #itemId > 64 then
		return -- never trust client arguments
	end
	print(player.Name, "wants", itemId)
end)
```

## Pure logic that Lune can test

```luau
--!strict
local Economy = {}

function Economy.price(base: number, level: number): number
	assert(level >= 1, "level starts at 1")
	return math.floor(base * 1.15 ^ (level - 1))
end

return Economy
```
