module Grizzle.Sql.Ast

import Data.List1
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Base.Bytes

%default total

------------------------------------------------------------------------
-- Opaque SQL identifiers
------------------------------------------------------------------------

||| Opaque PostgreSQL identifier, guaranteed within NAMEDATALEN bytes.
||| Architectural invariant: minted only by `Grizzle.Name.spell`.
export
data SqlIdent : Type where
  MkSqlIdent : (raw : IdentBytes) -> SqlIdent

||| Mint a `SqlIdent` from validated `IdentBytes` (called only by `Grizzle.Name.spell`).
export
mintSqlIdent : IdentBytes -> SqlIdent
mintSqlIdent = MkSqlIdent

||| Extract the underlying `IdentBytes` for printing, advice targets, and parsing.
export
identBytes : SqlIdent -> IdentBytes
identBytes (MkSqlIdent b) = b

||| Round-trip identity supporting `Grizzle.Name.leftInverse`.
export
identBytesMint : (b : IdentBytes) -> identBytes (mintSqlIdent b) = b
identBytesMint _ = Refl

||| Injectivity of `identBytes` for identifier distinctness proofs.
export
sqlIdentInjective : {a, b : SqlIdent} -> identBytes a = identBytes b -> a = b
sqlIdentInjective {a = MkSqlIdent _} {b = MkSqlIdent _} prf = cong MkSqlIdent prf

||| UTF-8 spelling of a `SqlIdent` for SQL and plan-advice printing.
export
identText : SqlIdent -> String
-- HOLE identText_decode: decode validated UTF-8 `IdentBytes` to `String` via `Grizzle.Base.Bytes`.
identText (MkSqlIdent b) = ?identText_decode

||| Byte-exact equality on `SqlIdent`.
export
sqlIdentEq : SqlIdent -> SqlIdent -> Bool
-- HOLE sqlIdentEq_cmp: test byte equality of two `IdentBytes` via `Grizzle.Base.Bytes`.
sqlIdentEq (MkSqlIdent a) (MkSqlIdent b) = ?sqlIdentEq_cmp

||| Schema-qualified PostgreSQL identifier (`schema.name`).
public export
record QualIdent where
  constructor MkQualIdent
  schema : SqlIdent
  name   : SqlIdent

------------------------------------------------------------------------
-- Nullity, PostgreSQL types, literals, and operators
------------------------------------------------------------------------

||| Expression nullity index. Only `SqlExpr NotNull` may appear in SQL clauses or print.
public export
data Nullity = NotNull | Nullable

||| PostgreSQL internal types needed in generated statements beyond `ScalarTy`.
public export
data PgSysType
  = PgBool | PgInt4 | PgInt8 | PgText | PgBytea
  | PgOid | PgXid8 | PgTid | PgSnapshot | PgLsn

||| PostgreSQL value type reference for casts, typed literals, arrays, and parameters.
public export
data SqlType : Type where
  TyScalar : ScalarTy -> SqlType
  TySys    : PgSysType -> SqlType
  TyNamed  : QualIdent -> SqlType
  TyArray  : SqlType -> SqlType

||| NULL-free SQL literals.
public export
data SqlLit : Type where
  LitBool    : Bool -> SqlLit
  LitInt32   : Int32 -> SqlLit
  LitInt64   : Int64 -> SqlLit
  LitNumeric : String -> SqlLit
  LitText    : String -> SqlLit
  LitBytes   : Bytes -> SqlLit
  LitTyped   : SqlType -> String -> SqlLit

||| Unary operators preserving NOT NULL. No NULL-test operators exist.
public export
data UnOp = OpNot | OpNeg | OpBitNot

||| Binary operators preserving NOT NULL on NOT NULL operands.
||| No IS [NOT] DISTINCT FROM or nullable JSON path extraction operators exist.
public export
data BinOp
  = OpAnd | OpOr
  | OpEq | OpNeq | OpLt | OpLte | OpGt | OpGte
  | OpAdd | OpSub | OpMul | OpDiv | OpMod
  | OpConcat | OpLike | OpNotLike
  | OpRegexMatch | OpRegexNotMatch | OpRegexIMatch | OpRegexNotIMatch
  | OpContains | OpContainedBy | OpOverlaps
  | OpStrictLeft | OpStrictRight | OpNotExtendRight | OpNotExtendLeft | OpAdjacent
  | OpInetSubEq | OpInetSupEq | OpJsonHasKey
  | OpBitAnd | OpBitOr | OpBitXor | OpBitShl | OpBitShr

||| Fields for `EXTRACT(field FROM expr)`.
public export
data ExtractField
  = ExtYear | ExtMonth | ExtDay | ExtHour | ExtMinute | ExtSecond
  | ExtEpoch | ExtDow | ExtIsoDow | ExtDoy | ExtQuarter | ExtWeek
  | ExtMicrosecond | ExtMillisecond

||| Transaction isolation. REPEATABLE READ and SERIALIZABLE are unrepresentable.
public export
data TxIsolation = ReadCommitted

||| Transaction access mode.
public export
data TxAccessMode = ReadOnly | ReadWrite

||| Settings permitted in `SET LOCAL` utility statements (isolation excluded).
public export
data LocalSetting
  = SetPlanAdvice
  | SetAlwaysStoreAdviceDetails
  | SetFeedbackWarnings
  | SetPlanCacheMode
  | SetLockTimeout
  | SetStatementTimeout

||| Sort direction. No NULLS FIRST / NULLS LAST since values are NOT NULL.
public export
data SortDir = SortAsc | SortDesc

||| CTE materialization directive for optimizer fences and ordered lock CTEs.
public export
data CteMat = CteDefault | CteMaterialized | CteNotMaterialized

||| Row lock mode for SELECT and ON CONFLICT DO SELECT (FOR UPDATE excluded).
public export
data RowLockClause
  = NoRowLock | RowLockKeyShare | RowLockShare | RowLockNoKeyUpdate

||| Optional target alias.
public export
data OptAlias = NoAlias | AsAlias SqlIdent

||| RETURNING OLD / NEW alias bindings for transition-delta captures.
public export
data ReturningAliases
  = DefaultReturningAliases
  | CustomReturningAliases SqlIdent SqlIdent

||| Aggregate functions that return NULL on empty input unless grouped without FILTER.
public export
data AggOp
  = AggSum | AggAvg | AggMin | AggMax
  | AggBoolAnd | AggBoolOr | AggBitAnd | AggBitOr
  | AggArray | AggString | AggCustom QualIdent

------------------------------------------------------------------------
-- Expressions, queries, DML, and statements
------------------------------------------------------------------------

mutual
  public export
  data WhereClause = NoWhere | WhereExpr (SqlExpr NotNull)

  public export
  data HavingClause = NoHaving | HavingExpr (SqlExpr NotNull)

  public export
  data LimitClause = NoLimit | LimitExpr (SqlExpr NotNull)

  public export
  data OffsetClause = NoOffset | OffsetExpr (SqlExpr NotNull)

  public export
  data OrderItem = MkOrderItem (SqlExpr NotNull) SortDir

  public export
  data AggCall : Type where
    MkAggCall :
      (op : AggOp) ->
      (distinct : Bool) ->
      (args : List1 (SqlExpr NotNull)) ->
      (orderBy : List OrderItem) ->
      AggCall

  ||| SQL expression indexed by `Nullity`.
  ||| Only `NotNull` expressions print or appear in clauses; nullable forms
  ||| (ungrouped/filtered aggregates, scalar subqueries, nullable built-ins)
  ||| must pass through `ECoalesce` with a `NotNull` fallback.
  public export
  data SqlExpr : Nullity -> Type where
    ELit            : SqlLit -> SqlExpr NotNull
    ||| Positional bind parameter ($1 for 0, $2 for 1, ...); $0 is unrepresentable.
    EParam          : (zeroIdx : Nat) -> SqlExpr NotNull
    ECol            : (tableAlias : SqlIdent) -> (col : SqlIdent) -> SqlExpr NotNull
    EUnqualCol      : (col : SqlIdent) -> SqlExpr NotNull
    EFieldAccess    : SqlExpr NotNull -> (field : SqlIdent) -> SqlExpr NotNull
    EUnOp           : UnOp -> SqlExpr NotNull -> SqlExpr NotNull
    EBinOp          : BinOp -> SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull
    ECast           : SqlExpr NotNull -> SqlType -> SqlExpr NotNull
    EFnCall         : (fn : QualIdent) -> (args : List (SqlExpr NotNull)) -> SqlExpr NotNull
    EFnCallNullable : (fn : QualIdent) -> (args : List (SqlExpr NotNull)) -> SqlExpr Nullable
    EAggCountStar   : (filt : WhereClause) -> SqlExpr NotNull
    EAggCount       : (distinct : Bool) -> SqlExpr NotNull -> (filt : WhereClause) -> SqlExpr NotNull
    EAggGrouped     : AggCall -> SqlExpr NotNull
    EAggNullable    : AggCall -> (filt : WhereClause) -> SqlExpr Nullable
    ECoalesce       : SqlExpr Nullable -> SqlExpr NotNull -> SqlExpr NotNull
    ECase           : (whens : List1 (SqlExpr NotNull, SqlExpr NotNull)) -> (elseExpr : SqlExpr NotNull) -> SqlExpr NotNull
    EArray          : (elemTy : SqlType) -> (elems : List (SqlExpr NotNull)) -> SqlExpr NotNull
    ERow            : (fields : List1 (SqlExpr NotNull)) -> SqlExpr NotNull
    EArraySubquery  : SelectStmt -> SqlExpr NotNull
    EScalarSubquery : SelectStmt -> SqlExpr Nullable
    EExists         : SelectStmt -> SqlExpr NotNull
    ENotExists      : SelectStmt -> SqlExpr NotNull
    EAnyArray       : SqlExpr NotNull -> BinOp -> SqlExpr NotNull -> SqlExpr NotNull
    EAllArray       : SqlExpr NotNull -> BinOp -> SqlExpr NotNull -> SqlExpr NotNull
    EInList         : SqlExpr NotNull -> List1 (SqlExpr NotNull) -> SqlExpr NotNull
    ENotInList      : SqlExpr NotNull -> List1 (SqlExpr NotNull) -> SqlExpr NotNull
    EBetween        : SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull
    EExtract        : ExtractField -> SqlExpr NotNull -> SqlExpr NotNull
    EAtTimeZone     : SqlExpr NotNull -> SqlExpr NotNull -> SqlExpr NotNull

  public export
  data SelectDistinct
    = SelectAll
    | SelectDistinctAll
    | SelectDistinctOn (List1 (SqlExpr NotNull))

  public export
  data SelectItem
    = SelectExpr (SqlExpr NotNull) OptAlias
    | SelectStar SqlIdent

  ||| Join kind. Outer joins (LEFT, RIGHT, FULL) are unrepresentable.
  public export
  data JoinKind = InnerJoin (SqlExpr NotNull) | CrossJoin

  ||| FROM-clause item with mandatory unique aliases for exact plan-advice targets.
  public export
  data FromItem : Type where
    FromTable    : (table : QualIdent) -> (alias : SqlIdent) -> FromItem
    FromCte      : (cte : SqlIdent) -> (alias : SqlIdent) -> FromItem
    FromSubquery : (isLateral : Bool) -> (query : SelectStmt) -> (alias : SqlIdent) -> FromItem
    FromFn       : (isLateral : Bool) -> (fn : QualIdent) -> (args : List (SqlExpr NotNull)) ->
                   (withOrdinality : Bool) -> (alias : SqlIdent) -> (colAliases : List SqlIdent) -> FromItem
    FromValues   : (rows : List1 (List1 (SqlExpr NotNull))) -> (alias : SqlIdent) -> (colAliases : List1 SqlIdent) -> FromItem
    FromJoin     : (kind : JoinKind) -> (lhs : FromItem) -> (rhs : FromItem) -> FromItem

  public export
  data CteBody
    = CteSelect SelectStmt
    | CteInsert InsertStmt
    | CteUpdate UpdateStmt
    | CteDelete DeleteStmt

  public export
  data Cte : Type where
    MkCte : (name : SqlIdent) -> (cols : List SqlIdent) -> (mat : CteMat) -> (body : CteBody) -> Cte

  public export
  data SelectCore : Type where
    MkSelectCore :
      (distinct : SelectDistinct) ->
      (items : List1 SelectItem) ->
      (from : List FromItem) ->
      (whereClause : WhereClause) ->
      (groupBy : List (SqlExpr NotNull)) ->
      (having : HavingClause) ->
      SelectCore

  ||| Query body. Only UNION ALL is representable (no UNION distinct, INTERSECT, EXCEPT).
  public export
  data SelectBody
    = BodySingle SelectCore
    | BodyUnionAll SelectCore (List1 SelectCore)

  public export
  data SelectStmt : Type where
    MkSelectStmt :
      (recursive : Bool) ->
      (ctes : List Cte) ->
      (body : SelectBody) ->
      (orderBy : List OrderItem) ->
      (limit : LimitClause) ->
      (offset : OffsetClause) ->
      (rowLock : RowLockClause) ->
      SelectStmt

  public export
  data SetAssign = MkSetAssign SqlIdent (SqlExpr NotNull)

  public export
  data ReturningClause
    = NoReturning
    | ReturningItems ReturningAliases (List1 SelectItem)

  public export
  data ConflictTarget
    = ConflictAny
    | ConflictCols (List1 SqlIdent) WhereClause
    | ConflictConstraint SqlIdent

  public export
  data OnConflict
    = NoConflict
    | ConflictNothing ConflictTarget
    | ConflictUpdate ConflictTarget (List1 SetAssign) WhereClause
    | ConflictDoSelect ConflictTarget RowLockClause WhereClause

  public export
  data InsertSource
    = InsertValues (List1 (List1 (SqlExpr NotNull)))
    | InsertSelect SelectStmt

  public export
  data InsertStmt : Type where
    MkInsertStmt :
      (ctes : List Cte) ->
      (table : QualIdent) ->
      (alias : OptAlias) ->
      (cols : List1 SqlIdent) ->
      (source : InsertSource) ->
      (onConflict : OnConflict) ->
      (returning : ReturningClause) ->
      InsertStmt

  public export
  data DmlWhere
    = DmlNoWhere
    | DmlWhereExpr (SqlExpr NotNull)
    | DmlWhereCurrentOf SqlIdent

  public export
  data UpdateStmt : Type where
    MkUpdateStmt :
      (ctes : List Cte) ->
      (table : QualIdent) ->
      (alias : SqlIdent) ->
      (sets : List1 SetAssign) ->
      (from : List FromItem) ->
      (whereClause : DmlWhere) ->
      (returning : ReturningClause) ->
      UpdateStmt

  public export
  data DeleteStmt : Type where
    MkDeleteStmt :
      (ctes : List Cte) ->
      (table : QualIdent) ->
      (alias : SqlIdent) ->
      (usingItems : List FromItem) ->
      (whereClause : DmlWhere) ->
      (returning : ReturningClause) ->
      DeleteStmt

  public export
  data PrepBody
    = PrepSelect SelectStmt
    | PrepInsert InsertStmt
    | PrepUpdate UpdateStmt
    | PrepDelete DeleteStmt

  ||| Top-level SQL statement AST.
  public export
  data SqlStmt : Type where
    StmtSelect         : SelectStmt -> SqlStmt
    StmtInsert         : InsertStmt -> SqlStmt
    StmtUpdate         : UpdateStmt -> SqlStmt
    StmtDelete         : DeleteStmt -> SqlStmt
    StmtBegin          : TxIsolation -> TxAccessMode -> SqlStmt
    StmtCommit         : SqlStmt
    StmtRollback       : SqlStmt
    StmtSetLocal       : LocalSetting -> String -> SqlStmt
    ||| Binary COPY into a staging table (no text/CSV mode, no ON_ERROR SET_NULL).
    StmtCopyFromStdin  : (table : QualIdent) -> (cols : List1 SqlIdent) -> SqlStmt
    StmtPrepare        : (name : SqlIdent) -> (paramTypes : List SqlType) -> (body : PrepBody) -> SqlStmt
    StmtExplainExecute : (withPlanAdvice : Bool) -> (name : SqlIdent) -> (args : List (SqlExpr NotNull)) -> SqlStmt
    StmtDeallocate     : (name : SqlIdent) -> SqlStmt

------------------------------------------------------------------------
-- PostgreSQL 19 structural limits proof
------------------------------------------------------------------------

||| PostgreSQL 19 structural limit exceeded by a statement.
public export
data LimitViolation : Type where
  TooManyParams     : (found : Nat) -> (limit : Nat) -> LimitViolation
  TooManyFnArgs     : (found : Nat) -> (limit : Nat) -> LimitViolation
  TooManyColumns    : (found : Nat) -> (limit : Nat) -> LimitViolation
  JoinProblemTooBig : (found : Nat) -> (limit : Nat) -> LimitViolation

||| Erased proof that a `SqlStmt` obeys PostgreSQL 19's hard structural limits
||| (bind parameter count, function argument count, column width, and join-problem size).
export
data WithinLimits : SqlStmt -> Type where
  MkWithinLimits : {0 stmt : SqlStmt} -> WithinLimits stmt

||| Monomorphic result sum of `checkWithinLimits`.
public export
data WithinLimitsResult : SqlStmt -> Type where
  LimitsOk       : (0 ev : WithinLimits stmt) -> WithinLimitsResult stmt
  LimitsExceeded : (violation : LimitViolation) -> WithinLimitsResult stmt

||| Verify a `SqlStmt` against PostgreSQL 19's structural limits from `Grizzle.PgAxiom`.
export
checkWithinLimits : (stmt : SqlStmt) -> WithinLimitsResult stmt
-- HOLE checkWithinLimits_walk: walk `stmt` structurally checking max bind parameter index, max function argument count, max column width, and max relations per join problem (stopping at subquery and CTE fences) against `Grizzle.PgAxiom`'s PostgreSQL 19 limits, returning `LimitsOk` or the first `LimitsExceeded`.
checkWithinLimits stmt = ?checkWithinLimits_walk
