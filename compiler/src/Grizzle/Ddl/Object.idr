module Grizzle.Ddl.Object

-- The data of every object an installation's DDL creates. The types make PostgreSQL 19's refusals and grizzle's
-- rules unrepresentable where a shape can: no FOR ALL or implicit WITH CHECK policy, no policy or grant to a role of
-- the wrong kind, no table write privilege for a login or read role, no SECURITY DEFINER function without its owner
-- of the right kind, more than 100 arguments (RETURNS TABLE columns counted), a keyless table, a second primary key,
-- an index shape its access method refuses, a referential action on a PERIOD foreign key, or a foreign key whose
-- two column lists differ in length. A write or apply function is its own kind of object, minted only from a FnSpec
-- at the installation's lock proof type, so nothing polymorphic downstream can forge, drop or swap one.

import Data.List
import Data.List1
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function

%default total

-- Types -------------------------------------------------------------------------------------------------------------

-- A check over VALUE (a domain's) or over one column (a table's refinement CHECK), unnamed: its name is where it
-- stands. A pattern is a PredCheck over its ARE (Regex.Are's printAre, `VALUE ~ '<ARE>'`, a search).
public export
data CheckPred : Type where
  ByteBoundCheck : (bytes : Nat) -> CheckPred                  -- octet_length(VALUE) <= bytes
  ByteLengthCheck : (bytes : Nat) -> CheckPred                 -- octet_length(VALUE) = bytes (a digest's exact width)
  NfcCheck       : CheckPred                                   -- VALUE IS NFC NORMALIZED
  IntegralCheck  : CheckPred                                   -- scale(VALUE) = 0: an integer, a fraction refused
  PredCheck      : SqlExpr 0 NotNull -> CheckPred                -- a declared check over VALUE

public export
record NamedCheck where
  constructor MkNamedCheck
  name : SqlIdent
  pred : CheckPred

-- A domain: NOT NULL always, the type of function parameters and composite fields.
public export
record DomainObj where
  constructor MkDomainObj
  name   : QualIdent
  base   : SqlType
  checks : List NamedCheck

public export
record CompositeObj where
  constructor MkCompositeObj
  name   : QualIdent
  fields : NonEmpty CompositeField

-- Tables ------------------------------------------------------------------------------------------------------------

public export
data ColumnFill : Type where
  Supplied        : ColumnFill
  GeneratedStored : SqlExpr 0 NotNull -> ColumnFill   -- GENERATED ALWAYS AS (expr) STORED

-- A column, NOT NULL under a Name-derived constraint name (the name an online NOT NULL added later carries). A
-- staging table's transaction column is its own form: xid8, DEFAULT pg_current_xact_id().
public export
data ColumnObj : Type where
  StoredColumn : (name : SqlIdent) -> (type : SqlType) -> (notNull : SqlIdent) -> ColumnFill -> ColumnObj
  XactColumn   : (name : SqlIdent) -> (notNull : SqlIdent) -> ColumnObj

export
columnName : ColumnObj -> SqlIdent
columnName (StoredColumn n _ _ _) = n
columnName (XactColumn n _)       = n

public export
data Persistence = Logged | Unlogged

-- A key of at most 32 columns (INDEX_MAX_KEYS); a temporal key's last column a range held WITHOUT OVERLAPS.
public export
data KeyShape : Type where
  PlainKey    : (cols : NonEmpty SqlIdent) -> (0 fits : (neLength cols <= 32) = True) -> KeyShape
  TemporalKey : (cols : List SqlIdent) -> (period : SqlIdent) -> (0 fits : (S (length cols) <= 32) = True) -> KeyShape

-- Where a column's check comes from: its refinement type (a 23514 maps back to it) or its attribute's own type.
public export
data CheckOrigin : Type where
  FromRefinement    : QualIdent -> CheckOrigin
  FromAttributeType : CheckOrigin

-- A table's other constraints; its primary key is a field of the table, so it has exactly one. A column holds its
-- base type and each check of its type stands on the table as a named CHECK, VALUE read as the column, so columns
-- and refinements change online.
public export
data TableConstraint : Type where
  UniqueKey   : (name : SqlIdent) -> KeyShape -> TableConstraint
  RowCheck    : (name : SqlIdent) -> SqlExpr 0 NotNull -> TableConstraint
  ColumnCheck : (name : SqlIdent) -> (column : SqlIdent) -> CheckOrigin -> CheckPred -> TableConstraint

||| What fills a table in the transaction that creates it: nothing (its rows are written: a base relation's, an
||| internal one's), or the rows of a stored derived relation's definition (Analysis.Storage), its planned read of every
||| row (Plan.Catalogue plannedFills), inserted right after the table is created and after every relation it reads, so a
||| stored relation created over populated relations holds its definition's rows from its first commit. `reads` are the
||| tables the statement reads (the table follows them).
public export
data TableFill : Type where
  Written : TableFill
  FilledBy : (reads : List QualIdent) -> SelectStmt 0 -> TableFill

||| A stored derived relation's fill as the planner planned it (Plan.Catalogue plannedFills): the relation, the
||| relations its statement reads, and the statement, every row of its definition in heading order.
public export
record PlannedFill where
  constructor MkPlannedFill
  relation : QualName
  reads : List QualName
  select : SelectStmt 0

||| How full a table's pages are filled before a row goes to a new one: PostgreSQL's default (every page full), or
||| to a fillfactor below it, leaving room on each page for a new version of its rows (a rank index's node table, Sql.Rank,
||| whose counts change in place), at least HEAP_MIN_FILLFACTOR (10) and below 100.
public export
data PageFill : Type where
  FullPages : PageFill
  FillTo : (percent : Nat) -> (0 least : LTE 10 percent) -> (0 below : LT percent 100) -> PageFill

-- Every table is a heap table (the printer prints USING heap).
public export
record TableObj where
  constructor MkTableObj
  name        : QualIdent
  persistence : Persistence
  columns     : NonEmpty ColumnObj
  primaryKey  : (SqlIdent, KeyShape)
  constraints : List TableConstraint
  fill        : TableFill
  pages       : PageFill

public export
data OnDelete = NoAction | Cascade

-- Foreign keys stand apart from their tables (mutual inclusion dependencies need no order among tables). Columns are
-- paired, so both sides have one length; PostgreSQL 19 refuses a referential action on a PERIOD foreign key. Every
-- one is NOT DEFERRABLE: a native key exists only onto a key target; an inclusion checked at commit is a constraint check.
public export
data RefShape : Type where
  PlainRef  : (pairs : NonEmpty (SqlIdent, SqlIdent)) -> (0 fits : (neLength pairs <= 32) = True) -> OnDelete
           -> RefShape
  PeriodRef : (pairs : List (SqlIdent, SqlIdent)) -> (period : SqlIdent) -> (targetPeriod : SqlIdent)
           -> (0 fits : (S (length pairs) <= 32) = True) -> RefShape

public export
record ForeignKeyObj where
  constructor MkForeignKeyObj
  name     : SqlIdent
  table    : QualIdent
  target   : QualIdent
  shape    : RefShape

-- Indexes: each access method's shape as PostgreSQL 19 admits it (unique, multicolumn and INCLUDE only where the
-- method supports them; at most 32 columns).
public export
data OpClass : Type where
  DefaultOpClass : OpClass
  NamedOpClass   : QualIdent -> OpClass
  ||| `pg_trgm`'s GIN trigram operator class (`__grizzle__shared__extensions.gin_trgm_ops`), carrying its extension
  ||| dependency by construction.
  GinTrgmOps     : OpClass

public export
data IndexKey : Type where
  ||| A column, in its stored direction (descending where an order mixing directions walks the index as one).
  KeyColumn : SqlIdent -> OpClass -> SortDir -> IndexKey
  KeyExpr   : SqlExpr 0 NotNull -> OpClass -> IndexKey

public export
data Uniqueness = UniqueIndex | NonUniqueIndex

||| GIN index `fastupdate` storage parameter: PostgreSQL's default, or `WITH (fastupdate = off)` so writes never
||| accumulate a pending list whose cleanup stalls traffic on large trigram indexes.
public export
data GinFastUpdate = GinFastUpdateDefault | GinFastUpdateOff

public export
data IndexSpec : Type where
  BtreeIndex : Uniqueness -> (keys : NonEmpty IndexKey) -> (include : List SqlIdent)
            -> (0 fits : (neLength keys + length include <= 32) = True) -> IndexSpec
  HashIndex  : IndexKey -> IndexSpec
  GistIndex  : (keys : NonEmpty IndexKey) -> (include : List SqlIdent)
            -> (0 fits : (neLength keys + length include <= 32) = True) -> IndexSpec
  GinIndex   : (keys : NonEmpty IndexKey) -> (fastUpdate : GinFastUpdate)
            -> (0 fits : (neLength keys <= 32) = True) -> IndexSpec

public export
data IndexRows : Type where
  AllRows : IndexRows
  Partial : SqlExpr 0 NotNull -> IndexRows

public export
record IndexObj where
  constructor MkIndexObj
  name  : SqlIdent
  table : QualIdent
  spec  : IndexSpec
  rows  : IndexRows


-- Grants and RLS ----------------------------------------------------------------------------------------------------

-- The role kinds that may hold a table write privilege: a writer role (its programs' tables), the maintainer
-- (stored derived tables), the internals role (the internals tables).
public export
data TableWriter : RoleKind -> Type where
  WriterWrites     : TableWriter WriterRole
  MaintainerWrites : TableWriter MaintainerRole
  InternalsWrites  : TableWriter InternalsRole

-- One object per PostgreSQL privilege. A column grant survives any change to the other columns.
-- Grants by grantee kind: any role SELECT and USAGE; a read role column INSERT on a staging table (its loads' COPY);
-- table writes only with a TableWriter. EXECUTE is a function's callers.
public export
data GrantObj : RoleKind -> Type where
  GrantUsage              : SqlIdent -> RoleRef k -> GrantObj k
  GrantUsageOption        : SqlIdent -> RoleRef OfferRole -> GrantObj OfferRole
  GrantSelect             : QualIdent -> SqlIdent -> RoleRef k -> GrantObj k
  GrantSelectOption       : QualIdent -> SqlIdent -> RoleRef OfferRole -> GrantObj OfferRole
  GrantExternalSelect     : QualIdent -> SqlIdent -> RoleRef ImportRole -> GrantObj ImportRole
  GrantReferences         : QualIdent -> SqlIdent -> RoleRef OfferRole -> GrantObj OfferRole
  GrantStagingTableInsert : QualIdent -> SqlIdent -> RoleRef ReadRole -> GrantObj ReadRole
  GrantInsert             : TableWriter k -> QualIdent -> SqlIdent -> RoleRef k -> GrantObj k
  GrantUpdate             : TableWriter k -> QualIdent -> SqlIdent -> RoleRef k -> GrantObj k
  GrantDelete             : TableWriter k -> QualIdent -> RoleRef k -> GrantObj k
  ||| CONNECT on the installation's database (the one the statement runs in), to a login (a declared login role, the
  ||| watch hub's login, or a declared psql login) and to nothing else: a database whose PUBLIC lost CONNECT (an earlier
  ||| installation's least privilege) admits exactly the declared logins.
  GrantConnect            : {auto 0 login : LoginKind k} -> RoleRef k -> GrantObj k
  ||| SELECT on the call gate (a view of no rows, Migrate.AdminFunctions), to a login, for its LOCK ... IN ACCESS SHARE MODE
  ||| (PostgreSQL 19 lockcmds.c: SELECT permits ACCESS SHARE; a column grant does not), which every call takes right
  ||| after BEGIN, before its prologue (Program.callGate). Never a table's.
  GrantLockShare          : QualIdent -> RoleRef LoginRole -> GrantObj LoginRole

||| A view's security (Neon barrier-1 verdict Q1.3): an invoker view reads as its caller (security_invoker, and
||| security_barrier so no caller's leaky qual runs before its own); a barrier view reads as its owner (security_barrier
||| alone), its owner the one role holding SELECT on what it reads: a publisher's source view over its own relation,
||| a consumer's barrier view over a publisher's source view, or a reader surface's barrier view owned by the reader owner.
public export
data ViewSecurity = InvokerView | SourceBarrierView | ConsumerBarrierView | ReaderBarrierView | CallGateView

||| Who owns a view of each security: an invoker view is the installer's (its reads are its caller's); a source view
||| its installation's publisher role; a consumer barrier view its installation's import role; a reader barrier view its
||| installation's reader owner. A barrier view is created as its owner (Ddl.Print), so PostgreSQL checks the owner's
||| reach when it is made; `reach` is the grants that creation relies on (its USAGE and SELECT on what it reads), so the
||| view is ordered after them (Ddl.Graph).
public export
data ViewOwner : ViewSecurity -> Type where
  InstallerOwns : ViewOwner InvokerView
  PublisherOwns : RoleRef PublisherRole -> (reach : List (GrantObj PublisherRole)) -> ViewOwner SourceBarrierView
  ImporterOwns  : RoleRef ImportRole -> (reach : List (GrantObj ImportRole)) -> ViewOwner ConsumerBarrierView
  ReaderOwns    : RoleRef ReaderOwnerRole -> (reach : List (GrantObj ReaderOwnerRole)) -> ViewOwner ReaderBarrierView
  ||| The call gate (Migrate.AdminFunctions.callGate): the installer's, as the accepted contracts it reads over are, so a
  ||| login's LOCK of it in ACCESS SHARE mode locks the accepted contracts with the owner's reach (PostgreSQL 19
  ||| lockcmds.c LockViewRecurse checks a view's base relations as its owner unless it is security_invoker).
  GateOwns      : ViewOwner CallGateView

public export
Uninhabited (Barriered = Barrierless) where
  uninhabited Refl impossible

public export
Uninhabited (Barrierless = Barriered) where
  uninhabited Refl impossible

mutual
  ||| Whether an SQL expression contains no subquery, aggregate, window function, or side-effecting setting assignment
  ||| (specifically rejecting `EArraySubquery` — used by diverged `TySet` recoding in `Ddl.Published` — and `EInitPlan`,
  ||| so any subquery-bearing projection stays `Barriered`).
  public export
  exprHasNoSubquery : SqlExpr 0 n -> Bool
  exprHasNoSubquery (ELit _)                     = True
  exprHasNoSubquery (EParam _)                   = True
  exprHasNoSubquery (ECol _ _)                   = True
  exprHasNoSubquery (EUnqualCol _)               = True
  exprHasNoSubquery (EVar _)                     = True
  exprHasNoSubquery EDomainValue                 = True
  exprHasNoSubquery ESessionUser                 = True
  exprHasNoSubquery (EExcluded _)                = True
  exprHasNoSubquery (EFieldAccess e _)           = exprHasNoSubquery e
  exprHasNoSubquery (ESumArm e _)                = exprHasNoSubquery e
  exprHasNoSubquery (EArrayFirst e)              = exprHasNoSubquery e
  exprHasNoSubquery (EUnOp _ e)                  = exprHasNoSubquery e
  exprHasNoSubquery (EBinOp _ a b)               = andB (exprHasNoSubquery a) (exprHasNoSubquery b)
  exprHasNoSubquery (ECast e _)                  = exprHasNoSubquery e
  exprHasNoSubquery (EFnCall _ as)               = exprsHaveNoSubquery as
  exprHasNoSubquery (ESetConfig _ _ _)           = False
  exprHasNoSubquery (ECurrentSetting _)          = True
  exprHasNoSubquery (ECurrentSettingMissingOk _) = True
  exprHasNoSubquery (EArrayLower e)              = exprHasNoSubquery e
  exprHasNoSubquery (EArrayNdims e)              = exprHasNoSubquery e
  exprHasNoSubquery (EArrayNoNulls _ e)          = exprHasNoSubquery e
  exprHasNoSubquery EAggCountStar                = False
  exprHasNoSubquery (EAggNullable _)             = False
  exprHasNoSubquery (EAggOfGroup _)              = False
  exprHasNoSubquery (ECoalesce a b)              = andB (exprHasNoSubquery a) (exprHasNoSubquery b)
  exprHasNoSubquery (ECase ((c, v) ::: ws) e)    =
    andB (andB (exprHasNoSubquery c) (exprHasNoSubquery v)) (andB (pairsHaveNoSubquery ws) (exprHasNoSubquery e))
  exprHasNoSubquery (ECaseSimple x ((c, v) ::: ws) e) =
    andB (exprHasNoSubquery x)
         (andB (andB (exprHasNoSubquery c) (exprHasNoSubquery v)) (andB (pairsHaveNoSubquery ws) (exprHasNoSubquery e)))
  exprHasNoSubquery (EArray _ es)                = exprsHaveNoSubquery es
  exprHasNoSubquery (ERow (f ::: fs))            = andB (exprHasNoSubquery f) (exprsHaveNoSubquery fs)
  exprHasNoSubquery (EArraySubquery _)           = False
  exprHasNoSubquery (EInitPlan _)                = False
  exprHasNoSubquery (EEqAny a b)                 = andB (exprHasNoSubquery a) (exprHasNoSubquery b)
  exprHasNoSubquery (EInList a (b ::: bs))       = andB (exprHasNoSubquery a) (andB (exprHasNoSubquery b) (exprsHaveNoSubquery bs))
  exprHasNoSubquery (EBetween a b c)             = andB (exprHasNoSubquery a) (andB (exprHasNoSubquery b) (exprHasNoSubquery c))
  exprHasNoSubquery (ELike a b c)                = andB (exprHasNoSubquery a) (andB (exprHasNoSubquery b) (exprHasNoSubquery c))
  exprHasNoSubquery (EIsNfc e)                   = exprHasNoSubquery e
  exprHasNoSubquery (ERunning _ _ _)             = False
  exprHasNoSubquery (ERunningBefore _ _ _)       = False
  exprHasNoSubquery (EWindow _ _)                = False

  public export
  exprsHaveNoSubquery : List (SqlExpr 0 NotNull) -> Bool
  exprsHaveNoSubquery []        = True
  exprsHaveNoSubquery (e :: es) = andB (exprHasNoSubquery e) (exprsHaveNoSubquery es)

  public export
  pairsHaveNoSubquery : List (SqlExpr 0 NotNull, SqlExpr 0 NotNull) -> Bool
  pairsHaveNoSubquery []             = True
  pairsHaveNoSubquery ((a, b) :: ws) = andB (andB (exprHasNoSubquery a) (exprHasNoSubquery b)) (pairsHaveNoSubquery ws)

public export
selectItemHasNoSubquery : SelectItem 0 -> Bool
selectItemHasNoSubquery (SelectExpr e _) = exprHasNoSubquery e
selectItemHasNoSubquery (SelectTerm _ _) = False
selectItemHasNoSubquery SelectStar       = False

public export
selectItemsHaveNoSubquery : List (SelectItem 0) -> Bool
selectItemsHaveNoSubquery []        = True
selectItemsHaveNoSubquery (i :: is) = andB (selectItemHasNoSubquery i) (selectItemsHaveNoSubquery is)

||| Whether a view query is a pure single-table column projection (no CTEs, no DISTINCT, single named table in FROM, no
||| WHERE/GROUP BY/HAVING/ORDER BY/LIMIT/OFFSET, and no subquery/aggregate/window expression in its select list —
||| specifically rejecting diverged `TySet` `EArraySubquery` items).
public export
isPureColumnProjection : SelectStmt 0 -> Bool
isPureColumnProjection
  (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (i ::: is) [FromTable (Named _) _] NoWhere [] NoHaving)) [] NoLimit NoOffset) =
  andB (selectItemHasNoSubquery i) (selectItemsHaveNoSubquery is)
isPureColumnProjection _ = False

||| Whether a view of security class `sec` and body `query` may omit `WITH (security_barrier = true)`: true only for
||| `SourceBarrierView` and `ConsumerBarrierView` over a pure column projection (`isPureColumnProjection query = True`).
public export
allowsBarrierless : ViewSecurity -> SelectStmt 0 -> Bool
allowsBarrierless SourceBarrierView   query = isPureColumnProjection query
allowsBarrierless ConsumerBarrierView query = isPureColumnProjection query
allowsBarrierless _                   _     = False

public export
record ViewObj where
  constructor MkViewObj
  name          : QualIdent
  security      : ViewSecurity
  barrier       : ViewBarrier
  owner         : ViewOwner security
  query         : SelectStmt 0
  0 barrierSafe : barrier = Barrierless -> allowsBarrierless security query = True

public export
data PolicyCommand = ForSelect | ForInsert | ForUpdate | ForDelete

-- Who a policy of each command may be for: read, policy reader, maintainer and writer roles read; only writer
-- and maintainer roles write; never a login.
public export
data PolicyGrantee : PolicyCommand -> RoleKind -> Type where
  ReadsAsRead         : PolicyGrantee ForSelect ReadRole
  ReadsAsPolicyReader : PolicyGrantee ForSelect PolicyReaderRole
  ||| The reader owner reads every row of a table a reader entry reads (Ddl.Reader): its entries state the rows.
  ReadsAsReaderOwner  : PolicyGrantee ForSelect ReaderOwnerRole
  ||| The publisher role reads every row of a table a source view reads (Ddl.Published): the source view runs as
  ||| <root>__publisher (NOBYPASSRLS), so without a FOR SELECT policy PostgreSQL's RLS default-deny hides every row.
  ReadsAsPublisher    : PolicyGrantee ForSelect PublisherRole
  WriterCommand       : PolicyGrantee c WriterRole
  MaintainerCommand   : PolicyGrantee c MaintainerRole
  ||| The internals role reads and writes what a stored relation's maintenance does (Lower.Program), every row.
  InternalsCommand    : PolicyGrantee c InternalsRole

-- Per command, UPDATE stating both USING and WITH CHECK.
public export
data RlsClauses : PolicyCommand -> Type where
  SelectUsing      : SqlExpr 0 NotNull -> RlsClauses ForSelect
  InsertCheck      : SqlExpr 0 NotNull -> RlsClauses ForInsert
  UpdateUsingCheck : SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> RlsClauses ForUpdate
  DeleteUsing      : SqlExpr 0 NotNull -> RlsClauses ForDelete

public export
data RlsPolicyObj : Type where
  MkRlsPolicyObj : (name : SqlIdent) -> (table : QualIdent) -> (c : PolicyCommand) -> (k : RoleKind)
                -> PolicyGrantee c k -> RoleRef k -> RlsClauses c -> RlsPolicyObj

||| Who installs, a stated fact of the installation: PostgreSQL's bootstrap superuser (a self-hosted server), the only
||| role that owns pg_catalog's functions and so the only one whose REVOKE on them takes effect; or a managed service's
||| administrator (RDS's rds_superuser, PlanetScale's default role: NOSUPERUSER), whose REVOKE on a pg_catalog function
||| stock PostgreSQL 19 answers with WARNING 01006 "no privileges could be revoked" and revokes nothing.
public export
data InstallerPrivilege = BootstrapSuperuser | ManagedAdministrator

||| The authority to change a pg_catalog object's privileges: held only by an installer that is the bootstrap superuser.
||| Minted only by `catalogReach`, so a catalog revoke exists only for an installation that declared that installer.
export
data CatalogAuthority : Type where
  HeldByBootstrapSuperuser : CatalogAuthority

||| Whether an installation's installer reaches pg_catalog's privileges.
public export
data CatalogReach : Type where
  CatalogRevocable : CatalogAuthority -> CatalogReach
  CatalogOutOfReach : CatalogReach

export
catalogReach : InstallerPrivilege -> CatalogReach
catalogReach BootstrapSuperuser = CatalogRevocable HeldByBootstrapSuperuser
catalogReach ManagedAdministrator = CatalogOutOfReach

||| A PUBLIC default the installation revokes, closed: EXECUTE on every pg_catalog function that writes a large object
||| (they persist in pg_largeobject, a write no grizzle program serves). Its signatures are pg_proc's in PostgreSQL 19.
public export
data PublicRevoke = LargeObjectWrites

||| The pg_catalog functions that write a large object, each one signature (pg_proc's in PostgreSQL 19); Ddl.Print
||| spells each.
public export
data RevokedFn
  = LoCreate | LoCreat | LoFromBytea | LoWrite | LoPut | LoTruncate | LoTruncate64 | LoUnlink | LoImport | LoImportOid

||| The pg_catalog functions a revoke names, in the order its statement names them.
export
revokedFunctions : PublicRevoke -> NonEmpty RevokedFn
revokedFunctions LargeObjectWrites =
  MkNonEmpty LoCreate [LoCreat, LoFromBytea, LoWrite, LoPut, LoTruncate, LoTruncate64, LoUnlink, LoImport, LoImportOid]

public export
data DbObject : (0 ev : Evidence) -> Type where
  DbSchema        : SqlIdent -> DbObject ev
  DbRole          : RoleObj -> DbObject ev
  DbMembership    : MembershipObj -> DbObject ev
  DbDomain        : DomainObj -> DbObject ev
  DbComposite     : CompositeObj -> DbObject ev
  DbTable         : TableObj -> DbObject ev
  DbForeignKey    : ForeignKeyObj -> DbObject ev
  DbIndex         : IndexObj -> DbObject ev
  DbView          : ViewObj -> DbObject ev
  DbFunction      : FunctionObj -> DbObject ev
  DbWriteFunction : WriteFunctionObj ev -> DbObject ev
  DbGrant         : (k : RoleKind) -> GrantObj k -> DbObject ev
  DbRlsEnable     : QualIdent -> DbObject ev
  DbRlsPolicy     : RlsPolicyObj -> DbObject ev
  ||| A privilege PostgreSQL grants PUBLIC by default, revoked database-wide (Ddl.Reader: only grizzle's write programs
  ||| write, and stock PostgreSQL lets every login write large objects), by an installer holding the catalog's
  ||| authority (its REVOKE takes effect).
  DbPublicRevoke  : CatalogAuthority -> PublicRevoke -> DbObject ev

||| An object carried to another evidence (PlPgSql.Carry): a write function's proofs carried (carryWriteFunction),
||| every other object, which holds no proof, as itself.
export
carryObject : (0 c : Carry a b) -> DbObject a -> DbObject b
carryObject _ (DbSchema s)         = DbSchema s
carryObject _ (DbRole r)           = DbRole r
carryObject _ (DbMembership m)     = DbMembership m
carryObject _ (DbDomain d)         = DbDomain d
carryObject _ (DbComposite c)      = DbComposite c
carryObject _ (DbTable t)          = DbTable t
carryObject _ (DbForeignKey k)     = DbForeignKey k
carryObject _ (DbIndex i)          = DbIndex i
carryObject _ (DbView v)           = DbView v
carryObject _ (DbFunction fn)      = DbFunction fn
carryObject c (DbWriteFunction w)  = DbWriteFunction (carryWriteFunction c w)
carryObject _ (DbGrant k g)        = DbGrant k g
carryObject _ (DbRlsEnable q)      = DbRlsEnable q
carryObject _ (DbRlsPolicy p)      = DbRlsPolicy p
carryObject _ (DbPublicRevoke c r) = DbPublicRevoke c r
