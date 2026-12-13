/**
 * A compile goes on past a defect of one of its items to the next, and reports every defect it met as one die, each at
 * the places of the items it met it in (text base/invariant.ts DefectLog, defectsKept): generate's every login, role
 * and program (program/workload/compile.ts servedWorkload, reads.ts loginReads, change.ts loginMembers), where each
 * defect ended the run that met it, named no login, role or program, and a consumer met one internal compiler error
 * per seven-minute run (metis's census).
 *
 * - Property: over drawn compiles, each up to five items that answer, die of a defect, or are an inner compile of up to
 *   three items over a log of its own, and each compile refusing or not once it ran them, the compile answers every
 *   item's answer where no item died, and else throws one Defect of every defect, in the order met, each at its items'
 *   places, outermost first, beside every refusal met with them.
 * - Oracle: a model of the items: every defect item at its places, and the refusals of the compiles that met one or
 *   stand outermost.
 *
 * Features: a compile that meets no defect, a defect of an item, a defect of an inner compile's item, defects of two
 * items, a refusal beside a defect.
 */

import { Defect, type MetDefect } from "@bjornpagen/grizzle-text/base/invariant"
import { assert, deepEquals } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	answeredOf,
	compileGen,
	type DefectFeature,
	modelOf,
	runCompile
} from "#test/unit/core/defects.fixtures.ts"

/** A compile answers where none of its items died, else throws every item's defect as one, each at its places. */
export const aCompileReportsEveryDefectOfItsItemsAsOneDieEachAtItsPlaces = property.explore(
	compileGen,
	{
		needs: {},
		situations: [
			"a compile that meets no defect",
			"a defect of an item",
			"a defect of an inner compile's item",
			"defects of two items",
			"a refusal beside a defect"
		] satisfies ReadonlyArray<DefectFeature>,
		check: (_, c) => (compile) =>
			Effect.sync(() => {
				const model = modelOf(compile)
				if (model.met.length === 0) {
					c.note("a compile that meets no defect")
					assert.deepEqual(runCompile(compile).answered, answeredOf(compile), "every item answers")
					return
				}
				if (Arr.some(model.met, (m) => m.at.length === 1)) {
					c.note("a defect of an item")
				}
				if (Arr.some(model.met, (m) => m.at.length === 2)) {
					c.note("a defect of an inner compile's item")
				}
				if (model.met.length > 1) {
					c.note("defects of two items")
				}
				if (model.beside.length > 0) {
					c.note("a refusal beside a defect")
				}
				assert.throws(
					() => runCompile(compile),
					(thrown) =>
						thrown instanceof Defect &&
						deepEquals<ReadonlyArray<MetDefect>>(thrown.met, model.met) &&
						deepEquals(thrown.beside, model.beside),
					"the compile dies of one Defect: every defect, in the order met, at its places, beside every refusal met with them"
				)
			}),
		oracle: {
			kind: "specification",
			name: "every defect item at its items' places, outermost first, beside the refusals of the compiles that met one"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/base/nonempty.ts",
				original:
					"export const isNonEmpty = <A>(xs: ReadonlyArray<A>): xs is NonEmptyReadonlyArray<A> => xs.length > 0",
				replacement:
					"export const isNonEmpty = <A>(xs: ReadonlyArray<A>): xs is NonEmptyReadonlyArray<A> => xs.length > 1",
				why: "Census mutant 6d7f81bf34 (base/nonempty.ts isNonEmpty, `<=`: an empty list read as nonempty, which leaves every property that settles a defect log at load unloaded), restated as a one-item list read as empty: a compile that met one defect settles as if it met none (base/invariant.ts DefectLog settle) and answers, where it dies of its one defect."
			},
			{
				file: "packages/text/src/base/invariant.ts",
				original: "\t\t\t\t\tthis.#met.push(placed)\n",
				replacement: "\t\t\t\t\tvoid placed\n",
				why: "A defect of an item ends the item and is dropped: the compile answers as if the item had none, and no die reports it."
			},
			{
				file: "packages/text/src/base/invariant.ts",
				original: "const placed = { at: [at, ...m.at], what: m.what }",
				replacement: "const placed = { at: m.at, what: m.what }",
				why: "A defect keeps none of the places it was met at: a read's defect names no login, role or program, as the census's die named none."
			},
			{
				file: "packages/text/src/base/invariant.ts",
				original: "\t\tconst ran = Result.catchSignal(Defect, run)\n",
				replacement: "\t\tconst ran = Result.ok(run())\n",
				why: "A defect ends the compile that met it, as before: the run dies of its first defect alone, naming no place of it, and every later item's defect is never met."
			}
		]
	}
)
