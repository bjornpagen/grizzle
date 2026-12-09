/**
 * What a kill population's search (runner.ts killSearched) ends with: a kill only when the witness its finding reports
 * failed with a verdict, that witness its counterexample; a failure when that witness died (a harness failure, never a
 * verdict); and survival only when every witness it ran passed. A witness search runs a whole batch of witnesses before
 * it stops, so a batch can hold a death and a verdict beside each other, and the kill must be the reported witness's
 * own, whatever the others of its batch did.
 *
 * The property exhausts every planting of three witnesses' endings (kill-search.fixtures.ts Planted): the nested search
 * draws witness 0, 1 or 2, and each ends as its planting names. The oracle is the planting itself: the witness the
 * search's report prints, and the verdict and counterexample of a kill, against what that witness was planted to do,
 * and every witness checked passing when the population survived; and a report names the conditions its case ran
 * under, its restorage among them, and a death's defect as it died. The nested search runs under the worker's own
 * runner services (test/support/runner.ts workerCluster) on a seat no witness reads. Features: each result.
 */
import { assert, containsText } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { killSearched } from "#test/support/oracle/runner.ts"
import { OracleSeat } from "#test/support/oracle/seat.ts"
import { workerCluster } from "#test/support/runner.ts"
import {
	type KillSituation,
	plantedGen,
	PlantedVerdict,
	reportedWitnesses,
	showWitness,
	unreadSeat
} from "#test/unit/oracle-runner/kill-search.fixtures.ts"

/** A kill population's search is killed only by the verdict of the witness it reports, and fails when that witness died. */
export const aKillPopulationsSearchIsKilledOnlyByTheVerdictOfTheWitnessItReportsAndFailsWhenThatWitnessDied =
	property.exhaust(finite(plantedGen), {
		needs: { cluster: workerCluster },
		situations: ["survived", "killed", "failed"] satisfies ReadonlyArray<Reached<KillSituation>>,
		check:
			({ cluster }, c: Case<KillSituation>) =>
			(planted) =>
				Effect.gen(function* () {
					const services = yield* cluster
					const checked = new Set<number>()
					const id = `kill-search.test.ts#planted/${Arr.join(planted.endings, ",")}`
					const found = yield* Effect.provideService(
						killSearched(
							id,
							services,
							int(0, 2),
							{
								situations: [],
								budget: { floor: 24, steered: 0 },
								oracle: {
									kind: "specification",
									name: "a kill population planted to end each witness as its value names"
								},
								show: showWitness
							},
							() => (witness) =>
								Effect.suspend(() => {
									checked.add(witness)
									switch (Arr.getUnsafe(planted.endings, witness)) {
										case "passes":
											return Effect.void
										case "verdict":
											return Effect.fail(new PlantedVerdict({ witness }))
										case "dies":
											return Effect.die("the planted witness died")
									}
								}),
							property.explore
						),
						OracleSeat,
						unreadSeat
					)
					const endings = Arr.map(Arr.fromIterable(checked), (w) =>
						Arr.getUnsafe(planted.endings, w)
					)
					c.note(found.kind)
					switch (found.kind) {
						case "survived":
							assert.deepEqual(
								Arr.dedupe(endings),
								["passes"],
								`survived, though it checked witnesses ending ${Arr.join(endings, ", ")}`
							)
							return
						case "killed":
							assert.equal(
								Arr.getUnsafe(planted.endings, found.counterexample),
								"verdict",
								found.report
							)
							assert.equal(found.verdict.witness, found.counterexample, found.report)
							assert.deepEqual(
								reportedWitnesses(found.report),
								[found.counterexample],
								found.report
							)
							containsText(found.report, "restorage: ")
							return
						case "failed": {
							const reported = reportedWitnesses(found.report)
							if (!Arr.isReadonlyArrayNonEmpty(reported) || reported.length > 1) {
								return assert.fail(
									`the failed search's report names no one witness\n${found.report}`
								)
							}
							assert.equal(Arr.getUnsafe(planted.endings, reported[0]), "dies", found.report)
							containsText(found.report, "restorage: ")
							containsText(found.report, "the planted witness died")
							return
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "each planted witness's ending, against what the kill search reports of the witness it names"
		},
		box: "every planting of three witnesses' endings among passing, a verdict and a death",
		kept: [],
		kills: [
			{
				file: "test/support/oracle/runner.ts",
				original:
					'\t\t\t\t\tshow\n\t\t\t\t}),\n\t\t\t\t{ ...inlineRun(id, fnv1a32(id)), reach: "witnesses" }',
				replacement:
					'\t\t\t\t\tshow: ([value]: readonly [S, Conditions]) => spec.show(value)\n\t\t\t\t}),\n\t\t\t\t{ ...inlineRun(id, fnv1a32(id)), reach: "witnesses" }',
				why: "killSearched's witnesses printed by their value alone, as before this property: a report names no conditions, and no kept verdict is the printed case's, so a kill reads as a failure."
			}
		]
	})
