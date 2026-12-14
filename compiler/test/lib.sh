#!/bin/bash
# The Idris build every compiler script shares, sourced by build.sh (the gate) and engine.sh (the engine alone): the
# pinned Idris 2 (compiler/test/idris2.sh) and its scratch prefix, each package's content-addressed key and its build
# kept under ~/.cache/grizzle/idris-ttc/<key> (build.sh states the keying), and build_engine, every package of
# compiler/ built and installed in dependency order and the engine (grizzle-compile) answering an unreadable request.
set -euo pipefail
shopt -s inherit_errexit
compiler=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
idris2="$compiler/test/idris2.sh"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/idris-ttc"
mkdir -p "$cache"
declare -A keys
prefix=$(mktemp -d)
trap 'rm -rf "$prefix"' EXIT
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
# key <dir> <ipkg>: the build's identity (above); every dependency is a package built before it.
key() {
	local dir=$1 ipkg=$2 d
	{
		echo "$build_id"
		cat "$ipkg"
		# Every source file as it stands on disk, read from the file system (never git's index, which a copy without
		# .git lacks: a lister answering nothing there made every key one key, K-GATE-13); a package's sources are its
		# src/ directory's .idr files.
		(cd "$dir" && find src -name '*.idr' -type f -print0 | sort -z | xargs -0 -r sha256sum)
		for d in $(depends_of "$ipkg"); do echo "$d ${keys[$d]:-}"; done
	} | sha256sum | cut -c1-64
}
# prepare <dir> <ipkg> <key>: the package's build for this key, from the cache if it holds one (then 0), else its own
# build with the binaries of modules it no longer lists removed (then 1).
prepare() {
	local dir=$1 ipkg=$2 k=$3 listed f m
	if [ -d "$cache/$k" ]; then
		rm -rf "$dir/build"
		cp -a "$cache/$k" "$dir/build" || return 2
		return 0
	fi
	# An executable is built afresh on every miss: no binary of another source answers for this one.
	rm -rf "$dir/build/exec"
	listed=" $(modules_of "$ipkg" | tr '\n' ' ') "
	if [ -d "$dir/build/ttc" ]; then
		while IFS= read -r f; do
			m=${f#"$dir"/build/ttc/*/}
			m=${m%.tt[cm]}
			m=${m//\//.}
			[[ "$listed" == *" $m "* ]] || rm -f "$f"
		done < <(find "$dir/build/ttc" -name '*.tt[cm]')
	fi
	return 1
}
# store <dir> <key>: the package's build kept under its key (atomically: a concurrent gate's copy stands).
store() {
	local dir=$1 k=$2 tmp
	[ -d "$cache/$k" ] && return 0
	tmp=$(mktemp -d "$cache/.tmp.XXXXXX")
	cp -a "$dir/build/." "$tmp/"
	mv -T "$tmp" "$cache/$k" 2> /dev/null || rm -rf "$tmp"
}
# report <name> <dir> <ipkg> <key>: prepare, said; a failed restore from the cache fails the gate.
report() {
	local rc=0
	prepare "$2" "$3" "$4" || rc=$?
	case $rc in
		0) echo "idris: $1 (cached $4)" ;;
		1) echo "idris: $1" ;;
		*) echo "idris: $1: its cached build $4 could not be restored" >&2; exit 1 ;;
	esac
}
# build_engine: every package built (an executable package, grizzle-compile, built; any other installed) in
# dependency order, each listed module required, then the engine answering an unreadable request line GZ0001.
build_engine() {
	for package in "${packages[@]}"; do
		dir="$compiler/$package"
		ipkg=$(ls "$dir"/*.ipkg)
		k=$(key "$dir" "$ipkg")
		keys[grizzle-$package]=$k
		report "$package" "$dir" "$ipkg" "$k"
		if [ -n "$(executable_of "$ipkg")" ]; then
			# An executable package (grizzle-compile) is built, not installed.
			(cd "$dir" && "$idris2" --build "$(basename "$ipkg")" < /dev/null)
		else
			(cd "$dir" && "$idris2" --install "$(basename "$ipkg")" < /dev/null)
		fi
		# Every listed module built: idris2 0.8 exits 0 when an import is not found, so each module's binary is required.
		for module in $(modules_of "$ipkg"); do
			if ! ls "$dir"/build/ttc/*/"${module//.//}".ttc > /dev/null 2>&1; then
				echo "idris: $package: $module was not built" >&2
				exit 1
			fi
		done
		[ -d "$dir/build" ] && store "$dir" "$k"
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
