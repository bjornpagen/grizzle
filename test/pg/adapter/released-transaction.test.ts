/**
 * A pooled session is reused only when its last ReadyForQuery reported no transaction (adapter/wire/session.ts
 * SessionState, wire/pool.ts makePool's release): a Db transaction of several flights (wire/batch.ts runFramedFlights,
 * a write drawn in shares) stopped between two flights, its first flight drained and its transaction open, by an
 * interruption while it draws the next batch or by a defect drawing or reading one, leaves its session to be closed as
 * its lease ends. The server rolls the transaction back as the backend exits, so nothing of the stopped call commits,
 * no backend idles in a transaction holding its row locks and the ledger's lock, and the next lawful call, on a session
 * the pool opens in its place, commits (neon-cutover c-batch#own-1, w-adapter-apply#own-2: the next call on the reused
 * session failed, "permission denied for table __ledger", or with the prologue's role, committed the stopped call's
 * rows with its own).
 *
 * Each case: a fresh clone's login, a pool of one session, the stopped call, then a lawful call on the pool
 * (released-transaction.fixtures.ts runBetweenFlights).
 *
 * Oracle: the session's own state once released, the lawful call's answer, the table's rows, and pg_stat_activity.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	betweenFlights,
	type BetweenFlightsFeature,
	runBetweenFlights
} from "#test/pg/adapter/released-transaction.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A Db transaction stopped between two of its flights leaves its session closed, nothing of it committed, and the next
 * lawful call on the pool commits.
 */
export const aTransactionStoppedBetweenFlightsLeavesItsSessionClosedAndTheNextLawfulCallCommits =
	property.exhaust(finite(betweenFlights), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"stopped: interrupted drawing",
			"stopped: dies drawing",
			"stopped: dies reading"
		] satisfies ReadonlyArray<Reached<BetweenFlightsFeature>>,
		check:
			({ substrate }, c: Case<BetweenFlightsFeature>) =>
			(end) =>
				runBetweenFlights(end, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the released session's state, the lawful call's answer, the table's rows and pg_stat_activity's backends of the login"
		},
		box: "a Db transaction of several flights on a pool of one session, stopped after its first flight by an interruption while it draws the next batch or a defect drawing or reading one, then a lawful call",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\tstanding === "open" && !idle ? "inTransaction" : standing\n',
				replacement: "\tstanding\n",
				why: "A session's state ignores its transaction status: the stopped call's session goes back to the pool open, idle in its transaction, and the lawful call runs inside it."
			}
		]
	})
