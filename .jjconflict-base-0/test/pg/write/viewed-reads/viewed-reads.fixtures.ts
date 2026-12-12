/** What the property of viewed-reads.test.ts reads: its schema, its role, its box, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openDb,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A fruit by its id, and its size: ripe where its size is above 0. */
const Fruit = relation("Fruit", { id: int8, size: int8 }, ["id"])

/**
 * A sheet a call writes: each fruit it reads as ripe. A stratum orders the actions no key orders by relation
 * (write/frontend/schedule.ts canonicalActionOrder), so Crate's statement runs before Fruit's, Tray's after them.
 */
const Crate = relation("Crate", { id: int8 }, ["id"])
const Tray = relation("Tray", { id: int8 }, ["id"])

/** Fruit and the two sheets, all mutable, each under the unit of its id. */
const build = (name: string) =>
	schema(
		name,
		[Fruit, Crate, Tray],
		[unit("Row", { id: int8 }, "keyed"), mutable(Fruit), mutable(Crate), mutable(Tray)]
	)

type Schema = ReturnType<typeof build>

/**
 * The role `writer` over `base`, in a login of its own: it holds Fruit whole, both sheets, Ripe, a query entry of the
 * ripe fruits, and RipeIds, one of their ids alone, each a view reading Fruit; it inserts into the sheets and writes
 * Fruit. RipeIds's view projects its rows past the filter, so its definition, lowered apart from any statement that
 * reads it, names more sources than Ripe's, as that statement names its own.
 */
const worldOf = (base: Schema) => {
	const ripe = query(base).rule((r) => {
		const { id, size } = v(Fruit, "fruit")
		return r.match(Fruit, { id, size }).where(Logic.gt(size, 0n)).find({ id, size })
	})
	const ripeIds = query(base).rule((r) => {
		const { id, size } = v(Fruit, "fruit")
		return r.match(Fruit, { id, size }).where(Logic.gt(size, 0n)).find({ id })
	})
	const writer = role(
		base,
		"writer",
		{ Fruit, Crate, Tray, Ripe: ripe, RipeIds: ripeIds },
		{ writes: { Crate: "insert", Tray: "insert", Fruit: "write" }, contexts: [], scope: {} }
	)
	return {
		writer,
		writers: login(base, "writers", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: []
		})
	}
}

type Writer = ReturnType<typeof worldOf>["writer"]

/**
 * A case: what the sheet's insertion reads the ripe fruits through, the role's query entry Ripe, or RipeIds, the ids
 * alone, each a view over Fruit, or Fruit itself, filtered as Ripe filters it; and which sheet the call writes, Tray,
 * whose statement runs after the stratum's writes of Fruit, or Crate, whose runs before them.
 */
interface ViewedCase {
	readonly reader: "the entry" | "the projected entry" | "the relation"
	readonly sheet: "after the writes" | "before the writes"
}

export const viewedGen: Gen<ViewedCase> = (s) => ({
	reader: s.draw(element(["the entry", "the projected entry", "the relation"] as const)),
	sheet: s.draw(element(["after the writes", "before the writes"] as const))
})

export const viewedSituations = [
	"the entry",
	"the projected entry",
	"the relation",
	"after the writes",
	"before the writes"
] as const

/** A fact of Fruit. */
interface FruitFact {
	readonly id: bigint
	readonly size: bigint
}

/** The stored fruits: 1 of size 4 and 2 of size 3, ripe, and 3 of size 0, not. */
const storedFruits: ReadonlyArray<FruitFact> = [
	{ id: 1n, size: 4n },
	{ id: 2n, size: 3n },
	{ id: 3n, size: 0n }
]

/** The fruits the call deletes: 2 and 3, as stored. */
const deletedFruits: ReadonlyArray<FruitFact> = [
	{ id: 2n, size: 3n },
	{ id: 3n, size: 0n }
]

/** The fruits the call puts: 1 resized 0, no longer ripe, and 4 afresh, of size 6, ripe. */
const putFruits: ReadonlyArray<FruitFact> = [
	{ id: 1n, size: 0n },
	{ id: 4n, size: 6n }
]

/** The sheet a case writes, by its name. */
const sheetOf = (c: ViewedCase): string => (c.sheet === "after the writes" ? "Tray" : "Crate")

/**
 * The ChangeSet of a case: the deletion and the put of the fruits, each given as an array, so the stratum's statements
 * run one after another, admitting nothing, and fill no carrier for them (write/schedule/plan.ts sequentialSteps); and
 * the insertion of its sheet, each fruit a relation parameter picks that the case's reader reads as ripe, so every read
 * of a unit's rows binds its key.
 */
const changeOf = (W: Writer, c: ViewedCase) => {
	const ripe = query(W).rule((r) => {
		const picked = r.relation("picked", { id: int8 })
		const { id } = v(picked, "picked")
		if (c.reader === "the entry") {
			return r.match(picked, { id }).match(W.relations.Ripe, { id }).find({ id })
		}
		if (c.reader === "the projected entry") {
			return r.match(picked, { id }).match(W.relations.RipeIds, { id }).find({ id })
		}
		const { size } = v(W.relations.Fruit, "fruit")
		return r
			.match(picked, { id })
			.match(W.relations.Fruit, { id, size })
			.where(Logic.gt(size, 0n))
			.find({ id })
	})
	const written = ChangeSet.empty(W)
		.delete(W.relations.Fruit, deletedFruits)
		.put(W.relations.Fruit, putFruits)
	return c.sheet === "after the writes"
		? written.insert(W.relations.Tray, ripe)
		: written.insert(W.relations.Crate, ripe)
}

/** A ChangeSet applied with `params`, accepted. */
const applied = (db: OpenedDb, changes: unknown, params: ParamMap, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
	})

/**
 * One case on a fresh installation: the fruits stored through the role, then the case's ChangeSet applied once,
 * picking fruits 1 to 4. Every action of a stratum reads the state before it (docs/reads-and-writes.md "Writes"), so
 * the sheet holds the fruits ripe before the call, 1 and 2, whether its statement runs before the writes of Fruit or
 * after them, and whether it reads them through either of the role's views or Fruit itself; and Fruit holds 1 of size 0
 * and 4 of size 6, as the writes leave it.
 */
export const runViewed = (c: ViewedCase) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("ViewedReads"), "viewedreads", {
				programs: {},
				writes: {},
				logins: (name) => [worldOf(build(name)).writers]
			})
			const W = worldOf(build(fx.installed.declared))
			const db = yield* openDb(fx, W.writers.roles.writer)
			yield* applied(
				db,
				ChangeSet.empty(W.writer).insert(W.writer.relations.Fruit, storedFruits),
				{},
				"the stored fruits"
			)
			yield* applied(
				db,
				changeOf(W.writer, c),
				{ picked: Arr.map([1n, 2n, 3n, 4n], (id) => ({ id })) },
				"the writes of the fruits beside the sheet"
			)
			const sheet = sheetOf(c)
			const substrate = yield* Substrate
			const rows = (relation: string, columns: string) =>
				substrate.admin.queryValues(`SELECT ${columns} FROM ${fx.table(relation)} ORDER BY id`, [])
			const sheetRows = yield* rows(sheet, "id::text")
			const fruitRows = yield* rows("Fruit", "id::text, size::text")
			assert.deepEqual(
				sheetRows,
				[["1"], ["2"]],
				`${sheet}, ${c.sheet}, read through ${c.reader}: the fruits ripe before the call`
			)
			assert.deepEqual(
				fruitRows,
				[
					["1", "0"],
					["4", "6"]
				],
				"Fruit holds the fruits as the deletion and the put leave them"
			)
		})
	)
