/**
 * A role over a lower level of an installation reads exactly its own level (analysis/schema.ts CheckedSchema roleOver):
 * read over the installation's checked schema, as physical/install/plan.ts planInstallation reads every login's role,
 * it is read over its level's reading within the installation, so it holds the rosters, closed relations and derived
 * relations its level holds and none a level above it adds, where it held every roster and closed relation of the
 * installation and answered for a derived relation of a level above it as its own.
 *
 * - **Property:** for every case (the level above adding a roster, a closed relation over it and a derived relation, as
 *   the case draws), the role over the base level read over the installation holds the closed relations and entries,
 *   and answers for each name (held, refused, or outside the role), as the role read over its level alone does.
 * - **Oracle:** the role read over its own level's checked schema alone (a second implementation).
 * - **Features:** each relation the level above adds.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	readingsOf,
	roleLevelCaseGen,
	roleReading
} from "#test/unit/analysis/role-levels.fixtures.ts"

type Added =
	| "a roster added above"
	| "a closed relation added above"
	| "a derived relation added above"

/** A role over a lower level of an installation holds what its level holds, none of a level above it. */
export const aRoleOverALowerLevelOfAnInstallationHoldsWhatItsLevelHoldsNoneOfALevelAboveIt =
	property.exhaust(finite(roleLevelCaseGen), {
		needs: {},
		situations: [
			"a roster added above",
			"a closed relation added above",
			"a derived relation added above"
		] satisfies ReadonlyArray<Reached<Added>>,
		check: (_, k: Case<Added>) => (c) =>
			Effect.gen(function* () {
				if (c.roster) {
					k.note("a roster added above")
				}
				if (c.closedRelation) {
					k.note("a closed relation added above")
				}
				if (c.derivedRelation) {
					k.note("a derived relation added above")
				}
				const { installation, alone } = yield* readingsOf(c)
				assert.deepEqual(
					roleReading(installation),
					roleReading(alone),
					"the role over its level, read over the installation, as read over its level alone"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the role read over its own level's checked schema alone"
		},
		box: "the level above adds a roster, a closed relation over a roster, and a derived relation over the base, each or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					"\t\tif (role.base.levels.length < this.owned.levels.length) {\n\t\t\treturn Result.flatMap(this.#levelOf(role.base), (level) => level.roleOver(role))\n\t\t}\n",
				replacement: "",
				why: "A role over a lower level is read over the installation's reading: it holds every roster and closed relation of the installation as its own closed relations, and answers for a derived relation of a level above as one it holds."
			}
		]
	})
