/**
 * One row support per node kind (ir/rel.ts rowSupport), which both readers of emptiness read (emptiedBy, and
 * logical/needs.ts needsOf): a node whose rows need its inputs' is emptied where they are empty, every kind of it, a
 * producer, an approximate search, a keyed ordered-set aggregate, a recursive relation, an attachment and a law among
 * them, which the emptiness rule once left standing where needsOf read them as needing their inputs; and a node whose
 * rows are free of its inputs (a source, a total fold, an ordered-set aggregate of no key) is emptied by none.
 *
 * The box, exhausted: every node of the every-kind fixture (test/support/unit/ir/fixture.ts everyKind), each judged with
 * every input empty. Oracle: specification, the kinds' row supports as ir/rel.ts RowSupport states them.
 *
 * Features: each node kind the fixture holds.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { makeIdSupply } from "#compiler/core/ids.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { emptiedBy, type RelKind, type RelNode } from "#compiler/ir/rel.ts"
import { everyKind } from "#test/support/unit/ir/fixture.ts"

const nodes = nonEmpty(topoOrder(everyKind(makeIdSupply()).dag), "the every-kind fixture's nodes")

/** Whether a node's rows are free of its inputs': a source's, a total fold's and a keyless ordered-set aggregate's. */
const freeOfInputs = (n: RelNode): boolean => {
	switch (n.kind) {
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Call":
		case "SelfRef":
			return true
		case "Group":
			return n.over.kind === "total"
		case "OrderedSetAggregate":
			return n.keys.length === 0
		case "MatchRegion":
			return n.occurrences.length === 0
		case "Filter":
		case "ProjectSet":
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Produce":
		case "Recursive":
		case "ApproximateNearest":
		case "Take":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "Step":
			return false
	}
}

/** A node whose rows need its inputs' is emptied by empty ones; one whose rows are free of them by none. */
export const aNodeWhoseRowsNeedItsInputsIsEmptiedByEmptyOnesAndOneFreeOfThemByNone =
	property.exhaust(
		finite((source) => source.draw(element(nodes))),
		{
			box: "every node of the every-kind fixture, judged with every input empty",
			needs: {},
			situations: [],
			check: (_, c: Case<RelKind>) => (n) =>
				Effect.sync(() => {
					c.note(n.kind)
					assert.equal(
						emptiedBy(n, () => true) === undefined,
						freeOfInputs(n),
						`${n.kind}: emptied by its empty inputs exactly where its rows need them`
					)
				}),
			oracle: {
				kind: "specification",
				name: "each kind's row support: a source, a total fold and a keyless ordered-set aggregate free of their inputs"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/rel.ts",
					original: '\t\t\treturn every([n.input])\n\t\tcase "Group":',
					replacement: '\t\t\treturn free\n\t\tcase "Group":',
					why: "A producer and the stages beside it are free of their inputs, as the emptiness rule once read a producer, so a producer over the empty relation is left standing."
				},
				{
					file: "packages/engine/src/ir/rel.ts",
					original: '\t\t\treturn { kind: "any", inputs: [n.base, n.step] }',
					replacement: "\t\t\treturn free",
					why: "A recursive relation is free of its base and step, as the emptiness rule once read it, so one over an empty base and step is left standing."
				}
			]
		}
	)
