/**
 * The catalog a served compile binds its statements over is walked once for each law model, never for each role or
 * program that reads it: a schema's artifacts hold their catalog (program/schema.ts SchemaArtifacts `catalog`), the
 * installation's tables and whole views walked once with the base's artifacts (physical/access/catalog.ts lawCatalog),
 * and a role's artifacts hold their base's beside the role's world views (servedCatalog), where each compiled member
 * and read walked every relation of the law model again (metis's suite installation at grizzle eb2ad38d: its 1,878
 * tables walked for each of its compiled members and reads).
 *
 * The box: asked-by's, a login of 1 to 16 roles each reading Note whole and running the key read.
 *
 * Oracle: the counted calls of the draft's walks of a law model (kernel/calls.ts callCounts of lawCatalogOf), each
 * draft's against one role's: as many walks whatever the roles.
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { drafted, rolesOf } from "#test/unit/physical/asked-by.fixtures.ts"

/** The one function that walks a law model's relations into a catalog. */
const walkSites = Object.freeze({
	lawCatalogOf: {
		file: "packages/engine/src/physical/access/catalog.ts",
		name: "lawCatalogOf"
	} satisfies CountedFunction
})

/** The walks of a law model the draft of a login of `roles` roles makes. */
const walksOf = (roles: number) =>
	Effect.flatMap(rolesOf(roles), (configured) =>
		Effect.map(callCounts(drafted(configured), walkSites), ([, counted]) => counted.lawCatalogOf)
	)

/**
 * A login of k roles walks its law model as often as a login of one: each role's catalog is its base's with its world
 * views beside it.
 *
 * Budget: 2, 3, 8 and 16 roles, each counted against one.
 */
export const aLawModelIsWalkedIntoACatalogOnceWhateverTheRolesReadingIt = property.exhaust(
	finite((source) => source.draw(element([2, 3, 8, 16]))),
	{
		needs: { calls: callCounting },
		situations: [],
		check: () => (roles) =>
			Effect.gen(function* () {
				const one = yield* walksOf(1)
				const many = yield* walksOf(roles)
				assert.equal(
					many,
					one,
					`a login of ${String(roles)} roles walks its law model as often as a login of one`
				)
			}),
		oracle: { kind: "specification", name: "the counted walks of the draft's law models" },
		box: "a login of 1, 2, 3, 8 or 16 roles, each reading Note whole and running its key read",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/schema.ts",
				original: "\t\tcatalog: servedCatalog(\n\t\t\tbase.catalog.law,\n",
				replacement: "\t\tcatalog: servedCatalog(\n\t\t\tlawCatalog(base.laws, base.names),\n",
				why: "Each role walks its law model again for its catalog: a login of k roles walks it k times more, metis's suite installation its 1,878 tables for each of its 90 roles, where every compiled member and read walked them before."
			}
		]
	}
)
