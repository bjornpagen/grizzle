#!/usr/bin/env bash
# Builds a self-contained native grizzle-compile binary for the host target
# (linux-arm64, darwin-arm64, or linux-x64) using the native idris-llvm compiler,
# verifies zero non-system shared libraries and empty-environment (`env -i`)
# execution through a symlink, and optionally packs it into
# packages/engine/targets/<target>/ via scripts/dev/pack-engine.ts.
#
# Usage:
#   compiler/test/pack-native-llvm.sh [options] [out-dir]
# Options:
#   --build-only               Build and verify the standalone artifact into <out-dir> without running pack-engine.ts.
#   --idris-llvm-root <dir>    Path to an idris-llvm checkout with build/self/native published (default: $IDRIS_LLVM_ROOT or ~/Documents/idris-llvm).
#   --precompiled <path>       Use an already-built grizzle-compile native binary instead of rebuilding.
#   --pack-repo <path>         Repository root whose scripts/dev/pack-engine.ts performs packing (default: this repository root).
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)
compiler="$repo/compiler"

build_only=0
idris_llvm_root="${IDRIS_LLVM_ROOT:-$HOME/Documents/idris-llvm}"
precompiled=""
pack_repo="$repo"
out_arg=""

while [[ $# -gt 0 ]]; do
	case "$1" in
		--build-only)
			build_only=1
			shift
			;;
		--idris-llvm-root)
			if [[ $# -lt 2 ]]; then
				echo "ERROR: --idris-llvm-root requires a directory argument" >&2
				exit 2
			fi
			idris_llvm_root="$2"
			shift 2
			;;
		--precompiled)
			if [[ $# -lt 2 ]]; then
				echo "ERROR: --precompiled requires a binary path" >&2
				exit 2
			fi
			precompiled="$2"
			shift 2
			;;
		--pack-repo)
			if [[ $# -lt 2 ]]; then
				echo "ERROR: --pack-repo requires a directory argument" >&2
				exit 2
			fi
			pack_repo="$2"
			shift 2
			;;
		--*)
			echo "ERROR: unknown option $1" >&2
			exit 2
			;;
		*)
			if [[ -n "$out_arg" ]]; then
				echo "ERROR: unexpected extra positional argument $1" >&2
				exit 2
			fi
			out_arg="$1"
			shift
			;;
	esac
done

if [[ "$build_only" -eq 1 && -z "$out_arg" ]]; then
	echo "ERROR: --build-only requires an explicit <out-dir> argument" >&2
	exit 2
fi

case "$(uname -s)/$(uname -m)" in
	Linux/aarch64|Linux/arm64) target="linux-arm64" ;;
	Linux/x86_64)              target="linux-x64" ;;
	Darwin/arm64)              target="darwin-arm64" ;;
	*)
		echo "ERROR: unsupported host platform $(uname -s)/$(uname -m)" >&2
		exit 1
		;;
esac

work=$(mktemp -d "${TMPDIR:-/tmp}/grizzle-native-llvm.XXXXXX")
trap 'rm -rf "$work"' EXIT
dist="$work/dist"
mkdir -p "$dist"

if [[ -n "$precompiled" ]]; then
	if [[ ! -x "$precompiled" ]]; then
		echo "ERROR: precompiled binary not found or not executable: $precompiled" >&2
		exit 1
	fi
	install -m 0755 "$precompiled" "$dist/grizzle-compile"
else
	root=$(cd "$idris_llvm_root" && pwd -P)
	if [[ ! -e "$root/build/self/native/idris-llvm" ]]; then
		echo "ERROR: native stage3 compiler not found under $root/build/self/native; run ./dev self in idris-llvm first" >&2
		exit 1
	fi
	stage3=$(readlink -f "$root/build/self/native")
	run_dir=$(dirname "$stage3")
	llvm_bin="$run_dir/.toolchain/llvm/bin"
	if [[ ! -d "$llvm_bin" ]]; then
		llvm_bin="$root/.toolchain/llvm/bin"
	fi
	native_compiler="$stage3/idris-llvm"
	native_prefix="$stage3/prefix"
	native_runtime="$run_dir/build/dev/runtime"
	if [[ ! -f "$native_runtime/libidris_rt.a" ]]; then
		native_runtime="$root/build/hosted/current/runtime"
	fi
	for req in "$native_compiler" "$native_prefix" "$native_runtime/libidris_rt.a"; do
		if [[ ! -e "$req" ]]; then
			echo "ERROR: missing required idris-llvm artifact: $req" >&2
			exit 1
		fi
	done

	mkdir -p "$work/tmp" "$work/build"
	(
		cd "$compiler"
		export IDRIS_LLVM_ROOT="$root"
		export IDRIS_LLVM_RUNTIME_DIR="$native_runtime"
		export PATH="$llvm_bin:$PATH"
		export TMPDIR="$work/tmp"
		"$native_compiler" \
			--prefix "$native_prefix" \
			--source-dir src \
			--total \
			--stats \
			-o "$work/build/grizzle-compile" \
			src/Main.idr
	)
	install -m 0755 "$work/build/grizzle-compile" "$dist/grizzle-compile"
fi

# Verify shared-library closure: only platform C/math/dl/pthread/System/iconv libraries allowed.
if [[ "$target" == darwin-* ]]; then
	bad=$(otool -L "$dist/grizzle-compile" | tail -n +2 | awk '{print $1}' | grep -Ev '^(/usr/lib/libSystem\.B\.dylib|/usr/lib/libiconv\.2\.dylib)$' || true)
else
	bad=$(ldd "$dist/grizzle-compile" | awk '/=>/ {print $1} !/=>/ && /^\t\// {print $1}' | grep -Ev '^(linux-vdso\.so\.1|libc\.so\.6|libm\.so\.6|libdl\.so\.2|libpthread\.so\.0|librt\.so\.1|/lib.*/ld-linux.*)$' || true)
fi
if [[ -n "$bad" ]]; then
	echo "ERROR: native binary linked unexpected shared libraries:" >&2
	echo "$bad" >&2
	exit 1
fi

# Verify empty-environment (`env -i`) smoke tests through a symlink (simulating pnpm node_modules/.bin).
ln -s "$dist/grizzle-compile" "$work/symlinked-grizzle-compile"
printf 'x\n' | env -i "$work/symlinked-grizzle-compile" | node --disable-proto=delete --disable-sigusr1 -e '
	const text = require("node:fs").readFileSync(0, "utf8");
	if (!/^[^\r\n]+\n$/.test(text)) throw Error("expected one engine answer line");
	const { format, version, answer } = JSON.parse(text);
	if (format !== "grizzle.engine.answer" || version !== 2 ||
	    answer?.kind !== "unreadable" || answer.code !== "GZ0001") {
		throw Error("expected GZ0001 from native binary under env -i");
	}
'
printf '{"format":"grizzle.engine.request","request":{"kind":"generate"},"version":1}\n' | env -i "$work/symlinked-grizzle-compile" | node --disable-proto=delete --disable-sigusr1 -e '
	const text = require("node:fs").readFileSync(0, "utf8");
	if (!/^[^\r\n]+\n$/.test(text)) throw Error("expected one engine answer line");
	const { format, version, answer } = JSON.parse(text);
	if (format !== "grizzle.engine.answer" || version !== 2 ||
	    answer?.kind !== "unreadable" || answer.code !== "GZ0002") {
		throw Error("expected GZ0002 from native binary under env -i");
	}
'

out="$dist"
if [[ -n "$out_arg" ]]; then
	mkdir -p "$out_arg"
	rm -f "$out_arg/grizzle-compile" "$out_arg/grizzle-compile.so" "$out_arg/petite.boot" "$out_arg/scheme.boot"
	cp -a "$dist/." "$out_arg/"
	out="$out_arg"
fi

if [[ "$build_only" -eq 1 ]]; then
	echo "built native idris-llvm $target in $out (1 file; pack-engine skipped by --build-only)"
	exit 0
fi

# Pack and verify manifest + ELF/Mach-O + path-leak guards via pack-engine.ts.
node --disable-proto=delete --disable-sigusr1 "$pack_repo/scripts/dev/pack-engine.ts" "$target" "$out" grizzle-compile
