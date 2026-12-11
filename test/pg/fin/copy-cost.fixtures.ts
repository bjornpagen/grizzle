/** What the property of copy-cost.test.ts reads: its schema, its box and the measure of one owner put. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { accumulated, drawn, int8, natural } from "#compiler/public/fields.ts"
import {
	contained,
	counted,
	fin,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { readCost } from "#test/pg/fin/append-cost.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A counted family's owner, whose `v` its members copy. */
const Owner = relation("Owner", { owner: int8, v: int8, size: drawn(natural) }, ["owner"])

/**
 * A counted family's member, a row of its own keyed by its owner first, holding a copy of its owner's `v`: a put of the
 * owner and the copy write of its members lie in the owner's unit, at the key the put binds.
 */
const Item = relation("Item", { owner: int8, id: int8, pv: accumulated(int8, 0n) }, ["owner", "id"])

/**
 * The box's schema: a counted family of a mutable owner whose owner axis carries the owner's `v` into `pv`, each owner
 * and its members one unit.
 */
const build = (name: string) =>
	schema(
		name,
		[Owner, Item],
		[
			counted(on(Item, "owner"), fin(Owner, "size")),
			contained(on(Item, "owner", "pv"), on(Owner, "owner", "v")),
			mutable(Owner),
			mutable(Item),
			unit("Family", { owner: int8 }, "keyed")
		]
	)

type Schema = ReturnType<typeof build>

/** What the property reaches: a put of an owner whose members copy the value it changes. */
export const copyCostFeatures = ["a put of an owner whose members copy its changed value"] as const

export type CopyCostFeature = (typeof copyCostFeatures)[number]

/** The sizes of the written owner's family a put measures at, each twice the one before. */
export const copySizes = [100, 200, 400] as const

/**
 * What one owner put cost, at an owner of `n` members, its every member's copy changed: the pages it read of the
 * owner's and the member's tables and their indexes, its deferred checks fired before its COMMIT, and the rows it
 * updated of each (append-cost.fixtures.ts readCost).
 */
export interface CopyCost {
	readonly n: number
	readonly pages: number
	readonly ownersUpdated: number
	readonly membersUpdated: number
}

export const copyCostText = (c: CopyCost): string =>
	`${c.pages} pages at ${c.n} members (owner rows updated ${c.ownersUpdated}, member rows updated ${c.membersUpdated})`

/**
 * The cost of a put of Owner 1's `v`, from 0 to 1, over its `n` stored members and Owner 2's `n`, on a fresh
 * installation whose tables autovacuum leaves alone: the family stored through one Db, then the put through a Db of its
 * own, whose session reads none of the family's tables before it, so every page counted is the put's and its copy
 * write's. The put's deferred checks, the owner axis's row probes among them, are fired before its COMMIT (SET
 * CONSTRAINTS ALL IMMEDIATE), so they are counted too.
 */
export const copyCostOf = (n: number) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("CopyCost"), "copycost", {
				programs: {},
				writes: { Item: "insert", Owner: "write" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const substrate = yield* Substrate
			yield* Effect.forEach(
				fx.tables,
				(table) =>
					substrate.admin.query(`ALTER TABLE ${table} SET (autovacuum_enabled = false)`, []),
				{ discard: true }
			)
			const stored = yield* Effect.scoped(
				Effect.gen(function* () {
					const db = yield* openFull(fx, S)
					const family = ChangeSet.empty(S)
						.insert(Owner, [
							{ owner: 1n, v: 0n },
							{ owner: 2n, v: 0n }
						])
						.insert(
							Item,
							Arr.map(indices(2 * n), (k) => ({ id: BigInt(k), owner: BigInt(1 + (k % 2)) }))
						)
					const observed = yield* observedChange(db, family, attemptLabel, { kind: "none" })
					return (yield* observed.apply({})).value._tag
				})
			)
			assert.equal(stored, "accepted", `two owners of ${n} members each are stored`)
			const readings: Array<Omit<CopyCost, "n">> = []
			const put = yield* Effect.scoped(
				Effect.gen(function* () {
					const db = yield* openFull(fx, S)
					const observed = yield* observedChange(
						db,
						ChangeSet.empty(S).put(Owner, [{ owner: 1n, v: 1n }]),
						attemptLabel,
						{
							kind: "probe",
							run: (session) =>
								Effect.gen(function* () {
									yield* session.rows("SET CONSTRAINTS ALL IMMEDIATE", [])
									const reading = yield* readCost(session, fx.table("Owner"), fx.table("Item"))
									readings.push({
										pages: reading.pages,
										ownersUpdated: reading.ownersUpdated,
										membersUpdated: reading.membersUpdated
									})
								})
						}
					)
					return (yield* observed.apply({})).value
				})
			)
			assert.equal(
				put._tag,
				"accepted",
				`the put of an owner of ${n} members: ${Formatter.format(put)}`
			)
			const [reading, ...more] = readings
			assert.ok(
				reading !== undefined && more.length === 0,
				"the put is read once before its COMMIT"
			)
			return { n, ...reading } satisfies CopyCost
		})
	)
