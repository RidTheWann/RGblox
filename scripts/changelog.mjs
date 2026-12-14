#!/usr/bin/env node
// Changelog for a release tag (ADR-046). No dependencies; the release workflow runs it when a v* tag is pushed.
//
//   node scripts/changelog.mjs notes v0.7.0              prints the GitHub release notes for the tag
//   node scripts/changelog.mjs release 0.7.0 [YYYY-MM-DD]  renames "## Unreleased" to "## 0.7.0 (date)" in CHANGELOG.md
//
// The notes are the version's section of CHANGELOG.md as it is at the tag (or its "## Unreleased" section when the
// version has none yet), with relative links made absolute at the tag, then the commits since the previous v* tag
// and a compare link. Run it from the repository root, at the tag.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$/;

/** The body of the "## <name>" section ("## 0.6.0 (date)" matches "0.6.0"), trimmed; undefined when absent. */
export function section(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l === `## ${name}` || l.startsWith(`## ${name} (`));
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

/** Makes the repository-relative Markdown links of a CHANGELOG entry point at the tag on GitHub. */
export function absolutize(body, repo, tag) {
  return body.replace(/\]\((?![a-z][a-z0-9+.-]*:|#)([^)\s]+)\)/gi, (_, path) => `](https://github.com/${repo}/blob/${tag}/${path})`);
}

/** The release notes: the CHANGELOG entries, then the commit subjects since `previous` and a compare link. */
export function releaseNotes({ changelog, tag, repo, previous, commits }) {
  const version = TAG.exec(tag)?.[1];
  if (!version) throw new Error(`not a release tag: ${tag} (expected vX.Y.Z)`);
  const entries = section(changelog, version) || section(changelog, "Unreleased");
  const parts = [entries ? absolutize(entries, repo, tag) : `CHANGELOG.md has no entries for ${version}.`];
  if (previous) {
    parts.push(
      `**Commits since ${previous}**\n\n${commits.length ? commits.map((c) => `- ${c}`).join("\n") : "- none"}`,
      `**Full diff**: https://github.com/${repo}/compare/${previous}...${tag}`,
    );
  }
  return `${parts.join("\n\n")}\n`;
}

/** CHANGELOG.md with its "## Unreleased" heading renamed to the version; throws when there is nothing to move. */
export function releaseChangelog(text, version, date) {
  if (section(text, version) !== undefined) throw new Error(`CHANGELOG.md already has ${version}`);
  if (!section(text, "Unreleased")) throw new Error("CHANGELOG.md has no entries under ## Unreleased");
  return text.replace(/^## Unreleased$/m, `## ${version} (${date})`);
}

function git(...args) {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

function main([command, arg, date]) {
  if (command === "notes" && arg) {
    const previous = git("describe", "--tags", "--abbrev=0", "--match", "v*", `${arg}^`);
    const log = previous ? git("log", "--no-merges", "--format=%s", `${previous}..${arg}`) : "";
    process.stdout.write(
      releaseNotes({
        changelog: readFileSync("CHANGELOG.md", "utf8"),
        tag: arg,
        repo: process.env.GITHUB_REPOSITORY || "RidTheWann/RGblox",
        previous,
        commits: log ? log.split("\n") : [],
      }),
    );
  } else if (command === "release" && arg) {
    const text = readFileSync("CHANGELOG.md", "utf8");
    writeFileSync("CHANGELOG.md", releaseChangelog(text, arg, date || new Date().toISOString().slice(0, 10)));
  } else {
    throw new Error("usage: changelog.mjs notes <vX.Y.Z> | release <X.Y.Z> [YYYY-MM-DD]");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`changelog: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
