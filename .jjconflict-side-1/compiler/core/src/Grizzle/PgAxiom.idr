||| PostgreSQL 19.0's facts the engine relies on: its numeric limits, defined once here, and the table of its
||| assumptions, each named, cited, visible in the signature of every proof or rule that relies on it,
||| and held by an executable test on stock PostgreSQL 19.0 (`axiomTest`).
|||
||| An assumption is used as an erased `Holds a`. The only way to obtain one is `axiomHolds`, which needs the token
||| `assumePg19` yields in `IO`: the compiler's entry assumes PostgreSQL 19.0 once and passes the token, at quantity
||| 0, to whatever needs an axiom, so every reliance on PostgreSQL shows in a signature and costs nothing at run time.
module Grizzle.PgAxiom

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Fin
import Data.Vect
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Fin
import Data.Vect
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Fin
import Data.Vect
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Fin
import Data.Vect
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude

%default total

------------------------------------------------------------------------------
-- Numeric limits (PostgreSQL 19.0, 8 KiB blocks)
------------------------------------------------------------------------------

||| The major version every installation runs.
public export
pgMajorVersion : Bits32
pgMajorVersion = 19

||| BLCKSZ.
public export
pgBlockSize : Bits32
pgBlockSize = 8192

||| BTMaxItemSize on 8 KiB pages: the most bytes a btree index tuple takes, MAXALIGNed, header included.
public export
pgBtreeMaxItemBytes : Bits32
pgBtreeMaxItemBytes = 2704

||| The bytes of an index tuple's header (IndexTupleData).
public export
pgIndexTupleHeaderBytes : Bits32
pgIndexTupleHeaderBytes = 8

||| INDEX_MAX_KEYS: the most columns an index holds.
public export
pgIndexMaxKeys : Bits32
pgIndexMaxKeys = 32

||| NAMEDATALEN.
public export
pgNameDataLen : Bits32
pgNameDataLen = 64

||| The most bytes an identifier keeps (NAMEDATALEN - 1); a longer one is truncated.
public export
pgMaxIdentifierBytes : Bits32
pgMaxIdentifierBytes = 63

||| MaxHeapAttributeNumber: the most columns a table holds.
public export
pgMaxTableColumns : Bits32
pgMaxTableColumns = 1600

||| MaxTupleAttributeNumber: the most columns a result row holds.
public export
pgMaxTupleColumns : Bits32
pgMaxTupleColumns = 1664

||| The most parameters one Bind message carries (an Int16 count in the protocol).
public export
pgMaxBindParameters : Bits32
pgMaxBindParameters = 65535

||| FUNC_MAX_ARGS.
public export
pgMaxFunctionArgs : Bits32
pgMaxFunctionArgs = 100

||| DUPMAX of the regular-expression engine: the largest bound of a `{m,n}` quantifier.
public export
pgRegexMaxRepeat : Bits32
pgRegexMaxRepeat = 255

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
||| A library a server may preload (shared_preload_libraries, session_preload_libraries).
public export
data PgPreloadLib = PgStatStatements | PgPlanAdvice | PgOverexplain

||| A library's name, as the setting writes it.
public export
preloadLibName : PgPreloadLib -> String
preloadLibName PgStatStatements = "pg_stat_statements"
preloadLibName PgPlanAdvice = "pg_plan_advice"
preloadLibName PgOverexplain = "pg_overexplain"

||| The libraries a server preloads, by setting, in its order: each adds hooks whose frames sit on the stack below
||| whatever a statement calls, so a limit on stack depth holds only under the set it was measured with.
public export
record PreloadSet where
  constructor MkPreloadSet
  shared : List PgPreloadLib
  session : List PgPreloadLib

||| The gate's cluster's preloads (vendor/toolchain's testing cluster): what every stack-depth bound here is measured
||| under. A deployment preloading other libraries is a different measurement, not this one.
public export
gatePreloads : PreloadSet
gatePreloads = MkPreloadSet [PgStatStatements] [PgPlanAdvice, PgOverexplain]

||| A bound PostgreSQL holds only relative to the preloads it was measured under (a stack-depth limit), indexed by
||| them: a bound measured under one set is no bound under another.
public export
record MeasuredBound (0 preloads : PreloadSet) where
  constructor MkMeasuredBound
  bound : Integer

||| The most consuming copies along one path of a compiled regular expression (Grizzle.Regex.Are's AreCost depth) at
||| max_stack_depth = 100kB, the setting's floor, in a write: regc_nfa.c's traversals recurse along a path and stop at
||| STACK_TOO_DEEP (src/include/regex/regguts.h), failing with 2201B. Measured on PostgreSQL 19.0 on the gate's cluster
||| (shared_preload_libraries pg_stat_statements, session_preload_libraries pg_plan_advice and pg_overexplain: each hook
||| a library adds is a frame on the stack), a PL/pgSQL function inserting into a domain whose CHECK compiles the
||| pattern, called over the simple protocol in the session that set the setting (the lower of the two protocols: the
||| extended one, a write's, compiles 1852): ^x{1847}$ compiles, ^x{1848}$ fails (research record
||| N-TEMPORAL/axiom: edgescan2.log; a server preloading nothing compiles 1868). A server that preloads more hooks may
||| stand lower: the bound carries the preloads it holds under, and AxAreCompileLimits checks the gate still preloads
||| exactly them before it re-measures the edge there.
public export
pgAreMaxDepth : MeasuredBound Grizzle.PgAxiom.gatePreloads
pgAreMaxDepth = MkMeasuredBound 1847

||| The longest chain of optional copies `(?:a?)` a write compiles at the same floor, under the same preloads
||| (AxAreCompileLimits: 374 compiles, 375 fails with 2201B).
public export
pgAreMaxOptionalRun : MeasuredBound Grizzle.PgAxiom.gatePreloads
pgAreMaxOptionalRun = MkMeasuredBound 374

||| The longest chain of starred copies `(?:a*)` a write compiles at the same floor (311 compiles, 312 fails).
public export
pgAreMaxStarRun : MeasuredBound Grizzle.PgAxiom.gatePreloads
pgAreMaxStarRun = MkMeasuredBound 311

||| A write's budget for compiling one pattern, in nanoseconds: the warm write budget, 50 ms, over the compiled patterns
||| a session keeps (MAX_CACHED_RES, 32, src/backend/utils/adt/regexp.c), so a write that recompiles every pattern of a
||| rotation past the cache still fits its budget.
public export
pgAreCompileBudgetNs : Integer
pgAreCompileBudgetNs = 50000000 `div` 32

||| Upper bounds on PostgreSQL 19.0's compile cost of a pattern, in nanoseconds: per consuming copy every match passes,
||| per one a match may skip, and per square of the longest run of copies matching the empty string (fixempties,
||| quadratic in it). Measured at max_stack_depth = 100kB in the write path's context, medians of 7 over the write's
||| baseline, each above every measured point of its family: ^x{N}$ and ^[class]{N}$ to 1863, ^x{0,N}$ to 1863,
||| ^(?:a?){N}$ and ^(?:a*){N}$ to 300 (research record N-TEMPORAL/axiom/cost.txt, ctx.sh). A record, not a gate:
||| AxAreCompileLimits holds the failure edges, and a PostgreSQL that moves them is re-measured here.
public export
pgAreMandatoryCopyNs : Integer
pgAreMandatoryCopyNs = 750

public export
pgAreOptionalCopyNs : Integer
pgAreOptionalCopyNs = 2000

public export
pgAreEmptyRunNs : Integer
pgAreEmptyRunNs = 320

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
||| The most dimensions a `vector` holds (pgvector's VECTOR_MAX_DIM).
public export
pgVectorMaxDimensions : Bits32
pgVectorMaxDimensions = 16000

||| The largest precision of `numeric(p, s)` (NUMERIC_MAX_PRECISION).
public export
pgNumericMaxPrecision : Bits32
pgNumericMaxPrecision = 1000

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
||| The scale bounds of `numeric(p, s)` (NUMERIC_MIN_SCALE, NUMERIC_MAX_SCALE).
public export
pgNumericMinScale : Int32
pgNumericMinScale = -1000

public export
pgNumericMaxScale : Int32
pgNumericMaxScale = 1000

||| The most display scale a numeric division answers (NUMERIC_MAX_DISPLAY_SCALE), and the significant digits it keeps
||| at least (NUMERIC_MIN_SIG_DIGITS).
public export
pgNumericMaxDisplayScale : Int32
pgNumericMaxDisplayScale = 1000

public export
pgNumericMinSigDigits : Int32
pgNumericMinSigDigits = 16

||| The most a role's CONNECTION LIMIT states: rolconnlimit is an int4 (gram.y's CONNECTION LIMIT SignedIconst), so a
||| larger literal is no Iconst and the statement a syntax error.
public export
pgMaxConnLimit : Integer
pgMaxConnLimit = 2147483647

||| A login's CONNECTION LIMIT: at least one session (-1, PostgreSQL's "no limit", is unwritable: no login is
||| unbounded) and at most an int4. Both bounds are Integer comparisons, so a proof over a literal reduces by Refl (a Nat
||| of this size in a type would unfold into its successors).
public export
record ConnLimit where
  constructor MkConnLimit
  value : Integer
  0 positive : (1 <= value) = True
  0 within : (Grizzle.PgAxiom.pgMaxConnLimit < value) = False

export
Eq ConnLimit where
  a == b = a.value == b.value

||| A positive count as a CONNECTION LIMIT, or past the most one holds.
public export
data ConnLimitOf : Integer -> Type where
  WithinLimit : ConnLimit -> ConnLimitOf n
  PastLimit : (0 past : (Grizzle.PgAxiom.pgMaxConnLimit < n) = True) -> ConnLimitOf n

export
connLimitOf : (n : Integer) -> (0 positive : (1 <= n) = True) -> ConnLimitOf n
connLimitOf n pos with (pgMaxConnLimit < n) proof q
  _ | True = PastLimit q
  _ | False = WithinLimit (MkConnLimit n pos q)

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
||| The identifier keeps fewer bytes than NAMEDATALEN, by the one terminating byte.
export
0 identifierBelowNameDataLen : (Grizzle.PgAxiom.pgMaxIdentifierBytes < Grizzle.PgAxiom.pgNameDataLen) = True
identifierBelowNameDataLen = Refl

||| A table's columns fit a result row.
export
0 tableColumnsFitTuple : (Grizzle.PgAxiom.pgMaxTableColumns <= Grizzle.PgAxiom.pgMaxTupleColumns) = True
tableColumnsFitTuple = Refl

------------------------------------------------------------------------------
-- The assumptions
------------------------------------------------------------------------------

||| Every PostgreSQL 19.0 behaviour the engine assumes.
public export
data PgAxiomId : Type where
  ||| A btree index tuple of at most `pgBtreeMaxItemBytes` (MAXALIGNed) inserts; a larger one fails with 54000.
  AxBtreeEntryLimit : PgAxiomId
  ||| A btree index serves an equality or a range on any leading prefix of its columns.
  AxBtreeLeadingPrefix : PgAxiomId
  ||| At most `pgIndexMaxKeys` columns make one index; one more fails with 54011.
  AxIndexMaxKeys : PgAxiomId
  ||| An identifier keeps `pgMaxIdentifierBytes` bytes; past that PostgreSQL truncates it.
  AxNameDataLen : PgAxiomId
  ||| A table holds at most `pgMaxTableColumns` columns, a result row `pgMaxTupleColumns`, and a function takes at
  ||| most `pgMaxFunctionArgs` arguments; one more of each fails with 54011 or 54023.
  AxStmtLimits : PgAxiomId
  ||| `numeric` takes a precision up to `pgNumericMaxPrecision` and `vector` (pgvector) up to `pgVectorMaxDimensions`
  ||| dimensions; one more fails with 22023.
  AxTypeLimits : PgAxiomId
  ||| Under `plan_cache_mode = force_generic_plan` a prepared statement runs its generic plan.
  AxForceGenericPlanAdvice : PgAxiomId
  ||| With pg_plan_advice loaded, an advised generic plan is the plan the advice names.
  AxAdviceTargets : PgAxiomId
  ||| Under READ COMMITTED an advisory lock taken for the transaction is held to the end of the transaction: an exclusive one
  ||| blocks every other request for the key, a shared one blocks only exclusive requests; a row lock (FOR UPDATE)
  ||| likewise blocks a conflicting row lock until its transaction ends.
  AxLocksHeldToCommit : PgAxiomId
  ||| A statement of a PL/pgSQL function sees every row the earlier statements of its transaction wrote (each
  ||| statement runs after CommandCounterIncrement): a constraint check inside the write function sees the writes
  ||| before it.
  AxEarlierWritesVisible : PgAxiomId
  ||| A regular expression's repeat bound is at most `pgRegexMaxRepeat`; a larger one fails with 2201B.
  AxAreEngineLimits : PgAxiomId
  ||| `is_normalized(t, NFC)` decides Unicode Normalization Form C (UAX #15) at PostgreSQL's Unicode version.
  AxIsNormalizedUAX15 : PgAxiomId
  ||| `WITH RECURSIVE ... UNION` computes the least fixpoint as a set.
  AxRecursiveUnionSet : PgAxiomId
  ||| `CASE` evaluates its arms in order and does not evaluate an arm it does not select.
  AxCaseEvalOrder : PgAxiomId
  ||| Text under the C.UTF-8 collation orders as its UTF-8 bytes, unsigned.
  AxCUtf8Order : PgAxiomId
  ||| The built-in operators the engine prints yield a non-null value from non-null arguments.
  AxBuiltinNullity : PgAxiomId
  ||| An error raised with a custom SQLSTATE reaches the client with that SQLSTATE.
  AxSqlStateMapping : PgAxiomId
  ||| A SECURITY DEFINER function runs with its owner's rights and its own `search_path` setting, and the caller's
  ||| settings return when it ends.
  AxSecurityDefinerSettings : PgAxiomId
  ||| Under READ COMMITTED each statement reads one snapshot, taken when it starts.
  AxRcSingleStmtSnapshot : PgAxiomId
  ||| Under READ COMMITTED an UPDATE or DELETE that waited on a row lock rechecks its quals on the row's newest
  ||| version (EvalPlanQual) and only those.
  AxEpqRecheckQuals : PgAxiomId
  ||| A statement taking several advisory locks takes them in the order it evaluates them.
  AxLockStatementOrder : PgAxiomId
  ||| A foreign key check takes FOR KEY SHARE on the referenced row.
  AxFkImplicitLockMode : PgAxiomId
  ||| Row security applies a policy's USING and WITH CHECK expressions per command as documented.
  AxRlsSemantics : PgAxiomId
  ||| The operators the scalar registry marks leakproof are leakproof in `pg_proc`.
  AxLeakproofCatalog : PgAxiomId
  ||| A composite or array value's text form is `record_out`'s and `array_out`'s, quoting as documented.
  AxCompositeArrayText : PgAxiomId
  ||| A login role's settings (`ALTER ROLE ... SET`) survive `DISCARD ALL` and `RESET ALL`.
  AxRoleSettingsSurviveReset : PgAxiomId
  ||| A security-barrier qual is evaluated before any user qual of the same scan that is not leakproof.
  AxPolicyBarrierOrder : PgAxiomId
  ||| Each DDL operation the migration printer emits takes the lock mode and rewrites the table (or not) as the
  ||| DDL table of `Grizzle.Ddl` states, each row of it probed by `pg_locks` and `relfilenode`.
  AxDdlLockTable : PgAxiomId
  ||| No two distinct inputs of SHA-256 are known to collide (the one cryptographic assumption, not PostgreSQL's).
  AxSha256CollisionResistant : PgAxiomId
  ||| A non-partial, non-deferrable UNIQUE or PRIMARY KEY constraint (a btree over its full column list) holds after
  ||| every statement: no two rows of its table agree on all its columns, and a write that would make two fails with
  ||| 23505. grizzle's columns are NOT NULL, so no NULL escapes the comparison.
  AxUniqueKey : PgAxiomId
  ||| A temporal key's exclusion constraint (`PRIMARY KEY (..., r WITHOUT OVERLAPS)`, GiST) arbitrates concurrent
  ||| writers: of two transactions inserting overlapping rows of one plain prefix, the second waits for the first and,
  ||| when it commits, fails with 23P01.
  AxExclusionArbitration : PgAxiomId
  ||| The canonical bytes a lock key is hashed from are equal for PostgreSQL-equal values: `trim_scale` makes equal
  ||| numerics one text, and adding 0.0 turns a float's -0 into 0.
  AxCanonicalLockBytes : PgAxiomId
  ||| A partial unique index constrains only the rows its predicate holds of: rows outside it may repeat its key.
  AxPartialIndexPredicate : PgAxiomId
  ||| A table CHECK constraint (not NOT VALID) is evaluated on every row an INSERT or UPDATE writes, within that
  ||| statement, and the statement fails with 23514 exactly when the expression is false for some row it writes (a NULL
  ||| result passes, which AxBuiltinNullity excludes for the built-in terms the engine prints over NOT NULL columns); an
  ||| expression that raises (an overflow, 22003) fails the statement with its own SQLSTATE, admitting no row either.
  AxCheckPerRow : PgAxiomId
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| Each assumption's position in `allPgAxioms`.
public export
pgAxiomIndex : PgAxiomId -> Bits32
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| At max_stack_depth = 100kB a write compiles a regular expression whose longest path holds pgAreMaxDepth consuming
  ||| copies, and one more fails with 2201B; a chain of copies matching the empty string fails with 2201B past the
  ||| measured edges (374 of (?:a?), 311 of (?:a*)), each on the gate's cluster and its preloaded libraries.
  AxAreCompileLimits : PgAxiomId
  ||| numeric(p, s) holds a value at display scale max(s, 0): it rounds a longer fraction half away from zero and refuses
  ||| (22003) a value of 10^(p - s) or more in magnitude and an infinity; and on numerics + and - answer the larger
  ||| display scale of their operands (add_var), * the sum of the two (mul_var, exact up to NUMERIC_DSCALE_MAX), unary
  ||| - and abs and % keep it, ceil, floor and sign answer display scale 0, and / answers at least the larger and at most
  ||| NUMERIC_MAX_DISPLAY_SCALE, decided by the operands' values (select_div_scale).
  AxNumericResultScale : PgAxiomId
  ||| The lock table is one table every transaction shares, max_locks_per_transaction x (MaxBackends +
  ||| max_prepared_transactions) entries, with no cap per transaction: one transaction takes past
  ||| max_locks_per_transaction advisory locks, one entry each, and none is escalated. A row lock takes no entry (it is
  ||| the tuple's xmax), and no number of row locks escalates to a relation lock (Grizzle.LockTable).
  AxLockTableShared : PgAxiomId
  ||| A non-deferrable FOREIGN KEY holds after every statement: each row of its table has a row of the referenced table
  ||| agreeing with it on every referencing column, and a statement that would leave one without fails with 23503 (an
  ||| insert of a child, an update of a child's columns, a delete or update of a referenced row under NO ACTION).
  ||| grizzle's columns are NOT NULL, so no row escapes the check by a NULL (MATCH SIMPLE).
  AxForeignKey : PgAxiomId

||| How many assumptions there are.
public export
pgAxiomCount : Nat
pgAxiomCount = 38

||| Each assumption's position in `allPgAxioms`.
public export
pgAxiomIndex : PgAxiomId -> Fin Grizzle.PgAxiom.pgAxiomCount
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
pgAxiomIndex AxBtreeEntryLimit = 0
pgAxiomIndex AxBtreeLeadingPrefix = 1
pgAxiomIndex AxIndexMaxKeys = 2
pgAxiomIndex AxNameDataLen = 3
pgAxiomIndex AxStmtLimits = 4
pgAxiomIndex AxTypeLimits = 5
pgAxiomIndex AxForceGenericPlanAdvice = 6
pgAxiomIndex AxAdviceTargets = 7
pgAxiomIndex AxLocksHeldToCommit = 8
pgAxiomIndex AxEarlierWritesVisible = 9
pgAxiomIndex AxAreEngineLimits = 10
pgAxiomIndex AxIsNormalizedUAX15 = 11
pgAxiomIndex AxRecursiveUnionSet = 12
pgAxiomIndex AxCaseEvalOrder = 13
pgAxiomIndex AxCUtf8Order = 14
pgAxiomIndex AxBuiltinNullity = 15
pgAxiomIndex AxSqlStateMapping = 16
pgAxiomIndex AxSecurityDefinerSettings = 17
pgAxiomIndex AxRcSingleStmtSnapshot = 18
pgAxiomIndex AxEpqRecheckQuals = 19
pgAxiomIndex AxLockStatementOrder = 20
pgAxiomIndex AxFkImplicitLockMode = 21
pgAxiomIndex AxRlsSemantics = 22
pgAxiomIndex AxLeakproofCatalog = 23
pgAxiomIndex AxCompositeArrayText = 24
pgAxiomIndex AxRoleSettingsSurviveReset = 25
pgAxiomIndex AxPolicyBarrierOrder = 26
pgAxiomIndex AxDdlLockTable = 27
pgAxiomIndex AxSha256CollisionResistant = 28
pgAxiomIndex AxUniqueKey = 29
pgAxiomIndex AxExclusionArbitration = 30
pgAxiomIndex AxCanonicalLockBytes = 31
pgAxiomIndex AxPartialIndexPredicate = 32
pgAxiomIndex AxCheckPerRow = 33
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| Every assumption, in index order.
public export
allPgAxioms : List PgAxiomId
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
pgAxiomIndex AxAreCompileLimits = 34
pgAxiomIndex AxNumericResultScale = 35
pgAxiomIndex AxLockTableShared = 36
pgAxiomIndex AxForeignKey = 37

||| Every assumption, in index order.
public export
allPgAxioms : Vect Grizzle.PgAxiom.pgAxiomCount PgAxiomId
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
allPgAxioms =
  [ AxBtreeEntryLimit, AxBtreeLeadingPrefix, AxIndexMaxKeys, AxNameDataLen, AxStmtLimits
  , AxTypeLimits, AxForceGenericPlanAdvice, AxAdviceTargets, AxLocksHeldToCommit, AxEarlierWritesVisible
  , AxAreEngineLimits, AxIsNormalizedUAX15, AxRecursiveUnionSet, AxCaseEvalOrder, AxCUtf8Order
  , AxBuiltinNullity, AxSqlStateMapping, AxSecurityDefinerSettings, AxRcSingleStmtSnapshot, AxEpqRecheckQuals
  , AxLockStatementOrder, AxFkImplicitLockMode, AxRlsSemantics, AxLeakproofCatalog, AxCompositeArrayText
  , AxRoleSettingsSurviveReset, AxPolicyBarrierOrder, AxDdlLockTable, AxSha256CollisionResistant
  , AxUniqueKey, AxExclusionArbitration, AxCanonicalLockBytes, AxPartialIndexPredicate
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , AxCheckPerRow
=======
  , AxCheckPerRow, AxAreCompileLimits, AxNumericResultScale, AxLockTableShared, AxForeignKey
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  , AxCheckPerRow, AxAreCompileLimits, AxNumericResultScale, AxLockTableShared, AxForeignKey
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , AxCheckPerRow, AxAreCompileLimits, AxNumericResultScale, AxLockTableShared, AxForeignKey
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , AxCheckPerRow, AxAreCompileLimits, AxNumericResultScale, AxLockTableShared, AxForeignKey
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ]

export
Eq PgAxiomId where
  a == b = pgAxiomIndex a == pgAxiomIndex b

export
Ord PgAxiomId where
  compare a b = compare (pgAxiomIndex a) (pgAxiomIndex b)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The assumption at a position of a list.
public export
axiomAt : Bits32 -> List PgAxiomId -> Lookup PgAxiomId
axiomAt _ [] = Missing
axiomAt 0 (a :: _) = Found a
axiomAt i (_ :: as) = axiomAt (i - 1) as

||| Each assumption stands in `allPgAxioms` at its own index: so the list holds every assumption, and no two share
||| an index (`pgAxiomIndex` is injective, which makes `Eq` and `Ord` sound).
export
0 allPgAxiomsAtIndex : (a : PgAxiomId) -> axiomAt (pgAxiomIndex a) Grizzle.PgAxiom.allPgAxioms = Found a
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Each assumption stands in `allPgAxioms` at its own index, and each index holds the assumption it numbers: the
||| index is a bijection onto the census, so the census holds every assumption exactly once and `Eq` and `Ord` are
||| sound.
export
0 allPgAxiomsAtIndex : (a : PgAxiomId) -> index (pgAxiomIndex a) Grizzle.PgAxiom.allPgAxioms = a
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
allPgAxiomsAtIndex AxBtreeEntryLimit = Refl
allPgAxiomsAtIndex AxBtreeLeadingPrefix = Refl
allPgAxiomsAtIndex AxIndexMaxKeys = Refl
allPgAxiomsAtIndex AxNameDataLen = Refl
allPgAxiomsAtIndex AxStmtLimits = Refl
allPgAxiomsAtIndex AxTypeLimits = Refl
allPgAxiomsAtIndex AxForceGenericPlanAdvice = Refl
allPgAxiomsAtIndex AxAdviceTargets = Refl
allPgAxiomsAtIndex AxLocksHeldToCommit = Refl
allPgAxiomsAtIndex AxEarlierWritesVisible = Refl
allPgAxiomsAtIndex AxAreEngineLimits = Refl
allPgAxiomsAtIndex AxIsNormalizedUAX15 = Refl
allPgAxiomsAtIndex AxRecursiveUnionSet = Refl
allPgAxiomsAtIndex AxCaseEvalOrder = Refl
allPgAxiomsAtIndex AxCUtf8Order = Refl
allPgAxiomsAtIndex AxBuiltinNullity = Refl
allPgAxiomsAtIndex AxSqlStateMapping = Refl
allPgAxiomsAtIndex AxSecurityDefinerSettings = Refl
allPgAxiomsAtIndex AxRcSingleStmtSnapshot = Refl
allPgAxiomsAtIndex AxEpqRecheckQuals = Refl
allPgAxiomsAtIndex AxLockStatementOrder = Refl
allPgAxiomsAtIndex AxFkImplicitLockMode = Refl
allPgAxiomsAtIndex AxRlsSemantics = Refl
allPgAxiomsAtIndex AxLeakproofCatalog = Refl
allPgAxiomsAtIndex AxCompositeArrayText = Refl
allPgAxiomsAtIndex AxRoleSettingsSurviveReset = Refl
allPgAxiomsAtIndex AxPolicyBarrierOrder = Refl
allPgAxiomsAtIndex AxDdlLockTable = Refl
allPgAxiomsAtIndex AxSha256CollisionResistant = Refl
allPgAxiomsAtIndex AxUniqueKey = Refl
allPgAxiomsAtIndex AxExclusionArbitration = Refl
allPgAxiomsAtIndex AxCanonicalLockBytes = Refl
allPgAxiomsAtIndex AxPartialIndexPredicate = Refl
allPgAxiomsAtIndex AxCheckPerRow = Refl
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
allPgAxiomsAtIndex AxAreCompileLimits = Refl
allPgAxiomsAtIndex AxNumericResultScale = Refl
allPgAxiomsAtIndex AxLockTableShared = Refl
allPgAxiomsAtIndex AxForeignKey = Refl

export
0 pgAxiomIndexAtAll : all (\i => pgAxiomIndex (index i Grizzle.PgAxiom.allPgAxioms) == i) (Data.Vect.allFins Grizzle.PgAxiom.pgAxiomCount) = True
pgAxiomIndexAtAll = Refl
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

------------------------------------------------------------------------------
-- Using an assumption
------------------------------------------------------------------------------

||| The assumption holds. Its constructor is private: `axiomHolds` is the one way to obtain one.
export
data Holds : PgAxiomId -> Type where
  MkHolds : Holds a

||| The token of the one decision that the installation runs PostgreSQL 19.0, made at the compiler's entry.
export
data Pg19Assumed : Type where
  MkPg19Assumed : Pg19Assumed

||| The compiler's entry assumes PostgreSQL 19.0: a `Pg19Assumed` is made here and nowhere else.
export
assumePg19 : IO Pg19Assumed
assumePg19 = pure MkPg19Assumed

||| An assumption, from the entry's token.
export
0 axiomHolds : (0 _ : Pg19Assumed) -> (a : PgAxiomId) -> Holds a
axiomHolds _ _ = MkHolds

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What an assumption states: a limit PostgreSQL refuses past, a limit it truncates past, or a behaviour (named by
||| its assumption).
public export
data AxiomStatement : Type where
  RefusesPast : (bound : Bits32) -> AxiomStatement
  TruncatesPast : (bound : Bits32) -> AxiomStatement
  Behaviour : AxiomStatement

||| The statement of each assumption.
public export
axiomStatement : PgAxiomId -> AxiomStatement
axiomStatement AxBtreeEntryLimit = RefusesPast pgBtreeMaxItemBytes
axiomStatement AxBtreeLeadingPrefix = Behaviour
axiomStatement AxIndexMaxKeys = RefusesPast pgIndexMaxKeys
axiomStatement AxNameDataLen = TruncatesPast pgMaxIdentifierBytes
axiomStatement AxStmtLimits = RefusesPast pgMaxTableColumns
axiomStatement AxTypeLimits = RefusesPast pgNumericMaxPrecision
axiomStatement AxForceGenericPlanAdvice = Behaviour
axiomStatement AxAdviceTargets = Behaviour
axiomStatement AxLocksHeldToCommit = Behaviour
axiomStatement AxEarlierWritesVisible = Behaviour
axiomStatement AxAreEngineLimits = RefusesPast pgRegexMaxRepeat
axiomStatement AxIsNormalizedUAX15 = Behaviour
axiomStatement AxRecursiveUnionSet = Behaviour
axiomStatement AxCaseEvalOrder = Behaviour
axiomStatement AxCUtf8Order = Behaviour
axiomStatement AxBuiltinNullity = Behaviour
axiomStatement AxSqlStateMapping = Behaviour
axiomStatement AxSecurityDefinerSettings = Behaviour
axiomStatement AxRcSingleStmtSnapshot = Behaviour
axiomStatement AxEpqRecheckQuals = Behaviour
axiomStatement AxLockStatementOrder = Behaviour
axiomStatement AxFkImplicitLockMode = Behaviour
axiomStatement AxRlsSemantics = Behaviour
axiomStatement AxLeakproofCatalog = Behaviour
axiomStatement AxCompositeArrayText = Behaviour
axiomStatement AxRoleSettingsSurviveReset = Behaviour
axiomStatement AxPolicyBarrierOrder = Behaviour
axiomStatement AxDdlLockTable = Behaviour
axiomStatement AxSha256CollisionResistant = Behaviour
axiomStatement AxUniqueKey = Behaviour
axiomStatement AxExclusionArbitration = Behaviour
axiomStatement AxCanonicalLockBytes = Behaviour
axiomStatement AxPartialIndexPredicate = Behaviour
axiomStatement AxCheckPerRow = Behaviour

||| The proposition an assumption makes available: the assumption, with its statement fixed. Made only by `useAxiom`.
export
record AxiomProp (a : PgAxiomId) where
  constructor MkAxiomProp
  0 holds : Holds a
  0 statementIs : AxiomStatement

||| Use an assumption: its proposition, from its `Holds`, erased.
export
0 useAxiom : (0 a : PgAxiomId) -> (0 _ : Holds a) -> AxiomProp a
useAxiom a h = MkAxiomProp h (axiomStatement a)

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------
-- The tests: each assumption's citation and its executable probe on stock PostgreSQL 19.0
------------------------------------------------------------------------------

||| The two sessions of a probe.
public export
data ProbeSession = First | Second

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What a statement does when it runs: completes (a command), returns one row whose one column prints as a text, or
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A SQLSTATE a probe expects, by its condition (src/backend/utils/errcodes.txt); the custom one is the code a
||| probe raises itself.
public export
data PgSqlState : Type where
  ProgramLimitExceeded : PgSqlState
  TooManyColumns : PgSqlState
  TooManyArguments : PgSqlState
  InvalidParameterValue : PgSqlState
  InvalidRegularExpression : PgSqlState
  LockNotAvailable : PgSqlState
  InsufficientPrivilege : PgSqlState
  UniqueViolation : PgSqlState
  ExclusionViolation : PgSqlState
  CheckViolation : PgSqlState
  ForeignKeyViolation : PgSqlState
  NumericValueOutOfRange : PgSqlState
  ProbeRaised : PgSqlState

||| The top node of a plan EXPLAIN prints, of a probe's own table and index.
public export
data ProbePlanNode : Type where
  SeqScanOn : (table : String) -> ProbePlanNode
  IndexOnlyScanOn : (index : String) -> (table : String) -> ProbePlanNode

||| What one row's one column holds: a boolean, an integer, a text, or a plan's top node.
public export
data ProbeValue : Type where
  ValueBool : Bool -> ProbeValue
  ValueInt : Integer -> ProbeValue
  ValueText : String -> ProbeValue
  ValuePlan : ProbePlanNode -> ProbeValue

||| What a statement does when it runs: completes (a command), returns one row whose one column holds a value, or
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
||| fails with a SQLSTATE.
public export
data Immediate : Type where
  Completes : Immediate
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Returns : String -> Immediate
  FailsWith : String -> Immediate
=======
  Returns : ProbeValue -> Immediate
  FailsWith : PgSqlState -> Immediate
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  Returns : ProbeValue -> Immediate
  FailsWith : PgSqlState -> Immediate
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Returns : ProbeValue -> Immediate
  FailsWith : PgSqlState -> Immediate
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Returns : ProbeValue -> Immediate
  FailsWith : PgSqlState -> Immediate
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What a statement of a two-session probe does: at once, or it blocks until a later statement of the other session
||| ends its transaction, and then does what it does.
public export
data StatementOutcome : Type where
  Now : Immediate -> StatementOutcome
  BlocksThen : Immediate -> StatementOutcome

||| One statement of a two-session probe, in the session that runs it.
public export
record ProbeStatement where
  constructor MkProbeStatement
  session : ProbeSession
  sql : String
  outcome : StatementOutcome

||| How an assumption is tested on a fresh database of stock PostgreSQL 19.0.
public export
data AxiomProbe : Type where
  ||| A limit, two-sided: after `setup`, `atLimit` succeeds and `pastLimit` fails with `sqlstate`.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  LimitProbe : (setup : List String) -> (atLimit : String) -> (pastLimit : String) -> (sqlstate : String) -> AxiomProbe
  ||| After `setup`, `sql` returns rows, the first column of the first of which prints as `expected` (an EXPLAIN's
  ||| first row is its top plan node).
  ResultProbe : (setup : List String) -> (sql : String) -> (expected : String) -> AxiomProbe
  ||| After `setup`, `sql` fails with `sqlstate`.
  ErrorProbe : (setup : List String) -> (sql : String) -> (sqlstate : String) -> AxiomProbe
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  LimitProbe : (setup : List String) -> (atLimit : String) -> (pastLimit : String) -> (sqlstate : PgSqlState) -> AxiomProbe
  ||| After `setup`, `sql` returns rows, the first column of the first of which prints as `expected` (an EXPLAIN's
  ||| first row is its top plan node).
  ResultProbe : (setup : List String) -> (sql : String) -> (expected : ProbeValue) -> AxiomProbe
  ||| After `setup`, `sql` fails with `sqlstate`.
  ErrorProbe : (setup : List String) -> (sql : String) -> (sqlstate : PgSqlState) -> AxiomProbe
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
  ||| After `setup`, two sessions run the statements in order, each with its outcome.
  SessionsProbe : (setup : List String) -> (statements : NonEmpty ProbeStatement) -> AxiomProbe
  ||| Every probe holds, each on its own fresh database.
  AllProbes : NonEmpty AxiomProbe -> AxiomProbe

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An assumption's test: its citation, and its probe or the ground it stands on without one.
public export
data AxiomSpec : Type where
  Probed : (citation : String) -> AxiomProbe -> AxiomSpec
  ||| The one assumption PostgreSQL cannot test: SHA-256's collision resistance.
  Cryptographic : (citation : String) -> AxiomSpec
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An assumption's test: its citation, and its probe, or, for the one assumption PostgreSQL cannot test (SHA-256's
||| collision resistance), the ground it stands on: indexed by the assumption, so no PostgreSQL assumption goes
||| unprobed.
public export
data AxiomSpec : PgAxiomId -> Type where
  Probed : (citation : String) -> AxiomProbe -> AxiomSpec a
  Cryptographic : (citation : String) -> AxiomSpec AxSha256CollisionResistant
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

||| `n` incompressible bytes: SHA-256 digests of 1, 2, 3, ... concatenated and cut to `n`.
incompressible : Bits32 -> String
incompressible n =
  "substr((SELECT string_agg(sha256(int4send(i::int4)), ''::bytea ORDER BY i) FROM unnest(array_fill(0, ARRAY["
    ++ show ((n `div` 32) + 1) ++ "])) WITH ORDINALITY AS a (z, i)), 1, " ++ show n ++ ")"

||| A comma-separated list of `n` copies of a text.
copies : String -> Bits32 -> String
copies x n = fastConcat (intersperse ", " (replicate (cast n) x))

||| `n` copies of a text joined without a separator.
repeated : String -> Bits32 -> String
repeated x n = fastConcat (replicate (cast n) x)

||| A DO block executing a statement built by string_agg over `n` items: `before`, the items `item` (an SQL
||| expression over i = 1 .. n) separated by commas, then `after`.
built : String -> String -> String -> Bits32 -> String
built before item after n =
  "DO $$ BEGIN EXECUTE '" ++ before ++ "' || (SELECT string_agg(" ++ item ++ ", ', ' ORDER BY i) FROM unnest(array_fill(0, ARRAY["
    ++ show n ++ "])) WITH ORDINALITY AS a (z, i)) || '" ++ after ++ "'; END $$"

stmt : ProbeSession -> String -> StatementOutcome -> ProbeStatement
stmt = MkProbeStatement

||| The btree entry probe's key length at the limit: the tuple header and a 4-byte varlena header leave the rest.
btreeKeyBytes : Bits32
btreeKeyBytes = pgBtreeMaxItemBytes - pgIndexTupleHeaderBytes - 4

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Each assumption's test.
export
axiomTest : PgAxiomId -> AxiomSpec
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The greatest repeat bound, as a count.
dupMax : Integer
dupMax = cast pgRegexMaxRepeat

||| The families of patterns whose compile the stack floor bounds: a chain of `x`, and runs of copies matching the
||| empty string, `(?:a?)` and `(?:a*)`.
data AreFamily = ChainOfX | RunOfOptional | RunOfStar

||| A family's pattern of `n` copies, each bound within DUPMAX, as the ARE printer nests a count past it: a chain
||| `(?:x{255}){n div 255}x{n mod 255}` (up to DUPMAX^2), a run `(?:(?:a?){255})(?:a?){n - 255}` (DUPMAX < n <= 2 DUPMAX).
familyAre : AreFamily -> Integer -> String
familyAre ChainOfX n =
  "(?:\\u0078{" ++ show dupMax ++ "}){" ++ show (n `div` dupMax) ++ "}\\u0078{" ++ show (n `mod` dupMax) ++ "}"
familyAre RunOfOptional n = "(?:(?:\\u0061?){" ++ show dupMax ++ "})(?:\\u0061?){" ++ show (n - dupMax) ++ "}"
familyAre RunOfStar n = "(?:(?:\\u0061*){" ++ show dupMax ++ "})(?:\\u0061*){" ++ show (n - dupMax) ++ "}"

||| Each assumption's test.
export
axiomTest : (a : PgAxiomId) -> AxiomSpec a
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
axiomTest AxBtreeEntryLimit = Probed
  "src/include/access/nbtree.h BTMaxItemSize; src/backend/access/nbtree/nbtutils.c _bt_check_third_page"
  (LimitProbe ["CREATE TABLE t (k bytea NOT NULL)", "CREATE INDEX ON t (k)"]
    ("INSERT INTO t VALUES (" ++ incompressible btreeKeyBytes ++ ")")
    ("INSERT INTO t VALUES (" ++ incompressible (btreeKeyBytes + 1) ++ ")")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "54000")
=======
    ProgramLimitExceeded)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    ProgramLimitExceeded)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ProgramLimitExceeded)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ProgramLimitExceeded)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxBtreeLeadingPrefix = Probed
  "src/backend/access/nbtree/nbtsearch.c _bt_first; src/backend/optimizer/path/indxpath.c"
  (ResultProbe
    [ "CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, c int4 NOT NULL)"
    , "CREATE INDEX t_abc ON t (a, b, c)"
    , "SET enable_seqscan = off"
    , "SET enable_bitmapscan = off"
    ]
    "EXPLAIN (COSTS OFF) SELECT c FROM t WHERE a = 1 AND b > 2"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "Index Only Scan using t_abc on t")
=======
    (ValuePlan (IndexOnlyScanOn "t_abc" "t")))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValuePlan (IndexOnlyScanOn "t_abc" "t")))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValuePlan (IndexOnlyScanOn "t_abc" "t")))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValuePlan (IndexOnlyScanOn "t_abc" "t")))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxIndexMaxKeys = Probed
  "src/include/pg_config_manual.h INDEX_MAX_KEYS; src/backend/commands/indexcmds.c"
  (LimitProbe ["CREATE TABLE t (c int4 NOT NULL)"]
    ("CREATE INDEX ON t (" ++ copies "c" pgIndexMaxKeys ++ ")")
    ("CREATE INDEX ON t (" ++ copies "c" (pgIndexMaxKeys + 1) ++ ")")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "54011")
=======
    TooManyColumns)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    TooManyColumns)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    TooManyColumns)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    TooManyColumns)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxNameDataLen = Probed
  "src/include/pg_config_manual.h NAMEDATALEN; src/backend/parser/scansup.c truncate_identifier"
  (ResultProbe
    ["CREATE TABLE " ++ repeated "a" (pgMaxIdentifierBytes + 1) ++ " (k int4 NOT NULL)"]
    ("SELECT octet_length(relname) = " ++ show pgMaxIdentifierBytes ++ " AND octet_length(repeat('a', " ++ show pgNameDataLen
      ++ ")::name) = " ++ show pgMaxIdentifierBytes ++ " FROM pg_class WHERE relname LIKE 'aaaa%'")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "t")
=======
    (ValueBool True))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueBool True))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueBool True))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueBool True))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxStmtLimits = Probed
  "src/include/access/htup_details.h MaxHeapAttributeNumber, MaxTupleAttributeNumber; src/include/pg_config_manual.h FUNC_MAX_ARGS"
  (AllProbes (MkNonEmpty
    (LimitProbe []
      (built "CREATE TABLE t (" "'c' || i || ' int4'" ")" pgMaxTableColumns)
      (built "CREATE TABLE u (" "'c' || i || ' int4'" ")" (pgMaxTableColumns + 1))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      "54011")
    [ LimitProbe []
        ("SELECT " ++ copies "1" pgMaxTupleColumns)
        ("SELECT " ++ copies "1" (pgMaxTupleColumns + 1))
        "54011"
    , LimitProbe []
        (built "CREATE FUNCTION f (" "'int4'" ") RETURNS int4 LANGUAGE sql AS ''SELECT 1''" pgMaxFunctionArgs)
        (built "CREATE FUNCTION g (" "'int4'" ") RETURNS int4 LANGUAGE sql AS ''SELECT 1''" (pgMaxFunctionArgs + 1))
        "54023"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      TooManyColumns)
    [ LimitProbe []
        ("SELECT " ++ copies "1" pgMaxTupleColumns)
        ("SELECT " ++ copies "1" (pgMaxTupleColumns + 1))
        TooManyColumns
    , LimitProbe []
        (built "CREATE FUNCTION f (" "'int4'" ") RETURNS int4 LANGUAGE sql AS ''SELECT 1''" pgMaxFunctionArgs)
        (built "CREATE FUNCTION g (" "'int4'" ") RETURNS int4 LANGUAGE sql AS ''SELECT 1''" (pgMaxFunctionArgs + 1))
        TooManyArguments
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
    ]))
axiomTest AxTypeLimits = Probed
  "src/backend/utils/adt/numeric.c NUMERIC_MAX_PRECISION; pgvector src/vector.h VECTOR_MAX_DIM"
  (AllProbes (MkNonEmpty
    (LimitProbe []
      ("SELECT 1::numeric(" ++ show pgNumericMaxPrecision ++ ", 0)")
      ("SELECT 1::numeric(" ++ show (pgNumericMaxPrecision + 1) ++ ", 0)")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      "22023")
    [ LimitProbe ["CREATE EXTENSION vector"]
        ("CREATE TABLE t (v vector(" ++ show pgVectorMaxDimensions ++ ") NOT NULL)")
        ("CREATE TABLE u (v vector(" ++ show (pgVectorMaxDimensions + 1) ++ ") NOT NULL)")
        "22023"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      InvalidParameterValue)
    [ LimitProbe ["CREATE EXTENSION vector"]
        ("CREATE TABLE t (v vector(" ++ show pgVectorMaxDimensions ++ ") NOT NULL)")
        ("CREATE TABLE u (v vector(" ++ show (pgVectorMaxDimensions + 1) ++ ") NOT NULL)")
        InvalidParameterValue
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
    ]))
axiomTest AxForceGenericPlanAdvice = Probed
  "src/backend/utils/cache/plancache.c choose_custom_plan"
  (ResultProbe
    [ "CREATE TABLE t (k int4 NOT NULL PRIMARY KEY)"
    , "SET plan_cache_mode = force_generic_plan"
    , "PREPARE p (int4) AS SELECT k FROM t WHERE k = $1"
    , "EXECUTE p (1)"
    ]
    "SELECT generic_plans FROM pg_prepared_statements WHERE name = 'p'"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "1")
=======
    (ValueInt 1))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueInt 1))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueInt 1))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueInt 1))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxAdviceTargets = Probed
  "contrib/pg_plan_advice (PostgreSQL 19.0 documentation, pg_plan_advice: How It Works)"
  -- the generic plan of a keyed read is an Index Scan; advised SEQ_SCAN, it is the advised Seq Scan
  (ResultProbe
    [ "LOAD 'pg_plan_advice'"
    , "CREATE TABLE t (k int4 NOT NULL PRIMARY KEY, v int4 NOT NULL)"
    , "INSERT INTO t SELECT i, i FROM unnest(array_fill(0, ARRAY[1000])) WITH ORDINALITY AS a (z, i)"
    , "ANALYZE t"
    , "SET plan_cache_mode = force_generic_plan"
    , "SET pg_plan_advice.advice = 'SEQ_SCAN(t)'"
    , "PREPARE q (int4) AS SELECT v FROM t WHERE k = $1"
    ]
    "EXPLAIN (COSTS OFF) EXECUTE q (5)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "Seq Scan on t")
=======
    (ValuePlan (SeqScanOn "t")))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValuePlan (SeqScanOn "t")))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValuePlan (SeqScanOn "t")))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValuePlan (SeqScanOn "t")))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxLocksHeldToCommit = Probed
  "src/backend/utils/adt/lockfuncs.c pg_advisory_xact_lock; src/backend/storage/lmgr/lock.c; src/backend/access/heap/heapam.c heap_lock_tuple"
  (SessionsProbe ["CREATE TABLE t (k int4 NOT NULL PRIMARY KEY)", "INSERT INTO t VALUES (1)"] (MkNonEmpty
    (stmt First "BEGIN" (Now Completes))
    [ stmt First "SELECT pg_advisory_xact_lock_shared(7)" (Now Completes)
    , stmt Second "BEGIN" (Now Completes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , stmt Second "SELECT pg_try_advisory_xact_lock_shared(7)" (Now (Returns "t"))
    , stmt Second "SELECT pg_try_advisory_xact_lock(7)" (Now (Returns "f"))
    , stmt First "SELECT pg_advisory_xact_lock(42)" (Now Completes)
    , stmt First "SELECT k FROM t WHERE k = 1 FOR UPDATE" (Now (Returns "1"))
    , stmt Second "SELECT k FROM t WHERE k = 1 FOR UPDATE" (BlocksThen (Returns "1"))
    , stmt First "COMMIT" (Now Completes)
    , stmt Second "SELECT pg_try_advisory_xact_lock(42)" (Now (Returns "t"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , stmt Second "SELECT pg_try_advisory_xact_lock_shared(7)" (Now (Returns (ValueBool True)))
    , stmt Second "SELECT pg_try_advisory_xact_lock(7)" (Now (Returns (ValueBool False)))
    , stmt First "SELECT pg_advisory_xact_lock(42)" (Now Completes)
    , stmt First "SELECT k FROM t WHERE k = 1 FOR UPDATE" (Now (Returns (ValueInt 1)))
    , stmt Second "SELECT k FROM t WHERE k = 1 FOR UPDATE" (BlocksThen (Returns (ValueInt 1)))
    , stmt First "COMMIT" (Now Completes)
    , stmt Second "SELECT pg_try_advisory_xact_lock(42)" (Now (Returns (ValueBool True)))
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
    , stmt Second "COMMIT" (Now Completes)
    ]))
axiomTest AxEarlierWritesVisible = Probed
  "src/backend/access/transam/xact.c CommandCounterIncrement; src/pl/plpgsql/src/pl_exec.c exec_stmts"
  (ResultProbe
    [ "CREATE TABLE t (x int4 NOT NULL)"
    , "CREATE FUNCTION w() RETURNS int8 LANGUAGE plpgsql AS $$ DECLARE n int8; BEGIN INSERT INTO t VALUES (1); SELECT count(*) INTO n FROM t; RETURN n; END $$"
    ]
    "SELECT w()"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "1")
=======
    (ValueInt 1))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueInt 1))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueInt 1))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueInt 1))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxAreEngineLimits = Probed
  "src/backend/regex/regcomp.c DUPMAX"
  (LimitProbe []
    ("SELECT 'a' ~ '^a{1," ++ show pgRegexMaxRepeat ++ "}$'")
    ("SELECT 'a' ~ '^a{1," ++ show (pgRegexMaxRepeat + 1) ++ "}$'")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "2201B")
=======
    InvalidRegularExpression)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    InvalidRegularExpression)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    InvalidRegularExpression)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    InvalidRegularExpression)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxIsNormalizedUAX15 = Probed
  "src/common/unicode_norm.c unicode_is_normalized; src/include/common/unicode_version.h"
  (ResultProbe []
    ("SELECT unicode_version() = '17.0' AND is_normalized(U&'\\00E9', 'NFC') AND NOT is_normalized(U&'e\\0301', 'NFC')"
      ++ " AND is_normalized(U&'\\AC00', 'NFC') AND NOT is_normalized(U&'\\1100\\1161', 'NFC')"
      ++ " AND is_normalized(U&'x\\0323\\0301', 'NFC') AND NOT is_normalized(U&'x\\0301\\0323', 'NFC')"
      ++ " AND NOT is_normalized(U&'\\212B', 'NFC')")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "t")
=======
    (ValueBool True))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueBool True))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueBool True))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueBool True))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxRecursiveUnionSet = Probed
  "src/backend/executor/nodeRecursiveunion.c"
  (ResultProbe []
    "WITH RECURSIVE r (n) AS (SELECT 1 UNION SELECT n % 3 + 1 FROM r) SELECT count(*) FROM r"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "3")
=======
    (ValueInt 3))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueInt 3))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueInt 3))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueInt 3))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxCaseEvalOrder = Probed
  "src/backend/executor/execExpr.c ExecInitExprRec T_CaseExpr; documentation 9.18.1"
  (ResultProbe
    ["CREATE TABLE t (x int4 NOT NULL)", "INSERT INTO t VALUES (0)"]
    "SELECT CASE WHEN x = 0 THEN 1 WHEN 1 / x = 1 THEN 2 WHEN x >= 0 THEN 3 ELSE 1 / x END FROM t"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "1")
=======
    (ValueInt 1))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueInt 1))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueInt 1))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueInt 1))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxCUtf8Order = Probed
  "src/backend/utils/adt/pg_locale_builtin.c (the builtin C.UTF-8 collation compares by code point)"
  (ResultProbe []
    "SELECT 'B' COLLATE pg_c_utf8 < 'a' COLLATE pg_c_utf8 AND 'z' COLLATE pg_c_utf8 < U&'\\00E9' COLLATE pg_c_utf8 AND U&'\\FFFD' COLLATE pg_c_utf8 < U&'\\+01F600' COLLATE pg_c_utf8"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "t")
=======
    (ValueBool True))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueBool True))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueBool True))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueBool True))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxBuiltinNullity = Probed
  "src/include/catalog/pg_proc.dat (proisstrict; the three array concatenations, not strict, yield an array from arrays)"
  (ResultProbe []
    "SELECT bool_and(p.proisstrict) AND (ARRAY[1] || ARRAY[2]) IS NOT NULL AND (ARRAY[1] || 2) IS NOT NULL AND (1 || ARRAY[2]) IS NOT NULL FROM pg_operator AS o JOIN pg_proc AS p ON p.oid = o.oprcode WHERE o.oprname IN ('+', '-', '*', '/', '%', '=', '<>', '<', '<=', '>', '>=', '||') AND o.oprnamespace = 'pg_catalog'::regnamespace AND p.proname NOT IN ('array_append', 'array_prepend', 'array_cat')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "t")
axiomTest AxSqlStateMapping = Probed
  "src/pl/plpgsql/src/pl_exec.c exec_stmt_raise; src/backend/utils/errcodes.txt"
  (ErrorProbe [] "DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = 'GZ001', MESSAGE = 'probe'; END $$" "GZ001")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (ValueBool True))
axiomTest AxSqlStateMapping = Probed
  "src/pl/plpgsql/src/pl_exec.c exec_stmt_raise; src/backend/utils/errcodes.txt"
  (ErrorProbe [] "DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = 'GZ001', MESSAGE = 'probe'; END $$" ProbeRaised)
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
axiomTest AxSecurityDefinerSettings = Probed
  "src/backend/utils/fmgr/fmgr.c fmgr_security_definer"
  -- the caller may not read t; the function, its owner's, may; its search_path is its own and the caller's returns
  (ResultProbe
    [ "CREATE TABLE t (k int4 NOT NULL)"
    , "INSERT INTO t VALUES (5)"
    , "CREATE ROLE probe_caller"
    , "CREATE FUNCTION f() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN RETURN (SELECT k FROM public.t)::text || current_setting('search_path'); END $$"
    , "GRANT EXECUTE ON FUNCTION f() TO probe_caller"
    , "SET ROLE probe_caller"
    , "SET search_path = public"
    ]
    "SELECT f() || current_setting('search_path')"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "5pg_catalog, pg_temppublic")
=======
    (ValueText "5pg_catalog, pg_temppublic"))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueText "5pg_catalog, pg_temppublic"))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueText "5pg_catalog, pg_temppublic"))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueText "5pg_catalog, pg_temppublic"))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxRcSingleStmtSnapshot = Probed
  "src/backend/tcop/pquery.c; documentation 13.2.1 (READ COMMITTED)"
  (SessionsProbe
    ["CREATE TABLE t (x int4 NOT NULL)", "INSERT INTO t VALUES (1)"] (MkNonEmpty
    (stmt First "BEGIN READ WRITE" (Now Completes))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    [ stmt First "SELECT count(*) FROM t" (Now (Returns "1"))
    , stmt Second "BEGIN" (Now Completes)
    , stmt Second "INSERT INTO t VALUES (2)" (Now Completes)
    , stmt First "SELECT count(*) FROM t" (Now (Returns "1"))
    , stmt Second "COMMIT" (Now Completes)
    , stmt First "SELECT count(*) FROM t" (Now (Returns "2"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    [ stmt First "SELECT count(*) FROM t" (Now (Returns (ValueInt 1)))
    , stmt Second "BEGIN" (Now Completes)
    , stmt Second "INSERT INTO t VALUES (2)" (Now Completes)
    , stmt First "SELECT count(*) FROM t" (Now (Returns (ValueInt 1)))
    , stmt Second "COMMIT" (Now Completes)
    , stmt First "SELECT count(*) FROM t" (Now (Returns (ValueInt 2)))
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
    , stmt First "COMMIT" (Now Completes)
    ]))
axiomTest AxEpqRecheckQuals = Probed
  "src/backend/executor/execMain.c EvalPlanQual; documentation 13.2.1"
  (SessionsProbe
    ["CREATE TABLE t (k int4 NOT NULL PRIMARY KEY, v int4 NOT NULL)", "INSERT INTO t VALUES (1, 0), (2, 0)"] (MkNonEmpty
    (stmt First "BEGIN" (Now Completes))
    [ stmt First "UPDATE t SET v = 1 WHERE k IN (1, 2)" (Now Completes)
    , stmt Second "UPDATE t SET v = v + 10 WHERE k = 1 AND v = 0" (BlocksThen Completes)
    , stmt First "COMMIT" (Now Completes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , stmt Second "SELECT v FROM t WHERE k = 1" (Now (Returns "1"))
=======
    , stmt Second "SELECT v FROM t WHERE k = 1" (Now (Returns (ValueInt 1)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    , stmt Second "SELECT v FROM t WHERE k = 1" (Now (Returns (ValueInt 1)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , stmt Second "SELECT v FROM t WHERE k = 1" (Now (Returns (ValueInt 1)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , stmt Second "SELECT v FROM t WHERE k = 1" (Now (Returns (ValueInt 1)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , stmt First "BEGIN" (Now Completes)
    , stmt First "UPDATE t SET v = 5 WHERE k = 2" (Now Completes)
    , stmt Second "UPDATE t SET v = v + 10 WHERE k = 2 AND v >= 1" (BlocksThen Completes)
    , stmt First "COMMIT" (Now Completes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , stmt Second "SELECT v FROM t WHERE k = 2" (Now (Returns "15"))
=======
    , stmt Second "SELECT v FROM t WHERE k = 2" (Now (Returns (ValueInt 15)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    , stmt Second "SELECT v FROM t WHERE k = 2" (Now (Returns (ValueInt 15)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , stmt Second "SELECT v FROM t WHERE k = 2" (Now (Returns (ValueInt 15)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , stmt Second "SELECT v FROM t WHERE k = 2" (Now (Returns (ValueInt 15)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ]))
axiomTest AxLockStatementOrder = Probed
  "src/backend/executor/nodeAgg.c (an aggregate's input is read row by row, in the order its subquery yields)"
  (SessionsProbe [] (MkNonEmpty
    (stmt First "BEGIN" (Now Completes))
    [ stmt First "SELECT pg_advisory_xact_lock(2)" (Now Completes)
    , stmt Second "BEGIN" (Now Completes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , stmt Second "WITH ordered AS MATERIALIZED (SELECT k FROM unnest(ARRAY[2, 1]::int8[]) AS a (k) ORDER BY k) SELECT count(pg_advisory_xact_lock(k)) FROM ordered" (BlocksThen (Returns "2"))
    , stmt First "SELECT pg_try_advisory_xact_lock(1)" (Now (Returns "f"))
=======
    , stmt Second "WITH ordered AS MATERIALIZED (SELECT k FROM unnest(ARRAY[2, 1]::int8[]) AS a (k) ORDER BY k) SELECT count(pg_advisory_xact_lock(k)) FROM ordered" (BlocksThen (Returns (ValueInt 2)))
    , stmt First "SELECT pg_try_advisory_xact_lock(1)" (Now (Returns (ValueBool False)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    , stmt Second "WITH ordered AS MATERIALIZED (SELECT k FROM unnest(ARRAY[2, 1]::int8[]) AS a (k) ORDER BY k) SELECT count(pg_advisory_xact_lock(k)) FROM ordered" (BlocksThen (Returns (ValueInt 2)))
    , stmt First "SELECT pg_try_advisory_xact_lock(1)" (Now (Returns (ValueBool False)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , stmt Second "WITH ordered AS MATERIALIZED (SELECT k FROM unnest(ARRAY[2, 1]::int8[]) AS a (k) ORDER BY k) SELECT count(pg_advisory_xact_lock(k)) FROM ordered" (BlocksThen (Returns (ValueInt 2)))
    , stmt First "SELECT pg_try_advisory_xact_lock(1)" (Now (Returns (ValueBool False)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , stmt Second "WITH ordered AS MATERIALIZED (SELECT k FROM unnest(ARRAY[2, 1]::int8[]) AS a (k) ORDER BY k) SELECT count(pg_advisory_xact_lock(k)) FROM ordered" (BlocksThen (Returns (ValueInt 2)))
    , stmt First "SELECT pg_try_advisory_xact_lock(1)" (Now (Returns (ValueBool False)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , stmt First "COMMIT" (Now Completes)
    , stmt Second "COMMIT" (Now Completes)
    ]))
axiomTest AxFkImplicitLockMode = Probed
  "src/backend/utils/adt/ri_triggers.c RI_FKey_check (SELECT ... FOR KEY SHARE)"
  (SessionsProbe
    [ "CREATE TABLE p (k int4 NOT NULL PRIMARY KEY)"
    , "CREATE TABLE c (k int4 NOT NULL REFERENCES p)"
    , "INSERT INTO p VALUES (1)"
    ] (MkNonEmpty
    (stmt First "BEGIN" (Now Completes))
    [ stmt First "INSERT INTO c VALUES (1)" (Now Completes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR NO KEY UPDATE NOWAIT" (Now (Returns "1"))
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR UPDATE NOWAIT" (Now (FailsWith "55P03"))
=======
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR NO KEY UPDATE NOWAIT" (Now (Returns (ValueInt 1)))
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR UPDATE NOWAIT" (Now (FailsWith LockNotAvailable))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR NO KEY UPDATE NOWAIT" (Now (Returns (ValueInt 1)))
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR UPDATE NOWAIT" (Now (FailsWith LockNotAvailable))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR NO KEY UPDATE NOWAIT" (Now (Returns (ValueInt 1)))
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR UPDATE NOWAIT" (Now (FailsWith LockNotAvailable))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR NO KEY UPDATE NOWAIT" (Now (Returns (ValueInt 1)))
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR UPDATE NOWAIT" (Now (FailsWith LockNotAvailable))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , stmt First "COMMIT" (Now Completes)
    ]))
axiomTest AxRlsSemantics = Probed
  "src/backend/rewrite/rowsecurity.c; documentation 5.9 (Row Security Policies)"
  (AllProbes (MkNonEmpty
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (ResultProbe (rls "probe_rls1") "SELECT count(*) FROM t" "1")
    [ ErrorProbe (rls "probe_rls2") "INSERT INTO t VALUES (3)" "42501"
    , ResultProbe (rls "probe_rls3" ++ ["UPDATE t SET k = k"]) "SELECT 1" "1"
    , ErrorProbe (rls "probe_rls4") "UPDATE t SET k = 3 WHERE k = 1" "42501"
    , ResultProbe (rls "probe_rls5" ++ ["DELETE FROM t"]) "SELECT 1" "1"
    , ResultProbe (rls "probe_rls6" ++ ["RESET ROLE"]) "SELECT count(*) FROM t" "2"
    ]))
  where
    -- the role sees, updates and deletes only k = 1, and writes only k in (1, 2)
    rls : String -> List String
    rls r =
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (ResultProbe (rls 1) "SELECT count(*) FROM t" (ValueInt 1))
    [ ErrorProbe (rls 2) "INSERT INTO t VALUES (3)" InsufficientPrivilege
    , ResultProbe (rls 3 ++ ["UPDATE t SET k = k"]) "SELECT 1" (ValueInt 1)
    , ErrorProbe (rls 4) "UPDATE t SET k = 3 WHERE k = 1" InsufficientPrivilege
    , ResultProbe (rls 5 ++ ["DELETE FROM t"]) "SELECT 1" (ValueInt 1)
    , ResultProbe (rls 6 ++ ["RESET ROLE"]) "SELECT count(*) FROM t" (ValueInt 2)
    ]))
  where
    -- the role (probe_rls<n>, one per probe: roles are the cluster's) sees, updates and deletes only k = 1, and writes
    -- only k in (1, 2)
    rls : Nat -> List String
    rls n =
      let r = "probe_rls" ++ show n in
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
      [ "CREATE TABLE t (k int4 NOT NULL)"
      , "INSERT INTO t VALUES (1), (2)"
      , "CREATE ROLE " ++ r
      , "GRANT SELECT, INSERT, UPDATE, DELETE ON t TO " ++ r
      , "ALTER TABLE t ENABLE ROW LEVEL SECURITY"
      , "CREATE POLICY p ON t TO " ++ r ++ " USING (k = 1) WITH CHECK (k IN (1, 2))"
      , "SET ROLE " ++ r
      ]
axiomTest AxLeakproofCatalog = Probed
  "src/include/catalog/pg_proc.dat proleakproof; src/backend/optimizer/util/clauses.c contain_leaked_vars"
  (ResultProbe []
    "SELECT bool_and(proleakproof) FROM pg_proc WHERE oid IN ('int4eq'::regproc, 'int8eq'::regproc, 'texteq'::regproc, 'int4lt'::regproc, 'int8lt'::regproc)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "t")
=======
    (ValueBool True))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueBool True))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueBool True))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueBool True))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxCompositeArrayText = Probed
  "src/backend/utils/adt/rowtypes.c record_out; src/backend/utils/adt/arrayfuncs.c array_out"
  (ResultProbe []
    "SELECT ROW(1, 'a b', '', 'q\"r', 's\\t', 'u,v')::text || ARRAY['x', 'y z', '\"', '', 'NULL', 'w\\v']::text"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "(1,\"a b\",\"\",\"q\"\"r\",\"s\\\\t\",\"u,v\"){x,\"y z\",\"\\\"\",\"\",\"NULL\",\"w\\\\v\"}")
=======
    (ValueText "(1,\"a b\",\"\",\"q\"\"r\",\"s\\\\t\",\"u,v\"){x,\"y z\",\"\\\"\",\"\",\"NULL\",\"w\\\\v\"}"))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueText "(1,\"a b\",\"\",\"q\"\"r\",\"s\\\\t\",\"u,v\"){x,\"y z\",\"\\\"\",\"\",\"NULL\",\"w\\\\v\"}"))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueText "(1,\"a b\",\"\",\"q\"\"r\",\"s\\\\t\",\"u,v\"){x,\"y z\",\"\\\"\",\"\",\"NULL\",\"w\\\\v\"}"))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueText "(1,\"a b\",\"\",\"q\"\"r\",\"s\\\\t\",\"u,v\"){x,\"y z\",\"\\\"\",\"\",\"NULL\",\"w\\\\v\"}"))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxRoleSettingsSurviveReset = Probed
  "src/backend/utils/misc/guc.c ResetAllOptions (a reset returns each setting to the role's own value)"
  (ResultProbe
    [ "CREATE ROLE probe_login LOGIN"
    , "ALTER ROLE probe_login SET statement_timeout = '7s'"
    ]
    "SELECT setconfig::text FROM pg_db_role_setting WHERE setrole = 'probe_login'::regrole"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "{statement_timeout=7s}")
=======
    (ValueText "{statement_timeout=7s}"))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueText "{statement_timeout=7s}"))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueText "{statement_timeout=7s}"))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueText "{statement_timeout=7s}"))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxPolicyBarrierOrder = Probed
  "src/backend/optimizer/plan/createplan.c order_qual_clauses (security barrier quals before cost order)"
  -- the policy's qual costs far more than the user's, so only the barrier order runs it first and avoids 1 / 0
  (ResultProbe
    [ "CREATE TABLE t (k int4 NOT NULL)"
    , "INSERT INTO t VALUES (0), (1)"
    , "CREATE FUNCTION nonzero(x int4) RETURNS bool LANGUAGE plpgsql COST 10000 AS $$ BEGIN RETURN x <> 0; END $$"
    , "CREATE FUNCTION inverse(x int4) RETURNS int4 LANGUAGE plpgsql COST 1 AS $$ BEGIN RETURN 1 / x; END $$"
    , "CREATE ROLE probe_barrier"
    , "GRANT SELECT ON t TO probe_barrier"
    , "GRANT EXECUTE ON FUNCTION nonzero(int4), inverse(int4) TO probe_barrier"
    , "ALTER TABLE t ENABLE ROW LEVEL SECURITY"
    , "CREATE POLICY p ON t FOR SELECT TO probe_barrier USING (nonzero(k))"
    , "SET ROLE probe_barrier"
    ]
    "SELECT count(*) FROM t WHERE inverse(k) = 1"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "1")
=======
    (ValueInt 1))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueInt 1))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueInt 1))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueInt 1))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxDdlLockTable = Probed
  "src/backend/commands/tablecmds.c ATRewriteTables and the lock mode of each subcommand (each row of Grizzle.Ddl's table)"
  (ResultProbe
    [ "CREATE TABLE t (k int4 NOT NULL)"
    , "CREATE TEMP TABLE before AS SELECT relfilenode FROM pg_class WHERE oid = 't'::regclass"
    , "ALTER TABLE t ADD COLUMN v int4 NOT NULL DEFAULT 0"
    ]
    "SELECT relfilenode = (SELECT relfilenode FROM before) FROM pg_class WHERE oid = 't'::regclass"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "t")
=======
    (ValueBool True))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueBool True))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueBool True))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueBool True))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxSha256CollisionResistant = Cryptographic "FIPS 180-4; NIST SP 800-107 Rev. 1 (128-bit collision resistance)"
axiomTest AxUniqueKey = Probed
  "src/backend/access/nbtree/nbtinsert.c _bt_check_unique; src/backend/executor/execIndexing.c ExecInsertIndexTuples"
  (AllProbes (MkNonEmpty
    (ErrorProbe
      ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, PRIMARY KEY (a, b))", "INSERT INTO t VALUES (1, 1), (1, 2)"]
      "INSERT INTO t VALUES (1, 1)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      "23505")
    [ ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, UNIQUE (a, b))"]
        "INSERT INTO t VALUES (1, 1), (1, 1)"
        "23505"
    , ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, UNIQUE (a, b))", "INSERT INTO t VALUES (1, 1), (1, 2)"]
        "UPDATE t SET b = 1"
        "23505"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      UniqueViolation)
    [ ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, UNIQUE (a, b))"]
        "INSERT INTO t VALUES (1, 1), (1, 1)"
        UniqueViolation
    , ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, UNIQUE (a, b))", "INSERT INTO t VALUES (1, 1), (1, 2)"]
        "UPDATE t SET b = 1"
        UniqueViolation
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
    ]))
axiomTest AxExclusionArbitration = Probed
  "src/backend/executor/execIndexing.c check_exclusion_or_unique_constraint; src/backend/commands/tablecmds.c (WITHOUT OVERLAPS)"
  (SessionsProbe
    [ "CREATE EXTENSION btree_gist"
    , "CREATE TABLE t (a int4 NOT NULL, r int4range NOT NULL, PRIMARY KEY (a, r WITHOUT OVERLAPS))"
    ] (MkNonEmpty
    (stmt First "BEGIN" (Now Completes))
    [ stmt First "INSERT INTO t VALUES (1, '[1,5)')" (Now Completes)
    , stmt Second "BEGIN" (Now Completes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , stmt Second "INSERT INTO t VALUES (1, '[3,8)')" (BlocksThen (FailsWith "23P01"))
=======
    , stmt Second "INSERT INTO t VALUES (1, '[3,8)')" (BlocksThen (FailsWith ExclusionViolation))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    , stmt Second "INSERT INTO t VALUES (1, '[3,8)')" (BlocksThen (FailsWith ExclusionViolation))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , stmt Second "INSERT INTO t VALUES (1, '[3,8)')" (BlocksThen (FailsWith ExclusionViolation))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , stmt Second "INSERT INTO t VALUES (1, '[3,8)')" (BlocksThen (FailsWith ExclusionViolation))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , stmt First "COMMIT" (Now Completes)
    , stmt Second "ROLLBACK" (Now Completes)
    ]))
axiomTest AxCanonicalLockBytes = Probed
  "src/backend/utils/adt/numeric.c trim_scale; src/backend/utils/adt/float.c float8pl"
  (ResultProbe []
    "SELECT trim_scale(1.50::numeric)::text = trim_scale(1.5::numeric)::text AND float8send('-0'::float8 + 0.0::float8) = float8send(0.0::float8)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    "t")
=======
    (ValueBool True))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (ValueBool True))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (ValueBool True))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (ValueBool True))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomTest AxPartialIndexPredicate = Probed
  "src/backend/access/nbtree/nbtinsert.c; src/backend/executor/execIndexing.c ExecInsertIndexTuples (index predicate)"
  (AllProbes (MkNonEmpty
    (ResultProbe
      [ "CREATE TABLE t (a int4 NOT NULL, live bool NOT NULL)", "CREATE UNIQUE INDEX t_live ON t (a) WHERE live"
      , "INSERT INTO t VALUES (1, false), (1, false), (1, true)"
      ]
      "SELECT count(*) FROM t"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      "3")
=======
      (ValueInt 3))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      (ValueInt 3))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      (ValueInt 3))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      (ValueInt 3))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    [ ErrorProbe
        [ "CREATE TABLE t (a int4 NOT NULL, live bool NOT NULL)", "CREATE UNIQUE INDEX t_live ON t (a) WHERE live"
        , "INSERT INTO t VALUES (1, true)"
        ]
        "INSERT INTO t VALUES (1, true)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        "23505"
    ]))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        UniqueViolation
    ]))
axiomTest AxAreCompileLimits = Probed
  "src/include/regex/regguts.h STACK_TOO_DEEP; src/backend/regex/regc_nfa.c (recursive traversals, fixempties)"
  (AllProbes (MkNonEmpty
    (ResultProbe []
      ("SELECT current_setting('shared_preload_libraries') = '" ++ preloadText gatePreloads.shared
        ++ "' AND current_setting('session_preload_libraries') = '" ++ preloadText gatePreloads.session ++ "'")
      (ValueBool True))
    [ areEdge ChainOfX pgAreMaxDepth.bound
    , areEdge RunOfOptional pgAreMaxOptionalRun.bound
    , areEdge RunOfStar pgAreMaxStarRun.bound
    ]))
  where
    -- A preload setting's text as PostgreSQL shows it: the libraries joined by ", ".
    preloadText : List PgPreloadLib -> String
    preloadText [] = ""
    preloadText [x] = preloadLibName x
    preloadText (x :: xs) = preloadLibName x ++ ", " ++ preloadText xs

    -- A write at the stack setting's floor through a domain whose CHECK compiles the family's pattern at its edge
    -- `n`, then one past it.
    areEdge : AreFamily -> Integer -> AxiomProbe
    areEdge f n =
      let at = familyAre f n
          past = familyAre f (n + 1) in
      LimitProbe
        [ "SET max_stack_depth = '100kB'"
        , "CREATE DOMAIN d_at AS text NOT NULL CHECK ((VALUE ~ '^" ++ at ++ "$') IS NOT NULL)"
        , "CREATE DOMAIN d_past AS text NOT NULL CHECK ((VALUE ~ '^" ++ past ++ "$') IS NOT NULL)"
        , "CREATE TABLE t_at (v d_at)", "CREATE TABLE t_past (v d_past)"
        , "CREATE FUNCTION w_at(x text) RETURNS void LANGUAGE plpgsql AS 'BEGIN INSERT INTO t_at VALUES (x::d_at); END'"
        , "CREATE FUNCTION w_past(x text) RETURNS void LANGUAGE plpgsql AS 'BEGIN INSERT INTO t_past VALUES (x::d_past); END'"
        ]
        "SELECT w_at('b')"
        "SELECT w_past('b')"
        InvalidRegularExpression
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
axiomTest AxCheckPerRow = Probed
  "src/backend/executor/execMain.c ExecConstraints, ExecRelCheck (ExecCheck: a NULL result passes)"
  (AllProbes (MkNonEmpty
    (ErrorProbe
      ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, CONSTRAINT c CHECK (b > a))"]
      "INSERT INTO t VALUES (1, 2), (2, 2)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      "23514")
    [ ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, CONSTRAINT c CHECK (b > a))", "INSERT INTO t VALUES (1, 2), (3, 4)"]
        "UPDATE t SET b = 3"
        "23514"
    , ResultProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, CONSTRAINT c CHECK (b > a))", "INSERT INTO t VALUES (1, 2)", "UPDATE t SET b = b + 1"]
        "SELECT a::text || ',' || b::text FROM t"
        "1,3"
    ]))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      CheckViolation)
    [ ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, CONSTRAINT c CHECK (b > a))", "INSERT INTO t VALUES (1, 2), (3, 4)"]
        "UPDATE t SET b = 3"
        CheckViolation
    , ResultProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, CONSTRAINT c CHECK (b > a))", "INSERT INTO t VALUES (1, 2)", "UPDATE t SET b = b + 1"]
        "SELECT a::text || ',' || b::text FROM t"
        (ValueText "1,3")
    ]))
axiomTest AxNumericResultScale = Probed
  "src/backend/utils/adt/numeric.c apply_typmod, add_var, sub_var, mul_var, mod_var, numeric_sign, numeric_ceil, numeric_floor, select_div_scale"
  (AllProbes (MkNonEmpty
    (LimitProbe []
      "SELECT 9999999999.99::numeric(12, 2)"
      "SELECT 10000000000::numeric(12, 2)"
      NumericValueOutOfRange)
    [ ErrorProbe [] "SELECT 'Infinity'::numeric(12, 2)" NumericValueOutOfRange
    , ResultProbe []
        "SELECT 1.005::numeric(12, 2)::text || ' ' || 250::numeric(5, -2)::text || ' ' || scale(250::numeric(5, -2))"
        (ValueText "1.01 300 0")
    , ResultProbe []
        ("SELECT scale(a + b) = 3 AND scale(a - b) = 3 AND scale(a * b) = 5 AND scale(-a) = 2 AND scale(abs(a)) = 2"
         ++ " AND scale(b % a) = 3 AND scale(ceil(a)) = 0 AND scale(floor(a)) = 0 AND scale(sign(a)) = 0"
         ++ " AND scale(c * c) = 0 AND (c * c)::text = '250000'"
         ++ " FROM (SELECT 99.99::numeric(4, 2) AS a, 2.125::numeric(12, 3) AS b, 500::numeric(5, -2) AS c) AS v")
        (ValueBool True)
    , ResultProbe []
        ("SELECT (a + a)::text = '199.98' AND (a + a)::numeric(5, 2) = a + a AND (a * a)::text = '9998.0001'"
         ++ " AND (a * a)::numeric(8, 4) = a * a AND floor(-a)::numeric(3, 0) = -100"
         ++ " FROM (SELECT 99.99::numeric(4, 2) AS a) AS v")
        (ValueBool True)
    , ResultProbe []
        ("SELECT scale(1.00::numeric(3, 2) / 3::numeric(1, 0)) = 20 AND scale(0.0001::numeric(5, 4) / 99999999::numeric(8, 0)) = 28"
         ++ " AND scale(0.1::numeric / '1e999'::numeric) = " ++ show pgNumericMaxDisplayScale)
        (ValueBool True)
    ]))
axiomTest AxLockTableShared = Probed
  "src/backend/storage/lmgr/lock.c NLOCKENTS, LockManagerShmemRequest, LockAcquireExtended; src/backend/access/heap/heapam.c heap_lock_tuple"
  (AllProbes (MkNonEmpty
    -- one transaction takes twice its max_locks_per_transaction in advisory locks: each granted, one entry each
    (ResultProbe
      [ "CREATE FUNCTION f() RETURNS bool LANGUAGE plpgsql AS $$ DECLARE n int8 := 2 * current_setting('max_locks_per_transaction')::int8; BEGIN PERFORM pg_advisory_xact_lock(g) FROM generate_series(1, n) AS g; RETURN (SELECT count(*) FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'advisory' AND granted) = n; END $$" ]
      "SELECT f()"
      (ValueBool True))
    -- ten thousand rows locked and half of them updated hold no entry of their own and no stronger relation lock
    [ ResultProbe
        [ "CREATE TABLE t (k int4 NOT NULL PRIMARY KEY, v int4 NOT NULL)"
        , "INSERT INTO t SELECT g, 0 FROM generate_series(1, 10000) AS g"
        , "CREATE FUNCTION f() RETURNS bool LANGUAGE plpgsql AS $$ BEGIN PERFORM k FROM t FOR UPDATE; UPDATE t SET v = 1 WHERE k <= 5000; RETURN NOT EXISTS (SELECT FROM pg_locks WHERE pid = pg_backend_pid() AND (locktype NOT IN ('relation', 'virtualxid', 'transactionid') OR mode NOT IN ('AccessShareLock', 'RowShareLock', 'RowExclusiveLock', 'ExclusiveLock') OR (locktype = 'relation' AND mode = 'ExclusiveLock'))); END $$"
        ]
        "SELECT f()"
        (ValueBool True)
    ]))
axiomTest AxForeignKey = Probed
  "src/backend/utils/adt/ri_triggers.c RI_FKey_check, ri_restrict (RI_FKey_noaction_del, RI_FKey_noaction_upd)"
  (AllProbes (MkNonEmpty
    (ErrorProbe
      [ "CREATE TABLE p (k int4 NOT NULL, c int4 NOT NULL, PRIMARY KEY (k), UNIQUE (k, c))"
      , "CREATE TABLE ch (k int4 NOT NULL PRIMARY KEY, c int4 NOT NULL, FOREIGN KEY (k, c) REFERENCES p (k, c))"
      , "INSERT INTO p VALUES (1, 1)" ]
      "INSERT INTO ch VALUES (1, 2)"
      ForeignKeyViolation)
    [ ErrorProbe
        [ "CREATE TABLE p (k int4 NOT NULL, c int4 NOT NULL, PRIMARY KEY (k), UNIQUE (k, c))"
        , "CREATE TABLE ch (k int4 NOT NULL PRIMARY KEY, c int4 NOT NULL, FOREIGN KEY (k, c) REFERENCES p (k, c))"
        , "INSERT INTO p VALUES (1, 1)", "INSERT INTO ch VALUES (1, 1)" ]
        "DELETE FROM p"
        ForeignKeyViolation
    , ErrorProbe
        [ "CREATE TABLE p (k int4 NOT NULL, c int4 NOT NULL, PRIMARY KEY (k), UNIQUE (k, c))"
        , "CREATE TABLE ch (k int4 NOT NULL PRIMARY KEY, c int4 NOT NULL, FOREIGN KEY (k, c) REFERENCES p (k, c))"
        , "INSERT INTO p VALUES (1, 1)", "INSERT INTO ch VALUES (1, 1)" ]
        "UPDATE p SET c = 2"
        ForeignKeyViolation
    ]))

------------------------------------------------------------------------------
-- Bundles of assumptions a check relies on together
------------------------------------------------------------------------------

||| What a btree key relies on: an entry of at most `pgBtreeMaxItemBytes` inserts (AxBtreeEntryLimit) and an index holds
||| at most `pgIndexMaxKeys` columns (AxIndexMaxKeys). Erased: it costs nothing at run time.
public export
record KeyLimits where
  constructor MkKeyLimits
  0 entry : Holds AxBtreeEntryLimit
  0 columns : Holds AxIndexMaxKeys

||| The key limits, from the entry's token.
export
0 keyLimits : (0 _ : Pg19Assumed) -> KeyLimits
keyLimits pg = MkKeyLimits (axiomHolds pg AxBtreeEntryLimit) (axiomHolds pg AxIndexMaxKeys)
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
