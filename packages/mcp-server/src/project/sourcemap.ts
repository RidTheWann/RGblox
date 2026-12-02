import type { InstanceNode } from "./types.ts";

export interface SourcemapNode {
  name: string;
  className: string;
  filePaths?: string[];
  children?: SourcemapNode[];
}

/**
 * Rojo-compatible sourcemap (the format luau-lsp reads with --sourcemap), built without Rojo.
 * Golden-tested against `rojo sourcemap` 7.7.1 output for the same fixture.
 */
export function buildSourcemap(tree: InstanceNode, includeNonScripts = true): SourcemapNode {
  const out = convert(tree, includeNonScripts);
  return out ?? { name: tree.name, className: tree.className };
}

function hasScript(node: InstanceNode): boolean {
  return node.source !== undefined || node.children.some(hasScript);
}

function convert(node: InstanceNode, includeNonScripts: boolean): SourcemapNode | undefined {
  if (!includeNonScripts && node.path.length > 0 && !hasScript(node)) return undefined;
  const out: SourcemapNode = { name: node.name, className: node.className };
  if (node.filePaths.length > 0) out.filePaths = [...node.filePaths];
  const children = [...node.children]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((c) => convert(c, includeNonScripts))
    .filter((c): c is SourcemapNode => c !== undefined);
  if (children.length > 0) out.children = children;
  return out;
}
