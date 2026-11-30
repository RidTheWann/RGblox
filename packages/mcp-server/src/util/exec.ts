import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

export interface ExecResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  ms: number;
}

/** Run a binary with an argument array (no shell; threat model T12). */
export function run(cmd: string, args: string[], opts: { cwd: string; timeoutMs?: number; input?: string; env?: NodeJS.ProcessEnv }): Promise<ExecResult> {
  const start = Date.now();
  return new Promise((resolvePromise) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, shell: false, windowsHide: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const limit = 4 * 1024 * 1024;
    child.stdout.on("data", (d: Buffer) => {
      if (stdout.length < limit) stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d: Buffer) => {
      if (stderr.length < limit) stderr += d.toString("utf8");
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, opts.timeoutMs ?? 120_000);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolvePromise({ code: -1, stdout, stderr: stderr + String(e), timedOut, ms: Date.now() - start });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr, timedOut, ms: Date.now() - start });
    });
    if (opts.input !== undefined) child.stdin.end(opts.input);
    else child.stdin.end();
  });
}

/** Find an executable: explicit env override, then PATH (with Windows extensions), then Rokit's bin dir. */
export function which(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const override = env[`RGBLOX_${name.toUpperCase().replace(/-/g, "_")}_PATH`];
  if (override) return existsSync(override) ? override : undefined;
  const exts = process.platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").map((e) => e.toLowerCase()) : [""];
  const dirs = (env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean);
  const home = env.HOME ?? env.USERPROFILE;
  if (home) dirs.push(join(home, ".rokit", "bin"), join(home, ".aftman", "bin"), join(home, ".cargo", "bin"));
  for (const dir of dirs) {
    if (!isAbsolute(dir)) continue;
    for (const ext of exts) {
      const candidate = join(dir, name + ext);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

export const INSTALL_HINTS: Record<string, string> = {
  stylua: "rokit add JohnnyMorganz/StyLua (or install StyLua 2.x and put it on PATH)",
  selene: "rokit add Kampfkarren/selene",
  "luau-lsp": "rokit add JohnnyMorganz/luau-lsp",
  lune: "rokit add lune-org/lune",
  rojo: "rokit add rojo-rbx/rojo",
};
