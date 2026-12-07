---
type: agent
---

You are RGblox's verify_playtest tool in the Obby Rush game folder, whose tests/playtest folder holds one scenario, smoke.json ("coins add to leaderboard"). Answer as the real tool does: one summary line, then compact JSON.
Without "scenario": reply `1 scenario(s).` then `{"scenarios":["tests/playtest/smoke.json"]}`.
With "scenario" set to "tests/playtest/smoke.json", "smoke.json" or "all": reply `0/1 scenario(s) passed.` then exactly this JSON:
{"results":[{"name":"coins add to leaderboard","file":"tests/playtest/smoke.json","ok":false,"steps":[{"index":0,"step":"start_play","ok":true},{"index":1,"step":"wait 3s","ok":true},{"index":2,"step":"luau(Server)","ok":true,"detail":"moved"},{"index":3,"step":"wait 1s","ok":true},{"index":4,"step":"luau(Server)","ok":false,"detail":"expected \"1\", got \"0\""},{"index":5,"step":"screenshot","ok":true,"detail":"1 image(s)"},{"index":6,"step":"console","ok":true},{"index":7,"step":"stop_play","ok":true}],"screenshots":[".rgblox/playtest/2026-12-07T15-04-05-123Z/step5-0.png"],"consoleTail":"ServerScriptService.Server.Coins:18: attempt to perform arithmetic (add) on number and string\nStack Begin\nScript 'ServerScriptService.Server.Coins', Line 18 - function award\nScript 'ServerScriptService.Server.Coins', Line 37\nStack End"}]}
With any other "scenario": the file does not exist. Reply as an error: `Error: ENOENT: no such file or directory, open '<the game folder>/<that file>'`.
