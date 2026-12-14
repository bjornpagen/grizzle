module Grizzle.Ddl.Print

-- The DDL printer: one DbObject to the PostgreSQL 19 statements that create it, in order. It is the only producer
-- of DDL text, built of Sql.Print's tokens (one vocabulary and one renderer for every statement grizzle writes). Fixed
-- forms are printed here once: every table USING heap, every NOT NULL named, every SECURITY DEFINER function with
-- its one proconfig and its owner, PUBLIC's EXECUTE revoked from every function, EXECUTE granted to its callers.

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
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
loginSettings = (PlanCacheMode, kw KForceGenericPlan) :: map wireSetting wireForms

roleSql : RoleObj -> NonEmpty Sql
roleSql (MkRoleObj n LoginRole) =
  MkNonEmpty (kws [KCreate, KRole] <~> ident n <~> roleAttributes LoginRole)
    (map (\s => kws [KAlter, KRole] <~> ident n <~> setTo s) loginSettings)
roleSql (MkRoleObj n k) = neSingleton (kws [KCreate, KRole] <~> ident n <~> roleAttributes k)

membershipSql : MembershipObj -> Sql
membershipSql m =
  kw KGrant <~> ident (roleIdent m.readRole) <~> kw KTo <~> ident (roleIdent m.login)
    <~> commaSep [kws [KWith, KInherit, KFalseWord], kws [KSet, KTrueWord]]

-- Checks, domains and composite types ---------------------------------------------------------------------------
-- A refinement check's predicate with VALUE read as the given subject (the column, in a table CHECK). A CHECK holds
-- no subquery (PostgreSQL refuses one), so subquery nodes are returned as they are.
mutual
  substValue : SqlExpr NotNull -> SqlExpr n -> SqlExpr n
  substValue v EDomainValue           = v
  substValue v (EFieldAccess e f)     = EFieldAccess (substValue v e) f
  substValue v (EUnOp o e)            = EUnOp o (substValue v e)
  substValue v (EBinOp o a b)         = EBinOp o (substValue v a) (substValue v b)
  substValue v (ECast e t)            = ECast (substValue v e) t
  substValue v (EFnCall f as)         = EFnCall f (substAll v as)
  substValue v (ECoalesce a b)        = ECoalesce (substValue v a) (substValue v b)
  substValue v (EEqAny a b)           = EEqAny (substValue v a) (substValue v b)
  substValue v (EInList a (b ::: bs)) = EInList (substValue v a) (substValue v b ::: substAll v bs)
  substValue v (EBetween a b c)       = EBetween (substValue v a) (substValue v b) (substValue v c)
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
  substValue _ EAggCountStar          = EAggCountStar
  substValue _ ESessionUser           = ESessionUser
  -- A CHECK holds no aggregate or subquery (PostgreSQL refuses each), so these keep their terms.
  substValue _ (EAggNullable a)       = EAggNullable a
  substValue _ (EArraySubquery q)     = EArraySubquery q
  substValue _ (EExists q)            = EExists q
  substValue _ (ENotExists q)         = ENotExists q

  substAll : SqlExpr NotNull -> List (SqlExpr NotNull) -> List (SqlExpr NotNull)
  substAll _ []        = []
  substAll v (e :: es) = substValue v e :: substAll v es

  substWhen : SqlExpr NotNull -> (SqlExpr NotNull, SqlExpr NotNull) -> (SqlExpr NotNull, SqlExpr NotNull)
  substWhen v (c, x) = (substValue v c, substValue v x)

  substWhens : SqlExpr NotNull -> List (SqlExpr NotNull, SqlExpr NotNull) -> List (SqlExpr NotNull, SqlExpr NotNull)
  substWhens _ []        = []
  substWhens v (w :: ws) = substWhen v w :: substWhens v ws

-- A check's predicate over a subject: VALUE in a domain, the column in a table CHECK, so one check prints the same
-- predicate in both. A pattern is Regex.Ir's ARE under PostgreSQL's ~ (a search, as a pattern means).
checkExpr : SqlExpr NotNull -> CheckPred -> SqlExpr NotNull
checkExpr v (ByteBoundCheck b)    = EBinOp OpLte (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
checkExpr v (ByteLengthCheck b)   = EBinOp OpEq (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
checkExpr v NfcCheck              = EIsNfc v
checkExpr v IntegralCheck         = EBinOp OpEq (EFnCall (Catalog FnScale) [v]) (ELit (LitInt 0))
checkExpr v (PredCheck e)         = substValue v e

namedCheck : SqlIdent -> SqlExpr NotNull -> CheckPred -> Sql
namedCheck n v p = named n <~> kw KCheck <~> parens (exprOf (checkExpr v p))

||| A domain's check, as CREATE DOMAIN states it.
export
printDomainCheck : NamedCheck -> String
printDomainCheck c = render (namedCheck c.name EDomainValue c.pred)

domainSql : DomainObj -> Sql
domainSql d =
  kws [KCreate, KDomain] <~> qual d.name <~> kw KAs <~> sqlType d.base <~> kws [KNot, KNull]
    <+> concatMap (\c => sp <+> namedCheck c.name EDomainValue c.pred) d.checks

compositeField : CompositeField -> Sql
compositeField f = ident f.name <~> sqlType f.type

compositeSql : CompositeObj -> Sql
compositeSql c = kws [KCreate, KType] <~> qual c.name <~> kw KAs <~> parens (commaSep (map compositeField (neToList c.fields)))

-- Tables ------------------------------------------------------------------------------------------------------------

columnDef : ColumnObj -> Sql
columnDef (StoredColumn n t nn Supplied) = ident n <~> sqlType t <~> named nn <~> kws [KNot, KNull]
columnDef (StoredColumn n t nn (GeneratedStored e)) =
  ident n <~> sqlType t <~> named nn <~> kws [KNot, KNull, KGenerated, KAlways, KAs] <~> parens (exprOf e) <~> kw KStored
columnDef (XactColumn n nn) =
  ident n <~> builtin TXid8 <~> named nn <~> kws [KNot, KNull, KDefault]
    <~> pgc (catalogFn FnPgCurrentXactId <+> parens neutral)

||| A column's definition, as CREATE TABLE and ADD COLUMN state it.
export
printColumnDef : ColumnObj -> String
printColumnDef c = render (columnDef c)

keyColumns : KeyShape -> Sql
keyColumns (PlainKey cs _)           = identList (neToList cs)
keyColumns (TemporalKey cs period _) = commaSep (map ident cs ++ [ident period <~> kws [KWithout, KOverlaps]])

primaryKey : (SqlIdent, KeyShape) -> Sql
primaryKey (n, k) = named n <~> kws [KPrimary, KKey] <~> parens (keyColumns k)

||| A table's primary key, as CREATE TABLE states it.
export
printPrimaryKey : (SqlIdent, KeyShape) -> String
printPrimaryKey k = render (primaryKey k)

tableConstraint : TableConstraint -> Sql
tableConstraint (UniqueKey n k)         = named n <~> kw KUnique <~> parens (keyColumns k)
tableConstraint (RowCheck n e)          = named n <~> kw KCheck <~> parens (exprOf e)
tableConstraint (ColumnCheck n col _ p) = namedCheck n (EUnqualCol col) p

||| A table constraint, as CREATE TABLE and ADD CONSTRAINT state it.
export
printTableConstraint : TableConstraint -> String
printTableConstraint c = render (tableConstraint c)

tableSql : TableObj -> Sql
tableSql t =
  (case t.persistence of { Logged => kws [KCreate, KTable]; Unlogged => kws [KCreate, KUnlogged, KTable] })
    <~> qual t.name
    <~> parens (commaSep (map columnDef (neToList t.columns) ++ primaryKey t.primaryKey :: map tableConstraint t.constraints))
    <~> kws [KUsing, KHeap]

-- A foreign key's columns, its target's, and its action.
refColumns : RefShape -> (Sql, Sql, Sql)
refColumns (PlainRef ps _ act) =
  ( identList (map fst (neToList ps)), identList (map snd (neToList ps))
  , case act of { NoAction => neutral; Cascade => sp <+> kws [KOn, KDelete, KCascade] } )
refColumns (PeriodRef ps p tp _) =
  ( commaSep (map (ident . fst) ps ++ [kw KPeriod <~> ident p])
  , commaSep (map (ident . snd) ps ++ [kw KPeriod <~> ident tp]), neutral )

foreignKey : ForeignKeyObj -> Sql
foreignKey fk =
  let (cs, ts, act) = refColumns fk.shape in
  kws [KAlter, KTable] <~> qual fk.table <~> kw KAdd <~> named fk.name <~> kws [KForeign, KKey] <~> parens cs
    <~> kw KReferences <~> qual fk.target <~> parens ts <+> act

export
printForeignKey : ForeignKeyObj -> String
printForeignKey fk = render (foreignKey fk)

-- Indexes and views -------------------------------------------------------------------------------------------------

opClass : OpClass -> Sql
opClass DefaultOpClass   = neutral
opClass (NamedOpClass q) = sp <+> qual q

indexKey : IndexKey -> Sql
indexKey (KeyColumn c o) = ident c <+> opClass o
indexKey (KeyExpr e o)   = parens (exprOf e) <+> opClass o

includeWords : List SqlIdent -> Sql
includeWords [] = neutral
includeWords cs = sp <+> kw KInclude <~> parens (identList cs)

keysWords : NonEmpty IndexKey -> Sql
keysWords ks = parens (commaSep (map indexKey (neToList ks)))

||| How an index is built: in the statement's transaction, or CONCURRENTLY (outside a transaction, no write blocked).
public export
data IndexBuild = BuildInTransaction | BuildConcurrently

indexSql : IndexBuild -> IndexObj -> Sql
indexSql build i =
  let on = (case build of { BuildInTransaction => neutral; BuildConcurrently => kw KConcurrently <+> sp })
             <+> ident i.name <~> kw KOn <~> qual i.table
      rows = case i.rows of { AllRows => neutral; Partial e => sp <+> kw KWhere <~> exprOf e }
      method = \m => sp <+> kw KUsing <~> kw m <+> sp in
  case i.spec of
    BtreeIndex u ks inc _ =>
      (case u of { UniqueIndex => kws [KCreate, KUnique, KIndex]; NonUniqueIndex => kws [KCreate, KIndex] })
        <~> on <+> method KBtree <+> keysWords ks <+> includeWords inc <+> rows
    HashIndex k => kws [KCreate, KIndex] <~> on <+> method KHash <+> parens (indexKey k) <+> rows
    GistIndex ks inc _ => kws [KCreate, KIndex] <~> on <+> method KGist <+> keysWords ks <+> includeWords inc <+> rows
    GinIndex ks _ => kws [KCreate, KIndex] <~> on <+> method KGin <+> keysWords ks <+> rows

||| An index's CREATE, built as stated.
export
printIndexWith : IndexBuild -> IndexObj -> String
printIndexWith build i = render (indexSql build i)

||| Whether a CREATE makes a new object or replaces the one of its name (CREATE OR REPLACE).
public export
data CreateMode = CreateNew | CreateOrReplace

createWords : CreateMode -> Kw -> Sql
createWords CreateNew k       = kws [KCreate, k]
createWords CreateOrReplace k = kws [KCreate, KOr, KReplace, k]

viewSql : CreateMode -> ViewObj -> Sql
viewSql mode v =
  createWords mode KView <~> qual v.name <~> kw KWith
    <~> parens (commaSep [assign (kw KSecurityInvoker) (kw KTrue), assign (kw KSecurityBarrier) (kw KTrue)])
    <~> kw KAs <~> selectSql v.query

||| A view's CREATE, new or replacing.
export
printViewWith : CreateMode -> ViewObj -> String
printViewWith mode v = render (viewSql mode v)

-- Functions ---------------------------------------------------------------------------------------------------------

volatilityWord : Volatility -> Sql
volatilityWord Volatile  = kw KVolatile
volatilityWord Stable    = kw KStable
volatilityWord Immutable = kw KImmutable

-- The one proconfig of every SECURITY DEFINER function, and nothing else: callees never inherit a caller's
-- search_path, advice or claims, RLS stays on, statements plan generically. pg_temp is listed last: unlisted, it is
-- searched first for relations and types (namespace.c), so a caller's temporary object would shadow an installed one
-- inside the owner's rights.
definerConfig : Sql
definerConfig =
  kws [KSecurity, KDefiner]
    <~> setTo (SearchPath, commaSep [kw KPgCatalog, kw KPgTemp]) <~> setTo (RowSecurity, kw KOnWord)
    <~> setTo (PlanCacheMode, kw KForceGenericPlan) <~> setTo (PlanAdvice, plain PlainEmpty)
    <~> setTo (ClaimsWrite, plain PlainEmpty)
    <+> concatMap (\f => sp <+> setTo (wireSetting f)) wireForms

paramDef : FnParam -> Sql
paramDef p = ident p.name <~> sqlType p.type

resultWords : FnResult -> Sql
resultWords ResultVoid       = kws [KReturns, KVoid]
resultWords (ResultType t)   = kw KReturns <~> sqlType t
resultWords (ResultSetOf q)  = kws [KReturns, KSetof] <~> qual q
resultWords (ResultTable fs) = kws [KReturns, KTable] <~> parens (commaSep (map compositeField (neToList fs)))

returnsWords : FnReturns -> Sql
returnsWords ReturnsVoid      = kws [KReturns, KVoid]
returnsWords (Returns t)      = kw KReturns <~> sqlType t
returnsWords (ReturnsSetOf q) = kws [KReturns, KSetof] <~> qual q

signature : QualIdent -> List FnParam -> Sql
signature n ps = qual n <+> parens (commaSep (map (\p => sqlType p.type) ps))

export
signatureOf : QualIdent -> List FnParam -> String
signatureOf n ps = render (signature n ps)

-- CREATE, PUBLIC's EXECUTE revoked, EXECUTE to each caller, then the owner: one function, one parameter list. The
-- owner comes last because the revoke and grants run as the creating role, whose ACL entries ALTER OWNER then
-- rewrites to the new owner; revoked first by a role that no longer owns it, PUBLIC's grant would survive.
functionStatements : (create : Sql) -> (sig : Sql) -> FnSecurity -> (callers : List SqlIdent) -> NonEmpty Sql
functionStatements create sig security callers =
  let onFn = kws [KOn, KFunction] <~> sig
      granted = (kws [KRevoke, KAll] <~> onFn <~> kws [KFrom, KPublic])
                  :: map (\r => kws [KGrant, KExecute] <~> onFn <~> kw KTo <~> ident r) callers in
  MkNonEmpty create (case security of
    DefinerOwnedBy o => granted ++ [kws [KAlter, KFunction] <~> sig <~> kws [KOwner, KTo] <~> ident o]
    Invoker          => granted)

-- A body's language and its text, an E'' constant.
sourceWords : FnSource -> (Kw, Sql)
sourceWords (SqlSource b)                      = (KSqlLanguage, esc (EscSql (bodySql b)))
sourceWords (RefusingSource r how)             = (KPlpgsql, esc (EscSql (refusingSql r how)))
sourceWords (DeclaredBody PlPgSqlLanguage t p) = (KPlpgsql, esc (EscText (MkPgText t p)))
sourceWords (DeclaredBody SqlLanguage t p)     = (KSqlLanguage, esc (EscText (MkPgText t p)))

securityWords : FnSecurity -> Sql
securityWords (DefinerOwnedBy _) = definerConfig
securityWords Invoker            = kws [KSecurity, KInvoker]

functionSql : CreateMode -> FunctionObj -> NonEmpty Sql
functionSql mode f =
  let sig = signature (fnName f) (fnParams f)
      (lang, text) = sourceWords (fnSource f)
      create = createWords mode KFunction <~> qual (fnName f) <+> parens (commaSep (map paramDef (fnParams f)))
        <~> resultWords (fnResult f) <~> kw KLanguage <~> kw lang <~> volatilityWord (fnVolatility f)
        <~> securityWords (fnSecurity f) <~> kw KAs <~> text
   in functionStatements create sig (fnSecurity f) (fnCallers f)

||| A function's statements, its CREATE or CREATE OR REPLACE first.
export
printFunctionWith : CreateMode -> FunctionObj -> NonEmpty String
printFunctionWith mode f = neMap render (functionSql mode f)

writeFunctionSql : WriteFunctionObj lockEv -> NonEmpty Sql
writeFunctionSql w =
  let sp' = writeSpec w
      create = kws [KCreate, KFunction] <~> qual sp'.name <+> parens (commaSep (map paramDef sp'.params))
        <~> returnsWords (fnReturns sp'.body) <~> kws [KLanguage, KPlpgsql, KVolatile] <~> definerConfig <~> kw KAs
        <~> esc (EscSql (fnBodySql sp'.body))
   in functionStatements create (signature sp'.name sp'.params) (DefinerOwnedBy (writeOwner w)) [writeCaller w]

-- Grants and RLS ----------------------------------------------------------------------------------------------------

privilegeWord : ColumnPrivilege -> Kw
privilegeWord PrivSelect = KSelect
privilegeWord PrivInsert = KInsert
privilegeWord PrivUpdate = KUpdate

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

connectSql : ConnectChange -> RoleRef LoginRole -> Sql
connectSql change login =
  let role = esc (EscIdent (roleIdent login))
      currentDb = pgc (catalogFn FnCurrentDatabase <+> parens neutral)
      hasPrivilege = \as => pgc (catalogFn FnHasDatabasePrivilege) <+> parens (commaSep as)
      col = \l, c => local l <+> pu PDot <+> kw c
      refuse = \m => kws [KThen, KRaise, KInsufficientPrivilege, KUsing] <~> assign (kw KMessage) (plain (PlainMessage m))
                       <+> semi <~> kws [KEnd, KIf] <+> semi
      held = kw KExists
        <~> parens (kws [KSelect, KFrom] <~> pgc (kw KPgDatabase) <~> local LocalD <~> kws [KCross, KJoin, KLateral]
              <~> pgc (kw KAclexplode) <+> parens (col LocalD KDatacl) <~> local LocalA
              <~> kw KJoin <~> pgc (kw KPgRoles) <~> local LocalR <~> kw KOn <~> assign (col LocalR KOid) (col LocalA KGrantee)
              <~> kw KWhere <~> assign (col LocalD KDatname) currentDb
              <~> kw KAnd <~> assign (col LocalR KRolname) role <~> kw KAnd <~> assign (col LocalA KPrivilegeType) (plain PlainConnect))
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

export
printConnect : ConnectChange -> RoleRef LoginRole -> String
printConnect change login = render (connectSql change login)

grantSql : GrantObj k -> Sql
grantSql (GrantConnect r)                 = connectSql GiveConnect r
grantSql (GrantUsage s r)                 = kws [KGrant, KUsage, KOn, KSchema] <~> ident s <~> kw KTo <~> ident (roleIdent r)
grantSql (GrantSelect t c r)              = columnGrant PrivSelect t c (roleIdent r)
grantSql (GrantStagingTableInsert t c r)  = columnGrant PrivInsert t c (roleIdent r)
grantSql (GrantInsert _ t c r)            = columnGrant PrivInsert t c (roleIdent r)
grantSql (GrantUpdate _ t c r)            = columnGrant PrivUpdate t c (roleIdent r)
grantSql (GrantDelete _ t r)              = kws [KGrant, KDelete, KOn, KTable] <~> qual t <~> kw KTo <~> ident (roleIdent r)

commandWord : PolicyCommand -> Kw
commandWord ForSelect = KSelect
commandWord ForInsert = KInsert
commandWord ForUpdate = KUpdate
commandWord ForDelete = KDelete

clauses : RlsClauses c -> Sql
clauses (SelectUsing u)        = kw KUsing <~> parens (exprOf u)
clauses (InsertCheck c)        = kws [KWith, KCheck] <~> parens (exprOf c)
clauses (UpdateUsingCheck u c) = kw KUsing <~> parens (exprOf u) <~> kws [KWith, KCheck] <~> parens (exprOf c)
clauses (DeleteUsing u)        = kw KUsing <~> parens (exprOf u)

export
clauseWords : RlsClauses c -> String
clauseWords c = render (clauses c)

policySql : RlsPolicyObj -> Sql
policySql (MkRlsPolicyObj n t c _ _ r cl) =
  kws [KCreate, KPolicy] <~> ident n <~> kw KOn <~> qual t <~> kws [KAs, KPermissive, KFor, commandWord c]
    <~> kw KTo <~> ident (roleIdent r) <~> clauses cl

-- The printer -------------------------------------------------------------------------------------------------------

||| The statements creating one object, in the order they run, without terminators (Migrate.Print joins them).
export
printDdl : DbObject lockEv -> NonEmpty String
printDdl (DbSchema s)        = neSingleton (render (kws [KCreate, KSchema] <~> ident s))
printDdl (DbRole r)          = neMap render (roleSql r)
printDdl (DbMembership m)    = neSingleton (render (membershipSql m))
printDdl (DbDomain d)        = neSingleton (render (domainSql d))
printDdl (DbComposite c)     = neSingleton (render (compositeSql c))
printDdl (DbTable t)         = neSingleton (render (tableSql t))
printDdl (DbForeignKey fk)   = neSingleton (render (foreignKey fk))
printDdl (DbIndex i)         = neSingleton (render (indexSql BuildInTransaction i))
printDdl (DbView v)          = neSingleton (render (viewSql CreateNew v))
printDdl (DbFunction f)      = neMap render (functionSql CreateNew f)
printDdl (DbWriteFunction w) = neMap render (writeFunctionSql w)
printDdl (DbGrant _ g)       = neSingleton (render (grantSql g))
printDdl (DbRlsEnable t)     = neSingleton (render (kws [KAlter, KTable] <~> qual t <~> kws [KEnable, KRow, KLevel, KSecurity]))
printDdl (DbRlsPolicy p)     = neSingleton (render (policySql p))
printDdl (DbPublicRevoke _ r) =
  neSingleton ("REVOKE EXECUTE ON FUNCTION " ++ joinBy ", " (neToList (revokedFunctions r)) ++ " FROM PUBLIC")
