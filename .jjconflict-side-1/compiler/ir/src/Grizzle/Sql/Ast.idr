module Grizzle.Sql.Ast

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List1
import Grizzle.Base.Prelude
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List.Elem
import Data.List1
import Data.Fin
import Data.Vect
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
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
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Name

%default total

-- The NULL-free SQL grizzle emits, as data; Grizzle.Sql.Print alone turns it into text. What PostgreSQL offers that
-- grizzle must never ask of it has no constructor: no outer join, no NULL literal, no IS [NOT] NULL or IS DISTINCT
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- FROM, no CASE without ELSE, no grouping sets, no array subscript, no FOR UPDATE, no UNION (distinct), INTERSECT or
=======
-- FROM, no CASE without ELSE, no grouping sets, no array subscript, no row lock, no INTERSECT or
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- FROM, no CASE without ELSE, no grouping sets, no array subscript, no row lock, no INTERSECT or
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- FROM, no CASE without ELSE, no grouping sets, no array subscript, no row lock, no INTERSECT or
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- FROM, no CASE without ELSE, no grouping sets, no array subscript, no row lock, no INTERSECT or
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- EXCEPT, and no isolation but READ COMMITTED. Identifiers are Grizzle.Name's SqlIdent, minted only by its
-- speller. A `Nullable` expression (an ungrouped aggregate, a scalar
-- subquery, a missing-ok setting) prints only through `ECoalesce` with a `NotNull` fallback.

------------------------------------------------------------------------------------------------------------------------
-- Types, as SQL spells them

||| A pg_catalog type, by its pg_type.typname (the spelling the contract's wire types use: int8, text, timestamptz).
public export
data BuiltinType
  = TBool | TInt2 | TInt4 | TInt8 | TFloat4 | TFloat8 | TNumeric | TMoney | TText | TBytea | TUuid | TDate | TTime
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  | TTimestamp | TTimestamptz | TInterval | TJsonb | TXml | TTsvector | TTsquery | TInet | TCidr | TOid | TXid8
=======
  | TTimestamp | TTimestamptz | TInterval | TJson | TJsonb | TXml | TTsvector | TTsquery | TInet | TCidr | TOid | TXid8
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  | TTimestamp | TTimestamptz | TInterval | TJson | TJsonb | TXml | TTsvector | TTsquery | TInet | TCidr | TOid | TXid8
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | TTimestamp | TTimestamptz | TInterval | TJson | TJsonb | TXml | TTsvector | TTsquery | TInet | TCidr | TOid | TXid8
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | TTimestamp | TTimestamptz | TInterval | TJson | TJsonb | TXml | TTsvector | TTsquery | TInet | TCidr | TOid | TXid8
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
builtinTypeName TJson = "json"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
builtinTypeName TJson = "json"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
builtinTypeName TJson = "json"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
builtinTypeName TJson = "json"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
||| An extension grizzle installs in the database's one extensions schema (Name.ExtensionsSchema): btree_gist, whose GiST
||| operator classes hold a WITHOUT OVERLAPS key's non-range equality columns (every installation's), and pgvector,
||| whose `vector` type a vector column or parameter is.
public export
data Extension = BtreeGist | PgVector

export
Eq Extension where
  BtreeGist == BtreeGist = True
  PgVector == PgVector = True
  _ == _ = False

||| Who may create an extension (its control file's `trusted`): any role with CREATE on the database, or a superuser
||| alone. btree_gist is trusted; pgvector is not, so a database holding a vector needs a superuser to create it before
||| `grizzle migrate` runs, which reads that first (Migrate.Admin historyExtensionsAbsent) and refuses before any
||| statement when it is absent.
public export
data ExtensionTrust = Trusted | SuperuserOnly

||| Each extension's trust, PostgreSQL 19's and pgvector 0.8's control files.
export
extensionTrust : Extension -> ExtensionTrust
extensionTrust BtreeGist = Trusted
extensionTrust PgVector = SuperuserOnly

||| Where a type lives: PostgreSQL's own catalog, the installation's own schemas (a domain, composite or row type it
||| creates), or an extension, which the installation's migrations install before any object names the type.
public export
data TypeHome = InPgCatalog | InInstallation | InExtension Extension

||| The one table of where each type lives: the only extension-provided type is pgvector's `vector`.
export
typeHome : SqlType -> TypeHome
typeHome (TyBuiltin _) = InPgCatalog
typeHome (TyNumeric _ _) = InPgCatalog
typeHome (TyVector _) = InExtension PgVector
typeHome (TyNamed _) = InInstallation
typeHome (TyArray t) = typeHome t

------------------------------------------------------------------------------------------------------------------------
-- SQLSTATEs: the closed list of the conditions grizzle's own SQL raises and its contract reports, each printed once.

||| A SQLSTATE grizzle raises or reports: PostgreSQL's integrity violations a write's checks raise or re-raise (23503
||| foreign_key_violation, 23505 unique_violation, 23514 check_violation, 23P01 exclusion_violation: a temporal key's
||| WITHOUT OVERLAPS), 22023 invalid_parameter_value (a relation parameter's arrays not one row each), 2201B
||| invalid_regular_expression (a caller pattern ARE refuses, caught by a write's pattern guard), 25Z01 (grizzle's
||| own, of class 25: a write outside READ COMMITTED), and grizzle's class GZ: an internals function's refusals (GZ001
||| the fence, GZ002 a state transition, GZ004 a write's gate its caller does not meet, GZ005 a lock statement past its transaction's share of the lock table, raised before its first lock). Sql.Print spells each, its five characters and its condition name, the one
||| place a SQLSTATE is written.
public export
data SqlState
  = SqlForeignKeyViolation | SqlUniqueViolation | SqlCheckViolation | SqlExclusionViolation | SqlInvalidParameterValue
  | SqlReadCommittedRequired | SqlFenceRefused | SqlTransitionRefused | SqlNoDataFound | SqlCardinalityViolation
  | SqlLargeObjectStored | SqlGateRefused | SqlLockShareExceeded | SqlInvalidRegularExpression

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
sqlstateTag SqlLargeObjectStored = 10
sqlstateTag SqlGateRefused = 11
sqlstateTag SqlLockShareExceeded = 12
sqlstateTag SqlInvalidRegularExpression = 13

export
Eq SqlState where
  a == b = sqlstateTag a == sqlstateTag b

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
isRefusalState SqlLargeObjectStored = False
isRefusalState SqlGateRefused = False
isRefusalState SqlLockShareExceeded = False
isRefusalState SqlInvalidRegularExpression = False

||| Every SQLSTATE, by code (compiler/ir/test/golden/sqlstates.tsv prints them; packages/run's SqlStateCode is tested
||| against it): fourteen entries, each constructor among them, so none twice.
public export
allSqlStates : List SqlState
allSqlStates =
  [ SqlCardinalityViolation, SqlInvalidRegularExpression, SqlInvalidParameterValue, SqlForeignKeyViolation, SqlUniqueViolation, SqlCheckViolation
  , SqlExclusionViolation, SqlReadCommittedRequired, SqlFenceRefused, SqlTransitionRefused, SqlLargeObjectStored
  , SqlGateRefused, SqlLockShareExceeded, SqlNoDataFound ]

0 everyStateListed : (s : SqlState) -> Elem s Grizzle.Sql.Ast.allSqlStates
everyStateListed SqlInvalidRegularExpression = There Here
everyStateListed SqlCardinalityViolation = Here
everyStateListed SqlInvalidParameterValue = There (There Here)
everyStateListed SqlForeignKeyViolation = There (There (There Here))
everyStateListed SqlUniqueViolation = There (There (There (There Here)))
everyStateListed SqlCheckViolation = There (There (There (There (There Here))))
everyStateListed SqlExclusionViolation = There (There (There (There (There (There Here)))))
everyStateListed SqlReadCommittedRequired = There (There (There (There (There (There (There Here))))))
everyStateListed SqlFenceRefused = There (There (There (There (There (There (There (There Here)))))))
everyStateListed SqlTransitionRefused = There (There (There (There (There (There (There (There (There Here))))))))
everyStateListed SqlLargeObjectStored = There (There (There (There (There (There (There (There (There (There Here)))))))))
everyStateListed SqlGateRefused = There (There (There (There (There (There (There (There (There (There (There Here))))))))))
everyStateListed SqlLockShareExceeded = There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))
everyStateListed SqlNoDataFound = There (There (There (There (There (There (There (There (There (There (There (There (There Here))))))))))))

0 fourteenStates : length Grizzle.Sql.Ast.allSqlStates = 14
fourteenStates = Refl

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
-- Settings: the closed list of configuration parameters grizzle sets or reads. No isolation setting can be assigned,
-- so SERIALIZABLE and REPEATABLE READ cannot be written anywhere.

public export
data Setting
  = SetRole | StatementTimeout | LockTimeout | ClaimsRead | ClaimsWrite | PlanAdvice
  | AlwaysStoreAdviceDetails | FeedbackWarnings | SearchPath | RowSecurity | PlanCacheMode
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  | ServerVersionNum | Jit | Geqo | GeqoThreshold | JoinCollapseLimit | FromCollapseLimit | StashName
  | TransactionIsolation | TimeZone | DateStyle | IntervalStyle | ExtraFloatDigits
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | ServerVersionNum | MaxLocksPerTransaction | MaxConnections | AutovacuumWorkerSlots | MaxWorkerProcesses
  | MaxWalSenders | MaxPreparedTransactions | Jit | Geqo | GeqoThreshold | JoinCollapseLimit | FromCollapseLimit | StashName
  | TransactionIsolation | TimeZone | DateStyle | IntervalStyle | ExtraFloatDigits | DefaultTransactionReadOnly
  | TransactionReadOnly | LoadPasses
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
settingName MaxLocksPerTransaction = "max_locks_per_transaction"
settingName MaxConnections = "max_connections"
settingName AutovacuumWorkerSlots = "autovacuum_worker_slots"
settingName MaxWorkerProcesses = "max_worker_processes"
settingName MaxWalSenders = "max_wal_senders"
settingName MaxPreparedTransactions = "max_prepared_transactions"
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
settingName DefaultTransactionReadOnly = "default_transaction_read_only"
settingName TransactionReadOnly = "transaction_read_only"
-- a load's pass count, set by its apply function for its transaction (Lower.LoadApply)
settingName LoadPasses = "grizzle_l.passes"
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  AssignLoadPasses : Assignable LoadPasses
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  AssignLoadPasses : Assignable LoadPasses
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  AssignLoadPasses : Assignable LoadPasses
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  AssignLoadPasses : Assignable LoadPasses
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Literals: constants of the statement's own shape (a setting's name, a CHECK's pattern, the verifier's typed
-- arguments). A caller's value is always a parameter.

||| Whether a text holds U+0000, which no PostgreSQL text can.
public export
hasNul : String -> Bool
hasNul s = elem '\0' (unpack s)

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
public export
data SqlLit : Type where
  LitBool : Bool -> SqlLit
  LitInt : Integer -> SqlLit
  -- an exact decimal: its sign, its digits as one natural number, and how many of them follow the point
  LitNumeric : (negative : Bool) -> (unscaled : Nat) -> (scale : Nat) -> SqlLit
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  LitText : (s : String) -> (0 noNul : hasNul s = False) -> SqlLit
  LitBytes : Bytes -> SqlLit
  -- PostgreSQL's input text of a type: 'text'::type
  LitTyped : SqlType -> (s : String) -> (0 noNul : hasNul s = False) -> SqlLit
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  LitText : PgText -> SqlLit
  -- a text the compiler prints of printable ASCII alone (a pattern's ARE): no U+0000 by its type
  LitAscii : AsciiText -> SqlLit
  LitBytes : Bytes -> SqlLit
  -- PostgreSQL's input text of a type: 'text'::type
  LitTyped : SqlType -> PgText -> SqlLit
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
  -- the empty array of a type: '{}'::type[]
  LitEmptyArray : SqlType -> SqlLit

||| A text literal of a run-time text, or the U+0000 that refuses it.
public export
data TextLit = IsTextLit SqlLit | TextHasNul

export
textLit : String -> TextLit
textLit s with (hasNul s) proof p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  _ | False = IsTextLit (LitText s p)
=======
  _ | False = IsTextLit (LitText (MkPgText s p))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  _ | False = IsTextLit (LitText (MkPgText s p))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  _ | False = IsTextLit (LitText (MkPgText s p))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  _ | False = IsTextLit (LitText (MkPgText s p))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ | True = TextHasNul

||| A typed literal of a run-time input text, or the U+0000 that refuses it.
export
typedLit : SqlType -> String -> TextLit
typedLit t s with (hasNul s) proof p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  _ | False = IsTextLit (LitTyped t s p)
=======
  _ | False = IsTextLit (LitTyped t (MkPgText s p))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  _ | False = IsTextLit (LitTyped t (MkPgText s p))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  _ | False = IsTextLit (LitTyped t (MkPgText s p))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  _ | False = IsTextLit (LitTyped t (MkPgText s p))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  | FnPgSnapshotXmin | FnPgVisibleInSnapshot | FnNow | FnRight
  | FnConvertTo | FnDiv | FnBoolSend | FnInt2Send | FnInt4Send | FnInt8Send | FnFloat4Send
  | FnNumericSend | FnTrimScale | FnTextSend | FnUuidSend | FnDateSend | FnTimeSend | FnTimestampSend
  | FnTimestamptzSend
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | FnPgSnapshotXmin | FnPgVisibleInSnapshot | FnPgCurrentSnapshot | FnPgSnapshotXmax | FnNow | FnRight
  | FnConvertTo | FnDiv | FnBoolSend | FnInt2Send | FnInt4Send | FnInt8Send | FnFloat4Send
  | FnNumericSend | FnTrimScale | FnTextSend | FnUuidSend | FnDateSend | FnTimeSend | FnTimestampSend
  | FnTimestamptzSend | FnCurrentDatabase | FnHasDatabasePrivilege | FnJsonbExtractPathText
  | FnRecordImageNe | FnNumNulls | FnReverse | FnStringToArray | FnRegexpReplace | FnInt8Xor | FnDatePart | FnTimezone
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  | FnRegexpCount | FnInt4And
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  | FnRegexpCount | FnInt4And | FnIsEmpty | FnLowerInf | FnUpperInf | FnIsFinite
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | FnRegexpCount | FnInt4And | FnIsEmpty | FnLowerInf | FnUpperInf | FnIsFinite
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | FnRegexpCount | FnInt4And | FnIsEmpty | FnLowerInf | FnUpperInf | FnIsFinite
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
catalogFnName FnPgCurrentSnapshot = "pg_current_snapshot"
catalogFnName FnPgSnapshotXmax = "pg_snapshot_xmax"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
catalogFnName FnPgCurrentSnapshot = "pg_current_snapshot"
catalogFnName FnPgSnapshotXmax = "pg_snapshot_xmax"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
catalogFnName FnPgCurrentSnapshot = "pg_current_snapshot"
catalogFnName FnPgSnapshotXmax = "pg_snapshot_xmax"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
catalogFnName FnPgCurrentSnapshot = "pg_current_snapshot"
catalogFnName FnPgSnapshotXmax = "pg_snapshot_xmax"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
catalogFnName FnCurrentDatabase = "current_database"
catalogFnName FnHasDatabasePrivilege = "has_database_privilege"
catalogFnName FnJsonbExtractPathText = "jsonb_extract_path_text"
catalogFnName FnRecordImageNe = "record_image_ne"
catalogFnName FnNumNulls = "num_nulls"
catalogFnName FnReverse = "reverse"
catalogFnName FnStringToArray = "string_to_array"
catalogFnName FnRegexpReplace = "regexp_replace"
catalogFnName FnInt8Xor = "int8xor"
catalogFnName FnDatePart = "date_part"
catalogFnName FnTimezone = "timezone"
catalogFnName FnRegexpCount = "regexp_count"
catalogFnName FnInt4And = "int4and"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
catalogFnName FnIsEmpty = "isempty"
catalogFnName FnLowerInf = "lower_inf"
catalogFnName FnUpperInf = "upper_inf"
catalogFnName FnIsFinite = "isfinite"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An object a statement names: the checked schema's, spelled (`Named`), or the installation's own, an object of its
||| root's internals schema (`Internals`). A statement over the internals alone names no `Named` object, by its form.
public export
data ObjRef = Named QualIdent | Internals RootName Obj

||| The qualified name an object reference prints as.
public export
objIdent : ObjRef -> QualIdent
objIdent (Named q) = q
objIdent (Internals r o) = spellIn (InternalsSchema r) o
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

||| A function a statement calls: a pg_catalog one (bare; pg_catalog is searched first) or an installed one, qualified
||| (grizzle's own functions, each NOT NULL on NOT NULL arguments by its definition).
public export
data FnRef : Type where
  Catalog : CatalogFn -> FnRef
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Installed : QualIdent -> FnRef

||| A set-returning function, which stands only in FROM: pg_catalog's unnest, or an installed
||| function returning rows.
public export
data RowFn : Type where
  SrfUnnest : RowFn
  InstalledRows : QualIdent -> RowFn

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Installed : ObjRef -> FnRef

||| Whether a FROM subquery may read the FROM items before it (`LATERAL`). A FROM function always may (PostgreSQL reads a
||| function call in FROM as lateral), so only a subquery states it.
public export
data LateralMode = NonLateral | Lateral

||| A FROM function's column aliases: its columns' names (none: no alias list), or its columns' names and then its
||| ordinal's (`WITH ORDINALITY`, 1 the first row). An ordinal is named only after its columns' names: PostgreSQL reads
||| a lone alias as the first column's, so an ordinal without them cannot be stated.
public export
data FnColumns = FnCols (List SqlIdent) | FnColsOrdinal (List1 SqlIdent) SqlIdent


||| A set-returning pg_catalog function of one column, a ROWS FROM entry: `unnest(array)`, a one-dimensional array's
||| elements in order, or `generate_series(low, high)` of int8s, each integer from low to high.
public export
data SrfFn = SrfUnnest | SrfSeries

||| How many arguments a set-returning function takes.
public export
srfArity : SrfFn -> Nat
srfArity SrfUnnest = 1
srfArity SrfSeries = 2

||| How many arguments the functions of a ROWS FROM take together.
public export
srfsArityList : List (SrfFn, SqlIdent) -> Nat
srfsArityList [] = Z
srfsArityList ((f, _) :: fs) = srfArity f + srfsArityList fs

public export
srfsArity : List1 (SrfFn, SqlIdent) -> Nat
srfsArity (c ::: cs) = srfsArityList (c :: cs)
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
||| The transaction's isolation: READ COMMITTED, the only one grizzle runs (architecture 1.5).
public export
data TxIsolation = ReadCommitted

||| The lock ON CONFLICT DO SELECT takes on the row that won: none, or FOR KEY SHARE.
public export
data DoSelectLock = DoSelectNoLock | DoSelectKeyShare

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One-argument aggregates. Inside a GROUP BY (or over a non-empty input) each answers non-NULL; `EAggNullable`
||| types the ungrouped ones, which answer NULL on no rows. string_agg, of two arguments, is AggCall's own arm.
public export
data AggOp = AggSum | AggMin | AggMax | AggBoolAnd | AggBoolOr | AggArray
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The row lock a lock CTE takes on each row it returns: FOR KEY SHARE or FOR SHARE, a share mode, so a lock CTE never
||| moves a row and two of them never wait on each other.
public export
data SharedRowLock = KeyShareRows | ShareRows

||| One-argument aggregates (`AggAvg` PostgreSQL's avg). Each answers NULL on no rows, so an aggregate is `EAggNullable`
||| and prints only through `ECoalesce`, or `EAggOfGroup` over a group GROUP BY formed.
public export
data AggOp = AggSum | AggAvg | AggMin | AggMax | AggBoolAnd | AggBoolOr | AggArray

||| Whether an aggregate reads every input value or each distinct one once (`agg(DISTINCT x)`).
public export
data AggQuantifier = AggAll | AggDistinct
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

||| CTE materialization: the planner fence of an ordered lock set or a key-bound sub-problem.
public export
data CteMat = CteDefault | CteMaterialized

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Row locks a SELECT or DO SELECT may take. FOR UPDATE has no constructor (never on a referenced row).
public export
data RowLockClause = NoRowLock | RowLockKeyShare | RowLockShare | RowLockNoKeyUpdate

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A select item's label: its own, or the one PostgreSQL derives from the expression (a column's or a function's name).
public export
data ItemLabel = Labelled SqlIdent | DerivedLabel

||| The OLD / NEW names of a RETURNING list (PostgreSQL 18+), for a transition constraint's captures.
public export
data ReturningAliases = DefaultReturningAliases | CustomReturningAliases SqlIdent SqlIdent

------------------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
    AggUnary : (op : AggOp) -> (distinct : Bool) -> (arg : SqlExpr NotNull) -> (orderBy : List OrderItem) -> AggCall
    AggStringCall : (distinct : Bool) -> (value : SqlExpr NotNull) -> (delimiter : SqlExpr NotNull)
                 -> (orderBy : List OrderItem) -> AggCall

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
    EAggCount : (distinct : Bool) -> SqlExpr NotNull -> SqlExpr NotNull
    ||| An aggregate inside a GROUP BY: its group is never empty.
    EAggGrouped : AggCall -> SqlExpr NotNull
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
  data SelectDistinct = SelectAll | SelectDistinctAll | SelectDistinctOn (List1 (SqlExpr NotNull))

  public export
  data SelectItem = SelectExpr (SqlExpr NotNull) ItemLabel | SelectStar | SelectStarOf SqlIdent

  ||| Joins. LEFT, RIGHT and FULL have no constructor.
  public export
  data JoinKind = InnerJoin (SqlExpr NotNull) | CrossJoin
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Clause choices that hold no expression

||| OFFSET: none, or the fence `OFFSET 0` that keeps a subquery from being pulled up.
public export
data OffsetClause = NoOffset | OffsetFence

public export
data SelectDistinct = SelectAll | SelectDistinctAll

||| Rule arms form a set. A disjoint split and a lock stream retain multiplicity.
public export
data UnionKind = UnionDistinct | UnionAll

public export
data ConflictTarget = ConflictCols (List1 SqlIdent) | ConflictConstraint SqlIdent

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

------------------------------------------------------------------------------------------------------------------------
-- Expressions, queries and data-changing statements, indexed by `p`: how many positional parameters (`$1` … `$p`) the
-- statement holding them binds. A parameter is a `Fin p`, so `$0` and a `$n` past the statement's own parameters
-- cannot be written, and a statement with none (a PL/pgSQL statement, a CHECK, DDL) is at `p = 0`, where no `$n` exists.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Which side of a row a positioned page's rows stand on, in its order: at or after it ascending, at or before it
||| descending.
public export
data RowSide = AtOrAfter | AtOrBefore

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A subquery shares its statement's parameters.

mutual
  ||| One conjunct of a WHERE: a condition, or a sublink. PostgreSQL pulls an EXISTS up into a semi or anti join only
  ||| where it is an AND-ed conjunct of a WHERE (pull_up_sublinks recurses through AND alone), so a sublink is written
  ||| nowhere else: never under OR or NOT, in a CASE, a select list or an ON.
  public export
  data Conjunct : (p : Nat) -> Type where
    Holds : SqlExpr p NotNull -> Conjunct p
    ExistsIn : SelectStmt p -> Conjunct p
    NotExistsIn : SelectStmt p -> Conjunct p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| The rows whose order columns stand at or after (AtOrAfter), or at or before (AtOrBefore), the one row a subquery
    ||| finds, as one row comparison: `ROW(a, …) >= (SELECT …)`. It holds for no row where the subquery finds none (a
    ||| positioned page past its scope's last row reads nothing), so it is a conjunct of a WHERE, never a value. Plan.Rel's
    ||| positioned anchor: PostgreSQL runs the subquery once as an InitPlan and seeks its index from the row.
    AtOrPast : RowSide -> (columns : List1 (SqlExpr p NotNull)) -> SelectStmt p -> Conjunct p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  ||| A WHERE: its conjuncts, AND-ed.
  public export
  data WhereClause : (p : Nat) -> Type where
    NoWhere : WhereClause p
    WhereExpr : List1 (Conjunct p) -> WhereClause p

  public export
  data HavingClause : (p : Nat) -> Type where
    NoHaving : HavingClause p
    HavingExpr : SqlExpr p NotNull -> HavingClause p

  public export
  data LimitClause : (p : Nat) -> Type where
    NoLimit : LimitClause p
    LimitExpr : SqlExpr p NotNull -> LimitClause p

  public export
  data OrderItem : (p : Nat) -> Type where
    MkOrderItem : SqlExpr p NotNull -> SortDir -> OrderItem p

  public export
  data AggCall : (p : Nat) -> Type where
    AggUnary : (op : AggOp) -> AggQuantifier -> (arg : SqlExpr p NotNull) -> (orderBy : List (OrderItem p)) -> AggCall p

  ||| What a running aggregate accumulates over its window's rows: how many, the sum of a value, or the greatest of one.
  public export
  data RunningAgg : (p : Nat) -> Type where
    RunCount : RunningAgg p
    RunSum : SqlExpr p NotNull -> RunningAgg p
    RunMax : SqlExpr p NotNull -> RunningAgg p

  ||| An SQL expression of a statement binding `p` parameters, indexed by its nullity.
  public export
  data SqlExpr : (p : Nat) -> Nullity -> Type where
    ELit : SqlLit -> SqlExpr p NotNull
    ||| `$1` for FZ, `$2` for FS FZ, ...: one of the statement's own parameters.
    EParam : Fin p -> SqlExpr p NotNull
    ECol : (tableAlias : SqlIdent) -> (col : SqlIdent) -> SqlExpr p NotNull
    ||| A column written unqualified: the target table's in an UPDATE's SET list, or a CTE's in a recursive term.
    EUnqualCol : (col : SqlIdent) -> SqlExpr p NotNull
    ||| A PL/pgSQL variable or a function's parameter, by its spelled name.
    EVar : SqlIdent -> SqlExpr p NotNull
    ||| `VALUE` in a domain's CHECK.
    EDomainValue : SqlExpr p NotNull
    ||| `session_user`: the role the session connected as (a SECURITY DEFINER function's caller, never its owner).
    ESessionUser : SqlExpr p NotNull
    ||| `excluded.col` of ON CONFLICT DO UPDATE.
    EExcluded : (col : SqlIdent) -> SqlExpr p NotNull
    EFieldAccess : SqlExpr p NotNull -> (field : SqlIdent) -> SqlExpr p NotNull
    ||| `((cell).arm)[1]`: the one element of a sum cell's arm, read only where the cell's tag is that arm's (a CASE over
    ||| the tag, or a value made of that arm). The sum's domain CHECK holds the tagged arm's array to exactly one
    ||| element at index 1, every field present (Ddl.Objects' sum objects), so the element is never NULL there.
    ESumArm : (cell : SqlExpr p NotNull) -> (arm : SqlIdent) -> SqlExpr p NotNull
    EUnOp : UnOp -> SqlExpr p NotNull -> SqlExpr p NotNull
    EBinOp : BinOp -> SqlExpr p NotNull -> SqlExpr p NotNull -> SqlExpr p NotNull
    ECast : SqlExpr p NotNull -> SqlType -> SqlExpr p NotNull
    EFnCall : FnRef -> (args : List (SqlExpr p NotNull)) -> SqlExpr p NotNull
    ||| `set_config(name, value, true)`: an assignable setting, transaction-local always.
    ESetConfig : (s : Setting) -> (0 ok : Assignable s) -> SqlExpr p NotNull -> SqlExpr p NotNull
    ||| `current_setting(name)`: errors on a setting that does not exist, never NULL.
    ECurrentSetting : Setting -> SqlExpr p NotNull
    ||| `current_setting(name, true)`: NULL when the setting does not exist.
    ECurrentSettingMissingOk : Setting -> SqlExpr p Nullable
    EAggCountStar : SqlExpr p NotNull
    EAggNullable : AggCall p -> SqlExpr p Nullable
    ||| An aggregate of a non-null argument over a group its statement's GROUP BY formed of at least one row: never NULL,
    ||| so it prints with no COALESCE. Only a grouped statement with a group key writes one (Plan.Project's Grouped).
    EAggOfGroup : AggCall p -> SqlExpr p NotNull
    ECoalesce : SqlExpr p Nullable -> SqlExpr p NotNull -> SqlExpr p NotNull
    ECase : (whens : List1 (SqlExpr p NotNull, SqlExpr p NotNull)) -> (elseExpr : SqlExpr p NotNull) -> SqlExpr p NotNull
    ||| `CASE subject WHEN v THEN e … ELSE e END`: the subject evaluated once (a sum type's tag).
    ECaseSimple : (subject : SqlExpr p NotNull) -> (whens : List1 (SqlExpr p NotNull, SqlExpr p NotNull))
               -> (elseExpr : SqlExpr p NotNull) -> SqlExpr p NotNull
    EArray : (elemTy : SqlType) -> (elems : List (SqlExpr p NotNull)) -> SqlExpr p NotNull
    ERow : (fields : List1 (SqlExpr p NotNull)) -> SqlExpr p NotNull
    ||| `ARRAY(query)`: the empty array on no rows, never NULL.
    EArraySubquery : SelectStmt p -> SqlExpr p NotNull
    ||| `x = ANY (array)`
    EEqAny : SqlExpr p NotNull -> SqlExpr p NotNull -> SqlExpr p NotNull
    EInList : SqlExpr p NotNull -> List1 (SqlExpr p NotNull) -> SqlExpr p NotNull
    EBetween : SqlExpr p NotNull -> SqlExpr p NotNull -> SqlExpr p NotNull -> SqlExpr p NotNull
    ||| `x IS NFC NORMALIZED`: a test of the value's form, never of NULL.
    EIsNfc : SqlExpr p NotNull -> SqlExpr p NotNull
    ||| A running aggregate through this row: `agg OVER (PARTITION BY … ORDER BY … ROWS BETWEEN UNBOUNDED PRECEDING AND
    ||| CURRENT ROW)`. Its frame holds this row, so over a NOT NULL value it is never NULL.
    ERunning : RunningAgg p -> (partition : List (SqlExpr p NotNull)) -> (order : List1 (OrderItem p)) -> SqlExpr p NotNull
    ||| A running aggregate of the rows before this one (`... AND 1 PRECEDING`): NULL at a partition's first row, so it
    ||| prints only through `ECoalesce`.
    ERunningBefore : RunningAgg p -> (partition : List (SqlExpr p NotNull)) -> (order : List1 (OrderItem p)) -> SqlExpr p Nullable

  ||| A select list's term: an expression, or one stating a mark (Logical.Rel's DMark), `EXISTS (query)` as a value,
  ||| whether its query holds a row for the row the term stands in, never NULL, under negation, conjunction, disjunction
  ||| and a CASE's parts. PostgreSQL plans each as the SubPlan exists_<n>, run once per row and advised by
  ||| Plan.Project; its query is fenced (OFFSET 0), so no hashed alternative is planned. A mark is a select list's alone
  ||| (SelectTerm): no SqlExpr holds one, so no WHERE, ON, ORDER BY or GROUP BY can (an EXISTS in a WHERE is a
  ||| Conjunct, ExistsIn, pulled up into a join).
  public export
  data ItemExpr : (p : Nat) -> Type where
    ItemPlain : SqlExpr p NotNull -> ItemExpr p
    ItemMark : SelectStmt p -> ItemExpr p
    ItemNot : ItemExpr p -> ItemExpr p
    ItemAnd : ItemExpr p -> ItemExpr p -> ItemExpr p
    ItemOr : ItemExpr p -> ItemExpr p -> ItemExpr p
    ItemCase : (whens : List1 (ItemExpr p, ItemExpr p)) -> (elseItem : ItemExpr p) -> ItemExpr p

  public export
  data SelectItem : (p : Nat) -> Type where
    SelectExpr : SqlExpr p NotNull -> ItemLabel -> SelectItem p
    ||| A term a mark may stand in (ItemExpr), labelled.
    SelectTerm : ItemExpr p -> ItemLabel -> SelectItem p
    SelectStar : SelectItem p

  ||| Joins. LEFT, RIGHT and FULL have no constructor.
  public export
  data JoinKind : (p : Nat) -> Type where
    InnerJoin : SqlExpr p NotNull -> JoinKind p
    CrossJoin : JoinKind p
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

  ||| A FROM item. Every table reference carries a grizzle alias unique in its statement, so each advice target is
  ||| exact.
  public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  data FromItem : Type where
    FromTable : (table : QualIdent) -> (alias : SqlIdent) -> FromItem
    FromCte : (cte : SqlIdent) -> (alias : SqlIdent) -> FromItem
    FromSubquery : (isLateral : Bool) -> (query : SelectStmt) -> (alias : SqlIdent) -> FromItem
    FromFn : (isLateral : Bool) -> (fn : RowFn) -> (args : List (SqlExpr NotNull)) -> (alias : SqlIdent)
          -> (colAliases : List SqlIdent) -> FromItem
    FromValues : (rows : List1 (List1 (SqlExpr NotNull))) -> (alias : SqlIdent) -> (colAliases : List1 SqlIdent)
              -> FromItem
    FromJoin : (kind : JoinKind) -> (lhs : FromItem) -> (rhs : FromItem) -> FromItem

  ||| A query or a data-changing statement: a CTE's body, a PREPARE's, a PL/pgSQL statement's.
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

  ||| Only UNION ALL combines blocks.
  public export
  data SelectBody = BodySingle SelectCore | BodyUnionAll SelectCore (List1 SelectCore)

  public export
  data SelectStmt : Type where
    MkSelectStmt : (recursive : Bool) -> (ctes : List Cte) -> (body : SelectBody) -> (orderBy : List OrderItem)
                -> (limit : LimitClause) -> (offset : OffsetClause) -> (rowLock : RowLockClause) -> SelectStmt

  public export
  data SetAssign = MkSetAssign SqlIdent (SqlExpr NotNull)

  ||| An UPDATE's RETURNING, where OLD and NEW are both rows.
  public export
  data ReturningClause = NoReturning | ReturningItems ReturningAliases (List1 SelectItem)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  data FromItem : (p : Nat) -> Type where
    FromTable : (table : ObjRef) -> (alias : SqlIdent) -> FromItem p
    FromCte : (cte : SqlIdent) -> (alias : SqlIdent) -> FromItem p
    FromSubquery : LateralMode -> (query : SelectStmt p) -> (alias : SqlIdent) -> FromItem p
    ||| `unnest(a, …)`: its arrays read together, row by row (at least one: `unnest()` is no call PostgreSQL has).
    FromUnnest : (arrays : List1 (SqlExpr p NotNull)) -> (alias : SqlIdent) -> (columns : FnColumns) -> FromItem p
    ||| `pg_snapshot_xip(s) AS alias(column)`: a snapshot's in-progress transaction ids, one xid8 row each.
    FromSnapshotXip : (snapshot : SqlExpr p NotNull) -> (alias : SqlIdent) -> (column : SqlIdent) -> FromItem p
    ||| The schemas outside `own` the current role owns, or holds an object in that it owns, itself or through a role
    ||| it is a MEMBER of (pg_has_role), each once as `alias(column)`, a text: the installation owner fence's catalogue
    ||| read over pg_namespace, pg_class, pg_proc and pg_type, the system schemas, the rows of the public schema and of
    ||| every schema an extension is installed in, and every extension's members aside. One shared owner would bridge
    ||| two installations by ownership (QTI-service GRZ-2349).
    FromOwnedOutside : (own : List1 SqlIdent) -> (alias : SqlIdent) -> (column : SqlIdent) -> FromItem p
    ||| Every large object the database stores, one row each, as `alias(id, owner)`: its oid (int8) and its owner's
    ||| name (text), read from pg_catalog.pg_largeobject_metadata.
    FromLargeObjects : (alias : SqlIdent) -> (id : SqlIdent) -> (owner : SqlIdent) -> FromItem p
    ||| The role running the statement, one row as `alias(superuser, createRole)`: whether it is a superuser and whether it
    ||| may create roles (two bools, from pg_catalog.pg_roles).
    FromInstallerRole : (alias : SqlIdent) -> (superuser : SqlIdent) -> (createRole : SqlIdent) -> FromItem p
    ||| The role named `name` (a text) if it stands and the running role holds no ADMIN OPTION on it, as `alias(role)`, a
    ||| text: a role it could not act for (pg_has_role MEMBER WITH ADMIN OPTION).
    FromUnadministered : (name : SqlExpr p NotNull) -> (alias : SqlIdent) -> (role : SqlIdent) -> FromItem p
    ||| The extensions of `needed` the database's extensions schema does not hold, each once as `alias(name, schema)`,
    ||| two texts (the extension's name and that schema's): what `grizzle migrate` reads before a folder's transaction.
    FromExtensionsAbsent : (needed : List Extension) -> (alias : SqlIdent) -> (name : SqlIdent) -> (schema : SqlIdent)
                        -> FromItem p
    ||| An installed function returning rows.
    FromInstalled : (fn : ObjRef) -> (args : List (SqlExpr p NotNull)) -> (alias : SqlIdent) -> (columns : FnColumns)
                 -> FromItem p
    ||| `ROWS FROM (f1(..), f2(..), ...) AS alias(c1, c2, ...)`: each set-returning function beside its one column's name,
    ||| their rows read side by side (the k-th row of each together), its arguments in order, as many as the functions
    ||| take (`srfsArity`), so a call and its column are one entry and no call lacks an argument.
    FromRowsFrom : (calls : List1 (SrfFn, SqlIdent)) -> (args : Vect (srfsArity calls) (SqlExpr p NotNull)) -> (alias : SqlIdent)
                -> FromItem p
    FromJoin : (kind : JoinKind p) -> (lhs : FromItem p) -> (rhs : FromItem p) -> FromItem p

  ||| A query or a data-changing statement: a CTE's body, a program statement's, a PL/pgSQL statement's.
  public export
  data SqlBody : (p : Nat) -> Type where
    BodySelect : SelectStmt p -> SqlBody p
    BodyInsert : InsertStmt p -> SqlBody p
    BodyUpdate : UpdateStmt p -> SqlBody p
    BodyDelete : DeleteStmt p -> SqlBody p

  public export
  data Cte : (p : Nat) -> Type where
    MkCte : (name : SqlIdent) -> (cols : List SqlIdent) -> (mat : CteMat) -> (body : SqlBody p) -> Cte p
    ||| `name AS MATERIALIZED (SELECT items FROM from WHERE … ORDER BY order FOR KEY SHARE|FOR SHARE OF locked)`: the
    ||| rows of the table under the alias `locked` the query picks, each locked in `order` as the CTE returns it, every
    ||| one current when returned (READ COMMITTED rechecks a row a concurrent write changed, EvalPlanQual, and skips one
    ||| it deleted). The one row-locking read grizzle writes, and only as a WITH entry: a SelectStmt takes no row lock,
    ||| so a statement reading locked rows reads them through this entry, by name. No DISTINCT, grouping or set
    ||| operation stands beside the lock, which PostgreSQL refuses.
    MkLockCte : (name : SqlIdent) -> (items : List1 (SelectItem p)) -> (from : List (FromItem p)) -> (whereClause : WhereClause p)
             -> (order : List1 (OrderItem p)) -> (share : SharedRowLock) -> (locked : SqlIdent) -> Cte p

  public export
  data SelectCore : (p : Nat) -> Type where
    MkSelectCore : (distinct : SelectDistinct) -> (items : List1 (SelectItem p)) -> (from : List (FromItem p))
                -> (whereClause : WhereClause p) -> (groupBy : List (SqlExpr p NotNull)) -> (having : HavingClause p)
                -> SelectCore p

  public export
  data SelectBody : (p : Nat) -> Type where
    BodySingle : SelectCore p -> SelectBody p
    BodyUnion : UnionKind -> SelectCore p -> List1 (SelectCore p) -> SelectBody p

  ||| A SELECT: its WITH list (never RECURSIVE), its body, its order, LIMIT and OFFSET. It takes no row lock: no
  ||| FOR UPDATE, FOR NO KEY UPDATE, FOR SHARE or FOR KEY SHARE can be written.
  public export
  data SelectStmt : (p : Nat) -> Type where
    MkSelectStmt : (ctes : List (Cte p)) -> (body : SelectBody p) -> (orderBy : List (OrderItem p))
                -> (limit : LimitClause p) -> (offset : OffsetClause) -> SelectStmt p

  public export
  data SetAssign : (p : Nat) -> Type where
    MkSetAssign : SqlIdent -> SqlExpr p NotNull -> SetAssign p

  ||| An UPDATE's RETURNING, where OLD and NEW are both rows.
  public export
  data ReturningClause : (p : Nat) -> Type where
    NoReturning : ReturningClause p
    ReturningItems : ReturningAliases -> List1 (SelectItem p) -> ReturningClause p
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

  ||| An INSERT's or DELETE's RETURNING: the rows written or removed (no OLD of an insert, no NEW of a delete, which
  ||| would be NULL).
  public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

  ||| A data-changing statement's row filter. `DmlWhereCurrentOf`: a TID scan at any size.
  public export
  data DmlWhere = DmlNoWhere | DmlWhereExpr (SqlExpr NotNull) | DmlWhereCurrentOf SqlIdent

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
    ||| SET LOCAL name = 'value' (a string constant: every assignable setting reads its value from text).
    StmtSetLocal : (s : Setting) -> (0 ok : Assignable s) -> (value : String) -> SqlStmt
    ||| COPY qualified (columns) FROM STDIN (FORMAT binary): binary only, never ON_ERROR.
    StmtCopyFromStdin : (table : QualIdent) -> (cols : List1 SqlIdent) -> SqlStmt
    StmtPrepare : (name : SqlIdent) -> (paramTypes : List SqlType) -> (body : SqlBody) -> SqlStmt
    ||| EXPLAIN (COSTS OFF, FORMAT JSON[, PLAN_ADVICE]) EXECUTE name(literals)
    StmtExplainExecute : ExplainAdvice -> (name : SqlIdent) -> (args : List SqlLit) -> SqlStmt
    StmtDeallocate : (name : SqlIdent) -> SqlStmt
    ||| LOCK TABLE q, ... IN mode MODE [NOWAIT]: a migration's upfront locks.
    StmtLockTable : List1 QualIdent -> TableLockMode -> LockWait -> SqlStmt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  data RowsReturning : (p : Nat) -> Type where
    NoRowsReturned : RowsReturning p
    ReturningRows : List1 (SelectItem p) -> RowsReturning p

  public export
  data OnConflict : (p : Nat) -> Type where
    NoConflict : OnConflict p
    ConflictNothing : ConflictTarget -> OnConflict p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| ON CONFLICT DO NOTHING with no arbiter named: any unique violation skips the row. Naming none reads no column
    ||| (an inference's columns need SELECT, PostgreSQL 19 parse_clause.c), so a role holding INSERT alone may skip:
    ||| a change table's appends (Watch.Append), whose one unique constraint is its key.
    ConflictSkip : OnConflict p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ConflictUpdate : ConflictTarget -> List1 (SetAssign p) -> WhereClause p -> OnConflict p
    ConflictDoSelect : ConflictTarget -> DoSelectLock -> OnConflict p

  public export
  data InsertSource : (p : Nat) -> Type where
    InsertValues : List1 (List1 (SqlExpr p NotNull)) -> InsertSource p
    InsertSelect : SelectStmt p -> InsertSource p

  public export
  data InsertStmt : (p : Nat) -> Type where
    MkInsertStmt : (ctes : List (Cte p)) -> (table : ObjRef) -> (alias : SqlIdent) -> (cols : List1 SqlIdent)
                -> (source : InsertSource p) -> (onConflict : OnConflict p) -> (returning : RowsReturning p)
                -> InsertStmt p

  ||| A data-changing statement's row filter.
  public export
  data DmlWhere : (p : Nat) -> Type where
    DmlNoWhere : DmlWhere p
    DmlWhereExpr : List1 (Conjunct p) -> DmlWhere p

  public export
  data UpdateStmt : (p : Nat) -> Type where
    MkUpdateStmt : (ctes : List (Cte p)) -> (table : ObjRef) -> (alias : SqlIdent) -> (sets : List1 (SetAssign p))
                -> (from : List (FromItem p)) -> (whereClause : DmlWhere p) -> (returning : ReturningClause p)
                -> UpdateStmt p

  public export
  data DeleteStmt : (p : Nat) -> Type where
    MkDeleteStmt : (ctes : List (Cte p)) -> (table : ObjRef) -> (alias : SqlIdent) -> (usingItems : List (FromItem p))
                -> (whereClause : DmlWhere p) -> (returning : RowsReturning p) -> DeleteStmt p

||| A top statement, indexed by the parameters its text binds: a query or data-changing statement its own, every other
||| statement none. PREPARE states its body's parameter types, one per parameter, and EXPLAIN EXECUTE passes one literal
||| per parameter of the statement it names.
public export
data SqlStmt : (p : Nat) -> Type where
  StmtSelect : SelectStmt p -> SqlStmt p
  StmtInsert : InsertStmt p -> SqlStmt p
  StmtUpdate : UpdateStmt p -> SqlStmt p
  StmtDelete : DeleteStmt p -> SqlStmt p
  StmtBegin : TxIsolation -> TxAccessMode -> SqlStmt 0
  StmtCommit : SqlStmt 0
  StmtRollback : SqlStmt 0
  ||| COPY qualified (columns) FROM STDIN (FORMAT binary): binary only, never ON_ERROR.
  StmtCopyFromStdin : (table : QualIdent) -> (cols : List1 SqlIdent) -> SqlStmt 0
  ||| PREPARE name(types) AS body: each of the body's parameters typed.
  StmtPrepare : (name : SqlIdent) -> (types : Vect k SqlType) -> (body : SqlBody k) -> SqlStmt 0
  ||| EXPLAIN (COSTS OFF, FORMAT JSON[, PLAN_ADVICE]) EXECUTE name(literals)
  StmtExplainExecute : ExplainAdvice -> (name : SqlIdent) -> (args : Vect k SqlLit) -> SqlStmt 0
  ||| DEALLOCATE name: a prepared statement dropped from its session, so none outlives the transaction that made it.
  StmtDeallocate : (name : SqlIdent) -> SqlStmt 0
  ||| LOCK TABLE q, ... IN mode MODE [NOWAIT]: a migration's upfront locks.
  StmtLockTable : List1 QualIdent -> TableLockMode -> LockWait -> SqlStmt 0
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
-- PostgreSQL 19's statement limits (AxStmtLimits), decided before a statement is printed

||| Which limit a statement passed.
public export
data LimitViolation : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  TooManyParams : (found : Nat) -> (limit : Nat) -> LimitViolation
  TooManyFnArgs : (found : Nat) -> (limit : Nat) -> LimitViolation
  TooManyColumns : (found : Nat) -> (limit : Nat) -> LimitViolation
=======
  TooManyParams : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyFnArgs : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyColumns : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  TooManyParams : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyFnArgs : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyColumns : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  TooManyParams : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyFnArgs : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyColumns : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  TooManyParams : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyFnArgs : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
  TooManyColumns : (found : Nat) -> (limit : Nat) -> (0 past : LtNat limit found) -> LimitViolation
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A statement within PostgreSQL 19's hard limits: its parameters fit Bind (65,535), every call takes at most 100
||| arguments (FUNC_MAX_ARGS), every row and select list at most 1,664 columns.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

mutual
  wExpr : SqlExpr n -> Widths
  wExpr (ELit _) = none
  wExpr (EParam i) = MkWidths (S i) 0 0
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data WithinLimits : SqlStmt p -> Type where
  MkWithinLimits : (0 s : SqlStmt p) -> WithinLimits s

public export
data WithinLimitsResult : SqlStmt p -> Type where
  LimitsOk : (0 ok : WithinLimits s) -> WithinLimitsResult s
  LimitsExceeded : (violation : LimitViolation) -> WithinLimitsResult s

-- One walk gathers what a statement's tree states beyond its parameters (its index): the widest call, the widest row,
-- and every relation and installed function it names (read or written), in tree order.
public export
record Walk where
  constructor MkWalk
  fnArgs : Nat
  columns : Nat
  relations : List QualIdent

public export
widths : Nat -> Nat -> Walk
widths a c = MkWalk a c []

public export
none : Walk
none = widths 0 0

public export
named : ObjRef -> Walk
named (Named q) = MkWalk 0 0 [q]
named (Internals _ _) = widths 0 0

public export
join : Walk -> Walk -> Walk
join (MkWalk b c rs) (MkWalk y z qs) = MkWalk (max b y) (max c z) (rs ++ qs)

public export
listLength1 : List1 a -> Nat
listLength1 (_ ::: xs) = S (length xs)

public export
fnColumnCount : FnColumns -> Nat
fnColumnCount (FnCols cs) = length cs
fnColumnCount (FnColsOrdinal cs _) = S (listLength1 cs)

public export
fnNamed : FnRef -> Walk
fnNamed (Catalog _) = none
fnNamed (Installed o) = named o

mutual
  public export
  wExpr : SqlExpr p n -> Walk
  wExpr (ELit _) = none
  wExpr (EParam _) = none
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
  wExpr (ECol _ _) = none
  wExpr (EUnqualCol _) = none
  wExpr (EVar _) = none
  wExpr EDomainValue = none
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  wExpr (EAggCount _ e) = wExpr e
  wExpr (EAggGrouped c) = wAgg c
  wExpr (EAggNullable c) = wAgg c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  wExpr ESessionUser = none
  wExpr (EExcluded _) = none
  wExpr (EFieldAccess e _) = wExpr e
  wExpr (ESumArm e _) = wExpr e
  wExpr (EUnOp _ e) = wExpr e
  wExpr (EBinOp _ a b) = join (wExpr a) (wExpr b)
  wExpr (ECast e _) = wExpr e
  wExpr (EFnCall f as) = join (fnNamed f) (join (widths (length as) 0) (wExprs as))
  wExpr (ESetConfig _ _ v) = join (widths 3 0) (wExpr v)
  wExpr (ECurrentSetting _) = none
  wExpr (ECurrentSettingMissingOk _) = none
  wExpr EAggCountStar = none
  wExpr (EAggNullable c) = wAgg c
  wExpr (EAggOfGroup c) = wAgg c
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
  wExpr (ECoalesce a b) = join (wExpr a) (wExpr b)
  wExpr (ECase ((c, v) ::: ws) e) = join (join (wExpr c) (wExpr v)) (join (wPairs ws) (wExpr e))
  wExpr (ECaseSimple x ((c, v) ::: ws) e) =
    join (wExpr x) (join (join (wExpr c) (wExpr v)) (join (wPairs ws) (wExpr e)))
  wExpr (EArray _ es) = wExprs es
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  wExpr (ERow (f ::: fs)) = join (MkWidths 0 0 (S (length fs))) (join (wExpr f) (wExprs fs))
  wExpr (EArraySubquery q) = wSelect q
  wExpr (EExists q) = wSelect q
  wExpr (ENotExists q) = wSelect q
=======
  wExpr (ERow (f ::: fs)) = join (widths 0 (S (length fs))) (join (wExpr f) (wExprs fs))
  wExpr (EArraySubquery q) = wSelect q
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  wExpr (ERow (f ::: fs)) = join (widths 0 (S (length fs))) (join (wExpr f) (wExprs fs))
  wExpr (EArraySubquery q) = wSelect q
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  wExpr (ERow (f ::: fs)) = join (widths 0 (S (length fs))) (join (wExpr f) (wExprs fs))
  wExpr (EArraySubquery q) = wSelect q
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  wExpr (ERow (f ::: fs)) = join (widths 0 (S (length fs))) (join (wExpr f) (wExprs fs))
  wExpr (EArraySubquery q) = wSelect q
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  wExpr (EEqAny a b) = join (wExpr a) (wExpr b)
  wExpr (EInList a (b ::: bs)) = join (wExpr a) (join (wExpr b) (wExprs bs))
  wExpr (EBetween a b c) = join (wExpr a) (join (wExpr b) (wExpr c))
  wExpr (EIsNfc e) = wExpr e
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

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
  wAgg (AggStringCall _ v d os) = join (MkWidths 0 2 0) (join (wExpr v) (join (wExpr d) (wOrder os)))

  wWhere : WhereClause -> Widths
  wWhere NoWhere = none
  wWhere (WhereExpr e) = wExpr e

  wItem : SelectItem -> Widths
  wItem (SelectExpr e _) = wExpr e
  wItem SelectStar = none
  wItem (SelectStarOf _) = none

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
  wFrom (FromFn _ _ as _ cs) = join (MkWidths 0 (length as) (length cs)) (wExprs as)
  wFrom (FromValues (r ::: rs) _ cs) = join (MkWidths 0 0 (listLength1 cs)) (join (wRow r) (wRows rs))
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
  wDistinct (SelectDistinctOn (e ::: es)) = join (wExpr e) (wExprs es)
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
  wSelectBody (BodyUnionAll c (d ::: ds)) = join (wCore c) (join (wCore d) (wCores ds))

  wLimit : LimitClause -> Widths
  wLimit NoLimit = none
  wLimit (LimitExpr e) = wExpr e

  wCtes : List Cte -> Widths
  wCtes [] = none
  wCtes (MkCte _ cols _ b :: cs) = join (MkWidths 0 0 (length cols)) (join (wBody b) (wCtes cs))

  wBody : SqlBody -> Widths
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  wExpr (ERunning a ps (MkOrderItem e _ ::: os)) = join (wRunning a) (join (wExprs ps) (join (wExpr e) (wOrder os)))
  wExpr (ERunningBefore a ps (MkOrderItem e _ ::: os)) = join (wRunning a) (join (wExprs ps) (join (wExpr e) (wOrder os)))

  public export
  wRunning : RunningAgg p -> Walk
  wRunning RunCount = none
  wRunning (RunSum e) = join (widths 1 0) (wExpr e)
  wRunning (RunMax e) = join (widths 1 0) (wExpr e)

  public export
  wExprs : List (SqlExpr p NotNull) -> Walk
  wExprs [] = none
  wExprs (e :: es) = join (wExpr e) (wExprs es)

  public export
  wPairs : List (SqlExpr p NotNull, SqlExpr p NotNull) -> Walk
  wPairs [] = none
  wPairs ((a, b) :: rest) = join (join (wExpr a) (wExpr b)) (wPairs rest)

  public export
  wOrder : List (OrderItem p) -> Walk
  wOrder [] = none
  wOrder (MkOrderItem e _ :: rest) = join (wExpr e) (wOrder rest)

  public export
  wAgg : AggCall p -> Walk
  wAgg (AggUnary _ _ a os) = join (widths 1 0) (join (wExpr a) (wOrder os))

  public export
  wWhere : WhereClause p -> Walk
  wWhere NoWhere = none
  wWhere (WhereExpr (c ::: cs)) = join (wConj c) (wConjs cs)

  public export
  wConj : Conjunct p -> Walk
  wConj (Holds e) = wExpr e
  wConj (ExistsIn q) = wSelect q
  wConj (NotExistsIn q) = wSelect q
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  wConj (AtOrPast _ (c ::: cs) q) = join (wExpr c) (join (wExprs cs) (wSelect q))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  wConj (AtOrPast _ (c ::: cs) q) = join (wExpr c) (join (wExprs cs) (wSelect q))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  wConj (AtOrPast _ (c ::: cs) q) = join (wExpr c) (join (wExprs cs) (wSelect q))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  public export
  wConjs : List (Conjunct p) -> Walk
  wConjs [] = none
  wConjs (c :: cs) = join (wConj c) (wConjs cs)

  public export
  wItemExpr : ItemExpr p -> Walk
  wItemExpr (ItemPlain e) = wExpr e
  wItemExpr (ItemMark q) = wSelect q
  wItemExpr (ItemNot x) = wItemExpr x
  wItemExpr (ItemAnd a b) = join (wItemExpr a) (wItemExpr b)
  wItemExpr (ItemOr a b) = join (wItemExpr a) (wItemExpr b)
  wItemExpr (ItemCase ((c, v) ::: ws) e) = join (join (wItemExpr c) (wItemExpr v)) (join (wItemWhens ws) (wItemExpr e))

  public export
  wItemWhens : List (ItemExpr p, ItemExpr p) -> Walk
  wItemWhens [] = none
  wItemWhens ((c, v) :: rest) = join (join (wItemExpr c) (wItemExpr v)) (wItemWhens rest)

  public export
  wItem : SelectItem p -> Walk
  wItem (SelectExpr e _) = wExpr e
  wItem (SelectTerm i _) = wItemExpr i
  wItem SelectStar = none

  public export
  wItems : List (SelectItem p) -> Walk
  wItems [] = none
  wItems (i :: rest) = join (wItem i) (wItems rest)

  public export
  wRow : List1 (SqlExpr p NotNull) -> Walk
  wRow (e ::: es) = join (widths 0 (S (length es))) (join (wExpr e) (wExprs es))

  public export
  wRows : List (List1 (SqlExpr p NotNull)) -> Walk
  wRows [] = none
  wRows (r :: rs) = join (wRow r) (wRows rs)

  public export
  wFrom : FromItem p -> Walk
  wFrom (FromTable t _) = named t
  wFrom (FromCte _ _) = none
  wFrom (FromSubquery _ q _) = wSelect q
  wFrom (FromUnnest (a ::: as) _ cs) =
    join (widths (S (length as)) (fnColumnCount cs)) (join (wExpr a) (wExprs as))
  wFrom (FromSnapshotXip s _ _) = join (widths 1 1) (wExpr s)
  wFrom (FromOwnedOutside _ _ _) = widths 0 1
  wFrom (FromLargeObjects _ _ _) = widths 0 2
  wFrom (FromInstallerRole _ _ _) = widths 0 2
  wFrom (FromUnadministered ns _ _) = join (widths 0 1) (wExpr ns)
  wFrom (FromExtensionsAbsent _ _ _ _) = widths 0 2
  wFrom (FromInstalled fn as _ cs) = join (named fn) $ join (widths (length as) (fnColumnCount cs)) (wExprs as)
  wFrom (FromRowsFrom (_ ::: cs) as _) = join (widths 2 (S (length cs))) (wExprsV as)
  wFrom (FromJoin (InnerJoin on) a b) = join (wExpr on) (join (wFrom a) (wFrom b))
  wFrom (FromJoin CrossJoin a b) = join (wFrom a) (wFrom b)

  public export
  wExprsV : Vect n (SqlExpr p NotNull) -> Walk
  wExprsV [] = none
  wExprsV (e :: es) = join (wExpr e) (wExprsV es)

  public export
  wFroms : List (FromItem p) -> Walk
  wFroms [] = none
  wFroms (f :: fs) = join (wFrom f) (wFroms fs)

  public export
  wCore : SelectCore p -> Walk
  wCore (MkSelectCore _ (i ::: is) fr wh gb hv) =
    join (widths 0 (S (length is)))
      (join (wItem i) (join (wItems is) (join (wFroms fr) (join (wWhere wh) (join (wExprs gb) (wHaving hv))))))

  public export
  wHaving : HavingClause p -> Walk
  wHaving NoHaving = none
  wHaving (HavingExpr e) = wExpr e

  public export
  wCores : List (SelectCore p) -> Walk
  wCores [] = none
  wCores (c :: cs) = join (wCore c) (wCores cs)

  public export
  wSelectBody : SelectBody p -> Walk
  wSelectBody (BodySingle c) = wCore c
  wSelectBody (BodyUnion _ c (d ::: ds)) = join (wCore c) (join (wCore d) (wCores ds))

  public export
  wLimit : LimitClause p -> Walk
  wLimit NoLimit = none
  wLimit (LimitExpr e) = wExpr e

  public export
  wCtes : List (Cte p) -> Walk
  wCtes [] = none
  wCtes (MkCte _ cols _ b :: cs) = join (widths 0 (length cols)) (join (wBody b) (wCtes cs))
  wCtes (MkLockCte _ (i ::: is) fr wh (MkOrderItem oe _ ::: os) _ _ :: cs) =
    join (widths 0 (S (length is))) (join (wItem i) (join (wItems is) (join (wFroms fr) (join (wWhere wh) (join (wExpr oe) (join (wOrder os) (wCtes cs)))))))

  public export
  wBody : SqlBody p -> Walk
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
  wBody (BodySelect q) = wSelect q
  wBody (BodyInsert q) = wInsert q
  wBody (BodyUpdate q) = wUpdate q
  wBody (BodyDelete q) = wDelete q

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  wSelect : SelectStmt -> Widths
  wSelect (MkSelectStmt _ cs b os l _ _) = join (wCtes cs) (join (wSelectBody b) (join (wOrder os) (wLimit l)))

  wSets : List SetAssign -> Widths
  wSets [] = none
  wSets (MkSetAssign _ e :: rest) = join (wExpr e) (wSets rest)

  wSets1 : List1 SetAssign -> Widths
  wSets1 (MkSetAssign _ e ::: rest) = join (MkWidths 0 0 (S (length rest))) (join (wExpr e) (wSets rest))

  wReturning : ReturningClause -> Widths
  wReturning NoReturning = none
  wReturning (ReturningItems _ (i ::: is)) = join (MkWidths 0 0 (S (length is))) (join (wItem i) (wItems is))

  wConflict : OnConflict -> Widths
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  public export
  wSelect : SelectStmt p -> Walk
  wSelect (MkSelectStmt cs b os l _) = join (wCtes cs) (join (wSelectBody b) (join (wOrder os) (wLimit l)))

  public export
  wSets : List (SetAssign p) -> Walk
  wSets [] = none
  wSets (MkSetAssign _ e :: rest) = join (wExpr e) (wSets rest)

  public export
  wSets1 : List1 (SetAssign p) -> Walk
  wSets1 (MkSetAssign _ e ::: rest) = join (widths 0 (S (length rest))) (join (wExpr e) (wSets rest))

  public export
  wReturning : ReturningClause p -> Walk
  wReturning NoReturning = none
  wReturning (ReturningItems _ (i ::: is)) = join (widths 0 (S (length is))) (join (wItem i) (wItems is))

  public export
  wConflict : OnConflict p -> Walk
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
  wConflict (ConflictUpdate t ss wh) = join (wTarget t) (join (wSets1 ss) (wWhere wh))
  wConflict NoConflict = none
  wConflict (ConflictNothing t) = wTarget t
  wConflict (ConflictDoSelect t _) = wTarget t

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  wTarget : ConflictTarget -> Widths
  wTarget (ConflictCols cs) = MkWidths 0 0 (listLength1 cs)
  wTarget (ConflictConstraint _) = none

  wRowsReturning : RowsReturning -> Widths
  wRowsReturning NoRowsReturned = none
  wRowsReturning (ReturningRows (i ::: is)) = join (MkWidths 0 0 (S (length is))) (join (wItem i) (wItems is))

  wDml : DmlWhere -> Widths
  wDml (DmlWhereExpr e) = wExpr e
  wDml DmlNoWhere = none
  wDml (DmlWhereCurrentOf _) = none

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
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  wConflict (ConflictUpdate t ss wh) = join (wTarget t) (join (wSets1 ss) (wWhere wh))
  wConflict NoConflict = none
  wConflict (ConflictNothing t) = wTarget t
  wConflict ConflictSkip = none
  wConflict (ConflictDoSelect t _) = wTarget t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  public export
  wTarget : ConflictTarget -> Walk
  wTarget (ConflictCols cs) = widths 0 (listLength1 cs)
  wTarget (ConflictConstraint _) = none

  public export
  wRowsReturning : RowsReturning p -> Walk
  wRowsReturning NoRowsReturned = none
  wRowsReturning (ReturningRows (i ::: is)) = join (widths 0 (S (length is))) (join (wItem i) (wItems is))

  public export
  wDml : DmlWhere p -> Walk
  wDml (DmlWhereExpr (c ::: cs)) = join (wConj c) (wConjs cs)
  wDml DmlNoWhere = none

  public export
  wInsert : InsertStmt p -> Walk
  wInsert (MkInsertStmt cs t _ cols src oc ret) =
    join (named t) $ join (wCtes cs) (join (widths 0 (listLength1 cols)) (join (wSource src) (join (wConflict oc) (wRowsReturning ret))))

  public export
  wSource : InsertSource p -> Walk
  wSource (InsertValues (r ::: rs)) = join (wRow r) (wRows rs)
  wSource (InsertSelect q) = wSelect q

  public export
  wUpdate : UpdateStmt p -> Walk
  wUpdate (MkUpdateStmt cs t _ ss fr wh ret) =
    join (named t) $ join (wCtes cs) (join (wSets1 ss) (join (wFroms fr) (join (wDml wh) (wReturning ret))))

  public export
  wDelete : DeleteStmt p -> Walk
  wDelete (MkDeleteStmt cs t _ us wh ret) = join (named t) $ join (wCtes cs) (join (wFroms us) (join (wDml wh) (wRowsReturning ret)))

public export
wStmt : SqlStmt p -> Walk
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
wStmt (StmtSelect q) = wSelect q
wStmt (StmtInsert q) = wInsert q
wStmt (StmtUpdate q) = wUpdate q
wStmt (StmtDelete q) = wDelete q
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
wStmt (StmtCopyFromStdin _ cols) = MkWidths 0 0 (listLength1 cols)
wStmt (StmtPrepare _ ts b) = join (MkWidths (length ts) 0 0) (wBody b)
-- EXECUTE's arguments are the prepared statement's parameters, bounded by Bind's limit, not FUNC_MAX_ARGS
wStmt (StmtExplainExecute _ _ as) = MkWidths (length as) 0 0
wStmt (StmtBegin _ _) = none
wStmt StmtCommit = none
wStmt StmtRollback = none
wStmt (StmtSetLocal _ _ _) = none
wStmt (StmtDeallocate _) = none
wStmt (StmtLockTable ts _ _) = none

||| The statement's Bind parameter count: its producers number parameters densely from `$1`, so the highest index is
||| the count. PREPARE and EXECUTE bind none themselves.
export
paramCount : SqlStmt -> Nat
paramCount (StmtPrepare _ _ _) = 0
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
  if params w > maxParams then LimitsExceeded (TooManyParams (params w) maxParams)
  else if fnArgs w > maxArgs then LimitsExceeded (TooManyFnArgs (fnArgs w) maxArgs)
  else if columns w > maxCols then LimitsExceeded (TooManyColumns (columns w) maxCols)
  else LimitsOk (MkWithinLimits s)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
wStmt (StmtCopyFromStdin _ cols) = widths 0 (listLength1 cols)
wStmt (StmtPrepare _ _ b) = wBody b
wStmt (StmtExplainExecute _ _ _) = none
wStmt (StmtDeallocate _) = none
wStmt (StmtBegin _ _) = none
wStmt StmtCommit = none
wStmt StmtRollback = none
wStmt (StmtLockTable ts _ _) = none

||| A WHERE of one condition.
public export
whereHolds : SqlExpr p NotNull -> WhereClause p
whereHolds e = WhereExpr (Holds e ::: [])

||| A data-changing statement's filter of one condition.
public export
dmlHolds : SqlExpr p NotNull -> DmlWhere p
dmlHolds e = DmlWhereExpr (Holds e ::: [])

||| Every relation and installed function a statement body names, read or written, through every FROM item, CTE,
||| subquery and call, in tree order.
public export
relationsNamed : SqlBody p -> List QualIdent
relationsNamed b = (wBody b).relations

||| `$n` for each parameter listed, in order.
public export
paramExprs : List (Fin p) -> List (SqlExpr p NotNull)
paramExprs [] = []
paramExprs (f :: fs) = EParam f :: paramExprs fs

||| Parameters name no object and call nothing: a list of `$n`s walks to nothing.
public export
paramsWalkNone : (fs : List (Fin p)) -> wExprs (paramExprs fs) = MkWalk 0 0 []
paramsWalkNone [] = Refl
paramsWalkNone (_ :: fs) = rewrite paramsWalkNone fs in Refl

-- The Bind parameters a statement's execution passes: its own, or, for PREPARE and EXECUTE, the prepared body's (one
-- type, or one literal, each).
bindCount : {p : Nat} -> SqlStmt p -> Nat
bindCount (StmtPrepare _ ts _) = length ts
bindCount (StmtExplainExecute _ _ ls) = length ls
bindCount _ = p

||| Decide WithinLimits, in one walk over the statement.
export
checkWithinLimits : {p : Nat} -> (s : SqlStmt p) -> WithinLimitsResult s
checkWithinLimits s =
  let w = wStmt s
      params = bindCount s
      maxParams = cast {to = Nat} pgMaxBindParameters
      maxArgs = cast {to = Nat} pgMaxFunctionArgs
      maxCols = cast {to = Nat} pgMaxTupleColumns in
  case decEq (maxParams < params) True of
    Yes past => LimitsExceeded (TooManyParams params maxParams past)
    No _ => case decEq (maxArgs < fnArgs w) True of
      Yes past => LimitsExceeded (TooManyFnArgs (fnArgs w) maxArgs past)
      No _ => case decEq (maxCols < columns w) True of
        Yes past => LimitsExceeded (TooManyColumns (columns w) maxCols past)
        No _ => LimitsOk (MkWithinLimits s)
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
