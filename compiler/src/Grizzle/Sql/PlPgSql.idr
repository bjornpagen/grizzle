module Grizzle.Sql.PlPgSql

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import public Grizzle.Sql.Ast
import public Grizzle.Sql.Advice

%default total

-- The installed PL/pgSQL functions of writes (`w_…`) and loads' applies (`a_…`), as data. PL/pgSQL, not BEGIN ATOMIC
-- SQL, because it plans each statement lazily, so every statement runs under its own advice (the printer writes
-- `SET LOCAL pg_plan_advice.advice = '…'` before each statement, the empty text where it plans no choice, so no
-- statement inherits another's); it passes database-stamped values between statements in variables; and `INTO
-- STRICT` gives exact cardinality One. Fixed by the printer, so no function can differ: SECURITY DEFINER, VOLATILE,
-- the five settings of every grizzle function (search_path = pg_catalog, row_security = on, plan_cache_mode =
-- force_generic_plan, pg_plan_advice.advice = '', grizzle_w.claims = ''), the claims set from the prologue's
-- grizzle_r.claims first, then the READ COMMITTED guard (SQLSTATE 25Z01). Every native constraint grizzle creates is NOT
-- DEFERRABLE (Ddl.Object), so each is checked at its own statement's end, inside the call; the function sets no
-- constraint mode, so a caller's own deferred constraints keep theirs (no SET CONSTRAINTS ALL).

||| An advisory lock's mode: `pg_advisory_xact_lock` or its `_shared` form.
public export
data AdvisoryMode = LockExclusive | LockShared

||| Which advisory lock tier a lock key belongs to:
||| - `LockTierBase`: Tier-1 1-arg `pg_advisory_xact_lock(int8)` (`objsubid = 1`: declared groups, grains, constraint
|||   keys, stored keys, whole relations), acquired first in ascending `int8` order.
||| - `LockTierUnique`: Tier-2 2-arg `pg_advisory_xact_lock(int4, int4)` (`objsubid = 2`: secondary unique keys and
|||   existing secondary unique keys read under a held Tier-1 declared lock group), mathematically disjoint from Tier 1
|||   in PostgreSQL's lock manager and acquired strictly after Tier 1 in ascending `int8` order (before any row locks).
public export
data LockTier = LockTierBase | LockTierUnique

public export
Eq LockTier where
  LockTierBase == LockTierBase = True
  LockTierUnique == LockTierUnique = True
  _ == _ = False

||| The lock ids of one rank of the lock plan: `keys` answers one `int8` column of lock ids (each the SHA-256-derived
||| id of a lock group's key, computed by the lowering), all taken in `mode` within `tier`. Within each tier the lock
||| statement takes every id once, in its strongest requested mode, ordered by the id alone; Tier 1 strictly precedes
||| Tier 2 (`objsubid = 1` vs `objsubid = 2`, mathematically disjoint), so no wait cycle can ever pass through advisory
||| locks, even across generations or under 64-bit hash collisions.
public export
record LockKey where
  constructor MkLockKey
  tier : LockTier
  rank : Bits32
  mode : AdvisoryMode
  keys : SelectStmt 0

||| The evidence an installation's functions and statements carry, both erased and both defined above this module: a
||| lock statement's keys (and the advice its key reads run under) are the ones the lock analysis ordered for its program
||| (`locks`), and a statement's advice is its plan's (`advice`). The pipeline fixes one value of it per installation
||| (the planner's), so a function body cannot hold a lock statement or an advice no proof produced, and this module
||| imports neither the analysis nor the planner.
public export
record Evidence where
  constructor MkEvidence
  locks : DeclPath -> List LockKey -> Advice -> Type
  advice : {ar : Nat} -> SqlBody ar -> Advice -> Type

||| The evidence of objects that hold no function body (a role, a grant, a table, an object read back from its stored
||| form): nothing to prove. The pipeline's output names the planner's evidence, never this.
public export
NoBodies : Evidence
NoBodies = MkEvidence (\_, _, _ => ()) (\_, _ => ())

||| A statement's advice, with why it is that statement's: its plan's (`Planned`, the planner's evidence alone mints
||| it), or none, for a statement naming no object but the installation's internals (`Internal`, its form's: every object it
||| names, through every FROM item, CTE, subquery and call, is an `Internals` reference, proved by reducing the walk).
public export
data Advised : (0 ev : Evidence) -> SqlBody ar -> Type where
  Planned : (a : Advice) -> (0 by : ev.advice b a) -> Advised ev b
  Internal : (0 only : relationsNamed b = []) -> Advised ev b

||| The advice an Advised statement runs under.
public export
adviceOf : Advised ev b -> Advice
adviceOf (Planned a _) = a
adviceOf (Internal _) = noAdvice

||| Where a body statement's rows go.
public export
data Capture : Type where
  ||| Run for its effect (a SELECT runs as PERFORM).
  NoCapture : Capture
  ||| Each returned column `label` appended to its array `var`, the rows a data-changing statement returns (an insert's
  ||| added tuples): `WITH __c AS (<sql>) SELECT var || coalesce(array_agg(__c.label), '{}'), … INTO var, … FROM __c`, one
  ||| statement, so the arrays stand row for row.
  AppendColumns : (columns : List1 (SqlIdent, SqlIdent)) -> Capture
  ||| `INTO STRICT vars`: exactly one row, else the call fails (P0002 / P0003), never a NULL variable.
  ExactlyInto : List1 SqlIdent -> Capture
  ||| The rows the statement affected (`GET DIAGNOSTICS var = ROW_COUNT` right after it, unwrapped).
  RowCountInto : (var : SqlIdent) -> Capture
  ||| A committed outcome arm's SELECT: if `armOut` is still NULL (for `armIx > 0`), opens cursor `__p`, fetches its
  ||| single row into `__r`, sets `armOut := armIx` and assigns each `(label, outCol, ty)` scalar OUT parameter.
  OutcomeArmInto : (armIx : Nat) -> (armOut : SqlIdent) -> (columns : List (SqlIdent, SqlIdent, SqlType)) -> Capture

||| Whether a pre-state outcome arm check fires when its SELECT yields a row (`FireWhenPresent`) or yields none (`FireWhenAbsent`).
public export
data ArmFire = FireWhenPresent | FireWhenAbsent

||| Why a change by key refuses a submitted key: no stored row held it, or the call submitted it twice. Its statement
||| answers each refused key beside its reason's code (keyedFailureCode), and the call raises the reason's SQLSTATE.
public export
data KeyedFailure = KeyUnheld | KeyTwice

||| A reason's code in a keyed statement's reason column.
public export
keyedFailureCode : KeyedFailure -> Nat
keyedFailureCode KeyUnheld = 1
keyedFailureCode KeyTwice = 2

||| No two reasons share a code, so the keys each reason gathers by its code are exactly that reason's.
export
keyedFailureCodeInjective : (a, b : KeyedFailure) -> keyedFailureCode a = keyedFailureCode b -> a = b
keyedFailureCodeInjective KeyUnheld KeyUnheld _ = Refl
keyedFailureCodeInjective KeyTwice KeyTwice _ = Refl
keyedFailureCodeInjective KeyUnheld KeyTwice Refl impossible
keyedFailureCodeInjective KeyTwice KeyUnheld Refl impossible

||| What a set-wise check raises: a constraint's violation (23514, check_violation: a commit-time probe's), a key's
||| conflict (23505, unique_violation: a replayed insert whose row differs from the one stored under its key), a
||| change by key's refusal of a submitted key, by its reason, or a write-once group's key another transaction founded
||| (23503, foreign_key_violation: the key's rows are that transaction's, Lower.Founding).
public export
data CheckState = CheckViolation | KeyConflict | RangeConflict | KeyRefused KeyedFailure | KeyFoundedElsewhere | OutcomeArmCheck ArmFire

||| The SQLSTATE a check raises: an unheld key P0002 (no_data_found), a key submitted twice 21000
||| (cardinality_violation, as PostgreSQL raises for a row changed twice), or a pre-state outcome arm GZ006.
public export
checkSqlstate : CheckState -> SqlState
checkSqlstate CheckViolation = SqlCheckViolation
checkSqlstate KeyConflict = SqlUniqueViolation
checkSqlstate RangeConflict = SqlExclusionViolation
checkSqlstate (KeyRefused KeyUnheld) = SqlNoDataFound
checkSqlstate (KeyRefused KeyTwice) = SqlCardinalityViolation
checkSqlstate KeyFoundedElsewhere = SqlForeignKeyViolation
checkSqlstate (OutcomeArmCheck _) = SqlOutcomeRefused

||| A set-wise check, run after the body's statements: when `violation` answers any row, the call raises its state's
||| SQLSTATE naming `constraint`, every violating row's `key` columns in DETAIL (one array literal of the keys' texts,
||| sorted), so the caller learns its violating rows without another read.
public export
record CheckSpec (0 ev : Evidence) (ar : Nat) where
  constructor MkCheckSpec
  state : CheckState
  constraint : SqlIdent
  key : List1 SqlIdent
  violation : SelectStmt ar
  advice : Advised ev (BodySelect violation)

||| A SQLSTATE PostgreSQL raises as it checks a constraint natively while a statement runs: a foreign key's (23503,
||| foreign_key_violation), a key's (23505, unique_violation), or an overlap key's (23P01, exclusion_violation).
public export
data NativeCondition = ForeignKeyViolation | UniqueViolation | ExclusionViolation

public export
Eq NativeCondition where
  ForeignKeyViolation == ForeignKeyViolation = True
  UniqueViolation == UniqueViolation = True
  ExclusionViolation == ExclusionViolation = True
  _ == _ = False

||| The condition's SQLSTATE.
public export
conditionSqlstate : NativeCondition -> SqlState
conditionSqlstate ForeignKeyViolation = SqlForeignKeyViolation
conditionSqlstate UniqueViolation = SqlUniqueViolation
conditionSqlstate ExclusionViolation = SqlExclusionViolation

||| One constraint PostgreSQL checks natively as a statement runs, and how the call reports its violation: the
||| planner's probe, run after the statement's rollback, answers the caller's violating keys (its select list's columns
||| `key`), and the call re-raises the same SQLSTATE naming the constraint, the keys in DETAIL as a set-wise check's
||| are (an array literal of the keys' texts, sorted). The keys are the caller's own submitted projection, never a parent's.
public export
data NativeRefusal : (0 ev : Evidence) -> (ar : Nat) -> Type where
  MkNativeRefusal : (condition : NativeCondition) -> (constraint : SqlIdent) -> (key : List1 SqlIdent)
                 -> (probe : SelectStmt ar) -> (advice : Advised ev (BodySelect probe)) -> NativeRefusal ev ar
  ||| A native constraint whose refusal probe reads an imported relation (a cross-installation foreign key): its
  ||| probe runs in an InternalsRole law judge reading the consumer's law barrier view.
  JudgeNativeRefusal : (condition : NativeCondition) -> (constraint : SqlIdent)
                    -> (call : SqlExpr ar NotNull) -> NativeRefusal ev ar

public export
condition : NativeRefusal ev ar -> NativeCondition
condition (MkNativeRefusal c _ _ _ _) = c
condition (JudgeNativeRefusal c _ _) = c

-- Eager boolean conjunction kept local to PlPgSql so `isPlainRead` reduces in callers' types without extra imports.
public export
plainAnd : Bool -> Bool -> Bool
plainAnd True b = b
plainAnd False _ = False

mutual
  public export
  plainExpr : SqlExpr p n -> Bool
  plainExpr (ELit _) = True
  plainExpr (EParam _) = True
  plainExpr (ECol _ _) = True
  plainExpr (EUnqualCol _) = True
  plainExpr (EVar _) = True
  plainExpr EDomainValue = True
  plainExpr ESessionUser = True
  plainExpr (EExcluded _) = True
  plainExpr (EFieldAccess e _) = plainExpr e
  plainExpr (ESumArm e _) = plainExpr e
  plainExpr (EArrayFirst e) = plainExpr e
  plainExpr (EUnOp _ e) = plainExpr e
  plainExpr (EBinOp _ a b) = plainAnd (plainExpr a) (plainExpr b)
  plainExpr (ECast e _) = plainExpr e
  plainExpr (EFnCall _ as) = plainExprs as
  plainExpr (ESetConfig _ _ v) = plainExpr v
  plainExpr (ECurrentSetting _) = True
  plainExpr (ECurrentSettingMissingOk _) = True
  plainExpr (EArrayLower e) = plainExpr e
  plainExpr (EArrayNdims e) = plainExpr e
  plainExpr (EArrayNoNulls _ e) = plainExpr e
  plainExpr EAggCountStar = True
  plainExpr (EAggNullable c) = plainAgg c
  plainExpr (EAggOfGroup c) = plainAgg c
  plainExpr (ECoalesce a b) = plainAnd (plainExpr a) (plainExpr b)
  plainExpr (ECase ((c, v) ::: ws) e) = plainAnd (plainAnd (plainExpr c) (plainExpr v)) (plainAnd (plainPairs ws) (plainExpr e))
  plainExpr (ECaseSimple x ((c, v) ::: ws) e) =
    plainAnd (plainExpr x) (plainAnd (plainAnd (plainExpr c) (plainExpr v)) (plainAnd (plainPairs ws) (plainExpr e)))
  plainExpr (EArray _ es) = plainExprs es
  plainExpr (ERow (f ::: fs)) = plainAnd (plainExpr f) (plainExprs fs)
  plainExpr (EArraySubquery q) = isPlainRead q
  plainExpr (EInitPlan e) = plainExpr e
  plainExpr (EEqAny a b) = plainAnd (plainExpr a) (plainExpr b)
  plainExpr (EInList a (b ::: bs)) = plainAnd (plainExpr a) (plainAnd (plainExpr b) (plainExprs bs))
  plainExpr (EBetween a b c) = plainAnd (plainExpr a) (plainAnd (plainExpr b) (plainExpr c))
  plainExpr (ELike a b c) = plainAnd (plainExpr a) (plainAnd (plainExpr b) (plainExpr c))
  plainExpr (EIsNfc e) = plainExpr e
  plainExpr (ERunning a ps (MkOrderItem e _ ::: os)) =
    plainAnd (plainRunning a) (plainAnd (plainExprs ps) (plainAnd (plainExpr e) (plainOrders os)))
  plainExpr (ERunningBefore a ps (MkOrderItem e _ ::: os)) =
    plainAnd (plainRunning a) (plainAnd (plainExprs ps) (plainAnd (plainExpr e) (plainOrders os)))
  plainExpr (EWindow a ps) = plainAnd (plainPartition a) (plainExprs ps)

  public export
  plainRunning : RunningAgg p -> Bool
  plainRunning RunCount = True
  plainRunning (RunSum e) = plainExpr e
  plainRunning (RunMin e) = plainExpr e
  plainRunning (RunMax e) = plainExpr e
  plainRunning (RunMaxWhere e c) = plainAnd (plainExpr e) (plainExpr c)
  plainRunning (RunRangeAgg e) = plainExpr e
  plainRunning (RunFirst e) = plainExpr e

  public export
  plainPartition : PartitionAgg p -> Bool
  plainPartition PartCount = True
  plainPartition (PartSum e) = plainExpr e
  plainPartition (PartMin e) = plainExpr e
  plainPartition (PartMax e) = plainExpr e
  plainPartition (PartBoolOr e) = plainExpr e

  public export
  plainExprs : List (SqlExpr p NotNull) -> Bool
  plainExprs [] = True
  plainExprs (e :: es) = plainAnd (plainExpr e) (plainExprs es)

  public export
  plainExprsV : Vect n (SqlExpr p NotNull) -> Bool
  plainExprsV [] = True
  plainExprsV (e :: es) = plainAnd (plainExpr e) (plainExprsV es)

  public export
  plainPairs : List (SqlExpr p NotNull, SqlExpr p NotNull) -> Bool
  plainPairs [] = True
  plainPairs ((a, b) :: rest) = plainAnd (plainAnd (plainExpr a) (plainExpr b)) (plainPairs rest)

  public export
  plainOrders : List (OrderItem p) -> Bool
  plainOrders [] = True
  plainOrders (MkOrderItem e _ :: rest) = plainAnd (plainExpr e) (plainOrders rest)

  public export
  plainAgg : AggCall p -> Bool
  plainAgg (AggUnary _ _ a os) = plainAnd (plainExpr a) (plainOrders os)
  plainAgg (AggStringAgg a sep os) = plainAnd (plainAnd (plainExpr a) (plainExpr sep)) (plainOrders os)

  public export
  plainWhere : WhereClause p -> Bool
  plainWhere NoWhere = True
  plainWhere (WhereExpr (c ::: cs)) = plainAnd (plainConj c) (plainConjs cs)

  public export
  plainConj : Conjunct p -> Bool
  plainConj (Holds e) = plainExpr e
  plainConj (ExistsIn q) = isPlainRead q
  plainConj (NotExistsIn q) = isPlainRead q
  plainConj (AtOrPast _ (c ::: cs) q) = plainAnd (plainExpr c) (plainAnd (plainExprs cs) (isPlainRead q))

  public export
  plainConjs : List (Conjunct p) -> Bool
  plainConjs [] = True
  plainConjs (c :: cs) = plainAnd (plainConj c) (plainConjs cs)

  public export
  plainItemExpr : ItemExpr p -> Bool
  plainItemExpr (ItemPlain e) = plainExpr e
  plainItemExpr (ItemMark q) = isPlainRead q
  plainItemExpr (ItemNot x) = plainItemExpr x
  plainItemExpr (ItemAnd a b) = plainAnd (plainItemExpr a) (plainItemExpr b)
  plainItemExpr (ItemOr a b) = plainAnd (plainItemExpr a) (plainItemExpr b)
  plainItemExpr (ItemCase ((c, v) ::: ws) e) =
    plainAnd (plainAnd (plainItemExpr c) (plainItemExpr v)) (plainAnd (plainItemWhens ws) (plainItemExpr e))

  public export
  plainItemWhens : List (ItemExpr p, ItemExpr p) -> Bool
  plainItemWhens [] = True
  plainItemWhens ((c, v) :: rest) = plainAnd (plainAnd (plainItemExpr c) (plainItemExpr v)) (plainItemWhens rest)

  public export
  plainItem : SelectItem p -> Bool
  plainItem (SelectExpr e _) = plainExpr e
  plainItem (SelectTerm i _) = plainItemExpr i
  plainItem SelectStar = True

  public export
  plainItems : List (SelectItem p) -> Bool
  plainItems [] = True
  plainItems (i :: rest) = plainAnd (plainItem i) (plainItems rest)

  public export
  plainFrom : FromItem p -> Bool
  plainFrom (FromTable _ _) = True
  plainFrom (FromCte _ _) = True
  plainFrom (FromSubquery _ q _) = isPlainRead q
  plainFrom (FromUnnest (a ::: as) _ _) = plainAnd (plainExpr a) (plainExprs as)
  plainFrom (FromSnapshotXip s _ _) = plainExpr s
  plainFrom (FromOwnedOutside _ _ _) = True
  plainFrom (FromLargeObjects _ _ _) = True
  plainFrom (FromInstallerRole _ _ _) = True
  plainFrom (FromUnadministered ns _ _) = plainExpr ns
  plainFrom (FromExtensionsAbsent _ _ _ _) = True
  plainFrom (FromInstalled _ as _ _) = plainExprs as
  plainFrom (FromRowsFrom _ as _) = plainExprsV as
  plainFrom (FromJoin (InnerJoin on) a b) = plainAnd (plainExpr on) (plainAnd (plainFrom a) (plainFrom b))
  plainFrom (FromJoin CrossJoin a b) = plainAnd (plainFrom a) (plainFrom b)

  public export
  plainFroms : List (FromItem p) -> Bool
  plainFroms [] = True
  plainFroms (f :: fs) = plainAnd (plainFrom f) (plainFroms fs)

  public export
  plainHaving : HavingClause p -> Bool
  plainHaving NoHaving = True
  plainHaving (HavingExpr e) = plainExpr e

  public export
  plainCore : SelectCore p -> Bool
  plainCore (MkSelectCore _ (i ::: is) fr wh gb hv) =
    plainAnd (plainItem i) (plainAnd (plainItems is) (plainAnd (plainFroms fr) (plainAnd (plainWhere wh) (plainAnd (plainExprs gb) (plainHaving hv)))))

  public export
  plainCores : List (SelectCore p) -> Bool
  plainCores [] = True
  plainCores (c :: cs) = plainAnd (plainCore c) (plainCores cs)

  public export
  plainSelectBody : SelectBody p -> Bool
  plainSelectBody (BodySingle c) = plainCore c
  plainSelectBody (BodyUnion _ c (d ::: ds)) = plainAnd (plainCore c) (plainAnd (plainCore d) (plainCores ds))

  public export
  plainLimit : LimitClause p -> Bool
  plainLimit NoLimit = True
  plainLimit (LimitExpr e) = plainExpr e

  ||| A WITH entry that only reads and locks nothing: a plain-read SELECT (including one with nested plain-read CTEs
  ||| or subqueries), never a data-changing CTE and never a lock entry (MkLockCte).
  public export
  plainCte : Cte p -> Bool
  plainCte (MkCte _ _ _ (BodySelect q)) = isPlainRead q
  plainCte (MkRecursiveCte _ _ b s) = plainAnd (plainCore b) (plainCore s)
  plainCte _ = False

  public export
  plainCtes : List (Cte p) -> Bool
  plainCtes [] = True
  plainCtes (c :: cs) = plainAnd (plainCte c) (plainCtes cs)

  ||| A SELECT whose WITH entries and nested subqueries only read and take no row lock: every CTE at any depth is a
  ||| plain-read SELECT, never a data-changing CTE and never a lock entry (MkLockCte).
  public export
  isPlainRead : SelectStmt p -> Bool
  isPlainRead (MkSelectStmt cs b os l _) =
    plainAnd (plainCtes cs) (plainAnd (plainSelectBody b) (plainAnd (plainOrders os) (plainLimit l)))

||| A split read's fill: its SELECT (one column a local, in its select list's order) run once, every column's values
||| gathered into its local, the body parameter `into` names, in one statement, so the locals' arrays stand row for row
||| (`SELECT coalesce(array_agg(__c.p_k), '{}'), … INTO p_k, … FROM (<query>) AS __c(p_k, …)`; no row fills the empty
||| arrays). It takes no row lock, so where it runs before the lock statement the lock statement still precedes every
||| row lock.
public export
record SplitFill (0 ev : Evidence) (ar : Nat) where
  constructor MkSplitFill
  query : SelectStmt ar
  advice : Advised ev (BodySelect query)
  0 plain : isPlainRead query = True
  into : List1 (Fin ar)

||| How a loop leaves: `EXIT WHEN test`, its test over the function's own variables and literals, naming no relation
||| (by its form, the walk's), so it plans nothing and runs under no advice.
public export
record LoopExit (ar : Nat) where
  constructor MkLoopExit
  test : SqlExpr ar NotNull
  0 none : (wExpr test).relations = []

||| How a check or judge call is guarded in PL/pgSQL:
||| - `GuardDefault`: use the statement's syntactic non-empty / `cardinality > 1` guard (or none for unguarded judges).
||| - `GuardNonEmpty ks`: run only when at least one listed array parameter has `cardinality > 0`.
||| - `GuardRowCountLt rcVar arr`: run only when the preceding `ON CONFLICT DO NOTHING` insert stored fewer rows
|||   (`GET DIAGNOSTICS rcVar = ROW_COUNT`) than `cardinality(arr)`, proving at least one submitted row conflicted.
public export
data CheckGuard : (ar : Nat) -> Type where
  GuardDefault : CheckGuard ar
  GuardNonEmpty : List (Fin ar) -> CheckGuard ar
  GuardRowCountLt : (rcVar : SqlIdent) -> (arr : Fin ar) -> CheckGuard ar

||| A body statement after the lock statement (a write, a maintenance statement, a capture).
public export
data PlStmt : (0 ev : Evidence) -> (ar : Nat) -> Type where
  PlRun : (b : SqlBody ar) -> Advised ev b -> Capture -> PlStmt ev ar
  PlAssign : (var : SqlIdent) -> SqlExpr ar NotNull -> PlStmt ev ar
  ||| A statement PostgreSQL checks natively (a foreign key, a key), run in a block of its own: one subtransaction,
  ||| rolled back alone when it raises one of its constraints' conditions, so its refusal's probe runs over the call's
  ||| earlier statements' rows and re-raises (NativeRefusal). An error of another constraint propagates unchanged.
  PlNative : (b : SqlBody ar) -> Advised ev b -> Capture -> List1 (NativeRefusal ev ar) -> PlStmt ev ar
  ||| A check run where it stands, before the statements after it: raises when its SELECT answers any row (a computed
  ||| attribute's given value differing from the computed one, checked before its insert).
  PlCheck : CheckGuard ar -> CheckSpec ev ar -> PlStmt ev ar
  ||| A check run where it stands through its internals judge (`j__*`), so scoped writer RLS never hides colliding rows.
  PlJudgeCheck : (guard : CheckGuard ar) -> (state : CheckState) -> (constraint : SqlIdent) -> (call : SqlExpr ar NotNull) -> PlStmt ev ar
  ||| An update or delete by key, run once: its statement answers each submitted key no stored row held (its `reason`
  ||| column 1) and each key submitted twice (2); the keys of each reason are gathered, and the call raises P0002
  ||| (no_data_found) naming the unheld ones, else 21000 (cardinality_violation, as PostgreSQL raises for a row changed
  ||| twice) naming the doubled ones, both under the relation's key `constraint`. Any touched secondary unique, partial
  ||| unique, or overlap exclusion constraints are caught in a subtransaction block (`refusals`).
  PlKeyed : (b : SqlBody ar) -> Advised ev b -> (reason : SqlIdent) -> (keys : List1 SqlIdent) -> (constraint : SqlIdent)
         -> (refusals : List (NativeRefusal ev ar)) -> PlStmt ev ar
  ||| A split read's fill run as a statement after the lock statement (where the plan's lock point is the first
  ||| statement), before every statement reading its locals.
  PlFill : SplitFill ev ar -> PlStmt ev ar
  ||| A loop to a fixpoint (a load's passes): `LOOP <head> EXIT WHEN <exit>; <tail> END LOOP`, the head's statements,
  ||| then the exit's test, then the tail's, again until the test holds. What ends it is its statements' (a load's pass
  ||| decides at least one document while any is left, Lower.LoadLaws), so the loop holds no count of its own.
  PlLoop : (head : List1 (PlStmt ev ar)) -> (exit : LoopExit ar) -> (tail : List (PlStmt ev ar)) -> PlStmt ev ar
  ||| A stored relation's maintenance call run through its internals helper (`m__*`, Ddl.Function.mintMaintainCall):
  ||| `PERFORM <call>;` — names no relation and plans no advice in the caller, so affected-key discovery and
  ||| maintenance run as the internals role under `row_security = on` with its own `USING (true)` policies, never
  ||| under the writer's privileges or RLS.
  PlMaintainCall : (call : SqlExpr ar NotNull) -> PlStmt ev ar

||| The lock statement every write and apply function has, with its erased proof. `ev.locks` is fixed by the pipeline
||| to the installation's lock order (Analysis.Robust's InstallationLocks), indexed by the function's own path, so a
||| lock statement exists only for the keys the robustness proof ordered for that program, and this module does not
||| import the analysis. Its keys may be empty (a write the proof needs no lock for; the printer then prints nothing),
||| but never absent: a function cannot omit the locks its plan requires. Printed, under its advice (the lock keys'
||| queries may read tables): `FOR __lock IN SELECT __d.__id, __d.__x, count(*) OVER () AS __ns FROM (SELECT DISTINCT ON
||| (id) … ORDER BY id, x DESC) AS __d ORDER BY __d.__id LOOP IF __lock.__ns > current_setting('max_locks_per_transaction')::int4
||| - reserve THEN RAISE (GZ005) END IF; PERFORM pg_advisory_xact_lock[_shared](__lock.id); END LOOP`, `__lock` the
||| printer's own record variable. Its admission: the count of distinct ids is known, the window over all of them, before
||| the first lock is taken; a call whose ids and `reserve` pass its transaction's share (max_locks_per_transaction, read
||| from the server, never a number of grizzle's) is refused GZ005 lock_share_exceeded (its DETAIL the count) holding no
||| advisory lock, so no session fills the shared lock table (Grizzle.LockTable.sharesFit). Every source a key scales with
||| counts here, a split read's rows among them, which no caller can know before the call.
public export
record LockStatement (0 ev : Evidence) (path : DeclPath) where
  constructor MkLockStatement
  keys : List LockKey
  ||| The entries its transaction holds in the lock table beside these keys' (Grizzle.LockTable.ownEntries).
  reserve : Nat
  advice : Advice
  0 ordered : ev.locks path keys advice

||| A column a function returns as a table: its name and type.
public export
record ResultColumn where
  constructor MkResultColumn
  name : SqlIdent
  type : SqlType

||| What a read-back child's statement parameter is in the write function: one of the function's own statement
||| parameters (`ar` of them), or a column of its parent's rows, the OUT array its parent's rows were answered into, row
||| for row in its parent's order.
public export
data ChildBind : (ar : Nat) -> Type where
  OwnParam : Fin ar -> ChildBind ar
  ParentArray : SqlIdent -> ChildBind ar

||| A read-back's child the write function answers after its parent: its SELECT, of `width` parameters each bound as
||| `binds` says, run under its advice, each row (its parent row's 1-based ordinal first, then its columns) appended to
||| its OUT arrays as a read-back's are, then its own children, each over its rows. Each column is its label in the
||| query's select list, its OUT parameter and its element type.
public export
record BackChild (0 ev : Evidence) (ar : Nat) where
  constructor MkBackChild
  width : Nat
  query : SelectStmt width
  advice : Advised ev (BodySelect query)
  binds : Vect width (ChildBind ar)
  columns : List1 (SqlIdent, SqlIdent, SqlType)
  children : List (BackChild ev ar)

||| A read-back a write function answers: its SELECT, run after every statement and check under its advice, each row's
||| columns appended in the order the query delivers them to their OUT arrays (`FOR __r IN <query> LOOP o_k := o_k ||
||| __r.<label>; … END LOOP`), so the arrays stand row for row in the query's own order, then its children, each over
||| its rows (BackChild). Each column is its label in the query's select list, its OUT parameter and its element type.
public export
record BackOut (0 ev : Evidence) (ar : Nat) where
  constructor MkBackOut
  query : SelectStmt ar
  advice : Advised ev (BodySelect query)
  columns : List1 (SqlIdent, SqlIdent, SqlType)
  children : List (BackChild ev ar)

mutual
  ||| A read-back child's OUT arrays and their element types, then its children's, depth first.
  export
  childOuts : BackChild ev ar -> List (SqlIdent, SqlType)
  childOuts (MkBackChild _ _ _ _ cs kids) = map (\(_, v, t) => (v, t)) (forget cs) ++ childrenOuts kids

  export
  childrenOuts : List (BackChild ev ar) -> List (SqlIdent, SqlType)
  childrenOuts [] = []
  childrenOuts (c :: cs) = childOuts c ++ childrenOuts cs

||| A read-back's OUT arrays and their element types: its own columns', then its children's, depth first, the order the
||| function fills them in.
export
backOuts : BackOut ev ar -> List (SqlIdent, SqlType)
backOuts b = map (\(_, v, t) => (v, t)) (forget b.columns) ++ childrenOuts b.children

||| What a function answers. Its header is derived from this, so the two cannot disagree.
public export
data PlResult : (0 ev : Evidence) -> (ar : Nat) -> Type where
  ||| A write's: one row of OUT parameters, `o_0` the commit mark (`pg_current_xact_id()`), then each read-back's columns'
  ||| arrays in the read-backs' order (fnReturns).
  ReturnsOut : List (BackOut ev ar) -> PlResult ev ar
  ||| `RETURN QUERY q; RETURN;`: a function RETURNS TABLE of `columns`, the query's select list in their order. The columns are
  ||| the function's OUT parameters, so no body statement names a column or a variable by one of their names unqualified.
  ReturnsTable : (columns : List1 ResultColumn) -> (q : SelectStmt ar) -> Advised ev (BodySelect q) -> PlResult ev ar

||| A relation parameter's one array of its row type (ROW-ABI). The function is callable directly by its read role, so
||| the body checks it before any statement: one-dimensional, holding no NULL row and no row with a NULL column.
public export
record RowsGuard where
  constructor MkRowsGuard
  rows : SqlIdent

||| How a caller pattern parameter is sent: one source (a scalar parameter), or each source of a relation parameter's
||| pattern column (`column` of each row of its row array).
public export
data PatternShape = OneSource | EachSource SqlIdent

||| A caller pattern, checked before any statement (after the relation parameters' guards, so a column's array holds no
||| NULL): a source beginning `***` (an ARE director) or `(?` (embedded options) would restate the options its mode
||| sets, and one PostgreSQL's ARE refuses (2201B invalid_regular_expression, caught where the source is compiled once
||| under its mode: `PERFORM '' ~ (options || source)`) would fail the call mid-statement; either refuses the call
||| 23514 check_violation under the constraint `constraint` (`pattern <param>`, `pattern <param>.<attribute>` for a
||| column), before its lock and its first statement.
public export
record PatternGuard where
  constructor MkPatternGuard
  value : SqlIdent
  shape : PatternShape
  mode : MatchMode
  constraint : PgText

||| A check a function's body ends with: run in the function itself, over what its owner reads (an input's key replayed, a
||| computed attribute's given value), or a law's commit-time probe its internals judge runs (Ddl.Function.mintJudge):
||| the judge reads every row whatever the caller's view, so a law never decides by a subset of its rows, and answers
||| only the violating keys' texts, which the call refuses with the law's SQLSTATE and name.
public export
data FnCheck : (0 ev : Evidence) -> (ar : Nat) -> Type where
  RunCheck : CheckGuard ar -> CheckSpec ev ar -> FnCheck ev ar
  ||| A law's commit-time probe run through its internals judge (`j__*`).
  JudgeCheck : (guard : CheckGuard ar) -> (state : CheckState) -> (constraint : SqlIdent) -> (call : SqlExpr ar NotNull) -> FnCheck ev ar

||| A body, in the order it runs: its variables, its gates (an array variable starts as its type's empty array; any other is
||| assigned before use, by INTO STRICT, a row count or an assignment), the split reads' fills the lock keys may read (as many as
||| the plan's lock point: all its split reads, or none, when they run as the first statements after the lock, PlFill),
||| the lock statement, the statements (writes, maintenance, captures), the set-wise checks, and the read-backs it answers.
||| A write's answers one row of OUT parameters (ReturnsOut), a load apply's a table (ReturnsTable).
public export
record FnBody (0 ev : Evidence) (path : DeclPath) (ar : Nat) where
  constructor MkFnBody
  decls : List (SqlIdent, SqlType)
  ||| The program's gates, each a boolean over the caller's claims and literals: unless every one holds, the call is
  ||| refused (GZ003 gate_refused) before its first statement and its lock.
  gates : List (SqlExpr ar NotNull)
  guards : List RowsGuard
  patterns : List PatternGuard
  before : List (SplitFill ev ar)
  lock : LockStatement ev path
  statements : List (PlStmt ev ar)
  checks : List (FnCheck ev ar)
  result : PlResult ev ar

||| What kind of generated function: a write's (`w_…`) or a load's apply (`a_…`).
public export
data FnKind = WriteFunction | ApplyFunction

||| A parameter of a generated function: `p_<n>` and its type.
public export
record FnParam where
  constructor MkFnParam
  name : SqlIdent
  type : SqlType

||| What a body's statement parameter `$k` is, in a function of `args` parameters: the function's own parameter (its
||| place among them, printed `$j`), a field unpacked from a composite bundle argument (`($j).<field>`, declared as
||| local `p_k` of its SQL type and guarded against a NULL bundle or NULL attribute before any gate, guard, pattern,
||| fill, lock or statement), or a local of its array type the body declares (`p_k`, its `$k`'s parameter name, printed
||| by that name) and a split read's fill sets before any statement reads it. A caller never sends a local.
public export
data BodyParam : (args : Nat) -> Type where
  FromArg : Fin args -> BodyParam args
  FromBundle : (arg : Fin args) -> (field : SqlIdent) -> (ty : SqlType) -> BodyParam args
  FromLocal : (ty : SqlType) -> (castText : Bool) -> BodyParam args

||| What a function's header states of its answer, derived from its body's result so the two cannot disagree: its OUT
||| parameters (a write's one row), or RETURNS TABLE of its columns (a load apply's).
public export
data FnReturns = ReturnsOuts (List1 (SqlIdent, SqlType)) | ReturnsTableOf (List1 ResultColumn)

||| The commit mark's OUT parameter, `o_0`: the first column of every write function's one row.
export
markOut : SqlIdent
markOut = spell (OutColumn 0)

outArrayType : SqlType -> SqlType
outArrayType (TyArray _) = TyArray (TyBuiltin TText)
outArrayType t = TyArray t

export
fnReturns : FnBody ev dp ar -> FnReturns
fnReturns b = case result b of
  ReturnsOut bs =>
    let armOuts = concatMap armColsOf b.statements
        armTag = case findArmOut b.statements of
          Nothing => []
          Just armCol => [(armCol, TyBuiltin TInt2)]
        backCols = concatMap (\o => map (\(v, t) => (v, outArrayType t)) (backOuts o)) bs in
    ReturnsOuts ((markOut, TyBuiltin TXid8) ::: (armTag ++ armOuts ++ backCols))
  ReturnsTable cs _ _ => ReturnsTableOf cs
  where
    findArmOut : List (PlStmt ev ar) -> Maybe SqlIdent
    findArmOut [] = Nothing
    findArmOut (PlRun _ _ (OutcomeArmInto _ armCol _) :: _) = Just armCol
    findArmOut (_ :: rest) = findArmOut rest

    armColsOf : PlStmt ev ar -> List (SqlIdent, SqlType)
    armColsOf (PlRun _ _ (OutcomeArmInto _ _ cs)) = map (\(_, v, t) => (v, outArrayType t)) cs
    armColsOf _ = []

||| The columns a function's one call answers, each its name and type, in order: a write's OUT parameters, a load
||| apply's table columns.
export
fnColumns : FnBody ev dp ar -> List1 (SqlIdent, SqlType)
fnColumns b = case fnReturns b of
  ReturnsOuts os => os
  ReturnsTableOf cs => map (\c => (c.name, c.type)) cs

||| A generated function: its kind, the program's path (its lock proof is that program's), its content-addressed name
||| in the internals schema, its parameters (the call's
||| inputs; claims are never parameters, they come from the prologue), at most FUNC_MAX_ARGS (100) of them, what each
||| of its body's statement parameters is (one of its parameters or a split read's local), and its body. Its owner (the writer role `w_<role>`) and its one caller (the read role `r_<role>`) are the role objects
||| Ddl.Function.mintWriteFunction takes, and its header (SECURITY DEFINER and the fixed settings) is printed by
||| Ddl.Print.
public export
record FnSpec (0 ev : Evidence) where
  constructor MkFnSpec
  kind : FnKind
  path : DeclPath
  name : QualIdent
  {arity : Nat}
  params : Vect arity FnParam
  0 argsFit : (arity <= 100) = True
  {bodyArity : Nat}
  binds : Vect bodyArity (BodyParam arity)
  body : FnBody ev path bodyArity

||| A body's lock keys, for the lock report.
export
lockKeysOf : FnBody ev dp ar -> List LockKey
lockKeysOf b = keys (lock b)

||| How one evidence carries to another: each lock proof and each advice proof of `a` is one of `b`, both maps erased,
||| so carrying a body costs nothing at run time and keeps every statement, key and advice it holds. A bundle's
||| installations' functions each hold their own installation's evidence; carried to the bundle's, they install in one
||| transaction (Compile.Pipeline).
public export
record Carry (0 a, b : Evidence) where
  constructor MkCarry
  0 locks : {0 p : DeclPath} -> {0 ks : List LockKey} -> {0 adv : Advice} -> a.locks p ks adv -> b.locks p ks adv
  0 advice : {0 ar : Nat} -> {0 q : SqlBody ar} -> {0 adv : Advice} -> a.advice q adv -> b.advice q adv

export
carryAdvised : (0 c : Carry a b) -> Advised a q -> Advised b q
carryAdvised c (Planned adv by) = Planned adv (c.advice by)
carryAdvised _ (Internal only) = Internal only

carryCheck : (0 c : Carry a b) -> CheckSpec a ar -> CheckSpec b ar
carryCheck c (MkCheckSpec st k key v adv) = MkCheckSpec st k key v (carryAdvised c adv)

carryFnCheck : (0 c : Carry a b) -> FnCheck a ar -> FnCheck b ar
carryFnCheck c (RunCheck g k) = RunCheck g (carryCheck c k)
carryFnCheck _ (JudgeCheck g st k call) = JudgeCheck g st k call

||| Whether body parameter `k` is a PL/pgSQL array local (`FromLocal`), always non-null and initialized to `'{}'`.
export
isLocalParam : Vect ar (BodyParam args) -> Fin ar -> Bool
isLocalParam bs k = case index k bs of
  FromLocal _ _ => True
  _ => False

||| Whether body parameter `k` is a text-encoded local array (`FromLocal _ True`), collecting an array-typed column as
||| `text[]`.
export
isTextLocalParam : Vect ar (BodyParam args) -> Fin ar -> Bool
isTextLocalParam bs k = case index k bs of
  FromLocal _ c => c
  _ => False

-- Whether a SQL expression contains any group aggregate (`COUNT(*)`, `EAggNullable`, `EAggOfGroup`), which can turn 0
-- input rows into 1 output row when `GROUP BY` is empty. Subqueries (`EArraySubquery`, `ItemMark`) aggregate their own
-- scope, not the enclosing `SelectCore`.
mutual
  exprHasAgg : SqlExpr ar n -> Bool
  exprHasAgg EAggCountStar = True
  exprHasAgg (EAggNullable _) = True
  exprHasAgg (EAggOfGroup _) = True
  exprHasAgg (EFieldAccess x _) = exprHasAgg x
  exprHasAgg (ESumArm x _) = exprHasAgg x
  exprHasAgg (EArrayFirst x) = exprHasAgg x
  exprHasAgg (EUnOp _ x) = exprHasAgg x
  exprHasAgg (EBinOp _ l r) = exprHasAgg l || exprHasAgg r
  exprHasAgg (ECast x _) = exprHasAgg x
  exprHasAgg (EFnCall _ xs) = exprsHaveAgg xs
  exprHasAgg (ESetConfig _ _ x) = exprHasAgg x
  exprHasAgg (ECoalesce a b) = exprHasAgg a || exprHasAgg b
  exprHasAgg (EArrayLower x) = exprHasAgg x
  exprHasAgg (EArrayNdims x) = exprHasAgg x
  exprHasAgg (EArrayNoNulls _ x) = exprHasAgg x
  exprHasAgg (ECase (w ::: ws) e) = whenHasAgg w || whensHaveAgg ws || exprHasAgg e
  exprHasAgg (ECaseSimple s (w ::: ws) e) = exprHasAgg s || whenHasAgg w || whensHaveAgg ws || exprHasAgg e
  exprHasAgg (EArray _ xs) = exprsHaveAgg xs
  exprHasAgg (ERow (x ::: xs)) = exprHasAgg x || exprsHaveAgg xs
  exprHasAgg (EEqAny a b) = exprHasAgg a || exprHasAgg b
  exprHasAgg (EInList x (y ::: ys)) = exprHasAgg x || exprHasAgg y || exprsHaveAgg ys
  exprHasAgg (EBetween x lo hi) = exprHasAgg x || exprHasAgg lo || exprHasAgg hi
  exprHasAgg (ELike s p e) = exprHasAgg s || exprHasAgg p || exprHasAgg e
  exprHasAgg (EIsNfc x) = exprHasAgg x
  exprHasAgg (ERunning r ps (o ::: os)) = runningHasAgg r || exprsHaveAgg ps || orderHasAgg o || ordersHaveAgg os
  exprHasAgg (ERunningBefore r ps (o ::: os)) = runningHasAgg r || exprsHaveAgg ps || orderHasAgg o || ordersHaveAgg os
  exprHasAgg (EWindow p ps) = partHasAgg p || exprsHaveAgg ps
  exprHasAgg _ = False

  exprsHaveAgg : List (SqlExpr ar NotNull) -> Bool
  exprsHaveAgg [] = False
  exprsHaveAgg (x :: xs) = exprHasAgg x || exprsHaveAgg xs

  whenHasAgg : (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Bool
  whenHasAgg (c, t) = exprHasAgg c || exprHasAgg t

  whensHaveAgg : List (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Bool
  whensHaveAgg [] = False
  whensHaveAgg (w :: ws) = whenHasAgg w || whensHaveAgg ws

  orderHasAgg : OrderItem ar -> Bool
  orderHasAgg (MkOrderItem e _) = exprHasAgg e

  ordersHaveAgg : List (OrderItem ar) -> Bool
  ordersHaveAgg [] = False
  ordersHaveAgg (o :: os) = orderHasAgg o || ordersHaveAgg os

  runningHasAgg : RunningAgg ar -> Bool
  runningHasAgg RunCount = False
  runningHasAgg (RunSum x) = exprHasAgg x
  runningHasAgg (RunMin x) = exprHasAgg x
  runningHasAgg (RunMax x) = exprHasAgg x
  runningHasAgg (RunMaxWhere x c) = exprHasAgg x || exprHasAgg c
  runningHasAgg (RunRangeAgg x) = exprHasAgg x
  runningHasAgg (RunFirst x) = exprHasAgg x

  partHasAgg : PartitionAgg ar -> Bool
  partHasAgg PartCount = False
  partHasAgg (PartSum x) = exprHasAgg x
  partHasAgg (PartMin x) = exprHasAgg x
  partHasAgg (PartMax x) = exprHasAgg x
  partHasAgg (PartBoolOr x) = exprHasAgg x

  itemExprHasAgg : ItemExpr ar -> Bool
  itemExprHasAgg (ItemPlain e) = exprHasAgg e
  itemExprHasAgg (ItemMark _) = False
  itemExprHasAgg (ItemNot x) = itemExprHasAgg x
  itemExprHasAgg (ItemAnd a b) = itemExprHasAgg a || itemExprHasAgg b
  itemExprHasAgg (ItemOr a b) = itemExprHasAgg a || itemExprHasAgg b
  itemExprHasAgg (ItemCase (w ::: ws) e) = itemWhenHasAgg w || itemWhensHaveAgg ws || itemExprHasAgg e

  itemWhenHasAgg : (ItemExpr ar, ItemExpr ar) -> Bool
  itemWhenHasAgg (c, t) = itemExprHasAgg c || itemExprHasAgg t

  itemWhensHaveAgg : List (ItemExpr ar, ItemExpr ar) -> Bool
  itemWhensHaveAgg [] = False
  itemWhensHaveAgg (w :: ws) = itemWhenHasAgg w || itemWhensHaveAgg ws

  selectItemHasAgg : SelectItem ar -> Bool
  selectItemHasAgg (SelectExpr e _) = exprHasAgg e
  selectItemHasAgg (SelectTerm ie _) = itemExprHasAgg ie
  selectItemHasAgg SelectStar = False

  selectItemsHaveAgg : List (SelectItem ar) -> Bool
  selectItemsHaveAgg [] = False
  selectItemsHaveAgg (i :: is) = selectItemHasAgg i || selectItemsHaveAgg is

-- Pick the shorter non-empty guard list (both suffice individually across an inner/cross join).
shorterGuard : Maybe (List1 (Fin ar)) -> Maybe (List1 (Fin ar)) -> Maybe (List1 (Fin ar))
shorterGuard Nothing b = b
shorterGuard a Nothing = a
shorterGuard (Just a) (Just b) = if length (forget a) <= length (forget b) then Just a else Just b

lookupCteGuard : SqlIdent -> List (SqlIdent, List1 (Fin ar)) -> Maybe (List1 (Fin ar))
lookupCteGuard _ [] = Nothing
lookupCteGuard nm ((k, v) :: rest) = if nm == k then Just v else lookupCteGuard nm rest

nubList1Fin : List1 (Fin ar) -> List1 (Fin ar)
nubList1Fin (x ::: xs) = x ::: filter (/= x) (nub xs)

||| Map each split-read local parameter `Fin ar` to the index of the single `SplitFill` populating it (if any), proving
||| that all columns in that `SplitFill.into` stand row for row with identical cardinality.
export
fillGroupOf : {0 ar : Nat} -> List (SplitFill ev ar) -> List (PlStmt ev ar) -> Fin ar -> Maybe Nat
fillGroupOf before stmts = lookupGroup (map (.into) (before ++ stmtFills stmts)) 0
  where
    mutual
      stmtFill : PlStmt ev ar -> List (SplitFill ev ar)
      stmtFill (PlFill f) = [f]
      stmtFill (PlLoop (h ::: hs) _ t) = stmtFill h ++ stmtFills hs ++ stmtFills t
      stmtFill _ = []

      stmtFills : List (PlStmt ev ar) -> List (SplitFill ev ar)
      stmtFills [] = []
      stmtFills (s :: rest) = stmtFill s ++ stmtFills rest

    lookupGroup : List (List1 (Fin ar)) -> Nat -> Fin ar -> Maybe Nat
    lookupGroup [] _ _ = Nothing
    lookupGroup (g :: gs) idx k = if elem k (forget g) then Just idx else lookupGroup gs (S idx) k

-- Whether a `SelectStmt` contains any DML CTE (`BodyInsert`, `BodyUpdate`, `BodyDelete`) at any nesting depth: a
-- statement carrying a DML CTE has unconditional side effects and must never be skipped by `stmtNonEmptyGuard`.
-- Lock CTEs (`MkLockCte`) are NOT unconditionally side-effecting here because `ctesGuard` requires every `MkLockCte`'s
-- `FROM` clause itself to be empty-guarded (and unions those guard arrays into the statement's guard), so when all
-- returned arrays are empty the lock CTE reads 0 rows and acquires 0 row locks.
mutual
  stmtHasSideEffectCte : SelectStmt ar -> Bool
  stmtHasSideEffectCte (MkSelectStmt cs body _ _ _) = ctesHaveSideEffect cs || bodyHasSideEffect body

  ctesHaveSideEffect : List (Cte ar) -> Bool
  ctesHaveSideEffect [] = False
  ctesHaveSideEffect (MkCte _ _ _ (BodySelect sq) :: rest) = stmtHasSideEffectCte sq || ctesHaveSideEffect rest
  ctesHaveSideEffect (MkCte _ _ _ _ :: _) = True
  ctesHaveSideEffect (MkRecursiveCte _ _ b s :: rest) = coreHasSideEffect b || coreHasSideEffect s || ctesHaveSideEffect rest
  ctesHaveSideEffect (MkLockCte _ _ from _ _ _ _ :: rest) = fromsHaveSideEffect from || ctesHaveSideEffect rest

  bodyHasSideEffect : SelectBody ar -> Bool
  bodyHasSideEffect (BodySingle c) = coreHasSideEffect c
  bodyHasSideEffect (BodyUnion _ c0 (c1 ::: cs)) = coreHasSideEffect c0 || coreHasSideEffect c1 || coresHaveSideEffect cs

  coresHaveSideEffect : List (SelectCore ar) -> Bool
  coresHaveSideEffect [] = False
  coresHaveSideEffect (c :: cs) = coreHasSideEffect c || coresHaveSideEffect cs

  coreHasSideEffect : SelectCore ar -> Bool
  coreHasSideEffect (MkSelectCore _ _ from _ _ _) = fromsHaveSideEffect from

  fromsHaveSideEffect : List (FromItem ar) -> Bool
  fromsHaveSideEffect [] = False
  fromsHaveSideEffect (f :: fs) = fromHasSideEffect f || fromsHaveSideEffect fs

  fromHasSideEffect : FromItem ar -> Bool
  fromHasSideEffect (FromSubquery _ sq _) = stmtHasSideEffectCte sq
  fromHasSideEffect (FromJoin _ l r) = fromHasSideEffect l || fromHasSideEffect r
  fromHasSideEffect _ = False

-- Unwrap a parameter reference through any outer `ECast` (e.g. `Plan.Project.throughText`'s `p__k::text[]` cast on
-- composite/sum arrays), so empty-delta and single-unnest guards work identically on sum-column tables (`NEW-2`).
unwrapParam : SqlExpr ar NotNull -> Maybe (Fin ar)
unwrapParam (EParam k) = Just k
unwrapParam (ECast e _) = unwrapParam e
unwrapParam _ = Nothing

||| Syntactic empty-delta guard for a check query: returns a non-empty list `[k1, k2, ...]` of local array parameters
||| satisfying `isLocal` whenever `cardinality(p__k1) = 0 AND cardinality(p__k2) = 0 AND ...` mathematically guarantees
||| `stmt` produces 0 rows and performs no row-lock or DML side effects (no DML CTE anywhere, every `MkLockCte`'s `FROM`
||| clause empty-guarded and merged into the guard, every `FromUnnest` checked across all its arrays — unwrapping
||| `ECast (EParam k) _` and collapsing to one representative only when `fillGroup` proves every array shares one
||| `SplitFill`, else ORing all local arrays, or omitting the guard if any array is non-local — and every union arm
||| having non-empty `GROUP BY` or aggregate-free ungrouped selects). Returns `[]` otherwise.
export
stmtNonEmptyGuard : {0 ar : Nat} -> (Fin ar -> Bool) -> (Fin ar -> Maybe Nat) -> SelectStmt ar -> List (Fin ar)
stmtNonEmptyGuard isLocal fillGroup stmt =
  if stmtHasSideEffectCte stmt then [] else maybe [] forget (stmtGuard [] stmt)
  where
    allLocalParams : List (SqlExpr ar NotNull) -> Maybe (List (Fin ar))
    allLocalParams [] = Just []
    allLocalParams (e :: rest) = case unwrapParam e of
      Just k => if isLocal k then map (k ::) (allLocalParams rest) else Nothing
      Nothing => Nothing

    unnestGuard : List1 (SqlExpr ar NotNull) -> Maybe (List1 (Fin ar))
    unnestGuard (e0 ::: rest) = case unwrapParam e0 of
      Nothing => Nothing
      Just k0 =>
        if not (isLocal k0) then Nothing
        else case allLocalParams rest of
          Nothing => Nothing
          Just ks => case fillGroup k0 of
            Just g => if all (\k => fillGroup k == Just g) ks
                        then Just (k0 ::: [])
                        else Just (nubList1Fin (k0 ::: ks))
            Nothing => Just (nubList1Fin (k0 ::: ks))

    mutual
      stmtGuard : List (SqlIdent, List1 (Fin ar)) -> SelectStmt ar -> Maybe (List1 (Fin ar))
      stmtGuard ctes (MkSelectStmt cs body _ _ _) = case ctesGuard ctes [] cs of
        Nothing => Nothing
        Just (ctes', lockGs) => case bodyGuard ctes' body of
          Nothing => Nothing
          Just bg => Just (nubList1Fin (bg.head ::: (bg.tail ++ lockGs)))

      ctesGuard : List (SqlIdent, List1 (Fin ar)) -> List (Fin ar) -> List (Cte ar) -> Maybe (List (SqlIdent, List1 (Fin ar)), List (Fin ar))
      ctesGuard acc lockGs [] = Just (acc, lockGs)
      ctesGuard acc lockGs (MkCte nm _ _ (BodySelect sq) :: rest) =
        let acc' = case stmtGuard acc sq of { Just gs => (nm, gs) :: acc; Nothing => acc } in
        ctesGuard acc' lockGs rest
      ctesGuard acc lockGs (MkLockCte nm _ from _ _ _ _ :: rest) = case fromListGuard acc from of
        Nothing => Nothing
        Just gs => ctesGuard ((nm, gs) :: acc) (forget gs ++ lockGs) rest
      ctesGuard _ _ (_ :: _) = Nothing

      bodyGuard : List (SqlIdent, List1 (Fin ar)) -> SelectBody ar -> Maybe (List1 (Fin ar))
      bodyGuard ctes (BodySingle core) = coreGuard ctes core
      bodyGuard ctes (BodyUnion _ c0 (c1 ::: cs)) =
        case (coreGuard ctes c0, coreGuard ctes c1, coresGuard ctes cs) of
          (Just g0, Just g1, Just gs) => Just (nubList1Fin (g0.head ::: (g0.tail ++ forget g1 ++ gs)))
          _ => Nothing

      coresGuard : List (SqlIdent, List1 (Fin ar)) -> List (SelectCore ar) -> Maybe (List (Fin ar))
      coresGuard _ [] = Just []
      coresGuard ctes (c :: cs) = case (coreGuard ctes c, coresGuard ctes cs) of
        (Just g, Just rest) => Just (forget g ++ rest)
        _ => Nothing

      coreGuard : List (SqlIdent, List1 (Fin ar)) -> SelectCore ar -> Maybe (List1 (Fin ar))
      coreGuard ctes (MkSelectCore _ (i ::: is) from _ groupBy having) =
        let safeEmpty = case groupBy of
              (_ :: _) => True
              [] => case having of
                NoHaving => not (selectItemHasAgg i || selectItemsHaveAgg is)
                HavingExpr _ => False in
        if safeEmpty then fromListGuard ctes from else Nothing

      fromListGuard : List (SqlIdent, List1 (Fin ar)) -> List (FromItem ar) -> Maybe (List1 (Fin ar))
      fromListGuard _ [] = Nothing
      fromListGuard ctes (f :: fs) = shorterGuard (fromGuard ctes f) (fromListGuard ctes fs)

      fromGuard : List (SqlIdent, List1 (Fin ar)) -> FromItem ar -> Maybe (List1 (Fin ar))
      fromGuard _ (FromUnnest arrs _ _) = unnestGuard arrs
      fromGuard ctes (FromCte nm _) = lookupCteGuard nm ctes
      fromGuard ctes (FromSubquery _ sq _) = stmtGuard ctes sq
      fromGuard ctes (FromJoin _ lhs rhs) = shorterGuard (fromGuard ctes lhs) (fromGuard ctes rhs)
      fromGuard _ _ = Nothing

||| Array parameters guarding a DML body whose `INSERT ... SELECT` has no CTEs: when all returned parameters are empty,
||| the DML touches 0 rows and performs no side effects.
export
bodyNonEmptyGuard : {0 ar : Nat} -> (Fin ar -> Maybe Nat) -> SqlBody ar -> List (Fin ar)
bodyNonEmptyGuard fillGroup (BodyInsert (MkInsertStmt [] _ _ _ (InsertSelect q) _ _)) =
  stmtNonEmptyGuard (const True) fillGroup q
bodyNonEmptyGuard _ _ = []

||| Array parameters guarding a `PlKeyed` (`DmlKeyed`) `UPDATE`/`DELETE` statement whose leading input CTE `q_s`
||| (`MkCte _ _ _ (BodySelect sq)`) feeds every downstream CTE (`q_t`, watch append, `unheld`, `twice`): when all
||| returned parameters are empty, `q_s` produces 0 rows, 0 target rows are modified, and 0 violations can occur (`NEW-4`).
export
keyedNonEmptyGuard : {0 ar : Nat} -> (Fin ar -> Maybe Nat) -> SqlBody ar -> List (Fin ar)
keyedNonEmptyGuard fillGroup (BodySelect (MkSelectStmt (MkCte _ _ _ (BodySelect sq) :: _) _ _ _ _)) =
  stmtNonEmptyGuard (const True) fillGroup sq
keyedNonEmptyGuard _ _ = []

||| Single-unnest `GROUP BY ... HAVING count(*) > 1` duplicate-key check over an array whose row count equals
||| `cardinality(k)`: a 0- or 1-row array can never satisfy `count(*) > 1`, so `IF cardinality(k) > 1 THEN` suffices.
export
singleUnnestGroupDup : {0 ar : Nat} -> (Fin ar -> Maybe Nat) -> SelectStmt ar -> Maybe (Fin ar)
singleUnnestGroupDup fillGroup
  (MkSelectStmt [] (BodySingle (MkSelectCore _ _ [FromUnnest (e0 ::: rest) _ _] NoWhere (_ :: _) (HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1)))))) _ _ _) =
    case unwrapParam e0 of
      Nothing => Nothing
      Just k => if sameWidth k rest then Just k else Nothing
  where
    sameWidth : Fin ar -> List (SqlExpr ar NotNull) -> Bool
    sameWidth _ [] = True
    sameWidth k xs = case fillGroup k of
      Nothing => False
      Just g => all (\e => case unwrapParam e of { Just k' => fillGroup k' == Just g; Nothing => False }) xs
singleUnnestGroupDup _ _ = Nothing

||| Lead array parameter `k` of a pure single-unnest `INSERT ... SELECT` source (optionally wrapped in one non-lateral
||| `ORDER BY / OFFSET 0` subquery) whose emitted row count is provably at most `cardinality(k)`. When `INSERT ... ON
||| CONFLICT DO NOTHING` reports `ROW_COUNT = cardinality(k)`, every input row was inserted and zero rows conflicted.
export
singleUnnestInsertLead : {0 ar : Nat} -> (Fin ar -> Maybe Nat) -> SelectStmt ar -> Maybe (Fin ar)
singleUnnestInsertLead fillGroup stmt =
  if stmtHasSideEffectCte stmt then Nothing else unwrap stmt
  where
    sameWidth : Fin ar -> List (SqlExpr ar NotNull) -> Bool
    sameWidth _ [] = True
    sameWidth k xs = case fillGroup k of
      Nothing => False
      Just g => all (\e => case unwrapParam e of { Just k' => fillGroup k' == Just g; Nothing => False }) xs

    unwrapCore : SelectCore ar -> Maybe (Fin ar)
    unwrapCore (MkSelectCore _ _ [FromUnnest (e0 ::: rest) _ _] _ [] NoHaving) =
      case unwrapParam e0 of
        Nothing => Nothing
        Just k => if sameWidth k rest then Just k else Nothing
    unwrapCore _ = Nothing

    unwrap : SelectStmt ar -> Maybe (Fin ar)
    unwrap (MkSelectStmt [] (BodySingle (MkSelectCore _ _ [FromSubquery NonLateral inner _] NoWhere [] NoHaving)) _ _ _) =
      case inner of
        MkSelectStmt [] (BodySingle innerCore) _ _ _ => unwrapCore innerCore
        _ => Nothing
    unwrap (MkSelectStmt [] (BodySingle core) _ _ _) = unwrapCore core
    unwrap _ = Nothing

carryNative : (0 c : Carry a b) -> NativeRefusal a ar -> NativeRefusal b ar
carryNative c (MkNativeRefusal cond k key probe adv) = MkNativeRefusal cond k key probe (carryAdvised c adv)
carryNative _ (JudgeNativeRefusal cond k call) = JudgeNativeRefusal cond k call

carryFill : (0 c : Carry a b) -> SplitFill a ar -> SplitFill b ar
carryFill c (MkSplitFill q adv plain into) = MkSplitFill q (carryAdvised c adv) plain into

mutual
  carryStmt : (0 c : Carry a b) -> PlStmt a ar -> PlStmt b ar
  carryStmt c (PlRun q adv cap) = PlRun q (carryAdvised c adv) cap
  carryStmt _ (PlAssign v e) = PlAssign v e
  carryStmt c (PlNative q adv cap rs) = PlNative q (carryAdvised c adv) cap (map (carryNative c) rs)
  carryStmt c (PlCheck g k) = PlCheck g (carryCheck c k)
  carryStmt _ (PlJudgeCheck g st k call) = PlJudgeCheck g st k call
  carryStmt c (PlKeyed q adv r ks k rs) = PlKeyed q (carryAdvised c adv) r ks k (map (carryNative c) rs)
  carryStmt c (PlFill fill) = PlFill (carryFill c fill)
  carryStmt c (PlLoop (h ::: hs) x t) = PlLoop (carryStmt c h ::: carryStmts c hs) x (carryStmts c t)
  carryStmt _ (PlMaintainCall call) = PlMaintainCall call

  carryStmts : (0 c : Carry a b) -> List (PlStmt a ar) -> List (PlStmt b ar)
  carryStmts _ [] = []
  carryStmts c (s :: ss) = carryStmt c s :: carryStmts c ss

mutual
  carryChild : (0 c : Carry a b) -> BackChild a ar -> BackChild b ar
  carryChild c (MkBackChild w q adv bs cols kids) = MkBackChild w q (carryAdvised c adv) bs cols (carryChildren c kids)

  carryChildren : (0 c : Carry a b) -> List (BackChild a ar) -> List (BackChild b ar)
  carryChildren _ [] = []
  carryChildren c (k :: ks) = carryChild c k :: carryChildren c ks

carryBack : (0 c : Carry a b) -> BackOut a ar -> BackOut b ar
carryBack c (MkBackOut q adv cols kids) = MkBackOut q (carryAdvised c adv) cols (carryChildren c kids)

carryResult : (0 c : Carry a b) -> PlResult a ar -> PlResult b ar
carryResult c (ReturnsOut bs) = ReturnsOut (map (carryBack c) bs)
carryResult c (ReturnsTable cs q adv) = ReturnsTable cs q (carryAdvised c adv)

||| A function spec carried to another evidence (Carry): every statement, check, fill, result and its lock statement
||| as they are, each proof carried.
export
carrySpec : (0 c : Carry a b) -> FnSpec a -> FnSpec b
carrySpec c (MkFnSpec k p n ps fit binds (MkFnBody d g gs pg be (MkLockStatement ks res adv o) ss cs r)) =
  MkFnSpec k p n ps fit binds
    (MkFnBody d g gs pg (map (carryFill c) be) (MkLockStatement ks res adv (c.locks o)) (carryStmts c ss) (map (carryFnCheck c) cs)
       (carryResult c r))

-- Installation functions ------------------------------------------------------------------------------------------

||| How an internals function that may refuse its call refuses (PL/pgSQL; a SQL function cannot raise):
||| - `Fenced guard`: STABLE: when the guard answers no row, raise;
||| - `WriteFenced write guard`: VOLATILE: the write, then the guard, read in a snapshot taken after the write (a later
|||   statement), so a write concurrent with a migration is checked against what the migration committed and a refusal rolls the
|||   write back with its call;
||| - `Moved update`: VOLATILE: the update; when it moved no row (NOT FOUND), raise.
public export
data Refusing : Type where
  Fenced      : SelectStmt 0 -> Refusing
  WriteFenced : InsertStmt 0 -> SelectStmt 0 -> Refusing
  Moved       : UpdateStmt 0 -> Refusing

||| An internals function's body (N-MIGRATE's Migrate.AdminFunctions builds each): `Answer q`, a read (SQL, STABLE),
||| `q`'s value or its rows; `Writes w`, one statement that writes (SQL, VOLATILE), its RETURNING the function's value
||| (none for a void function); or `Refuses r how`, which raises `r` (under raiseSqlstate and
||| Name.raiseConstraint of that one value) as `how` says and otherwise answers true. Its language and volatility
||| follow from its arms (Ddl.Function's mintInternal), never stated beside them.
public export
data InternalBody : Type where
  Answer  : SelectStmt 0 -> InternalBody
  Writes  : SqlBody 0 -> InternalBody
  Refuses : InternalRaise -> Refusing -> InternalBody

||| The message an internals refusal is raised with (its SQLSTATE and constraint identify it; this is for people).
export
raiseMessage : InternalRaise -> String
raiseMessage FenceRefused = "grizzle: no ready installation accepts this contract"
raiseMessage TransitionRefused = "grizzle: the installation is not in the state this transition moves from"
raiseMessage LargeObjectStored = "grizzle: the database stores a large object, a write no grizzle program makes; the psql surface reads nothing until it is removed"
raiseMessage GateRefused = "grizzle: the caller does not meet the program's gate"

||| The SQLSTATE an internals refusal is raised under (class GZ, grizzle's own).
export
raiseSqlstate : InternalRaise -> SqlState
raiseSqlstate FenceRefused = SqlFenceRefused
raiseSqlstate TransitionRefused = SqlTransitionRefused
raiseSqlstate LargeObjectStored = SqlLargeObjectStored
raiseSqlstate GateRefused = SqlGateRefused

||| A stored relation's maintenance body: the function's own parameters' count (the reached keys' arrays, `$1` …
||| `$own`); its locals, the arrays a kernel's RETURNING appends its captured rows to (each `type[]` starting empty), its
||| statements' parameters after the function's own; its statements, each with its plan's advice and what it keeps (a
||| kernel's captured rows, Plan.Catalogue's RowHook and cascades, a dependent's maintenance called over the keys they
||| reach); and each row hook, `PERFORM hook(arrays…)` after the statements, its arrays the rows each kernel removed then
||| those it added, column by column.
public export
record MaintainBody where
  constructor MkMaintainBody
  own : Nat
  arrays : List (SqlIdent, SqlType)
  statements : List1 (SqlBody (own + length arrays), Advice, Capture)
  hooks : List (QualIdent, List1 SqlIdent)
