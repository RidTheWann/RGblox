# VfxPlayer runtime

`vfx_build write=true` also writes `src/shared/RGblox/VfxPlayer.luau` (static, `--!strict`; an edited copy is kept).
Templates are looked up by name in `ReplicatedStorage.Shared.VFX` (`hit-spark` finds `HitSpark`, or a `HitSparkBuilder`
ModuleScript in Luau-builder projects). Call `VfxPlayer.setLibrary(folder)` when the templates live elsewhere.

## API

| Call | Purpose |
| --- | --- |
| `play(name, target, options?) -> Handle?` | Target: BasePart, Attachment, Model, Vector3 or CFrame. Nil when missing or culled |
| `options` | `scale`, `intensity`, `duration`, `color` (Color3 tint), `follow`, `offset` (CFrame), `to` (beam end), `parent`, `quality` |
| `Handle` | `stop(immediate?)`, `setTarget(to)`, `isPlaying()`, `name`, `root` |
| `setQuality("low" \| "medium" \| "high")`, `autoQuality()` | Scalability tier; `autoQuality` reads the player's graphics level |
| `setBudget(n)` | Max active systems (default 24); the oldest one-shot (else the oldest loop) stops first |
| `setShakeEnabled(bool)` | Accessibility switch for camera shake |
| `stopAll(immediate?)`, `activeCount()`, `preload({ names })` | Housekeeping |

## Server event, client effect

Effects are cosmetic, so play them on clients. The server sends only what happened and where.

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local VfxPlayer = require(runtime:WaitForChild("VfxPlayer") :: ModuleScript) :: any
local hitEvent = ReplicatedStorage:WaitForChild("Remotes"):WaitForChild("HitConfirmed") :: RemoteEvent

VfxPlayer.autoQuality()

hitEvent.OnClientEvent:Connect(function(position: Vector3, heavy: boolean)
	VfxPlayer.play(if heavy then "impact-shockwave" else "hit-spark", position, { scale = if heavy then 1.5 else 1 })
end)
```

## Ground impact on a slope

Ground effects such as `ultimate-impact` grow up the target's Y axis. On uneven ground, raycast down and play the
effect at a CFrame whose up vector is the surface normal; with no hit, fall back to the point itself.

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local VfxPlayer = require(runtime:WaitForChild("VfxPlayer") :: ModuleScript) :: any

local function groundImpact(point: Vector3, ignore: { Instance })
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	params.FilterDescendantsInstances = ignore
	local hit = workspace:Raycast(point + Vector3.new(0, 4, 0), Vector3.new(0, -24, 0), params)
	if not hit then
		return VfxPlayer.play("ultimate-impact", point)
	end
	local up = hit.Normal
	local right = up:Cross(Vector3.zAxis)
	if right.Magnitude < 1e-3 then
		right = up:Cross(Vector3.xAxis)
	end
	right = right.Unit
	return VfxPlayer.play("ultimate-impact", CFrame.fromMatrix(hit.Position, right, up))
end

return groundImpact
```

## Looping aura with a handle

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local VfxPlayer = require(runtime:WaitForChild("VfxPlayer") :: ModuleScript) :: any

local auras: { [Model]: any } = {}

local function setAura(pet: Model, rarity: string?)
	local current = auras[pet]
	if current then
		current.stop()
		auras[pet] = nil
	end
	if rarity then
		auras[pet] = VfxPlayer.play(`MutationAura{rarity}`, pet, { follow = true })
	end
end

return setAura
```

Build the variants first: `vfx_build bundle=["mutation-aura:common", "mutation-aura:mythic"] write=true`. Each variant
template is named `MutationAura<Variant>` (for example `MutationAuraMythic`).

## Beam to a moving target

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local VfxPlayer = require(runtime:WaitForChild("VfxPlayer") :: ModuleScript) :: any

local function tether(from: BasePart, to: BasePart, seconds: number)
	local handle = VfxPlayer.play("energy-beam", from, { follow = true, to = to })
	if handle then
		task.delay(seconds, function()
			handle.stop()
		end)
	end
end

return tether
```

## Settings menu hooks

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local VfxPlayer = require(runtime:WaitForChild("VfxPlayer") :: ModuleScript) :: any

local function applySettings(quality: string, reduceMotion: boolean)
	VfxPlayer.setQuality(if quality == "low" or quality == "medium" then quality else "high")
	VfxPlayer.setShakeEnabled(not reduceMotion)
	VfxPlayer.setBudget(if quality == "low" then 12 else 24)
end

return applySettings
```

Low quality multiplies burst counts and rates by `scalability.low` (default 0.5) and skips events marked
`minQuality = "medium"` or `"high"`. Culling, shake and quality tiers in a live game are not yet checked in Studio
(`docs/VERIFY-ON-DESKTOP.md` step 14).
