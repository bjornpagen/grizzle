/** What the property of counted-empty.test.ts reads: the installation each case migrates, its rows, and its keyed read. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Result } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { key, on, relation, schema } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { advisedPlanOf, countedAt, type LawNode } from "#test/support/advice.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { apply, noFurther, openMigrator } from "#test/support/pg/migrate/support.ts"
import { lawPlanOf } from "#test/support/planner.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A sitting's answer to an item, keyed by the sitting and the item, as qti-pie's item_session is; and a second key,
 * the item and its ordinal among the sittings that answered it, whose index the installation makes after the primary
 * key's and whose leading column a keyed read binds too.
 */
const Answer = relation("Answer", { sitting: int4, item: int4, n: int4 }, ["sitting", "item"])

/** The sittings and the items each case stores an answer of every sitting to every item of, n the sitting's number. */
const sittings = 2_000
const items = 20

/** How a case's table stands when migrate runs again: counted empty by a VACUUM during a load, or analyzed. */
export const standings = ["counted empty", "analyzed"] as const
export type Standing = (typeof standings)[number]

/** Every node of `node`'s plan, itself first. */
const nodesOf = (node: LawNode): ReadonlyArray<LawNode> => [
	node,
	...Arr.flatMap(node.children, nodesOf)
]

/**
 * One case: Answer installed through its first migration, every sitting's answer to every item stored, the table
 * stood in `standing` (counted empty: pg_class counting its pages and no row, as a VACUUM another session runs while
 * the load is open counts them, test/support/advice.ts countedAt), then migrate run again over the same directory,
 * which applies nothing. After it, the generic plan of the keyed read, with no plan advice, probes the primary key's
 * index on both its columns and filters nothing; and a size a VACUUM or an ANALYZE measured is kept: an analyzed
 * table's reltuples is its rows' count. Counted empty, before the second migrate, the read takes the index made last,
 * the second key's, filtering the sittings of the item (the witness's precondition, PostgreSQL's tie).
 */
export const migrateAgain = (standing: Standing) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("counted_empty", (name) => ({
			version: {
				schema: schema(name, [Answer], [key(on(Answer, "item", "n"))]),
				logins: []
			}
		}))
		const table = printObjectName(m.names.relation("Answer"))
		yield* m.owner.query(
			`INSERT INTO ${table} (sitting, item, n) SELECT s, i, s FROM pg_catalog.generate_series(1, ${sittings}) AS s, pg_catalog.generate_series(1, ${items}) AS i`,
			[]
		)
		const primary = yield* m.owner.values(
			"SELECT i.relname::pg_catalog.text FROM pg_catalog.pg_constraint AS k JOIN pg_catalog.pg_class AS i ON i.oid = k.conindid WHERE k.conrelid = $1::pg_catalog.regclass AND k.contype = 'p'",
			[table]
		)
		const primaryIndex = String(primary[0]?.[0])
		const keyedRead = () =>
			Effect.map(
				m.owner.values(lawPlanOf, [
					`SELECT n FROM ${table} WHERE sitting = $1::int4 AND item = $2::int4`
				]),
				(rows) => nodesOf(Result.getOrThrow(advisedPlanOf(rows[0]?.[0])).root)
			)
		const probesTheKey = (nodes: ReadonlyArray<LawNode>) =>
			Arr.some(nodes, (node) => Option.contains(node.index, primaryIndex)) &&
			Arr.every(nodes, (node) => node.filter.length === 0)
		switch (standing) {
			case "counted empty": {
				yield* m.owner.query(countedAt(table, 0), [])
				const before = yield* keyedRead()
				assert.ok(
					!probesTheKey(before),
					`counted empty, the keyed read takes the index made last, filtering: ${Arr.join(
						Arr.map(before, (n) => `${n.nodeType} ${Option.getOrElse(n.index, () => "")}`),
						", "
					)}`
				)
				break
			}
			case "analyzed":
				yield* m.owner.query(`ANALYZE ${table}`, [])
				break
		}
		const substrate = yield* Substrate
		const migrator = yield* openMigrator(substrate, m.ambientOwner.credentials)
		yield* apply(migrator, { snapshot: m.snapshot, folders: m.folders }, noFurther)
		const after = yield* keyedRead()
		assert.ok(
			probesTheKey(after),
			`after migrate, the keyed read probes ${primaryIndex} and filters nothing: ${Arr.join(
				Arr.map(after, (n) => `${n.nodeType} ${Option.getOrElse(n.index, () => "")}`),
				", "
			)}`
		)
		const counted = yield* m.owner.values(
			"SELECT reltuples::pg_catalog.int8::pg_catalog.text FROM pg_catalog.pg_class WHERE oid = $1::pg_catalog.regclass",
			[table]
		)
		assert.deepEqual(
			Arr.map(counted, (r) => String(r[0])),
			[standing === "counted empty" ? "-1" : String(sittings * items)],
			"migrate states a table counted empty of unknown size, and keeps the size ANALYZE measured"
		)
	})
