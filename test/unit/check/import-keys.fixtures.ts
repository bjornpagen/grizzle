/** What the property of import-keys.test.ts reads: its schema, its box and the nodes of a case's checked reader. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { checking, checkOptions } from "#test/support/policy.ts"

const Item = relation("Item", { id: int4, a: int4, b: int4 }, ["id"])
const Keys = schema("ImportKeys", [Item], [])

/** The imported query: the items at its two parameters, `a` and `b`. */
const itemsAt = query(Keys).rule((r) => {
	const { id, a, b } = v(Item, "item")
	return r
		.match(Item, { id, a, b })
		.where(Logic.eq(a, param("a", int4)), Logic.eq(b, param("b", int4)))
		.find({ id })
})

/**
 * The names a reader's parameters are drawn from: plain ones, and ones that hold a space, `=` and `:`, which spell a
 * second binding inside a first's name.
 */
const names = ["w", "x", "y", "z", "x b=p:y", "y b=p:z"] as const

type Name = (typeof names)[number]

/** A case: the four distinct parameters of the reader, its first import bound at the first two, its second at the rest. */
export type Bound = readonly [Name, Name, Name, Name]

/** Every case: each four distinct names, in order. */
export const box: Arr.NonEmptyReadonlyArray<Bound> = nonEmpty(
	Arr.flatMap(names, (p) =>
		Arr.flatMap(names, (q) =>
			Arr.flatMap(names, (s) =>
				Arr.flatMap(names, (t): ReadonlyArray<Bound> =>
					new Set([p, q, s, t]).size === 4 ? [[p, q, s, t]] : []
				)
			)
		)
	),
	"four distinct names of six"
)

/** The nodes of the reader of `bound`, two imports of itemsAt each bound to two of its parameters, checked. */
export const nodesAt = (bound: readonly [string, string, string, string]): number => {
	const [p, q, s, t] = bound
	const reader = query(Keys).rule((r) => {
		const first = itemsAt.bind({ a: param(p, int4), b: param(q, int4) })
		const second = itemsAt.bind({ a: param(s, int4), b: param(t, int4) })
		const { id: one } = v(first, "first")
		const { id: two } = v(second, "second")
		return r.match(first, { id: one }).match(second, { id: two }).find({ one, two })
	})
	const checked = succeeded(
		checkQuery(
			checking(Keys),
			succeeded(queryInput(reader), "a query value").desc,
			checkOptions("query")
		),
		"the reader checks"
	)
	return topoOrder(checked.dag).length
}

/** The nodes of the reader at four plain names, each a parameter of its own: two imports, each a node of its own. */
export const plainNodes = (): number => nodesAt(["p0", "p1", "p2", "p3"])
