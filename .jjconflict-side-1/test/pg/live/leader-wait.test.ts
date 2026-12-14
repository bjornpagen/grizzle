/**
 * A live candidacy waiting for its installation's leadership holds one session of the server, its replication
 * connection, which waits in the installation's advisory lock (adapter/live/leader.ts candidacy): its ordinary session
 * connects only once the lock is granted.
 *
 * A case installs a drawn live world fresh (test/support/live/harness.ts) and stands its live source on a first layer
 * (test/support/live/standing.ts standingOn), whose candidacy leads; then, the first layer held, stands it on a second
 * layer of the same installation, as a second process does, whose open starts a candidacy of its own, and waits until
 * that candidacy's replication connection waits in the advisory lock (pg_stat_activity: a second walsender of the
 * decoder login, its wait_event `advisory`).
 *
 * Property: then the decoder login holds exactly three client backends, the leader's ordinary session and the two
 * layers' listeners, beside its two walsenders.
 *
 * Oracle: the specification, the candidacy's sessions as leader.ts states them, read off pg_stat_activity.
 *
 * Features: a candidacy waiting.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { leaderWaitCase, leaderWaitGen } from "#test/pg/live/leader-wait.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A candidacy waiting for the leadership holds its replication connection alone. */
export const aCandidacyWaitingForTheLeadershipHoldsItsReplicationConnectionAlone = property.explore(
	leaderWaitGen,
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["a candidacy waiting"] satisfies ReadonlyArray<Reached<"a candidacy waiting">>,
		check:
			({ substrate }, c: Case<"a candidacy waiting">) =>
			(value) =>
				Effect.provideServiceEffect(
					leaderWaitCase(value, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "the candidacy's sessions as leader.ts states them, read off pg_stat_activity"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/leader.ts",
				original:
					"\t\t\tyield* replication.run(running.source.lock)\n\t\t\tconst session = yield* connectSession(connection)\n",
				replacement:
					"\t\t\tconst session = yield* connectSession(connection)\n\t\t\tyield* replication.run(running.source.lock)\n",
				why: "The candidacy connects its ordinary session before it waits in the lock, as leader.ts did, so a waiting candidacy holds an idle backend; the property counts four client backends."
			}
		]
	}
)
