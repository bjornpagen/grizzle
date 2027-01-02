module Grizzle.Ddl.Print

-- The DDL printer: one DbObject to the PostgreSQL 19 statements that create it, in order. It is the only producer
-- of DDL text, built of Sql.Print's tokens (one vocabulary and one renderer for every statement grizzle writes). Fixed
-- forms are printed here once: every table USING heap, every NOT NULL named, every SECURITY DEFINER function with
-- its one proconfig and its owner, PUBLIC's EXECUTE revoked from every function, EXECUTE granted to its callers.

import Data.List
import Data.Vect
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast as Desc
import Grizzle.PgAxiom
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
import Grizzle.Ddl.Key
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object

%default total

-- `pg_catalog.<x>`
pgc : Sql -> Sql
pgc x = kw KPgCatalog <+> pu PDot <+> x

-- `CONSTRAINT <name>`
named : SqlIdent -> Sql
named n = kw KConstraint <~> ident n

-- Roles -------------------------------------------------------------------------------------------------------------

roleAttributes : RoleKind -> Sql
roleAttributes LoginRole        = kws [KLogin, KNoinherit, KNobypassrls]
roleAttributes PsqlLoginRole    = kws [KLogin, KNoinherit, KNobypassrls]
roleAttributes ReadRole         = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes WriterRole       = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes MaintainerRole   = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes PolicyReaderRole = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes InternalsRole    = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes ReaderOwnerRole  = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes PublisherRole    = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes ImportRole       = kws [KNologin, KNoinherit, KNobypassrls]
roleAttributes OfferRole        = kws [KNologin, KNoinherit, KNobypassrls]

||| The text form of every value that crosses the wire, as the runtime's codecs read it: UTC timestamps, ISO dates
||| read year-month-day, postgres intervals, shortest exact floats. A closed set, each with its one setting and value,
||| so no form can be stated twice, left out of a list built from it, or given another value.
data WireForm = UtcZone | IsoYmdDates | PostgresIntervals | ShortestFloats

wireForms : List WireForm
wireForms = [UtcZone, IsoYmdDates, PostgresIntervals, ShortestFloats]

-- A wire form's setting and its value as SET writes it.
wireSetting : WireForm -> (Setting, Sql)
wireSetting UtcZone           = (TimeZone, plain PlainUtc)
wireSetting IsoYmdDates       = (DateStyle, plain PlainIsoYmd)
wireSetting PostgresIntervals = (IntervalStyle, plain PlainPostgres)
wireSetting ShortestFloats    = (ExtraFloatDigits, nat 1)

-- `SET <setting> = <value>`
setTo : (Setting, Sql) -> Sql
setTo (s, v) = kw KSet <~> assign (settingTok s) v

-- A login states its own session settings (a pooler such as Hyperdrive may not forward startup options): its prepared
-- reads plan generically (the approved setting) and every wire form holds whatever the server's or the database's
-- defaults (a role's setting outranks the database's). Every other role runs only inside a transaction its login
-- opened, so the login's settings are the ones that hold. A SECURITY DEFINER function states the wire forms again in
-- its own proconfig (definerConfig), so its body computes under them whatever its caller's session holds (a generated
-- body sets none of them; a plain SET inside a body would still outlive the call, PostgreSQL's documented rule).
loginSettings : List (Setting, Sql)
loginSettings =
  (PlanCacheMode, kw KForceGenericPlan)
    :: (DefaultTransactionIsolation, plain PlainReadCommitted)
    :: map wireSetting wireForms
    ++ [ (IdleSessionTimeout, nat loginIdleSessionTimeoutMillis)
       , (IdleInTransactionSessionTimeout, nat loginIdleInTransactionTimeoutMillis) ]

-- A psql login's sessions open every transaction read-only (Ddl.Reader): each of PostgreSQL 19's large-object writers
-- (be-fsstubs.c: lo_creat, lo_create, lo_open INV_WRITE, lowrite, lo_import, lo_truncate, lo_truncate64, lo_unlink,
-- lo_from_bytea, lo_put) calls PreventCommandIfReadOnly first, so none writes unless the session sets the default
-- back, which a USERSET setting lets it; the surface's guard bans the psql surface once one did.
psqlReadOnly : (Setting, Sql)
psqlReadOnly = (DefaultTransactionReadOnly, kw KOnWord)

-- A psql login resolves unqualified names in its installation's reader schema first, then pg_catalog (never public),
-- so bare views and reader entries resolve directly while keeping system functions reachable.
psqlSearchPath : SqlIdent -> List (Setting, Sql)
psqlSearchPath n = case identObj n of
  Name.PsqlLoginRole root _ => [(SearchPath, commaSep [ident (spell (ReaderSchema root)), kw KPgCatalog])]
  _ => []

||| A login's CONNECTION LIMIT, as CREATE ROLE and ALTER ROLE state it.
export
connectionLimit : ConnLimit -> Sql
connectionLimit c = kws [KConnection, KLimit] <~> nat (integerToNat c.value)

||| A psql login's `SET statement_timeout = <ms>`, as ALTER ROLE states it.
export
psqlStatementTimeout : Desc.PositiveInt -> Sql
psqlStatementTimeout t = setTo (StatementTimeout, nat (integerToNat t.value))

||| The pre-statement_timeout statements of a `PsqlLoginRole` as v5 snapshots recorded them (used by `Migrate.Draft`
||| to verify a legacy `LoginSessions` stored role differs only by the added `statement_timeout`).
export
legacyPsqlRoleSql : SqlIdent -> ConnLimit -> NonEmpty Sql
legacyPsqlRoleSql n c =
  MkNonEmpty (kws [KCreate, KRole] <~> ident n <~> roleAttributes PsqlLoginRole <~> connectionLimit c)
    (map (\st => kws [KAlter, KRole] <~> ident n <~> setTo st)
      ([ psqlReadOnly
       , (DefaultTransactionIsolation, plain PlainReadCommitted)
       , (IdleSessionTimeout, nat loginIdleSessionTimeoutMillis)
       , (IdleInTransactionSessionTimeout, nat loginIdleInTransactionTimeoutMillis) ]
       ++ psqlSearchPath n))

roleSql : RoleObj -> NonEmpty Sql
roleSql (MkRoleObj n LoginRole c) =
  MkNonEmpty (kws [KCreate, KRole] <~> ident n <~> roleAttributes LoginRole <~> connectionLimit c)
    (map (\s => kws [KAlter, KRole] <~> ident n <~> setTo s) loginSettings)
roleSql (MkRoleObj n PsqlLoginRole s) =
  MkNonEmpty (kws [KCreate, KRole] <~> ident n <~> roleAttributes PsqlLoginRole <~> connectionLimit s.connections)
    (map (\st => kws [KAlter, KRole] <~> ident n <~> setTo st)
      ([ psqlReadOnly
       , (DefaultTransactionIsolation, plain PlainReadCommitted)
       , (IdleSessionTimeout, nat loginIdleSessionTimeoutMillis)
       , (IdleInTransactionSessionTimeout, nat loginIdleInTransactionTimeoutMillis)
       , (StatementTimeout, nat (integerToNat s.statementTimeoutMillis.value)) ]
       ++ psqlSearchPath n))
roleSql (MkRoleObj n k _) = neSingleton (kws [KCreate, KRole] <~> ident n <~> roleAttributes k)

membershipSql : MembershipObj -> Sql
membershipSql m =
  kw KGrant <~> ident (roleIdent m.readRole) <~> kw KTo <~> ident (roleIdent m.login)
    <~> commaSep [kws [KWith, KInherit, KFalseWord], kws [KSet, KTrueWord]]

-- Checks, domains and composite types ---------------------------------------------------------------------------
-- A refinement check's predicate with VALUE read as the given subject (the column, in a table CHECK). A CHECK holds
-- no subquery (PostgreSQL refuses one), so subquery nodes are returned as they are.
mutual
  substValue : SqlExpr 0 NotNull -> SqlExpr 0 n -> SqlExpr 0 n
  substValue v EDomainValue           = v
  substValue v (EFieldAccess e f)     = EFieldAccess (substValue v e) f
  substValue v (ESumArm e a)          = ESumArm (substValue v e) a
  substValue v (EArrayFirst e)        = EArrayFirst (substValue v e)
  substValue v (EUnOp o e)            = EUnOp o (substValue v e)
  substValue v (EBinOp o a b)         = EBinOp o (substValue v a) (substValue v b)
  substValue v (ECast e t)            = ECast (substValue v e) t
  substValue v (EFnCall f as)         = EFnCall f (substAll v as)
  substValue v (ECoalesce a b)        = ECoalesce (substValue v a) (substValue v b)
  substValue v (EEqAny a b)           = EEqAny (substValue v a) (substValue v b)
  substValue v (EInList a (b ::: bs)) = EInList (substValue v a) (substValue v b ::: substAll v bs)
  substValue v (EBetween a b c)       = EBetween (substValue v a) (substValue v b) (substValue v c)
  substValue v (ELike a b c)          = ELike (substValue v a) (substValue v b) (substValue v c)
  substValue v (EIsNfc e)             = EIsNfc (substValue v e)
  substValue v (EArray t es)          = EArray t (substAll v es)
  substValue v (ERow (e ::: es))      = ERow (substValue v e ::: substAll v es)
  substValue v (ESetConfig st ok e)   = ESetConfig st ok (substValue v e)
  substValue v (ECase (w ::: ws) e)   = ECase (substWhen v w ::: substWhens v ws) (substValue v e)
  substValue v (ECaseSimple x (w ::: ws) e) =
    ECaseSimple (substValue v x) (substWhen v w ::: substWhens v ws) (substValue v e)
  substValue _ (ELit l)               = ELit l
  substValue _ (EParam i)             = EParam i
  substValue _ (ECol a c)             = ECol a c
  substValue _ (EUnqualCol c)         = EUnqualCol c
  substValue _ (EVar x)               = EVar x
  substValue _ (EExcluded c)          = EExcluded c
  substValue _ (ECurrentSetting st)   = ECurrentSetting st
  substValue _ (ECurrentSettingMissingOk st) = ECurrentSettingMissingOk st
  substValue v (EArrayLower e)        = EArrayLower (substValue v e)
  substValue v (EArrayNdims e)        = EArrayNdims (substValue v e)
  substValue v (EArrayNoNulls t e)    = EArrayNoNulls t (substValue v e)
  substValue _ EAggCountStar          = EAggCountStar
  substValue _ ESessionUser           = ESessionUser
  -- A CHECK holds no aggregate or subquery (PostgreSQL refuses each), so these keep their terms.
  substValue _ (EAggNullable a)       = EAggNullable a
  substValue _ (EAggOfGroup a)        = EAggOfGroup a
  substValue _ (EArraySubquery q)     = EArraySubquery q
  substValue v (EInitPlan e)          = EInitPlan (substValue v e)
  substValue _ (ERunning a ps os)      = ERunning a ps os
  substValue _ (ERunningBefore a ps os) = ERunningBefore a ps os
  substValue _ (EWindow a ps)          = EWindow a ps

  substAll : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull)
  substAll _ []        = []
  substAll v (e :: es) = substValue v e :: substAll v es

  substWhen : SqlExpr 0 NotNull -> (SqlExpr 0 NotNull, SqlExpr 0 NotNull) -> (SqlExpr 0 NotNull, SqlExpr 0 NotNull)
  substWhen v (c, x) = (substValue v c, substValue v x)

  substWhens : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull, SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull, SqlExpr 0 NotNull)
  substWhens _ []        = []
  substWhens v (w :: ws) = substWhen v w :: substWhens v ws

-- A check's predicate over a subject: VALUE in a domain, the column in a table CHECK, so one check prints the same
-- predicate in both. A pattern is Regex.Ir's ARE under PostgreSQL's ~ (a search, as a pattern means).
export
checkExpr : SqlExpr 0 NotNull -> CheckPred -> SqlExpr 0 NotNull
checkExpr v (ByteBoundCheck b)    = EBinOp OpLte (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
checkExpr v (ByteLengthCheck b)   = EBinOp OpEq (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
checkExpr v NfcCheck              = EIsNfc v
checkExpr v IntegralCheck         = EBinOp OpEq (EFnCall (Catalog FnScale) [v]) (ELit (LitInt 0))
checkExpr v (PredCheck e)         = substValue v e

export
namedCheck : SqlIdent -> SqlExpr 0 NotNull -> CheckPred -> Sql
namedCheck n v p = named n <~> kw KCheck <~> parens (exprOf (checkExpr v p))

||| A domain's check, as CREATE DOMAIN and ALTER DOMAIN state it.
export
domainCheck : NamedCheck -> Sql
domainCheck c = namedCheck c.name EDomainValue c.pred

domainSql : DomainObj -> Sql
domainSql d =
  kws [KCreate, KDomain] <~> qual d.name <~> kw KAs <~> sqlType d.base <~> kws [KNot, KNull]
    <+> concatMap (\c => sp <+> domainCheck c) d.checks

||| A bare domain (`CREATE DOMAIN <name> AS <base>` without NOT NULL or CHECKs), used during an in-place format
||| migration so `ADD COLUMN` takes zero table rewrite before `UPDATE` and `ALTER DOMAIN`.
export
domainBareSql : DomainObj -> Sql
domainBareSql d = kws [KCreate, KDomain] <~> qual d.name <~> kw KAs <~> sqlType d.base

||| `ALTER DOMAIN <name> SET NOT NULL`.
export
alterDomainSetNotNullSql : QualIdent -> Sql
alterDomainSetNotNullSql n = kws [KAlter, KDomain] <~> qual n <~> kws [KSet, KNot, KNull]

||| `ALTER DOMAIN <name> ADD CONSTRAINT ... CHECK (...)`.
export
alterDomainAddCheckSql : QualIdent -> NamedCheck -> Sql
alterDomainAddCheckSql n c = kws [KAlter, KDomain] <~> qual n <~> kw KAdd <~> domainCheck c

||| `ALTER TABLE <t> ADD COLUMN <c> <ty>` (nullable, no default: zero heap rewrite).
export
alterTableAddColumnNullableSql : QualIdent -> SqlIdent -> SqlType -> Sql
alterTableAddColumnNullableSql t c ty = kws [KAlter, KTable] <~> qual t <~> kws [KAdd, KColumn] <~> ident c <~> sqlType ty

||| `ALTER TABLE <t> DROP COLUMN <c>`.
export
alterTableDropColumnSql : QualIdent -> SqlIdent -> Sql
alterTableDropColumnSql t c = kws [KAlter, KTable] <~> qual t <~> kws [KDrop, KColumn] <~> ident c

||| `ALTER TABLE <t> ADD CONSTRAINT <nn> NOT NULL <c>`.
export
alterTableAddNotNullSql : QualIdent -> SqlIdent -> SqlIdent -> Sql
alterTableAddNotNullSql t nn c = kws [KAlter, KTable] <~> qual t <~> kw KAdd <~> named nn <~> kws [KNot, KNull] <~> ident c

||| `ALTER TABLE <t> RENAME COLUMN <old> TO <new>`.
export
alterTableRenameColumnSql : QualIdent -> SqlIdent -> SqlIdent -> Sql
alterTableRenameColumnSql t old new = kws [KAlter, KTable] <~> qual t <~> kws [KRename, KColumn] <~> ident old <~> kw KTo <~> ident new

||| `ALTER TABLE <t> RENAME CONSTRAINT <old> TO <new>`.
export
alterTableRenameConstraintSql : QualIdent -> SqlIdent -> SqlIdent -> Sql
alterTableRenameConstraintSql t old new = kws [KAlter, KTable] <~> qual t <~> kws [KRename, KConstraint] <~> ident old <~> kw KTo <~> ident new

||| `ALTER INDEX <idx> RENAME TO <new>`.
export
alterIndexRenameSql : QualIdent -> SqlIdent -> Sql
alterIndexRenameSql idx new = kws [KAlter, KIndex] <~> qual idx <~> kws [KRename, KTo] <~> ident new

compositeField : CompositeField -> Sql
compositeField f = ident f.name <~> sqlType f.type

compositeSql : CompositeObj -> Sql
compositeSql c = kws [KCreate, KType] <~> qual c.name <~> kw KAs <~> parens (commaSep (map compositeField (neToList c.fields)))

-- Tables ------------------------------------------------------------------------------------------------------------

export
columnDef : ColumnObj -> Sql
columnDef (StoredColumn n t nn Supplied) = ident n <~> sqlType t <~> named nn <~> kws [KNot, KNull]
columnDef (StoredColumn n t nn (GeneratedStored e)) =
  ident n <~> sqlType t <~> named nn <~> kws [KNot, KNull, KGenerated, KAlways, KAs] <~> parens (exprOf e) <~> kw KStored
columnDef (XactColumn n nn) =
  ident n <~> builtin TXid8 <~> named nn <~> kws [KNot, KNull, KDefault]
    <~> pgc (catalogFn FnPgCurrentXactId <+> parens neutral)

keyColumns : KeyShape -> Sql
keyColumns (PlainKey cs _)           = identList (neToList cs)
keyColumns (TemporalKey cs period _) = commaSep (map ident cs ++ [ident period <~> kws [KWithout, KOverlaps]])

export
primaryKey : (SqlIdent, KeyShape) -> Sql
primaryKey (n, k) = named n <~> kws [KPrimary, KKey] <~> parens (keyColumns k)

export
tableConstraint : TableConstraint -> Sql
tableConstraint (UniqueKey n (TemporalKey [] period _)) =
  named n <~> kws [KExclude, KUsing, KGist] <~> parens (ident period <~> kw KWith <~> op OpOverlaps)
tableConstraint (UniqueKey n k)         = named n <~> kw KUnique <~> parens (keyColumns k)
tableConstraint (RowCheck n e)          = named n <~> kw KCheck <~> parens (exprOf e)
tableConstraint (ColumnCheck n col _ p) = namedCheck n (EUnqualCol col) p

||| `ALTER TABLE <t> ADD <constraint>`.
export
alterTableAddConstraintSql : QualIdent -> TableConstraint -> Sql
alterTableAddConstraintSql t c = kws [KAlter, KTable] <~> qual t <~> kw KAdd <~> tableConstraint c

tableSql : TableObj -> Sql
tableSql t =
  (case t.persistence of { Logged => kws [KCreate, KTable]; Unlogged => kws [KCreate, KUnlogged, KTable] })
    <~> qual t.name
    <~> parens (commaSep (map columnDef (neToList t.columns) ++ primaryKey t.primaryKey :: map tableConstraint t.constraints))
    <~> kws [KUsing, KHeap]
    <+> (case t.pages of
           FullPages => neutral
           FillTo n _ _ => sp <+> kw KWith <~> parens (assign (kw KFillfactor) (nat n)))

||| A stored derived relation's fill: its definition's rows (its planned read of every row) inserted into its table,
||| every column named in heading order.
export
fillInsert : QualIdent -> NonEmpty ColumnObj -> SelectStmt 0 -> Sql
fillInsert name cols sel =
  kws [KInsert, KInto] <~> qual name <~> parens (identList (map columnName (neToList cols))) <~> selectSql sel

-- A foreign key's columns, its target's, and its action.
refColumns : RefShape -> (Sql, Sql, Sql)
refColumns (PlainRef ps _ act) =
  ( identList (map fst (neToList ps)), identList (map snd (neToList ps))
  , case act of { NoAction => neutral; Cascade => sp <+> kws [KOn, KDelete, KCascade] } )
refColumns (PeriodRef ps p tp _) =
  ( commaSep (map (ident . fst) ps ++ [kw KPeriod <~> ident p])
  , commaSep (map (ident . snd) ps ++ [kw KPeriod <~> ident tp]), sp <+> kws [KDeferrable, KInitially, KDeferred] )

export
foreignKey : ForeignKeyObj -> Sql
foreignKey fk =
  let (cs, ts, act) = refColumns fk.shape in
  kws [KAlter, KTable] <~> qual fk.table <~> kw KAdd <~> named fk.name <~> kws [KForeign, KKey] <~> parens cs
    <~> kw KReferences <~> qual fk.target <~> parens ts <+> act

-- Indexes and views -------------------------------------------------------------------------------------------------

opClass : OpClass -> Sql
opClass DefaultOpClass   = neutral
opClass (NamedOpClass q) = sp <+> qual q
opClass GinTrgmOps       = sp <+> extensions <+> pu PDot <+> kw KGinTrgmOps

indexKey : IndexKey -> Sql
indexKey (KeyColumn c o SortAsc) = ident c <+> opClass o
indexKey (KeyColumn c o SortDesc) = ident c <+> opClass o <+> sp <+> kw KDesc
indexKey (KeyExpr e o)   = parens (exprOf e) <+> opClass o

includeWords : List SqlIdent -> Sql
includeWords [] = neutral
includeWords cs = sp <+> kw KInclude <~> parens (identList cs)

keysWords : NonEmpty IndexKey -> Sql
keysWords ks = parens (commaSep (map indexKey (neToList ks)))

ginStorageWords : GinFastUpdate -> Sql
ginStorageWords GinFastUpdateDefault = neutral
ginStorageWords GinFastUpdateOff     = sp <+> kw KWith <~> parens (assign (kw KFastupdate) (kw KOffWord))

||| Whether CREATE INDEX builds inside a transaction block (brand-new table) or CONCURRENTLY outside one (existing table).
public export
data IndexBuildMode = IndexInTx | IndexConcurrently

createIndexHead : IndexBuildMode -> Uniqueness -> Sql
createIndexHead IndexInTx NonUniqueIndex         = kws [KCreate, KIndex]
createIndexHead IndexInTx UniqueIndex            = kws [KCreate, KUnique, KIndex]
createIndexHead IndexConcurrently NonUniqueIndex = kws [KCreate, KIndex, KConcurrently]
createIndexHead IndexConcurrently UniqueIndex    = kws [KCreate, KUnique, KIndex, KConcurrently]

||| An index built in the given build mode (in-transaction or CONCURRENTLY outside a transaction block).
export
indexSqlMode : IndexBuildMode -> IndexObj -> Sql
indexSqlMode mode i =
  let on = ident i.name <~> kw KOn <~> qual i.table
      rows = case i.rows of { AllRows => neutral; Partial e => sp <+> kw KWhere <~> exprOf e }
      method = \m => sp <+> kw KUsing <~> kw m <+> sp in
  case i.spec of
    BtreeIndex u ks inc _ =>
      createIndexHead mode u <~> on <+> method KBtree <+> keysWords ks <+> includeWords inc <+> rows
    HashIndex k =>
      createIndexHead mode NonUniqueIndex <~> on <+> method KHash <+> parens (indexKey k) <+> rows
    GistIndex ks inc _ =>
      createIndexHead mode NonUniqueIndex <~> on <+> method KGist <+> keysWords ks <+> includeWords inc <+> rows
    GinIndex ks fu _ =>
      createIndexHead mode NonUniqueIndex <~> on <+> method KGin <+> keysWords ks <+> ginStorageWords fu <+> rows

||| An index built inside a transaction (fresh install or brand-new table created in the same transaction).
export
indexSql : IndexObj -> Sql
indexSql = indexSqlMode IndexInTx

||| An index built online outside a transaction block (`CREATE [UNIQUE] INDEX CONCURRENTLY`) on an existing table.
export
indexSqlConcurrently : IndexObj -> Sql
indexSqlConcurrently = indexSqlMode IndexConcurrently

||| Whether a CREATE makes a new object or replaces the one of its name (CREATE OR REPLACE).
public export
data CreateMode = CreateNew | CreateOrReplace

createWords : CreateMode -> Kw -> Sql
createWords CreateNew k       = kws [KCreate, k]
createWords CreateOrReplace k = kws [KCreate, KOr, KReplace, k]

||| A view's statements. An invoker view is one statement. A barrier view is created as its owner (Neon barrier-1
||| verdict Q2): the installer takes the owner's role for SET alone (no inheritance), gives the owner CREATE on the
||| view's schema, creates the view under SET LOCAL ROLE so PostgreSQL checks the owner's reach as it makes it, and
||| takes back the role, the schema's CREATE and its membership. It runs inside the folder's transaction. Pure column
||| projections marked `Barrierless` omit `WITH (security_barrier = true)` so PostgreSQL can pull them up for index
||| pushdown; `Barriered` views emit `WITH (security_barrier = true)`, and `InstallerOwns` keeps
||| `WITH (security_invoker = true, security_barrier = true)`.
export
viewSql : CreateMode -> ViewObj -> NonEmpty Sql
viewSql mode (MkViewObj name _ barrierMode owner query _) = case owner of
  InstallerOwns => neSingleton (createWith (commaSep [assign (kw KSecurityInvoker) (kw KTrue), barrierOpt]))
  PublisherOwns r _ => asOwner (roleIdent r)
  ImporterOwns r _ => asOwner (roleIdent r)
  ReaderOwns r _ => asOwner (roleIdent r)
  GateOwns => neSingleton (createWith barrierOpt)
  where
    barrierOpt : Sql
    barrierOpt = assign (kw KSecurityBarrier) (kw KTrue)
    createWith : Sql -> Sql
    createWith opts = createWords mode KView <~> qual name <~> kw KWith <~> parens opts <~> kw KAs <~> selectSql query
    createPlain : Sql
    createPlain = createWords mode KView <~> qual name <~> kw KAs <~> selectSql query
    ownedCreate : Sql
    ownedCreate = case barrierMode of
      Barrierless => createPlain
      Barriered   => createWith barrierOpt
    asOwner : SqlIdent -> NonEmpty Sql
    asOwner o =
      MkNonEmpty (kw KGrant <~> ident o <~> kws [KTo, KCurrentUser] <~> commaSep [kws [KWith, KInherit, KFalseWord], kws [KSet, KTrueWord]])
        [ kws [KGrant, KCreate, KOn, KSchema] <~> ident name.schema <~> kw KTo <~> ident o
        , kws [KSet, KLocal, KRole] <~> ident o
        , ownedCreate
        , kws [KReset, KRole]
        , kws [KRevoke, KCreate, KOn, KSchema] <~> ident name.schema <~> kw KFrom <~> ident o
        , kw KRevoke <~> ident o <~> kws [KFrom, KCurrentUser] ]

||| Toggles `security_barrier` on an existing view in place without rewriting its query (`ALTER VIEW <name> RESET
||| (security_barrier)` for `Barrierless`, `ALTER VIEW <name> SET (security_barrier = true)` for `Barriered`), running
||| under `SET LOCAL ROLE` as the view's owner for role-owned barrier views (no `GRANT CREATE ON SCHEMA` is needed for
||| `ALTER VIEW`).
export
alterViewBarrierSql : ViewObj -> NonEmpty Sql
alterViewBarrierSql (MkViewObj name _ barrierMode owner _ _) = case owner of
  InstallerOwns     => neSingleton alterStmt
  GateOwns          => neSingleton alterStmt
  PublisherOwns r _ => asOwner True (roleIdent r)
  ImporterOwns r _  => asOwner True (roleIdent r)
  ReaderOwns r _    => asOwner False (roleIdent r)
  where
    alterStmt : Sql
    alterStmt = case barrierMode of
      Barrierless => kws [KAlter, KView] <~> qual name <~> kw KReset <~> parens (kw KSecurityBarrier)
      Barriered   => kws [KAlter, KView] <~> qual name <~> kw KSet <~> parens (assign (kw KSecurityBarrier) (kw KTrue))
    asOwner : Bool -> SqlIdent -> NonEmpty Sql
    asOwner tempUsage o =
      MkNonEmpty (kw KGrant <~> ident o <~> kws [KTo, KCurrentUser] <~> commaSep [kws [KWith, KInherit, KFalseWord], kws [KSet, KTrueWord]])
        ((if tempUsage then [kws [KGrant, KUsage, KOn, KSchema] <~> ident name.schema <~> kw KTo <~> ident o] else [])
          ++ [ kws [KSet, KLocal, KRole] <~> ident o
             , alterStmt
             , kws [KReset, KRole] ]
          ++ (if tempUsage then [kws [KRevoke, KUsage, KOn, KSchema] <~> ident name.schema <~> kw KFrom <~> ident o] else [])
          ++ [ kw KRevoke <~> ident o <~> kws [KFrom, KCurrentUser] ])

||| Replaces an existing installer-owned v5 reader `InvokerView` with its v6 `ReaderOwnerRole`-owned
||| `ReaderBarrierView` (`DROP VIEW` as installer clears legacy `security_invoker`, domain-typed SRF columns, and
||| installer-granted ACLs; `viewSql CreateNew` immediately recreates the barrier view as `<root>__reader_owner` in the
||| same transaction, followed by `ReplaceGrant` re-issuing column SELECT grants as `<root>__reader_owner`).
export
transferViewSql : ViewObj -> NonEmpty Sql
transferViewSql v@(MkViewObj name _ _ (ReaderOwns _ _) _ _) =
  MkNonEmpty (kws [KDrop, KView] <~> qual name) (neToList (viewSql CreateNew v))
transferViewSql v = viewSql CreateOrReplace v

-- Functions ---------------------------------------------------------------------------------------------------------

volatilityWord : Grizzle.Ddl.Function.Volatility -> Sql
volatilityWord Grizzle.Ddl.Function.Volatile  = kw KVolatile
volatilityWord Grizzle.Ddl.Function.Stable    = kw KStable
volatilityWord Grizzle.Ddl.Function.Immutable = kw KImmutable

-- The one proconfig of every SECURITY DEFINER function, and nothing else: callees never inherit a caller's
-- search_path or advice, RLS stays on, statements plan generically. pg_temp is listed last: unlisted, it is searched
-- first for relations and types (namespace.c), so a caller's temporary object would shadow an installed one inside the
-- owner's rights. The advice is reset only under AdviceOn, where the server loads pg_plan_advice and defines the
-- setting: one no loaded module defines is a placeholder, which only a superuser may name in a SET clause, and which
-- plans nothing. No claims setting is named: a custom setting is always a placeholder, and the one body that reads the
-- writer's claims (a write's) sets them first (Sql.Print fnBodySql).
definerConfig : AdviceMode -> Sql
definerConfig advice =
  kws [KSecurity, KDefiner]
    <~> setTo (SearchPath, commaSep [kw KPgCatalog, kw KPgTemp]) <~> setTo (RowSecurity, kw KOnWord)
    <~> setTo (PlanCacheMode, kw KForceGenericPlan)
    <+> adviceReset advice
    <+> concatMap (\f => sp <+> setTo (wireSetting f)) wireForms
  where
    adviceReset : AdviceMode -> Sql
    adviceReset AdviceOff = neutral
    adviceReset AdviceOn = sp <+> setTo (PlanAdvice, plain PlainEmpty)

paramDef : FnParam -> Sql
paramDef p = ident p.name <~> sqlType p.type

resultWords : FnResult -> Sql
resultWords ResultVoid       = kws [KReturns, KVoid]
resultWords (ResultType t)   = kw KReturns <~> sqlType t
resultWords (ResultSetOf q)  = kws [KReturns, KSetof] <~> qual q
resultWords (ResultTable fs) = kws [KReturns, KTable] <~> parens (commaSep (map compositeField (neToList fs)))

-- A function's header after its parameters, before `rest`: a load apply's RETURNS TABLE; a write's nothing, its OUT
-- parameters (outDefs) answering its one row.
answered : FnReturns -> Sql -> Sql
answered (ReturnsOuts _) rest = rest
answered (ReturnsTableOf cs) rest = kws [KReturns, KTable] <~> parens (commaSep (map (\c => ident c.name <~> sqlType c.type) (forget cs))) <~> rest

-- A write function's OUT parameters, each `OUT <name> <type>`, after its parameters; none of a load apply.
outDefs : FnReturns -> List Sql
outDefs (ReturnsOuts os) = map (\(v, t) => kw KOut <~> ident v <~> sqlType t) (forget os)
outDefs (ReturnsTableOf _) = []

export
signature : QualIdent -> List FnParam -> Sql
signature n ps = qual n <+> parens (commaSep (map (\p => sqlType p.type) ps))

||| Statements run with the installer acting for a role it administers (it created the role, so it holds ADMIN OPTION
||| on it, the bootstrap superuser and a managed administrator alike): it grants itself the role, inheriting its
||| privileges (so it may replace or drop what the role owns) and able to SET it (so it may make the role an owner),
||| then takes the membership back. A managed administrator holds no membership of the roles it creates
||| (createrole_self_grant is empty by default), and a non-superuser's ALTER ... OWNER TO needs both.
||| The role owning a barrier view by its schema name (`__grizzle__<pub>__published` -> `<pub>__publisher`,
||| `__grizzle__<consumer>__imports` -> `<consumer>__importer`, `__grizzle__<root>__read` -> `<root>__reader_owner`),
||| or Missing for installer-owned relations.
export
barrierViewOwnerSchema : CatalogName -> Lookup SqlIdent
barrierViewOwnerSchema s = case parse SchemaSpace (catalogText s) of
  Found (PublishedSchema root) => Found (spell (Grizzle.Name.PublisherRole root))
  Found (ImportsSchema root) => Found (spell (Grizzle.Name.ImportRole root))
  Found (ReaderSchema root) => Found (spell (Grizzle.Name.ReaderOwnerRole root))
  _ => Missing

||| The role owning a barrier view (`__grizzle__<pub>__published` -> `<pub>__publisher`,
||| `__grizzle__<consumer>__imports` -> `<consumer>__importer`, `__grizzle__<root>__read` -> `<root>__reader_owner`),
||| or Missing for installer-owned relations.
export
barrierViewOwner : QualIdent -> Lookup SqlIdent
barrierViewOwner q = barrierViewOwnerSchema (catalogName q.schema)

||| Runs `stmts` while the installer holds `o`'s privileges (WITH INHERIT TRUE, SET TRUE), then revokes `o` from
||| CURRENT_USER. Only a role with `o`'s privileges may ALTER ... OWNER TO `o`, replace or drop what `o` owns, or
||| grant/revoke privileges on it (e.g. barrier views owned by `<pub>__publisher` or `<consumer>__importer`, while
||| keeping CURRENT_USER as schema owner so schema USAGE is preserved under non-superuser managedAdministrator).
export
actingFor : SqlIdent -> List Sql -> NonEmpty Sql
actingFor o stmts =
  MkNonEmpty (kw KGrant <~> ident o <~> kws [KTo, KCurrentUser] <~> commaSep [kws [KWith, KInherit, KTrueWord], kws [KSet, KTrueWord]])
    (stmts ++ [kw KRevoke <~> ident o <~> kws [KFrom, KCurrentUser]])

-- CREATE (or CREATE OR REPLACE), PUBLIC's EXECUTE revoked, EXECUTE to each caller, then the owner: one function, one
-- parameter list. The owner comes last because the revoke and grants run as the creating role, whose ACL entries ALTER
-- OWNER then rewrites to the new owner; revoked first by a role that no longer owns it, PUBLIC's grant would survive.
-- A SECURITY DEFINER function's statements run acting for its owner, which holds CREATE on the function's schema
-- while they run: a non-superuser's ALTER ... OWNER TO needs the new owner to hold it, and a replace needs the
-- installer to have the owner's privileges.
functionStatements : (name : QualIdent) -> (create : Sql) -> (sig : Sql) -> FnSecurity -> (callers : List SqlIdent)
                  -> NonEmpty Sql
functionStatements name create sig security callers =
  let onFn = kws [KOn, KFunction] <~> sig
      granted = (kws [KRevoke, KAll] <~> onFn <~> kws [KFrom, KPublic])
                  :: map (\r => kws [KGrant, KExecute] <~> onFn <~> kw KTo <~> ident r) callers in
  case security of
    DefinerOwnedBy o _ =>
      actingFor o ([kws [KGrant, KCreate, KOn, KSchema] <~> ident name.schema <~> kw KTo <~> ident o, create]
                   ++ granted
                   ++ [ kws [KAlter, KFunction] <~> sig <~> kws [KOwner, KTo] <~> ident o
                      , kws [KRevoke, KCreate, KOn, KSchema] <~> ident name.schema <~> kw KFrom <~> ident o ])
    Invoker => MkNonEmpty create granted

-- A body's language and its text, an E'' constant.
sourceWords : AdviceMode -> FnSource n -> (Kw, Sql)
sourceWords _ (SqlSource b _)                    = (KSqlLanguage, esc (EscSql (bodySql b)))
sourceWords _ (RefusingSource r how)             = (KPlpgsql, esc (EscSql (refusingSql r how)))
sourceWords _ (DeclaredBody PlPgSqlLanguage t p) = (KPlpgsql, esc (EscText (MkPgText t p)))
sourceWords _ (DeclaredBody SqlLanguage t p)     = (KSqlLanguage, esc (EscText (MkPgText t p)))
sourceWords _ (CursorSource b _)                 = (KPlpgsql, esc (EscSql (cursorSql (natToInteger b))))
sourceWords mode (MaintainSource m _)            = (KPlpgsql, esc (EscSql (maintainSql mode m)))
sourceWords mode (JudgeSource v a ks)            = (KPlpgsql, esc (EscSql (judgeSql mode v a ks)))
sourceWords mode (MaintainCallSource q a)        = (KPlpgsql, esc (EscSql (maintainCallSql mode q a)))
sourceWords _ (RankSource sh f)                  = (KPlpgsql, esc (EscSql (rankSql sh f)))
sourceWords _ (PolicyReaderSource q _ _ _ _)     = (KSqlLanguage, esc (EscSql (bodySql (BodySelect q))))

securityWords : FnSecurity -> Sql
securityWords (DefinerOwnedBy _ advice) = definerConfig advice
securityWords Invoker            = kws [KSecurity, KInvoker]

securityAdvice : FnSecurity -> AdviceMode
securityAdvice (DefinerOwnedBy _ advice) = advice
securityAdvice Invoker                   = AdviceOff

export
functionSql : CreateMode -> FunctionObj -> NonEmpty Sql
functionSql mode f =
  let sig = signature (fnName f) (fnParams f)
      (lang, text) = sourceWords (securityAdvice (fnSecurity f)) (fnSource f)
      create = createWords mode KFunction <~> qual (fnName f) <+> parens (commaSep (map paramDef (fnParams f)))
        <~> resultWords (fnResult f) <~> kw KLanguage <~> kw lang <~> volatilityWord (fnVolatility f)
        <~> securityWords (fnSecurity f) <~> kw KAs <~> text
   in functionStatements (fnName f) create sig (fnSecurity f) (fnCallers f)

||| Replaces an already-installed function's body in place (`CREATE OR REPLACE FUNCTION`), preserving its OID, owner
||| and existing `EXECUTE` privileges (running under `actingFor` its owner when SECURITY DEFINER so a non-superuser
||| managed administrator can replace it without touching its ACL).
export
replaceFunctionBodyOnlySql : FunctionObj -> NonEmpty Sql
replaceFunctionBodyOnlySql f =
  let (lang, text) = sourceWords (securityAdvice (fnSecurity f)) (fnSource f)
      create = createWords CreateOrReplace KFunction <~> qual (fnName f) <+> parens (commaSep (map paramDef (fnParams f)))
        <~> resultWords (fnResult f) <~> kw KLanguage <~> kw lang <~> volatilityWord (fnVolatility f)
        <~> securityWords (fnSecurity f) <~> kw KAs <~> text in
  case fnSecurity f of
    DefinerOwnedBy o _ => actingFor o [create]
    Invoker => neSingleton create

writeFunctionSql : WriteFunctionObj ev -> NonEmpty Sql
writeFunctionSql w =
  let sp' = writeSpec w
      -- a write's one row is its OUT parameters' (RETURNS record, PostgreSQL's for a function of OUT parameters), a load
      -- apply's its RETURNS TABLE
      create = kws [KCreate, KFunction] <~> qual sp'.name <+> parens (commaSep (map paramDef (toList sp'.params) ++ outDefs (fnReturns sp'.body)))
        <~> answered (fnReturns sp'.body) (kws [KLanguage, KPlpgsql, KVolatile] <~> definerConfig (writeAdvice w) <~> kw KAs
        <~> esc (EscSql (fnBodySql (writeAdvice w) sp'.binds sp'.body)))
   in functionStatements sp'.name create (signature sp'.name (toList sp'.params)) (DefinerOwnedBy (writeOwner w) (writeAdvice w))
        [writeCaller w]

-- Grants and RLS ----------------------------------------------------------------------------------------------------

||| A column privilege's keyword.
export
privilegeWord : ColumnPrivilege -> Kw
privilegeWord PrivSelect     = KSelect
privilegeWord PrivInsert     = KInsert
privilegeWord PrivUpdate     = KUpdate
privilegeWord PrivReferences = KReferences

columnGrant : ColumnPrivilege -> QualIdent -> SqlIdent -> SqlIdent -> Sql
columnGrant priv t c r =
  kws [KGrant, privilegeWord priv] <~> parens (ident c) <~> kws [KOn, KTable] <~> qual t <~> kw KTo <~> ident r

||| CONNECT given to or taken from a login on the database the statement runs in. GRANT names its database, never an
||| expression, so a DO block formats current_database() into it inside the migration's transaction. Neither statement
||| fails where it changes no ACL (a GRANT without the grant option warns; a REVOKE removes only the entries its own role
||| granted), so the block refuses (42501) an installer without CONNECT WITH GRANT OPTION before it, and after it reads
||| the database's ACL: a given CONNECT must stand there for the login, and a taken one must leave the login no CONNECT
||| at all (has_database_privilege: PUBLIC's, an inherited role's or another grantor's entry included).
public export
data ConnectChange = GiveConnect | TakeConnect

export
connectSql : {0 k : RoleKind} -> {auto 0 isLogin : LoginKind k} -> ConnectChange -> RoleRef k -> Sql
connectSql change login =
  let role = esc (EscIdent (roleIdent login))
      currentDb = pgc (catalogFn FnCurrentDatabase <+> parens neutral)
      hasPrivilege = \as => pgc (catalogFn FnHasDatabasePrivilege) <+> parens (commaSep as)
      col = \l, c => kw l <+> pu PDot <+> kw c
      refuse = \m => kws [KThen, KRaise, KInsufficientPrivilege, KUsing] <~> assign (kw KMessage) (plain (PlainMessage m))
                       <+> semi <~> kws [KEnd, KIf] <+> semi
      held = kw KExists
        <~> parens (kws [KSelect, KFrom] <~> pgc (kw KPgDatabase) <~> kw KAliasD <~> kws [KCross, KJoin, KLateral]
              <~> pgc (kw KAclexplode) <+> parens (col KAliasD KDatacl) <~> kw KAliasA
              <~> kw KJoin <~> pgc (kw KPgRoles) <~> kw KAliasR <~> kw KOn <~> assign (col KAliasR KOid) (col KAliasA KGrantee)
              <~> kw KWhere <~> assign (col KAliasD KDatname) currentDb
              <~> kw KAnd <~> assign (col KAliasR KRolname) role <~> kw KAnd <~> assign (col KAliasA KPrivilegeType) (plain PlainConnect))
      (command, after) = the (Sql, Sql) $ case change of
        GiveConnect => ( kws [KGrant, KConnect, KOn, KDatabase, KFormatIdent, KTo, KFormatIdent]
                       , kws [KIf, KNot] <~> held <~> refuse ConnectNotGranted )
        TakeConnect => ( kws [KRevoke, KConnect, KOn, KDatabase, KFormatIdent, KFrom, KFormatIdent]
                       , kw KIf <~> hasPrivilege [role, currentDb, plain PlainConnect] <~> refuse ConnectStillHeld )
   in kws [KDo, KLanguage, KPlpgsql]
        <~> esc (EscSql (kws [KBegin, KIf, KNot] <~> hasPrivilege [currentDb, plain PlainConnectGrantOption]
              <~> refuse ConnectGrantOptionRequired
              <~> kw KExecute <~> pgc (kw KFormatFn) <+> parens (commaSep [esc (EscSql command), currentDb, role]) <+> semi
              <~> after <~> kw KEnd <+> semi))

grantSql : GrantObj k -> Sql
grantSql (GrantConnect {login} r)         = connectSql {isLogin = login} GiveConnect r
grantSql (GrantUsage s r)                 = kws [KGrant, KUsage, KOn, KSchema] <~> ident s <~> kw KTo <~> ident (roleIdent r)
grantSql (GrantUsageOption s r)           = kws [KGrant, KUsage, KOn, KSchema] <~> ident s <~> kw KTo <~> ident (roleIdent r) <~> kws [KWith, KGrant, KOption]
grantSql (GrantSelect t c r)              = columnGrant PrivSelect t c (roleIdent r)
grantSql (GrantSelectOption t c r)        = columnGrant PrivSelect t c (roleIdent r) <~> kws [KWith, KGrant, KOption]
grantSql (GrantExternalSelect t c r)      = columnGrant PrivSelect t c (roleIdent r)
grantSql (GrantReferences t c r)          = columnGrant PrivReferences t c (roleIdent r)
grantSql (GrantStagingTableInsert t c r)  = columnGrant PrivInsert t c (roleIdent r)
grantSql (GrantInsert _ t c r)            = columnGrant PrivInsert t c (roleIdent r)
grantSql (GrantUpdate _ t c r)            = columnGrant PrivUpdate t c (roleIdent r)
grantSql (GrantDelete _ t r)              = kws [KGrant, KDelete, KOn, KTable] <~> qual t <~> kw KTo <~> ident (roleIdent r)
grantSql (GrantLockShare t r)             = kws [KGrant, KSelect, KOn, KTable] <~> qual t <~> kw KTo <~> ident (roleIdent r)

commandWord : PolicyCommand -> Kw
commandWord ForSelect = KSelect
commandWord ForInsert = KInsert
commandWord ForUpdate = KUpdate
commandWord ForDelete = KDelete

export
clauses : RlsClauses c -> Sql
clauses (SelectUsing u)        = kw KUsing <~> parens (exprOf u)
clauses (InsertCheck c)        = kws [KWith, KCheck] <~> parens (exprOf c)
clauses (UpdateUsingCheck u c) = kw KUsing <~> parens (exprOf u) <~> kws [KWith, KCheck] <~> parens (exprOf c)
clauses (DeleteUsing u)        = kw KUsing <~> parens (exprOf u)

policySql : RlsPolicyObj -> Sql
policySql (MkRlsPolicyObj n t c _ _ r cl) =
  kws [KCreate, KPolicy] <~> ident n <~> kw KOn <~> qual t <~> kws [KAs, KPermissive, KFor, commandWord c]
    <~> kw KTo <~> ident (roleIdent r) <~> clauses cl

-- Large objects -----------------------------------------------------------------------------------------------------

||| A revoked pg_catalog function by its signature, as pg_proc states it in PostgreSQL 19.
export
revokedSig : RevokedFn -> Sql
revokedSig f =
  let (name, args) = the (Kw, List Sql) $ case f of
        LoCreate     => (KLoCreate, [kw KOid])
        LoCreat      => (KLoCreat, [kw KInteger])
        LoFromBytea  => (KLoFromBytea, [kw KOid, builtin TBytea])
        LoWrite      => (KLowrite, [kw KInteger, builtin TBytea])
        LoPut        => (KLoPut, [kw KOid, kw KBigint, builtin TBytea])
        LoTruncate   => (KLoTruncate, [kw KInteger, kw KInteger])
        LoTruncate64 => (KLoTruncate64, [kw KInteger, kw KBigint])
        LoUnlink     => (KLoUnlink, [kw KOid])
        LoImport     => (KLoImport, [builtin TText])
        LoImportOid  => (KLoImport, [builtin TText, kw KOid]) in
  pgc (kw name) <+> parens (commaSep args)

-- The printer -------------------------------------------------------------------------------------------------------

||| The statements creating one object, in the order they run, without terminators (Migrate.Print joins them).
export
ddlSql : DbObject ev -> NonEmpty Sql
ddlSql (DbSchema s)         = neSingleton (kws [KCreate, KSchema] <~> ident s)
ddlSql (DbRole r)           = roleSql r
ddlSql (DbMembership m)     = neSingleton (membershipSql m)
ddlSql (DbDomain d)         = neSingleton (domainSql d)
ddlSql (DbComposite c)      = neSingleton (compositeSql c)
ddlSql (DbTable t)          = case t.fill of
  Written => neSingleton (tableSql t)
  FilledBy _ sel => MkNonEmpty (tableSql t) [fillInsert t.name t.columns sel]
ddlSql (DbForeignKey fk)    = neSingleton (foreignKey fk)
ddlSql (DbIndex i)          = neSingleton (indexSql i)
ddlSql (DbView v)           = viewSql CreateNew v
ddlSql (DbFunction f)       = functionSql CreateNew f
ddlSql (DbWriteFunction w)  = writeFunctionSql w
ddlSql (DbGrant _ g@(GrantSelect t _ _)) = case barrierViewOwner t of
  Found o => actingFor o [grantSql g]
  Missing => neSingleton (grantSql g)
ddlSql (DbGrant _ g@(GrantSelectOption t _ _)) = case barrierViewOwner t of
  Found o => actingFor o [grantSql g]
  Missing => neSingleton (grantSql g)
ddlSql (DbGrant _ g)        = neSingleton (grantSql g)
ddlSql (DbRlsEnable t)      = neSingleton (kws [KAlter, KTable] <~> qual t <~> kws [KEnable, KRow, KLevel, KSecurity])
ddlSql (DbRlsPolicy p)      = neSingleton (policySql p)
ddlSql (DbPublicRevoke _ r) =
  neSingleton (kws [KRevoke, KExecute, KOn, KFunction] <~> commaSep (map revokedSig (neToList (revokedFunctions r)))
    <~> kws [KFrom, KPublic])

-- Name verification over lowered DDL objects -------------------------------------------------------------------------

columnObjs : ObjScope -> ObjScope -> ColumnObj -> List (ObjScope, Obj)
columnObjs sc tbl (StoredColumn n _ nn _) = [(tbl, identObj n), (sc, identObj nn)]
columnObjs sc tbl (XactColumn n nn)       = [(tbl, identObj n), (sc, identObj nn)]

constraintObj : ObjScope -> TableConstraint -> (ObjScope, Obj)
constraintObj sc (UniqueKey n _)         = (sc, identObj n)
constraintObj sc (RowCheck n _)          = (sc, identObj n)
constraintObj sc (ColumnCheck n _ _ _)   = (sc, identObj n)

||| Every PostgreSQL identifier an installation DDL object declares, tagged by its PostgreSQL namespace scope, read directly off each `SqlIdent`'s `identObj`.
export
objectObjs : DbObject ev -> List (ObjScope, Obj)
objectObjs (DbSchema s)         = [(ClusterScope, identObj s)]
objectObjs (DbRole (MkRoleObj n _ _)) = [(ClusterScope, identObj n)]
objectObjs (DbMembership _)     = []
objectObjs (DbDomain d)         =
  let sc = SchemaScope d.name.schema in
  (sc, identObj d.name.name) :: map (\c => (sc, identObj c.name)) d.checks
objectObjs (DbComposite c)      =
  let sc = SchemaScope c.name.schema
      ty = RelationScope c.name in
  (sc, identObj c.name.name) :: map (\f => (ty, identObj f.name)) (neToList c.fields)
objectObjs (DbTable t)          =
  let sc = SchemaScope t.name.schema
      tbl = RelationScope t.name in
  (sc, identObj t.name.name)
    :: (sc, identObj (fst t.primaryKey))
    :: (concatMap (columnObjs sc tbl) (neToList t.columns) ++ map (constraintObj sc) t.constraints)
objectObjs (DbForeignKey fk)    = [(SchemaScope fk.table.schema, identObj fk.name)]
objectObjs (DbIndex i)          = [(SchemaScope i.table.schema, identObj i.name)]
objectObjs (DbView v)           = [(SchemaScope v.name.schema, identObj v.name.name)]
objectObjs (DbFunction f)       = [(SchemaScope (fnName f).schema, identObj (fnName f).name)]
objectObjs (DbWriteFunction w)  = [(SchemaScope (writeSpec w).name.schema, identObj (writeSpec w).name.name)]
objectObjs (DbGrant _ _)        = []
objectObjs (DbRlsEnable _)      = []
objectObjs (DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) =
  [(RelationScope t, identObj n)]
objectObjs (DbPublicRevoke _ _) = []

||| Every identifier declared across an installation's DDL objects, with its PostgreSQL namespace scope.
export
ddlObjs : List (DbObject ev) -> List (ObjScope, Obj)
ddlObjs = concatMap objectObjs

||| Decide `AllDistinctScopedObjs` over the complete lowered DDL object list: every emitted identifier fits
||| PostgreSQL's 63-byte NAMEDATALEN (`AxNameDataLen`), round-trips through `Name.parse`, and collides with no other
||| object in its `(space, scope)`.
export
checkDdlNames : (0 ax : Holds AxNameDataLen) -> (os : List (DbObject ev)) -> ScopedNamesCheck (ddlObjs os)
checkDdlNames ax os = checkScopedNames ax (ddlObjs os)

||| Print an installation's DDL statements only with the erased proof that every emitted identifier passed
||| `checkDdlNames` (<= 63 bytes, round-tripping, distinct per namespace).
export
checkedDdlSql : (os : List (DbObject ev)) -> (0 ok : AllDistinctScopedObjs (ddlObjs os)) -> List Sql
checkedDdlSql os _ = map (<+> semi) (concatMap (\o => neToList (ddlSql o)) os)
