#!/usr/bin/env bash
# Immutable zstd-compressed TTC seed helper for private lane builds on ext4 (where CoW reflinks do not exist and
# hardlinking mutable outputs is forbidden).
#
#   compiler/test/seed-ttc.sh pack   <source-build-dir> <seed-dir>
#   compiler/test/seed-ttc.sh unpack <seed-dir> <target-dir>
#   compiler/test/seed-ttc.sh verify <seed-dir> [target-dir]
#
# pack:   reads <source-build-dir> without mutating it, writes a zstd -1 archive (seed.tar.zst), a sorted SHA-256
#         manifest of every regular file (files.sha256) and archive.sha256 into a temp directory, verifies them, marks
#         the seed files read-only (0444) and publishes <seed-dir> by one atomic rename. Refuses symlinks in source or
#         an existing <seed-dir>.
# unpack: verifies archive.sha256 and the zstd stream, expands into a private temp directory, verifies zero symlinks,
#         zero hardlinks (every file nlink == 1) and exact SHA-256 manifest equality before one atomic rename into
#         <target-dir>. Any truncation, corruption or mismatch exits non-zero and leaves zero partial target files.
# verify: checks <seed-dir> integrity (archive.sha256 + zstd -t) and, when [target-dir] is given, checks that
#         [target-dir] has zero symlinks, zero hardlinks and matches files.sha256 byte-for-byte.
set -euo pipefail
shopt -s inherit_errexit

die() {
	echo "seed-ttc: $*" >&2
	exit 1
}

usage() {
	echo "usage: seed-ttc.sh <pack <src> <seed-dir> | unpack <seed-dir> <target-dir> | verify <seed-dir> [target-dir]>" >&2
	exit 2
}

require_tools() {
	local tool
	for tool in zstd tar sha256sum find sort cmp; do
		command -v "$tool" > /dev/null 2>&1 || die "required tool missing: $tool"
	done
}

# seed_inventory <dir>: sorted SHA-256 manifest of every regular file under <dir> (relative ./path).
seed_inventory() {
	(
		cd -- "$1" || exit 1
		find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum
	)
}

# check_tree_safety <dir> <label>: refuse symlinks, special files or hardlinks (nlink > 1) in <dir>.
check_tree_safety() {
	local dir=$1 label=$2 bad
	bad=$(find "$dir" ! -type d ! -type f -print -quit)
	[ -z "$bad" ] || die "$label holds non-regular file or symlink: $bad"
	bad=$(find "$dir" -type f -links +1 -print -quit)
	[ -z "$bad" ] || die "$label holds shared hardlink (nlink > 1): $bad"
}

verify_seed_dir() {
	local seed=$1
	[ -d "$seed" ] || die "seed directory missing: $seed"
	[ -f "$seed/seed.tar.zst" ] || die "seed archive missing: $seed/seed.tar.zst"
	[ -f "$seed/files.sha256" ] || die "seed file manifest missing: $seed/files.sha256"
	[ -f "$seed/archive.sha256" ] || die "seed archive digest missing: $seed/archive.sha256"
	if ! (cd -- "$seed" && sha256sum --check --status archive.sha256); then
		die "archive digest mismatch in $seed"
	fi
	if ! zstd -t -q -- "$seed/seed.tar.zst"; then
		die "corrupted or truncated zstd stream: $seed/seed.tar.zst"
	fi
}

work=
cleanup_work() {
	[ -z "${work:-}" ] || rm -rf -- "$work"
}
trap cleanup_work EXIT
trap 'exit 143' HUP INT TERM

cmd_pack() {
	(($# == 2)) || usage
	local src=$1 seed=$2 parent bad first
	[ -d "$src" ] || die "source directory missing: $src"
	[ ! -e "$seed" ] || die "seed directory already exists (immutable): $seed"
	bad=$(find "$src" ! -type d ! -type f -print -quit)
	[ -z "$bad" ] || die "source holds non-regular file or symlink: $bad"
	first=$(find "$src" -type f -print -quit)
	[ -n "$first" ] || die "source directory holds no files: $src"

	parent=$(dirname -- "$seed")
	mkdir -p -- "$parent"

	work=$(mktemp -d "$parent/.seed-pack.${BASHPID}.XXXXXX")
	seed_inventory "$src" > "$work/files.sha256"
	# --hard-dereference guarantees archives never emit tar hardlink records even if a source tree had linked files.
	tar --sort=name --owner=0 --group=0 --numeric-owner --hard-dereference -cf - -C "$src" . |
		zstd -1 -T0 -q -c > "$work/seed.tar.zst"
	(cd -- "$work" && sha256sum seed.tar.zst files.sha256 > archive.sha256)
	verify_seed_dir "$work"
	chmod 0444 -- "$work/seed.tar.zst" "$work/files.sha256" "$work/archive.sha256"
	mv -T -- "$work" "$seed" || die "could not publish seed at $seed (already exists?)"
	work=
}

cmd_unpack() {
	(($# == 2)) || usage
	local seed=$1 target=$2 parent
	[ ! -e "$target" ] || die "target directory already exists: $target"
	verify_seed_dir "$seed"

	parent=$(dirname -- "$target")
	mkdir -p -- "$parent"

	work=$(mktemp -d "$parent/.seed-unpack.${BASHPID}.XXXXXX")
	if ! zstd -d -q -c -- "$seed/seed.tar.zst" | tar --no-same-owner -xf - -C "$work"; then
		die "failed to expand $seed/seed.tar.zst"
	fi
	check_tree_safety "$work" "expanded target"
	if ! cmp -s -- "$seed/files.sha256" <(seed_inventory "$work"); then
		die "expanded files do not match manifest $seed/files.sha256"
	fi
	chmod -R u+w -- "$work"
	mv -T -- "$work" "$target" || die "could not publish target at $target"
	work=
}

cmd_verify() {
	(($# == 1 || $# == 2)) || usage
	local seed=$1
	verify_seed_dir "$seed"
	if (($# == 2)); then
		local target=$2
		[ -d "$target" ] || die "target directory missing: $target"
		check_tree_safety "$target" "$target"
		if ! cmp -s -- "$seed/files.sha256" <(seed_inventory "$target"); then
			die "target $target does not match manifest $seed/files.sha256"
		fi
	fi
}

require_tools
(($# >= 1)) || usage
sub=$1
shift
case "$sub" in
	pack) cmd_pack "$@" ;;
	unpack) cmd_unpack "$@" ;;
	verify) cmd_verify "$@" ;;
	*) usage ;;
esac
