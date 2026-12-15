#!/bin/sh
# grizzle-names: brings every grizzle import under the paths it is given to its one form, as the devtools rule
# grizzle-star-imports states it (src/oxlint/rules/grizzle-star-imports.ts), by running that rule's own fix and no other
# rule: oxlint --fix with a configuration of the one rule. It is the codemod for a change of an entry's name, such as the
# schema authoring entry's from gSchema to g (`import * as gSchema from "@bjornpagen/grizzle/schema"` and every
# `gSchema.x` become `import * as g from ...` and `g.x`, any other binding of g in the module renamed apart first), and
# a module the fix cannot settle stays as it was and is listed after it runs, its reports naming why: a default import,
# a name exported again or read as JSX, an undeclared global g, or the root and the authoring entry imported together,
# which one module cannot hold under one name.
#
# usage, at the root of a repository that takes the toolchain (its oxlint from its install):
#   sh vendor/toolchain/packages/devtools/bin/grizzle-names.sh <path>...
set -eu

[ "$#" -gt 0 ] || {
	echo "grizzle-names: name the paths to rewrite, as: sh $0 packages" >&2
	exit 2
}
oxlint=node_modules/.bin/oxlint
[ -x "$oxlint" ] || {
	echo "grizzle-names: $oxlint is missing: run it at the root of a repository whose install holds the toolchain" >&2
	exit 2
}
plugin=$(cd "$(dirname "$0")/../src" && pwd)/oxlint-plugin.ts
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cat >"$scratch/oxlintrc.json" <<JSON
{
	"plugins": [],
	"categories": {
		"correctness": "off",
		"suspicious": "off",
		"pedantic": "off",
		"perf": "off",
		"style": "off",
		"restriction": "off",
		"nursery": "off"
	},
	"jsPlugins": ["$plugin"],
	"rules": { "devtools/grizzle-star-imports": "error" }
}
JSON
# The fix of one run leaves nothing it could fix (the rule's contract), so one run is the codemod; what it reports after
# is what no fix can settle.
if "$oxlint" -c "$scratch/oxlintrc.json" --fix --no-error-on-unmatched-pattern "$@"; then
	echo "grizzle-names: every grizzle import under $* is in its one form"
else
	echo "grizzle-names: the modules reported above hold imports no fix can settle: bring each to its one form by hand" >&2
	exit 1
fi
