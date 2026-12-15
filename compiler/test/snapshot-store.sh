#!/usr/bin/env bash
# The build store's construction (compiler/test/snapshot.sh), held before anything builds, against a stub idris2 over a
# two-module package (no real build): an Idris that, like idris2 0.8, rebuilds a module only when its binary is missing
# or older than its source, and whose binary of a module is the source bytes it read.
#
#   1. Two writers building the same key at once leave exactly one entry, complete and its key's.
#   2. A source edited in the checkout during a build changes neither what is built nor its key: the entry holds
#      the bytes its key names, and the next build sees the edit (Idris's time rule cannot pass the old binary).
#   3. An entry that does not name its own key, names another's, or is not whole is never restored: the build is
#      rebuilt and the entry replaced by a whole one of its key.
#   4. A whole entry of the key is restored, nothing rebuilt.
#   5. The store keeps its floor: entries out of its working set are evicted, oldest first, an entry a reader holds
#      never, the working set never (a floor it cannot meet is said as disk pressure and fails the build with 75), and
#      evictors at once leave every entry whole or gone.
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
		echo "$PWD $m" >> "$STUB_LOG"
	fi
done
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
	entries=$(cd "$cache" && ls -A)
	if [ "$(echo "$entries" | wc -l)" != 1 ] || [[ "$entries" == .* ]]; then
		fail "$1: the store holds $(echo "$entries" | tr '\n' ' '), not one entry"
		return
	fi
	e="$cache/$entries"
	k=$(cat "$e/.key" 2> /dev/null || true)
	[ "$k" = "$entries" ] || fail "$1: the entry $entries names $k"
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
for corruption in unkeyed other-key partial unlocked; do
	fresh "$corruption"
	workspace "$corruption-0" c0 d0
	build "$corruption-0"
	e=$(ls -d "$cache"/*)
	case $corruption in
		unkeyed) rm "$e/.key" ;;
		unlocked) rm "$e/.lock" ;;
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
	local e
	[ -z "$(cd "$cache" && ls -A | grep '^\.')" ] || fail "$1: the store holds $(cd "$cache" && ls -A | grep '^\.' | tr '\n' ' ')"
	for e in "$cache"/*; do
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

[ "$failed" = 0 ] && echo "snapshot-store: the store holds each key's own build"
exit "$failed"
