/** What the property of key-order.test.ts reads: the installation each case migrates, its rows, and its key probe. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Result } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { key, on, relation, schema } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { advisedPlanOf, type LawNode } from "#test/support/advice.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { lawPlanOf } from "#test/support/planner.ts"

/**
 * A slot's reference, keyed by its document, its extractor and its place, as Timeback's xml_slot_reference is; and a
 * second key, the document, the extractor, the reference's start and its name, which shares the primary key's first
 * two fields and whose index the installation makes after the primary key's.
 */
const Reference = relation(
	"Reference",
	{ xml: int4, extractor: int4, place: int4, start: int4, name: int4 },
	["xml", "extractor", "place"]
)

/** The references each analyzed case stores: every one of one document's extractor, as one test's refs share it. */
const references = 20_000

/** How a case's table stands when its probe is planned: empty and of unknown size, as a first load plans it, or
 * analyzed over every reference sharing one (xml, extractor). Counted empty, as a VACUUM that meets a load still open
 * counts it, the probe takes the key's index whatever its order (docs/open-work.md COUNTED-EMPTY-KEY-TIE). */
export const standings = ["empty, of unknown size", "analyzed, one (xml, extractor)"] as const
export type Standing = (typeof standings)[number]

/** Every node of `node`'s plan, itself first. */
const nodesOf = (node: LawNode): ReadonlyArray<LawNode> => [
	node,
	...Arr.flatMap(node.children, nodesOf)
]

/**
 * One case: Reference installed through its first migration, standing as `standing` says; then the generic plan of a
 * probe of its primary key, binding (xml, extractor, place), with no plan advice, reads the primary key's index and
 * filters nothing. The second key's index is led by its start (laws/model/plan.ts keyedApart), which the
 * probe does not bind, so it serves the probe only by skipping its start and name, never at a row's cost.
 */
export const probedByItsKey = (standing: Standing) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("key_order", (name) => ({
			version: {
				schema: schema(
					name,
					[Reference],
					[key(on(Reference, "xml", "extractor", "start", "name"))]
				),
				logins: []
			}
		}))
		const table = printObjectName(m.names.relation("Reference"))
		if (standing !== "empty, of unknown size") {
			yield* m.owner.query(
				`INSERT INTO ${table} (xml, extractor, place, start, name) SELECT 1, 1, p, p, p FROM pg_catalog.generate_series(1, ${references}) AS p`,
				[]
			)
		}
		if (standing === "analyzed, one (xml, extractor)") {
			yield* m.owner.query(`ANALYZE ${table}`, [])
		}
		const primary = yield* m.owner.values(
			"SELECT i.relname::pg_catalog.text FROM pg_catalog.pg_constraint AS k JOIN pg_catalog.pg_class AS i ON i.oid = k.conindid WHERE k.conrelid = $1::pg_catalog.regclass AND k.contype = 'p'",
			[table]
		)
		const primaryIndex = String(primary[0]?.[0])
		const nodes = yield* Effect.map(
			m.owner.values(lawPlanOf, [
				`SELECT start FROM ${table} WHERE xml = $1::int4 AND extractor = $2::int4 AND place = $3::int4`
			]),
			(rows) => nodesOf(Result.getOrThrow(advisedPlanOf(rows[0]?.[0])).root)
		)
		assert.ok(
			Arr.some(nodes, (node) => Option.contains(node.index, primaryIndex)) &&
				Arr.every(nodes, (node) => node.filter.length === 0),
			`${standing}: the probe of the primary key reads ${primaryIndex} and filters nothing: ${Arr.join(
				Arr.map(nodes, (n) => `${n.nodeType} ${Option.getOrElse(n.index, () => "")}`),
				", "
			)}`
		)
	})
