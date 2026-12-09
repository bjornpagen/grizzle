/**
 * The draft's privileges are linear in the role worlds it grants again: a world object its migration drops and creates
 * again is granted again from the target's grants naming it (deploy/diff/diff.ts regrantWorld, `#grantsNaming`), and
 * each privilege is keyed of its object's key, written once a GRANT (privileges.ts heldOf, objectKey).
 *
 * Budget: the box, k relations, each read whole by a reader role of its own of one login, each grown a count beside
 * its note, k one of 3, 4, 8 and 16, each role's world its own view of its relation, which the migration creates again.
 * Oracle: the counted calls of the draft's diff (kernel/calls.ts callCounts), against the drafts at one and two roles:
 * each role more grants its world again once more, and keys as many privileges more as the second role did, so the
 * work is linear in the roles. Where each world object read every GRANT of the target, k worlds keyed k times every
 * privilege of k roles, metis's suite installation 12 s of its draft's diff.
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { grownCounts } from "#test/unit/deploy/regrant-work.fixtures.ts"

/**
 * A migration that creates k role worlds again grants them again in work linear in k: each role more grants its world
 * again once more and keys the privileges the second role added, whatever the roles before it.
 *
 * Budget: 3, 4, 8 and 16 roles, each counted against one and two.
 */
export const aMigrationGrantsKRoleWorldsAgainInWorkLinearInK = property.exhaust(
	finite((source) => source.draw(element([3, 4, 8, 16]))),
	{
		needs: { calls: callCounting },
		situations: [],
		check: () => (readers) =>
			Effect.gen(function* () {
				const one = yield* grownCounts(1)
				const two = yield* grownCounts(2)
				const many = yield* grownCounts(readers)
				assert.ok(
					two.regranted > one.regranted,
					"a role more grants its world again: the added column creates each role's view again"
				)
				assert.equal(
					many.regranted - one.regranted,
					(readers - 1) * (two.regranted - one.regranted),
					`${String(readers)} roles grant their worlds again once each`
				)
				assert.equal(
					many.keyed - one.keyed,
					(readers - 1) * (two.keyed - one.keyed),
					`${String(readers)} roles key as many privileges more each as the second role did`
				)
			}),
		oracle: { kind: "specification", name: "the counted calls of the draft's diff" },
		box: "1, 2, 3, 4, 8 or 16 relations, each read whole by a reader role of its own of one login, each grown a count",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\tconst grants = this.#grantsNaming().get(key) ?? []\n",
				replacement:
					'\t\tconst grants = this.input.target.manifest.objects.flatMap((o) =>\n\t\t\tinstalled(o).kind === "privileges"\n\t\t\t\t? o.ddl.flatMap((g) => (g.kind === "grant" ? [g] : []))\n\t\t\t\t: []\n\t\t)\n',
				why: "Each world object granted again reads every GRANT of the target: k worlds key k times every privilege of k roles, metis's suite installation 12 s of its draft's diff."
			}
		]
	}
)
