||| The planner's search against exhaustive enumeration. For a join region, every legal plan (every split of every
||| relation set into an outer and an inner side, every method and join shape, kept only where Plan.Node's validator
||| finds no mismatch) is costed by Plan.Enumerate.candOf, the cost the enumeration itself uses, and the best is compared
||| with what dphyp keeps. The first region is the three-occurrence counterexample of the 13 Dec directive (section 7):
||| an equijoin of 0 and 1 and a non-equi hyperedge of {0, 1} and 2, index walks, no delivered order.
module PlanSearchTest

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Fin
import Data.Vect
import Data.String
import Decidable.Decidable
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Roster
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
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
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
import Grizzle.PgAxiom
import Grizzle.Base.Bytes
import Grizzle.Desc.Decode
import Grizzle.Json
import Grizzle.Check.Schema
import Grizzle.Schema.Env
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
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Select
import Grizzle.Plan.Project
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
import Grizzle.Logical.Sql
import Grizzle.Logical.Rel
import Grizzle.Logical.Expr
import Grizzle.Logical.Claim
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
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Refusal
import System
import System.Clock

%default total

-- ---------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Fixtures: n tables t0 .. t(n-1), each one int8 column `a`, each read by an index walk of its key's index.

qn : Nat -> QualName
qn i = MkQualName (MkSchemaName "s") ("t" ++ show i)

headingOf : Nat -> Heading
headingOf i = MkHeading (qn i) [MkAttribute "a" TyInt8] Refl

colOf : Nat -> ColRef
colOf i = MkColRef i (fromInteger (natToInteger i)) (spell (FenceColumn 0))

||| Table i's key-index access, its probes reading the relations `needs` (a parameterized seek when nonempty).
probeOf : Nat -> RelSet -> List Access
probeOf i needs =
  let d = MkSeekDemand (qn i) [] [] (ReadsColumns [0]) (MkDeclPath DeclSchema (qn i)) []
      deps = MkDependencies (mapFromList [(qn i, MkRelDeps ["a"] (MkNonEmpty (MkNonEmpty 0 []) []) [])]) []
   in case planIndexes deps [d] of
        Done (MkPlanned ip (s :: [])) =>
          [MkAccess (IndexScan (seekIndex s) (MkQualIdent (spell (SubplanName 0)) (spell (Alias (fromInteger (natToInteger i)))))
                      SortAsc)
                    (SeekPlanned (MkSeekProof ip d s Refl)) IndexWalk needs (MkCardBound 1 [] exponentOne) []]
        _ => []

relNeeding : Nat -> RelSet -> Lookup RegionRel
relNeeding i needs = case probeOf i needs of
  (a :: as) => Found (MkRegionRel (TableRel (fromInteger (natToInteger i)) (qn i)
                                    (MkQualIdent (spell (SubplanName 0)) (spell (Alias (fromInteger (natToInteger i))))))
                                  (headingOf i) [(fromInteger (natToInteger i), spell (FenceColumn 0))] (MkNonEmpty a as))
  [] => Missing

relOf : Nat -> Lookup RegionRel
relOf i = relNeeding i noRels

||| Unbounded rows: N to the number of relations output.
unbounded : RelSet -> RelSet -> CardBound
unbounded s _ = MkCardBound 1 [] (exponentNat (setSize s))

regionOf : Nat -> List Edge -> JoinRegion
regionOf n es =
  MkJoinRegion (headingOf 0) unbounded (filterMapLookup relOf (natsBelow n)) es [] [] [] AllRows BagRows

equi : Nat -> Nat -> Nat -> Edge
equi k a b = MkEdge JoinInner (single a) (single b) (Predicate k) [(colOf a, colOf b)] True True True

theta : Nat -> List Nat -> List Nat -> Edge
theta k ls rs = MkEdge JoinInner (fromMembers ls) (fromMembers rs) (Predicate k) [] False False False

||| The directive's counterexample.
counterexample : JoinRegion
counterexample = regionOf 3 [equi 0 0 1, theta 1 [0, 1] [2]]

-- ---------------------------------------------------------------------------------------------------------------
-- Exhaustive legal plans.

methods : List JoinMethod
methods = [HashJoin, NestedLoopPlain, NestedLoopMaterialize, NestedLoopMemoize, MergeJoinPlain, MergeJoinMaterialize]

shapesAll : List JoinShape
shapesAll = [ShapeInner, ShapeAnti, ShapeSemi, ShapeSemiUniqueInner, ShapeSemiUniqueOuter]

||| The predicates of r's edges that first meet across a split (inner edges) or have their sides on its two sides
||| (semijoin and antijoin edges): the validator decides which shape may apply them.
predsAcross : JoinRegion -> RelSet -> RelSet -> List Nat
predsAcross r so si =
  concatMap (\e => let es = union e.left e.right
                       s = union so si
                    in if andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))
                         then edgePreds e.pred else []) r.edges

||| Every plan of the relation set `s` whose every join passes the validator's two local checks (its shape admitted by
||| the edges across it, its method viable): a plan failing either is invalid, so no legal plan is skipped. The rest of
||| the validator runs on the whole plan.
plansOf : JoinRegion -> Nat -> RelSet -> List JoinPlan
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
legal : JoinRegion -> List Cand
legal r =
  filterMapLookup (\p => if isNil (planMismatches r p) then candOf r [] [] p else Missing)
    (plansOf r (S (regionWidth r)) (allRels (regionWidth r)))

||| Whether every join of a plan has an edge across it: the plans DPhyp's csg-cmp pairs build (no cross product).
crossFree : JoinRegion -> JoinPlan -> Bool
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
observedOrder : JoinRegion -> JoinPlan -> List SortKey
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
mergesOrdered : JoinRegion -> JoinPlan -> Bool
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

chosen : JoinRegion -> Lookup Cand
chosen r = case checkBool (regionWidth r <= joinProblemCap) of
  IsTrue fits => best (dphyp r fits [])
  IsFalse _ => Missing

-- ---------------------------------------------------------------------------------------------------------------
-- Monotonicity of the parent combinators the frontier's dominance rests on.

growths : List Growth
growths = [OConst, OLogSeek, OOutputSeek, OFullScan, ONLogN, OSuperLinear]

bools : List Bool
bools = [False, True]

||| Every (method, flags, a <= a', b <= b') with joinGrowthOf a b > joinGrowthOf a' b': none may exist.
growthMonotoneFailures : Nat
growthMonotoneFailures =
  length [ () | m <- methods, p <- bools, ob <- bools, ib <- bools, a <- growths, a' <- growths, b <- growths, b' <- growths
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
frontierOf : JoinRegion -> (Nat, Nat)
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
chain8 : JoinRegion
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
   in MkSpell [(oa, [spell (FenceColumn 0)]), (ob, [spell (FenceColumn 0)])] (\cols => Done (EBinOp OpEq (cols oa 0) (cols ob 0)))

||| A chain of `n` relations, equijoin i between i and i + 1.
chainRegion : Nat -> JoinRegion
chainRegion n = regionOf n (numbered (map (\i => \k => equi k i (S i)) (natsBelow (minus n 1))))

||| The chain's SQL: its equijoins, and relation 0's column as its output.
chainSql : Nat -> RegionSql
chainSql n = MkRegionSql (map (\i => equiSpell i (S i)) (natsBelow (minus n 1)))
                         [(spell (FenceColumn 0), MkSpell [(0, [spell (FenceColumn 0)])] (\cols => Done (cols 0 0)))]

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
importRel : Nat -> String -> Lookup RegionRel
importRel o v =
  let occ = the Bits32 (fromInteger (natToInteger o))
      inner = spell (Alias (fromInteger (natToInteger (200 + o))))
      exporterAdvice = [SeqScanItem (MkAdviceTarget inner Outermost), NoGatherItem (MkAdviceTarget inner Outermost)]
   in Found (MkRegionRel (ImportView occ (MkQualIdent (spell (SubplanName 0)) (spell (Alias (fromInteger (natToInteger (100 + o)))))) exporterAdvice)
               (headingOf o) [(occ, spell (FenceColumn 0))]
               (MkNonEmpty (MkAccess ViewScan ViewOk WholeRows noRels (MkCardBound 1 [] exponentOne) []) []))

||| Imports 0 and 1 joined on c_0: an inner join, or (anti) the rows of 0 with no match in 1.
importsRegion : Bool -> JoinRegion
importsRegion anti =
  let kind = if anti then JoinAnti else JoinInner
      e = MkEdge kind (single 0) (single 1) (Predicate 0) [(colOf 0, colOf 1)] True True True
   in MkJoinRegion (headingOf 0) unbounded (filterMapLookup id [importRel 0 "a", importRel 1 "b"]) [e] [] [] [] AllRows BagRows

importsSql : RegionSql
importsSql = MkRegionSql [equiSpell 0 1] [(spell (FenceColumn 0), MkSpell [(0, [spell (FenceColumn 0)])] (\cols => Done (cols 0 0)))]

printedImports : Bool -> Either String String
printedImports anti =
  case selectPlan (MkProblem (importsRegion anti) []) importsSql RowsMayRepeat of
    Left _ => Left "no plan"
    Right e => case projectPlan e of
      ProjectionFailed _ => Left "not printed"
      Projected stmt advice => Right (printSelect stmt ++ "\n" ++ printAdvice advice)

main : IO ()
main = do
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Fixtures: n tables T0 .. T(n-1) of a checked catalogue, each one int8 column `a` and keyed by it, each read by an
-- index walk of its key's index.

qn : Nat -> QualName
qn i = MkQualName (MkSchemaName "S") ("T" ++ show i)

headingOf : Nat -> (Heading r)
headingOf i = MkHeading [MkAttribute (Authored (userNameLit "a_column_named_by_a_very_long_attribute_of_sixty_two_bytes_xyz")) TyInt8] Refl

||| Table i's occurrence.
occOf : Nat -> OccId
occOf i = MkOccId (fromInteger (natToInteger i))

colOf : Fin n -> ColRef n
colOf i = MkColRef i (occOf (finToNat i)) (spell (FenceColumn 0))

||| The most tables a fixture region reads (the 12-relation chain).
tableCount : Nat
tableCount = 12

||| The catalogue of the fixture's tables.
desc : String
desc =
  "{\"description\":{\"root\":\"S\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"S\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ joinBy "," (map relation (sort (map show (natsBelow tableCount))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    relation : String -> String
    relation i =
      "{\"definition\":{\"attributes\":[{\"name\":\"a\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"a\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"T"
        ++ i ++ "\"}"

||| The fixtures' one index plan, every table's key index planned over one demand per table, and each table's seek in
||| it: every region the test builds scans elements of this one plan, as a statement's scans are its installation's.
record Fixture where
  constructor MkFixture
  schema : CheckedSchema
  plan : IndexPlan schema
  seekOf : Nat -> Lookup (d : SeekDemand schema ** PlannedSeek plan d)

seekAt : {ds : List (SeekDemand s)} -> Seeks ip ds -> Nat -> Lookup (d : SeekDemand s ** PlannedSeek ip d)
seekAt {ds = []} [] _ = Missing
seekAt {ds = d :: _} (sk :: _) Z = Found (d ** sk)
seekAt {ds = _ :: _} (_ :: ss) (S k) = seekAt ss k

||| Table i's probe of its key's index, binding its key (a seek binding no column is a declared scan's alone).
demandOf : (s : CheckedSchema) -> (Nat, Decl (envOf s) KRelation) -> SeekDemand s
demandOf s (i, rg) = MkSeekDemand rg [(columns s rg).neHead] NoRange [] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0]) (MkDeclPath DeclSchema (qn i)) []

||| Each table's declaration, by its name.
tablesOf : (s : CheckedSchema) -> List Nat -> Lookup (List (Nat, Decl (envOf s) KRelation))
tablesOf _ [] = Found []
tablesOf s (i :: is) = case relationNamed s (qn i) of
  Found rg => mapLookup ((i, rg) ::) (tablesOf s is)
  Missing => Missing

fixtureOf : (0 pg : Pg19Assumed) -> Either String Fixture
fixtureOf pg = case decodeInputBytes (bytesFromUtf8 desc) of
  NotDecoded (MkUnreadable _ _ m) => Left ("the fixture's description does not decode: " ++ m)
  Decoded i => case mapOutcome fst ((checkSchema pg) i) of
    Done s =>
      let tables = natsBelow tableCount in
      case (dependenciesOf s, tablesOf s tables) of
        (Done deps, Found rels) => case planIndexes s deps (map (demandOf s) rels) of
          Done (MkPlanned p ss) => Right (MkFixture s p (seekAt ss))
          _ => Left "the fixture's indexes are not planned"
        _ => Left "the fixture's relations are not held"
    _ => Left "the fixture's description is not admitted"

||| What restricts a fixture seek: the key column it binds.
restrictionsOf : (d : SeekDemand s) -> List (Restricted d)
restrictionsOf d with (isNil d.eqCols) proof binds
  _ | False = [BindsColumn binds]
  _ | True = []

||| The roster of a schema declaring no type: the fixture regions' headings hold built-in types only.
R0 : Roster
R0 = MkRoster (MkCounts 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [] [] [] []

parameters (fx : Fixture)
  ||| The fixtures' index plan, which every region the test builds is indexed by.
  TestPlan : IndexPlan fx.schema
  TestPlan = fx.plan

  ||| Table i's occurrence, and its spelled name.
  tableOf : Nat -> QualIdent
  tableOf i = MkQualIdent (spell (SubplanName 0)) (spell (Alias (occOf i).occNumber))

  ||| Table i's key-index access, its probes reading the relations `needs` (a parameterized seek when nonempty).
  probeOf : (i : Nat) -> RelSet n -> List (Access {r = R0} TestPlan n (TableRel (occOf i) (qn i) (tableOf i)))
  probeOf i needs = case fx.seekOf i of
    Found (d ** s) => case decEq (declName (envOf fx.schema) (seekIndex s).indexRel) (qn i) of
      Yes onRel =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        map (\rs => MkAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl rs) onRel (tableOf i) SortAsc KeySeek))
=======
        map (\rs => MkAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl rs) onRel (tableOf i) SortAsc KeySeek HeapRows))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        map (\rs => MkAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl rs) onRel (tableOf i) SortAsc KeySeek HeapRows))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        map (\rs => MkAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl rs) onRel (tableOf i) SortAsc KeySeek HeapRows))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                  needs (MkCardBound 1 [] exponentOne) []) (restrictionsOf d)
      No _ => []
    Missing => []

  relNeeding : Fin n -> RelSet n -> Lookup (RegionRel {r = R0} TestPlan 0 n)
  relNeeding f needs =
    let i = finToNat f in
    case probeOf i needs of
      (a :: as) => Found (MkRegionRel (TableRel (occOf i) (qn i) (tableOf i))
                                      (headingOf i) [(occOf i, spell (FenceColumn 0))] (MkNonEmpty a as))
      [] => Missing

  ||| Every value found, or Missing.
  allFound : Vect k (Lookup a) -> Lookup (Vect k a)
  allFound [] = Found []
  allFound (Missing :: _) = Missing
  allFound (Found x :: xs) = mapLookup (x ::) (allFound xs)

  ||| Unbounded rows: N to the number of relations output.
  unbounded : {n : Nat} -> RelSet n -> RelSet n -> CardBound
  unbounded s _ = MkCardBound 1 [] (exponentNat (setSize s))

  ||| Each fixture table of a region of width n, its key-index walk needing nothing.
  fixtureRels : (n : Nat) -> Lookup (Vect n (RegionRel {r = R0} TestPlan 0 n))
  fixtureRels n = allFound (map (\i => relNeeding i noRels) (Data.Vect.allFins n))

  regionWith : {n : Nat} -> Vect n (RegionRel {r = R0} TestPlan 0 n) -> List (Edge {r = R0} n) -> JoinRegion {r = R0} TestPlan 0 n
  regionWith rels es = MkJoinRegion (headingOf 0) unbounded rels es [] [] [] [] AllRows BagRows

  regionOf : (n : Nat) -> List (Edge {r = R0} n) -> Lookup (JoinRegion {r = R0} TestPlan 0 n)
  regionOf n es = mapLookup (\rels => regionWith rels es) (fixtureRels n)

  ||| Equijoin `k` of relations a and b, spelled once its occurrences are bound (occurrence i is relation i's).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  equiSpell : Nat -> Nat -> (Spell R0)
  equiSpell a b =
    let oa = occOf a
        ob = occOf b
     in MkSpell [(oa, [spell (FenceColumn 0)]), (ob, [spell (FenceColumn 0)])] (\_, cols => andThen (cols oa 0) (\l => mapOutcome (EBinOp OpEq l) (cols ob 0)))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  equiSpell : Nat -> Nat -> PredSpell R0
  equiSpell a b =
    let oa = occOf a
        ob = occOf b
     in Condition $ MkSpell [(oa, [spell (FenceColumn 0)]), (ob, [spell (FenceColumn 0)])] (\_, cols => andThen (cols oa 0) (\l => mapOutcome (EBinOp OpEq l) (cols ob 0)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  equi : Nat -> Fin n -> Fin n -> Edge {r = R0} n
  equi k a b = InnerEdge (MkSide a noRels) (MkSide b noRels) (MkPredRef k (equiSpell (finToNat a) (finToNat b))) (HasEquiKeys ((colOf a, colOf b) ::: []))

  theta : Nat -> List1 (Fin n) -> List1 (Fin n) -> Edge {r = R0} n
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  theta k (l ::: ls) (rg ::: rs) = InnerEdge (MkSide l (fromMembers ls)) (MkSide rg (fromMembers rs)) (MkPredRef k (MkSpell [] (\_, _ => Done (ELit (LitBool True))))) NoEquiKeys
=======
  theta k (l ::: ls) (rg ::: rs) = InnerEdge (MkSide l (fromMembers ls)) (MkSide rg (fromMembers rs)) (MkPredRef k (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  theta k (l ::: ls) (rg ::: rs) = InnerEdge (MkSide l (fromMembers ls)) (MkSide rg (fromMembers rs)) (MkPredRef k (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  theta k (l ::: ls) (rg ::: rs) = InnerEdge (MkSide l (fromMembers ls)) (MkSide rg (fromMembers rs)) (MkPredRef k (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  ||| Each relation of a region of width n beside the next, in order.
  consecutive : (n : Nat) -> List (Fin n, Fin n)
  consecutive n = zip (everyRel n) (drop 1 (everyRel n))

  ||| Each relation beside the next two, in order.
  triples : (n : Nat) -> List (Fin n, Fin n, Fin n)
  triples n = zip3 (everyRel n) (drop 1 (everyRel n)) (drop 2 (everyRel n))

  ||| The directive's counterexample.
  counterexample : Lookup (JoinRegion {r = R0} TestPlan 0 3)
  counterexample = regionOf 3 [equi 0 0 1, theta 1 (0 ::: [1]) (2 ::: [])]

  -- ---------------------------------------------------------------------------------------------------------------
  -- Exhaustive legal plans.

  methods : List JoinMethod
  methods = [HashJoin, NestedLoopPlain, NestedLoopMaterialize, NestedLoopMemoize, MergeJoinPlain, MergeJoinMaterialize]

  shapesAll : List JoinShape
  shapesAll = [ShapeInner, ShapeAnti, ShapeSemi, ShapeSemiUniqueInner, ShapeSemiUniqueOuter]

  ||| The predicates of r's edges that first meet across a split (inner edges) or have their sides on its two sides
  ||| (semijoin and antijoin edges): the validator decides which shape may apply them.
  predsAcross : JoinRegion {r = R0} TestPlan 0 n -> RelSet n -> RelSet n -> List (PredRef R0)
  predsAcross rg so si =
    concatMap (\e => let es = union e.left e.right
                         s = union so si
                      in if andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))
                           then edgePreds e else []) rg.edges

  ||| Every plan of the relation set `s` whose every join passes the validator's two local checks (its shape admitted by
  ||| the edges across it, its method viable): a plan failing either is invalid, so no legal plan is skipped. The rest of
  ||| the validator runs on the whole plan.
  plansOf : {n : Nat} -> (rg : JoinRegion {r = R0} TestPlan 0 n) -> Nat -> RelSet n -> List (JoinPlan {r = R0} rg)
  plansOf rg Z _ = []
  plansOf rg (S fuel) s =
    case members s of
      [i] => map (\ka => Scan i (fst ka)) (accessRefs (relAt rg i).accesses)
      ms => concatMap split (filter (\t => andB (not (isNone t)) (not (t == s))) (subsetsOf ms))
    where
      split : RelSet n -> List (JoinPlan {r = R0} rg)
      split so =
        let si = without s so
            ps = predsAcross rg so si
         in [Join m sh ps o i | sh <- filter (\sh => shapeAdmitted rg sh so si) shapesAll, o <- plansOf rg fuel so
                              , i <- plansOf rg fuel si, m <- methods, methodViable rg m sh o i]

  ||| Every legal complete plan of the region, with its candidate.
  legal : {n : Nat} -> (rg : JoinRegion {r = R0} TestPlan 0 n) -> List (Cand {r = R0} rg)
  legal rg =
    filterMapLookup (\p => if isNil (planMismatches rg p) then candOf rg [] [] p else Missing)
      (plansOf rg (S n) (allRels n))

  ||| Whether every join of a plan has an edge across it: the plans DPhyp's csg-cmp pairs build (no cross product).
  crossFree : (rg : JoinRegion {r = R0} TestPlan 0 n) -> JoinPlan {r = R0} rg -> Bool
  crossFree _ (Scan _ _) = True
  crossFree rg (Join _ _ _ o i) =
    andB (not (isNil (edgesAcross rg (relsOf o) (relsOf i)))) (andB (crossFree rg o) (crossFree rg i))

  ||| Less under the root comparison without the structural code.
  costBelow : PlanCost -> PlanCost -> Bool
  costBelow a b = compareCost ({ tieBreak := ArmsKey [] } a) ({ tieBreak := ArmsKey [] } b) == LT

  -- An observer of merge input order independent of Plan.Node (methodViable, deliveredOrder, inKeyOrderOf): the order a
  -- plan delivers recomputed from the plan alone, and every merge join checked against it.

  ||| The order a plan delivers: its outer-most scan's access order, kept by nested loops and merge joins, cut by a hash
  ||| join and above an outer side made unique.
  observedOrder : (rg : JoinRegion {r = R0} TestPlan 0 n) -> JoinPlan {r = R0} rg -> List (SortKey n)
  observedOrder rg (Scan rel k) = (accessAt (relAt rg rel).accesses k).order
  observedOrder rg (Join HashJoin _ _ _ _) = []
  observedOrder rg (Join _ ShapeSemiUniqueOuter _ _ _) = []
  observedOrder rg (Join _ _ _ o _) = observedOrder rg o

  startsWith : List (SortKey n) -> List (SortKey n) -> Bool
  startsWith [] _ = True
  startsWith (_ :: _) [] = False
  startsWith (k :: ks) (x :: xs) = andB (k == x) (startsWith ks xs)

  isMerge : JoinMethod -> Bool
  isMerge MergeJoinPlain = True
  isMerge MergeJoinMaterialize = True
  isMerge _ = False

  ||| Every merge join of the plan has a mergeable edge across it whose key columns both sides deliver in ascending
  ||| order (outer side by its columns, inner by its), recomputed here.
  mergesOrdered : (rg : JoinRegion {r = R0} TestPlan 0 n) -> JoinPlan {r = R0} rg -> Bool
  mergesOrdered _ (Scan _ _) = True
  mergesOrdered rg (Join m _ _ o i) =
    andB (if isMerge m then any ordered rg.edges else True) (andB (mergesOrdered rg o) (mergesOrdered rg i))
    where
      so : RelSet n
      so = relsOf o

      si : RelSet n
      si = relsOf i

      asc : List (ColRef n) -> List (SortKey n)
      asc = map (\c => MkSortKey (SortColumn c) SortAsc)

      ordered : Edge {r = R0} n -> Bool
      ordered e = case e.equi of
        NoEquiKeys => False
        HasEquiKeys ks1 => let keys = forget ks1 in
          if andB (subsetOf e.left so) (subsetOf e.right si)
                 then andB (startsWith (asc ((map fst keys))) (observedOrder rg o)) (startsWith (asc ((map snd keys))) (observedOrder rg i))
                 else if andB (subsetOf e.left si) (subsetOf e.right so)
                   then andB (startsWith (asc ((map snd keys))) (observedOrder rg o)) (startsWith (asc ((map fst keys))) (observedOrder rg i))
                   else False

  -- the root's two steps (Plan.Node.leastPlan): those no other outranks by its work, then the least by compareCost
  best : {0 rg : JoinRegion {r = R0} TestPlan 0 n} -> List (Cand {r = R0} rg) -> Lookup (Cand {r = R0} rg)
  best [] = Missing
  best (c :: cs) = Found (leastPlan (.cost) (c ::: cs))

  costLine : PlanCost -> String
  costLine c =
    "growth " ++ show (growthRank c.growth) ++ " passes " ++ show c.unboundedPasses ++ " capped " ++ show c.cappedWork
      ++ " heap " ++ show c.heapFetches ++ " mats " ++ show c.materializations ++ " methods " ++ show c.methodRank

  chosen : {n : Nat} -> (rg : JoinRegion {r = R0} TestPlan 0 n) -> Lookup (Cand {r = R0} rg)
  chosen rg = case checkBool (n <= joinProblemCap) of
    IsTrue fits => best (dphyp rg fits [])
    IsFalse _ => Missing

  -- ---------------------------------------------------------------------------------------------------------------
  -- Monotonicity of the parent combinators the frontier's dominance rests on.

  growths : List Growth
  growths = [OConst, OLogSeek, OOutputSeek, OFullScan, ONLogN, OSuperLinear]

  probeModes : List ProbeMode
  probeModes = [NotProbed, Probed]

  innerLeads : List InnerLead
  innerLeads = [Driven, Rereads]

  rowsClasses : List RowsClass
  rowsClasses = [BoundedRows, UnboundedRows]

  ||| Every (method, probe mode, inner lead, rows classes, a <= a', b <= b') with joinGrowthOf a b > joinGrowthOf a' b': none may
  ||| exist.
  growthMonotoneFailures : Nat
  growthMonotoneFailures =
    length [ () | m <- methods, p <- probeModes, l <- innerLeads, ob <- rowsClasses, ib <- rowsClasses, a <- growths, a' <- growths, b <- growths, b' <- growths
                , growthRank a <= growthRank a', growthRank b <= growthRank b'
                , growthRank (joinGrowthOf m p l ob ib a b) > growthRank (joinGrowthOf m p l ob ib a' b') ]

  -- ---------------------------------------------------------------------------------------------------------------
  -- Tiny hypergraphs: every connected set of candidate edges over n relations (equijoins of pairs, non-equi
  -- hyperedges of a pair and a third relation), each compared exhaustively, and under every relabelling of the
  -- relations.

  pairs : (n : Nat) -> List (Fin n, Fin n)
  pairs n = [ (a, b) | a <- everyRel n, b <- everyRel n, a < b ]

  candidateEdges : (n : Nat) -> List (Nat -> Edge {r = R0} n)
  candidateEdges n = map equiOf (pairs n) ++ concatMap thetasOf (pairs n)
    where
      equiOf : (Fin n, Fin n) -> Nat -> Edge {r = R0} n
      equiOf (a, b) k = equi k a b

      thetaOf : Fin n -> Fin n -> Fin n -> Nat -> Edge {r = R0} n
      thetaOf a b c k = theta k (a ::: [b]) (c ::: [])

      thetasOf : (Fin n, Fin n) -> List (Nat -> Edge {r = R0} n)
      thetasOf (a, b) = map (thetaOf a b) (filter (\c => andB (not (c == a)) (not (c == b))) (everyRel n))

  numbered : List (Nat -> Edge {r = R0} n) -> List (Edge {r = R0} n)
  numbered fs = zipWith (\k, f => f k) (natsBelow (length fs)) fs

  ||| The edge sets of at most `k` candidate edges.
  edgeSets : Nat -> List a -> List (List a)
  edgeSets Z _ = [[]]
  edgeSets (S k) [] = [[]]
  edgeSets (S k) (x :: xs) = map (x ::) (edgeSets k xs) ++ edgeSets (S k) xs

  ||| A relabelling of relations: relation i becomes perm !! i.
  relabel : {n : Nat} -> List (Fin n) -> Edge {r = R0} n -> Edge {r = R0} n
  relabel perm e =
    case e of
      InnerEdge l rg p k => InnerEdge (side l) (side rg) p (keys k)
      SemiEdge l rg p k => SemiEdge (side l) (side rg) p (keys k)
      AntiEdge l rg p k => AntiEdge (side l) (side rg) p (keys k)
      LateralEdge k l rg => LateralEdge k (side l) (side rg)
      CrossEdge l rg => CrossEdge (side l) (side rg)
    where
      at : Fin n -> Fin n
      at i = case indexList (finToNat i) perm of
        Found j => j
        Missing => i

      side : Side n -> Side n
      side s = MkSide (at s.first) (mapSet at s.rest)

      keys : EquiKeys n -> EquiKeys n
      keys NoEquiKeys = NoEquiKeys
      keys (HasEquiKeys ks) = HasEquiKeys (map (\kv => (colOf (at (fst kv).rel), colOf (at (snd kv).rel))) ks)

  permutations : List (Fin n) -> List (List (Fin n))
  permutations xs = go (length xs) xs
    where
      go : Nat -> List (Fin n) -> List (List (Fin n))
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
  frontierOf : {n : Nat} -> JoinRegion {r = R0} TestPlan 0 n -> (Nat, Nat)
  frontierOf rg = case checkBool (n <= joinProblemCap) of
    IsTrue fits =>
      let sizes = map (\kv => length (snd kv)) (mapToList (dphypTable rg fits []))
       in (foldl max 0 sizes, foldl (+) 0 sizes)
    IsFalse _ => (0, 0)

  check : (n : Nat) -> List (Edge {r = R0} n) -> Report
  check n es = case regionOf n es of
    Missing => MkReport 1 1 0 0 0 0 0
    Found rg =>
      let (w, k) = frontierOf rg
          ls = legal rg
       in case (chosen rg, best (filter (\x => crossFree rg x.plan) ls)) of
          (Found c, Found b) =>
            let sub = the Nat (if compareCost b.cost c.cost == LT then 1 else 0)
                cross = the Nat (if any (\x => costBelow x.cost c.cost) ls then 1 else 0)
                worse = length (filter (\perm => case regionOf n (map (relabel perm) es) of
                                                     Found r2 => (case chosen r2 of
                                                       Found c2 => not (vectorOf c2.cost == vectorOf c.cost)
                                                       Missing => True)
                                                     Missing => True) (permutations (everyRel n)))
                unordered = length (filter (\x => not (mergesOrdered rg x.plan)) ls)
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
  chain8 : Lookup (JoinRegion {r = R0} TestPlan 0 8)
  chain8 = regionOf 8 (numbered (map (\ab => \k => equi k (fst ab) (snd ab)) (consecutive 8)
                                 ++ map (\abc => \k => theta k (fst abc ::: [fst (snd abc)]) (snd (snd abc) ::: [])) (triples 8)))

  nanosOf : Clock Monotonic -> Integer
  nanosOf c = seconds c * 1000000000 + nanoseconds c

  tiny : Report
  tiny = sumReports ([ check 3 (numbered fs) | fs <- edgeSets 3 (candidateEdges 3), not (isNil fs) ]
                     ++ [ check 4 (numbered fs) | fs <- edgeSets 3 (candidateEdges 4), length fs == 3 ])

  ||| Memoize over an inner side whose own probes read inside it: relation 2 probes relation 1 below a plain nested loop,
  ||| relation 1 probes relation 0, so the inner side's one parameter is relation 0, the outer side's output. Memoize is
  ||| viable there (NEON s7-frontier-narrow: the test once read the inner side's needs, relation 1 included, and refused
  ||| it, so a plan with no inner probe could stand where this one could not).
  ||| A relation's first access.
  firstRef : (as : Grizzle.Base.Prelude.NonEmpty a) -> AccessRef as
  firstRef (MkNonEmpty _ _) = FirstAccess

  memoOverInnerProbe : Bool
  memoOverInnerProbe =
    case allFound [relNeeding 0 noRels, relNeeding 1 (single 0), relNeeding 2 (single 1)] of
      Missing => False
      Found rels =>
        let rg = MkJoinRegion (headingOf 0) unbounded rels [equi 0 0 1, equi 1 1 2] [] [] [] [] AllRows BagRows
            inner = Join NestedLoopPlain ShapeInner [MkPredRef 1 (equiSpell 1 2)] (Scan 1 (firstRef (relAt rg 1).accesses)) (Scan 2 (firstRef (relAt rg 2).accesses))
         in methodViable {n = 3} rg NestedLoopMemoize ShapeInner (Scan 0 (firstRef (relAt rg 0).accesses)) inner

  -- ---------------------------------------------------------------------------------------------------------------
  -- Partitioning on the ordinary path: a chain wider than one join problem, fenced, planned and printed, every
  -- predicate spelled where partitioning put it.

  ||| A chain of `n` relations, equijoin i between i and i + 1.
  chainEdges : (n : Nat) -> List (Edge {r = R0} n)
  chainEdges n = numbered (map (\ab => \k => equi k (fst ab) (snd ab)) (consecutive n))

  ||| The chain's SQL: its equijoins, and relation 0's column as its output.
  chainSql : Nat -> (RegionSql R0)
  chainSql n = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []

  -- A parameter as a placeholder variable: a scalar x__1, a relation parameter's one array x__4.
  placeholderParam : {0 a : Nat} -> (k : (ParamKind R0)) -> Outcome (ParamSql a k)
  placeholderParam (ParamScalar _) = Done (EVar (spell (Variable 1)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  placeholderParam (ParamRows _) = Done (EVar (spell (Variable 4)) ::: [])
=======
  placeholderParam (ParamRows _) = Done (RowArray (EVar (spell (Variable 4))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  placeholderParam (ParamRows _) = Done (RowArray (EVar (spell (Variable 4))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  placeholderParam (ParamPage _) = Done (EVar (spell (Variable 1)))

  ||| The spelling of a statement of no parameters, claims or transaction time (the chain and the imports spell only their
  ||| fences' columns, never these).
  unspelled : (StatementSpelling R0) 0
  unspelled = MkStatementSpelling (\_, _ => Done (EVar (spell (Variable 0)))) (\_, k => placeholderParam k)
                 (\_ => Done (EVar (spell (Variable 3)))) (Done (EVar (spell (Variable 2))))

  ||| The term the fixtures' problems stand for: a rule of no atom, whose rows are a bag.
  chainQuery : (SomeRel R0)
  chainQuery = MkSomeRel [] [] (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil BagHead)

  ||| The chain partitioned, planned and printed: its fence count and SQL with advice, or why not.
  printedChain : Nat -> Either String (Nat, String)
  printedChain n =
    case fixtureRels n of
      Missing => Left "no fixture"
      Found rels => case partitionFences (MkPlanName 100) (regionWith rels (chainEdges n)) Lin of
        FenceRefused _ => Left "refused by the partitioner"
        Fenced p kind _ => case selectPlan p (chainSql n) (replace {p = RowsDistinct chainQuery} (sym kind) RowsMayRepeat) of
          Left _ => Left "no plan"
          Right e => case projectPlan unspelled AsPlanned e of
            ProjectionFailed _ => Left "not printed"
            Projected stmt advice => Right (p.fenceCount, printSelect stmt ++ "\n" ++ printAdvice advice)

  -- ---------------------------------------------------------------------------------------------------------------
  -- A wide region of two components, crossed: qti-pie's bnd2 (one insert rule reading two bound queries, nine
  -- relations). Its components {0, 1, 2} and {3 .. 8} meet by no predicate, so Plan.Rel crosses them (a CrossEdge),
  -- and the second holds an antijoin from 4 whose whole inner side is {7, 8}: 7 and 8 are each sought by 4's columns or
  -- by the other's. The crossing applies nothing, so it bounds no fence: {7, 8} is the antijoin's tested fence, every
  -- seek kept. Counted as a boundary, it made {7, 8} a materialized fence, its seeks by 4 dropped, 7 and 8 each needing
  -- the other: no plan started anywhere (GZ0920, "the planner failed a read").

  ||| Relation `f` sought by the relations `a` or by the relations `b`: one key-index access each.
  soughtBy : Fin 9 -> RelSet 9 -> RelSet 9 -> Lookup (RegionRel {r = R0} TestPlan 0 9)
  soughtBy f a b =
    let i = finToNat f in
    case probeOf i a ++ probeOf i b of
      (x :: xs) => Found (MkRegionRel (TableRel (occOf i) (qn i) (tableOf i)) (headingOf i) [(occOf i, spell (FenceColumn 0))] (MkNonEmpty x xs))
      [] => Missing

  ||| The nine relations: 0 .. 6 each walked needing nothing, 7 and 8 the antijoin's inner side.
  crossedRels : Lookup (Vect 9 (RegionRel {r = R0} TestPlan 0 9))
  crossedRels = allFound (map rel (Data.Vect.allFins 9))
    where
      rel : Fin 9 -> Lookup (RegionRel {r = R0} TestPlan 0 9)
      rel f = if finToNat f == 7 then soughtBy f (single 4) (single 8)
              else if finToNat f == 8 then soughtBy f (single 4) (single 7)
              else relNeeding f noRels

  ||| The edges: {0, 1, 2} and {3, 4, 5, 6} chained, the antijoin from 4 of {7, 8} (7 and 8 equijoined), the crossing
  ||| of the components, and `more` beside them.
  crossedEdges : List (Edge {r = R0} 9) -> List (Edge {r = R0} 9)
  crossedEdges more =
    [ equi 0 0 1, equi 1 1 2, equi 2 3 4, equi 3 4 5, equi 4 5 6, equi 5 7 8
    , AntiEdge (MkSide 4 noRels) (MkSide 7 (single 8)) (MkPredRef 6 (equiSpell 4 7)) (HasEquiKeys ((colOf 4, colOf 7) ::: []))
    , CrossEdge (MkSide 0 (fromMembers [1, 2])) (MkSide 3 (fromMembers [4, 5, 6, 7, 8])) ] ++ more

  ||| The crossed region partitioned, planned and printed: its fence count and SQL with advice, or why not.
  printedCrossed : Either String (Nat, String)
  printedCrossed =
    case crossedRels of
      Missing => Left "no fixture"
      Found rels => case partitionFences (MkPlanName 100) (regionWith rels (crossedEdges [])) Lin of
        FenceRefused _ => Left "refused by the partitioner"
        Fenced p kind _ => case selectPlan p (chainSql 9) (replace {p = RowsDistinct chainQuery} (sym kind) RowsMayRepeat) of
          Left _ => Left "no plan"
          Right e => case projectPlan unspelled AsPlanned e of
            ProjectionFailed _ => Left "not printed"
            Projected stmt advice => Right (p.fenceCount, printSelect stmt ++ "\n" ++ printAdvice advice)

  ||| The same region with an inner edge from 8 to 5 as well, so {7, 8} has two boundary edges and no probe from outside:
  ||| a materialized fence, 7 and 8 each sought only by the other once the seeks by 4 are dropped. Refused as ungrounded
  ||| (a form not planned yet), never planned into an empty frontier.
  ungroundedRefused : Bool
  ungroundedRefused =
    case crossedRels of
      Missing => False
      Found rels => case partitionFences (MkPlanName 100) (regionWith rels (crossedEdges [equi 7 8 5])) Lin of
        FenceRefused (FenceUngrounded [7, 8]) => True
        _ => False

  -- ---------------------------------------------------------------------------------------------------------------
  -- Imports: two barrier views joined, inner and anti, each read as itself under its own alias.

  ||| Barrier view `v` read as occurrence o: one column c_0, rows bounded by N.
  importRel : Nat -> String -> RegionRel {r = R0} TestPlan 0 n
  importRel o v =
    let occ = occOf o
     in (MkRegionRel (ImportView occ (MkQualName (MkSchemaName "s") v) (MkQualIdent (spell (SubplanName 0)) (spell (Alias (fromInteger (natToInteger (100 + o)))))) (KeyedImport (MkQualIdent (spell (SubplanName 0)) (spell (Alias 300)))))
                 (headingOf o) [(occ, spell (FenceColumn 0))]
                 (MkNonEmpty (MkAccess ViewScan noRels (MkCardBound 1 [] exponentOne) []) []))

  ||| Imports 0 and 1 joined on c_0: an inner join, or (anti) the rows of 0 with no match in 1.
  importsRegion : Bool -> JoinRegion {r = R0} TestPlan 0 2
  importsRegion anti =
    let side = \i => MkSide i noRels
        p = MkPredRef 0 (equiSpell 0 1)
        k = HasEquiKeys ((colOf 0, colOf 1) ::: [])
        e = if anti then AntiEdge (side 0) (side 1) p k else InnerEdge (side 0) (side 1) p k
     in MkJoinRegion (headingOf 0) unbounded [importRel 0 "a", importRel 1 "b"] [e] [] [] [] [] AllRows BagRows

  importsSql : (RegionSql R0)
  importsSql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []

  printedImports : Bool -> Either String String
  printedImports anti =
    case selectPlan {q = chainQuery} (MkProblem (importsRegion anti) Refl Lin) importsSql RowsMayRepeat of
      Left _ => Left "no plan"
      Right e => case projectPlan unspelled AsPlanned e of
        ProjectionFailed _ => Left "not printed"
        Projected stmt advice => Right (printSelect stmt ++ "\n" ++ printAdvice advice)

  runChecks : IO ()
  runChecks = do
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
    case printedCrossed of
      Left why => do putStrLn ("crossed components, a tested side: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right (k, text) => do
        putStrLn ("crossed components, a tested side: " ++ show k ++ " fences")
        putStrLn text
        if not (andB (k == 1) (isInfixOf "WHERE NOT EXISTS (SELECT 1 FROM LATERAL (SELECT g__7.c__0" text))
          then do putStrLn "FAIL: the antijoin's inner side is not its one tested fence"
                  exitWith (ExitFailure 1)
          else pure ()
    if ungroundedRefused then putStrLn "an ungrounded fence: refused FenceUngrounded [7, 8]"
      else do putStrLn "an ungrounded fence: FAIL, not refused FenceUngrounded [7, 8]"
              exitWith (ExitFailure 1)
    (cx, c8) <- case (counterexample, chain8) of
      (Found cx, Found c8) => pure (cx, c8)
      _ => do putStrLn "FAIL: the fixtures built no region"
              exitWith (ExitFailure 1)
    let all = filter (\x => crossFree cx x.plan) (legal cx)
    putStrLn ("legal cross-product-free plans: " ++ show (length all))
    case (chosen cx, best all) of
      (Found c, Found b) => do
        -- beating it at the root's two steps (Plan.Node.leastPlan): outranking it, or, of the plans no plan outranks, less
        -- by compareCost; dphyp's choice outranked by any legal plan is beaten outright
        let standing = \x : Cand {r = R0} cx => not (any (\z => outranks z.cost x.cost) all)
            beating = filter (\x => outranks x.cost c.cost) all
                      ++ (if standing c then filter (\x => andB (standing x) (compareCost x.cost c.cost == LT)) all else [c])
        putStrLn ("dphyp: " ++ costLine c.cost)
        putStrLn ("exhaustive best: " ++ costLine b.cost)
        putStrLn ("legal plans beating dphyp's choice: " ++ show (length beating))
        putStrLn ("legal plans with a cross product and a smaller cost vector: "
                  ++ show (length (filter (\x => costBelow x.cost c.cost) (legal cx))))
        putStrLn ("joinGrowthOf monotonicity failures: " ++ show growthMonotoneFailures)
        let t = tiny
        putStrLn ("tiny hypergraphs: " ++ show t.graphs ++ ", suboptimal: " ++ show t.suboptimal
                  ++ ", relabellings with another cost: " ++ show t.relabelWorse
                  ++ ", graphs where a cross product has a smaller cost vector: " ++ show t.crossBetter
                  ++ ", admitted merge joins over unordered inputs (independent observer): " ++ show t.unorderedMerges)
        putStrLn ("widest class frontier: " ++ show t.widest ++ ", candidates kept in all tables: " ++ show t.kept)
        let (cw, ck) = frontierOf cx
        putStrLn ("counterexample: widest class frontier " ++ show cw ++ ", kept " ++ show ck)
        t0 <- clockTime Monotonic
        let (w8, k8) = frontierOf c8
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

-- bug B06 (control clusterInRegion): layClusters skipped a one-relation cluster past its region (its Missing arm),
-- leaving that relation out of every join, then refused it ClusterPastRegion at run time; a cluster names its relations
-- as Fins of its region, so one past it is not written.
failing "integerLessThanNat 5 False 2"
  clusterPastRegion : Cluster 2
  clusterPastRegion = Alone 5

clusterInRegion : Cluster 2
clusterInRegion = Alone 1

-- bug B23 (control innerBounds): a cross edge counted as a fence's boundary edge, so an antijoin's whole inner side in a
-- wide region of two components (qti-pie's bnd2) was materialized, its seeks dropped, and no plan of it started
-- anywhere (GZ0920); a cross edge applies nothing, so no Applies of it exists and it bounds no cluster.
failing "Can't find an implementation for Applies (CrossEdge"
  crossBounds : Bounding {r = R0} 2
  crossBounds = MkBounding (CrossEdge (MkSide 0 noRels) (MkSide 1 noRels)) %search

innerBounds : Bounding {r = R0} 2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
innerBounds = MkBounding (InnerEdge (MkSide 0 noRels) (MkSide 1 noRels) (MkPredRef 0 (MkSpell [] (\_, _ => Done (ELit (LitBool True))))) NoEquiKeys) %search
=======
innerBounds = MkBounding (InnerEdge (MkSide 0 noRels) (MkSide 1 noRels) (MkPredRef 0 (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys) %search
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
innerBounds = MkBounding (InnerEdge (MkSide 0 noRels) (MkSide 1 noRels) (MkPredRef 0 (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys) %search
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
innerBounds = MkBounding (InnerEdge (MkSide 0 noRels) (MkSide 1 noRels) (MkPredRef 0 (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys) %search
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

main : IO ()
main = do
  pg <- assumePg19
  case fixtureOf pg of
    Left why => do putStrLn ("FAIL: " ++ why)
                   exitWith (ExitFailure 1)
    Right fx => runChecks fx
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
