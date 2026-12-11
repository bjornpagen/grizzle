import { assert } from "@bjornpagen/testing/assert"
/**
 * A containment into a target a write changes, a mutable relation, is the rule judge's at COMMIT (laws/model/plan.ts
 * targetChanges), never its foreign key: PostgreSQL's RESTRICT check of a deleted or re-keyed referenced row is a
 * query its RI code plans and names `x`, which no advice grizzle carries can name, so its pages are the planner's in
 * every statistics state; and its insert check of a PERIOD reference is planned alike. A containment into a closed
 * target keeps its foreign key, whose only check is PostgreSQL 19's direct probe of the referenced key's index at a
 * source row's insert, which no planner chooses. On PostgreSQL 19:
 *
 * - **refusals**: over JudgedContainment (judged-containment.fixtures.ts), T mutable in a unit of its own with its name
 *   a declared key, A(t), B(name), C(t) where live (C mutable) into T where open, and D(t) inside T's unit, each into T,
 *   and F(e) into the closed E; a lawful state written, then one to five writes by direct SQL, each a put of a T, a T
 *   deleted and inserted again at its key, an update of a T's name or openness, a delete of a T, an insert or delete of a
 *   source row or of an E, a put or delete of a C, the judge run after each (SET CONSTRAINTS ALL IMMEDIATE).
 *   Oracle: the laws restated over the state the writes leave, kept apart from PostgreSQL: the transaction refuses
 *   exactly when T's name repeats or a source row names no target fact it meets, under 23503 or 23505; every
 *   containment into T is held by the rule judge, F in E by its foreign key. G(t) where w + 1 = 2 into T(t) where
 *   open + 1 = 2, both sides selected by a computed value, is judged too: each probe reads the selection at the probed
 *   row, where a foreign key read it at its generated law columns.
 * - **budget**: metis's Test, referenced by 20 children's containments, each child keyed (test, k) with a wide k and
 *   a declared key (n, test), the sibling a skip scan reads for test alone: a test deleted with its one row of each
 *   child, the last child's containment selecting both sides by a computed value its every row holds (v + 1 and
 *   test + 1 at least 1), beside 200 tests of 50 rows each, every table in each pg_class state production leaves one
 *   in (never vacuumed, counted empty, analyzed, skewed, large; test/support/advice.ts standIn). The bound, from first
 *   principles:
 *   the delete's check is one probe of each child at the deleted key, an existence read of the child's key (test, k)
 *   at test, one descent of its h pages, root to the leaf holding the victim's entry, which the same transaction
 *   deleted, so the probe reads that row's one heap page and finds it gone; no child row stands, so no probe reads Test
 *   again; and Test's row probe fires once for the deleted row, however many rules read it, PostgreSQL fetching that
 *   row's one heap page for its event. So each child's indexes are read at most h pages and its heap one, and Test's
 *   heap one page and its indexes none: 1 + Σ (h + 1) over the children, read probe by probe off each table's heap and
 *   indexes (pg_stat_get_xact_blocks_fetched). Counted, never
 *   timed. PostgreSQL's own RESTRICT check, counted empty, ties every path at a row and reads the narrower
 *   sibling whole by a skip scan of n: a real Test delete of metis read 7,006 buffers against a bound of 100. Its red,
 *   the twenty foreign keys at 8f821763: 140, 640, 120, 120 and 140 pages never vacuumed, counted empty, analyzed,
 *   skewed and large, each past Σ (h + 1) = 80, PostgreSQL's recheck of the deleted key and its plan of each referencing
 *   read; judged, 80 in every state, each child's key of height 3 descended once and the victim's heap page read: the
 *   bound exactly.
 *
 * Features: each write accepted, each law's refusal, a T replaced at its key under its sources, and each pg_class
 * state.
 */
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	judgedCaseGen,
	type JudgedFeature,
	judgedFeatures,
	judgedTemplate,
	measured,
	pageBound,
	pagesRead,
	referencedTemplate,
	runJudged,
	type StandingSize,
	standingRead,
	standingSizes,
	standingTemplate
} from "#test/pg/laws/judged-containment.fixtures.ts"
import { type PgClassState, pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A containment into a target a write changes is judged at COMMIT and refuses exactly the states that break it, a
 * target deleted, re-keyed or moved out of its side under a source row among them, and one into a closed target is its
 * foreign key.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aContainmentIntoATargetAWriteChangesIsJudgedAtCommitAndRefusesExactlyTheStatesThatBreakIt =
	property.explore(judgedCaseGen, {
		needs: { judged: Substrate.rolledBack(judgedTemplate) },
		situations: judgedFeatures satisfies ReadonlyArray<Reached<JudgedFeature>>,
		check:
			({ judged }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* judged
					yield* runJudged(value, connection, drawn, c)
				}),
		oracle: {
			kind: "second-implementation",
			name: "the laws restated over the state the writes leave: the transaction refuses exactly when T's name repeats or a source row names no target fact it meets"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\tconst lost =\n\t\trule.kind === "contained" &&\n\t\t!(side === "removed" && withdrawnAtSourceKey(rule, relation, proofs))\n\t\t\t? lostRows(rule, relation, side, memo, loc)\n\t\t\t: []\n',
				replacement: "\tconst lost: ReadonlyArray<ProbeRow> = []\n",
				why: "No judged containment probes its sources at the rows its target loses: a T deleted, renamed or closed under a source row commits; the property fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\tif (!targetChanges(d.to)) {\n",
				replacement: "\tif (true) {\n",
				why: "A containment into a mutable target is its foreign key again, whose RESTRICT check PostgreSQL plans: A, B and D in T are native; the property fails at its first case."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\t\t\t: { kind: "judged", rule: probedRuleOf(law, d, unheld), holder: "rows" }\n',
				replacement:
					'\t\t\t: sideReadsAlike(d.from) && sideReadsAlike(d.to) ? { kind: "judged", rule: probedRuleOf(law, d, unheld), holder: "rows" } : unjudgedNative("pred")\n',
				why: "A containment into a mutable target whose side is selected by a computed value is its foreign key again, over the law columns its generated columns compute: G in T is native; the property fails at its first case."
			}
		]
	})

/** A budget case: the pg_class state every table stands in. */
type BudgetFeature = `with every table ${PgClassState}`

/**
 * A delete of a row twenty containments reference reads one descent of each referencing index and the row it held, in
 * every pg_class state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aDeleteOfARowTwentyContainmentsReferenceReadsOneDescentOfEachReferencingIndexInEveryPgClassState =
	property.exhaust(
		finite((s) => s.draw(element(pgClassStates))),
		{
			needs: { referenced: Substrate.rolledBack(referencedTemplate) },
			situations: Arr.map(
				pgClassStates,
				(s): BudgetFeature => `with every table ${s}`
			) satisfies ReadonlyArray<Reached<BudgetFeature>>,
			check:
				({ referenced }, c) =>
				(state) =>
					Effect.gen(function* () {
						const { connection, cluster, database, value } = yield* referenced
						const m = yield* measured(value, { connection, cluster, database }, state)
						const probes = Arr.join(
							Arr.map(
								m.children,
								(p) =>
									`${p.child}: ${String(p.read.index)} index + ${String(p.read.heap)} heap (h ${String(p.height)})`
							),
							"; "
						)
						assert.ok(
							pagesRead(m) <= pageBound(m) &&
								m.test.heap <= 1 &&
								m.test.index === 0 &&
								Arr.every(m.children, (p) => p.read.index <= p.height && p.read.heap <= 1),
							`with every table ${state}: the commit's checks read ${String(pagesRead(m))} pages against 1 + Σ (h + 1) = ${String(pageBound(m))}, Test ${String(m.test.index)} index + ${String(m.test.heap)} heap, past 0 + 1, or a child past one descent h of its key and the victim's heap page; ${probes}`
						)
						c.note(`with every table ${state}`)
					}),
			oracle: {
				kind: "universal",
				name: "bound: Test's row probe fetches its deleted row once, and each child's probe reads one descent of its key, h pages, and the victim's heap page: 1 + Σ (h + 1)"
			},
			box: "every pg_class state, Test referenced by 20 children of 200 tests of 50 rows each beside the one deleted",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original: "\tif (!targetChanges(d.to)) {\n",
					replacement: "\tif (true) {\n",
					why: "A containment into a mutable target is its foreign key again: PostgreSQL rechecks the deleted test's key in Test, and counted empty its RESTRICT check ties every path at a row and reads each child's narrower sibling (n, test) whole by a skip scan of n; the property fails at its first state."
				}
			]
		}
	)

/** A standing budget case: the rows the child holds and the pg_class state both tables stand in. */
type StandingFeature = `a child of ${StandingSize} rows` | `with every table ${PgClassState}`

/**
 * A refused insert of a row its containment finds unmet reads its table at that row's key alone, whatever the table
 * holds, in every pg_class state.
 *
 * - **budget**: StandingChild, an immutable member keyed (test, k), its rows contained in the mutable StandingTest; one
 *   row written whose test stands nowhere, beside 256 or 16,384 rows over 64 tests, every table in each pg_class state.
 *   The bound, from first principles: the row's probe at COMMIT finds its test missing, then checks that the row it
 *   judges still stands with the image it was written with (physical/ddl/rules.ts addRowProbes `standing`), an EXISTS
 *   over the child joined to the probe's one delta row at the child's whole key, one seek of the key's index that
 *   fetches the row; PostgreSQL's fetch of the row for the trigger's event is a fetch by its tuple id, counted by
 *   neither counter. So the commit's checks read the child's one row through its index and none whole, at both sizes:
 *   O(rows written), never O(rows stored). Counted (pg_stat_get_xact_tuples_returned, _fetched), never timed. Its red,
 *   the check as physical/ddl/rules.ts states it, the child first and the delta's unnest second, bound in FROM order at
 *   5bf56107: the child read whole, a sequential scan per probe that a nested loop filters at the key, 257 and 16,385
 *   rows returned; bound as sql/bind.ts drivenOrder binds it, the child a probe of the delta row: none whole, at most
 *   the one row through its key, at both sizes and in every state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aRefusedInsertReadsItsTableAtTheWrittenRowsKeyAloneAtEverySizeInEveryPgClassState =
	property.exhaust(
		finite((s) => [s.draw(element(standingSizes)), s.draw(element(pgClassStates))] as const),
		{
			needs: { standing: Substrate.rolledBack(standingTemplate) },
			situations: [
				...Arr.map(standingSizes, (n): StandingFeature => `a child of ${n} rows`),
				...Arr.map(pgClassStates, (s): StandingFeature => `with every table ${s}`)
			] satisfies ReadonlyArray<Reached<StandingFeature>>,
			check:
				({ standing }, c) =>
				([size, state]) =>
					Effect.gen(function* () {
						const { connection, value } = yield* standing
						const read = yield* standingRead(value, connection, size, state)
						assert.ok(
							read.refused === "23503" && read.whole === 0 && read.indexed <= 1,
							`a child of ${String(size)} rows, every table ${state}: the commit refused under ${String(read.refused)}, past 23503, or its checks read ${String(read.whole)} rows of the child whole, past 0, and ${String(read.indexed)} through an index, past the one row written`
						)
						c.note(`a child of ${size} rows`)
						c.note(`with every table ${state}`)
					}),
			oracle: {
				kind: "universal",
				name: "bound: the row probe's standing check reads the written row at its key, one row through the key's index and none whole, at every size"
			},
			box: "two sizes of the child, 256 and 16,384 rows over 64 tests, each in every pg_class state, one row written whose test stands nowhere",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\tordered: this.#drivenOrder(hoisted, where, here, order),\n",
					replacement: "\t\t\tordered: hoisted,\n",
					why: "A level's entries bound in FROM order: the standing check's child, written before the delta's unnest, has no earlier item to drive it, so it is read whole and a nested loop filters it at the key, every row of the child a probe; the property fails at its first case."
				}
			]
		}
	)
