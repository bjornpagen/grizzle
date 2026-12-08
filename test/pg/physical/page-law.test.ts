/**
 * The page law keys an arm of an OR read by its arms past its first by the rows its index condition matched
 * (test/pg/physical/page-law.ts `excludesEarlierArms`): those it returns and those its exclusion of the arms before it
 * removed, each a row an earlier arm returned, so the read is held to the sum of each arm's own searches and matches; a
 * GiST search by its candidates (`paidOf`), the rows it returns and those its filter removed, each a leaf entry its
 * descent returned; a scan through a partial index by its own conditions, its index's predicate, which the plan prints
 * none of (`conditioned`); and no other scan is keyed past the rows it returns.
 *
 * - **Property:** over a box of runs PostgreSQL 19.0 measured (page-law.fixtures.ts), the law finds none for an OR's
 *   later arm whose index matches nearly every row the first returned, its exclusion discarding them, none for a GiST
 *   search whose filter, its range's other atom, removes nearly every entry its descent returned, and none for a scan
 *   through a partial index of no condition the plan prints, the outer input of a Hash Join that returns two of its
 *   rows; and for a B-tree's scan whose filter removes the rows its index matched by a condition of its own beside an
 *   exclusion, and for a Seq Scan whose filter is an exclusion alone, each the pages past the rows it returns.
 * - **Oracle:** the specification: each run's problems, stated, from lane G-SERVE's measurements on PostgreSQL 19.0
 *   and lane S-LOWER's of the GiST search and the partial index.
 * - **Box, exhausted:** the five runs.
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
	armProblemsOf
} from "#test/pg/physical/page-law.fixtures.ts"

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
	predicate: []
}

/**
 * Each run's problems under the page law are the ones the specification states: an OR's later arm within the rows its
 * index matched, a GiST search within its candidates, a scan through a partial index keyed by its own conditions, and
 * every other scan within the rows it returns.
 */
export const aLaterArmOfAnOrIsKeyedByTheRowsItsIndexMatchedAGistSearchByItsCandidatesAndNoOtherScanIs =
	property.exhaust(finite(armBox), {
		needs: {},
		situations: armCases satisfies ReadonlyArray<Reached<ArmCase>>,
		check: (_, k: Case<ArmCase>) => (c) =>
			Effect.sync(() => {
				assert.deepEqual(armProblemsOf(c), expected[c], `the page law over ${c}`)
				k.note(c)
			}),
		oracle: {
			kind: "specification",
			name: "each measured run's pages within its own rows, a partial index's scan keyed by its predicate, an OR's later arm's within its matches, a GiST search's within its candidates, stated"
		},
		box: "the runs PostgreSQL 19.0 measured of an OR's later arm, a scan of an exclusion beside a condition of its own, a sweep of an exclusion alone, a GiST search its filter rechecks, and a scan through a partial index the plan prints no condition of",
		kept: [],
		kills: [
			{
				file: "test/pg/physical/page-law.ts",
				original: "\t\t...(excludesEarlierArms(n)\n",
				replacement: "\t\t...(false\n",
				why: "An OR's later arm keyed by the rows it returns alone: its Index Scan of t_e, which reads the 2000 rows the first arm returned to discard them, is refused as reading 112 pages past 44."
			},
			{
				file: "test/pg/physical/page-law.ts",
				original:
					"const matchesOf = (n: PlanNode): number => (n.actualRows + n.rowsRemovedByFilter) * n.actualLoops\n",
				replacement: "const matchesOf = (n: PlanNode): number => n.actualRows * n.actualLoops\n",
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
					"\tArr.some(searchers(n), (s) => Option.exists(s.index, (i) => partial.has(i.toUpperCase())))\n",
				why: "A scan through a partial index conditions nothing the plan prints: the predicate read, an Index Scan of g_p that prints no condition and returns its predicate's 2000 rows, keyed by its Hash Join alone, is refused as reading 135 pages past 12, 2 × (2 searches of 2 levels + 2 rows)."
			}
		]
	})
