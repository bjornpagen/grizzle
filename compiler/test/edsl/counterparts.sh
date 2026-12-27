#!/usr/bin/env bash
# The Idris API's acceptance: each counterpart schema (compiler/test/edsl/src/Counterpart) describes itself with the
# text the TypeScript API writes for the same declarations, committed beside it (counterparts/<name>.desc.json, the
# TypeScript writer's canonical text of the description beside its format and version, with no trailing newline).
#
# Usage: compiler/test/edsl/counterparts.sh [<grizzle-edsl-counterpart-binary>]
#   Runs the already-built cached Counterpart.Main executable (built and cached in idris-ttc by compiler/test/build.sh;
#   Diagnostics.Edsl is type-checked in the same cached edsl phase) and compares its output byte-for-byte against
#   counterparts/qti.desc.json.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
exe=${1:-"$here/../build/tools/grizzle-edsl-counterpart"}
work=$(mktemp -d "${TMPDIR:-/tmp}/edsl-counterparts.XXXXXX")
step="starting"
trap 'status=$?; echo "counterparts: FAILED at step: $step (exit $status)" >&2; rm -rf "$work"; exit "$status"' ERR
trap 'rm -rf "$work"' EXIT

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

step="locating cached Counterpart.Main executable ($exe)"
[ -x "$exe" ] || fail "missing executable $exe (run compiler/test/build.sh first)"

step="running Counterpart.Main (the Idris API writing each counterpart's description)"
if ! "$exe" </dev/null > "$work/written" 2> "$work/written.err"; then
	cat "$work/written.err" >> "$work/written"
	fail "Counterpart.Main exited non-zero" "$work/written"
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
