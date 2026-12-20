#!/usr/bin/env bash
# Proves build-stamp preservation across snapshot.sh publish/restore and every provenance refusal
# and auto-rebuild invariant of compiler/test/pack-standalone.sh.
set -euo pipefail
shopt -s inherit_errexit

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
checkout=$(cd "$here/../.." && pwd -P)
source "$here/snapshot.sh"

t=$(mktemp -d "${TMPDIR:-/tmp}/grizzle-pack-provenance.XXXXXX")
trap 'rm -rf "$t"' EXIT

failed=0
fail() {
	echo "pack-provenance: $*" >&2
	failed=1
}

# --- Part 1: snapshot.sh preserves grizzle-compile.ss.stamp across publish and restore ---
cache="$t/cache"
mkdir -p "$cache"
build_id="pack-provenance-stub-toolchain"
floor_bytes() { echo 0; }
free_bytes() { echo 1000000000; }

stub_log="$t/stub-idris.log"
: > "$stub_log"
idris2="$t/stub-idris2"
cat > "$idris2" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
[ "$1" = --build ] || { echo "stub idris2: unexpected $1" >&2; exit 2; }
mkdir -p build/ttc/v build/exec/grizzle-compile_app
cp src/A.idr build/ttc/v/A.ttc
printf '#!/bin/sh\nexec "$(dirname "$0")/grizzle-compile_app/grizzle-compile.so" "$@"\n' > build/exec/grizzle-compile
printf '#!/bin/sh\necho ok\n' > build/exec/grizzle-compile_app/grizzle-compile.so
printf '#!/usr/bin/env scheme\n(load-shared-object "libidris2_support.so")\n' > build/exec/grizzle-compile_app/grizzle-compile.ss
chmod 0755 build/exec/grizzle-compile build/exec/grizzle-compile_app/grizzle-compile.so
echo "$PWD" >> "$STUB_LOG"
STUB
chmod +x "$idris2"
export STUB_LOG="$stub_log"

make_snap_repo() {
	local dir=$1
	mkdir -p "$dir/compiler/src" "$dir/compiler/tools"
	printf 'package grizzle\nopts = "--total"\nsourcedir = "src"\nmodules = A\nexecutable = grizzle-compile\n' > "$dir/compiler/grizzle.ipkg"
	printf 'module A\n' > "$dir/compiler/src/A.idr"
	printf '/* stub chez host */\n' > "$dir/compiler/tools/standalone-chez.c"
	git -C "$dir" init -q
	git -C "$dir" add -A
	git -C "$dir" -c user.name=t -c user.email=t@t commit -qm init
}

make_snap_repo "$t/w0"
w0_head=$(git -C "$t/w0" rev-parse HEAD)
w0_expected_sk=$(engine_source_key "$t/w0/compiler" "$build_id")

(
	snapshot_root=$(mktemp -d "$t/w0/snapshots.XXXXXX")
	build_snapshot grizzle "$t/w0/compiler" "$t/w0/compiler/grizzle.ipkg" --build > "$t/w0.out" 2>&1
	write_engine_stamp "$snap" "$snap/build/exec/grizzle-compile_app/grizzle-compile.ss" "$build_id" "$t/w0"
	publish >> "$t/w0.out" 2>&1
	give_back
)

w0_ss="$t/w0/compiler/build/exec/grizzle-compile_app/grizzle-compile.ss"
w0_stamp="${w0_ss}.stamp"
[ -f "$w0_stamp" ] || fail "snapshot: w0 build did not produce .stamp"
w0_ss_hash=$(sha256sum "$w0_ss" | cut -c1-64)
grep -qx "source_key=$w0_expected_sk" "$w0_stamp" || fail "snapshot: w0 .stamp missing expected source_key"
grep -qx "ss_sha256=$w0_ss_hash" "$w0_stamp" || fail "snapshot: w0 .stamp missing expected ss_sha256"
grep -qx "git_head=$w0_head" "$w0_stamp" || fail "snapshot: w0 .stamp missing expected git_head"

cached_entry="$cache/$(key_of "$t/w0/compiler" grizzle.ipkg)"
[ -d "$cached_entry" ] || { fail "snapshot: cache holds no matching entry"; exit 1; }
grep -Fxq '755 ./exec/grizzle-compile' "$cached_entry/.seal" ||
	fail "snapshot: seal did not preserve the executable mode"
[ -f "$cached_entry/exec/grizzle-compile_app/grizzle-compile.ss.stamp" ] ||
	fail "snapshot: published cache entry dropped grizzle-compile.ss.stamp"

# Warm restore in a fresh checkout w1 must carry .stamp intact without invoking stub idris2.
rm -rf "$t/w0"
: > "$stub_log"
make_snap_repo "$t/w1"
(
	snapshot_root=$(mktemp -d "$t/w1/snapshots.XXXXXX")
	build_snapshot grizzle "$t/w1/compiler" "$t/w1/compiler/grizzle.ipkg" --build > "$t/w1.out" 2>&1
	give_back
)
grep -q "(cached " "$t/w1.out" || fail "snapshot: w1 did not restore from cache"
[ "$(wc -l < "$stub_log")" = 0 ] || fail "snapshot: warm hit launched stub idris2"
w1_stamp="$t/w1/compiler/build/exec/grizzle-compile_app/grizzle-compile.ss.stamp"
[ -f "$w1_stamp" ] || fail "snapshot: warm restore did not preserve .stamp"
grep -qx "source_key=$w0_expected_sk" "$w1_stamp" || fail "snapshot: restored .stamp lost source_key"
grep -qx "ss_sha256=$w0_ss_hash" "$w1_stamp" || fail "snapshot: restored .stamp lost ss_sha256"

# A mode-only change must invalidate the seal even if the program still runs.
chmod 0700 "$cached_entry/exec/grizzle-compile"
inventory "$cached_entry" > "$t/changed-mode"
if cmp -s <(tail -n +2 "$cached_entry/.seal") "$t/changed-mode"; then
	fail "snapshot: ignored a mode-only change"
fi
chmod 0755 "$cached_entry/exec/grizzle-compile"

# A name spanning lines cannot be represented by a mode record. Even a matching
# key-only seal must fail when the inventory cannot be completed.
(
	snap="$t/w1/compiler"
	snap_name=grizzle.ipkg
	snap_key=${cached_entry##*/}
	bad_path="$cached_entry/"$'bad\nname'
	: > "$bad_path"
	if inventory "$cached_entry" > "$t/partial"; then exit 1; fi
	mv "$cached_entry/.seal" "$t/good-seal"
	echo "$snap_key" > "$cached_entry/.seal"
	if restore > "$t/partial.out" 2>&1; then exit 1; fi
	grep -q 'not the build it sealed' "$t/partial.out" || exit 1
	mv "$t/good-seal" "$cached_entry/.seal"
	rm "$bad_path"
) || fail "snapshot: accepted an incomplete inventory or seal"

# Tampering with the cached .stamp breaks .seal and causes restore to reject the entry.
printf 'corrupted=1\n' >> "$cached_entry/exec/grizzle-compile_app/grizzle-compile.ss.stamp"
: > "$stub_log"
make_snap_repo "$t/w2"
(
	snapshot_root=$(mktemp -d "$t/w2/snapshots.XXXXXX")
	build_snapshot grizzle "$t/w2/compiler" "$t/w2/compiler/grizzle.ipkg" --build > "$t/w2.out" 2>&1
	give_back
)
grep -q "not used" "$t/w2.out" || fail "snapshot: corrupted cached .stamp was not rejected by .seal"
[ "$(wc -l < "$stub_log")" = 1 ] || fail "snapshot: corrupted cached .stamp did not trigger rebuild"

# A reader that opened the old lock before replacement cannot hold the new entry.
mkdir "$t/replaced"
: > "$t/replaced/.lock"
hold "$t/replaced" -s || { fail "snapshot: could not hold the original lock"; exit 1; }
mv "$t/replaced/.lock" "$t/replaced/.previous"
: > "$t/replaced/.lock"
if same_lock "$t/replaced/.lock" "$held"; then fail "snapshot: accepted a replaced lock"; fi
release

# --- Part 2: pack-standalone.sh provenance enforcement ---
real_libdir=$("$here/idris2.sh" --libdir)
real_toolchain=$(dirname "$(dirname "$real_libdir")")
real_build_id=$(toolchain_build_id "$real_toolchain")

write_stub_ss() {
	local dst=$1
	shift
	mkdir -p "$(dirname "$dst")"
	printf '#!/usr/bin/env scheme\n(import (chezscheme))\n' > "$dst"
	printf '%s\n' "$@" >> "$dst"
	cat >> "$dst" <<'SCHEME'
(let ([line (get-line (current-input-port))])
  (if (equal? line "x")
      (display "{\"answer\":{\"code\":\"GZ0001\",\"kind\":\"unreadable\"},\"format\":\"grizzle.engine.answer\",\"version\":2}\n")
      (display "{\"answer\":{\"code\":\"GZ0002\",\"kind\":\"unreadable\"},\"format\":\"grizzle.engine.answer\",\"version\":2}\n")))
SCHEME
}

make_pack_repo() {
	local dir=$1 body=${2:-"module Main"}
	mkdir -p "$dir/compiler/src" "$dir/compiler/tools" "$dir/compiler/test"
	printf 'package grizzle\nopts = "--total"\nsourcedir = "src"\nmodules = Main\nmain = Main\nexecutable = grizzle-compile\n' > "$dir/compiler/grizzle.ipkg"
	printf '%s\n' "$body" > "$dir/compiler/src/Main.idr"
	cp "$checkout/compiler/tools/standalone-chez.c" "$dir/compiler/tools/standalone-chez.c"
	cp "$checkout/compiler/test/snapshot.sh" "$dir/compiler/test/snapshot.sh"
	cp "$checkout/compiler/test/idris2.sh" "$dir/compiler/test/idris2.sh"
	cp "$checkout/compiler/test/pack-standalone.sh" "$dir/compiler/test/pack-standalone.sh"
	chmod 0644 "$dir/compiler/tools/standalone-chez.c" "$dir/compiler/test/snapshot.sh"
	chmod +x "$dir/compiler/test/idris2.sh" "$dir/compiler/test/pack-standalone.sh"
	cat > "$dir/compiler/test/engine.sh" <<'ENGINE'
#!/usr/bin/env bash
set -euo pipefail
compiler=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
repo=$(cd "$compiler/.." && pwd -P)
source "$compiler/test/snapshot.sh"
libdir=$("$compiler/test/idris2.sh" --libdir)
tc=$(dirname "$(dirname "$libdir")")
bid=$(toolchain_build_id "$tc")
ss="$compiler/build/exec/grizzle-compile_app/grizzle-compile.ss"
mkdir -p "$(dirname "$ss")"
cat > "$ss" <<'SCHEME'
#!/usr/bin/env scheme
(import (chezscheme))
(load-shared-object "libidris2_support.so")
(let ([line (get-line (current-input-port))])
  (if (equal? line "x")
      (display "{\"answer\":{\"code\":\"GZ0001\",\"kind\":\"unreadable\"},\"format\":\"grizzle.engine.answer\",\"version\":2}\n")
      (display "{\"answer\":{\"code\":\"GZ0002\",\"kind\":\"unreadable\"},\"format\":\"grizzle.engine.answer\",\"version\":2}\n")))
SCHEME
if [ "${STUB_ENGINE_MODE:-fresh}" = "stale" ]; then
	printf 'source_key=%064d\nss_sha256=%s\ngit_head=%s\n' 0 "$(sha256sum "$ss" | cut -c1-64)" "$(git_head_of "$repo")" > "${ss}.stamp"
else
	write_engine_stamp "$compiler" "$ss" "$bid" "$repo"
fi
echo "stub-engine: built"
ENGINE
	chmod +x "$dir/compiler/test/engine.sh"
	printf 'compiler/**/build/\npackages/engine/targets/\n' > "$dir/.gitignore"
	git -C "$dir" init -q
	git -C "$dir" add -A
	git -C "$dir" -c user.name=t -c user.email=t@t commit -qm init
}

run_expect_fail() {
	local label=$1 needle=$2
	shift 2
	local out="$t/out.${label}.log" rc=0
	"$@" > "$out" 2>&1 || rc=$?
	if [ "$rc" -eq 0 ]; then
		fail "$label: expected non-zero exit, got 0 (output: $(cat "$out"))"
		return
	fi
	if ! grep -q "$needle" "$out"; then
		fail "$label: stderr/stdout missing '$needle' (got: $(cat "$out"))"
	fi
}

repo_ok="$t/repo-ok"
make_pack_repo "$repo_ok" "module Main"
ok_ss="$repo_ok/compiler/build/exec/grizzle-compile_app/grizzle-compile.ss"
linux_load='(load-shared-object "libidris2_support.so")'
darwin_load='(load-shared-object "libidris2_support.dylib")'
write_stub_ss "$ok_ss" "$linux_load"
write_engine_stamp "$repo_ok/compiler" "$ok_ss" "$real_build_id" "$repo_ok"
ok_sk=$(engine_source_key "$repo_ok/compiler" "$real_build_id")
ok_ss_hash=$(sha256sum "$ok_ss" | cut -c1-64)
ok_head=$(git -C "$repo_ok" rev-parse HEAD)

# 2a. Clean tree with matching .stamp (--build-only) succeeds and prints verified provenance.
if ! out_ok=$(bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild --build-only "$t/dist-ok" 2>&1); then
	fail "clean-match: expected exit 0, got failure: $out_ok"
else
	expected_line="verified source_key=$ok_sk ss_sha256=$ok_ss_hash head=$ok_head"
	printf '%s\n' "$out_ok" | grep -qx "$expected_line" ||
		fail "clean-match: expected line '$expected_line', got: $out_ok"
fi

# A stamped program must load the Idris support library exactly once on either host.
check_support_loads() {
	local label=$1
	shift
	local src="$t/$label.ss"
	write_stub_ss "$src" "$@"
	write_engine_stamp "$repo_ok/compiler" "$src" "$real_build_id" "$repo_ok"
	local pack=(bash "$repo_ok/compiler/test/pack-standalone.sh" --source-ss "$src" --build-only "$t/dist-$label")
	if [ "$#" -eq 1 ] && [ "$1" = "$darwin_load" ]; then
		"${pack[@]}" > "$t/out.$label.log" 2>&1 || fail "$label: $(cat "$t/out.$label.log")"
	else
		run_expect_fail "$label" "expected exactly one Idris support library load" "${pack[@]}"
	fi
}
check_support_loads darwin "$darwin_load"
check_support_loads absent
check_support_loads duplicate-so "$linux_load" "$linux_load"
check_support_loads duplicate-dylib "$darwin_load" "$darwin_load"
check_support_loads mixed "$linux_load" "$darwin_load"
check_support_loads commented "; $linux_load"
check_support_loads hidden '#;' "$darwin_load"
check_support_loads noncanonical "$darwin_load" '(load-shared-object  "libidris2_support.so")'

# 2b. Missing .stamp under --no-rebuild, --verify-only, and --source-ss is refused.
mv "${ok_ss}.stamp" "${ok_ss}.stamp.bak"
run_expect_fail missing-no-rebuild "missing provenance stamp" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild --build-only "$t/dist-fail"
run_expect_fail missing-verify-only "missing provenance stamp" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --verify-only --build-only "$t/dist-fail"
run_expect_fail missing-source-ss "missing provenance stamp" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --source-ss "$ok_ss" --build-only "$t/dist-fail"
mv "${ok_ss}.stamp.bak" "${ok_ss}.stamp"

# 2c. Malformed .stamp is refused.
cp "${ok_ss}.stamp" "${ok_ss}.stamp.bak"
printf 'source_key=not-hex\nss_sha256=%s\ngit_head=%s\n' "$ok_ss_hash" "$ok_head" > "${ok_ss}.stamp"
run_expect_fail malformed-stamp "malformed provenance stamp" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild --build-only "$t/dist-fail"
mv "${ok_ss}.stamp.bak" "${ok_ss}.stamp"

# 2d. Mutated .ss bytes (1 byte appended) disagreed with .stamp ss_sha256 is refused.
cp "$ok_ss" "${ok_ss}.bak"
printf ' ' >> "$ok_ss"
run_expect_fail mutated-ss-no-rebuild "ss_sha256=" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild --build-only "$t/dist-fail"
run_expect_fail mutated-ss-source-ss "ss_sha256=" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --source-ss "$ok_ss" --build-only "$t/dist-fail"
mv "${ok_ss}.bak" "$ok_ss"

# 2e. Mutated .idr source (changing expected_source_key) under --no-rebuild is refused.
cp "$repo_ok/compiler/src/Main.idr" "$t/Main.idr.bak"
printf -- '-- edited\n' >> "$repo_ok/compiler/src/Main.idr"
run_expect_fail mutated-idr-no-rebuild "stale provenance stamp" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild --build-only "$t/dist-fail"

# 2f. Dirty compiler/ tracked edit without --allow-dirty (and without --build-only) is refused.
run_expect_fail dirty-tracked "dirty compiler/ tree" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild
mv "$t/Main.idr.bak" "$repo_ok/compiler/src/Main.idr"

# 2g. Dirty compiler/ untracked .idr file without --allow-dirty is refused.
printf 'module Stray\n' > "$repo_ok/compiler/src/Stray.idr"
run_expect_fail dirty-untracked "dirty compiler/ tree" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild
rm -f "$repo_ok/compiler/src/Stray.idr"

# 2h. Mutated tools/standalone-chez.c under --no-rebuild is refused.
cp "$repo_ok/compiler/tools/standalone-chez.c" "$t/standalone-chez.c.bak"
printf '\n/* edited */\n' >> "$repo_ok/compiler/tools/standalone-chez.c"
run_expect_fail mutated-chez-no-rebuild "stale provenance stamp" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild --build-only "$t/dist-fail"
mv "$t/standalone-chez.c.bak" "$repo_ok/compiler/tools/standalone-chez.c"

# 2i. Mismatched --pack-repo compiler sources vs $repo is refused.
repo_other="$t/repo-other"
make_pack_repo "$repo_other" "module Main -- divergent"
run_expect_fail mismatched-pack-repo "compiler sources diverge" \
	bash "$repo_ok/compiler/test/pack-standalone.sh" --no-rebuild --pack-repo "$repo_other" --build-only "$t/dist-fail"

# 2j. Default mode auto-rebuilds when .stamp is missing or stale and verifies the rebuilt artifact.
rm -f "${ok_ss}.stamp"
if ! out_auto=$(STUB_ENGINE_MODE=fresh bash "$repo_ok/compiler/test/pack-standalone.sh" --build-only "$t/dist-auto" 2>&1); then
	fail "auto-rebuild: expected exit 0, got failure: $out_auto"
else
	printf '%s\n' "$out_auto" | grep -q "rebuilding via compiler/test/engine.sh" ||
		fail "auto-rebuild: did not log rebuild trigger: $out_auto"
	printf '%s\n' "$out_auto" | grep -qx "verified source_key=$ok_sk ss_sha256=$ok_ss_hash head=$ok_head" ||
		fail "auto-rebuild: missing verified provenance line: $out_auto"
fi

# 2k. Default mode still refuses if engine.sh leaves a mismatched stamp after rebuilding.
rm -f "${ok_ss}.stamp"
run_expect_fail auto-rebuild-still-stale "provenance verification failed after rebuild" \
	env STUB_ENGINE_MODE=stale bash "$repo_ok/compiler/test/pack-standalone.sh" --build-only "$t/dist-fail"

[ "$failed" = 0 ] && echo "pack-provenance: all stamp preservation and pack-standalone provenance checks passed"
exit "$failed"
