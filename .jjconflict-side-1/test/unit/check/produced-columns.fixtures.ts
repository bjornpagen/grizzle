/** What the property of produced-columns.test.ts reads: its schema, its box and the Produce heading of a case. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Record as Rec } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { checking, checkOptions } from "#test/support/policy.ts"

const Item = relation("Item", { id: int4 }, ["id"])
const Period = relation("Period", { id: int4, period: int4, a: int4, b: int4 }, ["id"])
const Produced = schema("ProducedColumns", [Item, Period], [])

/**
 * A case: how many of the producer `period`'s candidate columns, in order, the group keys of its head take: none;
 * `period`, a key reading the variable of field period; then `__produced_period` and `__produced_period_2`, each the
 * column of a parameter (`produced_period`, `produced_period_2`) bound to the importer's item, a parameter's slot named
 * `__<name>`.
 */
export type Taken = 0 | 1 | 2 | 3

export const box: Arr.NonEmptyReadonlyArray<Taken> = [0, 1, 2, 3]

/** The columns a producer named `period` may take, in the order it tries them. */
export const candidates = [
	"period",
	"__produced_period",
	"__produced_period_2",
	"__produced_period_3"
] as const

/**
 * The imported query of a case: Period's rows past both parameters, grouped by the keys that take `taken` candidates,
 * with r.range(a, b).
 */
const innerOf = (taken: Taken) =>
	query(Produced).rule((r) => {
		const { id, period, a, b } = v(Period, "s")
		const first = param("produced_period", int4)
		const second = param("produced_period_2", int4)
		const keys = Rec.fromEntries(
			Arr.take(
				[
					["p0", first],
					["p1", second]
				] as const,
				taken - 1
			)
		)
		return r
			.match(Period, { id, period, a, b })
			.where(Logic.ge(a, first))
			.where(Logic.ge(a, second))
			.find({ x: taken === 0 ? a : period, ...keys, period: r.range(a, b) })
	})

/** The heading of the Produce node of a case's query: the import, its parameters bound to each item's id. */
export const producedHeading = (taken: Taken): ReadonlyArray<string> => {
	const inner = innerOf(taken)
	const outer = query(Produced).rule((r) => {
		const { id } = v(Item, "item")
		const { x, period } = v(inner, "inner")
		const bound = inner.bind({ produced_period: id, produced_period_2: id })
		return r.match(Item, { id }).match(bound, { x, period }).find({ id, x, period })
	})
	const dag = succeeded(
		checkQuery(
			checking(Produced),
			succeeded(queryInput(outer), "a query value").desc,
			checkOptions("query")
		),
		"the query checks"
	).dag
	const [produce, ...more] = Arr.filter(topoOrder(dag), (n) => n.kind === "Produce")
	if (produce === undefined || more.length > 0) {
		return assert.fail("the query produces its ranges at one node")
	}
	return Arr.map(produce.heading, (c) => c.name)
}
