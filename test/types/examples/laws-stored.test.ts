/**
 * An installation stores a derived relation no served read reaches only where its laws alone need its table, a law
 * judged on its definition costing more than its upkeep or judged by no probe (core/causes.ts LawsNeed: frozen,
 * founded, counted, reference), each class an open item of the judge that would take it (docs/open-work.md). The
 * set is a ratchet: it holds exactly the relations `stated` lists, so a change that stores another for its laws fails
 * here, and one that makes the judge take a class shrinks the list in the same commit.
 *
 * Box: every login the README's program exports (fixtures/readme.ts), each compiled as generate compiles its
 * installation serving it.
 *
 * Oracle: the list as the commit that stated it.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { lawsStoredOfLogins } from "#test/types/examples/laws-stored.fixtures.ts"

/** Each relation a README login's installation stores for its laws alone, `<login> <relation> <need>`. */
const stated: ReadonlyArray<string> = []

export const noInstallationStoresARelationForItsLawsBeyondTheStatedOnes = property.exhaust(
	finite(() => lawsStoredOfLogins),
	{
		box: "every login the README's program exports, each compiled as generate compiles its installation serving it",
		needs: {},
		situations: [],
		check: () => (stored: ReadonlyArray<string>) =>
			Effect.sync(() => {
				assert.deepEqual(
					stored,
					stated,
					"the relations stored for their laws alone, as `stated` lists them"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the list of relations stored for their laws alone, as the commit that stated it"
		},
		kept: [],
		kills: []
	}
)
