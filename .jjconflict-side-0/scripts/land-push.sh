#!/usr/bin/env bash
# scripts/land-push.sh <commit>: land <commit> on main at hub then origin, fast-forward only. The one way a commit
# lands on main: plain `git push` refuses a non-fast-forward; `jj git push` does not (it force-pushes a bookmark that
# moved sideways, which dropped four landed commits on 2026-12-10). Run it from the lane's own workspace, whose
# scripts/ holds it: it reads and pushes the repository of the current directory, never the store checkout its
# workspaces are linked to (scripts/tree.sh laneTree).
# Main moves faster than one round of checks, so a landing that loses the race lands anyway: when main has moved past
# the commit's base, land-push rebases the lane's commits onto it in the lane's working tree, checks the rebased tree
# whole again, and pushes that, round after round until a push lands. A rebase that conflicts stops it: the working tree
# is left at the lane's commit as it was, the conflicting files are named, and it exits 1. Only a tree every check judged
# is ever pushed.
set -euo pipefail
(($# == 1)) || {
	echo "usage: scripts/land-push.sh <commit>" >&2
	exit 2
}
# shellcheck source=scripts/tree.sh
. "$(dirname -- "$0")/tree.sh"
laneTree land-push.sh
sha=$(git rev-parse --verify "$1^{commit}")
remotes=(hub origin)
# Each round, every remote is fetched and every check passes before any push, so a refusal leaves both remotes as they
# were.
# A jj-conflicted commit materializes in git as a tree of .jjconflict-* side directories; never land one, nor any
# commit between a remote's main and <commit> (2026-12-10: 2d3a3fb7 landed with 18,977 such files). Each listing and
# count is a plain assignment, never a condition or a loop's word list, so under set -e a failing git aborts the landing
# rather than reading as "none": grep reads the whole listing (no -q: under pipefail, grep -q exiting early SIGPIPEs
# ls-tree, which let 8456487c, 22,197 such paths, through on 2026-12-10), -z keeps git from quoting a path, -t lists
# the side directories themselves, --full-tree lists the whole tree from any directory, and only a count of exactly 0
# passes.
# A commit that touches packages/*/src lands only with a Neon review of it: each `Neon-review: <path>` trailer its
# message carries (git's trailers; one or more, every one must pass) names, relative to ~/.cache/grizzle/research and
# without `..`, one of:
# - an answered review: a non-empty review.md whose directory's call.log (neon-call's `<dir> <finish_reason> <chars>
#   <usd>`) ends `stop` with chars above 0, or a non-empty combined.md whose directory's last continuation
#   (cont-<n>, n greatest) has such a call.log;
# - an exhausted record, a file named exhausted.md (the neon-review skill's status=exhausted: the slice stayed empty
#   after recovery), whose first line is `Status: exhausted` and which names the tests that cover its question, one
#   `Covered-by: <path>` line each, at least one, every path a *.test.ts file in the commit's tree.
# A commit that touches no packages/*/src path (docs, tests, formatting) needs no trailer.
# A tree that changes a packages/*/src path or the toolchain's gitlink over main lands only past its consumers' generate:
# the consumer leg (legged).
research="$HOME/.cache/grizzle/research"
# answered <call.log>: the call it records ended `stop` with an answer.
answered() {
	local finish chars
	[ -f "$1" ] || return 1
	read -r _ finish chars _ < "$1" || true
	[ "$finish" = stop ] && [[ "$chars" =~ ^[0-9]+$ ]] && ((chars > 0))
}
# reviewed <commit> <path>: the trailer's path is an answered review or an exhausted record, by the shapes above.
reviewed() {
	local c=$1 path=$2 file dir last tests
	[[ "$path" != /* && "/$path/" != */../* ]] || return 1
	file="$research/$path"
	dir=$(dirname -- "$file")
	case "$(basename -- "$file")" in
	review.md)
		[ -n "$(tr -d '[:space:]' < "$file" 2> /dev/null)" ] && answered "$dir/call.log"
		;;
	combined.md)
		last=$(find "$dir" -mindepth 1 -maxdepth 1 -type d -name 'cont-*' -printf '%f\n' | sort -V | tail -n 1)
		[ -n "$(tr -d '[:space:]' < "$file" 2> /dev/null)" ] && [ -n "$last" ] && answered "$dir/$last/call.log"
		;;
	exhausted.md)
		[ -f "$file" ] && [ "$(head -n 1 "$file")" = "Status: exhausted" ] || return 1
		tests=$(sed -n 's/^Covered-by: *//p' "$file")
		[ -n "$tests" ] || return 1
		while IFS= read -r t; do
			[[ "$t" == *.test.ts ]] && git cat-file -e "$c:$t" 2> /dev/null || return 1
		done <<< "$tests"
		;;
	*) return 1 ;;
	esac
}
# fetched: every remote's main read into its tracking ref by an explicit refspec and named by its full ref, so neither a
# remote's fetch configuration nor a local branch or tag named <remote>/main can stand in for it; and `tip`, the newest
# of them, which every other descends to. Remotes whose mains have diverged are refused: no rebase serves both.
fetched() {
	local remote base
	tip=
	for remote in "${remotes[@]}"; do
		git remote get-url "$remote" > /dev/null
		git fetch -q "$remote" "+refs/heads/main:refs/remotes/$remote/main"
		base=$(git rev-parse --verify "refs/remotes/$remote/main^{commit}")
		if [ -z "$tip" ] || git merge-base --is-ancestor "$tip" "$base"; then
			tip=$base
		elif ! git merge-base --is-ancestor "$base" "$tip"; then
			echo "land-push: ${remotes[*]} hold mains that have diverged (at $(git rev-parse --short "$tip") and $(git rev-parse --short "$base")): no rebase lands on both; tell main" >&2
			exit 1
		fi
	done
}
# owned: the lane's working tree is the commit's: every tracked file and submodule as <commit> holds them, and no
# untracked file .gitignore does not name, so every run the lane made of its tree (scripts/gate.sh among them) judged
# exactly what lands, never an edit or a file beside it that the commit lacks. It holds before a rebase moves the tree,
# so the rebase carries nothing of the lane's beside the commit, and after, so the checks judge the rebased commit.
owned() {
	local untracked
	untracked=$(git -C "$top" ls-files --others --exclude-standard)
	if ! git -C "$top" diff --quiet "$sha" -- || [ -n "$untracked" ]; then
		echo "land-push: the working tree is not $(git rev-parse --short "$sha")'s, so no run of it judged what lands: check out the commit (jj new $(git rev-parse --short "$sha")), then retry" >&2
		exit 1
	fi
}
# rebased: the lane's commits (tip..sha) replayed onto tip in the working tree, `sha` the result, its submodules and
# dependencies installed as it holds them when main moved them. A conflict aborts the rebase, which leaves the working
# tree at the lane's commit as it was, and hands the change back to the lane, naming the conflicting files.
rebased() {
	local old=$sha conflicts paths p
	owned
	git -C "$top" checkout -q --detach "$sha"
	if ! git -C "$top" rebase -q "$tip" >&2; then
		conflicts=$(git -C "$top" diff --name-only --diff-filter=U)
		git -C "$top" rebase --abort
		echo "land-push: main moved to $(git rev-parse --short "$tip"), and rebasing $(git rev-parse --short "$old") onto it conflicts in:" >&2
		while IFS= read -r p; do
			echo "  $p" >&2
		done <<< "$conflicts"
		echo "land-push: the working tree is $(git rev-parse --short "$old")'s again: resolve it in jj (jj git fetch; jj rebase -b @ -o main@origin), gate, then retry" >&2
		exit 1
	fi
	sha=$(git -C "$top" rev-parse HEAD)
	echo "land-push: main moved to $(git rev-parse --short "$tip"): rebased $(git rev-parse --short "$old") onto it as $(git rev-parse --short "$sha"), judging it again" >&2
	paths=$(git config -f "$top/.gitmodules" --get-regexp '\.path$' 2> /dev/null | cut -d ' ' -f 2 || true)
	# shellcheck disable=SC2086 # paths: each submodule path, one word each
	if ! git diff --quiet "$old" "$sha" -- pnpm-lock.yaml $paths; then
		for p in $paths; do
			if [ "$(git -C "$top/$p" rev-parse --show-toplevel)" != "$top/$p" ]; then
				echo "land-push: $p's git directory is another tree's, so updating it would move that tree: give it its own (git submodule absorbgitdirs), then retry" >&2
				exit 1
			fi
		done
		git -C "$top" submodule update -q --init --recursive
		(cd "$top" && pnpm install --frozen-lockfile --offline)
	fi
}
# A rebase can undo a landed change silently: a lane that resolves a conflict by taking its own side, or restores a file
# from its change as it was before the rebase, puts back what a commit landed since then replaced, and nothing in the
# diff says so (2026-12-12: COPY-ENGINE's step 2, recovered onto main, undid f1c178e8's catch door in wire/session.ts
# and deleted its tests, and 5c900395's change to share/keys.ts, in eleven files). So an undo is never silent: a commit
# that undoes a hunk of a commit landed after the change was begun names it, one `Undoes: <commit>` trailer each, and
# land-push refuses one that does not.
#
# authored <commit>: the commits the change was begun on, the parents of its oldest version in jj's evolution log, read
# at the repository's current operation without touching the working copy; a commit jj does not know (a repository with
# no jj, or one git made, such as land-push's own rebase) has its parents, and so nothing landed after them.
authored() {
	local oldest
	if oldest=$(jj -R "$top" --ignore-working-copy --at-operation @ evolog -r "$1" --no-graph \
		-T 'commit.parents().map(|p| p.commit_id()).join(" ") ++ "\n"' 2> /dev/null | tail -n 1) && [ -n "$oldest" ]; then
		tr ' ' '\n' <<< "$oldest"
	else
		git rev-parse "$1^@"
	fi
}
# undoneHunks <commit> <file> <landed>: `undoneCount`, how many hunks of <landed>'s change to <file> <commit>'s file has
# undone: each
# hunk applies forward again to <commit>'s version of <file>, exactly, its context unfuzzed, so <commit> holds what the
# landed commit replaced and lacks what it put in its place. A rewrite of the landed lines into new ones is no undo. It
# sets a variable, never prints one, and is never called as a condition, so set -e holds in it and a failure refuses the
# landing rather than reading as no undo.
undoneHunks() {
	local c=$1 f=$2 x=$3 work h
	undoneCount=0
	mkdir -p "${XDG_CACHE_HOME:-$HOME/.cache}"
	work=$(mktemp -d "${XDG_CACHE_HOME:-$HOME/.cache}/land-push-undone.XXXXXX")
	scratch+=("$work")
	mkdir -p "$work/tree/$(dirname -- "$f")"
	git show "$c:$f" > "$work/tree/$f" 2> /dev/null || rm -f -- "$work/tree/$f"
	git diff --no-renames --no-ext-diff "$x^" "$x" -- "$f" |
		awk -v dir="$work" '
			/^diff --git/ { head = $0 "\n"; inhead = 1; n = 0; next }
			inhead && /^@@/ { inhead = 0 }
			inhead { head = head $0 "\n"; next }
			/^@@/ { n++; printf "%s", head > (dir "/h" n) }
			n > 0 { print >> (dir "/h" n) }'
	for h in "$work"/h*; do
		[ -e "$h" ] || continue
		if (cd "$work/tree" && git apply --check --unsafe-paths "$h" 2> /dev/null); then
			undoneCount=$((undoneCount + 1))
		fi
	done
	rm -r -- "$work"
}
# unrevertedSilently <commit> <stack>: sets `silent` where <commit> undoes a hunk (else leaves it), so it holds when it
# undoes no hunk of a commit landed after its change was begun (authored)
# that its message does not name in an `Undoes:` trailer. The candidates are the commits that last wrote a line it removes
# (git blame of its parent over each removed range), less the lane's own (<stack>, its commits over main) and those the
# change was begun on or after; of each, only a hunk it undoes exactly (undoneHunks) counts.
unrevertedSilently() {
	local c=$1 stack=$2 bases named f s n x b blamed
	mapfile -t bases < <(authored "$c")
	named=$(git log -1 --format='%(trailers:key=Undoes,valueonly)' "$c" | while read -r x; do
		[ -n "$x" ] && git rev-parse --verify -q "$x^{commit}" || true
	done)
	declare -A after=() seen=()
	while IFS=$'\t' read -r f s n; do
		blamed=$(git blame --porcelain -L "$s,+$n" "$c^" -- "$f" 2> /dev/null | grep -E '^[0-9a-f]{40} ' | cut -d ' ' -f 1 | sort -u || true)
		for x in $blamed; do
			if [ -z "${after[$x]:-}" ]; then
				after[$x]=yes
				if grep -qx "$x" <<< "$stack" || grep -qx "$x" <<< "$named"; then
					after[$x]=no
				else
					for b in "${bases[@]}"; do
						if git merge-base --is-ancestor "$x" "$b"; then
							after[$x]=no
						fi
					done
				fi
			fi
			[ "${after[$x]}" = yes ] && [ -z "${seen[$f $x]:-}" ] || continue
			seen[$f $x]=1
			undoneHunks "$c" "$f" "$x"
			if [ "$undoneCount" != 0 ]; then
				echo "land-push: $(git rev-parse --short "$c") undoes $undoneCount hunk(s) of $(git log -1 --format='%h (%s)' "$x" | cut -c1-100) in $f, landed after its change was begun, and does not name it" >&2
				silent=1
			fi
		done
	done < <(git diff --no-renames --no-ext-diff -U0 "$c^" "$c" | awk '
		/^diff --git/ { file = ""; next }
		/^--- a\// { file = substr($0, 7); next }
		/^@@/ && file != "" { split($2, a, ","); s = substr(a[1], 2); n = (a[2] == "") ? 1 : a[2]; if (n > 0) print file "\t" s "\t" n }')
}
# unreverted: every commit of the landing as the lane made it (landing, before any rebase of land-push's own, which
# merges and undoes nothing) passes unrevertedSilently; a refusal names each undone hunk's file and landed commit.
unreverted() {
	local base stack c
	silent=0
	base=$(git merge-base "$tip" "$landing")
	stack=$(git rev-list "$base..$landing")
	for c in $stack; do
		unrevertedSilently "$c" "$stack"
	done
	if [ "$silent" != 0 ]; then
		echo "land-push: a rebase or a restore undid landed work above: put it back (jj restore --from main@origin <file>, then redo your own edit), or, if the undo is meant, add one \`Undoes: <commit>\` trailer per commit named, then retry" >&2
		exit 1
	fi
}
# judged: every commit between each remote's main and sha carries its message, holds no jj conflict side and, touching
# packages/*/src, names its Neon review; the working tree is the commit's; and every package's typecheck, every
# package's lint, the dead-code scan, the format check and every repository law (test/unit/dev) pass on it. Every remote's main is an ancestor of sha, so the
# push is a fast-forward of what was judged.
judged() {
	local remote base commits c message listing n changed touched reviews r
	for remote in "${remotes[@]}"; do
		base=$(git rev-parse --verify "refs/remotes/$remote/main^{commit}")
		if ! git merge-base --is-ancestor "$base" "$sha"; then
			echo "land-push: $remote/main ($(git rev-parse --short "$base")) is not an ancestor of $(git rev-parse --short "$sha"): fetch, rebase onto it, gate, retry" >&2
			exit 1
		fi
		commits=$(git rev-list "$base..$sha")
		for c in $commits; do
			message=$(git log -1 --format=%B "$c")
			if [ -z "$(tr -d '[:space:]' <<< "$message")" ]; then
				echo "land-push: $(git rev-parse --short "$c") has an empty message: describe it (jj describe), then retry" >&2
				exit 1
			fi
			listing=$(git ls-tree --full-tree -r -t -z --name-only "$c" | tr '\0' '\n')
			n=$(grep -c -E '(^|/)\.jjconflict' <<< "$listing" || true)
			if [ "$n" != 0 ]; then
				echo "land-push: $(git rev-parse --short "$c") holds jj conflict-side paths (.jjconflict*): resolve it in jj, then retry" >&2
				exit 1
			fi
			changed=$(git diff-tree --root --no-commit-id --name-only -r "$c")
			touched=$(grep -c -E '^packages/[^/]+/src/' <<< "$changed" || true)
			if [ "$touched" != 0 ]; then
				reviews=$(git log -1 --format='%(trailers:key=Neon-review,valueonly)' "$c")
				if [ -z "$(tr -d '[:space:]' <<< "$reviews")" ]; then
					echo "land-push: $(git rev-parse --short "$c") touches packages/*/src and carries no Neon-review trailer: review the diff with Neon (the neon-review skill), add \`Neon-review: <path>\` (relative to $research) to its message, then retry" >&2
					exit 1
				fi
				while IFS= read -r r; do
					[ -n "$r" ] || continue
					if ! reviewed "$c" "$r"; then
						echo "land-push: $(git rev-parse --short "$c") names Neon-review: $r, which is neither an answered review (a non-empty review.md or combined.md whose call ended stop) nor an exhausted record (exhausted.md, Status: exhausted, Covered-by: <test> lines naming tests in the commit): recover the slice per the neon-review skill, fix the trailer, then retry" >&2
						exit 1
					fi
				done <<< "$reviews"
			fi
		done
	done
	owned
	# Every package's typecheck, every package's lint, the dead-code scan and the format check judge the tree that lands,
	# so no lane lands a lint red by running one package's lint alone (2026-12-11: ca8d8066 landed an engine no-shadow red
	# that root oxlint does not see), nor a type error past a provisional check (2026-12-11: f5278a42 landed three unused
	# imports the types daemon's /check passed). Turbo's shared cache answers at once for a tree any run already judged,
	# and a rebased tree's checks rerun only what main's commits changed: every task's key holds every file its command
	# reads, the toolchain and the lockfile's tools among them (turbo.json typecheck's description), so a cache hit is the
	# pass of this tree under these tools.
	if ! "$top/node_modules/.bin/toolchain-turbo" run typecheck oxlint dead-code format --filter='./packages/*' --filter=// \
		--continue=dependencies-successful --output-logs=errors-only; then
		echo "land-push: typecheck, lint, dead-code or format fails on $(git rev-parse --short "$sha"): fix it, then retry" >&2
		exit 1
	fi
	# Every repository law judges the tree that lands: every property of test/unit/dev, the laws the settled decisions
	# hold (no optional member past its bound, no old name, every reference live, the package as a consumer takes it) and
	# land-push's and gate.sh's own, run by the tree's own runner, which answers a property whose verdict key holds a pass
	# at once. A law ran only in the full suite until 2026-12-12, so two landings broke the settled no-optional law and
	# landed (06ff8e15; 0824dadf, 336 optional members past the bound of 333). The runner names each failing property.
	if ! (cd "$top" && node_modules/.bin/toolchain-test run test/unit/dev); then
		echo "land-push: a repository law (test/unit/dev) fails on $(git rev-parse --short "$sha"), its property named above: fix it, then retry" >&2
		exit 1
	fi
	legged
}
# The bytes a consumer leg of qti-pie and metis holds at its peak on the disk of its copies ($XDG_CACHE_HOME, /nvme here):
# measured, not chosen: the leg of grizzle cbc8f277 over qti-pie 926e7ddb and metis cacfe84d (2026-12-12), its copies and
# logs summed every 5 s, peaked at 4,035,006,530 bytes. Remeasure it when a consumer's tree or install grows.
legBytes=4035006530
# Every scratch path this landing made, deleted however it ends; and the legs running, stopped first.
scratch=()
legs=()
scrub() {
	local p
	for p in "${legs[@]}"; do
		kill -TERM "$p" 2> /dev/null || true
		wait "$p" 2> /dev/null || true
	done
	for p in "${scratch[@]}"; do
		[ ! -e "$p" ] || rm -r -f -- "$p"
	done
}
trap scrub EXIT
trap 'exit 143' HUP INT TERM
# legged: where the tree changes a packages/*/src path or the toolchain's gitlink over main (tip), the consumer leg
# (scripts/consumer-leg.sh, the tree's own) generates every config of qti-pie at its hub's newest main and metis at its
# repin with this tree laid over each, and again with main's, the two legs at once: any config this tree's leg refuses or
# fails refuses the landing (2026-12-11: 4dd7351c landed before its leg, which qti-pie's Timeback and metis's analytics
# refused, and was reverted); a config main's own leg fails is named and refuses nothing; and each config's generated
# output is compared with main's, its diff stat printed, never a refusal. Two legs need 2 * legBytes on the copies'
# disk: less free there refuses the landing as infra (exit 3) before either starts, as does a leg whose disk filled or
# whose unit never started, so no landing is blamed for the machine. A tree changing neither runs no leg. It reruns on every round, on the tree that
# round judges.
legged() {
	local changed n cache free need dir leg baseLeg shaLeg baseLogs shaLogs out name
	changed=$(git diff --name-only "$tip" "$sha")
	n=$(grep -c -E '^(packages/[^/]+/src/|vendor/toolchain$)' <<< "$changed" || true)
	if [ "$n" = 0 ]; then
		echo "land-push: $(git rev-parse --short "$sha") changes no packages/*/src path and not the toolchain over main: no consumer leg" >&2
		return
	fi
	cache=${XDG_CACHE_HOME:-$HOME/.cache}
	mkdir -p "$cache"
	free=$(df -B1 --output=avail "$cache" | tail -n 1 | tr -d ' ')
	need=$((2 * legBytes))
	if ((free < need)); then
		echo "land-push: INFRA: $cache's disk has $free bytes free, and the consumer legs need $need: free space there (no landing is refused for it), then retry" >&2
		exit 3
	fi
	dir=$(mktemp -d "$cache/land-push-legs.XXXXXX")
	scratch+=("$dir")
	echo "land-push: $(git rev-parse --short "$sha") changes packages/*/src or the toolchain: the consumer leg of it and of main ($(git rev-parse --short "$tip")), at once" >&2
	"$top/scripts/consumer-leg.sh" "$tip" qti-pie@trunk metis@trunk > "$dir/main.out" 2>&1 &
	legs+=("$!")
	baseLeg=$!
	"$top/scripts/consumer-leg.sh" "$sha" qti-pie@trunk metis@trunk > "$dir/tree.out" 2>&1 &
	legs+=("$!")
	shaLeg=$!
	wait "$shaLeg" && leg=0 || leg=$?
	wait "$baseLeg" && baseLeg=0 || baseLeg=$?
	legs=()
	baseLogs=$(sed -n 's/.*, every log in //p' "$dir/main.out" | head -n 1)
	shaLogs=$(sed -n 's/.*, every log in //p' "$dir/tree.out" | head -n 1)
	sed 's/^/  /' "$dir/tree.out" >&2
	if [ "$leg" = 3 ]; then
		echo "land-push: INFRA: the consumer leg failed for the machine (its disk filled, or a unit never started): see INFRA above, then retry; its logs: $shaLogs" >&2
		exit 3
	fi
	if [ "$leg" != 0 ]; then
		echo "land-push: the consumer leg refuses $(git rev-parse --short "$sha") (every config above that FAILs): fix it, then retry; its logs: $shaLogs" >&2
		[ -z "$baseLogs" ] || scratch+=("$baseLogs")
		exit 1
	fi
	if [ "$baseLeg" != 0 ]; then
		echo "land-push: main's own consumer leg fails (it refuses nothing here):" >&2
		grep -E '^(FAIL|  INFRA)' "$dir/main.out" | sed 's/^/  /' >&2 || true
	fi
	for out in "$shaLogs"/out-*; do
		[ -d "$out" ] || continue
		name=$(basename "$out")
		if [ ! -d "$baseLogs/$name" ]; then
			echo "land-push: ${name#out-}: main's leg generated none to compare" >&2
		elif git diff --no-index --quiet "$baseLogs/$name" "$out"; then
			echo "land-push: ${name#out-}: byte-identical to main's" >&2
		else
			echo "land-push: ${name#out-}: moves from main's:" >&2
			git diff --no-index --stat "$baseLogs/$name" "$out" | sed 's/^/  /' >&2 || true
		fi
	done
	[ -z "$baseLogs" ] || scratch+=("$baseLogs")
	[ -z "$shaLogs" ] || scratch+=("$shaLogs")
}
# pushed: sha pushed to every remote's main in order, fast-forward only, `landed` set to 1. A push refused because that
# remote's main moved meanwhile (another lane landed between the checks and the push) sets it to 0, for another round;
# any other failure leaves the remote's main an ancestor of sha and exits. It is never called as a condition, so set -e
# holds in it.
pushed() {
	local remote base
	landed=0
	for remote in "${remotes[@]}"; do
		if ! git push "$remote" "$sha:refs/heads/main"; then
			git fetch -q "$remote" "+refs/heads/main:refs/remotes/$remote/main"
			base=$(git rev-parse --verify "refs/remotes/$remote/main^{commit}")
			if git merge-base --is-ancestor "$base" "$sha"; then
				echo "land-push: pushing $(git rev-parse --short "$sha") to $remote failed, and not because its main moved: retry" >&2
				exit 1
			fi
			echo "land-push: $remote's main moved to $(git rev-parse --short "$base") during the checks: rebasing onto it" >&2
			return
		fi
	done
	landed=1
}
landing=$sha
fetched
unreverted
while :; do
	fetched
	if ! git merge-base --is-ancestor "$tip" "$sha"; then
		rebased
	fi
	judged
	pushed
	if [ "$landed" = 1 ]; then
		break
	fi
done
if [ "$sha" = "$landing" ]; then
	echo "land-push: main is $(git rev-parse --short "$sha") on ${remotes[*]}"
else
	echo "land-push: main is $(git rev-parse --short "$sha") on ${remotes[*]}, $(git rev-parse --short "$landing") rebased onto the main that moved: start again from jj new main@origin"
fi
