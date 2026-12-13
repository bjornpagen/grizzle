/**
 * Statements whose hand-written sub-links name their relations by aliases another place of the statement names too,
 * over P(k, a) and Q(k, b), each keyed by k, of integers, in the schema `bind_alias` (bind-alias.test.ts).
 */

import { type Gen, array, element, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Expr, FromSource, OperandSelect, Select } from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import type { BindTable, ColumnPgTypes, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	col,
	countStar,
	eq,
	exists,
	ge,
	keyedSet,
	lit,
	select,
	simpleSelect,
	subquery,
	target,
	types
} from "#compiler/sql/build.ts"
import { installationSchemas } from "#compiler/sql/type-schemas.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** The schema the two tables stand in. */
export const aliasSchema = "bind_alias"

/** A table of the case: P(k, a) or Q(k, b). */
type AliasTable = "p" | "q"

/** The column a table holds beside its key k: P's a, Q's b, so no column but k is both tables'. */
const valueColumn = (table: AliasTable): string => (table === "p" ? "a" : "b")

const plain = (type: TypeRef): ColumnPgTypes => ({ own: type, base: type, identity: true })

const scalar = (field: string) =>
	[
		field,
		{
			kind: "scalar",
			column: { kind: "field", field },
			types: plain(types.integer),
			holds: "many",
			fixesOrder: true
		}
	] as const

const tableOf = (relation: string, value: string): BindTable => ({
	relation,
	columns: new Map([scalar("k"), scalar(value)]),
	keys: [["k"]],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
})

const tables: ReadonlyMap<string, BindTable> = new Map([
	[nameKey({ schema: aliasSchema, name: "p" }), tableOf("P", "a")],
	[nameKey({ schema: aliasSchema, name: "q" }), tableOf("Q", "b")]
])

/** The catalog of P and Q: no view, no trigger function, no domain. */
export const aliasCatalog: ReadCatalog = {
	table: (key) => tables.get(key),
	view: () => undefined,
	fired: () => undefined,
	domainContains: () => false,
	installed: installationSchemas([aliasSchema], { kind: "none" }),
	namedBase: () => undefined,
	keyCarrier: "advice"
}

/** The DDL of the two tables, each keyed by k. */
export const aliasDdl: ReadonlyArray<string> = [
	`CREATE SCHEMA ${aliasSchema}`,
	`CREATE TABLE ${aliasSchema}.p (k integer PRIMARY KEY, a integer NOT NULL)`,
	`CREATE TABLE ${aliasSchema}.q (k integer PRIMARY KEY, b integer NOT NULL)`
]

/**
 * Where the sub-link that declares an alias again stands: inside the read of the outer declaration, its sub-link in
 * that read's WHERE (`enclosing`, the inner declaration shadowing the outer one); or beside it, the outer declaration
 * in a scalar sub-link of its own and the inner one in an EXISTS of the same WHERE (`beside`).
 */
type Placement = "enclosing" | "beside"

/** The aliases a case draws, one of which may be the other's. */
type AliasName = "r1" | "r2"

/**
 * One case: its placement; the outer declaration's alias and table, whose value column the statement reads; the inner
 * declaration's alias and table, read in an EXISTS by its key through a driving read of `driver`; and each table's rows,
 * each a key and a value.
 */
export interface AliasCase {
	readonly placement: Placement
	readonly outer: { readonly alias: AliasName; readonly table: AliasTable }
	readonly inner: { readonly alias: AliasName; readonly table: AliasTable }
	readonly driver: AliasTable
	readonly rows: Readonly<Record<AliasTable, ReadonlyArray<readonly [number, number]>>>
}

const rowsGen: Gen<ReadonlyArray<readonly [number, number]>> = (source) => {
	const keys = source.draw(array(int(1, 4), { min: 0, max: 4 }))
	return Arr.map(Arr.dedupe(keys), (k) => [k, source.draw(int(0, 2))] as const)
}

/** A case drawn: every axis on its own. */
export const aliasCaseGen: Gen<AliasCase> = (source) => ({
	placement: source.draw(element(["enclosing", "beside"] as const)),
	outer: {
		alias: source.draw(element(["r1", "r2"] as const)),
		table: source.draw(element(["p", "q"] as const))
	},
	inner: {
		alias: source.draw(element(["r1", "r2"] as const)),
		table: source.draw(element(["p", "q"] as const))
	},
	driver: source.draw(element(["p", "q"] as const)),
	rows: { p: source.draw(rowsGen), q: source.draw(rowsGen) }
})

const read = (table: AliasTable, alias: string): FromSource => ({
	kind: "table",
	table: { schema: aliasSchema, name: table },
	alias
})

/**
 * The EXISTS of the inner declaration, written by hand: `EXISTS (SELECT FROM <driver> AS d, <inner> AS <alias> WHERE
 * <alias>.k = d.k AND <correlation>)`, its inner read bound by the driving row's key.
 */
const innerExists = (c: AliasCase, correlation: (driver: string) => ReadonlyArray<Expr>): Expr =>
	exists(writtenSublink, () =>
		simpleSelect(
			[],
			[read(c.driver, "d"), read(c.inner.table, c.inner.alias)],
			[eq(col(c.inner.alias, "k"), col("d", "k")), ...correlation("d")]
		)
	)

/**
 * The statement of a case, its rows each a key:
 * - `enclosing`: `SELECT o.k, o.<value> FROM <outer> AS o WHERE <inner EXISTS>`, the EXISTS's driving row at the outer
 *   row's key, read by the outer alias where the inner one is another and by a column of the driving row otherwise;
 * - `beside`: `SELECT d0.k FROM <driver> AS d0 WHERE (SELECT count(*) FROM <outer> AS o WHERE o.<value> >= 0) >= 0 AND
 *   <inner EXISTS>`, the EXISTS's driving row at d0's key.
 */
export const aliasStatement = (c: AliasCase): Select => {
	const o = c.outer.alias
	const value = valueColumn(c.outer.table)
	switch (c.placement) {
		case "enclosing":
			return select(
				keyedSet(
					[target(col(o, "k")), target(col(o, value))],
					[read(c.outer.table, o)],
					[
						innerExists(c, (d) =>
							o === c.inner.alias
								? [ge(col(d, "k"), lit.int(0, types.integer))]
								: [eq(col(d, "k"), col(o, "k"))]
						)
					],
					"an enclosing read of a case's outer declaration"
				)
			)
		case "beside":
			return select(
				keyedSet(
					[target(col("d0", "k"))],
					[read(c.driver, "d0")],
					[
						ge(
							subquery(writtenSublink, (): OperandSelect =>
								simpleSelect(
									[target(countStar())],
									[read(c.outer.table, o)],
									[ge(col(o, value), lit.int(0, types.integer))]
								)
							),
							lit.int(0, types.bigint)
						),
						innerExists(c, (d) => [eq(col(d, "k"), col("d0", "k"))])
					],
					"a read beside a case's outer declaration"
				)
			)
	}
}

/** What a case reaches: whether its inner alias is its outer one, and where. */
export type AliasFeature =
	| "an inner alias shadowing an enclosing one"
	| "two sub-links naming one alias"
	| "aliases apart"
	| "the shared alias over two tables"

export const reachedOf = (c: AliasCase): ReadonlyArray<AliasFeature> =>
	c.outer.alias !== c.inner.alias
		? ["aliases apart"]
		: [
				c.placement === "enclosing"
					? "an inner alias shadowing an enclosing one"
					: "two sub-links naming one alias",
				...(c.outer.table !== c.inner.table ? (["the shared alias over two tables"] as const) : [])
			]
