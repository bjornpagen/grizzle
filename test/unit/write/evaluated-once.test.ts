/**
 * A write's single statement evaluates each sub-query once under one binding: a sub-query a part of the statement
 * computes, read again under another part's key restriction, is read from that evaluation, never derived again at the
 * keys (lower/shapes/share/statements.ts StatementSharing). qti-pie's presence sign, a put of five relations from the
 * fresh readings of the call's sittings, derived its readings twice and its open visit three times in one statement,
 * 44 index scans for about 15 keyed facts: its stale readings, the readings again under a key the readings themselves
 * give, re-derived the readings at that key inside their own CTE.
 *
 * The box, exhausted: the fresh readings (the readings less the stale, the stale the readings the latest window
 * reaches) read by three members of the write, or by one.
 *
 * Oracle: specification, the visits read twice in the statement, once for the open visit and once for its start, and
 * the suspensions and the latest window once each, however many members read the fresh readings.
 *
 * Features: three members; one member.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { boxGen, type Box, reads, statementsOf } from "#test/unit/write/evaluated-once.fixtures.ts"

/** Each sub-query of a write's single statement is evaluated once, whatever key restriction another part reads it at. */
export const aWritesSingleStatementEvaluatesEachSubQueryOnceWhateverKeyAnotherPartReadsItAt =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: ["three members", "one member"],
		check: (_, k: Case<Box["readers"]>) => (box) =>
			Effect.sync(() => {
				k.note(box.readers)
				const statements = statementsOf(box)
				const sql = Arr.join(
					Arr.map(statements, (s) => s.text),
					"\n"
				)
				assert.deepEqual(
					{
						visit: reads(statements, "visit"),
						suspended: reads(statements, "suspended"),
						latest: reads(statements, "latest"),
						first: reads(statements, "first"),
						stopped: reads(statements, "stopped")
					},
					{ visit: 2, suspended: 1, latest: 2, first: 1, stopped: 1 },
					`${box.readers}: the open visit, its start, its suspension and the latest window each read once\n${sql}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the visits read twice (the open visit and its start), the suspensions and the latest window once each"
		},
		box: "the fresh readings, the readings less the stale (the readings the latest window reaches), read by three members of a write or by one",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/statements.ts",
				original: "\t\t\tnenv.restricted.has(n) && !ncx.readsEvaluation(n)\n",
				replacement: "\t\t\tnenv.restricted.has(n)\n",
				why: "A node a key restriction reaches is derived again at the values whatever the statement already evaluates: the stale readings, read per fresh reading, derive the readings and the open visits again, the visits read six times and the suspensions four."
			}
		]
	})
