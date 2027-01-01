||| Predicate pushdown through GroupBy and Let bindings, and correlation of join-bound unbound Lets.
|||
||| When an outer query, update program, or antijoin joins an aggregating derived relation or query (inlined as a `Let`
||| binding a `GroupBy` or a `Let`/`FacetUnion` tree containing one) and binds a prefix of its grouping keys, pushing
||| those predicates into the `GroupBy` input (and through enclosing `Let`s and `FacetUnion` arms) lets every inner table
||| scan probe an index prefix rather than scanning whole.
|||
||| Soundness invariants (checked by construction, never silently bypassed):
||| - **Non-empty grouping keys (`G /= ∅`)**: ungrouped `GROUP BY ()` produces 1 row even on empty input, so predicates
|||   never push into an ungrouped `GroupBy`.
||| - **Grouping columns only**: `substGroupKeys` substitutes row-0 columns exclusively via `GroupKey` entries and returns
|||   `Missing` on every `GroupAgg` column, making pushing an aggregate predicate unrepresentable.
||| - **PostgreSQL `GROUP BY` equality congruence**: non-value-identity row-0 columns (such as `numeric`, `float8`, or
|||   refinements over them) push only when used as direct operands of B-tree-congruent comparisons (`FnCompare`) or `EIn`,
|||   never under non-congruent functions; every pushed predicate must be total (`exprGrade == Total`).
||| - **Universal Let usage**: a predicate pushes from a `Let`'s body into its bound relation only when every occurrence
|||   of `AtomLet 0` in the body guarantees that predicate (and no `Fix` arm reads the let).
||| - **Strict scan reduction**: a `Let` is rewritten or correlated into a lateral `DJoin DInner` only when its bound
|||   relation has an unbound table scan (`Analysis.Index.wholeReads`) and the pushed/correlated binding strictly lowers
|||   its unbound table scan count (and for lateral correlation, the bound relation is total under `relGradeIn`). Genuinely
|||   unbound reads stay untouched and still fail `GZ0307`.
module Grizzle.Opt.GroupPush

import Data.List
import Data.List1
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Opt.Rewrite

%default total

--------------------------------------------------------------------------------------------------------------------
-- Result & unbound-scan measure

||| Whether predicate pushdown / lateral correlation rewrote any subterm.
public export
data PushResult : {0 r : Roster} -> (0 renv, cenv : List (Heading r)) -> (0 h : Heading r) -> Type where
  Unchanged : PushResult {r} renv cenv h
  Pushed    : Rel {r} renv cenv h -> PushResult {r} renv cenv h

isTotalGrade : RaiseGrade -> Bool
isTotalGrade Total = True
isTotalGrade MayRaise = False

-- Fast structural check: whether a Rel tree contains any base-table (`AtomRel`) atom. If not, `wholeReads` is
-- guaranteed empty for every region, avoiding `decompose` completely.
mutual
  atomsHasTable : Atoms {r} renv cenv out -> Bool
  atomsHasTable AtomsNil = False
  atomsHasTable (AtomsSnoc rest (AtomRel _)) = True
  atomsHasTable (AtomsSnoc rest _) = atomsHasTable rest
  atomsHasTable (AtomsBuiltin rest _ _) = atomsHasTable rest

  relHasTable : Rel {r} renv cenv h -> Bool
  relHasTable (Join _ atoms _ _ _ _) = atomsHasTable atoms
  relHasTable (GroupBy _ input _ _) = relHasTable input
  relHasTable (OrderLimit input _ _) = relHasTable input
  relHasTable (FacetUnion a b rest _) = relHasTable a || relHasTable b || relsHasTable rest
  relHasTable (Fix base arm _) = relHasTable base || relHasTable arm
  relHasTable (Let bound body _) = relHasTable bound || relHasTable body
  relHasTable (DJoin _ left right _ _) = relHasTable left || relHasTable right

  relsHasTable : List (Rel {r} renv cenv h) -> Bool
  relsHasTable [] = False
  relsHasTable (a :: as) = relHasTable a || relsHasTable as

||| Total count of unbound table scans across every consistent region of `q`, using the same `Analysis.Index.wholeReads`
||| authority that drives `GZ0307`.
export
unboundTableCount : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
                 -> Dependencies -> Rel {r} renv cenv h -> Nat
unboundTableCount deps q =
  if not (relHasTable q) then 0
  else case decompose q of
    Done rs => sum (map entryCount rs.regions)
    _ => 0
  where
    entryCount : RegionEntry (whole q) -> Nat
    entryCount e = case e.closure of
      Consistent f => length (wholeReads deps f)
      EmptyRegion _ => 0

-- Positions of atoms in a single-region Join that are unreached by any keyed probe (`wholeReads`).
unreachedAtoms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
              -> Dependencies -> Rel {r} renv cenv h -> List Nat
unreachedAtoms deps q =
  if not (relHasTable q) then Prelude.Nil
  else case decompose q of
    Done rs => case rs.regions of
      [e] => case e.closure of
        Consistent f => map (fromInteger . cast . fst) (wholeReads deps f)
        EmptyRegion _ => Prelude.Nil
      _ => Prelude.Nil
    _ => Prelude.Nil

||| Whether an outer `Let` or `DJoin` correlation row carries a dynamic pin (`RowDyn`), is constant-keyed (`RowConst`),
||| or is unpinned (`RowUnpinned`) — mirroring `Plan.Node.PinLevel`.
public export
data RowPinStatus = RowUnpinned | RowConst | RowDyn

||| Whether a relation expression carries at least one dynamic pin (`RelHasDynPin`) or is constant-only (`RelNoDynPin`).
public export
data DynPinState = RelHasDynPin | RelNoDynPin

||| Result of analyzing unpinned base tables inside a logical `Rel` during `GroupPush` optimization.
public export
record UnpinnedSummary where
  constructor MkUnpinnedSummary
  unpinnedTables : List QualName
  dynPin : DynPinState

||| Whether `correlateJoin` / `correlateDirect` is running as general unbound/unpinned correlation or as the
||| delta-union correlation pass over `FacetUnion` arms joined only to `AtomRows`/`AtomValues`.
data CorrelationKind = GeneralCorrelation | DeltaUnionCorrelation

||| Whether a `GroupPush` step rewrote the subterm (`RewroteRel`) or kept the original (`KeptOriginal`).
data PushChange = KeptOriginal | RewroteRel

changeFlag : PushChange -> Bool
changeFlag KeptOriginal = False
changeFlag RewroteRel = True

pushChangeOf : Bool -> PushChange
pushChangeOf False = KeptOriginal
pushChangeOf True = RewroteRel

||| Whether `pushGroupBindings` runs for a non-judge read (`ReadPush`, preserving `main`'s delta-union correlation
||| while requiring strict unbound-scan improvement for general lateral correlation so constant-filtered bounds are
||| never evaluated once per outer table row) or for a delta-bearing write / write judge (`DeltaPush`, pushing and
||| correlating constant-filtered bounds as well).
public export
data PushMode = ReadPush | DeltaPush

combineDynState : DynPinState -> DynPinState -> DynPinState
combineDynState RelHasDynPin RelHasDynPin = RelHasDynPin
combineDynState _ _ = RelNoDynPin

eitherDynState : DynPinState -> DynPinState -> DynPinState
eitherDynState RelHasDynPin _ = RelHasDynPin
eitherDynState _ RelHasDynPin = RelHasDynPin
eitherDynState RelNoDynPin RelNoDynPin = RelNoDynPin

rowPinOfSummary : UnpinnedSummary -> RowPinStatus
rowPinOfSummary s = case (s.unpinnedTables, s.dynPin) of
  ([], RelHasDynPin) => RowDyn
  ([], RelNoDynPin) => RowConst
  (_ :: _, _) => RowUnpinned

-- Whether outer correlation row `k` is pinned: newly introduced `DJoin` frames carry their left-side pin status in
-- `cp`, while pre-existing correlation rows from the caller's `cenv` are pinned.
isCenvRowPinned : List RowPinStatus -> Nat -> RowPinStatus
isCenvRowPinned [] _ = RowDyn
isCenvRowPinned (p :: _) Z = p
isCenvRowPinned (_ :: ps) (S k) = isCenvRowPinned ps k

-- Whether an expression over `cenv` carries a dynamic pin (parameter, claim, or `RowDyn` outer correlation row),
-- as opposed to a bare literal constant, constant-keyed outer row, or transaction timestamp (`now()`).
mutual
  exprHasDynPin : List RowPinStatus -> Expr {r} cenv tp -> DynPinState
  exprHasDynPin cp (ECol rw _) = case isCenvRowPinned cp (rowPos rw) of
    RowDyn => RelHasDynPin
    RowConst => RelNoDynPin
    RowUnpinned => RelNoDynPin
  exprHasDynPin _ (EParam _ _) = RelHasDynPin
  exprHasDynPin _ (EClaim _) = RelHasDynPin
  exprHasDynPin _ ETransactionTime = RelNoDynPin
  exprHasDynPin _ (ELit _ _) = RelNoDynPin
  exprHasDynPin cp (EStamp _ _ as) = argsHasDynPin cp as
  exprHasDynPin cp (EApply _ as) = argsHasDynPin cp as
  exprHasDynPin cp (ECall _ _ as) = namedHasDynPin cp as
  exprHasDynPin cp (EAnd x y ys) = eitherDynState (exprHasDynPin cp x) (eitherDynState (exprHasDynPin cp y) (listHasDynPin cp ys))
  exprHasDynPin cp (EOr x y ys) = eitherDynState (exprHasDynPin cp x) (eitherDynState (exprHasDynPin cp y) (listHasDynPin cp ys))
  exprHasDynPin cp (ENot x) = exprHasDynPin cp x
  exprHasDynPin cp (ECond c a b) = eitherDynState (exprHasDynPin cp c) (eitherDynState (exprHasDynPin cp a) (exprHasDynPin cp b))
  exprHasDynPin cp (EIn x _ _) = exprHasDynPin cp x
  exprHasDynPin cp (ESumTag _ x) = exprHasDynPin cp x
  exprHasDynPin cp (ESumField x _ _ _) = exprHasDynPin cp x
  exprHasDynPin cp (ESumMake _ _ as) = namedHasDynPin cp as
  exprHasDynPin cp (ECases x a as) = eitherDynState (exprHasDynPin cp x) (eitherDynState (armHasDynPin cp a) (armsHasDynPin cp as))

  argsHasDynPin : List RowPinStatus -> Args {r} cenv ts -> DynPinState
  argsHasDynPin _ ArgNil = RelNoDynPin
  argsHasDynPin cp (ArgCons x xs) = eitherDynState (exprHasDynPin cp x) (argsHasDynPin cp xs)

  namedHasDynPin : List RowPinStatus -> NamedArgs {r} cenv -> DynPinState
  namedHasDynPin _ NamedNil = RelNoDynPin
  namedHasDynPin cp (NamedCons _ _ x xs) = eitherDynState (exprHasDynPin cp x) (namedHasDynPin cp xs)

  listHasDynPin : List RowPinStatus -> List (Expr {r} cenv tp) -> DynPinState
  listHasDynPin _ [] = RelNoDynPin
  listHasDynPin cp (x :: xs) = eitherDynState (exprHasDynPin cp x) (listHasDynPin cp xs)

  armHasDynPin : List RowPinStatus -> CaseArm {r} cenv tp -> DynPinState
  armHasDynPin cp (MkCaseArm _ x) = exprHasDynPin cp x

  armsHasDynPin : List RowPinStatus -> List (CaseArm {r} cenv tp) -> DynPinState
  armsHasDynPin _ [] = RelNoDynPin
  armsHasDynPin cp (a :: as) = eitherDynState (armHasDynPin cp a) (armsHasDynPin cp as)

projHasDynPin : List RowPinStatus -> Proj {r} cenv fs -> DynPinState
projHasDynPin _ ProjNil = RelNoDynPin
projHasDynPin cp (ProjCons e rest) = eitherDynState (exprHasDynPin cp e) (projHasDynPin cp rest)

-- Find base tables (`AtomRel`) in `q` that are neither constant-key-bound (O(1)) nor reachable via equality/range
-- join chains from a dynamic pin (`AtomRows`, a dynamically-pinned `AtomLet`, `EParam`, `EClaim`, or a dynamically-
-- pinned outer correlation row in `cenv` — never `<>`, `OR`, or bare `now()`), paired with whether `q` itself carries
-- a dynamic pin (as opposed to being constant-only).
mutual
  unpinnedTablesIn : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
                  -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv h -> UnpinnedSummary
  unpinnedTablesIn lp cp (Join _ atoms sel proj _ _) = joinUnpinned lp cp atoms sel proj
  unpinnedTablesIn lp cp (GroupBy _ input _ _) = unpinnedTablesIn lp cp input
  unpinnedTablesIn lp cp (OrderLimit input _ _) = unpinnedTablesIn lp cp input
  unpinnedTablesIn lp cp (FacetUnion a b rest _) =
    let sa = unpinnedTablesIn lp cp a
        sb = unpinnedTablesIn lp cp b
        sr = unpinnedArms lp cp rest in
    MkUnpinnedSummary (sa.unpinnedTables ++ sb.unpinnedTables ++ sr.unpinnedTables)
                      (combineDynState sa.dynPin (combineDynState sb.dynPin sr.dynPin))
  unpinnedTablesIn lp cp (Fix base arm _) =
    let sb = unpinnedTablesIn lp cp base
        sa = unpinnedTablesIn (rowPinOfSummary sb :: lp) cp arm in
    MkUnpinnedSummary (sb.unpinnedTables ++ sa.unpinnedTables) (combineDynState sb.dynPin sa.dynPin)
  unpinnedTablesIn lp cp (Let bound body _) =
    let sb = unpinnedTablesIn lp cp bound
        sy = unpinnedTablesIn (rowPinOfSummary sb :: lp) cp body in
    MkUnpinnedSummary (sb.unpinnedTables ++ sy.unpinnedTables) sy.dynPin
  unpinnedTablesIn lp cp (DJoin k left right _ _) =
    let sl = unpinnedTablesIn lp cp left
        sr = unpinnedTablesIn lp (rowPinOfSummary sl :: cp) right
        outDyn = case k of
          DInner => eitherDynState sl.dynPin sr.dynPin
          DSemi => sl.dynPin
          DAnti => sl.dynPin
          DMark => sl.dynPin in
    MkUnpinnedSummary (sl.unpinnedTables ++ sr.unpinnedTables) outDyn

  unpinnedArms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
              -> List RowPinStatus -> List RowPinStatus -> List (Rel {r} renv cenv h) -> UnpinnedSummary
  unpinnedArms _ _ [] = MkUnpinnedSummary Prelude.Nil RelHasDynPin
  unpinnedArms lp cp (a :: as) =
    let sa = unpinnedTablesIn lp cp a
        ss = unpinnedArms lp cp as in
    MkUnpinnedSummary (sa.unpinnedTables ++ ss.unpinnedTables) (combineDynState sa.dynPin ss.dynPin)

  joinUnpinned : {0 r : Roster} -> {0 renv, cenv, out : List (Heading r)} -> {0 fs : List (Attribute r)}
              -> List RowPinStatus -> List RowPinStatus -> Atoms {r} renv cenv out -> List (Expr {r} out TyBool)
              -> Proj {r} out fs -> UnpinnedSummary
  joinUnpinned lp cp atoms sel proj =
    let n = atomsCount atoms
        th = atomsThin atoms
        flat = concatMap conjuncts sel
        fixedCols = concatMap (fixedSlots n th cp) flat
        dynRows = concatMap (dynPinnedRows n th cp) flat
        edges = concatMap (rowEdges n) flat
        eqPairs = concatMap (eqColPairs n) flat
        builtinDeps = collectBuiltinDeps 0 atoms
        baseSeedRows = collectSeedRows 0 lp atoms
        seeds = baseSeedRows ++ dynRows
        pinned = closeRows n seeds edges builtinDeps
        constKeyed = closeConstKeyed n lp fixedCols eqPairs atoms
        unp = collectUnpinnedTables 0 pinned constKeyed atoms
        isDyn = case atoms of
                  AtomsNil => projHasDynPin cp proj
                  _ => if isNil seeds then RelNoDynPin else RelHasDynPin in
    MkUnpinnedSummary unp isDyn
    where
      soleSlot : {0 ts : List (ScalarTy r)} -> Nat -> Args {r} out ts -> Lookup (Nat, Nat)
      soleSlot n (ArgCons (ECol rw cl) ArgNil) = if rowPos rw < n then Found (rowPos rw, colPos cl) else Missing
      soleSlot _ _ = Missing

      slotRow : Nat -> Expr {r} out tp -> Lookup (Nat, Nat)
      slotRow n (ECol rw cl) = if rowPos rw < n then Found (rowPos rw, colPos cl) else Missing
      slotRow n (EApply (FnAtBase _ _ _) as) = soleSlot n as
      slotRow n (EApply (FnAsRefinement _ _) as) = soleSlot n as
      slotRow _ _ = Missing

      -- Whether every outer `cenv` row referenced by `e` is pinned (`RowConst` or `RowDyn`, never `RowUnpinned`).
      cenvAllBound : List RowPinStatus -> Expr {r} cenv tp -> Bool
      cenvAllBound cp0 e =
        let m = exprMask e in
        go 0 cp0 m
        where
          go : Nat -> List RowPinStatus -> ThinMask -> Bool
          go _ [] _ = True
          go idx (st :: rest) m =
            let ok = if maskHas m idx
                       then case st of
                         RowUnpinned => False
                         RowConst => True
                         RowDyn => True
                       else True in
            if ok then go (S idx) rest m else False

      fixedSlotsArgs : Nat -> Thin {r} cenv out -> List RowPinStatus -> Args {r} out ts -> List (Nat, Nat)
      fixedSlotsArgs n th cp0 (ArgCons a (ArgCons b ArgNil)) =
        (case (slotRow n a, strengthenExpr (Thinned th) b) of
           (Found sl, Strong b') => if cenvAllBound cp0 b' then [sl] else Prelude.Nil
           _ => Prelude.Nil)
        ++ (case (slotRow n b, strengthenExpr (Thinned th) a) of
              (Found sl, Strong a') => if cenvAllBound cp0 a' then [sl] else Prelude.Nil
              _ => Prelude.Nil)
      fixedSlotsArgs _ _ _ _ = Prelude.Nil

      fixedSlots : Nat -> Thin {r} cenv out -> List RowPinStatus -> Expr {r} out TyBool -> List (Nat, Nat)
      fixedSlots n th cp0 (EApply (FnCompare CmpEq _) as) = fixedSlotsArgs n th cp0 as
      fixedSlots _ _ _ _ = Prelude.Nil

      dynPinnedArgs : Nat -> Thin {r} cenv out -> List RowPinStatus -> Args {r} out ts -> List Nat
      dynPinnedArgs n th cp0 (ArgCons a (ArgCons b ArgNil)) =
        (case (slotRow n a, strengthenExpr (Thinned th) b) of
           (Found (rw, _), Strong b') => case exprHasDynPin cp0 b' of { RelHasDynPin => [rw]; RelNoDynPin => Prelude.Nil }
           _ => Prelude.Nil)
        ++ (case (slotRow n b, strengthenExpr (Thinned th) a) of
              (Found (rw, _), Strong a') => case exprHasDynPin cp0 a' of { RelHasDynPin => [rw]; RelNoDynPin => Prelude.Nil }
              _ => Prelude.Nil)
      dynPinnedArgs _ _ _ _ = Prelude.Nil

      dynTrigramArgs : {0 ts : List (ScalarTy r)} -> Nat -> Thin {r} cenv out -> List RowPinStatus -> Args {r} out ts -> List Nat
      dynTrigramArgs n th cp0 (ArgCons subj (ArgCons needle ArgNil)) =
        case trigramNeedlePin needle of
          TrigramNeedlePinned => case (slotRow n subj, strengthenExpr (Thinned th) needle) of
            (Found (rw, _), Strong needle') => case exprHasDynPin cp0 needle' of { RelHasDynPin => [rw]; RelNoDynPin => Prelude.Nil }
            _ => Prelude.Nil
          TrigramNeedleUnproven => Prelude.Nil
      dynTrigramArgs _ _ _ _ = Prelude.Nil

      dynPinnedRows : Nat -> Thin {r} cenv out -> List RowPinStatus -> Expr {r} out TyBool -> List Nat
      dynPinnedRows n th cp0 (EApply (FnCompare CmpEq _) as) = dynPinnedArgs n th cp0 as
      dynPinnedRows n th cp0 (EApply (FnText Contains) as) = dynTrigramArgs n th cp0 as
      dynPinnedRows _ _ _ _ = Prelude.Nil

      rowEdges : Nat -> Expr {r} out TyBool -> List (Nat, Nat)
      rowEdges n c = case equalityRead c of
        EqualityOf a b => case (slotRow n a, slotRow n b) of
          (Found (r1, _), Found (r2, _)) => if r1 /= r2 then [(r1, r2), (r2, r1)] else Prelude.Nil
          _ => Prelude.Nil
        NotAnEquality => Prelude.Nil

      eqColPairs : Nat -> Expr {r} out TyBool -> List ((Nat, Nat), (Nat, Nat))
      eqColPairs n c = case equalityRead c of
        EqualityOf a b => case (slotRow n a, slotRow n b) of
          (Found s1, Found s2) => if fst s1 /= fst s2 then [(s1, s2), (s2, s1)] else Prelude.Nil
          _ => Prelude.Nil
        NotAnEquality => Prelude.Nil

      keyBoundAt : Nat -> List (Nat, Nat) -> NonEmpty (NonEmpty Nat) -> Bool
      keyBoundAt pos fcs ks =
        any (\k => all (\c => any (\(rw, cl) => rw == pos && cl == c) fcs) (neToList k)) (neToList ks)

      collectSeedRows : Nat -> List RowPinStatus -> Atoms {r} renv cenv mid -> List Nat
      collectSeedRows _ _ AtomsNil = Prelude.Nil
      collectSeedRows pos lp0 (AtomsSnoc rest a) =
        let more = collectSeedRows (S pos) lp0 rest in
        case a of
          AtomRows _ _ => pos :: more
          AtomLet _ ix => case indexList (letPos ix) lp0 of
            Found RowDyn => pos :: more
            _ => more
          _ => more
      collectSeedRows pos lp0 (AtomsBuiltin rest _ _) = collectSeedRows (S pos) lp0 rest

      constValRows : Nat -> List RowPinStatus -> Atoms {r} renv cenv mid -> List Nat
      constValRows _ _ AtomsNil = Prelude.Nil
      constValRows pos lp0 (AtomsSnoc rest (AtomValues _ _)) = pos :: constValRows (S pos) lp0 rest
      constValRows pos lp0 (AtomsSnoc rest (AtomLet _ ix)) =
        let more = constValRows (S pos) lp0 rest in
        case indexList (letPos ix) lp0 of
          Found RowConst => pos :: more
          _ => more
      constValRows pos lp0 (AtomsSnoc rest _) = constValRows (S pos) lp0 rest
      constValRows pos lp0 (AtomsBuiltin rest _ _) = constValRows (S pos) lp0 rest

      closeConstKeyed : Nat -> List RowPinStatus -> List (Nat, Nat) -> List ((Nat, Nat), (Nat, Nat)) -> Atoms {r} renv cenv out -> List Nat
      closeConstKeyed n lp0 fcs eqs ats = go n (constValRows 0 lp0 ats)
        where
          boundNow : List Nat -> List (Nat, Nat)
          boundNow cur = fcs ++ concatMap (\((r1, c1), (r2, _)) => if elem r2 cur then [(r1, c1)] else Prelude.Nil) eqs

          step : List Nat -> Nat -> Atoms {r} renv cenv mid -> List Nat
          step _ _ AtomsNil = Prelude.Nil
          step cur pos (AtomsSnoc rest (AtomRel ref)) =
            let more = step cur (S pos) rest in
            if elem pos cur then more
            else if keyBoundAt pos (boundNow cur) (relRefKeys ref) then pos :: more else more
          step cur pos (AtomsSnoc rest _) = step cur (S pos) rest
          step cur pos (AtomsBuiltin rest _ _) = step cur (S pos) rest

          go : Nat -> List Nat -> List Nat
          go Z cur = cur
          go (S f) cur = case step cur 0 ats of
            [] => cur
            added => go f (added ++ cur)

      collectBuiltinDeps : Nat -> Atoms {r} renv cenv mid -> List (Nat, Nat)
      collectBuiltinDeps _ AtomsNil = Prelude.Nil
      collectBuiltinDeps pos (AtomsSnoc rest _) = collectBuiltinDeps (S pos) rest
      collectBuiltinDeps pos (AtomsBuiltin rest b _) =
        let deps = map (\j => (pos, S pos + j)) (filter (maskHas (builtinMask b)) (natsBelow (atomsCount rest))) in
        deps ++ collectBuiltinDeps (S pos) rest
        where
          natsBelow : Nat -> List Nat
          natsBelow Z = Prelude.Nil
          natsBelow (S k) = k :: natsBelow k

      closeRows : Nat -> List Nat -> List (Nat, Nat) -> List (Nat, Nat) -> List Nat
      closeRows Z cur _ _ = cur
      closeRows (S f) cur es bdeps =
        let fromE = concatMap (\(a, b) => if elem a cur && not (elem b cur) then [b] else Prelude.Nil) es
            fromB = concatMap (\(bPos, dep) => if elem dep cur && not (elem bPos cur) then [bPos] else Prelude.Nil) bdeps
            added = fromE ++ fromB in
        case added of
          [] => cur
          _ => closeRows f (added ++ cur) es bdeps

      collectUnpinnedTables : Nat -> List Nat -> List Nat -> Atoms {r} renv cenv mid -> List QualName
      collectUnpinnedTables _ _ _ AtomsNil = Prelude.Nil
      collectUnpinnedTables pos pinned ckeyed (AtomsSnoc rest (AtomRel ref)) =
        let more = collectUnpinnedTables (S pos) pinned ckeyed rest in
        if elem pos pinned || elem pos ckeyed then more else relRefName ref :: more
      collectUnpinnedTables pos pinned ckeyed (AtomsSnoc rest _) = collectUnpinnedTables (S pos) pinned ckeyed rest
      collectUnpinnedTables pos pinned ckeyed (AtomsBuiltin rest _ _) = collectUnpinnedTables (S pos) pinned ckeyed rest

unpinnedTableCountIn : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
                    -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv h -> Nat
unpinnedTableCountIn lp cp q = length (unpinnedTablesIn lp cp q).unpinnedTables

relIsDynPinnedIn : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
                -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv h -> RowPinStatus
relIsDynPinnedIn lp cp q = rowPinOfSummary (unpinnedTablesIn lp cp q)

-- Lexicographic scan-quality score `(unboundTableCount, unpinnedTableCount)`: strictly reducing either unbound scans
-- or (with unbound unchanged) unpinned base-table scans guarantees termination and never weakens `GZ0307`.
hasUnpinnedOrUnbound : (Nat, Nat) -> Bool
hasUnpinnedOrUnbound (u, p) = u > 0 || p > 0

improvedScore : (Nat, Nat) -> (Nat, Nat) -> Bool
improvedScore (u1, p1) (u0, p0) = u1 < u0 || (u1 == u0 && p1 < p0)

--------------------------------------------------------------------------------------------------------------------
-- GroupBy predicate soundness & substitution

-- Whether a grouping has at least one `GroupKey` (`G /= ∅`). Ungrouped `GROUP BY ()` yields 1 row over empty input and
-- never commutes with outer selection predicates.
hasGroupKeys : Grouping {r} ctx fs -> Bool
hasGroupKeys GroupNil = False
hasGroupKeys (GroupKey _ _) = True
hasGroupKeys (GroupAgg _ _ _ rest) = hasGroupKeys rest

-- The grouping expression for output column `pos` when it is a `GroupKey`, or `Missing` for any `GroupAgg` column.
groupKeyAt : (fs : List (Attribute r)) -> Grouping {r} ctx fs -> (pos : Nat)
          -> (0 prf : fieldTyAt fs pos = Found tp) -> Lookup (Expr {r} ctx tp)
groupKeyAt [] GroupNil _ Refl impossible
groupKeyAt (_ :: _) (GroupKey e _) Z Refl = if isTotalGrade (exprGrade e) then Found e else Missing
groupKeyAt (_ :: _) (GroupAgg _ _ _ _) Z Refl = Missing
groupKeyAt (_ :: fs) (GroupKey _ rest) (S n) prf = groupKeyAt fs rest n prf
groupKeyAt (_ :: fs) (GroupAgg _ _ _ rest) (S n) prf = groupKeyAt fs rest n prf

-- Types whose PostgreSQL `=` is value identity (no two distinct textual/scale/sign representations compare equal).
isPlainValueIdentity : ScalarTy r -> Bool
isPlainValueIdentity TyBool = True
isPlainValueIdentity TyInt2 = True
isPlainValueIdentity TyInt4 = True
isPlainValueIdentity TyInt8 = True
isPlainValueIdentity TyNatural = True
isPlainValueIdentity TyText = True
isPlainValueIdentity TyBytea = True
isPlainValueIdentity TyUuid = True
isPlainValueIdentity TySha256 = True
isPlainValueIdentity TyTimestamp = True
isPlainValueIdentity TyDate = True
isPlainValueIdentity (TyEnum _) = True
isPlainValueIdentity (TySet _) = True
isPlainValueIdentity _ = False

-- Whether every row-0 column read by an expression has value-identity equality.
mutual
  row0AllValueId : Expr {r} (hd :: cenv) tp -> Bool
  row0AllValueId (ECol (MkRowIx Z _) col) = isPlainValueIdentity (colTy col)
  row0AllValueId (ECol (MkRowIx (S _) _) _) = True
  row0AllValueId (EParam _ _) = True
  row0AllValueId (EClaim _) = True
  row0AllValueId (ELit _ _) = True
  row0AllValueId ETransactionTime = True
  row0AllValueId (EStamp _ _ as) = argsRow0Id as
  row0AllValueId (EApply _ as) = argsRow0Id as
  row0AllValueId (ECall _ _ as) = namedRow0Id as
  row0AllValueId (EAnd x y ys) = row0AllValueId x && row0AllValueId y && listRow0Id ys
  row0AllValueId (EOr x y ys) = row0AllValueId x && row0AllValueId y && listRow0Id ys
  row0AllValueId (ENot x) = row0AllValueId x
  row0AllValueId (ECond c a b) = row0AllValueId c && row0AllValueId a && row0AllValueId b
  row0AllValueId (EIn x _ _) = row0AllValueId x
  row0AllValueId (ESumTag _ x) = row0AllValueId x
  row0AllValueId (ESumField x _ _ _) = row0AllValueId x
  row0AllValueId (ESumMake _ _ as) = namedRow0Id as
  row0AllValueId (ECases x a as) = row0AllValueId x && armRow0Id a && armsRow0Id as

  argsRow0Id : Args {r} (hd :: cenv) ts -> Bool
  argsRow0Id ArgNil = True
  argsRow0Id (ArgCons x xs) = row0AllValueId x && argsRow0Id xs

  namedRow0Id : NamedArgs {r} (hd :: cenv) -> Bool
  namedRow0Id NamedNil = True
  namedRow0Id (NamedCons _ _ x xs) = row0AllValueId x && namedRow0Id xs

  listRow0Id : List (Expr {r} (hd :: cenv) tp) -> Bool
  listRow0Id [] = True
  listRow0Id (x :: xs) = row0AllValueId x && listRow0Id xs

  armRow0Id : CaseArm {r} (hd :: cenv) tp -> Bool
  armRow0Id (MkCaseArm _ x) = row0AllValueId x

  armsRow0Id : List (CaseArm {r} (hd :: cenv) tp) -> Bool
  armsRow0Id [] = True
  armsRow0Id (a :: as) = armRow0Id a && armsRow0Id as

-- Check whether a unary `Args` holds a bare row-0 column.
soleRow0Col : Args {r} (hd :: cenv) ts -> Bool
soleRow0Col (ArgCons (ECol (MkRowIx Z _) _) ArgNil) = True
soleRow0Col _ = False

-- A direct operand of a B-tree comparison or IN test: either a bare row-0 column (possibly relabeled through
-- `FnAtBase`/`FnAsRefinement`, which is value-preserving), or an expression reading no non-value-identity row-0 column.
safeCmpOperand : Expr {r} (hd :: cenv) tp -> Bool
safeCmpOperand (ECol (MkRowIx Z _) _) = True
safeCmpOperand e@(EApply (FnAtBase _ _ _) as) = soleRow0Col as || not (maskHas (exprMask e) 0) || row0AllValueId e
safeCmpOperand e@(EApply (FnAsRefinement _ _) as) = soleRow0Col as || not (maskHas (exprMask e) 0) || row0AllValueId e
safeCmpOperand e = not (maskHas (exprMask e) 0) || row0AllValueId e

safeCmpArgs : Args {r} (hd :: cenv) ts -> Bool
safeCmpArgs (ArgCons a (ArgCons b ArgNil)) = safeCmpOperand a && safeCmpOperand b
safeCmpArgs _ = False

-- Whether a predicate is congruent with PostgreSQL's `GROUP BY` equality on every row-0 column it references.
mutual
  groupSafePred : Expr {r} (hd :: cenv) TyBool -> Bool
  groupSafePred (EApply (FnCompare _ _) as) = safeCmpArgs as
  groupSafePred (EIn a _ _) = safeCmpOperand a
  groupSafePred (EAnd a b rs) = groupSafePred a && groupSafePred b && groupSafePredList rs
  groupSafePred (EOr a b rs) = groupSafePred a && groupSafePred b && groupSafePredList rs
  groupSafePred (ENot a) = groupSafePred a
  groupSafePred e = row0AllValueId e

  groupSafePredList : List (Expr {r} (hd :: cenv) TyBool) -> Bool
  groupSafePredList [] = True
  groupSafePredList (x :: xs) = groupSafePred x && groupSafePredList xs

-- Substitute every row-0 column of an expression through `g`'s `GroupKey` expressions; returns `Missing` if any row-0
-- column is a `GroupAgg` column (so aggregate predicates can never be pushed inside `GroupBy`).
mutual
  substGroupKeys : (hd : Heading r) -> Grouping {r} (inner :: cenv) (attributes hd)
                -> Expr {r} (hd :: cenv) tp -> Lookup (Expr {r} (inner :: cenv) tp)
  substGroupKeys hd g (ECol (MkRowIx Z Refl) (MkColIx pos _ prf)) = groupKeyAt (attributes hd) g pos prf
  substGroupKeys _ _ (ECol (MkRowIx (S k) prf) c) = Found (ECol (MkRowIx (S k) prf) c)
  substGroupKeys _ _ (EParam n t) = Found (EParam n t)
  substGroupKeys _ _ (EClaim c) = Found (EClaim c)
  substGroupKeys _ _ (ELit t v) = Found (ELit t v)
  substGroupKeys _ _ ETransactionTime = Found ETransactionTime
  substGroupKeys hd g (EStamp k t as) = mapLookup (EStamp k t) (substGroupArgs hd g as)
  substGroupKeys hd g (EApply f as) = mapLookup (EApply f) (substGroupArgs hd g as)
  substGroupKeys hd g (ECall n t as) = mapLookup (ECall n t) (substGroupNamed hd g as)
  substGroupKeys hd g (EAnd x y ys) = case (substGroupKeys hd g x, substGroupKeys hd g y, substGroupList hd g ys) of
    (Found x', Found y', Found ys') => Found (EAnd x' y' ys')
    _ => Missing
  substGroupKeys hd g (EOr x y ys) = case (substGroupKeys hd g x, substGroupKeys hd g y, substGroupList hd g ys) of
    (Found x', Found y', Found ys') => Found (EOr x' y' ys')
    _ => Missing
  substGroupKeys hd g (ENot x) = mapLookup ENot (substGroupKeys hd g x)
  substGroupKeys hd g (ECond c a b) = case (substGroupKeys hd g c, substGroupKeys hd g a, substGroupKeys hd g b) of
    (Found c', Found a', Found b') => Found (ECond c' a' b')
    _ => Missing
  substGroupKeys hd g (EIn x v vs) = mapLookup (\x' => EIn x' v vs) (substGroupKeys hd g x)
  substGroupKeys hd g (ESumTag t x) = mapLookup (ESumTag t) (substGroupKeys hd g x)
  substGroupKeys hd g (ESumField x h f t) = mapLookup (\x' => ESumField x' h f t) (substGroupKeys hd g x)
  substGroupKeys hd g (ESumMake t h as) = mapLookup (ESumMake t h) (substGroupNamed hd g as)
  substGroupKeys hd g (ECases x a as) = case (substGroupKeys hd g x, substGroupArm hd g a, substGroupArms hd g as) of
    (Found x', Found a', Found as') => Found (ECases x' a' as')
    _ => Missing

  substGroupArgs : (hd : Heading r) -> Grouping {r} (inner :: cenv) (attributes hd)
                -> Args {r} (hd :: cenv) ts -> Lookup (Args {r} (inner :: cenv) ts)
  substGroupArgs _ _ ArgNil = Found ArgNil
  substGroupArgs hd g (ArgCons x xs) = case (substGroupKeys hd g x, substGroupArgs hd g xs) of
    (Found x', Found xs') => Found (ArgCons x' xs')
    _ => Missing

  substGroupNamed : (hd : Heading r) -> Grouping {r} (inner :: cenv) (attributes hd)
                 -> NamedArgs {r} (hd :: cenv) -> Lookup (NamedArgs {r} (inner :: cenv))
  substGroupNamed _ _ NamedNil = Found NamedNil
  substGroupNamed hd g (NamedCons n t x xs) = case (substGroupKeys hd g x, substGroupNamed hd g xs) of
    (Found x', Found xs') => Found (NamedCons n t x' xs')
    _ => Missing

  substGroupList : (hd : Heading r) -> Grouping {r} (inner :: cenv) (attributes hd)
                -> List (Expr {r} (hd :: cenv) tp) -> Lookup (List (Expr {r} (inner :: cenv) tp))
  substGroupList _ _ [] = Found []
  substGroupList hd g (x :: xs) = case (substGroupKeys hd g x, substGroupList hd g xs) of
    (Found x', Found xs') => Found (x' :: xs')
    _ => Missing

  substGroupArm : (hd : Heading r) -> Grouping {r} (inner :: cenv) (attributes hd)
               -> CaseArm {r} (hd :: cenv) tp -> Lookup (CaseArm {r} (inner :: cenv) tp)
  substGroupArm hd g (MkCaseArm h x) = mapLookup (MkCaseArm h) (substGroupKeys hd g x)

  substGroupArms : (hd : Heading r) -> Grouping {r} (inner :: cenv) (attributes hd)
                -> List (CaseArm {r} (hd :: cenv) tp) -> Lookup (List (CaseArm {r} (inner :: cenv) tp))
  substGroupArms _ _ [] = Found []
  substGroupArms hd g (a :: as) = case (substGroupArm hd g a, substGroupArms hd g as) of
    (Found a', Found as') => Found (a' :: as')
    _ => Missing

--------------------------------------------------------------------------------------------------------------------
-- Pushing predicates into any Rel

-- Whether `q` is (or wraps) a multi-arm `FacetUnion` whose arms benefit from distributing a caller/delta array join.
isFacetUnionLike : Rel {r} renv cenv h -> Bool
isFacetUnionLike (FacetUnion _ _ _ _) = True
isFacetUnionLike (Let _ body _) = isFacetUnionLike body
isFacetUnionLike (OrderLimit input _ _) = isFacetUnionLike input
isFacetUnionLike _ = False

-- Whether every atom in `atoms` (non-empty) is a small caller/delta row source (`AtomRows` or `AtomValues`).
isDeltaAtom : Atom {r} renv cenv h -> Bool
isDeltaAtom (AtomRows _ _) = True
isDeltaAtom (AtomValues _ _) = True
isDeltaAtom _ = False

atomsAreDeltaOnly : Atoms {r} renv cenv out -> Bool
atomsAreDeltaOnly AtomsNil = False
atomsAreDeltaOnly (AtomsSnoc AtomsNil a) = isDeltaAtom a
atomsAreDeltaOnly (AtomsSnoc rest a) = isDeltaAtom a && atomsAreDeltaOnly rest
atomsAreDeltaOnly (AtomsBuiltin _ _ _) = False

-- Append conjuncts that are not already present (by `exprEq`).
appendDistinct : List (Expr {r} ctx TyBool) -> List (Expr {r} ctx TyBool) -> List (Expr {r} ctx TyBool)
appendDistinct base [] = base
appendDistinct base (x :: xs) =
  if any (exprEq x) base then appendDistinct base xs else appendDistinct (base ++ [x]) xs

--------------------------------------------------------------------------------------------------------------------
-- Extracting guaranteed predicates on a Let binding across all uses in its body

data LetUses : (0 r : Roster) -> (0 cenv : List (Heading r)) -> (0 l : Heading r) -> Type where
  Unused    : LetUses r cenv l
  Uses      : List (Expr {r} (l :: cenv) TyBool) -> LetUses r cenv l
  OpaqueUse : LetUses r cenv l

intersectPreds : List (Expr {r} ctx TyBool) -> List (Expr {r} ctx TyBool) -> List (Expr {r} ctx TyBool)
intersectPreds xs ys = filter (\x => any (exprEq x) ys) xs

combineUses : LetUses r cenv l -> LetUses r cenv l -> LetUses r cenv l
combineUses Unused u = u
combineUses u Unused = u
combineUses OpaqueUse _ = OpaqueUse
combineUses _ OpaqueUse = OpaqueUse
combineUses (Uses xs) (Uses ys) = Uses (intersectPreds xs ys)

-- Extract an inner atom's `(rowPos, colPos)` from a plain column or a unary refinement relabel (`FnAtBase`/`FnAsRefinement`).
soleInnerSlot : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 ts : List (ScalarTy r)}
             -> Nat -> Args {r} ctx ts -> Lookup (Nat, Nat)
soleInnerSlot n (ArgCons (ECol rw cl) ArgNil) = if rowPos rw < n then Found (rowPos rw, colPos cl) else Missing
soleInnerSlot _ _ = Missing

innerSlot : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r}
         -> Nat -> Expr {r} ctx tp -> Lookup (Nat, Nat)
innerSlot n (ECol rw cl) = if rowPos rw < n then Found (rowPos rw, colPos cl) else Missing
innerSlot n (EApply (FnAtBase _ _ _) as) = soleInnerSlot n as
innerSlot n (EApply (FnAsRefinement _ _) as) = soleInnerSlot n as
innerSlot _ _ = Missing

-- Find every row position (0-based in `out`, newest atom = 0) of `AtomLet k` with matching heading `l`.
letRowPositions : Nat -> (l : Heading r) -> Atoms {r} renv cenv out -> List Nat
letRowPositions k l = go 0
  where
    go : Nat -> Atoms {r} renv cenv mid -> List Nat
    go _ AtomsNil = Prelude.Nil
    go pos (AtomsSnoc rest (AtomLet lh ix)) =
      let more = go (S pos) rest in
      if letPos ix == k then case decEq lh l of { Yes Refl => pos :: more; No _ => more } else more
    go pos (AtomsSnoc rest _) = go (S pos) rest
    go pos (AtomsBuiltin rest _ _) = go (S pos) rest

-- Thinning keeping only atom row `target` (at row 0) and `cenv` (at rows 1..), when `target`'s heading equals `l`.
thinSingleAtom : (target : Nat) -> (l : Heading r) -> Atoms {r} renv cenv out -> Lookup (Thin {r} (l :: cenv) out)
thinSingleAtom _ _ AtomsNil = Missing
thinSingleAtom Z l (AtomsSnoc rest a) = case atomHeadingOf a of
  MkHeadingOf ah => case decEq ah l of
    Yes Refl => Found (Keep (atomsThin rest))
    No _ => Missing
thinSingleAtom Z _ (AtomsBuiltin _ _ _) = Missing
thinSingleAtom (S k) l (AtomsSnoc rest _) = mapLookup Drop (thinSingleAtom k l rest)
thinSingleAtom (S k) l (AtomsBuiltin rest _ _) = mapLookup Drop (thinSingleAtom k l rest)

-- Guaranteed total predicates over `(l :: cenv)` for every occurrence of `AtomLet k` in a single `Join` region, via
-- transitive equality closure to fixed (`cenv`/param/literal/claim) expressions plus direct single-atom predicates.
joinLetPreds : {0 r : Roster} -> {0 renv, cenv, out : List (Heading r)}
            -> Nat -> (l : Heading r) -> Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> LetUses r cenv l
joinLetPreds {cenv} k l atoms sel =
  case letRowPositions k l atoms of
    [] => Unused
    rows@(r0 :: rs) =>
      let n = atomsCount atoms
          th = atomsThin atoms
          flat = filter (\e => isTotalGrade (exprGrade e)) (concatMap conjuncts sel)
          direct = concatMap (directFixed n th) flat
          edges = concatMap (slotEdges n) flat
          known = close (length edges) (foldl (\m, (sl, v) => insertWithMap (\_, old => old) sl v m) emptyMap direct) edges
          predsAt : Nat -> List (Expr {r} (l :: cenv) TyBool)
          predsAt rowIdx =
            let eqs = concatMap (eqAt known rowIdx) (headingColumns l)
                locals = case thinSingleAtom rowIdx l atoms of
                  Found th1 => concatMap (\c => case strengthenExpr (Thinned th1) c of
                                                  Strong c' => [c']
                                                  ReadsDropped => Prelude.Nil) flat
                  Missing => Prelude.Nil in
            appendDistinct eqs locals in
      Uses (foldl (\acc, rx => intersectPreds acc (predsAt rx)) (predsAt r0) rs)
  where
    directFixedArgs : Nat -> Thin {r} cenv out -> (ts : List (ScalarTy r)) -> Args {r} out ts -> List ((Nat, Nat), AnyExpr {r} cenv)
    directFixedArgs n th [ta, tb] (ArgCons a (ArgCons b ArgNil)) =
      let fromA = case (innerSlot n a, strengthenExpr (Thinned th) b) of
            (Found sl, Strong b') => [(sl, MkAnyExpr tb b')]
            _ => Prelude.Nil
          fromB = case (innerSlot n b, strengthenExpr (Thinned th) a) of
            (Found sl, Strong a') => [(sl, MkAnyExpr ta a')]
            _ => Prelude.Nil in
      fromA ++ fromB
    directFixedArgs _ _ _ _ = Prelude.Nil

    directFixed : Nat -> Thin {r} cenv out -> Expr {r} out TyBool -> List ((Nat, Nat), AnyExpr {r} cenv)
    directFixed n th (EApply f@(FnCompare CmpEq _) as) = directFixedArgs n th (paramList (scalarSig f)) as
    directFixed _ _ _ = Prelude.Nil

    slotEdges : Nat -> Expr {r} out TyBool -> List ((Nat, Nat), (Nat, Nat))
    slotEdges n c = case equalityRead c of
      NotAnEquality => Prelude.Nil
      EqualityOf a b => case (innerSlot n a, innerSlot n b) of
        (Found s1, Found s2) => if s1 /= s2 then [(s1, s2), (s2, s1)] else Prelude.Nil
        _ => Prelude.Nil

    close : Nat -> TotalMap (Nat, Nat) (AnyExpr {r} cenv) -> List ((Nat, Nat), (Nat, Nat))
         -> TotalMap (Nat, Nat) (AnyExpr {r} cenv)
    close Z m _ = m
    close (S f) m es =
      let (changed, m') = foldl step (False, m) es in
      if changed then close f m' es else m'
      where
        step : (Bool, TotalMap (Nat, Nat) (AnyExpr {r} cenv)) -> ((Nat, Nat), (Nat, Nat))
            -> (Bool, TotalMap (Nat, Nat) (AnyExpr {r} cenv))
        step st@(ch, acc) (a, b) = case (lookupMap a acc, lookupMap b acc) of
          (Found v, Missing) => (True, insertMap b v acc)
          _ => st

    -- Build `l.col = fixed` in `(l :: cenv)`: handles exact-type equality, `compareMet`, and refinement-to-base `FnAtBase`.
    buildEq : (tp : ScalarTy r) -> ColIx {r} l tp -> AnyExpr {r} cenv -> List (Expr {r} (l :: cenv) TyBool)
    buildEq tp col (MkAnyExpr tp' rhs) =
      let lhsExpr : Expr {r} (l :: cenv) tp = ECol (MkRowIx Z Refl) col
          rhsExpr : Expr {r} (l :: cenv) tp' = thinExpr (Drop ThinId) rhs in
      case compareMet CmpEq (MkAnyExpr tp lhsExpr) (MkAnyExpr tp' rhsExpr) of
        Found eq => [eq]
        Missing => case tp of
          TyRefinement q => case applyFn (FnAtBase q tp' ValuesOfBase) [MkAnyExpr tp lhsExpr] of
            Found lhsBase => case compareMet CmpEq lhsBase (MkAnyExpr tp' rhsExpr) of
              Found eq => [eq]
              Missing => Prelude.Nil
            Missing => Prelude.Nil
          _ => Prelude.Nil

    eqAt : TotalMap (Nat, Nat) (AnyExpr {r} cenv) -> Nat -> (tp : ScalarTy r ** ColIx {r} l tp)
        -> List (Expr {r} (l :: cenv) TyBool)
    eqAt known rowIdx (tp ** col) = case lookupMap (rowIdx, colPos col) known of
      Found v => buildEq tp col v
      Missing => Prelude.Nil

-- Does a term mention `AtomLet k` anywhere?
mutual
  mentionsLetAtoms : Nat -> Atoms {r} renv cenv out -> Bool
  mentionsLetAtoms _ AtomsNil = False
  mentionsLetAtoms k (AtomsSnoc rest (AtomLet _ ix)) = letPos ix == k || mentionsLetAtoms k rest
  mentionsLetAtoms k (AtomsSnoc rest _) = mentionsLetAtoms k rest
  mentionsLetAtoms k (AtomsBuiltin rest _ _) = mentionsLetAtoms k rest

  mentionsLet : Nat -> Rel {r} renv cenv h -> Bool
  mentionsLet k (Join _ atoms _ _ _ _) = mentionsLetAtoms k atoms
  mentionsLet k (GroupBy _ input _ _) = mentionsLet k input
  mentionsLet k (OrderLimit input _ _) = mentionsLet k input
  mentionsLet k (FacetUnion a b rest _) = mentionsLet k a || mentionsLet k b || mentionsLetArms k rest
  mentionsLet k (Fix base arm _) = mentionsLet k base || mentionsLet (S k) arm
  mentionsLet k (Let bound body _) = mentionsLet k bound || mentionsLet (S k) body
  mentionsLet k (DJoin _ left right _ _) = mentionsLet k left || mentionsLet k right

  mentionsLetArms : Nat -> List (Rel {r} renv cenv h) -> Bool
  mentionsLetArms _ [] = False
  mentionsLetArms k (a :: as) = mentionsLet k a || mentionsLetArms k as

-- Extract guaranteed `row0.col = fixed_in_cenv` equalities for a `DJoin` left side `left : Rel renv cenv lh`, as a
-- substitution projection over `(lh :: cenv)`, so `letPredsFor` can propagate outer join keys through `left` into a
-- `Let` read only inside `right` (e.g. `Document` -> `NOT EXISTS (ScoredItem)`) without detaching `right` from `left`.
leftFixedProj : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 lh : Heading r}
             -> Rel {r} renv cenv lh -> Lookup (Proj {r} (lh :: cenv) (attributes lh))
leftFixedProj (DJoin DSemi l _ SemiOut _) = leftFixedProj l
leftFixedProj (DJoin DAnti l _ AntiOut _) = leftFixedProj l
leftFixedProj (OrderLimit l _ _) = leftFixedProj l
leftFixedProj {cenv} (Join hd atoms sel proj _ _) =
  let n = atomsCount atoms
      th = atomsThin atoms
      flat = filter (\e => isTotalGrade (exprGrade e)) (concatMap conjuncts sel)
      direct = concatMap (directFixed n th) flat
      edges = concatMap (slotEdges n) flat
      known = close (length edges) (foldl (\m, (sl, v) => insertWithMap (\_, old => old) sl v m) emptyMap direct) edges
      (anyFixed, built) = buildFromProj n th 0 known (attributes hd) proj in
  if anyFixed then built else Missing
  where
    directFixedArgs : Nat -> Thin {r} cenv out -> (ts : List (ScalarTy r)) -> Args {r} out ts -> List ((Nat, Nat), AnyExpr {r} cenv)
    directFixedArgs n th [ta, tb] (ArgCons a (ArgCons b ArgNil)) =
      let fromA = case (innerSlot n a, strengthenExpr (Thinned th) b) of
            (Found sl, Strong b') => [(sl, MkAnyExpr tb b')]
            _ => Prelude.Nil
          fromB = case (innerSlot n b, strengthenExpr (Thinned th) a) of
            (Found sl, Strong a') => [(sl, MkAnyExpr ta a')]
            _ => Prelude.Nil in
      fromA ++ fromB
    directFixedArgs _ _ _ _ = Prelude.Nil

    directFixed : Nat -> Thin {r} cenv out -> Expr {r} out TyBool -> List ((Nat, Nat), AnyExpr {r} cenv)
    directFixed n th (EApply f@(FnCompare CmpEq _) as) = directFixedArgs n th (paramList (scalarSig f)) as
    directFixed _ _ _ = Prelude.Nil

    slotEdges : Nat -> Expr {r} out TyBool -> List ((Nat, Nat), (Nat, Nat))
    slotEdges n c = case equalityRead c of
      NotAnEquality => Prelude.Nil
      EqualityOf a b => case (innerSlot n a, innerSlot n b) of
        (Found s1, Found s2) => if s1 /= s2 then [(s1, s2), (s2, s1)] else Prelude.Nil
        _ => Prelude.Nil

    close : Nat -> TotalMap (Nat, Nat) (AnyExpr {r} cenv) -> List ((Nat, Nat), (Nat, Nat))
         -> TotalMap (Nat, Nat) (AnyExpr {r} cenv)
    close Z m _ = m
    close (S f) m es =
      let (changed, m') = foldl step (False, m) es in
      if changed then close f m' es else m'
      where
        step : (Bool, TotalMap (Nat, Nat) (AnyExpr {r} cenv)) -> ((Nat, Nat), (Nat, Nat))
            -> (Bool, TotalMap (Nat, Nat) (AnyExpr {r} cenv))
        step st@(ch, acc) (a, b) = case (lookupMap a acc, lookupMap b acc) of
          (Found v, Missing) => (True, insertMap b v acc)
          _ => st

    unwrapAtBase : (tp : ScalarTy r) -> (ts : List (ScalarTy r)) -> Args {r} cenv ts -> Lookup (Expr {r} cenv tp)
    unwrapAtBase tp [t] (ArgCons inner ArgNil) = case decEq t tp of
      Yes Refl => Found inner
      No _ => Missing
    unwrapAtBase _ _ _ = Missing

    unwrapTo : (tp : ScalarTy r) -> AnyExpr {r} cenv -> Lookup (Expr {r} cenv tp)
    unwrapTo tp (MkAnyExpr tp' e) = case decEq tp' tp of
      Yes Refl => Found e
      No _ => case e of
        EApply f@(FnAtBase _ _ _) as => unwrapAtBase tp (paramList (scalarSig f)) as
        _ => Missing

    buildFromProj : Nat -> Thin {r} cenv jout -> Nat -> TotalMap (Nat, Nat) (AnyExpr {r} cenv) -> (fs : List (Attribute r))
                 -> Proj {r} jout fs -> (Bool, Lookup (Proj {r} (hd :: cenv) fs))
    buildFromProj _ _ _ _ [] ProjNil = (False, Found ProjNil)
    buildFromProj n th pos known (MkAttribute _ tp :: restFs) (ProjCons e rest) =
      let (chRest, pRest) = buildFromProj n th (S pos) known restFs rest
          fixed : Lookup (Expr {r} (hd :: cenv) tp) = case strengthenExpr (Thinned th) e of
            Strong e' => Found (thinExpr (Drop ThinId) e')
            ReadsDropped => case innerSlot n e of
              Found sl => case lookupMap sl known of
                Found rhs => mapLookup (thinExpr (Drop ThinId)) (unwrapTo tp rhs)
                Missing => Missing
              Missing => Missing in
      case (fixed, pRest) of
        (Found fe, Found pr) => (True, Found (ProjCons fe pr))
        (Missing, Found pr) => case lookupColAt hd pos of
          ColFound tp' col => case decEq tp' tp of
            Yes Refl => (chRest, Found (ProjCons (ECol (MkRowIx Z Refl) col) pr))
            No _ => (False, Missing)
          _ => (False, Missing)
        _ => (False, Missing)
leftFixedProj _ = Missing

-- Guaranteed predicates over `(l :: cenv)` holding at every occurrence of `AtomLet k` in `q`.
mutual
  letPredsFor : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
             -> Nat -> (l : Heading r) -> Rel {r} renv cenv h -> LetUses r cenv l
  letPredsFor k l (Join _ atoms sel _ _ _) = joinLetPreds k l atoms sel
  letPredsFor k l (GroupBy _ input _ _) = letPredsFor k l input
  letPredsFor k l (OrderLimit input _ _) = letPredsFor k l input
  letPredsFor k l (FacetUnion a b rest _) =
    combineUses (letPredsFor k l a) (combineUses (letPredsFor k l b) (letPredsArms k l rest))
  letPredsFor k l (Fix base arm _) =
    if mentionsLet k base || mentionsLet (S k) arm then OpaqueUse else Unused
  letPredsFor k l (Let bound body _) =
    combineUses (letPredsFor k l bound) (letPredsFor (S k) l body)
  letPredsFor k l (DJoin _ left right _ _) =
    let uL = letPredsFor k l left
        uR = case letPredsFor k l right of
               Unused => Unused
               OpaqueUse => OpaqueUse
               Uses ps => Uses (concatMap (liftFromLeft (leftFixedProj left)) ps) in
    combineUses uL uR
    where
      liftFromLeft : {0 lh : Heading r} -> Lookup (Proj {r} (lh :: cenv) (attributes lh))
                  -> Expr {r} (l :: lh :: cenv) TyBool -> List (Expr {r} (l :: cenv) TyBool)
      liftFromLeft fixedLeft e =
        let e1 = case fixedLeft of
                   Found pFix => substExpr (SubstKeep (SubstRow pFix (SubstThin (Drop ThinId)))) e
                   Missing => e in
        case strengthenExpr (Thinned (Keep (Drop ThinId))) e1 of
          Strong e' => [e']
          ReadsDropped => Prelude.Nil

  letPredsArms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
              -> Nat -> (l : Heading r) -> List (Rel {r} renv cenv h) -> LetUses r cenv l
  letPredsArms _ _ [] = Unused
  letPredsArms k l (a :: as) = combineUses (letPredsFor k l a) (letPredsArms k l as)

--------------------------------------------------------------------------------------------------------------------
-- Pushing predicates into any Rel

-- Push total predicates over `(h :: cenv)` as deep into `q` as algebraically sound, returning `(q', remaining)` where
-- `remaining` holds every conjunct that could not be pushed (aggregate predicates, ungrouped GroupBy, limits, Fix,
-- non-total predicates). Every recursive call is strictly structural on `q`.
mutual
  export
  pushPreds : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
           -> List (Expr {r} (h :: cenv) TyBool) -> Rel {r} renv cenv h
           -> (Rel {r} renv cenv h, List (Expr {r} (h :: cenv) TyBool))
  pushPreds [] q = (q, Prelude.Nil)
  pushPreds cs0 q =
    let flat = concatMap conjuncts cs0
        (totalCs, nonTotalCs) = partition (\e => isTotalGrade (exprGrade e)) flat in
    case totalCs of
      [] => (q, nonTotalCs)
      _ => case q of
        Join hd atoms sel p sb _ =>
          let s = throughHead atoms p
              added = map (substExpr s) totalCs in
          (mkJoin hd atoms (appendDistinct sel added) p sb, nonTotalCs)

        GroupBy hd input g _ =>
          if not (hasGroupKeys g) then (q, totalCs ++ nonTotalCs)
          else
            let (pushable, stayed) = splitGroupCs hd g totalCs in
            case pushable of
              [] => (q, stayed ++ nonTotalCs)
              _ =>
                let (input', remInner) = pushPreds (map snd pushable) input
                    notAbsorbed = map fst (filter (\(_, ci) => any (exprEq ci) remInner) pushable) in
                (mkGroupBy hd input' g, stayed ++ notAbsorbed ++ nonTotalCs)

        FacetUnion a b rest _ =>
          let (a', remA) = pushPreds totalCs a
              (b', remB) = pushPreds totalCs b
              (rest', remRest) = pushPredsArms totalCs rest
              anyRem = remA ++ remB ++ remRest
              stayed = filter (\c => any (exprEq c) anyRem) totalCs in
          (mkFacetUnion a' b' rest', stayed ++ nonTotalCs)

        DJoin DSemi left right SemiOut _ =>
          let (left', rem) = pushPreds totalCs left in
          (mkDJoin DSemi left' right SemiOut, rem ++ nonTotalCs)

        DJoin DAnti left right AntiOut _ =>
          let (left', rem) = pushPreds totalCs left in
          (mkDJoin DAnti left' right AntiOut, rem ++ nonTotalCs)

        DJoin DInner left right (InnerOut hd p) _ =>
          let translated = map (\c => (c, substExpr (SubstRow p (SubstThin (Drop (Drop ThinId)))) c)) totalCs
              (forLeft, forRight) = splitDInner translated
              (left', remL) = case forLeft of
                [] => (left, Prelude.Nil)
                _ => pushPreds (map snd forLeft) left
              (right', remR) = case forRight of
                [] => (right, Prelude.Nil)
                _ => pushPreds (map snd forRight) right
              stayedL = map fst (filter (\(_, cl) => any (exprEq cl) remL) forLeft)
              stayedR = map fst (filter (\(_, cr) => any (exprEq cr) remR) forRight) in
          (mkDJoin DInner left' right' (InnerOut hd p), stayedL ++ stayedR ++ nonTotalCs)

        OrderLimit input (ExactOrder ob Unlimited) _ =>
          let (input', rem) = pushPreds totalCs input in
          (mkOrderLimit input' (ExactOrder ob Unlimited), rem ++ nonTotalCs)

        Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) selB projB sb _) _ =>
          let csB = map (substExpr (SubstRow projB (SubstThin (Drop ThinId)))) totalCs
              (bound', remB) = pushPreds csB bound in
          (mkLet bound' (mkJoin hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) (appendDistinct selB remB) projB sb), nonTotalCs)

        Let bound body _ =>
          let (body', rem) = pushPreds totalCs body
              bound' = case headingOfRel bound of
                MkHeadingOf l => case letPredsFor 0 l body' of
                  Uses ps@(_ :: _) => fst (pushPreds ps bound)
                  _ => bound in
          (mkLet bound' body', rem ++ nonTotalCs)

        _ => (q, totalCs ++ nonTotalCs)
    where
      splitGroupCs : (hd : Heading r) -> Grouping {r} (inner :: cenv) (attributes hd)
                  -> List (Expr {r} (hd :: cenv) TyBool)
                  -> (List (Expr {r} (hd :: cenv) TyBool, Expr {r} (inner :: cenv) TyBool), List (Expr {r} (hd :: cenv) TyBool))
      splitGroupCs _ _ [] = (Prelude.Nil, Prelude.Nil)
      splitGroupCs hd g (c :: rest) =
        let (ps, ss) = splitGroupCs hd g rest in
        if groupSafePred c
          then case substGroupKeys hd g c of
            Found ci => ((c, ci) :: ps, ss)
            Missing => (ps, c :: ss)
          else (ps, c :: ss)

      splitDInner : {0 dl, dr : Heading r}
                 -> List (Expr {r} (h :: cenv) TyBool, Expr {r} (dr :: dl :: cenv) TyBool)
                 -> (List (Expr {r} (h :: cenv) TyBool, Expr {r} (dl :: cenv) TyBool), List (Expr {r} (h :: cenv) TyBool, Expr {r} (dr :: dl :: cenv) TyBool))
      splitDInner [] = (Prelude.Nil, Prelude.Nil)
      splitDInner ((orig, e) :: rest) =
        let (ls, rs) = splitDInner rest in
        case strengthenExpr (Thinned (Drop ThinId)) e of
          Strong eL => ((orig, eL) :: ls, rs)
          ReadsDropped => (ls, (orig, e) :: rs)

  pushPredsArms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
               -> List (Expr {r} (h :: cenv) TyBool) -> List (Rel {r} renv cenv h)
               -> (List (Rel {r} renv cenv h), List (Expr {r} (h :: cenv) TyBool))
  pushPredsArms _ [] = (Prelude.Nil, Prelude.Nil)
  pushPredsArms cs (a :: as) =
    let (a', remA) = pushPreds cs a
        (as', remAs) = pushPredsArms cs as in
    (a' :: as', remA ++ remAs)

--------------------------------------------------------------------------------------------------------------------
-- Extracting AtomLet 0 from a Join & building binding rows for lateral correlation

-- Row-only substitution (no `SubstKeep`), so thinning and composing its target is trivial and total.
data RowSub : List (Heading r) -> List (Heading r) -> Type where
  RThin : Thin {r} xs ys -> RowSub {r} xs ys
  RRow  : Proj {r} ys (attributes h) -> RowSub {r} xs ys -> RowSub {r} (h :: xs) ys

thinRowSub : Thin {r} ys zs -> RowSub {r} xs ys -> RowSub {r} xs zs
thinRowSub t (RThin u) = RThin (thinTrans u t)
thinRowSub t (RRow p s) = RRow (thinProj t p) (thinRowSub t s)

toSubst : RowSub {r} xs ys -> Subst {r} xs ys
toSubst (RThin t) = SubstThin t
toSubst (RRow p s) = SubstRow p (toSubst s)

record Extracted (0 r : Roster) (renv : List (Heading r)) (cenv : List (Heading r)) (l : Heading r) (out : List (Heading r)) where
  constructor MkExtracted
  0 otherOut : List (Heading r)
  otherAtoms : Atoms {r} renv cenv otherOut
  toWithL    : RowSub {r} out (l :: otherOut)

-- Runtime witness of a builtin's heading (directly matching its `BuiltinFn` index).
builtinHeadOf : Builtin {r} ctx f -> (0 _ : builtinHeading f = bh) -> HeadingOf {r} bh
builtinHeadOf (BRest _ _) Refl = MkHeadingOf restHeading
builtinHeadOf (BSplit _ _) Refl = MkHeadingOf piecesHeading
builtinHeadOf (BSplitLast _ _) Refl = MkHeadingOf splitLastHeading
builtinHeadOf (BTokens _) Refl = MkHeadingOf tokensHeading
builtinHeadOf (BSeries _ _) Refl = MkHeadingOf seriesHeading
builtinHeadOf (BSumArm _ _ _ _ _ h) Refl = MkHeadingOf h

-- Extract the single occurrence of `AtomLet 0` from `atoms`, returning the remaining atoms (with `renv` lowered) and
-- a substitution from original `out` into `(l :: otherOut)`. Fails (`Missing`) if `AtomLet 0` appears 0 or 2+ times,
-- or if any builtin reads `AtomLet 0`'s row.
extractLet0 : {0 r : Roster} -> {0 renv, cenv, out : List (Heading r)} -> {0 l : Heading r}
           -> Atoms {r} (l :: renv) cenv out -> Lookup (Extracted r renv cenv l out)
extractLet0 AtomsNil = Missing
extractLet0 (AtomsSnoc rest (AtomLet _ (MkLetIx Z Refl))) =
  case unletsAtoms (Drop ThinId) rest of
    Missing => Missing
    Found rest' => Found (MkExtracted _ rest' (RThin ThinId))
extractLet0 (AtomsSnoc rest a) =
  case (unletsAtom (Drop ThinId) a, extractLet0 rest) of
    (Found a', Found (MkExtracted o other sub)) =>
      case atomHeadingOf a' of
        MkHeadingOf ah =>
          let sub' = thinRowSub (Keep (Drop ThinId)) sub
              row0 = thinProj (Drop ThinId) (identityProj {ctx = o} ah) in
          Found (MkExtracted (ah :: o) (AtomsSnoc other a') (RRow row0 sub'))
    _ => Missing
extractLet0 (AtomsBuiltin rest b hd) =
  case extractLet0 rest of
    Missing => Missing
    Found (MkExtracted o other sub) =>
      let bWithL = substBuiltin (toSubst sub) b in
      case strengthenBuiltin (Thinned (Drop ThinId)) bWithL of
        BuiltinReadsDropped => Missing
        StrongBuiltin b' => case builtinHeadOf b' hd of
          MkHeadingOf bh =>
            let sub' = thinRowSub (Keep (Drop ThinId)) sub
                row0 = thinProj (Drop ThinId) (identityProj {ctx = o} bh) in
            Found (MkExtracted (bh :: o) (AtomsBuiltin other b' hd) (RRow row0 sub'))

-- Positional attributes for atom `atomIdx` (distinct across atoms by construction).
posAttrsOf : Nat -> Nat -> List (Attribute r) -> List (Attribute r)
posAttrsOf _ _ [] = Prelude.Nil
posAttrsOf a j (MkAttribute _ t :: fs) = MkAttribute (Positional a j) t :: posAttrsOf a (S j) fs

-- All positional attributes for every atom of `atoms` (numbered 0..n-1 from top/newest atom).
atomsPosAttrs : Nat -> Atoms {r} renv cenv out -> List (Attribute r)
atomsPosAttrs _ AtomsNil = Prelude.Nil
atomsPosAttrs i (AtomsSnoc rest a) = case atomHeadingOf a of
  MkHeadingOf ah => posAttrsOf i 0 (attributes ah) ++ atomsPosAttrs (S i) rest
atomsPosAttrs i (AtomsBuiltin rest b hd) = case builtinHeadOf b hd of
  MkHeadingOf bh => posAttrsOf i 0 (attributes bh) ++ atomsPosAttrs (S i) rest

-- Look up column `j` of atom `target` (0 = newest/top atom of `atoms`) at expected type `t`.
lookupAtomCol : {0 renv, cenv, out : List (Heading r)} -> (atoms : Atoms {r} renv cenv out)
             -> (target, j : Nat) -> (t : ScalarTy r) -> Lookup (Expr {r} out t)
lookupAtomCol AtomsNil _ _ _ = Missing
lookupAtomCol (AtomsSnoc _ a) Z j t = case atomHeadingOf a of
  MkHeadingOf ah => case lookupColAt ah j of
    ColFound t' col => case decEq t' t of
      Yes Refl => Found (ECol (MkRowIx Z Refl) col)
      No _ => Missing
    ColMissing => Missing
lookupAtomCol (AtomsBuiltin _ b hd) Z j t = case builtinHeadOf b hd of
  MkHeadingOf bh => case lookupColAt bh j of
    ColFound t' col => case decEq t' t of
      Yes Refl => Found (ECol (MkRowIx Z Refl) col)
      No _ => Missing
    ColMissing => Missing
lookupAtomCol (AtomsSnoc rest _) (S k) j t = mapLookup (thinExpr (Drop ThinId)) (lookupAtomCol rest k j t)
lookupAtomCol (AtomsBuiltin rest _ _) (S k) j t = mapLookup (thinExpr (Drop ThinId)) (lookupAtomCol rest k j t)

-- Build a projection onto `fs` (whose attributes are `Positional atomIdx j`, in any order such as `mkHeading`'s sorted order)
-- by reading each attribute directly from `atoms`.
projPosFields : {0 renv, cenv, out : List (Heading r)} -> (atoms : Atoms {r} renv cenv out) -> (fs : List (Attribute r))
             -> Lookup (Proj {r} out fs)
projPosFields _ [] = Found ProjNil
projPosFields atoms (MkAttribute (Positional a j) t :: fs) =
  case (lookupAtomCol atoms a j t, projPosFields atoms fs) of
    (Found e, Found rest) => Found (ProjCons e rest)
    _ => Missing
projPosFields _ (MkAttribute (Authored _) _ :: _) = Missing

-- Read atom `i`'s attributes back from `bHead` (at row 0 of `bHead :: cenv`).
readAtomFromB : {0 cenv : List (Heading r)} -> (bHead : Heading r) -> (atomIdx, j : Nat) -> (fs : List (Attribute r))
             -> Lookup (Proj {r} (bHead :: cenv) fs)
readAtomFromB _ _ _ [] = Found ProjNil
readAtomFromB bHead atomIdx j (MkAttribute _ t :: fs) = case lookupColNamed bHead (Positional atomIdx j) of
  ColFound t' col => case decEq t' t of
    Yes Refl => mapLookup (ProjCons (ECol (MkRowIx Z Refl) col)) (readAtomFromB bHead atomIdx (S j) fs)
    No _ => Missing
  ColMissing => Missing

-- Row-only substitution reading every atom row of `atoms` from `bHead` (row 0) and keeping `cenv` at rows 1..
fromBSubst : {0 cenv : List (Heading r)} -> (bHead : Heading r) -> (i : Nat) -> (atoms : Atoms {r} renv cenv out)
          -> Lookup (RowSub {r} out (bHead :: cenv))
fromBSubst _ _ AtomsNil = Found (RThin (Drop ThinId))
fromBSubst bHead i (AtomsSnoc rest a) = case atomHeadingOf a of
  MkHeadingOf ah => case (readAtomFromB {cenv} bHead i 0 (attributes ah), fromBSubst bHead (S i) rest) of
    (Found pHere, Found sRest) => Found (RRow pHere sRest)
    _ => Missing
fromBSubst bHead i (AtomsBuiltin rest b hd) = case builtinHeadOf b hd of
  MkHeadingOf bh => case (readAtomFromB {cenv} bHead i 0 (attributes bh), fromBSubst bHead (S i) rest) of
    (Found pHere, Found sRest) => Found (RRow pHere sRest)
    _ => Missing

record BindingOfAtoms (0 r : Roster) (cenv : List (Heading r)) (out : List (Heading r)) where
  constructor MkBindingOfAtoms
  bHead : Heading r
  toB   : Proj {r} out (attributes bHead)
  fromB : RowSub {r} out (bHead :: cenv)

-- Build a binding heading carrying every attribute of every atom in `atoms`, plus projections to and from it.
bindingOfAtoms : {0 renv, cenv, out : List (Heading r)} -> (atoms : Atoms {r} renv cenv out)
              -> Lookup (BindingOfAtoms r cenv out)
bindingOfAtoms atoms =
  case mkHeading (atomsPosAttrs 0 atoms) of
    AttributeTwice _ => Missing
    HeadingOk bHead _ =>
      case (projPosFields atoms (attributes bHead), fromBSubst bHead 0 atoms) of
        (Found pB, Found fromB) => Found (MkBindingOfAtoms bHead pB fromB)
        _ => Missing

-- Split conjuncts over `(l :: rest)` into those reading only `rest` (not row 0) and those reading row 0 (`l`).
splitRow0 : List (Expr {r} (l :: rest) TyBool) -> (List (Expr {r} rest TyBool), List (Expr {r} (l :: rest) TyBool))
splitRow0 [] = (Prelude.Nil, Prelude.Nil)
splitRow0 (c :: cs) =
  let (noL, withL) = splitRow0 cs in
  case strengthenExpr (Thinned (Drop ThinId)) c of
    Strong c' => (c' :: noL, withL)
    ReadsDropped => (noL, c :: withL)

-- Whether an outer expression (strengthened out of `row0`) is a simple total value safe and cheap to equate
-- transitively in `otherSel` before correlating `AtomLet 0`.
mutual
  isTransitiveOuter : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r}
                   -> Expr {r} ctx tp -> Bool
  isTransitiveOuter (ECol _ _) = True
  isTransitiveOuter (EParam _ _) = True
  isTransitiveOuter (EClaim _) = True
  isTransitiveOuter (ELit _ _) = True
  isTransitiveOuter ETransactionTime = True
  isTransitiveOuter (ESumField x _ _ _) = isTransitiveOuter x
  isTransitiveOuter (ESumTag _ x) = isTransitiveOuter x
  isTransitiveOuter (EApply (FnAtBase _ _ _) as) = soleTransitiveOuter as
  isTransitiveOuter (EApply (FnCast a b) as) = relabels a b && soleTransitiveOuter as
  isTransitiveOuter _ = False

  soleTransitiveOuter : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 ts : List (ScalarTy r)}
                     -> Args {r} ctx ts -> Bool
  soleTransitiveOuter (ArgCons x ArgNil) = isTransitiveOuter x
  soleTransitiveOuter _ = False

-- Extract a `row0` (`AtomLet 0`) column position from a bare column or value-preserving relabel.
soleRow0ColPos : {0 r : Roster} -> {0 l : Heading r} -> {0 rest : List (Heading r)} -> {0 ts : List (ScalarTy r)}
              -> Args {r} (l :: rest) ts -> Lookup Nat
soleRow0ColPos (ArgCons (ECol (MkRowIx Z _) col) ArgNil) = Found (colPos col)
soleRow0ColPos _ = Missing

row0ColPos : {0 r : Roster} -> {0 l : Heading r} -> {0 rest : List (Heading r)} -> {0 tp : ScalarTy r}
          -> Expr {r} (l :: rest) tp -> Lookup Nat
row0ColPos (ECol (MkRowIx Z _) col) = Found (colPos col)
row0ColPos (EApply (FnAtBase _ _ _) as) = soleRow0ColPos as
row0ColPos (EApply (FnAsRefinement _ _) as) = soleRow0ColPos as
row0ColPos (EApply (FnCast a b) as) = if relabels a b then soleRow0ColPos as else Missing
row0ColPos _ = Missing

-- Derive transitive outer equalities in `rest` implied by `letSel`: whenever two or more simple total outer
-- expressions (not reading `row0`) are equated via `=` to the same `row0` (`AtomLet 0`) column in `letSel`, emit
-- equalities chaining from the first expression in each `colPos` group (skipping self-equalities and duplicates
-- already present in `existing` in either operand orientation).
transitiveOuterEqs : {0 r : Roster} -> {0 l : Heading r} -> {0 rest : List (Heading r)}
                  -> List (Expr {r} rest TyBool) -> List (Expr {r} (l :: rest) TyBool)
                  -> List (Expr {r} rest TyBool)
transitiveOuterEqs existing letSel =
  let entries = concatMap extractEntry (concatMap conjuncts letSel)
      groups = groupByCol entries
      initSeen = concatMap conjuncts existing in
  reverse (snd (foldl emitGroup (initSeen, Prelude.Nil) groups))
  where
    extractArgs : (ts : List (ScalarTy r)) -> Args {r} (l :: rest) ts -> List (Nat, AnyExpr {r} rest)
    extractArgs [ta, tb] (ArgCons a (ArgCons b ArgNil)) =
      case (row0ColPos a, strengthenExpr (Thinned (Drop ThinId)) b) of
        (Found colIdx, Strong b') =>
          if isTransitiveOuter b' then [(colIdx, MkAnyExpr tb b')] else Prelude.Nil
        _ => case (row0ColPos b, strengthenExpr (Thinned (Drop ThinId)) a) of
          (Found colIdx, Strong a') =>
            if isTransitiveOuter a' then [(colIdx, MkAnyExpr ta a')] else Prelude.Nil
          _ => Prelude.Nil
    extractArgs _ _ = Prelude.Nil

    extractEntry : Expr {r} (l :: rest) TyBool -> List (Nat, AnyExpr {r} rest)
    extractEntry (EApply f@(FnCompare CmpEq _) as) = extractArgs (paramList (scalarSig f)) as
    extractEntry _ = Prelude.Nil

    sameAnyExpr : AnyExpr {r} rest -> AnyExpr {r} rest -> Bool
    sameAnyExpr (MkAnyExpr t1 e1) (MkAnyExpr t2 e2) = case decEq t1 t2 of
      Yes Refl => exprEq e1 e2
      No _ => False

    addToGroup : Nat -> AnyExpr {r} rest -> List (Nat, List (AnyExpr {r} rest)) -> List (Nat, List (AnyExpr {r} rest))
    addToGroup k e [] = [(k, [e])]
    addToGroup k e ((k', es) :: gs) =
      if k == k'
        then (k', if any (sameAnyExpr e) es then es else es ++ [e]) :: gs
        else (k', es) :: addToGroup k e gs

    groupByCol : List (Nat, AnyExpr {r} rest) -> List (Nat, List (AnyExpr {r} rest))
    groupByCol = foldl (\acc, (k, e) => addToGroup k e acc) Prelude.Nil

    buildEqPair : AnyExpr {r} rest -> AnyExpr {r} rest -> Lookup (Expr {r} rest TyBool, Expr {r} rest TyBool)
    buildEqPair a b =
      if sameAnyExpr a b then Missing
      else case (compareMet CmpEq a b, compareMet CmpEq b a) of
        (Found fwd, Found rev) => Found (fwd, rev)
        _ => Missing

    emitOne : (List (Expr {r} rest TyBool), List (Expr {r} rest TyBool))
           -> AnyExpr {r} rest -> AnyExpr {r} rest
           -> (List (Expr {r} rest TyBool), List (Expr {r} rest TyBool))
    emitOne st@(seen, acc) e0 ei = case buildEqPair e0 ei of
      Missing => st
      Found (fwd, rev) =>
        if any (\c => exprEq c fwd || exprEq c rev) seen
          then st
          else (fwd :: seen, fwd :: acc)

    emitGroup : (List (Expr {r} rest TyBool), List (Expr {r} rest TyBool))
             -> (Nat, List (AnyExpr {r} rest))
             -> (List (Expr {r} rest TyBool), List (Expr {r} rest TyBool))
    emitGroup st (_, []) = st
    emitGroup st (_, [_]) = st
    emitGroup st (_, e0 :: restEs) = foldl (\s, ei => emitOne s e0 ei) st restEs

-- Result of weakening a `post` atom list's correlation context by inserting one atom heading `ah` at the top of `preO`.
record WeakenedAtoms (0 r : Roster) (renv : List (Heading r)) (ah : Heading r) (preO : List (Heading r)) (postO : List (Heading r)) where
  constructor MkWeakenedAtoms
  0 newPostO : List (Heading r)
  newPostA   : Atoms {r} renv (ah :: preO) newPostO
  thPost     : Thin {r} postO newPostO

weakenAtomsCenv : {0 r : Roster} -> {0 renv, preO, postO : List (Heading r)} -> {0 ah : Heading r}
               -> Atoms {r} renv preO postO -> WeakenedAtoms r renv ah preO postO
weakenAtomsCenv AtomsNil = MkWeakenedAtoms (ah :: preO) AtomsNil (Drop ThinId)
weakenAtomsCenv (AtomsSnoc rs x) =
  let MkWeakenedAtoms _ na th = weakenAtomsCenv rs in
  MkWeakenedAtoms _ (AtomsSnoc na (instAtom ThinId (SubstThin (Drop ThinId)) NoParams NoRows x)) (Keep th)
weakenAtomsCenv (AtomsBuiltin rs b hd) =
  let MkWeakenedAtoms _ na th = weakenAtomsCenv rs in
  MkWeakenedAtoms _ (AtomsBuiltin na (thinBuiltin th b) hd) (Keep th)

-- Partition `atoms` into `pre` (where `isPost rulePos == False`) and `post` (where `isPost rulePos == True`).
record SplitAtoms (0 r : Roster) (renv : List (Heading r)) (cenv : List (Heading r)) (out : List (Heading r)) where
  constructor MkSplitAtoms
  0 preOut  : List (Heading r)
  preAtoms  : Atoms {r} renv cenv preOut
  0 postOut : List (Heading r)
  postAtoms : Atoms {r} renv preOut postOut
  toSplit   : RowSub {r} out postOut

splitAtomsBy : {0 renv, cenv, out : List (Heading r)} -> (isPost : Nat -> Bool) -> (atoms : Atoms {r} renv cenv out)
            -> Lookup (SplitAtoms r renv cenv out)
splitAtomsBy _ AtomsNil = Found (MkSplitAtoms _ AtomsNil _ AtomsNil (RThin ThinId))
splitAtomsBy isPost (AtomsSnoc rest a) =
  let rulePos = atomsCount rest in
  case splitAtomsBy isPost rest of
    Missing => Missing
    Found (MkSplitAtoms preO preA postO postA sub) =>
      if isPost rulePos
        then
          let thToPre : Thin {r} cenv preO = atomsThin preA
              a' = instAtom ThinId (SubstThin thToPre) NoParams NoRows a in
          case atomHeadingOf a' of
            MkHeadingOf ah =>
              Found (MkSplitAtoms preO preA (ah :: postO) (AtomsSnoc postA a')
                      (RRow (identityProj {ctx = postO} ah) (thinRowSub (Drop ThinId) sub)))
        else
          case atomHeadingOf a of
            MkHeadingOf ah =>
              let MkWeakenedAtoms postO' postA' thPost = weakenAtomsCenv {ah} postA
                  sub' = thinRowSub thPost sub
                  row0 = thinProj (atomsThin postA') (identityProj {ctx = preO} ah) in
              Found (MkSplitAtoms (ah :: preO) (AtomsSnoc preA a) postO' postA' (RRow row0 sub'))
splitAtomsBy _ (AtomsBuiltin _ _ _) = Missing

--------------------------------------------------------------------------------------------------------------------
-- Swapping the top two Lets when the inner Let's bound does not reference the outer Let

-- Structural witness that two relation environments agree except for swapping one adjacent pair.
data SwapEnv : List (Heading r) -> List (Heading r) -> Type where
  SwapHere  : SwapEnv {r} (l2 :: l1 :: renv) (l1 :: l2 :: renv)
  SwapUnder : SwapEnv {r} xs ys -> SwapEnv {r} (x :: xs) (x :: ys)

swapIx : SwapEnv {r} xs ys -> LetIx {r} xs h -> LetIx {r} ys h
swapIx SwapHere (MkLetIx Z prf) = MkLetIx (S Z) prf
swapIx SwapHere (MkLetIx (S Z) prf) = MkLetIx Z prf
swapIx SwapHere (MkLetIx (S (S k)) prf) = MkLetIx (S (S k)) prf
swapIx (SwapUnder _) (MkLetIx Z prf) = MkLetIx Z prf
swapIx (SwapUnder s) (MkLetIx (S k) prf) = case swapIx s (MkLetIx k prf) of
  MkLetIx k' prf' => MkLetIx (S k') prf'

mutual
  swapAtom : SwapEnv {r} xs ys -> Atom {r} xs cenv h -> Atom {r} ys cenv h
  swapAtom s (AtomLet hd ix) = AtomLet hd (swapIx s ix)
  swapAtom _ (AtomRel ref) = AtomRel ref
  swapAtom _ (AtomDerived ref) = AtomDerived ref
  swapAtom _ (AtomRows p hd) = AtomRows p hd
  swapAtom _ (AtomValues hd rows) = AtomValues hd rows
  swapAtom _ (AtomCall fn hd args) = AtomCall fn hd args

  swapAtoms : SwapEnv {r} xs ys -> Atoms {r} xs cenv out -> Atoms {r} ys cenv out
  swapAtoms _ AtomsNil = AtomsNil
  swapAtoms s (AtomsSnoc rest a) = AtomsSnoc (swapAtoms s rest) (swapAtom s a)
  swapAtoms s (AtomsBuiltin rest b hd) = AtomsBuiltin (swapAtoms s rest) b hd

  swapRel : SwapEnv {r} xs ys -> Rel {r} xs cenv h -> Rel {r} ys cenv h
  swapRel s (Join hd atoms sel p sb _) = mkJoin hd (swapAtoms s atoms) sel p sb
  swapRel s (GroupBy hd input g _) = mkGroupBy hd (swapRel s input) g
  swapRel s (OrderLimit input spec _) = mkOrderLimit (swapRel s input) spec
  swapRel s (FacetUnion a b rest _) = mkFacetUnion (swapRel s a) (swapRel s b) (swapArms s rest)
  swapRel s (Fix base arm _) = mkFix (swapRel s base) (swapRel (SwapUnder s) arm)
  swapRel s (Let bound body _) = mkLet (swapRel s bound) (swapRel (SwapUnder s) body)
  swapRel s (DJoin k left right out _) = mkDJoin k (swapRel s left) (swapRel s right) out

  swapArms : SwapEnv {r} xs ys -> List (Rel {r} xs cenv h) -> List (Rel {r} ys cenv h)
  swapArms _ [] = Prelude.Nil
  swapArms s (a :: as) = swapRel s a :: swapArms s as

swapTopLets : Rel {r} (l2 :: l1 :: renv) cenv h -> Rel {r} (l1 :: l2 :: renv) cenv h
swapTopLets = swapRel SwapHere

--------------------------------------------------------------------------------------------------------------------
-- Main recursive pass: push closed Let predicates & correlate join-bound unbound Lets

-- Combine two headings `h0` (atom 0) and `h1` (atom 1) into one positional heading `comb`, with projections from
-- `(h0 :: h1 :: cenv)` into `comb` and back from `(comb :: cenv)` to `h0` and `h1`.
record CombinedB (0 r : Roster) (0 cenv : List (Heading r)) (h0, h1 : Heading r) where
  constructor MkCombinedB
  combHead : Heading r
  toComb   : Proj {r} (h0 :: h1 :: cenv) (attributes combHead)
  proj0    : Proj {r} (combHead :: cenv) (attributes h0)
  proj1    : Proj {r} (combHead :: cenv) (attributes h1)

projPairFields : {0 r : Roster} -> {0 cenv : List (Heading r)} -> (h0, h1 : Heading r) -> (fs : List (Attribute r))
              -> Lookup (Proj {r} (h0 :: h1 :: cenv) fs)
projPairFields _ _ [] = Found ProjNil
projPairFields h0 h1 (MkAttribute (Positional Z j) t :: fs) = case lookupColAt h0 j of
  ColFound t' col => case decEq t' t of
    Yes Refl => mapLookup (ProjCons (ECol (MkRowIx Z Refl) col)) (projPairFields h0 h1 fs)
    No _ => Missing
  ColMissing => Missing
projPairFields h0 h1 (MkAttribute (Positional (S Z) j) t :: fs) = case lookupColAt h1 j of
  ColFound t' col => case decEq t' t of
    Yes Refl => mapLookup (ProjCons (ECol (MkRowIx (S Z) Refl) col)) (projPairFields h0 h1 fs)
    No _ => Missing
  ColMissing => Missing
projPairFields _ _ (_ :: _) = Missing

combinedB : {0 r : Roster} -> {0 cenv : List (Heading r)} -> (h0, h1 : Heading r) -> Lookup (CombinedB r cenv h0 h1)
combinedB {cenv} h0 h1 =
  let fs0 = posAttrsOf 0 0 (attributes h0)
      fs1 = posAttrsOf 1 0 (attributes h1) in
  case mkHeading (fs0 ++ fs1) of
    AttributeTwice _ => Missing
    HeadingOk ch _ =>
      case ( projPairFields {cenv} h0 h1 (attributes ch)
           , readAtomFromB {cenv} ch 0 0 (attributes h0)
           , readAtomFromB {cenv} ch 1 0 (attributes h1) ) of
        (Found pComb, Found r0, Found r1) => Found (MkCombinedB ch pComb r0 r1)
        _ => Missing

-- Rebind `postAtoms`'s correlation context from `preOut` to `targetCenv` along `subCenv`, producing the rebound atoms
-- and a substitution from `postOut` to `newPostOut`.
record ReboundAtoms (0 r : Roster) (renv : List (Heading r)) (targetCenv : List (Heading r)) (postOut : List (Heading r)) where
  constructor MkReboundAtoms
  0 newPostOut : List (Heading r)
  newPostAtoms : Atoms {r} renv targetCenv newPostOut
  subPost      : Subst {r} postOut newPostOut

rebindAtomsCenv : {0 r : Roster} -> {0 renv, preOut, targetCenv, postOut : List (Heading r)}
               -> Subst {r} preOut targetCenv -> Atoms {r} renv preOut postOut
               -> ReboundAtoms r renv targetCenv postOut
rebindAtomsCenv subCenv AtomsNil = MkReboundAtoms targetCenv AtomsNil subCenv
rebindAtomsCenv subCenv (AtomsSnoc rest a) =
  let MkReboundAtoms _ na sub = rebindAtomsCenv subCenv rest
      a' = instAtom ThinId subCenv NoParams NoRows a in
  MkReboundAtoms _ (AtomsSnoc na a') (SubstKeep sub)
rebindAtomsCenv subCenv (AtomsBuiltin rest b hd) =
  let MkReboundAtoms _ na sub = rebindAtomsCenv subCenv rest in
  MkReboundAtoms _ (AtomsBuiltin na (substBuiltin sub b) hd) (SubstKeep sub)

-- Compose a `RowSub xs (bh :: cenv)` with replacing `bh` (row 0) by `pB` over `(comb :: cenv)` and keeping `cenv`.
substIntoB : {0 r : Roster} -> {0 cenv, xs : List (Heading r)} -> {0 bh, comb : Heading r}
          -> Proj {r} (comb :: cenv) (attributes bh) -> RowSub {r} xs (bh :: cenv)
          -> Subst {r} xs (comb :: cenv)
substIntoB pB s = go s
  where
    applyB : Subst {r} (bh :: cenv) (comb :: cenv)
    applyB = SubstRow pB (SubstThin (Drop ThinId))

    go : {0 zs : List (Heading r)} -> RowSub {r} zs (bh :: cenv) -> Subst {r} zs (comb :: cenv)
    go (RThin ThinId) = applyB
    go (RThin (Drop t)) = SubstThin (Drop t)
    go (RThin (Keep t)) = SubstRow pB (SubstThin (Drop t))
    go (RRow p rest) = SubstRow (substProj applyB p) (go rest)

-- Wrap `bound'` with residual predicates `remOverB` over `(l :: bOther :: cenv)` when `remOverB` is non-empty.
withResidual : {0 renv, cenv : List (Heading r)} -> {0 bOther : Heading r} -> (l : Heading r)
            -> Rel {r} renv (bOther :: cenv) l -> List (Expr {r} (l :: bOther :: cenv) TyBool)
            -> Rel {r} renv (bOther :: cenv) l
withResidual _ bound' [] = bound'
withResidual {bOther} {cenv} l bound' rem =
  mkLet bound' (mkJoin l (AtomsSnoc AtomsNil (AtomLet l (MkLetIx Z Refl))) rem (identityProj {ctx = bOther :: cenv} l) BagHead)

improvedFor : PushMode -> CorrelationKind -> (Nat, Nat) -> (Nat, Nat) -> Bool
improvedFor DeltaPush DeltaUnionCorrelation s2 s0 = fst s2 <= fst s0
improvedFor DeltaPush GeneralCorrelation s2 s0 = improvedScore s2 s0
improvedFor ReadPush DeltaUnionCorrelation s2 s0 = fst s2 <= fst s0
improvedFor ReadPush GeneralCorrelation s2 s0 = fst s2 < fst s0

improvedSink : PushMode -> (Nat, Nat) -> (Nat, Nat) -> Bool
improvedSink DeltaPush sCand sOrig = improvedScore sCand sOrig
improvedSink ReadPush sCand sOrig = fst sCand < fst sOrig

step2Needed : PushMode -> (Nat, Nat) -> Bool
step2Needed DeltaPush s = hasUnpinnedOrUnbound s
step2Needed ReadPush s = fst s > 0

mutual
  -- Correlate `bound` into a single `Join` (which reads `AtomLet 0` once alongside other atoms) producing a `DJoin DInner`
  -- of the exact same heading `hd` (as a `BagHead` chain), or `Missing` if correlating does not satisfy `improvedFor`.
  correlateJoin : {0 r : Roster} -> {0 renv, cenv, out : List (Heading r)} -> {0 l : Heading r} -> {hd : Heading r}
               -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> CorrelationKind -> Rel {r} renv cenv l -> (Nat, Nat)
               -> Atoms {r} (l :: renv) cenv out -> List (Expr {r} out TyBool) -> Proj {r} out (attributes hd)
               -> Lookup (Rel {r} renv cenv hd)
  correlateJoin _ Z _ _ _ _ _ _ _ _ _ _ = Missing
  correlateJoin mode (S fuel) deps env lp cp corrKind bound sBound atoms sel proj =
    case extractLet0 atoms of
      Missing => Missing
      Found (MkExtracted otherOut otherAtoms toWithL) => case otherAtoms of
        AtomsNil => Missing
        _ =>
          let isDeltaUnion = case corrKind of { DeltaUnionCorrelation => True; GeneralCorrelation => False } in
          if isDeltaUnion && not (atomsAreDeltaOnly otherAtoms)
            then Missing
            else
              let subL = toSubst toWithL
                  selWithL = map (substExpr subL) sel
                  projWithL = substProj subL proj
                  (otherSel0, letSel) = splitRow0 selWithL
                  otherSel = otherSel0 ++ transitiveOuterEqs otherSel0 letSel in
              case bindingOfAtoms otherAtoms of
                Missing => Missing
                Found (MkBindingOfAtoms bOther pbOther fromBOther) =>
                  let left0 = mkJoin bOther otherAtoms otherSel pbOther BagHead
                      nOther = atomsCount otherAtoms in
                  -- If some (but not all) other atoms are unreached without `bound` (e.g. a table keyed strictly on an
                  -- aggregate output of `bound`), split `otherAtoms` into `pre` (reached) -> `bound'` -> `post` (unreached).
                  if not isDeltaUnion && nOther > 1
                    then
                      let unreached = unreachedAtoms deps left0 in
                      if not (null unreached) && length unreached < nOther
                        then correlateSplit mode fuel deps env lp cp bound sBound otherAtoms otherSel letSel projWithL unreached
                        else correlateDirect mode fuel deps env lp cp corrKind bound sBound bOther left0 (toSubst fromBOther) letSel projWithL
                    else correlateDirect mode fuel deps env lp cp corrKind bound sBound bOther left0 (toSubst fromBOther) letSel projWithL

  -- Phase 1 (top-down): push guaranteed fixed (`cenv`/param/literal/claim) predicates from outer `Let` bodies down into
  -- their unbound or unpinned `bound` relations BEFORE any lateral correlation splits a `Join` into `DJoin DInner` steps.
  -- This ensures a nested stack of `Let`s inside a `GroupBy` or `NOT EXISTS` all receive outer correlation keys together.
  pushTopDown : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
             -> Nat -> Dependencies -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv h -> (Bool, Rel {r} renv cenv h)
  pushTopDown Z _ _ _ q = (False, q)
  pushTopDown (S fuel) _ _ _ q@(Join _ _ _ _ _ _) = (False, q)
  pushTopDown (S fuel) deps lp cp q@(GroupBy hd input g _) =
    let (ch, input') = pushTopDown fuel deps lp cp input in
    if ch then (True, mkGroupBy hd input' g) else (False, q)
  pushTopDown (S fuel) deps lp cp q@(OrderLimit input spec _) =
    let (ch, input') = pushTopDown fuel deps lp cp input in
    if ch then (True, mkOrderLimit input' spec) else (False, q)
  pushTopDown (S fuel) deps lp cp q@(FacetUnion a b rest _) =
    let (ca, a') = pushTopDown fuel deps lp cp a
        (cb, b') = pushTopDown fuel deps lp cp b
        (cr, rest') = pushTopDownArms fuel deps lp cp rest in
    if ca || cb || cr then (True, mkFacetUnion a' b' rest') else (False, q)
  pushTopDown (S fuel) deps lp cp q@(Fix base arm _) =
    let (cb, base') = pushTopDown fuel deps lp cp base
        bp = relIsDynPinnedIn lp cp base'
        (ca, arm') = pushTopDown fuel deps (bp :: lp) cp arm in
    if cb || ca then (True, mkFix base' arm') else (False, q)
  pushTopDown (S fuel) deps lp cp q@(DJoin k left right out _) =
    let (cl, left') = pushTopDown fuel deps lp cp left
        leftPinned = relIsDynPinnedIn lp cp left'
        (cr, right') = pushTopDown fuel deps lp (leftPinned :: cp) right in
    if cl || cr then (True, mkDJoin k left' right' out) else (False, q)
  pushTopDown (S fuel) deps lp cp q@(Let bound body _) =
    let (ch1, bound1) = case headingOfRel bound of
          MkHeadingOf l => case letPredsFor 0 l body of
            Uses ps@(_ :: _) =>
              let s0 = (unboundTableCount deps bound, unpinnedTableCountIn lp cp bound) in
              if not (hasUnpinnedOrUnbound s0) then (False, bound)
              else
                let (bPushed, _) = pushPreds ps bound
                    (_, bDown) = pushTopDown fuel deps lp cp bPushed
                    s1 = (unboundTableCount deps bDown, unpinnedTableCountIn lp cp bDown) in
                if improvedScore s1 s0 then (True, bDown) else (False, bound)
            _ => (False, bound)
        (cb, bound2) = if ch1 then (True, bound1) else pushTopDown fuel deps lp cp bound1
        bp = relIsDynPinnedIn lp cp bound2
        (cy, body2) = pushTopDown fuel deps (bp :: lp) cp body in
    if ch1 || cb || cy then (True, mkLet bound2 body2) else (False, q)

  pushTopDownArms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
                 -> Nat -> Dependencies -> List RowPinStatus -> List RowPinStatus -> List (Rel {r} renv cenv h) -> (Bool, List (Rel {r} renv cenv h))
  pushTopDownArms _ _ _ _ [] = (False, Prelude.Nil)
  pushTopDownArms fuel deps lp cp (a :: as) =
    let (ca, a') = pushTopDown fuel deps lp cp a
        (cas, as') = pushTopDownArms fuel deps lp cp as in
    (ca || cas, a' :: as')

  -- Direct single-step correlation: `DJoin DInner left0 right' (InnerOut hd pOut)`.
  correlateDirect : {0 r : Roster} -> {0 renv, cenv, otherOut : List (Heading r)} -> {0 l : Heading r} -> {hd : Heading r}
                 -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> CorrelationKind -> Rel {r} renv cenv l -> (Nat, Nat)
                 -> (bOther : Heading r) -> Rel {r} renv cenv bOther -> Subst {r} otherOut (bOther :: cenv)
                 -> List (Expr {r} (l :: otherOut) TyBool) -> Proj {r} (l :: otherOut) (attributes hd)
                 -> Lookup (Rel {r} renv cenv hd)
  correlateDirect mode fuel deps env lp cp corrKind bound sBound bOther left0 fromBOther letSel projWithL =
    let letSelOverB = map (substExpr (SubstKeep fromBOther)) letSel
        boundLifted = thinRel (Drop ThinId) bound
        leftPinned = relIsDynPinnedIn lp cp left0
        cp' = leftPinned :: cp
        (bound1, remOverB) = pushPreds letSelOverB boundLifted
        (_, bound1d) = pushTopDown fuel deps lp cp' bound1
        (_, bound2) = sweepRel mode fuel deps env lp cp' bound1d
        s2 = (unboundTableCount deps bound2, unpinnedTableCountIn lp cp' bound2) in
    if maskHas (relMask bound2) 0 && improvedFor mode corrKind s2 sBound
      then case headingOfRel bound2 of
        MkHeadingOf l =>
          let right' = withResidual l bound2 remOverB
              pOut = substProj (SubstKeep fromBOther) projWithL in
          Found (mkDJoin DInner left0 right' (InnerOut hd pOut))
      else Missing

  -- Two-step correlation when `post` atoms depend on `bound`'s output:
  -- `DJoin DInner (DJoin DInner preJoin bound') postJoin (InnerOut hd (identityProj hd))`.
  correlateSplit : {0 r : Roster} -> {0 renv, cenv, otherOut : List (Heading r)} -> {0 l : Heading r} -> {hd : Heading r}
                -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv l -> (Nat, Nat)
                -> Atoms {r} renv cenv otherOut -> List (Expr {r} otherOut TyBool)
                -> List (Expr {r} (l :: otherOut) TyBool) -> Proj {r} (l :: otherOut) (attributes hd)
                -> List Nat -> Lookup (Rel {r} renv cenv hd)
  correlateSplit {cenv} {hd} mode fuel deps env lp cp bound sBound otherAtoms otherSel letSel projWithL unreached =
    case splitAtomsBy (\i => elem i unreached) otherAtoms of
      Missing => Missing
      Found (MkSplitAtoms preOut preAtoms postOut postAtoms toSplit) =>
        case (preAtoms, postAtoms) of
          (AtomsNil, _) => Missing
          (_, AtomsNil) => Missing
          _ =>
            let subSplit = toSubst toSplit
                otherSelS = map (substExpr subSplit) otherSel
                letSelS = map (substExpr (SubstKeep subSplit)) letSel
                projS = substProj (SubstKeep subSplit) projWithL
                thPre : Thin {r} preOut postOut = atomsThin postAtoms
                (preSel, postOtherSel) = partitionThin thPre otherSelS
                -- Conjuncts of `letSelS` reading only `(l :: preOut)` push into `bound`; the rest filter `postJoin`.
                (forBound, forPost) = partitionThin (Keep thPre) letSelS in
            case (headingOfRel bound, bindingOfAtoms preAtoms) of
              (MkHeadingOf l, Found (MkBindingOfAtoms bPre pbPre fromBPre)) =>
                let preJoin = mkJoin bPre preAtoms preSel pbPre BagHead
                    prePinned = relIsDynPinnedIn lp cp preJoin
                    cp' = prePinned :: cp
                    forBoundOverB = map (substExpr (SubstKeep (toSubst fromBPre))) forBound
                    boundLifted = thinRel (Drop ThinId) bound
                    (bound1, remBound) = pushPreds forBoundOverB boundLifted
                    (_, bound1d) = pushTopDown fuel deps lp cp' bound1
                    (_, bound2) = sweepRel mode fuel deps env lp cp' bound1d
                    s2 = (unboundTableCount deps bound2, unpinnedTableCountIn lp cp' bound2) in
                if maskHas (relMask bound2) 0 && improvedFor mode GeneralCorrelation s2 sBound
                  then
                    let right1 = withResidual l bound2 remBound in
                    case combinedB {cenv} l bPre of
                      Missing => Missing
                      Found (MkCombinedB bPreL pPreL projL projPre) =>
                        let step1 = mkDJoin DInner preJoin right1 (InnerOut bPreL pPreL)
                            fromPreToBL : Subst {r} preOut (bPreL :: cenv) = substIntoB projPre fromBPre
                            MkReboundAtoms postOut2 postAtoms2 subPost = rebindAtomsCenv fromPreToBL postAtoms
                            lInPostOut2 : Proj {r} postOut2 (attributes l) = thinProj (atomsThin postAtoms2) projL
                            subWithL : Subst {r} (l :: postOut) postOut2 = SubstRow lInPostOut2 subPost
                            postSel = map (substExpr subPost) postOtherSel ++ map (substExpr subWithL) forPost
                            projFinal = substProj subWithL projS
                            postJoin = mkJoin hd postAtoms2 postSel projFinal BagHead in
                        Found (mkDJoin DInner step1 postJoin (InnerOut hd (identityProj {ctx = bPreL :: cenv} hd)))
                  else Missing
              _ => Missing
    where
      partitionThin : {0 a, b : List (Heading r)} -> Thin {r} a b -> List (Expr {r} b TyBool)
                   -> (List (Expr {r} a TyBool), List (Expr {r} b TyBool))
      partitionThin _ [] = (Prelude.Nil, Prelude.Nil)
      partitionThin t (e :: es) =
        let (ls, rs) = partitionThin t es in
        case strengthenExpr (Thinned t) e of
          Strong e' => (e' :: ls, rs)
          ReadsDropped => (ls, e :: rs)

  -- Lift outer `Let`s from the left side of a `DJoin` above the `DJoin` (`(let b in y) ▷_k r ≡ let b in (y ▷_k r')`),
  -- preserving `Plan.Rel`'s invariant that a `DJoin` chain rests on a `Join`/`DJoin` base rather than a `Let`.
  liftLeftLets : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, rh, o : Heading r}
              -> (k : DKind) -> Rel {r} renv cenv l -> Rel {r} renv (l :: cenv) rh -> DOut {r} k cenv l rh o -> Rel {r} renv cenv o
  liftLeftLets k (Let b y _) right out = mkLet b (liftLeftLets k y (thinLets (Drop ThinId) right) out)
  liftLeftLets k left right out = mkDJoin k left right out

  -- Replace the base `Join` of a tested/stepped chain reading `AtomLet 0` with a correlated `DJoin DInner`.
  correlateInChain : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, h : Heading r}
                  -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> CorrelationKind -> Rel {r} renv cenv l -> (Nat, Nat) -> Rel {r} (l :: renv) cenv h
                  -> Lookup (Rel {r} renv cenv h)
  correlateInChain _ Z _ _ _ _ _ _ _ _ = Missing
  correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound (Join hd atoms sel proj BagHead _) =
    correlateJoin mode (S fuel) deps env lp cp corrKind bound sBound atoms sel proj
  correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound (Join hd atoms sel proj SetHead _) =
    case correlateJoin mode (S fuel) deps env lp cp corrKind bound sBound atoms sel proj of
      Found dj => Found (mkLet dj (mkJoin hd (AtomsSnoc AtomsNil (AtomLet hd (MkLetIx Z Refl))) Prelude.Nil (identityProj {ctx = cenv} hd) SetHead))
      Missing => Missing
  correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound (DJoin DSemi left right SemiOut _) =
    case dropLet right of
      Dropped right' => mapLookup (\left' => liftLeftLets DSemi left' right' SemiOut)
                          (correlateInChain mode fuel deps env lp cp corrKind bound sBound left)
      ReadsLet => Missing
  correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound (DJoin DAnti left right AntiOut _) =
    case dropLet right of
      Dropped right' => mapLookup (\left' => liftLeftLets DAnti left' right' AntiOut)
                          (correlateInChain mode fuel deps env lp cp corrKind bound sBound left)
      ReadsLet => Missing
  correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound (DJoin DMark left right out _) =
    case dropLet right of
      Dropped right' => mapLookup (\left' => liftLeftLets DMark left' right' out)
                          (correlateInChain mode fuel deps env lp cp corrKind bound sBound left)
      ReadsLet => Missing
  correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound (DJoin DInner left right out _) =
    case dropLet right of
      Dropped right' => mapLookup (\left' => liftLeftLets DInner left' right' out)
                          (correlateInChain mode fuel deps env lp cp corrKind bound sBound left)
      ReadsLet => Missing
  correlateInChain _ _ _ _ _ _ _ _ _ _ = Missing

  -- Correlate an unbound/unpinned `Let bound body` into its single reading `Join` (directly, under a tested `Let` chain,
  -- under a `GroupBy`, under an `OrderLimit`, or commuting past an independent inner `Let`).
  correlateInBody : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, h : Heading r}
                 -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> CorrelationKind -> Rel {r} renv cenv l -> (Nat, Nat) -> Rel {r} (l :: renv) cenv h
                 -> Lookup (Rel {r} renv cenv h)
  correlateInBody _ Z _ _ _ _ _ _ _ _ = Missing
  correlateInBody mode (S fuel) deps env lp cp corrKind bound sBound (Join hd atoms sel proj BagHead _) =
    correlateJoin mode (S fuel) deps env lp cp corrKind bound sBound atoms sel proj
  correlateInBody mode (S fuel) deps env lp cp corrKind bound sBound (Join hd atoms sel proj SetHead _) =
    case correlateJoin mode (S fuel) deps env lp cp corrKind bound sBound atoms sel proj of
      Found dj => Found (mkLet dj (mkJoin hd (AtomsSnoc AtomsNil (AtomLet hd (MkLetIx Z Refl))) Prelude.Nil (identityProj {ctx = cenv} hd) SetHead))
      Missing => Missing
  correlateInBody mode (S fuel) deps env lp cp corrKind bound sBound dj@(DJoin _ _ _ _ _) =
    correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound dj
  correlateInBody mode (S fuel) deps env lp cp corrKind bound sBound (Let chain body2 _) =
    -- Case 1: `AtomLet 0` is read only inside `chain` (not in `body2`, which reads `chain` at let 0 and outer at let 1).
    let case2 = case dropLet chain of
          Dropped chain' =>
            let gChain = relGradeIn env chain'
                cPinned = relIsDynPinnedIn lp cp chain' in
            mapLookup (mkLet chain') (correlateInBody mode fuel deps (gChain :: env) (cPinned :: lp) cp corrKind (thinLets (Drop ThinId) bound) sBound (swapTopLets body2))
          ReadsLet => Missing in
    case dropOuterLet body2 of
      Dropped body2' => case correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound chain of
        Found chain' => Found (mkLet chain' body2')
        Missing => case2
      ReadsLet => case2
  correlateInBody mode (S fuel) deps env lp cp corrKind bound sBound (GroupBy hd input g _) =
    mapLookup (\i' => mkGroupBy hd i' g) (correlateInChain mode (S fuel) deps env lp cp corrKind bound sBound input)
  correlateInBody mode (S fuel) deps env lp cp corrKind bound sBound (OrderLimit input spec _) =
    mapLookup (\i' => mkOrderLimit i' spec) (correlateInBody mode fuel deps env lp cp corrKind bound sBound input)
  correlateInBody _ _ _ _ _ _ _ _ _ _ = Missing

  -- Sink an unbound/unpinned total `Let bound body` into the subterm(s) of `body` that actually read `AtomLet 0` (such
  -- as the correlated right side of a `DJoin`, an inner `Let` bound/body, or arms of a `FacetUnion`) so `bound` enters
  -- the correlation scope binding its keys. Accepted only when `improvedSink` holds.
  sinkUnboundLet : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, h : Heading r}
                -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv l -> Rel {r} (l :: renv) cenv h
                -> Lookup (Rel {r} renv cenv h)
  sinkUnboundLet _ Z _ _ _ _ _ _ = Missing
  sinkUnboundLet mode (S fuel) deps env lp cp bound body =
    case body of
      DJoin k left right out _ => case dropLet left of
        Dropped left' =>
          let leftPinned = relIsDynPinnedIn lp cp left'
              cp' = leftPinned :: cp
              (_, right0) = pushTopDown fuel deps lp cp' (mkLet (thinRel (Drop ThinId) bound) right)
              (_, right') = sweepRel mode fuel deps env lp cp' right0
              cand = mkDJoin k left' right' out in
          accept cand
        ReadsLet => case dropLet right of
          Dropped right' =>
            let (_, left0) = pushTopDown fuel deps lp cp (mkLet bound left)
                (_, left') = sweepRel mode fuel deps env lp cp left0
                cand = liftLeftLets k left' right' out in
            accept cand
          ReadsLet => Missing
      Let b2 y2 _ => case dropOuterLet y2 of
        Dropped y2' =>
          let (_, b20) = pushTopDown fuel deps lp cp (mkLet bound b2)
              (_, b2') = sweepRel mode fuel deps env lp cp b20
              cand = mkLet b2' y2' in
          accept cand
        ReadsLet => case dropLet b2 of
          Dropped b2' =>
            let gB2 = relGradeIn env b2'
                b2Pinned = relIsDynPinnedIn lp cp b2'
                (_, y20) = pushTopDown fuel deps (b2Pinned :: lp) cp (mkLet (thinLets (Drop ThinId) bound) (swapTopLets y2))
                (_, y2') = sweepRel mode fuel deps (gB2 :: env) (b2Pinned :: lp) cp y20
                cand = mkLet b2' y2' in
            accept cand
          ReadsLet => Missing
      FacetUnion a b rest _ =>
        let a' = sinkArm mode fuel deps env lp cp bound a
            b' = sinkArm mode fuel deps env lp cp bound b
            rest' = sinkArms mode fuel deps env lp cp bound rest
            cand = mkFacetUnion a' b' rest' in
        accept cand
      _ => Missing
    where
      accept : Rel {r} renv cenv h -> Lookup (Rel {r} renv cenv h)
      accept cand =
        let orig = mkLet bound body
            sOrig = (unboundTableCount deps orig, unpinnedTableCountIn lp cp orig)
            sCand = (unboundTableCount deps cand, unpinnedTableCountIn lp cp cand) in
        if improvedSink mode sCand sOrig
          then Found cand
          else Missing

  sinkArm : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, h : Heading r}
         -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv l -> Rel {r} (l :: renv) cenv h
         -> Rel {r} renv cenv h
  sinkArm mode fuel deps env lp cp bound arm = case dropLet arm of
    Dropped arm' => arm'
    ReadsLet =>
      let (_, arm0) = pushTopDown fuel deps lp cp (mkLet bound arm) in
      snd (sweepRel mode fuel deps env lp cp arm0)

  sinkArms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, h : Heading r}
          -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv l -> List (Rel {r} (l :: renv) cenv h)
          -> List (Rel {r} renv cenv h)
  sinkArms _ _ _ _ _ _ _ [] = Prelude.Nil
  sinkArms mode fuel deps env lp cp bound (x :: xs) = sinkArm mode fuel deps env lp cp bound x :: sinkArms mode fuel deps env lp cp bound xs

  -- Sink a total `Let bound body` (even when `u0 == 0 && p0 == 0`) through a `DJoin` chain into the correlated right side of a
  -- `DJoin DInner` (`LATERAL`) when `bound` is read ONLY inside that lateral body AND gains a correlation predicate
  -- referencing the lateral row (`maskHas (relMask boundPushed) 0`). This pulls helper CTEs like `ScoredItem` inside
  -- a lateralized `FacetUnion` (`ItemTrait`) so every arm—including nested antijoin CTEs—runs as a point lookup.
  sinkIntoLateral : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, h : Heading r}
                 -> Nat -> Rel {r} renv cenv l -> Rel {r} (l :: renv) cenv h -> Lookup (Rel {r} renv cenv h)
  sinkIntoLateral Z _ _ = Missing
  sinkIntoLateral (S fuel) bound (DJoin DInner left right out _) = case dropLet left of
    Dropped left' =>
      let boundLifted = thinRel (Drop ThinId) bound in
      case headingOfRel boundLifted of
        MkHeadingOf lh => case letPredsFor 0 lh right of
          Uses ps@(_ :: _) =>
            let (boundPushed, _) = pushPreds ps boundLifted in
            if maskHas (relMask boundPushed) 0
              then Found (mkDJoin DInner left' (mkLet boundPushed right) out)
              else Missing
          _ => Missing
    ReadsLet => case dropLet right of
      Dropped right' => mapLookup (\l' => liftLeftLets DInner l' right' out) (sinkIntoLateral fuel bound left)
      ReadsLet => Missing
  sinkIntoLateral (S fuel) bound (DJoin k left right out _) = case dropLet right of
    Dropped right' => mapLookup (\l' => liftLeftLets k l' right' out) (sinkIntoLateral fuel bound left)
    ReadsLet => Missing
  sinkIntoLateral (S fuel) bound (Let b2 y2 _) = case dropOuterLet y2 of
    Dropped y2' => mapLookup (\b2' => mkLet b2' y2') (sinkIntoLateral fuel bound b2)
    ReadsLet => Missing
  sinkIntoLateral _ _ _ = Missing

  -- Exact bag-preserving semijoin inversion for a dynamic-pinned delta (`AtomRows` or pinned `AtomLet`) in `DeltaPush`:
  -- When `DJoin DSemi left (Join _ [deltaAtom] selR _ _) SemiOut` has an unpinned base table in `left`,
  -- `selR` is `Total`, and every crossing conjunct of `selR` is an equality `hr.col_i = e_i(left)`, project
  -- `dRel = SELECT DISTINCT <equated cols of hr> FROM deltaAtom WHERE localSelR` (`SetHead`) and join
  -- `dRel` into `left`'s base `Join` on those exact equalities.
  -- Soundness: `SetHead` collapses equal tuples under PostgreSQL B-tree `=`, so every row of `left` matches 0 rows
  -- of `dRel` iff the semijoin dropped it and exactly 1 row of `dRel` iff the semijoin kept it (exact bag bijection).
  invertDeltaSemijoin : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 b, rh : Heading r}
                     -> Dependencies -> List RowPinStatus -> List RowPinStatus
                     -> Rel {r} renv cenv b -> Rel {r} renv (b :: cenv) rh
                     -> Lookup (Rel {r} renv cenv b)
  invertDeltaSemijoin deps lp cp left right@(Join _ (AtomsSnoc AtomsNil atomR) selR _ _ _) =
    if not (all (\e => isTotalGrade (exprGrade e)) selR) then Missing
    else if unpinnedTableCountIn lp cp left == 0 then Missing
    else case atomR of
      AtomRows src hr => invertWith hr (AtomRows src hr) selR
      AtomLet hr ix => case indexList (letPos ix) lp of
        Found RowDyn => invertWith hr (AtomLet hr ix) selR
        _ => Missing
      _ => Missing
    where
      nubNats : List Nat -> List Nat
      nubNats [] = []
      nubNats (x :: xs) = if elem x xs then nubNats xs else x :: nubNats xs

      traverseLookup : (a -> Lookup t) -> List a -> Lookup (List t)
      traverseLookup _ [] = Found []
      traverseLookup f (x :: xs) = case (f x, traverseLookup f xs) of
        (Found y, Found ys) => Found (y :: ys)
        _ => Missing

      rPlainCol : {0 hr0 : Heading r} -> {0 tp : ScalarTy r} -> Expr {r} (hr0 :: b :: cenv) tp -> Lookup Nat
      rPlainCol (ECol (MkRowIx Z Refl) col) = Found (colPos col)
      rPlainCol _ = Missing

      classifyEqArgs : (hr0 : Heading r) -> (ts : List (ScalarTy r)) -> Args {r} (hr0 :: b :: cenv) ts
                    -> Lookup (Nat, AnyExpr {r} (b :: cenv))
      classifyEqArgs _ [ta, tb] (ArgCons lhs (ArgCons rhs ArgNil)) =
        case (rPlainCol lhs, strengthenExpr (Thinned (Drop ThinId)) rhs) of
          (Found p, Strong rhs') => Found (p, MkAnyExpr tb rhs')
          _ => case (rPlainCol rhs, strengthenExpr (Thinned (Drop ThinId)) lhs) of
            (Found p, Strong lhs') => Found (p, MkAnyExpr ta lhs')
            _ => Missing
      classifyEqArgs _ _ _ = Missing

      classifyOne : (hr0 : Heading r) -> Expr {r} (hr0 :: b :: cenv) TyBool
                 -> Lookup (Either (Expr {r} (hr0 :: cenv) TyBool) (Nat, AnyExpr {r} (b :: cenv)))
      classifyOne hr0 c =
        case strengthenExpr (Thinned (Keep (Drop ThinId))) c of
          Strong cLocal => Found (Left cLocal)
          ReadsDropped => case c of
            EApply f@(FnCompare CmpEq _) as =>
              mapLookup Right (classifyEqArgs hr0 (paramList (scalarSig f)) as)
            _ => Missing

      classifyAll : (hr0 : Heading r) -> List (Expr {r} (hr0 :: b :: cenv) TyBool)
                 -> Lookup (List (Expr {r} (hr0 :: cenv) TyBool), List (Nat, AnyExpr {r} (b :: cenv)))
      classifyAll _ [] = Found ([], [])
      classifyAll hr0 (c :: cs) = case (classifyOne hr0 c, classifyAll hr0 cs) of
        (Found (Left loc), Found (ls, es)) => Found (loc :: ls, es)
        (Found (Right eq), Found (ls, es)) => Found (ls, eq :: es)
        _ => Missing

      buildProjD : (hr0 : Heading r) -> (fs : List (Attribute r)) -> Lookup (Proj {r} (hr0 :: cenv) fs)
      buildProjD _ [] = Found ProjNil
      buildProjD hr0 (MkAttribute nm tp :: rest) = case lookupColNamed hr0 nm of
        ColFound tp' col => case decEq tp tp' of
          Yes Refl => mapLookup (ProjCons (ECol (MkRowIx Z Refl) col)) (buildProjD hr0 rest)
          No _ => Missing
        ColMissing => Missing

      buildJoinEq : (hr0 : Heading r) -> (hdD : Heading r) -> (Nat, AnyExpr {r} (b :: cenv)) -> Lookup (Expr {r} (hdD :: b :: cenv) TyBool)
      buildJoinEq hr0 hdD (p, MkAnyExpr rhsTp bExpr) = case indexList p (attributes hr0) of
        Missing => Missing
        Found (MkAttribute nm _) => case lookupColNamed hdD nm of
          ColFound dTp dCol =>
            compareMet CmpEq (MkAnyExpr dTp (ECol (MkRowIx Z Refl) dCol))
                             (MkAnyExpr rhsTp (thinExpr (Drop ThinId) bExpr))
          ColMissing => Missing

      injectIntoBase : (bh, hdD : Heading r) -> List (Expr {r} (hdD :: bh :: cenv) TyBool)
                    -> Rel {r} (hdD :: renv) cenv bh -> Lookup (Rel {r} (hdD :: renv) cenv bh)
      injectIntoBase bh hdD joinPreds (Join _ atomsL selL projL sob _) =
        let atomsL' = AtomsSnoc atomsL (AtomLet hdD (MkLetIx Z Refl))
            selL' = map (thinExpr (Drop ThinId)) selL
            projL' = thinProj (Drop ThinId) projL
            bSub = throughHead atomsL projL
            joinInL = map (substExpr (SubstKeep bSub)) joinPreds in
        Found (mkJoin bh atomsL' (selL' ++ joinInL) projL' sob)
      injectIntoBase bh hdD joinPreds (DJoin DSemi l0 r0 SemiOut _) =
        mapLookup (\l1 => mkDJoin DSemi l1 r0 SemiOut) (injectIntoBase bh hdD joinPreds l0)
      injectIntoBase bh hdD joinPreds (DJoin DAnti l0 r0 AntiOut _) =
        mapLookup (\l1 => mkDJoin DAnti l1 r0 AntiOut) (injectIntoBase bh hdD joinPreds l0)
      injectIntoBase _ _ _ _ = Missing

      invertWith : (hr : Heading r) -> Atom {r} renv cenv hr -> List (Expr {r} (hr :: b :: cenv) TyBool) -> Lookup (Rel {r} renv cenv b)
      invertWith hr dAtom sel = case classifyAll hr (concatMap conjuncts sel) of
        Missing => Missing
        Found (_, []) => Missing
        Found (localSelR, eqPairs@(_ :: _)) =>
          let colPositions = nubNats (map fst eqPairs) in
          case traverseLookup (\p => indexList p (attributes hr)) colPositions of
            Missing => Missing
            Found dAttrs => case mkHeading dAttrs of
              AttributeTwice _ => Missing
              HeadingOk hdD _ =>
                case buildProjD hr (attributes hdD) of
                  Missing => Missing
                  Found projD =>
                    let dRel : Rel {r} renv cenv hdD = mkJoin hdD (AtomsSnoc AtomsNil dAtom) localSelR projD SetHead in
                    case traverseLookup (buildJoinEq hr hdD) eqPairs of
                      Missing => Missing
                      Found joinPreds => case headingOfRel left of
                        MkHeadingOf bh =>
                          case injectIntoBase bh hdD joinPreds (thinLets (Drop ThinId) left) of
                            Missing => Missing
                            Found leftWithD =>
                              let cand = mkLet dRel leftWithD
                                  orig = mkDJoin DSemi left right SemiOut
                                  s0 = (unboundTableCount deps orig, unpinnedTableCountIn lp cp orig)
                                  s1 = (unboundTableCount deps cand, unpinnedTableCountIn lp cp cand) in
                              if improvedScore s1 s0 then Found cand else Missing
  invertDeltaSemijoin _ _ _ _ _ = Missing

  -- Bottom-up pass pushing predicates into unbound/unpinned `Let`s and correlating join-bound unbound/unpinned `Let`s.
  sweepRel : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
          -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> Rel {r} renv cenv h -> (Bool, Rel {r} renv cenv h)
  sweepRel _ Z _ _ _ _ q = (False, q)
  sweepRel _ (S fuel) _ _ _ _ q@(Join _ _ _ _ _ _) = (False, q)
  sweepRel mode (S fuel) deps env lp cp q@(GroupBy hd input g _) =
    let (ch, input') = sweepRel mode fuel deps env lp cp input in
    if ch then (True, mkGroupBy hd input' g) else (False, q)
  sweepRel mode (S fuel) deps env lp cp q@(OrderLimit input spec _) =
    let (ch, input') = sweepRel mode fuel deps env lp cp input in
    if ch then (True, mkOrderLimit input' spec) else (False, q)
  sweepRel mode (S fuel) deps env lp cp q@(FacetUnion a b rest _) =
    let (ca, a') = sweepRel mode fuel deps env lp cp a
        (cb, b') = sweepRel mode fuel deps env lp cp b
        (cr, rest') = sweepArms mode fuel deps env lp cp rest in
    if ca || cb || cr then (True, mkFacetUnion a' b' rest') else (False, q)
  sweepRel mode (S fuel) deps env lp cp q@(Fix base arm _) =
    let (cb, base') = sweepRel mode fuel deps env lp cp base
        bp = relIsDynPinnedIn lp cp base'
        (ca, arm') = sweepRel mode fuel deps (MayRaise :: env) (bp :: lp) cp arm in
    if cb || ca then (True, mkFix base' arm') else (False, q)
  sweepRel mode (S fuel) deps env lp cp q@(DJoin k left right out _) =
    let (cl, left') = sweepRel mode fuel deps env lp cp left
        leftPinned = relIsDynPinnedIn lp cp left'
        (cr, right') = sweepRel mode fuel deps env lp (leftPinned :: cp) right in
    case left' of
      Let _ _ _ => (True, liftLeftLets k left' right' out)
      _ => case (mode, out) of
        (DeltaPush, SemiOut) =>
          case invertDeltaSemijoin deps lp cp left' right' of
            Found inverted => (True, inverted)
            Missing => if cl || cr then (True, mkDJoin DSemi left' right' SemiOut) else (False, q)
        _ => if cl || cr then (True, mkDJoin k left' right' out) else (False, q)
  sweepRel mode (S fuel) deps env lp cp q@(Let bound body _) =
    let (cb, bound0) = sweepRel mode fuel deps env lp cp bound
        gBound = relGradeIn env bound0
        sum0 = unpinnedTablesIn lp cp bound0
        p0 = length sum0.unpinnedTables
        (cy, body0) = sweepRel mode fuel deps (gBound :: env) (rowPinOfSummary sum0 :: lp) cp body
        rebuilt = if cb || cy then mkLet bound0 body0 else q
        u0 = unboundTableCount deps bound0
        s0 = (u0, p0)
        -- Delta-union correlation (for FacetUnion-like bounds with `u == 0` joined only to rows/literal arrays:
        -- accepts `u2 <= u0` in both `DeltaPush` and `ReadPush`, preserving `main`'s per-arm union seek so reads
        -- never materialize a whole union against a parent/parameter array) and lateral sinking (for total helper
        -- `Let`s read only inside an existing lateral `DJoin DInner`).
        deltaUnionOrSink : PushChange -> Rel {r} renv cenv l -> (Nat, Nat) -> Rel {r} (l :: renv) cenv h -> Rel {r} renv cenv h -> (Bool, Rel {r} renv cenv h)
        deltaUnionOrSink ch b sB y fb =
          if isFacetUnionLike b
            then case correlateInBody mode fuel deps env lp cp DeltaUnionCorrelation b sB y of
              Found correlated => (True, correlated)
              Missing => case sinkIntoLateral fuel b y of
                Found sunk => (True, sunk)
                Missing => (changeFlag ch, fb)
            else case sinkIntoLateral fuel b y of
              Found sunk => (True, sunk)
              Missing => (changeFlag ch, fb) in
    if not (hasUnpinnedOrUnbound s0)
      then
        if isTotalGrade gBound
          then deltaUnionOrSink (pushChangeOf (cb || cy)) bound0 (0, 0) body0 rebuilt
          else (cb || cy, rebuilt)
      else
        -- Step 1: push guaranteed fixed (`cenv`/param/literal/claim) predicates from `body0` into `bound0`.
        let (ch1, bound1, s1) = case headingOfRel bound0 of
              MkHeadingOf l => case letPredsFor 0 l body0 of
                Uses ps@(_ :: _) =>
                  let (bPushed, _) = pushPreds ps bound0
                      (_, bSwept) = sweepRel mode fuel deps env lp cp bPushed
                      sNew = (unboundTableCount deps bSwept, unpinnedTableCountIn lp cp bSwept) in
                  if improvedScore sNew s0 then (True, bSwept, sNew) else (False, bound0, s0)
                _ => (False, bound0, s0)
            gBound1 = if ch1 then relGradeIn env bound1 else gBound
            rebuilt1 = if ch1 then mkLet bound1 body0 else rebuilt in
        -- Step 2: if `step2Needed mode s1` and `bound1` is total, correlate it with sibling atoms in `body0`, or sink
        -- it into the subterm(s) of `body0` that read it; if `u1 == 0`, still fall through to `deltaUnionOrSink`.
        if step2Needed mode s1 && isTotalGrade gBound1
          then case correlateInBody mode fuel deps env lp cp GeneralCorrelation bound1 s1 body0 of
            Found correlated => (True, correlated)
            Missing => case sinkUnboundLet mode fuel deps env lp cp bound1 body0 of
              Found sunk => (True, sunk)
              Missing =>
                if fst s1 == 0
                  then deltaUnionOrSink (pushChangeOf (cb || cy || ch1)) bound1 s1 body0 rebuilt1
                  else (cb || cy || ch1, rebuilt1)
          else if fst s1 == 0 && isTotalGrade gBound1
            then deltaUnionOrSink (pushChangeOf (cb || cy || ch1)) bound1 s1 body0 rebuilt1
            else (cb || cy || ch1, rebuilt1)

  sweepArms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r}
           -> PushMode -> Nat -> Dependencies -> List RaiseGrade -> List RowPinStatus -> List RowPinStatus -> List (Rel {r} renv cenv h) -> (Bool, List (Rel {r} renv cenv h))
  sweepArms _ _ _ _ _ _ [] = (False, Prelude.Nil)
  sweepArms mode fuel deps env lp cp (a :: as) =
    let (ca, a') = sweepRel mode fuel deps env lp cp a
        (cas, as') = sweepArms mode fuel deps env lp cp as in
    (ca || cas, a' :: as')

-- Count nodes to bound the recursive sweep depth generously and detect whether the term has any `Let` (or, under
-- `DeltaPush`, a `DJoin DSemi` eligible for delta-semijoin inversion): otherwise `pushTopDown` and `sweepRel` are pure
-- identities.
mutual
  termInfo : PushMode -> Rel {r} renv cenv h -> (Nat, Bool)
  termInfo _ (Join _ _ _ _ _ _) = (1, False)
  termInfo mode (GroupBy _ i _ _) = let (d, hw) = termInfo mode i in (S d, hw)
  termInfo mode (OrderLimit i _ _) = let (d, hw) = termInfo mode i in (S d, hw)
  termInfo mode (FacetUnion a b rest _) =
    let (da, ha) = termInfo mode a
        (db, hb) = termInfo mode b
        (dr, hr) = armsInfo mode rest in
    (S (da + db + dr), ha || hb || hr)
  termInfo mode (Fix b a _) =
    let (db, hb) = termInfo mode b
        (da, ha) = termInfo mode a in
    (S (db + da), hb || ha)
  termInfo mode (Let b y _) =
    let (db, _) = termInfo mode b
        (dy, _) = termInfo mode y in
    (S (db + dy), True)
  termInfo mode (DJoin k l r _ _) =
    let (dl, hl) = termInfo mode l
        (dr, hr) = termInfo mode r
        semiDelta = case (mode, k) of
          (DeltaPush, DSemi) => True
          _ => False in
    (S (dl + dr), semiDelta || hl || hr)

  armsInfo : PushMode -> List (Rel {r} renv cenv h) -> (Nat, Bool)
  armsInfo _ [] = (0, False)
  armsInfo mode (x :: xs) =
    let (dx, hx) = termInfo mode x
        (dxs, hxs) = armsInfo mode xs in
    (dx + dxs, hx || hxs)

||| Push outer grouping-key bindings through `GroupBy`/`Let`/`FacetUnion` and correlate join-bound unbound `Let`s into
||| lateral `DJoin DInner` steps under `mode` (`ReadPush` for non-judge reads; `DeltaPush` for delta-bearing writes and
||| write judges).
export
pushGroupBindingsIn : {0 r : Roster} -> {0 cenv : List (Heading r)} -> {0 h : Heading r}
                   -> PushMode -> Dependencies -> Rel {r} [] cenv h -> PushResult {r} [] cenv h
pushGroupBindingsIn mode deps q =
  let (d, hasWork) = termInfo mode q in
  if not hasWork then Unchanged
  else
    let depth = S d
        (ch1, q1) = pushTopDown depth deps Prelude.Nil Prelude.Nil q
        (ch2, q2) = sweepRel mode depth deps Prelude.Nil Prelude.Nil Prelude.Nil q1 in
    if ch1 || ch2 then Pushed q2 else Unchanged

||| Delta-mode convenience entry point (`pushGroupBindingsIn DeltaPush`).
export
pushGroupBindings : {0 r : Roster} -> {0 cenv : List (Heading r)} -> {0 h : Heading r}
                 -> Dependencies -> Rel {r} [] cenv h -> PushResult {r} [] cenv h
pushGroupBindings = pushGroupBindingsIn DeltaPush
