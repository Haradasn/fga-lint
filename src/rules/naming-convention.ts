import type { Rule } from "../types.js";

const SNAKE_CASE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

export const namingConvention: Rule = {
  id: "naming-convention",
  defaultSeverity: "warn",
  description: "Type and relation names should be lowercase snake_case (e.g. `parent_folder`, `can_view`).",
  sources: ["design-naming.md"],
  check({ model, report }) {
    for (const t of model.types.values()) {
      if (!SNAKE_CASE.test(t.name)) {
        report({
          type: t.name,
          message: `Type \`${t.name}\` is not lowercase snake_case.`,
          hint: `Rename it to \`${toSnake(t.name)}\` (types are singular, lowercase nouns).`,
        });
      }
      for (const r of t.relations.values()) {
        if (!SNAKE_CASE.test(r.name)) {
          report({
            type: t.name,
            relation: r.name,
            message: `Relation \`${r.name}\` on type \`${t.name}\` is not lowercase snake_case.`,
            hint: `Rename it to \`${toSnake(r.name)}\`.`,
          });
        }
      }
    }
  },
};

function toSnake(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[-\s.]+/g, "_")
    .replace(/_+/g, "_")
    .toLowerCase();
}
