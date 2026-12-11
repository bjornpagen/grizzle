#!/usr/bin/env bash
# scripts/land-push.sh <commit>: land <commit> on main at hub then origin, fast-forward only. The one way a commit
# lands on main: plain `git push` refuses a non-fast-forward; `jj git push` does not (it force-pushes a bookmark that
# moved sideways, which dropped four landed commits on 2026-12-10). Run it from the lane's own workspace, whose
# scripts/ holds it: it reads and pushes the repository of the current directory.
set -euo pipefail
(($# == 1)) || {
	echo "usage: scripts/land-push.sh <commit>" >&2
	exit 2
}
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
	done
done
for remote in "${remotes[@]}"; do
	git push "$remote" "$sha:refs/heads/main"
done
echo "land-push: main is $(git rev-parse --short "$sha") on ${remotes[*]}"
