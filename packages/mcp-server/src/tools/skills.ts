import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export function resolveSkillsDir(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const candidates = [
    env.RGBLOX_SKILLS_DIR,
    env.CLAUDE_PLUGIN_ROOT ? join(env.CLAUDE_PLUGIN_ROOT, "skills") : undefined,
    env.PLUGIN_ROOT ? join(env.PLUGIN_ROOT, "skills") : undefined,
    // Committed bundle: plugins/rgblox/dist/rgblox-mcp.mjs -> plugins/rgblox/skills
    resolve(here, "..", "skills"),
    // TypeScript source run: packages/mcp-server/src/tools/skills.ts -> plugins/rgblox/skills
    resolve(here, "..", "..", "..", "..", "plugins", "rgblox", "skills"),
  ];
  for (const dir of candidates) {
    if (dir && existsSync(dir)) return resolve(dir);
  }
  return undefined;
}

export function stripFrontmatter(md: string): string {
  return md
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface SkillEntry {
  name: string;
  refs?: string[];
}

export function listSkills(skillsDir: string): SkillEntry[] {
  const root = resolve(skillsDir);
  if (!existsSync(root)) return [];
  const entries: SkillEntry[] = [];
  for (const d of readdirSync(root, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (!d.isDirectory()) continue;
    if (!existsSync(join(root, d.name, "SKILL.md"))) continue;
    const refsDir = join(root, d.name, "references");
    let refs: string[] | undefined;
    if (existsSync(refsDir)) {
      const files = readdirSync(refsDir)
        .filter((f) => f.endsWith(".md"))
        .sort();
      if (files.length) refs = files;
    }
    entries.push({ name: d.name, ...(refs ? { refs } : {}) });
  }
  return entries;
}

export interface LoadedSkillDoc {
  name: string;
  reference?: string;
  chars: number;
  content: string;
}

export function loadSkillDoc(skillsDir: string, name: string, reference?: string, compact = true): LoadedSkillDoc {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) {
    throw new Error(`Invalid skill name "${name}"`);
  }
  if (reference !== undefined && !/^[a-z0-9][a-z0-9.-]*\.md$/.test(reference)) {
    throw new Error(`Invalid reference name "${reference}"`);
  }
  const rootAbs = resolve(skillsDir);
  const target = reference ? resolve(rootAbs, name, "references", reference) : resolve(rootAbs, name, "SKILL.md");
  if (!target.startsWith(rootAbs + sep)) {
    throw new Error("Refusing to read outside the skills directory");
  }
  if (!existsSync(target)) {
    throw new Error(reference ? `Skill reference not found: ${name}/references/${reference}` : `Skill not found: ${name}`);
  }
  const raw = readFileSync(target, "utf8");
  const content = compact ? stripFrontmatter(raw) : raw;
  return {
    name,
    ...(reference ? { reference } : {}),
    chars: content.length,
    content,
  };
}
