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
import Grizzle.Plan.Entry
import Grizzle.Refusal
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Plan.Rel

%default total

||| How an INSERT meets a key conflict: refused (the key's 23505, mapped by the program), or skipped on the arbiter
||| index of the listed columns.
public export
data InsertConflict = RefuseConflict | SkipConflict (List1 SqlIdent)

||| The data-changing statement a planned query feeds. An INSERT reads the planned query directly (pg_plan_advice has no
||| item for ModifyTable, so its target is not planned). An UPDATE's or DELETE's source is the planned query as a fenced
||| subquery `(... OFFSET 0) AS q_<sourceName>`, joined to the target `g_<targetOccurrence>` on the target's key by a
||| plain nested loop whose inner side is the key index's seek (Analysis.Index's planned seek, at quantity 0), every
||| node advised; `guard` are the lowering's conditions over both aliases (a multiplicity kernel's `__cnt + __w`),
||| checked at that join. RETURNING is the lowering's.
public export
data DmlShape : Type where
  DmlInsert :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (cols : List1 SqlIdent) -> (conflict : InsertConflict) ->
    (returning : RowsReturning) -> DmlShape
  DmlUpdate :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) -> (sets : List1 SetAssign) ->
    (guard : List (SqlExpr NotNull)) -> (sourceName : Bits32) -> (returning : ReturningClause) -> DmlShape
  DmlDelete :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) ->
    (guard : List (SqlExpr NotNull)) -> (sourceName : Bits32) -> (returning : RowsReturning) -> DmlShape

-- ---------------------------------------------------------------------------------------------------------------
-- Data-changing statements.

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
doneWith : SqlStmt -> Advice -> Outcome (SqlStmt, Advice)
doneWith s a = Done (s, a)

export
projectDml : DmlShape -> PlanEntry ps q ord rk -> Outcome (SqlStmt, Advice)
projectDml shape entry = projectShape shape (entryChosen entry)
  where
    stopped : Stopped -> Outcome (SqlStmt, Advice)
    stopped (Refusing rs) = Refused rs
    stopped (Failing ice) = Internal ice

    projectShape : DmlShape -> ChosenPlan h -> Outcome (SqlStmt, Advice)
    projectShape (DmlInsert target occ cols conflict returning) e =
      case (statementOf NoOffset e, adviceUnder Outermost e) of
        (Right q, Right items) =>
          doneWith (StmtInsert (MkInsertStmt [] target (aliasIdent occ) cols (InsertSelect q) (conflictOf conflict) returning))
                       (MkAdvice items)
        (Left why, _) => stopped why
        (_, Left why) => stopped why
      where
        conflictOf : InsertConflict -> OnConflict
        conflictOf RefuseConflict = NoConflict
        conflictOf (SkipConflict cols') = ConflictNothing (ConflictCols cols')
    projectShape (DmlUpdate target occ _ keyIdent _ key sets guard srcName returning) e =
      case (statementOf OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
        (Right q, Right items) =>
          let (wh, outer) = keyedJoin occ srcName keyIdent key guard
           in doneWith (StmtUpdate (MkUpdateStmt [] target (aliasIdent occ) sets
                                         [FromSubquery False q (fenceIdent srcName)] wh returning))
                           (MkAdvice (items ++ outer))
        (Left why, _) => stopped why
        (_, Left why) => stopped why
    projectShape (DmlDelete target occ _ keyIdent _ key guard srcName returning) e =
      case (statementOf OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
        (Right q, Right items) =>
          let (wh, outer) = keyedJoin occ srcName keyIdent key guard
           in doneWith (StmtDelete (MkDeleteStmt [] target (aliasIdent occ)
                                         [FromSubquery False q (fenceIdent srcName)] wh returning))
                           (MkAdvice (items ++ outer))
        (Left why, _) => stopped why
        (_, Left why) => stopped why
