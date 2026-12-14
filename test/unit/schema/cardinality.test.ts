/**
 * A read's cardinality as the description holds it: `g.query` many tuples, `g.queryNonEmpty` at least one, `g.queryOne`
 * exactly one, and a nested relation's `g.many`, `g.nonEmpty` and `g.one` alike; every read the TypeScript API builds
 * states no premise (`none`): only den's lowering states the row a call holds. At least one and exactly one are the
 * engine's to prove where the read is compiled (desc.ts Cardinality), so the description states the claim alone.
 *
 * Oracle: the specification, desc.ts's Cardinality and Premise.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Cell = g.relation("CardCell", { id: g.int8, leaf: g.int8 }, (c) => [c.id, c.leaf])
const L = g.schema("Cardinalities", [Cell], [])

const cases = ["many", "nonEmpty", "one"] as const
type Case = (typeof cases)[number]

const starts: Readonly<Record<Case, typeof g.query>> = {
	many: g.query,
	nonEmpty: g.queryNonEmpty,
	one: g.queryOne
}
const nests: Readonly<Record<Case, typeof g.many>> = {
	many: g.many,
	nonEmpty: g.nonEmpty,
	one: g.one
}

const leavesOf = (c: Case) =>
	starts[c]("leavesOf", L)
		.params({ id: g.int8 })
		.rule((r, p) => {
			const { x } = r.vars({ x: Cell })
			return r.atom(Cell, { id: p.id, leaf: x.leaf }).project({ leaf: x.leaf })
		})

const describe = (value: unknown) =>
	descOf(repoRoot, [
		{ module: "cardinality.schema.ts", export: "L", value: L },
		{ module: "cardinality.schema.ts", export: "read", value }
	])

const queryOf = (value: unknown): D.Query => {
	const described = describe(value)
	assert.ok(described.kind === "described", "the read is described")
	const input = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
	const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
		assert.fail("the layer")
	)
	return Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
}

export const aReadStatesItsCardinalityAndNoPremise = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const q = queryOf(leavesOf(c))
				assert.equal(q.cardinality, c, "the query's cardinality")
				assert.deepEqual(q.premise, { kind: "none" }, "a TypeScript read states no premise")
				assert.equal(nests[c].cardinality, c, "a nested relation's cardinality of the same name")
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts Cardinality (many, nonEmpty, one) and Premise"
		},
		box: "each cardinality, as a query's and as a nested relation's",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: 'queryStart(name, layer, "nonEmpty")',
				replacement: 'queryStart(name, layer, "many")',
				why: "A read of at least one tuple is described as any number: its proof is never asked for."
			},
			{
				file: "packages/schema/src/query.ts",
				original: 'export const nonEmpty: Cardinality = { cardinality: "nonEmpty" }',
				replacement: 'export const nonEmpty: Cardinality = { cardinality: "many" }',
				why: "A nested relation of at least one child is described as any number."
			}
		]
	}
)
