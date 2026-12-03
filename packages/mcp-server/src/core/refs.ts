import type { RojoModelNode } from "./model3d.ts";

/**
 * Rojo resolves Ref properties from `Rojo_Id` (target) and `Rojo_Target_<Prop>` (referrer) attributes, but a
 * `Rojo_Id` that appears twice in one build resolves to nothing (verified with Rojo 7.7.1). Builders therefore write
 * short local ids and call `scopeRojoRefs` on the finished tree: each referrer is linked to the nearest target with
 * that local id (siblings first, then wider subtrees), and every id is rewritten to `<scope>-<hash>-<n>` so ids stay
 * unique across files and deterministic across runs.
 */
export function scopeRojoRefs(root: RojoModelNode, scope: string): RojoModelNode {
  const parents = new Map<RojoModelNode, RojoModelNode | undefined>();
  const order: RojoModelNode[] = [];
  const walk = (n: RojoModelNode, parent?: RojoModelNode): void => {
    parents.set(n, parent);
    order.push(n);
    for (const c of n.children ?? []) walk(c, n);
  };
  walk(root);
  const idOf = (n: RojoModelNode): string | undefined => {
    const v = n.attributes?.Rojo_Id;
    return typeof v === "string" ? v : undefined;
  };
  const findIn = (n: RojoModelNode, id: string): RojoModelNode | undefined => {
    if (idOf(n) === id) return n;
    for (const c of n.children ?? []) {
      const hit = findIn(c, id);
      if (hit) return hit;
    }
    return undefined;
  };
  const links: Array<{ from: RojoModelNode; attr: string; to: RojoModelNode }> = [];
  for (const n of order) {
    for (const [k, v] of Object.entries(n.attributes ?? {})) {
      if (!k.startsWith("Rojo_Target_") || typeof v !== "string") continue;
      let scopeNode = parents.get(n) ?? n;
      let target: RojoModelNode | undefined;
      for (;;) {
        target = findIn(scopeNode, v);
        if (target) break;
        const up = parents.get(scopeNode);
        if (!up) break;
        scopeNode = up;
      }
      if (target) links.push({ from: n, attr: k, to: target });
      else delete n.attributes![k];
    }
  }
  const prefix = `${scope.replace(/[^A-Za-z0-9_]/g, "_").slice(0, 40) || "rgblox"}-${fnv1a(JSON.stringify(root))}`;
  const newIds = new Map<RojoModelNode, string>();
  let counter = 0;
  for (const n of order) {
    if (idOf(n) === undefined) continue;
    if (links.some((l) => l.to === n)) {
      counter += 1;
      newIds.set(n, `${prefix}-${counter}`);
    } else {
      delete n.attributes!.Rojo_Id;
    }
  }
  for (const n of order) {
    const id = newIds.get(n);
    if (id) n.attributes!.Rojo_Id = id;
    if (n.attributes && Object.keys(n.attributes).length === 0) delete n.attributes;
  }
  for (const l of links) {
    l.from.attributes = { ...(l.from.attributes ?? {}), [l.attr]: newIds.get(l.to)! };
  }
  return root;
}

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
