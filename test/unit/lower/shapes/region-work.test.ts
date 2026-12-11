/**
 * A region read along its chain (lower/shapes/region/index.ts chainedSelect) renames its items, its targets and its
 * terms only once a key set's CTE carries a column (`renames`), where it walked every item through an identity rename,
 * each item holding every statement nested below it, so a chain of nested regions walked each nested statement again
 * at every level above it: 5.2 s of metis's suite judge at grizzle 7235ddbb. The work is counted, never timed
 * (test/support/kernel/calls.ts): the calls of the rename's hook (`renamed`), which a rename calls at each expression of an
 * item it walks.
 *
 * Oracle: the specification, read off the chain: it holds no key set, so it renames nothing, whatever its length.
 *
 * Features: a chain of two steps and of eight.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { queryEvidence, SharedAnalyses } from "#compiler/logical/annotate.ts"
import { annotatedInput, lowerOptimized } from "#compiler/lower/optimize/pipeline.ts"
import { costChosen } from "#compiler/sql/emit.ts"
import { succeeded } from "#test/support/assert.ts"
import { admitGenerated } from "#test/support/compile.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { standInNames } from "#test/support/kernel/naming.ts"
import { Posting, Q } from "#test/support/unit/lower/conservative/fixtures.ts"
import { ledgerCatalog, queryOf } from "#test/support/unit/lower/rewrite/support.ts"

type Situation = "a chain of two steps" | "a chain of eight steps"

/** The steps of the box's chains. */
const sizes = [2, 3, 4, 5, 6, 7, 8] as const

type Steps = (typeof sizes)[number]

/**
 * A region of `steps` occurrences of Posting, the first read whole and each later one bound at its key, its id, to the
 * account of the one before it: the chain from its root (lower/shapes/share/sites.ts regionChain), every step a seek of
 * its key at the values of the step before it. Every variable delivered.
 */
const chainOf = (steps: Steps) => {
	const q = new Q()
	const region = q.region(
		Array.from({ length: steps }, (_, at) => ({
			source: q.base(Posting, conservativeMeta),
			bind: { id: `v${at}`, account: `v${at + 1}` },
			constants: {}
		}))
	)
	return queryOf(q.build(region).dag, [])
}

/** The calls of chainedSelect and of the rename's hook the optimized lowering makes over a chain of `steps` steps. */
const lowering = (steps: Steps) => {
	const input = succeeded(
		annotatedInput(
			succeeded(admitGenerated(chainOf(steps))),
			new SharedAnalyses(queryEvidence, () => true)
		)
	)
	return Effect.map(
		callCounts(
			Effect.sync(() =>
				succeeded(
					lowerOptimized(input, {
						binding: costChosen,
						names: standInNames("rewrite", emptyCodebook),
						context: "snapshot",
						catalog: ledgerCatalog(),
						subject: { kind: "query" }
					})
				)
			),
			{
				chains: { file: "packages/engine/src/lower/shapes/region/index.ts", name: "chainedSelect" },
				renames: { file: "packages/engine/src/lower/shapes/region/index.ts", name: "renamed" }
			}
		),
		([, counts]) => counts
	)
}

/** A region's chain renames nothing where no key set carries a column, whatever its length. */
export const aRegionsChainRenamesNothingWhereNoKeySetCarriesAColumn = property.exhaust(
	finite((s) => s.draw(element(sizes))),
	{
		needs: { calls: callCounting },
		situations: ["a chain of two steps", "a chain of eight steps"] satisfies ReadonlyArray<
			Reached<Situation>
		>,
		check: (_, c: Case<Situation>) => (steps) =>
			Effect.gen(function* () {
				const two = yield* lowering(2)
				const done = yield* lowering(steps)
				assert.ok(done.chains > 0, `a chain of ${steps} steps is read along its chain`)
				assert.equal(done.renames, two.renames, `a chain of ${steps} steps renames no item`)
				if (steps === 2) {
					c.note("a chain of two steps")
				}
				if (steps === 8) {
					c.note("a chain of eight steps")
				}
			}),
		oracle: {
			kind: "specification",
			name: "no rename without a key set: the calls of the rename's hook over k steps are those over two"
		},
		box: "every region of two to eight occurrences of Posting, each after the first bound at its key to the account of the one before it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original: "\t\trenames.size === 0 ? item : renaming.fromItem(item)\n",
				replacement: "\t\trenames.size < 0 ? item : renaming.fromItem(item)\n",
				why: "Every item is walked through the identity rename where no key set carried a column, as before: the renames grow with the steps, and the property fails."
			}
		]
	}
)
