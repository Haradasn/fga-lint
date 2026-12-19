# openfga/agent-skills examples

The `*.fga` files in this directory are the `dsl.openfga` examples from the
reference files of [openfga/agent-skills](https://github.com/openfga/agent-skills)
(`skills/openfga/references/{core,relation,design,roles,optimize}-*.md`), at the
commit recorded in `manifest.json`. They are used to check that fga-lint does not
report problems on models the OpenFGA team documents as good practice.

They were extracted with `scripts/extract-agent-skills-examples.mjs`, which adds a
`model` / `schema 1.1` header (and `type user`) to snippets that lack one and skips
fragments that do not validate on their own. The first lines of each file name the
source file and example number.

openfga/agent-skills is licensed under the Apache License, Version 2.0; a copy is in
`LICENSE` in this directory. These files are modified (headers added) and remain
under that license. The rest of fga-lint is MIT licensed.
