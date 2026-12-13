#!/bin/bash
# grizzle's Idris gate: the structural rule (compiler/test/structure.sh: no package cycle),
# then every package of compiler/ built and installed, in dependency order, into a scratch prefix
# (`idris2 --install`, every manifest stating `opts = "--total"`), then every test package built. Any error, any
# totality miss, any listed module left unbuilt fails it. land-push runs it on every landing (turbo task //#idris), so
# no landing, Idris or TypeScript, leaves next uncompilable.
#
# Content-addressed, so a rebase re-gates in seconds: every package (and test package) has a key, the SHA-256 of the
# idris2 build, its manifest, each source file's path and bytes, and the keys of the packages it depends on. A
# package whose key has a build under ~/.cache/grizzle/idris-ttc/<key> takes that build, exactly this source's; any other
# package is built where it stands, its binaries of modules no longer listed deleted first, so Idris re-checks only
# the modules whose source or imports changed, and its build is then stored under its key. The gate stays complete:
# every listed module of exactly this source has its .ttc, built --total, and no package cycle.
#
# The Idris 2 it runs is the pinned one (compiler/test/idris2.sh).
set -euo pipefail
compiler=$(cd "$(dirname "$0")/.." && pwd)
idris2="$compiler/test/idris2.sh"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/idris-ttc"
mkdir -p "$cache"
build_id=$("$idris2" --version)
declare -A keys
prefix=$(mktemp -d)
trap 'rm -rf "$prefix"' EXIT
# The pinned build's own libraries (prelude, base), read before the prefix moves, stay found beside the scratch prefix.
export IDRIS2_PACKAGE_PATH
IDRIS2_PACKAGE_PATH=$("$idris2" --libdir)
# And its code generator's support files and libraries, which Idris looks for under the prefix.
export IDRIS2_DATA="$IDRIS2_PACKAGE_PATH/support"
export IDRIS2_LIBS="$IDRIS2_PACKAGE_PATH/lib"
version=$("$idris2" --version | sed -n 's/.*version \([0-9.]*\).*/\1/p')
# The directory name of this compiler's binaries (its ttc version), as the pinned prelude is installed.
ttcversion=$(basename "$(find "$IDRIS2_PACKAGE_PATH/prelude-$version" -mindepth 1 -maxdepth 1 -type d)")
export IDRIS2_PREFIX="$prefix"
# Packages in dependency order: each depends only on packages before it (structure.sh).
packages=(core ir edsl analysis plan ddl lower den oracle compile)
"$compiler/test/structure.sh"
# Totality is every manifest's own option (`opts = "--total"`), never a flag of this script (a package's options
# cannot be overridden from the command line): a manifest without it fails here.
for ipkg in "$compiler"/*/*.ipkg "$compiler"/*/test/*.ipkg; do
	if ! grep -q '^opts *= *"--total"' "$ipkg"; then
		echo "idris: $ipkg does not state opts = \"--total\"" >&2
		exit 1
	fi
done
# The modules a manifest lists.
modules_of() {
	awk '/^modules[ \t]*=/{l=1; sub(/^modules[ \t]*=/,"")} l && /^[a-z]+[ \t]*=/ && !/^modules/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) if ($i !~ /^--/) print $i}' "$1"
}
# The packages a manifest depends on.
depends_of() {
	awk '/^depends[ \t]*=/{l=1; sub(/^depends[ \t]*=/,"")} l && /^[a-z]+[ \t]*=/ && !/^depends/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$1"
}
# key <dir> <ipkg>: the build's identity (above); every dependency is a package built before it.
key() {
	local dir=$1 ipkg=$2 d
	{
		echo "$build_id"
		cat "$ipkg"
		(cd "$dir" && git ls-files -co --exclude-standard -- 'src/*.idr' 'src/**/*.idr' | sort | while read -r f; do echo "$f $(sha256sum < "$f")"; done)
		for d in $(depends_of "$ipkg"); do echo "$d ${keys[$d]:-}"; done
	} | sha256sum | cut -c1-64
}
# prepare <dir> <ipkg> <key>: the package's build for this key, from the cache if it holds one (then 0), else its own
# build with the binaries of modules it no longer lists removed (then 1).
prepare() {
	local dir=$1 ipkg=$2 k=$3 listed f m
	if [ -d "$cache/$k" ]; then
		rm -rf "$dir/build"
		cp -a "$cache/$k" "$dir/build"
		return 0
	fi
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
for package in "${packages[@]}"; do
	dir="$compiler/$package"
	ipkg=$(ls "$dir"/*.ipkg)
	k=$(key "$dir" "$ipkg")
	keys[grizzle-$package]=$k
	if prepare "$dir" "$ipkg" "$k"; then echo "idris: $package (cached $k)"; else echo "idris: $package"; fi
	if grep -q '^executable' "$ipkg"; then
		# An executable package (grizzle-compile) is built, not installed; it builds once its modules have landed.
		if grep -q '^modules' "$ipkg"; then
			(cd "$dir" && "$idris2" --build "$(basename "$ipkg")")
		fi
	else
		(cd "$dir" && "$idris2" --install "$(basename "$ipkg")")
		# A package whose modules have not landed yet installs no binaries, and Idris then refuses it as a dependency
		# ("no compatible binaries"): its empty set of modules is compiled by this compiler, so its binaries directory
		# is made empty.
		installed="$prefix/idris2-$version/$(sed -n 's/^package[ \t]*//p' "$ipkg")-0"
		mkdir -p "$installed/$ttcversion"
	fi
	# Every listed module built: idris2 0.8 exits 0 when an import is not found, so each module's binary is required.
	for module in $(modules_of "$ipkg"); do
		if ! compgen -G "$dir/build/ttc/*/${module//.//}.ttc" > /dev/null; then
			echo "idris: $package: $module was not built" >&2
			exit 1
		fi
	done
	[ -d "$dir/build" ] && store "$dir" "$k"
	IDRIS2_PACKAGE_PATH="$IDRIS2_PACKAGE_PATH:$prefix/idris2-$version"
done
for test in "$compiler"/*/test/*.ipkg; do
	dir=$(dirname "$test")
	k=$(key "$dir" "$test")
	if prepare "$dir" "$test" "$k"; then
		echo "idris: $(basename "$test") (cached $k)"
		continue
	fi
	echo "idris: $(basename "$test")"
	(cd "$dir" && "$idris2" --build "$(basename "$test")")
	store "$dir" "$k"
done
# The Idris API's counterparts, against the packages installed above.
"$compiler/test/edsl/counterparts.sh" "$idris2"
