#!/usr/bin/env bash
# Builds a self-contained native grizzle-compile artifact for the host target
# (linux-arm64, darwin-arm64, or linux-x64) using Chez Scheme 10.4.1 C embedding + statically
# linked libidris2_support.a, verifies zero non-system shared libraries and empty-environment
# (`env -i`) execution through a symlink, and optionally packs it into
# packages/engine/targets/<target>/ via scripts/dev/pack-engine.ts.
#
# Usage:
#   compiler/test/pack-standalone.sh [options] [out-dir]
# Options:
#   --build-only          Build and verify the standalone artifact into <out-dir> without running pack-engine.ts.
#   --source-ss <path>    Path to Idris-generated grizzle-compile.ss (default: compiler/build/exec/grizzle-compile_app/grizzle-compile.ss).
#   --pack-repo <path>    Repository root whose scripts/dev/pack-engine.ts performs packing (default: this repository root).
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
compiler="$repo/compiler"
idris2="$compiler/test/idris2.sh"

build_only=0
src_ss="$compiler/build/exec/grizzle-compile_app/grizzle-compile.ss"
pack_repo="$repo"
out_arg=""

while [[ $# -gt 0 ]]; do
	case "$1" in
		--build-only)
			build_only=1
			shift
			;;
		--source-ss)
			if [[ $# -lt 2 ]]; then
				echo "ERROR: --source-ss requires a path argument" >&2
				exit 2
			fi
			src_ss="$2"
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
	Linux/aarch64|Linux/arm64)  target="linux-arm64";  mtype="tarm64le" ;;
	Linux/x86_64)               target="linux-x64";    mtype="ta6le" ;;
	Darwin/arm64)               target="darwin-arm64"; mtype="tarm64osx" ;;
	*)
		echo "ERROR: unsupported host platform $(uname -s)/$(uname -m)" >&2
		exit 1
		;;
esac

if [[ ! -f "$src_ss" ]]; then
	echo "ERROR: $src_ss missing; run compiler/test/engine.sh first" >&2
	exit 1
fi

idris_libdir=$("$idris2" --libdir)
idris_lib="$idris_libdir/lib"
toolchain=$(dirname "$(dirname "$idris_libdir")")
chez_bin="$toolchain/chez/bin/scheme"
chez_csv=$(find "$toolchain/chez/lib" -maxdepth 2 -type d -name "$mtype" | head -n 1)

for req in "$chez_bin" "$chez_csv/scheme.h" "$chez_csv/libkernel.a" "$chez_csv/liblz4.a" "$chez_csv/libz.a" "$chez_csv/petite.boot" "$chez_csv/scheme.boot" "$idris_lib/libidris2_support.a"; do
	if [[ ! -f "$req" ]]; then
		echo "ERROR: missing required toolchain file: $req" >&2
		exit 1
	fi
done

work=$(mktemp -d "${TMPDIR:-/tmp}/grizzle-standalone.XXXXXX")
trap 'rm -rf "$work"' EXIT
dist="$work/dist"
mkdir -p "$work/build" "$dist"

# 1. Strip the line-1 machine-local shebang and switch libidris2_support.so to in-process FFI lookup
#    `(load-shared-object #f)` so Chez resolves idris2_* symbols directly from the statically linked binary.
python3 - "$src_ss" "$work/build/grizzle-compile.ss" <<'PATCH_SS'
import sys
src, dst = sys.argv[1], sys.argv[2]
lines = open(src, 'r', encoding='utf-8').readlines()
if lines and lines[0].startswith('#!'):
    lines = lines[1:]
text = ''.join(lines)
needle = '(load-shared-object "libidris2_support.so")'
if needle not in text:
    sys.stderr.write(f"ERROR: expected {needle!r} in {src}\n")
    sys.exit(1)
text = text.replace(needle, '(load-shared-object #f)', 1)
open(dst, 'w', encoding='utf-8').write(text)
PATCH_SS

# 2. Compile grizzle-compile.ss from relative path with inspector info disabled so the FASL carries
#    zero shebang and zero machine-local absolute paths (/home/..., /Users/...).
(
	cd "$work/build"
	"$chez_bin" -q <<'SCHEME'
(parameterize ([optimize-level 3]
               [compile-file-message #f]
               [generate-inspector-information #f])
  (compile-program "grizzle-compile.ss" "grizzle-compile.so"))
(exit 0)
SCHEME
)

# 3. Compile native C host binary statically linking libidris2_support.a, libkernel.a, liblz4.a, libz.a.
cp "$compiler/tools/standalone-chez.c" "$work/build/standalone-chez.c"
(
	cd "$work/build"
	cc_bin="${CC:-cc}"
	if [[ "$target" == darwin-* ]]; then
		"$cc_bin" -O2 -std=c11 -Wall -Wextra -Werror \
			-I"$chez_csv" \
			standalone-chez.c \
			-Wl,-force_load,"$idris_lib/libidris2_support.a" \
			"$chez_csv/libkernel.a" "$chez_csv/liblz4.a" "$chez_csv/libz.a" \
			-lm -ldl -lpthread -liconv \
			-o "$dist/grizzle-compile"
		codesign -s - --force "$dist/grizzle-compile"
	else
		"$cc_bin" -O2 -std=c11 -Wall -Wextra -Werror \
			-ffile-prefix-map="$work=." -ffile-prefix-map="$repo=." -ffile-prefix-map="$toolchain=." \
			-I"$chez_csv" \
			standalone-chez.c \
			-Wl,--whole-archive "$idris_lib/libidris2_support.a" -Wl,--no-whole-archive \
			"$chez_csv/libkernel.a" "$chez_csv/liblz4.a" "$chez_csv/libz.a" \
			-lm -ldl -lpthread -Wl,--export-dynamic \
			-o "$dist/grizzle-compile"
	fi
)

# 4. Copy only the 3 runtime data files beside the native binary (no .ss, no compileChez, no .so shared lib).
install -m 0644 "$work/build/grizzle-compile.so" "$dist/grizzle-compile.so"
install -m 0644 "$chez_csv/petite.boot" "$dist/petite.boot"
install -m 0644 "$chez_csv/scheme.boot" "$dist/scheme.boot"
chmod 0755 "$dist/grizzle-compile"

# 5. Verify shared-library closure: only platform C/math/dl/pthread/System/iconv libraries allowed.
if [[ "$target" == darwin-* ]]; then
	bad=$(otool -L "$dist/grizzle-compile" | tail -n +2 | awk '{print $1}' | grep -Ev '^(/usr/lib/libSystem\.B\.dylib|/usr/lib/libiconv\.2\.dylib)$' || true)
else
	bad=$(ldd "$dist/grizzle-compile" | awk '/=>/ {print $1} !/=>/ && /^\t\// {print $1}' | grep -Ev '^(linux-vdso\.so\.1|libc\.so\.6|libm\.so\.6|libdl\.so\.2|libpthread\.so\.0|librt\.so\.1|/lib.*/ld-linux.*)$' || true)
fi
if [[ -n "$bad" ]]; then
	echo "ERROR: standalone binary linked unexpected shared libraries:" >&2
	echo "$bad" >&2
	exit 1
fi

# 6. Verify empty-environment (`env -i`) smoke test through a symlink (simulating pnpm node_modules/.bin).
ln -s "$dist/grizzle-compile" "$work/symlinked-grizzle-compile"
printf 'x\n' | env -i "$work/symlinked-grizzle-compile" | node --disable-proto=delete --disable-sigusr1 -e '
	const text = require("node:fs").readFileSync(0, "utf8");
	if (!/^[^\r\n]+\n$/.test(text)) throw Error("expected one engine answer line");
	const { format, version, answer } = JSON.parse(text);
	if (format !== "grizzle.engine.answer" || version !== 2 ||
	    answer?.kind !== "unreadable" || answer.code !== "GZ0001") {
		throw Error("expected GZ0001 from standalone binary under env -i");
	}
'
printf '{"format":"grizzle.engine.request","request":{"kind":"generate"},"version":1}\n' | env -i "$work/symlinked-grizzle-compile" | node --disable-proto=delete --disable-sigusr1 -e '
	const text = require("node:fs").readFileSync(0, "utf8");
	if (!/^[^\r\n]+\n$/.test(text)) throw Error("expected one engine answer line");
	const { format, version, answer } = JSON.parse(text);
	if (format !== "grizzle.engine.answer" || version !== 2 ||
	    answer?.kind !== "unreadable" || answer.code !== "GZ0002") {
		throw Error("expected GZ0002 from standalone binary under env -i");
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
	echo "built standalone $target in $out (4 files; pack-engine skipped by --build-only)"
	exit 0
fi

# 7. Pack and verify manifest + binary/leak guards via pack-engine.ts.
node --disable-proto=delete --disable-sigusr1 "$pack_repo/scripts/dev/pack-engine.ts" "$target" "$out" grizzle-compile
