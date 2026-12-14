||| A data-changing statement fed by a planned query, printed with its complete advice.
module Grizzle.Plan.Dml

import Data.List
import Data.List1
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Project
import Grizzle.Logical.Sql
import Grizzle.Sql.PlPgSql

%default total

||| The primary index arbitrates skips and replacements. Only a replacement carries a nonempty assignment.
public export
data InsertConflict = RefuseConflict | SkipConflict (List1 SqlIdent) | ReplaceConflict (List1 SqlIdent) (List1 SqlIdent)

||| What an update or delete by key does to the stored rows of its submitted keys: sets these columns from the
||| submitted rows, or deletes them. A delete under a key deletes every stored row whose key leads with each submitted
||| row (`key` is that lead): a key nothing is stored under is no refusal, so its statement names only the keys
||| submitted twice.
public export
data KeyedChange = SetKeyed (List1 SqlIdent) | DeleteKeyed | DeleteUnderKeyed

||| The data-changing statement a planned query feeds. An INSERT reads the planned query directly (pg_plan_advice has no
||| item for ModifyTable, so its target is not planned). An UPDATE's or DELETE's source is the planned query as a fenced
||| subquery `(... OFFSET 0) AS q_<sourceName>`, joined to the target `g_<targetOccurrence>` on the target's key by a
||| plain nested loop whose inner side is the key index's seek (Analysis.Index's planned seek in the index plan `ip`, at
||| quantity 0), every node advised; `guard` are the lowering's conditions over both aliases (a multiplicity kernel's
||| `__cnt + __w`), checked at that join. RETURNING is the lowering's. An INSERT's SELECT takes the shape its caller states
||| over its items (`order`: an order over the written columns' terms, Project.SelectShape).
public export
data DmlShape : (0 ip : IndexPlan) -> (ar : Nat) -> Type where
  DmlInsert :
    (target : QualIdent) -> (targetOccurrence : OccId) -> (cols : List1 SqlIdent) -> (conflict : InsertConflict) ->
    (returning : (RowsReturning ar)) -> (order : SelectShape ar) -> DmlShape ip ar
  DmlUpdate :
    (target : QualIdent) -> (targetOccurrence : OccId) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) -> (sets : List1 (SetAssign ar)) ->
    (guard : List (SqlExpr ar NotNull)) -> (sourceName : PlanName) -> (returning : (ReturningClause ar)) -> DmlShape ip ar
  DmlDelete :
    (target : QualIdent) -> (targetOccurrence : OccId) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) ->
    (guard : List (SqlExpr ar NotNull)) -> (sourceName : PlanName) -> (returning : (RowsReturning ar)) -> DmlShape ip ar
  DmlKeyed :
    (target : QualIdent) -> (targetOccurrence : OccId) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (key : List1 SqlIdent) -> (change : KeyedChange) -> DmlShape ip ar

-- ---------------------------------------------------------------------------------------------------------------
-- Data-changing statements.

||| That a statement's advice is the advice of the plan it was printed from: minted only by this module's projections
||| (projectSelect, projectDml), which print the statement and its advice from one plan, so no module pairs a statement
||| with advice of its own making, or with none (bug class B10). Erased wherever it is held.
export
data PlanAdvised : SqlStmt ar -> Advice -> Type where
  FromItsPlan : PlanAdvised s a

public export
data DmlProjection : (ar : Nat) -> Type where
  DmlProjected : (s : SqlStmt ar) -> (a : Advice) -> (0 advised : PlanAdvised s a) -> DmlProjection ar
  DmlFailed : ProjectionFault -> DmlProjection ar

||| A read's or a probe's SELECT printed from its plan, with that plan's advice and the witness that it is.
public export
record PrintedSelect (ar : Nat) where
  constructor MkPrintedSelect
  statement : SelectStmt ar
  advice : Advice
  0 advised : PlanAdvised (StmtSelect statement) advice

||| A planned query's SELECT and its complete advice (Project.projectPlan), with the witness that the advice is its plan's.
export
projectSelect : StatementSpelling ar -> SelectShape ar -> PlanEntry ip h -> Either ProjectionFault (PrintedSelect ar)
projectSelect st shape e = case projectPlan st shape e of
  Projected s a => Right (MkPrintedSelect s a FromItsPlan)
  ProjectionFailed why => Left why

||| The target and fenced source of an UPDATE or DELETE, joined on the key: the WHERE (key equalities, then the
||| lowering's guard) and the outermost problem's advice (the source drives, the target is the plain nested loop's inner
||| side, sought by its key index).
keyedJoin : {0 ar : Nat} -> OccId -> PlanName -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr ar NotNull) ->
            ((DmlWhere ar), List AdviceItem)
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
projectDml : StatementSpelling ar -> DmlShape ip ar -> PlanEntry ip h -> DmlProjection ar
projectDml st (DmlInsert target occ cols conflict returning order) e =
  case (statementOf st order NoOffset e, adviceUnder Outermost e) of
    (Right q, Right items) =>
      DmlProjected (StmtInsert (MkInsertStmt [] target (aliasIdent occ) cols (InsertSelect q) (conflictOf conflict) returning))
                   (MkAdvice items) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    conflictOf : InsertConflict -> OnConflict ar
    conflictOf RefuseConflict = NoConflict
    conflictOf (SkipConflict cols') = ConflictNothing (ConflictCols cols')
    -- a put rewrites a stored row only where its values differ from the submitted ones, so an identical replay
    -- leaves the row (no new row version, no change a watcher sees); record_image_ne compares stored images, so a
    -- type whose = is not identity (-0 and +0, numeric scale) still counts as a change, and json, xml and point,
    -- which have no <>, compare
    conflictOf (ReplaceConflict key values) =
      ConflictUpdate (ConflictCols key) (map (\c => MkSetAssign c (EExcluded c)) values)
        (WhereExpr (EFnCall (Catalog FnRecordImageNe) [ERow (map (\c => ECol (aliasIdent occ) c) values), ERow (map EExcluded values)]))
projectDml st (DmlUpdate target occ _ keyIdent _ key sets guard srcName returning) e =
  case (statementOf st AsPlanned OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (StmtUpdate (MkUpdateStmt [] target (aliasIdent occ) sets
                                     [FromSubquery NonLateral q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
projectDml st (DmlDelete target occ _ keyIdent _ key guard srcName returning) e =
  case (statementOf st AsPlanned OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (StmtDelete (MkDeleteStmt [] target (aliasIdent occ)
                                     [FromSubquery NonLateral q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
-- An update or delete by key as ONE statement, one snapshot (the write-breadth design's review): its input rows
-- materialized once in their key's order, the change reaching each stored row by the relation's key index and
-- returning the keys it touched, and the submitted keys no stored row held or submitted twice, the statement's rows,
-- each beside its reason's code (PlPgSql.keyedFailureCode; the lowering refuses the call on any):
--   WITH q_s AS MATERIALIZED (<input ORDER BY key>),
--        q_t AS (UPDATE <target> AS g SET c = q_s.c ... FROM q_s AS q_s WHERE g.k = q_s.k RETURNING g.k)
--                | DELETE FROM <target> AS g USING q_s AS q_s WHERE g.k = q_s.k RETURNING g.k)
--   SELECT q_s.k, 1 FROM q_s AS q_s WHERE NOT EXISTS (SELECT 1 FROM q_t AS q_t WHERE q_t.k = q_s.k)
--   UNION ALL SELECT q_s.k, 2 FROM q_s AS q_s GROUP BY q_s.k HAVING count(*) > 1 ORDER BY reason, k
-- Its advice: the input's under q_s, and the change's under q_t (q_s drives, the target the plain nested loop's
-- inner side by its key index). Names: the target's alias its occurrence, q_s and q_t the two after.
projectDml st (DmlKeyed target occ _ keyIdent _ key change) e =
  case (statementOf st AsPlanned NoOffset e, adviceUnder (Subplan qs) e) of
    (Right src, Right srcAdvice) =>
      DmlProjected (StmtSelect (missing [MkCte qs [] CteMaterialized (BodySelect src), MkCte qt [] CteDefault touched]))
                   (MkAdvice (srcAdvice ++ changeAdvice)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    g : SqlIdent
    g = aliasIdent occ
    qs : SqlIdent
    qs = fenceIdent (MkPlanName (occ.occNumber + 1))
    qt : SqlIdent
    qt = fenceIdent (MkPlanName (occ.occNumber + 2))
    -- the input's rows as the change reads them, an alias of their own (one alias per scan, as advice targets them)
    qsIn : SqlIdent
    qsIn = aliasIdent (MkOccId (occ.occNumber + 3))
    conjAll1 : List1 (SqlExpr ar NotNull) -> SqlExpr ar NotNull
    conjAll1 (x ::: xs) = foldl (EBinOp OpAnd) x xs
    keyEq : SqlIdent -> SqlIdent -> SqlExpr ar NotNull
    keyEq a b = conjAll1 (map (\k => EBinOp OpEq (ECol a k) (ECol b k)) key)
    returning : List1 (SelectItem ar)
    returning = map (\k => SelectExpr (ECol g k) (Labelled k)) key
    touched : SqlBody ar
    touched = case change of
      SetKeyed sets => BodyUpdate (MkUpdateStmt [] target g (map (\c => MkSetAssign c (ECol qsIn c)) sets)
                         [FromCte qs qsIn] (DmlWhereExpr (keyEq g qsIn)) (ReturningItems DefaultReturningAliases returning))
      DeleteKeyed => BodyDelete (MkDeleteStmt [] target g [FromCte qs qsIn] (DmlWhereExpr (keyEq g qsIn)) (ReturningRows returning))
      DeleteUnderKeyed => BodyDelete (MkDeleteStmt [] target g [FromCte qs qsIn] (DmlWhereExpr (keyEq g qsIn)) (ReturningRows returning))
    changeAdvice : List AdviceItem
    changeAdvice =
      let srcT = MkAdviceTarget qsIn (Subplan qt)
          tgtT = MkAdviceTarget g (Subplan qt) in
      [ JoinOrder (OrderRel srcT ::: [OrderRel tgtT]), JoinMethodItem NestedLoopPlainTag (InnerRel tgtT)
      , IndexScanItem tgtT keyIdent, NoGatherItem tgtT ]
    keyItems : List1 (SelectItem ar)
    keyItems = map (\k => SelectExpr (ECol qs k) (Labelled k)) key
    reasonLabel : SqlIdent
    reasonLabel = spell (FenceColumn 0)
    reason : KeyedFailure -> SelectItem ar
    reason f = SelectExpr (ELit (LitInt (natToInteger (keyedFailureCode f)))) (Labelled reasonLabel)
    appendList1 : List1 a -> List a -> List1 a
    appendList1 (x ::: xs) ys = x ::: (xs ++ ys)
    unheld : SelectCore ar
    unheld = MkSelectCore SelectAll (appendList1 keyItems [reason KeyUnheld]) [FromCte qs qs]
               (WhereExpr (ENotExists (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                  [FromCte qt qt] (WhereExpr (keyEq qt qs)) [] NoHaving)) [] NoLimit NoOffset))) [] NoHaving
    twice : SelectCore ar
    twice = MkSelectCore SelectAll (appendList1 keyItems [reason KeyTwice]) [FromCte qs qs] NoWhere
              (map (\k => ECol qs k) (forget key)) (HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1))))
    missing : List (Cte ar) -> SelectStmt ar
    missing withs = MkSelectStmt withs (case change of
                        DeleteUnderKeyed => BodySingle twice
                        _ => BodyUnion UnionAll unheld (twice ::: []))
                      (MkOrderItem (EUnqualCol reasonLabel) SortAsc :: map (\k => MkOrderItem (EUnqualCol k) SortAsc) (forget key))
                      NoLimit NoOffset
