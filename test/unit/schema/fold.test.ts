/**
 * Families' accumulated counts and folds (g.accumulated, g.fold, g.Monoid, g.running): an accumulated attribute is
 * written into its relation's description as accumulated from its monoid's identity on its type, and a fold as its
 * family's name, its monoid and its two sides: the step over the member, the family's group then the fold's value
 * (none for a count) and running pair, and the end over the owner, its key then the end.
 *
 * Oracle: the specification, g.accumulated's and g.fold's JSDoc and the description's Writing and ConstraintRule nodes.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const monoids = ["count", "sum", "max"] as const
type Monoid = (typeof monoids)[number]

/** The bag and its lines, their totals and running pairs accumulated by `monoid`, and the family of lines. */
const bagsOf = <const M extends Monoid>(monoid: M) => {
	const Bag = g.relation(
		"Bag",
		{
			bag: g.sha256,
			n: g.accumulated(g.natural, g.Monoid.count),
			total: g.accumulated(g.int4, monoid)
		},
		(b) => [b.bag]
	)
	const Line = g.relation(
		"Line",
		{
			bag: g.sha256,
			at: g.natural,
			w: g.int4,
			before: g.accumulated(g.int4, monoid),
			after: g.accumulated(g.int4, monoid)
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
	return { Bag, Line, lines }
}

/** The layer of the bags by `monoid` and their fold by it. */
const layers: Readonly<Record<Monoid, () => unknown>> = {
	count: () => {
		const { Bag, Line, lines } = bagsOf(g.Monoid.count)
		const total = g.fold(
			"lineTotal",
			g.hidden,
			lines,
			g.Monoid.count,
			() => g.countStep(g.notRunning),
			(b) => b.n
		)
		return g.schema("L", [Bag, Line], [lines, total])
	},
	sum: () => {
		const { Bag, Line, lines } = bagsOf(g.Monoid.sum)
		const total = g.fold(
			"lineTotal",
			g.hidden,
			lines,
			g.Monoid.sum,
			(l) => g.valueStep(l.w, g.running(l.before, l.after)),
			(b) => b.total
		)
		return g.schema("L", [Bag, Line], [lines, total])
	},
	max: () => {
		const { Bag, Line, lines } = bagsOf(g.Monoid.max)
		const total = g.fold(
			"lineTotal",
			g.hidden,
			lines,
			g.Monoid.max,
			(l) => g.valueStep(l.w, g.running(l.before, l.after)),
			(b) => b.total
		)
		return g.schema("L", [Bag, Line], [lines, total])
	}
}

const exportsOf = (monoid: Monoid): Record<string, unknown> => ({ L: layers[monoid]() })

/** A fold as the test reads it. */
interface FoldShape {
	readonly family: string
	readonly monoid: D.Monoid
	readonly step: ReadonlyArray<string>
	readonly end: ReadonlyArray<string>
}

/** Each monoid's fold: the step the family's group then its own attributes, the end the owner's key then its end. */
const expected: Readonly<Record<Monoid, FoldShape>> = {
	count: { family: "lines", monoid: "count", step: ["Line", "bag"], end: ["Bag", "bag", "n"] },
	sum: {
		family: "lines",
		monoid: "sum",
		step: ["Line", "bag", "w", "before", "after"],
		end: ["Bag", "bag", "total"]
	},
	max: {
		family: "lines",
		monoid: "max",
		step: ["Line", "bag", "w", "before", "after"],
		end: ["Bag", "bag", "total"]
	}
}

const termName = (t: D.Term): string => t.attribute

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
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer L")
				)
				const fold = Option.getOrElse(
					Arr.findFirst(layer.constraints, (c) => c.name === "lineTotal"),
					() => assert.fail("the fold lineTotal")
				)
				assert.ok(fold.rule.kind === "fold", "the fold is a fold")
				assert.deepEqual<FoldShape>(
					{
						family: fold.rule.family,
						monoid: fold.rule.monoid,
						step: [fold.rule.step.relation, ...Arr.map(fold.rule.step.terms, termName)],
						end: [fold.rule.end.relation, ...Arr.map(fold.rule.end.terms, termName)]
					},
					expected[monoid],
					"its family, monoid and sides"
				)
				const bag = Option.getOrElse(
					Arr.findFirst(layer.relations, (r) => r.name === "Bag"),
					() => assert.fail("the owner Bag")
				)
				assert.ok(bag.definition.kind === "base", "Bag is a base relation")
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
					"its accumulators, each from its monoid's identity"
				)
			}),
		oracle: {
			kind: "specification",
			name: "g.fold's and g.accumulated's JSDoc, the Writing and ConstraintRule nodes"
		},
		box: "a sequence and its fold by each monoid",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "\t\t\t\tmonoid,\n\t\t\t\tstep: {",
				replacement: '\t\t\t\tmonoid: "sum",\n\t\t\t\tstep: {',
				why: "A fold described by another monoid than its own combines its members otherwise."
			},
			{
				file: "packages/schema/src/index.ts",
				original: '(monoid === "max" ? leastOf[type.ty[1]] : 0n).toString()',
				replacement: '"0"',
				why: "A max accumulator described from 0: a max fold's identity is its type's least value."
			},
			{
				file: "packages/schema/src/schema.ts",
				original: "terms: [g0, ...gs, ...valueTerms, ...s.running.pair.map(attribute)],",
				replacement: "terms: [...valueTerms, ...s.running.pair.map(attribute), g0, ...gs],",
				why: "A fold's step leads with its value instead of its family's group, so the checker pairs the value with the owner's key."
			}
		]
	}
)

export const filteredAndSumArmFoldsDescribeSelectionAndSumFieldTerm = property.exhaust(
	finite((source) => source.draw(element(["count", "sum", "max"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (monoid) =>
			Effect.sync(() => {
				const Kind = g.enumeration("Kind", ["fixed", "other"])
				const Spec = g.sum(
					"Spec",
					Kind,
					{ fixed: { weight: g.int4 }, other: {} },
					{ fixed: g.noCheck, other: g.noCheck }
				)
				const Bag = g.relation(
					"Bag",
					{
						bag: g.sha256,
						n: g.accumulated(g.natural, g.Monoid.count),
						fixedN: g.accumulated(g.natural, g.Monoid.count),
						fixedAgg: g.accumulated(g.int4, monoid === "count" ? g.Monoid.sum : monoid)
					},
					(b) => [b.bag]
				)
				const Line = g.relation(
					"Line",
					{ bag: g.sha256, at: g.natural, tier: g.int4, spec: Spec },
					(l) => [l.bag, l.at]
				)
				const lines = g.counted(
					"lines",
					g.hidden,
					g.on(Line, (l) => [l.bag]),
					g.slots(Bag, (b) => b.n)
				)
				const filtered = g.select(lines, (l) => g.ge(l.tier, g.int4.of(2n)))
				const fold =
					monoid === "count"
						? g.fold(
								"filteredFold",
								g.hidden,
								filtered,
								g.Monoid.count,
								() => g.countStep(g.notRunning),
								(b) => b.fixedN
							)
						: g.fold(
								"filteredFold",
								g.hidden,
								filtered,
								monoid,
								(l) => g.valueStep(Spec.field(l.spec, "fixed", "weight"), g.notRunning),
								(b) => b.fixedAgg
							)
				const L = g.schema("L", [Bag, Line], [lines, fold])
				const described = descOf(repoRoot, [{ module: "cases.schema.ts", export: "L", value: L }])
				assert.ok(
					described.kind !== "refused",
					`filtered & sum-arm fold is described: ${described.kind === "refused" ? JSON.stringify(described.refusals) : ""}`
				)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer L")
				)
				const f = Option.getOrElse(
					Arr.findFirst(layer.constraints, (c) => c.name === "filteredFold"),
					() => assert.fail("the fold filteredFold")
				)
				assert.ok(f.rule.kind === "fold", "filteredFold is a fold")
				assert.equal(
					f.rule.step.where.length,
					1,
					"g.select(family, pred) lowers its where conjunct"
				)
				if (monoid === "count") {
					assert.deepEqual(f.rule.step.terms, [{ kind: "attribute", attribute: "bag" }])
				} else {
					assert.deepEqual(f.rule.step.terms, [
						{ kind: "attribute", attribute: "bag" },
						{ kind: "sumField", attribute: "spec", tag: "fixed", field: "weight" }
					])
				}
			}),
		oracle: {
			kind: "specification",
			name: "g.select(family, pred) and Sum.field(cell, tag, field) lower to step.where and TermSumField"
		},
		box: "a filtered and sum-arm fold across count, sum, and max",
		kept: [],
		kills: []
	}
)
