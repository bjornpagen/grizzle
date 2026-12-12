/**
 * A Db write's COMMIT is written alone, only once every answer of the flight before it came and none refused
 * (adapter/wire/batch.ts runCommitting), and an interruption before or during it evicts the write's session, never
 * handing it back to the pool. So a write stopped before its COMMIT was written commits nothing: interrupted while a
 * statement runs, interrupted once every statement answered and before COMMIT left the host, or failed at a statement
 * pg 8.23 skipped while sending the rest of the flight (query.js prepare); one interrupted while its COMMIT runs commits
 * nothing, its COMMIT cancelled where it waits on a deferred trigger. Each way no backend of the login idles in a transaction, the stopped
 * write's backend exits, and the next lawful write, on a session the pool opens in its place, commits.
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
 * A Db write stopped before its COMMIT was written commits nothing, one interrupted while COMMIT waits has it cancelled,
 * and either way its session is evicted and the next lawful write commits.
 */
export const aWriteStoppedBeforeItsCommitWasWrittenCommitsNothingItsSessionIsEvictedAndTheNextLawfulWriteCommits =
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
					"\tcommitting(transaction)\n\t\t? runCommitting(session, principal, statements, transaction, expiry)\n\t\t: runEntered(session, principal, statements, transaction, expiry)",
				replacement: "\trunEntered(session, principal, statements, transaction, expiry)",
				why: "A write's COMMIT is written with its statements again, in one flight: interrupted once its statements answered, the server runs the COMMIT already in its socket and the stopped write commits its rows, and at a statement pg skipped the rest of the flight commits without it."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\t\t: Effect.sync(() => {\n\t\t\t\t\t\tsession.retire()\n\t\t\t\t\t}).pipe(",
				replacement: "\t\t\t\t: Effect.sync(() => {}).pipe(",
				why: "An interrupted flight's session is not retired: rolled back alone, it reads open, goes back to the pool, and the lawful write runs on the stopped write's backend."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\t\tpg.removeAllListeners("end")\n',
				replacement: "",
				why: "A query pg skipped answers twice, its error and then the end of the Sync pg wrote in its place, which overwrites the error as a result: the write commits its other statements without it and answers as if every one ran."
			}
		]
	})
