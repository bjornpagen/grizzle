||| Plan selection: each statement's join problems are planned bottom-up (fences first, each fence's cost read by the
||| regions that scan it), each region's cheapest complete DPhyp candidate is taken, a sort is added only where no join
||| order delivers the wanted order, and every chosen plan is validated against its region before it can be printed.
|||
||| DPhyp is untrusted: `validatePlan` checks every chosen plan (its leaves and their accesses, where each predicate is
||| applied, semijoin and antijoin shapes, method viability, probe binding), the problem itself is checked once (its
||| fences, names and SQL), and a chosen plan's rows, order and cost are computed afresh from the plan, never taken
||| from the enumeration. A mismatch is an internal compiler error, never a plan.
module Grizzle.Plan.Select

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate

%default total

||| The result of validating one join plan against its region.
public export
data Validation : JoinRegion -> JoinPlan -> Type where
  Valid : (0 ok : ValidLowering r p) -> Validation r p
  Invalid : (found : List1 Mismatch) -> Validation r p

export
validatePlan : (r : JoinRegion) -> (p : JoinPlan) -> Validation r p
validatePlan r p with (planMismatches r p) proof eq
  _ | [] = Valid (rewrite eq in Refl)
  _ | (m :: ms) = Invalid (m ::: ms)

||| Which join problem a refusal is about: the statement's top region or fence `k`.
public export
data ProblemSpot = TopRegion | FenceRegion Nat

||| Why a statement's problem is malformed: a fence read by a region at or above it, or read by no region or by two; two
||| fences of one plan name; two relations of one occurrence (one alias twice); a fenced scan whose probes disagree with its fence's providers; a semijoin or antijoin edge
||| that is not correlated (PostgreSQL leaves an uncorrelated EXISTS as an InitPlan, not a join); a lateral fence inside
||| an EXISTS reading relations outside it (PostgreSQL leaves that EXISTS a correlated SubPlan); a predicate ordinal
||| with no SQL; no output column.
public export
data ProblemFault
  = FenceReadOutOfOrder ProblemSpot Nat
  | FenceReadCount Nat Nat
  | PlanNameTwice Bits32
  | OccurrenceTwice Bits32
  | FenceProvidersDiffer ProblemSpot Nat
  | SemijoinUncorrelated ProblemSpot Nat
  | LateralEscapesExists ProblemSpot Nat
  | PredicateUnwritten ProblemSpot Nat
  | NoOutputColumns ProblemSpot
  | ArmLabelsDiffer Bits32
  | ArmOrdered Bits32
  | OrderLabelUnknown

||| Why a statement has no plan. Each is an internal compiler error (the region builder and the analyses hand the
||| planner only problems that have one), except `FormNotPlanned`: a form this slice of planRel does not plan yet,
||| named and refused, never approximated (the stub rule). `RegionUnclosed` is a region Analysis.Closure found empty or
||| malformed; `SeekNotPlanned` a table atom with no seek Analysis.Index planned; `TermUnspelled` a term Logical.Sql
||| refused to spell.
public export
data PlanRefusal
  = FenceUnbuilt FenceRefusal
  | ProblemMalformed (List1 ProblemFault)
  | RegionTooWide ProblemSpot Nat
  | NoCompletePlan ProblemSpot
  | PlanInvalid ProblemSpot (List1 Mismatch)
  | FenceSqlCount Nat Nat
  | FormNotPlanned String
  | RegionUnclosed
  | SeekNotPlanned Nat
  | TermUnspelled

-- ---------------------------------------------------------------------------------------------------------------
-- The problem's own checks.

||| The fences a region reads, with the relation reading each.
fenceReads : JoinRegion -> List (Nat, Nat)
fenceReads r = go 0 r.rels
  where
    go : Nat -> List RegionRel -> List (Nat, Nat)
    go _ [] = []
    go k (rr :: rest) = case rr.source of
      FencedRel f => (k, f) :: go (S k) rest
      _ => go (S k) rest

||| Every predicate ordinal a region applies.
ordinalsOf : JoinRegion -> List Nat
ordinalsOf r = concatMap (\e => edgePreds e.pred) r.edges ++ map (.pred) r.locals ++ r.constants

regionFaults : List Fence -> ProblemSpot -> (below : Nat) -> JoinRegion -> RegionSql -> List ProblemFault
regionFaults fs spot below r sql =
  concatMap order (fenceReads r)
  ++ concatMap correlated r.edges
  ++ concatMap escapes (fenceReads r)
  ++ map (PredicateUnwritten spot) (filter (\k => not (k < length sql.preds)) (ordinalsOf r))
  where
    firstAccess : Nat -> Lookup Access
    firstAccess rel = case indexList rel r.rels of
      Found rr => Found rr.accesses.neHead
      Missing => Missing

    order : (Nat, Nat) -> List ProblemFault
    order (rel, f) =
      if f < below
        then case (indexList f fs, firstAccess rel) of
               (Found fence, Found a) => case fence.kind of
                 LateralOffsetZero => if isNone a.needs then [FenceProvidersDiffer spot rel] else []
                 MaterializedCte => if isNone a.needs then [] else [FenceProvidersDiffer spot rel]
               _ => [FenceProvidersDiffer spot rel]
        else [FenceReadOutOfOrder spot f]

    correlated : Edge -> List ProblemFault
    correlated e = case (e.kind, e.pred) of
      (JoinInner, _) => []
      (_, Predicate k) => if isNone e.left then [SemijoinUncorrelated spot k] else []
      (_, LateralReference) => [SemijoinUncorrelated spot 0]

    ||| A lateral fence on a semijoin's or antijoin's inner side reads only relations of that side.
    escapes : (Nat, Nat) -> List ProblemFault
    escapes (rel, f) = case indexList f fs of
      Found fence => case fence.kind of
        LateralOffsetZero =>
          let ps = case firstAccess rel of
                     Found a => a.needs
                     Missing => noRels in
          if all (\e => orB (e.kind == JoinInner) (orB (not (member rel e.right)) (subsetOf ps e.right))) r.edges
            then [] else [LateralEscapesExists spot rel]
        MaterializedCte => []
      Missing => []

||| Every fault of a problem: each region's own, each fence read by exactly one region, plan names distinct, an output.
problemFaults : Problem -> RegionSql -> List RegionSql -> List ProblemFault
problemFaults p sql fenceSql =
  let fenceFaults = concatMap (\kfs => case kfs of
                                  (k, (f, fsql)) => regionFaults p.fences (FenceRegion k) k f.region fsql)
                              (zip (natsBelow (length p.fences)) (zip p.fences fenceSql))
      topFaults = regionFaults p.fences TopRegion (length p.fences) p.top sql
      reads = map snd (concatMap (\f => fenceReads f.region) p.fences ++ fenceReads p.top)
      counts = concatMap (\k => let c = length (filter (== k) reads) in if c == 1 then [] else [FenceReadCount k c])
                         (natsBelow (length p.fences))
      names = map (.name) p.fences
      twice = map PlanNameTwice (nub (filter (\nm => length (filter (== nm) names) > 1) names))
      occs = concatMap occurrencesOf (p.top :: map (.region) p.fences)
      occTwice = map OccurrenceTwice (nub (filter (\o => length (filter (== o) occs) > 1) occs))
      output = if isNil sql.select then [NoOutputColumns TopRegion] else []
   in fenceFaults ++ topFaults ++ counts ++ twice ++ occTwice ++ output
  where
    occurrencesOf : JoinRegion -> List Bits32
    occurrencesOf r = concatMap (\rr => case rr.source of
                                          TableRel o _ _ => [o]
                                          ParamArrays o _ => [o]
                                          DeltaRows o _ => [o]
                                          FencedRel _ => []) r.rels


-- ---------------------------------------------------------------------------------------------------------------
-- Regions.

||| A candidate's finished form: a sort to the wanted order when its plan does not deliver it (n log n over its rows,
||| one more pass and one more materialization over unbounded rows, super-linear over rows above N).
finish : JoinRegion -> Cand -> (TopSort, List SortKey, PlanCost)
finish r c =
  case (isOrderPrefix r.want c.ordering, r.want) of
    (True, _) => (Unsorted, c.ordering, c.cost)
    (False, []) => (Unsorted, c.ordering, c.cost)
    (False, k :: ks) =>
      (SortTo (k ::: ks), r.want,
       { growth := sortGrowth
       , unboundedPasses := (if isBounded c.rows then c.cost.unboundedPasses else S c.cost.unboundedPasses)
       , materializations := S c.cost.materializations } c.cost)
  where
    sortGrowth : Growth
    sortGrowth =
      if isBounded c.rows then c.cost.growth
      else if c.rows.tables.num > c.rows.tables.den then OSuperLinear
      else maxGrowth c.cost.growth ONLogN

||| The cheapest finished candidate (PlanCost ends in the plan's structural code, so no two plans tie).
cheapest : JoinRegion -> List Cand -> Lookup (Cand, (TopSort, List SortKey, PlanCost))
cheapest r = foldl pick Missing
  where
    costOf : (Cand, (TopSort, List SortKey, PlanCost)) -> PlanCost
    costOf (_, (_, _, k)) = k

    pick : Lookup (Cand, (TopSort, List SortKey, PlanCost)) -> Cand -> Lookup (Cand, (TopSort, List SortKey, PlanCost))
    pick Missing c = Found (c, finish r c)
    pick (Found best) c =
      let x = (c, finish r c) in if compareCost (costOf x) (costOf best) == LT then Found x else Found best

||| A region's plan, with the fact that it plans that region.
public export
record PlannedRegion (r : JoinRegion) where
  constructor MkPlannedRegion
  chosen : RegionPlan
  0 isOf : chosen.region = r

||| Plan one region of at most eight relations, `fenceCosts` holding the chosen cost of each fence below it. The chosen
||| plan's rows, order and cost are recomputed from the plan itself (Plan.Enumerate.candOf).
export
planRegion : ProblemSpot -> (r : JoinRegion) -> List PlanCost -> Either PlanRefusal (PlannedRegion r)
planRegion spot r fenceCosts =
  case checkBool (regionWidth r <= joinProblemCap) of
    IsFalse _ => Left (RegionTooWide spot (regionWidth r))
    IsTrue fits =>
      case cheapest r (dphyp r fits fenceCosts) of
        Missing => Left (NoCompletePlan spot)
        Found (picked, _) =>
          case candOf r fenceCosts picked.plan of
            Missing => Left (NoCompletePlan spot)
            Found c =>
              let (sort, ordering, cost) = finish r c
               in case validatePlan r c.plan of
                    Invalid found => Left (PlanInvalid spot found)
                    Valid ok => Right (MkPlannedRegion (MkRegionPlan r c.plan ok sort c.rows ordering cost) Refl)

||| Plan every fence of a problem in order, each reading only fences below it, with its SQL, accumulating in reverse.
planFences : List Fence -> List RegionSql -> Either PlanRefusal (List FencePlan)
planFences fs sqls = go 0 fs sqls [] []
  where
    go : Nat -> List Fence -> List RegionSql -> List FencePlan -> List PlanCost -> Either PlanRefusal (List FencePlan)
    go _ [] [] done _ = Right (reverse done)
    go k (f :: rest) (sql :: sqlRest) done costs =
      case planRegion (FenceRegion k) f.region (reverse costs) of
        Left why => Left why
        Right pr => go (S k) rest sqlRest (MkFencePlan f sql pr.chosen :: done) (pr.chosen.cost :: costs)
    go _ _ _ _ _ = Left (FenceSqlCount (length fs) (length sqls))

||| The index seeks of a statement's plan.
seeksOf : RegionPlan -> List FencePlan -> List SeekRef
seeksOf top fs =
  concatMap (\fp => seeksOfPlan fp.chosen.region fp.chosen.plan) fs ++ seeksOfPlan top.region top.plan

||| A problem planned, with the fact that its top region is the problem's.
public export
record PlannedProblem (p : Problem) where
  constructor MkPlannedProblem
  planned : ProblemPlan p.top.output
  0 isTop : planned.top.region = p.top

||| Plan one problem: its fences in order, then its top region.
export
planProblem : (p : Problem) -> RegionSql -> (fenceSql : List RegionSql) -> Either PlanRefusal (PlannedProblem p)
planProblem p sql fenceSql =
  case problemFaults p sql fenceSql of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] =>
      case planFences p.fences fenceSql of
        Left why => Left why
        Right fps =>
          case planRegion TopRegion p.top (map (\fp => fp.chosen.cost) fps) of
            Left why => Left why
            Right pr => Right (MkPlannedProblem (MkProblemPlan pr.chosen (cong (.output) pr.isOf) sql fps) pr.isOf)

||| Choose the plan of a statement: its fenced problem, the top region's SQL and each fence's SQL (by fence index), and,
||| at quantity 0, the proof that its rows are a set where its top region's rows are one.
export
selectPlan :
  (p : Problem) -> RegionSql -> (fenceSql : List RegionSql) -> (0 d : RowsDistinct p.top.rowsKind) ->
  Either PlanRefusal (PlanEntry p.top.output)
selectPlan p sql fenceSql d =
  case planProblem p sql fenceSql of
    Left why => Left why
    Right pp =>
      let top = pp.planned.top
       in Right (MkPlanEntry (OneProblem pp.planned) top.rows top.ordering top.cost (seeksOf top pp.planned.fences)
                   (rewrite cong (.rowsKind) pp.isTop in d))

||| One arm of a semijoin's disjoint split, as the region builder states it: its plan name, its problem (whose output is
||| the statement's), its SQL and its fences' SQL.
public export
record ArmInput (h : Heading) where
  constructor MkArmInput
  name : Bits32
  problem : Problem
  0 outIs : problem.top.output = h
  sql : RegionSql
  fenceSql : List RegionSql

||| The cost of a union of planned arms: the largest class and worst rows of any arm, the other counts summed, the arms'
||| structural codes in order; a sort to the union's wanted order above it (n log n over unbounded rows).
unionCost : List PlanCost -> CardBound -> Bool -> PlanCost
unionCost cs rows sorted =
  let base = foldl join1 (MkPlanCost OConst rows 0 0 0 0 0 []) cs
   in if andB sorted (not (isBounded rows))
        then { growth := maxGrowth base.growth ONLogN, unboundedPasses := S base.unboundedPasses
             , materializations := S base.materializations } base
        else base
  where
    join1 : PlanCost -> PlanCost -> PlanCost
    join1 a b =
      MkPlanCost (maxGrowth a.growth b.growth) (largerBound a.worstRows b.worstRows)
        (a.unboundedPasses + b.unboundedPasses) (a.cappedWork + b.cappedWork) (a.heapFetches + b.heapFetches)
        (a.materializations + b.materializations) (a.methodRank + b.methodRank) (a.tieBreak ++ b.tieBreak)

||| The plan of a semijoin over a union split into disjoint arms (C-OPT's split, printed as UNION ALL): each arm planned
||| alone, every plan name across the arms and their fences distinct; the union's rows bounded by the sum of the arms'
||| (Analysis.Bounds' boundSum); its order the wanted labels' (a sort above the union); its rows kind its left side's,
||| with that side's proof at quantity 0.
export
selectArms :
  (h : Heading) -> (arms : List1 (ArmInput h)) -> (order : List (SqlIdent, SortDir)) ->
  (rk : RowsKind) -> (0 d : RowsDistinct rk) ->
  Either PlanRefusal (PlanEntry h)
selectArms h arms order rk d =
  case armFaults of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] => case planArms (forget arms) of
        Left why => Left why
        Right [] => Left (NoCompletePlan TopRegion)
        Right (first :: rest) =>
          let planned = first ::: rest
              names = concatMap (\np => fst np :: map (\fp => fp.fence.name) (snd np).fences) (first :: rest)
           in case filter (\nm => length (filter (== nm) names) > 1) names of
                (nm :: _) => Left (ProblemMalformed (PlanNameTwice nm ::: []))
                [] =>
                  let bound = foldl (\b, np => boundSum b (snd np).top.rows) (snd first).top.rows rest
                      cost = unionCost (map (\np => (snd np).top.cost) (first :: rest)) bound (not (isNil order))
                   in Right (MkPlanEntry (UnionAllArms planned order rk) bound [] cost
                              (concatMap (\np => seeksOf (snd np).top (snd np).fences) (first :: rest)) d)
  where
    labelsOf : ArmInput h -> List SqlIdent
    labelsOf a = map fst a.sql.select

    ||| Every arm selects the first arm's labels in its order, no arm orders itself (the union is sorted once, above the
    ||| append), and the union is ordered only by labels it selects.
    armFaults : List ProblemFault
    armFaults =
      let first = labelsOf (head arms)
       in concatMap (\a => (if labelsOf a == first then [] else [ArmLabelsDiffer a.name])
                            ++ (if isNil a.problem.top.want then [] else [ArmOrdered a.name])) (forget arms)
          ++ (if all (\od => elem (fst od) first) order then [] else [OrderLabelUnknown])

    planArms : List (ArmInput h) -> Either PlanRefusal (List (Bits32, ProblemPlan h))
    planArms [] = Right []
    planArms (a :: as) =
      case planProblem a.problem a.sql a.fenceSql of
        Left why => Left why
        Right pp => case planArms as of
          Left why => Left why
          Right ps => Right ((a.name, replace {p = ProblemPlan} a.outIs pp.planned) :: ps)

-- ---------------------------------------------------------------------------------------------------------------
-- Narrow and wide plans.

||| Where a statement may switch plans at the call: none, or at the length of array parameter `array` (its `ANY($n)`
||| length, exact and O(1) at the call site): narrow while the length is at most `cap`, wide past it, `cap` (at least 1)
||| from the schema's declared density bound.
public export
data SwitchPoint : Type where
  NoSwitch : SwitchPoint
  SwitchAt : (array : String) -> (cap : Nat) -> (0 positive : LeNat 1 cap) -> SwitchPoint

||| A statement's plans: one, or a narrow plan for at most `cap` array elements and a wide one past it.
public export
data CallPlans : Heading -> Type where
  OnePlan : PlanEntry h -> CallPlans h
  NarrowWide : (array : String) -> (cap : Nat) -> (narrow : PlanEntry h) -> (wide : PlanEntry h) -> CallPlans h

||| A bound with array parameter `array`'s length counted as a table's size: the wide plan's view for choosing its
||| joins, where the array may be as long as the relation it probes. Never a row bound of the result: the wide entry
||| reports the narrow one's (the result's rows do not depend on the plan).
widen : String -> CardBound -> CardBound
widen a b =
  let hits = length (filter (== a) b.arrays)
   in { arrays := filter (\x => not (x == a)) b.arrays
      , tables := { num := b.tables.num + hits * b.tables.den } b.tables } b

||| A region seen wide. Built by its constructor, so its output heading and rows kind are the region's own by
||| definition.
widenRegion : String -> JoinRegion -> JoinRegion
widenRegion a r =
  MkJoinRegion r.output (\s, q => widen a (r.rowsOf s q)) r.rels r.edges r.locals r.constants r.want r.limit r.rowsKind

widenProblem : String -> Problem -> Problem
widenProblem a p = MkProblem (widenRegion a p.top) (map (\f => { region := widenRegion a f.region } f) p.fences)

||| An entry's plans' structural codes (each fence's and the top's, with what runs above each).
codeOf : PlanEntry h -> List Nat
codeOf e = concatMap (\ap => concatMap regionCode (map (.chosen) (snd ap).fences) ++ regionCode (snd ap).top)
                     (problemsOf e.node)
  where
    regionCode : RegionPlan -> List Nat
    regionCode rp = planCode rp.plan ++ (case rp.sort of
                                           Unsorted => [0]
                                           SortTo _ => [1])

||| A statement's plans: at a switch point, the narrow plan (the array's length a parameter factor) and the wide plan
||| (its length a table's size), split only when they differ; one plan otherwise, reporting the wide view's cost, the
||| one it runs at for any length.
export
selectCallPlans :
  (p : Problem) -> RegionSql -> List RegionSql -> (0 d : RowsDistinct p.top.rowsKind) -> SwitchPoint ->
  Either PlanRefusal (CallPlans p.top.output)
selectCallPlans p sql fenceSql d NoSwitch =
  map OnePlan (selectPlan p sql fenceSql d)
selectCallPlans p sql fenceSql d (SwitchAt a cap _) =
  case selectPlan p sql fenceSql d of
    Left why => Left why
    Right narrow =>
      case selectPlan (widenProblem a p) sql fenceSql d of
        Left why => Left why
        Right wide =>
          if codeOf narrow == codeOf wide
            then Right (OnePlan ({ cost := wide.cost } narrow))
            else Right (NarrowWide a cap narrow ({ bound := narrow.bound } wide))

-- ---------------------------------------------------------------------------------------------------------------
-- planRel: an optimized Rel's plan (first slice: one match region, its order and limit, over tables and relation
-- parameters; every other form refused by name).

||| What planRel reads besides the term: the program's declaration path; the demands and their planned seeks
||| (Analysis.Index.planIndexes of the program's demandsOfRel); the atoms' sizes (Analysis.Bounds); the lowering's
||| renderer for this statement; the spelled name of each index (Ddl's); a relation parameter's column arrays, as the
||| lowering spells them for `unnest`; and the first occurrence and plan name number free in the statement.
public export
record PlanInputs where
  constructor MkPlanInputs
  origin : DeclPath
  demands : List SeekDemand
  planned : Planned demands
  sizes : AtomSizes
  render : SqlRender
  indexIdent : Index -> QualIdent
  rowsArrays : String -> Heading -> List1 (SqlExpr NotNull)
  firstFree : Bits32

||| A planned term: its entry and the next occurrence and plan name number free in the statement.
public export
record PlannedRel (h : Heading) where
  constructor MkPlannedRel
  entry : PlanEntry h
  nextFree : Bits32

||| What one atom of a region reads, for this slice.
data AtomRead = TableRead QualName Heading | RowsRead String Heading | OtherRead String

atomRead : Atom renv cenv h -> AtomRead
atomRead (AtomRel (MkRelRef q hd _)) = TableRead q hd
atomRead (AtomRows p hd) = RowsRead p hd
atomRead (AtomLet _ _) = OtherRead "a let binding's rows"
atomRead (AtomValues _ _) = OtherRead "a VALUES list"
atomRead (AtomCall fn _ _) = OtherRead ("a call of " ++ fn)

atomReads : Atoms renv cenv out -> List AtomRead
atomReads AtomsNil = []
atomReads (AtomsSnoc rest a) = atomReads rest ++ [atomRead a]

headingOfRead : AtomRead -> Lookup Heading
headingOfRead (TableRead _ hd) = Found hd
headingOfRead (RowsRead _ hd) = Found hd
headingOfRead (OtherRead _) = Missing

toB32 : Nat -> Bits32
toB32 n = fromInteger (natToInteger n)

toNat : Bits32 -> Nat
toNat b = fromInteger (cast b)

||| An Outcome as a planner result.
spelled : Outcome a -> Either PlanRefusal a
spelled (Done x) = Right x
spelled (Refused _) = Left TermUnspelled
spelled (Internal _) = Left TermUnspelled

traverseE : (a -> Either PlanRefusal b) -> List a -> Either PlanRefusal (List b)
traverseE _ [] = Right []
traverseE f (x :: xs) = case f x of
  Left why => Left why
  Right y => case traverseE f xs of
    Left why => Left why
    Right ys => Right (y :: ys)

-- The column positions an expression reads as plain columns (`ECol`), by row and column.
mutual
  argPlainCols : Args ctx ts -> List (Nat, Nat)
  argPlainCols ArgNil = []
  argPlainCols (ArgCons x xs) = plainCols x ++ argPlainCols xs

  plainCols : Expr ctx tp -> List (Nat, Nat)
  plainCols (ECol r c) = [(rowPos r, colPos c)]
  plainCols _ = []

argCount : Args ctx ts -> Nat
argCount ArgNil = 0
argCount (ArgCons _ xs) = S (argCount xs)

||| An equality of two plain columns: their (row, column) positions.
columnEquality : Expr ctx TyBool -> Lookup ((Nat, Nat), (Nat, Nat))
columnEquality (EApply (FnCompare CmpEq _) as) = case (argCount as, argPlainCols as) of
  (2, [a, b]) => Found (a, b)
  _ => Missing
columnEquality _ = Missing

isEqualityConjunct : Expr ctx TyBool -> Bool
isEqualityConjunct (EApply (FnCompare CmpEq _) _) = True
isEqualityConjunct _ = False

||| The atoms (0-based, rule order) an expression reads, n the region's atom count (atom i is row n - 1 - i).
atomsReadBy : Nat -> ThinMask -> List Nat
atomsReadBy n m = filter (\i => maskHas m (minus n (S i))) (natsBelow n)

||| The renderer under a region's atoms, atom 0 pushed first (so the last atom is row 0).
renderUnder : SqlRender -> List (SqlIdent, Heading) -> SqlRender
renderUnder = foldl (\r, ah => underAtom r (fst ah) (snd ah))

||| A planned seek of the program's plan: the first demand of relation `rel` binding exactly `eqs`.
record FoundSeek where
  constructor MkFoundSeek
  index : Index
  serving : Serving
  eqPrefix : Nat
  0 seekProof : SeekProof index

findSeek : (ds : List SeekDemand) -> Seeks ip ds -> QualName -> List Bits32 -> Lookup FoundSeek
findSeek [] [] _ _ = Missing
findSeek (d :: ds) (s :: ss) rel eqs =
  if andB (d.demandRel == rel) (sortB32 d.eqCols == sortB32 eqs)
    then Found (MkFoundSeek s.seekIndex s.serving s.eqPrefix (MkSeekProof _ d s Refl))
    else findSeek ds ss rel eqs
  where
    sortB32 : List Bits32 -> List Bits32
    sortB32 = sort

||| One region's ingredients, its atoms numbered from the statement's first free occurrence.
record RegionParts where
  constructor MkRegionParts
  rels : List RegionRel
  edges : List Edge
  locals : List LocalPred
  constants : List Nat
  preds : List (SqlExpr NotNull)

||| The accesses of table atom `i` (relation `rel`, heading `hd`, occurrence `occ`): the seek bound by the region's
||| bound classes alone, and each other atom's index nested-loop seek, each one Analysis.Index planned; its shape from
||| its serving and the atom's own non-equality conjuncts (a residual filter).
tableAccesses :
  PlanInputs -> RegionFacts -> Nat -> List AtomRead -> Nat -> QualName -> Heading -> Bits32 -> (filtered : Bool) ->
  List Access
tableAccesses inp f n reads i rel hd occ filtered =
  concatMap accessFor ((noRels, fixedColumns f [] (MkAtomId (toB32 i)))
                       :: map (\b => (single b, fixedColumns f (lookupOr [] (atomClasses f (toB32 b))) (MkAtomId (toB32 i))))
                              (filter (\b => not (b == i)) (natsBelow n)))
  where
    colRef : Bits32 -> ColRef
    colRef c = MkColRef i occ (catAttribute inp.render.catalogue
                 (case indexList (toNat c) hd.attributes of
                    Found at => at.attributeName
                    Missing => ""))

    accessFor : (RelSet, List Bits32) -> List Access
    accessFor (needs, eqs) =
      if andB (not (isNone needs)) (isNil eqs) then [] else
      case findSeek inp.demands inp.planned.seeks rel eqs of
        Missing => []
        Found fs =>
          let shape = case fs.serving of
                        KeyPrefix => KeySeek
                        ExactPrefix => if isNil eqs then IndexWalk else (if filtered then FilteredSeek else PrefixSeek)
              order = map (\c => MkSortKey (colRef c) SortAsc) (drop fs.eqPrefix fs.index.indexCols)
           in [MkAccess (IndexScan fs.index (inp.indexIdent fs.index) SortAsc) (SeekPlanned fs.seekProof) shape needs
                        (seekVisits inp.sizes f (MkAtomId (toB32 i)) eqs) order]

||| The SortKeys of an order over a region's output, each key a plain column of the output that the projection takes
||| from an atom's column; anything else this slice refuses.
orderKeys : Nat -> List RegionRel -> Proj out fs -> OrderBy (hd :: cenv) -> Either PlanRefusal (List SortKey)
orderKeys n rels proj ob = traverseE keyOf (ob.firstKey :: ob.laterKeys)
  where
    projCol : Nat -> Proj ctx gs -> Lookup (Nat, Nat)
    projCol _ ProjNil = Missing
    projCol Z (ProjCons e _) = case plainCols e of
      [rc] => Found rc
      _ => Missing
    projCol (S k) (ProjCons _ rest) = projCol k rest

    keyOf : OrderKey (hd :: cenv) -> Either PlanRefusal SortKey
    keyOf (MkOrderKey (MkAnyExpr _ e) dir) = case plainCols e of
      [(Z, k)] => case projCol k proj of
        Found (row, col) =>
          let atom = minus n (S row) in
          case indexList atom rels of
            Found rr => case indexList col rr.columns of
              Found (occ, ident) => Right (MkSortKey (MkColRef atom occ ident) (case dir of
                                                                                Asc => SortAsc
                                                                                Desc => SortDesc))
              Missing => Left (FormNotPlanned "an order key past its relation's columns")
            Missing => Left (FormNotPlanned "an order key over a correlation row")
        Missing => Left (FormNotPlanned "an order key that is not a projected column")
      _ => Left (FormNotPlanned "an order key that is not an output column")

||| The select list of a region: each output attribute labelled by its name, its term spelled under the atoms.
selectList : SqlRender -> Heading -> Proj out fs -> Either PlanRefusal (List (SqlIdent, SqlExpr NotNull))
selectList r hd p = go hd.attributes p
  where
    go : List Attribute -> Proj out gs -> Either PlanRefusal (List (SqlIdent, SqlExpr NotNull))
    go (a :: as) (ProjCons e rest) = case spelled (exprSql r e) of
      Left why => Left why
      Right x => map (\xs => (catAttribute r.catalogue a.attributeName, x) :: xs) (go as rest)
    go _ _ = Right []

||| Plan one match region: its atoms (tables and relation parameters), its conjuncts as local predicates, join edges
||| (an equality of two atoms' columns a hashable, mergeable key) and constant predicates, its accesses from the planned
||| seeks, its row bounds from Analysis.Bounds, then fences and selection.
planRegionOf :
  PlanInputs -> (hd : Heading) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) ->
  SetOrBag -> Lookup (OrderBy (hd :: cenv)) -> RowLimit -> Either PlanRefusal (PlannedRel hd)
planRegionOf inp hd atoms sel proj sob order limit =
  let reads = atomReads atoms
      n = length reads
   in case closeView (regionView atoms sel proj) of
        Empty _ _ => Left RegionUnclosed
        BadSlot _ => Left RegionUnclosed
        Consistent facts =>
          case traverseE headed (zip (natsBelow n) reads) of
            Left why => Left why
            Right headed' =>
              let occOf = \i => inp.firstFree + toB32 i
                  aliases = map (\ih => (spell (Alias (occOf (fst ih))), snd ih)) headed'
                  r = renderUnder inp.render aliases
                  conjs = concatMap conjuncts sel
               in case traverseE (\c => spelled (exprSql r c)) conjs of
                    Left why => Left why
                    Right predSql =>
                      let classified = zip (natsBelow (length conjs)) conjs
                          locals = concatMap (localOf n) classified
                          constants = constantsOf n classified
                       in case traverseE (relOf facts n reads locals conjs occOf) (zip (natsBelow n) reads) of
                            Left why => Left why
                            Right rels =>
                              let edges = concatMap (edgeOf n rels) classified in
                              case wantOf rels of
                                Left why => Left why
                                Right want =>
                                  case selectList r hd proj of
                                    Left why => Left why
                                    Right sel' =>
                                      let rowsOf = \s, p => boundOf inp.sizes facts (map (MkAtomId . toB32) (members s))
                                                               (classSetFromList (concatMap (\b => lookupOr [] (atomClasses facts (toB32 b))) (members p)))
                                          next = inp.firstFree + toB32 n
                                          sqlParts = MkRegionSql predSql sel'
                                       in case sob of
                                            BagHead =>
                                              finishRegion (MkJoinRegion hd rowsOf rels edges locals constants want limit BagRows)
                                                sqlParts next RowsMayRepeat
                                            SetHead =>
                                              case uniqueOutput facts (map termOfView (projViewTerms n proj)) of
                                                Missing => Left (FormNotPlanned "a set head without a key of its output (needs DISTINCT)")
                                                Found u =>
                                                  finishRegion (MkJoinRegion hd rowsOf rels edges locals constants want limit SetRows)
                                                    sqlParts next (RowsAreDistinct (MkDistinctProof facts _ u))
  where
    headed : (Nat, AtomRead) -> Either PlanRefusal (Nat, Heading)
    headed (i, rd) = case headingOfRead rd of
      Found h => Right (i, h)
      Missing => case rd of
        OtherRead what => Left (FormNotPlanned what)
        _ => Left (FormNotPlanned "an atom")

    localOf : Nat -> (Nat, Expr out TyBool) -> List LocalPred
    localOf n (k, c) = case atomsReadBy n (exprMask c) of
      [i] => [MkLocalPred k i]
      _ => []

    constantsOf : Nat -> List (Nat, Expr out TyBool) -> List Nat
    constantsOf n kcs = map fst (filter (\kc => isNil (atomsReadBy n (exprMask (snd kc)))) kcs)

    wantOf : List RegionRel -> Either PlanRefusal (List SortKey)
    wantOf rels = case order of
      Missing => Right []
      Found ob => orderKeys (length rels) rels proj ob

    colRefAt : List RegionRel -> Nat -> Nat -> Lookup ColRef
    colRefAt rels atom col = case indexList atom rels of
      Found rr => case indexList col rr.columns of
        Found (occ, ident) => Found (MkColRef atom occ ident)
        Missing => Missing
      Missing => Missing

    ||| A conjunct over two or more atoms as an inner edge: its last atom on the right, the others on the left; an
    ||| equality of one left and one right column its hashable and mergeable key (btree equality is both).
    edgeOf : Nat -> List RegionRel -> (Nat, Expr out TyBool) -> List Edge
    edgeOf n rels (k, c) = case atomsReadBy n (exprMask c) of
      (a :: b :: rest) =>
        let lastAtom = lastOf b rest
            right = single lastAtom
            left = without (fromMembers (a :: b :: rest)) right
            keyPairs = case columnEquality c of
                         Found ((r1, c1), (r2, c2)) =>
                           let a1 = minus n (S r1)
                               a2 = minus n (S r2)
                            in if andB (r1 < n) (r2 < n)
                                 then case (colRefAt rels a1 c1, colRefAt rels a2 c2) of
                                        (Found x, Found y) => if a2 == lastAtom then [(x, y)] else [(y, x)]
                                        _ => []
                                 else []
                         Missing => []
            keyed = not (isNil keyPairs)
         in [MkEdge JoinInner left right (Predicate k) keyPairs keyed keyed keyed]
      _ => []
      where
        lastOf : Nat -> List Nat -> Nat
        lastOf x [] = x
        lastOf _ (y :: ys) = lastOf y ys

    relOf : RegionFacts -> Nat -> List AtomRead -> List LocalPred -> List (Expr out TyBool) -> (Nat -> Bits32) ->
            (Nat, AtomRead) -> Either PlanRefusal RegionRel
    relOf f n reads locals conjs occOf (i, TableRead rel h) =
      let occ = occOf i
          own = map (.pred) (filter (\l => l.rel == i) locals)
          filtered = any (\k => case indexList k conjs of
                                  Found c => not (isEqualityConjunct c)
                                  Missing => False) own
          cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
       in case tableAccesses inp f n reads i rel h occ filtered of
            [] => Left (SeekNotPlanned i)
            (a :: as) => Right (MkRegionRel (TableRel occ rel (catTable inp.render.catalogue rel)) h cols (MkNonEmpty a as))
    relOf f n reads locals conjs occOf (i, RowsRead p h) =
      let occ = occOf i
          cols = map (\a => (occ, catAttribute inp.render.catalogue a.attributeName)) h.attributes
          visits = boundOf inp.sizes f [MkAtomId (toB32 i)] (classSetFromList [])
       in Right (MkRegionRel (ParamArrays occ (inp.rowsArrays p h)) h cols
                   (MkNonEmpty (MkAccess ValuesScan ValuesOk WholeRows noRels visits []) []))
    relOf _ _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)

    finishRegion : (region : JoinRegion) -> RegionSql -> Bits32 -> (0 d : RowsDistinct region.rowsKind) ->
                   Either PlanRefusal (PlannedRel region.output)
    finishRegion region sqlParts next d =
      case checkBool (regionWidth region <= joinProblemCap) of
        IsFalse _ => Left (FormNotPlanned "a region past eight relations (fencing lands with the second slice)")
        IsTrue _ =>
          case selectPlan (MkProblem region []) sqlParts [] d of
            Left why => Left why
            Right e => Right (MkPlannedRel e next)

||| The plan of an optimized term, its statement's aliases and plan names numbered from `firstFree`: one match region,
||| optionally ordered and limited. Every other form (aggregation, recursion, let bindings, dependent joins, unions) is
||| refused by name until the second slice.
export
planRel : PlanInputs -> Rel renv cenv h -> Either PlanRefusal (PlannedRel h)
planRel inp (Join hd atoms sel proj sob _) = planRegionOf inp hd atoms sel proj sob Missing AllRows
planRel inp (OrderLimit ExactOrder (Join hd atoms sel proj sob _) ob lim _) =
  case lim of
    Unlimited => planRegionOf inp hd atoms sel proj sob (Found ob) AllRows
    LimitTo e => case spelled (exprSql inp.render e) of
      Left why => Left why
      Right x => planRegionOf inp hd atoms sel proj sob (Found ob) (FirstRows x)
planRel _ (OrderLimit NearestFirst _ _ _ _) = Left (FormNotPlanned "a nearest-first order")
planRel _ (OrderLimit _ _ _ _ _) = Left (FormNotPlanned "an order over a term other than one match region")
planRel _ (GroupBy _ _ _ _) = Left (FormNotPlanned "an aggregation")
planRel _ (FacetUnion _ _ _ _) = Left (FormNotPlanned "a union")
planRel _ (Fix _ _ _) = Left (FormNotPlanned "a recursive rule")
planRel _ (Let _ _ _) = Left (FormNotPlanned "a let binding")
planRel _ (DJoin _ _ _ _ _) = Left (FormNotPlanned "a dependent join")
