import type { RunContext } from "./types.ts";

export interface ScriptFileInfo {
  /** Instance name (file name without suffixes). For init files this is "" (the directory names it). */
  name: string;
  className: "Script" | "LocalScript" | "ModuleScript";
  runContext?: RunContext;
  isInit: boolean;
}

export type Convention = "rojo" | "script-sync";

const SCRIPT_EXT = /\.(luau|lua)$/;

/**
 * Map a script file name to an instance, following Rojo 7.7 (verified against `rojo sourcemap`/`rojo build`)
 * or Studio Script Sync (scripting/sync.md). Returns undefined for non-script files.
 */
export function parseScriptFile(fileName: string, convention: Convention, emitLegacyScripts: boolean): ScriptFileInfo | undefined {
  const m = SCRIPT_EXT.exec(fileName);
  if (!m) return undefined;
  if (convention === "script-sync" && m[1] !== "luau") return undefined;
  const stem = fileName.slice(0, m.index);
  const dot = stem.lastIndexOf(".");
  const suffix = dot >= 0 ? stem.slice(dot + 1) : "";
  const base = dot >= 0 ? stem.slice(0, dot) : stem;

  let info: { name: string; className: ScriptFileInfo["className"]; runContext?: RunContext } | undefined;
  if (convention === "rojo") {
    switch (suffix) {
      case "server":
        info = emitLegacyScripts ? { name: base, className: "Script", runContext: "Legacy" } : { name: base, className: "Script", runContext: "Server" };
        break;
      case "client":
        info = emitLegacyScripts ? { name: base, className: "LocalScript" } : { name: base, className: "Script", runContext: "Client" };
        break;
      case "plugin":
        // Verified with rojo build 7.7.1: RunContext Plugin in both modes.
        info = { name: base, className: "Script", runContext: "Plugin" };
        break;
      default:
        // Rojo treats any other dotted stem (e.g. "x.local") as a ModuleScript with the dotted name.
        info = { name: stem, className: "ModuleScript" };
    }
  } else {
    switch (suffix) {
      case "server":
        info = { name: base, className: "Script", runContext: "Server" };
        break;
      case "client":
        info = { name: base, className: "Script", runContext: "Client" };
        break;
      case "local":
        info = { name: base, className: "LocalScript" };
        break;
      case "legacy":
        info = { name: base, className: "Script", runContext: "Legacy" };
        break;
      case "plugin":
        info = { name: base, className: "Script", runContext: "Plugin" };
        break;
      default:
        info = { name: stem, className: "ModuleScript" };
    }
  }
  const isInit = info.name === "init";
  return { ...info, name: isInit ? "" : info.name, isInit };
}

/** File name for a script instance, the inverse of parseScriptFile. Undefined when not representable. */
export function scriptFileName(
  name: string,
  className: string,
  runContext: RunContext | undefined,
  convention: Convention,
  emitLegacyScripts: boolean,
): { fileName: string; lossy?: string } | undefined {
  const rc = runContext ?? "Legacy";
  if (convention === "rojo") {
    if (className === "ModuleScript") return { fileName: `${name}.luau` };
    if (className === "LocalScript") {
      return emitLegacyScripts
        ? { fileName: `${name}.client.luau` }
        : { fileName: `${name}.client.luau`, lossy: "LocalScript becomes Script(RunContext=Client) because emitLegacyScripts is false" };
    }
    if (className === "Script") {
      if (emitLegacyScripts) {
        if (rc === "Legacy") return { fileName: `${name}.server.luau` };
        if (rc === "Plugin") return { fileName: `${name}.plugin.luau` };
        return { fileName: `${name}.server.luau`, lossy: `RunContext ${rc} becomes Legacy because emitLegacyScripts is true` };
      }
      if (rc === "Server") return { fileName: `${name}.server.luau` };
      if (rc === "Client") return { fileName: `${name}.client.luau` };
      if (rc === "Plugin") return { fileName: `${name}.plugin.luau` };
      return { fileName: `${name}.server.luau`, lossy: "RunContext Legacy becomes Server because emitLegacyScripts is false" };
    }
    return undefined;
  }
  if (className === "ModuleScript") return { fileName: `${name}.luau` };
  if (className === "LocalScript") return { fileName: `${name}.local.luau` };
  if (className === "Script") {
    const map: Record<RunContext, string> = { Server: "server", Client: "client", Legacy: "legacy", Plugin: "plugin" };
    return { fileName: `${name}.${map[rc]}.luau` };
  }
  return undefined;
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const SPECIAL_SUFFIX = /\.(server|client|plugin|local|legacy|model|meta|project)$/i;

/** Why an instance name cannot be a file/dir name, or undefined when it can. */
export function unrepresentableName(name: string): string | undefined {
  if (name.length === 0) return "empty name";
  if (name.length > 120) return "name longer than 120 characters";
  if (name === "." || name === ".." || name.includes("..")) return "name contains '..'";
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) return "name contains a character not allowed in file names";
  if (/[. ]$/.test(name)) return "name ends with a dot or space";
  if (WINDOWS_RESERVED.test(name)) return "name is reserved on Windows";
  if (name.toLowerCase() === "init" || name.toLowerCase().startsWith("init.")) return "name collides with init files";
  if (SPECIAL_SUFFIX.test(name)) return "name ends with a suffix that changes the instance class on disk";
  return undefined;
}
