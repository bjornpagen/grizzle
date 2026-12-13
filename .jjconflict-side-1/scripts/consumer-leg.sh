#!/usr/bin/env bash
# The train's consumer leg, from a checkout's root, at a train's tip before it lands:
#   scripts/consumer-leg.sh <grizzle commit> <consumer>@<consumer commit or trunk>|<consumer>=<car checkout>...
# Every train gate runs it beside its tiers (main's ruling, 2026-11-26): train B landed on main and broke qti-pie's
# pantry generate, an internal compiler error grizzle's own suite never met (write/insert/stamp.ts stampedInput, "a
# public heading of 1 columns, not 0", edullm's Q15), so a landing is held to its consumers' generate as to its tests.
# Each consumer is copied fresh by scripts/consumer-copy.sh, from its local hub (~/.local/var/hub/<consumer>.git) at the
# commit named, or from a car's checkout's store at its HEAD, a commit no hub holds (metis's joint pin): the commit's
# tree with every submodule at its gitlink, nested ones included, archived, never cloned or checked out. The grizzle
# commit's tree (consumer-copy.sh of this repository's store, its toolchain submodule beside it) is laid over every
# vendored grizzle the copy lists (metis's and den's alike), the copy installed at the consumer's lockfile
# (--frozen-lockfile), and `grizzle generate` run for each of the consumer's configs, each a fresh draft, every
# migrations folder beside it set aside, so no snapshot of another format is read. A consumer's configs are every
# grizzle.config.ts and grizzle.<name>.config.ts its copy holds outside node_modules and its vendored grizzles, read
# off the tree, never a list kept here. Each consumer's copy, install and generates run as one systemd unit of their
# own in grizzle.slice, grizzle-consumer-leg-<consumer>-<the commit's first 8 hex digits>-<this run's pid>, Type=exec
# and MemoryMax=24G, the consumers at once; each config's verdict prints as its consumer's unit ends: pass, or FAIL and
# the end of its log. Every copy and the grizzle tree are this run's own scratch, deleted however the run ends, its units
# stopped first: only its logs stay.
# A consumer's copy is restated to the grizzle commit's public API where the consumer's commit predates a change of it,
# by the one restater scripts/consumer-dump.sh uses (consumer-dump/restate.sh): qti-pie's sources whole, every other
# consumer's configs' planAdvice, its value named per consumer, never a default. A restate that fails fails its consumer
# loudly, its first error printed, as a config grizzle refuses does: no consumer's leg passes without every config
# generated. Each config's generated folders are kept beside its log
# (out-<consumer>-<config>/), so two legs' outputs diff (`diff -r`).
# Logs: ${XDG_STATE_HOME:-~/.local/state}/grizzle-consumer-leg/<UTC start>-<pid>/, named on its first line. Copies and
# the grizzle tree: ${XDG_CACHE_HOME:-~/.cache}/grizzle-consumer-leg/runs/<the logs' name>-<consumer or grizzle>. It
# exits 1 when any config fails, and 3 when a consumer failed for the machine's fault, not the change's: its disk was
# full (ENOSPC, "No space left on device" in its logs) or its unit never started.
set -u
usage() {
	echo "usage: scripts/consumer-leg.sh <grizzle commit> <consumer>@<commit or trunk>|<consumer>=<car checkout>..." >&2
	exit 2
}
(($# > 1)) || usage
commit=$(git rev-parse --verify --quiet "$1^{commit}") || {
	echo "consumer-leg: $1 names no commit" >&2
	exit 2
}
shift
here=$(dirname "$(readlink -f "$0")")
store=$(git rev-parse --path-format=absolute --git-common-dir)
hubs="$HOME/.local/var/hub"
base="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle-consumer-leg"
logs="${XDG_STATE_HOME:-$HOME/.local/state}/grizzle-consumer-leg/$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$base/runs" "$logs"
run="$base/runs/$(basename "$logs")"

# Scratch: the grizzle tree and every consumer's copy, each $run-<name> (scratch), and every unit of this run. However the
# run ends (an interrupted landing among them), the units are stopped and the scratch deleted, so no copy outlives it
# (2026-12-11: kept copies filled /nvme).
units="grizzle-consumer-leg-*-${commit:0:8}-$$"
scratch=("$run-grizzle")
scrub() {
	systemctl --user stop "$units" 2> /dev/null || true
	local d
	for d in "${scratch[@]}"; do
		[ ! -e "$d" ] || rm -r -f -- "$d"
	done
}
trap scrub EXIT
trap 'exit 143' HUP INT TERM

# The grizzle commit's tree, once for every consumer of this run.
tree="$run-grizzle"
if ! "$here/consumer-copy.sh" "$store" "$commit" "$tree" > "$logs/grizzle.log" 2>&1; then
	echo "consumer-leg: the tree of $commit could not be made: $(tail -3 "$logs/grizzle.log")" >&2
	exit 1
fi

# The commit a consumer's trunk names: its hub's HEAD, but metis's, its repin at grizzle 82af85bb (PIN5-1211's metis
# tree), until metis repins past its hub's HEAD, whose older grizzle API no restater states.
METIS_REPIN=cacfe84d220494ff526826d1d8bbc9d54e624e7a
trunkOf() {
	case $1 in
	metis) echo "$METIS_REPIN" ;;
	*) echo HEAD ;;
	esac
}

# The planAdvice a consumer's own configs state where its commit predates the setting (consumer-dump/restate.sh
# restateAdvice), each consumer's production host's: metis "absent"; qti-pie's is its restater's (QTI_PIE_PLAN_ADVICE).
# None for any other consumer, which fails its leg where it needs one.
adviceOf() {
	case $1 in
	metis) echo absent ;;
	*) echo "" ;;
	esac
}

# leg <consumer> <commit, trunk or checkout>: the consumer's copy made, the tree laid over it, installed, and each config
# generated, as the consumer's unit; its verdicts printed; its status returned.
leg() {
	local consumer=$1 rev=$2 from sha work unit
	if [ -d "$rev" ]; then
		if ! from=$(git -C "$rev" rev-parse --path-format=absolute --git-common-dir 2> /dev/null) ||
			! sha=$(git -C "$rev" rev-parse --verify --quiet HEAD); then
			echo "FAIL $consumer: $rev is no checkout"
			return 1
		fi
	else
		from="$hubs/$consumer.git"
		if [ "$rev" = trunk ]; then rev=$(trunkOf "$consumer"); fi
		sha=$(git --git-dir="$from" rev-parse --verify --quiet "$rev^{commit}") || {
			echo "FAIL $consumer: $rev names no commit of its hub ($from)"
			return 1
		}
	fi
	work="$run-$consumer"
	unit="grizzle-consumer-leg-$consumer-${commit:0:8}-$$"
	# The script reaches the unit's shell as its text, its arguments as $1 and on; --expand-environment=no, since
	# systemd would otherwise read each ${...} in it as a variable of its own (an array's "${a[@]}" came out empty).
	# shellcheck disable=SC2016
	systemd-run --user --quiet --wait --collect --expand-environment=no --slice=grizzle.slice -u "$unit" -p Type=exec \
		-p MemoryMax=24G \
		--working-directory="$base/runs" -E PATH="$PATH" ${TMPDIR:+-E TMPDIR="$TMPDIR"} \
		-p StandardOutput="append:$logs/$consumer.log" -p StandardError="append:$logs/$consumer.log" -- \
		/bin/bash -c '
			set -u
			copy=$1 from=$2 sha=$3 work=$4 tree=$5 logs=$6 consumer=$7 commit=$8 here=$9 commitStore=${10} advice=${11}
			# advise <config>: the config states the consumer'"'"'s planAdvice where the grizzle commit requires it and the
			# config states none (consumer-dump/restate.sh restateAdvice); a consumer of no stated value fails there.
			advise() {
				planAdviceSetting "$commit" || return 0
				grep -q "planAdvice:" "$1" && return 0
				[ -n "$advice" ] || { echo "RESTATE-FAILED $consumer $1: no planAdvice is stated for $consumer"; return 1; }
				restateAdvice "$1" "$advice"
			}
			"$copy" "$from" "$sha" "$work" || exit 3
			cd "$work" || exit 3
			# Every vendored grizzle, the outermost first: the one whose command line generates.
			grizzles=$(awk "\$2 == \"grizzle\" { print length(\$1), \$1 }" .consumer-gitlinks | sort -n | cut -d" " -f2)
			[ -n "$grizzles" ] || { echo "$consumer vendors no grizzle"; exit 3; }
			for vendored in $grizzles; do
				rsync -a --delete --exclude=/.consumer-gitlinks "$tree/" "$vendored/" || exit 3
			done
			echo "consumer $consumer $sha, grizzle $commit laid over: $grizzles" > .consumer-provenance
			# Every config the tree holds, outside node_modules and its vendored grizzles (their own test configs).
			prune=()
			for vendored in $grizzles; do prune+=(-path "./$vendored" -prune -o); done
			configs=(-name grizzle.config.ts -o -name "grizzle.*.config.ts")
			find . -name node_modules -prune -o "${prune[@]}" -type f "(" "${configs[@]}" ")" -print | cut -c3- | sort > "$logs/$consumer.configs"
			[ -s "$logs/$consumer.configs" ] || { echo "$consumer holds no grizzle config"; exit 3; }
			pnpm install --frozen-lockfile --silent || exit 4
			# The copy restated to the grizzle commit'"'"'s public API, where the consumer'"'"'s commit predates a change of it
			# (consumer-dump/restate.sh): qti-pie'"'"'s sources by its restater, after the install, whose TypeScript its
			# rewriters read; every other consumer'"'"'s configs state its planAdvice (advice). A restate that fails fails
			# the consumer, its first error printed.
			. "$here/consumer-dump/restate.sh"
			G=$commitStore
			case $consumer in
			qti-pie)
				restate "$work" "$commit" "$sha" > "$logs/restate-$consumer.log" 2>&1 || {
					echo "RESTATE-FAILED $consumer: $(grep -m 1 RESTATE-FAILED "$logs/restate-$consumer.log")"
					exit 5
				}
				;;
			esac
			failed=0
			while read -r config; do
				dir=$(dirname "$config")
				label=$(echo "$config" | tr / _)
				if ! advise "$config" > "$logs/gen-$consumer-$label.log" 2>&1; then
					echo "$config: restate failed" >> "$logs/$consumer.verdicts"
					failed=1
					continue
				fi
				find "$dir" -maxdepth 5 -name node_modules -prune -o -name snapshot.json -print | while read -r snapshot; do
					folder=$(dirname "$snapshot")
					mkdir -p .leg-aside && mv "$folder" ".leg-aside/$(echo "$folder" | tr / _)"
				done
				mkdir -p "$logs/xdg-$consumer-$label"
				(cd "$dir" && XDG_CACHE_HOME="$logs/xdg-$consumer-$label" node --disable-proto=delete \
					"$work/$(echo "$grizzles" | head -1)/packages/grizzle/src/cli/bin.ts" generate "$(basename "$config")" --name leg) \
					>> "$logs/gen-$consumer-$label.log" 2>&1 < /dev/null
				status=$?
				find "$dir" -maxdepth 5 -name node_modules -prune -o -name snapshot.json -print | while read -r snapshot; do
					folder=$(dirname "$snapshot")
					mkdir -p "$logs/out-$consumer-$label" && cp -r "$folder" "$logs/out-$consumer-$label/$(echo "$folder" | tr / _)"
				done
				echo "$config: exit $status" >> "$logs/$consumer.verdicts"
				[ "$status" -eq 0 ] || failed=1
			done < "$logs/$consumer.configs"
			exit "$failed"
		' leg "$here/consumer-copy.sh" "$from" "$sha" "$work" "$tree" "$logs" "$consumer" "$commit" "$here" "$store" \
		"$(adviceOf "$consumer")" < /dev/null
	local status=$?
	local config label
	# systemd-run --wait returns early when it loses the manager's bus (2026-12-12): the unit still runs, and deleting
	# its copy or judging its verdicts then would read a half-written leg. Its end is its cgroup emptying, which the
	# kernel reports in cgroup.events without the manager: wait on that, an event, never a sleep.
	local cgroup="/sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/grizzle.slice/$unit.service"
	while [ -e "$cgroup/cgroup.events" ] && ! grep -q -x 'populated 0' "$cgroup/cgroup.events" 2> /dev/null; do
		inotifywait -q -q -t 60 -e modify "$cgroup/cgroup.events" 2> /dev/null || true
	done
	# A unit that never started (the account's manager timed out, 2026-12-12) wrote no log: the machine's fault.
	if [ ! -e "$logs/$consumer.log" ]; then
		echo "  INFRA: $consumer's unit $unit never started"
		return 3
	fi
	# The leg passes only on a verdict for every config, so a lost answer from the manager (systemd-run --wait losing
	# the bus, 2026-12-12: the unit's configs list or its verdicts never written) is never read as a pass: no config
	# list, or a config with no verdict at all, is the machine's fault (3); a config judged other than exit 0 fails (1).
	if [ ! -s "$logs/$consumer.configs" ]; then
		echo "  INFRA: $consumer's unit wrote no config list (its end was never answered)"
		rm -r -f -- "$work"
		return 3
	fi
	local unjudged=0 failing=0
	while read -r config; do
		label=$(echo "$config" | tr / _)
		if grep -q -F -x "$config: exit 0" "$logs/$consumer.verdicts" 2> /dev/null; then
			echo "pass $consumer@${sha:0:12} $config"
		elif grep -q -F "$config: " "$logs/$consumer.verdicts" 2> /dev/null; then
			echo "FAIL $consumer@${sha:0:12} $config"
			tail -n 15 "$logs/gen-$consumer-$label.log" 2> /dev/null | sed 's/^/    /'
			failing=1
		else
			echo "  INFRA: $consumer@${sha:0:12} $config has no verdict (its unit's end was never answered)"
			unjudged=1
		fi
	done < "$logs/$consumer.configs"
	rm -r -f -- "$work"
	if [ "$failing" -ne 0 ]; then
		[ "$status" -ne 0 ] || status=1
	elif [ "$unjudged" -ne 0 ]; then
		return 3
	fi
	if [ "$status" -ne 0 ]; then
		tail -n 5 "$logs/$consumer.log" | sed 's/^/  unit: /'
		if grep -q -s -E 'ENOSPC|No space left on device' "$logs/$consumer.log" "$logs/gen-$consumer-"*.log "$logs/restate-$consumer.log"; then
			echo "  INFRA: $consumer's disk filled (ENOSPC)"
			return 3
		fi
	fi
	return "$status"
}

echo "consumer leg of grizzle $commit over $*, every log in $logs"
declare -A of
for spec in "$@"; do
	case $spec in
	*=*) consumer=${spec%%=*} rev=${spec#*=} ;;
	*@*) consumer=${spec%@*} rev=${spec#*@} ;;
	*) usage ;;
	esac
	scratch+=("$run-$consumer")
	leg "$consumer" "$rev" > "$logs/$consumer.out" &
	of[$!]=$consumer
done
failed=0
for _ in "$@"; do
	wait -n -p landed
	status=$?
	cat "$logs/${of[$landed]}.out"
	if [ "$status" -eq 3 ]; then
		failed=3
	elif [ "$status" -ne 0 ] && [ "$failed" -eq 0 ]; then
		failed=1
	fi
done
exit "$failed"
