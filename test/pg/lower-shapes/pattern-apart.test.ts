/**
 * A filter that matches a relation parameter's patterns reads them apart from the sources it matches nothing of: the
 * match is tested on the call's rows and the strings at their paths alone, in the order of their patterns, and only a
 * match probes the entry it belongs to. qti-pie's Timeback filterMetaPattern* read every metadata string at a clause's
 * path and probed LiveEntry at each before any pattern rejected one, 11,195 probes at orgId for a pattern that matched
 * nothing (lower/optimize/pattern pattern.apart).
 *
 * On PostgreSQL 19, entries of two kinds each live at one change with a string at each of many paths
 * (pattern-apart.fixtures.ts), the tables in each pg_class state (test/support/advice.ts PgClassState), the read run
 * with no advice in force.
 *
 * Oracle: Entry is probed at most once for each pair of a call's row and a string at its path that the row's pattern
 * matches, each pattern an anchored prefix (pattern-apart.fixtures.ts prefixes): its index scans read at most that many
 * rows, and a sequential scan of it runs at most that many loops, a probe's pages each. Str is read once a distinct
 * path the rows name, its index scans reading at most the strings at those paths, however many rows name each (the
 * held form, lower/conservative/filter heldRead), and the strings it holds read once, no CTE scanned again for a row
 * (qti-pie's Timeback metaDrive read its held strings once a clause row, each read dropping the other path's); and
 * every sort reads at most the call's rows or the matches the read delivers, never the pairs of a row and a string at
 * its path.
 *
 * Space: the entries, the paths each holds, the call's rows and their patterns, each pg_class state.
 *
 * Features: a string no pattern matches beside the matches; two rows at one path; no match; one row and many; each
 * pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ApartFeature,
	apartGen,
	patternApartTemplate,
	runApart
} from "#test/pg/lower-shapes/pattern-apart.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"a string at a row's path no pattern matches",
	"two rows at one path",
	"no string matches",
	"many rows",
	"its tables never vacuumed",
	"its tables counted empty",
	"its tables analyzed",
	"its tables skewed",
	"its tables large"
] as const satisfies ReadonlyArray<Reached<ApartFeature>>

/** A pattern filter's match runs before any probe of a table it reads nothing of: only a match is probed. */
export const aPatternFiltersMatchRunsBeforeAnyProbeOfATableItReadsNothingOf = property.explore(
	apartGen,
	{
		needs: { stored: Substrate.rolledBack(patternApartTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runApart(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "a probe a match, a range a distinct path, a sort of the rows: Entry's index scans read at most a row for each pair of a call's row and a string at its path its pattern matches, Str's at most the strings at the distinct paths the rows name, every sort at most the rows or the matches, with no advice in force, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/demand/phases.ts",
				original: "\tloneFactorPass,\n\tpatternPass,\n",
				replacement: "\tloneFactorPass,\n",
				why: "The match stays over the whole region: every string at a row's path probes Entry before its pattern is tested, so a pattern that matches nothing probes Entry once a string."
			},
			{
				file: "packages/engine/src/lower/conservative/filter/index.ts",
				original: '\tif (sides !== undefined && holding.kind === "query") {',
				replacement: "\tif (sides === null) {",
				why: "The match read apart is lowered in its plain form: each row reads its path's range again, and the pairs of a row and a string at its path are sorted, past the rows."
			}
		]
	}
)
