#!/bin/bash
# The Idris API's acceptance: each counterpart schema (compiler/test/edsl/src/Counterpart) describes itself with the
# text the TypeScript API writes for the same declarations, committed beside it (counterparts/<name>.desc.json, the
# TypeScript writer's canonical text of the description, with no trailing newline).
#
# Usage: IDRIS2_PACKAGE_PATH=<packages> compiler/test/edsl/counterparts.sh <idris2>
#   IDRIS2_PACKAGE_PATH  where grizzle-core, grizzle-ir and grizzle-edsl are built (this directory's src is the one
#                        source dir; everything it imports comes from those packages)
set -euo pipefail

idris2=$1
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/edsl-counterparts.XXXXXX")
trap 'rm -rf "$work"' EXIT

"$idris2" -p grizzle-core -p grizzle-ir -p grizzle-edsl --source-dir "$here/src" --build-dir "$work/build" --exec main "$here/src/Counterpart/Main.idr" \
	>"$work/written"

# One line per counterpart, in Main's order.
names=(qti)
for i in "${!names[@]}"; do
	name=${names[$i]}
	sed -n "$((i + 1))p" "$work/written" | tr -d '\n' >"$work/$name"
	if ! cmp -s "$work/$name" "$here/counterparts/$name.desc.json"; then
		echo "counterparts: $name's description is not the TypeScript writer's" >&2
		diff <(tr ',' '\n' <"$here/counterparts/$name.desc.json") <(tr ',' '\n' <"$work/$name") | head -20 >&2
		exit 1
	fi
	echo "counterparts: $name byte-identical ($(wc -c <"$work/$name") bytes)"
done
