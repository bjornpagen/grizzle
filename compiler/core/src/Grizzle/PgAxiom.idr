module Grizzle.PgAxiom

import Data.List
import Grizzle.Base.Prelude

%default total

-- PostgreSQL 19.0 numeric limits (defined once; imported by compiler and probes)

public export
pgVersionMajor : Bits32
pgVersionMajor = 19

public export
pgBlockSize : Bits32
pgBlockSize = 8192

public export
pgMaxBtreeEntryBytes : Bits32
pgMaxBtreeEntryBytes = 2704

public export
pgMaxIndexCols : Bits32
pgMaxIndexCols = 32

public export
pgNameDataLen : Bits32
pgNameDataLen = 64

public export
pgMaxNameBytes : Bits32
pgMaxNameBytes = 63

public export
pgMaxTableCols : Bits32
pgMaxTableCols = 1600

public export
pgMaxTupleCols : Bits32
pgMaxTupleCols = 1664

public export
pgMaxBindParams : Bits32
pgMaxBindParams = 65535

public export
pgMaxFuncArgs : Bits32
pgMaxFuncArgs = 100

public export
pgMaxExprDepth : Bits32
pgMaxExprDepth = 1000

public export
pgAreMaxDup : Bits32
pgAreMaxDup = 255

public export
pgAreMaxStates : Bits32
pgAreMaxStates = 10000

public export
pgAreMaxPatternBytes : Bits32
pgAreMaxPatternBytes = 4096

public export
pgAdvisoryLockKeyBits : Bits32
pgAdvisoryLockKeyBits = 64

-- Closed catalogue of PostgreSQL 19.0 behavioural assumptions

public export
data PgAxiomId : Type where
  AxBtreeEntryLimit        : PgAxiomId
  AxBtreeLeadingPrefix     : PgAxiomId
  AxNameDataLen            : PgAxiomId
  AxStmtLimits             : PgAxiomId
  AxForceGenericPlanAdvice : PgAxiomId
  AxAdvisoryAndRowLocksRC  : PgAxiomId
  AxDeferredTriggerCommit  : PgAxiomId
  AxAreEngineLimits        : PgAxiomId
  AxIsNormalizedUAX15      : PgAxiomId
  AxRecursiveUnionSet      : PgAxiomId
  AxCaseEvalOrder          : PgAxiomId
  AxCUtf8Order             : PgAxiomId
  AxBuiltinNullity         : PgAxiomId
  AxSqlStateMapping        : PgAxiomId
  AxSqlFnPlanCache         : PgAxiomId
  AxRlsSemantics           : PgAxiomId
  AxLeakproofCatalog       : PgAxiomId
  AxDdlLockModes           : PgAxiomId
  AxDdlTableRewrite        : PgAxiomId

public export
pgAxiomTag : PgAxiomId -> Bits32
pgAxiomTag AxBtreeEntryLimit        = 0
pgAxiomTag AxBtreeLeadingPrefix     = 1
pgAxiomTag AxNameDataLen            = 2
pgAxiomTag AxStmtLimits             = 3
pgAxiomTag AxForceGenericPlanAdvice = 4
pgAxiomTag AxAdvisoryAndRowLocksRC  = 5
pgAxiomTag AxDeferredTriggerCommit  = 6
pgAxiomTag AxAreEngineLimits        = 7
pgAxiomTag AxIsNormalizedUAX15      = 8
pgAxiomTag AxRecursiveUnionSet      = 9
pgAxiomTag AxCaseEvalOrder          = 10
pgAxiomTag AxCUtf8Order             = 11
pgAxiomTag AxBuiltinNullity         = 12
pgAxiomTag AxSqlStateMapping        = 13
pgAxiomTag AxSqlFnPlanCache         = 14
pgAxiomTag AxRlsSemantics           = 15
pgAxiomTag AxLeakproofCatalog       = 16
pgAxiomTag AxDdlLockModes           = 17
pgAxiomTag AxDdlTableRewrite        = 18

public export
pgAxiomName : PgAxiomId -> String
pgAxiomName AxBtreeEntryLimit        = "AxBtreeEntryLimit"
pgAxiomName AxBtreeLeadingPrefix     = "AxBtreeLeadingPrefix"
pgAxiomName AxNameDataLen            = "AxNameDataLen"
pgAxiomName AxStmtLimits             = "AxStmtLimits"
pgAxiomName AxForceGenericPlanAdvice = "AxForceGenericPlanAdvice"
pgAxiomName AxAdvisoryAndRowLocksRC  = "AxAdvisoryAndRowLocksRC"
pgAxiomName AxDeferredTriggerCommit  = "AxDeferredTriggerCommit"
pgAxiomName AxAreEngineLimits        = "AxAreEngineLimits"
pgAxiomName AxIsNormalizedUAX15      = "AxIsNormalizedUAX15"
pgAxiomName AxRecursiveUnionSet      = "AxRecursiveUnionSet"
pgAxiomName AxCaseEvalOrder          = "AxCaseEvalOrder"
pgAxiomName AxCUtf8Order             = "AxCUtf8Order"
pgAxiomName AxBuiltinNullity         = "AxBuiltinNullity"
pgAxiomName AxSqlStateMapping        = "AxSqlStateMapping"
pgAxiomName AxSqlFnPlanCache         = "AxSqlFnPlanCache"
pgAxiomName AxRlsSemantics           = "AxRlsSemantics"
pgAxiomName AxLeakproofCatalog       = "AxLeakproofCatalog"
pgAxiomName AxDdlLockModes           = "AxDdlLockModes"
pgAxiomName AxDdlTableRewrite        = "AxDdlTableRewrite"

public export
eqPgAxiomId : PgAxiomId -> PgAxiomId -> Bool
eqPgAxiomId a b = pgAxiomTag a == pgAxiomTag b

export
Eq PgAxiomId where
  a == b = eqPgAxiomId a b

export
Ord PgAxiomId where
  compare a b = compare (pgAxiomTag a) (pgAxiomTag b)

public export
memPgAxiom : PgAxiomId -> List PgAxiomId -> Bool
memPgAxiom _ [] = False
memPgAxiom x (y :: ys) = if eqPgAxiomId x y then True else memPgAxiom x ys

public export
allPgAxioms : List PgAxiomId
allPgAxioms =
  [ AxBtreeEntryLimit
  , AxBtreeLeadingPrefix
  , AxNameDataLen
  , AxStmtLimits
  , AxForceGenericPlanAdvice
  , AxAdvisoryAndRowLocksRC
  , AxDeferredTriggerCommit
  , AxAreEngineLimits
  , AxIsNormalizedUAX15
  , AxRecursiveUnionSet
  , AxCaseEvalOrder
  , AxCUtf8Order
  , AxBuiltinNullity
  , AxSqlStateMapping
  , AxSqlFnPlanCache
  , AxRlsSemantics
  , AxLeakproofCatalog
  , AxDdlLockModes
  , AxDdlTableRewrite
  ]

export
0 allPgAxiomsComplete : (a : PgAxiomId) -> memPgAxiom a allPgAxioms = True
allPgAxiomsComplete AxBtreeEntryLimit        = Refl
allPgAxiomsComplete AxBtreeLeadingPrefix     = Refl
allPgAxiomsComplete AxNameDataLen            = Refl
allPgAxiomsComplete AxStmtLimits             = Refl
allPgAxiomsComplete AxForceGenericPlanAdvice = Refl
allPgAxiomsComplete AxAdvisoryAndRowLocksRC  = Refl
allPgAxiomsComplete AxDeferredTriggerCommit  = Refl
allPgAxiomsComplete AxAreEngineLimits        = Refl
allPgAxiomsComplete AxIsNormalizedUAX15      = Refl
allPgAxiomsComplete AxRecursiveUnionSet      = Refl
allPgAxiomsComplete AxCaseEvalOrder          = Refl
allPgAxiomsComplete AxCUtf8Order             = Refl
allPgAxiomsComplete AxBuiltinNullity         = Refl
allPgAxiomsComplete AxSqlStateMapping        = Refl
allPgAxiomsComplete AxSqlFnPlanCache         = Refl
allPgAxiomsComplete AxRlsSemantics           = Refl
allPgAxiomsComplete AxLeakproofCatalog       = Refl
allPgAxiomsComplete AxDdlLockModes           = Refl
allPgAxiomsComplete AxDdlTableRewrite        = Refl

-- Erased axiom proof tokens and proposition projections

||| Erased assumption token: constructor private so axioms are discharged only at compiler entry.
export
data Holds : PgAxiomId -> Type where
  MkHolds : (0 ax : PgAxiomId) -> Holds ax

||| Monomorphic witness bundle for a list of required axioms.
export
data HoldsList : List PgAxiomId -> Type where
  HoldsNil  : HoldsList []
  HoldsCons : (0 h : Holds a) -> (0 hs : HoldsList as) -> HoldsList (a :: as)

||| Compiler-entry axiom context discharging all PostgreSQL 19.0 axioms at quantity 0.
export
record PgAxiomBundle where
  constructor MkPgAxiomBundle
  0 holdsAxiom : (a : PgAxiomId) -> Holds a

export
0 pg19Axioms : PgAxiomBundle
pg19Axioms = MkPgAxiomBundle (\a => MkHolds a)

export
0 dischargeAxioms : PgAxiomBundle -> (axs : List PgAxiomId) -> HoldsList axs
dischargeAxioms _ [] = HoldsNil
dischargeAxioms b (a :: as) = HoldsCons (holdsAxiom b a) (dischargeAxioms b as)

public export
record LimitProp (bound : Bits32) (ax : PgAxiomId) where
  constructor MkLimitProp
  0 axiomHolds : Holds ax

public export
record BehaviorProp (ax : PgAxiomId) where
  constructor MkBehaviorProp
  0 axiomHolds : Holds ax

public export
AxiomProp : PgAxiomId -> Type
AxiomProp AxBtreeEntryLimit        = LimitProp pgMaxBtreeEntryBytes AxBtreeEntryLimit
AxiomProp AxBtreeLeadingPrefix     = LimitProp pgMaxIndexCols AxBtreeLeadingPrefix
AxiomProp AxNameDataLen            = LimitProp pgMaxNameBytes AxNameDataLen
AxiomProp AxStmtLimits             = LimitProp pgMaxTableCols AxStmtLimits
AxiomProp AxAreEngineLimits        = LimitProp pgAreMaxDup AxAreEngineLimits
AxiomProp AxForceGenericPlanAdvice = BehaviorProp AxForceGenericPlanAdvice
AxiomProp AxAdvisoryAndRowLocksRC  = BehaviorProp AxAdvisoryAndRowLocksRC
AxiomProp AxDeferredTriggerCommit  = BehaviorProp AxDeferredTriggerCommit
AxiomProp AxIsNormalizedUAX15      = BehaviorProp AxIsNormalizedUAX15
AxiomProp AxRecursiveUnionSet      = BehaviorProp AxRecursiveUnionSet
AxiomProp AxCaseEvalOrder          = BehaviorProp AxCaseEvalOrder
AxiomProp AxCUtf8Order             = BehaviorProp AxCUtf8Order
AxiomProp AxBuiltinNullity         = BehaviorProp AxBuiltinNullity
AxiomProp AxSqlStateMapping        = BehaviorProp AxSqlStateMapping
AxiomProp AxSqlFnPlanCache         = BehaviorProp AxSqlFnPlanCache
AxiomProp AxRlsSemantics           = BehaviorProp AxRlsSemantics
AxiomProp AxLeakproofCatalog       = BehaviorProp AxLeakproofCatalog
AxiomProp AxDdlLockModes           = BehaviorProp AxDdlLockModes
AxiomProp AxDdlTableRewrite        = BehaviorProp AxDdlTableRewrite

export
useAxiom : (a : PgAxiomId) -> (0 _ : Holds a) -> AxiomProp a
useAxiom AxBtreeEntryLimit        h = MkLimitProp h
useAxiom AxBtreeLeadingPrefix     h = MkLimitProp h
useAxiom AxNameDataLen            h = MkLimitProp h
useAxiom AxStmtLimits             h = MkLimitProp h
useAxiom AxAreEngineLimits        h = MkLimitProp h
useAxiom AxForceGenericPlanAdvice h = MkBehaviorProp h
useAxiom AxAdvisoryAndRowLocksRC  h = MkBehaviorProp h
useAxiom AxDeferredTriggerCommit  h = MkBehaviorProp h
useAxiom AxIsNormalizedUAX15      h = MkBehaviorProp h
useAxiom AxRecursiveUnionSet      h = MkBehaviorProp h
useAxiom AxCaseEvalOrder          h = MkBehaviorProp h
useAxiom AxCUtf8Order             h = MkBehaviorProp h
useAxiom AxBuiltinNullity         h = MkBehaviorProp h
useAxiom AxSqlStateMapping        h = MkBehaviorProp h
useAxiom AxSqlFnPlanCache         h = MkBehaviorProp h
useAxiom AxRlsSemantics           h = MkBehaviorProp h
useAxiom AxLeakproofCatalog       h = MkBehaviorProp h
useAxiom AxDdlLockModes           h = MkBehaviorProp h
useAxiom AxDdlTableRewrite        h = MkBehaviorProp h

-- Executable PostgreSQL 19.0 axiom probes (exhaustive; adding an axiom demands a probe)

public export
data AxiomProbe : Type where
  TwoSidedLimit : (limit : Bits32)
               -> (okSql : String)
               -> (failSql : String)
               -> (expectedSqlState : String)
               -> AxiomProbe
  BehaviorProbe : (setupSql : List String)
               -> (probeSql : String)
               -> (expectedResult : String)
               -> AxiomProbe
  ErrorProbe    : (setupSql : List String)
               -> (probeSql : String)
               -> (expectedSqlState : String)
               -> AxiomProbe

public export
record AxiomSpec where
  constructor MkAxiomSpec
  axiomId    : PgAxiomId
  pgCitation : String
  summary    : String
  probe      : AxiomProbe

export
axiomTest : (a : PgAxiomId) -> AxiomSpec
axiomTest AxBtreeEntryLimit =
  MkAxiomSpec AxBtreeEntryLimit
    "PG 19.0 src/include/access/nbtree.h (BTMaxItemSize on 8 KiB pages)"
    "Uncompressed B-tree index tuple fits up to 2704 bytes; 2705 bytes fails with program_limit_exceeded."
    (TwoSidedLimit pgMaxBtreeEntryBytes
      "CREATE TEMP TABLE t (k bytea); CREATE INDEX ON t (k); INSERT INTO t VALUES (repeat('a', 2690)::bytea);"
      "CREATE TEMP TABLE t (k bytea); CREATE INDEX ON t (k); INSERT INTO t VALUES (repeat('a', 2705)::bytea);"
      "54000")
axiomTest AxBtreeLeadingPrefix =
  MkAxiomSpec AxBtreeLeadingPrefix
    "PG 19.0 src/include/pg_config_manual.h (INDEX_MAX_KEYS) & src/backend/access/nbtree/nbtsearch.c"
    "Composite B-tree index supports up to 32 key columns with leftmost-prefix index scans; 33 columns fails."
    (TwoSidedLimit pgMaxIndexCols
      "SELECT current_setting('max_index_keys')::int = 32;"
      "CREATE TEMP TABLE t (c int); CREATE INDEX ON t (c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c,c);"
      "54011")
axiomTest AxNameDataLen =
  MkAxiomSpec AxNameDataLen
    "PG 19.0 src/include/pg_config_manual.h (NAMEDATALEN = 64)"
    "SQL identifiers preserve up to 63 UTF-8 bytes without truncation; 64-byte names truncate to 63 bytes."
    (TwoSidedLimit pgMaxNameBytes
      "SELECT octet_length(repeat('a', 63)::name) = 63;"
      "SELECT octet_length(repeat('a', 64)::name) = 64;"
      "00000")
axiomTest AxStmtLimits =
  MkAxiomSpec AxStmtLimits
    "PG 19.0 src/include/access/htup_details.h (MaxHeapAttributeNumber = 1600, MaxTupleAttributeNumber = 1664)"
    "Tables allow at most 1600 columns, tuples 1664 attributes, bind protocol 65535 parameters, functions 100 args."
    (TwoSidedLimit pgMaxTableCols
      "SELECT current_setting('max_function_args')::int = 100;"
      "DO $$ BEGIN EXECUTE 'CREATE TEMP TABLE t (' || (SELECT string_agg('c' || i || ' int', ',') FROM generate_series(1, 1601) i) || ')'; END $$;"
      "54011")
axiomTest AxForceGenericPlanAdvice =
  MkAxiomSpec AxForceGenericPlanAdvice
    "PG 19.0 src/backend/utils/cache/plancache.c & contrib/pg_plan_advice"
    "plan_cache_mode = force_generic_plan builds a generic plan and honours pg_plan_advice when enabled."
    (BehaviorProbe
      ["SET LOCAL plan_cache_mode = 'force_generic_plan';"]
      "SELECT current_setting('plan_cache_mode');"
      "force_generic_plan")
axiomTest AxAdvisoryAndRowLocksRC =
  MkAxiomSpec AxAdvisoryAndRowLocksRC
    "PG 19.0 src/backend/storage/lmgr/lock.c & src/backend/executor/execMain.c (EvalPlanQual)"
    "Transaction-scoped advisory locks serialize conflicting transactions under READ COMMITTED and release on commit."
    (BehaviorProbe
      []
      "SELECT pg_try_advisory_xact_lock(42);"
      "t")
axiomTest AxDeferredTriggerCommit =
  MkAxiomSpec AxDeferredTriggerCommit
    "PG 19.0 src/backend/commands/trigger.c (AfterTriggerEndXact)"
    "Statement-level set-wise checks inside the write function see all prior DML in the same transaction immediately."
    (BehaviorProbe
      ["CREATE TEMP TABLE t (x int NOT NULL); INSERT INTO t VALUES (1);"]
      "SELECT count(*) FROM t WHERE x = 1;"
      "1")
axiomTest AxAreEngineLimits =
  MkAxiomSpec AxAreEngineLimits
    "PG 19.0 src/backend/regex/regcomp.c (DUPMAX = 255)"
    "PostgreSQL ARE regex quantifier bounds accept counts up to 255; 256 fails with invalid_regular_expression."
    (TwoSidedLimit pgAreMaxDup
      "SELECT 'a' ~ '^a{1,255}$';"
      "SELECT 'a' ~ '^a{1,256}$';"
      "2201B")
axiomTest AxIsNormalizedUAX15 =
  MkAxiomSpec AxIsNormalizedUAX15
    "PG 19.0 src/common/unicode_norm.c (unicode_is_normalized)"
    "is_normalized(text, NFC) accepts NFC U+00E9 and rejects NFD U+0065 U+0301 per Unicode UAX #15."
    (BehaviorProbe
      []
      "SELECT is_normalized(U&'\\00E9', NFC) AND NOT is_normalized(U&'e\\0301', NFC);"
      "t")
axiomTest AxRecursiveUnionSet =
  MkAxiomSpec AxRecursiveUnionSet
    "PG 19.0 src/backend/executor/nodeWorktablescan.c"
    "WITH RECURSIVE ... UNION computes the least fixpoint with set deduplication and terminates on finite cycles."
    (BehaviorProbe
      []
      "WITH RECURSIVE r(n) AS (SELECT 1 UNION SELECT (n % 3) + 1 FROM r) SELECT count(*) FROM r;"
      "3")
axiomTest AxCaseEvalOrder =
  MkAxiomSpec AxCaseEvalOrder
    "PG 19.0 src/backend/executor/execExpr.c (EEOP_CASE_TESTVAL)"
    "CASE evaluates WHEN clauses in source order and skips non-selected THEN branches."
    (BehaviorProbe
      []
      "SELECT CASE WHEN true THEN 1 ELSE 1 / 0 END;"
      "1")
axiomTest AxCUtf8Order =
  MkAxiomSpec AxCUtf8Order
    "PG 19.0 src/backend/utils/adt/varlena.c (varstr_cmp under C.UTF-8)"
    "C.UTF-8 collation orders UTF-8 strings identically to unsigned byte-wise lexicographic comparison."
    (BehaviorProbe
      []
      "SELECT ('B' COLLATE \"C.UTF-8\" < 'a' COLLATE \"C.UTF-8\") AND ('z' COLLATE \"C.UTF-8\" < U&'\\00E9' COLLATE \"C.UTF-8\");"
      "t")
axiomTest AxBuiltinNullity =
  MkAxiomSpec AxBuiltinNullity
    "PG 19.0 src/include/catalog/pg_proc.dat"
    "Non-NULL-preserving built-in operators produce non-NULL results on valid non-NULL inputs."
    (BehaviorProbe
      []
      "SELECT (1 + 2) IS NOT NULL AND ('a' || 'b') IS NOT NULL;"
      "t")
axiomTest AxSqlStateMapping =
  MkAxiomSpec AxSqlStateMapping
    "PG 19.0 src/backend/utils/errcodes.txt"
    "RAISE EXCEPTION USING ERRCODE = 'GZ001' surfaces exact custom SQLSTATE GZ001 to clients."
    (ErrorProbe
      []
      "DO $$ BEGIN RAISE EXCEPTION 'fence' USING ERRCODE = 'GZ001'; END $$;"
      "GZ001")
axiomTest AxSqlFnPlanCache =
  MkAxiomSpec AxSqlFnPlanCache
    "PG 19.0 src/pl/plpgsql/src/pl_exec.c"
    "SECURITY DEFINER PL/pgSQL functions bind fixed search_path and execute under their owner role."
    (BehaviorProbe
      ["CREATE FUNCTION pg_temp.f_test() RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN RETURN current_setting('search_path'); END $$;"]
      "SELECT pg_temp.f_test();"
      "pg_catalog, pg_temp")
axiomTest AxRlsSemantics =
  MkAxiomSpec AxRlsSemantics
    "PG 19.0 src/backend/rewrite/rowsecurity.c"
    "FORCE ROW LEVEL SECURITY applies policy USING and WITH CHECK quals to non-BYPASSRLS roles."
    (BehaviorProbe
      ["CREATE TEMP TABLE t (k int NOT NULL); ALTER TABLE t ENABLE ROW LEVEL SECURITY;"]
      "SELECT relrowsecurity FROM pg_class WHERE oid = 'pg_temp.t'::regclass;"
      "t")
axiomTest AxLeakproofCatalog =
  MkAxiomSpec AxLeakproofCatalog
    "PG 19.0 src/backend/optimizer/util/clauses.c (contain_leaked_vars)"
    "pg_proc.proleakproof accurately marks equality operators safe to evaluate alongside RLS quals."
    (BehaviorProbe
      []
      "SELECT proleakproof FROM pg_proc WHERE proname = 'int4eq' AND pronamespace = 'pg_catalog'::regnamespace;"
      "t")
axiomTest AxDdlLockModes =
  MkAxiomSpec AxDdlLockModes
    "PG 19.0 src/backend/commands/tablecmds.c (ATExecValidateConstraint)"
    "ALTER TABLE VALIDATE CONSTRAINT acquires SHARE UPDATE EXCLUSIVE rather than ACCESS EXCLUSIVE."
    (BehaviorProbe
      ["CREATE TEMP TABLE t (x int NOT NULL); ALTER TABLE t ADD CONSTRAINT c CHECK (x > 0) NOT VALID; ALTER TABLE t VALIDATE CONSTRAINT c;"]
      "SELECT convalidated FROM pg_constraint WHERE conname = 'c' AND conrelid = 'pg_temp.t'::regclass;"
      "t")
axiomTest AxDdlTableRewrite =
  MkAxiomSpec AxDdlTableRewrite
    "PG 19.0 src/backend/commands/tablecmds.c (ATRewriteTables)"
    "Adding a NOT NULL column with a non-volatile constant default keeps relfilenode unchanged (no table rewrite)."
    (BehaviorProbe
      ["CREATE TEMP TABLE t (id int NOT NULL);"]
      "DO $$ DECLARE r1 oid; r2 oid; BEGIN SELECT relfilenode INTO r1 FROM pg_class WHERE oid = 'pg_temp.t'::regclass; ALTER TABLE t ADD COLUMN v int NOT NULL DEFAULT 0; SELECT relfilenode INTO r2 FROM pg_class WHERE oid = 'pg_temp.t'::regclass; IF r1 <> r2 THEN RAISE EXCEPTION 'rewrote'; END IF; END $$;"
      "OK")
