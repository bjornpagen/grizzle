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
||| - a domain: its type and schema, and a conservative upper bound adding pg_constraint's TOAST table and index where its
|||   printed DDL text passes TOAST_TUPLE_THRESHOLD (2,032 bytes; PostgreSQL decides TOAST storage on the compressed
|||   stored expression tree, so printed length is a capacity bound rather than exact equality); a composite type: its
|||   type, its relation and its schema, and every user type a field is of; a view: its relation, its row type and its schema;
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
import Grizzle.Base.Collections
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
  | PgProcToast | PgProcToastIndex | PgConstraintToast | PgConstraintToastIndex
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
systemTag PgConstraintToast = 32
systemTag PgConstraintToastIndex = 33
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
extensionTag PgTrgm = 2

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
isPlPgSql (MaintainSource _ _) = True
isPlPgSql (JudgeSource _ _ _) = True
isPlPgSql (MaintainCallSource _ _) = True
isPlPgSql (RankSource _ _) = True
isPlPgSql (PolicyReaderSource _ _ _ _ _) = False

functionHeld : (name : QualIdent) -> (types : List SqlType) -> (plpgsql : Bool) -> (toasts : Bool) -> List LockTag
functionHeld name types plpgsql toasts =
  [HeldFunction name, HeldNamespace name.schema] ++ (if plpgsql then [HeldLanguagePlPgSql] else [])
    ++ concatMap typeRefs types ++ (if toasts then [HeldSystem PgProcToast, HeldSystem PgProcToastIndex] else [])

-- What the CONNECT grant's DO block reads: pg_database and pg_roles (pg_authid and pg_db_role_setting), each index.
connectHeld : List LockTag
connectHeld =
  HeldDatabase :: map HeldSystem [ PgDatabase, PgDatabaseDatnameIndex, PgDatabaseOidIndex, PgRoles, PgAuthid
                                 , PgAuthidRolnameIndex, PgAuthidOidIndex, PgDbRoleSetting, PgDbRoleSettingIndex ]

exceedsToast : DbObject ev -> Bool
exceedsToast o = sqlsLenExceeds 2032 (neToList (ddlSql o))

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
createdHeld _ o@(DbDomain d) =
  [HeldType d.name, HeldNamespace d.name.schema] ++ typeRefs d.base
    ++ (if exceedsToast o then [HeldSystem PgConstraintToast, HeldSystem PgConstraintToastIndex] else [])
createdHeld _ (DbComposite c) =
  [HeldType c.name, HeldRelation c.name, HeldNamespace c.name.schema] ++ concatMap (typeRefs . (.type)) (neToList c.fields)
createdHeld domains (DbTable t) = tableHeld domains t
createdHeld _ (DbForeignKey fk) = [HeldConstraint fk.table fk.name]
createdHeld _ (DbIndex i) = [HeldRelation (inSchema i.table i.name)]
createdHeld _ (DbView v) = [HeldRelation v.name, HeldType v.name, HeldNamespace v.name.schema]
createdHeld _ o@(DbFunction f) =
  functionHeld (fnName f) (map (.type) (fnParams f) ++ resultTypes (fnResult f)) (isPlPgSql (fnSource f)) (exceedsToast o)
createdHeld _ o@(DbWriteFunction w) =
  let types : List SqlType
      types = map (.type) (toList (writeSpec w).params) ++ returnsTypes (fnReturns (writeSpec w).body) in
  functionHeld (writeSpec w).name types True (exceedsToast o)
createdHeld _ (DbGrant _ (GrantConnect _)) = connectHeld
createdHeld _ (DbGrant _ _) = []
createdHeld _ (DbRlsEnable _) = []
createdHeld _ (DbRlsPolicy _) = []
createdHeld _ (DbPublicRevoke _ r) = map HeldLargeObjectFn (neToList (revokedFunctions r))

||| The objects an extension's script creates and keeps locked, beside its schema and pg_description: on stock
||| PostgreSQL 19.0, btree_gist 1.9's 283 and pg_trgm 1.6's 38 (its functions, operators, operator classes and
||| families, types and the extension itself), held by test/pg/cli/migration-locks.test.ts. pgvector is never created
||| by a migration (a superuser creates it first), so a migration creates no object of it.
public export
extensionObjects : Extension -> Nat
extensionObjects BtreeGist = 283
extensionObjects PgVector = 0
extensionObjects PgTrgm = 38

below : Nat -> List Nat
below Z = []
below (S n) = n :: below n

||| The lock tags creating the extensions keeps, on a database without them.
export
extensionsHeld : List Extension -> List LockTag
extensionsHeld es = concatMap one es
  where
    one : Extension -> List LockTag
    one BtreeGist = [HeldNamespace (spell (Fixed ExtensionsSchema)), HeldSystem PgDescription]
                      ++ map (HeldExtensionObject BtreeGist) (below (extensionObjects BtreeGist))
    one PgVector = []
    one PgTrgm = [HeldNamespace (spell (Fixed ExtensionsSchema)), HeldSystem PgDescription]
                   ++ map (HeldExtensionObject PgTrgm) (below (extensionObjects PgTrgm))

||| The lock tags of a fresh installation's one transaction: its extensions and every object it creates, beside its
||| transaction ids, `own` what the migration's runner holds of its own (the history it writes).
export
freshHeld : (own : List LockTag) -> List Extension -> List (DbObject ev) -> List LockTag
freshHeld own es os =
  let domainMap : TotalMap QualIdent SqlType
      domainMap = foldl (\m, o => case o of
                    DbDomain d => insertWithMap (\_, old => old) d.name d.base m
                    _ => m) emptyMap os
      domains = \q => lookupMap q domainMap in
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
