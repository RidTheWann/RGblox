// CI helper: download the pinned toolchain from tools.lock.json, verify sha256, extract into .tools/bin.
// Usage: node scripts/install-tools.mjs [destDir]
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const lock = JSON.parse(readFileSync(join(pkg, "tools.lock.json"), "utf8"));
const dest = resolve(process.argv[2] ?? join(pkg, ".tools"));
const bin = join(dest, "bin");
mkdirSync(bin, { recursive: true });

async function fetchVerified(url, sha256) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== sha256) throw new Error(`${url}: sha256 mismatch (got ${got})`);
  return buf;
}

for (const [name, t] of Object.entries(lock.tools)) {
  const zip = join(dest, `${name}.zip`);
  writeFileSync(zip, await fetchVerified(t.url, t.sha256));
  const r = spawnSync("unzip", ["-o", "-q", zip, "-d", bin], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`unzip ${name} failed`);
  console.log(`${name} ${t.version} ok`);
}
for (const f of readdirSync(bin)) chmodSync(join(bin, f), 0o755);
writeFileSync(join(dest, "globalTypes.d.luau"), await fetchVerified(lock.definitions.url, lock.definitions.sha256));
console.log(`definitions ok -> ${join(dest, "globalTypes.d.luau")}`);
