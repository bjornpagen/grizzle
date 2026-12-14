||| PostgreSQL 19.0's facts the engine relies on: its numeric limits, defined once here, and the table of its
||| assumptions, each named, cited, visible in the signature of every proof or rule that relies on it,
||| and held by an executable test on stock PostgreSQL 19.0 (`axiomTest`).
|||
||| An assumption is used as an erased `Holds a`. The only way to obtain one is `axiomHolds`, which needs the token
||| `assumePg19` yields in `IO`: the compiler's entry assumes PostgreSQL 19.0 once and passes the token, at quantity
||| 0, to whatever needs an axiom, so every reliance on PostgreSQL shows in a signature and costs nothing at run time.
module Grizzle.PgAxiom

import Data.List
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

||| The libraries a server preloads, by setting, in its order: each adds hooks whose frames sit on the stack below
||| whatever a statement calls, so a limit on stack depth holds only under the set it was measured with.
public export
record PreloadSet where
  constructor MkPreloadSet
  shared : List String
  session : List String

||| The gate's cluster's preloads (vendor/toolchain's testing cluster): what every stack-depth bound here is measured
||| under. A deployment preloading other libraries is a different measurement, not this one.
public export
gatePreloads : PreloadSet
gatePreloads = MkPreloadSet ["pg_stat_statements"] ["pg_plan_advice", "pg_overexplain"]

||| A bound PostgreSQL holds only relative to the preloads it was measured under (a stack-depth limit).
public export
record MeasuredBound where
  constructor MkMeasuredBound
  bound : Integer
  measuredUnder : PreloadSet

||| The most consuming copies along one path of a compiled regular expression (Grizzle.Regex.Are's AreCost depth) at
||| max_stack_depth = 100kB, the setting's floor, in a write: regc_nfa.c's traversals recurse along a path and stop at
||| STACK_TOO_DEEP (src/include/regex/regguts.h), failing with 2201B. Measured on PostgreSQL 19.0 on the gate's cluster
||| (shared_preload_libraries pg_stat_statements, session_preload_libraries pg_plan_advice and pg_overexplain: each hook
||| a library adds is a frame on the stack), a PL/pgSQL function inserting into a domain whose CHECK compiles the
||| pattern, called over the simple protocol in the session that set the setting (the lower of the two protocols: the
||| extended one, a write's, compiles 1852): ^x{1847}$ compiles, ^x{1848}$ fails (research evidence
||| N-TEMPORAL/axiom: edgescan2.log; a server preloading nothing compiles 1868). A server that preloads more hooks may
||| stand lower: the bound carries the preloads it holds under, and AxAreCompileLimits checks the gate still preloads
||| exactly them before it re-measures the edge there.
public export
pgAreMaxDepth : MeasuredBound
pgAreMaxDepth = MkMeasuredBound 1847 gatePreloads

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
||| ^(?:a?){N}$ and ^(?:a*){N}$ to 300 (research evidence N-TEMPORAL/axiom/cost.txt, ctx.sh). Evidence, not a gate:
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

||| The most dimensions a `vector` holds (pgvector's VECTOR_MAX_DIM).
public export
pgVectorMaxDimensions : Bits32
pgVectorMaxDimensions = 16000

||| The largest precision of `numeric(p, s)` (NUMERIC_MAX_PRECISION).
public export
pgNumericMaxPrecision : Bits32
pgNumericMaxPrecision = 1000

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
  ||| At max_stack_depth = 100kB a write compiles a regular expression whose longest path holds pgAreMaxDepth consuming
  ||| copies, and one more fails with 2201B; a chain of copies matching the empty string fails with 2201B past the
  ||| measured edges (374 of (?:a?), 311 of (?:a*)), each on the gate's cluster and its preloaded libraries.
  AxAreCompileLimits : PgAxiomId

||| Each assumption's position in `allPgAxioms`.
public export
pgAxiomIndex : PgAxiomId -> Bits32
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
pgAxiomIndex AxAreCompileLimits = 34

||| Every assumption, in index order.
public export
allPgAxioms : List PgAxiomId
allPgAxioms =
  [ AxBtreeEntryLimit, AxBtreeLeadingPrefix, AxIndexMaxKeys, AxNameDataLen, AxStmtLimits
  , AxTypeLimits, AxForceGenericPlanAdvice, AxAdviceTargets, AxLocksHeldToCommit, AxEarlierWritesVisible
  , AxAreEngineLimits, AxIsNormalizedUAX15, AxRecursiveUnionSet, AxCaseEvalOrder, AxCUtf8Order
  , AxBuiltinNullity, AxSqlStateMapping, AxSecurityDefinerSettings, AxRcSingleStmtSnapshot, AxEpqRecheckQuals
  , AxLockStatementOrder, AxFkImplicitLockMode, AxRlsSemantics, AxLeakproofCatalog, AxCompositeArrayText
  , AxRoleSettingsSurviveReset, AxPolicyBarrierOrder, AxDdlLockTable, AxSha256CollisionResistant
  , AxUniqueKey, AxExclusionArbitration, AxCanonicalLockBytes, AxPartialIndexPredicate
  , AxCheckPerRow, AxAreCompileLimits
  ]

export
Eq PgAxiomId where
  a == b = pgAxiomIndex a == pgAxiomIndex b

export
Ord PgAxiomId where
  compare a b = compare (pgAxiomIndex a) (pgAxiomIndex b)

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
allPgAxiomsAtIndex AxAreCompileLimits = Refl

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
axiomStatement AxAreCompileLimits = Behaviour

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

------------------------------------------------------------------------------
-- The tests: each assumption's citation and its executable probe on stock PostgreSQL 19.0
------------------------------------------------------------------------------

||| The two sessions of a probe.
public export
data ProbeSession = First | Second

||| What a statement does when it runs: completes (a command), returns one row whose one column prints as a text, or
||| fails with a SQLSTATE.
public export
data Immediate : Type where
  Completes : Immediate
  Returns : String -> Immediate
  FailsWith : String -> Immediate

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
  LimitProbe : (setup : List String) -> (atLimit : String) -> (pastLimit : String) -> (sqlstate : String) -> AxiomProbe
  ||| After `setup`, `sql` returns rows, the first column of the first of which prints as `expected` (an EXPLAIN's
  ||| first row is its top plan node).
  ResultProbe : (setup : List String) -> (sql : String) -> (expected : String) -> AxiomProbe
  ||| After `setup`, `sql` fails with `sqlstate`.
  ErrorProbe : (setup : List String) -> (sql : String) -> (sqlstate : String) -> AxiomProbe
  ||| After `setup`, two sessions run the statements in order, each with its outcome.
  SessionsProbe : (setup : List String) -> (statements : NonEmpty ProbeStatement) -> AxiomProbe
  ||| Every probe holds, each on its own fresh database.
  AllProbes : NonEmpty AxiomProbe -> AxiomProbe

||| An assumption's test: its citation, and its probe or the ground it stands on without one.
public export
data AxiomSpec : Type where
  Probed : (citation : String) -> AxiomProbe -> AxiomSpec
  ||| The one assumption PostgreSQL cannot test: SHA-256's collision resistance.
  Cryptographic : (citation : String) -> AxiomSpec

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

||| Each assumption's test.
export
axiomTest : PgAxiomId -> AxiomSpec
axiomTest AxBtreeEntryLimit = Probed
  "src/include/access/nbtree.h BTMaxItemSize; src/backend/access/nbtree/nbtutils.c _bt_check_third_page"
  (LimitProbe ["CREATE TABLE t (k bytea NOT NULL)", "CREATE INDEX ON t (k)"]
    ("INSERT INTO t VALUES (" ++ incompressible btreeKeyBytes ++ ")")
    ("INSERT INTO t VALUES (" ++ incompressible (btreeKeyBytes + 1) ++ ")")
    "54000")
axiomTest AxBtreeLeadingPrefix = Probed
  "src/backend/access/nbtree/nbtsearch.c _bt_first; src/backend/optimizer/path/indxpath.c"
  (ResultProbe
    [ "CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, c int4 NOT NULL)"
    , "CREATE INDEX t_abc ON t (a, b, c)"
    , "SET enable_seqscan = off"
    , "SET enable_bitmapscan = off"
    ]
    "EXPLAIN (COSTS OFF) SELECT c FROM t WHERE a = 1 AND b > 2"
    "Index Only Scan using t_abc on t")
axiomTest AxIndexMaxKeys = Probed
  "src/include/pg_config_manual.h INDEX_MAX_KEYS; src/backend/commands/indexcmds.c"
  (LimitProbe ["CREATE TABLE t (c int4 NOT NULL)"]
    ("CREATE INDEX ON t (" ++ copies "c" pgIndexMaxKeys ++ ")")
    ("CREATE INDEX ON t (" ++ copies "c" (pgIndexMaxKeys + 1) ++ ")")
    "54011")
axiomTest AxNameDataLen = Probed
  "src/include/pg_config_manual.h NAMEDATALEN; src/backend/parser/scansup.c truncate_identifier"
  (ResultProbe
    ["CREATE TABLE " ++ repeated "a" (pgMaxIdentifierBytes + 1) ++ " (k int4 NOT NULL)"]
    ("SELECT octet_length(relname) = " ++ show pgMaxIdentifierBytes ++ " AND octet_length(repeat('a', " ++ show pgNameDataLen
      ++ ")::name) = " ++ show pgMaxIdentifierBytes ++ " FROM pg_class WHERE relname LIKE 'aaaa%'")
    "t")
axiomTest AxStmtLimits = Probed
  "src/include/access/htup_details.h MaxHeapAttributeNumber, MaxTupleAttributeNumber; src/include/pg_config_manual.h FUNC_MAX_ARGS"
  (AllProbes (MkNonEmpty
    (LimitProbe []
      (built "CREATE TABLE t (" "'c' || i || ' int4'" ")" pgMaxTableColumns)
      (built "CREATE TABLE u (" "'c' || i || ' int4'" ")" (pgMaxTableColumns + 1))
      "54011")
    [ LimitProbe []
        ("SELECT " ++ copies "1" pgMaxTupleColumns)
        ("SELECT " ++ copies "1" (pgMaxTupleColumns + 1))
        "54011"
    , LimitProbe []
        (built "CREATE FUNCTION f (" "'int4'" ") RETURNS int4 LANGUAGE sql AS ''SELECT 1''" pgMaxFunctionArgs)
        (built "CREATE FUNCTION g (" "'int4'" ") RETURNS int4 LANGUAGE sql AS ''SELECT 1''" (pgMaxFunctionArgs + 1))
        "54023"
    ]))
axiomTest AxTypeLimits = Probed
  "src/backend/utils/adt/numeric.c NUMERIC_MAX_PRECISION; pgvector src/vector.h VECTOR_MAX_DIM"
  (AllProbes (MkNonEmpty
    (LimitProbe []
      ("SELECT 1::numeric(" ++ show pgNumericMaxPrecision ++ ", 0)")
      ("SELECT 1::numeric(" ++ show (pgNumericMaxPrecision + 1) ++ ", 0)")
      "22023")
    [ LimitProbe ["CREATE EXTENSION vector"]
        ("CREATE TABLE t (v vector(" ++ show pgVectorMaxDimensions ++ ") NOT NULL)")
        ("CREATE TABLE u (v vector(" ++ show (pgVectorMaxDimensions + 1) ++ ") NOT NULL)")
        "22023"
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
    "1")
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
    "Seq Scan on t")
axiomTest AxLocksHeldToCommit = Probed
  "src/backend/utils/adt/lockfuncs.c pg_advisory_xact_lock; src/backend/storage/lmgr/lock.c; src/backend/access/heap/heapam.c heap_lock_tuple"
  (SessionsProbe ["CREATE TABLE t (k int4 NOT NULL PRIMARY KEY)", "INSERT INTO t VALUES (1)"] (MkNonEmpty
    (stmt First "BEGIN" (Now Completes))
    [ stmt First "SELECT pg_advisory_xact_lock_shared(7)" (Now Completes)
    , stmt Second "BEGIN" (Now Completes)
    , stmt Second "SELECT pg_try_advisory_xact_lock_shared(7)" (Now (Returns "t"))
    , stmt Second "SELECT pg_try_advisory_xact_lock(7)" (Now (Returns "f"))
    , stmt First "SELECT pg_advisory_xact_lock(42)" (Now Completes)
    , stmt First "SELECT k FROM t WHERE k = 1 FOR UPDATE" (Now (Returns "1"))
    , stmt Second "SELECT k FROM t WHERE k = 1 FOR UPDATE" (BlocksThen (Returns "1"))
    , stmt First "COMMIT" (Now Completes)
    , stmt Second "SELECT pg_try_advisory_xact_lock(42)" (Now (Returns "t"))
    , stmt Second "COMMIT" (Now Completes)
    ]))
axiomTest AxEarlierWritesVisible = Probed
  "src/backend/access/transam/xact.c CommandCounterIncrement; src/pl/plpgsql/src/pl_exec.c exec_stmts"
  (ResultProbe
    [ "CREATE TABLE t (x int4 NOT NULL)"
    , "CREATE FUNCTION w() RETURNS int8 LANGUAGE plpgsql AS $$ DECLARE n int8; BEGIN INSERT INTO t VALUES (1); SELECT count(*) INTO n FROM t; RETURN n; END $$"
    ]
    "SELECT w()"
    "1")
axiomTest AxAreEngineLimits = Probed
  "src/backend/regex/regcomp.c DUPMAX"
  (LimitProbe []
    ("SELECT 'a' ~ '^a{1," ++ show pgRegexMaxRepeat ++ "}$'")
    ("SELECT 'a' ~ '^a{1," ++ show (pgRegexMaxRepeat + 1) ++ "}$'")
    "2201B")
axiomTest AxIsNormalizedUAX15 = Probed
  "src/common/unicode_norm.c unicode_is_normalized; src/include/common/unicode_version.h"
  (ResultProbe []
    ("SELECT unicode_version() = '17.0' AND is_normalized(U&'\\00E9', 'NFC') AND NOT is_normalized(U&'e\\0301', 'NFC')"
      ++ " AND is_normalized(U&'\\AC00', 'NFC') AND NOT is_normalized(U&'\\1100\\1161', 'NFC')"
      ++ " AND is_normalized(U&'x\\0323\\0301', 'NFC') AND NOT is_normalized(U&'x\\0301\\0323', 'NFC')"
      ++ " AND NOT is_normalized(U&'\\212B', 'NFC')")
    "t")
axiomTest AxRecursiveUnionSet = Probed
  "src/backend/executor/nodeRecursiveunion.c"
  (ResultProbe []
    "WITH RECURSIVE r (n) AS (SELECT 1 UNION SELECT n % 3 + 1 FROM r) SELECT count(*) FROM r"
    "3")
axiomTest AxCaseEvalOrder = Probed
  "src/backend/executor/execExpr.c ExecInitExprRec T_CaseExpr; documentation 9.18.1"
  (ResultProbe
    ["CREATE TABLE t (x int4 NOT NULL)", "INSERT INTO t VALUES (0)"]
    "SELECT CASE WHEN x = 0 THEN 1 WHEN 1 / x = 1 THEN 2 WHEN x >= 0 THEN 3 ELSE 1 / x END FROM t"
    "1")
axiomTest AxCUtf8Order = Probed
  "src/backend/utils/adt/pg_locale_builtin.c (the builtin C.UTF-8 collation compares by code point)"
  (ResultProbe []
    "SELECT 'B' COLLATE pg_c_utf8 < 'a' COLLATE pg_c_utf8 AND 'z' COLLATE pg_c_utf8 < U&'\\00E9' COLLATE pg_c_utf8 AND U&'\\FFFD' COLLATE pg_c_utf8 < U&'\\+01F600' COLLATE pg_c_utf8"
    "t")
axiomTest AxBuiltinNullity = Probed
  "src/include/catalog/pg_proc.dat (proisstrict; the three array concatenations, not strict, yield an array from arrays)"
  (ResultProbe []
    "SELECT bool_and(p.proisstrict) AND (ARRAY[1] || ARRAY[2]) IS NOT NULL AND (ARRAY[1] || 2) IS NOT NULL AND (1 || ARRAY[2]) IS NOT NULL FROM pg_operator AS o JOIN pg_proc AS p ON p.oid = o.oprcode WHERE o.oprname IN ('+', '-', '*', '/', '%', '=', '<>', '<', '<=', '>', '>=', '||') AND o.oprnamespace = 'pg_catalog'::regnamespace AND p.proname NOT IN ('array_append', 'array_prepend', 'array_cat')"
    "t")
axiomTest AxSqlStateMapping = Probed
  "src/pl/plpgsql/src/pl_exec.c exec_stmt_raise; src/backend/utils/errcodes.txt"
  (ErrorProbe [] "DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = 'GZ001', MESSAGE = 'probe'; END $$" "GZ001")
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
    "5pg_catalog, pg_temppublic")
axiomTest AxRcSingleStmtSnapshot = Probed
  "src/backend/tcop/pquery.c; documentation 13.2.1 (READ COMMITTED)"
  (SessionsProbe
    ["CREATE TABLE t (x int4 NOT NULL)", "INSERT INTO t VALUES (1)"] (MkNonEmpty
    (stmt First "BEGIN READ WRITE" (Now Completes))
    [ stmt First "SELECT count(*) FROM t" (Now (Returns "1"))
    , stmt Second "BEGIN" (Now Completes)
    , stmt Second "INSERT INTO t VALUES (2)" (Now Completes)
    , stmt First "SELECT count(*) FROM t" (Now (Returns "1"))
    , stmt Second "COMMIT" (Now Completes)
    , stmt First "SELECT count(*) FROM t" (Now (Returns "2"))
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
    , stmt Second "SELECT v FROM t WHERE k = 1" (Now (Returns "1"))
    , stmt First "BEGIN" (Now Completes)
    , stmt First "UPDATE t SET v = 5 WHERE k = 2" (Now Completes)
    , stmt Second "UPDATE t SET v = v + 10 WHERE k = 2 AND v >= 1" (BlocksThen Completes)
    , stmt First "COMMIT" (Now Completes)
    , stmt Second "SELECT v FROM t WHERE k = 2" (Now (Returns "15"))
    ]))
axiomTest AxLockStatementOrder = Probed
  "src/backend/executor/nodeAgg.c (an aggregate's input is read row by row, in the order its subquery yields)"
  (SessionsProbe [] (MkNonEmpty
    (stmt First "BEGIN" (Now Completes))
    [ stmt First "SELECT pg_advisory_xact_lock(2)" (Now Completes)
    , stmt Second "BEGIN" (Now Completes)
    , stmt Second "WITH ordered AS MATERIALIZED (SELECT k FROM unnest(ARRAY[2, 1]::int8[]) AS a (k) ORDER BY k) SELECT count(pg_advisory_xact_lock(k)) FROM ordered" (BlocksThen (Returns "2"))
    , stmt First "SELECT pg_try_advisory_xact_lock(1)" (Now (Returns "f"))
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
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR NO KEY UPDATE NOWAIT" (Now (Returns "1"))
    , stmt Second "SELECT k FROM p WHERE k = 1 FOR UPDATE NOWAIT" (Now (FailsWith "55P03"))
    , stmt First "COMMIT" (Now Completes)
    ]))
axiomTest AxRlsSemantics = Probed
  "src/backend/rewrite/rowsecurity.c; documentation 5.9 (Row Security Policies)"
  (AllProbes (MkNonEmpty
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
    "t")
axiomTest AxCompositeArrayText = Probed
  "src/backend/utils/adt/rowtypes.c record_out; src/backend/utils/adt/arrayfuncs.c array_out"
  (ResultProbe []
    "SELECT ROW(1, 'a b', '', 'q\"r', 's\\t', 'u,v')::text || ARRAY['x', 'y z', '\"', '', 'NULL', 'w\\v']::text"
    "(1,\"a b\",\"\",\"q\"\"r\",\"s\\\\t\",\"u,v\"){x,\"y z\",\"\\\"\",\"\",\"NULL\",\"w\\\\v\"}")
axiomTest AxRoleSettingsSurviveReset = Probed
  "src/backend/utils/misc/guc.c ResetAllOptions (a reset returns each setting to the role's own value)"
  (ResultProbe
    [ "CREATE ROLE probe_login LOGIN"
    , "ALTER ROLE probe_login SET statement_timeout = '7s'"
    ]
    "SELECT setconfig::text FROM pg_db_role_setting WHERE setrole = 'probe_login'::regrole"
    "{statement_timeout=7s}")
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
    "1")
axiomTest AxDdlLockTable = Probed
  "src/backend/commands/tablecmds.c ATRewriteTables and the lock mode of each subcommand (each row of Grizzle.Ddl's table)"
  (ResultProbe
    [ "CREATE TABLE t (k int4 NOT NULL)"
    , "CREATE TEMP TABLE before AS SELECT relfilenode FROM pg_class WHERE oid = 't'::regclass"
    , "ALTER TABLE t ADD COLUMN v int4 NOT NULL DEFAULT 0"
    ]
    "SELECT relfilenode = (SELECT relfilenode FROM before) FROM pg_class WHERE oid = 't'::regclass"
    "t")
axiomTest AxSha256CollisionResistant = Cryptographic "FIPS 180-4; NIST SP 800-107 Rev. 1 (128-bit collision resistance)"
axiomTest AxUniqueKey = Probed
  "src/backend/access/nbtree/nbtinsert.c _bt_check_unique; src/backend/executor/execIndexing.c ExecInsertIndexTuples"
  (AllProbes (MkNonEmpty
    (ErrorProbe
      ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, PRIMARY KEY (a, b))", "INSERT INTO t VALUES (1, 1), (1, 2)"]
      "INSERT INTO t VALUES (1, 1)"
      "23505")
    [ ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, UNIQUE (a, b))"]
        "INSERT INTO t VALUES (1, 1), (1, 1)"
        "23505"
    , ErrorProbe
        ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, UNIQUE (a, b))", "INSERT INTO t VALUES (1, 1), (1, 2)"]
        "UPDATE t SET b = 1"
        "23505"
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
    , stmt Second "INSERT INTO t VALUES (1, '[3,8)')" (BlocksThen (FailsWith "23P01"))
    , stmt First "COMMIT" (Now Completes)
    , stmt Second "ROLLBACK" (Now Completes)
    ]))
axiomTest AxCanonicalLockBytes = Probed
  "src/backend/utils/adt/numeric.c trim_scale; src/backend/utils/adt/float.c float8pl"
  (ResultProbe []
    "SELECT trim_scale(1.50::numeric)::text = trim_scale(1.5::numeric)::text AND float8send('-0'::float8 + 0.0::float8) = float8send(0.0::float8)"
    "t")
axiomTest AxPartialIndexPredicate = Probed
  "src/backend/access/nbtree/nbtinsert.c; src/backend/executor/execIndexing.c ExecInsertIndexTuples (index predicate)"
  (AllProbes (MkNonEmpty
    (ResultProbe
      [ "CREATE TABLE t (a int4 NOT NULL, live bool NOT NULL)", "CREATE UNIQUE INDEX t_live ON t (a) WHERE live"
      , "INSERT INTO t VALUES (1, false), (1, false), (1, true)"
      ]
      "SELECT count(*) FROM t"
      "3")
    [ ErrorProbe
        [ "CREATE TABLE t (a int4 NOT NULL, live bool NOT NULL)", "CREATE UNIQUE INDEX t_live ON t (a) WHERE live"
        , "INSERT INTO t VALUES (1, true)"
        ]
        "INSERT INTO t VALUES (1, true)"
        "23505"
    ]))
axiomTest AxAreCompileLimits = Probed
  "src/include/regex/regguts.h STACK_TOO_DEEP; src/backend/regex/regc_nfa.c (recursive traversals, fixempties)"
  (AllProbes (MkNonEmpty
    (ResultProbe []
      ("SELECT current_setting('shared_preload_libraries') = '" ++ preloadText gatePreloads.shared
        ++ "' AND current_setting('session_preload_libraries') = '" ++ preloadText gatePreloads.session ++ "'")
      "t")
    [ areEdge "(?:\\u0078{255}){7}\\u0078{62}" "(?:\\u0078{255}){7}\\u0078{63}"
    , areEdge "(?:(?:\\u0061?){255})(?:\\u0061?){119}" "(?:(?:\\u0061?){255})(?:\\u0061?){120}"
    , areEdge "(?:(?:\\u0061*){255})(?:\\u0061*){56}" "(?:(?:\\u0061*){255})(?:\\u0061*){57}"
    ]))
  where
    -- A preload setting's text as PostgreSQL shows it: the libraries joined by ", ".
    preloadText : List String -> String
    preloadText [] = ""
    preloadText [x] = x
    preloadText (x :: xs) = x ++ ", " ++ preloadText xs

    -- A write at the stack setting's floor through a domain whose CHECK compiles `^at$`, then `^past$`.
    areEdge : String -> String -> AxiomProbe
    areEdge at past =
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
        "2201B"
axiomTest AxCheckPerRow = Probed
  "src/backend/executor/execMain.c ExecConstraints, ExecRelCheck (ExecCheck: a NULL result passes)"
  (AllProbes (MkNonEmpty
    (ErrorProbe
      ["CREATE TABLE t (a int4 NOT NULL, b int4 NOT NULL, CONSTRAINT c CHECK (b > a))"]
      "INSERT INTO t VALUES (1, 2), (2, 2)"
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
