---
name: architecture
description: Use whenever you design or restructure how a Roblox game's code is split, even for one feature - server and client responsibilities, server authority and anti-exploit validation of remotes (hit detection, damage, purchases), remotes defined in one shared module, module boundaries (server services, client controllers), folder-to-DataModel mapping, DataStore persistence and where state lives. Not for line-level Luau style (rgblox:luau-core) or performance tuning (rgblox:perf).
---

# Game architecture

Check engine APIs you are about to depend on with the API-currency protocol in `rgblox:luau-core`.

## Principles

1. **Server authority.** The server owns game state (currency, inventory, health, progress, round state). Clients send
   intents ("I want to buy X", "I pressed attack"), the server decides and replicates results.
2. **Every remote is an attack surface.** Validate types, ranges, ownership, distance/line-of-sight where relevant,
   and rate per player. Never send secrets to the client; never trust client-calculated outcomes.
3. **Few, explicit remotes.** One module defines all remotes (names and argument types) in `src/shared`; create the
   instances on the server at startup. Avoid `RemoteFunction` server-to-client invokes (a client can hang them).
4. **Modules by responsibility, not by type.** `src/server/Services/<Name>Service.luau` (server-only state),
   `src/client/Controllers/<Name>Controller.luau`, `src/shared/<Name>.luau` for types, constants and pure logic.
   Shared modules contain no secrets and no server-only logic.
5. **Pure logic separated from the engine** so `tests/*.spec.luau` can test it in Lune.
6. **Startup order is explicit.** One server entry (`Main.server.luau`) and one client entry require and start
   services/controllers in order. No logic in module top-level code except definitions.

## Persistence (DataStores)

Details and code: `references/datastores.md`. Summary:
- Load on `PlayerAdded` with `pcall` + retry; if loading fails, do not let the player play with a blank profile
  that would overwrite their real data on leave.
- Use `UpdateAsync` for read-modify-write; keep a schema `version` field and migrate on load.
- Save on `PlayerRemoving` and in `game:BindToClose` (bounded wait), plus periodic autosave.
- Guard against duplication in trades/purchases with session locking or idempotency keys.
- Respect request budgets (`DataStoreService:GetRequestBudgetForRequestType`).
- In Studio, DataStores only work with "Enable Studio Access to API Services"; tests should not write production keys.

## Mapping to the folder

| Concern | Folder | Studio |
| --- | --- | --- |
| Server services | `src/server/Services` | `ServerScriptService.Server.Services` |
| Client controllers | `src/client/Controllers` | `StarterPlayer.StarterPlayerScripts.Client.Controllers` |
| Shared types/constants/remotes | `src/shared` | `ReplicatedStorage.Shared` |
| Server-only assets | `src/server-storage` (map in `default.project.json`) | `ServerStorage.<Name>` |
| Declarative instances | `*.model.json` | wherever mapped |

Add new folder mappings in `default.project.json` when using RGblox's project map (Rojo-compatible if your workflow uses Rojo, though Rojo is optional), then run `project_validate`.
