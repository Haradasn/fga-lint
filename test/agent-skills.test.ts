import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fixturesDir, lintFixture } from "./helpers.js";

interface Example {
  fixture: string;
  source: string;
  kind: "correct" | "incorrect" | "unlabeled";
}

const manifest = JSON.parse(readFileSync(path.join(fixturesDir, "agent-skills", "manifest.json"), "utf8")) as {
  examples: Example[];
};

/**
 * Every finding fga-lint reports on the extracted openfga/agent-skills examples.
 * Anything not listed here must be clean, so a new false positive fails the test.
 */
const EXPECTED: Record<string, string[]> = {
  // "Incorrect (create on the leaf object)"
  "design-create-on-parent--1.fga": ["create-permission-on-parent"],
  // Naming examples that deliberately list wrong names and bare `type` lines.
  "design-naming--1.fga": [
    "unused-type",
    "unused-type",
    "unused-type",
    "unused-type",
    "unused-type",
    "unused-type",
    "naming-convention",
    "unused-type",
    "unused-type",
    "naming-convention",
    "unused-type",
  ],
  // "Multi-tenant isolation": `viewer` is a computed relation checked directly by the app.
  "design-organization--5.fga": ["no-unused-relation"],
  // "Incorrect usage (avoid)": `define editor: [user:*]`
  "relation-wildcards--2.fga": ["wildcard-on-write-relation"],
};

describe("openfga/agent-skills reference examples", () => {
  it("extracted a meaningful number of examples", () => {
    expect(manifest.examples.length).toBeGreaterThanOrEqual(30);
    expect(manifest.examples.filter((e) => e.kind === "correct").length).toBeGreaterThanOrEqual(8);
  });

  it.each(manifest.examples.map((e) => [e.fixture, e] as const))("%s", (fixture, example) => {
    const findings = lintFixture(`agent-skills/${fixture}`);
    expect(findings.map((f) => f.ruleId)).toEqual(EXPECTED[fixture] ?? []);
    if (example.kind !== "incorrect") {
      expect(findings.filter((f) => f.severity === "error")).toEqual([]);
    }
    if (example.kind === "correct") {
      expect(findings).toEqual([]);
    }
  });
});
