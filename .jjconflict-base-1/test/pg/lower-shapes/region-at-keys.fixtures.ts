/** What region-at-keys.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { rowsRead } from "#bench/harness/explain.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

const i = int4

/** Keyed, one row a key; Ranged, a key's rows at (k, y); Holder, the key a holder names. */
const Keyed = relation("Keyed", { k: i, x: i }, ["k"])
const Ranged = relation("Ranged", { k: i, y: i }, ["k", "y"])
const Holder = relation("Holder", { id: i, k: i }, ["id"])
const AtKeys = schema("RegionAtKeys", [Keyed, Ranged, Holder], [])

/** The join of Keyed and Ranged at their key: a region of two stored relations, read below at a key set of k. */
const joined = query(AtKeys).rule((r) => {
	const { k, x } = v(Keyed, "keyed")
	const { y } = v(Ranged, "ranged")
	return r.match(Keyed, { k, x }).match(Ranged, { k, y }).find({ k, x, y })
})

/**
 * The read: the join at the key a holder at the read's parameter names, read by two rules, its x and its y, so the
 * join is read at the key set the holders give it (lower/shapes/share/keys.ts KeyAnalysis).
 */
const holderJoined = query(AtKeys)
	.rule((r) => {
		const { k, x, y } = v(joined, "first")
		return r
			.match(Holder, { id: param("id", i), k })
			.match(joined, { k, x, y })
			.find({ k, v: x })
	})
	.rule((r) => {
		const { k, x, y } = v(joined, "second")
		return r
			.match(Holder, { id: param("id", i), k })
			.match(joined, { k, x, y })
			.find({ k, v: y })
	})

/** The schema installed through its first migration, with a reader whose workload's indexes the read earns. */
export const regionAtKeysTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "region at keys",
	fixture: AtKeys,
	programs: { holderJoined },
	contexts: [],
	label: "region_at_keys",
	ambient: ordinarySession
})

/**
 * A case: `keys` keys stored, each with its Keyed row, `ys` Ranged rows and a holder of its own; then `more` keys beside
 * them before the read is run; and the pg_class state its tables stand in as each load ends.
 */
interface RegionAtKeysCase {
	readonly keys: number
	readonly ys: number
	readonly more: number
	readonly state: PgClassState
}

export const regionAtKeysGen: Gen<RegionAtKeysCase> = (s) => ({
	keys: s.draw(int(2, 8)),
	ys: s.draw(int(1, 4)),
	more: s.draw(int(200, 600)),
	state: s.draw(element(pgClassStates))
})

export type RegionAtKeysFeature = `its tables ${PgClassState}`

/** The statements storing keys `from` to `to`: each key's Keyed row, its `ys` Ranged rows and its holder. */
const stored = (
	installed: Installed,
	c: RegionAtKeysCase,
	from: number,
	to: number
): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const keys = `FROM generate_series(${String(from)}, ${String(to)}) AS g(k)`
	return [
		`INSERT INTO ${names.table(Keyed)} SELECT k, k ${keys}`,
		`INSERT INTO ${names.table(Ranged)} SELECT k, y ${keys}, generate_series(1, ${String(c.ys)}) AS h(y)`,
		`INSERT INTO ${names.table(Holder)} SELECT k, k ${keys}`
	]
}

/**
 * One case in its one transaction, which the case's end rolls back: keys 1 to `keys` stored, then `more` beside them,
 * its tables stood in the case's pg_class state as each load ends; the read at holder 1 run under its carried advice
 * once the plan laws hold over it (test/support/advice.ts servedRun). The bound, from first principles: the holder's
 * row at each rule, the key's one Keyed row and its `ys` Ranged rows, each a seek, O(log n) however many keys the store
 * holds; it reads at most twice those rows. A region read at the key set lowered whole and filtered at the key outside
 * reads every Ranged row at each key, past the bound.
 */
export const runRegionAtKeys = (
	installed: Installed,
	connection: CaseConnection,
	c: RegionAtKeysCase,
	k: Case<RegionAtKeysFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const storing = (first: number, units: number): StateLoad => ({
			tables: [names.table(Keyed), names.table(Ranged), names.table(Holder)],
			units,
			load: (from, to) =>
				Effect.forEach(
					stored(installed, c, first + from - 1, first + to - 1),
					(sql) => connection.query(sql, []),
					{ discard: true }
				)
		})
		yield* standIn(session, storing(1, c.keys), c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, AtKeys, []),
			holderJoined,
			`${Formatter.format(c)}: holderJoined`
		)
		/** The rows the key reaches: the holder at each rule, the key's Keyed row and its Ranged rows. */
		const own = 2 + 1 + c.ys
		const bound = 2 * own
		yield* standIn(session, storing(c.keys + 1, c.more), c.state)
		const plan = yield* servedRun(session, read, { id: 1 })
		const scanned = rowsRead(plan)
		assert.ok(
			scanned <= bound,
			`${read.scope.label} beside ${String(c.keys + c.more)} keys reads ${String(scanned)} rows, past its bound ${String(bound)} (the key reaches ${String(own)})\n${read.statement.sql}`
		)
		k.note(`its tables ${c.state}`)
	})
