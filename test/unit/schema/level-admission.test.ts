/**
 * The rules a schema level's build holds hold whichever level each declaration stands at (schema/schema.ts):
 *
 * - No statement of the schema, at any of its levels or in another fragment, decides how one of a listed fragment's
 *   relations is written unless it is one of the fragment's own (fragment.ts fragmentReach): a unit an extension states
 *   over a base's fragment's relation, or a fragment an extension lists whose statement does, is FragmentRefused at the
 *   extension's build, as it is within one level.
 *
 * Oracle: the specification, the rules restated per composition.
 *
 * Features: each composition (level-admission.fixtures.ts).
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { throwsRefused } from "#test/support/assert.ts"
import {
	composed,
	compositionGen,
	compositions,
	type Composition
} from "#test/unit/schema/level-admission.fixtures.ts"

/** The rules a level's build holds hold whatever the list's order and level. */
export const theRulesALevelsBuildHoldsHoldWhateverTheListsOrderAndTheLevelEachDeclarationStandsAt =
	property.exhaust(compositionGen, {
		box: "each witness composition: a unit, or a fragment stating it, at an extension over a base's fragment",
		needs: {},
		situations: compositions satisfies ReadonlyArray<Reached<Composition>>,
		check: (_, c: Case<Composition>) => (composition) =>
			Effect.sync(() => {
				c.note(composition)
				const build = composed(composition)
				switch (composition) {
					case "a unit at an extension over a lower fragment's relation":
					case "a fragment at an extension whose statement decides a lower fragment's relation": {
						const error = throwsRefused(build, "FragmentRefused")
						assert.equal(
							error.reason._tag === "FragmentRefused" ? error.reason.relation : undefined,
							"Task"
						)
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the schema builders' rules (schema/schema.ts), restated per composition"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\tfor (const f of at.fragments) {\n\t\t\tfragmentReach(f, own)\n\t\t}\n",
				replacement: "",
				why: "A lower level's fragments are held to no statement of the level above, so an extension's unit, or a fragment it lists stating one, decides how a base's fragment's relation is written unrefused (schema.ts reachesListed before this change)."
			}
		]
	})
