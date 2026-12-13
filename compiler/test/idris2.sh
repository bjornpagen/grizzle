#!/bin/bash
# The pinned Idris 2: the toolchain's stock Idris 2 0.8.0, built from idris-llvm's pinned source with its checker
# patches (IDRIS-FIX; 172-idris-size-change-closure among them), on the pinned Chez: the one idris2 every compiler
# script runs. The checker's fixes reach the gate by rebuilding that toolchain. It is built on the machine, never
# fetched; a machine without it fails here, naming what to build.
set -euo pipefail
toolchain="$HOME/.cache/grizzle/idris-llvm/.toolchain"
if [ ! -x "$toolchain/idris2/bin/idris2" ] || [ ! -x "$toolchain/chez/bin/scheme" ]; then
	echo "compiler/test/idris2.sh: the pinned Idris 2 is not built at $toolchain/idris2 (Chez at $toolchain/chez)" >&2
	exit 70
fi
export PATH="$toolchain/chez/bin:$PATH"
exec "$toolchain/idris2/bin/idris2" "$@"
