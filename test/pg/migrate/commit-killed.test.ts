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
 * killed run ends typed; the ledger holds the first folder alone, complete, no folder partial; the rerun records both
 * folders, once each, and reaches the fresh install's catalog.
 *
 * Features: each kill point.
 */

import { assert } from "@bjornpagen/testing/assert"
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
							assert.equal(
								run.commitBeforeAnswers,
								false,
								"the folder's COMMIT leaves only after its body has answered, in a flight of its own (wire/batch.ts two-flight commit)"
							)
							assert.notEqual(
								run.killed,
								"applied",
								"the killed run does not report the folder applied"
							)
							assert.equal(run.partialAfterKill, false, "no folder stands partial after the kill")
							assert.deepEqual(
								run.afterKill,
								Arr.take(run.folders, 1),
								"the killed folder rolled back whole: the ledger's head at the folder before it, complete"
							)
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
