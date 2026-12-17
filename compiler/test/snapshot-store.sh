#!/usr/bin/env bash
# The build store's construction (compiler/test/snapshot.sh), held before anything builds, against a stub idris2 over a
# two-module package (no real build): an Idris that, like idris2 0.8, rebuilds a module only when its binary is missing
# or older than its source, and whose binary of a module is the source bytes it read.
#
#   1. Two writers building the same key at once leave exactly one entry, complete and its key's.
#   2. A source edited in the checkout during a build changes neither what is built nor its key: the entry holds
#      the bytes its key names, and the next build sees the edit (Idris's time rule cannot pass the old binary).
#   3. An entry that does not name its own key, names another's, is not whole, has no lock or no seal, or is not the
#      build it sealed is never restored: the build is rebuilt and the entry replaced by a whole, sealed one of its key.
#   4. A whole entry of the key is restored, nothing rebuilt.
#   5. The store keeps its floor: entries out of its working set are evicted, oldest first, an entry a reader holds
#      never, the working set never (a floor it cannot meet is said as disk pressure and fails the build with 75),
#      evictors at once leave every entry whole or gone, and an entry without its lock is evicted like any other.
#   6. A build whose binary names the snapshot it was built in is never stored.
#   7. An executable's hit runs from another checkout; an entry whose _app is gone, or whose program names an
#      interpreter that is not there, is not used.
#   8. Retention: the keys read out of a commit are exactly the keys its build takes, and unretained names exactly the
#      entries outside the working set no retained commit builds.
#   9. Byte-bounded admission on consecutive unrelated edits (A -> B -> edit B only for C) with budget for two entries.
#  10. Exact-fit (used + incoming == max) vs one-byte-short (used + incoming == max + 1) budget boundary.
#  11. Concurrent writer races with room for only one entry (same key recheck + distinct keys serialization).
#  12. Protected hit and held-reader lease prevent eviction under byte-budget pressure (skip insert, private build intact).
#  13. Failure/crash recovery (dead-PID .tmp.* reclamation, live-PID residual block charging, cold refusal, invalid/
#      overflow GRIZZLE_SNAPSHOT_MAX_BYTES refusal, corrupted seal replacement under tight budget, hard exit-75 floor).
#  14. Immutable zstd compressed seed reuse (compiler/test/seed-ttc.sh): pack/unpack/verify, private-lane inode
#      isolation (nlink == 1, distinct inodes, zero cross-lane mutation), truncated/tampered rejection, backward warm hit.
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
source "$here/snapshot.sh"
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
build_id=snapshot-store
idris2="$t/idris2"
export STUB_LOG="$t/stub.log" STUB_ACTION=build
cat > "$idris2" <<'STUB'
#!/bin/bash
set -euo pipefail
[ "$1" = --build ] || { echo "stub idris2: $1" >&2; exit 2; }
# The checkout edit happens after the snapshot was taken and before the first source read.
if [ "$STUB_ACTION" = edit ]; then printf 'a1\n' > "$STUB_CHECKOUT/src/A.idr"; fi
for m in $(sed -n 's/^modules *= *//p' "$2" | tr ',' ' '); do
	src="src/$m.idr" ttc="build/ttc/v/$m.ttc"
	if [ ! -e "$ttc" ] || [ "$src" -nt "$ttc" ]; then
		mkdir -p build/ttc/v
		cp "$src" "$ttc.part"
		mv "$ttc.part" "$ttc"
		# STUB_PLACE: a binary naming the snapshot it was built in.
		[ "${STUB_PLACE:-}" != 1 ] || echo "$PWD" >> "$ttc"
		echo "$PWD $m" >> "$STUB_LOG"
	fi
done
# An executable, made on every build as Idris's code generator does: a launcher finding its _app beside itself, and the
# program, whose first line names its interpreter (STUB_INTERP).
exe=$(sed -n 's/^executable *= *//p' "$2")
if [ -n "$exe" ]; then
	rm -rf build/exec
	mkdir -p "build/exec/${exe}_app"
	printf '#!/bin/sh\nexec "$(dirname "$0")/%s_app/%s.so" "$@"\n' "$exe" "$exe" > "build/exec/$exe"
	printf '#!%s\necho runs\n' "${STUB_INTERP:-/bin/sh}" > "build/exec/${exe}_app/$exe.so"
	chmod +x "build/exec/$exe" "build/exec/${exe}_app/$exe.so"
fi
STUB
chmod +x "$idris2"
failed=0
fail() {
	echo "snapshot-store: $*" >&2
	failed=1
}
# workspace <name> <A> <B>: a checkout holding the package with those sources.
workspace() {
	mkdir -p "$t/$1/compiler/src"
	printf 'package grizzle\nopts = "--total"\nsourcedir = "src"\nmodules = A, B\n' > "$t/$1/compiler/grizzle.ipkg"
	printf '%s\n' "$2" > "$t/$1/compiler/src/A.idr"
	printf '%s\n' "$3" > "$t/$1/compiler/src/B.idr"
}
prepare() {
	snapshot_root=$(mktemp -d "$t/$1/snapshots.XXXXXX")
	export STUB_CHECKOUT="$t/$1/compiler"
	build_snapshot grizzle "$t/$1/compiler" "$t/$1/compiler/grizzle.ipkg" --build > "$t/$1.out" 2>&1
}
finish() {
	publish >> "$t/$1.out" 2>&1
	give_back
}
# build_in <name>: the workspace's package built, published and given back, as the gate does.
build_in() (
	prepare "$1"
	finish "$1"
)
# build <name>: build_in, its failure said (run apart, so errexit holds inside it).
build() {
	build_in "$1" &
	wait $! || fail "$1: the build failed: $(cat "$t/$1.out")"
}
# built <name>: how many modules the stub built in the workspace's last builds since the log was cleared.
built() {
	grep -c "^$t/$1/snapshots" "$STUB_LOG" || true
}
# whole: the store holds exactly one entry and nothing half-written, the entry names its own key, the key of its
# recorded sources, and each module's binary is its recorded source's bytes.
whole() {
	local entries e k m
	entries=$(find "$cache" -mindepth 1 -maxdepth 1 ! -name '.writer.lock' -printf '%f\n' | LC_ALL=C sort)
	if [ -z "$entries" ] || [ "$(printf '%s\n' "$entries" | wc -l)" != 1 ] || [[ "$entries" == .* ]]; then
		fail "$1: the store holds $(printf '%s' "$entries" | tr '\n' ' '), not one entry"
		return
	fi
	e="$cache/$entries"
	[ -e "$e/.lock" ] || fail "$1: the entry $entries has no lock"
	k=$(cat "$e/.key" 2> /dev/null || true)
	[ "$k" = "$entries" ] || fail "$1: the entry $entries names $k"
	[ "$(head -1 "$e/.seal" 2> /dev/null || true)" = "$entries" ] || fail "$1: the entry $entries is not sealed under its key"
	cmp -s <(tail -n +2 "$e/.seal") <(inventory "$e") || fail "$1: the entry $entries is not the build it sealed"
	[ "$(key_of "$e/.sources" grizzle.ipkg)" = "$entries" ] || fail "$1: the entry $entries is not its recorded sources' key"
	for m in A B; do
		cmp -s "$e/ttc/v/$m.ttc" "$e/.sources/src/$m.idr" || fail "$1: the entry's $m is not its source's build"
	done
}
# fresh: an empty store and stub log.
fresh() {
	cache="$t/cache.$1"
	mkdir -p "$cache"
	: > "$STUB_LOG"
}

# 1. Both writers must build from a miss before either may publish.
fresh pair
workspace w1 a0 b0
workspace w2 a0 b0
coproc writer {
	prepare w1
	echo ready
	read -r _
	finish w1
}
p1=$writer_PID
prepare w2
read -r _ <&"${writer[0]}"
echo ready >&"${writer[1]}"
finish w2
wait "$p1" || fail "pair: w1 failed: $(cat "$t/w1.out")"
whole pair

# 2. An edit during the build.
fresh edit
workspace w3 a0 b0
STUB_ACTION=edit build w3
whole edit
[ "$(cat "$cache"/*/ttc/v/A.ttc)" = a0 ] || fail "edit: the entry holds A built from the edit, not from its key's bytes"
rm -rf "$cache"/* && : > "$STUB_LOG"
build w3
[ "$(built w3)" = 1 ] || fail "edit: the second build rebuilt $(built w3) modules, not the edited A alone"
[ "$(cat "$t/w3/compiler/build/ttc/v/A.ttc")" = a1 ] || fail "edit: the checkout's A binary is not the edit's"
whole "edit, rebuilt"

# 3. Entries that are not their key's, or not whole, are never restored.
for corruption in unkeyed other-key partial unlocked unsealed seal-of-another changed; do
	fresh "$corruption"
	workspace "$corruption-0" c0 d0
	build "$corruption-0"
	e=$(ls -d "$cache"/*)
	case $corruption in
		unkeyed) rm "$e/.key" ;;
		unlocked) rm "$e/.lock" ;;
		unsealed) rm "$e/.seal" ;;
		seal-of-another) sed -i '1s/.*/0000/' "$e/.seal" ;;
		changed) echo x >> "$e/ttc/v/A.ttc" ;;
		other-key) echo 0000 > "$e/.key" ;;
		partial) rm "$e/ttc/v/B.ttc" ;;
	esac
	: > "$STUB_LOG"
	workspace "$corruption-1" c0 d0
	build "$corruption-1"
	grep -q "not used" "$t/$corruption-1.out" || fail "$corruption: the unusable entry was not reported"
	[ "$(built "$corruption-1")" = 2 ] || fail "$corruption: the entry was restored ($(built "$corruption-1") modules built)"
	whole "$corruption, replaced"
done

# 4. A whole entry is restored.
: > "$STUB_LOG"
workspace hit c0 d0
build hit
grep -q "(cached " "$t/hit.out" || fail "hit: the whole entry was not restored"
[ "$(built hit)" = 0 ] || fail "hit: $(built hit) modules rebuilt from a whole entry"

# 5. The store keeps its floor without evicting its working set. A file system of 100,000 bytes holding the store
# alone, each entry taking 40,000, with a floor of 3,000 bytes (both injected): two entries at most.
floor_bytes() {
	echo 3000
}
free_bytes() {
	echo $((100000 - 40000 * $(find "$cache" -mindepth 1 -maxdepth 1 -type d -regex '.*/[0-9a-f]+' | wc -l)))
}
# holding: the A sources of the store's entries, sorted, on one line.
holding() {
	find "$cache" -mindepth 1 -maxdepth 1 -type d -regex '.*/[0-9a-f]+' -exec cat {}/ttc/v/A.ttc \; | sort | tr '\n' ' '
}
# entry <A>: the entry whose A is that source.
entry() {
	grep -l "^$1\$" "$cache"/*/ttc/v/A.ttc | sed 's|/ttc/v/A.ttc$||'
}
# aged <A>...: those entries stamped two hours ago, out of the working set.
aged() {
	local a
	for a in "$@"; do touch -d '2 hours ago' "$(entry "$a")"; done
}
# kept <case>: the store holds nothing half-written or evicted, and every entry is its key's.
kept() {
	local e stray
	stray=$(find "$cache" -mindepth 1 -maxdepth 1 -name '.*' ! -name '.writer.lock' -printf '%f\n')
	[ -z "$stray" ] || fail "$1: the store holds $(printf '%s' "$stray" | tr '\n' ' ')"
	for e in "$cache"/*; do
		[ -e "$e" ] || continue
		[ "$(cat "$e/.key")" = "$(basename "$e")" ] || fail "$1: $(basename "$e") is not its key's"
	done
}
fresh floor
workspace f1 e1 x
build f1
workspace f2 e2 x
build f2
aged e1 e2
# A hit puts e1 back in the working set, so e2 alone may go.
workspace f1-hit e1 x
build f1-hit
grep -q "(cached " "$t/f1-hit.out" || fail "floor: e1 was not restored"
workspace f3 e3 x
build f3
[ "$(holding)" = "e1 e3 " ] || fail "floor: the entry out of the working set was not the one evicted: the store holds $(holding)"
[ "$(free_bytes)" -ge 3000 ] || fail "floor: the store left $(free_bytes) bytes free, under its floor"
kept "floor, working set"
# A held entry is never evicted: e1, the oldest, is held by a reader, so e3 goes.
aged e1 e3
touch -d '3 hours ago' "$(entry e1)"
exec {reader}< "$(entry e1)/.lock"
flock -s "$reader"
workspace f4 e4 x
build f4
exec {reader}<&-
[ "$(holding)" = "e1 e4 " ] || fail "floor: a held entry was evicted, or the next one was not: the store holds $(holding)"
kept "floor, held"
# A floor the entries out of the working set cannot meet is disk pressure from outside the store: said, the working set
# kept whole, and the build failed with 75, never a silent 0 (a log ending in the pressure line alone was once a pass).
touch "$(entry e1)"
workspace f5 e5 x
pressured=0
build_in f5 || pressured=$?
[ "$pressured" = 75 ] || fail "floor: a build under disk pressure exited $pressured, not 75"
grep -q "Failing: the build store cannot keep its floor" "$t/f5.out" || fail "floor: the pressure failure was not said"
[ "$(holding)" = "e1 e4 e5 " ] || fail "floor: the working set was evicted under pressure: the store holds $(holding)"
grep -q "DISK PRESSURE" "$t/f5.out" || fail "floor: disk pressure from outside the store was not said"
kept "floor, pressure"
# Evictors at once: three entries out of the working set over a floor of two, evicted by two at once, leave each
# entry whole or gone, nothing half-removed, and the floor kept.
aged e1 e4 e5
evict > /dev/null 2>&1 &
p5=$!
evict > /dev/null 2>&1 &
p6=$!
wait "$p5" || fail "floor: an evictor failed"
wait "$p6" || fail "floor: an evictor failed"
[ "$(free_bytes)" -ge 3000 ] || fail "floor, evictors at once: the store left $(free_bytes) bytes free, under its floor"
kept "floor, evictors at once"
# An entry without its lock, the oldest out of the working set, is evicted first (no reader can hold it, and none
# restores it), never skipped for a held one.
fresh lockless-evict
workspace g1 h1 x
build g1
workspace g2 h2 x
build g2
rm "$(entry h1)/.lock"
aged h1 h2
touch -d '3 hours ago' "$(entry h1)"
workspace g3 h3 x
build g3
[ "$(holding)" = "h2 h3 " ] || fail "floor: an entry without its lock was skipped by eviction: the store holds $(holding)"
kept "floor, lockless"

# 6. A build whose binary names the snapshot it was built in would not run from another checkout: it is never stored,
# said, and the build itself goes on.
fresh placed
workspace pl0 p0 q0
STUB_PLACE=1 build pl0
grep -q "names a checkout's path" "$t/pl0.out" || fail "placed: a binary naming its snapshot was not said"
[ -z "$(cd "$cache" && ls -A)" ] || fail "placed: a binary naming its snapshot was stored: $(cd "$cache" && ls -A | tr '\n' ' ')"

# 7. An executable's hit runs from another checkout, launching nothing; an entry whose _app is gone, or whose program
# names an interpreter that is not there, is not used.
# workspace_exe <name>: a checkout holding the package with an executable.
workspace_exe() {
	workspace "$1" r0 s0
	printf 'executable = grizzle-compile\n' >> "$t/$1/compiler/grizzle.ipkg"
}
fresh exe
workspace_exe x0
build x0
rm -rf "$t/x0"
: > "$STUB_LOG"
workspace_exe x1
build x1
grep -q "(cached " "$t/x1.out" || fail "exe: the whole entry was not restored"
[ "$("$t/x1/compiler/build/exec/grizzle-compile")" = runs ] || fail "exe: the restored executable does not run from another checkout"
for damage in app interpreter; do
	fresh "exe-$damage"
	workspace_exe "x-$damage-0"
	if [ "$damage" = interpreter ]; then STUB_INTERP="$t/nowhere" build "x-$damage-0"; else build "x-$damage-0"; fi
	e=$(ls -d "$cache"/*)
	[ "$damage" != app ] || rm -rf "$e/exec/grizzle-compile_app"
	workspace_exe "x-$damage-1"
	build "x-$damage-1"
	grep -q "not used" "$t/x-$damage-1.out" || fail "exe, $damage: the unusable entry was not reported"
	grep -q "(cached " "$t/x-$damage-1.out" && fail "exe, $damage: the unusable entry was restored"
	[ "$("$t/x-$damage-1/compiler/build/exec/grizzle-compile")" = runs ] || fail "exe, $damage: the rebuilt executable does not run"
done

# 8. Retention: the keys keys_of_tree reads out of a commit's compiler/ are exactly the keys its build takes (the
# engine's, then each phase's over it), and unretained names exactly the entries outside the working set that no
# retained commit builds (nothing removes them while the disk-cleanup pause stands).
fresh retain
repo="$t/repo"
mkdir -p "$repo/compiler/src" "$repo/compiler/test/one/src" "$repo/compiler/test/two/src"
printf 'package grizzle\nopts = "--total"\nsourcedir = "src"\nmodules = A\n' > "$repo/compiler/grizzle.ipkg"
printf 'a0\n' > "$repo/compiler/src/A.idr"
printf 'one run t-one T1\ntwo proved - T2\n' > "$repo/compiler/test/tests.list"
printf 't1\n' > "$repo/compiler/test/one/src/T1.idr"
printf 't2\n' > "$repo/compiler/test/two/src/T2.idr"
git -C "$repo" init -q
git -C "$repo" add -A
git -C "$repo" -c user.name=t -c user.email=t@t commit -qm one
c1=$(git -C "$repo" rev-parse HEAD)
# taken <commit>: the keys a build of the checkout at that commit takes, sorted.
taken_in() (
	git -C "$repo" checkout -q "$1"
	snapshot_root=$(mktemp -d "$t/retain.XXXXXX")
	take_snapshot "$repo/compiler" "$repo/compiler/grizzle.ipkg" > /dev/null 2>&1
	build_id=$snap_key
	echo "$snap_key"
	give_back
	for phase in one two; do
		awk -v p="$phase" '$1==p' "$repo/compiler/test/tests.list" > "$snapshot_root/tests.list"
		take_snapshot "$repo/compiler/test/$phase" "$snapshot_root/tests.list" > /dev/null 2>&1
		echo "$snap_key"
		give_back
	done
)
taken() {
	taken_in "$1" | LC_ALL=C sort
}
taken "$c1" > "$t/c1.taken"
printf 'a1\n' > "$repo/compiler/src/A.idr"
git -C "$repo" -c user.name=t -c user.email=t@t commit -qam two
c2=$(git -C "$repo" rev-parse HEAD)
taken "$c2" > "$t/c2.taken"
snapshot_root=$(mktemp -d "$t/retain.XXXXXX")
retained_commits() {
	echo "$repo/.git $c2"
}
retained || fail "retain: the retained commits were not read"
cmp -s "$snapshot_root/retained" "$t/c2.taken" || fail "retain: the retained keys are not the keys the build takes: $(diff "$snapshot_root/retained" "$t/c2.taken" | tr '\n' ' ')"
[ "$(comm -12 "$t/c1.taken" "$t/c2.taken" | wc -l)" = 0 ] || fail "retain: an engine edit kept a phase key"
# Entries: c1's and c2's, all aged out of the working set, and one fresh entry no commit builds.
for k in $(cat "$t/c1.taken" "$t/c2.taken"); do mkdir "$cache/$k"; touch -d '2 hours ago' "$cache/$k"; done
fresh_key=$(printf fresh | sha256sum | cut -c1-64)
mkdir "$cache/$fresh_key"
unretained > "$t/unretained" || fail "retain: unretained failed"
cmp -s "$t/unretained" "$t/c1.taken" || fail "retain: unretained named $(tr '\n' ' ' < "$t/unretained"), not c1's keys alone"
[ "$(ls "$cache" | wc -l)" = 7 ] || fail "retain: unretained removed an entry"
# A retained commit that cannot be read leaves nothing named.
snapshot_root=$(mktemp -d "$t/retain.XXXXXX")
retained_commits() {
	echo "$repo/.git 0000000000000000000000000000000000000000"
}
unretained > /dev/null 2>&1 && fail "retain: an unreadable retained commit still named entries"

# --- Byte-budget admission, writer serialization, crash recovery & immutable compressed seeds (Cases 9..14) ---
# Isolate byte-budget cases from the host file system's live idris2 count; Case 13f re-verifies the hard exit-75 floor.
floor_bytes() {
	echo 0
}
free_bytes() {
	echo 1000000000
}
# entry_count: number of hex-keyed entries standing in $cache.
entry_count() {
	find "$cache" -mindepth 1 -maxdepth 1 -type d -regex '.*/[0-9a-f]+' | wc -l
}
# holding_pairs: each stored entry's "A:B" pair, sorted, on one line.
holding_pairs() {
	local d
	for d in "$cache"/*; do
		[ -d "$d" ] || continue
		printf '%s:%s\n' "$(cat "$d/ttc/v/A.ttc")" "$(cat "$d/ttc/v/B.ttc")"
	done | LC_ALL=C sort | tr '\n' ' '
}
# Calibrate the exact block-allocated on-disk byte size of one sealed stub entry.
fresh calibrate
workspace cal0 ca0 cb0
build cal0
whole calibrate
entry_sz=$(store_used_bytes)
[ "$entry_sz" -gt 0 ] || fail "calibrate: measured entry size was $entry_sz"
[ "$(store_max_bytes)" = "$storeMaxBytesDefault" ] || fail "calibrate: default max bytes was $(store_max_bytes), not $storeMaxBytesDefault"

# 9. Consecutive unrelated edits (A -> B -> edit B only for C) with injected budget for exactly two entries.
fresh budget-seq
export GRIZZLE_SNAPSHOT_MAX_BYTES=$((2 * entry_sz))
workspace seq-a sa1 sb0
build seq-a
workspace seq-b sa2 sb0
build seq-b
[ "$(entry_count)" = 2 ] || fail "seq: expected 2 entries after A and B, got $(entry_count)"
[ "$(store_used_bytes)" -le "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "seq: used $(store_used_bytes) > max $GRIZZLE_SNAPSHOT_MAX_BYTES"
# Warm hits for both A and B.
: > "$STUB_LOG"
workspace seq-a-hit sa1 sb0
build seq-a-hit
grep -q "(cached " "$t/seq-a-hit.out" || fail "seq: A was not a warm hit"
[ "$(built seq-a-hit)" = 0 ] || fail "seq: warm hit on A rebuilt $(built seq-a-hit) modules"
workspace seq-b-hit sa2 sb0
build seq-b-hit
grep -q "(cached " "$t/seq-b-hit.out" || fail "seq: B was not a warm hit"
[ "$(built seq-b-hit)" = 0 ] || fail "seq: warm hit on B rebuilt $(built seq-b-hit) modules"
# Unrelated edit to B only (C = sa2/sb1) while A and B are both fresh: budget enforced by skipping insert,
# A & B remain intact, and C's private build output holds sb1.
workspace seq-c-fresh sa2 sb1
build seq-c-fresh
grep -q "skipping cache insert" "$t/seq-c-fresh.out" || fail "seq: C under protected full budget did not skip insert"
[ "$(entry_count)" = 2 ] || fail "seq: fresh C changed entry count to $(entry_count)"
[ "$(store_used_bytes)" -le "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "seq: used $(store_used_bytes) > max after fresh C"
[ "$(holding_pairs)" = "sa1:sb0 sa2:sb0 " ] || fail "seq: fresh C disturbed protected working set: $(holding_pairs)"
[ "$(cat "$t/seq-c-fresh/compiler/build/ttc/v/B.ttc")" = sb1 ] || fail "seq: C's private output lost edit sb1"
kept "seq, fresh skip"
# Age A (oldest) and B (newer) outside storeWindowSeconds: adding C evicts A before copying and admits C.
touch -d '3 hours ago' "$(entry sa1)"
touch -d '2 hours ago' "$(entry sa2)"
workspace seq-c-aged sa2 sb1
build seq-c-aged
[ "$(entry_count)" = 2 ] || fail "seq: aged C left $(entry_count) entries, not 2"
[ "$(store_used_bytes)" -le "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "seq: used $(store_used_bytes) > max after aged C"
[ "$(holding_pairs)" = "sa2:sb0 sa2:sb1 " ] || fail "seq: aged C did not evict oldest A alone: $(holding_pairs)"
kept "seq, aged admit"
: > "$STUB_LOG"
workspace seq-c-hit sa2 sb1
build seq-c-hit
grep -q "(cached " "$t/seq-c-hit.out" || fail "seq: admitted C was not a warm hit"
[ "$(built seq-c-hit)" = 0 ] || fail "seq: warm hit on C rebuilt $(built seq-c-hit) modules"

# 10. Exact-fit (used + incoming == max) vs one-byte-short (used + incoming == max + 1) boundary.
fresh boundary-exact
export GRIZZLE_SNAPSHOT_MAX_BYTES=$((2 * entry_sz))
workspace bx1 ba1 x
build bx1
workspace bx2 ba2 x
build bx2
[ "$(entry_count)" = 2 ] || fail "boundary exact: expected 2 entries at exact fit, got $(entry_count)"
[ "$(store_used_bytes)" = "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "boundary exact: used $(store_used_bytes) != max $GRIZZLE_SNAPSHOT_MAX_BYTES"
kept "boundary exact"

fresh boundary-short-evict
export GRIZZLE_SNAPSHOT_MAX_BYTES=$((2 * entry_sz - 1))
workspace bs1 bs1a x
build bs1
aged bs1a
workspace bs2 bs2a x
build bs2
[ "$(entry_count)" = 1 ] || fail "boundary short evict: expected 1 entry after eviction, got $(entry_count)"
[ "$(holding)" = "bs2a " ] || fail "boundary short evict: expected bs2a alone, got $(holding)"
[ "$(store_used_bytes)" -le "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "boundary short evict: used $(store_used_bytes) > max $GRIZZLE_SNAPSHOT_MAX_BYTES"
kept "boundary short evict"

fresh boundary-short-skip
export GRIZZLE_SNAPSHOT_MAX_BYTES=$((2 * entry_sz - 1))
workspace bsk1 bsk1a x
build bsk1
workspace bsk2 bsk2a x
build bsk2
grep -q "skipping cache insert" "$t/bsk2.out" || fail "boundary short skip: did not skip insert at max + 1 with protected entry"
[ "$(entry_count)" = 1 ] || fail "boundary short skip: expected 1 entry, got $(entry_count)"
[ "$(holding)" = "bsk1a " ] || fail "boundary short skip: protected entry changed: $(holding)"
[ "$(cat "$t/bsk2/compiler/build/ttc/v/A.ttc")" = bsk2a ] || fail "boundary short skip: skipped build lost private output"
kept "boundary short skip"

# 11. Concurrent writer races with room for only one entry (max_bytes == entry_sz).
fresh race-same
export GRIZZLE_SNAPSHOT_MAX_BYTES=$entry_sz
workspace rs1 rsame0 x
workspace rs2 rsame0 x
coproc race_same_w {
	prepare rs1
	echo ready
	read -r _
	finish rs1
}
rs_pid=$race_same_w_PID
prepare rs2
read -r _ <&"${race_same_w[0]}"
echo ready >&"${race_same_w[1]}"
finish rs2
wait "$rs_pid" || fail "race-same: rs1 failed: $(cat "$t/rs1.out")"
whole race-same
[ "$(store_used_bytes)" -le "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "race-same: used $(store_used_bytes) > max $GRIZZLE_SNAPSHOT_MAX_BYTES"
kept "race-same"

fresh race-distinct
export GRIZZLE_SNAPSHOT_MAX_BYTES=$entry_sz
workspace rd1 rdist1 x
workspace rd2 rdist2 x
coproc race_dist_w {
	prepare rd1
	echo ready
	read -r _
	finish rd1
}
rd_pid=$race_dist_w_PID
prepare rd2
read -r _ <&"${race_dist_w[0]}"
echo ready >&"${race_dist_w[1]}"
finish rd2
wait "$rd_pid" || fail "race-distinct: rd1 failed: $(cat "$t/rd1.out")"
whole race-distinct
[ "$(store_used_bytes)" -le "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "race-distinct: used $(store_used_bytes) > max $GRIZZLE_SNAPSHOT_MAX_BYTES"
[ "$(cat "$t/rd1/compiler/build/ttc/v/A.ttc")" = rdist1 ] || fail "race-distinct: rd1 lost its private build"
[ "$(cat "$t/rd2/compiler/build/ttc/v/A.ttc")" = rdist2 ] || fail "race-distinct: rd2 lost its private build"
kept "race-distinct"

# 12. Protected hit and held-reader lease protection under byte-budget pressure (room for 1 entry).
fresh protect-hit
export GRIZZLE_SNAPSHOT_MAX_BYTES=$entry_sz
workspace ph1 pha x
build ph1
aged pha
# Warm hit refreshes pha into the working set.
workspace ph1-hit pha x
build ph1-hit
grep -q "(cached " "$t/ph1-hit.out" || fail "protect-hit: pha was not restored"
workspace ph2 phb x
build ph2
grep -q "skipping cache insert" "$t/ph2.out" || fail "protect-hit: phb did not skip when protected hit filled budget"
[ "$(holding)" = "pha " ] || fail "protect-hit: protected hit was evicted: $(holding)"
[ "$(cat "$t/ph2/compiler/build/ttc/v/A.ttc")" = phb ] || fail "protect-hit: skipped build lost private output"
kept "protect-hit"

fresh reader-lease
export GRIZZLE_SNAPSHOT_MAX_BYTES=$entry_sz
workspace rl1 rla x
build rl1
aged rla
# Even though rla is outside the working set, an active shared reader lock protects it from eviction.
exec {lease_fd}< "$(entry rla)/.lock"
flock -s "$lease_fd"
workspace rl2 rlb x
build rl2
exec {lease_fd}<&-
grep -q "skipping cache insert" "$t/rl2.out" || fail "reader-lease: rlb did not skip while reader held rla"
whole "reader-lease, held"
[ "$(holding)" = "rla " ] || fail "reader-lease: held entry was evicted: $(holding)"
[ "$(cat "$t/rl2/compiler/build/ttc/v/A.ttc")" = rlb ] || fail "reader-lease: skipped build lost private output"
# Once the reader releases its lock, the aged entry is evicted and rlb is admitted cleanly.
workspace rl2-after rlb x
build rl2-after
whole "reader-lease, released"
[ "$(holding)" = "rlb " ] || fail "reader-lease: released aged entry was not evicted: $(holding)"
[ "$(store_used_bytes)" -le "$GRIZZLE_SNAPSHOT_MAX_BYTES" ] || fail "reader-lease: used $(store_used_bytes) > max"

# 13. Failure/crash recovery, residual charging, cold refusal, invalid/overflow budget, seal repair, & hard exit 75.
# 13a. Stale dead-PID .tmp.* residual + simulated SIGKILL writer crash are reclaimed cleanly under writer lock.
fresh crash-reclaim
export GRIZZLE_SNAPSHOT_MAX_BYTES=$entry_sz
mkdir -p "$cache/.tmp.999999.dead"
dd if=/dev/zero of="$cache/.tmp.999999.dead/junk" bs=4096 count=16 2> /dev/null
# Spawn a real subshell holding .writer.lock and creating its own .tmp.<BASHPID>.killed, then SIGKILL it.
(
	exec {klock}>> "$cache/.writer.lock"
	flock -x "$klock"
	mkdir -p "$cache/.tmp.${BASHPID}.killed"
	dd if=/dev/zero of="$cache/.tmp.${BASHPID}.killed/junk" bs=4096 count=16 2> /dev/null
	printf '%s\n' "$BASHPID" > "$t/killed.pid"
	sleep 60
) &
kill_sub=$!
for _ in $(seq 1 50); do
	[ -s "$t/killed.pid" ] && break
	sleep 0.05
done
[ -s "$t/killed.pid" ] || fail "crash-reclaim: helper did not create residual"
kill -9 "$kill_sub" 2> /dev/null || true
wait "$kill_sub" 2> /dev/null || true
[ "$(entry_count)" = 0 ] || fail "crash-reclaim: killed writer left broken hex entry"
workspace cr1 cra x
build cr1
whole crash-reclaim
[ "$(store_used_bytes)" = "$entry_sz" ] || fail "crash-reclaim: stale residuals were not reclaimed (used=$(store_used_bytes))"
kept "crash-reclaim"

# 13b. Live-PID residual blocks are NOT deleted and ARE charged honestly against the byte budget.
fresh live-residual
export GRIZZLE_SNAPSHOT_MAX_BYTES=$entry_sz
mkdir -p "$cache/.tmp.$$.live"
dd if=/dev/zero of="$cache/.tmp.$$.live/busy" bs=4096 count=2 2> /dev/null
workspace lr1 lra x
build lr1
grep -q "skipping cache insert" "$t/lr1.out" || fail "live-residual: live temp blocks were not charged to budget"
[ -d "$cache/.tmp.$$.live" ] || fail "live-residual: live-PID temp dir was wrongly deleted"
[ "$(entry_count)" = 0 ] || fail "live-residual: entry admitted despite live residual consuming budget"
rm -rf "$cache/.tmp.$$.live"

# 13c. Cold refusal when single build exceeds max_bytes (entry_sz - 1 and 0).
for cold_max in $((entry_sz - 1)) 0; do
	fresh "cold-$cold_max"
	export GRIZZLE_SNAPSHOT_MAX_BYTES=$cold_max
	workspace "cm-$cold_max" cma x
	build "cm-$cold_max"
	grep -q "exceeds store budget" "$t/cm-$cold_max.out" || fail "cold-$cold_max: refusal not logged"
	[ "$(entry_count)" = 0 ] || fail "cold-$cold_max: entry admitted when incoming > max"
	[ "$(cat "$t/cm-$cold_max/compiler/build/ttc/v/A.ttc")" = cma ] || fail "cold-$cold_max: private build corrupted"
	kept "cold-$cold_max"
done

# 13d. Overflow and invalid GRIZZLE_SNAPSHOT_MAX_BYTES values are refused cleanly.
for bad_budget in "" "-1" "abc" "4611686018427387904" "99999999999999999999999999999"; do
	fresh "bad-budget-${#bad_budget}"
	export GRIZZLE_SNAPSHOT_MAX_BYTES=$bad_budget
	if store_max_bytes > /dev/null 2>&1; then
		fail "bad-budget '$bad_budget': store_max_bytes accepted invalid/overflow budget"
	fi
	workspace "bb-${#bad_budget}" bba x
	build "bb-${#bad_budget}"
	grep -q "invalid GRIZZLE_SNAPSHOT_MAX_BYTES" "$t/bb-${#bad_budget}.out" || fail "bad-budget '$bad_budget': refusal not reported"
	[ "$(entry_count)" = 0 ] || fail "bad-budget '$bad_budget': admitted entry under invalid budget"
	[ "$(cat "$t/bb-${#bad_budget}/compiler/build/ttc/v/A.ttc")" = bba ] || fail "bad-budget '$bad_budget': private build lost"
	kept "bad-budget-${#bad_budget}"
done

# 13e. Invalid seal / corrupted proof replacement under tight 1-entry budget (old bad entry removed before budget check).
fresh seal-tight
export GRIZZLE_SNAPSHOT_MAX_BYTES=$entry_sz
workspace st0 sta x
build st0
echo corrupt >> "$(entry sta)/ttc/v/A.ttc"
workspace st1 sta x
build st1
grep -q "not used" "$t/st1.out" || fail "seal-tight: corrupted seal was not rejected"
whole seal-tight
[ "$(store_used_bytes)" = "$entry_sz" ] || fail "seal-tight: used $(store_used_bytes) != $entry_sz after replacement"

# 13f. Hard exit-75 filesystem floor remains independent of byte budget.
fresh floor-preserved
export GRIZZLE_SNAPSHOT_MAX_BYTES=$((10 * entry_sz))
floor_bytes() {
	echo 3000
}
free_bytes() {
	echo 1000
}
workspace fp1 fpa x
fp_rc=0
build_in fp1 || fp_rc=$?
[ "$fp_rc" = 75 ] || fail "floor-preserved: expected exit 75 under hard filesystem floor, got $fp_rc"
grep -q "DISK PRESSURE" "$t/fp1.out" || fail "floor-preserved: missing DISK PRESSURE message"
# Restore normal free_bytes and verify tight byte budget skips with exit 0 (never 75).
free_bytes() {
	echo 1000000000
}
export GRIZZLE_SNAPSHOT_MAX_BYTES=$((entry_sz - 1))
workspace fp2 fpb x
fp2_rc=0
build_in fp2 || fp2_rc=$?
[ "$fp2_rc" = 0 ] || fail "floor-preserved: byte-budget skip exited $fp2_rc, not 0"
unset GRIZZLE_SNAPSHOT_MAX_BYTES

# 14. Immutable zstd compressed seed reuse (seed-ttc.sh): pack, unpack, verify, lane isolation & corruption rejection.
seed_helper="$here/seed-ttc.sh"
seed_src="$t/seed-src"
seed_pkg="$t/seed-pkg"
lane1="$t/lane1-build"
lane2="$t/lane2-build"
mkdir -p "$seed_src/ttc/2025081600/Grizzle/Desc" "$seed_src/.sources/src"
printf 'canonical-ttc-payload-0123456789\n' > "$seed_src/ttc/2025081600/Grizzle/Desc/Canonical.ttc"
printf 'canonical-ttm-payload-abcdef\n' > "$seed_src/ttc/2025081600/Grizzle/Desc/Canonical.ttm"
printf 'module Main\n' > "$seed_src/.sources/src/Main.idr"
"$seed_helper" pack "$seed_src" "$seed_pkg" || fail "seed: pack failed"
"$seed_helper" verify "$seed_pkg" || fail "seed: verify seed failed"
[ "$(stat -c %a "$seed_pkg/seed.tar.zst")" = 444 ] || fail "seed: archive is not read-only 444"
"$seed_helper" unpack "$seed_pkg" "$lane1" || fail "seed: unpack lane1 failed"
"$seed_helper" unpack "$seed_pkg" "$lane2" || fail "seed: unpack lane2 failed"
"$seed_helper" verify "$seed_pkg" "$lane1" || fail "seed: verify lane1 failed"
"$seed_helper" verify "$seed_pkg" "$lane2" || fail "seed: verify lane2 failed"
# Verify zero shared hardlinks (nlink == 1) and distinct inodes across source, lane1 and lane2.
src_ino=$(stat -c %i "$seed_src/ttc/2025081600/Grizzle/Desc/Canonical.ttc")
l1_ino=$(stat -c %i "$lane1/ttc/2025081600/Grizzle/Desc/Canonical.ttc")
l2_ino=$(stat -c %i "$lane2/ttc/2025081600/Grizzle/Desc/Canonical.ttc")
l1_nlink=$(stat -c %h "$lane1/ttc/2025081600/Grizzle/Desc/Canonical.ttc")
l2_nlink=$(stat -c %h "$lane2/ttc/2025081600/Grizzle/Desc/Canonical.ttc")
[ "$l1_nlink" = 1 ] && [ "$l2_nlink" = 1 ] || fail "seed: unpacked files have nlink > 1 ($l1_nlink, $l2_nlink)"
[ "$src_ino" != "$l1_ino" ] && [ "$src_ino" != "$l2_ino" ] && [ "$l1_ino" != "$l2_ino" ] ||
	fail "seed: lanes share inodes ($src_ino, $l1_ino, $l2_ino)"
# Mutating lane1 must never alter lane2 or the immutable seed.
printf 'mutated-in-lane1\n' > "$lane1/ttc/2025081600/Grizzle/Desc/Canonical.ttc"
"$seed_helper" verify "$seed_pkg" "$lane2" || fail "seed: mutating lane1 altered lane2"
if "$seed_helper" verify "$seed_pkg" "$lane1" 2> /dev/null; then
	fail "seed: verify failed to detect mutation in lane1"
fi
# Truncated zstd stream (even with recomputed archive.sha256) must be refused leaving zero partial target.
bad_trunc="$t/seed-trunc"
mkdir -p "$bad_trunc"
cp "$seed_pkg/seed.tar.zst" "$seed_pkg/files.sha256" "$bad_trunc/"
chmod 0644 "$bad_trunc/seed.tar.zst" "$bad_trunc/files.sha256"
truncate -s 12 "$bad_trunc/seed.tar.zst"
(cd "$bad_trunc" && sha256sum seed.tar.zst files.sha256 > archive.sha256)
if "$seed_helper" unpack "$bad_trunc" "$t/lane-trunc" 2> /dev/null; then
	fail "seed: truncated zstd stream was accepted"
fi
[ ! -e "$t/lane-trunc" ] || fail "seed: truncated unpack left partial target"
[ -z "$(find "$t" -maxdepth 1 -name '.seed-unpack.*')" ] || fail "seed: truncated unpack left residual staging dir"
# Manifest mismatch (tampered files.sha256 with recomputed archive.sha256) must be refused leaving zero partial target.
bad_manifest="$t/seed-manifest"
mkdir -p "$bad_manifest"
cp "$seed_pkg/seed.tar.zst" "$seed_pkg/files.sha256" "$bad_manifest/"
chmod 0644 "$bad_manifest/seed.tar.zst" "$bad_manifest/files.sha256"
sed -i '1s/^[0-9a-f]/f/' "$bad_manifest/files.sha256"
# Ensure line 1 really changed even if original hash started with f.
if cmp -s "$seed_pkg/files.sha256" "$bad_manifest/files.sha256"; then
	sed -i '1s/^[0-9a-f]/0/' "$bad_manifest/files.sha256"
fi
(cd "$bad_manifest" && sha256sum seed.tar.zst files.sha256 > archive.sha256)
if "$seed_helper" unpack "$bad_manifest" "$t/lane-manifest" 2> /dev/null; then
	fail "seed: manifest mismatch was accepted"
fi
[ ! -e "$t/lane-manifest" ] || fail "seed: manifest mismatch left partial target"
[ -z "$(find "$t" -maxdepth 1 -name '.seed-unpack.*')" ] || fail "seed: manifest mismatch left residual staging dir"
# Backward compatibility: a sealed entry restored via restore() never requires or creates .writer.lock.
fresh compat-warm
workspace cw0 cwa x
build cw0
rm -f "$cache/.writer.lock"
: > "$STUB_LOG"
workspace cw1 cwa x
snapshot_root=$(mktemp -d "$t/cw1/snapshots.XXXXXX")
take_snapshot "$t/cw1/compiler" "$t/cw1/compiler/grizzle.ipkg" > "$t/cw1.out" 2>&1
[ "$snap_cached" = 1 ] || fail "compat-warm: sealed entry was not restored"
[ ! -e "$cache/.writer.lock" ] || fail "compat-warm: warm restore touched .writer.lock"
give_back

[ "$failed" = 0 ] && echo "snapshot-store: the store holds each key's own build"
exit "$failed"
