import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loadProject } from "../src/project/load.ts";
import { run, which } from "../src/util/exec.ts";
import { runLadder } from "../src/verify/ladder.ts";
import { fixtures, pkgRoot } from "./helpers.ts";

const pluginRoot = join(pkgRoot, "..", "..", "plugins", "rgblox");
const templates = join(pluginRoot, "skills", "init", "templates");

function scaffold(projectFile: string): string {
  const dir = mkdtempSync(join(tmpdir(), "rgblox-template-"));
  cpSync(templates, dir, { recursive: true });
  renameSync(join(dir, "gitignore.txt"), join(dir, ".gitignore"));
  rmSync(join(dir, "CLAUDE.md.template"));
  const pj = readFileSync(join(dir, projectFile), "utf8").replace("{{GAME_NAME}}", "TemplateGame");
  rmSync(join(dir, "default.project.adopt.json"));
  writeFileSync(join(dir, "default.project.json"), pj);
  copyFileSync(join(fixtures, "selene-std", "roblox.yml"), join(dir, "roblox.yml"));
  return dir;
}

describe("/rgblox:init templates", () => {
  it("the new-game scaffold is a valid project and passes the whole ladder", async () => {
    const dir = scaffold("default.project.json");
    try {
      const p = loadProject(dir);
      assert.deepEqual(p.issues, []);
      assert.equal(p.mode, "native");
      const r = await runLadder(p, { env: process.env });
      for (const s of r.steps) assert.notEqual(s.status, "failed", `${s.step}: ${JSON.stringify(s.findings)}`);
      if (which("stylua")) assert.equal(r.steps.find((s) => s.step === "stylua")!.status, "passed");
      if (which("lune")) assert.equal(r.steps.find((s) => s.step === "tests")!.status, "passed");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the adopt mapping loads once its folders exist", () => {
    const dir = scaffold("default.project.adopt.json");
    try {
      for (const d of ["src/server", "src/shared", "src/client", "src/character"]) mkdirSync(join(dir, d), { recursive: true });
      const p = loadProject(dir);
      assert.deepEqual(p.issues.filter((i) => i.severity === "error"), []);
      assert.equal(p.emitLegacyScripts, true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Luau examples in skill references", () => {
  const blocks: Array<{ file: string; code: string }> = [];
  const skills = join(pluginRoot, "skills");
  for (const s of readdirSync(skills)) {
    const refs = join(skills, s, "references");
    let files: string[] = [];
    try {
      files = readdirSync(refs).filter((f) => f.endsWith(".md"));
    } catch {
      continue;
    }
    for (const f of files) {
      for (const m of readFileSync(join(refs, f), "utf8").matchAll(/```luau\n([\s\S]*?)```/g)) blocks.push({ file: `${s}/references/${f}`, code: m[1]! });
    }
  }

  it("there are examples to check", () => assert.ok(blocks.length >= 5, String(blocks.length)));

  it("type-check cleanly under --!strict with Roblox definitions and are StyLua-formatted", { skip: which("luau-lsp") && process.env.RGBLOX_DEFINITIONS ? false : "luau-lsp or RGBLOX_DEFINITIONS missing" }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "rgblox-blocks-"));
    try {
      const files = blocks.map((b, i) => {
        const f = join(dir, `block${i}.luau`);
        writeFileSync(f, b.code);
        return f;
      });
      const r = await run(which("luau-lsp")!, ["analyze", `--definitions=@roblox=${process.env.RGBLOX_DEFINITIONS}`, "--formatter=plain", ...files], { cwd: dir });
      const problems = (r.stdout + r.stderr).split("\n").filter((l) => /\((W|E)\d+\)/.test(l));
      assert.deepEqual(problems.map((l) => l.replace(/block(\d+)/, (_m, n) => blocks[Number(n)]!.file)), []);
      if (which("stylua")) {
        const s = await run(which("stylua")!, ["--check", ...files], { cwd: dir });
        assert.equal(s.code, 0, s.stdout);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
