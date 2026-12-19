# fga-lint

A linter for [OpenFGA](https://openfga.dev) authorization models. It reads `.fga`
DSL files and modular models (`fga.mod`) and reports modeling problems that
`fga model validate` accepts but that go against the
[OpenFGA modeling best practices](https://openfga.dev/docs/best-practices/modeling-design-principles).

```text
$ fga-lint examples/issues.fga
examples/issues.fga
  6:12    warn   Relation `owns_document` on type `user` points at [document]; relations should be defined on the resource type.  no-relations-on-user-type
                 → Model it from the resource side, e.g. `type document` → `define owner: [user]`.
  21:12   info   `viewer` on type `folder` reads `viewer` through `parent_folder` and `drive`.  prefer-single-parent-relation
                 → Consider a single `define parent: [folder, drive]` and `viewer from parent`, so each chain names one source.
  27:12   error  `editor from parent` in `document#editor`: `drive` is allowed on `parent` but does not define `editor`.  tupleset-missing-relation
                 → Define `editor` on `drive`, or remove `drive` from the type restrictions of `document#parent`.
  27:12   warn   Relation `editor` on type `document` allows the public wildcard user:*; anyone could be granted write-like access with a single tuple.  wildcard-on-write-relation
                 → Remove the wildcard, or keep it only on read relations (e.g. `viewer: [user, user:*]`). For feature flags, intersect it with a role: `define can_x: flag and member`.
  30:12   warn   Permission `can_view` on type `document` is directly assignable to [user].  permission-direct-assignment
                 → Assign [user] to the existing role `viewer` instead and drop the type restriction from `can_view`.
  30:12   warn   `editor` in `document#can_view` is redundant: `viewer` already includes it.  redundant-union-member
                 → Remove `editor` from `can_view`.
  ...

✖ 10 problems (1 error, 7 warnings, 2 info)
```

## Why

`fga model validate` (and `@openfga/syntax-transformer`'s validator) tells you
whether a model is *valid*: it parses, every referenced type and relation exists,
and every relation has an entry point. It does not tell you whether the model is *well
designed*. For example, this model is valid:

```dsl.openfga
type folder
  relations
    define parent: [drive, folder]
    define viewer: [user] or viewer from parent   # `drive` has no `viewer`
```

but `viewer from parent` silently grants nothing when the parent is a `drive`.
fga-lint catches this and other issues described in the OpenFGA
[modeling guides](https://openfga.dev/docs/best-practices/modeling-design-principles)
and in the reference files of [openfga/agent-skills](https://github.com/openfga/agent-skills).

The idea of linting `.fga` files is tracked upstream in
[openfga/language#486 "Allow linting fga files"](https://github.com/openfga/language/issues/486).
fga-lint is an independent experiment focused on *modeling* rules (roles vs.
permissions, hierarchies, wildcards, dead code), built on the official
[`@openfga/syntax-transformer`](https://www.npmjs.com/package/@openfga/syntax-transformer)
parser so it understands exactly the same DSL as the OpenFGA tooling.

## Install

fga-lint is not published to npm yet. To use it from source:

```sh
git clone https://github.com/Haradasn/fga-lint
cd fga-lint
npm ci
npm run build
node dist/bin.js path/to/model.fga
# or: npm link && fga-lint path/to/model.fga
```

Node.js 20 or newer is required.

## Usage

```text
fga-lint [options] <file|dir...>

  -f, --format <text|json>   Output format (default: text)
  -r, --rule <id>=<level>    Override a rule: off | info | warn | error (repeatable)
  -c, --config <file>        Config file (default: ./.fgalintrc.json if present)
      --no-config            Ignore ./.fgalintrc.json
      --max-warnings <n>     Exit with 1 if there are more than n warnings
      --list-rules           Print the available rules and exit
```

* A `.fga` file starting with `model` is linted as a single-file model.
* An `fga.mod` manifest is linted as one modular model; findings point at the
  module file and line where the type or relation is defined.
* A directory is linted through its `fga.mod` if it has one, otherwise every
  `*.fga` file in it. A module file given directly is linted through the
  `fga.mod` next to it when that manifest lists it.
* Exit code: `0` no errors, `1` at least one error (or more warnings than
  `--max-warnings`), `2` usage or config error.
* Models that do not parse or validate are reported as `invalid-model` errors and
  are not linted further.

### Configuration

`.fgalintrc.json` in the working directory (or `--config <file>`):

```json
{
  "rules": {
    "naming-convention": "off",
    "no-unused-relation": "error"
  }
}
```

`--rule` flags override the config file.

### Disabling a rule for one line

```dsl.openfga
    # fga-lint-disable-next-line permission-direct-assignment
    define can_view: [user] or viewer
    define can_share: [user]  # fga-lint-disable-line
```

Without rule ids, every rule is disabled for that line.

### Library

```ts
import { lintDSL, lintModFile, formatText } from "fga-lint";

const result = lintDSL(source, { file: "model.fga", rules: { "naming-convention": "off" } });
for (const f of result.findings) console.log(f.line, f.severity, f.ruleId, f.message);
```

## Rules

| Rule | Default | What it reports | Based on |
| --- | --- | --- | --- |
| `tupleset-missing-relation` | error | `X from parent` where a type allowed on `parent` does not define `X` (valid, but that path never grants access) | [design-hierarchy](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-hierarchy.md), [relation-indirect](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/relation-indirect.md) |
| `permission-direct-assignment` | warn | `can_*` permissions that accept concrete types such as `[user]`; assign a role instead. Wildcard flags (`[user:*]`) and custom-role usersets (`[role#assignee]`) are allowed | [design-permissions](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-permissions.md) |
| `wildcard-on-write-relation` | warn | `user:*` on owner / editor / admin / `can_edit` / `can_delete`-like relations, unless only used as a boolean flag in an intersection | [relation-wildcards](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/relation-wildcards.md), [relation-wildcards-as-booleans](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/relation-wildcards-as-booleans.md) |
| `redundant-union-member` | warn | Union members already included by another member (`viewer or editor` when `viewer` includes `editor`) or listed twice | [relation-concentric](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/relation-concentric.md), [design-permissions](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-permissions.md) |
| `no-unused-relation` | warn | Computed, non-`can_*` relations that nothing references | [optimize-simplify](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/optimize-simplify.md), [design-naming](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-naming.md) |
| `unused-type` | warn | Types with no relations that no type restriction uses | [optimize-simplify](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/optimize-simplify.md) |
| `no-relations-on-user-type` | warn | Relations on `type user` that point at resources (`define owns_document: [document]`) | [core-relations](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/core-relations.md) |
| `naming-convention` | warn | Type and relation names that are not lowercase snake_case | [design-naming](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-naming.md) |
| `prefer-concentric-permissions` | info | A `can_*` permission that repeats every member of another one instead of referencing it | [relation-concentric](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/relation-concentric.md), [design-permissions](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-permissions.md) |
| `prefer-single-parent-relation` | info | `X from drive or X from parent_folder`: suggests one `parent: [drive, folder]` relation | [design-hierarchy](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-hierarchy.md) |
| `create-permission-on-parent` | info | A bare `can_create` on the resource being created; suggests `can_create_<type>` on the parent | [design-create-on-parent](https://github.com/openfga/agent-skills/blob/main/skills/openfga/references/design-create-on-parent.md) |

See [docs/rules.md](docs/rules.md) for a reported and a clean example of every rule.

### How false positives are kept low

Every rule has a passing and a failing fixture, and the test suite lints the 38
examples from the openfga/agent-skills reference files that validate on their own.
No example labelled *Correct* produces any finding, and no example that is not
labelled *Incorrect* produces an error. The full list of expected findings is in
[`test/agent-skills.test.ts`](test/agent-skills.test.ts).

Rules that depend on intent (for example "this relation should be a permission")
are left out or kept at `info`.

## Roadmap

- More rules from the modeling guides, where they can be checked objectively:
  parent links duplicated at every level of a hierarchy, parent roles not chained
  to child types, overly broad type restrictions.
- Formatting rules (blank lines between types, indentation), the example given in
  openfga/language#486.
- Lint `.fga.yaml` store files (the `model_file` they point to, and tests that never
  check a `can_*` permission).
- SARIF output for GitHub code scanning, and a GitHub Action.
- Publish to npm.

## Development

```sh
npm ci
npm test            # vitest
npm run typecheck   # tsc --noEmit
npm run build       # emits dist/
npm run docs        # regenerates docs/rules.md
```

To refresh the agent-skills fixtures from a checkout of openfga/agent-skills:

```sh
node scripts/extract-agent-skills-examples.mjs ../agent-skills "$(git -C ../agent-skills rev-parse HEAD)" test/fixtures/agent-skills
```

## License

MIT © 2026 Shinya Harada. The example models in `test/fixtures/agent-skills/` are
from openfga/agent-skills and are under the Apache License 2.0 (see the
[README](test/fixtures/agent-skills/README.md) there).

## 日本語での概要

fga-lint は OpenFGA の認可モデル（`.fga` / `fga.mod`）向けのリンターです。
`fga model validate` はモデルが「正しく書けているか」を検査しますが、fga-lint は
OpenFGA 公式のモデリングのベストプラクティス（ロールと権限の分離、`can_*`
権限への直接割り当ての禁止、書き込み系リレーションへのワイルドカード、`X from parent`
で親の型に `X` が無いケース、冗長な `or`、未使用のリレーションや型など）に沿って
いるかを検査します。パーサーには公式の `@openfga/syntax-transformer` を使い、
openfga/agent-skills の「Correct」な例で誤検知しないことをテストで確認しています。
アップストリームの提案 [openfga/language#486](https://github.com/openfga/language/issues/486)
を動機としています。
