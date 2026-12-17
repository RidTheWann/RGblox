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

## Premium dash with afterimages

`aether-dash` runs the dash's stages from the moment it plays (DashAnticipate): launch at 0.06 s, peak from 0.12 to
0.28 s, brake at 0.30 s, recover at 0.42 s. Its two afterimages are game code, not a preset field: at most two
translucent snapshots per character, spawned at 0.12 and 0.19 s. On the low tier only the preset's rim pulse plays.

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local VfxPlayer = require(runtime:WaitForChild("VfxPlayer") :: ModuleScript) :: any

local MAX_GHOSTS = 2
local GHOST_COLOR = Color3.fromRGB(30, 107, 255)
local live: { [Model]: number } = {}

-- A static, anchored, non-colliding snapshot of the character's visible parts (armour and weapon included) that
-- fades from 0.55 to fully transparent in 0.22 s.
local function ghost(character: Model)
	local count = live[character] or 0
	if count >= MAX_GHOSTS then
		return
	end
	live[character] = count + 1
	local snapshot = Instance.new("Model")
	snapshot.Name = "AetherGhost"
	local fade = TweenInfo.new(0.22, Enum.EasingStyle.Linear)
	for _, d in character:GetDescendants() do
		if d:IsA("BasePart") and d.Transparency < 1 and d.Name ~= "HumanoidRootPart" then
			local copy = d:Clone()
			if copy then
				copy:ClearAllChildren()
				copy.Anchored = true
				copy.CanCollide = false
				copy.CanQuery = false
				copy.CanTouch = false
				copy.CastShadow = false
				copy.Material = Enum.Material.ForceField
				copy.Color = GHOST_COLOR
				copy.Transparency = 0.55
				copy.CFrame = d.CFrame
				copy.Parent = snapshot
				TweenService:Create(copy, fade, { Transparency = 1 }):Play()
			end
		end
	end
	snapshot.Parent = workspace
	task.delay(0.24, function()
		snapshot:Destroy()
		live[character] = math.max(0, (live[character] or 1) - 1)
	end)
end

local function aetherDash(character: Model)
	local root = character:FindFirstChild("HumanoidRootPart")
	if not (root and root:IsA("BasePart")) then
		return
	end
	VfxPlayer.play("aether-dash", root)
	if VfxPlayer.getQuality() == "low" then
		return
	end
	task.delay(0.12, ghost, character)
	task.delay(0.19, ghost, character)
end

return aetherDash
```

## Transformation with a held sheath

`aether-transform` loops: one play runs TransformStart (0 s), Gather (0.45 s), Orbit (0.95 s), Burst (1.45 s) and
then holds the combat-idle aura from Sustain (2.1 s) until you stop it. A preset's `highlight` event only flashes, so
the sheath held for the whole aura and the camera's field-of-view kick at the burst are game code.

```luau
--!strict
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local VfxPlayer = require(runtime:WaitForChild("VfxPlayer") :: ModuleScript) :: any

-- Starts the transformation on a character and returns a function that ends it.
local function transform(character: Model): () -> ()
	local root = character:FindFirstChild("HumanoidRootPart")
	if not (root and root:IsA("BasePart")) then
		return function() end
	end
	local handle = VfxPlayer.play("aether-transform", root)
	-- C2: a rim that hugs the armour without hiding it, breathing between outline transparency 0.15 and 0.35.
	local sheath = Instance.new("Highlight")
	sheath.FillColor = Color3.fromRGB(16, 37, 76)
	sheath.OutlineColor = Color3.fromRGB(0, 240, 255)
	sheath.FillTransparency = 1
	sheath.OutlineTransparency = 1
	sheath.DepthMode = Enum.HighlightDepthMode.Occluded
	sheath.Adornee = character
	sheath.Parent = character
	local appear =
		TweenService:Create(sheath, TweenInfo.new(0.5), { FillTransparency = 0.88, OutlineTransparency = 0.15 })
	local breathe = TweenService:Create(
		sheath,
		TweenInfo.new(1.2, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true),
		{ OutlineTransparency = 0.35 }
	)
	task.delay(0.45, function()
		appear:Play()
	end)
	task.delay(2.1, function()
		if sheath.Parent then
			breathe:Play()
		end
	end)
	-- TransformBurst: a 6 degree field-of-view kick, only on the transforming player's own camera.
	local camera = workspace.CurrentCamera
	local player = Players.LocalPlayer
	if camera and player and player.Character == character then
		task.delay(1.45, function()
			local base = camera.FieldOfView
			local kick =
				TweenService:Create(camera, TweenInfo.new(0.12, Enum.EasingStyle.Quad), { FieldOfView = base + 6 })
			kick:Play()
			kick.Completed:Wait()
			TweenService:Create(camera, TweenInfo.new(0.5, Enum.EasingStyle.Sine), { FieldOfView = base }):Play()
		end)
	end
	return function()
		breathe:Cancel()
		sheath:Destroy()
		if handle then
			handle.stop()
		end
	end
end

return transform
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
