/**
 * A compiled write holds the nodes its frontend names and none of the analyses its compile read them from
 * (write/frontend/compile.ts restatedIn, WriteFrontend `restate`): the restated form's counterpart of each node the
 * write names is a map of nodes, where a Counterpart closed over the restatement's two analyses held their folds, every
 * node's logical properties with its functional dependencies and their bitsets, for as long as the compiled write
 * lived, which a generate holds for every write of every login to its end.
 *
 * The box, exhausted: a write of one member and of eight reading one call of eight bound imports, a chain of eight
 * levels of bound queries (shared-imports.fixtures.ts), the worked example's put, delete and insert over Work, and eight
 * readers of a take bound to a variable, whose restatement analyzes the write again (analyzed-once.test.ts).
 *
 * Property, per case: the folds alive once the write is compiled, the compiled write held, are those alive before its
 * compile, counted by V8 after a full collection (a census of the heap, @bjornpagen/testing/census over ir/fold.ts Fold). Oracle: specification, a
 * compile's folds are its own. Kill: the frontend holds the counterpart that read the analyses beside its map, as it
 * did, so every compiled write holds its restatement's folds.
 *
 * And a write's compile holds one analysis at a time (write/frontend/compile.ts): the served DAG and the write's first
 * analysis are made and read inside the helper that reads its queries (analyzedQueries), in no frame or scope of the
 * compile's, so when the restatement analyzes the DAG again, which it does where it restates a take
 * (analyzed-once.test.ts), neither is reachable, where the compile's scope held the first beside the second, every
 * node's properties twice (edullm's qti generate: 1.63 GB of its 3.44 GB live at the 4 GiB heap's limit), and held
 * the served DAG's folds to its end. Per case: the folds alive when the restatement's analysis starts outnumber those
 * alive before the compile by fewer than one analysis holds, counted by V8 after a full collection, before the compile
 * and at each read of the evidence the analyses are made under (the laws' theory `evidence`, read once by each); what
 * one analysis holds is counted in the case, the folds alive with an analysis of the compiled write's DAG held, less
 * those alive before it. Fewer, not none: the fold the restatement's own rewrite holds (lower/shapes/take/decorrelate.ts,
 * its editor's finish) is alive at its analysis's start. Its box: one and eight readers of a take bound to a variable of
 * the reading rule, which the restatement restates (shared-imports.fixtures.ts boundTakeWriteOf). Kill: the compile's
 * scope holding every analysis it makes, so the first is alive while the second is made.
 *
 * Both properties read the heap in an isolate of the case's own (compiled-holds.isolate.fixtures.ts), whose heap holds
 * the compile and the case's write alone, over a compile run on cold code (onColdCode), its frames the interpreter's:
 * what a frame keeps of a value it no longer reads is the engine's to decide where an optimizing compiler built the
 * frame, so a warm worker kept the first analysis's folds alive at the restatement's start once (the unit tier on 0be68193,
 * 0 then 2 against an analysis's 2), where cold the count is the compile's own.
 *
 * Features: one member, several members.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	compiledHolds,
	foldsOverAnalyses,
	foldsOverCompile,
	type Shape,
	writtenOf
} from "#test/unit/write/compiled-holds.isolate.fixtures.ts"

type Feature = "one member" | "several members"

/** A compiled write holds none of its compile's folds: those alive while it is held are those alive before its compile. */
export const aCompiledWriteHoldsNoneOfItsCompilesFoldsThoseAliveWhileItIsHeldAreThoseAliveBeforeItsCompile =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<Shape>([
					"one reader of a call",
					"eight readers of a call",
					"a chain of eight levels",
					"the worked example",
					"eight readers of a bound take"
				])
			)
		),
		{
			needs: { isolate: compiledHolds.need, calls: callCounting },
			situations: ["one member", "several members"],
			check:
				({ isolate }, k: Case<Feature>) =>
				(shape) =>
					Effect.gen(function* () {
						k.note(writtenOf(shape).members === 1 ? "one member" : "several members")
						const { before, after, restated } = yield* (yield* isolate).run(foldsOverCompile, shape)
						assert.equal(after, before, `${shape}: the compiled write holds no fold`)
						assert.ok(restated > 0, `${shape}: the write names nodes`)
					}),
			oracle: { kind: "specification", name: "a compile's folds are its own" },
			box: "one and eight readers of one call of eight bound imports, a chain of eight bound levels, the worked example's put, delete and insert, and eight readers of a take bound to a variable",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/frontend/compile.ts",
					original: "\tObject.freeze({\n\t\tir: Object.freeze({\n\t\t\tdag,\n",
					replacement: "\tObject.freeze({\n\t\tat,\n\t\tir: Object.freeze({\n\t\t\tdag,\n",
					why: "Each form of the write's queries holds the counterpart it was read through, so the compiled write holds the first analysis's, and through it that analysis, its judged twin and the served DAG, every node's properties for as long as it lives."
				}
			]
		}
	)

/** A write's compile holds one analysis at a time: when its restatement's analysis starts, no analysis of its own and no served DAG is alive. */
export const aWritesCompileHoldsOneAnalysisAtATimeWhenItsRestatementsAnalysisStartsNoEarlierAnalysisNorTheServedDagIsAlive =
	property.exhaust(
		finite((source) => source.draw(element<1 | 8>([1, 8]))),
		{
			needs: { isolate: compiledHolds.need, calls: callCounting },
			situations: ["one member", "several members"],
			check:
				({ isolate }, k: Case<Feature>) =>
				(members) =>
					Effect.gen(function* () {
						const shape = `${members} reader(s) of a bound take`
						k.note(members === 1 ? "one member" : "several members")
						const { before, counts, held, analyzed } = yield* (yield* isolate).run(
							foldsOverAnalyses,
							members
						)
						const [first, second, ...rest] = counts
						assert.ok(analyzed, `${shape}: the analysis is held while its folds are counted`)
						assert.equal(rest.length, 0, `${shape}: two analyses, the first and the restatement's`)
						assert.ok(held > 0, `${shape}: an analysis holds folds`)
						assert.ok(
							first !== undefined && second !== undefined && second - before < held,
							`${shape}: the first analysis or the served DAG is alive at the second (${before} before the compile, ${first} at the first, ${second} at the second, an analysis ${held})`
						)
					}),
			oracle: { kind: "specification", name: "an analysis read is an analysis dropped" },
			box: "one and eight readers of a take bound to a variable of the reading rule",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/frontend/compile.ts",
					original:
						"\tconst analyzed = (structure: ValidDag): LogicalAnalysis =>\n\t\tunwrap(analyzeLogical(structure, transactionEvidence(laws), keptNodes([])))\n",
					replacement:
						"\tconst made: Array<LogicalAnalysis> = []\n\tconst analyzed = (structure: ValidDag): LogicalAnalysis => {\n\t\tconst analysis = unwrap(analyzeLogical(structure, transactionEvidence(laws), keptNodes([])))\n\t\tmade.push(analysis)\n\t\treturn analysis\n\t}\n",
					why: "The compile's scope holds every analysis it makes, so the first is alive while the restatement analyzes the DAG again: two analyses alive at once, the folds alive at the second outnumbering those at the first."
				}
			]
		}
	)
