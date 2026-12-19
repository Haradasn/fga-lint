import type { Rule } from "../types.js";

export const noRelationsOnUserType: Rule = {
  id: "no-relations-on-user-type",
  defaultSeverity: "warn",
  description:
    "Relations belong on the resource being accessed: `type user` should not point at resources (e.g. `define owns_document: [document]`).",
  sources: ["core-relations.md"],
  check({ model, report }) {
    const user = model.types.get("user");
    if (!user) return;
    for (const r of user.relations.values()) {
      if (r.directTypes.length === 0) continue;
      const resources = r.directTypes.filter(
        (d) => !d.relation && !d.wildcard && d.type !== "user" && (model.types.get(d.type)?.relations.size ?? 0) > 0,
      );
      if (resources.length !== r.directTypes.length) continue;
      const target = resources[0]!.type;
      report({
        type: "user",
        relation: r.name,
        message: `Relation \`${r.name}\` on type \`user\` points at [${resources.map((d) => d.type).join(", ")}]; relations should be defined on the resource type.`,
        hint: `Model it from the resource side, e.g. \`type ${target}\` → \`define owner: [user]\`.`,
      });
    }
  },
};
