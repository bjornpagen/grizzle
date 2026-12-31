module Grizzle.Sql.Print

import Data.List
import Data.List1
import Data.Fin
import Data.Fin.Split
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Rank
import Grizzle.Scalar.Sql

%default total

-- The only producer of statement text. Precedence is tracked by PostgreSQL 19's gram.y classes, so the printer
-- writes the fewest parentheses that keep each AST's meaning (the goldens hold it). Literals are E'' strings, whose
-- meaning does not depend on standard_conforming_strings; every name is Name's spelling, quoted where it holds an
-- author's name.
--
-- The printers build a statement of tokens (Sql), each a value of a closed vocabulary: a keyword, a punctuation mark,
-- an operator, a name, a number, a constant by where its text comes from. No printer composes or passes text: the
-- text is written once, by `render`, the only function that spells a token.
--
-- Each printer is structurally recursive on its node: expressions, FROM items, SELECTs and WITH lists hold one
-- another, so their printers are one mutual block.

------------------------------------------------------------------------------------------------------------------------
-- The vocabulary

||| A keyword of SQL, PL/pgSQL or DDL the printers write, or a pg_catalog name that is no CatalogFn (a grammar form's, a
||| PL/pgSQL type's, a catalog relation's or column's, a setting's value word).
public export
data Kw
  = KAccess | KAll | KAnd | KAny | KArray | KArrayLower | KArrayNdims | KArrayPosition | KAs | KBegin | KBetween | KBigint | KBinary | KBy | KCase
  | KCast | KCommitted | KCommit | KConflict | KConstraint | KConstraintName | KCopy | KCoalesce | KCosts | KCount
  | KCross | KCurrentSetting | KDeallocate | KDeclare | KDeferrable | KInitially | KDeferred | KDelete | KDesc | KDetail | KDiagnostics | KDistinct | KDo | KElse | KElsif
  | KEnd | KErrcode | KException | KExclusive | KExclude | KExcluded | KExecute | KExists | KExplain | KFalse | KFilter | KFor
  | KFormat | KFound | KFrom | KGet | KGreatest | KGroup | KHaving | KIf | KIn | KInsert | KInto | KIs | KIsolation
  | KJoin | KJson | KKey | KLateral | KLeast | KLevel | KLimit | KLocal | KLock | KLoop | KMaterialized | KMessage
  | KMode | KNew | KNfc | KNormalized | KNot | KNothing | KNowait | KNull | KOf | KOff | KOffset | KOld | KOn | KOnly
  | KOperator | KOrder | KOrdinality | KPerform | KPgCatalog | KPgSnapshotXip | KPgLargeobjectMetadata | KLomowner
  | KPgGetUserbyid | KRolsuper | KRolcreaterole | KPlanAdvice | KPrepare | KGenerateSeries
  | KQuery | KRaise | KRead
  | KRecord | KRecursive | KReturn | KReturning | KRollback | KRow | KRowCount | KSelect | KSessionUser | KSet | KSetConfig | KShare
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
  | KFormatIdent | KAdd | KFillfactor
  -- PL/pgSQL's condition of every error, and the raised one's SQLSTATE in an EXCEPTION handler
  | KOthers | KSqlstateVar
  -- the stored CONNECT grant's catalog aliases, spelled as every committed snapshot holds them (Ddl.CodecRead.checkGrant)
  | KAliasD | KAliasA | KAliasR
  | KLoCreate | KLoCreat | KLoFromBytea | KLowrite | KLoPut | KLoTruncate | KLoTruncate64 | KLoUnlink | KLoImport
  | KInteger | KDisable | KDrop | KValidate | KValid | KColumn | KRename | KExtension | KBtreeGist | KPgTrgm | KExtname
  | KGinTrgmOps | KFastupdate | KOffWord | KLike | KEscape
  -- the owner fence's catalogue reads
  | KPgNamespace | KPgClass | KPgProc | KPgType | KPgDepend | KNspname | KNspowner | KRelnamespace | KRelowner
  | KRelkind | KPronamespace | KProowner | KTypnamespace | KTypowner | KTyprelid | KTypelem | KObjid | KDeptype
  | KPgHasRole | KCurrentUser | KClassid | KPgExtension | KExtnamespace | KReset
  -- an SQL tool's cursor function
  | KForeach | KOpen | KNo | KScroll | KFetch | KExit | KMove | KForward | KClose | KNext | KRefcursor | KJsonEachText
  | KRowToJson | KArrayToJson | KArrayAppend | KBoolean
  -- a running aggregate's window
  | KOver | KPartition | KRows | KUnbounded | KPreceding | KCurrent | KFirstValue
  -- generated column alteration
  | KExpression | KStringAgg

||| Punctuation.
public export
data Punct
  = PLParen | PRParen | PLBracket | PRBracket | PComma | PDot | PDoubleColon | PSemi | PStar | PMinus | PAssign
  | PDollar

||| A refusal's MESSAGE the printers state themselves.
public export
data Message
  = ArraysNotOneRow | WritesReadCommitted | GateNotMet | ConnectNotGranted | ConnectStillHeld | ConnectGrantOptionRequired
  | LockShareExceeded | MaintenanceFailed | BundleNull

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
  -- empty-table reshape runtime guard SQLSTATE
  | PlainReshapeNonEmptyCode
  -- zero literal `'0'` for `coalesce(pg_current_xact_id_if_assigned(), '0'::xid8)`
  | PlainZero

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
    | EscEmptyTableMsg QualIdent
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
kwText KArrayLower = "array_lower"
kwText KArrayNdims = "array_ndims"
kwText KArrayPosition = "array_position"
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
kwText KDeferrable = "DEFERRABLE"
kwText KInitially = "INITIALLY"
kwText KDeferred = "DEFERRED"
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
kwText KExclude = "EXCLUDE"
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
kwText KRecursive = "RECURSIVE"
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
kwText KFillfactor = "fillfactor"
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
kwText KFirstValue = "first_value"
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
kwText KPgTrgm = "pg_trgm"
kwText KGinTrgmOps = "gin_trgm_ops"
kwText KFastupdate = "fastupdate"
kwText KOffWord = "off"
kwText KLike = "LIKE"
kwText KEscape = "ESCAPE"
kwText KExpression = "EXPRESSION"
kwText KStringAgg = "string_agg"

||| An extension's name, the keyword CREATE EXTENSION and pg_extension.extname spell.
export
extensionKw : Extension -> Kw
extensionKw BtreeGist = KBtreeGist
extensionKw PgVector = KVector
extensionKw PgTrgm = KPgTrgm

-- A hexadecimal digit, of a number below 16.
hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (ord '0' + n) else chr (ord 'a' + n - 10)

-- Four lowercase hexadecimal digits of a BMP code point (0x0000..0xFFFF).
hex4 : Int -> List Char
hex4 n =
  [ hexDigit ((n `div` 4096) `mod` 16)
  , hexDigit ((n `div` 256) `mod` 16)
  , hexDigit ((n `div` 16) `mod` 16)
  , hexDigit (n `mod` 16) ]

needsSqlEsc : Char -> Bool
needsSqlEsc '\\' = True
needsSqlEsc '\'' = True
needsSqlEsc '\n' = True
needsSqlEsc '\r' = True
needsSqlEsc '\t' = True
needsSqlEsc c =
  let cp = ord c in
  cp < 0x20 || cp == 0x7f || (cp >= 0x80 && cp <= 0x9f) || cp == 0x2028 || cp == 0x2029

escCharLen : Char -> Nat
escCharLen '\\' = 2
escCharLen '\'' = 2
escCharLen '\n' = 2
escCharLen '\r' = 2
escCharLen '\t' = 2
escCharLen c =
  let cp = ord c in
  if cp < 0x20 || cp == 0x7f || (cp >= 0x80 && cp <= 0x9f) || cp == 0x2028 || cp == 0x2029 then 6 else 1

-- Scan indices backward from `n - 1` down to `0`, coalescing maximal plain runs between special positions.
foldRangesBack : Nat -> Int -> Int -> Int -> (Int -> Int -> a -> a) -> (Int -> Maybe (a -> a)) -> a -> a
foldRangesBack Z _ _ runEnd emitRange _ acc = if runEnd > 0 then emitRange 0 runEnd acc else acc
foldRangesBack (S f) n i runEnd emitRange special acc = case special i of
  Just emitSpecial =>
    let acc1 = if i + 1 < runEnd then emitRange (i + 1) runEnd acc else acc in
    foldRangesBack f n (i - 1) i emitRange special (emitSpecial acc1)
  Nothing => foldRangesBack f n (i - 1) runEnd emitRange special acc

foldIdx : Nat -> Int -> (Int -> a -> a) -> a -> a
foldIdx Z _ _ acc = acc
foldIdx (S f) i step acc = foldIdx f (i + 1) step (step i acc)

||| A string constant whose meaning does not depend on standard_conforming_strings: E'…' with `\` escaped, `'`
||| doubled (never `\'`, which backslash_quote = off refuses), and C0/DEL/C1 control characters and Unicode line
||| separators (U+2028, U+2029) escaped as `\uXXXX` so emitted SQL stays single-line and free of raw controls.
export
printTextLiteral : String -> String
printTextLiteral s =
  let n = prim__strLength s
      escCh = \c => case c of
        '\\' => "\\\\"
        '\'' => "''"
        '\n' => "\\n"
        '\r' => "\\r"
        '\t' => "\\t"
        _ => pack ('\\' :: 'u' :: hex4 (ord c))
      emit = \lo, hi, acc => if lo == 0 && hi == n then s :: acc else prim__strSubstr lo (hi - lo) s :: acc
      spec = \i => let c = strCharAt s i in if needsSqlEsc c then Just (escCh c ::) else Nothing in
  if n == 0 then "E''"
  else fastConcat ("E'" :: foldRangesBack (cast {to = Nat} n) n (n - 1) n emit spec ["'"])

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
sqlstateChars SqlOutcomeRefused = ['G', 'Z', '0', '0', '6']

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
conditionChars SqlOutcomeRefused = unpack "outcome_arm_refused"

-- Structural fold over `Sql` / `Tok` / `Esc` in plain mode (`False`) and inside `EscSql` (`True`), right-to-left.
mutual
  foldEsc : (Tok -> a -> a) -> (Tok -> a -> a) -> (Esc -> a -> a)
         -> ((a -> a) -> a -> a) -> ((a -> a) -> a -> a) -> Esc -> a -> a
  foldEsc onPlain onEsc onNonSql wrapSql onNested (EscSql inner) acc =
    wrapSql (\rest => foldSql True onPlain onEsc onNonSql wrapSql onNested inner rest) acc
  foldEsc _ _ onNonSql _ _ e acc = onNonSql e acc

  foldSql : Bool -> (Tok -> a -> a) -> (Tok -> a -> a) -> (Esc -> a -> a)
         -> ((a -> a) -> a -> a) -> ((a -> a) -> a -> a) -> Sql -> a -> a
  foldSql _ _ _ _ _ _ SEmpty acc = acc
  foldSql False onPlain onEsc onNonSql wrapSql onNested (STok (TEsc e)) acc =
    foldEsc onPlain onEsc onNonSql wrapSql onNested e acc
  foldSql True onPlain onEsc onNonSql wrapSql onNested (STok (TEsc e)) acc =
    onNested (\rest => foldEsc onPlain onEsc onNonSql wrapSql onNested e rest) acc
  foldSql False onPlain _ _ _ _ (STok t) acc = onPlain t acc
  foldSql True _ onEsc _ _ _ (STok t) acc = onEsc t acc
  foldSql inEsc onPlain onEsc onNonSql wrapSql onNested (SCat x y) acc =
    foldSql inEsc onPlain onEsc onNonSql wrapSql onNested x
      (foldSql inEsc onPlain onEsc onNonSql wrapSql onNested y acc)

||| A statement's text, rendered in forward-order chunks via `fastConcat` without unpacking to `List Char`, and with
||| `EscSql` bodies escaped directly without allocating an intermediate body string.
export
render : Sql -> String
render root =
  let escCh = \c => case c of
        '\\' => "\\\\"
        '\'' => "''"
        '\n' => "\\n"
        '\r' => "\\r"
        '\t' => "\\t"
        _ => pack ('\\' :: 'u' :: hex4 (ord c))
      escapeSqlOnto = \s, acc =>
        let n = prim__strLength s in
        if n == 0 then acc
        else
          let emit = \lo, hi, a => if lo == 0 && hi == n then s :: a else prim__strSubstr lo (hi - lo) s :: a
              spec = \i => let c = strCharAt s i in if needsSqlEsc c then Just (escCh c ::) else Nothing in
          foldRangesBack (cast {to = Nat} n) n (n - 1) n emit spec acc
      quoteDoubling = \q, qStr, qqStr, s =>
        let n = prim__strLength s
            emit = \lo, hi, a => if lo == 0 && hi == n then s :: a else prim__strSubstr lo (hi - lo) s :: a
            spec = \i => if strCharAt s i == q then Just (qqStr ::) else Nothing in
        fastConcat (qStr :: foldRangesBack (cast {to = Nat} n) n (n - 1) n emit spec [qStr])
      stateText = \s => case s of
        SqlForeignKeyViolation => "23503"
        SqlUniqueViolation => "23505"
        SqlCheckViolation => "23514"
        SqlExclusionViolation => "23P01"
        SqlInvalidParameterValue => "22023"
        SqlInvalidRegularExpression => "2201B"
        SqlReadCommittedRequired => "25Z01"
        SqlFenceRefused => "GZ001"
        SqlTransitionRefused => "GZ002"
        SqlNoDataFound => "P0002"
        SqlCardinalityViolation => "21000"
        SqlLargeObjectStored => "GZ003"
        SqlGateRefused => "GZ004"
        SqlLockShareExceeded => "GZ005"
        SqlOutcomeRefused => "GZ006"
      condText = \s => case s of
        SqlForeignKeyViolation => "foreign_key_violation"
        SqlUniqueViolation => "unique_violation"
        SqlCheckViolation => "check_violation"
        SqlExclusionViolation => "exclusion_violation"
        SqlInvalidParameterValue => "invalid_parameter_value"
        SqlInvalidRegularExpression => "invalid_regular_expression"
        SqlReadCommittedRequired => "read_committed_required"
        SqlFenceRefused => "fence_refused"
        SqlTransitionRefused => "transition_refused"
        SqlNoDataFound => "no_data_found"
        SqlCardinalityViolation => "cardinality_violation"
        SqlLargeObjectStored => "large_object_stored"
        SqlGateRefused => "gate_refused"
        SqlLockShareExceeded => "lock_share_exceeded"
        SqlOutcomeRefused => "outcome_arm_refused"
      punctText = \p => case p of
        PLParen => "("
        PRParen => ")"
        PLBracket => "["
        PRBracket => "]"
        PComma => ","
        PDot => "."
        PDoubleColon => "::"
        PSemi => ";"
        PStar => "*"
        PMinus => "-"
        PAssign => ":="
        PDollar => "$"
      opText = \op => case op of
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
        OpCosineDistance => "<=>"
        OpVectorEq => "="
        OpVectorNeq => "<>"
      aggText = \op => case op of
        AggSum => "sum"
        AggAvg => "avg"
        AggMin => "min"
        AggMax => "max"
        AggBoolAnd => "bool_and"
        AggBoolOr => "bool_or"
        AggArray => "array_agg"
        AggRangeAgg => "range_agg"
      plainInner = \p => case p of
        PlainState s => stateText s
        PlainSetting s => settingName s
        PlainMessage ArraysNotOneRow => "grizzle: a relation parameter's rows are not one array of whole rows"
        PlainMessage WritesReadCommitted => "grizzle writes run under READ COMMITTED"
        PlainMessage GateNotMet => "grizzle: the caller does not meet the program's gate"
        PlainMessage ConnectNotGranted => "database CONNECT not granted"
        PlainMessage ConnectStillHeld => "the login still holds CONNECT on the database"
        PlainMessage ConnectGrantOptionRequired => "database CONNECT grant option required"
        PlainMessage LockShareExceeded => "grizzle: the call's locks pass its transaction's share of the lock table"
        PlainMessage MaintenanceFailed => "grizzle: a stored relation's maintenance failed"
        PlainMessage BundleNull => "grizzle: a parameter bundle is null or holds a null parameter"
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
        PlainEmptyArray => "{}"
        PlainReshapeNonEmptyCode => "GZ010"
        PlainZero => "0"
      decimalText = \u, sc =>
        let ds = show u
            dlen = length ds
            padded = if dlen < S sc then pack (replicate (minus (S sc) dlen) '0') ++ ds else ds
            plen = length padded
            splitPos = minus plen sc in
        prim__strSubstr 0 (cast splitPos) padded ++ "." ++ prim__strSubstr (cast splitPos) (cast sc) padded
      hexBytes = \b =>
        pack ('\\' :: 'x' :: concatMap (\x => [hexDigit (cast x `div` 16), hexDigit (cast x `mod` 16)]) (bytesToList b))
      identSql = \i => case identQuoting i of
        Bare => identText i
        Quoted => quoteDoubling '"' "\"" "\"\"" (identText i)
      plainSql = \p => quoteDoubling '\'' "'" "''" (plainInner p)
      onPlain = \t, acc => case t of
        TKw k => kwText k :: acc
        TPunct p => punctText p :: acc
        TSpace => " " :: acc
        TNewline => "\n" :: acc
        TTab => "\t" :: acc
        TIdent i => identSql i :: acc
        TOp op => opText op :: acc
        TAgg op => aggText op :: acc
        TBuiltin b => builtinTypeName b :: acc
        TCatalogFn f => catalogFnName f :: acc
        TSettingName s => settingName s :: acc
        TCondition s => condText s :: acc
        TNat n => show n :: acc
        TInteger n => show n :: acc
        TDecimal u sc => decimalText u sc :: acc
        TPlain p => plainSql p :: acc
        TEsc _ => acc
      onEsc = \t, acc => case t of
        TKw k => kwText k :: acc
        TPunct p => punctText p :: acc
        TSpace => " " :: acc
        TNewline => "\\n" :: acc
        TTab => "\\t" :: acc
        TIdent i => case identQuoting i of
          Bare => identText i :: acc
          Quoted => escapeSqlOnto (identSql i) acc
        TOp op => opText op :: acc
        TAgg op => aggText op :: acc
        TBuiltin b => builtinTypeName b :: acc
        TCatalogFn f => catalogFnName f :: acc
        TSettingName s => settingName s :: acc
        TCondition s => condText s :: acc
        TNat n => show n :: acc
        TInteger n => show n :: acc
        TDecimal u sc => decimalText u sc :: acc
        TPlain p => escapeSqlOnto (plainSql p) acc
        TEsc _ => acc
      onNonSql = \e, acc => case e of
        EscSql _ => acc
        EscText s => "E'" :: escapeSqlOnto (raw s) ("'" :: acc)
        EscAscii t => "E'" :: escapeSqlOnto (pack (map character t)) ("'" :: acc)
        EscBytes b => "E'" :: escapeSqlOnto (hexBytes b) ("'" :: acc)
        EscIdent i => "E'" :: escapeSqlOnto (identText i) ("'" :: acc)
        EscSetting s => "E'" :: escapeSqlOnto (settingName s) ("'" :: acc)
        EscAdvice a => "E'" :: escapeSqlOnto (printAdvice a) ("'" :: acc)
        EscExtension x => "E'" :: escapeSqlOnto (kwText (extensionKw x)) ("'" :: acc)
        EscState s => "E'" :: stateText s :: "'" :: acc
        EscRaiseMessage r => "E'" :: escapeSqlOnto (raiseMessage r) ("'" :: acc)
        EscEmptyTableMsg q =>
          "E'" :: escapeSqlOnto ("table \"" ++ identText q.schema ++ "\".\"" ++ identText q.name ++ "\" is not empty: empty-table reshape refused") ("'" :: acc)
      wrapSql = \run, acc => "E'" :: run ("'" :: acc)
      onNested = \run, acc => escapeSqlOnto (fastConcat (run [])) acc in
  fastConcat (foldSql False onPlain onEsc onNonSql wrapSql onNested root [])

-- Left-to-right short-circuiting budget fold over `Sql` / `Tok` / `Esc` (no rendered string allocation).
spendLen : Nat -> Nat -> Lookup Nat
spendLen rem need = if need > rem then Missing else Found (minus rem need)

mutual
  foldSqlBudget : Bool -> (Tok -> Nat -> Lookup Nat) -> (Tok -> Nat -> Lookup Nat)
               -> (Esc -> Nat -> Lookup Nat) -> (Esc -> Nat -> Lookup Nat)
               -> Nat -> Sql -> Lookup Nat
  foldSqlBudget _ _ _ _ _ rem SEmpty = Found rem
  foldSqlBudget False onPlain onEsc onNonSql onNested rem (STok (TEsc (EscSql inner))) =
    case spendLen rem 3 of
      Missing => Missing
      Found rem1 => foldSqlBudget True onPlain onEsc onNonSql onNested rem1 inner
  foldSqlBudget False _ _ onNonSql _ rem (STok (TEsc e)) = onNonSql e rem
  foldSqlBudget True _ _ _ onNested rem (STok (TEsc e)) = onNested e rem
  foldSqlBudget False onPlain _ _ _ rem (STok t) = onPlain t rem
  foldSqlBudget True _ onEsc _ _ rem (STok t) = onEsc t rem
  foldSqlBudget inEsc onPlain onEsc onNonSql onNested rem (SCat a b) =
    case foldSqlBudget inEsc onPlain onEsc onNonSql onNested rem a of
      Missing => Missing
      Found rem' => foldSqlBudget inEsc onPlain onEsc onNonSql onNested rem' b

||| Whether the total rendered character length of `ss` strictly exceeds `limit`, short-circuiting as soon as the
||| threshold is crossed without allocating the rendered text.
export
sqlsLenExceeds : Nat -> List Sql -> Bool
sqlsLenExceeds limit ss =
  let escLen = \s =>
        let n = prim__strLength s in
        foldIdx (cast {to = Nat} n) 0 (\i, acc => acc + escCharLen (strCharAt s i)) (the Nat 0)
      quoteLen = \q, s =>
        let n = prim__strLength s in
        the Nat 2 + foldIdx (cast {to = Nat} n) 0 (\i, acc => acc + (if strCharAt s i == q then the Nat 2 else the Nat 1)) (the Nat 0)
      plainLen = \t => case t of
        TKw k => length (kwText k)
        TPunct p => case p of
          PDoubleColon => 2
          PAssign => 2
          _ => 1
        TSpace => 1
        TNewline => 1
        TTab => 1
        TIdent i => case identQuoting i of
          Bare => length (identText i)
          Quoted => quoteLen '"' (identText i)
        TOp op => case op of
          OpEq => 1; OpLt => 1; OpGt => 1; OpAdd => 1; OpSub => 1; OpMul => 1; OpDiv => 1; OpMod => 1; OpPow => 1; OpRegexMatch => 1; OpVectorEq => 1
          OpAnd => 3; OpAdjacent => 3; OpInetSubEq => 3; OpInetSupEq => 3; OpCosineDistance => 3
          _ => 2
        TAgg op => case op of
          AggSum => 3; AggAvg => 3; AggMin => 3; AggMax => 3
          AggBoolAnd => 8; AggBoolOr => 7; AggArray => 9; AggRangeAgg => 9
        TBuiltin b => length (builtinTypeName b)
        TCatalogFn f => length (catalogFnName f)
        TSettingName s => length (settingName s)
        TCondition s => length (conditionChars s)
        TNat n => length (show n)
        TInteger n => length (show n)
        TDecimal u sc =>
          let dlen = length (show u) in
          1 + (if dlen < S sc then S sc else dlen)
        TPlain p => length (render (STok (TPlain p)))
        TEsc _ => 0
      onPlain = \t, rem => spendLen rem (plainLen t)
      onEsc = \t, rem => case t of
        TNewline => spendLen rem 2
        TTab => spendLen rem 2
        TIdent i => case identQuoting i of
          Bare => spendLen rem (length (identText i))
          Quoted => spendLen rem (escLen (render (STok (TIdent i))))
        TPlain p => spendLen rem (escLen (render (STok (TPlain p))))
        _ => spendLen rem (plainLen t)
      onNonSql = \e, rem => case e of
        EscSql _ => Found rem
        EscText s => spendLen rem (3 + escLen (raw s))
        EscAscii t => spendLen rem (3 + escLen (pack (map character t)))
        EscBytes b => spendLen rem (3 + 3 + 2 * byteLen b)
        EscIdent i => spendLen rem (3 + escLen (identText i))
        EscSetting s => spendLen rem (3 + escLen (settingName s))
        EscAdvice a => spendLen rem (3 + escLen (printAdvice a))
        EscExtension x => spendLen rem (3 + escLen (kwText (extensionKw x)))
        EscState _ => spendLen rem 8
        EscRaiseMessage r => spendLen rem (3 + escLen (raiseMessage r))
        EscEmptyTableMsg q =>
          spendLen rem (3 + escLen ("table \"" ++ identText q.schema ++ "\".\"" ++ identText q.name ++ "\" is not empty: empty-table reshape refused"))
      onNested = \e, rem => spendLen rem (escLen (render (STok (TEsc e)))) in
  go onPlain onEsc onNonSql onNested limit ss
  where
    go : (Tok -> Nat -> Lookup Nat) -> (Tok -> Nat -> Lookup Nat)
      -> (Esc -> Nat -> Lookup Nat) -> (Esc -> Nat -> Lookup Nat)
      -> Nat -> List Sql -> Bool
    go _ _ _ _ _ [] = False
    go op oe on onn rem (s :: rest) = case foldSqlBudget False op oe on onn rem s of
      Missing => True
      Found rem' => go op oe on onn rem' rest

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

-- The shared extensions schema, so extension types, operators and operator classes resolve under any search_path.
export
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
opSym OpVectorEq       = kw KOperator <+> parens (extensions <+> pu PDot <+> op OpVectorEq)
opSym OpVectorNeq      = kw KOperator <+> parens (extensions <+> pu PDot <+> op OpVectorNeq)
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
opPrec OpVectorEq = POp
opPrec OpVectorNeq = POp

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
opAssoc OpVectorEq = AssocNone
opAssoc OpVectorNeq = AssocNone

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

------------------------------------------------------------------------------------------------------------------------
-- The printers, one mutual block: an expression holds SELECTs (ARRAY, EXISTS, a FROM subquery), a SELECT holds
-- expressions, and a WITH list holds data-changing statements, each printed by structural recursion on its node.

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
    expr (EArrayFirst e) =
      (parens (fst (expr e)) <+> pu PLBracket <+> lit (LitInt 1) <+> pu PRBracket, PAtom)
    expr (EUnOp OpNot e) = (kw KNot <~> at PNot e, PNot)
    expr (EUnOp OpNeg e) = (pu PMinus <+> at PCast e, PNeg)
    expr (EBinOp o a b) = (at (leftNeed o) a <~> opSym o <~> at (tighter (opPrec o)) b, opPrec o)
    expr (ECast e t) = (castTo (at PCast e) t, PCast)
    expr (EFnCall f as) = (fnRef f <+> parens (commaSep (args as)), PAtom)
    expr (ESetConfig s _ v) = (kw KSetConfig <+> parens (commaSep [settingLit s, fst (expr v), kw KTrue]), PAtom)
    expr (ECurrentSetting s) = (kw KCurrentSetting <+> parens (settingLit s), PAtom)
    expr (ECurrentSettingMissingOk s) = (kw KCurrentSetting <+> parens (commaSep [settingLit s, kw KTrue]), PAtom)
    expr (EArrayLower e) = (pgCatalog KArrayLower <+> parens (commaSep [fst (expr e), lit (LitInt 1)]), PAtom)
    expr (EArrayNdims e) = (pgCatalog KArrayNdims <+> parens (fst (expr e)), PAtom)
    expr (EArrayNoNulls t e) =
      (kws [KCase, KWhen] <~> kw KCoalesce <+> parens (commaSep [pgCatalog KArrayNdims <+> parens (fst (expr e)), lit (LitInt 0)]) <~> op OpEq <~> lit (LitInt 1)
        <~> kw KThen <~> pgCatalog KArrayPosition <+> parens (commaSep [castTo (parens (fst (expr e))) (TyArray t), castTo (kw KNull) t]) <~> kws [KIs, KNull]
        <~> kw KElse <~> kw KFalse <~> kw KEnd, PAtom)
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
    expr (EInitPlan e) = (parens (kw KSelect <~> fst (expr e)), PAtom)
    expr (EEqAny a b) = (at PBetween a <~> op OpEq <~> kw KAny <~> parens (fst (expr b)), PCmp)
    expr (EInList a (b ::: bs)) = (at POp a <~> kw KIn <~> parens (commaSep (fst (expr b) :: args bs)), PBetween)
    expr (EBetween a lo hi) = (at POp a <~> kw KBetween <~> at POp lo <~> kw KAnd <~> at POp hi, PBetween)
    expr (ELike s pat esc) = (at POp s <~> kw KLike <~> at POp pat <~> kw KEscape <~> at POp esc, PBetween)
    expr (EIsNfc e) = (at PBetween e <~> kws [KIs, KNfc, KNormalized], PIs)
    expr (ERunning a ps (o ::: os)) = (running a <~> window ps o os [KCurrent, KRow], PAtom)
    expr (ERunningBefore a ps (o ::: os)) = (running a <~> window ps o os [], PAtom)
    expr (EWindow a ps) = (partAgg a <~> kw KOver <~> parens (case ps of
      [] => neutral
      (q :: qs) => kws [KPartition, KBy] <~> commaSep (sortKey q :: sortKeys qs)), PAtom)

    -- a running aggregate's call
    running : RunningAgg p -> Sql
    running RunCount = kw KCount <+> parens (pu PStar)
    running (RunSum e) = STok (TAgg AggSum) <+> parens (fst (expr e))
    running (RunMin e) = STok (TAgg AggMin) <+> parens (fst (expr e))
    running (RunMax e) = STok (TAgg AggMax) <+> parens (fst (expr e))
    running (RunMaxWhere e cond) =
      STok (TAgg AggMax) <+> parens (fst (expr e)) <~> kw KFilter <~> parens (kw KWhere <~> fst (expr cond))
    running (RunRangeAgg e) = STok (TAgg AggRangeAgg) <+> parens (fst (expr e))
    running (RunFirst e) = kw KFirstValue <+> parens (fst (expr e))

    partAgg : PartitionAgg p -> Sql
    partAgg PartCount = kw KCount <+> parens (pu PStar)
    partAgg (PartSum e) = STok (TAgg AggSum) <+> parens (fst (expr e))
    partAgg (PartMin e) = STok (TAgg AggMin) <+> parens (fst (expr e))
    partAgg (PartMax e) = STok (TAgg AggMax) <+> parens (fst (expr e))
    partAgg (PartBoolOr e) = STok (TAgg AggBoolOr) <+> parens (fst (expr e))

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
    aggCall (AggStringAgg a sep os) = pgCatalog KStringAgg <+> parens (commaSep [fst (expr a), fst (expr sep)] <+> orderBy os)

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
    conjunct (AtOrPast o (c ::: cs) q) =
      let op = case o of { AtOrAfter => OpGte; AtOrBefore => OpLte }
          side = case cs of { [] => fst (expr c); _ => kw KRow <+> parens (commaSep (fst (expr c) :: args cs)) }
      in (side <~> opSym op <~> parens (selectWith q), PCmp)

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
    onConflict ConflictSkip = sp <+> kws [KOn, KConflict, KDo, KNothing]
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
    cte (MkRecursiveCte n cs b s) =
      ident n <+> colAliases cs <~> kw KAs <~> parens (core b <~> kws [KUnion, KAll] <~> core s)
    cte (MkLockCte n is fr wh (o ::: os) sh a) =
      ident n <~> kw KAs <~> mat CteMaterialized
        <+> parens (kw KSelect <~> commaSep (items1 is) <+> fromSql KFrom fr <+> whereSql wh
                      <+> sp <+> kws [KOrder, KBy] <~> commaSep (orderItem o :: orderItems os) <+> sp <+> share sh <~> kw KOf <~> ident a)
      where
        share : SharedRowLock -> Sql
        share KeyShareRows = kws [KFor, KKey, KShare]
        share ShareRows = kws [KFor, KShare]
        share LockNoKeyUpdate = kws [KFor, KNo, KKey, KUpdate]

    ctes : List (Cte p) -> List Sql
    ctes [] = []
    ctes (c :: cs) = cte c :: ctes cs

    isRecursiveCte : Cte p -> Bool
    isRecursiveCte (MkRecursiveCte _ _ _ _) = True
    isRecursiveCte _ = False

    withSql : List (Cte p) -> Sql
    withSql [] = neutral
    withSql cs@(c :: rest) =
      (if any isRecursiveCte cs then kws [KWith, KRecursive] else kw KWith) <~> commaSep (cte c :: ctes rest) <+> sp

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

------------------------------------------------------------------------------------------------------------------------
-- The exported printers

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

------------------------------------------------------------------------------------------------------------------------
-- PL/pgSQL bodies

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

||| A statement's lines under its advice, the advice in force only while they run under AdviceOn: set before them, and
||| cleared after them where it states any, so no PL/pgSQL expression after them (an IF's test, an assignment, an
||| EXIT's test, a RAISE's options), each of which PostgreSQL plans as a query of its own, is planned under advice naming
||| relations it does not read (pg_plan_advice reports every such item "not matched"). Under AdviceOff, no `SET LOCAL
||| pg_plan_advice.advice` line is emitted. Every advice line of a body is printed here.
advised : AdviceMode -> Advice -> List Line -> List Line
advised AdviceOff _ ls = ls
advised AdviceOn a@(MkAdvice []) ls = adviceLine a ++ ls
advised AdviceOn a ls = adviceLine a ++ ls ++ adviceLine noAdvice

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
underWrapper : AdviceMode -> Wrapped ar -> List Line -> List Line
underWrapper mode x = advised mode (wrappedIn (spell (Fixed x.wrapper)) x.wrappedAdvice)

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
countInto : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> Sql -> SelectStmt ar -> List Line
countInto mode pr a target q =
  let x = wrapAs LocalC a (BodySelect q) in
  underWrapper mode x
    (line (withLifted pr x [] <+> kw KSelect <~> kw KCount <+> parens (pu PStar) <~> kw KInto <~> target <~> kw KFrom
         <~> fromWrapped pr x <+> semi))

-- `coalesce(<keys>, '{}')`: no row gathers the empty array.
orEmpty : Sql -> Sql
orEmpty x = kw KCoalesce <+> parens (commaSep [x, plain PlainEmptyArray])

||| The columns a body returns, each `label` appended to its array `v` in one statement, so the arrays stand row for row.
appendInto : AdviceMode -> (SqlIdent -> Bool) -> (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> List1 (SqlIdent, SqlIdent) -> SqlBody ar -> List Line
appendInto mode isTextArr pr a cs s =
  let x = wrapAs LocalC a s in
  underWrapper mode x
    (line (withLifted pr x [cteWrapped pr x] <+> kw KSelect
         <~> commaSep (map (\(c, v) =>
               let colRef = local LocalC <+> pu PDot <+> ident c
                   elemExpr = if isTextArr v then castTo colRef (TyBuiltin TText) else colRef in
               ident v <~> op OpConcat <~> orEmpty (STok (TAgg AggArray) <+> parens elemExpr)) (forget cs))
         <~> kw KInto <~> commaSep (map (ident . snd) (forget cs)) <~> kw KFrom <~> local LocalC <+> semi))

||| A body statement run under its advice: a SELECT counted through its wrapper, a captured body appended through its
||| wrapper, each wrapper's advice its own (underWrapper); a body run as itself under its advice as it is.
runLines : AdviceMode -> (SqlIdent -> Bool) -> (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> SqlBody ar -> Capture -> List Line
runLines mode _ pr a (BodySelect q) NoCapture = countInto mode pr a (local LocalDiscard) q
runLines mode _ pr a s NoCapture = advised mode a (line (bodyWith pr s <+> semi))
runLines mode isTextArr pr a s (AppendColumns cs) = appendInto mode isTextArr pr a cs s
runLines mode _ pr a s (ExactlyInto vs) = advised mode a (line (bodyWith pr s <~> kws [KInto, KStrict] <~> identList (forget vs) <+> semi))
runLines mode _ pr a (BodySelect q) (RowCountInto v) = countInto mode pr a (ident v) q
runLines mode _ pr a s (RowCountInto v) =
  -- the row count read right after its statement, before the advice is cleared (a SET is a statement of its own)
  advised mode a (line (bodyWith pr s <+> semi) ++ line (kws [KGet, KDiagnostics] <~> assign (ident v) (kw KRowCount) <+> semi))
runLines mode isTextArr pr a (BodySelect q) (OutcomeArmInto ix armCol cs) =
  let probe =
        advised mode a (line (kw KOpen <~> local LocalP <~> kws [KNo, KScroll, KFor] <~> selectWith pr q <+> semi))
          ++ line (kw KFetch <~> local LocalP <~> kw KInto <~> local LocalR <+> semi)
          ++ line (kw KIf <~> kw KFound <~> kw KThen)
          ++ deeper (line (ident armCol <~> pu PAssign <~> nat ix <+> semi)
               ++ concatMap (\(c, v, t) =>
                    let colRef = local LocalR <+> pu PDot <+> ident c
                        elemExpr = case t of { TyArray _ => castTo colRef (TyBuiltin TText); _ => if isTextArr v then castTo colRef (TyBuiltin TText) else colRef } in
                    line (ident v <~> pu PAssign <~> ident v <~> op OpConcat <~> elemExpr <+> semi)) cs)
          ++ endIf
          ++ line (kw KClose <~> local LocalP <+> semi) in
  case ix of
    Z => probe
    S _ =>
      line (kw KIf <~> ident armCol <~> kws [KIs, KNull] <~> kw KThen)
        ++ deeper probe
        ++ endIf
runLines mode _ pr a s (OutcomeArmInto _ _ _) = advised mode a (line (bodyWith pr s <+> semi))

-- Each row's key columns of `ks` under the alias `l`, as one composite text: `ROW(l.k, …)::text`.
keyRow : FixedObj -> List1 SqlIdent -> Sql
keyRow l ks = castTo (kw KRow <+> parens (commaSep (map (\i => local l <+> pu PDot <+> ident i) (forget ks)))) (TyBuiltin TText)

-- The keys as a set (two rows of one key name it once), sorted: `array_agg(DISTINCT row ORDER BY row)`.
keySet : Sql -> Sql
keySet row = STok (TAgg AggArray) <+> parens (kw KDistinct <~> row <~> kws [KOrder, KBy] <~> row)

-- A probe's violating keys gathered into __keys, each its key columns' composite text.
keysInto : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> List1 SqlIdent -> SelectStmt ar -> Advice -> List Line
keysInto mode pr ks v a =
  let x = wrapAs LocalV a (BodySelect v) in
  underWrapper mode x
    (line (withLifted pr x [] <+> kw KSelect <~> orEmpty (keySet (keyRow LocalV ks)) <~> kw KInto <~> local LocalKeys <~> kw KFrom
      <~> fromWrapped pr x <+> semi))

-- `RAISE EXCEPTION USING <options>;`
raise : List Sql -> Sql
raise opts = kws [KRaise, KException, KUsing] <~> commaSep opts <+> semi

||| `DO 'BEGIN IF <cond> THEN RAISE EXCEPTION USING ...; END IF; END'`: one statement refusing under `state`, naming the
||| constraint `c`, when `cond` (one boolean SELECT) holds. A migration holds the rows its tables already hold to a law
||| by it (Ddl.Alter CheckLaw), refusing by the name a write's own probe of that law refuses by.
export
refuseWhen : Sql -> SqlState -> SqlIdent -> Sql
refuseWhen cond state c =
  kw KDo <~> esc (EscSql (kw KBegin <+> nl
    <+> block (line (kw KIf <~> parens cond <~> kw KThen)
      ++ deeper (line (raise [ assign (kw KErrcode) (plain (PlainState state)), assign (kw KConstraint) (esc (EscIdent c))
                             , assign (kw KMessage) (esc (EscIdent c)) ]))
      ++ endIf)
    <+> kw KEnd))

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

-- Wrap a check in `IF cardinality(p__a) > 0 OR ... THEN ... END IF;` when `guard` is non-empty, skipping execution and
-- cold-start SPI planning of unused judges and probes over empty split-read/delta arrays.
guardedBy : (pr : Fin ar -> (Sql, SqlPrec)) -> List (Fin ar) -> List Line -> List Line
guardedBy _ [] body = body
guardedBy pr ks body =
  let cond = sepBy (sp <+> kw KOr <+> sp) (map (\k => cardinality (fst (pr k)) <~> op OpGt <~> nat 0) ks) in
  line (kw KIf <~> cond <~> kw KThen) ++ deeper body ++ endIf

-- Wrap a statement or check in `IF cardinality(p__a) > 0 OR ... THEN <body...> ELSE <onSkip...> END IF;`
-- (used when a skipped DML statement still needs to zero its `RowCountInto` variable).
guardedOrElse : (pr : Fin ar -> (Sql, SqlPrec)) -> List (Fin ar) -> List Line -> List Line -> List Line
guardedOrElse _ [] body _ = body
guardedOrElse pr ks body [] = guardedBy pr ks body
guardedOrElse pr ks body onSkip =
  let cond = sepBy (sp <+> kw KOr <+> sp) (map (\k => cardinality (fst (pr k)) <~> op OpGt <~> nat 0) ks) in
  line (kw KIf <~> cond <~> kw KThen) ++ deeper body ++ line (kw KElse) ++ deeper onSkip ++ endIf

-- Guard a check by a `CheckGuard`:
-- - `GuardRowCountLt rcVar arr`: `IF rcVar < cardinality(arr) THEN ... END IF;`
-- - `GuardNonEmpty ks`: `IF cardinality(k1) > 0 OR ... THEN ... END IF;`
-- - `GuardDefault`: fall back to `fallback` (for `PlCheck`/`RunCheck`: `cardinality > 1` on dup checks, else `stmtNonEmptyGuard`).
applyCheckGuard : (pr : Fin ar -> (Sql, SqlPrec)) -> CheckGuard ar -> List Line -> List Line
applyCheckGuard pr (GuardRowCountLt rcVar arr) body =
  line (kw KIf <~> ident rcVar <~> op OpLt <~> cardinality (fst (pr arr)) <~> kw KThen) ++ deeper body ++ endIf
applyCheckGuard pr (GuardNonEmpty ks) body = guardedBy pr ks body
applyCheckGuard _ GuardDefault body = body

checkLines : AdviceMode -> (isLocal : Fin ar -> Bool) -> (fillGroup : Fin ar -> Maybe Nat) -> (pr : Fin ar -> (Sql, SqlPrec)) -> CheckGuard ar -> CheckSpec ev ar -> List Line
checkLines mode _ _ pr _ (MkCheckSpec (OutcomeArmCheck fire) c _ v a) =
  let cond = case fire of
        FireWhenPresent => kw KFound
        FireWhenAbsent => kws [KNot, KFound] in
  advised mode (adviceOf a) (line (kw KOpen <~> local LocalP <~> kws [KNo, KScroll, KFor] <~> selectWith pr v <+> semi))
    ++ line (kw KFetch <~> local LocalP <~> kw KInto <~> local LocalR <+> semi)
    ++ line (kw KIf <~> cond <~> kw KThen)
    ++ deeper (line (kw KClose <~> local LocalP <+> semi)
         ++ line (raise [ assign (kw KErrcode) (plain (PlainState SqlOutcomeRefused))
                        , assign (kw KConstraint) (esc (EscIdent c))
                        , assign (kw KMessage) (esc (EscIdent c)) ]))
    ++ endIf
    ++ line (kw KClose <~> local LocalP <+> semi)
checkLines mode _ fillGroup pr guard (MkCheckSpec st c ks v a) =
  let body = keysInto mode pr ks v (adviceOf a) ++ refuseAny LocalKeys (checkSqlstate st) c in
  case guard of
    GuardRowCountLt _ _ => applyCheckGuard pr guard body
    GuardNonEmpty gks => guardedBy pr gks body
    GuardDefault => case singleUnnestGroupDup fillGroup v of
      Just k =>
        line (kw KIf <~> cardinality (fst (pr k)) <~> op OpGt <~> nat 1 <~> kw KThen) ++ deeper body ++ endIf
      Nothing =>
        guardedBy pr (stmtNonEmptyGuard (const True) fillGroup v) body

-- A function's closing check: one it runs itself, or its law's judge called over the body's parameters, its keys
-- refused alike.
fnCheckLines : AdviceMode -> (isLocal : Fin ar -> Bool) -> (fillGroup : Fin ar -> Maybe Nat) -> (pr : Fin ar -> (Sql, SqlPrec)) -> FnCheck ev ar -> List Line
fnCheckLines mode isLocal fillGroup pr (RunCheck g k) = checkLines mode isLocal fillGroup pr g k
fnCheckLines _ _ _ pr (JudgeCheck guard st c call) =
  applyCheckGuard pr guard (line (local LocalKeys <~> pu PAssign <~> exprSql pr call <+> semi) ++ refuseAny LocalKeys (checkSqlstate st) c)

-- A body parameter's name, `p_k` for `$k`: a split read's local is named so (and a function parameter is too).
paramVar : Fin ar -> Sql
paramVar k = ident (spell (ParamName (cast (S (finToNat k)))))

-- A split read's fill: every column's values gathered into its local in one statement, so the locals stand row for row.
-- For top-level fills (`inLoop = False`), locals start as `'{}'` from DECLARE; when `stmtNonEmptyGuard` proves all
-- required input arrays are empty, the entire SELECT is skipped.
fillLines : AdviceMode -> Bool -> (Fin ar -> Bool) -> (Fin ar -> Maybe Nat) -> (pr : Fin ar -> (Sql, SqlPrec)) -> SplitFill ev ar -> List Line
fillLines mode inLoop isTextLocal fillGroup pr f =
  let x = wrapAs LocalC (adviceOf (advice f)) (BodySelect (query f))
      ks = forget (into f)
      vs = map paramVar ks
      stmt = underWrapper mode x
        (line (withLifted pr x [] <+> kw KSelect
             <~> commaSep (map (\k =>
                   let colRef = local LocalC <+> pu PDot <+> paramVar k
                       elemExpr = if isTextLocal k then castTo colRef (TyBuiltin TText) else colRef in
                   orEmpty (STok (TAgg AggArray) <+> parens elemExpr)) ks)
             <~> kw KInto <~> commaSep vs
             <~> kw KFrom <~> fromWrapped pr x <+> parens (commaSep vs) <+> semi)) in
  if inLoop then stmt else guardedBy pr (stmtNonEmptyGuard (const True) fillGroup (query f)) stmt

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
isNative (PlKeyed _ _ _ _ _ (_ :: _)) = True
isNative _ = False

isKeyed : PlStmt ev ar -> Bool
isKeyed (PlKeyed _ _ _ _ _ _) = True
isKeyed _ = False

isPreStateArm : PlStmt ev ar -> Bool
isPreStateArm (PlCheck _ (MkCheckSpec (OutcomeArmCheck _) _ _ _ _)) = True
isPreStateArm _ = False

isCommittedArm : PlStmt ev ar -> Bool
isCommittedArm (PlRun _ _ (OutcomeArmInto _ _ _)) = True
isCommittedArm _ = False

-- An update or delete by key: its statement run once, the keys of each reason gathered (each a set, sorted), then the
-- unheld keys' refusal, then the doubled keys'.
keyedLines : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> Advice -> SqlBody ar -> SqlIdent -> List1 SqlIdent -> SqlIdent -> List Line
keyedLines mode pr a b r ks c =
  let x = wrapAs LocalC a b
      gather = \n => orEmpty (keySet (keyRow LocalC ks) <~> kw KFilter
                       <~> parens (kw KWhere <~> assign (local LocalC <+> pu PDot <+> ident r) (nat (keyedFailureCode n)))) in
  underWrapper mode x
    (line (withLifted pr x [] <+> kw KSelect <~> commaSep [gather KeyUnheld, gather KeyTwice] <~> kw KInto <~> commaSep [local LocalKeys, local LocalTwice]
        <~> kw KFrom <~> fromWrapped pr x <+> semi))
    ++ refuseAny LocalKeys (checkSqlstate (KeyRefused KeyUnheld)) c
    ++ refuseAny LocalTwice (checkSqlstate (KeyRefused KeyTwice)) c

-- A natively checked statement's block: the statement, and on one of its refusals' conditions, the refusal naming the
-- raised constraint (IF on the first, ELSIF on each after); any other constraint's error re-raised as it came.
nativeLines : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> List Line -> List1 (NativeRefusal ev ar) -> List Line
nativeLines mode pr run (r ::: rs) =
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
        ++ deeper (deeper (keysInto mode pr ks v (adviceOf a) ++ raiseKeys (conditionSqlstate cond) c LocalKeys))
    arm k (JudgeNativeRefusal cond c call) =
      deeper (line (kw k <~> assign (local LocalConstraint) (esc (EscIdent c)) <~> kw KThen))
        ++ deeper (deeper (line (local LocalKeys <~> pu PAssign <~> exprSql pr call <+> semi) ++ raiseKeys (conditionSqlstate cond) c LocalKeys))
-- Guard an INSERT/DML statement whose `bodyNonEmptyGuard` proves 0 input rows when its arrays are empty,
-- zeroing any `RowCountInto` variable on the skipped branch.
guardedDml : (pr : Fin ar -> (Sql, SqlPrec)) -> (Fin ar -> Maybe Nat) -> SqlBody ar -> Capture -> List Line -> List Line
guardedDml pr fillGroup s cap body = case cap of
  NoCapture => guardedBy pr (bodyNonEmptyGuard fillGroup s) body
  AppendColumns _ => guardedBy pr (bodyNonEmptyGuard fillGroup s) body
  RowCountInto v => guardedOrElse pr (bodyNonEmptyGuard fillGroup s) body (line (ident v <~> pu PAssign <~> nat 0 <+> semi))
  ExactlyInto _ => body
  OutcomeArmInto _ _ _ => body

mutual
  stmtLines : AdviceMode -> Bool -> (isLocal : Fin ar -> Bool) -> (isTextLocal : Fin ar -> Bool) -> (isTextIdent : SqlIdent -> Bool) -> (fillGroup : Fin ar -> Maybe Nat) -> (pr : Fin ar -> (Sql, SqlPrec)) -> PlStmt ev ar -> List Line
  stmtLines mode _ _ _ isTextIdent fillGroup pr (PlRun s a c) =
    guardedDml pr fillGroup s c (runLines mode isTextIdent pr (adviceOf a) s c)
  stmtLines _ _ _ _ _ _ pr (PlAssign v e) = line (ident v <~> pu PAssign <~> exprSql pr e <+> semi)
  stmtLines mode _ _ _ isTextIdent fillGroup pr (PlNative s a c rs) =
    guardedDml pr fillGroup s c (nativeLines mode pr (runLines mode isTextIdent pr (adviceOf a) s c) rs)
  stmtLines mode _ isLocal _ _ fillGroup pr (PlCheck g c) = checkLines mode isLocal fillGroup pr g c
  stmtLines _ _ _ _ _ _ pr (PlJudgeCheck g st c call) =
    applyCheckGuard pr g (line (local LocalKeys <~> pu PAssign <~> exprSql pr call <+> semi) ++ refuseAny LocalKeys (checkSqlstate st) c)
  stmtLines mode _ _ _ _ fillGroup pr (PlKeyed b a r ks c []) =
    guardedBy pr (keyedNonEmptyGuard fillGroup b) (keyedLines mode pr (adviceOf a) b r ks c)
  stmtLines mode _ _ _ _ fillGroup pr (PlKeyed b a r ks c (r0 :: rs)) =
    guardedBy pr (keyedNonEmptyGuard fillGroup b) (nativeLines mode pr (keyedLines mode pr (adviceOf a) b r ks c) (r0 ::: rs))
  stmtLines mode inLoop _ isTextLocal _ fillGroup pr (PlFill f) = fillLines mode inLoop isTextLocal fillGroup pr f
  stmtLines mode _ isLocal isTextLocal isTextIdent fillGroup pr (PlLoop (h ::: hs) (MkLoopExit x _) t) =
    line (kw KLoop)
      ++ deeper (stmtLines mode True isLocal isTextLocal isTextIdent fillGroup pr h ++ stmtsLines mode True isLocal isTextLocal isTextIdent fillGroup pr hs ++ line (kws [KExit, KWhen] <~> exprSql pr x <+> semi) ++ stmtsLines mode True isLocal isTextLocal isTextIdent fillGroup pr t)
      ++ line (kws [KEnd, KLoop] <+> semi)
  stmtLines _ _ _ _ _ _ pr (PlMaintainCall call) = line (kw KPerform <~> exprSql pr call <+> semi)

  stmtsLines : AdviceMode -> Bool -> (isLocal : Fin ar -> Bool) -> (isTextLocal : Fin ar -> Bool) -> (isTextIdent : SqlIdent -> Bool) -> (fillGroup : Fin ar -> Maybe Nat) -> (pr : Fin ar -> (Sql, SqlPrec)) -> List (PlStmt ev ar) -> List Line
  stmtsLines _ _ _ _ _ _ _ [] = []
  stmtsLines mode inLoop isLocal isTextLocal isTextIdent fillGroup pr (s :: ss) =
    stmtLines mode inLoop isLocal isTextLocal isTextIdent fillGroup pr s ++ stmtsLines mode inLoop isLocal isTextLocal isTextIdent fillGroup pr ss

modeFlag : AdvisoryMode -> Sql
modeFlag LockExclusive = kw KTrue
modeFlag LockShared = kw KFalse

rankArm : LockKey -> Sql
rankArm (MkLockKey _ _ m q) =
  kw KSelect <~> localDot LocalL LocalId <~> kw KAs <~> local LocalId <+> pu PComma <~> modeFlag m <~> kw KAs <~> local LocalX
    <~> kw KFrom <~> parens (selectSql q) <~> kw KAs <~> local LocalL <+> parens (local LocalId)

-- Merge identical lock SELECT arms within one tier, keeping LockExclusive whenever any duplicate arm requests exclusive mode.
coalesceLocks : List LockKey -> List LockKey
coalesceLocks = go []
  where
    stronger : AdvisoryMode -> AdvisoryMode -> AdvisoryMode
    stronger LockExclusive _ = LockExclusive
    stronger _ LockExclusive = LockExclusive
    stronger LockShared LockShared = LockShared

    insertArm : LockKey -> List (String, LockKey) -> List (String, LockKey)
    insertArm lk [] = [(render (selectSql lk.keys), lk)]
    insertArm lk ((kSql, cur) :: rest) =
      let s = render (selectSql lk.keys) in
      if s == kSql
        then (kSql, MkLockKey cur.tier cur.rank (stronger cur.mode lk.mode) cur.keys) :: rest
        else (kSql, cur) :: insertArm lk rest

    go : List (String, LockKey) -> List LockKey -> List LockKey
    go acc [] = map snd acc
    go acc (x :: xs) = go (insertArm x acc) xs

-- A single-row scalar lock SELECT (`SELECT <expr>` with no FROM, WHERE, CTEs, GROUP BY, or UNION): guaranteed to
-- produce exactly 1 lock id, so it lowers directly to one `PERFORM pg_advisory_xact_lock[_shared](<expr>);`.
singleLockExpr : SelectStmt 0 -> Maybe (SqlExpr 0 NotNull)
singleLockExpr (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr e _ ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset) = Just e
singleLockExpr _ = Nothing

tierNeedsLoop : List LockKey -> Bool
tierNeedsLoop [] = False
tierNeedsLoop ks = case coalesceLocks ks of
  [] => False
  [MkLockKey _ _ _ q] => case singleLockExpr q of { Just _ => False; Nothing => True }
  _ => True

needsLockLoop : LockStatement ev dp -> Bool
needsLockLoop (MkLockStatement ks _ _ _) =
  let t1 = filter (\k => k.tier == LockTierBase) ks
      t2 = filter (\k => k.tier == LockTierUnique) ks in
  tierNeedsLoop t1 || tierNeedsLoop t2

needsTierCount : LockStatement ev dp -> Bool
needsTierCount (MkLockStatement ks _ _ _) =
  let t1 = filter (\k => k.tier == LockTierBase) ks
      t2 = filter (\k => k.tier == LockTierUnique) ks in
  tierNeedsLoop t1 && not (isNil t2)

-- Split an int8 lock id into two signed int4 halves via big-endian int8send + substr::int4 (bijective across all 2^64
-- int8 values, never overflowing int4) for PostgreSQL's Tier-2 `(int4, int4)` advisory lock namespace (`objsubid = 2`).
advisoryCall : LockTier -> AdvisoryMode -> Sql -> Sql
advisoryCall LockTierBase m idSql =
  let fn = case m of { LockExclusive => FnAdvisoryXactLock; LockShared => FnAdvisoryXactLockShared } in
  catalogFn fn <+> parens idSql
advisoryCall LockTierUnique m idSql =
  let fn = case m of { LockExclusive => FnAdvisoryXactLock; LockShared => FnAdvisoryXactLockShared }
      sent = catalogFn FnInt8Send <+> parens idSql
      hi = castTo (catalogFn FnSubstr <+> parens (commaSep [sent, nat 1, nat 4])) (TyBuiltin TInt4)
      lo = castTo (catalogFn FnSubstr <+> parens (commaSep [sent, nat 5, nat 4])) (TyBuiltin TInt4) in
  catalogFn fn <+> parens (commaSep [hi, lo])

-- Every id once, in its strongest requested mode, in id order alone within each tier (Tier 1 `bigint` strictly before
-- Tier 2 `(int4, int4)`). Admitted first: the window counts every distinct id before the first is locked, and a call
-- past its transaction's share of the lock table (`max_locks_per_transaction`) by its ids and `reserve` (plus any Tier-1
-- count when running Tier 2) is refused GZ005 holding no further advisory lock.
lockLines : AdviceMode -> LockStatement ev dp -> List Line
lockLines _ (MkLockStatement [] _ _ _) = []
lockLines mode (MkLockStatement ks reserve a _) =
  let t1 = coalesceLocks (filter (\k => k.tier == LockTierBase) ks)
      t2 = coalesceLocks (filter (\k => k.tier == LockTierUnique) ks) in
  case (t1, t2) of
    ([], []) => []
    (arms1, []) => emitTier LockTierBase (nat reserve) Nothing arms1
    ([], arms2) => emitTier LockTierUnique (nat reserve) Nothing arms2
    ([MkLockKey _ _ m q], arms2) => case singleLockExpr q of
      Just e =>
        emitScalar LockTierBase m e (nat (S reserve))
          ++ emitTier LockTierUnique (nat (S reserve)) Nothing arms2
      Nothing =>
        emitLoop LockTierBase (nat reserve) (Just LocalT) [MkLockKey LockTierBase 0 m q]
          ++ emitTier LockTierUnique (local LocalT <~> op OpAdd <~> nat reserve) Nothing arms2
    (arms1, arms2) =>
      emitLoop LockTierBase (nat reserve) (Just LocalT) arms1
        ++ emitTier LockTierUnique (local LocalT <~> op OpAdd <~> nat reserve) Nothing arms2
  where
    emitScalar : LockTier -> AdvisoryMode -> SqlExpr 0 NotNull -> Sql -> List Line
    emitScalar tier m e takingConst =
      advised mode a $
        line (kw KIf <~> takingConst <~> op OpGt
             <~> castTo (kw KCurrentSetting <+> parens (plain (PlainSetting MaxLocksPerTransaction))) (TyBuiltin TInt4) <~> kw KThen)
          ++ deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlLockShareExceeded))
                                 , assign (kw KMessage) (plain (PlainMessage LockShareExceeded))
                                 , assign (kw KDetail) (castTo (parens takingConst) (TyBuiltin TText)) ]))
          ++ endIf
          ++ line (kw KPerform <~> advisoryCall tier m (exprSql bare e) <+> semi)

    emitLoop : LockTier -> Sql -> Maybe FixedObj -> List LockKey -> List Line
    emitLoop tier baseReserve saveCount arms =
      let taking = localDot LocalLock LocalN <~> op OpAdd <~> baseReserve
          saveLine = case saveCount of
            Nothing => []
            Just v => deeper (line (assign (local v) (localDot LocalLock LocalN) <+> semi)) in
      advised mode a $
        line (kw KFor <~> local LocalLock <~> kw KIn <~> kw KSelect
          <~> commaSep [ localDot LocalD LocalId, localDot LocalD LocalX
                       , kw KCount <+> parens (pu PStar) <~> kw KOver <~> parens neutral <~> kw KAs <~> local LocalN ]
          <~> kw KFrom <~> parens (kws [KSelect, KDistinct, KOn] <~> parens (localDot LocalK LocalId)
            <~> commaSep [localDot LocalK LocalId, localDot LocalK LocalX] <~> kw KFrom
            <~> parens (sepBy (sp <+> kws [KUnion, KAll] <+> sp) (map rankArm arms)) <~> kw KAs <~> local LocalK
            <~> kws [KOrder, KBy] <~> commaSep [localDot LocalK LocalId, localDot LocalK LocalX <~> kw KDesc])
          <~> kw KAs <~> local LocalD <~> kws [KOrder, KBy] <~> localDot LocalD LocalId <~> kw KLoop)
        ++ deeper (line (kw KIf <~> taking <~> op OpGt
             <~> castTo (kw KCurrentSetting <+> parens (plain (PlainSetting MaxLocksPerTransaction))) (TyBuiltin TInt4) <~> kw KThen))
        ++ deeper (deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlLockShareExceeded))
                                       , assign (kw KMessage) (plain (PlainMessage LockShareExceeded))
                                       , assign (kw KDetail) (castTo (parens taking) (TyBuiltin TText)) ])))
        ++ deeper endIf
        ++ saveLine
        ++ deeper (line (kw KIf <~> localDot LocalLock LocalX <~> kw KThen
          <~> kw KPerform <~> advisoryCall tier LockExclusive (localDot LocalLock LocalId) <+> semi
          <~> kw KElse <~> kw KPerform <~> advisoryCall tier LockShared (localDot LocalLock LocalId) <+> semi
          <~> kws [KEnd, KIf] <+> semi))
        ++ line (kws [KEnd, KLoop] <+> semi)

    emitTier : LockTier -> Sql -> Maybe FixedObj -> List LockKey -> List Line
    emitTier _ _ _ [] = []
    emitTier tier baseReserve saveCount [MkLockKey _ r m q] = case singleLockExpr q of
      Just e =>
        -- Preserve exact single-scalar SQL (`4::text` rather than `(4)::text`) for Tier-1-only single locks.
        case (tier, saveCount) of
          (LockTierBase, Nothing) =>
            let takingConst = nat (S reserve) in
            advised mode a $
              line (kw KIf <~> takingConst <~> op OpGt
                   <~> castTo (kw KCurrentSetting <+> parens (plain (PlainSetting MaxLocksPerTransaction))) (TyBuiltin TInt4) <~> kw KThen)
                ++ deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlLockShareExceeded))
                                       , assign (kw KMessage) (plain (PlainMessage LockShareExceeded))
                                       , assign (kw KDetail) (castTo takingConst (TyBuiltin TText)) ]))
                ++ endIf
                ++ line (kw KPerform <~> advisoryCall tier m (exprSql bare e) <+> semi)
          _ => emitScalar tier m e (nat 1 <~> op OpAdd <~> baseReserve)
      Nothing => emitLoop tier baseReserve saveCount [MkLockKey tier r m q]
    emitTier tier baseReserve saveCount arms = emitLoop tier baseReserve saveCount arms

declLines : (SqlIdent, SqlType) -> List Line
declLines (v, t@(TyArray _)) = line (ident v <~> sqlType t <~> pu PAssign <~> plain PlainEmptyArray <+> semi)
declLines (v, t) = line (ident v <~> sqlType t <+> semi)

-- One statement's rows answered into OUT arrays in a single SQL statement via `array_agg` over an OFFSET 0 fenced
-- subquery (exact `fillLines` pattern: preserves query row order, coalesces empty results to `'{}'`, casts array-typed
-- columns to `::text`, and eliminates PL/pgSQL `OPEN/FETCH/LOOP` cursor and O(n^2) array concatenation overhead).
answeredLines : AdviceMode -> (pr : Fin n -> (Sql, SqlPrec)) -> (q : SelectStmt n) -> Advised ev (BodySelect q) -> List1 (SqlIdent, SqlIdent, SqlType) -> List Line
answeredLines mode pr q a cs =
  let x = wrapAs LocalC (adviceOf a) (BodySelect q)
      items = forget cs
      vs = map (\(_, v, _) => ident v) items in
  underWrapper mode x
    (line (withLifted pr x [] <+> kw KSelect
         <~> commaSep (map (\(_, v, t) =>
               let colRef = local LocalC <+> pu PDot <+> ident v
                   elemExpr = case t of
                                TyArray _ => castTo colRef (TyBuiltin TText)
                                _ => colRef in
               orEmpty (STok (TAgg AggArray) <+> parens elemExpr)) items)
         <~> kw KInto <~> commaSep vs
         <~> kw KFrom <~> fromWrapped pr x <+> parens (commaSep vs) <+> semi))

-- A read-back child's parameter as its statement reads it: the function's own (`pr`), or its parent's OUT array.
childParam : (pr : Fin ar -> (Sql, SqlPrec)) -> Vect w (ChildBind ar) -> Fin w -> (Sql, SqlPrec)
childParam pr bs k = case index k bs of
  OwnParam j => pr j
  ParentArray v => (ident v, PAtom)

mutual
  -- A read-back child answered after its parent's rows, then its own children, each after it.
  childLines : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> BackChild ev ar -> List Line
  childLines mode pr (MkBackChild _ q a bs cs kids) = answeredLines mode (childParam pr bs) q a cs ++ childrenLines mode pr kids

  childrenLines : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> List (BackChild ev ar) -> List Line
  childrenLines _ _ [] = []
  childrenLines mode pr (k :: ks) = childLines mode pr k ++ childrenLines mode pr ks

-- One read-back answered: its rows (answeredLines), then its children, each over the rows before it.
backLines : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> BackOut ev ar -> List Line
backLines mode pr (MkBackOut q a cs kids) = answeredLines mode pr q a cs ++ childrenLines mode pr kids

-- The answer: a write's every read-back's arrays, then the commit mark (reading `pg_current_xact_id_if_assigned()` so
-- 0-row idempotent replays allocate zero XIDs), then RETURN of the OUT parameters' one row; a load apply's query,
-- returned as its table.
resultLines : AdviceMode -> (pr : Fin ar -> (Sql, SqlPrec)) -> PlResult ev ar -> List Line
resultLines mode pr (ReturnsOut bs) =
  concatMap (backLines mode pr) bs
    ++ line (ident markOut <~> pu PAssign <~> kw KCoalesce <+> parens (commaSep [catalogFn FnPgCurrentXactIdIfAssigned <+> parens neutral, castTo (plain PlainZero) (TyBuiltin TXid8)]) <+> semi)
    ++ line (kw KReturn <+> semi)
resultLines mode pr (ReturnsTable _ q a) =
  advised mode (adviceOf a) (line (kws [KReturn, KQuery] <~> selectWith pr q <+> semi)) ++ line (kw KReturn <+> semi)

-- One relation parameter's row array checked: one-dimensional first (array_position refuses a multidimensional array
-- with its own error), then no row NULL nor holding a NULL column (`NOT (__e IS NOT NULL)`: a row value IS NOT NULL
-- only where every column is), short-circuiting empty arrays via `cardinality(x) > 0`.
guardLines : RowsGuard -> List Line
guardLines (MkRowsGuard x) =
  line (kw KIf <~> kw KCoalesce <+> parens (commaSep [kw KArrayNdims <+> parens (ident x), nat 1]) <~> op OpNeq <~> nat 1
      <~> kw KThen)
    ++ refuse ++ endIf
    ++ line (kw KIf <~> cardinality (ident x) <~> op OpGt <~> nat 0 <~> kw KAnd <~> kw KExists
         <~> parens (kws [KSelect, KFrom] <~> kw KPgCatalog <+> pu PDot <+> kw KUnnest <+> parens (ident x) <~> kw KAs
               <~> local LocalE <~> kw KWhere <~> kw KNot <~> parens (local LocalE <~> kws [KIs, KNot, KNull]))
         <~> kw KThen)
    ++ refuse ++ endIf
  where
    refuse : List Line
    refuse =
      deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlInvalidParameterValue))
                          , assign (kw KMessage) (plain (PlainMessage ArraysNotOneRow)) ]))

-- A pattern guard's sources, each refused 23514 under its constraint where it restates its options or ARE refuses it.
eachSource : PatternGuard -> Bool
eachSource g = case g.shape of { EachSource _ => True; OneSource => False }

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
patternLines (MkPatternGuard v (EachSource col) m c) =
  line (kw KFor <~> local LocalX <~> kw KIn <~> kw KSelect <~> local LocalE <+> pu PDot <+> ident col <~> kw KFrom <~> kw KPgCatalog
        <+> pu PDot <+> kw KUnnest <+> parens (ident v) <~> kw KAs <~> local LocalE <~> kw KLoop)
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

-- A body parameter as its statements read it: the function's own parameter `$j`, or a local `p_k` (unpacked from a
-- composite bundle argument or filled by a split read).
bodyParam : Vect ar (BodyParam args) -> Fin ar -> (Sql, SqlPrec)
bodyParam bs k = case index k bs of
  FromArg j => (dollar j, PAtom)
  FromBundle _ _ _ => (paramVar k, PAtom)
  FromLocal _ _ => (paramVar k, PAtom)

-- Each local the body declares: a bundled sent parameter initialized from its composite argument's attribute
-- (`($j).<field>`), or a split read's empty array.
localDecls : Vect ar (BodyParam args) -> List Line
localDecls = go id
  where
    go : (Fin n -> Fin ar) -> Vect n (BodyParam args) -> List Line
    go _ [] = []
    go at (FromLocal t _ :: bs) = line (paramVar (at FZ) <~> sqlType t <~> pu PAssign <~> plain PlainEmptyArray <+> semi) ++ go (at . FS) bs
    go at (FromBundle j f t :: bs) = line (paramVar (at FZ) <~> sqlType t <~> pu PAssign <~> parens (dollar j) <+> pu PDot <+> ident f <+> semi) ++ go (at . FS) bs
    go at (FromArg _ :: bs) = go (at . FS) bs

textLocalIdents : Vect ar (BodyParam args) -> List SqlIdent
textLocalIdents = go id
  where
    go : (Fin n -> Fin ar) -> Vect n (BodyParam args) -> List SqlIdent
    go _ [] = []
    go at (FromLocal _ True :: bs) = spell (ParamName (cast (S (finToNat (at FZ))))) :: go (at . FS) bs
    go at (_ :: bs) = go (at . FS) bs

-- Each distinct composite bundle argument referenced by `binds`, checked whole before any gate, guard, pattern, fill,
-- lock or statement: `NOT ($j IS NOT NULL)` holds whenever the bundle itself or any attribute of it is NULL, closing
-- PostgreSQL's allowance of NULL inside composite attributes of NOT NULL domains.
bundleGuards : Vect ar (BodyParam args) -> List Line
bundleGuards bs = concatMap one (nub (collect bs))
  where
    collect : Vect n (BodyParam args) -> List (Fin args)
    collect [] = []
    collect (FromBundle j _ _ :: rest) = j :: collect rest
    collect (_ :: rest) = collect rest
    one : Fin args -> List Line
    one j =
      line (kw KIf <~> kw KNot <~> parens (dollar j <~> kws [KIs, KNot, KNull]) <~> kw KThen)
        ++ deeper (line (raise [ assign (kw KErrcode) (plain (PlainState SqlInvalidParameterValue))
                               , assign (kw KMessage) (plain (PlainMessage BundleNull)) ]))
        ++ endIf

||| A PL/pgSQL body, `DECLARE … BEGIN … END`: the claims entry and the READ COMMITTED guard (SQLSTATE 25Z01) first,
||| then the composite bundle guards (22023), the program's gates (GZ004), the split reads' fills it runs before the lock statement, the lock statement, the statements, each under its own advice (when AdviceOn), the set-wise checks, and the result.
export
fnBodySql : AdviceMode -> Vect ar (BodyParam args) -> FnBody ev dp ar -> Sql
fnBodySql mode binds (MkFnBody ds gates gs pgs rs lk ss cs res) =
  let (armStmts, bodyStmts) = partition isCommittedArm ss
      needsCursor = anyStmt isPreStateArm bodyStmts || not (isNil armStmts)
      fg = fillGroupOf rs bodyStmts in
  kw KDeclare <+> nl
    <+> block (line (local LocalKeys <~> sqlType (TyArray (TyBuiltin TText)) <~> pu PAssign <~> plain PlainEmptyArray <+> semi)
      ++ (if needsLockLoop lk then line (local LocalLock <~> kw KRecord <+> semi) else [])
      ++ (if needsTierCount lk then line (local LocalT <~> builtin TInt8 <~> pu PAssign <~> nat 0 <+> semi) else [])
      ++ line (local LocalDiscard <~> kw KBigint <+> semi)
      ++ (if needsCursor then line (local LocalR <~> kw KRecord <+> semi) ++ line (local LocalP <~> pgCatalog KRefcursor <+> semi) else [])
      ++ (if anyStmt isNative bodyStmts then line (local LocalConstraint <~> builtin TText <+> semi) else [])
      ++ (if any eachSource pgs then line (local LocalX <~> builtin TText <+> semi) else [])
      ++ (if anyStmt isKeyed bodyStmts then line (local LocalTwice <~> sqlType (TyArray (TyBuiltin TText)) <~> pu PAssign <~> plain PlainEmptyArray <+> semi) else [])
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
      ++ bundleGuards binds
      ++ gateLines pr gates
      ++ concatMap guardLines gs
      ++ concatMap patternLines pgs
      ++ concatMap (fillLines mode False (isTextLocalParam binds) fg pr) rs
      ++ lockLines mode lk
      ++ stmtsLines mode False (isLocalParam binds) (isTextLocalParam binds) (\v => elem v (textLocalIdents binds)) fg pr bodyStmts
      ++ concatMap (fnCheckLines mode (isLocalParam binds) fg pr) cs
      ++ armInitLines armStmts
      ++ stmtsLines mode False (isLocalParam binds) (isTextLocalParam binds) (\v => elem v (textLocalIdents binds)) fg pr armStmts
      ++ armEpilogueLines armStmts
      ++ resultLines mode pr res)
    <+> kw KEnd
  where
    armOutVars : List (PlStmt ev ar) -> List SqlIdent
    armOutVars = concatMap (\s => case s of
      PlRun _ _ (OutcomeArmInto _ _ cs) => map (\(_, v, _) => v) cs
      _ => [])

    -- Initialize every committed arm OUT array column to '{}' before evaluating arms, and coalesce every committed arm
    -- OUT array column to '{}' in one epilogue immediately before resultLines' sole RETURN so no column is ever NULL.
    armInitLines : List (PlStmt ev ar) -> List Line
    armInitLines xs = concatMap (\v => line (ident v <~> pu PAssign <~> plain PlainEmptyArray <+> semi)) (armOutVars xs)

    armEpilogueLines : List (PlStmt ev ar) -> List Line
    armEpilogueLines xs =
      concatMap (\v => line (ident v <~> pu PAssign <~> kw KCoalesce <+> parens (commaSep [ident v, plain PlainEmptyArray]) <+> semi)) (armOutVars xs)
    -- each `$k` as `binds` says it is
    pr : Fin ar -> (Sql, SqlPrec)
    pr = bodyParam binds

export
printFnBody : AdviceMode -> Vect ar (BodyParam args) -> FnBody ev dp ar -> String
printFnBody mode binds b = render (fnBodySql mode binds b)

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

||| A stored relation's maintenance body (Ddl.Function's MaintainSource), `DECLARE … BEGIN … EXCEPTION … END`: each
||| statement run under its own advice, keeping what its capture keeps (a kernel's RETURNING appended to the captured
||| rows' arrays), then each row hook performed over its arrays. The arrays are declared bare and set empty right after
||| the first statement, the reached keys' locks, which runs under no advice: an initializer in DECLARE would be planned
||| under the advice of the statement calling the function, whose items it cannot match; its parameters the function's own
||| (`$1` …), then its arrays by name; any error it raises is raised again under its own SQLSTATE (a serialization failure
||| stays one, so its caller retries) with a fixed message, so no error of it carries a row its caller could not read.
export
maintainSql : AdviceMode -> MaintainBody -> Sql
maintainSql mode (MkMaintainBody own arrays stmts hooks) =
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
    run (b, a, c) = runLines mode (const False) param a b c

-- Single-array `unnest($k)` parameter indices required by every row of a non-aggregating `SelectStmt`, plus whether
-- the query contains a `LATERAL` subquery or `UNION` (where short-circuiting empty delta arrays avoids whole-union
-- materialization without altering simple single-probe judges).
mutual
  hasUnionOrLateralFrom : FromItem p -> Bool
  hasUnionOrLateralFrom (FromSubquery Lateral _ _) = True
  hasUnionOrLateralFrom (FromSubquery NonLateral s _) = hasUnionOrLateralStmt s
  hasUnionOrLateralFrom (FromJoin _ l r) = hasUnionOrLateralFrom l || hasUnionOrLateralFrom r
  hasUnionOrLateralFrom _ = False

  hasUnionOrLateralFroms : List (FromItem p) -> Bool
  hasUnionOrLateralFroms [] = False
  hasUnionOrLateralFroms (x :: xs) = hasUnionOrLateralFrom x || hasUnionOrLateralFroms xs

  hasUnionOrLateralCore : SelectCore p -> Bool
  hasUnionOrLateralCore (MkSelectCore _ _ from _ _ _) = hasUnionOrLateralFroms from

  hasUnionOrLateralCtes : List (Cte p) -> Bool
  hasUnionOrLateralCtes [] = False
  hasUnionOrLateralCtes (MkCte _ _ _ (BodySelect s) :: rest) = hasUnionOrLateralStmt s || hasUnionOrLateralCtes rest
  hasUnionOrLateralCtes (MkRecursiveCte _ _ _ _ :: _) = True
  hasUnionOrLateralCtes (_ :: rest) = hasUnionOrLateralCtes rest

  hasUnionOrLateralStmt : SelectStmt p -> Bool
  hasUnionOrLateralStmt (MkSelectStmt ctes (BodySingle core) _ _ _) = hasUnionOrLateralCtes ctes || hasUnionOrLateralCore core
  hasUnionOrLateralStmt (MkSelectStmt _ (BodyUnion _ _ _) _ _ _) = True

  requiredUnnestFrom : List (SqlIdent, List (Fin p)) -> FromItem p -> List (Fin p)
  requiredUnnestFrom _ (FromUnnest (EParam k ::: []) _ _) = [k]
  requiredUnnestFrom cteMap (FromJoin (InnerJoin _) l r) = requiredUnnestFrom cteMap l ++ requiredUnnestFrom cteMap r
  requiredUnnestFrom cteMap (FromJoin CrossJoin l r) = requiredUnnestFrom cteMap l ++ requiredUnnestFrom cteMap r
  requiredUnnestFrom _ (FromSubquery _ s _) = requiredUnnestStmt s
  requiredUnnestFrom cteMap (FromCte name _) = lookupCte name cteMap
  requiredUnnestFrom _ _ = []

  lookupCte : SqlIdent -> List (SqlIdent, List (Fin p)) -> List (Fin p)
  lookupCte _ [] = []
  lookupCte target ((n, ks) :: rest) = if identText n == identText target then ks else lookupCte target rest

  requiredUnnestFroms : List (SqlIdent, List (Fin p)) -> List (FromItem p) -> List (Fin p)
  requiredUnnestFroms _ [] = []
  requiredUnnestFroms cteMap (x :: xs) = requiredUnnestFrom cteMap x ++ requiredUnnestFroms cteMap xs

  noAggExpr : SqlExpr p nullability -> Bool
  noAggExpr (ELit _) = True
  noAggExpr (EParam _) = True
  noAggExpr (ECol _ _) = True
  noAggExpr (EExcluded _) = True
  noAggExpr (EFieldAccess e _) = noAggExpr e
  noAggExpr (ESumArm e _) = noAggExpr e
  noAggExpr (EArrayFirst e) = noAggExpr e
  noAggExpr (EUnOp _ e) = noAggExpr e
  noAggExpr (EBinOp _ a b) = noAggExpr a && noAggExpr b
  noAggExpr (ECast e _) = noAggExpr e
  noAggExpr (EFnCall _ es) = noAggExprs es
  noAggExpr (ECoalesce a b) = noAggExpr a && noAggExpr b
  noAggExpr (EArrayLower e) = noAggExpr e
  noAggExpr (EArrayNdims e) = noAggExpr e
  noAggExpr (EArrayNoNulls _ e) = noAggExpr e
  noAggExpr (EArray _ es) = noAggExprs es
  noAggExpr (ERow (e ::: es)) = noAggExpr e && noAggExprs es
  noAggExpr (EEqAny a b) = noAggExpr a && noAggExpr b
  noAggExpr (EInList e (a ::: as)) = noAggExpr e && noAggExpr a && noAggExprs as
  noAggExpr (EBetween e a b) = noAggExpr e && noAggExpr a && noAggExpr b
  noAggExpr (ELike e a b) = noAggExpr e && noAggExpr a && noAggExpr b
  noAggExpr (EIsNfc e) = noAggExpr e
  noAggExpr _ = False

  noAggExprs : List (SqlExpr p NotNull) -> Bool
  noAggExprs [] = True
  noAggExprs (e :: es) = noAggExpr e && noAggExprs es

  noAggItem : SelectItem p -> Bool
  noAggItem (SelectExpr e _) = noAggExpr e
  noAggItem (SelectTerm (ItemPlain e) _) = noAggExpr e
  noAggItem _ = False

  noAggItemList : List (SelectItem p) -> Bool
  noAggItemList [] = True
  noAggItemList (x :: xs) = noAggItem x && noAggItemList xs

  noAggItems : List1 (SelectItem p) -> Bool
  noAggItems (x ::: xs) = noAggItem x && noAggItemList xs

  requiredUnnestCore : List (SqlIdent, List (Fin p)) -> SelectCore p -> List (Fin p)
  requiredUnnestCore cteMap (MkSelectCore _ items from _ [] NoHaving) =
    if noAggItems items then requiredUnnestFroms cteMap from else []
  requiredUnnestCore _ (MkSelectCore _ _ _ _ [] (HavingExpr _)) = []
  requiredUnnestCore cteMap (MkSelectCore _ _ from _ (_ :: _) _) = requiredUnnestFroms cteMap from

  requiredUnnestCtes : List (Cte p) -> List (SqlIdent, List (Fin p))
  requiredUnnestCtes [] = []
  requiredUnnestCtes (MkCte n _ _ (BodySelect s) :: rest) = (n, requiredUnnestStmt s) :: requiredUnnestCtes rest
  requiredUnnestCtes (_ :: rest) = requiredUnnestCtes rest

  requiredUnnestArms : List (SqlIdent, List (Fin p)) -> List (Fin p) -> List (SelectCore p) -> List (Fin p)
  requiredUnnestArms _ acc [] = acc
  requiredUnnestArms cteMap acc (arm :: rest) =
    let armKs = requiredUnnestCore cteMap arm in
    requiredUnnestArms cteMap (filter (\k => elem k armKs) acc) rest

  requiredUnnestStmt : SelectStmt p -> List (Fin p)
  requiredUnnestStmt (MkSelectStmt ctes (BodySingle core) _ _ _) =
    requiredUnnestCore (requiredUnnestCtes ctes) core
  requiredUnnestStmt (MkSelectStmt ctes (BodyUnion _ c (c1 ::: cs)) _ _ _) =
    let cteMap = requiredUnnestCtes ctes
        ks0 = requiredUnnestCore cteMap c
        ks1 = requiredUnnestCore cteMap c1 in
    requiredUnnestArms cteMap (filter (\k => elem k ks1) ks0) cs

dedupFin : List (Fin p) -> List (Fin p)
dedupFin = go []
  where
    go : List (Fin p) -> List (Fin p) -> List (Fin p)
    go _ [] = []
    go seen (x :: xs) = if elem x seen then go seen xs else x :: go (x :: seen) xs

emptyUnnestGuards : SelectStmt p -> List Line
emptyUnnestGuards v =
  if hasUnionOrLateralStmt v
    then concatMap (\k =>
           line (kw KIf <~> kw KCoalesce <+> parens (commaSep [cardinality (dollar k), nat 0]) <~> op OpEq <~> nat 0 <~> kw KThen)
             ++ deeper (line (kw KReturn <~> castTo (plain PlainEmptyArray) (TyArray (TyBuiltin TText)) <+> semi))
             ++ endIf)
           (dedupFin (requiredUnnestStmt v))
    else []

||| A law's judge's body (Ddl.Function's JudgeSource), `DECLARE … BEGIN … END`: its violation query under its plan's
||| advice (when AdviceOn), binding the judge's own parameters (`$1` …), its violating keys' texts gathered as a write's check gathers them
||| and answered (none: `{}`). No subtransaction: a law's terms are total, so its query raises nothing of a row.
export
judgeSql : AdviceMode -> SelectStmt p -> Advice -> List1 SqlIdent -> Sql
judgeSql mode v a ks =
  kw KDeclare <+> nl
    <+> block (line (local LocalKeys <~> sqlType (TyArray (TyBuiltin TText)) <+> semi))
    <+> kw KBegin <+> nl
    <+> block (emptyUnnestGuards v ++ keysInto mode bare ks v a ++ line (kw KReturn <~> local LocalKeys <+> semi))
    <+> kw KEnd

||| A stored relation's maintenance call helper body (Ddl.Function's MaintainCallSource), `DECLARE … BEGIN … EXCEPTION …
||| END`: runs the affected-key discovery query and its maintenance function call under its plan's advice (when
||| AdviceOn), binding the helper's own parameters (`$1` …); any error raised is sanitized with its SQLSTATE and a fixed
||| message, matching `maintainSql`, so no row from a table the caller cannot read leaks through an error.
export
maintainCallSql : AdviceMode -> SelectStmt p -> Advice -> Sql
maintainCallSql mode q a =
  kw KDeclare <+> nl
    <+> block (line (local LocalDiscard <~> kw KBigint <+> semi))
    <+> kw KBegin <+> nl
    <+> block (countInto mode bare a (local LocalDiscard) q)
    <+> kws [KException, KWhen, KOthers, KThen] <+> nl
    <+> block (line (raise [ assign (kw KErrcode) (kw KSqlstateVar), assign (kw KMessage) (plain (PlainMessage MaintenanceFailed)) ]))
    <+> kw KEnd

||| An MCP endpoint's SQL tool's body (Ddl.Function's CursorSource), `DECLARE … BEGIN … END`, its one variable its answer's
||| budget in characters. It makes its transaction READ ONLY first (no later statement can take that back: PostgreSQL
||| refuses read-write mode after the first query), then opens each statement of its one parameter (`p_0`, a text[]) as
||| a NO SCROLL cursor (OPEN … FOR EXECUTE: PostgreSQL opens a cursor only for one statement that returns rows, so it
||| refuses transaction control, SET, RESET, COPY, DO, LOCK and a text of several statements itself, 42P11, and the
||| function being STABLE refuses every non-read-only command, 0A000), and answers one row per statement: its ordinal
||| (`x_0`), its columns' names (`x_1`, a text[], from its first row), its rows that fit what is left of the budget, each
||| the JSON array of its cells' texts (`x_2`, a json array), and how many rows it left out (`x_3`, the rest counted by
||| MOVE, never rendered). A row that does not fit ends the showing for that statement; the shared budget carries into
||| later statements while characters remain, so an oversized row in one statement does not starve smaller rows in
||| later ones.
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
        ++ line (assign (local LocalD) (parens (local LocalL <~> op OpLte <~> nat 0)) <+> semi)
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

------------------------------------------------------------------------------------------------------------------------
-- A rank index's bodies (Sql.Rank; Ddl.Function's RankSource)

||| A rank index's function body, PL/pgSQL: its parameters `p_0` … (the scope's columns, then the order's or, for a
||| Select, the position from 0), its locals `x_0` … (the root level, the level walked, a count, the count a split moves,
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
    -- the root level of the scope into x_0; FOUND says whether the scope has one
    rootLevel : List Line
    rootLevel = line (kw KSelect <~> col nodeA (spell (Fixed RankLevel)) <~> kw KInto <~> var 0 <~> fromNodes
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
    -- children at its median child; a root level past `fan` nodes gets a level of one node over it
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
      rootLevel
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
      rootLevel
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
      rootLevel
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
    -- a write's maintenance: its removed rows and its added rows merged in key order (the scope's columns, then the order's,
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
      in rootLevel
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
