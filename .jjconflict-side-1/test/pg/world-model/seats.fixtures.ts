/**
 * What the property of seats.test.ts reads: its space, and the work its counting child runs (kernel/child-counts.ts)
 * over the substrate its case lends it, which realizes worlds turn after turn and counts the drafts and plans their
 * seats cost (worlds/execute/index.ts Seat).
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Layer } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type ChildWork, type ChildCounts } from "#test/support/kernel/child-counts.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { realizeRace } from "#test/support/worlds/execute/index.ts"
import { docsInstall, docsOneShareInstall } from "#test/support/worlds/model/bases/docs.ts"

/**
 * A case of the child's: how many installations it realizes, how many worlds of each one turn holds at once, and
 * whether, once a turn's scope has closed, it leaves a schema behind under each name the turn's worlds stood under,
 * which holds that name past its drop (substrate.ts heldBy). Every case takes two turns, each in a scope of its own:
 * the second is the one a seat serves again, or, under the leftovers, the one that finds every seat's name held.
 */
export type SeatsCase = {
	readonly installs: 1 | 2
	readonly atOnce: 1 | 2
	readonly leftover: boolean
}

/** The turns every case takes. */
export const turns = 2

/**
 * The box: each number of installations and each number of worlds at once with the leftovers and without them, one
 * installation's one world and two installations' two each without, the other two with.
 */
export const seatsCaseGen: Gen<SeatsCase> = element([
	{ installs: 1, atOnce: 1, leftover: false },
	{ installs: 2, atOnce: 2, leftover: false },
	{ installs: 1, atOnce: 2, leftover: true },
	{ installs: 2, atOnce: 1, leftover: true }
] as const)

/**
 * What the child counted and saw: the drafts it made (install-migrate.ts generatedDrafting), its worlds' plans
 * (worldPlanOf) and its fresh installs' catalog images (freshCatalog), the names each turn's worlds stood under, and
 * the names that still hold anything once every turn is done.
 */
export interface SeatsCounted {
	readonly drafts: number
	readonly plans: number
	readonly images: number
	readonly turns: ReadonlyArray<ReadonlyArray<string>>
	readonly held: ReadonlyArray<string>
}

/** The installations the child realizes, the first `installs` of them: two values, as a suite's constants are. */
const installs = [docsInstall, docsOneShareInstall] as const

/** The sites the child counts. */
const sites = {
	drafts: { file: "test/support/install-migrate.ts", name: "generatedDrafting" },
	plans: { file: "test/support/worlds/execute/index.ts", name: "worldPlanOf" },
	images: { file: "test/support/install-migrate.ts", name: "freshCatalog" }
} as const

/**
 * One turn: `atOnce` worlds of each installation realized in one scope, each held while the next is realized, and the
 * names they stand under, read once the scope has closed and every one of them is dropped; then, when the case says so,
 * a schema left under each.
 */
const turn = (c: SeatsCase) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const named = yield* Effect.scoped(
			Effect.forEach(Arr.take(installs, c.installs), (install) =>
				Effect.forEach(Array.from({ length: c.atOnce }), () =>
					Effect.map(realizeRace(install, ordinarySession, 1), (world) => world.names.schema)
				)
			)
		)
		const names = Arr.flatten(named)
		if (c.leftover) {
			yield* Effect.forEach(
				names,
				(name) => substrate.admin.query(`CREATE SCHEMA ${quoteIdent(name)}`, []),
				{
					discard: true
				}
			)
		}
		return names
	})

/** The child's work over the substrate its case lent it: every turn counted, then each name it used dropped. */
const counted = (c: SeatsCase, counts: ChildCounts) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const [named, calls] = yield* counts.sites(
			Effect.forEach(Array.from({ length: turns }), () => turn(c)),
			sites
		)
		const used = Arr.dedupe(Arr.flatten(named))
		const holding = Effect.filter(used, (name) =>
			Effect.map(substrate.heldBy(name), (objects) => objects.length > 0)
		)
		const held = yield* holding
		yield* Effect.scoped(Effect.forEach(used, (name) => substrate.seated(name, Effect.void)))
		const left = yield* holding
		assert.deepEqual(left, [], "every name the child used is dropped as it ends")
		const seen: SeatsCounted = { ...calls, turns: named, held }
		return seen
	})

/** The child's work: its substrate built in the place its case lent it (Substrate.lentLayer), then `counted`. */
export const seatsCounted: ChildWork<SeatsCase> = (c, counts) =>
	Effect.orDie(
		Effect.scoped(
			Effect.gen(function* () {
				const substrate = yield* Layer.build(Layer.fresh(Substrate.lentLayer))
				return yield* Effect.provideContext(counted(c, counts), substrate)
			})
		)
	)

/** Where seats.test.ts's counting child finds its work. */
export const seatsWork = {
	module: "test/pg/world-model/seats.fixtures.ts",
	name: "seatsCounted"
} as const
