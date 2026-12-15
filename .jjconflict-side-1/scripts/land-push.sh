#!/usr/bin/env bash
# scripts/land-push.sh <commit>: land <commit> on next (grizzle v2's branch) at hub then origin, fast-forward only.
# The one way a commit lands on next: plain `git push` refuses a non-fast-forward; `jj git push` does not (it force-pushes a bookmark that
# moved sideways, which dropped four landed commits on 2026-12-10). Run it from the lane's own workspace, whose
# scripts/ holds it: it reads and pushes the repository of the current directory, never the store checkout its
# workspaces are linked to (scripts/tree.sh laneTree).
# next moves faster than one round of checks, so a landing that loses the race lands anyway: when next has moved past
# the commit's base, land-push rebases the lane's commits onto it in the lane's working tree, checks the rebased tree
# whole again, and pushes that, round after round until a push lands. A rebase that conflicts stops it: the working tree
# is left at the lane's commit as it was, the conflicting files are named, and it exits 1. Only a tree every check checked
# is ever pushed.
set -euo pipefail
(($# == 1)) || {
	echo "usage: scripts/land-push.sh <commit>" >&2
	exit 2
}
# The rules that check a landing are next's, never a lane's older copy: a lane whose workspace predates a new check
# (2026-12-13: two landings passed without the Idris gate their land-push.sh did not yet hold) runs next's land-push.sh
# and tree.sh, fetched from origin, in their place. GRIZZLE_LAND_PUSH_SELF marks the copy already running next's.
if [ "${GRIZZLE_LAND_PUSH_SELF:-}" != next ]; then
	git fetch -q origin "+refs/heads/next:refs/remotes/origin/next"
	current=$(mktemp -d)
	git show refs/remotes/origin/next:scripts/land-push.sh > "$current/land-push.sh"
	git show refs/remotes/origin/next:scripts/tree.sh > "$current/tree.sh"
	chmod +x "$current/land-push.sh"
	GRIZZLE_LAND_PUSH_SELF=next exec "$current/land-push.sh" "$@"
fi
# shellcheck source=scripts/tree.sh
. "$(dirname -- "$0")/tree.sh"
laneTree land-push.sh
sha=$(git rev-parse --verify "$1^{commit}")
remotes=(hub origin)
# The branch it lands on: next, grizzle v2's, which no consumer pins before the cutover, so a landing runs no consumer
# leg.
branch=next
# Each round, every remote is fetched and every check passes before any push, so a refusal leaves both remotes as they
# were.
# A jj-conflicted commit materializes in git as a tree of .jjconflict-* side directories; never land one, nor any
# commit between a remote's next and <commit> (2026-12-10: 2d3a3fb7 landed with 18,977 such files). Each listing and
# count is a plain assignment, never a condition or a loop's word list, so under set -e a failing git aborts the landing
# rather than reading as "none": grep reads the whole listing (no -q: under pipefail, grep -q exiting early SIGPIPEs
# ls-tree, which let 8456487c, 22,197 such paths, through on 2026-12-10), -z keeps git from quoting a path, -t lists
# the side directories themselves, --full-tree lists the whole tree from any directory, and only a count of exactly 0
# passes.
# A commit that touches packages/*/src or anything under compiler/ lands only with a Neon review of it: each `Neon-review: <path>` trailer its
# message carries (git's trailers; one or more, every one must pass) names, relative to ~/.cache/grizzle/research and
# without `..`, one of:
# - an answered review: a non-empty review.md whose directory's call.log (neon-call's `<dir> <finish_reason> <chars>
#   <usd>`) ends `stop` with chars above 0, or a non-empty combined.md whose directory's last continuation
#   (cont-<n>, n greatest) has such a call.log;
# - an exhausted record, a file named exhausted.md (the neon-review skill's status=exhausted: the slice stayed empty
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
#   after recovery), whose first line is `Status: exhausted` and which names the tests that cover its question, one
#   `Covered-by: <path>` line each, at least one, every path a *.test.ts file in the commit's tree.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
#   after recovery), whose first line is `Status: exhausted`, which states the exact question its calls asked
#   (`Question: <text>`) and those calls (`Calls: <text>`), and which names the tests that cover that question, one
#   `Covered-by: <path>` line each, at least one. Every path is a *.test.ts file in the commit's tree, or an Idris test
#   package in it (compiler/<dir>/test/<name>.ipkg) that the commit's compiler/test/tests.list registers `run` or
#   `proved`, so the Idris gate below runs or proves it on these bits: a `built` tool, an unlisted manifest, a missing
#   path or any other file is no cover. Exhaustion is no approval: the record only names what the landing gate itself
#   then holds, and an answered review's unaddressed findings are never waived by one.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# A commit that touches no packages/*/src path and nothing under compiler/ (docs, tests, formatting) needs no trailer.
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		tests=$(sed -n 's/^Covered-by: *//p' "$file")
		[ -n "$tests" ] || return 1
		while IFS= read -r t; do
			[[ "$t" == *.test.ts ]] && git cat-file -e "$c:$t" 2> /dev/null || return 1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		[ -n "$(sed -n 's/^Question: *//p' "$file" | tr -d '[:space:]')" ] || return 1
		[ -n "$(sed -n 's/^Calls: *//p' "$file" | tr -d '[:space:]')" ] || return 1
		tests=$(sed -n 's/^Covered-by: *//p' "$file")
		[ -n "$tests" ] || return 1
		while IFS= read -r t; do
			git cat-file -e "$c:$t" 2> /dev/null || return 1
			case "$t" in
			*.test.ts) ;;
			compiler/*/test/*.ipkg)
				git show "$c:compiler/test/tests.list" | awk -v p="${t#compiler/}" '$1 == p && ($2 == "run" || $2 == "proved") { f = 1 } END { exit !f }' || return 1
				;;
			*) return 1 ;;
			esac
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		done <<< "$tests"
		;;
	*) return 1 ;;
	esac
}
# fetched: every remote's next read into its tracking ref by an explicit refspec and named by its full ref, so neither a
# remote's fetch configuration nor a local branch or tag named <remote>/next can stand in for it; and `tip`, the newest
# of them, which every other descends to. Remotes whose next branches have diverged are refused: no rebase serves both.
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
# dependencies installed as it holds them when next moved them. A conflict aborts the rebase, which leaves the working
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
		echo "land-push: the working tree is $(git rev-parse --short "$old")'s again: resolve it in jj (jj git fetch; jj rebase -b @ -o next@origin), gate, then retry" >&2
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
		echo "land-push: a rebase or a restore undid landed work above: put it back (jj restore --from next@origin <file>, then redo your own edit), or, if the undo is meant, add one \`Undoes: <commit>\` trailer per commit named, then retry" >&2
		exit 1
	fi
}
# checked: every commit between each remote's next and sha carries its message, holds no jj conflict side and, touching
# packages/*/src, names its Neon review; the working tree is the commit's; and every package's typecheck, every
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
# package's lint, the dead-code scan, the format check and every repository property (test/unit/dev) pass on it. Every remote's next is an ancestor of sha, so the
=======
# package's lint, the dead-code scan, the format check and every unit property (test/unit) pass on it. Every remote's next is an ancestor of sha, so the
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
# package's lint, the dead-code scan, the format check and every unit property (test/unit) pass on it. Every remote's next is an ancestor of sha, so the
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
# package's lint, the dead-code scan, the format check and every unit property (test/unit) pass on it. Every remote's next is an ancestor of sha, so the
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
# package's lint, the dead-code scan, the format check and every unit property (test/unit) pass on it. Every remote's next is an ancestor of sha, so the
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# push is a fast-forward of what was checked.
checked() {
	local remote base commits c message listing n changed touched reviews r
	for remote in "${remotes[@]}"; do
		base=$(git rev-parse --verify "refs/remotes/$remote/$branch^{commit}")
		if ! git merge-base --is-ancestor "$base" "$sha"; then
			echo "land-push: $remote/$branch ($(git rev-parse --short "$base")) is not an ancestor of $(git rev-parse --short "$sha"): fetch, rebase onto it, gate, retry" >&2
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
			touched=$(grep -c -E '^(packages/[^/]+/src/|compiler/)' <<< "$changed" || true)
			if [ "$touched" != 0 ]; then
				reviews=$(git log -1 --format='%(trailers:key=Neon-review,valueonly)' "$c")
				if [ -z "$(tr -d '[:space:]' <<< "$reviews")" ]; then
					echo "land-push: $(git rev-parse --short "$c") touches packages/*/src or compiler/ and carries no Neon-review trailer: review the diff with Neon (the neon-review skill), add \`Neon-review: <path>\` (relative to $research) to its message, then retry" >&2
					exit 1
				fi
				while IFS= read -r r; do
					[ -n "$r" ] || continue
					if ! reviewed "$c" "$r"; then
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						echo "land-push: $(git rev-parse --short "$c") names Neon-review: $r, which is neither an answered review (a non-empty review.md or combined.md whose call ended stop) nor an exhausted record (exhausted.md, Status: exhausted, Covered-by: <test> lines naming tests in the commit): recover the slice per the neon-review skill, fix the trailer, then retry" >&2
=======
						echo "land-push: $(git rev-parse --short "$c") names Neon-review: $r, which is neither an answered review (a non-empty review.md or combined.md whose call ended stop) nor an exhausted record (exhausted.md: first line Status: exhausted, then Question: <the question its calls asked>, Calls: <the calls and how each ended>, and Covered-by: <test> lines naming tests in the commit): recover the slice per the neon-review skill, fix the trailer, then retry" >&2
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
						echo "land-push: $(git rev-parse --short "$c") names Neon-review: $r, which is neither an answered review (a non-empty review.md or combined.md whose call ended stop) nor an exhausted record (exhausted.md: first line Status: exhausted, then Question: <the question its calls asked>, Calls: <the calls and how each ended>, and Covered-by: <test> lines naming tests in the commit): recover the slice per the neon-review skill, fix the trailer, then retry" >&2
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						echo "land-push: $(git rev-parse --short "$c") names Neon-review: $r, which is neither an answered review (a non-empty review.md or combined.md whose call ended stop) nor an exhausted record (exhausted.md: first line Status: exhausted, then Question: <the question its calls asked>, Calls: <the calls and how each ended>, and Covered-by: <test> lines naming tests in the commit): recover the slice per the neon-review skill, fix the trailer, then retry" >&2
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						echo "land-push: $(git rev-parse --short "$c") names Neon-review: $r, which is neither an answered review (a non-empty review.md or combined.md whose call ended stop) nor an exhausted record (exhausted.md: first line Status: exhausted, then Question: <the question its calls asked>, Calls: <the calls and how each ended>, and Covered-by: <test> lines naming tests in the commit): recover the slice per the neon-review skill, fix the trailer, then retry" >&2
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						exit 1
					fi
				done <<< "$reviews"
			fi
		done
	done
	owned
	# Every package's typecheck, every package's lint, the dead-code scan, the format check, the workspace gate (every
	# tsconfig's plugin block, the Effect-free packages, the tree's file names) and the Idris gate (every compiler package
	# built --total and its tests run, its structural rules held) hold the tree that lands,
	# so no lane lands a lint red by running one package's lint alone (2026-12-11: ca8d8066 landed an engine no-shadow red
	# that root oxlint does not see), nor a type error past a provisional check (2026-12-11: f5278a42 landed three unused
	# imports the types daemon's /check passed). Turbo's shared cache answers at once for a tree any run already checked,
	# and a rebased tree's checks rerun only what next's commits changed: every task's key holds every file its command
	# reads, the toolchain and the lockfile's tools among them (turbo.json typecheck's description), so a cache hit is the
	# pass of this tree under these tools.
	if ! "$top/node_modules/.bin/toolchain-turbo" run typecheck oxlint dead-code format workspace-gate idris --filter='./packages/*' \
		--filter=// --continue=dependencies-successful --output-logs=errors-only; then
		echo "land-push: typecheck, lint, dead-code, format, the workspace gate or the Idris gate (compiler/test/build.sh) fails on $(git rev-parse --short "$sha"): fix it, then retry" >&2
		exit 1
	fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	# Every repository property holds the tree that lands: every property of test/unit/dev, the rules the settled decisions
	# hold (no optional member past its bound, no old name, every reference live, the package as a consumer takes it) and
	# land-push's and gate.sh's own, run by the tree's own runner, which answers a property whose verdict key holds a pass
	# at once. A repository property ran only in the full suite until 2026-12-12, so two landings broke the settled no-optional rule and
	# landed (06ff8e15; 0824dadf, 336 optional members past the bound of 333). The runner names each failing property.
	if ! (cd "$top" && node_modules/.bin/toolchain-test run test/unit/dev); then
		echo "land-push: a repository property (test/unit/dev) fails on $(git rev-parse --short "$sha"), its property named above: fix it, then retry" >&2
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	# Every unit property holds the tree that lands: every property of test/unit, the repository's own (test/unit/dev: the
	# rules the settled decisions hold, no optional member past its bound, no old name, every reference live, the package as
	# a consumer takes it, land-push's and gate.sh's own) and every package's (run, cli, schema, oracle, ...), run by the
	# tree's own runner, which answers a property whose verdict key holds a pass at once. None needs a database. A
	# repository property ran only in the full suite until 2026-12-12, so two landings broke the settled no-optional rule
	# (06ff8e15; 0824dadf); and while only test/unit/dev ran here, a lease cutover (be664c59, 14 Dec) passed this script
	# with test/unit/run/protocol.test.ts red. The whole tier runs in about 15 s. The runner names each failing property.
	if ! (cd "$top" && node_modules/.bin/toolchain-test run test/unit); then
		echo "land-push: a unit property (test/unit) fails on $(git rev-parse --short "$sha"), its property named above: fix it, then retry" >&2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		exit 1
	fi
}
# Every scratch path this landing made, deleted however it ends.
scratch=()
scrub() {
	local p
	for p in "${scratch[@]}"; do
		[ ! -e "$p" ] || rm -r -f -- "$p"
	done
}
trap scrub EXIT
trap 'exit 143' HUP INT TERM
# pushed: sha pushed to every remote's next in order, fast-forward only, `landed` set to 1. A push refused because that
# remote's next moved meanwhile (another lane landed between the checks and the push) sets it to 0, for another round;
# any other failure leaves the remote's next an ancestor of sha and exits. It is never called as a condition, so set -e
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
	echo "land-push: $branch is $(git rev-parse --short "$sha") on ${remotes[*]}, $(git rev-parse --short "$landing") rebased onto the $branch that moved: start again from jj new next@origin"
fi
