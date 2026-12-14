/**
 * What implied-bounds.test.ts reads: R(id, k, x), S(id, y, z) and T(id, w), each keyed by id, R's and S's columns
 * integer and T's w bigint, and a read of R then S or T whose conditions bound R's x only through a column of the
 * relation it reads after R.
 */

import { Array as Arr, Order } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { BinaryOperator, Expr, FromItem, FromSource, Select } from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	col,
	eq,
	ge,
	keyedSet,
	le,
	lt,
	param,
	select,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { planRequests } from "#compiler/sql/plan.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { keysInOrder } from "#compiler/sql/requests.ts"
import { type AccessIndexRequest, keyTermText } from "#compiler/sql/requests.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"
import { installationSchemas } from "#compiler/sql/type-schemas.ts"

/** A table keyed by id, each of its columns one many rows hold, of the type `typeOf` gives it, of no domain. */
const keyedTable = (
	relation: string,
	columns: ReadonlyArray<string>,
	typeOf: (column: string) => TypeRef
): BindTable => ({
	relation,
	columns: new Map(
		Arr.map(columns, (c) => [
			c,
			{
				kind: "scalar",
				column: { kind: "field", field: c },
				types: { own: typeOf(c), base: typeOf(c), identity: true },
				holds: "many",
				fixesOrder: true
			}
		])
	),
	keys: [["id"]],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
})

const tables: ReadonlyMap<string, BindTable> = new Map([
	[nameKey({ schema: "app", name: "r" }), keyedTable("R", ["id", "k", "x"], () => types.integer)],
	[nameKey({ schema: "app", name: "s" }), keyedTable("S", ["id", "y", "z"], () => types.integer)],
	[
		nameKey({ schema: "app", name: "t" }),
		keyedTable("T", ["id", "w"], (c) => (c === "w" ? types.bigint : types.integer))
	]
])

/** The catalog of R, S and T, of the schema `app`. */
export const catalog: ReadCatalog = {
	table: (key) => tables.get(key),
	view: () => undefined,
	fired: () => undefined,
	domainContains: () => false,
	installed: installationSchemas(["app"], { kind: "none" }),
	namedBase: () => undefined,
	keyCarrier: "advice"
}

/** How the read's conditions bound R's x, each only through the relation read after R. */
export const placings = [
	"a chain through S to a parameter",
	"a class of S's column with a parameter's bound",
	"a strict comparison on the way",
	"both sides through S",
	"two chains of one side through S",
	"a side R's own comparison bounds",
	"a chain to no term bound before R",
	"a column of another type on the way"
] as const

export type Placing = (typeof placings)[number]

const rx = col("r", "x")
const sy = col("s", "y")
const sz = col("s", "z")
const tw = col("t", "w")
const p1 = param(1, types.integer)
const p2 = param(2, types.integer)

/** A placing's conditions, and the relation read after R. */
const conditionsOf = (placing: Placing): readonly [string, readonly [Expr, ...Array<Expr>]] => {
	switch (placing) {
		case "a chain through S to a parameter":
			return ["s", [le(rx, sy), le(sy, p1)]]
		case "a class of S's column with a parameter's bound":
			return ["s", [eq(rx, sy), le(sy, p1)]]
		case "a strict comparison on the way":
			return ["s", [lt(rx, sy), le(sy, p1)]]
		case "both sides through S":
			return ["s", [le(sy, rx), le(rx, sz), ge(sy, p1), le(sz, p2)]]
		case "two chains of one side through S":
			return ["s", [le(rx, sz), le(sz, p2), le(rx, sy), le(sy, p1)]]
		case "a side R's own comparison bounds":
			return ["s", [le(rx, sy), le(sy, p1), le(rx, p2)]]
		case "a chain to no term bound before R":
			return ["s", [le(rx, sy), le(sy, sz)]]
		case "a column of another type on the way":
			return ["t", [le(rx, tw), le(tw, param(1, types.bigint))]]
	}
}

/** `SELECT r.id FROM r, s WHERE ...`, R before the other relation, its conditions the placing's. */
export const statementOf = (placing: Placing): Select => {
	const [other, conditions] = conditionsOf(placing)
	return select(
		keyedSet(
			[target(col("r", "id"))],
			[table("app", "r", "r"), table("app", other, other)],
			conditions,
			"a read of R then another relation"
		)
	)
}

/** A read's request of a relation's index as the property states it, its keys by their text. */
type Request = Pick<AccessIndexRequest, "relation" | "method" | "use"> & {
	readonly fixed: number
	readonly keys: ReadonlyArray<string>
}

/** What a read asks of its relations' indexes, by relation: each request's relation, method, keys, fixed keys and use. */
export const requestsOf = (plan: ReadPlan<AccessIndexRequest>): ReadonlyArray<Request> =>
	Arr.sort(
		Arr.map(planRequests(plan), (r) => ({
			relation: r.relation,
			method: r.method,
			keys: Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column)),
			fixed: r.keys.equality.length,
			use: r.use
		})),
		Order.mapInput(Order.String, (r: { readonly relation: string }) => r.relation)
	)

/** A range comparison read with its other operand first (`x < y` is `y > x`). */
const converse: Readonly<Record<string, BinaryOperator>> = {
	"<": ">",
	"<=": ">=",
	">": "<",
	">=": "<="
}

/**
 * R's x's comparisons with a parameter the bound statement states, each `x <op> <parameter>`, sorted: R's alias that of
 * the statement's read of app.r (a `read`, as the binding makes it), each comparison wherever the statement states it.
 */
export const boundsOf = (statement: Select): ReadonlyArray<string> => {
	const aliases = new Set<string>()
	const compared: Array<Extract<Expr, { readonly kind: "binary" }>> = []
	const source = (s: FromSource): void => {
		if (s.kind === "read" && s.table.name === "r") {
			aliases.add(s.alias)
		}
	}
	visitSelect(statement, {
		...inertVisitor,
		fromItem: (i: FromItem) => {
			for (const s of i.kind === "joins"
				? [i.first, ...Arr.map(i.steps, (step) => step.source)]
				: [i]) {
				source(s)
			}
		},
		expr: (e) => {
			if (e.kind === "binary" && converse[e.op] !== undefined) {
				compared.push(e)
			}
		}
	})
	const isX = (e: Expr): boolean =>
		e.kind === "column" && e.column === "x" && e.table !== undefined && aliases.has(e.table)
	return Arr.sort(
		Arr.flatMap(compared, (c) =>
			isX(c.left) && c.right.kind === "param"
				? [`x ${c.op} ${printExpr(c.right)}`]
				: isX(c.right) && c.left.kind === "param"
					? [`x ${converse[c.op]} ${printExpr(c.left)}`]
					: []
		),
		Order.String
	)
}

/** A B-tree request of one key of a relation, ranged. */
const rangeOf = (relation: string, key: string): Request => ({
	relation,
	method: "btree",
	keys: [key],
	fixed: 0,
	use: "range"
})

/**
 * What a placing's read asks and states (the binding's range rule over its level's order, sql/bind.ts orderingOf): the
 * requests of its relations, and R's x's comparisons with a parameter. Where the conditions imply a bound of R's x by a
 * parameter through the other relation's columns, every one of one type, R's read is a range of x and the binding states
 * each such bound, strict where a comparison on the way is, beside any R's own comparison states of that side.
 */
export const specified = (
	placing: Placing
): { readonly requests: ReadonlyArray<Request>; readonly bounds: ReadonlyArray<string> } => {
	switch (placing) {
		case "a chain through S to a parameter":
			return { requests: [rangeOf("R", "x"), rangeOf("S", "y")], bounds: ["x <= $1::integer"] }
		case "a class of S's column with a parameter's bound":
			return {
				requests: [
					rangeOf("R", "x"),
					{ relation: "S", method: "btree", keys: ["y"], fixed: 1, use: "join key" }
				],
				bounds: ["x <= $1::integer"]
			}
		case "a strict comparison on the way":
			return { requests: [rangeOf("R", "x"), rangeOf("S", "y")], bounds: ["x < $1::integer"] }
		case "both sides through S":
			return {
				requests: [rangeOf("R", "x"), rangeOf("S", "y")],
				bounds: ["x <= $2::integer", "x >= $1::integer"]
			}
		case "two chains of one side through S":
		case "a side R's own comparison bounds":
			return {
				requests: [rangeOf("R", "x"), rangeOf("S", "y")],
				bounds: ["x <= $1::integer", "x <= $2::integer"]
			}
		case "a chain to no term bound before R":
			return { requests: [rangeOf("S", "y")], bounds: [] }
		case "a column of another type on the way":
			return { requests: [rangeOf("T", "w")], bounds: [] }
	}
}
