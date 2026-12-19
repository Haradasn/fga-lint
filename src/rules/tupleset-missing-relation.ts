import { references } from "../model.js";
import type { Rule } from "../types.js";

export const tuplesetMissingRelation: Rule = {
  id: "tupleset-missing-relation",
  defaultSeverity: "error",
  description:
    "In `X from parent`, every type allowed on `parent` must define `X`; otherwise that path silently grants nothing for those parents.",
  sources: ["design-hierarchy.md", "relation-indirect.md"],
  check({ model, report }) {
    for (const r of model.allRelations()) {
      const seen = new Set<string>();
      for (const ref of references(r.rewrite)) {
        if (ref.kind !== "ttu") continue;
        const key = `${ref.relation} from ${ref.tupleset}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const missing = model
          .tuplesetTargets(r.owner, ref.tupleset)
          .filter((t) => !model.relation(t, ref.relation));
        if (missing.length === 0) continue;
        const list = missing.map((m) => `\`${m}\``).join(", ");
        report({
          type: r.owner,
          relation: r.name,
          message: `\`${key}\` in \`${r.owner}#${r.name}\`: ${list} ${missing.length > 1 ? "are" : "is"} allowed on \`${ref.tupleset}\` but ${missing.length > 1 ? "do" : "does"} not define \`${ref.relation}\`.`,
          hint: `Define \`${ref.relation}\` on ${list}, or remove ${list} from the type restrictions of \`${r.owner}#${ref.tupleset}\`.`,
        });
      }
    }
  },
};
