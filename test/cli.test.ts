import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { main } from "../src/cli.js";
import { lintDSL, lintPaths, rules } from "../src/index.js";
import { fixturesDir, lintFixture } from "./helpers.js";

function run(...args: string[]) {
  let stdout = "";
  let stderr = "";
  const code = main(["--no-config", ...args], { write: (s: string) => (stdout += s) }, { write: (s: string) => (stderr += s) });
  return { code, stdout, stderr };
}

const fx = (rel: string) => path.join(fixturesDir, rel);

describe("cli", () => {
  it("exits 0 and reports no problems on a clean model", () => {
    const r = run(fx("rules/tupleset-missing-relation/pass.fga"));
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("No problems found");
  });

  it("exits 1 when an error-level finding is reported", () => {
    const r = run(fx("rules/tupleset-missing-relation/fail.fga"));
    expect(r.code).toBe(1);
    expect(r.stdout).toMatch(/13:12\s+error\s+`viewer from parent`/);
    expect(r.stdout).toContain("tupleset-missing-relation");
  });

  it("exits 0 when only warnings are reported", () => {
    expect(run(fx("rules/unused-type/fail.fga")).code).toBe(0);
  });

  it("supports --max-warnings", () => {
    expect(run("--max-warnings", "0", fx("rules/unused-type/fail.fga")).code).toBe(1);
    expect(run("--max-warnings", "1", fx("rules/unused-type/fail.fga")).code).toBe(0);
  });

  it("supports --rule overrides", () => {
    expect(run("--rule", "tupleset-missing-relation=warn", fx("rules/tupleset-missing-relation/fail.fga")).code).toBe(0);
    const r = run("-r", "unused-type=error", fx("rules/unused-type/fail.fga"));
    expect(r.code).toBe(1);
    expect(r.stdout).toMatch(/error\s+Type `legacy_group`/);
  });

  it("rejects unknown rules and severities with exit code 2", () => {
    expect(run("--rule", "nope=off", fx("rules/unused-type/fail.fga")).code).toBe(2);
    expect(run("--rule", "unused-type=loud", fx("rules/unused-type/fail.fga")).stderr).toContain("Invalid severity");
    expect(run().code).toBe(2);
    expect(run("--format", "xml", fx("rules/unused-type/fail.fga")).code).toBe(2);
  });

  it("prints JSON", () => {
    const r = run("--format", "json", fx("rules/unused-type/fail.fga"));
    const json = JSON.parse(r.stdout);
    expect(json.summary).toEqual({ errors: 0, warnings: 1, infos: 0, files: 1 });
    expect(json.results[0].findings[0]).toMatchObject({
      ruleId: "unused-type",
      severity: "warn",
      line: 6,
      column: 6,
      type: "legacy_group",
    });
  });

  it("reads a config file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "fga-lint-"));
    const config = path.join(dir, ".fgalintrc.json");
    writeFileSync(config, JSON.stringify({ rules: { "unused-type": "off" } }));
    const r = run("--config", config, fx("rules/unused-type/fail.fga"));
    expect(r.stdout).toContain("No problems found");
    writeFileSync(config, JSON.stringify({ rules: { "not-a-rule": "off" } }));
    expect(run("--config", config, fx("rules/unused-type/fail.fga")).code).toBe(2);
  });

  it("lists rules", () => {
    const r = run("--list-rules");
    for (const rule of rules) expect(r.stdout).toContain(rule.id);
  });

  it("reports invalid models as invalid-model errors", () => {
    const res = lintDSL("model\n  schema 1.1\ntype user\ntype doc\n  relations\n    define viewer: [usr]\n");
    expect(res.findings).toHaveLength(1);
    expect(res.findings[0]).toMatchObject({ ruleId: "invalid-model", severity: "error", line: 6 });
  });
});

describe("modular models", () => {
  it("lints an fga.mod and attributes findings to the module file", () => {
    const [result, ...rest] = lintPaths([fx("modular/fga.mod")]);
    expect(rest).toEqual([]);
    expect(result!.findings).toHaveLength(1);
    expect(result!.findings[0]).toMatchObject({
      ruleId: "permission-direct-assignment",
      file: fx("modular/wiki.fga"),
      line: 5,
      type: "organization",
      relation: "can_create_space",
    });
  });

  it("lints a directory containing fga.mod, and module files through their fga.mod", () => {
    const viaDir = lintPaths([fx("modular")]);
    const viaModules = lintPaths([fx("modular/core.fga"), fx("modular/wiki.fga")]);
    expect(viaDir).toHaveLength(1);
    expect(viaModules).toEqual(viaDir);
  });

  it("reports unreadable module files", () => {
    const [result] = lintPaths([fx("modular-broken/fga.mod")]);
    expect(result!.findings).toHaveLength(1);
    expect(result!.findings[0]).toMatchObject({ ruleId: "invalid-model", line: 4 });
  });
});

describe("suppression comments", () => {
  it("honours fga-lint-disable-next-line and fga-lint-disable-line", () => {
    const findings = lintFixture("suppress/model.fga");
    // line 12 only disables naming-convention, so the permission finding remains
    expect(findings.map((f) => `${f.line}:${f.ruleId}`)).toEqual(["12:permission-direct-assignment"]);
  });
});
