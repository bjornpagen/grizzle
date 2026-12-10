/** What slot-invalidated.test.ts reads: its cases and the case itself. */

import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import type { Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { leastLive } from "#test/pg/live/slot-wait.fixtures.ts"
import { worldSurfaces } from "#test/support/live/calls.ts"
import { installLive } from "#test/support/live/harness.ts"
import { standingOn } from "#test/support/live/standing.ts"
import { type LiveCase, liveCaseGen, probeMember } from "#test/support/live/world.ts"
import { clusterPool } from "#test/support/pg.ts"
import { Substrate, type TextRows } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

export const slotInvalidatedGen: Gen<LiveCase> = liveCaseGen(leastLive)

/** The installation's slot in the case's database, as pg_replication_slots holds it: whether it is active, and why it was invalidated, empty where it was not. */
const slotRow =
	"SELECT s.active::text, coalesce(s.invalidation_reason, '') FROM pg_catalog.pg_replication_slots AS s WHERE s.database = pg_catalog.current_database()"

/**
 * One case (see slot-invalidated.test.ts): the world installed fresh and its source stood, the layer released, the
 * slot invalidated by the idle timeout, then the source stood again on a fresh layer, and the slot valid.
 */
export const slotInvalidatedCase = (world: LiveCase, c: Case<"a slot invalidated">) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const live = yield* installLive(world, "slot_invalidated", clusterPool)
			const stand = Effect.gen(function* () {
				const reached = yield* worldSurfaces(live)
				yield* standingOn(reached.inProcess, probeMember, { params: {}, facts: {} })
			}).pipe(withLayer(live.layer))
			yield* stand
			const slot = substrate.superuserRead((rows) => rows(slotRow))
			/** The slot's row once `holds` holds of it: the fact a case waits for. */
			const slotWhere = (read: typeof slot, holds: (row: TextRows[number]) => boolean) =>
				awaitFact(
					read.pipe(
						Effect.map(([row]) =>
							row !== undefined && holds(row) ? Option.some(row) : Option.none()
						)
					)
				)
			yield* slotWhere(slot, (row) => row[0] === "false")
			const reload = substrate.superuser("SELECT pg_catalog.pg_reload_conf()")
			yield* Effect.acquireRelease(
				substrate
					.superuser("ALTER SYSTEM SET idle_replication_slot_timeout = 1")
					.pipe(Effect.andThen(reload)),
				() =>
					substrate
						.superuser("ALTER SYSTEM RESET idle_replication_slot_timeout")
						.pipe(Effect.andThen(reload))
			)
			yield* slotWhere(
				substrate.superuser("CHECKPOINT").pipe(Effect.andThen(slot)),
				(row) => row[1] === "idle_timeout"
			)
			c.note("a slot invalidated")
			yield* stand
			const after = yield* slot
			assert.deepEqual(
				Arr.map(after, (row) => row[1]),
				[""],
				"the leader made the slot again: one slot, valid"
			)
		})
	)
