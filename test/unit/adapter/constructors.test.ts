import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case as CaseOf, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { transientReason } from "#adapter/errors/execution.ts"
import * as Execution from "#adapter/errors/execution.ts"
import * as Failures from "#adapter/errors/failures.ts"
import { deadlockRefusal, writeOutcome } from "#adapter/outcomes/index.ts"
import { fenceReading, staleOf as evidenced } from "#adapter/wire/batch.ts"
import { leaseRefused, sealRefused } from "#adapter/wire/pool.ts"
import type { WriteOutcome } from "#compiler/live/index.ts"
import {
	adapterBound,
	adviceUnloaded,
	allFeatures,
	invalidSchemaName,
	canonicalOf,
	undefinedFunction,
	constructorCases,
	type Feature,
	outOfOrderOfThree,
	publicBound,
	publiclyBuilt,
	publicReason,
	publicServerError,
	type Reads,
	deadlockOf,
	reportFields,
	staleOf
} from "#test/unit/adapter/constructors.fixtures.ts"

/** The refusals of the fence's lock over the catalog, which its transition read decides (PostgreSQL's errcodes.txt:
 * insufficient_privilege, undefined_table, invalid_schema_name). */
const catalogRefusals: ReadonlyArray<string> = ["42501", "42P01", "3F000"]

/**
 * The public failure and outcome constructors build every failure and outcome exactly as the adapter does, carrying
 * each drawn fact, and the adapter's classifications build the same values.
 *
 * Budget: its suite's count before the conversion (unit/adapter/public-constructors: 1000 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a). Its fixed witnesses hold no deadlock report, so the case a deadlock's kill
 * needs is kept (its kept token, found by the kill's mutant at the runner's budget and shrunk): at TEST_SEED=1 to 5
 * every kill is killed.
 */
export const thePublicFailureAndOutcomeConstructorsBuildEveryFailureAndOutcomeExactlyAsTheAdapterDoesCarryingEachDrawnFactAndTheAdaptersClassificationsBuildTheSameValues =
	property.explore(constructorCases, {
		needs: {},
		situations: allFeatures satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: CaseOf<Feature>) => (drawnCase) =>
			Effect.sync(() => {
				switch (drawnCase.kind) {
					case "report": {
						c.note("report")
						const r = drawnCase.report
						for (const field of reportFields) {
							const value = r[field]
							if (value === "") {
								c.note("report field empty")
							} else if (value !== undefined) {
								c.note("report field given")
							}
						}
						const error = publicServerError(r)
						const deadlock = deadlockOf(error)
						if (deadlock !== undefined) {
							c.note("report deadlock")
						}
						const refused = deadlockRefusal(error)
						assert.deepEqual(
							refused,
							deadlock === undefined
								? undefined
								: new Execution.TransientFailure({ reason: deadlock, error })
						)
						for (const step of ["lock", "guard"] as const) {
							const stale = staleOf(step, error)
							const reading = fenceReading(step, error)
							assert.deepEqual(
								reading.kind === "stale" ? evidenced(reading.evidence) : undefined,
								stale
							)
							assert.equal(
								reading.kind === "unplaced",
								step === "lock" && catalogRefusals.includes(error.sqlstate),
								`${step} ${error.sqlstate}: a catalog refusal of the lock is decided by the transition read, nothing else`
							)
							if (stale === undefined) {
								continue
							}
							c.note("report stale")
							const snapshot = new Execution.StaleSnapshot({
								reason: stale,
								snapshot: drawnCase.snapshot,
								error
							})
							assert.equal<string>(snapshot.snapshot, drawnCase.snapshot)
							assert.equal(snapshot.reason, stale)
							assert.equal(snapshot.error, error)
						}
						const sealed = sealRefused(error)
						const behind = error.sqlstate === invalidSchemaName
						assert.equal(
							sealed._tag,
							behind
								? "SealBehind"
								: error.sqlstate === undefinedFunction
									? "SealUnplaced"
									: error.sqlstate === adviceUnloaded
										? "AdviceUnloaded"
										: "ServerError",
							`the seal's refusal ${error.sqlstate}`
						)
						if (sealed._tag === "SealBehind") {
							c.note("report behind at the seal")
							const surfaced = leaseRefused(drawnCase.snapshot, () => "acquire" as const)(sealed)
							assert.deepEqual(
								surfaced,
								new Execution.StaleSnapshot({
									reason: new Failures.Behind(),
									snapshot: drawnCase.snapshot,
									error
								})
							)
						}
						if (sealed._tag === "SealUnplaced") {
							c.note("report unplaced at the seal")
							const surfaced = leaseRefused(
								drawnCase.snapshot,
								() => "acquire" as const
							)(new Failures.SealAhead({ error: sealed.error }))
							assert.deepEqual(
								surfaced,
								new Execution.StaleSnapshot({
									reason: new Failures.Migrated(),
									snapshot: drawnCase.snapshot,
									error
								})
							)
						}
						return
					}
					case "transient": {
						c.note(`transient ${drawnCase.reason._tag}`)
						const converted = transientReason(drawnCase.reason)
						assert.deepEqual(converted, publicReason(drawnCase.reason))
						assert.ok(publiclyBuilt(converted))
						return
					}
					case "bound": {
						c.note(`bound ${drawnCase.bound._tag}`)
						const converted = adapterBound(drawnCase.bound)
						assert.deepEqual(converted, publicBound(drawnCase.bound))
						assert.ok(publiclyBuilt(converted))
						return
					}
					case "committed": {
						const outcome: WriteOutcome<Reads, string> = writeOutcome(
							drawnCase.counts,
							drawnCase.reads
						)
						c.note(`outcome ${outcome._tag}`)
						assert.ok(Object.isFrozen(outcome))
						const changed = Arr.some(
							Rec.values(drawnCase.counts),
							(count) => count.added !== 0n || count.deleted !== 0n || count.put !== 0n
						)
						switch (outcome._tag) {
							case "accepted":
								assert.ok(changed, "accepted only when some count is nonzero")
								assert.deepEqual(outcome.counts, drawnCase.counts)
								assert.ok(Object.isFrozen(outcome.counts))
								assert.ok(Arr.every(Rec.values(outcome.counts), (count) => Object.isFrozen(count)))
								assert.equal(outcome.reads, drawnCase.reads)
								return
							case "unchanged":
								assert.ok(!changed, "unchanged only when every count is zero")
								assert.equal(outcome.reads, drawnCase.reads)
								return
						}
					}
					case "rejected": {
						c.note("outcome invariant-rejected")
						const rejected = new Execution.InvariantRejected({
							refused: drawnCase.refused,
							witness: drawnCase.witness
						})
						if (outOfOrderOfThree(drawnCase.refused)) {
							c.note("outcome invariant-rejected of three laws or more out of canonical order")
						}
						assert.deepEqual(
							{ refused: rejected.refused, witness: rejected.witness },
							{ refused: canonicalOf(drawnCase.refused), witness: drawnCase.witness }
						)
						return
					}
					case "outside": {
						c.note("outcome outside-world")
						const outside = new Execution.OutsideWorld({ relation: drawnCase.relation })
						assert.equal(outside.relation, drawnCase.relation)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "each constructor carries its facts as given, and the adapter's classification of the same facts is the public value"
		},
		budget: { floor: 250, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/adapter/constructors.test.ts#thePublicFailureAndOutcomeConstructorsBuildEveryFailureAndOutcomeExactlyAsTheAdapterDoesCarryingEachDrawnFactAndTheAdaptersClassificationsBuildTheSameValues:-:0.0.0.0.0.0.0.0.0.0.0.0.1.0"
				),
				reason:
					"a deadlock (40P01) a report must read as Deadlock, which its suite's old 1,000 cases reached and its fixed witnesses do not",
				since: "2026-11-16"
			},
			{
				token: ReplayToken(
					"test/unit/adapter/constructors.test.ts#thePublicFailureAndOutcomeConstructorsBuildEveryFailureAndOutcomeExactlyAsTheAdapterDoesCarryingEachDrawnFactAndTheAdaptersClassificationsBuildTheSameValues:-:4.0.1.0.1.0.1.0.2.0.1.0.1.0.1.0.0.1.0.1.0.2.0.1.1.1.1.1.1.2.0.1.0.1.0.1.0.2.1.0.0.1.0.1.0.1.0.0.1.0.1.0.0.0.0"
				),
				reason:
					"a refusal of three laws assembled out of canonical order, every [~a, ~b, ~a]: the outcome names them [~a, ~a, ~b], by identity in code point order (Bjorn's canonical-order ruling), which qti-pie's pantry and ledger tests sorted by hand",
				since: "2026-11-25"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: "\t\t\t? new SealBehind({ error: failure })\n",
				replacement: "\t\t\t? failure\n",
				why: "The seal refused for the internals schema absent is the server's error, which the lease dies on: every call of a Db opened before its installation's migration fails as a defect, never StaleSnapshot Behind."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: "\t\t\t\t? new SealUnplaced({ error: failure })\n",
				replacement: "\t\t\t\t? failure\n",
				why: "The seal refused for its function absent from an internals schema that stands is the server's error, which the lease dies on: no read of the installation's layout runs, and a Db neither waits out an installation behind it nor fences on one migrated past it."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original:
					"\t\t\t\t\t? new StaleSnapshot({ reason: new Migrated(), snapshot, error: refusal.error })\n",
				replacement:
					"\t\t\t\t\t? new StaleSnapshot({ reason: new Behind(), snapshot, error: refusal.error })\n",
				why: "An installation migrated past the served file's layout surfaces as Behind, which a caller retries until its deadline though no retry of this image serves, where Migrated fences it."
			},
			{
				file: "packages/grizzle/src/adapter/errors/failures.ts",
				original:
					'const said = (field: ReportedText): ReportedText =>\n\tfield._tag === "Said" && field.text === "" ? unsaid : field\n',
				replacement: "const said = (field: ReportedText): ReportedText => field\n",
				why: "An empty report field is kept as one that says something."
			},
			{
				file: "packages/grizzle/src/adapter/outcomes/index.ts",
				original: "\t\t? new TransientFailure({ reason: new Deadlock(), error })\n",
				replacement: "\t\t? undefined\n",
				why: "40P01 is read as no transient failure: a deadlock's victim fails as a server error the caller does not retry."
			},
			{
				file: "packages/grizzle/src/adapter/witness/classify.ts",
				original:
					"): Arr.NonEmptyReadonlyArray<L> => Arr.sort(laws, (a: L, b: L) => compareCodePoints(a.id, b.id))\n",
				replacement: "): Arr.NonEmptyReadonlyArray<L> => laws\n",
				why: "A refusal's laws leave in the order they were assembled in, PostgreSQL's or the host's, not by their identities: a refusal of laws drawn out of order names them out of order."
			}
		]
	})
