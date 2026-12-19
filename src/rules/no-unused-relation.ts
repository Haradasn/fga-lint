import { isPermissionName } from "../model.js";
import type { Rule } from "../types.js";

export const noUnusedRelation: Rule = {
  id: "no-unused-relation",
  defaultSeverity: "warn",
  description:
    "A computed relation that is not a `can_*` permission, cannot be assigned, and is not referenced anywhere is dead code.",
  sources: ["optimize-simplify.md", "design-naming.md", "relation-indirect.md"],
  check({ model, report }) {
    const referenced = new Set<string>();
    for (const r of model.allRelations()) {
      for (const dep of model.dependencies(r)) {
        if (dep.type === r.owner && dep.relation === r.name) continue; // self-recursion
        referenced.add(`${dep.type}#${dep.relation}`);
      }
    }
    for (const r of model.allRelations()) {
      if (isPermissionName(r.name)) continue; // permissions are checked by the application
      if (r.directTypes.length > 0) continue; // roles can be written and checked directly
      if (referenced.has(`${r.owner}#${r.name}`)) continue;
      report({
        type: r.owner,
        relation: r.name,
        message: `Computed relation \`${r.name}\` on type \`${r.owner}\` is not referenced by any other relation.`,
        hint: "If the application checks it, rename it to a `can_*` permission. If it only exists as an alias, inline it into the permissions that need it or remove it. Keep aliases only when child types chain them (e.g. `org_admin from parent`).",
      });
    }
  },
};
