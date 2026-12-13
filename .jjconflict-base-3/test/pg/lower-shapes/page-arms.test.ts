/**
 * A page of a union of arms bounds each arm by the window's own order and size: qti-pie's Timeback search pages read
 * a kind's entries by two rules (a title's term and an identifier's), and each window past an anchor in a multi-column
 * order (createdAt, ordinal, identifier, at) read each arm's every row past the anchor through its order's index and
 * sorted them above the union, 12.65M rows a window at full size (0.9 to 5.8 s); its first window read each arm's every
 * row of the kind. Under a total order the first k of a union lie among each arm's first k, so each arm walks its order's
 * index from the window's start and stops at k rows (lower/shapes/page/rows.ts pagedRows, compile.ts armsOf).
 *
 * On PostgreSQL 19, a kind's entries searched by two rules and paged in updatedAt order (page-arms.fixtures.ts), the
 * table in each pg_class state, each window run with no advice in force.
 *
 * Oracle: the windows deliver the kind's entries in the order, each once, and the positioned window the entries at its
 * position; outside the states whose plan is a cost (no statistics, a first hundredth's, a table counted empty,
 * page-walk's), each window reads at most each arm's window from each of its seeks, a positioned one its position plus
 * its size.
 *
 * Space: each kind, page size and pg_class state.
 *
 * Features: windows past an anchor; each pg_class state. Each case also reads the window at the position halfway in, as
 * a list's LIMIT and OFFSET ask it, its arms each walking the position plus the size.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ArmsFeature,
	armsGen,
	armsTemplate,
	runArms
} from "#test/pg/lower-shapes/page-arms.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A page of a union of arms reads each arm's own window from the window's start, never every row past it. */
export const aPageOfAUnionOfArmsReadsEachArmsOwnWindowNeverEveryRowPastItsStart = property.exhaust(
	finite(armsGen),
	{
		box: "each kind, page size and pg_class state",
		needs: { stored: Substrate.rolledBack(armsTemplate) },
		situations: [
			"a window past an anchor",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<Reached<ArmsFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const clone = yield* stored
					yield* runArms(clone.value.installed, clone, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the windows' rows the kind's entries in updatedAt order, each once; each window reads at most each arm's own window from each of its seeks, but where its plan is a cost"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/page/compile.ts",
				original: "\t\t\t\tarms: armsOf(kit, shape.rows),\n",
				replacement: "\t\t\t\tarms: [],\n",
				why: "No arm is bounded: each window reads each arm's every row past its start and sorts them above the union, every row of the kind past the anchor."
			}
		]
	}
)
