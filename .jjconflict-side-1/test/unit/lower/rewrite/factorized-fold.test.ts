/**
 * R02.factorizedFold (lower/optimize/existence/index.ts factorizedFoldPass): a fold over a region, or over a projection
 * of one, whose factor shares nothing with the rest of it and is read by none of the fold's keys, arguments and
 * filters, folds that factor into a count read apart, a region of one occurrence over its source under a fold of no keys
 * counting its rows, which the region binds in the factor's place and the fold reads as a repeat: each row of the rest
 * then stands for that count's many contributions. The lowering weighs each row by them: a count is the sum of the
 * weights, a sum the sum of each term times its row's weight, a mean that sum over that count, and a min and a max read
 * each value once. A factor a key or an aggregate reads stays as it was; so does Rest beside it unless the fold counts
 * it alone, when Rest is folded instead. Every read delivers what its checked query delivers, by the reference
 * evaluator, on every database of the candidate facts, an empty Factor among them.
 *
 * Oracle: the rule's statement as a checker over an exhaustive space (a specification): the certificate exactly where a
 * source is read by nothing of the fold, and there one fold of repeats, one repeat for each source folded, each counted
 * by a fold of no keys over a region of one occurrence over it; its statement weighs every sum it writes, writes no avg
 * and counts rows by count(*) only in the folds counting the sources; the reference evaluator's delivery (a second
 * implementation).
 *
 * Features: Factor read by nothing, by a key and by an aggregate beside the fold's; the fold grouped at a column of
 * Rest, at an expression of one, a projection the fold reads, and aggregate-only; a count, a sum of an integer and of a
 * float, a mean of an integer, a numeric and a float, a min of a float and a max of an integer.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { floatLiteral } from "#compiler/ir/carriers.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, programAsts, testCompile } from "#test/support/compile.ts"
import { heading } from "#test/support/unit/ir/fixture.ts"
import { type RelationSpec, T } from "#test/support/unit/lower/conservative/fixtures.ts"
import {
	deliversAlikeOn,
	factSubsets,
	nodesOf,
	rulesOf
} from "#test/support/unit/lower/rewrite/support.ts"
import {
	type Aggregate,
	aggregateCalls,
	aggregates,
	type Fold,
	type FactorRead,
	factorReads,
	foldedSources,
	Folded,
	folds,
	readOf,
	type Shape,
	weighed
} from "#test/unit/lower/rewrite/factorized-fold.fixtures.ts"

/** Rest and Factor as the reference evaluator reads them. */
const relations: ReadonlyArray<RelationSpec> = [
	{
		name: "Rest",
		heading: heading(["a", T.int4], ["b", T.int4], ["x", T.float8], ["m", T.numeric10_2]),
		primaryKey: ["a"]
	},
	{
		name: "Factor",
		heading: heading(["c", T.int4], ["e", T.int4]),
		primaryKey: ["c"]
	}
]

/** An int4 literal. */
const i4 = (n: number): TypedLiteral => ({ kind: "int", value: BigInt(n) })

/** A numeric literal of its text. */
const decimal = (text: string): TypedLiteral => ({
	kind: "numeric",
	value: defined(DecimalText.parse(text), "a decimal's text")
})

/**
 * Every database of two Rest rows of one b, one at x = -0, whose float sum alone is -0, and two Factor rows of one e:
 * each row of Rest stands beside every row of Factor, none where Factor holds none.
 */
const databases = factSubsets({
	Rest: [
		[i4(1), i4(5), floatLiteral(-0), decimal("1.25")],
		[i4(2), i4(5), floatLiteral(0.1), decimal("2.5")]
	],
	Factor: [
		[i4(1), i4(7)],
		[i4(2), i4(7)]
	]
})

type Situation = `Factor ${FactorRead}` | `the fold ${Fold}` | Aggregate

/**
 * A fold reading nothing of a source folds it into a count, read apart as a region of its own counted by a fold of no
 * keys, a repeat of the fold, whose statement weighs every sum by the repeats and counts rows by count(*) in the counts
 * alone; a source the fold reads stays as it was; every read delivers what its checked query does.
 */
export const aFoldReadingNothingOfASourceFoldsItIntoACountItsRowsStandFor = property.exhaust(
	finite((s): Shape => ({
		factor: s.draw(element(factorReads)),
		fold: s.draw(element(folds)),
		aggregate: s.draw(element(aggregates))
	})),
	{
		needs: {},
		situations: [
			"Factor read by nothing",
			"Factor read by a key",
			"Factor read by an aggregate beside",
			"the fold grouped at a column",
			"the fold grouped at an expression",
			"the fold aggregate-only",
			"a count",
			"a sum of an integer",
			"a sum of a float",
			"a mean of an integer",
			"a mean of a numeric",
			"a mean of a float",
			"a min of a float",
			"a max of an integer"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (shape) =>
			Effect.sync(() => {
				c.note(`Factor ${shape.factor}`)
				c.note(`the fold ${shape.fold}`)
				c.note(shape.aggregate)
				const template = succeeded(
					compileTemplate(readOf(shape), Folded, testCompile),
					"the read compiles"
				)
				const program = template.programs.optimized
				const sources = foldedSources(shape)
				assert.equal(
					Arr.contains(rulesOf(program.certificates), "R02.factorizedFold"),
					sources.length > 0,
					sources.length > 0
						? "the source the fold reads nothing of is folded into a count"
						: "the fold stays as it was"
				)
				if (sources.length > 0) {
					const groups = nodesOf(program.query.dag, "Group")
					const repeated = Arr.filter(groups, (g) => g.bound.repeats.length > 0)
					assert.equal(repeated.length, 1, "one fold reads repeats")
					assert.equal(
						Arr.flatMap(repeated, (g) => g.bound.repeats).length,
						sources.length,
						"one repeat for each source folded"
					)
					assertThat(
						Arr.flatMap(groups, (g) => {
							const input = g.input
							const [only, ...others] = input.kind === "MatchRegion" ? input.occurrences : []
							return g.keys.length === 0 &&
								Arr.every(g.aggs, (a) => a.fn === "count") &&
								only !== undefined &&
								others.length === 0 &&
								only.source.kind === "Base"
								? [only.source.relation]
								: []
						}),
						multisetOf<string>(sources),
						"each source folded is counted by a fold of no keys over a region of one occurrence over it"
					)
					const calls = aggregateCalls(programAsts(template.run))
					assert.equal(
						Arr.filter(calls, (call) => call.name === "count" && call.star).length,
						sources.length,
						"count(*) counts each source folded alone"
					)
					assert.equal(
						Arr.filter(calls, (call) => call.name === "avg").length,
						0,
						"a mean is a weighed sum over a weighed count"
					)
					assert.equal(
						Arr.every(
							Arr.filter(calls, (call) => call.name === "sum"),
							weighed
						),
						true,
						"every sum weighs each row by the contributions it stands for"
					)
				}
				deliversAlikeOn(databases, relations, [], template.programs.checked, program.query)
			}),
		oracle: {
			kind: "specification",
			name: "R02.factorizedFold exactly where a source is read by nothing of the fold, one repeat for each, each counted by a fold of no keys over it alone; every sum weighed, no avg and count(*) in the counts alone; the reference's delivery on every database"
		},
		box: "Rest at a, b, x and m beside Factor at c and e, Factor read by nothing, a key or a sum beside the fold's aggregate, the fold grouped at b, at b + 1 or by nothing, applying a count, a sum of a or x, a mean of a, m or x, a min of x or a max of a",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/pipeline.ts",
				original: "\t\tgraphPass,\n\t\tfactorizedFoldPass,\n",
				replacement: "\t\tgraphPass,\n",
				why: "The factorized-fold pass is not run: no source is folded, the certificate is missing where the fold reads nothing of one, and the property fails."
			},
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original: "\t\t\tcarried.every((c) => !read.has(c))\n",
				replacement: "\t\t\ttrue\n",
				why: "A factor the fold reads counts as unread: a factor a key or an aggregate reads is folded, a certificate where none is due, and the property fails."
			},
			{
				file: "packages/engine/src/lower/conservative/group/index.ts",
				original: "\t\t\t\treturn over(call(overload.sql, weighted(terms)))\n",
				replacement: "\t\t\t\treturn over(call(overload.sql, terms))\n",
				why: "A sum reads each row once whatever it stands for: a folded sum of an integer is its rows' alone, weighed by nothing, and the property fails."
			},
			{
				file: "packages/engine/src/lower/conservative/group/index.ts",
				original:
					'\t\t\t\treturn weight === undefined\n\t\t\t\t\t? over(call(overload.sql, terms))\n\t\t\t\t\t: binary("/", over(call("sum", weighted(terms))), countOf(countedEvery, window, repeats))\n',
				replacement: "\t\t\t\treturn over(call(overload.sql, terms))\n",
				why: "A mean reads each row once, an avg of its rows alone: a folded mean of an integer or a numeric is the rows' avg, whose quotient need not be the one over the rows repeated, and the property fails."
			}
		]
	}
)
