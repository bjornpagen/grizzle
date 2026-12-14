module Grizzle.Sql.Ast

import Data.List
import Data.List.Elem
import Data.List1
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Name

%default total

-- The NULL-free SQL grizzle emits, as data; Grizzle.Sql.Print alone turns it into text. What PostgreSQL offers that
-- grizzle must never ask of it has no constructor: no outer join, no NULL literal, no IS [NOT] NULL or IS DISTINCT
-- FROM, no CASE without ELSE, no grouping sets, no array subscript, no row lock, no INTERSECT or
-- EXCEPT, and no isolation but READ COMMITTED. Identifiers are Grizzle.Name's SqlIdent, minted only by its
-- speller. A `Nullable` expression (an ungrouped aggregate, a scalar
-- subquery, a missing-ok setting) prints only through `ECoalesce` with a `NotNull` fallback.

------------------------------------------------------------------------------------------------------------------------
-- Types, as SQL spells them

||| A pg_catalog type, by its pg_type.typname (the spelling the contract's wire types use: int8, text, timestamptz).
public export
data BuiltinType
  = TBool | TInt2 | TInt4 | TInt8 | TFloat4 | TFloat8 | TNumeric | TMoney | TText | TBytea | TUuid | TDate | TTime
  | TTimestamp | TTimestamptz | TInterval | TJsonb | TXml | TTsvector | TTsquery | TInet | TCidr | TOid | TXid8
  | TTid | TPgSnapshot | TPgLsn | TInt4Range | TInt8Range | TNumRange | TDateRange | TTsRange | TTstzRange
  | TInt4Multirange | TInt8Multirange | TNumMultirange | TDateMultirange | TTsMultirange | TTstzMultirange | TRegconfig

export
builtinTypeName : BuiltinType -> String
builtinTypeName TBool = "bool"
builtinTypeName TInt2 = "int2"
builtinTypeName TInt4 = "int4"
builtinTypeName TInt8 = "int8"
builtinTypeName TFloat4 = "float4"
builtinTypeName TFloat8 = "float8"
builtinTypeName TNumeric = "numeric"
builtinTypeName TMoney = "money"
builtinTypeName TText = "text"
builtinTypeName TBytea = "bytea"
builtinTypeName TUuid = "uuid"
builtinTypeName TDate = "date"
builtinTypeName TTime = "time"
builtinTypeName TTimestamp = "timestamp"
builtinTypeName TTimestamptz = "timestamptz"
builtinTypeName TInterval = "interval"
builtinTypeName TJsonb = "jsonb"
builtinTypeName TXml = "xml"
builtinTypeName TTsvector = "tsvector"
builtinTypeName TTsquery = "tsquery"
builtinTypeName TInet = "inet"
builtinTypeName TCidr = "cidr"
builtinTypeName TOid = "oid"
builtinTypeName TXid8 = "xid8"
builtinTypeName TTid = "tid"
builtinTypeName TPgSnapshot = "pg_snapshot"
builtinTypeName TPgLsn = "pg_lsn"
builtinTypeName TInt4Range = "int4range"
builtinTypeName TInt8Range = "int8range"
builtinTypeName TNumRange = "numrange"
builtinTypeName TDateRange = "daterange"
builtinTypeName TTsRange = "tsrange"
builtinTypeName TTstzRange = "tstzrange"
builtinTypeName TInt4Multirange = "int4multirange"
builtinTypeName TInt8Multirange = "int8multirange"
builtinTypeName TNumMultirange = "nummultirange"
builtinTypeName TDateMultirange = "datemultirange"
builtinTypeName TTsMultirange = "tsmultirange"
builtinTypeName TTstzMultirange = "tstzmultirange"
builtinTypeName TRegconfig = "regconfig"

||| A type in SQL text: a built-in, `numeric(p, s)`, `vector(n)`, an installation's type (a domain, a composite, an
||| enumerated or sum type's table type) by its qualified name, or an array of one.
public export
data SqlType : Type where
  TyBuiltin : BuiltinType -> SqlType
  TyNumeric : (precision : Bits32) -> (scale : Int32) -> SqlType
  TyVector : (dimensions : Bits32) -> SqlType
  TyNamed : QualIdent -> SqlType
  TyArray : SqlType -> SqlType

------------------------------------------------------------------------------------------------------------------------
-- SQLSTATEs: the closed list of the conditions grizzle's own SQL raises and its contract reports, each printed once.

||| A SQLSTATE grizzle raises or reports: PostgreSQL's integrity violations a write's checks raise or re-raise (23503
||| foreign_key_violation, 23505 unique_violation, 23514 check_violation, 23P01 exclusion_violation: a temporal key's
||| WITHOUT OVERLAPS), 22023 invalid_parameter_value (a relation parameter's arrays not one row each), 25Z01 (grizzle's
||| own, of class 25: a write outside READ COMMITTED), and grizzle's class GZ: an internals function's refusals (GZ001
||| the fence, GZ002 a state transition).
public export
data SqlState
  = SqlForeignKeyViolation | SqlUniqueViolation | SqlCheckViolation | SqlExclusionViolation | SqlInvalidParameterValue
  | SqlReadCommittedRequired | SqlFenceRefused | SqlTransitionRefused | SqlNoDataFound | SqlCardinalityViolation

||| A SQLSTATE's five characters.
export
sqlstateCode : SqlState -> String
sqlstateCode SqlForeignKeyViolation = "23503"
sqlstateCode SqlUniqueViolation = "23505"
sqlstateCode SqlCheckViolation = "23514"
sqlstateCode SqlExclusionViolation = "23P01"
sqlstateCode SqlInvalidParameterValue = "22023"
sqlstateCode SqlReadCommittedRequired = "25Z01"
sqlstateCode SqlFenceRefused = "GZ001"
sqlstateCode SqlTransitionRefused = "GZ002"
sqlstateCode SqlNoDataFound = "P0002"
sqlstateCode SqlCardinalityViolation = "21000"

sqlstateTag : SqlState -> Nat
sqlstateTag SqlForeignKeyViolation = 0
sqlstateTag SqlUniqueViolation = 1
sqlstateTag SqlCheckViolation = 2
sqlstateTag SqlExclusionViolation = 3
sqlstateTag SqlInvalidParameterValue = 4
sqlstateTag SqlReadCommittedRequired = 5
sqlstateTag SqlFenceRefused = 6
sqlstateTag SqlTransitionRefused = 7
sqlstateTag SqlNoDataFound = 8
sqlstateTag SqlCardinalityViolation = 9

export
Eq SqlState where
  a == b = sqlstateTag a == sqlstateTag b

||| A SQLSTATE's condition name: PostgreSQL 19's (Appendix A), or, for grizzle's own, the one packages/run names it by.
export
sqlstateCondition : SqlState -> String
sqlstateCondition SqlForeignKeyViolation = "foreign_key_violation"
sqlstateCondition SqlUniqueViolation = "unique_violation"
sqlstateCondition SqlCheckViolation = "check_violation"
sqlstateCondition SqlExclusionViolation = "exclusion_violation"
sqlstateCondition SqlInvalidParameterValue = "invalid_parameter_value"
sqlstateCondition SqlReadCommittedRequired = "read_committed_required"
sqlstateCondition SqlFenceRefused = "fence_refused"
sqlstateCondition SqlTransitionRefused = "transition_refused"
sqlstateCondition SqlNoDataFound = "no_data_found"
sqlstateCondition SqlCardinalityViolation = "cardinality_violation"

||| Whether a generated program's refusal can carry the SQLSTATE: the integrity violations a write's constraints raise,
||| and an update or delete by key's own two under its key constraint (P0002 a key no row holds, 21000 a key twice).
export
isRefusalState : SqlState -> Bool
isRefusalState SqlForeignKeyViolation = True
isRefusalState SqlUniqueViolation = True
isRefusalState SqlCheckViolation = True
isRefusalState SqlExclusionViolation = True
isRefusalState SqlInvalidParameterValue = False
isRefusalState SqlReadCommittedRequired = False
isRefusalState SqlFenceRefused = False
isRefusalState SqlTransitionRefused = False
isRefusalState SqlNoDataFound = True
isRefusalState SqlCardinalityViolation = True
||| Every SQLSTATE, by code (compiler/ir/test/golden/sqlstates.tsv prints them; packages/run's SqlStateCode is tested
||| against it): ten entries, each constructor among them, so none twice.
public export
allSqlStates : List SqlState
allSqlStates =
  [ SqlCardinalityViolation, SqlInvalidParameterValue, SqlForeignKeyViolation, SqlUniqueViolation, SqlCheckViolation
  , SqlExclusionViolation, SqlReadCommittedRequired, SqlFenceRefused, SqlTransitionRefused, SqlNoDataFound ]

0 everyStateListed : (s : SqlState) -> Elem s Grizzle.Sql.Ast.allSqlStates
everyStateListed SqlCardinalityViolation = Here
everyStateListed SqlInvalidParameterValue = There Here
everyStateListed SqlForeignKeyViolation = There (There Here)
everyStateListed SqlUniqueViolation = There (There (There Here))
everyStateListed SqlCheckViolation = There (There (There (There Here)))
everyStateListed SqlExclusionViolation = There (There (There (There (There Here))))
everyStateListed SqlReadCommittedRequired = There (There (There (There (There (There Here)))))
everyStateListed SqlFenceRefused = There (There (There (There (There (There (There Here))))))
everyStateListed SqlTransitionRefused = There (There (There (There (There (There (There (There Here)))))))
everyStateListed SqlNoDataFound = There (There (There (There (There (There (There (There (There Here))))))))

0 tenStates : length Grizzle.Sql.Ast.allSqlStates = 10
tenStates = Refl

------------------------------------------------------------------------------------------------------------------------
-- Settings: the closed list of configuration parameters grizzle sets or reads. No isolation setting can be assigned,
-- so SERIALIZABLE and REPEATABLE READ cannot be written anywhere.

public export
data Setting
  = SetRole | StatementTimeout | LockTimeout | ClaimsRead | ClaimsWrite | PlanAdvice
  | AlwaysStoreAdviceDetails | FeedbackWarnings | SearchPath | RowSecurity | PlanCacheMode
  | ServerVersionNum | Jit | Geqo | GeqoThreshold | JoinCollapseLimit | FromCollapseLimit | StashName
  | TransactionIsolation | TimeZone | DateStyle | IntervalStyle | ExtraFloatDigits

export
settingName : Setting -> String
settingName SetRole = "role"
settingName StatementTimeout = "statement_timeout"
settingName LockTimeout = "lock_timeout"
settingName ClaimsRead = "grizzle_r.claims"
settingName ClaimsWrite = "grizzle_w.claims"
settingName PlanAdvice = "pg_plan_advice.advice"
settingName AlwaysStoreAdviceDetails = "pg_plan_advice.always_store_advice_details"
settingName FeedbackWarnings = "pg_plan_advice.feedback_warnings"
settingName SearchPath = "search_path"
settingName RowSecurity = "row_security"
settingName PlanCacheMode = "plan_cache_mode"
settingName ServerVersionNum = "server_version_num"
settingName Jit = "jit"
settingName Geqo = "geqo"
settingName GeqoThreshold = "geqo_threshold"
settingName JoinCollapseLimit = "join_collapse_limit"
settingName FromCollapseLimit = "from_collapse_limit"
settingName StashName = "pg_stash_advice.stash_name"
settingName TransactionIsolation = "transaction_isolation"
settingName TimeZone = "TimeZone"
settingName DateStyle = "DateStyle"
settingName IntervalStyle = "IntervalStyle"
settingName ExtraFloatDigits = "extra_float_digits"

||| The settings a statement may assign (`set_config(…, true)`, `SET LOCAL`). The rest are read only.
public export
data Assignable : Setting -> Type where
  AssignRole : Assignable SetRole
  AssignStatementTimeout : Assignable StatementTimeout
  AssignLockTimeout : Assignable LockTimeout
  AssignClaimsRead : Assignable ClaimsRead
  AssignClaimsWrite : Assignable ClaimsWrite
  AssignPlanAdvice : Assignable PlanAdvice
  AssignAlwaysStoreAdviceDetails : Assignable AlwaysStoreAdviceDetails

------------------------------------------------------------------------------------------------------------------------
-- Literals: constants of the statement's own shape (a setting's name, a CHECK's pattern, the verifier's typed
-- arguments). A caller's value is always a parameter.

||| Whether a text holds U+0000, which no PostgreSQL text can.
public export
hasNul : String -> Bool
hasNul s = elem '\0' (unpack s)

||| A text PostgreSQL can hold: no U+0000 (a text column, a literal, a setting's value). Minted by `pgText` for a constant
||| (its proof by evaluation) or by `textLit`/`typedLit` for a run-time text, which refuse U+0000.
public export
record PgText where
  constructor MkPgText
  raw : String
  0 noNul : hasNul raw = False

||| A constant's text, its U+0000-freedom proved by evaluation.
public export
pgText : (s : String) -> {auto 0 ok : hasNul s = False} -> PgText
pgText s = MkPgText s ok

public export
data SqlLit : Type where
  LitBool : Bool -> SqlLit
  LitInt : Integer -> SqlLit
  -- an exact decimal: its sign, its digits as one natural number, and how many of them follow the point
  LitNumeric : (negative : Bool) -> (unscaled : Nat) -> (scale : Nat) -> SqlLit
  LitText : PgText -> SqlLit
  -- a text the compiler prints of printable ASCII alone (a pattern's ARE): no U+0000 by its type
  LitAscii : AsciiText -> SqlLit
  LitBytes : Bytes -> SqlLit
  -- PostgreSQL's input text of a type: 'text'::type
  LitTyped : SqlType -> PgText -> SqlLit
  -- the empty array of a type: '{}'::type[]
  LitEmptyArray : SqlType -> SqlLit

||| A text literal of a run-time text, or the U+0000 that refuses it.
public export
data TextLit = IsTextLit SqlLit | TextHasNul

export
textLit : String -> TextLit
textLit s with (hasNul s) proof p
  _ | False = IsTextLit (LitText (MkPgText s p))
  _ | True = TextHasNul

||| A typed literal of a run-time input text, or the U+0000 that refuses it.
export
typedLit : SqlType -> String -> TextLit
typedLit t s with (hasNul s) proof p
  _ | False = IsTextLit (LitTyped t (MkPgText s p))
  _ | True = TextHasNul

------------------------------------------------------------------------------------------------------------------------
-- Operators and functions

||| Whether an expression can be NULL. Only `NotNull` expressions stand in clauses or print.
public export
data Nullity = NotNull | Nullable

public export
data UnOp = OpNot | OpNeg

||| Binary operators that keep NOT NULL on NOT NULL operands, one per PostgreSQL operator token (`+` adds numbers and
||| unions ranges; `<<` is a range's strictly-left and an inet's strictly-contained-by). Sql.Print holds their
||| precedence (PostgreSQL 19's gram.y) and parenthesizes by it.
public export
data BinOp
  = OpAnd | OpOr
  | OpEq | OpNeq | OpLt | OpLte | OpGt | OpGte
  | OpAdd | OpSub | OpMul | OpDiv | OpMod | OpPow
  | OpConcat | OpRegexMatch
  | OpContains | OpContainedBy | OpOverlaps | OpStrictLeft | OpStrictRight | OpNotExtendRight | OpNotExtendLeft
  | OpAdjacent | OpInetSubEq | OpInetSupEq | OpTsMatch | OpCosineDistance

||| Sort direction. No NULLS FIRST / NULLS LAST: nothing that sorts is NULL.
public export
data SortDir = SortAsc | SortDesc

||| The pg_catalog scalar functions grizzle calls, closed: each answers non-NULL on non-NULL arguments
||| (AxBuiltinNullity), given the preconditions Scalar.Registry states (a range's bounds are read only from a non-empty
||| bounded range; min_scale only of a finite numeric). Settings are read and written by their own expressions
||| (ESetConfig, ECurrentSetting), set-returning functions are FROM items (SrfFn), aggregates are AggCall's.
public export
data CatalogFn
  = FnPgCurrentXactId
  | FnAdvisoryXactLock | FnAdvisoryXactLockShared | FnTryAdvisoryXactLock | FnHashTextExtended | FnHashBytesExtended
  | FnOctetLength | FnCharLength | FnLower | FnUpper | FnAbs | FnSign | FnRound | FnTrunc | FnCeil | FnFloor | FnGcd
  | FnLcm | FnPower | FnSqrt | FnLeast | FnGreatest | FnWidthBucket | FnMinScale | FnScale | FnStartsWith | FnStrpos
  | FnTranslate | FnReplace | FnBtrim | FnSubstr | FnSha256 | FnConvertFrom | FnDecode | FnEncode
  | FnFloat8Send | FnToTsvector | FnWebsearchToTsquery | FnPlainToTsquery | FnTsRank | FnTsRankCd | FnCardinality
  | FnArrayToString | FnLowerBound | FnUpperBound | FnRangeMerge | FnIsNormalized
  | FnPgSnapshotXmin | FnPgVisibleInSnapshot | FnPgCurrentSnapshot | FnPgSnapshotXmax | FnNow | FnRight
  | FnConvertTo | FnDiv | FnBoolSend | FnInt2Send | FnInt4Send | FnInt8Send | FnFloat4Send
  | FnNumericSend | FnTrimScale | FnTextSend | FnUuidSend | FnDateSend | FnTimeSend | FnTimestampSend
  | FnTimestamptzSend | FnCurrentDatabase | FnHasDatabasePrivilege | FnJsonbExtractPathText
  | FnRecordImageNe

export
catalogFnName : CatalogFn -> String
catalogFnName FnPgCurrentXactId = "pg_current_xact_id"
catalogFnName FnAdvisoryXactLock = "pg_advisory_xact_lock"
catalogFnName FnAdvisoryXactLockShared = "pg_advisory_xact_lock_shared"
catalogFnName FnTryAdvisoryXactLock = "pg_try_advisory_xact_lock"
catalogFnName FnHashTextExtended = "hashtextextended"
catalogFnName FnHashBytesExtended = "hashbyteaextended"
catalogFnName FnOctetLength = "octet_length"
catalogFnName FnCharLength = "char_length"
catalogFnName FnLower = "lower"
catalogFnName FnUpper = "upper"
catalogFnName FnAbs = "abs"
catalogFnName FnSign = "sign"
catalogFnName FnRound = "round"
catalogFnName FnTrunc = "trunc"
catalogFnName FnCeil = "ceil"
catalogFnName FnFloor = "floor"
catalogFnName FnGcd = "gcd"
catalogFnName FnLcm = "lcm"
catalogFnName FnPower = "power"
catalogFnName FnSqrt = "sqrt"
catalogFnName FnLeast = "least"
catalogFnName FnGreatest = "greatest"
catalogFnName FnWidthBucket = "width_bucket"
catalogFnName FnMinScale = "min_scale"
catalogFnName FnScale = "scale"
catalogFnName FnStartsWith = "starts_with"
catalogFnName FnStrpos = "strpos"
catalogFnName FnTranslate = "translate"
catalogFnName FnReplace = "replace"
catalogFnName FnBtrim = "btrim"
catalogFnName FnSubstr = "substr"
catalogFnName FnSha256 = "sha256"
catalogFnName FnConvertFrom = "convert_from"
catalogFnName FnDecode = "decode"
catalogFnName FnEncode = "encode"
catalogFnName FnFloat8Send = "float8send"
catalogFnName FnToTsvector = "to_tsvector"
catalogFnName FnWebsearchToTsquery = "websearch_to_tsquery"
catalogFnName FnPlainToTsquery = "plainto_tsquery"
catalogFnName FnTsRank = "ts_rank"
catalogFnName FnTsRankCd = "ts_rank_cd"
catalogFnName FnCardinality = "cardinality"
catalogFnName FnArrayToString = "array_to_string"
catalogFnName FnLowerBound = "lower"
catalogFnName FnUpperBound = "upper"
catalogFnName FnRangeMerge = "range_merge"
catalogFnName FnIsNormalized = "is_normalized"
catalogFnName FnPgSnapshotXmin = "pg_snapshot_xmin"
catalogFnName FnPgVisibleInSnapshot = "pg_visible_in_snapshot"
catalogFnName FnPgCurrentSnapshot = "pg_current_snapshot"
catalogFnName FnPgSnapshotXmax = "pg_snapshot_xmax"
catalogFnName FnNow = "now"
catalogFnName FnRight = "right"
catalogFnName FnConvertTo = "convert_to"
catalogFnName FnDiv = "div"
catalogFnName FnBoolSend = "boolsend"
catalogFnName FnInt2Send = "int2send"
catalogFnName FnInt4Send = "int4send"
catalogFnName FnInt8Send = "int8send"
catalogFnName FnFloat4Send = "float4send"
catalogFnName FnNumericSend = "numeric_send"
catalogFnName FnTrimScale = "trim_scale"
catalogFnName FnTextSend = "textsend"
catalogFnName FnUuidSend = "uuid_send"
catalogFnName FnDateSend = "date_send"
catalogFnName FnTimeSend = "time_send"
catalogFnName FnTimestampSend = "timestamp_send"
catalogFnName FnTimestamptzSend = "timestamptz_send"
catalogFnName FnCurrentDatabase = "current_database"
catalogFnName FnHasDatabasePrivilege = "has_database_privilege"
catalogFnName FnJsonbExtractPathText = "jsonb_extract_path_text"
catalogFnName FnRecordImageNe = "record_image_ne"

||| A function a statement calls: a pg_catalog one (bare; pg_catalog is searched first) or an installed one, qualified
||| (grizzle's own functions, each NOT NULL on NOT NULL arguments by its definition).
public export
data FnRef : Type where
  Catalog : CatalogFn -> FnRef
  Installed : QualIdent -> FnRef

||| Whether a FROM subquery may read the FROM items before it (`LATERAL`). A FROM function always may (PostgreSQL reads a
||| function call in FROM as lateral), so only a subquery states it.
public export
data LateralMode = NonLateral | Lateral

||| A FROM function's column aliases: its columns' names (none: no alias list), or its columns' names and then its
||| ordinal's (`WITH ORDINALITY`, 1 the first row). An ordinal is named only after its columns' names: PostgreSQL reads
||| a lone alias as the first column's, so an ordinal without them cannot be stated.
public export
data FnColumns = FnCols (List SqlIdent) | FnColsOrdinal (List1 SqlIdent) SqlIdent

||| The transaction's isolation: READ COMMITTED, the only one grizzle runs (architecture 1.5).
public export
data TxIsolation = ReadCommitted

||| The lock ON CONFLICT DO SELECT takes on the row that won: none, or FOR KEY SHARE.
public export
data DoSelectLock = DoSelectNoLock | DoSelectKeyShare

||| One-argument aggregates. Each answers NULL on no rows, so an aggregate is `EAggNullable` and prints only through
||| `ECoalesce`.
public export
data AggOp = AggSum | AggMin | AggMax | AggBoolAnd | AggBoolOr | AggArray

||| Whether an aggregate reads every input value or each distinct one once (`agg(DISTINCT x)`).
public export
data AggQuantifier = AggAll | AggDistinct

||| CTE materialization: the planner fence of an ordered lock set or a key-bound sub-problem.
public export
data CteMat = CteDefault | CteMaterialized

||| A select item's label: its own, or the one PostgreSQL derives from the expression (a column's or a function's name).
public export
data ItemLabel = Labelled SqlIdent | DerivedLabel

||| The OLD / NEW names of a RETURNING list (PostgreSQL 18+), for a transition constraint's captures.
public export
data ReturningAliases = DefaultReturningAliases | CustomReturningAliases SqlIdent SqlIdent

------------------------------------------------------------------------------------------------------------------------
-- Expressions, queries, data-changing statements and top statements

mutual
  public export
  data WhereClause = NoWhere | WhereExpr (SqlExpr NotNull)

  public export
  data HavingClause = NoHaving | HavingExpr (SqlExpr NotNull)

  public export
  data LimitClause = NoLimit | LimitExpr (SqlExpr NotNull)

  ||| OFFSET: none, or the fence `OFFSET 0` that keeps a subquery from being pulled up.
  public export
  data OffsetClause = NoOffset | OffsetFence

  public export
  data OrderItem = MkOrderItem (SqlExpr NotNull) SortDir

  public export
  data AggCall : Type where
    AggUnary : (op : AggOp) -> AggQuantifier -> (arg : SqlExpr NotNull) -> (orderBy : List OrderItem) -> AggCall

  ||| An SQL expression indexed by its nullity.
  public export
  data SqlExpr : Nullity -> Type where
    ELit : SqlLit -> SqlExpr NotNull
    ||| `$1` for 0, `$2` for 1, ...: `$0` cannot be written.
    EParam : (zeroIdx : Nat) -> SqlExpr NotNull
    ECol : (tableAlias : SqlIdent) -> (col : SqlIdent) -> SqlExpr NotNull
    ||| A column written unqualified: the target table's in an UPDATE's SET list, or a CTE's in a recursive term.
    EUnqualCol : (col : SqlIdent) -> SqlExpr NotNull
    ||| A PL/pgSQL variable or a function's parameter, by its spelled name.
    EVar : SqlIdent -> SqlExpr NotNull
    ||| `VALUE` in a domain's CHECK.
    EDomainValue : SqlExpr NotNull
    ||| `session_user`: the role the session connected as (a SECURITY DEFINER function's caller, never its owner).
    ESessionUser : SqlExpr NotNull
    ||| `excluded.col` of ON CONFLICT DO UPDATE.
    EExcluded : (col : SqlIdent) -> SqlExpr NotNull
    EFieldAccess : SqlExpr NotNull -> (field : SqlIdent) -> SqlExpr NotNull
    EUnOp : UnOp -> SqlExpr NotNull -> SqlExpr NotNull
    EBinOp : BinOp -> SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull
    ECast : SqlExpr NotNull -> SqlType -> SqlExpr NotNull
    EFnCall : FnRef -> (args : List (SqlExpr NotNull)) -> SqlExpr NotNull
    ||| `set_config(name, value, true)`: an assignable setting, transaction-local always.
    ESetConfig : (s : Setting) -> (0 ok : Assignable s) -> SqlExpr NotNull -> SqlExpr NotNull
    ||| `current_setting(name)`: errors on a setting that does not exist, never NULL.
    ECurrentSetting : Setting -> SqlExpr NotNull
    ||| `current_setting(name, true)`: NULL when the setting does not exist.
    ECurrentSettingMissingOk : Setting -> SqlExpr Nullable
    EAggCountStar : SqlExpr NotNull
    EAggNullable : AggCall -> SqlExpr Nullable
    ECoalesce : SqlExpr Nullable -> SqlExpr NotNull -> SqlExpr NotNull
    ECase : (whens : List1 (SqlExpr NotNull, SqlExpr NotNull)) -> (elseExpr : SqlExpr NotNull) -> SqlExpr NotNull
    ||| `CASE subject WHEN v THEN e … ELSE e END`: the subject evaluated once (a sum type's tag).
    ECaseSimple : (subject : SqlExpr NotNull) -> (whens : List1 (SqlExpr NotNull, SqlExpr NotNull))
               -> (elseExpr : SqlExpr NotNull) -> SqlExpr NotNull
    EArray : (elemTy : SqlType) -> (elems : List (SqlExpr NotNull)) -> SqlExpr NotNull
    ERow : (fields : List1 (SqlExpr NotNull)) -> SqlExpr NotNull
    ||| `ARRAY(query)`: the empty array on no rows, never NULL.
    EArraySubquery : SelectStmt -> SqlExpr NotNull
    EExists : SelectStmt -> SqlExpr NotNull
    ENotExists : SelectStmt -> SqlExpr NotNull
    ||| `x = ANY (array)`
    EEqAny : SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull
    EInList : SqlExpr NotNull -> List1 (SqlExpr NotNull) -> SqlExpr NotNull
    EBetween : SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull
    ||| `x IS NFC NORMALIZED`: a test of the value's form, never of NULL.
    EIsNfc : SqlExpr NotNull -> SqlExpr NotNull

  public export
  data SelectDistinct = SelectAll | SelectDistinctAll

  public export
  data SelectItem = SelectExpr (SqlExpr NotNull) ItemLabel | SelectStar

  ||| Joins. LEFT, RIGHT and FULL have no constructor.
  public export
  data JoinKind = InnerJoin (SqlExpr NotNull) | CrossJoin

  ||| A FROM item. Every table reference carries a grizzle alias unique in its statement, so each advice target is
  ||| exact.
  public export
  data FromItem : Type where
    FromTable : (table : QualIdent) -> (alias : SqlIdent) -> FromItem
    FromCte : (cte : SqlIdent) -> (alias : SqlIdent) -> FromItem
    FromSubquery : LateralMode -> (query : SelectStmt) -> (alias : SqlIdent) -> FromItem
    ||| `unnest(a, …)`: its arrays read together, row by row (at least one: `unnest()` is no call PostgreSQL has).
    FromUnnest : (arrays : List1 (SqlExpr NotNull)) -> (alias : SqlIdent) -> (columns : FnColumns) -> FromItem
    ||| `pg_snapshot_xip(s) AS alias(column)`: a snapshot's in-progress transaction ids, one xid8 row each.
    FromSnapshotXip : (snapshot : SqlExpr NotNull) -> (alias : SqlIdent) -> (column : SqlIdent) -> FromItem
    ||| An installed function returning rows.
    FromInstalled : (fn : QualIdent) -> (args : List (SqlExpr NotNull)) -> (alias : SqlIdent) -> (columns : FnColumns)
                 -> FromItem
    FromJoin : (kind : JoinKind) -> (lhs : FromItem) -> (rhs : FromItem) -> FromItem

  ||| A query or a data-changing statement: a CTE's body, a program statement's, a PL/pgSQL statement's.
  public export
  data SqlBody = BodySelect SelectStmt | BodyInsert InsertStmt | BodyUpdate UpdateStmt | BodyDelete DeleteStmt

  public export
  data Cte : Type where
    MkCte : (name : SqlIdent) -> (cols : List SqlIdent) -> (mat : CteMat) -> (body : SqlBody) -> Cte

  public export
  data SelectCore : Type where
    MkSelectCore : (distinct : SelectDistinct) -> (items : List1 SelectItem) -> (from : List FromItem)
                -> (whereClause : WhereClause) -> (groupBy : List (SqlExpr NotNull)) -> (having : HavingClause)
                -> SelectCore

  ||| Rule arms form a set. A disjoint split and a lock stream retain multiplicity.
  public export
  data UnionKind = UnionDistinct | UnionAll

  public export
  data SelectBody = BodySingle SelectCore | BodyUnion UnionKind SelectCore (List1 SelectCore)

  ||| A SELECT: its WITH list (never RECURSIVE), its body, its order, LIMIT and OFFSET. It takes no row lock: no
  ||| FOR UPDATE, FOR NO KEY UPDATE, FOR SHARE or FOR KEY SHARE can be written.
  public export
  data SelectStmt : Type where
    MkSelectStmt : (ctes : List Cte) -> (body : SelectBody) -> (orderBy : List OrderItem) -> (limit : LimitClause)
                -> (offset : OffsetClause) -> SelectStmt

  public export
  data SetAssign = MkSetAssign SqlIdent (SqlExpr NotNull)

  ||| An UPDATE's RETURNING, where OLD and NEW are both rows.
  public export
  data ReturningClause = NoReturning | ReturningItems ReturningAliases (List1 SelectItem)

  ||| An INSERT's or DELETE's RETURNING: the rows written or removed (no OLD of an insert, no NEW of a delete, which
  ||| would be NULL).
  public export
  data RowsReturning = NoRowsReturned | ReturningRows (List1 SelectItem)

  public export
  data ConflictTarget = ConflictCols (List1 SqlIdent) | ConflictConstraint SqlIdent

  public export
  data OnConflict
    = NoConflict
    | ConflictNothing ConflictTarget
    | ConflictUpdate ConflictTarget (List1 SetAssign) WhereClause
    | ConflictDoSelect ConflictTarget DoSelectLock

  public export
  data InsertSource = InsertValues (List1 (List1 (SqlExpr NotNull))) | InsertSelect SelectStmt

  public export
  data InsertStmt : Type where
    MkInsertStmt : (ctes : List Cte) -> (table : QualIdent) -> (alias : SqlIdent) -> (cols : List1 SqlIdent)
                -> (source : InsertSource) -> (onConflict : OnConflict) -> (returning : RowsReturning)
                -> InsertStmt

  ||| A data-changing statement's row filter.
  public export
  data DmlWhere = DmlNoWhere | DmlWhereExpr (SqlExpr NotNull)

  public export
  data UpdateStmt : Type where
    MkUpdateStmt : (ctes : List Cte) -> (table : QualIdent) -> (alias : SqlIdent) -> (sets : List1 SetAssign)
                -> (from : List FromItem) -> (whereClause : DmlWhere) -> (returning : ReturningClause) -> UpdateStmt

  public export
  data DeleteStmt : Type where
    MkDeleteStmt : (ctes : List Cte) -> (table : QualIdent) -> (alias : SqlIdent) -> (usingItems : List FromItem)
                -> (whereClause : DmlWhere) -> (returning : RowsReturning) -> DeleteStmt

  ||| A transaction's access mode. Its isolation is READ COMMITTED always: no other isolation is a value of any type here.
  public export
  data TxAccessMode = ReadOnly | ReadWrite

  ||| PostgreSQL's table lock modes, weakest first (docs §13.3.1).
  public export
  data TableLockMode
    = AccessShare | RowShare | RowExclusive | ShareUpdateExclusive | Share | ShareRowExclusive | Exclusive
    | AccessExclusive

  ||| Whether LOCK TABLE waits for a conflicting lock or fails at once (55P03).
  public export
  data LockWait = Wait | NoWait

  ||| What EXPLAIN adds: plain, or with PLAN_ADVICE (the verifier under mode On).
  public export
  data ExplainAdvice = ExplainPlain | ExplainWithAdvice

  ||| A top statement.
  public export
  data SqlStmt : Type where
    StmtSelect : SelectStmt -> SqlStmt
    StmtInsert : InsertStmt -> SqlStmt
    StmtUpdate : UpdateStmt -> SqlStmt
    StmtDelete : DeleteStmt -> SqlStmt
    StmtBegin : TxIsolation -> TxAccessMode -> SqlStmt
    StmtCommit : SqlStmt
    StmtRollback : SqlStmt
    ||| COPY qualified (columns) FROM STDIN (FORMAT binary): binary only, never ON_ERROR.
    StmtCopyFromStdin : (table : QualIdent) -> (cols : List1 SqlIdent) -> SqlStmt
    ||| EXPLAIN (COSTS OFF, FORMAT JSON[, PLAN_ADVICE]) EXECUTE name(literals)
    StmtExplainExecute : ExplainAdvice -> (name : SqlIdent) -> (args : List SqlLit) -> SqlStmt
    ||| LOCK TABLE q, ... IN mode MODE [NOWAIT]: a migration's upfront locks.
    StmtLockTable : List1 QualIdent -> TableLockMode -> LockWait -> SqlStmt

------------------------------------------------------------------------------------------------------------------------
-- PostgreSQL 19's statement limits (AxStmtLimits), decided before a statement is printed

||| Which limit a statement passed.
public export
data LimitViolation : Type where
  TooManyParams : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyFnArgs : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyColumns : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation

||| A statement within PostgreSQL 19's hard limits: its parameters fit Bind (65,535), every call takes at most 100
||| arguments (FUNC_MAX_ARGS), every row and select list at most 1,664 columns.
export
data WithinLimits : SqlStmt -> Type where
  MkWithinLimits : (0 s : SqlStmt) -> WithinLimits s

public export
data WithinLimitsResult : SqlStmt -> Type where
  LimitsOk : (0 ok : WithinLimits s) -> WithinLimitsResult s
  LimitsExceeded : (violation : LimitViolation) -> WithinLimitsResult s

-- One walk gathers the three maxima: the highest parameter index (1-based), the widest call, the widest row.
record Widths where
  constructor MkWidths
  params : Nat
  fnArgs : Nat
  columns : Nat

none : Widths
none = MkWidths 0 0 0

join : Widths -> Widths -> Widths
join (MkWidths a b c) (MkWidths x y z) = MkWidths (max a x) (max b y) (max c z)

listLength1 : List1 a -> Nat
listLength1 (_ ::: xs) = S (length xs)

fnColumnCount : FnColumns -> Nat
fnColumnCount (FnCols cs) = length cs
fnColumnCount (FnColsOrdinal cs _) = S (listLength1 cs)

mutual
  wExpr : SqlExpr n -> Widths
  wExpr (ELit _) = none
  wExpr (EParam i) = MkWidths (S i) 0 0
  wExpr (ECol _ _) = none
  wExpr (EUnqualCol _) = none
  wExpr (EVar _) = none
  wExpr EDomainValue = none
  wExpr ESessionUser = none
  wExpr (EExcluded _) = none
  wExpr (EFieldAccess e _) = wExpr e
  wExpr (EUnOp _ e) = wExpr e
  wExpr (EBinOp _ a b) = join (wExpr a) (wExpr b)
  wExpr (ECast e _) = wExpr e
  wExpr (EFnCall _ as) = join (MkWidths 0 (length as) 0) (wExprs as)
  wExpr (ESetConfig _ _ v) = join (MkWidths 0 3 0) (wExpr v)
  wExpr (ECurrentSetting _) = none
  wExpr (ECurrentSettingMissingOk _) = none
  wExpr EAggCountStar = none
  wExpr (EAggNullable c) = wAgg c
  wExpr (ECoalesce a b) = join (wExpr a) (wExpr b)
  wExpr (ECase ((c, v) ::: ws) e) = join (join (wExpr c) (wExpr v)) (join (wPairs ws) (wExpr e))
  wExpr (ECaseSimple x ((c, v) ::: ws) e) =
    join (wExpr x) (join (join (wExpr c) (wExpr v)) (join (wPairs ws) (wExpr e)))
  wExpr (EArray _ es) = wExprs es
  wExpr (ERow (f ::: fs)) = join (MkWidths 0 0 (S (length fs))) (join (wExpr f) (wExprs fs))
  wExpr (EArraySubquery q) = wSelect q
  wExpr (EExists q) = wSelect q
  wExpr (ENotExists q) = wSelect q
  wExpr (EEqAny a b) = join (wExpr a) (wExpr b)
  wExpr (EInList a (b ::: bs)) = join (wExpr a) (join (wExpr b) (wExprs bs))
  wExpr (EBetween a b c) = join (wExpr a) (join (wExpr b) (wExpr c))
  wExpr (EIsNfc e) = wExpr e

  wExprs : List (SqlExpr NotNull) -> Widths
  wExprs [] = none
  wExprs (e :: es) = join (wExpr e) (wExprs es)

  wPairs : List (SqlExpr NotNull, SqlExpr NotNull) -> Widths
  wPairs [] = none
  wPairs ((a, b) :: rest) = join (join (wExpr a) (wExpr b)) (wPairs rest)

  wOrder : List OrderItem -> Widths
  wOrder [] = none
  wOrder (MkOrderItem e _ :: rest) = join (wExpr e) (wOrder rest)

  wAgg : AggCall -> Widths
  wAgg (AggUnary _ _ a os) = join (MkWidths 0 1 0) (join (wExpr a) (wOrder os))

  wWhere : WhereClause -> Widths
  wWhere NoWhere = none
  wWhere (WhereExpr e) = wExpr e

  wItem : SelectItem -> Widths
  wItem (SelectExpr e _) = wExpr e
  wItem SelectStar = none

  wItems : List SelectItem -> Widths
  wItems [] = none
  wItems (i :: rest) = join (wItem i) (wItems rest)

  wRow : List1 (SqlExpr NotNull) -> Widths
  wRow (e ::: es) = join (MkWidths 0 0 (S (length es))) (join (wExpr e) (wExprs es))

  wRows : List (List1 (SqlExpr NotNull)) -> Widths
  wRows [] = none
  wRows (r :: rs) = join (wRow r) (wRows rs)

  wFrom : FromItem -> Widths
  wFrom (FromTable _ _) = none
  wFrom (FromCte _ _) = none
  wFrom (FromSubquery _ q _) = wSelect q
  wFrom (FromUnnest (a ::: as) _ cs) =
    join (MkWidths 0 (S (length as)) (fnColumnCount cs)) (join (wExpr a) (wExprs as))
  wFrom (FromSnapshotXip s _ _) = join (MkWidths 0 1 1) (wExpr s)
  wFrom (FromInstalled _ as _ cs) = join (MkWidths 0 (length as) (fnColumnCount cs)) (wExprs as)
  wFrom (FromJoin (InnerJoin on) a b) = join (wExpr on) (join (wFrom a) (wFrom b))
  wFrom (FromJoin CrossJoin a b) = join (wFrom a) (wFrom b)

  wFroms : List FromItem -> Widths
  wFroms [] = none
  wFroms (f :: fs) = join (wFrom f) (wFroms fs)

  wCore : SelectCore -> Widths
  wCore (MkSelectCore d (i ::: is) fr wh gb hv) =
    join (MkWidths 0 0 (S (length is)))
      (join (wDistinct d) (join (wItem i) (join (wItems is) (join (wFroms fr) (join (wWhere wh)
        (join (wExprs gb) (wHaving hv)))))))

  wDistinct : SelectDistinct -> Widths
  wDistinct SelectAll = none
  wDistinct SelectDistinctAll = none

  wHaving : HavingClause -> Widths
  wHaving NoHaving = none
  wHaving (HavingExpr e) = wExpr e

  wCores : List SelectCore -> Widths
  wCores [] = none
  wCores (c :: cs) = join (wCore c) (wCores cs)

  wSelectBody : SelectBody -> Widths
  wSelectBody (BodySingle c) = wCore c
  wSelectBody (BodyUnion _ c (d ::: ds)) = join (wCore c) (join (wCore d) (wCores ds))

  wLimit : LimitClause -> Widths
  wLimit NoLimit = none
  wLimit (LimitExpr e) = wExpr e

  wCtes : List Cte -> Widths
  wCtes [] = none
  wCtes (MkCte _ cols _ b :: cs) = join (MkWidths 0 0 (length cols)) (join (wBody b) (wCtes cs))

  wBody : SqlBody -> Widths
  wBody (BodySelect q) = wSelect q
  wBody (BodyInsert q) = wInsert q
  wBody (BodyUpdate q) = wUpdate q
  wBody (BodyDelete q) = wDelete q

  wSelect : SelectStmt -> Widths
  wSelect (MkSelectStmt cs b os l _) = join (wCtes cs) (join (wSelectBody b) (join (wOrder os) (wLimit l)))

  wSets : List SetAssign -> Widths
  wSets [] = none
  wSets (MkSetAssign _ e :: rest) = join (wExpr e) (wSets rest)

  wSets1 : List1 SetAssign -> Widths
  wSets1 (MkSetAssign _ e ::: rest) = join (MkWidths 0 0 (S (length rest))) (join (wExpr e) (wSets rest))

  wReturning : ReturningClause -> Widths
  wReturning NoReturning = none
  wReturning (ReturningItems _ (i ::: is)) = join (MkWidths 0 0 (S (length is))) (join (wItem i) (wItems is))

  wConflict : OnConflict -> Widths
  wConflict (ConflictUpdate t ss wh) = join (wTarget t) (join (wSets1 ss) (wWhere wh))
  wConflict NoConflict = none
  wConflict (ConflictNothing t) = wTarget t
  wConflict (ConflictDoSelect t _) = wTarget t

  wTarget : ConflictTarget -> Widths
  wTarget (ConflictCols cs) = MkWidths 0 0 (listLength1 cs)
  wTarget (ConflictConstraint _) = none

  wRowsReturning : RowsReturning -> Widths
  wRowsReturning NoRowsReturned = none
  wRowsReturning (ReturningRows (i ::: is)) = join (MkWidths 0 0 (S (length is))) (join (wItem i) (wItems is))

  wDml : DmlWhere -> Widths
  wDml (DmlWhereExpr e) = wExpr e
  wDml DmlNoWhere = none

  wInsert : InsertStmt -> Widths
  wInsert (MkInsertStmt cs _ _ cols src oc ret) =
    join (wCtes cs) (join (MkWidths 0 0 (listLength1 cols)) (join (wSource src) (join (wConflict oc) (wRowsReturning ret))))

  wSource : InsertSource -> Widths
  wSource (InsertValues (r ::: rs)) = join (wRow r) (wRows rs)
  wSource (InsertSelect q) = wSelect q

  wUpdate : UpdateStmt -> Widths
  wUpdate (MkUpdateStmt cs _ _ ss fr wh ret) =
    join (wCtes cs) (join (wSets1 ss) (join (wFroms fr) (join (wDml wh) (wReturning ret))))

  wDelete : DeleteStmt -> Widths
  wDelete (MkDeleteStmt cs _ _ us wh ret) = join (wCtes cs) (join (wFroms us) (join (wDml wh) (wRowsReturning ret)))

wStmt : SqlStmt -> Widths
wStmt (StmtSelect q) = wSelect q
wStmt (StmtInsert q) = wInsert q
wStmt (StmtUpdate q) = wUpdate q
wStmt (StmtDelete q) = wDelete q
wStmt (StmtCopyFromStdin _ cols) = MkWidths 0 0 (listLength1 cols)
-- EXECUTE's arguments are the prepared statement's parameters, bounded by Bind's limit, not FUNC_MAX_ARGS
wStmt (StmtExplainExecute _ _ as) = MkWidths (length as) 0 0
wStmt (StmtBegin _ _) = none
wStmt StmtCommit = none
wStmt StmtRollback = none
wStmt (StmtLockTable ts _ _) = none

||| The parameter slots a SELECT or data-changing statement refers to.
export
bodyParamCount : SqlBody -> Nat
bodyParamCount b = params (wBody b)

||| The statement's Bind parameter count: its producers number parameters densely from `$1`, so the highest index is
||| the count. EXPLAIN EXECUTE binds none itself.
export
paramCount : SqlStmt -> Nat
paramCount (StmtExplainExecute _ _ _) = 0
paramCount s = params (wStmt s)

||| Decide WithinLimits, in one walk over the statement.
export
checkWithinLimits : (s : SqlStmt) -> WithinLimitsResult s
checkWithinLimits s =
  let w = wStmt s
      maxParams = cast {to = Nat} pgMaxBindParameters
      maxArgs = cast {to = Nat} pgMaxFunctionArgs
      maxCols = cast {to = Nat} pgMaxTupleColumns in
  case decEq (maxParams < params w) True of
    Yes p => LimitsExceeded (TooManyParams (params w) maxParams p)
    No _ => case decEq (maxArgs < fnArgs w) True of
      Yes p => LimitsExceeded (TooManyFnArgs (fnArgs w) maxArgs p)
      No _ => case decEq (maxCols < columns w) True of
        Yes p => LimitsExceeded (TooManyColumns (columns w) maxCols p)
        No _ => LimitsOk (MkWithinLimits s)
