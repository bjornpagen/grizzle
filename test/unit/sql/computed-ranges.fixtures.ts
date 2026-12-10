/**
 * What computed-ranges.test.ts reads: its one table of a key, a range and a text, and the reads of it each case binds,
 * each a range of a computed key of the table's row.
 */

import { Array as Arr } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Expr, Select } from "#compiler/sql/ast.ts"
import { nameKey } from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	and,
	binary,
	call,
	cast,
	col,
	eq,
	keyedSet,
	namedType,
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
import { installedTypes } from "#compiler/sql/type-schemas.ts"

/** The domain `app.d_domain` over integer, which R's d is declared by. */
const dDomain: TypeRef = namedType(installedTypes("app"), "d_domain", [])

/**
 * R(k, s, n, d) keyed by k: k an integer, s an int4range, which GiST serves by its Allen relations, n a text, and d of
 * the domain `app.d_domain` over integer, each of the PostgreSQL type its BindColumn `types` states, by which a
 * computed key's endpoint of s is an int4, a case fold of n a text no bound sizes (sql/requests.ts computedKeyType),
 * and d's cast to integer its base, which PostgreSQL makes no conversion of (sql/bind.ts relabeled).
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
			"n",
			{
				kind: "text",
				column: { kind: "field", field: "n" },
				types: { own: types.text, base: types.text, identity: true },
				holds: "many",
				fixesOrder: true,
				bytes: "bounded"
			}
		],
		[
			"d",
			{
				kind: "scalar",
				column: { kind: "field", field: "d" },
				types: { own: dDomain, base: types.integer, identity: true },
				holds: "many",
				fixesOrder: true
			}
		]
	]),
	keys: [["k"]],
	hashRow: { kind: "none" },
	digests: new Map(),
	computed: new Map(),
	namedFamilies: new Map([[dDomain.name, "int4"]])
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
 * The reads a case binds, each a situation: a range's lower bound ranged, between two values, and fixed beside its
 * upper bound ranged, as an Allen relation's key arm reads a range (allen/table.ts); a range's width ranged, the
 * difference of its endpoints, an int4; a text's case fold ranged, `lower` of a text, which no bound sizes; and a
 * domain's field cast to its base between two values, a cast PostgreSQL makes no conversion of, which a binding binds as
 * the field, and which no comparison's uncasting strips from a BETWEEN (sql/uncast.ts), as none does from a view's
 * conjunct pushed past its barrier (sql/bind.ts relabeled); and three ORs, read by their arms (sql/bind.ts armsOf):
 * a range's lower bound fixed beside its upper bound ranged, or its lower bound ranged, two arms of an Allen relation's
 * cover; a text's case fold fixed, or ranged, a key no bound sizes in both arms; a text's case fold fixed, or the key
 * fixed, a key no bound sizes an arm's equality alone; and a text's upper case fixed beside an OR of its case fold
 * fixed or a range's lower bound ranged, two keys no bound sizes, a conjunct's and an arm's.
 */
export const computedRanges = [
	"a range's lower bound ranged",
	"a range's lower bound between two values",
	"a range's lower bound fixed beside its upper bound ranged",
	"a range's width ranged",
	"a text's case fold ranged",
	"a domain's field cast to its base between two values",
	"a range's lower bound fixed beside its upper bound ranged, or its lower bound ranged",
	"a text's case fold fixed, or ranged",
	"a text's case fold fixed, or the key fixed",
	"a text's upper case fixed beside its case fold fixed or a range's lower bound ranged"
] as const

export type ComputedRange = (typeof computedRanges)[number]

const lowerS: Expr = call("lower", [col("r", "s")])

const upperS: Expr = call("upper", [col("r", "s")])

const lowerN: Expr = call("lower", [col("r", "n")])

/** The conjuncts of a read, over R under the alias `r`. */
const conjunctsOf = (read: ComputedRange): Arr.NonEmptyReadonlyArray<Expr> => {
	switch (read) {
		case "a range's lower bound ranged":
			return [binary(">=", lowerS, param(1, types.integer))]
		case "a range's lower bound between two values":
			return [
				{
					kind: "between",
					expr: lowerS,
					low: param(1, types.integer),
					high: param(2, types.integer),
					not: false
				}
			]
		case "a range's lower bound fixed beside its upper bound ranged":
			return [eq(lowerS, param(1, types.integer)), binary("<", upperS, param(2, types.integer))]
		case "a range's width ranged":
			return [binary(">", binary("-", upperS, lowerS), param(1, types.integer))]
		case "a text's case fold ranged":
			return [binary(">=", lowerN, param(1, types.text))]
		case "a domain's field cast to its base between two values":
			return [
				{
					kind: "between",
					expr: cast(col("r", "d"), types.integer),
					low: param(1, types.integer),
					high: param(2, types.integer),
					not: false
				}
			]
		case "a range's lower bound fixed beside its upper bound ranged, or its lower bound ranged":
			return [
				or([
					and([eq(lowerS, param(1, types.integer)), binary("<", upperS, param(2, types.integer))]),
					binary(">=", lowerS, param(3, types.integer))
				])
			]
		case "a text's case fold fixed, or ranged":
			return [or([eq(lowerN, param(1, types.text)), binary(">=", lowerN, param(2, types.text))])]
		case "a text's case fold fixed, or the key fixed":
			return [or([eq(lowerN, param(1, types.text)), eq(col("r", "k"), param(2, types.integer))])]
		case "a text's upper case fixed beside its case fold fixed or a range's lower bound ranged":
			return [
				eq(call("upper", [col("r", "n")]), param(1, types.text)),
				or([eq(lowerN, param(2, types.text)), binary(">=", lowerS, param(3, types.integer))])
			]
	}
}

/** The statement of a read: R's k at its conjuncts, under the alias `r`. */
export const statementOf = (read: ComputedRange): Select => {
	const conjuncts = conjunctsOf(read)
	const [only, ...rest] = conjuncts
	return select(
		keyedSet(
			[target(col("r", "k"))],
			[table("app", "r", "r")],
			[rest.length === 0 ? only : and(conjuncts)],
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
			keys: Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column)),
			fixed: r.keys.equality.length,
			use: r.use
		})
	)

/** A request as a read asks it of R (`requestsOf`). */
type Asked = ReturnType<typeof requestsOf>[number]

/** A computed key's identity, its request's key text (sql/requests.ts keyTermText): its expression printed in no
 * schema, every builtin function qualified by pg_catalog. */
const lowerKey = '("pg_catalog"."lower"("s"))'

const upperKey = '("pg_catalog"."upper"("s"))'

/**
 * The request the specification states of each read: a range of a computed key a B-tree entry holds, a range's endpoint
 * of its subtype and the difference of two, is a B-tree's range of the key's expression, past the computed keys its
 * equalities fix; a range of one no bound sizes, a text's case fold, is a filter of the read whole, which asks no index,
 * since no hash index orders a value; a range of a field's cast PostgreSQL makes no conversion of is the field's, which
 * a B-tree of the field serves, as the cast's equality binds the field (sql/bind.ts keyOf). An OR's arms are each read
 * as a read of the arm alone, each its own request, where every arm reaches its rows through an index, and none
 * otherwise: an arm's equality of a key no bound sizes is a lookup, which a hash index on it serves
 * (physical/indexes/coverage.ts coveredOf), as a conjunct's is, and a range of it reaches no index, which leaves its
 * OR a filter of the read whole; the read's one such key is its conjuncts' where they hold one, the lookup a read of
 * them alone, its arms read only where its conjuncts' access is whole.
 */
export const specified = (read: ComputedRange): Array<Asked> => {
	switch (read) {
		case "a range's lower bound ranged":
		case "a range's lower bound between two values":
			return [{ method: "btree", keys: [lowerKey], fixed: 0, use: "range" }]
		case "a range's lower bound fixed beside its upper bound ranged":
			return [{ method: "btree", keys: [lowerKey, upperKey], fixed: 1, use: "range" }]
		case "a range's width ranged":
			return [
				{
					method: "btree",
					keys: ['("pg_catalog"."upper"("s") - "pg_catalog"."lower"("s"))'],
					fixed: 0,
					use: "range"
				}
			]
		case "a text's case fold ranged":
			return []
		case "a domain's field cast to its base between two values":
			return [{ method: "btree", keys: ["d"], fixed: 0, use: "range" }]
		case "a range's lower bound fixed beside its upper bound ranged, or its lower bound ranged":
			return [
				{ method: "btree", keys: [lowerKey, upperKey], fixed: 1, use: "range" },
				{ method: "btree", keys: [lowerKey], fixed: 0, use: "range" }
			]
		case "a text's case fold fixed, or ranged":
			return []
		case "a text's case fold fixed, or the key fixed":
			return [
				{
					method: "btree",
					keys: ['("pg_catalog"."lower"("n"))'],
					fixed: 1,
					use: "equality lookup"
				},
				{ method: "btree", keys: ["k"], fixed: 1, use: "key lookup" }
			]
		case "a text's upper case fixed beside its case fold fixed or a range's lower bound ranged":
			return [
				{ method: "btree", keys: ['("pg_catalog"."upper"("n"))'], fixed: 1, use: "equality lookup" }
			]
	}
}
