--!strict
-- Server entry point. The server owns game state; clients only send requests.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Greeting = require(ReplicatedStorage.Shared.Greeting)

print(Greeting.format("server"))
