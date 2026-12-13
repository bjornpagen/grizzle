/** What the property of counted-empty.test.ts reads: the installation each case migrates, its rows, and its keyed read. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Result } from "effect"
import { vacuumAnalyzeTargets } from "#adapter/migrate/statistics.ts"
import { int4 } from "#compiler/public/fields.ts"
import { key, on, relation, schema } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { advisedPlanOf, countedAt, type LawNode } from "#test/support/advice.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import {
	apply,
	migrationConnection,
	noFurther,
	openMigrator,
	parsedTarget
} from "#test/support/pg/migrate/support.ts"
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

/** A table the installation holds and no case writes a row of. */
const Unused = relation("Unused", { id: int4 }, ["id"])

/**
 * How a case's table stands, and what runs over it then: counted empty by a VACUUM during a load, or analyzed by
 * hand, and migrate run again; or counted empty, and `grizzle vacuum-analyze` run.
 */
export const standings = [
	"counted empty, migrated",
	"analyzed, migrated",
	"counted empty, grizzle vacuum-analyze"
] as const
export type Standing = (typeof standings)[number]

/** Every node of `node`'s plan, itself first. */
const nodesOf = (node: LawNode): ReadonlyArray<LawNode> => [
	node,
	...Arr.flatMap(node.children, nodesOf)
]

/**
 * One case: Answer and Unused installed through their first migration, every sitting's answer to every item stored,
 * Unused left with no row, Answer stood as `standing` says (counted empty: pg_class counting its pages and no row, as a
 * VACUUM another session runs while the load is open counts them, its indexes alike, test/support/advice.ts
 * countedAt; or analyzed, with Unused, whose ANALYZE over no row counts it 0 as autovacuum's does), then
 * migrate run again over the same directory, which applies nothing, or `grizzle vacuum-analyze`
 * (adapter/migrate/statistics.ts vacuumAnalyzeTargets). After it, the generic plan of the keyed read, with no plan advice, probes the primary key's index on
 * both its columns and filters nothing; Answer is counted -1 after migrate stated it unknown, its rows' count where an
 * ANALYZE measured it, by hand or by grizzle vacuum-analyze, which analyzes every table of the installation; and Unused stays
 * -1, never counted 0. Counted empty, before either, the read takes the index made last, the second key's, filtering the
 * sittings of the item (the witness's precondition, PostgreSQL's tie).
 */
export const sizedAgain = (standing: Standing) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("counted_empty", (name) => ({
			version: {
				schema: schema(name, [Answer, Unused], [key(on(Answer, "item", "n"))]),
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
			case "counted empty, migrated":
			case "counted empty, grizzle vacuum-analyze": {
				yield* m.owner.query(countedAt(table, 0), [])
				const indexes = yield* m.owner.values(
					"SELECT pg_catalog.format('%I.%I', n.nspname, c.relname) FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE i.indrelid = $1::pg_catalog.regclass",
					[table]
				)
				yield* Effect.forEach(indexes, (row) => m.owner.query(countedAt(String(row[0]), 0), []), {
					discard: true
				})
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
			case "analyzed, migrated":
				yield* m.owner.query(`ANALYZE ${table}`, [])
				yield* m.owner.query(`ANALYZE ${printObjectName(m.names.relation("Unused"))}`, [])
				break
		}
		const substrate = yield* Substrate
		const directory = { snapshot: m.snapshot, folders: m.folders }
		switch (standing) {
			case "counted empty, migrated":
			case "analyzed, migrated": {
				const migrator = yield* openMigrator(substrate, m.ambientOwner.credentials)
				yield* apply(migrator, directory, noFurther)
				break
			}
			case "counted empty, grizzle vacuum-analyze": {
				const [report] = yield* vacuumAnalyzeTargets({
					connection: migrationConnection(substrate, m.ambientOwner.credentials),
					targets: [parsedTarget(directory)]
				})
				const vacuumed = Arr.map(report?.vacuumed ?? [], (t) => t.name)
				assert.deepEqual(
					Arr.filter(
						[m.names.relation("Answer").name, m.names.relation("Unused").name],
						(name) => !Arr.contains(vacuumed, name)
					),
					[],
					"grizzle vacuum-analyze analyzes every table of the installation, its ledger's among them"
				)
				const statistics = yield* m.owner.values(
					"SELECT count(*)::pg_catalog.text FROM pg_catalog.pg_stats WHERE schemaname = $1::pg_catalog.text AND tablename = $2::pg_catalog.text",
					[m.names.relation("Answer").schema, m.names.relation("Answer").name]
				)
				assert.deepEqual(
					Arr.map(statistics, (r) => String(r[0])),
					["3"],
					"grizzle vacuum-analyze ANALYZEs Answer: each of its columns has a statistic"
				)
				break
			}
		}
		const after = yield* keyedRead()
		assert.ok(
			probesTheKey(after),
			`after migrate, the keyed read probes ${primaryIndex} and filters nothing: ${Arr.join(
				Arr.map(after, (n) => `${n.nodeType} ${Option.getOrElse(n.index, () => "")}`),
				", "
			)}`
		)
		const countOf = (relation: string) =>
			Effect.map(
				m.owner.values(
					"SELECT reltuples::pg_catalog.int8::pg_catalog.text FROM pg_catalog.pg_class WHERE oid = $1::pg_catalog.regclass",
					[relation]
				),
				(rows) => Arr.map(rows, (r) => String(r[0]))
			)
		const answerCount = yield* countOf(table)
		const unusedCount = yield* countOf(printObjectName(m.names.relation("Unused")))
		assert.deepEqual(
			answerCount,
			[standing === "counted empty, migrated" ? "-1" : String(sittings * items)],
			"migrate states a table counted empty of unknown size and keeps the size ANALYZE measured; grizzle vacuum-analyze measures it"
		)
		assert.deepEqual(
			unusedCount,
			["-1"],
			"a table of no row stays of unknown size, never counted 0"
		)
		const countedZero = yield* m.owner.values(
			"SELECT c.relname::pg_catalog.text FROM pg_catalog.pg_class AS c WHERE c.relnamespace = $1::pg_catalog.regnamespace AND c.relkind IN ('r', 'i') AND c.reltuples = 0 ORDER BY 1",
			[m.names.relation("Answer").schema]
		)
		assert.deepEqual(
			Arr.map(countedZero, (r) => String(r[0])),
			[],
			"no table or index of the installation, its ledger's keys among them, is left counted 0"
		)
	})
