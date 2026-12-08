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
	param,
	select,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { planRequests } from "#compiler/sql/plan.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { type AccessIndexRequest, keyTermText } from "#compiler/sql/requests.ts"

/**
 * R(k, x, s, t) keyed by k: x a vector of many values, which pgvector's B-tree class keys by its `=`, and s and t ranges,
 * which GiST serves by their Allen relations and a B-tree by their equality (physical/access/catalog.ts columnOf).
 */
const rTable: BindTable = {
	relation: "R",
	columns: new Map([
		[
			"k",
			{ kind: "scalar", column: { kind: "field", field: "k" }, holds: "many", fixesOrder: true }
		],
		[
			"x",
			{
				kind: "vector",
				column: { kind: "field", field: "x" },
				holds: "many",
				fixesOrder: false,
				cosine: { kind: "vectorCosine", schema: "vector_ext" }
			}
		],
		[
			"s",
			{ kind: "allen", column: { kind: "field", field: "s" }, holds: "many", fixesOrder: true }
		],
		["t", { kind: "allen", column: { kind: "field", field: "t" }, holds: "many", fixesOrder: true }]
	]),
	keys: [["k"]],
	hashRow: { kind: "none" },
	digests: new Map(),
	types: new Map(),
	namedFamilies: new Map()
}

/** The catalog of R alone, of the schema `app`. */
export const catalog: ReadCatalog = {
	table: (key) => (key === nameKey({ schema: "app", name: "r" }) ? rTable : undefined),
	view: () => undefined,
	fired: () => undefined,
	domainContains: () => false,
	installed: new Set(["app"]),
	namedBase: () => undefined
}

/**
 * The reads a case binds, each a situation: the public oracle's floor case 7 (a negation of Rel0x0 at its vector and
 * its range, two equalities), a range's equality alone, a range's equality beside another range's Allen relation, and
 * both beside a computed key's equality, the GiST computed-key ICE of the served oracle's draws (installed-types.test.ts,
 * file.test.ts): a CASE over a column equated beside a range's Allen relation asked GiST of the computed key, which
 * the index engine holds no GiST key of (physical/indexes/engine.ts `heldKeys`).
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

/** The statement of a read: R's k at its conjuncts, under the alias `r`. */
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
	return select(
		keyedSet(
			[target(col("r", "k"))],
			[table("app", "r", "r")],
			rest.length === 0 ? only : and(conjuncts),
			"a read of R"
		)
	)
}

/** What a read asks of R's indexes: each request's method, keys, fixed keys and use. */
export const requestsOf = (plan: ReadPlan<AccessIndexRequest>) =>
	Arr.map(
		Arr.filter(planRequests(plan), (r) => r.relation === "R"),
		(r) => ({
			method: r.method,
			keys: Arr.map(r.keys, (k) => keyTermText(k.column)),
			fixed: r.fixed,
			use: r.use
		})
	)

/**
 * The request the specification states of each read: a range's equality is an equality like any column's, a B-tree's
 * (pgvector's `=` and range_ops' B-tree class), so beside a vector's equality and alone it is one equality lookup of
 * the columns bound, in name order; beside another range's Allen relation it is the GiST request of the relation, the
 * equality ahead of the range its relation reads, through range_ops' GiST class, fixed by one key; and beside a computed
 * key's equality too, that same request, the computed key a filter beside it, since a GiST index the plan creates keys
 * columns alone (sql/bind.ts #classified).
 */
/** A request as a read asks it of R (`requestsOf`). */
type Asked = ReturnType<typeof requestsOf>[number]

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
