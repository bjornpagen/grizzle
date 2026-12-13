#!/bin/bash
# Lane KILLS' negative controls of the compiler: each control breaks one real claim, either a claim a green
# compiler/test/build.sh is taken to make (the engine exists, every test executable ran and passed) or a claim of the
# compiler itself (a premise's timing, a lock, a check, a bag weight, a join's mixed delta, a merge's order, an output
# column, the byte boundary's UTF-8). It applies the break to a copy of this checkout's compiler/ (a fresh git
# repository of its own, so the copy's build.sh keys it exactly as it keys the checkout), runs the copy's own build.sh,
# then every independent observer: each test executable of compiler/*/test, core's acceptance run
# (compiler/core/test/run.sh) and each of lane KILLS' observers (compiler/test/kills/<name>/, by observe.sh). A red
# observer is one that exits non-zero or prints a line starting FAIL.
#
# First the baseline (no break): the observers red there are named, and count for no control. Then for each control:
# KILLED when the gate (build.sh) fails, naming its failing line; else SURVIVED, with the observers that turn red under
# it (green at the baseline). A SURVIVED control is a hole in the gate; one no observer detects is a claim nothing checks.
# An observer that detects no control another observer misses adds no distinct detection: the census names each.
# A census, not a gate: land-push does not run it. It exits 1 while any control survives the gate.
#
#   compiler/test/kills/gate.sh [control...]     every control, or those named
#
# The copies live under ${XDG_CACHE_HOME:-~/.cache}/grizzle/kills-gate (each control's log beside it) and are deleted.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
compiler=$(cd "$here/../.." && pwd)
scratch="${XDG_CACHE_HOME:-$HOME/.cache}/grizzle/kills-gate"
mkdir -p "$scratch"

controls=(engine-absent engine-main-broken test-import-missing library-import-missing test-fails test-package-deleted
	printed-failure-exit-0 edsl-counterpart-broken package-emptied package-emptied-untested
	premise-timing-ignored lock-erase-plan lock-erase-emit check-erase-plan bag-weight mixed-delta-dropped
	merge-unordered output-column-erased utf8-surrogate utf8-overlong)

# edit <file> <sed expression> <text the result must hold>: the mutation, refused (stale) when it did not apply.
edit() {
	sed -i "$2" "$1"
	grep -qF -- "$3" "$1"
}

# --- The gate's claims ---------------------------------------------------------------------------------------------

# The engine executable never built: grizzle-compile's manifest names no executable. Its observer:
# build/exec/grizzle-compile exists.
mutate_engine-absent() {
	edit "$1/compiler/compile/grizzle-compile.ipkg" '/^executable[ \t]*=/d;/^main[ \t]*=/d' 'package grizzle-compile'
	! grep -q '^executable' "$1/compiler/compile/grizzle-compile.ipkg"
}
expect_engine-absent() { [ -x "$1/compiler/compile/build/exec/grizzle-compile" ]; }

# The engine's Main does not type-check.
mutate_engine-main-broken() {
	mkdir -p "$1/compiler/compile/src"
	printf 'module Main\n\nmain : IO ()\nmain = the Nat "not a number"\n' > "$1/compiler/compile/src/Main.idr"
}

# A test module imports a module that does not exist (idris2 --check exits 0 on it; --build, which the gate runs, 1).
mutate_test-import-missing() {
	edit "$1/compiler/ir/test/src/LogicalTest.idr" 's/^import Data.List$/import Data.List\nimport Grizzle.Kills.NoSuchModule/' NoSuchModule
}

# The same in a library module.
mutate_library-import-missing() {
	edit "$1/compiler/oracle/src/Grizzle/Oracle/Semantics.idr" '0,/^import /s//import Grizzle.Kills.NoSuchModule\nimport /' NoSuchModule
}

# A test executable fails (OptTest exits 1 before any check).
mutate_test-fails() {
	edit "$1/compiler/plan/test/src/OptTest.idr" 's/^main = case allChecks of$/main = exitFailure >> case allChecks of/' 'exitFailure >>'
}

# A test package deleted outright.
mutate_test-package-deleted() { rm -r "$1/compiler/plan/test"; }

# A test prints a failure and exits 0 (LogicalTest's failing arm returned `pure ()` at f381f9ad).
mutate_printed-failure-exit-0() {
	edit "$1/compiler/ir/test/src/LogicalTest.idr" \
		's/^  let failures = maskFailures ++ equalityFailures ++ renameFailures$/  let failures = [MkFailure "kills" "a check made to fail"] ++ maskFailures ++ equalityFailures ++ renameFailures/' '"kills"'
}
# Its observer: the executable's exit status alone (a FAIL line under exit 0 is the hole).
expect_printed-failure-exit-0() { (cd "$1/compiler/ir/test" && ./build/exec/grizzle-logical-test); }

# The Idris API's counterpart schema no longer type-checks.
mutate_edsl-counterpart-broken() { printf '\nbroken : Nat\nbroken = "kills"\n' >> "$1/compiler/test/edsl/src/Counterpart/Qti.idr"; }

# A library package's module list emptied (grizzle-oracle; grizzle-oracle-test imports it, so the gate kills it).
mutate_package-emptied() {
	awk '/^modules[ \t]*=/{skip=1; next} skip && /^[ \t]*,/{next} {skip=0; print}' "$1/compiler/oracle/grizzle-oracle.ipkg" > "$1/ipkg"
	mv "$1/ipkg" "$1/compiler/oracle/grizzle-oracle.ipkg"
	! grep -q '^modules' "$1/compiler/oracle/grizzle-oracle.ipkg"
}

# The same with its test package deleted: the gate's synthetic empty binary directory installs a package of no modules.
mutate_package-emptied-untested() { mutate_package-emptied "$1" && rm -r "$1/compiler/oracle/test"; }

# --- The compiler's claims -----------------------------------------------------------------------------------------

# Move a premise past its timing boundary: a statement-time goal is asked at the transaction's end, so a deferred
# declaration becomes its premise (Analysis.Cover's boundaryOf; a Premise StatementEnd of a deferred declaration has no
# value, so this is the well-typed form of the break).
mutate_premise-timing-ignored() {
	edit "$1/compiler/analysis/src/Grizzle/Analysis/Cover.idr" \
		's/^boundaryOf Immediate = StatementEnd$/boundaryOf Immediate = TransactionEnd/' 'boundaryOf Immediate = TransactionEnd'
}

# Erase a lock the robustness planner adds: a counterflow link inside a dangerous cycle takes no lock
# (Analysis.Robust's serveLink).
mutate_lock-erase-plan() {
	edit "$1/compiler/analysis/src/Grizzle/Analysis/Robust.idr" 's/^  (s :: _) => addNeed (MkLockNeed l.linkTo.*$/  (s :: _) => ns/' '  (s :: _) => ns'
}

# Erase the locks a write function's lock statement takes (Lower.Locks' lockStatement): its keys are indexed by the
# robust plan, so the type should refuse this.
mutate_lock-erase-emit() {
	edit "$1/compiler/lower/src/Grizzle/Lower/Locks.idr" \
		's/LocksOrdered keys ordered => Right (MkLockStatement keys ordered noAdvice)/LocksOrdered keys ordered => Right (MkLockStatement [] ordered noAdvice)/' \
		'MkLockStatement [] ordered'
}

# Erase the check: checkPlan accepts a plan with a dangerous cycle (Analysis.Robust's checkPlan).
mutate_check-erase-plan() {
	edit "$1/compiler/analysis/src/Grizzle/Analysis/Robust.idr" 's/(c :: _) => NotRobust c$/(c :: _) => PlanHolds MkRobustRC MkDeadlockFree/' \
		'(c :: _) => PlanHolds MkRobustRC MkDeadlockFree'
}

# Change a bag weight: bag union keeps the left multiplicity (Oracle.Semantics' multPlus).
mutate_bag-weight() {
	edit "$1/compiler/oracle/src/Grizzle/Oracle/Semantics.idr" 's/^multPlus a b = MkMultiplicity (S (a.predecessor + b.predecessor))$/multPlus a b = a/' \
		'multPlus a b = a'
}

# Drop a join's mixed delta: both sides' terms read the other side old, so ΔA ⋈ ΔB is in no term
# (Analysis.Delta's product).
mutate_mixed-delta-dropped() {
	edit "$1/compiler/analysis/src/Grizzle/Analysis/Delta.idr" \
		's/^         (a.terms ++ map (withOld (changedOf a.positions)) b.terms)$/         (map (withOld (changedOf b.positions)) a.terms ++ map (withOld (changedOf a.positions)) b.terms)/' \
		'(map (withOld (changedOf b.positions)) a.terms'
}

# Admit an unordered input at a required merge: a merge join is viable over any mergeable key, its sides' orders
# unread (Plan.Enumerate's viableMethods).
mutate_merge-unordered() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" 's/^      ordered = any (\\e => let ks = orientedKeys o.rels \[e\]$/      ordered = not (isNil mergeEdges) || any (\\e => let ks = orientedKeys o.rels [e]/' \
		'ordered = not (isNil mergeEdges)'
}

# Erase an output column: every printed SELECT block drops its first select-list item (Sql.Print's core).
mutate_output-column-erased() {
	edit "$1/compiler/ir/src/Grizzle/Sql/Print.idr" 's/commaSep (items1 sub is)/commaSep (drop 1 (items1 sub is))/' 'drop 1 (items1 sub is)'
}

# Feed invalid UTF-8 to the engine: the byte boundary's decoder accepts encoded surrogates (ED A0..BF ..)
# (Base.Bytes' decodeOne, which Json.readCanonical runs first on every request).
mutate_utf8-surrogate() {
	edit "$1/compiler/core/src/Grizzle/Base/Bytes.idr" 's/hi : Bits8 = if b0 == 0xED then 0x9F else 0xBF/hi : Bits8 = if b0 == 0xED then 0xBF else 0xBF/' \
		'if b0 == 0xED then 0xBF'
}

# The same with overlong two-byte forms (C0 and C1 leads).
mutate_utf8-overlong() {
	edit "$1/compiler/core/src/Grizzle/Base/Bytes.idr" 's/else if b0 < 0xC2 then IllFormed/else if b0 < 0xC0 then IllFormed/' 'b0 < 0xC0 then IllFormed'
}

# --- Running -------------------------------------------------------------------------------------------------------

# observers <root>: each independent observer of the copy, one line `<name> green|red`, its output in <root>.observers.
observers() {
	local root=$1 ipkg dir exe name args out status
	: > "$root.observers"
	for ipkg in "$root"/compiler/*/test/*.ipkg; do
		dir=$(dirname "$ipkg")
		exe=$(sed -n 's/^executable[ \t]*=[ \t]*//p' "$ipkg")
		name=$exe
		args=()
		[ "$exe" = grizzle-core-desc-test ] && args=(desc-corpus)
		status=0
		out=$(cd "$dir" && timeout 600 "./build/exec/$exe" "${args[@]}" 2>&1) || status=$?
		verdict "$name" "$status" "$out" "$root"
	done
	if [ -x "$root/compiler/core/test/run.sh" ]; then
		status=0
		out=$(timeout 1200 "$root/compiler/core/test/run.sh" "$root/compiler/test/idris2.sh" 2>&1) || status=$?
		verdict core-acceptance "$status" "$out" "$root"
	fi
	for ipkg in "$root"/compiler/test/kills/*/*.ipkg; do
		[ -e "$ipkg" ] || continue
		name=kills-$(basename "$(dirname "$ipkg")")
		status=0
		out=$(timeout 1200 "$root/compiler/test/kills/observe.sh" "$(basename "$(dirname "$ipkg")")" 2>&1) || status=$?
		verdict "$name" "$status" "$out" "$root"
	done
}

# verdict <name> <status> <output> <root>: red when the status is non-zero or a line starts FAIL.
verdict() {
	{
		echo "=== $1 exit $2"
		echo "$3" | tail -n 40
	} >> "$4.observers"
	if [ "$2" != 0 ] || grep -q '^FAIL' <<< "$3"; then echo "$1 red"; else echo "$1 green"; fi
}

# copy <name>: a fresh copy of the checkout's compiler/, its root printed.
copy() {
	local dir
	dir=$(mktemp -d "$scratch/$1.XXXXXX")
	mkdir -p "$dir/compiler"
	(cd "$compiler" && git ls-files -co --exclude-standard -z . | tar --null -T - -cf -) | tar -xf - -C "$dir/compiler"
	git -C "$dir" init -q
	cp "$compiler/../.gitignore" "$dir/.gitignore" 2> /dev/null || true
	echo "$dir"
}

# run <control> <baseline reds>: the control's verdict line; 1 when it survives the gate.
run() {
	local name=$1 reds=$2 dir log status observed o detected
	dir=$(copy "$name")
	log="$dir.log"
	if [ "$name" != baseline ] && ! "mutate_$name" "$dir" > "$log" 2>&1; then
		echo "$name UNAPPLIED (the mutation did not apply: the control is stale), log $log"
		rm -rf "$dir"
		return 2
	fi
	status=0
	"$dir/compiler/test/build.sh" >> "$log" 2>&1 || status=$?
	if [ "$status" != 0 ]; then
		rm -rf "$dir"
		echo "$name KILLED by the gate (build.sh exit $status: $(grep -v -e '^Installing' -e '^ *[0-9]* |' -e '^ *\^' -e '^$' "$log" | tail -n 1 | cut -c1-140)), log $log"
		return 0
	fi
	observed=$(observers "$dir")
	cat "$dir.observers" >> "$log"
	rm -f "$dir.observers"
	if [ "$name" = baseline ]; then
		rm -rf "$dir"
		echo "baseline gate passes; observers red without any break: $(awk '$2 == "red" {printf "%s ", $1}' <<< "$observed")(green: $(awk '$2 == "green" {printf "%s ", $1}' <<< "$observed")), log $log"
		return 0
	fi
	detected=$(awk -v reds=" $reds " '$2 == "red" && index(reds, " " $1 " ") == 0 {printf "%s ", $1}' <<< "$observed")
	if declare -F "expect_$name" > /dev/null; then
		echo "--- observer expect_$name" >> "$log"
		"expect_$name" "$dir" >> "$log" 2>&1 || detected="${detected}expect_$name "
	fi
	rm -rf "$dir"
	echo "$name SURVIVED the gate (build.sh exit 0); detected by: ${detected:-no observer}, log $log"
	return 1
}

selected=("$@")
((${#selected[@]})) || selected=("${controls[@]}")
for name in "${selected[@]}"; do
	declare -F "mutate_$name" > /dev/null || {
		echo "gate.sh: no control $name (${controls[*]})" >&2
		exit 2
	}
done
base=$(run baseline "")
echo "$base"
reds=$(sed -n 's/^baseline gate passes; observers red without any break: \(.*\)(green:.*/\1/p' <<< "$base")
survived=0
pids=()
for name in "${selected[@]}"; do
	run "$name" "$reds" > "$scratch/$name.verdict" &
	pids+=("$!")
done
i=0
for name in "${selected[@]}"; do
	wait "${pids[$i]}" || survived=1
	cat "$scratch/$name.verdict"
	i=$((i + 1))
done
# Each observer's distinct detections: the controls it alone detects. An observer with none adds no distinct detection
# over this census (a retirement candidate once the census holds every claim the observer was written for).
for name in "${selected[@]}"; do cat "$scratch/$name.verdict"; done | awk '
	/detected by: / {
		line = $0; sub(/.*detected by: /, "", line); sub(/, log .*/, "", line)
		n = split(line, os, " "); real = 0
		for (i = 1; i <= n; i++) if (os[i] != "" && os[i] != "no" && os[i] != "observer") { seen[os[i]] = 1; real++ }
		if (real == 1) for (i = 1; i <= n; i++) if (os[i] != "") alone[os[i]]++
	}
	END { for (o in seen) printf "observer %s: %d control(s) it alone detects\n", o, alone[o] + 0 }'
exit $survived
