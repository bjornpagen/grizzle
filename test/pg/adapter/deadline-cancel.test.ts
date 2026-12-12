/**
 * A Db call's deadline passing is an interruption of its flight, never an end of its connection alone (adapter/wire/
 * batch.ts byDeadline, execute, abandon): the flight is abandoned, a CancelRequest sent for the statement the server
 * runs before the connection is severed, so the statement ends and the transaction's locks, a unit's advisory lock
 * among them, are released when the call ends, and the next call on the pool, waiting on the same lock, is not held.
 *
 * Each case: a fresh clone's login, a pool of one session, a call on the case's clock (TestClock) whose deadline the case
 * passes once the server shows it waiting, then a lawful write on the pool taking the same unit's lock
 * (deadline-cancel.fixtures.ts runPassed).
 *
 * Oracle: the stopped call's exit, pg_stat_activity's state of its backend, the lawful write's answer, the table's rows
 * and pg_stat_activity's backends of the login.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type PassingFeature,
	passings,
	runPassed
} from "#test/pg/adapter/deadline-cancel.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A call whose deadline passes while the server runs it has its statement cancelled at the server and its locks
 * released as it ends, and the next call on the pool, waiting on the same unit's lock, commits.
 */
export const aCallWhoseDeadlinePassesHasItsStatementCancelledAndItsLocksReleasedAndTheNextCallCommits =
	property.exhaust(finite(passings), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"deadline passed at a read's statement",
			"deadline passed at a write's statement",
			"deadline passed at a write's COMMIT"
		] satisfies ReadonlyArray<Reached<PassingFeature>>,
		check:
			({ substrate }, c: Case<PassingFeature>) =>
			(passing) =>
				runPassed(passing, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the stopped call's exit, its backend's pg_stat_activity state, the lawful write's answer, the table's rows and the login's backends idle in a transaction"
		},
		box: "a Db call on a pool of one session holding a unit's advisory lock, its deadline passed while its read's or write's statement sleeps or while its COMMIT waits on a deferred trigger's lock, then a lawful write taking the same lock",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\t\t\t\tEffect.andThen(abandon(session, sent, expiry)),\n",
				replacement: "\t\t\t\t\t\tEffect.andThen(Effect.sync(() => session.destroy())),\n",
				why: "A flight its deadline ends has its connection closed with no CancelRequest: the server runs its statement on, holding the unit's lock, and the next call on the pool waits on that lock until its own deadline."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					"\t\t\treturn failure.failure.sqlstate === sqlstates.queryCanceled ? new FlightTimedOut() : failure\n",
				replacement: "\t\t\treturn failure\n",
				why: "A COMMIT the deadline's own CancelRequest stopped reads as the server's refusal, CommitRefused 57014, though nothing committed and the call only timed out."
			}
		]
	})
