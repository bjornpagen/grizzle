||| A data-changing statement fed by a planned query, printed with its complete advice.
module Grizzle.Plan.Dml

import Data.List
import Data.List1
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

%default total

||| The primary index arbitrates skips and replacements. Only a replacement carries a nonempty assignment.
public export
data InsertConflict = RefuseConflict | SkipConflict (List1 SqlIdent) | ReplaceConflict (List1 SqlIdent) (List1 SqlIdent)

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
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (cols : List1 SqlIdent) -> (conflict : InsertConflict) ->
    (returning : (RowsReturning ar)) -> (order : SelectShape ar) -> DmlShape ip ar
  DmlUpdate :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) -> (sets : List1 (SetAssign ar)) ->
    (guard : List (SqlExpr ar NotNull)) -> (sourceName : Bits32) -> (returning : (ReturningClause ar)) -> DmlShape ip ar
  DmlDelete :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) ->
    (guard : List (SqlExpr ar NotNull)) -> (sourceName : Bits32) -> (returning : (RowsReturning ar)) -> DmlShape ip ar

-- ---------------------------------------------------------------------------------------------------------------
-- Data-changing statements.

public export
data DmlProjection : (ar : Nat) -> Type where
  DmlProjected : SqlStmt ar -> Advice -> DmlProjection ar
  DmlFailed : ProjectionFault -> DmlProjection ar

||| The target and fenced source of an UPDATE or DELETE, joined on the key: the WHERE (key equalities, then the
||| lowering's guard) and the outermost problem's advice (the source drives, the target is the plain nested loop's inner
||| side, sought by its key index).
keyedJoin : {0 ar : Nat} -> Bits32 -> Bits32 -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr ar NotNull) ->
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
                   (MkAdvice items)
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
                       (MkAdvice (items ++ outer))
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
projectDml st (DmlDelete target occ _ keyIdent _ key guard srcName returning) e =
  case (statementOf st AsPlanned OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (StmtDelete (MkDeleteStmt [] target (aliasIdent occ)
                                     [FromSubquery NonLateral q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer))
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
