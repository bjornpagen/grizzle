/**
 * The v1 crossing met by each failure of the PostgreSQL 19 failure matrix, on the QTI-shaped installation drafted
 * before keys at PS-1280's pin (2248ec04, v1-adoption.fixtures.ts installedAtPin), holding data or none, adopted by
 * V1's generate (every login renamed by its declared rename): the run whose first transaction
 * is the crossing (adapter/migrate/apply.ts ledgerPlaces, deploy/diff/relocate.ts), which moves the installation's
 * internals into `__grizzle_<key>` in one transaction.
 *
 * Each case (v1-failures.fixtures.ts runFailure) meets the run with one failure (failureWays): its caller's interrupt
 * while a statement of the crossing waits on a lock a stray transaction holds; a second migrate sent while the first
 * holds the installation's apply lock; an internals schema made by hand before it; or a hand-made index on a client
 * table. It reads every object of the database, with its OID, before and after the run the failure met; then, the
 * failure gone, migrates again, and once more.
 *
 * Oracle: specification. The run the failure met ends as its way states (expectedMet): interrupted, or refused typed,
 * never a defect; where it committed nothing (interrupted, the standing internals schema, the second run's ApplyBusy
 * beside a first that applied) the database's every object stands as before it, OIDs and all; a hand change carries
 * the crossing and every folder and refuses at the drift check after them (Drifted). Once the failure is gone the next
 * run applies whatever is left, and the run after it applies nothing: every folder past the pin's is applied exactly
 * once in all, in order, never twice and never skipped.
 *
 * Features: each way, each with no rows and with rows in every level.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, oneOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { populations } from "#test/pg/migrate/v1-adoption.fixtures.ts"
import {
	expectedMet,
	type FailureWay,
	failureWays,
	runFailure,
	tagOf
} from "#test/pg/migrate/v1-failures.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** The crossing met by a failure ends typed, commits all or nothing, and the runs after it apply every folder exactly once. */
export const theV1CrossingMetByAFailureEndsTypedCommitsAllOrNothingAndTheRunsAfterItApplyEveryFolderExactlyOnce =
	property.exhaust(
		finite((source) => ({
			way: source.draw(element(failureWays)),
			population: source.draw(element(populations))
		})),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
			situations: [...failureWays] satisfies ReadonlyArray<Reached<FailureWay>>,
			box: "the QTI-shaped installation at 2248ec04 holding no rows, and one holding rows in every level, adopted, its crossing met by each way of failing",
			check:
				({ caseSubstrate }, c: Case<FailureWay>) =>
				(drawn) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							c.note(drawn.way)
							const run = yield* runFailure(drawn)
							assertThat(
								tagOf(run.met),
								oneOf(expectedMet(drawn.way)),
								`the run met by ${drawn.way} ends as its way states: ${run.met.kind === "refused" ? run.met.message : run.met.kind}`
							)
							if (drawn.way !== "a hand change" && drawn.way !== "beside a second run") {
								assert.deepEqual(
									run.after,
									run.before,
									`a run met by ${drawn.way} commits nothing: every object of the database stands as before it`
								)
							}
							assert.equal(
								tagOf(run.again),
								"applied",
								`once the failure is gone, a run applies what is left: ${run.again.kind === "refused" ? run.again.message : run.again.kind}`
							)
							assert.equal(
								tagOf(run.rerun),
								"applied",
								`a run once every folder is applied applies nothing and is refused nothing: ${run.rerun.kind === "refused" ? run.rerun.message : run.rerun.kind}`
							)
							assert.deepEqual(
								run.applied,
								run.folders,
								"every folder past the pin's is applied exactly once, in order, across the runs"
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "a migrate's runs commit all of a transaction or none of it, refuse typed, take the apply lock alone, and record each folder once: the ledger's exactly-once rule"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/migrate/apply.ts",
					original: "\t\t\tfailure.failure.sqlstate !== sqlstates.lockNotAvailable\n\t\t) {",
					replacement: "\t\t\tfailure.failure.sqlstate !== sqlstates.deadlockDetected\n\t\t) {",
					why: "The crossing's refused NOWAIT lock is never tried again: the first run beside a second stops at its first 55P03 while the stray holds the ledger, and its crossing never applies."
				}
			]
		}
	)
