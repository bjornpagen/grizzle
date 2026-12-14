module Grizzle.Ddl.Print

-- The DDL printer: one DbObject to the PostgreSQL 19 statements that create it, in order. It is the only producer
-- of DDL text; expressions, types, identifiers, queries, literals and PL/pgSQL bodies go through Sql.Print. Fixed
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

commaSep : List String -> String
commaSep = joinBy ", "

identList : List SqlIdent -> String
identList xs = commaSep (map printIdent xs)

parens : String -> String
parens s = "(" ++ s ++ ")"

-- Roles -------------------------------------------------------------------------------------------------------------

roleAttributes : RoleKind -> String
roleAttributes LoginRole        = "LOGIN NOINHERIT NOBYPASSRLS"
roleAttributes PsqlLoginRole    = "LOGIN NOINHERIT NOBYPASSRLS"
roleAttributes ReadRole         = "NOLOGIN NOINHERIT NOBYPASSRLS"
roleAttributes WriterRole       = "NOLOGIN NOINHERIT NOBYPASSRLS"
roleAttributes MaintainerRole   = "NOLOGIN NOINHERIT NOBYPASSRLS"
roleAttributes PolicyReaderRole = "NOLOGIN NOINHERIT NOBYPASSRLS"
roleAttributes InternalsRole    = "NOLOGIN NOINHERIT NOBYPASSRLS"
roleAttributes ReaderOwnerRole  = "NOLOGIN NOINHERIT NOBYPASSRLS"

||| The text form of every value that crosses the wire, as the runtime's codecs read it: UTC timestamps, ISO dates
||| read year-month-day, postgres intervals, shortest exact floats. A closed set, each with its one setting and value,
||| so no form can be stated twice, left out of a list built from it, or given another value.
public export
data WireForm = UtcZone | IsoYmdDates | PostgresIntervals | ShortestFloats

export
wireForms : List WireForm
wireForms = [UtcZone, IsoYmdDates, PostgresIntervals, ShortestFloats]

||| A wire form's setting and its value as SET writes it.
export
wireSetting : WireForm -> (Setting, String)
wireSetting UtcZone           = (TimeZone, "'UTC'")
wireSetting IsoYmdDates       = (DateStyle, "'ISO, YMD'")
wireSetting PostgresIntervals = (IntervalStyle, "'postgres'")
wireSetting ShortestFloats    = (ExtraFloatDigits, "1")

-- A login states its own session settings (a pooler such as Hyperdrive may not forward startup options): its prepared
-- reads plan generically (the approved setting) and every wire form holds whatever the server's or the database's
-- defaults (a role's setting outranks the database's). Every other role runs only inside a transaction its login
-- opened, so the login's settings are the ones that hold. A SECURITY DEFINER function states the wire forms again in
-- its own proconfig (definerConfig), so its body computes under them whatever its caller's session holds (a generated
-- body sets none of them; a plain SET inside a body would still outlive the call, PostgreSQL's documented rule).
loginSettings : List (Setting, String)
loginSettings = (PlanCacheMode, "force_generic_plan") :: map wireSetting wireForms

printRole : RoleObj -> NonEmpty String
printRole (MkRoleObj n LoginRole) =
  MkNonEmpty ("CREATE ROLE " ++ printIdent n ++ " " ++ roleAttributes LoginRole)
    (map (\(s, v) => "ALTER ROLE " ++ printIdent n ++ " SET " ++ settingName s ++ " = " ++ v) loginSettings)
printRole (MkRoleObj n k) = neSingleton ("CREATE ROLE " ++ printIdent n ++ " " ++ roleAttributes k)

printMembership : MembershipObj -> String
printMembership m =
  "GRANT " ++ printIdent (roleIdent m.readRole) ++ " TO " ++ printIdent (roleIdent m.login) ++ " WITH INHERIT FALSE, SET TRUE"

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
checkExpr v (PatternCheck are ok) = EBinOp OpRegexMatch v (ELit (LitText are ok))
checkExpr v (ByteBoundCheck b)    = EBinOp OpLte (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
checkExpr v (ByteLengthCheck b)   = EBinOp OpEq (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
checkExpr v NfcCheck              = EIsNfc v
checkExpr v IntegralCheck         = EBinOp OpEq (EFnCall (Catalog FnScale) [v]) (ELit (LitInt 0))
checkExpr v (PredCheck e)         = substValue v e

namedCheck : SqlIdent -> SqlExpr NotNull -> CheckPred -> String
namedCheck n v p = "CONSTRAINT " ++ printIdent n ++ " CHECK " ++ parens (printExpr (checkExpr v p))

||| A domain's check, as CREATE DOMAIN states it.
export
printDomainCheck : NamedCheck -> String
printDomainCheck c = namedCheck c.name EDomainValue c.pred

printDomain : DomainObj -> String
printDomain d =
  unwords (["CREATE DOMAIN", printQual d.name, "AS", printType d.base, "NOT NULL"] ++ map printDomainCheck d.checks)

compositeField : CompositeField -> String
compositeField f = printIdent f.name ++ " " ++ printType f.type

printComposite : CompositeObj -> String
printComposite c =
  "CREATE TYPE " ++ printQual c.name ++ " AS " ++ parens (commaSep (map compositeField (neToList c.fields)))

-- Tables ------------------------------------------------------------------------------------------------------------

||| A column's definition, as CREATE TABLE and ADD COLUMN state it.
export
printColumnDef : ColumnObj -> String
printColumnDef (StoredColumn n t nn Supplied) =
  printIdent n ++ " " ++ printType t ++ " CONSTRAINT " ++ printIdent nn ++ " NOT NULL"
printColumnDef (StoredColumn n t nn (GeneratedStored e)) =
  printIdent n ++ " " ++ printType t ++ " CONSTRAINT " ++ printIdent nn ++ " NOT NULL GENERATED ALWAYS AS "
    ++ parens (printExpr e) ++ " STORED"
printColumnDef (XactColumn n nn) =
  printIdent n ++ " xid8 CONSTRAINT " ++ printIdent nn ++ " NOT NULL DEFAULT pg_catalog.pg_current_xact_id()"

keyColumns : KeyShape -> String
keyColumns (PlainKey cs _)          = identList (neToList cs)
keyColumns (TemporalKey cs period _) = commaSep (map printIdent cs ++ [printIdent period ++ " WITHOUT OVERLAPS"])

||| A table's primary key, as CREATE TABLE states it.
export
printPrimaryKey : (SqlIdent, KeyShape) -> String
printPrimaryKey (n, k) = "CONSTRAINT " ++ printIdent n ++ " PRIMARY KEY " ++ parens (keyColumns k)

||| A table constraint, as CREATE TABLE and ADD CONSTRAINT state it.
export
printTableConstraint : TableConstraint -> String
printTableConstraint (UniqueKey n k)             = "CONSTRAINT " ++ printIdent n ++ " UNIQUE " ++ parens (keyColumns k)
printTableConstraint (RowCheck n e)              = "CONSTRAINT " ++ printIdent n ++ " CHECK " ++ parens (printExpr e)
printTableConstraint (ColumnCheck n col _ p) = namedCheck n (EUnqualCol col) p

printTable : TableObj -> String
printTable t =
  (case t.persistence of { Logged => "CREATE TABLE "; Unlogged => "CREATE UNLOGGED TABLE " })
    ++ printQual t.name ++ " "
    ++ parens (commaSep (map printColumnDef (neToList t.columns) ++ printPrimaryKey t.primaryKey
                         :: map printTableConstraint t.constraints))
    ++ " USING heap"

refColumns : RefShape -> (String, String, String)
refColumns (PlainRef ps _ act) =
  ( identList (map fst (neToList ps)), identList (map snd (neToList ps))
  , case act of { NoAction => ""; Cascade => " ON DELETE CASCADE" } )
refColumns (PeriodRef ps p tp _) =
  ( commaSep (map (printIdent . fst) ps ++ ["PERIOD " ++ printIdent p])
  , commaSep (map (printIdent . snd) ps ++ ["PERIOD " ++ printIdent tp]), "" )

export
printForeignKey : ForeignKeyObj -> String
printForeignKey fk =
  let (cs, ts, act) = refColumns fk.shape in
  "ALTER TABLE " ++ printQual fk.table ++ " ADD CONSTRAINT " ++ printIdent fk.name ++ " FOREIGN KEY " ++ parens cs
    ++ " REFERENCES " ++ printQual fk.target ++ " " ++ parens ts ++ act

-- Indexes and views -------------------------------------------------------------------------------------------------

indexKey : IndexKey -> String
indexKey (KeyColumn c o) = printIdent c ++ opClass o
  where
    opClass : OpClass -> String
    opClass DefaultOpClass   = ""
    opClass (NamedOpClass q) = " " ++ printQual q
indexKey (KeyExpr e o) = parens (printExpr e) ++ opClass o
  where
    opClass : OpClass -> String
    opClass DefaultOpClass   = ""
    opClass (NamedOpClass q) = " " ++ printQual q

includeWords : List SqlIdent -> String
includeWords [] = ""
includeWords cs = " INCLUDE " ++ parens (identList cs)

keysWords : NonEmpty IndexKey -> String
keysWords ks = parens (commaSep (map indexKey (neToList ks)))

||| How an index is built: in the statement's transaction, or CONCURRENTLY (outside a transaction, no write blocked).
public export
data IndexBuild = BuildInTransaction | BuildConcurrently

buildWord : IndexBuild -> String
buildWord BuildInTransaction = ""
buildWord BuildConcurrently  = "CONCURRENTLY "

||| An index's CREATE, built as stated.
export
printIndexWith : IndexBuild -> IndexObj -> String
printIndexWith build i =
  let on = buildWord build ++ printIdent i.name ++ " ON " ++ printQual i.table
      rows = case i.rows of { AllRows => ""; Partial e => " WHERE " ++ printExpr e } in
  case i.spec of
    BtreeIndex u ks inc _ =>
      (case u of { UniqueIndex => "CREATE UNIQUE INDEX "; NonUniqueIndex => "CREATE INDEX " })
        ++ on ++ " USING btree " ++ keysWords ks ++ includeWords inc ++ rows
    HashIndex k => "CREATE INDEX " ++ on ++ " USING hash " ++ parens (indexKey k) ++ rows
    GistIndex ks inc _ => "CREATE INDEX " ++ on ++ " USING gist " ++ keysWords ks ++ includeWords inc ++ rows
    GinIndex ks _ => "CREATE INDEX " ++ on ++ " USING gin " ++ keysWords ks ++ rows

||| Whether a CREATE makes a new object or replaces the one of its name (CREATE OR REPLACE).
public export
data CreateMode = CreateNew | CreateOrReplace

createWord : CreateMode -> String
createWord CreateNew       = "CREATE "
createWord CreateOrReplace = "CREATE OR REPLACE "

||| A view's CREATE, new or replacing.
export
printViewWith : CreateMode -> ViewObj -> String
printViewWith mode v =
  createWord mode ++ "VIEW " ++ printQual v.name ++ " WITH (security_invoker = true, security_barrier = true) AS " ++ printSelect v.query

-- Functions ---------------------------------------------------------------------------------------------------------

volatilityWord : Volatility -> String
volatilityWord Volatile  = "VOLATILE"
volatilityWord Stable    = "STABLE"
volatilityWord Immutable = "IMMUTABLE"

-- The one proconfig of every SECURITY DEFINER function, and nothing else: callees never inherit a caller's
-- search_path, advice or claims, RLS stays on, statements plan generically. pg_temp is listed last: unlisted, it is
-- searched first for relations and types (namespace.c), so a caller's temporary object would shadow an installed one
-- inside the owner's rights.
definerConfig : String
definerConfig =
  "SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan"
    ++ " SET pg_plan_advice.advice = '' SET grizzle_w.claims = ''"
    ++ concatMap (\f => let (st, v) = wireSetting f in " SET " ++ settingName st ++ " = " ++ v) wireForms

paramDef : FnParam -> String
paramDef p = printIdent p.name ++ " " ++ printType p.type

resultWords : FnResult -> String
resultWords ResultVoid       = "RETURNS void"
resultWords (ResultType t)   = "RETURNS " ++ printType t
resultWords (ResultSetOf q)  = "RETURNS SETOF " ++ printQual q
resultWords (ResultTable fs) = "RETURNS TABLE " ++ parens (commaSep (map compositeField (neToList fs)))

returnsWords : FnReturns -> String
returnsWords ReturnsVoid      = "RETURNS void"
returnsWords (Returns t)      = "RETURNS " ++ printType t
returnsWords (ReturnsSetOf q) = "RETURNS SETOF " ++ printQual q

export
signatureOf : QualIdent -> List FnParam -> String
signatureOf n ps = printQual n ++ parens (commaSep (map (\p => printType p.type) ps))

-- CREATE, PUBLIC's EXECUTE revoked, EXECUTE to each caller, then the owner: one function, one parameter list. The
-- owner comes last because the revoke and grants run as the creating role, whose ACL entries ALTER OWNER then
-- rewrites to the new owner; revoked first by a role that no longer owns it, PUBLIC's grant would survive.
functionStatements : (create : String) -> (sig : String) -> FnSecurity -> (callers : List SqlIdent) -> NonEmpty String
functionStatements create sig security callers =
  MkNonEmpty create
    (("REVOKE ALL ON FUNCTION " ++ sig ++ " FROM PUBLIC")
      :: map (\r => "GRANT EXECUTE ON FUNCTION " ++ sig ++ " TO " ++ printIdent r) callers
      ++ ownerStatement security)
  where
    ownerStatement : FnSecurity -> List String
    ownerStatement (DefinerOwnedBy o) = ["ALTER FUNCTION " ++ sig ++ " OWNER TO " ++ printIdent o]
    ownerStatement Invoker            = []

sourceWords : FnSource -> (String, String)
sourceWords (SqlSource b)                      = ("sql", printBody b)
sourceWords (RefusingSource r how)             = ("plpgsql", printRefusing r how)
sourceWords (DeclaredBody PlPgSqlLanguage t _) = ("plpgsql", t)
sourceWords (DeclaredBody SqlLanguage t _)     = ("sql", t)

securityWords : FnSecurity -> String
securityWords (DefinerOwnedBy _) = definerConfig
securityWords Invoker            = "SECURITY INVOKER"

||| A function's statements, its CREATE or CREATE OR REPLACE first.
export
printFunctionWith : CreateMode -> FunctionObj -> NonEmpty String
printFunctionWith mode f =
  let sig = signatureOf (fnName f) (fnParams f)
      (lang, text) = sourceWords (fnSource f)
      create = unwords
        [ createWord mode ++ "FUNCTION " ++ printQual (fnName f) ++ parens (commaSep (map paramDef (fnParams f)))
        , resultWords (fnResult f), "LANGUAGE", lang, volatilityWord (fnVolatility f), securityWords (fnSecurity f), "AS", printTextLiteral text ]
   in functionStatements create sig (fnSecurity f) (fnCallers f)

printWriteFunction : WriteFunctionObj lockEv -> NonEmpty String
printWriteFunction w =
  let sp = writeSpec w
      create = unwords
        [ "CREATE FUNCTION " ++ printQual sp.name ++ parens (commaSep (map paramDef sp.params))
        , returnsWords (fnReturns sp.body), "LANGUAGE plpgsql VOLATILE", definerConfig, "AS"
        , printTextLiteral (printFnBody sp.body) ]
   in functionStatements create (signatureOf sp.name sp.params) (DefinerOwnedBy (writeOwner w)) [writeCaller w]

placeholders : Nat -> List FnParam -> List String
placeholders _ []        = []
placeholders i (_ :: ps) = ("$" ++ show i) :: placeholders (S i) ps

||| The call reference a program sends: the function's rows, its arguments $1.. in signature order.
export
printCall : WriteFunctionObj lockEv -> String
printCall w =
  let sp = writeSpec w in "SELECT * FROM " ++ printQual sp.name ++ parens (commaSep (placeholders 1 sp.params))

-- Grants and RLS ----------------------------------------------------------------------------------------------------

columnGrant : ColumnPrivilege -> QualIdent -> SqlIdent -> SqlIdent -> String
columnGrant priv t c r =
  "GRANT " ++ privilegeText priv ++ " " ++ parens (printIdent c) ++ " ON TABLE " ++ printQual t ++ " TO " ++ printIdent r

||| CONNECT given to or taken from a login on the database the statement runs in. GRANT names its database, never an
||| expression, so a DO block formats current_database() into it inside the migration's transaction. Neither statement
||| fails where it changes no ACL (a GRANT without the grant option warns; a REVOKE removes only the entries its own role
||| granted), so the block refuses (42501) an installer without CONNECT WITH GRANT OPTION before it, and after it reads
||| the database's ACL: a given CONNECT must stand there for the login, and a taken one must leave the login no CONNECT
||| at all (has_database_privilege: PUBLIC's, an inherited role's or another grantor's entry included).
public export
data ConnectChange = GiveConnect | TakeConnect

export
printConnect : ConnectChange -> RoleRef LoginRole -> String
printConnect change login =
  let role = printTextLiteral (identText (roleIdent login))
      held = "EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a"
        ++ " JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database()"
        ++ " AND r.rolname = " ++ role ++ " AND a.privilege_type = 'CONNECT')"
      (command, after) = the (String, String) $ case change of
        GiveConnect => ("GRANT CONNECT ON DATABASE %I TO %I",
                        "IF NOT " ++ held ++ " THEN RAISE insufficient_privilege USING MESSAGE = 'database CONNECT not granted'; END IF;")
        TakeConnect => ("REVOKE CONNECT ON DATABASE %I FROM %I",
                        "IF pg_catalog.has_database_privilege(" ++ role ++ ", pg_catalog.current_database(), 'CONNECT')"
                          ++ " THEN RAISE insufficient_privilege USING MESSAGE = 'the login still holds CONNECT on the database'; END IF;")
   in "DO LANGUAGE plpgsql " ++ printTextLiteral
      ("BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), 'CONNECT WITH GRANT OPTION')"
        ++ " THEN RAISE insufficient_privilege USING MESSAGE = 'database CONNECT grant option required'; END IF;"
        ++ " EXECUTE pg_catalog.format(" ++ printTextLiteral command ++ ", pg_catalog.current_database(), " ++ role ++ "); "
        ++ after ++ " END;")

printGrant : GrantObj k -> String
printGrant (GrantConnect r)                 = printConnect GiveConnect r
printGrant (GrantUsage s r)                = "GRANT USAGE ON SCHEMA " ++ printIdent s ++ " TO " ++ printIdent (roleIdent r)
printGrant (GrantSelect t c r)             = columnGrant PrivSelect t c (roleIdent r)
printGrant (GrantStagingTableInsert t c r) = columnGrant PrivInsert t c (roleIdent r)
printGrant (GrantInsert _ t c r)           = columnGrant PrivInsert t c (roleIdent r)
printGrant (GrantUpdate _ t c r)           = columnGrant PrivUpdate t c (roleIdent r)
printGrant (GrantDelete _ t r)             = "GRANT DELETE ON TABLE " ++ printQual t ++ " TO " ++ printIdent (roleIdent r)

export
commandWord : PolicyCommand -> String
commandWord ForSelect = "SELECT"
commandWord ForInsert = "INSERT"
commandWord ForUpdate = "UPDATE"
commandWord ForDelete = "DELETE"

export
clauseWords : RlsClauses c -> String
clauseWords (SelectUsing u)        = "USING " ++ parens (printExpr u)
clauseWords (InsertCheck c)        = "WITH CHECK " ++ parens (printExpr c)
clauseWords (UpdateUsingCheck u c) = "USING " ++ parens (printExpr u) ++ " WITH CHECK " ++ parens (printExpr c)
clauseWords (DeleteUsing u)        = "USING " ++ parens (printExpr u)

printPolicy : RlsPolicyObj -> String
printPolicy (MkRlsPolicyObj n t c _ _ r cl) =
  "CREATE POLICY " ++ printIdent n ++ " ON " ++ printQual t ++ " AS PERMISSIVE FOR " ++ commandWord c
    ++ " TO " ++ printIdent (roleIdent r) ++ " " ++ clauseWords cl

-- The printer -------------------------------------------------------------------------------------------------------

||| The statements creating one object, in the order they run, without terminators (Migrate.Print joins them).
export
printDdl : DbObject lockEv -> NonEmpty String
printDdl (DbSchema s)        = neSingleton ("CREATE SCHEMA " ++ printIdent s)
printDdl (DbRole r)          = printRole r
printDdl (DbMembership m)    = neSingleton (printMembership m)
printDdl (DbDomain d)        = neSingleton (printDomain d)
printDdl (DbComposite c)     = neSingleton (printComposite c)
printDdl (DbTable t)         = neSingleton (printTable t)
printDdl (DbForeignKey fk)   = neSingleton (printForeignKey fk)
printDdl (DbIndex i)         = neSingleton (printIndexWith BuildInTransaction i)
printDdl (DbView v)          = neSingleton (printViewWith CreateNew v)
printDdl (DbFunction f)      = printFunctionWith CreateNew f
printDdl (DbWriteFunction w) = printWriteFunction w
printDdl (DbGrant _ g)       = neSingleton (printGrant g)
printDdl (DbRlsEnable t)     = neSingleton ("ALTER TABLE " ++ printQual t ++ " ENABLE ROW LEVEL SECURITY")
printDdl (DbRlsPolicy p)     = neSingleton (printPolicy p)
printDdl (DbPublicRevoke _ r) =
  neSingleton ("REVOKE EXECUTE ON FUNCTION " ++ commaSep (neToList (revokedFunctions r)) ++ " FROM PUBLIC")
