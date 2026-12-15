#!/bin/bash
# The Idris build every compiler script shares, sourced by build.sh (the gate) and engine.sh (the engine alone): the
# pinned Idris 2 (compiler/test/idris2.sh) and its scratch prefix, each package built from a snapshot and stored
# under ~/.cache/grizzle/idris-ttc/<key> (compiler/test/snapshot.sh states the snapshot, the keying and the store),
# and build_engine, every package of compiler/ built and installed in dependency order and the engine
# (grizzle-compile) answering an unreadable request.
set -euo pipefail
shopt -s inherit_errexit
compiler=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
source "$compiler/test/snapshot.sh"
idris2="$compiler/test/idris2.sh"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/idris-ttc"
mkdir -p "$cache"
declare -A keys
prefix=$(mktemp -d)
# Snapshots live beside the packages (compiler/test/build, ignored), so a build moves in and out by rename.
mkdir -p "$compiler/test/build"
snapshot_root=$(mktemp -d "$compiler/test/build/snapshots.XXXXXX")
# A run that stops with a package snapshotted leaves its build in the checkout, its sources' record with it.
trap 'give_back; rm -rf "$prefix" "$snapshot_root"' EXIT
# The pinned build's own libraries (prelude, base), read before the prefix moves, stay found beside the scratch prefix.
export IDRIS2_PACKAGE_PATH
IDRIS2_PACKAGE_PATH=$("$idris2" --libdir)
# And its code generator's support files and libraries, which Idris looks for under the prefix.
export IDRIS2_DATA="$IDRIS2_PACKAGE_PATH/support"
export IDRIS2_LIBS="$IDRIS2_PACKAGE_PATH/lib"
# The build's identity is the checker's own bytes, never its version string (a rebuild with new patches keeps the
# version): every file of the pinned Idris 2's prefix (its binary, prelude and base) and of the Chez it runs on.
toolchain=$(dirname "$(dirname "$IDRIS2_PACKAGE_PATH")")
build_id=$(cd "$toolchain" && find idris2 chez -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-64)
version=$("$idris2" --version | sed -n 's/.*version \([0-9.]*\).*/\1/p')
export IDRIS2_PREFIX="$prefix"
# Packages in dependency order (compiler/README.md).
packages=(core ir edsl analysis plan ddl lower den oracle compile)
# build_engine: every package built (an executable package, grizzle-compile, built; any other installed) in
# dependency order, each listed module required, then the engine answering an unreadable request line GZ0001.
build_engine() {
	for package in "${packages[@]}"; do
		dir="$compiler/$package"
		ipkg=$(ls "$dir"/*.ipkg)
		# An executable package (grizzle-compile) is built, not installed.
		verb=--install
		[ -z "$(executable_of "$ipkg")" ] || verb=--build
		build_snapshot "$package" "$dir" "$ipkg" "$verb"
		keys[grizzle-$package]=$snap_key
		publish
		give_back
		IDRIS2_PACKAGE_PATH="$IDRIS2_PACKAGE_PATH:$prefix/idris2-$version"
	done
	# The engine answers: an unreadable request line is answered GZ0001 on one line, and the engine exits 0 at the end of
	# its input.
	engine="$compiler/compile/build/exec/grizzle-compile"
	if [ ! -x "$engine" ]; then
		echo "idris: the engine $engine was not built" >&2
		exit 1
	fi
	answer=$(printf 'x\n' | "$engine") || { echo "idris: the engine failed (status $?) on an unreadable request" >&2; exit 1; }
	if ! printf '%s' "$answer" | python3 -I -c '
import json, sys
text = sys.stdin.read()
lines = text.split("\n")
assert len(lines) == 1, "not one line"
a = json.loads(lines[0])
assert a["format"] == "grizzle.engine.answer" and a["version"] == 2, "not an answer"
assert a["answer"]["kind"] == "unreadable" and a["answer"]["code"] == "GZ0001", "not GZ0001"
	'; then
		echo "idris: the engine answered an unreadable request with: $answer" >&2
		exit 1
	fi
	echo "idris: the engine answers"
}
