/**
 * An expression's value (ir/expr.ts ExprValues) is a function of its structure alone: two expressions of one structure
 * are one value however each was built, built apart or sharing a subterm the other spells twice, and two that differ
 * in a member that says what they compute (a column, a literal, an operand's place, an operator, a type) are two.
 *
 * The box, exhausted, over the work model's AutomaticTask: each pair of spellings, the first built once and the second
 * built apart, of a value over the budget; the other column is the budget of a second scan.
 *
 * Oracle: the rule restated, a specification: the pair is one value exactly where its spellings are one structure.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { ExprValues, type ScalarExpr } from "#compiler/ir/expr.ts"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"

/** A pair of spellings and whether they are one structure. */
type Pair =
	| "built apart"
	| "shared subterm"
	| "condition built apart"
	| "other column"
	| "other literal"
	| "operands swapped"
	| "other operator"
	| "other type"

type PairFeature = `pair ${Pair}`

const pairs = [
	"built apart",
	"shared subterm",
	"condition built apart",
	"other column",
	"other literal",
	"operands swapped",
	"other operator",
	"other type"
] as const satisfies ReadonlyArray<Pair>

const pairGen: Gen<Pair> = (s) => s.draw(element<Pair>(pairs))

/** The pairs whose spellings are one structure. */
const oneValue: ReadonlySet<Pair> = new Set<Pair>([
	"built apart",
	"shared subterm",
	"condition built apart"
])

/** Two expressions of one value make one token, and two that differ in what they compute make two. */
export const anExpressionsValueIsAFunctionOfItsStructureAlone = property.exhaust(finite(pairGen), {
	needs: {},
	situations: Arr.map(pairs, (p) => `pair ${p}` as const) satisfies ReadonlyArray<
		Reached<PairFeature>
	>,
	check: (_, c: Case<PairFeature>) => (pair) =>
		Effect.sync(() => {
			const q = new Ir(workModel())
			const task = q.base("AutomaticTask")
			const rows = q.region(
				[{ source: task, bind: { task: "task", budget: "budget" }, constants: {} }],
				conservativeMeta
			)
			const budget = () => q.col(rows, "budget")
			const zero = () => q.litFor(rows, "budget", 0n)
			const sum = () => q.op("add", [budget(), budget()])
			const spelled = (): readonly [ScalarExpr, ScalarExpr] => {
				switch (pair) {
					case "built apart":
						return [sum(), sum()]
					case "shared subterm": {
						const b = budget()
						return [q.op("add", [b, b]), sum()]
					}
					case "condition built apart": {
						const cond = () => q.cond(q.op("gt", [budget(), zero()]), budget(), zero())
						return [cond(), cond()]
					}
					case "other column": {
						const others = q.region(
							[{ source: q.base("AutomaticTask"), bind: { budget: "budget" }, constants: {} }],
							conservativeMeta
						)
						return [
							q.op("add", [budget(), budget()]),
							q.op("add", [budget(), q.col(others, "budget")])
						]
					}
					case "other literal":
						return [
							q.op("sub", [budget(), zero()]),
							q.op("sub", [budget(), q.litFor(rows, "budget", 1n)])
						]
					case "operands swapped":
						return [q.op("sub", [budget(), zero()]), q.op("sub", [zero(), budget()])]
					case "other operator":
						return [q.op("add", [budget(), zero()]), q.op("sub", [budget(), zero()])]
					case "other type":
						return [q.lit(0, plainType("int8")), q.lit(0, plainType("int4"))]
				}
			}
			const [x, y] = spelled()
			const values = new ExprValues()
			assert.equal(
				values.of(x) === values.of(y),
				oneValue.has(pair),
				`${pair}: one value exactly where the spellings are one structure`
			)
			c.note(`pair ${pair}`)
		}),
	oracle: {
		kind: "specification",
		name: "ir/expr.ts ExprValues: an expression's value is its kind, the members that say what it computes, its type and its arguments' values"
	},
	box: "pairs of spellings of a value over AutomaticTask's budget, the first built once and the second apart: one structure built apart, sharing a subterm, a condition, and pairs differing in a column, a literal, an operand's place, an operator or a type",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/ir/expr.ts",
			original: "\t\t\treturn intern([...ownMembers(e, typeOf), typeOf(e.type), args])\n",
			replacement: "\t\t\treturn intern([e.id])\n",
			why: "An expression's value is its label: two built apart, or one sharing a subterm the other spells twice, are two values, so a projection's two outputs of one value are no class and its key is lost (logical/props.ts projectProps)."
		},
		{
			file: "packages/engine/src/ir/expr.ts",
			original: "\t\t\treturn intern([...ownMembers(e, typeOf), typeOf(e.type), args])\n",
			replacement: "\t\t\treturn intern([...ownMembers(e, typeOf), args])\n",
			why: "An expression's value leaves out its type: a literal 0 of int8 and one of int4 are one value, and two outputs of different types one class."
		}
	]
})
