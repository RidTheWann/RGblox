--!strict
-- Remote events shared by the server and the clients.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local function remote(name: string): RemoteEvent
	if RunService:IsServer() then
		local event = Instance.new("RemoteEvent")
		event.Name = name
		event.Parent = ReplicatedStorage
		return event
	end
	return ReplicatedStorage:WaitForChild(name) :: RemoteEvent
end

return {
	SwordHit = remote("SwordHit"),
}
