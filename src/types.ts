import type { ModelIndex } from "./model.js";

export type Severity = "error" | "warn" | "info";
export type SeveritySetting = Severity | "off";

export interface Finding {
  ruleId: string;
  severity: Severity;
  message: string;
  /** How to fix it. fga-lint does not autofix. */
  hint?: string;
  file: string;
  /** 1-based. */
  line?: number;
  /** 1-based. */
  column?: number;
  type?: string;
  relation?: string;
}

/** What a rule reports; location and severity are filled in by the linter. */
export interface RuleReport {
  message: string;
  hint?: string;
  type?: string;
  relation?: string;
}

export interface RuleContext {
  model: ModelIndex;
  report(r: RuleReport): void;
}

export interface Rule {
  id: string;
  defaultSeverity: Severity;
  /** One-line description for docs and `--list-rules`. */
  description: string;
  /** Reference file in openfga/agent-skills (skills/openfga/references/...) this rule is based on. */
  sources: string[];
  check(ctx: RuleContext): void;
}

export type RuleSettings = Record<string, SeveritySetting>;
