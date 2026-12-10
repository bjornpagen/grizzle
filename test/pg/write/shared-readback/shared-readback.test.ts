/**
 * A call drawn in shares reads back, after its last stratum, every row of a delta carried out of a statement every share
 * sends, on PostgreSQL 19: each share's run of that statement adds its own rows to the carrier, so the read-back reads
 * the union of every share's, as one execution of every fact would (write/readback/deltas.ts carriedStash). qti-pie's
 * `written` over ResponseSnapshot, reduced: responses inserted beside an essay whose body passes one share of facts, so
 * the call is drawn in shares (adapter/apply/shares.ts drawShares, adapter/apply/run.ts runWriteShares), and a
 * read-back of the responses added, read with the state the call leaves.
 *
 * Property, per case: the call commits, and `written` holds every response the table holds, each once. Oracle:
 * specification, the stored responses. Kill: the carried fill replacing what the carrier holds, so the read-back
 * reads the last share's rows alone.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runShared,
	type SharedFeature,
	sharedGen,
	sharedTemplate
} from "#test/pg/write/shared-readback/shared-readback.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A call drawn in shares reads back every row of its carried delta.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aCallDrawnInSharesReadsBackEveryRowOfItsCarriedDelta = property.explore(sharedGen, {
	needs: { shared: Substrate.fresh(sharedTemplate) },
	situations: [
		"an essay alone past a share",
		"essays and short responses in several shares"
	] satisfies ReadonlyArray<SharedFeature>,
	check:
		({ shared }, c) =>
		(drawn) =>
			Effect.flatMap(shared, ({ substrate: s, value: generated }) =>
				Effect.provideService(runShared(drawn, generated, c), Substrate, s)
			),
	oracle: {
		kind: "specification",
		name: "accepted, written reading back every response the table holds, each once"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/write/shared-readback/shared-readback.test.ts#aCallDrawnInSharesReadsBackEveryRowOfItsCarriedDelta:3.0:1.0.0.0.0"
			),
			reason:
				"neon-cutover w-adapter-apply#own-1, as qti-pie's essay: one short response and one essay a byte past a share, so the call is drawn in two shares, the essay's alone. At grizzle 823cc5e3 each share's family statement set the carried added side's carrier to its own rows, so `written` read back the last share's one response of the two the table held",
			since: "2026-12-10"
		}
	],
	kills: [
		{
			file: "packages/engine/src/write/readback/deltas.ts",
			original: '\t\t\t\t\tnames,\n\t\t\t\t\t"held"\n',
			replacement: '\t\t\t\t\tnames,\n\t\t\t\t\t"nothing"\n',
			why: "Each share's run of the statement carrying the side replaces what its carrier holds, so the read-back after the last stratum reads the last share's rows alone."
		}
	]
})
