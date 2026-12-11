/**
 * A call of megabytes of facts reads back, after its last stratum, every row of a delta carried out of the statement that
 * makes it, on PostgreSQL 19: the statement runs once over every fact of the call and fills the carrier with its rows,
 * so the read-back reads them all (write/readback/deltas.ts carriedStash). qti-pie's `written` over ResponseSnapshot,
 * reduced: responses inserted beside essays whose bodies pass a mebibyte each, and a read-back of the responses added,
 * read with the state the call leaves.
 *
 * Property, per case: the call commits, and `written` holds every response the table holds, each once. Oracle:
 * specification, the stored responses.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runShared,
	type SharedFeature,
	sharedGen,
	sharedTemplate
} from "#test/pg/write/shared-readback/shared-readback.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A call of megabytes of facts reads back every row of its carried delta.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aLargeCallReadsBackEveryRowOfItsCarriedDelta = property.explore(sharedGen, {
	needs: { shared: Substrate.fresh(sharedTemplate) },
	situations: [
		"an essay alone",
		"essays and short responses together"
	] satisfies ReadonlyArray<SharedFeature>,
	check:
		({ shared }, c) =>
		(drawn) =>
			Effect.flatMap(shared, ({ substrate: s, value: generated }) =>
				Effect.provideService(runShared(drawn, generated, c), Substrate, s)
			).pipe(bounded),
	oracle: {
		kind: "specification",
		name: "accepted, written reading back every response the table holds, each once"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/write/shared-readback/shared-readback.test.ts#aLargeCallReadsBackEveryRowOfItsCarriedDelta:3.0:1.0.0.0.0"
			),
			reason:
				"neon-cutover w-adapter-apply#own-1, as qti-pie's essay: one short response and one essay a byte past a mebibyte. At grizzle 823cc5e3 the call was cut in two and each part's family statement set the carried added side's carrier to its own rows, so `written` read back one response of the two the table held",
			since: "2026-12-10"
		}
	],
	kills: []
})
