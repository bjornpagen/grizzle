/**
 * What between-bounds.test.ts reads: R(id, k, x, v) keyed by id and S(id, y, z) keyed by id, and a read of R then S
 * whose BETWEEN ranges R's x by bounds each a parameter or a column of S, the relation the read joins after R, and a read
 * of R whose BETWEEN of its vector v, pgvector's two comparisons, ranges v, or whose one comparison of it does.
 */

import { Array as Arr, Order } from "effect"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import type { BindColumn, BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	col,
	eq,
	keyedSet,
	namedType,
	param,
	select,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { planRequests } from "#compiler/sql/plan.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { keysInOrder } from "#compiler/sql/requests.ts"
import { type AccessIndexRequest, keyTermText } from "#compiler/sql/requests.ts"
import { installationSchemas, vectorTypes } from "#compiler/sql/type-schemas.ts"

/** A table keyed by id of integer columns, each one many rows hold. */
const integerTable = (relation: string, columns: ReadonlyArray<string>): BindTable => ({
	relation,
	columns: new Map(
		Arr.map(columns, (c) => [
			c,
			{
				kind: "scalar",
				column: { kind: "field", field: c },
				types: { own: types.integer, base: types.integer, identity: true },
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

const rIntegers = integerTable("R", ["id", "k", "x"])

/** pgvector's vector, of the schema `vector_ext`. */
const vector = namedType(vectorTypes("vector_ext"), "vector", [])

/** R's v: a vector of many values, which pgvector's B-tree class orders by its own comparisons. */
const rVector: BindColumn = {
	kind: "vector",
	column: { kind: "field", field: "v" },
	types: { own: vector, base: vector, identity: true },
	holds: "many",
	fixesOrder: false,
	cosine: { kind: "vectorCosine", schema: "vector_ext" }
}

const rTable: BindTable = {
	...rIntegers,
	columns: new Map([...rIntegers.columns, ["v", rVector]])
}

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
	installed: installationSchemas(["app"], { kind: "none" }),
	namedBase: () => undefined,
	keyCarrier: "advice"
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
			[
				eq(col("r", "k"), param(1, types.integer)),
				{ kind: "between", expr: col("r", "x"), low, high, not: false }
			],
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
			keys: Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column)),
			fixed: r.keys.equality.length,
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

/**
 * The ranges of R's v a read states, each a situation: a BETWEEN of two parameters, pgvector's `>=` and `<=` (a
 * vector's BETWEEN as the vector plug-in lowers it, lower/conservative/vector/index.ts), and its strict `>` and `<`
 * alone.
 */
export const vectorRanges = [
	"v between two parameters, pgvector's `>=` and `<=`",
	"v above a parameter, pgvector's `>`",
	"v below a parameter, pgvector's `<`"
] as const

export type VectorRange = (typeof vectorRanges)[number]

/** pgvector's `op` of R's v and the parameter `n`, qualified by its schema, as the lowering prints it. */
const vectorComparison = (op: "<" | "<=" | ">" | ">=", n: number): Expr => ({
	kind: "binary",
	op,
	left: col("r", "v"),
	right: param(n, types.integer),
	schema: "vector_ext"
})

/** `SELECT r.id FROM r WHERE r.k = $1 AND` the range's comparisons of v. */
export const vectorStatementOf = (range: VectorRange): Select => {
	const comparisons: Arr.NonEmptyReadonlyArray<Expr> =
		range === "v between two parameters, pgvector's `>=` and `<=`"
			? [vectorComparison(">=", 2), vectorComparison("<=", 3)]
			: range === "v above a parameter, pgvector's `>`"
				? [vectorComparison(">", 2)]
				: [vectorComparison("<", 2)]
	return select(
		keyedSet(
			[target(col("r", "id"))],
			[table("app", "r", "r")],
			[eq(col("r", "k"), param(1, types.integer)), ...comparisons],
			"a read of R"
		)
	)
}

/** The request the specification states of every range of v: a B-tree of (k, v), k fixed and v ranged, as of x's. */
export const vectorSpecified = (): Array<Asked> => [
	{ relation: "R", method: "btree", keys: ["k", "v"], fixed: 1, use: "range" }
]
