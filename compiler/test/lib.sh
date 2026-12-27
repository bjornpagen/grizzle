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

# edsl_targets: tests.list-format manifest for compiler/test/edsl (kept out of compiler/test/tests.list
# because compiler/test/structure.sh excludes test/edsl/* from tests.list).
edsl_targets() {
	cat <<'EOF'
edsl built grizzle-edsl-counterpart Counterpart.Main Counterpart.Qti
edsl proved - Diagnostics.Edsl
edsl run grizzle-edsl-expr-test EdslExprTest
EOF
}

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
# build_id), each `run` line whose text matches the regex <run> run in parallel from compiler/test/<phase> (any FAIL
# line or a nonzero exit fails the build), and every executable of the phase copied to <tools>. The phase is stored
# only once its runs passed. Safe to invoke concurrently across distinct phases (each phase uses its own manifest
# directory and isolated snapshot).
build_phase() {
	local phase=$1 run=$2 tools=$3 dir="$compiler/test/$1" manifest_dir="$snapshot_root/manifests/$1"
	local group mode exe rest
	mkdir -p "$manifest_dir"
	if [ "$phase" = edsl ]; then
		edsl_targets > "$manifest_dir/tests.list"
		if ! diff -u <(cd "$dir" && find src -name '*.idr' | sort) \
			<(awk '{for (i=4;i<=NF;i++) {gsub(/\./,"/",$i); print "src/"$i".idr"}}' "$manifest_dir/tests.list" | sort -u); then
			echo "idris: list all edsl test modules in lib.sh edsl_targets" >&2
			exit 1
		fi
	else
		awk -v p="$phase" '$1==p' "$compiler/test/tests.list" > "$manifest_dir/tests.list"
	fi
	take_snapshot "$dir" "$manifest_dir/tests.list"
	echo "idris: $phase tests ($snap_key)"
	if [ "$snap_cached" = 0 ]; then compile_tests; fi

	local run_jobs=${GRIZZLE_IDRIS_RUN_JOBS:-8}
	if ! [[ "$run_jobs" =~ ^[1-9][0-9]*$ ]]; then run_jobs=8; fi
	local -a run_exes=()
	local -A run_pid=() run_rc=()
	local active=0 done_pid rc
	while read -r group mode exe rest; do
		if [ "$mode" = proved ]; then continue; fi
		if [ "$mode" = run ] && printf '%s\n' "$group $mode $exe $rest" | grep -qE "$run"; then
			while (( active >= run_jobs )); do
				rc=0
				wait -n -p done_pid || rc=$?
				run_rc[$done_pid]=$rc
				active=$((active - 1))
			done
			(cd "$dir" && "$snap/build/exec/$exe" </dev/null >"$snap/log.$exe" 2>&1) &
			run_pid[$exe]=$!
			run_exes+=("$exe")
			active=$((active + 1))
		fi
	done < "$snap/tests.list"

	local failed=0 pid
	for exe in "${run_exes[@]}"; do
		pid=${run_pid[$exe]}
		if [ -n "${run_rc[$pid]+x}" ]; then
			rc=${run_rc[$pid]}
		else
			rc=0
			wait "$pid" || rc=$?
		fi
		if [ "$rc" != 0 ] || grep -q "^FAIL" "$snap/log.$exe"; then
			cat "$snap/log.$exe" >&2
			echo "idris: $exe failed" >&2
			failed=1
		else
			echo "idris: $exe ran: $(tail -1 "$snap/log.$exe")"
		fi
	done
	if [ "$failed" != 0 ]; then
		exit 1
	fi

	if [ "$phase" = edsl ] && { [ -z "$run" ] || printf '%s\n' "edsl run grizzle-edsl-counterpart" | grep -qE "$run"; }; then
		"$compiler/test/edsl/counterparts.sh" "$snap/build/exec/grizzle-edsl-counterpart"
	fi

	while read -r group mode exe rest; do
		if [ "$mode" = proved ]; then continue; fi
		rm -rf "$tools/$exe" "$tools/${exe}_app"
		cp -a "$snap/build/exec/$exe" "$snap/build/exec/${exe}_app" "$tools/"
	done < "$snap/tests.list"
	publish
	give_back
}
