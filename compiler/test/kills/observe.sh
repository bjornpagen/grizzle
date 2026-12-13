#!/bin/bash
# Lane KILLS' observers: each directory under compiler/test/kills/ holding an .ipkg is an independent observer of one
# claim (cover/: Analysis.Cover's inclusion timing; utf8/: the byte boundary's UTF-8 decoder). This installs the grizzle packages the observer's manifest depends
# on, in compiler/test/build.sh's order and environment, into a scratch prefix, builds the observer and runs it; its exit
# is the observer's. Run compiler/test/build.sh first (it leaves each package's build/ directory behind).
#
#   compiler/test/kills/observe.sh <observer>     e.g. cover
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
compiler=$(cd "$here/../.." && pwd)
idris2="$compiler/test/idris2.sh"
observer=${1:?the observer: a directory under compiler/test/kills holding an .ipkg}
dir="$here/$observer"
ipkg=$(ls "$dir"/*.ipkg)
prefix=$(mktemp -d)
trap 'rm -rf "$prefix"' EXIT
export IDRIS2_PACKAGE_PATH
IDRIS2_PACKAGE_PATH=$("$idris2" --libdir)
export IDRIS2_DATA="$IDRIS2_PACKAGE_PATH/support"
export IDRIS2_LIBS="$IDRIS2_PACKAGE_PATH/lib"
version=$("$idris2" --version | sed -n 's/.*version \([0-9.]*\).*/\1/p')
export IDRIS2_PREFIX="$prefix"
depends=" $(awk '/^depends[ \t]*=/{l=1; sub(/^depends[ \t]*=/,"")} l && /^[a-z]+[ \t]*=/ && !/^depends/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$ipkg" | tr '\n' ' ') "
for package in core ir edsl analysis plan ddl lower den oracle; do
	[[ "$depends" == *" grizzle-$package "* ]] || continue
	(cd "$compiler/$package" && "$idris2" --install "grizzle-$package.ipkg" > /dev/null)
	IDRIS2_PACKAGE_PATH="$IDRIS2_PACKAGE_PATH:$prefix/idris2-$version"
done
(cd "$dir" && "$idris2" --build "$(basename "$ipkg")")
exe=$(sed -n 's/^executable[ \t]*=[ \t]*//p' "$ipkg")
cd "$dir" && exec "./build/exec/$exe"
