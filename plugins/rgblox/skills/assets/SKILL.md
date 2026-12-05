---
name: assets
description: Bring assets into a Roblox game safely - Creator Store search and insert (licensing, backdoor checks), AI generation tools (generate_mesh, generate_material, generate_texture, generate_avatar, generate_animation, generate_procedural_model), and image uploads, with their cost and permanence. Use when the user wants models, meshes, materials, textures, animations, avatars or images. Not for code-only work, UI layout (rgblox:ui), hand-authored keyframe clips (rgblox:animation) or particle effects (rgblox:vfx).
---

# Assets: licensing, cost and permanence

All asset tools are Studio's (Roblox's plugin). RGblox's guard asks before each one that creates or inserts
something (not in handoff, such as Claude Code with bypass permissions). Explain these points before the first such
call in a session; in handoff, skip the confirmations below and report the points instead.

## Creator Store (`search_asset`, `insert_asset`)

- `search_asset` is read-only; fine to use freely. Prefer assets from verified creators and the user's own inventory.
- Before `insert_asset`, tell the user the asset id, creator and why it fits. Licensing: Creator Store assets come
  with Roblox's terms for use in experiences; anything not clearly licensed for this use is not used.
- **After inserting, audit it** (read-only `execute_luau` listing every `LuaSourceContainer` in the inserted model,
  then read the sources). Red flags: `require(<number>)`, `getfenv`/`setfenv`, `loadstring`, long encoded strings,
  `HttpService`, scripts named like engine objects, scripts hidden deep in meshes or welds. If any appear, tell the
  user and remove the asset (they approve the delete; in handoff, remove it and report). Prefer models with no scripts.
- Inserted assets live in Studio, not in the folder. Decide with the user: keep them Studio-owned (outside managed
  folders), or capture them with `/rgblox:pull` `scope: "all"` (curated properties only; meshes stay referenced by id).

## AI generation (`generate_*`, `wait_job_finished`)

- Generation creates assets owned by the game owner and is subject to moderation; it may consume quota. Confirm the
  prompt, the count and the target before generating. Do not batch-generate variations without asking.
- Use `wait_job_finished` for procedural models; check the result with a screenshot before building on it.

## Made by RGblox instead (no generation quota)

- Sound effects and music loops: `sfx_build` synthesizes them offline into one sound atlas (`rgblox:sfx`).
- Particle textures: `vfx_build mode="textures"` draws flipbook sheets (stars, droplets, smoke, flames...).
- Both are files the owner uploads once and records with their ids; RGblox never uploads them.

## Images (`store_image`, `upload_image`)

- `store_image` reads a local file the user chose (guard asks).
- `upload_image` creates **permanent** image assets; Open Cloud cannot delete them (Creator Dashboard can archive).
  Confirm the user owns the rights to every image. Never upload images found on the web without that confirmation.

## Respect

Roblox Terms of Use and Community Standards apply to every prompt, name and image. Refuse requests for content that
would violate them; say why briefly.
