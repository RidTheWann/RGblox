# Type idioms

Every `luau` block here is type-checked in CI.

## Discriminated unions instead of stringly-typed tables

```luau
--!strict
export type Reward = { kind: "coins", amount: number } | { kind: "item", itemId: string }

local function describe(reward: Reward): string
	if reward.kind == "coins" then
		return `{reward.amount} coins`
	else
		return `item {reward.itemId}`
	end
end

return describe
```

## Narrowing unknown input

```luau
--!strict
local function asPositiveInteger(value: unknown): number?
	if typeof(value) ~= "number" then
		return nil
	end
	if value ~= value or value < 1 or value % 1 ~= 0 then
		return nil
	end
	return value
end

return asPositiveInteger
```

## Typed instance lookups

```luau
--!strict
local Workspace = game:GetService("Workspace")

local function findPart(name: string): BasePart?
	local found = Workspace:FindFirstChild(name)
	if found and found:IsA("BasePart") then
		return found
	end
	return nil
end

return findPart
```
