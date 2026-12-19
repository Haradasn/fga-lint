import type { Rule } from "../types.js";
import { createPermissionOnParent } from "./create-permission-on-parent.js";
import { namingConvention } from "./naming-convention.js";
import { noRelationsOnUserType } from "./no-relations-on-user-type.js";
import { noUnusedRelation } from "./no-unused-relation.js";
import { permissionDirectAssignment } from "./permission-direct-assignment.js";
import { preferConcentricPermissions } from "./prefer-concentric-permissions.js";
import { preferSingleParentRelation } from "./prefer-single-parent-relation.js";
import { redundantUnionMember } from "./redundant-union-member.js";
import { tuplesetMissingRelation } from "./tupleset-missing-relation.js";
import { unusedType } from "./unused-type.js";
import { wildcardOnWriteRelation } from "./wildcard-on-write-relation.js";

export const rules: readonly Rule[] = [
  tuplesetMissingRelation,
  permissionDirectAssignment,
  wildcardOnWriteRelation,
  redundantUnionMember,
  noUnusedRelation,
  unusedType,
  noRelationsOnUserType,
  namingConvention,
  preferConcentricPermissions,
  preferSingleParentRelation,
  createPermissionOnParent,
];

export const ruleMap: ReadonlyMap<string, Rule> = new Map(rules.map((r) => [r.id, r]));
