||| A watched relation's write appends its changes in the statement of the change: the write becomes the CTE `w`,
||| returning its program's items by position and then the route values it changed, and the change table takes one
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| row per distinct route tuple, its transaction `pg_current_xact_id()`. The row commits with the data or not at all,
||| and writers contend on nothing new: one heap insert and one insert into the (xid) index per distinct route tuple.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| row per distinct route tuple, its transaction `pg_current_xact_id()`, once per transaction: ON CONFLICT DO NOTHING
||| under the change table's key (transaction, route), so a later statement of the transaction appending the same route
||| appends nothing. The row commits with the data or not at all, and writers contend on nothing new (two transactions'
||| keys differ in their transaction): one heap insert and one key insert per new route tuple.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
module Grizzle.Watch.Append

import Data.List
import Data.List1
import Data.Fin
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

||| Where a write's data-changing CTE returns a watched relation's route, by the label each route column of
||| `ChangeTarget.route` (by its position) takes in the CTE's RETURNING: once per changed row (an INSERT's new rows, a
||| DELETE's removed ones), or old and new (an UPDATE's RETURNING WITH (OLD, NEW)). A relation with no route columns
||| has no position, and its append reads the CTE's rows alone: one change row when the write changed any. Only
||| `routeItems` states one, beside the items it labels, so no label names an item the RETURNING does not carry.
data Routed : ChangeTarget -> Type where
  RoutedRows : (labelAt : Fin (length ct.route) -> SqlIdent) -> Routed ct
  RoutedOldNew : (oldAt : Fin (length ct.route) -> SqlIdent) -> (newAt : Fin (length ct.route) -> SqlIdent) -> Routed ct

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| the target's alias). A write's RETURNING is these items alone: no `*`, so each keeps its position.
public export
data Write : (ar : Nat) -> Type where
  WriteInsert : (ctes : List (Cte ar)) -> (table : QualIdent) -> (alias : SqlIdent) -> (cols : List1 SqlIdent)
             -> (source : (InsertSource ar)) -> (onConflict : (OnConflict ar)) -> (returned : List (SqlExpr ar NotNull)) -> Write ar
  WriteUpdate : (ctes : List (Cte ar)) -> (table : QualIdent) -> (alias : SqlIdent) -> (sets : List1 (SetAssign ar))
             -> (from : List (FromItem ar)) -> (whereClause : (DmlWhere ar)) -> (returned : List (SqlExpr ar NotNull)) -> Write ar
  WriteDelete : (ctes : List (Cte ar)) -> (table : QualIdent) -> (alias : SqlIdent) -> (usingItems : List (FromItem ar))
             -> (whereClause : (DmlWhere ar)) -> (returned : List (SqlExpr ar NotNull)) -> Write ar

||| The write without appends: its own statement, returning its program's items.
export
plainWrite : {0 ar : Nat} -> Write ar -> SqlStmt ar
plainWrite (WriteInsert cs t a cols src oc ret) =
  StmtInsert (MkInsertStmt cs (Named t) a cols src oc (rowsReturning ret))
  where
    rowsReturning : List (SqlExpr ar NotNull) -> RowsReturning ar
    rowsReturning [] = NoRowsReturned
    rowsReturning (e :: es) = ReturningRows (map (\x => SelectExpr x DerivedLabel) (e ::: es))
plainWrite (WriteUpdate cs t a sets from wh ret) =
  StmtUpdate (MkUpdateStmt cs (Named t) a sets from wh (updateReturning ret))
  where
    updateReturning : List (SqlExpr ar NotNull) -> ReturningClause ar
    updateReturning [] = NoReturning
    updateReturning (e :: es) = ReturningItems DefaultReturningAliases (map (\x => SelectExpr x DerivedLabel) (e ::: es))
plainWrite (WriteDelete cs t a us wh ret) =
  StmtDelete (MkDeleteStmt cs (Named t) a us wh (rowsReturning ret))
  where
    rowsReturning : List (SqlExpr ar NotNull) -> RowsReturning ar
    rowsReturning [] = NoRowsReturned
    rowsReturning (e :: es) = ReturningRows (map (\x => SelectExpr x DerivedLabel) (e ::: es))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| the target's alias) with the label its reader reads it by. A write's RETURNING is these items alone: no `*`, so
||| each keeps its position.
||| What an UPDATE returns: nothing, or items over its rows before and after the change, by the names its RETURNING
||| WITH gives them (`olds`, where it stands alone; the append's own where it is the CTE `written`).
public export
data UpdateItems : (ar : Nat) -> Type where
  NoItems : UpdateItems ar
  OldNew : (olds : (SqlIdent, SqlIdent)) -> (items : SqlIdent -> SqlIdent -> List1 (SqlExpr ar NotNull, ItemLabel)) -> UpdateItems ar

-- An UPDATE's items over the old and new names `o` and `n`.
itemsOver : {0 ar : Nat} -> UpdateItems ar -> SqlIdent -> SqlIdent -> List (SqlExpr ar NotNull, ItemLabel)
itemsOver NoItems _ _ = []
itemsOver (OldNew _ f) o n = forget (f o n)

public export
data Write : (ar : Nat) -> Type where
  WriteInsert : (ctes : List (Cte ar)) -> (table : QualIdent) -> (alias : SqlIdent) -> (cols : List1 SqlIdent)
             -> (source : (InsertSource ar)) -> (onConflict : (OnConflict ar)) -> (returned : List (SqlExpr ar NotNull, ItemLabel)) -> Write ar
  WriteUpdate : (ctes : List (Cte ar)) -> (table : QualIdent) -> (alias : SqlIdent) -> (sets : List1 (SetAssign ar))
             -> (from : List (FromItem ar)) -> (whereClause : (DmlWhere ar)) -> (returned : UpdateItems ar) -> Write ar
  WriteDelete : (ctes : List (Cte ar)) -> (table : QualIdent) -> (alias : SqlIdent) -> (usingItems : List (FromItem ar))
             -> (whereClause : (DmlWhere ar)) -> (returned : List (SqlExpr ar NotNull, ItemLabel)) -> Write ar

||| The table a write changes.
export
writeTable : Write ar -> QualIdent
writeTable (WriteInsert _ t _ _ _ _ _) = t
writeTable (WriteUpdate _ t _ _ _ _ _) = t
writeTable (WriteDelete _ t _ _ _ _) = t

-- Its items as a RETURNING's select list.
returningItems : {0 ar : Nat} -> List (SqlExpr ar NotNull, ItemLabel) -> List (SelectItem ar)
returningItems = map (\(x, l) => SelectExpr x l)

||| The write without appends: its own statement, returning its program's items.
export
plainWrite : {0 ar : Nat} -> Write ar -> SqlBody ar
plainWrite (WriteInsert cs t a cols src oc ret) =
  BodyInsert (MkInsertStmt cs (Named t) a cols src oc (case returningItems ret of { [] => NoRowsReturned; (i :: is) => ReturningRows (i ::: is) }))
plainWrite (WriteUpdate cs t a sets from wh NoItems) = BodyUpdate (MkUpdateStmt cs (Named t) a sets from wh NoReturning)
plainWrite (WriteUpdate cs t a sets from wh (OldNew (o, n) f)) =
  BodyUpdate (MkUpdateStmt cs (Named t) a sets from wh
    (ReturningItems (CustomReturningAliases o n) (map (\(x, l) => SelectExpr x l) (f o n))))
plainWrite (WriteDelete cs t a us wh ret) =
  BodyDelete (MkDeleteStmt cs (Named t) a us wh (case returningItems ret of { [] => NoRowsReturned; (i :: is) => ReturningRows (i ::: is) }))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Advice: the write's plan moves under the CTE `written`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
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

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The write's advice once it is the CTE `written`: PostgreSQL plans a data-changing CTE as its own subplan, named by
||| the CTE (subselect.c SS_process_ctes, choose_plan_name(cte->ctename)), so every target of the write's outermost
||| query is now `alias@written`; a target already under a subplan keeps it (its CTE is hoisted beside `written`,
||| its name unchanged).
export
adviceUnderWritten : AppendNames -> Advice -> Advice
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
adviceUnderWritten names (MkAdvice items) = MkAdvice (map (retargetItem (written names)) items)
=======
adviceUnderWritten names (MkAdvice items) = MkAdvice (map (rerootItem (written names)) items)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
adviceUnderWritten names (MkAdvice items) = MkAdvice (map (rerootItem (written names)) items)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
adviceUnderWritten names (MkAdvice items) = MkAdvice (map (rerootItem (written names)) items)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The append

labelled : {0 ar : Nat} -> AppendNames -> Nat -> SqlExpr ar NotNull -> SelectItem ar
labelled names n e = SelectExpr e (Labelled (label names n))

||| `0, 1, … n-1` paired with each element.
numbered : Nat -> List a -> List (Nat, a)
numbered _ [] = []
numbered n (x :: xs) = (n, x) :: numbered (S n) xs

numbered1 : List1 a -> List1 (Nat, a)
numbered1 (x ::: xs) = (0, x) ::: numbered 1 xs

selectCore : {0 ar : Nat} -> SelectDistinct -> List1 (SelectItem ar) -> List (FromItem ar) -> SelectCore ar
selectCore d items from = MkSelectCore d items from NoWhere [] NoHaving

selectOf : {0 ar : Nat} -> SelectBody ar -> SelectStmt ar
selectOf body = MkSelectStmt [] body [] NoLimit NoOffset

xactId : {0 ar : Nat} -> SqlExpr ar NotNull
xactId = EFnCall (Catalog FnPgCurrentXactId) []

||| The change rows: one per distinct route tuple of `source` (read by `alias`, its route columns at `cols`), each
||| with this transaction. A relation with no route columns appends exactly one row when the write changed any.
appendRows : {0 ar : Nat} -> ChangeTarget -> SqlIdent -> List SqlIdent -> FromItem ar -> SelectStmt ar
appendRows ct alias cols source =
  selectOf (BodySingle (selectCore SelectDistinctAll
    (SelectExpr xactId DerivedLabel ::: map (\c => SelectExpr (ECol alias c) DerivedLabel) cols) [source]))

||| An UPDATE changes a row's route values from old to new: both route to subscriptions, so the change rows are the
||| distinct route tuples of the old rows and of the new ones, read as one UNION ALL of the two.
oldAndNew : {0 ar : Nat} -> AppendNames -> ChangeTarget -> List SqlIdent -> List SqlIdent -> FromItem ar -> SelectStmt ar
oldAndNew names ct olds news source = case (numbered 0 olds, numbered 0 news) of
  (o :: os, n :: ns) =>
    let core = \cols => selectCore SelectAll (map (\(i, c) => labelled names i (ECol (rows names) c)) cols) [source]
     in appendRows ct (rows names) (map (\(i, _) => label names i) (o :: os))
          (FromSubquery NonLateral (selectOf (BodyUnion UnionAll (core (o ::: os)) (core (n ::: ns) ::: []))) (rows names))
  _ => appendRows ct (rows names) [] source

||| The append of the change rows `source` (the write's rows, by `rows`) routes, as `routed` labels them.
appendInsert : {0 ar : Nat} -> AppendNames -> (ct : ChangeTarget) -> FromItem ar -> Routed ct -> InsertStmt ar
appendInsert names ct source routed =
  let at = List.allFins (length (route ct))
      changeRows = case routed of
        RoutedRows labelAt => appendRows ct (rows names) (map labelAt at) source
        RoutedOldNew oldAt newAt => oldAndNew names ct (map oldAt at) (map newAt at) source
   in MkInsertStmt [] (Named (changeTable ct)) (appendAlias names) (xidColumn ct ::: map fst (route ct)) (InsertSelect changeRows)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        NoConflict NoRowsReturned
=======
        ConflictSkip NoRowsReturned
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        ConflictSkip NoRowsReturned
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        ConflictSkip NoRowsReturned
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| How a write's data-changing CTE reads the rows it changed in its RETURNING: an UPDATE by its RETURNING WITH's old
||| and new names, an INSERT or a DELETE by its target's alias.
public export
data ChangedRows : Type where
  OldAndNew : (oldRow : SqlIdent) -> (newRow : SqlIdent) -> ChangedRows
  Changed : (alias : SqlIdent) -> ChangedRows

||| The label of the RETURNING item at `i` of a route whose items start at `k`.
labelAt : AppendNames -> Nat -> Fin n -> SqlIdent
labelAt names k i = label names (k + finToNat i)

||| The RETURNING items that carry `ct`'s route, labelled from `first` on, and where they carry it: each route column of
||| the changed rows (an UPDATE's old ones, then its new ones), or, for a relation with no route columns, one constant,
||| since a data-changing CTE is read only through its RETURNING: one row per changed row, so the append sees whether
||| the write changed any. Never empty.
routeItems : {0 ar : Nat} -> AppendNames -> (ct : ChangeTarget) -> ChangedRows -> (first : Nat) -> (List1 (SelectItem ar), Routed ct)
routeItems names ct changed first =
  let r = length (route ct)
      routeOf : Nat -> SqlIdent -> List (SelectItem ar)
      routeOf k row = map (\(i, (_, col)) => labelled names (k + i) (ECol row col)) (numbered 0 (route ct))
      items = case changed of
        OldAndNew o n => routeOf first o ++ routeOf (first + r) n
        Changed a => routeOf first a
      routed = case changed of
        OldAndNew _ _ => RoutedOldNew (labelAt names first) (labelAt names (first + r))
        Changed _ => RoutedRows (labelAt names first)
   in case items of
        [] => (labelled names first (ELit (LitBool True)) ::: [], routed)
        (i :: is) => (i ::: is, routed)

||| The append of a keyed write that already stands as its own data-changing CTE `target` (N-PLANAUTH's q_t): the items
||| the CTE adds to its RETURNING after its own `first` items (each labelled `label names i`, so `first` is how many it
||| returns already), and the CTE `appended`, `INSERT INTO <change table> SELECT DISTINCT pg_current_xact_id(), <route>
||| FROM target`, which reads exactly those items. The caller adds the items to its RETURNING and the CTE to its
||| statement's outermost WITH after `target` (PostgreSQL takes a data-changing CTE only there, and a WITH reads only
||| what precedes it), wrapping nothing; PostgreSQL runs every data-changing CTE to completion whether or not it is
||| read (queries/with.sgml).
export
appendReading : {0 ar : Nat} -> AppendNames -> ChangeTarget -> (target : SqlIdent) -> ChangedRows -> (first : Nat) -> (List1 (SelectItem ar), (Cte ar))
appendReading names ct target changed first =
  let (items, routed) = routeItems names ct changed first
   in (items, MkCte (appended names) [] CteDefault (BodyInsert (appendInsert names ct (FromCte target (rows names)) routed)))

||| The write as the CTE `written`'s body, its hoisted CTEs, and where its RETURNING carries the route.
writtenBody : {0 ar : Nat} -> AppendNames -> (ct : ChangeTarget) -> Write ar -> ((SqlBody ar), List (Cte ar), Routed ct)
writtenBody names ct w =
  let p = programCount w
   in case w of
        WriteInsert cs t a cols src oc ret =>
          let (route, routed) = routeItems names ct (Changed a) p
           in (BodyInsert (MkInsertStmt [] (Named t) a cols src oc (rowsReturning (programItems ret ++ forget route))), cs, routed)
        WriteDelete cs t a us wh ret =>
          let (route, routed) = routeItems names ct (Changed a) p
           in (BodyDelete (MkDeleteStmt [] (Named t) a us wh (rowsReturning (programItems ret ++ forget route))), cs, routed)
        WriteUpdate cs t a sets from wh ret =>
          let (route, routed) = routeItems names ct (OldAndNew (oldRow names) (newRow names)) p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
           in (BodyUpdate (MkUpdateStmt [] (Named t) a sets from wh (updateReturning (programItems ret ++ forget route))), cs, routed)
  where
    programCount : Write ar -> Nat
    programCount (WriteInsert _ _ _ _ _ _ ret) = length ret
    programCount (WriteUpdate _ _ _ _ _ _ ret) = length ret
    programCount (WriteDelete _ _ _ _ _ ret) = length ret

    programItems : List (SqlExpr ar NotNull) -> List (SelectItem ar)
    programItems ret = map (\(i, e) => labelled names i e) (numbered 0 ret)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           in (BodyUpdate (MkUpdateStmt [] (Named t) a sets from wh (updateReturning (programItems (itemsOver ret (oldRow names) (newRow names)) ++ forget route))), cs, routed)
  where
    programCount : Write ar -> Nat
    programCount (WriteInsert _ _ _ _ _ _ ret) = length ret
    programCount (WriteUpdate _ _ _ _ _ _ ret) = length (itemsOver ret (oldRow names) (newRow names))
    programCount (WriteDelete _ _ _ _ _ ret) = length ret

    programItems : List (SqlExpr ar NotNull, ItemLabel) -> List (SelectItem ar)
    programItems ret = map (\(i, (e, _)) => labelled names i e) (numbered 0 ret)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    rowsReturning : List (SelectItem ar) -> RowsReturning ar
    rowsReturning [] = NoRowsReturned
    rowsReturning (i :: is) = ReturningRows (i ::: is)

    updateReturning : List (SelectItem ar) -> ReturningClause ar
    updateReturning [] = NoReturning
    updateReturning (i :: is) = ReturningItems (CustomReturningAliases (oldRow names) (newRow names)) (i ::: is)

||| The write with its changes appended to `ct`'s change table, and its advice under the CTE `written`.
||| With items to return, the statement is `WITH <the write's CTEs>, written AS (<write> RETURNING …), appended AS
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| (INSERT INTO <change table> SELECT DISTINCT pg_current_xact_id(), <route> FROM written) SELECT <its items> FROM
||| written`; without, it is the append itself, `WITH …, written AS (…) INSERT INTO <change table> SELECT …`.
||| PostgreSQL runs every data-changing CTE to completion whether or not it is read (queries/with.sgml).
export
appendChanges : {0 ar : Nat} -> AppendNames -> ChangeTarget -> Write ar -> Advice -> ((SqlStmt ar), Advice)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (INSERT INTO <change table> SELECT DISTINCT pg_current_xact_id(), <route> FROM written) SELECT <its items, each
||| under its own label> FROM written`; without, it is the append itself, `WITH …, written AS (…) INSERT INTO <change table> SELECT …`.
||| PostgreSQL runs every data-changing CTE to completion whether or not it is read (queries/with.sgml).
export
appendChanges : {0 ar : Nat} -> AppendNames -> ChangeTarget -> Write ar -> Advice -> ((SqlBody ar), Advice)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
appendChanges names ct w advice =
  let (body, hoisted, routed) = writtenBody names ct w
      writtenCte = MkCte (written names) [] CteDefault body
      append = appendInsert names ct (FromCte (written names) (rows names)) routed
      adv = adviceUnderWritten names advice
   in case returnedOf w of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        [] => (StmtInsert ({ ctes := hoisted ++ [writtenCte] } append), adv)
        (e :: es) =>
          let appendedCte = MkCte (appended names) [] CteDefault (BodyInsert append)
              items = map (\(i, _) => SelectExpr (ECol (rows names) (label names i)) DerivedLabel) (numbered1 (e ::: es))
           in (StmtSelect (MkSelectStmt (hoisted ++ [writtenCte, appendedCte])
                (BodySingle (selectCore SelectAll items [FromCte (written names) (rows names)])) [] NoLimit NoOffset),
               adv)
  where
    returnedOf : Write ar -> List (SqlExpr ar NotNull)
    returnedOf (WriteInsert _ _ _ _ _ _ ret) = ret
    returnedOf (WriteUpdate _ _ _ _ _ _ ret) = ret
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        [] => (BodyInsert ({ ctes := hoisted ++ [writtenCte] } append), adv)
        (e :: es) =>
          let appendedCte = MkCte (appended names) [] CteDefault (BodyInsert append)
              returned = map (\(i, (_, l)) => SelectExpr (ECol (rows names) (label names i)) l) (numbered1 (e ::: es))
           in (BodySelect (MkSelectStmt (hoisted ++ [writtenCte, appendedCte])
                (BodySingle (selectCore SelectAll returned [FromCte (written names) (rows names)])) [] NoLimit NoOffset),
               adv)
  where
    returnedOf : Write ar -> List (SqlExpr ar NotNull, ItemLabel)
    returnedOf (WriteInsert _ _ _ _ _ _ ret) = ret
    -- an UPDATE's items over the append's old and new names, as its RETURNING inside `written` states them
    returnedOf (WriteUpdate _ _ _ _ _ _ ret) = itemsOver ret (oldRow names) (newRow names)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    returnedOf (WriteDelete _ _ _ _ _ ret) = ret
