/**
 * A level's laws over the relations of a level below it refuse the lower level's own writes, whatever level their login
 * is compiled over: metis's Serving over the ledger it serves from (D47), every step shown gated, and each gate a
 * stop's and each stop a gate's, containments between two closed ledger relations (schema/own.ts checkLevels). A login
 * over the ledger alone holds none of Serving's laws and meets each by the foreign key PostgreSQL runs on the ledger's
 * tables; a login over Serving compiles the same ChangeSet over the ledger and judges each law as its own.
 *
 * Each case (cross-level.fixtures.ts runCrossLevel): one login, over the ledger or over Serving, and one call of a
 * ChangeSet over the ledger writing a lawful step, the step shown written before its gate or after it, or in a part of
 * its own before its gate's and its stop's (ChangeSet.sequence), or one of three unlawful writes. Every containment
 * here is stated above both of its relations' level, so its foreign key is deferred (laws/model/plan.ts
 * statedDeferral): no compile of the ledger orders its statements by it, and a step shown in a part before its gate's
 * meets it at the COMMIT. Oracle: the specification, Serving's laws over the call's facts: a lawful call accepted, an unlawful
 * one refused by the one law it breaks, named `above` with Serving's level where the login is below it.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type CrossLevelFeature,
	crossLevelGen,
	runCrossLevel
} from "#test/pg/laws/cross-level.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A level's containments between the relations of a level below it refuse exactly the lower writes that break them, whichever level their login is compiled over. */
export const aLevelsContainmentsBetweenALowerLevelsRelationsRefuseExactlyTheLowerWritesThatBreakThemWhicheverLevelTheirLoginIsCompiledOver =
	property.exhaust(finite(crossLevelGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a lawful write accepted",
			"a lawful write in the order its containment would refuse at a statement",
			"a lawful write in two parts, its containment's source first",
			"refused by a containment above",
			"a login below the laws",
			"a login at the laws' level"
		] satisfies ReadonlyArray<Reached<CrossLevelFeature>>,
		check:
			({ substrate }, c) =>
			(cross) =>
				runCrossLevel(cross, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					bounded
				),
		oracle: {
			kind: "specification",
			name: "Serving's laws over the call's facts: a lawful call accepted, an unlawful one refused by the one law it breaks, above where the login is below Serving"
		},
		box: "a login over the ledger or over Serving, and one call of a ChangeSet over the ledger: three lawful orders, one in two parts, and three unlawful writes",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: '\t\treturn own ? "rule" : "deferred"\n',
				replacement: '\t\treturn "rule"\n',
				why: "A containment stated above both of its relations' level keeps the schema-wide rule's deferral, immediate off a cycle: the step shown in a part before its gate's is refused by the containment of Shown in Gate at its own statement, though the call's COMMIT is lawful."
			}
		]
	})
