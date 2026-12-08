# Open work

The known open items at main, each with its symptom, where it lives, what was measured and the planned fix. Every
item here is correct as grizzle stands unless it says otherwise: the engine items cost plan work, locks, SQL size, a
refusal's clarity or a lawful write's refusal, never a wrong result. Paths are relative to the repository root; engine
paths are under `packages/engine/src/`.

## 1. Engine limitations a consumer could notice

### Slower plans and larger SQL

- **KEYSET-REST-DISTINCT.** The key sets `lower/conservative/keys.ts` `keySetCore` decides read as they are where
  their proof holds (a part's parent keys, a driven semi-join's keys, a key set a node is computed at), but four
  builders over keys still deduplicate whatever proves their rows a set: `lower/shapes/region/index.ts`'s chain key
  set CTE over the held rows (`SELECT DISTINCT <keys> FROM held`), `lower/shapes/attach/index.ts`'s `prefixRows` over
  the parent keys' prefix, `lower/conservative/context.ts` `restrictedBy`'s membership rows (`= ANY (ARRAY(SELECT
  DISTINCT k.c FROM cte AS k))`), and `lower/shapes/share/keyed.ts` `atKeys` and `body`'s `factSetCore` over a fold or
  a union read at a key set, a set wherever its node is one at each key. Witness:
  `test/unit/lower/shapes/key-set-sources.test.ts`'s "a fold read at the accounts a person holds", whose key sets read
  plain and whose fold at them is `SELECT DISTINCT` over its account and count. Fix: give each its proof (the chain an
  FD closure over its held occurrences, as keyed.ts `#sourceKeys` closes a key source's atoms; the prefix the parent's
  key at it; a membership its CTE's key; the rows at a key set their node's set) and read each through `keySetCore`.
- **NARROWED-REGION-CONSTANT.** `lower/optimize/propagate/index.ts` `restrict` places an occurrence constant
  (`k1 = $1`) on a region whose one occurrence binds fewer columns than its source's heading, so
  `lower/conservative/context.ts` `fixedAbove` finds no fixed column and the reading Filter states `k1 = $1` again one
  level up. `sql/pull-up.ts` `asSet` merges the two where the reader flattens; a fenced reader keeps both. Fix: carry
  propagate's constant as the restriction walk's entry so `heldUnder` sees it, or have `fixedAbove` read a narrowed
  occurrence's bindings.
- **SITE-POINT-TWICE.** A row site's read keeps every `equal` entry the region's restriction holds at one column of
  its source (`lower/shapes/region` `siteEqualities`, `chainKeySets`'s `held`): a class the restriction fixes through
  two of its variables states the column twice, at one value (`c = $1 AND c = $1`, which the binder binds once,
  `sql/bind.ts` `conjunctsOf`) or at two (`c = $1 AND c = $2`, an empty read the binder folds to `WHERE false` only
  where both fold to constants, `contradictoryClass`). No failing case is known; it costs SQL size only. Fix: route a
  column's `equal` entries through `sql/build.ts`'s point rule (`atPoints`, `distinctConjuncts`): one entry for one
  point, and the empty read for two.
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
- **SEMIJOIN-ITEM.** The plan model has no semi-join item (`sql/advice.ts` header). `sql/bind.ts` fences every positive
  EXISTS into a per-row SubPlan (`OFFSET 0`); a k-column `among` becomes a driving `(SELECT DISTINCT ...)` FROM item,
  arity 1 `= ANY(ARRAY(...))`. A later unification adds a semi-join item to `sql/plan.ts`, `sql/advice.ts` and the
  binder's levels through pg_plan_advice's `SEMIJOIN_UNIQUE` / `SEMIJOIN_NON_UNIQUE`, giving the among and the positive
  EXISTS one stated form.
- **ANTI-JOIN-PER-ROW.** An anti-join whose left side is read whole probes its right side once per left row, where a
  hash anti-join reads each side once: |L| × h pages against the bound |L| + |R|. Measured on serving's kept case of
  `r.match(Rel0x0, { Bool: v0, tick0: v1 }).where(r.not(Rel1x0, { tick0: v1 }))`, 20,000 rows on each side, with every
  table skewed, never vacuumed, counted empty, analyzed and large: the Seq Scan of rel_0_x_0 read its 109 pages and its
  `NOT EXISTS(SubPlan exists_1)` ran 20,000 Index Only Scans of rel_1_x_0's B-tree of tick_0, 47,808 pages, where a
  Hash Anti Join reads about 220. This is about 200 times the bound. `lower/conservative/semi-join/exists.ts`
  `existenceTest` correlates the right side inside a fenced step on purpose: PostgreSQL never pulls a sublink whose FROM
  reads the outer query up into a join (subselect.c convert_EXISTS_sublink_to_join), so the planner plans the right
  side once. A bare EXISTS that it pulls up plans the parameterizations of every subset of the right side's relations:
  17 s for one anti-join over 56 relations on edullm's ledger grade write, and past 8.5 minutes and 43.8 GB for the
  statement's 32. The page law holds the per-row form, since each probe is a keyed read. Fix to weigh: a form whose
  planning stays bounded and still leaves PostgreSQL the hash anti-join, such as a right side whose rows are read once
  as a set (`atLeftKeys`'s shape, its keys the left side's whole column) where the left side is read whole, or the
  anti-join as a plan item that pg_plan_advice states (`HASH_JOIN` over an anti-join's sides beside SEMIJOIN-ITEM).
- **PAGE-SEEK-BOUNDS-REST.** A page's seek past an anchor splits a run of several keys where its leading key is bounded
  by the window's own conditions on the side the run starts at (`lower/shapes/page/seek.ts` `seekRanges`), since a
  backward nbtree scan of `available <= now AND ROW(available, step) < ROW($a, $s)` starts at the scalar bound and reads
  every entry between the anchor and now. The bounds are read from a driven part's prefix and interval alone
  (`lower/shapes/page/driver.ts` `driverBounds`). A window read as it stands reads none (`unbounded`): a condition of
  D's own bounding its leading order column on its seek's side, `available <= now` over D read as it stands, leaves its
  seek one row comparison that starts at the scalar bound. That case is not handled. No failing case is known: no
  generated window read as it stands bounds its leading order field on its seek's side. Fix: draw such a window, and
  read the bounds per conjunct of every filter on the path from D's root to each order column's occurrence, so one
  decider answers for every D.
- **TAKE-RANGE-CEILING.** A take ordered by columns ahead of the key its range bounds reads the range by a seek and
  sorts the M rows it matches (`sql/bind.ts` `walksFrom`, `orderedOf`), 2 × (h + M) pages, past h + k where the range
  is wide and the take small. No one index of such a read both bounds its range and orders its take: a walk of the
  order's index, the range its filter or a skip scan's condition, reads h + k pages where the range is wide but up to
  the whole index where it is selective. `test/pg/lower-shapes/take-range.test.ts`'s range of every id reads its M
  rows and sorts them for one. No failing case: the page law admits 2 × (h + M). Fix to weigh: where the order's
  columns ahead of the ranged key are few-valued (a code, a bool), walk past them by PostgreSQL 19's skip scan, one
  descent for each of their values, |values| × (h + k) pages; `test/pg/physical/page-law.ts` `searchesOf` counts an
  evaluation's one search or an array's descents, but no skip scan's, so `walksFrom` refuses that walk until the law
  counts them.
- **TAKE-WALK-OTHER-BOUNDS.** `walksFrom` judges an ordered walk by the one range Binder `#oneAccess` takes
  (`sql/bind.ts`), but `orderedOf` is asked before the read's Allen relation and its network containment, and
  `orderedIndex` admits a membership of any order column past the walk's boundary, so a take still walks its order's
  index where one of those is selective: the relation or the containment a filter of each entry the walk passes, the
  membership a skip scan's condition, h + k pages where it is wide but up to the whole index where it is selective.
  A nearest search (`nearest`) is offered whatever the read ranges. No failing case is known. Fix: one decider of
  where a walk starts over every condition the read's accesses take, so a walk none of them bounds is refused alike.
- **ALLEN-2D-CELLS.** The Allen table spells 868 masks by key arms, each arm one B-tree's seek from either range, and
  the other 7,324 by a range formula (`allen/table.generated.ts`, `scripts/gen/allen/generate.ts`): each of those holds
  `overlaps`, `during`, `contains` or `overlappedBy` where no arm inside it does, a cell that ranges both endpoints of
  the probed range strictly, a box over (lower, upper) that no one B-tree seeks. GiST range_ops serves those masks,
  each disjunct a descent whose candidates its other atoms recheck (sql/bind.ts OneAccess `rechecks`), and the page
  law gives such a read 2×(S×h+R), R its candidates (test/pg/physical/page-law.ts `paidOf`); but a GiST descent over a
  box has no index-backed worst-case bound on PostgreSQL 19, its pages bounded by no count of the rows the box holds. A
  range tree over (lower, upper) would read O(log² n + k).
- **NOT-BETWEEN-ARMS.** `sql/bind.ts` `decomposed` reads `x BETWEEN low AND high` as its two comparisons, as
  PostgreSQL's parser writes it (parse_expr.c transformAExprBetween), but leaves a negated BETWEEN, `NOT (x BETWEEN low
  AND high)` (a rule's `Logic.not` of a between), a filter. PostgreSQL reads it as `x < low OR x > high` (clauses.c
  negate_clause through the AND), an OR whose two arms an index of x may serve by a BitmapOr, so where such an index
  exists the plan may differ from the one the binding states. No failing case is known: the generated workloads draw no
  negated between. Fix: read it as that OR in `decomposed`, so `armsOf` reads it by its arms as any OR, and draw a
  negated between in test/support/oracle/public/generate.ts.
- **RANGE-EQUALITY-ARMS.** Binder `#armed` reads a range's OR over a column the range binds by one seek per arm, with
  the range's conjuncts beside each arm (`besideArms`), but only where each arm's access answers all of them
  (`wholly`). An arm that fixes the column, `x = $3` beside `x >= $1 AND x <= $2`, is read by its equality
  (`btreeBindings`), and its access does not answer the range's comparisons of x. So the arm is not served, and the OR
  stays a filter of each entry the range finds, with x read in the index condition and again in the filter (Law 2).
  nbtree itself takes `x = $3 AND x >= $1 AND x <= $2` as one key (nbtutils.c `_bt_preprocess_keys`). Arms that compare
  x by `<`, `<=`, `>` or `>=`, one comparison or two, are each read by a seek. Witness: in
  `test/unit/sql/bounds-meet.fixtures.ts` `rangeStatementOf`, give the first OR the arms `x = $3` and `x = $4`. Then
  `aRangeBesideAnOrOfItsKeyReadsEachArmByASeek` reads one read holding the range's two comparisons of x, where it
  specifies two seeks of three. No serving token: serving's `u <= $6 OR u = '0000…'`
  (`handoff/serving-c7b2-empty-between.tok`) stands beside a range no UUID meets, read `WHERE false`. Fix: an access
  that binds a column by equality also answers that column's range comparisons, as nbtree's preprocessing does, and
  that property draws the equality arms.
- **BOUNDS-PAIRWISE.** `sql/bind.ts` `contradictoryClass` finds a level empty where two bounds of one class meet no
  common value (`meets`). Each bound is a comparison of a member column with a constant the binding folds: a number, a
  boolean, a text or a UUID (`constantsOrder`, `spelledOrders`). So it misses three kinds of empty level, and binds
  each as a range that PostgreSQL plans a scan of: a chain through a comparison of two columns
  (`x < y AND y < 3 AND x > 5`); two bounds at one placeholder (`x >= $1 AND x < $1`); and bounds of any other literal
  type, such as a date or a timestamp, which `foldedConstant` leaves unfoldable (`d >= '2026-02-01' AND
  d < '2026-01-01'`). No failing case is known; `test/unit/sql/bounds-meet.test.ts` draws integer, text and UUID
  pairs. Fix: a per-level transitive model of each class's bounds, closing its order edges through columns and
  placeholders, and an order for each literal type the binding folds.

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
- **LOCK-TOAST-EXACT.** `deploy/locks/demand.ts` counts a table's TOAST relations by what it may hold (`Toast`:
  `none`, `maybe`, `held`). Two places count `maybe` where PostgreSQL's answer is exact. A table of the previous
  installation that dropped a column gets `maybe` for each attribute number past its live columns (`droppedToast`,
  SnapshotHeading `attnums`), since no snapshot record keeps a dropped column's type. A numeric of no precision is
  `maybe` (`builtinStorage` holds every numeric as `modified`, which `storageToast` counts `maybe`), though PostgreSQL
  always gives a table of such a column a TOAST table. Both over-count, never under-count: a drop or rewrite of such a
  table counts two TOAST relations it may not hold, and an ALTER giving it a text column counts two it may not make.
  Fix: record in SnapshotHeading what each table holds of TOAST as the draft leaves it, the asks of the columns it
  drops folded in (the draft knows their types), and seed `droppedToast` from that record; read a numeric of no
  precision as a `varlena` in `builtinColumn`.

### Lawful writes refused

- **FOLD-KEY-MOVES.** A key over a counted stored relation's folded count refuses a lawful write that swaps two
  groups' counts. The counted upkeep's part (`physical/ddl/rules.ts` countedCalls, its `moves`) writes each group's
  new count by one UPDATE in place, and the key's UNIQUE (`laws/model/plan.ts` storedKey) is checked at each row the
  UPDATE writes, so a group whose count rises to another's meets that group's row before the UPDATE moves it: 23505
  under the key's law, though the state the write leaves keeps the key. A refusal, never a wrong state. Witness: a
  count of Attempt grouped by child under a key at the count, attempts (child 1, n 1), (2, 1) and (2, 2), then one
  write inserting (1, 2) and deleting (2, 2), each child's count the other's (test/pg/laws/rule-aggregate.fixtures.ts's
  AggregateCase, `groups: ["child"]`, `laws: [{ kind: "key", terms: ["folded"] }]`). Fix idea: the part deletes the
  groups the write moves and reinserts them in one statement (`WITH gone AS (DELETE ... RETURNING ...) INSERT ...`),
  the emptied groups dropped. A DEFERRABLE INITIALLY IMMEDIATE UNIQUE, checked at the statement's end, would cover a
  swap within the UPDATE but not one across the part's statements, and is no ON CONFLICT arbiter, which the change's
  INSERT names.

### Consumer asks

- **Series sums (metis G-10).** A sum over a derived relation that matches a series is refused as an upkeep
  (`UnsupportedLawFamily`: a series is read only by a unit-local rule). metis asks for a delta form so such a sum is
  stored and upkept, a cast to a natural number grizzle proves (the floor of a never-negative sum), and a public
  numeric term type generic over its origin.

- **grizzle-text under a looser consumer TypeScript config.** qti-pie's consumer-floor tests compile
  `packages/text` under TypeScript 5.9 with ES2023 libraries, and with `strict` off. `src/utf8.ts` calls
  `String.prototype.isWellFormed` (ES2024 lib, TS2550 under ES2023). With `strict` off (no `strictNullChecks`), narrowing
  `Result` on `ok` does not work, so `base/result.ts` (TS2322 at its `map`, `flatMap`, `all` and `allNonEmpty`
  returns, TS2339 `error`) and `base/invariant.ts` (TS2339 `error`) fail. Decide the supported floor (state the lib and
  strictness grizzle requires in README "Requirements"), or write these without ES2024 APIs and with narrowing that
  holds without `strictNullChecks`.

### Open soundness questions (no failing case)

- **GATE-SOME.** `analysis/isolation/borrows.ts` `gateOf` passes a write after an unowned fact where it reads any one
  gated carrier (`some`). Unreachable today: a fill's rows come from absence only through an ungrouped aggregate's 0,
  an outer join's NULL or a scalar subquery's NULL, and the grammar has none of them. If it ever gains one, the gate
  takes `every` over the carriers the write reads that a fill wrote after the first fact.
- **TAKE-ORDER-COVERS.** A take's or an ordered result's completed order (`ir/rel.ts` CompletedOrder, GroupOrders)
  names its columns but not the key they cover, so whether it is total is derived again wherever it is asked
  (`logical/order.ts` completeOrder, `test/support/oracle/dag-validate.ts` requireTotalOrder), and a rewrite that
  narrows a take's input (the late fetch, `lower/optimize/demand`) keeps a claim the order rests on without knowing which
  one. REWRITE-TAKE-ORDER's red, the late fetch narrowing away the stated column of a stage's key held through another
  of its minimal keys, is fixed where every narrowing keeps each claim its columns still hold (`ir/keys.ts`
  claimsWithin, heldKey); no failing case is left. Fix: a completed order carries its cover (the heading, a declared
  key, or the KeyClaim it completes over), so a narrowing that drops the cover cannot build the take and the validator
  reads the cover instead of searching for one.
- **COPY-BACK-INTO-ROOT.** An owner write whose copy flow reaches a relation that copies back into the owner's own
  relation is an internal compiler error, "copy writes of R whose relations copy back into it"
  (`write/family/copies.ts` `copyWrites`), for every producer of an owner write but the removals: the removals
  statement merges each relation's updates into one write (`write/family/removals.ts` `mergingOf`, `mergedWrite`), the
  copies into the root's own relation among them, while the additions' recount and a put's update write the root and
  only then its copies. No witness yet: two families whose copies carry an owner's field into a member and that
  member's into the owner, written by an insert or a put of the owner. Fix: every producer merges its relation's update
  with the copies into it, as the removals do, so no copy write follows the write of the relation it copies into.
- **DELETE-ENTRY-DOMAIN.** A deletion through a query entry conforms its described sources to the entry fill's
  relation parameter (`write/frontend/compile.ts`, `substitute(entry.fill, entryRowsParam, …)`), which
  `write/frontend/entry.ts` `fillQuery` declares at each head field's own desc, refined. So a value outside a head
  field's domain, read from a wider column, is cast into the domain at the fill and raises its check (23514), where a
  deletion compares its member and such a value matches no fact. The whole and unit paths read a deletion's sources at
  `write/insert/statement.ts` `readHeading` (lane S-WRITE's DELETE-COMPARE-HEADING); this door is the class's last. No
  witness yet: a role's query entry over a target whose head field is a narrow text, and a deletion through it whose
  query reads that field from a wider one. Fix: `fillQuery` takes the action's operation and declares the parameter at
  `readHeading(op, …)`'s types, so a deletion's fill reads its facts as it compares them.

## 2. Test-suite cost with known causes

- **PRIVILEGES-CASE-COST.** `test/pg/world-model/privileges.test.ts#privilegesTamperMigrated` takes about 0.83 s of
  CPU per case with seats (1,547 cases, 1,287 s, measured by phase over a fuzz run; 2.05 s before them), where a small
  world's migrate and a few statements should take tens to hundreds of milliseconds. By phase: the drive 718 s, of it
  the real migrate's draft (`test/support/worlds/execute/index.ts` `migrate`, `draftNext`) 270 s over 985 migrates,
  its run 124 s and each landed version's plan (`versionPlanOf`) 94 s; the install's apply 303 s; taking or making a
  seat 196 s; staging 9 s. Keyed by identity (seat, snapshot object, target spec, step), the migrate's drafts recur
  in under 3% of a worker's migrates (59 drafts, 58 distinct), since the drawn target specs and the snapshots reached
  are fresh objects; keyed by structure (canonical JSON of target and snapshot), 70 drafts are 42 distinct, so a
  structural key would save about 40% of the draft, some 8% of a case. The rest needs a cheaper draft: `draftNext`
  runs a whole configured compile and generate (install-migrate.ts `generatedDrafting`) for each migrate, the served
  workload included. Plan: (1) a canonical structural key for InstallSpec and DeploySnapshot (RegExp matchers and
  bigints spelled), checked equal to identity where both hold; (2) the draft and versionPlanOf cached by it per seat;
  (3) the remaining compile cost per migrate profiled against its bound. The property overruns its 60 s CPU guard
  under load: `test/pg/world-model/privileges.test.ts#privilegesTamperMigrated:1da6916.11:~rtxvgf6.0`.
- **DRAFT-KEY-CASE-COST.** `test/unit/cli/draft-key.test.ts`'s twins property runs about 280 cases (its own stopping
  rule's), each three bin runs in processes of their own: 3.7 s of CPU a case, 1,047 s in all. A `grizzle draft-key`
  run is 0.75 s of CPU, 0.5 s of it Node's ESM loader resolving (0.3 s: package.json scope lookups and stats) and
  compiling the roughly 107 modules the configuration's import loads (`cli/main.ts` `configAt`), where hashing the
  roster's inputs should take tens of milliseconds. The traced `grizzle generate` is 1.36 s and loads about 1,000
  modules. 0.3 s of that is the read trace's probe, one call-site capture for each of the roughly 6,900 times Node's
  loader reads WATCH_REPORT_DEPENDENCIES (twice per module job, 20 to 60 frames deep). Options: a configuration
  import that loads fewer modules, and a probe that records a reading whose first frame is Node's own by its variable
  alone with one shallow capture, since the twins check reads such a reading's module only to word a refusal.
- **Laws situation vocabulary.** The education suites note every role's situations; a vocabulary of the suite's own
  focus roles, with roleless actions (migrate, tamper, drift, direct SQL) noted as `<kind> <outcome>`, measured at
  school-admin 767 cases / 346 CPU-s (from 7,299 / 1,959), importer 919 / 539 (from 6,957 / 3,512) and analyst
  574 / 401 (from 3,216 / 3,005). Blocked on the teacher suite: with the narrower notes no witness reaches "teacher
  write accepted" (about 1% of the teacher's applies are accepted, and the steered phase keeps seeds only on new notes).
  Options: block-coverage guidance (the testing library's `guide: { blocks }`), a larger teacher budget, or a lead aimed
  at one valid teacher write.

## 3. Test gaps

### Surviving kills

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
- **ARMS-OPAQUE.** `sql/bind.ts` `armsOf` reads no OR that holds a sublink or a VOLATILE call by its arms
  (`!opaque(c)`, Binder `#armed`'s test before ALLEN-2D-CELLS step 2), and nothing witnesses it: no read the binder's
  tests draw has such an OR (`test/unit/sql/bind.fixtures.ts` `orArms`, `test/unit/sql/computed-ranges.fixtures.ts`'s
  ORs). Nor is it known to be PostgreSQL's rule: indxpath.c generate_bitmap_or_paths builds each arm's index path from
  the arm's indexable clauses, so `(b = $1 AND EXISTS (...)) OR b = $2` may read by a BitmapOr of b's index, the
  sublink a filter of the rows it rechecks. Fix: draw an OR whose arm holds a sub-select and one whose arm holds a
  volatile call beside an indexable clause, judge each against PostgreSQL's plan (`test/pg/physical/serving.ts`), and
  keep the check where PostgreSQL reads the OR whole, else delete it.
- **COPY-ORDER-KILL.** `write/family/copies.ts` `copyOrder`'s order has no witness: reading a copy flow's relations
  in the flow's order, not each after every relation whose copies into it feed a column its own hops carry (`feeds`),
  passes every kept case, `test/pg/write/fill-order/fill-order.test.ts`'s `:-:f` (a put of R0 whose hop into R2 comes
  before its hop into R1 and R1's into R2) among them, where the flow's order already reads each relation after the
  copies that feed its own hops. Witness: a flow that reaches a relation before another relation whose copy into it
  feeds a copy it carries on, R0 copying into R2 before R1 and R1 into R2 a column R2 copies into R3. Plan: apply the
  mutation, fuzz the fill-order properties for a failing case, keep its token.

### Unclassified reds

- **SERVING-RANGE-JOIN-FILTER.** `test/pg/physical/serving.test.ts#everyRequestAGeneratedWorkloadPlansIsServedAndEveryIndexItCreatesIsNeeded`
  has been falsified on a Nested Loop that filters `v1.range_40 = r6.c9` after joining: two rules over one relation at
  two `fixed0` values and an empty closed copy, sharing a range4 variable, each a count, ordered, take 1, paged by 1.
  Either the advice omits an index over the range column for an equality join (ENGINE) or the oracle demands an index
  condition for a join with an empty closed relation (FIXTURE). Recheck at main first: the serving population has since
  been sized per read.
- **PUT-SPLIT-WITNESS.** `test/pg/write/oracle/oracle.test.ts#writeOracle` is red at main 766b33b4, found by lane
  S-WRITE's fuzz and shrunk: `mutable G1R1(a: int4, b: bool, c: int4) key [a, c] key(a, b)` with the partial
  key `key(on(select(G1R1, b), a))`, the stored fact `{ a: 3, b: true, c: 3 }`, one stratum of `put G1R1 param $rp0`
  and `delete G1R1 scoped where a = $p1 and key not in $rp0`, `rp0` `[{ a: 3, b: true, c: 1 }, { a: 3, b: true, c: 0 }]`
  and `p1` 3; the put targets `uniqueSplit` (its candidate key). Both realizations refuse it naming
  `__g_1_r_1_key_a_b…`, key(a, b), with the witness `G1R1 { a: 3 }`, which is the partial key's, and the oracle, which
  expects either key's refusal, finds "the witness key G1R1 { a: 3 } is not G1R1(a, b)". The refusal pairs one key's
  constraint with another key's witness, which reads as the engine's (ENGINE); not traced.

### Harness

- **OFFLINE-LOCKS.** `test/support/worlds/execute/offline.ts` is a second compile path: it judges no borrow fault and
  does no regrouping, and it compiles some inserts generate refuses (an arbitration lookup of an immutable target whose
  law key leaves out its unit's key). No suite reaches the gap, since the worlds model follows generate. Fix: compile
  offline through the served compiler over generate's plan; `test/unit/write/entry-box` and `entry-owner` move with it.
- **Alone replays share a width-1 member.** Two failing properties of one run judged alone at once both take place 0
  of width 1 and share its member, sized for one worker. Contention can only fail or slow a case, so a misjudgment
  needs an alone replay to fail as another kind. If ever seen: a run-wide semaphore around the alone pool.
- **SEAL-LADDER-TWICE.** The worlds model's borrow rules are a second implementation of the engine's
  (`test/support/worlds/model/session/writes.ts` `readHold` against `analysis/isolation/borrows.ts` `factSeal` and
  `keyOf`). Both take the same ladder in the same order: unwritten, a point, a containment's seal, then the read's own
  key, a lookup of its own relation at a learned key (`determinedSite` `itself`), and its groups.
  `test/unit/world-model/step.test.ts`'s borrows and seal-shape properties check the model against generate. The
  model leaves out what its bases cannot reach. It has no `determinedSite` through a chain of containments into
  another relation, since it looks up only the read's own relation (`holdWays`). It has no `counted` seal and no family
  places, since its bases declare no family. A base that reaches any of these will judge apart from generate until the
  model learns it. Option: export the ladder's rungs and their order as one table that `factSeal`, `keyOf` and the
  model all read, leaving each rung's test to each side.
  The model's point (`pointAt`) also takes a read that binds a field to a value the call gives, which `factSeal`
  refuses as a point. No base's world tells the two apart: no seal shape binds an input at an immutable relation's
  key, and the refusal's kill survived every test, so the model leaves the refusal out until a world reaches it. A
  seal read of that shape in `sealReads` would witness it.
- **NAME-CLASH.** Two concepts share the name `ServedInput`: `live/program.ts`'s public `ServedInput<X>` and
  `packages/grizzle/src/adapter/served/login.ts`'s login input `{login, owned}`. One needs a name of its own.

## 4. Consumers at v1

metis, den and qti-pie are pinned to v1.0.1 with every installation regenerated from scratch. edullm is not: its
`staging` still pins qti-pie from 2026-11-20 (0655c9ee), about 990 qti-pie commits behind, and its own code uses APIs
that grizzle v1 and qti-pie have since removed. The redo, in order:

1. Infrastructure. `packages/qti-pie` gitlink to qti-pie's v1.0.1 commit (ffb90af8), submodules updated recursively.
   `pnpm-workspace.yaml`: add the package `packages/qti-pie/vendor/grizzle/packages/openapi`, add the catalog entries
   qti-pie needs (`@mdn/browser-compat-data`, `mathjax-full`, `mathlive`, `oxc-parser`, `quill`, `quill-delta`,
   `typescript-5.9` as `npm:typescript@5.9.3`), oxfmt to qti-pie's version. `vendor/toolchain` to grizzle's toolchain
   pin (`toolchain-pin:check` requires devtools and testing to match it). `pnpm install` for the lockfile. `turbo.json`:
   a `typecheck` task for each grizzle composite package (grizzle-text, grizzle-engine, grizzle-openapi, grizzle) with
   `dependsOn: ["^typecheck"]`, `outputs: ["types/**"]` and the vendored grizzle `tsconfig.base.json` and
   `tsconfig.json` among its inputs (composite packages typecheck with `-p` against their references' emitted types),
   and `NODE_COMPILE_CACHE` plus `pnpm_config_verify_deps_before_run` in `globalPassThroughEnv`. `package.json`: every
   `turbo run` becomes `toolchain-turbo run` (otherwise the testing workers resolve `packages/qti-pie` as the turbo
   root). After these steps every qti-pie and grizzle package typechecks inside edullm.
2. edullm's own code, about 1,000 type errors across 12 tasks:
   - root `oxlint.config.ts` and `toolchain.config.ts`: the devtools preset exports the types `RestrictedImports` and
     `RestrictedProperty`; rule overrides are `ActiveRules<string>`, so rules oxlint no longer knows must go; `jsPlugin`
     is gone; `toolchain.config.ts` needs `bannedPackages`, and `rejected.rules` changed shape.
   - qti-database (about 480): grizzle removed `Compute`, `pg`, `arm`, `alternatives` and the runtime's
     served and settled forms; pantry's schema is read by property, not index signature; pantry's `keyText`,
     `removeWrite` (author roles only insert) and `db/install.ts` are gone.
   - qti-app (about 275 of its own): `@qti-pie/plate`'s attempt and scoring API is gone (Attempt, attemptOf, begin,
     credit, encode/decode, scoreRecord and the rest); `PostedEntries` is `PostedResponses` from `plate/codec`; plate UI
     props changed (`ItemProps`, `validateResponses` removed, `PciHostFacts` needs `digest`); grizzle handles need
     their `OpenOptions` arguments.
   - learning-commons (about 150): grizzle's `Compute`, the decimal term, `refresh`, `WriteOutcome` and served forms;
     `factsDecoder` is `FactsDecoder`, `bits`/`Bits` are `bit`/`Bit`; the connection config is an Effect; testing/pg's
     `clusterUp` and the `sslRequest` transport are gone.
   - data-infrastructure (about 60), the testing API in sign-in, enrollment, timeback, pipeline and
     retest-loop-analysis (vitest `timeouts` removed, draw generators typed `Steered`, decoders' `runs` removed), and
     chemistry-import (pantry's `keyTextBytes`).
3. Migrations. grizzle v1 refuses edullm's two old-format migration folders,
   `packages/data/qti-database/install/migrations/qti` and `packages/data/learning-commons/migrations/learning_commons`.
   Empty each, run `grizzle generate` for one fresh init, and for each deployed installation (staging, then production)
   run `grizzle uninstall` and `grizzle migrate`. edullm `main` is production and moves only by `pnpm release ship`.

