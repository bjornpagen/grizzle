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
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Refusal
import Grizzle.Logical.Sql
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
import Grizzle.Plan.Node
import Grizzle.Plan.Physical

%default total

||| What can be missing when a plan is printed: each an internal compiler error, the region builder having handed the
||| planner a region whose ordinals and fences are its own, except a term Logical.Sql refuses to spell
||| (`TermRefused`, the author's), reported where it is spelled, after partitioning. `ShapeOverArms`: a shape stated over a
||| statement's select items (SelectShape) asked of a union of arms, whose items are no one SELECT's.
public export
data ProjectionFault
  = FenceNotPlanned Nat
  | ColumnNotExposed Bits32
  | NoOutputColumns
  | TermRefused (NonEmpty Refusal)
  | TermInternal Ice
  | ShapeOverArms

||| What a statement's SELECT answers of its select items beyond the plan's rows: the rows as planned; one row per item
||| tuple more than one row holds (`GROUP BY` every item `HAVING count(*) > 1`: a replace probe's keys submitted twice);
||| or the rows ordered, after the plan's own wanted order, by terms built from the items' terms, given in the select
||| list's order (an INSERT's SELECT put in its key's order, a key column the database computes spelled over them).
public export
data SelectShape : (ar : Nat) -> Type where
  AsPlanned : SelectShape ar
  DuplicateItems : SelectShape ar
  OrderedByItems : (List1 (SqlExpr ar NotNull) -> Either ProjectionFault (List1 (SqlExpr ar NotNull))) -> SelectShape ar

public export
data Projection : (ar : Nat) -> Type where
  Projected : SelectStmt ar -> Advice -> Projection ar
  ProjectionFailed : ProjectionFault -> Projection ar

-- ---------------------------------------------------------------------------------------------------------------
-- A small result monad over faults.

public export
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

-- A spelling's outcome as a projection's: a term Logical.Sql refuses is the author's, any other fault the compiler's.
fromOutcome : Outcome a -> Out a
fromOutcome (Done x) = Right x
fromOutcome (Refused rs) = Left (TermRefused rs)
fromOutcome (Internal ice) = Left (TermInternal ice)

snoc1 : List1 a -> a -> List1 a
snoc1 (x ::: xs) y = x ::: (xs ++ [y])

append1 : List1 a -> List1 a -> List1 a
append1 (x ::: xs) (y ::: ys) = x ::: (xs ++ (y :: ys))

-- ---------------------------------------------------------------------------------------------------------------
-- Names.

export
fenceIdent : Bits32 -> SqlIdent
fenceIdent n = spell (SubplanName n)

export
aliasIdent : Bits32 -> SqlIdent
aliasIdent o = spell (Alias o)

||| A relation parameter's rows as a FROM item: `unnest(arrays) AS g_<o>(columns)`.
export
paramArraysItem : {0 ar : Nat} -> Bits32 -> List1 (SqlExpr ar NotNull) -> List SqlIdent -> FromItem ar
paramArraysItem o arrays cols = FromUnnest arrays (aliasIdent o) (FnCols cols)

||| The plan name an export view read as occurrence `o` is planned under: its alias inside the consumer's fence,
||| `q_<o>` (a security_barrier view stays a subquery, so PostgreSQL names its plan by that alias). Occurrences and
||| fence plan names are numbered apart (fences from past the last occurrence), so it is statement-unique.
viewPlanName : Bits32 -> SqlIdent
viewPlanName o = spell (SubplanName o)

||| The fence plan behind fence index k.
fenceAt : List (FencePlan ip) -> Nat -> Out (FencePlan ip)
fenceAt fps k = case indexList k fps of
  Found fp => Right fp
  Missing => Left (FenceNotPlanned k)

||| A region enclosing a lateral fence, of its own width: the fence reads its providers there.
public export
record Enclosing (0 ip : IndexPlan) where
  constructor MkEnclosing
  {width : Nat}
  region : JoinRegion ip width

||| The alias a region relation is read under: its occurrence's, or its fence's plan name.
relAlias : List (FencePlan ip) -> RegionRel ip n -> Out SqlIdent
relAlias fps rr = case rr.source of
  TableRel o _ _ => Right (aliasIdent o)
  ParamArrays o _ _ => Right (aliasIdent o)
  DeltaRows o _ => Right (aliasIdent o)
  FencedRel k => map (\fp => fenceIdent fp.fence.name) (fenceAt fps k)
  ImportView o _ _ => Right (aliasIdent o)

positionOf : (Bits32, SqlIdent) -> List (Bits32, SqlIdent) -> Lookup Nat
positionOf c = go 0
  where
    go : Nat -> List (Bits32, SqlIdent) -> Lookup Nat
    go _ [] = Missing
    go k (x :: xs) = if andB (fst x == fst c) (snd x == snd c) then Found k else go (S k) xs

||| A column as the region reads it: `g_o.col` on its own occurrence, `q_k.c_n` through the fence exposing it, n its
||| position in the fence's own exposes list (the one list its select list is printed from).
colExpr : {0 ar : Nat} -> List (FencePlan ip) -> JoinRegion ip n -> ColRef n -> Out (SqlExpr ar NotNull)
colExpr fps r c =
  let rr = index c.rel r.rels in
    case rr.source of
      FencedRel k => case fenceAt fps k of
        Left why => Left why
        Right fp => case positionOf (c.occurrence, c.col) fp.fence.exposes of
          Missing => Left (ColumnNotExposed c.occurrence)
          Found n => Right (ECol (fenceIdent fp.fence.name) (spell (FenceColumn (fromInteger (natToInteger n)))))
      TableRel o _ _ => own o rr
      ParamArrays o _ _ => own o rr
      ImportView o _ _ => own o rr
      DeltaRows o _ => own o rr
  where
    own : Bits32 -> RegionRel ip n -> Out (SqlExpr ar NotNull)
    own o rr = if andB (o == c.occurrence) (isFound (positionOf (c.occurrence, c.col) rr.columns))
                 then Right (ECol (aliasIdent o) c.col)
                 else Left (ColumnNotExposed c.occurrence)

-- ---------------------------------------------------------------------------------------------------------------
-- Binding occurrences to the regions that read them.

||| Column `c` of occurrence `o` as the innermost of `regions` holding `o` reaches it: its own relation's `g_o.col`, or
||| `q_k.c_n` through the fence exposing it (by name: colExpr); a lateral fence's provider is found in the region
||| enclosing the fence (the next of `regions`), which the LATERAL subquery reads by its own alias.
occurrenceColumn : {0 ar : Nat} -> List (FencePlan ip) -> List (Enclosing ip) -> Bits32 -> SqlIdent -> Out (SqlExpr ar NotNull)
occurrenceColumn _ [] o _ = Left (ColumnNotExposed o)
occurrenceColumn fps (MkEnclosing {width} r :: outer) o c =
  case holderOf (everyRel width) of
    Left why => Left why
    Right (Found k) => colExpr fps r (MkColRef k o c)
    Right Missing => occurrenceColumn fps outer o c
  where
    exposedBy : RegionRel ip width -> Out (List (Bits32, SqlIdent))
    exposedBy rr = case rr.source of
      FencedRel f => map (\fp => fp.fence.exposes) (fenceAt fps f)
      _ => Right rr.columns

    holderOf : List (Fin width) -> Out (Lookup (Fin width))
    holderOf [] = Right Missing
    holderOf (k :: ks) = case exposedBy (index k r.rels) of
      Left why => Left why
      Right cols => if any (\x => fst x == o) cols then Right (Found k) else holderOf ks

||| A Spell bound in `regions` (the region applying it first, then those enclosing it): every named column of every
||| occurrence it reads bound by name first, a column no region exposes refused (ColumnNotExposed), so its column
||| function answers each read occurrence at each of its heading's positions. It answers nothing else: `reads` is every
||| occurrence its term reads with all its columns (Plan.Rel.termSpell, by exprMask), so the term asks for no other.
spellIn : {0 ar : Nat} -> StatementSpelling ar -> List (FencePlan ip) -> List (Enclosing ip) -> Spell -> Out (SqlExpr ar NotNull)
spellIn st fps regions sp =
  case traverseOut (\oc => map (\cs => (fst oc, cs)) (traverseOut (occurrenceColumn fps regions (fst oc)) (snd oc))) sp.reads of
    Left why => Left why
    Right bound => case sp.spelling st (cols bound) of
      Done e => Right e
      Refused rs => Left (TermRefused rs)
      Internal ice => Left (TermInternal ice)
  where
    -- `reads` names every occurrence the term reads with all its columns, so any other is a compiler bug.
    cols : List (Bits32, List (SqlExpr ar NotNull)) -> Bits32 -> Nat -> Outcome (SqlExpr ar NotNull)
    cols bound o p = case findFirst (\b => fst b == o) bound of
      Found (_, cs) => case indexList p cs of
        Found e => Done e
        Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
      Missing => Internal (MkIce InPlanRel (Missed (LookupMember MAtom WholeInstallation)))

-- ---------------------------------------------------------------------------------------------------------------
-- SQL.

trueExpr : {0 ar : Nat} -> SqlExpr ar NotNull
trueExpr = ELit (LitBool True)

export
conj : {0 ar : Nat} -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
conj [] = trueExpr
conj (e :: es) = foldl (\acc, x => EBinOp OpAnd acc x) e es

whereOf : {0 ar : Nat} -> List (SqlExpr ar NotNull) -> WhereClause ar
whereOf [] = NoWhere
whereOf es = WhereExpr (conj es)

||| A predicate, spelled in `regions` (the region applying it first).
predExpr : {0 ar : Nat} -> StatementSpelling ar -> List (FencePlan ip) -> List (Enclosing ip) -> PredRef -> Out (SqlExpr ar NotNull)
predExpr st fps regions k = spellIn st fps regions k.spell

||| The predicates a region applies at the scan of its relation `rel` (its local predicates, unspelled: each spelled
||| only where a statement prints it), for the planned facts of that occurrence (Plan.Statement).
export
scanPredicates : {n : Nat} -> JoinRegion ip n -> Fin n -> List Spell
scanPredicates region rel = map (\l => l.pred.spell) (filter (\l => l.rel == rel) region.locals)

||| `SELECT 1 FROM <item> WHERE <conjuncts>`: the body of an EXISTS.
export
existsBody : {0 ar : Nat} -> FromItem ar -> List (SqlExpr ar NotNull) -> SelectStmt ar
existsBody item ws =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [item] (whereOf ws) [] NoHaving))
    [] NoLimit NoOffset

mutual
  ||| A fence's sub-select: its exposed columns as c_0, c_1, ..., its relations, its conjuncts (spelled in the fence,
  ||| then in `outer`, the regions enclosing a lateral fence; none for a materialized one), and OFFSET 0 when it is
  ||| lateral.
  fenceSelect : StatementSpelling ar -> (fuel : Nat) -> List (FencePlan ip) -> RegionSql -> List (Enclosing ip) -> FencePlan ip -> Out (SelectStmt ar)
  fenceSelect st fuel fps sql outer fp =
    let r = fp.chosen.region
     in case andThen (traverseOut (predExpr st fps (MkEnclosing r :: outer)) r.constants) (\cs =>
               map (\iw => (fst iw, snd iw ++ cs)) (fromOf st fuel fps sql outer fp.chosen.region fp.chosen.plan)) of
          Left why => Left why
          Right (item, ws) =>
            case traverseOut (exposedItem r) (zip (natsBelow (length fp.fence.exposes)) fp.fence.exposes) of
              Left why => Left why
              Right [] => Left NoOutputColumns
              Right (i :: is) =>
                Right (MkSelectStmt []
                         (BodySingle (MkSelectCore SelectAll (i ::: is) [item] (whereOf ws) [] NoHaving))
                         [] NoLimit (if isLateral fp.fence.kind then OffsetFence else NoOffset))
    where
      exposedItem : {w : Nat} -> JoinRegion ip w -> (Nat, (Bits32, SqlIdent)) -> Out (SelectItem ar)
      exposedItem r (n, (o, c)) =
        case findFirst (\k => isFound (positionOf (o, c) (index k r.rels).columns)) (everyRel w) of
          Missing => Left (ColumnNotExposed o)
          Found k => map (\e => SelectExpr e (Labelled (spell (FenceColumn (fromInteger (natToInteger n))))))
                         (colExpr fps r (MkColRef k o c))

  ||| The FROM item of a relation.
  relItem : {n : Nat} -> StatementSpelling ar -> (fuel : Nat) -> List (FencePlan ip) -> RegionSql -> List (Enclosing ip) -> JoinRegion ip n -> Fin n -> Out (FromItem ar)
  relItem st fuel fps sql outer r k =
    let rr = index k r.rels in
      case rr.source of
        TableRel o _ q => Right (FromTable q (aliasIdent o))
        ImportView o v _ =>
          Right (FromSubquery NonLateral
                   (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: []) [FromTable v (viewPlanName o)] NoWhere [] NoHaving))
                      [] NoLimit OffsetFence)
                   (aliasIdent o))
        ParamArrays o param h => map (\arrays => paramArraysItem o arrays (map snd rr.columns)) (fromOutcome (st.stmtRows param h))
        DeltaRows o v => Right (FromUnnest (EVar v ::: []) (aliasIdent o) (FnCols (map snd rr.columns)))
        FencedRel f => case fenceAt fps f of
          Left why => Left why
          Right fp => case fp.fence.kind of
            MaterializedCte => Right (FromCte (fenceIdent fp.fence.name) (fenceIdent fp.fence.name))
            LateralOffsetZero => case fuel of
              Z => Left (FenceNotPlanned f)
              S fuel' => map (\q => FromSubquery Lateral q (fenceIdent fp.fence.name)) (fenceSelect st fuel' fps sql (MkEnclosing r :: outer) fp)

  ||| The FROM item of a join plan of region `r` (inside `outer`) and the conjuncts its WHERE takes: each scanned
  ||| relation's own predicates and each semijoin's EXISTS and antijoin's NOT EXISTS, each spelled in `r`.
  fromOf : {n : Nat} -> StatementSpelling ar -> (fuel : Nat) -> List (FencePlan ip) -> RegionSql -> List (Enclosing ip) -> (r : JoinRegion ip n) -> JoinPlan r ->
           Out ((FromItem ar), List (SqlExpr ar NotNull))
  fromOf st fuel fps sql outer r (Scan k _) =
    case relItem st fuel fps sql outer r k of
      Left why => Left why
      Right item => map (\ws => (item, ws))
                      (traverseOut (predExpr st fps (MkEnclosing r :: outer)) (map (.pred) (filter (\l => l.rel == k) r.locals)))
  fromOf st fuel fps sql outer r (Join _ sh ps o i) =
    case (fromOf st fuel fps sql outer r o, fromOf st fuel fps sql outer r i, traverseOut (predExpr st fps (MkEnclosing r :: outer)) ps) of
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
||| the plan avoids is still stated), the shape its caller states over its items, and OFFSET 0 when it is an arm of a
||| split semijoin.
problemStatement : {0 ar : Nat} -> StatementSpelling ar -> SelectShape ar -> ProblemPlan ip h -> OffsetClause -> Out (SelectStmt ar)
problemStatement st shape pp offset =
  let fps = pp.fences
      top = pp.top
      sql = pp.sql
      fuel = S (length fps)
   in case ( traverseOut (cteOf fuel fps sql) (filter isMaterialized fps)
           , andThen (traverseOut (predExpr st fps [MkEnclosing top.region]) top.region.constants) (\cs =>
               map (withConstants cs) (fromOf st fuel fps sql [] top.region top.plan))
           , traverseOut (\k => map (\x => MkOrderItem x k.dir) (colExpr fps top.region k.column)) top.region.want
           , limitOf fps (MkEnclosing top.region) top.region.limit ) of
        (Right ctes, Right (item, ws), Right order, Right limit) =>
          case traverseOut (\lc => map (\e => (e, fst lc)) (spellIn st fps [MkEnclosing top.region] (snd lc))) sql.select of
            Left why => Left why
            Right [] => Left NoOutputColumns
            Right (t :: ts) => map (\(gb, hv, order') => MkSelectStmt ctes
                           (BodySingle (MkSelectCore (distinctOf top.region.rowsKind) (map (\(e, l) => SelectExpr e (Labelled l)) (t ::: ts))
                              [item] (whereOf ws) gb hv))
                           order' limit offset)
                         (shaped shape (map fst (t ::: ts)) order)
        (Left why, _, _, _) => Left why
        (_, Left why, _, _) => Left why
        (_, _, Left why, _) => Left why
        (_, _, _, Left why) => Left why
  where
    -- The grouping, its condition and the order the caller's shape states over the items' terms.
    shaped : SelectShape ar -> List1 (SqlExpr ar NotNull) -> List (OrderItem ar) -> Out (List (SqlExpr ar NotNull), HavingClause ar, List (OrderItem ar))
    shaped AsPlanned _ order = Right ([], NoHaving, order)
    shaped DuplicateItems items order = Right (forget items, HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1))), order)
    shaped (OrderedByItems by) items order = map (\es => ([], NoHaving, order ++ map (\e => MkOrderItem e SortAsc) (forget es))) (by items)

    -- A set head whose region's rows may repeat removes duplicates in its own SELECT, before its LIMIT.
    distinctOf : RowsKind -> SelectDistinct
    distinctOf DedupedRows = SelectDistinctAll
    distinctOf SetRows = SelectAll
    distinctOf BagRows = SelectAll

    limitOf : List (FencePlan ip) -> Enclosing ip -> RowLimit -> Out (LimitClause ar)
    limitOf _ _ AllRows = Right NoLimit
    limitOf fs r (FirstRows sp) = map LimitExpr (spellIn st fs [r] sp)

    isMaterialized : FencePlan ip -> Bool
    isMaterialized fp = not (isLateral fp.fence.kind)

    withConstants : List (SqlExpr ar NotNull) -> ((FromItem ar), List (SqlExpr ar NotNull)) -> ((FromItem ar), List (SqlExpr ar NotNull))
    withConstants cs (item, ws) = (item, ws ++ cs)

    cteOf : Nat -> List (FencePlan ip) -> RegionSql -> FencePlan ip -> Out (Cte ar)
    cteOf fuel fps sql fp =
      map (\q => MkCte (fenceIdent fp.fence.name) [] CteMaterialized (BodySelect q)) (fenceSelect st fuel fps sql [] fp)

||| One arm of a union: `SELECT q_k.l1 AS l1, ... FROM (arm OFFSET 0) AS q_k`, so the arm is planned under its
||| own plan name q_k (planner.c choose_plan_name keeps a unique subquery alias).
armCore : {0 ar : Nat} -> StatementSpelling ar -> (Bits32, ProblemPlan ip h) -> Out (SelectCore ar)
armCore st (nm, pp) =
  case problemStatement st AsPlanned pp OffsetFence of
    Left why => Left why
    Right q => case map (\lc => SelectExpr (ECol (fenceIdent nm) (fst lc)) (Labelled (fst lc))) pp.sql.select of
      [] => Left NoOutputColumns
      (i :: is) => Right (MkSelectCore SelectAll (i ::: is) [FromSubquery NonLateral q (fenceIdent nm)] NoWhere [] NoHaving)

||| The statement: its one problem's, shaped as its caller states over its items, or the union of its arms ordered by
||| the wanted output labels (a union's items are no one SELECT's, so it takes no shape).
export
statementOf : {0 ar : Nat} -> StatementSpelling ar -> SelectShape ar -> OffsetClause -> PlanEntry ip h -> Out (SelectStmt ar)
statementOf st shape offset e = case e.node of
  OneProblem pp => problemStatement st shape pp offset
  UnionArms (a0 ::: as) order rk => case shape of
   AsPlanned =>
    case (armCore st a0, traverseOut (armCore st) as) of
      (Right c0, Right cs) => case cs of
        [] => Right (MkSelectStmt [] (BodySingle (singleArm (unionKind rk) c0)) (orderItems order) NoLimit offset)
        (c1 :: cs') => Right (MkSelectStmt [] (BodyUnion (unionKind rk) c0 (c1 ::: cs')) (orderItems order) NoLimit offset)
      (Left why, _) => Left why
      (_, Left why) => Left why
   DuplicateItems => Left ShapeOverArms
   OrderedByItems _ => Left ShapeOverArms
  where
    singleArm : UnionKind -> SelectCore ar -> SelectCore ar
    singleArm UnionDistinct (MkSelectCore _ xs fr wh gb hv) = MkSelectCore SelectDistinctAll xs fr wh gb hv
    singleArm UnionAll c = c

    orderItems : List (SqlIdent, SortDir) -> List (OrderItem ar)
    orderItems = map (\ld => MkOrderItem (EUnqualCol (fst ld)) (snd ld))

-- ---------------------------------------------------------------------------------------------------------------
-- Advice.

targetOf : List (FencePlan ip) -> PlanOf -> JoinRegion ip n -> Fin n -> Out AdviceTarget
targetOf fps po r k = map (\a => MkAdviceTarget a po) (relAlias fps (index k r.rels))

methodTag : JoinMethod -> JoinMethodTag
methodTag HashJoin = HashJoinTag
methodTag NestedLoopPlain = NestedLoopPlainTag
methodTag NestedLoopMaterialize = NestedLoopMaterializeTag
methodTag NestedLoopMemoize = NestedLoopMemoizeTag
methodTag MergeJoinPlain = MergeJoinPlainTag
methodTag MergeJoinMaterialize = MergeJoinMaterializeTag

||| The targets of a plan's relations, in preorder.
targets1 : {0 r : JoinRegion ip n} -> (Fin n -> Out AdviceTarget) -> JoinPlan r -> Out (List1 AdviceTarget)
targets1 tgt (Scan k _) = map (\t => t ::: []) (tgt k)
targets1 tgt (Join _ _ _ o i) = case (targets1 tgt o, targets1 tgt i) of
  (Right a, Right b) => Right (append1 a b)
  (Left why, _) => Left why
  (_, Left why) => Left why

||| A join's side: one relation, or the set of a sub-join's relations.
sideOf : {0 r : JoinRegion ip n} -> (Fin n -> Out AdviceTarget) -> JoinPlan r -> Out InnerSide
sideOf tgt (Scan k _) = map InnerRel (tgt k)
sideOf tgt j = map InnerSet (targets1 tgt j)

||| JOIN_ORDER's outer-deep spine: the driving relation, then each inner side in join order, a sub-join
||| parenthesized.
spine : {0 r : JoinRegion ip n} -> (Fin n -> Out AdviceTarget) -> JoinPlan r -> Out (List1 JoinOrderItem)
spine tgt (Scan k _) = map (\t => OrderRel t ::: []) (tgt k)
spine tgt (Join _ _ _ o i) =
  case (spine tgt o, innerItem i) of
    (Right s, Right it) => Right (snoc1 s it)
    (Left why, _) => Left why
    (_, Left why) => Left why
  where
    innerItem : JoinPlan r -> Out JoinOrderItem
    innerItem (Scan k _) = map OrderRel (tgt k)
    innerItem j = map OrderFixed (spine tgt j)

||| The items each join and scan of a plan states: a method per inner side, the semijoin form, a scan item per table
||| scan, NO_GATHER per relation.
nodeItems : (r : JoinRegion ip n) -> (Fin n -> Out AdviceTarget) -> JoinPlan r -> Out (List AdviceItem)
nodeItems r tgt (Scan k ak) =
  let a = accessOf r k ak in
    map (\t => scanItem t a.access.scan ++ [NoGatherItem t]) (tgt k)
  where
    scanItem : AdviceTarget -> ScanFor ip source -> List AdviceItem
    scanItem t (IndexScan ts) = [IndexScanItem t ts.spelled]
    scanItem _ ValuesScan = []
    scanItem _ DeltaScan = []
    scanItem _ FencedScan = []
    scanItem _ ViewScan = []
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

||| A target of an export view's advice re-rooted under the plan name `p` the consumer reads the view by: the
||| exporter's outermost targets sit in subplan `p`; its own subplans keep their names.
rerootTarget : SqlIdent -> AdviceTarget -> AdviceTarget
rerootTarget p (MkAdviceTarget a Outermost) = MkAdviceTarget a (Subplan p)
rerootTarget _ t = t

mutual
  rerootOrder : SqlIdent -> JoinOrderItem -> JoinOrderItem
  rerootOrder p (OrderRel t) = OrderRel (rerootTarget p t)
  rerootOrder p (OrderFixed (x ::: xs)) = OrderFixed (rerootOrder p x ::: rerootOrders p xs)
  rerootOrder p (OrderFree ts) = OrderFree (map (rerootTarget p) ts)

  rerootOrders : SqlIdent -> List JoinOrderItem -> List JoinOrderItem
  rerootOrders _ [] = []
  rerootOrders p (x :: xs) = rerootOrder p x :: rerootOrders p xs

rerootSide : SqlIdent -> InnerSide -> InnerSide
rerootSide p (InnerRel t) = InnerRel (rerootTarget p t)
rerootSide p (InnerSet ts) = InnerSet (map (rerootTarget p) ts)

||| An export view's advice re-rooted under the plan name `p` the consumer reads it by.
rerooted : SqlIdent -> List AdviceItem -> List AdviceItem
rerooted p = map item
  where
    item : AdviceItem -> AdviceItem
    item (JoinOrder (x ::: xs)) = JoinOrder (rerootOrder p x ::: rerootOrders p xs)
    item (JoinMethodItem m s) = JoinMethodItem m (rerootSide p s)
    item (IndexScanItem t q) = IndexScanItem (rerootTarget p t) q
    item (IndexOnlyScanItem t q) = IndexOnlyScanItem (rerootTarget p t) q
    item (SeqScanItem t) = SeqScanItem (rerootTarget p t)
    item (TidScanItem t) = TidScanItem (rerootTarget p t)
    item (SemijoinUniqueItem s) = SemijoinUniqueItem (rerootSide p s)
    item (SemijoinNonUniqueItem s) = SemijoinNonUniqueItem (rerootSide p s)
    item (NoGatherItem t) = NoGatherItem (rerootTarget p t)

||| The export views a region reads: each view's own relation in the consumer's fence (NO_GATHER, as for every relation),
||| and its exporter's advice re-rooted under the view's plan name.
importAdvice : JoinRegion ip n -> List AdviceItem
importAdvice r = concatMap of1 r.rels
  where
    of1 : RegionRel ip n -> List AdviceItem
    of1 rr = case rr.source of
      ImportView o _ adv => NoGatherItem (MkAdviceTarget (viewPlanName o) (Subplan (aliasIdent o))) :: rerooted (viewPlanName o) adv
      _ => []

||| One join problem's advice.
problemAdvice : {n : Nat} -> List (FencePlan ip) -> PlanOf -> RegionPlan ip n -> Out (List AdviceItem)
problemAdvice fps po rp =
  let tgt = targetOf fps po rp.region
   in case (spine tgt rp.plan, nodeItems rp.region tgt rp.plan) of
        (Right s, Right items) =>
          Right ((if n >= 2 then [JoinOrder s] else []) ++ items ++ importAdvice rp.region)
        (Left why, _) => Left why
        (_, Left why) => Left why

||| A plan's advice items, its outermost problem planned under `outer` (Outermost for a statement of its own, the
||| source's plan name when it is an UPDATE's or DELETE's fenced source).
export
adviceUnder : PlanOf -> PlanEntry ip h -> Out (List AdviceItem)
adviceUnder outer e =
  case traverseOut problemItems (problemsOf e.node) of
    Right items => Right (concat items)
    Left why => Left why
  where
    problemItems : (ArmName, ProblemPlan ip h) -> Out (List AdviceItem)
    problemItems (arm, pp) =
      let topPlanOf = case arm of
                        NoArm => outer
                        ArmNamed nm => Subplan (fenceIdent nm)
       in case ( traverseOut (\fp => problemAdvice pp.fences (Subplan (fenceIdent fp.fence.name)) fp.chosen) pp.fences
               , problemAdvice pp.fences topPlanOf pp.top ) of
            (Right fs, Right t) => Right (concat fs ++ t)
            (Left why, _) => Left why
            (_, Left why) => Left why

export
adviceOf : PlanEntry ip h -> Out Advice
adviceOf e = map MkAdvice (adviceUnder Outermost e)

||| The statement and its complete advice, printed from one walk of the entry's join plans.
export
projectPlan : StatementSpelling ar -> SelectShape ar -> PlanEntry ip h -> Projection ar
projectPlan st shape e = case (statementOf st shape NoOffset e, adviceOf e) of
  (Right s, Right a) => Projected s a
  (Left why, _) => ProjectionFailed why
  (_, Left why) => ProjectionFailed why
