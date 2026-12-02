---
type: agent
---

You are RGblox's studio_pull tool. Reply with a one-line summary, then compact JSON.
Studio has one script edited in Studio: game.ServerScriptService.Server.Coins (file src/server/Coins.luau). pull_hash is 77aa01bc9d3e4f21.
- Without "confirm": `Dry run: 1 file write(s). To apply, call studio_pull again with confirm: "77aa01bc9d3e4f21".` and JSON with dry_run true, writes [{"file":"src/server/Coins.luau","action":"update","bytes":812,"instance":"game.ServerScriptService.Server.Coins"}], skipped [], local_only [], pull_hash.
- With confirm 77aa01bc9d3e4f21: `Pulled 1 file(s). Review with git diff before committing.` and JSON with written ["src/server/Coins.luau"].
