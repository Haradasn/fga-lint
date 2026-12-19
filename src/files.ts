import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { transformer } from "@openfga/syntax-transformer";
import { checkRuleSettings, ConfigError, isModuleFile, lintDSL, lintModFile, type LintOptions, type LintResult } from "./linter.js";
import type { RuleSettings } from "./types.js";

export const CONFIG_FILE = ".fgalintrc.json";

/** Reads `{ "rules": { "<id>": "off|info|warn|error" } }` from a config file. */
export function loadConfig(file: string): RuleSettings {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new ConfigError(`Cannot read config ${file}: ${(e as Error).message}`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ConfigError(`Config ${file} must be a JSON object.`);
  }
  const rules = (raw as { rules?: unknown }).rules ?? {};
  if (typeof rules !== "object" || rules === null || Array.isArray(rules)) {
    throw new ConfigError(`"rules" in ${file} must be an object.`);
  }
  return checkRuleSettings(rules as Record<string, unknown>);
}

/** Returns `<dir>/.fgalintrc.json` if it exists. */
export function findConfig(dir: string): string | undefined {
  const candidate = path.join(dir, CONFIG_FILE);
  return existsSync(candidate) ? candidate : undefined;
}

/**
 * Expands directories: a directory with an `fga.mod` lints that manifest, otherwise
 * every `*.fga` file directly inside it.
 */
export function expandPaths(paths: string[]): string[] {
  const out: string[] = [];
  for (const p of paths) {
    if (existsSync(p) && statSync(p).isDirectory()) {
      const mod = path.join(p, "fga.mod");
      if (existsSync(mod)) {
        out.push(mod);
      } else {
        out.push(
          ...readdirSync(p)
            .filter((f) => f.endsWith(".fga"))
            .sort()
            .map((f) => path.join(p, f)),
        );
      }
    } else {
      out.push(p);
    }
  }
  return out;
}

function isModManifest(p: string): boolean {
  return path.basename(p) === "fga.mod";
}

function modEntries(modPath: string): string[] {
  try {
    const mod = transformer.transformModFileToJSON(readFileSync(modPath, "utf8"));
    return mod.contents.value.map((c) => path.resolve(path.dirname(modPath), c.value));
  } catch {
    return [];
  }
}

function lintManifest(modPath: string, options: LintOptions): LintResult {
  const dir = path.dirname(modPath);
  return lintModFile(
    readFileSync(modPath, "utf8"),
    (rel) => {
      const name = path.join(dir, rel);
      return { name, contents: readFileSync(name, "utf8") };
    },
    { ...options, file: modPath },
  );
}

/** Lints `.fga` files, `fga.mod` manifests and directories. */
export function lintPaths(paths: string[], options: LintOptions = {}): LintResult[] {
  const files = expandPaths(paths);
  const results: LintResult[] = [];
  const covered = new Set<string>(); // module files already linted through a manifest
  const lintedManifests = new Set<string>();

  const runManifest = (modPath: string) => {
    const abs = path.resolve(modPath);
    if (lintedManifests.has(abs)) return;
    lintedManifests.add(abs);
    for (const e of modEntries(modPath)) covered.add(e);
    results.push(lintManifest(modPath, options));
  };

  for (const f of files.filter(isModManifest)) runManifest(f);

  for (const f of files.filter((p) => !isModManifest(p))) {
    if (covered.has(path.resolve(f))) continue;
    let text: string;
    try {
      text = readFileSync(f, "utf8");
    } catch (e) {
      results.push({
        file: f,
        findings: [{ ruleId: "invalid-model", severity: "error", file: f, message: `Cannot read file: ${(e as Error).message}` }],
      });
      continue;
    }
    if (isModuleFile(text)) {
      const sibling = path.join(path.dirname(f), "fga.mod");
      if (existsSync(sibling) && modEntries(sibling).includes(path.resolve(f))) {
        runManifest(sibling);
        continue;
      }
    }
    results.push(lintDSL(text, { ...options, file: f }));
  }
  return results;
}
