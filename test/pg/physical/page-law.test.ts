/**
 * The page law keys an arm of an OR read by its arms past its first by the rows its index condition matched
 * (test/pg/physical/page-law.ts `excludesEarlierArms`): those it returns and those its exclusion of the arms before it
 * removed, each a row an earlier arm returned, so the read is held to the sum of each arm's own searches and matches;
 * and no other scan is keyed so.
 *
 * - **Property:** over a box of runs PostgreSQL 19.0 measured (page-law.fixtures.ts), the law finds none for an OR's
 *   later arm whose index matches nearly every row the first returned, its exclusion discarding them; and for a scan
 *   whose filter removes the rows its index matched by a condition of its own beside an exclusion, and for a Seq Scan
 *   whose filter is an exclusion alone, each the pages past the rows it returns.
 * - **Oracle:** the specification: each run's problems, stated, from lane G-SERVE's measurements on PostgreSQL 19.0.
 * - **Box, exhausted:** the three runs.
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
	]
}

/**
 * Each run's problems under the page law are the ones the specification states: an OR's later arm within the rows its
 * index matched, and every other scan within the rows it returns.
 */
export const aLaterArmOfAnOrIsKeyedByTheRowsItsIndexMatchedAndNoOtherScanIs = property.exhaust(
	finite(armBox),
	{
		needs: {},
		situations: armCases satisfies ReadonlyArray<Reached<ArmCase>>,
		check: (_, k: Case<ArmCase>) => (c) =>
			Effect.sync(() => {
				assert.deepEqual(armProblemsOf(c), expected[c], `the page law over ${c}`)
				k.note(c)
			}),
		oracle: {
			kind: "specification",
			name: "each measured run's pages within its own rows, or an OR's later arm's within its matches, stated"
		},
		box: "the runs PostgreSQL 19.0 measured of an OR's later arm, a scan of an exclusion beside a condition of its own, and a sweep of an exclusion alone",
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
				original: "\t\t\t\t\t\trows: (n.actualRows + n.rowsRemovedByFilter) * n.actualLoops\n",
				replacement: "\t\t\t\t\t\trows: n.actualRows * n.actualLoops\n",
				why: "An OR's later arm keyed by its returned rows, not its matches: the overlap's Index Scan of t_e is refused as reading 112 pages past 44."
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
			}
		]
	}
)
