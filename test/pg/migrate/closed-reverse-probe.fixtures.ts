/** What the property of closed-reverse-probe.test.ts reads: the installation each case reads and the RI probe it plans. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Result } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { bool, int4, natural } from "#compiler/public/fields.ts"
import { contained, key, on, relation, schema, select } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { advisedPlanOf, type LawNode, lawNodes } from "#test/support/advice.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { lawPlanOf } from "#test/support/planner.ts"

/** A closed parent, keyed by k, n beside it. */
const Parent = relation("Parent", { k: int4, n: natural }, ["k"])

/** A child keyed by its place alone, its live rows referencing Parent at k: no index of its own leads with the law
 * column of k. */
const Loose = relation("Loose", { place: int4, k: int4, live: bool }, ["place"])
const looseLive = select(Loose, (x) => x.live)

/** qti-pie's row-73 child over a selected source: keyed by its id, its live rows referencing Parent at (k, n) and keyed
 * over (k, place), a key the law column of k leads, holding every live row, the rows the probe finds. */
const Held = relation("Held", { id: natural, k: int4, place: natural, n: natural, live: bool }, [
	"id"
])
const heldLive = select(Held, (x) => x.live)

/** The parents and each one's children every case stores. */
const parents = 1_000
const children = 20

/** A case's child: Loose, the gap, whose referencing column leads no key; or Held, served, whose key k leads. */
export const childCases = [
	"a child no key of which a referencing column leads",
	"a child whose key a referencing column leads"
] as const
export type ChildCase = (typeof childCases)[number]

/**
 * One case: Parent, Loose and Held installed through their first migration, the live rows of each child contained in
 * the closed Parent, a foreign key from their law columns (a plain containment into a closed target is held by its
 * statement probes, no foreign key), every parent's children stored live and every table analyzed. Then the probe
 * PostgreSQL's RI trigger runs over the child once per Parent row a migration's statement under a lifted guard deletes
 * (ri_triggers.c RI_FKey_noaction_del, `SELECT 1 FROM ONLY <child> x WHERE $1 = <column> ... FOR KEY SHARE OF x`, its
 * columns the foreign key's own, read from pg_constraint), planned generic with no plan advice, scans an index one of
 * its referencing columns leads and no Seq Scan; and Held, whose live rows' key the law column of k leads, holds no
 * index beyond its keys' unique indexes, Loose one beside them, led by a referencing column.
 */
export const probedByAnIndex = (child: ChildCase) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("closed_reverse_probe", (name) => ({
			version: {
				schema: schema(
					name,
					[Parent, Loose, Held],
					[
						contained(on(looseLive, "k"), on(Parent, "k")),
						contained(on(heldLive, "k", "n"), on(Parent, "k", "n")),
						key(on(heldLive, "k", "place"))
					]
				),
				logins: []
			}
		}))
		const table = (name: string) => printObjectName(m.names.relation(name))
		yield* m.owner.query(
			`INSERT INTO ${table("Parent")} (k, n) SELECT p, p FROM pg_catalog.generate_series(1, ${parents}) AS p`,
			[]
		)
		yield* m.owner.query(
			`INSERT INTO ${table("Loose")} (place, k, live) SELECT c, c % ${parents} + 1, true FROM pg_catalog.generate_series(1, ${parents * children}) AS c`,
			[]
		)
		yield* m.owner.query(
			`INSERT INTO ${table("Held")} (id, k, place, n, live) SELECT (p - 1) * ${children} + c, p, c, p, true FROM pg_catalog.generate_series(1, ${parents}) AS p, pg_catalog.generate_series(1, ${children}) AS c`,
			[]
		)
		yield* Effect.forEach(
			["Parent", "Loose", "Held"],
			(name) => m.owner.query(`ANALYZE ${table(name)}`, []),
			{ discard: true }
		)
		const name = child === "a child no key of which a referencing column leads" ? "Loose" : "Held"
		const referencingRows = yield* m.owner.values(
			"SELECT a.attname::pg_catalog.text FROM pg_catalog.pg_constraint AS f CROSS JOIN LATERAL pg_catalog.unnest(f.conkey) WITH ORDINALITY AS u(attnum, at) JOIN pg_catalog.pg_attribute AS a ON a.attrelid = f.conrelid AND a.attnum = u.attnum WHERE f.conrelid = $1::pg_catalog.regclass AND f.confrelid = $2::pg_catalog.regclass AND f.contype = 'f' ORDER BY u.at",
			[table(name), table("Parent")]
		)
		const referencing = Arr.map(referencingRows, (row) => String(row[0]))
		assert.ok(referencing.length > 0, `${name}'s live rows reference Parent by a foreign key`)
		const probe = `SELECT 1 FROM ONLY ${table(name)} x WHERE ${Arr.join(
			Arr.map(
				referencing,
				(column, at) => `$${at + 1} OPERATOR(pg_catalog.=) x.${quoteIdent(column)}`
			),
			" AND "
		)} FOR KEY SHARE OF x`
		const nodes = yield* Effect.map(m.owner.values(lawPlanOf, [probe]), (rows) => [
			...lawNodes(Result.getOrThrow(advisedPlanOf(rows[0]?.[0])).root)
		])
		const shown = Arr.join(
			Arr.map(nodes, (n: LawNode) => `${n.nodeType} ${Option.getOrElse(n.index, () => "")}`),
			", "
		)
		const indexRows = yield* m.owner.values(
			"SELECT c.relname::pg_catalog.text, a.attname::pg_catalog.text, i.indisunique FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid JOIN pg_catalog.pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0] WHERE i.indrelid = $1::pg_catalog.regclass ORDER BY 1",
			[table(name)]
		)
		const indexes = Arr.map(indexRows, (row) => ({
			name: String(row[0]),
			led: String(row[1]),
			unique: row[2] === true
		}))
		const ledByReferencing = Arr.flatMap(indexes, (index) =>
			Arr.contains(referencing, index.led) ? [index.name] : []
		)
		assert.ok(
			Arr.every(nodes, (n) => n.nodeType !== "Seq Scan") &&
				Arr.some(nodes, (n) =>
					Option.exists(n.index, (index) => Arr.contains(ledByReferencing, index))
				),
			`${child}: the RI probe of ${name} scans an index one of its referencing columns (${Arr.join(referencing, ", ")}) leads, never the whole relation: ${shown}`
		)
		const beside = Arr.filter(indexes, (index) => !index.unique)
		if (name === "Held") {
			assert.deepEqual(
				Arr.map(beside, (index) => index.name),
				[],
				`Held holds its keys' unique indexes alone, its live rows' key led by the law column of k: no index beside them (referencing ${Arr.join(referencing, ", ")}; ${Arr.join(
					Arr.map(indexes, (index) => `${index.name} led by ${index.led}`),
					"; "
				)})`
			)
		} else {
			assert.deepEqual(
				Arr.map(beside, (index) => Arr.contains(referencing, index.led)),
				[true],
				"Loose holds one index beside its keys' unique indexes, led by a referencing column"
			)
		}
	})
