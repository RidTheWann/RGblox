export type Mode = "native" | "rojo" | "script-sync";
export type RunContext = "Legacy" | "Server" | "Client" | "Plugin";

/** A property or attribute value in Rojo JSON form (explicit `{ "Vector3": [..] }` or implicit). */
export type PropValue = unknown;

export interface InstanceNode {
  name: string;
  className: string;
  /** Name path from `game`, e.g. ["ServerScriptService", "Server", "Main"]. Empty for the DataModel root. */
  path: string[];
  source?: string;
  runContext?: RunContext;
  properties: Record<string, PropValue>;
  attributes: Record<string, PropValue>;
  children: InstanceNode[];
  /** Files that produced this node, relative to the project root, forward slashes. */
  filePaths: string[];
  /** Directory this node was built from (relative, forward slashes), for folders and init-script directories. */
  dir?: string;
  /** True for nodes that are DataModel services (direct children of the root). */
  isService: boolean;
  /** Rojo `$ignoreUnknownInstances` resolved for this node. */
  ignoreUnknownInstances: boolean;
  /** True when this node lies inside a Script Sync root (RGblox never writes scripts there). */
  scriptSyncOwned?: boolean;
}

export interface ProjectIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  file?: string;
}

export interface RgbloxConfig {
  version: 1;
  mode?: Mode;
  project: string;
  studio?: { placeId?: number; name?: string };
  push?: {
    scriptWrite?: "auto" | "execute_luau" | "multi_edit";
    maxPayloadBytes?: number;
  };
  verify?: {
    stylua?: boolean;
    selene?: boolean;
    analyze?: boolean;
    tests?: boolean;
    testGlob?: string;
    definitionsUrl?: string;
  };
  scriptSync?: { roots: Array<{ instance: string; path: string }> };
  playtest?: { scenarios?: string };
}

export interface LoadedProject {
  root: string;
  mode: Mode;
  modeSource: "config" | "detected";
  config: RgbloxConfig;
  hasConfigFile: boolean;
  projectFile: string;
  projectName: string;
  emitLegacyScripts: boolean;
  tree: InstanceNode;
  issues: ProjectIssue[];
}

export const MARKER_ATTRIBUTE = "RGbloxManaged";

export function pathKey(path: readonly string[]): string {
  return JSON.stringify(path);
}

export function displayPath(path: readonly string[]): string {
  return path.length === 0 ? "game" : "game." + path.join(".");
}

/** Containers that always exist exactly once; RGblox treats them like services (never created, marked or deleted). */
export const SINGLETON_CLASSES = new Set(["StarterPlayerScripts", "StarterCharacterScripts", "Terrain", "PlayerScripts"]);

export const SCRIPT_CLASSES = new Set(["Script", "LocalScript", "ModuleScript"]);
export function isScriptClass(className: string): boolean {
  return SCRIPT_CLASSES.has(className);
}
