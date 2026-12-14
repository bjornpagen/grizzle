||| A watched relation's write appends its changes in the statement of the change: the write becomes the CTE `w`,
||| returning its program's items by position and then the route values it changed, and the change table takes one
||| row per distinct route tuple, its transaction `pg_current_xact_id()`. The row commits with the data or not at all,
||| and writers contend on nothing new: one heap insert and one insert into the (xid) index per distinct route tuple.
module Grizzle.Watch.Append

import Data.List
import Data.List1
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice

%default total

||| Where one relation's changes are appended: its change table, the table's transaction column, and each route column
||| of the change table with the watched relation's column it copies, in heading order.
public export
record ChangeTarget where
  constructor MkChangeTarget
  changeTable : QualIdent
  xidColumn : SqlIdent
  route : List (SqlIdent, SqlIdent)

||| The statement-local names an append adds, each in a class no table, alias or column of the write can take:
||| `written` the write's CTE (its plan name, so its advice moves under it), `appended` the append's CTE, `appendAlias`
||| the change table's alias, `rows` the alias the append reads the write's rows by, `oldRow`/`newRow` an UPDATE's
||| RETURNING names, and `label n` the write's n-th returned column.
public export
record AppendNames where
  constructor MkAppendNames
  written : SqlIdent
  appended : SqlIdent
  appendAlias : SqlIdent
  rows : SqlIdent
  oldRow : SqlIdent
  newRow : SqlIdent
  label : Nat -> SqlIdent

||| The names an append takes from a statement's first free number `base` (Plan.Rel's nextFree past the write's own
||| target alias): its two CTEs `q_base`, `q_(base+1)`, its four aliases `l_base`..`l_(base+3)` (the planner never
||| spells that class) and its labels `c_i`, read only qualified by `rows`.
export
appendNamesFrom : Bits32 -> AppendNames
appendNamesFrom base =
  MkAppendNames (spell (SubplanName base)) (spell (SubplanName (base + 1))) (spell (LowerAlias base))
    (spell (LowerAlias (base + 1))) (spell (LowerAlias (base + 2))) (spell (LowerAlias (base + 3)))
    (\i => spell (FenceColumn (cast i)))

||| A write as its lowering builds it, before it returns anything: the statement's own CTEs and clauses, and what its
||| program reads back, each item an expression (an UPDATE's over `oldRow`/`newRow`, an INSERT's or DELETE's over
||| the target's alias). A write's RETURNING is these items alone: no `*`, so each keeps its position.
public export
data Write : Type where
  WriteInsert : (ctes : List Cte) -> (table : QualIdent) -> (alias : SqlIdent) -> (cols : List1 SqlIdent)
             -> (source : InsertSource) -> (onConflict : OnConflict) -> (returned : List (SqlExpr NotNull)) -> Write
  WriteUpdate : (ctes : List Cte) -> (table : QualIdent) -> (alias : SqlIdent) -> (sets : List1 SetAssign)
             -> (from : List FromItem) -> (whereClause : DmlWhere) -> (returned : List (SqlExpr NotNull)) -> Write
  WriteDelete : (ctes : List Cte) -> (table : QualIdent) -> (alias : SqlIdent) -> (usingItems : List FromItem)
             -> (whereClause : DmlWhere) -> (returned : List (SqlExpr NotNull)) -> Write

||| The write without appends: its own statement, returning its program's items.
export
plainWrite : Write -> SqlStmt
plainWrite (WriteInsert cs t a cols src oc ret) =
  StmtInsert (MkInsertStmt cs t a cols src oc (rowsReturning ret))
  where
    rowsReturning : List (SqlExpr NotNull) -> RowsReturning
    rowsReturning [] = NoRowsReturned
    rowsReturning (e :: es) = ReturningRows (map (\x => SelectExpr x DerivedLabel) (e ::: es))
plainWrite (WriteUpdate cs t a sets from wh ret) =
  StmtUpdate (MkUpdateStmt cs t a sets from wh (updateReturning ret))
  where
    updateReturning : List (SqlExpr NotNull) -> ReturningClause
    updateReturning [] = NoReturning
    updateReturning (e :: es) = ReturningItems DefaultReturningAliases (map (\x => SelectExpr x DerivedLabel) (e ::: es))
plainWrite (WriteDelete cs t a us wh ret) =
  StmtDelete (MkDeleteStmt cs t a us wh (rowsReturning ret))
  where
    rowsReturning : List (SqlExpr NotNull) -> RowsReturning
    rowsReturning [] = NoRowsReturned
    rowsReturning (e :: es) = ReturningRows (map (\x => SelectExpr x DerivedLabel) (e ::: es))

------------------------------------------------------------------------------------------------------------------------
-- Advice: the write's plan moves under the CTE `written`

retarget : SqlIdent -> AdviceTarget -> AdviceTarget
retarget w (MkAdviceTarget a Outermost) = MkAdviceTarget a (Subplan w)
retarget _ t = t

retargetInner : SqlIdent -> InnerSide -> InnerSide
retargetInner w (InnerRel t) = InnerRel (retarget w t)
retargetInner w (InnerSet ts) = InnerSet (map (retarget w) ts)

retargetOrder : SqlIdent -> JoinOrderItem -> JoinOrderItem
retargetOrder w (OrderRel t) = OrderRel (retarget w t)
retargetOrder w (OrderFixed is) = OrderFixed (assert_total (map (retargetOrder w) is))
retargetOrder w (OrderFree ts) = OrderFree (map (retarget w) ts)

retargetItem : SqlIdent -> AdviceItem -> AdviceItem
retargetItem w (JoinOrder is) = JoinOrder (map (retargetOrder w) is)
retargetItem w (JoinMethodItem m i) = JoinMethodItem m (retargetInner w i)
retargetItem w (IndexScanItem t ix) = IndexScanItem (retarget w t) ix
retargetItem w (IndexOnlyScanItem t ix) = IndexOnlyScanItem (retarget w t) ix
retargetItem w (SeqScanItem t) = SeqScanItem (retarget w t)
retargetItem w (TidScanItem t) = TidScanItem (retarget w t)
retargetItem w (SemijoinUniqueItem i) = SemijoinUniqueItem (retargetInner w i)
retargetItem w (SemijoinNonUniqueItem i) = SemijoinNonUniqueItem (retargetInner w i)
retargetItem w (NoGatherItem t) = NoGatherItem (retarget w t)

||| The write's advice once it is the CTE `written`: PostgreSQL plans a data-changing CTE as its own subplan, named by
||| the CTE (subselect.c SS_process_ctes, choose_plan_name(cte->ctename)), so every target of the write's outermost
||| query is now `alias@written`; a target already under a subplan keeps it (its CTE is hoisted beside `written`,
||| its name unchanged).
export
adviceUnderWritten : AppendNames -> Advice -> Advice
adviceUnderWritten names (MkAdvice items) = MkAdvice (map (retargetItem (written names)) items)

------------------------------------------------------------------------------------------------------------------------
-- The append

labelled : AppendNames -> Nat -> SqlExpr NotNull -> SelectItem
labelled names n e = SelectExpr e (Labelled (label names n))

||| `0, 1, … n-1` paired with each element.
numbered : Nat -> List a -> List (Nat, a)
numbered _ [] = []
numbered n (x :: xs) = (n, x) :: numbered (S n) xs

numbered1 : List1 a -> List1 (Nat, a)
numbered1 (x ::: xs) = (0, x) ::: numbered 1 xs

selectCore : SelectDistinct -> List1 SelectItem -> List FromItem -> SelectCore
selectCore d items from = MkSelectCore d items from NoWhere [] NoHaving

selectOf : SelectBody -> SelectStmt
selectOf body = MkSelectStmt False [] body [] NoLimit NoOffset NoRowLock

xactId : SqlExpr NotNull
xactId = EFnCall (Catalog FnPgCurrentXactId) []

||| The change rows: one per distinct route tuple of `source` (read by `alias`, its route columns at `cols`), each
||| with this transaction. A relation with no route columns appends exactly one row when the write changed any.
appendRows : ChangeTarget -> SqlIdent -> List SqlIdent -> FromItem -> SelectStmt
appendRows ct alias cols source =
  selectOf (BodySingle (selectCore SelectDistinctAll
    (SelectExpr xactId DerivedLabel ::: map (\c => SelectExpr (ECol alias c) DerivedLabel) cols) [source]))

||| The write as the CTE `written`'s body, and the change rows it appends.
writtenBody : AppendNames -> ChangeTarget -> Write -> (SqlBody, List Cte, SelectStmt)
writtenBody names ct w =
  let p = programCount w
      r = length (route ct)
      routeLabels = map (\(i, _) => label names (p + i)) (numbered 0 (route ct))
      newLabels = map (\(i, _) => label names (p + r + i)) (numbered 0 (route ct))
      fromWritten = FromCte (written names) (rows names)
   in case w of
        WriteInsert cs t a cols src oc ret =>
          let items = programItems ret ++ routed p a
           in (BodyInsert (MkInsertStmt [] t a cols src oc (rowsReturning items)), cs,
               appendRows ct (rows names) routeLabels fromWritten)
        WriteDelete cs t a us wh ret =>
          let items = programItems ret ++ routed p a
           in (BodyDelete (MkDeleteStmt [] t a us wh (rowsReturning items)), cs,
               appendRows ct (rows names) routeLabels fromWritten)
        WriteUpdate cs t a sets from wh ret =>
          let news = map (\(i, (_, col)) => labelled names (p + r + i) (ECol (newRow names) col)) (numbered 0 (route ct))
              items = programItems ret ++ routed p (oldRow names) ++ news
           in (BodyUpdate (MkUpdateStmt [] t a sets from wh (updateReturning items)), cs,
               updateRows routeLabels newLabels fromWritten)
  where
    ||| The route values of the row `row` names, at labels p.. ; a relation with no route columns returns one constant,
    ||| since a data-changing CTE is read only through its RETURNING: one row per changed row, so the append sees
    ||| whether the write changed any.
    routed : Nat -> SqlIdent -> List SelectItem
    routed p row = case route ct of
      [] => [labelled names p (ELit (LitBool True))]
      cols => map (\(i, (_, col)) => labelled names (p + i) (ECol row col)) (numbered 0 cols)

    programCount : Write -> Nat
    programCount (WriteInsert _ _ _ _ _ _ ret) = length ret
    programCount (WriteUpdate _ _ _ _ _ _ ret) = length ret
    programCount (WriteDelete _ _ _ _ _ ret) = length ret

    programItems : List (SqlExpr NotNull) -> List SelectItem
    programItems ret = map (\(i, e) => labelled names i e) (numbered 0 ret)

    rowsReturning : List SelectItem -> RowsReturning
    rowsReturning [] = NoRowsReturned
    rowsReturning (i :: is) = ReturningRows (i ::: is)

    updateReturning : List SelectItem -> ReturningClause
    updateReturning [] = NoReturning
    updateReturning (i :: is) = ReturningItems (CustomReturningAliases (oldRow names) (newRow names)) (i ::: is)

    ||| An UPDATE changes a row's route values from old to new: both route to subscriptions, so the change rows are the
    ||| distinct route tuples of the old rows and of the new ones, read as one UNION ALL of the two.
    updateRows : List SqlIdent -> List SqlIdent -> FromItem -> SelectStmt
    updateRows olds news source = case (numbered 0 olds, numbered 0 news) of
      (o :: os, n :: ns) =>
        let core = \cols => selectCore SelectAll (map (\(i, c) => labelled names i (ECol (rows names) c)) cols) [source]
         in appendRows ct (rows names) (map (\(i, _) => label names i) (o :: os))
              (FromSubquery False (selectOf (BodyUnion UnionAll (core (o ::: os)) (core (n ::: ns) ::: []))) (rows names))
      _ => appendRows ct (rows names) [] source

||| The write with its changes appended to `ct`'s change table, and its advice under the CTE `written`.
||| With items to return, the statement is `WITH <the write's CTEs>, written AS (<write> RETURNING …), appended AS
||| (INSERT INTO <change table> SELECT DISTINCT pg_current_xact_id(), <route> FROM written) SELECT <its items> FROM
||| written`; without, it is the append itself, `WITH …, written AS (…) INSERT INTO <change table> SELECT …`.
||| PostgreSQL runs every data-changing CTE to completion whether or not it is read (queries/with.sgml).
export
appendChanges : AppendNames -> ChangeTarget -> Write -> Advice -> (SqlStmt, Advice)
appendChanges names ct w advice =
  let (body, hoisted, changeRows) = writtenBody names ct w
      writtenCte = MkCte (written names) [] CteDefault body
      cols = xidColumn ct ::: map fst (route ct)
      append = MkInsertStmt [] (changeTable ct) (appendAlias names) cols (InsertSelect changeRows) NoConflict NoRowsReturned
      adv = adviceUnderWritten names advice
   in case returnedOf w of
        [] => (StmtInsert ({ ctes := hoisted ++ [writtenCte] } append), adv)
        (e :: es) =>
          let appendedCte = MkCte (appended names) [] CteDefault (BodyInsert append)
              items = map (\(i, _) => SelectExpr (ECol (rows names) (label names i)) DerivedLabel) (numbered1 (e ::: es))
           in (StmtSelect (MkSelectStmt False (hoisted ++ [writtenCte, appendedCte])
                (BodySingle (selectCore SelectAll items [FromCte (written names) (rows names)])) [] NoLimit NoOffset NoRowLock),
               adv)
  where
    returnedOf : Write -> List (SqlExpr NotNull)
    returnedOf (WriteInsert _ _ _ _ _ _ ret) = ret
    returnedOf (WriteUpdate _ _ _ _ _ _ ret) = ret
    returnedOf (WriteDelete _ _ _ _ _ ret) = ret
