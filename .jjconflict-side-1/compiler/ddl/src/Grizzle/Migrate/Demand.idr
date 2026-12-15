<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The lock demand of a migration's transaction: the objects it holds a lock-table entry for, counted from its
||| statements before any runs, so `grizzle migrate` refuses a transaction the server's lock table cannot hold
||| (PostgreSQL 19 sizes it once, at max_locks_per_transaction × (MaxBackends + max_prepared_transactions) objects for
||| every transaction at once, lock.c NLOCKENTS; one entry per locked object whatever its modes; a transaction past it
||| is refused with 53200 and rolls back).
|||
||| Every statement's footprint is an upper bound of what any of its paths locks and keeps (REL_19_0), carried as the
||| objects themselves, so a transaction's demand is the number of distinct objects of its statements:
|||
||| - the relation it creates, writes, rewrites, alters or drops; its row type and that type's array type where it
|||   creates or drops a table; its constraints (one NOT NULL per column among them) where it creates or drops the
|||   table or changes a column's type (dependency.c AcquireDeletionLock over each dropped constraint, re-added after);
||| - TOAST: a table with a column whose values may be stored out of line has a TOAST table and its index, which a
|||   create makes, a write that stores or deletes an out-of-line value keeps (toast_internals.c toast_save_datum,
|||   toast_delete_datum), a rewrite copies and a drop takes with it; every such statement on a TOAST-bearing table
|||   counts both, whatever rows it writes (the bound holds without knowing the rows' widths, so a domain or CHECK
|||   that widens or narrows a byte bound never changes it);
||| - indexes: every index of a table a statement updates, deletes from, rewrites, alters the type of a column of,
|||   or drops (the planner opens them, plancat.c get_relation_info; a rebuild or drop takes them);
||| - a rewrite's transient heap, its TOAST relations and row type (cluster.c make_new_heap, finish_heap_swap);
||| - the objects a written catalog row depends on (pg_depend.c recordMultipleDependencies locks each unpinned one),
|||   and the relations a body or query the statement analyses or runs reads (a SQL function's body, a view's query,
|||   a policy's expressions): the function-body reach;
||| - a system catalog's TOAST relation and its index where the statement stores or deletes a long datum (a function's
|||   body in pg_proc, a view's rule in pg_rewrite, an expression in pg_constraint, pg_attrdef or pg_policy).
module Grizzle.Migrate.Demand

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms

%default total

||| Whether a table has a TOAST table: some column of it may be stored out of line (a varlena type of no typmod
||| bound, such as text, bytea, numeric, jsonb or an array; toasting.c needs_toast_table).
public export
data Toast = Toasted | Untoasted

||| A table as a statement's locks reach it: its name, its TOAST, how many indexes and constraints it has (its NOT NULL
||| constraints counted: PostgreSQL 19 stores one per column in pg_constraint).
public export
record TableFacts where
  constructor MkTableFacts
  name        : QualIdent
  toast       : Toast
  indexes     : Nat
  constraints : Nat

||| A system catalog whose TOAST relation a statement's long datum lands in.
public export
data Catalog = PgProc | PgRewrite | PgConstraint | PgAttrdef | PgPolicy | PgTrigger | PgStatistic

||| One object a transaction holds a lock-table entry for.
public export
data LockedObject : Type where
  Relation       : QualIdent -> LockedObject
  RowTypeOf      : QualIdent -> LockedObject
  ArrayTypeOf    : QualIdent -> LockedObject
  ConstraintOf   : QualIdent -> Nat -> LockedObject
  ToastOf        : QualIdent -> LockedObject
  ToastIndexOf   : QualIdent -> LockedObject
  IndexOf        : QualIdent -> Nat -> LockedObject
  TransientOf    : QualIdent -> LockedObject
  TransientToastOf      : QualIdent -> LockedObject
  TransientToastIndexOf : QualIdent -> LockedObject
  TransientRowTypeOf    : QualIdent -> LockedObject
  Dependency     : ObjKey -> LockedObject
  CatalogToast   : Catalog -> LockedObject
  CatalogToastIndex : Catalog -> LockedObject

public export
catalogNumber : Catalog -> Nat
catalogNumber PgProc = 0
catalogNumber PgRewrite = 1
catalogNumber PgConstraint = 2
catalogNumber PgAttrdef = 3
catalogNumber PgPolicy = 4
catalogNumber PgTrigger = 5
catalogNumber PgStatistic = 6

public export
qualKey : QualIdent -> List String
qualKey q = [identText q.schema, identText q.name]

||| A text key per object, so a transaction's objects are counted once each.
public export
objectKey : LockedObject -> List String
objectKey (Relation q) = "relation" :: qualKey q
objectKey (RowTypeOf q) = "rowtype" :: qualKey q
objectKey (ArrayTypeOf q) = "arraytype" :: qualKey q
objectKey (ConstraintOf q n) = "constraint" :: show n :: qualKey q
objectKey (ToastOf q) = "toast" :: qualKey q
objectKey (ToastIndexOf q) = "toastindex" :: qualKey q
objectKey (IndexOf q n) = "index" :: show n :: qualKey q
objectKey (TransientOf q) = "transient" :: qualKey q
objectKey (TransientToastOf q) = "transienttoast" :: qualKey q
objectKey (TransientToastIndexOf q) = "transienttoastindex" :: qualKey q
objectKey (TransientRowTypeOf q) = "transientrowtype" :: qualKey q
objectKey (Dependency k) = "dependency" :: show (objClassTag k.objClass) :: k.parts
objectKey (CatalogToast c) = ["catalogtoast", show (catalogNumber c)]
objectKey (CatalogToastIndex c) = ["catalogtoastindex", show (catalogNumber c)]

||| What a statement is about, for its footprint: its kind, the table of each subject its row locks (with that table's
||| facts), and what its catalog rows depend on and its bodies and queries read.
public export
record StatementFacts where
  constructor MkStatementFacts
  kind   : DdlOpKind
  tables : List (LockSubject, TableFacts)
  reach  : List ObjKey

public export
toastOf : TableFacts -> List LockedObject
toastOf t = case t.toast of
  Toasted   => [ToastOf t.name, ToastIndexOf t.name]
  Untoasted => []

public export
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The lock demand of a migration's transaction: the objects it holds a lock-table entry for when it commits, counted
||| from the objects it creates before any statement runs, so `grizzle migrate` refuses, before BEGIN, a transaction its
||| share of the server's lock table cannot hold (Grizzle.LockTable: a transaction's share is max_locks_per_transaction)
||| and a cluster is sized by it, never by a typed number.
|||
||| The count is the transaction's distinct lock tags, each counted as an entry of the shared table as if none took a
||| fast-path slot (PostgreSQL 19 lock.c: a weak relation lock takes a slot only while its group, of
||| FastPathLockGroupsPerBackend sized from max_locks_per_transaction, has room and no strong lock stands in its
||| partition, which a transaction creating relations of run-time OIDs decides at run time), so it bounds the entries
||| from above, and on stock PostgreSQL 19.0 it is exactly the migrating backend's pg_locks rows before COMMIT, one a lock
||| tag (test/pg/cli/migration-locks.test.ts).
|||
||| What each created object keeps locked, as PostgreSQL 19.0 holds it to the end of the transaction (observed on stock
||| 19.0, one statement at a time; pg_depend.c recordMultipleDependencies locks every unpinned object a new catalog row
||| depends on):
|||
||| - a table: its relation, its row type, its schema, each key's constraint and its index (the primary key and every
|||   UNIQUE key; NOT NULL and CHECK constraints keep none), its TOAST table and that table's index where its columns
|||   need one (heapam_handler.c heapam_relation_needs_toast_table), and every user type a column is of;
||| - a domain: its type and schema; a composite type: its type, its relation and its schema, and every user type a
|||   field is of; a view: its relation, its row type and its schema;
||| - an index: its relation; a foreign key: its constraint;
||| - a function: itself, its schema, PL/pgSQL (an unpinned language) where it is PL/pgSQL, every user type its
|||   signature names (an array of one names the array type), and pg_proc's TOAST table and index where its definition
|||   passes the tuple threshold (heaptoast.h TOAST_TUPLE_THRESHOLD, 2,032 bytes);
||| - a role: itself, pg_authid and pg_auth_members (CREATE ROLE grants its creator ADMIN over it), and
|||   pg_db_role_setting where it carries settings (a login);
||| - CONNECT on the database: the database, and what its DO block's check reads (pg_database, pg_roles over pg_authid
|||   and pg_db_role_setting, and every index of each: the planner opens them, plancat.c get_relation_info);
||| - large-object writes revoked from PUBLIC: each revoked function;
||| - an extension the migration creates (btree_gist, on a database without it): every object its script creates
|||   (Grizzle.PgAxiom's AxExtensionLocks), its schema and pg_description;
||| - grants, memberships, row security and policies: nothing new (each names objects the transaction already holds);
||| - the transaction itself: its transaction id and its virtual transaction id.
module Grizzle.Migrate.Demand

import Data.List
import Data.List1
import Data.Nat
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Name
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print

%default total

||| A system relation a statement keeps locked, by its catalog name.
public export
data SystemRelation
  = PgAuthid | PgAuthMembers | PgDbRoleSetting | PgDescription | PgDatabase | PgDatabaseDatnameIndex
  | PgDatabaseOidIndex | PgAuthidRolnameIndex | PgAuthidOidIndex | PgDbRoleSettingIndex | PgRoles
  | PgProcToast | PgProcToastIndex
  | PgNamespace | PgNamespaceNspnameIndex | PgNamespaceOidIndex | PgClass | PgClassOidIndex | PgClassRelnameNspIndex
  | PgClassTblspcRelfilenodeIndex | PgProc | PgProcOidIndex | PgProcPronameArgsNspIndex | PgType | PgTypeOidIndex
  | PgTypeTypnameNspIndex | PgDepend | PgDependDependerIndex | PgDependReferenceIndex | PgExtension | PgExtensionOidIndex
  | PgExtensionNameIndex

systemTag : SystemRelation -> Nat
systemTag PgAuthid = 0
systemTag PgAuthMembers = 1
systemTag PgDbRoleSetting = 2
systemTag PgDescription = 3
systemTag PgDatabase = 4
systemTag PgDatabaseDatnameIndex = 5
systemTag PgDatabaseOidIndex = 6
systemTag PgAuthidRolnameIndex = 7
systemTag PgAuthidOidIndex = 8
systemTag PgDbRoleSettingIndex = 9
systemTag PgRoles = 10
systemTag PgProcToast = 11
systemTag PgProcToastIndex = 12
systemTag PgNamespace = 13
systemTag PgNamespaceNspnameIndex = 14
systemTag PgNamespaceOidIndex = 15
systemTag PgClass = 16
systemTag PgClassOidIndex = 17
systemTag PgClassRelnameNspIndex = 18
systemTag PgClassTblspcRelfilenodeIndex = 19
systemTag PgProc = 20
systemTag PgProcOidIndex = 21
systemTag PgProcPronameArgsNspIndex = 22
systemTag PgType = 23
systemTag PgTypeOidIndex = 24
systemTag PgTypeTypnameNspIndex = 25
systemTag PgDepend = 26
systemTag PgDependDependerIndex = 27
systemTag PgDependReferenceIndex = 28
systemTag PgExtension = 29
systemTag PgExtensionOidIndex = 30
systemTag PgExtensionNameIndex = 31

||| One lock tag a migration's transaction holds at its commit.
public export
data LockTag : Type where
  HeldRelation   : QualIdent -> LockTag
  HeldToast      : QualIdent -> LockTag
  HeldToastIndex : QualIdent -> LockTag
  HeldType       : QualIdent -> LockTag
  HeldArrayType  : QualIdent -> LockTag
  ||| pgvector's `vector` type and its array type, of the extension a superuser created before the migration.
  HeldVectorType : LockTag
  HeldVectorArrayType : LockTag
  HeldConstraint : QualIdent -> SqlIdent -> LockTag
  HeldNamespace  : SqlIdent -> LockTag
  HeldFunction   : QualIdent -> LockTag
  HeldRole       : SqlIdent -> LockTag
  HeldLanguagePlPgSql : LockTag
  HeldDatabase   : LockTag
  HeldSystem     : SystemRelation -> LockTag
  HeldLargeObjectFn : RevokedFn -> LockTag
  ||| The i-th object an extension's script creates.
  HeldExtensionObject : Extension -> Nat -> LockTag
  HeldTransactionId : LockTag
  HeldVirtualTransactionId : LockTag

revokedTag : RevokedFn -> Nat
revokedTag LoCreate = 0
revokedTag LoCreat = 1
revokedTag LoFromBytea = 2
revokedTag LoWrite = 3
revokedTag LoPut = 4
revokedTag LoTruncate = 5
revokedTag LoTruncate64 = 6
revokedTag LoUnlink = 7
revokedTag LoImport = 8
revokedTag LoImportOid = 9

extensionTag : Extension -> Nat
extensionTag BtreeGist = 0
extensionTag PgVector = 1

heldTag : LockTag -> Nat
heldTag (HeldRelation _) = 0
heldTag (HeldToast _) = 1
heldTag (HeldToastIndex _) = 2
heldTag (HeldType _) = 3
heldTag (HeldArrayType _) = 4
heldTag (HeldConstraint _ _) = 5
heldTag (HeldNamespace _) = 6
heldTag (HeldFunction _) = 7
heldTag (HeldRole _) = 8
heldTag HeldLanguagePlPgSql = 9
heldTag HeldDatabase = 10
heldTag (HeldSystem _) = 11
heldTag (HeldLargeObjectFn _) = 12
heldTag (HeldExtensionObject _ _) = 13
heldTag HeldTransactionId = 14
heldTag HeldVirtualTransactionId = 15
heldTag HeldVectorType = 16
heldTag HeldVectorArrayType = 17

||| The order a transaction's lock tags are counted distinct by: each tag's arm, then its own fields.
export
heldCompare : LockTag -> LockTag -> Ordering
heldCompare a b = thenCompare (compare (heldTag a) (heldTag b)) (case (a, b) of
    (HeldRelation x, HeldRelation y) => compare x y
    (HeldToast x, HeldToast y) => compare x y
    (HeldToastIndex x, HeldToastIndex y) => compare x y
    (HeldType x, HeldType y) => compare x y
    (HeldArrayType x, HeldArrayType y) => compare x y
    (HeldConstraint x n, HeldConstraint y m) => thenCompare (compare x y) (compare n m)
    (HeldNamespace x, HeldNamespace y) => compare x y
    (HeldFunction x, HeldFunction y) => compare x y
    (HeldRole x, HeldRole y) => compare x y
    (HeldSystem x, HeldSystem y) => compare (systemTag x) (systemTag y)
    (HeldLargeObjectFn x, HeldLargeObjectFn y) => compare (revokedTag x) (revokedTag y)
    (HeldExtensionObject e i, HeldExtensionObject f j) => thenCompare (compare (extensionTag e) (extensionTag f)) (compare i j)
    _ => EQ)

export
Eq LockTag where
  a == b = heldCompare a b == EQ

export
Ord LockTag where
  compare = heldCompare

-- Types and TOAST ---------------------------------------------------------------------------------------------------

||| The user types a type names: a named type itself, an array of one its array type (pg_type's own row), the vector
||| type of the extensions schema; builtins are pinned and lock nothing.
public export
typeRefs : SqlType -> List LockTag
typeRefs (TyBuiltin _) = []
typeRefs (TyNumeric _ _) = []
typeRefs (TyVector _) = [HeldVectorType]
typeRefs (TyNamed q) = [HeldType q]
typeRefs (TyArray (TyNamed q)) = [HeldArrayType q]
typeRefs (TyArray (TyVector _)) = [HeldVectorArrayType]
typeRefs (TyArray _) = []

||| A column's storage as heapam_relation_needs_toast_table reads it: a fixed length and its alignment, a varlena of a
||| bounded length (numeric of a typmod: numeric.c numeric_maximum_size), or a varlena of no bound.
public export
data Width = Fixed Nat Nat | Bounded Nat | Unbounded

builtinWidth : BuiltinType -> Width
builtinWidth TBool = Fixed 1 1
builtinWidth TInt2 = Fixed 2 2
builtinWidth TInt4 = Fixed 4 4
builtinWidth TInt8 = Fixed 8 8
builtinWidth TFloat4 = Fixed 4 4
builtinWidth TFloat8 = Fixed 8 8
builtinWidth TMoney = Fixed 8 8
builtinWidth TUuid = Fixed 16 1
builtinWidth TDate = Fixed 4 4
builtinWidth TTime = Fixed 8 8
builtinWidth TTimestamp = Fixed 8 8
builtinWidth TTimestamptz = Fixed 8 8
builtinWidth TInterval = Fixed 16 8
builtinWidth TOid = Fixed 4 4
builtinWidth TXid8 = Fixed 8 8
builtinWidth TTid = Fixed 6 2
builtinWidth TPgLsn = Fixed 8 8
builtinWidth TRegconfig = Fixed 4 4
builtinWidth _ = Unbounded

||| n modulo d and n divided by d, by recursion on n (so a proof over a fixed shape reduces).
public export
remainder : Nat -> Nat -> Nat
remainder Z _ = Z
remainder (S k) d = stepMod d (remainder k d)
  where
    stepMod : Nat -> Nat -> Nat
    stepMod d r = if S r == d then Z else S r

public export
quotient : Nat -> Nat -> Nat
quotient Z _ = Z
quotient (S k) d = carry (S (remainder k d) == d) (quotient k d)
  where
    carry : Bool -> Nat -> Nat
    carry True q = S q
    carry False q = q

public export
alignUp : Nat -> Nat -> Nat
alignUp a n = case remainder n a of
  Z => n
  r => n + minus a r

public export
baseWidth : SqlType -> Width
baseWidth (TyBuiltin b) = builtinWidth b
baseWidth (TyNumeric p _) = Bounded (8 + 2 * quotient (cast p + 6) 4)
baseWidth (TyVector _) = Unbounded
baseWidth (TyArray _) = Unbounded
baseWidth (TyNamed _) = Unbounded

||| A column type's width, a named type read as what the installation's domains make it (a domain is its base's width;
||| a composite or any other named type is a varlena of no bound).
public export
widthOf : (QualIdent -> Lookup SqlType) -> SqlType -> Width
widthOf domains (TyNamed q) = case domains q of
  Found base => baseWidth base
  Missing => Unbounded
widthOf _ t = baseWidth t


||| Whether a table of these column types has a TOAST table: some column a varlena, and either one of no bound or the
||| widest row past TOAST_TUPLE_THRESHOLD (2,032 bytes: a heap tuple header of 23 bytes and the null bitmap, aligned to 8).
public export
needsToast : List Width -> Bool
needsToast ws =
  any isVarlena ws && (any isUnbounded ws || tupleLength > 2032)
  where
    isVarlena : Width -> Bool
    isVarlena (Fixed _ _) = False
    isVarlena _ = True
    isUnbounded : Width -> Bool
    isUnbounded Unbounded = True
    isUnbounded _ = False
    dataLength : Nat -> List Width -> Nat
    dataLength n [] = n
    dataLength n (Fixed len a :: rest) = dataLength (alignUp a n + len) rest
    dataLength n (Bounded len :: rest) = dataLength (alignUp 4 n + len) rest
    dataLength n (Unbounded :: rest) = dataLength (alignUp 4 n) rest
    tupleLength : Nat
    tupleLength = alignUp 8 (23 + quotient (length ws + 7) 8) + alignUp 8 (dataLength 0 ws)

columnType : ColumnObj -> SqlType
columnType (StoredColumn _ t _ _) = t
columnType (XactColumn _ _) = TyBuiltin TXid8

-- Each object --------------------------------------------------------------------------------------------------------

keyConstraints : TableObj -> List SqlIdent
keyConstraints t = fst t.primaryKey :: concatMap unique t.constraints
  where
    unique : TableConstraint -> List SqlIdent
    unique (UniqueKey n _) = [n]
    unique _ = []

||| A relation of the table's schema, by its name (an index or a key's index stands in its table's schema).
inSchema : QualIdent -> SqlIdent -> QualIdent
inSchema t n = MkQualIdent t.schema n

tableHeld : (QualIdent -> Lookup SqlType) -> TableObj -> List LockTag
tableHeld domains t =
  let types = map columnType (neToList t.columns)
      toast = if needsToast (map (widthOf domains) types) then [HeldToast t.name, HeldToastIndex t.name] else [] in
  [HeldRelation t.name, HeldType t.name, HeldNamespace t.name.schema] ++ toast
    ++ concatMap (\k => [HeldConstraint t.name k, HeldRelation (inSchema t.name k)]) (keyConstraints t)
    ++ concatMap typeRefs types

||| pg_proc's TOAST table and its index, where a definition passes the tuple threshold.
procToast : Nat -> List LockTag
procToast len = if len > 2032 then [HeldSystem PgProcToast, HeldSystem PgProcToastIndex] else []

resultTypes : FnResult -> List SqlType
resultTypes ResultVoid = []
resultTypes (ResultType t) = [t]
resultTypes (ResultSetOf q) = [TyNamed q]
resultTypes (ResultTable fs) = map (.type) (neToList fs)

returnsTypes : FnReturns -> List SqlType
returnsTypes (ReturnsOuts os) = map snd (forget os)
returnsTypes (ReturnsTableOf cs) = map (.type) (forget cs)

isPlPgSql : FnSource n -> Bool
isPlPgSql (SqlSource _ _) = False
isPlPgSql (RefusingSource _ _) = True
isPlPgSql (DeclaredBody PlPgSqlLanguage _ _) = True
isPlPgSql (DeclaredBody SqlLanguage _ _) = False
isPlPgSql (CursorSource _ _) = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
isPlPgSql (MaintainSource _) = True
isPlPgSql (JudgeSource _ _ _) = True
=======
isPlPgSql (MaintainSource _ _) = True
isPlPgSql (JudgeSource _ _ _) = True
isPlPgSql (RankSource _ _) = True
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
isPlPgSql (MaintainSource _ _) = True
isPlPgSql (JudgeSource _ _ _) = True
isPlPgSql (RankSource _ _) = True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
isPlPgSql (MaintainSource _ _) = True
isPlPgSql (JudgeSource _ _ _) = True
isPlPgSql (RankSource _ _) = True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

functionHeld : (name : QualIdent) -> (types : List SqlType) -> (plpgsql : Bool) -> (definition : Nat) -> List LockTag
functionHeld name types plpgsql len =
  [HeldFunction name, HeldNamespace name.schema] ++ (if plpgsql then [HeldLanguagePlPgSql] else [])
    ++ concatMap typeRefs types ++ procToast len

-- What the CONNECT grant's DO block reads: pg_database and pg_roles (pg_authid and pg_db_role_setting), each index.
connectHeld : List LockTag
connectHeld =
  HeldDatabase :: map HeldSystem [ PgDatabase, PgDatabaseDatnameIndex, PgDatabaseOidIndex, PgRoles, PgAuthid
                                 , PgAuthidRolnameIndex, PgAuthidOidIndex, PgDbRoleSetting, PgDbRoleSettingIndex ]

definitionLength : DbObject ev -> Nat
definitionLength o = foldl (\n, s => n + length (render s)) 0 (neToList (ddlSql o))

||| The lock tags creating one object keeps, `domains` each domain's base type.
export
createdHeld : (domains : QualIdent -> Lookup SqlType) -> DbObject ev -> List LockTag
createdHeld _ (DbSchema _) = []
createdHeld _ (DbRole r) =
  [HeldRole r.name, HeldSystem PgAuthid, HeldSystem PgAuthMembers]
    ++ (case r.kind of
          LoginRole => [HeldSystem PgDbRoleSetting]
          PsqlLoginRole => [HeldSystem PgDbRoleSetting]
          _ => [])
createdHeld _ (DbMembership _) = []
createdHeld _ (DbDomain d) = [HeldType d.name, HeldNamespace d.name.schema] ++ typeRefs d.base
createdHeld _ (DbComposite c) =
  [HeldType c.name, HeldRelation c.name, HeldNamespace c.name.schema] ++ concatMap (typeRefs . (.type)) (neToList c.fields)
createdHeld domains (DbTable t) = tableHeld domains t
createdHeld _ (DbForeignKey fk) = [HeldConstraint fk.table fk.name]
createdHeld _ (DbIndex i) = [HeldRelation (inSchema i.table i.name)]
createdHeld _ (DbView v) = [HeldRelation v.name, HeldType v.name, HeldNamespace v.name.schema]
createdHeld _ o@(DbFunction f) =
  functionHeld (fnName f) (map (.type) (fnParams f) ++ resultTypes (fnResult f)) (isPlPgSql (fnSource f)) (definitionLength o)
createdHeld _ o@(DbWriteFunction w) =
  let types : List SqlType
      types = map (.type) (toList (writeSpec w).params) ++ returnsTypes (fnReturns (writeSpec w).body) in
  functionHeld (writeSpec w).name types True (definitionLength o)
createdHeld _ (DbGrant LoginRole (GrantConnect _)) = connectHeld
createdHeld _ (DbGrant _ _) = []
createdHeld _ (DbRlsEnable _) = []
createdHeld _ (DbRlsPolicy _) = []
createdHeld _ (DbPublicRevoke _ r) = map HeldLargeObjectFn (neToList (revokedFunctions r))

||| The objects an extension's script creates and keeps locked, beside its schema and pg_description: on stock
||| PostgreSQL 19.0, btree_gist 1.8's 283 (its functions, operators, operator classes and families, types and the
||| extension itself), held by test/pg/cli/migration-locks.test.ts. pgvector is never created by a migration (a superuser
||| creates it first), so a migration creates no object of it.
public export
extensionObjects : Extension -> Nat
extensionObjects BtreeGist = 283
extensionObjects PgVector = 0

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
below : Nat -> List Nat
below Z = []
below (S n) = n :: below n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
indexesOf : TableFacts -> List LockedObject
indexesOf t = map (IndexOf t.name) (below t.indexes)

public export
constraintsOf : TableFacts -> List LockedObject
constraintsOf t = map (ConstraintOf t.name) (below t.constraints)

public export
transientOf : TableFacts -> List LockedObject
transientOf t = [TransientOf t.name, TransientRowTypeOf t.name]
  ++ (case t.toast of
        Toasted   => [TransientToastOf t.name, TransientToastIndexOf t.name]
        Untoasted => [])

public export
catalogDatum : Catalog -> List LockedObject
catalogDatum c = [CatalogToast c, CatalogToastIndex c]

||| How a statement reaches a table its row locks, by the statement's cost on it and its kind.
public export
reachOfTable : DdlOpKind -> Effect -> TableFacts -> List LockedObject
reachOfTable k e t =
  Relation t.name ::
  (case k of
     CreateTable => RowTypeOf t.name :: ArrayTypeOf t.name :: toastOf t ++ constraintsOf t
     DropTable   => RowTypeOf t.name :: ArrayTypeOf t.name :: toastOf t ++ indexesOf t ++ constraintsOf t
     AlterColumnType BinaryCoercible => indexesOf t ++ constraintsOf t
     AlterColumnType Rewritten => toastOf t ++ indexesOf t ++ constraintsOf t ++ transientOf t
     _ => case e.cost of
            CatalogOnly => []
            ScanRows    => []
            BuildIndex  => []
            WriteRows   => toastOf t ++ indexesOf t
            RewriteHeap => toastOf t ++ indexesOf t ++ transientOf t)

||| The catalogs whose TOAST a statement's long datum may land in or leave.
public export
catalogsOf : DdlOpKind -> List Catalog
catalogsOf CreateFunction        = [PgProc]
catalogsOf ReplaceFunction       = [PgProc]
catalogsOf DropFunction          = [PgProc]
catalogsOf CreateView            = [PgRewrite]
catalogsOf ReplaceView           = [PgRewrite]
catalogsOf DropView              = [PgRewrite]
catalogsOf (AddCheck _)          = [PgConstraint]
catalogsOf DropConstraint        = [PgConstraint]
catalogsOf (AddDomainCheck _)    = [PgConstraint]
catalogsOf DropDomainCheck       = [PgConstraint]
catalogsOf SetDefault            = [PgAttrdef]
catalogsOf DropDefault           = [PgAttrdef]
catalogsOf (AddColumn _)         = [PgAttrdef]
catalogsOf CreatePolicy          = [PgPolicy]
catalogsOf AlterPolicy           = [PgPolicy]
catalogsOf DropPolicy            = [PgPolicy]
catalogsOf CreateTable           = [PgConstraint, PgAttrdef]
catalogsOf DropTable             = [PgConstraint, PgAttrdef, PgPolicy, PgTrigger, PgStatistic]
catalogsOf DropColumn            = [PgAttrdef, PgStatistic]
catalogsOf (AlterColumnType _)   = [PgConstraint, PgAttrdef, PgStatistic]
catalogsOf CreateTrigger         = [PgTrigger]
catalogsOf DropTrigger           = [PgTrigger]
catalogsOf _                     = []

public export
lookupTable : LockSubject -> List (LockSubject, TableFacts) -> Lookup TableFacts
lookupTable _ [] = Missing
lookupTable x ((y, t) :: rest) = if x == y then Found t else lookupTable x rest

||| The objects a statement locks and keeps: an upper bound over all its paths.
public export
footprint : StatementFacts -> List LockedObject
footprint s =
  concatMap (\e => case lookupTable e.subject s.tables of
                     Found t => reachOfTable s.kind e t
                     Missing => [])
            (axiomOf s.kind).effects
  ++ map Dependency s.reach
  ++ concatMap catalogDatum (catalogsOf s.kind)

distinctBy : List (List String) -> List (List String)
distinctBy = nub

||| A transaction's demand: the distinct objects of all its statements' footprints, plus `own`, the objects the
||| migration runner's statements of the transaction lock (the migration history table, its key, the installation row).
export
transactionDemand : (own : List LockedObject) -> List StatementFacts -> Nat
transactionDemand own ss = length (distinctBy (map objectKey (own ++ concatMap footprint ss)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The lock tags creating the extensions keeps, on a database without them.
export
extensionsHeld : List Extension -> List LockTag
extensionsHeld es = concatMap one es
  where
    one : Extension -> List LockTag
    one BtreeGist = [HeldNamespace (spell (Fixed ExtensionsSchema)), HeldSystem PgDescription]
                      ++ map (HeldExtensionObject BtreeGist) (below (extensionObjects BtreeGist))
    one PgVector = []

||| The lock tags of a fresh installation's one transaction: its extensions and every object it creates, beside its
||| transaction ids, `own` what the migration's runner holds of its own (the history it writes).
export
freshHeld : (own : List LockTag) -> List Extension -> List (DbObject ev) -> List LockTag
freshHeld own es os =
  let domains = \q => firstFound (\o => case o of
                                          DbDomain d => if d.name == q then Found d.base else Missing
                                          _ => Missing) os in
  own ++ [HeldTransactionId, HeldVirtualTransactionId] ++ extensionsHeld es ++ concatMap (createdHeld domains) os

||| A transaction's demand: its distinct lock tags.
export
demandOf : List LockTag -> Nat
demandOf hs = length (distinct (sort hs))
  where
    distinct : List LockTag -> List LockTag
    distinct (x :: y :: rest) = if x == y then distinct (y :: rest) else x :: distinct (y :: rest)
    distinct xs = xs

||| What `grizzle migrate`'s own statements keep locked in the migration's transaction beside the folders': its owner
||| fence (Migrate.Admin historyOwnerForeign) reads pg_namespace, pg_class, pg_proc, pg_type, pg_depend and pg_extension,
||| and a query keeps each relation it reads and every index of it to the end of its transaction (the planner opens them,
||| plancat.c get_relation_info); its history statements read and write only the internals the folders create.
export
runnerHeld : List LockTag
runnerHeld =
  map HeldSystem [ PgNamespace, PgNamespaceNspnameIndex, PgNamespaceOidIndex, PgClass, PgClassOidIndex, PgClassRelnameNspIndex
                 , PgClassTblspcRelfilenodeIndex, PgProc, PgProcOidIndex, PgProcPronameArgsNspIndex, PgType, PgTypeOidIndex
                 , PgTypeTypnameNspIndex, PgDepend, PgDependDependerIndex, PgDependReferenceIndex, PgExtension
                 , PgExtensionOidIndex, PgExtensionNameIndex ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
