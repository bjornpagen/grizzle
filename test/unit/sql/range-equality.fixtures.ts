/** What range-equality.test.ts reads: its one table of two ranges and a vector, and the reads of it each case binds. */

import { Array as Arr } from "effect"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	and,
	binary,
	col,
	eq,
	keyedSet,
	lit,
	namedType,
	not,
	or,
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

/** pgvector's vector, of the extension's schema `vector_ext`. */
const vector = namedType(vectorTypes("vector_ext"), "vector", [])

/**
 * R(k, x, s, t) keyed by k: k an integer, x a vector of many values, which pgvector's B-tree class keys by its `=`, and
 * s and t int4ranges, which GiST serves by their Allen relations and a B-tree by their equality
 * (physical/access/catalog.ts columnOf).
 */
const rTable: BindTable = {
	relation: "R",
	columns: new Map([
		[
			"k",
			{
				kind: "scalar",
				column: { kind: "field", field: "k" },
				types: { own: types.integer, base: types.integer, identity: true },
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"x",
			{
				kind: "vector",
				column: { kind: "field", field: "x" },
				types: { own: vector, base: vector, identity: true },
				holds: "many",
				fixesOrder: false,
				cosine: { kind: "vectorCosine", schema: "vector_ext" }
			}
		],
		[
			"s",
			{
				kind: "allen",
				column: { kind: "field", field: "s" },
				types: { own: types.int4range, base: types.int4range, identity: true },
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"t",
			{
				kind: "allen",
				column: { kind: "field", field: "t" },
				types: { own: types.int4range, base: types.int4range, identity: true },
				holds: "many",
				fixesOrder: true
			}
		]
	]),
	keys: [["k"]],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
}

/** The catalog of R alone, of the schema `app`. */
export const catalog: ReadCatalog = {
	table: (key) => (key === nameKey({ schema: "app", name: "r" }) ? rTable : undefined),
	view: () => undefined,
	fired: () => undefined,
	domainContains: () => false,
	installed: installationSchemas(["app"], { kind: "none" }),
	namedBase: () => undefined,
	keyCarrier: "advice"
}

/**
 * The reads a case binds, each a situation: the public oracle's floor case 7 (a negation of Rel0x0 at its vector and
 * its range, two equalities), a range's equality alone, a range's equality beside another range's Allen relation, and
 * both beside a computed key's equality, the GiST computed-key ICE of the served oracle's draws (installed-types.test.ts,
 * file.test.ts): a CASE over a column equated beside a range's Allen relation asked GiST of the computed key, which
 * the index engine then held no GiST key of, an internal error.
 */
export const rangeReads = [
	"a range's equality beside a vector's",
	"a range's equality alone",
	"a range's equality beside another range's Allen relation",
	"a computed key's equality beside a range's equality and another range's Allen relation"
] as const

export type RangeRead = (typeof rangeReads)[number]

/** x's equality through pgvector's `=`, qualified by its schema, as the lowering prints it. */
const vectorEquality: Expr = {
	kind: "binary",
	op: "=",
	left: col("r", "x"),
	right: param(1, types.integer),
	schema: "vector_ext"
}

const rangeEquality: Expr = eq(col("r", "s"), param(2, types.int4range))

const allen: Expr = binary("&&", col("r", "t"), param(3, types.int4range))

/** k's successor's equality, a computed key of R's row alone (sql/bind.ts withComputedKeys). */
const computedEquality: Expr = eq(
	binary("+", col("r", "k"), lit.int(1, types.integer)),
	param(4, types.integer)
)

/** R's k at `where`, under the alias `r`. */
const readAt = (where: Expr): Select =>
	select(keyedSet([target(col("r", "k"))], [table("app", "r", "r")], [where], "a read of R"))

/** The statement of a read: R's k at its conjuncts. */
export const statementOf = (read: RangeRead): Select => {
	const conjuncts: Arr.NonEmptyReadonlyArray<Expr> =
		read === "a range's equality beside a vector's"
			? [vectorEquality, rangeEquality]
			: read === "a range's equality alone"
				? [rangeEquality]
				: read === "a range's equality beside another range's Allen relation"
					? [rangeEquality, allen]
					: [computedEquality, rangeEquality, allen]
	const [only, ...rest] = conjuncts
	return readAt(rest.length === 0 ? only : and(conjuncts))
}

/**
 * The reads of an OR of two disjuncts of t's Allen relation with $3, each a situation: the first t's GiST descent
 * `t && $3` beside a NOT of an atom no index serves, of t, `NOT $3 &< t`, or of s, `NOT $3 &< s`; the second
 * `t -|- $3`. A range formula's disjuncts are such (allen/table.generated.ts), mask 3358's `A && B AND NOT B &< A`
 * among them (physical/serving.test.ts).
 */
export const disjunctReads = [
	"a descent beside a NOT of its range's atom",
	"a descent beside a NOT of another range's atom"
] as const

export type DisjunctRead = (typeof disjunctReads)[number]

/** The statement of a read of `disjunctReads`: R's k at its OR. */
export const disjunctStatementOf = (read: DisjunctRead): Select => {
	const negated =
		read === "a descent beside a NOT of its range's atom" ? col("r", "t") : col("r", "s")
	return readAt(
		or([
			and([allen, not(binary("&<", param(3, types.int4range), negated))]),
			binary("-|-", col("r", "t"), param(3, types.int4range))
		])
	)
}

/** What a read asks of R's indexes: each request's method, keys, fixed keys and use. */
export const requestsOf = (plan: ReadPlan<AccessIndexRequest>) =>
	Arr.map(
		Arr.filter(planRequests(plan), (r) => r.relation === "R"),
		(r) => ({
			method: r.method,
			keys: Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column)),
			fixed: r.keys.equality.length,
			use: r.use
		})
	)

/** A request as a read asks it of R (`requestsOf`). */
type Asked = ReturnType<typeof requestsOf>[number]

/**
 * The request the specification states of each read: a range's equality is an equality like any column's, a B-tree's
 * (pgvector's `=` and range_ops' B-tree class), so beside a vector's equality and alone it is one equality lookup of
 * the columns bound, in name order; beside another range's Allen relation it is the GiST request of the relation, the
 * equality ahead of the range its relation reads, through range_ops' GiST class, fixed by one key; and beside a computed
 * key's equality too, that same request, the computed key a filter beside it, since a GiST index the plan creates keys
 * columns alone (sql/bind.ts #classified).
 */
export const specified = (read: RangeRead): Array<Asked> => {
	switch (read) {
		case "a range's equality beside a vector's":
			return [{ method: "btree", keys: ["s", "x"], fixed: 2, use: "equality lookup" }]
		case "a range's equality alone":
			return [{ method: "btree", keys: ["s"], fixed: 1, use: "equality lookup" }]
		case "a range's equality beside another range's Allen relation":
		case "a computed key's equality beside a range's equality and another range's Allen relation":
			return [{ method: "gist", keys: ["s", "t"], fixed: 1, use: "range predicate" }]
	}
}

/**
 * The requests the specification states of each read of `disjunctReads`: beside a NOT of t's own atom, a GiST request
 * of t for each disjunct, each read by its own descent, the NOT testing that descent's candidates (sql/bind.ts
 * OneAccess `rechecks`); beside a NOT of s's, none, the read whole: the NOT is a filter of another column, which removes
 * rows past the descent's index condition that no page bound holds (Binder #armed).
 */
export const disjunctSpecified = (read: DisjunctRead): Array<Asked> =>
	read === "a descent beside a NOT of its range's atom"
		? [
				{ method: "gist", keys: ["t"], fixed: 0, use: "range predicate" },
				{ method: "gist", keys: ["t"], fixed: 0, use: "range predicate" }
			]
		: []
