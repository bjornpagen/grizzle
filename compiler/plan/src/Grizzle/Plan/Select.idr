||| Plan selection: each statement's join problems are planned bottom-up (fences first, each fence's frontier of plans
||| read by the region that scans it, which chooses among them), the least of the top's frontier is taken (for a union,
||| the least combination of its arms' frontiers), a sort is added only where no join order delivers the wanted order, and every chosen plan is validated against its region before it can be printed.
|||
||| DPhyp is untrusted: `validatePlan` checks every chosen plan (its leaves and their accesses, where each predicate is
||| applied, semijoin and antijoin shapes, method viability, probe binding), the problem itself is checked once (its
||| fences, names and SQL), and a chosen plan's rows, order and cost are computed afresh from the plan, never taken
||| from the enumeration. A mismatch is an internal compiler error, never a plan.
module Grizzle.Plan.Select

import Data.List
import Data.List1
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Refusal
import Grizzle.Sql.Advice
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate

%default total

||| The result of validating one join plan against its region.
public export
data Validation : (r : JoinRegion ip n) -> JoinPlan r -> Type where
  Valid : (0 ok : ValidLowering r p) -> Validation r p
  Invalid : (found : List1 Mismatch) -> Validation r p

export
validatePlan : (r : JoinRegion ip n) -> (p : JoinPlan r) -> Validation r p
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
||| with no SQL; a relation's own predicate (a conjunct over that one occurrence, a claim binding among them) applied
||| anywhere but on the relation itself, above a fence holding it or over other occurrences; an export view whose own
||| plan has subplans (their names are the exporter's, so two imports of it, or a consumer fence, could take the same
||| plan name and the re-rooted advice would name the wrong one); no output column.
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
  | LocalAboveItsOccurrence ProblemSpot Nat
  | ImportHasSubplans ProblemSpot Nat
  | NoOutputColumns ProblemSpot
  | ArmLabelsDiffer Bits32
  | ArmOrdered Bits32
  | OrderLabelUnknown

||| Why a statement has no plan. Each is an internal compiler error (the region builder and the analyses hand the
||| planner only problems that have one), except `FormNotPlanned`: a form this slice of planRel does not plan yet,
||| named and refused, never approximated (the stub rule). `RegionUnclosed` is a region Analysis.Closure found empty or
||| malformed; `SeekNotPlanned` a table atom with no seek Analysis.Index planned; `PositionPastRegion` a relation position past its region's relations, as the region builder numbered them; `TermRefused` a term Logical.Sql
||| refused to spell (the author's refusals, passed through), `TermBroken` an internal error inside that spelling.
public export
data PlanRefusal
  = FenceUnbuilt FenceRefusal
  | ProblemMalformed (List1 ProblemFault)
  | RegionTooWide ProblemSpot Nat
  | NoCompletePlan ProblemSpot
  | PlanInvalid ProblemSpot (List1 Mismatch)
  | FormNotPlanned String
  | RegionUnclosed
  | SeekNotPlanned Nat
  | IndexColumnOutside QualName
  | PositionPastRegion Nat
  | TermRefused (NonEmpty Refusal)
  | TermBroken Ice

-- ---------------------------------------------------------------------------------------------------------------
-- The problem's own checks.

||| The fences a region reads, with the relation reading each.
fenceReads : {n : Nat} -> JoinRegion ip n -> List (Fin n, Nat)
fenceReads r = concatMap (\i => case (index i r.rels).source of
                                   FencedRel f => [(i, f)]
                                   _ => []) (everyRel n)

||| Every predicate ordinal a region applies.
ordinalsOf : JoinRegion ip n -> List Nat
ordinalsOf r = concatMap (\e => edgePreds e.pred) r.edges ++ map (.pred) r.locals ++ r.constants

||| What a relation reads: an occurrence of its own, or fence `f`.
data RelReads = OwnOccurrence Bits32 | ThroughFence Nat

relReads : RelSource -> RelReads
relReads (TableRel o _ _) = OwnOccurrence o
relReads (ParamArrays o _) = OwnOccurrence o
relReads (DeltaRows o _) = OwnOccurrence o
relReads (FencedRel f) = ThroughFence f
relReads (ImportView o _ _) = OwnOccurrence o

||| Where each predicate is applied: its ordinal and the region (the top or a fence) whose plan applies it, as an edge,
||| a relation's own predicate or a constant. Access.Terms reads this to check a claim binding is evaluated with the
||| occurrence it binds.
export
conjunctRegions : Problem ip -> List (Nat, ProblemSpot)
conjunctRegions p =
  map (\k => (k, TopRegion)) (ordinalsOf p.top)
  ++ concatMap (\kf => map (\k => (k, FenceRegion (fst kf))) (ordinalsOf (snd kf).region)) (zip (natsBelow (length p.fences)) p.fences)

regionFaults : {n : Nat} -> List (Fence ip) -> ProblemSpot -> (below : Nat) -> JoinRegion ip n -> RegionSql -> List ProblemFault
regionFaults fs spot below r sql =
  concatMap order (fenceReads r)
  ++ concatMap correlated r.edges
  ++ concatMap escapes (fenceReads r)
  ++ map (PredicateUnwritten spot) (filter (\k => not (k < length sql.preds)) (ordinalsOf r))
  ++ concatMap ownLocal r.locals
  ++ concatMap oneOccurrenceEdge r.edges
  ++ concatMap importSubplans (zip (natsBelow n) (toList r.rels))
  where
    subplanTarget : AdviceTarget -> Bool
    subplanTarget t = case t.planOf of
      Outermost => False
      Subplan _ => True

    sideTargets : InnerSide -> List AdviceTarget
    sideTargets (InnerRel t) = [t]
    sideTargets (InnerSet ts) = forget ts

    ||| Any target an item names with a plan name (a join order's members included).
    namesSubplan : AdviceItem -> Bool
    namesSubplan (JoinOrder _) = False
    namesSubplan (JoinMethodItem _ s) = any subplanTarget (sideTargets s)
    namesSubplan (IndexScanItem t _) = subplanTarget t
    namesSubplan (IndexOnlyScanItem t _) = subplanTarget t
    namesSubplan (SeqScanItem t) = subplanTarget t
    namesSubplan (TidScanItem t) = subplanTarget t
    namesSubplan (SemijoinUniqueItem s) = any subplanTarget (sideTargets s)
    namesSubplan (SemijoinNonUniqueItem s) = any subplanTarget (sideTargets s)
    namesSubplan (NoGatherItem t) = subplanTarget t

    importSubplans : (Nat, RegionRel ip n) -> List ProblemFault
    importSubplans (k, rr) = case rr.source of
      ImportView _ _ adv => if any namesSubplan adv then [ImportHasSubplans spot k] else []
      _ => []

    ||| A conjunct over one occurrence (a claim binding among them) is applied on that occurrence's own relation,
    ||| never above a fence holding it: a local predicate of one occurrence is its relation's, and no edge reads one.
    ownLocal : LocalPred n -> List ProblemFault
    ownLocal l = case indexList l.pred sql.preds of
      Found sp => case (sp.reads, relReads (index l.rel r.rels).source) of
        ([(o, _)], OwnOccurrence o') => if o == o' then [] else [LocalAboveItsOccurrence spot l.pred]
        ([_], ThroughFence _) => [LocalAboveItsOccurrence spot l.pred]
        _ => []
      _ => []

    oneOccurrenceEdge : Edge n -> List ProblemFault
    oneOccurrenceEdge e = concatMap (\k => case indexList k sql.preds of
                                            Found sp => if length sp.reads == 1 then [LocalAboveItsOccurrence spot k] else []
                                            Missing => []) (edgePreds e.pred)

    firstNeeds : Fin n -> RelSet n
    firstNeeds rel = (index rel r.rels).accesses.neHead.needs

    order : (Fin n, Nat) -> List ProblemFault
    order (rel, f) =
      if f < below
        then case indexList f fs of
               Found fence => case fence.kind of
                 LateralOffsetZero => if isNone (firstNeeds rel) then [FenceProvidersDiffer spot (finToNat rel)] else []
                 MaterializedCte => if isNone (firstNeeds rel) then [] else [FenceProvidersDiffer spot (finToNat rel)]
               Missing => [FenceProvidersDiffer spot (finToNat rel)]
        else [FenceReadOutOfOrder spot f]

    correlated : Edge n -> List ProblemFault
    correlated e = case (e.kind, e.pred) of
      (JoinInner, _) => []
      (_, Predicate k) => if isNone e.left then [SemijoinUncorrelated spot k] else []
      (_, LateralReference) => [SemijoinUncorrelated spot 0]

    ||| A lateral fence on a semijoin's or antijoin's inner side reads only relations of that side.
    escapes : (Fin n, Nat) -> List ProblemFault
    escapes (rel, f) = case indexList f fs of
      Found fence => case fence.kind of
        LateralOffsetZero =>
          let ps = firstNeeds rel in
          if all (\e => orB (e.kind == JoinInner) (orB (not (member rel e.right)) (subsetOf ps e.right))) r.edges
            then [] else [LateralEscapesExists spot (finToNat rel)]
        MaterializedCte => []
      Missing => []

||| Every fault of a problem: each region's own, each fence read by exactly one region, plan names distinct, an output.
problemFaults : Problem ip -> RegionSql -> List ProblemFault
problemFaults p sql =
  let fenceFaults = concatMap (\kf => regionFaults p.fences (FenceRegion (fst kf)) (fst kf) (snd kf).region sql)
                              (zip (natsBelow (length p.fences)) p.fences)
      topFaults = regionFaults p.fences TopRegion (length p.fences) p.top sql
      reads = concatMap (\f => map snd (fenceReads f.region)) p.fences ++ map snd (fenceReads p.top)
      counts = concatMap (\k => let c = length (filter (== k) reads) in if c == 1 then [] else [FenceReadCount k c])
                         (natsBelow (length p.fences))
      names = map (.name) p.fences
      twice = map PlanNameTwice (nub (filter (\nm => length (filter (== nm) names) > 1) names))
      occs = occurrencesOf p.top ++ concatMap (\f => occurrencesOf f.region) p.fences
      occTwice = map OccurrenceTwice (nub (filter (\o => length (filter (== o) occs) > 1) occs))
      output = if isNil sql.select then [NoOutputColumns TopRegion] else []
   in fenceFaults ++ topFaults ++ counts ++ twice ++ occTwice ++ output
  where
    occurrencesOf : {0 w : Nat} -> JoinRegion ip w -> List Bits32
    occurrencesOf r = concatMap (\rr => case rr.source of
                                          TableRel o _ _ => [o]
                                          ParamArrays o _ => [o]
                                          DeltaRows o _ => [o]
                                          ImportView o _ _ => [o]
                                          FencedRel _ => []) (toList r.rels)


-- ---------------------------------------------------------------------------------------------------------------
-- Regions.

||| A candidate's finished form: a sort to the wanted order when its plan does not deliver it (n log n over its rows,
||| one more pass and one more materialization over unbounded rows, super-linear over rows above N).
finish : (r : JoinRegion ip n) -> Cand r -> (TopSort n, PlanCost)
finish r c =
  case (isOrderPrefix r.want c.ordering, r.want) of
    (True, _) => (Unsorted, c.cost)
    (False, []) => (Unsorted, c.cost)
    (False, k :: ks) =>
      (SortTo (k ::: ks),
       { growth := sortGrowth
       , unboundedPasses := (if isBounded c.rows then c.cost.unboundedPasses else S c.cost.unboundedPasses)
       , materializations := S c.cost.materializations } c.cost)
  where
    sortGrowth : Growth
    sortGrowth =
      if isBounded c.rows then c.cost.growth
      else if c.rows.tables.num > c.rows.tables.den then OSuperLinear
      else maxGrowth c.cost.growth ONLogN

||| The frontier of a region's finished candidates: each complete plan's cost after `finish`, kept unless another's
||| dominates it (Plan.Enumerate.costDominates). Every complete plan of a region may stand for any other above it (a
||| fence's scan delivers no order and reads nothing of its plan but its cost), so the root is one class.
finishedFrontier : (r : JoinRegion ip n) -> List (Cand r) -> List (Cand r, PlanCost)
finishedFrontier r = foldl keep []
  where
    keep : List (Cand r, PlanCost) -> Cand r -> List (Cand r, PlanCost)
    keep fr c =
      let (_, k) = finish r c
       in if any (\d => costDominates (snd d) k) fr then fr
          else (c, k) :: filter (\d => not (costDominates k (snd d))) fr

||| One alternative of a region's frontier: its plan, of that region, and the alternative each fence it reads takes.
public export
record Alternative {0 ip : IndexPlan} (r : JoinRegion ip n) where
  constructor MkAlternative
  chosen : RegionPlan ip n
  0 isOf : chosen.region = r
  choice : List (Nat, Nat)

||| The least of a frontier by the root comparison (PlanCost ends in the plan's structural code).
leastOf : (a -> PlanCost) -> List1 a -> a
leastOf costOf (x ::: xs) = foldl (\b, y => if compareCost (costOf y) (costOf b) == LT then y else b) x xs

||| Plan one region of at most eight relations, `fenceAlts` holding the frontier costs of each fence below it: the
||| frontier of its finished plans, each plan's rows, order and cost recomputed from the plan itself
||| (Plan.Enumerate.candOf) and the plan validated.
export
planAlternatives : {n : Nat} -> ProblemSpot -> (r : JoinRegion ip n) -> List (List PlanCost) -> Either PlanRefusal (List1 (Alternative r))
planAlternatives spot r fenceAlts =
  case checkBool (regionWidth r <= joinProblemCap) of
    IsFalse _ => Left (RegionTooWide spot (regionWidth r))
    IsTrue fits =>
      case finishedFrontier r (dphyp r fits fenceAlts) of
        [] => Left (NoCompletePlan spot)
        (c :: cs) => realizeAll (c ::: cs)
  where
    realize : (Cand r, PlanCost) -> Either PlanRefusal (Alternative r)
    realize (picked, _) =
      case candOf r fenceAlts picked.fenceChoice picked.plan of
        Missing => Left (NoCompletePlan spot)
        Found c =>
          let (sort, cost) = finish r c
           in case validatePlan r c.plan of
                Invalid found => Left (PlanInvalid spot found)
                Valid ok => Right (MkAlternative (MkRegionPlan r c.plan ok sort c.rows cost) Refl c.fenceChoice)

    realizeAll : List1 (Cand r, PlanCost) -> Either PlanRefusal (List1 (Alternative r))
    realizeAll (x ::: xs) =
      case (realize x, realizeRest xs) of
        (Right a, Right as) => Right (a ::: as)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
        realizeRest : List (Cand r, PlanCost) -> Either PlanRefusal (List (Alternative r))
        realizeRest [] = Right []
        realizeRest (y :: ys) = case (realize y, realizeRest ys) of
          (Right a, Right as) => Right (a :: as)
          (Left why, _) => Left why
          (_, Left why) => Left why

||| A fence's frontier: each alternative's plan and the alternatives of the fences below it that it reads.
record FenceAlts (0 ip : IndexPlan) where
  constructor MkFenceAlts
  fence : Fence ip
  alts : List1 (RegionPlan ip fence.width, List (Nat, Nat))

||| Plan every fence of a problem in order, each reading only fences below it, as its frontier.
planFences : List (Fence ip) -> Either PlanRefusal (List (FenceAlts ip))
planFences fs = go 0 fs []
  where
    go : Nat -> List (Fence ip) -> List (FenceAlts ip) -> Either PlanRefusal (List (FenceAlts ip))
    go _ [] done = Right (reverse done)
    go k (f :: rest) done =
      case planAlternatives (FenceRegion k) f.region (map (\fa => map (\a => (fst a).cost) (forget fa.alts)) (reverse done)) of
        Left why => Left why
        Right as => go (S k) rest (MkFenceAlts f (map (\a => (a.chosen, a.choice)) as) :: done)

||| Each fence's plan under a top alternative's choice: fences resolved from the last down (each is read only by a
||| region above it, already resolved), each taking the alternative its reader chose and adding that alternative's own
||| choices.
resolveFences : List (FenceAlts ip) -> List (Nat, Nat) -> Either PlanRefusal (List (FencePlan ip))
resolveFences fas topChoice = go (reverse (zip (natsBelow (length fas)) fas)) topChoice []
  where
    go : List (Nat, FenceAlts ip) -> List (Nat, Nat) -> List (FencePlan ip) -> Either PlanRefusal (List (FencePlan ip))
    go [] _ done = Right done
    go ((k, fa) :: rest) choice done =
      case map snd (filter (\fj => fst fj == k) choice) of
        [j] => case indexList j (forget fa.alts) of
          Found (rp, below) => go rest (below ++ choice) (MkFencePlan fa.fence rp :: done)
          Missing => Left (NoCompletePlan (FenceRegion k))
        _ => Left (NoCompletePlan (FenceRegion k))

||| A problem planned, with the fact that its top region is the problem's.
public export
record PlannedProblem {0 ip : IndexPlan} (p : Problem ip) where
  constructor MkPlannedProblem
  planned : ProblemPlan ip p.top.output
  0 kindIs : planned.top.region.rowsKind = p.top.rowsKind

||| Plan one problem: its fences in order as frontiers, then its top region's frontier, each top alternative with the
||| fence plans it chose.
export
planProblem : (p : Problem ip) -> RegionSql -> Either PlanRefusal (List1 (PlannedProblem p))
planProblem p sql =
  case problemFaults p sql of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] =>
      case planFences p.fences of
        Left why => Left why
        Right fas =>
          case planAlternatives TopRegion p.top (map (\fa => map (\a => (fst a).cost) (forget fa.alts)) fas) of
            Left why => Left why
            Right tops => withFences fas tops
  where
    one : List (FenceAlts ip) -> Alternative p.top -> Either PlanRefusal (PlannedProblem p)
    one fas a = case resolveFences fas a.choice of
      Left why => Left why
      Right fps => Right (MkPlannedProblem (MkProblemPlan a.chosen (cong (.output) a.isOf) sql fps) (cong (.rowsKind) a.isOf))

    withFences : List (FenceAlts ip) -> List1 (Alternative p.top) -> Either PlanRefusal (List1 (PlannedProblem p))
    withFences fas (x ::: xs) = case (one fas x, rest xs) of
        (Right a, Right as) => Right (a ::: as)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
        rest : List (Alternative p.top) -> Either PlanRefusal (List (PlannedProblem p))
        rest [] = Right []
        rest (y :: ys) = case (one fas y, rest ys) of
          (Right a, Right as) => Right (a :: as)
          (Left why, _) => Left why
          (_, Left why) => Left why

||| Choose the plan of a statement: its fenced problem, its SQL (one for the top region and every fence), and,
||| at quantity 0, the proof that its rows are a set where its top region's rows are one. The least of the top's
||| frontier by the root comparison.
export
selectPlan :
  (p : Problem ip) -> RegionSql -> (0 d : RowsDistinct p.top.rowsKind) -> Either PlanRefusal (PlanEntry ip p.top.output)
selectPlan p sql d =
  case planProblem p sql of
    Left why => Left why
    Right pps =>
      let pp = leastOf (\x => x.planned.top.cost) pps
          top = pp.planned.top
       in Right (MkPlanEntry (OneProblem pp.planned) top.rows top.cost
                   (rewrite pp.kindIs in d))

||| One arm of a union, as the region builder states it: its plan name, its problem (whose output is
||| the statement's) and its SQL.
public export
record ArmInput (0 ip : IndexPlan) (h : Heading) where
  constructor MkArmInput
  name : Bits32
  problem : Problem ip
  0 outIs : problem.top.output = h
  sql : RegionSql

||| Two arms' costs side by side: the larger class and worst rows, the other counts summed, the structural codes in
||| order. Monotone in each argument under Plan.Enumerate.costDominates (maxima, sums, and a concatenation of
||| prefix-free codes), so a combination of arms dominated by another is never the least union.
addArm : PlanCost -> PlanCost -> PlanCost
addArm a b =
  MkPlanCost (maxGrowth a.growth b.growth) (largerBound a.worstRows b.worstRows)
    (a.unboundedPasses + b.unboundedPasses) (a.cappedWork + b.cappedWork) (a.heapFetches + b.heapFetches)
    (a.materializations + b.materializations) (a.methodRank + b.methodRank) (a.tieBreak ++ b.tieBreak)

||| Whether a union is sorted above its arms: to remove duplicates or to deliver a wanted order, or not at all.
data UnionSort = SortedUnion | AppendedUnion

||| A union removing duplicates is sorted; a union of all rows is sorted only to a wanted order.
unionSortOf : UnionKind -> List (SqlIdent, SortDir) -> UnionSort
unionSortOf UnionDistinct _ = SortedUnion
unionSortOf UnionAll (_ :: _) = SortedUnion
unionSortOf UnionAll [] = AppendedUnion

||| The cost of a union of planned arms: the arms' costs side by side over the union's rows; a sort to the union's
||| wanted order above it (n log n over unbounded rows).
unionCost : List PlanCost -> CardBound -> UnionSort -> PlanCost
unionCost cs rows how =
  let base = foldl addArm (MkPlanCost OConst rows 0 0 0 0 0 []) cs
   in case (how, rowsClass rows) of
        (SortedUnion, UnboundedRows) =>
          { growth := maxGrowth base.growth ONLogN, unboundedPasses := S base.unboundedPasses
          , materializations := S base.materializations } base
        (SortedUnion, BoundedRows) => base
        (AppendedUnion, _) => base

||| The plan of a union of rules or a split semijoin: each arm planned
||| alone, every plan name across the arms and their fences distinct; the union's rows bounded by the sum of the arms'
||| (Analysis.Bounds' boundSum); its order the wanted labels'. Charge for duplicate removal even without an order.
export
selectArms :
  (h : Heading) -> (arms : List1 (ArmInput ip h)) -> (order : List (SqlIdent, SortDir)) ->
  (rk : ArmRows) -> (0 d : RowsDistinct (armRowsKind rk)) ->
  Either PlanRefusal (PlanEntry ip h)
selectArms h arms order rk d =
  case armFaults of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] => case planArms arms of
        Left why => Left why
        Right (firstArm ::: restArms) =>
          let rowsOfArm = \fr : List1 (Bits32, ProblemPlan ip h) => (snd (head fr)).top.rows
              bound = foldl (\b, fr => boundSum b (rowsOfArm fr)) (rowsOfArm firstArm) restArms
              combos = foldl extend (map (\np => (np ::: [], (snd np).top.cost)) firstArm) restArms
              finalCost = \combo : (List1 (Bits32, ProblemPlan ip h), PlanCost) =>
                            unionCost (map (\np => (snd np).top.cost) (forget (fst combo))) bound
                              (unionSortOf (unionKind rk) order)
              best = leastOf finalCost combos
              planned = fst best
              names = concatMap (\np => fst np :: map (\fp => fp.fence.name) (snd np).fences) (forget planned)
           in case filter (\nm => length (filter (== nm) names) > 1) names of
                (nm :: _) => Left (ProblemMalformed (PlanNameTwice nm ::: []))
                [] => Right (MkPlanEntry (UnionArms planned order rk) bound (finalCost best) d)
  where
    labelsOf : ArmInput ip h -> List SqlIdent
    labelsOf a = map fst a.sql.select

    ||| Every arm selects the first arm's labels in its order, no arm orders itself (the union is sorted once, above the
    ||| append), and the union is ordered only by labels it selects.
    armFaults : List ProblemFault
    armFaults =
      let first = labelsOf (head arms)
       in concatMap (\a => (if labelsOf a == first then [] else [ArmLabelsDiffer a.name])
                            ++ (if isNil a.problem.top.want then [] else [ArmOrdered a.name])) (forget arms)
          ++ (if all (\od => elem (fst od) first) order then [] else [OrderLabelUnknown])

    ||| One arm's frontier of plans.
    planArm : ArmInput ip h -> Either PlanRefusal (List1 (Bits32, ProblemPlan ip h))
    planArm a = map (map (\pp => (a.name, replace {p = ProblemPlan ip} a.outIs pp.planned))) (planProblem a.problem a.sql)

    ||| Each arm's frontier of plans, in the arms' order.
    planArms : List1 (ArmInput ip h) -> Either PlanRefusal (List1 (List1 (Bits32, ProblemPlan ip h)))
    planArms (a ::: as) = case planArm a of
      Left why => Left why
      Right p => map (p :::) (traverse planArm as)

    ||| The combinations of the arms so far extended by one more arm's frontier, each combination's cost the arms' side
    ||| by side, those another dominates dropped (addArm is monotone, and the union's sort depends only on its rows).
    extend : List1 (List1 (Bits32, ProblemPlan ip h), PlanCost) -> List1 (Bits32, ProblemPlan ip h)
          -> List1 (List1 (Bits32, ProblemPlan ip h), PlanCost)
    extend combos arm =
      let (x ::: xs) = map (\cn => (snoc1 (fst (fst cn)) (snd cn), addArm (snd (fst cn)) (snd (snd cn)).top.cost))
                           (combos `cross` arm)
       in foldl keep (x ::: []) xs
      where
        snoc1 : List1 a -> a -> List1 a
        snoc1 (y ::: ys) z = y ::: (ys ++ [z])

        cross : List1 b -> List1 c -> List1 (b, c)
        cross (b ::: bs) cs = case map (\c => (b, c)) cs of
          (p ::: ps) => p ::: (ps ++ [ (b', c) | b' <- bs, c <- forget cs ])

        keep : List1 (List1 (Bits32, ProblemPlan ip h), PlanCost) -> (List1 (Bits32, ProblemPlan ip h), PlanCost)
            -> List1 (List1 (Bits32, ProblemPlan ip h), PlanCost)
        keep fr x = if any (\y => costDominates (snd y) (snd x)) (forget fr) then fr
                    else x ::: filter (\y => not (costDominates (snd x) (snd y))) (forget fr)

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
data CallPlans : (0 ip : IndexPlan) -> Heading -> Type where
  OnePlan : PlanEntry ip h -> CallPlans ip h
  NarrowWide : (array : String) -> (cap : Nat) -> (narrow : PlanEntry ip h) -> (wide : PlanEntry ip h) -> CallPlans ip h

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
widenRegion : String -> JoinRegion ip n -> JoinRegion ip n
widenRegion a r =
  MkJoinRegion r.output (\s, q => widen a (r.rowsOf s q)) r.rels r.edges r.locals r.constants r.want r.limit r.rowsKind

widenProblem : String -> Problem ip -> Problem ip
widenProblem a p = MkProblem (widenRegion a p.top) (map (\f => MkFence f.kind f.name (widenRegion a f.region) f.exposes) p.fences)

||| An entry's plans' structural codes (each fence's and the top's, with what runs above each).
codeOf : PlanEntry ip h -> List Nat
codeOf e = concatMap (\ap => concatMap (\fp => regionCode fp.chosen) (snd ap).fences ++ regionCode (snd ap).top)
                     (problemsOf e.node)
  where
    regionCode : {0 w : Nat} -> RegionPlan ip w -> List Nat
    regionCode rp = planCode rp.plan ++ (case rp.sort of
                                           Unsorted => [0]
                                           SortTo _ => [1])

||| A statement's plans: at a switch point, the narrow plan (the array's length a parameter factor) and the wide plan
||| (its length a table's size), split only when they differ; one plan otherwise, reporting the wide view's cost, the
||| one it runs at for any length.
export
selectCallPlans :
  (p : Problem ip) -> RegionSql -> (0 d : RowsDistinct p.top.rowsKind) -> SwitchPoint ->
  Either PlanRefusal (CallPlans ip p.top.output)
selectCallPlans p sql d NoSwitch =
  map OnePlan (selectPlan p sql d)
selectCallPlans p sql d (SwitchAt a cap _) =
  case selectPlan p sql d of
    Left why => Left why
    Right narrow =>
      case selectPlan (widenProblem a p) sql d of
        Left why => Left why
        Right wide =>
          if codeOf narrow == codeOf wide
            then Right (OnePlan ({ cost := wide.cost } narrow))
            else Right (NarrowWide a cap narrow ({ bound := narrow.bound } wide))
