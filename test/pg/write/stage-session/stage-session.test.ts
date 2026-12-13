/**
 * A session's later put writes and refuses as a fresh session's put of the same facts: the stages a call copies
 * its inputs into hold that call's rows alone, every row of a call before it gone at its end, accepted or refused
 * (write/program/stages.ts, ON COMMIT DELETE ROWS). Each case: a served Db's pool of one session, a first put of a
 * sitting's responses, lawful or one past the bound Bounded refuses, the delete of its facts, then a second put of other
 * items, lawful or not; beside it, another sitting's first put and delete on one session and its second put on a
 * brand-new one.
 *
 * Oracle: the fresh session's submit, its answer (accepted, or the laws that refused it) and the rows it stored.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	callsGen,
	runCalls,
	stageSessionSituations
} from "#test/pg/write/stage-session/stage-session.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A session's second put answers and writes as a fresh session's put of its facts does. */
export const aSessionsLaterPutWritesAndRefusesAsAFreshSessionsDoes = property.exhaust(
	finite(callsGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: stageSessionSituations,
		check:
			({ substrate }, c) =>
			(calls) =>
				runCalls(calls, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					bounded
				),
		oracle: {
			kind: "postgresql",
			name: "a fresh session's put of the second put's facts: its answer and the rows it leaves"
		},
		box: "a put of three responses, its delete and a put of three more on one session, each put lawful or past Bounded, the last against a fresh session's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `(statement.copy)}) \${heapAccess} ON COMMIT DELETE ROWS\``,
				replacement: `(statement.copy)}) \${heapAccess} ON COMMIT PRESERVE ROWS\``,
				why: "A stage kept past its call's COMMIT: the session's second put copies its rows beside the first put's, and its statements, reading the whole stage, put the first put's facts again after their delete, where a fresh session's put of the same facts leaves them deleted."
			}
		]
	}
)
