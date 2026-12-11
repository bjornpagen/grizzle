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
# the end of its log. A consumer's copy is deleted once every config passed and kept for reading when one fails.
# A consumer's configs are restated to the grizzle commit's required settings where the consumer's commit predates them
# (restateConfig, below): each restate rewrites the copy alone and names its value per consumer, never a default, and a
# config a restate cannot rewrite fails its consumer loudly, as a config grizzle refuses does: no consumer's leg passes
# or compares without every config generated. Each config's generated folders are kept beside its log
# (out-<consumer>-<config>/), so two legs' outputs diff (`diff -r`).
# Logs: ${XDG_STATE_HOME:-~/.local/state}/grizzle-consumer-leg/<UTC start>/. Copies and grizzle trees:
# ${XDG_CACHE_HOME:-~/.cache}/grizzle-consumer-leg, a cache made again when missing. It exits 1 when any config fails.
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
logs="${XDG_STATE_HOME:-$HOME/.local/state}/grizzle-consumer-leg/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$base/runs" "$logs"

# The grizzle commit's tree, once for every consumer and run: made beside its place and renamed into it whole, so a
# tree cut short is never taken for a made one.
tree="$base/grizzle-$commit"
if [ ! -d "$tree" ]; then
	making="$tree.making-$$"
	if ! "$here/consumer-copy.sh" "$store" "$commit" "$making" > "$logs/grizzle.log" 2>&1; then
		echo "consumer-leg: the tree of $commit could not be made: $(tail -3 "$logs/grizzle.log")" >&2
		[ ! -e "$making" ] || rm -r -- "$making"
		exit 1
	fi
	mv -T "$making" "$tree" 2> /dev/null || rm -r -- "$making"
fi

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
		if [ "$rev" = trunk ]; then rev=HEAD; fi
		sha=$(git --git-dir="$from" rev-parse --verify --quiet "$rev^{commit}") || {
			echo "FAIL $consumer: $rev names no commit of its hub ($from)"
			return 1
		}
	fi
	work="$base/runs/$(basename "$logs")-$consumer"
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
			copy=$1 from=$2 sha=$3 work=$4 tree=$5 logs=$6 consumer=$7 commit=$8
			"$copy" "$from" "$sha" "$work" || exit 3
			cd "$work" || exit 3
			# Every vendored grizzle, the outermost first: the one whose command line generates.
			grizzles=$(awk "\$2 == \"grizzle\" { print length(\$1), \$1 }" .consumer-gitlinks | sort -n | cut -d" " -f2)
			[ -n "$grizzles" ] || { echo "$consumer vendors no grizzle"; exit 3; }
			for vendored in $grizzles; do
				rsync -a --delete --exclude=/.consumer-gitlinks "$tree/" "$vendored/" || exit 3
			done
			echo "consumer $consumer $sha, grizzle $commit laid over: $grizzles" > .consumer-provenance
			# restateConfig <config>: the config in the settings the grizzle commit requires (cli/errors.ts names each
			# required setting) that the consumer'"'"'s commit predates. planAdvice (grizzle 5b036a3f): whether the database
			# loads pg_plan_advice, stated per consumer, each one'"'"'s production host: qti-pie on PlanetScale and metis,
			# which vendors qti-pie'"'"'s and den'"'"'s configs, "absent". A consumer of no stated value, or a config with no
			# rolePrefixBytes line to state it after, fails.
			restateConfig() {
				local config=$1 advice
				grep -q "^	\"planAdvice\",\$" "$tree/packages/grizzle/src/cli/errors.ts" || return 0
				grep -q "planAdvice:" "$config" && return 0
				case $consumer in
				qti-pie | metis) advice=absent ;;
				*)
					echo "RESTATE-FAILED $consumer $config: no planAdvice is stated for $consumer"
					return 1
					;;
				esac
				perl -pi -e "s/^(\\s*)(rolePrefixBytes: .*,)\$/\$1\$2\n\$1planAdvice: \"$advice\",/" "$config" || return 1
				grep -q "planAdvice: \"$advice\"," "$config" || {
					echo "RESTATE-FAILED $consumer $config: no rolePrefixBytes line to state planAdvice after"
					return 1
				}
				echo "restated $consumer $config: planAdvice \"$advice\""
			}
			# Every config the tree holds, outside node_modules and its vendored grizzles (their own test configs).
			prune=()
			for vendored in $grizzles; do prune+=(-path "./$vendored" -prune -o); done
			configs=(-name grizzle.config.ts -o -name "grizzle.*.config.ts")
			find . -name node_modules -prune -o "${prune[@]}" -type f "(" "${configs[@]}" ")" -print | cut -c3- | sort > "$logs/$consumer.configs"
			[ -s "$logs/$consumer.configs" ] || { echo "$consumer holds no grizzle config"; exit 3; }
			pnpm install --frozen-lockfile --silent || exit 4
			failed=0
			while read -r config; do
				dir=$(dirname "$config")
				label=$(echo "$config" | tr / _)
				if ! restateConfig "$config" > "$logs/gen-$consumer-$label.log" 2>&1; then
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
		' leg "$here/consumer-copy.sh" "$from" "$sha" "$work" "$tree" "$logs" "$consumer" "$commit" < /dev/null
	local status=$?
	local config label
	while read -r config; do
		label=$(echo "$config" | tr / _)
		if grep -q -F -x "$config: exit 0" "$logs/$consumer.verdicts" 2> /dev/null; then
			echo "pass $consumer@${sha:0:12} $config"
		else
			echo "FAIL $consumer@${sha:0:12} $config"
			tail -n 15 "$logs/gen-$consumer-$label.log" 2> /dev/null | sed 's/^/    /'
		fi
	done < <(cat "$logs/$consumer.configs" 2> /dev/null)
	if [ "$status" -eq 0 ]; then
		rm -r -- "$work"
	else
		tail -n 5 "$logs/$consumer.log" | sed 's/^/  unit: /'
		echo "  copy kept: $work"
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
	leg "$consumer" "$rev" > "$logs/$consumer.out" &
	of[$!]=$consumer
done
failed=0
for _ in "$@"; do
	wait -n -p landed
	status=$?
	cat "$logs/${of[$landed]}.out"
	[ "$status" -eq 0 ] || failed=1
done
exit "$failed"
