import { leafSignature, type ModelIndex, unionOperands } from "../model.js";

/**
 * Every leaf (computed relation or `x from y`) that a relation includes through
 * unions, following same-type computed relations transitively. The relation
 * itself is included. Intersections and exclusions are not followed, so the
 * result is a safe under-approximation of "everyone in these is also in `relation`".
 */
export function unionClosure(model: ModelIndex, type: string, relation: string): Set<string> {
  const result = new Set<string>([relation]);
  const stack = [relation];
  while (stack.length > 0) {
    const current = stack.pop()!;
    const info = model.relation(type, current);
    if (!info) continue;
    for (const op of unionOperands(info.rewrite)) {
      const sig = leafSignature(op);
      if (!sig || sig === "[direct]" || result.has(sig)) continue;
      result.add(sig);
      if (op.computedUserset) stack.push(sig);
    }
  }
  return result;
}
