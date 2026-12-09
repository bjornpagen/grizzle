/**
 * A data step that rewrites a referenced column, declared (`grizzle generate --writes`), costs linearly in the rows
 * it writes, on PostgreSQL 19: the stored tree of test/support/migrate/keyed-tree.ts, whose owner axis copies each
 * node's parent's kind into its parentKind and references the parent's (doc, start, kind), stored as one document of
 * one shape at three sizes, n, 2n and 4n nodes, in one pg_class state (never vacuumed, or counted empty: its pages
 * counted and no row, as a VACUUM another session runs while the load is open counts it), then its next version's folder drafted with `--writes Node(kind,
 * parentKind)` and a reviewer's step after its SET CONSTRAINTS ALL IMMEDIATE that moves every node's kind and its
 * children's copies of it by four (declared-step-cost.fixtures.ts dataStep), run through the end of its Structure file
 * in one transaction and rolled back. The draft holds the owner axis's foreign key apart from the step
 * (deploy/diff/diff.ts takenByReplacement, Replacement `written`): dropped before Structure's data steps and added again
 * after them, validating every row once, so PostgreSQL's check of each updated referenced row, the RI query it plans
 * itself, which counted empty reads every row of the tree that binds its document (pantry's ancestry placement: 13 s,
 * 56 s and 217 s at 12.9k, 25.8k and 51.6k nodes), runs for none of them. The validation is PostgreSQL's one anti-join
 * of the tree to itself (ri_triggers.c RI_Initial_Check), planned by the file's advice (deploy/render/advise.ts
 * validationPlan): each side read whole and the referenced one hashed, where the planner's own plan of it counted empty
 * is a nested loop over the tree for each node.
 *
 * Property, for each shape: the rows every table and index of the installation returned from the step's statement on,
 * the step's, the validation's and the rest of Structure's (pg_stat_get_xact_tuples_returned), grow by no more from 2n
 * to 4n than twice what they grow by from n to 2n. A cost of a fixed part and a part per node grows by exactly twice as
 * much over the doubled step; a check of every updated row that reads its tree again grows by more, at every size: no
 * slack, no threshold, no clock.
 *
 * The box, exhausted: a chain, n levels deep, and a star, a root over n − 1 children, each in both states, one case a
 * shape in a state at all three sizes. The oracle of the cost is the law itself, the definition of linear growth.
 *
 * The kills: one keeps the foreign key through the step, a declared write taking nothing, and one validates it under no
 * advice of its own; counted empty, each reads the document's rows again for each node (the step's checks or the
 * validation's nested loop), and the cost grows quadratically.
 *
 * Features: each shape in each state at each size.
 */
import { nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type Cost,
	costAt,
	linear,
	type Scale,
	scales,
	shapes,
	type Situation,
	situationOf,
	smallest,
	states,
	treeGen
} from "#test/pg/migrate/declared-step-cost.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A declared data step over a chain and a star of n, 2n and 4n nodes, never vacuumed or counted empty, rewriting a column the tree's owner axis references at every row, reads rows that grow by no more from 2n to 4n than twice what they grow by from n to 2n. */
export const aDeclaredDataStepThatRewritesAReferencedColumnReadsRowsLinearInTheRowsItWrites =
	property.exhaust(finite(treeGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: nonEmpty(
			Arr.flatMap(shapes, (shape) =>
				Arr.flatMap(states, (state) =>
					Arr.map(scales, (scale) => situationOf({ shape, state }, scale))
				)
			),
			"the box's situations"
		) satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ substrate }, k: Case<Situation>) =>
			(tree) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const costs = new Map<Scale, Cost>()
						for (const scale of scales) {
							k.note(situationOf(tree, scale))
							const cost = yield* costAt(tree, scale * smallest)
							costs.set(scale, cost)
						}
						linear(tree, costs)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "linear growth, judged over one shape's three sizes: the rows its statements read growing by no more from 2n to 4n than twice what they grow by from n to 2n"
		},
		box: `each shape, a chain and a star, in each state, never vacuumed and counted empty, its document at n, 2n and 4n nodes (n = ${smallest}) in one case`,
		kept: [
			{
				token: ReplayToken(
					"test/pg/migrate/declared-step-cost.test.ts#aDeclaredDataStepThatRewritesAReferencedColumnReadsRowsLinearInTheRowsItWrites:-:0.1"
				),
				since: "2026-12-01",
				reason:
					"the chain counted empty at 200, 400 and 800 nodes (R9REDRAW over 71cca716): the owner axis's foreign key held apart from the step and added again validating, PostgreSQL's anti-join of the tree to itself (ri_triggers.c RI_Initial_Check) planned by its costs under no advice of its own as a nested loop over the tree for each node, read 20300, 160798 and 641598 rows; under the file's advice, each side read whole and the referenced one hashed, 600, 1200 and 2400, three a node"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/declared-step-cost.test.ts#aDeclaredDataStepThatRewritesAReferencedColumnReadsRowsLinearInTheRowsItWrites:-:1.1"
				),
				since: "2026-12-01",
				reason:
					"the star counted empty at 200, 400 and 800 nodes, the chain's twin (R9REDRAW over 71cca716): its validation under the file's advice reads 600, 1200 and 2400 rows, three a node, as in every state the box stands its tree in"
			}
		],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "keptAsIs(o) && writtenAt(table, columns)\n",
				replacement: "keptAsIs(o) && false\n",
				why: "A declared write takes no foreign key: the owner axis's stands through the step, and PostgreSQL checks each updated referenced row by the RI query it plans itself, which reads the document's rows again for each, so the step's cost grows quadratically in the tree."
			},
			{
				file: "packages/engine/src/deploy/render/advise.ts",
				original: "\tif (validatesByAntiJoin(alterationActions(draft))) {\n",
				replacement: "\tif (false && validatesByAntiJoin(alterationActions(draft))) {\n",
				why: "A foreign key's validation plans by no advice of its own: counted empty, PostgreSQL plans its anti-join of the tree to itself as a nested loop that reads the tree again for each node, so the validation's cost grows quadratically in the tree."
			}
		]
	})
