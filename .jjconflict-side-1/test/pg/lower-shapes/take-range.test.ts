/**
 * A take ordered by columns ahead of the key its range bounds seeks the range and sorts the rows it matches
 * (sql/bind.ts walksFrom, Binder `#oneAccess`), never walks its order's index past the range. No index of the read
 * both bounds the range and orders the take: a walk of the order's index, the range a skip scan's condition or a filter
 * of each entry it passes, reads h + k pages where the range is wide but up to the whole index where it is selective;
 * the seek reads h + M, M the rows the range matches, within the page law's bound of a scan that returns them, wide or
 * selective, its ceiling M, not k, where the range is wide and the take small. Before, the take walked its order's
 * index and read a selective range's whole index (serving's generated workload at main 77e014cf, a take of Rel0x0 by
 * its field0 and fixed0 at a range of its key: "its Index Only Scan of REL_0_X_0 using
 * __rel_0_x_0_ix_field_0_fixed_0_bool_kvsqsf3w3q read 108 pages, past 4").
 *
 * On PostgreSQL 19, the first item of a range of ids in aisle and price order (take-range.fixtures.ts), its range
 * empty, one id or every id, at two table sizes, in each pg_class state (test/support/advice.ts PgClassState), the read
 * run under its carried advice once the plan laws hold over it.
 *
 * Oracle: a bound, the page law (test/pg/physical/page-law.ts pageLaw): each scan of the read reads at most
 * 2 × (S·h + R) pages, R the rows its own conditions admit, here the rows it returns; and the seek's form, the take's
 * rows sorted.
 *
 * Features: each range, each size, every pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type RangeFeature,
	rangeGen,
	runTakeRange,
	takeRangeTemplate
} from "#test/pg/lower-shapes/take-range.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The first item of a range its order does not lead holds the page law, its range empty, one id or every id: the read
 * seeks the range and sorts what it matches.
 */
export const aTakeOfARangeItsOrderDoesNotLeadSeeksTheRangeWithinThePageLaw = property.exhaust(
	finite(rangeGen),
	{
		box: "each range, table size and pg_class state",
		needs: { stored: Substrate.rolledBack(takeRangeTemplate) },
		situations: [
			"empty range",
			"one id range",
			"every id range",
			"2000 rows",
			"8000 rows",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<Reached<RangeFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const clone = yield* stored
					yield* runTakeRange(clone.value.installed, clone, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "bound: the page law, each scan of the read within 2 × (S·h + R) pages, R the rows it returns, and the take's rows sorted, over an empty range, one id and every id"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\treturn index === undefined || c0 === undefined || !walksFrom(index, ranged)\n",
				replacement: "\t\t\treturn index === undefined || c0 === undefined\n",
				why: "A take walks its order's index whatever key its range bounds: over an empty range of 2,000 items its Index Only Scan of Item using the (aisle, price, id) index reads 12 pages, past 4, its condition on id a skip scan's past the order's columns, which bounds no start."
			}
		]
	}
)
