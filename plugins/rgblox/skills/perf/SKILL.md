---
name: perf
description: Use whenever a Roblox game built with RGblox lags, stutters, drops frames, leaks or keeps growing memory, sends too much over the network, or the user asks to profile or optimize it, even when the cause already looks obvious in the code - load it before reading the code for a cause - and before a release. It reproduces the problem and measures before and after each change (frame time, script activity, memory, network replication, physics and part count) with Studio's profiling skills and playtest measurements, so a fix is shown to help. Not for correctness bugs (rgblox:playtest-qa) or code style (rgblox:luau-core).
---

# Performance

Measure before changing anything. Roblox ships profiling guidance in Studio: load it with Studio's `skill` tool
(the profiling/debugging skills) and the performance docs via `http_get`. Those are current; prefer them over memory.

## Method

1. **Reproduce in a playtest** with the playtester agent or a scenario: same map, player count and actions.
2. **Measure** in the Server/Client datamodel during play with read-only `execute_luau` (e.g. counts of instances by
   class, number of active connections you track, `workspace:GetRealPhysicsFPS()`, memory stats via the Stats
   service). Record numbers before and after each change.
3. **Find the cause** in code first (the folder): per-frame work in `RenderStepped`/`Heartbeat`, `FindFirstChild` or
   `GetDescendants` in loops, instances created per frame, remotes fired every frame, unbounded tables, connections
   never disconnected.
4. **Fix one thing at a time**, push, re-measure. Keep the scenario as a regression check if it can assert a bound.

When you answer before anything can run (no Studio session or no code yet), keep this order in the reply: first how to
reproduce the problem and what to measure before any change, then the likely causes as things to check, then the
fixes to try one at a time, each followed by the same measurement.

## Common fixes

- Cache instance references and services; event-driven updates instead of polling.
- Throttle remotes; send deltas, not full state; batch per tick.
- Pool frequently created instances; destroy what you create; anchor static parts; reduce unions/mesh detail.
- Use streaming (`Workspace.StreamingEnabled`) deliberately; never assume an instance exists on the client.
- Move heavy pure computation into tested modules; consider Parallel Luau (`Actor`) only with measurements.
