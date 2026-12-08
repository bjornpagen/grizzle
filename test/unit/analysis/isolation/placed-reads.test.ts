/**
 * The borrow rules place each read of a statement once for every mode it takes (analysis/isolation/seals.ts
 * readsUnder, placedRead, called by analysis/isolation/borrows.ts memberBorrows): the instances of one query CTE at one
 * place, reading one read fact, are one read of the statement, so a member's placed reads hold one for each, and not
 * one for every instance that reads it, the expansion of each query CTE's reads at every arrival. On edullm's qti that
 * expansion held 5,341,042 placed reads and the sites and reasons drawn from them, 1.2 GB of the heap. The work is
 * counted (test/support/kernel/calls.ts): the calls of placedRead.
 *
 * The box: one member of one or two statements, each reading up to one read of its own and one to three instances of
 * one or two queries, each query reading one or two of L, M and F, positively, negated, counted or as an arbitration,
 * each instance binding each read's field k to the call's parameter :k or :n, read by a use at a place among its
 * statement's own reads or by none, beneath no probe; each statement writing one of the relations by an insert, an
 * update or a delete, or none; proven under one installation of no unit and no law, one role granted every change
 * (placed-reads.fixtures.ts). Each member is proven too as its expansion (expansionOf), every used instance's reads
 * reads of its statement's own body.
 *
 * Oracle: a bound read off the expansion: the member places no more reads than its expansion does, every instance's
 * read there a read of its own; and fewer wherever one read of a query CTE takes one mode at two instances (sharedRead,
 * the reads at every instance a use reads, each in its base mode).
 *
 * Features: a read of a query CTE taking one mode at two instances; a case of no such read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	type Drawn,
	drawnGen,
	expansionOf,
	installation,
	memberOf,
	type Situation,
	sharedRead,
	situationAim
} from "#test/unit/analysis/isolation/placed-reads.fixtures.ts"

const situations = [
	"a read of a query CTE taking one mode at two instances",
	"a case of no such read"
] as const satisfies ReadonlyArray<Reached<Situation>>

const placings = {
	file: "packages/engine/src/analysis/isolation/seals.ts",
	name: "placedRead"
} as const

/**
 * The borrow rules place each read of a statement once for every mode it takes, however many instances of its query CTE
 * read it.
 *
 * @limitKind derived
 * @owner test/unit/analysis/isolation/placed-reads.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 15: a case's first query's first read draws each of the four modes alike, so fifteen floor cases
 *   leave one of them undrawn with probability under 4·(3/4)^15 < 0.06, and each case's two proofs are of a member of
 *   at most two statements; steered, one case per situation: its space is aimed (placed-reads.fixtures.ts situationAim),
 *   each steered case reaching the situation its turn aims at by construction, and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const theBorrowRulesPlaceEachReadOfAStatementOnceForEveryModeItTakesHoweverManyInstancesOfItsQueryCteReadIt =
	property.explore(
		steeredAt(drawnGen, {
			"a read of a query CTE taking one mode at two instances": situationAim(
				"a read of a query CTE taking one mode at two instances"
			),
			"a case of no such read": situationAim("a case of no such read")
		}),
		{
			needs: { calls: callCounting },
			budget: { floor: 15, steered: situations.length },
			situations,
			check: (_, c: Case<Situation>) => (drawn: Drawn) =>
				Effect.gen(function* () {
					const [, shared] = yield* callCounts(
						Effect.sync(() => memberBorrows(memberOf(drawn), installation)),
						{ placed: placings }
					)
					const [, flat] = yield* callCounts(
						Effect.sync(() => memberBorrows(expansionOf(drawn), installation)),
						{ placed: placings }
					)
					assert.ok(
						shared.placed <= flat.placed,
						`the member places ${shared.placed} reads, no more than its expansion's ${flat.placed}`
					)
					if (sharedRead(drawn)) {
						assert.ok(
							shared.placed < flat.placed,
							`a read of a query CTE taking one mode at two instances is placed once: ${shared.placed} against the expansion's ${flat.placed}`
						)
						c.note("a read of a query CTE taking one mode at two instances")
					} else {
						c.note("a case of no such read")
					}
				}),
			oracle: {
				kind: "universal",
				name: "a bound: no more placed reads than the expansion's, fewer where a query CTE's read takes one mode at two instances"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/seals.ts",
					original: "\t\t\t\tif (place.cte !== undefined && seen.has(key)) {\n",
					replacement: "\t\t\t\tif (false) {\n",
					why: "Each instance of a query CTE places its reads again: a read taking one mode at two instances is placed twice, as its expansion places it, and the property fails."
				}
			]
		}
	)
