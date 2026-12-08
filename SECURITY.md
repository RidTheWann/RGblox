# Security policy

RGblox runs on your machine with your permissions and can change your Roblox place through Studio, so security reports
are taken seriously. Thank you for reporting responsibly.

## Report a vulnerability privately

**Do not open a public issue, pull request or discussion for a security problem.**

Use GitHub's private reporting instead:
**[Report a vulnerability](https://github.com/RidTheWann/RGblox/security/advisories/new)** (also under the
repository's **Security** tab). Only the maintainer can see the report, and the fix can be prepared in a private
advisory before anything is published.

If that form is not available to you, open an issue that only asks the maintainer for a private contact, with no
details of the problem in it.

Please include:

- what an attacker can do, and what they need first (for example: text planted in a place, a crafted tool argument,
  a malicious Creator Store asset);
- the steps to reproduce, ideally on a throwaway place or with MockStudio (`packages/mcp-server/mock-studio/`);
- the RGblox commit or version, the AI client and its version, and the permission mode it ran in;
- logs or output with any API keys, tokens and personal data removed.

RGblox is maintained by one person, so replies are best effort. You will be told when the report is confirmed, when a
fix is ready, and when the advisory is published, and you will be credited in it unless you ask not to be.

## Supported versions

Only the latest commit on `main` (release `0.3.0` and the fixes after it) receives security fixes; there are no
maintained older releases. Update the plugin before reporting, in case the problem is already fixed: `rgblox_status`
shows the installed copy's version, and a version without `+` and a 12-digit hash predates 2026-12-07 and never updated
(see the README's update commands).

## Scope

**In scope**: the RGblox MCP server, its hooks and guard, the skills, agents and rules in `plugins/rgblox/`, the
bundled `dist/`, and the scripts in this repository. For example:

- a Studio write, pull or restore that happens without a matching `plan_hash`, `pull_hash` or `restore_hash`;
- any way to make RGblox save or publish a place, or to get an Open Cloud publish past the guard;
- a guard prompt that should appear in Manual, Accept edits, Plan or Auto mode but does not;
- deletes of instances RGblox did not create (`RGbloxManaged`) without `allow_delete_unmanaged`;
- files written outside the project folder (path traversal through pull, builder outputs or icon set names);
- Luau injection through instance names, sources or other data in RGblox's payloads;
- network calls other than the opt-in definitions download, or secrets ending up in files or logs;
- a supply-chain problem in the bundled packages or the pinned toolchain downloads.

**Out of scope**:

- vulnerabilities in Roblox Studio, its MCP server, Claude Code or Google Antigravity themselves: report those to
  Roblox, Anthropic or Google;
- actions taken on purpose under **bypass permissions** (or `RGBLOX_GUARD=handoff`), where you hand approvals to the
  AI by design ([ADR-012](docs/adr/ADR-012-guard-handoff-mode.md)); a publish that gets through in that mode is still
  in scope;
- a change you approved after the plan showed it;
- problems that need someone who already controls your machine or your Roblox account.

## How RGblox is designed to stay safe

The [threat model](docs/threat-model.md) lists every threat RGblox defends against (T1–T22), the control for each and
where it is enforced; [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) names the tests that prove them. When testing,
use places and accounts you own, never other people's games, and do not spend Robux or quota you did not intend to.
