---
name: release
description: Pre-publish checklist for a Roblox game built with RGblox - verified build, pushed and playtested place, data and monetization safety, settings, git tag - ending with the owner publishing manually in Studio. Use when the user says they want to release, ship, publish or go live. Not a publishing tool: RGblox and Claude never publish.
---

# Release checklist (publishing stays manual)

Work through the list, report each item as done / not done / not applicable, and stop at the first blocker.

## Code and place

- [ ] `git status` clean; release commit identified.
- [ ] `verify_static`: all steps passed (no skipped steps the user did not accept).
- [ ] `studio_diff` against the place to publish: no pending ops (the place matches the commit).
- [ ] `verify_playtest` with `"all"`: every scenario passes; plus a manual multi-player test (Studio's Test tab,
      2+ players) for anything networked.
- [ ] `rgblox:reviewer` agent run on the changes since the last release; critical/high findings fixed.

## Live-game safety

- [ ] DataStore schema changes migrate old data; no test keys or debug flags left on.
- [ ] Monetization: ProcessReceipt idempotent; product/pass ids point at the live products.
- [ ] Remotes validated; no admin/debug remotes reachable by normal players.
- [ ] Inserted third-party assets audited for scripts (see `rgblox:assets`).
- [ ] Game settings reviewed by the owner (access, devices, maturity questionnaire, Studio API access as intended).

## Publish (owner, in Studio)

1. The owner saves and publishes from Studio (File > Publish to Roblox). Claude does not call `save_place` or any
   publish endpoint; RGblox's guard denies Open Cloud publishing.
2. After publishing: tag the release commit (`git tag vX.Y.Z`) with the owner's OK, and note the place version from
   Version History in the tag message.
3. Watch the first sessions: error reports in the Creator Dashboard, server console via a live test.

Rollback plan: Version History in Studio (restore a previous version) for the place; `git revert` for the folder.
