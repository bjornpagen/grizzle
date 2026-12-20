#!/bin/bash
# A package built from its snapshot: the content-addressed build every compiler script shares (sourced by lib.sh, by
# snapshot-store.sh, which holds it, and by the build-what-you-touched scripts beside the gate). The caller sets:
#   cache          the store, ~/.cache/grizzle/idris-ttc: one directory per key, each a whole build
#   snapshot_root  a private directory on the same file system as compiler/ (a build moves in and out by rename)
#   build_id       the pinned Idris 2's identity (lib.sh)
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
#
# Sealed: publish seals each build it stores (.seal: its key, then the mode and SHA-256 of every file it holds), and
# stores none whose binary or launcher names a path into a snapshot or its checkout, so every entry runs from any
# checkout. A reader takes an entry only when its copy is exactly what it sealed and its executables' interpreter is
# there; a copy that is not what it sealed is replaced by the next publish of its key, and only of its key.
#
# Bounded: every publish enforces a byte budget over the store (storeMaxBytesDefault, overridable via
# GRIZZLE_SNAPSHOT_MAX_BYTES) under an exclusive store writer lock (.writer.lock, never blocking warm reads): dead-PID
# staging residuals are reclaimed, entries outside the working set (stamped longer than storeWindowSeconds ago) are
# evicted least-recently-used first BEFORE copying until used + incoming fits within the budget, and if the build
# exceeds the budget or protected/held entries prevent freeing enough bytes, cache insertion is skipped cleanly without
# copying or failing the caller's private build. Independently, every publish preserves the hard file-system free-space
# floor (evict, exit 75); an entry a reader holds (its shared lock) is never evicted, and an evicted one is renamed to
# a tombstone under its exclusive lock before it is removed.

# The modules a manifest lists.
modules_of() {
	if [[ $1 == */tests.list ]]; then
		awk '{for (i=4; i<=NF; ++i) print $i}' "$1" | sort -u
		return
	fi
	awk '{sub(/--.*/,"")} /^[ \t]*modules[ \t]*=/{l=1; sub(/^[ \t]*modules[ \t]*=/,"")} l && /^[ \t]*[a-z]+[ \t]*=/ && !/^[ \t]*modules/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$1"
}
# Every executable required before the snapshot may be published.
executables_of() {
	if [[ $1 == */tests.list ]]; then
		awk '$3 != "-" {print $3}' "$1"
		return
	fi
	sed -n -e 's/--.*//' -e 's/^[[:space:]]*executable[[:space:]]*=[[:space:]]*"\{0,1\}\([^"[:space:]]*\)"\{0,1\}[[:space:]]*$/\1/p' "$1"
}
# sources_of <sourcedir>, run in a package's directory: its .idr files, NUL-separated and sorted (a package whose
# source directory is its own directory never reads its build directory's record of sources).
sources_of() {
	find "$1" -path ./build -prune -o -name '*.idr' -type f -print0 | LC_ALL=C sort -z
}
# toolchain_build_id <toolchain>: canonical SHA-256 identity of the pinned idris2 and chez files.
toolchain_build_id() {
	local tc=$1
	[ -d "$tc/idris2" ] && [ -d "$tc/chez" ] || {
		echo "idris: toolchain_build_id: missing idris2 or chez under $tc" >&2
		return 1
	}
	(cd "$tc" && find -H idris2 chez -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -c1-64)
}
# engine_source_key <compiler_dir> [build_id]: canonical SHA-256 fingerprint of the pinned toolchain
# (build_id), grizzle.ipkg, every .idr file under src/ (in LC_ALL=C sorted path order), and
# tools/standalone-chez.c.
engine_source_key() {
	local dir=$1 bid=${2:-${build_id:-}}
	[ -n "$bid" ] || { echo "idris: engine_source_key: empty build_id" >&2; return 1; }
	[ -f "$dir/grizzle.ipkg" ] || { echo "idris: engine_source_key: missing $dir/grizzle.ipkg" >&2; return 1; }
	[ -d "$dir/src" ] || { echo "idris: engine_source_key: missing $dir/src" >&2; return 1; }
	[ -f "$dir/tools/standalone-chez.c" ] || { echo "idris: engine_source_key: missing $dir/tools/standalone-chez.c" >&2; return 1; }
	{
		printf 'grizzle.engine.source_key.v1\n'
		printf 'build_id=%s\n' "$bid"
		(
			cd "$dir"
			sha256sum grizzle.ipkg
			sources_of src | xargs -0 -r sha256sum
			sha256sum tools/standalone-chez.c
		)
	} | sha256sum | cut -c1-64
}
# git_worktree_root <dir>: succeeds (0) iff <dir> is itself the root of a git worktree (normal clone,
# linked worktree with a .git file, or colocated jj workspace), never inheriting a parent repository.
git_worktree_root() {
	local dir=$1 prefix
	[ -e "$dir/.git" ] || return 1
	[ "$(git -C "$dir" rev-parse --is-inside-work-tree 2> /dev/null || true)" = "true" ] || return 1
	prefix=$(git -C "$dir" rev-parse --show-prefix 2> /dev/null) || return 1
	[ -z "$prefix" ]
}
# git_head_of <dir>: prints the 40..64-hex HEAD commit when <dir> is a git worktree root with a
# committed HEAD, otherwise prints "unknown".
git_head_of() {
	local dir=$1 head
	if git_worktree_root "$dir" && head=$(git -C "$dir" rev-parse --verify HEAD 2> /dev/null) &&
		[[ "$head" =~ ^[0-9a-f]{40,64}$ ]]; then
		printf '%s\n' "$head"
	else
		printf 'unknown\n'
	fi
}
# write_engine_stamp <compiler_dir> <ss_path> <build_id> <repo_dir>: atomically writes <ss_path>.stamp
# recording source_key (from <compiler_dir> and <build_id>), ss_sha256 (of <ss_path>) and git_head
# (of <repo_dir>, or "unknown").
write_engine_stamp() {
	local cdir=$1 ss=$2 bid=$3 repo_dir=$4
	local stamp="${ss}.stamp" tmp sk ss_hash head_sha
	[ -f "$ss" ] || { echo "idris: write_engine_stamp: missing $ss" >&2; return 1; }
	sk=$(engine_source_key "$cdir" "$bid")
	ss_hash=$(sha256sum "$ss" | cut -c1-64)
	head_sha=$(git_head_of "$repo_dir")
	tmp=$(mktemp "${stamp}.tmp.XXXXXX")
	if ! {
		printf 'source_key=%s\n' "$sk"
		printf 'ss_sha256=%s\n' "$ss_hash"
		printf 'git_head=%s\n' "$head_sha"
	} > "$tmp"; then
		rm -f "$tmp"
		return 1
	fi
	chmod 0644 "$tmp"
	mv -f "$tmp" "$stamp"
}
# key_of <snapshot> <manifest name>: the SHA-256 of the pinned Idris 2's identity, the manifest, each source's path and
# bytes. For test targets build_id is the key of the entire compiler they import.
key_of() {
	local s=$1 name=$2
	{
		echo "$build_id"
		cat "$s/$name"
		(cd "$s" && sources_of src | xargs -0 -r sha256sum)
	} | sha256sum | cut -c1-64
}
# complete <build> <manifest>: the build holds every listed module's binary, its executable when the manifest names
# one, and its sources' record.
complete() {
	local b=$1 ipkg=$2 module exe
	[ -d "$b/.sources" ] || return 1
	for module in $(modules_of "$ipkg"); do
		compgen -G "$b/ttc/*/${module//.//}.ttc" >/dev/null || return 1
	done
	for exe in $(executables_of "$ipkg"); do
		[ -x "$b/exec/$exe" ] && [ -x "$b/exec/${exe}_app/$exe.so" ] || return 1
	done
}
# entry_is <entry> <key> <manifest>: the entry has its lock (a reader holds an entry by it), is sealed under its own
# key, names its own key and is complete.
entry_is() {
	[ -f "$1/.lock" ] || return 1
	[ "$(head -1 "$1/.seal" 2> /dev/null || true)" = "$2" ] || return 1
	[ "$(cat "$1/.key" 2> /dev/null || true)" = "$2" ] && complete "$1" "$3"
}
# inventory <build>: every file the build holds but its .key, .lock and .seal, by path: each one's mode, then each
# one's SHA-256, in byte order, so the same build lists the same lines wherever it stands.
inventory() {
	(
		set -o pipefail
		cd "$1" || return 1
		# Each mode record occupies one line in the seal.
		local multiline
		multiline=$(find . -type f -path $'*\n*' -print -quit) || return 1
		[[ -z "$multiline" ]] || return 1
		find . -type f ! -path ./.key ! -path ./.lock ! -path ./.seal -print0 |
			xargs -0 -r stat -c '%a %n' | LC_ALL=C sort || return 1
		find . -type f ! -path ./.key ! -path ./.lock ! -path ./.seal -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum
	)
}
# seal_to <build> <out>: write $snap_key and <build>'s inventory into <out>; 1, said, when a binary or launcher names
# a path into a snapshot (take_snapshot's snap.XXXXXX, in any checkout) or into the checkout it was built from, so no
# build that would not run from another checkout is ever stored. (A Chez program in an executable's _app keeps its
# source's snapshot path as debugging information, which nothing reads to run it.)
seal_to() {
	local b=$1 out=$2 exe launchers=()
	for exe in $(executables_of "$snap/$snap_name"); do launchers+=("$b/exec/$exe"); done
	if grep -rlaE -e '/snap\.[[:alnum:]]{6}([^[:alnum:]]|$)' "$b/ttc" "${launchers[@]}" > "$snap/placed" 2> /dev/null ||
		grep -rlaF -e "$snap_from" "$b/ttc" "${launchers[@]}" > "$snap/placed" 2> /dev/null; then
		echo "idris: $snap_name: ${snap_key}'s build names a checkout's path in $(head -1 "$snap/placed"), so it is not stored" >&2
		return 1
	fi
	{
		echo "$snap_key"
		inventory "$b"
	} > "$out"
}
# seal <build>: seal_to into <build>/.seal atomically.
seal() {
	seal_to "$1" "$snap/seal" || return 1
	mv "$snap/seal" "$1/.seal"
}
# runnable <build>: every executable's program names an interpreter that is there (each launcher finds its _app beside
# itself; the program's first line names the pinned Chez by its absolute path).
runnable() {
	local exe line
	for exe in $(executables_of "$snap/$snap_name"); do
		line=$(head -1 "$1/exec/${exe}_app/$exe.so" 2> /dev/null) || return 1
		line=${line#\#!}
		line=${line%% *}
		[ -n "$line" ] && [ -x "$line" ] || return 1
	done
}

snap=
# take_snapshot <dir> <manifest>: the package's snapshot, $snap, keyed $snap_key, holding the checkout's build (or the
# store's for that key, then $snap_cached is 1), reconciled with the snapshot's sources. The build is run in $snap
# and its output is $snap/build until give_back moves it back.
take_snapshot() {
	local dir=$1 name f m
	name=$(basename "$2")
	snap=$(mktemp -d "$snapshot_root/snap.XXXXXX")
	snap_from=$dir
	snap_name=$name
	cp "$2" "$snap/$name"
	(cd "$dir" && sources_of src | xargs -0 -r cp --parents --preserve=timestamps -t "$snap")
	if [ -f "$dir/tools/standalone-chez.c" ]; then
		mkdir -p "$snap/tools"
		cp --preserve=timestamps "$dir/tools/standalone-chez.c" "$snap/tools/standalone-chez.c"
	fi
	snap_key=$(key_of "$snap" "$name")
	if [ "$name" != tests.list ] && [ -d "$dir/build" ]; then mv -T "$dir/build" "$snap/build"; fi
	if restore; then
		snap_cached=1
		return
	else
		snap_cached=0
		prune
	fi
	# TTCs from a different checker or an unknown build cannot be reused.
	if [ "$(cat "$snap/build/.sources/.checker" 2>/dev/null || true)" != "$build_id" ]; then
		rm -rf "$snap/build"
	fi
	if [ -d "$snap/build" ]; then
		while IFS= read -r -d '' f; do
			if cmp -s "$snap/$f" "$snap/build/.sources/$f"; then
				touch -r "$snap/build/.sources/$f" "$snap/$f"
			else
				m=${f#src/}
				m=${m%.idr}
				rm -f "$snap"/build/ttc/*/"$m".tt[cm]
			fi
		done < <(cd "$snap" && sources_of src)
	fi
	record
}
# Keep the bytes even when a build stops halfway through.
record() {
	mkdir -p "$snap/build/.sources"
	echo "$build_id" > "$snap/build/.sources/.checker"
	cp -a "$snap/$snap_name" "$snap/build/.sources/"
	(cd "$snap" && sources_of src | xargs -0 -r cp -a --parents -t "$snap/build/.sources")
}
# Darwin's /dev/fd reports the device of the descriptor filesystem. Stat the open file
# through stdin so the comparison still requires both device and inode.
same_lock() {
	if [[ $OSTYPE == darwin* ]]; then
		local opened current
		opened=$(stat -Lc '%d:%i' - <&"$2") || return 1
		current=$(stat -Lc '%d:%i' "$1" 2>/dev/null) || return 1
		[[ -n "$opened" && "$opened" == "$current" ]]
	else
		[ "$1" -ef "/dev/fd/$2" ]
	fi
}
# hold <entry> <-s|-xn>: the entry's lock (its .lock, in the entry since publish) opened and taken, shared by a reader
# or exclusive, never waiting, by an evictor; 0 when taken on the entry standing at that name now (a lock taken on
# an entry renamed away meanwhile holds nothing), its descriptor in $held. release closes it.
hold() {
	{ exec {held}< "$1/.lock"; } 2> /dev/null || return 1
	if flock "$2" "$held" && same_lock "$1/.lock" "$held"; then return 0; fi
	release
	return 1
}
release() {
	exec {held}<&-
}
# restore: the store's entry for $snap_key as $snap/build, when it is that key's, sealed under it, complete, exactly
# the build it sealed, and runnable (then 0); else 1, and an entry whose copy is not the build it sealed is named (its
# inode) in $snap_unsealed, for publish to replace under its own key. The copy is made under the entry's shared lock,
# so no evictor removes it meanwhile, and a hit stamps the entry's time, the recency eviction orders by.
snap_unsealed=
restore() {
	local e="$cache/$snap_key" tmp copied
	snap_unsealed=
	[ -e "$e" ] || return 1
	if ! hold "$e" -s; then
		echo "idris: the stored build $snap_key has no lock it can be held by (incomplete, or evicted): not used" >&2
		return 1
	fi
	if [ "$(cat "$e/.key" 2> /dev/null || true)" != "$snap_key" ]; then
		release
		echo "idris: the stored build $snap_key does not name its own key (incomplete or another key's): not used" >&2
		return 1
	fi
	tmp=$(mktemp -d "$snap/restore.XXXXXX")
	copied=1
	cp -a "$e/." "$tmp/" 2> /dev/null || copied=0
	touch -c "$e"
	release
	if [ "$copied" = 0 ] || ! entry_is "$tmp" "$snap_key" "$snap/$snap_name"; then
		echo "idris: the stored build $snap_key could not be restored whole (or is not sealed under its key): not used" >&2
		rm -rf "$tmp"
		return 1
	fi
	# A partial inventory must fail even when its prefix matches a truncated seal.
	if ! (set -o pipefail; { echo "$snap_key"; inventory "$tmp"; } | cmp -s - "$tmp/.seal"); then
		echo "idris: the stored build $snap_key is not the build it sealed (a file missing, changed or added): not used, and replaced" >&2
		snap_unsealed=$(stat -c %i "$e" 2> /dev/null || true)
		rm -rf "$tmp"
		return 1
	fi
	if ! runnable "$tmp"; then
		echo "idris: the stored build $snap_key names an interpreter that is not there: not used" >&2
		rm -rf "$tmp"
		return 1
	fi
	rm -rf "$snap/build"
	mv -T "$tmp" "$snap/build"
}
# prune: a build of other sources keeps only the binaries of modules its manifest lists, no executable (an
# executable is built afresh on every miss: no binary of another source answers for this one) and no seal.
prune() {
	local listed f m
	rm -f "$snap/build/.key" "$snap/build/.seal"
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
# The bytes one build in flight writes to the store's file system before its build's next eviction, at most: the
# largest package's build twice, once as it builds in its snapshot and once as its entry's copy.
#
# @limitKind measured
# @owner the Idris build store (compiler/test/snapshot.sh, evict)
# @unit bytes
# @scope each idris2 build running on the machine when a publish evicts
# @evidence du -sk compiler/build after idris2 --build grizzle.ipkg
# @observed 2026-12-14 22:55 CT
# @environment arm64 macOS, pinned Idris 2 0.8.0-c592ee92a and Chez
# @workload one clean build of all 250 modules and the engine on af094dad with one package
# @result 1,950,164 KiB including executable and TTCs
# @decision reserve twice the measured size for the snapshot and the entry published together
# @revalidate when the compiler grows or the toolchain or snapshot layout changes
readonly buildBytesInFlight=$((2 * 1950164 * 1024))
# The bytes the build store holds across all entries and temporary residuals, at most: sixteen measured unified engine
# builds (16 * 1,950,164 KiB = 31,951,486,976 bytes), overridable via GRIZZLE_SNAPSHOT_MAX_BYTES for deterministic
# tests and operator tuning.
#
# @limitKind provisional
# @owner the Idris build store (compiler/test/snapshot.sh, publish)
# @unit bytes
# @scope all entries and temporary residuals under $cache, measured by block-allocated bytes on disk
# @guards unbounded store growth while the file system remains above floor_bytes: under unified grizzle.ipkg every
#   compiler edit writes ~2 GiB (79% Grizzle/Desc/Canonical.{ttc,ttm}), so without a store byte budget evict() never
#   reclaims old keys until /nvme runs out of free space
# @measure log daily cache hit rate and distinct unified compiler keys over a week of lanes on metis-box, and tune to
#   the smallest multiple keeping >=95% warm hits without evicting active branches
# @origin G-CACHE-AUDIT and Disk Dog forensic audit, 2026-12-15 (16 * 1,950,164 * 1024 = 31,951,486,976)
# @recorded 2026-12-15
readonly storeMaxBytesDefault=$((16 * 1950164 * 1024))
# Largest accepted GRIZZLE_SNAPSHOT_MAX_BYTES value: 2^62 - 1, leaving headroom below signed 64-bit integer overflow
# when subtracting or adding byte counts in bash arithmetic.
#
# @limitKind derived
# @owner the Idris build store (compiler/test/snapshot.sh, store_max_bytes)
# @unit bytes
# @scope GRIZZLE_SNAPSHOT_MAX_BYTES validation
# @derivation bash arithmetic uses signed 64-bit integers (max 2^63 - 1 = 9,223,372,036,854,775,807); bounding budgets
#   at 2^62 - 1 = 4,611,686,018,427,387,903 prevents wraparound in budget checks
readonly maxSafeStoreBytes=4611686018427387903
# How long an entry stays in the store's working set after it was published or last restored: an entry stamped this
# recently is never evicted, whatever the free space, so eviction cannot empty the store under the builds using it.
#
# @limitKind provisional
# @owner the Idris build store (compiler/test/snapshot.sh, evict)
# @unit seconds
# @scope each entry's stamp, as each evict reads it
# @guards eviction emptying the working set: with /nvme short of its floor from data outside the store (14 Dec), every
#   publish evicted every entry, so every lane rebuilt every package from scratch while the critical path landed
# @measure log each restore's entry age (now minus its stamp) for a day of lanes, and keep the age under which nearly
#   every hit falls
# @origin the lead's ruling, 14 Dec ~21:50Z: "never evict entries hit within the current working window, say the
#   last hour"
# @recorded 2026-12-14
readonly storeWindowSeconds=3600
# store_max_bytes: validated store byte budget (GRIZZLE_SNAPSHOT_MAX_BYTES when set, else storeMaxBytesDefault).
# Rejects empty, negative, non-numeric or overflowing inputs without octal interpretation or 64-bit wraparound.
store_max_bytes() {
	if [ -z "${GRIZZLE_SNAPSHOT_MAX_BYTES+x}" ]; then
		echo "$storeMaxBytesDefault"
		return 0
	fi
	local raw=$GRIZZLE_SNAPSHOT_MAX_BYTES norm
	if [[ ! "$raw" =~ ^[0-9]+$ ]]; then
		echo "idris: invalid GRIZZLE_SNAPSHOT_MAX_BYTES='$raw': must be an integer 0..$maxSafeStoreBytes" >&2
		return 1
	fi
	norm=${raw#"${raw%%[!0]*}"}
	norm=${norm:-0}
	if [ "${#norm}" -gt "${#maxSafeStoreBytes}" ] ||
		{ [ "${#norm}" -eq "${#maxSafeStoreBytes}" ] && [[ "x$norm" > "x$maxSafeStoreBytes" ]]; }; then
		echo "idris: invalid GRIZZLE_SNAPSHOT_MAX_BYTES='$raw': exceeds safe bound $maxSafeStoreBytes" >&2
		return 1
	fi
	echo "$norm"
}
# du_bytes <path>: block-allocated bytes on disk (accounts honestly for ext4/tmpfs block granularity).
du_bytes() {
	du -s -B1 -- "$1" | cut -f1
}
# store_used_bytes: total block-allocated bytes currently held under $cache (all entries plus any temporary or
# residual directories/files, excluding the 0-byte store writer lock).
store_used_bytes() {
	local sum=0 sz
	while IFS=$'\t' read -r sz _; do
		[ -n "$sz" ] || continue
		sum=$((sum + sz))
	done < <(find "$cache" -mindepth 1 -maxdepth 1 ! -name '.writer.lock' -print0 2> /dev/null |
		xargs -0 -r du -s -B1 -- 2> /dev/null || true)
	echo "$sum"
}
# incoming_entry_bytes <build> <seal_file> <key_file> <lock_file>: block-allocated bytes the entry will occupy once
# copied into $cache with its .seal, .key and .lock metadata.
incoming_entry_bytes() {
	local b=$1 seal_f=$2 key_f=$3 lock_f=$4 total meta_old=0 f
	total=$(du_bytes "$b")
	for f in "$b/.key" "$b/.lock" "$b/.seal"; do
		[ -e "$f" ] && meta_old=$((meta_old + $(du_bytes "$f")))
	done
	echo $((total - meta_old + $(du_bytes "$seal_f") + $(du_bytes "$key_f") + $(du_bytes "$lock_f")))
}
# budget_exceeded <used> <incoming> <max>: 0 when used + incoming > max (overflow-safe), else 1.
budget_exceeded() {
	local used=$1 incoming=$2 max=$3
	[ "$incoming" -gt "$max" ] || [ "$used" -gt $((max - incoming)) ]
}
# pid_dead <pid>: 0 when <pid> (> 1) does not refer to any running process, 1 when alive or uncheckable.
pid_dead() {
	local pid=$1 err
	[ "$pid" -gt 1 ] || return 1
	if err=$(kill -0 "$pid" 2>&1); then
		return 1
	fi
	[[ "$err" != *"Operation not permitted"* ]]
}
# reclaim_stale_temps: called under the store writer lock to remove dead-PID .tmp/.bad/.evicted residuals left behind
# by a crashed or SIGKILL'd writer. Live-PID residuals are never deleted (and their blocks remain charged).
reclaim_stale_temps() {
	local p base pid
	while IFS= read -r -d '' p; do
		base=$(basename -- "$p")
		if [[ "$base" =~ ^\.(tmp|bad|evicted)\.([0-9]+)\..+$ ]]; then
			pid=${BASH_REMATCH[2]}
			if pid_dead "$pid"; then
				rm -rf -- "$p"
			fi
		fi
	done < <(find "$cache" -mindepth 1 -maxdepth 1 \( -name '.tmp.*' -o -name '.bad.*' -o -name '.evicted.*' \) -print0 2> /dev/null)
}
# aged_entries: entries outside the working set (stamped at least storeWindowSeconds ago), oldest first.
aged_entries() {
	local now cutoff
	now=$(date +%s)
	cutoff=$((now - storeWindowSeconds))
	find "$cache" -mindepth 1 -maxdepth 1 -type d -regex '.*/[0-9a-f]+' -printf '%T@\t%p\n' 2> /dev/null |
		LC_ALL=C sort -n -k1,1 |
		awk -F '\t' -v cutoff="$cutoff" '$1 + 0 <= cutoff { print $2 }'
}
# evict_one <entry>: evict a single entry atomically under its exclusive lock (or directly when lockless).
# Returns 0 when removed, 1 when held by a reader or already gone.
evict_one() {
	local e=$1 locked=0 tomb moved=0
	if [ -e "$e/.lock" ]; then
		hold "$e" -xn || return 1
		locked=1
	fi
	tomb=$(mktemp -u "$cache/.evicted.${BASHPID}.XXXXXX")
	mv -T "$e" "$tomb" 2> /dev/null && moved=1
	[ "$locked" = 0 ] || release
	if [ "$moved" = 1 ]; then
		rm -rf -- "$tomb"
		return 0
	fi
	return 1
}
# publish: $snap/build sealed and admitted into $cache/$snap_key under the store writer lock (.writer.lock, blocking
# concurrent writers only — never warm reads), enforcing the byte budget before copying. If an entry already stands
# whole and sealed under $snap_key (other than one restore marked $snap_unsealed), copying is skipped. If the build
# exceeds the budget or protected/held entries prevent freeing enough bytes, cache insertion is skipped cleanly
# (return 0, zero copy, caller's private build intact). Finally, evict preserves the hard file-system floor (exit 75).
publish() {
	local e="$cache/$snap_key" max incoming pub_status=0
	if [ -e "$e" ]; then
		if entry_is "$e" "$snap_key" "$snap/$snap_name" && [ "$(stat -c %i "$e" 2> /dev/null || true)" != "$snap_unsealed" ]; then
			evict
			return 0
		fi
	fi
	if ! complete "$snap/build" "$snap/$snap_name"; then
		echo "idris: $snap_name: its build is not whole, so it is not stored" >&2
		return 1
	fi
	if ! seal_to "$snap/build" "$snap/.pub.seal"; then
		rm -f "$snap/.pub.seal"
		return 0
	fi
	if ! max=$(store_max_bytes); then
		rm -f "$snap/.pub.seal"
		echo "idris: $snap_name: refusing store admission under invalid budget; private build kept" >&2
		evict
		return 0
	fi
	echo "$snap_key" > "$snap/.pub.key"
	: > "$snap/.pub.lock"
	incoming=$(incoming_entry_bytes "$snap/build" "$snap/.pub.seal" "$snap/.pub.key" "$snap/.pub.lock")
	(
		set -euo pipefail
		pub_tmp=
		trap '[ -z "$pub_tmp" ] || rm -rf -- "$pub_tmp"' EXIT
		trap 'exit 143' HUP INT TERM

		mkdir -p -- "$cache"
		exec {wlock}>> "$cache/.writer.lock"
		flock -x "$wlock"

		reclaim_stale_temps

		# Recheck the winning key under writer lock: if another writer admitted it while we waited, skip copying.
		if [ -e "$e" ]; then
			if entry_is "$e" "$snap_key" "$snap/$snap_name" && [ "$(stat -c %i "$e" 2> /dev/null || true)" != "$snap_unsealed" ]; then
				exit 0
			fi
			# Not its key's, not sealed, or not whole: detach under exclusive lock (if lock exists), then remove.
			local bad locked=0
			if [ -e "$e/.lock" ]; then
				if ! hold "$e" -xn; then
					echo "idris: $snap_name: unusable stored build $snap_key is held by a reader; skipping replace" >&2
					exit 0
				fi
				locked=1
			fi
			bad=$(mktemp -u "$cache/.bad.${BASHPID}.XXXXXX")
			if mv -T "$e" "$bad" 2> /dev/null; then
				[ "$locked" = 0 ] || release
				rm -rf -- "$bad"
			else
				[ "$locked" = 0 ] || release
			fi
		fi

		if [ "$incoming" -gt "$max" ]; then
			echo "idris: $snap_name: build (${incoming} B) exceeds store budget (${max} B); skipping cache insert" >&2
			exit 0
		fi

		local used cand
		used=$(store_used_bytes)
		if budget_exceeded "$used" "$incoming" "$max"; then
			while IFS= read -r cand; do
				[ -n "$cand" ] || continue
				evict_one "$cand" || continue
				used=$(store_used_bytes)
				budget_exceeded "$used" "$incoming" "$max" || break
			done < <(aged_entries)
		fi
		if budget_exceeded "$used" "$incoming" "$max"; then
			echo "idris: $snap_name: store budget (${max} B) full (used ${used} B, need ${incoming} B; protected or held entries kept); skipping cache insert" >&2
			exit 0
		fi

		pub_tmp=$(mktemp -d "$cache/.tmp.${BASHPID}.XXXXXX")
		cp -a "$snap/build/." "$pub_tmp/"
		rm -f "$pub_tmp/.key" "$pub_tmp/.lock" "$pub_tmp/.seal"
		cp -p "$snap/.pub.seal" "$pub_tmp/.seal"
		cp -p "$snap/.pub.lock" "$pub_tmp/.lock"
		# Written last: the entry's claim to its key.
		cp -p "$snap/.pub.key" "$pub_tmp/.key"

		# Post-copy block verification guards cross-filesystem block rounding differences.
		used=$(store_used_bytes)
		if [ "$used" -gt "$max" ]; then
			while IFS= read -r cand; do
				[ -n "$cand" ] || continue
				evict_one "$cand" || continue
				used=$(store_used_bytes)
				[ "$used" -le "$max" ] && break
			done < <(aged_entries)
		fi
		if [ "$used" -gt "$max" ]; then
			echo "idris: $snap_name: prepared build pushes store (${used} B) past budget (${max} B); skipping cache insert" >&2
			exit 0
		fi

		# One atomic rename: clear pub_tmp only after the rename succeeds.
		if mv -T "$pub_tmp" "$e" 2> /dev/null; then
			pub_tmp=
		fi
	) || pub_status=$?
	rm -f "$snap/.pub.seal" "$snap/.pub.key" "$snap/.pub.lock"
	[ "$pub_status" = 0 ] || return "$pub_status"
	evict
}
# free_bytes: the store's file system's free space, in bytes (as df reports it to this user).
free_bytes() {
	df -B1 --output=avail "$cache" | tail -1 | tr -d ' '
}
# floor_bytes: the free space every publish leaves for the builds in flight: each idris2 running now, and this
# script's next, at buildBytesInFlight each. The count is the machine's, read at each eviction.
floor_bytes() {
	local running
	running=$(pgrep -c -f 'idris2_app/idris2' || true)
	echo $(((running + 1) * buildBytesInFlight))
}
# evict: entries outside the working set (stamped longer than storeWindowSeconds ago), oldest stamp first, evicted
# until the floor holds. An entry is evicted under its exclusive lock, taken without waiting, so one a reader holds is
# skipped; while held, it is renamed to a tombstone (.evicted.*, a name no reader asks for) and then removed, so a
# reader finds it whole or not at all, and of two evictors only the one whose rename succeeds removes it. A floor
# the older entries cannot meet is disk pressure from outside the store: said loudly, the working set kept, and the build
# failed (exit 75, EX_TEMPFAIL), never a silent 0: a gate or a lane reading only its exit status must not take a build
# whose store could not keep its floor for a pass.
evict() {
	local floor e
	floor=$(floor_bytes)
	[ "$(free_bytes)" -lt "$floor" ] || return 0
	while IFS= read -r e; do
		[ -n "$e" ] || continue
		evict_one "$e" || continue
		[ "$(free_bytes)" -lt "$floor" ] || return 0
	done < <(aged_entries)
	echo "idris: DISK PRESSURE: $cache's file system has $(free_bytes) bytes free, under the $floor the builds in flight need, with every entry outside the working set evicted: the rest is outside the store (free space on it; the working set stays). Failing: the build store cannot keep its floor." | tee /dev/stderr
	exit 75
}
# Retention (not yet evict's rule: Bjorn's disk-cleanup pause stands, so nothing calls `unretained` to remove): the
# store keeps an entry while a retained commit builds it. The hub every lane pushes next to, and the engines published
# from next, with the live workspaces of the checkout's jj repository, name the retained commits.
storeHub="$HOME/.local/var/hub/grizzle.git"
storeEngines="$HOME/.cache/grizzle-reset/engines"
# retained_commits: every retained commit, one "<git directory> <commit>" a line: next at the hub, each live
# workspace's (its root stands) @ and @- in the checkout's jj repository, and each published engine's SHA. Fails, said,
# when any of them cannot be read.
retained_commits() {
	local git c d
	if ! c=$(git --git-dir="$storeHub" rev-parse --verify --quiet 'next^{commit}'); then
		echo "idris: retention: $storeHub holds no next" >&2
		return 1
	fi
	echo "$storeHub $c"
	if ! git=$(cd "$snap_from" && jj --ignore-working-copy git root 2> /dev/null) ||
		! (cd "$snap_from" && jj --ignore-working-copy workspace list -T 'target.commit_id() ++ " " ++ root ++ "\n"') > "$snapshot_root/workspaces" 2> /dev/null; then
		echo "idris: retention: $snap_from is in no jj repository whose workspaces can be read" >&2
		return 1
	fi
	while read -r c d; do
		[ -d "$d" ] || continue
		echo "$git $c"
		git --git-dir="$git" rev-parse "$c^@" | sed "s|^|$git |"
	done < "$snapshot_root/workspaces"
	for c in "$storeEngines"/*/SHA; do
		[ ! -e "$c" ] || echo "$git $(cat "$c")"
	done
}
# keys_of_tree <git directory> <tree>: every key the gate stores for that compiler/ tree, one a line: the engine's
# (grizzle.ipkg over src, under the checker's build_id) and each phase's (its tests.list lines over its src, under the
# engine's key), each by key_of on the tree's own bytes read out of git, so each is the gate's key for those bytes.
keys_of_tree() {
	local t phase build_id=$build_id
	t=$(mktemp -d "$snapshot_root/tree.XXXXXX")
	git --git-dir="$1" archive "$2" | tar -x -C "$t"
	if [ -f "$t/grizzle.ipkg" ]; then
		build_id=$(key_of "$t" grizzle.ipkg)
		echo "$build_id"
		for phase in $(awk '!/^#/ && NF {print $1}' "$t/test/tests.list" | sort -u); do
			awk -v p="$phase" '$1==p' "$t/test/tests.list" > "$t/test/$phase/tests.list"
			key_of "$t/test/$phase" tests.list
		done
	fi
	rm -rf "$t"
}
# retained: the keys of every retained commit's compiler/ tree, sorted, in $snapshot_root/retained (once a run; each
# tree's keys kept in the store's .retained/<build_id>/<tree>, so a tree is keyed once); 1 when a retained commit
# cannot be read.
retained() {
	local git c tree part
	[ ! -e "$snapshot_root/retained" ] || return 0
	retained_commits > "$snapshot_root/commits" || return 1
	mkdir -p "$cache/.retained/$build_id"
	sort -u "$snapshot_root/commits" | while read -r git c; do
		if ! git --git-dir="$git" cat-file -e "$c^{commit}" 2> /dev/null; then
			echo "idris: retention: $c is not in $git" >&2
			return 1
		fi
		# A commit with no compiler/ builds nothing.
		tree=$(git --git-dir="$git" rev-parse --verify --quiet "$c:compiler") || continue
		if [ ! -e "$cache/.retained/$build_id/$tree" ]; then
			part=$(mktemp "$cache/.retained/$build_id/.part.XXXXXX")
			keys_of_tree "$git" "$tree" > "$part"
			mv "$part" "$cache/.retained/$build_id/$tree"
		fi
		echo "$tree"
	done > "$snapshot_root/trees" || return 1
	(cd "$cache/.retained/$build_id" && sort -u "$snapshot_root/trees" | xargs -r cat) | LC_ALL=C sort -u > "$snapshot_root/retained.part"
	mv "$snapshot_root/retained.part" "$snapshot_root/retained"
}
# unretained: the entries no retained commit builds, outside the working set (stamped longer than storeWindowSeconds
# ago), one key a line: what retention lets evict remove. Fails when the retained commits cannot be read whole.
unretained() {
	retained || return 1
	find "$cache" -mindepth 1 -maxdepth 1 -type d -regex '.*/[0-9a-f]+' -mmin "+$((storeWindowSeconds / 60))" -printf '%f\n' |
		LC_ALL=C sort | LC_ALL=C comm -23 - "$snapshot_root/retained"
}
# give_back: the snapshot's build moved back into the checkout, the snapshot removed.
give_back() {
	[ -n "$snap" ] || return 0
	if [ "$snap_name" != tests.list ] && [ -d "$snap/build" ]; then
		rm -rf "$snap_from/build"
		mv -T "$snap/build" "$snap_from/build"
	fi
	rm -rf "$snap"
	snap=
}
# An exit of zero does not guarantee every import was found on Idris 2 0.8.
build_snapshot() {
	local label=$1
	take_snapshot "$2" "$3"
	if [ "$snap_cached" = 1 ]; then
		echo "idris: $label (cached $snap_key)"
		return
	fi
	echo "idris: $label"
	(cd "$snap" && "$idris2" "$4" "$snap_name" < /dev/null)
	complete "$snap/build" "$snap/$snap_name" || { echo "idris: incomplete $label build" >&2; exit 1; }
}
