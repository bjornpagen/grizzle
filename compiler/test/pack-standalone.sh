#!/usr/bin/env bash
# Builds a self-contained native grizzle-compile artifact for the host target
# (linux-arm64, darwin-arm64, or linux-x64) using Chez Scheme 10.4.1 C embedding + statically
# linked libidris2_support.a, verifies compiler source provenance, clean compiler/ worktree,
# zero non-system shared libraries and empty-environment (`env -i`) execution through a symlink,
# and optionally packs it into packages/engine/targets/<target>/ via scripts/dev/pack-engine.ts.
#
# Usage:
#   compiler/test/pack-standalone.sh [options] [out-dir]
# Options:
#   --build-only          Build and verify the standalone artifact into <out-dir> without running pack-engine.ts.
#   --source-ss <path>    Path to Idris-generated grizzle-compile.ss (default: compiler/build/exec/grizzle-compile_app/grizzle-compile.ss).
#                         Requires a verified <path>.stamp; never auto-rebuilds.
#   --pack-repo <path>    Repository root whose scripts/dev/pack-engine.ts performs packing (default: this repository root).
#                         Its compiler/ sources must compute the exact same source_key as this repository.
#   --rebuild             Unconditionally rebuild via compiler/test/engine.sh before verifying and packing.
#   --no-rebuild          Refuse (exit 1) if grizzle-compile.ss or its .stamp is missing or stale instead of rebuilding.
#   --verify-only         Alias for --no-rebuild.
#   --allow-dirty         Allow packing even if compiler/ has uncommitted edits or untracked files.
set -euo pipefail
shopt -s inherit_errexit

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)
compiler="$repo/compiler"
idris2="$compiler/test/idris2.sh"

build_only=0
allow_dirty=0
rebuild_mode="auto"
source_ss_explicit=0
src_ss="$compiler/build/exec/grizzle-compile_app/grizzle-compile.ss"
pack_repo="$repo"
out_arg=""

while [[ $# -gt 0 ]]; do
	case "$1" in
		--build-only)
			build_only=1
			shift
			;;
		--allow-dirty)
			allow_dirty=1
			shift
			;;
		--rebuild)
			if [[ "$rebuild_mode" == "never" ]]; then
				echo "ERROR: --rebuild cannot be combined with --no-rebuild / --verify-only" >&2
				exit 2
			fi
			rebuild_mode="always"
			shift
			;;
		--no-rebuild|--verify-only)
			if [[ "$rebuild_mode" == "always" ]]; then
				echo "ERROR: $1 cannot be combined with --rebuild" >&2
				exit 2
			fi
			rebuild_mode="never"
			shift
			;;
		--source-ss)
			if [[ $# -lt 2 ]]; then
				echo "ERROR: --source-ss requires a path argument" >&2
				exit 2
			fi
			src_ss="$2"
			source_ss_explicit=1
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

if [[ "$source_ss_explicit" -eq 1 && "$rebuild_mode" == "always" ]]; then
	echo "ERROR: --rebuild cannot be combined with --source-ss" >&2
	exit 2
fi

if [[ ! -d "$pack_repo" ]]; then
	echo "ERROR: --pack-repo directory does not exist: $pack_repo" >&2
	exit 1
fi
pack_repo=$(cd "$pack_repo" && pwd -P)

case "$(uname -s)/$(uname -m)" in
	Linux/aarch64|Linux/arm64)  target="linux-arm64";  mtype="tarm64le" ;;
	Linux/x86_64)               target="linux-x64";    mtype="ta6le" ;;
	Darwin/arm64)               target="darwin-arm64"; mtype="tarm64osx" ;;
	*)
		echo "ERROR: unsupported host platform $(uname -s)/$(uname -m)" >&2
		exit 1
		;;
esac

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

source "$compiler/test/snapshot.sh"
build_id=$(toolchain_build_id "$toolchain")

require_clean_compiler() {
	local target_repo=$1 dirty
	git_worktree_root "$target_repo" || return 0
	dirty=$(git -C "$target_repo" status --porcelain --untracked-files=all -- compiler)
	if [[ -n "$dirty" ]]; then
		echo "ERROR: refusing to pack from dirty compiler/ tree in $target_repo (commit or revert changes, or pass --allow-dirty):" >&2
		printf '%s\n' "$dirty" >&2
		exit 1
	fi
}

verify_pack_repo_sources() {
	local expected=$1 pack_key
	[[ "$pack_repo" != "$repo" ]] || return 0
	if [[ ! -d "$pack_repo/compiler" ]]; then
		echo "ERROR: --pack-repo has no compiler/ directory: $pack_repo/compiler" >&2
		exit 1
	fi
	pack_key=$(engine_source_key "$pack_repo/compiler" "$build_id")
	if [[ "$pack_key" != "$expected" ]]; then
		echo "ERROR: --pack-repo compiler sources diverge from $repo/compiler:" >&2
		echo "  repo ($repo): source_key=$expected" >&2
		echo "  pack-repo ($pack_repo): source_key=$pack_key" >&2
		exit 1
	fi
}

provenance_error=""
verified_source_key=""
verified_engine_identity=""
verified_ss_sha256=""
verified_stamp_head=""

verify_ss_provenance() {
	local ss=$1 expected_key=$2 expected_eid=$3
	local stamp="${ss}.stamp"
	local line key val
	local s_key="" s_eid="" s_ss="" s_head=""
	local actual_ss=""

	provenance_error=""
	verified_source_key=""
	verified_engine_identity=""
	verified_ss_sha256=""
	verified_stamp_head=""

	if [[ ! -f "$ss" ]]; then
		provenance_error="missing source scheme file $ss (expected source_key=$expected_key)"
		return 1
	fi
	if [[ ! -f "$stamp" ]]; then
		provenance_error="missing provenance stamp $stamp (expected source_key=$expected_key)"
		return 1
	fi

	while IFS= read -r line || [[ -n "$line" ]]; do
		if [[ "$line" != *=* ]]; then
			provenance_error="malformed provenance stamp $stamp: invalid line"
			return 1
		fi
		key=${line%%=*}
		val=${line#*=}
		case "$key" in
			source_key)
				if [[ -n "$s_key" ]]; then
					provenance_error="malformed provenance stamp $stamp: duplicate source_key"
					return 1
				fi
				s_key=$val
				;;
			engine_identity)
				if [[ -n "$s_eid" ]]; then
					provenance_error="malformed provenance stamp $stamp: duplicate engine_identity"
					return 1
				fi
				s_eid=$val
				;;
			ss_sha256)
				if [[ -n "$s_ss" ]]; then
					provenance_error="malformed provenance stamp $stamp: duplicate ss_sha256"
					return 1
				fi
				s_ss=$val
				;;
			git_head)
				if [[ -n "$s_head" ]]; then
					provenance_error="malformed provenance stamp $stamp: duplicate git_head"
					return 1
				fi
				s_head=$val
				;;
			*)
				provenance_error="malformed provenance stamp $stamp: unexpected key '$key'"
				return 1
				;;
		esac
	done < "$stamp"

	if [[ ! "$s_key" =~ ^[0-9a-f]{64}$ ]] || [[ ! "$s_eid" =~ ^[0-9a-f]{64}$ ]] ||
		[[ ! "$s_ss" =~ ^[0-9a-f]{64}$ ]] ||
		[[ ! "$s_head" =~ ^([0-9a-f]{40,64}|unknown)$ ]]; then
		provenance_error="malformed provenance stamp $stamp: missing or invalid fields (source_key='$s_key' engine_identity='$s_eid' ss_sha256='$s_ss' git_head='$s_head')"
		return 1
	fi

	if [[ "$s_key" != "$expected_key" ]]; then
		provenance_error="stale provenance stamp $stamp: expected source_key=$expected_key, found stamp source_key=$s_key (git_head=$s_head)"
		return 1
	fi

	if [[ "$s_eid" != "$expected_eid" ]]; then
		provenance_error="stale provenance stamp $stamp: expected engine_identity=$expected_eid, found stamp engine_identity=$s_eid (git_head=$s_head)"
		return 1
	fi

	actual_ss=$(sha256sum "$ss" | cut -c1-64)
	if [[ "$s_ss" != "$actual_ss" ]]; then
		provenance_error="source scheme file $ss does not agree with $stamp: expected ss_sha256=$s_ss, actual ss_sha256=$actual_ss"
		return 1
	fi

	verified_source_key=$s_key
	verified_engine_identity=$s_eid
	verified_ss_sha256=$actual_ss
	verified_stamp_head=$s_head
	return 0
}

if [[ "$build_only" -eq 0 && "$allow_dirty" -eq 0 ]]; then
	require_clean_compiler "$repo"
	if [[ "$pack_repo" != "$repo" ]]; then
		require_clean_compiler "$pack_repo"
	fi
fi

expected_source_key=$(engine_source_key "$compiler" "$build_id")
expected_engine_identity=$(compiler_source_digest "$compiler")
verify_pack_repo_sources "$expected_source_key"

if [[ "$source_ss_explicit" -eq 1 || "$rebuild_mode" == "never" ]]; then
	if ! verify_ss_provenance "$src_ss" "$expected_source_key" "$expected_engine_identity"; then
		echo "ERROR: $provenance_error" >&2
		if [[ "$source_ss_explicit" -eq 0 ]]; then
			echo "ERROR: rebuild via compiler/test/engine.sh or omit --no-rebuild / --verify-only" >&2
		fi
		exit 1
	fi
elif [[ "$rebuild_mode" == "always" ]]; then
	echo "pack-standalone: rebuilding engine via compiler/test/engine.sh (--rebuild)" >&2
	"$compiler/test/engine.sh" >&2
	if [[ "$build_only" -eq 0 && "$allow_dirty" -eq 0 ]]; then
		require_clean_compiler "$repo"
		if [[ "$pack_repo" != "$repo" ]]; then
			require_clean_compiler "$pack_repo"
		fi
	fi
	expected_source_key=$(engine_source_key "$compiler" "$build_id")
	expected_engine_identity=$(compiler_source_digest "$compiler")
	verify_pack_repo_sources "$expected_source_key"
	if ! verify_ss_provenance "$src_ss" "$expected_source_key" "$expected_engine_identity"; then
		echo "ERROR: provenance verification failed after rebuild: $provenance_error" >&2
		exit 1
	fi
else
	if ! verify_ss_provenance "$src_ss" "$expected_source_key" "$expected_engine_identity"; then
		echo "pack-standalone: $provenance_error; rebuilding via compiler/test/engine.sh" >&2
		"$compiler/test/engine.sh" >&2
		if [[ "$build_only" -eq 0 && "$allow_dirty" -eq 0 ]]; then
			require_clean_compiler "$repo"
			if [[ "$pack_repo" != "$repo" ]]; then
				require_clean_compiler "$pack_repo"
			fi
		fi
		expected_source_key=$(engine_source_key "$compiler" "$build_id")
		expected_engine_identity=$(compiler_source_digest "$compiler")
		verify_pack_repo_sources "$expected_source_key"
		if ! verify_ss_provenance "$src_ss" "$expected_source_key" "$expected_engine_identity"; then
			echo "ERROR: provenance verification failed after rebuild: $provenance_error" >&2
			exit 1
		fi
	fi
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/grizzle-standalone.XXXXXX")
trap 'rm -rf "$work"' EXIT
dist="$work/dist"
mkdir -p "$work/build" "$dist"

# Copy verified inputs into the private build directory and re-check hashes so no concurrent edit
# can substitute bytes between verification and compilation.
cp "$src_ss" "$work/build/grizzle-compile.orig.ss"
cp "$compiler/tools/standalone-chez.c" "$work/build/standalone-chez.c"
copied_ss_sha256=$(sha256sum "$work/build/grizzle-compile.orig.ss" | cut -c1-64)
if [[ "$copied_ss_sha256" != "$verified_ss_sha256" ]]; then
	echo "ERROR: $src_ss changed during packing (verified ss_sha256=$verified_ss_sha256, copied=$copied_ss_sha256)" >&2
	exit 1
fi
copied_chez_sha256=$(sha256sum "$work/build/standalone-chez.c" | cut -c1-64)
live_chez_sha256=$(sha256sum "$compiler/tools/standalone-chez.c" | cut -c1-64)
if [[ "$copied_chez_sha256" != "$live_chez_sha256" ]] ||
	[[ "$(engine_source_key "$compiler" "$build_id")" != "$verified_source_key" ]]; then
	echo "ERROR: compiler sources changed during packing (expected source_key=$verified_source_key)" >&2
	exit 1
fi
if ! grep -qF "\"$verified_engine_identity\"" "$work/build/grizzle-compile.orig.ss"; then
	echo "ERROR: $src_ss does not carry baked engine_identity=$verified_engine_identity" >&2
	exit 1
fi

# 1. Strip the line-1 machine-local shebang and switch the Idris support library to in-process FFI lookup
#    `(load-shared-object #f)` so Chez resolves idris2_* symbols directly from the statically linked binary.
python3 - "$work/build/grizzle-compile.orig.ss" "$work/build/grizzle-compile.ss" <<'PATCH_SS'
import sys
src, dst = sys.argv[1], sys.argv[2]
lines = open(src, 'r', encoding='utf-8').readlines()
if lines and lines[0].startswith('#!'):
    lines = lines[1:]
# The pinned Chez backend loads the Idris support library on its own line.
# Reject unknown forms and ambiguous references before replacing the line.
loads = {'(load-shared-object "libidris2_support.so")',
         '(load-shared-object "libidris2_support.dylib")'}
refs = [i for i, line in enumerate(lines) if 'libidris2_support' in line]
if (len(refs) != 1 or lines[refs[0]].rstrip('\n') not in loads
        or any('#|' in line or '#;' in line for line in lines[:refs[0]])):
    sys.stderr.write(f"ERROR: expected exactly one Idris support library load in {src}\n")
    sys.exit(1)
lines[refs[0]] = '(load-shared-object #f)\n'
with open(dst, 'w', encoding='utf-8') as out:
    out.writelines(lines)
PATCH_SS

# 2. Compile grizzle-compile.ss from relative path with inspector info disabled so the FASL carries
#    zero shebang and zero machine-local absolute paths (/home/..., /Users/...), then pin Chez
#    Scheme's per-process random 25-char base-36 program UID to a deterministic one derived from
#    verified_ss_sha256 so repeated builds of the same verified source are byte-identical.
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
python3 - "$work/build/grizzle-compile.so" "$verified_ss_sha256" <<'PIN_UID'
import re, sys
so_path, ss_sha = sys.argv[1], sys.argv[2]
data = open(so_path, 'rb').read()
matches = re.findall(rb'program\x1b([0-9a-z]{25})-0', data)
if len(matches) != 1:
    sys.stderr.write(f"ERROR: expected 1 Chez program UID header in {so_path}, found {len(matches)}\n")
    sys.exit(1)
random_uid = matches[0]
alphabet = '0123456789abcdefghijklmnopqrstuvwxyz'
n = int(ss_sha, 16)
chars = []
for _ in range(25):
    chars.append(alphabet[n % 36])
    n //= 36
det_uid = ''.join(reversed(chars)).encode('ascii')
needle = b'\x1b' + random_uid + b'-0'
replacement = b'\x1b' + det_uid + b'-0'
count = data.count(needle)
if count != 2:
    sys.stderr.write(
        f"ERROR: expected exactly 2 occurrences of Chez program UID {random_uid!r} in {so_path}, found {count}\n"
    )
    sys.exit(1)
open(so_path, 'wb').write(data.replace(needle, replacement))
PIN_UID

# 3. Compile native C host binary statically linking libidris2_support.a, libkernel.a, liblz4.a, libz.a.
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

if [[ "$build_only" -eq 0 && "$pack_repo" != "$repo" ]]; then
	verified_head=$(git_head_of "$pack_repo")
else
	verified_head=$(git_head_of "$repo")
fi

if [[ "$build_only" -eq 1 ]]; then
	echo "built standalone $target in $out (4 files; pack-engine skipped by --build-only)"
	echo "verified source_key=$verified_source_key engine_identity=$verified_engine_identity ss_sha256=$verified_ss_sha256 head=$verified_head"
	exit 0
fi

# 7. Pack and verify manifest + binary/leak guards via pack-engine.ts.
node --disable-proto=delete --disable-sigusr1 "$pack_repo/scripts/dev/pack-engine.ts" "$target" "$out" grizzle-compile "$verified_engine_identity"
echo "verified source_key=$verified_source_key engine_identity=$verified_engine_identity ss_sha256=$verified_ss_sha256 head=$verified_head"
