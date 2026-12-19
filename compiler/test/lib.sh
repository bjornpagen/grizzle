#!/usr/bin/env bash
# One private build of the package, shared by the CLI, Idris clients and the compiler tests.
set -euo pipefail
shopt -s inherit_errexit
compiler=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
source "$compiler/test/snapshot.sh"
idris2="$compiler/test/idris2.sh"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/idris-ttc"
mkdir -p "$cache" "$compiler/test/build"
snapshot_root=$(mktemp -d "$compiler/test/build/snapshots.XXXXXX")
trap 'give_back; rm -rf "$snapshot_root"' EXIT

# Only the pinned checker's libraries and data are visible. No package gets installed.
unset IDRIS2_PATH IDRIS2_PREFIX
export IDRIS2_PACKAGE_PATH
IDRIS2_PACKAGE_PATH=$("$idris2" --libdir)
export IDRIS2_DATA="$IDRIS2_PACKAGE_PATH/support"
export IDRIS2_LIBS="$IDRIS2_PACKAGE_PATH/lib"
repo=$(cd "$compiler/.." && pwd -P)
toolchain=$(dirname "$(dirname "$IDRIS2_PACKAGE_PATH")")
build_id=$(toolchain_build_id "$toolchain")

build_engine() {
	build_snapshot grizzle "$compiler" "$compiler/grizzle.ipkg" --build
	# A single malformed request must get exactly one refusal and the engine must exit cleanly at EOF.
	printf 'x\n' | "$snap/build/exec/grizzle-compile" | node -e '
		const text = require("node:fs").readFileSync(0, "utf8");
		if (!/^[^\r\n]+\n$/.test(text)) throw Error("expected one engine answer line");
		const {format, version, answer} = JSON.parse(text);
		if (format !== "grizzle.engine.answer" || version !== 2 ||
		    answer?.kind !== "unreadable" || answer.code !== "GZ0001") throw Error("expected GZ0001");
	'
	write_engine_stamp "$snap" "$snap/build/exec/grizzle-compile_app/grizzle-compile.ss" "$build_id" "$repo"
	publish
	give_back
	export IDRIS2_PATH="$compiler/build/ttc"
	echo "idris: the engine answers"
}

# The first module supplies main. Check every remaining module, including proofs
# deliberately unreachable from the executable. A missing TTC is always a failure.
compile_tests() (
	cd "$snap"
	while read -r phase mode exe main rest; do
		if [ "$mode" != proved ]; then
			"$idris2" --total --source-dir src -o "$exe" "src/${main//.//}.idr" </dev/null
		fi
	done < tests.list
	for module in $(modules_of "$PWD/tests.list"); do
		if ! compgen -G "build/ttc/*/${module//.//}.ttc" >/dev/null; then
			"$idris2" --total --source-dir src --check "src/${module//.//}.idr" </dev/null
		fi
	done
	complete build "$PWD/tests.list" || { echo "idris: incomplete test build in $snap_from" >&2; exit 1; }
)

# build_phase <phase> <run> <tools>: the phase's tests.list lines built under the phase's key (over the engine's,
# build_id), each `run` line whose text matches the regex <run> run from compiler/test/<phase> (any FAIL line or a
# nonzero exit fails the build), and every executable of the phase copied to <tools>. The phase is stored only once
# its runs passed. compiler/test/build.sh runs every line (<run> empty); a build of what a lane touched names its own.
build_phase() {
	local phase=$1 run=$2 tools=$3 dir="$compiler/test/$1" group mode exe rest
	awk -v p="$phase" '$1==p' "$compiler/test/tests.list" > "$snapshot_root/tests.list"
	take_snapshot "$dir" "$snapshot_root/tests.list"
	echo "idris: $phase tests ($snap_key)"
	if [ "$snap_cached" = 0 ]; then compile_tests; fi
	while read -r group mode exe rest; do
		if [ "$mode" = proved ]; then continue; fi
		if [ "$mode" = run ] && printf '%s\n' "$group $mode $exe $rest" | grep -qE "$run"; then
			if ! (cd "$dir" && "$snap/build/exec/$exe" </dev/null >"$snap/log" 2>&1) || grep -q "^FAIL" "$snap/log"; then
				cat "$snap/log" >&2
				echo "idris: $exe failed" >&2
				exit 1
			fi
			echo "idris: $exe ran: $(tail -1 "$snap/log")"
		fi
		rm -rf "$tools/$exe" "$tools/${exe}_app"
		cp -a "$snap/build/exec/$exe" "$snap/build/exec/${exe}_app" "$tools/"
	done < "$snap/tests.list"
	publish
	give_back
}
