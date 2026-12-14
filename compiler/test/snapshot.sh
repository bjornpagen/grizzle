#!/bin/bash
# A package built from its snapshot: the content-addressed build every compiler script shares (sourced by lib.sh, by
# snapshot-store.sh, which holds it, and by the build-what-you-touched scripts beside the gate). The caller sets:
#   cache          the store, ~/.cache/grizzle/idris-ttc: one directory per key, each a whole build
#   snapshot_root  a private directory on the same file system as compiler/ (a build moves in and out by rename)
#   build_id       the pinned Idris 2's identity (lib.sh)
#   keys           an associative array, a package's name to its key, filled in dependency order
#
# A build is of exactly the bytes its key names. `take_snapshot` copies the manifest and every source of its source
# directory into a private snapshot, keys the snapshot, and the build reads the snapshot alone: an edit, a rebase or a
# jj update of the checkout during the build changes neither what is built nor what it is stored under (a key taken
# from the checkout before a build that then read newer bytes stored one source's binaries under another's key, 14 Dec).
#
# The checkout's build directory moves into the snapshot, so Idris re-checks only what changed. Idris decides
# staleness by modification time, never by content, so a binary built from bytes an edit later replaced, with an
# older time than its binary, would pass for current. The build therefore keeps a copy of the exact sources it was
# built from (build/.sources); each snapshot source is compared with that copy: a source of the same bytes takes the
# copy's time (older than every binary built from it), and any other has its module's binaries deleted, so Idris's
# time rule answers exactly the byte rule.
#
# The store: an entry is published by one rename of a complete directory (every listed module's binary, its executable
# when the manifest names one, its sources' record) whose last file written, .key, names its key. The first complete
# writer wins; a later one discards its copy, never merging into or replacing a complete entry. A reader takes an
# entry only when its .key equals both the directory's name and the key it computed and the copy it made is complete;
# any other entry is absent (and said so), and the next writer sets it aside and publishes instead.

# The modules a manifest lists.
modules_of() {
	awk '{sub(/--.*/,"")} /^[ \t]*modules[ \t]*=/{l=1; sub(/^[ \t]*modules[ \t]*=/,"")} l && /^[ \t]*[a-z]+[ \t]*=/ && !/^[ \t]*modules/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$1"
}
# The packages a manifest depends on.
depends_of() {
	awk '{sub(/--.*/,"")} /^[ \t]*depends[ \t]*=/{l=1; sub(/^[ \t]*depends[ \t]*=/,"")} l && /^[ \t]*[a-z]+[ \t]*=/ && !/^[ \t]*depends/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$1"
}
# The executable a manifest builds, or nothing.
executable_of() {
	sed -n -e 's/--.*//' -e 's/^[[:space:]]*executable[[:space:]]*=[[:space:]]*"\{0,1\}\([^"[:space:]]*\)"\{0,1\}[[:space:]]*$/\1/p' "$1"
}
# The source directory a manifest states (every manifest of compiler/ states one).
sourcedir_of() {
	local s
	s=$(sed -n -e 's/--.*//' -e 's/^[[:space:]]*sourcedir[[:space:]]*=[[:space:]]*"\([^"]*\)"[[:space:]]*$/\1/p' "$1")
	if [ -z "$s" ]; then
		echo "idris: $1 states no sourcedir" >&2
		return 1
	fi
	echo "$s"
}
# sources_of <sourcedir>, run in a package's directory: its .idr files, NUL-separated and sorted (a package whose
# source directory is its own directory never reads its build directory's record of sources).
sources_of() {
	find "$1" -path ./build -prune -o -name '*.idr' -type f -print0 | sort -z
}
# key_of <snapshot> <manifest name>: the SHA-256 of the pinned Idris 2's identity, the manifest, each source's path and
# bytes, and the keys of the packages it depends on (every one built before it).
key_of() {
	local s=$1 name=$2 src d
	src=$(sourcedir_of "$s/$name")
	{
		echo "$build_id"
		cat "$s/$name"
		(cd "$s" && sources_of "$src" | xargs -0 -r sha256sum)
		for d in $(depends_of "$s/$name"); do echo "$d ${keys[$d]:-}"; done
	} | sha256sum | cut -c1-64
}
# complete <build> <manifest>: the build holds every listed module's binary, its executable when the manifest names
# one, and its sources' record.
complete() {
	local b=$1 ipkg=$2 module exe
	[ -d "$b/.sources" ] || return 1
	for module in $(modules_of "$ipkg"); do
		ls "$b"/ttc/*/"${module//.//}".ttc > /dev/null 2>&1 || return 1
	done
	exe=$(executable_of "$ipkg")
	[ -z "$exe" ] || [ -x "$b/exec/$exe" ]
}
# entry_is <entry> <key> <manifest>: the entry names its own key and is complete.
entry_is() {
	[ "$(cat "$1/.key" 2> /dev/null || true)" = "$2" ] && complete "$1" "$3"
}

snap=
# take_snapshot <dir> <manifest>: the package's snapshot, $snap, keyed $snap_key, holding the checkout's build (or the
# store's for that key, then $snap_cached is 1), reconciled with the snapshot's sources. The build is run in $snap
# and its output is $snap/build until give_back moves it back.
take_snapshot() {
	local dir=$1 name src f m
	name=$(basename "$2")
	src=$(sourcedir_of "$2")
	snap=$(mktemp -d "$snapshot_root/snap.XXXXXX")
	snap_from=$dir
	snap_name=$name
	cp "$2" "$snap/$name"
	(cd "$dir" && sources_of "$src" | xargs -0 -r cp --parents --preserve=timestamps -t "$snap")
	snap_key=$(key_of "$snap" "$name")
	if [ -d "$dir/build" ]; then mv -T "$dir/build" "$snap/build"; fi
	if restore; then
		snap_cached=1
	else
		snap_cached=0
		prune
	fi
	# A build with no record of the sources it was built from cannot be compared with them: built afresh.
	if [ -d "$snap/build" ] && [ ! -d "$snap/build/.sources" ]; then rm -rf "$snap/build"; fi
	if [ -d "$snap/build" ]; then
		while IFS= read -r -d '' f; do
			if cmp -s "$snap/$f" "$snap/build/.sources/$f"; then
				touch -r "$snap/build/.sources/$f" "$snap/$f"
			else
				m=${f#"$src"/}
				m=${m%.idr}
				rm -f "$snap"/build/ttc/*/"$m".tt[cm]
			fi
		done < <(cd "$snap" && sources_of "$src")
	fi
	record
}
# record: the snapshot's sources, as the build about to run reads them, merged into its build's record (a directory
# whose test packages share one build keeps each one's sources). Recorded before the build runs, so a build that
# fails partway leaves binaries each either of its record's bytes or older than them.
record() {
	local src
	src=$(sourcedir_of "$snap/$snap_name")
	mkdir -p "$snap/build/.sources"
	cp -a "$snap/$snap_name" "$snap/build/.sources/"
	(cd "$snap" && sources_of "$src" | xargs -0 -r cp -a --parents -t "$snap/build/.sources")
}
# restore: the store's entry for $snap_key as $snap/build, when it is that key's and complete (then 0); else 1.
restore() {
	local e="$cache/$snap_key" tmp
	[ -e "$e" ] || return 1
	if [ "$(cat "$e/.key" 2> /dev/null || true)" != "$snap_key" ]; then
		echo "idris: the stored build $snap_key does not name its own key (incomplete or another key's): not used" >&2
		return 1
	fi
	tmp=$(mktemp -d "$snap/restore.XXXXXX")
	if ! cp -a "$e/." "$tmp/" 2> /dev/null || ! entry_is "$tmp" "$snap_key" "$snap/$snap_name"; then
		echo "idris: the stored build $snap_key could not be restored whole: not used" >&2
		rm -rf "$tmp"
		return 1
	fi
	rm -rf "$snap/build"
	mv -T "$tmp" "$snap/build"
}
# prune: a build of other sources keeps only the binaries of modules its manifest lists, and no executable (an
# executable is built afresh on every miss: no binary of another source answers for this one).
prune() {
	local listed f m
	rm -f "$snap/build/.key"
	rm -rf "$snap/build/exec"
	[ -d "$snap/build/ttc" ] || return 0
	listed=" $(modules_of "$snap/$snap_name" | tr '\n' ' ') "
	while IFS= read -r f; do
		m=${f#"$snap"/build/ttc/*/}
		m=${m%.tt[cm]}
		m=${m//\//.}
		[[ "$listed" == *" $m "* ]] || rm -f "$f"
	done < <(find "$snap/build/ttc" -name '*.tt[cm]')
}
# publish: $snap/build stored under $snap_key, unless a complete entry already stands there.
publish() {
	local e="$cache/$snap_key" tmp bad
	if [ -e "$e" ]; then
		entry_is "$e" "$snap_key" "$snap/$snap_name" && return 0
		# Not its key's or not whole: set aside by one rename (no reader takes it meanwhile), then removed.
		bad=$(mktemp -u "$cache/.bad.XXXXXX")
		if mv -T "$e" "$bad" 2> /dev/null; then rm -rf "$bad"; fi
	fi
	tmp=$(mktemp -d "$cache/.tmp.XXXXXX")
	cp -a "$snap/build/." "$tmp/"
	rm -f "$tmp/.key"
	if ! complete "$tmp" "$snap/$snap_name"; then
		rm -rf "$tmp"
		echo "idris: $snap_name: its build is not whole, so it is not stored" >&2
		return 1
	fi
	# Written last: the entry's claim to its key.
	echo "$snap_key" > "$tmp/.key"
	# One rename: the first complete writer's entry stands; a rename onto it fails and this copy is discarded.
	mv -T "$tmp" "$e" 2> /dev/null || rm -rf "$tmp"
}
# give_back: the snapshot's build moved back into the checkout, the snapshot removed.
give_back() {
	[ -n "$snap" ] || return 0
	if [ -d "$snap/build" ]; then
		rm -rf "$snap_from/build"
		mv -T "$snap/build" "$snap_from/build"
	fi
	rm -rf "$snap"
	snap=
}
# build_snapshot <label> <dir> <manifest> <--build|--install>: the package snapshotted, said, built by the pinned
# Idris 2 ($idris2) in its snapshot, and every listed module required (idris2 0.8 exits 0 when an import is not found,
# so each module's binary is required). Its build stays in the snapshot: the caller runs what it must, then publishes
# and gives it back.
build_snapshot() {
	local label=$1 module
	take_snapshot "$2" "$3"
	if [ "$snap_cached" = 1 ]; then echo "idris: $label (cached $snap_key)"; else echo "idris: $label"; fi
	(cd "$snap" && "$idris2" "$4" "$snap_name" < /dev/null)
	for module in $(modules_of "$snap/$snap_name"); do
		if ! ls "$snap"/build/ttc/*/"${module//.//}".ttc > /dev/null 2>&1; then
			echo "idris: $label: $module was not built" >&2
			exit 1
		fi
	done
}
