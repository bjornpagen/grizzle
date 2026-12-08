/**
 * An attachment whose child no declared-key prefix binds is derived once for every parent and joined to them by a hash
 * (lower/optimize/cte-policy attachmentRead `whole`, O(N + P)), and the plan laws read it so: its Hash Join pairs the
 * child's column with its parent's, a stored read on its inner side that its outer side binds, which the plan derives
 * whole (test/support/advice.ts LawScope `derived`), so Law 2 reads no binding lost to it. A pairing the plan states as
 * a probe and PostgreSQL hashes stays lost. Before, Law 2 read every stored read on a set join's inner side in a keyed
 * scope as a binding lost, so this read, the policy's own choice, was refused in every pg_class state (lane S-ATTACH's
 * probe at main 4995fc8f, 2026-12-08): "its Hash Join pairs ... as a set join, a stored read on its inner side that its
 * outer side binds, which no index condition holds".
 *
 * On PostgreSQL 19, a board's tasks (attachment-whole.fixtures.ts): Task keyed by whether it is done and its number,
 * every task read with how many tasks share its state, an attachment correlated at `done`, a bool, which a read holds
 * as a constant that starts no key prefix (cte-policy KeyHold `none`); its table in each pg_class state
 * (test/support/advice.ts PgClassState), the read run under its carried advice once the plan laws hold over it.
 *
 * Oracle: the specification, the plan laws over the read's plan in each pg_class state (test/support/advice.ts
 * lawsHold), its child joined by a hash.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runWhole,
	type WholeFeature,
	wholeGen,
	wholeTemplate
} from "#test/pg/lower-shapes/attachment-whole.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Every task with how many share its state plans as its advice carries, its child derived whole and hashed, and the
 * plan laws hold over it, in any pg_class state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anAttachmentNoKeyPrefixBindsIsDerivedWholeAndHashedAndThePlanLawsHold =
	property.explore(wholeGen, {
		needs: { stored: Substrate.rolledBack(wholeTemplate) },
		situations: [
			"its table never vacuumed",
			"its table counted empty",
			"its table analyzed",
			"its table skewed",
			"its table large"
		] satisfies ReadonlyArray<Reached<WholeFeature>>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runWhole(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the plan laws over the read's plan in each pg_class state, its child derived whole and joined by a hash, no binding lost to it (Law 2)"
		},
		kept: [],
		kills: [
			{
				file: "test/support/advice.ts",
				original: "\tderived: derivedWhole(plan)\n",
				replacement: "\tderived: []\n",
				why: "The laws read no level the plan derives whole: the child's Task, hashed on the Hash Join's inner side and paired with its task's done, reads as a keyed read bound as a set join, and Law 2 refuses the policy's own choice (lane S-ATTACH's probe at main 4995fc8f)."
			}
		]
	})
