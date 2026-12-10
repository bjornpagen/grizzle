/**
 * A law over closed relations alone whose query calls a closed relation's constants migrates on PostgreSQL 19, from a
 * fresh database on.
 *
 * Cap and Draw are closed relations keyed by a roster Key, and Refused, keyed by it too, holds no row. The law is a
 * containment of Draw's rows past their key's cap, read through Cap's `has` and `at`, in Refused (metis's
 * FirstDrawWithinCap at blueprint/policy.ts), so its violation query calls Cap's constants, which the migration that
 * states Cap's rows creates in Setup, in the schema a first migration creates there too, and the check runs first in
 * Setup (deploy/diff/diff.ts migrationChecks). A case draws a history of one to three versions of Cap's and Draw's rows,
 * every one but the last within the law, and migrates it version by version through grizzle's generated folders, each
 * applied by the real runner, the first a fresh installation.
 *
 * Oracle: the law restated over the drawn rows (constant-checks.fixtures.ts pastCap): every version within it applies,
 * and the last, where a draw of a key Cap holds passes its cap, is refused with 23000 naming the law, every version
 * before it applied. No step of a folder runs before a step that creates what it names (diff.ts namedOrder), so the
 * check runs once its schema and Cap's constants stand: run first in Setup, it raises 3F000 on a fresh installation,
 * whose schema Setup creates after it, and 42883 once Cap's rows changed, whose new constants Setup creates after it.
 *
 * Features: installed fresh and refused fresh; migrated, and refused, once Cap's rows changed; a draw of a key Cap
 * lacks, which `has` keeps from the law; a draw at its cap, which the law admits.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	constantChecksCase,
	type Feature,
	historyGen
} from "#test/pg/closed/constant-checks.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A law over closed relations alone whose query calls a closed relation's constants migrates from a fresh database on,
 * refusing exactly the rows that break it, under its name.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aLawOverClosedRelationsAloneWhoseQueryCallsAClosedRelationsConstantsMigratesFromAFreshDatabaseOnRefusingExactlyTheRowsThatBreakIt =
	property.explore(historyGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"installed fresh",
			"refused fresh",
			"migrated with Cap's rows changed",
			"refused once Cap's rows changed",
			"a draw of a key Cap lacks",
			"a draw at its cap"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ substrate }, c: Case<Feature>) =>
			(history) =>
				Effect.provideServiceEffect(
					constantChecksCase(history, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "the law restated over the drawn rows: every version within it applies, the last past a cap refused with 23000 naming it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\ton.add(creator)\n",
				replacement: "",
				why: "No step waits for the step that creates what it names (diff.ts namedOrder): each keeps its drafted place, so the law's check runs first in Setup, before its schema and Cap's constants stand, and the migration fails 3F000, or 42883 once Cap's rows changed; the property fails."
			}
		]
	})
