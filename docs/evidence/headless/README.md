# Headless proof

Everything in this folder is produced by [`scripts/readme-evidence.mjs`](../../../scripts/readme-evidence.mjs) and can be
re-created by anyone with the repository. None of it is a Roblox Studio screenshot: for those, see the owner reports in
[`../`](../) and [`docs/VERIFY-ON-DESKTOP.md`](../../VERIFY-ON-DESKTOP.md).

| File | What it is |
| --- | --- |
| `transcript.json` | Every MCP call the script made and the exact text the server returned. The server is the bundled `plugins/rgblox/dist/rgblox-mcp.mjs`, connected over stdio to MockStudio (whose `execute_luau` runs in Lune) with a copy of `packages/mcp-server/tests/fixtures/native-basic` as the game folder (shown as `<game>`). |
| `tests.txt` | The counts and suite names from `npm test` in `packages/mcp-server`. |
| `icon-atlas.png` | The atlas `gui_build mode=icons write=true icon_finish=pack` wrote, byte for byte (its sha256 is in `transcript.json`). |
| `safe-push.png` | The `studio_diff` / `studio_push` calls from `transcript.json`, drawn as a card. |
| `builders-qa.png` | The builder dry runs from `transcript.json`, with the grade or first QA issue each returned. |
| `tests.png` | `tests.txt`, drawn as a card. |
| `banner.png` | The README banner: the plugin icon and twelve icons cropped from `icon-atlas.png`. |

Regenerate (repo root, after `npm ci --ignore-scripts` in `packages/mcp-server`):

```bash
node packages/mcp-server/scripts/install-tools.mjs /tmp/rgblox-tools   # Linux x86_64: pinned Lune, StyLua, selene, luau-lsp, Rojo
PATH="/tmp/rgblox-tools/bin:$PATH" node scripts/readme-evidence.mjs
```

The PNG cards need the `playwright` package with Chromium; without it the script still refreshes `transcript.json`,
`tests.txt` and `icon-atlas.png`. With ImageMagick on PATH the cards are reduced to a 256-colour palette.
Snapshot ids and timestamps change on every run; plan hashes, counts and grades do not unless the code changes.
