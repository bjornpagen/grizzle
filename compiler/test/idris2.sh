#!/bin/bash
# The pinned Idris 2 (stock Idris 2 0.8.0 from idris-llvm's pinned source and patches, bootstrapped on the pinned Chez):
# the one idris2 every compiler script runs. It is built on the machine, never fetched; a machine without it fails here,
# naming what to build.
set -euo pipefail
toolchain="$HOME/.cache/grizzle/idris-llvm/.toolchain"
build="$HOME/.cache/grizzle/C-CORE-idris/src/bootstrap-build"
if [ ! -x "$build/bin/idris2" ] || [ ! -x "$toolchain/chez/bin/scheme" ]; then
	echo "compiler/test/idris2.sh: the pinned Idris 2 is not built at $build (Chez at $toolchain/chez)" >&2
	exit 70
fi
export PATH="$toolchain/chez/bin:$PATH"
exec "$build/bin/idris2" "$@"
