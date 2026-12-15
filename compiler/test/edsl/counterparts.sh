#!/bin/bash
# The Idris API's acceptance: each counterpart schema (compiler/test/edsl/src/Counterpart) describes itself with the
# text the TypeScript API writes for the same declarations, committed beside it (counterparts/<name>.desc.json, the
# TypeScript writer's canonical text of the description beside its format and version, with no trailing newline).
#
# Usage: IDRIS2_PATH=<compiler/build/ttc> compiler/test/edsl/counterparts.sh <idris2>
#   Only the test sources live here. Imports come from the compiler the gate just built.
#
# No exit is silent: every step names itself (`step`), each command's output (Idris writes its errors to standard
# output) is kept and shown when the step fails, and any other non-zero exit names the step it stopped in (the ERR
# trap), so a gate reading this script's log always sees what failed.
set -euo pipefail

idris2=$1
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/edsl-counterparts.XXXXXX")
step="starting"
trap 'status=$?; echo "counterparts: FAILED at step: $step (exit $status)" >&2; rm -rf "$work"; exit "$status"' ERR
trap 'rm -rf "$work"' EXIT

# fail <message> [file]: the step's failure said, with the output it kept, and the script ended.
fail() {
	echo "counterparts: FAILED at step: $step: $1" >&2
	if [ "$#" -gt 1 ] && [ -s "$2" ]; then
		echo "counterparts: its output:" >&2
		head -c 20000 "$2" >&2
		echo >&2
	fi
	trap - ERR
	exit 1
}

step="running Counterpart.Main (the Idris API writing each counterpart's description)"
if ! "$idris2" --total --source-dir "$here/src" --build-dir "$work/build" \
	--exec main "$here/src/Counterpart/Main.idr" > "$work/written" 2> "$work/written.err"; then
	cat "$work/written.err" >> "$work/written"
	fail "Idris could not build or run Counterpart.Main" "$work/written"
fi

# Counterpart.Main writes exactly one line. Compare the whole stream, including its terminator.
step="comparing qti with counterparts/qti.desc.json"
expected="$here/counterparts/qti.desc.json"
[ -s "$expected" ] || fail "counterparts/qti.desc.json is missing or empty"
{ cat "$expected"; printf '\n'; } > "$work/expected"
if ! cmp -s "$work/written" "$work/expected"; then
	diff <(tr ',' '\n' < "$work/expected") <(tr ',' '\n' < "$work/written") | head -20 > "$work/qti.diff" || true
	fail "qti's description is not the TypeScript writer's (committed, then the Idris API's)" "$work/qti.diff"
fi
echo "counterparts: qti byte-identical ($(wc -c < "$expected") bytes)"

# The compile-fail corpora beside the counterparts (compiler/test/negatives.sh requires every source of this directory
# holding a `failing` block to be named here): each is type-checked against the same compiler, and must build. idris2
# exits 0 on an import it cannot find, so each module's binary is required too.
checked=(Diagnostics.Edsl)
for module in "${checked[@]}"; do
	step="type-checking the compile-fail corpus $module"
	if ! "$idris2" --total --source-dir "$here/src" --build-dir "$work/build" \
		--check "$here/src/${module//.//}.idr" > "$work/$module.out" 2>&1; then
		fail "Idris refused $module" "$work/$module.out"
	fi
	ls "$work"/build/ttc/*/"${module//.//}".ttc > /dev/null 2>&1 || fail "$module was not built (an import not found?)" "$work/$module.out"
	echo "counterparts: $module refuses every program it states"
done
