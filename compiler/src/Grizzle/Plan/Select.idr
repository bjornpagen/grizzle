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
import Data.List.Quantifiers
import Grizzle.Logical.Rel
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Sql.Advice
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate

%default total

||| The result of validating one join plan against its region.
public export
data Validation : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Type where
  Valid : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> {0 p : JoinPlan {r} rg} -> (0 ok : ValidLowering rg p) -> Validation {r} rg p
  Invalid : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> {0 p : JoinPlan {r} rg} -> (found : List1 Mismatch) -> Validation {r} rg p

export
validatePlan : (rg : JoinRegion {r} ip fv n) -> (p : JoinPlan {r} rg) -> Validation {r} rg p
validatePlan rg p with (planMismatches rg p) proof eq
  _ | [] = Valid (rewrite eq in Refl)
  _ | (m :: ms) = Invalid (m ::: ms)

||| Which join problem a refusal is about: the statement's top region or fence `k`.
public export
data ProblemSpot = TopRegion | FenceRegion Nat

||| Why a statement's problem is malformed: a fence read by no region or by two; two fences of one plan name; two
||| relations of one occurrence (one alias twice); a fenced scan whose probes disagree with its fence's providers (an
||| uncorrelated semijoin or antijoin is not written: its outer side is non-empty by its type); a lateral fence inside
||| an EXISTS reading relations outside it (PostgreSQL leaves that EXISTS a correlated SubPlan); a relation's own predicate (a conjunct over that one occurrence, a claim binding among them) applied
||| anywhere but on the relation itself, above a fence holding it or over other occurrences; no output column.
public export
data ProblemFault
  = FenceReadCount Nat Nat
  | PlanNameTwice PlanName
  | OccurrenceTwice OccId
  | FenceProvidersDiffer ProblemSpot Nat
  | LateralEscapesExists ProblemSpot Nat
  | LocalAboveItsOccurrence ProblemSpot Nat
  | NoOutputColumns ProblemSpot
  | ArmLabelsDiffer PlanName
  | ArmOrdered PlanName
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
  | NoCompletePlan ProblemSpot
  | NoJoinPlan ProblemSpot (List RegionMember) (List RegionEdge)
  | PlanInvalid ProblemSpot (List1 Mismatch)
  | FormNotPlanned Unimplemented
  | PositionedNotBounded PositionedFault
  | RegionUnclosed
  | SeekNotPlanned Nat
  | PositionPastRegion Nat
  | ArmNotSet
  | TermRefused (NonEmpty Refusal)
  | TermBroken Ice

-- ---------------------------------------------------------------------------------------------------------------
-- The problem's own checks.

||| The fences a region reads, with the relation reading each.
fenceReads : {n : Nat} -> JoinRegion {r} ip fv n -> List (Fin n, FenceSig, Nat)
fenceReads rg = concatMap (\i => case (index i rg.rels).source of
                                   FencedRel sig f => [(i, sig, finToNat f)]
                                   _ => []) (everyRel n)

||| Every predicate ordinal a region applies.
ordinalsOf : JoinRegion {r} ip fv n -> List Nat
ordinalsOf rg = map (.ord) (concatMap (\e => edgePreds e) rg.edges ++ map (.pred) rg.locals) ++ map constOrd rg.constants ++ concatMap (\p => case p of { BySeek q => [q.pred.ord]; ByShared _ _ => [] }) rg.probes

||| What a relation reads: an occurrence of its own, or fence `f`.
data RelReads = OwnOccurrence OccId | ThroughFence Nat

relReads : RelSource {r} fv -> RelReads
relReads (TableRel o _ _) = OwnOccurrence o
relReads (ArrayRows o _) = OwnOccurrence o
relReads (BuiltinRows o _) = OwnOccurrence o
relReads (FencedRel _ f) = ThroughFence (finToNat f)
relReads (ImportView o _ _ _) = OwnOccurrence o

||| A fence's region, where its body is one (a statement fence's regions are its own statement's).
regionOf : Fence {r} ip fv -> Lookup (w : Nat ** JoinRegion {r} ip fv w)
regionOf f = case f.body of
  RegionBody {width} rg _ => Found (width ** rg)
  StatementBody _ _ => Missing

||| Where each predicate is applied: its ordinal and the region (the top or a fence) whose plan applies it, as an edge,
||| a relation's own predicate or a constant. Access.Terms reads this to check a claim binding is evaluated with the
||| occurrence it binds.
export
conjunctRegions : Problem {r} ip -> List (Nat, ProblemSpot)
conjunctRegions p =
  map (\k => (k, TopRegion)) (ordinalsOf p.top)
  ++ concatMap (\kf => case regionOf (snd kf).item of
                          Found (_ ** rg) => map (\k => (k, FenceRegion (fst kf))) (ordinalsOf rg)
                          Missing => [])
                (zip (natsBelow p.fenceCount) (teleItems p.fences))

regionFaults : {n : Nat} -> (statementFence : Nat -> Bool) -> ProblemSpot -> JoinRegion {r} ip fv n -> List ProblemFault
regionFaults {r} statementFence spot rg =
  concatMap order (fenceReads rg)
  ++ concatMap escapes (fenceReads rg)
  ++ concatMap ownLocal rg.locals
  ++ concatMap oneOccurrenceEdge rg.edges
  where
    ||| A conjunct over one occurrence (a claim binding among them) is applied on that occurrence's own relation,
    ||| never above a fence holding it: a local predicate of one occurrence is its relation's, and no edge reads one. A
    ||| statement fence's read holds no occurrence of its body's: the occurrence it exposes is the reading relation's own.
    ownLocal : LocalPred {r} n -> List ProblemFault
    ownLocal l = case (predReads l.pred.spell, relReads (index l.rel rg.rels).source) of
      ([(o, _)], OwnOccurrence o') => if o == o' then [] else [LocalAboveItsOccurrence spot l.pred.ord]
      ([(o, _)], ThroughFence k) => case (index l.rel rg.rels).source of
        FencedRel sig _ => if andB (statementFence k) (all (\e => fst e == o) sig.exposes) then [] else [LocalAboveItsOccurrence spot l.pred.ord]
        _ => [LocalAboveItsOccurrence spot l.pred.ord]
      _ => []

    oneOccurrenceEdge : Edge {r} n -> List ProblemFault
    oneOccurrenceEdge e = concatMap (\k => if length (predReads k.spell) == 1 then [LocalAboveItsOccurrence spot k.ord] else [])
                                    (edgePreds e)

    firstNeeds : Fin n -> RelSet n
    firstNeeds rel = (index rel rg.rels).accesses.neHead.needs

    order : (Fin n, FenceSig, Nat) -> List ProblemFault
    order (rel, sig, _) =
      if isLateral sig.kind == isNone (firstNeeds rel) then [FenceProvidersDiffer spot (finToNat rel)] else []

    ||| A lateral or tested fence on a semijoin's or antijoin's inner side reads only relations of that side (a tested
    ||| fence's own test, whose whole inner side it is, reads its outer side: its correlation).
    escapes : (Fin n, FenceSig, Nat) -> List ProblemFault
    escapes (rel, sig, _) =
      let ps = firstNeeds rel in
      if orB (not (isLateral sig.kind))
             (all (\e => orB (e.kind == JoinInner) (orB (not (member rel e.right)) (orB (e.right == single rel) (subsetOf ps e.right)))) rg.edges)
        then [] else [LateralEscapesExists spot (finToNat rel)]

||| Whether the statement built from a problem has output columns: a standalone statement or union arm requires a
||| non-empty `RegionSql.select`, whereas a grouped statement supplies its outputs through `GroupItems` (bare
||| `COUNT(*)` reads no inner column, so its inner `RegionSql.select` is empty).
data OutputPresence = HasOutputs | LacksOutputs

||| Whether a grouped statement has at least one output item, and has inner select items whenever any item reads an
||| inner column.
itemsOutput : {0 inner : Heading r} -> {0 fs : List (Attribute r)} -> GroupItems {r} inner fs -> RegionSql r -> OutputPresence
itemsOutput NoGroupItems _ = LacksOutputs
itemsOutput (GroupKeyItem _ _ _) sql = if isNil sql.select then LacksOutputs else HasOutputs
itemsOutput (GroupAggItem _ _ _ _ _) sql = if isNil sql.select then LacksOutputs else HasOutputs
itemsOutput (GroupCountItem _ _ rest) sql = if andB (readsInner rest) (isNil sql.select) then LacksOutputs else HasOutputs
  where
    readsInner : {0 gs : List (Attribute r)} -> GroupItems {r} inner gs -> Bool
    readsInner NoGroupItems = False
    readsInner (GroupKeyItem _ _ _) = True
    readsInner (GroupAggItem _ _ _ _ _) = True
    readsInner (GroupCountItem _ _ more) = readsInner more

||| Every fault of a problem: each region's own, each fence read by exactly one region, plan names distinct, an output.
problemFaults : OutputPresence -> Problem {r} ip -> List ProblemFault
problemFaults {r} out p =
  let fences = teleItems p.fences
      statementFence = \k => any (\kf => andB (fst kf == k) (case regionOf (snd kf).item of { Found _ => False; Missing => True }))
                                 (zip (natsBelow p.fenceCount) fences)
      fenceFaults = concatMap (\kf => case regionOf (snd kf).item of
                                        Found (_ ** rg) => regionFaults statementFence (FenceRegion (fst kf)) rg
                                        Missing => [])
                              (zip (natsBelow p.fenceCount) fences)
      topFaults = regionFaults statementFence TopRegion p.top
      reads = concatMap (\f => case regionOf f.item of { Found (_ ** rg) => map (\x => snd (snd x)) (fenceReads rg); Missing => [] }) fences
              ++ map (\x => snd (snd x)) (fenceReads p.top)
      counts = concatMap (\k => let c = length (filter (== k) reads) in if c == 1 then [] else [FenceReadCount k c])
                         (natsBelow p.fenceCount)
      names = map (\f => f.item.name) fences
      twice = map PlanNameTwice (nub (filter (\nm => length (filter (== nm) names) > 1) names))
      occs = occurrencesOf p.top ++ concatMap (\f => case regionOf f.item of { Found (_ ** rg) => occurrencesOf rg; Missing => [] }) fences
      occTwice = map OccurrenceTwice (nub (filter (\o => length (filter (== o) occs) > 1) occs))
      output = case out of
        HasOutputs => []
        LacksOutputs => [NoOutputColumns TopRegion]
   in fenceFaults ++ topFaults ++ counts ++ twice ++ occTwice ++ output
  where
    occurrencesOf : {0 lv, w : Nat} -> JoinRegion {r} ip lv w -> List OccId
    occurrencesOf rg = concatMap (\rr => case rr.source of
                                          TableRel o _ _ => [o]
                                          ArrayRows o _ => [o]
                                          BuiltinRows o _ => [o]
                                          ImportView o _ _ _ => [o]
                                          FencedRel _ _ => []) (toList rg.rels)


-- ---------------------------------------------------------------------------------------------------------------
-- Regions.

||| The class of a plan of class `g` whose unbounded rows (at most N^p, p a constant the tables' sizes' exponent bounds) are
||| sorted: sorting its k output rows costs O(k log k), and k <= N^p for a constant p, so O(log n) per row: an
||| output-sensitive plan stays output-sensitive (a full scan sorted is n log n). Ranking the sort of a plan's own output
||| with a full scan's n log n let a whole walk delivering the order tie, and win, against seeks whose output is sorted.
sortedGrowth : Growth -> Growth
sortedGrowth g = if growthRank g <= growthRank OOutputSeek then OOutputSeek else maxGrowth g ONLogN

||| A candidate's finished form: its top (Plan.Node.topSortOf: none where its plan delivers the wanted order, else a
||| sort to it) and its cost, the sort's added (sortedGrowth over its rows, one more pass and one more materialization
||| over unbounded rows). Rows above N stay output-sensitive too: producing them already costs one step a row, and the
||| sort adds O(log n) a row; ranking them super-linear made every plan of such a region tie at the top class, so its
||| tie-break, not its work, chose (a lead rereading every course of a grade beat keyed probes).
finish : (rg : JoinRegion {r} ip fv n) -> (c : Cand {r} rg) -> (TopSort {r} rg c.plan, PlanCost)
finish rg c =
  case topSortOf rg c.plan of
    s@(Unsorted _) => (s, c.cost)
    s@(SortTo _) =>
      (s,
       { growth := sortGrowth
       , unboundedPasses := (if isBounded c.rows then c.cost.unboundedPasses else S c.cost.unboundedPasses)
       , materializations := S c.cost.materializations } c.cost)
  where
    sortGrowth : Growth
    sortGrowth =
      if isBounded c.rows then c.cost.growth
      else sortedGrowth c.cost.growth

-- The finished cost of a candidate (adding the top sort when `c.ordering` does not deliver `rg.want`), without
-- re-walking `c.plan` via `topSortOf`/`deliveredOrder`.
finishCost : (rg : JoinRegion {r} ip fv n) -> Cand {r} rg -> PlanCost
finishCost rg c =
  if isOrderPrefix rg.want c.ordering then c.cost
  else
    { growth := if isBounded c.rows then c.cost.growth else sortedGrowth c.cost.growth
    , unboundedPasses := if isBounded c.rows then c.cost.unboundedPasses else S c.cost.unboundedPasses
    , materializations := S c.cost.materializations } c.cost

||| The frontier of a region's finished candidates: each complete plan's cost after `finishCost`, kept unless another's
||| dominates it (Plan.Enumerate.costDominates). Every complete plan of a region may stand for any other above it (a
||| fence's scan delivers no order and reads nothing of its plan but its cost), so the root is one class.
finishedFrontier : (rg : JoinRegion {r} ip fv n) -> List (Cand {r} rg) -> List (Cand {r} rg, PlanCost)
finishedFrontier {r} rg = foldl keep []
  where
    keep : List (Cand {r} rg, PlanCost) -> Cand {r} rg -> List (Cand {r} rg, PlanCost)
    keep fr c =
      let k = finishCost rg c
       in if any (\d => costDominates (snd d) k) fr then fr
          else (c, k) :: filter (\d => not (costDominates k (snd d))) fr

||| One alternative of a region's frontier: its plan, of that region, and the alternative each fence it reads takes.
public export
record Alternative {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} (rg : JoinRegion {r} ip fv n) where
  constructor MkAlternative
  chosen : RegionPlan {r} ip fv n
  0 isOf : chosen.region = rg
  choice : List (Nat, Nat)

||| The least of a frontier in the root's two steps (Plan.Node.leastPlan: those no other outranks by its work, then the
||| least by compareCost, which ends in the plan's structural code).
leastOf : (a -> PlanCost) -> List1 a -> a
leastOf = leastPlan

-- Realize and validate one candidate from a region's frontier: recomputes rows, order and cost afresh via `candOf`
-- and checks every invariant via `validatePlan`.
realizeCand : ProblemSpot -> (rg : JoinRegion {r} ip fv n) -> Vect fv (List PlanCost) -> Cand {r} rg -> Either PlanRefusal (Alternative {r} rg)
realizeCand spot rg fenceAlts picked =
  case candOf rg fenceAlts picked.fenceChoice picked.plan of
    Missing => Left (NoCompletePlan spot)
    Found c =>
      let (sort, cost) = finish rg c
       in case validatePlan rg c.plan of
            Invalid found => Left (PlanInvalid spot found)
            Valid ok => Right (MkAlternative (MkRegionPlan rg c.plan ok sort c.rows cost) Refl c.fenceChoice)

noJoinRefusal : {n : Nat} -> ProblemSpot -> JoinRegion {r} ip fv n -> PlanRefusal
noJoinRefusal {r} spot rg = NoJoinPlan spot (map member (everyRel n)) (map edgeOf' rg.edges)
  where
    member : Fin n -> RegionMember
    member i =
      let rr = index i rg.rels
          occ = \o : OccId => cast {to = Integer} o.occNumber
          src = case rr.source of
                  TableRel o q _ => SourceTable (occ o) q
                  ArrayRows o _ => SourceRows (occ o)
                  FencedRel _ f => SourceFence (finToNat f)
                  BuiltinRows o _ => SourceBuiltin (occ o)
                  ImportView o q _ _ => SourceImport (occ o) q
       in MkRegionMember (finToNat i) src (map (\a => map finToNat (members a.needs)) (neToList rr.accesses))
    edgeOf' : Edge {r} n -> RegionEdge
    edgeOf' e = MkRegionEdge (case e.kind of { JoinInner => EdgeInner; JoinSemi => EdgeSemi; JoinAnti => EdgeAnti })
                             (map finToNat (members e.left)) (map finToNat (members e.right))

||| Plan one region of at most eight relations, `fenceAlts` holding the frontier costs of each fence below it: the
||| frontier of its finished plans, each plan's rows, order and cost recomputed from the plan itself
||| (Plan.Enumerate.candOf) and the plan validated.
export
planAlternatives : {n : Nat} -> ProblemSpot -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> Either PlanRefusal (List1 (Alternative {r} rg))
planAlternatives {r} spot rg fits fenceAlts =
  case finishedFrontier rg (dphyp rg fits fenceAlts) of
    [] => Left (noJoinRefusal spot rg)
    (c :: cs) => realizeAll (c ::: cs)
  where
    realizeAll : List1 (Cand {r} rg, PlanCost) -> Either PlanRefusal (List1 (Alternative {r} rg))
    realizeAll (x ::: xs) =
      case (realizeCand spot rg fenceAlts (fst x), realizeRest xs) of
        (Right a, Right as) => Right (a ::: as)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
        realizeRest : List (Cand {r} rg, PlanCost) -> Either PlanRefusal (List (Alternative {r} rg))
        realizeRest [] = Right []
        realizeRest (y :: ys) = case (realizeCand spot rg fenceAlts (fst y), realizeRest ys) of
          (Right a, Right as) => Right (a :: as)
          (Left why, _) => Left why
          (_, Left why) => Left why

-- Select the unique minimum-cost non-outranked candidate in O(F log F) instead of O(F^2) finishedFrontier + leastPlan:
-- sorting by `compareCost` puts every potential outranker of `y` (which must have `growthRank <=` and `worstRows <=`)
-- in the prefix up through `y`'s own `(growthRank, worstRows)` group, so the first non-outranked candidate wins.
selectBestCand : (rg : JoinRegion {r} ip fv n) -> List1 (Cand {r} rg) -> Cand {r} rg
selectBestCand rg (c0 ::: cs0) =
  let sorted = sortBy (\a, b => compareCost (snd a) (snd b)) (map (\c => (c, finishCost rg c)) (c0 :: cs0))
   in pick [] sorted
  where
    sameOrBetterBound : PlanCost -> PlanCost -> Bool
    sameOrBetterBound x y =
      case compare (growthRank x.growth) (growthRank y.growth) of
        LT => True
        GT => False
        EQ => compareBound x.worstRows y.worstRows /= GT

    takeGroup : PlanCost -> List (Cand {r} rg, PlanCost) -> List PlanCost
    takeGroup _ [] = []
    takeGroup k ((_, z) :: zs) = if sameOrBetterBound z k then z :: takeGroup k zs else []

    pick : List PlanCost -> List (Cand {r} rg, PlanCost) -> Cand {r} rg
    pick _ [] = c0
    pick prev ((cand, k) :: rest) =
      let rivals = takeGroup k rest in
      if any (\z => outranks z k) prev || any (\z => outranks z k) rivals
        then pick (k :: prev) rest
        else cand

-- Select and validate the single least-cost plan of a top region without realizing losing frontier candidates.
selectBestAlternative : {n : Nat} -> ProblemSpot -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> Either PlanRefusal (Alternative {r} rg)
selectBestAlternative spot rg fits fenceAlts =
  case dphyp rg fits fenceAlts of
    [] => Left (noJoinRefusal spot rg)
    (c :: cs) => realizeCand spot rg fenceAlts (selectBestCand rg (c ::: cs))

||| A rule reading no relation's cost: one row, of no work beyond its constant probes (each one key seek, run once).
export
rowCost : PlanCost
rowCost = MkPlanCost OConst (atMost 1) noWork 0 0 0 0 0 (ArmsKey [])

||| A part's cost: its problem's top cost, or a row's.
partCost : PlanPart {r} ip -> PlanCost
partCost (ProblemPart pp) = pp.top.cost
partCost (RowPart _) = rowCost
partCost (SharedPart _ _ _) = rowCost

||| A statement fence's cost, as a reader of it costs it: its parts' worst cost.
statementCost : PlanEntry {r} ip h -> PlanCost
statementCost e = case map (\(_, p) => partCost p) (entryProblems e) of
  [] => rowCost
  (c :: cs) => foldl (\b, y => if compareCost y b == GT then y else b) c cs

||| One alternative plan of a fence body: its chosen plan, its cost, and the alternatives of the fences below it that it
||| reads.
record FenceAlt {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} {0 lv : Nat} (body : FenceBody {r} ip lv) where
  constructor MkFenceAlt
  chosen : ChosenBody {r} body
  cost : PlanCost
  below : List (Nat, Nat)

||| A fence's frontier: each alternative's plan and the alternatives of the fences below it that it reads (a statement
||| fence has one: its entry, planned before it).
record FenceAlts {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (lv : Nat) where
  constructor MkFenceAlts
  fence : Fence {r} ip lv
  alts : List1 (FenceAlt {r} fence.body)

||| Each fence's frontier costs, by its position.
altCosts : Tele (FenceAlts {r} ip) k -> Vect k (List PlanCost)
altCosts Lin = []
altCosts (t :< fa) = snoc (altCosts t) (map (.cost) (forget fa.alts))

||| Plan every fence of a problem in order, each reading only fences before it, as its frontier: a region's
||| alternatives, a statement's own plan.
planFences : {k : Nat} -> Tele (Fence {r} ip) k -> Either PlanRefusal (Tele (FenceAlts {r} ip) k)
planFences Lin = Right Lin
planFences {k = S j} (t :< MkFence kind nm (RegionBody region fits) ex) = case planFences t of
  Left why => Left why
  Right fas => case planAlternatives (FenceRegion j) region fits (altCosts fas) of
    Left why => Left why
    Right as => Right (fas :< MkFenceAlts (MkFence kind nm (RegionBody region fits) ex)
                                (map (\a => MkFenceAlt (replace {p = \x => ChosenBody (RegionBody x fits)} a.isOf (ChosenRegion a.chosen))
                                                       a.chosen.cost a.choice) as))
planFences {k = S j} (t :< MkFence kind nm (StatementBody row entry) ex) = case planFences t of
  Left why => Left why
  Right fas => Right (fas :< MkFenceAlts (MkFence kind nm (StatementBody row entry) ex) (MkFenceAlt ChosenStatement (statementCost entry) [] ::: []))

||| Each fence's plan under a top alternative's choice: fences resolved from the last down (each is read only by a
||| region after it, already resolved), each taking the alternative its reader chose and adding that alternative's own
||| choices.
resolveFences : {k : Nat} -> Tele (FenceAlts {r} ip) k -> List (Nat, Nat) -> Either PlanRefusal (Tele (FencePlan {r} ip) k)
resolveFences Lin _ = Right Lin
resolveFences {k = S j} (t :< fa) choice =
  case (map snd (filter (\fj => fst fj == j) choice), fa.fence.kind, fa.alts) of
    ([ix], _, _) => case indexList ix (forget fa.alts) of
      Found alt => map (\ps => ps :< MkFencePlan fa.fence alt.chosen) (resolveFences t (alt.below ++ choice))
      Missing => Left (NoCompletePlan (FenceRegion j))
    _ => Left (NoCompletePlan (FenceRegion j))

||| A problem planned, with the fact that its top region is the problem's.
public export
record PlannedProblem {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} (p : Problem {r} ip) where
  constructor MkPlannedProblem
  planned : ProblemPlan {r} ip p.top.output

||| Plan one problem with its output presence already decided: its fences in order as frontiers, then its top region's
||| frontier, each top alternative with the fence plans it chose.
planProblemWith : OutputPresence -> (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
planProblemWith {r} out p sql d =
  case problemFaults out p of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] =>
      case planFences p.fences of
        Left why => Left why
        Right fas =>
          case planAlternatives TopRegion p.top p.topFits (altCosts fas) of
            Left why => Left why
            Right tops => withFences fas tops
  where
    one : Tele (FenceAlts {r} ip) p.fenceCount -> Alternative {r} p.top -> Either PlanRefusal (PlannedProblem {r} p)
    one fas a = case resolveFences fas a.choice of
      Left why => Left why
      Right fps => Right (MkPlannedProblem (MkProblemPlan a.chosen (cong (.output) a.isOf)
                                                  (replace {p = RowsDistinct {r} q} (sym (cong (.rowsKind) a.isOf)) d) sql fps))

    withFences : Tele (FenceAlts {r} ip) p.fenceCount -> List1 (Alternative {r} p.top) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
    withFences fas (x ::: xs) = case (one fas x, rest xs) of
        (Right a, Right as) => Right (a ::: as)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
        rest : List (Alternative {r} p.top) -> Either PlanRefusal (List (PlannedProblem {r} p))
        rest [] = Right []
        rest (y :: ys) = case (one fas y, rest ys) of
          (Right a, Right as) => Right (a :: as)
          (Left why, _) => Left why
          (_, Left why) => Left why

||| Plan one problem: its fences in order as frontiers, then its top region's frontier, each top alternative with the
||| fence plans it chose.
export
planProblem : (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
planProblem p sql d = planProblemWith (if isNil sql.select then LacksOutputs else HasOutputs) p sql d

-- Select the single least-cost plan of a problem (validating and resolving fences only for the winner).
selectOneProblemWith : OutputPresence -> (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (PlannedProblem {r} p)
selectOneProblemWith {r} out p sql d =
  case problemFaults out p of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] =>
      case planFences p.fences of
        Left why => Left why
        Right fas =>
          case selectBestAlternative TopRegion p.top p.topFits (altCosts fas) of
            Left why => Left why
            Right a => case resolveFences fas a.choice of
              Left why => Left why
              Right fps => Right (MkPlannedProblem (MkProblemPlan a.chosen (cong (.output) a.isOf)
                                  (replace {p = RowsDistinct {r} q} (sym (cong (.rowsKind) a.isOf)) d) sql fps))

||| Choose the plan of a statement: its fenced problem, its SQL (one for the top region and every fence), and,
||| at quantity 0, the proof that its rows are a set where its top region's rows are one. The least of the top's
||| frontier by the root comparison.
export
selectPlan :
  (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (PlanEntry {r} ip p.top.output)
selectPlan p sql d =
  map (\pp => MkPlanEntry (OneProblem pp.planned) [])
    (selectOneProblemWith (if isNil sql.select then LacksOutputs else HasOutputs) p sql d)

||| Choose the plan of a grouped statement over its inner problem: its fences and top region planned as `selectPlan`
||| does, with its output columns supplied by `items` rather than `sql.select` (so an empty inner heading for bare
||| `COUNT(*)` is accepted whenever `items` is non-empty).
export
selectGrouped :
  {inner : Heading r} -> {0 hd : Heading r} ->
  (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> (0 out : p.top.output = inner)
  -> GroupItems {r} inner hd.attributes -> List (SqlIdent, SortDir) -> RowLimit r
  -> Either PlanRefusal (PlanEntry {r} ip hd)
selectGrouped p sql d out items order limit =
  map (\pp => MkPlanEntry (Grouped (replace {p = ProblemPlan ip} out pp.planned) items order limit) [])
    (selectOneProblemWith (itemsOutput items sql) p sql d)

||| A join problem as the region builder states it: its problem (whose output is the statement's) and its SQL.
public export
record ProblemInput {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkProblemInput
  problem : Problem {r} ip
  0 outIs : problem.top.output = h
  sql : (RegionSql r)
  ||| The term the arm was planned from, and the proof its rows are a set where its region's are.
  {0 query : (SomeRel r)}
  0 distinct : RowsDistinct {r} query problem.top.rowsKind

||| A grouped aggregation arm as the region builder states it: its inner join problem, its SQL, its grouped output
||| items, and its own order and limit.
public export
record GroupedInput {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkGroupedInput
  {inner : Heading r}
  problem : Problem {r} ip
  0 outIs : problem.top.output = inner
  sql : (RegionSql r)
  {0 query : (SomeRel r)}
  0 distinct : RowsDistinct {r} query problem.top.rowsKind
  items : GroupItems {r} inner (attributes h)
  order : List (SqlIdent, SortDir)
  limit : RowLimit r

||| What an arm reads: a join problem, no relation (one row, ConstRow), or a grouped aggregation over one problem.
public export
data ArmBody : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (h : Heading r) -> Type where
  ProblemBody : ProblemInput {r} ip h -> ArmBody {r} ip h
  RowBody : ConstRow {r} ip -> ArmBody {r} ip h
  GroupedBody : GroupedInput {r} ip h -> ArmBody {r} ip h

||| One arm of a union (or a statement's one region), as the region builder states it: its plan name and its body.
public export
record ArmInput {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkArmInput
  name : PlanName
  body : ArmBody {r} ip h

||| An arm's output SQL labels, in heading order: for a grouped arm its grouped items' labels (its inner SQL select list
||| is empty for bare COUNT(*)).
export
armLabels : ArmInput {r} ip h -> List SqlIdent
armLabels a = case a.body of
  ProblemBody p => map fst p.sql.select
  RowBody row => map fst row.rowSql.select
  GroupedBody g => groupItemLabels g.items

||| An arm's kind of rows: its problem's, or a set (one row, or a grouping distinct by its keys).
export
armInputRows : ArmInput {r} ip h -> RowsKind
armInputRows a = case a.body of
  ProblemBody p => p.problem.top.rowsKind
  RowBody _ => SetRows
  GroupedBody _ => SetRows

||| Whether an arm orders its own rows: its problem's wanted order, a grouped arm's order, or none for a row.
ordersItself : ArmInput {r} ip h -> Bool
ordersItself a = case a.body of
  ProblemBody p => not (isNil p.problem.top.want)
  RowBody _ => False
  GroupedBody g => not (isNil g.order)

||| One row is a set: it fits every union's kind.
rowFits : (rk : ArmRows) -> ArmFits rk SetRows
rowFits ArmSet = Refl
rowFits RuleSet = ()
rowFits ArmBag = ()

||| One arm's chosen plan: its problem's, its row, or its grouped problem.
data ArmChoice : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (h : Heading r) -> Type where
  ChoseProblem : ProblemPlan {r} ip h -> ArmChoice {r} ip h
  ChoseRow : ConstRow {r} ip -> ArmChoice {r} ip h
  ChoseGrouped : {inner : Heading r} -> ProblemPlan {r} ip inner -> GroupItems {r} inner (attributes h)
              -> List (SqlIdent, SortDir) -> RowLimit r -> ArmChoice {r} ip h

choiceCost : ArmChoice {r} ip h -> PlanCost
choiceCost (ChoseProblem pp) = pp.top.cost
choiceCost (ChoseRow _) = rowCost
choiceCost (ChoseGrouped pp _ _ _) = pp.top.cost

choiceRows : ArmChoice {r} ip h -> CardBound
choiceRows (ChoseProblem pp) = pp.top.rows
choiceRows (ChoseRow _) = atMost 1
choiceRows (ChoseGrouped pp _ _ _) = pp.top.rows

choiceFences : ArmChoice {r} ip h -> List PlanName
choiceFences (ChoseProblem pp) = map (\t => t.item.fence.name) (teleItems pp.fences)
choiceFences (ChoseRow _) = []
choiceFences (ChoseGrouped pp _ _ _) = map (\t => t.item.fence.name) (teleItems pp.fences)

||| Whether a kind of rows is a set.
isSetRows : (k : RowsKind) -> Lookup (k = SetRows)
isSetRows SetRows = Found Refl
isSetRows _ = Missing

||| One planned arm with its rows as the union's kind asks of them: a set for a union of disjoint sets (refused ArmNotSet
||| where its rows are no set, by its own problem; one row or a grouping is a set), nothing for a deduplicated union or a bag.
armPlan : (rk : ArmRows) -> (PlanName, ArmChoice {r} ip h) -> Either PlanRefusal (ArmPlan {r} ip h rk)
armPlan rk (nm, ChoseRow row) = Right (RowArm nm row (rowFits rk))
armPlan rk (nm, ChoseGrouped pp items order lim) = Right (GroupedArm nm pp items order lim (rowFits rk))
armPlan ArmSet (nm, ChoseProblem p) = case isSetRows p.top.region.rowsKind of
  Found isSet => Right (ProblemArm nm p isSet)
  Missing => Left ArmNotSet
armPlan RuleSet (nm, ChoseProblem p) = Right (ProblemArm nm p ())
armPlan ArmBag (nm, ChoseProblem p) = Right (ProblemArm nm p ())

||| Every planned arm with its rows as the union's kind asks of them.
armPlans : (rk : ArmRows) -> List1 (PlanName, ArmChoice {r} ip h) -> Either PlanRefusal (List1 (ArmPlan {r} ip h rk))
armPlans rk (a ::: as) = case (armPlan rk a, traverse (armPlan rk) as) of
  (Right x, Right xs) => Right (x ::: xs)
  (Left why, _) => Left why
  (_, Left why) => Left why

||| Two arms' costs side by side: the larger class and worst rows, the other counts summed, the structural codes in
||| order. Monotone in each argument under Plan.Enumerate.costDominates (maxima, sums, and a concatenation of
||| prefix-free codes), so a combination of arms dominated by another is never the least union.
addArm : PlanCost -> PlanCost -> PlanCost
addArm a b =
  MkPlanCost (maxGrowth a.growth b.growth) (largerBound a.worstRows b.worstRows) (addWork a.work b.work)
    (a.unboundedPasses + b.unboundedPasses) (a.cappedWork + b.cappedWork) (a.heapFetches + b.heapFetches)
    (a.materializations + b.materializations) (a.methodRank + b.methodRank) (armsKey a.tieBreak b.tieBreak)

||| Whether a union is sorted above its arms: to remove duplicates or to deliver a wanted order, or not at all.
data UnionSort = SortedUnion | AppendedUnion

||| A union removing duplicates is sorted; a union of all rows is sorted only to a wanted order.
unionSortOf : UnionKind -> List (SqlIdent, SortDir) -> UnionSort
unionSortOf UnionDistinct _ = SortedUnion
unionSortOf UnionAll (_ :: _) = SortedUnion
unionSortOf UnionAll [] = AppendedUnion

||| The cost of a union of planned arms: the arms' costs side by side over the union's rows; a sort to the union's
||| wanted order above it (sortedGrowth over unbounded rows).
unionCost : List PlanCost -> CardBound -> UnionSort -> PlanCost
unionCost cs rows how =
  let base = foldl addArm (MkPlanCost OConst rows noWork 0 0 0 0 0 (ArmsKey [])) cs
   in case (how, rowsClass rows) of
        (SortedUnion, UnboundedRows) =>
          { growth := sortedGrowth base.growth, unboundedPasses := S base.unboundedPasses
          , materializations := S base.materializations } base
        (SortedUnion, BoundedRows) => base
        (AppendedUnion, _) => base

||| The plan of a union of rules or a split semijoin: each arm planned
||| alone, every plan name across the arms and their fences distinct; the union's rows bounded by the sum of the arms'
||| (Analysis.Bounds' boundSum); its order the wanted labels'. Charge for duplicate removal even without an order.
export
selectArms :
  (h : (Heading r)) -> (arms : List1 (ArmInput {r} ip h)) -> (order : List (SqlIdent, SortDir)) -> RowLimit r ->
  (rk : ArmRows) -> Either PlanRefusal (PlanEntry {r} ip h)
selectArms {r} h arms order limit rk =
  case armFaults of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] => case planArms arms of
        Left why => Left why
        Right planned =>
          let names = concatMap (\np => fst np :: choiceFences (snd np)) (forget planned)
           in case filter (\nm => length (filter (== nm) names) > 1) names of
                (nm :: _) => Left (ProblemMalformed (PlanNameTwice nm ::: []))
                [] => map (\aps => MkPlanEntry (UnionArms rk aps order limit) []) (armPlans rk planned)
  where
    labelsOf : ArmInput {r} ip h -> List SqlIdent
    labelsOf = armLabels

    ||| Every arm selects the first arm's labels in its order, no arm of an unlimited union orders itself (the union is
    ||| sorted once, above the append; a limited union's arms are ordered and cut, merged by their order), and the union
    ||| is ordered only by labels it selects.
    armFaults : List ProblemFault
    armFaults =
      let first = labelsOf (head arms)
       in concatMap (\a => (if labelsOf a == first then [] else [ArmLabelsDiffer a.name])
                            ++ (case (ordersItself a, limit) of
                                  (False, _) => []
                                  (True, FirstRows _) => []
                                  (True, AllRows) => [ArmOrdered a.name])) (forget arms)
          ++ (if all (\od => elem (fst od) first) order then [] else [OrderLabelUnknown])

    ||| One arm's least-cost plan: its problem's, its one row, or its grouped problem's.
    planArm : ArmInput {r} ip h -> Either PlanRefusal (PlanName, ArmChoice {r} ip h)
    planArm a = case a.body of
      ProblemBody p =>
        map (\pp => (a.name, ChoseProblem (replace {p = ProblemPlan ip} p.outIs pp.planned)))
            (selectOneProblemWith (if isNil p.sql.select then LacksOutputs else HasOutputs) p.problem p.sql p.distinct)
      RowBody row => Right (a.name, ChoseRow row)
      GroupedBody g =>
        map (\pp => (a.name, ChoseGrouped (replace {p = ProblemPlan ip} g.outIs pp.planned) g.items g.order g.limit))
            (selectOneProblemWith (itemsOutput g.items g.sql) g.problem g.sql g.distinct)

    ||| Each arm's chosen plan, in the arms' order.
    planArms : List1 (ArmInput {r} ip h) -> Either PlanRefusal (List1 (PlanName, ArmChoice {r} ip h))
    planArms (a ::: as) = case planArm a of
      Left why => Left why
      Right p => map (p :::) (traverse planArm as)

