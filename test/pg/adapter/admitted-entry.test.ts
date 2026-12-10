/**
 * A Db transaction admitted at its snapshot runs no routine to learn it: its entry reads the ledger head itself, as the
 * login, behind the fence (physical/ddl/ledger.ts snapshotAdmission), and enters the snapshot guard only where that read
 * refuses, the guard then saying why. So the check every Db transaction makes costs a read of one row in a statement it
 * sends anyway, not a SECURITY DEFINER plpgsql call with its settings, its library read and its own query.
 *
 * Each case, on a fresh clone: the real fence and guard in a fresh schema with one complete folder
 * (test/support/flight/model.ts fenceSql), the database counting every statement, nested ones apart, for the sessions
 * opened after (pg_stat_statements); then, on a sealed session opened after, a Db's read or write behind the real
 * prologue, at the ledger's target or at another snapshot; then how many times a statement over the ledger head ran
 * inside a routine, which only the guard's own read is.
 *
 * Oracle: the specification (admitted-entry.fixtures.ts expectedOf): an admitted read or write runs, the guard entered
 * no time; a stale one is refused as StaleSnapshot.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { entryCases, expectedOf, runCase } from "#test/pg/adapter/admitted-entry.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** An admitted Db transaction enters no routine of the snapshot guard; a stale one is refused by it. */
export const anAdmittedDbTransactionEntersNoRoutineOfTheSnapshotGuardAndAStaleOneIsRefusedByIt =
	property.exhaust(finite(entryCases), {
		box: "a framed read and a framed write behind the real prologue, each at the ledger's target or at another snapshot, on a fresh clone's sealed session",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [],
		check:
			({ substrate }) =>
			(x) =>
				runCase(x).pipe(
					Effect.map((ran) => assert.deepEqual(ran, expectedOf(x))),
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "an admitted read or write run whole with the guard entered no time in its transaction, and a read or write at another snapshot refused as StaleSnapshot"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/ledger.ts",
				original:
					"\t\twhens: [{ when: admittedBy[planAdvice](schema, fingerprint), result: lit.bool(true) }],\n",
				replacement: "\t\twhens: [{ when: lit.bool(false), result: lit.bool(true) }],\n",
				why: "Every Db transaction's entry calls the guard again, as before the head was read in the entry: an admitted read or write enters the guard once, and the property fails at its count."
			},
			{
				file: "packages/engine/src/physical/ddl/ledger.ts",
				original:
					"\t\twhens: [{ when: admittedBy[planAdvice](schema, fingerprint), result: lit.bool(true) }],\n",
				replacement: "\t\twhens: [{ when: lit.bool(true), result: lit.bool(true) }],\n",
				why: "The entry admits every Db whatever the head says: a read or write at another snapshot runs against a catalog it was not admitted at, where the property expects StaleSnapshot."
			}
		]
	})
