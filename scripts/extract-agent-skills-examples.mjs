#!/usr/bin/env node
// Extracts the `dsl.openfga` examples from openfga/agent-skills reference files into
// test fixtures. Usage:
//   node scripts/extract-agent-skills-examples.mjs <agent-skills-checkout> <commit> <out-dir>
// Snippets without a `model` header get `model / schema 1.1` prepended, and `type user`
// is added when a snippet uses `user` without defining it. Snippets that still do not
// validate (fragments that reference undefined types) are skipped.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { validator } from "@openfga/syntax-transformer";

const [root, commit, outDir] = process.argv.slice(2);
if (!root || !commit || !outDir) {
  console.error("usage: extract-agent-skills-examples.mjs <agent-skills-checkout> <commit> <out-dir>");
  process.exit(2);
}
const refDir = path.join(root, "skills/openfga/references");
const PREFIXES = ["core-", "relation-", "design-", "roles-", "optimize-"];

function classify(label, body) {
  if (/incorrect|wrong|avoid|anti-pattern|more verbose/i.test(label)) return "incorrect";
  if (/#.*(incorrect|wrong|don't|too permissive|too broad)/i.test(body)) return "incorrect";
  if (/correct|more succinct/i.test(label)) return "correct";
  return "unlabeled";
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const manifest = [];
let skipped = 0;
for (const file of readdirSync(refDir).sort()) {
  if (!PREFIXES.some((p) => file.startsWith(p)) || !file.endsWith(".md")) continue;
  const lines = readFileSync(path.join(refDir, file), "utf8").split("\n");
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "```dsl.openfga") continue;
    const start = i + 1;
    let end = start;
    while (end < lines.length && lines[end].trim() !== "```") end++;
    const body = lines.slice(start, end).join("\n");
    let j = i - 1;
    while (j >= 0 && lines[j].trim() === "") j--;
    const label = j >= 0 ? lines[j].trim() : "";
    i = end;
    n++;

    let dsl = body;
    if (!/^\s*(model|module)\b/m.test(dsl)) dsl = `model\n  schema 1.1\n\n${dsl}`;
    if (/\[\s*user\b|\buser:\*/.test(dsl) && !/^\s*type\s+user\s*$/m.test(dsl)) {
      dsl = dsl.replace(/(schema 1\.1\n)/, "$1\ntype user\n");
    }
    try {
      validator.validateDSL(dsl);
    } catch {
      skipped++;
      continue;
    }
    const kind = classify(label, body);
    const name = `${file.replace(/\.md$/, "")}--${n}.fga`;
    const header = [
      `# Extracted from openfga/agent-skills (Apache-2.0), commit ${commit}`,
      `# skills/openfga/references/${file}, example ${n} (${kind})`,
      `# See LICENSE in this directory.`,
      "",
    ].join("\n");
    writeFileSync(path.join(outDir, name), `${header}${dsl.trimEnd()}\n`);
    manifest.push({ fixture: name, source: `skills/openfga/references/${file}`, example: n, label, kind });
  }
}
writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify({ repository: "https://github.com/openfga/agent-skills", commit, examples: manifest }, null, 2) + "\n");
console.log(`extracted ${manifest.length} examples, skipped ${skipped} fragments that do not validate`);
