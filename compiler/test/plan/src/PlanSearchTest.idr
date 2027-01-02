||| The planner's search against exhaustive enumeration. For a join region, every legal plan (every split of every
||| relation set into an outer and an inner side, every method and join shape, kept only where Plan.Node's validator
||| finds no mismatch) is costed by Plan.Enumerate.candOf, the cost the enumeration itself uses, and the best is compared
||| with what dphyp keeps. The first region is the three-occurrence counterexample of the 13 Dec directive (section 7):
||| an equijoin of 0 and 1 and a non-equi hyperedge of {0, 1} and 2, index walks, no delivered order.
module PlanSearchTest

import Data.List
import Data.List1
import Data.List.Elem
import Data.Fin
import Data.Vect
import Data.Singleton
import Data.String
import Decidable.Decidable
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Roster
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.PgAxiom
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Json
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Plan.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Scan
import Grizzle.Logical.Rel
import Grizzle.Logical.Expr
import Grizzle.Logical.Claim
import Grizzle.Logical.KeyedGroups
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Passes
import Grizzle.Opt.Decorrelate
import Grizzle.Scalar.Registry
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Sql.Scope
import Grizzle.Refusal
import System
import System.Clock

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Fixtures: n tables T0 .. T(n-1) of a checked catalogue, each one int8 column `a` and keyed by it, each read by an
-- index walk of its key's index.

qn : Nat -> Lookup QualName
qn i = mapLookup (MkQualName (MkSchemaName "S")) (textUserName ("T" ++ show i))

headingOf : Nat -> (Heading r)
headingOf i = MkHeading [MkAttribute (Authored (identLit (userNameLit "a_column_named_by_a_very_long_attribute_of_sixty_two_bytes_xyz"))) TyInt8] Refl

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
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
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
seekAt {ds = _ :: _} (Lost _) Z = Missing
seekAt {ds = _ :: _} (Lost ss) (S k) = seekAt ss k

||| Table i's probe of its key's index, binding its key (a seek binding no column is a declared scan's alone).
demandOf : (s : CheckedSchema) -> (QualName, Decl (envOf s) KRelation) -> SeekDemand s
demandOf s (q, rg) = MkSeekDemand rg [(columns s rg).neHead] NoRange [] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0]) (MkDeclPath DeclSchema q) [] [] BtreeSeek

||| Each table's declaration, by its name.
tablesOf : (s : CheckedSchema) -> List Nat -> Lookup (List (QualName, Decl (envOf s) KRelation))
tablesOf _ [] = Found []
tablesOf s (i :: is) = case qn i of
  Missing => Missing
  Found q => case relationNamed s q of
    Found rg => mapLookup ((q, rg) ::) (tablesOf s is)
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
R0 = MkRoster (MkCounts 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [] [] [] [] []

EmptyInnerHeading : Heading R0
EmptyInnerHeading = MkHeading [] Refl

bareCountLabel : SqlIdent
bareCountLabel = spell (UserColumn (identLit (userNameLit "found")))

BareCountHeading : Heading R0
BareCountHeading = MkHeading [MkAttribute (Authored (identLit (userNameLit "found"))) TyNatural] Refl

bareCountItems : GroupItems {r = R0} EmptyInnerHeading (attributes BareCountHeading)
bareCountItems = GroupCountItem bareCountLabel CountNatural NoGroupItems

MinItemHeading : Heading R0
MinItemHeading = MkHeading [MkAttribute (Authored (identLit (userNameLit "least"))) TyInt8] Refl

minOnlyItems : GroupItems {r = R0} (headingOf 0) (attributes MinItemHeading)
minOnlyItems =
  let 0 sp : RosterSpell R0 = MkRosterSpell (\_ => MkQualName (MkSchemaName "S") (userNameLit "x")) (\_ => Unordered) (\_ => Unordered) in
  GroupAggItem (spell (UserColumn (identLit (userNameLit "least")))) Grizzle.Logical.Rel.AggMin {a = TyInt8} (MkColIx 0 TyInt8 Refl) (MinOf {sp} {t = TyInt8} Refl) NoGroupItems

keyedGroupItems : GroupItems {r = R0} (headingOf 0) (attributes (headingOf 0))
keyedGroupItems = GroupKeyItem (spell (FenceColumn 0)) (MkColIx 0 TyInt8 Refl) NoGroupItems

emptySql : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> RegionSql {r = R0} ip
emptySql = MkRegionSql [] []

parameters (fx : Fixture)
  ||| The fixtures' index plan, which every region the test builds is indexed by.
  TestPlan : IndexPlan fx.schema
  TestPlan = fx.plan

  ||| Table i's occurrence, and its spelled name.
  tableOf : Nat -> QualIdent
  tableOf i = MkQualIdent (spell (SubplanName 0)) (spell (Alias (occOf i).occNumber))

  ||| Table i's key-index access, its probes reading the relations `needs` (a parameterized seek when nonempty).
  probeOf : (i : Nat) -> (q : QualName) -> RelSet n -> List (Access {r = R0} TestPlan n (TableRel (occOf i) q (tableOf i)))
  probeOf i q needs = case fx.seekOf i of
    Found (d ** s) => case decEq (declName (envOf fx.schema) (seekIndex s).indexRel) q of
      Yes onRel =>
        map (\rs => MkAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl rs) onRel (tableOf i) SortAsc KeySeek HeapRows 1))
                  needs NeedsEquality (MkCardBound 1 [] exponentOne) [] NoPin) (restrictionsOf d)
      No _ => []
    Missing => []

  relNeeding : Fin n -> RelSet n -> Lookup (RegionRel {r = R0} TestPlan 0 n)
  relNeeding f needs =
    let i = finToNat f in
    case qn i of
      Missing => Missing
      Found q => case probeOf i q needs of
        (a :: as) => Found (MkRegionRel (TableRel (occOf i) q (tableOf i))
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
  equiSpell : Nat -> Nat -> PredSpell R0
  equiSpell a b =
    let oa = occOf a
        ob = occOf b
     in Condition $ MkSpell [(oa, [spell (FenceColumn 0)]), (ob, [spell (FenceColumn 0)])] (\_, cols => andThen (cols oa 0) (\l => mapOutcome (EBinOp OpEq l) (cols ob 0)))

  equi : Nat -> Fin n -> Fin n -> Edge {r = R0} n
  equi k a b = InnerEdge (MkSide a noRels) (MkSide b noRels) (MkPredRef k (equiSpell (finToNat a) (finToNat b))) (HasEquiKeys (MkEquiPair (colOf a) (colOf b) (union (single a) (single b)) ::: []))

  theta : Nat -> List1 (Fin n) -> List1 (Fin n) -> Edge {r = R0} n
  theta k (l ::: ls) (rg ::: rs) = InnerEdge (MkSide l (fromMembers ls)) (MkSide rg (fromMembers rs)) (MkPredRef k (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys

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
        HasEquiKeys ks1 => let keys = map (\kp => (kp.keyLeft, kp.keyRight)) (forget ks1) in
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
      keys (HasEquiKeys ks) = HasEquiKeys (map (\kv => MkEquiPair (colOf (at kv.keyLeft.rel)) (colOf (at kv.keyRight.rel)) (mapSet at kv.classRels)) ks)

  permutations : List (Fin n) -> List (List (Fin n))
  permutations xs = go (length xs) xs
    where
      go : Nat -> List (Fin n) -> List (List (Fin n))
      go Z _ = [[]]
      go (S k) ys = concatMap (\y => map (y ::) (go k (filter (/= y) ys))) ys

  ||| A cost vector without its structural code (relabelling renumbers the code).
  vectorOf : PlanCost -> List Nat
  vectorOf c = [growthRank c.growth, maybe 0 S c.minUnboundedEq, c.unboundedOuters, c.unboundedPasses, c.cappedWork, c.heapFetches, c.materializations, c.methodRank]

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
  chainSql : Nat -> RegionSql {r = R0} TestPlan
  chainSql n = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []

  ||| The spelling of a statement of no parameters, claims or transaction time (the chain and the imports spell only their
  ||| fences' columns, never these).
  unspelled : (StatementSpelling R0) 0
  unspelled = MkStmtSpelling
                (\_, _ => Done (EVar (spell (Variable 0))))
                (\_, _ => Done (EVar (spell (Variable 1))))
                (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
                (\_ => Done (EVar (spell (Variable 1))))
                (\_ => Done (EVar (spell (Variable 3))))
                (Done (EVar (spell (Variable 2))))

  ||| The term the fixtures' problems stand for: a rule of no atom, whose rows are a bag.
  chainQuery : (SomeRel R0)
  chainQuery = MkSomeRel [] [] (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil BagHead)

  ||| The chain partitioned, planned and printed: its fence count and SQL with advice, or why not.
  printedChain : Nat -> Either String (Nat, String)
  printedChain n =
    case fixtureRels n of
      Missing => Left "no fixture"
      Found rels => case partitionFences DefaultSeeding (MkPlanName 100) (regionWith rels (chainEdges n)) Lin of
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
    case qn i of
      Missing => Missing
      Found q => case probeOf i q a ++ probeOf i q b of
        (x :: xs) => Found (MkRegionRel (TableRel (occOf i) q (tableOf i)) (headingOf i) [(occOf i, spell (FenceColumn 0))] (MkNonEmpty x xs))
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
    , AntiEdge (MkSide 4 noRels) (MkSide 7 (single 8)) (MkPredRef 6 (equiSpell 4 7)) (HasEquiKeys (MkEquiPair (colOf 4) (colOf 7) (union (single 4) (single 7)) ::: []))
    , CrossEdge (MkSide 0 (fromMembers [1, 2])) (MkSide 3 (fromMembers [4, 5, 6, 7, 8])) ] ++ more

  ||| The crossed region partitioned, planned and printed: its fence count and SQL with advice, or why not.
  printedCrossed : Either String (Nat, String)
  printedCrossed =
    case crossedRels of
      Missing => Left "no fixture"
      Found rels => case partitionFences DefaultSeeding (MkPlanName 100) (regionWith rels (crossedEdges [])) Lin of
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
      Found rels => case partitionFences DefaultSeeding (MkPlanName 100) (regionWith rels (crossedEdges [equi 7 8 5])) Lin of
        FenceRefused (FenceUngrounded [7, 8]) => True
        _ => False

  -- ---------------------------------------------------------------------------------------------------------------
  -- Grounded fencing of wide (>8-relation) regions whose non-seed relations are read only by seeks:
  -- 1. An ungrounded mutually-seeking pair {7, 8} with an outgoing antijoin {3, 7} -> {9} in a 10-relation region
  --    whose sole seed is 0 (answerEnding's shape: {TestPart, TestPart} with outgoing PartEnd antijoin).
  -- 2. An antijoin whose inner side itself holds 10 (>8) mutually-seeking relations with no self-grounded seed inside
  --    it (loadTestContent's shape): must fence a lateral sub-cluster inside the antijoin without escaping it, then
  --    fence the shrunk antijoin as a tested fence.
  -- 3. The same 10-relation shape when rowsOf bounds every subset by atMost 1, so key-bound materialization must not
  --    bypass groundedness.

  soughtByN : {n : Nat} -> Fin n -> RelSet n -> RelSet n -> Lookup (RegionRel {r = R0} TestPlan 0 n)
  soughtByN f a b =
    let i = finToNat f in
    case qn i of
      Missing => Missing
      Found q => case probeOf i q a ++ probeOf i q b of
        (x :: xs) => Found (MkRegionRel (TableRel (occOf i) q (tableOf i)) (headingOf i) [(occOf i, spell (FenceColumn 0))] (MkNonEmpty x xs))
        [] => Missing

  planAndPrint : {n : Nat} -> (rg : JoinRegion {r = R0} TestPlan 0 n) -> (0 bag : rg.rowsKind = BagRows) -> Either String (Nat, String)
  planAndPrint rg bag =
    case partitionFences DefaultSeeding (MkPlanName 100) rg Lin of
      FenceRefused (FenceUngrounded us) => Left ("FenceUngrounded " ++ show us)
      FenceRefused (NoAccessInsideFence i) => Left ("NoAccessInsideFence " ++ show i)
      FenceRefused _ => Left "refused by the partitioner"
      Fenced p kind _ => case selectPlan p (chainSql n) (replace {p = RowsDistinct chainQuery} (sym (trans kind bag)) RowsMayRepeat) of
        Left _ => Left "no plan"
        Right e => case projectPlan unspelled AsPlanned e of
          ProjectionFailed _ => Left "not printed"
          Projected stmt advice => Right (p.fenceCount, printSelect stmt ++ "\n" ++ printAdvice advice)

  ungroundedPairRels : Lookup (Vect 10 (RegionRel {r = R0} TestPlan 0 10))
  ungroundedPairRels = allFound (map rel (Data.Vect.allFins 10))
    where
      rel : Fin 10 -> Lookup (RegionRel {r = R0} TestPlan 0 10)
      rel f = case finToNat f of
        0 => relNeeding f noRels
        1 => relNeeding f (single 0)
        2 => relNeeding f (single 1)
        3 => relNeeding f (single 2)
        4 => relNeeding f (single 3)
        5 => relNeeding f (single 4)
        6 => relNeeding f (single 5)
        7 => soughtByN f (single 3) (single 8)
        8 => soughtByN f (single 3) (single 7)
        _ => relNeeding f (union (single 3) (single 7))

  ungroundedPairEdges : List (Edge {r = R0} 10)
  ungroundedPairEdges =
    [ equi 0 7 8, equi 1 0 1, equi 2 1 2, equi 3 2 3, equi 4 3 4, equi 5 4 5, equi 6 5 6, equi 7 3 7, equi 8 3 8
    , AntiEdge (MkSide 3 (single 7)) (MkSide 9 noRels) (MkPredRef 9 (equiSpell 7 9))
        (HasEquiKeys (MkEquiPair (colOf 7) (colOf 9) (union (single 7) (single 9)) ::: [])) ]

  printedUngroundedPair : Either String (Nat, String)
  printedUngroundedPair = case ungroundedPairRels of
    Missing => Left "no fixture"
    Found rels => planAndPrint (regionWith rels ungroundedPairEdges) Refl

  printedBoundedUngrounded : Either String (Nat, String)
  printedBoundedUngrounded = case ungroundedPairRels of
    Missing => Left "no fixture"
    Found rels => planAndPrint (MkJoinRegion (headingOf 0) (\_, _ => atMost 1) rels ungroundedPairEdges [] [] [] [] AllRows BagRows) Refl

  wideAntijoinRels : Lookup (Vect 11 (RegionRel {r = R0} TestPlan 0 11))
  wideAntijoinRels = allFound (map rel (Data.Vect.allFins 11))
    where
      rel : Fin 11 -> Lookup (RegionRel {r = R0} TestPlan 0 11)
      rel f = case finToNat f of
        0 => relNeeding f noRels
        1 => soughtByN f (single 0) (single 2)
        2 => soughtByN f (single 1) (single 3)
        3 => soughtByN f (single 2) (single 4)
        4 => soughtByN f (single 3) (single 5)
        5 => soughtByN f (single 4) (single 6)
        6 => soughtByN f (single 5) (single 7)
        7 => soughtByN f (single 6) (single 8)
        8 => soughtByN f (single 7) (single 9)
        9 => soughtByN f (single 8) (single 10)
        _ => soughtByN f (single 9) (single 8)

  wideAntijoinEdges : List (Edge {r = R0} 11)
  wideAntijoinEdges =
    [ AntiEdge (MkSide 0 noRels) (MkSide 1 (fromMembers [2, 3, 4, 5, 6, 7, 8, 9, 10])) (MkPredRef 0 (equiSpell 0 1))
        (HasEquiKeys (MkEquiPair (colOf 0) (colOf 1) (union (single 0) (single 1)) ::: []))
    , equi 1 1 2, equi 2 2 3, equi 3 3 4, equi 4 4 5, equi 5 5 6, equi 6 6 7, equi 7 7 8, equi 8 8 9, equi 9 9 10 ]

  printedWideAntijoin : Either String (Nat, String)
  printedWideAntijoin = case wideAntijoinRels of
    Missing => Left "no fixture"
    Found rels => planAndPrint (regionWith rels wideAntijoinEdges) Refl

  ||| Nested antijoin {7, 8, 9, 10} (size <= 8, 7 sought only by 6) inside an enclosing antijoin {1..10} (size 10 > 8):
  ||| the enclosing antijoin must not count against {7, 8, 9, 10}'s own boundary, so {7, 8, 9, 10} takes TestedForm
  ||| (keeping 7's seek of 6) and shrinks the enclosing antijoin within joinProblemCap.
  nestedWideAntijoinRels : Lookup (Vect 11 (RegionRel {r = R0} TestPlan 0 11))
  nestedWideAntijoinRels = allFound (map rel (Data.Vect.allFins 11))
    where
      rel : Fin 11 -> Lookup (RegionRel {r = R0} TestPlan 0 11)
      rel f = case finToNat f of
        0 => relNeeding f noRels
        1 => relNeeding f (single 0)
        2 => relNeeding f (single 1)
        3 => relNeeding f (single 2)
        4 => relNeeding f (single 3)
        5 => relNeeding f (single 4)
        6 => relNeeding f (single 5)
        7 => relNeeding f (single 6)
        8 => relNeeding f (single 7)
        9 => relNeeding f (single 8)
        _ => relNeeding f (single 9)

  nestedWideAntijoinEdges : List (Edge {r = R0} 11)
  nestedWideAntijoinEdges =
    [ AntiEdge (MkSide 0 noRels) (MkSide 1 (fromMembers [2, 3, 4, 5, 6, 7, 8, 9, 10])) (MkPredRef 0 (equiSpell 0 1))
        (HasEquiKeys (MkEquiPair (colOf 0) (colOf 1) (union (single 0) (single 1)) ::: []))
    , equi 1 1 2, equi 2 2 3, equi 3 3 4, equi 4 4 5, equi 5 5 6
    , AntiEdge (MkSide 6 noRels) (MkSide 7 (fromMembers [8, 9, 10])) (MkPredRef 6 (equiSpell 6 7))
        (HasEquiKeys (MkEquiPair (colOf 6) (colOf 7) (union (single 6) (single 7)) ::: []))
    , equi 7 7 8, equi 8 8 9, equi 9 9 10 ]

  printedNestedWideAntijoin : Either String (Nat, String)
  printedNestedWideAntijoin = case nestedWideAntijoinRels of
    Missing => Left "no fixture"
    Found rels => planAndPrint (regionWith rels nestedWideAntijoinEdges) Refl

  -- ---------------------------------------------------------------------------------------------------------------
  -- Imports: two barrier views joined, inner and anti, each read as itself under its own alias.

  ||| Barrier view `v` read as occurrence o: one column c_0, rows bounded by N.
  importRel : Nat -> UserName -> RegionRel {r = R0} TestPlan 0 n
  importRel o v =
    let occ = occOf o
     in (MkRegionRel (ImportView occ (MkQualName (MkSchemaName "s") v) (MkQualIdent (spell (SubplanName 0)) (spell (Alias (fromInteger (natToInteger (100 + o)))))) (KeyedImport (MkQualIdent (spell (SubplanName 0)) (spell (Alias 300)))) Barriered)
                 (headingOf o) [(occ, spell (FenceColumn 0))]
                 (MkNonEmpty (MkAccess (ViewScan 1) noRels NeedsEquality (MkCardBound 1 [] exponentOne) [] NoPin) []))

  ||| Imports 0 and 1 joined on c_0: an inner join, or (anti) the rows of 0 with no match in 1.
  importsRegion : Bool -> JoinRegion {r = R0} TestPlan 0 2
  importsRegion anti =
    let side = \i => MkSide i noRels
        p = MkPredRef 0 (equiSpell 0 1)
        k = HasEquiKeys (MkEquiPair (colOf 0) (colOf 1) (union (single 0) (single 1)) ::: [])
        e = if anti then AntiEdge (side 0) (side 1) p k else InnerEdge (side 0) (side 1) p k
     in MkJoinRegion (headingOf 0) unbounded [importRel 0 (userNameLit "a"), importRel 1 (userNameLit "b")] [e] [] [] [] [] AllRows BagRows

  importsSql : RegionSql {r = R0} TestPlan
  importsSql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []

  mkProb : {fv, n : Nat} -> (rg : JoinRegion {r = R0} TestPlan fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Tele (Fence {r = R0} TestPlan) fv -> Problem {r = R0} TestPlan
  mkProb rg fits fs = MkProblem rg fits fs (regionPinOracle rg fs)

  importRelWith : {n : Nat} -> Nat -> UserName -> ViewBarrier -> RelSet n -> CardBound -> RegionRel {r = R0} TestPlan 0 n
  importRelWith o v bar needs vis =
    let occ = occOf o in
    MkRegionRel
      (ImportView occ (MkQualName (MkSchemaName "s") v)
        (MkQualIdent (spell (SubplanName 0)) (spell (Alias (fromInteger (natToInteger (100 + o))))))
        (KeyedImport (MkQualIdent (spell (SubplanName 0)) (spell (Alias 300)))) bar)
      (headingOf o) [(occ, spell (FenceColumn 0))]
      (MkNonEmpty (MkAccess (ViewScan 1) needs NeedsEquality vis [] NoPin) [])

  importBarrierChecks : Either String ()
  importBarrierChecks = do
    -- 1. 4-way barrierless import join (members shape: 0 -> 1 -> 2 -> 3): plain JOINs, zero LATERAL fences.
    let rels4 : Vect 4 (RegionRel {r = R0} TestPlan 0 4) =
          [ importRelWith 0 (userNameLit "m") Barrierless noRels (atMost 1)
          , importRelWith 1 (userNameLit "v") Barrierless (single 0) (atMost 1)
          , importRelWith 2 (userNameLit "d") Barrierless (single 1) (atMost 1)
          , importRelWith 3 (userNameLit "c") Barrierless (single 2) (atMost 1) ]
    case partitionFences DefaultSeeding (MkPlanName 100)
           (MkJoinRegion (headingOf 0) unbounded rels4 [equi 0 0 1, equi 1 1 2, equi 2 2 3] [] [] [] [] AllRows BagRows) Lin of
      FenceRefused _ => Left "4-way barrierless import join was unexpectedly refused by partitionFences"
      Fenced p4 kind4 _ => do
        if p4.fenceCount /= 0
          then Left ("4-way barrierless import join expected 0 fences, got " ++ show p4.fenceCount)
          else Right ()
        e4 <- case selectPlan {q = chainQuery} p4 (chainSql 4) (replace {p = RowsDistinct {r = R0} chainQuery} (sym kind4) RowsMayRepeat) of
                Left _ => Left "4-way barrierless import join selectPlan failed"
                Right e => Right e
        case projectPlan unspelled AsPlanned e4 of
          ProjectionFailed _ => Left "4-way barrierless import join projectPlan failed"
          Projected stmt _ =>
            let sql = printSelect stmt in
            if isInfixOf "LATERAL" sql || not (isInfixOf "JOIN" sql)
              then Left ("4-way barrierless import join expected plain JOINs with zero LATERAL, got: " ++ sql)
              else Right ()
    -- 2. Negative validatePlan / dphyp / regionFaults checks on a plain Join over a Barriered ImportView.
    let relsBad : Vect 2 (RegionRel {r = R0} TestPlan 0 2) =
          [ importRelWith 0 (userNameLit "a") Barrierless noRels (atMost 1)
          , importRelWith 1 (userNameLit "b") Barriered (single 0) (atMost 1) ]
        rgBad : JoinRegion {r = R0} TestPlan 0 2 =
          MkJoinRegion (headingOf 0) unbounded relsBad [equi 0 0 1] [] [] [] [] AllRows BagRows
        badPlan : JoinPlan {r = R0} rgBad =
          Join NestedLoopPlain ShapeInner [MkPredRef 0 (equiSpell 0 1)]
            (Scan 0 (firstRef (relAt rgBad 0).accesses))
            (Scan 1 (firstRef (relAt rgBad 1).accesses))
    case validatePlan rgBad badPlan of
      Valid _ => Left "validatePlan unexpectedly accepted a plain Join over a Barriered ImportView"
      Invalid ms =>
        if any (\m => case m of { ImportSeekUnpushed 1 => True; _ => False }) (forget ms)
          then Right ()
          else Left "validatePlan rejected plain Join over Barriered ImportView without ImportSeekUnpushed 1"
    if not (isNil (dphyp rgBad Refl []))
      then Left "dphyp unexpectedly produced a plan scanning an unfenced Barriered ImportView with needs /= noRels"
      else Right ()
    case selectPlan {q = chainQuery}
           (mkProb (MkJoinRegion (headingOf 0) unbounded relsBad [equi 0 0 1] [] [] [] [] AllRows BagRows) Refl Lin)
           (chainSql 2) RowsMayRepeat of
      Left (ProblemMalformed fs) =>
        if any (\f => case f of { BarrierImportUnpushed TopRegion 1 => True; _ => False }) (forget fs)
          then Right ()
          else Left "selectPlan ProblemMalformed did not report BarrierImportUnpushed TopRegion 1"
      _ => Left "selectPlan unexpectedly accepted an unfenced Barriered ImportView with needs /= noRels"
    -- 3. Mixed Barriered (LiveEntry at 1) + downstream Barrierless (2 -> 3): exactly 1 PerRow LATERAL fence, zero cycle.
    let relsMix : Vect 4 (RegionRel {r = R0} TestPlan 0 4) =
          [ importRelWith 0 (userNameLit "m") Barrierless noRels (atMost 1)
          , importRelWith 1 (userNameLit "l") Barriered (single 0) (atMost 1)
          , importRelWith 2 (userNameLit "v") Barrierless (single 1) (atMost 1)
          , importRelWith 3 (userNameLit "d") Barrierless (single 2) (atMost 1) ]
    case partitionFences DefaultSeeding (MkPlanName 120)
           (MkJoinRegion (headingOf 0) unbounded relsMix [equi 0 0 1, equi 1 1 2, equi 2 2 3] [] [] [] [] AllRows BagRows) Lin of
      FenceRefused _ => Left "mixed Barriered + downstream Barrierless chain was unexpectedly refused"
      Fenced pMix kindMix _ => do
        if pMix.fenceCount /= 1
          then Left ("mixed Barriered + Barrierless chain expected 1 fence, got " ++ show pMix.fenceCount)
          else Right ()
        case selectPlan {q = chainQuery} pMix (chainSql 4) (replace {p = RowsDistinct {r = R0} chainQuery} (sym kindMix) RowsMayRepeat) of
          Left _ => Left "mixed Barriered + Barrierless chain selectPlan failed"
          Right _ => Right ()
    -- 4. Chained 2-hop Barriered imports (0 -> Barriered 1 -> Barriered 2): peeled into 2 PerRow fences.
    let relsChain : Vect 3 (RegionRel {r = R0} TestPlan 0 3) =
          [ importRelWith 0 (userNameLit "a") Barrierless noRels (atMost 1)
          , importRelWith 1 (userNameLit "b") Barriered (single 0) (atMost 1)
          , importRelWith 2 (userNameLit "c") Barriered (single 1) (atMost 1) ]
    case partitionFences DefaultSeeding (MkPlanName 140)
           (MkJoinRegion (headingOf 0) unbounded relsChain [equi 0 0 1, equi 1 1 2] [] [] [] [] AllRows BagRows) Lin of
      FenceRefused _ => Left "2-hop chained Barriered imports were unexpectedly refused"
      Fenced pCh kindCh _ => do
        if pCh.fenceCount /= 2
          then Left ("2-hop chained Barriered imports expected 2 fences, got " ++ show pCh.fenceCount)
          else Right ()
        case selectPlan {q = chainQuery} pCh (chainSql 3) (replace {p = RowsDistinct {r = R0} chainQuery} (sym kindCh) RowsMayRepeat) of
          Left _ => Left "2-hop chained Barriered imports selectPlan failed"
          Right _ => Right ()
    -- 5. Single-relation AntiEdge into a keyed Barriered import peels into a TestedOffsetZero fence (allowing PG 19
    --    to push the correlated outer Param key equality across `security_barrier` into an Index Scan).
    let antiEdge : Edge {r = R0} 2 =
          AntiEdge (MkSide 0 noRels) (MkSide 1 noRels) (MkPredRef 0 (equiSpell 0 1))
            (HasEquiKeys (MkEquiPair (colOf 0) (colOf 1) (union (single 0) (single 1)) ::: []))
    case partitionFences DefaultSeeding (MkPlanName 160)
           (MkJoinRegion (headingOf 0) unbounded relsBad [antiEdge] [] [] [] [] AllRows BagRows) Lin of
      FenceRefused _ => Left "AntiEdge into keyed Barriered ImportView was unexpectedly refused"
      Fenced pAnti kindAnti _ => do
        if pAnti.fenceCount /= 1
          then Left ("AntiEdge into keyed Barriered ImportView expected 1 TestedOffsetZero fence, got " ++ show pAnti.fenceCount)
          else Right ()
        eAnti <- case selectPlan {q = chainQuery} pAnti importsSql (replace {p = RowsDistinct {r = R0} chainQuery} (sym kindAnti) RowsMayRepeat) of
                   Left _ => Left "AntiEdge into keyed Barriered ImportView selectPlan failed"
                   Right e => Right e
        case projectPlan unspelled AsPlanned eAnti of
          ProjectionFailed _ => Left "AntiEdge into keyed Barriered ImportView projectPlan failed"
          Projected stmt _ =>
            let sql = printSelect stmt in
            if not (isInfixOf "NOT EXISTS" sql) || not (isInfixOf "OFFSET 0" sql)
              then Left ("AntiEdge into keyed Barriered ImportView expected NOT EXISTS with OFFSET 0 TestedOffsetZero fence, got: " ++ sql)
              else Right ()
    -- 6. Unfenceable NoEquiKeys inner edge into Barriered import -> FenceRefused (UnpushedBarrierImport 1).
    let nonEquiEdge : Edge {r = R0} 2 =
          InnerEdge (MkSide 0 noRels) (MkSide 1 noRels) (MkPredRef 0 (equiSpell 0 1)) NoEquiKeys
        rgNonEqui : JoinRegion {r = R0} TestPlan 0 2 =
          MkJoinRegion (headingOf 0) unbounded relsBad [nonEquiEdge] [] [] [] [] AllRows BagRows
    case partitionFences DefaultSeeding (MkPlanName 170) rgNonEqui Lin of
      FenceRefused (UnpushedBarrierImport 1) => Right ()
      _ => Left "NoEquiKeys edge into Barriered ImportView was not refused UnpushedBarrierImport 1"
    -- 7. Bounded-first frontier peeling on diamond Barriered chain (0 -> 1 [atMost 1], 0 -> 2 [unbounded], 1 -> 2 [atMost 1]):
    --    relation 1 peels in layer 1 (bounded) so relation 2 waits for layer 2 and receives BOTH 0 and 1 (bounded atMost 1)
    --    rather than fencing eagerly in layer 1 on its unbounded access from 0 alone.
    let occ2 = occOf 2
        rel2Multi : RegionRel {r = R0} TestPlan 0 3 =
          MkRegionRel
            (ImportView occ2 (MkQualName (MkSchemaName "s") (userNameLit "vd"))
              (MkQualIdent (spell (SubplanName 0)) (spell (Alias 102)))
              (KeyedImport (MkQualIdent (spell (SubplanName 0)) (spell (Alias 300)))) Barriered)
            (headingOf 2) [(occ2, spell (FenceColumn 0))]
            (MkNonEmpty (MkAccess (ViewScan 1) (single 0) NeedsEquality (MkCardBound 1 [] exponentOne) [] NoPin)
              [MkAccess (ViewScan 2) (single 1) NeedsEquality (atMost 1) [] NoPin])
        relsDiamond : Vect 3 (RegionRel {r = R0} TestPlan 0 3) =
          [ importRelWith 0 (userNameLit "u") Barrierless noRels (atMost 1)
          , importRelWith 1 (userNameLit "le") Barriered (single 0) (atMost 1)
          , rel2Multi ]
    case partitionFences DefaultSeeding (MkPlanName 180)
           (MkJoinRegion (headingOf 0) unbounded relsDiamond [equi 0 0 1, equi 1 0 2, equi 2 1 2] [] [] [] [] AllRows BagRows) Lin of
      FenceRefused _ => Left "diamond Barriered chain was unexpectedly refused"
      Fenced pDia kindDia _ => do
        if pDia.fenceCount /= 2
          then Left ("diamond Barriered chain expected 2 fences, got " ++ show pDia.fenceCount)
          else Right ()
        eDia <- case selectPlan {q = chainQuery} pDia (chainSql 3) (replace {p = RowsDistinct {r = R0} chainQuery} (sym kindDia) RowsMayRepeat) of
                  Left _ => Left "diamond Barriered chain selectPlan failed"
                  Right e => Right e
        case projectPlan unspelled AsPlanned eDia of
          ProjectionFailed _ => Left "diamond Barriered chain projectPlan failed"
          Projected stmt _ =>
            let sql = printSelect stmt in
            -- Both equi 1 (0=2) and equi 2 (1=2) must be pushed into relation 2's LATERAL fence, so the parent
            -- has only `ON true` lateral joins (no leftover `g__2` equality in the parent WHERE/JOIN).
            if not (isInfixOf "q__180" sql) || not (isInfixOf "q__181" sql) || not (isInfixOf "q__180.c__0 = g__2.c__0" sql || isInfixOf "g__2.c__0 = q__180.c__0" sql)
              then Left ("diamond Barriered chain expected layer-2 fence q__181 to receive layer-1 fence q__180's join key, got: " ++ sql)
              else Right ()

  printedImports : Bool -> Either String String
  printedImports anti =
    case selectPlan {q = chainQuery} (mkProb (importsRegion anti) Refl Lin) importsSql RowsMayRepeat of
      Left _ => Left "no plan"
      Right e => case projectPlan unspelled AsPlanned e of
        ProjectionFailed _ => Left "not printed"
        Projected stmt advice => Right (printSelect stmt ++ "\n" ++ printAdvice advice)

  -- ---------------------------------------------------------------------------------------------------------------
  -- Bare COUNT(*) over an empty inner heading: Check.Program's innerNamed yields an empty inner heading and ProjNil
  -- for a grouped query whose only output is r.count(), so sql.select is []. selectGrouped and groupedStatement
  -- accept it while standalone selectPlan and empty GroupItems still refuse NoOutputColumns TopRegion.

  printedBareCount : Either String String
  printedBareCount =
    case fixtureRels 1 of
      Missing => Left "no fixture"
      Found rels =>
        let standaloneRefused = case selectPlan {q = chainQuery} (mkProb (MkJoinRegion EmptyInnerHeading unbounded rels [] [] [] [] [] AllRows BagRows) Refl Lin) emptySql RowsMayRepeat of
              Left (ProblemMalformed (Grizzle.Plan.Select.NoOutputColumns TopRegion ::: [])) => True
              _ => False
            emptyGroupRefused = case selectGrouped {q = chainQuery} {inner = EmptyInnerHeading} {hd = EmptyInnerHeading} (mkProb (MkJoinRegion EmptyInnerHeading unbounded rels [] [] [] [] [] AllRows BagRows) Refl Lin) emptySql RowsMayRepeat Refl NoGroupItems [] AllRows of
              Left (ProblemMalformed (Grizzle.Plan.Select.NoOutputColumns TopRegion ::: [])) => True
              _ => False
         in if not standaloneRefused then Left "standalone empty select was not refused NoOutputColumns TopRegion"
            else if not emptyGroupRefused then Left "empty GroupItems was not refused NoOutputColumns TopRegion"
            else case selectGrouped {q = chainQuery} {inner = EmptyInnerHeading} {hd = BareCountHeading} (mkProb (MkJoinRegion EmptyInnerHeading unbounded rels [] [] [] [] [] AllRows BagRows) Refl Lin) emptySql RowsMayRepeat Refl bareCountItems [] AllRows of
              Left _ => Left "no plan"
              Right e => case (projectPlan unspelled AsPlanned e, projectPlan unspelled UnderParents e) of
                (Projected stmt advice, ProjectionFailed ParentRowsBelowTop) =>
                  case stmt of
                    MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr EAggCountStar (Labelled l) ::: []) [_] NoWhere [] NoHaving)) [] NoLimit NoOffset =>
                      if l == bareCountLabel
                        then Right (printSelect stmt ++ "\n" ++ printAdvice advice)
                        else Left "wrong output label"
                    _ => Left ("unexpected statement shape: " ++ printSelect stmt)
                (ProjectionFailed _, _) => Left "not printed"
                (Projected _ _, _) => Left "UnderParents bare count was not refused ParentRowsBelowTop"

  -- ---------------------------------------------------------------------------------------------------------------
  -- UnderParents across unions, fences (RegionBody CTE/Lateral, 2-level nested, StatementBody CTE/Lateral), and
  -- groupings (keyed, unkeyed min over fenced parent rows, and unkeyed bare count still refused).

  parentRowsRel : {fv, n : Nat} -> Nat -> RegionRel {r = R0} TestPlan fv n
  parentRowsRel o =
    let occ = occOf o
        spellRows = MkRowsSpell (OfRows RowsOfParent) (\_, alias, cols => case cols of
          [] => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) WholeInstallation))
          (c :: cs) => Done (FromUnnest (EArray (TyBuiltin TInt8) [ELit (LitInt 1)] ::: []) alias (FnColsOrdinal (c ::: cs) nestOrdinal)))
     in MkRegionRel (ArrayRows occ spellRows) (headingOf 0) [(occ, spell (FenceColumn 0))]
          (MkNonEmpty (MkAccess ValuesScan noRels NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] DirectPin) [])

  singleParentProblem : Nat -> Either String (ProblemPlan {r = R0} TestPlan (headingOf 0))
  singleParentProblem o =
    let sql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf o, [spell (FenceColumn 0)])] (\_, cols => cols (occOf o) 0)))] []
     in case selectPlan {q = chainQuery} (mkProb (MkJoinRegion (headingOf 0) unbounded [parentRowsRel o] [] [] [] [] [] AllRows BagRows) Refl Lin) sql RowsMayRepeat of
          Left _ => Left "no plan for singleParentProblem"
          Right (MkPlanEntry (OneProblem pp) _) => Right pp
          Right _ => Left "unexpected node for singleParentProblem"

  cteFenceProblem : PlanName -> Either String (ProblemPlan {r = R0} TestPlan (headingOf 0))
  cteFenceProblem nm =
    let innerRels : Vect 1 (RegionRel {r = R0} TestPlan 0 1) = parentRowsRel 0 :: Nil
        innerRg : JoinRegion {r = R0} TestPlan 0 1 = MkJoinRegion (headingOf 0) unbounded innerRels [] [] [] [] [] AllRows BagRows
        f : Fence {r = R0} TestPlan 0 = MkFence MaterializedCte nm (RegionBody innerRg Refl) [(occOf 0, spell (FenceColumn 0))]
        fRel : RegionRel {r = R0} TestPlan 1 1 =
          MkRegionRel (FencedRel (sigOf f) FZ) (headingOf 0) f.exposes
            (MkNonEmpty (MkAccess FencedScan noRels NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] DirectPin) [])
        topRels : Vect 1 (RegionRel {r = R0} TestPlan 1 1) = fRel :: Nil
        sql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []
     in case selectPlan {q = chainQuery} (mkProb (MkJoinRegion (headingOf 0) unbounded topRels [] [] [] [] [] AllRows BagRows) Refl (Lin :< f)) sql RowsMayRepeat of
          Left _ => Left "no plan for cteFenceProblem"
          Right (MkPlanEntry (OneProblem pp) _) => Right pp
          Right _ => Left "unexpected node for cteFenceProblem"

  constRowsRel : {fv, n : Nat} -> Nat -> RegionRel {r = R0} TestPlan fv n
  constRowsRel o =
    let occ = occOf o
        spellRows = MkRowsSpell OfConstants (\_, alias, cols => case cols of
          [] => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) WholeInstallation))
          cs => Done (FromUnnest (EArray (TyBuiltin TInt8) [ELit (LitInt 1)] ::: []) alias (FnCols cs)))
     in MkRegionRel (ArrayRows occ spellRows) (headingOf 0) [(occ, spell (FenceColumn 0))]
          (MkNonEmpty (MkAccess ValuesScan noRels NeedsEquality (atMost 1) [] NoPin) [])

  latRegionFenceProblem : PlanName -> Either String (ProblemPlan {r = R0} TestPlan (headingOf 0))
  latRegionFenceProblem nm =
    let innerRels : Vect 1 (RegionRel {r = R0} TestPlan 0 1) = parentRowsRel 0 :: Nil
        innerRg : JoinRegion {r = R0} TestPlan 0 1 = MkJoinRegion (headingOf 0) unbounded innerRels [] [] [] [] [] AllRows BagRows
        f : Fence {r = R0} TestPlan 0 = MkFence LateralOffsetZero nm (RegionBody innerRg Refl) [(occOf 0, spell (FenceColumn 0))]
        fRel : RegionRel {r = R0} TestPlan 1 2 =
          MkRegionRel (FencedRel (sigOf f) FZ) (headingOf 0) f.exposes
            (MkNonEmpty (MkAccess FencedScan (single FZ) NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] NoPin) [])
        topRels : Vect 2 (RegionRel {r = R0} TestPlan 1 2) = constRowsRel 1 :: fRel :: Nil
        edges : List (Edge {r = R0} 2) = [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)]
        sql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []
     in case selectPlan {q = chainQuery} (mkProb (MkJoinRegion (headingOf 0) unbounded topRels edges [] [] [] [] AllRows BagRows) Refl (Lin :< f)) sql RowsMayRepeat of
          Left _ => Left "no plan for latRegionFenceProblem"
          Right (MkPlanEntry (OneProblem pp) _) => Right pp
          Right _ => Left "unexpected node for latRegionFenceProblem"

  nestedCteFenceProblem : Either String (ProblemPlan {r = R0} TestPlan (headingOf 0))
  nestedCteFenceProblem =
    let rels0 : Vect 1 (RegionRel {r = R0} TestPlan 0 1) = parentRowsRel 0 :: Nil
        rg0 : JoinRegion {r = R0} TestPlan 0 1 = MkJoinRegion (headingOf 0) unbounded rels0 [] [] [] [] [] AllRows BagRows
        f0 : Fence {r = R0} TestPlan 0 = MkFence MaterializedCte (MkPlanName 100) (RegionBody rg0 Refl) [(occOf 0, spell (FenceColumn 0))]
        rel0 : RegionRel {r = R0} TestPlan 1 1 =
          MkRegionRel (FencedRel (sigOf f0) FZ) (headingOf 0) f0.exposes
            (MkNonEmpty (MkAccess FencedScan noRels NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] DirectPin) [])
        rels1 : Vect 1 (RegionRel {r = R0} TestPlan 1 1) = rel0 :: Nil
        rg1 : JoinRegion {r = R0} TestPlan 1 1 = MkJoinRegion (headingOf 0) unbounded rels1 [] [] [] [] [] AllRows BagRows
        f1 : Fence {r = R0} TestPlan 1 = MkFence MaterializedCte (MkPlanName 101) (RegionBody rg1 Refl) [(occOf 0, spell (FenceColumn 0))]
        rel1 : RegionRel {r = R0} TestPlan 2 1 =
          MkRegionRel (FencedRel (sigOf f1) (FS FZ)) (headingOf 0) f1.exposes
            (MkNonEmpty (MkAccess FencedScan noRels NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] DirectPin) [])
        topRels : Vect 1 (RegionRel {r = R0} TestPlan 2 1) = rel1 :: Nil
        sql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []
     in case selectPlan {q = chainQuery} (mkProb (MkJoinRegion (headingOf 0) unbounded topRels [] [] [] [] [] AllRows BagRows) Refl (Lin :< f0 :< f1)) sql RowsMayRepeat of
          Left _ => Left "no plan for nestedCteFenceProblem"
          Right (MkPlanEntry (OneProblem pp) _) => Right pp
          Right _ => Left "unexpected node for nestedCteFenceProblem"

  nestedCteLatFenceProblem : Either String (ProblemPlan {r = R0} TestPlan (headingOf 0))
  nestedCteLatFenceProblem =
    let rels0 : Vect 1 (RegionRel {r = R0} TestPlan 0 1) = parentRowsRel 0 :: Nil
        rg0 : JoinRegion {r = R0} TestPlan 0 1 = MkJoinRegion (headingOf 0) unbounded rels0 [] [] [] [] [] AllRows BagRows
        f0 : Fence {r = R0} TestPlan 0 = MkFence MaterializedCte (MkPlanName 100) (RegionBody rg0 Refl) [(occOf 0, spell (FenceColumn 0))]
        rel0 : RegionRel {r = R0} TestPlan 1 1 =
          MkRegionRel (FencedRel (sigOf f0) FZ) (headingOf 0) f0.exposes
            (MkNonEmpty (MkAccess FencedScan noRels NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] DirectPin) [])
        rels1 : Vect 1 (RegionRel {r = R0} TestPlan 1 1) = rel0 :: Nil
        rg1 : JoinRegion {r = R0} TestPlan 1 1 = MkJoinRegion (headingOf 0) unbounded rels1 [] [] [] [] [] AllRows BagRows
        f1 : Fence {r = R0} TestPlan 1 = MkFence LateralOffsetZero (MkPlanName 101) (RegionBody rg1 Refl) [(occOf 0, spell (FenceColumn 0))]
        rel1 : RegionRel {r = R0} TestPlan 2 2 =
          MkRegionRel (FencedRel (sigOf f1) (FS FZ)) (headingOf 0) f1.exposes
            (MkNonEmpty (MkAccess FencedScan (single FZ) NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] NoPin) [])
        topRels : Vect 2 (RegionRel {r = R0} TestPlan 2 2) = constRowsRel 1 :: rel1 :: Nil
        edges : List (Edge {r = R0} 2) = [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)]
        sql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []
     in case selectPlan {q = chainQuery} (mkProb (MkJoinRegion (headingOf 0) unbounded topRels edges [] [] [] [] AllRows BagRows) Refl (Lin :< f0 :< f1)) sql RowsMayRepeat of
          Left _ => Left "no plan for nestedCteLatFenceProblem"
          Right (MkPlanEntry (OneProblem pp) _) => Right pp
          Right _ => Left "unexpected node for nestedCteLatFenceProblem"

  statementCteProblem : PlanName -> PlanEntry {r = R0} TestPlan (headingOf 0)
                     -> Either String (ProblemPlan {r = R0} TestPlan (headingOf 0))
  statementCteProblem nm innerEntry =
    let f : Fence {r = R0} TestPlan 0 = MkFence MaterializedCte nm (StatementBody NoRow innerEntry) [(occOf 9, spell (FenceColumn 0))]
        fRel : RegionRel {r = R0} TestPlan 1 1 =
          MkRegionRel (FencedRel (sigOf f) FZ) (headingOf 0) f.exposes
            (MkNonEmpty (MkAccess FencedScan noRels NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] DirectPin) [])
        topRels : Vect 1 (RegionRel {r = R0} TestPlan 1 1) = fRel :: Nil
        sql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 9, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 9) 0)))] []
     in case selectPlan {q = chainQuery} (mkProb (MkJoinRegion (headingOf 0) unbounded topRels [] [] [] [] [] AllRows BagRows) Refl (Lin :< f)) sql RowsMayRepeat of
          Left _ => Left "no plan for statementCteProblem"
          Right (MkPlanEntry (OneProblem pp) _) => Right pp
          Right _ => Left "unexpected node for statementCteProblem"

  statementLatProblem : PlanName -> PlanEntry {r = R0} TestPlan (headingOf 0)
                     -> Either String (ProblemPlan {r = R0} TestPlan (headingOf 0))
  statementLatProblem nm innerEntry =
    let f : Fence {r = R0} TestPlan 0 = MkFence LateralOffsetZero nm (StatementBody (RowAt 0 []) innerEntry) [(occOf 9, spell (FenceColumn 0))]
        fRel : RegionRel {r = R0} TestPlan 1 2 =
          MkRegionRel (FencedRel (sigOf f) FZ) (headingOf 0) f.exposes
            (MkNonEmpty (MkAccess FencedScan (single FZ) NeedsEquality (MkCardBound 1 [RowsOfParent] exponentZero) [] NoPin) [])
        topRels : Vect 2 (RegionRel {r = R0} TestPlan 1 2) = constRowsRel 1 :: fRel :: Nil
        edges : List (Edge {r = R0} 2) = [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)]
        sql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 9, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 9) 0)))] []
     in case selectPlan {q = chainQuery} (mkProb (MkJoinRegion (headingOf 0) unbounded topRels edges [] [] [] [] AllRows BagRows) Refl (Lin :< f)) sql RowsMayRepeat of
          Left _ => Left "no plan for statementLatProblem"
          Right (MkPlanEntry (OneProblem pp) _) => Right pp
          Right _ => Left "unexpected node for statementLatProblem"

  checkProjected : String -> PlanEntry {r = R0} TestPlan h -> List String -> List String -> Either String ()
  checkProjected label entry mustHave mustNotHave =
    case projectPlan unspelled UnderParents entry of
      ProjectionFailed _ => Left (label ++ ": projection failed under UnderParents")
      Projected stmt _ =>
        let sql = printSelect stmt in
        if not (isNil (strayAliases stmt))
          then Left (label ++ ": stray aliases in " ++ sql)
          else case filter (\s => not (isInfixOf s sql)) mustHave of
            (m :: _) => Left (label ++ ": missing '" ++ m ++ "' in " ++ sql)
            [] => case filter (\s => isInfixOf s sql) mustNotHave of
              (b :: _) => Left (label ++ ": unexpected '" ++ b ++ "' in " ++ sql)
              [] => Right ()

  underParentsBelowTopChecks : Either String ()
  underParentsBelowTopChecks = do
    p0 <- singleParentProblem 0
    p1 <- singleParentProblem 1
    -- 1. UnionArms (UNION ALL and UNION distinct) under UnderParents, with ProblemArm and GroupedArm
    let unionAllEntry = MkPlanEntry (UnionArms ArmBag (ProblemArm (MkPlanName 100) p0 () ::: [ProblemArm (MkPlanName 101) p1 ()]) [(spell (FenceColumn 0), SortDesc)] AllRows) []
    checkProjected "UnionAll UnderParents" unionAllEntry
      ["SELECT q__100.__ordinal AS __ordinal, q__100.c__0 AS c__0", "UNION ALL", "SELECT q__101.__ordinal AS __ordinal, q__101.c__0 AS c__0", "ORDER BY __ordinal, c__0 DESC"]
      ["ORDER BY g__0.__ordinal", "ORDER BY g__1.__ordinal"]
    let unionDistinctEntry = MkPlanEntry (UnionArms RuleSet (ProblemArm (MkPlanName 100) p0 () ::: [GroupedArm (MkPlanName 101) p1 keyedGroupItems [] AllRows ()]) [(spell (FenceColumn 0), SortAsc)] AllRows) []
    checkProjected "UnionDistinct + GroupedArm UnderParents" unionDistinctEntry
      ["UNION SELECT q__101.__ordinal AS __ordinal", "GROUP BY g__1.__ordinal, g__1.c__0", "ORDER BY __ordinal, c__0"]
      ["UNION ALL", "ORDER BY g__1.__ordinal"]
    -- 2. RowArm inside UnionArms under UnderParents still refused ParentRowsBelowTop
    let rowArm = RowArm (MkPlanName 101) (MkConstRow (MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [] (\_, _ => Done (ELit (LitInt 1)))))] []) [] [] AllRows NoPin) ()
    let unionWithRow = MkPlanEntry (UnionArms ArmBag (ProblemArm (MkPlanName 100) p0 () ::: [rowArm]) [] AllRows) []
    case projectPlan unspelled UnderParents unionWithRow of
      ProjectionFailed ParentRowsBelowTop => Right ()
      _ => Left "UnionArms with RowArm was not refused ParentRowsBelowTop"
    -- 3. RegionBody MaterializedCte fence holding RowsOfParent
    cteFence <- cteFenceProblem (MkPlanName 100)
    checkProjected "RegionBody MaterializedCte UnderParents" (MkPlanEntry (OneProblem cteFence) [])
      ["WITH q__100 AS MATERIALIZED (SELECT g__0.c__0 AS c__0, g__0.__ordinal AS __ordinal FROM unnest(", "WITH ORDINALITY AS g__0(c__0, __ordinal))", "SELECT q__100.__ordinal AS __ordinal, q__100.c__0 AS c__0", "ORDER BY q__100.__ordinal"]
      []
    -- 4. RegionBody LateralOffsetZero fence holding RowsOfParent
    latFence <- latRegionFenceProblem (MkPlanName 101)
    checkProjected "RegionBody LateralOffsetZero UnderParents" (MkPlanEntry (OneProblem latFence) [])
      ["LATERAL (SELECT g__0.c__0 AS c__0, g__0.__ordinal AS __ordinal FROM unnest(", "OFFSET 0) AS q__101", "SELECT q__101.__ordinal AS __ordinal, q__101.c__0 AS c__0", "ORDER BY q__101.__ordinal"]
      []
    -- 5. 2-level nested RegionBody fences (CTE -> CTE and CTE -> Lateral)
    nestedCte <- nestedCteFenceProblem
    checkProjected "2-level RegionBody CTE->CTE UnderParents" (MkPlanEntry (OneProblem nestedCte) [])
      ["q__100 AS MATERIALIZED", "g__0.__ordinal AS __ordinal", "q__101 AS MATERIALIZED", "q__100.__ordinal AS __ordinal", "SELECT q__101.__ordinal AS __ordinal", "ORDER BY q__101.__ordinal"]
      []
    nestedMix <- nestedCteLatFenceProblem
    checkProjected "2-level RegionBody CTE->Lateral UnderParents" (MkPlanEntry (OneProblem nestedMix) [])
      ["q__100 AS MATERIALIZED", "LATERAL (SELECT q__100.c__0 AS c__0, q__100.__ordinal AS __ordinal FROM q__100 AS q__100 OFFSET 0) AS q__101", "ORDER BY q__101.__ordinal"]
      []
    -- 6. StatementBody NoRow MaterializedCte fence holding a UnionArms with RowsOfParent
    stmtCte <- statementCteProblem (MkPlanName 102) unionAllEntry
    checkProjected "StatementBody CTE over UnionArms UnderParents" (MkPlanEntry (OneProblem stmtCte) [])
      ["WITH q__102(__ordinal, c__0) AS MATERIALIZED (SELECT q__100.__ordinal AS __ordinal", "UNION ALL", "SELECT q__102.__ordinal AS __ordinal, q__102.c__0 AS c__0", "ORDER BY q__102.__ordinal"]
      []
    -- 7. StatementBody LateralOffsetZero fence holding RowsOfParent
    stmtLat <- statementLatProblem (MkPlanName 103) (MkPlanEntry (OneProblem p0) [])
    checkProjected "StatementBody Lateral UnderParents" (MkPlanEntry (OneProblem stmtLat) [])
      ["LATERAL (SELECT g__0.__ordinal AS __ordinal, g__0.c__0 AS c__0 FROM unnest(", "OFFSET 0) AS q__103", "SELECT q__103.__ordinal AS __ordinal, q__103.c__0 AS c__0", "ORDER BY q__103.__ordinal"]
      []
    -- 8. Grouped (unkeyed min) over fenced RowsOfParent succeeds with GROUP BY q__100.__ordinal and no HAVING
    let groupedMinFenced : PlanEntry {r = R0} TestPlan MinItemHeading = MkPlanEntry (Grouped cteFence minOnlyItems [] AllRows) []
    checkProjected "Grouped unkeyed min over fenced RowsOfParent" groupedMinFenced
      ["WITH q__100 AS MATERIALIZED", "SELECT q__100.__ordinal AS __ordinal, min(q__100.c__0) AS \"least\"", "GROUP BY q__100.__ordinal ORDER BY q__100.__ordinal"]
      ["HAVING"]
    -- 9. Grouped (bare count, no group key, no row-requiring agg) over RowsOfParent still refused ParentRowsBelowTop
    case selectGrouped {q = chainQuery} {inner = EmptyInnerHeading} {hd = BareCountHeading} (mkProb (MkJoinRegion EmptyInnerHeading unbounded [parentRowsRel 0] [] [] [] [] [] AllRows BagRows) Refl Lin) emptySql RowsMayRepeat Refl bareCountItems [] AllRows of
      Left _ => Left "no plan for bareParentCount"
      Right e => case projectPlan unspelled UnderParents e of
        ProjectionFailed ParentRowsBelowTop => Right ()
        _ => Left "UnderParents bare count over RowsOfParent was not refused ParentRowsBelowTop"

  -- ---------------------------------------------------------------------------------------------------------------
  -- FacetUnion holding OrderLimit (GroupBy ...) (ExactOrder ob lim):
  -- 1. Unlimited arm `OrderLimit (GroupBy ...) (ExactOrder ob Unlimited)` under `WholeResult` drops the meaningless
  --    arm order (`order = []`, `limit = AllRows`) rather than failing with `ArmOrdered`.
  -- 2. Outer ordered unlimited union whose arm carries `OrderLimit (GroupBy ...) (ExactOrder ob Unlimited)` under
  --    `WholeResult` keeps the union's outer `ORDER BY` while leaving the grouped arm unordered.
  -- 3. Limited union `OrderLimit (FacetUnion (GroupBy ...) ...) (ExactOrder ob (LimitTo 5))` under `WholeResult`
  --    preserves the grouped arm's `order` and `FirstRows` limit.
  -- 4. Paged first-page union `OrderLimit (FacetUnion (GroupBy ...) ...) (ExactOrder ob Unlimited)` under `FirstPage`
  --    preserves the grouped arm's `order` and `FirstRows` page limit.

  unionOrderedGroupedArmChecks : Either String ()
  unionOrderedGroupedArmChecks =
    let emptyPlan : IndexPlan fx.schema
        emptyPlan = MkIndexPlan []
        cat : CatalogRender R0
        cat =
          MkCatalogRender
            (MkSqlNames (identLit (userNameLit "s")) (\_ => MkQualIdent (spell (SubplanName 0)) (spell (Alias 0))) (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement)
            (MkRosterSpell (\_ => MkQualName (MkSchemaName "S") (userNameLit "x")) (\_ => Unordered) (\_ => Unordered))
            (\_ => MkQualIdent (spell (SubplanName 0)) (spell (Alias 0)))
            (\a => spell (attrColumn a))
            (\_, _, _ => ELit (LitInt 0))
            (MkSumSpelling id (\_, _ => Done (ELit (LitInt 0))) (\_, e, _, _ => Done e) (\_, _, _ => Done (ELit (LitInt 0)))
                           (\_, _ => Done (ArmTagOnly 0 (MkQualIdent (spell (SubplanName 0)) (spell (Alias 0))))))
            (\n => spell (Alias (fromInteger (natToInteger n))))
        sizes : AtomSizes
        sizes = MkAtomSizes (\_ => Unknown NotComputed) (\_ => NoRowBound) (\_ => NotCatalogued)
        inputsOf : PageStmt -> PlanInputs {r = R0} {s = fx.schema} emptyPlan
        inputsOf pg =
          MkPlanInputs (Val fx.schema) (MkDeclPath DeclQuery (MkQualName (MkSchemaName "S") (userNameLit "u")))
            noScans [] [] sizes cat (\_, _ => MkQualIdent (spell (SubplanName 0)) (spell (Alias 0))) 0 pg emptyMap [] 0 [] KeepDeclaredRows DefaultSeeding
        inHd : Heading R0
        inHd = MkHeading [MkAttribute (Authored (identLit (userNameLit "k"))) TyInt8] Refl
        outHd : Heading R0
        outHd =
          MkHeading [ MkAttribute (Authored (identLit (userNameLit "k"))) TyInt8
                    , MkAttribute (Authored (identLit (userNameLit "n"))) TyNatural ] Refl
        inJoin : Rel {r = R0} [] [] inHd
        inJoin =
          mkJoin inHd (AtomsSnoc AtomsNil (AtomRows (RowsOfParam "R1") inHd)) [] (identityProj {ctx = []} inHd) BagHead
        kIn : Expr {r = R0} [inHd] TyInt8
        kIn = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
        grouped : Rel {r = R0} [] [] outHd
        grouped =
          mkGroupBy outHd inJoin (GroupKey kIn (GroupAgg AggCount (ELit TyInt8 (LitInteger 1)) (CountRows CountNatural) GroupNil))
        kOut : Expr {r = R0} [outHd] TyInt8
        kOut = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
        ob : OrderBy {r = R0} [outHd]
        ob = MkOrderBy (MkOrderKey kOut Asc) []
        arm1Unlimited : Rel {r = R0} [] [] outHd
        arm1Unlimited = mkOrderLimit grouped (ExactOrder ob Unlimited)
        arm2 : Rel {r = R0} [] [] outHd
        arm2 =
          mkJoin outHd (AtomsSnoc AtomsNil (AtomRows (RowsOfParam "R2") outHd)) [] (identityProj {ctx = []} outHd) SetHead
        unboundedUnion : Rel {r = R0} [] [] outHd
        unboundedUnion = mkFacetUnion arm1Unlimited arm2 []
        orderedOuterUnion : Rel {r = R0} [] [] outHd
        orderedOuterUnion = mkOrderLimit unboundedUnion (ExactOrder ob Unlimited)
        limitedUnion : Rel {r = R0} [] [] outHd
        limitedUnion =
          mkOrderLimit (mkFacetUnion grouped arm2 []) (ExactOrder ob (LimitTo (ELit TyInt8 (LitInteger 5))))
        pagedUnion : Rel {r = R0} [] [] outHd
        pagedUnion =
          mkOrderLimit (mkFacetUnion grouped arm2 []) (ExactOrder ob Unlimited)
        checkSql : String -> PlanEntry {r = R0} emptyPlan outHd -> List String -> List String -> Either String ()
        checkSql label entry mustHave mustNotHave =
          case projectPlan unspelled AsPlanned entry of
            ProjectionFailed _ => Left (label ++ ": projection failed")
            Projected stmt _ =>
              let sql = printSelect stmt in
              if not (isNil (strayAliases stmt))
                then Left (label ++ ": stray aliases in " ++ sql)
                else case filter (\s => not (isInfixOf s sql)) mustHave of
                  (m :: _) => Left (label ++ ": missing '" ++ m ++ "' in " ++ sql)
                  [] => case filter (\s => isInfixOf s sql) mustNotHave of
                    (b :: _) => Left (label ++ ": unexpected '" ++ b ++ "' in " ++ sql)
                    [] => Right ()
        planOrFail : String -> PageStmt -> Rel {r = R0} [] [] outHd -> Either String (PlanEntry {r = R0} emptyPlan outHd)
        planOrFail label pg rel = case planRel (inputsOf pg) rel of
          Left (ProblemMalformed (ArmOrdered _ ::: _)) => Left (label ++ ": refused ArmOrdered")
          Left (ProblemMalformed _) => Left (label ++ ": refused ProblemMalformed")
          Left _ => Left (label ++ ": planRel failed")
          Right pr => Right pr.entry
     in do
      -- 1. Unlimited union holding OrderLimit (GroupBy ...) (ExactOrder ob Unlimited) under WholeResult
      e1 <- planOrFail "unlimited union arm" WholeResult unboundedUnion
      case e1.node of
        UnionArms _ (GroupedArm _ _ _ [] AllRows _ ::: [_]) [] AllRows =>
          checkSql "unlimited union arm" e1 ["GROUP BY", "UNION"] ["ORDER BY"]
        _ => Left "unlimited union arm: expected GroupedArm with empty order and AllRows"
      -- 2. Ordered unlimited union holding OrderLimit (GroupBy ...) (ExactOrder ob Unlimited) under WholeResult
      e2 <- planOrFail "ordered outer unlimited union" WholeResult orderedOuterUnion
      case e2.node of
        UnionArms _ (GroupedArm _ _ _ [] AllRows _ ::: [_]) [(_, SortAsc)] AllRows =>
          checkSql "ordered outer unlimited union" e2 ["GROUP BY", "UNION", "ORDER BY \"k\""] ["ORDER BY \"k\" OFFSET 0"]
        _ => Left "ordered outer unlimited union: expected unordered GroupedArm under ordered UnionArms"
      -- 3. Limited union keeps GroupedArm ordered and limited
      e3 <- planOrFail "limited union arm" WholeResult limitedUnion
      case e3.node of
        UnionArms _ (GroupedArm _ _ _ [(_, SortAsc)] (FirstRows _) _ ::: [_]) [(_, SortAsc)] (FirstRows _) =>
          checkSql "limited union arm" e3 ["GROUP BY", "ORDER BY \"k\" LIMIT ", "OFFSET 0"] []
        _ => Left "limited union arm: expected ordered FirstRows GroupedArm"
      -- 4. FirstPage union keeps GroupedArm ordered and limited
      e4 <- planOrFail "first-page union arm" FirstPage pagedUnion
      case e4.node of
        UnionArms _ (GroupedArm _ _ _ [(_, SortAsc)] (FirstRows _) _ ::: [_]) [(_, SortAsc)] (FirstRows _) =>
          checkSql "first-page union arm" e4 ["GROUP BY", "ORDER BY \"k\" LIMIT ", "OFFSET 0"] []
        _ => Left "first-page union arm: expected ordered FirstRows GroupedArm under FirstPage"

  -- ---------------------------------------------------------------------------------------------------------------
  -- Unified seek-key-binding pin judgement (`Plan.Node.accessPinLevel`, `Plan.Enumerate.isPinnedSeed`,
  -- `Plan.Node.judgePinReport`): covers unpinned LATERAL fences (both unpinned provider and unpinned inner
  -- table), constant-keyed chains (`PinConst -> PinConst`), constant-keyed provider lateral fences (`PinConst` vs
  -- unbounded inner), `ConstProbe.ByImport`, unpinned vs constant-bounded closed LIMIT 1 SharedTests, cross join with
  -- pinned block, antijoin against delta, and non-seed constant-filtered table scans (`NoPin` unbounded).

  relWithPin : {fv, n : Nat} -> Nat -> RelSet n -> CardBound -> AccessPin -> Lookup (RegionRel {r = R0} TestPlan fv n)
  relWithPin i needs vis pin =
    case (qn i, fx.seekOf i) of
      (Found q, Found (d ** s)) => case decEq (declName (envOf fx.schema) (seekIndex s).indexRel) q of
        Yes onRel => case restrictionsOf d of
          (rs :: _) =>
            Found (MkRegionRel (TableRel (occOf i) q (tableOf i)) (headingOf i) [(occOf i, spell (FenceColumn 0))]
                     (MkNonEmpty (MkAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl rs) onRel (tableOf i) SortAsc PrefixSeek HeapRows 1))
                                           needs NeedsEquality vis [] pin) []))
          [] => Missing
        No _ => Missing
      _ => Missing

  seekPinChecks : Either String ()
  seekPinChecks = do
    let oneN = MkCardBound 1 [] exponentOne
        oneSql = MkRegionSql [(spell (FenceColumn 0), itemOf (MkSpell [(occOf 0, [spell (FenceColumn 0)])] (\_, cols => cols (occOf 0) 0)))] []
    -- 1. isPinnedSeed: NoPin unbounded table is NOT a pinned seed; DirectPin and constant-bounded KeySeek ARE.
    rNoPin <- case relWithPin {fv = 0} {n = 1} 0 noRels oneN NoPin of { Found r => Right r; Missing => Left "rel0" }
    rDirect <- case relWithPin {fv = 0} {n = 1} 0 noRels oneN DirectPin of { Found r => Right r; Missing => Left "rel0d" }
    rConst <- case relWithPin {fv = 0} {n = 1} 0 noRels (atMost 1) NoPin of { Found r => Right r; Missing => Left "rConst" }
    let rgNoPin = MkJoinRegion (headingOf 0) unbounded [rNoPin] [] [] [] [] [] AllRows BagRows
        rgDirect = MkJoinRegion (headingOf 0) unbounded [rDirect] [] [] [] [] [] AllRows BagRows
        rgConst = MkJoinRegion (headingOf 0) (\_, _ => atMost 1) [rConst] [] [] [] [] [] AllRows BagRows
        noFences : Fin 0 -> PinLevel -> PinLevel = fenceLevelOf {r = R0} {ip = TestPlan} topPinEnv Lin
    if isPinnedSeed topPinEnv noFences rgNoPin FZ then Left "NoPin unbounded table must NOT be a pinned seed" else Right ()
    if not (isPinnedSeed topPinEnv noFences rgDirect FZ) then Left "DirectPin table with index access must be a pinned seed" else Right ()
    if not (isPinnedSeed topPinEnv noFences rgConst FZ) then Left "constant-bounded key seek must be a PinConst seed" else Right ()
    -- 2. Unpinned LATERAL fence whose provider is an unpinned whole-table scan (even when inner has atMost 1 KeySeek!)
    rProvUnp <- case relWithPin {fv = 1} {n = 2} 0 noRels oneN NoPin of { Found r => Right r; Missing => Left "rProvUnp" }
    rLatInner <- case relWithPin {fv = 0} {n = 1} 1 noRels (atMost 1) ProviderPin of { Found r => Right r; Missing => Left "rLatInner" }
    let latRg = MkJoinRegion (headingOf 1) (\_, _ => atMost 1) [rLatInner] [] [] [] [] [] AllRows BagRows
        latFence = MkFence LateralOffsetZero (MkPlanName 201) (RegionBody latRg Refl) [(occOf 1, spell (FenceColumn 0))]
        latRel = MkRegionRel (FencedRel (sigOf latFence) FZ) (headingOf 1) latFence.exposes
                   (MkNonEmpty (MkAccess FencedScan (single FZ) NeedsEquality (atMost 1) [] NoPin) [])
    eUnpLat <- case selectPlan {q = chainQuery}
                      (mkProb (MkJoinRegion (headingOf 0) unbounded [rProvUnp, latRel]
                                 [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)] [] [] [] [] AllRows BagRows)
                              Refl (Lin :< latFence)) oneSql RowsMayRepeat of
                 Left _ => Left "selectPlan unpinned lateral"
                 Right e => Right e
    let badUnpLat = unpinnedJudgeBlocks eUnpLat
    if not (any (\b => b.block == JudgeLateralSubquery 201) badUnpLat)
      then Left "expected unpinned LATERAL fence JudgeLateralSubquery 201 to be refused"
      else Right ()
    -- 3. Pinned LATERAL fence whose provider IS DirectPin (parentRowsRel) -> ACCEPTED (0 unpinned)
    ePinLat <- case selectPlan {q = chainQuery}
                      (mkProb (MkJoinRegion (headingOf 0) unbounded [parentRowsRel 0, latRel]
                                 [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)] [] [] [] [] AllRows BagRows)
                              Refl (Lin :< latFence)) oneSql RowsMayRepeat of
                 Left _ => Left "selectPlan pinned lateral"
                 Right e => Right e
    if not (isNil (unpinnedJudgeBlocks ePinLat))
      then Left "expected delta-pinned LATERAL fence to pass with 0 unpinned blocks"
      else Right ()
    -- 4. Pinned LATERAL fence containing an unpinned inner table (NoPin, no ProviderPin) -> REFUSED
    rLatBadInner <- case relWithPin {fv = 0} {n = 1} 1 noRels oneN NoPin of { Found r => Right r; Missing => Left "rLatBadInner" }
    let latBadRg = MkJoinRegion (headingOf 1) unbounded [rLatBadInner] [] [] [] [] [] AllRows BagRows
        latBadFence = MkFence LateralOffsetZero (MkPlanName 202) (RegionBody latBadRg Refl) [(occOf 1, spell (FenceColumn 0))]
        latBadRel = MkRegionRel (FencedRel (sigOf latBadFence) FZ) (headingOf 1) latBadFence.exposes
                      (MkNonEmpty (MkAccess FencedScan (single FZ) NeedsEquality oneN [] NoPin) [])
    ePinLatBad <- case selectPlan {q = chainQuery}
                         (mkProb (MkJoinRegion (headingOf 0) unbounded [parentRowsRel 0, latBadRel]
                                    [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)] [] [] [] [] AllRows BagRows)
                                 Refl (Lin :< latBadFence)) oneSql RowsMayRepeat of
                    Left _ => Left "selectPlan pinned lateral with bad inner"
                    Right e => Right e
    let badInnerLat = unpinnedJudgeBlocks ePinLatBad
    if not (any (\b => b.block == JudgeLateralSubquery 202) badInnerLat)
      then Left "expected unpinned inner table inside LATERAL fence JudgeLateralSubquery 202 to be refused"
      else Right ()
    -- 5. Closed LIMIT 1 SharedTest: unpinned unbounded body REFUSED, constant-bounded body ACCEPTED
    eUnpBody <- case selectPlan {q = chainQuery}
                       (mkProb (MkJoinRegion (headingOf 0) unbounded [rNoPin] [] [] [] [] [] AllRows BagRows) Refl Lin)
                       oneSql RowsMayRepeat of
                  Left _ => Left "selectPlan unp shared"
                  Right e => Right e
    eConstBody <- case selectPlan {q = chainQuery}
                         (mkProb (MkJoinRegion (headingOf 0) (\_, _ => atMost 1) [rConst] [] [] [] [] [] AllRows BagRows) Refl Lin)
                         oneSql RowsMayRepeat of
                    Left _ => Left "selectPlan const shared"
                    Right e => Right e
    let (eUnpEx ** shUnp) = forExistence eUnpBody
        (eConstEx ** shConst) = forExistence eConstBody
        rowBase : PlanNode {r = R0} TestPlan (headingOf 0) = OneRow (MkConstRow oneSql [] [] AllRows DirectPin)
        stmtUnpLim1 = MkPlanEntry rowBase [MkShared (MkPlanName 203) (MkPlanName 204) eUnpEx shUnp]
        stmtConstLim1 = MkPlanEntry rowBase [MkShared (MkPlanName 205) (MkPlanName 206) eConstEx shConst]
    if not (any (\b => b.block == JudgeSharedTestCte 203) (unpinnedJudgeBlocks stmtUnpLim1))
      then Left "expected unpinned closed LIMIT 1 SharedTest JudgeSharedTestCte 203 to be refused"
      else Right ()
    if not (isNil (unpinnedJudgeBlocks stmtConstLim1))
      then Left "expected constant-bounded closed LIMIT 1 SharedTest JudgeSharedTestCte 205 to pass"
      else Right ()
    -- 6. Cross join with a pinned block (parentRowsRel x unpinned table) -> REFUSED with exact block, table, and reason
    rCrossUnp <- case relWithPin {fv = 0} {n = 2} 1 noRels oneN NoPin of { Found r => Right r; Missing => Left "rCrossUnp" }
    q1 <- case qn 1 of { Found q => Right q; Missing => Left "qn 1" }
    q0 <- case qn 0 of { Found q => Right q; Missing => Left "qn 0" }
    eCross <- case selectPlan {q = chainQuery}
                     (mkProb (MkJoinRegion (headingOf 0) unbounded [parentRowsRel 0, rCrossUnp]
                                [CrossEdge (MkSide FZ noRels) (MkSide (FS FZ) noRels)] [] [] [] [] AllRows BagRows)
                             Refl Lin) oneSql RowsMayRepeat of
                Left _ => Left "selectPlan cross"
                Right e => Right e
    let repCross = judgePinReport eCross
    if not (any (\b => b.block == JudgeTopBlock && b.relation == q1 && b.reason == UnpinnedScan) repCross.actualUnpinned)
       || not (any (\p => fst p == q1 && snd p == UnpinnedScan) repCross.structuralUnpinned)
      then Left "expected cross join of pinned block and unpinned table to flag JudgeTopBlock on rel 1 (UnpinnedScan)"
      else Right ()
    -- 7. Antijoin against delta (unpinned outer T ▷ pinned inner delta) -> REFUSED with exact block, table, and reason
    rAntiOuter <- case relWithPin {fv = 0} {n = 2} 0 noRels oneN NoPin of { Found r => Right r; Missing => Left "rAntiOuter" }
    eAnti <- case selectPlan {q = chainQuery}
                    (mkProb (MkJoinRegion {fv = 0} {n = 2} (headingOf 0) unbounded [rAntiOuter, parentRowsRel 1]
                               [AntiEdge (MkSide FZ noRels) (MkSide (FS FZ) noRels) (MkPredRef 0 (equiSpell 0 1))
                                 (HasEquiKeys (MkEquiPair (colOf {n = 2} FZ) (colOf {n = 2} (FS FZ)) (union (single {n = 2} FZ) (single {n = 2} (FS FZ))) ::: []))]
                               [] [] [] [] AllRows BagRows) Refl Lin) oneSql RowsMayRepeat of
               Left _ => Left "selectPlan anti"
               Right e => Right e
    let repAnti = judgePinReport eAnti
    if not (any (\b => b.block == JudgeTopBlock && b.relation == q0 && b.reason == UnpinnedScan) repAnti.actualUnpinned)
       || not (any (\p => fst p == q0 && snd p == UnpinnedScan) repAnti.structuralUnpinned)
      then Left "expected antijoin of unpinned table against pinned delta to flag JudgeTopBlock on rel 0 (UnpinnedScan)"
      else Right ()
    -- 8. Constant-keyed chain (`PinConst -> PinConst`) beside delta (`PinDyn`): accepted with 0 unpinned blocks!
    rCfgConst <- case relWithPin {fv = 0} {n = 3} 0 noRels (atMost 1) NoPin of { Found r => Right r; Missing => Left "rCfgConst" }
    rTierFromCfg <- case relWithPin {fv = 0} {n = 3} 1 (single (FS FZ)) (atMost 1) NoPin of { Found r => Right r; Missing => Left "rTierFromCfg" }
    let eCfgTier : Edge {r = R0} 3 = InnerEdge (MkSide (FS FZ) noRels) (MkSide (FS (FS FZ)) noRels) (MkPredRef 0 (equiSpell 0 1))
                                       (HasEquiKeys (MkEquiPair (colOf {n = 3} (FS FZ)) (colOf {n = 3} (FS (FS FZ))) (union (single {n = 3} (FS FZ)) (single {n = 3} (FS (FS FZ)))) ::: []))
        eEvTier : Edge {r = R0} 3 = InnerEdge (MkSide FZ noRels) (MkSide (FS (FS FZ)) noRels) (MkPredRef 1 (equiSpell 2 1)) NoEquiKeys
    eConstChain <- case selectPlan {q = chainQuery}
                          (mkProb (MkJoinRegion {fv = 0} {n = 3} (headingOf 0) unbounded [parentRowsRel 2, rCfgConst, rTierFromCfg]
                                     [eCfgTier, eEvTier] [] [] [] [] AllRows BagRows) Refl Lin) oneSql RowsMayRepeat of
                     Left _ => Left "selectPlan const chain"
                     Right e => Right e
    let repConstChain = judgePinReport eConstChain
    if not (isNil repConstChain.actualUnpinned) || not (isNil repConstChain.structuralUnpinned)
      then Left "expected constant-keyed chain beside batch delta to pass with 0 unpinned blocks"
      else Right ()
    -- 9. Constant-keyed provider to LATERAL fence (`PinConst` provHere):
    --    (a) key-bounded inner (`atMost 1`, ProviderPin) -> ACCEPTED (`PinConst`);
    --    (b) unbounded inner (`oneN`, ProviderPin) -> REFUSED (`JudgeLateralSubquery 207`).
    rProvConst <- case relWithPin {fv = 1} {n = 2} 0 noRels (atMost 1) NoPin of { Found r => Right r; Missing => Left "rProvConst" }
    eConstLatOk <- case selectPlan {q = chainQuery}
                          (mkProb (MkJoinRegion (headingOf 0) unbounded [rProvConst, latRel]
                                     [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)] [] [] [] [] AllRows BagRows)
                                  Refl (Lin :< latFence)) oneSql RowsMayRepeat of
                     Left _ => Left "selectPlan const-provider bounded lateral"
                     Right e => Right e
    if not (isNil (unpinnedJudgeBlocks eConstLatOk))
      then Left "expected PinConst provider driving atMost-1 LATERAL fence to pass with 0 unpinned blocks"
      else Right ()
    rLatUnboundedProv <- case relWithPin {fv = 0} {n = 1} 1 noRels oneN ProviderPin of { Found r => Right r; Missing => Left "rLatUnboundedProv" }
    let latUnbRg = MkJoinRegion (headingOf 1) unbounded [rLatUnboundedProv] [] [] [] [] [] AllRows BagRows
        latUnbFence = MkFence LateralOffsetZero (MkPlanName 207) (RegionBody latUnbRg Refl) [(occOf 1, spell (FenceColumn 0))]
        latUnbRel = MkRegionRel (FencedRel (sigOf latUnbFence) FZ) (headingOf 1) latUnbFence.exposes
                      (MkNonEmpty (MkAccess FencedScan (single FZ) NeedsEquality oneN [] NoPin) [])
    eConstLatBad <- case selectPlan {q = chainQuery}
                           (mkProb (MkJoinRegion (headingOf 0) unbounded [rProvConst, latUnbRel]
                                      [LateralEdge JoinInner (MkSide FZ noRels) (MkSide (FS FZ) noRels)] [] [] [] [] AllRows BagRows)
                                   Refl (Lin :< latUnbFence)) oneSql RowsMayRepeat of
                      Left _ => Left "selectPlan const-provider unbounded lateral"
                      Right e => Right e
    if not (any (\b => b.block == JudgeLateralSubquery 207) (unpinnedJudgeBlocks eConstLatBad))
      then Left "expected PinConst provider driving unbounded LATERAL fence JudgeLateralSubquery 207 to be refused"
      else Right ()
    -- 10. `ConstProbe.ByImport` arm of `checkConstProbes`:
    --     unbounded `NoPin` import probe refused; `atMost 1` constant-keyed and `DirectPin` import probes accepted.
    let impQ = MkQualName (MkSchemaName "Pub") (userNameLit "Cfg")
        impV = tableOf 50
        impIdx = tableOf 51
        impPred : PredRef R0 = MkPredRef 0 (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))
        pImpUnp : ConstProbe {r = R0} TestPlan = ByImport (MkImportProbe ProbeHolds (occOf 50) impQ impV (KeyedImport impIdx) impPred oneN NoPin Barriered)
        pImpConst : ConstProbe {r = R0} TestPlan = ByImport (MkImportProbe ProbeHolds (occOf 51) impQ impV (KeyedImport impIdx) impPred (atMost 1) NoPin Barriered)
        pImpDyn : ConstProbe {r = R0} TestPlan = ByImport (MkImportProbe ProbeHolds (occOf 52) impQ impV (KeyedImport impIdx) impPred oneN DirectPin Barriered)
        repImpUnp = judgePinReport (MkPlanEntry {h = headingOf 0} (OneRow (MkConstRow oneSql [] [pImpUnp] AllRows DirectPin)) [])
        repImpConst = judgePinReport (MkPlanEntry {h = headingOf 0} (OneRow (MkConstRow oneSql [] [pImpConst] AllRows DirectPin)) [])
        repImpDyn = judgePinReport (MkPlanEntry {h = headingOf 0} (OneRow (MkConstRow oneSql [] [pImpDyn] AllRows DirectPin)) [])
    if not (any (\b => b.relation == impQ && b.reason == UnpinnedScan) repImpUnp.actualUnpinned)
       || not (any (\p => fst p == impQ && snd p == UnpinnedScan) repImpUnp.structuralUnpinned)
      then Left "expected unpinned ConstProbe.ByImport to be flagged in both actualUnpinned and structuralUnpinned"
      else Right ()
    if not (isNil repImpConst.actualUnpinned)
      then Left "expected constant-bounded KeyedImport ConstProbe to pass with 0 unpinned blocks"
      else Right ()
    if not (isNil repImpDyn.actualUnpinned)
      then Left "expected DirectPin KeyedImport ConstProbe to pass with 0 unpinned blocks"
      else Right ()
    -- 11. Item 2: composite access with `needs = {PinConst}` AND own `DirectPin` must resolve to `PinDyn`
    --     (whereas `needs = {PinConst}` with `NoPin` and unbounded visits resolves to `PinUnpinned`).
    rCompPin <- case relWithPin {fv = 0} {n = 2} 1 (single FZ) oneN DirectPin of { Found r => Right r; Missing => Left "rCompPin" }
    rCompUnp <- case relWithPin {fv = 0} {n = 2} 1 (single FZ) oneN NoPin of { Found r => Right r; Missing => Left "rCompUnp" }
    let constLvl : Fin 2 -> PinLevel = \j => case j of { FZ => PinConst; FS _ => PinUnpinned }
        lvlCompPin = accessPinLevel topPinEnv constLvl rCompPin.source (neHead rCompPin.accesses)
        lvlCompUnp = accessPinLevel topPinEnv constLvl rCompUnp.source (neHead rCompUnp.accesses)
    if lvlCompPin /= PinDyn
      then Left "Item 2: access with needs={PinConst} and own DirectPin must resolve to PinDyn"
      else Right ()
    if lvlCompUnp /= PinUnpinned
      then Left "Item 2: unbounded access with needs={PinConst} and own NoPin must resolve to PinUnpinned"
      else Right ()
    -- 12. Item 3: lateral body under a `PinConst` outer row (`withOuterRow 0 PinConst topPinEnv`) with two accesses on
    --     the same table (unbounded `OuterPin [0]` vs `DirectPin`): under `PinSeeding (withOuterRow 0 PinConst topPinEnv)`,
    --     `partitionFences` keeps ONLY the `DirectPin` access so planner and checker share the exact same `PinEnv`
    --     and produce 0 unpinned blocks (whereas under `PinDyn` outer row, `OuterPin [0]` is pinned).
    rOuterAcc <- case relWithPin {fv = 0} {n = 1} 0 noRels oneN (OuterPin [0]) of { Found r => Right r; Missing => Left "rOuterAcc" }
    let envConstOuter = withOuterRow 0 PinConst topPinEnv
        outerA = neHead rOuterAcc.accesses
        dynA = { pin := DirectPin } outerA
        twoAccRel : RegionRel {r = R0} TestPlan 0 1 =
          MkRegionRel rOuterAcc.source rOuterAcc.heading rOuterAcc.columns (MkNonEmpty outerA [dynA])
    case partitionFences (PinSeeding envConstOuter) (MkPlanName 300) (MkJoinRegion (headingOf 0) unbounded [twoAccRel] [] [] [] [] [] AllRows BagRows) Lin of
      FenceRefused _ => Left "Item 3: partitionFences under PinConst outer row unexpectedly refused"
      Fenced prob kind _ => case selectPlan {q = chainQuery} prob oneSql (replace {p = RowsDistinct {r = R0} chainQuery} (sym kind) RowsMayRepeat) of
        Left _ => Left "Item 3: selectPlan under PinConst outer row failed"
        Right eOuter =>
          let repOuter = checkPlanEntryIn envConstOuter [] JudgeTopBlock eOuter in
          if not (isNil repOuter.actualUnpinned) || not (isNil repOuter.structuralUnpinned)
            then Left "Item 3: lateral body under PinConst outer row picked unpinned OuterPin [0] instead of DirectPin"
            else Right ()
    -- 13. Item 7 (range-only join): `needs = {PinDyn}` with `NeedsRangeOnly` and `NoPin` unbounded stays `PinUnpinned`,
    --     whereas `NeedsRangeOnly` combined with own `DirectPin` equality resolves to `PinDyn`.
    let dynLvl : Fin 2 -> PinLevel = \j => case j of { FZ => PinDyn; FS _ => PinUnpinned }
        rngOnlyUnp : Access {r = R0} TestPlan 2 rCompUnp.source = { needsKind := NeedsRangeOnly } (neHead rCompUnp.accesses)
        rngOnlyPin : Access {r = R0} TestPlan 2 rCompPin.source = { needsKind := NeedsRangeOnly } (neHead rCompPin.accesses)
    if accessPinLevel topPinEnv dynLvl rCompUnp.source rngOnlyUnp /= PinUnpinned
      then Left "Item 7: NeedsRangeOnly access with NoPin and unbounded visits must resolve to PinUnpinned"
      else Right ()
    if accessPinLevel topPinEnv dynLvl rCompPin.source rngOnlyPin /= PinDyn
      then Left "Item 7: NeedsRangeOnly access with own DirectPin equality must resolve to PinDyn"
      else Right ()

  runChecks : IO ()
  runChecks = do
    case importBarrierChecks of
      Left why => do putStrLn ("import barrier checks: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right () => putStrLn "import barrier checks (4-way barrierless, validatePlan, mixed, chained, antijoin): OK"
    case seekPinChecks of
      Left why => do putStrLn ("unified seek-pin checks: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right () => putStrLn "unified seek-pin checks (seed, lateral, LIMIT 1, cross, antijoin): OK"
    case unionOrderedGroupedArmChecks of
      Left why => do putStrLn ("FacetUnion ordered grouped arms: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right () => putStrLn "FacetUnion ordered grouped arms (unlimited vs limited/paged): OK"
    case underParentsBelowTopChecks of
      Left why => do putStrLn ("UnderParents below top: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right () => putStrLn "UnderParents below top (unions, fences, groupings): OK"
    case printedBareCount of
      Left why => do putStrLn ("bare count over empty inner heading: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right text => putStrLn ("bare count over empty inner heading:\n" ++ text)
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
        -- the test reads no column of its fence, so the fence names none (Sql.Narrow)
        if not (andB (k == 1) (isInfixOf "WHERE NOT EXISTS (SELECT 1 FROM LATERAL (SELECT 1 FROM q__0.g__7 AS g__7 JOIN q__0.g__8 AS g__8 ON g__7.c__0 = g__8.c__0 WHERE g__4.c__0 = g__7.c__0 OFFSET 0) AS q__100)" text))
          then do putStrLn "FAIL: the antijoin's inner side is not its one tested fence"
                  exitWith (ExitFailure 1)
          else pure ()
    if ungroundedRefused then putStrLn "an ungrounded fence: refused FenceUngrounded [7, 8]"
      else do putStrLn "an ungrounded fence: FAIL, not refused FenceUngrounded [7, 8]"
              exitWith (ExitFailure 1)
    case printedUngroundedPair of
      Left why => do putStrLn ("wide region with mutually-seeking pair and outgoing antijoin: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right (k, text) => do
        putStrLn ("wide region with mutually-seeking pair and outgoing antijoin: " ++ show k ++ " fences")
        putStrLn text
    case printedBoundedUngrounded of
      Left why => do putStrLn ("wide key-bound region with mutually-seeking pair: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right (k, text) => do
        putStrLn ("wide key-bound region with mutually-seeking pair: " ++ show k ++ " fences")
        putStrLn text
    case printedWideAntijoin of
      Left why => do putStrLn ("wide antijoin inner side (>8 rels, no inner seed): FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right (k, text) => do
        putStrLn ("wide antijoin inner side (>8 rels, no inner seed): " ++ show k ++ " fences")
        putStrLn text
    case printedNestedWideAntijoin of
      Left why => do putStrLn ("nested antijoin inside >8-rel enclosing antijoin: FAIL " ++ why)
                     exitWith (ExitFailure 1)
      Right (k, text) => do
        putStrLn ("nested antijoin inside >8-rel enclosing antijoin: " ++ show k ++ " fences")
        putStrLn text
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
innerBounds = MkBounding (InnerEdge (MkSide 0 noRels) (MkSide 1 noRels) (MkPredRef 0 (Condition (MkSpell [] (\_, _ => Done (ELit (LitBool True)))))) NoEquiKeys) %search

-- bug B23 (control impliedDrops): a pin of a keyed aggregation's region dropped on sight, without the proof that the
-- test's own binding of a group key implies it, so its aggregation could read groups the test never binds (KeyedGroups);
-- a pin is dropped only with the proof that `implied` holds of it.
failing "Mismatch between: True and False"
  droppedOnSight : PinSplit {r = R0} {out = []} (\_ => False) [EParam "pin" TyBool]
  droppedOnSight = DropsPin (EParam "pin" TyBool) Refl NoPins

impliedDrops : PinSplit {r = R0} {out = []} (\_ => True) [EParam "pin" TyBool]
impliedDrops = DropsPin (EParam "pin" TyBool) Refl NoPins

-- Right-nested DJoin chain of depth d: Opt.Passes.costOf evaluates its right side once per node (linear in d, never 2^d).
rightNestedSemi : (depth : Nat) -> {cenv : List (Heading EmptyRoster)} -> Rel {r = EmptyRoster} [] cenv (MkHeading [] Refl)
rightNestedSemi Z = mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil SetHead
rightNestedSemi (S k) =
  let leaf = mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil SetHead in
  mkDJoin DSemi leaf (rightNestedSemi k) SemiOut

rightNestedCostOk : Bool
rightNestedCostOk =
  let q = rightNestedSemi {cenv = []} 30 in
  measureOf Simplify q == 122 && measureOf Existence q == 30

LatHEmpty : Heading EmptyRoster
LatHEmpty = MkHeading [] Refl

LatHParent : Heading EmptyRoster
LatHParent = MkHeading [MkAttribute (Positional 0 0) TyInt8] Refl

LatHLat : Heading EmptyRoster
LatHLat = MkHeading [MkAttribute (Positional 1 0) TyInt8, MkAttribute (Positional 1 1) TyInt8] Refl

LatHOut : Heading EmptyRoster
LatHOut = MkHeading [MkAttribute (Positional 2 0) TyInt8] Refl

latCParent : ColIx {r = EmptyRoster} LatHParent TyInt8
latCParent = MkColIx 0 TyInt8 Refl

latCLat0 : ColIx {r = EmptyRoster} LatHLat TyInt8
latCLat0 = MkColIx 0 TyInt8 Refl

latCLat1 : ColIx {r = EmptyRoster} LatHLat TyInt8
latCLat1 = MkColIx 1 TyInt8 Refl

latCOut0 : ColIx {r = EmptyRoster} LatHOut TyInt8
latCOut0 = MkColIx 0 TyInt8 Refl

latParentLeft : Rel {r = EmptyRoster} [] [] LatHParent
latParentLeft = mkJoin LatHParent (AtomsSnoc AtomsNil (AtomRows RowsOfParent LatHParent)) [] (identityProj LatHParent) BagHead

latEqSel : List (Expr {r = EmptyRoster} [LatHLat, LatHEmpty, LatHParent] TyBool)
latEqSel = case compareMet CmpEq (MkAnyExpr TyInt8 (ECol (MkRowIx 0 Refl) latCLat0))
                                 (MkAnyExpr TyInt8 (ECol (MkRowIx 2 Refl) latCParent)) of
             Found e => [e]
             Missing => []

latArm1 : Rel {r = EmptyRoster} [] [LatHEmpty, LatHParent] LatHLat
latArm1 = mkJoin LatHLat (AtomsSnoc AtomsNil (AtomRows (RowsOfParam "T") LatHLat)) latEqSel
                 (ProjCons (ECol (MkRowIx 0 Refl) latCLat0) (ProjCons (ECol (MkRowIx 0 Refl) latCLat1) ProjNil)) SetHead

latArm2 : Rel {r = EmptyRoster} [] [LatHEmpty, LatHParent] LatHLat
latArm2 = mkJoin LatHLat (AtomsSnoc AtomsNil (AtomRows (RowsOfParam "T") LatHLat)) latEqSel
                 (ProjCons (ECol (MkRowIx 0 Refl) latCLat0) (ProjCons (ELit TyInt8 (LitInteger 7)) ProjNil)) SetHead

latStep : Rel {r = EmptyRoster} [] [LatHParent] LatHLat
latStep = mkDJoin DInner (mkJoin LatHEmpty AtomsNil [] ProjNil BagHead) (mkFacetUnion latArm1 latArm2 [])
                  (InnerOut LatHLat (ProjCons (ECol (MkRowIx 0 Refl) latCLat0) (ProjCons (ECol (MkRowIx 0 Refl) latCLat1) ProjNil)))

-- Projects col 1 of LatHLat while col 0 is fixed to parent.c0 in every arm: SetHead is injective -> LiftsTo.
latOuterGood : Rel {r = EmptyRoster} [] [LatHParent] LatHOut
latOuterGood = mkLet latStep (mkJoin LatHOut (AtomsSnoc AtomsNil (AtomLet LatHLat (MkLetIx 0 Refl))) []
                                     (ProjCons (ECol (MkRowIx 0 Refl) latCLat1) ProjNil) SetHead)

-- Projects only col 0 while col 1 varies across arms: SetHead may deduplicate -> NoLift.
latOuterBad : Rel {r = EmptyRoster} [] [LatHParent] LatHOut
latOuterBad = mkLet latStep (mkJoin LatHOut (AtomsSnoc AtomsNil (AtomLet LatHLat (MkLetIx 0 Refl))) []
                                    (ProjCons (ECol (MkRowIx 0 Refl) latCLat0) ProjNil) SetHead)

latOutProj : Proj {r = EmptyRoster} [LatHOut, LatHParent] (attributes LatHOut)
latOutProj = ProjCons (ECol (MkRowIx 0 Refl) latCOut0) ProjNil

isLifted : Rel {r = EmptyRoster} [] [] LatHParent -> Rel {r = EmptyRoster} [] [LatHParent] LatHOut
        -> Proj {r = EmptyRoster} [LatHOut, LatHParent] (attributes LatHOut) -> Bool
isLifted left right p = case lateralLift left right LatHOut p of
  LiftsTo _ _ _ _ => True
  NoLift => False
  LiftBroken _ => False

-- Opt.Decorrelate.lateralLift lifts `Let (DJoin DInner base (FacetUnion ...)) (Join ... AtomLet 0 ... SetHead)` under
-- `AtomRows RowsOfParent` iff every unprojected column of the binding is fixed to an outer expression across every arm.
lateralLiftDInnerOk : Bool
lateralLiftDInnerOk =
  isLifted latParentLeft latOuterGood latOutProj && not (isLifted latParentLeft latOuterBad latOutProj)

main : IO ()
main = do
  if rightNestedCostOk
    then putStrLn "right-nested DJoin costOf (depth 30): OK"
    else do putStrLn "FAIL: right-nested DJoin costOf mismatch"
            exitWith (ExitFailure 1)
  if lateralLiftDInnerOk
    then putStrLn "lateralLift DJoin DInner SetHead soundness: OK"
    else do putStrLn "FAIL: lateralLift DJoin DInner mismatch"
            exitWith (ExitFailure 1)
  pg <- assumePg19
  case fixtureOf pg of
    Left why => do putStrLn ("FAIL: " ++ why)
                   exitWith (ExitFailure 1)
    Right fx => runChecks fx
