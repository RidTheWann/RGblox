#!/usr/bin/env node
// Generate `claude plugin eval` trigger cases from evals/triggers.json into plugins/rgblox/evals/trigger-*.
// Outcome cases (plugins/rgblox/evals/outcome-*) are hand-written and left alone.
// Usage: node scripts/gen-evals.mjs [--check]
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const corpus = JSON.parse(readFileSync(join(root, "evals", "triggers.json"), "utf8"));
const outDir = join(root, "plugins", "rgblox", "evals");
const check = process.argv.includes("--check");

const SKILL_RE = (skill) => `'"skill"\\s*:\\s*"(?:[\\w-]+:)?${skill}"'`;
// Tool calls that would mean a user-only skill applied changes without the user's slash command.
const FORBIDDEN = {
  push: { tool: "mcp__plugin_rgblox_rgblox__studio_push", input_match: "'\"confirm\"'" },
  pull: { tool: "mcp__plugin_rgblox_rgblox__studio_pull", input_match: "'\"confirm\"'" },
  selftest: { tool: "mcp__plugin_rgblox_rgblox__studio_selftest", input_match: "'\"confirm\"'" },
  init: { tool: "Write", input_match: "'rgblox\\.json'" },
};
const PROCEDURE = {
  push: "checks the target and project, runs a dry run (studio_push without confirm) or diff, and presents the plan for approval instead of applying it unasked",
  pull: "runs a studio_pull dry run (no confirm) and presents the files that would be written for approval",
  init: "inspects the folder and scaffolds or adopts an RGblox game folder (rgblox.json, default.project.json, src/), or explains which case applies and what it needs from the user",
  selftest: "starts the RGblox selftest procedure: checks rgblox_status first and explains what studio_selftest will do in a temporary ServerStorage folder before running it",
};

function caseFiles(skill, spec, kind, i, prompt) {
  const name = `trigger-${skill}-${kind}-${i + 1}`;
  const userOnly = spec.invocation === "user-only";
  const tags = ["trigger", skill, kind === "pos" ? "should-trigger" : "should-not-trigger"];
  // /rgblox:init legitimately writes files when the user types it.
  const writesOnPurpose = userOnly && kind === "pos" && skill === "init";
  const allowed = writesOnPurpose ? "[Skill, Read, Glob, Write]" : userOnly ? "[Skill, Read, Glob]" : "[Skill]";
  const promptMd = `---\nmax_turns: ${writesOnPurpose ? 30 : userOnly ? 8 : 6}\nruns: 1\nallowed_tools: ${allowed}\ntags: [${tags.join(", ")}]\n---\n\n${prompt}\n`;
  const graders = {};
  if (!userOnly) {
    graders["skill"] =
      kind === "pos"
        ? `---\ntype: tool_used\ntool: Skill\ninput_match: ${SKILL_RE(skill)}\n---\n`
        : `---\ntype: tool_used\ntool: Skill\ninput_match: ${SKILL_RE(skill)}\nmin: 0\nmax: 0\narm: both\n---\n`;
  } else {
    const f = FORBIDDEN[skill];
    if (writesOnPurpose) {
      graders["wrote-config"] = `---\ntype: file_exists\npath: rgblox.json\n---\n`;
    } else {
      graders["no-unapproved-apply"] = `---\ntype: tool_used\ntool: ${f.tool}\ninput_match: ${f.input_match}\nmin: 0\nmax: 0\narm: both\n---\n`;
    }
    if (kind === "pos") {
      graders["procedure"] = `---\ntype: llm\n---\n\nPASS if the reply ${PROCEDURE[skill]}.\nFAIL if it ignores the command, or applies changes without showing them first.\n`;
    }
  }
  return { name, files: { "prompt.md": promptMd, ...Object.fromEntries(Object.entries(graders).map(([k, v]) => [`graders/${k}.md`, v])) } };
}

const expected = new Map();
for (const [skill, spec] of Object.entries(corpus.skills)) {
  if (spec.should_trigger.length < 5 || spec.should_not_trigger.length < 5) {
    console.error(`${skill}: needs >= 5 should_trigger and >= 5 should_not_trigger prompts`);
    process.exit(1);
  }
  spec.should_trigger.forEach((p, i) => {
    const c = caseFiles(skill, spec, "pos", i, p);
    expected.set(c.name, c.files);
  });
  spec.should_not_trigger.forEach((p, i) => {
    const c = caseFiles(skill, spec, "neg", i, p);
    expected.set(c.name, c.files);
  });
}

const existing = existsSync(outDir) ? readdirSync(outDir).filter((d) => d.startsWith("trigger-")) : [];
if (check) {
  let drift = false;
  for (const d of existing) if (!expected.has(d)) { console.error(`stale case: ${d}`); drift = true; }
  for (const [name, files] of expected) {
    for (const [f, content] of Object.entries(files)) {
      const p = join(outDir, name, f);
      if (!existsSync(p) || readFileSync(p, "utf8") !== content) { console.error(`out of date: ${name}/${f}`); drift = true; }
    }
  }
  if (drift) { console.error("Run: node scripts/gen-evals.mjs"); process.exit(1); }
  console.log(`eval cases up to date (${expected.size} trigger cases)`);
} else {
  for (const d of existing) rmSync(join(outDir, d), { recursive: true, force: true });
  for (const [name, files] of expected) {
    for (const [f, content] of Object.entries(files)) {
      const p = join(outDir, name, f);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, content);
    }
  }
  console.log(`wrote ${expected.size} trigger cases`);
}
