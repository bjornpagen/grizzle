||| The planner's search against exhaustive enumeration. For a join region, every legal plan (every split of every
||| relation set into an outer and an inner side, every method and join shape, kept only where Plan.Node's validator
||| finds no mismatch) is costed by Plan.Enumerate.candOf, the cost the enumeration itself uses, and the best is compared
||| with what dphyp keeps. The first region is the three-occurrence counterexample of the 13 Dec directive (section 7):
||| an equijoin of 0 and 1 and a non-equi hyperedge of {0, 1} and 2, index walks, no delivered order.
module PlanSearchTest

import Data.List
import Data.List1
import Decidable.Decidable
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Refusal
import System
import System.Clock

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Fixtures: n tables t0 .. t(n-1), each one int8 column `a`, each read by an index walk of its key's index.

qn : Nat -> QualName
qn i = MkQualName (MkSchemaName "s") ("t" ++ show i)

headingOf : Nat -> Heading
headingOf i = MkHeading (qn i) [MkAttribute "a" TyInt8] Refl

colOf : Nat -> ColRef
colOf i = MkColRef i (fromInteger (natToInteger i)) (spell (FenceColumn 0))

||| The most tables a fixture region reads (the 12-relation chain).
tableCount : Nat
tableCount = 12

||| Table i's walk of its key's index.
demandOf : Nat -> SeekDemand
demandOf i = MkSeekDemand (qn i) [] [] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0]) (MkDeclPath DeclSchema (qn i)) []

||| The fixtures' one index plan, every table's key index planned over one demand per table, and each table's seek in
||| it: every region the test builds scans elements of this one plan, as a statement's scans are its installation's.
record Fixture where
  constructor MkFixture
  plan : IndexPlan
  seekOf : Nat -> Lookup (d : SeekDemand ** PlannedSeek plan d)

seekAt : {ds : List SeekDemand} -> Seeks ip ds -> Nat -> Lookup (d : SeekDemand ** PlannedSeek ip d)
seekAt {ds = []} [] _ = Missing
seekAt {ds = d :: _} (s :: _) Z = Found (d ** s)
seekAt {ds = _ :: _} (_ :: ss) (S k) = seekAt ss k

fixture : Fixture
fixture =
  let tables = natsBelow tableCount
      deps = MkDependencies (mapFromList (map (\i => (qn i, MkRelDeps ["a"] (MkNonEmpty (MkNonEmpty 0 []) []) [])) tables)) []
   in case planIndexes (map (\i => MkIndex (qn i) (MkNonEmpty 0 []) KeyIndex) tables) deps (map demandOf tables) of
        Done (MkPlanned p ss) => MkFixture p (seekAt ss)
        _ => MkFixture (MkIndexPlan []) (const Missing)

||| The fixtures' index plan, which every region the test builds is indexed by.
TestPlan : IndexPlan
TestPlan = fixture.plan

||| Table i's occurrence, and its spelled name.
occOf : Nat -> Bits32
occOf i = fromInteger (natToInteger i)

tableOf : Nat -> QualIdent
tableOf i = MkQualIdent (spell (SubplanName 0)) (spell (Alias (occOf i)))

||| Table i's key-index access, its probes reading the relations `needs` (a parameterized seek when nonempty).
probeOf : (i : Nat) -> RelSet -> List (Access TestPlan (TableRel (occOf i) (qn i) (tableOf i)))
probeOf i needs = case fixture.seekOf i of
  Found (d ** s) => case decEq (seekIndex s).indexRel (qn i) of
    Yes onRel =>
      [MkAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl) onRel (tableOf i) SortAsc IndexWalk))
                needs (MkCardBound 1 [] exponentOne) []]
    No _ => []
  Missing => []

relNeeding : Nat -> RelSet -> Lookup (RegionRel TestPlan)
relNeeding i needs = case probeOf i needs of
  (a :: as) => Found (MkRegionRel (TableRel (occOf i) (qn i) (tableOf i))
                                  (headingOf i) [(fromInteger (natToInteger i), spell (FenceColumn 0))] (MkNonEmpty a as))
  [] => Missing

relOf : Nat -> Lookup (RegionRel TestPlan)
relOf i = relNeeding i noRels

||| Unbounded rows: N to the number of relations output.
unbounded : RelSet -> RelSet -> CardBound
unbounded s _ = MkCardBound 1 [] (exponentNat (setSize s))

regionOf : Nat -> List Edge -> JoinRegion TestPlan
regionOf n es =
  MkJoinRegion (headingOf 0) unbounded (filterMapLookup relOf (natsBelow n)) es [] [] [] AllRows BagRows

equi : Nat -> Nat -> Nat -> Edge
equi k a b = MkEdge JoinInner (single a) (single b) (Predicate k) [(colOf a, colOf b)] True True True

theta : Nat -> List Nat -> List Nat -> Edge
theta k ls rs = MkEdge JoinInner (fromMembers ls) (fromMembers rs) (Predicate k) [] False False False

||| The directive's counterexample.
counterexample : JoinRegion TestPlan
counterexample = regionOf 3 [equi 0 0 1, theta 1 [0, 1] [2]]

-- ---------------------------------------------------------------------------------------------------------------
-- Exhaustive legal plans.

methods : List JoinMethod
methods = [HashJoin, NestedLoopPlain, NestedLoopMaterialize, NestedLoopMemoize, MergeJoinPlain, MergeJoinMaterialize]

shapesAll : List JoinShape
shapesAll = [ShapeInner, ShapeAnti, ShapeSemi, ShapeSemiUniqueInner, ShapeSemiUniqueOuter]

||| The predicates of r's edges that first meet across a split (inner edges) or have their sides on its two sides
||| (semijoin and antijoin edges): the validator decides which shape may apply them.
predsAcross : JoinRegion TestPlan -> RelSet -> RelSet -> List Nat
predsAcross r so si =
  concatMap (\e => let es = union e.left e.right
                       s = union so si
                    in if andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))
                         then edgePreds e.pred else []) r.edges

||| Every plan of the relation set `s` whose every join passes the validator's two local checks (its shape admitted by
||| the edges across it, its method viable): a plan failing either is invalid, so no legal plan is skipped. The rest of
||| the validator runs on the whole plan.
plansOf : JoinRegion TestPlan -> Nat -> RelSet -> List JoinPlan
plansOf r Z _ = []
plansOf r (S fuel) s =
  case members s of
    [i] => case indexList i r.rels of
             Found rr => map (Scan i) (natsBelow (length (neToList rr.accesses)))
             Missing => []
    ms => concatMap split (filter (\t => andB (not (isNone t)) (not (t == s))) (subsetsOf ms))
  where
    split : RelSet -> List JoinPlan
    split so =
      let si = without s so
          ps = predsAcross r so si
       in [Join m sh ps o i | sh <- filter (\sh => shapeAdmitted r sh so si) shapesAll, o <- plansOf r fuel so
                            , i <- plansOf r fuel si, m <- methods, methodViable r m sh o i]

||| Every legal complete plan of the region, with its candidate.
legal : JoinRegion TestPlan -> List Cand
legal r =
  filterMapLookup (\p => if isNil (planMismatches r p) then candOf r [] [] p else Missing)
    (plansOf r (S (regionWidth r)) (allRels (regionWidth r)))

||| Whether every join of a plan has an edge across it: the plans DPhyp's csg-cmp pairs build (no cross product).
crossFree : JoinRegion TestPlan -> JoinPlan -> Bool
crossFree _ (Scan _ _) = True
crossFree r (Join _ _ _ o i) =
  andB (not (isNil (edgesAcross r (relsOf o) (relsOf i)))) (andB (crossFree r o) (crossFree r i))

||| Less under the root comparison without the structural code.
costBelow : PlanCost -> PlanCost -> Bool
costBelow a b = compareCost ({ tieBreak := [] } a) ({ tieBreak := [] } b) == LT

-- An observer of merge input order independent of Plan.Node (methodViable, deliveredOrder, inKeyOrderOf): the order a
-- plan delivers recomputed from the plan alone, and every merge join checked against it.

||| The order a plan delivers: its outer-most scan's access order, kept by nested loops and merge joins, cut by a hash
||| join and above an outer side made unique.
observedOrder : JoinRegion TestPlan -> JoinPlan -> List SortKey
observedOrder r (Scan rel k) = case indexList rel r.rels of
  Found rr => case indexList k (neToList rr.accesses) of
    Found a => a.order
    Missing => []
  Missing => []
observedOrder r (Join HashJoin _ _ _ _) = []
observedOrder r (Join _ ShapeSemiUniqueOuter _ _ _) = []
observedOrder r (Join _ _ _ o _) = observedOrder r o

startsWith : List SortKey -> List SortKey -> Bool
startsWith [] _ = True
startsWith (_ :: _) [] = False
startsWith (k :: ks) (x :: xs) = andB (k == x) (startsWith ks xs)

isMerge : JoinMethod -> Bool
isMerge MergeJoinPlain = True
isMerge MergeJoinMaterialize = True
isMerge _ = False

||| Every merge join of the plan has a mergeable edge across it whose key columns both sides deliver in ascending
||| order (outer side by its columns, inner by its), recomputed here.
mergesOrdered : JoinRegion TestPlan -> JoinPlan -> Bool
mergesOrdered _ (Scan _ _) = True
mergesOrdered r (Join m _ _ o i) =
  andB (if isMerge m then any ordered r.edges else True) (andB (mergesOrdered r o) (mergesOrdered r i))
  where
    so : RelSet
    so = relsOf o

    si : RelSet
    si = relsOf i

    asc : List ColRef -> List SortKey
    asc = map (\c => MkSortKey c SortAsc)

    ordered : Edge -> Bool
    ordered e =
      if andB e.mergeable (not (isNil e.keys))
        then if andB (subsetOf e.left so) (subsetOf e.right si)
               then andB (startsWith (asc (map fst e.keys)) (observedOrder r o)) (startsWith (asc (map snd e.keys)) (observedOrder r i))
               else if andB (subsetOf e.left si) (subsetOf e.right so)
                 then andB (startsWith (asc (map snd e.keys)) (observedOrder r o)) (startsWith (asc (map fst e.keys)) (observedOrder r i))
                 else False
        else False

best : List Cand -> Lookup Cand
best = foldl pick Missing
  where
    pick : Lookup Cand -> Cand -> Lookup Cand
    pick Missing c = Found c
    pick (Found b) c = if compareCost c.cost b.cost == LT then Found c else Found b

costLine : PlanCost -> String
costLine c =
  "growth " ++ show (growthRank c.growth) ++ " passes " ++ show c.unboundedPasses ++ " capped " ++ show c.cappedWork
    ++ " heap " ++ show c.heapFetches ++ " mats " ++ show c.materializations ++ " methods " ++ show c.methodRank

chosen : JoinRegion TestPlan -> Lookup Cand
chosen r = case checkBool (regionWidth r <= joinProblemCap) of
  IsTrue fits => best (dphyp r fits [])
  IsFalse _ => Missing

-- ---------------------------------------------------------------------------------------------------------------
-- Monotonicity of the parent combinators the frontier's dominance rests on.

growths : List Growth
growths = [OConst, OLogSeek, OOutputSeek, OFullScan, ONLogN, OSuperLinear]

probeModes : List ProbeMode
probeModes = [NotProbed, Probed]

rowsClasses : List RowsClass
rowsClasses = [BoundedRows, UnboundedRows]

||| Every (method, probe mode, rows classes, a <= a', b <= b') with joinGrowthOf a b > joinGrowthOf a' b': none may exist.
growthMonotoneFailures : Nat
growthMonotoneFailures =
  length [ () | m <- methods, p <- probeModes, ob <- rowsClasses, ib <- rowsClasses, a <- growths, a' <- growths, b <- growths, b' <- growths
              , growthRank a <= growthRank a', growthRank b <= growthRank b'
              , growthRank (joinGrowthOf m p ob ib a b) > growthRank (joinGrowthOf m p ob ib a' b') ]

-- ---------------------------------------------------------------------------------------------------------------
-- Tiny hypergraphs: every connected set of candidate edges over n relations (equijoins of pairs, non-equi
-- hyperedges of a pair and a third relation), each compared exhaustively, and under every relabelling of the
-- relations.

pairs : Nat -> List (Nat, Nat)
pairs n = [ (a, b) | a <- natsBelow n, b <- natsBelow n, a < b ]

candidateEdges : Nat -> List (Nat -> Edge)
candidateEdges n = map equiOf (pairs n) ++ concatMap thetasOf (pairs n)
  where
    equiOf : (Nat, Nat) -> Nat -> Edge
    equiOf (a, b) k = equi k a b

    thetaOf : Nat -> Nat -> Nat -> Nat -> Edge
    thetaOf a b c k = theta k [a, b] [c]

    thetasOf : (Nat, Nat) -> List (Nat -> Edge)
    thetasOf (a, b) = map (thetaOf a b) (filter (\c => andB (not (c == a)) (not (c == b))) (natsBelow n))

numbered : List (Nat -> Edge) -> List Edge
numbered fs = zipWith (\k, f => f k) (natsBelow (length fs)) fs

||| The edge sets of at most `k` candidate edges.
edgeSets : Nat -> List a -> List (List a)
edgeSets Z _ = [[]]
edgeSets (S k) [] = [[]]
edgeSets (S k) (x :: xs) = map (x ::) (edgeSets k xs) ++ edgeSets (S k) xs

||| A relabelling of relations: relation i becomes perm !! i.
relabel : List Nat -> Edge -> Edge
relabel perm e =
  { left := fromMembers (map at (members e.left)), right := fromMembers (map at (members e.right))
  , keys := map (\kv => (colOf (at (fst kv).rel), colOf (at (snd kv).rel))) e.keys } e
  where
    at : Nat -> Nat
    at i = case indexList i perm of
      Found j => j
      Missing => i

permutations : List Nat -> List (List Nat)
permutations xs = go (length xs) xs
  where
    go : Nat -> List Nat -> List (List Nat)
    go Z _ = [[]]
    go (S k) ys = concatMap (\y => map (y ::) (go k (filter (/= y) ys))) ys

||| A cost vector without its structural code (relabelling renumbers the code).
vectorOf : PlanCost -> List Nat
vectorOf c = [growthRank c.growth, c.unboundedPasses, c.cappedWork, c.heapFetches, c.materializations, c.methodRank]

||| Per graph: `suboptimal` when a cross-product-free legal plan is less than dphyp's choice under the whole root
||| comparison (its structural code included), the frontier's claim; `crossBetter` when a plan with a cross product has
||| a smaller cost vector (DPhyp never builds one: a measurement, not the frontier's claim).
record Report where
  constructor MkReport
  graphs : Nat
  suboptimal : Nat
  unorderedMerges : Nat
  crossBetter : Nat
  relabelWorse : Nat
  widest : Nat
  kept : Nat

||| The widest class frontier of a region's DPhyp table, and the candidates the table keeps in all.
frontierOf : JoinRegion TestPlan -> (Nat, Nat)
frontierOf r = case checkBool (regionWidth r <= joinProblemCap) of
  IsTrue fits =>
    let sizes = map (\kv => length (snd kv)) (mapToList (dphypTable r fits []))
     in (foldl max 0 sizes, foldl (+) 0 sizes)
  IsFalse _ => (0, 0)

check : Nat -> List Edge -> Report
check n es =
  let r = regionOf n es
      (w, k) = frontierOf r
      ls = legal r
   in case (chosen r, best (filter (\x => crossFree r x.plan) ls)) of
        (Found c, Found b) =>
          let sub = if compareCost b.cost c.cost == LT then 1 else 0
              cross = if any (\x => costBelow x.cost c.cost) ls then 1 else 0
              worse = length (filter (\perm => case chosen (regionOf n (map (relabel perm) es)) of
                                                   Found c' => not (vectorOf c'.cost == vectorOf c.cost)
                                                   Missing => True) (permutations (natsBelow n)))
              unordered = length (filter (\x => not (mergesOrdered r x.plan)) ls)
           in MkReport 1 sub unordered cross worse w k
        (Missing, Missing) => MkReport 0 0 0 0 0 w k
        _ => MkReport 1 1 0 0 0 w k

sumReports : List Report -> Report
sumReports = foldl (\a, b => MkReport (a.graphs + b.graphs) (a.suboptimal + b.suboptimal) (a.unorderedMerges + b.unorderedMerges)
                                       (a.crossBetter + b.crossBetter)
                                       (a.relabelWorse + b.relabelWorse)
                                       (max a.widest b.widest) (a.kept + b.kept))
                   (MkReport 0 0 0 0 0 0 0)

||| The widest region the planner takes (joinProblemCap relations), a chain of equijoins with a non-equi hyperedge
||| over each consecutive triple: the planning-time and frontier measurement.
chain8 : JoinRegion TestPlan
chain8 = regionOf 8 (numbered (map (\i => \k => equi k i (S i)) (natsBelow 7)
                               ++ map (\i => \k => theta k [i, S i] [S (S i)]) (natsBelow 6)))

nanosOf : Clock Monotonic -> Integer
nanosOf c = seconds c * 1000000000 + nanoseconds c

tiny : Report
tiny = sumReports ([ check 3 (numbered fs) | fs <- edgeSets 3 (candidateEdges 3), not (isNil fs) ]
                   ++ [ check 4 (numbered fs) | fs <- edgeSets 3 (candidateEdges 4), length fs == 3 ])

||| Memoize over an inner side whose own probes read inside it: relation 2 probes relation 1 below a plain nested loop,
||| relation 1 probes relation 0, so the inner side's one parameter is relation 0, the outer side's output. Memoize is
||| viable there (NEON s7-frontier-narrow: the test once read the inner side's needs, relation 1 included, and refused
||| it, so a plan with no inner probe could stand where this one could not).
memoOverInnerProbe : Bool
memoOverInnerProbe =
  let rels = filterMapLookup id [relNeeding 0 noRels, relNeeding 1 (single 0), relNeeding 2 (single 1)]
      r = MkJoinRegion (headingOf 0) unbounded rels [equi 0 0 1, equi 1 1 2] [] [] [] AllRows BagRows
      inner = Join NestedLoopPlain ShapeInner [1] (Scan 1 0) (Scan 2 0)
   in methodViable r NestedLoopMemoize ShapeInner (Scan 0 0) inner

-- ---------------------------------------------------------------------------------------------------------------
-- Partitioning on the ordinary path: a chain wider than one join problem, fenced, planned and printed, every
-- predicate spelled where partitioning put it.

||| Equijoin `k` of relations a and b, spelled once its occurrences are bound (occurrence i is relation i's).
equiSpell : Nat -> Nat -> Spell
equiSpell a b =
  let oa = the Bits32 (fromInteger (natToInteger a))
      ob = the Bits32 (fromInteger (natToInteger b))
   in MkSpell [(oa, [spell (FenceColumn 0)]), (ob, [spell (FenceColumn 0)])] (\cols => andThen (cols oa 0) (\l => mapOutcome (EBinOp OpEq l) (cols ob 0)))

||| A chain of `n` relations, equijoin i between i and i + 1.
chainRegion : Nat -> JoinRegion TestPlan
chainRegion n = regionOf n (numbered (map (\i => \k => equi k i (S i)) (natsBelow (minus n 1))))

||| The chain's SQL: its equijoins, and relation 0's column as its output.
chainSql : Nat -> RegionSql
chainSql n = MkRegionSql (map (\i => equiSpell i (S i)) (natsBelow (minus n 1)))
                         [(spell (FenceColumn 0), MkSpell [(0, [spell (FenceColumn 0)])] (\cols => cols 0 0))]

||| The chain partitioned, planned and printed: its fence count and SQL with advice, or why not.
printedChain : Nat -> Either String (Nat, String)
printedChain n =
  case partitionFences 100 (chainRegion n) of
    FenceRefused _ => Left "refused by the partitioner"
    Fenced p kind _ => case selectPlan p (chainSql n) (replace {p = RowsDistinct} (sym kind) RowsMayRepeat) of
      Left _ => Left "no plan"
      Right e => case projectPlan e of
        ProjectionFailed _ => Left "not printed"
        Projected stmt advice => Right (length p.fences, printSelect stmt ++ "\n" ++ printAdvice advice)

-- ---------------------------------------------------------------------------------------------------------------
-- Imports: two export views joined, inner and anti, each read as a fenced subquery under its own alias.

||| Export view `v` read as occurrence o: one column c_0, rows bounded by N.
importRel : Nat -> String -> Lookup (RegionRel TestPlan)
importRel o v =
  let occ = the Bits32 (fromInteger (natToInteger o))
      inner = spell (Alias (fromInteger (natToInteger (200 + o))))
      exporterAdvice = [SeqScanItem (MkAdviceTarget inner Outermost), NoGatherItem (MkAdviceTarget inner Outermost)]
   in Found (MkRegionRel (ImportView occ (MkQualIdent (spell (SubplanName 0)) (spell (Alias (fromInteger (natToInteger (100 + o)))))) exporterAdvice)
               (headingOf o) [(occ, spell (FenceColumn 0))]
               (MkNonEmpty (MkAccess ViewScan noRels (MkCardBound 1 [] exponentOne) []) []))

||| Imports 0 and 1 joined on c_0: an inner join, or (anti) the rows of 0 with no match in 1.
importsRegion : Bool -> JoinRegion TestPlan
importsRegion anti =
  let kind = if anti then JoinAnti else JoinInner
      e = MkEdge kind (single 0) (single 1) (Predicate 0) [(colOf 0, colOf 1)] True True True
   in MkJoinRegion (headingOf 0) unbounded (filterMapLookup id [importRel 0 "a", importRel 1 "b"]) [e] [] [] [] AllRows BagRows

importsSql : RegionSql
importsSql = MkRegionSql [equiSpell 0 1] [(spell (FenceColumn 0), MkSpell [(0, [spell (FenceColumn 0)])] (\cols => cols 0 0))]

printedImports : Bool -> Either String String
printedImports anti =
  case selectPlan (MkProblem (importsRegion anti) []) importsSql RowsMayRepeat of
    Left _ => Left "no plan"
    Right e => case projectPlan e of
      ProjectionFailed _ => Left "not printed"
      Projected stmt advice => Right (printSelect stmt ++ "\n" ++ printAdvice advice)

||| A singleton cluster past the region's relations is refused (ClusterPastRegion), never skipped: skipping left its
||| relation out of every join (N-SWEEP); a cluster of a relation it holds is laid.
clusterChecks : List String
clusterChecks =
  let r = regionOf 2 [equi 0 0 1] in
  (case layClusters 100 r [single 0, single 1, single 5] 0 [single 0, single 1, single 5] noneLaid of
     Left (ClusterPastRegion 5) => []
     Left _ => ["a cluster past the region: refused for another reason"]
     Right laid => ["a cluster past the region is laid as " ++ show (length laid.rels) ++ " relations, not refused"])
  ++ (case layClusters 100 r [single 0, single 1] 0 [single 0, single 1] noneLaid of
        Right laid => if length laid.rels == 2 then [] else ["two singleton clusters lay " ++ show (length laid.rels) ++ " relations"]
        Left _ => ["two singleton clusters of the region's relations are refused"])

main : IO ()
main = do
  case clusterChecks of
    [] => putStrLn "clusters: every check held"
    fs => do traverse_ (\f => putStrLn ("clusters: FAIL " ++ f)) fs
             exitWith (ExitFailure 1)
  case (printedImports False, printedImports True) of
    (Right i, Right a) => do putStrLn ("imports joined:\n" ++ i)
                             putStrLn ("imports anti-joined:\n" ++ a)
    _ => do putStrLn "imports: FAIL"
            exitWith (ExitFailure 1)
  case printedChain 12 of
    Left why => do putStrLn ("12-relation chain: FAIL " ++ why)
                   exitWith (ExitFailure 1)
    Right (k, text) => do
      putStrLn ("12-relation chain: " ++ show k ++ " fences")
      putStrLn text
      if k == 0 then do putStrLn "FAIL: a 12-relation chain was not fenced"
                        exitWith (ExitFailure 1)
                else pure ()
  let all = filter (\x => crossFree counterexample x.plan) (legal counterexample)
  putStrLn ("legal cross-product-free plans: " ++ show (length all))
  case (chosen counterexample, best all) of
    (Found c, Found b) => do
      let beating = filter (\x => compareCost x.cost c.cost == LT) all
      putStrLn ("dphyp: " ++ costLine c.cost)
      putStrLn ("exhaustive best: " ++ costLine b.cost)
      putStrLn ("legal plans beating dphyp's choice: " ++ show (length beating))
      putStrLn ("legal plans with a cross product and a smaller cost vector: "
                ++ show (length (filter (\x => costBelow x.cost c.cost) (legal counterexample))))
      putStrLn ("joinGrowthOf monotonicity failures: " ++ show growthMonotoneFailures)
      let t = tiny
      putStrLn ("tiny hypergraphs: " ++ show t.graphs ++ ", suboptimal: " ++ show t.suboptimal
                ++ ", relabellings with another cost: " ++ show t.relabelWorse
                ++ ", graphs where a cross product has a smaller cost vector: " ++ show t.crossBetter
                ++ ", admitted merge joins over unordered inputs (independent observer): " ++ show t.unorderedMerges)
      putStrLn ("widest class frontier: " ++ show t.widest ++ ", candidates kept in all tables: " ++ show t.kept)
      let (cw, ck) = frontierOf counterexample
      putStrLn ("counterexample: widest class frontier " ++ show cw ++ ", kept " ++ show ck)
      t0 <- clockTime Monotonic
      let (w8, k8) = frontierOf chain8
      putStrLn ("8-relation chain: widest class frontier " ++ show w8 ++ ", kept " ++ show k8)
      t1 <- clockTime Monotonic
      putStrLn ("8-relation chain planning time: " ++ show (div (nanosOf t1 - nanosOf t0) 1000000) ++ " ms")
      putStrLn ("Memoize over an inner side probing inside itself: " ++ (if memoOverInnerProbe then "viable" else "REFUSED"))
      if andB memoOverInnerProbe (isNil beating) && growthMonotoneFailures == 0 && t.suboptimal == 0 && t.relabelWorse == 0
           && t.unorderedMerges == 0
        then putStrLn "PASS"
        else do putStrLn "FAIL"
                exitWith (ExitFailure 1)
    _ => do putStrLn "FAIL: no plan"
            exitWith (ExitFailure 1)
