/**
 * A stored table bound from its level's fixed values only at a few-valued column, a literal of a roster, never drives
 * a stored table joined to it that those values bind at a column of many values: qti-pie's Timeback itemFacetHolds
 * matched LiveEntry at its kind, the literal `"test"`, then MetadataFacet at the clause rows' (facet, value), and as
 * written the level read every live test (1.29M on the real data) and probed its facets, where the tests holding the
 * value number in the thousands. Bound by its drive reach (sql/bind.ts #drivenOrder, `reachOf`), the facet range the
 * rows name drives and each entry is a probe of a facet's row.
 *
 * On PostgreSQL 19, entries of two kinds, each with a subject and a grade (literal-drive.fixtures.ts), both tables in
 * each pg_class state (test/support/advice.ts PgClassState), the read run with no advice in force.
 *
 * Oracle: the read's index scans of each table read at most the tests holding a value the rows name, and a sequential
 * scan of either reads at most one probe's pages a loop (a table counted empty or analysed small, whose whole scan
 * costs less than a descent).
 *
 * Space: the entries, the values the facets spread over, the values the rows name, each pg_class state.
 *
 * Features: one value named and many; each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type DriveFeature,
	driveGen,
	literalDriveTemplate,
	runDrive
} from "#test/pg/lower-shapes/literal-drive.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"one value named",
	"many values named",
	"its tables never vacuumed",
	"its tables counted empty",
	"its tables analyzed",
	"its tables skewed",
	"its tables large"
] as const satisfies ReadonlyArray<Reached<DriveFeature>>

/** The facet range the rows name drives the level; the entry a literal binds is a probe of each facet's row. */
export const aRangeOfManyValuesDrivesATableALiteralBindsAtAFewValuedColumn = property.explore(
	driveGen,
	{
		needs: { stored: Substrate.rolledBack(literalDriveTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runDrive(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "the named facet range drives: index scans of each table read at most the tests holding a named value, a sequential scan at most one probe's pages a loop, with no advice in force, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tif (best.at > at) {\n",
				replacement: "\t\t\tif (best.at < at) {\n",
				why: "The level's first stored table drives as the FROM states it: the entry a literal binds at its kind alone is read whole and each facet probed at its row, where the facet range the rows name drove."
			}
		]
	}
)
