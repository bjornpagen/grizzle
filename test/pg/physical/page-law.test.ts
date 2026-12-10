/**
 * The page law keys an arm of an OR read by its arms past its first by the rows its index condition matched
 * (test/pg/physical/page-law.ts `excludesEarlierArms`): those it returns and those its exclusion of the arms before it
 * removed, each a row an earlier arm returned, so the read is held to the sum of each arm's own searches and matches; a
 * GiST search by its candidates (`paidOf`), the rows it returns and those its filter removed, each a leaf entry its
 * descent returned; a scan through a partial index by its own conditions, its index's predicate, which the plan prints
 * none of (`conditioned`); a B-tree's scan whose filter tests each row against another relation's rows through a
 * SubPlan by the rows the SubPlan tested, each a row its own conditions admitted (`admitted`), so the read is held to
 * the rows an existence test must test; a scan whose filter runs only a SubPlan, conditioning none of its own row, as a
 * whole read (`conditioned`); and no other scan is keyed past the rows it returns.
 *
 * - **Property:** over a box of runs PostgreSQL 19.0 measured (page-law.fixtures.ts), the law finds none for an OR's
 *   later arm whose index matches nearly every row the first returned, its exclusion discarding them, none for a GiST
 *   search whose filter, its range's other atom, removes nearly every entry its descent returned, and none for a scan
 *   through a partial index of no condition the plan prints, the outer input of a Hash Join that returns two of its
 *   rows, and none for a B-tree's scan whose SubPlan, an existence test, removes every row its index matched; and for
 *   a B-tree's scan whose filter removes the rows its index matched by a condition of its own beside an exclusion, for
 *   a Seq Scan whose filter is an exclusion alone, for a B-tree's scan whose filter of its own row removes every row
 *   its index matched, and for one whose condition of its own row removes all but 20 before its SubPlan tests them,
 *   each the pages past the rows its own conditions admit; and for an index walk no condition bounds whose SubPlan
 *   tests every row, the pages past its heap's.
 * - **Oracle:** the specification: each run's problems, stated, from lane G-SERVE's measurements on PostgreSQL 19.0
 *   and lane S-LOWER's of the GiST search, the partial index and the existence tests, lane S-LOWER2's of the walk.
 * - **Box, exhausted:** the nine runs.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ArmCase,
	armBox,
	armCases,
	armProblemsOf,
	measuredCatalog
} from "#test/pg/physical/page-law.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The problems the law finds with each run, by the specification. */
const expected: { readonly [C in ArmCase]: ReadonlyArray<string> } = {
	overlap: [],
	partial: [
		"the partial read: its Index Scan of r5 using t_e read 113 pages, past 44 (a keyed read by its own conditions, 2 × (1 searches of 2 levels + 20 rows))"
	],
	sweep: [
		"the sweep: its Seq Scan of r5 read 109 pages, past 44 (a keyed read by its own conditions, 2 × (1 searches of 2 levels + 20 rows))"
	],
	descent: [],
	predicate: [],
	existence: [],
	waste: [
		"the wasted read: its Index Scan of r1 using t_b read 112 pages, past 4 (a keyed read by its own conditions, 2 × (1 searches of 2 levels + 0 rows))"
	],
	beside: [
		"the existence beside a condition: its Index Scan of r1 using t_b read 112 pages, past 44 (a keyed read by its own conditions, 2 × (1 searches of 2 levels + 20 rows))"
	],
	walk: [
		"the walk: its Index Scan of r1 using t_b read 891 pages, past 109 (a whole read, 1 evaluations of the heap's 109 pages)"
	]
}

/**
 * Each run's problems under the page law are the ones the specification states: an OR's later arm within the rows its
 * index matched, a GiST search within its candidates, a scan through a partial index keyed by its own conditions, a
 * B-tree's scan whose filter runs a SubPlan within the rows the SubPlan tested, and every other scan within the rows it
 * returns.
 */
export const aLaterArmOfAnOrIsKeyedByTheRowsItsIndexMatchedAGistSearchByItsCandidatesAndAnyOtherScanByTheRowsItsOwnConditionsAdmit =
	property.exhaust(finite(armBox), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: armCases satisfies ReadonlyArray<Reached<ArmCase>>,
		check:
			({ substrate }, k: Case<ArmCase>) =>
			(c) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const catalog = yield* measuredCatalog((yield* Substrate).admin.queryValues)
						assert.deepEqual(armProblemsOf(c, catalog), expected[c], `the page law over ${c}`)
						k.note(c)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "each measured run's pages within its own rows, a partial index's scan keyed by its predicate, an OR's later arm's within its matches, a GiST search's within its candidates, an existence test's within the rows its SubPlan tested, stated"
		},
		box: "the runs PostgreSQL 19.0 measured of an OR's later arm, a scan of an exclusion beside a condition of its own, a sweep of an exclusion alone, a GiST search its filter rechecks, a scan through a partial index the plan prints no condition of, a B-tree's scan whose SubPlan removes every row its index matched, the same scan's filter of its own row removing them, and a condition of its own row beside the SubPlan, and an index walk asked every row by its SubPlan alone",
		kept: [],
		kills: [
			{
				file: "test/pg/physical/page-law.fixtures.ts",
				original: '\t"CREATE INDEX IF NOT EXISTS g_r ON app.g USING gist (r)",\n',
				replacement: '\t"CREATE INDEX IF NOT EXISTS g_r ON app.g (r)",\n',
				why: "The catalog the runs are judged over is no longer the one they were measured on: g_r a B-tree, the descent's GiST search is keyed by the 20 rows it returns, and its 163 pages are refused."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "\t\t...(excludesEarlierArms(n)\n",
				replacement: "\t\t...(false\n",
				why: "An OR's later arm keyed by the rows it returns alone: its Index Scan of t_e, which reads the 2000 rows the first arm returned to discard them, is refused as reading 112 pages past 44."
			},
			{
				file: "bench/harness/explain.ts",
				original: "summed([n.returned, n.removedByFilter])",
				replacement: "summed([n.returned])",
				why: "A search's matches without those its filter removed: the overlap's later arm, its Index Scan of t_e, is refused as reading 112 pages past 44, and the descent's Index Scan of g_r as reading 163 past 44."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original:
					"\tOption.exists(n.filter, (filter) => Arr.every(topConjuncts(filter), excludesArm))\n",
				replacement:
					"\tOption.exists(n.filter, (filter) => Arr.some(topConjuncts(filter), excludesArm))\n",
				why: "A filter of an exclusion and a condition of its own keyed as an arm's: the partial read, which discards 1980 rows its index matched by its own condition, passes."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "\tArr.some(searchers(n), (s) => Option.isSome(s.indexCond)) &&\n",
				replacement: "\ttrue &&\n",
				why: "A scan of no index condition keyed as an arm's: the sweep, a Seq Scan of 109 pages for 20 rows, passes."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original:
					"\tArr.some(searchers(n), (s) => Option.exists(s.index, (i) => gist.has(i)))\n\t\t? { rows:",
				replacement: "\tfalse\n\t\t? { rows:",
				why: "A GiST search keyed by the rows it returns, as a B-tree's: the descent's Index Scan of g_r, which returns the 2020 entries `&&` holds for its filter to remove 2000, is refused as reading 163 pages past 44."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "(s) => Option.exists(s.index, (i) => gist.has(i)))\n",
				replacement: "(s) => Option.isSome(s.index))\n",
				why: "The candidates term applied to a B-tree's search, every index's search paying for its matches: the partial read, an Index Scan of t_e's B-tree whose own condition `a % 1000 = 5` removes 1980 of the rows its index matched, passes, where a B-tree's search pays for the rows it returns alone."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original:
					"\tArr.some(searchers(n), (s) => Option.exists(s.index, (i) => partial.has(i)))\n",
				replacement:
					"\tArr.some(searchers(n), (s) => Option.exists(s.index, (i) => partial.has(Str.toUpperCase(i))))\n",
				why: "A scan through a partial index conditions nothing the plan prints: the predicate read, an Index Scan of g_p that prints no condition and returns its predicate's 2000 rows, keyed by its Hash Join alone, is refused as reading 135 pages past 12, 2 × (2 searches of 2 levels + 2 rows)."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: '\t\t: { rows: admitted(n), of: "rows" }\n',
				replacement: '\t\t: { rows: n.returned, of: "rows" }\n',
				why: "A B-tree's scan paying for the rows it returns alone: the existence test, whose SubPlan tests each of the 2000 rows its index matched against app.t's key and removes every one, is refused as reading 112 pages past 4."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "(most, s) => Math.max(most, s.actualLoops))",
				replacement: "(most) => Math.max(most, n.removedByFilter.most))",
				why: "The rows a filter removed paid as rows a SubPlan of it tested: the existence beside a condition, whose condition of its own row, `a % 1000 = 0`, removes 1980 of the rows its index matched before its SubPlan tests the other 20, passes."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original: "\tfiltersOwnRow(n) ||\n",
				replacement: "\tOption.isSome(n.filter) ||\n",
				why: "A filter that runs only a SubPlan conditions the scan's own row: the walk, an Index Scan of t_b no condition bounds whose SubPlan tests each of its 20000 rows, is keyed by the rows its SubPlan tested and passes, where it reads 891 pages past the 109 of its heap."
			}
		]
	})
