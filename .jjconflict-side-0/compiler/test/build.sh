#!/bin/bash
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
# grizzle's Idris gate: the structural rule (compiler/test/structure.sh: no package cycle),
=======
# grizzle's Idris gate: the structural rule (compiler/test/structure.sh: no package cycle) and the compile-fail tests'
# rule (compiler/test/negatives.sh: each names its error and its positive control, is built, and holds its bug class),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
# grizzle's Idris gate: the structural rule (compiler/test/structure.sh: no package cycle) and the compile-fail tests'
# rule (compiler/test/negatives.sh: each names its error and its positive control, is built, and holds its bug class),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
# grizzle's Idris gate: the structural rule (compiler/test/structure.sh: no package cycle) and the compile-fail tests'
# rule (compiler/test/negatives.sh: each names its error and its positive control, is built, and holds its bug class),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
# grizzle's Idris gate: the structural rule (compiler/test/structure.sh: no package cycle) and the compile-fail tests'
# rule (compiler/test/negatives.sh: each names its error and its positive control, is built, and holds its bug class),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# then every package of compiler/ built and installed, in dependency order, into a scratch prefix
# (`idris2 --install`, every manifest stating `opts = "--total"` and listing at least one module), the engine
# (grizzle-compile) answering a request, and every test package built and each one with an executable run. Any error,
# any totality miss, any listed module left unbuilt, any test exiting other than 0, any test package tests.list names
# missing, fails it. land-push runs it on every landing (turbo task //#idris), so
# no landing, Idris or TypeScript, leaves next uncompilable.
#
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
# Content-addressed, so a rebase re-gates in seconds: every package (and test package) has a key, the SHA-256 of the
# idris2 build (the bytes of the pinned Idris 2 and its Chez), its manifest, each source file's path and bytes, and the keys of the packages it depends on. A
# package whose key has a build under ~/.cache/grizzle/idris-ttc/<key> takes that build, exactly this source's; any other
# package is built where it stands, its binaries of modules no longer listed deleted first, so Idris re-checks only
# the modules whose source or imports changed, and its build is then stored under its key. The gate stays complete:
# every listed module of exactly this source has its .ttc, built --total, and no package cycle.
#
# The Idris 2 it runs is the pinned one (compiler/test/idris2.sh).
set -euo pipefail
shopt -s inherit_errexit
compiler=$(cd "$(dirname "$0")/.." && pwd)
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
"$compiler/test/structure.sh"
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# Content-addressed, so a rebase re-gates in seconds: every package (and test package) is built from a private
# snapshot of its manifest and sources, keyed by the SHA-256 of the idris2 build (the bytes of the pinned Idris 2 and
# its Chez), the manifest, each source file's path and bytes, and the keys of the packages it depends on. A package
# whose key has a complete build under ~/.cache/grizzle/idris-ttc/<key> takes that build, exactly this source's; any
# other is built from its snapshot with the checkout's build (its binaries of modules no longer listed deleted,
# those of changed sources too), so Idris re-checks only the modules whose source or imports changed, and its build is
# then stored under its key by one rename (compiler/test/snapshot.sh; snapshot-store.sh holds it). The gate stays
# complete: every listed module of exactly this source has its .ttc, built --total, and no package cycle.
#
# The Idris 2 it runs is the pinned one (compiler/test/idris2.sh).
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
"$compiler/test/structure.sh"
"$compiler/test/negatives.sh"
"$compiler/test/snapshot-store.sh"
"$compiler/test/edsl/counterparts-loud.sh"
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
# Totality is every manifest's own option (`opts = "--total"`), never a flag of this script (a package's options
# cannot be overridden from the command line): a manifest without it fails here.
# A manifest listing no module is refused: a package is its modules.
for ipkg in "$compiler"/*/*.ipkg "$compiler"/*/test/*.ipkg; do
	if ! grep -q '^opts *= *"--total"' "$ipkg"; then
		echo "idris: $ipkg does not state opts = \"--total\"" >&2
		exit 1
	fi
	if [ -z "$(modules_of "$ipkg")" ]; then
		echo "idris: $ipkg lists no module" >&2
		exit 1
	fi
done
# Every test package tests.list names stands (a test package is deleted only with its line), and every test package
# present is held: one tests.list names by its mode, any other by its manifest's (an executable is run, a package
# of none is proved by building it).
listed_tests=$(sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$compiler/test/tests.list" | awk '{print $1}' | sort)
present_tests=$(cd "$compiler" && ls */test/*.ipkg | sort)
missing_tests=$(comm -23 <(echo "$listed_tests") <(echo "$present_tests"))
if [ -n "$missing_tests" ]; then
	echo "idris: compiler/test/tests.list names test packages absent from compiler/ (delete a test package with its line):" >&2
	echo "$missing_tests" >&2
	exit 1
fi
held_tests=$(
	sed -e 's/#.*//' -e '/^[[:space:]]*$/d' "$compiler/test/tests.list"
	for t in $(comm -13 <(echo "$listed_tests") <(echo "$present_tests")); do
		if [ -n "$(executable_of "$compiler/$t")" ]; then echo "$t run"; else echo "$t proved"; fi
	done
)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
build_engine
# An executable test package's executable, kept out of its directory's build, which the next test package of that
# directory replaces: the gate's own compiler/test/build/tools/<exe> (its launcher and its _app), what a test outside
# compiler/ runs (a run test's too: test/pg/watch runs grizzle-watch-test's print-hub).
keep_tool() {
	mkdir -p "$compiler/test/build/tools"
	rm -rf "$compiler/test/build/tools/$1" "$compiler/test/build/tools/${1}_app"
	cp -a "$snap/build/exec/$1" "$snap/build/exec/${1}_app" "$compiler/test/build/tools/"
}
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
# The list is read on its own descriptor, so no test reads it as its input; every test's input is empty.
while read -r test how <&3 || [ -n "${test:-}" ]; do
	test="$compiler/$test"
	dir=$(dirname "$test")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	k=$(key "$dir" "$test")
	report "$(basename "$test")" "$dir" "$test" "$k"
	(cd "$dir" && "$idris2" --build "$(basename "$test")" < /dev/null)
	for module in $(modules_of "$test"); do
		if ! ls "$dir"/build/ttc/*/"${module//.//}".ttc > /dev/null 2>&1; then
			echo "idris: $(basename "$test"): $module was not built" >&2
			exit 1
		fi
	done
=======
	build_snapshot "$(basename "$test")" "$dir" "$test" --build
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	build_snapshot "$(basename "$test")" "$dir" "$test" --build
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	build_snapshot "$(basename "$test")" "$dir" "$test" --build
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	build_snapshot "$(basename "$test")" "$dir" "$test" --build
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	case "$how" in
		proved)
			if [ -n "$(executable_of "$test")" ]; then
				echo "idris: $(basename "$test") is listed proved but builds an executable: list it run" >&2
				exit 1
			fi
			;;
		run)
			exe=$(executable_of "$test")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			if [ -z "$exe" ] || [ ! -x "$dir/build/exec/$exe" ]; then
=======
			if [ -z "$exe" ] || [ ! -x "$snap/build/exec/$exe" ]; then
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			if [ -z "$exe" ] || [ ! -x "$snap/build/exec/$exe" ]; then
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			if [ -z "$exe" ] || [ ! -x "$snap/build/exec/$exe" ]; then
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			if [ -z "$exe" ] || [ ! -x "$snap/build/exec/$exe" ]; then
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				echo "idris: $(basename "$test") is listed run but built no executable" >&2
				exit 1
			fi
			rm -f "$prefix/test.out"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			if ! (cd "$dir" && "./build/exec/$exe" < /dev/null > "$prefix/test.out" 2>&1); then
=======
			if ! (cd "$dir" && "$snap/build/exec/$exe" < /dev/null > "$prefix/test.out" 2>&1); then
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			if ! (cd "$dir" && "$snap/build/exec/$exe" < /dev/null > "$prefix/test.out" 2>&1); then
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			if ! (cd "$dir" && "$snap/build/exec/$exe" < /dev/null > "$prefix/test.out" 2>&1); then
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			if ! (cd "$dir" && "$snap/build/exec/$exe" < /dev/null > "$prefix/test.out" 2>&1); then
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				cat "$prefix/test.out" >&2
				echo "idris: $(basename "$test") failed" >&2
				exit 1
			fi
			echo "idris: $(basename "$test") ran: $(tail -1 "$prefix/test.out")"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
			keep_tool "$exe"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			keep_tool "$exe"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			keep_tool "$exe"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			keep_tool "$exe"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			;;
		built)
			# A tool beside the tests (it takes arguments a gate has none of): built, its executable required, not run.
			exe=$(executable_of "$test")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			if [ -z "$exe" ] || [ ! -x "$dir/build/exec/$exe" ]; then
				echo "idris: $(basename "$test") is listed built but built no executable" >&2
				exit 1
			fi
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if [ -z "$exe" ] || [ ! -x "$snap/build/exec/$exe" ]; then
				echo "idris: $(basename "$test") is listed built but built no executable" >&2
				exit 1
			fi
			keep_tool "$exe"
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
			;;
		*) echo "idris: tests.list: $test is neither run, proved nor built" >&2; exit 1 ;;
	esac
	# Kept under its key only once it passed.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	store "$dir" "$k"
=======
	publish
	give_back
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	publish
	give_back
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	publish
	give_back
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	publish
	give_back
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	test=
done 3< <(echo "$held_tests")
# The Idris API's counterparts, against the packages installed above.
"$compiler/test/edsl/counterparts.sh" "$idris2"
