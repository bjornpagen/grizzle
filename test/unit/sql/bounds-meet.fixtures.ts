/**
 * What bounds-meet.test.ts reads: R(id, k, x, t, u) keyed by id, x an integer, t a text and u a uuid, and two reads of
 * it. A union of two reads of R, the first at two comparisons of one column with constants, `x <op> c AND x <op> c'`,
 * beside `k = $1` where it reads a placeholder, the second at `k = 2`; and a read of R at `k = 1` and a range of x beside
 * an OR.
 */

import { Array as Arr } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { BinaryOperator, Expr, OperandBody, Select } from "#compiler/sql/ast.ts"
import { nameKey, readConditions } from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	and,
	binary,
	col,
	core,
	derived,
	eq,
	keyedSet,
	lit,
	or,
	param,
	select,
	setOperation,
	table,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"

/** R's columns, each a scalar many rows hold, by the type it is of. */
const columns: ReadonlyArray<readonly [string, TypeRef]> = [
	["id", types.integer],
	["k", types.integer],
	["x", types.integer],
	["t", types.text],
	["u", types.uuid]
]

const rTable: BindTable = {
	relation: "R",
	columns: new Map(
		Arr.map(columns, ([c]) => [
			c,
			{ kind: "scalar", column: { kind: "field", field: c }, holds: "many", fixesOrder: true }
		])
	),
	keys: [["id"]],
	hashRow: { kind: "none" },
	digests: new Map(),
	types: new Map(Arr.map(columns, ([c, type]) => [c, { own: type, base: type, identity: true }])),
	namedFamilies: new Map()
}

/** The catalog of R, of the schema `app`. */
export const catalog: ReadCatalog = {
	table: (key) => (key === nameKey({ schema: "app", name: "r" }) ? rTable : undefined),
	view: () => undefined,
	fired: () => undefined,
	domainContains: () => false,
	installed: new Set(["app"]),
	namedBase: () => undefined
}

/** The comparisons the binding folds of constants (sql/bind.ts Comparison). */
export const comparisons = ["=", "<>", "<", "<=", ">", ">="] as const

export type Comparison = (typeof comparisons)[number]

/** The types a column compared with constants is of (`kinds`). */
export const kindList = ["integer", "text", "uuid"] as const

export type Kind = (typeof kindList)[number]

/**
 * Each type a column compared with constants is of, with its two constants in its order, the lesser first: x's
 * integers 1 and 2; t's texts `B` and `a`, which code points order so (66 before 97), as pg_c_utf8 and C.UTF-8 do,
 * where a natural language's collation orders `a` first; u's UUIDs `a0ee…` and `B000…`, which uuid_cmp orders by their
 * bytes, 0xa0 before 0xb0, where their spellings' texts order the uppercase `B` first.
 */
const kinds = {
	integer: { column: "x", constants: [lit.int(1, types.integer), lit.int(2, types.integer)] },
	text: { column: "t", constants: [lit.text("B", types.text), lit.text("a", types.text)] },
	uuid: {
		column: "u",
		constants: [
			lit.text("a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11", types.uuid),
			lit.text("B0000000-0000-0000-0000-000000000000", types.uuid)
		]
	}
} as const satisfies {
	readonly [K in Kind]: { readonly column: string; readonly constants: readonly [Expr, Expr] }
}

/** A bound of the column: a comparison and the rank of its constant, 0 the lesser and 1 the greater. */
export interface Bound {
	readonly op: Comparison
	readonly rank: 0 | 1
}

/** A case of the union: the column's type, its two bounds, and whether the first read reads the placeholder $1. */
export interface Bounds {
	readonly kind: Kind
	readonly bounds: readonly [Bound, Bound]
	readonly placeholder: boolean
}

/** Whether a value stands in `op` to a constant, both ranks of one order. */
const holds = (value: number, op: Comparison, constant: number): boolean => {
	switch (op) {
		case "=":
			return value === constant
		case "<>":
			return value !== constant
		case "<":
			return value < constant
		case "<=":
			return value <= constant
		case ">":
			return value > constant
		case ">=":
			return value >= constant
	}
}

/**
 * Whether some value of a dense order meets both bounds: one of the ranks, between them or past either, as any type's
 * values may lie between two of its constants (a text's, a UUID's, a number's of the numeric family).
 */
export const meet = (bounds: readonly [Bound, Bound]): boolean =>
	Arr.some([-0.5, 0, 0.5, 1, 1.5], (v) => Arr.every(bounds, (b) => holds(v, b.op, b.rank)))

/** What the bound union reads of each of its reads: a read of R, or one `WHERE false`, which reads no row. */
export type Read = "R" | "WHERE false"

/**
 * `SELECT d.k FROM (SELECT r0.k FROM r r0 WHERE r0.<column> <op> c [AND r0.k = $1] UNION SELECT r1.k FROM r r1 WHERE
 * r1.k = 2) d`.
 */
export const unionOf = (b: Bounds): Select => {
	const { column, constants } = kinds[b.kind]
	const [first, second] = b.bounds
	const compared = (bound: Bound) =>
		binary(bound.op satisfies BinaryOperator, col("r0", column), constants[bound.rank])
	const read = (alias: string, where: Expr) =>
		core([targetAs(col(alias, "k"), "k")], [table("app", "r", alias)], where)
	return select(
		keyedSet(
			[target(col("d", "k"))],
			[
				derived(
					select(
						setOperation("UNION", [
							read(
								"r0",
								and([
									compared(first),
									compared(second),
									...(b.placeholder ? [eq(col("r0", "k"), param(1, types.integer))] : [])
								])
							),
							read("r1", eq(col("r1", "k"), lit.int(2, types.integer)))
						])
					),
					"d",
					false
				)
			],
			undefined,
			"a reader of a union of two reads of R"
		)
	)
}

/** Whether `e` is the literal `false`. */
const statesFalse = (e: Expr): boolean =>
	e.kind === "literal" && e.value.kind === "bool" && !e.value.value

/** The conjuncts of `e`, an AND's every argument, nested ANDs flattened. */
const conjunctsIn = (e: Expr | undefined): ReadonlyArray<Expr> =>
	e === undefined ? [] : e.kind === "and" ? Arr.flatMap(e.args, conjunctsIn) : [e]

/**
 * The conditions a read holds: its WHERE's conjuncts, its read of R's conditions (readConditions), which print as
 * conjuncts of that WHERE, and those of every derived table its FROM reads, as the binding fences each read of a set
 * operation's arm in one of its own; no statement here joins.
 */
const conditionsOf = (body: OperandBody): ReadonlyArray<Expr> =>
	body.kind === "core"
		? [
				...conjunctsIn(body.where),
				...Arr.flatMap(body.from, (item) =>
					item.kind === "derived"
						? conditionsOf(item.query.body)
						: item.kind === "joins"
							? []
							: readConditions(item)
				)
			]
		: []

/** What one read of the bound union reads (Read), by the conditions it holds. */
const readOf = (body: OperandBody): Read =>
	Arr.some(conditionsOf(body), statesFalse) ? "WHERE false" : "R"

/** What the bound union reads of each of its reads in turn (Read), a read pruned none. */
export const readsOf = (bound: Select): ReadonlyArray<Read> => {
	const body = bound.body
	const [item] = body.kind === "core" ? body.from : []
	if (item?.kind !== "derived") {
		return []
	}
	const union = item.query.body
	return union.kind === "setOp" ? Arr.map(union.arms, readOf) : [readOf(union)]
}

/**
 * What the specification states the bound union reads: both reads where the first's bounds meet; where they meet not
 * and it reads $1, which nothing else in the statement reads, the first read `WHERE false` beside its placeholder, an
 * arm of the union's append relation PostgreSQL plans no read of (sql/bind.ts Binder body, `emptyWhere`); else the
 * second alone, the first, which no row meets, pruned.
 */
export const specified = (b: Bounds): ReadonlyArray<Read> =>
	meet(b.bounds) ? ["R", "R"] : b.placeholder ? ["WHERE false", "R"] : ["R"]

/** The ORs a range of R's x stands beside, each a situation. */
export const ors = [
	"an OR of x, each arm a seek of the range",
	"an OR of id, which the range binds not, a filter",
	"an OR of x one of whose arms the range meets not, that arm pruned"
] as const

export type Or = (typeof ors)[number]

const x = col("r", "x")

/**
 * `SELECT r.id FROM r WHERE r.k = 1 AND r.x >= low AND r.x <= high AND (arm OR arm')`: x between $1 and $2 beside an OR
 * of x at $3 and $4, or of id at them; or x between 5 and 9 beside an OR of x below 3 or at least $1.
 */
export const rangeStatementOf = (o: Or): Select => {
	const [low, high, arms] =
		o === "an OR of x, each arm a seek of the range"
			? [
					param(1, types.integer),
					param(2, types.integer),
					[
						binary("<=", x, param(3, types.integer)),
						binary(">=", x, param(4, types.integer))
					] as const
				]
			: o === "an OR of id, which the range binds not, a filter"
				? [
						param(1, types.integer),
						param(2, types.integer),
						[
							eq(col("r", "id"), param(3, types.integer)),
							eq(col("r", "id"), param(4, types.integer))
						] as const
					]
				: [
						lit.int(5, types.integer),
						lit.int(9, types.integer),
						[
							binary("<=", x, lit.int(3, types.integer)),
							binary(">=", x, param(1, types.integer))
						] as const
					]
	return select(
		keyedSet(
			[target(col("r", "id"))],
			[table("app", "r", "r")],
			and([
				eq(col("r", "k"), lit.int(1, types.integer)),
				binary(">=", x, low),
				binary("<=", x, high),
				or(arms)
			]),
			"a read of R"
		)
	)
}

/**
 * The conditions of each seek the bound read of R reads (`conditionsOf`): of each arm of the UNION ALL its FROM's
 * derived table reads, or of the one read it is where it reads no union.
 */
const seeksOf = (bound: Select): ReadonlyArray<ReadonlyArray<Expr>> => {
	const body = bound.body
	const [item] = body.kind === "core" ? body.from : []
	return item?.kind === "derived" && item.query.body.kind === "setOp"
		? Arr.map(item.query.body.arms, conditionsOf)
		: [conditionsOf(body)]
}

/** Whether a condition compares R's x, the range's key, on its left, under whichever alias the binding gives R. */
const readsX = (e: Expr): boolean =>
	e.kind === "binary" && e.left.kind === "column" && e.left.column === "x"

/**
 * What the specification states of each OR, as the count of the seeks the read reads and, of each, the comparisons of
 * x it holds: an OR of x two seeks, each the range's two bounds and its arm; an OR of id one read, its two bounds the
 * range's, the OR a filter; an OR of x one of whose arms the range meets not one seek, the other arm's.
 */
export const rangeSpecified = (o: Or): ReadonlyArray<number> => {
	switch (o) {
		case "an OR of x, each arm a seek of the range":
			return [3, 3]
		case "an OR of id, which the range binds not, a filter":
			return [2]
		case "an OR of x one of whose arms the range meets not, that arm pruned":
			return [3]
	}
}

/** The comparisons of x each seek of the bound read holds (`rangeSpecified`). */
export const xComparisonsOf = (bound: Select): ReadonlyArray<number> =>
	Arr.map(seeksOf(bound), (seek) => Arr.filter(seek, readsX).length)
