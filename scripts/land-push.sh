#!/usr/bin/env bash
# scripts/land-push.sh <commit>: land <commit> on main (grizzle's trunk) fast-forward only — to hub alone when the hub
# is its door (metis-box.door=true or remote.origin.pushurl=no-push, so the hub's pre-receive runs scripts/hub-door.sh
# and publishes main to GitHub atomically), or to hub then origin before the hub becomes a door.
# The one way a commit lands on main: plain `git push` refuses a non-fast-forward; `jj git push` does not (it force-pushes a bookmark that
# moved sideways, which dropped four landed commits on 2026-12-10). Run it from the lane's own workspace, whose
# scripts/ holds it: it reads and pushes the repository of the current directory, never the store checkout its
# workspaces are linked to (scripts/tree.sh laneTree).
# main moves faster than one round of checks, so a landing that loses the race lands anyway: when main has moved past
# the commit's base, land-push rebases the lane's commits onto it in the lane's working tree, checks the rebased tree
# whole again, writes a tree-keyed landing receipt (~/.cache/grizzle/gate-receipts), and pushes that, round after round
# until a push lands. A rebase that conflicts stops it: the working tree is left at the lane's commit as it was, the
# conflicting files are named, and it exits 1. Only a tree every check checked is ever pushed.
set -euo pipefail
(($# == 1)) || {
	echo "usage: scripts/land-push.sh <commit>" >&2
	exit 2
}
hubIsDoor() {
	local hubUrl
	if hubUrl=$(git remote get-url hub 2> /dev/null) && [ -d "$hubUrl" ] &&
		[ "$(git --git-dir="$hubUrl" config --bool --get metis-box.door 2> /dev/null || true)" = true ]; then
		return 0
	fi
	[ "$(git config --get remote.origin.pushurl 2> /dev/null || true)" = no-push ]
}
# The rules that check a landing are main's, never a lane's older copy: a lane whose workspace predates a new check
# (2026-12-13: two landings passed without the Idris gate their land-push.sh did not yet hold) runs main's land-push.sh,
# tree.sh and land-policy.sh, fetched from hub (when it is a door) or origin, in their place. GRIZZLE_LAND_PUSH_SELF marks
# the copy already running main's.
if [ "${GRIZZLE_LAND_PUSH_SELF:-}" != main ]; then
	if hubIsDoor; then
		selfRemote=hub
	else
		selfRemote=origin
	fi
	git fetch -q "$selfRemote" "+refs/heads/main:refs/remotes/$selfRemote/main"
	current=$(mktemp -d)
	git show "refs/remotes/$selfRemote/main:scripts/land-push.sh" > "$current/land-push.sh"
	git show "refs/remotes/$selfRemote/main:scripts/tree.sh" > "$current/tree.sh"
	if git cat-file -e "refs/remotes/$selfRemote/main:scripts/land-policy.sh" 2> /dev/null; then
		git show "refs/remotes/$selfRemote/main:scripts/land-policy.sh" > "$current/land-policy.sh"
	fi
	chmod +x "$current/land-push.sh"
	GRIZZLE_LAND_PUSH_SELF=main GRIZZLE_LAND_PUSH_TMP="$current" exec "$current/land-push.sh" "$@"
fi
# Every scratch path this landing made, deleted however it ends.
scratch=()
if [ -n "${GRIZZLE_LAND_PUSH_TMP:-}" ]; then
	scratch+=("$GRIZZLE_LAND_PUSH_TMP")
fi
scrub() {
	local p
	for p in "${scratch[@]}"; do
		[ ! -e "$p" ] || rm -r -f -- "$p"
	done
}
trap scrub EXIT
trap 'exit 143' HUP INT TERM
selfDir=$(dirname -- "$0")
# shellcheck source=scripts/tree.sh
. "$selfDir/tree.sh"
if [ ! -f "$selfDir/land-policy.sh" ]; then
	git show refs/remotes/origin/main:scripts/land-policy.sh > "$selfDir/land-policy.sh"
fi
# shellcheck source=scripts/land-policy.sh
. "$selfDir/land-policy.sh"
laneTree land-push.sh
sha=$(git rev-parse --verify "$1^{commit}")
if hubIsDoor; then
	remotes=(hub)
else
	remotes=(hub origin)
fi
# The branch it lands on: main, grizzle's trunk and its one branch (next, v2's, was merged into it and deleted). A
# landing runs no consumer leg.
branch=main
# Each round, every remote is fetched and every check passes before any receipt is written or any push runs, so a
# refusal leaves every remote as it was. Commit-level invariants (non-empty messages, zero .jjconflict* or
# JJ-CONFLICT-README paths, valid ancestor Undoes: trailers, and valid Neon-review: trailers on commits touching
# packages/*/src/, compiler/src/ or compiler/grizzle.ipkg — multiple commits of one cohesive slice may share one
# answered review.md) live in scripts/land-policy.sh so scripts/hub-door.sh enforces the exact same rules at the hub.
# fetched: every remote's main read into its tracking ref by an explicit refspec and named by its full ref, so neither a
# remote's fetch configuration nor a local branch or tag named <remote>/main can stand in for it; and `tip`, the newest
# of them, which every other descends to. Remotes whose main branches have diverged are refused: no rebase serves both.
fetched() {
	local remote base
	tip=
	for remote in "${remotes[@]}"; do
		git remote get-url "$remote" > /dev/null
		git fetch -q "$remote" "+refs/heads/$branch:refs/remotes/$remote/$branch"
		base=$(git rev-parse --verify "refs/remotes/$remote/$branch^{commit}")
		if [ -z "$tip" ] || git merge-base --is-ancestor "$tip" "$base"; then
			tip=$base
		elif ! git merge-base --is-ancestor "$base" "$tip"; then
			echo "land-push: ${remotes[*]} hold $branch branches that have diverged (at $(git rev-parse --short "$tip") and $(git rev-parse --short "$base")): no rebase lands on both; tell the main session" >&2
			exit 1
		fi
	done
}
# owned: the lane's working tree is the commit's: every tracked file and submodule as <commit> holds them, and no
# untracked file .gitignore does not name, so every run the lane made of its tree (scripts/gate.sh among them) checked
# exactly what lands, never an edit or a file beside it that the commit lacks. It holds before a rebase moves the tree,
# so the rebase carries nothing of the lane's beside the commit, and after, so the checks check the rebased commit.
owned() {
	local untracked
	untracked=$(git -C "$top" ls-files --others --exclude-standard)
	if ! git -C "$top" diff --quiet "$sha" -- || [ -n "$untracked" ]; then
		echo "land-push: the working tree is not $(git rev-parse --short "$sha")'s, so no run of it checked what lands: check out the commit (jj new $(git rev-parse --short "$sha")), then retry" >&2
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
		echo "land-push: $branch moved to $(git rev-parse --short "$tip"), and rebasing $(git rev-parse --short "$old") onto it conflicts in:" >&2
		while IFS= read -r p; do
			echo "  $p" >&2
		done <<< "$conflicts"
		echo "land-push: the working tree is $(git rev-parse --short "$old")'s again: resolve it in jj (jj git fetch; jj rebase -b @ -o main@origin), gate, then retry" >&2
		exit 1
	fi
	sha=$(git -C "$top" rev-parse HEAD)
	echo "land-push: $branch moved to $(git rev-parse --short "$tip"): rebased $(git rev-parse --short "$old") onto it as $(git rev-parse --short "$sha"), checking it again" >&2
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
# diff says so (2026-12-12: COPY-ENGINE's step 2, recovered onto main, undid f1c178e8's catch path in wire/session.ts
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
				if grep -qx "$x" <<< "$stack"; then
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
				if grep -qx "$x" <<< "$named"; then
					requiredUndoes[$x]=1
				else
					echo "land-push: $(git rev-parse --short "$c") undoes $undoneCount hunk(s) of $(git log -1 --format='%h (%s)' "$x" | cut -c1-100) in $f, landed after its change was begun, and does not name it" >&2
					silent=1
				fi
			fi
		done
	done < <(git diff --no-renames --no-ext-diff -U0 "$c^" "$c" | awk '
		/^diff --git/ { file = ""; next }
		/^--- a\// { file = substr($0, 7); next }
		/^@@/ && file != "" { split($2, a, ","); s = substr(a[1], 2); n = (a[2] == "") ? 1 : a[2]; if (n > 0) print file "\t" s "\t" n }')
}
# unreverted: every commit of the landing as the lane made it (landing, before any rebase of land-push's own, which
# merges and undoes nothing) passes unrevertedSilently; a refusal names each undone hunk's file and landed commit.
# Records any post-author undone commits verified under Undoes: in `undoesCsv` for the landing receipt.
unreverted() {
	local base stack c
	silent=0
	declare -A requiredUndoes=()
	base=$(git merge-base "$tip" "$landing")
	stack=$(git rev-list "$base..$landing")
	for c in $stack; do
		unrevertedSilently "$c" "$stack"
	done
	if [ "$silent" != 0 ]; then
		echo "land-push: a rebase or a restore undid landed work above: put it back (jj restore --from main@origin <file>, then redo your own edit), or, if the undo is meant, add one \`Undoes: <commit>\` trailer per commit named, then retry" >&2
		exit 1
	fi
	if ((${#requiredUndoes[@]} == 0)); then
		undoesCsv=none
	else
		undoesCsv=$(printf '%s\n' "${!requiredUndoes[@]}" | sort -u | paste -sd, -)
	fi
}
# checked: every commit between each remote's main and sha passes the landing policy (scripts/land-policy.sh: non-empty
# message, zero jj conflict-side paths, valid ancestor Undoes: trailers, and valid Neon-review: trailers on commits
# touching packages/*/src/, compiler/src/ or compiler/grizzle.ipkg); the working tree is the commit's before and after
# the checks; every package's typecheck, every package's lint, the dead-code scan, the format check, the workspace gate,
# the Idris gate and every unit property (test/unit) pass on it; and a tree-keyed landing receipt is written for sha's
# tree so the hub door (scripts/hub-door.sh) admits it. Every remote's main is an ancestor of sha, so the push is a
# fast-forward of what was checked.
checked() {
	local remote base policyWork
	mkdir -p "${XDG_CACHE_HOME:-$HOME/.cache}"
	policyWork=$(mktemp -d "${XDG_CACHE_HOME:-$HOME/.cache}/land-push-policy.XXXXXX")
	scratch+=("$policyWork")
	for remote in "${remotes[@]}"; do
		base=$(git rev-parse --verify "refs/remotes/$remote/$branch^{commit}")
		if ! git merge-base --is-ancestor "$base" "$sha"; then
			echo "land-push: $remote/$branch ($(git rev-parse --short "$base")) is not an ancestor of $(git rev-parse --short "$sha"): fetch, rebase onto it, gate, retry" >&2
			exit 1
		fi
		grizzle_check_range "land-push" "$base" "$sha" "$policyWork" || exit 1
	done
	rm -r -- "$policyWork"
	owned
	# Every package's typecheck, every package's lint, the dead-code scan, the format check, the workspace gate (every
	# tsconfig's plugin block, the Effect-free packages, the tree's file names) and the Idris gate (the compiler
	# built --total and its tests run, its structural rules held) hold the tree that lands,
	# so no lane lands a lint red by running one package's lint alone (2026-12-11: ca8d8066 landed an engine no-shadow red
	# that root oxlint does not see), nor a type error past a provisional check (2026-12-11: f5278a42 landed three unused
	# imports the types daemon's /check passed). Turbo's shared cache answers at once for a tree any run already checked,
	# and a rebased tree's checks rerun only what main's commits changed: every task's key holds every file its command
	# reads, the toolchain and the lockfile's tools among them (turbo.json typecheck's description), so a cache hit is the
	# pass of this tree under these tools.
	if ! "$top/node_modules/.bin/toolchain-turbo" run typecheck oxlint dead-code format workspace-gate idris --filter='./packages/*' \
		--filter=// --continue=dependencies-successful --output-logs=errors-only; then
		echo "land-push: typecheck, lint, dead-code, format, the workspace gate or the Idris gate (compiler/test/build.sh) fails on $(git rev-parse --short "$sha"): fix it, then retry" >&2
		exit 1
	fi
	# Every unit property holds the tree that lands: every property of test/unit, the repository's own (test/unit/dev: the
	# rules the settled decisions hold, no optional member past its bound, no old name, every reference live, the package as
	# a consumer takes it, land-push's and gate.sh's own) and every package's (run, cli, schema, oracle, ...), run by the
	# tree's own runner, which answers a property whose verdict key holds a pass at once. None needs a database. A
	# repository property ran only in the full suite until 2026-12-12, so two landings broke the settled no-optional rule
	# (06ff8e15; 0824dadf); and while only test/unit/dev ran here, a lease cutover (be664c59, 14 Dec) passed this script
	# with test/unit/run/protocol.test.ts red. The whole tier runs in about 15 s. The runner names each failing property.
	local gateTmp="$HOME/.cache/grizzle/gate-tmp" gateQti="$HOME/.cache/grizzle/qti"
	mkdir -p "$gateTmp"
	if ! (
		cd "$top" &&
			TMPDIR="$gateTmp" \
			GRIZZLE_QTI_V1_ARCHIVE="$gateQti/v1-archive" \
			GRIZZLE_QTI_C4_BUNDLE="$gateQti/c4-bundle" \
			node_modules/.bin/toolchain-test run test/unit
	); then
		echo "land-push: a unit property (test/unit) fails on $(git rev-parse --short "$sha"), its property named above: fix it, then retry" >&2
		exit 1
	fi
	owned
	grizzle_write_receipt "$sha" "$undoesCsv"
}
# pushed: sha pushed to every remote's main in order, fast-forward only, `landed` set to 1. A push refused because that
# remote's main moved meanwhile (another lane landed between the checks and the push) sets it to 0, for another round;
# any other failure leaves the remote's main an ancestor of sha and exits. It is never called as a condition, so set -e
# holds in it.
pushed() {
	local remote base
	landed=0
	for remote in "${remotes[@]}"; do
		if ! git push "$remote" "$sha:refs/heads/$branch"; then
			git fetch -q "$remote" "+refs/heads/$branch:refs/remotes/$remote/$branch"
			base=$(git rev-parse --verify "refs/remotes/$remote/$branch^{commit}")
			if git merge-base --is-ancestor "$base" "$sha"; then
				echo "land-push: pushing $(git rev-parse --short "$sha") to $remote failed, and not because its $branch moved: retry" >&2
				exit 1
			fi
			echo "land-push: $remote's $branch moved to $(git rev-parse --short "$base") during the checks: rebasing onto it" >&2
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
	checked
	pushed
	if [ "$landed" = 1 ]; then
		break
	fi
done
if [ "$sha" = "$landing" ]; then
	echo "land-push: $branch is $(git rev-parse --short "$sha") on ${remotes[*]}"
else
	echo "land-push: $branch is $(git rev-parse --short "$sha") on ${remotes[*]}, $(git rev-parse --short "$landing") rebased onto the $branch that moved: start again from jj new main@origin"
fi
