#!/usr/bin/env bash
# scripts/consumer-copy.sh <git-dir> <commit> <dest>: the tree of <commit> of the repository at <git-dir>, with every
# submodule at its gitlink, nested ones included, laid out at <dest> (which must not exist). Nothing is cloned or
# checked out: each tree is `git archive` of a store that holds its commit, so the copy is the commit's, whatever any
# checkout holds. A submodule's store is the local hub's (~/.local/var/hub/<name>.git) where it holds the gitlink's
# commit, else a bare mirror of the submodule's URL (.gitmodules) under ~/.cache/grizzle/<name>.git, cloned when it is
# missing and fetched when it lacks the commit: a cache made again whenever ~/.cache was wiped. <name> is the URL's
# last component less .git (grizzle, den, toolchain, qti-pie). Every submodule laid out is listed, one
# "<path> <name> <commit>" a line, in <dest>/.consumer-gitlinks, so a caller finds each vendored grizzle by name.
set -euo pipefail
(($# == 3)) || {
	echo "usage: scripts/consumer-copy.sh <git-dir> <commit> <dest>" >&2
	exit 2
}
hubs="$HOME/.local/var/hub"
mirrors="$HOME/.cache/grizzle"
root=$(git --git-dir="$1" rev-parse --verify "$2^{commit}")
dest=${3%/}
# Every command below is checked by hand (|| return 1, never set -e alone): a function called on the left of || runs
# with errexit off, and lay recurses so.

# store <name> <url> <commit>: a git dir holding <commit>, printed. A mirror is cloned beside its place and renamed into
# it whole, so a clone cut short is never taken for one.
store() {
	local name=$1 url=$2 commit=$3 dir making
	dir="$hubs/$name.git"
	if [ -d "$dir" ] && git --git-dir="$dir" cat-file -e "$commit^{commit}" 2> /dev/null; then
		echo "$dir"
		return
	fi
	dir="$mirrors/$name.git"
	if [ ! -d "$dir" ]; then
		making=$(mktemp -d "$mirrors/making-$name-XXXX") || return 1
		git clone -q --bare "$url" "$making/$name.git" || return 1
		mv -T "$making/$name.git" "$dir" 2> /dev/null || [ -d "$dir" ] || return 1
		rm -r -- "$making"
	fi
	git --git-dir="$dir" cat-file -e "$commit^{commit}" 2> /dev/null ||
		git --git-dir="$dir" fetch -q origin "$commit" 2> /dev/null ||
		git --git-dir="$dir" fetch -q origin '+refs/heads/*:refs/heads/*'
	git --git-dir="$dir" cat-file -e "$commit^{commit}" || {
		echo "consumer-copy: no store of $name holds $commit ($url)" >&2
		return 1
	}
	echo "$dir"
}

# lay <git-dir> <commit> <path>: the tree of <commit> at $dest/<path>, then each gitlink of its tree beneath it, each
# found by the tree's own gitlink entries and named by .gitmodules, whose entry each must have.
lay() {
	local dir=$1 commit=$2 at=$3 links paths mode type sub path key url name from
	mkdir -p "$dest/$at" || return 1
	git --git-dir="$dir" archive "$commit" | tar -x -C "$dest/$at" || return 1
	links=$(git --git-dir="$dir" ls-tree -r --full-tree "$commit") || return 1
	links=$(awk '$2 == "commit"' <<< "$links")
	[ -n "$links" ] || return 0
	paths=$(git --git-dir="$dir" config --blob "$commit:.gitmodules" --get-regexp '^submodule\..*\.path$') || {
		echo "consumer-copy: $commit has gitlinks and no readable .gitmodules" >&2
		return 1
	}
	while read -r mode type sub path; do
		key=$(awk -v p="$path" '$2 == p { print $1 }' <<< "$paths")
		if [ -z "$key" ] || ! url=$(git --git-dir="$dir" config --blob "$commit:.gitmodules" "${key%.path}.url"); then
			echo "consumer-copy: $commit's gitlink $path has no .gitmodules entry ($mode $type $sub)" >&2
			return 1
		fi
		name=$(basename "$url" .git)
		from=$(store "$name" "$url" "$sub") || return 1
		lay "$from" "$sub" "${at:+$at/}$path" || return 1
		echo "${at:+$at/}$path $name $sub" >> "$dest/.consumer-gitlinks" || return 1
	done <<< "$links"
}

mkdir -p "$(dirname "$dest")"
mkdir "$dest"
touch "$dest/.consumer-gitlinks"
lay "$1" "$root" ""
