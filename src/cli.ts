import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { findConfig, loadConfig, lintPaths } from "./files.js";
import { formatJSON, formatText, summarize } from "./format.js";
import { checkRuleSettings, ConfigError } from "./linter.js";
import { rules } from "./rules/index.js";
import type { RuleSettings } from "./types.js";

const HELP = `Usage: fga-lint [options] <file|dir...>

Lints OpenFGA models (.fga files, fga.mod manifests, or directories).

Options:
  -f, --format <text|json>   Output format (default: text)
  -r, --rule <id>=<level>    Override a rule: off | info | warn | error (repeatable)
  -c, --config <file>        Config file (default: ./.fgalintrc.json if present)
      --no-config            Ignore ./.fgalintrc.json
      --max-warnings <n>     Exit with 1 if there are more than n warnings
      --list-rules           Print the available rules and exit
  -v, --version              Print the version and exit
  -h, --help                 Print this help and exit

Exit codes: 0 = no errors, 1 = errors (or too many warnings), 2 = usage/config error.
`;

export interface Output {
  write(chunk: string): unknown;
}

export function main(argv: string[], out: Output = process.stdout, err: Output = process.stderr): number {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        format: { type: "string", short: "f", default: "text" },
        rule: { type: "string", short: "r", multiple: true, default: [] },
        config: { type: "string", short: "c" },
        "no-config": { type: "boolean", default: false },
        "max-warnings": { type: "string" },
        "list-rules": { type: "boolean", default: false },
        version: { type: "boolean", short: "v", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (e) {
    err.write(`fga-lint: ${(e as Error).message}\n\n${HELP}`);
    return 2;
  }
  const { values, positionals } = parsed;

  if (values.help) {
    out.write(HELP);
    return 0;
  }
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    out.write(`${pkg.version}\n`);
    return 0;
  }
  if (values["list-rules"]) {
    for (const r of rules) out.write(`${r.id.padEnd(32)} ${r.defaultSeverity.padEnd(6)} ${r.description}\n`);
    return 0;
  }
  if (values.format !== "text" && values.format !== "json") {
    err.write(`fga-lint: unknown format "${values.format}" (expected text or json)\n`);
    return 2;
  }
  let maxWarnings: number | undefined;
  if (values["max-warnings"] !== undefined) {
    maxWarnings = Number(values["max-warnings"]);
    if (!Number.isInteger(maxWarnings) || maxWarnings < 0) {
      err.write(`fga-lint: --max-warnings expects a non-negative integer\n`);
      return 2;
    }
  }
  if (positionals.length === 0) {
    err.write(`fga-lint: no input files\n\n${HELP}`);
    return 2;
  }

  let settings: RuleSettings = {};
  try {
    const configFile = values.config ?? (values["no-config"] ? undefined : findConfig(process.cwd()));
    if (configFile) settings = loadConfig(configFile);
    const overrides: Record<string, string> = {};
    for (const r of values.rule ?? []) {
      const eq = r.indexOf("=");
      if (eq <= 0) throw new ConfigError(`--rule expects <id>=<level>, got "${r}"`);
      overrides[r.slice(0, eq).trim()] = r.slice(eq + 1).trim();
    }
    settings = { ...settings, ...checkRuleSettings(overrides) };
  } catch (e) {
    if (e instanceof ConfigError) {
      err.write(`fga-lint: ${e.message}\n`);
      return 2;
    }
    throw e;
  }

  const results = lintPaths(positionals, { rules: settings });
  const color = values.format === "text" && process.stdout.isTTY === true && !process.env.NO_COLOR && out === process.stdout;
  out.write(values.format === "json" ? formatJSON(results) : formatText(results, { color }));

  const s = summarize(results);
  if (s.errors > 0) return 1;
  if (maxWarnings !== undefined && s.warnings > maxWarnings) return 1;
  return 0;
}
