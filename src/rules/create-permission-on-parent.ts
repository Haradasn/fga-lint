import { references } from "../model.js";
import type { Rule } from "../types.js";

export const createPermissionOnParent: Rule = {
  id: "create-permission-on-parent",
  defaultSeverity: "info",
  description:
    "A bare `can_create` on a resource is checked against an object that does not exist yet; put `can_create_<resource>` on the parent instead.",
  sources: ["design-create-on-parent.md"],
  check({ model, report }) {
    for (const t of model.types.values()) {
      const rel = t.relations.get("can_create");
      if (!rel) continue;
      const parents = [
        ...new Set(
          [...t.relations.values()]
            .flatMap((r) => references(r.rewrite))
            .flatMap((ref) => (ref.kind === "ttu" ? model.tuplesetTargets(t.name, ref.tupleset) : []))
            .filter((p) => p !== t.name),
        ),
      ];
      const where = parents.length ? parents.map((p) => `\`${p}\``).join(" / ") : "the containing type";
      report({
        type: t.name,
        relation: "can_create",
        message: `\`can_create\` on type \`${t.name}\` would be checked against a \`${t.name}\` that does not exist yet.`,
        hint: `Define \`can_create_${t.name}\` on ${where} and check it against the existing parent object.`,
      });
    }
  },
};
