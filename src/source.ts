/**
 * A light, line-based scan of DSL text. The syntax transformer does not expose
 * line numbers for relations, so we find `type`, `extend type`, `define` and
 * `condition` lines ourselves. The text has already been validated by the real
 * parser, so a simple scan is sufficient.
 */

export interface Position {
  /** 1-based line number. */
  line: number;
  /** 1-based column number. */
  column: number;
}

const TYPE_RE = /^(\s*)(?:extend\s+)?type\s+([^\s#]+)/;
const DEFINE_RE = /^(\s*)define\s+([^\s:#]+)\s*:/;
const CONDITION_RE = /^(\s*)condition\s+([^\s(#]+)\s*\(/;
const DISABLE_RE = /#\s*fga-lint-disable-(next-line|line)\b([^#]*)/;

interface Suppression {
  /** Rule ids, or undefined for "all rules". */
  rules?: Set<string>;
}

export class SourceIndex {
  private readonly typeLines = new Map<string, Position>();
  private readonly relationLines = new Map<string, Position>();
  private readonly conditionLines = new Map<string, Position>();
  private readonly suppressions = new Map<number, Suppression[]>();

  constructor(readonly text: string) {
    const lines = text.split(/\r?\n/);
    let currentType: string | undefined;
    lines.forEach((raw, i) => {
      const lineNo = i + 1;
      let m: RegExpExecArray | null;
      if ((m = TYPE_RE.exec(raw))) {
        currentType = m[2]!;
        if (!this.typeLines.has(currentType)) {
          this.typeLines.set(currentType, { line: lineNo, column: raw.indexOf(currentType, m[1]!.length) + 1 });
        }
      } else if ((m = CONDITION_RE.exec(raw))) {
        currentType = undefined;
        this.conditionLines.set(m[2]!, { line: lineNo, column: m[1]!.length + 1 });
      } else if ((m = DEFINE_RE.exec(raw)) && currentType) {
        const col = raw.indexOf(m[2]!, m[1]!.length + "define".length) + 1;
        this.relationLines.set(`${currentType}#${m[2]!}`, { line: lineNo, column: col });
      }

      const d = DISABLE_RE.exec(raw);
      if (d) {
        const target = d[1] === "next-line" ? lineNo + 1 : lineNo;
        const ids = d[2]!
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const list = this.suppressions.get(target) ?? [];
        list.push({ rules: ids.length ? new Set(ids) : undefined });
        this.suppressions.set(target, list);
      }
    });
  }

  typePosition(type: string): Position | undefined {
    return this.typeLines.get(type);
  }

  relationPosition(type: string, relation: string): Position | undefined {
    return this.relationLines.get(`${type}#${relation}`);
  }

  conditionPosition(name: string): Position | undefined {
    return this.conditionLines.get(name);
  }

  isSuppressed(line: number | undefined, ruleId: string): boolean {
    if (line === undefined) return false;
    return (this.suppressions.get(line) ?? []).some((s) => !s.rules || s.rules.has(ruleId));
  }
}
