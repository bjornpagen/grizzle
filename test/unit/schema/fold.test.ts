/**
 * Sequences' accumulated counts and folds (g.accumulated, g.fold, g.Monoid): an accumulated attribute is written into
 * its relation's description as accumulated from its start, and a fold as its family's name, its monoid and its two
 * sides, the step over the member and the end over the owner, each in its terms' order.
 *
 * Oracle: the specification, g.accumulated's and g.fold's JSDoc and the description's Writing and ConstraintRule nodes.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const monoids = ["count", "sum", "max"] as const
type Monoid = (typeof monoids)[number]

/** A bag of lines: the owner's count and total accumulated, each line's running pair, the fold by `monoid`. */
const exportsOf = (monoid: Monoid): Record<string, unknown> => {
	const start = monoid === "max" ? -2147483648n : 0n
	const Bag = g.relation(
		"Bag",
		{ bag: g.sha256, n: g.accumulated(g.natural, 0n), total: g.accumulated(g.int4, start) },
		(b) => [b.bag]
	)
	const Line = g.relation(
		"Line",
		{
			bag: g.sha256,
			at: g.natural,
			w: g.int4,
			before: g.accumulated(g.int4, start),
			after: g.accumulated(g.int4, start)
		},
		(l) => [l.bag, l.at]
	)
	const lines = g.sequence(
		"lines",
		g.hidden,
		g.on(Line, (l) => [l.bag, l.at]),
		g.slots(Bag, (b) => b.n),
		() => g.callerWritten
	)
	const lineTotal = g.fold(
		"lineTotal",
		g.hidden,
		lines,
		g.Monoid[monoid],
		g.on(Line, (l) => [l.bag, l.w, l.before, l.after]),
		g.on(Bag, (b) => [b.bag, b.total])
	)
	return { L: g.schema("L", [Bag, Line], [lines, lineTotal]) }
}

export const aFoldIsDescribedByItsFamilyMonoidAndSides = property.exhaust(
	finite((source) => source.draw(element(monoids))),
	{
		needs: {},
		situations: [],
		check: () => (monoid: Monoid) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries(exportsOf(monoid)), ([name, value]) => ({
						module: "cases.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", "a family and its fold are described")
				const input = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () => assert.fail("the layer L"))
				const fold = Option.getOrElse(
					Arr.findFirst(layer.constraints, (c) => c.name === "lineTotal"),
					() => assert.fail("the fold lineTotal")
				)
				const attrs = (side: { readonly terms: ReadonlyArray<unknown> }): ReadonlyArray<unknown> =>
					Arr.map(side.terms, (t) => (t as { readonly attribute: string }).attribute)
				assert.ok(fold.rule.kind === "fold", "the fold is a fold")
				if (fold.rule.kind === "fold") {
					assert.deepEqual(
						{
							family: fold.rule.family,
							monoid: fold.rule.monoid,
							step: [fold.rule.step.relation, ...attrs(fold.rule.step)],
							end: [fold.rule.end.relation, ...attrs(fold.rule.end)]
						},
						{
							family: "lines",
							monoid,
							step: ["Line", "bag", "w", "before", "after"],
							end: ["Bag", "bag", "total"]
						},
						"its family, monoid and sides"
					)
				}
				const bag = Option.getOrElse(
					Arr.findFirst(layer.relations, (r) => r.name === "Bag"),
					() => assert.fail("the owner Bag")
				)
				assert.ok(bag.definition.kind === "base", "Bag is a base relation")
				if (bag.definition.kind === "base") {
					assert.deepEqual(
						Arr.map(bag.definition.attributes, (a) => [a.name, a.writing]),
						[
							["bag", { kind: "caller" }],
							["n", { kind: "accumulated", start: { kind: "integer", integer: "0" } }],
							[
								"total",
								{
									kind: "accumulated",
									start: { kind: "integer", integer: monoid === "max" ? "-2147483648" : "0" }
								}
							]
						],
						"its accumulators, each from its start"
					)
				}
			}),
		oracle: { kind: "specification", name: "g.fold's and g.accumulated's JSDoc, the Writing and ConstraintRule nodes" },
		box: "a sequence and its fold by each monoid",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "\t\t\t\t\t\tmonoid,\n",
				replacement: '\t\t\t\t\t\tmonoid: "sum",\n',
				why: "A fold described by another monoid than its own combines its members otherwise."
			},
			{
				file: "packages/schema/src/index.ts",
				original: 'start: { kind: "integer", integer: start.toString() }',
				replacement: 'start: { kind: "integer", integer: "0" }',
				why: "An accumulator described from 0 whatever its start: a max fold's identity is its type's least value."
			}
		]
	}
)
