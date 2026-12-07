#!/usr/bin/env node
// Static checks for the plugin that `claude plugin validate` does not do (no network, no model calls).
// Run from the repo root: node scripts/check-plugin.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { CLAUDE_MANIFEST, pluginContentVersion } from "../packages/mcp-server/scripts/plugin-version.ts";
import { VERSION } from "../packages/mcp-server/src/version.ts";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const plugin = join(root, "plugins", "rgblox");
const errors = [];
const err = (m) => errors.push(m);

function frontmatter(file) {
  const text = readFileSync(file, "utf8");
  if (!text.startsWith("---\n")) return { fm: {}, body: text, raw: "" };
  const end = text.indexOf("\n---", 4);
  const raw = text.slice(4, end);
  const fm = {};
  for (const line of raw.split("\n")) {
    const m = /^([a-zA-Z_-]+):\s*(.*)$/.exec(line);
    if (m) fm[m[1]] = m[2].trim();
  }
  return { fm, body: text.slice(end + 4), raw };
}

// Tool names the server really exposes (from the dumped tools/list used by eval mocks).
const tools = JSON.parse(readFileSync(join(plugin, "evals", "mocks", "rgblox", "_tools.json"), "utf8")).tools.map((t) => t.name);
const SIDE_EFFECT_SKILLS = new Set(["init", "push", "pull", "selftest"]);
const corpus = JSON.parse(readFileSync(join(root, "evals", "triggers.json"), "utf8")).skills;

const skillsDir = join(plugin, "skills");
const skills = readdirSync(skillsDir).filter((d) => existsSync(join(skillsDir, d, "SKILL.md")));
for (const s of skills) {
  const file = join(skillsDir, s, "SKILL.md");
  const { fm, body } = frontmatter(file);
  const lines = readFileSync(file, "utf8").split("\n").length;
  if (!/^[a-z][a-z0-9-]*$/.test(s)) err(`${s}: skill directory must be kebab-case`);
  if (fm.name !== s) err(`${s}: frontmatter name must equal the directory name`);
  if (!fm.description) err(`${s}: missing description`);
  else {
    if (fm.description.length > 1024) err(`${s}: description over 1024 chars`);
    if (!/\b(Not for|Not needed|Not a |not for)\b/.test(fm.description)) err(`${s}: description must say when NOT to use the skill`);
    if (!/\bUse (when|whenever|only|before|after)\b/i.test(fm.description)) err(`${s}: description must say when to use the skill`);
  }
  if (lines > 500) err(`${s}: SKILL.md has ${lines} lines (max 500)`);
  const dmi = fm["disable-model-invocation"] === "true";
  if (SIDE_EFFECT_SKILLS.has(s) && !dmi) err(`${s}: side-effect skill must set disable-model-invocation: true`);
  if (!SIDE_EFFECT_SKILLS.has(s) && dmi) err(`${s}: unexpected disable-model-invocation (update SIDE_EFFECT_SKILLS if intended)`);
  // allowed-tools must never pre-approve Studio writes.
  const allowed = fm["allowed-tools"] ?? "";
  for (const bad of ["studio_push", "studio_pull", "snapshot_restore", "studio_selftest", "execute_luau", "save_place", "open_cloud_invoke"]) {
    if (allowed.includes(bad)) err(`${s}: allowed-tools must not pre-approve ${bad}`);
  }
  for (const m of (allowed + " " + body).matchAll(/mcp__plugin_rgblox_rgblox__([a-z_]+)/g)) {
    if (!tools.includes(m[1])) err(`${s}: references unknown RGblox tool ${m[1]}`);
  }
  for (const m of body.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s`)]+)/g)) {
    if (!existsSync(join(plugin, m[1].replace(/\/$/, "")))) err(`${s}: path ${m[1]} does not exist in the plugin`);
  }
  for (const m of body.matchAll(/`(references\/[a-z0-9-]+\.md)`/g)) {
    if (!existsSync(join(skillsDir, s, m[1]))) err(`${s}: ${m[1]} not found`);
  }
  const c = corpus[s];
  if (!c) err(`${s}: no trigger corpus in evals/triggers.json`);
  else {
    if (c.should_trigger.length < 5 || c.should_not_trigger.length < 5) err(`${s}: corpus needs >= 5 + >= 5 prompts`);
    if ((c.invocation === "user-only") !== dmi) err(`${s}: corpus invocation does not match disable-model-invocation`);
  }
  if (!existsSync(join(plugin, "evals", `outcome-${s}`, "prompt.md"))) err(`${s}: missing outcome eval case evals/outcome-${s}`);
}
for (const s of Object.keys(corpus)) if (!skills.includes(s)) err(`corpus lists unknown skill ${s}`);

// The skill_load eval mock answers from a written-out list of the bundled skills and their references.
const skillLoadMock = readFileSync(join(plugin, "evals", "mocks", "rgblox", "skill_load.md"), "utf8");
if (!skillLoadMock.includes(`${skills.length} skill(s)`)) err(`evals/mocks/rgblox/skill_load.md: must report ${skills.length} skill(s)`);
for (const s of skills) {
  if (!new RegExp(`(^|[\\s,])${s}([\\s,(.]|$)`).test(skillLoadMock)) err(`evals/mocks/rgblox/skill_load.md: does not list skill ${s}`);
  const refsDir = join(skillsDir, s, "references");
  if (!existsSync(refsDir)) continue;
  for (const r of readdirSync(refsDir).filter((f) => f.endsWith(".md"))) {
    if (!skillLoadMock.includes(r)) err(`evals/mocks/rgblox/skill_load.md: does not list ${s}/references/${r}`);
  }
}

const agentsDir = join(plugin, "agents");
for (const a of readdirSync(agentsDir).filter((f) => f.endsWith(".md"))) {
  const { fm } = frontmatter(join(agentsDir, a));
  if (!fm.name || !fm.description) err(`agent ${a}: needs name and description`);
  for (const k of ["hooks", "mcpServers", "permissionMode"]) if (fm[k]) err(`agent ${a}: ${k} is ignored for plugin subagents`);
}
const reviewerFm = frontmatter(join(agentsDir, "reviewer.md")).fm;
if (reviewerFm.tools) {
  for (const t of ["Write", "Edit", "Bash", "studio_push", "execute_luau"]) if (reviewerFm.tools.includes(t)) err(`reviewer must be read-only (found ${t})`);
} else {
  const disallowed = reviewerFm.disallowedTools ?? "";
  for (const t of ["Write", "Edit", "Bash", "studio_push"]) if (!disallowed.includes(t)) err(`reviewer must block ${t} in disallowedTools`);
}

const hooks = JSON.parse(readFileSync(join(plugin, "hooks", "hooks.json"), "utf8")).hooks;
const guard = new RegExp(hooks.PreToolUse[0].matcher);
for (const name of [
  "mcp__plugin_roblox-studio_windows__execute_luau",
  "mcp__plugin_roblox-studio_macos__save_place",
  "mcp__Roblox_Studio__open_cloud_invoke",
  "mcp__plugin_roblox-studio_windows__generate_mesh",
  "mcp__plugin_roblox-studio_windows__subagent",
  "mcp__plugin_rgblox_rgblox__studio_push",
]) if (!guard.test(name)) err(`guard matcher misses ${name}`);
for (const name of ["mcp__plugin_roblox-studio_windows__script_read", "mcp__plugin_rgblox_rgblox__studio_diff", "Bash"]) if (guard.test(name)) err(`guard matcher should not match ${name}`);
if (hooks.PreToolUse[0].hooks[0].onFailure !== "block") err("guard hook must use onFailure: block");

// Claude Code updates an installed copy only when the manifest's version changes (ADR-017): it must be the content
// version that `npm run build` stamps, or users keep an old copy (owner report R5: an old guard still asked in bypass).
const claudeManifest = JSON.parse(readFileSync(join(plugin, ".claude-plugin", "plugin.json"), "utf8"));
const contentVersion = pluginContentVersion(plugin, VERSION);
if (claudeManifest.version !== contentVersion) {
  err(`${CLAUDE_MANIFEST}: version ${JSON.stringify(claudeManifest.version)} is stale; the plugin's files give "${contentVersion}". Run npm run build in packages/mcp-server`);
}

// Antigravity plugin parity checks (.antigravity-plugin/plugin.json, mcp_config.json, hooks.json, rules/AGENTS.md).
const agyManifestPath = join(plugin, ".antigravity-plugin", "plugin.json");
if (!existsSync(agyManifestPath)) {
  err("missing .antigravity-plugin/plugin.json");
} else {
  const agyManifest = JSON.parse(readFileSync(agyManifestPath, "utf8"));
  for (const k of ["name", "displayName", "version", "description", "logo", "license"]) {
    if (!agyManifest[k]) err(`.antigravity-plugin/plugin.json: missing ${k}`);
  }
  if (agyManifest.name !== claudeManifest.name) err(".antigravity-plugin/plugin.json: name must match .claude-plugin/plugin.json");
  // ADR-017: Antigravity keeps the base version; Claude Code's carries the content hash after "+".
  if (agyManifest.version !== VERSION) err(`.antigravity-plugin/plugin.json: version must be the base version ${VERSION} (packages/mcp-server/src/version.ts)`);
  if (agyManifest.logo && !existsSync(join(plugin, agyManifest.logo))) err(`.antigravity-plugin/plugin.json: logo ${agyManifest.logo} not found`);
  if (!Array.isArray(agyManifest.suggestedPrompts) || agyManifest.suggestedPrompts.length < 1 || agyManifest.suggestedPrompts.length > 3 || agyManifest.suggestedPrompts.some((p) => typeof p !== "string" || !p.trim())) {
    err(".antigravity-plugin/plugin.json: suggestedPrompts must be 1-3 non-empty strings");
  }
}

const agyMcpPath = join(plugin, "mcp_config.json");
if (!existsSync(agyMcpPath)) {
  err("missing mcp_config.json");
} else {
  const agyMcp = JSON.parse(readFileSync(agyMcpPath, "utf8"));
  const srv = agyMcp.mcpServers?.rgblox;
  if (!srv || srv.command !== "node" || !Array.isArray(srv.args) || !srv.args.includes("${PLUGIN_ROOT}/dist/rgblox-mcp.mjs")) {
    err("mcp_config.json: mcpServers.rgblox must run node with ${PLUGIN_ROOT}/dist/rgblox-mcp.mjs");
  }
  if (srv?.env && ("PLUGIN_ROOT" in srv.env || "PLUGIN_DATA" in srv.env)) {
    err("mcp_config.json: do not duplicate PLUGIN_ROOT or PLUGIN_DATA in env");
  }
}

const agyHooksPath = join(plugin, "hooks.json");
if (!existsSync(agyHooksPath)) {
  err("missing root hooks.json for Antigravity");
} else {
  const agyHooksRaw = readFileSync(agyHooksPath, "utf8");
  if (agyHooksRaw.includes("${PLUGIN_ROOT}")) err("hooks.json: use relative paths (./dist/...), not ${PLUGIN_ROOT}");
  const agyHooks = JSON.parse(agyHooksRaw);
  const guardGroup = agyHooks["rgblox-guard"]?.PreToolUse?.[0];
  const formatGroup = agyHooks["rgblox-format"]?.PostToolUse?.[0];
  if (!guardGroup || guardGroup.hooks?.[0]?.command !== "node ./dist/rgblox-hooks.mjs pre-tool-use") {
    err("hooks.json: rgblox-guard must invoke node ./dist/rgblox-hooks.mjs pre-tool-use");
  }
  if (!formatGroup || formatGroup.hooks?.[0]?.command !== "node ./dist/rgblox-hooks.mjs post-tool-use") {
    err("hooks.json: rgblox-format must invoke node ./dist/rgblox-hooks.mjs post-tool-use");
  }
  if (guardGroup?.matcher) {
    const agyGuard = new RegExp(guardGroup.matcher);
    for (const name of [
      "rgblox_rgblox_studio_push",
      "roblox_studio_execute_luau",
      "save_place",
      "open_cloud_invoke",
      "generate_mesh",
      "roblox_studio_subagent",
      "mcp__plugin_roblox-studio_windows__execute_luau",
    ]) if (!agyGuard.test(name)) err(`hooks.json guard matcher misses ${name}`);
    for (const name of ["script_read", "studio_diff", "run_command"]) if (agyGuard.test(name)) err(`hooks.json guard matcher should not match ${name}`);
  }
}

const agyRulesPath = join(plugin, "rules", "AGENTS.md");
if (!existsSync(agyRulesPath)) {
  err("missing rules/AGENTS.md");
} else if (Buffer.byteLength(readFileSync(agyRulesPath, "utf8"), "utf8") >= 24000) {
  err("rules/AGENTS.md must stay under 24,000 bytes");
}

// Secret scan over tracked files (threat model T13). Patterns are specific to avoid noise from bundles.
const SECRET_PATTERNS = [
  [/ghp_[A-Za-z0-9]{36}/, "GitHub token"],
  [/github_pat_[A-Za-z0-9_]{40,}/, "GitHub fine-grained token"],
  [/AKIA[0-9A-Z]{16}/, "AWS access key id"],
  [/-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, "private key"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
  [/_\|WARNING:-DO-NOT-SHARE-THIS/, "Roblox .ROBLOSECURITY cookie"],
  [/sk-ant-[A-Za-z0-9_-]{20,}/, "Anthropic API key"],
];
const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" });
if (tracked.status === 0) {
  for (const f of tracked.stdout.split("\0").filter(Boolean)) {
    if (/\.(png|jpg|rbxl|rbxm)$/.test(f)) continue;
    let text;
    try {
      text = readFileSync(join(root, f), "utf8");
    } catch {
      continue;
    }
    for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) err(`possible ${label} in ${f}`);
  }
}

const gen = spawnSync(process.execPath, [join(root, "scripts", "gen-evals.mjs"), "--check"], { encoding: "utf8" });
if (gen.status !== 0) err(`generated eval cases are stale:\n${gen.stderr}`);

if (errors.length) {
  console.error(`check-plugin: ${errors.length} problem(s)\n- ` + errors.join("\n- "));
  process.exit(1);
}
console.log(`check-plugin: ok (${skills.length} skills, ${tools.length} tools, guard matcher, eval corpus, secret scan)`);
