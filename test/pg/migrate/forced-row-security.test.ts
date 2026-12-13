/**
 * A migration's sessions run with row security off, as pg_dump's do (physical/ddl/startup.ts ownerStartupOptions):
 * a file that reads a table changed by hand to FORCE ROW LEVEL SECURITY stops, 42501, rather than reading only the rows
 * a policy leaves the migration identity.
 *
 * The migration identity owns every table it installs, so no policy applies to it, until a table is forced: FORCE ROW
 * LEVEL SECURITY applies the table's policies to its owner too, and the identity, a member of every role it creates,
 * holding each one's privileges, meets each role's policy as that role does. With row security on its check over every
 * row would read the rows the policies leave it, none of a policy that reads a claim it never sets, or fail casting that
 * claim, and a law over rows that break it would be installed. A case installs Note and Mark with the login `desk`,
 * whose role `writer` inserts into Mine, the notes its session's subject authored, so Note has row security and
 * `writer`'s policy; plants a note naming mark 1, and mark 1 where the case keeps the law; forces Note where the case
 * says so; then migrates, by the real runner, to the version that adds the law that every note's mark is a mark,
 * checked in Validate over every row.
 *
 * Oracle: PostgreSQL's own refusal. Over a forced Note the Validate file's check is refused, 42501, whether the rows
 * break the law or keep it; over an unforced one it reads every row, the identity bypassing the table's policies as
 * its owner, refusing the law where the rows break it, naming it, and applying where they keep it.
 *
 * The box, exhausted: Note forced or not, and its rows breaking the law or keeping it.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	box,
	type ForcedFeature,
	forcedCase
} from "#test/pg/migrate/forced-row-security.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A migration stops at a forced table's read rather than read the rows its policies leave, and reads an unforced one whole. */
export const aMigrationStopsAtAForcedTablesReadAndReadsAnUnforcedOneWhole = property.exhaust(
	finite(box),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a forced table's read stopped the migration over rows that break its law",
			"a forced table's read stopped the migration over rows that keep its law",
			"rows that break the law refused it, naming it",
			"rows that keep the law applied it"
		] satisfies ReadonlyArray<Reached<ForcedFeature>>,
		check:
			({ substrate }, c: Case<ForcedFeature>) =>
			(k) =>
				Effect.provideServiceEffect(
					forcedCase(k, c),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's refusal of a forced table's read to a session with row security off, and its check over every row of an unforced one"
		},
		box: "Note forced to row security or not, and its rows breaking the law or keeping it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/startup.ts",
				original: "\treadCommittedDefault,\n\trowSecurityOff,\n\theapTables\n] as const",
				replacement: "\treadCommittedDefault,\n\theapTables\n] as const",
				why: "The identity's sessions run with row security on: over a forced Note its check reads the rows the writer's policy leaves it, none, or fails casting a claim it never set, so a law over rows that break it is installed or the migration fails with the wrong refusal."
			}
		]
	}
)
