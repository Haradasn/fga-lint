import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { rules } from "../src/index.js";
import { fixturesDir, lintFixture } from "./helpers.js";

describe.each(rules.map((r) => [r.id, r] as const))("rule %s", (id, rule) => {
  it("has metadata", () => {
    expect(rule.description.length).toBeGreaterThan(10);
    expect(rule.sources.length).toBeGreaterThan(0);
    for (const s of rule.sources) expect(s).toMatch(/^[a-z-]+\.md$/);
  });

  it("has pass and fail fixtures", () => {
    expect(existsSync(path.join(fixturesDir, "rules", id, "pass.fga"))).toBe(true);
    expect(existsSync(path.join(fixturesDir, "rules", id, "fail.fga"))).toBe(true);
  });

  it("reports nothing on pass.fga", () => {
    expect(lintFixture(`rules/${id}/pass.fga`)).toEqual([]);
  });

  it("reports on fail.fga with location and hint", () => {
    const findings = lintFixture(`rules/${id}/fail.fga`).filter((f) => f.ruleId === id);
    expect(findings.length).toBeGreaterThan(0);
    for (const f of findings) {
      expect(f.severity).toBe(rule.defaultSeverity);
      expect(f.line).toBeGreaterThan(0);
      expect(f.hint).toBeTruthy();
    }
  });

  it("can be turned off", () => {
    const findings = lintFixture(`rules/${id}/fail.fga`, { [id]: "off" });
    expect(findings.filter((f) => f.ruleId === id)).toEqual([]);
  });
});

describe("rule details", () => {
  const messages = (rel: string, id: string) =>
    lintFixture(rel)
      .filter((f) => f.ruleId === id)
      .map((f) => `${f.line}: ${f.message}`);

  it("tupleset-missing-relation names the type that lacks the relation", () => {
    expect(messages("rules/tupleset-missing-relation/fail.fga", "tupleset-missing-relation")).toEqual([
      "13: `viewer from parent` in `folder#viewer`: `drive` is allowed on `parent` but does not define `viewer`.",
    ]);
  });

  it("redundant-union-member reports transitive inclusion and nested duplicates", () => {
    expect(messages("rules/redundant-union-member/fail.fga", "redundant-union-member")).toEqual([
      "11: `editor` in `document#can_view` is redundant: `viewer` already includes it.",
      "11: `owner` in `document#can_view` is redundant: `viewer` already includes it.",
      "13: `commenter` is listed more than once in `document#can_comment`.",
    ]);
  });

  it("prefer-concentric-permissions suggests the concentric form", () => {
    const [f] = lintFixture("rules/prefer-concentric-permissions/fail.fga");
    expect(f?.hint).toBe("Make the permissions concentric: `define can_view: viewer or can_edit`.");
  });

  it("naming-convention suggests snake_case names", () => {
    const hints = lintFixture("rules/naming-convention/fail.fga").map((f) => f.hint);
    expect(hints).toEqual([
      "Rename it to `document` (types are singular, lowercase nouns).",
      "Rename it to `parent_folder`.",
    ]);
  });

  it("wildcard-on-write-relation ignores read relations and boolean flags", () => {
    expect(messages("rules/wildcard-on-write-relation/fail.fga", "wildcard-on-write-relation")).toHaveLength(1);
  });
});
