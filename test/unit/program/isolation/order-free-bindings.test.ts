/**
 * What a field equal to several bindings the call holds is bound to depends on the statement alone, never on the
 * order its reads or its equalities stand in: the least of them by their kind, then their texts (analysis/isolation/
 * facts.ts leastBinding), over the least fixpoint of the statement's equalities (statementFacts `held`). At
 * 0a6e28ed a class was bound to its first member's binding in the order its equalities named them, found by a search
 * that cut the reads on its path, so two orders of one statement's text bound one field to different parameters.
 *
 * The box: SELECT 1 FROM app.r AS r0, app.r AS r1 WHERE r0.c_a = $1 AND r1.c_a = $2 AND [NOT] EXISTS (SELECT 1 FROM
 * app.s AS s1, app.s AS s2, app.s AS s3 WHERE s1.c_a = r0.c_a AND s3.c_a = r1.c_a AND s1.c_a = s2.c_a AND s2.c_a =
 * s3.c_a), a clique of three joined reads equal to both parameters, under EXISTS and NOT EXISTS, its FROM and its
 * four equalities in every order: 288 cases.
 *
 * Oracle: a model: each s's a bound to $1, the least of the two by text. Under EXISTS the row it finds holds its
 * clique's equalities (extract.ts foundStated), so r0's a and r1's are of the clique's class and bound to $1 too;
 * under NOT EXISTS no row is found, nothing is stated outward, and r0's a is bound to $1, r1's to $2.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { FieldBinding } from "#compiler/analysis/isolation/facts.ts"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import type { Expr, OperandSelect, CorrelatedScope } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	eq,
	exists,
	notExists,
	operandSelect,
	param,
	proved,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

/** Every order of `items`. */
const ordersOf = <A>(items: ReadonlyArray<A>): ReadonlyArray<ReadonlyArray<A>> =>
	items.length <= 1
		? [items]
		: Arr.flatMap(items, (item, i) =>
				Arr.map(ordersOf([...items.slice(0, i), ...items.slice(i + 1)]), (rest) => [item, ...rest])
			)

const INNER = ["s1", "s2", "s3"] as const

/** The clique's equalities: s1 and s3 to the outer reads, s1 to s2, s2 to s3. */
const EQUALITIES: ReadonlyArray<Expr> = [
	eq(col("s1", "c_a"), col("r0", "c_a")),
	eq(col("s3", "c_a"), col("r1", "c_a")),
	eq(col("s1", "c_a"), col("s2", "c_a")),
	eq(col("s2", "c_a"), col("s3", "c_a"))
]

/** A read's group: its a bound to the parameter `name`. */
const p = (name: string): NonEmptyReadonlyArray<FieldBinding> => [
	{ field: "a", by: { kind: "param", name } }
]

/** A polarity of the clique's test: its builder, what r0's a and r1's are bound to under it, and why. */
interface Polarity {
	readonly test: (
		inside: CorrelatedScope,
		query: (inside: CorrelatedScope) => OperandSelect
	) => Expr
	readonly outer: ReadonlyArray<NonEmptyReadonlyArray<FieldBinding>>
	readonly why: string
}

const POLARITIES: ReadonlyArray<Polarity> = [
	{
		test: exists,
		outer: [p("p1"), p("p1")],
		why: "r0's a and r1's at $1, the least of $1 and $2, which the EXISTS's row equates"
	},
	{
		test: notExists,
		outer: [p("p1"), p("p2")],
		why: "r0's a at $1, r1's at $2: NOT EXISTS states nothing outward"
	}
]

/** One case: the clique's test, its FROM order and its equalities' order. */
interface Order {
	readonly polarity: Polarity
	readonly from: ReadonlyArray<(typeof INNER)[number]>
	readonly equalities: ReadonlyArray<Expr>
}

const ORDERS = nonEmpty(
	Arr.flatMap(POLARITIES, (polarity) =>
		Arr.flatMap(ordersOf(INNER), (from) =>
			Arr.map(ordersOf(EQUALITIES), (equalities): Order => ({ polarity, from, equalities }))
		)
	),
	"every polarity and order of the clique"
)

const one = targetAs(
	{ kind: "literal", value: { kind: "int", value: 1n }, type: types.integer },
	"x"
)

const statementOf = (order: Order) =>
	select(
		proved(
			"keyed",
			core(
				[one],
				[table("app", "r", "r0"), table("app", "r", "r1")],
				[
					eq(col("r0", "c_a"), param(1, types.integer)),
					eq(col("r1", "c_a"), param(2, types.integer)),
					order.polarity.test(writtenCorrelated, () =>
						operandSelect(
							core(
								[one],
								Arr.map(order.from, (alias) => table("app", "s", alias)),
								nonEmpty(order.equalities, "the clique's equalities")
							)
						)
					)
				]
			)
		)
	)

/** A field equal to two parameters is bound to the least, whatever order its statement names its reads in. */
export const aFieldEqualToSeveralHeldBindingsIsBoundToTheLeastInEveryOrder = property.exhaust(
	finite((source) => source.draw(element(ORDERS))),
	{
		box: "r0 at $1, r1 at $2, [NOT] EXISTS over a clique s1, s2, s3 equal to both, its FROM and equalities in every order",
		needs: {},
		situations: [],
		check: () => (order: Order) =>
			Effect.sync(() => {
				const facts = memberFacts("member", [statementOf(order)], NAMES, (_s, slot) => ({
					kind: "param",
					name: `p${String(slot)}`
				}))
				const reads = facts.statements[0].reads
				assert.deepEqual<ReadonlyArray<ReadonlyArray<FieldBinding>>>(
					Arr.map(
						Arr.filter(reads, (r) => r.relation === "R"),
						(r) => r.bound
					),
					order.polarity.outer,
					order.polarity.why
				)
				assert.deepEqual(
					Arr.map(
						Arr.filter(reads, (r) => r.relation === "S"),
						(r) => r.bound
					),
					[p("p1"), p("p1"), p("p1")],
					"each s's a bound to $1, the least of $1 and $2"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: each field bound to the least binding the call holds that it equals"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/facts.ts",
				original: "\tconst held = leastBinding(bindings.filter(heldByCall))\n",
				replacement: "\tconst held = bindings.find(heldByCall)\n",
				why: "A class is bound to its first member's binding in the order its equalities name them, as at 0a6e28ed: under NOT EXISTS, whose clique's class is its own, an order whose first equality reaches r1 binds an s to $2, and the property fails."
			}
		]
	}
)
