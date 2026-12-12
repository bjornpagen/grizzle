/**
 * A page whose read is filtered key by key, by a test no range of its order's index states, walks that index from its
 * anchor, fenced from the filter (sql/bind.ts Binder `tableEntry` `walk`, `pageWalksPast`): the window's statement reads
 * the walk in a derived table of its own, its equalities and anchor its conditions, its rows in the order under a LIMIT
 * no read reaches, and the filter and the window's ORDER BY and LIMIT above it. Before, Timeback's filtered pages (qti-pie filters.ts
 * filterUpdatedAtDesc: one kind's live keys, each tested by an existence test of its clauses or a pattern of its own
 * row) read the kind unfenced, the generic plan's choice between that walk and a scan of every key of the kind, each
 * tested, sorted under the LIMIT.
 *
 * On PostgreSQL 19, a kind's entries paged latest first (page-filter.fixtures.ts), filtered by an existence test of a
 * metadata value or by a pattern of the identifier, each keeping some third of them, the tables in each pg_class state,
 * each window run with no advice in force.
 *
 * Oracle: a specification: the windows deliver the kind's kept entries latest first, each once; and outside the states
 * whose plan is a cost (no statistics or a first hundredth's, `priced`), each window's generic plan scans the entries by one Index Scan of the order's index (kind, updatedAt, ...), sorts nothing, and reads
 * at most 2 × 3 × (k + 1) entries for a window of k, the rows its walk reads for k kept at a third's share. The priced
 * states are a cost: their plans are recorded, never held, until a walk of one descent a row closes them by
 * construction.
 *
 * Features: each filter, each pg_class state, windows past an anchor.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type FilterFeature,
	filterGen,
	filterTemplate,
	runFilter
} from "#test/pg/lower-shapes/page-filter.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A page filtered key by key delivers the kind's kept entries in its order, each once, and walks its order's index from
 * each window's anchor, the filter above the walk, with no advice in force.
 */
export const aFilteredPageWalksItsOrdersIndexTheFilterAboveTheWalk = property.exhaust(
	finite(filterGen),
	{
		box: "each filter, kind, page size and pg_class state",
		needs: { stored: Substrate.rolledBack(filterTemplate) },
		situations: [
			"an existence test filter",
			"an own pattern filter",
			"a window past an anchor",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<Reached<FilterFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const clone = yield* stored
					yield* runFilter(clone.value.installed, clone, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the windows' rows the kind's kept entries latest first, each once; in the analyzed, large and counted-empty states each window's generic plan with no advice one Index Scan of the (kind, updatedAt, ...) index, no sort, at most 2 × 3 × (k + 1) entries read"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tpageWalksPast(intent, written, enclosing)\n\t\t\t\t\t? {\n",
				replacement:
					"\t\t\t\tpageWalksPast(intent, written, enclosing) &&\n\t\t\t\tfalse\n\t\t\t\t\t? {\n",
				why: "The page reads its kind unfenced, the filter beside the walk: with the table counted empty the generic plan scans the kind, tests every entry and sorts."
			}
		]
	}
)
