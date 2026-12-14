#!/usr/bin/env bash
# scripts/lander.sh: the landing queue of a branch and its one lander. scripts/land-push.sh, after its checks of the
# lane's own history, submits the lane's commit here and waits; the lander, one user service per store and branch, lands
# what is queued in the order submitted: it rebases each submission onto the branch tip and onto the submissions before
# it, gates the commit that heads them, the exact commit then pushed, and pushes it fast-forward only to hub then origin
# (land-push's body, GRIZZLE_LANDER=1). So no lane rebases against a branch that moves under its gate, and a gate passed
# lands a whole batch at once.
#
# A batch that fails is halved: its first half is gated alone, the rest waits behind it, until the failing submission is
# gated alone, refused, and dropped, its lane told with the log path; a submission is never gated again after its own
# refusal. A submission whose rebase conflicts with the batch before it waits for the next batch; one that conflicts
# with the branch tip itself is refused, naming the files.
#
# The queue is a directory of the store's git directory, <store>/lander/<branch>, so it outlives the lander and the
# machine's restart: <id>.request, written whole by a submitter; <id>.taken once the lander has taken it (a request not
# yet taken is withdrawn when its submitter ends); <id>.verdict, written whole, which the submitter waits for by inotify,
# never by polling; logs/<attempt>.log, each gate's output. A lander that starts again takes up every .taken submission
# first: a batch it pushed before it ended rebases to nothing over the branch and gets its verdict at once.
#
#   lander.sh submit <branch> <commit>     from a lane's workspace: queue the commit, wait, print the verdict
#   lander.sh serve <store> <branch>       the lander: the user service <name>-lander-<branch>
#   lander.sh land <store> <branch> <results> <id>...   one batch, the service <name>-lander-<branch>-batch, so set -e
#                                                       stops it at a failure
set -euo pipefail
shopt -s nullglob

# derive <store> <branch>: the queue's paths and the lander's service name.
derive() {
	store=$1 branch=$2
	name=$(basename -- "$(dirname -- "$store")")
	state="$store/lander/$branch"
	copy="${XDG_CACHE_HOME:-$HOME/.cache}/$name-lander/$branch"
	service="$name-lander-$branch"
	mkdir -p "$state/logs"
}

# watch: `watchFd`, whose lines are the names of the files moved into the queue, and `watchPid`, the inotifywait that
# writes them, its watch established before watch returns, so a file moved in after watch returns is always read. Both
# are copies of the coprocess's own, which bash unsets when it ends (a stop ends it first).
watch() {
	local line
	coproc WATCH { exec inotifywait -m -e moved_to --format %f "$state" 2>&1; }
	watchPid=$WATCH_PID
	exec {watchFd}<&"${WATCH[0]}"
	while read -r line <&"$watchFd"; do
		[ "$line" != "Watches established." ] || return 0
	done
	echo "lander: inotifywait on $state ended before its watch was established" >&2
	exit 1
}

# started: the lander running, started from this copy of lander.sh when none runs. A lock lets one submitter at a time
# start it, so no two landers drain one queue.
started() {
	(
		flock 9
		if ! systemctl --user is-active -q "$service"; then
			systemctl --user stop "$service" 2> /dev/null || true
			cp -- "$0" "$state/lander.sh.part"
			mv -- "$state/lander.sh.part" "$state/lander.sh"
			systemd-run --user -u "$service" --collect --quiet --slice=grizzle.slice \
				--working-directory="$state" "$state/lander.sh" serve "$store" "$branch"
		fi
	) 9> "$state/start.lock"
}

submit() {
	local sha id event status log landed
	derive "$(realpath -- "$(git rev-parse --path-format=absolute --git-common-dir)")" "$1"
	sha=$(git rev-parse --verify "$2^{commit}")
	id="$(date -u +%Y%m%dT%H%M%S%N)-$$"
	trap 'rm -f -- "$state/$id.part" "$state/$id.request"; kill "${watchPid:-}" 2> /dev/null || true' EXIT
	trap 'exit 143' HUP INT TERM
	watch
	printf 'sha=%s\nworkspace=%s\n' "$sha" "$PWD" > "$state/$id.part"
	mv -- "$state/$id.part" "$state/$id.request"
	started
	echo "lander: $(git rev-parse --short "$sha") is submission $id of $branch's queue ($state); waiting for its verdict" >&2
	while [ ! -e "$state/$id.verdict" ]; do
		if ! read -r event <&"$watchFd"; then
			echo "lander: the watch of $state ended; submission $id stays queued" >&2
			exit 1
		fi
		if [ "$event" = ended ] && [ ! -e "$state/$id.verdict" ]; then
			echo "lander: the lander ($service) ended without a verdict on submission $id; it stays queued if taken (journalctl --user -u $service)" >&2
			exit 1
		fi
	done
	status=$(sed -n 's/^status=//p' "$state/$id.verdict")
	log=$(sed -n 's/^log=//p' "$state/$id.verdict")
	landed=$(sed -n 's/^landed=//p' "$state/$id.verdict")
	sed -n 's/^said=/lander: /p' "$state/$id.verdict" >&2
	rm -f -- "$state/$id.verdict"
	if [ "$status" = 0 ]; then
		echo "lander: $(git rev-parse --short "$sha") landed: $branch is $landed on hub and origin (log: $log); start again from jj new $branch@origin"
		exit 0
	fi
	echo "lander: $(git rev-parse --short "$sha") was refused and dropped from the queue (log: $log); its end:" >&2
	tail -n 40 -- "$log" >&2
	exit "$status"
}

# verdict <id> <status> <log> <landed> [said]: the submission's verdict, written whole, its .taken gone.
verdict() {
	printf 'status=%s\nlog=%s\nlanded=%s\n' "$2" "$3" "$4" > "$state/$1.verdict.part"
	[ -z "${5:-}" ] || printf 'said=%s\n' "$5" >> "$state/$1.verdict.part"
	mv -- "$state/$1.verdict.part" "$state/$1.verdict"
	rm -f -- "$state/$1.taken"
}

serve() {
	local limit=0 window batch r id log results status stacked kind rest landed fresh
	derive "$1" "$2"
	exec 8> "$state/serve.lock"
	flock -n 8 || {
		echo "lander: another lander holds $state" >&2
		exit 1
	}
	watch
	# The lander ends with its batch: a batch is never left running beside the lander that starts after it.
	trap 'kill "$watchPid" 2> /dev/null || true; systemctl --user stop "$service-batch" 2> /dev/null || true
		: > "$state/ended.part"; mv -f -- "$state/ended.part" "$state/ended"' EXIT
	trap 'exit 143' HUP INT TERM
	# A log outlives its verdict a week; so does a verdict no submitter waited for (its submitter ended after the take).
	find "$state/logs" "$state" -maxdepth 1 -type f \( -name '*.log' -o -name '*.verdict' \) -mmin +10080 -delete
	while :; do
		# What the watch has read is stale once the queue is read below; a file moved in after this wakes the wait.
		while read -r -t 0 <&"$watchFd"; do read -r _ <&"$watchFd"; done
		for r in "$state"/*.request; do
			mv -- "$r" "${r%.request}.taken" 2> /dev/null || true
		done
		window=("$state"/*.taken)
		if ((${#window[@]} == 0)); then
			read -r _ <&"$watchFd"
			continue
		fi
		batch=()
		for r in "${window[@]}"; do
			((limit == 0 || ${#batch[@]} < limit)) || break
			batch+=("$(basename -- "$r" .taken)")
		done
		log="$state/logs/$(date -u +%Y%m%dT%H%M%S%N).log"
		results="$log.results"
		: > "$results"
		# Each batch is the service <service>-batch, so it can be stopped by its exact name; its status is the one land
		# writes to its results, never systemd-run's (scripts/service.sh says why), and 125 when it wrote none.
		systemctl --user stop "$service-batch" 2> /dev/null || true
		systemd-run --user -u "$service-batch" --collect --wait --pipe --quiet --slice=grizzle.slice -p MemoryMax=48G \
			-E PATH="$PATH" --working-directory="$state" "$0" land "$store" "$branch" "$results" "${batch[@]}" \
			> "$log" 2>&1 < /dev/null || true
		status=125
		stacked=()
		landed=
		while read -r kind id rest; do
			case $kind in
			status) status=$id ;;
			stacked) stacked+=("$id") ;;
			refused) verdict "$id" 1 "$log" "" "its rebase onto $branch conflicts in: $rest" ;;
			landed) landed=$id ;;
			esac
		done < "$results"
		rm -f -- "$results"
		if ((${#stacked[@]} == 0)); then
			# Nothing gated: the batch's own setup failed (the log says how), or every submission was refused.
			if ((status != 0)); then
				for id in "${batch[@]}"; do
					[ ! -e "$state/$id.taken" ] || verdict "$id" "$status" "$log" "" "the lander could not set up its batch"
				done
			fi
			limit=0
		elif ((status == 0)); then
			for id in "${stacked[@]}"; do
				verdict "$id" 0 "$log" "$landed"
			done
			limit=0
		elif ((${#stacked[@]} == 1)); then
			verdict "${stacked[0]}" "$status" "$log" ""
			limit=0
		else
			limit=$((${#stacked[@]} / 2))
			echo "lander: batch of ${#stacked[@]} failed (log $log); gating its first $limit alone" >&2
		fi
		# The next batch runs the branch's own lander.sh: a lander whose copy is older execs the branch's.
		if [ -e "$copy/.git" ] && fresh=$(git -C "$copy" show "refs/remotes/origin/$branch:scripts/lander.sh" 2> /dev/null) &&
			[ "$fresh" != "$(cat -- "$state/lander.sh")" ]; then
			printf '%s\n' "$fresh" > "$state/lander.sh.part"
			chmod +x "$state/lander.sh.part"
			mv -- "$state/lander.sh.part" "$state/lander.sh"
			kill "$watchPid" 2> /dev/null || true
			exec {watchFd}<&-
			trap - EXIT
			echo "lander: $branch's lander.sh changed; running it" >&2
			exec 8>&-
			exec "$state/lander.sh" serve "$store" "$branch"
		fi
	done
}

# land: the batch, each submission rebased in turn onto the branch tip and the ones before it in the lander's own
# worktree; its head gated and pushed by the branch's land-push body. Writes to <results> one line per submission,
# `stacked <id>` or `refused <id> <files>` (one that waits for the next batch is not named), then `landed <commit>`.
land() {
	local id sha base top tip hubTip conflicts installed paths
	derive "$1" "$2"
	landResults=$3
	shift 3
	: > "$landResults"
	trap 'echo "status $?" >> "$landResults"' EXIT
	if [ ! -e "$copy/.git" ]; then
		git -C "$store" worktree prune
		mkdir -p -- "$(dirname -- "$copy")"
		git -C "$store" worktree add -q --detach "$copy"
	fi
	cd "$copy"
	# The lander holds the queue's lock, so a git lock left in its worktree is a killed lander's.
	rm -f -- "$(git rev-parse --git-path index.lock)"
	git fetch -q origin "+refs/heads/$branch:refs/remotes/origin/$branch"
	git fetch -q hub "+refs/heads/$branch:refs/remotes/hub/$branch"
	tip=$(git rev-parse --verify "refs/remotes/origin/$branch^{commit}")
	hubTip=$(git rev-parse --verify "refs/remotes/hub/$branch^{commit}")
	if git merge-base --is-ancestor "$tip" "$hubTip"; then
		tip=$hubTip
	fi
	git rebase --abort 2> /dev/null || true
	git checkout -q --detach --force "$tip"
	git clean -q -f -d
	top=$tip
	for id in "$@"; do
		sha=$(sed -n 's/^sha=//p' "$state/$id.taken")
		base=$(git merge-base "$tip" "$sha")
		echo "lander: submission $id, $(git log -1 --format='%h %s' "$sha" | cut -c1-120)"
		if git rebase -q --onto "$top" "$base" "$sha"; then
			top=$(git rev-parse HEAD)
			echo "stacked $id" >> "$landResults"
		else
			conflicts=$(git diff --name-only --diff-filter=U | tr '\n' ' ')
			git rebase --abort
			git checkout -q --detach --force "$top"
			if [ "$top" = "$tip" ]; then
				echo "lander: submission $id conflicts with $branch in: $conflicts"
				echo "refused $id $conflicts" >> "$landResults"
			else
				echo "lander: submission $id conflicts with the batch before it in: $conflicts; it waits for the next batch"
			fi
		fi
	done
	[ "$top" != "$tip" ] || [ -n "$(grep '^stacked ' "$landResults" || true)" ] || exit 0
	git submodule update -q --init --recursive
	# Dependencies installed again only when the lockfile or a submodule moved since the last install.
	installed=$(cat -- "$state/installed" 2> /dev/null || true)
	paths=$(git config -f .gitmodules --get-regexp '\.path$' 2> /dev/null | cut -d ' ' -f 2 || true)
	# shellcheck disable=SC2086 # paths: each submodule path, one word each
	if [ -z "$installed" ] || [ ! -d node_modules ] || ! git diff --quiet "$installed" "$top" -- pnpm-lock.yaml $paths; then
		pnpm install --frozen-lockfile --offline
		echo "$top" > "$state/installed"
	fi
	echo "lander: gating $(git rev-parse --short "$top"), $(grep -c '^stacked ' "$landResults") submission(s) over $branch at $(git rev-parse --short "$tip")"
	GRIZZLE_LANDER=1 scripts/land-push.sh "$top"
	echo "landed $(git rev-parse HEAD)" >> "$landResults"
}

case "${1:-} $#" in
"submit 3") submit "$2" "$3" ;;
"serve 3") serve "$2" "$3" ;;
land\ [5-9] | land\ [1-9][0-9]*) land "${@:2}" ;;
*)
	echo "usage: lander.sh submit <branch> <commit> | serve <store> <branch> | land <store> <branch> <results> <id>..." >&2
	exit 2
	;;
esac
