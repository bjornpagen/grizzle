/** What the property of fact-sets.test.ts reads: its observers, the case each builds and the count it must deliver. */

import { constant, element, type Gen, steeredAtList } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { floatLiteral } from "#compiler/ir/carriers.ts"
import { conservativeMeta, countedEvery, type Heading, type RelNode } from "#compiler/ir/rel.ts"
import { countOverload } from "#compiler/scalar/aggregate.ts"
import { asc } from "#test/support/fixtures/ir/build.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import { float4Type, float8Type, int4Type } from "#test/support/oracle/gen/domain.ts"
import type { LiteralRow } from "#test/support/oracle/gen/facts.ts"
import { normalQuery } from "#test/support/oracle/gen/query.ts"
import { integers } from "#test/support/oracle/gen/schema.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/**
 * An observer of a relation parameter's facts read whole by a region: a count of them grouped by n, a bound of them,
 * or the program's result delivering them.
 */
type Observer = "count" | "take" | "result"

const observers = ["count", "take", "result"] as const satisfies ReadonlyArray<Observer>

/** A real column's carrier: real or double precision. */
type Carrier = "float4" | "float8"

/** One case: an observer over a relation parameter of a real column x and an int4 column n. */
export interface FactSetCase {
	readonly observer: Observer
	readonly carrier: Carrier
}

/** What a case reaches: its observer over its carrier. */
export type FactSetFeature = `${Observer} over ${Carrier}`

const carriers = ["float4", "float8"] as const satisfies ReadonlyArray<Carrier>

/** Every observer over every carrier, each a situation. */
export const factSetSituations: ReadonlyArray<FactSetFeature> = Arr.flatMap(observers, (observer) =>
	Arr.map(carriers, (carrier): FactSetFeature => `${observer} over ${carrier}`)
)

const drawnCase: Gen<FactSetCase> = (source) => ({
	observer: source.draw(element(observers)),
	carrier: source.draw(element(carriers))
})

/** The drawn cases, aimed at each situation by its one case: its observer over its carrier. */
export const factSetCaseGen = steeredAtList<FactSetCase, FactSetFeature>(
	drawnCase,
	Arr.flatMap(observers, (observer) =>
		Arr.map(
			carriers,
			(carrier) => [`${observer} over ${carrier}`, constant({ observer, carrier })] as const
		)
	)
)

/** The parameter's facts: (0, 1) and (-0, 1), two facts by their identity, natively equal. */
const facts: ReadonlyArray<LiteralRow> = [
	[floatLiteral(0), { kind: "int", value: 1n }],
	[floatLiteral(-0), { kind: "int", value: 1n }]
]

/**
 * The case of `c`: its observer over a region binding x and n of the relation parameter p, which holds (0, 1) and
 * (-0, 1); a schema of one relation it never reads.
 */
export const factSetCase = (c: FactSetCase): QueryCase => {
	const q = new Q()
	const heading: Heading = [
		{ name: statedFieldName("x"), type: c.carrier === "float4" ? float4Type : float8Type },
		{ name: statedFieldName("n"), type: int4Type }
	]
	const region = q.region([
		{ source: q.input("p", heading), bind: { x: "x", n: "n" }, constants: {} }
	])
	const root = ((): RelNode => {
		switch (c.observer) {
			case "count": {
				const count = countOverload()
				return q.group(
					region,
					["x", "n"],
					["n"],
					[
						{
							name: "c",
							fn: "count",
							op: count.op,
							args: [],
							counted: countedEvery,
							type: count.result
						}
					],
					conservativeMeta
				)
			}
			case "take":
				return q.take(region, asc("x", "n"), { kind: "literal", k: 2n }, [], conservativeMeta)
			case "result":
				return region
		}
	})()
	return {
		schema: {
			name: "FactSets",
			relations: [integers("R0", ["a"], ["a"])],
			closed: [],
			containments: []
		},
		facts: { R0: [] },
		query: {
			dag: normalQuery(q.build(root).dag),
			params: { p: { kind: "relation", heading, rows: facts } }
		},
		spelling: { mode: "drawn", edge: false }
	}
}

/**
 * The rows both lowerings deliver of a case, as its facts decide them: the count of both facts, one row of 2; both facts
 * as the result's two rows, and as the bound's, two of two, whose duplicate elimination before the LIMIT forms a set of
 * facts by their identity in both lowerings (ir/compare.ts factSet).
 */
export const deliveredRows = (observer: Observer): ReadonlyArray<ReadonlyArray<string>> => {
	switch (observer) {
		case "count":
			return [["1", "2"]]
		case "result":
		case "take":
			return [
				["0", "1"],
				["-0", "1"]
			]
	}
}
