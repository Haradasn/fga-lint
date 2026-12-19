import { isPermissionName, leafSignature, type RelationInfo, unionOperands } from "../model.js";
import type { Rule } from "../types.js";
import { unionClosure } from "./closure.js";

export const preferConcentricPermissions: Rule = {
  id: "prefer-concentric-permissions",
  defaultSeverity: "info",
  description:
    "When a `can_*` permission repeats every member of another `can_*` permission on the same type, reference that permission instead.",
  sources: ["relation-concentric.md", "design-permissions.md"],
  check({ model, report }) {
    for (const t of model.types.values()) {
      const perms = [...t.relations.values()]
        .filter((r) => isPermissionName(r.name))
        .map((r) => ({ r, members: members(r) }))
        .filter((p): p is { r: RelationInfo; members: Set<string> } => p.members !== undefined);
      for (const a of perms) {
        let best: { r: RelationInfo; members: Set<string> } | undefined;
        for (const b of perms) {
          if (a === b || b.members.size < 2 || b.members.size >= a.members.size) continue;
          if (![...b.members].every((m) => a.members.has(m))) continue;
          if (unionClosure(model, t.name, a.r.name).has(b.r.name)) continue;
          if (!best || b.members.size > best.members.size) best = b;
        }
        if (!best) continue;
        const rest = [...a.members].filter((m) => !best.members.has(m));
        report({
          type: t.name,
          relation: a.r.name,
          message: `\`${a.r.name}\` on type \`${t.name}\` repeats every member of \`${best.r.name}\` (${[...best.members].join(", ")}).`,
          hint: `Make the permissions concentric: \`define ${a.r.name}: ${[...rest, best.r.name].join(" or ")}\`.`,
        });
      }
    }
  },
};

/** Members of a permission that is a plain union of relations; undefined otherwise. */
function members(r: RelationInfo): Set<string> | undefined {
  const out = new Set<string>();
  for (const op of unionOperands(r.rewrite)) {
    const sig = leafSignature(op);
    if (!sig) return undefined; // intersection / exclusion: semantics differ, skip
    if (sig !== "[direct]") out.add(sig);
  }
  return out;
}
