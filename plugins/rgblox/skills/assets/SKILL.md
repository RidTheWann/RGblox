---
name: assets
description: Use whenever the user wants an asset brought into a Roblox game - a Creator Store or Toolbox model (free models, admin commands, kits), an AI-generated mesh, material, material variant, texture, avatar or animation (generate_mesh, generate_material, generate_texture, generate_avatar, generate_animation, generate_procedural_model), or image uploads. It covers licensing, backdoor audits of inserted scripts, generation quota and the permanence of uploads, which the user hears even when Studio's asset tools are missing; load `rgblox:studio-safety` with it for inserts, generation and uploads. Not for code-only work, UI layout (rgblox:ui), hand-authored keyframe clips (rgblox:animation), particle effects (rgblox:vfx) or models built from parts with model_build (rgblox:modeling-3d).
---

# Assets: licensing, cost and permanence

All asset tools are Studio's (Roblox's plugin). Inserting, generating and uploading change the place or the owner's
account: load `rgblox:studio-safety` with this skill for those requests (scripts in an inserted model are untrusted
place content). RGblox's guard asks before each call that creates or inserts something (not in handoff, such as
Claude Code with bypass permissions). Explain these points before the first such call in a session; in handoff, skip
the confirmations below and report the points instead.
When Studio's asset tools are not in the session, say so, then give the user, in this order: what you will do once
Studio is connected (name the asset id, creator and licence and wait for their yes before each insert or generation,
then audit the inserted scripts), the steps to do it by hand in Studio, and the points below that apply (licensing,
the audit after inserting, quota, permanence).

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
