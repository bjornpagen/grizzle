/** What slot-failover.test.ts reads: its cases and the case itself. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { admittedIdentifier, identifierOf, identity, liveSlotOf } from "#compiler/core/identity.ts"
import { quoteString } from "#compiler/core/text.ts"
import { leastLive } from "#test/pg/live/slot-wait.fixtures.ts"
import { marked } from "#test/pg/live/text-keys.fixtures.ts"
import { liveRegistrations, worldSurfaces } from "#test/support/live/calls.ts"
import { commitDirectly, fenceStatement } from "#test/support/live/direct.ts"
import { installLive } from "#test/support/live/harness.ts"
import { standingOn } from "#test/support/live/standing.ts"
import { type LiveCase, liveCaseGen, probeAtMember, probeMember } from "#test/support/live/world.ts"
import { clusterPool } from "#test/support/pg.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

/**
 * The slot the leader finds as its first candidacy begins: none, so it makes the slot, or one standing that is no
 * failover slot, made before it by PostgreSQL's own pg_create_logical_replication_slot, whose failover is false unless
 * asked, as a grizzle before failover slots made it.
 */
const founds = ["none", "a slot standing without failover"] as const

export type SlotFailoverFeature = `the leader finds ${(typeof founds)[number]}`

/** A case: the live world installed, and the slot its leader finds. */
interface SlotFailoverCase {
	readonly world: LiveCase
	readonly found: (typeof founds)[number]
}

export const slotFailoverGen: Gen<SlotFailoverCase> = (source) => ({
	world: source.draw(liveCaseGen(leastLive)),
	found: source.draw(element(founds))
})

/** The slots of the case's database, as pg_replication_slots holds them: each one's name and whether it is a failover slot. */
const slotRows =
	"SELECT s.slot_name::text, s.failover::text FROM pg_catalog.pg_replication_slots AS s WHERE s.database = pg_catalog.current_database()"

/**
 * One case (see slot-failover.test.ts): the world installed fresh, its slot made by hand without failover where the
 * case says so, its source stood by the probe read, then a commit after that the probe's subscription hears, and the
 * slots of the database read.
 */
export const slotFailoverCase = (value: SlotFailoverCase, c: Case<SlotFailoverFeature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const live = yield* installLive(value.world, "slot_failover", clusterPool)
			const slot = liveSlotOf(
				identifierOf(identity.liveSource(admittedIdentifier<"schema">(live.installed.schema))),
				live.installed.database
			)
			if (value.found === "a slot standing without failover") {
				yield* substrate.superuser(
					`SELECT pg_catalog.pg_create_logical_replication_slot(${quoteString(slot)}, 'pgoutput')`
				)
			}
			c.note(`the leader finds ${value.found}`)
			yield* Effect.gen(function* () {
				const reached = yield* worldSurfaces(live)
				yield* standingOn(reached.inProcess, probeMember, { params: {}, facts: {} })
				const register = yield* liveRegistrations(live.file, "app", tokenOf({}))
				const probe = yield* register(probeAtMember, { params: { id: 1 }, facts: {} })
				yield* commitDirectly(live.writer, [fenceStatement(live.installed.plan, 1)])
				yield* marked(probe)
			}).pipe(withLayer(live.layer))
			const slots = yield* substrate.superuserRead((rows) => rows(slotRows))
			assert.deepEqual(
				slots,
				[[slot, "true"]],
				"the database holds one slot, the source's, a failover slot"
			)
		})
	)
