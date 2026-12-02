--!strict
-- Pure module: no engine calls, so it can be unit-tested in Lune (tests/greeting.spec.luau).
local Greeting = {}

function Greeting.format(name: string): string
	return `Hello, {name}!`
end

return Greeting
