/**
 * Minimal typings for the OpenFGA JSON authorization model, as produced by
 * `@openfga/syntax-transformer`, plus a small index that the rules query.
 */

export interface ObjectRelation {
  object?: string;
  relation?: string;
}

export interface Userset {
  this?: Record<string, never> | object;
  computedUserset?: ObjectRelation;
  tupleToUserset?: { tupleset: ObjectRelation; computedUserset: ObjectRelation };
  union?: { child: Userset[] };
  intersection?: { child: Userset[] };
  difference?: { base: Userset; subtract: Userset };
}

export interface RelationReference {
  type: string;
  relation?: string;
  wildcard?: object;
  condition?: string;
}

export interface SourceInfo {
  file?: string;
}

export interface RelationMetadata {
  directly_related_user_types?: RelationReference[];
  module?: string;
  source_info?: SourceInfo;
}

export interface TypeDefinition {
  type: string;
  relations?: Record<string, Userset>;
  metadata?: {
    relations?: Record<string, RelationMetadata>;
    module?: string;
    source_info?: SourceInfo;
  } | null;
}

export interface AuthorizationModel {
  schema_version: string;
  type_definitions: TypeDefinition[];
  conditions?: Record<string, unknown>;
}

/** A direct type restriction such as `user`, `user:*` or `team#member`. */
export interface DirectType {
  type: string;
  relation?: string;
  wildcard: boolean;
  condition?: string;
}

export interface RelationInfo {
  name: string;
  /** Name of the type that defines this relation. */
  owner: string;
  rewrite: Userset;
  directTypes: DirectType[];
  /** File the relation was defined in (modular models, `extend type`). */
  file?: string;
}

export interface TypeInfo {
  name: string;
  relations: Map<string, RelationInfo>;
  file?: string;
}

/** A reference from one relation's rewrite to another relation. */
export type Reference =
  | { kind: "computed"; relation: string; inIntersection: boolean; inSubtract: boolean }
  | {
      kind: "ttu";
      tupleset: string;
      relation: string;
      inIntersection: boolean;
      inSubtract: boolean;
    };

export class ModelIndex {
  readonly types = new Map<string, TypeInfo>();

  constructor(readonly model: AuthorizationModel) {
    for (const td of model.type_definitions) {
      const typeFile = td.metadata?.source_info?.file;
      const info: TypeInfo = { name: td.type, relations: new Map(), file: typeFile };
      for (const [name, rewrite] of Object.entries(td.relations ?? {})) {
        const md = td.metadata?.relations?.[name];
        info.relations.set(name, {
          name,
          owner: td.type,
          rewrite,
          directTypes: (md?.directly_related_user_types ?? []).map((r) => ({
            type: r.type,
            relation: r.relation || undefined,
            wildcard: r.wildcard !== undefined && r.wildcard !== null,
            condition: r.condition || undefined,
          })),
          file: md?.source_info?.file ?? typeFile,
        });
      }
      this.types.set(td.type, info);
    }
  }

  relation(type: string, relation: string): RelationInfo | undefined {
    return this.types.get(type)?.relations.get(relation);
  }

  *allRelations(): Iterable<RelationInfo> {
    for (const t of this.types.values()) yield* t.relations.values();
  }

  /**
   * The object types a tupleset relation (the `parent` in `x from parent`) points to.
   * Only plain types are returned; usersets and wildcards are not valid on tuplesets.
   */
  tuplesetTargets(type: string, tupleset: string): string[] {
    const rel = this.relation(type, tupleset);
    if (!rel) return [];
    return unique(rel.directTypes.filter((d) => !d.relation && !d.wildcard).map((d) => d.type));
  }

  /**
   * Every relation that `rel` depends on, resolved to concrete `(type, relation)` pairs.
   * Includes same-type computed relations, the tupleset relation itself and the
   * computed relation on each tupleset target, and the relation of userset type
   * restrictions such as `[team#member]`.
   */
  dependencies(rel: RelationInfo): Array<{ type: string; relation: string; viaIntersection: boolean }> {
    const out: Array<{ type: string; relation: string; viaIntersection: boolean }> = [];
    for (const ref of references(rel.rewrite)) {
      if (ref.kind === "computed") {
        out.push({ type: rel.owner, relation: ref.relation, viaIntersection: ref.inIntersection });
      } else {
        out.push({ type: rel.owner, relation: ref.tupleset, viaIntersection: false });
        for (const target of this.tuplesetTargets(rel.owner, ref.tupleset)) {
          out.push({ type: target, relation: ref.relation, viaIntersection: ref.inIntersection });
        }
      }
    }
    for (const d of rel.directTypes) {
      if (d.relation) out.push({ type: d.type, relation: d.relation, viaIntersection: false });
    }
    return out;
  }
}

/** Walks a rewrite and yields every computed / tuple-to-userset reference in it. */
export function references(us: Userset, inIntersection = false, inSubtract = false): Reference[] {
  const out: Reference[] = [];
  if (us.computedUserset?.relation) {
    out.push({ kind: "computed", relation: us.computedUserset.relation, inIntersection, inSubtract });
  }
  if (us.tupleToUserset) {
    out.push({
      kind: "ttu",
      tupleset: us.tupleToUserset.tupleset.relation ?? "",
      relation: us.tupleToUserset.computedUserset.relation ?? "",
      inIntersection,
      inSubtract,
    });
  }
  for (const c of us.union?.child ?? []) out.push(...references(c, inIntersection, inSubtract));
  for (const c of us.intersection?.child ?? []) out.push(...references(c, true, inSubtract));
  if (us.difference) {
    out.push(...references(us.difference.base, inIntersection, inSubtract));
    out.push(...references(us.difference.subtract, inIntersection, true));
  }
  return out;
}

/**
 * The operands of a (possibly nested) top-level union. A relation without a union
 * at the top level is treated as a single operand.
 */
export function unionOperands(us: Userset): Userset[] {
  if (us.union) return us.union.child.flatMap(unionOperands);
  return [us];
}

/** A stable, human readable signature for a leaf userset, or undefined for composites. */
export function leafSignature(us: Userset): string | undefined {
  if (us.this !== undefined) return "[direct]";
  if (us.computedUserset?.relation) return us.computedUserset.relation;
  if (us.tupleToUserset) {
    return `${us.tupleToUserset.computedUserset.relation} from ${us.tupleToUserset.tupleset.relation}`;
  }
  return undefined;
}

export function unique<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

export function isPermissionName(name: string): boolean {
  return name.startsWith("can_");
}
