--!strict
-- Client entry point (Script with RunContext Client, see emitLegacyScripts in default.project.json).
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Greeting = require(ReplicatedStorage.Shared.Greeting)

local player = Players.LocalPlayer
print(Greeting.format(player.Name))
