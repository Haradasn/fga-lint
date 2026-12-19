import { references } from "../model.js";
import type { Rule } from "../types.js";

export const preferSingleParentRelation: Rule = {
  id: "prefer-single-parent-relation",
  defaultSeverity: "info",
  description:
    "When a relation pulls the same role through two parent relations (`reader from drive or reader from parent_folder`), use one `parent: [drive, folder]` relation.",
  sources: ["design-hierarchy.md"],
  check({ model, report }) {
    for (const t of model.types.values()) {
      for (const r of t.relations.values()) {
        const byRelation = new Map<string, Set<string>>();
        for (const ref of references(r.rewrite)) {
          if (ref.kind !== "ttu") continue;
          const set = byRelation.get(ref.relation) ?? new Set<string>();
          set.add(ref.tupleset);
          byRelation.set(ref.relation, set);
        }
        const hit = [...byRelation.entries()].find(([, tuplesets]) => tuplesets.size > 1);
        if (!hit) continue;
        const [rel, tuplesets] = hit;
        const names = [...tuplesets];
        const targets = [...new Set(names.flatMap((n) => model.tuplesetTargets(t.name, n)))];
        report({
          type: t.name,
          relation: r.name,
          message: `\`${r.name}\` on type \`${t.name}\` reads \`${rel}\` through ${names.map((n) => `\`${n}\``).join(" and ")}.`,
          hint: `Consider a single \`define parent: [${targets.join(", ")}]\` and \`${rel} from parent\`, so each chain names one source.`,
        });
        break; // one report per type is enough
      }
    }
  },
};
