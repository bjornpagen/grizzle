/**
 * A rule's aggregate heads as the description holds them: `r.count()` is a count head, and `r.sum`, `r.mean`, `r.min`
 * and `r.max` an aggregate head naming its function over its argument's term; every other attribute of the head stays
 * a term (a grouping term).
 *
 * Oracle: the specification, desc.ts's Head (`count`, `aggregate` with its AggregateFn and argument).
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Score = g.refinement("TallyScore", g.int4)
const Fact = g.relation(
	"Tally",
	{ id: g.int8, group: g.str.bytes(16), amount: g.int4, score: Score, at: g.timestamp },
	(f) => [f.id]
)
const L = g.schema("Tallies", [Fact], [])

const heads = ["count", "sum", "mean", "min", "max"] as const
type HeadCase = (typeof heads)[number]

/** Each case's read: Tally grouped by its group, its `value` the aggregate under test. */
const reads: Readonly<Record<HeadCase, () => unknown>> = {
	count: () =>
		g.query("tallied", L).rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r
				.atom(Fact, { id: f.id, group: f.group })
				.project({ group: f.group, value: r.count() })
		}),
	sum: () =>
		g.query("tallied", L).rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r
				.atom(Fact, { group: f.group, amount: f.amount })
				.project({ group: f.group, value: r.sum(f.amount) })
		}),
	mean: () =>
		g.query("tallied", L).rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r
				.atom(Fact, { group: f.group, score: f.score })
				.project({ group: f.group, value: r.mean(f.score) })
		}),
	min: () =>
		g.query("tallied", L).rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r
				.atom(Fact, { group: f.group, at: f.at })
				.project({ group: f.group, value: r.min(f.at) })
		}),
	max: () =>
		g.query("tallied", L).rule((r) => {
			const { f } = r.vars({ f: Fact })
			return r
				.atom(Fact, { group: f.group, score: f.score })
				.project({ group: f.group, value: r.max(f.score) })
		})
}

/** The atom attribute each aggregate's argument reads, as the rule's first atom binds it. */
const argumentOf: Readonly<Record<Exclude<HeadCase, "count">, string>> = {
	sum: "amount",
	mean: "score",
	min: "at",
	max: "score"
}

/** A head with its spans and atom indices dropped: its kind, its function and the attribute its argument reads. */
type Shape =
	| { readonly kind: "term"; readonly attribute: string }
	| { readonly kind: "count" }
	| { readonly kind: "countNatural" }
	| { readonly kind: "aggregate"; readonly fn: D.AggregateFn; readonly attribute: string }

const attributeOf = (e: D.Expr): string => (e.kind === "attribute" ? e.attribute : `<${e.kind}>`)

const shapeOf = (h: D.Head): Shape => {
	switch (h.kind) {
		case "term":
			return { kind: "term", attribute: attributeOf(h.value) }
		case "count":
			return { kind: "count" }
		case "countNatural":
			return { kind: "countNatural" }
		case "aggregate":
			return { kind: "aggregate", fn: h.fn, attribute: attributeOf(h.arg) }
	}
}

const expected = (c: HeadCase): Shape =>
	c === "count" ? { kind: "countNatural" } : { kind: "aggregate", fn: c, attribute: argumentOf[c] }

export const anAggregateHeadIsDescribedAsItsFunctionOverItsArgument = property.exhaust(
	finite((source) => source.draw(element(heads))),
	{
		needs: {},
		situations: [],
		check: () => (c: HeadCase) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "tallies.schema.ts", export: "L", value: L },
					{ module: "tallies.schema.ts", export: "read", value: reads[c]() }
				])
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				assert.ok(query.body.kind === "rules", "the read is one rule")
				const projection = Rec.fromEntries(
					Arr.map(query.body.arms[0].projection, (p) => [p.name, shapeOf(p.head)] as const)
				)
				assert.deepEqual(
					projection,
					{ group: { kind: "term", attribute: "group" }, value: expected(c) },
					"the grouping term, then the aggregate over its argument"
				)
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts's Head: count, and aggregate with its function"
		},
		box: "each aggregate a head takes: count, sum, mean, min, max",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/rule.ts",
				original:
					'aggregateOf(["prim", "natural"], [], "valued", () => ({ kind: "countNatural" }))',
				replacement:
					'aggregateOf(["prim", "natural"], [], "valued", () => ({ kind: "aggregate", fn: "sum", arg: { kind: "literal", value: { kind: "integer", integer: "1" } } }))',
				why: "A count lowers as a sum of ones: the description no longer states a count."
			},
			{
				file: "packages/schema/src/rule.ts",
				original: 'aggregateAs(applied("max", arg.ty, arg))',
				replacement: 'aggregateAs(applied("min", arg.ty, arg))',
				why: "A max lowers as a min: the least value stands for the greatest."
			},
			{
				file: "packages/schema/src/rule.ts",
				original: 'head: "head" in v ? v.head(l) : { kind: "term", value: v.expr(l) }',
				replacement: 'head: { kind: "countNatural" }',
				why: "Every head lowers as a count: a grouping term is lost."
			}
		]
	}
)
