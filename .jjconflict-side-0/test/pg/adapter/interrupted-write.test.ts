/**
 * A Db write's COMMIT rides its statements' flight (adapter/wire/batch.ts runEntered). An interruption while a statement
 * runs cancels it, so the transaction aborts and the COMMIT behind it rolls back: nothing committed, the session
 * evicted, never handed back to the pool. One that comes as the last answer arrives may lose the race to the COMMIT the
 * server already holds: all of the write or none of it committed, never part, the session evicted. One while COMMIT
 * waits on a deferred trigger, every statement answered, cancels nothing: the write waits out its COMMIT, which
 * commits, then ends as its interruption, its session idle and handed back. A flight of which pg would skip a statement is refused before any byte of it is written
 * (batch.ts send, detachedParam), so its COMMIT never commits the rest without it. Each way no backend of the login idles
 * in a transaction, and the next lawful write commits.
 *
 * Each case: a fresh clone's login, a pool of one session, the stopped write, then a lawful write on the pool
 * (interrupted-write.fixtures.ts runInterrupted).
 *
 * Oracle: the stopped write's exit, its session's state once released, the table's rows, the lawful write's answer,
 * and pg_stat_activity.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runInterrupted,
	stops,
	type StopFeature
} from "#test/pg/adapter/interrupted-write.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A Db write stopped in flight commits all of its rows or none and its session is evicted; one stopped while its COMMIT
 * runs waits it out and commits; and the next lawful write commits.
 */
export const aWriteStoppedInFlightCommitsAllOrNothingOneStoppedAtCommitWaitsItOutAndTheNextLawfulWriteCommits =
	property.exhaust(finite(stops), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"stopped while its statements run",
			"stopped once its statements answered",
			"stopped while its COMMIT runs",
			"stopped at a statement pg cannot bind"
		] satisfies ReadonlyArray<Reached<StopFeature>>,
		check:
			({ substrate }, c: Case<StopFeature>) =>
			(stop) =>
				runInterrupted(stop, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the stopped write's exit, its released session's state, the table's rows, the lawful write's answer and pg_stat_activity's backends of the login"
		},
		box: "a Db write on a pool of one session, interrupted while a statement waits on a lock, as its last statement's row arrives, or while its COMMIT waits on a deferred trigger's lock, or failed at a parameter pg cannot serialize, then a lawful write",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					"\tif (detachedParam(pipeline)) {\n\t\tsession.retire()\n\t\treturn Result.fail(new DriverFailure())\n\t}\n",
				replacement: "",
				why: "A flight of which pg skips a statement is written: pg answers the statement with its error and sends the rest, the COMMIT among them, so the write commits its other statements without it."
			}
		]
	})
