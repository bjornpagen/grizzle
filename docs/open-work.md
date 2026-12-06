# Open work

The known open items at main, each with its symptom, where it lives, what was measured and the planned fix. Every
item here is correct as grizzle stands unless it says otherwise: the engine items cost plan work, locks or SQL size,
never a wrong result. Paths are relative to the repository root; engine paths are under `packages/engine/src/`.

## 1. Engine limitations a consumer could notice

### Slower plans and larger SQL

- **REGION-AMONG-PER-OCCURRENCE.** A region restricted at a membership (`among`) states it once per occurrence that
  binds the restricted class, where one suffices: the region's equalities carry it to the rest. Where:
  `lower/shapes/region/index.ts` `restrictedParts`, `lower/conservative/context.ts` `restrictedBy` (each occurrence's
  columns grouped into its own tuple). Measured: 44 redundant `SELECT DISTINCT` driving items over an already computed
  CTE, adjacent by CROSS JOIN, in 22 unadvised fill statements of `02-structure.sql` in each of qti-pie's pantry and
  ledger; none in served or `04-validate` statements. Fix: state a class's membership at the first occurrence whose
  binding holds the tuple; witness a region of two occurrences of one class restricted at a membership in
  `test/unit/lower/shapes/stated-once.test.ts`, its kill the per-occurrence statement.
- **NARROWED-REGION-CONSTANT.** `lower/optimize/propagate/index.ts` `restrict` places an occurrence constant
  (`k1 = $1`) on a region whose one occurrence binds fewer columns than its source's heading, so
  `lower/conservative/context.ts` `fixedAbove` finds no fixed column and the reading Filter states `k1 = $1` again one
  level up. `sql/pull-up.ts` `asSet` merges the two where the reader flattens; a fenced reader keeps both. Fix: carry
  propagate's constant as the restriction walk's entry so `heldUnder` sees it, or have `fixedAbove` read a narrowed
  occurrence's bindings.
- **REGION-KEYSET-FIXED-RESTATED.** A region of two stored occurrences chained at a prefix (`lower/shapes/region`
  `chainPrefix`), read at one `equal` value of the prefix's class, equates the key set's column to that value twice:
  in the chained read's wrapper and again at the key set reader's level. Shape: B join C at (k1, k2), attached at the
  parent's k1. Fix: a chain prefix leaves out a class the restriction holds at one `equal` value (`restrictedParts`
  `fixed`), or the key set's reader states nothing the chained read states.
- **EXISTS-DUP-PAIRS.** A level can state one equality both ways (`a = b` and `b = a`) in a per-row EXISTS body: once
  from the semi-join's condition pushed into the right side, once from the right side's own region condition.
  PostgreSQL folds them into one equivalence class, so only planning work and SQL size grow. Measured on qti-pie after
  the semi-join condition became one predicate: 688 and 156 duplicated pairs in the pantry's `02-structure` and
  `04-validate`, 688 and 200 in the ledger's. Fix: take an equality and its reverse as one identity where the
  semi-join's conjuncts meet the right side's region condition (`lower/conservative/semi-join/exists.ts`).
- **WRITE-KEYED-AMONG-PER-COLUMN.** `write/probe.ts` `keyedAmong` restricts a write's stored join by one
  `col = ANY (ARRAY(SELECT DISTINCT h.k FROM held h))` per key column (`amongHeld`). The join's equalities keep the
  written rows exact, but over a key of several columns an index scan reads the cross product of the arrays. On the
  read side the same shape read 90,000 rows with a temp spill in 47.6 ms for 300 held pairs, where one tuple
  membership read 300 rows in 2.6 ms; not measured on the write side. Callers: `write/delete/exact.ts`,
  `write/family/additions.ts`, `write/family/keyset.ts` `heldAmong` and `rowsAmong`. Fix: state the key tuple's
  membership as a level's `among` (`sql/build.ts` `withAmong`) so the binder makes it the driving item, as reads do.
- **STEP-STANDING-INDEXES.** A data step's read lands among the keys that serve it by its request's own landing, never
  by the columns it reads (`deploy/render/advise.ts` `stepReading`, witnessed by `test/unit/deploy/step-keys.test.ts`).
  The guard exists because a key a type conversion drops (`deploy/diff/diff.ts` `ownConstraint`) comes back by a plain
  `ADD CONSTRAINT` after Structure's data steps, so a step landed on it would be an internal compiler error. The cost:
  where the other key does stand, the step reads with a heap fetch per row (INDEX_SCAN of (ref, a) where an
  INDEX_ONLY_SCAN of (ref, b) would do). Fix: make the landing position-aware, decided per step by the standing model
  (`deploy/locks/demand.ts` `StandingIndexes`, `boundSteps`' `readable`) instead of checked afterward. Needed witness: a
  table keeps K1(ref, a) while K2(ref, b) is converted, and a Structure data step reads it by ref for b; the step must
  read through K1 and must not fail. A stored derived table's fill in `structure.stored` is the likeliest route.
- **SEMIJOIN-ITEM.** The plan model has no semi-join item (`sql/advice.ts` header). `sql/bind.ts` fences every positive
  EXISTS into a per-row SubPlan (`OFFSET 0`); a k-column `among` becomes a driving `(SELECT DISTINCT ...)` FROM item,
  arity 1 `= ANY(ARRAY(...))`. A later unification adds a semi-join item to `sql/plan.ts`, `sql/advice.ts` and the
  binder's levels through pg_plan_advice's `SEMIJOIN_UNIQUE` / `SEMIJOIN_NON_UNIQUE`, giving the among and the positive
  EXISTS one stated form.

### Coarser locks

- **KEYED-SET-PRECISION.** A put moving a member of two counted families of one owner borrows the owner's unit
  exclusively at each written row's group in both families: four over-locked keys (old and new group of each).
  Sound for the SQL emitted, since the merged member UPDATE (`write/family/removals.ts` `mergedWrite`) writes every
  family's `__index_*`/`__next_*` columns at every row any source reaches. Where: `analysis/isolation/borrows.ts`
  `groupPlaces`. Witness of today's keys: `test/unit/program/isolation/family-moves.test.ts`, the two-families
  property. Fix in three layers: (1) `mergedWrite` sets each column keep-unless-reached by its own cell's sources,
  linearly, e.g. `CASE WHEN (pk, group) IN (SELECT <arm key, arm group> FROM <arms>) THEN a2.c ELSE t2.c END` (a hashed
  subplan; a correlated COALESCE over a CTE is quadratic); (2) a keyed form in `program/isolation/extract.ts` whose `at`
  admits stored bindings; (3) `groupPlaces` keys each family's place by the sets that are not other families' kept
  columns. Re-aim the family-moves oracle and its kills to assert the four keys absent.
- **SIBLING-RESIDUAL-PRECISION.** `analysis/isolation/borrows.ts` `keyAt` keys a site's UNIONs through `keyUnder`,
  memoized by (choice, spent, level). Under an arm that a lookup keys, a later sibling UNION the arm does not reach is
  never split, so where one of its arms finds a lookup under fewer held lookups the site keeps the lookup at the arm's
  choice: sound, possibly borrowing a unit it need not. No witness of a difference is known (an exhaustive keying agreed
  on all 1,038 keyings of the fill-order put that motivated `keyUnder`). Splitting those UNIONs restores the product
  across siblings the restriction removed: 1,006,499 choices in 210 s against 17,178 in 3 s on that put.
- **KEYIN-PROVABLE-BOUND.** `keyUnder` has no proven bound on its calls. The bound Π_f(1 + arms_f) is asserted only on
  the hand-built nested box of `test/unit/analysis/isolation/arm-keys.test.ts`. Over the fill order's three puts
  (1,353 keyings) 72 exceed their Π, worst 4.04x, mostly keyings that end missing: a missing subtree is keyed again
  under each level a choice meets it at. Per put the sums hold with room (17,178 calls against Σ Π 323,246). Idea: key
  a missed (choice, spent) once across levels, or derive the level from the choice so the memo key is (choice, spent),
  then bound the calls by the assignments of each field's UNION tree.

### Throughput

- **BYTES-HUGE-CPU.** Writing and reading back one 268,435,444-byte value spends 60 s of CPU (371 s over the process
  chain) in `test/pg/fields/bytes.test.ts`, where a few linear passes bound it at a few seconds. Replay:
  `toolchain-test replay 'test/pg/fields/bytes.test.ts#bytesWrittenAndReadBackWholeStoresEveryDrawnValueExactlySingleOrBatchedAndReadsEachBackAsAFreshArrayOfItsBytes:39f.7:1'`.
  ENGINE or TEST undecided. The host's passes are native (base64 decode, about ten SHA-256 passes across admission,
  `byteaArray`'s check, `codec/read.ts` per read and PostgreSQL's `sha256` in each write's RETURNING), and the case's CPU
  counts its PostgreSQL backends. The test's own `sameBytes` and `firstDifference` run a closure per byte
  (`TypedArray.every`/`findIndex`) over 268 M bytes, three times: the first suspect. Profile with `node --cpu-prof`
  through the CLI entry, fix the superlinear or repeated pass, add a budget test.

### Consumer asks

- **Series sums (metis G-10).** A sum over a derived relation that matches a series is refused as an upkeep
  (`UnsupportedLawFamily`: a series is read only by a unit-local rule). metis asks for a delta form so such a sum is
  stored and upkept, a cast to a natural number grizzle proves (the floor of a never-negative sum), and a public
  numeric term type generic over its origin.

### Open soundness questions (no failing case)

- **CLAIMS-PRECHECK.** A write of a whole relation held to the role's claims (`write/frontend/compile.ts`
  `ClaimsCheck`, `checksOf` `whole`) reads the claims' relation only in its precheck, unheld: a whole relation has no
  row policy, so no later statement re-reads the grant and no borrow holds it. A revoke can commit between the precheck
  and the writes. Every unit row and rows-locked read the put makes stays held, so the one gap is an insert-only fact
  outside every unit that the revoking transaction also inserts and a later statement of the put reads (for instance a
  foreign key probe). Not run on PostgreSQL. Fix: place the claims precheck as a deciding read (borrow the claims' unit
  at the session's key shared, or rows-lock the claims relation where it is in no unit).
- **GATE-SOME.** `analysis/isolation/borrows.ts` `gateOf` passes a write after an unowned fact where it reads any one
  gated carrier (`some`). Unreachable today: a fill's rows come from absence only through an ungrouped aggregate's 0,
  an outer join's NULL or a scalar subquery's NULL, and the grammar has none of them. If it ever gains one, the gate
  takes `every` over the carriers the write reads that a fill wrote after the first fact.

## 2. Test-suite cost with known causes

- **ROLE-SAFE-SEAT.** Each laws and world-model case realizes its installation under a fresh schema name
  (`test/support/worlds/execute/index.ts` `realizeWith`), drafting (2.6 s) and planning (1.2 s) a fixed install again
  for the name alone: about 3.8 s CPU per case, half of an education laws case. Template clones are out, since roles are
  cluster-global and a case's migrate or tamper drops them. Design B (weigh first): make the draft and the plan
  name-independent, the installed name substituted at apply, so they cache per install spec; prove the substituted
  install byte-identical to one drafted under the name. Design A: a per-worker seat per install spec (name minted once,
  draft and plan cached), released by a `seated(name)` substrate shape that drops the seat's roles and schema, retiring
  the seat if anything is left. It opens caching the drive's migration drafts (about 3.3 s per migrate) per seat.
- **PRIVILEGES-CASE-COST.** `test/pg/world-model/privileges.test.ts#privilegesTamperMigrated` takes 3.5 s per case
  (1,881 cases, 6,745 s wall on one worker), where a small world's migrate and a few statements should take tens to
  hundreds of milliseconds. Profiled: 17.5 s of a 33 s worker profile is the aimed tamper lead's look-ahead
  (`test/support/worlds/drive/suite.ts` `afterTampering` steps every complete migrate from each candidate tamper's state;
  `test/support/worlds/model/session/migrate.ts` `departedOnto` drafts each folder): 18 distinct full compiles per case,
  9.2 s, nothing compiled twice. Every cache there is a WeakMap keyed by install-spec identity, which a generated
  install misses. Plan: (1) count compile misses per worker over about 30 cases; if installations recur as fresh
  objects, key the caches by the spec's canonical structure; (2) step only the migrates that can still reach a pending
  feature, keeping the lead's choices (the kept tokens must replay alike); (3) a cheaper compile for the model, since
  the served workload is 10.8 s of 16.7 s and the rows steps read only the folder's drafts. The same property overruns
  its 60 s CPU guard under load: `test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:1da6916.11:~rtxvgf6.0`.
- **DRAFT-KEY-SLOW.** One property of `test/unit/cli/draft-key.test.ts` runs over 11 minutes and 26 CPU-minutes, heavy
  for a unit file. Not profiled.
- **Laws situation vocabulary.** The education suites note every role's situations; a vocabulary of the suite's own
  focus roles, with roleless actions (migrate, tamper, drift, direct SQL) noted as `<kind> <outcome>`, measured at
  school-admin 767 cases / 346 CPU-s (from 7,299 / 1,959), importer 919 / 539 (from 6,957 / 3,512) and analyst
  574 / 401 (from 3,216 / 3,005). Blocked on the teacher suite: with the narrower notes no witness reaches "teacher
  write accepted" (about 1% of the teacher's applies are accepted, and the steered phase keeps seeds only on new notes).
  Options: block-coverage guidance (the testing library's `guide: { blocks }`), a larger teacher budget, or a lead aimed
  at one valid teacher write.
- **Migrate parse-once has no budget test.** `packages/grizzle/src/adapter/migrate/input.ts` parses a folder's texts
  once and reads each file's standing in one walk (`deploy/render/folder.ts` `recordedStanding`). Nothing holds it:
  the planned witness counts `splitStatements`/`statementTokens` calls per apply, with kills of the folder memo, the
  standing memo and a wrong-keyed memo.

## 3. Test gaps

### Surviving kills

- **RULES-KILLS-SURVIVE.** Two kills of `test/pg/world-model/rules.test.ts` survive: `physical/indexes/coverage.ts`'s
  keyed GiST placement (a range key's only placement) and `runtime/write/normalize.ts` `conflictOf`
  (`relation: facts.relation` to `facts.stated`). Neither code is dead. Witness: two facts at one key, or two overlapping
  ranges at one range key, through a query entry in one apply (a whole entry makes `relation` and `stated` agree). Plan:
  apply each mutation, fuzz the property for a failing case, keep its token.
- **LAW-EXPOSURE-WRITTEN-PLACES-KILL.** `test/unit/analysis/isolation/law-exposure.test.ts`'s kill "A row held at its
  family owner's unit reads as unheld" (on `analysis/isolation/borrows.ts` `writtenPlaces`) survives: no drawn case
  reads a held family row beside an exposed law. Steer a situation there, or re-aim the kill.
- **STANDING-KILLS.** Both kills of `test/pg/write/standing-reads/standing-reads.test.ts` survive:
  `lower/conservative/semi-join/exists.ts` ("A right side read per left row is lowered where it stands") and
  `lower/optimize/cte-policy/index.ts` ("A right side no value of the statement restricts is tested as a set").
- **BOUND-CLASSES-KILLS.** Two of six kills of `test/unit/program/isolation/bound-classes.test.ts` survive: dropping
  `enclosingBinding` after `carriedBinding`, and `namedAfter` returning `scope`. With either, the UNION arm carries R's
  stored `id`, and `statementFacts`' held fixpoint resolves it to R's read bound by the walk's scope, so W's id is bound
  either way. Needs an arm whose R read is not itself bound at the same column, or the kills name a path the fixpoint
  subsumes and the code goes.
- **HELDBY-KILL.** `write/frontend/compile.ts`'s owner-copy need (`heldBy(f.owner, to)`) has no witness: a fill-order
  case whose members copy an owner's generated column in the stratum that inserts the owner, orderable only by reading
  the generation's inputs from the owner's input rows.
- **writeOracle unique probe.** The kill on `write/put/statement.ts` (`checks: spec.relation.uniques.checks` to `[]`, a
  put in place probing no unique besides the arbiter) in `test/pg/write/oracle/oracle.test.ts` survived its last
  judgment. Witness: a lone put of a new key at a stored candidate key.

### Unclassified reds

- **VR-RETAINED-PK.** `test/pg/oracle/optimized/valid-rewrites.test.ts#retainedPrimaryKeyElided` fails: R17's
  `elide.retainedPrimaryKey` is recorded but the optimized SQL has no fewer DISTINCT cores than the conservative.
  Rotating seed 0x9fd2a299 case 163, shrunk: R0(a int4) pk[a] {0}, R1(a text) pk[a] {"a"}, an Intersect of the region
  R0 x R1 with a ProjectSet of it, projected to a; three cores each side, the semi-join's
  `= ANY (ARRAY(SELECT DISTINCT ...))` key sets among the optimized ones. Either the certificate is recorded where no
  DISTINCT is dropped (ENGINE) or the oracle counts the cores a semi-join's key sets add (FIXTURE).
- **SERVING-RANGE-JOIN-FILTER.** `test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded`
  has been falsified on a Nested Loop that filters `v1.range_40 = r6.c9` after joining: two rules over one relation at
  two `fixed0` values and an empty closed copy, sharing a range4 variable, each a count, ordered, take 1, paged by 1.
  Either the advice omits an index over the range column for an equality join (ENGINE) or the oracle demands an index
  condition for a join with an empty closed relation (FIXTURE). Recheck at main first: the serving population has since
  been sized per read.
- **Two write reds, recheck first.** Both replayed red when filed and may have been fixed by later family work:
  `test/pg/write/fill-order` every-write property, rotating seed 0xcfc2dc4a case 602 (R0, R1 owners of a counted R2,
  R0 ordering R1; inserting R2 and deleting R1 is refused where the reference writer accepts), and
  `test/pg/write/reinsert/reinsert.test.ts` case 1117.

### Harness

- **REGION-WORK-FLAKE (B).** V8 counts one call twice in a function that earned an optimization request before the
  worker's precise-count session started, once per function per worker. `test/support/kernel/calls.ts`
  `startCounting` fixes the one property that met it, but every count of the suite (154 call sites in 98 test files)
  over a function made hot earlier in the worker can read one call too many. Cure: start the precise-count session when
  the worker starts, or a counting worker kind in `vendor/toolchain` (the runner forks with `process.execArgv`;
  `test.config.ts`'s `smallStack` is the per-kind precedent), after measuring what precise count from worker start
  costs across the unit tier.
- **OFFLINE-LOCKS.** `test/support/worlds/execute/offline.ts` is a second compile path: it judges no borrow fault and
  does no regrouping, and it compiles some inserts generate refuses (an arbitration lookup of an immutable target whose
  law key leaves out its unit's key). No suite reaches the gap, since the worlds model follows generate. Fix: compile
  offline through the served compiler over generate's plan; `test/unit/write/entry-box` and `entry-owner` move with it.
- **Alone replays share a width-1 member.** Two failing properties of one run judged alone at once both take place 0
  of width 1 and share its member, sized for one worker. Contention can only fail or slow a case, so a misjudgment
  needs an alone replay to fail as another kind. If ever seen: a run-wide semaphore around the alone pool.
- **NAME-CLASH.** Two concepts share the name `ServedInput`: `live/program.ts`'s public `ServedInput<X>` and
  `packages/grizzle/src/adapter/served/login.ts`'s login input `{login, owned}`. One needs a name of its own.
