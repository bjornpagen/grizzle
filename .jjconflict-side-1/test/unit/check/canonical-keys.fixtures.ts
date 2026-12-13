/** What the property of canonical-keys.test.ts reads: its box and the compile of each case. */

import { Array as Arr } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { heldKey } from "#compiler/ir/keys.ts"
import type { OrderKey } from "#compiler/ir/rel.ts"
import { analyzeLogical, checkerEvidence, keptNodes } from "#compiler/logical/annotate.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Type } from "#compiler/public/compute.ts"
import { float8, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { checking, checkOptions } from "#test/support/policy.ts"

/**
 * K keyed by its double precision x, and G of any rows: a union of K's x copied into x0 and x1 and of one value at
 * both per row of G, ordered by x0. Every arm holds x0 equal to x1, so x0 is a key of the union, and the order is total at
 * x0: the union's arms are a stated merge (check/merge.ts), each float through the canonical zero.
 */
const K = relation("K", { x: float8 }, ["x"])
const G = relation("G", { k: int8 }, ["k"])
/** H keyed by its k, with a payload w: a union of its rows told apart by a float literal t each arm delivers. */
const H = relation("H", { k: int8, w: int8 }, ["k"])
const Keys = schema("CanonicalKeys", [K, G, H], [])
const checked = checking(Keys)

/**
 * What the second arm delivers at both x0 and x1: a float literal, each zero, a number and each float a word names, or
 * the parameter p, one value per evaluation.
 */
export type Second =
	| { readonly kind: "literal"; readonly value: number }
	| { readonly kind: "parameter" }

export const seconds: Arr.NonEmptyReadonlyArray<Second> = [
	{ kind: "literal", value: 0 },
	{ kind: "literal", value: -0 },
	{ kind: "literal", value: 1.5 },
	{ kind: "literal", value: Number.NaN },
	{ kind: "literal", value: Number.POSITIVE_INFINITY },
	{ kind: "literal", value: Number.NEGATIVE_INFINITY },
	{ kind: "parameter" }
]

/**
 * What the checker gives the union whose second arm delivers `second` at x0 and x1: the order it completes, and
 * whether the analysis of the checked DAG proves a key of the ordered rows that order covers, as every later analysis
 * of it reads (test/support/oracle/dag-validate.ts requireTotalOrder).
 */
interface Completed {
	readonly order: ReadonlyArray<OrderKey>
	readonly covered: boolean
}

export const completedOf = (second: Second): Completed => {
	const built = query(Keys)
		.rule((r) => {
			const { x } = v(K, "k")
			return r.match(K, { x }).find({ x0: x, x1: x })
		})
		.rule((r) => {
			const { k } = v(G, "g")
			const term = () =>
				second.kind === "literal" ? Type.literal(float8, second.value) : param("p", float8)
			return r.match(G, { k }).find({ x0: term(), x1: term() })
		})
		.orderBy(["x0", "asc"])
	return completedFrom(succeeded(queryInput(built), "the union's query").desc, "the union")
}

/**
 * The order the checker completes for the query `input`, and whether the analysis of the checked DAG proves a key of the ordered
 * rows that order covers (Completed).
 */
const completedFrom = (input: Parameters<typeof checkQuery>[1], what: string): Completed => {
	const dag = succeeded(checkQuery(checked, input, checkOptions(what)), `${what} is checked`).dag
	const root = dag.root
	if (root.kind !== "OrderedResult") {
		throw new Error(`the checked root is an ordered result, not ${root.kind}`)
	}
	const order = Arr.flatMap(root.orders, (o) => o.keys)
	const ordered = new Set(Arr.map(order, (k) => k.column))
	const analysis = succeeded(
		analyzeLogical(dag, checkerEvidence, keptNodes([root.input])),
		"the checked DAG is analyzed"
	)
	return {
		order,
		covered: Arr.some(
			analysis.of(root.input).node.meta.logicalKeys,
			(k) => heldKey(k.choices, (c) => ordered.has(c)) !== undefined
		)
	}
}

/**
 * What the checker gives a union of H's rows twice, each arm delivering its own float literal t beside k and w, ordered
 * by (k, t) (Completed): the arms are a stated merge (check/merge.ts), each float through the canonical zero, and
 * told apart by t only where each arm still fixes t to its literal (logical/props.ts literalAt), so (k, t) is a key and
 * the order total as stated; else the union's key is its whole heading and the order grows to w.
 */
export const toldApartOf = (literals: readonly [number, number]): Completed => {
	const [first, second] = literals
	const built = query(Keys)
		.rule((r) => {
			const { k, w } = v(H, "h")
			return r.match(H, { k, w }).find({ k, t: Type.literal(float8, first), w })
		})
		.rule((r) => {
			const { k, w } = v(H, "h")
			return r.match(H, { k, w }).find({ k, t: Type.literal(float8, second), w })
		})
		.orderBy(["k", "asc"], ["t", "asc"])
	return completedFrom(
		succeeded(queryInput(built), "the told-apart union's query").desc,
		"the told-apart union"
	)
}
