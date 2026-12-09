/** What leader-wait.test.ts reads: its cases and the case itself. */

import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import type { Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Deferred, Effect, Fiber, Option } from "effect"
import { leastLive } from "#test/pg/live/slot-wait.fixtures.ts"
import { worldSurfaces } from "#test/support/live/calls.ts"
import { installLive } from "#test/support/live/harness.ts"
import { standingOn } from "#test/support/live/standing.ts"
import { type LiveCase, liveCaseGen, probeMember } from "#test/support/live/world.ts"
import { clusterPool } from "#test/support/pg.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

export const leaderWaitGen: Gen<LiveCase> = liveCaseGen(leastLive)

/**
 * The decoder login's backends in the case's database, by kind: its walsenders, those of them waiting in an advisory
 * lock, and its client backends. The decoder login is the one whose sessions are walsenders.
 */
const decoderBackends = `WITH d AS (SELECT DISTINCT a.usename FROM pg_catalog.pg_stat_activity AS a WHERE a.backend_type = 'walsender' AND a.datname = pg_catalog.current_database())
SELECT
	(SELECT count(*) FROM pg_catalog.pg_stat_activity AS a JOIN d USING (usename) WHERE a.datname = pg_catalog.current_database() AND a.backend_type = 'walsender')::text,
	(SELECT count(*) FROM pg_catalog.pg_stat_activity AS a JOIN d USING (usename) WHERE a.datname = pg_catalog.current_database() AND a.backend_type = 'walsender' AND a.wait_event = 'advisory')::text,
	(SELECT count(*) FROM pg_catalog.pg_stat_activity AS a JOIN d USING (usename) WHERE a.datname = pg_catalog.current_database() AND a.backend_type = 'client backend')::text`

/**
 * One case (see leader-wait.test.ts): the world installed fresh, its source stood on a first layer, held, then on a
 * second, whose candidacy waits in the lock; then the decoder login's client backends counted.
 */
export const leaderWaitCase = (world: LiveCase, c: Case<"a candidacy waiting">) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const live = yield* installLive(world, "leader_wait", clusterPool)
			const stand = Effect.gen(function* () {
				const reached = yield* worldSurfaces(live)
				yield* standingOn(reached.inProcess, probeMember, { params: {}, facts: {} })
			})
			const first = Deferred.makeUnsafe<void>()
			const done = Deferred.makeUnsafe<void>()
			const leading = yield* stand.pipe(
				Effect.andThen(Deferred.succeed(first, undefined)),
				Effect.andThen(Deferred.await(done)),
				withLayer(live.layer),
				Effect.forkChild
			)
			yield* Deferred.await(first)
			const backends = yield* Effect.gen(function* () {
				yield* stand
				const counted = substrate.superuserRead((rows) => rows(decoderBackends))
				return yield* awaitFact(
					counted.pipe(
						Effect.map(([row]) =>
							row?.[0] === "2" && row[1] === "1" ? Option.some(row) : Option.none()
						)
					)
				)
			}).pipe(withLayer(live.layer))
			c.note("a candidacy waiting")
			yield* Deferred.succeed(done, undefined)
			yield* Fiber.join(leading)
			assert.deepEqual(
				backends,
				["2", "1", "3"],
				"a candidacy waiting in the lock holds its replication connection alone: the decoder login's client backends are the leader's session and the two listeners"
			)
		})
	)
