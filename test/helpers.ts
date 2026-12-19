import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lintDSL } from "../src/index.js";

export const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

export function lintFixture(rel: string, rules?: Record<string, "off" | "info" | "warn" | "error">) {
  const file = path.join(fixturesDir, rel);
  return lintDSL(readFileSync(file, "utf8"), { file: rel, rules }).findings;
}
