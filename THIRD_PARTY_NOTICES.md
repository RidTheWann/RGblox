# Third-party notices

## Bundled into `plugins/rgblox/dist/`

The committed bundles include these npm packages (exact versions in `packages/mcp-server/package-lock.json`). Their
license texts are preserved at the end of each bundle (esbuild `legalComments: "eof"`) where the package ships them.

| Package | Version | License |
| --- | --- | --- |
| @modelcontextprotocol/sdk | 1.32.2 | MIT |
| zod | 4.6.7 | MIT |
| ajv | 8.20.0 | MIT |
| ajv-formats | 3.0.1 | MIT |
| fast-deep-equal | 3.1.3 | MIT |
| json-schema-traverse | 1.0.0 | MIT |
| fast-uri | 3.1.9 | BSD-3-Clause |
| zod-to-json-schema | 3.25.2 | ISC |
| cross-spawn, which, isexe, path-key, shebang-command, shebang-regex | see lockfile | MIT / ISC |

The hooks bundle (`rgblox-hooks.mjs`) contains only RGblox's own code. The list above was produced from the bundle's
module markers (`grep '^// node_modules/' plugins/rgblox/dist/rgblox-mcp.mjs`) on 2026-11-30.

## Tools RGblox runs but does not ship

StyLua (MPL-2.0), selene (MPL-2.0), luau-lsp (MIT), Lune (MPL-2.0), Rojo (MPL-2.0), Rokit (MIT); licenses checked in each repository on 2026-11-30. CI downloads them
from their GitHub releases (pinned, sha256-checked, `packages/mcp-server/tools.lock.json`). Roblox type definitions
for luau-lsp (`globalTypes.d.luau`, from the luau-lsp repository, MIT) are downloaded on request, pinned and checked.

## Specifications and documentation consulted

- Roblox Creator Docs (`Roblox/creator-docs`, CC-BY-4.0 for documentation content): Studio MCP server, Open Cloud via
  MCP, Script Sync, file-based workflows. RGblox paraphrases; it does not redistribute the docs.
- Claude Code documentation (code.claude.com/docs).

## Prior art studied (ideas only, no code copied)

| Project | License | Idea credited |
| --- | --- | --- |
| Roblox/roblox-studio-agent-plugin | MIT | Composing on Studio's built-in server; eval layout with MCP mocks; ask-which-Studio safety |
| m4bwav/roblox-agent | MIT | One registration of Studio's server; dated research; evidence before "done" |
| fizzyhex/luau-skills | MIT | StyLua/selene/luau-lsp hooks on edit |
| EL4CTEO/roblox-skills | MIT | Type-checking skill examples in CI |
| spencerrios64/roblox-gamedev | Apache-2.0 | Router-style skill descriptions |
| AshExplained/roblox-skills | MIT | Creator Store backdoor audit checklist |
| joxan2137/ogsync-sync | none found | Token-lean consolidated tools (idea only) |
| Pugbread/ro-sync | none found | Capturing non-script instances into files (idea only) |
| boshyxd/robloxstudio-mcp | MIT | Not used (superseded by Studio's built-in server) |

Roblox, Roblox Studio and related marks belong to Roblox Corporation. RGblox is not affiliated with or endorsed by
Roblox Corporation or Anthropic.
