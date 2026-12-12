# Icon pack scripts (ADR-042)

These are the owner's Python icon pack pipeline and its link to RGblox. They are maintainer tools: the plugin and the
MCP server never run them.

| File | What it does |
| --- | --- |
| `pd_designs.py` | 103 icon drawings as SVG layers on a 100-unit grid (the source of truth) |
| `build_pd_icons.py` | renders the drawings to 128 px sheets (`sheet-1.png`, `sheet-2.png`), `pd.json` and `preview.png` |
| `export_rgblox.py` | exports the drawings to `packages/mcp-server/src/core/icon-pack-designs.ts` for the `pack` finish |

## Setup

```bash
python3 -m venv .venv && .venv/bin/pip install pillow numpy scipy resvg-py fonttools
```

`PD_GLYPH_FONT` names the font for the `$` and `?` glyphs. It defaults to Windows' Segoe UI Black; RGblox uses
Inter Display Black (SIL OFL 1.1), for example `/usr/share/fonts/opentype/inter/InterDisplay-Black.otf`.

## Option 3: the `pack` finish

After any change to `pd_designs.py`, regenerate the TypeScript designs, then review the cells and record their goldens
(see the root `AGENTS.md`):

```bash
PD_GLYPH_FONT=<font> .venv/bin/python -I tools/icon-pack/export_rgblox.py
cd packages/mcp-server
node scripts/icon-review.mjs coin,gem,heart --finishes pack --before <older copy>
node scripts/icon-goldens.mjs --write
```

## Option 2: import the script's sheets as an atlas

```bash
PD_GLYPH_FONT=<font> PD_ICON_OUT=/tmp/pd .venv/bin/python -I tools/icon-pack/build_pd_icons.py
node packages/mcp-server/scripts/icon-pack-import.mjs /tmp/pd <game project> [--set pack] [--icons coin,gem]
```

The importer writes `assets/ui/icons/<set>.png` and `<set>.json` in the game project, copying the cells byte for byte.
It prints the core icons the pack does not draw. The script's icons reach their cell edges, so check them in Studio
for bleeding from the next cell. `PD_ICON_OUT` defaults to `tools/icon-pack/out/`, which git ignores.
