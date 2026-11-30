/**
 * A data step that rewrites a referenced column, declared (`grizzle generate --writes`), costs linearly in the rows
 * it writes, on PostgreSQL 19: the stored tree of test/support/migrate/keyed-tree.ts, whose owner axis copies each
 * node's parent's kind into its parentKind and references the parent's (doc, start, kind), stored as one document of
 * one shape at three sizes, n, 2n and 4n nodes, then its next version's folder drafted with `--writes Node(kind,
 * parentKind)` and a reviewer's step after its SET CONSTRAINTS ALL IMMEDIATE that moves every node's kind and its
 * children's copies of it by four (declared-step-cost.fixtures.ts dataStep), run through the end of its Structure file
 * in one transaction and rolled back. The draft holds the owner axis's foreign key apart from the step
 * (deploy/diff/diff.ts takenByReplacement, Replacement `written`): dropped before Structure's data steps and added again
 * after them, validating every row once, so PostgreSQL's check of each updated referenced row, the RI query it plans
 * itself, which counted empty reads every row of the tree that binds its document (pantry's ancestry placement: 13 s,
 * 56 s and 217 s at 12.9k, 25.8k and 51.6k nodes), runs for none of them.
 *
 * Property, for each shape: the rows every table and index of the installation returned from the step's statement on,
 * the step's, the validation's and the rest of Structure's (pg_stat_get_xact_tuples_returned), grow by no more from 2n
 * to 4n than twice what they grow by from n to 2n. A cost of a fixed part and a part per node grows by exactly twice as
 * much over the doubled step; a check of every updated row that reads its tree again grows by more, at every size: no
 * slack, no threshold, no clock.
 *
 * The box, exhausted: a chain, n levels deep, and a star, a root over n − 1 children, one case a shape at all three
 * sizes. The oracle of the cost is the law itself, the definition of linear growth.
 *
 * The kill keeps the foreign key through the step, a declared write taking nothing: each updated row's check reads its
 * document's rows again, and the cost grows quadratically.
 *
 * Features: each shape at each size.
 */
import { nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type Cost,
	costAt,
	linear,
	type Scale,
	scales,
	shapeGen,
	shapes,
	type Situation,
	situationOf,
	smallest
} from "#test/pg/migrate/declared-step-cost.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A declared data step over a chain and a star of n, 2n and 4n nodes, rewriting a column the tree's owner axis references at every row, reads rows that grow by no more from 2n to 4n than twice what they grow by from n to 2n. */
export const aDeclaredDataStepThatRewritesAReferencedColumnReadsRowsLinearInTheRowsItWrites =
	property.exhaust(finite(shapeGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: nonEmpty(
			Arr.flatMap(shapes, (shape) => Arr.map(scales, (scale) => situationOf(shape, scale))),
			"the box's situations"
		) satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ substrate }, k: Case<Situation>) =>
			(shape) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const costs = new Map<Scale, Cost>()
						for (const scale of scales) {
							k.note(situationOf(shape, scale))
							const cost = yield* costAt(shape, scale * smallest)
							costs.set(scale, cost)
						}
						linear(shape, costs)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "linear growth, judged over one shape's three sizes: the rows its statements read growing by no more from 2n to 4n than twice what they grow by from n to 2n"
		},
		box: `each shape, a chain and a star, its document at n, 2n and 4n nodes (n = ${smallest}) in one case`,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\t\t(writtenAt(table, columns) || revaluedAt(table, columns))\n",
				replacement: "\t\t\t\t\t(false && writtenAt(table, columns))\n",
				why: "A declared write takes no foreign key: the owner axis's stands through the step, and PostgreSQL checks each updated referenced row by the RI query it plans itself, which reads the document's rows again for each, so the step's cost grows quadratically in the tree."
			}
		]
	})
