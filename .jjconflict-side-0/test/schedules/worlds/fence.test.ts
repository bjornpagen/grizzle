import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	caseGen,
	cases,
	fenced,
	type FenceFeature,
	situations
} from "#test/schedules/worlds/fence.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Worlds schedule: the ledger's fence a Db never waits on a migration, which waits only for the transaction in flight.
 *
 * Its pre-conversion budget: runs cases, coverage cases 4 * cases (test/schedules/worlds/fence.test.ts at d8eed1786).
 */
export const worldsScheduleTheLedgersFenceADbNeverWaitsOnAMigrationWhichWaitsOnlyForTheTransactionInFlight =
	property.explore(caseGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<FenceFeature>>,
		check:
			({ substrate }, c: Case<FenceFeature>) =>
			(fc) =>
				fenced(fc, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the worlds model in the state a running migration leaves, every call answered while the migration waits behind the transaction in flight"
		},
		budget: { floor: Math.ceil(cases / 4), steered: 4 * cases },
		kept: [
			{
				token: ReplayToken(
					"test/schedules/worlds/fence.test.ts#worldsScheduleTheLedgersFenceADbNeverWaitsOnAMigrationWhichWaitsOnlyForTheTransactionInFlight:ff.1:0.1.1.7.1.0.0.2.0.3.0.0.3.1.0.0.0.0.1.1.6.0.4.0.1.0.1.0.1.0.0.0.0.0.2.0.3.0.2.0.1.0.3.0.2.0.0.0.2.0.2.0.1.0.0.0.3.0.0.0.0.0.4.0.4.0.6.0.1.0.6.0.4.0.0.0.7.0.7.0.1.0.1.0.5.0.1.0.2.0.0.0.0.0.0.0.0.0.6.0.2.0.1.0.0.0.1.0.0.0.12.0.1.0.8.0.0.0.2.0.n.0.2.0.u.0.1e.0.1.0.0.0.1.0.2.0.1.0.0.0.1.0.3.0.0.0.0.0.0.0.1.0.2.0.1.0.1.0.0.0.2.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"the case held its worker's owner, its substrate's admin and observer, its psql writer and four sessions of its pools when its world's stored read asked for a ninth connection, past the worker's guessed budget of 8, a pool at its 4-CPU allowance and two sessions widened by its substrate's two, and the case died ConnectionBudgetExhausted before its schedule ran (main 48c44406; test/support/substrate/connections.ts workerConnections)",
				since: "2026-12-07"
			}
		],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: 'fence: emitted(ledgerLock(schema, "ACCESS SHARE", "nowait")),',
				replacement: 'fence: emitted(ledgerLock(schema, "ACCESS SHARE", "wait")),',
				why: "The fence's ledger lock waits: a Db's transaction queues behind the migration's exclusive lock of the ledger instead of meeting StaleSnapshot migrating at once."
			},
			{
				file: "test/support/substrate/connections.ts",
				original: "\treturn Math.floor(admitted / Math.ceil(workers / members))\n",
				replacement: "\treturn testPoolMax + 2\n",
				why: "A worker's connection budget is guessed again, one pool and two sessions (testPoolMax + 2, the guess the kept case died of before each substrate's sessions widened it), where it is the member's share of what it admits (substrate/connections.ts workerConnections): the kept case holds its worker's owner, its substrate's admin and observer, its psql writer and its world's stored read beside its pools' sessions, past the guess at a CPU allowance of 4 or fewer, and dies ConnectionBudgetExhausted before its schedule runs."
			}
		]
	})
