#!/usr/bin/env bash
# scripts/land-push.sh <commit>: land <commit> on main at hub then origin, fast-forward only. The one way a commit
# lands on main: plain `git push` refuses a non-fast-forward; `jj git push` does not (it force-pushes a bookmark that
# moved sideways, which dropped four landed commits on 2026-12-10). Run it from the lane's own workspace, whose
# scripts/ holds it: it reads and pushes the repository of the current directory, never the store checkout its
# workspaces are linked to (scripts/tree.sh laneTree).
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
# Every remote is fetched and every check passes before any push, so a refusal leaves both remotes as they were.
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
for remote in "${remotes[@]}"; do
	git remote get-url "$remote" > /dev/null
	# The remote's main read into its tracking ref by an explicit refspec and named by its full ref, so neither a remote's
	# fetch configuration nor a local branch or tag named <remote>/main can stand in for it.
	git fetch -q "$remote" "+refs/heads/main:refs/remotes/$remote/main"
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
# What lands is what the lane's working tree holds: every tracked file and submodule as <commit> holds them, and no
# untracked file .gitignore does not name, so every run the lane made of its tree (scripts/gate.sh among them) judged
# exactly what lands, never an edit or a file beside it that the commit lacks.
untracked=$(git -C "$top" ls-files --others --exclude-standard)
if ! git -C "$top" diff --quiet "$sha" -- || [ -n "$untracked" ]; then
	echo "land-push: the working tree is not $(git rev-parse --short "$sha")'s, so no run of it judged what lands: check out the commit (jj new $(git rev-parse --short "$sha")), then retry" >&2
	exit 1
fi
# Every package's typecheck, every package's lint, the dead-code scan and the format check judge the tree that lands, so
# no lane lands a lint red by running one package's lint alone (2026-12-11: ca8d8066 landed an engine no-shadow red that
# root oxlint does not see), nor a type error past a provisional check (2026-12-11: f5278a42 landed three unused imports
# the types daemon's /check passed). Turbo's shared cache answers at once for a tree any run already judged.
if ! "$top/node_modules/.bin/toolchain-turbo" run typecheck oxlint dead-code format --filter='./packages/*' --filter=// \
	--continue=dependencies-successful --output-logs=errors-only; then
	echo "land-push: typecheck, lint, dead-code or format fails on $(git rev-parse --short "$sha"): fix it, then retry" >&2
	exit 1
fi
for remote in "${remotes[@]}"; do
	git push "$remote" "$sha:refs/heads/main"
done
echo "land-push: main is $(git rev-parse --short "$sha") on ${remotes[*]}"
