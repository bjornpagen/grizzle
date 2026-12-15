#!/bin/bash
# The Idris API's acceptance: each counterpart schema (compiler/test/edsl/src/Counterpart) describes itself with the
# text the TypeScript API writes for the same declarations, committed beside it (counterparts/<name>.desc.json, the
# TypeScript writer's canonical text of the description, with no trailing newline).
#
# Usage: IDRIS2_PACKAGE_PATH=<packages> compiler/test/edsl/counterparts.sh <idris2>
#   IDRIS2_PACKAGE_PATH  where grizzle-core, grizzle-ir and grizzle-edsl are built (this directory's src is the one
#                        source dir; everything it imports comes from those packages)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
#
# No exit is silent: every step names itself (`step`), each command's output (Idris writes its errors to standard
# output) is kept and shown when the step fails, and any other non-zero exit names the step it stopped in (the ERR
# trap), so a gate reading this script's log always sees what failed.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
set -euo pipefail

idris2=$1
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/edsl-counterparts.XXXXXX")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
trap 'rm -rf "$work"' EXIT

"$idris2" -p grizzle-core -p grizzle-ir -p grizzle-edsl --source-dir "$here/src" --build-dir "$work/build" --exec main "$here/src/Counterpart/Main.idr" \
	>"$work/written"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
step="starting"
trap 'status=$?; echo "counterparts: FAILED at step: $step (exit $status)" >&2; rm -rf "$work"; exit "$status"' ERR
trap 'rm -rf "$work"' EXIT

# fail <message> [file]: the step's failure said, with the output it kept, and the script ended.
fail() {
	echo "counterparts: FAILED at step: $step: $1" >&2
	if [ "$#" -gt 1 ] && [ -s "$2" ]; then
		echo "counterparts: its output:" >&2
		head -c 20000 "$2" >&2
		echo >&2
	fi
	trap - ERR
	exit 1
}

step="running Counterpart.Main (the Idris API writing each counterpart's description)"
if ! "$idris2" -p grizzle-core -p grizzle-ir -p grizzle-edsl --source-dir "$here/src" --build-dir "$work/build" \
	--exec main "$here/src/Counterpart/Main.idr" > "$work/written" 2> "$work/written.err"; then
	cat "$work/written.err" >> "$work/written"
	fail "Idris could not build or run Counterpart.Main" "$work/written"
fi
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

# One line per counterpart, in Main's order.
names=(qti)
for i in "${!names[@]}"; do
	name=${names[$i]}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	sed -n "$((i + 1))p" "$work/written" | tr -d '\n' >"$work/$name"
	if ! cmp -s "$work/$name" "$here/counterparts/$name.desc.json"; then
		echo "counterparts: $name's description is not the TypeScript writer's" >&2
		diff <(tr ',' '\n' <"$here/counterparts/$name.desc.json") <(tr ',' '\n' <"$work/$name") | head -20 >&2
		exit 1
	fi
	echo "counterparts: $name byte-identical ($(wc -c <"$work/$name") bytes)"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	step="comparing $name with counterparts/$name.desc.json"
	[ -e "$here/counterparts/$name.desc.json" ] || fail "counterparts/$name.desc.json is missing"
	sed -n "$((i + 1))p" "$work/written" | tr -d '\n' > "$work/$name"
	[ -s "$work/$name" ] || fail "Counterpart.Main wrote no line $((i + 1)) for $name" "$work/written"
	if ! cmp -s "$work/$name" "$here/counterparts/$name.desc.json"; then
		diff <(tr ',' '\n' < "$here/counterparts/$name.desc.json") <(tr ',' '\n' < "$work/$name") | head -20 > "$work/$name.diff" || true
		fail "$name's description is not the TypeScript writer's (committed, then the Idris API's)" "$work/$name.diff"
	fi
	echo "counterparts: $name byte-identical ($(wc -c < "$work/$name") bytes)"
done

# The compile-fail corpora beside the counterparts (compiler/test/negatives.sh requires every source of this directory
# holding a `failing` block to be named here): each is type-checked against the same packages, and must build. idris2
# exits 0 on an import it cannot find, so each module's binary is required too.
checked=(Diagnostics.Edsl)
for module in "${checked[@]}"; do
	step="type-checking the compile-fail corpus $module"
	if ! "$idris2" -p grizzle-core -p grizzle-ir -p grizzle-edsl --source-dir "$here/src" --build-dir "$work/build" \
		--check "$here/src/${module//.//}.idr" > "$work/$module.out" 2>&1; then
		fail "Idris refused $module" "$work/$module.out"
	fi
	ls "$work"/build/ttc/*/"${module//.//}".ttc > /dev/null 2>&1 || fail "$module was not built (an import not found?)" "$work/$module.out"
	echo "counterparts: $module refuses every program it states"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
done
