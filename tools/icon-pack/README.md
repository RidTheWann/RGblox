# Icon pack scripts (ADR-042)

These are the owner's Python icon pack pipeline and its link to RGblox. They are maintainer tools: the plugin and the
MCP server never run them.

| File | What it does |
| --- | --- |
| `pd_designs.py` | 104 icon drawings as SVG layers on a 100-unit grid (the source of truth) |
| `flat_icons.py` | six detailed icons as flat colour layers, which `pd_designs.py` grades to the pack (ADR-048) |
| `build_pd_icons.py` | renders the drawings to 128 px sheets (`sheet-1.png`, `sheet-2.png`), `pd.json` and `preview.png` |
| `export_rgblox.py` | exports the drawings to `packages/mcp-server/src/core/icon-pack-designs.ts` for the `pack` finish |

## Setup

```bash
python3 -m venv .venv && .venv/bin/pip install pillow numpy scipy resvg-py fonttools
```

`PD_GLYPH_FONT` names the font for the `$` and `?` glyphs. It defaults to Windows' Segoe UI Black; RGblox uses
Inter Display Black (SIL OFL 1.1), for example `/usr/share/fonts/opentype/inter/InterDisplay-Black.otf`.

## The `pack` finish

After any change to `pd_designs.py`, regenerate the TypeScript designs, then review the cells and record their goldens
(see the root `AGENTS.md`):

```bash
PD_GLYPH_FONT=<font> .venv/bin/python -I tools/icon-pack/export_rgblox.py
cd packages/mcp-server
node scripts/icon-review.mjs coin,gem,heart --finishes pack --before <older copy>
node scripts/icon-goldens.mjs --write
```

## The Python reference

`build_pd_icons.py` renders the script's own sheets, which the `pack` finish is held to
(`packages/mcp-server/tests/fixtures/icon-pack-python/`):

```bash
PD_GLYPH_FONT=<font> .venv/bin/python -I tools/icon-pack/build_pd_icons.py
```

`PD_ICON_OUT` names the output folder; it defaults to `tools/icon-pack/out/`, which git ignores.
