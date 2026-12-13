||| Projection: one plan entry printed twice, as its SQL statement and as its complete pg_plan_advice, from the same
||| walk of the same join plans, so the two never disagree about aliases, plan names or inner sides.
|||
||| The SQL states what the statement computes: every relation by its statement-unique alias; inner joins as JOIN ...
||| ON; semijoins and antijoins as EXISTS and NOT EXISTS (PostgreSQL pulls them up into the same join problem);
||| a materialized fence as `WITH q_k AS MATERIALIZED`, a lateral one as `LATERAL (... OFFSET 0) AS q_k`. The advice
||| states every decision of the plan (PG 19 contrib/pg_plan_advice, pgpa_parser.y): JOIN_ORDER per join problem of two
||| or more relations, outer-deep with each bushy inner side parenthesized; a join method item per inner side; a scan
||| item per table scan; SEMIJOIN_UNIQUE or SEMIJOIN_NON_UNIQUE per semijoin, naming its made-unique (nullable) side;
||| NO_GATHER per relation. Targets carry `@q_k` inside fence k and nothing at the outermost problem.
module Grizzle.Plan.Project

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Physical

%default total

||| What can be missing when a plan is printed: each an internal compiler error, the region builder having handed the
||| planner a region whose ordinals and fences are its own.
public export
data ProjectionFault
  = FenceNotPlanned Nat
  | PredicateNotWritten Nat
  | RelationNotInRegion Nat
  | AccessNotPlanned Nat
  | ColumnNotExposed Bits32
  | NoOutputColumns

public export
data Projection = Projected SelectStmt Advice | ProjectionFailed ProjectionFault

-- ---------------------------------------------------------------------------------------------------------------
-- A small result monad over faults.

Out : Type -> Type
Out a = Either ProjectionFault a

traverseOut : (a -> Out b) -> List a -> Out (List b)
traverseOut _ [] = Right []
traverseOut f (x :: xs) = case f x of
  Left why => Left why
  Right y => case traverseOut f xs of
    Left why => Left why
    Right ys => Right (y :: ys)

andThen : Out a -> (a -> Out b) -> Out b
andThen (Left why) _ = Left why
andThen (Right x) f = f x

snoc1 : List1 a -> a -> List1 a
snoc1 (x ::: xs) y = x ::: (xs ++ [y])

append1 : List1 a -> List1 a -> List1 a
append1 (x ::: xs) (y ::: ys) = x ::: (xs ++ (y :: ys))

-- ---------------------------------------------------------------------------------------------------------------
-- Names.

fenceIdent : Bits32 -> SqlIdent
fenceIdent n = spell (SubplanName n)

aliasIdent : Bits32 -> SqlIdent
aliasIdent o = spell (Alias o)

||| The fence plan behind fence index k.
fenceAt : List FencePlan -> Nat -> Out FencePlan
fenceAt fps k = case indexList k fps of
  Found fp => Right fp
  Missing => Left (FenceNotPlanned k)

columnsAt : JoinRegion -> Nat -> List (Bits32, SqlIdent)
columnsAt r k = case indexList k r.rels of
  Found rr => rr.columns
  Missing => []

relAt : JoinRegion -> Nat -> Out RegionRel
relAt r k = case indexList k r.rels of
  Found rr => Right rr
  Missing => Left (RelationNotInRegion k)

||| The alias a region relation is read under: its occurrence's, or its fence's plan name.
relAlias : List FencePlan -> RegionRel -> Out SqlIdent
relAlias fps rr = case rr.source of
  TableRel o _ _ => Right (aliasIdent o)
  ParamArrays o _ => Right (aliasIdent o)
  DeltaRows o _ => Right (aliasIdent o)
  FencedRel k => map (\fp => fenceIdent fp.fence.name) (fenceAt fps k)

positionOf : (Bits32, SqlIdent) -> List (Bits32, SqlIdent) -> Lookup Nat
positionOf c = go 0
  where
    go : Nat -> List (Bits32, SqlIdent) -> Lookup Nat
    go _ [] = Missing
    go k (x :: xs) = if andB (fst x == fst c) (snd x == snd c) then Found k else go (S k) xs

||| A column as the region reads it: `g_o.col` on its own occurrence, `q_k.c_n` through the fence exposing it, n its
||| position in the fence's own exposes list (the one list its select list is printed from).
colExpr : List FencePlan -> JoinRegion -> ColRef -> Out (SqlExpr NotNull)
colExpr fps r c =
  case relAt r c.rel of
    Left why => Left why
    Right rr => case rr.source of
      FencedRel k => case fenceAt fps k of
        Left why => Left why
        Right fp => case positionOf (c.occurrence, c.col) fp.fence.exposes of
          Missing => Left (ColumnNotExposed c.occurrence)
          Found n => Right (ECol (fenceIdent fp.fence.name) (spell (FenceColumn (fromInteger (natToInteger n)))))
      TableRel o _ _ => own o rr
      ParamArrays o _ => own o rr
      DeltaRows o _ => own o rr
  where
    own : Bits32 -> RegionRel -> Out (SqlExpr NotNull)
    own o rr = if andB (o == c.occurrence) (isFound (positionOf (c.occurrence, c.col) rr.columns))
                 then Right (ECol (aliasIdent o) c.col)
                 else Left (ColumnNotExposed c.occurrence)

-- ---------------------------------------------------------------------------------------------------------------
-- SQL.

trueExpr : SqlExpr NotNull
trueExpr = ELit (LitBool True)

conj : List (SqlExpr NotNull) -> SqlExpr NotNull
conj [] = trueExpr
conj (e :: es) = foldl (\acc, x => EBinOp OpAnd acc x) e es

whereOf : List (SqlExpr NotNull) -> WhereClause
whereOf [] = NoWhere
whereOf es = WhereExpr (conj es)

predExpr : RegionSql -> Nat -> Out (SqlExpr NotNull)
predExpr sql k = case indexList k sql.preds of
  Found e => Right e
  Missing => Left (PredicateNotWritten k)

||| `SELECT 1 FROM <item> WHERE <conjuncts>`: the body of an EXISTS.
existsBody : FromItem -> List (SqlExpr NotNull) -> SelectStmt
existsBody item ws =
  MkSelectStmt False []
    (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [item] (whereOf ws) [] NoHaving))
    [] NoLimit NoOffset NoRowLock

mutual
  ||| A fence's sub-select: its exposed columns as c_0, c_1, ..., its relations, its conjuncts, and OFFSET 0 when it
  ||| is lateral.
  fenceSelect : (fuel : Nat) -> List FencePlan -> FencePlan -> Out SelectStmt
  fenceSelect fuel fps fp =
    let r = fp.chosen.region
     in case fromOf fuel fps r fp.sql fp.chosen.plan of
          Left why => Left why
          Right (item, ws) =>
            case traverseOut (exposedItem r) (zip (natsBelow (length fp.fence.exposes)) fp.fence.exposes) of
              Left why => Left why
              Right [] => Left NoOutputColumns
              Right (i :: is) =>
                Right (MkSelectStmt False []
                         (BodySingle (MkSelectCore SelectAll (i ::: is) [item] (whereOf ws) [] NoHaving))
                         [] NoLimit (if isLateral fp.fence.kind then OffsetFence else NoOffset) NoRowLock)
    where
      exposedItem : JoinRegion -> (Nat, (Bits32, SqlIdent)) -> Out SelectItem
      exposedItem r (n, (o, c)) =
        case findFirst (\k => isFound (positionOf (o, c) (columnsAt r k)))
                       (natsBelow (regionWidth r)) of
          Missing => Left (ColumnNotExposed o)
          Found k => map (\e => SelectExpr e (Labelled (spell (FenceColumn (fromInteger (natToInteger n))))))
                         (colExpr fps r (MkColRef k o c))

  ||| The FROM item of a relation.
  relItem : (fuel : Nat) -> List FencePlan -> JoinRegion -> Nat -> Out FromItem
  relItem fuel fps r k =
    case relAt r k of
      Left why => Left why
      Right rr => case rr.source of
        TableRel o _ q => Right (FromTable q (aliasIdent o))
        ParamArrays o arrays => Right (FromFn False SrfUnnest (forget arrays) (aliasIdent o) (map snd rr.columns))
        DeltaRows o v => Right (FromFn False SrfUnnest [EVar v] (aliasIdent o) (map snd rr.columns))
        FencedRel f => case fenceAt fps f of
          Left why => Left why
          Right fp => case fp.fence.kind of
            MaterializedCte => Right (FromCte (fenceIdent fp.fence.name) (fenceIdent fp.fence.name))
            LateralOffsetZero => case fuel of
              Z => Left (FenceNotPlanned f)
              S fuel' => map (\q => FromSubquery True q (fenceIdent fp.fence.name)) (fenceSelect fuel' fps fp)

  ||| The FROM item of a join plan and the conjuncts its WHERE takes: each scanned relation's own predicates and
  ||| each semijoin's EXISTS and antijoin's NOT EXISTS.
  fromOf : (fuel : Nat) -> List FencePlan -> JoinRegion -> RegionSql -> JoinPlan -> Out (FromItem, List (SqlExpr NotNull))
  fromOf fuel fps r sql (Scan k _) =
    case relItem fuel fps r k of
      Left why => Left why
      Right item => map (\ws => (item, ws)) (traverseOut (predExpr sql) (map (.pred) (filter (\l => l.rel == k) r.locals)))
  fromOf fuel fps r sql (Join _ sh ps o i) =
    case (fromOf fuel fps r sql o, fromOf fuel fps r sql i, traverseOut (predExpr sql) ps) of
      (Right (fo, wo), Right (fi, wi), Right pe) =>
        Right (case sh of
                 ShapeInner => (FromJoin (InnerJoin (conj pe)) fo fi, wo ++ wi)
                 ShapeAnti => (fo, wo ++ [ENotExists (existsBody fi (wi ++ pe))])
                 ShapeSemi => (fo, wo ++ [EExists (existsBody fi (wi ++ pe))])
                 ShapeSemiUniqueInner => (fo, wo ++ [EExists (existsBody fi (wi ++ pe))])
                 ShapeSemiUniqueOuter => (fi, wi ++ [EExists (existsBody fo (wo ++ pe))]))
      (Left why, _, _) => Left why
      (_, Left why, _) => Left why
      (_, _, Left why) => Left why

||| One problem's statement: its materialized fences as CTEs, its top region's FROM and WHERE (with the constant
||| predicates), its output columns and its wanted order (always written: the order is the statement's contract, a sort
||| the plan avoids is still stated), and OFFSET 0 when it is an arm of a split semijoin.
problemStatement : ProblemPlan h -> OffsetClause -> Out SelectStmt
problemStatement pp offset =
  let fps = pp.fences
      top = pp.top
      sql = pp.sql
      fuel = S (length fps)
   in case ( traverseOut (cteOf fuel fps) (filter isMaterialized fps)
           , map (withConstants (constantsOf top.region sql)) (fromOf fuel fps top.region sql top.plan)
           , traverseOut (\k => map (\x => MkOrderItem x k.dir) (colExpr fps top.region k.column)) top.region.want ) of
        (Right ctes, Right (item, ws), Right order) =>
          case map (\lc => SelectExpr (snd lc) (Labelled (fst lc))) sql.select of
            [] => Left NoOutputColumns
            (i :: is) => Right (MkSelectStmt False ctes
                           (BodySingle (MkSelectCore SelectAll (i ::: is) [item] (whereOf ws) [] NoHaving))
                           order (limitOf top.region.limit) offset NoRowLock)
        (Left why, _, _) => Left why
        (_, Left why, _) => Left why
        (_, _, Left why) => Left why
  where
    limitOf : RowLimit -> LimitClause
    limitOf AllRows = NoLimit
    limitOf (FirstRows e) = LimitExpr e

    isMaterialized : FencePlan -> Bool
    isMaterialized fp = not (isLateral fp.fence.kind)

    withConstants : List (SqlExpr NotNull) -> (FromItem, List (SqlExpr NotNull)) -> (FromItem, List (SqlExpr NotNull))
    withConstants cs (item, ws) = (item, ws ++ cs)

    constantsOf : JoinRegion -> RegionSql -> List (SqlExpr NotNull)
    constantsOf r q = concatMap (\k => case indexList k q.preds of
                                         Found x => [x]
                                         Missing => []) r.constants

    cteOf : Nat -> List FencePlan -> FencePlan -> Out Cte
    cteOf fuel fps fp = map (\q => MkCte (fenceIdent fp.fence.name) [] CteMaterialized (BodySelect q)) (fenceSelect fuel fps fp)

||| One arm of a split semijoin: `SELECT q_k.l1 AS l1, ... FROM (arm OFFSET 0) AS q_k`, so the arm is planned under its
||| own plan name q_k (planner.c choose_plan_name keeps a unique subquery alias).
armCore : (Bits32, ProblemPlan h) -> Out SelectCore
armCore (nm, pp) =
  case problemStatement pp OffsetFence of
    Left why => Left why
    Right q => case map (\lc => SelectExpr (ECol (fenceIdent nm) (fst lc)) (Labelled (fst lc))) pp.sql.select of
      [] => Left NoOutputColumns
      (i :: is) => Right (MkSelectCore SelectAll (i ::: is) [FromSubquery False q (fenceIdent nm)] NoWhere [] NoHaving)

||| The statement: its one problem's, or the UNION ALL of its arms ordered by the wanted output labels.
statementOf : OffsetClause -> PlanEntry h -> Out SelectStmt
statementOf offset e = case e.node of
  OneProblem pp => problemStatement pp offset
  UnionAllArms ((a0) ::: as) order _ =>
    case (armCore a0, traverseOut armCore as) of
      (Right c0, Right cs) => case cs of
        [] => Right (MkSelectStmt False [] (BodySingle c0) (orderItems order) NoLimit offset NoRowLock)
        (c1 :: cs') => Right (MkSelectStmt False [] (BodyUnionAll c0 (c1 ::: cs')) (orderItems order) NoLimit offset NoRowLock)
      (Left why, _) => Left why
      (_, Left why) => Left why
  where
    orderItems : List (SqlIdent, SortDir) -> List OrderItem
    orderItems = map (\ld => MkOrderItem (EUnqualCol (fst ld)) (snd ld))

-- ---------------------------------------------------------------------------------------------------------------
-- Advice.

targetOf : List FencePlan -> PlanOf -> JoinRegion -> Nat -> Out AdviceTarget
targetOf fps po r k = case relAt r k of
  Left why => Left why
  Right rr => map (\a => MkAdviceTarget a po) (relAlias fps rr)

methodTag : JoinMethod -> JoinMethodTag
methodTag HashJoin = HashJoinTag
methodTag NestedLoopPlain = NestedLoopPlainTag
methodTag NestedLoopMaterialize = NestedLoopMaterializeTag
methodTag NestedLoopMemoize = NestedLoopMemoizeTag
methodTag MergeJoinPlain = MergeJoinPlainTag
methodTag MergeJoinMaterialize = MergeJoinMaterializeTag

||| The targets of a plan's relations, in preorder.
targets1 : (Nat -> Out AdviceTarget) -> JoinPlan -> Out (List1 AdviceTarget)
targets1 tgt (Scan k _) = map (\t => t ::: []) (tgt k)
targets1 tgt (Join _ _ _ o i) = case (targets1 tgt o, targets1 tgt i) of
  (Right a, Right b) => Right (append1 a b)
  (Left why, _) => Left why
  (_, Left why) => Left why

||| A join's side: one relation, or the set of a sub-join's relations.
sideOf : (Nat -> Out AdviceTarget) -> JoinPlan -> Out InnerSide
sideOf tgt (Scan k _) = map InnerRel (tgt k)
sideOf tgt j = map InnerSet (targets1 tgt j)

||| JOIN_ORDER's outer-deep spine: the driving relation, then each inner side in join order, a sub-join
||| parenthesized.
spine : (Nat -> Out AdviceTarget) -> JoinPlan -> Out (List1 JoinOrderItem)
spine tgt (Scan k _) = map (\t => OrderRel t ::: []) (tgt k)
spine tgt (Join _ _ _ o i) =
  case (spine tgt o, innerItem i) of
    (Right s, Right it) => Right (snoc1 s it)
    (Left why, _) => Left why
    (_, Left why) => Left why
  where
    innerItem : JoinPlan -> Out JoinOrderItem
    innerItem (Scan k _) = map OrderRel (tgt k)
    innerItem j = map OrderFixed (spine tgt j)

||| The items each join and scan of a plan states: a method per inner side, the semijoin form, a scan item per table
||| scan, NO_GATHER per relation.
nodeItems : JoinRegion -> (Nat -> Out AdviceTarget) -> JoinPlan -> Out (List AdviceItem)
nodeItems r tgt (Scan k ak) =
  case accessOf r k ak of
    Missing => Left (AccessNotPlanned k)
    Found a => map (\t => scanItem t a.method ++ [NoGatherItem t]) (tgt k)
  where
    scanItem : AdviceTarget -> ScanMethod -> List AdviceItem
    scanItem t (IndexScan _ q _) = [IndexScanItem t q]
    scanItem _ ValuesScan = []
    scanItem _ (FencedScan _) = []
nodeItems r tgt (Join m sh _ o i) =
  andThen (nodeItems r tgt o) (\io =>
  andThen (nodeItems r tgt i) (\ii =>
  andThen (sideOf tgt i) (\si =>
  andThen (sideOf tgt o) (\so =>
    Right (io ++ ii ++ [JoinMethodItem (methodTag m) si] ++ semi si so)))))
  where
    semi : InnerSide -> InnerSide -> List AdviceItem
    semi si so = case sh of
      ShapeSemi => [SemijoinNonUniqueItem si]
      ShapeSemiUniqueInner => [SemijoinUniqueItem si]
      ShapeSemiUniqueOuter => [SemijoinUniqueItem so]
      ShapeInner => []
      ShapeAnti => []

||| One join problem's advice.
problemAdvice : List FencePlan -> PlanOf -> RegionPlan -> Out (List AdviceItem)
problemAdvice fps po rp =
  let tgt = targetOf fps po rp.region
   in case (spine tgt rp.plan, nodeItems rp.region tgt rp.plan) of
        (Right s, Right items) =>
          Right ((if regionWidth rp.region >= 2 then [JoinOrder s] else []) ++ items)
        (Left why, _) => Left why
        (_, Left why) => Left why

||| A plan's advice items, its outermost problem planned under `outer` (Outermost for a statement of its own, the
||| source's plan name when it is an UPDATE's or DELETE's fenced source).
adviceUnder : PlanOf -> PlanEntry h -> Out (List AdviceItem)
adviceUnder outer e =
  case traverseOut problemItems (problemsOf e.node) of
    Right items => Right (concat items)
    Left why => Left why
  where
    problemItems : (ArmName, ProblemPlan h) -> Out (List AdviceItem)
    problemItems (arm, pp) =
      let topPlanOf = case arm of
                        NoArm => outer
                        ArmNamed nm => Subplan (fenceIdent nm)
       in case ( traverseOut (\fp => problemAdvice pp.fences (Subplan (fenceIdent fp.fence.name)) fp.chosen) pp.fences
               , problemAdvice pp.fences topPlanOf pp.top ) of
            (Right fs, Right t) => Right (concat fs ++ t)
            (Left why, _) => Left why
            (_, Left why) => Left why

adviceOf : PlanEntry h -> Out Advice
adviceOf e = map MkAdvice (adviceUnder Outermost e)

||| The statement and its complete advice, printed from one walk of the entry's join plans.
export
projectPlan : PlanEntry h -> Projection
projectPlan e = case (statementOf NoOffset e, adviceOf e) of
  (Right s, Right a) => Projected s a
  (Left why, _) => ProjectionFailed why
  (_, Left why) => ProjectionFailed why

-- ---------------------------------------------------------------------------------------------------------------
-- Data-changing statements.

public export
data DmlProjection = DmlProjected SqlStmt Advice | DmlFailed ProjectionFault

||| The target and fenced source of an UPDATE or DELETE, joined on the key: the WHERE (key equalities, then the
||| lowering's guard) and the outermost problem's advice (the source drives, the target is the plain nested loop's inner
||| side, sought by its key index).
keyedJoin : Bits32 -> Bits32 -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr NotNull) ->
            (DmlWhere, List AdviceItem)
keyedJoin targetOcc sourceName keyIndexIdent key guard =
  let ta = aliasIdent targetOcc
      sa = fenceIdent sourceName
      eqs = map (\ks => EBinOp OpEq (ECol ta (fst ks)) (ECol sa (snd ks))) (forget key)
      tgt = MkAdviceTarget ta Outermost
      src = MkAdviceTarget sa Outermost
   in ( DmlWhereExpr (conj (eqs ++ guard))
      , [ JoinOrder (OrderRel src ::: [OrderRel tgt])
        , JoinMethodItem NestedLoopPlainTag (InnerRel tgt)
        , IndexScanItem tgt keyIndexIdent
        , NoGatherItem src
        , NoGatherItem tgt ] )

||| A data-changing statement fed by a planned query, and its complete advice: an INSERT reads the query directly (its
||| advice the query's); an UPDATE or DELETE reads it as the fenced source `(... OFFSET 0) AS q_<sourceName>`, its
||| advice under that plan name, beside the outermost join of the source and the target.
export
projectDml : DmlShape -> PlanEntry h -> DmlProjection
projectDml (DmlInsert target occ cols conflict returning) e =
  case (statementOf NoOffset e, adviceUnder Outermost e) of
    (Right q, Right items) =>
      DmlProjected (StmtInsert (MkInsertStmt [] target (aliasIdent occ) cols (InsertSelect q) (conflictOf conflict) returning))
                   (MkAdvice items)
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    conflictOf : InsertConflict -> OnConflict
    conflictOf RefuseConflict = NoConflict
    conflictOf (SkipConflict cols') = ConflictNothing (ConflictCols cols')
projectDml (DmlUpdate target occ _ keyIdent _ key sets guard srcName returning) e =
  case (statementOf OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (StmtUpdate (MkUpdateStmt [] target (aliasIdent occ) sets
                                     [FromSubquery False q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer))
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
projectDml (DmlDelete target occ _ keyIdent _ key guard srcName returning) e =
  case (statementOf OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (StmtDelete (MkDeleteStmt [] target (aliasIdent occ)
                                     [FromSubquery False q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer))
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why

-- ---------------------------------------------------------------------------------------------------------------
-- The plan report's view.

||| What the plan report prints of a statement's plan: its class and the rest of its cost, its worst-case bound, one
||| line per plan node (indented, PostgreSQL's node names) and its advice text.
public export
record PlanSummary where
  constructor MkPlanSummary
  growth : String
  cost : String
  bound : String
  nodes : List String
  advice : String

growthText : Growth -> String
growthText OConst = "O(1)"
growthText OLogSeek = "O(log n) per key seek"
growthText OOutputSeek = "output-sensitive: O(log n) per row"
growthText OFullScan = "full scan: O(n)"
growthText ONLogN = "O(n log n)"
growthText OSuperLinear = "super-linear"

boundText : CardBound -> String
boundText b =
  show b.factor
    ++ concatMap (\a => " * |" ++ a ++ "|") b.arrays
    ++ (if b.tables.num == 0 then "" else " * N^(" ++ show b.tables.num ++ "/" ++ show b.tables.den ++ ")")

methodText : JoinMethod -> String
methodText HashJoin = "Hash Join"
methodText NestedLoopPlain = "Nested Loop"
methodText NestedLoopMaterialize = "Nested Loop (inner Materialize)"
methodText NestedLoopMemoize = "Nested Loop (inner Memoize)"
methodText MergeJoinPlain = "Merge Join"
methodText MergeJoinMaterialize = "Merge Join (inner Materialize)"

shapeText : JoinShape -> String
shapeText ShapeInner = ""
shapeText ShapeAnti = " Anti"
shapeText ShapeSemi = " Semi"
shapeText ShapeSemiUniqueInner = " (inner side made unique)"
shapeText ShapeSemiUniqueOuter = " (outer side made unique)"

scanText : ScanMethod -> String
scanText (IndexScan _ q _) = "Index Scan using " ++ identText q.schema ++ "." ++ identText q.name
scanText ValuesScan = "Function Scan on unnest"
scanText (FencedScan _) = "Subquery or CTE Scan"

planLines : JoinRegion -> String -> JoinPlan -> List String
planLines r pad (Scan k ak) = case accessOf r k ak of
  Found a => [pad ++ scanText a.method ++ " (relation " ++ show k ++ ")"]
  Missing => [pad ++ "(relation " ++ show k ++ ": access " ++ show ak ++ " not planned)"]
planLines r pad (Join m sh _ o i) =
  (pad ++ methodText m ++ shapeText sh) :: (planLines r (pad ++ "  ") o ++ planLines r (pad ++ "  ") i)

costText : PlanCost -> String
costText c =
  "unbounded passes " ++ show c.unboundedPasses ++ ", capped work " ++ show c.cappedWork
    ++ ", heap fetches " ++ show c.heapFetches ++ ", materializations " ++ show c.materializations

export
planSummary : PlanEntry h -> PlanSummary
planSummary e =
  let lines = concatMap problemLines (problemsOf e.node)
   in MkPlanSummary (growthText e.cost.growth) (costText e.cost) (boundText e.bound) lines
        (case adviceOf e of
           Right a => printAdvice a
           Left _ => "")
  where
    problemLines : (ArmName, ProblemPlan h) -> List String
    problemLines (arm, pp) =
      let head = case arm of
                   NoArm => []
                   ArmNamed nm => ["Append arm q_" ++ show nm ++ ":"]
          fenceLines = concatMap (\fp => ("q_" ++ show fp.fence.name ++ ":") :: planLines fp.chosen.region "  " fp.chosen.plan)
                                 pp.fences
       in head ++ fenceLines ++ planLines pp.top.region "" pp.top.plan
