# AnimGraph and IKRig runtimes

`anim_build mode=graph` writes three things:

- `src/shared/Animations/<Name>AnimConfig.luau`: plain data (`--!nonstrict`, typed).
- `src/client/<Name>Animate.client.luau`: a driver that disables the default `Animate`, builds the graph from the
  Humanoid and starts it.
- `src/shared/RGblox/AnimGraph.luau`: the static runtime, plus `VfxPlayer.luau` when markers play VFX.

The runtimes are static code, never generated per call; RGblox does not overwrite a runtime you edited.

## Config shape

| Key | Meaning |
| --- | --- |
| `animations` | Clip name -> asset id. `rbxassetid://0` previews the KeyframeSequence of that name in Studio only |
| `initial`, `states` | State machine. A state has `anim` or a 1D `blend` (`param`, `points: { at, anim, speed }`) |
| `transitions`, `anyState` | `{ to, when = { { param, op, value } }, after, fade }`; ops `== ~= > >= < <=` |
| `actions` | One-shot or layered clips: `{ anim, fade, speed, weight, priority }` |
| `markers` | Marker name -> `"preset@Part"`, `"preset"`, `"stop:preset"`, several joined by `;` |
| `params` | Initial values. `bindHumanoid` keeps `speed`, `airborne`, `jumping`, `climbing`, `swimming`, `verticalSpeed` current |

The default graph has `Ground` (Idle/Walk/Run blended on `speed`, with `walkSpeed` and `runSpeed` as the points), `Jump`,
`Fall`, `Land` and `Climb`, plus an any-state transition into `Climb`.

## Playing actions from gameplay code

The driver registers the graph per character, so client gameplay code finds it with `AnimGraph.get`:

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local AnimGraph = require(runtime:WaitForChild("AnimGraph") :: ModuleScript) :: any

local COMBO = { "Punch", "Combo3" }
local comboIndex = 0
local lastAttack = 0

local function attack(onHit: (string) -> ())
	local character = Players.LocalPlayer.Character
	if not character then
		return
	end
	local graph = AnimGraph.get(character)
	if not graph then
		return
	end
	if os.clock() - lastAttack > 0.8 then
		comboIndex = 0
	end
	comboIndex = comboIndex % #COMBO + 1
	lastAttack = os.clock()
	local track: AnimationTrack? = graph:playAction(COMBO[comboIndex])
	if track then
		local conn: RBXScriptConnection
		conn = track:GetMarkerReachedSignal("Hit"):Connect(function(value: string?)
			onHit(value or "")
		end)
		track.Stopped:Once(function()
			conn:Disconnect()
		end)
	end
end

return attack
```

Apply damage on the server, not on the marker: the client marker only tells the server when to check (with its own
range and cooldown validation).

## Custom parameters

```luau
--!strict
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local AnimGraph = require(runtime:WaitForChild("AnimGraph") :: ModuleScript) :: any

local function setCarrying(carrying: boolean)
	local character = Players.LocalPlayer.Character
	local graph = if character then AnimGraph.get(character) else nil
	if not graph then
		return
	end
	graph:setParam("carrying", carrying)
	if carrying then
		graph:playAction("Carry")
	else
		graph:stopAction("Carry", 0.2)
	end
end

return setCarrying
```

Custom parameters can also gate transitions in the config, for example
`when = { { param = "carrying", op = "==", value = true } }`.

## IKRig

`anim_build mode=ik` writes `src/client/<Name>IK.client.luau`, which enables foot planting and camera look-at. Hand
reach is gameplay-driven:

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local IKRig = require(runtime:WaitForChild("IKRig") :: ModuleScript) :: any

local function reachFor(character: Model, handle: BasePart): () -> ()
	local rig = IKRig.new(character)
	rig:reach("Right", handle, 1)
	return function()
		rig:reach("Right", nil)
		rig:destroy()
	end
end

return reachFor
```

Keep one IKRig per character: this example owns its rig, so do not also run the generated IK driver on the same
character (each rig creates its own `IKControl`s). IKRig targets R15 (legs, head and arms); on R6 only look-at works. IK in a live game is not yet
checked in Studio (`docs/VERIFY-ON-DESKTOP.md` step 13).
