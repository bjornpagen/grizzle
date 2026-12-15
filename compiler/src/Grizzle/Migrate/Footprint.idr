||| What a generation's SQL touches, per table and column by name: the footprint a migration's change to an installed
||| table is checked against for every generation still served (N-MIGRATE2's S2; the design and its review at
||| research/N-MIGRATE2/window). It is read off the SQL itself, never off Analysis.Catalogue's accesses (which carry no
||| key column of a key lookup or delete, no RETURNING and no ON CONFLICT target): every column a statement names,
||| resolved through its FROM, its DML target and its correlated outer scopes to the base table it belongs to. A column
||| of a CTE, a subquery, an unnest or a function's rows belongs to no table: what that derived relation reads is
||| walked where it is defined. A `*` over a base table names every column at once (WholeRow), so no change to that
||| table can be proved harmless.
|||
||| Cost: one walk of each statement, O(its size), and a map insertion per column named, so a generation's footprint is
||| O(its SQL · log columns), computed once; a check of one changed column reads one entry.
module Grizzle.Migrate.Footprint

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function

%default total

||| Whether a table's rows are inserted, and which columns the inserts name (an INSERT names at least one).
public export
data InsertUse = NoInsert | Inserts (TotalMap SqlIdent ())

||| Whether a table's rows are deleted (the columns a delete reads to find them are among the table's reads).
public export
data DeleteUse = NoDelete | Deletes

||| Whether every column of a table is named at once (a `*` over it), or only the columns the footprint lists.
public export
data RowUse = ByColumns | WholeRow

||| One table's use: the columns read (anywhere: a select list, a predicate, a join, an order, a key a write finds its
||| rows by, a RETURNING, a conflict target, a policy), inserted, updated, whether rows are deleted, and whether every
||| column is named at once.
public export
record ColumnUse where
  constructor MkColumnUse
  reads : TotalMap SqlIdent ()
  inserts : InsertUse
  updates : TotalMap SqlIdent ()
  deletes : DeleteUse
  rows : RowUse

||| A generation's footprint: each table it touches, once, by its qualified name.
public export
Footprint : Type
Footprint = TotalMap QualIdent ColumnUse

||| The footprint of no SQL.
export
emptyFootprint : Footprint
emptyFootprint = emptyMap

untouched : ColumnUse
untouched = MkColumnUse emptyMap NoInsert emptyMap NoDelete ByColumns

-- One table's use changed by `f`, the table entered when first named.
touch : QualIdent -> (ColumnUse -> ColumnUse) -> Footprint -> Footprint
touch t f fp = insertMap t (f (lookupElim untouched id (lookupMap t fp))) fp

readCol : QualIdent -> SqlIdent -> Footprint -> Footprint
readCol t c = touch t (\u => { reads $= insertMap c () } u)

updateCol : QualIdent -> SqlIdent -> Footprint -> Footprint
updateCol t c = touch t (\u => { updates $= insertMap c () } u)

insertCols : QualIdent -> List1 SqlIdent -> Footprint -> Footprint
insertCols t cs = touch t (\u => { inserts := Inserts (foldl (\m, c => insertMap c () m) (namedOf u.inserts) (forget cs)) } u)
  where
    namedOf : InsertUse -> TotalMap SqlIdent ()
    namedOf NoInsert = emptyMap
    namedOf (Inserts m) = m

deleteRows : QualIdent -> Footprint -> Footprint
deleteRows t = touch t (\u => { deletes := Deletes } u)

wholeRow : QualIdent -> Footprint -> Footprint
wholeRow t = touch t (\u => { rows := WholeRow } u)

||| Two footprints as one.
export
unionFootprint : Footprint -> Footprint -> Footprint
unionFootprint a b = foldl (\m, (t, u) => touch t (both u) m) a (mapToList b)
  where
    keys : TotalMap SqlIdent () -> TotalMap SqlIdent () -> TotalMap SqlIdent ()
    keys x y = foldl (\m, (k, _) => insertMap k () m) x (mapToList y)
    both : ColumnUse -> ColumnUse -> ColumnUse
    both v w = MkColumnUse (keys w.reads v.reads)
      (case (w.inserts, v.inserts) of
         (NoInsert, i) => i
         (i, NoInsert) => i
         (Inserts x, Inserts y) => Inserts (keys x y))
      (keys w.updates v.updates)
      (case (w.deletes, v.deletes) of { (NoDelete, NoDelete) => NoDelete; _ => Deletes })
      (case (w.rows, v.rows) of { (ByColumns, ByColumns) => ByColumns; _ => WholeRow })

-- What an alias in scope names: a base table, or a relation derived inside the statement (a CTE, a subquery, an
-- unnest, a function's rows), whose columns belong to no table.
data Scope = Base QualIdent | Derived

-- The scope a statement is read in: its aliases, innermost first (a correlated subquery sees its outer aliases), and
-- the table an unqualified column names (a DML target, a policy's table), or none.
record Env where
  constructor MkEnv
  aliases : List (SqlIdent, Scope)
  target : Scope

top : Env
top = MkEnv [] Derived

scopeOf : SqlIdent -> List (SqlIdent, Scope) -> Scope
scopeOf _ [] = Derived
scopeOf a ((b, s) :: rest) = if a == b then s else scopeOf a rest

qualified : Env -> SqlIdent -> SqlIdent -> Footprint -> Footprint
qualified env a c fp = case scopeOf a env.aliases of
  Base t => readCol t c fp
  Derived => fp

unqualified : Env -> SqlIdent -> Footprint -> Footprint
unqualified env c fp = case env.target of
  Base t => readCol t c fp
  Derived => fp

-- The aliases a FROM item brings into scope.
mutual
  bound : FromItem ar -> List (SqlIdent, Scope)
  bound (FromTable t a) = [(a, Base (objIdent t))]
  bound (FromCte _ a) = [(a, Derived)]
  bound (FromSubquery _ _ a) = [(a, Derived)]
  bound (FromUnnest _ a _) = [(a, Derived)]
  bound (FromSnapshotXip _ a _) = [(a, Derived)]
  bound (FromOwnedOutside _ a _) = [(a, Derived)]
  bound (FromLargeObjects a _ _) = [(a, Derived)]
  bound (FromInstallerRole a _ _) = [(a, Derived)]
  bound (FromUnadministered _ a _) = [(a, Derived)]
  bound (FromExtensionsAbsent _ a _ _) = [(a, Derived)]
  bound (FromInstalled _ _ a _) = [(a, Derived)]
  bound (FromRowsFrom _ _ a) = [(a, Derived)]
  bound (FromJoin _ l r) = bound l ++ bound r

  boundAll : List (FromItem ar) -> List (SqlIdent, Scope)
  boundAll [] = []
  boundAll (f :: fs) = bound f ++ boundAll fs

-- A core's FROM list.
coreFrom : SelectCore ar -> List (FromItem ar)
coreFrom (MkSelectCore _ _ from _ _ _) = from

-- The base tables a FROM list reads whole (`*`).
basesOf : List (SqlIdent, Scope) -> List QualIdent
basesOf [] = []
basesOf ((_, Base t) :: rest) = t :: basesOf rest
basesOf ((_, Derived) :: rest) = basesOf rest

-- A single-argument walk step: keeping Env and Footprint inside the returned record leaves every mutually recursive
-- function below with one structural AST argument, so totality checks in O(n) rather than expanding call matrices.
record Step where
  constructor MkStep
  run : Env -> Footprint -> Footprint

record BasesStep where
  constructor MkBasesStep
  runBases : Env -> List QualIdent -> Footprint -> Footprint

record TargetStep where
  constructor MkTargetStep
  runTarget : Env -> QualIdent -> Footprint -> Footprint

record SourceStep where
  constructor MkSourceStep
  runSource : Env -> Env -> Footprint -> Footprint

noop : Step
noop = MkStep (\_, fp => fp)

seq : Step -> Step -> Step
seq a b = MkStep (\env, fp => b.run env (a.run env fp))

withEnv : (Env -> Env) -> Step -> Step
withEnv f s = MkStep (\env, fp => s.run (f env) fp)

conflictTarget : ConflictTarget -> TargetStep
conflictTarget (ConflictCols (c ::: cs)) = MkTargetStep (\_, t, fp => foldl (\m, x => readCol t x m) fp (c :: cs))
conflictTarget (ConflictConstraint _) = MkTargetStep (\_, _, fp => fp)

mutual
  sExpr : SqlExpr ar n -> Step
  sExpr (ELit _) = noop
  sExpr (EParam _) = noop
  sExpr (ECol a c) = MkStep (\env, fp => qualified env a c fp)
  sExpr (EUnqualCol c) = MkStep (\env, fp => unqualified env c fp)
  sExpr (EVar _) = noop
  sExpr EDomainValue = noop
  sExpr ESessionUser = noop
  sExpr (EExcluded c) = MkStep (\env, fp => unqualified env c fp)
  sExpr (EFieldAccess e _) = sExpr e
  sExpr (ESumArm e _) = sExpr e
  sExpr (EUnOp _ e) = sExpr e
  sExpr (EBinOp _ a b) = seq (sExpr a) (sExpr b)
  sExpr (ECast e _) = sExpr e
  sExpr (EFnCall _ as) = sExprs as
  sExpr (ESetConfig _ _ e) = sExpr e
  sExpr (ECurrentSetting _) = noop
  sExpr (ECurrentSettingMissingOk _) = noop
  sExpr EAggCountStar = noop
  sExpr (EAggNullable (AggUnary _ _ a os)) = seq (sExpr a) (sOrders os)
  sExpr (EAggOfGroup (AggUnary _ _ a os)) = seq (sExpr a) (sOrders os)
  sExpr (ECoalesce a b) = seq (sExpr a) (sExpr b)
  sExpr (ECase ((c, v) ::: ws) e) = seq (seq (sExpr c) (sExpr v)) (seq (sWhens ws) (sExpr e))
  sExpr (ECaseSimple x ((c, v) ::: ws) e) = seq (sExpr x) (seq (seq (sExpr c) (sExpr v)) (seq (sWhens ws) (sExpr e)))
  sExpr (EArray _ es) = sExprs es
  sExpr (ERow (e ::: es)) = seq (sExpr e) (sExprs es)
  sExpr (EArraySubquery q) = sSelect q
  sExpr (EEqAny a b) = seq (sExpr a) (sExpr b)
  sExpr (EInList a (b ::: bs)) = seq (sExpr a) (seq (sExpr b) (sExprs bs))
  sExpr (EBetween a b c) = seq (sExpr a) (seq (sExpr b) (sExpr c))
  sExpr (EIsNfc e) = sExpr e
  sExpr (ERunning agg part (MkOrderItem oe _ ::: os)) = seq (sRunning agg) (seq (sExprs part) (seq (sExpr oe) (sOrders os)))
  sExpr (ERunningBefore agg part (MkOrderItem oe _ ::: os)) = seq (sRunning agg) (seq (sExprs part) (seq (sExpr oe) (sOrders os)))

  sRunning : RunningAgg ar -> Step
  sRunning RunCount = noop
  sRunning (RunSum e) = sExpr e
  sRunning (RunMax e) = sExpr e

  sExprs : List (SqlExpr ar NotNull) -> Step
  sExprs [] = noop
  sExprs (e :: es) = seq (sExpr e) (sExprs es)

  sExprsV : Vect k (SqlExpr ar NotNull) -> Step
  sExprsV [] = noop
  sExprsV (e :: es) = seq (sExpr e) (sExprsV es)

  sWhens : List (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Step
  sWhens [] = noop
  sWhens ((c, v) :: ws) = seq (seq (sExpr c) (sExpr v)) (sWhens ws)

  sOrders : List (OrderItem ar) -> Step
  sOrders [] = noop
  sOrders (MkOrderItem e _ :: os) = seq (sExpr e) (sOrders os)

  sConjunct : Conjunct ar -> Step
  sConjunct (Holds e) = sExpr e
  sConjunct (ExistsIn q) = sSelect q
  sConjunct (NotExistsIn q) = sSelect q
  sConjunct (AtOrPast _ (e ::: es) q) = seq (sExpr e) (seq (sExprs es) (sSelect q))

  sConjuncts : List (Conjunct ar) -> Step
  sConjuncts [] = noop
  sConjuncts (c :: cs) = seq (sConjunct c) (sConjuncts cs)

  sWhere : WhereClause ar -> Step
  sWhere NoWhere = noop
  sWhere (WhereExpr (c ::: cs)) = seq (sConjunct c) (sConjuncts cs)

  sLimit : LimitClause ar -> Step
  sLimit NoLimit = noop
  sLimit (LimitExpr e) = sExpr e

  sSelect : SelectStmt ar -> Step
  sSelect (MkSelectStmt cs (BodySingle c) os lim _) =
    let bs = boundAll (coreFrom c) in
    seq (sCtes cs) (seq (sCore c) (seq (withEnv (\e => { aliases $= (bs ++) } e) (sOrders os)) (sLimit lim)))
  sSelect (MkSelectStmt cs b _ lim _) =
    seq (sCtes cs) (seq (sSelectBody b) (sLimit lim))

  sCtes : List (Cte ar) -> Step
  sCtes [] = noop
  sCtes (MkCte _ _ _ b :: cs) = seq (sBody b) (sCtes cs)
  sCtes (MkLockCte _ (i ::: is) fr wh (MkOrderItem oe _ ::: os) _ _ :: cs) =
    let bs = boundAll fr
        bases = basesOf bs
        it1 = sItem i
        its = sItems is
        frS = sFroms fr
        whS = sWhere wh
        ordS = seq (sExpr oe) (sOrders os)
        rest = sCtes cs in
    MkStep (\env, fp =>
      let inner = { aliases $= (bs ++) } env in
      it1.runBases inner bases (its.runBases inner bases (frS.run env (whS.run inner (ordS.run inner (rest.run env fp))))))

  sSelectBody : SelectBody ar -> Step
  sSelectBody (BodySingle c) = sCore c
  sSelectBody (BodyUnion _ c (d ::: ds)) = seq (sCore c) (seq (sCore d) (sCores ds))

  sCores : List (SelectCore ar) -> Step
  sCores [] = noop
  sCores (c :: cs) = seq (sCore c) (sCores cs)

  sCore : SelectCore ar -> Step
  sCore (MkSelectCore _ (i ::: is) from w gs h) =
    let bs = boundAll from
        bases = basesOf bs
        it1 = sItem i
        its = sItems is
        frS = sFroms from
        wS = sWhere w
        gS = sExprs gs
        hS = sHaving h in
    MkStep (\env, fp =>
      let inner = { aliases $= (bs ++) } env in
      it1.runBases inner bases (its.runBases inner bases (frS.run env (wS.run inner (gS.run inner (hS.run inner fp))))))

  sHaving : HavingClause ar -> Step
  sHaving NoHaving = noop
  sHaving (HavingExpr e) = sExpr e

  sItemExpr : ItemExpr ar -> Step
  sItemExpr (ItemPlain e) = sExpr e
  sItemExpr (ItemMark q) = sSelect q
  sItemExpr (ItemNot x) = sItemExpr x
  sItemExpr (ItemAnd a b) = seq (sItemExpr a) (sItemExpr b)
  sItemExpr (ItemOr a b) = seq (sItemExpr a) (sItemExpr b)
  sItemExpr (ItemCase ((c, v) ::: ws) e) = seq (seq (sItemExpr c) (sItemExpr v)) (seq (sItemWhens ws) (sItemExpr e))

  sItemWhens : List (ItemExpr ar, ItemExpr ar) -> Step
  sItemWhens [] = noop
  sItemWhens ((c, v) :: ws) = seq (seq (sItemExpr c) (sItemExpr v)) (sItemWhens ws)

  sItems : List (SelectItem ar) -> BasesStep
  sItems [] = MkBasesStep (\_, _, fp => fp)
  sItems (i :: is) =
    let a = sItem i
        b = sItems is in
    MkBasesStep (\env, bases, fp => a.runBases env bases (b.runBases env bases fp))

  sItem : SelectItem ar -> BasesStep
  sItem (SelectExpr e _) = let s = sExpr e in MkBasesStep (\env, _, fp => s.run env fp)
  sItem (SelectTerm x _) = let s = sItemExpr x in MkBasesStep (\env, _, fp => s.run env fp)
  sItem SelectStar = MkBasesStep (\_, bases, fp => foldl (\m, t => wholeRow t m) fp bases)

  sFroms : List (FromItem ar) -> Step
  sFroms [] = noop
  sFroms (f :: fs) = seq (sFrom f) (sFroms fs)

  sFrom : FromItem ar -> Step
  sFrom (FromTable _ _) = noop
  sFrom (FromCte _ _) = noop
  sFrom (FromSubquery _ q _) = sSelect q
  sFrom (FromUnnest (a ::: as) _ _) = seq (sExpr a) (sExprs as)
  sFrom (FromSnapshotXip s _ _) = sExpr s
  sFrom (FromOwnedOutside _ _ _) = noop
  sFrom (FromLargeObjects _ _ _) = noop
  sFrom (FromInstallerRole _ _ _) = noop
  sFrom (FromUnadministered n _ _) = sExpr n
  sFrom (FromExtensionsAbsent _ _ _ _) = noop
  sFrom (FromInstalled _ as _ _) = sExprs as
  sFrom (FromRowsFrom _ as _) = sExprsV as
  sFrom j@(FromJoin (InnerJoin e) l r) =
    let bs = bound j in
    seq (withEnv (\env => { aliases $= (bs ++) } env) (sExpr e)) (seq (sFrom l) (sFrom r))
  sFrom (FromJoin CrossJoin l r) = seq (sFrom l) (sFrom r)

  sRows : List (List1 (SqlExpr ar NotNull)) -> Step
  sRows [] = noop
  sRows ((e ::: es) :: rs) = seq (seq (sExpr e) (sExprs es)) (sRows rs)

  sSet1 : SetAssign ar -> TargetStep
  sSet1 (MkSetAssign c e) = let s = sExpr e in MkTargetStep (\env, t, fp => updateCol t c (s.run env fp))

  sSets : List (SetAssign ar) -> TargetStep
  sSets [] = MkTargetStep (\_, _, fp => fp)
  sSets (s :: ss) =
    let a = sSet1 s
        b = sSets ss in
    MkTargetStep (\env, t, fp => a.runTarget env t (b.runTarget env t fp))

  sReturning : ReturningClause ar -> Step
  sReturning NoReturning = noop
  sReturning (ReturningItems _ (i ::: is)) =
    let a = sItem i
        b = sItems is in
    MkStep (\env, fp => a.runBases env [] (b.runBases env [] fp))

  sRowsReturning : RowsReturning ar -> BasesStep
  sRowsReturning NoRowsReturned = MkBasesStep (\_, _, fp => fp)
  sRowsReturning (ReturningRows (i ::: is)) =
    let a = sItem i
        b = sItems is in
    MkBasesStep (\env, bases, fp => a.runBases env bases (b.runBases env bases fp))

  sConflict : OnConflict ar -> TargetStep
  sConflict NoConflict = MkTargetStep (\_, _, fp => fp)
  sConflict ConflictSkip = MkTargetStep (\_, _, fp => fp)
  sConflict (ConflictNothing tg) = conflictTarget tg
  sConflict (ConflictUpdate tg (s ::: ss) w) =
    let tgS = conflictTarget tg
        s1 = sSet1 s
        ssS = sSets ss
        wS = sWhere w in
    MkTargetStep (\env, t, fp => tgS.runTarget env t (s1.runTarget env t (ssS.runTarget env t (wS.run env fp))))
  sConflict (ConflictDoSelect tg _) = conflictTarget tg

  sSource : InsertSource ar -> SourceStep
  sSource (InsertValues ((e ::: es) ::: rs)) =
    let s = seq (seq (sExpr e) (sExprs es)) (sRows rs) in
    MkSourceStep (\_, here, fp => s.run here fp)
  sSource (InsertSelect q) =
    let s = sSelect q in
    MkSourceStep (\outer, _, fp => s.run outer fp)

  sDmlWhere : DmlWhere ar -> Step
  sDmlWhere DmlNoWhere = noop
  sDmlWhere (DmlWhereExpr (c ::: cs)) = seq (sConjunct c) (sConjuncts cs)

  sBody : SqlBody ar -> Step
  sBody (BodySelect q) = sSelect q
  sBody (BodyInsert (MkInsertStmt cs tRef a cols src oc ret)) =
    let t = objIdent tRef
        csS = sCtes cs
        srcS = sSource src
        ocS = sConflict oc
        retS = sRowsReturning ret in
    MkStep (\env, fp =>
      let here = MkEnv ((a, Base t) :: env.aliases) (Base t) in
      csS.run env (insertCols t cols (srcS.runSource env here (ocS.runTarget here t (retS.runBases here [t] fp)))))
  sBody (BodyUpdate (MkUpdateStmt cs tRef a (s ::: ss) fs w ret)) =
    let t = objIdent tRef
        fBs = boundAll fs
        csS = sCtes cs
        s1 = sSet1 s
        ssS = sSets ss
        fsS = sFroms fs
        wS = sDmlWhere w
        retS = sReturning ret in
    MkStep (\env, fp =>
      let here = MkEnv ((a, Base t) :: fBs ++ env.aliases) (Base t) in
      csS.run env (s1.runTarget here t (ssS.runTarget here t (fsS.run env (wS.run here (retS.run here fp))))))
  sBody (BodyDelete (MkDeleteStmt cs tRef a us w ret)) =
    let t = objIdent tRef
        uBs = boundAll us
        csS = sCtes cs
        usS = sFroms us
        wS = sDmlWhere w
        retS = sRowsReturning ret in
    MkStep (\env, fp =>
      let here = MkEnv ((a, Base t) :: uBs ++ env.aliases) (Base t) in
      csS.run env (deleteRows t (usS.run env (wS.run here (retS.runBases here [t] fp)))))

expr : Env -> SqlExpr ar n -> Footprint -> Footprint
expr env e fp = (sExpr e).run env fp

||| A SELECT's footprint added to `fp`, its CTEs read in the scope it stands in (their columns belong to no table where
||| they are used).
export
select : Env -> SelectStmt ar -> Footprint -> Footprint
select env q fp = (sSelect q).run env fp

||| A statement's footprint added to `fp`: a DML statement's unqualified columns, EXCLUDED and conflict target are its
||| target table's.
export
body : Env -> SqlBody ar -> Footprint -> Footprint
body env b fp = (sBody b).run env fp

-- A PL/pgSQL statement's SQL.
mutual
  plStmt : PlStmt ev ar -> Footprint -> Footprint
  plStmt (PlRun b _ _) fp = body top b fp
  plStmt (PlAssign _ e) fp = expr top e fp
  plStmt (PlNative b _ _ (r ::: rs)) fp = body top b (foldl (\m, x => select top x.probe m) fp (r :: rs))
  plStmt (PlCheck c) fp = select top c.violation fp
  plStmt (PlKeyed b _ _ _ _) fp = body top b fp
  plStmt (PlFill f) fp = select top f.query fp
  plStmt (PlLoop (h ::: hs) ex ts) fp = plStmt h (plStmts hs (expr top ex.test (plStmts ts fp)))

  plStmts : List (PlStmt ev ar) -> Footprint -> Footprint
  plStmts [] fp = fp
  plStmts (s :: ss) fp = plStmt s (plStmts ss fp)

fnCheck : FnCheck ev ar -> Footprint -> Footprint
fnCheck (RunCheck c) fp = select top c.violation fp
fnCheck (JudgeCheck _ _ call) fp = expr top call fp

mutual
  backChild : BackChild ev ar -> Footprint -> Footprint
  backChild (MkBackChild _ q _ _ _ kids) fp = select top q (backChildren kids fp)

  backChildren : List (BackChild ev ar) -> Footprint -> Footprint
  backChildren [] fp = fp
  backChildren (k :: ks) fp = backChild k (backChildren ks fp)

backOut : BackOut ev ar -> Footprint -> Footprint
backOut b fp = select top b.query (backChildren b.children fp)

-- A write or apply function's body: its reads before the lock, the lock keys' reads, its statements, its checks and
-- what it answers.
fnBody : FnBody lockEv path ar -> Footprint -> Footprint
fnBody b fp =
  let fp0 = foldl (\m, g => expr top g m) fp b.gates
      fp1 = foldl (\m, r => select top r.query m) fp0 b.before
      fp2 = foldl (\m, k => select top k.keys m) fp1 b.lock.keys
      fp3 = plStmts b.statements fp2
      fp4 = foldl (\m, c => fnCheck c m) fp3 b.checks in
  case b.result of
    ReturnsOut bs => foldl (\m, o => backOut o m) fp4 bs
    ReturnsTable _ q _ => select top q fp4

-- A policy's clauses: their columns are its table's.
policy : RlsPolicyObj -> Footprint -> Footprint
policy (MkRlsPolicyObj _ t _ _ _ _ cl) fp =
  let env = MkEnv [] (Base t) in
  case cl of
    SelectUsing u => expr env u fp
    InsertCheck k => expr env k fp
    UpdateUsingCheck u k => expr env u (expr env k fp)
    DeleteUsing u => expr env u fp

||| The footprint of one installed object: a write or apply function's body, an SQL function's body, a view's query, a
||| policy's clauses. Every other object runs no statement of a generation's own.
export
objectFootprint : DbObject lockEv -> Footprint -> Footprint
objectFootprint (DbWriteFunction w) fp = fnBody (writeSpec w).body fp
objectFootprint (DbFunction f) fp = case fnSource f of
  SqlSource b _ => body top b fp
  JudgeSource q _ _ => select top q fp
  MaintainSource m _ => foldl (\acc, (b, _, _) => body top b acc) fp (forget m.statements)
  _ => fp
objectFootprint (DbView v) fp = select top v.query fp
objectFootprint (DbRlsPolicy p) fp = policy p fp
objectFootprint _ fp = fp

||| The footprint of one prepared statement a login sends.
export
stmtFootprint : Stmt ev -> Footprint -> Footprint
stmtFootprint s fp = let (_ ** b) = stmtBody s in body top b fp

||| A generation's footprint: every statement its logins send and every object it installs.
export
generationFootprint : List (Stmt ev) -> List (DbObject lockEv) -> Footprint
generationFootprint ss os = foldl (\m, o => objectFootprint o m) (foldl (\m, s => stmtFootprint s m) emptyFootprint ss) os

||| One table's use in a footprint.
export
useOf : QualIdent -> Footprint -> ColumnUse
useOf t fp = lookupElim untouched id (lookupMap t fp)
