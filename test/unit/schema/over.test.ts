/**
 * A read over served queries (`.over`) describes as the reader would write it by hand: its parameters each served
 * query's and its own, each served query an atom bound at the reader's parameters of the same names; a parameter two
 * of them declare is refused GZ0103 where `.over` was called, naming both.
 *
 * Oracle: the specification, program.ts QueryGated.over's JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Sitting = g.relation("Sitting", { stage: g.int8, child: g.int8 }, (r) => [r.stage])
const Delivery = g.schema("Delivery", [Sitting], [])

const sittings = g
	.query("sittings", Delivery)
	.params({ learner: g.int8 })
	.rule((r, p) => {
		const { stage, child } = r.vars({ s: Sitting }).s
		return r.atom(Sitting, { stage, child }).select(g.eq(child, p.learner)).project({ stage })
	})

const cases = ["own parameters apart", "a parameter named twice"] as const
type Case = (typeof cases)[number]

const readerOf = (c: Case) =>
	g
		.query("reader", Delivery)
		.over([sittings], c === "own parameters apart" ? { floor: g.int8 } : { learner: g.int8 })
		.rule((r, _p, [rows]) => {
			const { stage } = r.vars({ s: rows }).s
			return r.atom(rows, { stage }).project({ stage })
		})

/** The reader's description: its parameters' names, and its atom's source. */
const readerIn = (described: ReturnType<typeof descOf>): D.Query | undefined =>
	described.kind === "described"
		? Arr.flatMap(described.inputs, (i) =>
				Arr.flatMap(i.description.schemas, (s) => Arr.filter(s.queries, (q) => q.name === "reader"))
			)[0]
		: undefined

export const aReadOverServedQueriesIsItsBindingWrittenOut = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "over.schema.ts", export: "Delivery", value: Delivery },
					{ module: "over.schema.ts", export: "sittings", value: sittings },
					{ module: "over.schema.ts", export: "reader", value: readerOf(c) }
				])
				if (c === "a parameter named twice") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) =>
									r.code === "GZ0103" &&
									Str.includes("parameter learner is query sittings's and the reader's")(r.message)
							),
						"a parameter two declare is refused, naming both"
					)
					return
				}
				const reader = readerIn(described)
				assert.ok(reader !== undefined, "the reader is described")
				assert.deepEqual(
					Arr.sort(
						Arr.map(reader.params, (p) => p.name),
						Order.String
					),
					["floor", "learner"],
					"its parameters are the served query's and its own"
				)
				const body = reader.body
				assert.ok(body.kind === "rules", "one rule")
				const [arm] = body.arms
				const [atom] = arm.atoms
				assert.ok(atom !== undefined, "an atom")
				assert.deepEqual(
					atom.source,
					{
						kind: "query",
						name: "sittings",
						bind: [{ name: "learner", value: { kind: "param", name: "learner" } }],
						rows: []
					},
					"the served query bound at the reader's parameter of the same name"
				)
			}),
		oracle: { kind: "specification", name: "program.ts QueryGated.over's JSDoc" },
		box: "a reader over one served query, its own parameters apart and one named as the served query's",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "\t\t\treturn first < i\n",
				replacement: "\t\t\treturn false\n",
				why: "A parameter two declare is merged into one, the served query's read at the reader's own."
			}
		]
	}
)
