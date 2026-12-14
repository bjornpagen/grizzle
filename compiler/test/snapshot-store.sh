#!/bin/bash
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
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
source "$here/snapshot.sh"
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
build_id=snapshot-store
declare -A keys
idris2="$t/idris2"
export STUB_LOG="$t/stub.log" STUB_DELAY=0
cat > "$idris2" <<'STUB'
#!/bin/bash
set -euo pipefail
[ "$1" = --build ] || { echo "stub idris2: $1" >&2; exit 2; }
for m in $(sed -n 's/^modules *= *//p' "$2" | tr ',' ' '); do
	src="src/$m.idr" ttc="build/ttc/v/$m.ttc"
	if [ ! -e "$ttc" ] || [ "$src" -nt "$ttc" ]; then
		sleep "$STUB_DELAY"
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
	mkdir -p "$t/$1/pkg/src"
	printf 'package pkg\nopts = "--total"\nsourcedir = "src"\nmodules = A, B\n' > "$t/$1/pkg/pkg.ipkg"
	printf '%s\n' "$2" > "$t/$1/pkg/src/A.idr"
	printf '%s\n' "$3" > "$t/$1/pkg/src/B.idr"
}
# build_in <name>: the workspace's package built, published and given back, as the gate does.
build_in() (
	snapshot_root=$(mktemp -d "$t/$1/snapshots.XXXXXX")
	build_snapshot pkg "$t/$1/pkg" "$t/$1/pkg/pkg.ipkg" --build > "$t/$1.out" 2>&1
	publish >> "$t/$1.out" 2>&1
	give_back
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
	[ "$(key_of "$e/.sources" pkg.ipkg)" = "$entries" ] || fail "$1: the entry $entries is not its recorded sources' key"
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

# 1. Two writers, one key, at once.
fresh pair
workspace w1 a0 b0
workspace w2 a0 b0
STUB_DELAY=0.2
build_in w1 &
p1=$!
build_in w2 &
p2=$!
wait "$p1" || fail "pair: w1 failed: $(cat "$t/w1.out")"
wait "$p2" || fail "pair: w2 failed: $(cat "$t/w2.out")"
whole pair

# 2. An edit during the build.
fresh edit
workspace w3 a0 b0
STUB_DELAY=0.4
build_in w3 &
p3=$!
sleep 0.2
printf 'a1\n' > "$t/w3/pkg/src/A.idr"
wait "$p3" || fail "edit: w3 failed: $(cat "$t/w3.out")"
whole edit
[ "$(cat "$cache"/*/ttc/v/A.ttc)" = a0 ] || fail "edit: the entry holds A built from the edit, not from its key's bytes"
rm -rf "$cache"/* && : > "$STUB_LOG"
STUB_DELAY=0
build w3
[ "$(built w3)" = 1 ] || fail "edit: the second build rebuilt $(built w3) modules, not the edited A alone"
[ "$(cat "$t/w3/pkg/build/ttc/v/A.ttc")" = a1 ] || fail "edit: the checkout's A binary is not the edit's"
whole "edit, rebuilt"

# 3. Entries that are not their key's, or not whole, are never restored.
for corruption in unkeyed other-key partial; do
	fresh "$corruption"
	workspace "$corruption-0" c0 d0
	build "$corruption-0"
	e=$(ls -d "$cache"/*)
	case $corruption in
		unkeyed) rm "$e/.key" ;;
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

[ "$failed" = 0 ] && echo "snapshot-store: the store holds each key's own build"
exit "$failed"
