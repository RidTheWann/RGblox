# SfxPlayer runtime

`sfx_build write=true` writes `src/shared/RGblox/SfxPlayer.luau` (static, `--!strict`; an edited copy is kept) and
the kit config `src/shared/Audio/SfxConfig.luau`, which SfxPlayer loads from `ReplicatedStorage.Shared.Audio` on first
use. Call `SfxPlayer.setConfig(require(path.to.Config))` when the config lives elsewhere. SfxPlayer runs on clients.

## API

| Call | Purpose |
| --- | --- |
| `play(name, target?, options?) -> Handle?` | 2D without a target; 3D at a BasePart, Attachment, Model, Vector3 or CFrame. Nil for unknown, silent, cooling-down or out-of-voices cues |
| `options` | `volume`, `pitch` (speed factor), `fadeIn` (s), `loop` |
| `Handle` | `stop(fade?)`, `setVolume(volume, fade?)`, `isPlaying()`, `cue` |
| `playMusic(name, fade?) -> Handle?`, `stopMusic(fade?)` | One music track at a time on the `music` bus; a new one crossfades |
| `setVolume(bus, volume, fade?)`, `getVolume(bus)` | Buses: `master`, `ui`, `sfx`, `ambience`, `music` |
| `duck(bus, amount, duration, fade?)` | Lower a bus to `amount` of its level for `duration` seconds, then restore it |
| `footstep(material, target?)` | The step cue for a floor material (`Enum.Material` or its name) |
| `bindFootsteps(character, { stride }?) -> disconnect` | One step per `stride` studs walked (default 4.5), by floor material |
| `bindButton(button, { click, hover }?) -> disconnect` | `ui-click` on `Activated`, `ui-hover` on `MouseEnter` |
| `bindRemote(remote) -> disconnect` | Plays what the server sends: `remote:FireAllClients(cue, target?, options?)` |
| `stopAll(category?, fade?)`, `preload(names?)`, `activeCount()` | Housekeeping |

Voices: each cue has `maxVoices` and a `priority`; when the kit's voice budget is full, the lowest priority (then the
oldest) voice gives way. `cooldown` drops repeats that come too fast; `pitchJitter` and `volumeJitter` vary repeats.

## Client setup

```luau
--!strict
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local SfxPlayer = require(runtime:WaitForChild("SfxPlayer") :: ModuleScript) :: any
local playSfx = ReplicatedStorage:WaitForChild("Remotes"):WaitForChild("PlaySfx") :: RemoteEvent

SfxPlayer.bindRemote(playSfx)
SfxPlayer.playMusic("lobby-theme", 2)

local player = Players.LocalPlayer
local function onCharacter(character: Model)
	SfxPlayer.bindFootsteps(character)
end
if player.Character then
	onCharacter(player.Character)
end
player.CharacterAdded:Connect(onCharacter)

local buy = player:WaitForChild("PlayerGui"):WaitForChild("Shop"):WaitForChild("Buy") :: GuiButton
SfxPlayer.bindButton(buy)
```

## Server event, client sound

Sounds are cosmetic: the server says what happened and where, every client plays it.

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local playSfx = ReplicatedStorage:WaitForChild("Remotes"):WaitForChild("PlaySfx") :: RemoteEvent

local function onCrateExploded(position: Vector3)
	playSfx:FireAllClients("explosion", position)
end

return onCrateExploded
```

## Settings menu and dialogue

```luau
--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local runtime = ReplicatedStorage:WaitForChild("Shared"):WaitForChild("RGblox")
local SfxPlayer = require(runtime:WaitForChild("SfxPlayer") :: ModuleScript) :: any

local function setMusicVolume(slider: number)
	SfxPlayer.setVolume("music", math.clamp(slider, 0, 1), 0.2)
end

local function onDialogueLine(seconds: number)
	SfxPlayer.duck("music", 0.35, seconds)
end

return { setMusicVolume = setMusicVolume, onDialogueLine = onDialogueLine }
```

## Instances it builds

On first play SfxPlayer makes a `RGbloxAudio` folder under `SoundService`: an `AudioDeviceOutput`, a `Master`
`AudioFader` and one fader per bus, joined by `Wire`s. A 2D voice is an `AudioPlayer` wired to its bus; a 3D voice
adds an `AudioEmitter` at the target, heard through the listener (`SoundService.DefaultListenerLocation` `Character`
or `Camera`, or a camera listener SfxPlayer makes when it is `None`). Atlas cues set the player's `PlaybackRegion`
(and `LoopRegion` for loops) to the cue's slice of the one uploaded file.
