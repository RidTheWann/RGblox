--!nocheck
-- MockStudio executor: runs an execute_luau payload against a place file with Lune's Roblox library.
-- Usage: lune run lune-runner.luau <place.rbxl> <code.luau> <datamodel_type> [persist=1|0]
-- Prints one JSON line: { ok, result, error, logs }.
local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

local placePath, codePath, datamodelType, persist = process.args[1], process.args[2], process.args[3], process.args[4]

local game
if fs.isFile(placePath) then
	game = roblox.deserializePlace(fs.readFile(placePath))
else
	game = roblox.Instance.new("DataModel")
	for _, svc in ipairs({ "Workspace", "ReplicatedStorage", "ServerScriptService", "ServerStorage", "StarterPlayer", "StarterGui", "Lighting" }) do
		game:GetService(svc)
	end
	local sp = game:GetService("StarterPlayer")
	if not sp:FindFirstChild("StarterPlayerScripts") then
		local s = roblox.Instance.new("StarterPlayerScripts")
		s.Parent = sp
		local c = roblox.Instance.new("StarterCharacterScripts")
		c.Parent = sp
	end
end

local logs = {}
local function capture(level)
	return function(...)
		local parts = {}
		for i = 1, select("#", ...) do
			parts[i] = tostring((select(i, ...)))
		end
		table.insert(logs, level .. ": " .. table.concat(parts, " "))
	end
end

local fakeHttp = {
	JSONEncode = function(_, v)
		return serde.encode("json", v)
	end,
	JSONDecode = function(_, s)
		return serde.decode("json", s)
	end,
}

local function getService(name)
	if name == "HttpService" then
		return fakeHttp
	end
	return game:GetService(name)
end

local proxy = setmetatable({}, {
	__index = function(_, key)
		if key == "GetService" then
			return function(_, name)
				return getService(name)
			end
		end
		if key == "FindService" then
			return function(_, name)
				if name == "HttpService" then
					return fakeHttp
				end
				return game:FindFirstChildOfClass(name)
			end
		end
		local v = game[key]
		if type(v) == "function" then
			return function(_, ...)
				return v(game, ...)
			end
		end
		return v
	end,
	__newindex = function(_, key, value)
		game[key] = value
	end,
	__tostring = function()
		return "Game"
	end,
})

local env = setmetatable({
	game = proxy,
	workspace = game:GetService("Workspace"),
	Instance = roblox.Instance,
	Vector3 = roblox.Vector3,
	Vector2 = roblox.Vector2,
	Color3 = roblox.Color3,
	UDim = roblox.UDim,
	UDim2 = roblox.UDim2,
	CFrame = roblox.CFrame,
	NumberRange = roblox.NumberRange,
	Rect = roblox.Rect,
	NumberSequence = roblox.NumberSequence,
	NumberSequenceKeypoint = roblox.NumberSequenceKeypoint,
	ColorSequence = roblox.ColorSequence,
	ColorSequenceKeypoint = roblox.ColorSequenceKeypoint,
	PhysicalProperties = roblox.PhysicalProperties,
	Font = roblox.Font,
	BrickColor = roblox.BrickColor,
	Enum = roblox.Enum,
	print = capture("print"),
	warn = capture("warn"),
}, { __index = getfenv(1) })

local code = fs.readFile(codePath)
local fn, compileErr = loadstring(code, "=execute_luau")
local response
if not fn then
	response = { ok = false, error = tostring(compileErr), logs = logs }
else
	setfenv(fn, env)
	local ok, result = pcall(fn)
	if ok then
		response = { ok = true, result = result == nil and "nil" or tostring(result), logs = logs }
	else
		response = { ok = false, error = tostring(result), logs = logs }
	end
end

if persist ~= "0" then
	fs.writeFile(placePath, roblox.serializePlace(game))
end
print(serde.encode("json", response))
