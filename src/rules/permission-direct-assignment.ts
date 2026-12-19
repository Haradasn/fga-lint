import { isPermissionName } from "../model.js";
import type { Rule } from "../types.js";

export const permissionDirectAssignment: Rule = {
  id: "permission-direct-assignment",
  defaultSeverity: "warn",
  description:
    "`can_*` permissions should not be directly assignable to concrete types like `[user]`; assign a named role and reference it.",
  sources: ["design-permissions.md"],
  check({ model, report }) {
    for (const r of model.allRelations()) {
      if (!isPermissionName(r.name)) continue;
      // Wildcards (`[user:*]`) are the documented boolean-flag / role-definition pattern
      // (relation-wildcards-as-booleans.md, roles-assignments.md) and usersets
      // (`[role#assignee]`) are the documented custom-roles pattern (roles-static-combo.md),
      // so only plain object types are reported.
      const plain = r.directTypes.filter((d) => !d.wildcard && !d.relation).map((d) => d.type);
      if (plain.length === 0) continue;
      const role = suggestRole(r.name);
      const types = plain.join(", ");
      const hint = model.relation(r.owner, role)
        ? `Assign [${types}] to the existing role \`${role}\` instead and drop the type restriction from \`${r.name}\`.`
        : `Move the direct assignment to a role (e.g. \`define ${role}: [${types}]\`) and reference it: \`define ${r.name}: ${role} or ...\`.`;
      report({
        type: r.owner,
        relation: r.name,
        message: `Permission \`${r.name}\` on type \`${r.owner}\` is directly assignable to [${types}].`,
        hint,
      });
    }
  },
};

const ROLE_FOR_VERB: Record<string, string> = {
  view: "viewer",
  read: "reader",
  edit: "editor",
  write: "writer",
  delete: "owner",
  manage: "manager",
  share: "owner",
  comment: "commenter",
  create: "creator",
  approve: "approver",
  publish: "publisher",
  admin: "admin",
};

/** `can_view` -> `viewer`, `can_create_space` -> `space_creator`, `can_frobnicate` -> `frobnicate_role`. */
export function suggestRole(permission: string): string {
  const [verb = "", ...rest] = permission.slice("can_".length).split("_");
  const role = ROLE_FOR_VERB[verb];
  if (!role) return `${permission.slice("can_".length)}_role`;
  return [...rest, role].join("_");
}
