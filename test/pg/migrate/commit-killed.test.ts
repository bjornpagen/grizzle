/**
 * A migrate whose client is killed before a folder's COMMIT reaches the server rolls that folder back whole, on
 * PostgreSQL 19: the ledger's head stays at the folder before it, complete, and a rerun reaches exactly a clean run's
 * catalog and ledger (commit-killed.fixtures.ts).
 *
 * Each case installs the first version, then migrates to the second through a tap and kills the client at one of two
 * points (killPoints): once the folder's body has answered and before its COMMIT is sent; or while the backend is inside
 * the body's statement, every message the client wrote after it already in the backend's input. The contract is the
 * two-flight commit (wire/batch.ts, with migrate's session sending a file's COMMIT in a flight of its own once its body
 * has answered): the COMMIT never leaves before the body's answers, so the backend meets the end of its input waiting
 * for it and rolls the transaction back. On the single-flight path, where the COMMIT rides the body's flight, the
 * backend holds the COMMIT already and commits whatever the client's end: this property is red there by construction.
 *
 * Oracle: specification, PostgreSQL's (a transaction whose COMMIT never arrives is rolled back at its connection's end)
 * and the ledger's (a folder is recorded in its own transaction): the COMMIT left only after the body's answers; the
 * killed run ends typed; the killed file's transaction rolled back whole (its table absent, no file partial within
 * itself), the ledger's last complete folder the first, the killed folder at most partial between files; the rerun
 * resumes and records both folders, once each, and reaches the fresh install's catalog.
 *
 * A third point, a lost COMMIT reply: the folder's COMMIT reaches the server and applies, the server's answer to it held
 * from the client, then the connection cut: the run is refused FileCommitLost, typed, its outcome unknown to the client,
 * and the rerun, a reconnect, reads what committed from the ledger and records every folder once.
 *
 * Features: each kill point.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type KillPoint, killPoints, runKilled } from "#test/pg/migrate/commit-killed.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A migrate killed before a folder's COMMIT reaches the server rolls the folder back whole, and a rerun is a clean run. */
export const aMigrateKilledBeforeAFoldersCommitReachesTheServerRollsTheFolderBackWholeAndARerunIsACleanRun =
	property.exhaust(
		finite((source) => source.draw(element(killPoints))),
		{
			box: "a two-version installation, its migrate to the second killed between the folder's body and its COMMIT, and inside the body's statement",
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: [...killPoints] satisfies ReadonlyArray<Reached<KillPoint>>,
			check:
				({ caseSubstrate }, c: Case<KillPoint>) =>
				(point) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							c.note(point)
							const run = yield* runKilled(point)
							assert.ok(
								run.hookFired,
								"the fault fired: the backend was seen waiting in the event trigger"
							)
							assert.equal(
								run.commitBeforeAnswers,
								false,
								"the folder's COMMIT leaves only after its body has answered, in a flight of its own (wire/batch.ts two-flight commit)"
							)
							if (point === "between body and COMMIT") {
								assert.ok(
									run.commitHeld,
									"the fault fired at the byte: the client's COMMIT was written while the tap held it, and the cut dropped it"
								)
							}
							if (point === "lost COMMIT reply") {
								assert.ok(
									run.replyLost,
									"the fault fired: the folder's COMMIT applied on the server while its answer was held from the client, then the connection was cut"
								)
								assert.equal(
									run.killed,
									"FileCommitLost",
									"a COMMIT whose answer is lost is refused typed, its outcome unknown to the client, never guessed"
								)
								assert.equal(run.addedAfterKill, true, "the file the lost answer was of committed")
								assert.ok(
									Arr.contains(run.afterKill, defined(run.folders[0], "the first folder")),
									"the ledger, which a reconnect reads, records what committed"
								)
							} else {
								assert.notEqual(
									run.killed,
									"applied",
									"the killed run does not report the folder applied"
								)
								assert.notEqual(
									run.stoppedAfterKill,
									"withinFile",
									"no file stands half-applied after the kill: the killed file's transaction rolled back whole"
								)
								assert.equal(
									run.addedAfterKill,
									false,
									"the killed file's CREATE TABLE rolled back with it"
								)
								assert.deepEqual(
									run.afterKill,
									Arr.take(run.folders, 1),
									"the ledger's last complete folder is the one before the killed folder"
								)
							}
							assert.deepEqual(
								run.afterRerun,
								run.folders,
								"the rerun records every folder once, in order, as a clean run does"
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "a transaction whose COMMIT never reaches the server rolls back at its connection's end, and the ledger records a folder in its own transaction"
			},
			kept: [],
			kills: []
		}
	)
