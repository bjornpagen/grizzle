module Grizzle.Sql.PlPgSql

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import public Grizzle.Sql.Ast
import public Grizzle.Sql.Advice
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

%default total

-- The installed PL/pgSQL functions of writes (`w_…`) and loads' applies (`a_…`), as data. PL/pgSQL, not BEGIN ATOMIC
-- SQL, because it plans each statement lazily, so every statement runs under its own advice (the printer writes
-- `SET LOCAL pg_plan_advice.advice = '…'` before each statement, the empty text where it plans no choice, so no
-- statement inherits another's); it passes database-stamped values between statements in variables; and `INTO
-- STRICT` gives exact cardinality One. Fixed by the printer, so no function can differ: SECURITY DEFINER, VOLATILE,
-- the five settings of every grizzle function (search_path = pg_catalog, row_security = on, plan_cache_mode =
-- force_generic_plan, pg_plan_advice.advice = '', grizzle_w.claims = ''), the claims set from the prologue's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
-- grizzle_r.claims first, then the READ COMMITTED guard (SQLSTATE 25Z01). Every native constraint grizzle creates is NOT
-- DEFERRABLE (Ddl.Object), so each is checked at its own statement's end, inside the call; the function sets no
-- constraint mode, so a caller's own deferred constraints keep theirs (no SET CONSTRAINTS ALL).
=======
-- grizzle_r.claims first, then the READ COMMITTED guard (SQLSTATE 25Z01), and after the body's statements and set-wise
-- checks `SET CONSTRAINTS ALL IMMEDIATE`, so deferred native constraints are checked inside the call, under its
-- settings.
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
-- grizzle_r.claims first, then the READ COMMITTED guard (SQLSTATE 25Z01). Every native constraint grizzle creates is NOT
-- DEFERRABLE (Ddl.Object), so each is checked at its own statement's end, inside the call; the function sets no
-- constraint mode, so a caller's own deferred constraints keep theirs (no SET CONSTRAINTS ALL).
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- grizzle_r.claims first, then the READ COMMITTED guard (SQLSTATE 25Z01). Every native constraint grizzle creates is NOT
-- DEFERRABLE (Ddl.Object), so each is checked at its own statement's end, inside the call; the function sets no
-- constraint mode, so a caller's own deferred constraints keep theirs (no SET CONSTRAINTS ALL).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- grizzle_r.claims first, then the READ COMMITTED guard (SQLSTATE 25Z01). Every native constraint grizzle creates is NOT
-- DEFERRABLE (Ddl.Object), so each is checked at its own statement's end, inside the call; the function sets no
-- constraint mode, so a caller's own deferred constraints keep theirs (no SET CONSTRAINTS ALL).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- grizzle_r.claims first, then the READ COMMITTED guard (SQLSTATE 25Z01). Every native constraint grizzle creates is NOT
-- DEFERRABLE (Ddl.Object), so each is checked at its own statement's end, inside the call; the function sets no
-- constraint mode, so a caller's own deferred constraints keep theirs (no SET CONSTRAINTS ALL).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An advisory lock's mode: `pg_advisory_xact_lock` or its `_shared` form.
public export
data AdvisoryMode = LockExclusive | LockShared

||| The lock ids of one rank of the lock plan: `keys` answers one `int8` column of lock ids (each the SHA-256-derived
||| id of a lock group's key, computed by the lowering), all taken in `mode`. The lock statement takes every id once,
||| in its strongest requested mode, ordered by the id alone: one global order whatever the ranks, so two calls never
||| wait on each other in a cycle, even when two groups' ids collide (a collision costs a false wait, never a
||| deadlock). The rank groups the keys for the lock plan's proof.
public export
record LockKey where
  constructor MkLockKey
  rank : Bits32
  mode : AdvisoryMode
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  keys : SelectStmt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| Where a body statement's rows go.
public export
data Capture : Type where
  ||| Run for its effect (a SELECT runs as PERFORM).
  NoCapture : Capture
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| Appended to an array variable of the composite `type`:
  ||| `WITH __c AS (<sql>) SELECT var || ARRAY(SELECT ROW(__c.*)::type FROM __c) INTO var`.
  AppendRows : (var : SqlIdent) -> (type : QualIdent) -> Capture
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Each returned column `label` appended to its array `var`, the rows a data-changing statement returns (an insert's
  ||| added tuples): `WITH __c AS (<sql>) SELECT var || coalesce(array_agg(__c.label), '{}'), … INTO var, … FROM __c`, one
  ||| statement, so the arrays stand row for row.
  AppendColumns : (columns : List1 (SqlIdent, SqlIdent)) -> Capture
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
  ||| `INTO STRICT vars`: exactly one row, else the call fails (P0002 / P0003), never a NULL variable.
  ExactlyInto : List1 SqlIdent -> Capture
  ||| The rows the statement affected (`GET DIAGNOSTICS var = ROW_COUNT` right after it, unwrapped).
  RowCountInto : (var : SqlIdent) -> Capture

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
||| What a set-wise check raises: a constraint's violation (23514, check_violation: a commit-time probe's) or a key's
||| conflict (23505, unique_violation: a replayed insert whose row differs from the one stored under its key).
public export
data CheckState = CheckViolation | KeyConflict

||| The SQLSTATE a check raises.
public export
checkSqlstate : CheckState -> String
checkSqlstate CheckViolation = "23514"
checkSqlstate KeyConflict = "23505"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
data CheckState = CheckViolation | KeyConflict | KeyRefused KeyedFailure | KeyFoundedElsewhere

||| The SQLSTATE a check raises: an unheld key P0002 (no_data_found), a key submitted twice 21000
||| (cardinality_violation, as PostgreSQL raises for a row changed twice).
public export
checkSqlstate : CheckState -> SqlState
checkSqlstate CheckViolation = SqlCheckViolation
checkSqlstate KeyConflict = SqlUniqueViolation
checkSqlstate (KeyRefused KeyUnheld) = SqlNoDataFound
checkSqlstate (KeyRefused KeyTwice) = SqlCardinalityViolation
checkSqlstate KeyFoundedElsewhere = SqlForeignKeyViolation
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

||| A set-wise check, run after the body's statements: when `violation` answers any row, the call raises its state's
||| SQLSTATE naming `constraint`, every violating row's `key` columns in DETAIL (one array literal of the keys' texts,
||| sorted), so the caller learns its violating rows without another read.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record CheckSpec where
  constructor MkCheckSpec
  state : CheckState
=======
||| A set-wise constraint check: when `violation` answers any row, the call raises 23514 (check_violation) naming
||| `constraint`, with every violating row's `key` columns in DETAIL (one row per line, sorted), so the caller learns
||| its violating rows without another read.
public export
record CheckSpec where
  constructor MkCheckSpec
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
  constraint : SqlIdent
  key : List1 SqlIdent
  violation : SelectStmt
  advice : Advice

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record CheckSpec (0 ev : Evidence) (ar : Nat) where
  constructor MkCheckSpec
  state : CheckState
  constraint : SqlIdent
  key : List1 SqlIdent
  violation : SelectStmt ar
  advice : Advised ev (BodySelect violation)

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
||| A SQLSTATE PostgreSQL raises as it checks a constraint natively while a statement runs: a foreign key's (23503,
||| foreign_key_violation) or a key's (23505, unique_violation).
public export
data NativeCondition = ForeignKeyViolation | UniqueViolation

public export
Eq NativeCondition where
  ForeignKeyViolation == ForeignKeyViolation = True
  UniqueViolation == UniqueViolation = True
  _ == _ = False

||| The condition's SQLSTATE.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
conditionSqlstate : NativeCondition -> String
conditionSqlstate ForeignKeyViolation = "23503"
conditionSqlstate UniqueViolation = "23505"
=======
conditionSqlstate : NativeCondition -> SqlState
conditionSqlstate ForeignKeyViolation = SqlForeignKeyViolation
conditionSqlstate UniqueViolation = SqlUniqueViolation
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
conditionSqlstate : NativeCondition -> SqlState
conditionSqlstate ForeignKeyViolation = SqlForeignKeyViolation
conditionSqlstate UniqueViolation = SqlUniqueViolation
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
conditionSqlstate : NativeCondition -> SqlState
conditionSqlstate ForeignKeyViolation = SqlForeignKeyViolation
conditionSqlstate UniqueViolation = SqlUniqueViolation
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
conditionSqlstate : NativeCondition -> SqlState
conditionSqlstate ForeignKeyViolation = SqlForeignKeyViolation
conditionSqlstate UniqueViolation = SqlUniqueViolation
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One constraint PostgreSQL checks natively as a statement runs, and how the call reports its violation: the
||| planner's probe, run after the statement's rollback, answers the caller's violating keys (its select list's columns
||| `key`), and the call re-raises the same SQLSTATE naming the constraint, the keys in DETAIL as a set-wise check's
||| are (an array literal of the keys' texts, sorted). The keys are the caller's own submitted projection, never a parent's.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record NativeRefusal where
=======
record NativeRefusal (0 ev : Evidence) (ar : Nat) where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
record NativeRefusal (0 ev : Evidence) (ar : Nat) where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
record NativeRefusal (0 ev : Evidence) (ar : Nat) where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
record NativeRefusal (0 ev : Evidence) (ar : Nat) where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  constructor MkNativeRefusal
  condition : NativeCondition
  constraint : SqlIdent
  key : List1 SqlIdent
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  probe : SelectStmt
  advice : Advice

=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
||| A body statement after the lock statement (a write, a maintenance statement, a capture).
public export
data PlStmt : Type where
  PlRun : Advice -> SqlBody -> Capture -> PlStmt
  ||| An UPDATE whose `RETURNING old, new` captures are appended to two arrays (a transition constraint's Δ⁻, Δ⁺):
  ||| `WITH __c AS (<update>) SELECT minus || ARRAY(SELECT __c.oldCol …), plus || … INTO minus, plus`.
  PlUpdateOldNew : Advice -> UpdateStmt -> (minus : SqlIdent) -> (oldCol : SqlIdent) -> (plus : SqlIdent)
                -> (newCol : SqlIdent) -> PlStmt
  PlAssign : (var : SqlIdent) -> SqlExpr NotNull -> PlStmt
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
  ||| A statement PostgreSQL checks natively (a foreign key, a key), run in a block of its own: one subtransaction,
  ||| rolled back alone when it raises one of its constraints' conditions, so its refusal's probe runs over the call's
  ||| earlier statements' rows and re-raises (NativeRefusal). An error of another constraint propagates unchanged.
  PlNative : Advice -> SqlBody -> Capture -> List1 NativeRefusal -> PlStmt
  ||| A check run where it stands, before the statements after it: raises when its SELECT answers any row (a computed
  ||| attribute's given value differing from the computed one, checked before its insert).
  PlCheck : CheckSpec -> PlStmt
=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a

||| The lock statement every write and apply function has, with its erased proof. `lockEv` is fixed by the pipeline
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  probe : SelectStmt ar
  advice : Advised ev (BodySelect probe)

||| A WITH entry that only reads and locks nothing: a SELECT (no SELECT takes a row lock), never a lock entry (MkLockCte).
public export
plainCte : Cte p -> Bool
plainCte (MkCte _ _ _ (BodySelect (MkSelectStmt [] _ _ _ _))) = True
plainCte _ = False

||| A SELECT whose WITH entries only read (PostgreSQL runs a data-changing WITH entry only
||| in the outermost statement, so no deeper one exists).
public export
isPlainRead : SelectStmt p -> Bool
isPlainRead (MkSelectStmt cs _ _ _ _) = all plainCte cs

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
  PlCheck : CheckSpec ev ar -> PlStmt ev ar
  ||| An update or delete by key, run once: its statement answers each submitted key no stored row held (its `reason`
  ||| column 1) and each key submitted twice (2); the keys of each reason are gathered, and the call raises P0002
  ||| (no_data_found) naming the unheld ones, else 21000 (cardinality_violation, as PostgreSQL raises for a row changed
  ||| twice) naming the doubled ones, both under the relation's key `constraint`.
  PlKeyed : (b : SqlBody ar) -> Advised ev b -> (reason : SqlIdent) -> (keys : List1 SqlIdent) -> (constraint : SqlIdent)
         -> PlStmt ev ar
  ||| A split read's fill run as a statement after the lock statement (where the plan's lock point is the first
  ||| statement), before every statement reading its locals.
  PlFill : SplitFill ev ar -> PlStmt ev ar
  ||| A loop to a fixpoint (a load's passes): `LOOP <head> EXIT WHEN <exit>; <tail> END LOOP`, the head's statements,
  ||| then the exit's test, then the tail's, again until the test holds. What ends it is its statements' (a load's pass
  ||| decides at least one document while any is left, Lower.LoadLaws), so the loop holds no count of its own.
  PlLoop : (head : List1 (PlStmt ev ar)) -> (exit : LoopExit ar) -> (tail : List (PlStmt ev ar)) -> PlStmt ev ar

||| The lock statement every write and apply function has, with its erased proof. `ev.locks` is fixed by the pipeline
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
||| to the installation's lock order (Analysis.Robust's InstallationLocks), indexed by the function's own path, so a
||| lock statement exists only for the keys the robustness proof ordered for that program, and this module does not
||| import the analysis. Its keys may be empty (a write the proof needs no lock for; the printer then prints nothing),
||| but never absent: a function cannot omit the locks its plan requires. Printed, under its advice (the lock keys'
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| queries may read tables): `FOR __lock IN SELECT DISTINCT ON (id) … ORDER BY id, x DESC LOOP PERFORM
||| pg_advisory_xact_lock[_shared](__lock.id); END LOOP`, `__lock` the printer's own record variable.
public export
record LockStatement (0 lockEv : DeclPath -> List LockKey -> Type) (path : DeclPath) where
  constructor MkLockStatement
  keys : List LockKey
  0 ordered : lockEv path keys
  advice : Advice

||| What a function answers. Its RETURNS clause is derived from this, so the two cannot disagree.
public export
data PlResult : Type where
  ReturnsNothing : PlResult
  ||| `RETURN ROW(vars…, pg_current_xact_id())::type`: the read-back and the commit mark, one NOT NULL composite.
  ReturnsRow : List SqlIdent -> (type : QualIdent) -> PlResult
  ReturnsValue : SqlExpr NotNull -> SqlType -> PlResult
  ||| `RETURN QUERY`, a SETOF the composite type.
  ReturnsQuery : Advice -> SelectStmt -> (type : QualIdent) -> PlResult

||| A WITH entry that only reads: a SELECT that takes no row lock.
public export
plainCte : Cte -> Bool
plainCte (MkCte _ _ _ (BodySelect (MkSelectStmt _ [] _ _ _ _ NoRowLock))) = True
plainCte _ = False

||| A SELECT that takes no row lock and whose WITH entries only read (PostgreSQL runs a data-changing WITH entry only
||| in the outermost statement, so no deeper one exists).
public export
isPlainRead : SelectStmt -> Bool
isPlainRead (MkSelectStmt _ cs _ _ _ _ NoRowLock) = all plainCte cs
isPlainRead _ = False

||| A read that runs before the lock statement, its rows appended to the array `into` of `rowType`, for a lock key
||| the plan computes from them. It takes no row lock, so the lock statement still precedes every row lock.
public export
record LockRead where
  constructor MkLockRead
  advice : Advice
  query : SelectStmt
  0 plain : isPlainRead query = True
  into : SqlIdent
  rowType : QualIdent
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| A read-back a write function answers: its SELECT, run after every statement and check under its advice, each row's
||| columns appended in the order the query delivers them to their OUT arrays (`FOR __r IN <query> LOOP o_k := o_k ||
||| __r.<label>; … END LOOP`), so the arrays stand row for row in the query's own order. Each column is its label in the
||| query's select list, its OUT parameter and its element type.
public export
record BackOut (0 ev : Evidence) (ar : Nat) where
  constructor MkBackOut
  query : SelectStmt ar
  advice : Advised ev (BodySelect query)
  columns : List1 (SqlIdent, SqlIdent, SqlType)

||| What a function answers. Its header is derived from this, so the two cannot disagree.
public export
data PlResult : (0 ev : Evidence) -> (ar : Nat) -> Type where
  ||| A write's: one row of OUT parameters, `o_0` the commit mark (`pg_current_xact_id()`), then each read-back's columns'
  ||| arrays in the read-backs' order (fnReturns).
  ReturnsOut : List (BackOut ev ar) -> PlResult ev ar
  ||| `RETURN QUERY q; RETURN;`: a function RETURNS TABLE of `columns`, the query's select list in their order. The columns are
  ||| the function's OUT parameters, so no body statement names a column or a variable by one of their names unqualified.
  ReturnsTable : (columns : List1 ResultColumn) -> (q : SelectStmt ar) -> Advised ev (BodySelect q) -> PlResult ev ar
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4

||| A relation parameter's attribute arrays, in heading order. They are read together by a many-argument unnest, which
||| pads a shorter array with NULLs, and the function is callable directly by its read role, so the body checks
||| them before any statement: each one-dimensional, of the first's cardinality, holding no NULL.
public export
record RowsGuard where
  constructor MkRowsGuard
  arrays : List1 SqlIdent

<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A body, in the order it runs: its variables (an array variable starts as its type's empty array; any other is
||| assigned before use, by INTO STRICT, a row count or an assignment), the reads the lock keys need (as many as
||| the plan's lock point: all its split reads, or none, when they run as the first statements after the lock), the lock
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
||| statement, the statements (writes, maintenance, captures), the set-wise checks, and the result.
=======
||| statement, the statements (writes, maintenance, captures), the set-wise checks, then (printed)
||| `SET CONSTRAINTS ALL IMMEDIATE`, and the result.
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
public export
record FnBody (0 lockEv : DeclPath -> List LockKey -> Type) (path : DeclPath) where
  constructor MkFnBody
  decls : List (SqlIdent, SqlType)
  guards : List RowsGuard
  before : List LockRead
  lock : LockStatement lockEv path
  statements : List PlStmt
  checks : List CheckSpec
  result : PlResult
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
||| How a caller pattern parameter is sent: one source (a scalar parameter), or each source of a relation parameter's
||| pattern column (its array).
public export
data PatternShape = OneSource | EachSource
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
  RunCheck : CheckSpec ev ar -> FnCheck ev ar
  JudgeCheck : (state : CheckState) -> (constraint : SqlIdent) -> (call : SqlExpr ar NotNull) -> FnCheck ev ar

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

||| What kind of generated function: a write's (`w_…`) or a load's apply (`a_…`).
public export
data FnKind = WriteFunction | ApplyFunction

||| A parameter of a generated function: `p_<n>` and its type.
public export
record FnParam where
  constructor MkFnParam
  name : SqlIdent
  type : SqlType

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What a function's RETURNS clause states, derived from its body's result so the two cannot disagree.
public export
data FnReturns = ReturnsVoid | Returns SqlType | ReturnsSetOf QualIdent

export
fnReturns : FnBody lockEv dp -> FnReturns
fnReturns b = case result b of
  ReturnsNothing => ReturnsVoid
  ReturnsRow _ t => Returns (TyNamed t)
  ReturnsValue _ t => Returns t
  ReturnsQuery _ _ t => ReturnsSetOf t

||| A generated function: its kind, the program's path (its lock proof is that program's), its content-addressed name
||| in the internals schema, its parameters (the call's
||| inputs; claims are never parameters, they come from the prologue), at most FUNC_MAX_ARGS (100) of them, and its
||| body. Its owner (the writer role `w_<role>`) and its one caller (the read role `r_<role>`) are the role objects
||| Ddl.Function.mintWriteFunction takes, and its header (SECURITY DEFINER and the fixed settings) is printed by
||| Ddl.Print.
public export
record FnSpec (0 lockEv : DeclPath -> List LockKey -> Type) where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a body's statement parameter `$k` is, in a function of `args` parameters: the function's own parameter (its
||| place among them, printed `$j`), or a local of its array type the body declares (`p_k`, its `$k`'s parameter name,
||| printed by that name) and a split read's fill sets before any statement reads it. A caller never sends a local.
public export
data BodyParam : (args : Nat) -> Type where
  FromArg : Fin args -> BodyParam args
  FromLocal : SqlType -> BodyParam args

||| What a function's header states of its answer, derived from its body's result so the two cannot disagree: its OUT
||| parameters (a write's one row), or RETURNS TABLE of its columns (a load apply's).
public export
data FnReturns = ReturnsOuts (List1 (SqlIdent, SqlType)) | ReturnsTableOf (List1 ResultColumn)

||| The commit mark's OUT parameter, `o_0`: the first column of every write function's one row.
export
markOut : SqlIdent
markOut = spell (OutColumn 0)

export
fnReturns : FnBody ev dp ar -> FnReturns
fnReturns b = case result b of
  ReturnsOut bs => ReturnsOuts ((markOut, TyBuiltin TXid8) ::: concatMap (\o => map (\(_, v, t) => (v, TyArray t)) (forget o.columns)) bs)
  ReturnsTable cs _ _ => ReturnsTableOf cs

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
  constructor MkFnSpec
  kind : FnKind
  path : DeclPath
  name : QualIdent
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  params : List FnParam
  0 argsFit : (length params <= 100) = True
  body : FnBody lockEv path

||| A body's lock keys, for the lock report.
export
lockKeysOf : FnBody lockEv dp -> List LockKey
lockKeysOf b = keys (lock b)
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
carryFnCheck c (RunCheck k) = RunCheck (carryCheck c k)
carryFnCheck _ (JudgeCheck st k call) = JudgeCheck st k call

carryNative : (0 c : Carry a b) -> NativeRefusal a ar -> NativeRefusal b ar
carryNative c (MkNativeRefusal cond k key probe adv) = MkNativeRefusal cond k key probe (carryAdvised c adv)

carryFill : (0 c : Carry a b) -> SplitFill a ar -> SplitFill b ar
carryFill c (MkSplitFill q adv plain into) = MkSplitFill q (carryAdvised c adv) plain into

mutual
  carryStmt : (0 c : Carry a b) -> PlStmt a ar -> PlStmt b ar
  carryStmt c (PlRun q adv cap) = PlRun q (carryAdvised c adv) cap
  carryStmt _ (PlAssign v e) = PlAssign v e
  carryStmt c (PlNative q adv cap rs) = PlNative q (carryAdvised c adv) cap (map (carryNative c) rs)
  carryStmt c (PlCheck k) = PlCheck (carryCheck c k)
  carryStmt c (PlKeyed q adv r ks k) = PlKeyed q (carryAdvised c adv) r ks k
  carryStmt c (PlFill fill) = PlFill (carryFill c fill)
  carryStmt c (PlLoop (h ::: hs) x t) = PlLoop (carryStmt c h ::: carryStmts c hs) x (carryStmts c t)

  carryStmts : (0 c : Carry a b) -> List (PlStmt a ar) -> List (PlStmt b ar)
  carryStmts _ [] = []
  carryStmts c (s :: ss) = carryStmt c s :: carryStmts c ss

carryBack : (0 c : Carry a b) -> BackOut a ar -> BackOut b ar
carryBack c (MkBackOut q adv cols) = MkBackOut q (carryAdvised c adv) cols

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

-- Installation functions ------------------------------------------------------------------------------------------

||| How an internals function that may refuse its call refuses (PL/pgSQL; a SQL function cannot raise):
||| - `Fenced guard`: STABLE: when the guard answers no row, raise;
||| - `WriteFenced write guard`: VOLATILE: the write, then the guard, read in a snapshot taken after the write (a later
|||   statement), so a write concurrent with a migration is checked against what the migration committed and a refusal rolls the
|||   write back with its call;
||| - `Moved update`: VOLATILE: the update; when it moved no row (NOT FOUND), raise.
public export
data Refusing : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Fenced      : SelectStmt -> Refusing
  WriteFenced : InsertStmt -> SelectStmt -> Refusing
  Moved       : UpdateStmt -> Refusing

||| An internals function's body (N-MIGRATE's Migrate.AdminFunctions builds each): `Answer q`, a read (SQL, STABLE),
||| `q`'s value or its rows; `Writes w`, one statement that writes (SQL, VOLATILE), its RETURNING the function's value
||| (none for a void function); or `Refuses r how`, which raises `r` (under Name.raiseSqlstate and
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Fenced      : SelectStmt 0 -> Refusing
  WriteFenced : InsertStmt 0 -> SelectStmt 0 -> Refusing
  Moved       : UpdateStmt 0 -> Refusing

||| An internals function's body (N-MIGRATE's Migrate.AdminFunctions builds each): `Answer q`, a read (SQL, STABLE),
||| `q`'s value or its rows; `Writes w`, one statement that writes (SQL, VOLATILE), its RETURNING the function's value
||| (none for a void function); or `Refuses r how`, which raises `r` (under raiseSqlstate and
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
||| Name.raiseConstraint of that one value) as `how` says and otherwise answers true. Its language and volatility
||| follow from its arms (Ddl.Function's mintInternal), never stated beside them.
public export
data InternalBody : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Answer  : SelectStmt -> InternalBody
  Writes  : SqlBody -> InternalBody
=======
  Answer  : SelectStmt 0 -> InternalBody
  Writes  : SqlBody 0 -> InternalBody
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  Answer  : SelectStmt 0 -> InternalBody
  Writes  : SqlBody 0 -> InternalBody
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Answer  : SelectStmt 0 -> InternalBody
  Writes  : SqlBody 0 -> InternalBody
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Answer  : SelectStmt 0 -> InternalBody
  Writes  : SqlBody 0 -> InternalBody
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Refuses : InternalRaise -> Refusing -> InternalBody

||| The message an internals refusal is raised with (its SQLSTATE and constraint identify it; this is for people).
export
raiseMessage : InternalRaise -> String
raiseMessage FenceRefused = "grizzle: no ready installation accepts this contract"
raiseMessage TransitionRefused = "grizzle: the installation is not in the state this transition moves from"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
raiseMessage LargeObjectStored = "grizzle: the database stores a large object, a write no grizzle program makes; the psql surface reads nothing until it is removed"
raiseMessage GateRefused = "grizzle: the caller does not meet the program's gate"

||| The SQLSTATE an internals refusal is raised under (class GZ, grizzle's own).
export
raiseSqlstate : InternalRaise -> SqlState
raiseSqlstate FenceRefused = SqlFenceRefused
raiseSqlstate TransitionRefused = SqlTransitionRefused
raiseSqlstate LargeObjectStored = SqlLargeObjectStored
raiseSqlstate GateRefused = SqlGateRefused
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
