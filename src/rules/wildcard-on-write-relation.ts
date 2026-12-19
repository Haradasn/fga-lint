import type { Rule } from "../types.js";

/** Name tokens that indicate a relation grants write / administrative access. */
const WRITE_TOKENS = new Set([
  "owner",
  "admin",
  "administrator",
  "editor",
  "writer",
  "manager",
  "maintainer",
  "edit",
  "write",
  "delete",
  "manage",
  "update",
  "create",
  "share",
  "remove",
  "modify",
]);

export const wildcardOnWriteRelation: Rule = {
  id: "wildcard-on-write-relation",
  defaultSeverity: "warn",
  description:
    "Public wildcards (`[user:*]`) should not grant write-like relations (owner, editor, admin, can_edit, can_delete, ...), unless only used as a boolean flag inside an intersection.",
  sources: ["relation-wildcards.md", "relation-wildcards-as-booleans.md"],
  check({ model, report }) {
    // Collect, for every relation, whether each reference to it is gated by an intersection.
    const refs = new Map<string, boolean[]>();
    for (const r of model.allRelations()) {
      for (const dep of model.dependencies(r)) {
        if (dep.type === r.owner && dep.relation === r.name) continue;
        const key = `${dep.type}#${dep.relation}`;
        const list = refs.get(key) ?? [];
        list.push(dep.viaIntersection);
        refs.set(key, list);
      }
    }

    for (const r of model.allRelations()) {
      const wildcards = r.directTypes.filter((d) => d.wildcard).map((d) => `${d.type}:*`);
      if (wildcards.length === 0) continue;
      if (!r.name.split("_").some((tok) => WRITE_TOKENS.has(tok))) continue;
      const usage = refs.get(`${r.owner}#${r.name}`) ?? [];
      // Boolean-attribute pattern: `define feature_x: [user:*]` used as `feature_x and member`.
      if (usage.length > 0 && usage.every(Boolean)) continue;
      report({
        type: r.owner,
        relation: r.name,
        message: `Relation \`${r.name}\` on type \`${r.owner}\` allows the public wildcard ${wildcards.join(", ")}; anyone could be granted write-like access with a single tuple.`,
        hint: "Remove the wildcard, or keep it only on read relations (e.g. `viewer: [user, user:*]`). For feature flags, intersect it with a role: `define can_x: flag and member`.",
      });
    }
  },
};
