#!/bin/bash
# Lane KILLS' negative controls of the compiler: each control breaks one real claim, either a claim a green
# compiler/test/build.sh is taken to make (the engine exists, every test executable ran and passed) or a claim of the
# compiler itself (a premise's timing, a lock, a check, a bag weight, a join's mixed delta, a merge's order, an output
# column, the byte boundary's UTF-8). It applies the break to a copy of this checkout's compiler/ and the generated
# files the tests compare, runs the copy's build.sh, then each observer registered to run in tests.list (including
# Utf8Kill) and core's acceptance run. An observer is red when it exits non-zero or prints a line starting FAIL.
#
# First the baseline (no break): the observers red there are named. Then each control, one after another: KILLED when
# the gate (build.sh) fails, naming its failing line; else SURVIVED, with the observers that detect it: those reporting
# a failure the baseline did not (verdict's signature). A SURVIVED control is a hole in the gate; one no observer detects is a claim nothing checks.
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

controls=(engine-absent engine-main-broken test-import-missing library-import-missing test-fails test-phase-deleted
	printed-failure-exit-0 edsl-counterpart-broken package-emptied module-unlisted keys-degenerate
	premise-timing-ignored lock-erase-plan lock-erase-emit check-erase-plan bag-weight mixed-delta-dropped
<<<<<<< 985be05c8ad039053eacbee9f100f2be368ebb11
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< d3f89ad30aff38f96cc41623653597e894062233
	merge-unordered output-column-erased nested-let-test-refused bare-chain-refused composite-params-reached walk-not-smallest degrees-collapsed work-inverted own-row-residual utf8-surrogate utf8-overlong utf8-beyond-max
	values-inner-refused inner-cross-dropped tested-fence-materialized closed-side-unplanned clusters-past-need
<<<<<<< 080817ee0e3bf3f1e1ca70d78158793a4d4a0ff3
<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc
<<<<<<< 97c1cc98eb16682757d86a73bf84a384f3058096
	cross-bounds-fence fence-ungrounded-built fence-exposes-test-inner scope-holds-test-inner fenced-let-inlined lateral-row-unread
	self-equality-kept pin-uncollapsed leavers-none-dropped)
=======
	merge-unordered output-column-erased nested-let-test-refused bare-chain-refused composite-params-reached walk-not-smallest utf8-surrogate utf8-overlong utf8-beyond-max
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225
<<<<<<< 0fa90faebf324ea70ea6a084f6f9dedadd894b37
<<<<<<< 50b77f245b161fb2431ecd152085512371058c21
	values-inner-refused inner-cross-dropped tested-fence-materialized closed-side-unplanned clusters-past-need
	cross-bounds-fence fence-ungrounded-built)
>>>>>>> 23c689b85a99a86370b4580f64a13695fa03c203
=======
	merge-unordered output-column-erased nested-let-test-refused bare-chain-refused composite-params-reached walk-not-smallest degrees-collapsed work-inverted utf8-surrogate utf8-overlong utf8-beyond-max
	values-inner-refused inner-cross-dropped tested-fence-materialized closed-side-unplanned group-keys-ignored union-side-unplanned lateral-row-unread clusters-past-need
	cross-bounds-fence fence-ungrounded-built)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	values-inner-refused inner-cross-dropped tested-fence-materialized closed-side-unplanned fenced-let-inlined)
>>>>>>> 734ddd0aea46317c0b4808ad25b7cfa96690893a
=======
	cross-bounds-fence fence-ungrounded-built fence-exposes-test-inner scope-holds-test-inner fenced-let-inlined lateral-row-unread)
>>>>>>> 728203d002823c24b6bbb084f5882c4401755bd4
=======
	merge-unordered output-column-erased nested-let-test-refused bare-chain-refused composite-params-reached walk-not-smallest degrees-collapsed work-inverted own-row-residual utf8-surrogate utf8-overlong utf8-beyond-max
	values-inner-refused inner-cross-dropped tested-fence-materialized closed-side-unplanned clusters-past-need
	cross-bounds-fence fence-ungrounded-built fence-exposes-test-inner scope-holds-test-inner fenced-let-inlined lateral-row-unread
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< bb0bcb8524277672f36e1f8636d17585651abd27
	self-equality-kept pin-uncollapsed)
>>>>>>> 305fc53b4681a978b315efbc7da1500debd1cd38
=======
	cross-bounds-fence fence-ungrounded-built fence-exposes-test-inner scope-holds-test-inner fenced-let-inlined lateral-row-unread group-keys-ignored union-side-unplanned lay-per-arm)
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7
=======
	cross-bounds-fence fence-ungrounded-built fence-exposes-test-inner scope-holds-test-inner fenced-let-inlined lateral-row-unread leavers-none-dropped)
>>>>>>> 2704090b39281813e613957ec388bf65ccd99f35
=======
	self-equality-kept pin-uncollapsed leavers-none-dropped)
>>>>>>> 9497676b47d67895ac5e47e101c52a1ffc03faf3
=======
	self-equality-kept pin-uncollapsed leavers-none-dropped)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	self-equality-kept pin-uncollapsed leavers-none-dropped)
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00
=======
	values-inner-refused inner-cross-dropped tested-fence-materialized closed-side-unplanned fenced-let-inlined)
>>>>>>> 9f17a85ea03322119a2053ef6eb0823753b25715
=======
	values-inner-refused inner-cross-dropped tested-fence-materialized closed-side-unplanned group-keys-ignored union-side-unplanned lay-per-arm pin-dropped-unproven groups-whole)
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68

# edit <file> <sed expression> <text the result must hold>: the mutation, refused (stale) when it did not apply.
edit() {
	sed -i.bak "$2" "$1" || return 1
	if cmp -s "$1" "$1.bak"; then return 1; fi
	rm "$1.bak"
	grep -qF -- "$3" "$1"
}

# --- The gate's claims ---------------------------------------------------------------------------------------------

# The engine executable never built: the package manifest names no executable. Its observer:
# build/exec/grizzle-compile exists.
mutate_engine-absent() {
	edit "$1/compiler/grizzle.ipkg" '/^executable[ \t]*=/d;/^main[ \t]*=/d' 'package grizzle' || return 1
	! grep -q '^executable' "$1/compiler/grizzle.ipkg"
}
expect_engine-absent() { [ -x "$1/compiler/build/exec/grizzle-compile" ]; }

# The engine's Main does not type-check.
mutate_engine-main-broken() {
	local main
	main=$(awk '$1 == "main" {print $3}' "$1/compiler/grizzle.ipkg")
	[ -f "$1/compiler/src/${main//.//}.idr" ] || return 1
	printf 'module %s\n\nmain : IO ()\nmain = the Nat "not a number"\n' "$main" > "$1/compiler/src/${main//.//}.idr"
}

# A missing import must fail even if Idris exits 0 without building the module.
mutate_test-import-missing() {
	edit "$1/compiler/test/ir/src/LogicalTest.idr" 's/^import Data.List$/import Data.List\nimport Grizzle.Kills.NoSuchModule/' NoSuchModule
}

# The same in a library module.
mutate_library-import-missing() {
	edit "$1/compiler/src/Grizzle/Base/Bytes.idr" '0,/^import /s//import Grizzle.Kills.NoSuchModule\nimport /' NoSuchModule
}

# A test executable fails (OptTest exits 1 before any check).
mutate_test-fails() {
	edit "$1/compiler/test/plan/src/OptTest.idr" 's/^main = do$/main = do\n  exitFailure/' '  exitFailure'
}

# A whole phase deleted while its tests are still required.
mutate_test-phase-deleted() { rm -r "$1/compiler/test/plan"; }

# A test prints a failure and exits 0.
mutate_printed-failure-exit-0() {
	edit "$1/compiler/test/ir/src/LogicalTest.idr" 's/^  let failures = maskFailures/  let failures = [MkFailure "kills" "a check made to fail"] ++ maskFailures/;s/^      exitFailure$/      pure ()/' '"kills"'
}
# Its observer: the executable's exit status alone (a FAIL line under exit 0 is the hole).
expect_printed-failure-exit-0() { "$1/compiler/test/build/tools/grizzle-logical-test"; }

# The Idris API's counterpart schema no longer type-checks.
mutate_edsl-counterpart-broken() { printf '\nbroken : Nat\nbroken = "kills"\n' >> "$1/compiler/test/edsl/src/Counterpart/Qti.idr"; }

# An empty package cannot pass, even if Idris follows the imports of Main.
mutate_package-emptied() {
	edit "$1/compiler/grizzle.ipkg" '/^modules[ \t]*=/d;/^[ \t]*,/d' 'package grizzle' || return 1
	! grep -q '^modules' "$1/compiler/grizzle.ipkg"
}

# A production source outside the manifest cannot silently evade even a gate with no test importing it.
mutate_module-unlisted() {
	printf 'module Unlisted\n' > "$1/compiler/src/Unlisted.idr"
}

# An export has no git index. Even with the first build cached, changing a test source must change its key.
mutate_keys-degenerate() {
	rm -rf "$1/.git"
	"$1/compiler/test/build.sh" || return 1
	mutate_test-import-missing "$1"
}

# --- The compiler's claims -----------------------------------------------------------------------------------------

# Move a premise past its timing boundary: a statement-time goal is asked at the transaction's end, so a deferred
# declaration becomes its premise (Analysis.Cover's boundaryOfEnforcement; a Premise StatementEnd of a deferred declaration has no
# value, so this is the well-typed form of the break).
mutate_premise-timing-ignored() {
	edit "$1/compiler/src/Grizzle/Analysis/Cover.idr" \
		's/boundaryOfEnforcement (Immediate _) = StatementEnd/boundaryOfEnforcement (Immediate _) = TransactionEnd/' 'boundaryOfEnforcement (Immediate _) = TransactionEnd'
}

# Erase a lock the robustness planner adds: a counterflow link inside a dangerous cycle takes no lock
# (Analysis.Robust's serveLink).
mutate_lock-erase-plan() {
	edit "$1/compiler/src/Grizzle/Analysis/Robust.idr" 's/^  (s :: _) => addNeed (MkLockNeed l.linkTo.*$/  (s :: _) => ns/' '  (s :: _) => ns'
}

# Erase the locks a write function's lock statement takes (Lower.Locks' lockStatement): its keys are indexed by the
# robust plan, so the type should refuse this.
mutate_lock-erase-emit() {
	edit "$1/compiler/src/Grizzle/Lower/Locks.idr" \
		's/MkLockStatement keys ownEntries/MkLockStatement [] ownEntries/' 'MkLockStatement [] ownEntries'
}

# Erase the check: checkPlan sees no dangerous cycle in any component of the summary graph.
mutate_check-erase-plan() {
	edit "$1/compiler/src/Grizzle/Analysis/Cycles.idr" \
		's/filterMapLookup (dangerIn it) (numbered 0 it.comps)/filterMapLookup (dangerIn it) (numbered 0 [])/' 'filterMapLookup (dangerIn it) (numbered 0 [])'
}

# Change a bag weight: bag union keeps the left multiplicity (Oracle.Semantics' multPlus).
mutate_bag-weight() {
	edit "$1/compiler/test/oracle/src/Grizzle/Oracle/Semantics.idr" 's/^multPlus a b = MkMultiplicity (S (a.predecessor + b.predecessor))$/multPlus a b = a/' \
		'multPlus a b = a'
}

# Drop a join's mixed delta: both sides' terms read the other side old, so ΔA ⋈ ΔB is in no term
# (Analysis.Delta's product).
mutate_mixed-delta-dropped() {
	edit "$1/compiler/src/Grizzle/Analysis/Delta.idr" \
		's/^         (a.terms ++ map (withOld (changedOf a.positions)) b.terms)$/         (map (withOld (changedOf b.positions)) a.terms ++ map (withOld (changedOf a.positions)) b.terms)/' \
		'(map (withOld (changedOf b.positions)) a.terms'
}

# Refuse a let read inside an existence test: innerAtoms reads a test's let atom no longer as its fence (InnerLet), so a
# test whose inner side is itself a tested query over stated rows (plan-test's self-joined-test.desc, QTI's filterFacet
# matchAll) is refused ExistenceOverOtherTerm, as before the nested and fenced existence tests.
mutate_nested-let-test-refused() {
	edit "$1/compiler/src/Grizzle/Plan/Rel.idr" '/^innerAtoms (AtomsSnoc rest (AtomLet h ix)) =$/{N;d;}' 'innerAtoms (AtomsSnoc _ _) = Left (FormNotPlanned ExistenceOverOtherTerm)' || return 1
	! grep -qF 'innerAtoms (AtomsSnoc rest (AtomLet h ix))' "$1/compiler/src/Grizzle/Plan/Rel.idr"
}

# Refuse a bare chain of existence tests: planShape reads `B ▷ T` with no reader over it as a dependent join again, so an
# aggregation over an antijoin chain (plan-test's nested-antijoin-grouped.desc, qti-pie's pullRefusedCounts) is refused
# DependentJoinPlanned.
mutate_bare-chain-refused() {
	edit "$1/compiler/src/Grizzle/Plan/Rel.idr" '/^planShape inp base facts vs want q@(DJoin DAnti _ _ AntiOut _) = planChain/d' 'planShape inp base facts vs want q@(DJoin DSemi _ _ SemiOut _) = planChain' || return 1
	! grep -qF 'planShape inp base facts vs want q@(DJoin DAnti' "$1/compiler/src/Grizzle/Plan/Rel.idr"
}

# Reach every outer row from any join: paramsReachable admits a composite PostgreSQL reads unparameterized, so
# pullRefusedCounts (nested-antijoin-grouped.desc) goes bushy, PullTest inside a composite whose (store, source) seek
# PostgreSQL never parameterizes (it walks PullTest whole under every PullDone row).
mutate_composite-params-reached() {
	edit "$1/compiler/src/Grizzle/Plan/Node.idr" 's/^paramsReachable rg s p =$/paramsReachable rg s p = True\nparamsReachableUnused : JoinRegion {r} ip fv n -> (s : RelSet n) -> (p : RelSet n) -> Bool\nparamsReachableUnused rg s p =/' 'paramsReachable rg s p = True'
}

# Walk the first unreached atom whatever the inclusions say: wholeReads names the larger side of an inclusion over the
# smaller's key as the walk, so pullRefusedCounts (nested-antijoin-grouped.desc, its scan PullDone) is refused
# UndeclaredScan for Pull, walked over every pull not yet done.
mutate_walk-not-smallest() {
	edit "$1/compiler/src/Grizzle/Analysis/Index.idr" 's/^    walked un@(first :: _) = case filter/    walked un@(first :: _) = Found first\n    walkedUnused : List (AtomAt {r} q at) -> Lookup (AtomAt {r} q at)\n    walkedUnused [] = Missing\n    walkedUnused un@(first :: _) = case filter/' 'walked un@(first :: _) = Found first'
}

# Fence an existence test's whole inner side as before: buildFence never takes the tested form, so a region past
# joinProblemCap materializes each test's side, whose relations are keyed by the outer row and so have no access inside
# it (NoAccessInsideFence): qti-pie's currentRefusedCounts and currentPassCounts (plan-test's current-counts.desc) fail
# as an internal error.
mutate_tested-fence-materialized() {
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< a1bf98ddf84faa9291886a40a9ccc64af4766843
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" 's/^        Found (j, outer, p) => TestedForm j outer p$/        Found (j, outer, p) => probed [b]/' 'Found (j, outer, p) => probed [b]'
}

# Fence past the need: clusters merges along every edge whatever the width, so a region the tested sides alone bring
# within joinProblemCap also fences its walk's join (PullTest ⋈ Ran in qti-pie's currentPassCounts and
# currentRefusedCounts, plan-test's current-counts.desc) as a CTE of its own, one more pass over every row.
mutate_clusters-past-need() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" 's/^    narrow touch cs = if length cs <= cap then cs else mergeTouching cap touch cs$/    narrow touch cs = mergeTouching cap touch cs/' 'narrow touch cs = mergeTouching cap touch cs'
}

# A crossing bounds a fence: a cross edge (Plan.Rel's crossing of components no predicate connects) applies something,
# so it counts as a boundary edge, and an antijoin's whole inner side in a wide region of two components is materialized,
# its seeks by the outer side dropped (qti-pie's bnd2, plan-search-test's crossed components, GZ0920). The
# compile-fail test crossBounds elaborates once a cross edge has an Applies.
mutate_cross-bounds-fence() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" 's/^  AppliesLateral : Applies (LateralEdge j l rg)$/  AppliesLateral : Applies (LateralEdge j l rg)\n  AppliesCross : Applies (CrossEdge l rg)/;s/^appliesOf (CrossEdge _ _) = Missing$/appliesOf (CrossEdge _ _) = Found AppliesCross/' 'appliesOf (CrossEdge _ _) = Found AppliesCross'
}

# Build an ungrounded fence: buildFence lays a fence some relation of which its own accesses do not reach, so its
# region has no plan and DPhyp's frontier is empty (an internal error) where FenceUngrounded refuses it as a form not
# planned yet (plan-search-test's ungrounded fence).
mutate_fence-ungrounded-built() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" 's/^                IsTrue fits => case members (without (allRels k) (reached rels)) of$/                IsTrue fits => case the (List (Fin k)) [] of/' 'IsTrue fits => case the (List (Fin k)) [] of'
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< d3f89ad30aff38f96cc41623653597e894062233
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
}

# Collapse every size the work is counted in back to one N (Plan.Node.monomialOf): two fan-outs become one size, so the
# work orders plans it cannot (a course's classes against a standing's learners), and nested-query's gradeEnrollments
# and semijoin's filterIdentifiers leave their keyed plans for hash-joined walks.
mutate_degrees-collapsed() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Node.idr" 's/(if b.tables.num == 0 then \[\] else \[own\])/(if b.tables.num == 0 then [] else [ScanDegree 0 0 0 0])/' 'else [ScanDegree 0 0 0 0])'
}

# Prune by more work, not less: costDominates keeps the plan that visits more rows, so reject-probe-early probes PullDone
# after the fan-out again, once a test, not once a pull.
mutate_work-inverted() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" 's/^         SizeBelow => True$/         SizeBelow => False/; s/^         SizeAbove => False$/         SizeAbove => True/' '         SizeAbove => True'
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
}

# Admit a residual condition beside an own-row test's correlation: a conjunct that is no correlation is skipped, so a
# test of a filtered Ran (own-row-residual.desc) collapses as though its row always existed, and pullRefusedCounts reads
# Refusal alone where the filter could hold no row.
mutate_own-row-residual() {
	edit "$1/compiler/plan/src/Grizzle/Opt/Rules/Existence.idr" 's/^  (Found x, Found xs) => Found (x :: xs)$/  (Found x, Found xs) => Found (x :: xs)\n  (Missing, rest) => rest/' '  (Missing, rest) => rest'
}

# A column equated with itself stays: SelectTrue drops the literal true alone, so the equality a merge of two reads of
# one row leaves (SelfJoinCollapse's g__0."person" = g__0."person" in qti-pie's bnd2, plan-test's self-joined-pin.desc)
# and the fence's tag = tag (lower-qti's self-joined-test) reach the SQL.
mutate_self-equality-kept() {
	edit "$1/compiler/plan/src/Grizzle/Opt/Rules/Simplify.idr" 's/^  EqualityOf a b => exprEq a b && plain a$/  EqualityOf a b => False/' 'EqualityOf a b => False'
}

# Two reads of one row stay two: SelfJoinCollapse finds no pair, so qti-pie's bnd2 insert (plan-test's
# self-joined-pin.desc) reads the claim-pinned LamAccount once per bound query, and PostgreSQL's self-join elimination
# drops an alias the advice names.
mutate_pin-uncollapsed() {
	edit "$1/compiler/plan/src/Grizzle/Opt/Rules/Region.idr" 's/^       HasCandidate c => pairOf atoms (force c.later) (force c.earlier)$/       HasCandidate c => NoPair/' 'HasCandidate c => NoPair'
}

# Drop the founded-key proof of no leavers: an insert under a derived parent's antijoin asks the leavers' probe even at
# keys the call founds (Analysis.Catalogue's definedProbes, leaversNone), so lane PU's leavers case is refused GZ0090.
mutate_leavers-none-dropped() {
	edit "$1/compiler/analysis/src/Grizzle/Analysis/Catalogue.idr" 's/Inserts => not (kept q parent);/Inserts => True;/' 'Inserts => True;'
=======
>>>>>>> 23c689b85a99a86370b4580f64a13695fa03c203
=======
	edit "$1/compiler/src/Grizzle/Plan/Enumerate.idr" 's/^        Found (j, outer, p) => TestedForm j outer p$/        Found (j, outer, p) => probed [e]/' 'Found (j, outer, p) => probed [e]'
>>>>>>> 1d352205edeebcaf57a7bb43ebfeb96df7de88d9
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
}

# Collapse every size the work is counted in back to one N (Plan.Node.monomialOf): two fan-outs become one size, so the
# work orders plans it cannot (a course's classes against a standing's learners), and nested-query's gradeEnrollments
# and semijoin's filterIdentifiers leave their keyed plans for hash-joined walks.
mutate_degrees-collapsed() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Node.idr" 's/(if b.tables.num == 0 then \[\] else \[own\])/(if b.tables.num == 0 then [] else [ScanDegree 0 0 0 0])/' 'else [ScanDegree 0 0 0 0])'
}

# Prune by more work, not less: costDominates keeps the plan that visits more rows, so reject-probe-early probes PullDone
# after the fan-out again, once a test, not once a pull.
mutate_work-inverted() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" 's/^         SizeBelow => True$/         SizeBelow => False/; s/^         SizeAbove => False$/         SizeAbove => True/' '         SizeAbove => True'
}

# Admit a residual condition beside an own-row test's correlation: a conjunct that is no correlation is skipped, so a
# test of a filtered Ran (own-row-residual.desc) collapses as though its row always existed, and pullRefusedCounts reads
# Refusal alone where the filter could hold no row.
mutate_own-row-residual() {
	edit "$1/compiler/plan/src/Grizzle/Opt/Rules/Existence.idr" 's/^  (Found x, Found xs) => Found (x :: xs)$/  (Found x, Found xs) => Found (x :: xs)\n  (Missing, rest) => rest/' '  (Missing, rest) => rest'
}

# A column equated with itself stays: SelectTrue drops the literal true alone, so the equality a merge of two reads of
# one row leaves (SelfJoinCollapse's g__0."person" = g__0."person" in qti-pie's bnd2, plan-test's self-joined-pin.desc)
# and the fence's tag = tag (lower-qti's self-joined-test) reach the SQL.
mutate_self-equality-kept() {
	edit "$1/compiler/plan/src/Grizzle/Opt/Rules/Simplify.idr" 's/^  EqualityOf a b => exprEq a b && plain a$/  EqualityOf a b => False/' 'EqualityOf a b => False'
}

# Two reads of one row stay two: SelfJoinCollapse finds no pair, so qti-pie's bnd2 insert (plan-test's
# self-joined-pin.desc) reads the claim-pinned LamAccount once per bound query, and PostgreSQL's self-join elimination
# drops an alias the advice names.
mutate_pin-uncollapsed() {
	edit "$1/compiler/plan/src/Grizzle/Opt/Rules/Region.idr" 's/^       HasCandidate c => pairOf atoms (force c.later) (force c.earlier)$/       HasCandidate c => NoPair/' 'HasCandidate c => NoPair'
}

# Drop the founded-key proof of no leavers: an insert under a derived parent's antijoin asks the leavers' probe even at
# keys the call founds (Analysis.Catalogue's definedProbes, leaversNone), so lane PU's leavers case is refused GZ0090.
mutate_leavers-none-dropped() {
	edit "$1/compiler/analysis/src/Grizzle/Analysis/Catalogue.idr" 's/Inserts => not (kept q parent);/Inserts => True;/' 'Inserts => True;'
}

# Drop a keyed aggregation's pin on sight: splitPins drops a conjunct the test's own key binding does not imply (no proof
# that `implied` holds of it), so G could read groups the test never binds. Killed by the build: DropsPin takes that proof.
mutate_pin-dropped-unproven() {
	edit "$1/compiler/ir/src/Grizzle/Logical/KeyedGroups.idr" 's/^  _ | False = KeepsPin c (splitPins f cs)$/  _ | False = DropsPin c Refl (splitPins f cs)/' '_ | False = DropsPin c Refl (splitPins f cs)'
}

# Read a keyed side's aggregation whole: keyedSide restricts G by none of its keys' terms (its pins dropped, none
# restated), so spendOver's G aggregates every group of AttemptEnd ⋈ Requeue (a whole read of AttemptEnd: plan-test's
# keyed groups, lower-qti's keyed-groups refused).
mutate_groups-whole() {
	edit "$1/compiler/ir/src/Grizzle/Logical/KeyedGroups.idr" 's/(mkJoin inn'"'"' atoms'"'"' (sel'"'"' ++ pins) pB'"'"' sbB'"'"')/(mkJoin inn'"'"' atoms'"'"' sel'"'"' pB'"'"' sbB'"'"')/' '(mkJoin inn'"'"' atoms'"'"' sel'"'"' pB'"'"' sbB'"'"')'
}

# Admit an unordered input at a required merge: a merge join is viable over any mergeable key, its sides' delivered
# orders unread (Plan.Node's methodViable, which both the enumeration and validatePlan read).
mutate_merge-unordered() {
	edit "$1/compiler/src/Grizzle/Plan/Node.idr" 's/HasEquiKeys ks => inKeyOrderOf rg o i (relsOf o) e ks/HasEquiKeys ks => True/' 'HasEquiKeys ks => True'
}

# Erase an output column: every printed SELECT block drops its first select-list item (Sql.Print's core).
mutate_output-column-erased() {
	edit "$1/compiler/src/Grizzle/Sql/Print.idr" 's/distinct d <+> commaSep (items1 is)/distinct d <+> commaSep (drop 1 (items1 is))/' 'drop 1 (items1 is)'
}

# Feed invalid UTF-8 to the engine: the byte boundary's decoder accepts encoded surrogates (ED A0..BF ..)
# (Base.Bytes' utf8Decode, which Json.readCanonical runs first on every request).
mutate_utf8-surrogate() {
	edit "$1/compiler/src/Grizzle/Base/Bytes.idr" 's/if b0 == 0xED then 0x9F/if b0 == 0xED then 0xBF/' \
		'if b0 == 0xED then 0xBF'
}

# The same with overlong two-byte forms (C0 and C1 leads).
mutate_utf8-overlong() {
	edit "$1/compiler/src/Grizzle/Base/Bytes.idr" 's/else if b0 < 0xC2 then Utf8Invalid/else if b0 < 0xC0 then Utf8Invalid/' 'b0 < 0xC0 then Utf8Invalid'
}

# The same with four-byte leads past F4 (code points above U+10FFFF).
mutate_utf8-beyond-max() {
	edit "$1/compiler/src/Grizzle/Base/Bytes.idr" 's/else if b0 < 0xF5 then case rest of/else if b0 < 0xF8 then case rest of/' 'b0 < 0xF8 then case rest of'
}

# A test over a derived relation of values (den's PausedKind over KindUses) reads its literal rows inside the test:
# Plan.Rel's inner sides refuse a one-row list of values (ExistenceOverOtherTerm). Its observer: plan-test's
# derived-write contract (claimTasks, claimRoots).
mutate_values-inner-refused() {
	edit "$1/compiler/src/Grizzle/Plan/Rel.idr" 's/^innerAtoms (AtomsSnoc rest (AtomValues h rows)) =$/innerAtoms (AtomsSnoc rest (AtomValues h rows@(_ :: _ :: _))) =/' 'rows@(_ :: _ :: _)'
}

# A test whose inner atoms meet by no predicate (a one-row values list detached into literals between them) gets no
# cross edge inside its EXISTS: no plan joins its inner side (the planner failed a read). Its observers: plan-test's
# derived-write (freeRoots) and den-standing (SweepsDueScan) contracts.
mutate_inner-cross-dropped() {
	edit "$1/compiler/src/Grizzle/Plan/Rel.idr" 's/inner = innerCrosses found in Right/inner = the (List (Edge {r} (length ds))) [] in Right/' 'inner = the (List'
}

# A test reading no row of its binding over several relations (den's PausedRoot by its root parameter) is never planned
# as a statement of its own: planRel's closedSides finds no closed side, and the test is refused ExistenceOverOtherTerm.
# Its observer: plan-test's derived-write contract (claimLit, claimByRoot).
mutate_closed-side-unplanned() {
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225
<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	edit "$1/compiler/src/Grizzle/Plan/Rel.idr" 's/^closedSide (FacetUnion _ _ _ _) = False$/closedSide _ = False\nclosedSide (FacetUnion _ _ _ _) = False/' 'closedSide _ = False'
=======
=======
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^  closedSide (FacetUnion _ _ _ _) = False$/  closedSide _ = False\n  closedSide (FacetUnion _ _ _ _) = False/' '  closedSide _ = False'
}

# A closed union (a bound query's or a derived relation's rules, by the reader's parameters alone: QTI's putAdvanced
# tests, here heldRoots' Held and Spoken) is never a statement of its own: ownStatement takes no union, its test reaches
# innerSide's FacetUnion, and the read is refused ExistenceOverOtherTerm.
# Its observer: plan-test's derived-write contract (heldRoots), lower-qti's derived-write golden.
mutate_union-side-unplanned() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^  ownStatement (FacetUnion _ _ _ _) = True$/  ownStatement (FacetUnion _ _ _ _) = False/' '  ownStatement (FacetUnion _ _ _ _) = False'
}

# A closed test laid once per arm that tests it, not once per statement (heldRoots' Held, tested in two of its
# disjunction's arms): each shared test laid twice, so PostgreSQL plans a second copy under a renamed plan its advice
# never names. Its observer: plan-test's derived-write contract (heldRoots, claimLit, claimByRoot, spendNone: one shared
# CTE per closed test).
mutate_lay-per-arm() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^withShared ts pr = { entry.shared \$= (ts ++) } pr$/withShared ts pr = { entry.shared \$= ((ts ++ ts) ++) } pr/' 'withShared ts pr = { entry.shared $= ((ts ++ ts) ++) } pr'
}

# A test over an aggregating derived relation reading only its group keys (den's SweepsSpent by root and task) is read
# through its aggregate, never its rules' bodies (Check.Program's groupKeyed never taken): its closed side is a let of
# the group, no match region, and the test is refused ExistenceBeyondOneRegion.
# Its observer: plan-test's derived-write contract (spendNone), lower-qti's derived-write golden.
mutate_group-keys-ignored() {
	edit "$1/compiler/ir/src/Grizzle/Check/Program.idr" 's/^        (True, Found (hk, keyArms)) =>/        (False, Found (hk, keyArms)) =>/' '(False, Found (hk, keyArms))'
<<<<<<< 5a6e69918702f5ada0580180517f6afe895b0225
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7
}

# A fence exposes every relation of its cluster, an existence test's inner side among them (grizzle 9a61a3e6's
# buildFence, whose fence q__16 named g__14, bound only inside its NOT EXISTS: 42P01 at qti-pie's call). Plan.Project
# finds each exposed column among the relations the fence's FROM holds (its Scope), so the fence's select list
# refuses it as an internal error: lower-qti's fence-scope fails, never printing SQL PostgreSQL refuses.
mutate_fence-exposes-test-inner() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" '/^    shown rels = map snd (filter /{N;s/.*/    shown rels = toList rels/}' '    shown rels = toList rels'
}

# The same, with the scope of an antijoin's FROM holding its inner side too (scopeOf), so the typed column reference
# admits it: the backstop, Sql.Scope's walk of every planned statement (Project.statementOf), refuses g__14 named
# outside its NOT EXISTS (AliasOutOfScope), and lower-qti's fence-scope fails.
mutate_scope-holds-test-inner() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Enumerate.idr" '/^    shown rels = map snd (filter /{N;s/.*/    shown rels = toList rels/}' '    shown rels = toList rels'
	edit "$1/compiler/plan/src/Grizzle/Plan/Project.idr" 's/^scopeOf (Join _ ShapeAnti _ o _) = scopeOf o$/scopeOf (Join _ ShapeAnti _ o i) = scopeOf o ++ scopeOf i/' 'scopeOf (Join _ ShapeAnti _ o i) = scopeOf o ++ scopeOf i'
}

# A let that is no tested binding read by its body alone (a set around a tested binding: den's SweepsSpendAttempt arm,
# den's goldens) read as one, so its region meets the let and refuses it (planShape's LetBindingPlanned). Its observer:
# den-request (every den golden at SweepsSpendAttempt).
mutate_fenced-let-inlined() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^letForm _ _ = FencedLet$/letForm _ _ = InlinedLet/' 'letForm _ _ = InlinedLet'
=======
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^  closedSide (FacetUnion _ _ _ _) = False$/  closedSide _ = False\n  closedSide (FacetUnion _ _ _ _) = False/' '  closedSide _ = False'
}

# A closed union (a bound query's or a derived relation's rules, by the reader's parameters alone: QTI's putAdvanced
# tests, here heldRoots' Held and Spoken) is never a statement of its own: ownStatement takes no union, its test reaches
# innerSide's FacetUnion, and the read is refused ExistenceOverOtherTerm.
# Its observer: plan-test's derived-write contract (heldRoots), lower-qti's derived-write golden.
mutate_union-side-unplanned() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^  ownStatement (FacetUnion _ _ _ _) = True$/  ownStatement (FacetUnion _ _ _ _) = False/' '  ownStatement (FacetUnion _ _ _ _) = False'
}

# A test over an aggregating derived relation reading only its group keys (den's SweepsSpent by root and task) is read
# through its aggregate, never its rules' bodies (Check.Program's groupKeyed never taken): its closed side is a let of
# the group, no match region, and the test is refused ExistenceBeyondOneRegion.
# Its observer: plan-test's derived-write contract (spendNone), lower-qti's derived-write golden.
mutate_group-keys-ignored() {
	edit "$1/compiler/ir/src/Grizzle/Check/Program.idr" 's/^        (True, Found (hk, keyArms)) =>/        (False, Found (hk, keyArms)) =>/' '(False, Found (hk, keyArms))'
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
}

# A lateral statement fence's correlation row read as nothing: rowRead answers no column of its row 0, so the
# correlated set reads no column of the row it runs under (a correlated shaped atom, Check.Program's stepChain). Its
# observer: lower-qti's greatest-correlated case (advanced, greatest bound by its own Version atom), refused as an
# internal error where it printed `JOIN LATERAL (... WHERE g_0.identifier = g_1.identifier ...)`.
mutate_lateral-row-unread() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Project.idr" 's/^    col Z p = case indexList p cols of$/    col Z p = case the (Lookup (SqlExpr ar NotNull)) Missing of/' 'case the (Lookup (SqlExpr ar NotNull)) Missing of'
}

# A let that is no tested binding read by its body alone (a set around a tested binding: den's SweepsSpendAttempt arm,
# den's goldens) read as one, so its region meets the let and refuses it (planShape's LetBindingPlanned). Its observer:
# den-request (every den golden at SweepsSpendAttempt).
mutate_fenced-let-inlined() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^letForm _ _ = FencedLet$/letForm _ _ = InlinedLet/' 'letForm _ _ = InlinedLet'
}

# A lateral statement fence's correlation row read as nothing: rowRead answers no column of its row 0, so the
# correlated set reads no column of the row it runs under (a correlated shaped atom, Check.Program's stepChain). Its
# observer: lower-qti's greatest-correlated case (advanced, greatest bound by its own Version atom), refused as an
# internal error where it printed `JOIN LATERAL (... WHERE g_0.identifier = g_1.identifier ...)`.
mutate_lateral-row-unread() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Project.idr" 's/^    col Z p = case indexList p cols of$/    col Z p = case the (Lookup (SqlExpr ar NotNull)) Missing of/' 'case the (Lookup (SqlExpr ar NotNull)) Missing of'
}

# A let that is no tested binding read by its body alone (a set around a tested binding: den's SweepsSpendAttempt arm,
# den's goldens) read as one, so its region meets the let and refuses it (planShape's LetBindingPlanned). Its observer:
# den-request (every den golden at SweepsSpendAttempt).
mutate_fenced-let-inlined() {
	edit "$1/compiler/plan/src/Grizzle/Plan/Rel.idr" 's/^letForm _ _ = FencedLet$/letForm _ _ = InlinedLet/' 'letForm _ _ = InlinedLet'
=======
>>>>>>> ccb3a15d760e7a3702d4a6829cab18e452a57f68
}

# --- Running -------------------------------------------------------------------------------------------------------

# observers <root>: each independent observer of the copy, one line `<name> green|red`, its output in <root>.observers
# and its signature in <root>.sig/<name>.
observers() {
	local root=$1 phase mode exe out status
	: > "$root.observers"
	mkdir -p "$root.sig"
	while read -r phase mode exe _; do
		[ "$mode" = run ] || continue
		status=0
		out=$(cd "$root/compiler/test/$phase" && timeout 600 "../build/tools/$exe" < /dev/null 2>&1) || status=$?
		verdict "$exe" "$status" "$out" "$root"
	done < <(sed 's/#.*//' "$root/compiler/test/tests.list")
	status=0
	out=$(timeout 1200 "$root/compiler/test/core/run.sh" 2>&1) || status=$?
	verdict core-acceptance "$status" "$out" "$root"
}

# verdict <name> <status> <output> <root>: red when the status is non-zero or a line starts FAIL. Its signature is the
# set of what it reported: `exit non-zero` when it did, and each FAIL line with its digits read as # (a measured
# number is no new failure). A control is detected by an observer whose signature under it holds a line the baseline's
# does not, so an observer already red at the baseline (a budget over its bound) still detects a new failure.
verdict() {
	{
		echo "=== $1 exit $2"
		grep '^FAIL' <<< "$3" | head -n 40 || true
		echo "$3" | tail -n 20
	} >> "$4.observers"
	{
		[ "$2" = 0 ] || echo "exit non-zero"
		grep '^FAIL' <<< "$3" | sed 's/[0-9][0-9]*/#/g' || true
	} | sort -u > "$4.sig/$1"
	if [ "$2" != 0 ] || grep -q '^FAIL' <<< "$3"; then echo "$1 red"; else echo "$1 green"; fi
}

# The gate compares generated TypeScript against the committed files beside the compiler.
copy() {
	local dir
	dir=$(mktemp -d "$scratch/$1.XXXXXX")
	(cd "$compiler/.." && git ls-files -co --exclude-standard -z compiler packages/schema/src/{desc,shape}.ts \
		scripts/codemod/physical-names.ts | tar --null --ignore-failed-read -T - -cf - 2> /dev/null) | tar -xf - -C "$dir"
	git -C "$dir" init -q
	cp "$compiler/../.gitignore" "$dir/.gitignore" 2> /dev/null || true
	echo "$dir"
}

# run <control>: the control's verdict line; 1 when it survives the gate. The baseline keeps its observers'
# signatures in $scratch/baseline.sig, which each control's are read against.
run() {
	local name=$1 dir log status observed o detected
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
		if [ "$name" = baseline ]; then
			echo "baseline gate failed (build.sh exit $status), log $log" >&2
			return 1
		fi
		echo "$name KILLED by the gate (build.sh exit $status: $(grep -v -e '^Installing' -e '^ *[0-9]* |' -e '^ *\^' -e '^$' "$log" | tail -n 1 | cut -c1-140)), log $log"
		return 0
	fi
	observed=$(observers "$dir")
	cat "$dir.observers" >> "$log"
	rm -f "$dir.observers"
	if [ "$name" = baseline ]; then
		rm -rf "$scratch/baseline.sig"
		mv "$dir.sig" "$scratch/baseline.sig"
		rm -rf "$dir"
		echo "baseline gate passes; observers red without any break: $(awk '$2 == "red" {printf "%s ", $1}' <<< "$observed")(green: $(awk '$2 == "green" {printf "%s ", $1}' <<< "$observed")), log $log"
		return 0
	fi
	detected=
	for o in $(awk '{print $1}' <<< "$observed"); do
		if [ -n "$(comm -13 "$scratch/baseline.sig/$o" "$dir.sig/$o" 2> /dev/null || cat "$dir.sig/$o")" ]; then
			detected="$detected$o "
		fi
	done
	rm -rf "$dir.sig"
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
run baseline
# The controls run one after another: a census is read once, never waited on, so it takes no more of the machine than
# one gate does.
survived=0
for name in "${selected[@]}"; do
	run "$name" > "$scratch/$name.verdict" || survived=1
	cat "$scratch/$name.verdict"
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
