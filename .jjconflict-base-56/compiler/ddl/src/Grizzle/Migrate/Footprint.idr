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
  bound (FromTable t a) = [(a, Base t)]
  bound (FromCte _ a) = [(a, Derived)]
  bound (FromSubquery _ _ a) = [(a, Derived)]
  bound (FromUnnest _ a _) = [(a, Derived)]
  bound (FromSnapshotXip _ a _) = [(a, Derived)]
  bound (FromOwnedOutside _ a _) = [(a, Derived)]
  bound (FromInstalled _ _ a _) = [(a, Derived)]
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

mutual
  expr : Env -> SqlExpr ar n -> Footprint -> Footprint
  expr _ (ELit _) fp = fp
  expr _ (EParam _) fp = fp
  expr env (ECol a c) fp = qualified env a c fp
  expr env (EUnqualCol c) fp = unqualified env c fp
  expr _ (EVar _) fp = fp
  expr _ EDomainValue fp = fp
  expr _ ESessionUser fp = fp
  expr env (EExcluded c) fp = unqualified env c fp
  expr env (EFieldAccess e _) fp = expr env e fp
  expr env (EUnOp _ e) fp = expr env e fp
  expr env (EBinOp _ a b) fp = expr env a (expr env b fp)
  expr env (ECast e _) fp = expr env e fp
  expr env (EFnCall _ as) fp = exprs env as fp
  expr env (ESetConfig _ _ e) fp = expr env e fp
  expr _ (ECurrentSetting _) fp = fp
  expr _ (ECurrentSettingMissingOk _) fp = fp
  expr _ EAggCountStar fp = fp
  expr env (EAggNullable (AggUnary _ _ a os)) fp = expr env a (orders env os fp)
  expr env (ECoalesce a b) fp = expr env a (expr env b fp)
  expr env (ECase (w ::: ws) e) fp = when1 env w (whens env ws (expr env e fp))
  expr env (ECaseSimple x (w ::: ws) e) fp = expr env x (when1 env w (whens env ws (expr env e fp)))
  expr env (EArray _ es) fp = exprs env es fp
  expr env (ERow (e ::: es)) fp = expr env e (exprs env es fp)
  expr env (EArraySubquery q) fp = select env q fp
  expr env (EExists q) fp = select env q fp
  expr env (ENotExists q) fp = select env q fp
  expr env (EEqAny a b) fp = expr env a (expr env b fp)
  expr env (EInList a (b ::: bs)) fp = expr env a (expr env b (exprs env bs fp))
  expr env (EBetween a b c) fp = expr env a (expr env b (expr env c fp))
  expr env (EIsNfc e) fp = expr env e fp

  exprs : Env -> List (SqlExpr ar NotNull) -> Footprint -> Footprint
  exprs _ [] fp = fp
  exprs env (e :: es) fp = expr env e (exprs env es fp)

  whens : Env -> List (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Footprint -> Footprint
  whens _ [] fp = fp
  whens env (w :: ws) fp = when1 env w (whens env ws fp)

  when1 : Env -> (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Footprint -> Footprint
  when1 env (c, v) fp = expr env c (expr env v fp)

  orders : Env -> List (OrderItem ar) -> Footprint -> Footprint
  orders _ [] fp = fp
  orders env (MkOrderItem e _ :: os) fp = expr env e (orders env os fp)

  whereOf : Env -> WhereClause ar -> Footprint -> Footprint
  whereOf _ NoWhere fp = fp
  whereOf env (WhereExpr e) fp = expr env e fp

  -- A SELECT, its CTEs read in the scope it stands in (their columns belong to no table where they are used).
  export
  select : Env -> SelectStmt ar -> Footprint -> Footprint
  select env (MkSelectStmt cs (BodySingle c) os lim _) fp =
    ctes env cs (core env c (orders ({ aliases $= (boundAll (coreFrom c) ++) } env) os (limitOf env lim fp)))
  select env (MkSelectStmt cs b os lim _) fp = ctes env cs (selectBody env b (limitOf env lim fp))

  -- A LIMIT's expression; ORDER BY of a single core is read in that core's scope, of a union over its output columns.
  limitOf : Env -> LimitClause ar -> Footprint -> Footprint
  limitOf _ NoLimit fp = fp
  limitOf env (LimitExpr e) fp = expr env e fp

  ctes : Env -> List (Cte ar) -> Footprint -> Footprint
  ctes _ [] fp = fp
  ctes env (MkCte _ _ _ b :: cs) fp = body env b (ctes env cs fp)

  selectBody : Env -> SelectBody ar -> Footprint -> Footprint
  selectBody env (BodySingle c) fp = core env c fp
  selectBody env (BodyUnion _ c (d ::: ds)) fp = core env c (core env d (cores env ds fp))

  cores : Env -> List (SelectCore ar) -> Footprint -> Footprint
  cores _ [] fp = fp
  cores env (c :: cs) fp = core env c (cores env cs fp)

  core : Env -> SelectCore ar -> Footprint -> Footprint
  core env (MkSelectCore _ (i ::: is) from w gs h) fp =
    let inner = { aliases $= (boundAll from ++) } env in
    item inner (basesOf (boundAll from)) i (items inner (basesOf (boundAll from)) is (froms env from (whereOf inner w (exprs inner gs (having inner h fp)))))

  having : Env -> HavingClause ar -> Footprint -> Footprint
  having _ NoHaving fp = fp
  having env (HavingExpr e) fp = expr env e fp

  items : Env -> List QualIdent -> List (SelectItem ar) -> Footprint -> Footprint
  items _ _ [] fp = fp
  items env bases (i :: is) fp = item env bases i (items env bases is fp)

  item : Env -> List QualIdent -> SelectItem ar -> Footprint -> Footprint
  item env _ (SelectExpr e _) fp = expr env e fp
  item _ bases SelectStar fp = foldl (\m, t => wholeRow t m) fp bases

  -- A FROM list: a subquery and a function's arguments read in the scope outside it, a join's condition inside it.
  froms : Env -> List (FromItem ar) -> Footprint -> Footprint
  froms _ [] fp = fp
  froms env (f :: fs) fp = from env f (froms env fs fp)

  from : Env -> FromItem ar -> Footprint -> Footprint
  from _ (FromTable _ _) fp = fp
  from _ (FromCte _ _) fp = fp
  from env (FromSubquery _ q _) fp = select env q fp
  from env (FromUnnest (a ::: as) _ _) fp = expr env a (exprs env as fp)
  from env (FromSnapshotXip s _ _) fp = expr env s fp
  from _ (FromOwnedOutside _ _ _) fp = fp
  from env (FromInstalled _ as _ _) fp = exprs env as fp
  from env j@(FromJoin (InnerJoin e) l r) fp =
    expr ({ aliases $= (bound j ++) } env) e (from env l (from env r fp))
  from env (FromJoin CrossJoin l r) fp = from env l (from env r fp)

  rows : Env -> List (List1 (SqlExpr ar NotNull)) -> Footprint -> Footprint
  rows _ [] fp = fp
  rows env (r :: rs) fp = row env r (rows env rs fp)

  sets : Env -> QualIdent -> List (SetAssign ar) -> Footprint -> Footprint
  sets _ _ [] fp = fp
  sets env t (s :: ss) fp = set1 env t s (sets env t ss fp)

  set1 : Env -> QualIdent -> SetAssign ar -> Footprint -> Footprint
  set1 env t (MkSetAssign c e) fp = updateCol t c (expr env e fp)

  returning : Env -> ReturningClause ar -> Footprint -> Footprint
  returning _ NoReturning fp = fp
  returning env (ReturningItems _ (i ::: is)) fp = item env [] i (items env [] is fp)

  rowsReturning : Env -> List QualIdent -> RowsReturning ar -> Footprint -> Footprint
  rowsReturning _ _ NoRowsReturned fp = fp
  rowsReturning env bases (ReturningRows (i ::: is)) fp = item env bases i (items env bases is fp)

  conflict : Env -> QualIdent -> OnConflict ar -> Footprint -> Footprint
  conflict _ _ NoConflict fp = fp
  conflict env t (ConflictNothing tg) fp = target env t tg fp
  conflict env t (ConflictUpdate tg (s ::: ss) w) fp = target env t tg (set1 env t s (sets env t ss (whereOf env w fp)))
  conflict env t (ConflictDoSelect tg _) fp = target env t tg fp

  target : Env -> QualIdent -> ConflictTarget -> Footprint -> Footprint
  target _ t (ConflictCols (c ::: cs)) fp = foldl (\m, x => readCol t x m) fp (c :: cs)
  target _ _ (ConflictConstraint _) fp = fp

  -- An INSERT's rows read in its own scope; its SELECT in the scope the statement stands in.
  source : Env -> Env -> InsertSource ar -> Footprint -> Footprint
  source _ here (InsertValues (r ::: rs)) fp = row here r (rows here rs fp)
  source outer _ (InsertSelect q) fp = select outer q fp

  row : Env -> List1 (SqlExpr ar NotNull) -> Footprint -> Footprint
  row env (e ::: es) fp = expr env e (exprs env es fp)

  dmlWhere : Env -> DmlWhere ar -> Footprint -> Footprint
  dmlWhere _ DmlNoWhere fp = fp
  dmlWhere env (DmlWhereExpr e) fp = expr env e fp

  ||| A statement's footprint added to `fp`: a DML statement's unqualified columns, EXCLUDED and conflict target are its
  ||| target table's.
  export
  body : Env -> SqlBody ar -> Footprint -> Footprint
  body env (BodySelect q) fp = select env q fp
  body env (BodyInsert (MkInsertStmt cs t a cols src oc ret)) fp =
    let here = MkEnv ((a, Base t) :: env.aliases) (Base t) in
    ctes env cs (insertCols t cols (source env here src (conflict here t oc (rowsReturning here [t] ret fp))))
  body env (BodyUpdate (MkUpdateStmt cs t a (s ::: ss) fs w ret)) fp =
    let here = MkEnv ((a, Base t) :: boundAll fs ++ env.aliases) (Base t) in
    ctes env cs (set1 here t s (sets here t ss (froms env fs (dmlWhere here w (returning here ret fp)))))
  body env (BodyDelete (MkDeleteStmt cs t a us w ret)) fp =
    let here = MkEnv ((a, Base t) :: boundAll us ++ env.aliases) (Base t) in
    ctes env cs (deleteRows t (froms env us (dmlWhere here w (rowsReturning here [t] ret fp))))

-- A PL/pgSQL statement's SQL.
plStmt : PlStmt ar -> Footprint -> Footprint
plStmt (PlRun _ b _) fp = body top b fp
plStmt (PlUpdateOldNew _ u _ _ _ _) fp = body top (BodyUpdate u) fp
plStmt (PlAssign _ e) fp = expr top e fp
plStmt (PlNative _ b _ (r ::: rs)) fp = body top b (foldl (\m, x => select top x.probe m) fp (r :: rs))
plStmt (PlCheck c) fp = select top c.violation fp
plStmt (PlKeyed _ b _ _ _) fp = body top b fp

-- A write or apply function's body: its reads before the lock, the lock keys' reads, its statements, its checks and
-- what it answers.
fnBody : FnBody lockEv path ar -> Footprint -> Footprint
fnBody b fp =
  let fp1 = foldl (\m, r => select top r.query m) fp b.before
      fp2 = foldl (\m, k => select top k.keys m) fp1 b.lock.keys
      fp3 = foldl (\m, s => plStmt s m) fp2 b.statements
      fp4 = foldl (\m, c => select top c.violation m) fp3 b.checks in
  case b.result of
    ReturnsValue e _ => expr top e fp4
    ReturnsQuery _ q _ => select top q fp4
    _ => fp4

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
