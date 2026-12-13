# Neon review: grizzle's test suite: the oracle runner and reference evaluator (call 4 of 8)

Call `tests-oracle.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `test/support/oracle/reference/evaluate.ts (lines 1 to 654; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Internal evaluator and IR structural defects are folded into semantic reference declines (`test/support/oracle/reference/evaluate.ts`: `tupleOf`, `lookup`, `stated`, `literalAt`, `columnAt`, `columnIndex`, `truthOf`)**
   - **Why it matters:** `referenceUnsupported` is the mechanism by which the reference evaluator legitimately declines to judge a query (e.g., `truthOf` on a `Declined` value: *"it refuses to judge the row"*, recorded via `ReferenceObserver.decline`). Yet `evaluate.ts` calls the exact same `referenceUnsupported` for impossible structural/evaluator bugs: `tupleOf` on a short row (literally documented as *"a defect of the evaluator"*, triggered via the side-effect hack `valueAt(row, row.length)`), `lookup` on a missing DAG node/variable, `stated` on a missing column/parameter, `literalAt`/`columnAt` on out-of-bounds indices, and `columnIndex` on a missing heading column. In addition, `truthOf` returns `v === true` for any non-`Declined` value, silently treating a non-boolean type error (e.g. a `bigint` or `string` reaching a predicate) as `false`. This violates `CONTRIBUTING.md` Doctrine #5 (*"A property reports the failure it saw. A harness or setup failure ... is that failure, never folded into the oracle's verdict"*) and `SKILL.md` rules 1 & 3 (distinct failure classes must be distinct typed errors, with no silent fallback). Any evaluator bug or malformed compiler IR DAG silently disguises itself as a legitimate reference decline instead of failing the test.
   - **Concrete change:** Separate semantic declines (`referenceUnsupported`) from structural defects (`EvaluatorDefect`, never caught as a decline by the oracle runner — or use `defined` from `@bjornpagen/testing/assert`, already imported on line 17), collapse `lookup`, `stated`, `literalAt`, and `columnAt` into one generic helper, and enforce boolean/null domain on `truthOf`:
     ```ts
     export class EvaluatorDefect extends Error {
     	readonly _tag = "EvaluatorDefect"
     }

     const defect = (what: string): never => {
     	throw new EvaluatorDefect(what)
     }

     const requirePresent = <T>(value: T | undefined, what: string): T =>
     	value === undefined ? defect(what) : value

     const truthOf = (v: Value): boolean => {
     	if (v instanceof Declined) {
     		referenceUnsupported("a predicate over a declined term's value")
     	}
     	if (v === true) {
     		return true
     	}
     	if (v === false || v === null) {
     		return false
     	}
     	return defect(`non-boolean predicate value: ${typeof v}`)
     }
     ```
     Update `tupleOf`, `columnIndex`, and every `lookup`/`stated`/`literalAt`/`columnAt` call site to use `requirePresent`/`defect`.
   - **What it deletes & prevents:** Deletes `lookup`, `stated`, `literalAt`, `columnAt`, and the `valueAt(row, row.length)` throw-by-side-effect hack in `tupleOf`. Makes it impossible for an evaluator bug, malformed IR DAG, or non-boolean predicate to silently disable the reference oracle by masquerading as a legitimate decline.

> **Verdict: ACCEPTED** (S-TEST, small, P2). lookup, stated, tupleOf, literalAt, columnAt and columnIndex (test/support/oracle/reference/evaluate.ts:473-545) raise ReferenceUnsupported for a missing column or cell, a defect of the evaluator or the DAG, and suites skip ReferenceUnsupported as unsupported (test/support/unit/lower/rewrite/support.ts:295, test/unit/lower/dedup/soundness.fixtures.ts:232), so a rewrite that drops a column is skipped rather than caught. Make these structural failures defects (defined), and truthOf's non-boolean (evaluate.ts:399) too; keep ReferenceUnsupported for semantic declines. At `test/support/oracle/reference/evaluate.ts:481`.

> **Status:** fixed 278f88e9 — lookup, stated, tupleOf, literalAt, columnAt and columnIndex throw a missing column or cell as a defect (defined, assert.fail), and Reference truth reads a predicate through values.ts asBoolean, a non-boolean a defect; ReferenceUnsupported is kept for semantic declines, and reference-faults.test.ts holds each fault a defect, never a refusal or rows.

2. **Soundness bug in symbolic `Declined` identity for sum variants, and leaf variants accepted by `appliedAtoms` (`test/support/oracle/reference/evaluate.ts`: `appliedAtoms`)**
   - **Why it matters:** `appliedAtoms` returns `[]` for `case "variant":`, grouped with `domainCast` and `cond` (whose doc comment doesn't even mention `variant`: *"a conditional and a domain's cast apply nothing their kind and type do not name"*). Unlike `cond` and `domainCast`, two different variant arms of the same sum type share the same `expr.kind` (`"variant"`) and the same `expr.type` (the sum type); only the variant arm's tag distinguishes them. Returning `[]` drops that tag, so two distinct arms wrapping the same declined value (e.g., `Left(d)` and `Right(d)`) receive the **exact same `Declined` identity**, causing the reference evaluator to falsely treat them as equal in `=`, `DISTINCT`, `GROUP BY`, joins, and set operations. Separately, `appliedAtoms` accepts the full `ScalarExpr` union only to throw `referenceUnsupported` at runtime for the four leaf kinds (`column`, `value`, `param`, `literal`), violating `SKILL.md` rule 1 (make illegal states unrepresentable).
   - **Concrete change:** Narrow the parameter type to non-leaf expressions and emit the `"variant"` node's arm/tag field (from `#compiler/ir/expr.ts`):
     ```ts
     type OperationExpr = Exclude<ScalarExpr, { kind: "column" | "value" | "param" | "literal" }>

     const appliedAtoms = (expr: OperationExpr): ReadonlyArray<Atom> => {
     	switch (expr.kind) {
     		case "op":
     			return opAtoms(expr.op)
     		case "cast":
     			return opAtoms(expr.cast)
     		case "closedAt":
     			return [expr.relation, expr.field]
     		case "closedRow":
     		case "closedHas":
     			return [expr.relation]
     		case "call":
     			return [expr.function.name]
     		case "variant":
     			return [expr.tag] // the arm/tag discriminator field on ScalarExpr's "variant" node
     		case "domainCast":
     		case "cond":
     			return []
     	}
     }
     ```
   - **What it deletes & prevents:** Deletes the 4 runtime-refusal leaf arms in `appliedAtoms`. Eliminates false `Declined` equality collisions between distinct arms of the same sum type, and makes passing a leaf `ScalarExpr` to `appliedAtoms` a compile-time error.

> **Verdict: ACCEPTED** (S-TEST, small, P2). appliedAtoms returns [] for a variant expression (test/support/oracle/reference/evaluate.ts:323-326), so a declined term's identity (termOf, evaluate.ts:1313-1340) omits which VariantOp it applies, tag, digest, field(handle, field) or make(handle) (packages/engine/src/ir/expr.ts:610). Two different variant operations over the same operands then get one identity and compare equal. Add the op's kind, handle and field as atoms. At `test/support/oracle/reference/evaluate.ts:323`.

> **Status:** fixed 278f88e9 — variantAtoms names a variant operation's kind, arm and field in a declined term's identity, and reference-faults.test.ts holds two operations over one operand, by each of what tells them apart, two identities.

3. **`referencePatterns()` injects the oracle's regex matcher into lowerings under test and couples the reference evaluator to compiler internals (`test/support/oracle/reference/evaluate.ts`: `referencePatterns`, imports of `AnalyzedPatterns`, `PatternAutomata`, `matchFlags`)**
   - **Why it matters:** `referencePatterns()` constructs a hybrid `PatternAutomata` for *"a lowering under test"* by taking `parse`, `minimal`, `language`, and `judgments` from production `AnalyzedPatterns` (`#compiler/text/refinement.ts`) while overriding `member` and `matches` with the oracle's `patternMember` (`ecmaMatches`, which explicitly *"shares no code with the engine's automata"*). This violates `SKILL.md` rule 3 (*"Tests build the real thing, through the production path"*) and breaks the differential oracle:
     - Any lowering fed `referencePatterns()` never runs the engine's real automata `member`/`matches`, masking bugs and surviving mutants in production regex evaluation during lowering.
     - It supplies the lowering with an internally mixed `PatternAutomata` (engine automata analysis paired with ECMAScript membership) that never exists in production.
     - It pulls `#compiler/text/refinement.ts` into the reference evaluator module even though the reference evaluator itself only needs `patternMember`.
   - **Concrete change:** Delete `referencePatterns()` and remove the `AnalyzedPatterns`, `PatternAutomata`, and `matchFlags` imports from `test/support/oracle/reference/evaluate.ts`. Pass the real production `PatternAutomata` (from `#compiler/scalar/regex/patterns.ts`) to every lowering under test; keep `patternMember` strictly for the reference evaluator.
   - **What it deletes & prevents:** Deletes `referencePatterns()` and 3 compiler-internal imports from `reference/evaluate.ts`. Makes it impossible for lowering tests to bypass production `PatternAutomata.member`/`matches` or run on a non-production hybrid.

> **Verdict: REJECTED**. referencePatterns (test/support/oracle/reference/evaluate.ts:359) is a deliberate seam for the compute unit suites (test/support/unit/compute/support.ts:127), and the engine's own membership automata are held against an ECMAScript oracle separately (test/unit/text/membership.fixtures.ts). It does not make the reference share code with what it checks. At `test/support/oracle/reference/evaluate.ts:359`.

> **Status:** wrong — referencePatterns is a deliberate seam for the compute unit suites (test/support/unit/compute/support.ts), and the engine's membership automata are held against an ECMAScript oracle apart (test/unit/text/membership.fixtures.ts), so the reference shares no code with what it checks.

4. **The reference evaluator imports a compiler logical-analysis pass (`test/support/oracle/reference/evaluate.ts`: line 35 `import { onlyPairsOf } from "#compiler/logical/join-condition.ts"`)**
   - **Why it matters:** The reference evaluator is the independent semantic oracle for the compiler's logical analysis and lowering (`CONTRIBUTING.md`: *"generated schemas, data and queries run through three implementations ... the conservative lowering, the optimized lowering, and the reference evaluator"*). Importing `onlyPairsOf` from `#compiler/logical/join-condition.ts` creates a shared-bug oracle tautology: if `onlyPairsOf` mis-extracts a necessary equi-join pair (e.g., from a disjunction, negation, coercion, or swapped sides), both the compiler's join optimization and the reference evaluator's indexed join drop valid matching rows in lockstep. The reference evaluator should depend only on IR data definitions (`#compiler/ir/*`), never on `#compiler/logical/*`.
   - **Concrete change:** Delete `import { onlyPairsOf } from "#compiler/logical/join-condition.ts"` from `test/support/oracle/reference/evaluate.ts`. Because oracle inputs are intentionally small (`CONTRIBUTING.md` Doctrine #3), either evaluate joins with a direct nested loop or, where indexing is needed for scaled cases, write a minimal independent syntactic extractor in `reference/evaluate.ts` that recognizes only pure top-level `and`-conjunctions of `eq(col(left), col(right))` over `#compiler/ir/expr.ts`.
   - **What it deletes & prevents:** Deletes the oracle's dependency on `#compiler/logical/*`. Eliminates the entire class of shared-bug tautologies where a defect in `#compiler/logical/join-condition.ts` corrupts both the compiler under test and the reference oracle simultaneously.

> **Verdict: ADAPTED** (S-TEST, small, P2). planExistence reads join pairs through onlyPairsOf from #compiler/logical (test/support/oracle/reference/evaluate.ts:40, :824), so a bug there is shared by the lowering and the reference and cancels out. Switch to the independent reading in test/support/reference-props/join-condition.ts:52 and extend oxlint's #compiler/logical ban to test/support/oracle/reference so it cannot return. At `test/support/oracle/reference/evaluate.ts:40`.

> **Status:** fixed 278f88e9 — planExistence reads a join's column pairs through the reference's own test/support/reference-props/join-condition.ts onlyPairsOf, and oxlint's #compiler/logical ban now covers test/support/oracle/reference.

5. **`Layout` and `columnIndex` contradict each other on column lookup (last-wins vs first-wins), and `projectAll` skips column validation on empty relations (`test/support/oracle/reference/evaluate.ts`: `layoutOf`, `columnIndex`, `project`, `projectAll`, `distinctNames`)**
   - **Why it matters:** Three interacting defects stem from `Layout` admitting duplicate column names and `project`/`projectAll` bypassing `Layout`:
     - `layoutOf` constructs `positions = new Map(...)`, where a repeated column name resolves to its **last** index (`RowTuple.get`). `columnIndex` uses `Arr.findFirstIndex`, resolving a repeated name to its **first** index in $O(n)$ time. On any heading with repeated names, `tupleOf` and `project`/`projectAll` read different columns of the exact same `RelationValue`.
     - `distinctNames` (line 548) and the `OccurrencePlan` non-distinct fallback (line 609) exist purely to paper over `Layout` admitting an illegal duplicate-name heading.
     - `projectAll` (lines 540–543) returns `[]` when `rows.length === 0` **before** calling `columnIndex(from, c.name, at)`. A compiler/IR bug emitting a projection onto a nonexistent column silently succeeds whenever the input relation is empty.
     - `project` scans `from` linearly per column per row ($O(|from| \times |to|)$ per row) even though `Layout.positions` already exists.
   - **Concrete change:** Reject duplicate column names once at `layoutOf` (making duplicate-name headings unrepresentable in `Layout`), make `columnIndex`, `project`, and `projectAll` take `Layout` for $O(1)$ lookup via `layout.positions`, and remove the early `rows.length === 0` return in `projectAll` so heading projection is always validated:
     ```ts
     export const layoutOf = (heading: Heading): Layout => {
     	const positions = new Map<string, number>()
     	for (const [i, c] of heading.entries()) {
     		if (positions.has(c.name)) {
     			defect(`duplicate heading column: ${c.name}`)
     		}
     		positions.set(c.name, i)
     	}
     	return { heading, positions }
     }

     export const columnIndex = (layout: Layout, name: string, at: string): number =>
     	requirePresent(layout.positions.get(name), `${at}: a column ${name}`)

     const project = (from: Layout, to: Heading, row: Row, at: string): Row =>
     	Arr.map(to, (c) => valueAt(row, columnIndex(from, c.name, at)))

     const projectAll = (
     	from: Layout,
     	to: Heading,
     	rows: ReadonlyArray<Row>,
     	at: string
     ): ReadonlyArray<Row> => {
     	const index = Arr.map(to, (c) => columnIndex(from, c.name, at))
     	return Arr.map(rows, (row) => Arr.map(index, (i) => valueAt(row, i)))
     }
     ```
     (If any unit test intentionally constructs duplicate headings, unify `columnIndex` onto `layout.positions.get(name)` so `tupleOf` and `project` have one single lookup rule.)
   - **What it deletes & prevents:** Deletes `distinctNames`, the `if (rows.length === 0)` bypass in `projectAll`, the duplicate-name fallback in `OccurrencePlan`, and $O(|from|)$ linear heading scans. Makes first-vs-last column disagreement and empty-relation hiding of broken projections impossible.

> **Verdict: ADAPTED** (S-TEST, small, P3). layoutOf's positions keep a repeated name's last position (test/support/oracle/reference/evaluate.ts:379) while columnIndex finds the first (evaluate.ts:539), and projectAll returns before checking columns on no rows (evaluate.ts:552-562). Refuse a repeated heading name as a defect in layoutOf (dag-validate states it, test/support/oracle/dag-validate.ts:140), read columnIndex through positions, and drop the early return. At `test/support/oracle/reference/evaluate.ts:379`.

> **Status:** fixed 278f88e9 — layoutOf throws a heading naming a column twice as a defect, columnIndex reads layoutOf's positions, and projectAll checks its columns over no row as over rows; reference-faults.test.ts holds both a defect.

6. **`splitRows` silently maps unrecognized/extra heading columns in all 8 arms, ignores empty-result headings, and hardcodes `splitArguments` strings (`test/support/oracle/reference/evaluate.ts`: `splitRows`)**
   - **Why it matters:** Every arm of `splitRows` projects onto `heading` through fallbacks that never validate column names: `numbered` (`tokens`, `pieces`) puts `piece` in any column not named `at`; `rest`, `decodedPath`, `resolvedWithin`, and `srcsetTrail` ignore `c.name` completely (`Arr.map(heading, () => value)`); `splitLast` puts the suffix in any column not named `before`; and `srcset` uses a non-exhaustive `switch (c.name)` with `default: return candidate.descriptor`. Worse, when a split produces 0 rows, `heading` is never checked at all. An IR or compiler bug producing a wrong column name or wrong column count on a `TextSplit` node silently passes the oracle. Separately, `splitRows` hardcodes `"text"`, `"prefix"`, `"base"`, and `"reference"` as raw string literals instead of importing `splitArguments` from `#compiler/ir/rel.ts` (even though line 191's comment cites `ir/rel.ts splitArguments` and line 31 already imports `seriesArguments`), violating `SKILL.md` rule 5 (closed vocabularies live at their owner) and `CONTRIBUTING.md` (derive facts, never copy).
   - **Concrete change:** Import `splitArguments` and the remaining split heading constants from `#compiler/ir/rel.ts`, and replace all 8 ad-hoc heading loops with one up-front bijective column projector validated before evaluating rows:
     ```ts
     const splitProjector = <K extends string>(
     	heading: Heading,
     	expected: ReadonlyArray<K>,
     	at: string
     ): ((fields: Readonly<Record<K, Value>>) => Row) => {
     	if (heading.length !== expected.length) {
     		defect(`${at}: heading width ${heading.length} does not match ${expected.length}`)
     	}
     	const seen = new Set<K>()
     	const keys: ReadonlyArray<K> = Arr.map(heading, (c) => {
     		const match = Arr.findFirst(expected, (k) => k === c.name)
     		if (Option.isNone(match) || seen.has(match.value)) {
     			defect(`${at}: invalid split column ${c.name}`)
     		}
     		seen.add(match.value)
     		return match.value
     	})
     	return (fields) => Arr.map(keys, (k) => fields[k])
     }
     ```
     Each `split.kind` arm builds its projector once with its exact heading constant tuple, reads arguments through `splitArguments`, and maps each output record through the projector.
   - **What it deletes & prevents:** Deletes `numbered`, the non-exhaustive `switch ... default` in `srcset`, all 6 ad-hoc `Arr.map(heading, ...)` projections, and 4 bare argument-name strings. Makes a misnamed, missing, duplicate, or extra `TextSplit` heading column (even on 0-row outputs) and argument-name drift impossible to miss.

> **Verdict: ADAPTED** (S-TEST, small, P3). splitRows (test/support/oracle/reference/evaluate.ts:206-275) fills heading columns by position without checking their names against the split kind's heading, and reads arguments by retyped strings. Check the heading once against the kind's heading constant (packages/engine/src/ir/rel.ts:1189-1218) and read arguments through splitArguments (rel.ts:1162). At `test/support/oracle/reference/evaluate.ts:206`.

> **Status:** fixed 02f8ee3e — splitShape checks a split's heading once against its kind's heading constant, of a split that makes no row as of one that makes rows, and a split's arguments are read through ir/rel.ts splitArguments; reference-faults.test.ts holds a token split under a separator split's heading a defect, of a token and of none.

7. **Unparsed `RelationValue` row-width invariant, split 5-argument `RowIndex`/`candidates` protocol, and duplicated `OccurrencePlan` fields (`test/support/oracle/reference/evaluate.ts`: `RelationValue`, `tupleOf`, `RowIndex`, `indexRows`, `candidates`, `OccurrencePlan`)**
   - **Why it matters:** `RelationValue` is an unchecked plain interface (`{ heading, positions, rows }`) that never validates `row.length === heading.length` at construction. Consequently:
     - `tupleOf` re-checks `row.length < layout.heading.length` on every row (still failing to catch `row.length > layout.heading.length`).
     - `indexRows` takes a redundant `width: number` parameter, allocates two `Option` objects per row (`Arr.get` + `Option.fromUndefinedOr` + `Option.flatMap`), and **silently falls back to `Option.none()` (table scan)** when `row.length < width` instead of reporting the corrupt row.
     - `OccurrencePlan` carries a redundant `width: number` field and duplicates `{ var, index, type }` inside `probe` alongside `bindings` (allowing `probe` to disagree with `bindings`).
     - `RowIndex = Option.Option<ReadonlyMap<Interned, ReadonlyArray<Row>>>` forces `candidates(rows, index, probe, type, identities)` to receive `rows`, `type`, and `identities` separately from `indexRows`, allowing silent mismatch between index build and probe.
     Violates `SKILL.md` rules 1, 2, and 3 (parse at the boundary, never re-validate inside, no fallbacks, no illegal mismatched states).
   - **Concrete change:**
     - Construct every `RelationValue` through one boundary function `relationOf(layout, rows)` verifying `row.length === layout.heading.length` once (throwing `EvaluatorDefect` on `<` or `>`).
     - Replace `RowIndex` + 5-argument `candidates` with a self-contained `ColumnIndex` built from a `RelationValue` and probed with 2 arguments:
       ```ts
       type ColumnIndex =
       	| { readonly kind: "scan"; readonly rows: ReadonlyArray<Row> }
       	| {
       			readonly kind: "indexed"
       			readonly rows: ReadonlyArray<Row>
       			readonly byKey: ReadonlyMap<Interned, ReadonlyArray<Row>>
       			readonly type: ScalarType
       			readonly identities: Identities
       	  }

       const indexColumn = (
       	relation: RelationValue,
       	column: number,
       	identities: Identities
       ): ColumnIndex => {
       	const type = requirePresent(relation.heading[column], `index column ${column}`).type
       	const byKey = new Map<Interned, Array<Row>>()
       	for (const row of relation.rows) {
       		const v = requirePresent(row[column], `row column ${column}`)
       		const key = indexIdentity(v, type)
       		if (key === undefined) {
       			return { kind: "scan", rows: relation.rows }
       		}
       		const token = identities.of(key)
       		const bucket = byKey.get(token)
       		if (bucket === undefined) {
       			byKey.set(token, [row])
       		} else {
       			bucket.push(row)
       		}
       	}
       	return { kind: "indexed", rows: relation.rows, byKey, type, identities }
       }

       const candidates = (index: ColumnIndex, probe: Value): ReadonlyArray<Row> => {
       	if (index.kind === "scan") {
       		return index.rows
       	}
       	const key = indexIdentity(probe, index.type)
       	if (key === undefined) {
       		return index.rows
       	}
       	const token = index.identities.find(key)
       	return token === undefined ? [] : (index.byKey.get(token) ?? [])
       }
       ```
     - Delete `OccurrencePlan.width` and replace `OccurrencePlan.probe: Option.Option<{ var, index, type }>` with `readonly probeIndex: Option.Option<number>` indexing into `bindings` (or partition `bindings` around the probe).
   - **What it deletes & prevents:** Deletes per-row `row.length < width` checks in `tupleOf` and `indexRows`, `OccurrencePlan.width`, duplicated probe metadata, per-row `Option` allocations in `indexRows`, and 3 redundant parameters on `candidates`. Makes ragged rows in `RelationValue`, silent fallback on corrupt rows, and mismatched `rows`/`type`/`identities` between index build and probe impossible.

> **Verdict: ADAPTED** (S-TEST, small, P4). Row width is re-checked per row by tupleOf, indexRows (test/support/oracle/reference/evaluate.ts:574-590) and existenceKeys (evaluate.ts:868), each a different partial check. Validate width once where a RelationValue is built (relation, evaluate.ts:1106-1114) and delete the per-row checks and the width fields that carry them; tests-oracle.7#8 is the same change. At `test/support/oracle/reference/evaluate.ts:574`.

> **Status:** fixed 278f88e9 — relationUnder checks a relation's row width once where it is made, a row of another width a defect, and the per-row checks of tupleOf, indexRows and existenceKeys and their width fields are deleted.

8. **Closed union `RangeOpCode` is split across a non-exhaustive `Set` and an untyped string constant (`test/support/oracle/reference/evaluate.ts`: `rangeAtoms`, `pointAtom`)**
   - **Why it matters:** `RangeOpCode` is a closed vocabulary imported from `#compiler/ir/expr.ts`, yet `evaluate.ts` hardcodes 9 members in `rangeAtoms: ReadonlySet<RangeOpCode>` and a 10th in an unannotated `const pointAtom = "range_contains_elem"`. Violates `SKILL.md` rules 5 & 6 (closed vocabularies and exhaustive dispatch over tags): adding a new `RangeOpCode` in `#compiler/ir/expr.ts` produces no compile error here and silently misses both checks at runtime.
   - **Concrete change:** Replace `rangeAtoms` and `pointAtom` with a single exhaustive `Record<RangeOpCode, "pair" | "point">` (or directly a `Record<RangeOpCode, RangeOpHandler>` mapping every `RangeOpCode` to its evaluator):
     ```ts
     const rangeOpKind: Readonly<Record<RangeOpCode, "pair" | "point">> = {
     	range_overlaps: "pair",
     	range_contains: "pair",
     	range_contained_by: "pair",
     	range_before: "pair",
     	range_after: "pair",
     	range_overleft: "pair",
     	range_overright: "pair",
     	range_adjacent: "pair",
     	range_eq: "pair",
     	range_contains_elem: "point"
     }
     ```
   - **What it deletes & prevents:** Deletes `rangeAtoms` and `pointAtom`. Makes forgetting to handle a new or renamed `RangeOpCode` in `evaluate.ts` a compile-time error.

> **Verdict: ACCEPTED** (S-TEST, small, P4). rangeAtoms is a Set over some RangeOpCodes and pointAtom a lone string (test/support/oracle/reference/evaluate.ts:282-295), so a new range operator is neither an atom nor refused. Make it an exhaustive Record<RangeOpCode, ...>; allen's switch (evaluate.ts:1204-1212) also holds arms such as range_lt that evaluate as range equality, a trap the record would surface. At `test/support/oracle/reference/evaluate.ts:282`.

> **Status:** fixed 02f8ee3e — rangeReadings is an exhaustive record over every RangeOpCode, allen and reachesAllen switch on it, rangeAtoms and pointAtom are deleted, and a range operator of another count than two operands is a defect.

9. **`doubleOf` duplicates PostgreSQL's `float8` cast and diverges on `numeric` overflow/underflow and `Declined` (`test/support/oracle/reference/evaluate.ts`: `doubleOf`)**
   - **Why it matters:** `doubleOf` (`typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : Number(asDecimal(v).text)`) re-implements `integer`/`numeric -> float8` conversion beside `evaluate.ts`'s existing `evaluate`/`coerce` machinery ("one implementation per concept"). Worse, it diverges from PostgreSQL 19's `numeric_float8`: casting a finite `numeric` that overflows `float8` (e.g. `1e400`) or underflows non-zero to `0` (e.g. `1e-400`) raises `22003` (`numeric value out of range`) in PostgreSQL, whereas JS `Number(...)` silently produces `Infinity` or `0`. Passing a `Declined` value also falls into `asDecimal(v)` instead of explicit decline handling.
   - **Concrete change:** Delete the ad-hoc `Number(asDecimal(v).text)` implementation and delegate `doubleOf` to the evaluator's single `float8` cast path (or explicitly handle `Declined`, pass non-finite `Decimal` values directly, and reject finite `Decimal` values whose `Number(...)` overflows to `±Infinity` or underflows non-zero to `0` to match PostgreSQL's `numeric_float8`).
   - **What it deletes & prevents:** Collapses two implementations of `float8` conversion into one and prevents false oracle disagreements on extreme `numeric` values in ordered-set aggregates.

> **Verdict: ADAPTED** (S-TEST, small, P4). doubleOf (test/support/oracle/reference/evaluate.ts:278) is the reference's only numeric-to-float8 conversion, used once by percentile_cont (evaluate.ts:1802-1814), so there is no second cast path to delegate to, and a Declined value already declines through asDecimal (test/support/oracle/reference/values.ts:90-103). The real gap is that Number() turns a finite numeric beyond float8's range into Infinity, or a tiny one into 0, where PostgreSQL raises 22003; decline those in doubleOf. No current drawer reaches it. At `test/support/oracle/reference/evaluate.ts:278`.

> **Status:** fixed 02f8ee3e — doubleOf refuses a finite numeric whose double is infinite, or zero for a nonzero value, where numeric_float8 raises 22003; reference-faults.test.ts holds a percentile_cont over 10^400 and over 10^-400 refused.

10. **Nullable sentinel `descriptorEnd: number | undefined`, 3x duplicated EOF checks, and `position -= 1` rewind hack in `srcsetOf` (`test/support/oracle/reference/evaluate.ts`: `srcsetOf`)**
    - **Why it matters:** The descriptor tokenizer inside `srcsetOf` uses `let descriptorEnd: number | undefined` as a sentinel standing in for returning a position (`SKILL.md` rule 1: no `undefined` meaning absent). Because EOF is handled inside the state `switch` rather than by the loop bound, `c === undefined` is duplicated across all 3 states, and `"after descriptor"` mutates `position -= 1` solely to cancel the trailing `if (descriptorEnd === undefined) { position += 1 }`.
    - **Concrete change:** Extract a pure `descriptorEndOf(input: string, start: number): number` helper whose loop invariant is `position < input.length`:
      ```ts
      const descriptorEndOf = (input: string, start: number): number => {
      	let position = start
      	while (isAsciiWhitespace(input[position])) {
      		position += 1
      	}
      	let state: "in descriptor" | "in parens" | "after descriptor" = "in descriptor"
      	while (position < input.length) {
      		const c = input[position]
      		switch (state) {
      			case "in descriptor":
      				if (isAsciiWhitespace(c)) {
      					state = "after descriptor"
      				} else if (c === ",") {
      					return position
      				} else if (c === "(") {
      					state = "in parens"
      				}
      				break
      			case "in parens":
      				if (c === ")") {
      					state = "in descriptor"
      				}
      				break
      			case "after descriptor":
      				if (!isAsciiWhitespace(c)) {
      					state = "in descriptor"
      					continue
      				}
      				break
      		}
      		position += 1
      	}
      	return position
      }
      ```
    - **What it deletes & prevents:** Deletes `descriptorEnd: number | undefined`, all 3 duplicated `c === undefined` checks, the trailing `if (descriptorEnd === undefined)` guard, and the `position -= 1` rewind. Makes EOF omission in a new state and off-by-one cursor-rewind bugs impossible.

> **Verdict: ACCEPTED** (S-TEST, small, P4). srcsetOf's descriptor tokenizer carries descriptorEnd: number | undefined as its exit flag, checks EOF in each of three states, and rewinds with position -= 1 to cancel the trailing increment (test/support/oracle/reference/evaluate.ts:149-190). Neon's descriptorEndOf helper is behaviour-identical (reconsume becomes continue, EOF the loop bound) and removes the sentinel; keep the comment tying its states to the HTML tokenizer. At `test/support/oracle/reference/evaluate.ts:150`.

> **Status:** fixed 02f8ee3e — descriptorEndOf runs the descriptor tokenizer with the text's end as its loop bound and reconsumption as continue, its doc tying each state to HTML's; the descriptorEnd sentinel and its rewind are deleted.
