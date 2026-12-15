||| The blind watch hub's two installation functions, as bodies the install mints (Ddl.Function.mintInternal): SECURITY
||| DEFINER of the internals role, the hub's login holding EXECUTE on them and nothing else (Neon's review,
||| research/N-TEMPORAL/watch/hub-privilege; held on PostgreSQL 19 by test/pg/watch/installed-hub). Their calls and the
||| hub's login, as a runtime binds them, are Emit.Hub's.
|||
||| `watch_poll(s1, ids and route values per scan)`, read in the caller's REPEATABLE READ snapshot S2: the snapshot,
||| whether s1 lies below the installation's floor (the subscription is Resynced), and every (subscription,
||| transaction) whose change rows a transaction committed between s1 and S2 appended under the subscription's route
||| values. Per scan two branches keep the round O(delta) on the change table's (xid) index: the range
||| [xmax(s1), xmax(S2)) visible in S2, and the transactions in progress at s1 (pg_snapshot_xip) visible in S2.
|||
||| `watch_gc(window)`: raises the floor to least(xmin of its snapshot, window), never lowering it, and deletes every
||| change row below it, in one statement.
module Grizzle.Watch.Hub

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Check.Watch
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Data.String
import Grizzle.Ddl.Function
import Grizzle.Watch.Tables

%default total

||| One scan the hub polls: the change table of its relation, and the route columns the scan binds (none: the scan
||| reads the relation whole, and any change wakes its subscriptions).
public export
record PolledScan (s : CheckedSchema) where
  constructor MkPolledScan
  table : ChangeTable s
  bound : List (RouteColumn s table.relation)

||| Where the installation keeps its floor: its one-row table and the column.
public export
record Floor where
  constructor MkFloor
  table : QualIdent
  column : SqlIdent

||| A hub function: watch_poll answers one row of its columns (STABLE SQL, InternalBody's Answer); watch_gc writes and
||| answers nothing (VOLATILE SQL, `RETURNS void`: an UPDATE of the floor and the deletes, one statement). Each with its
||| parameters.
public export
data HubFunction : Type where
  AnswersRow : (params : List FnParam) -> (columns : NonEmpty CompositeField) -> SelectStmt 0 -> HubFunction
  WritesOnly : (params : List FnParam) -> SqlBody 0 -> HubFunction

||| A hub function's parameters.
public export
hubParams : HubFunction -> List FnParam
hubParams (AnswersRow ps _ _) = ps
hubParams (WritesOnly ps _) = ps

||| A hub function's result: its row's columns, or none.
public export
hubResult : HubFunction -> FnResult
hubResult (AnswersRow _ cs _) = ResultTable cs
hubResult (WritesOnly _ _) = ResultVoid

||| A hub function's body, as the admin install mints it.
export
hubBody : HubFunction -> InternalBody
hubBody (AnswersRow _ _ q) = Answer q
hubBody (WritesOnly _ w) = Grizzle.Sql.PlPgSql.Writes w

-- Statement-local names: every alias, label and parameter of the two bodies, each of its own class.
alias : Bits32 -> SqlIdent
alias n = spell (Alias n)

label : Nat -> SqlIdent
label n = spell (FenceColumn (cast n))

param : Nat -> SqlIdent
param n = spell (ParamName (cast n))

fn : CatalogFn -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
fn f = EFnCall (Catalog f)

conjoin : List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
conjoin [] = ELit (LitBool True)
conjoin (e :: es) = foldl (EBinOp OpAnd) e es

numbered : Nat -> List a -> List (Nat, a)
numbered _ [] = []
numbered n (x :: xs) = (n, x) :: numbered (S n) xs

core : List1 (SelectItem 0) -> List (FromItem 0) -> SqlExpr 0 NotNull -> SelectCore 0
core items from w = MkSelectCore SelectAll items from (whereHolds w) [] NoHaving

selectOf : SelectBody 0 -> SelectStmt 0
selectOf b = MkSelectStmt [] b [] NoLimit NoOffset

s1 : SqlExpr 0 NotNull
s1 = EVar (param 0)

s2 : SqlExpr 0 NotNull
s2 = fn FnPgCurrentSnapshot []

||| A scan's parameters: its subscriptions' ids, then one array per bound route column, each of the column's type.
scanParams : (columnType : (r : Decl (envOf s) KRelation) -> Column s r -> SqlType) -> Nat -> PolledScan s -> List FnParam
scanParams ty k (MkPolledScan t bs) =
  MkFnParam (param k) (TyArray (TyBuiltin TInt8))
    :: map (\(j, b) => MkFnParam (param (k + 1 + j)) (TyArray (ty t.relation b.copies))) (numbered 0 bs)

||| A scan's two branches: its subscriptions (unnest of its arrays as `s`) joined to the change rows (`c`) by every
||| bound route column, in the range branch read from the (xid) range and in the in-progress branch from s1's xip rows.
scanCores : Nat -> Bits32 -> PolledScan s -> List (SelectCore 0)
scanCores k a (MkPolledScan t bs) =
  let sa = alias a
      ca = alias (a + 1)
      pa = alias (a + 2)
      xact = ECol ca t.xidColumn
      subs = FromUnnest (EVar (param k) ::: map (\(j, _) => EVar (param (k + 1 + j))) (numbered 0 bs)) sa
               (FnCols (label 0 :: map (\(j, _) => label (1 + j)) (numbered 0 bs)))
      routeEq = map (\(j, b) => EBinOp OpEq (ECol ca b.name) (ECol sa (label (1 + j)))) (numbered 0 bs)
      changed = FromTable (Named t.table) ca
      onRoute = \from => case routeEq of
        [] => FromJoin CrossJoin subs from
        (e :: es) => FromJoin (InnerJoin (conjoin (e :: es))) subs from
      items = SelectExpr (ECol sa (label 0)) (Labelled (label 0)) ::: [SelectExpr xact (Labelled (label 1))]
      visible = fn FnPgVisibleInSnapshot [xact, s2]
      ranged = core items [onRoute changed]
                 (conjoin [EBinOp OpGte xact (fn FnPgSnapshotXmax [s1]), EBinOp OpLt xact (fn FnPgSnapshotXmax [s2]), visible])
      inProgress = core items
                     [onRoute (FromJoin (InnerJoin (EBinOp OpEq xact (ECol pa (label 0))))
                                 (FromSnapshotXip s1 pa (label 0)) changed)]
                     visible
   in [ranged, inProgress]

||| watch_poll over the installation's polled scans, its floor in `floor`.
export
watchPoll : (columnType : (r : Decl (envOf s) KRelation) -> Column s r -> SqlType) -> Floor -> List (PolledScan s) -> HubFunction
watchPoll ty floor scans =
  let firsts = paramStarts 1 scans
      params = MkFnParam (param 0) (TyBuiltin TPgSnapshot) :: concatMap (\(k, sc) => scanParams ty k sc) firsts
      cores = concatMap (\(i, (k, sc)) => scanCores k (cast (10 * i)) sc) (numbered 1 firsts)
      fa = alias 1
      -- whether the floor passed the snapshot, one row of its own (`count(*) > 0`), read beside the head
      fx = alias 4
      exceeded = FromSubquery NonLateral
                   (selectOf (BodySingle (core (SelectExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 0))) (Labelled (label 0)) ::: [])
                      [FromTable (Named floor.table) fa] (EBinOp OpLt (fn FnPgSnapshotXmin [s1]) (ECol fa floor.column)))))
                   fx
      columns = (MkNonEmpty (MkCompositeField (label 0) (TyBuiltin TPgSnapshot))
                 [ MkCompositeField (label 1) (TyBuiltin TBool)
                 , MkCompositeField (label 2) (TyArray (TyBuiltin TInt8))
                 , MkCompositeField (label 3) (TyArray (TyBuiltin TXid8)) ])
   in AnswersRow params columns (polled (ECol fx (label 0)) exceeded cores)
  where
    paramStarts : Nat -> List (PolledScan s) -> List (Nat, PolledScan s)
    paramStarts _ [] = []
    paramStarts k (sc :: rest) = (k, sc) :: paramStarts (k + 1 + length sc.bound) rest

    matchedName : SqlIdent
    matchedName = spell (SubplanName 1)

    ||| The matched pairs, each once, as two arrays in (subscription, transaction) order.
    arrayOf : Nat -> SqlExpr 0 NotNull
    arrayOf n = EArraySubquery (MkSelectStmt []
      (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol (alias 2) (label n)) DerivedLabel ::: [])
         [FromCte matchedName (alias 2)] NoWhere [] NoHaving))
      [MkOrderItem (ECol (alias 2) (label 0)) SortAsc, MkOrderItem (ECol (alias 2) (label 1)) SortAsc]
      NoLimit NoOffset)

    headOf : SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> List1 (SelectItem 0)
    headOf exceeded matched xids =
      SelectExpr s2 (Labelled (label 0)) ::: [ SelectExpr exceeded (Labelled (label 1))
                                             , SelectExpr matched (Labelled (label 2))
                                             , SelectExpr xids (Labelled (label 3)) ]

    polled : SqlExpr 0 NotNull -> FromItem 0 -> List (SelectCore 0) -> SelectStmt 0
    polled exceeded over [] =
      selectOf (BodySingle (MkSelectCore SelectAll
        (headOf exceeded (EArray (TyBuiltin TInt8) []) (EArray (TyBuiltin TXid8) [])) [over] NoWhere [] NoHaving))
    polled exceeded over (c :: cs) =
      let u = alias 3
          distinct = MkSelectStmt []
                       (BodySingle (MkSelectCore SelectDistinctAll
                          (SelectExpr (ECol u (label 0)) (Labelled (label 0)) ::: [SelectExpr (ECol u (label 1)) (Labelled (label 1))])
                          [FromSubquery NonLateral (selectOf (bodyOf c cs)) u] NoWhere [] NoHaving))
                       [] NoLimit NoOffset
       in MkSelectStmt [MkCte matchedName [] CteMaterialized (BodySelect distinct)]
            (BodySingle (MkSelectCore SelectAll (headOf exceeded (arrayOf 0) (arrayOf 1)) [over] NoWhere [] NoHaving))
            [] NoLimit NoOffset
      where
        bodyOf : SelectCore 0 -> List (SelectCore 0) -> SelectBody 0
        bodyOf x [] = BodySingle x
        bodyOf x (y :: ys) = BodyUnion UnionAll x (y ::: ys)

||| watch_gc over the installation's change tables: the floor raised, then every change row below it deleted, in one
||| statement (data-changing CTEs share its snapshot; the deletes read the raised floor from the update's RETURNING).
export
watchGc : Floor -> List (ChangeTable s) -> HubFunction
watchGc floor tables =
  let fa = alias 1
      raisedName = spell (SubplanName 1)
      raised = MkUpdateStmt [] (Named floor.table) fa
                 (MkSetAssign floor.column (fn FnGreatest [EUnqualCol floor.column,
                    fn FnLeast [fn FnPgSnapshotXmin [s2], EVar (param 0)]]) ::: [])
                 [] DmlNoWhere (ReturningItems DefaultReturningAliases (SelectExpr (ECol fa floor.column) (Labelled (label 0)) ::: []))
      deleteOf = \(i, t) =>
        let ca = alias (cast (10 + i))
            fr = alias (cast (11 + i))
         in MkDeleteStmt [] (Named t.table) ca [FromCte raisedName fr] (dmlHolds (EBinOp OpLt (ECol ca t.xidColumn) (ECol fr (label 0)))) NoRowsReturned
      deletes = map deleteOf (numbered 0 tables)
      raisedCte = MkCte raisedName [] CteDefault (BodyUpdate raised)
      body = case deletes of
        [] => BodyUpdate raised
        (d :: ds) =>
          let MkDeleteStmt _ t a us wh ret = d
              others = map (\(j, o) => MkCte (spell (SubplanName (cast (2 + j)))) [] CteDefault (BodyDelete o)) (numbered 0 ds)
           in BodyDelete (MkDeleteStmt (raisedCte :: others) t a us wh ret)
   in WritesOnly [MkFnParam (param 0) (TyBuiltin TXid8)] body

||| Every scan of the installation's watches the hub polls, each with its relation's change table (`tables`, from
||| changeTablesOf) and the route columns the scan binds; one per scan, in the watches' order.
export
polledScans : List (ChangeTable s) -> List (WatchProgram s) -> Lookup (List (PolledScan s))
polledScans tables ws = each (concatMap scansOf ws)
  where
    scansOf : WatchProgram s -> List (Scan s)
    scansOf w = case watchFootprint w of
      ClosedRowsOnly => []
      Scans ss => neToList ss

    tableOf : (r : Decl (envOf s) KRelation) -> List (ChangeTable s) -> Lookup (t : ChangeTable s ** t.relation = r)
    tableOf _ [] = Missing
    tableOf r (t :: ts) = case decEqDecl t.relation r of
      Yes eq => Found (t ** eq)
      No _ => tableOf r ts

    boundOf : (t : ChangeTable s) -> List (Column s t.relation) -> List (RouteColumn s t.relation)
    boundOf t cols = filter (\rc => any (\c => c == rc.copies) cols) t.route

    polled : Scan s -> Lookup (PolledScan s)
    polled (MkScan r rt) = case tableOf r tables of
      Missing => Missing
      Found (t ** Refl) => Found (MkPolledScan t (case rt of
        Whole => []
        Bound bs => boundOf t (map fst (neToList bs))))

    each : List (Scan s) -> Lookup (List (PolledScan s))
    each [] = Found []
    each (x :: xs) = case (polled x, each xs) of
      (Found p, Found ps) => Found (p :: ps)
      _ => Missing
