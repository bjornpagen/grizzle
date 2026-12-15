module Grizzle.Sql.Print

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.String
import Grizzle.Base.Prelude
=======
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Fin
import Data.Fin.Split
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Sql.Rank
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Sql.Rank
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Sql.Rank
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Scalar.Sql

%default total

-- The only producer of statement text. Precedence is tracked by PostgreSQL 19's gram.y classes, so the printer
-- writes the fewest parentheses that keep each AST's meaning (the goldens hold it). Literals are E'' strings, whose
-- meaning does not depend on standard_conforming_strings; every name is Name's spelling, quoted where it holds an
-- author's name.
--
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The printers build a statement of tokens (Sql), each a value of a closed vocabulary: a keyword, a punctuation mark,
-- an operator, a name, a number, a constant by where its text comes from. No printer composes or passes text: the
-- text is written once, by `render`, the only function that spells a token.
--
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
-- Each printer is structurally recursive on its node: expressions, FROM items, SELECTs and WITH lists hold one
-- another, so their printers are one mutual block.

------------------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Names, types, literals

export
printIdent : SqlIdent -> String
printIdent i = case identQuoting i of
  Bare => identText i
  Quoted => "\"" ++ pack (concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack (identText i))) ++ "\""

export
printQual : QualIdent -> String
printQual (MkQualIdent s n) = printIdent s ++ "." ++ printIdent n

commaSep : List String -> String
commaSep = joinBy ", "

identList : List SqlIdent -> String
identList is = commaSep (map printIdent is)

export
printType : SqlType -> String
printType (TyBuiltin b) = builtinTypeName b
printType (TyNumeric p s) = "numeric(" ++ show p ++ ", " ++ show s ++ ")"
-- pgvector's type and operator, qualified by the schema it is installed in, so they resolve under any search_path
printType (TyVector d) = printIdent (spell (Fixed ExtensionsSchema)) ++ ".vector(" ++ show d ++ ")"
printType (TyNamed q) = printQual q
printType (TyArray t) = printType t ++ "[]"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The vocabulary

||| A keyword of SQL, PL/pgSQL or DDL the printers write, or a pg_catalog name that is no CatalogFn (a grammar form's, a
||| PL/pgSQL type's, a catalog relation's or column's, a setting's value word).
public export
data Kw
  = KAccess | KAll | KAnd | KAny | KArray | KArrayNdims | KAs | KBegin | KBetween | KBigint | KBinary | KBy | KCase
  | KCast | KCommitted | KCommit | KConflict | KConstraint | KConstraintName | KCopy | KCoalesce | KCosts | KCount
  | KCross | KCurrentSetting | KDeallocate | KDeclare | KDelete | KDesc | KDetail | KDiagnostics | KDistinct | KDo | KElse | KElsif
  | KEnd | KErrcode | KException | KExclusive | KExcluded | KExecute | KExists | KExplain | KFalse | KFilter | KFor
  | KFormat | KFound | KFrom | KGet | KGreatest | KGroup | KHaving | KIf | KIn | KInsert | KInto | KIs | KIsolation
  | KJoin | KJson | KKey | KLateral | KLeast | KLevel | KLimit | KLocal | KLock | KLoop | KMaterialized | KMessage
  | KMode | KNew | KNfc | KNormalized | KNot | KNothing | KNowait | KNull | KOf | KOff | KOffset | KOld | KOn | KOnly
  | KOperator | KOrder | KOrdinality | KPerform | KPgCatalog | KPgSnapshotXip | KPgLargeobjectMetadata | KLomowner
  | KPgGetUserbyid | KRolsuper | KRolcreaterole | KPlanAdvice | KPrepare | KGenerateSeries
  | KQuery | KRaise | KRead
  | KRecord | KReturn | KReturning | KRollback | KRow | KRowCount | KSelect | KSessionUser | KSet | KSetConfig | KShare
  | KStacked | KStdin | KStrict | KTable | KThen | KTrue | KUnion | KUnnest | KUpdate | KUsing | KValue | KValues
  | KVector | KWhen | KWhere | KWith
  -- DDL
  | KCreate | KRole | KLogin | KNologin | KNoinherit | KNobypassrls | KAlter | KGrant | KTo | KInherit | KTrueWord
  | KFalseWord | KDomain | KType | KUnlogged | KPrimary | KUnique | KCheck | KGenerated | KAlways | KStored | KDefault
  | KWithout | KOverlaps | KPeriod | KForeign | KReferences | KCascade | KIndex | KConcurrently | KBtree | KHash
  | KGist | KGin | KInclude | KView | KOr | KReplace | KSecurityInvoker | KSecurityBarrier | KFunction | KVolatile
  | KStable | KImmutable | KSecurity | KDefiner | KInvoker | KPgTemp | KOnWord | KForceGenericPlan | KReturns | KVoid
  | KSetof | KOut | KLanguage | KSqlLanguage | KPlpgsql | KRevoke | KPublic | KOwner | KUsage | KSchema | KPolicy
  | KPermissive | KEnable | KHeap | KDatabase | KConnect | KConnection | KOption | KInsufficientPrivilege | KFormatFn
  | KAclexplode | KPgDatabase | KPgRoles | KDatacl | KDatname | KGrantee | KOid | KRolname | KPrivilegeType
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  | KFormatIdent | KAdd
=======
  | KFormatIdent | KAdd | KFillfactor
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | KFormatIdent | KAdd | KFillfactor
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | KFormatIdent | KAdd | KFillfactor
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  -- PL/pgSQL's condition of every error, and the raised one's SQLSTATE in an EXCEPTION handler
  | KOthers | KSqlstateVar
  -- the stored CONNECT grant's catalog aliases, spelled as every committed snapshot holds them (Ddl.CodecRead.checkGrant)
  | KAliasD | KAliasA | KAliasR
  | KLoCreate | KLoCreat | KLoFromBytea | KLowrite | KLoPut | KLoTruncate | KLoTruncate64 | KLoUnlink | KLoImport
  | KInteger | KDisable | KDrop | KValidate | KValid | KColumn | KRename | KExtension | KBtreeGist | KExtname
  -- the owner fence's catalogue reads
  | KPgNamespace | KPgClass | KPgProc | KPgType | KPgDepend | KNspname | KNspowner | KRelnamespace | KRelowner
  | KRelkind | KPronamespace | KProowner | KTypnamespace | KTypowner | KTyprelid | KTypelem | KObjid | KDeptype
  | KPgHasRole | KCurrentUser | KClassid | KPgExtension | KExtnamespace | KReset
  -- an SQL tool's cursor function
  | KForeach | KOpen | KNo | KScroll | KFetch | KExit | KMove | KForward | KClose | KNext | KRefcursor | KJsonEachText
  | KRowToJson | KArrayToJson | KArrayAppend | KBoolean
  -- a running aggregate's window
  | KOver | KPartition | KRows | KUnbounded | KPreceding | KCurrent

||| Punctuation.
public export
data Punct
  = PLParen | PRParen | PLBracket | PRBracket | PComma | PDot | PDoubleColon | PSemi | PStar | PMinus | PAssign
  | PDollar

||| A refusal's MESSAGE the printers state themselves.
public export
data Message
  = ArraysNotOneRow | WritesReadCommitted | GateNotMet | ConnectNotGranted | ConnectStillHeld | ConnectGrantOptionRequired
  | LockShareExceeded | MaintenanceFailed

||| A standard string constant, `'…'` (its `'` doubled), of a fixed text: a SQLSTATE, a setting's name, a fixed message,
||| a setting's value, a privilege, the empty array.
public export
data Plain
  = PlainState SqlState | PlainSetting Setting | PlainMessage Message | PlainReadCommitted | PlainEmptyArray
  | PlainUtc | PlainIsoYmd | PlainPostgres | PlainEmpty | PlainConnect | PlainConnectGrantOption
  -- the owner fence's: pg_has_role's MEMBER, the system schemas' pattern and names, pg_depend's extension, internal
  -- and auto dependency types, and pg_class's index, partitioned-index and TOAST kinds
  | PlainMember | PlainPgPrefix | PlainInformationSchema | PlainPublic | PlainDepExtension | PlainDepInternal
  | PlainDepAuto | PlainKindIndex | PlainKindPartitionedIndex | PlainKindToast
  -- a setting's value `on`
  | PlainOn
  -- the installer probe's: pg_has_role's MEMBER WITH ADMIN OPTION
  | PlainMemberAdmin

mutual
  ||| An escaped string constant, `E'…'`, by where its text comes from (a statement's own: a function's body).
  public export
  data Esc
    = EscText PgText
    | EscAscii AsciiText
    | EscBytes Bytes
    | EscIdent SqlIdent
    | EscSetting Setting
    | EscAdvice Advice
    | EscExtension Extension
    | EscState SqlState
    | EscRaiseMessage InternalRaise
    | EscSql Sql

  ||| One token of statement text.
  public export
  data Tok
    = TKw Kw
    | TPunct Punct
    | TSpace
    | TNewline
    | TTab
    | TIdent SqlIdent
    | TOp BinOp
    | TAgg AggOp
    | TBuiltin BuiltinType
    | TCatalogFn CatalogFn
    | TSettingName Setting
    | TCondition SqlState
    | TNat Nat
    | TInteger Integer
    -- an exact decimal's digits with its point: its unscaled number and its scale (at least 1)
    | TDecimal Nat Nat
    | TPlain Plain
    | TEsc Esc

  ||| Statement text, as the tokens it is made of.
  export
  data Sql = SEmpty | STok Tok | SCat Sql Sql

export
Semigroup Sql where
  (<+>) = SCat

export
Monoid Sql where
  neutral = SEmpty

------------------------------------------------------------------------------------------------------------------------
-- Rendering: the one place a token is spelled

kwText : Kw -> String
kwText KAccess = "ACCESS"
kwText KAll = "ALL"
kwText KAnd = "AND"
kwText KAny = "ANY"
kwText KArray = "ARRAY"
kwText KArrayNdims = "array_ndims"
kwText KAs = "AS"
kwText KBegin = "BEGIN"
kwText KBetween = "BETWEEN"
kwText KBigint = "bigint"
kwText KBinary = "binary"
kwText KBy = "BY"
kwText KCase = "CASE"
kwText KCast = "CAST"
kwText KCommitted = "COMMITTED"
kwText KCommit = "COMMIT"
kwText KConflict = "CONFLICT"
kwText KConstraint = "CONSTRAINT"
kwText KConstraintName = "CONSTRAINT_NAME"
kwText KCopy = "COPY"
kwText KCoalesce = "coalesce"
kwText KCosts = "COSTS"
kwText KCount = "count"
kwText KCross = "CROSS"
kwText KCurrentSetting = "current_setting"
kwText KDeallocate = "DEALLOCATE"
kwText KDeclare = "DECLARE"
kwText KDelete = "DELETE"
kwText KDesc = "DESC"
kwText KDetail = "DETAIL"
kwText KDiagnostics = "DIAGNOSTICS"
kwText KDistinct = "DISTINCT"
kwText KDo = "DO"
kwText KElse = "ELSE"
kwText KElsif = "ELSIF"
kwText KEnd = "END"
kwText KErrcode = "ERRCODE"
kwText KException = "EXCEPTION"
kwText KExclusive = "EXCLUSIVE"
kwText KExcluded = "excluded"
kwText KExecute = "EXECUTE"
kwText KExists = "EXISTS"
kwText KExplain = "EXPLAIN"
kwText KFalse = "false"
kwText KFilter = "FILTER"
kwText KFor = "FOR"
kwText KFormat = "FORMAT"
kwText KFound = "FOUND"
kwText KFrom = "FROM"
kwText KGet = "GET"
kwText KGreatest = "GREATEST"
kwText KGroup = "GROUP"
kwText KHaving = "HAVING"
kwText KIf = "IF"
kwText KIn = "IN"
kwText KInsert = "INSERT"
kwText KInto = "INTO"
kwText KIs = "IS"
kwText KIsolation = "ISOLATION"
kwText KJoin = "JOIN"
kwText KJson = "JSON"
kwText KKey = "KEY"
kwText KLateral = "LATERAL"
kwText KLeast = "LEAST"
kwText KLevel = "LEVEL"
kwText KLimit = "LIMIT"
kwText KLocal = "LOCAL"
kwText KLock = "LOCK"
kwText KLoop = "LOOP"
kwText KMaterialized = "MATERIALIZED"
kwText KMessage = "MESSAGE"
kwText KMode = "MODE"
kwText KNew = "NEW"
kwText KNfc = "NFC"
kwText KNormalized = "NORMALIZED"
kwText KNot = "NOT"
kwText KNothing = "NOTHING"
kwText KNowait = "NOWAIT"
kwText KNull = "NULL"
kwText KOf = "OF"
kwText KOff = "OFF"
kwText KOffset = "OFFSET"
kwText KOld = "OLD"
kwText KOn = "ON"
kwText KOnly = "ONLY"
kwText KOperator = "OPERATOR"
kwText KOrder = "ORDER"
kwText KOrdinality = "ORDINALITY"
kwText KPerform = "PERFORM"
kwText KPgCatalog = "pg_catalog"
kwText KGenerateSeries = "generate_series"
kwText KPgSnapshotXip = "pg_snapshot_xip"
kwText KPgLargeobjectMetadata = "pg_largeobject_metadata"
kwText KLomowner = "lomowner"
kwText KPgGetUserbyid = "pg_get_userbyid"
kwText KRolsuper = "rolsuper"
kwText KRolcreaterole = "rolcreaterole"
kwText KPlanAdvice = "PLAN_ADVICE"
kwText KPrepare = "PREPARE"
kwText KQuery = "QUERY"
kwText KRaise = "RAISE"
kwText KRead = "READ"
kwText KRecord = "record"
kwText KReturn = "RETURN"
kwText KReturning = "RETURNING"
kwText KRollback = "ROLLBACK"
kwText KRow = "ROW"
kwText KRowCount = "ROW_COUNT"
kwText KSelect = "SELECT"
kwText KSessionUser = "session_user"
kwText KSet = "SET"
kwText KSetConfig = "set_config"
kwText KShare = "SHARE"
kwText KStacked = "STACKED"
kwText KStdin = "STDIN"
kwText KStrict = "STRICT"
kwText KTable = "TABLE"
kwText KThen = "THEN"
kwText KTrue = "true"
kwText KUnion = "UNION"
kwText KUnnest = "unnest"
kwText KUpdate = "UPDATE"
kwText KUsing = "USING"
kwText KValue = "VALUE"
kwText KValues = "VALUES"
kwText KVector = "vector"
kwText KWhen = "WHEN"
kwText KWhere = "WHERE"
kwText KWith = "WITH"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
kwText KFillfactor = "fillfactor"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
kwText KFillfactor = "fillfactor"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
kwText KFillfactor = "fillfactor"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
kwText KCreate = "CREATE"
kwText KRole = "ROLE"
kwText KLogin = "LOGIN"
kwText KNologin = "NOLOGIN"
kwText KNoinherit = "NOINHERIT"
kwText KNobypassrls = "NOBYPASSRLS"
kwText KAlter = "ALTER"
kwText KGrant = "GRANT"
kwText KTo = "TO"
kwText KInherit = "INHERIT"
kwText KTrueWord = "TRUE"
kwText KOthers = "OTHERS"
kwText KSqlstateVar = "SQLSTATE"
kwText KFalseWord = "FALSE"
kwText KDomain = "DOMAIN"
kwText KType = "TYPE"
kwText KUnlogged = "UNLOGGED"
kwText KPrimary = "PRIMARY"
kwText KUnique = "UNIQUE"
kwText KCheck = "CHECK"
kwText KGenerated = "GENERATED"
kwText KAlways = "ALWAYS"
kwText KStored = "STORED"
kwText KDefault = "DEFAULT"
kwText KWithout = "WITHOUT"
kwText KOverlaps = "OVERLAPS"
kwText KPeriod = "PERIOD"
kwText KForeign = "FOREIGN"
kwText KReferences = "REFERENCES"
kwText KCascade = "CASCADE"
kwText KIndex = "INDEX"
kwText KConcurrently = "CONCURRENTLY"
kwText KBtree = "btree"
kwText KHash = "hash"
kwText KGist = "gist"
kwText KGin = "gin"
kwText KInclude = "INCLUDE"
kwText KView = "VIEW"
kwText KOr = "OR"
kwText KReplace = "REPLACE"
kwText KSecurityInvoker = "security_invoker"
kwText KSecurityBarrier = "security_barrier"
kwText KFunction = "FUNCTION"
kwText KVolatile = "VOLATILE"
kwText KStable = "STABLE"
kwText KImmutable = "IMMUTABLE"
kwText KSecurity = "SECURITY"
kwText KDefiner = "DEFINER"
kwText KInvoker = "INVOKER"
kwText KPgTemp = "pg_temp"
kwText KOnWord = "on"
kwText KForceGenericPlan = "force_generic_plan"
kwText KReturns = "RETURNS"
kwText KVoid = "void"
kwText KSetof = "SETOF"
kwText KOut = "OUT"
kwText KLanguage = "LANGUAGE"
kwText KSqlLanguage = "sql"
kwText KPlpgsql = "plpgsql"
kwText KRevoke = "REVOKE"
kwText KPublic = "PUBLIC"
kwText KOwner = "OWNER"
kwText KUsage = "USAGE"
kwText KSchema = "SCHEMA"
kwText KPolicy = "POLICY"
kwText KPermissive = "PERMISSIVE"
kwText KEnable = "ENABLE"
kwText KHeap = "heap"
kwText KDatabase = "DATABASE"
kwText KConnect = "CONNECT"
kwText KConnection = "CONNECTION"
kwText KOption = "OPTION"
kwText KInsufficientPrivilege = "insufficient_privilege"
kwText KFormatFn = "format"
kwText KAclexplode = "aclexplode"
kwText KPgNamespace = "pg_namespace"
kwText KPgClass = "pg_class"
kwText KPgProc = "pg_proc"
kwText KPgType = "pg_type"
kwText KPgDepend = "pg_depend"
kwText KNspname = "nspname"
kwText KNspowner = "nspowner"
kwText KRelnamespace = "relnamespace"
kwText KRelowner = "relowner"
kwText KRelkind = "relkind"
kwText KPronamespace = "pronamespace"
kwText KProowner = "proowner"
kwText KTypnamespace = "typnamespace"
kwText KTypowner = "typowner"
kwText KTyprelid = "typrelid"
kwText KTypelem = "typelem"
kwText KObjid = "objid"
kwText KDeptype = "deptype"
kwText KPgHasRole = "pg_has_role"
kwText KCurrentUser = "CURRENT_USER"
kwText KClassid = "classid"
kwText KPgExtension = "pg_extension"
kwText KExtnamespace = "extnamespace"
kwText KReset = "RESET"
kwText KForeach = "FOREACH"
kwText KOpen = "OPEN"
kwText KNo = "NO"
kwText KScroll = "SCROLL"
kwText KFetch = "FETCH"
kwText KExit = "EXIT"
kwText KMove = "MOVE"
kwText KForward = "FORWARD"
kwText KClose = "CLOSE"
kwText KNext = "NEXT"
kwText KRefcursor = "refcursor"
kwText KJsonEachText = "json_each_text"
kwText KRowToJson = "row_to_json"
kwText KArrayToJson = "array_to_json"
kwText KArrayAppend = "array_append"
kwText KBoolean = "boolean"
kwText KOver = "OVER"
kwText KPartition = "PARTITION"
kwText KRows = "ROWS"
kwText KUnbounded = "UNBOUNDED"
kwText KPreceding = "PRECEDING"
kwText KCurrent = "CURRENT"
kwText KPgDatabase = "pg_database"
kwText KPgRoles = "pg_roles"
kwText KDatacl = "datacl"
kwText KDatname = "datname"
kwText KGrantee = "grantee"
kwText KOid = "oid"
kwText KRolname = "rolname"
kwText KPrivilegeType = "privilege_type"
kwText KFormatIdent = "%I"
kwText KAdd = "ADD"
kwText KAliasD = "d"
kwText KAliasA = "a"
kwText KAliasR = "r"
kwText KLoCreate = "lo_create"
kwText KLoCreat = "lo_creat"
kwText KLoFromBytea = "lo_from_bytea"
kwText KLowrite = "lowrite"
kwText KLoPut = "lo_put"
kwText KLoTruncate = "lo_truncate"
kwText KLoTruncate64 = "lo_truncate64"
kwText KLoUnlink = "lo_unlink"
kwText KLoImport = "lo_import"
kwText KInteger = "integer"
kwText KDisable = "DISABLE"
kwText KDrop = "DROP"
kwText KValidate = "VALIDATE"
kwText KValid = "VALID"
kwText KColumn = "COLUMN"
kwText KRename = "RENAME"
kwText KExtension = "EXTENSION"
kwText KExtname = "extname"
kwText KBtreeGist = "btree_gist"

||| An extension's name, the keyword CREATE EXTENSION and pg_extension.extname spell.
export
extensionKw : Extension -> Kw
extensionKw BtreeGist = KBtreeGist
extensionKw PgVector = KVector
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

||| A string constant whose meaning does not depend on standard_conforming_strings: E'…' with `\` escaped and `'`
||| doubled (never `\'`, which backslash_quote = off refuses).
export
printTextLiteral : String -> String
printTextLiteral s = "E'" ++ pack (concatMap esc (unpack s)) ++ "'"
  where
    esc : Char -> List Char
    esc '\\' = ['\\', '\\']
    esc '\'' = ['\'', '\'']
    esc '\n' = ['\\', 'n']
    esc '\r' = ['\\', 'r']
    esc '\t' = ['\\', 't']
    esc c = [c]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (ord '0' + n) else chr (ord 'a' + n - 10)

hexByte : Bits8 -> String
hexByte b = pack [hexDigit (cast b `div` 16), hexDigit (cast b `mod` 16)]

-- An exact decimal's digits with its point: the unscaled number padded to more digits than the scale.
decimalText : Nat -> Nat -> String
decimalText u Z = show u
decimalText u sc =
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A character doubled where it stands in its own quotes.
doubling : Char -> List Char -> List Char
doubling q = concatMap (\c => if c == q then [c, c] else [c])

-- A hexadecimal digit, of a number below 16.
hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (ord '0' + n) else chr (ord 'a' + n - 10)

||| A SQLSTATE's five characters: RAISE's ERRCODE and the contract's `sqlstate` (Emit's JSON packs them).
export
sqlstateChars : SqlState -> List Char
sqlstateChars SqlForeignKeyViolation = ['2', '3', '5', '0', '3']
sqlstateChars SqlUniqueViolation = ['2', '3', '5', '0', '5']
sqlstateChars SqlCheckViolation = ['2', '3', '5', '1', '4']
sqlstateChars SqlExclusionViolation = ['2', '3', 'P', '0', '1']
sqlstateChars SqlInvalidParameterValue = ['2', '2', '0', '2', '3']
sqlstateChars SqlInvalidRegularExpression = ['2', '2', '0', '1', 'B']
sqlstateChars SqlReadCommittedRequired = ['2', '5', 'Z', '0', '1']
sqlstateChars SqlFenceRefused = ['G', 'Z', '0', '0', '1']
sqlstateChars SqlTransitionRefused = ['G', 'Z', '0', '0', '2']
sqlstateChars SqlNoDataFound = ['P', '0', '0', '0', '2']
sqlstateChars SqlCardinalityViolation = ['2', '1', '0', '0', '0']
sqlstateChars SqlLargeObjectStored = ['G', 'Z', '0', '0', '3']
sqlstateChars SqlGateRefused = ['G', 'Z', '0', '0', '4']
sqlstateChars SqlLockShareExceeded = ['G', 'Z', '0', '0', '5']

||| A SQLSTATE's condition name: PostgreSQL 19's (Appendix A; EXCEPTION WHEN names it), or, for grizzle's own, the one
||| packages/run names it by.
export
conditionChars : SqlState -> List Char
conditionChars SqlForeignKeyViolation = unpack "foreign_key_violation"
conditionChars SqlUniqueViolation = unpack "unique_violation"
conditionChars SqlCheckViolation = unpack "check_violation"
conditionChars SqlExclusionViolation = unpack "exclusion_violation"
conditionChars SqlInvalidParameterValue = unpack "invalid_parameter_value"
conditionChars SqlInvalidRegularExpression = unpack "invalid_regular_expression"
conditionChars SqlReadCommittedRequired = unpack "read_committed_required"
conditionChars SqlFenceRefused = unpack "fence_refused"
conditionChars SqlTransitionRefused = unpack "transition_refused"
conditionChars SqlNoDataFound = unpack "no_data_found"
conditionChars SqlCardinalityViolation = unpack "cardinality_violation"
conditionChars SqlLargeObjectStored = unpack "large_object_stored"
conditionChars SqlGateRefused = unpack "gate_refused"
conditionChars SqlLockShareExceeded = unpack "lock_share_exceeded"

-- The characters of statement text, before `acc` (declared here: a token of a body holds the body).
chars : Sql -> List Char -> List Char

-- The characters of a token.
tokChars : Tok -> List Char
tokChars (TKw k) = unpack (kwText k)
tokChars (TPunct p) = case p of
  PLParen => ['(']
  PRParen => [')']
  PLBracket => ['[']
  PRBracket => [']']
  PComma => [',']
  PDot => ['.']
  PDoubleColon => [':', ':']
  PSemi => [';']
  PStar => ['*']
  PMinus => ['-']
  PAssign => [':', '=']
  PDollar => ['$']
tokChars TSpace = [' ']
tokChars TNewline = ['\n']
tokChars TTab = ['\t']
tokChars (TIdent i) = case identQuoting i of
  Bare => unpack (identText i)
  Quoted => '"' :: doubling '"' (unpack (identText i)) ++ ['"']
tokChars (TOp op) = unpack (case op of
  OpAnd => "AND"
  OpOr => "OR"
  OpEq => "="
  OpNeq => "<>"
  OpLt => "<"
  OpLte => "<="
  OpGt => ">"
  OpGte => ">="
  OpAdd => "+"
  OpSub => "-"
  OpMul => "*"
  OpDiv => "/"
  OpMod => "%"
  OpPow => "^"
  OpConcat => "||"
  OpRegexMatch => "~"
  OpContains => "@>"
  OpContainedBy => "<@"
  OpOverlaps => "&&"
  OpStrictLeft => "<<"
  OpStrictRight => ">>"
  OpNotExtendRight => "&<"
  OpNotExtendLeft => "&>"
  OpAdjacent => "-|-"
  OpInetSubEq => "<<="
  OpInetSupEq => ">>="
  OpTsMatch => "@@"
  OpCosineDistance => "<=>")
tokChars (TAgg op) = unpack (case op of
  AggSum => "sum"
  AggAvg => "avg"
  AggMin => "min"
  AggMax => "max"
  AggBoolAnd => "bool_and"
  AggBoolOr => "bool_or"
  AggArray => "array_agg")
tokChars (TBuiltin b) = unpack (builtinTypeName b)
tokChars (TCatalogFn f) = unpack (catalogFnName f)
tokChars (TSettingName s) = unpack (settingName s)
tokChars (TCondition s) = conditionChars s
tokChars (TNat n) = unpack (show n)
tokChars (TInteger n) = unpack (show n)
tokChars (TDecimal u sc) =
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
  let ds = unpack (show u)
      padded = replicate (minus (S sc) (length ds)) '0' ++ ds
      whole = take (minus (length padded) sc) padded
      frac = drop (minus (length padded) sc) padded in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  pack whole ++ "." ++ pack frac

export
printLit : SqlLit -> String
printLit (LitBool True) = "true"
printLit (LitBool False) = "false"
printLit (LitInt n) = if n < 0 then "(" ++ show n ++ ")" else show n
-- A numeric without a point would read as an integer (5 / 2 = 2), so a scale of 0 is cast.
printLit (LitNumeric True u Z) = "(-" ++ show u ++ ")::numeric"
printLit (LitNumeric False u Z) = show u ++ "::numeric"
printLit (LitNumeric True u sc) = "(-" ++ decimalText u sc ++ ")"
printLit (LitNumeric False u sc) = decimalText u sc
printLit (LitText s _) = printTextLiteral s
printLit (LitBytes b) = printTextLiteral ("\\x" ++ concatMap hexByte (bytesToList b)) ++ "::bytea"
printLit (LitTyped t s _) = printTextLiteral s ++ "::" ++ printType t
printLit (LitEmptyArray t) = "'{}'::" ++ printType (TyArray t)

------------------------------------------------------------------------------------------------------------------------
-- Precedence (PostgreSQL 19 gram.y, loosest first): OR 1, AND 2, NOT 3, IS 4, comparison 5, BETWEEN/IN 6,
-- any other operator 8, + - 9, * / % 10, ^ 11, unary minus 14, :: 15, atoms 16.

opSym : BinOp -> String
opSym OpAnd = "AND"
opSym OpOr = "OR"
opSym OpEq = "="
opSym OpNeq = "<>"
opSym OpLt = "<"
opSym OpLte = "<="
opSym OpGt = ">"
opSym OpGte = ">="
opSym OpAdd = "+"
opSym OpSub = "-"
opSym OpMul = "*"
opSym OpDiv = "/"
opSym OpMod = "%"
opSym OpPow = "^"
opSym OpConcat = "||"
opSym OpRegexMatch = "~"
opSym OpContains = "@>"
opSym OpContainedBy = "<@"
opSym OpOverlaps = "&&"
opSym OpStrictLeft = "<<"
opSym OpStrictRight = ">>"
opSym OpNotExtendRight = "&<"
opSym OpNotExtendLeft = "&>"
opSym OpAdjacent = "-|-"
opSym OpInetSubEq = "<<="
opSym OpInetSupEq = ">>="
opSym OpTsMatch = "@@"
opSym OpCosineDistance = "OPERATOR(" ++ printIdent (spell (Fixed ExtensionsSchema)) ++ ".<=>)"

opPrecedence : BinOp -> Nat
opPrecedence OpOr = 1
opPrecedence OpAnd = 2
opPrecedence OpEq = 5
opPrecedence OpNeq = 5
opPrecedence OpLt = 5
opPrecedence OpLte = 5
opPrecedence OpGt = 5
opPrecedence OpGte = 5
opPrecedence OpAdd = 9
opPrecedence OpSub = 9
opPrecedence OpMul = 10
opPrecedence OpDiv = 10
opPrecedence OpMod = 10
opPrecedence OpPow = 11
opPrecedence _ = 8

-- A comparison's operands bind tighter than it (comparisons do not associate); the other operators are
-- left-associative, so their left operand may bind as tight.
leftNeed : BinOp -> Nat
leftNeed op = if opPrecedence op == 5 then 6 else opPrecedence op

paren : Bool -> String -> String
paren True s = "(" ++ s ++ ")"
paren False s = s

parenBelow : Nat -> (String, Nat) -> String
parenBelow need (s, lvl) = paren (lvl < need) s

aggName : AggOp -> String
aggName AggSum = "sum"
aggName AggMin = "min"
aggName AggMax = "max"
aggName AggBoolAnd = "bool_and"
aggName AggBoolOr = "bool_or"
aggName AggArray = "array_agg"

fnRefText : FnRef -> String
-- Qualified, so a session's search_path (or an author's function of the same name and argument types) never
-- resolves it to another function; LEAST and GREATEST are grammar forms, not functions in pg_catalog.
fnRefText (Catalog FnLeast) = "LEAST"
fnRefText (Catalog FnGreatest) = "GREATEST"
fnRefText (Catalog f) = "pg_catalog." ++ catalogFnName f
fnRefText (Installed q) = printQual q

rowFnText : RowFn -> String
rowFnText SrfUnnest = "unnest"
rowFnText (InstalledRows q) = printQual q

dirText : SortDir -> String
dirText SortAsc = ""
dirText SortDesc = " DESC"

rowLockText : RowLockClause -> String
rowLockText NoRowLock = ""
rowLockText RowLockKeyShare = " FOR KEY SHARE"
rowLockText RowLockShare = " FOR SHARE"
rowLockText RowLockNoKeyUpdate = " FOR NO KEY UPDATE"

doSelectText : DoSelectLock -> String
doSelectText DoSelectNoLock = " DO SELECT"
doSelectText DoSelectKeyShare = " DO SELECT FOR KEY SHARE"

distinctWord : Bool -> String
distinctWord True = "DISTINCT "
distinctWord False = ""

recursiveWord : Bool -> String
recursiveWord True = "RECURSIVE "
recursiveWord False = ""

matWord : CteMat -> String
matWord CteMaterialized = "MATERIALIZED "
matWord CteDefault = ""

lateral : Bool -> String
lateral True = "LATERAL "
lateral False = ""

colAliases : List SqlIdent -> String
colAliases [] = ""
colAliases cs = "(" ++ identList cs ++ ")"

conflictTarget : ConflictTarget -> String
conflictTarget (ConflictCols cs) = "(" ++ identList (forget cs) ++ ")"
conflictTarget (ConflictConstraint n) = "ON CONSTRAINT " ++ printIdent n

offsetText : OffsetClause -> String
offsetText NoOffset = ""
offsetText OffsetFence = " OFFSET 0"

settingLit : Setting -> String
settingLit s = printTextLiteral (settingName s)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  whole ++ '.' :: frac
tokChars (TPlain p) = '\'' :: doubling '\'' (unpack (case p of
  PlainState s => pack (sqlstateChars s)
  PlainSetting s => settingName s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  PlainMessage ArraysNotOneRow => "grizzle: a relation parameter's arrays are not one row each"
=======
  PlainMessage ArraysNotOneRow => "grizzle: a relation parameter's rows are not one array of whole rows"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  PlainMessage ArraysNotOneRow => "grizzle: a relation parameter's rows are not one array of whole rows"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  PlainMessage WritesReadCommitted => "grizzle writes run under READ COMMITTED"
  PlainMessage GateNotMet => "grizzle: the caller does not meet the program's gate"
  PlainMessage ConnectNotGranted => "database CONNECT not granted"
  PlainMessage ConnectStillHeld => "the login still holds CONNECT on the database"
  PlainMessage ConnectGrantOptionRequired => "database CONNECT grant option required"
  PlainMessage LockShareExceeded => "grizzle: the call's locks pass its transaction's share of the lock table"
  PlainMessage MaintenanceFailed => "grizzle: a stored relation's maintenance failed"
  PlainUtc => "UTC"
  PlainIsoYmd => "ISO, YMD"
  PlainPostgres => "postgres"
  PlainEmpty => ""
  PlainConnect => "CONNECT"
  PlainConnectGrantOption => "CONNECT WITH GRANT OPTION"
  PlainMember => "MEMBER"
  PlainMemberAdmin => "MEMBER WITH ADMIN OPTION"
  PlainPgPrefix => "pg_"
  PlainInformationSchema => "information_schema"
  PlainPublic => "public"
  PlainDepExtension => "e"
  PlainDepInternal => "i"
  PlainDepAuto => "a"
  PlainKindIndex => "i"
  PlainKindPartitionedIndex => "I"
  PlainKindToast => "t"
  PlainOn => "on"
  PlainReadCommitted => "read committed"
  PlainEmptyArray => "{}")) ++ ['\'']
tokChars (TEsc e) = unpack (printTextLiteral (case e of
  EscText s => raw s
  EscAscii t => pack (map character t)
  EscBytes b => pack ('\\' :: 'x' :: concatMap hexByte (bytesToList b))
  EscIdent i => identText i
  EscSetting s => settingName s
  EscAdvice a => printAdvice a
  EscExtension x => kwText (extensionKw x)
  EscState s => pack (sqlstateChars s)
  EscRaiseMessage r => raiseMessage r
  EscSql s => pack (chars s [])))
  where
    hexByte : Bits8 -> List Char
    hexByte b = [hexDigit (cast b `div` 16), hexDigit (cast b `mod` 16)]

chars SEmpty acc = acc
chars (STok t) acc = tokChars t ++ acc
chars (SCat a b) acc = chars a (chars b acc)

||| A statement's text.
export
render : Sql -> String
render s = pack (chars s [])

------------------------------------------------------------------------------------------------------------------------
-- Building statement text

export
kw : Kw -> Sql
kw k = STok (TKw k)

export
pu : Punct -> Sql
pu x = STok (TPunct x)

export
sp : Sql
sp = STok TSpace

-- Two pieces with a space between.
export infixl 8 <~>
export
(<~>) : Sql -> Sql -> Sql
a <~> b = a <+> sp <+> b

-- Keywords with a space between each two.
export
kws : List Kw -> Sql
kws [] = neutral
kws (k :: ks) = foldl (\acc, x => acc <~> kw x) (kw k) ks

export
op : BinOp -> Sql
op o = STok (TOp o)

export
nat : Nat -> Sql
nat n = STok (TNat n)

export
local : FixedObj -> Sql
local f = STok (TIdent (spell (Fixed f)))

-- A local's column: `__l.id`.
localDot : FixedObj -> FixedObj -> Sql
localDot l c = local l <+> pu PDot <+> local c

export
builtin : BuiltinType -> Sql
builtin b = STok (TBuiltin b)

export
catalogFn : CatalogFn -> Sql
catalogFn f = STok (TCatalogFn f)

export
settingTok : Setting -> Sql
settingTok s = STok (TSettingName s)

export
plain : Plain -> Sql
plain x = STok (TPlain x)

export
esc : Esc -> Sql
esc e = STok (TEsc e)

export
sepBy : Sql -> List Sql -> Sql
sepBy _ [] = neutral
sepBy s (x :: xs) = foldl (\acc, y => acc <+> s <+> y) x xs

export
commaSep : List Sql -> Sql
commaSep = sepBy (pu PComma <+> sp)

export
parens : Sql -> Sql
parens s = pu PLParen <+> s <+> pu PRParen

-- `name = value`, a RAISE option's or an assignment's.
export
assign : Sql -> Sql -> Sql
assign n v = n <~> op OpEq <~> v

export
semi : Sql
semi = pu PSemi

------------------------------------------------------------------------------------------------------------------------
-- Names, types, literals

export
ident : SqlIdent -> Sql
ident i = STok (TIdent i)

export
qual : QualIdent -> Sql
qual (MkQualIdent s n) = ident s <+> pu PDot <+> ident n

export
identList : List SqlIdent -> Sql
identList is = commaSep (map ident is)

-- pgvector's type and operator, qualified by the schema it is installed in, so they resolve under any search_path
extensions : Sql
extensions = ident (spell (Fixed ExtensionsSchema))

export
sqlType : SqlType -> Sql
sqlType (TyBuiltin b) = builtin b
sqlType (TyNumeric p s) = builtin TNumeric <+> parens (STok (TInteger (cast p)) <+> pu PComma <~> STok (TInteger (cast s)))
sqlType (TyVector d) = extensions <+> pu PDot <+> kw KVector <+> parens (STok (TInteger (cast d)))
sqlType (TyNamed q) = qual q
sqlType (TyArray t) = sqlType t <+> pu PLBracket <+> pu PRBracket

||| An extension's name, as CREATE EXTENSION names it.
export
extensionName : Extension -> Sql
extensionName e = kw (extensionKw e)

-- `<x>::<type>`
export
castTo : Sql -> SqlType -> Sql
castTo x t = x <+> pu PDoubleColon <+> sqlType t

lit : SqlLit -> Sql
lit (LitBool True) = kw KTrue
lit (LitBool False) = kw KFalse
lit (LitInt n) = if n < 0 then parens (STok (TInteger n)) else STok (TInteger n)
-- A numeric without a point would read as an integer (5 / 2 = 2), so a scale of 0 is cast.
lit (LitNumeric True u Z) = castTo (parens (pu PMinus <+> nat u)) (TyBuiltin TNumeric)
lit (LitNumeric False u Z) = castTo (nat u) (TyBuiltin TNumeric)
lit (LitNumeric True u sc) = parens (pu PMinus <+> STok (TDecimal u sc))
lit (LitNumeric False u sc) = STok (TDecimal u sc)
lit (LitText s) = esc (EscText s)
lit (LitAscii t) = esc (EscAscii t)
lit (LitBytes b) = castTo (esc (EscBytes b)) (TyBuiltin TBytea)
lit (LitTyped t s) = castTo (esc (EscText s)) t
lit (LitEmptyArray t) = castTo (plain PlainEmptyArray) (TyArray t)

export
printIdent : SqlIdent -> String
printIdent i = render (ident i)

export
printQual : QualIdent -> String
printQual q = render (qual q)

export
printType : SqlType -> String
printType t = render (sqlType t)

------------------------------------------------------------------------------------------------------------------------
-- Precedence: PostgreSQL 19 gram.y's classes, loosest first. An expression prints at its class; an operand that binds
-- looser than its operator requires is parenthesized.

data SqlPrec
  = POr          -- OR
  | PAnd         -- AND
  | PNot         -- NOT
  | PIs          -- IS ...
  | PCmp         -- = <> < <= > >=
  | PBetween     -- BETWEEN, IN, = ANY
  | POp          -- any other operator (||, ~, @>, &&, ...)
  | PAdd         -- + -
  | PMul         -- * / %
  | PPow         -- ^
  | PNeg         -- unary minus
  | PCast        -- ::
  | PAtom        -- a name, a call, a parenthesized form

precOrd : SqlPrec -> Nat
precOrd POr = 0
precOrd PAnd = 1
precOrd PNot = 2
precOrd PIs = 3
precOrd PCmp = 4
precOrd PBetween = 5
precOrd POp = 6
precOrd PAdd = 7
precOrd PMul = 8
precOrd PPow = 9
precOrd PNeg = 10
precOrd PCast = 11
precOrd PAtom = 12

-- The next tighter class: a binary operator's right operand binds tighter than the operator.
tighter : SqlPrec -> SqlPrec
tighter POr = PAnd
tighter PAnd = PNot
tighter PNot = PIs
tighter PIs = PCmp
tighter PCmp = PBetween
tighter PBetween = POp
tighter POp = PAdd
tighter PAdd = PMul
tighter PMul = PPow
tighter PPow = PNeg
tighter PNeg = PCast
tighter PCast = PAtom
tighter PAtom = PAtom

||| How an operator groups with itself: left to right, or not at all (`a = b = c` is no expression).
data Assoc = AssocLeft | AssocNone

opSym : BinOp -> Sql
opSym OpCosineDistance = kw KOperator <+> parens (extensions <+> pu PDot <+> op OpCosineDistance)
opSym o = op o

opPrec : BinOp -> SqlPrec
opPrec OpOr = POr
opPrec OpAnd = PAnd
opPrec OpEq = PCmp
opPrec OpNeq = PCmp
opPrec OpLt = PCmp
opPrec OpLte = PCmp
opPrec OpGt = PCmp
opPrec OpGte = PCmp
opPrec OpAdd = PAdd
opPrec OpSub = PAdd
opPrec OpMul = PMul
opPrec OpDiv = PMul
opPrec OpMod = PMul
opPrec OpPow = PPow
opPrec OpConcat = POp
opPrec OpRegexMatch = POp
opPrec OpContains = POp
opPrec OpContainedBy = POp
opPrec OpOverlaps = POp
opPrec OpStrictLeft = POp
opPrec OpStrictRight = POp
opPrec OpNotExtendRight = POp
opPrec OpNotExtendLeft = POp
opPrec OpAdjacent = POp
opPrec OpInetSubEq = POp
opPrec OpInetSupEq = POp
opPrec OpTsMatch = POp
opPrec OpCosineDistance = POp

opAssoc : BinOp -> Assoc
opAssoc OpOr = AssocLeft
opAssoc OpAnd = AssocLeft
opAssoc OpEq = AssocNone
opAssoc OpNeq = AssocNone
opAssoc OpLt = AssocNone
opAssoc OpLte = AssocNone
opAssoc OpGt = AssocNone
opAssoc OpGte = AssocNone
opAssoc OpAdd = AssocLeft
opAssoc OpSub = AssocLeft
opAssoc OpMul = AssocLeft
opAssoc OpDiv = AssocLeft
opAssoc OpMod = AssocLeft
opAssoc OpPow = AssocLeft
opAssoc OpConcat = AssocLeft
opAssoc OpRegexMatch = AssocLeft
opAssoc OpContains = AssocLeft
opAssoc OpContainedBy = AssocLeft
opAssoc OpOverlaps = AssocLeft
opAssoc OpStrictLeft = AssocLeft
opAssoc OpStrictRight = AssocLeft
opAssoc OpNotExtendRight = AssocLeft
opAssoc OpNotExtendLeft = AssocLeft
opAssoc OpAdjacent = AssocLeft
opAssoc OpInetSubEq = AssocLeft
opAssoc OpInetSupEq = AssocLeft
opAssoc OpTsMatch = AssocLeft
opAssoc OpCosineDistance = AssocLeft

-- What a binary operator's left operand must bind at: as tight as the operator, or tighter where it does not group.
leftNeed : BinOp -> SqlPrec
leftNeed op = case opAssoc op of
  AssocLeft => opPrec op
  AssocNone => tighter (opPrec op)

parenBelow : SqlPrec -> (Sql, SqlPrec) -> Sql
parenBelow need (s, p) = if precOrd p < precOrd need then parens s else s

fnRef : FnRef -> Sql
-- Qualified, so a session's search_path (or an author's function of the same name and argument types) never
-- resolves it to another function; LEAST and GREATEST are grammar forms, not functions in pg_catalog.
fnRef (Catalog FnLeast) = kw KLeast
fnRef (Catalog FnGreatest) = kw KGreatest
fnRef (Catalog f) = kw KPgCatalog <+> pu PDot <+> catalogFn f
fnRef (Installed q) = qual (objIdent q)


-- ` WITH ORDINALITY`, when a FROM function's rows carry their ordinal.
ordinality : FnColumns -> Sql
ordinality (FnCols _) = neutral
ordinality (FnColsOrdinal _ _) = sp <+> kws [KWith, KOrdinality]

-- A FROM function's column aliases, the ordinal's last.
fnAliases : FnColumns -> List SqlIdent
fnAliases (FnCols cs) = cs
fnAliases (FnColsOrdinal cs o) = forget cs ++ [o]

dir : SortDir -> Sql
dir SortAsc = neutral
dir SortDesc = sp <+> kw KDesc

doSelect : DoSelectLock -> Sql
doSelect DoSelectNoLock = sp <+> kws [KDo, KSelect]
doSelect DoSelectKeyShare = sp <+> kws [KDo, KSelect, KFor, KKey, KShare]

quantifier : AggQuantifier -> Sql
quantifier AggAll = neutral
quantifier AggDistinct = kw KDistinct <+> sp

mat : CteMat -> Sql
mat CteMaterialized = kw KMaterialized <+> sp
mat CteDefault = neutral

lateral : LateralMode -> Sql
lateral Lateral = kw KLateral <+> sp
lateral NonLateral = neutral

colAliases : List SqlIdent -> Sql
colAliases [] = neutral
colAliases cs = parens (identList cs)

||| `ROWS FROM (pg_catalog.f(...), ...) AS alias(c1, ...)`: each set-returning function beside its column, over its own
||| arguments of `args` (printed), taken in order, as many as it takes.
rowsFromSql : (fns : List1 (SrfFn, SqlIdent)) -> Vect (srfsArity fns) Sql -> SqlIdent -> Sql
rowsFromSql (c ::: cs) args a =
  kw KRows <~> kw KFrom <~> parens (commaSep (calls (c :: cs) args)) <~> kw KAs <~> ident a <+> colAliases (cols (c :: cs))
  where
    calls : (fs : List (SrfFn, SqlIdent)) -> Vect (srfsArityList fs) Sql -> List Sql
    calls [] [] = []
    calls ((SrfUnnest, _) :: fs) (x :: xs) = (kw KPgCatalog <+> pu PDot <+> kw KUnnest <+> parens x) :: calls fs xs
    calls ((SrfSeries, _) :: fs) (l :: h :: xs) =
      (kw KPgCatalog <+> pu PDot <+> kw KGenerateSeries <+> parens (l <+> pu PComma <~> h)) :: calls fs xs
    cols : List (SrfFn, SqlIdent) -> List SqlIdent
    cols [] = []
    cols ((_, i) :: fs) = i :: cols fs

conflictTarget : ConflictTarget -> Sql
conflictTarget (ConflictCols cs) = parens (identList (forget cs))
conflictTarget (ConflictConstraint n) = kws [KOn, KConstraint] <~> ident n

offset : OffsetClause -> Sql
offset NoOffset = neutral
offset OffsetFence = sp <+> kw KOffset <~> nat 0

settingLit : Setting -> Sql
settingLit s = esc (EscSetting s)

-- The owner fence's catalogue reads ------------------------------------------------------------------------------------

-- A catalogue relation, pg_catalog-qualified.
pgCatalog : Kw -> Sql
pgCatalog t = kw KPgCatalog <+> pu PDot <+> kw t

-- A local's catalogue column: `__ns.nspname`.
localCol : FixedObj -> Kw -> Sql
localCol l k = local l <+> pu PDot <+> kw k

-- The catalogues of the objects a schema holds that the owner fence reads beside pg_namespace: relations, functions
-- and types.
data ObjectCatalog = OwnsClass | OwnsProc | OwnsType

objectCatalogs : List ObjectCatalog
objectCatalogs = [OwnsClass, OwnsProc, OwnsType]

objectKw : ObjectCatalog -> Kw
objectKw OwnsClass = KPgClass
objectKw OwnsProc = KPgProc
objectKw OwnsType = KPgType

objectLocal : ObjectCatalog -> FixedObj
objectLocal OwnsClass = LocalC
objectLocal OwnsProc = LocalP
objectLocal OwnsType = LocalT

objectNamespace : ObjectCatalog -> Kw
objectNamespace OwnsClass = KRelnamespace
objectNamespace OwnsProc = KPronamespace
objectNamespace OwnsType = KTypnamespace

objectOwner : ObjectCatalog -> Kw
objectOwner OwnsClass = KRelowner
objectOwner OwnsProc = KProowner
objectOwner OwnsType = KTypowner

-- A catalogue's own OID, the pg_depend classid of its rows: PostgreSQL 19's bootstrap OIDs (catalog/pg_*.h's CATALOG
-- lines), fixed for every database.
namespaceOid : Nat
namespaceOid = 2615

objectOid : ObjectCatalog -> Nat
objectOid OwnsClass = 1259
objectOid OwnsProc = 1255
objectOid OwnsType = 1247

-- The rows of a catalogue that are objects of their own: an index or a TOAST table is its relation's, and a relation's
-- row type or an array type its relation's or element's.
objectRows : ObjectCatalog -> List Sql
objectRows OwnsClass =
  [ localCol LocalC KRelkind <~> kw KNot <~> kw KIn
      <~> parens (commaSep [plain PlainKindIndex, plain PlainKindPartitionedIndex, plain PlainKindToast]) ]
objectRows OwnsProc = []
objectRows OwnsType =
  [ localCol LocalT KTyprelid <~> op OpEq <~> nat 0, localCol LocalT KTypelem <~> op OpEq <~> nat 0 ]

-- The dependency types that make a row an extension's part: its membership, and for relations and types the
-- internal and automatic dependents an extension's objects bring.
objectParts : ObjectCatalog -> List Plain
objectParts OwnsProc = [PlainDepExtension]
objectParts _ = [PlainDepExtension, PlainDepInternal, PlainDepAuto]

-- The owner fence's FROM item: the schemas outside `own` and every system schema whose row, or a relation, function
-- or type in which, the current role owns, itself or through a role it is a member of (pg_has_role MEMBER, which a
-- superuser holds for every role), none an extension's part. The rows of the public schema and of a schema an
-- extension is installed in are the database's, never an installation's, so they are excluded, while the objects in
-- them are read. Each once (UNION), as `alias(column)`.
ownedOutside : List1 SqlIdent -> SqlIdent -> SqlIdent -> Sql
ownedOutside own a c =
  parens (sepBy (sp <+> kw KUnion <+> sp) (namespaceArm :: map objectArm objectCatalogs))
    <~> kw KAs <~> ident a <+> parens (ident c)
  where
    nspname : Sql
    nspname = localCol LocalN KNspname
    owned : Sql -> Sql
    owned o = pgCatalog KPgHasRole <+> parens (commaSep [kw KCurrentUser, o, plain PlainMember])
    outside : List Sql
    outside =
      [ nspname <~> kw KNot <~> kw KIn <~> parens (commaSep (map (esc . EscIdent) (forget own)))
      , kw KNot <~> fnRef (Catalog FnStartsWith) <+> parens (commaSep [nspname, plain PlainPgPrefix])
      , nspname <~> op OpNeq <~> plain PlainInformationSchema ]
    noPart : Nat -> FixedObj -> List Plain -> Sql
    noPart classid l ts =
      kw KNot <~> kw KExists <~> parens (kw KSelect <~> kw KFrom <~> pgCatalog KPgDepend <~> kw KAs <~> local LocalD
        <~> kw KWhere <~> sepBy (sp <+> kw KAnd <+> sp)
              [ localCol LocalD KClassid <~> op OpEq <~> nat classid
              , localCol LocalD KObjid <~> op OpEq <~> localCol l KOid
              , localCol LocalD KDeptype <~> kw KIn <~> parens (commaSep (map plain ts)) ])
    noExtensionIn : Sql
    noExtensionIn =
      kw KNot <~> kw KExists <~> parens (kw KSelect <~> kw KFrom <~> pgCatalog KPgExtension <~> kw KAs <~> local LocalE
        <~> kw KWhere <~> localCol LocalE KExtnamespace <~> op OpEq <~> localCol LocalN KOid)
    whereAll : List Sql -> Sql
    whereAll cs = kw KWhere <~> sepBy (sp <+> kw KAnd <+> sp) cs
    namespaceArm : Sql
    namespaceArm =
      kw KSelect <~> nspname <~> kw KFrom <~> pgCatalog KPgNamespace <~> kw KAs <~> local LocalN
        <~> whereAll (owned (localCol LocalN KNspowner) :: outside
                      ++ [ nspname <~> op OpNeq <~> plain PlainPublic, noExtensionIn
                         , noPart namespaceOid LocalN [PlainDepExtension] ])
    objectArm : ObjectCatalog -> Sql
    objectArm t =
      let l = objectLocal t in
      kw KSelect <~> nspname <~> kw KFrom <~> pgCatalog (objectKw t) <~> kw KAs <~> local l
        <~> kw KJoin <~> pgCatalog KPgNamespace <~> kw KAs <~> local LocalN
        <~> kw KOn <~> localCol LocalN KOid <~> op OpEq <~> localCol l (objectNamespace t)
        <~> whereAll (owned (localCol l (objectOwner t)) :: objectRows t ++ outside ++ [noPart (objectOid t) l (objectParts t)])

-- `(SELECT __v, E'<schema>' FROM pg_catalog.unnest(<names>::text[]) AS __v WHERE NOT EXISTS (<the extension in the
-- schema>)) AS a(n, s)`: the needed extensions the database's extensions schema does not hold.
extensionsAbsent : List Extension -> SqlIdent -> SqlIdent -> SqlIdent -> Sql
extensionsAbsent es a n s =
  let schema = esc (EscIdent (spell (Fixed ExtensionsSchema)))
      names = case es of
        [] => plain PlainEmptyArray
        _ => kw KArray <+> pu PLBracket <+> commaSep (map (esc . EscExtension) es) <+> pu PRBracket in
  parens (kw KSelect <~> local LocalV <+> pu PComma <~> schema
    <~> kw KFrom <~> pgCatalog KUnnest <+> parens (castTo names (TyArray (TyBuiltin TText))) <~> kw KAs <~> local LocalV
    <~> kw KWhere <~> kw KNot <~> kw KExists <~> parens (kw KSelect <~> kw KFrom <~> pgCatalog KPgExtension <~> kw KAs <~> local LocalE
      <~> kw KJoin <~> pgCatalog KPgNamespace <~> kw KAs <~> local LocalN
      <~> kw KOn <~> localCol LocalN KOid <~> op OpEq <~> localCol LocalE KExtnamespace
      <~> kw KWhere <~> localCol LocalE KExtname <~> op OpEq <~> local LocalV
      <~> kw KAnd <~> localCol LocalN KNspname <~> op OpEq <~> schema))
    <~> kw KAs <~> ident a <+> parens (commaSep [ident n, ident s])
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

------------------------------------------------------------------------------------------------------------------------
-- The printers, one mutual block: an expression holds SELECTs (ARRAY, EXISTS, a FROM subquery), a SELECT holds
-- expressions, and a WITH list holds data-changing statements, each printed by structural recursion on its node.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
mutual

  -- An expression at its own precedence, with the precedence it binds at.
  expr : SqlExpr n -> (String, Nat)
  expr (ELit l@(LitTyped _ _ _)) = (printLit l, 15)
  expr (ELit l@(LitBytes _)) = (printLit l, 15)
  expr (ELit l@(LitEmptyArray _)) = (printLit l, 15)
  expr (ELit l@(LitNumeric _ _ Z)) = (printLit l, 15)
  expr (ELit l) = (printLit l, 16)
  expr (EParam i) = ("$" ++ show (S i), 16)
  expr (ECol a c) = (printIdent a ++ "." ++ printIdent c, 16)
  expr (EUnqualCol c) = (printIdent c, 16)
  expr (EVar v) = (printIdent v, 16)
  expr EDomainValue = ("VALUE", 16)
  expr (EExcluded c) = ("excluded." ++ printIdent c, 16)
  expr (EFieldAccess e f) = ("(" ++ fst (expr e) ++ ")." ++ printIdent f, 16)
  expr (EUnOp OpNot e) = ("NOT " ++ at 3 e, 3)
  expr (EUnOp OpNeg e) = ("-" ++ at 15 e, 14)
  expr (EBinOp op a b) = (at (leftNeed op) a ++ " " ++ opSym op ++ " " ++ at (S (opPrecedence op)) b, opPrecedence op)
  expr (ECast e t) = (at 16 e ++ "::" ++ printType t, 15)
  expr (EFnCall f as) = (fnRefText f ++ "(" ++ commaSep (args as) ++ ")", 16)
  expr (ESetConfig s _ v) = ("set_config(" ++ settingLit s ++ ", " ++ fst (expr v) ++ ", true)", 16)
  expr (ECurrentSetting s) = ("current_setting(" ++ settingLit s ++ ")", 16)
  expr (ECurrentSettingMissingOk s) = ("current_setting(" ++ settingLit s ++ ", true)", 16)
  expr EAggCountStar = ("count(*)", 16)
  expr (EAggCount d e) = ("count(" ++ distinctWord d ++ fst (expr e) ++ ")", 16)
  expr (EAggGrouped c) = (aggCall c, 16)
  expr (EAggNullable c) = (aggCall c, 16)
  expr (ECoalesce a b) = ("coalesce(" ++ fst (expr a) ++ ", " ++ fst (expr b) ++ ")", 16)
  expr (ECase ((c, v) ::: ws) e) =
    ("CASE WHEN " ++ fst (expr c) ++ " THEN " ++ fst (expr v) ++ whens ws ++ " ELSE " ++ fst (expr e)
      ++ " END", 16)
  expr (ECaseSimple x ((c, v) ::: ws) e) =
    ("CASE " ++ fst (expr x) ++ " WHEN " ++ fst (expr c) ++ " THEN " ++ fst (expr v) ++ whens ws
      ++ " ELSE " ++ fst (expr e) ++ " END", 16)
  expr (EArray t []) = (printLit (LitEmptyArray t), 15)
  expr (EArray t (e :: es)) = ("ARRAY[" ++ commaSep (fst (expr e) :: args es) ++ "]::" ++ printType (TyArray t), 15)
  expr (ERow (f ::: fs)) = ("ROW(" ++ commaSep (fst (expr f) :: args fs) ++ ")", 16)
  expr (EArraySubquery q) = ("ARRAY(" ++ selectWith q ++ ")", 16)
  expr (EExists q) = ("EXISTS (" ++ selectWith q ++ ")", 16)
  expr (ENotExists q) = ("NOT EXISTS (" ++ selectWith q ++ ")", 3)
  expr (EEqAny a b) = (at 6 a ++ " = ANY (" ++ fst (expr b) ++ ")", 5)
  expr (EInList a (b ::: bs)) = (at 8 a ++ " IN (" ++ commaSep (fst (expr b) :: args bs) ++ ")", 6)
  expr (EBetween a lo hi) = (at 8 a ++ " BETWEEN " ++ at 8 lo ++ " AND " ++ at 8 hi, 6)
  expr (EIsNfc e) = (at 6 e ++ " IS NFC NORMALIZED", 4)

  -- An operand that must bind at least as tightly as `need`.
  at : Nat -> SqlExpr n -> String
  at need e = parenBelow need (expr e)

  args : List (SqlExpr NotNull) -> List String
  args [] = []
  args (e :: es) = fst (expr e) :: args es

  whens : List (SqlExpr NotNull, SqlExpr NotNull) -> String
  whens [] = ""
  whens ((c, v) :: rest) = " WHEN " ++ fst (expr c) ++ " THEN " ++ fst (expr v) ++ whens rest

  orderItem : OrderItem -> String
  orderItem (MkOrderItem e d) = sortKey e ++ dirText d

  -- An integer constant in ORDER BY or GROUP BY is a column ordinal; written as a cast it is the constant.
  sortKey : SqlExpr NotNull -> String
  sortKey (ELit (LitInt n)) = "CAST(" ++ show n ++ " AS int8)"
  sortKey e = fst (expr e)

  sortKeys : List (SqlExpr NotNull) -> List String
  sortKeys [] = []
  sortKeys (e :: es) = sortKey e :: sortKeys es

  orderItems : List OrderItem -> List String
  orderItems [] = []
  orderItems (o :: rest) = orderItem o :: orderItems rest

  orderBy : List OrderItem -> String
  orderBy [] = ""
  orderBy (o :: os) = " ORDER BY " ++ commaSep (orderItem o :: orderItems os)

  aggCall : AggCall -> String
  aggCall (AggUnary op d a os) = aggName op ++ "(" ++ distinctWord d ++ fst (expr a) ++ orderBy os ++ ")"
  aggCall (AggStringCall d v sep os) =
    "string_agg(" ++ distinctWord d ++ fst (expr v) ++ ", " ++ fst (expr sep) ++ orderBy os ++ ")"

  exprText : SqlExpr NotNull -> String
  exprText e = fst (expr e)

  args1 : List1 (SqlExpr NotNull) -> List String
  args1 (e ::: es) = exprText e :: args es

  item : SelectItem -> String
  item (SelectExpr e (Labelled l)) = exprText e ++ " AS " ++ printIdent l
  item (SelectExpr e DerivedLabel) = exprText e
  item SelectStar = "*"
  item (SelectStarOf a) = printIdent a ++ ".*"

  items1 : List1 SelectItem -> List String
  items1 (i ::: is) = item i :: items is

  items : List SelectItem -> List String
  items [] = []
  items (i :: is) = item i :: items is

  whereText : WhereClause -> String
  whereText NoWhere = ""
  whereText (WhereExpr e) = " WHERE " ++ exprText e

  valuesRows1 : List1 (List1 (SqlExpr NotNull)) -> List String
  valuesRows1 (r ::: rs) = valuesRow r :: valuesRows rs

  valuesRow : List1 (SqlExpr NotNull) -> String
  valuesRow r = "(" ++ commaSep (args1 r) ++ ")"

  valuesRows : List (List1 (SqlExpr NotNull)) -> List String
  valuesRows [] = []
  valuesRows (r :: rs) = valuesRow r :: valuesRows rs

  ------------------------------------------------------------------------------------------------------------------------
  -- FROM lists and SELECT blocks

  fromItem : FromItem -> String
  fromItem (FromTable t a) = printQual t ++ " AS " ++ printIdent a
  fromItem (FromCte c a) = printIdent c ++ " AS " ++ printIdent a
  fromItem (FromSubquery l q a) = lateral l ++ "(" ++ selectWith q ++ ") AS " ++ printIdent a
  fromItem (FromFn l f as a cs) =
    lateral l ++ rowFnText f ++ "(" ++ commaSep (args as) ++ ") AS " ++ printIdent a ++ colAliases cs
  fromItem (FromValues rs a cs) =
    "(VALUES " ++ commaSep (valuesRows1 rs) ++ ") AS " ++ printIdent a ++ "(" ++ identList (forget cs) ++ ")"
  fromItem (FromJoin k l r) = fromItem l ++ joinText k (joinRight r)

  -- A join's right side is parenthesized when it is itself a join, so joins associate as the AST states.
  joinRight : FromItem -> String
  joinRight (FromJoin k l r) = "(" ++ fromItem l ++ joinText k (joinRight r) ++ ")"
  joinRight r = fromItem r

  joinText : JoinKind -> String -> String
  joinText (InnerJoin on) r = " JOIN " ++ r ++ " ON " ++ exprText on
  joinText CrossJoin r = " CROSS JOIN " ++ r

  fromText : String -> List FromItem -> String
  fromText _ [] = ""
  fromText kw fs = kw ++ commaSep (fromItems fs)

  fromItems : List FromItem -> List String
  fromItems [] = []
  fromItems (f :: fs) = fromItem f :: fromItems fs

  distinctText : SelectDistinct -> String
  distinctText SelectAll = ""
  distinctText SelectDistinctAll = "DISTINCT "
  distinctText (SelectDistinctOn es) = "DISTINCT ON (" ++ commaSep (args1 es) ++ ") "

  groupText : List (SqlExpr NotNull) -> String
  groupText [] = ""
  groupText es = " GROUP BY " ++ commaSep (sortKeys es)

  havingText : HavingClause -> String
  havingText NoHaving = ""
  havingText (HavingExpr e) = " HAVING " ++ exprText e

  core : SelectCore -> String
  core (MkSelectCore d is fr wh gb hv) =
    "SELECT " ++ distinctText d ++ commaSep (items1 is) ++ fromText " FROM " fr ++ whereText wh
      ++ groupText gb ++ havingText hv

  selectBody : SelectBody -> String
  selectBody (BodySingle c) = core c
  selectBody (BodyUnionAll c (d ::: ds)) = joinBy " UNION ALL " (core c :: core d :: cores ds)

  cores : List SelectCore -> List String
  cores [] = []
  cores (c :: cs) = core c :: cores cs

  limitText : LimitClause -> String
  limitText NoLimit = ""
  limitText (LimitExpr e) = " LIMIT " ++ exprText e

  ------------------------------------------------------------------------------------------------------------------------
  -- WITH lists and data-changing statements (recursive through CTE bodies, which may hold their own WITH)

  returning : ReturningClause -> String
  returning NoReturning = ""
  returning (ReturningItems DefaultReturningAliases is) = " RETURNING " ++ commaSep (items1 is)
  returning (ReturningItems (CustomReturningAliases o n) is) =
    " RETURNING WITH (OLD AS " ++ printIdent o ++ ", NEW AS " ++ printIdent n ++ ") " ++ commaSep (items1 is)

  rowsReturning : RowsReturning -> String
  rowsReturning NoRowsReturned = ""
  rowsReturning (ReturningRows is) = " RETURNING " ++ commaSep (items1 is)

  setText : SetAssign -> String
  setText (MkSetAssign c e) = printIdent c ++ " = " ++ exprText e

  sets1 : List1 SetAssign -> List String
  sets1 (x ::: xs) = setText x :: setTexts xs

  setTexts : List SetAssign -> List String
  setTexts [] = []
  setTexts (x :: xs) = setText x :: setTexts xs

  onConflict : OnConflict -> String
  onConflict NoConflict = ""
  onConflict (ConflictNothing t) = " ON CONFLICT " ++ conflictTarget t ++ " DO NOTHING"
  onConflict (ConflictUpdate t ss wh) =
    " ON CONFLICT " ++ conflictTarget t ++ " DO UPDATE SET " ++ commaSep (sets1 ss) ++ whereText wh
  onConflict (ConflictDoSelect t k) = " ON CONFLICT " ++ conflictTarget t ++ doSelectText k

  source : InsertSource -> String
  source (InsertValues rs) = "VALUES " ++ commaSep (valuesRows1 rs)
  source (InsertSelect q) = selectWith q

  dmlWhere : DmlWhere -> String
  dmlWhere DmlNoWhere = ""
  dmlWhere (DmlWhereExpr e) = " WHERE " ++ exprText e
  dmlWhere (DmlWhereCurrentOf c) = " WHERE CURRENT OF " ++ printIdent c

  bodyWith : SqlBody -> String
  bodyWith (BodySelect q) = selectWith q
  bodyWith (BodyInsert q) = insertWith q
  bodyWith (BodyUpdate q) = updateWith q
  bodyWith (BodyDelete q) = deleteWith q

  cte : Cte -> String
  cte (MkCte n cs m b) = printIdent n ++ colAliases cs ++ " AS " ++ matWord m ++ "(" ++ bodyWith b ++ ")"

  ctes : List Cte -> List String
  ctes [] = []
  ctes (c :: cs) = cte c :: ctes cs

  withText : Bool -> List Cte -> String
  withText _ [] = ""
  withText r (c :: cs) = "WITH " ++ recursiveWord r ++ commaSep (cte c :: ctes cs) ++ " "

  insertWith : InsertStmt -> String
  insertWith (MkInsertStmt cs t a cols src oc ret) =
    withText False cs ++ "INSERT INTO " ++ printQual t ++ " AS " ++ printIdent a ++ " (" ++ identList (forget cols)
      ++ ") " ++ source src ++ onConflict oc ++ rowsReturning ret

  updateWith : UpdateStmt -> String
  updateWith (MkUpdateStmt cs t a ss fr wh ret) =
    withText False cs ++ "UPDATE " ++ printQual t ++ " AS " ++ printIdent a ++ " SET "
      ++ commaSep (sets1 ss) ++ fromText " FROM " fr ++ dmlWhere wh ++ returning ret

  deleteWith : DeleteStmt -> String
  deleteWith (MkDeleteStmt cs t a us wh ret) =
    withText False cs ++ "DELETE FROM " ++ printQual t ++ " AS " ++ printIdent a ++ fromText " USING " us
      ++ dmlWhere wh ++ rowsReturning ret

  selectWith : SelectStmt -> String
  selectWith (MkSelectStmt r cs b os l o k) =
    withText r cs ++ selectBody b ++ orderBy os ++ limitText l ++ offsetText o ++ rowLockText k
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- `param i` is `$<i+1>` at its class: bare (an atom), or cast to its declared type (a cast) in a statement sent
-- unprepared by type (printTypedBody).
parameters {0 p : Nat} (param : Fin p -> (Sql, SqlPrec))
  mutual

    -- An expression at its own precedence, with the precedence it binds at.
    expr : SqlExpr p n -> (Sql, SqlPrec)
    expr (ELit l@(LitTyped _ _)) = (lit l, PCast)
    expr (ELit l@(LitBytes _)) = (lit l, PCast)
    expr (ELit l@(LitEmptyArray _)) = (lit l, PCast)
    expr (ELit l@(LitNumeric _ _ Z)) = (lit l, PCast)
    expr (ELit l) = (lit l, PAtom)
    expr (EParam i) = param i
    expr (ECol a c) = (ident a <+> pu PDot <+> ident c, PAtom)
    expr (EUnqualCol c) = (ident c, PAtom)
    expr (EVar v) = (ident v, PAtom)
    expr EDomainValue = (kw KValue, PAtom)
    expr (EExcluded c) = (kw KExcluded <+> pu PDot <+> ident c, PAtom)
    expr (EFieldAccess e f) = (parens (fst (expr e)) <+> pu PDot <+> ident f, PAtom)
    expr (ESumArm e a) =
      (parens (parens (fst (expr e)) <+> pu PDot <+> ident a) <+> pu PLBracket <+> lit (LitInt 1) <+> pu PRBracket, PAtom)
    expr (EUnOp OpNot e) = (kw KNot <~> at PNot e, PNot)
    expr (EUnOp OpNeg e) = (pu PMinus <+> at PCast e, PNeg)
    expr (EBinOp o a b) = (at (leftNeed o) a <~> opSym o <~> at (tighter (opPrec o)) b, opPrec o)
    expr (ECast e t) = (castTo (at PCast e) t, PCast)
    expr (EFnCall f as) = (fnRef f <+> parens (commaSep (args as)), PAtom)
    expr (ESetConfig s _ v) = (kw KSetConfig <+> parens (commaSep [settingLit s, fst (expr v), kw KTrue]), PAtom)
    expr (ECurrentSetting s) = (kw KCurrentSetting <+> parens (settingLit s), PAtom)
    expr (ECurrentSettingMissingOk s) = (kw KCurrentSetting <+> parens (commaSep [settingLit s, kw KTrue]), PAtom)
    expr EAggCountStar = (kw KCount <+> parens (pu PStar), PAtom)
    expr ESessionUser = (kw KSessionUser, PAtom)
    expr (EAggNullable c) = (aggCall c, PAtom)
    expr (EAggOfGroup c) = (aggCall c, PAtom)
    expr (ECoalesce a b) = (kw KCoalesce <+> parens (commaSep [fst (expr a), fst (expr b)]), PAtom)
    expr (ECase ((c, v) ::: ws) e) =
      (kws [KCase, KWhen] <~> fst (expr c) <~> kw KThen <~> fst (expr v) <+> whens ws <~> kw KElse <~> fst (expr e)
        <~> kw KEnd, PAtom)
    expr (ECaseSimple x ((c, v) ::: ws) e) =
      (kw KCase <~> fst (expr x) <~> kw KWhen <~> fst (expr c) <~> kw KThen <~> fst (expr v) <+> whens ws
        <~> kw KElse <~> fst (expr e) <~> kw KEnd, PAtom)
    expr (EArray t []) = (lit (LitEmptyArray t), PCast)
    expr (EArray t (e :: es)) =
      (castTo (kw KArray <+> pu PLBracket <+> commaSep (fst (expr e) :: args es) <+> pu PRBracket) (TyArray t), PCast)
    expr (ERow (f ::: fs)) = (kw KRow <+> parens (commaSep (fst (expr f) :: args fs)), PAtom)
    expr (EArraySubquery q) = (kw KArray <+> parens (selectWith q), PAtom)
    expr (EEqAny a b) = (at PBetween a <~> op OpEq <~> kw KAny <~> parens (fst (expr b)), PCmp)
    expr (EInList a (b ::: bs)) = (at POp a <~> kw KIn <~> parens (commaSep (fst (expr b) :: args bs)), PBetween)
    expr (EBetween a lo hi) = (at POp a <~> kw KBetween <~> at POp lo <~> kw KAnd <~> at POp hi, PBetween)
    expr (EIsNfc e) = (at PBetween e <~> kws [KIs, KNfc, KNormalized], PIs)
    expr (ERunning a ps (o ::: os)) = (running a <~> window ps o os [KCurrent, KRow], PAtom)
    expr (ERunningBefore a ps (o ::: os)) = (running a <~> window ps o os [], PAtom)

    -- a running aggregate's call
    running : RunningAgg p -> Sql
    running RunCount = kw KCount <+> parens (pu PStar)
    running (RunSum e) = STok (TAgg AggSum) <+> parens (fst (expr e))
    running (RunMax e) = STok (TAgg AggMax) <+> parens (fst (expr e))

    -- `OVER (PARTITION BY … ORDER BY … ROWS BETWEEN UNBOUNDED PRECEDING AND <end>)`: through this row (CURRENT ROW), or
    -- before it (1 PRECEDING, for an empty `end`)
    window : List (SqlExpr p NotNull) -> OrderItem p -> List (OrderItem p) -> List Kw -> Sql
    window ps o os end =
      kw KOver <~> parens ((case ps of
                              [] => neutral
                              (q :: qs) => kws [KPartition, KBy] <~> commaSep (sortKey q :: sortKeys qs) <+> sp)
                           <+> kws [KOrder, KBy] <~> commaSep (orderItem o :: orderItems os)
                           <~> kws [KRows, KBetween, KUnbounded, KPreceding, KAnd]
                           <~> (case end of
                                  [] => STok (TInteger 1) <~> kw KPreceding
                                  ks => kws ks))

    -- An operand that must bind at least as tightly as `need`.
    at : SqlPrec -> SqlExpr p n -> Sql
    at need e = parenBelow need (expr e)

    args : List (SqlExpr p NotNull) -> List Sql
    args [] = []
    args (e :: es) = fst (expr e) :: args es

    argsV : Vect n (SqlExpr p NotNull) -> Vect n Sql
    argsV [] = []
    argsV (e :: es) = fst (expr e) :: argsV es

    whens : List (SqlExpr p NotNull, SqlExpr p NotNull) -> Sql
    whens [] = neutral
    whens ((c, v) :: rest) = sp <+> kw KWhen <~> fst (expr c) <~> kw KThen <~> fst (expr v) <+> whens rest

    orderItem : OrderItem p -> Sql
    orderItem (MkOrderItem e d) = sortKey e <+> dir d

    -- An integer constant in ORDER BY or GROUP BY is a column ordinal; written as a cast it is the constant.
    sortKey : SqlExpr p NotNull -> Sql
    sortKey (ELit (LitInt n)) = kw KCast <+> parens (STok (TInteger n) <~> kw KAs <~> builtin TInt8)
    sortKey e = fst (expr e)

    sortKeys : List (SqlExpr p NotNull) -> List Sql
    sortKeys [] = []
    sortKeys (e :: es) = sortKey e :: sortKeys es

    orderItems : List (OrderItem p) -> List Sql
    orderItems [] = []
    orderItems (o :: rest) = orderItem o :: orderItems rest

    orderBy : List (OrderItem p) -> Sql
    orderBy [] = neutral
    orderBy (o :: os) = sp <+> kws [KOrder, KBy] <~> commaSep (orderItem o :: orderItems os)

    aggCall : AggCall p -> Sql
    aggCall (AggUnary o q a os) = STok (TAgg o) <+> parens (quantifier q <+> fst (expr a) <+> orderBy os)

    exprSql : SqlExpr p NotNull -> Sql
    exprSql e = fst (expr e)

    args1 : List1 (SqlExpr p NotNull) -> List Sql
    args1 (e ::: es) = exprSql e :: args es

    -- A select list's term (Sql.Ast's ItemExpr), its connectives printed as `expr` prints them, a mark as `EXISTS (q)`.
    itemExpr : ItemExpr p -> (Sql, SqlPrec)
    itemExpr (ItemPlain e) = expr e
    itemExpr (ItemMark q) = (kw KExists <~> parens (selectWith q), PAtom)
    itemExpr (ItemNot x) = (kw KNot <~> parenBelow PNot (itemExpr x), PNot)
    itemExpr (ItemAnd a b) = (parenBelow (leftNeed OpAnd) (itemExpr a) <~> opSym OpAnd <~> parenBelow (tighter (opPrec OpAnd)) (itemExpr b), opPrec OpAnd)
    itemExpr (ItemOr a b) = (parenBelow (leftNeed OpOr) (itemExpr a) <~> opSym OpOr <~> parenBelow (tighter (opPrec OpOr)) (itemExpr b), opPrec OpOr)
    itemExpr (ItemCase ((c, v) ::: ws) e) =
      (kws [KCase, KWhen] <~> fst (itemExpr c) <~> kw KThen <~> fst (itemExpr v) <+> itemWhens ws <~> kw KElse <~> fst (itemExpr e)
        <~> kw KEnd, PAtom)

    itemWhens : List (ItemExpr p, ItemExpr p) -> Sql
    itemWhens [] = neutral
    itemWhens ((c, v) :: rest) = sp <+> kw KWhen <~> fst (itemExpr c) <~> kw KThen <~> fst (itemExpr v) <+> itemWhens rest

    item : SelectItem p -> Sql
    item (SelectExpr e (Labelled l)) = exprSql e <~> kw KAs <~> ident l
    item (SelectExpr e DerivedLabel) = exprSql e
    item (SelectTerm i (Labelled l)) = fst (itemExpr i) <~> kw KAs <~> ident l
    item (SelectTerm i DerivedLabel) = fst (itemExpr i)
    item SelectStar = pu PStar

    items1 : List1 (SelectItem p) -> List Sql
    items1 (i ::: is) = item i :: items is

    items : List (SelectItem p) -> List Sql
    items [] = []
    items (i :: is) = item i :: items is

    whereSql : WhereClause p -> Sql
    whereSql NoWhere = neutral
    whereSql (WhereExpr cs) = sp <+> kw KWhere <~> conjuncts cs

    -- A conjunct at its own precedence: a condition, or a sublink.
    conjunct : Conjunct p -> (Sql, SqlPrec)
    conjunct (Holds e) = expr e
    conjunct (ExistsIn q) = (kw KExists <~> parens (selectWith q), PAtom)
    conjunct (NotExistsIn q) = (kws [KNot, KExists] <~> parens (selectWith q), PNot)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    conjunct (AtOrPast o (c ::: cs) q) =
      let op = case o of { AtOrAfter => OpGte; AtOrBefore => OpLte }
          side = case cs of { [] => fst (expr c); _ => kw KRow <+> parens (commaSep (fst (expr c) :: args cs)) }
      in (side <~> opSym op <~> parens (selectWith q), PCmp)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    -- Conjuncts AND-ed, as `c1 AND c2 AND ...` groups to the left: one bare, else the first at AND's left operand's
    -- class and each after it at its right operand's.
    conjuncts : List1 (Conjunct p) -> Sql
    conjuncts (c ::: []) = fst (conjunct c)
    conjuncts (c ::: cs) = parenBelow (leftNeed OpAnd) (conjunct c) <+> andThe cs

    andThe : List (Conjunct p) -> Sql
    andThe [] = neutral
    andThe (c :: cs) = sp <+> opSym OpAnd <~> parenBelow (tighter (opPrec OpAnd)) (conjunct c) <+> andThe cs

    valuesRows1 : List1 (List1 (SqlExpr p NotNull)) -> List Sql
    valuesRows1 (r ::: rs) = valuesRow r :: valuesRows rs

    valuesRow : List1 (SqlExpr p NotNull) -> Sql
    valuesRow r = parens (commaSep (args1 r))

    valuesRows : List (List1 (SqlExpr p NotNull)) -> List Sql
    valuesRows [] = []
    valuesRows (r :: rs) = valuesRow r :: valuesRows rs

    ------------------------------------------------------------------------------------------------------------------------
    -- FROM lists and SELECT blocks

    fromItem : FromItem p -> Sql
    fromItem (FromTable t a) = qual (objIdent t) <~> kw KAs <~> ident a
    fromItem (FromCte c a) = ident c <~> kw KAs <~> ident a
    fromItem (FromSubquery l q a) = lateral l <+> parens (selectWith q) <~> kw KAs <~> ident a
    fromItem (FromUnnest as a cs) =
      kw KUnnest <+> parens (commaSep (args1 as)) <+> ordinality cs <~> kw KAs <~> ident a <+> colAliases (fnAliases cs)
    fromItem (FromSnapshotXip s a c) =
      kw KPgCatalog <+> pu PDot <+> kw KPgSnapshotXip <+> parens (exprSql s) <~> kw KAs <~> ident a <+> parens (ident c)
    fromItem (FromOwnedOutside own a c) = ownedOutside own a c
    fromItem (FromExtensionsAbsent es a n s) = extensionsAbsent es a n s
    fromItem (FromInstallerRole a s c) =
      parens (kw KSelect <~> commaSep [localCol LocalR KRolsuper, localCol LocalR KRolcreaterole]
              <~> kw KFrom <~> pgCatalog KPgRoles <~> kw KAs <~> local LocalR
              <~> kw KWhere <~> localCol LocalR KRolname <~> op OpEq <~> kw KCurrentUser)
        <~> kw KAs <~> ident a <+> parens (commaSep [ident s, ident c])
    fromItem (FromUnadministered ns a r) =
      parens (kw KSelect <~> castTo (localCol LocalR KRolname) (TyBuiltin TText)
              <~> kw KFrom <~> pgCatalog KPgRoles <~> kw KAs <~> local LocalR
              <~> kw KWhere <~> localCol LocalR KRolname <~> op OpEq <~> exprSql ns
              <~> kw KAnd <~> kw KNot <~> pgCatalog KPgHasRole
                    <+> parens (commaSep [kw KCurrentUser, localCol LocalR KOid, plain PlainMemberAdmin]))
        <~> kw KAs <~> ident a <+> parens (ident r)
    fromItem (FromLargeObjects a i o) =
      parens (kw KSelect <~> commaSep [ castTo (localCol LocalA KOid) (TyBuiltin TInt8)
                                      , castTo (pgCatalog KPgGetUserbyid <+> parens (localCol LocalA KLomowner)) (TyBuiltin TText) ]
              <~> kw KFrom <~> pgCatalog KPgLargeobjectMetadata <~> kw KAs <~> local LocalA)
        <~> kw KAs <~> ident a <+> parens (commaSep [ident i, ident o])
    fromItem (FromInstalled f as a cs) =
      qual (objIdent f) <+> parens (commaSep (args as)) <+> ordinality cs <~> kw KAs <~> ident a
        <+> colAliases (fnAliases cs)
    fromItem (FromRowsFrom fns as a) = rowsFromSql fns (argsV as) a
    fromItem (FromJoin k l r) = fromItem l <+> joinSql k (joinRight r)

    -- A join's right side is parenthesized when it is itself a join, so joins associate as the AST states.
    joinRight : FromItem p -> Sql
    joinRight (FromJoin k l r) = parens (fromItem l <+> joinSql k (joinRight r))
    joinRight r = fromItem r

    joinSql : JoinKind p -> Sql -> Sql
    joinSql (InnerJoin on) r = sp <+> kw KJoin <~> r <~> kw KOn <~> exprSql on
    joinSql CrossJoin r = sp <+> kws [KCross, KJoin] <~> r

    -- A FROM (or USING) list under its keyword, or nothing.
    fromSql : Kw -> List (FromItem p) -> Sql
    fromSql _ [] = neutral
    fromSql k fs = sp <+> kw k <~> commaSep (fromItems fs)

    fromItems : List (FromItem p) -> List Sql
    fromItems [] = []
    fromItems (f :: fs) = fromItem f :: fromItems fs

    distinct : SelectDistinct -> Sql
    distinct SelectAll = neutral
    distinct SelectDistinctAll = kw KDistinct <+> sp

    groupSql : List (SqlExpr p NotNull) -> Sql
    groupSql [] = neutral
    groupSql es = sp <+> kws [KGroup, KBy] <~> commaSep (sortKeys es)

    havingSql : HavingClause p -> Sql
    havingSql NoHaving = neutral
    havingSql (HavingExpr e) = sp <+> kw KHaving <~> exprSql e

    core : SelectCore p -> Sql
    core (MkSelectCore d is fr wh gb hv) =
      kw KSelect <~> distinct d <+> commaSep (items1 is) <+> fromSql KFrom fr <+> whereSql wh
        <+> groupSql gb <+> havingSql hv

    selectBody : SelectBody p -> Sql
    selectBody (BodySingle c) = core c
    selectBody (BodyUnion kind c (d ::: ds)) =
      sepBy (sp <+> (case kind of { UnionDistinct => kw KUnion; UnionAll => kws [KUnion, KAll] }) <+> sp)
        (core c :: core d :: cores ds)

    cores : List (SelectCore p) -> List Sql
    cores [] = []
    cores (c :: cs) = core c :: cores cs

    limitSql : LimitClause p -> Sql
    limitSql NoLimit = neutral
    limitSql (LimitExpr e) = sp <+> kw KLimit <~> exprSql e

    ------------------------------------------------------------------------------------------------------------------------
    -- WITH lists and data-changing statements (recursive through CTE bodies, which may hold their own WITH)

    returning : ReturningClause p -> Sql
    returning NoReturning = neutral
    returning (ReturningItems DefaultReturningAliases is) = sp <+> kw KReturning <~> commaSep (items1 is)
    returning (ReturningItems (CustomReturningAliases o n) is) =
      sp <+> kws [KReturning, KWith]
        <~> parens (commaSep [kws [KOld, KAs] <~> ident o, kws [KNew, KAs] <~> ident n]) <~> commaSep (items1 is)

    rowsReturning : RowsReturning p -> Sql
    rowsReturning NoRowsReturned = neutral
    rowsReturning (ReturningRows is) = sp <+> kw KReturning <~> commaSep (items1 is)

    setSql : SetAssign p -> Sql
    setSql (MkSetAssign c e) = assign (ident c) (exprSql e)

    sets1 : List1 (SetAssign p) -> List Sql
    sets1 (x ::: xs) = setSql x :: setSqls xs

    setSqls : List (SetAssign p) -> List Sql
    setSqls [] = []
    setSqls (x :: xs) = setSql x :: setSqls xs

    onConflict : OnConflict p -> Sql
    onConflict NoConflict = neutral
    onConflict (ConflictNothing t) = sp <+> kws [KOn, KConflict] <~> conflictTarget t <~> kws [KDo, KNothing]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    onConflict ConflictSkip = sp <+> kws [KOn, KConflict, KDo, KNothing]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    onConflict ConflictSkip = sp <+> kws [KOn, KConflict, KDo, KNothing]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    onConflict ConflictSkip = sp <+> kws [KOn, KConflict, KDo, KNothing]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    onConflict (ConflictUpdate t ss wh) =
      sp <+> kws [KOn, KConflict] <~> conflictTarget t <~> kws [KDo, KUpdate, KSet] <~> commaSep (sets1 ss)
        <+> whereSql wh
    onConflict (ConflictDoSelect t k) = sp <+> kws [KOn, KConflict] <~> conflictTarget t <+> doSelect k

    source : InsertSource p -> Sql
    source (InsertValues rs) = kw KValues <~> commaSep (valuesRows1 rs)
    source (InsertSelect q) = selectWith q

    dmlWhere : DmlWhere p -> Sql
    dmlWhere DmlNoWhere = neutral
    dmlWhere (DmlWhereExpr cs) = sp <+> kw KWhere <~> conjuncts cs

    bodyWith : SqlBody p -> Sql
    bodyWith (BodySelect q) = selectWith q
    bodyWith (BodyInsert q) = insertWith q
    bodyWith (BodyUpdate q) = updateWith q
    bodyWith (BodyDelete q) = deleteWith q

    cte : Cte p -> Sql
    cte (MkCte n cs m b) = ident n <+> colAliases cs <~> kw KAs <~> mat m <+> parens (bodyWith b)
    cte (MkLockCte n is fr wh (o ::: os) sh a) =
      ident n <~> kw KAs <~> mat CteMaterialized
        <+> parens (kw KSelect <~> commaSep (items1 is) <+> fromSql KFrom fr <+> whereSql wh
                      <+> sp <+> kws [KOrder, KBy] <~> commaSep (orderItem o :: orderItems os) <+> sp <+> share sh <~> kw KOf <~> ident a)
      where
        share : SharedRowLock -> Sql
        share KeyShareRows = kws [KFor, KKey, KShare]
        share ShareRows = kws [KFor, KShare]

    ctes : List (Cte p) -> List Sql
    ctes [] = []
    ctes (c :: cs) = cte c :: ctes cs

    withSql : List (Cte p) -> Sql
    withSql [] = neutral
    withSql (c :: cs) = kw KWith <~> commaSep (cte c :: ctes cs) <+> sp

    insertWith : InsertStmt p -> Sql
    insertWith (MkInsertStmt cs t a cols src oc ret) =
      withSql cs <+> kws [KInsert, KInto] <~> qual (objIdent t) <~> kw KAs <~> ident a <~> parens (identList (forget cols))
        <~> source src <+> onConflict oc <+> rowsReturning ret

    updateWith : UpdateStmt p -> Sql
    updateWith (MkUpdateStmt cs t a ss fr wh ret) =
      withSql cs <+> kw KUpdate <~> qual (objIdent t) <~> kw KAs <~> ident a <~> kw KSet
        <~> commaSep (sets1 ss) <+> fromSql KFrom fr <+> dmlWhere wh <+> returning ret

    deleteWith : DeleteStmt p -> Sql
    deleteWith (MkDeleteStmt cs t a us wh ret) =
      withSql cs <+> kws [KDelete, KFrom] <~> qual (objIdent t) <~> kw KAs <~> ident a <+> fromSql KUsing us
        <+> dmlWhere wh <+> rowsReturning ret

    selectWith : SelectStmt p -> Sql
    selectWith (MkSelectStmt cs b os l o) =
      withSql cs <+> selectBody b <+> orderBy os <+> limitSql l <+> offset o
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

------------------------------------------------------------------------------------------------------------------------
-- The exported printers

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
printSelect : SelectStmt -> String
printSelect = selectWith

export
printInsert : InsertStmt -> String
printInsert = insertWith

export
printUpdate : UpdateStmt -> String
printUpdate = updateWith

export
printDelete : DeleteStmt -> String
printDelete = deleteWith

||| A query's or data-changing statement's text (a CTE's, a PREPARE's, a PL/pgSQL statement's).
export
printBody : SqlBody -> String
printBody = bodyWith

||| An expression's text. Only NOT NULL expressions print.
export
printExpr : SqlExpr NotNull -> String
printExpr = exprText

lockModeText : TableLockMode -> String
lockModeText AccessShare = "ACCESS SHARE"
lockModeText RowShare = "ROW SHARE"
lockModeText RowExclusive = "ROW EXCLUSIVE"
lockModeText ShareUpdateExclusive = "SHARE UPDATE EXCLUSIVE"
lockModeText Share = "SHARE"
lockModeText ShareRowExclusive = "SHARE ROW EXCLUSIVE"
lockModeText Exclusive = "EXCLUSIVE"
lockModeText AccessExclusive = "ACCESS EXCLUSIVE"

accessText : TxAccessMode -> String
accessText ReadOnly = " READ ONLY"
accessText ReadWrite = ""

||| A top statement's text. A transaction is READ COMMITTED, stated (no other isolation can be written).
export
printSql : SqlStmt -> String
printSql (StmtSelect q) = printSelect q
printSql (StmtInsert q) = printInsert q
printSql (StmtUpdate q) = printUpdate q
printSql (StmtDelete q) = printDelete q
printSql (StmtBegin ReadCommitted a) = "BEGIN ISOLATION LEVEL READ COMMITTED" ++ accessText a
printSql StmtCommit = "COMMIT"
printSql StmtRollback = "ROLLBACK"
printSql (StmtSetLocal s _ v) = "SET LOCAL " ++ settingName s ++ " = " ++ printTextLiteral v
printSql (StmtCopyFromStdin t cs) = "COPY " ++ printQual t ++ " (" ++ identList (forget cs) ++ ") FROM STDIN (FORMAT binary)"
printSql (StmtPrepare n ts b) =
  "PREPARE " ++ printIdent n ++ (case ts of { [] => ""; _ => "(" ++ commaSep (map printType ts) ++ ")" }) ++ " AS "
    ++ printBody b
printSql (StmtExplainExecute a n ls) =
  "EXPLAIN (COSTS OFF, FORMAT JSON" ++ (case a of { ExplainPlain => ""; ExplainWithAdvice => ", PLAN_ADVICE" }) ++ ") EXECUTE "
    ++ printIdent n ++ (case ls of { [] => ""; _ => "(" ++ commaSep (map printLit ls) ++ ")" })
printSql (StmtDeallocate n) = "DEALLOCATE " ++ printIdent n
printSql (StmtLockTable ts m w) =
  "LOCK TABLE " ++ commaSep (map printQual (forget ts)) ++ " IN " ++ lockModeText m ++ " MODE"
    ++ (case w of { Wait => ""; NoWait => " NOWAIT" })
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- `$<i+1>`, its type the context's (a PL/pgSQL body's named parameters).
export
dollar : Fin p -> Sql
dollar i = pu PDollar <+> nat (S (finToNat i))

bare : Fin p -> (Sql, SqlPrec)
bare i = (dollar i, PAtom)

-- `$<i+1>::<type>`, its type its statement's parameter i's.
typed : Vect p SqlType -> Fin p -> (Sql, SqlPrec)
typed ts i = (castTo (dollar i) (index i ts), PCast)

export
printSelect : SelectStmt p -> String
printSelect q = render (selectWith bare q)

||| A statement's text as the extended protocol sends it, with no parameter types (node-pg's Parse states none): each
||| `$n` cast to its parameter's type, so the server infers nothing (an `unnest($1)` of an untyped array is 42725): the
||| body states only its own parameters, each typed.
export
printTypedBody : Vect p SqlType -> SqlBody p -> String
printTypedBody ts b = render (bodyWith (typed ts) b)

||| A query's or data-changing statement's text (a CTE's, a PL/pgSQL statement's).
export
printBody : SqlBody p -> String
printBody b = render (bodyWith bare b)

||| An expression's text. Only NOT NULL expressions print.
export
printExpr : SqlExpr p NotNull -> String
printExpr e = render (exprSql bare e)

||| An expression's tokens, for a statement another printer writes around it (a CHECK, an index's predicate).
export
exprOf : SqlExpr p NotNull -> Sql
exprOf = exprSql bare

lockMode : TableLockMode -> Sql
lockMode AccessShare = kws [KAccess, KShare]
lockMode RowShare = kws [KRow, KShare]
lockMode RowExclusive = kws [KRow, KExclusive]
lockMode ShareUpdateExclusive = kws [KShare, KUpdate, KExclusive]
lockMode Share = kw KShare
lockMode ShareRowExclusive = kws [KShare, KRow, KExclusive]
lockMode Exclusive = kw KExclusive
lockMode AccessExclusive = kws [KAccess, KExclusive]

access : TxAccessMode -> Sql
access ReadOnly = sp <+> kws [KRead, KOnly]
access ReadWrite = neutral

stmt : SqlStmt p -> Sql
stmt (StmtSelect q) = selectWith bare q
stmt (StmtInsert q) = insertWith bare q
stmt (StmtUpdate q) = updateWith bare q
stmt (StmtDelete q) = deleteWith bare q
stmt (StmtBegin ReadCommitted a) = kws [KBegin, KIsolation, KLevel, KRead, KCommitted] <+> access a
stmt StmtCommit = kw KCommit
stmt StmtRollback = kw KRollback
stmt (StmtCopyFromStdin t cs) =
  kw KCopy <~> qual t <~> parens (identList (forget cs)) <~> kws [KFrom, KStdin] <~> parens (kws [KFormat, KBinary])
stmt (StmtPrepare n ts b) =
  kw KPrepare <~> ident n <+> (case ts of { [] => neutral; _ => parens (commaSep (toList (map sqlType ts))) })
    <~> kw KAs <~> bodyWith (typed ts) b
stmt (StmtExplainExecute a n ls) =
  kw KExplain
    <~> parens (commaSep (kws [KCosts, KOff] :: kws [KFormat, KJson]
          :: (case a of { ExplainPlain => []; ExplainWithAdvice => [kw KPlanAdvice] })))
    <~> kw KExecute <~> ident n <+> (case ls of { [] => neutral; _ => parens (commaSep (toList (map lit ls))) })
stmt (StmtDeallocate n) = kw KDeallocate <~> ident n
stmt (StmtLockTable ts m w) =
  kws [KLock, KTable] <~> commaSep (map qual (forget ts)) <~> kw KIn <~> lockMode m <~> kw KMode
    <+> (case w of { Wait => neutral; NoWait => sp <+> kw KNowait })

||| A top statement's text. A transaction is READ COMMITTED, stated (no other isolation can be written).
export
printSql : SqlStmt p -> String
printSql s = render (stmt s)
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

------------------------------------------------------------------------------------------------------------------------
-- PL/pgSQL bodies

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The fixed local of every body: a set-wise check's violating keys.
keysVar : String
keysVar = "__keys"

||| The count a SELECT run only for its effects leaves behind.
discardVar : String
discardVar = "__n"

line : String -> String
line s = "\t" ++ s ++ "\n"

adviceLine : Advice -> String
adviceLine a = line ("SET LOCAL pg_plan_advice.advice = " ++ printTextLiteral (printAdvice a) ++ ";")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A line of a body: how deep it stands below the body's own statements (0: one tab) and its text.
record Line where
  constructor MkLine
  depth : Nat
  text : Sql

line : Sql -> List Line
line s = [MkLine 0 s]

deeper : List Line -> List Line
deeper = map (\l => MkLine (S (depth l)) (text l))

-- The lines, each its tabs, its text and its newline.
block : List Line -> Sql
block = concatMap (\l => concat (Data.List.replicate (S (depth l)) (STok TTab)) <+> text l <+> STok TNewline)

export
nl : Sql
nl = STok TNewline

endIf : List Line
endIf = line (kws [KEnd, KIf] <+> semi)

export
selectSql : SelectStmt p -> Sql
selectSql = selectWith bare

export
bodySql : SqlBody p -> Sql
bodySql = bodyWith bare

adviceLine : Advice -> List Line
adviceLine a = line (kws [KSet, KLocal] <~> STok (TSettingName PlanAdvice) <~> op OpEq <~> esc (EscAdvice a) <+> semi)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| A body's own WITH list, lifted to the top of the statement that wraps it, and the body without it. PostgreSQL
||| runs a data-changing WITH entry only in the outermost statement, never inside a FROM item or another WITH, so a
||| body the function wraps keeps its WITH outside the wrapping.
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record Lifted where
  constructor MkLifted
  recursive : Bool
  liftedCtes : List Cte
  core : SqlBody

lift : SqlBody -> Lifted
lift (BodySelect (MkSelectStmt r cs b os l o k)) = MkLifted r cs (BodySelect (MkSelectStmt False [] b os l o k))
lift (BodyInsert (MkInsertStmt cs t a cols src oc ret)) = MkLifted False cs (BodyInsert (MkInsertStmt [] t a cols src oc ret))
lift (BodyUpdate (MkUpdateStmt cs t a ss fr wh ret)) = MkLifted False cs (BodyUpdate (MkUpdateStmt [] t a ss fr wh ret))
lift (BodyDelete (MkDeleteStmt cs t a us wh ret)) = MkLifted False cs (BodyDelete (MkDeleteStmt [] t a us wh ret))

||| The lifted WITH list followed by the wrapper's own named bodies.
withLifted : Lifted -> List String -> String
withLifted (MkLifted _ [] _) [] = ""
withLifted (MkLifted r cs _) extra = "WITH " ++ recursiveWord r ++ commaSep (ctes cs ++ extra) ++ " "

||| Every row of a SELECT, counted into `target`: the whole query runs, as PERFORM would run it.
countInto : String -> SelectStmt -> String
countInto target q =
  let l = lift (BodySelect q) in
  line (withLifted l [] ++ "SELECT count(*) INTO " ++ target ++ " FROM (" ++ printBody (core l) ++ ") AS __c;")

||| The rows a body returns, appended to the array `v` of `t`.
appendInto : SqlIdent -> QualIdent -> SqlBody -> String
appendInto v t s =
  let l = lift s in
  line (withLifted l ["__c AS (" ++ printBody (core l) ++ ")"] ++ "SELECT " ++ printIdent v
    ++ " || ARRAY(SELECT ROW(__c.*)::" ++ printQual t ++ " FROM __c) INTO " ++ printIdent v ++ ";")

runText : SqlBody -> Capture -> String
runText (BodySelect q) NoCapture = countInto discardVar q
runText s NoCapture = line (printBody s ++ ";")
runText s (AppendRows v t) = appendInto v t s
runText s (ExactlyInto vs) = line (printBody s ++ " INTO STRICT " ++ identList (forget vs) ++ ";")
runText (BodySelect q) (RowCountInto v) = countInto (printIdent v) q
runText s (RowCountInto v) = line (printBody s ++ ";") ++ line ("GET DIAGNOSTICS " ++ printIdent v ++ " = ROW_COUNT;")

checkText : CheckSpec -> String
checkText (MkCheckSpec c ks v a) =
  let row = "ROW(" ++ commaSep (map (\i => "__v." ++ printIdent i) (forget ks)) ++ ")::text" in
  adviceLine a
    ++ line ("SELECT coalesce(array_agg(" ++ row ++ " ORDER BY " ++ row ++ "), '{}') INTO " ++ keysVar
      ++ " FROM (" ++ printSelect v ++ ") AS __v;")
    ++ line ("IF cardinality(" ++ keysVar ++ ") > 0 THEN")
    ++ line ("\tRAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = " ++ printTextLiteral (identText c)
      ++ ", MESSAGE = " ++ printTextLiteral (identText c) ++ ", DETAIL = array_to_string(" ++ keysVar ++ ", E'\\n');")
    ++ line "END IF;"

lockReadText : LockRead -> String
lockReadText r = adviceLine (advice r) ++ appendInto (into r) (rowType r) (BodySelect (query r))

stmtText : PlStmt -> String
stmtText (PlRun a s c) = adviceLine a ++ runText s c
stmtText (PlUpdateOldNew a u m o p n) =
  let l = lift (BodyUpdate u) in
  adviceLine a
    ++ line (withLifted l ["__c AS (" ++ printBody (core l) ++ ")"] ++ "SELECT " ++ printIdent m ++ " || ARRAY(SELECT __c." ++ printIdent o
      ++ " FROM __c), " ++ printIdent p ++ " || ARRAY(SELECT __c." ++ printIdent n ++ " FROM __c) INTO " ++ printIdent m
      ++ ", " ++ printIdent p ++ ";")
stmtText (PlAssign v e) = line (printIdent v ++ " := " ++ printExpr e ++ ";")

modeFlag : AdvisoryMode -> String
modeFlag LockExclusive = "true"
modeFlag LockShared = "false"

rankArm : LockKey -> String
rankArm (MkLockKey _ m q) = "SELECT __l.id AS id, " ++ modeFlag m ++ " AS x FROM (" ++ printSelect q ++ ") AS __l(id)"

-- Every id once, in its strongest requested mode, in id order alone: one global order whatever the ranks.
lockStmtText : LockStatement lockEv dp -> String
lockStmtText (MkLockStatement [] _ _) = ""
lockStmtText (MkLockStatement (k :: ks) _ a) =
  adviceLine a
    ++ line ("FOR __lock IN SELECT DISTINCT ON (__k.id) __k.id, __k.x FROM ("
      ++ joinBy " UNION ALL " (map rankArm (k :: ks)) ++ ") AS __k ORDER BY __k.id, __k.x DESC LOOP")
    ++ line "\tIF __lock.x THEN PERFORM pg_advisory_xact_lock(__lock.id); ELSE PERFORM pg_advisory_xact_lock_shared(__lock.id); END IF;"
    ++ line "END LOOP;"

declText : (SqlIdent, SqlType) -> String
declText (v, t@(TyArray _)) = line (printIdent v ++ " " ++ printType t ++ " := '{}';")
declText (v, t) = line (printIdent v ++ " " ++ printType t ++ ";")

resultText : PlResult -> String
resultText ReturnsNothing = line "RETURN;"
resultText (ReturnsRow vs t) =
  line ("RETURN ROW(" ++ commaSep (map printIdent vs ++ ["pg_current_xact_id()"]) ++ ")::" ++ printQual t ++ ";")
resultText (ReturnsValue e _) = line ("RETURN " ++ printExpr e ++ ";")
resultText (ReturnsQuery a q _) = adviceLine a ++ line ("RETURN QUERY " ++ printSelect q ++ ";") ++ line "RETURN;"

-- One relation parameter's arrays checked: dimensions first (array_position refuses a multidimensional array with its
-- own error), then each array's cardinality against the first's and its NULLs.
guardText : RowsGuard -> String
guardText (MkRowsGuard (a ::: as)) = concatMap (arrayGuard a) (a :: as)
  where
    raise : String
    raise = "\tRAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'grizzle: a relation parameter''s arrays are not one row each';"

    arrayGuard : SqlIdent -> SqlIdent -> String
    arrayGuard first x =
      line ("IF coalesce(array_ndims(" ++ printIdent x ++ "), 1) <> 1 THEN") ++ line raise ++ line "END IF;"
        ++ line ("IF cardinality(" ++ printIdent x ++ ") <> cardinality(" ++ printIdent first ++ ") OR array_position("
             ++ printIdent x ++ ", NULL) IS NOT NULL THEN")
        ++ line raise ++ line "END IF;"

||| A PL/pgSQL body, `DECLARE … BEGIN … END`: the claims entry and the READ COMMITTED guard (SQLSTATE 25Z01) first,
||| then the lock statement, the statements, each under its own advice, the set-wise checks, `SET CONSTRAINTS ALL
||| IMMEDIATE`, and the result.
export
printFnBody : FnBody lockEv dp -> String
printFnBody (MkFnBody ds gs rs lk ss cs res) =
  "DECLARE\n" ++ line (keysVar ++ " text[] := '{}';") ++ line "__lock record;" ++ line (discardVar ++ " bigint;") ++ concatMap declText ds
    ++ "BEGIN\n"
    ++ line "PERFORM set_config('grizzle_w.claims', current_setting('grizzle_r.claims'), true);"
    ++ line "IF current_setting('transaction_isolation') <> 'read committed' THEN"
    ++ line "\tRAISE EXCEPTION USING ERRCODE = '25Z01', MESSAGE = 'grizzle writes run under READ COMMITTED';"
    ++ line "END IF;"
    ++ concatMap guardText gs
    ++ concatMap lockReadText rs
    ++ lockStmtText lk
    ++ concatMap stmtText ss
    ++ concatMap checkText cs
    ++ line "SET CONSTRAINTS ALL IMMEDIATE;"
    ++ resultText res
    ++ "END"

||| A dollar-quote tag not occurring in a body, so the body needs no escaping: `$g$`, else `$g1$`, `$g2$`, ….
export
dollarTag : String -> String
dollarTag b = go (S (length b)) 0
  where
    tagOf : Nat -> String
    tagOf Z = "$g$"
    tagOf n = "$g" ++ show n ++ "$"

    go : Nat -> Nat -> String
    go Z n = tagOf n
    -- The tag may not occur anywhere but at the close: not in the body, and not across the body's end (a body
    -- ending in `$g` would close at `$g$`'s second character).
    go (S k) n = let t = tagOf n in if isInfixOf t (b ++ substr 0 (minus (length t) 1) t) then go k (S n) else t
=======
record Lifted (ar : Nat) where
  constructor MkLifted
  liftedCtes : List (Cte ar)
  core : SqlBody ar

lift : SqlBody ar -> Lifted ar
lift (BodySelect (MkSelectStmt cs b os l o)) = MkLifted cs (BodySelect (MkSelectStmt [] b os l o))
lift (BodyInsert (MkInsertStmt cs t a cols src oc ret)) = MkLifted cs (BodyInsert (MkInsertStmt [] t a cols src oc ret))
lift (BodyUpdate (MkUpdateStmt cs t a ss fr wh ret)) = MkLifted cs (BodyUpdate (MkUpdateStmt [] t a ss fr wh ret))
lift (BodyDelete (MkDeleteStmt cs t a us wh ret)) = MkLifted cs (BodyDelete (MkDeleteStmt [] t a us wh ret))

||| The lifted WITH list followed by the wrapper's own named bodies.
withLifted : (pr : Fin ar -> (Sql, SqlPrec)) -> Lifted ar -> List Sql -> Sql
withLifted pr (MkLifted [] _) [] = neutral
withLifted pr (MkLifted cs _) extra = kw KWith <~> commaSep (ctes pr cs ++ extra) <+> sp

-- `__c AS (<body>)`, the lifted body as the wrapper's own WITH entry.
asC : (pr : Fin ar -> (Sql, SqlPrec)) -> Lifted ar -> Sql
asC pr l = local LocalC <~> kw KAs <~> parens (bodyWith pr (core l))

||| Every row of a SELECT, counted into `target`: the whole query runs, as PERFORM would run it.
countInto : (pr : Fin ar -> (Sql, SqlPrec)) -> Sql -> SelectStmt ar -> List Line
countInto pr target q =
  let l = lift (BodySelect q) in
  line (withLifted pr l [] <+> kw KSelect <~> kw KCount <+> parens (pu PStar) <~> kw KInto <~> target <~> kw KFrom
    <~> parens (bodyWith pr (core l)) <~> kw KAs <~> local LocalC <+> semi)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A statement's lines under its advice, the advice in force only while they run: set before them, and cleared after
||| them where it states any, so no PL/pgSQL expression after them (an IF's test, an assignment, an EXIT's test, a
||| RAISE's options), each of which PostgreSQL plans as a query of its own, is planned under advice naming relations it
||| does not read (pg_plan_advice reports every such item "not matched"). Every advice line of a body is printed here.
advised : Advice -> List Line -> List Line
advised a@(MkAdvice []) ls = adviceLine a ++ ls
advised a ls = adviceLine a ++ ls ++ adviceLine noAdvice

||| A body a statement wraps, read as its subquery or WITH entry `wrapper`, with the advice it runs under. Its own WITH
||| list is lifted to the top of the wrapping statement (PostgreSQL runs a data-changing WITH entry only in the outermost
||| statement, never inside a FROM item or another WITH), and its core is fenced: a SELECT under OFFSET 0, so PostgreSQL
||| never pulls it up whatever its shape (a data-changing core is a WITH entry, which it never inlines). So PostgreSQL
||| plans the core as the subplan named `wrapper`, and its advice (underWrapper) states the body's items under that
||| plan, both printed from this one value: no wrapper's advice can name a plan its statement is not planned under.
record Wrapped (ar : Nat) where
  constructor MkWrapped
  wrapper : FixedObj
  wrappedCtes : List (Cte ar)
  wrappedCore : SqlBody ar
  wrappedAdvice : Advice

||| A body wrapped as `w`, under its advice `a`: its WITH list lifted, a SELECT core fenced.
wrapAs : FixedObj -> Advice -> SqlBody ar -> Wrapped ar
wrapAs w a (BodySelect (MkSelectStmt cs b os l _)) = MkWrapped w cs (BodySelect (MkSelectStmt [] b os l OffsetFence)) a
wrapAs w a (BodyInsert (MkInsertStmt cs t al cols src oc ret)) = MkWrapped w cs (BodyInsert (MkInsertStmt [] t al cols src oc ret)) a
wrapAs w a (BodyUpdate (MkUpdateStmt cs t al ss fr wh ret)) = MkWrapped w cs (BodyUpdate (MkUpdateStmt [] t al ss fr wh ret)) a
wrapAs w a (BodyDelete (MkDeleteStmt cs t al us wh ret)) = MkWrapped w cs (BodyDelete (MkDeleteStmt [] t al us wh ret)) a

||| A wrapped body's statement lines under its advice: its items under the plan its wrapper names (Advice.wrappedIn).
underWrapper : Wrapped ar -> List Line -> List Line
underWrapper x = advised (wrappedIn (spell (Fixed x.wrapper)) x.wrappedAdvice)

||| The lifted WITH list followed by the wrapper's own named bodies.
withLifted : (pr : Fin ar -> (Sql, SqlPrec)) -> Wrapped ar -> List Sql -> Sql
withLifted pr x extra = case (x.wrappedCtes, extra) of
  ([], []) => neutral
  (cs, _) => kw KWith <~> commaSep (ctes pr cs ++ extra) <+> sp

-- `(<core>) AS <name>`, the wrapped core as the wrapping statement's FROM item.
fromWrapped : (pr : Fin ar -> (Sql, SqlPrec)) -> Wrapped ar -> Sql
fromWrapped pr x = parens (bodyWith pr x.wrappedCore) <~> kw KAs <~> local x.wrapper

-- `<name> AS (<core>)`, the wrapped core as the wrapper's own WITH entry.
cteWrapped : (pr : Fin ar -> (Sql, SqlPrec)) -> Wrapped ar -> Sql
cteWrapped pr x = local x.wrapper <~> kw KAs <~> parens (bodyWith pr x.wrappedCore)

||| Every row of a SELECT, counted into `target`: the whole query runs, as PERFORM would run it.
countInto : (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> Sql -> SelectStmt ar -> List Line
countInto pr a target q =
  let x = wrapAs LocalC a (BodySelect q) in
  underWrapper x
    (line (withLifted pr x [] <+> kw KSelect <~> kw KCount <+> parens (pu PStar) <~> kw KInto <~> target <~> kw KFrom
         <~> fromWrapped pr x <+> semi))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- `coalesce(<keys>, '{}')`: no row gathers the empty array.
orEmpty : Sql -> Sql
orEmpty x = kw KCoalesce <+> parens (commaSep [x, plain PlainEmptyArray])

||| The columns a body returns, each `label` appended to its array `v` in one statement, so the arrays stand row for row.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
appendInto : (pr : Fin ar -> (Sql, SqlPrec)) -> List1 (SqlIdent, SqlIdent) -> SqlBody ar -> List Line
appendInto pr cs s =
  let l = lift s in
  line (withLifted pr l [asC pr l] <+> kw KSelect
    <~> commaSep (map (\(c, v) => ident v <~> op OpConcat <~> orEmpty (STok (TAgg AggArray) <+> parens (local LocalC <+> pu PDot <+> ident c))) (forget cs))
    <~> kw KInto <~> commaSep (map (ident . snd) (forget cs)) <~> kw KFrom <~> local LocalC <+> semi)

runLines : (pr : Fin ar -> (Sql, SqlPrec)) -> SqlBody ar -> Capture -> List Line
runLines pr (BodySelect q) NoCapture = countInto pr (local LocalDiscard) q
runLines pr s NoCapture = line (bodyWith pr s <+> semi)
runLines pr s (AppendColumns cs) = appendInto pr cs s
runLines pr s (ExactlyInto vs) = line (bodyWith pr s <~> kws [KInto, KStrict] <~> identList (forget vs) <+> semi)
runLines pr (BodySelect q) (RowCountInto v) = countInto pr (ident v) q
runLines pr s (RowCountInto v) =
  line (bodyWith pr s <+> semi) ++ line (kws [KGet, KDiagnostics] <~> assign (ident v) (kw KRowCount) <+> semi)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
appendInto : (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> List1 (SqlIdent, SqlIdent) -> SqlBody ar -> List Line
appendInto pr a cs s =
  let x = wrapAs LocalC a s in
  underWrapper x
    (line (withLifted pr x [cteWrapped pr x] <+> kw KSelect
         <~> commaSep (map (\(c, v) => ident v <~> op OpConcat <~> orEmpty (STok (TAgg AggArray) <+> parens (local LocalC <+> pu PDot <+> ident c))) (forget cs))
         <~> kw KInto <~> commaSep (map (ident . snd) (forget cs)) <~> kw KFrom <~> local LocalC <+> semi))

||| A body statement run under its advice: a SELECT counted through its wrapper, a captured body appended through its
||| wrapper, each wrapper's advice its own (underWrapper); a body run as itself under its advice as it is.
runLines : (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> SqlBody ar -> Capture -> List Line
runLines pr a (BodySelect q) NoCapture = countInto pr a (local LocalDiscard) q
runLines pr a s NoCapture = advised a (line (bodyWith pr s <+> semi))
runLines pr a s (AppendColumns cs) = appendInto pr a cs s
runLines pr a s (ExactlyInto vs) = advised a (line (bodyWith pr s <~> kws [KInto, KStrict] <~> identList (forget vs) <+> semi))
runLines pr a (BodySelect q) (RowCountInto v) = countInto pr a (ident v) q
runLines pr a s (RowCountInto v) =
  -- the row count read right after its statement, before the advice is cleared (a SET is a statement of its own)
  advised a (line (bodyWith pr s <+> semi) ++ line (kws [KGet, KDiagnostics] <~> assign (ident v) (kw KRowCount) <+> semi))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Each row's key columns of `ks` under the alias `l`, as one composite text: `ROW(l.k, …)::text`.
keyRow : FixedObj -> List1 SqlIdent -> Sql
keyRow l ks = castTo (kw KRow <+> parens (commaSep (map (\i => local l <+> pu PDot <+> ident i) (forget ks)))) (TyBuiltin TText)

-- The keys as a set (two rows of one key name it once), sorted: `array_agg(DISTINCT row ORDER BY row)`.
keySet : Sql -> Sql
keySet row = STok (TAgg AggArray) <+> parens (kw KDistinct <~> row <~> kws [KOrder, KBy] <~> row)

-- A probe's violating keys gathered into __keys, each its key columns' composite text.
keysInto : (pr : Fin ar -> (Sql, SqlPrec)) -> List1 SqlIdent -> SelectStmt ar -> Advice -> List Line
keysInto pr ks v a =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  adviceLine a
    ++ line (kw KSelect <~> orEmpty (keySet (keyRow LocalV ks)) <~> kw KInto <~> local LocalKeys <~> kw KFrom
      <~> parens (selectWith pr v) <~> kw KAs <~> local LocalV <+> semi)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let x = wrapAs LocalV a (BodySelect v) in
  underWrapper x
    (line (withLifted pr x [] <+> kw KSelect <~> orEmpty (keySet (keyRow LocalV ks)) <~> kw KInto <~> local LocalKeys <~> kw KFrom
      <~> fromWrapped pr x <+> semi))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- `RAISE EXCEPTION USING <options>;`
raise : List Sql -> Sql
raise opts = kws [KRaise, KException, KUsing] <~> commaSep opts <+> semi

-- The call's refusal: the SQLSTATE, the constraint by name, and the keys gathered in `keys` in DETAIL as one array
-- literal of their texts (packages/run's kit.detailKeys reads exactly that).
raiseKeys : SqlState -> SqlIdent -> FixedObj -> List Line
raiseKeys state c keys =
  line (raise [ assign (kw KErrcode) (plain (PlainState state)), assign (kw KConstraint) (esc (EscIdent c))
              , assign (kw KMessage) (esc (EscIdent c)), assign (kw KDetail) (castTo (local keys) (TyBuiltin TText)) ])

-- `cardinality(<x>)`
cardinality : Sql -> Sql
cardinality x = catalogFn FnCardinality <+> parens x

-- When the keys gathered in `keys` are any, the refusal naming them.
refuseAny : FixedObj -> SqlState -> SqlIdent -> List Line
refuseAny keys state c =
  line (kw KIf <~> cardinality (local keys) <~> op OpGt <~> nat 0 <~> kw KThen)
    ++ deeper (raiseKeys state c keys)
    ++ endIf

checkLines : (pr : Fin ar -> (Sql, SqlPrec)) -> CheckSpec ev ar -> List Line
checkLines pr (MkCheckSpec st c ks v a) = keysInto pr ks v (adviceOf a) ++ refuseAny LocalKeys (checkSqlstate st) c

-- A function's closing check: one it runs itself, or its law's judge called over the body's parameters, its keys
-- refused alike.
fnCheckLines : (pr : Fin ar -> (Sql, SqlPrec)) -> FnCheck ev ar -> List Line
fnCheckLines pr (RunCheck k) = checkLines pr k
fnCheckLines pr (JudgeCheck st c call) =
  line (local LocalKeys <~> pu PAssign <~> exprSql pr call <+> semi) ++ refuseAny LocalKeys (checkSqlstate st) c

-- A body parameter's name, `p_k` for `$k`: a split read's local is named so (and a function parameter is too).
paramVar : Fin ar -> Sql
paramVar k = ident (spell (ParamName (cast (S (finToNat k)))))

-- A split read's fill: every column's values gathered into its local in one statement, so the locals stand row for row.
fillLines : (pr : Fin ar -> (Sql, SqlPrec)) -> SplitFill ev ar -> List Line
fillLines pr f =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let l = lift (BodySelect (query f))
      vs = map paramVar (forget (into f)) in
  adviceLine (adviceOf (advice f))
    ++ line (withLifted pr l [] <+> kw KSelect
         <~> commaSep (map (\v => orEmpty (STok (TAgg AggArray) <+> parens (local LocalC <+> pu PDot <+> v))) vs)
         <~> kw KInto <~> commaSep vs
         <~> kw KFrom <~> parens (bodyWith pr (core l)) <~> kw KAs <~> local LocalC <+> parens (commaSep vs) <+> semi)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let x = wrapAs LocalC (adviceOf (advice f)) (BodySelect (query f))
      vs = map paramVar (forget (into f)) in
  underWrapper x
    (line (withLifted pr x [] <+> kw KSelect
         <~> commaSep (map (\v => orEmpty (STok (TAgg AggArray) <+> parens (local LocalC <+> pu PDot <+> v))) vs)
         <~> kw KInto <~> commaSep vs
         <~> kw KFrom <~> fromWrapped pr x <+> parens (commaSep vs) <+> semi))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Whether any statement, inside a loop too, is of a kind (natively checked, by key): its body declares that kind's locals.
mutual
  anyStmt : (PlStmt ev ar -> Bool) -> List (PlStmt ev ar) -> Bool
  anyStmt _ [] = False
  anyStmt p (s :: ss) = anyIn p s || anyStmt p ss

  anyIn : (PlStmt ev ar -> Bool) -> PlStmt ev ar -> Bool
  anyIn p s@(PlLoop (h ::: hs) _ t) = p s || anyIn p h || anyStmt p hs || anyStmt p t
  anyIn p s = p s

isNative : PlStmt ev ar -> Bool
isNative (PlNative _ _ _ _) = True
isNative _ = False

isKeyed : PlStmt ev ar -> Bool
isKeyed (PlKeyed _ _ _ _ _) = True
isKeyed _ = False

-- An update or delete by key: its statement run once, the keys of each reason gathered (each a set, sorted), then the
-- unheld keys' refusal, then the doubled keys'.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
keyedLines : (pr : Fin ar -> (Sql, SqlPrec)) -> SqlBody ar -> SqlIdent -> List1 SqlIdent -> SqlIdent -> List Line
keyedLines pr b r ks c =
  let l = lift b
      gather = \n => orEmpty (keySet (keyRow LocalC ks) <~> kw KFilter
                       <~> parens (kw KWhere <~> assign (local LocalC <+> pu PDot <+> ident r) (nat (keyedFailureCode n)))) in
  line (withLifted pr l [] <+> kw KSelect <~> commaSep [gather KeyUnheld, gather KeyTwice] <~> kw KInto <~> commaSep [local LocalKeys, local LocalTwice]
        <~> kw KFrom <~> parens (bodyWith pr (core l)) <~> kw KAs <~> local LocalC <+> semi)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyedLines : (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> SqlBody ar -> SqlIdent -> List1 SqlIdent -> SqlIdent -> List Line
keyedLines pr a b r ks c =
  let x = wrapAs LocalC a b
      gather = \n => orEmpty (keySet (keyRow LocalC ks) <~> kw KFilter
                       <~> parens (kw KWhere <~> assign (local LocalC <+> pu PDot <+> ident r) (nat (keyedFailureCode n)))) in
  underWrapper x
    (line (withLifted pr x [] <+> kw KSelect <~> commaSep [gather KeyUnheld, gather KeyTwice] <~> kw KInto <~> commaSep [local LocalKeys, local LocalTwice]
        <~> kw KFrom <~> fromWrapped pr x <+> semi))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ++ refuseAny LocalKeys (checkSqlstate (KeyRefused KeyUnheld)) c
    ++ refuseAny LocalTwice (checkSqlstate (KeyRefused KeyTwice)) c

-- A natively checked statement's block: the statement, and on one of its refusals' conditions, the refusal naming the
-- raised constraint (IF on the first, ELSIF on each after); any other constraint's error re-raised as it came.
nativeLines : (pr : Fin ar -> (Sql, SqlPrec)) -> List Line -> List1 (NativeRefusal ev ar) -> List Line
nativeLines pr run (r ::: rs) =
  line (kw KBegin)
    ++ deeper run
    ++ line (kws [KException, KWhen] <~> sepBy (sp <+> op OpOr <+> sp) (map (STok . TCondition . conditionSqlstate) (nub (map condition (r :: rs))))
         <~> kw KThen)
    ++ deeper (line (kws [KGet, KStacked, KDiagnostics] <~> assign (local LocalConstraint) (kw KConstraintName) <+> semi))
    ++ arm KIf r ++ concatMap (arm KElsif) rs
    ++ deeper endIf
    ++ deeper (line (kw KRaise <+> semi))
    ++ line (kw KEnd <+> semi)
  where
    arm : Kw -> NativeRefusal ev ar -> List Line
    arm k (MkNativeRefusal cond c ks v a) =
      deeper (line (kw k <~> assign (local LocalConstraint) (esc (EscIdent c)) <~> kw KThen))
        ++ deeper (deeper (keysInto pr ks v (adviceOf a) ++ raiseKeys (conditionSqlstate cond) c LocalKeys))
mutual
  stmtLines : (pr : Fin ar -> (Sql, SqlPrec)) -> PlStmt ev ar -> List Line
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  stmtLines pr (PlRun s a c) = adviceLine (adviceOf a) ++ runLines pr s c
  stmtLines pr (PlAssign v e) = line (ident v <~> pu PAssign <~> exprSql pr e <+> semi)
  stmtLines pr (PlNative s a c rs) = nativeLines pr (adviceLine (adviceOf a) ++ runLines pr s c) rs
  stmtLines pr (PlCheck c) = checkLines pr c
  stmtLines pr (PlKeyed b a r ks c) = adviceLine (adviceOf a) ++ keyedLines pr b r ks c
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  stmtLines pr (PlRun s a c) = runLines pr (adviceOf a) s c
  stmtLines pr (PlAssign v e) = line (ident v <~> pu PAssign <~> exprSql pr e <+> semi)
  stmtLines pr (PlNative s a c rs) = nativeLines pr (runLines pr (adviceOf a) s c) rs
  stmtLines pr (PlCheck c) = checkLines pr c
  stmtLines pr (PlKeyed b a r ks c) = keyedLines pr (adviceOf a) b r ks c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  stmtLines pr (PlFill f) = fillLines pr f
  stmtLines pr (PlLoop (h ::: hs) (MkLoopExit x _) t) =
    line (kw KLoop)
      ++ deeper (stmtLines pr h ++ stmtsLines pr hs ++ line (kws [KExit, KWhen] <~> exprSql pr x <+> semi) ++ stmtsLines pr t)
      ++ line (kws [KEnd, KLoop] <+> semi)

  stmtsLines : (pr : Fin ar -> (Sql, SqlPrec)) -> List (PlStmt ev ar) -> List Line
  stmtsLines _ [] = []
  stmtsLines pr (s :: ss) = stmtLines pr s ++ stmtsLines pr ss

modeFlag : AdvisoryMode -> Sql
modeFlag LockExclusive = kw KTrue
modeFlag LockShared = kw KFalse

rankArm : LockKey -> Sql
rankArm (MkLockKey _ m q) =
  kw KSelect <~> localDot LocalL LocalId <~> kw KAs <~> local LocalId <+> pu PComma <~> modeFlag m <~> kw KAs <~> local LocalX
    <~> kw KFrom <~> parens (selectSql q) <~> kw KAs <~> local LocalL <+> parens (local LocalId)

-- Every id once, in its strongest requested mode, in id order alone: one global order whatever the ranks. Admitted first:
-- the window counts every distinct id before the first is locked, and a call past its transaction's share of the lock
-- table (max_locks_per_transaction, the server's own) by its ids and what its transaction holds beside them is refused
-- GZ005, its DETAIL the entries it would take, holding no advisory lock.
lockLines : LockStatement ev dp -> List Line
lockLines (MkLockStatement [] _ _ _) = []
lockLines (MkLockStatement (k :: ks) reserve a _) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  adviceLine a
    ++ line (kw KFor <~> local LocalLock <~> kw KIn <~> kw KSelect
=======
  advised a $
    line (kw KFor <~> local LocalLock <~> kw KIn <~> kw KSelect
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  advised a $
    line (kw KFor <~> local LocalLock <~> kw KIn <~> kw KSelect
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  advised a $
    line (kw KFor <~> local LocalLock <~> kw KIn <~> kw KSelect
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      <~> commaSep [ localDot LocalD LocalId, localDot LocalD LocalX
                   , kw KCount <+> parens (pu PStar) <~> kw KOver <~> parens neutral <~> kw KAs <~> local LocalN ]
      <~> kw KFrom <~> parens (kws [KSelect, KDistinct, KOn] <~> parens (localDot LocalK LocalId)
        <~> commaSep [localDot LocalK LocalId, localDot LocalK LocalX] <~> kw KFrom
        <~> parens (sepBy (sp <+> kws [KUnion, KAll] <+> sp) (map rankArm (k :: ks))) <~> kw KAs <~> local LocalK
        <~> kws [KOrder, KBy] <~> commaSep [localDot LocalK LocalId, localDot LocalK LocalX <~> kw KDesc])
      <~> kw KAs <~> local LocalD <~> kws [KOrder, KBy] <~> localDot LocalD LocalId <~> kw KLoop)
    ++ deeper (line (kw KIf <~> taking <~> op OpGt
         <~> castTo (kw KCurrentSetting <+> parens (plain (PlainSetting MaxLocksPerTransaction))) (TyBuiltin TInt4) <~> kw KThen))
    ++ deeper (deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlLockShareExceeded))
                                   , assign (kw KMessage) (plain (PlainMessage LockShareExceeded))
                                   , assign (kw KDetail) (castTo (parens taking) (TyBuiltin TText)) ])))
    ++ deeper endIf
    ++ deeper (line (kw KIf <~> localDot LocalLock LocalX <~> kw KThen
      <~> kw KPerform <~> catalogFn FnAdvisoryXactLock <+> parens (localDot LocalLock LocalId) <+> semi
      <~> kw KElse <~> kw KPerform <~> catalogFn FnAdvisoryXactLockShared <+> parens (localDot LocalLock LocalId) <+> semi
      <~> kws [KEnd, KIf] <+> semi))
    ++ line (kws [KEnd, KLoop] <+> semi)
  where
    -- the entries the call's transaction would take: its distinct ids and what it holds beside them
    taking : Sql
    taking = localDot LocalLock LocalN <~> op OpAdd <~> nat reserve

declLines : (SqlIdent, SqlType) -> List Line
declLines (v, t@(TyArray _)) = line (ident v <~> sqlType t <~> pu PAssign <~> plain PlainEmptyArray <+> semi)
declLines (v, t) = line (ident v <~> sqlType t <+> semi)

-- One read-back answered: its OUT arrays started empty (an OUT parameter starts NULL), then its rows, in the order its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- query delivers them, each column appended to its array.
backLines : (pr : Fin ar -> (Sql, SqlPrec)) -> BackOut ev ar -> List Line
backLines pr (MkBackOut q a cs) =
  concatMap (\(_, v, _) => line (ident v <~> pu PAssign <~> plain PlainEmptyArray <+> semi)) (forget cs)
    ++ adviceLine (adviceOf a)
    ++ line (kw KFor <~> local LocalR <~> kw KIn <~> selectWith pr q <~> kw KLoop)
    ++ deeper (concatMap (\(c, v, _) => line (ident v <~> pu PAssign <~> ident v <~> op OpConcat <~> local LocalR <+> pu PDot <+> ident c <+> semi)) (forget cs))
    ++ line (kws [KEnd, KLoop] <+> semi)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- query delivers them, each column appended to its array. Its query is opened as the cursor `__p`, which plans it, under
-- its advice alone; the rows are fetched after the advice is cleared, so the loop's own expressions (the fetch's
-- test, each append) are planned under none (a FOR loop would plan them under the query's).
backLines : (pr : Fin ar -> (Sql, SqlPrec)) -> BackOut ev ar -> List Line
backLines pr (MkBackOut q a cs) =
  concatMap (\(_, v, _) => line (ident v <~> pu PAssign <~> plain PlainEmptyArray <+> semi)) (forget cs)
    ++ advised (adviceOf a) (line (kw KOpen <~> local LocalP <~> kws [KNo, KScroll, KFor] <~> selectWith pr q <+> semi))
    ++ line (kw KLoop)
    ++ deeper (line (kw KFetch <~> local LocalP <~> kw KInto <~> local LocalR <+> semi)
         ++ line (kws [KExit, KWhen, KNot, KFound] <+> semi)
         ++ concatMap (\(c, v, _) => line (ident v <~> pu PAssign <~> ident v <~> op OpConcat <~> local LocalR <+> pu PDot <+> ident c <+> semi)) (forget cs))
    ++ line (kws [KEnd, KLoop] <+> semi)
    ++ line (kw KClose <~> local LocalP <+> semi)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The answer: a write's every read-back's arrays, then the commit mark, then RETURN of the OUT parameters' one row; a
-- load apply's query, returned as its table.
resultLines : (pr : Fin ar -> (Sql, SqlPrec)) -> PlResult ev ar -> List Line
resultLines pr (ReturnsOut bs) =
  concatMap (backLines pr) bs
    ++ line (ident markOut <~> pu PAssign <~> catalogFn FnPgCurrentXactId <+> parens neutral <+> semi)
    ++ line (kw KReturn <+> semi)
resultLines pr (ReturnsTable _ q a) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  adviceLine (adviceOf a) ++ line (kws [KReturn, KQuery] <~> selectWith pr q <+> semi) ++ line (kw KReturn <+> semi)

-- Whether a result reads a read-back's rows through the record variable `__r`.
=======
  advised (adviceOf a) (line (kws [KReturn, KQuery] <~> selectWith pr q <+> semi)) ++ line (kw KReturn <+> semi)

-- Whether a result reads a read-back's rows, by the cursor `__p` into the record variable `__r`.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  advised (adviceOf a) (line (kws [KReturn, KQuery] <~> selectWith pr q <+> semi)) ++ line (kw KReturn <+> semi)

-- Whether a result reads a read-back's rows, by the cursor `__p` into the record variable `__r`.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  advised (adviceOf a) (line (kws [KReturn, KQuery] <~> selectWith pr q <+> semi)) ++ line (kw KReturn <+> semi)

-- Whether a result reads a read-back's rows, by the cursor `__p` into the record variable `__r`.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readsBacks : PlResult ev ar -> Bool
readsBacks (ReturnsOut (_ :: _)) = True
readsBacks _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- One relation parameter's arrays checked: dimensions first (array_position refuses a multidimensional array with its
-- own error), then each array's cardinality against the first's and its NULLs.
guardLines : RowsGuard -> List Line
guardLines (MkRowsGuard (a ::: as)) = concatMap (arrayGuard a) (a :: as)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- One relation parameter's row array checked: one-dimensional first (array_position refuses a multidimensional array
-- with its own error), then no row NULL nor holding a NULL column (`NOT (__e IS NOT NULL)`: a row value IS NOT NULL
-- only where every column is).
guardLines : RowsGuard -> List Line
guardLines (MkRowsGuard x) =
  line (kw KIf <~> kw KCoalesce <+> parens (commaSep [kw KArrayNdims <+> parens (ident x), nat 1]) <~> op OpNeq <~> nat 1
      <~> kw KThen)
    ++ refuse ++ endIf
    ++ line (kw KIf <~> kw KExists
         <~> parens (kws [KSelect, KFrom] <~> kw KPgCatalog <+> pu PDot <+> kw KUnnest <+> parens (ident x) <~> kw KAs
               <~> local LocalE <~> kw KWhere <~> kw KNot <~> parens (local LocalE <~> kws [KIs, KNot, KNull]))
         <~> kw KThen)
    ++ refuse ++ endIf
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    refuse : List Line
    refuse =
      deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlInvalidParameterValue))
                          , assign (kw KMessage) (plain (PlainMessage ArraysNotOneRow)) ]))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    arrayGuard : SqlIdent -> SqlIdent -> List Line
    arrayGuard first x =
      line (kw KIf <~> kw KCoalesce <+> parens (commaSep [kw KArrayNdims <+> parens (ident x), nat 1]) <~> op OpNeq <~> nat 1
          <~> kw KThen)
        ++ refuse ++ endIf
        -- A NULL element is found by unnesting, never by array_position(x, NULL): that NULL takes the element type, and
        -- an array of a NOT NULL domain refuses it before comparing anything.
        ++ line (kw KIf <~> cardinality (ident x) <~> op OpNeq <~> cardinality (ident first) <~> op OpOr <~> kw KExists
             <~> parens (kws [KSelect, KFrom] <~> kw KPgCatalog <+> pu PDot <+> kw KUnnest <+> parens (ident x) <~> kw KAs
                   <~> local LocalE <+> parens (local LocalV) <~> kw KWhere <~> localDot LocalE LocalV <~> kws [KIs, KNull])
             <~> kw KThen)
        ++ refuse ++ endIf

-- A pattern guard's sources, each refused 23514 under its constraint where it restates its options or ARE refuses it.
eachSource : PatternGuard -> Bool
eachSource g = case g.shape of { EachSource => True; OneSource => False }
=======
-- A pattern guard's sources, each refused 23514 under its constraint where it restates its options or ARE refuses it.
eachSource : PatternGuard -> Bool
eachSource g = case g.shape of { EachSource _ => True; OneSource => False }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- A pattern guard's sources, each refused 23514 under its constraint where it restates its options or ARE refuses it.
eachSource : PatternGuard -> Bool
eachSource g = case g.shape of { EachSource _ => True; OneSource => False }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A mode's ARE embedded options, as Scalar.Sql's matches sets them before the pattern.
modeText : MatchMode -> PgText
modeText (MkMatchMode False False) = pgText "(?cp)"
modeText (MkMatchMode False True) = pgText "(?cs)"
modeText (MkMatchMode True False) = pgText "(?ip)"
modeText (MkMatchMode True True) = pgText "(?is)"

patternCheck : MatchMode -> PgText -> Sql -> List Line
patternCheck m c x =
  let refuse = deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlCheckViolation))
                                   , assign (kw KConstraint) (esc (EscText c)), assign (kw KMessage) (esc (EscText c)) ])) in
  line (kw KIf <~> catalogFn FnStartsWith <+> parens (commaSep [x, esc (EscText (pgText "***"))]) <~> op OpOr
       <~> catalogFn FnStartsWith <+> parens (commaSep [x, esc (EscText (pgText "(?"))]) <~> kw KThen)
    ++ refuse ++ endIf
    ++ line (kw KBegin)
    ++ deeper (line (kw KPerform <~> esc (EscText (pgText "")) <~> op OpRegexMatch
         <~> parens (esc (EscText (modeText m)) <~> op OpConcat <~> x) <+> semi))
    ++ line (kws [KException, KWhen] <~> STok (TCondition SqlInvalidRegularExpression) <~> kw KThen)
    ++ refuse
    ++ line (kw KEnd <+> semi)

patternLines : PatternGuard -> List Line
patternLines (MkPatternGuard v OneSource m c) = patternCheck m c (ident v)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
patternLines (MkPatternGuard v EachSource m c) =
  line (kw KForeach <~> local LocalX <~> kws [KIn, KArray] <~> ident v <~> kw KLoop)
=======
patternLines (MkPatternGuard v (EachSource col) m c) =
  line (kw KFor <~> local LocalX <~> kw KIn <~> kw KSelect <~> local LocalE <+> pu PDot <+> ident col <~> kw KFrom <~> kw KPgCatalog
        <+> pu PDot <+> kw KUnnest <+> parens (ident v) <~> kw KAs <~> local LocalE <~> kw KLoop)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
patternLines (MkPatternGuard v (EachSource col) m c) =
  line (kw KFor <~> local LocalX <~> kw KIn <~> kw KSelect <~> local LocalE <+> pu PDot <+> ident col <~> kw KFrom <~> kw KPgCatalog
        <+> pu PDot <+> kw KUnnest <+> parens (ident v) <~> kw KAs <~> local LocalE <~> kw KLoop)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ++ deeper (patternCheck m c (local LocalX))
    ++ line (kws [KEnd, KLoop] <+> semi)

-- Each gate: unless it holds, the call is refused GZ004 (gate_refused), before any statement and the lock. A gate is
-- NOT NULL (its claims' accessors raise on a claim missing), so NOT of it is never NULL.
gateLines : (pr : Fin ar -> (Sql, SqlPrec)) -> List (SqlExpr ar NotNull) -> List Line
gateLines pr = concatMap one
  where
    one : SqlExpr ar NotNull -> List Line
    one g =
      line (kw KIf <~> kw KNot <~> parens (exprSql pr g) <~> kw KThen)
        ++ deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlGateRefused))
                               , assign (kw KMessage) (plain (PlainMessage GateNotMet)) ]))
        ++ endIf

-- A body parameter as its statements read it: the function's own parameter `$j`, or a split read's local by its name.
bodyParam : Vect ar (BodyParam args) -> Fin ar -> (Sql, SqlPrec)
bodyParam bs k = case index k bs of
  FromArg j => (dollar j, PAtom)
  FromLocal _ => (paramVar k, PAtom)

-- Each split read's local, declared as its array type's empty array.
localDecls : Vect ar (BodyParam args) -> List Line
localDecls = go id
  where
    go : (Fin n -> Fin ar) -> Vect n (BodyParam args) -> List Line
    go _ [] = []
    go at (FromLocal t :: bs) = line (paramVar (at FZ) <~> sqlType t <~> pu PAssign <~> plain PlainEmptyArray <+> semi) ++ go (at . FS) bs
    go at (FromArg _ :: bs) = go (at . FS) bs

||| A PL/pgSQL body, `DECLARE … BEGIN … END`: the claims entry and the READ COMMITTED guard (SQLSTATE 25Z01) first,
||| then the program's gates (GZ004), then the split reads' fills it runs before the lock statement, the lock statement, the statements, each under its own advice, the set-wise checks, and the result.
export
fnBodySql : Vect ar (BodyParam args) -> FnBody ev dp ar -> Sql
fnBodySql binds (MkFnBody ds gates gs pgs rs lk ss cs res) =
  kw KDeclare <+> nl
    <+> block (line (local LocalKeys <~> sqlType (TyArray (TyBuiltin TText)) <~> pu PAssign <~> plain PlainEmptyArray <+> semi)
      ++ line (local LocalLock <~> kw KRecord <+> semi) ++ line (local LocalDiscard <~> kw KBigint <+> semi)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      ++ (if readsBacks res then line (local LocalR <~> kw KRecord <+> semi) else [])
=======
      ++ (if readsBacks res then line (local LocalR <~> kw KRecord <+> semi) ++ line (local LocalP <~> pgCatalog KRefcursor <+> semi) else [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      ++ (if readsBacks res then line (local LocalR <~> kw KRecord <+> semi) ++ line (local LocalP <~> pgCatalog KRefcursor <+> semi) else [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      ++ (if readsBacks res then line (local LocalR <~> kw KRecord <+> semi) ++ line (local LocalP <~> pgCatalog KRefcursor <+> semi) else [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ++ (if anyStmt isNative ss then line (local LocalConstraint <~> builtin TText <+> semi) else [])
      ++ (if any eachSource pgs then line (local LocalX <~> builtin TText <+> semi) else [])
      ++ (if anyStmt isKeyed ss then line (local LocalTwice <~> sqlType (TyArray (TyBuiltin TText)) <~> pu PAssign <~> plain PlainEmptyArray <+> semi) else [])
      ++ concatMap declLines ds ++ localDecls binds)
    <+> kw KBegin <+> nl
    <+> block (line (kw KPerform <~> kw KSetConfig
          <+> parens (commaSep [ plain (PlainSetting ClaimsWrite), kw KCurrentSetting <+> parens (plain (PlainSetting ClaimsRead))
                               , kw KTrue ]) <+> semi)
      ++ line (kw KIf <~> kw KCurrentSetting <+> parens (plain (PlainSetting TransactionIsolation)) <~> op OpNeq
           <~> plain PlainReadCommitted <~> kw KThen)
      ++ deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlReadCommittedRequired))
                             , assign (kw KMessage) (plain (PlainMessage WritesReadCommitted)) ]))
      ++ endIf
      ++ gateLines pr gates
      ++ concatMap guardLines gs
      ++ concatMap patternLines pgs
      ++ concatMap (fillLines pr) rs
      ++ lockLines lk
      ++ stmtsLines pr ss
      ++ concatMap (fnCheckLines pr) cs
      ++ resultLines pr res)
    <+> kw KEnd
  where
    -- each `$k` as `binds` says it is
    pr : Fin ar -> (Sql, SqlPrec)
    pr = bodyParam binds

export
printFnBody : Vect ar (BodyParam args) -> FnBody ev dp ar -> String
printFnBody binds b = render (fnBodySql binds b)

raiseLines : InternalRaise -> List Line
raiseLines r =
  deeper (line (raise [ assign (kw KErrcode) (esc (EscState (raiseSqlstate r)))
                      , assign (kw KConstraint) (esc (EscIdent (spell (Fixed (raiseConstraint r)))))
                      , assign (kw KMessage) (esc (EscRaiseMessage r)) ]))

unlessLines : InternalRaise -> SelectStmt 0 -> List Line
unlessLines r q = line (kws [KIf, KNot, KExists] <~> parens (selectSql q) <~> kw KThen) ++ raiseLines r ++ endIf

||| A refusing internals function's PL/pgSQL body, `BEGIN … END`: its statements, each raise `RAISE EXCEPTION USING
||| ERRCODE, CONSTRAINT, MESSAGE` of its InternalRaise, then `RETURN true;`.
export
refusingSql : InternalRaise -> Refusing -> Sql
refusingSql r how = kw KBegin <+> nl <+> block (body how ++ line (kws [KReturn, KTrue] <+> semi)) <+> kw KEnd
  where
    body : Refusing -> List Line
    body (Fenced q) = unlessLines r q
    body (WriteFenced w q) = line (insertWith bare w <+> semi) ++ unlessLines r q
    body (Moved u) = line (updateWith bare u <+> semi) ++ line (kws [KIf, KNot, KFound, KThen]) ++ raiseLines r ++ endIf

export
printRefusing : InternalRaise -> Refusing -> String
printRefusing r how = render (refusingSql r how)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A stored relation's maintenance body (Ddl.Function's MaintainSource), `BEGIN … EXCEPTION … END`: each statement run
||| for its effect under its own advice, its parameters the function's own (`$1` …); any error it raises is raised again
||| under its own SQLSTATE (a serialization failure stays one, so its caller retries) with a fixed message, so no error
||| of it carries a row its caller could not read.
export
maintainSql : List1 (SqlBody p, Advice) -> Sql
maintainSql stmts =
  kw KDeclare <+> nl
    <+> block (line (local LocalDiscard <~> kw KBigint <+> semi))
    <+> kw KBegin <+> nl
    <+> block (concatMap (\(b, a) => adviceLine a ++ runLines bare b NoCapture) (forget stmts))
    <+> kws [KException, KWhen, KOthers, KThen] <+> nl
    <+> block (line (raise [ assign (kw KErrcode) (kw KSqlstateVar), assign (kw KMessage) (plain (PlainMessage MaintenanceFailed)) ]))
    <+> kw KEnd
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A stored relation's maintenance body (Ddl.Function's MaintainSource), `DECLARE … BEGIN … EXCEPTION … END`: each
||| statement run under its own advice, keeping what its capture keeps (a kernel's RETURNING appended to the captured
||| rows' arrays), then each row hook performed over its arrays. The arrays are declared bare and set empty right after
||| the first statement, the reached keys' locks, which runs under no advice: an initializer in DECLARE would be planned
||| under the advice of the statement calling the function, whose items it cannot match; its parameters the function's own
||| (`$1` …), then its arrays by name; any error it raises is raised again under its own SQLSTATE (a serialization failure
||| stays one, so its caller retries) with a fixed message, so no error of it carries a row its caller could not read.
export
maintainSql : MaintainBody -> Sql
maintainSql (MkMaintainBody own arrays stmts hooks) =
  kw KDeclare <+> nl
    <+> block (line (local LocalDiscard <~> kw KBigint <+> semi)
      ++ concatMap (\(v, t) => line (ident v <~> sqlType t <+> semi)) arrays)
    <+> kw KBegin <+> nl
    <+> block (run (head stmts)
      ++ concatMap (\(v, _) => line (ident v <~> pu PAssign <~> plain PlainEmptyArray <+> semi)) arrays
      ++ concatMap run (tail stmts)
      ++ concatMap (\(f, vs) => line (kw KPerform <~> qual f <+> parens (commaSep (map ident (forget vs))) <+> semi)) hooks)
    <+> kws [KException, KWhen, KOthers, KThen] <+> nl
    <+> block (line (raise [ assign (kw KErrcode) (kw KSqlstateVar), assign (kw KMessage) (plain (PlainMessage MaintenanceFailed)) ]))
    <+> kw KEnd
  where
    -- a statement's parameter: the function's own `$k`, or a local array by its name
    param : Fin (own + length arrays) -> (Sql, SqlPrec)
    param i = case splitSum {m = own} i of
      Left f => bare f
      Right j => (ident (fst (index' arrays j)), PAtom)
    run : (SqlBody (own + length arrays), Advice, Capture) -> List Line
    run (b, a, c) = runLines param a b c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A law's judge's body (Ddl.Function's JudgeSource), `DECLARE … BEGIN … END`: its violation query under its plan's
||| advice, binding the judge's own parameters (`$1` …), its violating keys' texts gathered as a write's check gathers them
||| and answered (none: `{}`). No subtransaction: a law's terms are total, so its query raises nothing of a row.
export
judgeSql : SelectStmt p -> Advice -> List1 SqlIdent -> Sql
judgeSql v a ks =
  kw KDeclare <+> nl
    <+> block (line (local LocalKeys <~> sqlType (TyArray (TyBuiltin TText)) <+> semi))
    <+> kw KBegin <+> nl
    <+> block (keysInto bare ks v a ++ line (kw KReturn <~> local LocalKeys <+> semi))
    <+> kw KEnd

||| An MCP endpoint's SQL tool's body (Ddl.Function's CursorSource), `DECLARE … BEGIN … END`, its one variable its answer's
||| budget in characters. It makes its transaction READ ONLY first (no later statement can take that back: PostgreSQL
||| refuses read-write mode after the first query), then opens each statement of its one parameter (`p_0`, a text[]) as
||| a NO SCROLL cursor (OPEN … FOR EXECUTE: PostgreSQL opens a cursor only for one statement that returns rows, so it
||| refuses transaction control, SET, RESET, COPY, DO, LOCK and a text of several statements itself, 42P11, and the
||| function being STABLE refuses every non-read-only command, 0A000), and answers one row per statement: its ordinal
||| (`x_0`), its columns' names (`x_1`, a text[], from its first row), its rows that fit what is left of the budget, each
||| the JSON array of its cells' texts (`x_2`, a json array), and how many rows it left out (`x_3`, the rest counted by
||| MOVE, never rendered). A row that does not fit ends the showing for this statement and every later one.
export
cursorSql : (budget : Integer) -> Sql
cursorSql budget =
  kw KDeclare <+> nl
    <+> block (line (local LocalC <~> pgCatalog KRefcursor <+> semi)
      ++ line (local LocalR <~> kw KRecord <+> semi)
      ++ line (local LocalT <~> builtin TText <+> semi)
      ++ line (local LocalX <~> builtin TText <+> semi)
      ++ line (local LocalK <~> sqlType (TyArray (TyBuiltin TText)) <+> semi)
      ++ line (local LocalV <~> sqlType (TyArray (TyBuiltin TJson)) <+> semi)
      ++ line (local LocalL <~> builtin TInt8 <~> pu PAssign <~> STok (TInteger budget) <+> semi)
      ++ line (local LocalN <~> builtin TInt8 <+> semi)
      ++ line (local LocalD <~> kw KBoolean <~> pu PAssign <~> kw KFalse <+> semi))
    <+> kw KBegin <+> nl
    <+> block (line (kw KPerform <~> kw KPgCatalog <+> pu PDot <+> kw KSetConfig
          <+> parens (commaSep [plain (PlainSetting TransactionReadOnly), plain PlainOn, kw KTrue]) <+> semi)
      ++ line (assign (out 0) (nat 0) <+> semi)
      ++ line (kw KForeach <~> local LocalX <~> kws [KIn, KArray] <~> ident (spell (ParamName 0)) <~> kw KLoop)
      ++ deeper (line (assign (out 1) (plain PlainEmptyArray) <+> semi)
        ++ line (assign (local LocalV) (plain PlainEmptyArray) <+> semi)
        ++ line (assign (out 3) (nat 0) <+> semi)
        ++ line (kw KOpen <~> local LocalC <~> kws [KNo, KScroll, KFor, KExecute] <~> local LocalX <+> semi)
        ++ line (kw KLoop)
        ++ deeper (line (kws [KExit, KWhen] <~> local LocalD <+> semi)
          ++ line (kw KFetch <~> local LocalC <~> kw KInto <~> local LocalR <+> semi)
          ++ line (kws [KExit, KWhen, KNot, KFound] <+> semi)
          ++ line (kw KSelect <~> commaSep [cells LocalA, pgCatalog KArrayToJson <+> parens (cellsOf LocalP) <+> pu PDoubleColon <+> builtin TText]
               <~> kw KInto <~> commaSep [local LocalK, local LocalT]
               <~> kw KFrom <~> pgCatalog KJsonEachText <+> parens (pgCatalog KRowToJson <+> parens (local LocalR))
               <~> kws [KWith, KOrdinality, KAs] <~> local LocalE <+> parens (commaSep [local LocalA, local LocalP, local LocalId]) <+> semi)
          ++ line (assign (out 1) (local LocalK) <+> semi)
          ++ line (kw KIf <~> charLength <~> op OpGt <~> local LocalL <~> kw KThen)
          ++ deeper (line (assign (local LocalD) (kw KTrue) <+> semi) ++ line (assign (out 3) (nat 1) <+> semi))
          ++ line (kw KElse)
          ++ deeper (line (assign (local LocalV) (pgCatalog KArrayAppend <+> parens (commaSep [local LocalV, local LocalT <+> pu PDoubleColon <+> builtin TJson])) <+> semi)
            ++ line (assign (local LocalL) (local LocalL <~> op OpSub <~> charLength) <+> semi))
          ++ endIf)
        ++ line (kws [KEnd, KLoop] <+> semi)
        ++ line (kws [KMove, KForward, KAll, KIn] <~> local LocalC <+> semi)
        ++ line (kws [KGet, KDiagnostics] <~> local LocalN <~> pu PAssign <~> kw KRowCount <+> semi)
        ++ line (assign (out 3) (out 3 <~> op OpAdd <~> local LocalN) <+> semi)
        ++ line (kw KClose <~> local LocalC <+> semi)
        ++ line (assign (out 2) (pgCatalog KArrayToJson <+> parens (local LocalV)) <+> semi)
        ++ line (kws [KReturn, KNext] <+> semi)
        ++ line (assign (out 0) (out 0 <~> op OpAdd <~> nat 1) <+> semi))
      ++ line (kws [KEnd, KLoop] <+> semi))
    <+> kw KEnd
  where
    out : Bits32 -> Sql
    out n = ident (spell (Variable n))
    charLength : Sql
    charLength = kw KPgCatalog <+> pu PDot <+> catalogFn FnCharLength <+> parens (local LocalT)
    -- The column `c` of the row's cells, in order, as a text[] (empty for a row of no column).
    cellsOf : FixedObj -> Sql
    cellsOf c = kw KCoalesce <+> parens (commaSep
      [ kw KPgCatalog <+> pu PDot <+> STok (TAgg AggArray) <+> parens (localDot LocalE c <~> kws [KOrder, KBy] <~> localDot LocalE LocalId)
      , plain PlainEmptyArray ])
    cells : FixedObj -> Sql
    cells = cellsOf
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- A rank index's bodies (Sql.Rank; Ddl.Function's RankSource)

||| A rank index's function body, PL/pgSQL: its parameters `p_0` … (the scope's columns, then the order's or, for a
||| Select, the position from 0), its locals `x_0` … (the top level, the level walked, a count, the count a split moves,
||| two flags, then the fence, the next fence and a split's median, each a local of every order column), the node table
||| read as `g_0` and the table as `g_1`. Every read of a level is one range of the node table's key (its scope, its
||| level, then a fence row comparison), never a disjunction an index cannot bound.
export
rankSql : RankShape -> RankFn -> Sql
rankSql sh f =
  kw KDeclare <+> nl <+> block decls <+> kw KBegin <+> nl <+> block (body f) <+> kw KEnd
  where
    scopeN : Nat
    scopeN = length sh.scope
    orderCols : List RankColumn
    orderCols = forget sh.order
    orderN : Nat
    orderN = length orderCols
    var : Nat -> Sql
    var k = ident (spell (Variable (cast k)))
    param : Nat -> Sql
    param k = ident (spell (ParamName (cast k)))
    nodeA, tableA : Sql
    nodeA = ident (spell (Alias 0))
    tableA = ident (spell (Alias 1))
    col : Sql -> SqlIdent -> Sql
    col a c = a <+> pu PDot <+> ident c
    level, count : Sql
    level = local RankLevel
    count = local RankCount
    -- the fence's locals, the next fence's, a split's median's
    loVars, nxVars, mdVars : List Sql
    -- each a record (x_6, x_7, x_8) read by its order columns' names: a local of a column's own type would be a domain's,
    -- which PL/pgSQL initializes NULL and a NOT NULL domain refuses
    loRec, nxRec, mdRec : Sql
    loRec = var 6
    nxRec = var 7
    mdRec = var 8
    fieldsOf : Sql -> List Sql
    fieldsOf rc = map (\c => rc <+> pu PDot <+> ident c.name) orderCols
    loVars = fieldsOf loRec
    nxVars = fieldsOf nxRec
    mdVars = fieldsOf mdRec
    keyParams : List Sql
    keyParams = map (\j => param (scopeN + j)) (placesBelow orderN)
    scopeParams : List Sql
    scopeParams = map param (placesBelow scopeN)
    rowOf : List Sql -> Sql
    rowOf [x] = x
    rowOf xs = kw KRow <+> parens (commaSep xs)
    orderOf : Sql -> List Sql
    orderOf a = map (\c => col a c.name) orderCols
    scopeOf : Sql -> List Sql
    scopeOf a = map (\c => col a c.name) sh.scope
    cmp : Sql -> BinOp -> List Sql -> Sql
    cmp a o vs = rowOf (orderOf a) <~> op o <~> rowOf vs
    -- the scope's equalities over `a`
    scopeEq : Sql -> List Sql
    scopeEq a = zipWith (\c, p => col a c.name <~> op OpEq <~> p) sh.scope scopeParams
    -- a scope of no column over a whole table states no condition but its own: `WHERE true`
    whereAll : List Sql -> Sql
    whereAll [] = kw KWhere <~> kw KTrue
    whereAll cs = kw KWhere <~> sepBy (sp <+> kw KAnd <+> sp) cs
    -- a level's nodes: the node table, its scope and level
    atLevel : Sql -> List Sql
    atLevel l = scopeEq nodeA ++ [col nodeA (spell (Fixed RankLevel)) <~> op OpEq <~> l]
    fromNodes : Sql
    fromNodes = kw KFrom <~> qual sh.nodes <~> nodeA
    orderBy : Sql -> SortDir -> Sql
    orderBy a d = kws [KOrder, KBy] <~> commaSep (map (\x => x <~> dir d) (orderOf a))
    limit1 : Sql
    limit1 = kw KLimit <~> nat 1
    int2, int8, bool : Sql
    int2 = builtin TInt2
    int8 = builtin TInt8
    bool = kw KBoolean
    decls : List Line
    decls =
      line (var 0 <~> int2 <+> semi) ++ line (var 1 <~> int2 <+> semi) ++ line (var 2 <~> int8 <+> semi)
        ++ line (var 3 <~> int8 <+> semi) ++ line (var 4 <~> bool <+> semi) ++ line (var 5 <~> bool <+> semi)
        ++ line (local LocalR <~> kw KRecord <+> semi)
        ++ line (loRec <~> kw KRecord <+> semi) ++ line (nxRec <~> kw KRecord <+> semi) ++ line (mdRec <~> kw KRecord <+> semi)
    -- the top level of the scope into x_0; FOUND says whether the scope has one
    topLevel : List Line
    topLevel = line (kw KSelect <~> col nodeA (spell (Fixed RankLevel)) <~> kw KInto <~> var 0 <~> fromNodes
                     <~> whereAll (scopeEq nodeA) <~> kws [KOrder, KBy] <~> col nodeA (spell (Fixed RankLevel)) <~> kw KDesc <~> limit1 <+> semi)
    -- the node of level `l` holding the key: the greatest fence at or below it, into the fence's locals (and its count
    -- into x_2), locked where `lock`
    nodeHolding : Sql -> Bool -> List Line
    nodeHolding l lock =
      line (kw KSelect <~> commaSep (orderOf nodeA ++ [col nodeA (spell (Fixed RankCount))]) <~> kw KInto
            <~> loRec <~> fromNodes <~> whereAll (atLevel l ++ [cmp nodeA OpLte keyParams])
            <~> orderBy nodeA SortDesc <~> limit1 <+> (if lock then sp <+> kws [KFor, KUpdate] else neutral) <+> semi)
        ++ line (var 2 <~> pu PAssign <~> loRec <+> pu PDot <+> count <+> semi)
    -- the node at level `l` whose fence is the fence's locals
    theNode : Sql -> List Sql
    theNode l = atLevel l ++ [cmp nodeA OpEq loVars]
    addCount : Sql -> Sql -> List Line
    addCount l by = line (kw KUpdate <~> qual sh.nodes <~> nodeA <~> kw KSet <~> assign count (col nodeA (spell (Fixed RankCount)) <~> op OpAdd <~> by)
                          <~> whereAll (theNode l) <+> semi)
    insertNode : Sql -> List Sql -> Sql -> List Line
    insertNode l fence c =
      line (kws [KInsert, KInto] <~> qual sh.nodes <~> parens (commaSep (map (\x => ident x.name) sh.scope ++ [level] ++ map (\x => ident x.name) orderCols ++ [count]))
            <~> kw KValues <~> parens (commaSep (scopeParams ++ [l] ++ fence ++ [c])) <+> semi)
    -- within the node's range at level `l`: from its fence, before the next fence where x_4 says one follows
    within : Sql -> List Sql -> (List Sql -> Sql) -> List Line
    within a extra stmt =
      line (kw KIf <~> var 4 <~> kw KThen) ++ deeper (line (stmt (extra ++ [cmp a OpGte loVars, cmp a OpLt nxVars])))
        ++ line (kw KElse) ++ deeper (line (stmt (extra ++ [cmp a OpGte loVars]))) ++ endIf
    -- the fence after the fence's locals at level `l`, into the next fence's; x_4 whether there is one
    nextFence : Sql -> List Line
    nextFence l =
      line (kw KSelect <~> commaSep (orderOf nodeA) <~> kw KInto <~> nxRec <~> fromNodes
            <~> whereAll (atLevel l ++ [cmp nodeA OpGt loVars]) <~> orderBy nodeA SortAsc <~> limit1 <+> semi)
        ++ line (var 4 <~> pu PAssign <~> kw KFound <+> semi)
    below : Sql
    below = var 1 <~> op OpSub <~> nat 1
    half : Sql
    half = var 2 <~> op OpDiv <~> nat 2
    -- the splits the key's insert asks, level 0 up: a leaf past `leaf` rows splits at its median row, a node past `fan`
    -- children at its median child; a top level past `fan` nodes gets a level of one node over it
    splits : List Line
    splits =
      line (var 1 <~> pu PAssign <~> nat 0 <+> semi)
        ++ line (kw KLoop)
        ++ deeper (nodeHolding (var 1) False ++ nextFence (var 1)
          ++ line (kw KIf <~> var 1 <~> op OpEq <~> nat 0 <~> kw KThen)
          ++ deeper (line (kws [KExit, KWhen] <~> var 2 <~> op OpLte <~> nat sh.caps.leaf <+> semi)
            ++ line (kw KSelect <~> commaSep (orderOf tableA) <~> kw KInto <~> mdRec <~> kw KFrom <~> qual sh.table <~> tableA
                     <~> whereAll (scopeEq tableA ++ [cmp tableA OpGte loVars]) <~> orderBy tableA SortAsc <~> kw KOffset <~> half <~> limit1 <+> semi)
            ++ line (var 3 <~> pu PAssign <~> var 2 <~> op OpSub <~> half <+> semi))
          ++ line (kw KElse)
          ++ deeper (within nodeA (atLevel below) (\cs => kw KSelect <~> kw KCount <+> parens (pu PStar) <~> kw KInto <~> var 2 <~> fromNodes <~> whereAll cs <+> semi)
            ++ line (kws [KExit, KWhen] <~> var 2 <~> op OpLte <~> nat sh.caps.fan <+> semi)
            ++ line (kw KSelect <~> commaSep (orderOf nodeA) <~> kw KInto <~> mdRec <~> fromNodes
                     <~> whereAll (atLevel below ++ [cmp nodeA OpGte loVars]) <~> orderBy nodeA SortAsc <~> kw KOffset <~> half <~> limit1 <+> semi)
            ++ line (kw KIf <~> var 4 <~> kw KThen)
            ++ deeper (line (moved [cmp nodeA OpGte mdVars, cmp nodeA OpLt nxVars]))
            ++ line (kw KElse) ++ deeper (line (moved [cmp nodeA OpGte mdVars])) ++ endIf)
          ++ endIf
          ++ addCount (var 1) (pu PMinus <+> var 3)
          ++ insertNode (var 1) mdVars (var 3)
          ++ line (kw KIf <~> var 1 <~> op OpEq <~> var 0 <~> kw KThen)
          ++ deeper (line (kw KSelect <~> kw KCount <+> parens (pu PStar) <~> kw KInto <~> var 2 <~> fromNodes <~> whereAll (atLevel (var 1)) <+> semi)
            ++ line (kws [KExit, KWhen] <~> var 2 <~> op OpLte <~> nat sh.caps.fan <+> semi)
            ++ line (kws [KInsert, KInto] <~> qual sh.nodes <~> parens (commaSep (map (\x => ident x.name) sh.scope ++ [level] ++ map (\x => ident x.name) orderCols ++ [count]))
                     <~> kw KSelect <~> commaSep (scopeOf nodeA ++ [var 1 <~> op OpAdd <~> nat 1] ++ orderOf nodeA
                                                  ++ [parens (kw KSelect <~> castTo (STok (TAgg AggSum) <+> parens (col (ident (spell (Alias 2))) (spell (Fixed RankCount)))) (TyBuiltin TInt8)
                                                              <~> kw KFrom <~> qual sh.nodes <~> ident (spell (Alias 2))
                                                              <~> whereAll (zipWith (\c, p => col (ident (spell (Alias 2))) c.name <~> op OpEq <~> p) sh.scope scopeParams
                                                                            ++ [col (ident (spell (Alias 2))) (spell (Fixed RankLevel)) <~> op OpEq <~> var 1]))])
                     <~> fromNodes <~> whereAll (atLevel (var 1)) <~> orderBy nodeA SortAsc <~> limit1 <+> semi)
            ++ line (var 0 <~> pu PAssign <~> var 0 <~> op OpAdd <~> nat 1 <+> semi))
          ++ endIf
          ++ line (var 1 <~> pu PAssign <~> var 1 <~> op OpAdd <~> nat 1 <+> semi))
        ++ line (kws [KEnd, KLoop] <+> semi)
      where
        moved : List Sql -> Sql
        moved cs = kw KSelect <~> castTo (kw KCoalesce <+> parens (STok (TAgg AggSum) <+> parens (col nodeA (spell (Fixed RankCount))) <+> pu PComma <~> nat 0)) (TyBuiltin TInt8)
                   <~> kw KInto <~> var 3 <~> fromNodes <~> whereAll (atLevel below ++ cs) <+> semi
    -- top down from x_0: each level's node holding the key, locked, then `each`
    walkDown : List Line -> List Line
    walkDown each =
      line (var 1 <~> pu PAssign <~> var 0 <+> semi)
        ++ line (kw KLoop)
        ++ deeper (nodeHolding (var 1) True ++ each
          ++ line (kws [KExit, KWhen] <~> var 1 <~> op OpEq <~> nat 0 <+> semi)
          ++ line (var 1 <~> pu PAssign <~> below <+> semi))
        ++ line (kws [KEnd, KLoop] <+> semi)
    insertBody : List Line
    insertBody =
      topLevel
        ++ line (kws [KIf, KNot, KFound, KThen])
        ++ deeper (insertNode (nat 0) keyParams (nat 1) ++ line (kw KReturn <+> semi))
        ++ endIf
        -- a key below every fence: the leftmost node of every level (one fence, the same at each) takes it, locked top down
        ++ line (kw KSelect <~> commaSep (orderOf nodeA) <~> kw KInto <~> loRec <~> fromNodes
                 <~> whereAll (atLevel (var 0)) <~> orderBy nodeA SortAsc <~> limit1 <+> semi)
        ++ line (kw KIf <~> cmp' keyParams OpLt loVars <~> kw KThen)
        ++ deeper (line (kw KPerform <~> kw KFrom <~> qual sh.nodes <~> nodeA <~> whereAll (scopeEq nodeA ++ [cmp nodeA OpEq loVars])
                         <~> kws [KOrder, KBy] <~> col nodeA (spell (Fixed RankLevel)) <~> kw KDesc <~> kws [KFor, KUpdate] <+> semi)
          ++ line (kw KUpdate <~> qual sh.nodes <~> nodeA <~> kw KSet <~> commaSep (zipWith (\c, p => assign (ident c.name) p) orderCols keyParams)
                   <~> whereAll (scopeEq nodeA ++ [cmp nodeA OpEq loVars]) <+> semi))
        ++ endIf
        ++ walkDown (addCount (var 1) (nat 1))
        ++ splits
      where
        cmp' : List Sql -> BinOp -> List Sql -> Sql
        cmp' a o b = rowOf a <~> op o <~> rowOf b
    -- a removed row: each level's node holding it loses it; a node left empty goes with every node below it in its range
    -- unless it is its level's leftmost or its fence is its parent's
    deleteBody : List Line
    deleteBody =
      topLevel
        ++ walkDown (
             line (kw KIf <~> var 2 <~> op OpEq <~> nat 1
                   <~> kw KAnd <~> kw KExists <~> parens (kw KSelect <~> fromNodes <~> whereAll (atLevel (var 1) ++ [cmp nodeA OpLt loVars]))
                   <~> kw KAnd <~> kw KNot <~> kw KExists <~> parens (kw KSelect <~> fromNodes <~> whereAll (atLevel (var 1 <~> op OpAdd <~> nat 1) ++ [cmp nodeA OpEq loVars]))
                   <~> kw KThen)
             ++ deeper (nextFence (var 1)
               ++ line (kw KLoop)
               ++ deeper (within nodeA (atLevel (var 1)) (\cs => kw KDelete <~> kw KFrom <~> qual sh.nodes <~> nodeA <~> whereAll cs <+> semi)
                 ++ line (kws [KExit, KWhen] <~> var 1 <~> op OpEq <~> nat 0 <+> semi)
                 ++ line (var 1 <~> pu PAssign <~> below <+> semi))
               ++ line (kws [KEnd, KLoop] <+> semi)
               ++ line (kw KReturn <+> semi))
             ++ endIf
             ++ addCount (var 1) (pu PMinus <+> nat 1))
    -- the row at a position: each level's nodes in the picked node's range in order, the one the position falls in
    -- (the remainder in x_2, x_4 whether a node was picked, x_5 whether the range has an end), then the leaf's row at
    -- the remainder; a descending position counts from the scope's last row
    selectBody : SortDir -> List Line
    selectBody d =
      topLevel
        ++ line (kws [KIf, KNot, KFound, KThen]) ++ deeper (line (kw KReturn <+> semi)) ++ endIf
        ++ start d
        ++ line (kw KIf <~> var 2 <~> op OpLt <~> nat 0 <~> kw KThen) ++ deeper (line (kw KReturn <+> semi)) ++ endIf
        ++ line (var 5 <~> pu PAssign <~> kw KFalse <+> semi)
        ++ line (kw KSelect <~> commaSep (orderOf nodeA) <~> kw KInto <~> loRec <~> fromNodes
                 <~> whereAll (atLevel (var 0)) <~> orderBy nodeA SortAsc <~> limit1 <+> semi)
        ++ line (var 1 <~> pu PAssign <~> var 0 <+> semi)
        ++ line (kw KLoop)
        ++ deeper (line (var 4 <~> pu PAssign <~> kw KFalse <+> semi)
          ++ line (kw KIf <~> var 5 <~> kw KThen)
          ++ deeper (pick [cmp nodeA OpGte loVars, cmp nodeA OpLt nxVars])
          ++ line (kw KElse) ++ deeper (pick [cmp nodeA OpGte loVars]) ++ endIf
          ++ line (kws [KIf, KNot] <~> var 4 <~> kw KThen) ++ deeper (line (kw KReturn <+> semi)) ++ endIf
          ++ line (kws [KExit, KWhen] <~> var 1 <~> op OpEq <~> nat 0 <+> semi)
          ++ line (var 1 <~> pu PAssign <~> below <+> semi))
        ++ line (kws [KEnd, KLoop] <+> semi)
        ++ line (kws [KReturn, KQuery] <~> kw KSelect <~> commaSep (orderOf tableA) <~> kw KFrom <~> qual sh.table <~> tableA
                 <~> whereAll (scopeEq tableA ++ [cmp tableA OpGte loVars]) <~> orderBy tableA SortAsc <~> kw KOffset <~> var 2 <~> limit1 <+> semi)
      where
        r : Sql
        r = local LocalR
        start : SortDir -> List Line
        start SortAsc = line (var 2 <~> pu PAssign <~> param scopeN <+> semi)
        start SortDesc =
          line (kw KSelect <~> castTo (STok (TAgg AggSum) <+> parens (col nodeA (spell (Fixed RankCount)))) (TyBuiltin TInt8) <~> kw KInto <~> var 2
                <~> fromNodes <~> whereAll (atLevel (var 0)) <+> semi)
            ++ line (var 2 <~> pu PAssign <~> var 2 <~> op OpSub <~> nat 1 <~> op OpSub <~> param scopeN <+> semi)
        pick : List Sql -> List Line
        pick cs =
          line (kw KFor <~> r <~> kw KIn <~> kw KSelect <~> commaSep (orderOf nodeA ++ [col nodeA (spell (Fixed RankCount))]) <~> fromNodes
                <~> whereAll (atLevel (var 1) ++ cs) <~> orderBy nodeA SortAsc <~> kw KLoop)
            ++ deeper (line (kw KIf <~> var 4 <~> kw KThen)
              ++ deeper (line (nxRec <~> pu PAssign <~> r <+> semi) ++ line (var 5 <~> pu PAssign <~> kw KTrue <+> semi) ++ line (kw KExit <+> semi))
              ++ endIf
              ++ line (kw KIf <~> var 2 <~> op OpLt <~> col r (spell (Fixed RankCount)) <~> kw KThen)
              ++ deeper (line (loRec <~> pu PAssign <~> r <+> semi) ++ line (var 4 <~> pu PAssign <~> kw KTrue <+> semi))
              ++ line (kw KElse)
              ++ deeper (line (var 2 <~> pu PAssign <~> var 2 <~> op OpSub <~> col r (spell (Fixed RankCount)) <+> semi))
              ++ endIf)
            ++ line (kws [KEnd, KLoop] <+> semi)
    -- a write's upkeep: its removed rows and its added rows merged in key order (the scope's columns, then the order's,
    -- a removal before an addition of one key), each Delete's or Insert's
    applyBody : QualIdent -> QualIdent -> List Line
    applyBody ins del =
      let width = scopeN + orderN
          cs = map (\j => ident (spell (FenceColumn (cast j)))) (placesBelow width)
          added = ident (spell (FenceColumn (cast width)))
          side = \from, flag, a => kw KSelect <~> commaSep (map (col (ident (spell (Alias a)))) (map (\j => spell (FenceColumn (cast j))) (placesBelow width)) ++ [flag <~> kw KAs <~> added])
                              <~> kw KFrom <~> kw KUnnest <+> parens (commaSep (map param (map (plus from) (placesBelow width))))
                              <~> kw KAs <~> ident (spell (Alias a)) <+> parens (commaSep cs)
          rc = map (col (local LocalR) . (\j => spell (FenceColumn (cast j)))) (placesBelow width)
      in line (kw KFor <~> local LocalR <~> kw KIn <~> side 0 (kw KFalse) 0 <~> kws [KUnion, KAll] <~> side width (kw KTrue) 1
               <~> kws [KOrder, KBy] <~> commaSep (cs ++ [added]) <~> kw KLoop)
           ++ deeper (line (kw KIf <~> col (local LocalR) (spell (FenceColumn (cast width))) <~> kw KThen)
             ++ deeper (line (kw KPerform <~> qual ins <+> parens (commaSep rc) <+> semi))
             ++ line (kw KElse)
             ++ deeper (line (kw KPerform <~> qual del <+> parens (commaSep rc) <+> semi))
             ++ endIf)
           ++ line (kws [KEnd, KLoop] <+> semi)
    -- how many of the scope's rows stand below a bound of the order's leading column (Below: less than it; AtOrBelow:
    -- not more than it): each level's nodes in the picked node's range in order, a node whose next fence's leading column
    -- is already below the bound counted whole (every row of it is), the first other one walked (x_4 whether a node is
    -- held, its fence in x_8, its count in x_3), then the leaf's rows from its fence below the bound, at most `leaf`
    countBody : RankBound -> List Line
    countBody bnd =
      let lead = ident (head sh.order).name
          cmpOp = case bnd of { Below => OpLt; AtOrBelow => OpLte }
          bound = param scopeN
          walk = \cs => line (kw KFor <~> local LocalR <~> kw KIn <~> kw KSelect <~> commaSep (orderOf nodeA ++ [col nodeA (spell (Fixed RankCount))]) <~> fromNodes
                                <~> whereAll (atLevel (var 1) ++ cs) <~> orderBy nodeA SortAsc <~> kw KLoop)
                       ++ deeper (line (kw KIf <~> var 4 <~> kw KThen)
                         ++ deeper (line (kw KIf <~> local LocalR <+> pu PDot <+> lead <~> op cmpOp <~> bound <~> kw KThen)
                           ++ deeper (line (var 2 <~> pu PAssign <~> var 2 <~> op OpAdd <~> var 3 <+> semi))
                           ++ line (kw KElse)
                           ++ deeper (line (loRec <~> pu PAssign <~> mdRec <+> semi) ++ line (nxRec <~> pu PAssign <~> local LocalR <+> semi)
                             ++ line (var 5 <~> pu PAssign <~> kw KTrue <+> semi) ++ line (var 4 <~> pu PAssign <~> kw KFalse <+> semi)
                             ++ line (kw KExit <+> semi))
                           ++ endIf)
                         ++ endIf
                         ++ line (mdRec <~> pu PAssign <~> local LocalR <+> semi)
                         ++ line (var 3 <~> pu PAssign <~> local LocalR <+> pu PDot <+> count <+> semi)
                         ++ line (var 4 <~> pu PAssign <~> kw KTrue <+> semi))
                       ++ line (kws [KEnd, KLoop] <+> semi)
      in topLevel
        ++ line (kws [KIf, KNot, KFound, KThen]) ++ deeper (line (kw KReturn <~> nat 0 <+> semi)) ++ endIf
        ++ line (var 2 <~> pu PAssign <~> nat 0 <+> semi)
        ++ line (var 5 <~> pu PAssign <~> kw KFalse <+> semi)
        ++ line (kw KSelect <~> commaSep (orderOf nodeA) <~> kw KInto <~> loRec <~> fromNodes
                 <~> whereAll (atLevel (var 0)) <~> orderBy nodeA SortAsc <~> limit1 <+> semi)
        ++ line (var 1 <~> pu PAssign <~> var 0 <+> semi)
        ++ line (kw KLoop)
        ++ deeper (line (var 4 <~> pu PAssign <~> kw KFalse <+> semi)
          ++ line (kw KIf <~> var 5 <~> kw KThen) ++ deeper (walk [cmp nodeA OpGte loVars, cmp nodeA OpLt nxVars])
          ++ line (kw KElse) ++ deeper (walk [cmp nodeA OpGte loVars]) ++ endIf
          ++ line (kw KIf <~> var 4 <~> kw KThen) ++ deeper (line (loRec <~> pu PAssign <~> mdRec <+> semi)) ++ endIf
          ++ line (kws [KExit, KWhen] <~> var 1 <~> op OpEq <~> nat 0 <+> semi)
          ++ line (var 1 <~> pu PAssign <~> below <+> semi))
        ++ line (kws [KEnd, KLoop] <+> semi)
        ++ line (kw KSelect <~> kw KCount <+> parens (pu PStar) <~> kw KInto <~> var 3 <~> kw KFrom <~> qual sh.table <~> tableA
                 <~> whereAll (scopeEq tableA ++ [cmp tableA OpGte loVars, col tableA (head sh.order).name <~> op cmpOp <~> bound]) <+> semi)
        ++ line (kw KReturn <~> var 2 <~> op OpAdd <~> var 3 <+> semi)
    body : RankFn -> List Line
    body RankInsert = insertBody
    body RankDelete = deleteBody
    body (RankSelect d) = selectBody d
    body (RankApply ins del) = applyBody ins del
    body (RankCount b) = countBody b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
