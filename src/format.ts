import type { LintResult } from "./linter.js";
import type { Finding, Severity } from "./types.js";

export interface Summary {
  errors: number;
  warnings: number;
  infos: number;
  files: number;
}

export function summarize(results: LintResult[]): Summary {
  const all = results.flatMap((r) => r.findings);
  return {
    errors: all.filter((f) => f.severity === "error").length,
    warnings: all.filter((f) => f.severity === "warn").length,
    infos: all.filter((f) => f.severity === "info").length,
    files: results.length,
  };
}

const COLORS: Record<Severity, string> = { error: "\x1b[31m", warn: "\x1b[33m", info: "\x1b[36m" };
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

/** ESLint-style "stylish" output. */
export function formatText(results: LintResult[], opts: { color?: boolean } = {}): string {
  const c = (code: string, s: string) => (opts.color ? `${code}${s}${RESET}` : s);
  const lines: string[] = [];
  const byFile = new Map<string, Finding[]>();
  for (const f of results.flatMap((r) => r.findings)) {
    const list = byFile.get(f.file) ?? [];
    list.push(f);
    byFile.set(f.file, list);
  }
  for (const [file, findings] of byFile) {
    lines.push(file);
    for (const f of findings) {
      const loc = f.line ? `${f.line}:${f.column ?? 1}` : "-";
      lines.push(`  ${loc.padEnd(7)} ${c(COLORS[f.severity], f.severity.padEnd(5))}  ${f.message}  ${c(DIM, f.ruleId)}`);
      if (f.hint) lines.push(`  ${" ".repeat(7)} ${" ".repeat(5)}  ${c(DIM, `→ ${f.hint}`)}`);
    }
    lines.push("");
  }
  const s = summarize(results);
  const total = s.errors + s.warnings + s.infos;
  if (total === 0) {
    lines.push(`✔ No problems found in ${s.files} model${s.files === 1 ? "" : "s"}.`);
  } else {
    const text = `✖ ${total} problem${total === 1 ? "" : "s"} (${s.errors} error${s.errors === 1 ? "" : "s"}, ${s.warnings} warning${s.warnings === 1 ? "" : "s"}, ${s.infos} info)`;
    lines.push(s.errors > 0 ? c(COLORS.error, text) : text);
  }
  return lines.join("\n") + "\n";
}

export function formatJSON(results: LintResult[]): string {
  return JSON.stringify({ results, summary: summarize(results) }, null, 2) + "\n";
}
