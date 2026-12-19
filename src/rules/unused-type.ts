import type { Rule } from "../types.js";

export const unusedType: Rule = {
  id: "unused-type",
  defaultSeverity: "warn",
  description: "A type with no relations that is never used in a type restriction serves no purpose.",
  sources: ["optimize-simplify.md"],
  check({ model, report }) {
    const used = new Set<string>();
    for (const r of model.allRelations()) for (const d of r.directTypes) used.add(d.type);
    for (const t of model.types.values()) {
      if (t.relations.size > 0 || used.has(t.name)) continue;
      report({
        type: t.name,
        message: `Type \`${t.name}\` has no relations and is not referenced by any relation.`,
        hint: `Remove type \`${t.name}\`, or reference it in a type restriction such as \`[${t.name}]\`.`,
      });
    }
  },
};
