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
