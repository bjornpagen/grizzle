#!/bin/bash
# The sealed hit (compiler/test/snapshot.sh) against the pinned Idris 2 itself, over three small packages: a library
# (sealtest-lib), an executable over it (sealtest-run) and a library over it (sealtest-use).
#
#   1. Built cold in one checkout, Idris is launched for each, and each build is sealed.
#   2. Built again in another checkout, the first removed: no Idris is launched for the library or the executable; the
#      library's install is the one Idris made (every file's path, mode and bytes); the executable runs from there.
#   3. A package over the library, edited, is built by Idris against the library installed from its seal.
#
# compiler/test/snapshot-idris.sh <idris2>
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
source "$here/snapshot.sh"
real_idris2=${1:?the pinned idris2}
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
cache="$t/store"
mkdir -p "$cache"
declare -A keys
lib=$("$real_idris2" --libdir)
version=$("$real_idris2" --version | sed -n 's/.*version \([0-9.]*\).*/\1/p')
toolchain=$(dirname "$(dirname "$lib")")
build_id=$(cd "$toolchain" && find idris2 chez -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-64)
export IDRIS2_DATA="$lib/support" IDRIS2_LIBS="$lib/lib"
# Every launch of Idris logged, then run.
idris2="$t/idris2"
printf '#!/bin/bash\necho "$2" >> "%s"\nexec "%s" "$@"\n' "$t/launches" "$real_idris2" > "$idris2"
chmod +x "$idris2"
floor_bytes() {
	echo 0
}
failed=0
fail() {
	echo "snapshot-idris: $*" >&2
	failed=1
}
# checkout <name> <use's text>: the three packages.
checkout() {
	local c="$t/$1"
	mkdir -p "$c/lib/src/Seal" "$c/run/src" "$c/use/src"
	printf 'package sealtest-lib\nopts = "--total"\nsourcedir = "src"\nmodules = Seal.A, Seal.B\n' > "$c/lib/sealtest-lib.ipkg"
	printf 'module Seal.A\n\nexport\nseven : Nat\nseven = 7\n' > "$c/lib/src/Seal/A.idr"
	printf 'module Seal.B\n\nimport Seal.A\n\nexport\nsaid : String\nsaid = "sealed " ++ show seven\n' > "$c/lib/src/Seal/B.idr"
	printf 'package sealtest-run\nopts = "--total"\nsourcedir = "src"\ndepends = sealtest-lib\nmodules = Main\nmain = Main\nexecutable = sealtest-run\n' > "$c/run/sealtest-run.ipkg"
	printf 'module Main\n\nimport Seal.B\n\nmain : IO ()\nmain = putStrLn said\n' > "$c/run/src/Main.idr"
	printf 'package sealtest-use\nopts = "--total"\nsourcedir = "src"\ndepends = sealtest-lib\nmodules = Use\n' > "$c/use/sealtest-use.ipkg"
	printf 'module Use\n\nimport Seal.B\n\nexport\nheard : String\nheard = said ++ "%s"\n' "$2" > "$c/use/src/Use.idr"
}
# build_in <name>: the three built in order into the checkout's own fresh prefix, as the gate builds (the libraries
# installed, the executable built), and the executable run from the checkout.
build_in() (
	export IDRIS2_PREFIX="$t/$1.prefix"
	export IDRIS2_PACKAGE_PATH="$lib:$IDRIS2_PREFIX/idris2-$version"
	mkdir -p "$IDRIS2_PREFIX"
	snapshot_root=$(mktemp -d "$t/$1/snapshots.XXXXXX")
	for p in lib run use; do
		verb=--install
		[ "$p" != run ] || verb=--build
		build_snapshot "$p" "$t/$1/$p" "$t/$1/$p/sealtest-$p.ipkg" "$verb"
		keys[sealtest-$p]=$snap_key
		publish
		give_back
	done
	[ "$("$t/$1/run/build/exec/sealtest-run")" = "sealed 7" ]
) > "$t/$1.out" 2>&1
# build <name>: build_in, its failure said; the packages Idris was launched for, on one line, in $launched.
build() {
	: > "$t/launches"
	build_in "$1" &
	wait $! || fail "$1: the build failed: $(cat "$t/$1.out")"
	launched=$(sed 's/\.ipkg$//; s/^sealtest-//' "$t/launches" | tr '\n' ' ')
}

checkout c0 ""
build c0
[ "$launched" = "lib run use " ] || fail "cold: Idris was launched for '$launched', not lib run use"
for p in lib run use; do
	[ -f "$t/c0/$p/build/.seal" ] || fail "cold: $p's build was not sealed: $(cat "$t/c0.out")"
done
installed() {
	inventory "$1"
	(cd "$1" && find . -type d -printf '%m %p\n' | LC_ALL=C sort)
}
installed "$(dirname "$(ls "$t"/c0.prefix/idris2-*/*/sealtest-lib.ipkg)")" > "$t/c0.installed"
rm -rf "$t/c0"
checkout c1 " again"
build c1
[ "$launched" = "use " ] || fail "warm: Idris was launched for '$launched', not use alone"
grep -q "Building Use" "$t/c1.out" || fail "warm: Idris did not build the edited package over the sealed install"
installed=$(dirname "$(ls "$t"/c1.prefix/idris2-*/*/sealtest-lib.ipkg)")
installed "$installed" | cmp -s - "$t/c0.installed" || fail "warm: the install from the seal is not the install Idris made: $(installed "$installed" | diff - "$t/c0.installed")"

[ "$failed" = 0 ] && echo "snapshot-idris: a sealed hit launches no Idris, installs as Idris does and runs from any checkout"
exit "$failed"
