import { transformer, validator } from "@openfga/syntax-transformer";
import { type AuthorizationModel, ModelIndex } from "./model.js";
import { ruleMap, rules } from "./rules/index.js";
import { SourceIndex } from "./source.js";
import type { Finding, RuleSettings, Severity, SeveritySetting } from "./types.js";

/** Pseudo rule id for models that do not parse or validate. Cannot be disabled. */
export const INVALID_MODEL = "invalid-model";

export interface LintOptions {
  /** Per-rule severity overrides, e.g. `{ "naming-convention": "off" }`. */
  rules?: RuleSettings;
}

export interface LintResult {
  /** The file that was linted (the `.fga` file or the `fga.mod` manifest). */
  file: string;
  findings: Finding[];
}

export interface ModuleFile {
  /** Path used in reports. */
  name: string;
  contents: string;
}

const SEVERITIES: readonly SeveritySetting[] = ["off", "info", "warn", "error"];

export class ConfigError extends Error {}

/** Validates rule settings and returns them; throws ConfigError on unknown ids or severities. */
export function checkRuleSettings(settings: Record<string, unknown>): RuleSettings {
  const out: RuleSettings = {};
  for (const [id, value] of Object.entries(settings)) {
    if (!ruleMap.has(id)) throw new ConfigError(`Unknown rule "${id}". Run \`fga-lint --list-rules\` to see rule ids.`);
    if (typeof value !== "string" || !SEVERITIES.includes(value as SeveritySetting)) {
      throw new ConfigError(`Invalid severity "${String(value)}" for rule "${id}" (expected off, info, warn or error).`);
    }
    out[id] = value as SeveritySetting;
  }
  return out;
}

/** True when the DSL text is a module file (`module <name>`) rather than a single-file model. */
export function isModuleFile(text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (t === "" || t.startsWith("#")) continue;
    return /^module\s/.test(t);
  }
  return false;
}

/** Lints a single-file model (`model` / `schema 1.1`). Module files are linted as a one-file modular model. */
export function lintDSL(text: string, options: LintOptions & { file?: string } = {}): LintResult {
  const file = options.file ?? "model.fga";
  if (isModuleFile(text)) {
    return lintModules([{ name: file, contents: text }], { ...options, file });
  }
  try {
    validator.validateDSL(text);
  } catch (e) {
    return { file, findings: errorsToFindings(e, file) };
  }
  const model = transformer.transformDSLToJSONObject(text) as unknown as AuthorizationModel;
  const sources = new Map([[file, new SourceIndex(text)]]);
  return { file, findings: runRules(model, sources, file, options.rules) };
}

/** Lints a modular model made of module files (the `contents` of an `fga.mod`). */
export function lintModules(
  files: ModuleFile[],
  options: LintOptions & { file?: string; schemaVersion?: string } = {},
): LintResult {
  const file = options.file ?? files[0]?.name ?? "fga.mod";
  let model: AuthorizationModel;
  try {
    model = transformer.transformModuleFilesToModel(files, options.schemaVersion ?? "1.2") as unknown as AuthorizationModel;
  } catch (e) {
    return { file, findings: errorsToFindings(e, file) };
  }
  const sources = new Map(files.map((f) => [f.name, new SourceIndex(f.contents)]));
  return { file, findings: runRules(model, sources, file, options.rules) };
}

/**
 * Lints an `fga.mod` manifest. `readModule` resolves a path listed in `contents`
 * (relative to the manifest) to `{ name, contents }`, or throws if it cannot be read.
 */
export function lintModFile(
  modText: string,
  readModule: (relativePath: string) => ModuleFile,
  options: LintOptions & { file?: string } = {},
): LintResult {
  const file = options.file ?? "fga.mod";
  let mod: ReturnType<typeof transformer.transformModFileToJSON>;
  try {
    mod = transformer.transformModFileToJSON(modText);
  } catch (e) {
    return { file, findings: errorsToFindings(e, file) };
  }
  const modules: ModuleFile[] = [];
  const findings: Finding[] = [];
  for (const entry of mod.contents.value) {
    try {
      modules.push(readModule(entry.value));
    } catch (e) {
      findings.push({
        ruleId: INVALID_MODEL,
        severity: "error",
        file,
        line: entry.line.start + 1,
        column: entry.column.start + 1,
        message: `Cannot read module file \`${entry.value}\`: ${(e as Error).message}`,
      });
    }
  }
  if (findings.length > 0) return { file, findings };
  return lintModules(modules, { ...options, file, schemaVersion: mod.schema.value });
}

function runRules(
  model: AuthorizationModel,
  sources: Map<string, SourceIndex>,
  defaultFile: string,
  settings: RuleSettings = {},
): Finding[] {
  const index = new ModelIndex(model);
  const findings: Finding[] = [];
  for (const rule of rules) {
    const setting = settings[rule.id] ?? rule.defaultSeverity;
    if (setting === "off") continue;
    const severity: Severity = setting;
    rule.check({
      model: index,
      report(r) {
        const relInfo = r.type && r.relation ? index.relation(r.type, r.relation) : undefined;
        const typeInfo = r.type ? index.types.get(r.type) : undefined;
        const file = relInfo?.file ?? typeInfo?.file ?? defaultFile;
        const src = sources.get(file) ?? (sources.size === 1 ? [...sources.values()][0] : undefined);
        const pos =
          (r.type && r.relation ? src?.relationPosition(r.type, r.relation) : undefined) ??
          (r.type ? src?.typePosition(r.type) : undefined);
        if (src?.isSuppressed(pos?.line, rule.id)) return;
        findings.push({
          ruleId: rule.id,
          severity,
          message: r.message,
          hint: r.hint,
          file,
          line: pos?.line,
          column: pos?.column,
          type: r.type,
          relation: r.relation,
        });
      },
    });
  }
  return sortFindings(findings);
}

interface ErrorLike {
  msg?: string;
  message?: string;
  file?: string;
  line?: { start: number };
  column?: { start: number };
}

function errorsToFindings(e: unknown, file: string): Finding[] {
  const errs = (e as { errors?: ErrorLike[] }).errors;
  const list: ErrorLike[] = Array.isArray(errs) && errs.length > 0 ? errs : [e as ErrorLike];
  return sortFindings(
    list.map((err) => ({
      ruleId: INVALID_MODEL,
      severity: "error" as const,
      file: err.file ?? file,
      line: err.line ? err.line.start + 1 : undefined,
      column: err.column ? err.column.start + 1 : undefined,
      message: (err.msg ?? err.message ?? String(err)).trim(),
      hint: "Fix the model first; `fga model validate` reports the same problems.",
    })),
  );
}

function sortFindings(findings: Finding[]): Finding[] {
  return findings.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      (a.line ?? 0) - (b.line ?? 0) ||
      (a.column ?? 0) - (b.column ?? 0) ||
      a.ruleId.localeCompare(b.ruleId),
  );
}
