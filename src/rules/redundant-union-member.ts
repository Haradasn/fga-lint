import { leafSignature, unionOperands } from "../model.js";
import type { Rule } from "../types.js";
import { unionClosure } from "./closure.js";

export const redundantUnionMember: Rule = {
  id: "redundant-union-member",
  defaultSeverity: "warn",
  description:
    "A union member that is listed twice, or already included by another member (e.g. `viewer or editor` when `viewer` includes `editor`), is redundant.",
  sources: ["relation-concentric.md", "design-permissions.md"],
  check({ model, report }) {
    for (const r of model.allRelations()) {
      const ops = unionOperands(r.rewrite)
        .map((op) => ({ op, sig: leafSignature(op) }))
        .filter((x): x is { op: typeof x.op; sig: string } => !!x.sig && x.sig !== "[direct]");
      if (ops.length < 2) continue;
      const redundant = new Set<number>();
      ops.forEach((cur, i) => {
        const dupOf = ops.findIndex((o, j) => j < i && o.sig === cur.sig);
        if (dupOf >= 0) {
          redundant.add(i);
          report({
            type: r.owner,
            relation: r.name,
            message: `\`${cur.sig}\` is listed more than once in \`${r.owner}#${r.name}\`.`,
            hint: `Remove the duplicate \`${cur.sig}\`.`,
          });
          return;
        }
        const coveredBy = ops.find(
          (o, j) =>
            j !== i &&
            !redundant.has(j) &&
            o.sig !== cur.sig &&
            o.op.computedUserset !== undefined &&
            unionClosure(model, r.owner, o.sig).has(cur.sig),
        );
        if (coveredBy) {
          redundant.add(i);
          report({
            type: r.owner,
            relation: r.name,
            message: `\`${cur.sig}\` in \`${r.owner}#${r.name}\` is redundant: \`${coveredBy.sig}\` already includes it.`,
            hint: `Remove \`${cur.sig}\` from \`${r.name}\`.`,
          });
        }
      });
    }
  },
};
