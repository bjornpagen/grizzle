#!/bin/bash
# grizzle's Idris gate: the structural rules (compiler/test/structure.sh: no package cycle, module size, the freeze),
# then every package of compiler/ built and installed, in dependency order, into a scratch prefix
# (`idris2 --install`, every manifest stating `opts = "--total"`), then every test package built. Any error, any
# totality miss, any listed module left unbuilt fails it. land-push runs it on every landing (turbo task //#idris), so
# no landing, Idris or TypeScript, leaves next uncompilable.
#
# The Idris 2 it runs is the pinned one (compiler/test/idris2.sh).
set -euo pipefail
compiler=$(cd "$(dirname "$0")/.." && pwd)
idris2="$compiler/test/idris2.sh"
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
# Packages in dependency order (compiler/README.md).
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
for package in "${packages[@]}"; do
	dir="$compiler/$package"
	ipkg=$(ls "$dir"/*.ipkg)
	echo "idris: $package"
	rm -rf "$dir/build"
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
	for module in $(awk '/^modules[ \t]*=/{l=1; sub(/^modules[ \t]*=/,"")} l && /^[a-z]+[ \t]*=/ && !/^modules/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) if ($i !~ /^--/) print $i}' "$ipkg"); do
		if ! compgen -G "$dir/build/ttc/*/${module//.//}.ttc" > /dev/null; then
			echo "idris: $package: $module was not built" >&2
			exit 1
		fi
	done
	IDRIS2_PACKAGE_PATH="$IDRIS2_PACKAGE_PATH:$prefix/idris2-$version"
done
for test in "$compiler"/*/test/*.ipkg; do
	echo "idris: $(basename "$test")"
	(cd "$(dirname "$test")" && rm -rf build && "$idris2" --build "$(basename "$test")")
done
