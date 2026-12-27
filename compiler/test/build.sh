#!/usr/bin/env bash
# Build the compiler once. Each phase's tests use its exact TTCs in their own isolated snapshot.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

structure_pid=
declare -a active_pids=()
cleanup_build() {
	local p
	if [ -n "$structure_pid" ]; then
		kill "$structure_pid" 2>/dev/null || true
		wait "$structure_pid" 2>/dev/null || true
	fi
	for p in "${active_pids[@]}"; do
		kill "$p" 2>/dev/null || true
	done
	for p in "${active_pids[@]}"; do
		wait "$p" 2>/dev/null || true
	done
	give_back
	rm -rf "$snapshot_root"
}
trap cleanup_build EXIT
trap 'exit 143' HUP INT TERM

# Run structural checks in parallel with building/restoring the engine.
structure_log="$snapshot_root/structure.log"
"$compiler/test/structure.sh" > "$structure_log" 2>&1 &
structure_pid=$!

build_engine
build_id=$snap_key

structure_rc=0
wait "$structure_pid" || structure_rc=$?
structure_pid=
if [ "$structure_rc" != 0 ]; then
	cat "$structure_log" >&2
	exit "$structure_rc"
fi
[ ! -s "$structure_log" ] || cat "$structure_log"

tools="$snapshot_root/tools"
mkdir "$tools"

# Schedule all test phases (tests.list phases + cached edsl phase) in parallel, heaviest first,
# bounded to min(nproc, 8) or GRIZZLE_IDRIS_JOBS.
max_jobs=${GRIZZLE_IDRIS_JOBS:-}
if [ -z "$max_jobs" ]; then
	nproc_val=$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)
	max_jobs=$(( nproc_val < 8 ? nproc_val : 8 ))
fi
if ! [[ "$max_jobs" =~ ^[1-9][0-9]*$ ]]; then
	max_jobs=8
fi

# Schedule heaviest phases first (LPT) so long-running binaries start immediately at t=0,
# followed by any additional phases in tests.list by target count descending.
mapfile -t phases < <(
	{
		awk '
			BEGIN {
				w["analysis"]=1000; w["core"]=900; w["plan"]=800; w["lower"]=700
				w["ir"]=600; w["den"]=500; w["ddl"]=400; w["migrate"]=300
			}
			!/^#/ && NF { c[$1]++ }
			END { for (p in c) print (p in w ? w[p] : c[p]), p }
		' "$compiler/test/tests.list"
		printf '250 edsl\n'
	} | sort -rnk1,1 -k2,2 | awk '{ print $2 }'
)

declare -A phase_pid=() phase_log=() phase_rc=()
active=0
for phase in "${phases[@]}"; do
	while (( active >= max_jobs )); do
		rc=0
		wait -n -p done_pid || rc=$?
		phase_rc[$done_pid]=$rc
		active=$((active - 1))
	done
	log="$snapshot_root/phase.$phase.log"
	(
		trap 'give_back' EXIT
		build_phase "$phase" '' "$tools"
	) > "$log" 2>&1 &
	pid=$!
	phase_pid[$phase]=$pid
	phase_log[$phase]=$log
	active_pids+=("$pid")
	active=$((active + 1))
done

failed=0
for phase in "${phases[@]}"; do
	pid=${phase_pid[$phase]}
	if [ -n "${phase_rc[$pid]+x}" ]; then
		rc=${phase_rc[$pid]}
	else
		rc=0
		wait "$pid" || rc=$?
	fi
	if [ "$rc" != 0 ]; then
		echo "idris: phase $phase failed (exit $rc)" >&2
		cat "${phase_log[$phase]}" >&2
		failed=1
	else
		cat "${phase_log[$phase]}"
	fi
done
active_pids=()
[ "$failed" = 0 ] || exit 1

rm -rf "$compiler/test/build/tools"
mv "$tools" "$compiler/test/build/tools"
