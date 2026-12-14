// scripts/changelog.mjs and the release workflow that runs it on a v* tag (ADR-046).
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../../", import.meta.url);
const { section, absolutize, releaseNotes, releaseChangelog } = await import(new URL("scripts/changelog.mjs", root).href);

const CHANGELOG = `# Changelog

Intro with [a link](docs/x.md).

## Unreleased

- **New** ([ADR-046](docs/adr/ADR-046-auto-changelog.md)): next.

## 0.6.0 (2026-12-13)

- **Old** ([ADR-039](docs/adr/ADR-039.md), [site](https://example.com), [below](#unreleased)): done.

## 0.5.0 (2026-12-09)

- Older.
`;

test("section returns a version's or Unreleased's entries, and undefined when absent", () => {
  assert.match(section(CHANGELOG, "0.6.0"), /^- \*\*Old\*\*.*done\.$/s);
  assert.equal(section(CHANGELOG, "Unreleased"), "- **New** ([ADR-046](docs/adr/ADR-046-auto-changelog.md)): next.");
  assert.equal(section(CHANGELOG, "0.5.0"), "- Older.");
  assert.equal(section(CHANGELOG, "0.6"), undefined);
  assert.equal(section(CHANGELOG, "0.7.0"), undefined);
});

test("absolutize points relative links at the tag and leaves URLs and anchors alone", () => {
  assert.equal(
    absolutize(section(CHANGELOG, "0.6.0"), "o/r", "v0.6.0"),
    "- **Old** ([ADR-039](https://github.com/o/r/blob/v0.6.0/docs/adr/ADR-039.md), [site](https://example.com), [below](#unreleased)): done.",
  );
});

test("release notes: the version's section, the commits since the previous tag and a compare link", () => {
  const notes = releaseNotes({ changelog: CHANGELOG, tag: "v0.6.0", repo: "o/r", previous: "v0.5.0", commits: ["feat: a (#2)", "fix: b (#3)"] });
  assert.equal(
    notes,
    "- **Old** ([ADR-039](https://github.com/o/r/blob/v0.6.0/docs/adr/ADR-039.md), [site](https://example.com), [below](#unreleased)): done.\n\n" +
      "**Commits since v0.5.0**\n\n- feat: a (#2)\n- fix: b (#3)\n\n" +
      "**Full diff**: https://github.com/o/r/compare/v0.5.0...v0.6.0\n",
  );
});

test("release notes fall back to Unreleased, then to a plain line, and skip commits without a previous tag", () => {
  assert.equal(
    releaseNotes({ changelog: CHANGELOG, tag: "v0.7.0", repo: "o/r", previous: undefined, commits: [] }),
    "- **New** ([ADR-046](https://github.com/o/r/blob/v0.7.0/docs/adr/ADR-046-auto-changelog.md)): next.\n",
  );
  assert.match(
    releaseNotes({ changelog: "# Changelog\n", tag: "v1.0.0-rc.1", repo: "o/r", previous: "v0.9.0", commits: [] }),
    /^CHANGELOG\.md has no entries for 1\.0\.0-rc\.1\.\n\n\*\*Commits since v0\.9\.0\*\*\n\n- none\n/,
  );
  assert.throws(() => releaseNotes({ changelog: CHANGELOG, tag: "0.7.0", repo: "o/r", previous: undefined, commits: [] }), /not a release tag/);
  assert.throws(() => releaseNotes({ changelog: CHANGELOG, tag: "v0.7.0;rm", repo: "o/r", previous: undefined, commits: [] }), /not a release tag/);
});

test("releaseChangelog dates Unreleased as the version and refuses when there is nothing to move", () => {
  const out = releaseChangelog(CHANGELOG, "0.7.0", "2026-12-20");
  assert.equal(out, CHANGELOG.replace("## Unreleased\n", "## 0.7.0 (2026-12-20)\n"));
  assert.throws(() => releaseChangelog(out, "0.7.0", "2026-12-20"), /already has 0\.7\.0/);
  assert.throws(() => releaseChangelog(out, "0.8.0", "2026-12-20"), /no entries under ## Unreleased/);
  assert.throws(() => releaseChangelog("## Unreleased\n\n## 0.6.0 (x)\n", "0.7.0", "d"), /no entries/);
});

test("the release workflow runs on v* tags, uses the script and never creates tags or force-pushes", () => {
  const wf = readFileSync(new URL(".github/workflows/release.yml", root), "utf8");
  assert.match(wf, /tags: \["v\*"\]/);
  assert.match(wf, /changelog\.mjs" notes "\$TAG"/);
  assert.match(wf, /changelog\.mjs" release "\$version"/);
  assert.doesNotMatch(wf, /git tag|--force|gh release delete/);
});

test("CHANGELOG.md of this repository parses: Unreleased, if present, comes before the newest version", () => {
  const text = readFileSync(new URL("CHANGELOG.md", root), "utf8");
  const headings = text.split("\n").filter((l) => l.startsWith("## "));
  assert.ok(headings.slice(1).every((h) => /^## \d+\.\d+\.\d+ \(\d{4}-\d{2}-\d{2}\)$/.test(h)), headings.join("\n"));
  assert.match(headings[0] ?? "", /^## (Unreleased|\d+\.\d+\.\d+ \(\d{4}-\d{2}-\d{2}\))$/);
});
