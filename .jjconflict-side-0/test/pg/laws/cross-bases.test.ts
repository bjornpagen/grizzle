/**
 * A level over several bases, and the laws of levels beside one another over one base, refuse exactly the writes that
 * break them, whichever level their login is compiled over: metis's layout, qti -> {standards, identity} -> blueprint
 * (cross-bases.fixtures.ts levelsOf). Standards and identity each state a containment out of the root's Seen, one
 * shape into a root relation each chooses, and both state Seen's item's; blueprint, over both, states a containment
 * across them, every learner marked (standards' Mark) holding a badge (identity's Badge). A login over standards or
 * identity is compiled without the other and without blueprint (ir/desc.ts levelOrder, schema/own.ts levelPlacesIn),
 * holds no law of either, and meets each by the foreign key PostgreSQL runs on the root's or its own tables, named
 * `above` (deploy/snapshot/served.ts servedAt: every level not its own, beside it or above it); a law both levels state
 * is its own at either, as each owned alone states it (schema/own.ts, a statement at each lowest level writing it). Blueprint's containment is
 * stated above both of its relations' levels, so its foreign key is deferred (laws/model/plan.ts statedDeferral) and a
 * mark written before its badge meets it at COMMIT. Oracle: the specification, every level's laws over the call's facts:
 * a lawful call accepted, an unlawful one refused by the one law it breaks, `above` exactly where no level of the
 * login's states it.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type CrossBasesFeature,
	crossBasesGen,
	runCrossBases
} from "#test/pg/laws/cross-bases.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The laws of a level over several bases, and of levels beside one another over one base, refuse exactly the writes that break them, whichever level their login is compiled over. */
export const theLawsOfALevelOverSeveralBasesAndOfLevelsBesideOneAnotherRefuseExactlyTheWritesThatBreakThemWhicheverLevelTheirLoginIsCompiledOver =
	property.exhaust(finite(crossBasesGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a lawful write accepted",
			"refused by a law of a level beside the login's",
			"refused by a law two levels beside one another both state, as the login's own",
			"refused by a containment across bases, from a level below it",
			"refused by a containment across bases, at its own level",
			"a containment across bases met at COMMIT"
		] satisfies ReadonlyArray<Reached<CrossBasesFeature>>,
		check:
			({ substrate }, c) =>
			(cross) =>
				runCrossBases(cross, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					bounded
				),
		oracle: {
			kind: "specification",
			name: "every level's laws over the call's facts: a lawful call accepted, an unlawful one refused by the one law it breaks, above exactly where no level of the login's states it"
		},
		box: "a login over standards, identity or blueprint, and one call: a lawful item seen, one unenrolled, one off topic, one of no item, a mark alone, a badge alone, and a mark and its badge, the mark first",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/own.ts",
				original: "\t\t\t\tif (below.length === 0) {\n",
				replacement: "\t\t\t\tif (copies.length === 1) {\n",
				why: "A statement two levels beside one another write kept once, at the first: identity, owned alone for its login, states Seen's item's law its installation records at standards alone, so the login's fingerprint is no level of the installation's."
			},
			{
				file: "packages/engine/src/deploy/snapshot/served.ts",
				original: "\treach(top)\n",
				replacement:
					"\tfor (const l of decoded.levels.slice(0, level + 1)) {\n\t\town.add(l.name)\n\t}\n",
				why: "A served level's levels read as the prefix of the snapshot's levels up to it: a login over identity holds standards, a level beside it, as its own, and names standards' law over Seen as its own."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\tconst places = levelPlacesIn(role.base, b.owned)\n",
				replacement: "\tconst places = role.base.levels.map((_, i) => i)\n",
				why: "A role's schemas read as the prefix of the installation's levels: a role over identity is granted standards' schema and not its own, so it writes no badge."
			}
		]
	})
