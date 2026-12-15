module Grizzle.Ddl.Print

-- The DDL printer: one DbObject to the PostgreSQL 19 statements that create it, in order. It is the only producer
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- of DDL text; expressions, types, identifiers, queries, literals and PL/pgSQL bodies go through Sql.Print. Fixed
=======
-- of DDL text, built of Sql.Print's tokens (one vocabulary and one renderer for every statement grizzle writes). Fixed
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- of DDL text, built of Sql.Print's tokens (one vocabulary and one renderer for every statement grizzle writes). Fixed
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- of DDL text, built of Sql.Print's tokens (one vocabulary and one renderer for every statement grizzle writes). Fixed
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- of DDL text, built of Sql.Print's tokens (one vocabulary and one renderer for every statement grizzle writes). Fixed
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- forms are printed here once: every table USING heap, every NOT NULL named, every SECURITY DEFINER function with
-- its one proconfig and its owner, PUBLIC's EXECUTE revoked from every function, EXECUTE granted to its callers.

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Vect
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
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
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Ddl.Key
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Ddl.Key
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Ddl.Key
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Ddl.Key
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
commaSep : List String -> String
commaSep = joinBy ", "

identList : List SqlIdent -> String
identList xs = commaSep (map printIdent xs)

parens : String -> String
parens s = "(" ++ s ++ ")"

-- Roles -------------------------------------------------------------------------------------------------------------

roleAttributes : RoleKind -> String
roleAttributes LoginRole = "LOGIN NOINHERIT NOBYPASSRLS"
roleAttributes _         = "NOLOGIN NOINHERIT NOBYPASSRLS"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| The text form of every value that crosses the wire, as the runtime's codecs read it: UTC timestamps, ISO dates
||| read year-month-day, postgres intervals, shortest exact floats. A closed set, each with its one setting and value,
||| so no form can be stated twice, left out of a list built from it, or given another value.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- A login states its own session settings (a pooler such as Hyperdrive may not forward startup options): its prepared
-- reads plan generically (the approved setting) and every wire form holds whatever the server's or the database's
-- defaults (a role's setting outranks the database's). Every other role runs only inside a transaction its login
-- opened, so the login's settings are the ones that hold. A SECURITY DEFINER function states the wire forms again in
-- its own proconfig (definerConfig), so its body computes under them whatever its caller's session holds (a generated
-- body sets none of them; a plain SET inside a body would still outlive the call, PostgreSQL's documented rule).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
loginSettings : List (Setting, Sql)
loginSettings = (PlanCacheMode, kw KForceGenericPlan) :: map wireSetting wireForms

-- A psql login's sessions open every transaction read-only (Ddl.Reader): each of PostgreSQL 19's large-object writers
-- (be-fsstubs.c: lo_creat, lo_create, lo_open INV_WRITE, lowrite, lo_import, lo_truncate, lo_truncate64, lo_unlink,
-- lo_from_bytea, lo_put) calls PreventCommandIfReadOnly first, so none writes unless the session sets the default
-- back, which a USERSET setting lets it; the surface's guard bans the psql surface once one did.
psqlReadOnly : (Setting, Sql)
psqlReadOnly = (DefaultTransactionReadOnly, kw KOnWord)

||| A login's CONNECTION LIMIT, as CREATE ROLE and ALTER ROLE state it.
export
connectionLimit : ConnLimit -> Sql
connectionLimit c = kws [KConnection, KLimit] <~> nat (integerToNat c.value)

roleSql : RoleObj -> NonEmpty Sql
roleSql (MkRoleObj n LoginRole c) =
  MkNonEmpty (kws [KCreate, KRole] <~> ident n <~> roleAttributes LoginRole <~> connectionLimit c)
    (map (\s => kws [KAlter, KRole] <~> ident n <~> setTo s) loginSettings)
roleSql (MkRoleObj n PsqlLoginRole c) =
  MkNonEmpty (kws [KCreate, KRole] <~> ident n <~> roleAttributes PsqlLoginRole <~> connectionLimit c)
    [kws [KAlter, KRole] <~> ident n <~> setTo psqlReadOnly]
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  substValue v (EAggCount d e)        = EAggCount d (substValue v e)
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  -- A CHECK holds no aggregate and no subquery (PostgreSQL refuses both), so these keep their terms.
  substValue _ (EAggGrouped a)        = EAggGrouped a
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  substValue _ ESessionUser           = ESessionUser
  -- A CHECK holds no aggregate or subquery (PostgreSQL refuses each), so these keep their terms.
  substValue _ (EAggNullable a)       = EAggNullable a
  substValue _ (EAggOfGroup a)        = EAggOfGroup a
  substValue _ (EArraySubquery q)     = EArraySubquery q
  substValue _ (ERunning a ps os)      = ERunning a ps os
  substValue _ (ERunningBefore a ps os) = ERunningBefore a ps os

  substAll : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull)
  substAll _ []        = []
  substAll v (e :: es) = substValue v e :: substAll v es

  substWhen : SqlExpr 0 NotNull -> (SqlExpr 0 NotNull, SqlExpr 0 NotNull) -> (SqlExpr 0 NotNull, SqlExpr 0 NotNull)
  substWhen v (c, x) = (substValue v c, substValue v x)

  substWhens : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull, SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull, SqlExpr 0 NotNull)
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
  substWhens _ []        = []
  substWhens v (w :: ws) = substWhen v w :: substWhens v ws

-- A check's predicate over a subject: VALUE in a domain, the column in a table CHECK, so one check prints the same
-- predicate in both. A pattern is Regex.Ir's ARE under PostgreSQL's ~ (a search, as a pattern means).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
checkExpr : SqlExpr NotNull -> CheckPred -> SqlExpr NotNull
checkExpr v (PatternCheck are ok) = EBinOp OpRegexMatch v (ELit (LitText are ok))
checkExpr v (ByteBoundCheck b)    = EBinOp OpLte (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
checkExpr : SqlExpr 0 NotNull -> CheckPred -> SqlExpr 0 NotNull
checkExpr v (ByteBoundCheck b)    = EBinOp OpLte (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
checkExpr v (ByteLengthCheck b)   = EBinOp OpEq (EFnCall (Catalog FnOctetLength) [v]) (ELit (LitInt (natToInteger b)))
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
checkExpr v NfcCheck              = EIsNfc v
checkExpr v IntegralCheck         = EBinOp OpEq (EFnCall (Catalog FnScale) [v]) (ELit (LitInt 0))
checkExpr v (PredCheck e)         = substValue v e

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

||| An index's CREATE, or its CREATE ... CONCURRENTLY (outside a transaction, no write blocked).
export
printIndexWith : (concurrently : Bool) -> IndexObj -> String
printIndexWith conc i =
  let on = (if conc then "CONCURRENTLY " else "") ++ printIdent i.name ++ " ON " ++ printQual i.table
      rows = case i.rows of { AllRows => ""; Partial e => " WHERE " ++ printExpr e } in
  case i.spec of
    BtreeIndex u ks inc _ =>
      (case u of { UniqueIndex => "CREATE UNIQUE INDEX "; NonUniqueIndex => "CREATE INDEX " })
        ++ on ++ " USING btree " ++ keysWords ks ++ includeWords inc ++ rows
    HashIndex k => "CREATE INDEX " ++ on ++ " USING hash " ++ parens (indexKey k) ++ rows
    GistIndex ks inc _ => "CREATE INDEX " ++ on ++ " USING gist " ++ keysWords ks ++ includeWords inc ++ rows
    GinIndex ks _ => "CREATE INDEX " ++ on ++ " USING gin " ++ keysWords ks ++ rows

||| A view's CREATE, or its CREATE OR REPLACE.
export
printViewWith : (replace : Bool) -> ViewObj -> String
printViewWith rep v =
  (if rep then "CREATE OR REPLACE VIEW " else "CREATE VIEW ") ++ printQual v.name ++ " WITH (security_invoker = true, security_barrier = true) AS " ++ printSelect v.query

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
functionStatements : (create : String) -> (sig : String) -> (owner : List SqlIdent) -> (callers : List SqlIdent)
                  -> NonEmpty String
functionStatements create sig owner callers =
  MkNonEmpty create
    (("REVOKE ALL ON FUNCTION " ++ sig ++ " FROM PUBLIC")
      :: map (\r => "GRANT EXECUTE ON FUNCTION " ++ sig ++ " TO " ++ printIdent r) callers
      ++ map (\o => "ALTER FUNCTION " ++ sig ++ " OWNER TO " ++ printIdent o) owner)

sourceWords : FnSource -> (String, String)
sourceWords (SqlSource b)                      = ("sql", printBody b)
sourceWords (DeclaredBody PlPgSqlLanguage t _) = ("plpgsql", t)
sourceWords (DeclaredBody SqlLanguage t _)     = ("sql", t)

securityWords : FnSecurity -> (String, List SqlIdent)
securityWords (DefinerOwnedBy o) = (definerConfig, [o])
securityWords Invoker            = ("SECURITY INVOKER", [])

||| A function's statements, its CREATE or CREATE OR REPLACE first.
export
printFunctionWith : (replace : Bool) -> FunctionObj -> NonEmpty String
printFunctionWith rep f =
  let sig = signatureOf (fnName f) (fnParams f)
      (lang, text) = sourceWords (fnSource f)
      (sec, owner) = securityWords (fnSecurity f)
      create = unwords
        [ (if rep then "CREATE OR REPLACE FUNCTION " else "CREATE FUNCTION ") ++ printQual (fnName f) ++ parens (commaSep (map paramDef (fnParams f)))
        , resultWords (fnResult f), "LANGUAGE", lang, volatilityWord (fnVolatility f), sec, "AS", printTextLiteral text ]
   in functionStatements create sig owner (fnCallers f)

printWriteFunction : WriteFunctionObj lockEv -> NonEmpty String
printWriteFunction w =
  let sp = writeSpec w
      create = unwords
        [ "CREATE FUNCTION " ++ printQual sp.name ++ parens (commaSep (map paramDef sp.params))
        , returnsWords (fnReturns sp.body), "LANGUAGE plpgsql VOLATILE", definerConfig, "AS"
        , printTextLiteral (printFnBody sp.body) ]
   in functionStatements create (signatureOf sp.name sp.params) [writeOwner w] [writeCaller w]

placeholders : Nat -> List FnParam -> List String
placeholders _ []        = []
placeholders i (_ :: ps) = ("$" ++ show i) :: placeholders (S i) ps

||| The call reference a program sends: the function's rows, its arguments $1.. in signature order.
export
printCall : WriteFunctionObj lockEv -> String
printCall w =
  let sp = writeSpec w in "SELECT * FROM " ++ printQual sp.name ++ parens (commaSep (placeholders 1 sp.params))

-- Grants and RLS ----------------------------------------------------------------------------------------------------

columnGrant : String -> QualIdent -> NonEmpty SqlIdent -> SqlIdent -> String
columnGrant priv t cs r =
  "GRANT " ++ priv ++ " " ++ parens (identList (neToList cs)) ++ " ON TABLE " ++ printQual t ++ " TO " ++ printIdent r

printGrant : GrantObj k -> String
printGrant (GrantUsage s r)                 = "GRANT USAGE ON SCHEMA " ++ printIdent s ++ " TO " ++ printIdent (roleIdent r)
printGrant (GrantSelect t cs r)             = columnGrant "SELECT" t cs (roleIdent r)
printGrant (GrantStagingTableInsert t cs r) = columnGrant "INSERT" t cs (roleIdent r)
printGrant (GrantInsert _ t cs r)           = columnGrant "INSERT" t cs (roleIdent r)
printGrant (GrantUpdate _ t cs r)           = columnGrant "UPDATE" t cs (roleIdent r)
printGrant (GrantDelete _ t r)              = "GRANT DELETE ON TABLE " ++ printQual t ++ " TO " ++ printIdent (roleIdent r)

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
tableConstraint (UniqueKey n k)         = named n <~> kw KUnique <~> parens (keyColumns k)
tableConstraint (RowCheck n e)          = named n <~> kw KCheck <~> parens (exprOf e)
tableConstraint (ColumnCheck n col _ p) = namedCheck n (EUnqualCol col) p

tableSql : TableObj -> Sql
tableSql t =
  (case t.persistence of { Logged => kws [KCreate, KTable]; Unlogged => kws [KCreate, KUnlogged, KTable] })
    <~> qual t.name
    <~> parens (commaSep (map columnDef (neToList t.columns) ++ primaryKey t.primaryKey :: map tableConstraint t.constraints))
    <~> kws [KUsing, KHeap]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    <+> (case t.pages of
           FullPages => neutral
           FillTo n _ _ => sp <+> kw KWith <~> parens (assign (kw KFillfactor) (nat n)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    <+> (case t.pages of
           FullPages => neutral
           FillTo n _ _ => sp <+> kw KWith <~> parens (assign (kw KFillfactor) (nat n)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    <+> (case t.pages of
           FullPages => neutral
           FillTo n _ _ => sp <+> kw KWith <~> parens (assign (kw KFillfactor) (nat n)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
  , commaSep (map (ident . snd) ps ++ [kw KPeriod <~> ident tp]), neutral )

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

indexKey : IndexKey -> Sql
indexKey (KeyColumn c o SortAsc) = ident c <+> opClass o
indexKey (KeyColumn c o SortDesc) = ident c <+> opClass o <+> sp <+> kw KDesc
indexKey (KeyExpr e o)   = parens (exprOf e) <+> opClass o

includeWords : List SqlIdent -> Sql
includeWords [] = neutral
includeWords cs = sp <+> kw KInclude <~> parens (identList cs)

keysWords : NonEmpty IndexKey -> Sql
keysWords ks = parens (commaSep (map indexKey (neToList ks)))

||| An index built in the statement's transaction (never CONCURRENTLY: a folder is one transaction,
||| Migrate.Gate.inTransaction).
export
indexSql : IndexObj -> Sql
indexSql i =
  let on = ident i.name <~> kw KOn <~> qual i.table
      rows = case i.rows of { AllRows => neutral; Partial e => sp <+> kw KWhere <~> exprOf e }
      method = \m => sp <+> kw KUsing <~> kw m <+> sp in
  case i.spec of
    BtreeIndex u ks inc _ =>
      (case u of { UniqueIndex => kws [KCreate, KUnique, KIndex]; NonUniqueIndex => kws [KCreate, KIndex] })
        <~> on <+> method KBtree <+> keysWords ks <+> includeWords inc <+> rows
    HashIndex k => kws [KCreate, KIndex] <~> on <+> method KHash <+> parens (indexKey k) <+> rows
    GistIndex ks inc _ => kws [KCreate, KIndex] <~> on <+> method KGist <+> keysWords ks <+> includeWords inc <+> rows
    GinIndex ks _ => kws [KCreate, KIndex] <~> on <+> method KGin <+> keysWords ks <+> rows

||| Whether a CREATE makes a new object or replaces the one of its name (CREATE OR REPLACE).
public export
data CreateMode = CreateNew | CreateOrReplace

createWords : CreateMode -> Kw -> Sql
createWords CreateNew k       = kws [KCreate, k]
createWords CreateOrReplace k = kws [KCreate, KOr, KReplace, k]

||| A view's statements. An invoker view is one statement. A barrier view is created as its owner (Neon barrier-1
||| verdict Q2): the installer takes the owner's role for SET alone (no inheritance), gives the owner CREATE on the
||| view's schema, creates the view under SET LOCAL ROLE so PostgreSQL checks the owner's reach as it makes it, and
||| takes back the role, the schema's CREATE and its membership. It runs inside the folder's transaction.
export
viewSql : CreateMode -> ViewObj -> NonEmpty Sql
viewSql mode (MkViewObj name _ owner query) = case owner of
  InstallerOwns => neSingleton (create (commaSep [assign (kw KSecurityInvoker) (kw KTrue), barrier]))
  PublisherOwns r _ => asOwner (roleIdent r)
  ImporterOwns r _ => asOwner (roleIdent r)
  GateOwns => neSingleton (create barrier)
  where
    barrier : Sql
    barrier = assign (kw KSecurityBarrier) (kw KTrue)
    create : Sql -> Sql
    create opts = createWords mode KView <~> qual name <~> kw KWith <~> parens opts <~> kw KAs <~> selectSql query
    asOwner : SqlIdent -> NonEmpty Sql
    asOwner o =
      MkNonEmpty (kw KGrant <~> ident o <~> kws [KTo, KCurrentUser] <~> commaSep [kws [KWith, KInherit, KFalseWord], kws [KSet, KTrueWord]])
        [ kws [KGrant, KCreate, KOn, KSchema] <~> ident name.schema <~> kw KTo <~> ident o
        , kws [KSet, KLocal, KRole] <~> ident o
        , create barrier
        , kws [KReset, KRole]
        , kws [KRevoke, KCreate, KOn, KSchema] <~> ident name.schema <~> kw KFrom <~> ident o
        , kw KRevoke <~> ident o <~> kws [KFrom, KCurrentUser] ]

-- Functions ---------------------------------------------------------------------------------------------------------

volatilityWord : Volatility -> Sql
volatilityWord Volatile  = kw KVolatile
volatilityWord Stable    = kw KStable
volatilityWord Immutable = kw KImmutable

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
sourceWords : FnSource n -> (Kw, Sql)
sourceWords (SqlSource b _)                    = (KSqlLanguage, esc (EscSql (bodySql b)))
sourceWords (RefusingSource r how)             = (KPlpgsql, esc (EscSql (refusingSql r how)))
sourceWords (DeclaredBody PlPgSqlLanguage t p) = (KPlpgsql, esc (EscText (MkPgText t p)))
sourceWords (DeclaredBody SqlLanguage t p)     = (KSqlLanguage, esc (EscText (MkPgText t p)))
sourceWords (CursorSource b _)                 = (KPlpgsql, esc (EscSql (cursorSql (natToInteger b))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
sourceWords (MaintainSource stmts)              = (KPlpgsql, esc (EscSql (maintainSql stmts)))
sourceWords (JudgeSource v a ks)                = (KPlpgsql, esc (EscSql (judgeSql v a ks)))
=======
sourceWords (MaintainSource m _)                = (KPlpgsql, esc (EscSql (maintainSql m)))
sourceWords (JudgeSource v a ks)                = (KPlpgsql, esc (EscSql (judgeSql v a ks)))
sourceWords (RankSource sh f)                  = (KPlpgsql, esc (EscSql (rankSql sh f)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
sourceWords (MaintainSource m _)                = (KPlpgsql, esc (EscSql (maintainSql m)))
sourceWords (JudgeSource v a ks)                = (KPlpgsql, esc (EscSql (judgeSql v a ks)))
sourceWords (RankSource sh f)                  = (KPlpgsql, esc (EscSql (rankSql sh f)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sourceWords (MaintainSource m _)                = (KPlpgsql, esc (EscSql (maintainSql m)))
sourceWords (JudgeSource v a ks)                = (KPlpgsql, esc (EscSql (judgeSql v a ks)))
sourceWords (RankSource sh f)                  = (KPlpgsql, esc (EscSql (rankSql sh f)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

securityWords : FnSecurity -> Sql
securityWords (DefinerOwnedBy _ advice) = definerConfig advice
securityWords Invoker            = kws [KSecurity, KInvoker]

export
functionSql : CreateMode -> FunctionObj -> NonEmpty Sql
functionSql mode f =
  let sig = signature (fnName f) (fnParams f)
      (lang, text) = sourceWords (fnSource f)
      create = createWords mode KFunction <~> qual (fnName f) <+> parens (commaSep (map paramDef (fnParams f)))
        <~> resultWords (fnResult f) <~> kw KLanguage <~> kw lang <~> volatilityWord (fnVolatility f)
        <~> securityWords (fnSecurity f) <~> kw KAs <~> text
   in functionStatements (fnName f) create sig (fnSecurity f) (fnCallers f)

writeFunctionSql : WriteFunctionObj ev -> NonEmpty Sql
writeFunctionSql w =
  let sp' = writeSpec w
      -- a write's one row is its OUT parameters' (RETURNS record, PostgreSQL's for a function of OUT parameters), a load
      -- apply's its RETURNS TABLE
      create = kws [KCreate, KFunction] <~> qual sp'.name <+> parens (commaSep (map paramDef (toList sp'.params) ++ outDefs (fnReturns sp'.body)))
        <~> answered (fnReturns sp'.body) (kws [KLanguage, KPlpgsql, KVolatile] <~> definerConfig (writeAdvice w) <~> kw KAs
        <~> esc (EscSql (fnBodySql sp'.binds sp'.body)))
   in functionStatements sp'.name create (signature sp'.name (toList sp'.params)) (DefinerOwnedBy (writeOwner w) (writeAdvice w))
        [writeCaller w]

-- Grants and RLS ----------------------------------------------------------------------------------------------------

||| A column privilege's keyword.
export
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

export
connectSql : ConnectChange -> RoleRef LoginRole -> Sql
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
grantSql (GrantConnect r)                 = connectSql GiveConnect r
grantSql (GrantUsage s r)                 = kws [KGrant, KUsage, KOn, KSchema] <~> ident s <~> kw KTo <~> ident (roleIdent r)
grantSql (GrantSelect t c r)              = columnGrant PrivSelect t c (roleIdent r)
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

-- The printer -------------------------------------------------------------------------------------------------------

||| The statements creating one object, in the order they run, without terminators (Migrate.Print joins them).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
printDdl : DbObject lockEv -> NonEmpty String
printDdl (DbSchema s)        = neSingleton ("CREATE SCHEMA " ++ printIdent s)
printDdl (DbRole r)          = printRole r
printDdl (DbMembership m)    = neSingleton (printMembership m)
printDdl (DbDomain d)        = neSingleton (printDomain d)
printDdl (DbComposite c)     = neSingleton (printComposite c)
printDdl (DbTable t)         = neSingleton (printTable t)
printDdl (DbForeignKey fk)   = neSingleton (printForeignKey fk)
printDdl (DbIndex i)         = neSingleton (printIndexWith False i)
printDdl (DbView v)          = neSingleton (printViewWith False v)
printDdl (DbFunction f)      = printFunctionWith False f
printDdl (DbWriteFunction w) = printWriteFunction w
printDdl (DbGrant _ g)       = neSingleton (printGrant g)
printDdl (DbRlsEnable t)     = neSingleton ("ALTER TABLE " ++ printQual t ++ " ENABLE ROW LEVEL SECURITY")
printDdl (DbRlsPolicy p)     = neSingleton (printPolicy p)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
ddlSql (DbGrant _ g)        = neSingleton (grantSql g)
ddlSql (DbRlsEnable t)      = neSingleton (kws [KAlter, KTable] <~> qual t <~> kws [KEnable, KRow, KLevel, KSecurity])
ddlSql (DbRlsPolicy p)      = neSingleton (policySql p)
ddlSql (DbPublicRevoke _ r) =
  neSingleton (kws [KRevoke, KExecute, KOn, KFunction] <~> commaSep (map revokedSig (neToList (revokedFunctions r)))
    <~> kws [KFrom, KPublic])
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
