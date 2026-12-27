#!/usr/bin/env bash
# Both test tiers of one check of the checkout it runs from, at once, under the one seed the release gates on:
#   scripts/tiers.sh <check> <toolchain-test command>
# the unit and types tier (test/unit test/types) and the database tier (test/pg test/schedules), each `toolchain-test
# <command>` over its paths as a systemd unit of its own in priority.slice, the slice of the one job others wait on (its
# CPU weight above every other slice's). The unit tier starts at once: it reads no cluster. The database tier settles
# the checkout's cluster family first (toolchain-pg settle), then runs; it spends its time waiting on the cluster, so
# starting the two together costs the unit tier almost no CPU. The checks are scripts/release.sh (`run`, the searches)
# and scripts/kills.sh (`kills`, the kill census); each says what it proves.
#
# Each tier's unit writes its output to a file of its own, never through the journal, which drops lines under the test
# servers' logging: ${XDG_STATE_HOME:-~/.local/state}/grizzle-<check>/<key>/<UTC start>/<tier>.log. The check prints the
# commit it checks first, follows each file, printing every line as it lands after its tier's name, reads each tier's
# exit from systemd (systemd-run --wait answers its unit's; a oneshot unit, so a tier stopped or killed from outside
# fails, where a plain service would count a stop's SIGTERM as a clean exit), and ends with each tier's exit, wall time
# and summary line. It exits 1 when either tier fails. The units are grizzle-<check>-<key>-unit and
# grizzle-<check>-<key>-database, <key> the first 8 hex digits of the SHA-256 of the checkout's real path, so a check
# already running in a checkout is refused by its name, checks in two checkouts run apart, and the two checks run beside
# each other in one checkout; stopping the check (an interrupt) stops both its units.
set -u
check=${1:?the check: release or kills}
command=${2:?the toolchain-test command: run or kills}
seed=2219874524
root=$(pwd -P)
sha256_str() {
	if command -v sha256sum > /dev/null 2>&1; then
		printf %s "$1" | sha256sum | cut -c1-8
	else
		printf %s "$1" | shasum -a 256 | cut -c1-8
	fi
}
now_ms() {
	if [ -n "${EPOCHREALTIME:-}" ]; then
		echo "$((${EPOCHREALTIME/./} / 1000))"
	else
		python3 -c 'import time; print(int(time.monotonic() * 1000))'
	fi
}
key=$(sha256_str "$root")
logs="${XDG_STATE_HOME:-$HOME/.local/state}/grizzle-$check/$key/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$logs"
units=("grizzle-$check-$key-unit" "grizzle-$check-$key-database")
trap 'if command -v systemctl >/dev/null 2>&1; then systemctl --user stop "${units[@]}" 2>/dev/null; fi; kill 0 2>/dev/null; exit 130' INT TERM

tmp="$HOME/.cache/grizzle/gate-tmp"
mkdir -p "$tmp"
qti="$HOME/.cache/grizzle/qti"

# tier <name> <command...>: the command as the tier's unit, its output in <name>.log, each line printed after the
# tier's name as it lands; then the tier's exit and wall time, written to <name>.exit, and its status returned.
tier() {
	local name=$1
	shift
	local log="$logs/$name.log"
	: > "$log"
	local began
	began=$(now_ms)
	if command -v systemd-run > /dev/null 2>&1; then
		systemd-run --user --quiet --wait --collect --slice=priority.slice -u "grizzle-$check-$key-$name" -p Type=oneshot \
			--working-directory="$root" -E TEST_SEED=$seed \
			-E TMPDIR="$tmp" \
			-E GRIZZLE_QTI_V1_ARCHIVE="$qti/v1-archive" \
			-E GRIZZLE_QTI_C4_BUNDLE="$qti/c4-bundle" \
			-p StandardOutput="append:$log" -p StandardError="append:$log" -- "$@" < /dev/null &
	else
		(cd "$root" && TEST_SEED=$seed TMPDIR="$tmp" GRIZZLE_QTI_V1_ARCHIVE="$qti/v1-archive" GRIZZLE_QTI_C4_BUNDLE="$qti/c4-bundle" "$@" >> "$log" 2>&1) < /dev/null &
	fi
	local waiter=$!
	tail -n +1 -F "$log" 2> /dev/null | awk -v p="$name | " '{print p $0; fflush()}' &
	local follower=$!
	wait "$waiter"
	local status=$?
	local ended
	ended=$(now_ms)
	local wall=$((ended - began))
	kill "$follower" 2> /dev/null || true
	wait "$follower" 2> /dev/null || true
	echo "exit $status, wall $((wall / 1000)).$(printf %03d $((wall % 1000))) s" > "$logs/$name.exit"
	echo "$name | $(cat "$logs/$name.exit")"
	return "$status"
}

echo "$check check of $root at $(git rev-parse HEAD), toolchain-test $command at TEST_SEED=$seed, each tier's output in $logs"
tier unit node_modules/.bin/toolchain-test "$command" test/unit packages/edge/test packages/den-model/test &
unit=$!
# shellcheck disable=SC2016 # the command reaches the tier's shell as its $1, never spliced into its text
tier database sh -c 'node_modules/.bin/toolchain-pg settle && exec node_modules/.bin/toolchain-test "$1" test/pg' database "$command" &
database=$!
wait "$unit"
unitStatus=$?
wait "$database"
databaseStatus=$?
for name in unit database; do
	summary=$(grep -E '^[0-9]+ (properties|kills of)' "$logs/$name.log" | tail -n 1)
	echo "$check check, $name tier: $(cat "$logs/$name.exit"); ${summary:-no summary line: it ended before its runner summarized}"
done
[ "$unitStatus" -eq 0 ] && [ "$databaseStatus" -eq 0 ]
