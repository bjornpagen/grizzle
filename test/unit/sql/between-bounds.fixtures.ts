/**
 * What between-bounds.test.ts reads: R(id, k, x) keyed by id and S(id, y, z) keyed by id, and a read of R then S whose
 * BETWEEN ranges R's x by bounds each a parameter or a column of S, the relation the read joins after R.
 */

import { Array as Arr, Order } from "effect"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import { and, col, eq, keyedSet, param, select, table, target, types } from "#compiler/sql/build.ts"
import { planRequests } from "#compiler/sql/plan.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { type AccessIndexRequest, keyTermText } from "#compiler/sql/requests.ts"

/** A table keyed by id of integer columns, each one many rows hold. */
const integerTable = (relation: string, columns: ReadonlyArray<string>): BindTable => ({
	relation,
	columns: new Map(
		Arr.map(columns, (c) => [
			c,
			{ kind: "scalar", column: { kind: "field", field: c }, holds: "many", fixesOrder: true }
		])
	),
	keys: [["id"]],
	hashRow: { kind: "none" },
	digests: new Map(),
	types: new Map(
		Arr.map(columns, (c) => [c, { own: types.integer, base: types.integer, identity: true }])
	),
	namedFamilies: new Map()
})

const rTable = integerTable("R", ["id", "k", "x"])

const sTable = integerTable("S", ["id", "y", "z"])

/** The catalog of R and S, of the schema `app`. */
export const catalog: ReadCatalog = {
	table: (key) =>
		key === nameKey({ schema: "app", name: "r" })
			? rTable
			: key === nameKey({ schema: "app", name: "s" })
				? sTable
				: undefined,
	view: () => undefined,
	fired: () => undefined,
	domainContains: () => false,
	installed: new Set(["app"]),
	namedBase: () => undefined
}

/** Where each bound of the BETWEEN is read from: a parameter, bound before R is read, or a column of S, read after R. */
export const placings = [
	"both bounds parameters",
	"the lower bound S's, the upper a parameter",
	"the lower bound a parameter, the upper S's",
	"both bounds S's"
] as const

export type Placing = (typeof placings)[number]

const sy: Expr = col("s", "y")

/** The BETWEEN's bounds of a placing, S's lower bound its y, its upper its y where the lower is a parameter, else its z. */
const boundsOf = (placing: Placing): readonly [Expr, Expr] => {
	switch (placing) {
		case "both bounds parameters":
			return [param(2, types.integer), param(3, types.integer)]
		case "the lower bound S's, the upper a parameter":
			return [sy, param(3, types.integer)]
		case "the lower bound a parameter, the upper S's":
			return [param(2, types.integer), sy]
		case "both bounds S's":
			return [sy, col("s", "z")]
	}
}

/** `SELECT r.id FROM r, s WHERE r.k = $1 AND r.x BETWEEN low AND high`, R before S. */
export const statementOf = (placing: Placing): Select => {
	const [low, high] = boundsOf(placing)
	return select(
		keyedSet(
			[target(col("r", "id"))],
			[table("app", "r", "r"), table("app", "s", "s")],
			and([
				eq(col("r", "k"), param(1, types.integer)),
				{ kind: "between", expr: col("r", "x"), low, high, not: false }
			]),
			"a read of R then S"
		)
	)
}

/** What a read asks of R's and S's indexes, by relation: each request's relation, method, keys, fixed keys and use. */
export const requestsOf = (plan: ReadPlan<AccessIndexRequest>) =>
	Arr.sort(
		Arr.map(planRequests(plan), (r) => ({
			relation: r.relation,
			method: r.method,
			keys: Arr.map(r.keys, (k) => keyTermText(k.column)),
			fixed: r.fixed,
			use: r.use
		})),
		Order.mapInput(Order.String, (r: { readonly relation: string }) => r.relation)
	)

/** A request as a read asks it (`requestsOf`). */
type Asked = ReturnType<typeof requestsOf>[number]

/**
 * The requests the specification states of each placing. Of R, its k fixed and its x ranged by each bound bound when R
 * is read, a parameter, a B-tree of (k, x); x ranged by no bound bound then, both bounds S's, a lookup of k alone. Of
 * S, read after R, none where no bound is S's; else a probe per row of R, its column a bound is ranged by R's x, bound
 * then, a B-tree of that column, S's y where it bounds either side, the least by name where y and z both do.
 */
export const specified = (placing: Placing): Array<Asked> => {
	const rRange: Asked = { relation: "R", method: "btree", keys: ["k", "x"], fixed: 1, use: "range" }
	const sRange: Asked = { relation: "S", method: "btree", keys: ["y"], fixed: 0, use: "range" }
	switch (placing) {
		case "both bounds parameters":
			return [rRange]
		case "the lower bound S's, the upper a parameter":
		case "the lower bound a parameter, the upper S's":
			return [rRange, sRange]
		case "both bounds S's":
			return [
				{ relation: "R", method: "btree", keys: ["k"], fixed: 1, use: "equality lookup" },
				sRange
			]
	}
}
